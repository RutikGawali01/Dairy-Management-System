import {
  NotificationOutboxStatus,
  NotificationStatus,
  type Prisma,
} from "@prisma/client";
import ApiError from "../../../utils/ApiError.js";
import { normalizePhoneNumberToE164 } from "../sms/validators/sms.schema.js";
import type {
  NotificationEvent,
  NotificationLanguage,
  NotificationPriority,
} from "../types/notification-event.types.js";
import type { NotificationPayloadMap } from "../types/notification-payload.types.js";
import { buildNotificationIdempotencyKey } from "../utils/notification-idempotency.js";
import { renderNotification } from "./template-renderer.service.js";

export const NOTIFICATION_TEMPLATE_VERSION = "v1.0.0";
const DEFAULT_MAX_ATTEMPTS = 3;

export interface PersistNotificationIntentInput<
  E extends NotificationEvent = NotificationEvent,
> {
  adminId: string;
  customerId: string;
  eventType: E;
  referenceId: string;
  recipientPhone: string;
  language?: NotificationLanguage;
  payload: NotificationPayloadMap[E];
  maxAttempts?: number;
  expiresAt?: Date | null;
}

export interface PersistNotificationIntentResult {
  notificationId: string;
  outboxId: string | null;
  idempotencyKey: string;
  priority: NotificationPriority;
  templateVersion: string;
  created: boolean;
  deduplicated: boolean;
}

/**
 * Transaction-aware notification intent persistence service.
 * Must be invoked inside an existing Prisma transaction (`tx`).
 * Renders the historical SMS snapshot using Phase 2 templates and atomically
 * creates Notification + NotificationOutbox records with deterministic idempotency.
 */
export class NotificationIntentService {
  async persist<E extends NotificationEvent>(
    tx: Prisma.TransactionClient,
    input: PersistNotificationIntentInput<E>
  ): Promise<PersistNotificationIntentResult> {
    const adminId = input.adminId?.trim();
    const customerId = input.customerId?.trim();
    const referenceId = input.referenceId?.trim();

    if (!adminId || !customerId || !referenceId) {
      throw new ApiError(
        400,
        "adminId, customerId, and referenceId are required to persist notification intent",
        { code: "INVALID_NOTIFICATION_INTENT" }
      );
    }

    const maxAttempts = input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    if (!Number.isInteger(maxAttempts) || maxAttempts <= 0) {
      throw new ApiError(400, "maxAttempts must be a positive integer", {
        code: "INVALID_NOTIFICATION_INTENT",
      });
    }

    // Normalize recipient phone snapshot to E.164 before DB persistence
    const normalizedPhone = normalizePhoneNumberToE164(input.recipientPhone);

    // Validate payload & render deterministic message snapshot (pure, no external calls)
    const rendered = renderNotification({
      event: input.eventType,
      language: input.language,
      payload: input.payload,
    });

    const idempotencyKey = buildNotificationIdempotencyKey({
      adminId,
      eventType: input.eventType,
      referenceId,
      customerId,
    });

    // Serialize concurrent duplicate attempts for the same idempotencyKey within Postgres
    if (typeof (tx as any).$executeRaw === "function") {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${idempotencyKey}))`;
    }

    const existing = await tx.notification.findUnique({
      where: { idempotencyKey },
      select: {
        id: true,
        adminId: true,
        customerId: true,
        eventType: true,
        referenceId: true,
        priority: true,
        templateVersion: true,
        outbox: {
          select: { id: true },
        },
      },
    });

    if (existing) {
      if (
        existing.adminId !== adminId ||
        existing.customerId !== customerId ||
        existing.eventType !== input.eventType ||
        existing.referenceId !== referenceId
      ) {
        throw new ApiError(
          409,
          "Idempotency key conflict with inconsistent notification identity",
          { code: "IDEMPOTENCY_IDENTITY_MISMATCH" }
        );
      }

      return {
        notificationId: existing.id,
        outboxId: existing.outbox?.id ?? null,
        idempotencyKey,
        priority: existing.priority,
        templateVersion: existing.templateVersion,
        created: false,
        deduplicated: true,
      };
    }

    const notification = await tx.notification.create({
      data: {
        adminId,
        customerId,
        eventType: input.eventType,
        referenceId,
        recipientPhone: normalizedPhone,
        messageBody: rendered.message,
        templateVersion: NOTIFICATION_TEMPLATE_VERSION,
        status: NotificationStatus.PENDING,
        priority: rendered.priority,
        idempotencyKey,
        attemptCount: 0,
        maxAttempts,
        expiresAt: input.expiresAt ?? null,
      },
      select: {
        id: true,
        priority: true,
        templateVersion: true,
      },
    });

    const outbox = await tx.notificationOutbox.create({
      data: {
        adminId,
        notificationId: notification.id,
        status: NotificationOutboxStatus.PENDING,
        publishAttemptCount: 0,
      },
      select: {
        id: true,
      },
    });

    return {
      notificationId: notification.id,
      outboxId: outbox.id,
      idempotencyKey,
      priority: notification.priority,
      templateVersion: notification.templateVersion,
      created: true,
      deduplicated: false,
    };
  }
}

export const notificationIntentService = new NotificationIntentService();

