function parseTtlSeconds(envVar: string | undefined, defaultSeconds: number): number {
  if (envVar === undefined || envVar.trim() === "") {
    return defaultSeconds;
  }
  const parsed = Number.parseInt(envVar, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return defaultSeconds;
  }
  return parsed;
}

export const cacheTtlConfig = {
  farmerReference: parseTtlSeconds(process.env.CACHE_TTL_FARMER_SEC, 600), // 10 min
  todayCollection: parseTtlSeconds(process.env.CACHE_TTL_TODAY_COLLECTION_SEC, 30), // 30 sec
  currentInventory: parseTtlSeconds(process.env.CACHE_TTL_INVENTORY_SEC, 30), // 30 sec
  monthlyAnalytics: parseTtlSeconds(process.env.CACHE_TTL_MONTHLY_ANALYTICS_SEC, 120), // 2 min
  historicalAnalytics: parseTtlSeconds(process.env.CACHE_TTL_HISTORICAL_ANALYTICS_SEC, 900), // 15 min
  outstandingPayments: parseTtlSeconds(process.env.CACHE_TTL_OUTSTANDING_PAYMENTS_SEC, 0), // Disabled initially
  anomalyInsights: parseTtlSeconds(process.env.CACHE_TTL_ANOMALY_INSIGHTS_SEC, 600), // 10 min
  milkEntriesByDate: parseTtlSeconds(process.env.CACHE_TTL_MILK_ENTRIES_BY_DATE_SEC, 120), // 2 min
  adminSession: parseTtlSeconds(process.env.CACHE_TTL_ADMIN_SESSION_SEC, 300), // 5 min
  adminByMobile: parseTtlSeconds(process.env.CACHE_TTL_ADMIN_MOBILE_SEC, 600), // 10 min
};

/**
 * Selects TTL based on whether the queried date range includes today, the current month,
 * or strictly historical periods.
 */
export function resolveAnalyticsTtl(startDate?: string, endDate?: string): number {
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const currentMonthPrefix = todayIso.slice(0, 7); // YYYY-MM

  const effectiveEnd = endDate || startDate || todayIso;
  const effectiveStart = startDate || effectiveEnd;

  if (effectiveStart === todayIso && effectiveEnd === todayIso) {
    return cacheTtlConfig.todayCollection;
  }
  if (effectiveEnd >= `${currentMonthPrefix}-01`) {
    return cacheTtlConfig.monthlyAnalytics;
  }
  return cacheTtlConfig.historicalAnalytics;
}

