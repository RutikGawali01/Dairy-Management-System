import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import {
  CollectionShift,
  CollectionType,
  MilkType,
  NotificationEventType,
  NotificationLanguage,
  NotificationOutboxStatus,
  NotificationStatus,
  PaymentPeriod,
  PrismaClient,
  RateCalculationMethod,
  RateChartStatus,
} from "@prisma/client";
import { milkEntryService } from "../modules/milkEntry/milkEntry.service.js";
import { createAdvance, addRepayment } from "../modules/Advance/advance.service.js";
import { SettlementService } from "../modules/billing/services/settlement.service.js";
import { BillingPreviewService } from "../modules/billing/services/billing-preview.service.js";
import { businessNotificationTriggerService } from "../modules/notifications/services/business-notification-trigger.service.js";
import { buildNotificationIdempotencyKey } from "../modules/notifications/utils/notification-idempotency.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test?schema=public";

if (TEST_DB_URL.includes("supabase")) {
  throw new Error("Refusing to run Phase 9 tests against Supabase/production DB");
}

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

const RUN_TAG = `p9_${Date.now()}`;
let adminId = "";
let customerConsentedId = "";
let customerNoConsentId = "";
let rateChartId = "";

async function cleanupFixtures() {
  if (!adminId) return;

  await prisma.notificationOutbox.deleteMany({ where: { adminId } });
  await prisma.notificationAttempt.deleteMany({ where: { adminId } });
  await prisma.notification.deleteMany({ where: { adminId } });
  await prisma.customerNotificationPreference.deleteMany({ where: { adminId } });
  await prisma.notificationSettings.deleteMany({ where: { adminId } });
  await prisma.settlementAdvanceAllocation.deleteMany({
    where: { settlement: { adminId } },
  });
  await prisma.settlementFeedAllocation.deleteMany({
    where: { settlement: { adminId } },
  });
  await prisma.settlementMilkEntry.deleteMany({
    where: { settlement: { adminId } },
  });
  await prisma.advanceTransaction.deleteMany({
    where: { advance: { adminId } },
  });
  await prisma.advance.deleteMany({ where: { adminId } });
  await prisma.settlementLedgerEntry.deleteMany({ where: { adminId } });
  await prisma.settlementAuditLog.deleteMany({ where: { adminId } });
  await prisma.billingIdempotencyKey.deleteMany({ where: { adminId } });
  await prisma.billSettlement.deleteMany({ where: { adminId } });
  await prisma.milkEntryAudit.deleteMany({ where: { adminId } });
  await prisma.milkEntry.deleteMany({
    where: { customer: { adminId } },
  });
  await prisma.rateChartCell.deleteMany({
    where: { rateChart: { adminId } },
  });
  await prisma.rateChart.deleteMany({ where: { adminId } });
  await prisma.customer.deleteMany({ where: { adminId } });
  await prisma.admin.deleteMany({ where: { id: adminId } });
}

before(async () => {
  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase9 Owner",
      mobile: `99${String(Date.now()).slice(-8)}`,
      password: "hashed-password",
      dairyName: "Phase9 Dairy",
      village: "Pune",
      taluka: "Haveli",
      district: "Pune",
      state: "Maharashtra",
      collectionType: CollectionType.FAT_SNF_BASED,
      milkType: MilkType.COW,
      collectionShift: CollectionShift.BOTH,
      paymentPeriod: PaymentPeriod.TEN_DAY,
    },
  });
  adminId = admin.id;

  const customer1 = await prisma.customer.create({
    data: {
      adminId,
      code: 901,
      name: "Consented Farmer",
      mobile: "9876543210",
      milkType: MilkType.COW,
    },
  });
  customerConsentedId = customer1.id;

  const customer2 = await prisma.customer.create({
    data: {
      adminId,
      code: 902,
      name: "NoConsent Farmer",
      mobile: "9876543211",
      milkType: MilkType.COW,
    },
  });
  customerNoConsentId = customer2.id;

  await prisma.notificationSettings.create({
    data: {
      adminId,
      smsEnabled: true,
      defaultLanguage: NotificationLanguage.en,
      milkCollectionEnabled: true,
      milkCorrectionEnabled: true,
      milkReversalEnabled: true,
      feedSaleEnabled: true,
      advanceIssuedEnabled: true,
      advanceRepaidEnabled: true,
      billSettledEnabled: true,
    },
  });

  await prisma.customerNotificationPreference.create({
    data: {
      adminId,
      customerId: customerConsentedId,
      smsConsent: true,
      preferredLanguage: NotificationLanguage.mr,
    },
  });

  await prisma.customerNotificationPreference.create({
    data: {
      adminId,
      customerId: customerNoConsentId,
      smsConsent: false,
    },
  });

  const chart = await prisma.rateChart.create({
    data: {
      adminId,
      name: `Phase9 Chart ${RUN_TAG}`,
      milkType: MilkType.COW,
      method: RateCalculationMethod.RATE_TABLE,
      status: RateChartStatus.ACTIVE,
      effectiveFrom: new Date("2025-01-01T00:00:00.000Z"),
      rateTable: {
        create: [
          {
            fat: 4.0,
            snf: 8.5,
            rate: 42.5,
          },
        ],
      },
    },
  });
  rateChartId = chart.id;
});

