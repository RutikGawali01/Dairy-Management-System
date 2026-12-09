import type { BillSettledPayload } from "../../types/notification-payload.types.js";
import {
  formatCompactIstDate,
  formatNotificationCurrency,
  joinNotificationLines,
  sanitizeTemplateLineText,
} from "../../utils/notification-formatters.js";

export function renderBillSettledEn(payload: BillSettledPayload): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `Bill: ${formatCompactIstDate(payload.periodStartDate)}-${formatCompactIstDate(payload.periodEndDate)}`,
    `Milk: ${formatNotificationCurrency(payload.grossMilkAmount, "en")}`,
    `Feed Ded: ${formatNotificationCurrency(payload.feedDeduction, "en")}`,
    `Adv Ded: ${formatNotificationCurrency(payload.advanceDeduction, "en")}`,
    `Net Payable: ${formatNotificationCurrency(payload.netPayableAmount, "en")}`,
  ]);
}

