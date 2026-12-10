import { DelayedError, UnrecoverableError, Worker, type Job } from "bullmq";
import {
  NotificationAttemptStatus,
  NotificationEventType,
  NotificationStatus,
  SmsReservationStatus,
  type NotificationSettings,
  type PrismaClient,
} from "@prisma/client";
import logger from "../../../config/logger.js";
import { getIstStartOfDay } from "../../rateChart/utils/dateUtils.js";
import { assertValidNotificationTransition } from "../constants/notification-lifecycle.js";
import { SmsUsageService } from "../services/sms-usage.service.js";
import {
  computeNextIstQuotaWindow,
  computeRetryDelayMs,
} from "../utils/sms-retry.strategy.js";
import { computeEffectiveBullMqPriority } from "../utils/sms-priority.strategy.js";
import {
  SMS_QUEUE_NAMES,
  loadSmsQueueConfig,
} from "../queues/notification-queues.config.js";
import {
  BullMqSmsNotificationProducer,
  buildSmsCorrelationId,
  buildSmsNotificationJobId,
  parseWorkerRedisConnectionOptions,
  resolveQueueRedisUrl,
  sanitizeDlqFailureReason,
  type NotificationQueueProducer,
  type SmsJobData,
} from "../queues/sms-notification.queue.js";
import { loadSmsConfig } from "../sms/config/sms.config.js";
import type { SmsConfig } from "../sms/types/sms.types.js";
import { SmsError } from "../sms/errors/sms.errors.js";
import { createSmsProvider } from "../sms/providers/sms-provider.factory.js";
import type { SmsProvider } from "../sms/providers/sms-provider.interface.js";
import { maskPhoneNumber } from "../sms/validators/sms.schema.js";
import { calculateSmsSegments } from "../utils/sms-segment-calculator.js";

export interface SmsQuotaCheckInput {
  adminId: string;
  gatewayDeviceId: string;
  simSlot?: number;
  usageDate: Date;
  requiredSegments: number;
}

export interface SmsQuotaChecker {
  hasRemainingQuota(input: SmsQuotaCheckInput): Promise<{
    allowed: boolean;
    reason?: string;
  }>;
}

export class DatabaseSmsDailyQuotaChecker implements SmsQuotaChecker {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly dailySegmentLimit: number = 100
  ) {}

  async hasRemainingQuota(input: SmsQuotaCheckInput): Promise<{
    allowed: boolean;
    reason?: string;
  }> {
    const simSlot = input.simSlot ?? 1;
    const usage = await this.prisma.smsUsage.findUnique({
      where: {
        adminId_gatewayDeviceId_simSlot_usageDate: {
          adminId: input.adminId,
          gatewayDeviceId: input.gatewayDeviceId,
          simSlot,
          usageDate: input.usageDate,
        },
      },
      select: { segmentCount: true, reservedSegments: true },
    });

    const usedOrReserved = (usage?.segmentCount ?? 0) + (usage?.reservedSegments ?? 0);
    if (usedOrReserved + input.requiredSegments > this.dailySegmentLimit) {
      return {
        allowed: false,
        reason: `Daily SMS segment limit exceeded (${usedOrReserved} + ${input.requiredSegments} > ${this.dailySegmentLimit})`,
      };
    }

    return { allowed: true };
  }
}

export interface SmsWorkerConfig {
  enabled: boolean;
  concurrency: number;
  redisUrl?: string;
}

export function loadSmsWorkerConfig(
  env: NodeJS.ProcessEnv = process.env
): SmsWorkerConfig {
  const enabled = env.SMS_WORKER_ENABLED?.trim().toLowerCase() === "true";
  const rawConc =
    env.SMS_WORKER_CONCURRENCY === undefined || env.SMS_WORKER_CONCURRENCY.trim() === ""
      ? 1
      : Number(env.SMS_WORKER_CONCURRENCY);
  if (!Number.isInteger(rawConc) || rawConc < 1 || rawConc > 50) {
    throw new Error(
      "Invalid SMS worker configuration: SMS_WORKER_CONCURRENCY must be an integer between 1 and 50"
    );
  }
  return {
    enabled,
    concurrency: rawConc,
    redisUrl: resolveQueueRedisUrl(undefined, env),
  };
}

export type DispatchOutcome =
  | "ACCEPTED"
  | "SKIPPED_ALREADY_FINAL"
  | "SKIPPED_CONSENT_OR_SETTINGS"
  | "EXPIRED"
  | "DEAD_LETTER"
  | "RETRY_SCHEDULED"
  | "RECONCILE_REQUIRED";

export type GatewayAdminAlert =
  | {
      alertType: "GATEWAY_PAUSED";
      adminId: string;
      gatewayDeviceId: string;
      externalDeviceId: string;
      reason: string;
      message: string;
      notificationId: string;
      timestamp: string;
    }
  | {
      alertType: "QUOTA_EXHAUSTED";
      adminId: string;
      gatewayDeviceId: string;
      simSlot: number;
      usageDate: string;
      reservedSegments: number;
      submittedSegments: number;
      remainingEstimatedAllowance: number;
      deferredCount: number;
      nextEligibleWindow: string;
      timestamp: string;
    };

