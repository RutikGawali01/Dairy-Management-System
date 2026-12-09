import { z } from "zod";
import { Decimal } from "../../../utils/decimal.js";
import { getIstStartOfDay } from "../../rateChart/utils/dateUtils.js";
import { SUPPORTED_NOTIFICATION_EVENTS } from "../constants/notification-events.js";
import { SUPPORTED_NOTIFICATION_LANGUAGES } from "../constants/notification-languages.js";
import type { NotificationEvent } from "../types/notification-event.types.js";
import type { NotificationPayloadMap } from "../types/notification-payload.types.js";

const CONTROL_CHARS_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

function sanitizeSingleLineText(value: string): string {
  return value
    .replace(CONTROL_CHARS_REGEX, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const singleLineTextSchema = (fieldName: string, maxLength = 120) =>
  z
    .string({ message: `${fieldName} must be a string` })
    .transform(sanitizeSingleLineText)
    .refine((val) => val.length > 0, {
      message: `${fieldName} cannot be empty`,
    })
    .refine((val) => val.length <= maxLength, {
      message: `${fieldName} exceeds maximum length of ${maxLength}`,
    });

function parseDecimalInput(
  val: unknown,
  fieldName: string,
  options: { allowZero: boolean }
): Decimal | null {
  if (val === null || val === undefined || typeof val === "boolean") {
    return null;
  }
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return null;
  } else if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return null;
    }
  } else if (typeof val === "object" && val !== null && "toString" in val) {
    const str = String(val).trim();
    if (!str || !/^-?\d+(\.\d+)?$/.test(str)) {
      return null;
    }
  } else {
    return null;
  }

  try {
    const dec = new Decimal(typeof val === "string" ? val.trim() : (val as any).toString());
    if (!dec.isFinite()) return null;
    if (options.allowZero ? dec.lt(0) : dec.lte(0)) {
      return null;
    }
    return dec;
  } catch {
    return null;
  }
}

const decimalSchema = (fieldName: string, options: { allowZero: boolean }) =>
  z.unknown().transform((val, ctx) => {
    const parsed = parseDecimalInput(val, fieldName, options);
    if (!parsed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${fieldName} must be a valid finite ${
          options.allowZero ? "non-negative" : "positive"
        } number`,
      });
      return z.NEVER;
    }
    return parsed.toString();
  });

const optionalNullableDecimalSchema = (
  fieldName: string,
  options: { allowZero: boolean }
) =>
  z
    .union([z.null(), z.undefined(), z.unknown()])
    .transform((val, ctx) => {
      if (val === null || val === undefined) return null;
      const parsed = parseDecimalInput(val, fieldName, options);
      if (!parsed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldName} must be a valid finite ${
            options.allowZero ? "non-negative" : "positive"
          } number`,
        });
        return z.NEVER;
      }
      return parsed.toString();
    })
    .optional();

function isValidCalendarDateString(str: string): boolean {
  const trimmed = str.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() + 1 === m &&
      dt.getUTCDate() === d
    );
  }
  const dt = new Date(trimmed);
  return !Number.isNaN(dt.getTime());
}

