import assert from "node:assert/strict";
import { after, test } from "node:test";
import { DelayedError, Queue, UnrecoverableError, Worker } from "bullmq";
import {
  NotificationAttemptStatus,
  NotificationEventType,
  NotificationStatus,
  PrismaClient,
} from "@prisma/client";
import { SMS_QUEUE_NAMES } from "../modules/notifications/queues/notification-queues.config.js";
import {
  BullMqSmsNotificationProducer,
  buildDeadLetterJobId,
  buildSmsCorrelationId,
  parseRedisConnectionOptions,
  sanitizeDlqFailureReason,
} from "../modules/notifications/queues/sms-notification.queue.js";
import { DlqRecoveryService } from "../modules/notifications/services/dlq-recovery.service.js";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { MockSmsProvider } from "../modules/notifications/sms/providers/mock-sms.provider.js";
import { SmsDispatchWorkerService } from "../modules/notifications/workers/sms-dispatch.worker.js";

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

test("FailedSmsJob sanitization & DLQ deduplication + crash recovery via DB", async () => {
  assert.equal(
    sanitizeDlqFailureReason("Failed sending to +919876543210: gateway error"),
    "Failed sending to [REDACTED_PHONE]: gateway error"
  );

  const suffix = `7b_dlq_${Date.now()}`;
  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 7B DLQ Owner",
      mobile: `+919910${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Phase 7B Dairy",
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
      code: 710,
      name: "DLQ Farmer",
      mobile: "9876543210",
      milkType: "COW",
    },
  });

  const notif = await prisma.notification.create({
    data: {
      adminId: admin.id,
      customerId: customer.id,
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      referenceId: `ref_${suffix}`,
      recipientPhone: "+919876543210",
      messageBody: "DLQ Recovery Test",
      templateVersion: "v1.0.0",
      priority: "NORMAL",
      status: NotificationStatus.DEAD_LETTER,
      attemptCount: 3,
      maxAttempts: 3,
      lastErrorCode: "PROVIDER_ERROR",
      lastErrorMessage: "Gateway error for +919876543210",
      failedAt: new Date(),
      idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_${suffix}:${customer.id}`,
    },
  });

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const dlqQueue = new Queue(SMS_QUEUE_NAMES.DEAD_LETTER, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });

  try {
    await dlqQueue.obliterate({ force: true }).catch(() => {});
    const service = new DlqRecoveryService(prisma, producer);

    // 1. Crash recovery creates missing DLQ job with sanitized FailedSmsJob payload
    const rec1 = await service.reconcileMissingDeadLetterJobs(50);
    assert.ok(rec1.enqueued >= 1);

    const job = await dlqQueue.getJob(buildDeadLetterJobId(notif.id));
    assert.ok(job);
    assert.equal(job.data.notificationId, notif.id);
    assert.equal(job.data.adminId, admin.id);
    assert.equal(job.data.totalAttempts, 3);
    assert.ok(!String(job.data.failureReason).includes("9876543210"));

    // 2. Repeated reconciliation deduplicates
    const rec2 = await service.reconcileMissingDeadLetterJobs(50);
    assert.equal(rec2.enqueued, 0);
    assert.ok(rec2.deduplicated >= 1);
  } finally {
    await dlqQueue.obliterate({ force: true }).catch(() => {});
    await dlqQueue.close();
    await producer.close();
    await prisma.notification.deleteMany({ where: { adminId: admin.id } });
    await prisma.customer.deleteMany({ where: { adminId: admin.id } });
    await prisma.admin.deleteMany({ where: { id: admin.id } });
  }
});

