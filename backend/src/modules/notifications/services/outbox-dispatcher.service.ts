import crypto from "crypto";
import {
  NotificationEventType,
  NotificationOutboxStatus,
  NotificationPriority,
  NotificationStatus,
  type PrismaClient,
} from "@prisma/client";
import logger from "../../../config/logger.js";
import {
  calculateOutboxBackoffDelayMs,
  loadOutboxConfig,
  type OutboxConfig,
} from "../config/outbox.config.js";
import {
  buildSmsCorrelationId,
  BullMqSmsNotificationProducer,
  type NotificationQueueProducer,
} from "../queues/sms-notification.queue.js";
import { computeEffectiveBullMqPriority } from "../utils/sms-priority.strategy.js";

interface ClaimedOutboxItem {
  outboxId: string;
  notificationId: string;
  adminId: string;
  publishAttemptCount: number;
  claimToken: string;
  eventType: NotificationEventType;
  dbPriority: NotificationPriority;
  createdAt: Date;
}

export interface OutboxDispatchCycleResult {
  claimed: number;
  published: number;
  failed: number;
  staleRejected: number;
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/redis(s)?:\/\/[^\s@]+@/gi, "redis$1://[REDACTED]@")
    .slice(0, 500);
}

/**
 * Concurrency-safe background outbox dispatcher.
 * Claims eligible PENDING/FAILED outbox rows using short PostgreSQL row-locked lease transactions,
 * publishes jobs to BullMQ outside any DB transaction, and marks PUBLISHED only after queue acknowledgement.
 */
export class OutboxDispatcherService {
  private readonly prisma: PrismaClient;
  private readonly producer: NotificationQueueProducer;
  private readonly config: OutboxConfig;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private inFlight: Promise<OutboxDispatchCycleResult> | null = null;

  constructor(params: {
    prisma: PrismaClient;
    producer: NotificationQueueProducer;
    config?: OutboxConfig;
  }) {
    this.prisma = params.prisma;
    this.producer = params.producer;
    this.config = params.config ?? loadOutboxConfig();
  }

  isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (!this.config.enabled || this.running) {
      return;
    }

    this.running = true;
    logger.info("Notification outbox dispatcher started", {
      batchSize: this.config.batchSize,
      pollIntervalMs: this.config.pollIntervalMs,
      leaseDurationMs: this.config.leaseDurationMs,
    });

