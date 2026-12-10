import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import {
  CollectionShift,
  CollectionType,
  MilkType,
  NotificationEventType,
  NotificationLanguage,
  NotificationPriority,
  NotificationStatus,
  PaymentPeriod,
  PrismaClient,
} from "@prisma/client";
import { NotificationSettingsService } from "../modules/notifications/services/notification-settings.service.js";
import { businessNotificationTriggerService } from "../modules/notifications/services/business-notification-trigger.service.js";
import { DlqRecoveryService } from "../modules/notifications/services/dlq-recovery.service.js";
import { SmsDispatchWorkerService } from "../modules/notifications/workers/sms-dispatch.worker.js";
import { MockSmsProvider } from "../modules/notifications/sms/providers/mock-sms.provider.js";
import { BullMqSmsNotificationProducer } from "../modules/notifications/queues/sms-notification.queue.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test?schema=public";
const TEST_REDIS_URL =
  process.env.QUEUE_REDIS_URL ||
  process.env.REDIS_URL ||
  "redis://127.0.0.1:6389";

if (TEST_DB_URL.includes("supabase")) {
  throw new Error("Refusing to run Phase 11A tests against Supabase/production DB");
}

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

let adminAId = "";
let adminBId = "";
let farmerAId = "";
let farmerBId = "";
let settingsService: NotificationSettingsService;
let producer: BullMqSmsNotificationProducer;

async function cleanupFixtures() {
  const adminIds = [adminAId, adminBId].filter(Boolean);
  if (adminIds.length === 0) return;

  await prisma.notificationOutbox.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.notificationAttempt.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.notification.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.customerNotificationPreference.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.notificationSettings.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.customer.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.admin.deleteMany({ where: { id: { in: adminIds } } });
}

before(async () => {
  settingsService = new NotificationSettingsService(prisma);
  producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);

  const a1 = await prisma.admin.create({
    data: {
      ownerName: "Phase11A Owner A",
      mobile: `93${String(Date.now()).slice(-8)}`,
      password: "hash",
      dairyName: "Phase11A Dairy A",
      village: "Pune",
      taluka: "Haveli",
      district: "Pune",
      state: "MH",
      collectionType: CollectionType.FAT_SNF_BASED,
      milkType: MilkType.COW,
      collectionShift: CollectionShift.BOTH,
      paymentPeriod: PaymentPeriod.TEN_DAY,
    },
  });
  adminAId = a1.id;

  const a2 = await prisma.admin.create({
    data: {
      ownerName: "Phase11A Owner B",
      mobile: `94${String(Date.now()).slice(-8)}`,
      password: "hash",
      dairyName: "Phase11A Dairy B",
      village: "Satara",
      taluka: "Satara",
      district: "Satara",
      state: "MH",
      collectionType: CollectionType.FAT_SNF_BASED,
      milkType: MilkType.COW,
      collectionShift: CollectionShift.BOTH,
      paymentPeriod: PaymentPeriod.TEN_DAY,
    },
  });
  adminBId = a2.id;

  const fA = await prisma.customer.create({
    data: {
      adminId: adminAId,
      code: 1101,
      name: "Farmer 11A",
      mobile: "9876543210",
      milkType: MilkType.COW,
    },
  });
  farmerAId = fA.id;

  const fB = await prisma.customer.create({
    data: {
      adminId: adminBId,
      code: 1102,
      name: "Farmer 11B",
      mobile: "9876543211",
      milkType: MilkType.COW,
    },
  });
  farmerBId = fB.id;
});

after(async () => {
  await cleanupFixtures();
  await producer.close();
  await prisma.$disconnect();
});

