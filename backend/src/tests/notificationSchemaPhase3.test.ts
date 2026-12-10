import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import {
  NotificationAttemptStatus,
  NotificationEventType,
  NotificationLanguage,
  NotificationOutboxStatus,
  NotificationPriority,
  NotificationStatus,
  PrismaClient,
} from "@prisma/client";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test?schema=public";

if (TEST_DB_URL.includes("supabase")) {
  throw new Error("Refusing to run Phase 3 schema tests against Supabase/production DB");
}

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

const RUN_TAG = `p3_${Date.now()}`;
let adminAId = "";
let adminBId = "";
let customerAId = "";
let customerBId = "";
let deviceA1Id = "";
let deviceA2Id = "";
let deviceB1Id = "";

async function cleanupFixtures() {
  const adminIds = [adminAId, adminBId].filter(Boolean);
  if (adminIds.length === 0) return;

  await prisma.notificationOutbox.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.notificationAttempt.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.notification.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.smsUsage.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.customerNotificationPreference.deleteMany({
    where: { adminId: { in: adminIds } },
  });
  await prisma.notificationSettings.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.smsGatewayDevice.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.customer.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.admin.deleteMany({ where: { id: { in: adminIds } } });
}

before(async () => {
  await prisma.$connect();

  const adminA = await prisma.admin.create({
    data: {
      ownerName: "Tenant A Owner",
      mobile: `+919000${RUN_TAG.slice(-6)}1`,
      password: "hashed-password-a",
      dairyName: "Tenant A Dairy",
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
  adminAId = adminA.id;

  const adminB = await prisma.admin.create({
    data: {
      ownerName: "Tenant B Owner",
      mobile: `+919000${RUN_TAG.slice(-6)}2`,
      password: "hashed-password-b",
      dairyName: "Tenant B Dairy",
      village: "Baramati",
      taluka: "Baramati",
      district: "Pune",
      state: "Maharashtra",
      collectionType: "FAT_BASED",
      milkType: "BUFFALO",
      collectionShift: "MORNING",
      paymentPeriod: "WEEKLY",
    },
  });
  adminBId = adminB.id;

  const customerA = await prisma.customer.create({
    data: {
      adminId: adminAId,
      code: 101,
      name: "Farmer A",
      mobile: "9876500001",
      milkType: "COW",
    },
  });
  customerAId = customerA.id;

  const customerB = await prisma.customer.create({
    data: {
      adminId: adminBId,
      code: 101,
      name: "Farmer B",
      mobile: "9876500002",
      milkType: "BUFFALO",
    },
  });
  customerBId = customerB.id;

  const deviceA1 = await prisma.smsGatewayDevice.create({
    data: {
      adminId: adminAId,
      name: "Dairy A Primary Phone",
      gatewayScope: `local:${RUN_TAG}:a1`,
      externalDeviceId: "ext-dev-1",
      isActive: true,
    },
  });
  deviceA1Id = deviceA1.id;

  const deviceA2 = await prisma.smsGatewayDevice.create({
    data: {
      adminId: adminAId,
      name: "Dairy A Backup Phone",
      gatewayScope: `local:${RUN_TAG}:a2`,
      externalDeviceId: "ext-dev-2",
    },
  });
  deviceA2Id = deviceA2.id;

  const deviceB1 = await prisma.smsGatewayDevice.create({
    data: {
      adminId: adminBId,
      name: "Dairy B Phone",
      gatewayScope: `cloud:${RUN_TAG}:b1`,
      externalDeviceId: "ext-dev-1",
    },
  });
  deviceB1Id = deviceB1.id;
});

after(async () => {
  await cleanupFixtures();
  await prisma.$disconnect();
});

test("19.1 & 19.11 Model creation, enums, and default values", async () => {
  assert.equal(Object.keys(NotificationEventType).length, 10);
  assert.equal(Object.keys(NotificationPriority).length, 2);
  assert.equal(Object.keys(NotificationLanguage).length, 3);

  const notif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NotificationEventType.MILK_COLLECTION_CREATED,
      referenceId: `milk_${RUN_TAG}_1`,
      recipientPhone: "+919876500001",
      messageBody: "Tenant A Dairy\n10/12/26 AM\nMilk: 10L",
      templateVersion: "v1.0.0",
      priority: NotificationPriority.NORMAL,
      idempotencyKey: `sms:${adminAId}:MILK_COLLECTION_CREATED:milk_${RUN_TAG}_1:${customerAId}`,
    },
  });

  assert.equal(notif.status, NotificationStatus.PENDING);
  assert.equal(notif.attemptCount, 0);
  assert.equal(notif.maxAttempts, 3);
  assert.equal(notif.gatewayDeviceId, null);
  assert.equal(notif.gatewayMessageId, null);
  assert.equal(notif.acceptedAt, null);
  assert.equal(notif.sentAt, null);
  assert.equal(notif.deliveredAt, null);
  assert.equal(notif.failedAt, null);

  // Unsupported enum value rejected at DB level
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `UPDATE notifications SET "eventType" = 'INVALID_EVENT'::"NotificationEventType" WHERE id = $1`,
      notif.id
    )
  );
});

