import ApiError from "../../../utils/ApiError.js";
import { NOTIFICATION_EVENTS } from "../constants/notification-events.js";
import {
  NOTIFICATION_EVENT_PRIORITIES,
  type NotificationPriority,
} from "../constants/notification-priorities.js";
import type {
  NotificationEvent,
  NotificationLanguage,
} from "../types/notification-event.types.js";
import type {
  NotificationTemplateFn,
  NotificationTemplateRegistry,
} from "../types/notification-template.types.js";
import {
  renderAdvanceIssuedEn,
  renderAdvanceRepaidEn,
} from "./en/advance.template.js";
import { renderBillSettledEn } from "./en/billing.template.js";
import { renderFeedSaleCreatedEn } from "./en/feed.template.js";
import {
  renderDailyMilkSummaryEn,
  renderMilkCollectionCorrectedEn,
  renderMilkCollectionCreatedEn,
  renderMilkCollectionReversedEn,
} from "./en/milk.template.js";
import {
  renderPaymentRecordedEn,
  renderPaymentReversedEn,
} from "./en/payment.template.js";
import {
  renderAdvanceIssuedHi,
  renderAdvanceRepaidHi,
} from "./hi/advance.template.js";
import { renderBillSettledHi } from "./hi/billing.template.js";
import { renderFeedSaleCreatedHi } from "./hi/feed.template.js";
import {
  renderDailyMilkSummaryHi,
  renderMilkCollectionCorrectedHi,
  renderMilkCollectionCreatedHi,
  renderMilkCollectionReversedHi,
} from "./hi/milk.template.js";
import {
  renderPaymentRecordedHi,
  renderPaymentReversedHi,
} from "./hi/payment.template.js";
import {
  renderAdvanceIssuedMr,
  renderAdvanceRepaidMr,
} from "./mr/advance.template.js";
import { renderBillSettledMr } from "./mr/billing.template.js";
import { renderFeedSaleCreatedMr } from "./mr/feed.template.js";
import {
  renderDailyMilkSummaryMr,
  renderMilkCollectionCorrectedMr,
  renderMilkCollectionCreatedMr,
  renderMilkCollectionReversedMr,
} from "./mr/milk.template.js";
import {
  renderPaymentRecordedMr,
  renderPaymentReversedMr,
} from "./mr/payment.template.js";

export const NOTIFICATION_TEMPLATE_REGISTRY: NotificationTemplateRegistry = {
  [NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED]: {
    en: renderMilkCollectionCreatedEn,
    mr: renderMilkCollectionCreatedMr,
    hi: renderMilkCollectionCreatedHi,
  },
  [NOTIFICATION_EVENTS.MILK_COLLECTION_CORRECTED]: {
    en: renderMilkCollectionCorrectedEn,
    mr: renderMilkCollectionCorrectedMr,
    hi: renderMilkCollectionCorrectedHi,
  },
  [NOTIFICATION_EVENTS.MILK_COLLECTION_REVERSED]: {
    en: renderMilkCollectionReversedEn,
    mr: renderMilkCollectionReversedMr,
    hi: renderMilkCollectionReversedHi,
  },
  [NOTIFICATION_EVENTS.FEED_SALE_CREATED]: {
    en: renderFeedSaleCreatedEn,
    mr: renderFeedSaleCreatedMr,
    hi: renderFeedSaleCreatedHi,
  },
  [NOTIFICATION_EVENTS.ADVANCE_ISSUED]: {
    en: renderAdvanceIssuedEn,
    mr: renderAdvanceIssuedMr,
    hi: renderAdvanceIssuedHi,
  },
  [NOTIFICATION_EVENTS.ADVANCE_REPAID]: {
    en: renderAdvanceRepaidEn,
    mr: renderAdvanceRepaidMr,
    hi: renderAdvanceRepaidHi,
  },
  [NOTIFICATION_EVENTS.BILL_SETTLED]: {
    en: renderBillSettledEn,
    mr: renderBillSettledMr,
    hi: renderBillSettledHi,
  },
  [NOTIFICATION_EVENTS.PAYMENT_RECORDED]: {
    en: renderPaymentRecordedEn,
    mr: renderPaymentRecordedMr,
    hi: renderPaymentRecordedHi,
  },
  [NOTIFICATION_EVENTS.PAYMENT_REVERSED]: {
    en: renderPaymentReversedEn,
    mr: renderPaymentReversedMr,
    hi: renderPaymentReversedHi,
  },
  [NOTIFICATION_EVENTS.DAILY_MILK_SUMMARY]: {
    en: renderDailyMilkSummaryEn,
    mr: renderDailyMilkSummaryMr,
    hi: renderDailyMilkSummaryHi,
  },
};

export function resolveNotificationPriority(
  event: NotificationEvent
): NotificationPriority {
  const priority = NOTIFICATION_EVENT_PRIORITIES[event];
  if (!priority) {
    throw new ApiError(400, `Unsupported notification event: ${String(event)}`, {
      code: "UNSUPPORTED_NOTIFICATION_EVENT",
    });
  }
  return priority;
}

export function resolveNotificationTemplate<E extends NotificationEvent>(
  event: E,
  language: NotificationLanguage
): NotificationTemplateFn<E> {
  const eventTemplates = NOTIFICATION_TEMPLATE_REGISTRY[event];
  if (!eventTemplates) {
    throw new ApiError(400, `Unsupported notification event: ${String(event)}`, {
      code: "UNSUPPORTED_NOTIFICATION_EVENT",
    });
  }

  const templateFn = eventTemplates[language];
  if (!templateFn) {
    throw new ApiError(
      500,
      `Missing notification template for event=${String(event)}, language=${String(language)}`,
      { code: "MISSING_NOTIFICATION_TEMPLATE" }
    );
  }

  return templateFn;
}

