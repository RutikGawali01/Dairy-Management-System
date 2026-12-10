import { getIstStartOfDay } from "../../rateChart/utils/dateUtils.js";

/**
 * Target Phase 7A retry schedule:
 * - Attempt 1: Immediate (0ms)
 * - Attempt 2 (after 1st failure): 1 minute (60,000ms)
 * - Attempt 3 (after 2nd failure): 2 minutes (120,000ms)
 * - Attempt 4 (after 3rd failure): 4 minutes (240,000ms)
 * - Attempt 5 (after 4th failure): 8 minutes (480,000ms)
 * - Final failure: Dead Letter Queue (bounded by persisted Notification.maxAttempts ceiling)
 */
export interface RetryDelayInput {
  attemptNumber: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  retryAfterMs?: number;
  jitterRatio?: number;
  randomFn?: () => number;
}

export function computeRetryDelayMs(input: RetryDelayInput): number {
  const baseDelayMs = input.baseDelayMs ?? 60_000;
  const maxDelayMs = input.maxDelayMs ?? 480_000;
  const jitterRatio = input.jitterRatio ?? 0.2;
  const randomFn = input.randomFn ?? Math.random;

  const exponent = Math.max(0, input.attemptNumber - 1);
  const exponentialDelay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, exponent));

  // Symmetric bounded jitter: [(1 - jitterRatio), (1 + jitterRatio)]
  const factor = 1 + (randomFn() * 2 - 1) * jitterRatio;
  const jitteredDelay = Math.max(1000, Math.round(exponentialDelay * factor));

  if (input.retryAfterMs !== undefined && input.retryAfterMs > 0) {
    return Math.max(jitteredDelay, input.retryAfterMs);
  }

  return jitteredDelay;
}

/**
 * Computes the next eligible IST (UTC+05:30) daily quota window (next IST midnight)
 * plus bounded jitter to avoid simultaneous thundering-herd retries.
 */
export function computeNextIstQuotaWindow(
  now: Date = new Date(),
  randomFn: () => number = Math.random
): Date {
  const todayIstStart = getIstStartOfDay(now);
  const nextIstMidnightMs = todayIstStart.getTime() + 24 * 60 * 60 * 1000;
  const jitterMs = Math.round(randomFn() * 30_000);
  return new Date(nextIstMidnightMs + jitterMs);
}

