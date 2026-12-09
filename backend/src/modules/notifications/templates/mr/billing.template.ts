import type { BillSettledPayload } from "../../types/notification-payload.types.js";
import {
  formatCompactIstDate,
  formatNotificationCurrency,
  joinNotificationLines,
  sanitizeTemplateLineText,
} from "../../utils/notification-formatters.js";

export function renderBillSettledMr(payload: BillSettledPayload): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `बिल: ${formatCompactIstDate(payload.periodStartDate)}-${formatCompactIstDate(payload.periodEndDate)}`,
    `दूध: ${formatNotificationCurrency(payload.grossMilkAmount, "mr")}`,
    `खाद्य वजावट: ${formatNotificationCurrency(payload.feedDeduction, "mr")}`,
    `अॅडव्हान्स वजावट: ${formatNotificationCurrency(payload.advanceDeduction, "mr")}`,
    `निव्वळ देय: ${formatNotificationCurrency(payload.netPayableAmount, "mr")}`,
  ]);
}

