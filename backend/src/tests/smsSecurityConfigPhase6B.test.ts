import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { NotificationEventType, NotificationStatus, PrismaClient } from "@prisma/client";
import {
  buildDispatchDefaultJobOptions,
  loadSmsQueueConfig,
} from "../modules/notifications/queues/notification-queues.config.js";
import { BullMqSmsNotificationProducer } from "../modules/notifications/queues/sms-notification.queue.js";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { MockSmsProvider } from "../modules/notifications/sms/providers/mock-sms.provider.js";
import { SmsService } from "../modules/notifications/sms/services/sms.service.js";
import {
  DatabaseSmsDailyQuotaChecker,
  loadSmsWorkerConfig,
  SmsDispatchWorkerService,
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

test("SMS disabled behavior: defaults safely, rejects invalid provider, and skips gateway sends", async () => {
  const cfg = loadSmsConfig({});
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.provider, "android");
  assert.equal(cfg.timeoutMs, 10_000);
  assert.equal(cfg.maxAttempts, 5);
  assert.equal(cfg.dailySegmentLimit, 100);

  const mockProvider = new MockSmsProvider();
  const smsService = new SmsService(cfg, mockProvider);
  const res = await smsService.sendSms({
    to: "9876543210",
    message: "Should not send",
  });
  assert.equal(res.skipped, true);
  assert.equal(res.status, "SKIPPED_DISABLED");
  assert.equal(mockProvider.getRecordedRequests().length, 0);

  assert.throws(
    () => loadSmsConfig({ SMS_ENABLED: "false", SMS_PROVIDER: "twilio" }),
    /Invalid SMS configuration/
  );
});

test("Environment validation: enforces Android credentials, numeric bounds, worker concurrency, and SMS_WEBHOOK_SECRET", () => {
  assert.throws(
    () =>
      loadSmsConfig({
        SMS_ENABLED: "true",
        SMS_PROVIDER: "android",
      }),
    /SMS_GATEWAY_BASE_URL/
  );

  assert.throws(
    () =>
      loadSmsConfig({
        SMS_ENABLED: "true",
        SMS_PROVIDER: "mock",
        SMS_GATEWAY_TIMEOUT_MS: "500",
      }),
    /SMS_GATEWAY_TIMEOUT_MS/
  );

  assert.throws(
    () =>
      loadSmsConfig({
        SMS_ENABLED: "true",
        SMS_PROVIDER: "mock",
        SMS_DAILY_SEGMENT_LIMIT: "0",
      }),
    /SMS_DAILY_SEGMENT_LIMIT/
  );

  assert.throws(
    () =>
      loadSmsConfig({
        SMS_ENABLED: "true",
        SMS_PROVIDER: "mock",
        SMS_MAX_ATTEMPTS: "0",
      }),
    /SMS_MAX_ATTEMPTS/
  );

  assert.throws(
    () => loadSmsWorkerConfig({ SMS_WORKER_CONCURRENCY: "0" }),
    /SMS_WORKER_CONCURRENCY/
  );
  assert.throws(
    () => loadSmsWorkerConfig({ SMS_WORKER_CONCURRENCY: "abc" }),
    /SMS_WORKER_CONCURRENCY/
  );

  const workerCfg = loadSmsWorkerConfig({});
  assert.equal(workerCfg.concurrency, 1);

  const customCfg = loadSmsConfig({
    SMS_ENABLED: "true",
    SMS_PROVIDER: "android",
    SMS_GATEWAY_MODE: "cloud",
    SMS_GATEWAY_BASE_URL: "https://api.sms-gate.app",
    SMS_GATEWAY_USERNAME: "gw-user",
    SMS_GATEWAY_PASSWORD: "gw-secret-password",
    SMS_GATEWAY_TIMEOUT_MS: "15000",
    SMS_MAX_ATTEMPTS: "5",
    SMS_DAILY_SEGMENT_LIMIT: "100",
    SMS_WEBHOOK_SECRET: "whsec_test_123",
  });
  assert.equal(customCfg.timeoutMs, 15_000);
  assert.equal(customCfg.maxAttempts, 5);
  assert.equal(customCfg.dailySegmentLimit, 100);
  assert.equal(customCfg.webhookSecret, "whsec_test_123");

  const queueCfg = loadSmsQueueConfig({ SMS_MAX_ATTEMPTS: "5" });
  const jobOpts = buildDispatchDefaultJobOptions(queueCfg);
  assert.equal(jobOpts.attempts, 5);
});

test("Security: config summary & service outputs do not expose gateway credentials", async () => {
  const cfg = loadSmsConfig({
    SMS_ENABLED: "true",
    SMS_PROVIDER: "mock",
    SMS_GATEWAY_USERNAME: "secret-user-name",
    SMS_GATEWAY_PASSWORD: "super-secret-password",
    SMS_WEBHOOK_SECRET: "super-webhook-secret",
  });
  const service = new SmsService(cfg);
  const summarySerialized = JSON.stringify(service.getConfigSummary());
  assert.ok(!summarySerialized.includes("secret-user-name"));
  assert.ok(!summarySerialized.includes("super-secret-password"));
  assert.ok(!summarySerialized.includes("super-webhook-secret"));

  const sendResult = await service.sendSms({
    to: "9876543210",
    message: "Sanitized output test",
    correlationId: "sec-6b-1",
  });
  const sendSerialized = JSON.stringify(sendResult);
  assert.ok(!sendSerialized.includes("secret-user-name"));
  assert.ok(!sendSerialized.includes("super-secret-password"));
  assert.ok(!sendSerialized.includes("super-webhook-secret"));
});

