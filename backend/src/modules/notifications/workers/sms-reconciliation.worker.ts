import { DelayedError, UnrecoverableError, Worker, type Job } from "bullmq";
import {
  NotificationAttemptStatus,
  NotificationStatus,
  type PrismaClient,
} from "@prisma/client";
import logger from "../../../config/logger.js";
import { getIstStartOfDay } from "../../rateChart/utils/dateUtils.js";
import { assertValidNotificationTransition } from "../constants/notification-lifecycle.js";
import { SMS_QUEUE_NAMES } from "../queues/notification-queues.config.js";
import {
  buildSmsCorrelationId,
  buildSmsNotificationJobId,
  parseWorkerRedisConnectionOptions,
  resolveQueueRedisUrl,
  sanitizeDlqFailureReason,
  type NotificationQueueProducer,
  type SmsJobData,
} from "../queues/sms-notification.queue.js";
import { loadSmsConfig } from "../sms/config/sms.config.js";
import { createSmsProvider } from "../sms/providers/sms-provider.factory.js";
import type { SmsProvider } from "../sms/providers/sms-provider.interface.js";
import type { SmsConfig, SmsDeliveryStatus } from "../sms/types/sms.types.js";
import { calculateSmsSegments } from "../utils/sms-segment-calculator.js";
import { computeRetryDelayMs } from "../utils/sms-retry.strategy.js";
import { computeEffectiveBullMqPriority } from "../utils/sms-priority.strategy.js";
import { SmsUsageService } from "../services/sms-usage.service.js";

export interface SmsReconciliationWorkerConfig {
  enabled: boolean;
  concurrency: number;
  maxChecks: number;
  baseDelayMs: number;
  redisUrl?: string;
}

export function loadSmsReconciliationWorkerConfig(
  env: NodeJS.ProcessEnv = process.env
): SmsReconciliationWorkerConfig {
  const enabled =
    env.SMS_RECONCILIATION_WORKER_ENABLED?.trim().toLowerCase() === "true";
  return {
    enabled,
    concurrency: 1,
    maxChecks: 5,
    baseDelayMs: 60_000,
    redisUrl: resolveQueueRedisUrl(undefined, env),
  };
}

export type ReconciliationOutcome =
  | "RECONCILED_ACCEPTED"
  | "RECONCILED_SENT"
  | "RECONCILED_DELIVERED"
  | "RECONCILED_RETRY_SCHEDULED"
  | "RECONCILED_DEAD_LETTER"
  | "EXPIRED_UNCERTAIN"
  | "DEFERRED_GATEWAY_UNAVAILABLE"
  | "PRESERVED_UNKNOWN"
  | "SKIPPED_ALREADY_RESOLVED";

export interface ReconcileJobResult {
  outcome: ReconciliationOutcome;
  notificationId: string;
  gatewayMessageId?: string | null;
}

/**
 * Consumes `sms-reconciliation-queue` to resolve `UNKNOWN_OUTCOME` notifications
 * using `SmsProvider.getStatus()` without consuming SMS submission attempts
 * and without blindly resending unconfirmed messages.
 */
export class SmsReconciliationWorkerService {
  private readonly prisma: PrismaClient;
  private readonly producer: NotificationQueueProducer;
  private readonly provider: SmsProvider;
  private readonly smsConfig: SmsConfig;
  private readonly workerConfig: SmsReconciliationWorkerConfig;
  private readonly usageService: SmsUsageService;
  private worker: Worker<SmsJobData, ReconcileJobResult> | null = null;

  constructor(params: {
    prisma: PrismaClient;
    producer: NotificationQueueProducer;
    provider?: SmsProvider;
    smsConfig?: SmsConfig;
    workerConfig?: SmsReconciliationWorkerConfig;
  }) {
    this.prisma = params.prisma;
    this.producer = params.producer;
    this.smsConfig = params.smsConfig ?? loadSmsConfig();
    this.provider = params.provider ?? createSmsProvider(this.smsConfig);
    this.workerConfig =
      params.workerConfig ?? loadSmsReconciliationWorkerConfig();
    this.usageService = new SmsUsageService(this.prisma);
  }

  start(): void {
    if (!this.workerConfig.enabled || this.worker) {
      return;
    }

    this.worker = new Worker<SmsJobData, ReconcileJobResult>(
      SMS_QUEUE_NAMES.RECONCILIATION,
      async (job, token) => this.processJob(job, token),
      {
        connection: parseWorkerRedisConnectionOptions(this.workerConfig.redisUrl),
        concurrency: this.workerConfig.concurrency,
      }
    );

    logger.info("SMS reconciliation worker started", {
      queue: SMS_QUEUE_NAMES.RECONCILIATION,
    });
  }