export interface ProcessSmsJobResult {
  outcome: DispatchOutcome;
  notificationId: string;
  attemptNumber?: number;
  gatewayMessageId?: string | null;
}

function isEventEnabledInSettings(
  settings: NotificationSettings | null,
  eventType: NotificationEventType
): boolean {
  if (!settings || !settings.smsEnabled) {
    return false;
  }

  switch (eventType) {
    case NotificationEventType.MILK_COLLECTION_CREATED:
      return settings.milkCollectionEnabled;
    case NotificationEventType.MILK_COLLECTION_CORRECTED:
      return settings.milkCorrectionEnabled;
    case NotificationEventType.MILK_COLLECTION_REVERSED:
      return settings.milkReversalEnabled;
    case NotificationEventType.FEED_SALE_CREATED:
      return settings.feedSaleEnabled;
    case NotificationEventType.ADVANCE_ISSUED:
      return settings.advanceIssuedEnabled;
    case NotificationEventType.ADVANCE_REPAID:
      return settings.advanceRepaidEnabled;
    case NotificationEventType.BILL_SETTLED:
      return settings.billSettledEnabled;
    case NotificationEventType.PAYMENT_RECORDED:
      return settings.paymentRecordedEnabled;
    case NotificationEventType.PAYMENT_REVERSED:
      return settings.paymentReversedEnabled;
    case NotificationEventType.DAILY_MILK_SUMMARY:
      return settings.dailyMilkSummaryEnabled;
  }
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.slice(0, 500);
}

/**
 * BullMQ SMS Dispatch Worker.
 * Enforces atomic PostgreSQL execution idempotency, tenant isolation, dairy settings,
 * farmer consent, expiry, gateway availability, optional quota checks, and Phase 1
 * failure classification (RETRYABLE -> BullMQ backoff, PERMANENT/exhausted -> DLQ,
 * UNKNOWN_OUTCOME -> reconciliation queue).
 */
export class SmsDispatchWorkerService {
  private readonly prisma: PrismaClient;
  private readonly producer: NotificationQueueProducer;
  private readonly provider: SmsProvider;
  private readonly smsConfig: SmsConfig;
  private readonly workerConfig: SmsWorkerConfig;
  private readonly quotaChecker?: SmsQuotaChecker;
  private readonly usageService: SmsUsageService;
  private readonly onAdminAlert?: (alert: GatewayAdminAlert) => void | Promise<void>;
  private readonly quotaAlertedKeys = new Set<string>();
  private worker: Worker<SmsJobData, ProcessSmsJobResult> | null = null;

  constructor(params: {
    prisma: PrismaClient;
    producer: NotificationQueueProducer;
    provider?: SmsProvider;
    smsConfig?: SmsConfig;
    workerConfig?: SmsWorkerConfig;
    quotaChecker?: SmsQuotaChecker;
    onAdminAlert?: (alert: GatewayAdminAlert) => void | Promise<void>;
  }) {
    this.prisma = params.prisma;
    this.producer = params.producer;
    this.smsConfig = params.smsConfig ?? loadSmsConfig();
    this.provider = params.provider ?? createSmsProvider(this.smsConfig);
    this.workerConfig = params.workerConfig ?? loadSmsWorkerConfig();
    this.onAdminAlert = params.onAdminAlert;
    this.usageService = new SmsUsageService(this.prisma);
    this.quotaChecker = params.quotaChecker;
  }

  start(): void {
    if (!this.workerConfig.enabled || this.worker) {
      return;
    }

    this.worker = new Worker<SmsJobData, ProcessSmsJobResult>(
      SMS_QUEUE_NAMES.DISPATCH,
      async (job, token) => this.processJob(job, token),
      {
        connection: parseWorkerRedisConnectionOptions(this.workerConfig.redisUrl),
        concurrency: this.workerConfig.concurrency,
      }
    );

    this.worker.on("failed", (job, err) => {
      logger.warn("SMS dispatch worker job failed", {
        jobId: job?.id,
        notificationId: job?.data?.notificationId,
        correlationId: job?.data?.correlationId,
        error: sanitizeErrorMessage(err),
      });
    });

    logger.info("SMS dispatch worker started", {
      queue: SMS_QUEUE_NAMES.DISPATCH,
      concurrency: this.workerConfig.concurrency,
    });
  }

  async stop(): Promise<void> {
    if (this.worker) {
      const w = this.worker;
      this.worker = null;
      await w.close();
      logger.info("SMS dispatch worker stopped");
    }
  }

