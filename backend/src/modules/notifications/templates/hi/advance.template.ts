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

export function renderAdvanceIssuedHi(payload: AdvanceIssuedPayload): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `नया एडवांस: ${formatNotificationCurrency(payload.advanceAmount, "hi")}`,
    `कुल बकाया: ${formatNotificationCurrency(payload.outstandingBalance, "hi")}`,
    `दिनांक: ${formatCompactIstDate(payload.transactionDate)}`,
  ]);
}

export function renderAdvanceRepaidHi(payload: AdvanceRepaidPayload): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `एडवांस वापसी: ${formatNotificationCurrency(payload.repaidAmount, "hi")}`,
    `शेष बकाया: ${formatNotificationCurrency(payload.remainingBalance, "hi")}`,
    `दिनांक: ${formatCompactIstDate(payload.transactionDate)}`,
  ]);
}

