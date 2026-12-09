import type { FeedSaleCreatedPayload } from "../../types/notification-payload.types.js";
import {
  formatCompactIstDate,
  formatNotificationCurrency,
  formatNotificationQuantity,
  joinNotificationLines,
  sanitizeTemplateLineText,
} from "../../utils/notification-formatters.js";

export function renderFeedSaleCreatedMr(payload: FeedSaleCreatedPayload): string {
  const balanceLine =
    payload.outstandingFeedBalance !== null &&
    payload.outstandingFeedBalance !== undefined
      ? `बाकी: ${formatNotificationCurrency(payload.outstandingFeedBalance, "mr")}`
      : null;

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `पशुखाद्य: ${sanitizeTemplateLineText(payload.feedName)}`,
    `प्रमाण: ${formatNotificationQuantity(payload.quantity)} ${sanitizeTemplateLineText(payload.quantityUnit)}`,
    `एकूण: ${formatNotificationCurrency(payload.totalAmount, "mr")}`,
    balanceLine,
    `दिनांक: ${formatCompactIstDate(payload.transactionDate)}`,
  ]);
}

