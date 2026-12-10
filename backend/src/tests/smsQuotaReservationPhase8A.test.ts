import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  NotificationAttemptStatus,
  NotificationEventType,
  NotificationStatus,
  PrismaClient,
  SmsReservationStatus,
} from "@prisma/client";
import { BullMqSmsNotificationProducer, buildReconciliationJobId, buildSmsCorrelationId } from "../modules/notifications/queues/sms-notification.queue.js";
import { UnrecoverableError } from "bullmq";
import { SmsUsageService } from "../modules/notifications/services/sms-usage.service.js";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { MockSmsProvider } from "../modules/notifications/sms/providers/mock-sms.provider.js";
import { calculateSmsSegments } from "../modules/notifications/utils/sms-segment-calculator.js";
import { SmsDispatchWorkerService } from "../modules/notifications/workers/sms-dispatch.worker.js";
import { SmsReconciliationWorkerService } from "../modules/notifications/workers/sms-reconciliation.worker.js";
import { getIstStartOfDay } from "../modules/rateChart/utils/dateUtils.js";

const TEST_DB_URL =
  process.env.DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test";
const TEST_REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6389";

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

after(async () => {
  await prisma.$disconnect();
});

test("SMS segment calculation: GSM-7, extension chars, Marathi/Hindi, mixed-language, and supplementary surrogate pairs", () => {
  // GSM-7 exact boundaries
  const gsm160 = calculateSmsSegments("A".repeat(160));
  assert.equal(gsm160.encoding, "GSM_7");
  assert.equal(gsm160.segmentCount, 1);

  const gsm161 = calculateSmsSegments("A".repeat(161));
  assert.equal(gsm161.encoding, "GSM_7");
  assert.equal(gsm161.segmentCount, 2);

  const gsm306 = calculateSmsSegments("A".repeat(306));
  assert.equal(gsm306.segmentCount, 2);
  const gsm307 = calculateSmsSegments("A".repeat(307));
  assert.equal(gsm307.segmentCount, 3);

  // GSM-7 extension chars count as 2 septets each
  const ext80 = calculateSmsSegments("€".repeat(80));
  assert.equal(ext80.encoding, "GSM_7");
  assert.equal(ext80.characterCount, 160);
  assert.equal(ext80.segmentCount, 1);

  const ext81 = calculateSmsSegments("€".repeat(81));
  assert.equal(ext81.characterCount, 162);
  assert.equal(ext81.segmentCount, 2);

  // Marathi / Hindi UCS-2 (70 / 67)
  const marathiShort = calculateSmsSegments("साई डेअरी दूध संकलन 10L");
  assert.equal(marathiShort.encoding, "UCS_2");
  assert.equal(marathiShort.segmentCount, 1);

  const hindi71 = calculateSmsSegments("अ".repeat(71));
  assert.equal(hindi71.encoding, "UCS_2");
  assert.equal(hindi71.segmentCount, 2);

  // Mixed language switches to UCS-2
  const mixed = calculateSmsSegments("Sai Dairy दूध 10L");
  assert.equal(mixed.encoding, "UCS_2");

  // Supplementary Unicode surrogate pair ("🐄" has length 2 UTF-16 code units)
  const emoji = "🐄";
  assert.equal(emoji.length, 2);
  const emoji35 = calculateSmsSegments(emoji.repeat(35));
  assert.equal(emoji35.characterCount, 70);
  assert.equal(emoji35.segmentCount, 1);
  const emoji36 = calculateSmsSegments(emoji.repeat(36));
  assert.equal(emoji36.characterCount, 72);
  assert.equal(emoji36.segmentCount, 2);
});

