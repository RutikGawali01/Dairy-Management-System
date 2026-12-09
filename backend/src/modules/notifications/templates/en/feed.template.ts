import type { FeedSaleCreatedPayload } from "../../types/notification-payload.types.js";
import {
  formatCompactIstDate,
  formatNotificationCurrency,
  formatNotificationQuantity,
  joinNotificationLines,
  sanitizeTemplateLineText,
} from "../../utils/notification-formatters.js";

export function renderFeedSaleCreatedEn(payload: FeedSaleCreatedPayload): string {
  const balanceLine =
    payload.outstandingFeedBalance !== null &&
    payload.outstandingFeedBalance !== undefined
      ? `Bal: ${formatNotificationCurrency(payload.outstandingFeedBalance, "en")}`
      : null;

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `Feed: ${sanitizeTemplateLineText(payload.feedName)}`,
    `Qty: ${formatNotificationQuantity(payload.quantity)} ${sanitizeTemplateLineText(payload.quantityUnit)}`,
    `Total: ${formatNotificationCurrency(payload.totalAmount, "en")}`,
    balanceLine,
    `Date: ${formatCompactIstDate(payload.transactionDate)}`,
  ]);
}

