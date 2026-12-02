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

