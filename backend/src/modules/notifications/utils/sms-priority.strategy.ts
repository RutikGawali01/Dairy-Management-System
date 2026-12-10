import { NotificationEventType, NotificationPriority } from "@prisma/client";

/**
 * Approved Phase 8C BullMQ priority mapping (smaller positive integers = higher priority).
 * Note: `MILK_COLLECTION_REVERSED` is intentionally omitted pending explicit business approval;
 * `resolveBaseBullMqPriority` derives a conservative fallback from its DB `NotificationPriority`.
 */
export const EVENT_BULLMQ_PRIORITIES: Partial<Record<NotificationEventType, number>> = {
  [NotificationEventType.PAYMENT_REVERSED]: 1,
  [NotificationEventType.PAYMENT_RECORDED]: 2,
  [NotificationEventType.ADVANCE_ISSUED]: 3,
  [NotificationEventType.ADVANCE_REPAID]: 3,
  [NotificationEventType.BILL_SETTLED]: 4,
  [NotificationEventType.MILK_COLLECTION_CORRECTED]: 5,
  [NotificationEventType.FEED_SALE_CREATED]: 6,
  [NotificationEventType.MILK_COLLECTION_CREATED]: 7,
  [NotificationEventType.DAILY_MILK_SUMMARY]: 8,
};

export interface PriorityAgingConfig {
  agingStepMs: number;
  maxAgeBoost: number;
}

export function loadPriorityAgingConfig(
  env: NodeJS.ProcessEnv = process.env
): PriorityAgingConfig {
  const rawStep = Number(env.SMS_PRIORITY_AGING_STEP_MS || 120_000);
  const agingStepMs =
    Number.isFinite(rawStep) && rawStep >= 10_000 && rawStep <= 3_600_000
      ? Math.floor(rawStep)
      : 120_000;

  const rawMaxBoost = Number(env.SMS_PRIORITY_MAX_AGE_BOOST || 6);
  const maxAgeBoost =
    Number.isInteger(rawMaxBoost) && rawMaxBoost >= 0 && rawMaxBoost <= 10
      ? rawMaxBoost
      : 6;

  return { agingStepMs, maxAgeBoost };
}

export function resolveBaseBullMqPriority(
  eventType: NotificationEventType,
  dbPriority?: NotificationPriority
): number {
  const mapped = EVENT_BULLMQ_PRIORITIES[eventType];
  if (mapped !== undefined) {
    return mapped;
  }
  // Conservative fallback for unmapped events (e.g. MILK_COLLECTION_REVERSED -> HIGH -> 5)
  return dbPriority === NotificationPriority.HIGH ? 5 : 7;
}

/**
 * Computes effective BullMQ job priority with bounded aging so lower-priority milk
 * notifications cannot be indefinitely starved by continuous high-priority traffic.
 * Always returns a positive integer >= 1 (never 0).
 */
export function computeEffectiveBullMqPriority(params: {
  eventType: NotificationEventType;
  dbPriority?: NotificationPriority;
  createdAt?: Date;
  now?: Date;
  agingConfig?: PriorityAgingConfig;
}): number {
  const basePriority = resolveBaseBullMqPriority(
    params.eventType,
    params.dbPriority
  );

  if (!params.createdAt) {
    return Math.max(1, basePriority);
  }

  const now = params.now ?? new Date();
  const cfg = params.agingConfig ?? loadPriorityAgingConfig();
  const waitMs = Math.max(0, now.getTime() - params.createdAt.getTime());
  const rawBoost = Math.floor(waitMs / cfg.agingStepMs);
  const boundedBoost = Math.min(cfg.maxAgeBoost, rawBoost);

  return Math.max(1, basePriority - boundedBoost);
}

