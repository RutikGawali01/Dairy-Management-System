import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { Queue } from "bullmq";
import {
  NotificationAttemptStatus,
  NotificationOutboxStatus,
  NotificationStatus,
  PrismaClient,
} from "@prisma/client";
import { type OutboxConfig } from "../modules/notifications/config/outbox.config.js";
import { NOTIFICATION_EVENTS } from "../modules/notifications/constants/notification-events.js";
import {
  BullMqSmsNotificationProducer,
  buildSmsCorrelationId,
  buildSmsNotificationJobId,
  parseRedisConnectionOptions,
  SMS_NOTIFICATION_QUEUE_NAME,
} from "../modules/notifications/queues/sms-notification.queue.js";
import { notificationIntentService } from "../modules/notifications/services/notification-intent.service.js";
import { OutboxDispatcherService } from "../modules/notifications/services/outbox-dispatcher.service.js";
import { OutboxReconciliationService } from "../modules/notifications/services/outbox-reconciliation.service.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test?schema=public";
const TEST_REDIS_URL =
  process.env.TEST_REDIS_URL || "redis://127.0.0.1:6389";

if (TEST_DB_URL.includes("supabase")) {
  throw new Error("Refusing to run Phase 4C tests against Supabase/production DB");
}

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

const TEST_CONFIG: OutboxConfig = {
  enabled: true,
  batchSize: 50,
  pollIntervalMs: 500,
  leaseDurationMs: 10_000,
  retryBaseDelayMs: 1_000,
  retryMaxDelayMs: 8_000,
  redisOperationTimeoutMs: 3_000,
  reconciliationIntervalMs: 60_000,
  reconciliationBatchSize: 100,
};

const RUN_TAG = `p4c_${Date.now()}`;
let adminId = "";
let customerId = "";
let inspectQueue: Queue;

async function cleanupFixtures() {
  if (!adminId) return;
  await prisma.notificationOutbox.deleteMany({ where: { adminId } });
  await prisma.notificationAttempt.deleteMany({ where: { adminId } });
  await prisma.notification.deleteMany({ where: { adminId } });
  await prisma.smsUsage.deleteMany({ where: { adminId } });
  await prisma.customer.deleteMany({ where: { adminId } });
  await prisma.admin.deleteMany({ where: { id: adminId } });
}

async function createPersistedNotification(suffix: string, expiresAt?: Date | null) {
  return prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId,
      customerId,
      eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
      referenceId: `${RUN_TAG}_${suffix}`,
      recipientPhone: "9876544444",
      payload: {
        dairyName: "Sahyadri Dairy",
        collectionDate: "2026-12-10",
        shift: "MORNING",
        quantity: "10",
        fat: "4.0",
        rate: "35",
        totalAmount: "350",
      },
      expiresAt: expiresAt ?? null,
    })
  );
}

before(async () => {
  await prisma.$connect();
  // Ensure isolated test DB starts clean from any prior interrupted test runs
  await prisma.notificationOutbox.deleteMany({});
  await prisma.notificationAttempt.deleteMany({});
  await prisma.notification.deleteMany({});
  inspectQueue = new Queue(SMS_NOTIFICATION_QUEUE_NAME, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });
  await inspectQueue.obliterate({ force: true });

  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 4C Owner",
      mobile: `+919300${RUN_TAG.slice(-6)}1`,
      password: "hashed-password",
      dairyName: "Sahyadri Dairy",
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
  adminId = admin.id;

  const customer = await prisma.customer.create({
    data: {
      adminId,
      code: 401,
      name: "Phase 4C Farmer",
      mobile: "9876544444",
      milkType: "COW",
    },
  });
  customerId = customer.id;
});

after(async () => {
  await cleanupFixtures();
  await prisma.$disconnect();
  if (inspectQueue) {
    await inspectQueue.obliterate({ force: true }).catch(() => {});
    await inspectQueue.close();
  }
});

