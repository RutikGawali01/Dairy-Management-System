import type { NotificationSettings, Prisma } from "@prisma/client";
import logger from "../../../config/logger.js";
import { normalizePhoneNumberToE164 } from "../sms/validators/sms.schema.js";
import type {
  NotificationEvent,
  NotificationLanguage,
} from "../types/notification-event.types.js";
import type { NotificationPayloadMap } from "../types/notification-payload.types.js";
import {
  notificationIntentService,
  type PersistNotificationIntentResult,
} from "./notification-intent.service.js";

type EventSettingKey = {
  [K in keyof NotificationSettings]: NotificationSettings[K] extends boolean
    ? K
    : never;
}[keyof NotificationSettings];

const EVENT_SETTING_MAP: Record<NotificationEvent, EventSettingKey> = {
  MILK_COLLECTION_CREATED: "milkCollectionEnabled",
  MILK_COLLECTION_CORRECTED: "milkCorrectionEnabled",
  MILK_COLLECTION_REVERSED: "milkReversalEnabled",
  FEED_SALE_CREATED: "feedSaleEnabled",
  ADVANCE_ISSUED: "advanceIssuedEnabled",
  ADVANCE_REPAID: "advanceRepaidEnabled",
  BILL_SETTLED: "billSettledEnabled",
  PAYMENT_RECORDED: "paymentRecordedEnabled",
  PAYMENT_REVERSED: "paymentReversedEnabled",
  DAILY_MILK_SUMMARY: "dailyMilkSummaryEnabled",
};

export type NotificationSkipReason =
  | "SMS_DISABLED"
  | "EVENT_DISABLED"
  | "NO_CONSENT"
  | "INVALID_PHONE"
  | "ADMIN_NOT_FOUND";

export type TriggerEligibleNotificationResult =
  | {
      persisted: true;
      intent: PersistNotificationIntentResult;
    }
  | {
      persisted: false;
      reason: NotificationSkipReason;
    };

export interface TriggerEligibleNotificationInput<
  E extends NotificationEvent = NotificationEvent,
> {
  adminId: string;
  customerId: string;
  eventType: E;
  referenceId: string;
  recipientPhone: string | null | undefined;
  dairyName?: string;
  expiresAt?: Date | null;
  buildPayload: (dairyName: string) => NotificationPayloadMap[E];
}

/**
 * Evaluates dairy & customer notification eligibility inside an active Prisma
 * transaction and, when eligible, atomically persists Notification + Outbox intent.
 *
 * Ineligible notifications (SMS disabled, event disabled, missing consent, invalid phone)
 * are cleanly skipped so they never block valid business operations.
 * Unexpected persistence failures propagate to roll back the business transaction atomically.
 */
export class BusinessNotificationTriggerService {
  async persistIfEligible<E extends NotificationEvent>(
    tx: Prisma.TransactionClient,
    input: TriggerEligibleNotificationInput<E>
  ): Promise<TriggerEligibleNotificationResult> {
    const settings = await tx.notificationSettings.findUnique({
      where: { adminId: input.adminId },
    });

    if (!settings || !settings.smsEnabled) {
      return { persisted: false, reason: "SMS_DISABLED" };
    }

    const eventFlag = EVENT_SETTING_MAP[input.eventType];
    if (!settings[eventFlag]) {
      return { persisted: false, reason: "EVENT_DISABLED" };
    }

    const preference = await tx.customerNotificationPreference.findUnique({
      where: {
        adminId_customerId: {
          adminId: input.adminId,
          customerId: input.customerId,
        },
      },
      select: {
        smsConsent: true,
        preferredLanguage: true,
      },
    });

    if (!preference || !preference.smsConsent) {
      return { persisted: false, reason: "NO_CONSENT" };
    }

    let normalizedPhone: string;
    try {
      normalizedPhone = normalizePhoneNumberToE164(input.recipientPhone ?? "");
    } catch {
      logger.warn("notification_skipped_invalid_recipient_phone", {
        adminId: input.adminId,
        customerId: input.customerId,
        eventType: input.eventType,
        referenceId: input.referenceId,
      });
      return { persisted: false, reason: "INVALID_PHONE" };
    }

    let dairyName = input.dairyName?.trim();
    if (!dairyName) {
      const admin = await tx.admin.findUnique({
        where: { id: input.adminId },
        select: { dairyName: true },
      });
      dairyName = admin?.dairyName?.trim();
    }

    if (!dairyName) {
      return { persisted: false, reason: "ADMIN_NOT_FOUND" };
    }

    const language: NotificationLanguage =
      preference.preferredLanguage ?? settings.defaultLanguage ?? "en";

    const payload = input.buildPayload(dairyName);

    const intent = await notificationIntentService.persist(tx, {
      adminId: input.adminId,
      customerId: input.customerId,
      eventType: input.eventType,
      referenceId: input.referenceId,
      recipientPhone: normalizedPhone,
      language,
      payload,
      maxAttempts: settings.maxAttempts,
      expiresAt: input.expiresAt ?? null,
    });

    return {
      persisted: true,
      intent,
    };
  }
}

export const businessNotificationTriggerService =
  new BusinessNotificationTriggerService();

