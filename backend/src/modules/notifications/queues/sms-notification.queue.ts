import { Queue } from "bullmq";
import ApiError from "../../../utils/ApiError.js";
import {
  buildDeadLetterDefaultJobOptions,
  buildDispatchDefaultJobOptions,
  buildReconciliationDefaultJobOptions,
  loadSmsQueueConfig,
  SMS_JOB_NAMES,
  SMS_QUEUE_NAMES,
  type SmsQueueConfig,
} from "./notification-queues.config.js";

export const SMS_NOTIFICATION_QUEUE_NAME = SMS_QUEUE_NAMES.DISPATCH;
export const SMS_NOTIFICATION_JOB_NAME = SMS_JOB_NAMES.SEND_SMS;

export interface SmsJobData {
  notificationId: string;
  adminId: string;
  correlationId: string;
}

export interface FailedSmsJob {
  notificationId: string;
  adminId: string;
  originalJobId: string;
  failureReason: string;
  totalAttempts: number;
  failedAt: string;
}

export type SmsNotificationJobData = SmsJobData;

export function sanitizeDlqFailureReason(reason?: string): string {
  if (!reason) return "SMS delivery failed";
  return (
    reason
      .replace(/\+?\d[\d\s-]{6,}\d/g, "[REDACTED_PHONE]")
      .trim()
      .slice(0, 200) || "SMS delivery failed"
  );
}

export interface EnqueueSmsNotificationInput {
  notificationId: string;
  adminId: string;
  correlationId?: string;
  priority?: number;
  delayMs?: number;
}

export interface EnqueueSmsNotificationResult {
  jobId: string;
  correlationId: string;
  deduplicated: boolean;
}

export interface CheckJobExistsResult {
  jobId: string;
  correlationId: string;
  exists: boolean;
  state?: string;
}

export interface EnqueueOptions {
  replaceTerminalJob?: boolean;
}

export interface NotificationQueueProducer {
  enqueue(
    data: EnqueueSmsNotificationInput,
    timeoutMs?: number,
    options?: EnqueueOptions
  ): Promise<EnqueueSmsNotificationResult>;
  checkJobExists(
    data: EnqueueSmsNotificationInput,
    timeoutMs?: number
  ): Promise<CheckJobExistsResult>;
  enqueueDeadLetter(
    data: FailedSmsJob | SmsJobData,
    timeoutMs?: number,
    options?: EnqueueOptions
  ): Promise<EnqueueSmsNotificationResult>;
  enqueueReconciliation(
    data: SmsJobData,
    timeoutMs?: number,
    options?: EnqueueOptions
  ): Promise<EnqueueSmsNotificationResult>;
  close(): Promise<void>;
}

/**
 * Deterministic BullMQ-compatible job ID (avoids ':' which BullMQ disallows in custom jobIds).
 */
export function buildSmsNotificationJobId(notificationId: string): string {
  const trimmed = notificationId.trim();
  if (!trimmed || trimmed.includes(":")) {
    throw new ApiError(400, "Invalid notificationId for BullMQ jobId", {
      code: "INVALID_QUEUE_JOB_ID",
    });
  }
  return `sms-notification-${trimmed}`;
}

/**
 * Deterministic correlationId that remains consistent across retries,
 * dispatcher restarts, and Redis lost-job reconciliation.
 */
export function buildSmsCorrelationId(notificationId: string): string {
  const trimmed = notificationId.trim();
  if (!trimmed) {
    throw new ApiError(400, "Invalid notificationId for correlationId", {
      code: "INVALID_CORRELATION_ID",
    });
  }
  return `corr-${trimmed}`;
}

export function buildDeadLetterJobId(notificationId: string): string {
  return `dlq-sms-${notificationId.trim()}`;
}

export function buildReconciliationJobId(notificationId: string): string {
  return `reconcile-sms-${notificationId.trim()}`;
}

export function resolveQueueRedisUrl(
  explicitUrl?: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  return (
    explicitUrl?.trim() ||
    env.QUEUE_REDIS_URL?.trim() ||
    env.REDIS_URL?.trim() ||
    "redis://127.0.0.1:6379"
  );
}

function parseBaseRedisUrl(redisUrl: string) {
  const parsed = new URL(redisUrl);
  const isTls = parsed.protocol === "rediss:";
  const dbPath = parsed.pathname?.replace("/", "");
  const db = dbPath ? Number(dbPath) : undefined;

  return {
    host: parsed.hostname || "127.0.0.1",
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: Number.isFinite(db) ? db : undefined,
    tls: isTls ? {} : undefined,
    connectTimeout: 5000,
  };
}

/**
 * Producer Redis connection options: bounded fast-fail so Redis outages
 * do not block business requests or outbox polling.
 */
export function parseProducerRedisConnectionOptions(redisUrl?: string) {
  return {
    ...parseBaseRedisUrl(resolveQueueRedisUrl(redisUrl)),
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    lazyConnect: true,
  };
}

