import { Decimal } from "../../../utils/decimal.js";
import { getIstDateParts } from "../../rateChart/utils/dateUtils.js";
import type {
  MilkShift,
  NotificationLanguage,
  NotificationPaymentMode,
} from "../types/notification-event.types.js";
import type { DateInput, NumericInput } from "../types/notification-payload.types.js";

function toDecimal(value: NumericInput): Decimal {
  return value instanceof Decimal ? value : new Decimal(String(value).trim());
}

/**
 * Trims unnecessary trailing decimal zeros without float rounding.
 * Example: 12.500 -> "12.5", 10.000 -> "10", 0.750 -> "0.75"
 */
export function formatTrimmedDecimal(value: NumericInput): string {
  const dec = toDecimal(value);
  if (dec.isInteger()) {
    return dec.toFixed(0);
  }
  const fixed = dec.toString();
  if (!fixed.includes(".")) return fixed;
  return fixed.replace(/\.?0+$/, "");
}

/**
 * Formats currency using Rs. for English (preserving GSM-7) and रु. for Marathi/Hindi.
 * Preserves meaningful decimal precision:
 * 450.00 -> Rs.450, 450.50 -> Rs.450.50, 36.125 -> Rs.36.125
 */
export function formatNotificationCurrency(
  value: NumericInput,
  language: NotificationLanguage
): string {
  const dec = toDecimal(value);
  const prefix = language === "en" ? "Rs." : "रु.";

  if (dec.isInteger()) {
    return `${prefix}${dec.toFixed(0)}`;
  }

  const dp = dec.decimalPlaces();
  if (dp <= 2) {
    return `${prefix}${dec.toFixed(2)}`;
  }

  return `${prefix}${formatTrimmedDecimal(dec)}`;
}

/**
 * Formats milk or feed quantities (e.g. 12.500 -> "12.5").
 */
export function formatNotificationQuantity(value: NumericInput): string {
  return formatTrimmedDecimal(value);
}

/**
 * Formats date in compact DD/MM/YY using Asia/Kolkata (IST) calendar semantics.
 */
export function formatCompactIstDate(date: DateInput): string {
  const { year, month, day } = getIstDateParts(date);
  const dd = String(day).padStart(2, "0");
  const mm = String(month).padStart(2, "0");
  const yy = String(year).slice(-2).padStart(2, "0");
  return `${dd}/${mm}/${yy}`;
}

export function formatNotificationShift(
  shift: MilkShift,
  language: NotificationLanguage
): string {
  if (shift === "MORNING") {
    switch (language) {
      case "en":
        return "AM";
      case "mr":
        return "सकाळ";
      case "hi":
        return "सुबह";
    }
  }

  switch (language) {
    case "en":
      return "PM";
    case "mr":
      return "संध्याकाळ";
    case "hi":
      return "शाम";
  }
}

export function formatNotificationPaymentMode(
  mode: NotificationPaymentMode,
  language: NotificationLanguage
): string {
  switch (mode) {
    case "UPI":
      return "UPI";
    case "CASH":
      if (language === "mr") return "रोख";
      if (language === "hi") return "नकद";
      return "Cash";
    case "ONLINE":
      if (language === "mr" || language === "hi") return "ऑनलाइन";
      return "Online";
    case "BANK_TRANSFER":
      if (language === "mr") return "बँक ट्रान्सफर";
      if (language === "hi") return "बैंक ट्रांसफर";
      return "Bank Transfer";
    case "CREDIT":
      if (language === "mr" || language === "hi") return "उधार";
      return "Credit";
  }
}

export function sanitizeTemplateLineText(text: string): string {
  return text
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function joinNotificationLines(
  lines: Array<string | null | undefined | false>
): string {
  return lines
    .filter((line): line is string => typeof line === "string" && line.trim().length > 0)
    .map((line) => line.trim())
    .join("\n");
}

