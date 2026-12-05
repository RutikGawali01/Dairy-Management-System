import { createHash } from "node:crypto";

export interface AuthorizationScopeInput {
  dairyId: string;
  role: string;
  actorType?: string;
  userId?: string;
  permissions?: string[];
}

function stableSortObject(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableSortObject);
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const v = record[key];
      if (v !== undefined) {
        sorted[key] = stableSortObject(v);
      }
    }
    return sorted;
  }
  if (typeof value === "string") {
    return value.trim();
  }
  return value;
}

export function hashNormalizedPayload(payload: unknown): string {
  const canonical = JSON.stringify(stableSortObject(payload));
  return createHash("sha256").update(canonical).digest("hex").slice(0, 16);
}

/**
 * Generates a short deterministic hash from trusted server-side authorization context.
 * Never includes JWTs, API keys, or unverified client fields.
 */
export function buildScopeHash(scope: AuthorizationScopeInput): string {
  return hashNormalizedPayload({
    dairyId: scope.dairyId,
    role: scope.role.toUpperCase(),
    actorType: scope.actorType || "USER",
    userId: scope.userId || "tenant",
    permissions: scope.permissions ? [...scope.permissions].sort() : [],
  });
}

export const cacheKeys = {
  milkEntriesByDate: (
    adminId: string,
    date: string,
    page: number,
    limit: number,
    version = 1
  ) => `milk-entries-by-date:v2:${adminId}:g${version}:${date}:${page}:${limit}`,

  todayMilkEntries: (adminId: string, date: string, version = 1) =>
    `today-milk-entries:v2:${adminId}:g${version}:${date}`,

  adminSession: (adminId: string) => `session:admin:${adminId}`,
  adminByMobile: (mobile: string) => `auth:admin:mobile:${mobile}`,
  billingFarmers: (adminId: string, search: string, page: number, limit: number) =>
    `billing:farmers:${adminId}:${search}:${page}:${limit}`,

  domainVersion: (dairyId: string, domain: string) => `cachever:v1:${dairyId}:${domain}`,

  farmerSearch: (params: {
    dairyId: string;
    version: number;
    scopeHash: string;
    filters: Record<string, unknown>;
  }) =>
    `farmer:v1:${params.dairyId}:g${params.version}:${params.scopeHash}:search:${hashNormalizedPayload(params.filters)}`,

  farmerLedger: (params: {
    dairyId: string;
    version: number;
    scopeHash: string;
    farmerId: string;
    from: string;
    to: string;
    filters: Record<string, unknown>;
  }) =>
    `farmer:v1:${params.dairyId}:g${params.version}:${params.scopeHash}:ledger:${params.farmerId}:${params.from}:${params.to}:${hashNormalizedPayload(params.filters)}`,

  collectionToday: (params: {
    dairyId: string;
    version: number;
    scopeHash: string;
    date: string;
    page: number;
    limit: number;
  }) =>
    `collection:v1:${params.dairyId}:g${params.version}:${params.scopeHash}:today:${params.date}:${params.page}:${params.limit}`,

  collectionSummary: (params: {
    dairyId: string;
    version: number;
    scopeHash: string;
    from: string;
    to: string;
    page: number;
    limit: number;
  }) =>
    `collection:v1:${params.dairyId}:g${params.version}:${params.scopeHash}:summary:${params.from}:${params.to}:${params.page}:${params.limit}`,

  inventorySummary: (params: {
    dairyId: string;
    version: number;
    scopeHash: string;
    filters?: Record<string, unknown>;
  }) =>
    `inventory:v1:${params.dairyId}:g${params.version}:${params.scopeHash}:summary:${hashNormalizedPayload(params.filters || {})}`,

  analytics: (params: {
    dairyId: string;
    version: number;
    scopeHash: string;
    metric: string;
    from: string;
    to: string;
    filters?: Record<string, unknown>;
  }) =>
    `analytics:v1:${params.dairyId}:g${params.version}:${params.scopeHash}:${params.metric}:${params.from}:${params.to}:${hashNormalizedPayload(params.filters || {})}`,
};