/**
 * Worker Redis connection options: supports BullMQ blocking commands
 * (maxRetriesPerRequest: null) and automatic reconnect recovery.
 */
export function parseWorkerRedisConnectionOptions(redisUrl?: string) {
  return {
    ...parseBaseRedisUrl(resolveQueueRedisUrl(redisUrl)),
    maxRetriesPerRequest: null as null,
    enableOfflineQueue: true,
    retryStrategy(times: number) {
      return Math.min(times * 1000, 30_000);
    },
  };
}

export const parseRedisConnectionOptions = parseProducerRedisConnectionOptions;

export class BullMqSmsNotificationProducer implements NotificationQueueProducer {
  private dispatchQueue: Queue<SmsJobData> | null = null;
  private deadLetterQueue: Queue<SmsJobData> | null = null;
  private reconciliationQueue: Queue<SmsJobData> | null = null;
  private readonly redisUrl?: string;
  private readonly queueConfig: SmsQueueConfig;

  constructor(redisUrl?: string, queueConfig?: SmsQueueConfig) {
    this.redisUrl = redisUrl;
    this.queueConfig = queueConfig ?? loadSmsQueueConfig();
  }

  getDispatchQueue(): Queue<SmsJobData> {
    if (!this.dispatchQueue) {
      this.dispatchQueue = new Queue<SmsJobData>(SMS_QUEUE_NAMES.DISPATCH, {
        connection: parseProducerRedisConnectionOptions(this.redisUrl),
        defaultJobOptions: buildDispatchDefaultJobOptions(this.queueConfig),
      });
    }
    return this.dispatchQueue;
  }

  getDeadLetterQueue(): Queue<SmsJobData> {
    if (!this.deadLetterQueue) {
      this.deadLetterQueue = new Queue<SmsJobData>(SMS_QUEUE_NAMES.DEAD_LETTER, {
        connection: parseProducerRedisConnectionOptions(this.redisUrl),
        defaultJobOptions: buildDeadLetterDefaultJobOptions(),
      });
    }
    return this.deadLetterQueue;
  }

  getReconciliationQueue(): Queue<SmsJobData> {
    if (!this.reconciliationQueue) {
      this.reconciliationQueue = new Queue<SmsJobData>(
        SMS_QUEUE_NAMES.RECONCILIATION,
        {
          connection: parseProducerRedisConnectionOptions(this.redisUrl),
          defaultJobOptions: buildReconciliationDefaultJobOptions(),
        }
      );
    }
    return this.reconciliationQueue;
  }

  async enqueue(
    data: EnqueueSmsNotificationInput,
    timeoutMs = 5000,
    options?: EnqueueOptions
  ): Promise<EnqueueSmsNotificationResult> {
    const jobId = buildSmsNotificationJobId(data.notificationId);
    const correlationId =
      data.correlationId?.trim() || buildSmsCorrelationId(data.notificationId);
    const queue = this.getDispatchQueue();

    const payload: SmsJobData = {
      notificationId: data.notificationId,
      adminId: data.adminId,
      correlationId,
    };

    let timer: NodeJS.Timeout | undefined;
    try {
      const existing = await Promise.race([
        queue.getJob(jobId),
        new Promise<undefined>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Redis getJob timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
          timer.unref();
        }),
      ]);
      if (timer) clearTimeout(timer);

      if (existing) {
        if (
          existing.data?.notificationId !== payload.notificationId ||
          existing.data?.adminId !== payload.adminId ||
          existing.data?.correlationId !== payload.correlationId
        ) {
          throw new ApiError(409, "Existing queue job identity mismatch", {
            code: "QUEUE_JOB_IDENTITY_MISMATCH",
          });
        }
        if (options?.replaceTerminalJob) {
          const state = await existing.getState();
          if (state === "failed" || state === "completed") {
            await existing.remove();
          } else {
            return { jobId, correlationId, deduplicated: true };
          }
        } else {
          return { jobId, correlationId, deduplicated: true };
        }
      }

      const safePriority =
        data.priority !== undefined && Number.isFinite(data.priority)
          ? Math.max(1, Math.floor(data.priority))
          : undefined;

      const safeDelay =
        data.delayMs !== undefined && Number.isFinite(data.delayMs) && data.delayMs > 0
          ? Math.floor(data.delayMs)
          : undefined;

      const added = await Promise.race([
        queue.add(SMS_JOB_NAMES.SEND_SMS, payload, {
          jobId,
          ...(safePriority !== undefined ? { priority: safePriority } : {}),
          ...(safeDelay !== undefined ? { delay: safeDelay } : {}),
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Redis queue.add timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
          timer.unref();
        }),
      ]);

