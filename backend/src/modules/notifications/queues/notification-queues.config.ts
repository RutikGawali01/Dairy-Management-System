import { z } from "zod";
import type { DefaultJobOptions } from "bullmq";

export const SMS_QUEUE_NAMES = {
  DISPATCH: "sms-dispatch-queue",
  DEAD_LETTER: "sms-dead-letter-queue",
  RECONCILIATION: "sms-reconciliation-queue",
} as const;

export const SMS_JOB_NAMES = {
  SEND_SMS: "send-sms",
  DEAD_LETTER: "dead-letter",
  RECONCILE_SMS: "reconcile-sms",
} as const;

export interface SmsQueueConfig {
  dispatchAttempts: number;
  dispatchBackoffDelayMs: number;
  removeOnCompleteAgeSec: number;
  removeOnCompleteCount: number;
  removeOnFailAgeSec: number;
}

const smsQueueConfigSchema = z.object({
  dispatchAttempts: z.coerce.number().int().min(1).max(20),
  dispatchBackoffDelayMs: z.coerce.number().int().min(1000).max(3_600_000),
  removeOnCompleteAgeSec: z.coerce.number().int().min(60).max(2_592_000),
  removeOnCompleteCount: z.coerce.number().int().min(100).max(100_000),
  removeOnFailAgeSec: z.coerce.number().int().min(60).max(2_592_000),
});

export function loadSmsQueueConfig(
  env: NodeJS.ProcessEnv = process.env
): SmsQueueConfig {
  const parsed = smsQueueConfigSchema.safeParse({
    dispatchAttempts: env.SMS_MAX_ATTEMPTS || env.SMS_QUEUE_ATTEMPTS || 5,
    dispatchBackoffDelayMs: env.SMS_QUEUE_BACKOFF_DELAY_MS || 60_000,
    removeOnCompleteAgeSec: env.SMS_QUEUE_REMOVE_ON_COMPLETE_AGE_SEC || 86_400,
    removeOnCompleteCount: env.SMS_QUEUE_REMOVE_ON_COMPLETE_COUNT || 10_000,
    removeOnFailAgeSec: env.SMS_QUEUE_REMOVE_ON_FAIL_AGE_SEC || 604_800,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid SMS queue configuration: ${details}`);
  }

  return parsed.data;
}

export function buildDispatchDefaultJobOptions(
  cfg: SmsQueueConfig = loadSmsQueueConfig()
): DefaultJobOptions {
  return {
    attempts: cfg.dispatchAttempts,
    backoff: {
      type: "exponential",
      delay: cfg.dispatchBackoffDelayMs,
    },
    removeOnComplete: {
      age: cfg.removeOnCompleteAgeSec,
      count: cfg.removeOnCompleteCount,
    },
    removeOnFail: {
      age: cfg.removeOnFailAgeSec,
    },
  };
}

export function buildDeadLetterDefaultJobOptions(): DefaultJobOptions {
  return {
    attempts: 1,
    removeOnComplete: false,
    removeOnFail: false,
  };
}

export function buildReconciliationDefaultJobOptions(): DefaultJobOptions {
  return {
    attempts: 1,
    removeOnComplete: {
      age: 86_400,
      count: 10_000,
    },
    removeOnFail: {
      age: 604_800,
    },
  };
}

