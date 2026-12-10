import { Queue } from "bullmq";
import ApiError from "../../../utils/ApiError.js";

export const SMS_NOTIFICATION_QUEUE_NAME = "sms-notifications";
export const SMS_NOTIFICATION_JOB_NAME = "send-sms";

export interface SmsNotificationJobData {
  notificationId: string;
  adminId: string;
}

export interface EnqueueSmsNotificationResult {
  jobId: string;
  deduplicated: boolean;
}

export interface CheckJobExistsResult {
  jobId: string;
  exists: boolean;
}

export interface NotificationQueueProducer {
  enqueue(
    data: SmsNotificationJobData,
    timeoutMs?: number
  ): Promise<EnqueueSmsNotificationResult>;
  checkJobExists(
    data: SmsNotificationJobData,
    timeoutMs?: number
  ): Promise<CheckJobExistsResult>;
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

export function parseRedisConnectionOptions(
  redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379"
) {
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
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 5000,
    lazyConnect: true,
  };
}

export class BullMqSmsNotificationProducer implements NotificationQueueProducer {
  private queue: Queue<SmsNotificationJobData> | null = null;
  private readonly redisUrl?: string;

  constructor(redisUrl?: string) {
    this.redisUrl = redisUrl;
  }

  private getQueue(): Queue<SmsNotificationJobData> {
    if (!this.queue) {
      this.queue = new Queue<SmsNotificationJobData>(SMS_NOTIFICATION_QUEUE_NAME, {
        connection: parseRedisConnectionOptions(this.redisUrl),
        defaultJobOptions: {
          removeOnComplete: { age: 86_400, count: 10_000 },
          removeOnFail: { age: 604_800, count: 10_000 },
        },
      });
    }
    return this.queue;
  }

  async enqueue(
    data: SmsNotificationJobData,
    timeoutMs = 5000
  ): Promise<EnqueueSmsNotificationResult> {
    const jobId = buildSmsNotificationJobId(data.notificationId);
    const queue = this.getQueue();

    const payload: SmsNotificationJobData = {
      notificationId: data.notificationId,
      adminId: data.adminId,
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
          existing.data?.adminId !== payload.adminId
        ) {
          throw new ApiError(409, "Existing queue job identity mismatch", {
            code: "QUEUE_JOB_IDENTITY_MISMATCH",
          });
        }
        return { jobId, deduplicated: true };
      }

      const added = await Promise.race([
        queue.add(SMS_NOTIFICATION_JOB_NAME, payload, { jobId }),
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
        deduplicated: false,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async checkJobExists(
    data: SmsNotificationJobData,
    timeoutMs = 5000
  ): Promise<CheckJobExistsResult> {
    const jobId = buildSmsNotificationJobId(data.notificationId);
    const queue = this.getQueue();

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
        return { jobId, exists: false };
      }

      if (
        existing.data?.notificationId !== data.notificationId ||
        existing.data?.adminId !== data.adminId
      ) {
        throw new ApiError(409, "Existing queue job identity mismatch", {
          code: "QUEUE_JOB_IDENTITY_MISMATCH",
        });
      }

      return { jobId, exists: true };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async close(): Promise<void> {
    if (this.queue) {
      const q = this.queue;
      this.queue = null;
      await q.close();
    }
  }
}