test("19.2 Idempotency uniqueness: duplicate rejected, separate corrections coexist, tenant-scoped", async () => {
  const baseKey = `sms:${adminAId}:MILK_COLLECTION_CREATED:milk_101_${RUN_TAG}:${customerAId}`;
  const corr1Key = `sms:${adminAId}:MILK_COLLECTION_CORRECTED:corr_501_${RUN_TAG}:${customerAId}`;
  const corr2Key = `sms:${adminAId}:MILK_COLLECTION_CORRECTED:corr_502_${RUN_TAG}:${customerAId}`;
  const tenantBKey = `sms:${adminBId}:MILK_COLLECTION_CREATED:milk_101_${RUN_TAG}:${customerBId}`;

  await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: "MILK_COLLECTION_CREATED",
      referenceId: `milk_101_${RUN_TAG}`,
      recipientPhone: "+919876500001",
      messageBody: "Created",
      templateVersion: "v1.0.0",
      priority: "NORMAL",
      idempotencyKey: baseKey,
    },
  });

  // Duplicate idempotencyKey rejected
  await assert.rejects(() =>
    prisma.notification.create({
      data: {
        adminId: adminAId,
        customerId: customerAId,
        eventType: "MILK_COLLECTION_CREATED",
        referenceId: `milk_101_${RUN_TAG}`,
        recipientPhone: "+919876500001",
        messageBody: "Duplicate",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        idempotencyKey: baseKey,
      },
    })
  );

  // Distinct corrections & tenant B key succeed
  await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: "MILK_COLLECTION_CORRECTED",
      referenceId: `corr_501_${RUN_TAG}`,
      recipientPhone: "+919876500001",
      messageBody: "Correction 1",
      templateVersion: "v1.0.0",
      priority: "HIGH",
      idempotencyKey: corr1Key,
    },
  });
  await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: "MILK_COLLECTION_CORRECTED",
      referenceId: `corr_502_${RUN_TAG}`,
      recipientPhone: "+919876500001",
      messageBody: "Correction 2",
      templateVersion: "v1.0.0",
      priority: "HIGH",
      idempotencyKey: corr2Key,
    },
  });
  await prisma.notification.create({
    data: {
      adminId: adminBId,
      customerId: customerBId,
      eventType: "MILK_COLLECTION_CREATED",
      referenceId: `milk_101_${RUN_TAG}`,
      recipientPhone: "+919876500002",
      messageBody: "Tenant B",
      templateVersion: "v1.0.0",
      priority: "NORMAL",
      idempotencyKey: tenantBKey,
    },
  });

  // Duplicate correction rejected
  await assert.rejects(() =>
    prisma.notification.create({
      data: {
        adminId: adminAId,
        customerId: customerAId,
        eventType: "MILK_COLLECTION_CORRECTED",
        referenceId: `corr_502_${RUN_TAG}`,
        recipientPhone: "+919876500001",
        messageBody: "Dup Correction 2",
        templateVersion: "v1.0.0",
        priority: "HIGH",
        idempotencyKey: corr2Key,
      },
    })
  );
});

