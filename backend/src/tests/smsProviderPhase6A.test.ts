import assert from "node:assert/strict";
import { after, test } from "node:test";
import { NotificationEventType, NotificationStatus, PrismaClient } from "@prisma/client";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { SmsError } from "../modules/notifications/sms/errors/sms.errors.js";
import { AndroidSmsProvider } from "../modules/notifications/sms/providers/android-sms.provider.js";
import { MockSmsProvider } from "../modules/notifications/sms/providers/mock-sms.provider.js";
import { createSmsProvider } from "../modules/notifications/sms/providers/sms-provider.factory.js";
import type { SmsProvider } from "../modules/notifications/sms/providers/sms-provider.interface.js";
import { SmsService } from "../modules/notifications/sms/services/sms.service.js";
import type { SmsConfig } from "../modules/notifications/sms/types/sms.types.js";
import { SmsDispatchWorkerService } from "../modules/notifications/workers/sms-dispatch.worker.js";
import { BullMqSmsNotificationProducer } from "../modules/notifications/queues/sms-notification.queue.js";

const TEST_DB_URL =
  process.env.DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test";
const TEST_REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6389";

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

function buildAndroidConfig(overrides: Partial<SmsConfig> = {}): SmsConfig {
  return {
    enabled: true,
    provider: "android",
    mode: "local",
    baseUrl: "http://192.168.1.50:8080",
    username: "sms-user",
    password: "sms-password",
    timeoutMs: 3000,
    deviceId: "dev-android-1",
    ...overrides,
  };
}

function makeFakeResponse(status: number, body: unknown): Response {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => (typeof body === "string" ? JSON.parse(body) : body),
  } as unknown as Response;
}

after(async () => {
  await prisma.$disconnect();
});

test("Config & Factory: loadSmsConfig allows mock provider without gateway credentials and factory resolves both providers", () => {
  const mockConfig = loadSmsConfig({
    SMS_ENABLED: "true",
    SMS_PROVIDER: "mock",
    SMS_GATEWAY_DEVICE_ID: "mock-dev-99",
  });
  assert.equal(mockConfig.enabled, true);
  assert.equal(mockConfig.provider, "mock");

  const mockProvider: SmsProvider = createSmsProvider(mockConfig);
  assert.ok(mockProvider instanceof MockSmsProvider);
  assert.equal(mockProvider.name, "mock");

  const androidProvider: SmsProvider = createSmsProvider(buildAndroidConfig());
  assert.ok(androidProvider instanceof AndroidSmsProvider);
  assert.equal(androidProvider.name, "android");
});

