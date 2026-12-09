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

export function renderPaymentRecordedHi(
  payload: PaymentRecordedPayload
): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `भुगतान: ${formatNotificationCurrency(payload.paymentAmount, "hi")}`,
    `माध्यम: ${formatNotificationPaymentMode(payload.paymentMode, "hi")}`,
    `शेष: ${formatNotificationCurrency(payload.remainingPayableBalance, "hi")}`,
    `दिनांक: ${formatCompactIstDate(payload.paymentDate)}`,
  ]);
}

export function renderPaymentReversedHi(
  payload: PaymentReversedPayload
): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `भुगतान रद्द: ${formatNotificationCurrency(payload.reversedAmount, "hi")}`,
    `नया बकाया: ${formatNotificationCurrency(payload.updatedOutstandingBalance, "hi")}`,
    `दिनांक: ${formatCompactIstDate(payload.reversalDate)}`,
  ]);
}

