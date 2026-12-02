import { milkEntryService } from "../../milkEntry/milkEntry.service.js";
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
  async getTodayCollection(adminId: string, page: number, limit: number) {
    const todayIso = new Date().toISOString().slice(0, 10);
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

  async getCollectionSummary(
    adminId: string,
    startDate?: string,
    endDate?: string,
    page = 1,
    limit = 20
  ) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const resolvedStart = startDate || todayIso;
    const resolvedEnd = endDate || resolvedStart;

    const entries = await milkEntryService.getMilkHistory(
      adminId,
      undefined,
      resolvedStart,
      resolvedEnd
    );
    const summary = summarizeEntries(entries, resolvedStart, resolvedEnd);

    const mapped = entries.map((e: any) => ({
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
      ...paginateArray(mapped, page, limit),
    };
  },
};

