import type {
  AdvanceIssuedPayload,
  AdvanceRepaidPayload,
} from "../../types/notification-payload.types.js";
import {
  formatCompactIstDate,
  formatNotificationCurrency,
  joinNotificationLines,
  sanitizeTemplateLineText,
} from "../../utils/notification-formatters.js";

export function renderAdvanceIssuedMr(payload: AdvanceIssuedPayload): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `नवीन अॅडव्हान्स: ${formatNotificationCurrency(payload.advanceAmount, "mr")}`,
    `एकूण बाकी: ${formatNotificationCurrency(payload.outstandingBalance, "mr")}`,
    `दिनांक: ${formatCompactIstDate(payload.transactionDate)}`,
  ]);
}

export function renderAdvanceRepaidMr(payload: AdvanceRepaidPayload): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `अॅडव्हान्स परतफेड: ${formatNotificationCurrency(payload.repaidAmount, "mr")}`,
    `उर्वरित बाकी: ${formatNotificationCurrency(payload.remainingBalance, "mr")}`,
    `दिनांक: ${formatCompactIstDate(payload.transactionDate)}`,
  ]);
}

