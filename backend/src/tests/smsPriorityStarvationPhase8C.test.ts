import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Queue, Worker } from "bullmq";
import {
  NotificationEventType,
  NotificationPriority,
  NotificationStatus,
  PrismaClient,
} from "@prisma/client";
import { loadOutboxConfig } from "../modules/notifications/config/outbox.config.js";
import { SMS_QUEUE_NAMES } from "../modules/notifications/queues/notification-queues.config.js";
import {
  BullMqSmsNotificationProducer,
  buildSmsNotificationJobId,
  parseRedisConnectionOptions,
  type SmsJobData,
} from "../modules/notifications/queues/sms-notification.queue.js";
import { DlqRecoveryService } from "../modules/notifications/services/dlq-recovery.service.js";
import { OutboxDispatcherService } from "../modules/notifications/services/outbox-dispatcher.service.js";
import { OutboxReconciliationService } from "../modules/notifications/services/outbox-reconciliation.service.js";
import {
  EVENT_BULLMQ_PRIORITIES,
  computeEffectiveBullMqPriority,
  resolveBaseBullMqPriority,
} from "../modules/notifications/utils/sms-priority.strategy.js";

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

test("Phase 8C: approved BullMQ priority mapping, >=1 floor, and bounded starvation-prevention aging", () => {
  assert.equal(EVENT_BULLMQ_PRIORITIES.PAYMENT_REVERSED, 1);
  assert.equal(EVENT_BULLMQ_PRIORITIES.PAYMENT_RECORDED, 2);
  assert.equal(EVENT_BULLMQ_PRIORITIES.ADVANCE_ISSUED, 3);
  assert.equal(EVENT_BULLMQ_PRIORITIES.ADVANCE_REPAID, 3);
  assert.equal(EVENT_BULLMQ_PRIORITIES.BILL_SETTLED, 4);
  assert.equal(EVENT_BULLMQ_PRIORITIES.MILK_COLLECTION_CORRECTED, 5);
  assert.equal(EVENT_BULLMQ_PRIORITIES.FEED_SALE_CREATED, 6);
  assert.equal(EVENT_BULLMQ_PRIORITIES.MILK_COLLECTION_CREATED, 7);
  assert.equal(EVENT_BULLMQ_PRIORITIES.DAILY_MILK_SUMMARY, 8);

  // MILK_COLLECTION_REVERSED falls back conservatively without priority 0
  const revPriority = resolveBaseBullMqPriority(
    NotificationEventType.MILK_COLLECTION_REVERSED,
    NotificationPriority.HIGH
  );
  assert.ok(revPriority >= 1);

  // Bounded aging: MILK_COLLECTION_CREATED (7) ages down to 1 after 12+ minutes, never 0
  const baseCreatedAt = new Date("2026-12-11T00:00:00.000Z");
  const agingConfig = { agingStepMs: 120_000, maxAgeBoost: 6 };

  assert.equal(
    computeEffectiveBullMqPriority({
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      createdAt: baseCreatedAt,
      now: new Date(baseCreatedAt.getTime()),
      agingConfig,
    }),
    7
  );
  assert.equal(
    computeEffectiveBullMqPriority({
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      createdAt: baseCreatedAt,
      now: new Date(baseCreatedAt.getTime() + 10 * 60_000), // 10m -> boost 5 -> priority 2
      agingConfig,
    }),
    2
  );
  assert.equal(
    computeEffectiveBullMqPriority({
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      createdAt: baseCreatedAt,
      now: new Date(baseCreatedAt.getTime() + 60 * 60_000), // capped at 1, never 0
      agingConfig,
    }),
    1
  );
});