test("Crash & restart recovery: before publish, after claim, after Redis ack (timeout/crash before PG update)", async () => {
  // 1. Crash before publishing (PENDING)
  const c1 = await createPersistedNotification("crash_before_pub");
  // 2. Crash after claiming (expired lease)
  const c2 = await createPersistedNotification("crash_after_claim");
  await prisma.notificationOutbox.update({
    where: { id: c2.outboxId! },
    data: {
      claimToken: "crashed-owner",
      claimedAt: new Date(Date.now() - 30_000),
      leaseExpiresAt: new Date(Date.now() - 5_000),
    },
  });
  // 3. Redis accepted job, backend timed out / crashed before updating PG
  const c3 = await createPersistedNotification("crash_after_ack");
  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  await producer.enqueue({ notificationId: c3.notificationId, adminId });
  await prisma.notificationOutbox.update({
    where: { id: c3.outboxId! },
    data: {
      status: NotificationOutboxStatus.FAILED,
      publishAttemptCount: 1,
      nextRetryAt: new Date(Date.now() - 1000),
      claimToken: null,
      leaseExpiresAt: null,
    },
  });

  try {
    // Simulated restart: fresh dispatcher recovers all 3
    const restartedDispatcher = new OutboxDispatcherService({
      prisma,
      producer,
      config: TEST_CONFIG,
    });
    const cycle = await restartedDispatcher.runOnce();
    assert.equal(cycle.published, 3);

    for (const id of [c1.notificationId, c2.notificationId, c3.notificationId]) {
      const notif = await prisma.notification.findUniqueOrThrow({ where: { id } });
      assert.equal(notif.status, NotificationStatus.QUEUED);
      assert.equal(notif.attemptCount, 0);
      assert.ok(await inspectQueue.getJob(buildSmsNotificationJobId(id)));
    }
  } finally {
    await producer.close();
  }
});

test("Redis lost-job reconciliation: recreates missing job, skips existing, handles lookup failure, preserves scope", async () => {
  let fetchCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    fetchCalls++;
    throw new Error("Unexpected outbound network call");
  }) as typeof fetch;

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  try {
    const item = await createPersistedNotification("lost_job");
    const dispatcher = new OutboxDispatcherService({
      prisma,
      producer,
      config: TEST_CONFIG,
    });
    await dispatcher.runOnce();

    const jobId = buildSmsNotificationJobId(item.notificationId);
    const jobBefore = await inspectQueue.getJob(jobId);
    assert.ok(jobBefore);

    // Simulate Redis restart/eviction losing the job
    await jobBefore.remove();
    assert.equal(await inspectQueue.getJob(jobId), undefined);

    // Redis lookup failure (closed port) must NOT trigger false recreation
    const badProducer = new BullMqSmsNotificationProducer("redis://127.0.0.1:6399");
    try {
      const badReconciler = new OutboxReconciliationService({
        prisma,
        producer: badProducer,
        config: { ...TEST_CONFIG, redisOperationTimeoutMs: 600 },
      });
      const failCycle = await badReconciler.runOnce();
      assert.ok(failCycle.lookupFailed >= 1);
      assert.equal(failCycle.recreated, 0);
    } finally {
      await badProducer.close();
    }

    // Healthy reconciler recreates the missing job
    const reconciler = new OutboxReconciliationService({
      prisma,
      producer,
      config: TEST_CONFIG,
    });
    const recCycle1 = await reconciler.runOnce();
    assert.equal(recCycle1.recreated, 1);

    const recreatedJob = await inspectQueue.getJob(jobId);
    assert.ok(recreatedJob);
    assert.deepEqual(recreatedJob.data, {
      notificationId: item.notificationId,
      adminId,
      correlationId: buildSmsCorrelationId(item.notificationId),
    });

    // Repeated reconciliation is idempotent (alreadyExists, recreated = 0)
    const recCycle2 = await reconciler.runOnce();
    assert.equal(recCycle2.recreated, 0);
    assert.ok(recCycle2.alreadyExists >= 1);

    // Scope isolation assertions
    assert.equal(fetchCalls, 0);
    assert.equal(
      await prisma.notificationAttempt.count({
        where: { notificationId: item.notificationId },
      }),
      0
    );
    assert.equal(await prisma.smsUsage.count({ where: { adminId } }), 0);
    const notif = await prisma.notification.findUniqueOrThrow({
      where: { id: item.notificationId },
    });
    assert.equal(notif.gatewayMessageId, null);
  } finally {
    globalThis.fetch = origFetch;
    await producer.close();
  }
});

