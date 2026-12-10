import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { Queue, UnrecoverableError, Worker } from "bullmq";
import {
  CollectionShift,
  CollectionType,
  MilkType,
  NotificationAttemptStatus,
  NotificationEventType,
  NotificationPriority,
  NotificationStatus,
  PaymentPeriod,
  PrismaClient,
  SmsReservationStatus,
} from "@prisma/client";
import { getIstStartOfDay } from "../modules/rateChart/utils/dateUtils.js";
import {
  BullMqSmsNotificationProducer,
  parseRedisConnectionOptions,
} from "../modules/notifications/queues/sms-notification.queue.js";
import { SMS_QUEUE_NAMES } from "../modules/notifications/queues/notification-queues.config.js";
import { OutboxReconciliationService } from "../modules/notifications/services/outbox-reconciliation.service.js";
import { loadOutboxConfig } from "../modules/notifications/config/outbox.config.js";
import {
  SmsGatewayWebhookService,
} from "../modules/notifications/services/sms-gateway-webhook.service.js";
import { SmsUsageService } from "../modules/notifications/services/sms-usage.service.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test?schema=public";
const TEST_REDIS_URL =
  process.env.QUEUE_REDIS_URL ||
  process.env.REDIS_URL ||
  "redis://127.0.0.1:6389";

if (TEST_DB_URL.includes("supabase")) {
  throw new Error("Refusing to run Phase 10 tests against Supabase/production DB");
}

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

const WEBHOOK_SECRET = "whsec_phase10_super_secret_key_12345";
const RUN_TAG = `p10_${Date.now()}`;

let adminAId = "";
let adminBId = "";
let customerAId = "";
let customerBId = "";
let deviceAId = "";
let deviceBId = "";
const deviceAExternalId = `ext-dev-a-${RUN_TAG}`;
const deviceBExternalId = `ext-dev-b-${RUN_TAG}`;

let producer: BullMqSmsNotificationProducer;
let webhookService: SmsGatewayWebhookService;
let usageService: SmsUsageService;