      return {
        jobId: String(added.id ?? jobId),
        correlationId,
        deduplicated: false,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async checkJobExists(
    data: EnqueueSmsNotificationInput,
    timeoutMs = 5000
  ): Promise<CheckJobExistsResult> {
    const jobId = buildSmsNotificationJobId(data.notificationId);
    const correlationId =
      data.correlationId?.trim() || buildSmsCorrelationId(data.notificationId);
    const queue = this.getDispatchQueue();

    let timer: NodeJS.Timeout | undefined;
    try {
      const existing = await Promise.race([
        queue.getJob(jobId),
        new Promise<undefined>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Redis getJob timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
          timer.unref();
        }),
      ]);

      if (!existing) {
        return { jobId, correlationId, exists: false };
      }

      if (
        existing.data?.notificationId !== data.notificationId ||
        existing.data?.adminId !== data.adminId ||
        existing.data?.correlationId !== correlationId
      ) {
        throw new ApiError(409, "Existing queue job identity mismatch", {
          code: "QUEUE_JOB_IDENTITY_MISMATCH",
        });
      }

      const state = await existing.getState();
      return { jobId, correlationId, exists: true, state };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async enqueueSecondary(
    queue: Queue<SmsJobData>,
    jobName: string,
    jobId: string,
    data: SmsJobData,
    timeoutMs = 5000,
    options?: EnqueueOptions
  ): Promise<EnqueueSmsNotificationResult> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const existing = await Promise.race([
        queue.getJob(jobId),
        new Promise<undefined>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Redis getJob timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
          timer.unref();
        }),
      ]);
      if (timer) clearTimeout(timer);

      if (existing) {
        if (options?.replaceTerminalJob) {
          const state = await existing.getState();
          if (state === "failed" || state === "completed") {
            await existing.remove();
          } else {
            return {
              jobId,
              correlationId: data.correlationId,
              deduplicated: true,
            };
          }
        } else {
          return {
            jobId,
            correlationId: data.correlationId,
            deduplicated: true,
          };
        }
      }

      const added = await Promise.race([
        queue.add(jobName, data, { jobId }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Redis queue.add timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
          timer.unref();
        }),
      ]);

      return {
        jobId: String(added.id ?? jobId),
        correlationId: data.correlationId,
        deduplicated: false,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async enqueueDeadLetter(
    data: FailedSmsJob | SmsJobData,
    timeoutMs = 5000,
    options?: EnqueueOptions
  ): Promise<EnqueueSmsNotificationResult> {
    const jobId = buildDeadLetterJobId(data.notificationId);
    const correlationId = buildSmsCorrelationId(data.notificationId);
    const payload: FailedSmsJob =
      "originalJobId" in data
        ? {
            notificationId: data.notificationId,
            adminId: data.adminId,
            originalJobId: data.originalJobId,
            failureReason: sanitizeDlqFailureReason(data.failureReason),
            totalAttempts: data.totalAttempts,
            failedAt: data.failedAt,
          }
        : {
            notificationId: data.notificationId,
            adminId: data.adminId,
            originalJobId: buildSmsNotificationJobId(data.notificationId),
            failureReason: "SMS retries exhausted or permanent failure",
            totalAttempts: 0,
            failedAt: new Date().toISOString(),
          };

    const queue = this.getDeadLetterQueue();
    let timer: NodeJS.Timeout | undefined;
    try {
      const existing = await Promise.race([
        queue.getJob(jobId),
        new Promise<undefined>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Redis getJob timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
          timer.unref();
        }),
      ]);
      if (timer) clearTimeout(timer);

      if (existing) {
        if (options?.replaceTerminalJob) {
          const state = await existing.getState();
          if (state === "failed" || state === "completed") {
            await existing.remove();
          } else {
            return { jobId, correlationId, deduplicated: true };
          }
        } else {
          return { jobId, correlationId, deduplicated: true };
        }
      }

      const added = await Promise.race([
        queue.add(SMS_JOB_NAMES.DEAD_LETTER, payload as unknown as SmsJobData, { jobId }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Redis queue.add timed out after ${timeoutMs}ms`)),
            timeoutMs
          );
          timer.unref();
        }),
      ]);

      return {
        jobId: String(added.id ?? jobId),
        correlationId,
        deduplicated: false,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async enqueueReconciliation(
    data: SmsJobData,
    timeoutMs = 5000,
    options?: EnqueueOptions
  ): Promise<EnqueueSmsNotificationResult> {
    return this.enqueueSecondary(
      this.getReconciliationQueue(),
      SMS_JOB_NAMES.RECONCILE_SMS,
      buildReconciliationJobId(data.notificationId),
      data,
      timeoutMs,
      options
    );
  }

  async close(): Promise<void> {
    const toClose = [
      this.dispatchQueue,
      this.deadLetterQueue,
      this.reconciliationQueue,
    ].filter((q): q is Queue<SmsJobData> => q !== null);

    this.dispatchQueue = null;
    this.deadLetterQueue = null;
    this.reconciliationQueue = null;

    await Promise.all(toClose.map((q) => q.close()));
  }
}
