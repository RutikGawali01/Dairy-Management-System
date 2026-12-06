import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import app from "../app.js";
import { prisma } from "../db/index.js";
import { cache } from "../services/cache.service.js";

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

test("Load & Failure Test: progressive concurrent multi-tenant load, stampede coalescing, and P50/P95/P99", async () => {
  process.env.AI_INTERNAL_TOKEN_SECRET = process.env.AI_INTERNAL_TOKEN_SECRET || "test-load-secret-13b";
  cache.resetStats();

  const originalAdminFind = prisma.admin.findUnique;
  const originalQueryRaw = prisma.$queryRaw;
  let dbCalls = 0;

  (prisma.admin as any).findUnique = async ({ where }: any) => ({ id: where.id });
  (prisma as any).$queryRaw = async () => {
    dbCalls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return [
      {
        day: "2026-11-15",
        entries: BigInt(10),
        totalLitres: "250.00",
        totalAmount: "10000.00",
        weightedFat: "1125.00",
        weightedSnf: "2125.00",
        totalRows: BigInt(1),
      },
    ];
  };

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const dairies = ["dairy-load-A", "dairy-load-B", "dairy-load-C"];
    const tokens = dairies.map((d) =>
      jwt.sign({ adminId: d, role: "OWNER" }, process.env.AI_INTERNAL_TOKEN_SECRET!, {
        algorithm: "HS256",
        audience: "dairy-backend-ai",
        issuer: "smart-dairy-ai-service",
        expiresIn: "60s",
      })
    );

    const allLatencies: number[] = [];
    let errors = 0;
    const tStart = performance.now();

    // Progressive stages: 5 -> 15 -> 30 concurrent requests (50 total across 3 tenants)
    for (const concurrency of [5, 15, 30]) {
      await Promise.all(
        Array.from({ length: concurrency }, async (_, i) => {
          const token = tokens[i % tokens.length];
          const t0 = performance.now();
          const res = await fetch(
            `${baseUrl}/api/ai/analytics/daily?startDate=2026-11-01&endDate=2026-11-30`,
            { headers: { "x-ai-service-token": token } }
          );
          if (res.status !== 200) errors += 1;
          await res.text();
          allLatencies.push(performance.now() - t0);
        })
      );
    }

    const totalWallMs = performance.now() - tStart;
    allLatencies.sort((a, b) => a - b);
    const p50 = percentile(allLatencies, 50);
    const p95 = percentile(allLatencies, 95);
    const p99 = percentile(allLatencies, 99);
    const rps = (allLatencies.length / totalWallMs) * 1000;
    const stats = cache.getStats();

    console.log(
      JSON.stringify({
        loadTest: "phase13b_progressive_concurrency",
        totalRequests: allLatencies.length,
        errors,
        dbCalls,
        rps: Number(rps.toFixed(1)),
        p50Ms: Number(p50.toFixed(2)),
        p95Ms: Number(p95.toFixed(2)),
        p99Ms: Number(p99.toFixed(2)),
        cacheHits: stats.hits,
        cacheMisses: stats.misses,
        coalescedWaits: stats.coalescedWaits,
      })
    );

    assert.equal(errors, 0);
    assert.ok(dbCalls <= 3, `Expected <= 3 DB calls across 3 tenants due to coalescing+caching, got ${dbCalls}`);
    assert.ok(stats.hits >= 35, `Expected >= 35 cache hits across 50 requests, got ${stats.hits}`);
  } finally {
    (prisma.admin as any).findUnique = originalAdminFind;
    (prisma as any).$queryRaw = originalQueryRaw;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

