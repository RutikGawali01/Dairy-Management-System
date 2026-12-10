import assert from "node:assert/strict";
import { after, test } from "node:test";
import { DelayedError, Queue } from "bullmq";
import {
  NotificationAttemptStatus,
  NotificationEventType,
  NotificationStatus,
  PrismaClient,
} from "@prisma/client";
import { SMS_QUEUE_NAMES } from "../modules/notifications/queues/notification-queues.config.js";
import {
  BullMqSmsNotificationProducer,
  buildReconciliationJobId,
  buildSmsCorrelationId,
  parseRedisConnectionOptions,
} from "../modules/notifications/queues/sms-notification.queue.js";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { SmsError } from "../modules/notifications/sms/errors/sms.errors.js";
import { AndroidSmsProvider } from "../modules/notifications/sms/providers/android-sms.provider.js";
import { MockSmsProvider } from "../modules/notifications/sms/providers/mock-sms.provider.js";
import { SmsDispatchWorkerService } from "../modules/notifications/workers/sms-dispatch.worker.js";
import { SmsReconciliationWorkerService } from "../modules/notifications/workers/sms-reconciliation.worker.js";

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

test("Phase 7 verification: HTTP 502 and 504 on submission classify as RECONCILE_REQUIRED while 503 stays RETRYABLE", async () => {
  const cfg = loadSmsConfig({
    SMS_ENABLED: "true",
    SMS_PROVIDER: "android",
    SMS_GATEWAY_MODE: "cloud",
    SMS_GATEWAY_BASE_URL: "https://api.sms-gate.app",
    SMS_GATEWAY_USERNAME: "u",
    SMS_GATEWAY_PASSWORD: "p",
  });

  const makeHttpProvider = (status: number) =>
    new AndroidSmsProvider(cfg, async () =>
      ({
        ok: false,
        status,
        headers: new Headers(),
        text: async () => JSON.stringify({ message: `HTTP ${status}` }),
      } as unknown as Response)
    );

  for (const ambiguousStatus of [502, 504]) {
    await assert.rejects(
      () =>
        makeHttpProvider(ambiguousStatus).send({
          to: "+919876543210",
          message: "Test",
          withDeliveryReport: true,
          encoding: "GSM-7",
          segments: 1,
        }),
      (err: unknown) =>
        err instanceof SmsError &&
        err.classification === "RECONCILE_REQUIRED" &&
        err.retryable === false
    );
  }

  await assert.rejects(
    () =>
      makeHttpProvider(503).send({
        to: "+919876543210",
        message: "Test",
        withDeliveryReport: true,
        encoding: "GSM-7",
        segments: 1,
      }),
    (err: unknown) =>
      err instanceof SmsError &&
      err.category === "GATEWAY_UNAVAILABLE" &&
      err.classification === "RETRYABLE"
  );
});

