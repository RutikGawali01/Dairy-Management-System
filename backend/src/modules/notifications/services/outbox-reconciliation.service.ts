import crypto from "crypto";
import {
  NotificationEventType,
  NotificationPriority,
  type PrismaClient,
} from "@prisma/client";
import logger from "../../../config/logger.js";
import { loadOutboxConfig, type OutboxConfig } from "../config/outbox.config.js";
import {
  buildSmsCorrelationId,
  BullMqSmsNotificationProducer,
  type NotificationQueueProducer,
} from "../queues/sms-notification.queue.js";
import { computeEffectiveBullMqPriority } from "../utils/sms-priority.strategy.js";

export interface OutboxReconciliationCycleResult {
  scanned: number;
  alreadyExists: number;
  recreated: number;
  lookupFailed: number;
  recreateFailed: number;
  skippedIneligible: number;
}

interface EligibleCandidate {
  outboxId: string;
  notificationId: string;
  adminId: string;
  eventType: NotificationEventType;
  dbPriority: NotificationPriority;
  createdAt: Date;
  nextRetryAt?: Date | null;
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/redis(s)?:\/\/[^\s@]+@/gi, "redis$1://[REDACTED]@")
    .slice(0, 500);
}

/**
 * Bounded background reconciliation service for lost Redis jobs.
 * Scans eligible QUEUED+PUBLISHED notifications with zero dispatch attempts
 * using deterministic cursor pagination (preventing starvation of later records),
 * checks BullMQ job existence, and recreates confirmed-missing jobs under a
 * database-backed lease.
 */
export class OutboxReconciliationService {
  private readonly prisma: PrismaClient;
  private readonly producer: NotificationQueueProducer;
  private readonly config: OutboxConfig;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private inFlight: Promise<OutboxReconciliationCycleResult> | null = null;
  private lastCursorId: string | null = null;
  private lastRetryCursorId: string | null = null;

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

  getCursor(): string | null {
    return this.lastCursorId;
  }

  resetCursor(): void {
    this.lastCursorId = null;
  }

