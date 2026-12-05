import { Prisma } from "@prisma/client";
import { prisma } from "../../../db/index.js";
import ApiError from "../../../utils/ApiError.js";
import { cache } from "../../../services/cache.service.js";
import { resolveAnalyticsTtl } from "../../../config/cacheTtl.js";
import { buildScopeHash, cacheKeys } from "../../../utils/cacheKeys.js";
import { recordCacheOutcome } from "../../../utils/requestMetrics.js";

export interface FarmerOutstandingSummaryFilter {
  farmerId?: string;
  farmerCode?: number;
  startDate?: string;
  endDate?: string;
  hasMilkCollection?: boolean;
  hasOutstandingFeed?: boolean;
  hasOutstandingAdvance?: boolean;
  hasPendingPayment?: boolean;
  purchasedFeedOnCreditInPeriod?: boolean;
  milkType?: "COW" | "BUFFALO";
  sortBy:
    | "milkQuantity"
    | "milkCollectionAmount"
    | "feedOutstanding"
    | "advanceOutstanding"
    | "pendingPayment"
    | "farmerCode"
    | "farmerName";
  sortOrder: "asc" | "desc";
  page: number;
  limit: number;
}

const SORT_EXPRESSION_MAP: Record<FarmerOutstandingSummaryFilter["sortBy"], Prisma.Sql> = {
  milkQuantity: Prisma.sql`COALESCE(m.milk_qty, 0)`,
  milkCollectionAmount: Prisma.sql`COALESCE(m.milk_amt, 0)`,
  feedOutstanding: Prisma.sql`COALESCE(f.feed_outstanding, 0)`,
  advanceOutstanding: Prisma.sql`COALESCE(a.advance_outstanding, 0)`,
  pendingPayment: Prisma.sql`COALESCE(pm.pending_payment, 0)`,
  farmerCode: Prisma.sql`c.code`,
  farmerName: Prisma.sql`c.name`,
};

function toDecimalString(value: unknown, scale = 2): string {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? num.toFixed(scale) : (0).toFixed(scale);
}

function buildDateBounds(startDate?: string, endDate?: string): {
  startIso: string;
  endIso: string;
  start: Date;
  end: Date;
} {
  const endIso = endDate || new Date().toISOString().slice(0, 10);
  const startDefault = new Date(endIso);
  startDefault.setDate(1);
  const startIso = startDate || startDefault.toISOString().slice(0, 10);

  const start = new Date(`${startIso}T00:00:00.000Z`);
  const end = new Date(`${endIso}T23:59:59.999Z`);
  return { startIso, endIso, start, end };
}

function computeDelta(current: number, previous: number) {
  const delta = Number((current - previous).toFixed(2));
  if (previous === 0) {
    return {
      current: current.toFixed(2),
      previous: previous.toFixed(2),
      delta: delta.toFixed(2),
      percentChange: null as string | null,
      comparisonStatus: current === 0 ? "ZERO_BOTH_PERIODS" : "NOT_APPLICABLE_ZERO_BASE",
    };
  }
  const pct = ((current - previous) / previous) * 100;
  return {
    current: current.toFixed(2),
    previous: previous.toFixed(2),
    delta: delta.toFixed(2),
    percentChange: pct.toFixed(2),
    comparisonStatus: "COMPUTED",
  };
}

