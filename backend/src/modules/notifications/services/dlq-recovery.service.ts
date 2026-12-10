import { NotificationStatus, type PrismaClient } from "@prisma/client";
import logger from "../../../config/logger.js";
import ApiError from "../../../utils/ApiError.js";
import {
  buildSmsCorrelationId,
  buildSmsNotificationJobId,
  sanitizeDlqFailureReason,
  type NotificationQueueProducer,
} from "../queues/sms-notification.queue.js";
import { isEventEnabledInSettings } from "./notification-settings.service.js";
import { normalizePhoneNumberToE164 } from "../sms/validators/sms.schema.js";
import { computeEffectiveBullMqPriority } from "../utils/sms-priority.strategy.js";

const MAX_LIFETIME_RETRY_CEILING = 10;

export interface FailedNotificationItem {
  id: string;
  eventType: string;
  referenceId: string;
  status: NotificationStatus;
  failureReason: string | null;
  lastErrorCode: string | null;
  attemptCount: number;
  maxAttempts: number;
  failedAt: string | null;
  createdAt: string;
  expiresAt: string | null;
  customer: {
    id: string;
    code: number;
    name: string;
    mobile: string;
  };
  gatewayDevice: {
    id: string;
    name: string;
    externalDeviceId: string;
    isActive: boolean;
  } | null;
}

export interface GatewayPauseAlertItem {
  gatewayDeviceId: string;
  name: string;
  externalDeviceId: string;
  reasonCode: string | null;
  message: string | null;
  updatedAt: string;
}