test("DlqRecoveryService: tenant isolation, auth, consent, mobile snapshot, expiry, ambiguity, concurrency, Redis outage, & dismiss", async () => {
  const suffix = `7b_rec_${Date.now()}`;
  const adminA = await prisma.admin.create({
    data: {
      ownerName: "Owner A",
      mobile: `+919920${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Dairy A",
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

  const adminB = await prisma.admin.create({
    data: {
      ownerName: "Owner B",
      mobile: `+919930${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Dairy B",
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

  const farmerA = await prisma.customer.create({
    data: {
      adminId: adminA.id,
      code: 711,
      name: "Farmer A",
      mobile: "9876543210",
      milkType: "COW",
    },
  });

  await prisma.notificationSettings.create({
    data: { adminId: adminA.id, smsEnabled: true, milkCollectionEnabled: true },
  });
  await prisma.customerNotificationPreference.create({
    data: { adminId: adminA.id, customerId: farmerA.id, smsConsent: true },
  });
  const pausedDev = await prisma.smsGatewayDevice.create({
    data: {
      adminId: adminA.id,
      name: "Paused Gateway",
      gatewayScope: `local:${suffix}`,
      externalDeviceId: `dev-${suffix}`,
      isActive: false,
    },
  });

  const makeDlqNotif = async (tag: string, overrides: Record<string, unknown> = {}) => {
    const n = await prisma.notification.create({
      data: {
        adminId: adminA.id,
        customerId: farmerA.id,
        eventType: NotificationEventType.MILK_COLLECTION_CREATED,
        referenceId: `ref_${suffix}_${tag}`,
        recipientPhone: "+919876543210",
        messageBody: "Phase 7B Test",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        status: NotificationStatus.DEAD_LETTER,
        attemptCount: 3,
        maxAttempts: 3,
        lastErrorCode: "PROVIDER_ERROR",
        lastErrorMessage: "Temporary failure",
        failedAt: new Date(),
        idempotencyKey: `sms:${adminA.id}:MILK_COLLECTION_CREATED:ref_${suffix}_${tag}:${farmerA.id}`,
        ...overrides,
      },
    });
    await prisma.notificationAttempt.create({
      data: {
        adminId: adminA.id,
        notificationId: n.id,
        attemptNumber: 1,
        gatewayDeviceId: pausedDev.id,
        status: NotificationAttemptStatus.FAILED,
        errorCode: "PROVIDER_ERROR",
        errorMessage: "Attempt 1 failed",
        startedAt: new Date(Date.now() - 10_000),
        completedAt: new Date(Date.now() - 9_000),
        durationMs: 1000,
      },
    });
    return n;
  };

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const service = new DlqRecoveryService(prisma, producer);

  try {
    // 1. Dashboard listing + tenant isolation + gateway pause alerts
    const nValid = await makeDlqNotif("valid");
    const listA = await service.listFailuresAndAlerts(adminA.id);
    const listB = await service.listFailuresAndAlerts(adminB.id);
    assert.ok(listA.failures.some((f) => f.id === nValid.id));
    assert.equal(listA.gatewayAlerts.length, 1);
    assert.equal(listB.failures.length, 0);
    assert.equal(listB.gatewayAlerts.length, 0);

    // 2. Unauthorized role & cross-tenant rejection
    await assert.rejects(
      () =>
        service.retryFailedNotification({
          adminId: adminA.id,
          actorRole: "OPERATOR",
          notificationId: nValid.id,
        }),
      (err: any) => err?.statusCode === 403
    );
    await assert.rejects(
      () =>
        service.retryFailedNotification({
          adminId: adminB.id,
          actorRole: "ADMIN",
          notificationId: nValid.id,
        }),
      (err: any) => err?.statusCode === 404
    );

    // 3. Ambiguous UNKNOWN_OUTCOME rejection
    const nAmbig = await makeDlqNotif("ambig", {
      status: NotificationStatus.UNKNOWN_OUTCOME,
    });
    await assert.rejects(
      () =>
        service.retryFailedNotification({
          adminId: adminA.id,
          actorRole: "ADMIN",
          notificationId: nAmbig.id,
        }),
      (err: any) => err?.code === "AMBIGUOUS_OUTCOME_REQUIRES_RECONCILIATION"
    );

    // 4. Expired rejection
    const nExp = await makeDlqNotif("exp", {
      expiresAt: new Date(Date.now() - 5000),
    });
    await assert.rejects(
      () =>
        service.retryFailedNotification({
          adminId: adminA.id,
          actorRole: "ADMIN",
          notificationId: nExp.id,
        }),
      (err: any) => err?.code === "NOTIFICATION_EXPIRED"
    );

    // 5. Concurrent manual retry protection (only 1 succeeds, other gets 409)
    const [r1, r2] = await Promise.allSettled([
      service.retryFailedNotification({
        adminId: adminA.id,
        actorRole: "ADMIN",
        notificationId: nValid.id,
      }),
      service.retryFailedNotification({
        adminId: adminA.id,
        actorRole: "ADMIN",
        notificationId: nValid.id,
      }),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);

    // Verify historical attemptCount (3) and attempts preserved, maxAttempts incremented to 4
    const retriedNotif = await prisma.notification.findUniqueOrThrow({
      where: { id: nValid.id },
    });
    assert.equal(retriedNotif.attemptCount, 3);
    assert.equal(retriedNotif.maxAttempts, 4);
    assert.equal(retriedNotif.status, NotificationStatus.QUEUED);
    const attempts = await prisma.notificationAttempt.findMany({
      where: { notificationId: nValid.id },
    });
    assert.equal(attempts.length, 1);

    // 6. Redis outage during manual retry leaves NotificationOutbox PENDING for recovery
    const nRedisDown = await makeDlqNotif("redis_down");
    const brokenProducer = {
      enqueue: async () => {
        throw new Error("Redis connection refused");
      },
      checkJobExists: async () => ({ jobId: "x", correlationId: "c", exists: false }),
      enqueueDeadLetter: async () => ({ jobId: "d", correlationId: "c", deduplicated: false }),
      enqueueReconciliation: async () => ({ jobId: "r", correlationId: "c", deduplicated: false }),
      close: async () => {},
    };
    const outageService = new DlqRecoveryService(prisma, brokenProducer);
    const outageRes = await outageService.retryFailedNotification({
      adminId: adminA.id,
      actorRole: "ADMIN",
      notificationId: nRedisDown.id,
    });
    assert.equal(outageRes.queuedImmediately, false);
    assert.equal(outageRes.status, NotificationStatus.PENDING);
    const outboxRow = await prisma.notificationOutbox.findUniqueOrThrow({
      where: { notificationId: nRedisDown.id },
    });
    assert.equal(outboxRow.status, "PENDING");

    // 7. Farmer mobile changed -> rejects unsafe retry without overwriting historical snapshot
    const nPhoneChange = await makeDlqNotif("phone_change");
    await prisma.customer.update({
      where: { id: farmerA.id },
      data: { mobile: "9999988888" },
    });
    await assert.rejects(
      () =>
        service.retryFailedNotification({
          adminId: adminA.id,
          actorRole: "ADMIN",
          notificationId: nPhoneChange.id,
        }),
      (err: any) => err?.code === "RECIPIENT_PHONE_CHANGED"
    );
    const preserved = await prisma.notification.findUniqueOrThrow({
      where: { id: nPhoneChange.id },
    });
    assert.equal(preserved.recipientPhone, "+919876543210");

    // 8. Farmer opt-out -> rejects retry
    await prisma.customer.update({
      where: { id: farmerA.id },
      data: { mobile: "9876543210" },
    });
    await prisma.customerNotificationPreference.update({
      where: { adminId_customerId: { adminId: adminA.id, customerId: farmerA.id } },
      data: { smsConsent: false },
    });
    await assert.rejects(
      () =>
        service.retryFailedNotification({
          adminId: adminA.id,
          actorRole: "ADMIN",
          notificationId: nPhoneChange.id,
        }),
      (err: any) => err?.code === "FARMER_CONSENT_MISSING"
    );

    // 9. Dismiss/cancel preserves attempts & prevents stale queued dispatch
    const dismissRes = await service.dismissFailedNotification({
      adminId: adminA.id,
      actorRole: "ADMIN",
      notificationId: nPhoneChange.id,
    });
    assert.equal(dismissRes.status, NotificationStatus.CANCELLED);

    const worker = new SmsDispatchWorkerService({
      prisma,
      producer,
      provider: new MockSmsProvider(),
      smsConfig: loadSmsConfig({ SMS_ENABLED: "true", SMS_PROVIDER: "mock" }),
    });
    const staleDispatch = await worker.processJob({
      id: `sms-notification-${nPhoneChange.id}`,
      attemptsMade: 0,
      data: {
        notificationId: nPhoneChange.id,
        adminId: adminA.id,
        correlationId: buildSmsCorrelationId(nPhoneChange.id),
      },
    } as any);
    assert.equal(staleDispatch.outcome, "SKIPPED_ALREADY_FINAL");

    // 10. Real BullMQ failed job still in Redis is replaced on manual retry
    await prisma.customerNotificationPreference.update({
      where: { adminId_customerId: { adminId: adminA.id, customerId: farmerA.id } },
      data: { smsConsent: true },
    });
    const dispatchQ = new Queue(SMS_QUEUE_NAMES.DISPATCH, {
      connection: parseRedisConnectionOptions(TEST_REDIS_URL),
    });
    try {
      const nRealFailed = await makeDlqNotif("real_failed_redis");
      const failedJobId = `sms-notification-${nRealFailed.id}`;
      const existingOldJob = await dispatchQ.getJob(failedJobId);
      if (existingOldJob) await existingOldJob.remove();

      // Seed a real failed job in BullMQ Redis via a real Worker
      let resolveFailed!: () => void;
      const failedDone = new Promise<void>((r) => {
        resolveFailed = r;
      });
      const failWorker = new Worker(
        SMS_QUEUE_NAMES.DISPATCH,
        async () => {
          throw new UnrecoverableError("previous failure");
        },
        { connection: parseRedisConnectionOptions(TEST_REDIS_URL), concurrency: 1 }
      );
      failWorker.on("failed", (j) => {
        if (j?.id === failedJobId) resolveFailed();
      });

      const addedOld = await dispatchQ.add(
        "send-sms",
        {
          notificationId: nRealFailed.id,
          adminId: adminA.id,
          correlationId: buildSmsCorrelationId(nRealFailed.id),
        },
        { jobId: failedJobId, attempts: 1 }
      );
      await failedDone;
      await failWorker.close();
      assert.equal(await addedOld.getState(), "failed");

      const retryReal = await service.retryFailedNotification({
        adminId: adminA.id,
        actorRole: "ADMIN",
        notificationId: nRealFailed.id,
      });
      assert.equal(retryReal.queuedImmediately, true);
      const replacedJob = await dispatchQ.getJob(failedJobId);
      assert.ok(replacedJob);
      const replacedState = await replacedJob.getState();
      assert.ok(
        replacedState === "waiting" ||
          replacedState === "prioritized" ||
          replacedState === "active"
      );
      await replacedJob.remove().catch(() => {});
    } finally {
      await dispatchQ.close();
    }

  } finally {
    await producer.close();
    await prisma.notificationOutbox.deleteMany({ where: { adminId: adminA.id } });
    await prisma.notificationAttempt.deleteMany({ where: { adminId: adminA.id } });
    await prisma.notification.deleteMany({ where: { adminId: adminA.id } });
    await prisma.smsGatewayDevice.deleteMany({ where: { adminId: adminA.id } });
    await prisma.customerNotificationPreference.deleteMany({ where: { adminId: adminA.id } });
    await prisma.notificationSettings.deleteMany({ where: { adminId: adminA.id } });
    await prisma.customer.deleteMany({ where: { adminId: adminA.id } });
    await prisma.admin.deleteMany({ where: { id: { in: [adminA.id, adminB.id] } } });
  }
});