test("19.3 Tenant isolation: DB rejects cross-tenant customer, device, outbox, preference, and usage", async () => {
  // Tenant A notification referencing Tenant B customer -> rejected
  await assert.rejects(() =>
    prisma.notification.create({
      data: {
        adminId: adminAId,
        customerId: customerBId,
        eventType: "FEED_SALE_CREATED",
        referenceId: `fs_${RUN_TAG}`,
        recipientPhone: "+919876500002",
        messageBody: "Cross-tenant customer",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        idempotencyKey: `sms:${adminAId}:FEED_SALE_CREATED:cross1_${RUN_TAG}:${customerBId}`,
      },
    })
  );

  // Tenant A notification referencing Tenant B gateway device -> rejected
  await assert.rejects(() =>
    prisma.notification.create({
      data: {
        adminId: adminAId,
        customerId: customerAId,
        gatewayDeviceId: deviceB1Id,
        eventType: "FEED_SALE_CREATED",
        referenceId: `fs_${RUN_TAG}`,
        recipientPhone: "+919876500001",
        messageBody: "Cross-tenant device",
        templateVersion: "v1.0.0",
        priority: "NORMAL",
        idempotencyKey: `sms:${adminAId}:FEED_SALE_CREATED:cross2_${RUN_TAG}:${customerAId}`,
      },
    })
  );

  const validNotifA = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: "ADVANCE_ISSUED",
      referenceId: `adv_${RUN_TAG}`,
      recipientPhone: "+919876500001",
      messageBody: "Advance",
      templateVersion: "v1.0.0",
      priority: "HIGH",
      idempotencyKey: `sms:${adminAId}:ADVANCE_ISSUED:adv_${RUN_TAG}:${customerAId}`,
    },
  });

  // Attempt with Tenant B device on Tenant A notification -> rejected
  await assert.rejects(() =>
    prisma.notificationAttempt.create({
      data: {
        adminId: adminAId,
        notificationId: validNotifA.id,
        attemptNumber: 1,
        gatewayDeviceId: deviceB1Id,
        status: NotificationAttemptStatus.STARTED,
      },
    })
  );

  // Outbox with Tenant B adminId on Tenant A notification -> rejected
  await assert.rejects(() =>
    prisma.notificationOutbox.create({
      data: {
        adminId: adminBId,
        notificationId: validNotifA.id,
      },
    })
  );

  // Preference with Tenant A adminId on Tenant B customer -> rejected
  await assert.rejects(() =>
    prisma.customerNotificationPreference.create({
      data: {
        adminId: adminAId,
        customerId: customerBId,
      },
    })
  );

  // SmsUsage with Tenant A adminId on Tenant B device -> rejected
  await assert.rejects(() =>
    prisma.smsUsage.create({
      data: {
        adminId: adminAId,
        gatewayDeviceId: deviceB1Id,
        usageDate: new Date("2026-12-10T00:00:00.000Z"),
      },
    })
  );
});

test("19.4 Gateway message uniqueness: scoped to device, allows multiple nulls, rejects messageId without device", async () => {
  await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      gatewayDeviceId: deviceA1Id,
      gatewayMessageId: `gw_msg_${RUN_TAG}`,
      eventType: "BILL_SETTLED",
      referenceId: `bill1_${RUN_TAG}`,
      recipientPhone: "+919876500001",
      messageBody: "Bill 1",
      templateVersion: "v1.0.0",
      priority: "HIGH",
      idempotencyKey: `sms:${adminAId}:BILL_SETTLED:bill1_${RUN_TAG}:${customerAId}`,
    },
  });

  // Duplicate gatewayMessageId on same device rejected
  await assert.rejects(() =>
    prisma.notification.create({
      data: {
        adminId: adminAId,
        customerId: customerAId,
        gatewayDeviceId: deviceA1Id,
        gatewayMessageId: `gw_msg_${RUN_TAG}`,
        eventType: "BILL_SETTLED",
        referenceId: `bill2_${RUN_TAG}`,
        recipientPhone: "+919876500001",
        messageBody: "Bill 2",
        templateVersion: "v1.0.0",
        priority: "HIGH",
        idempotencyKey: `sms:${adminAId}:BILL_SETTLED:bill2_${RUN_TAG}:${customerAId}`,
      },
    })
  );

  // Same gatewayMessageId on different device accepted
  await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      gatewayDeviceId: deviceA2Id,
      gatewayMessageId: `gw_msg_${RUN_TAG}`,
      eventType: "BILL_SETTLED",
      referenceId: `bill3_${RUN_TAG}`,
      recipientPhone: "+919876500001",
      messageBody: "Bill 3",
      templateVersion: "v1.0.0",
      priority: "HIGH",
      idempotencyKey: `sms:${adminAId}:BILL_SETTLED:bill3_${RUN_TAG}:${customerAId}`,
    },
  });

  // gatewayMessageId without gatewayDeviceId rejected by CHECK constraint
  await assert.rejects(() =>
    prisma.notification.create({
      data: {
        adminId: adminAId,
        customerId: customerAId,
        gatewayDeviceId: null,
        gatewayMessageId: `gw_orphan_${RUN_TAG}`,
        eventType: "BILL_SETTLED",
        referenceId: `bill4_${RUN_TAG}`,
        recipientPhone: "+919876500001",
        messageBody: "Bill 4",
        templateVersion: "v1.0.0",
        priority: "HIGH",
        idempotencyKey: `sms:${adminAId}:BILL_SETTLED:bill4_${RUN_TAG}:${customerAId}`,
      },
    })
  );
});