const dateInputSchema = (fieldName: string) =>
  z.union([z.date(), z.string()]).transform((val, ctx) => {
    if (val instanceof Date) {
      if (Number.isNaN(val.getTime())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${fieldName} must be a valid Date`,
        });
        return z.NEVER;
      }
      return val;
    }
    if (typeof val === "string" && val.trim().length > 0 && isValidCalendarDateString(val)) {
      return val.trim();
    }
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `${fieldName} must be a valid ISO date or YYYY-MM-DD string`,
    });
    return z.NEVER;
  });

const shiftSchema = z.enum(["MORNING", "EVENING"]);
const paymentModeSchema = z.enum([
  "CASH",
  "ONLINE",
  "UPI",
  "BANK_TRANSFER",
  "CREDIT",
]);
const collectionTypeSchema = z
  .enum(["FIXED_RATE", "FAT_BASED", "FAT_SNF_BASED"])
  .optional();

export const notificationEventSchema = z.enum(SUPPORTED_NOTIFICATION_EVENTS);
export const notificationLanguageSchema = z.enum(SUPPORTED_NOTIFICATION_LANGUAGES);

export const milkCollectionCreatedPayloadSchema = z
  .object({
    dairyName: singleLineTextSchema("dairyName", 80),
    collectionDate: dateInputSchema("collectionDate"),
    shift: shiftSchema,
    quantity: decimalSchema("quantity", { allowZero: false }),
    fat: decimalSchema("fat", { allowZero: true }),
    snf: optionalNullableDecimalSchema("snf", { allowZero: true }),
    rate: decimalSchema("rate", { allowZero: true }),
    totalAmount: decimalSchema("totalAmount", { allowZero: true }),
    collectionType: collectionTypeSchema,
  })
  .superRefine((data, ctx) => {
    if (data.collectionType === "FAT_SNF_BASED" && (data.snf === null || data.snf === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["snf"],
        message: "snf is required for FAT_SNF_BASED milk collection",
      });
    }
  });

export const milkCollectionCorrectedPayloadSchema = z
  .object({
    dairyName: singleLineTextSchema("dairyName", 80),
    collectionDate: dateInputSchema("collectionDate"),
    shift: shiftSchema,
    quantity: decimalSchema("quantity", { allowZero: false }),
    fat: decimalSchema("fat", { allowZero: true }),
    snf: optionalNullableDecimalSchema("snf", { allowZero: true }),
    rate: decimalSchema("rate", { allowZero: true }),
    totalAmount: decimalSchema("totalAmount", { allowZero: true }),
    previousAmount: optionalNullableDecimalSchema("previousAmount", { allowZero: true }),
    collectionType: collectionTypeSchema,
  })
  .superRefine((data, ctx) => {
    if (data.collectionType === "FAT_SNF_BASED" && (data.snf === null || data.snf === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["snf"],
        message: "snf is required for FAT_SNF_BASED corrected milk collection",
      });
    }
  });

export const milkCollectionReversedPayloadSchema = z.object({
  dairyName: singleLineTextSchema("dairyName", 80),
  collectionDate: dateInputSchema("collectionDate"),
  shift: shiftSchema,
  quantity: decimalSchema("quantity", { allowZero: false }),
  reversedAmount: decimalSchema("reversedAmount", { allowZero: true }),
});

export const feedSaleCreatedPayloadSchema = z.object({
  dairyName: singleLineTextSchema("dairyName", 80),
  feedName: singleLineTextSchema("feedName", 80),
  quantity: decimalSchema("quantity", { allowZero: false }),
  quantityUnit: singleLineTextSchema("quantityUnit", 24),
  totalAmount: decimalSchema("totalAmount", { allowZero: true }),
  transactionDate: dateInputSchema("transactionDate"),
  outstandingFeedBalance: optionalNullableDecimalSchema("outstandingFeedBalance", {
    allowZero: true,
  }),
});

export const advanceIssuedPayloadSchema = z.object({
  dairyName: singleLineTextSchema("dairyName", 80),
  advanceAmount: decimalSchema("advanceAmount", { allowZero: false }),
  outstandingBalance: decimalSchema("outstandingBalance", { allowZero: true }),
  transactionDate: dateInputSchema("transactionDate"),
});

export const advanceRepaidPayloadSchema = z.object({
  dairyName: singleLineTextSchema("dairyName", 80),
  repaidAmount: decimalSchema("repaidAmount", { allowZero: false }),
  remainingBalance: decimalSchema("remainingBalance", { allowZero: true }),
  transactionDate: dateInputSchema("transactionDate"),
});

export const billSettledPayloadSchema = z
  .object({
    dairyName: singleLineTextSchema("dairyName", 80),
    periodStartDate: dateInputSchema("periodStartDate"),
    periodEndDate: dateInputSchema("periodEndDate"),
    grossMilkAmount: decimalSchema("grossMilkAmount", { allowZero: true }),
    feedDeduction: decimalSchema("feedDeduction", { allowZero: true }),
    advanceDeduction: decimalSchema("advanceDeduction", { allowZero: true }),
    netPayableAmount: decimalSchema("netPayableAmount", { allowZero: true }),
  })
  .superRefine((data, ctx) => {
    const startMs = getIstStartOfDay(data.periodStartDate).getTime();
    const endMs = getIstStartOfDay(data.periodEndDate).getTime();
    if (startMs > endMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["periodEndDate"],
        message: "periodEndDate must be on or after periodStartDate",
      });
    }
  });

export const paymentRecordedPayloadSchema = z.object({
  dairyName: singleLineTextSchema("dairyName", 80),
  paymentAmount: decimalSchema("paymentAmount", { allowZero: false }),
  paymentMode: paymentModeSchema,
  remainingPayableBalance: decimalSchema("remainingPayableBalance", { allowZero: true }),
  paymentDate: dateInputSchema("paymentDate"),
});

export const paymentReversedPayloadSchema = z.object({
  dairyName: singleLineTextSchema("dairyName", 80),
  reversedAmount: decimalSchema("reversedAmount", { allowZero: false }),
  updatedOutstandingBalance: decimalSchema("updatedOutstandingBalance", {
    allowZero: true,
  }),
  reversalDate: dateInputSchema("reversalDate"),
});

export const dailyMilkSummaryPayloadSchema = z.object({
  dairyName: singleLineTextSchema("dairyName", 80),
  summaryDate: dateInputSchema("summaryDate"),
  morningQuantity: decimalSchema("morningQuantity", { allowZero: true }),
  eveningQuantity: decimalSchema("eveningQuantity", { allowZero: true }),
  totalQuantity: decimalSchema("totalQuantity", { allowZero: true }),
  totalAmount: decimalSchema("totalAmount", { allowZero: true }),
});

export const NOTIFICATION_PAYLOAD_SCHEMAS: {
  [E in NotificationEvent]: z.ZodType<NotificationPayloadMap[E]>;
} = {
  MILK_COLLECTION_CREATED: milkCollectionCreatedPayloadSchema,
  MILK_COLLECTION_CORRECTED: milkCollectionCorrectedPayloadSchema,
  MILK_COLLECTION_REVERSED: milkCollectionReversedPayloadSchema,
  FEED_SALE_CREATED: feedSaleCreatedPayloadSchema,
  ADVANCE_ISSUED: advanceIssuedPayloadSchema,
  ADVANCE_REPAID: advanceRepaidPayloadSchema,
  BILL_SETTLED: billSettledPayloadSchema,
  PAYMENT_RECORDED: paymentRecordedPayloadSchema,
  PAYMENT_REVERSED: paymentReversedPayloadSchema,
  DAILY_MILK_SUMMARY: dailyMilkSummaryPayloadSchema,
};

