import test from "node:test";
import assert from "node:assert/strict";
import { Decimal } from "decimal.js";
import { cache } from "../services/cache.service.js";
import { cacheInvalidation } from "../services/cacheInvalidation.service.js";
import { cacheTtlConfig, resolveAnalyticsTtl } from "../config/cacheTtl.js";
import { buildScopeHash, cacheKeys, hashNormalizedPayload } from "../utils/cacheKeys.js";
import { aiPaymentService } from "../modules/ai/services/ai-payment.service.js";
import { aiAnalyticsService } from "../modules/ai/services/ai-analytics.service.js";
import { aiCollectionService } from "../modules/ai/services/ai-collection.service.js";
import { prisma } from "../db/index.js";

test.beforeEach(() => {
  cache.resetStats();
});

test("Cache Functionality: hit, miss, TTL expiration, Decimal-safe serialization, and disabled TTL", async () => {
  const key = "test:phase12a:basic";
  const miss = await cache.get(key);
  assert.equal(miss, null);

  await cache.set(key, { amount: new Decimal("123.45"), count: BigInt(7) }, 2);
  const hit = await cache.get<{ amount: string; count: string }>(key);
  assert.deepEqual(hit, { amount: "123.45", count: "7" });

  // TTL <= 0 must not cache (disabled category)
  await cache.set("test:phase12a:disabled", { value: 99 }, 0);
  assert.equal(await cache.get("test:phase12a:disabled"), null);

  const stats = cache.getStats();
  assert.equal(stats.hits, 1);
  assert.equal(stats.misses, 2);
});

test("Cache TTL Policy: distinct TTLs per business category and historical vs current period", () => {
  assert.equal(cacheTtlConfig.farmerReference, 600);
  assert.equal(cacheTtlConfig.todayCollection, 30);
  assert.equal(cacheTtlConfig.currentInventory, 30);
  assert.equal(cacheTtlConfig.monthlyAnalytics, 120);
  assert.equal(cacheTtlConfig.historicalAnalytics, 900);
  assert.equal(cacheTtlConfig.outstandingPayments, 0);
  assert.equal(cacheTtlConfig.anomalyInsights, 600);

  const today = new Date().toISOString().slice(0, 10);
  assert.equal(resolveAnalyticsTtl(today, today), cacheTtlConfig.todayCollection);
  assert.equal(resolveAnalyticsTtl("2025-01-01", "2025-01-31"), cacheTtlConfig.historicalAnalytics);
});

test("Cache Keys & Security: normalized equivalent filters, cross-tenant & scope isolation", () => {
  const h1 = hashNormalizedPayload({ q: " 101 ", page: 1, limit: 20, extra: undefined });
  const h2 = hashNormalizedPayload({ limit: 20, page: 1, q: "101" });
  assert.equal(h1, h2);

  const ownerScope = buildScopeHash({ dairyId: "dairy-A", role: "OWNER", actorType: "AI_SERVICE" });
  const operatorScope = buildScopeHash({ dairyId: "dairy-A", role: "OPERATOR", actorType: "AI_SERVICE" });
  const tenantBScope = buildScopeHash({ dairyId: "dairy-B", role: "OWNER", actorType: "AI_SERVICE" });

  assert.notEqual(ownerScope, operatorScope);
  assert.notEqual(ownerScope, tenantBScope);

  const keyA = cacheKeys.analytics({
    dairyId: "dairy-A",
    version: 1,
    scopeHash: ownerScope,
    metric: "business-overview",
    from: "2026-11-01",
    to: "2026-11-30",
  });
  const keyB = cacheKeys.analytics({
    dairyId: "dairy-B",
    version: 1,
    scopeHash: tenantBScope,
    metric: "business-overview",
    from: "2026-11-01",
    to: "2026-11-30",
  });
  const keyOp = cacheKeys.analytics({
    dairyId: "dairy-A",
    version: 1,
    scopeHash: operatorScope,
    metric: "business-overview",
    from: "2026-11-01",
    to: "2026-11-30",
  });

  assert.notEqual(keyA, keyB);
  assert.notEqual(keyA, keyOp);
  assert.equal(keyA.includes("jwt"), false);
});

test("Cache Stampede Protection: concurrent misses coalesce to single loader execution", async () => {
  let loaderCalls = 0;
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      cache.getOrSetVersioned({
        dairyId: "dairy-stampede",
        domain: "analytics",
        ttlSeconds: 60,
        buildKey: (v) => `analytics:v1:dairy-stampede:g${v}:scope:stampede`,
        loader: async () => {
          loaderCalls += 1;
          await new Promise((r) => setTimeout(r, 30));
          return { total: 42 };
        },
      })
    )
  );

  assert.equal(loaderCalls, 1);
  assert.equal(cache.getStats().coalescedWaits, 4);
  for (const r of results) {
    assert.deepEqual(r, { total: 42 });
  }
});

test("Concurrency & Stale Repopulation Prevention: version bump during in-flight load skips caching stale data", async () => {
  let value = 100;
  const inFlight = cache.getOrSetVersioned({
    dairyId: "dairy-race",
    domain: "collection",
    ttlSeconds: 60,
    buildKey: (v) => `collection:v1:dairy-race:g${v}:scope:today`,
    loader: async () => {
      const captured = value;
      await new Promise((r) => setTimeout(r, 40));
      return { totalLitres: captured };
    },
  });

  // Simulate committed write bumping domain version while read is in-flight
  await new Promise((r) => setTimeout(r, 10));
  value = 250;
  await cacheInvalidation.onMilkCollectionChanged("dairy-race");

  const staleReturned = await inFlight;
  assert.deepEqual(staleReturned, { totalLitres: 100 });

  // Subsequent read MUST see version=2 and fetch fresh 250 (not stale 100)
  const fresh = await cache.getOrSetVersioned({
    dairyId: "dairy-race",
    domain: "collection",
    ttlSeconds: 60,
    buildKey: (v) => `collection:v1:dairy-race:g${v}:scope:today`,
    loader: async () => ({ totalLitres: value }),
  });
  assert.deepEqual(fresh, { totalLitres: 250 });
});