test("Reconciliation eligibility: excludes attempts, terminal/advanced/ambiguous states, expired, and gatewayMessageId", async () => {
  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const dispatcher = new OutboxDispatcherService({
    prisma,
    producer,
    config: TEST_CONFIG,
  });

  try {
    const withAttempt = await createPersistedNotification("elig_attempt");
    const processing = await createPersistedNotification("elig_processing");
    const sent = await createPersistedNotification("elig_sent");
    const delivered = await createPersistedNotification("elig_delivered");
    const unknownOutcome = await createPersistedNotification("elig_unknown");
    const failed = await createPersistedNotification("elig_failed");
    const deadLetter = await createPersistedNotification("elig_dlq");
    const cancelled = await createPersistedNotification("elig_cancelled");
    const withGwId = await createPersistedNotification("elig_gwid");

    await dispatcher.runOnce();

    // Remove all their Redis jobs so ONLY eligibility rules prevent recreation
    for (const x of [
      withAttempt,
      processing,
      sent,
      delivered,
      unknownOutcome,
      failed,
      deadLetter,
      cancelled,
      withGwId,
    ]) {
      const j = await inspectQueue.getJob(buildSmsNotificationJobId(x.notificationId));
      if (j) await j.remove();
    }

    await prisma.notificationAttempt.create({
      data: {
        adminId,
        notificationId: withAttempt.notificationId,
        attemptNumber: 1,
        status: NotificationAttemptStatus.STARTED,
      },
    });
    await prisma.notification.update({
      where: { id: processing.notificationId },
      data: { status: NotificationStatus.PROCESSING },
    });
    await prisma.notification.update({
      where: { id: sent.notificationId },
      data: { status: NotificationStatus.SENT, sentAt: new Date() },
    });
    await prisma.notification.update({
      where: { id: delivered.notificationId },
      data: { status: NotificationStatus.DELIVERED, deliveredAt: new Date() },
    });
    await prisma.notification.update({
      where: { id: unknownOutcome.notificationId },
      data: { status: NotificationStatus.UNKNOWN_OUTCOME },
    });
    await prisma.notification.update({
      where: { id: failed.notificationId },
      data: { status: NotificationStatus.FAILED },
    });
    await prisma.notification.update({
      where: { id: deadLetter.notificationId },
      data: { status: NotificationStatus.DEAD_LETTER },
    });
    await prisma.notification.update({
      where: { id: cancelled.notificationId },
      data: { status: NotificationStatus.CANCELLED },
    });
    // Manually test gatewayMessageId exclusion (without device, using acceptedAt timestamp)
    await prisma.notification.update({
      where: { id: withGwId.notificationId },
      data: { acceptedAt: new Date() },
    });

    const reconciler = new OutboxReconciliationService({
      prisma,
      producer,
      config: TEST_CONFIG,
    });
    const res = await reconciler.runOnce();
    assert.equal(res.recreated, 0);
  } finally {
    await producer.close();
  }
});

test("Reconciliation pagination: cursor advances without starving later records", async () => {
  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const dispatcher = new OutboxDispatcherService({
    prisma,
    producer,
    config: TEST_CONFIG,
  });

  try {
    const items = [];
    for (let i = 0; i < 5; i++) {
      items.push(await createPersistedNotification(`page_${i}`));
    }
    await dispatcher.runOnce();

    // Remove all 5 jobs from Redis
    for (const item of items) {
      const j = await inspectQueue.getJob(buildSmsNotificationJobId(item.notificationId));
      if (j) await j.remove();
    }

    const reconciler = new OutboxReconciliationService({
      prisma,
      producer,
      config: { ...TEST_CONFIG, reconciliationBatchSize: 2 },
    });

    let totalRecreated = 0;
    let cycles = 0;
    do {
      const cycle = await reconciler.runOnce();
      totalRecreated += cycle.recreated;
      cycles++;
    } while (reconciler.getCursor() !== null);

    assert.ok(cycles >= 3);
    assert.equal(totalRecreated, 5);
    assert.equal(reconciler.getCursor(), null);
  } finally {
    await producer.close();
  }
});