test("Phase 8C: real BullMQ priority ordering and priority preservation across outbox, reconciliation, & manual retry", async () => {
  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const dispatchQ = new Queue<SmsJobData>(SMS_QUEUE_NAMES.DISPATCH, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });

  const suffix = `8c_${Date.now()}`;
  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 8C Owner",
      mobile: `+919970${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Phase 8C Dairy",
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
      code: 803,
      name: "Priority Farmer",
      mobile: "9876543210",
      milkType: "COW",
    },
  });
  await prisma.notificationSettings.create({
    data: {
      adminId: admin.id,
      smsEnabled: true,
      milkCollectionEnabled: true,
      billSettledEnabled: true,
      paymentRecordedEnabled: true,
    },
  });
  await prisma.customerNotificationPreference.create({
    data: { adminId: admin.id, customerId: customer.id, smsConsent: true },
  });

  try {
    await dispatchQ.obliterate({ force: true }).catch(() => {});

    // 1. Real BullMQ priority ordering: enqueue low -> high while no worker is active, then drain
    await producer.enqueue({
      notificationId: `n-daily-${suffix}`,
      adminId: admin.id,
      priority: computeEffectiveBullMqPriority({ eventType: NotificationEventType.DAILY_MILK_SUMMARY }),
    });
    await producer.enqueue({
      notificationId: `n-milk-${suffix}`,
      adminId: admin.id,
      priority: computeEffectiveBullMqPriority({ eventType: NotificationEventType.MILK_COLLECTION_CREATED }),
    });
    await producer.enqueue({
      notificationId: `n-adv-${suffix}`,
      adminId: admin.id,
      priority: computeEffectiveBullMqPriority({ eventType: NotificationEventType.ADVANCE_ISSUED }),
    });
    await producer.enqueue({
      notificationId: `n-payrev-${suffix}`,
      adminId: admin.id,
      priority: computeEffectiveBullMqPriority({ eventType: NotificationEventType.PAYMENT_REVERSED }),
    });

    const processedOrder: string[] = [];
    let resolveDone!: () => void;
    const allDone = new Promise<void>((r) => {
      resolveDone = r;
    });

    const worker = new Worker<SmsJobData>(
      SMS_QUEUE_NAMES.DISPATCH,
      async (job) => {
        processedOrder.push(job.data.notificationId);
        if (processedOrder.length === 4) resolveDone();
        return { ok: true };
      },
      { connection: parseRedisConnectionOptions(TEST_REDIS_URL), concurrency: 1 }
    );
    await allDone;
    await worker.close();

    assert.deepEqual(processedOrder, [
      `n-payrev-${suffix}`,
      `n-adv-${suffix}`,
      `n-milk-${suffix}`,
      `n-daily-${suffix}`,
    ]);

    await dispatchQ.obliterate({ force: true }).catch(() => {});

    // 2. Outbox publication preserves event BullMQ priority (PAYMENT_RECORDED -> 2)
    const nOutbox = await prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.PAYMENT_RECORDED,
        referenceId: `ref_out_${suffix}`,
        recipientPhone: "+919876543210",
        messageBody: "Payment Rs.500",
        templateVersion: "v1.0.0",
        priority: NotificationPriority.HIGH,
        status: NotificationStatus.PENDING,
        idempotencyKey: `sms:${admin.id}:PAYMENT_RECORDED:ref_out_${suffix}:${customer.id}`,
      },
    });
    await prisma.notificationOutbox.create({
      data: { adminId: admin.id, notificationId: nOutbox.id, status: "PENDING" },
    });

    const dispatcher = new OutboxDispatcherService({
      prisma,
      producer,
      config: loadOutboxConfig(),
    });
    await dispatcher.runOnce();
    const outboxJob = await dispatchQ.getJob(buildSmsNotificationJobId(nOutbox.id));
    assert.ok(outboxJob);
    assert.equal(outboxJob.opts.priority, 2);

    // 3. Lost-job reconciliation preserves event BullMQ priority
    await outboxJob.remove();
    const reconciler = new OutboxReconciliationService({
      prisma,
      producer,
      config: loadOutboxConfig(),
    });
    await reconciler.runOnce();
    const recJob = await dispatchQ.getJob(buildSmsNotificationJobId(nOutbox.id));
    assert.ok(recJob);
    assert.equal(recJob.opts.priority, 2);

    // 4. Manual retry preserves event BullMQ priority (BILL_SETTLED -> 4)
    const nDlq = await prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.BILL_SETTLED,
        referenceId: `ref_dlq_${suffix}`,
        recipientPhone: "+919876543210",
        messageBody: "Bill settled",
        templateVersion: "v1.0.0",
        priority: NotificationPriority.HIGH,
        status: NotificationStatus.DEAD_LETTER,
        attemptCount: 3,
        maxAttempts: 3,
        failedAt: new Date(),
        idempotencyKey: `sms:${admin.id}:BILL_SETTLED:ref_dlq_${suffix}:${customer.id}`,
      },
    });
    const dlqService = new DlqRecoveryService(prisma, producer);
    await dlqService.retryFailedNotification({
      adminId: admin.id,
      actorRole: "ADMIN",
      notificationId: nDlq.id,
    });
    const manualJob = await dispatchQ.getJob(buildSmsNotificationJobId(nDlq.id));
    assert.ok(manualJob);
    assert.equal(manualJob.opts.priority, 4);

    // 5. Starvation prevention on ALREADY-WAITING BullMQ job via ageWaitingDispatchJobs()
    await dispatchQ.obliterate({ force: true }).catch(() => {});
    const oldCreatedAt = new Date(Date.now() - 20 * 60_000); // 20 mins old -> ages 7 -> 1
    const nOldMilk = await prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.MILK_COLLECTION_CREATED,
        referenceId: `ref_old_milk_${suffix}`,
        recipientPhone: "+919876543210",
        messageBody: "Old milk notification",
        templateVersion: "v1.0.0",
        priority: NotificationPriority.NORMAL,
        status: NotificationStatus.QUEUED,
        createdAt: oldCreatedAt,
        idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_old_milk_${suffix}:${customer.id}`,
      },
    });
    const nFreshPay = await prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.PAYMENT_RECORDED,
        referenceId: `ref_fresh_pay_${suffix}`,
        recipientPhone: "+919876543210",
        messageBody: "Fresh payment",
        templateVersion: "v1.0.0",
        priority: NotificationPriority.HIGH,
        status: NotificationStatus.QUEUED,
        idempotencyKey: `sms:${admin.id}:PAYMENT_RECORDED:ref_fresh_pay_${suffix}:${customer.id}`,
      },
    });

    await producer.enqueue({
      notificationId: nOldMilk.id,
      adminId: admin.id,
      priority: 7,
    });
    await producer.enqueue({
      notificationId: nFreshPay.id,
      adminId: admin.id,
      priority: 2,
    });

    const agedRes = await reconciler.ageWaitingDispatchJobs(100);
    assert.ok(agedRes.reprioritized >= 1);

    const drainedOrder: string[] = [];
    let resolveDrain!: () => void;
    const drainDone = new Promise<void>((r) => {
      resolveDrain = r;
    });
    const drainWorker = new Worker<SmsJobData>(
      SMS_QUEUE_NAMES.DISPATCH,
      async (job) => {
        drainedOrder.push(job.data.notificationId);
        if (drainedOrder.length === 2) resolveDrain();
        return { ok: true };
      },
      { connection: parseRedisConnectionOptions(TEST_REDIS_URL), concurrency: 1 }
    );
    await drainDone;
    await drainWorker.close();
    assert.deepEqual(drainedOrder, [nOldMilk.id, nFreshPay.id]);
  } finally {
    await dispatchQ.obliterate({ force: true }).catch(() => {});
    await dispatchQ.close();
    await producer.close();
    await prisma.notificationOutbox.deleteMany({ where: { adminId: admin.id } });
    await prisma.notification.deleteMany({ where: { adminId: admin.id } });
    await prisma.customerNotificationPreference.deleteMany({ where: { adminId: admin.id } });
    await prisma.notificationSettings.deleteMany({ where: { adminId: admin.id } });
    await prisma.customer.deleteMany({ where: { adminId: admin.id } });
    await prisma.admin.deleteMany({ where: { id: admin.id } });
  }
});