test("19.5 NotificationAttempt: multi-attempt history, unique attemptNumber, CHECK constraints", async () => {
  const notif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: "ADVANCE_REPAID",
      referenceId: `rep_${RUN_TAG}`,
      recipientPhone: "+919876500001",
      messageBody: "Repaid",
      templateVersion: "v1.0.0",
      priority: "HIGH",
      idempotencyKey: `sms:${adminAId}:ADVANCE_REPAID:rep_${RUN_TAG}:${customerAId}`,
    },
  });

  const a1 = await prisma.notificationAttempt.create({
    data: {
      adminId: adminAId,
      notificationId: notif.id,
      attemptNumber: 1,
      gatewayDeviceId: deviceA1Id,
      status: "FAILED",
      errorCode: "GATEWAY_UNAVAILABLE",
      errorMessage: "ECONNREFUSED",
      durationMs: 120,
      completedAt: new Date(),
    },
  });
  assert.equal(a1.attemptNumber, 1);

  const a2 = await prisma.notificationAttempt.create({
    data: {
      adminId: adminAId,
      notificationId: notif.id,
      attemptNumber: 2,
      gatewayDeviceId: deviceA1Id,
      status: "UNKNOWN_OUTCOME",
      errorCode: "REQUEST_TIMEOUT",
      durationMs: null,
      completedAt: null,
    },
  });
  assert.equal(a2.completedAt, null);

  // Duplicate attemptNumber rejected
  await assert.rejects(() =>
    prisma.notificationAttempt.create({
      data: {
        adminId: adminAId,
        notificationId: notif.id,
        attemptNumber: 2,
        status: "ACCEPTED",
      },
    })
  );

  // Invalid attemptNumber <= 0 rejected by CHECK
  await assert.rejects(() =>
    prisma.notificationAttempt.create({
      data: {
        adminId: adminAId,
        notificationId: notif.id,
        attemptNumber: 0,
        status: "STARTED",
      },
    })
  );

  // Negative durationMs rejected by CHECK
  await assert.rejects(() =>
    prisma.notificationAttempt.create({
      data: {
        adminId: adminAId,
        notificationId: notif.id,
        attemptNumber: 3,
        status: "FAILED",
        durationMs: -5,
      },
    })
  );

  // Orphaned attempt rejected
  await assert.rejects(() =>
    prisma.notificationAttempt.create({
      data: {
        adminId: adminAId,
        notificationId: "non-existent-notif-id",
        attemptNumber: 1,
        status: "STARTED",
      },
    })
  );
});