test("Phase 8A: concurrent atomic reservations, device/SIM isolation, duplicate guard, ambiguous retention & crash reconciliation", async () => {
  const suffix = `8a_${Date.now()}`;
  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 8A Owner",
      mobile: `+919950${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Phase 8A Dairy",
      village: "Shirur",
      taluka: "Shirur",
      district: "Pune",
      state: "Maharashtra",
      collectionType: "FAT_SNF_BASED",
      milkType: "COW",
      collectionShift: "BOTH",
      paymentPeriod: "TEN_DAY",
    },
  });

  const customer = await prisma.customer.create({
    data: {
      adminId: admin.id,
      code: 801,
      name: "Quota Farmer",
      mobile: "9876543210",
      milkType: "COW",
    },
  });

  await prisma.notificationSettings.create({
    data: { adminId: admin.id, smsEnabled: true, milkCollectionEnabled: true },
  });
  await prisma.customerNotificationPreference.create({
    data: { adminId: admin.id, customerId: customer.id, smsConsent: true },
  });

  const dev1 = await prisma.smsGatewayDevice.create({
    data: {
      adminId: admin.id,
      name: "Device 1",
      gatewayScope: `local:${suffix}`,
      externalDeviceId: `dev1-${suffix}`,
      simSlot: 1,
      dailySegmentLimit: 3, // Device-specific daily limit = 3
      isActive: true,
    },
  });

  const dev2 = await prisma.smsGatewayDevice.create({
    data: {
      adminId: admin.id,
      name: "Device 2",
      gatewayScope: `local:${suffix}`,
      externalDeviceId: `dev2-${suffix}`,
      simSlot: 1,
      dailySegmentLimit: 5,
      isActive: true,
    },
  });

  const usageService = new SmsUsageService(prisma);
  const todayIst = getIstStartOfDay(new Date());
  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);

  try {
    // 1. Concurrent reservations sharing dev1 SIM 1 quota (limit=3): 5 concurrent requests of 1 segment -> exactly 3 succeed, 2 fail
    const concResults = await Promise.all(
      Array.from({ length: 5 }).map(() =>
        prisma.$transaction((tx) =>
          usageService.reserveQuotaInTx(tx, {
            adminId: admin.id,
            gatewayDeviceId: dev1.id,
            simSlot: 1,
            usageDate: todayIst,
            requiredSegments: 1,
            configuredLimit: 3,
          })
        )
      )
    );
    const allowedCount = concResults.filter((r) => r.allowed).length;
    const rejectedCount = concResults.filter((r) => !r.allowed).length;
    assert.equal(allowedCount, 3);
    assert.equal(rejectedCount, 2);

    // Independent SIM slot 2 on dev1 and dev2 SIM 1 are unaffected
    const sim2Res = await prisma.$transaction((tx) =>
      usageService.reserveQuotaInTx(tx, {
        adminId: admin.id,
        gatewayDeviceId: dev1.id,
        simSlot: 2,
        usageDate: todayIst,
        requiredSegments: 2,
        configuredLimit: 3,
      })
    );
    assert.equal(sim2Res.allowed, true);

    const dev2Res = await prisma.$transaction((tx) =>
      usageService.reserveQuotaInTx(tx, {
        adminId: admin.id,
        gatewayDeviceId: dev2.id,
        simSlot: 1,
        usageDate: todayIst,
        requiredSegments: 4,
        configuredLimit: 5,
      })
    );
    assert.equal(dev2Res.allowed, true);

    const summaryDev1Sim1 = await usageService.getUsageSummary({
      adminId: admin.id,
      gatewayDeviceId: dev1.id,
      simSlot: 1,
    });
    assert.equal(summaryDev1Sim1.configuredDailyLimit, 3);
    assert.equal(summaryDev1Sim1.reservedSegments, 3);
    assert.equal(summaryDev1Sim1.submittedSegments, 0);
    assert.equal(summaryDev1Sim1.remainingEstimatedAllowance, 0);
    assert.equal(summaryDev1Sim1.gatewayAvailable, true);
    assert.equal(summaryDev1Sim1.isEstimated, true);

    // Reset dev1 SIM 1 usage to 0 for lifecycle & worker tests
    await prisma.smsUsage.update({
      where: {
        adminId_gatewayDeviceId_simSlot_usageDate: {
          adminId: admin.id,
          gatewayDeviceId: dev1.id,
          simSlot: 1,
          usageDate: todayIst,
        },
      },
      data: { reservedSegments: 0, segmentCount: 0, failedTransmissions: 0, uncertainTransmissions: 0 },
    });

    // 2. Duplicate reservation idempotency for same attemptId
    const notifDup = await prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.MILK_COLLECTION_CREATED,
        referenceId: `ref_dup_${suffix}`,
        recipientPhone: "+919876543210",
        messageBody: "Dup test",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        status: NotificationStatus.PROCESSING,
        attemptCount: 1,
        gatewayDeviceId: dev1.id,
        idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_dup_${suffix}:${customer.id}`,
      },
    });
    const attDup = await prisma.notificationAttempt.create({
      data: {
        adminId: admin.id,
        notificationId: notifDup.id,
        attemptNumber: 1,
        gatewayDeviceId: dev1.id,
        simSlot: 1,
        status: NotificationAttemptStatus.STARTED,
      },
    });

    const d1 = await prisma.$transaction((tx) =>
      usageService.reserveQuotaInTx(tx, {
        adminId: admin.id,
        gatewayDeviceId: dev1.id,
        simSlot: 1,
        usageDate: todayIst,
        requiredSegments: 1,
        configuredLimit: 3,
        attemptId: attDup.id,
      })
    );
    const d2 = await prisma.$transaction((tx) =>
      usageService.reserveQuotaInTx(tx, {
        adminId: admin.id,
        gatewayDeviceId: dev1.id,
        simSlot: 1,
        usageDate: todayIst,
        requiredSegments: 1,
        configuredLimit: 3,
        attemptId: attDup.id,
      })
    );
    assert.equal(d1.allowed, true);
    assert.equal(d2.alreadyReserved, true);
    const afterDup = await usageService.getUsageSummary({
      adminId: admin.id,
      gatewayDeviceId: dev1.id,
      simSlot: 1,
    });
    assert.equal(afterDup.reservedSegments, 1);

    // Release attDup reservation -> reservedSegments=0, failedTransmissions=1
    await prisma.$transaction(async (tx) => {
      await usageService.releaseReservationInTx(tx, {
        attemptId: attDup.id,
        usageDate: todayIst,
        countAsFailure: true,
      });
      await tx.notificationAttempt.update({
        where: { id: attDup.id },
        data: { status: NotificationAttemptStatus.FAILED, completedAt: new Date() },
      });
    });
    const afterRel = await usageService.getUsageSummary({
      adminId: admin.id,
      gatewayDeviceId: dev1.id,
      simSlot: 1,
    });
    assert.equal(afterRel.reservedSegments, 0);
    assert.equal(afterRel.failedTransmissions, 1);

    // 3. Ambiguous timeout -> retains reservedSegments, increments uncertainTransmissions, then reconciliation commits it
    const smsConfig = loadSmsConfig({ SMS_ENABLED: "true", SMS_PROVIDER: "mock" });
    const mockProvider = new MockSmsProvider({
      mode: "timeout_after_accept",
      deviceId: dev1.externalDeviceId,
    });
    const worker = new SmsDispatchWorkerService({
      prisma,
      producer,
      provider: mockProvider,
      smsConfig,
    });
    const recWorker = new SmsReconciliationWorkerService({
      prisma,
      producer,
      provider: mockProvider,
      smsConfig,
    });

    const nAmbig = await prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.MILK_COLLECTION_CREATED,
        referenceId: `ref_amb_${suffix}`,
        recipientPhone: "+919876543210",
        messageBody: "Ambiguous reservation test",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        status: NotificationStatus.QUEUED,
        gatewayDeviceId: dev1.id,
        idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_amb_${suffix}:${customer.id}`,
      },
    });
    const corrAmbig = buildSmsCorrelationId(nAmbig.id);
    await worker.processJob({
      id: `sms-notification-${nAmbig.id}`,
      attemptsMade: 0,
      data: { notificationId: nAmbig.id, adminId: admin.id, correlationId: corrAmbig },
    } as any);

    const duringAmbig = await usageService.getUsageSummary({
      adminId: admin.id,
      gatewayDeviceId: dev1.id,
      simSlot: 1,
    });
    assert.equal(duringAmbig.reservedSegments, 1);
    assert.equal(duringAmbig.submittedSegments, 0);
    assert.equal(duringAmbig.uncertainTransmissions, 1);

    // Reconcile -> moves reservedSegments -> submittedSegments and clears uncertainTransmissions
    await recWorker.processJob({
      id: buildReconciliationJobId(nAmbig.id),
      data: { notificationId: nAmbig.id, adminId: admin.id, correlationId: corrAmbig },
    } as any);

    const afterRec = await usageService.getUsageSummary({
      adminId: admin.id,
      gatewayDeviceId: dev1.id,
      simSlot: 1,
    });
    assert.equal(afterRec.reservedSegments, 0);
    assert.equal(afterRec.submittedSegments, 1);
    assert.equal(afterRec.uncertainTransmissions, 0);

    // 4. Worker crash recovery preserves uncertain reservation
    const nCrash = await prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.MILK_COLLECTION_CREATED,
        referenceId: `ref_crash_${suffix}`,
        recipientPhone: "+919876543210",
        messageBody: "Crash reservation",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        status: NotificationStatus.PROCESSING,
        attemptCount: 1,
        gatewayDeviceId: dev1.id,
        idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_crash_${suffix}:${customer.id}`,
      },
    });
    const crashAtt = await prisma.notificationAttempt.create({
      data: {
        adminId: admin.id,
        notificationId: nCrash.id,
        attemptNumber: 1,
        gatewayDeviceId: dev1.id,
        simSlot: 1,
        reservedSegments: 1,
        reservationStatus: SmsReservationStatus.RESERVED,
        status: NotificationAttemptStatus.STARTED,
        startedAt: new Date(Date.now() - 60_000),
      },
    });
    await prisma.smsUsage.update({
      where: {
        adminId_gatewayDeviceId_simSlot_usageDate: {
          adminId: admin.id,
          gatewayDeviceId: dev1.id,
          simSlot: 1,
          usageDate: todayIst,
        },
      },
      data: { reservedSegments: { increment: 1 } },
    });

    await worker.processJob({
      id: `sms-notification-${nCrash.id}`,
      attemptsMade: 0,
      data: { notificationId: nCrash.id, adminId: admin.id, correlationId: buildSmsCorrelationId(nCrash.id) },
    } as any);

    const crashAttAfter = await prisma.notificationAttempt.findUniqueOrThrow({
      where: { id: crashAtt.id },
    });
    assert.equal(crashAttAfter.reservationStatus, SmsReservationStatus.UNCERTAIN);
    const afterCrash = await usageService.getUsageSummary({
      adminId: admin.id,
      gatewayDeviceId: dev1.id,
      simSlot: 1,
    });
    assert.equal(afterCrash.reservedSegments, 1);
    assert.equal(afterCrash.uncertainTransmissions, 1);

    // 5. Cross-IST-midnight reservation settlement (started 23:59:59 IST, settled 00:00:05 IST next day)
    const beforeMidnightUtc = new Date("2026-12-08T18:29:59.000Z"); // 23:59:59 IST on Dec 8
    const dec8Ist = getIstStartOfDay(beforeMidnightUtc);
    const nMidnight = await prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.MILK_COLLECTION_CREATED,
        referenceId: `ref_mid_${suffix}`,
        recipientPhone: "+919876543210",
        messageBody: "Midnight test",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        status: NotificationStatus.PROCESSING,
        attemptCount: 1,
        gatewayDeviceId: dev1.id,
        idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_mid_${suffix}:${customer.id}`,
      },
    });
    const attMidnight = await prisma.notificationAttempt.create({
      data: {
        adminId: admin.id,
        notificationId: nMidnight.id,
        attemptNumber: 1,
        gatewayDeviceId: dev1.id,
        simSlot: 1,
        status: NotificationAttemptStatus.STARTED,
        startedAt: beforeMidnightUtc,
      },
    });
    await prisma.$transaction((tx) =>
      usageService.reserveQuotaInTx(tx, {
        adminId: admin.id,
        gatewayDeviceId: dev1.id,
        simSlot: 1,
        usageDate: dec8Ist,
        requiredSegments: 1,
        configuredLimit: 3,
        attemptId: attMidnight.id,
      })
    );
    // Settle with next-day usageDate passed -> still settles Dec 8 row cleanly
    const dec9Ist = new Date(dec8Ist.getTime() + 24 * 60 * 60 * 1000);
    await prisma.$transaction((tx) =>
      usageService.commitReservationInTx(tx, {
        attemptId: attMidnight.id,
        usageDate: dec9Ist,
      })
    );
    const dec8Summary = await usageService.getUsageSummary({
      adminId: admin.id,
      gatewayDeviceId: dev1.id,
      simSlot: 1,
      now: beforeMidnightUtc,
    });
    assert.equal(dec8Summary.reservedSegments, 0);
    assert.equal(dec8Summary.submittedSegments, 1);

    // 6. Oversized message (requiredSegments > dailySegmentLimit) -> DEAD_LETTER instead of infinite DEFERRED_QUOTA
    const nOversized = await prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.MILK_COLLECTION_CREATED,
        referenceId: `ref_over_${suffix}`,
        recipientPhone: "+919876543210",
        messageBody: "A".repeat(500), // 4 GSM-7 segments > dev1 limit (3)
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        status: NotificationStatus.QUEUED,
        gatewayDeviceId: dev1.id,
        idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_over_${suffix}:${customer.id}`,
      },
    });
    await assert.rejects(
      () =>
        worker.processJob({
          id: `sms-notification-${nOversized.id}`,
          attemptsMade: 0,
          data: { notificationId: nOversized.id, adminId: admin.id, correlationId: buildSmsCorrelationId(nOversized.id) },
        } as any),
      (err: unknown) => err instanceof UnrecoverableError
    );
    const nOversizedAfter = await prisma.notification.findUniqueOrThrow({ where: { id: nOversized.id } });
    assert.equal(nOversizedAfter.status, NotificationStatus.DEAD_LETTER);
    assert.equal(nOversizedAfter.lastErrorCode, "QUOTA_LIMIT_TOO_SMALL");
  } finally {
    await producer.close();
    await prisma.notificationAttempt.deleteMany({ where: { adminId: admin.id } });
    await prisma.notification.deleteMany({ where: { adminId: admin.id } });
    await prisma.smsUsage.deleteMany({ where: { adminId: admin.id } });
    await prisma.smsGatewayDevice.deleteMany({ where: { adminId: admin.id } });
    await prisma.customerNotificationPreference.deleteMany({ where: { adminId: admin.id } });
    await prisma.notificationSettings.deleteMany({ where: { adminId: admin.id } });
    await prisma.customer.deleteMany({ where: { adminId: admin.id } });
    await prisma.admin.deleteMany({ where: { id: admin.id } });
  }
});