test("MockSmsProvider: supports send, getStatus, healthCheck, retryable, permanent, and ambiguous outcomes without network calls", async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error("MockSmsProvider must never call fetch");
  }) as typeof fetch;

  try {
    const provider = new MockSmsProvider({ deviceId: "mock-sim-1" });

    const healthUp = await provider.healthCheck();
    assert.equal(healthUp.reachable, true);
    assert.equal(healthUp.status, "up");

    const sendResult = await provider.send({
      to: "+919876543210",
      message: "Milk collected 10L",
      correlationId: "corr-6a-1",
      withDeliveryReport: true,
      encoding: "GSM-7",
      segments: 1,
    });
    assert.equal(sendResult.success, true);
    assert.equal(sendResult.provider, "mock");
    assert.equal(sendResult.status, "ACCEPTED");
    assert.equal(sendResult.deviceId, "mock-sim-1");
    assert.equal(sendResult.correlationId, "corr-6a-1");
    assert.ok(sendResult.providerMessageId);

    const statusInitial = await provider.getStatus(sendResult.providerMessageId);
    assert.equal(statusInitial.status, "ACCEPTED");

    provider.setMessageStatus(sendResult.providerMessageId, "DELIVERED");
    const statusDelivered = await provider.getStatus(sendResult.providerMessageId);
    assert.equal(statusDelivered.status, "DELIVERED");

    // Retryable failure
    provider.setOutcomeMode("retryable_failure");
    await assert.rejects(
      () =>
        provider.send({
          to: "+919876543210",
          message: "Retry test",
          withDeliveryReport: true,
          encoding: "GSM-7",
          segments: 1,
        }),
      (err: unknown) =>
        err instanceof SmsError &&
        err.classification === "RETRYABLE" &&
        err.category === "GATEWAY_UNAVAILABLE"
    );

    // Permanent failure
    provider.setOutcomeMode("permanent_failure");
    await assert.rejects(
      () =>
        provider.send({
          to: "+919876543210",
          message: "Permanent test",
          withDeliveryReport: true,
          encoding: "GSM-7",
          segments: 1,
        }),
      (err: unknown) =>
        err instanceof SmsError &&
        err.classification === "PERMANENT" &&
        err.category === "INVALID_PHONE_NUMBER"
    );

    // Ambiguous outcome
    provider.setOutcomeMode("ambiguous_outcome");
    await assert.rejects(
      () =>
        provider.send({
          to: "+919876543210",
          message: "Ambiguous test",
          withDeliveryReport: true,
          encoding: "GSM-7",
          segments: 1,
        }),
      (err: unknown) =>
        err instanceof SmsError &&
        err.classification === "RECONCILE_REQUIRED" &&
        err.category === "REQUEST_TIMEOUT"
    );

    // Health degraded/down
    provider.setHealthStatus("down");
    const healthDown = await provider.healthCheck();
    assert.equal(healthDown.reachable, false);
    assert.equal(healthDown.status, "down");

    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AndroidSmsProvider: standardized send, getStatus, healthCheck, and failure classification with mocked HTTP", async () => {
  let activeMockFetch: typeof fetch = async () => {
    throw new Error("Mock fetch not configured");
  };
  const provider = new AndroidSmsProvider(
    buildAndroidConfig({ mode: "cloud" }),
    (input, init) => activeMockFetch(input, init)
  );

  // 1. Send
  let capturedUrl = "";
  let capturedAuth = "";
  activeMockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    const headers = (init?.headers || {}) as Record<string, string>;
    capturedAuth = headers.Authorization || "";
    return makeFakeResponse(202, {
      id: "android-gw-100",
      state: "Pending",
      deviceId: "dev-android-1",
      recipients: [{ phoneNumber: "+919876543210", state: "Pending" }],
    });
  }) as typeof fetch;

  const sendRes = await provider.send({
    to: "+919876543210",
    message: "Sai Dairy test",
    correlationId: "corr-android-1",
    withDeliveryReport: true,
    encoding: "GSM-7",
    segments: 1,
  });
  assert.equal(capturedUrl, "http://192.168.1.50:8080/3rdparty/v1/messages");
  assert.ok(capturedAuth.startsWith("Basic "));
  assert.equal(sendRes.providerMessageId, "android-gw-100");
  assert.equal(sendRes.status, "QUEUED");

  // 2. getStatus
  activeMockFetch = (async (input: RequestInfo | URL) => {
    capturedUrl = String(input);
    return makeFakeResponse(200, {
      id: "android-gw-100",
      state: "Delivered",
      recipients: [{ phoneNumber: "+919876543210", state: "Delivered" }],
    });
  }) as typeof fetch;

  const statusRes = await provider.getStatus("android-gw-100");
  assert.equal(capturedUrl, "http://192.168.1.50:8080/3rdparty/v1/messages/android-gw-100");
  assert.equal(statusRes.status, "DELIVERED");

  // 3. healthCheck up & degraded
  activeMockFetch = (async () => makeFakeResponse(200, { status: "ok" })) as typeof fetch;
  const upHealth = await provider.healthCheck();
  assert.equal(upHealth.reachable, true);
  assert.equal(upHealth.status, "up");

  activeMockFetch = (async () => makeFakeResponse(503, { error: "busy" })) as typeof fetch;
  const degradedHealth = await provider.healthCheck();
  assert.equal(degradedHealth.reachable, false);
  assert.equal(degradedHealth.status, "degraded");

  // 4. Timeout -> RECONCILE_REQUIRED
  activeMockFetch = (async () => {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }) as typeof fetch;
  await assert.rejects(
    () =>
      provider.send({
        to: "+919876543210",
        message: "Timeout",
        withDeliveryReport: true,
        encoding: "GSM-7",
        segments: 1,
      }),
    (err: unknown) =>
      err instanceof SmsError &&
      err.category === "REQUEST_TIMEOUT" &&
      err.classification === "RECONCILE_REQUIRED"
  );

  // 5. 401 -> PERMANENT
  activeMockFetch = (async () => makeFakeResponse(401, { message: "Unauthorized" })) as typeof fetch;
  await assert.rejects(
    () =>
      provider.send({
        to: "+919876543210",
        message: "Auth fail",
        withDeliveryReport: true,
        encoding: "GSM-7",
        segments: 1,
      }),
    (err: unknown) =>
      err instanceof SmsError &&
      err.category === "AUTHENTICATION_FAILED" &&
      err.classification === "PERMANENT"
  );
});

