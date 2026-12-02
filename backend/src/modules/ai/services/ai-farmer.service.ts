import { prisma } from "../../../db/index.js";
import ApiError from "../../../utils/ApiError.js";
import { getCustomers } from "../../customer/customer.service.js";
import { FarmerHistoryService } from "../../billing/services/farmer-history.service.js";
import { AiFarmerDto, AiPaginatedResult } from "../ai.types.js";

export const aiFarmerService = {
  async searchFarmers(
    adminId: string,
    q: string | undefined,
    page: number,
    limit: number
  ): Promise<AiPaginatedResult<AiFarmerDto>> {
    const allCustomers = (await getCustomers(adminId)) as any[];
    const term = q?.trim().toLowerCase();

    const filtered = term
      ? allCustomers.filter(
          (c) =>
            String(c.code || "").toLowerCase().includes(term) ||
            String(c.name || "").toLowerCase().includes(term) ||
            String(c.mobile || "").toLowerCase().includes(term)
        )
      : allCustomers;

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    const items: AiFarmerDto[] = filtered.slice(offset, offset + limit).map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      mobile: c.mobile,
      milkType: c.milkType,
      isActive: Boolean(c.isActive),
      advanceBalance: Number(c.advanceBalance || 0),
    }));

    return {
      items,
      pagination: { page, limit, total, totalPages },
    };
  },

  async getFarmerLedger(
    adminId: string,
    idOrCode: string,
    startDate?: string,
    endDate?: string
  ) {
    const parsedCode = /^\d+$/.test(idOrCode) ? Number(idOrCode) : undefined;
    const customer = await prisma.customer.findFirst({
      where: {
        adminId,
        OR: [
          { id: idOrCode },
          ...(parsedCode !== undefined ? [{ code: parsedCode }] : []),
        ],
      },
      select: { id: true },
    });

    if (!customer) {
      throw new ApiError(404, "Farmer not found or access denied", {
        code: "FARMER_NOT_FOUND",
      });
    }

    const end = endDate || new Date().toISOString().slice(0, 10);
    const startObj = new Date(end);
    startObj.setDate(startObj.getDate() - 30);
    const start = startDate || startObj.toISOString().slice(0, 10);

    return FarmerHistoryService.getFarmerBillingHistory(adminId, customer.id, start, end);
  },
};
