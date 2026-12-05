import { prisma } from "../../../db/index.js";
import { recordCacheOutcome } from "../../../utils/requestMetrics.js";
import { AiPaginatedResult, AiPendingPaymentDto } from "../ai.types.js";

export const aiPaymentService = {
  async getPendingPayments(
    adminId: string,
    page: number,
    limit: number
  ): Promise<{ totalPendingAmount: number } & AiPaginatedResult<AiPendingPaymentDto>> {
    // Financial consistency: outstanding payment balances bypass caching initially
    recordCacheOutcome("BYPASS");

    const offset = (page - 1) * limit;

    const rows = await prisma.$queryRaw<
      Array<{
        customerId: string;
        customerCode: number;
        customerName: string;
        unsettledEntries: bigint;
        totalLitres: unknown;
        grossPendingAmount: unknown;
        grandTotalPending: unknown;
        totalRows: bigint;
      }>
    >`
      WITH grouped AS (
        SELECT
          c.id AS "customerId",
          c.code AS "customerCode",
          c.name AS "customerName",
          COUNT(m.id)::bigint AS "unsettledEntries",
          COALESCE(SUM(m.quantity), 0) AS "totalLitres",
          COALESCE(SUM(m."totalAmount"), 0) AS "grossPendingAmount"
        FROM "MilkEntry" m
        INNER JOIN "Customer" c ON c.id = m."customerId"
        WHERE c."adminId" = ${adminId}
          AND m."isSettled" = false
          AND m."isReversed" = false
        GROUP BY c.id, c.code, c.name
      )
      SELECT
        *,
        COALESCE(SUM("grossPendingAmount") OVER(), 0) AS "grandTotalPending",
        COUNT(*) OVER()::bigint AS "totalRows"
      FROM grouped
      ORDER BY "grossPendingAmount" DESC
      LIMIT ${limit}
      OFFSET ${offset}
    `;

    let totalPendingAmount = rows.length > 0 ? Number(rows[0].grandTotalPending || 0) : 0;
    let total = rows.length > 0 ? Number(rows[0].totalRows) : 0;

    if (rows.length === 0 && page > 1) {
      const summaryRows = await prisma.$queryRaw<
        Array<{ grandTotalPending: unknown; totalRows: bigint }>
      >`
        SELECT
          COALESCE(SUM(m."totalAmount"), 0) AS "grandTotalPending",
          COUNT(DISTINCT c.id)::bigint AS "totalRows"
        FROM "MilkEntry" m
        INNER JOIN "Customer" c ON c.id = m."customerId"
        WHERE c."adminId" = ${adminId}
          AND m."isSettled" = false
          AND m."isReversed" = false
      `;
      if (summaryRows.length > 0) {
        totalPendingAmount = Number(summaryRows[0].grandTotalPending || 0);
        total = Number(summaryRows[0].totalRows || 0);
      }
    }

    const items: AiPendingPaymentDto[] = rows.map((r) => ({
      customerId: r.customerId,
      customerCode: r.customerCode,
      customerName: r.customerName,
      unsettledEntries: Number(r.unsettledEntries),
      totalLitres: Number(Number(r.totalLitres || 0).toFixed(2)),
      grossPendingAmount: Number(Number(r.grossPendingAmount || 0).toFixed(2)),
    }));

    return {
      totalPendingAmount: Number(totalPendingAmount.toFixed(2)),
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },
};
