import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { Queue } from "bullmq";
import {
  NotificationOutboxStatus,
  NotificationStatus,
  PrismaClient,
} from "@prisma/client";
import {
  calculateOutboxBackoffDelayMs,
  loadOutboxConfig,
  type OutboxConfig,
} from "../modules/notifications/config/outbox.config.js";
import {
  BullMqSmsNotificationProducer,
  buildSmsCorrelationId,
  buildSmsNotificationJobId,
  parseRedisConnectionOptions,
  SMS_NOTIFICATION_QUEUE_NAME,
  type NotificationQueueProducer,
} from "../modules/notifications/queues/sms-notification.queue.js";
import { NOTIFICATION_EVENTS } from "../modules/notifications/constants/notification-events.js";
import { notificationIntentService } from "../modules/notifications/services/notification-intent.service.js";
import { OutboxDispatcherService } from "../modules/notifications/services/outbox-dispatcher.service.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test?schema=public";
const TEST_REDIS_URL =
  process.env.TEST_REDIS_URL || "redis://127.0.0.1:6389";

if (TEST_DB_URL.includes("supabase")) {
  throw new Error("Refusing to run Phase 4B tests against Supabase/production DB");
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

const RUN_TAG = `p4b_${Date.now()}`;
let adminId = "";
let customerId = "";
let inspectQueue: Queue;

async function cleanupFixtures() {
  if (!adminId) return;
  await prisma.notificationOutbox.deleteMany({ where: { adminId } });
  await prisma.notificationAttempt.deleteMany({ where: { adminId } });
  await prisma.notification.deleteMany({ where: { adminId } });
  await prisma.customer.deleteMany({ where: { adminId } });
  await prisma.admin.deleteMany({ where: { id: adminId } });
}

async function createTestNotification(refSuffix: string, options?: {
  priority?: "NORMAL" | "HIGH";
  expiresAt?: Date | null;
}) {
  const eventType =
    options?.priority === "HIGH"
      ? NOTIFICATION_EVENTS.ADVANCE_ISSUED
      : NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED;

  const payload =
    eventType === NOTIFICATION_EVENTS.ADVANCE_ISSUED
      ? {
          dairyName: "Sahyadri Dairy",
          advanceAmount: "1000",
          outstandingBalance: "1000",
          transactionDate: "2026-12-10",
        }
      : {
          dairyName: "Sahyadri Dairy",
          collectionDate: "2026-12-10",
          shift: "MORNING" as const,
          quantity: "10",
          fat: "4.0",
          rate: "35",
          totalAmount: "350",
        };

  return prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId,
      customerId,
      eventType: eventType as any,
      referenceId: `${RUN_TAG}_${refSuffix}`,
      recipientPhone: "9876533333",
      payload: payload as any,
      expiresAt: options?.expiresAt ?? null,
    })
  );
}

before(async () => {
  await prisma.$connect();
  inspectQueue = new Queue(SMS_NOTIFICATION_QUEUE_NAME, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });
  await inspectQueue.obliterate({ force: true });

  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 4B Owner",
      mobile: `+919200${RUN_TAG.slice(-6)}1`,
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
      code: 301,
      name: "Phase 4B Farmer",
      mobile: "9876533333",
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

test("Outbox config: disabled by default, validates bounds and backoff", () => {
  const def = loadOutboxConfig({});
  assert.equal(def.enabled, false);
  assert.equal(def.batchSize, 50);

  assert.throws(() =>
    loadOutboxConfig({
      OUTBOX_LEASE_DURATION_MS: "5000",
      OUTBOX_REDIS_OPERATION_TIMEOUT_MS: "5000",
    })
  );

  assert.equal(calculateOutboxBackoffDelayMs(1, 2000, 60000), 2000);
  assert.equal(calculateOutboxBackoffDelayMs(2, 2000, 60000), 4000);
  assert.equal(calculateOutboxBackoffDelayMs(10, 2000, 60000), 60000);
});

test("BullMQ publication: deterministic jobId, minimal payload, duplicate prevention, QUEUED transition", async () => {
  const { notificationId, outboxId } = await createTestNotification("pub1");
  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);

  try {
    const dispatcher = new OutboxDispatcherService({
      prisma,
      producer,
      config: TEST_CONFIG,
    });

    const cycle = await dispatcher.runOnce();
    assert.equal(cycle.claimed, 1);
    assert.equal(cycle.published, 1);
    assert.equal(cycle.failed, 0);

    const jobId = buildSmsNotificationJobId(notificationId);
    assert.equal(jobId, `sms-notification-${notificationId}`);

    const job = await inspectQueue.getJob(jobId);
    assert.ok(job, "Job should exist in BullMQ");
    assert.deepEqual(job.data, {
      notificationId,
      adminId,
      correlationId: buildSmsCorrelationId(notificationId),
    });
    assert.equal((job.data as any).recipientPhone, undefined);
    assert.equal((job.data as any).messageBody, undefined);

    // Duplicate enqueue returns deduplicated=true, mismatch throws 409
    const dup = await producer.enqueue({ notificationId, adminId });
    assert.equal(dup.deduplicated, true);
    await assert.rejects(
      () => producer.enqueue({ notificationId, adminId: "other-admin" }),
      (err: any) => err.code === "QUEUE_JOB_IDENTITY_MISMATCH"
    );

    const outbox = await prisma.notificationOutbox.findUniqueOrThrow({
      where: { id: outboxId! },
    });
    assert.equal(outbox.status, NotificationOutboxStatus.PUBLISHED);
    assert.ok(outbox.publishedAt);
    assert.equal(outbox.claimToken, null);
    assert.equal(outbox.leaseExpiresAt, null);

    const notif = await prisma.notification.findUniqueOrThrow({
      where: { id: notificationId },
    });
    assert.equal(notif.status, NotificationStatus.QUEUED);
    assert.equal(notif.attemptCount, 0);
    assert.equal(
      await prisma.notificationAttempt.count({ where: { notificationId } }),
      0
    );
  } finally {
    await producer.close();
  }
});