test("Phase 7C: timeout after gateway acceptance, crash recovery, reconciliation to ACCEPTED/SENT/DELIVERED, and concurrency/tenant safety", async () => {
  const suffix = `7c_${Date.now()}`;
  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 7C Owner",
      mobile: `+919940${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Phase 7C Dairy",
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
      code: 720,
      name: "Reconcile Farmer",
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

  const device = await prisma.smsGatewayDevice.create({
    data: {
      adminId: admin.id,
      name: "Reconcile Gateway",
      gatewayScope: `local:${suffix}`,
      externalDeviceId: `dev-${suffix}`,
      isActive: true,
    },
  });

  const makeNotif = (tag: string, overrides: Record<string, unknown> = {}) =>
    prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.MILK_COLLECTION_CREATED,
        referenceId: `ref_${suffix}_${tag}`,
        recipientPhone: "+919876543210",
        messageBody: "Phase 7C Reconcile",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        status: NotificationStatus.QUEUED,
        gatewayDeviceId: device.id,
        idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_${suffix}_${tag}:${customer.id}`,
        ...overrides,
      },
    });

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const recQueue = new Queue(SMS_QUEUE_NAMES.RECONCILIATION, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });
  const smsConfig = loadSmsConfig({ SMS_ENABLED: "true", SMS_PROVIDER: "mock" });

  try {
    await recQueue.obliterate({ force: true }).catch(() => {});

    // 1. Gateway accepts SMS, HTTP response times out -> UNKNOWN_OUTCOME + reconciliation -> ACCEPTED (no duplicate send)
    const mockProvider = new MockSmsProvider({
      mode: "timeout_after_accept",
      deviceId: device.externalDeviceId,
    });
    const dispatchWorker = new SmsDispatchWorkerService({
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

    const n1 = await makeNotif("timeout_accept");
    const corr1 = buildSmsCorrelationId(n1.id);
    const dispatchRes = await dispatchWorker.processJob({
      id: `sms-notification-${n1.id}`,
      attemptsMade: 0,
      data: { notificationId: n1.id, adminId: admin.id, correlationId: corr1 },
    } as any);
    assert.equal(dispatchRes.outcome, "RECONCILE_REQUIRED");
    assert.equal(mockProvider.getRecordedRequests().length, 1);

    const n1AfterTimeout = await prisma.notification.findUniqueOrThrow({ where: { id: n1.id } });
    assert.equal(n1AfterTimeout.status, NotificationStatus.UNKNOWN_OUTCOME);
    assert.equal(n1AfterTimeout.gatewayMessageId, corr1);

    // Concurrent reconciliation on n1: one reconciles to ACCEPTED, other skips idempotently, attemptCount stays 1
    const [rc1, rc2] = await Promise.all([
      recWorker.processJob({
        id: buildReconciliationJobId(n1.id),
        data: { notificationId: n1.id, adminId: admin.id, correlationId: corr1 },
      } as any),
      recWorker.processJob({
        id: buildReconciliationJobId(n1.id),
        data: { notificationId: n1.id, adminId: admin.id, correlationId: corr1 },
      } as any),
    ]);
    const recOutcomes = [rc1.outcome, rc2.outcome].sort();
    assert.deepEqual(recOutcomes, ["RECONCILED_ACCEPTED", "SKIPPED_ALREADY_RESOLVED"]);
    assert.equal(mockProvider.getRecordedRequests().length, 1); // Never re-sent!

    const n1Final = await prisma.notification.findUniqueOrThrow({ where: { id: n1.id } });
    assert.equal(n1Final.status, NotificationStatus.ACCEPTED);
    assert.equal(n1Final.attemptCount, 1);

    // 2. Crash recovery -> SENT and DELIVERED reconciliation
    const nSent = await makeNotif("sent", {
      status: NotificationStatus.UNKNOWN_OUTCOME,
      gatewayMessageId: "corr-sent-7c",
      attemptCount: 1,
    });
    await mockProvider.send({
      to: "+919876543210",
      message: "ok",
      correlationId: "corr-sent-7c",
      withDeliveryReport: true,
      encoding: "GSM-7",
      segments: 1,
    }).catch(() => {});
    mockProvider.setMessageStatus("corr-sent-7c", "SENT");
    const sentRes = await recWorker.processJob({
      id: buildReconciliationJobId(nSent.id),
      data: { notificationId: nSent.id, adminId: admin.id, correlationId: "corr-sent-7c" },
    } as any);
    assert.equal(sentRes.outcome, "RECONCILED_SENT");
    assert.equal(
      (await prisma.notification.findUniqueOrThrow({ where: { id: nSent.id } })).status,
      NotificationStatus.SENT
    );

    const nDeliv = await makeNotif("deliv", {
      status: NotificationStatus.UNKNOWN_OUTCOME,
      gatewayMessageId: "corr-deliv-7c",
      attemptCount: 1,
    });
    mockProvider.setMessageStatus("corr-deliv-7c", "DELIVERED");
    const delivRes = await recWorker.processJob({
      id: buildReconciliationJobId(nDeliv.id),
      data: { notificationId: nDeliv.id, adminId: admin.id, correlationId: "corr-deliv-7c" },
    } as any);
    assert.equal(delivRes.outcome, "RECONCILED_DELIVERED");

    // 3. Tenant isolation: wrong adminId -> SKIPPED_ALREADY_RESOLVED
    const nTenant = await makeNotif("tenant", {
      status: NotificationStatus.UNKNOWN_OUTCOME,
      gatewayMessageId: "corr-tenant-7c",
    });
    const wrongTenant = await recWorker.processJob({
      id: buildReconciliationJobId(nTenant.id),
      data: { notificationId: nTenant.id, adminId: "wrong-admin", correlationId: "corr-tenant-7c" },
    } as any);
    assert.equal(wrongTenant.outcome, "SKIPPED_ALREADY_RESOLVED");

    // 4. Unknown message ID (404) & persistent UNKNOWN -> preserves UNKNOWN_OUTCOME
    const nMissing = await makeNotif("missing_id", {
      status: NotificationStatus.UNKNOWN_OUTCOME,
      gatewayMessageId: "non-existent-id-7c",
    });
    const missingRes = await recWorker.processJob({
      id: buildReconciliationJobId(nMissing.id),
      data: { notificationId: nMissing.id, adminId: admin.id, correlationId: "non-existent-id-7c" },
    } as any);
    assert.equal(missingRes.outcome, "PRESERVED_UNKNOWN");
    assert.equal(
      (await prisma.notification.findUniqueOrThrow({ where: { id: nMissing.id } })).status,
      NotificationStatus.UNKNOWN_OUTCOME
    );

    // 5. DB-backed recovery of missing reconciliation jobs after Redis outage
    await recQueue.obliterate({ force: true }).catch(() => {});
    const recSync1 = await recWorker.reconcileMissingReconciliationJobs(50);
    assert.ok(recSync1.enqueued >= 1);
    const recSync2 = await recWorker.reconcileMissingReconciliationJobs(50);
    assert.equal(recSync2.enqueued, 0);

    // 6. Confirmed non-submission -> RETRY_SCHEDULED
    const nNonSub = await makeNotif("non_sub", {
      status: NotificationStatus.UNKNOWN_OUTCOME,
      gatewayMessageId: "corr-nonsub-7c",
      attemptCount: 1,
    });
    const nonSubWorker = new SmsReconciliationWorkerService({
      prisma,
      producer,
      smsConfig,
      provider: {
        name: "mock",
        async send() {
          throw new Error("not used");
        },
        async getStatus() {
          return {
            provider: "mock",
            providerMessageId: "corr-nonsub-7c",
            status: "FAILED",
            rawState: "not_submitted",
            error: "Connection dropped before submission",
          };
        },
        async healthCheck() {
          throw new Error("not used");
        },
      },
    });
    const nonSubRes = await nonSubWorker.processJob({
      id: buildReconciliationJobId(nNonSub.id),
      data: { notificationId: nNonSub.id, adminId: admin.id, correlationId: "corr-nonsub-7c" },
    } as any);
    assert.equal(nonSubRes.outcome, "RECONCILED_RETRY_SCHEDULED");

    // 7. Gateway unavailable during reconciliation -> defers without failing or resending
    const gwDownWorker = new SmsReconciliationWorkerService({
      prisma,
      producer,
      smsConfig,
      provider: {
        name: "mock",
        async send() {
          throw new Error("not used");
        },
        async getStatus() {
          throw new SmsError(503, "Gateway unreachable", { category: "GATEWAY_UNAVAILABLE" });
        },
        async healthCheck() {
          throw new Error("not used");
        },
      },
    });
    let delayed = 0;
    await assert.rejects(
      () =>
        gwDownWorker.processJob(
          {
            id: buildReconciliationJobId(nMissing.id),
            attemptsMade: 0,
            data: { notificationId: nMissing.id, adminId: admin.id, correlationId: "non-existent-id-7c" },
            moveToDelayed: async (ts: number) => {
              delayed = ts;
            },
          } as any,
          "tok-7c"
        ),
      (err: unknown) => err instanceof DelayedError
    );
    assert.ok(delayed > Date.now());

    // 8. Expired while UNKNOWN_OUTCOME -> EXPIRED without resending
    const nExpired = await makeNotif("expired_unknown", {
      status: NotificationStatus.UNKNOWN_OUTCOME,
      expiresAt: new Date(Date.now() - 5000),
    });
    const expRes = await recWorker.processJob({
      id: buildReconciliationJobId(nExpired.id),
      data: { notificationId: nExpired.id, adminId: admin.id, correlationId: "corr-exp" },
    } as any);
    assert.equal(expRes.outcome, "EXPIRED_UNCERTAIN");
    assert.equal(
      (await prisma.notification.findUniqueOrThrow({ where: { id: nExpired.id } })).status,
      NotificationStatus.EXPIRED
    );
  } finally {
    await recQueue.obliterate({ force: true }).catch(() => {});
    await recQueue.close();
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

