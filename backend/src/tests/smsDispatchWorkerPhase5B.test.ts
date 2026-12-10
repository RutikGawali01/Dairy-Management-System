import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { Queue, UnrecoverableError, type Job } from "bullmq";
import {
  NotificationAttemptStatus,
  NotificationStatus,
  PrismaClient,
} from "@prisma/client";
import { NOTIFICATION_EVENTS } from "../modules/notifications/constants/notification-events.js";
import { SMS_QUEUE_NAMES } from "../modules/notifications/queues/notification-queues.config.js";
import {
  BullMqSmsNotificationProducer,
  buildDeadLetterJobId,
  buildReconciliationJobId,
  buildSmsCorrelationId,
  parseRedisConnectionOptions,
  type SmsJobData,
} from "../modules/notifications/queues/sms-notification.queue.js";
import { notificationIntentService } from "../modules/notifications/services/notification-intent.service.js";
import { OutboxReconciliationService } from "../modules/notifications/services/outbox-reconciliation.service.js";
import type { SmsConfig } from "../modules/notifications/sms/types/sms.types.js";
import { SmsError } from "../modules/notifications/sms/errors/sms.errors.js";
import type { SmsProvider } from "../modules/notifications/sms/providers/sms-provider.interface.js";
import { SmsDispatchWorkerService } from "../modules/notifications/workers/sms-dispatch.worker.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test?schema=public";
const TEST_REDIS_URL =
  process.env.TEST_REDIS_URL || "redis://127.0.0.1:6389";

if (TEST_DB_URL.includes("supabase")) {
  throw new Error("Refusing to run Phase 5B tests against Supabase/production DB");
}

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

const ENABLED_SMS_CONFIG: SmsConfig = {
  enabled: true,
  provider: "android",
  mode: "local",
  baseUrl: "http://192.168.1.50:8080",
  username: "u",
  password: "p",
  timeoutMs: 5000,
};

const RUN_TAG = `p5b_${Date.now()}`;
let adminId = "";
let customerConsentId = "";
let customerNoConsentId = "";
let deviceId = "";
let producer: BullMqSmsNotificationProducer;
let dlqInspect: Queue;
let recInspect: Queue;

function makeJob(notificationId: string, overrideAdminId = adminId): Job<SmsJobData> {
  return {
    id: `sms-notification-${notificationId}`,
    data: {
      notificationId,
      adminId: overrideAdminId,
      correlationId: buildSmsCorrelationId(notificationId),
    },
  } as unknown as Job<SmsJobData>;
}

async function createQueuedNotification(
  suffix: string,
  targetCustomerId = customerConsentId,
  expiresAt?: Date | null
) {
  const res = await prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId,
      customerId: targetCustomerId,
      eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
      referenceId: `${RUN_TAG}_${suffix}`,
      recipientPhone: "9876555555",
      payload: {
        dairyName: "Sahyadri Dairy",
        collectionDate: "2026-12-10",
        shift: "MORNING",
        quantity: "12.5",
        fat: "4.2",
        snf: "8.5",
        rate: "36",
        totalAmount: "450",
      },
      expiresAt: expiresAt ?? null,
    })
  );

  await prisma.notificationOutbox.update({
    where: { id: res.outboxId! },
    data: { status: "PUBLISHED", publishedAt: new Date() },
  });
  await prisma.notification.update({
    where: { id: res.notificationId },
    data: { status: NotificationStatus.QUEUED },
  });

  return res;
}

async function cleanupFixtures() {
  if (!adminId) return;
  await prisma.notificationOutbox.deleteMany({ where: { adminId } });
  await prisma.notificationAttempt.deleteMany({ where: { adminId } });
  await prisma.notification.deleteMany({ where: { adminId } });
  await prisma.smsUsage.deleteMany({ where: { adminId } });
  await prisma.customerNotificationPreference.deleteMany({ where: { adminId } });
  await prisma.notificationSettings.deleteMany({ where: { adminId } });
  await prisma.smsGatewayDevice.deleteMany({ where: { adminId } });
  await prisma.customer.deleteMany({ where: { adminId } });
  await prisma.admin.deleteMany({ where: { id: adminId } });
}