test("Security boundaries: no gateway credentials in frontend/AI service and no public SMS send endpoint", () => {
  const repoRoot = path.resolve(process.cwd(), "..");
  const frontendSrc = path.join(repoRoot, "frontend", "src");
  const aiSrc = path.join(repoRoot, "spring-ai-service", "src");
  const routesDir = path.join(repoRoot, "backend", "src", "routes");

  const forbiddenPatterns = [
    "SMS_GATEWAY_USERNAME",
    "SMS_GATEWAY_PASSWORD",
    "SMS_WEBHOOK_SECRET",
    "3rdparty/v1/messages",
  ];

  const scanDir = (dir: string, matcher: (content: string, file: string) => void) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDir(fullPath, matcher);
      } else if (/\.(ts|tsx|java|yml|properties)$/.test(entry.name)) {
        const content = fs.readFileSync(fullPath, "utf-8");
        matcher(content, fullPath);
      }
    }
  };

  scanDir(frontendSrc, (content, file) => {
    for (const pat of forbiddenPatterns) {
      assert.equal(content.includes(pat), false, `Unexpected ${pat} in ${file}`);
    }
  });

  scanDir(aiSrc, (content, file) => {
    for (const pat of forbiddenPatterns) {
      assert.equal(content.includes(pat), false, `Unexpected ${pat} in ${file}`);
    }
  });

  scanDir(routesDir, (content, file) => {
    assert.equal(
      content.includes("SmsService") || content.includes("sendSms"),
      false,
      `Unexpected public/route SMS dispatch in ${file}`
    );
  });
});

test("Quota & Attempt Limit: DatabaseSmsDailyQuotaChecker enforces SMS_DAILY_SEGMENT_LIMIT and preserves DB maxAttempts=3 ceiling", async () => {
  const suffix = `6b_${Date.now()}`;
  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 6B Owner",
      mobile: `+919700${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Phase 6B Dairy",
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
      code: 602,
      name: "Quota Farmer",
      mobile: "9876543211",
      milkType: "COW",
    },
  });

  await prisma.notificationSettings.create({
    data: {
      adminId: admin.id,
      smsEnabled: true,
      milkCollectionEnabled: true,
    },
  });

  await prisma.customerNotificationPreference.create({
    data: {
      adminId: admin.id,
      customerId: customer.id,
      smsConsent: true,
    },
  });

  const device = await prisma.smsGatewayDevice.create({
    data: {
      adminId: admin.id,
      name: "Quota Mock Device",
      gatewayScope: `local:${suffix}`,
      externalDeviceId: `mock-6b-${suffix}`,
      isActive: true,
    },
  });

  const todayIst = getIstStartOfDay(new Date());
  await prisma.smsUsage.create({
    data: {
      adminId: admin.id,
      gatewayDeviceId: device.id,
      usageDate: todayIst,
      segmentCount: 99,
    },
  });

  // 1. Direct quota checker test with default 100 limit
  const checker = new DatabaseSmsDailyQuotaChecker(prisma, 100);
  const ok1 = await checker.hasRemainingQuota({
    adminId: admin.id,
    gatewayDeviceId: device.id,
    usageDate: todayIst,
    requiredSegments: 1,
  });
  assert.equal(ok1.allowed, true);

  const blocked2 = await checker.hasRemainingQuota({
    adminId: admin.id,
    gatewayDeviceId: device.id,
    usageDate: todayIst,
    requiredSegments: 2,
  });
  assert.equal(blocked2.allowed, false);

  // 2. End-to-end worker enforcement using smsConfig.dailySegmentLimit=100 default checker
  const longMessage = "A".repeat(170); // 2 GSM-7 segments -> 99 + 2 = 101 > 100
  const notification = await prisma.notification.create({
    data: {
      adminId: admin.id,
      customerId: customer.id,
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      referenceId: `ref_${suffix}`,
      recipientPhone: "+919876543211",
      messageBody: longMessage,
      templateVersion: "v1.0.0",
      priority: "NORMAL",
      status: NotificationStatus.QUEUED,
      gatewayDeviceId: device.id,
      idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_${suffix}:${customer.id}`,
    },
  });
  // Verify DB default maxAttempts remains 3 even when SMS_MAX_ATTEMPTS=5
  assert.equal(notification.maxAttempts, 3);

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const mockProvider = new MockSmsProvider({ deviceId: device.externalDeviceId });
  const smsConfig = loadSmsConfig({
    SMS_ENABLED: "true",
    SMS_PROVIDER: "mock",
    SMS_MAX_ATTEMPTS: "5",
    SMS_DAILY_SEGMENT_LIMIT: "100",
  });

  const worker = new SmsDispatchWorkerService({
    prisma,
    producer,
    provider: mockProvider,
    smsConfig,
  });

  try {
    await assert.rejects(
      () =>
        worker.processJob({
          id: `sms-notification-${notification.id}`,
          attemptsMade: 0,
          data: {
            notificationId: notification.id,
            adminId: admin.id,
            correlationId: `corr_${suffix}`,
          },
        } as any),
      /Daily SMS segment limit exceeded/
    );

    assert.equal(mockProvider.getRecordedRequests().length, 0);
    const afterQuota = await prisma.notification.findUniqueOrThrow({
      where: { id: notification.id },
    });
    assert.equal(afterQuota.lastErrorCode, "QUOTA_EXCEEDED");
    assert.equal(afterQuota.status, NotificationStatus.RETRY_SCHEDULED);
    assert.equal(afterQuota.attemptCount, 0);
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

