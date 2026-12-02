import { prisma } from "../../../db/index.js";
import { AiPaginatedResult, AiPendingPaymentDto } from "../ai.types.js";

export const aiPaymentService = {
  async getPendingPayments(
    adminId: string,
    page: number,
    limit: number
  ): Promise<{ totalPendingAmount: number } & AiPaginatedResult<AiPendingPaymentDto>> {
    const unsettledEntries = await prisma.milkEntry.findMany({
      where: {
        customer: { adminId },
        isSettled: false,
        isReversed: false,
      },
      select: {
        customerId: true,
        quantity: true,
        totalAmount: true,
        customer: {
          select: { id: true, code: true, name: true },
        },
      },
    });

    const grouped = new Map<string, AiPendingPaymentDto>();
    let totalPendingAmount = 0;

    for (const entry of unsettledEntries) {
      const qty = Number(entry.quantity || 0);
      const amt = Number(entry.totalAmount || 0);
      totalPendingAmount += amt;

      const existing = grouped.get(entry.customerId) ?? {
        customerId: entry.customer.id,
        customerCode: entry.customer.code,
        customerName: entry.customer.name,
        unsettledEntries: 0,
        totalLitres: 0,
        grossPendingAmount: 0,
      };
      existing.unsettledEntries += 1;
      existing.totalLitres = Number((existing.totalLitres + qty).toFixed(2));
      existing.grossPendingAmount = Number((existing.grossPendingAmount + amt).toFixed(2));
      grouped.set(entry.customerId, existing);
    }

    const allItems = Array.from(grouped.values()).sort(
      (a, b) => b.grossPendingAmount - a.grossPendingAmount
    );
    const total = allItems.length;
    const offset = (page - 1) * limit;

    return {
      totalPendingAmount: Number(totalPendingAmount.toFixed(2)),
      items: allItems.slice(offset, offset + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  },
};
