import { prisma } from "../../../db/index.js";
import { milkEntryService } from "../../milkEntry/milkEntry.service.js";
import { cache } from "../../../services/cache.service.js";
import { cacheTtlConfig, resolveAnalyticsTtl } from "../../../config/cacheTtl.js";
import { buildScopeHash, cacheKeys } from "../../../utils/cacheKeys.js";
import { AiCollectionSummaryDto, AiPaginatedResult } from "../ai.types.js";

function paginateArray<T>(items: T[], page: number, limit: number): AiPaginatedResult<T> {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const offset = (page - 1) * limit;
  return {
    items: items.slice(offset, offset + limit),
    pagination: { page, limit, total, totalPages },
  };
}

function summarizeEntries(entries: any[], startDate: string, endDate: string): AiCollectionSummaryDto {
  let totalLitres = 0;
  let totalAmount = 0;
  let weightedFat = 0;
  let weightedSnf = 0;
  const byShift: Record<string, { entries: number; litres: number; amount: number }> = {};

  for (const entry of entries) {
    const qty = Number(entry.quantity || 0);
    const amt = Number(entry.totalAmount || 0);
    const fat = Number(entry.fat || 0);
    const snf = Number(entry.snf || 0);
    const shift = String(entry.shift || "UNKNOWN");

    totalLitres += qty;
    totalAmount += amt;
    weightedFat += fat * qty;
    weightedSnf += snf * qty;

    if (!byShift[shift]) {
      byShift[shift] = { entries: 0, litres: 0, amount: 0 };
    }
    byShift[shift].entries += 1;
    byShift[shift].litres = Number((byShift[shift].litres + qty).toFixed(2));
    byShift[shift].amount = Number((byShift[shift].amount + amt).toFixed(2));
  }

  return {
    dateRange: { startDate, endDate },
    totalEntries: entries.length,
    totalLitres: Number(totalLitres.toFixed(2)),
    totalAmount: Number(totalAmount.toFixed(2)),
    averageFat: totalLitres > 0 ? Number((weightedFat / totalLitres).toFixed(2)) : 0,
    averageSnf: totalLitres > 0 ? Number((weightedSnf / totalLitres).toFixed(2)) : 0,
    byShift,
  };
}