  async stop(): Promise<void> {
    if (this.worker) {
      const w = this.worker;
      this.worker = null;
      await w.close();
      logger.info("SMS reconciliation worker stopped");
    }
  }

  /**
   * DB-backed recovery: ensures any `UNKNOWN_OUTCOME` notifications missing from
   * `sms-reconciliation-queue` (e.g. due to Redis outage) are re-enqueued.
   */
  async reconcileMissingReconciliationJobs(batchSize = 50): Promise<{
    scanned: number;
    enqueued: number;
    deduplicated: number;
  }> {
    const rows = await this.prisma.notification.findMany({
      where: { status: NotificationStatus.UNKNOWN_OUTCOME },
      orderBy: { updatedAt: "asc" },
      take: Math.min(Math.max(1, batchSize), 200),
      select: { id: true, adminId: true },
    });

    let enqueued = 0;
    let deduplicated = 0;
    for (const row of rows) {
      const res = await this.producer.enqueueReconciliation(
        {
          notificationId: row.id,
          adminId: row.adminId,
          correlationId: buildSmsCorrelationId(row.id),
        },
        5000,
        { replaceTerminalJob: true }
      );
      if (res.deduplicated) deduplicated += 1;
      else enqueued += 1;
    }
    return { scanned: rows.length, enqueued, deduplicated };
  }