test("19.6 & 19.7 NotificationSettings & CustomerNotificationPreference defaults and uniqueness", async () => {
  const settingsA = await prisma.notificationSettings.create({
    data: { adminId: adminAId },
  });
  assert.equal(settingsA.smsEnabled, false);
  assert.equal(settingsA.defaultLanguage, "en");
  assert.equal(settingsA.milkCollectionEnabled, false);
  assert.equal(settingsA.paymentRecordedEnabled, false);
  assert.equal(settingsA.maxAttempts, 3);

  await assert.rejects(() =>
    prisma.notificationSettings.create({ data: { adminId: adminAId } })
  );

  const settingsB = await prisma.notificationSettings.create({
    data: { adminId: adminBId, defaultLanguage: "mr" },
  });
  assert.equal(settingsB.defaultLanguage, "mr");

  const prefA = await prisma.customerNotificationPreference.create({
    data: { adminId: adminAId, customerId: customerAId },
  });
  assert.equal(prefA.smsConsent, false);
  assert.equal(prefA.preferredLanguage, null);
  assert.equal(prefA.consentUpdatedAt, null);

  await assert.rejects(() =>
    prisma.customerNotificationPreference.create({
      data: { adminId: adminAId, customerId: customerAId },
    })
  );
});

test("19.8 & 19.9 NotificationOutbox & SmsUsage constraints", async () => {
  const notif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: "DAILY_MILK_SUMMARY",
      referenceId: `2026-12-10`,
      recipientPhone: "+919876500001",
      messageBody: "Daily Summary",
      templateVersion: "v1.0.0",
      priority: "NORMAL",
      idempotencyKey: `sms:${adminAId}:DAILY_MILK_SUMMARY:2026-12-10_${RUN_TAG}:${customerAId}`,
    },
  });

  const outbox = await prisma.notificationOutbox.create({
    data: { adminId: adminAId, notificationId: notif.id },
  });
  assert.equal(outbox.status, NotificationOutboxStatus.PENDING);
  assert.equal(outbox.publishAttemptCount, 0);

  // Duplicate initial outbox rejected
  await assert.rejects(() =>
    prisma.notificationOutbox.create({
      data: { adminId: adminAId, notificationId: notif.id },
    })
  );

  // Orphaned outbox rejected
  await assert.rejects(() =>
    prisma.notificationOutbox.create({
      data: { adminId: adminAId, notificationId: "non-existent-id" },
    })
  );

  // SmsUsage
  const usage1 = await prisma.smsUsage.create({
    data: {
      adminId: adminAId,
      gatewayDeviceId: deviceA1Id,
      usageDate: new Date("2026-12-10T00:00:00.000Z"),
      segmentCount: 45,
    },
  });
  assert.equal(usage1.segmentCount, 45);

  // Duplicate (adminId, gatewayDeviceId, usageDate) rejected
  await assert.rejects(() =>
    prisma.smsUsage.create({
      data: {
        adminId: adminAId,
        gatewayDeviceId: deviceA1Id,
        usageDate: new Date("2026-12-10T00:00:00.000Z"),
        segmentCount: 10,
      },
    })
  );

  // Negative segmentCount rejected by CHECK
  await assert.rejects(() =>
    prisma.smsUsage.create({
      data: {
        adminId: adminAId,
        gatewayDeviceId: deviceA2Id,
        usageDate: new Date("2026-12-10T00:00:00.000Z"),
        segmentCount: -1,
      },
    })
  );
});

test("19.10 Historical snapshot preservation & Restrict deletion policy", async () => {
  const snapNotif = await prisma.notification.create({
    data: {
      adminId: adminAId,
      customerId: customerAId,
      eventType: "PAYMENT_RECORDED",
      referenceId: `pay_${RUN_TAG}`,
      recipientPhone: "+919876500001",
      messageBody: "Historical Snapshot Message",
      templateVersion: "v1.0.0",
      priority: "HIGH",
      idempotencyKey: `sms:${adminAId}:PAYMENT_RECORDED:pay_${RUN_TAG}:${customerAId}`,
    },
  });

  // Update customer's mobile number
  await prisma.customer.update({
    where: { id: customerAId },
    data: { mobile: "9999988888" },
  });

  // Historical notification preserves original recipientPhone & messageBody
  const fetched = await prisma.notification.findUniqueOrThrow({
    where: { id: snapNotif.id },
  });
  assert.equal(fetched.recipientPhone, "+919876500001");
  assert.equal(fetched.messageBody, "Historical Snapshot Message");
  assert.equal(fetched.templateVersion, "v1.0.0");

  // Deleting customer with notifications is blocked by Restrict
  await assert.rejects(() =>
    prisma.customer.delete({ where: { id: customerAId } })
  );
});

