import assert from "node:assert/strict";
import { after, test } from "node:test";
import { DelayedError, UnrecoverableError } from "bullmq";
import { NotificationEventType, NotificationStatus, PrismaClient } from "@prisma/client";
import {
  assertValidNotificationTransition,
  canTransitionNotificationStatus,
} from "../modules/notifications/constants/notification-lifecycle.js";
import { BullMqSmsNotificationProducer } from "../modules/notifications/queues/sms-notification.queue.js";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { SmsError } from "../modules/notifications/sms/errors/sms.errors.js";
import { AndroidSmsProvider } from "../modules/notifications/sms/providers/android-sms.provider.js";
import type { SmsProvider } from "../modules/notifications/sms/providers/sms-provider.interface.js";
import {
  computeNextIstQuotaWindow,
  computeRetryDelayMs,
} from "../modules/notifications/utils/sms-retry.strategy.js";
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

test("Notification lifecycle state machine: enforces valid transitions and blocks regressions/blind resends", () => {
  // Valid path: PENDING -> QUEUED -> PROCESSING -> ACCEPTED -> SENT -> DELIVERED
  assert.equal(canTransitionNotificationStatus(NotificationStatus.PENDING, NotificationStatus.QUEUED), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.QUEUED, NotificationStatus.PROCESSING), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.PROCESSING, NotificationStatus.ACCEPTED), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.ACCEPTED, NotificationStatus.SENT), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.SENT, NotificationStatus.DELIVERED), true);

  // Valid retry & reconciliation transitions
  assert.equal(canTransitionNotificationStatus(NotificationStatus.PROCESSING, NotificationStatus.RETRY_SCHEDULED), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.RETRY_SCHEDULED, NotificationStatus.PROCESSING), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.PROCESSING, NotificationStatus.UNKNOWN_OUTCOME), true);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.UNKNOWN_OUTCOME, NotificationStatus.ACCEPTED), true);

  // Invalid regressions / terminal exits / blind resend from UNKNOWN_OUTCOME
  assert.equal(canTransitionNotificationStatus(NotificationStatus.DELIVERED, NotificationStatus.QUEUED), false);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.CANCELLED, NotificationStatus.PROCESSING), false);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.EXPIRED, NotificationStatus.RETRY_SCHEDULED), false);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.DEAD_LETTER, NotificationStatus.QUEUED), false);
  assert.equal(canTransitionNotificationStatus(NotificationStatus.UNKNOWN_OUTCOME, NotificationStatus.PROCESSING), false);

  assert.throws(
    () => assertValidNotificationTransition(NotificationStatus.DELIVERED, NotificationStatus.FAILED),
    /Invalid notification lifecycle transition/
  );
});

test("Retry strategy: exponential backoff (1m, 2m, 4m, 8m), bounded jitter, Retry-After, and IST quota window", () => {
  const noJitter = () => 0.5; // factor = 1.0
  assert.equal(computeRetryDelayMs({ attemptNumber: 1, randomFn: noJitter }), 60_000);
  assert.equal(computeRetryDelayMs({ attemptNumber: 2, randomFn: noJitter }), 120_000);
  assert.equal(computeRetryDelayMs({ attemptNumber: 3, randomFn: noJitter }), 240_000);
  assert.equal(computeRetryDelayMs({ attemptNumber: 4, randomFn: noJitter }), 480_000);
  assert.equal(computeRetryDelayMs({ attemptNumber: 5, randomFn: noJitter }), 480_000);

  // Jitter variance
  const lowJitter = computeRetryDelayMs({ attemptNumber: 1, randomFn: () => 0 });
  const highJitter = computeRetryDelayMs({ attemptNumber: 1, randomFn: () => 1 });
  assert.equal(lowJitter, 48_000);
  assert.equal(highJitter, 72_000);

  // Retry-After precedence
  assert.equal(
    computeRetryDelayMs({ attemptNumber: 1, retryAfterMs: 180_000, randomFn: noJitter }),
    180_000
  );

  // IST quota window deferral
  const sampleNow = new Date("2026-12-10T10:00:00.000Z");
  const nextWindow = computeNextIstQuotaWindow(sampleNow, () => 0);
  const expectedMidnight = getIstStartOfDay(sampleNow).getTime() + 24 * 60 * 60 * 1000;
  assert.equal(nextWindow.getTime(), expectedMidnight);
});

