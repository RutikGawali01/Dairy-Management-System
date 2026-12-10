import {
  NotificationEventType,
  NotificationLanguage,
  type NotificationSettings,
  type PrismaClient,
} from "@prisma/client";
import { z } from "zod";
import logger from "../../../config/logger.js";
import ApiError from "../../../utils/ApiError.js";

export type NotificationCategoryKey =
  | "milkCollection"
  | "feedSales"
  | "billingSettlement"
  | "advanceTransactions"
  | "paymentConfirmation"
  | "dailyMilkSummary";

export type MilkNotificationFrequency =
  | "AFTER_EVERY_SHIFT"
  | "DAILY_CONSOLIDATED"
  | "BILLING_PERIOD_ONLY";

export interface CategoryAvailability {
  supported: boolean;
  events: NotificationEventType[];
  reason?: string;
}

export const NOTIFICATION_CATEGORY_AVAILABILITY: Record<
  NotificationCategoryKey,
  CategoryAvailability
> = {
  milkCollection: {
    supported: true,
    events: [
      NotificationEventType.MILK_COLLECTION_CREATED,
      NotificationEventType.MILK_COLLECTION_CORRECTED,
      NotificationEventType.MILK_COLLECTION_REVERSED,
    ],
  },
  feedSales: {
    supported: false,
    events: [NotificationEventType.FEED_SALE_CREATED],
    reason: "Unavailable: Feed quantity unit metadata is not implemented yet",
  },
  billingSettlement: {
    supported: true,
    events: [NotificationEventType.BILL_SETTLED],
  },
  advanceTransactions: {
    supported: true,
    events: [
      NotificationEventType.ADVANCE_ISSUED,
      NotificationEventType.ADVANCE_REPAID,
    ],
  },
  paymentConfirmation: {
    supported: false,
    events: [
      NotificationEventType.PAYMENT_RECORDED,
      NotificationEventType.PAYMENT_REVERSED,
    ],
    reason: "Coming Soon: Payment Management module is not implemented yet",
  },
  dailyMilkSummary: {
    supported: false,
    events: [NotificationEventType.DAILY_MILK_SUMMARY],
    reason: "Coming Soon: Daily summary scheduling is not implemented yet",
  },
};

export interface DairyNotificationSettingsDto {
  smsEnabled: boolean;
  defaultLanguage: NotificationLanguage;
  milkFrequency: MilkNotificationFrequency;
  categories: Record<NotificationCategoryKey, boolean>;
  availability: Record<NotificationCategoryKey, CategoryAvailability>;
  maxAttempts: number;
  updatedAt: string | null;
}

export interface CustomerNotificationPreferenceDto {
  customerId: string;
  smsConsent: boolean;
  preferredLanguage: NotificationLanguage | null;
  consentUpdatedAt: string | null;
}

const updateDairyNotificationSettingsSchema = z.object({
  smsEnabled: z.boolean().optional(),
  defaultLanguage: z.nativeEnum(NotificationLanguage).optional(),
  milkFrequency: z
    .enum(["AFTER_EVERY_SHIFT", "DAILY_CONSOLIDATED", "BILLING_PERIOD_ONLY"])
    .optional(),
  categories: z
    .object({
      milkCollection: z.boolean().optional(),
      feedSales: z.boolean().optional(),
      billingSettlement: z.boolean().optional(),
      advanceTransactions: z.boolean().optional(),
      paymentConfirmation: z.boolean().optional(),
      dailyMilkSummary: z.boolean().optional(),
    })
    .optional(),
});

const upsertCustomerPreferenceSchema = z.object({
  smsConsent: z.boolean(),
  preferredLanguage: z.nativeEnum(NotificationLanguage).nullable().optional(),
});

export function isEventEnabledInSettings(
  settings: NotificationSettings | null,
  eventType: NotificationEventType
): boolean {
  if (!settings || !settings.smsEnabled) {
    return false;
  }

  switch (eventType) {
    case NotificationEventType.MILK_COLLECTION_CREATED:
      return settings.milkCollectionEnabled;
    case NotificationEventType.MILK_COLLECTION_CORRECTED:
      return settings.milkCorrectionEnabled;
    case NotificationEventType.MILK_COLLECTION_REVERSED:
      return settings.milkReversalEnabled;
    case NotificationEventType.FEED_SALE_CREATED:
      return settings.feedSaleEnabled;
    case NotificationEventType.ADVANCE_ISSUED:
      return settings.advanceIssuedEnabled;
    case NotificationEventType.ADVANCE_REPAID:
      return settings.advanceRepaidEnabled;
    case NotificationEventType.BILL_SETTLED:
      return settings.billSettledEnabled;
    case NotificationEventType.PAYMENT_RECORDED:
      return settings.paymentRecordedEnabled;
    case NotificationEventType.PAYMENT_REVERSED:
      return settings.paymentReversedEnabled;
    case NotificationEventType.DAILY_MILK_SUMMARY:
      return settings.dailyMilkSummaryEnabled;
  }
}

