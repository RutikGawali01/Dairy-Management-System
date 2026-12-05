import assert from "node:assert/strict";
import test from "node:test";
import {
  farmerOutstandingSummaryQuerySchema,
  farmerBusinessSummaryQuerySchema,
  periodComparisonQuerySchema,
} from "../modules/ai/ai.validation.js";
import { requireAiRoles } from "../modules/ai/ai-auth.middleware.js";

test("farmerOutstandingSummaryQuerySchema enforces allowlisted sortBy, milkType, pagination, and date range", () => {
  const valid = farmerOutstandingSummaryQuerySchema.safeParse({
    startDate: "2026-12-01",
    endDate: "2026-12-05",
    hasMilkCollection: "true",
    hasOutstandingFeed: "true",
    hasOutstandingAdvance: "true",
    milkType: "COW",
    sortBy: "milkQuantity",
    sortOrder: "desc",
    page: "1",
    limit: "20",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.hasMilkCollection, true);
    assert.equal(valid.data.hasOutstandingFeed, true);
    assert.equal(valid.data.hasOutstandingAdvance, true);
  }

  // Reject unallowlisted sortBy (SQL injection / arbitrary column protection)
  const badSort = farmerOutstandingSummaryQuerySchema.safeParse({
    sortBy: "1; DROP TABLE Customer--",
  });
  assert.equal(badSort.success, false);

  // Reject invalid milkType
  const badMilk = farmerOutstandingSummaryQuerySchema.safeParse({
    milkType: "GOAT",
  });
  assert.equal(badMilk.success, false);

  // Reject limit > 100
  const oversizedLimit = farmerOutstandingSummaryQuerySchema.safeParse({
    limit: "500",
  });
  assert.equal(oversizedLimit.success, false);

  // Reject inverted date range
  const invertedDates = farmerOutstandingSummaryQuerySchema.safeParse({
    startDate: "2026-12-10",
    endDate: "2026-12-01",
  });
  assert.equal(invertedDates.success, false);
});

test("farmerBusinessSummaryQuerySchema requires farmerId or farmerCode", () => {
  const missingBoth = farmerBusinessSummaryQuerySchema.safeParse({});
  assert.equal(missingBoth.success, false);

  const withCode = farmerBusinessSummaryQuerySchema.safeParse({ farmerCode: "101" });
  assert.equal(withCode.success, true);
});

test("periodComparisonQuerySchema requires all four valid dates", () => {
  const valid = periodComparisonQuerySchema.safeParse({
    currentStartDate: "2026-12-01",
    currentEndDate: "2026-12-05",
    previousStartDate: "2026-11-01",
    previousEndDate: "2026-11-30",
  });
  assert.equal(valid.success, true);

  const missingPrev = periodComparisonQuerySchema.safeParse({
    currentStartDate: "2026-12-01",
    currentEndDate: "2026-12-05",
  });
  assert.equal(missingPrev.success, false);
});

test("requireAiRoles denies OPERATOR access to financial aggregation endpoints", () => {
  const guard = requireAiRoles("OWNER", "ADMIN", "MANAGER", "ACCOUNTANT");
  let capturedErr: any = null;
  const req: any = {
    aiContext: {
      adminId: "dairy-1",
      role: "OPERATOR",
      actorType: "AI_SERVICE",
      requestId: "req-1",
    },
  };
  guard(req, {} as any, (err?: any) => {
    capturedErr = err;
  });
  assert.ok(capturedErr);
  assert.equal(capturedErr.statusCode, 403);

  let allowedErr: any = "NOT_CALLED";
  req.aiContext.role = "ACCOUNTANT";
  guard(req, {} as any, (err?: any) => {
    allowedErr = err;
  });
  assert.equal(allowedErr, undefined);
});