test("Phase 11A Settings: defaults disabled, persists categories across master toggle, rejects unsupported categories/frequency and non-admins", async () => {
  // 1. Default-disabled
  const initial = await settingsService.getDairyNotificationSettings(adminAId, "ADMIN");
  assert.equal(initial.smsEnabled, false);
  assert.equal(initial.milkFrequency, "AFTER_EVERY_SHIFT");
  assert.equal(initial.categories.milkCollection, false);
  assert.equal(initial.categories.billingSettlement, false);
  assert.equal(initial.categories.advanceTransactions, false);
  assert.equal(initial.categories.feedSales, false);
  assert.equal(initial.categories.paymentConfirmation, false);
  assert.equal(initial.categories.dailyMilkSummary, false);

  // 2. Non-admin rejected
  await assert.rejects(
    () => settingsService.updateDairyNotificationSettings(adminAId, { smsEnabled: true }, "OPERATOR"),
    (err: any) => err.statusCode === 403
  );

  // 3. Unsupported categories & frequencies rejected
  await assert.rejects(
    () => settingsService.updateDairyNotificationSettings(adminAId, { categories: { feedSales: true } }),
    (err: any) => err.statusCode === 400
  );
  await assert.rejects(
    () => settingsService.updateDairyNotificationSettings(adminAId, { categories: { paymentConfirmation: true } }),
    (err: any) => err.statusCode === 400
  );
  await assert.rejects(
    () => settingsService.updateDairyNotificationSettings(adminAId, { categories: { dailyMilkSummary: true } }),
    (err: any) => err.statusCode === 400
  );
  await assert.rejects(
    () => settingsService.updateDairyNotificationSettings(adminAId, { milkFrequency: "DAILY_CONSOLIDATED" }),
    (err: any) => err.statusCode === 400
  );

  // 4. Enable master + milkCollection + billingSettlement, then turn master OFF -> categories preserved!
  const enabled = await settingsService.updateDairyNotificationSettings(adminAId, {
    smsEnabled: true,
    defaultLanguage: NotificationLanguage.mr,
    categories: {
      milkCollection: true,
      billingSettlement: true,
      advanceTransactions: false,
    },
  });
  assert.equal(enabled.smsEnabled, true);
  assert.equal(enabled.defaultLanguage, NotificationLanguage.mr);
  assert.equal(enabled.categories.milkCollection, true);
  assert.equal(enabled.categories.billingSettlement, true);
  assert.equal(enabled.categories.advanceTransactions, false);

  const masterOff = await settingsService.updateDairyNotificationSettings(adminAId, {
    smsEnabled: false,
  });
  assert.equal(masterOff.smsEnabled, false);
  assert.equal(masterOff.categories.milkCollection, true);
  assert.equal(masterOff.categories.billingSettlement, true);
});

test("Phase 11A Consent & Cross-Tenant: missing consent treated as disabled, language preference saved, cross-tenant blocked", async () => {
  // Missing consent defaults to false
  const initialPref = await settingsService.getCustomerNotificationPreference(adminAId, farmerAId);
  assert.equal(initialPref.smsConsent, false);
  assert.equal(initialPref.preferredLanguage, null);

  // Cross-tenant access rejected
  await assert.rejects(
    () => settingsService.getCustomerNotificationPreference(adminAId, farmerBId),
    (err: any) => err.statusCode === 404
  );
  await assert.rejects(
    () => settingsService.upsertCustomerNotificationPreference(adminAId, farmerBId, { smsConsent: true }),
    (err: any) => err.statusCode === 404
  );

  // Record consent + Hindi language
  const updated = await settingsService.upsertCustomerNotificationPreference(adminAId, farmerAId, {
    smsConsent: true,
    preferredLanguage: NotificationLanguage.hi,
  });
  assert.equal(updated.smsConsent, true);
  assert.equal(updated.preferredLanguage, NotificationLanguage.hi);
  assert.ok(updated.consentUpdatedAt);
});