after(async () => {
  await cleanupFixtures();
  await prisma.$disconnect();
});

test("Phase 9 Order 1/6/7: Milk collection, correction, and reversal persist atomic notifications with distinct audit IDs", async () => {
  const collectionDate = new Date("2026-04-01T02:00:00.000Z");

  // 1. Milk Collection Created
  const created = await milkEntryService.createMilkEntry(adminId, {
    customerId: customerConsentedId,
    milkType: MilkType.COW,
    shift: CollectionShift.MORNING,
    date: collectionDate.toISOString(),
    quantity: 10,
    fat: 4.0,
    snf: 8.5,
  });

  assert.equal(Number(created.rate), 42.5);
  assert.equal(Number(created.totalAmount), 425);

  const createdKey = buildNotificationIdempotencyKey({
    adminId,
    eventType: NotificationEventType.MILK_COLLECTION_CREATED,
    referenceId: created.id,
    customerId: customerConsentedId,
  });
  const createdNotif = await prisma.notification.findUnique({
    where: { idempotencyKey: createdKey },
    include: { outbox: true },
  });
  assert.ok(createdNotif, "MILK_COLLECTION_CREATED notification must be persisted");
  assert.equal(createdNotif.eventType, NotificationEventType.MILK_COLLECTION_CREATED);
  assert.equal(createdNotif.referenceId, created.id);
  assert.equal(createdNotif.status, NotificationStatus.PENDING);
  assert.equal(createdNotif.recipientPhone, "+919876543210");
  assert.equal(createdNotif.outbox?.status, NotificationOutboxStatus.PENDING);
  assert.ok(createdNotif.messageBody.length > 0);

  // Duplicate milk collection should fail without creating duplicate notification
  await assert.rejects(
    () =>
      milkEntryService.createMilkEntry(adminId, {
        customerId: customerConsentedId,
        milkType: MilkType.COW,
        shift: CollectionShift.MORNING,
        date: collectionDate.toISOString(),
        quantity: 10,
        fat: 4.0,
        snf: 8.5,
      }),
    /already exists/
  );

  // 2. Milk Collection Corrected (uses unique MilkEntryAudit ID)
  const corrected = await milkEntryService.correctMilkEntry(adminId, created.id, {
    quantity: 12,
    fat: 4.0,
    snf: 8.5,
    reason: "Scale adjustment",
  });
  assert.equal(Number(corrected.totalAmount), 510);

  const correctAudit = await prisma.milkEntryAudit.findFirst({
    where: { milkEntryId: created.id, action: "CORRECTED" },
  });
  assert.ok(correctAudit);

  const correctedNotif = await prisma.notification.findUnique({
    where: {
      idempotencyKey: buildNotificationIdempotencyKey({
        adminId,
        eventType: NotificationEventType.MILK_COLLECTION_CORRECTED,
        referenceId: correctAudit.id,
        customerId: customerConsentedId,
      }),
    },
    include: { outbox: true },
  });
  assert.ok(correctedNotif, "MILK_COLLECTION_CORRECTED notification must use MilkEntryAudit ID");
  assert.equal(correctedNotif.eventType, NotificationEventType.MILK_COLLECTION_CORRECTED);
  assert.equal(correctedNotif.referenceId, correctAudit.id);
  assert.equal(correctedNotif.outbox?.status, NotificationOutboxStatus.PENDING);
  assert.ok(correctedNotif.messageBody.length > 0);

  // 3. Milk Collection Reversed (uses unique reversal MilkEntryAudit ID)
  const reversed = await milkEntryService.reverseMilkEntry(
    adminId,
    created.id,
    "Wrong farmer"
  );
  assert.equal((reversed as any).isReversed, true);

  const reverseAudit = await prisma.milkEntryAudit.findFirst({
    where: { milkEntryId: created.id, action: "REVERSED" },
  });
  assert.ok(reverseAudit);

  const reversedNotif = await prisma.notification.findUnique({
    where: {
      idempotencyKey: buildNotificationIdempotencyKey({
        adminId,
        eventType: NotificationEventType.MILK_COLLECTION_REVERSED,
        referenceId: reverseAudit.id,
        customerId: customerConsentedId,
      }),
    },
    include: { outbox: true },
  });
  assert.ok(reversedNotif, "MILK_COLLECTION_REVERSED notification must use MilkEntryAudit ID");
  assert.equal(reversedNotif.outbox?.status, NotificationOutboxStatus.PENDING);
});

