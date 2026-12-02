import { prisma } from "../../../db/index.js";
import { AiExpenseSummaryDto } from "../ai.types.js";

export const aiExpenseService = {
  async getExpenseSummary(
    adminId: string,
    startDate?: string,
    endDate?: string
  ): Promise<AiExpenseSummaryDto> {
    const endIso = endDate || new Date().toISOString().slice(0, 10);
    const startDefault = new Date(endIso);
    startDefault.setDate(1);
    const startIso = startDate || startDefault.toISOString().slice(0, 10);

    const start = new Date(startIso);
    start.setHours(0, 0, 0, 0);

    const end = new Date(endIso);
    end.setHours(23, 59, 59, 999);

    const [feedPurchaseAgg, advanceAgg, settlementAgg] = await Promise.all([
      prisma.foodPurchase.aggregate({
        where: {
          adminId,
          createdAt: { gte: start, lte: end },
        },
        _sum: { totalAmount: true },
      }),
      prisma.advance.aggregate({
        where: {
          adminId,
          createdAt: { gte: start, lte: end },
        },
        _sum: { originalAmount: true },
      }),
      prisma.billSettlement.aggregate({
        where: {
          adminId,
          createdAt: { gte: start, lte: end },
        },
        _sum: { netPayableAmount: true },
      }),
    ]);

    const feedPurchases = Number(feedPurchaseAgg._sum?.totalAmount ?? 0);
    const advancesDisbursed = Number(advanceAgg._sum?.originalAmount ?? 0);
    const farmerSettlementsPaid = Number(settlementAgg._sum?.netPayableAmount ?? 0);

    return {
      dateRange: { startDate: startIso, endDate: endIso },
      totalOutflow: Number((feedPurchases + advancesDisbursed + farmerSettlementsPaid).toFixed(2)),
      categories: {
        feedPurchases: Number(feedPurchases.toFixed(2)),
        advancesDisbursed: Number(advancesDisbursed.toFixed(2)),
        farmerSettlementsPaid: Number(farmerSettlementsPaid.toFixed(2)),
      },
    };
  },
};
