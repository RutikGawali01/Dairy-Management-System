import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { Redis } from "ioredis";
import { type Job } from "bullmq";
import { NotificationStatus, PrismaClient } from "@prisma/client";
import { cache } from "../services/cache.service.js";
import { NOTIFICATION_EVENTS } from "../modules/notifications/constants/notification-events.js";
import {
  BullMqSmsNotificationProducer,
  buildSmsCorrelationId,
  parseProducerRedisConnectionOptions,
  parseWorkerRedisConnectionOptions,
  resolveQueueRedisUrl,
  type SmsJobData,
} from "../modules/notifications/queues/sms-notification.queue.js";
import { notificationIntentService } from "../modules/notifications/services/notification-intent.service.js";
import type { SmsConfig } from "../modules/notifications/sms/types/sms.types.js";
import type { SmsProvider } from "../modules/notifications/sms/providers/sms-provider.interface.js";
import {
  loadSmsWorkerConfig,
  SmsDispatchWorkerService,
} from "../modules/notifications/workers/sms-dispatch.worker.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test?schema=public";
const TEST_REDIS_URL =
  process.env.TEST_REDIS_URL || "redis://127.0.0.1:6389";

if (TEST_DB_URL.includes("supabase")) {
  throw new Error("Refusing to run Phase 5C tests against Supabase/production DB");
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

const RUN_TAG = `p5c_${Date.now()}`;
let adminId = "";
let customerId = "";
let producer: BullMqSmsNotificationProducer;

async function createQueued(suffix: string) {
  const res = await prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId,
      customerId,
      eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
      referenceId: `${RUN_TAG}_${suffix}`,
      recipientPhone: "9876566666",
      payload: {
        dairyName: "Sahyadri Dairy",
        collectionDate: "2026-12-10",
        shift: "MORNING",
        quantity: "10",
        fat: "4.0",
        rate: "35",
        totalAmount: "350",
      },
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
  return res.notificationId;
}

function makeJob(notificationId: string): Job<SmsJobData> {
  return {
    id: `sms-notification-${notificationId}`,
    data: {
      notificationId,
      adminId,
      correlationId: buildSmsCorrelationId(notificationId),
    },
  } as unknown as Job<SmsJobData>;
}

before(async () => {
  await prisma.$connect();
  producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);

  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 5C Owner",
      mobile: `+919500${RUN_TAG.slice(-6)}1`,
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
    data: { adminId, smsEnabled: true, milkCollectionEnabled: true },
  });

  const customer = await prisma.customer.create({
    data: {
      adminId,
      code: 601,
      name: "Phase 5C Farmer",
      mobile: "9876566666",
      milkType: "COW",
    },
  });
  customerId = customer.id;
  await prisma.customerNotificationPreference.create({
    data: { adminId, customerId, smsConsent: true },
  });

  await prisma.smsGatewayDevice.create({
    data: {
      adminId,
      name: "Primary Device",
      gatewayScope: `local:${RUN_TAG}`,
      externalDeviceId: "dev-p5c",
      isActive: true,
    },
  });
});

after(async () => {
  if (adminId) {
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
  await prisma.$disconnect();
  await producer.close();
});

test("Redis connection separation, QUEUE_REDIS_URL precedence, and worker concurrency default", () => {
  assert.equal(
    resolveQueueRedisUrl(undefined, {
      REDIS_URL: "redis://cache:6379",
      QUEUE_REDIS_URL: "redis://queue:6380",
    }),
    "redis://queue:6380"
  );
  assert.equal(
    resolveQueueRedisUrl(undefined, {
      REDIS_URL: "redis://cache:6379",
    }),
    "redis://cache:6379"
  );

  const prodOpts = parseProducerRedisConnectionOptions(TEST_REDIS_URL);
  assert.equal(prodOpts.maxRetriesPerRequest, 1);
  assert.equal(prodOpts.enableOfflineQueue, false);

  const workOpts = parseWorkerRedisConnectionOptions(TEST_REDIS_URL);
  assert.equal(workOpts.maxRetriesPerRequest, null);
  assert.equal(workOpts.enableOfflineQueue, true);
  assert.equal(typeof workOpts.retryStrategy, "function");

  const workerCfg = loadSmsWorkerConfig({});
  assert.equal(workerCfg.enabled, false);
  assert.equal(workerCfg.concurrency, 1);
});

test("Isolated queue Redis uses noeviction policy and AOF persistence", async () => {
  const client = new Redis(TEST_REDIS_URL);
  try {
    const policy = (await client.config("GET", "maxmemory-policy")) as string[];
    const appendonly = (await client.config("GET", "appendonly")) as string[];
    assert.equal(policy[1], "noeviction");
    assert.equal(appendonly[1], "yes");
  } finally {
    await client.quit();
  }
});

test("Enforces max 1 active SMS dispatch per gateway device across multiple worker instances", async () => {
  const n1 = await createQueued("dev_conc_1");
  const n2 = await createQueued("dev_conc_2");

  let currentInFlight = 0;
  let maxConcurrentInFlight = 0;

  const slowProvider: SmsProvider = {
    name: "android",
    async sendSms(input) {
      currentInFlight++;
      maxConcurrentInFlight = Math.max(maxConcurrentInFlight, currentInFlight);
      await new Promise((r) => setTimeout(r, 80));
      currentInFlight--;
      return {
        success: true,
        provider: "android",
        providerMessageId: `gw_${input.correlationId}`,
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
    provider: slowProvider,
    smsConfig: ENABLED_SMS_CONFIG,
  });
  const w2 = new SmsDispatchWorkerService({
    prisma,
    producer,
    provider: slowProvider,
    smsConfig: ENABLED_SMS_CONFIG,
  });

  const [r1, r2] = await Promise.allSettled([
    w1.processJob(makeJob(n1)),
    w2.processJob(makeJob(n2)),
  ]);

  assert.equal(maxConcurrentInFlight, 1);
  const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
  const rejected = [r1, r2].filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal((rejected[0] as PromiseRejectedResult).reason?.category, "RATE_LIMITED");

  // Second notification did NOT waste an attemptCount when device was busy
  const busyNotifId = r1.status === "rejected" ? n1 : n2;
  const busyNotif = await prisma.notification.findUniqueOrThrow({
    where: { id: busyNotifId },
  });
  assert.equal(busyNotif.attemptCount, 0);

  // Now that device is idle, second notification dispatches cleanly
  const r2Retry = await w2.processJob(makeJob(busyNotifId));
  assert.equal(r2Retry.outcome, "ACCEPTED");
});

test("Application caching remains functional alongside queue configuration", async () => {
  const key = `p5c:cache:${Date.now()}`;
  await cache.set(key, { ok: true }, 30);
  const val = await cache.get<{ ok: boolean }>(key);
  assert.deepEqual(val, { ok: true });
});

