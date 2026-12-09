import type { FeedSaleCreatedPayload } from "../../types/notification-payload.types.js";
import {
  formatCompactIstDate,
  formatNotificationCurrency,
  formatNotificationQuantity,
  joinNotificationLines,
  sanitizeTemplateLineText,
} from "../../utils/notification-formatters.js";

export function renderFeedSaleCreatedHi(payload: FeedSaleCreatedPayload): string {
  const balanceLine =
    payload.outstandingFeedBalance !== null &&
    payload.outstandingFeedBalance !== undefined
      ? `बकाया: ${formatNotificationCurrency(payload.outstandingFeedBalance, "hi")}`
      : null;

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `पशु आहार: ${sanitizeTemplateLineText(payload.feedName)}`,
    `मात्रा: ${formatNotificationQuantity(payload.quantity)} ${sanitizeTemplateLineText(payload.quantityUnit)}`,
    `कुल: ${formatNotificationCurrency(payload.totalAmount, "hi")}`,
    balanceLine,
    `दिनांक: ${formatCompactIstDate(payload.transactionDate)}`,
  ]);
}

