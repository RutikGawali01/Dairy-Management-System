import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import app from "../app.js";
import { prisma } from "../db/index.js";
import { aiFarmerService } from "../modules/ai/services/ai-farmer.service.js";

function signAiToken(
  payload: Record<string, unknown>,
  secret = process.env.AI_INTERNAL_TOKEN_SECRET || "test-ai-secret-phase13a"
) {
  return jwt.sign(payload, secret, {
    algorithm: "HS256",
    audience: "dairy-backend-ai",
    issuer: "smart-dairy-ai-service",
    expiresIn: "60s",
  });
}

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address() as { port: number };
  try {
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("AI Service Auth: rejects missing, invalid, wrong-audience tokens", async () => {
  process.env.AI_INTERNAL_TOKEN_SECRET = process.env.AI_INTERNAL_TOKEN_SECRET || "test-ai-secret-phase13a";

  await withServer(async (baseUrl) => {
    const missing = await fetch(`${baseUrl}/api/ai/collection/today`);
    assert.equal(missing.status, 401);

    const wrongSecret = signAiToken({ adminId: "dairy-1", role: "OWNER" }, "wrong-secret");
    const badSig = await fetch(`${baseUrl}/api/ai/collection/today`, {
      headers: { "x-ai-service-token": wrongSecret },
    });
    assert.equal(badSig.status, 401);

    const badAudience = jwt.sign(
      { adminId: "dairy-1", role: "OWNER" },
      process.env.AI_INTERNAL_TOKEN_SECRET!,
      { algorithm: "HS256", audience: "wrong-aud", issuer: "smart-dairy-ai-service", expiresIn: "60s" }
    );
    const badAudRes = await fetch(`${baseUrl}/api/ai/collection/today`, {
      headers: { "x-ai-service-token": badAudience },
    });
    assert.equal(badAudRes.status, 401);
  });
});

test("AI Backend RBAC: OPERATOR is denied financial ledger, advances, payments, feed stock, and cross-module analytics", async () => {
  process.env.AI_INTERNAL_TOKEN_SECRET = process.env.AI_INTERNAL_TOKEN_SECRET || "test-ai-secret-phase13a";
  const originalFindUnique = prisma.admin.findUnique;
  (prisma.admin as any).findUnique = async ({ where }: any) =>
    where?.id === "dairy-op-test" ? { id: "dairy-op-test" } : null;

  try {
    const opToken = signAiToken(
      { adminId: "dairy-op-test", role: "OPERATOR" },
      process.env.AI_INTERNAL_TOKEN_SECRET
    );

    const restrictedPaths = [
      "/api/ai/farmers/101/ledger",
      "/api/ai/feed/stock",
      "/api/ai/expenses/summary",
      "/api/ai/payments/pending",
      "/api/ai/analytics/farmer-outstanding-summary?hasOutstandingAdvance=true",
      "/api/ai/analytics/farmer-business-summary?farmerCode=101",
      "/api/ai/analytics/business-overview",
      "/api/ai/analytics/period-comparison?currentStartDate=2026-12-01&currentEndDate=2026-12-05&previousStartDate=2026-11-01&previousEndDate=2026-11-05",
    ];

    await withServer(async (baseUrl) => {
      for (const p of restrictedPaths) {
        const res = await fetch(`${baseUrl}${p}`, {
          headers: { "x-ai-service-token": opToken },
        });
        assert.equal(res.status, 403, `Expected 403 for OPERATOR on ${p}, got ${res.status}`);
      }
    });
  } finally {
    (prisma.admin as any).findUnique = originalFindUnique;
  }
});

test("AI Farmer Search: omits advanceBalance when includeAdvanceBalance=false (OPERATOR)", async () => {
  const originalFindMany = prisma.customer.findMany;
  const originalGroupBy = prisma.advance.groupBy;

  (prisma.customer as any).findMany = async () => [
    {
      id: "c1",
      code: 101,
      name: "Ramesh Patil",
      mobile: "9999999999",
      milkType: "COW",
      isActive: true,
      advanceBalance: 2500,
    },
  ];
  (prisma.advance as any).groupBy = async () => [{ customerId: "c1", _sum: { pendingAmount: 2500 } }];

  try {
    const opRes = await aiFarmerService.searchFarmers("dairy-op-search", "101", 1, 20, "scope-op", false);
    assert.equal(opRes.items.length, 1);
    assert.equal(opRes.items[0].advanceBalance, undefined);

    const ownerRes = await aiFarmerService.searchFarmers("dairy-op-search", "101", 1, 20, "scope-owner", true);
    assert.equal(ownerRes.items[0].advanceBalance, 2500);
  } finally {
    (prisma.customer as any).findMany = originalFindMany;
    (prisma.advance as any).groupBy = originalGroupBy;
  }
});

test("Assistant Gateway: unauthenticated chat, stream, and conversation routes are rejected", async () => {
  await withServer(async (baseUrl) => {
    const chatRes = await fetch(`${baseUrl}/api/assistant/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hi" }),
    });
    assert.equal(chatRes.status, 401);

    const streamRes = await fetch(`${baseUrl}/api/assistant/chat/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hi" }),
    });
    assert.equal(streamRes.status, 401);

    const convRes = await fetch(`${baseUrl}/api/assistant/conversations`);
    assert.equal(convRes.status, 401);
  });
});