export class NotificationSettingsService {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  private assertAdminAuthorized(actorRole?: string): void {
    const normalized = (actorRole || "ADMIN").trim().toUpperCase();
    if (normalized !== "ADMIN") {
      throw new ApiError(
        403,
        "Only authorized dairy administrators can manage notification settings",
        { code: "FORBIDDEN_NOTIFICATION_SETTINGS" }
      );
    }
  }

  private mapSettingsToDto(
    row: NotificationSettings | null
  ): DairyNotificationSettingsDto {
    const milkCollection = Boolean(
      row &&
        (row.milkCollectionEnabled ||
          row.milkCorrectionEnabled ||
          row.milkReversalEnabled)
    );
    const advanceTransactions = Boolean(
      row && (row.advanceIssuedEnabled || row.advanceRepaidEnabled)
    );

    return {
      smsEnabled: row?.smsEnabled ?? false,
      defaultLanguage: row?.defaultLanguage ?? NotificationLanguage.en,
      milkFrequency: "AFTER_EVERY_SHIFT",
      categories: {
        milkCollection,
        feedSales: false,
        billingSettlement: row?.billSettledEnabled ?? false,
        advanceTransactions,
        paymentConfirmation: false,
        dailyMilkSummary: false,
      },
      availability: NOTIFICATION_CATEGORY_AVAILABILITY,
      maxAttempts: row?.maxAttempts ?? 3,
      updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
    };
  }

  async getDairyNotificationSettings(
    adminId: string,
    actorRole?: string
  ): Promise<DairyNotificationSettingsDto> {
    this.assertAdminAuthorized(actorRole);

    const row = await this.prisma.notificationSettings.findUnique({
      where: { adminId },
    });

    return this.mapSettingsToDto(row);
  }

  async updateDairyNotificationSettings(
    adminId: string,
    rawInput: unknown,
    actorRole?: string
  ): Promise<DairyNotificationSettingsDto> {
    this.assertAdminAuthorized(actorRole);

    const parsed = updateDairyNotificationSettingsSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ApiError(400, "Invalid notification settings payload", {
        code: "INVALID_NOTIFICATION_SETTINGS",
      });
    }

    const input = parsed.data;

    if (input.milkFrequency && input.milkFrequency !== "AFTER_EVERY_SHIFT") {
      throw new ApiError(
        400,
        `Milk notification frequency '${input.milkFrequency}' is coming soon and cannot be activated yet`,
        { code: "UNSUPPORTED_MILK_FREQUENCY" }
      );
    }

    if (input.categories?.feedSales === true) {
      throw new ApiError(
        400,
        "Feed Sales notifications are unavailable until feed quantity unit metadata is supported",
        { code: "UNSUPPORTED_NOTIFICATION_CATEGORY" }
      );
    }
    if (input.categories?.paymentConfirmation === true) {
      throw new ApiError(
        400,
        "Payment Confirmation notifications are coming soon and cannot be activated yet",
        { code: "UNSUPPORTED_NOTIFICATION_CATEGORY" }
      );
    }
    if (input.categories?.dailyMilkSummary === true) {
      throw new ApiError(
        400,
        "Daily Consolidated Summary notifications are coming soon and cannot be activated yet",
        { code: "UNSUPPORTED_NOTIFICATION_CATEGORY" }
      );
    }

    const existing = await this.prisma.notificationSettings.findUnique({
      where: { adminId },
    });

    const nextSmsEnabled =
      input.smsEnabled !== undefined
        ? input.smsEnabled
        : (existing?.smsEnabled ?? false);

    const nextDefaultLanguage =
      input.defaultLanguage !== undefined
        ? input.defaultLanguage
        : (existing?.defaultLanguage ?? NotificationLanguage.en);

    const nextMilkCollection =
      input.categories?.milkCollection !== undefined
        ? input.categories.milkCollection
        : Boolean(
            existing &&
              (existing.milkCollectionEnabled ||
                existing.milkCorrectionEnabled ||
                existing.milkReversalEnabled)
          );

    const nextBilling =
      input.categories?.billingSettlement !== undefined
        ? input.categories.billingSettlement
        : (existing?.billSettledEnabled ?? false);

