import type {
  PaymentRecordedPayload,
  PaymentReversedPayload,
} from "../../types/notification-payload.types.js";
import {
  formatCompactIstDate,
  formatNotificationCurrency,
  formatNotificationPaymentMode,
  joinNotificationLines,
  sanitizeTemplateLineText,
} from "../../utils/notification-formatters.js";

export function renderPaymentRecordedEn(
  payload: PaymentRecordedPayload
): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `Payment: ${formatNotificationCurrency(payload.paymentAmount, "en")}`,
    `Mode: ${formatNotificationPaymentMode(payload.paymentMode, "en")}`,
    `Remaining: ${formatNotificationCurrency(payload.remainingPayableBalance, "en")}`,
    `Date: ${formatCompactIstDate(payload.paymentDate)}`,
  ]);
}

export function renderPaymentReversedEn(
  payload: PaymentReversedPayload
): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `Payment Reversed: ${formatNotificationCurrency(payload.reversedAmount, "en")}`,
    `Outstanding: ${formatNotificationCurrency(payload.updatedOutstandingBalance, "en")}`,
    `Date: ${formatCompactIstDate(payload.reversalDate)}`,
  ]);
}