  async processJob(
    job: Job<SmsJobData>,
    token?: string
  ): Promise<ReconcileJobResult> {
    const data = job.data;
    if (
      !data ||
      typeof data.notificationId !== "string" ||
      !data.notificationId.trim() ||
      typeof data.adminId !== "string" ||
      !data.adminId.trim()
    ) {
      throw new UnrecoverableError("Invalid reconciliation job payload");
    }

    const { notificationId, adminId } = data;
    const correlationId =
      data.correlationId?.trim() || buildSmsCorrelationId(notificationId);
    const now = new Date();

    // 1. Pre-flight locked check inside PostgreSQL (no external HTTP inside TX)
    const preflight = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM notifications
        WHERE id = ${notificationId} AND "adminId" = ${adminId}
        FOR UPDATE
      `;

      if (locked.length === 0) {
        return { action: "SKIP" as const };
      }

      const notif = await tx.notification.findUniqueOrThrow({
        where: { id: notificationId },
      });

      if (notif.status !== NotificationStatus.UNKNOWN_OUTCOME) {
        return { action: "SKIP" as const };
      }

      if (notif.expiresAt && notif.expiresAt <= now) {
        assertValidNotificationTransition(
          notif.status,
          NotificationStatus.EXPIRED
        );
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.EXPIRED,
            lastErrorCode: "EXPIRED_WITH_UNCERTAIN_OUTCOME",
            lastErrorMessage:
              "Notification expired while delivery outcome remained uncertain; not resent",
          },
        });
        return { action: "EXPIRED" as const };
      }

      return {
        action: "CHECK_GATEWAY" as const,
        lookupMessageId: notif.gatewayMessageId || correlationId,
        gatewayDeviceId: notif.gatewayDeviceId,
        messageBody: notif.messageBody,
        attemptCount: notif.attemptCount,
        maxAttempts: notif.maxAttempts,
      };
    });

    if (preflight.action === "SKIP") {
      return { outcome: "SKIPPED_ALREADY_RESOLVED", notificationId };
    }

    if (preflight.action === "EXPIRED") {
      return { outcome: "EXPIRED_UNCERTAIN", notificationId };
    }

    if (!this.smsConfig.enabled) {
      if (token && typeof job.moveToDelayed === "function") {
        await job.moveToDelayed(now.getTime() + this.workerConfig.baseDelayMs, token);
        throw new DelayedError("SMS disabled during reconciliation");
      }
      return { outcome: "DEFERRED_GATEWAY_UNAVAILABLE", notificationId };
    }

    // 2. Query gateway status OUTSIDE PostgreSQL transaction (does NOT consume attemptCount)
    let statusResult: SmsDeliveryStatus;
    try {
      statusResult = await this.provider.getStatus(preflight.lookupMessageId);
    } catch (err: any) {
      const category = typeof err?.category === "string" ? err.category : "PROVIDER_ERROR";
      if (category === "GATEWAY_UNAVAILABLE" || category === "REQUEST_TIMEOUT") {
        const delayMs = computeRetryDelayMs({
          attemptNumber: Math.max(1, (job.attemptsMade ?? 0) + 1),
          baseDelayMs: this.workerConfig.baseDelayMs,
        });
        if (token && typeof job.moveToDelayed === "function") {
          await job.moveToDelayed(Date.now() + delayMs, token);
          throw new DelayedError(err?.message || "Gateway unavailable");
        }
        return { outcome: "DEFERRED_GATEWAY_UNAVAILABLE", notificationId };
      }

      // Message identifier not found (404) or unknown provider error -> DO NOT assume non-submission!
      logger.warn("Reconciliation could not establish gateway outcome; preserving UNKNOWN_OUTCOME", {
        notificationId,
        adminId,
        lookupMessageId: preflight.lookupMessageId,
        category,
      });
      return {
        outcome: "PRESERVED_UNKNOWN",
        notificationId,
        gatewayMessageId: preflight.lookupMessageId,
      };
    }

    // 3. Apply reconciled outcome inside locked PostgreSQL transaction
    const reconciledAt = new Date();
    const outcomeResult = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM notifications
        WHERE id = ${notificationId} AND "adminId" = ${adminId}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        return { outcome: "SKIPPED_ALREADY_RESOLVED" as const };
      }

      const current = await tx.notification.findUniqueOrThrow({
        where: { id: notificationId },
      });

      // Concurrent update guard: never regress or overwrite a newer resolved state
      if (current.status !== NotificationStatus.UNKNOWN_OUTCOME) {
        return { outcome: "SKIPPED_ALREADY_RESOLVED" as const };
      }

      const resolvedMsgId =
        statusResult.providerMessageId || preflight.lookupMessageId;

      const updateLatestUnknownAttempt = async (
        attemptStatus: NotificationAttemptStatus,
        errCode?: string,
        errMsg?: string
      ): Promise<string | undefined> => {
        const latestUnknown = await tx.notificationAttempt.findFirst({
          where: {
            notificationId,
            status: NotificationAttemptStatus.UNKNOWN_OUTCOME,
          },
          orderBy: { attemptNumber: "desc" },
        });
        if (latestUnknown) {
          await tx.notificationAttempt.update({
            where: { id: latestUnknown.id },
            data: {
              status: attemptStatus,
              errorCode: errCode ?? null,
              errorMessage: errMsg ?? null,
              completedAt: latestUnknown.completedAt ?? reconciledAt,
            },
          });
          return latestUnknown.id;
        }
        return undefined;
      };

      const recordUsageIfDeviceKnown = async (attemptId?: string) => {
        if (!current.gatewayDeviceId) return;
        const seg = calculateSmsSegments(current.messageBody);
        const usageDate = getIstStartOfDay(reconciledAt);
        if (attemptId) {
          await this.usageService.commitReservationInTx(tx, {
            attemptId,
            usageDate,
            fallbackSegments: seg.segmentCount,
            fallbackAdminId: adminId,
            fallbackGatewayDeviceId: current.gatewayDeviceId,
          });
          return;
        }
        await tx.smsUsage.upsert({
          where: {
            adminId_gatewayDeviceId_simSlot_usageDate: {
              adminId,
              gatewayDeviceId: current.gatewayDeviceId,
              simSlot: 1,
              usageDate,
            },
          },
          create: {
            adminId,
            gatewayDeviceId: current.gatewayDeviceId,
            simSlot: 1,
            usageDate,
            segmentCount: seg.segmentCount,
          },
          update: {
            segmentCount: { increment: seg.segmentCount },
          },
        });
      };

      if (statusResult.status === "ACCEPTED" || statusResult.status === "QUEUED") {
        assertValidNotificationTransition(current.status, NotificationStatus.ACCEPTED);
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.ACCEPTED,
            gatewayMessageId: resolvedMsgId,
            acceptedAt: current.acceptedAt ?? reconciledAt,
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        });
        const attId = await updateLatestUnknownAttempt(NotificationAttemptStatus.ACCEPTED);
        await recordUsageIfDeviceKnown(attId);
        return {
          outcome: "RECONCILED_ACCEPTED" as const,
          gatewayMessageId: resolvedMsgId,
        };
      }

      if (statusResult.status === "SENT") {
        assertValidNotificationTransition(current.status, NotificationStatus.SENT);
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.SENT,
            gatewayMessageId: resolvedMsgId,
            acceptedAt: current.acceptedAt ?? reconciledAt,
            sentAt: current.sentAt ?? reconciledAt,
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        });
        const attId = await updateLatestUnknownAttempt(NotificationAttemptStatus.ACCEPTED);
        await recordUsageIfDeviceKnown(attId);
        return {
          outcome: "RECONCILED_SENT" as const,
          gatewayMessageId: resolvedMsgId,
        };
      }

      if (statusResult.status === "DELIVERED") {
        assertValidNotificationTransition(current.status, NotificationStatus.DELIVERED);
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.DELIVERED,
            gatewayMessageId: resolvedMsgId,
            acceptedAt: current.acceptedAt ?? reconciledAt,
            sentAt: current.sentAt ?? reconciledAt,
            deliveredAt: current.deliveredAt ?? reconciledAt,
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        });
        const attId = await updateLatestUnknownAttempt(NotificationAttemptStatus.ACCEPTED);
        await recordUsageIfDeviceKnown(attId);
        return {
          outcome: "RECONCILED_DELIVERED" as const,
          gatewayMessageId: resolvedMsgId,
        };
      }

      if (statusResult.status === "FAILED" || statusResult.status === "CANCELLED") {
        const rawErr = statusResult.error || "Gateway reported failure";
        const isConfirmedNonSubmission =
          statusResult.rawState?.toLowerCase() === "not_submitted";
        const isPermanent =
          rawErr.toLowerCase().includes("invalid") ||
          current.attemptCount >= current.maxAttempts ||
          !isConfirmedNonSubmission;

        if (isPermanent) {
          assertValidNotificationTransition(
            current.status,
            NotificationStatus.DEAD_LETTER
          );
          await tx.notification.update({
            where: { id: notificationId },
            data: {
              status: NotificationStatus.DEAD_LETTER,
              failedAt: reconciledAt,
              lastErrorCode: "DELIVERY_FAILED",
              lastErrorMessage: sanitizeDlqFailureReason(rawErr),
            },
          });
          const failedAttId = await updateLatestUnknownAttempt(
            NotificationAttemptStatus.FAILED,
            "DELIVERY_FAILED",
            rawErr
          );
          if (failedAttId) {
            if (isConfirmedNonSubmission) {
              await this.usageService.releaseReservationInTx(tx, {
                attemptId: failedAttId,
                usageDate: getIstStartOfDay(reconciledAt),
                countAsFailure: true,
              });
            } else {
              // Carrier/gateway failure after submission: do not restore consumed allowance
              await this.usageService.commitReservationInTx(tx, {
                attemptId: failedAttId,
                usageDate: getIstStartOfDay(reconciledAt),
              });
              if (current.gatewayDeviceId) {
                await tx.smsUsage.updateMany({
                  where: {
                    adminId,
                    gatewayDeviceId: current.gatewayDeviceId,
                    usageDate: getIstStartOfDay(reconciledAt),
                  },
                  data: { failedTransmissions: { increment: 1 } },
                });
              }
            }
          }
          return {
            outcome: "RECONCILED_DEAD_LETTER" as const,
            attemptCount: current.attemptCount,
            failureReason: rawErr,
          };
        }

        // Confirmed non-submission with remaining attempt budget -> safe retry
        assertValidNotificationTransition(
          current.status,
          NotificationStatus.RETRY_SCHEDULED
        );
        const delayMs = computeRetryDelayMs({
          attemptNumber: Math.max(1, current.attemptCount),
          baseDelayMs: this.workerConfig.baseDelayMs,
        });
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.RETRY_SCHEDULED,
            nextRetryAt: new Date(reconciledAt.getTime() + delayMs),
            lastErrorCode: "CONFIRMED_NON_SUBMISSION",
            lastErrorMessage: rawErr,
          },
        });
        const retryAttId = await updateLatestUnknownAttempt(
          NotificationAttemptStatus.FAILED,
          "CONFIRMED_NON_SUBMISSION",
          rawErr
        );
        if (retryAttId) {
          await this.usageService.releaseReservationInTx(tx, {
            attemptId: retryAttId,
            usageDate: getIstStartOfDay(reconciledAt),
            countAsFailure: true,
          });
        }
        return {
          outcome: "RECONCILED_RETRY_SCHEDULED" as const,
          eventType: current.eventType,
          dbPriority: current.priority,
          createdAt: current.createdAt,
        };
      }

      // Status remains UNKNOWN
      return {
        outcome: "PRESERVED_UNKNOWN" as const,
        gatewayMessageId: resolvedMsgId,
      };
    });

    if (outcomeResult.outcome === "RECONCILED_DEAD_LETTER") {
      await this.producer
        .enqueueDeadLetter({
          notificationId,
          adminId,
          originalJobId: buildSmsNotificationJobId(notificationId),
          failureReason: sanitizeDlqFailureReason(outcomeResult.failureReason),
          totalAttempts: outcomeResult.attemptCount,
          failedAt: reconciledAt.toISOString(),
        })
        .catch(() => {});
    } else if (outcomeResult.outcome === "RECONCILED_RETRY_SCHEDULED") {
      await this.producer
        .enqueue(
          {
            notificationId,
            adminId,
            correlationId,
            priority: computeEffectiveBullMqPriority({
              eventType: outcomeResult.eventType,
              dbPriority: outcomeResult.dbPriority,
              createdAt: outcomeResult.createdAt,
            }),
          },
          5000,
          { replaceTerminalJob: true }
        )
        .catch(() => {});
    }

    return {
      outcome: outcomeResult.outcome,
      notificationId,
      gatewayMessageId:
        "gatewayMessageId" in outcomeResult
          ? outcomeResult.gatewayMessageId
          : preflight.lookupMessageId,
    };
  }
}