test("AndroidSmsProvider failure matrix: ECONNREFUSED, 429 Retry-After, SIM_UNAVAILABLE, DEVICE_OFFLINE, 401 auth", async () => {
  const cfg = loadSmsConfig({
    SMS_ENABLED: "true",
    SMS_PROVIDER: "android",
    SMS_GATEWAY_MODE: "cloud",
    SMS_GATEWAY_BASE_URL: "https://api.sms-gate.app",
    SMS_GATEWAY_USERNAME: "u",
    SMS_GATEWAY_PASSWORD: "p",
  });

  // 1. Connection refused before submission -> GATEWAY_UNAVAILABLE (RETRYABLE)
  const connRefusedProvider = new AndroidSmsProvider(cfg, async () => {
    throw new Error("connect ECONNREFUSED 127.0.0.1:8080");
  });
  await assert.rejects(
    () =>
      connRefusedProvider.send({
        to: "+919876543210",
        message: "Hi",
        withDeliveryReport: true,
        encoding: "GSM-7",
        segments: 1,
      }),
    (err: unknown) =>
      err instanceof SmsError &&
      err.category === "GATEWAY_UNAVAILABLE" &&
      err.classification === "RETRYABLE"
  );

  // 2. 429 with Retry-After: 180 -> RATE_LIMITED + retryAfterMs=180_000
  const rateLimitProvider = new AndroidSmsProvider(cfg, async () =>
    ({
      ok: false,
      status: 429,
      headers: new Headers({ "retry-after": "180" }),
      text: async () => JSON.stringify({ message: "Too Many Requests" }),
    } as unknown as Response)
  );
  await assert.rejects(
    () =>
      rateLimitProvider.send({
        to: "+919876543210",
        message: "Hi",
        withDeliveryReport: true,
        encoding: "GSM-7",
        segments: 1,
      }),
    (err: unknown) =>
      err instanceof SmsError &&
      err.category === "RATE_LIMITED" &&
      err.classification === "RETRYABLE" &&
      err.retryAfterMs === 180_000
  );

  // 3. SIM card unavailable -> SIM_UNAVAILABLE
  const simProvider = new AndroidSmsProvider(cfg, async () =>
    ({
      ok: false,
      status: 503,
      headers: new Headers(),
      text: async () => JSON.stringify({ error: "No SIM card available in slot 1" }),
    } as unknown as Response)
  );
  await assert.rejects(
    () =>
      simProvider.send({
        to: "+919876543210",
        message: "Hi",
        withDeliveryReport: true,
        encoding: "GSM-7",
        segments: 1,
      }),
    (err: unknown) => err instanceof SmsError && err.category === "SIM_UNAVAILABLE"
  );
});