  /**
   * DB-backed recovery for DEFERRED_QUOTA notifications whose next sending window
   * has arrived (survives restarts & Redis outages), prioritizing HIGH (financial/payment)
   * over NORMAL notifications without bypassing quota limits.
   */
  async reconcileDueDeferredQuotaNotifications(batchSize = 50): Promise<{
    scanned: number;
    requeued: number;
    expired: number;
  }> {
    const now = new Date();
    const dueRows = await this.prisma.notification.findMany({
      where: {
        status: NotificationStatus.DEFERRED_QUOTA,
        OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
      },
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
      take: Math.min(Math.max(1, batchSize), 200),
      select: {
        id: true,
        adminId: true,
        expiresAt: true,
        eventType: true,
        priority: true,
        createdAt: true,
      },
    });

    let requeued = 0;
    let expired = 0;
    for (const row of dueRows) {
      if (row.expiresAt && row.expiresAt <= now) {
        await this.prisma.notification.update({
          where: { id: row.id },
          data: {
            status: NotificationStatus.EXPIRED,
            failedAt: now,
            lastErrorCode: "NOTIFICATION_EXPIRED",
            lastErrorMessage: "Deferred notification expired before next sending window",
          },
        });
        expired += 1;
        continue;
      }

      await this.producer.enqueue(
        {
          notificationId: row.id,
          adminId: row.adminId,
          correlationId: buildSmsCorrelationId(row.id),
          priority: computeEffectiveBullMqPriority({
            eventType: row.eventType,
            dbPriority: row.priority,
            createdAt: row.createdAt,
          }),
        },
        5000,
        { replaceTerminalJob: true }
      );
      requeued += 1;
    }

    return { scanned: dueRows.length, requeued, expired };
  }

