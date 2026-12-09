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

export function renderMilkCollectionCreatedEn(
  payload: MilkCollectionCreatedPayload
): string {
  const qualityLine =
    payload.snf !== null && payload.snf !== undefined
      ? `FAT: ${formatTrimmedDecimal(payload.fat)} SNF: ${formatTrimmedDecimal(payload.snf)}`
      : `FAT: ${formatTrimmedDecimal(payload.fat)}`;

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `${formatCompactIstDate(payload.collectionDate)} ${formatNotificationShift(payload.shift, "en")}`,
    `Milk: ${formatNotificationQuantity(payload.quantity)}L`,
    qualityLine,
    `Rate: ${formatNotificationCurrency(payload.rate, "en")}/L`,
    `Total: ${formatNotificationCurrency(payload.totalAmount, "en")}`,
  ]);
}

export function renderMilkCollectionCorrectedEn(
  payload: MilkCollectionCorrectedPayload
): string {
  const qualityLine =
    payload.snf !== null && payload.snf !== undefined
      ? `FAT: ${formatTrimmedDecimal(payload.fat)} SNF: ${formatTrimmedDecimal(payload.snf)}`
      : `FAT: ${formatTrimmedDecimal(payload.fat)}`;

  const totalLine =
    payload.previousAmount !== null && payload.previousAmount !== undefined
      ? `Total: ${formatNotificationCurrency(payload.totalAmount, "en")} (Prev: ${formatNotificationCurrency(payload.previousAmount, "en")})`
      : `Total: ${formatNotificationCurrency(payload.totalAmount, "en")}`;

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `Milk Corrected (${formatCompactIstDate(payload.collectionDate)} ${formatNotificationShift(payload.shift, "en")})`,
    `Milk: ${formatNotificationQuantity(payload.quantity)}L`,
    qualityLine,
    `Rate: ${formatNotificationCurrency(payload.rate, "en")}/L`,
    totalLine,
  ]);
}

export function renderMilkCollectionReversedEn(
  payload: MilkCollectionReversedPayload
): string {
  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `Milk Reversed (${formatCompactIstDate(payload.collectionDate)} ${formatNotificationShift(payload.shift, "en")})`,
    `Milk: ${formatNotificationQuantity(payload.quantity)}L`,
    `Reversed: ${formatNotificationCurrency(payload.reversedAmount, "en")}`,
  ]);
}

export function renderDailyMilkSummaryEn(
  payload: DailyMilkSummaryPayload
): string {
  const morningDec = new Decimal(String(payload.morningQuantity));
  const eveningDec = new Decimal(String(payload.eveningQuantity));

  let shiftLine: string;
  if (morningDec.gt(0) && eveningDec.eq(0)) {
    shiftLine = `AM: ${formatNotificationQuantity(payload.morningQuantity)}L`;
  } else if (eveningDec.gt(0) && morningDec.eq(0)) {
    shiftLine = `PM: ${formatNotificationQuantity(payload.eveningQuantity)}L`;
  } else {
    shiftLine = `AM: ${formatNotificationQuantity(payload.morningQuantity)}L | PM: ${formatNotificationQuantity(payload.eveningQuantity)}L`;
  }

  return joinNotificationLines([
    sanitizeTemplateLineText(payload.dairyName),
    `Milk Summary ${formatCompactIstDate(payload.summaryDate)}`,
    shiftLine,
    `Total: ${formatNotificationQuantity(payload.totalQuantity)}L`,
    `Amount: ${formatNotificationCurrency(payload.totalAmount, "en")}`,
  ]);
}

