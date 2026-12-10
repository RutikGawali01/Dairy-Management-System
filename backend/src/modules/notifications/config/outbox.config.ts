import { z } from "zod";

export interface OutboxConfig {
  enabled: boolean;
  batchSize: number;
  pollIntervalMs: number;
  leaseDurationMs: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  redisOperationTimeoutMs: number;
  reconciliationIntervalMs: number;
  reconciliationBatchSize: number;
}

const outboxConfigSchema = z
  .object({
    enabled: z.boolean(),
    batchSize: z.coerce.number().int().min(1).max(500),
    pollIntervalMs: z.coerce.number().int().min(200).max(300_000),
    leaseDurationMs: z.coerce.number().int().min(5000).max(300_000),
    retryBaseDelayMs: z.coerce.number().int().min(200).max(60_000),
    retryMaxDelayMs: z.coerce.number().int().min(1000).max(3_600_000),
    redisOperationTimeoutMs: z.coerce.number().int().min(500).max(30_000),
    reconciliationIntervalMs: z.coerce.number().int().min(1000).max(3_600_000),
    reconciliationBatchSize: z.coerce.number().int().min(1).max(500),
  })
  .superRefine((data, ctx) => {
    if (data.retryMaxDelayMs < data.retryBaseDelayMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["retryMaxDelayMs"],
        message: "OUTBOX_RETRY_MAX_DELAY_MS must be >= OUTBOX_RETRY_BASE_DELAY_MS",
      });
    }
    if (data.leaseDurationMs <= data.redisOperationTimeoutMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["leaseDurationMs"],
        message: "OUTBOX_LEASE_DURATION_MS must be > OUTBOX_REDIS_OPERATION_TIMEOUT_MS",
      });
    }
  });

function parseBool(val: string | undefined): boolean {
  return val?.trim().toLowerCase() === "true";
}

export function loadOutboxConfig(env: NodeJS.ProcessEnv = process.env): OutboxConfig {
  const parsed = outboxConfigSchema.safeParse({
    enabled: parseBool(env.NOTIFICATION_OUTBOX_ENABLED),
    batchSize: env.OUTBOX_BATCH_SIZE || 50,
    pollIntervalMs: env.OUTBOX_POLL_INTERVAL_MS || 2000,
    leaseDurationMs: env.OUTBOX_LEASE_DURATION_MS || 30000,
    retryBaseDelayMs: env.OUTBOX_RETRY_BASE_DELAY_MS || 2000,
    retryMaxDelayMs: env.OUTBOX_RETRY_MAX_DELAY_MS || 60000,
    redisOperationTimeoutMs: env.OUTBOX_REDIS_OPERATION_TIMEOUT_MS || 5000,
    reconciliationIntervalMs: env.OUTBOX_RECONCILIATION_INTERVAL_MS || 60000,
    reconciliationBatchSize: env.OUTBOX_RECONCILIATION_BATCH_SIZE || 100,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid notification outbox configuration: ${details}`);
  }

  return parsed.data;
}

export function calculateOutboxBackoffDelayMs(
  publishAttemptCount: number,
  baseDelayMs: number,
  maxDelayMs: number
): number {
  const exponent = Math.max(0, publishAttemptCount - 1);
  const raw = baseDelayMs * Math.pow(2, exponent);
  return Math.min(raw, maxDelayMs);
}