test("Failure recovery & Redis unavailability: never marks PUBLISHED, increments publishAttemptCount, bounded backoff", async () => {
  const { notificationId, outboxId } = await createTestNotification("fail1");

  // Real Redis unavailable on closed port 6399
  const unreachableProducer = new BullMqSmsNotificationProducer(
    "redis://127.0.0.1:6399"
  );
  const failingDispatcher = new OutboxDispatcherService({
    prisma,
    producer: unreachableProducer,
    config: { ...TEST_CONFIG, redisOperationTimeoutMs: 800 },
  });

  try {
    const res1 = await failingDispatcher.runOnce();
    assert.equal(res1.claimed, 1);
    assert.equal(res1.published, 0);
    assert.equal(res1.failed, 1);

    const failedOutbox = await prisma.notificationOutbox.findUniqueOrThrow({
      where: { id: outboxId! },
    });
    assert.equal(failedOutbox.status, NotificationOutboxStatus.FAILED);
    assert.equal(failedOutbox.publishAttemptCount, 1);
    assert.ok(failedOutbox.nextRetryAt);
    assert.equal(failedOutbox.publishedAt, null);
    assert.equal(failedOutbox.claimToken, null);

    const notif = await prisma.notification.findUniqueOrThrow({
      where: { id: notificationId },
    });
    assert.equal(notif.status, NotificationStatus.PENDING);
    assert.equal(notif.attemptCount, 0);
    assert.equal(
      await prisma.notificationAttempt.count({ where: { notificationId } }),
      0
    );

    // Move nextRetryAt into the past and recover with healthy Redis
    await prisma.notificationOutbox.update({
      where: { id: outboxId! },
      data: { nextRetryAt: new Date(Date.now() - 1000) },
    });

    const healthyProducer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
    try {
      const healthyDispatcher = new OutboxDispatcherService({
        prisma,
        producer: healthyProducer,
        config: TEST_CONFIG,
      });
      const res2 = await healthyDispatcher.runOnce();
      assert.equal(res2.published, 1);

      const recovered = await prisma.notificationOutbox.findUniqueOrThrow({
        where: { id: outboxId! },
      });
      assert.equal(recovered.status, NotificationOutboxStatus.PUBLISHED);
      assert.equal(recovered.lastErrorMessage, null);
    } finally {
      await healthyProducer.close();
    }
  } finally {
    await unreachableProducer.close();
  }
});

test("Concurrency: two dispatchers claim disjoint batches via SKIP LOCKED with zero duplicate enqueues", async () => {
  const createdIds: string[] = [];
  for (let i = 0; i < 8; i++) {
    const res = await createTestNotification(`conc_${i}`);
    createdIds.push(res.notificationId);
  }

  let enqueueCalls = 0;
  const realProducer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const countingProducer: NotificationQueueProducer = {
    async enqueue(data, timeoutMs) {
      enqueueCalls++;
      return realProducer.enqueue(data, timeoutMs);
    },
    checkJobExists: (data, timeoutMs) => realProducer.checkJobExists(data, timeoutMs),
    enqueueDeadLetter: (data, timeoutMs) => realProducer.enqueueDeadLetter(data, timeoutMs),
    enqueueReconciliation: (data, timeoutMs) => realProducer.enqueueReconciliation(data, timeoutMs),
    close: () => realProducer.close(),
  };

  try {
    const d1 = new OutboxDispatcherService({
      prisma,
      producer: countingProducer,
      config: { ...TEST_CONFIG, batchSize: 4 },
    });
    const d2 = new OutboxDispatcherService({
      prisma,
      producer: countingProducer,
      config: { ...TEST_CONFIG, batchSize: 4 },
    });

    const [r1, r2] = await Promise.all([d1.runOnce(), d2.runOnce()]);
    assert.equal(r1.published + r2.published, 8);
    assert.equal(enqueueCalls, 8);

    const queuedCount = await prisma.notification.count({
      where: { id: { in: createdIds }, status: NotificationStatus.QUEUED },
    });
    assert.equal(queuedCount, 8);
  } finally {
    await countingProducer.close();
  }
});

