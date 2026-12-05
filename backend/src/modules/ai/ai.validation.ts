import { z } from "zod";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const dateStringSchema = z
  .string()
  .regex(isoDateRegex, "Date must be in YYYY-MM-DD format")
  .refine((val) => !Number.isNaN(Date.parse(val)), "Invalid calendar date");

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const dateRangeQuerySchema = paginationQuerySchema
  .extend({
    startDate: dateStringSchema.optional(),
    endDate: dateStringSchema.optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return new Date(data.startDate) <= new Date(data.endDate);
      }
      return true;
    },
    { message: "startDate must be on or before endDate", path: ["startDate"] }
  );

export const farmerSearchQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
});

export const farmerLedgerParamsSchema = z.object({
  id: z.string().trim().min(1, "Farmer id or code is required").max(64),
});

export const farmerLedgerQuerySchema = z
  .object({
    startDate: dateStringSchema.optional(),
    endDate: dateStringSchema.optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return new Date(data.startDate) <= new Date(data.endDate);
      }
      return true;
    },
    { message: "startDate must be on or before endDate", path: ["startDate"] }
  );

const optionalBooleanParam = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((val) => (typeof val === "boolean" ? val : val === "true"))
  .optional();

export const farmerOutstandingSummaryQuerySchema = paginationQuerySchema
  .extend({
    farmerId: z.string().trim().min(1).max(64).optional(),
    farmerCode: z.coerce.number().int().min(1).max(999999999).optional(),
    startDate: dateStringSchema.optional(),
    endDate: dateStringSchema.optional(),
    hasMilkCollection: optionalBooleanParam,
    hasOutstandingFeed: optionalBooleanParam,
    hasOutstandingAdvance: optionalBooleanParam,
    hasPendingPayment: optionalBooleanParam,
    purchasedFeedOnCreditInPeriod: optionalBooleanParam,
    milkType: z.enum(["COW", "BUFFALO"]).optional(),
    sortBy: z
      .enum([
        "milkQuantity",
        "milkCollectionAmount",
        "feedOutstanding",
        "advanceOutstanding",
        "pendingPayment",
        "farmerCode",
        "farmerName",
      ])
      .default("pendingPayment"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return new Date(data.startDate) <= new Date(data.endDate);
      }
      return true;
    },
    { message: "startDate must be on or before endDate", path: ["startDate"] }
  );

export const farmerBusinessSummaryQuerySchema = z
  .object({
    farmerId: z.string().trim().min(1).max(64).optional(),
    farmerCode: z.coerce.number().int().min(1).max(999999999).optional(),
    startDate: dateStringSchema.optional(),
    endDate: dateStringSchema.optional(),
  })
  .refine((d) => Boolean(d.farmerId || d.farmerCode), {
    message: "Either farmerId or farmerCode is required",
    path: ["farmerId"],
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return new Date(data.startDate) <= new Date(data.endDate);
      }
      return true;
    },
    { message: "startDate must be on or before endDate", path: ["startDate"] }
  );

export const businessOverviewQuerySchema = z
  .object({
    startDate: dateStringSchema.optional(),
    endDate: dateStringSchema.optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return new Date(data.startDate) <= new Date(data.endDate);
      }
      return true;
    },
    { message: "startDate must be on or before endDate", path: ["startDate"] }
  );

export const periodComparisonQuerySchema = z
  .object({
    currentStartDate: dateStringSchema,
    currentEndDate: dateStringSchema,
    previousStartDate: dateStringSchema,
    previousEndDate: dateStringSchema,
  })
  .refine((d) => new Date(d.currentStartDate) <= new Date(d.currentEndDate), {
    message: "currentStartDate must be on or before currentEndDate",
    path: ["currentStartDate"],
  })
  .refine((d) => new Date(d.previousStartDate) <= new Date(d.previousEndDate), {
    message: "previousStartDate must be on or before previousEndDate",
    path: ["previousStartDate"],
  });
