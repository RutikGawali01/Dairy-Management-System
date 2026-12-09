import { Decimal } from "../../../../utils/decimal.js";
import type {
  DailyMilkSummaryPayload,
  MilkCollectionCorrectedPayload,
  MilkCollectionCreatedPayload,
  MilkCollectionReversedPayload,
} from "../../types/notification-payload.types.js";
import {
  formatCompactIstDate,
  formatNotificationCurrency,
  formatNotificationQuantity,
  formatNotificationShift,
  formatTrimmedDecimal,
  joinNotificationLines,
  sanitizeTemplateLineText,
} from "../../utils/notification-formatters.js";

export function renderMilkCollectionCreatedMr(
  payload: MilkCollectionCreatedPayload
): string {
  const qualityLine =
    payload.snf !== null && payload.snf !== undefined
      ? `फॅट: ${formatTrimmedDecimal(payload.fat)} SNF: ${formatTrimmedDecimal(payload.snf)}`
      : `फॅट: ${formatTrimmedDecimal(payload.fat)}`;

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `${formatCompactIstDate(payload.collectionDate)} ${formatNotificationShift(payload.shift, "mr")}`,
    `दूध: ${formatNotificationQuantity(payload.quantity)}L`,
    qualityLine,
    `दर: ${formatNotificationCurrency(payload.rate, "mr")}/L`,
    `एकूण: ${formatNotificationCurrency(payload.totalAmount, "mr")}`,
  ]);
}

export function renderMilkCollectionCorrectedMr(
  payload: MilkCollectionCorrectedPayload
): string {
  const qualityLine =
    payload.snf !== null && payload.snf !== undefined
      ? `फॅट: ${formatTrimmedDecimal(payload.fat)} SNF: ${formatTrimmedDecimal(payload.snf)}`
      : `फॅट: ${formatTrimmedDecimal(payload.fat)}`;

  const totalLine =
    payload.previousAmount !== null && payload.previousAmount !== undefined
      ? `एकूण: ${formatNotificationCurrency(payload.totalAmount, "mr")} (आधी: ${formatNotificationCurrency(payload.previousAmount, "mr")})`
      : `एकूण: ${formatNotificationCurrency(payload.totalAmount, "mr")}`;

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `दूध दुरुस्ती (${formatCompactIstDate(payload.collectionDate)} ${formatNotificationShift(payload.shift, "mr")})`,
    `दूध: ${formatNotificationQuantity(payload.quantity)}L`,
    qualityLine,
    `दर: ${formatNotificationCurrency(payload.rate, "mr")}/L`,
    totalLine,
  ]);
}

export function renderMilkCollectionReversedMr(
  payload: MilkCollectionReversedPayload
): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `दूध नोंद रद्द (${formatCompactIstDate(payload.collectionDate)} ${formatNotificationShift(payload.shift, "mr")})`,
    `दूध: ${formatNotificationQuantity(payload.quantity)}L`,
    `रद्द रक्कम: ${formatNotificationCurrency(payload.reversedAmount, "mr")}`,
  ]);
}

export function renderDailyMilkSummaryMr(
  payload: DailyMilkSummaryPayload
): string {
  const morningDec = new Decimal(String(payload.morningQuantity));
  const eveningDec = new Decimal(String(payload.eveningQuantity));

  let shiftLine: string;
  if (morningDec.gt(0) && eveningDec.eq(0)) {
    shiftLine = `सकाळ: ${formatNotificationQuantity(payload.morningQuantity)}L`;
  } else if (eveningDec.gt(0) && morningDec.eq(0)) {
    shiftLine = `संध्याकाळ: ${formatNotificationQuantity(payload.eveningQuantity)}L`;
  } else {
    shiftLine = `सकाळ: ${formatNotificationQuantity(payload.morningQuantity)}L | संध्याकाळ: ${formatNotificationQuantity(payload.eveningQuantity)}L`;
  }

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `दैनिक दूध तपशील ${formatCompactIstDate(payload.summaryDate)}`,
    shiftLine,
    `एकूण: ${formatNotificationQuantity(payload.totalQuantity)}L`,
    `रक्कम: ${formatNotificationCurrency(payload.totalAmount, "mr")}`,
  ]);
}