before(async () => {
  await prisma.$connect();
  await prisma.notificationOutbox.deleteMany({});
  await prisma.notificationAttempt.deleteMany({});
  await prisma.notification.deleteMany({});

  producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  dlqInspect = new Queue(SMS_QUEUE_NAMES.DEAD_LETTER, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });
  recInspect = new Queue(SMS_QUEUE_NAMES.RECONCILIATION, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });
  await dlqInspect.obliterate({ force: true });
  await recInspect.obliterate({ force: true });

  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 5B Owner",
      mobile: `+919400${RUN_TAG.slice(-6)}1`,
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

  await prisma.notificationSettings.create({
    data: {
      adminId,
      smsEnabled: true,
      milkCollectionEnabled: true,
    },
  });

  const c1 = await prisma.customer.create({
    data: {
      adminId,
      code: 501,
      name: "Consented Farmer",
      mobile: "9876555555",
      milkType: "COW",
    },
  });
  customerConsentId = c1.id;
  await prisma.customerNotificationPreference.create({
    data: { adminId, customerId: customerConsentId, smsConsent: true },
  });

  const c2 = await prisma.customer.create({
    data: {
      adminId,
      code: 502,
      name: "Non-Consented Farmer",
      mobile: "9876555556",
      milkType: "COW",
    },
  });
  customerNoConsentId = c2.id;
  await prisma.customerNotificationPreference.create({
    data: { adminId, customerId: customerNoConsentId, smsConsent: false },
  });

  const dev = await prisma.smsGatewayDevice.create({
    data: {
      adminId,
      name: "Primary Android",
      gatewayScope: `local:${RUN_TAG}`,
      externalDeviceId: "dev-1",
      isActive: true,
    },
  });
  deviceId = dev.id;
});

after(async () => {
  await cleanupFixtures();
  await prisma.$disconnect();
  await dlqInspect.obliterate({ force: true }).catch(() => {});
  await recInspect.obliterate({ force: true }).catch(() => {});
  await dlqInspect.close();
  await recInspect.close();
  await producer.close();
});

test("Successful dispatch: ACCEPTED (never SENT/DELIVERED), attempt persisted, SmsUsage updated, Phase 4 reconciler skips", async () => {
  const { notificationId } = await createQueuedNotification("ok1");
  let providerCalls = 0;

  const mockProvider: SmsProvider = {
    name: "android",
    async sendSms(input) {
      providerCalls++;
      return {
        success: true,
        provider: "android",
        providerMessageId: `gw_${notificationId}`,
        correlationId: input.correlationId,
        recipient: input.to,
        status: "QUEUED",
        rawState: "Pending",
        encoding: input.encoding,
        segments: input.segments,
        timestamp: new Date().toISOString(),
      };
    },
    async getMessageStatus() {
      throw new Error("not used");
    },
    async checkHealth() {
      throw new Error("not used");
    },
  };

  const worker = new SmsDispatchWorkerService({
    prisma,
    producer,
    provider: mockProvider,
    smsConfig: ENABLED_SMS_CONFIG,
  });

  const res = await worker.processJob(makeJob(notificationId));
  assert.equal(res.outcome, "ACCEPTED");
  assert.equal(res.attemptNumber, 1);
  assert.equal(providerCalls, 1);

  const notif = await prisma.notification.findUniqueOrThrow({
    where: { id: notificationId },
  });
  assert.equal(notif.status, NotificationStatus.ACCEPTED);
  assert.equal(notif.gatewayMessageId, `gw_${notificationId}`);
  assert.ok(notif.acceptedAt);
  assert.equal(notif.sentAt, null);
  assert.equal(notif.deliveredAt, null);
  assert.equal(notif.attemptCount, 1);

  const attempt = await prisma.notificationAttempt.findUniqueOrThrow({
    where: { notificationId_attemptNumber: { notificationId, attemptNumber: 1 } },
  });
  assert.equal(attempt.status, NotificationAttemptStatus.ACCEPTED);
  assert.ok(attempt.completedAt);
  assert.ok((attempt.durationMs ?? -1) >= 0);

  const usage = await prisma.smsUsage.findFirst({
    where: { adminId, gatewayDeviceId: deviceId },
  });
  assert.ok(usage && usage.segmentCount >= 1);

  // Phase 4 lost-job reconciler must NOT recreate job once accepted/attempted
  const reconciler = new OutboxReconciliationService({ prisma, producer });
  const rec = await reconciler.runOnce();
  assert.equal(rec.recreated, 0);
});