    this.scheduleNextPoll(0);
  }

  private scheduleNextPoll(delayMs: number): void {
    if (!this.running) return;
    this.timer = setTimeout(async () => {
      if (!this.running) return;
      try {
        await this.runOnce();
      } catch (err) {
        logger.error("Outbox dispatcher poll cycle error", {
          error: sanitizeErrorMessage(err),
        });
      } finally {
        if (this.running) {
          this.scheduleNextPoll(this.config.pollIntervalMs);
        }
      }
    }, delayMs);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlight) {
      await this.inFlight;
    }
    logger.info("Notification outbox dispatcher stopped");
  }

  async runOnce(): Promise<OutboxDispatchCycleResult> {
    if (this.inFlight) {
      return this.inFlight;
    }

    this.inFlight = this.executeCycle();
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  private async executeCycle(): Promise<OutboxDispatchCycleResult> {
    const claimedItems = await this.claimBatch();
    if (claimedItems.length === 0) {
      return { claimed: 0, published: 0, failed: 0, staleRejected: 0 };
    }

    let published = 0;
    let failed = 0;
    let staleRejected = 0;

    for (const item of claimedItems) {
      try {
        await this.producer.enqueue(
          {
            notificationId: item.notificationId,
            adminId: item.adminId,
            correlationId: buildSmsCorrelationId(item.notificationId),
            priority: computeEffectiveBullMqPriority({
              eventType: item.eventType,
              dbPriority: item.dbPriority,
              createdAt: item.createdAt,
            }),
          },
          this.config.redisOperationTimeoutMs,
          { replaceTerminalJob: true }
        );

        const acked = await this.markPublished(item);
        if (acked) {
          published++;
        } else {
          staleRejected++;
        }
      } catch (err) {
        failed++;
        await this.markPublishFailed(item, err);
      }
    }

    return {
      claimed: claimedItems.length,
      published,
      failed,
      staleRejected,
    };
  }

  /**
   * Short PostgreSQL transaction: atomically claims eligible rows via FOR UPDATE SKIP LOCKED
   * and assigns a durable lease (claimToken + leaseExpiresAt). Never calls Redis inside TX.
   */
  private async claimBatch(): Promise<ClaimedOutboxItem[]> {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + this.config.leaseDurationMs);

    return this.prisma.$transaction(async (tx) => {
      const candidates = await tx.$queryRaw<
        Array<{
          outboxId: string;
          notificationId: string;
          adminId: string;
          publishAttemptCount: number;
          eventType: NotificationEventType;
          dbPriority: NotificationPriority;
          createdAt: Date;
        }>
      >`
        SELECT
          o.id AS "outboxId",
          o."notificationId" AS "notificationId",
          o."adminId" AS "adminId",
          o."publishAttemptCount" AS "publishAttemptCount",
          n."eventType" AS "eventType",
          n.priority AS "dbPriority",
          n."createdAt" AS "createdAt"
        FROM notification_outbox o
        INNER JOIN notifications n
          ON n.id = o."notificationId" AND n."adminId" = o."adminId"
        WHERE o.status IN ('PENDING'::"NotificationOutboxStatus", 'FAILED'::"NotificationOutboxStatus")
          AND (o."nextRetryAt" IS NULL OR o."nextRetryAt" <= ${now})
          AND (o."claimToken" IS NULL OR o."leaseExpiresAt" IS NULL OR o."leaseExpiresAt" <= ${now})
          AND n.status = 'PENDING'::"NotificationStatus"
          AND (n."expiresAt" IS NULL OR n."expiresAt" > ${now})
        ORDER BY
          CASE WHEN n.priority = 'HIGH'::"NotificationPriority" THEN 0 ELSE 1 END ASC,
          o."createdAt" ASC,
          o.id ASC
        LIMIT ${this.config.batchSize}
        FOR UPDATE OF o SKIP LOCKED
      `;

      if (candidates.length === 0) {
        return [];
      }

      const claimed: ClaimedOutboxItem[] = [];
      for (const row of candidates) {
        const claimToken = crypto.randomUUID();
        await tx.notificationOutbox.update({
          where: { id: row.outboxId },
          data: {
            claimToken,
            claimedAt: now,
            leaseExpiresAt,
          },
        });
        claimed.push({
          outboxId: row.outboxId,
          notificationId: row.notificationId,
          adminId: row.adminId,
          publishAttemptCount: row.publishAttemptCount,
          claimToken,
          eventType: row.eventType,
          dbPriority: row.dbPriority,
          createdAt: row.createdAt,
        });
      }

      return claimed;
    });
  }

  private async markPublished(item: ClaimedOutboxItem): Promise<boolean> {
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const outboxRes = await tx.notificationOutbox.updateMany({
        where: {
          id: item.outboxId,
          claimToken: item.claimToken,
          leaseExpiresAt: { gt: now },
        },
        data: {
          status: NotificationOutboxStatus.PUBLISHED,
          publishedAt: now,
          lastErrorCode: null,
          lastErrorMessage: null,
          nextRetryAt: null,
          claimToken: null,
          claimedAt: null,
          leaseExpiresAt: null,
        },
      });

      if (outboxRes.count === 0) {
        return false;
      }

      await tx.notification.updateMany({
        where: {
          id: item.notificationId,
          adminId: item.adminId,
          status: NotificationStatus.PENDING,
        },
        data: {
          status: NotificationStatus.QUEUED,
        },
      });

      return true;
    });

    if (!updated) {
      logger.warn("Stale outbox claim rejected during markPublished", {
        outboxId: item.outboxId,
        notificationId: item.notificationId,
      });
    }

    return updated;
  }

  private async markPublishFailed(item: ClaimedOutboxItem, err: unknown): Promise<void> {
    const nextAttemptCount = item.publishAttemptCount + 1;
    const delayMs = calculateOutboxBackoffDelayMs(
      nextAttemptCount,
      this.config.retryBaseDelayMs,
      this.config.retryMaxDelayMs
    );
    const nextRetryAt = new Date(Date.now() + delayMs);
    const errorCode =
      typeof (err as any)?.code === "string"
        ? String((err as any).code).slice(0, 64)
        : "QUEUE_PUBLISH_FAILED";
    const errorMessage = sanitizeErrorMessage(err);

    const res = await this.prisma.notificationOutbox.updateMany({
      where: {
        id: item.outboxId,
        claimToken: item.claimToken,
      },
      data: {
        status: NotificationOutboxStatus.FAILED,
        publishAttemptCount: nextAttemptCount,
        lastErrorCode: errorCode,
        lastErrorMessage: errorMessage,
        nextRetryAt,
        claimToken: null,
        claimedAt: null,
        leaseExpiresAt: null,
      },
    });

    logger.warn("Outbox publish failed; scheduled retry", {
      outboxId: item.outboxId,
      notificationId: item.notificationId,
      publishAttemptCount: nextAttemptCount,
      nextRetryAt: nextRetryAt.toISOString(),
      errorCode,
      claimUpdated: res.count > 0,
    });
  }
}

export function createOutboxDispatcher(prisma: PrismaClient): {
  dispatcher: OutboxDispatcherService;
  producer: BullMqSmsNotificationProducer;
} {
  const config = loadOutboxConfig();
  const producer = new BullMqSmsNotificationProducer();
  const dispatcher = new OutboxDispatcherService({
    prisma,
    producer,
    config,
  });
  return { dispatcher, producer };
}