export const aiCollectionService = {
  async getTodayCollection(
    adminId: string,
    page: number,
    limit: number,
    scopeHash = buildScopeHash({ dairyId: adminId, role: "OWNER", actorType: "AI_SERVICE" })
  ) {
    const todayIso = new Date().toISOString().slice(0, 10);
    return cache.getOrSetVersioned({
      dairyId: adminId,
      domain: "collection",
      ttlSeconds: cacheTtlConfig.todayCollection,
      buildKey: (version) =>
        cacheKeys.collectionToday({ dairyId: adminId, version, scopeHash, date: todayIso, page, limit }),
      loader: async () => {
        const raw = await milkEntryService.getTodayMilkEntries(adminId);
        const entries = Array.isArray(raw) ? raw : raw.entries;
        const summary = summarizeEntries(entries, todayIso, todayIso);

        const mapped = entries.map((e: any) => ({
          id: e.id,
          date: e.date,
          shift: e.shift,
          milkType: e.milkType,
          quantity: Number(e.quantity || 0),
          fat: Number(e.fat || 0),
          snf: Number(e.snf || 0),
          rate: Number(e.rate || 0),
          totalAmount: Number(e.totalAmount || 0),
          customer: e.customer
            ? { id: e.customer.id, code: e.customer.code, name: e.customer.name }
            : null,
        }));

        return {
          summary,
          ...paginateArray(mapped, page, limit),
        };
      },
    });
  },

  async getCollectionSummary(
    adminId: string,
    startDate?: string,
    endDate?: string,
    page = 1,
    limit = 20,
    scopeHash = buildScopeHash({ dairyId: adminId, role: "OWNER", actorType: "AI_SERVICE" })
  ) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const resolvedStart = startDate || todayIso;
    const resolvedEnd = endDate || resolvedStart;
    const ttlSeconds = resolveAnalyticsTtl(resolvedStart, resolvedEnd);

    return cache.getOrSetVersioned({
      dairyId: adminId,
      domain: "collection",
      ttlSeconds,
      buildKey: (version) =>
        cacheKeys.collectionSummary({
          dairyId: adminId,
          version,
          scopeHash,
          from: resolvedStart,
          to: resolvedEnd,
          page,
          limit,
        }),
      loader: async () => {
        const startBound = new Date(`${resolvedStart}T00:00:00.000Z`);
        const endBound = new Date(`${resolvedEnd}T23:59:59.999Z`);
        const offset = (page - 1) * limit;

        const [shiftRows, pageEntries] = await Promise.all([
          prisma.$queryRaw<
            Array<{
              shift: string;
              entries: bigint;
              litres: unknown;
              amount: unknown;
              weightedFat: unknown;
              weightedSnf: unknown;
            }>
          >`
            SELECT
              m.shift::text AS shift,
              COUNT(*)::bigint AS entries,
              COALESCE(SUM(m.quantity), 0) AS litres,
              COALESCE(SUM(m."totalAmount"), 0) AS amount,
              COALESCE(SUM(COALESCE(m.fat, 0) * m.quantity), 0) AS "weightedFat",
              COALESCE(SUM(COALESCE(m.snf, 0) * m.quantity), 0) AS "weightedSnf"
            FROM "MilkEntry" m
            INNER JOIN "Customer" c ON c.id = m."customerId"
            WHERE c."adminId" = ${adminId}
              AND m."isReversed" = false
              AND m.date >= ${startBound}
              AND m.date <= ${endBound}
            GROUP BY m.shift
          `,
          prisma.milkEntry.findMany({
            where: {
              customer: { adminId },
              isReversed: false,
              date: { gte: startBound, lte: endBound },
            },
            select: {
              id: true,
              date: true,
              shift: true,
              milkType: true,
              quantity: true,
              totalAmount: true,
              customer: { select: { code: true, name: true } },
            },
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
            skip: offset,
            take: limit,
          }),
        ]);

        let totalEntries = 0;
        let totalLitres = 0;
        let totalAmount = 0;
        let weightedFat = 0;
        let weightedSnf = 0;
        const byShift: Record<string, { entries: number; litres: number; amount: number }> = {};

        for (const r of shiftRows) {
          const eCount = Number(r.entries || 0);
          const litres = Number(r.litres || 0);
          const amt = Number(r.amount || 0);
          totalEntries += eCount;
          totalLitres += litres;
          totalAmount += amt;
          weightedFat += Number(r.weightedFat || 0);
          weightedSnf += Number(r.weightedSnf || 0);
          byShift[r.shift || "UNKNOWN"] = {
            entries: eCount,
            litres: Number(litres.toFixed(2)),
            amount: Number(amt.toFixed(2)),
          };
        }

        const summary: AiCollectionSummaryDto = {
          dateRange: { startDate: resolvedStart, endDate: resolvedEnd },
          totalEntries,
          totalLitres: Number(totalLitres.toFixed(2)),
          totalAmount: Number(totalAmount.toFixed(2)),
          averageFat: totalLitres > 0 ? Number((weightedFat / totalLitres).toFixed(2)) : 0,
          averageSnf: totalLitres > 0 ? Number((weightedSnf / totalLitres).toFixed(2)) : 0,
          byShift,
        };

        const items = pageEntries.map((e) => ({
          id: e.id,
          date: e.date,
          shift: e.shift,
          milkType: e.milkType,
          quantity: Number(e.quantity || 0),
          totalAmount: Number(e.totalAmount || 0),
          customerCode: e.customer?.code ?? null,
          customerName: e.customer?.name ?? null,
        }));

        return {
          summary,
          items,
          pagination: {
            page,
            limit,
            total: totalEntries,
            totalPages: Math.max(1, Math.ceil(totalEntries / limit)),
          },
        };
      },
    });
  },
};