test("Phase 9 Ineligible customer: Milk collection succeeds when farmer has no SMS consent", async () => {
  const collectionDate = new Date("2026-04-02T02:00:00.000Z");

  const entry = await milkEntryService.createMilkEntry(adminId, {
    customerId: customerNoConsentId,
    milkType: MilkType.COW,
    shift: CollectionShift.MORNING,
    date: collectionDate.toISOString(),
    quantity: 5,
    fat: 4.0,
    snf: 8.5,
  });
  assert.ok(entry.id);

  const count = await prisma.notification.count({
    where: { adminId, customerId: customerNoConsentId },
  });
  assert.equal(count, 0);
});

test("Phase 9 Order 3: Advance issuance and repayment persist atomic notifications with authoritative balances", async () => {
  const advance = await createAdvance(
    {
      customerId: customerConsentedId,
      amount: 1000,
      givenDate: "2026-04-03T05:00:00.000Z",
      notes: "Cattle feed advance",
    },
    adminId
  );

  const issuedTx = await prisma.advanceTransaction.findFirst({
    where: { advanceId: advance.id, type: "ISSUED" },
  });
  assert.ok(issuedTx);

  const issuedNotif = await prisma.notification.findUnique({
    where: {
      idempotencyKey: buildNotificationIdempotencyKey({
        adminId,
        eventType: NotificationEventType.ADVANCE_ISSUED,
        referenceId: issuedTx.id,
        customerId: customerConsentedId,
      }),
    },
    include: { outbox: true },
  });
  assert.ok(issuedNotif);
  assert.equal(issuedNotif.eventType, NotificationEventType.ADVANCE_ISSUED);
  assert.equal(issuedNotif.referenceId, issuedTx.id);
  assert.equal(issuedNotif.outbox?.status, NotificationOutboxStatus.PENDING);
  assert.ok(issuedNotif.messageBody.length > 0);

  await addRepayment(
    advance.id,
    { amount: 400, notes: "Partial cash repayment" },
    adminId
  );

  const repayTx = await prisma.advanceTransaction.findFirst({
    where: { advanceId: advance.id, type: "MANUAL_REPAYMENT" },
  });
  assert.ok(repayTx);

  const repaidNotif = await prisma.notification.findUnique({
    where: {
      idempotencyKey: buildNotificationIdempotencyKey({
        adminId,
        eventType: NotificationEventType.ADVANCE_REPAID,
        referenceId: repayTx.id,
        customerId: customerConsentedId,
      }),
    },
    include: { outbox: true },
  });
  assert.ok(repaidNotif);
  assert.equal(repaidNotif.eventType, NotificationEventType.ADVANCE_REPAID);
  assert.equal(repaidNotif.referenceId, repayTx.id);
  assert.equal(repaidNotif.outbox?.status, NotificationOutboxStatus.PENDING);
  assert.ok(repaidNotif.messageBody.length > 0);
});

