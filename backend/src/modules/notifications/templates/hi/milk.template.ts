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

export function renderMilkCollectionCreatedHi(
  payload: MilkCollectionCreatedPayload
): string {
  const qualityLine =
    payload.snf !== null && payload.snf !== undefined
      ? `फैट: ${formatTrimmedDecimal(payload.fat)} SNF: ${formatTrimmedDecimal(payload.snf)}`
      : `फैट: ${formatTrimmedDecimal(payload.fat)}`;

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `${formatCompactIstDate(payload.collectionDate)} ${formatNotificationShift(payload.shift, "hi")}`,
    `दूध: ${formatNotificationQuantity(payload.quantity)}L`,
    qualityLine,
    `दर: ${formatNotificationCurrency(payload.rate, "hi")}/L`,
    `कुल: ${formatNotificationCurrency(payload.totalAmount, "hi")}`,
  ]);
}

export function renderMilkCollectionCorrectedHi(
  payload: MilkCollectionCorrectedPayload
): string {
  const qualityLine =
    payload.snf !== null && payload.snf !== undefined
      ? `फैट: ${formatTrimmedDecimal(payload.fat)} SNF: ${formatTrimmedDecimal(payload.snf)}`
      : `फैट: ${formatTrimmedDecimal(payload.fat)}`;

  const totalLine =
    payload.previousAmount !== null && payload.previousAmount !== undefined
      ? `कुल: ${formatNotificationCurrency(payload.totalAmount, "hi")} (पहले: ${formatNotificationCurrency(payload.previousAmount, "hi")})`
      : `कुल: ${formatNotificationCurrency(payload.totalAmount, "hi")}`;

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `दूध सुधार (${formatCompactIstDate(payload.collectionDate)} ${formatNotificationShift(payload.shift, "hi")})`,
    `दूध: ${formatNotificationQuantity(payload.quantity)}L`,
    qualityLine,
    `दर: ${formatNotificationCurrency(payload.rate, "hi")}/L`,
    totalLine,
  ]);
}

export function renderMilkCollectionReversedHi(
  payload: MilkCollectionReversedPayload
): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `दूध प्रविष्टि रद्द (${formatCompactIstDate(payload.collectionDate)} ${formatNotificationShift(payload.shift, "hi")})`,
    `दूध: ${formatNotificationQuantity(payload.quantity)}L`,
    `रद्द राशि: ${formatNotificationCurrency(payload.reversedAmount, "hi")}`,
  ]);
}

export function renderDailyMilkSummaryHi(
  payload: DailyMilkSummaryPayload
): string {
  const morningDec = new Decimal(String(payload.morningQuantity));
  const eveningDec = new Decimal(String(payload.eveningQuantity));

  let shiftLine: string;
  if (morningDec.gt(0) && eveningDec.eq(0)) {
    shiftLine = `सुबह: ${formatNotificationQuantity(payload.morningQuantity)}L`;
  } else if (eveningDec.gt(0) && morningDec.eq(0)) {
    shiftLine = `शाम: ${formatNotificationQuantity(payload.eveningQuantity)}L`;
  } else {
    shiftLine = `सुबह: ${formatNotificationQuantity(payload.morningQuantity)}L | शाम: ${formatNotificationQuantity(payload.eveningQuantity)}L`;
  }

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `दैनिक दूध विवरण ${formatCompactIstDate(payload.summaryDate)}`,
    shiftLine,
    `कुल: ${formatNotificationQuantity(payload.totalQuantity)}L`,
    `राशि: ${formatNotificationCurrency(payload.totalAmount, "hi")}`,
  ]);
}