export class DlqRecoveryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly producer?: NotificationQueueProducer
  ) {}

  private assertAdminAuthorized(actorRole?: string): void {
    const normalized = (actorRole || "ADMIN").trim().toUpperCase();
    if (normalized !== "ADMIN") {
      throw new ApiError(403, "Only authorized dairy administrators can manage failed SMS notifications", {
        code: "FORBIDDEN_DLQ_ACTION",
      });
    }
  }

  async listFailuresAndAlerts(
    adminId: string,
    limit = 50
  ): Promise<{
    failures: FailedNotificationItem[];
    gatewayAlerts: GatewayPauseAlertItem[];
  }> {
    const boundedLimit = Math.min(Math.max(1, limit), 100);

    const [rows, pausedDevices] = await Promise.all([
      this.prisma.notification.findMany({
        where: {
          adminId,
          OR: [
            {
              status: {
                in: [
                  NotificationStatus.DEAD_LETTER,
                  NotificationStatus.FAILED,
                  NotificationStatus.UNKNOWN_OUTCOME,
                  NotificationStatus.DEFERRED_QUOTA,
                ],
              },
            },
            {
              status: NotificationStatus.RETRY_SCHEDULED,
              lastErrorCode: {
                in: ["AUTHENTICATION_FAILED", "SIM_UNAVAILABLE", "QUOTA_EXCEEDED"],
              },
            },
          ],
        },
        include: {
          customer: {
            select: { id: true, code: true, name: true, mobile: true },
          },
          gatewayDevice: {
            select: { id: true, name: true, externalDeviceId: true, isActive: true },
          },
        },
        orderBy: [{ failedAt: "desc" }, { updatedAt: "desc" }],
        take: boundedLimit,
      }),
      this.prisma.smsGatewayDevice.findMany({
        where: { adminId, isActive: false },
        orderBy: { updatedAt: "desc" },
        take: 20,
      }),
    ]);

    const gatewayAlerts: GatewayPauseAlertItem[] = await Promise.all(
      pausedDevices.map(async (dev) => {
        const latestCause = await this.prisma.notificationAttempt.findFirst({
          where: {
            adminId,
            gatewayDeviceId: dev.id,
            errorCode: { in: ["AUTHENTICATION_FAILED", "SIM_UNAVAILABLE"] },
          },
          orderBy: { startedAt: "desc" },
          select: { errorCode: true, errorMessage: true },
        });
        return {
          gatewayDeviceId: dev.id,
          name: dev.name,
          externalDeviceId: dev.externalDeviceId,
          reasonCode: latestCause?.errorCode ?? null,
          message: latestCause?.errorMessage ?? "Gateway device is currently paused",
          updatedAt: dev.updatedAt.toISOString(),
        };
      })
    );

    const deferredRows = rows.filter(
      (r) => r.status === NotificationStatus.DEFERRED_QUOTA
    );
    if (deferredRows.length > 0) {
      const nextWin = deferredRows
        .map((r) => r.nextRetryAt)
        .filter((d): d is Date => Boolean(d))
        .sort((a, b) => a.getTime() - b.getTime())[0];
      gatewayAlerts.push({
        gatewayDeviceId: deferredRows[0].gatewayDeviceId || "quota-exhausted",
        name: deferredRows[0].gatewayDevice?.name || "Daily SMS Quota",
        externalDeviceId:
          deferredRows[0].gatewayDevice?.externalDeviceId || "sim-quota",
        reasonCode: "QUOTA_EXHAUSTED",
        message: `${deferredRows.length} SMS notification(s) deferred due to exhausted daily quota${nextWin ? ` (next window: ${nextWin.toISOString()})` : ""}.`,
        updatedAt: new Date().toISOString(),
      });
    }

    const failures: FailedNotificationItem[] = rows.map((r) => ({
      id: r.id,
      eventType: r.eventType,
      referenceId: r.referenceId,
      status: r.status,
      failureReason: r.lastErrorMessage,
      lastErrorCode: r.lastErrorCode,
      attemptCount: r.attemptCount,
      maxAttempts: r.maxAttempts,
      failedAt: r.failedAt ? r.failedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      customer: r.customer,
      gatewayDevice: r.gatewayDevice,
    }));

    return { failures, gatewayAlerts };
  }

  /**
   * DB-backed DLQ recovery: ensures terminal DEAD_LETTER notifications have a
   * corresponding job in `sms-dead-letter-queue` even after worker crashes or Redis outages.
   */
  async reconcileMissingDeadLetterJobs(batchSize = 50): Promise<{
    scanned: number;
    enqueued: number;
    deduplicated: number;
  }> {
    if (!this.producer) {
      return { scanned: 0, enqueued: 0, deduplicated: 0 };
    }

    const deadLetters = await this.prisma.notification.findMany({
      where: { status: NotificationStatus.DEAD_LETTER },
      orderBy: { updatedAt: "asc" },
      take: Math.min(Math.max(1, batchSize), 200),
      select: {
        id: true,
        adminId: true,
        lastErrorMessage: true,
        attemptCount: true,
        failedAt: true,
        updatedAt: true,
      },
    });

    let enqueued = 0;
    let deduplicated = 0;

    for (const item of deadLetters) {
      const res = await this.producer.enqueueDeadLetter(
        {
          notificationId: item.id,
          adminId: item.adminId,
          originalJobId: buildSmsNotificationJobId(item.id),
          failureReason: sanitizeDlqFailureReason(item.lastErrorMessage ?? undefined),
          totalAttempts: item.attemptCount,
          failedAt: (item.failedAt ?? item.updatedAt).toISOString(),
        },
        5000,
        { replaceTerminalJob: true }
      );
      if (res.deduplicated) {
        deduplicated += 1;
      } else {
        enqueued += 1;
      }
    }

    return {
      scanned: deadLetters.length,
      enqueued,
      deduplicated,
    };
  }

  async retryFailedNotification(params: {
    adminId: string;
    actorRole?: string;
    notificationId: string;
  }): Promise<{
    notificationId: string;
    status: NotificationStatus;
    newMaxAttempts: number;
    queuedImmediately: boolean;
  }> {
    this.assertAdminAuthorized(params.actorRole);
    const { adminId, notificationId } = params;
    const now = new Date();

    const txResult = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM notifications
        WHERE id = ${notificationId} AND "adminId" = ${adminId}
        FOR UPDATE
      `;

      if (locked.length === 0) {
        throw new ApiError(404, "Failed notification not found", {
          code: "NOTIFICATION_NOT_FOUND",
        });
      }

      const notif = await tx.notification.findUniqueOrThrow({
        where: { id: notificationId },
        include: {
          customer: { select: { id: true, mobile: true, name: true } },
        },
      });

      if (notif.status === NotificationStatus.UNKNOWN_OUTCOME) {
        throw new ApiError(
          409,
          "Notification has an ambiguous outcome and must be reconciled before retrying",
          { code: "AMBIGUOUS_OUTCOME_REQUIRES_RECONCILIATION" }
        );
      }

      if (notif.status !== NotificationStatus.DEAD_LETTER) {
        throw new ApiError(
          409,
          `Only DEAD_LETTER notifications can be manually retried (current status: ${notif.status})`,
          { code: "INVALID_RETRY_STATE" }
        );
      }

      if (
        notif.gatewayMessageId ||
        notif.acceptedAt ||
        notif.sentAt ||
        notif.deliveredAt
      ) {
        throw new ApiError(
          409,
          "Notification was already submitted to gateway and cannot be manually retried",
          { code: "ALREADY_SUBMITTED" }
        );
      }

      if (notif.maxAttempts >= MAX_LIFETIME_RETRY_CEILING) {
        throw new ApiError(
          409,
          `Maximum manual retry ceiling (${MAX_LIFETIME_RETRY_CEILING}) reached`,
          { code: "MANUAL_RETRY_CEILING_REACHED" }
        );
      }

      if (notif.expiresAt && notif.expiresAt <= now) {
        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.EXPIRED,
            lastErrorCode: "NOTIFICATION_EXPIRED",
            lastErrorMessage: "Notification expired before manual retry",
          },
        });
        throw new ApiError(409, "Notification has expired and is no longer relevant", {
          code: "NOTIFICATION_EXPIRED",
        });
      }

      const [settings, preference] = await Promise.all([
        tx.notificationSettings.findUnique({ where: { adminId } }),
        tx.customerNotificationPreference.findUnique({
          where: { adminId_customerId: { adminId, customerId: notif.customerId } },
        }),
      ]);

      if (!isEventEnabledInSettings(settings, notif.eventType)) {
        throw new ApiError(409, "Dairy SMS notifications or category are currently disabled", {
          code: "DAIRY_SMS_DISABLED",
        });
      }

      if (!preference?.smsConsent) {
        throw new ApiError(409, "Farmer has opted out of SMS notifications", {
          code: "FARMER_CONSENT_MISSING",
        });
      }

      const currentNormalizedPhone = normalizePhoneNumberToE164(notif.customer.mobile);
      if (currentNormalizedPhone !== notif.recipientPhone) {
        throw new ApiError(
          409,
          "Farmer mobile number has changed since this notification was created; unsafe retry blocked to preserve historical snapshot",
          { code: "RECIPIENT_PHONE_CHANGED" }
        );
      }

      const newMaxAttempts = notif.maxAttempts + 1;

      await tx.notification.update({
        where: { id: notificationId },
        data: {
          status: NotificationStatus.PENDING,
          maxAttempts: newMaxAttempts,
          failedAt: null,
          nextRetryAt: null,
          lastErrorCode: "MANUAL_RETRY_REQUESTED",
          lastErrorMessage: "Audited manual retry requested by administrator",
        },
      });

      await tx.notificationOutbox.upsert({
        where: { notificationId },
        create: {
          adminId,
          notificationId,
          status: "PENDING",
          publishAttemptCount: 0,
        },
        update: {
          status: "PENDING",
          claimToken: null,
          claimedAt: null,
          leaseExpiresAt: null,
          nextRetryAt: null,
          lastErrorCode: null,
          lastErrorMessage: null,
          publishedAt: null,
        },
      });

      return {
        notificationId,
        previousAttemptCount: notif.attemptCount,
        newMaxAttempts,
        eventType: notif.eventType,
        dbPriority: notif.priority,
        createdAt: notif.createdAt,
      };
    });

    logger.info("ADMIN_MANUAL_RETRY_AUDITED", {
      adminId,
      notificationId: txResult.notificationId,
      previousAttemptCount: txResult.previousAttemptCount,
      newMaxAttempts: txResult.newMaxAttempts,
      correlationId: buildSmsCorrelationId(txResult.notificationId),
    });

    // Best-effort immediate queue publication; if Redis is unavailable, NotificationOutbox recovers it
    let queuedImmediately = false;
    if (this.producer) {
      try {
        await this.producer.enqueue(
          {
            notificationId: txResult.notificationId,
            adminId,
            correlationId: buildSmsCorrelationId(txResult.notificationId),
            priority: computeEffectiveBullMqPriority({
              eventType: txResult.eventType,
              dbPriority: txResult.dbPriority,
              createdAt: txResult.createdAt,
            }),
          },
          5000,
          { replaceTerminalJob: true }
        );
        await this.prisma.$transaction(async (tx) => {
          await tx.notificationOutbox.update({
            where: { notificationId: txResult.notificationId },
            data: { status: "PUBLISHED", publishedAt: new Date() },
          });
          await tx.notification.update({
            where: { id: txResult.notificationId, status: NotificationStatus.PENDING },
            data: { status: NotificationStatus.QUEUED },
          });
        });
        queuedImmediately = true;
      } catch (err: any) {
        logger.warn("Manual retry outbox left PENDING for recovery due to Redis error", {
          adminId,
          notificationId: txResult.notificationId,
          error: err?.message,
        });
      }
    }

    return {
      notificationId: txResult.notificationId,
      status: queuedImmediately ? NotificationStatus.QUEUED : NotificationStatus.PENDING,
      newMaxAttempts: txResult.newMaxAttempts,
      queuedImmediately,
    };
  }

  async dismissFailedNotification(params: {
    adminId: string;
    actorRole?: string;
    notificationId: string;
  }): Promise<{ notificationId: string; status: NotificationStatus }> {
    this.assertAdminAuthorized(params.actorRole);
    const { adminId, notificationId } = params;

    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM notifications
        WHERE id = ${notificationId} AND "adminId" = ${adminId}
        FOR UPDATE
      `;

      if (locked.length === 0) {
        throw new ApiError(404, "Notification not found", {
          code: "NOTIFICATION_NOT_FOUND",
        });
      }

      const notif = await tx.notification.findUniqueOrThrow({
        where: { id: notificationId },
      });

      if (
        notif.gatewayMessageId ||
        notif.acceptedAt ||
        notif.sentAt ||
        notif.deliveredAt
      ) {
        throw new ApiError(
          409,
          "Cannot dismiss a notification already submitted to the SMS gateway",
          { code: "ALREADY_SUBMITTED" }
        );
      }

      const dismissable: NotificationStatus[] = [
        NotificationStatus.DEAD_LETTER,
        NotificationStatus.RETRY_SCHEDULED,
        NotificationStatus.DEFERRED_QUOTA,
        NotificationStatus.PENDING,
        NotificationStatus.QUEUED,
        NotificationStatus.FAILED,
      ];
      if (!dismissable.includes(notif.status)) {
        throw new ApiError(
          409,
          `Notification in status ${notif.status} cannot be dismissed`,
          { code: "INVALID_DISMISS_STATE" }
        );
      }

      await tx.notification.update({
        where: { id: notificationId },
        data: {
          status: NotificationStatus.CANCELLED,
          nextRetryAt: null,
          lastErrorCode: "ADMIN_CANCELLED",
          lastErrorMessage: "Dismissed/cancelled by administrator",
        },
      });

      await tx.notificationOutbox.updateMany({
        where: { notificationId, status: "PENDING" },
        data: {
          status: "FAILED",
          lastErrorCode: "ADMIN_CANCELLED",
          lastErrorMessage: "Notification cancelled by administrator",
        },
      });
    });

    logger.info("ADMIN_NOTIFICATION_DISMISSED", {
      adminId,
      notificationId,
    });

    return {
      notificationId,
      status: NotificationStatus.CANCELLED,
    };
  }
}

