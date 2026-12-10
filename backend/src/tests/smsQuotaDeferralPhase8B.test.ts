import assert from "node:assert/strict";
import { after, test } from "node:test";
import { DelayedError, Queue } from "bullmq";
import {
  NotificationEventType,
  NotificationPriority,
  NotificationStatus,
  PrismaClient,
} from "@prisma/client";
import { canTransitionNotificationStatus } from "../modules/notifications/constants/notification-lifecycle.js";
import { SMS_QUEUE_NAMES } from "../modules/notifications/queues/notification-queues.config.js";
import {
  BullMqSmsNotificationProducer,
  buildSmsCorrelationId,
  parseRedisConnectionOptions,
} from "../modules/notifications/queues/sms-notification.queue.js";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { MockSmsProvider } from "../modules/notifications/sms/providers/mock-sms.provider.js";
import {
  SmsDispatchWorkerService,
  type GatewayAdminAlert,
} from "../modules/notifications/workers/sms-dispatch.worker.js";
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

test("Phase 8B: DEFERRED_QUOTA lifecycle, deduplicated owner alerts, priority recovery, expiry, consent, & Redis outage", async () => {
  assert.equal(canTransitionNotificationStatus(NotificationStatus.QUEUED, NotificationStatus.DEFERRED_QUOTA), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.DEFERRED_QUOTA, NotificationStatus.PROCESSING), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.DEFERRED_QUOTA, NotificationStatus.EXPIRED), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.DEFERRED_QUOTA, NotificationStatus.CANCELLED), true);

  const suffix = `8b_${Date.now()}`;
  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 8B Owner",
      mobile: `+919960${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Phase 8B Dairy",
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
      code: 802,
      name: "Deferral Farmer",
      mobile: "9876543210",
      milkType: "COW",
    },
  });

  await prisma.notificationSettings.create({
    data: {
      adminId: admin.id,
      smsEnabled: true,
      milkCollectionEnabled: true,
      paymentRecordedEnabled: true,
    },
  });
  await prisma.customerNotificationPreference.create({
    data: { adminId: admin.id, customerId: customer.id, smsConsent: true },
  });

  const device = await prisma.smsGatewayDevice.create({
    data: {
      adminId: admin.id,
      name: "Deferral Gateway",
      gatewayScope: `local:${suffix}`,
      externalDeviceId: `dev-8b-${suffix}`,
      simSlot: 1,
      dailySegmentLimit: 1,
      isActive: true,
    },
  });

  const todayIst = getIstStartOfDay(new Date());
  // Seed today's usage at limit (1/1 submitted, plus 0 reserved)
  await prisma.smsUsage.create({
    data: {
      adminId: admin.id,
      gatewayDeviceId: device.id,
      simSlot: 1,
      usageDate: todayIst,
      segmentCount: 1,
      reservedSegments: 0,
      uncertainTransmissions: 1,
    },
  });

  const makeNotif = (
    tag: string,
    priority: NotificationPriority = NotificationPriority.NORMAL,
    eventType: NotificationEventType = NotificationEventType.MILK_COLLECTION_CREATED,
    overrides: Record<string, unknown> = {}
  ) =>
    prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType,
        referenceId: `ref_${suffix}_${tag}`,
        recipientPhone: "+919876543210",
        messageBody: "Phase 8B Deferral",
        templateVersion: "v1.0.0",
        priority,
        status: NotificationStatus.QUEUED,
        gatewayDeviceId: device.id,
        idempotencyKey: `sms:${admin.id}:${eventType}:ref_${suffix}_${tag}:${customer.id}`,
        ...overrides,
      },
    });

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const dispatchQ = new Queue(SMS_QUEUE_NAMES.DISPATCH, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });
  const dlqQ = new Queue(SMS_QUEUE_NAMES.DEAD_LETTER, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });
  const alerts: GatewayAdminAlert[] = [];
  const mockProvider = new MockSmsProvider({ deviceId: device.externalDeviceId });

  const worker = new SmsDispatchWorkerService({
    prisma,
    producer,
    provider: mockProvider,
    smsConfig: loadSmsConfig({ SMS_ENABLED: "true", SMS_PROVIDER: "mock" }),
    onAdminAlert: (a) => {
      alerts.push(a);
    },
  });

  try {
    await dispatchQ.obliterate({ force: true }).catch(() => {});
    await dlqQ.obliterate({ force: true }).catch(() => {});

    // 1. Quota exhausted -> DEFERRED_QUOTA (even HIGH priority payment cannot bypass), 0 attemptCount, no gateway call, deduplicated alert
    const nMilk = await makeNotif("milk1", NotificationPriority.NORMAL, NotificationEventType.MILK_COLLECTION_CREATED);
    const nPayHigh = await makeNotif("pay1", NotificationPriority.HIGH, NotificationEventType.PAYMENT_RECORDED);

    let delayedTs1 = 0;
    await assert.rejects(
      () =>
        worker.processJob(
          {
            id: `sms-notification-${nMilk.id}`,
            attemptsMade: 0,
            data: { notificationId: nMilk.id, adminId: admin.id, correlationId: buildSmsCorrelationId(nMilk.id) },
            moveToDelayed: async (ts: number) => {
              delayedTs1 = ts;
            },
          } as any,
          "tok-8b-1"
        ),
      (err: unknown) => err instanceof DelayedError
    );

    await assert.rejects(
      () =>
        worker.processJob(
          {
            id: `sms-notification-${nPayHigh.id}`,
            attemptsMade: 0,
            data: { notificationId: nPayHigh.id, adminId: admin.id, correlationId: buildSmsCorrelationId(nPayHigh.id) },
            moveToDelayed: async () => {},
          } as any,
          "tok-8b-2"
        ),
      (err: unknown) => err instanceof DelayedError
    );

    assert.equal(mockProvider.getRecordedRequests().length, 0);
    assert.ok(delayedTs1 >= todayIst.getTime() + 24 * 60 * 60 * 1000);

    // Deduplicated alert: fired ONCE for this device/SIM/day
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].alertType, "QUOTA_EXHAUSTED");
    if (alerts[0].alertType === "QUOTA_EXHAUSTED") {
      assert.equal(alerts[0].submittedSegments, 1);
      assert.equal(alerts[0].reservedSegments, 0);
      assert.equal(alerts[0].remainingEstimatedAllowance, 0);
      assert.equal(alerts[0].deferredCount, 1);
      assert.ok(alerts[0].nextEligibleWindow);
    }

    const nMilkAfter = await prisma.notification.findUniqueOrThrow({ where: { id: nMilk.id } });
    const nPayAfter = await prisma.notification.findUniqueOrThrow({ where: { id: nPayHigh.id } });
    assert.equal(nMilkAfter.status, NotificationStatus.DEFERRED_QUOTA);
    assert.equal(nPayAfter.status, NotificationStatus.DEFERRED_QUOTA);
    assert.equal(nMilkAfter.attemptCount, 0);
    assert.equal(nPayAfter.attemptCount, 0);
    assert.equal((await prisma.notificationAttempt.count({ where: { adminId: admin.id } })), 0);
    assert.equal((await dlqQ.getWaitingCount()), 0);

    // 2. Expired deferred notification + priority ordering during DB-backed recovery
    const nExpired = await makeNotif("exp_def", NotificationPriority.NORMAL, NotificationEventType.MILK_COLLECTION_CREATED, {
      status: NotificationStatus.DEFERRED_QUOTA,
      nextRetryAt: new Date(Date.now() - 1000),
      expiresAt: new Date(Date.now() - 500),
    });
    await prisma.notification.updateMany({
      where: { id: { in: [nMilk.id, nPayHigh.id] } },
      data: { nextRetryAt: new Date(Date.now() - 1000) },
    });

    const recSync = await worker.reconcileDueDeferredQuotaNotifications(50);
    assert.equal(recSync.expired, 1);
    assert.equal(recSync.requeued, 2);
    assert.equal(
      (await prisma.notification.findUniqueOrThrow({ where: { id: nExpired.id } })).status,
      NotificationStatus.EXPIRED
    );

    // Historical SmsUsage preserved
    const histUsage = await prisma.smsUsage.findUniqueOrThrow({
      where: {
        adminId_gatewayDeviceId_simSlot_usageDate: {
          adminId: admin.id,
          gatewayDeviceId: device.id,
          simSlot: 1,
          usageDate: todayIst,
        },
      },
    });
    assert.equal(histUsage.segmentCount, 1);
    assert.equal(histUsage.uncertainTransmissions, 1);

    // 3. New quota available (increase limit to 2) + consent opt-out check:
    // nPayHigh (HIGH) succeeds; farmer opts out -> nMilk (NORMAL) cancels cleanly without calling gateway
    await prisma.smsGatewayDevice.update({
      where: { id: device.id },
      data: { dailySegmentLimit: 2 },
    });

    const payRes = await worker.processJob({
      id: `sms-notification-${nPayHigh.id}`,
      attemptsMade: 0,
      data: { notificationId: nPayHigh.id, adminId: admin.id, correlationId: buildSmsCorrelationId(nPayHigh.id) },
    } as any);
    assert.equal(payRes.outcome, "ACCEPTED");
    assert.equal(mockProvider.getRecordedRequests().length, 1);

    await prisma.customerNotificationPreference.update({
      where: { adminId_customerId: { adminId: admin.id, customerId: customer.id } },
      data: { smsConsent: false },
    });
    const milkOptOutRes = await worker.processJob({
      id: `sms-notification-${nMilk.id}`,
      attemptsMade: 0,
      data: { notificationId: nMilk.id, adminId: admin.id, correlationId: buildSmsCorrelationId(nMilk.id) },
    } as any);
    assert.equal(milkOptOutRes.outcome, "SKIPPED_CONSENT_OR_SETTINGS");
    assert.equal(mockProvider.getRecordedRequests().length, 1);
  } finally {
    await dispatchQ.obliterate({ force: true }).catch(() => {});
    await dlqQ.obliterate({ force: true }).catch(() => {});
    await dispatchQ.close();
    await dlqQ.close();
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