    const nextAdvance =
      input.categories?.advanceTransactions !== undefined
        ? input.categories.advanceTransactions
        : Boolean(
            existing &&
              (existing.advanceIssuedEnabled || existing.advanceRepaidEnabled)
          );

    const updated = await this.prisma.notificationSettings.upsert({
      where: { adminId },
      create: {
        adminId,
        smsEnabled: nextSmsEnabled,
        defaultLanguage: nextDefaultLanguage,
        milkCollectionEnabled: nextMilkCollection,
        milkCorrectionEnabled: nextMilkCollection,
        milkReversalEnabled: nextMilkCollection,
        feedSaleEnabled: false,
        advanceIssuedEnabled: nextAdvance,
        advanceRepaidEnabled: nextAdvance,
        billSettledEnabled: nextBilling,
        paymentRecordedEnabled: false,
        paymentReversedEnabled: false,
        dailyMilkSummaryEnabled: false,
      },
      update: {
        smsEnabled: nextSmsEnabled,
        defaultLanguage: nextDefaultLanguage,
        milkCollectionEnabled: nextMilkCollection,
        milkCorrectionEnabled: nextMilkCollection,
        milkReversalEnabled: nextMilkCollection,
        feedSaleEnabled: false,
        advanceIssuedEnabled: nextAdvance,
        advanceRepaidEnabled: nextAdvance,
        billSettledEnabled: nextBilling,
        paymentRecordedEnabled: false,
        paymentReversedEnabled: false,
        dailyMilkSummaryEnabled: false,
      },
    });

    logger.info("DAIRY_NOTIFICATION_SETTINGS_UPDATED", {
      adminId,
      smsEnabled: updated.smsEnabled,
      defaultLanguage: updated.defaultLanguage,
      milkCollectionEnabled: updated.milkCollectionEnabled,
      billSettledEnabled: updated.billSettledEnabled,
      advanceIssuedEnabled: updated.advanceIssuedEnabled,
    });

    return this.mapSettingsToDto(updated);
  }

  async getCustomerNotificationPreference(
    adminId: string,
    customerId: string,
    actorRole?: string
  ): Promise<CustomerNotificationPreferenceDto> {
    this.assertAdminAuthorized(actorRole);

    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, adminId },
      select: { id: true },
    });

    if (!customer) {
      throw new ApiError(404, "Customer not found", {
        code: "CUSTOMER_NOT_FOUND",
      });
    }

    const pref = await this.prisma.customerNotificationPreference.findUnique({
      where: {
        adminId_customerId: { adminId, customerId },
      },
    });

    return {
      customerId,
      smsConsent: pref?.smsConsent ?? false,
      preferredLanguage: pref?.preferredLanguage ?? null,
      consentUpdatedAt: pref?.consentUpdatedAt
        ? pref.consentUpdatedAt.toISOString()
        : null,
    };
  }

  async upsertCustomerNotificationPreference(
    adminId: string,
    customerId: string,
    rawInput: unknown,
    actorRole?: string
  ): Promise<CustomerNotificationPreferenceDto> {
    this.assertAdminAuthorized(actorRole);

    const parsed = upsertCustomerPreferenceSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new ApiError(400, "Invalid customer notification preference", {
        code: "INVALID_CUSTOMER_PREFERENCE",
      });
    }

    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, adminId },
      select: { id: true },
    });

    if (!customer) {
      throw new ApiError(404, "Customer not found", {
        code: "CUSTOMER_NOT_FOUND",
      });
    }

    const now = new Date();
    const { smsConsent, preferredLanguage } = parsed.data;

    const updated = await this.prisma.customerNotificationPreference.upsert({
      where: {
        adminId_customerId: { adminId, customerId },
      },
      create: {
        adminId,
        customerId,
        smsConsent,
        preferredLanguage: preferredLanguage ?? null,
        consentUpdatedAt: now,
      },
      update: {
        smsConsent,
        ...(preferredLanguage !== undefined ? { preferredLanguage } : {}),
        consentUpdatedAt: now,
      },
    });

    logger.info("CUSTOMER_NOTIFICATION_PREFERENCE_UPDATED", {
      adminId,
      customerId,
      smsConsent: updated.smsConsent,
      preferredLanguage: updated.preferredLanguage,
    });

    return {
      customerId,
      smsConsent: updated.smsConsent,
      preferredLanguage: updated.preferredLanguage,
      consentUpdatedAt: updated.consentUpdatedAt
        ? updated.consentUpdatedAt.toISOString()
        : null,
    };
  }
}