test("Guards: tenant mismatch -> DLQ, no consent -> CANCELLED, expired -> EXPIRED, already dispatched -> SKIPPED", async () => {
  let providerCalls = 0;
  const mockProvider: SmsProvider = {
    name: "android",
    async sendSms() {
      providerCalls++;
      throw new Error("Should not be called");
    },
    async getMessageStatus() {
      throw new Error("not used");
    },
    async checkHealth() {
      throw new Error("not used");
    },
  };

  const worker = new SmsDispatchWorkerService({
    prisma,
    producer,
    provider: mockProvider,
    smsConfig: ENABLED_SMS_CONFIG,
  });

  // 1. Tenant mismatch -> DLQ + UnrecoverableError
  const n1 = await createQueuedNotification("tenant_mismatch");
  await assert.rejects(
    () => worker.processJob(makeJob(n1.notificationId, "wrong-admin-id")),
    (err: any) => err instanceof UnrecoverableError
  );
  assert.ok(await dlqInspect.getJob(buildDeadLetterJobId(n1.notificationId)));

  // 2. Farmer consent missing -> CANCELLED
  const n2 = await createQueuedNotification("no_consent", customerNoConsentId);
  const r2 = await worker.processJob(makeJob(n2.notificationId));
  assert.equal(r2.outcome, "SKIPPED_CONSENT_OR_SETTINGS");
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: n2.notificationId } })).status,
    NotificationStatus.CANCELLED
  );

  // 3. Expired notification -> EXPIRED
  const n3 = await createQueuedNotification(
    "expired",
    customerConsentId,
    new Date(Date.now() - 5000)
  );
  const r3 = await worker.processJob(makeJob(n3.notificationId));
  assert.equal(r3.outcome, "EXPIRED");
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: n3.notificationId } })).status,
    NotificationStatus.EXPIRED
  );

  // 4. Already SENT -> SKIPPED_ALREADY_FINAL
  const n4 = await createQueuedNotification("already_sent");
  await prisma.notification.update({
    where: { id: n4.notificationId },
    data: { status: NotificationStatus.SENT, sentAt: new Date() },
  });
  const r4 = await worker.processJob(makeJob(n4.notificationId));
  assert.equal(r4.outcome, "SKIPPED_ALREADY_FINAL");
  assert.equal(providerCalls, 0);
});

test("Concurrent duplicate execution protection: two workers racing only dispatch once", async () => {
  const { notificationId } = await createQueuedNotification("concurrent");
  let providerCalls = 0;

  const mockProvider: SmsProvider = {
    name: "android",
    async sendSms(input) {
      providerCalls++;
      await new Promise((r) => setTimeout(r, 30));
      return {
        success: true,
        provider: "android",
        providerMessageId: `gw_conc_${notificationId}`,
        correlationId: input.correlationId,
        recipient: input.to,
        status: "QUEUED",
        encoding: input.encoding,
        segments: input.segments,
        timestamp: new Date().toISOString(),
      };
    },
    async getMessageStatus() {
      throw new Error("not used");
    },
    async checkHealth() {
      throw new Error("not used");
    },
  };

  const w1 = new SmsDispatchWorkerService({
    prisma,
    producer,
    provider: mockProvider,
    smsConfig: ENABLED_SMS_CONFIG,
  });
  const w2 = new SmsDispatchWorkerService({
    prisma,
    producer,
    provider: mockProvider,
    smsConfig: ENABLED_SMS_CONFIG,
  });

  const [r1, r2] = await Promise.all([
    w1.processJob(makeJob(notificationId)),
    w2.processJob(makeJob(notificationId)),
  ]);

  assert.equal(providerCalls, 1);
  const outcomes = [r1.outcome, r2.outcome].sort();
  assert.deepEqual(outcomes, ["ACCEPTED", "SKIPPED_ALREADY_FINAL"]);
});

test("Gateway unavailable & insufficient quota: record failed attempt and schedule retry", async () => {
  const n1 = await createQueuedNotification("gw_disabled");
  const disabledWorker = new SmsDispatchWorkerService({
    prisma,
    producer,
    smsConfig: { ...ENABLED_SMS_CONFIG, enabled: false },
  });

  await assert.rejects(
    () => disabledWorker.processJob(makeJob(n1.notificationId)),
    (err: any) => err?.category === "GATEWAY_UNAVAILABLE"
  );
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: n1.notificationId } })).status,
    NotificationStatus.RETRY_SCHEDULED
  );

  // Insufficient quota
  const n2 = await createQueuedNotification("quota_exceeded");
  const quotaWorker = new SmsDispatchWorkerService({
    prisma,
    producer,
    smsConfig: ENABLED_SMS_CONFIG,
    quotaChecker: {
      async hasRemainingQuota() {
        return { allowed: false, reason: "Daily SIM quota reached" };
      },
    },
  });

  await assert.rejects(
    () => quotaWorker.processJob(makeJob(n2.notificationId)),
    (err: any) => err?.category === "GATEWAY_UNAVAILABLE"
  );
  const n2After = await prisma.notification.findUniqueOrThrow({
    where: { id: n2.notificationId },
  });
  assert.equal(n2After.lastErrorCode, "QUOTA_EXCEEDED");
});

