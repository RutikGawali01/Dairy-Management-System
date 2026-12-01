import { z }
from "zod";

const timeStringSchema = z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Time must be in HH:mm (24-hour) format");

/**
 * =====================================================
 * UPDATE PROFILE
 * =====================================================
 */

export const updateProfileSchema =
    z.object({
        ownerName:
            z.string()
            .min(2)
            .optional(),

        mobile:
            z.string()
            .min(10)
            .optional(),

        dairyName:
            z.string()
            .optional(),

        village:
            z.string()
            .optional(),

        taluka:
            z.string()
            .optional(),

        district:
            z.string()
            .optional(),

        state:
            z.string()
            .optional(),

        collectionType:
            z.enum([
                "FIXED_RATE",
                "FAT_BASED",
                "FAT_SNF_BASED",
            ])
            .optional(),

        milkType:
            z.enum([
                "COW",
                "BUFFALO",
            ])
            .optional(),

        collectionShift:
            z.enum([
                "MORNING",
                "EVENING",
                "BOTH",
            ])
            .optional(),

        morningShiftStart:
            timeStringSchema.optional(),

        morningShiftEnd:
            timeStringSchema.optional(),

        eveningShiftStart:
            timeStringSchema.optional(),

        eveningShiftEnd:
            timeStringSchema.optional(),

        paymentPeriod:
            z.enum([
                "DAILY",
                "WEEKLY",
                "TEN_DAY",
                "BIWEEKLY",
                "MONTHLY",
            ])
            .optional(),
    });

/**
 * =====================================================
 * UPDATE DAIRY INFO
 * =====================================================
 */

export const updateDairyInfoSchema =
    z.object({
        dairyName:
            z.string(),

        village:
            z.string(),

        taluka:
            z.string(),

        district:
            z.string(),

        state:
            z.string(),
    });

/**
 * =====================================================
 * UPDATE SETTINGS
 * =====================================================
 */

export const updateSettingsSchema =
    z.object({
        collectionType:
            z.enum([
                "FIXED_RATE",
                "FAT_BASED",
                "FAT_SNF_BASED",
            ]),

        milkType:
            z.enum([
                "COW",
                "BUFFALO",
            ]),

        collectionShift:
            z.enum([
                "MORNING",
                "EVENING",
                "BOTH",
            ]),

        morningShiftStart:
            timeStringSchema.optional(),

        morningShiftEnd:
            timeStringSchema.optional(),

        eveningShiftStart:
            timeStringSchema.optional(),

        eveningShiftEnd:
            timeStringSchema.optional(),

        paymentPeriod:
            z.enum([
                "DAILY",
                "WEEKLY",
                "TEN_DAY",
                "BIWEEKLY",
                "MONTHLY",
            ]),
    });

/**
 * =====================================================
 * CHANGE PASSWORD
 * =====================================================
 */

export const changePasswordSchema =
    z.object({
        oldPassword:
            z.string(),

        newPassword:
            z.string()
            .min(8),
    });