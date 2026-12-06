import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import errorMiddleware from "../middleware/error.middleware.js";
import { requestMetricsMiddleware } from "../utils/requestMetrics.js";
import { aiCollectionService } from "../modules/ai/services/ai-collection.service.js";
import { aiCrossAnalyticsService } from "../modules/ai/services/ai-cross-analytics.service.js";
import { cache } from "../services/cache.service.js";
import { prisma } from "../db/index.js";

test.beforeEach(() => {
  cache.resetStats();
});

test("Weighted FAT/SNF & Decimal Precision: quantity-weighted averages, empty datasets, and Cow/Buffalo", async () => {
  const originalQueryRaw = prisma.$queryRaw;
  const originalFindMany = prisma.milkEntry.findMany;

  // Scenario 1: Cow (10L @ 4.0 FAT, 8.5 SNF) + Buffalo (20L @ 7.0 FAT, 9.2 SNF)
  // Weighted FAT = (10*4.0 + 20*7.0) / 30 = 180 / 30 = 6.00
  // Weighted SNF = (10*8.5 + 20*9.2) / 30 = 269 / 30 = 8.97
  (prisma as any).$queryRaw = async () => [
    {
      shift: "MORNING",
      entries: BigInt(1),
      litres: "10.00",
      amount: "400.00",
      weightedFat: "40.00",
      weightedSnf: "85.00",
    },
    {
      shift: "EVENING",
      entries: BigInt(1),
      litres: "20.00",
      amount: "1200.00",
      weightedFat: "140.00",
      weightedSnf: "184.00",
    },
  ];
  (prisma.milkEntry as any).findMany = async () => [];

  try {
    const res = await aiCollectionService.getCollectionSummary("dairy-weighted", "2024-02-29", "2024-02-29", 1, 20);
    assert.equal(res.summary.totalLitres, 30);
    assert.equal(res.summary.totalAmount, 1600);
    assert.equal(res.summary.averageFat, 6);
    assert.equal(res.summary.averageSnf, 8.97);

    // Scenario 2: Empty dataset / zero total quantity -> 0 (no NaN)
    (prisma as any).$queryRaw = async () => [];
    const emptyRes = await aiCollectionService.getCollectionSummary("dairy-empty", "2025-12-31", "2025-12-31", 1, 20);
    assert.equal(emptyRes.summary.totalLitres, 0);
    assert.equal(emptyRes.summary.averageFat, 0);
    assert.equal(emptyRes.summary.averageSnf, 0);
  } finally {
    (prisma as any).$queryRaw = originalQueryRaw;
    (prisma.milkEntry as any).findMany = originalFindMany;
  }
});

test("Date Comparisons & Zero Previous Period: leap year, year-end, and safe percentage change", async () => {
  const originalQueryRaw = prisma.$queryRaw;
  let callCount = 0;

  (prisma as any).$queryRaw = async () => {
    callCount += 1;
    // Call 1: current period (2024-02-01..2024-02-29); Call 2: previous period (0 activity)
    if (callCount === 1) {
      return [
        {
          entries: BigInt(5),
          activeFarmers: BigInt(2),
          totalLitres: "100.000",
          totalAmount: "4500.00",
          avgFat: "4.50",
          avgSnf: "8.60",
          pendingFarmerPayments: "4500.00",
          feedSalesTotal: "1200.00",
          feedCashCollected: "200.00",
          feedOutstanding: "1000.00",
          feedPurchaseOutflow: "3000.00",
          advancesIssued: "500.00",
          advanceOutstanding: "500.00",
          settlementsCount: BigInt(0),
          settlementsPaid: "0.00",
        },
      ];
    }
    return [
      {
        entries: BigInt(0),
        activeFarmers: BigInt(0),
        totalLitres: "0",
        totalAmount: "0",
        avgFat: "0",
        avgSnf: "0",
        pendingFarmerPayments: "0",
        feedSalesTotal: "0",
        feedCashCollected: "0",
        feedOutstanding: "0",
        feedPurchaseOutflow: "0",
        advancesIssued: "0",
        advanceOutstanding: "0",
        settlementsCount: BigInt(0),
        settlementsPaid: "0",
      },
    ];
  };

  try {
    const cmp = await aiCrossAnalyticsService.compareBusinessPeriods(
      "dairy-leap",
      "2024-02-01",
      "2024-02-29",
      "2024-01-01",
      "2024-01-31"
    );
    assert.equal(Number(cmp.comparisons.milkLitres.current), 100);
    assert.equal(Number(cmp.comparisons.milkLitres.previous), 0);
    assert.equal(cmp.comparisons.milkLitres.percentChange, null);
  } finally {
    (prisma as any).$queryRaw = originalQueryRaw;
  }
});

test("PostgreSQL Failure & Correlation ID: P1001/P2024 returns 503 DATABASE_UNAVAILABLE with correlationId", async () => {
  const testApp = express();
  testApp.use(requestMetricsMiddleware);
  testApp.get("/fail-db", (_req, _res, next) => {
    const err: any = new Error("Can't reach database server");
    err.code = "P1001";
    next(err);
  });
  testApp.get("/ok-corr", (_req, res) => {
    res.json({ ok: true });
  });
  testApp.use(errorMiddleware);

  const server = http.createServer(testApp);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as { port: number };

  try {
    const dbRes = await fetch(`http://127.0.0.1:${port}/fail-db`, {
      headers: { "X-Request-ID": "corr-13b-db-01" },
    });
    assert.equal(dbRes.status, 503);
    assert.equal(dbRes.headers.get("x-request-id"), "corr-13b-db-01");
    const body = (await dbRes.json()) as any;
    assert.equal(body.code, "DATABASE_UNAVAILABLE");
    assert.equal(body.correlationId, "corr-13b-db-01");

    // Malformed correlation ID must be replaced with a valid generated UUID
    const badCorrRes = await fetch(`http://127.0.0.1:${port}/ok-corr`, {
      headers: { "X-Request-ID": "invalid id with spaces!" },
    });
    const generated = badCorrRes.headers.get("x-request-id");
    assert.ok(generated && /^[0-9a-f-]{36}$/.test(generated));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
