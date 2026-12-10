import { UnrecoverableError, Worker, type Job } from "bullmq";
import {
  NotificationAttemptStatus,
  NotificationEventType,
  NotificationStatus,
  type NotificationSettings,
  type PrismaClient,
} from "@prisma/client";
import logger from "../../../config/logger.js";
import { getIstStartOfDay } from "../../rateChart/utils/dateUtils.js";
import {
  SMS_QUEUE_NAMES,
  loadSmsQueueConfig,
} from "../queues/notification-queues.config.js";
import {
  BullMqSmsNotificationProducer,
  parseWorkerRedisConnectionOptions,
  resolveQueueRedisUrl,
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
    const usage = await this.prisma.smsUsage.findUnique({
      where: {
        adminId_gatewayDeviceId_usageDate: {
          adminId: input.adminId,
          gatewayDeviceId: input.gatewayDeviceId,
          usageDate: input.usageDate,
        },
      },
      select: { segmentCount: true },
    });

    const usedSegments = usage?.segmentCount ?? 0;
    if (usedSegments + input.requiredSegments > this.dailySegmentLimit) {
      return {
        allowed: false,
        reason: `Daily SMS segment limit exceeded (${usedSegments} + ${input.requiredSegments} > ${this.dailySegmentLimit})`,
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
  private worker: Worker<SmsJobData, ProcessSmsJobResult> | null = null;

  constructor(params: {
    prisma: PrismaClient;
    producer: NotificationQueueProducer;
    provider?: SmsProvider;
    smsConfig?: SmsConfig;
    workerConfig?: SmsWorkerConfig;
    quotaChecker?: SmsQuotaChecker;
  }) {
    this.prisma = params.prisma;
    this.producer = params.producer;
    this.smsConfig = params.smsConfig ?? loadSmsConfig();
    this.provider = params.provider ?? createSmsProvider(this.smsConfig);
    this.workerConfig = params.workerConfig ?? loadSmsWorkerConfig();
    this.quotaChecker =
      params.quotaChecker ??
      new DatabaseSmsDailyQuotaChecker(
        this.prisma,
        this.smsConfig.dailySegmentLimit ?? 100
      );
  }

  start(): void {
    if (!this.workerConfig.enabled || this.worker) {
      return;
    }

    this.worker = new Worker<SmsJobData, ProcessSmsJobResult>(
      SMS_QUEUE_NAMES.DISPATCH,
      async (job) => this.processJob(job),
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

  async processJob(job: Job<SmsJobData>): Promise<ProcessSmsJobResult> {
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
        const nextAttempt = notif.attemptCount + 1;
        const msg = !this.smsConfig.enabled
          ? "SMS gateway is disabled (SMS_ENABLED=false)"
          : "No active SmsGatewayDevice configured for tenant";

        await tx.notificationAttempt.create({
          data: {
            adminId,
            notificationId,
            attemptNumber: nextAttempt,
            gatewayDeviceId: activeDevice?.id ?? null,
            status: NotificationAttemptStatus.FAILED,
            errorCode: "GATEWAY_UNAVAILABLE",
            errorMessage: msg,
            startedAt: now,
            completedAt: now,
            durationMs: 0,
          },
        });

        await tx.notification.update({
          where: { id: notificationId },
          data: {
            attemptCount: nextAttempt,
            lastErrorCode: "GATEWAY_UNAVAILABLE",
            lastErrorMessage: msg,
          },
        });

        return {
          action: "RETRY",
          code: "GATEWAY_UNAVAILABLE",
          message: msg,
          attemptNumber: nextAttempt,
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

      // 8. Compute segment count for optional quota check & usage tracking
      const seg = calculateSmsSegments(notif.messageBody);
      if (this.quotaChecker) {
        const usageDate = getIstStartOfDay(now);
        const quota = await this.quotaChecker.hasRemainingQuota({
          adminId,
          gatewayDeviceId: activeDevice.id,
          usageDate,
          requiredSegments: seg.segmentCount,
        });
        if (!quota.allowed) {
          const nextAttempt = notif.attemptCount + 1;
          const msg = quota.reason || "Daily SMS quota exceeded";

          await tx.notificationAttempt.create({
            data: {
              adminId,
              notificationId,
              attemptNumber: nextAttempt,
              gatewayDeviceId: activeDevice.id,
              status: NotificationAttemptStatus.FAILED,
              errorCode: "QUOTA_EXCEEDED",
              errorMessage: msg,
              startedAt: now,
              completedAt: now,
              durationMs: 0,
            },
          });

          await tx.notification.update({
            where: { id: notificationId },
            data: {
              attemptCount: nextAttempt,
              lastErrorCode: "QUOTA_EXCEEDED",
              lastErrorMessage: msg,
            },
          });

          return {
            action: "RETRY",
            code: "QUOTA_EXCEEDED",
            message: msg,
            attemptNumber: nextAttempt,
          };
        }
      }

      // 8. Atomically claim notification and create STARTED attempt
      const attemptNumber = notif.attemptCount + 1;
      await tx.notification.update({
        where: { id: notificationId },
        data: {
          status: NotificationStatus.PROCESSING,
          attemptCount: attemptNumber,
          gatewayDeviceId: activeDevice.id,
          nextRetryAt: null,
        },
      });

      const attempt = await tx.notificationAttempt.create({
        data: {
          adminId,
          notificationId,
          attemptNumber,
          gatewayDeviceId: activeDevice.id,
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
      await this.producer.enqueueReconciliation({
        notificationId,
        adminId,
        correlationId,
      });
      return { outcome: "RECONCILE_REQUIRED", notificationId };
    }

    if (claimResult.action === "DLQ") {
      await this.producer.enqueueDeadLetter({
        notificationId,
        adminId,
        correlationId,
      });
      throw new UnrecoverableError(claimResult.message);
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
        await this.prisma.notification.update({
          where: { id: notificationId },
          data: { status: NotificationStatus.DEAD_LETTER, failedAt: new Date() },
        });
        await this.producer.enqueueDeadLetter({
          notificationId,
          adminId,
          correlationId,
        });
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

        await tx.smsUsage.upsert({
          where: {
            adminId_gatewayDeviceId_usageDate: {
              adminId,
              gatewayDeviceId: claimResult.gatewayDeviceId,
              usageDate,
            },
          },
          create: {
            adminId,
            gatewayDeviceId: claimResult.gatewayDeviceId,
            usageDate,
            segmentCount: claimResult.segments,
          },
          update: {
            segmentCount: { increment: claimResult.segments },
          },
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
        });

        await this.producer.enqueueReconciliation({
          notificationId,
          adminId,
          correlationId,
        });

        return {
          outcome: "RECONCILE_REQUIRED",
          notificationId,
          attemptNumber: claimResult.attemptNumber,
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
        });

        await this.producer.enqueueDeadLetter({
          notificationId,
          adminId,
          correlationId,
        });

        throw new UnrecoverableError(errorMessage);
      }

      // Confirmed RETRYABLE with remaining attempts
      const queueCfg = loadSmsQueueConfig();
      const backoffMs =
        queueCfg.dispatchBackoffDelayMs *
        Math.pow(2, Math.max(0, claimResult.attemptNumber - 1));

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
      });

      throw err;
    }
  }
}