export const aiCrossAnalyticsService = {
  /**
   * Single-query PostgreSQL CTE aggregation across Customer, MilkEntry, FoodSale, and Advance.
   * Aggregates each one-to-many domain at customerId before joining, preventing row multiplication
   * and executing in O(1) queries regardless of farmer count.
   */
  async getFarmerOutstandingSummary(adminId: string, filter: FarmerOutstandingSummaryFilter) {
    recordCacheOutcome("BYPASS");
    const { startIso, endIso, start, end } = buildDateBounds(filter.startDate, filter.endDate);
    const offset = (filter.page - 1) * filter.limit;
    const balanceAsOf = new Date().toISOString();

    const conditions: Prisma.Sql[] = [Prisma.sql`c."adminId" = ${adminId}`];
    if (filter.farmerId) {
      conditions.push(Prisma.sql`c.id = ${filter.farmerId}`);
    }
    if (filter.farmerCode !== undefined) {
      conditions.push(Prisma.sql`c.code = ${filter.farmerCode}`);
    }
    if (filter.milkType) {
      conditions.push(Prisma.sql`c."milkType"::text = ${filter.milkType}`);
    }
    if (filter.hasMilkCollection === true) {
      conditions.push(Prisma.sql`COALESCE(m.milk_qty, 0) > 0`);
    } else if (filter.hasMilkCollection === false) {
      conditions.push(Prisma.sql`COALESCE(m.milk_qty, 0) = 0`);
    }
    if (filter.hasOutstandingFeed === true) {
      conditions.push(Prisma.sql`COALESCE(f.feed_outstanding, 0) > 0`);
    } else if (filter.hasOutstandingFeed === false) {
      conditions.push(Prisma.sql`COALESCE(f.feed_outstanding, 0) = 0`);
    }
    if (filter.hasOutstandingAdvance === true) {
      conditions.push(Prisma.sql`COALESCE(a.advance_outstanding, 0) > 0`);
    } else if (filter.hasOutstandingAdvance === false) {
      conditions.push(Prisma.sql`COALESCE(a.advance_outstanding, 0) = 0`);
    }
    if (filter.hasPendingPayment === true) {
      conditions.push(Prisma.sql`COALESCE(pm.pending_payment, 0) > 0`);
    } else if (filter.hasPendingPayment === false) {
      conditions.push(Prisma.sql`COALESCE(pm.pending_payment, 0) = 0`);
    }
    if (filter.purchasedFeedOnCreditInPeriod === true) {
      conditions.push(Prisma.sql`COALESCE(f.credit_feed_in_period, 0) > 0`);
    }

    const whereClause = Prisma.join(conditions, " AND ");
    const sortExpr = SORT_EXPRESSION_MAP[filter.sortBy] ?? SORT_EXPRESSION_MAP.pendingPayment;
    const sortDir = filter.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const rows = await prisma.$queryRaw<
      Array<{
        farmerId: string;
        farmerCode: number;
        farmerName: string;
        milkType: string;
        isActive: boolean;
        milkQuantity: unknown;
        milkCollectionAmount: unknown;
        feedPurchasedInPeriod: unknown;
        feedOutstanding: unknown;
        advanceIssuedInPeriod: unknown;
        advanceOutstanding: unknown;
        pendingPayment: unknown;
        matchingFarmers: bigint;
        datasetTotalMilkQuantity: unknown;
        datasetTotalMilkAmount: unknown;
        datasetTotalFeedOutstanding: unknown;
        datasetTotalAdvanceOutstanding: unknown;
        datasetTotalPendingPayment: unknown;
      }>
    >(Prisma.sql`
      WITH milk_period AS (
        SELECT
          me."customerId" AS customer_id,
          COALESCE(SUM(me.quantity), 0) AS milk_qty,
          COALESCE(SUM(me."totalAmount"), 0) AS milk_amt
        FROM "MilkEntry" me
        INNER JOIN "Customer" cust ON cust.id = me."customerId"
        WHERE cust."adminId" = ${adminId}
          AND me."isReversed" = false
          AND me.date >= ${start}
          AND me.date <= ${end}
        GROUP BY me."customerId"
      ),
      pending_milk AS (
        SELECT
          me."customerId" AS customer_id,
          COALESCE(SUM(me."totalAmount"), 0) AS pending_payment
        FROM "MilkEntry" me
        INNER JOIN "Customer" cust ON cust.id = me."customerId"
        WHERE cust."adminId" = ${adminId}
          AND me."isReversed" = false
          AND me."isSettled" = false
        GROUP BY me."customerId"
      ),
      feed_agg AS (
        SELECT
          fs."customerId" AS customer_id,
          COALESCE(SUM(CASE WHEN fs."pendingAmount" > 0 THEN fs."pendingAmount" ELSE 0 END), 0) AS feed_outstanding,
          COALESCE(SUM(CASE WHEN fs."saleDate" >= ${start} AND fs."saleDate" <= ${end} THEN fs."totalAmount" ELSE 0 END), 0) AS feed_in_period,
          COALESCE(SUM(CASE WHEN fs."saleDate" >= ${start} AND fs."saleDate" <= ${end} AND fs."isCashPayment" = false AND fs."pendingAmount" > 0 THEN fs."pendingAmount" ELSE 0 END), 0) AS credit_feed_in_period
        FROM "FoodSale" fs
        WHERE fs."adminId" = ${adminId}
          AND fs."isActive" = true
        GROUP BY fs."customerId"
      ),
      advance_agg AS (
        SELECT
          adv."customerId" AS customer_id,
          COALESCE(SUM(CASE WHEN adv.status IN ('ACTIVE', 'PARTIALLY_RECOVERED') AND adv."pendingAmount" > 0 THEN adv."pendingAmount" ELSE 0 END), 0) AS advance_outstanding,
          COALESCE(SUM(CASE WHEN adv."givenDate" >= ${start} AND adv."givenDate" <= ${end} THEN adv."originalAmount" ELSE 0 END), 0) AS advance_issued_in_period
        FROM advances adv
        WHERE adv."adminId" = ${adminId}
        GROUP BY adv."customerId"
      ),
      filtered AS (
        SELECT
          c.id AS "farmerId",
          c.code AS "farmerCode",
          c.name AS "farmerName",
          c."milkType"::text AS "milkType",
          c."isActive" AS "isActive",
          COALESCE(m.milk_qty, 0) AS "milkQuantity",
          COALESCE(m.milk_amt, 0) AS "milkCollectionAmount",
          COALESCE(f.feed_in_period, 0) AS "feedPurchasedInPeriod",
          COALESCE(f.feed_outstanding, 0) AS "feedOutstanding",
          COALESCE(a.advance_issued_in_period, 0) AS "advanceIssuedInPeriod",
          COALESCE(a.advance_outstanding, 0) AS "advanceOutstanding",
          COALESCE(pm.pending_payment, 0) AS "pendingPayment"
        FROM "Customer" c
        LEFT JOIN milk_period m ON m.customer_id = c.id
        LEFT JOIN pending_milk pm ON pm.customer_id = c.id
        LEFT JOIN feed_agg f ON f.customer_id = c.id
        LEFT JOIN advance_agg a ON a.customer_id = c.id
        WHERE ${whereClause}
        ORDER BY ${sortExpr} ${sortDir}, c.code ASC
      )
      SELECT
        *,
        COUNT(*) OVER() AS "matchingFarmers",
        COALESCE(SUM("milkQuantity") OVER(), 0) AS "datasetTotalMilkQuantity",
        COALESCE(SUM("milkCollectionAmount") OVER(), 0) AS "datasetTotalMilkAmount",
        COALESCE(SUM("feedOutstanding") OVER(), 0) AS "datasetTotalFeedOutstanding",
        COALESCE(SUM("advanceOutstanding") OVER(), 0) AS "datasetTotalAdvanceOutstanding",
        COALESCE(SUM("pendingPayment") OVER(), 0) AS "datasetTotalPendingPayment"
      FROM filtered
      LIMIT ${filter.limit}
      OFFSET ${offset}
    `);

    const matchingFarmers = rows.length > 0 ? Number(rows[0].matchingFarmers) : 0;
    let pageMilkQty = 0;
    let pageMilkAmt = 0;
    let pageFeedOut = 0;
    let pageAdvOut = 0;
    let pagePendingPay = 0;

    const farmers = rows.map((r) => {
      pageMilkQty += Number(r.milkQuantity ?? 0);
      pageMilkAmt += Number(r.milkCollectionAmount ?? 0);
      pageFeedOut += Number(r.feedOutstanding ?? 0);
      pageAdvOut += Number(r.advanceOutstanding ?? 0);
      pagePendingPay += Number(r.pendingPayment ?? 0);

      return {
        farmerId: r.farmerId,
        farmerCode: String(r.farmerCode),
        farmerName: r.farmerName,
        milkType: r.milkType,
        isActive: r.isActive,
        milkQuantity: toDecimalString(r.milkQuantity, 3),
        milkCollectionAmount: toDecimalString(r.milkCollectionAmount, 2),
        feedPurchasedInPeriod: toDecimalString(r.feedPurchasedInPeriod, 2),
        feedOutstanding: toDecimalString(r.feedOutstanding, 2),
        advanceIssuedInPeriod: toDecimalString(r.advanceIssuedInPeriod, 2),
        advanceOutstanding: toDecimalString(r.advanceOutstanding, 2),
        pendingPayment: toDecimalString(r.pendingPayment, 2),
      };
    });

    const first = rows[0];
    return {
      dateRange: { startDate: startIso, endDate: endIso },
      farmers,
      pageSummary: {
        returnedFarmers: farmers.length,
        milkQuantity: pageMilkQty.toFixed(3),
        milkCollectionAmount: pageMilkAmt.toFixed(2),
        feedOutstanding: pageFeedOut.toFixed(2),
        advanceOutstanding: pageAdvOut.toFixed(2),
        pendingPayment: pagePendingPay.toFixed(2),
      },
      datasetSummary: {
        matchingFarmers,
        totalMilkQuantity: toDecimalString(first?.datasetTotalMilkQuantity ?? 0, 3),
        totalMilkCollectionAmount: toDecimalString(first?.datasetTotalMilkAmount ?? 0, 2),
        totalFeedOutstanding: toDecimalString(first?.datasetTotalFeedOutstanding ?? 0, 2),
        totalAdvanceOutstanding: toDecimalString(first?.datasetTotalAdvanceOutstanding ?? 0, 2),
        totalPendingPayment: toDecimalString(first?.datasetTotalPendingPayment ?? 0, 2),
      },
      metadata: {
        isComplete: offset + farmers.length >= matchingFarmers,
        page: filter.page,
        limit: filter.limit,
        total: matchingFarmers,
        totalPages: Math.max(1, Math.ceil(matchingFarmers / filter.limit)),
        hasNextPage: offset + farmers.length < matchingFarmers,
        balanceAsOf,
      },
    };
  },

  /**
   * Single-query PostgreSQL snapshot aggregation for one farmer.
   * Executes in 1 DB round-trip (avoids interactive transaction timeout over remote Supabase/PgBouncer)
   * and keeps payable (milk procurement / pending payments) and receivable (feed / advances) separate.
   */
  async getFarmerBusinessSummary(
    adminId: string,
    farmerId?: string,
    farmerCode?: number,
    startDate?: string,
    endDate?: string
  ) {
    recordCacheOutcome("BYPASS");
    const { startIso, endIso, start, end } = buildDateBounds(startDate, endDate);
    const balanceAsOf = new Date().toISOString();

    const customerConditions: Prisma.Sql[] = [Prisma.sql`c."adminId" = ${adminId}`];
    if (farmerId) {
      customerConditions.push(Prisma.sql`c.id = ${farmerId}`);
    }
    if (farmerCode !== undefined) {
      customerConditions.push(Prisma.sql`c.code = ${farmerCode}`);
    }
    const customerWhere = Prisma.join(customerConditions, " AND ");

    const rows = await prisma.$queryRaw<
      Array<{
        farmerId: string;
        farmerCode: number;
        farmerName: string;
        milkType: string;
        isActive: boolean;
        milkEntryCount: bigint;
        milkQuantity: unknown;
        milkProcurementValue: unknown;
        unsettledEntryCount: bigint;
        unsettledMilkLitres: unknown;
        pendingPaymentGross: unknown;
        feedPurchaseCount: bigint;
        feedPurchaseTotal: unknown;
        feedPaidAtPurchase: unknown;
        feedOutstanding: unknown;
        advancesIssuedCount: bigint;
        advancesIssuedAmount: unknown;
        advanceOutstanding: unknown;
        finalizedSettlementCount: bigint;
        finalizedGrossMilkAmount: unknown;
        finalizedFeedDeductions: unknown;
        finalizedAdvanceDeductions: unknown;
        finalizedNetPaidAmount: unknown;
      }>
    >(Prisma.sql`
      SELECT
        c.id AS "farmerId",
        c.code AS "farmerCode",
        c.name AS "farmerName",
        c."milkType"::text AS "milkType",
        c."isActive" AS "isActive",
        COALESCE(mp.entry_count, 0) AS "milkEntryCount",
        COALESCE(mp.milk_qty, 0) AS "milkQuantity",
        COALESCE(mp.milk_amt, 0) AS "milkProcurementValue",
        COALESCE(pm.entry_count, 0) AS "unsettledEntryCount",
        COALESCE(pm.milk_qty, 0) AS "unsettledMilkLitres",
        COALESCE(pm.pending_amt, 0) AS "pendingPaymentGross",
        COALESCE(fa.period_count, 0) AS "feedPurchaseCount",
        COALESCE(fa.period_total, 0) AS "feedPurchaseTotal",
        COALESCE(fa.period_paid, 0) AS "feedPaidAtPurchase",
        COALESCE(fa.feed_outstanding, 0) AS "feedOutstanding",
        COALESCE(aa.period_count, 0) AS "advancesIssuedCount",
        COALESCE(aa.period_total, 0) AS "advancesIssuedAmount",
        COALESCE(aa.advance_outstanding, 0) AS "advanceOutstanding",
        COALESCE(sa.settlement_count, 0) AS "finalizedSettlementCount",
        COALESCE(sa.gross_milk, 0) AS "finalizedGrossMilkAmount",
        COALESCE(sa.feed_ded, 0) AS "finalizedFeedDeductions",
        COALESCE(sa.adv_ded, 0) AS "finalizedAdvanceDeductions",
        COALESCE(sa.net_paid, 0) AS "finalizedNetPaidAmount"
      FROM "Customer" c
      LEFT JOIN LATERAL (
        SELECT COUNT(me.id) AS entry_count, COALESCE(SUM(me.quantity), 0) AS milk_qty, COALESCE(SUM(me."totalAmount"), 0) AS milk_amt
        FROM "MilkEntry" me
        WHERE me."customerId" = c.id AND me."isReversed" = false AND me.date >= ${start} AND me.date <= ${end}
      ) mp ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(me.id) AS entry_count, COALESCE(SUM(me.quantity), 0) AS milk_qty, COALESCE(SUM(me."totalAmount"), 0) AS pending_amt
        FROM "MilkEntry" me
        WHERE me."customerId" = c.id AND me."isReversed" = false AND me."isSettled" = false
      ) pm ON true
      LEFT JOIN LATERAL (
        SELECT
          COUNT(CASE WHEN fs."saleDate" >= ${start} AND fs."saleDate" <= ${end} THEN 1 END) AS period_count,
          COALESCE(SUM(CASE WHEN fs."saleDate" >= ${start} AND fs."saleDate" <= ${end} THEN fs."totalAmount" ELSE 0 END), 0) AS period_total,
          COALESCE(SUM(CASE WHEN fs."saleDate" >= ${start} AND fs."saleDate" <= ${end} THEN fs."amountPaid" ELSE 0 END), 0) AS period_paid,
          COALESCE(SUM(CASE WHEN fs."pendingAmount" > 0 THEN fs."pendingAmount" ELSE 0 END), 0) AS feed_outstanding
        FROM "FoodSale" fs
        WHERE fs."adminId" = ${adminId} AND fs."customerId" = c.id AND fs."isActive" = true
      ) fa ON true
      LEFT JOIN LATERAL (
        SELECT
          COUNT(CASE WHEN adv."givenDate" >= ${start} AND adv."givenDate" <= ${end} THEN 1 END) AS period_count,
          COALESCE(SUM(CASE WHEN adv."givenDate" >= ${start} AND adv."givenDate" <= ${end} THEN adv."originalAmount" ELSE 0 END), 0) AS period_total,
          COALESCE(SUM(CASE WHEN adv.status IN ('ACTIVE', 'PARTIALLY_RECOVERED') AND adv."pendingAmount" > 0 THEN adv."pendingAmount" ELSE 0 END), 0) AS advance_outstanding
        FROM advances adv
        WHERE adv."adminId" = ${adminId} AND adv."customerId" = c.id
      ) aa ON true
      LEFT JOIN LATERAL (
        SELECT
          COUNT(bs.id) AS settlement_count,
          COALESCE(SUM(bs."grossMilkAmount"), 0) AS gross_milk,
          COALESCE(SUM(bs."feedDeductionAmount"), 0) AS feed_ded,
          COALESCE(SUM(bs."advanceDeductionAmount"), 0) AS adv_ded,
          COALESCE(SUM(bs."netPayableAmount"), 0) AS net_paid
        FROM bill_settlements bs
        WHERE bs."adminId" = ${adminId} AND bs."customerId" = c.id AND bs.status = 'FINALIZED' AND bs."settledAt" >= ${start} AND bs."settledAt" <= ${end}
      ) sa ON true
      WHERE ${customerWhere}
      LIMIT 1
    `);

    const row = rows[0];
    if (!row) {
      throw new ApiError(404, "Farmer not found or access denied", {
        code: "FARMER_NOT_FOUND",
      });
    }

    return {
      farmer: {
        farmerId: row.farmerId,
        farmerCode: String(row.farmerCode),
        farmerName: row.farmerName,
        milkType: row.milkType,
        isActive: row.isActive,
      },
      dateRange: { startDate: startIso, endDate: endIso },
      periodActivity: {
        milkEntryCount: Number(row.milkEntryCount),
        milkQuantity: toDecimalString(row.milkQuantity, 3),
        milkProcurementValue: toDecimalString(row.milkProcurementValue, 2),
        feedPurchaseCount: Number(row.feedPurchaseCount),
        feedPurchaseTotal: toDecimalString(row.feedPurchaseTotal, 2),
        feedPaidAtPurchase: toDecimalString(row.feedPaidAtPurchase, 2),
        advancesIssuedCount: Number(row.advancesIssuedCount),
        advancesIssuedAmount: toDecimalString(row.advancesIssuedAmount, 2),
        finalizedSettlementCount: Number(row.finalizedSettlementCount),
        finalizedGrossMilkAmount: toDecimalString(row.finalizedGrossMilkAmount, 2),
        finalizedFeedDeductions: toDecimalString(row.finalizedFeedDeductions, 2),
        finalizedAdvanceDeductions: toDecimalString(row.finalizedAdvanceDeductions, 2),
        finalizedNetPaidAmount: toDecimalString(row.finalizedNetPaidAmount, 2),
      },
      currentBalances: {
        balanceAsOf,
        payableByDairy: {
          unsettledEntryCount: Number(row.unsettledEntryCount),
          unsettledMilkLitres: toDecimalString(row.unsettledMilkLitres, 3),
          pendingPaymentGross: toDecimalString(row.pendingPaymentGross, 2),
        },
        receivableFromFarmer: {
          feedOutstanding: toDecimalString(row.feedOutstanding, 2),
          advanceOutstanding: toDecimalString(row.advanceOutstanding, 2),
        },
      },
    };
  },

  /**
   * Single-query PostgreSQL dairy-wide business overview (1 DB round-trip, no interactive transaction timeout).
   * Never treats milk procurement as dairy revenue or fabricates profit/loss.
   */
  async getBusinessOverview(
    adminId: string,
    startDate?: string,
    endDate?: string,
    scopeHash = buildScopeHash({ dairyId: adminId, role: "OWNER", actorType: "AI_SERVICE" })
  ) {
    const { startIso, endIso, start, end } = buildDateBounds(startDate, endDate);
    return cache.getOrSetVersioned({
      dairyId: adminId,
      domain: "analytics",
      ttlSeconds: resolveAnalyticsTtl(startIso, endIso),
      buildKey: (version) =>
        cacheKeys.analytics({
          dairyId: adminId,
          version,
          scopeHash,
          metric: "business-overview",
          from: startIso,
          to: endIso,
        }),
      loader: async () => {
        const balanceAsOf = new Date().toISOString();

    const rows = await prisma.$queryRaw<
      Array<{
        entries: bigint;
        activeFarmers: bigint;
        totalLitres: unknown;
        totalAmount: unknown;
        avgFat: unknown;
        avgSnf: unknown;
        pendingFarmerPayments: unknown;
        feedSalesTotal: unknown;
        feedCashCollected: unknown;
        feedOutstanding: unknown;
        advancesIssued: unknown;
        advanceOutstanding: unknown;
        feedPurchases: unknown;
        finalizedSettlementGross: unknown;
        finalizedSettlementsPaid: unknown;
      }>
    >(Prisma.sql`
      SELECT
        COALESCE(m.entries, 0) AS entries,
        COALESCE(m.active_farmers, 0) AS "activeFarmers",
        COALESCE(m.total_litres, 0) AS "totalLitres",
        COALESCE(m.total_amount, 0) AS "totalAmount",
        COALESCE(m.avg_fat, 0) AS "avgFat",
        COALESCE(m.avg_snf, 0) AS "avgSnf",
        COALESCE(pm.pending_payments, 0) AS "pendingFarmerPayments",
        COALESCE(fs.sales_total, 0) AS "feedSalesTotal",
        COALESCE(fs.cash_collected, 0) AS "feedCashCollected",
        COALESCE(fs.feed_outstanding, 0) AS "feedOutstanding",
        COALESCE(adv.adv_issued, 0) AS "advancesIssued",
        COALESCE(adv.adv_outstanding, 0) AS "advanceOutstanding",
        COALESCE(fp.feed_purchases, 0) AS "feedPurchases",
        COALESCE(bs.gross_milk, 0) AS "finalizedSettlementGross",
        COALESCE(bs.net_paid, 0) AS "finalizedSettlementsPaid"
      FROM (
        SELECT
          COUNT(me.id) AS entries,
          COUNT(DISTINCT me."customerId") AS active_farmers,
          COALESCE(SUM(me.quantity), 0) AS total_litres,
          COALESCE(SUM(me."totalAmount"), 0) AS total_amount,
          CASE WHEN COALESCE(SUM(me.quantity), 0) > 0
            THEN SUM(COALESCE(me.fat, 0) * me.quantity) / SUM(me.quantity)
            ELSE 0 END AS avg_fat,
          CASE WHEN COALESCE(SUM(me.quantity), 0) > 0
            THEN SUM(COALESCE(me.snf, 0) * me.quantity) / SUM(me.quantity)
            ELSE 0 END AS avg_snf
        FROM "MilkEntry" me
        INNER JOIN "Customer" c ON c.id = me."customerId"
        WHERE c."adminId" = ${adminId} AND me."isReversed" = false AND me.date >= ${start} AND me.date <= ${end}
      ) m
      CROSS JOIN (
        SELECT COALESCE(SUM(me."totalAmount"), 0) AS pending_payments
        FROM "MilkEntry" me
        INNER JOIN "Customer" c ON c.id = me."customerId"
        WHERE c."adminId" = ${adminId} AND me."isReversed" = false AND me."isSettled" = false
      ) pm
      CROSS JOIN (
        SELECT
          COALESCE(SUM(CASE WHEN s."saleDate" >= ${start} AND s."saleDate" <= ${end} THEN s."totalAmount" ELSE 0 END), 0) AS sales_total,
          COALESCE(SUM(CASE WHEN s."saleDate" >= ${start} AND s."saleDate" <= ${end} THEN s."amountPaid" ELSE 0 END), 0) AS cash_collected,
          COALESCE(SUM(CASE WHEN s."pendingAmount" > 0 THEN s."pendingAmount" ELSE 0 END), 0) AS feed_outstanding
        FROM "FoodSale" s
        WHERE s."adminId" = ${adminId} AND s."isActive" = true
      ) fs
      CROSS JOIN (
        SELECT
          COALESCE(SUM(CASE WHEN a."givenDate" >= ${start} AND a."givenDate" <= ${end} THEN a."originalAmount" ELSE 0 END), 0) AS adv_issued,
          COALESCE(SUM(CASE WHEN a.status IN ('ACTIVE', 'PARTIALLY_RECOVERED') AND a."pendingAmount" > 0 THEN a."pendingAmount" ELSE 0 END), 0) AS adv_outstanding
        FROM advances a
        WHERE a."adminId" = ${adminId}
      ) adv
      CROSS JOIN (
        SELECT COALESCE(SUM(p."totalAmount"), 0) AS feed_purchases
        FROM "FoodPurchase" p
        WHERE p."adminId" = ${adminId} AND p."createdAt" >= ${start} AND p."createdAt" <= ${end}
      ) fp
      CROSS JOIN (
        SELECT
          COALESCE(SUM(s."grossMilkAmount"), 0) AS gross_milk,
          COALESCE(SUM(s."netPayableAmount"), 0) AS net_paid
        FROM bill_settlements s
        WHERE s."adminId" = ${adminId} AND s.status = 'FINALIZED' AND s."settledAt" >= ${start} AND s."settledAt" <= ${end}
      ) bs
    `);

    const r = rows[0];
    return {
      dateRange: { startDate: startIso, endDate: endIso },
      milkCollection: {
        entryCount: Number(r?.entries ?? 0),
        activeSupplyingFarmers: Number(r?.activeFarmers ?? 0),
        totalLitres: toDecimalString(r?.totalLitres ?? 0, 3),
        totalProcurementAmount: toDecimalString(r?.totalAmount ?? 0, 2),
        averageFat: toDecimalString(r?.avgFat ?? 0, 2),
        averageSnf: toDecimalString(r?.avgSnf ?? 0, 2),
      },
      feedAndAdvancesInPeriod: {
        feedSalesTotal: toDecimalString(r?.feedSalesTotal ?? 0, 2),
        feedCashCollected: toDecimalString(r?.feedCashCollected ?? 0, 2),
        advancesIssued: toDecimalString(r?.advancesIssued ?? 0, 2),
      },
      outflowsAndSettlementsInPeriod: {
        feedPurchases: toDecimalString(r?.feedPurchases ?? 0, 2),
        finalizedSettlementGross: toDecimalString(r?.finalizedSettlementGross ?? 0, 2),
        finalizedSettlementsPaid: toDecimalString(r?.finalizedSettlementsPaid ?? 0, 2),
      },
      currentBalances: {
        balanceAsOf,
        pendingFarmerPayments: toDecimalString(r?.pendingFarmerPayments ?? 0, 2),
        feedOutstanding: toDecimalString(r?.feedOutstanding ?? 0, 2),
        advanceOutstanding: toDecimalString(r?.advanceOutstanding ?? 0, 2),
      },
      accountingNote: {
        profitLossAvailable: false,
        reason:
          "Milk procurement amount is a purchase cost, not dairy sales revenue. Profit/loss is not calculated because external milk sale revenue is not recorded in this schema.",
      },
        };
      },
    });
  },

  async compareBusinessPeriods(
    adminId: string,
    currentStartDate: string,
    currentEndDate: string,
    previousStartDate: string,
    previousEndDate: string,
    scopeHash = buildScopeHash({ dairyId: adminId, role: "OWNER", actorType: "AI_SERVICE" })
  ) {
    const [current, previous] = await Promise.all([
      this.getBusinessOverview(adminId, currentStartDate, currentEndDate, scopeHash),
      this.getBusinessOverview(adminId, previousStartDate, previousEndDate, scopeHash),
    ]);

    return {
      currentPeriod: current.dateRange,
      previousPeriod: previous.dateRange,
      comparisons: {
        milkLitres: computeDelta(
          Number(current.milkCollection.totalLitres),
          Number(previous.milkCollection.totalLitres)
        ),
        milkProcurementAmount: computeDelta(
          Number(current.milkCollection.totalProcurementAmount),
          Number(previous.milkCollection.totalProcurementAmount)
        ),
        activeSupplyingFarmers: computeDelta(
          current.milkCollection.activeSupplyingFarmers,
          previous.milkCollection.activeSupplyingFarmers
        ),
        feedSalesTotal: computeDelta(
          Number(current.feedAndAdvancesInPeriod.feedSalesTotal),
          Number(previous.feedAndAdvancesInPeriod.feedSalesTotal)
        ),
        advancesIssued: computeDelta(
          Number(current.feedAndAdvancesInPeriod.advancesIssued),
          Number(previous.feedAndAdvancesInPeriod.advancesIssued)
        ),
        finalizedSettlementsPaid: computeDelta(
          Number(current.outflowsAndSettlementsInPeriod.finalizedSettlementsPaid),
          Number(previous.outflowsAndSettlementsInPeriod.finalizedSettlementsPaid)
        ),
        feedPurchases: computeDelta(
          Number(current.outflowsAndSettlementsInPeriod.feedPurchases),
          Number(previous.outflowsAndSettlementsInPeriod.feedPurchases)
        ),
      },
      currentSnapshotBalances: current.currentBalances,
      accountingNote: current.accountingNote,
    };
  },
};