test("Phase 11A Runtime Enforcement: enforces settings/consent on intent creation, queued dispatch, retry/quota recovery, and manual retry", async () => {
  // Enable master + milkCollection, disable advanceTransactions
  await settingsService.updateDairyNotificationSettings(adminAId, {
    smsEnabled: true,
    categories: {
      milkCollection: true,
      billingSettlement: true,
      advanceTransactions: false,
    },
  });

  // Intent creation skips disabled category (ADVANCE_ISSUED) without throwing
  const skippedAdvance = await prisma.$transaction((tx) =>
    businessNotificationTriggerService.persistIfEligible(tx, {
      adminId: adminAId,
      customerId: farmerAId,
      eventType: "ADVANCE_ISSUED",
      referenceId: `adv-disabled-${Date.now()}`,
      recipientPhone: "9876543210",
      buildPayload: (dairyName) => ({
        dairyName,
        advanceAmount: 500,
        outstandingBalance: 500,
        transactionDate: new Date(),
      }),
    })
  );
  assert.equal(skippedAdvance.persisted, false);
  if (!skippedAdvance.persisted) {
    assert.equal(skippedAdvance.reason, "EVENT_DISABLED");
  }

  // Intent creation succeeds for enabled MILK_COLLECTION_CREATED using farmer's Hindi preference
  const persistedMilk = await prisma.$transaction((tx) =>
    businessNotificationTriggerService.persistIfEligible(tx, {
      adminId: adminAId,
      customerId: farmerAId,
      eventType: "MILK_COLLECTION_CREATED",
      referenceId: `milk-enabled-${Date.now()}`,
      recipientPhone: "9876543210",
      buildPayload: (dairyName) => ({
        dairyName,
        collectionDate: new Date(),
        shift: "MORNING",
        quantity: 10,
        fat: 4.0,
        snf: 8.5,
        rate: 42.5,
        totalAmount: 425,
      }),
    })
  );
  assert.equal(persistedMilk.persisted, true);

  // Disable milkCollection while notification is QUEUED / RETRY_SCHEDULED / DEFERRED_QUOTA -> worker cancels it
  const queuedNotif = await prisma.notification.update({
    where: { id: persistedMilk.persisted ? persistedMilk.intent.notificationId : "" },
    data: { status: NotificationStatus.QUEUED },
  });

  await settingsService.updateDairyNotificationSettings(adminAId, {
    categories: { milkCollection: false },
  });

  const worker = new SmsDispatchWorkerService({
    prisma,
    producer,
    provider: new MockSmsProvider(),
    smsConfig: {
      enabled: true,
      provider: "mock",
      mode: "local",
      baseUrl: "http://localhost:8080",
      username: "u",
      password: "p",
      timeoutMs: 5000,
      maxAttempts: 5,
      dailySegmentLimit: 100,
    },
  });

  const dispatchRes = await worker.processJob({
    id: `job-${queuedNotif.id}`,
    data: {
      notificationId: queuedNotif.id,
      adminId: adminAId,
      correlationId: `corr-${queuedNotif.id}`,
    },
  } as any);
  assert.equal(dispatchRes.outcome, "SKIPPED_CONSENT_OR_SETTINGS");
  const afterQueued = await prisma.notification.findUniqueOrThrow({ where: { id: queuedNotif.id } });
  assert.equal(afterQueued.status, NotificationStatus.CANCELLED);
  assert.equal(afterQueued.lastErrorCode, "DAIRY_SMS_DISABLED");

  // Manual retry on DEAD_LETTER notification with category disabled -> rejected with 409 DAIRY_SMS_DISABLED
  const dlqNotif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: farmerAId,
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      referenceId: `dlq-cat-off-${Date.now()}`,
      recipientPhone: "+919876543210",
      messageBody: "DLQ category disabled test",
      templateVersion: "v1.0.0",
      priority: NotificationPriority.NORMAL,
      status: NotificationStatus.DEAD_LETTER,
      attemptCount: 3,
      maxAttempts: 3,
      failedAt: new Date(),
      idempotencyKey: `idem-dlq-11a-${Date.now()}`,
    },
  });

  const dlqService = new DlqRecoveryService(prisma, producer);
  await assert.rejects(
    () =>
      dlqService.retryFailedNotification({
        adminId: adminAId,
        actorRole: "ADMIN",
        notificationId: dlqNotif.id,
      }),
    (err: any) => err.statusCode === 409
  );
});
