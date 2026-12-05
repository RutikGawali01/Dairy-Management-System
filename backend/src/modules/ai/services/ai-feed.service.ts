import { getAvailableStock } from "../../foodPurchases/foodPurchase.service.js";
import { cache } from "../../../services/cache.service.js";
import { cacheTtlConfig } from "../../../config/cacheTtl.js";
import { buildScopeHash, cacheKeys } from "../../../utils/cacheKeys.js";
import { AiFeedStockDto, AiPaginatedResult } from "../ai.types.js";

export const aiFeedService = {
  async getFeedStock(
    adminId: string,
    page: number,
    limit: number,
    scopeHash = buildScopeHash({ dairyId: adminId, role: "OWNER", actorType: "AI_SERVICE" })
  ): Promise<{ totalStockQuantity: number; totalStockValue: number } & AiPaginatedResult<AiFeedStockDto>> {
    return cache.getOrSetVersioned({
      dairyId: adminId,
      domain: "inventory",
      ttlSeconds: cacheTtlConfig.currentInventory,
      buildKey: (version) =>
        cacheKeys.inventorySummary({ dairyId: adminId, version, scopeHash, filters: { page, limit } }),
      loader: async () => {
        const stockRows = await getAvailableStock(adminId);

        const mapped: AiFeedStockDto[] = stockRows.map((row) => {
          const remaining = Number(row.remainingQuantity || 0);
          const unitPrice = Number(row.sellRate || row.buyRate || 0);
          return {
            purchaseId: row.id,
            feedName: row.foodName,
            dealerName: row.dealer?.name ?? "Unknown",
            remainingQuantity: remaining,
            unitPrice,
            totalValue: Number((remaining * unitPrice).toFixed(2)),
          };
        });

        const totalStockQuantity = Number(
          mapped.reduce((sum, item) => sum + item.remainingQuantity, 0).toFixed(2)
        );
        const totalStockValue = Number(
          mapped.reduce((sum, item) => sum + item.totalValue, 0).toFixed(2)
        );

        const total = mapped.length;
        const offset = (page - 1) * limit;

        return {
          totalStockQuantity,
          totalStockValue,
          items: mapped.slice(offset, offset + limit),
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