test("Failure classification: permanent -> DLQ, retryable up to maxAttempts=3 -> DLQ, timeout -> reconciliation", async () => {
  // 1. Permanent failure -> immediate DLQ
  const perm = await createQueuedNotification("perm_fail");
  const permWorker = new SmsDispatchWorkerService({
    prisma,
    producer,
    smsConfig: ENABLED_SMS_CONFIG,
    provider: {
      name: "android",
      async sendSms() {
        throw new SmsError(400, "Invalid phone", {
          category: "INVALID_PHONE_NUMBER",
        });
      },
      async getMessageStatus() {
        throw new Error("not used");
      },
      async checkHealth() {
        throw new Error("not used");
      },
    },
  });

  await assert.rejects(
    () => permWorker.processJob(makeJob(perm.notificationId)),
    (err: any) => err instanceof UnrecoverableError
  );
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: perm.notificationId } })).status,
    NotificationStatus.DEAD_LETTER
  );
  assert.ok(await dlqInspect.getJob(buildDeadLetterJobId(perm.notificationId)));

  // 2. Retryable failure exhausting DB maxAttempts = 3 -> DLQ
  const ret = await createQueuedNotification("retry_exhaust");
  const retryWorker = new SmsDispatchWorkerService({
    prisma,
    producer,
    smsConfig: ENABLED_SMS_CONFIG,
    provider: {
      name: "android",
      async sendSms() {
        throw new SmsError(500, "Gateway 500", { category: "PROVIDER_ERROR" });
      },
      async getMessageStatus() {
        throw new Error("not used");
      },
      async checkHealth() {
        throw new Error("not used");
      },
    },
  });

  // Attempt 1 -> RETRY_SCHEDULED
  await assert.rejects(() => retryWorker.processJob(makeJob(ret.notificationId)));
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: ret.notificationId } })).status,
    NotificationStatus.RETRY_SCHEDULED
  );
  // Attempt 2 -> RETRY_SCHEDULED
  await assert.rejects(() => retryWorker.processJob(makeJob(ret.notificationId)));
  // Attempt 3 (reaches maxAttempts=3) -> DEAD_LETTER + UnrecoverableError
  await assert.rejects(
    () => retryWorker.processJob(makeJob(ret.notificationId)),
    (err: any) => err instanceof UnrecoverableError
  );
  const retFinal = await prisma.notification.findUniqueOrThrow({
    where: { id: ret.notificationId },
  });
  assert.equal(retFinal.status, NotificationStatus.DEAD_LETTER);
  assert.equal(retFinal.attemptCount, 3);
  assert.ok(await dlqInspect.getJob(buildDeadLetterJobId(ret.notificationId)));

  // 3. Ambiguous timeout -> UNKNOWN_OUTCOME + reconciliation queue (no blind resend)
  const ambig = await createQueuedNotification("timeout_ambig");
  const timeoutWorker = new SmsDispatchWorkerService({
    prisma,
    producer,
    smsConfig: ENABLED_SMS_CONFIG,
    provider: {
      name: "android",
      async sendSms() {
        throw new SmsError(504, "Timeout", { category: "REQUEST_TIMEOUT" });
      },
      async getMessageStatus() {
        throw new Error("not used");
      },
      async checkHealth() {
        throw new Error("not used");
      },
    },
  });

  const ambigRes = await timeoutWorker.processJob(makeJob(ambig.notificationId));
  assert.equal(ambigRes.outcome, "RECONCILE_REQUIRED");
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: ambig.notificationId } })).status,
    NotificationStatus.UNKNOWN_OUTCOME
  );
  assert.ok(await recInspect.getJob(buildReconciliationJobId(ambig.notificationId)));

  // 4. Worker crash recovery (PROCESSING with STARTED attempt) -> UNKNOWN_OUTCOME + reconciliation
  const crashed = await createQueuedNotification("crashed_mid_attempt");
  await prisma.notification.update({
    where: { id: crashed.notificationId },
    data: { status: NotificationStatus.PROCESSING, attemptCount: 1 },
  });
  await prisma.notificationAttempt.create({
    data: {
      adminId,
      notificationId: crashed.notificationId,
      attemptNumber: 1,
      gatewayDeviceId: deviceId,
      status: NotificationAttemptStatus.STARTED,
      startedAt: new Date(Date.now() - 60_000),
    },
  });

  const crashRes = await timeoutWorker.processJob(makeJob(crashed.notificationId));
  assert.equal(crashRes.outcome, "RECONCILE_REQUIRED");
  assert.equal(
    (await prisma.notification.findUniqueOrThrow({ where: { id: crashed.notificationId } })).status,
    NotificationStatus.UNKNOWN_OUTCOME
  );
  assert.ok(await recInspect.getJob(buildReconciliationJobId(crashed.notificationId)));
});

