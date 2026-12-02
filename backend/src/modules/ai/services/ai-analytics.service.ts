import { milkEntryService } from "../../milkEntry/milkEntry.service.js";
import { AiDailyAnalyticsPointDto, AiPaginatedResult } from "../ai.types.js";

export const aiAnalyticsService = {
  async getDailyAnalytics(
    adminId: string,
    startDate?: string,
    endDate?: string,
    page = 1,
    limit = 20
  ): Promise<{ dateRange: { startDate: string; endDate: string } } & AiPaginatedResult<AiDailyAnalyticsPointDto>> {
    const end = endDate || new Date().toISOString().slice(0, 10);
    const startObj = new Date(end);
    startObj.setDate(startObj.getDate() - 6);
    const start = startDate || startObj.toISOString().slice(0, 10);

    const entries = await milkEntryService.getMilkHistory(adminId, undefined, start, end);

    const byDate = new Map<
      string,
      { entries: number; litres: number; amount: number; weightedFat: number; weightedSnf: number }
    >();

    for (const entry of entries as any[]) {
      const dateKey = new Date(entry.date).toISOString().slice(0, 10);
      const qty = Number(entry.quantity || 0);
      const amt = Number(entry.totalAmount || 0);
      const fat = Number(entry.fat || 0);
      const snf = Number(entry.snf || 0);

      const current = byDate.get(dateKey) ?? {
        entries: 0,
        litres: 0,
        amount: 0,
        weightedFat: 0,
        weightedSnf: 0,
      };
      current.entries += 1;
      current.litres += qty;
      current.amount += amt;
      current.weightedFat += fat * qty;
      current.weightedSnf += snf * qty;
      byDate.set(dateKey, current);
    }

    const allPoints: AiDailyAnalyticsPointDto[] = Array.from(byDate.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, stats]) => ({
        date,
        entries: stats.entries,
        totalLitres: Number(stats.litres.toFixed(2)),
        totalAmount: Number(stats.amount.toFixed(2)),
        averageFat: stats.litres > 0 ? Number((stats.weightedFat / stats.litres).toFixed(2)) : 0,
        averageSnf: stats.litres > 0 ? Number((stats.weightedSnf / stats.litres).toFixed(2)) : 0,
      }));

    const total = allPoints.length;
    const offset = (page - 1) * limit;

    return {
      dateRange: { startDate: start, endDate: end },
      items: allPoints.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },
};