  start(): void {
    if (!this.config.enabled || this.running) {
      return;
    }

    this.running = true;
    logger.info("Notification outbox reconciliation started", {
      batchSize: this.config.reconciliationBatchSize,
      intervalMs: this.config.reconciliationIntervalMs,
    });

    this.scheduleNext(this.config.reconciliationIntervalMs);
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    this.timer = setTimeout(async () => {
      if (!this.running) return;
      try {
        await this.runOnce();
      } catch (err) {
        logger.error("Outbox reconciliation cycle error", {
          error: sanitizeErrorMessage(err),
        });
      } finally {
        if (this.running) {
          this.scheduleNext(this.config.reconciliationIntervalMs);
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
    logger.info("Notification outbox reconciliation stopped");
  }

  async runOnce(): Promise<OutboxReconciliationCycleResult> {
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

  private async fetchEligibleBatch(): Promise<EligibleCandidate[]> {
    const now = new Date();
    const cursor = this.lastCursorId;
    const limit = this.config.reconciliationBatchSize;

    const rows = cursor
      ? await this.prisma.$queryRaw<EligibleCandidate[]>`
          SELECT
            o.id AS "outboxId",
            n.id AS "notificationId",
            n."adminId" AS "adminId",
            n."eventType" AS "eventType",
            n.priority AS "dbPriority",
            n."createdAt" AS "createdAt"
          FROM notifications n
          INNER JOIN notification_outbox o
            ON o."notificationId" = n.id AND o."adminId" = n."adminId"
          WHERE n.id > ${cursor}
            AND n.status = 'QUEUED'::"NotificationStatus"
            AND o.status = 'PUBLISHED'::"NotificationOutboxStatus"
            AND n."attemptCount" = 0
            AND n."gatewayMessageId" IS NULL
            AND n."acceptedAt" IS NULL
            AND n."sentAt" IS NULL
            AND n."deliveredAt" IS NULL
            AND (n."expiresAt" IS NULL OR n."expiresAt" > ${now})
            AND (o."claimToken" IS NULL OR o."leaseExpiresAt" IS NULL OR o."leaseExpiresAt" <= ${now})
            AND NOT EXISTS (
              SELECT 1 FROM notification_attempts a
              WHERE a."notificationId" = n.id
            )
          ORDER BY n.id ASC
          LIMIT ${limit}
        `
      : await this.prisma.$queryRaw<EligibleCandidate[]>`
          SELECT
            o.id AS "outboxId",
            n.id AS "notificationId",
            n."adminId" AS "adminId",
            n."eventType" AS "eventType",
            n.priority AS "dbPriority",
            n."createdAt" AS "createdAt"
          FROM notifications n
          INNER JOIN notification_outbox o
            ON o."notificationId" = n.id AND o."adminId" = n."adminId"
          WHERE n.status = 'QUEUED'::"NotificationStatus"
            AND o.status = 'PUBLISHED'::"NotificationOutboxStatus"
            AND n."attemptCount" = 0
            AND n."gatewayMessageId" IS NULL
            AND n."acceptedAt" IS NULL
            AND n."sentAt" IS NULL
            AND n."deliveredAt" IS NULL
            AND (n."expiresAt" IS NULL OR n."expiresAt" > ${now})
            AND (o."claimToken" IS NULL OR o."leaseExpiresAt" IS NULL OR o."leaseExpiresAt" <= ${now})
            AND NOT EXISTS (
              SELECT 1 FROM notification_attempts a
              WHERE a."notificationId" = n.id
            )
          ORDER BY n.id ASC
          LIMIT ${limit}
        `;

    if (rows.length < limit) {
      // Reached end of eligible set; wrap around on next cycle
      this.lastCursorId = null;
    } else {
      this.lastCursorId = rows[rows.length - 1].notificationId;
    }

    return rows;
  }

  /**
   * Short DB transaction: acquires row lock and rechecks ALL eligibility conditions
   * before assigning a lease to recreate the missing job.
   */
  private async claimForReconciliation(
    candidate: EligibleCandidate
  ): Promise<string | null> {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + this.config.leaseDurationMs);
    const claimToken = crypto.randomUUID();

    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ outboxId: string }>>`
        SELECT o.id AS "outboxId"
        FROM notification_outbox o
        INNER JOIN notifications n
          ON n.id = o."notificationId" AND n."adminId" = o."adminId"
        WHERE o.id = ${candidate.outboxId}
          AND n.id = ${candidate.notificationId}
          AND n."adminId" = ${candidate.adminId}
          AND n.status = 'QUEUED'::"NotificationStatus"
          AND o.status = 'PUBLISHED'::"NotificationOutboxStatus"
          AND n."attemptCount" = 0
          AND n."gatewayMessageId" IS NULL
          AND n."acceptedAt" IS NULL
          AND n."sentAt" IS NULL
          AND n."deliveredAt" IS NULL
          AND (n."expiresAt" IS NULL OR n."expiresAt" > ${now})
          AND (o."claimToken" IS NULL OR o."leaseExpiresAt" IS NULL OR o."leaseExpiresAt" <= ${now})
          AND NOT EXISTS (
            SELECT 1 FROM notification_attempts a
            WHERE a."notificationId" = n.id
          )
        FOR UPDATE OF o SKIP LOCKED
      `;

      if (rows.length === 0) {
        return null;
      }

      await tx.notificationOutbox.update({
        where: { id: candidate.outboxId },
        data: {
          claimToken,
          claimedAt: now,
          leaseExpiresAt,
        },
      });

      return claimToken;
    });
  }

  private async releaseClaim(
    outboxId: string,
    claimToken: string
  ): Promise<void> {
    await this.prisma.notificationOutbox.updateMany({
      where: { id: outboxId, claimToken },
      data: {
        claimToken: null,
        claimedAt: null,
        leaseExpiresAt: null,
      },
    });
  }

  private async executeCycle(): Promise<OutboxReconciliationCycleResult> {
    const candidates = await this.fetchEligibleBatch();

    let alreadyExists = 0;
    let recreated = 0;
    let lookupFailed = 0;
    let recreateFailed = 0;
    let skippedIneligible = 0;

    for (const candidate of candidates) {
      const correlationId = buildSmsCorrelationId(candidate.notificationId);
      let checkResult: { jobId: string; exists: boolean };
      try {
        checkResult = await this.producer.checkJobExists(
          {
            notificationId: candidate.notificationId,
            adminId: candidate.adminId,
            correlationId,
          },
          this.config.redisOperationTimeoutMs
        );
      } catch (err) {
        // Distinguish Redis lookup failure from confirmed missing job
        lookupFailed++;
        logger.warn("Outbox reconciliation Redis lookup failed; skipping", {
          notificationId: candidate.notificationId,
          error: sanitizeErrorMessage(err),
        });
        continue;
      }

      if (checkResult.exists) {
        alreadyExists++;
        continue;
      }

      const claimToken = await this.claimForReconciliation(candidate);
      if (!claimToken) {
        skippedIneligible++;
        continue;
      }

      try {
        await this.producer.enqueue(
          {
            notificationId: candidate.notificationId,
            adminId: candidate.adminId,
            correlationId,
            priority: computeEffectiveBullMqPriority({
              eventType: candidate.eventType,
              dbPriority: candidate.dbPriority,
              createdAt: candidate.createdAt,
            }),
          },
          this.config.redisOperationTimeoutMs
        );
        recreated++;
        logger.info("Reconciled missing BullMQ job", {
          notificationId: candidate.notificationId,
          jobId: checkResult.jobId,
        });
      } catch (err) {
        recreateFailed++;
        logger.warn("Failed to recreate missing BullMQ job during reconciliation", {
          notificationId: candidate.notificationId,
          error: sanitizeErrorMessage(err),
        });
      } finally {
        await this.releaseClaim(candidate.outboxId, claimToken).catch(() => {});
      }
    }

    const retryStats = await this.reconcileRetryScheduledBatch();

    return {
      scanned: candidates.length + retryStats.scanned,
      alreadyExists: alreadyExists + retryStats.alreadyExists,
      recreated: recreated + retryStats.recreated,
      lookupFailed: lookupFailed + retryStats.lookupFailed,
      recreateFailed: recreateFailed + retryStats.recreateFailed,
      skippedIneligible: skippedIneligible + retryStats.skippedIneligible,
    };
  }

  private async fetchEligibleRetryBatch(): Promise<EligibleCandidate[]> {
    const now = new Date();
    const cursor = this.lastRetryCursorId;
    const limit = this.config.reconciliationBatchSize;

    const rows = cursor
      ? await this.prisma.$queryRaw<EligibleCandidate[]>`
          SELECT
            o.id AS "outboxId",
            n.id AS "notificationId",
            n."adminId" AS "adminId",
            n."eventType" AS "eventType",
            n.priority AS "dbPriority",
            n."createdAt" AS "createdAt",
            n."nextRetryAt" AS "nextRetryAt"
          FROM notifications n
          INNER JOIN notification_outbox o
            ON o."notificationId" = n.id AND o."adminId" = n."adminId"
          WHERE n.id > ${cursor}
            AND n.status = 'RETRY_SCHEDULED'::"NotificationStatus"
            AND o.status = 'PUBLISHED'::"NotificationOutboxStatus"
            AND n."attemptCount" < n."maxAttempts"
            AND n."acceptedAt" IS NULL
            AND n."sentAt" IS NULL
            AND n."deliveredAt" IS NULL
            AND (n."expiresAt" IS NULL OR n."expiresAt" > ${now})
            AND (o."claimToken" IS NULL OR o."leaseExpiresAt" IS NULL OR o."leaseExpiresAt" <= ${now})
          ORDER BY n.id ASC
          LIMIT ${limit}
        `
      : await this.prisma.$queryRaw<EligibleCandidate[]>`
          SELECT
            o.id AS "outboxId",
            n.id AS "notificationId",
            n."adminId" AS "adminId",
            n."eventType" AS "eventType",
            n.priority AS "dbPriority",
            n."createdAt" AS "createdAt",
            n."nextRetryAt" AS "nextRetryAt"
          FROM notifications n
          INNER JOIN notification_outbox o
            ON o."notificationId" = n.id AND o."adminId" = n."adminId"
          WHERE n.status = 'RETRY_SCHEDULED'::"NotificationStatus"
            AND o.status = 'PUBLISHED'::"NotificationOutboxStatus"
            AND n."attemptCount" < n."maxAttempts"
            AND n."acceptedAt" IS NULL
            AND n."sentAt" IS NULL
            AND n."deliveredAt" IS NULL
            AND (n."expiresAt" IS NULL OR n."expiresAt" > ${now})
            AND (o."claimToken" IS NULL OR o."leaseExpiresAt" IS NULL OR o."leaseExpiresAt" <= ${now})
          ORDER BY n.id ASC
          LIMIT ${limit}
        `;

    if (rows.length < limit) {
      this.lastRetryCursorId = null;
    } else {
      this.lastRetryCursorId = rows[rows.length - 1].notificationId;
    }

    return rows;
  }

  private async claimRetryForReconciliation(
    candidate: EligibleCandidate
  ): Promise<{ claimToken: string; nextRetryAt: Date | null } | null> {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + this.config.leaseDurationMs);
    const claimToken = crypto.randomUUID();

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; nextRetryAt: Date | null }>
      >`
        SELECT n.id, n."nextRetryAt" AS "nextRetryAt"
        FROM notifications n
        INNER JOIN notification_outbox o
          ON o."notificationId" = n.id AND o."adminId" = n."adminId"
        WHERE o.id = ${candidate.outboxId}
          AND n.id = ${candidate.notificationId}
          AND n.status = 'RETRY_SCHEDULED'::"NotificationStatus"
          AND o.status = 'PUBLISHED'::"NotificationOutboxStatus"
          AND n."attemptCount" < n."maxAttempts"
          AND n."acceptedAt" IS NULL
          AND n."sentAt" IS NULL
          AND n."deliveredAt" IS NULL
          AND (n."expiresAt" IS NULL OR n."expiresAt" > ${now})
          AND (o."claimToken" IS NULL OR o."leaseExpiresAt" IS NULL OR o."leaseExpiresAt" <= ${now})
        FOR UPDATE OF o, n
      `;