test("SmsService: works seamlessly with MockSmsProvider resolved from config", async () => {
  const config = loadSmsConfig({
    SMS_ENABLED: "true",
    SMS_PROVIDER: "mock",
  });
  const smsService = new SmsService(config);

  const result = await smsService.sendSms({
    to: "9876543210",
    message: "DairyFlow Phase 6A mock test",
    correlationId: "svc-6a-1",
  });
  assert.equal(result.success, true);
  assert.equal(result.provider, "mock");
  assert.equal(result.recipient, "+919876543210");
  assert.ok(result.providerMessageId);

  const status = await smsService.getMessageStatus(result.providerMessageId);
  assert.equal(status.provider, "mock");
  assert.equal(status.status, "ACCEPTED");

  const health = await smsService.checkGatewayHealth();
  assert.equal(health.reachable, true);
  assert.equal(health.status, "up");
});

test("SmsDispatchWorkerService: dispatches cleanly using MockSmsProvider through SmsProvider abstraction", async () => {
  const suffix = `6a_${Date.now()}`;
  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 6A Owner",
      mobile: `+919600${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Phase 6A Dairy",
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
      code: 601,
      name: "Test Farmer",
      mobile: "9876543210",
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
      name: "Mock Gateway",
      gatewayScope: `local:${suffix}`,
      externalDeviceId: `mock-dev-${suffix}`,
      isActive: true,
    },
  });

  const notification = await prisma.notification.create({
    data: {
      adminId: admin.id,
      customerId: customer.id,
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      referenceId: `ref_${suffix}`,
      recipientPhone: "+919876543210",
      messageBody: "Phase 6A Milk: 10L",
      templateVersion: "v1.0.0",
      priority: "NORMAL",
      status: NotificationStatus.QUEUED,
      gatewayDeviceId: device.id,
      idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_${suffix}:${customer.id}`,
    },
  });

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);

  const mockProvider = new MockSmsProvider({ deviceId: device.externalDeviceId });
  const worker = new SmsDispatchWorkerService({
    prisma,
    producer,
    provider: mockProvider,
    smsConfig: loadSmsConfig({ SMS_ENABLED: "true", SMS_PROVIDER: "mock" }),
  });

  try {
    const res = await worker.processJob({
      id: `sms-notification-${notification.id}`,
      attemptsMade: 0,
      data: {
        notificationId: notification.id,
        adminId: admin.id,
        correlationId: `corr_${suffix}`,
      },
    } as any);

    assert.equal(res.outcome, "ACCEPTED");
    assert.equal(mockProvider.getRecordedRequests().length, 1);

    const updated = await prisma.notification.findUniqueOrThrow({
      where: { id: notification.id },
    });
    assert.equal(updated.status, NotificationStatus.ACCEPTED);
    assert.ok(updated.gatewayMessageId?.startsWith("mock-msg-"));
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
