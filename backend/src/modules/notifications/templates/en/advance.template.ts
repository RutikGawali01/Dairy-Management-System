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

export function renderAdvanceIssuedEn(payload: AdvanceIssuedPayload): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `Advance Issued: ${formatNotificationCurrency(payload.advanceAmount, "en")}`,
    `Total Due: ${formatNotificationCurrency(payload.outstandingBalance, "en")}`,
    `Date: ${formatCompactIstDate(payload.transactionDate)}`,
  ]);
}

export function renderAdvanceRepaidEn(payload: AdvanceRepaidPayload): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `Advance Repaid: ${formatNotificationCurrency(payload.repaidAmount, "en")}`,
    `Remaining Due: ${formatNotificationCurrency(payload.remainingBalance, "en")}`,
    `Date: ${formatCompactIstDate(payload.transactionDate)}`,
  ]);
}

