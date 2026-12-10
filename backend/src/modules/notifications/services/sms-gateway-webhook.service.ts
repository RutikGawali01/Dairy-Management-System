import crypto from "node:crypto";
import {
  NotificationAttemptStatus,
  NotificationEventType,
  NotificationStatus,
  SmsReservationStatus,
  type PrismaClient,
} from "@prisma/client";
import ApiError from "../../../utils/ApiError.js";
import logger from "../../../config/logger.js";
import { getIstStartOfDay } from "../../rateChart/utils/dateUtils.js";
import {
  assertValidNotificationTransition,
  TERMINAL_NOTIFICATION_STATUSES,
} from "../constants/notification-lifecycle.js";
import {
  buildSmsCorrelationId,
  buildSmsNotificationJobId,
  sanitizeDlqFailureReason,
  type NotificationQueueProducer,
} from "../queues/sms-notification.queue.js";
import { loadSmsConfig } from "../sms/config/sms.config.js";
import { computeEffectiveBullMqPriority } from "../utils/sms-priority.strategy.js";
import { computeRetryDelayMs } from "../utils/sms-retry.strategy.js";
import { calculateSmsSegments } from "../utils/sms-segment-calculator.js";
import {
  smsGatewayWebhookPayloadSchema,
  type SmsGatewayWebhookPayload,
} from "../validators/sms-webhook.schema.js";
import { SmsUsageService } from "./sms-usage.service.js";

const DEFAULT_MAX_REPLAY_SKEW_SECONDS = 300;
const STALE_ATTEMPT_CLOCK_SKEW_MS = 5000;

export type WebhookProcessingOutcome =
  | "UPDATED_SENT"
  | "UPDATED_DELIVERED"
  | "UPDATED_RETRY_SCHEDULED"
  | "UPDATED_DEAD_LETTER"
  | "EVIDENCE_PRESERVED_ON_TERMINAL"
  | "DUPLICATE_IGNORED"
  | "IGNORED_OUT_OF_ORDER_OR_TERMINAL"
  | "IGNORED_STALE_ATTEMPT"
  | "IGNORED_UNKNOWN_MESSAGE"
  | "IGNORED_NON_DELIVERY_EVENT";

export interface WebhookProcessResult {
  outcome: WebhookProcessingOutcome;
  notificationId?: string;
  status?: NotificationStatus;
}

type PostCommitQueueAction =
  | {
      type: "RETRY";
      notificationId: string;
      adminId: string;
      eventType: NotificationEventType;
      createdAt: Date;
      delayMs: number;
    }
  | {
      type: "DLQ";
      notificationId: string;
      adminId: string;
      failureReason: string;
      totalAttempts: number;
      failedAt: string;
    };

function isPermanentFailureReason(reason?: string): boolean {
  if (!reason) return false;
  const lower = reason.toLowerCase();
  return (
    lower.includes("invalid") ||
    lower.includes("recipient") ||
    lower.includes("blocked") ||
    lower.includes("opt") ||
    lower.includes("unsubscribe") ||
    lower.includes("unsupported") ||
    lower.includes("blacklist") ||
    lower.includes("malformed")
  );
}

function parseEventTimestamp(
  payload: SmsGatewayWebhookPayload,
  fallbackHeaderTimestampSec: number
): Date {
  const iso =
    payload.payload.deliveredAt ||
    payload.payload.sentAt ||
    payload.payload.failedAt;
  if (iso) {
    const dt = new Date(iso);
    if (!Number.isNaN(dt.getTime())) {
      return dt;
    }
  }
  return new Date(fallbackHeaderTimestampSec * 1000);
}