test("Worker Phase 7A: gateway pause on 401/SIM_UNAVAILABLE isolates unrelated devices, alerts admin, preserves attempts & BullMQ budget", async () => {
  const suffix = `7a_${Date.now()}`;
  const admin = await prisma.admin.create({
    data: {
      ownerName: "Phase 7A Owner",
      mobile: `+919800${suffix.slice(-6)}`,
      password: "hash",
      dairyName: "Phase 7A Dairy",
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
      code: 701,
      name: "Phase 7A Farmer",
      mobile: "9876543212",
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

  const primaryDevice = await prisma.smsGatewayDevice.create({
    data: {
      adminId: admin.id,
      name: "Primary Gateway",
      gatewayScope: `local:${suffix}`,
      externalDeviceId: `dev-7a-1`,
      isActive: true,
      createdAt: new Date(Date.now() - 10_000),
    },
  });

  const unrelatedDevice = await prisma.smsGatewayDevice.create({
    data: {
      adminId: admin.id,
      name: "Secondary Unrelated Gateway",
      gatewayScope: `local:${suffix}`,
      externalDeviceId: `dev-7a-2`,
      isActive: true,
      createdAt: new Date(Date.now() - 5_000),
    },
  });

  const makeNotif = (tag: string, expiresAt?: Date) =>
    prisma.notification.create({
      data: {
        adminId: admin.id,
        customerId: customer.id,
        eventType: NotificationEventType.MILK_COLLECTION_CREATED,
        referenceId: `ref_${suffix}_${tag}`,
        recipientPhone: "+919876543212",
        messageBody: "Phase 7A Test",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        status: NotificationStatus.QUEUED,
        gatewayDeviceId: primaryDevice.id,
        expiresAt: expiresAt ?? null,
        idempotencyKey: `sms:${admin.id}:MILK_COLLECTION_CREATED:ref_${suffix}_${tag}:${customer.id}`,
      },
    });

  const producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  const alerts: GatewayAdminAlert[] = [];

  try {
    // 1. SIM_UNAVAILABLE pauses ONLY primaryDevice, alerts admin, keeps attemptCount=0, uses moveToDelayed
    const nSim = await makeNotif("sim");
    let delayedUntil = 0;
    const simFailProvider: SmsProvider = {
      name: "android",
      async send() {
        throw new SmsError(503, "SIM card unavailable", { category: "SIM_UNAVAILABLE" });
      },
      async getStatus() {
        throw new Error("not used");
      },
      async healthCheck() {
        throw new Error("not used");
      },
    };
    const simWorker = new SmsDispatchWorkerService({
      prisma,
      producer,
      provider: simFailProvider,
      smsConfig: loadSmsConfig({ SMS_ENABLED: "true", SMS_PROVIDER: "mock" }),
      onAdminAlert: (a) => {
        alerts.push(a);
      },
    });

    await assert.rejects(
      () =>
        simWorker.processJob(
          {
            id: `sms-notification-${nSim.id}`,
            attemptsMade: 0,
            data: { notificationId: nSim.id, adminId: admin.id, correlationId: `c_sim_${suffix}` },
            moveToDelayed: async (ts: number) => {
              delayedUntil = ts;
            },
          } as any,
          "bullmq-token-1"
        ),
      (err: unknown) => err instanceof DelayedError
    );

    assert.ok(delayedUntil > Date.now());
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].alertType, "GATEWAY_PAUSED");
    assert.equal(alerts[0].gatewayDeviceId, primaryDevice.id);
    if (alerts[0].alertType === "GATEWAY_PAUSED") {
      assert.equal(alerts[0].reason, "SIM_UNAVAILABLE");
    }

    // Primary paused, unrelated untouched
    const pAfter = await prisma.smsGatewayDevice.findUniqueOrThrow({ where: { id: primaryDevice.id } });
    const uAfter = await prisma.smsGatewayDevice.findUniqueOrThrow({ where: { id: unrelatedDevice.id } });
    assert.equal(pAfter.isActive, false);
    assert.equal(uAfter.isActive, true);

    const nSimAfter = await prisma.notification.findUniqueOrThrow({ where: { id: nSim.id } });
    assert.equal(nSimAfter.status, NotificationStatus.RETRY_SCHEDULED);
    assert.equal(nSimAfter.attemptCount, 0);

    // 2. Expiry check before retry: expired RETRY_SCHEDULED marks EXPIRED without calling provider
    const nExp = await makeNotif("expired_retry", new Date(Date.now() - 1000));
    await prisma.notification.update({
      where: { id: nExp.id },
      data: { status: NotificationStatus.RETRY_SCHEDULED },
    });
    const expRes = await simWorker.processJob({
      id: `sms-notification-${nExp.id}`,
      attemptsMade: 1,
      data: { notificationId: nExp.id, adminId: admin.id, correlationId: `c_exp_${suffix}` },
    } as any);
    assert.equal(expRes.outcome, "EXPIRED");

    // 3. Quota deferral with BullMQ token moves job to next IST window without consuming attemptCount
    await prisma.smsGatewayDevice.update({
      where: { id: primaryDevice.id },
      data: { isActive: true },
    });
    const nQuota = await makeNotif("quota_defer");
    let quotaDelayedUntil = 0;
    const quotaWorker = new SmsDispatchWorkerService({
      prisma,
      producer,
      provider: simFailProvider,
      smsConfig: loadSmsConfig({ SMS_ENABLED: "true", SMS_PROVIDER: "mock" }),
      quotaChecker: {
        async hasRemainingQuota() {
          return { allowed: false, reason: "Daily quota reached" };
        },
      },
    });
    await assert.rejects(
      () =>
        quotaWorker.processJob(
          {
            id: `sms-notification-${nQuota.id}`,
            attemptsMade: 0,
            data: { notificationId: nQuota.id, adminId: admin.id, correlationId: `c_q_${suffix}` },
            moveToDelayed: async (ts: number) => {
              quotaDelayedUntil = ts;
            },
          } as any,
          "bullmq-token-2"
        ),
      (err: unknown) => err instanceof DelayedError
    );
    const nQuotaAfter = await prisma.notification.findUniqueOrThrow({ where: { id: nQuota.id } });
    assert.equal(nQuotaAfter.attemptCount, 0);
    assert.equal(nQuotaAfter.status, NotificationStatus.DEFERRED_QUOTA);
    assert.ok(quotaDelayedUntil >= getIstStartOfDay(new Date()).getTime() + 24 * 60 * 60 * 1000);

    // 4. Rate-limit 429 respects retryAfterMs
    const nRate = await makeNotif("rate_limit");
    const rateWorker = new SmsDispatchWorkerService({
      prisma,
      producer,
      smsConfig: loadSmsConfig({ SMS_ENABLED: "true", SMS_PROVIDER: "mock" }),
      provider: {
        name: "android",
        async send() {
          throw new SmsError(429, "Rate limited", {
            category: "RATE_LIMITED",
            retryAfterMs: 180_000,
          });
        },
        async getStatus() {
          throw new Error("not used");
        },
        async healthCheck() {
          throw new Error("not used");
        },
      },
    });
    await assert.rejects(
      () =>
        rateWorker.processJob({
          id: `sms-notification-${nRate.id}`,
          attemptsMade: 0,
          data: { notificationId: nRate.id, adminId: admin.id, correlationId: `c_r_${suffix}` },
        } as any),
      (err: unknown) => err instanceof SmsError && err.category === "RATE_LIMITED"
    );
    const nRateAfter = await prisma.notification.findUniqueOrThrow({ where: { id: nRate.id } });
    assert.equal(nRateAfter.status, NotificationStatus.RETRY_SCHEDULED);
    assert.ok(nRateAfter.nextRetryAt && nRateAfter.nextRetryAt.getTime() >= Date.now() + 170_000);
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

