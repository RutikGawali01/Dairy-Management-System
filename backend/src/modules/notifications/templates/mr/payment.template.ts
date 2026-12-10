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

export function renderPaymentRecordedMr(
  payload: PaymentRecordedPayload
): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `पेमेंट: ${formatNotificationCurrency(payload.paymentAmount, "mr")}`,
    `प्रकार: ${formatNotificationPaymentMode(payload.paymentMode, "mr")}`,
    `बाकी: ${formatNotificationCurrency(payload.remainingPayableBalance, "mr")}`,
    `दिनांक: ${formatCompactIstDate(payload.paymentDate)}`,
  ]);
}

export function renderPaymentReversedMr(
  payload: PaymentReversedPayload
): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `पेमेंट रद्द: ${formatNotificationCurrency(payload.reversedAmount, "mr")}`,
    `सुधारित बाकी: ${formatNotificationCurrency(payload.updatedOutstandingBalance, "mr")}`,
    `दिनांक: ${formatCompactIstDate(payload.reversalDate)}`,
  ]);
}