export function verifySmsGatewayWebhookSignature(params: {
  rawBody: Buffer | string;
  signatureHeader: string | undefined;
  timestampHeader: string | undefined;
  webhookSecret: string | undefined;
  nowMs?: number;
  maxReplaySkewSeconds?: number;
}): { timestampSec: number } {
  const secret = params.webhookSecret?.trim();
  if (!secret) {
    throw new ApiError(503, "SMS gateway webhook endpoint is disabled", {
      code: "WEBHOOK_DISABLED",
    });
  }

  const signature = params.signatureHeader?.trim();
  const timestampRaw = params.timestampHeader?.trim();

  if (!signature || !timestampRaw) {
    throw new ApiError(401, "Missing webhook authentication headers", {
      code: "WEBHOOK_AUTH_MISSING",
    });
  }

  if (!/^\d{10,13}$/.test(timestampRaw)) {
    throw new ApiError(401, "Invalid webhook timestamp header", {
      code: "WEBHOOK_TIMESTAMP_INVALID",
    });
  }

  const timestampSec =
    timestampRaw.length === 13
      ? Math.floor(Number(timestampRaw) / 1000)
      : Number(timestampRaw);

  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const maxSkew =
    params.maxReplaySkewSeconds ?? DEFAULT_MAX_REPLAY_SKEW_SECONDS;

  if (
    !Number.isFinite(timestampSec) ||
    Math.abs(nowSec - timestampSec) > maxSkew
  ) {
    throw new ApiError(401, "Webhook timestamp outside replay window", {
      code: "WEBHOOK_TIMESTAMP_EXPIRED",
    });
  }

  if (!/^[a-fA-F0-9]{64}$/.test(signature)) {
    throw new ApiError(401, "Invalid webhook signature format", {
      code: "WEBHOOK_SIGNATURE_INVALID",
    });
  }

  const rawBodyString = Buffer.isBuffer(params.rawBody)
    ? params.rawBody.toString("utf8")
    : params.rawBody;

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${rawBodyString}${timestampRaw}`, "utf8")
    .digest("hex");

  const providedBuf = Buffer.from(signature.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new ApiError(401, "Invalid webhook signature", {
      code: "WEBHOOK_SIGNATURE_INVALID",
    });
  }

  return { timestampSec };
}

export class SmsGatewayWebhookService {
  private readonly prisma: PrismaClient;
  private readonly producer?: NotificationQueueProducer;
  private readonly webhookSecret?: string;
  private readonly maxReplaySkewSeconds: number;
  private readonly usageService: SmsUsageService;

  constructor(params: {
    prisma: PrismaClient;
    producer?: NotificationQueueProducer;
    webhookSecret?: string;
    maxReplaySkewSeconds?: number;
  }) {
    this.prisma = params.prisma;
    this.producer = params.producer;
    this.webhookSecret = params.webhookSecret;
    this.maxReplaySkewSeconds =
      params.maxReplaySkewSeconds ?? DEFAULT_MAX_REPLAY_SKEW_SECONDS;
    this.usageService = new SmsUsageService(this.prisma);
  }

  async handleWebhook(params: {
    rawBody: Buffer | string;
    signatureHeader: string | undefined;
    timestampHeader: string | undefined;
    nowMs?: number;
  }): Promise<WebhookProcessResult> {
    const secret = this.webhookSecret ?? loadSmsConfig().webhookSecret;

    const { timestampSec } = verifySmsGatewayWebhookSignature({
      rawBody: params.rawBody,
      signatureHeader: params.signatureHeader,
      timestampHeader: params.timestampHeader,
      webhookSecret: secret,
      nowMs: params.nowMs,
      maxReplaySkewSeconds: this.maxReplaySkewSeconds,
    });

    const rawBodyString = Buffer.isBuffer(params.rawBody)
      ? params.rawBody.toString("utf8")
      : params.rawBody;

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBodyString);
    } catch {
      throw new ApiError(400, "Malformed JSON webhook payload", {
        code: "WEBHOOK_MALFORMED_JSON",
      });
    }

    const validation = smsGatewayWebhookPayloadSchema.safeParse(parsedJson);
    if (!validation.success) {
      throw new ApiError(400, "Invalid SMS gateway webhook payload", {
        code: "WEBHOOK_INVALID_PAYLOAD",
      });
    }

    const eventData = validation.data;
    if (
      eventData.event === "system:ping" ||
      eventData.event === "sms:received"
    ) {
      return { outcome: "IGNORED_NON_DELIVERY_EVENT" };
    }

    const messageId = eventData.payload.messageId!;
    const eventTime = parseEventTimestamp(eventData, timestampSec);

    const txResult = await this.prisma.$transaction(async (tx) => {
      // Resolve & lock Notification ONLY through verified SmsGatewayDevice externalDeviceId + tenant match
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT n.id
        FROM notifications n
        INNER JOIN sms_gateway_devices d
          ON d.id = n."gatewayDeviceId"
          AND d."adminId" = n."adminId"
        WHERE d."externalDeviceId" = ${eventData.deviceId}
          AND n."gatewayMessageId" = ${messageId}
        FOR UPDATE
      `;

      if (locked.length === 0) {
        return {
          result: { outcome: "IGNORED_UNKNOWN_MESSAGE" } as WebhookProcessResult,
          postCommit: null as PostCommitQueueAction | null,
        };
      }

      const notificationId = locked[0].id;
      const current = await tx.notification.findUniqueOrThrow({
        where: { id: notificationId },
      });

      const latestAttempt = await tx.notificationAttempt.findFirst({
        where: { notificationId },
        orderBy: { attemptNumber: "desc" },
      });

      if (
        latestAttempt &&
        eventTime.getTime() <
          latestAttempt.startedAt.getTime() - STALE_ATTEMPT_CLOCK_SKEW_MS
      ) {
        return {
          result: {
            outcome: "IGNORED_STALE_ATTEMPT",
            notificationId,
            status: current.status,
          } as WebhookProcessResult,
          postCommit: null as PostCommitQueueAction | null,
        };
      }

      const commitUsageIfNeeded = async () => {
        if (!current.gatewayDeviceId) return;
        const seg = calculateSmsSegments(current.messageBody);
        const usageDate = getIstStartOfDay(eventTime);
        if (latestAttempt) {
          await this.usageService.commitReservationInTx(tx, {
            attemptId: latestAttempt.id,
            usageDate,
            fallbackSegments: seg.segmentCount,
            fallbackAdminId: current.adminId,
            fallbackGatewayDeviceId: current.gatewayDeviceId,
            fallbackSimSlot: latestAttempt.simSlot,
          });
        }
      };

      const markLatestAttemptAcceptedIfPending = async () => {
        if (
          latestAttempt &&
          (latestAttempt.status === NotificationAttemptStatus.STARTED ||
            latestAttempt.status === NotificationAttemptStatus.UNKNOWN_OUTCOME)
        ) {
          await tx.notificationAttempt.update({
            where: { id: latestAttempt.id },
            data: {
              status: NotificationAttemptStatus.ACCEPTED,
              errorCode: null,
              errorMessage: null,
              completedAt: latestAttempt.completedAt ?? eventTime,
            },
          });
        }
      };

      if (eventData.event === "sms:sent") {
        if (
          current.status === NotificationStatus.SENT &&
          current.sentAt !== null
        ) {
          return {
            result: {
              outcome: "DUPLICATE_IGNORED",
              notificationId,
              status: current.status,
            } as WebhookProcessResult,
            postCommit: null,
          };
        }

        if (current.status === NotificationStatus.DELIVERED) {
          if (current.sentAt === null) {
            await tx.notification.update({
              where: { id: notificationId },
              data: { sentAt: eventTime },
            });
          }
          return {
            result: {
              outcome: "IGNORED_OUT_OF_ORDER_OR_TERMINAL",
              notificationId,
              status: current.status,
            } as WebhookProcessResult,
            postCommit: null,
          };
        }

        if (TERMINAL_NOTIFICATION_STATUSES.has(current.status)) {
          if (current.sentAt === null) {
            await tx.notification.update({
              where: { id: notificationId },
              data: { sentAt: eventTime },
            });
            await commitUsageIfNeeded();
            return {
              result: {
                outcome: "EVIDENCE_PRESERVED_ON_TERMINAL",
                notificationId,
                status: current.status,
              } as WebhookProcessResult,
              postCommit: null,
            };
          }
          return {
            result: {
              outcome: "IGNORED_OUT_OF_ORDER_OR_TERMINAL",
              notificationId,
              status: current.status,
            } as WebhookProcessResult,
            postCommit: null,
          };
        }

        if (
          current.status === NotificationStatus.ACCEPTED ||
          current.status === NotificationStatus.UNKNOWN_OUTCOME
        ) {
          assertValidNotificationTransition(
            current.status,
            NotificationStatus.SENT
          );
        }

        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.SENT,
            acceptedAt: current.acceptedAt ?? eventTime,
            sentAt: current.sentAt ?? eventTime,
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        });
        await markLatestAttemptAcceptedIfPending();
        await commitUsageIfNeeded();

        return {
          result: {
            outcome: "UPDATED_SENT",
            notificationId,
            status: NotificationStatus.SENT,
          } as WebhookProcessResult,
          postCommit: null,
        };
      }

      if (eventData.event === "sms:delivered") {
        if (current.status === NotificationStatus.DELIVERED) {
          return {
            result: {
              outcome: "DUPLICATE_IGNORED",
              notificationId,
              status: current.status,
            } as WebhookProcessResult,
            postCommit: null,
          };
        }

        if (TERMINAL_NOTIFICATION_STATUSES.has(current.status)) {
          if (current.deliveredAt === null) {
            await tx.notification.update({
              where: { id: notificationId },
              data: {
                sentAt: current.sentAt ?? eventTime,
                deliveredAt: eventTime,
              },
            });
            await commitUsageIfNeeded();
            return {
              result: {
                outcome: "EVIDENCE_PRESERVED_ON_TERMINAL",
                notificationId,
                status: current.status,
              } as WebhookProcessResult,
              postCommit: null,
            };
          }
          return {
            result: {
              outcome: "IGNORED_OUT_OF_ORDER_OR_TERMINAL",
              notificationId,
              status: current.status,
            } as WebhookProcessResult,
            postCommit: null,
          };
        }

        if (
          current.status === NotificationStatus.ACCEPTED ||
          current.status === NotificationStatus.SENT ||
          current.status === NotificationStatus.UNKNOWN_OUTCOME
        ) {
          assertValidNotificationTransition(
            current.status,
            NotificationStatus.DELIVERED
          );
        }

        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.DELIVERED,
            acceptedAt: current.acceptedAt ?? eventTime,
            sentAt: current.sentAt ?? eventTime,
            deliveredAt: current.deliveredAt ?? eventTime,
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        });
        await markLatestAttemptAcceptedIfPending();
        await commitUsageIfNeeded();

        return {
          result: {
            outcome: "UPDATED_DELIVERED",
            notificationId,
            status: NotificationStatus.DELIVERED,
          } as WebhookProcessResult,
          postCommit: null,
        };
      }

      // eventData.event === "sms:failed"
      if (
        TERMINAL_NOTIFICATION_STATUSES.has(current.status) ||
        current.status === NotificationStatus.RETRY_SCHEDULED
      ) {
        return {
          result: {
            outcome: "IGNORED_OUT_OF_ORDER_OR_TERMINAL",
            notificationId,
            status: current.status,
          } as WebhookProcessResult,
          postCommit: null,
        };
      }

      const failureReason = sanitizeDlqFailureReason(
        eventData.payload.reason || "Gateway reported SMS failure"
      );
      const alreadySubmitted =
        current.acceptedAt !== null ||
        current.sentAt !== null ||
        latestAttempt?.status === NotificationAttemptStatus.ACCEPTED;

      if (alreadySubmitted) {
        await commitUsageIfNeeded();
      } else if (
        latestAttempt &&
        (latestAttempt.reservationStatus === SmsReservationStatus.RESERVED ||
          latestAttempt.reservationStatus === SmsReservationStatus.UNCERTAIN)
      ) {
        await this.usageService.releaseReservationInTx(tx, {
          attemptId: latestAttempt.id,
          countAsFailure: true,
        });
      }

      const permanent = isPermanentFailureReason(eventData.payload.reason);
      const canRetry =
        !alreadySubmitted &&
        !permanent &&
        current.attemptCount < current.maxAttempts;

      if (canRetry) {
        const delayMs = computeRetryDelayMs({
          attemptNumber: Math.max(1, current.attemptCount),
        });
        const nextRetryAt = new Date(Date.now() + delayMs);

        await tx.notification.update({
          where: { id: notificationId },
          data: {
            status: NotificationStatus.RETRY_SCHEDULED,
            lastErrorCode: "GATEWAY_WEBHOOK_RETRYABLE_FAILURE",
            lastErrorMessage: failureReason,
            nextRetryAt,
          },
        });

        if (latestAttempt) {
          await tx.notificationAttempt.update({
            where: { id: latestAttempt.id },
            data: {
              status: NotificationAttemptStatus.FAILED,
              errorCode: "GATEWAY_WEBHOOK_RETRYABLE_FAILURE",
              errorMessage: failureReason,
              completedAt: latestAttempt.completedAt ?? eventTime,
            },
          });
        }

        return {
          result: {
            outcome: "UPDATED_RETRY_SCHEDULED",
            notificationId,
            status: NotificationStatus.RETRY_SCHEDULED,
          } as WebhookProcessResult,
          postCommit: {
            type: "RETRY" as const,
            notificationId,
            adminId: current.adminId,
            eventType: current.eventType,
            createdAt: current.createdAt,
            delayMs,
          },
        };
      }

      // Terminal failure -> DEAD_LETTER
      await tx.notification.update({
        where: { id: notificationId },
        data: {
          status: NotificationStatus.DEAD_LETTER,
          failedAt: current.failedAt ?? eventTime,
          lastErrorCode: permanent
            ? "GATEWAY_WEBHOOK_PERMANENT_FAILURE"
            : "GATEWAY_WEBHOOK_FAILED",
          lastErrorMessage: failureReason,
          nextRetryAt: null,
        },
      });

      if (latestAttempt) {
        await tx.notificationAttempt.update({
          where: { id: latestAttempt.id },
          data: {
            status: NotificationAttemptStatus.FAILED,
            errorCode: permanent
              ? "GATEWAY_WEBHOOK_PERMANENT_FAILURE"
              : "GATEWAY_WEBHOOK_FAILED",
            errorMessage: failureReason,
            completedAt: latestAttempt.completedAt ?? eventTime,
          },
        });
      }

      return {
        result: {
          outcome: "UPDATED_DEAD_LETTER",
          notificationId,
          status: NotificationStatus.DEAD_LETTER,
        } as WebhookProcessResult,
        postCommit: {
          type: "DLQ" as const,
          notificationId,
          adminId: current.adminId,
          failureReason,
          totalAttempts: current.attemptCount,
          failedAt: eventTime.toISOString(),
        },
      };
    });

    if (txResult.postCommit && this.producer) {
      const action = txResult.postCommit;
      try {
        if (action.type === "RETRY") {
          const priority = computeEffectiveBullMqPriority({
            eventType: action.eventType,
            createdAt: action.createdAt,
          });
          await this.producer.enqueue(
            {
              notificationId: action.notificationId,
              adminId: action.adminId,
              correlationId: buildSmsCorrelationId(action.notificationId),
              priority,
              delayMs: action.delayMs,
            },
            5000,
            { replaceTerminalJob: true }
          );
        } else {
          await this.producer.enqueueDeadLetter({
            notificationId: action.notificationId,
            adminId: action.adminId,
            originalJobId: buildSmsNotificationJobId(action.notificationId),
            failureReason: action.failureReason,
            totalAttempts: action.totalAttempts,
            failedAt: action.failedAt,
          });
        }
      } catch (queueErr) {
        // PostgreSQL state is already durable; Phase 7B reconciliation recovers missed DLQ/retry jobs.
        logger.warn("sms_webhook_post_commit_queue_failed", {
          notificationId: action.notificationId,
          actionType: action.type,
          error:
            queueErr instanceof Error ? queueErr.message : String(queueErr),
        });
      }
    }

    logger.info("sms_gateway_webhook_processed", {
      event: eventData.event,
      outcome: txResult.result.outcome,
      notificationId: txResult.result.notificationId,
    });

    return txResult.result;
  }
}

