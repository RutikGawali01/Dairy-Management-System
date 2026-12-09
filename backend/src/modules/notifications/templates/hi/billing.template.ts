import type { BillSettledPayload } from "../../types/notification-payload.types.js";
import {
  formatCompactIstDate,
  formatNotificationCurrency,
  joinNotificationLines,
  sanitizeTemplateLineText,
} from "../../utils/notification-formatters.js";

export function renderBillSettledHi(payload: BillSettledPayload): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `बिल: ${formatCompactIstDate(payload.periodStartDate)}-${formatCompactIstDate(payload.periodEndDate)}`,
    `दूध: ${formatNotificationCurrency(payload.grossMilkAmount, "hi")}`,
    `आहार कटौती: ${formatNotificationCurrency(payload.feedDeduction, "hi")}`,
    `एडवांस कटौती: ${formatNotificationCurrency(payload.advanceDeduction, "hi")}`,
    `शुद्ध देय: ${formatNotificationCurrency(payload.netPayableAmount, "hi")}`,
  ]);
}