test("Expired lease recovery, stale claim rejection, and no DB locks held during Redis enqueue", async () => {
  // 1. Expired lease recovery
  const { notificationId: expNotifId, outboxId: expOutboxId } =
    await createTestNotification("expired_lease");
  await prisma.notificationOutbox.update({
    where: { id: expOutboxId! },
    data: {
      claimToken: "crashed-dispatcher-token",
      claimedAt: new Date(Date.now() - 60_000),
      leaseExpiresAt: new Date(Date.now() - 10_000),
    },
  });

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  try {
    const dispatcher = new OutboxDispatcherService({
      prisma,
      producer,
      config: TEST_CONFIG,
    });
    const res = await dispatcher.runOnce();
    assert.equal(res.published, 1);
    const recoveredNotif = await prisma.notification.findUniqueOrThrow({
      where: { id: expNotifId },
    });
    assert.equal(recoveredNotif.status, NotificationStatus.QUEUED);
  } finally {
    await producer.close();
  }

  // 2. Stale claim ownership rejection & no DB lock held during Redis enqueue
  const { notificationId: staleNotifId, outboxId: staleOutboxId } =
    await createTestNotification("stale_claim");

  const staleTestProducer: NotificationQueueProducer = {
    async enqueue(data) {
      // Verify no DB row lock is held on notification_outbox during Redis enqueue:
      // an independent transaction must be able to update the row immediately without waiting.
      await prisma.notificationOutbox.update({
        where: { id: staleOutboxId! },
        data: {
          claimToken: "newer-owner-token",
          leaseExpiresAt: new Date(Date.now() + 60_000),
        },
      });
      return {
        jobId: buildSmsNotificationJobId(data.notificationId),
        correlationId: data.correlationId || buildSmsCorrelationId(data.notificationId),
        deduplicated: false,
      };
    },
    async checkJobExists(data) {
      return {
        jobId: buildSmsNotificationJobId(data.notificationId),
        correlationId: data.correlationId || buildSmsCorrelationId(data.notificationId),
        exists: false,
      };
    },
    async enqueueDeadLetter(data) {
      return {
        jobId: `dlq-sms-${data.notificationId}`,
        correlationId: "correlationId" in data ? data.correlationId : buildSmsCorrelationId(data.notificationId),
        deduplicated: false,
      };
    },
    async enqueueReconciliation(data) {
      return {
        jobId: `reconcile-sms-${data.notificationId}`,
        correlationId: data.correlationId,
        deduplicated: false,
      };
    },
    async close() {},
  };

  const staleDispatcher = new OutboxDispatcherService({
    prisma,
    producer: staleTestProducer,
    config: TEST_CONFIG,
  });

  const staleRes = await staleDispatcher.runOnce();
  assert.equal(staleRes.claimed, 1);
  assert.equal(staleRes.published, 0);
  assert.equal(staleRes.staleRejected, 1);

  const outboxAfterStale = await prisma.notificationOutbox.findUniqueOrThrow({
    where: { id: staleOutboxId! },
  });
  assert.equal(outboxAfterStale.status, NotificationOutboxStatus.PENDING);
  assert.equal(outboxAfterStale.claimToken, "newer-owner-token");

  const notifAfterStale = await prisma.notification.findUniqueOrThrow({
    where: { id: staleNotifId },
  });
  assert.equal(notifAfterStale.status, NotificationStatus.PENDING);
});

test("Excludes cancelled/expired/advanced notifications and supports clean start/stop lifecycle", async () => {
  const cancelled = await createTestNotification("cancelled");
  await prisma.notification.update({
    where: { id: cancelled.notificationId },
    data: { status: NotificationStatus.CANCELLED },
  });

  const expired = await createTestNotification("expired", {
    expiresAt: new Date(Date.now() - 5000),
  });

  const sent = await createTestNotification("already_sent");
  await prisma.notification.update({
    where: { id: sent.notificationId },
    data: { status: NotificationStatus.SENT },
  });

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  try {
    const dispatcher = new OutboxDispatcherService({
      prisma,
      producer,
      config: TEST_CONFIG,
    });

    dispatcher.start();
    assert.equal(dispatcher.isRunning(), true);
    await new Promise((r) => setTimeout(r, 150));
    await dispatcher.stop();
    assert.equal(dispatcher.isRunning(), false);

    // None of the ineligible notifications were overwritten
    assert.equal(
      (
        await prisma.notification.findUniqueOrThrow({
          where: { id: cancelled.notificationId },
        })
      ).status,
      NotificationStatus.CANCELLED
    );
    assert.equal(
      (
        await prisma.notification.findUniqueOrThrow({
          where: { id: expired.notificationId },
        })
      ).status,
      NotificationStatus.PENDING
    );
    assert.equal(
      (
        await prisma.notification.findUniqueOrThrow({
          where: { id: sent.notificationId },
        })
      ).status,
      NotificationStatus.SENT
    );
  } finally {
    await producer.close();
  }
});