function signPayload(rawBody: string, timestampSec: number, secret = WEBHOOK_SECRET) {
  const ts = String(timestampSec);
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${rawBody}${ts}`, "utf8")
    .digest("hex");
  return { ts, sig };
}

async function cleanupFixtures() {
  const adminIds = [adminAId, adminBId].filter(Boolean);
  if (adminIds.length === 0) return;

  await prisma.notificationOutbox.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.notificationAttempt.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.notification.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.smsUsage.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.smsGatewayDevice.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.customer.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.admin.deleteMany({ where: { id: { in: adminIds } } });
}

before(async () => {
  producer = new BullMqSmsNotificationProducer(TEST_REDIS_URL);
  webhookService = new SmsGatewayWebhookService({
    prisma,
    producer,
    webhookSecret: WEBHOOK_SECRET,
  });
  usageService = new SmsUsageService(prisma);

  const adminA = await prisma.admin.create({
    data: {
      ownerName: "Phase10 Owner A",
      mobile: `91${String(Date.now()).slice(-8)}`,
      password: "hash",
      dairyName: "Phase10 Dairy A",
      village: "Pune",
      taluka: "Haveli",
      district: "Pune",
      state: "MH",
      collectionType: CollectionType.FAT_SNF_BASED,
      milkType: MilkType.COW,
      collectionShift: CollectionShift.BOTH,
      paymentPeriod: PaymentPeriod.TEN_DAY,
    },
  });
  adminAId = adminA.id;

  const adminB = await prisma.admin.create({
    data: {
      ownerName: "Phase10 Owner B",
      mobile: `92${String(Date.now()).slice(-8)}`,
      password: "hash",
      dairyName: "Phase10 Dairy B",
      village: "Satara",
      taluka: "Satara",
      district: "Satara",
      state: "MH",
      collectionType: CollectionType.FAT_SNF_BASED,
      milkType: MilkType.COW,
      collectionShift: CollectionShift.BOTH,
      paymentPeriod: PaymentPeriod.TEN_DAY,
    },
  });
  adminBId = adminB.id;

  const custA = await prisma.customer.create({
    data: {
      adminId: adminAId,
      code: 1001,
      name: "Farmer A",
      mobile: "9876543210",
      milkType: MilkType.COW,
    },
  });
  customerAId = custA.id;

  const custB = await prisma.customer.create({
    data: {
      adminId: adminBId,
      code: 1002,
      name: "Farmer B",
      mobile: "9876543211",
      milkType: MilkType.COW,
    },
  });
  customerBId = custB.id;

  const devA = await prisma.smsGatewayDevice.create({
    data: {
      adminId: adminAId,
      name: "Gateway A",
      gatewayScope: "local",
      externalDeviceId: deviceAExternalId,
      simSlot: 1,
      dailySegmentLimit: 100,
      isActive: true,
    },
  });
  deviceAId = devA.id;

  const devB = await prisma.smsGatewayDevice.create({
    data: {
      adminId: adminBId,
      name: "Gateway B",
      gatewayScope: "local",
      externalDeviceId: deviceBExternalId,
      simSlot: 1,
      dailySegmentLimit: 100,
      isActive: true,
    },
  });
  deviceBId = devB.id;
});

after(async () => {
  await cleanupFixtures();
  await producer.close();
  await prisma.$disconnect();
});

test("Phase 10 Auth & Validation: rejects missing/invalid signatures, expired timestamps, and malformed payloads", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    id: "evt-auth-1",
    deviceId: deviceAExternalId,
    event: "sms:sent",
    payload: { messageId: "msg-1" },
  });

  // 1. Missing headers
  await assert.rejects(
    () =>
      webhookService.handleWebhook({
        rawBody: body,
        signatureHeader: undefined,
        timestampHeader: undefined,
      }),
    (err: any) => err.statusCode === 401
  );

  // 2. Wrong signature
  await assert.rejects(
    () =>
      webhookService.handleWebhook({
        rawBody: body,
        signatureHeader: "a".repeat(64),
        timestampHeader: String(nowSec),
      }),
    (err: any) => err.statusCode === 401
  );

  // 3. Expired replay timestamp (10 minutes old)
  const staleSec = nowSec - 600;
  const staleSigned = signPayload(body, staleSec);
  await assert.rejects(
    () =>
      webhookService.handleWebhook({
        rawBody: body,
        signatureHeader: staleSigned.sig,
        timestampHeader: staleSigned.ts,
      }),
    (err: any) => err.statusCode === 401
  );

  // 4. Disabled when webhookSecret is empty
  const disabledService = new SmsGatewayWebhookService({
    prisma,
    webhookSecret: "",
  });
  const validSigned = signPayload(body, nowSec);
  await assert.rejects(
    () =>
      disabledService.handleWebhook({
        rawBody: body,
        signatureHeader: validSigned.sig,
        timestampHeader: validSigned.ts,
      }),
    (err: any) => err.statusCode === 503
  );

  // 5. Missing messageId on sms:sent -> 400
  const invalidBody = JSON.stringify({
    id: "evt-invalid-1",
    deviceId: deviceAExternalId,
    event: "sms:sent",
    payload: {},
  });
  const invalidSigned = signPayload(invalidBody, nowSec);
  await assert.rejects(
    () =>
      webhookService.handleWebhook({
        rawBody: invalidBody,
        signatureHeader: invalidSigned.sig,
        timestampHeader: invalidSigned.ts,
      }),
    (err: any) => err.statusCode === 400
  );

  // 6. system:ping -> ignored cleanly
  const pingBody = JSON.stringify({
    id: "evt-ping-1",
    deviceId: deviceAExternalId,
    event: "system:ping",
    payload: {},
  });
  const pingSigned = signPayload(pingBody, nowSec);
  const pingRes = await webhookService.handleWebhook({
    rawBody: pingBody,
    signatureHeader: pingSigned.sig,
    timestampHeader: pingSigned.ts,
  });
  assert.equal(pingRes.outcome, "IGNORED_NON_DELIVERY_EVENT");
});

test("Phase 10 Lifecycle, Quota & Concurrency: ACCEPTED -> SENT -> DELIVERED, concurrent duplicate webhooks, and out-of-order protection", async () => {
  const msgId = `gw-msg-flow-${Date.now()}`;
  const now = new Date();
  const notif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      referenceId: `ref-flow-${Date.now()}`,
      recipientPhone: "+919876543210",
      messageBody: "Test milk collection SMS",
      templateVersion: "v1.0.0",
      status: NotificationStatus.ACCEPTED,
      priority: NotificationPriority.NORMAL,
      idempotencyKey: `idem-flow-${Date.now()}`,
      gatewayDeviceId: deviceAId,
      gatewayMessageId: msgId,
      attemptCount: 1,
      acceptedAt: now,
    },
  });

  const attempt = await prisma.notificationAttempt.create({
    data: {
      adminId: adminAId,
      notificationId: notif.id,
      attemptNumber: 1,
      gatewayDeviceId: deviceAId,
      simSlot: 1,
      reservedSegments: 1,
      reservationStatus: SmsReservationStatus.RESERVED,
      status: NotificationAttemptStatus.ACCEPTED,
      startedAt: now,
    },
  });

  // Seed reserved usage
  const usageDate = getIstStartOfDay(now);
  await prisma.smsUsage.upsert({
    where: {
      adminId_gatewayDeviceId_simSlot_usageDate: {
        adminId: adminAId,
        gatewayDeviceId: deviceAId,
        simSlot: 1,
        usageDate,
      },
    },
    create: {
      adminId: adminAId,
      gatewayDeviceId: deviceAId,
      simSlot: 1,
      usageDate,
      segmentCount: 0,
      reservedSegments: 1,
    },
    update: {
      reservedSegments: { increment: 1 },
    },
  });

  const baseUsageBefore = await prisma.smsUsage.findUniqueOrThrow({
    where: {
      adminId_gatewayDeviceId_simSlot_usageDate: {
        adminId: adminAId,
        gatewayDeviceId: deviceAId,
        simSlot: 1,
        usageDate,
      },
    },
  });

  const nowSec = Math.floor(Date.now() / 1000);

  // 1. sms:sent
  const sentBody = JSON.stringify({
    id: `evt-sent-${Date.now()}`,
    deviceId: deviceAExternalId,
    event: "sms:sent",
    payload: { messageId: msgId, sentAt: new Date().toISOString() },
  });
  const sentSigned = signPayload(sentBody, nowSec);
  const sentRes = await webhookService.handleWebhook({
    rawBody: sentBody,
    signatureHeader: sentSigned.sig,
    timestampHeader: sentSigned.ts,
  });
  assert.equal(sentRes.outcome, "UPDATED_SENT");
  assert.equal(sentRes.status, NotificationStatus.SENT);

  // 2. Concurrent sms:delivered x5 -> only 1 updates, 4 are DUPLICATE_IGNORED, quota committed exactly once!
  const deliveredPayloads = Array.from({ length: 5 }, (_, i) => {
    const body = JSON.stringify({
      id: `evt-deliv-${i}-${Date.now()}`,
      deviceId: deviceAExternalId,
      event: "sms:delivered",
      payload: { messageId: msgId, deliveredAt: new Date().toISOString() },
    });
    return { body, ...signPayload(body, nowSec) };
  });

  const concurrentResults = await Promise.all(
    deliveredPayloads.map((p) =>
      webhookService.handleWebhook({
        rawBody: p.body,
        signatureHeader: p.sig,
        timestampHeader: p.ts,
      })
    )
  );

  const updatedCount = concurrentResults.filter(
    (r) => r.outcome === "UPDATED_DELIVERED"
  ).length;
  const dupCount = concurrentResults.filter(
    (r) => r.outcome === "DUPLICATE_IGNORED"
  ).length;
  assert.equal(updatedCount, 1);
  assert.equal(dupCount, 4);

  // Verify quota was committed exactly once
  const usageAfter = await prisma.smsUsage.findUniqueOrThrow({
    where: {
      adminId_gatewayDeviceId_simSlot_usageDate: {
        adminId: adminAId,
        gatewayDeviceId: deviceAId,
        simSlot: 1,
        usageDate,
      },
    },
  });
  assert.equal(usageAfter.segmentCount, baseUsageBefore.segmentCount + 1);
  assert.equal(usageAfter.reservedSegments, baseUsageBefore.reservedSegments - 1);

  const updatedAttempt = await prisma.notificationAttempt.findUniqueOrThrow({
    where: { id: attempt.id },
  });
  assert.equal(updatedAttempt.reservationStatus, SmsReservationStatus.COMMITTED);

  // 3. Delayed sms:sent after DELIVERED -> must NOT downgrade
  const delayedSentBody = JSON.stringify({
    id: `evt-delayed-sent-${Date.now()}`,
    deviceId: deviceAExternalId,
    event: "sms:sent",
    payload: { messageId: msgId, sentAt: new Date().toISOString() },
  });
  const delayedSentSigned = signPayload(delayedSentBody, nowSec);
  const delayedSentRes = await webhookService.handleWebhook({
    rawBody: delayedSentBody,
    signatureHeader: delayedSentSigned.sig,
    timestampHeader: delayedSentSigned.ts,
  });
  assert.equal(delayedSentRes.outcome, "IGNORED_OUT_OF_ORDER_OR_TERMINAL");

  // 4. Delayed sms:failed after DELIVERED -> must NOT overwrite DELIVERED
  const delayedFailBody = JSON.stringify({
    id: `evt-delayed-fail-${Date.now()}`,
    deviceId: deviceAExternalId,
    event: "sms:failed",
    payload: { messageId: msgId, reason: "Carrier timeout" },
  });
  const delayedFailSigned = signPayload(delayedFailBody, nowSec);
  const delayedFailRes = await webhookService.handleWebhook({
    rawBody: delayedFailBody,
    signatureHeader: delayedFailSigned.sig,
    timestampHeader: delayedFailSigned.ts,
  });
  assert.equal(delayedFailRes.outcome, "IGNORED_OUT_OF_ORDER_OR_TERMINAL");

  const finalNotif = await prisma.notification.findUniqueOrThrow({
    where: { id: notif.id },
  });
  assert.equal(finalNotif.status, NotificationStatus.DELIVERED);
});

test("Phase 10 Isolation, Unknown IDs & Stale Attempts: enforces cross-tenant/device boundaries and stale attempt guard", async () => {
  const msgId = `gw-msg-iso-${Date.now()}`;
  const now = new Date();
  const notifB = await prisma.notification.create({
    data: {
      adminId: adminBId,
      customerId: customerBId,
      eventType: NotificationEventType.ADVANCE_ISSUED,
      referenceId: `ref-iso-${Date.now()}`,
      recipientPhone: "+919876543211",
      messageBody: "Tenant B advance SMS",
      templateVersion: "v1.0.0",
      status: NotificationStatus.SENT,
      priority: NotificationPriority.HIGH,
      idempotencyKey: `idem-iso-${Date.now()}`,
      gatewayDeviceId: deviceBId,
      gatewayMessageId: msgId,
      attemptCount: 1,
      acceptedAt: now,
      sentAt: now,
    },
  });

  await prisma.notificationAttempt.create({
    data: {
      adminId: adminBId,
      notificationId: notifB.id,
      attemptNumber: 1,
      gatewayDeviceId: deviceBId,
      simSlot: 1,
      status: NotificationAttemptStatus.ACCEPTED,
      startedAt: now,
    },
  });

  const nowSec = Math.floor(Date.now() / 1000);

  // 1. Device A tries to update Tenant B's messageId -> IGNORED_UNKNOWN_MESSAGE
  const crossBody = JSON.stringify({
    id: `evt-cross-${Date.now()}`,
    deviceId: deviceAExternalId,
    event: "sms:delivered",
    payload: { messageId: msgId, deliveredAt: new Date().toISOString() },
  });
  const crossSigned = signPayload(crossBody, nowSec);
  const crossRes = await webhookService.handleWebhook({
    rawBody: crossBody,
    signatureHeader: crossSigned.sig,
    timestampHeader: crossSigned.ts,
  });
  assert.equal(crossRes.outcome, "IGNORED_UNKNOWN_MESSAGE");

  // 2. Unknown messageId -> IGNORED_UNKNOWN_MESSAGE
  const unknownBody = JSON.stringify({
    id: `evt-unk-${Date.now()}`,
    deviceId: deviceBExternalId,
    event: "sms:delivered",
    payload: { messageId: "non-existent-msg-id" },
  });
  const unknownSigned = signPayload(unknownBody, nowSec);
  const unknownRes = await webhookService.handleWebhook({
    rawBody: unknownBody,
    signatureHeader: unknownSigned.sig,
    timestampHeader: unknownSigned.ts,
  });
  assert.equal(unknownRes.outcome, "IGNORED_UNKNOWN_MESSAGE");

  // 3. Stale attempt event (deliveredAt 2 minutes before latestAttempt.startedAt) -> IGNORED_STALE_ATTEMPT
  const staleBody = JSON.stringify({
    id: `evt-stale-${Date.now()}`,
    deviceId: deviceBExternalId,
    event: "sms:delivered",
    payload: {
      messageId: msgId,
      deliveredAt: new Date(now.getTime() - 120_000).toISOString(),
    },
  });
  const staleSigned = signPayload(staleBody, nowSec);
  const staleRes = await webhookService.handleWebhook({
    rawBody: staleBody,
    signatureHeader: staleSigned.sig,
    timestampHeader: staleSigned.ts,
  });
  assert.equal(staleRes.outcome, "IGNORED_STALE_ATTEMPT");
});

test("Phase 10 UNKNOWN_OUTCOME, Terminal Evidence & Failure Routing: resolves uncertain outcomes, preserves cancelled evidence, and handles failures", async () => {
  const now = new Date();
  const nowSec = Math.floor(Date.now() / 1000);

  // 1. UNKNOWN_OUTCOME -> resolved by sms:delivered
  const unkMsgId = `gw-msg-unk-${Date.now()}`;
  const unkNotif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NotificationEventType.BILL_SETTLED,
      referenceId: `ref-unk-${Date.now()}`,
      recipientPhone: "+919876543210",
      messageBody: "Bill settled",
      templateVersion: "v1.0.0",
      status: NotificationStatus.UNKNOWN_OUTCOME,
      priority: NotificationPriority.HIGH,
      idempotencyKey: `idem-unk-${Date.now()}`,
      gatewayDeviceId: deviceAId,
      gatewayMessageId: unkMsgId,
      attemptCount: 1,
    },
  });
  const unkAttempt = await prisma.notificationAttempt.create({
    data: {
      adminId: adminAId,
      notificationId: unkNotif.id,
      attemptNumber: 1,
      gatewayDeviceId: deviceAId,
      simSlot: 1,
      reservedSegments: 1,
      reservationStatus: SmsReservationStatus.UNCERTAIN,
      status: NotificationAttemptStatus.UNKNOWN_OUTCOME,
      startedAt: now,
    },
  });

  const unkBody = JSON.stringify({
    id: `evt-unk-deliv-${Date.now()}`,
    deviceId: deviceAExternalId,
    event: "sms:delivered",
    payload: { messageId: unkMsgId, deliveredAt: new Date().toISOString() },
  });
  const unkSigned = signPayload(unkBody, nowSec);
  const unkRes = await webhookService.handleWebhook({
    rawBody: unkBody,
    signatureHeader: unkSigned.sig,
    timestampHeader: unkSigned.ts,
  });
  assert.equal(unkRes.outcome, "UPDATED_DELIVERED");
  const unkAttAfter = await prisma.notificationAttempt.findUniqueOrThrow({
    where: { id: unkAttempt.id },
  });
  assert.equal(unkAttAfter.reservationStatus, SmsReservationStatus.COMMITTED);
  assert.equal(unkAttAfter.status, NotificationAttemptStatus.ACCEPTED);

  // 2. CANCELLED notification receives delayed sms:delivered -> preserves deliveredAt without reactivating
  const cancMsgId = `gw-msg-canc-${Date.now()}`;
  const cancNotif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NotificationEventType.ADVANCE_REPAID,
      referenceId: `ref-canc-${Date.now()}`,
      recipientPhone: "+919876543210",
      messageBody: "Advance repaid",
      templateVersion: "v1.0.0",
      status: NotificationStatus.CANCELLED,
      priority: NotificationPriority.HIGH,
      idempotencyKey: `idem-canc-${Date.now()}`,
      gatewayDeviceId: deviceAId,
      gatewayMessageId: cancMsgId,
      attemptCount: 1,
    },
  });

  const cancBody = JSON.stringify({
    id: `evt-canc-deliv-${Date.now()}`,
    deviceId: deviceAExternalId,
    event: "sms:delivered",
    payload: { messageId: cancMsgId, deliveredAt: new Date().toISOString() },
  });
  const cancSigned = signPayload(cancBody, nowSec);
  const cancRes = await webhookService.handleWebhook({
    rawBody: cancBody,
    signatureHeader: cancSigned.sig,
    timestampHeader: cancSigned.ts,
  });
  assert.equal(cancRes.outcome, "EVIDENCE_PRESERVED_ON_TERMINAL");
  const cancAfter = await prisma.notification.findUniqueOrThrow({
    where: { id: cancNotif.id },
  });
  assert.equal(cancAfter.status, NotificationStatus.CANCELLED);
  assert.ok(cancAfter.deliveredAt !== null);

  // 3. Permanent failure (invalid recipient) -> DEAD_LETTER + DLQ job
  const failMsgId = `gw-msg-fail-${Date.now()}`;
  const failNotif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      referenceId: `ref-fail-${Date.now()}`,
      recipientPhone: "+919876543210",
      messageBody: "Milk collection SMS",
      templateVersion: "v1.0.0",
      status: NotificationStatus.PROCESSING,
      priority: NotificationPriority.NORMAL,
      idempotencyKey: `idem-fail-${Date.now()}`,
      gatewayDeviceId: deviceAId,
      gatewayMessageId: failMsgId,
      attemptCount: 1,
    },
  });
  await prisma.notificationAttempt.create({
    data: {
      adminId: adminAId,
      notificationId: failNotif.id,
      attemptNumber: 1,
      gatewayDeviceId: deviceAId,
      simSlot: 1,
      reservedSegments: 1,
      reservationStatus: SmsReservationStatus.RESERVED,
      status: NotificationAttemptStatus.STARTED,
      startedAt: now,
    },
  });

  const failBody = JSON.stringify({
    id: `evt-fail-perm-${Date.now()}`,
    deviceId: deviceAExternalId,
    event: "sms:failed",
    payload: { messageId: failMsgId, reason: "Invalid recipient phone number" },
  });
  const failSigned = signPayload(failBody, nowSec);
  const failRes = await webhookService.handleWebhook({
    rawBody: failBody,
    signatureHeader: failSigned.sig,
    timestampHeader: failSigned.ts,
  });
  assert.equal(failRes.outcome, "UPDATED_DEAD_LETTER");

  // Duplicate sms:failed -> IGNORED_OUT_OF_ORDER_OR_TERMINAL
  const failDupRes = await webhookService.handleWebhook({
    rawBody: failBody,
    signatureHeader: failSigned.sig,
    timestampHeader: failSigned.ts,
  });
  assert.equal(failDupRes.outcome, "IGNORED_OUT_OF_ORDER_OR_TERMINAL");
});

test("Phase 10 HTTP Express Endpoint: POST /api/v1/webhooks/sms-gateway verifies raw body HMAC", async () => {
  process.env.SMS_WEBHOOK_SECRET = WEBHOOK_SECRET;
  const { default: app } = await import("../app.js");

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  const url = `http://127.0.0.1:${address.port}/api/v1/webhooks/sms-gateway`;

  try {
    const body = JSON.stringify({
      id: `evt-http-${Date.now()}`,
      deviceId: deviceAExternalId,
      event: "system:ping",
      payload: {},
    });
    const nowSec = Math.floor(Date.now() / 1000);
    const { ts, sig } = signPayload(body, nowSec);

    const validResp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signature": sig,
        "X-Timestamp": ts,
      },
      body,
    });
    assert.equal(validResp.status, 200);
    const validJson: any = await validResp.json();
    assert.equal(validJson.success, true);
    assert.equal(validJson.data.outcome, "IGNORED_NON_DELIVERY_EVENT");

    const badResp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signature": "0".repeat(64),
        "X-Timestamp": ts,
      },
      body,
    });
    assert.equal(badResp.status, 401);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Phase 10 Retry Recovery: OutboxReconciliationService recovers RETRY_SCHEDULED after webhook Redis outage and replaces terminal jobs without disturbing valid delayed/prioritized jobs", async () => {
  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);
  const retryMsgId = `gw-msg-retry-rec-${Date.now()}`;

  const retryNotif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NotificationEventType.ADVANCE_ISSUED,
      referenceId: `ref-retry-rec-${Date.now()}`,
      recipientPhone: "+919876543210",
      messageBody: "Advance retry recovery",
      templateVersion: "v1.0.0",
      status: NotificationStatus.PROCESSING,
      priority: NotificationPriority.HIGH,
      idempotencyKey: `idem-retry-rec-${Date.now()}`,
      gatewayDeviceId: deviceAId,
      gatewayMessageId: retryMsgId,
      attemptCount: 1,
      maxAttempts: 3,
    },
  });
  await prisma.notificationOutbox.create({
    data: {
      adminId: adminAId,
      notificationId: retryNotif.id,
      status: "PUBLISHED",
      publishedAt: now,
    },
  });
  await prisma.notificationAttempt.create({
    data: {
      adminId: adminAId,
      notificationId: retryNotif.id,
      attemptNumber: 1,
      gatewayDeviceId: deviceAId,
      simSlot: 1,
      reservedSegments: 1,
      reservationStatus: SmsReservationStatus.RESERVED,
      status: NotificationAttemptStatus.STARTED,
      startedAt: now,
    },
  });

  // 1. Simulate Redis failure right after webhook DB commit
  const downProducer = new BullMqSmsNotificationProducer("redis://127.0.0.1:6399");
  const webhookWithDownRedis = new SmsGatewayWebhookService({
    prisma,
    producer: downProducer,
    webhookSecret: WEBHOOK_SECRET,
  });

  const failBody = JSON.stringify({
    id: `evt-retry-rec-${Date.now()}`,
    deviceId: deviceAExternalId,
    event: "sms:failed",
    payload: { messageId: retryMsgId, reason: "Temporary modem busy" },
  });
  const failSigned = signPayload(failBody, nowSec);
  const res = await webhookWithDownRedis.handleWebhook({
    rawBody: failBody,
    signatureHeader: failSigned.sig,
    timestampHeader: failSigned.ts,
  });
  await downProducer.close().catch(() => {});
  assert.equal(res.outcome, "UPDATED_RETRY_SCHEDULED");

  // 2. Subsequent Redis recovery via OutboxReconciliationService
  const recon = new OutboxReconciliationService({
    prisma,
    producer,
    config: {
      ...loadOutboxConfig(),
      reconciliationBatchSize: 100,
      redisOperationTimeoutMs: 5000,
    },
  });

  const dispatchQ = new Queue(SMS_QUEUE_NAMES.DISPATCH, {
    connection: parseRedisConnectionOptions(TEST_REDIS_URL),
  });
  const jobId = `sms-notification-${retryNotif.id}`;
  try {
    const existing = await dispatchQ.getJob(jobId);
    if (existing) await existing.remove();

    // Concurrent reconciliation runs must not duplicate or fail
    const [cycle1, cycle2] = await Promise.all([recon.runOnce(), recon.runOnce()]);
    assert.ok(cycle1.recreated + cycle2.recreated >= 1);

    const recoveredJob = await dispatchQ.getJob(jobId);
    assert.ok(recoveredJob, "Missing RETRY_SCHEDULED job must be recreated");
    const state1 = await recoveredJob.getState();
    assert.ok(state1 === "delayed" || state1 === "waiting" || state1 === "prioritized");
    assert.ok((recoveredJob.opts.delay ?? 0) > 0, "nextRetryAt delay must be preserved");

    // Subsequent cycle must NOT replace valid delayed job
    const cycle3 = await recon.runOnce();
    assert.equal(cycle3.recreated, 0);

    // 3. Seed a terminal failed job with the same ID and verify reconciliation replaces it
    await recoveredJob.remove();
    let resolveFailed!: () => void;
    const failedDone = new Promise<void>((r) => {
      resolveFailed = r;
    });
    const failWorker = new Worker(
      SMS_QUEUE_NAMES.DISPATCH,
      async () => {
        throw new UnrecoverableError("previous terminal failure");
      },
      { connection: parseRedisConnectionOptions(TEST_REDIS_URL), concurrency: 1 }
    );
    failWorker.on("failed", (j) => {
      if (j?.id === jobId) resolveFailed();
    });
    await dispatchQ.add(
      "send-sms",
      {
        notificationId: retryNotif.id,
        adminId: adminAId,
        correlationId: `corr-${retryNotif.id}`,
      },
      { jobId, attempts: 1 }
    );
    await failedDone;
    await failWorker.close();

    const cycle4 = await recon.runOnce();
    assert.ok(cycle4.recreated >= 1);
    const replacedJob = await dispatchQ.getJob(jobId);
    assert.ok(replacedJob);
    const state2 = await replacedJob.getState();
    assert.ok(state2 === "delayed" || state2 === "waiting" || state2 === "prioritized");
    await replacedJob.remove().catch(() => {});
  } finally {
    await dispatchQ.close();
  }
});

