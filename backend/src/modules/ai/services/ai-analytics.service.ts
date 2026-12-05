import { prisma } from "../../../db/index.js";
import { cache } from "../../../services/cache.service.js";
import { resolveAnalyticsTtl } from "../../../config/cacheTtl.js";
import { buildScopeHash, cacheKeys } from "../../../utils/cacheKeys.js";
import { AiDailyAnalyticsPointDto, AiPaginatedResult } from "../ai.types.js";

export const aiAnalyticsService = {
  async getDailyAnalytics(
    adminId: string,
    startDate?: string,
    endDate?: string,
    page = 1,
    limit = 20,
    scopeHash = buildScopeHash({ dairyId: adminId, role: "OWNER", actorType: "AI_SERVICE" })
  ): Promise<{ dateRange: { startDate: string; endDate: string } } & AiPaginatedResult<AiDailyAnalyticsPointDto>> {
    const end = endDate || new Date().toISOString().slice(0, 10);
    const startObj = new Date(end);
    startObj.setDate(startObj.getDate() - 6);
    const start = startDate || startObj.toISOString().slice(0, 10);

    return cache.getOrSetVersioned({
      dairyId: adminId,
      domain: "analytics",
      ttlSeconds: resolveAnalyticsTtl(start, end),
      buildKey: (version) =>
        cacheKeys.analytics({
          dairyId: adminId,
          version,
          scopeHash,
          metric: "daily-analytics",
          from: start,
          to: end,
          filters: { page, limit },
        }),
      loader: async () => {
        const startBound = new Date(`${start}T00:00:00.000Z`);
        const endBound = new Date(`${end}T23:59:59.999Z`);
        const offset = (page - 1) * limit;

        const rows = await prisma.$queryRaw<
          Array<{
            day: string;
            entries: bigint;
            totalLitres: unknown;
            totalAmount: unknown;
            weightedFat: unknown;
            weightedSnf: unknown;
            totalRows: bigint;
          }>
        >`
          SELECT
            TO_CHAR(m.date, 'YYYY-MM-DD') AS day,
            COUNT(*)::bigint AS entries,
            COALESCE(SUM(m.quantity), 0) AS "totalLitres",
            COALESCE(SUM(m."totalAmount"), 0) AS "totalAmount",
            COALESCE(SUM(COALESCE(m.fat, 0) * m.quantity), 0) AS "weightedFat",
            COALESCE(SUM(COALESCE(m.snf, 0) * m.quantity), 0) AS "weightedSnf",
            COUNT(*) OVER()::bigint AS "totalRows"
          FROM "MilkEntry" m
          INNER JOIN "Customer" c ON c.id = m."customerId"
          WHERE c."adminId" = ${adminId}
            AND m."isReversed" = false
            AND m.date >= ${startBound}
            AND m.date <= ${endBound}
          GROUP BY TO_CHAR(m.date, 'YYYY-MM-DD')
          ORDER BY day DESC
          LIMIT ${limit}
          OFFSET ${offset}
        `;

        const total = rows.length > 0 ? Number(rows[0].totalRows) : 0;
        const items: AiDailyAnalyticsPointDto[] = rows.map((r) => {
          const litres = Number(r.totalLitres || 0);
          const amt = Number(r.totalAmount || 0);
          const wFat = Number(r.weightedFat || 0);
          const wSnf = Number(r.weightedSnf || 0);
          return {
            date: r.day,
            entries: Number(r.entries),
            totalLitres: Number(litres.toFixed(2)),
            totalAmount: Number(amt.toFixed(2)),
            averageFat: litres > 0 ? Number((wFat / litres).toFixed(2)) : 0,
            averageSnf: litres > 0 ? Number((wSnf / litres).toFixed(2)) : 0,
          };
        });

        return {
          dateRange: { startDate: start, endDate: end },
          items,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        };
      },
    });
  },
};