  async processJob(
    job: Job<SmsJobData>,
    token?: string
  ): Promise<ProcessSmsJobResult> {
    const data = job.data;
    if (
      !data ||
      typeof data.notificationId !== "string" ||
      !data.notificationId.trim() ||
      typeof data.adminId !== "string" ||
      !data.adminId.trim() ||
      typeof data.correlationId !== "string" ||
      !data.correlationId.trim()
    ) {
      throw new UnrecoverableError("Invalid SmsJobData payload");
    }

    const { notificationId, adminId, correlationId } = data;
    const now = new Date();

    // Pre-flight checks inside a short locked transaction to claim an attempt atomically
    type ClaimResult =
      | { action: "SKIP"; outcome: DispatchOutcome }
      | { action: "RECONCILE" }
      | { action: "DLQ"; code: string; message: string }
      | { action: "RETRY"; code: string; message: string; attemptNumber: number }
      | {
          action: "DEFER";
          code: string;
          message: string;
          nextRetryAt: Date;
          quotaMeta?: {
            gatewayDeviceId: string;
            simSlot: number;
            usageDate: string;
            reservedSegments: number;
            submittedSegments: number;
            remainingEstimatedAllowance: number;
          };
        }
      | { action: "DEVICE_BUSY"; gatewayDeviceId: string }
      | {
          action: "DISPATCH";
          attemptId: string;
          attemptNumber: number;
          maxAttempts: number;
          gatewayDeviceId: string;
          externalDeviceId: string;
          recipientPhone: string;
          messageBody: string;
          segments: number;
          encoding: "GSM-7" | "UCS-2";
          startedAt: Date;
        };

    const claimResult = await this.prisma.$transaction<ClaimResult>(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM notifications
        WHERE id = ${notificationId} AND "adminId" = ${adminId}
        FOR UPDATE
      `;

      if (locked.length === 0) {
        return {
          action: "DLQ",
          code: "NOTIFICATION_NOT_FOUND_OR_TENANT_MISMATCH",
          message: "Notification not found for tenant",
        };
      }

      const notif = await tx.notification.findUniqueOrThrow({
        where: { id: notificationId },
        include: {
          customer: { select: { id: true, adminId: true } },
        },
      });

      if (notif.customer.adminId !== adminId) {
        return {
          action: "DLQ",
          code: "TENANT_ISOLATION_VIOLATION",
          message: "Customer does not belong to notification tenant",
        };
      }

      // 1. Already dispatched or terminal states -> never resend
      if (
        notif.status === NotificationStatus.ACCEPTED ||
        notif.status === NotificationStatus.SENT ||
        notif.status === NotificationStatus.DELIVERED ||
        notif.status === NotificationStatus.CANCELLED ||
        notif.status === NotificationStatus.EXPIRED ||
        notif.status === NotificationStatus.DEAD_LETTER
      ) {
        return { action: "SKIP", outcome: "SKIPPED_ALREADY_FINAL" };
      }

      if (notif.status === NotificationStatus.UNKNOWN_OUTCOME) {
        return { action: "RECONCILE" };
      }

      // 2. Crash recovery vs active concurrent worker:
      // If status is PROCESSING, check whether an attempt is actively in flight or stalled/crashed.
      if (notif.status === NotificationStatus.PROCESSING) {
        const activeAttempt = await tx.notificationAttempt.findFirst({
          where: {
            notificationId,
            status: NotificationAttemptStatus.STARTED,
            completedAt: null,
          },
          orderBy: { attemptNumber: "desc" },
        });

        const activeWindowMs = this.smsConfig.timeoutMs + 10_000;
        if (
          activeAttempt &&
          now.getTime() - activeAttempt.startedAt.getTime() <= activeWindowMs
        ) {
          // Another worker is actively dispatching this notification right now; do not corrupt its attempt
          return { action: "SKIP", outcome: "SKIPPED_ALREADY_FINAL" };
        }

        if (activeAttempt) {
          await tx.notificationAttempt.update({
            where: { id: activeAttempt.id },
            data: {
              status: NotificationAttemptStatus.UNKNOWN_OUTCOME,
              errorCode: "WORKER_CRASHED_DURING_DISPATCH",
              errorMessage: "Worker interrupted while attempt was in progress",
              completedAt: now,
              durationMs: Math.max(0, now.getTime() - activeAttempt.startedAt.getTime()),
            },
          });
          await this.usageService.markReservationUncertainInTx(tx, {
            attemptId: activeAttempt.id,
            usageDate: getIstStartOfDay(now),
          });
        }
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.UNKNOWN_OUTCOME,
            lastErrorCode: "WORKER_CRASHED_DURING_DISPATCH",
            lastErrorMessage: "Worker interrupted while attempt was in progress",
          },
        });
        return { action: "RECONCILE" };
      }

      // 3. Check expiry
      if (notif.expiresAt && notif.expiresAt <= now) {
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.EXPIRED,
            failedAt: now,
            lastErrorCode: "NOTIFICATION_EXPIRED",
            lastErrorMessage: "Notification expired before dispatch",
          },
        });
        return { action: "SKIP", outcome: "EXPIRED" };
      }

      // 4. Check dairy SMS settings & farmer consent
      const [settings, preference] = await Promise.all([
        tx.notificationSettings.findUnique({ where: { adminId } }),
        tx.customerNotificationPreference.findUnique({
          where: {
            adminId_customerId: { adminId, customerId: notif.customerId },
          },
        }),
      ]);

      if (!isEventEnabledInSettings(settings, notif.eventType)) {
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.CANCELLED,
            failedAt: now,
            lastErrorCode: "DAIRY_SMS_DISABLED",
            lastErrorMessage: "Notification disabled in dairy settings",
          },
        });
        return { action: "SKIP", outcome: "SKIPPED_CONSENT_OR_SETTINGS" };
      }

      if (!preference?.smsConsent) {
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.CANCELLED,
            failedAt: now,
            lastErrorCode: "FARMER_CONSENT_MISSING",
            lastErrorMessage: "Customer has not consented to SMS notifications",
          },
        });
        return { action: "SKIP", outcome: "SKIPPED_CONSENT_OR_SETTINGS" };
      }

      // 5. Enforce DB maxAttempts hard ceiling
      if (notif.attemptCount >= notif.maxAttempts) {
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.DEAD_LETTER,
            failedAt: now,
            lastErrorCode: "MAX_ATTEMPTS_EXCEEDED",
            lastErrorMessage: `Reached maxAttempts (${notif.maxAttempts})`,
          },
        });
        return {
          action: "DLQ",
          code: "MAX_ATTEMPTS_EXCEEDED",
          message: `Reached maxAttempts (${notif.maxAttempts})`,
        };
      }

      // 6. Check gateway availability (SMS_ENABLED + active SmsGatewayDevice)
      const activeDevice = await tx.smsGatewayDevice.findFirst({
        where: { adminId, isActive: true },
        orderBy: { createdAt: "asc" },
      });

      if (!this.smsConfig.enabled || !activeDevice) {
        assertValidNotificationTransition(
          notif.status,
          NotificationStatus.RETRY_SCHEDULED
        );
        const msg = !this.smsConfig.enabled
          ? "SMS gateway is disabled (SMS_ENABLED=false)"
          : "No active SmsGatewayDevice configured for tenant";
        const delayMs = computeRetryDelayMs({
          attemptNumber: Math.max(1, notif.attemptCount + 1),
          baseDelayMs: 60_000,
        });
        const nextRetryAt = new Date(now.getTime() + delayMs);

        // Do NOT consume Notification.attemptCount when no submission was attempted
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.RETRY_SCHEDULED,
            nextRetryAt,
            lastErrorCode: "GATEWAY_UNAVAILABLE",
            lastErrorMessage: msg,
          },
        });

        return {
          action: "DEFER" as const,
          code: "GATEWAY_UNAVAILABLE",
          message: msg,
          nextRetryAt,
        };
      }

      // 7. Enforce maximum concurrency of 1 active dispatch per gateway device across ALL worker instances
      await tx.$queryRaw`
        SELECT id FROM sms_gateway_devices
        WHERE id = ${activeDevice.id}
        FOR UPDATE
      `;

      const activeAttemptWindowStart = new Date(
        now.getTime() - (this.smsConfig.timeoutMs + 10_000)
      );
      const inFlightOnDevice = await tx.notificationAttempt.findFirst({
        where: {
          gatewayDeviceId: activeDevice.id,
          status: NotificationAttemptStatus.STARTED,
          completedAt: null,
          startedAt: { gt: activeAttemptWindowStart },
        },
        select: { id: true },
      });

      if (inFlightOnDevice) {
        return {
          action: "DEVICE_BUSY",
          gatewayDeviceId: activeDevice.id,
        };
      }

      // 8. Compute segment count & atomically verify + reserve quota per device and SIM
      const seg = calculateSmsSegments(notif.messageBody);
      const usageDate = getIstStartOfDay(now);
      const simSlot = this.smsConfig.simNumber ?? activeDevice.simSlot ?? 1;
      const configuredLimit =
        activeDevice.dailySegmentLimit ?? this.smsConfig.dailySegmentLimit ?? 100;

      if (this.quotaChecker) {
        const customQuota = await this.quotaChecker.hasRemainingQuota({
          adminId,
          gatewayDeviceId: activeDevice.id,
          simSlot,
          usageDate,
          requiredSegments: seg.segmentCount,
        });
        if (!customQuota.allowed) {
          assertValidNotificationTransition(
            notif.status,
            NotificationStatus.DEFERRED_QUOTA
          );
          const msg = customQuota.reason || "Daily SMS quota exceeded";
          const nextRetryAt = computeNextIstQuotaWindow(now);

          await tx.notification.update({
            where: { id: notificationId },
            data: {
              status: NotificationStatus.DEFERRED_QUOTA,
              nextRetryAt,
              lastErrorCode: "QUOTA_EXCEEDED",
              lastErrorMessage: msg,
            },
          });

          return {
            action: "DEFER" as const,
            code: "QUOTA_EXCEEDED",
            message: msg,
            nextRetryAt,
            quotaMeta: {
              gatewayDeviceId: activeDevice.id,
              simSlot,
              usageDate: usageDate.toISOString().slice(0, 10),
              reservedSegments: 0,
              submittedSegments: 0,
              remainingEstimatedAllowance: 0,
            },
          };
        }
      }

      const reservation = await this.usageService.reserveQuotaInTx(tx, {
        adminId,
        gatewayDeviceId: activeDevice.id,
        simSlot,
        usageDate,
        requiredSegments: seg.segmentCount,
        configuredLimit,
      });

      if (!reservation.allowed) {
        if (reservation.exceedsConfiguredLimit) {
          assertValidNotificationTransition(
            notif.status,
            NotificationStatus.DEAD_LETTER
          );
          const msg =
            reservation.reason ||
            "Notification segment count exceeds configured daily limit";
          await tx.notification.update({
            where: { id: notificationId },
            data: {
              status: NotificationStatus.DEAD_LETTER,
              failedAt: now,
              lastErrorCode: "QUOTA_LIMIT_TOO_SMALL",
              lastErrorMessage: msg,
            },
          });
          return {
            action: "DLQ",
            code: "QUOTA_LIMIT_TOO_SMALL",
            message: msg,
          };
        }

        assertValidNotificationTransition(
          notif.status,
          NotificationStatus.DEFERRED_QUOTA
        );
        const msg = reservation.reason || "Daily SMS quota exceeded";
        const nextRetryAt = computeNextIstQuotaWindow(now);

        // Defer to next IST quota window WITHOUT consuming Notification.attemptCount
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.DEFERRED_QUOTA,
            nextRetryAt,
            lastErrorCode: "QUOTA_EXCEEDED",
            lastErrorMessage: msg,
          },
        });

        return {
          action: "DEFER" as const,
          code: "QUOTA_EXCEEDED",
          message: msg,
          nextRetryAt,
          quotaMeta: {
            gatewayDeviceId: activeDevice.id,
            simSlot,
            usageDate: usageDate.toISOString().slice(0, 10),
            reservedSegments: reservation.reservedSegments,
            submittedSegments: reservation.submittedSegments,
            remainingEstimatedAllowance: reservation.remainingEstimatedAllowance,
          },
        };
      }

      // 8b. Atomically claim notification and create STARTED attempt linked to reservation
      assertValidNotificationTransition(
        notif.status,
        NotificationStatus.PROCESSING
      );
      const attemptNumber = notif.attemptCount + 1;
      const stableGatewayRef = notif.gatewayMessageId || correlationId;
      await tx.notification.update({
        where: { id: notificationId },
        data: {
          status: NotificationStatus.PROCESSING,
          attemptCount: attemptNumber,
          gatewayDeviceId: activeDevice.id,
          gatewayMessageId: stableGatewayRef,
          nextRetryAt: null,
        },
      });

      const attempt = await tx.notificationAttempt.create({
        data: {
          adminId,
          notificationId,
          attemptNumber,
          gatewayDeviceId: activeDevice.id,
          simSlot,
          reservedSegments: seg.segmentCount,
          reservationStatus: SmsReservationStatus.RESERVED,
          status: NotificationAttemptStatus.STARTED,
          startedAt: now,
        },
      });

      return {
        action: "DISPATCH",
        attemptId: attempt.id,
        attemptNumber,
        maxAttempts: notif.maxAttempts,
        gatewayDeviceId: activeDevice.id,
        externalDeviceId: activeDevice.externalDeviceId,
        recipientPhone: notif.recipientPhone,
        messageBody: notif.messageBody,
        segments: seg.segmentCount,
        encoding: seg.encoding === "GSM_7" ? "GSM-7" : "UCS-2",
        startedAt: now,
      };
    });

    // Handle non-dispatch outcomes outside TX
    if (claimResult.action === "SKIP") {
      return { outcome: claimResult.outcome, notificationId };
    }

    if (claimResult.action === "DEVICE_BUSY") {
      throw new SmsError(429, `Gateway device ${claimResult.gatewayDeviceId} is busy`, {
        category: "RATE_LIMITED",
      });
    }

    if (claimResult.action === "RECONCILE") {
      try {
        await this.producer.enqueueReconciliation({
          notificationId,
          adminId,
          correlationId,
        });
      } catch (recErr) {
        logger.warn("Reconciliation enqueue failed after DB UNKNOWN_OUTCOME persistence; recoverable via DB sync", {
          notificationId,
          adminId,
          error: sanitizeErrorMessage(recErr),
        });
      }
      return { outcome: "RECONCILE_REQUIRED", notificationId };
    }

    if (claimResult.action === "DLQ") {
      try {
        await this.producer.enqueueDeadLetter({
          notificationId,
          adminId,
          originalJobId: String(job.id || buildSmsNotificationJobId(notificationId)),
          failureReason: sanitizeDlqFailureReason(claimResult.message),
          totalAttempts: job.attemptsMade ?? 0,
          failedAt: new Date().toISOString(),
        });
      } catch (dlqErr) {
        logger.warn("DLQ enqueue failed after DB DEAD_LETTER persistence; recoverable via DB DLQ sync", {
          notificationId,
          adminId,
          error: sanitizeErrorMessage(dlqErr),
        });
      }
      throw new UnrecoverableError(claimResult.message);
    }

    if (claimResult.action === "DEFER") {
      if (claimResult.code === "QUOTA_EXCEEDED" && claimResult.quotaMeta) {
        const alertKey = `${adminId}:${claimResult.quotaMeta.gatewayDeviceId}:${claimResult.quotaMeta.simSlot}:${claimResult.quotaMeta.usageDate}`;
        if (!this.quotaAlertedKeys.has(alertKey)) {
          this.quotaAlertedKeys.add(alertKey);
          const deferredCount = await this.prisma.notification.count({
            where: { adminId, status: NotificationStatus.DEFERRED_QUOTA },
          });
          const quotaAlert: GatewayAdminAlert = {
            alertType: "QUOTA_EXHAUSTED",
            adminId,
            gatewayDeviceId: claimResult.quotaMeta.gatewayDeviceId,
            simSlot: claimResult.quotaMeta.simSlot,
            usageDate: claimResult.quotaMeta.usageDate,
            reservedSegments: claimResult.quotaMeta.reservedSegments,
            submittedSegments: claimResult.quotaMeta.submittedSegments,
            remainingEstimatedAllowance:
              claimResult.quotaMeta.remainingEstimatedAllowance,
            deferredCount,
            nextEligibleWindow: claimResult.nextRetryAt.toISOString(),
            timestamp: new Date().toISOString(),
          };
          logger.warn("ADMIN_ALERT: Daily SMS quota exhausted", quotaAlert);
          await this.onAdminAlert?.(quotaAlert);
        }
      }

      if (token && typeof job.moveToDelayed === "function") {
        await job.moveToDelayed(claimResult.nextRetryAt.getTime(), token);
        throw new DelayedError(claimResult.message);
      }
      throw new SmsError(
        claimResult.code === "QUOTA_EXCEEDED" ? 429 : 503,
        claimResult.message,
        { category: "GATEWAY_UNAVAILABLE" }
      );
    }

    if (claimResult.action === "RETRY") {
      const queueCfg = loadSmsQueueConfig();
      const maxAttempts = (
        await this.prisma.notification.findUnique({
          where: { id: notificationId },
          select: { maxAttempts: true },
        })
      )?.maxAttempts ?? 3;

      if (claimResult.attemptNumber >= maxAttempts) {
        const nowDlq = new Date();
        await this.prisma.notification.update({
          where: { id: notificationId },
          data: { status: NotificationStatus.DEAD_LETTER, failedAt: nowDlq },
        });
        try {
          await this.producer.enqueueDeadLetter({
            notificationId,
            adminId,
            originalJobId: String(job.id || buildSmsNotificationJobId(notificationId)),
            failureReason: sanitizeDlqFailureReason(claimResult.message),
            totalAttempts: claimResult.attemptNumber,
            failedAt: nowDlq.toISOString(),
          });
        } catch (dlqErr) {
          logger.warn("DLQ enqueue failed after DB DEAD_LETTER persistence; recoverable via DB DLQ sync", {
            notificationId,
            adminId,
            error: sanitizeErrorMessage(dlqErr),
          });
        }
        throw new UnrecoverableError(claimResult.message);
      }

      const backoffMs =
        queueCfg.dispatchBackoffDelayMs *
        Math.pow(2, Math.max(0, claimResult.attemptNumber - 1));
      await this.prisma.notification.update({
        where: { id: notificationId },
        data: {
          status: NotificationStatus.RETRY_SCHEDULED,
          nextRetryAt: new Date(Date.now() + backoffMs),
        },
      });
      throw new SmsError(503, claimResult.message, {
        category: "GATEWAY_UNAVAILABLE",
      });
    }

    // 9. Call external SMS gateway OUTSIDE PostgreSQL transaction
    logger.info("Dispatching SMS job via worker", {
      notificationId,
      adminId,
      correlationId,
      attemptNumber: claimResult.attemptNumber,
      recipient: maskPhoneNumber(claimResult.recipientPhone),
    });

    try {
      const sendRes = await this.provider.send({
        to: claimResult.recipientPhone,
        message: claimResult.messageBody,
        correlationId,
        deviceId: claimResult.externalDeviceId,
        withDeliveryReport: true,
        encoding: claimResult.encoding,
        segments: claimResult.segments,
      });

      const completedAt = new Date();
      const durationMs = Math.max(
        0,
        completedAt.getTime() - claimResult.startedAt.getTime()
      );
      const usageDate = getIstStartOfDay(completedAt);

      await this.prisma.$transaction(async (tx) => {
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.ACCEPTED,
            gatewayMessageId: sendRes.providerMessageId,
            acceptedAt: completedAt,
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        });

        await tx.notificationAttempt.update({
          where: { id: claimResult.attemptId },
          data: {
            status: NotificationAttemptStatus.ACCEPTED,
            completedAt,
            durationMs,
          },
        });

        await this.usageService.commitReservationInTx(tx, {
          attemptId: claimResult.attemptId,
          usageDate,
          fallbackSegments: claimResult.segments,
          fallbackAdminId: adminId,
          fallbackGatewayDeviceId: claimResult.gatewayDeviceId,
        });
      });

      return {
        outcome: "ACCEPTED",
        notificationId,
        attemptNumber: claimResult.attemptNumber,
        gatewayMessageId: sendRes.providerMessageId,
      };
    } catch (err: any) {
      const completedAt = new Date();
      const durationMs = Math.max(
        0,
        completedAt.getTime() - claimResult.startedAt.getTime()
      );
      const errorCode =
        typeof err?.category === "string" ? err.category : "PROVIDER_ERROR";
      const errorMessage = sanitizeErrorMessage(err);
      const classification: string =
        typeof err?.classification === "string"
          ? err.classification
          : "RETRYABLE";

      if (classification === "RECONCILE_REQUIRED") {
        await this.prisma.$transaction(async (tx) => {
          await tx.notification.update({
            where: { id: notificationId },
            data: {
              status: NotificationStatus.UNKNOWN_OUTCOME,
              lastErrorCode: errorCode,
              lastErrorMessage: errorMessage,
            },
          });

          await tx.notificationAttempt.update({
            where: { id: claimResult.attemptId },
            data: {
              status: NotificationAttemptStatus.UNKNOWN_OUTCOME,
              errorCode,
              errorMessage,
              completedAt,
              durationMs,
            },
          });

          await this.usageService.markReservationUncertainInTx(tx, {
            attemptId: claimResult.attemptId,
            usageDate: getIstStartOfDay(completedAt),
          });
        });

        try {
          await this.producer.enqueueReconciliation({
            notificationId,
            adminId,
            correlationId,
          });
        } catch (recErr) {
          logger.warn("Reconciliation enqueue failed after DB UNKNOWN_OUTCOME persistence; recoverable via DB sync", {
            notificationId,
            adminId,
            error: sanitizeErrorMessage(recErr),
          });
        }

        return {
          outcome: "RECONCILE_REQUIRED",
          notificationId,
          attemptNumber: claimResult.attemptNumber,
        };
      }

      if (
        errorCode === "AUTHENTICATION_FAILED" ||
        errorCode === "SIM_UNAVAILABLE"
      ) {
        const queueCfg = loadSmsQueueConfig();
        const pauseDelayMs = computeRetryDelayMs({
          attemptNumber: Math.max(1, claimResult.attemptNumber),
          baseDelayMs: queueCfg.dispatchBackoffDelayMs,
        });
        const nextRetryAt = new Date(completedAt.getTime() + pauseDelayMs);

        await this.prisma.$transaction(async (tx) => {
          // Pause ONLY this gateway device; unrelated devices stay active
          await tx.smsGatewayDevice.update({
            where: { id: claimResult.gatewayDeviceId },
            data: { isActive: false },
          });

          // Do not consume submission attempt when gateway auth/SIM prevented submission
          await tx.notification.update({
            where: { id: notificationId },
            data: {
              status: NotificationStatus.RETRY_SCHEDULED,
              attemptCount: Math.max(0, claimResult.attemptNumber - 1),
              lastErrorCode: errorCode,
              lastErrorMessage: errorMessage,
              nextRetryAt,
            },
          });

          await tx.notificationAttempt.update({
            where: { id: claimResult.attemptId },
            data: {
              status: NotificationAttemptStatus.FAILED,
              errorCode,
              errorMessage,
              completedAt,
              durationMs,
            },
          });

          await this.usageService.releaseReservationInTx(tx, {
            attemptId: claimResult.attemptId,
            usageDate: getIstStartOfDay(completedAt),
            countAsFailure: true,
          });
        });

        const alertPayload: GatewayAdminAlert = {
          alertType: "GATEWAY_PAUSED",
          adminId,
          gatewayDeviceId: claimResult.gatewayDeviceId,
          externalDeviceId: claimResult.externalDeviceId,
          reason: errorCode,
          message: errorMessage,
          notificationId,
          timestamp: completedAt.toISOString(),
        };
        logger.error("ADMIN_ALERT: Gateway device paused", alertPayload);
        await this.onAdminAlert?.(alertPayload);

        if (token && typeof job.moveToDelayed === "function") {
          await job.moveToDelayed(nextRetryAt.getTime(), token);
          throw new DelayedError(errorMessage);
        }

        return {
          outcome: "RETRY_SCHEDULED",
          notificationId,
          attemptNumber: Math.max(0, claimResult.attemptNumber - 1),
        };
      }

      const exhausted = claimResult.attemptNumber >= claimResult.maxAttempts;
      if (classification === "PERMANENT" || exhausted) {
        await this.prisma.$transaction(async (tx) => {
          await tx.notification.update({
            where: { id: notificationId },
            data: {
              status: NotificationStatus.DEAD_LETTER,
              lastErrorCode: errorCode,
              lastErrorMessage: errorMessage,
              failedAt: completedAt,
            },
          });

          await tx.notificationAttempt.update({
            where: { id: claimResult.attemptId },
            data: {
              status: NotificationAttemptStatus.FAILED,
              errorCode,
              errorMessage,
              completedAt,
              durationMs,
            },
          });

          await this.usageService.releaseReservationInTx(tx, {
            attemptId: claimResult.attemptId,
            usageDate: getIstStartOfDay(completedAt),
            countAsFailure: true,
          });
        });

        try {
          await this.producer.enqueueDeadLetter({
            notificationId,
            adminId,
            originalJobId: String(job.id || buildSmsNotificationJobId(notificationId)),
            failureReason: sanitizeDlqFailureReason(errorMessage),
            totalAttempts: claimResult.attemptNumber,
            failedAt: completedAt.toISOString(),
          });
        } catch (dlqErr) {
          logger.warn("DLQ enqueue failed after DB DEAD_LETTER persistence; recoverable via DB DLQ sync", {
            notificationId,
            adminId,
            error: sanitizeErrorMessage(dlqErr),
          });
        }

        throw new UnrecoverableError(errorMessage);
      }

      // Confirmed RETRYABLE with remaining attempts (exponential backoff + jitter + Retry-After)
      const queueCfg = loadSmsQueueConfig();
      const backoffMs = computeRetryDelayMs({
        attemptNumber: claimResult.attemptNumber,
        baseDelayMs: queueCfg.dispatchBackoffDelayMs,
        retryAfterMs:
          typeof err?.retryAfterMs === "number" ? err.retryAfterMs : undefined,
      });

      await this.prisma.$transaction(async (tx) => {
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.RETRY_SCHEDULED,
            lastErrorCode: errorCode,
            lastErrorMessage: errorMessage,
            nextRetryAt: new Date(Date.now() + backoffMs),
          },
        });

        await tx.notificationAttempt.update({
          where: { id: claimResult.attemptId },
          data: {
            status: NotificationAttemptStatus.FAILED,
            errorCode,
            errorMessage,
            completedAt,
            durationMs,
          },
        });

        await this.usageService.releaseReservationInTx(tx, {
          attemptId: claimResult.attemptId,
          usageDate: getIstStartOfDay(completedAt),
          countAsFailure: true,
        });
      });

      throw err;
    }
  }
}

