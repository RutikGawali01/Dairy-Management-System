import { cache } from "./cache.service.js";
import { cacheKeys } from "../utils/cacheKeys.js";

function toDateKey(date?: string | Date): string | null {
  if (!date) return null;
  if (date instanceof Date) return date.toISOString().slice(0, 10);
  return String(date).slice(0, 10);
}

export const cacheInvalidation = {
  async onMilkCollectionChanged(
    adminId: string,
    options?: { previousDate?: string | Date; updatedDate?: string | Date }
  ): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const dates = new Set<string>([today]);
    const prev = toDateKey(options?.previousDate);
    const next = toDateKey(options?.updatedDate);
    if (prev) dates.add(prev);
    if (next) dates.add(next);

    await Promise.all([
      cache.bumpDomainVersion(adminId, "collection"),
      cache.bumpDomainVersion(adminId, "analytics"),
      ...Array.from(dates).map((d) => cache.del(cacheKeys.todayMilkEntries(adminId, d))),
      cache.clearPattern(`milk-entries-by-date:*:${adminId}:*`),
      cache.clearPattern(`milk-entries-by-date:${adminId}:*`),
    ]);
  },

  async onFarmerChanged(
    adminId: string,
    _options?: { oldCode?: string; newCode?: string }
  ): Promise<void> {
    await Promise.all([
      cache.bumpDomainVersion(adminId, "farmer"),
      cache.bumpDomainVersion(adminId, "analytics"),
      cache.bumpDomainVersion(adminId, "collection"),
      cache.clearPattern(`billing:farmers:${adminId}:*`),
    ]);
  },

  async onFeedInventoryChanged(adminId: string): Promise<void> {
    await Promise.all([
      cache.bumpDomainVersion(adminId, "inventory"),
      cache.bumpDomainVersion(adminId, "analytics"),
    ]);
  },

  async onFinancialChanged(
    adminId: string,
    options?: { settledMilkEntries?: boolean }
  ): Promise<void> {
    const tasks: Promise<unknown>[] = [
      cache.bumpDomainVersion(adminId, "analytics"),
      cache.bumpDomainVersion(adminId, "farmer"),
    ];
    if (options?.settledMilkEntries) {
      const today = new Date().toISOString().slice(0, 10);
      tasks.push(
        cache.bumpDomainVersion(adminId, "collection"),
        cache.del(cacheKeys.todayMilkEntries(adminId, today)),
        cache.clearPattern(`milk-entries-by-date:*:${adminId}:*`),
        cache.clearPattern(`milk-entries-by-date:${adminId}:*`)
      );
    }
    await Promise.all(tasks);
  },
};