test("Phase 9 Order 4: Billing settlement finalization persists BILL_SETTLED once and prevents duplicate on replay", async () => {
  // Create a fresh milk entry for settlement
  const entry = await milkEntryService.createMilkEntry(adminId, {
    customerId: customerConsentedId,
    milkType: MilkType.COW,
    shift: CollectionShift.EVENING,
    date: "2026-04-05T12:00:00.000Z",
    quantity: 10,
    fat: 4.0,
    snf: 8.5,
  });
  assert.ok(entry.id);

  const preview = await BillingPreviewService.generateBillingPreview(adminId, {
    farmerId: customerConsentedId,
    cycleType: "CUSTOM",
    startDate: "2026-04-05",
    endDate: "2026-04-05",
  });

  const previewNotifCount = await prisma.notification.count({
    where: {
      adminId,
      customerId: customerConsentedId,
      eventType: NotificationEventType.BILL_SETTLED,
    },
  });
  assert.equal(previewNotifCount, 0, "Billing preview must never trigger BILL_SETTLED");

  const idemKey = `p9-settle-${Date.now()}`;
  const finalized = await SettlementService.finalizeSettlement(adminId, adminId, {
    previewId: preview.previewId,
    farmerId: customerConsentedId,
    startDate: "2026-04-05",
    endDate: "2026-04-05",
    idempotencyKey: idemKey,
  });

  const billNotif = await prisma.notification.findUnique({
    where: {
      idempotencyKey: buildNotificationIdempotencyKey({
        adminId,
        eventType: NotificationEventType.BILL_SETTLED,
        referenceId: finalized.settlementId,
        customerId: customerConsentedId,
      }),
    },
    include: { outbox: true },
  });
  assert.ok(billNotif);
  assert.equal(billNotif.outbox?.status, NotificationOutboxStatus.PENDING);

  // Replay with same idempotencyKey must return snapshot without creating duplicate notifications
  const replayed = await SettlementService.finalizeSettlement(adminId, adminId, {
    previewId: preview.previewId,
    farmerId: customerConsentedId,
    startDate: "2026-04-05",
    endDate: "2026-04-05",
    idempotencyKey: idemKey,
  });
  assert.equal(replayed.settlementId, finalized.settlementId);

  const billNotifCount = await prisma.notification.count({
    where: {
      adminId,
      customerId: customerConsentedId,
      eventType: NotificationEventType.BILL_SETTLED,
      referenceId: finalized.settlementId,
    },
  });
  assert.equal(billNotifCount, 1);
});

test("Phase 9 Atomicity: Business transaction rolls back if eligible notification persistence fails", async () => {
  const refId = `rollback-${Date.now()}`;
  await assert.rejects(async () => {
    await prisma.$transaction(async (tx) => {
      await tx.advance.create({
        data: {
          adminId,
          customerId: customerConsentedId,
          advanceNumber: `ADV-RB-${Date.now()}`,
          originalAmount: 250,
          recoveredAmount: 0,
          pendingAmount: 250,
          status: "ACTIVE",
          givenDate: new Date("2026-04-06T00:00:00.000Z"),
          createdBy: adminId,
        },
      });

      // Trigger invalid payload so Zod validation inside notificationIntentService fails
      await businessNotificationTriggerService.persistIfEligible(tx, {
        adminId,
        customerId: customerConsentedId,
        eventType: "ADVANCE_ISSUED",
        referenceId: refId,
        recipientPhone: "9876543210",
        buildPayload: (dairyName) => ({
          dairyName,
          advanceAmount: -100, // invalid negative amount
          outstandingBalance: 250,
          transactionDate: new Date("2026-04-06T00:00:00.000Z"),
        }),
      });
    });
  });

  const leakedAdvance = await prisma.advance.findFirst({
    where: { adminId, originalAmount: 250 },
  });
  assert.equal(leakedAdvance, null, "Advance must roll back when notification fails");
});