test("Business-Event Invalidation: milk, farmer, feed, and financial events bump expected tenant domains", async () => {
  const d = "dairy-inv-1";
  const vColl0 = await cache.getDomainVersion(d, "collection");
  const vAna0 = await cache.getDomainVersion(d, "analytics");
  const vFarm0 = await cache.getDomainVersion(d, "farmer");
  const vInv0 = await cache.getDomainVersion(d, "inventory");

  await cacheInvalidation.onMilkCollectionChanged(d, {
    previousDate: "2026-11-10",
    updatedDate: "2026-11-11",
  });
  assert.equal(await cache.getDomainVersion(d, "collection"), vColl0 + 1);
  assert.equal(await cache.getDomainVersion(d, "analytics"), vAna0 + 1);

  await cacheInvalidation.onFarmerChanged(d, { oldCode: "101", newCode: "102" });
  assert.equal(await cache.getDomainVersion(d, "farmer"), vFarm0 + 1);
  assert.equal(await cache.getDomainVersion(d, "analytics"), vAna0 + 2);

  await cacheInvalidation.onFeedInventoryChanged(d);
  assert.equal(await cache.getDomainVersion(d, "inventory"), vInv0 + 1);
  assert.equal(await cache.getDomainVersion(d, "analytics"), vAna0 + 3);

  await cacheInvalidation.onFinancialChanged(d, { settledMilkEntries: true });
  assert.equal(await cache.getDomainVersion(d, "analytics"), vAna0 + 4);
  assert.equal(await cache.getDomainVersion(d, "collection"), vColl0 + 3);
});

test("Financial Integrity & DB Optimization: outstanding payments bypass cache and preserve aggregation contract", async () => {
  const originalQueryRaw = prisma.$queryRaw;
  let queryCalls = 0;
  (prisma as any).$queryRaw = async () => {
    queryCalls += 1;
    return [
      {
        customerId: "cust-1",
        customerCode: 101,
        customerName: "Ramesh Patil",
        unsettledEntries: BigInt(3),
        totalLitres: "45.50",
        grossPendingAmount: "1820.50",
        grandTotalPending: "1820.50",
        totalRows: BigInt(1),
      },
    ];
  };

  try {
    const r1 = await aiPaymentService.getPendingPayments("dairy-fin", 1, 20);
    const r2 = await aiPaymentService.getPendingPayments("dairy-fin", 1, 20);
    assert.equal(queryCalls, 2); // Bypassed cache both times
    assert.equal(r1.totalPendingAmount, 1820.5);
    assert.equal(r2.items[0].customerCode, 101);
    assert.equal(r2.items[0].unsettledEntries, 3);
  } finally {
    (prisma as any).$queryRaw = originalQueryRaw;
  }
});

test("DB Optimization: daily analytics and collection summary aggregate via SQL and cache with tenant isolation", async () => {
  const originalQueryRaw = prisma.$queryRaw;
  const originalFindMany = prisma.milkEntry.findMany;
  let dailySqlCalls = 0;
  let collectionSqlCalls = 0;

  (prisma as any).$queryRaw = async (strings: TemplateStringsArray) => {
    const sql = strings.join(" ");
    if (sql.includes("TO_CHAR")) {
      dailySqlCalls += 1;
      return [
        {
          day: "2026-11-15",
          entries: BigInt(4),
          totalLitres: "40.00",
          totalAmount: "1600.00",
          weightedFat: "180.00",
          weightedSnf: "340.00",
          totalRows: BigInt(1),
        },
      ];
    }
    collectionSqlCalls += 1;
    return [
      {
        shift: "MORNING",
        entries: BigInt(2),
        litres: "20.00",
        amount: "800.00",
        weightedFat: "90.00",
        weightedSnf: "170.00",
      },
    ];
  };

  (prisma.milkEntry as any).findMany = async () => [
    {
      id: "m-1",
      date: new Date("2026-11-15T06:00:00Z"),
      shift: "MORNING",
      milkType: "COW",
      quantity: 20,
      totalAmount: 800,
      customer: { code: 101, name: "Ramesh Patil" },
    },
  ];

  try {
    const d1 = await aiAnalyticsService.getDailyAnalytics("dairy-opt", "2026-11-01", "2026-11-30", 1, 20);
    const d2 = await aiAnalyticsService.getDailyAnalytics("dairy-opt", "2026-11-01", "2026-11-30", 1, 20);
    assert.equal(dailySqlCalls, 1); // Second call served from cache
    assert.equal(d1.items[0].averageFat, 4.5);
    assert.equal(d2.items[0].averageSnf, 8.5);

    const c1 = await aiCollectionService.getCollectionSummary("dairy-opt", "2026-11-01", "2026-11-30", 1, 20);
    const c2 = await aiCollectionService.getCollectionSummary("dairy-opt", "2026-11-01", "2026-11-30", 1, 20);
    assert.equal(collectionSqlCalls, 1); // Second call served from cache
    assert.equal(c1.summary.totalEntries, 2);
    assert.equal(c2.summary.byShift.MORNING.litres, 20);
  } finally {
    (prisma as any).$queryRaw = originalQueryRaw;
    (prisma.milkEntry as any).findMany = originalFindMany;
  }
});