      if (locked.length === 0) {
        return null;
      }

      await tx.notificationOutbox.update({
        where: { id: candidate.outboxId },
        data: {
          claimToken,
          claimedAt: now,
          leaseExpiresAt,
        },
      });

      return { claimToken, nextRetryAt: locked[0].nextRetryAt };
    });
  }

  private async reconcileRetryScheduledBatch(): Promise<OutboxReconciliationCycleResult> {
    const candidates = await this.fetchEligibleRetryBatch();
    if (candidates.length === 0) {
      return {
        scanned: 0,
        alreadyExists: 0,
        recreated: 0,
        lookupFailed: 0,
        recreateFailed: 0,
        skippedIneligible: 0,
      };
    }

    let alreadyExists = 0;
    let recreated = 0;
    let lookupFailed = 0;
    let recreateFailed = 0;
    let skippedIneligible = 0;

    for (const candidate of candidates) {
      const correlationId = buildSmsCorrelationId(candidate.notificationId);
      let checkResult: { jobId: string; exists: boolean; state?: string };
      try {
        checkResult = await this.producer.checkJobExists(
          {
            notificationId: candidate.notificationId,
            adminId: candidate.adminId,
            correlationId,
          },
          this.config.redisOperationTimeoutMs
        );
      } catch (err) {
        lookupFailed++;
        logger.warn("Retry reconciliation Redis lookup failed; skipping", {
          notificationId: candidate.notificationId,
          error: sanitizeErrorMessage(err),
        });
        continue;
      }

      const isUsableExisting =
        checkResult.exists &&
        checkResult.state !== "completed" &&
        checkResult.state !== "failed";

      if (isUsableExisting) {
        alreadyExists++;
        continue;
      }

      const claimed = await this.claimRetryForReconciliation(candidate);
      if (!claimed) {
        skippedIneligible++;
        continue;
      }

      try {
        const delayMs = claimed.nextRetryAt
          ? Math.max(0, claimed.nextRetryAt.getTime() - Date.now())
          : 0;
        await this.producer.enqueue(
          {
            notificationId: candidate.notificationId,
            adminId: candidate.adminId,
            correlationId,
            delayMs,
            priority: computeEffectiveBullMqPriority({
              eventType: candidate.eventType,
              dbPriority: candidate.dbPriority,
              createdAt: candidate.createdAt,
            }),
          },
          this.config.redisOperationTimeoutMs,
          { replaceTerminalJob: true }
        );
        recreated++;
        logger.info("Reconciled missing/terminal RETRY_SCHEDULED BullMQ job", {
          notificationId: candidate.notificationId,
          jobId: checkResult.jobId,
          delayMs,
        });
      } catch (err) {
        recreateFailed++;
        logger.warn("Failed to recreate RETRY_SCHEDULED BullMQ job", {
          notificationId: candidate.notificationId,
          error: sanitizeErrorMessage(err),
        });
      } finally {
        await this.releaseClaim(candidate.outboxId, claimed.claimToken).catch(() => {});
      }
    }

    return {
      scanned: candidates.length,
      alreadyExists,
      recreated,
      lookupFailed,
      recreateFailed,
      skippedIneligible,
    };
  }

  /**
   * Starvation prevention: ages already-waiting/prioritized BullMQ jobs in `sms-dispatch-queue`
   * using `job.changePriority({ priority })` so older milk notifications advance cleanly under
   * continuous high-priority traffic.
   */
  async ageWaitingDispatchJobs(
    batchSize = 100,
    now: Date = new Date()
  ): Promise<{ scanned: number; reprioritized: number }> {
    if (!(this.producer instanceof BullMqSmsNotificationProducer)) {
      return { scanned: 0, reprioritized: 0 };
    }

    const queue = this.producer.getDispatchQueue();
    const jobs = await queue.getJobs(["prioritized", "wait"], 0, batchSize - 1);
    if (jobs.length === 0) {
      return { scanned: 0, reprioritized: 0 };
    }

    const notifIds = jobs
      .map((j) => j.data?.notificationId)
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    if (notifIds.length === 0) {
      return { scanned: jobs.length, reprioritized: 0 };
    }

    const notifRows = await this.prisma.notification.findMany({
      where: { id: { in: notifIds } },
      select: {
        id: true,
        eventType: true,
        priority: true,
        createdAt: true,
      },
    });
    const byId = new Map(notifRows.map((n) => [n.id, n]));

    let reprioritized = 0;
    for (const job of jobs) {
      const notif = job.data?.notificationId
        ? byId.get(job.data.notificationId)
        : undefined;
      if (!notif) continue;

      const effective = computeEffectiveBullMqPriority({
        eventType: notif.eventType,
        dbPriority: notif.priority,
        createdAt: notif.createdAt,
        now,
      });

      const currentPriority =
        typeof job.opts?.priority === "number" ? job.opts.priority : 7;
      if (effective < currentPriority) {
        await job.changePriority({ priority: effective });
        reprioritized += 1;
      }
    }

    return { scanned: jobs.length, reprioritized };
  }
}

export function createOutboxReconciliationService(
  prisma: PrismaClient,
  producer?: BullMqSmsNotificationProducer
): OutboxReconciliationService {
  const config = loadOutboxConfig();
  return new OutboxReconciliationService({
    prisma,
    producer: producer ?? new BullMqSmsNotificationProducer(),
    config,
  });
}

