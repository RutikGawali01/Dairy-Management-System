import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import {
  MilkEntryAuditAction,
  NotificationEventType,
  NotificationOutboxStatus,
  NotificationPriority,
  NotificationStatus,
  PrismaClient,
} from "@prisma/client";
import { isRedisConnected } from "../config/redis.js";
import { NOTIFICATION_EVENTS } from "../modules/notifications/constants/notification-events.js";
import {
  NOTIFICATION_TEMPLATE_VERSION,
  notificationIntentService,
} from "../modules/notifications/services/notification-intent.service.js";
import {
  buildDailySummaryReferenceId,
  buildNotificationIdempotencyKey,
} from "../modules/notifications/utils/notification-idempotency.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres@127.0.0.1:5439/dairy_flow_test?schema=public";

if (TEST_DB_URL.includes("supabase")) {
  throw new Error("Refusing to run Phase 4A tests against Supabase/production DB");
}

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

const RUN_TAG = `p4a_${Date.now()}`;
let adminAId = "";
let adminBId = "";
let customerAId = "";
let customerBId = "";

async function cleanupFixtures() {
  const adminIds = [adminAId, adminBId].filter(Boolean);
  if (adminIds.length === 0) return;

  await prisma.notificationOutbox.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.notificationAttempt.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.notification.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.milkEntryAudit.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.milkEntry.deleteMany({
    where: { customer: { adminId: { in: adminIds } } },
  });
  await prisma.customer.deleteMany({ where: { adminId: { in: adminIds } } });
  await prisma.admin.deleteMany({ where: { id: { in: adminIds } } });
}

before(async () => {
  await prisma.$connect();

  const adminA = await prisma.admin.create({
    data: {
      ownerName: "Phase 4A Owner A",
      mobile: `+919100${RUN_TAG.slice(-6)}1`,
      password: "hashed-password-a",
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
  adminAId = adminA.id;

  const adminB = await prisma.admin.create({
    data: {
      ownerName: "Phase 4A Owner B",
      mobile: `+919100${RUN_TAG.slice(-6)}2`,
      password: "hashed-password-b",
      dairyName: "Krishna Dairy",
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
      code: 201,
      name: "Ramesh Patil",
      mobile: "9876511111",
      milkType: "COW",
    },
  });
  customerAId = customerA.id;

  const customerB = await prisma.customer.create({
    data: {
      adminId: adminBId,
      code: 201,
      name: "Suresh Shinde",
      mobile: "9876522222",
      milkType: "BUFFALO",
    },
  });
  customerBId = customerB.id;
});

after(async () => {
  await cleanupFixtures();
  await prisma.$disconnect();
});

test("Idempotency key builder: deterministic format, IST daily summary, rejects delimiter/invalid event", () => {
  const k1 = buildNotificationIdempotencyKey({
    adminId: "admin_1",
    eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
    referenceId: "milk_101",
    customerId: "cust_25",
  });
  const k2 = buildNotificationIdempotencyKey({
    adminId: "admin_1",
    eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
    referenceId: "milk_101",
    customerId: "cust_25",
  });
  assert.equal(k1, "sms:admin_1:MILK_COLLECTION_CREATED:milk_101:cust_25");
  assert.equal(k1, k2);

  assert.equal(
    buildDailySummaryReferenceId("2026-12-08T20:00:00.000Z"),
    "2026-12-09"
  );

  assert.throws(
    () =>
      buildNotificationIdempotencyKey({
        adminId: "admin:1",
        eventType: NOTIFICATION_EVENTS.FEED_SALE_CREATED,
        referenceId: "fs_1",
        customerId: "cust_1",
      }),
    (err: any) => err.code === "INVALID_IDEMPOTENCY_COMPONENT"
  );
});

test("Atomic persistence: MilkEntry + Notification + NotificationOutbox commit together without Redis or network calls", async () => {
  assert.equal(isRedisConnected(), false);

  let fetchCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    fetchCalls++;
    throw new Error("Unexpected outbound network call during transaction");
  }) as typeof fetch;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const milkEntry = await tx.milkEntry.create({
        data: {
          customerId: customerAId,
          date: new Date("2026-12-10T01:00:00.000Z"),
          shift: "MORNING",
          milkType: "COW",
          quantity: "12.50",
          fat: "4.20",
          snf: "8.50",
          rate: "36.0000",
          totalAmount: "450.00",
        },
      });

      const intent = await notificationIntentService.persist(tx, {
        adminId: adminAId,
        customerId: customerAId,
        eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
        referenceId: milkEntry.id,
        recipientPhone: "9876511111",
        language: "en",
        payload: {
          dairyName: "Sahyadri Dairy",
          collectionDate: "2026-12-10",
          shift: "MORNING",
          quantity: milkEntry.quantity,
          fat: milkEntry.fat!,
          snf: milkEntry.snf,
          rate: milkEntry.rate!,
          totalAmount: milkEntry.totalAmount!,
        },
      });

      return { milkEntry, intent };
    });

    assert.equal(fetchCalls, 0);
    assert.equal(result.intent.created, true);
    assert.equal(result.intent.deduplicated, false);
    assert.equal(result.intent.templateVersion, NOTIFICATION_TEMPLATE_VERSION);
    assert.equal(result.intent.priority, NotificationPriority.NORMAL);

    const savedNotif = await prisma.notification.findUniqueOrThrow({
      where: { id: result.intent.notificationId },
      include: { outbox: true },
    });

    assert.equal(savedNotif.status, NotificationStatus.PENDING);
    assert.equal(savedNotif.recipientPhone, "+919876511111");
    assert.equal(savedNotif.attemptCount, 0);
    assert.equal(savedNotif.maxAttempts, 3);
    assert.ok(savedNotif.messageBody.includes("Sahyadri Dairy"));
    assert.ok(savedNotif.messageBody.includes("Total: Rs.450"));
    assert.equal(
      savedNotif.idempotencyKey,
      `sms:${adminAId}:MILK_COLLECTION_CREATED:${result.milkEntry.id}:${customerAId}`
    );
    assert.ok(savedNotif.outbox);
    assert.equal(savedNotif.outbox.status, NotificationOutboxStatus.PENDING);
    assert.equal(savedNotif.outbox.publishAttemptCount, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Business transaction rollback: rolls back MilkEntry, Notification, and NotificationOutbox together", async () => {
  const refId = `rollback_${RUN_TAG}`;

  await assert.rejects(
    () =>
      prisma.$transaction(async (tx) => {
        const milkEntry = await tx.milkEntry.create({
          data: {
            customerId: customerAId,
            date: new Date("2026-12-10T02:00:00.000Z"),
            shift: "EVENING",
            milkType: "COW",
            quantity: "99.99",
            fat: "4.00",
            snf: "8.20",
            rate: "35.0000",
            totalAmount: "3499.65",
            correctionReason: refId,
          },
        });

        await notificationIntentService.persist(tx, {
          adminId: adminAId,
          customerId: customerAId,
          eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
          referenceId: milkEntry.id,
          recipientPhone: "9876511111",
          payload: {
            dairyName: "Sahyadri Dairy",
            collectionDate: "2026-12-10",
            shift: "EVENING",
            quantity: "99.99",
            fat: "4.0",
            snf: "8.2",
            rate: "35",
            totalAmount: "3499.65",
          },
        });

        throw new Error("Simulated downstream business failure");
      }),
    /Simulated downstream business failure/
  );

  const rolledBackMilk = await prisma.milkEntry.findFirst({
    where: { correctionReason: refId },
  });
  assert.equal(rolledBackMilk, null);

  const countNotifs = await prisma.notification.count({
    where: { adminId: adminAId, referenceId: refId },
  });
  assert.equal(countNotifs, 0);
});

test("Notification creation failure & Outbox creation failure both roll back the entire transaction", async () => {
  const failTag1 = `notif_fail_${RUN_TAG}`;
  await assert.rejects(() =>
    prisma.$transaction(async (tx) => {
      const milkEntry = await tx.milkEntry.create({
        data: {
          customerId: customerAId,
          date: new Date("2026-12-10T03:00:00.000Z"),
          shift: "MORNING",
          milkType: "COW",
          quantity: "5.00",
          rate: "35.0000",
          totalAmount: "175.00",
          correctionReason: failTag1,
        },
      });

      // Invalid phone causes notificationIntentService.persist to throw
      await notificationIntentService.persist(tx, {
        adminId: adminAId,
        customerId: customerAId,
        eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
        referenceId: milkEntry.id,
        recipientPhone: "invalid-phone",
        payload: {
          dairyName: "Sahyadri Dairy",
          collectionDate: "2026-12-10",
          shift: "MORNING",
          quantity: "5",
          fat: "4.0",
          rate: "35",
          totalAmount: "175",
        },
      });
    })
  );

  assert.equal(
    await prisma.milkEntry.findFirst({ where: { correctionReason: failTag1 } }),
    null
  );

  // Outbox failure simulation
  const failTag2 = `outbox_fail_${RUN_TAG}`;
  await assert.rejects(
    () =>
      prisma.$transaction(async (tx) => {
        const milkEntry = await tx.milkEntry.create({
          data: {
            customerId: customerAId,
            date: new Date("2026-12-10T04:00:00.000Z"),
            shift: "EVENING",
            milkType: "COW",
            quantity: "6.00",
            rate: "35.0000",
            totalAmount: "210.00",
            correctionReason: failTag2,
          },
        });

        const proxyTx = new Proxy(tx, {
          get(target, prop) {
            if (prop === "notificationOutbox") {
              return {
                create: async () => {
                  throw new Error("Simulated outbox insert failure");
                },
              };
            }
            return (target as any)[prop];
          },
        });

        await notificationIntentService.persist(proxyTx, {
          adminId: adminAId,
          customerId: customerAId,
          eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
          referenceId: milkEntry.id,
          recipientPhone: "9876511111",
          payload: {
            dairyName: "Sahyadri Dairy",
            collectionDate: "2026-12-10",
            shift: "EVENING",
            quantity: "6",
            fat: "4.0",
            rate: "35",
            totalAmount: "210",
          },
        });
      }),
    /Simulated outbox insert failure/
  );

  assert.equal(
    await prisma.milkEntry.findFirst({ where: { correctionReason: failTag2 } }),
    null
  );
  assert.equal(
    await prisma.notification.findFirst({
      where: { messageBody: { contains: "Total: Rs.210" }, adminId: adminAId },
    }),
    null
  );
});

test("Concurrent duplicate creation: safe deduplication via advisory lock, no duplicate rows, identity mismatch detected", async () => {
  const sharedRefId = `concurrent_${RUN_TAG}`;

  const [res1, res2] = await Promise.all([
    prisma.$transaction((tx) =>
      notificationIntentService.persist(tx, {
        adminId: adminAId,
        customerId: customerAId,
        eventType: NOTIFICATION_EVENTS.FEED_SALE_CREATED,
        referenceId: sharedRefId,
        recipientPhone: "9876511111",
        payload: {
          dairyName: "Sahyadri Dairy",
          feedName: "Sugras",
          quantity: "2",
          quantityUnit: "bags",
          totalAmount: "2400",
          transactionDate: "2026-12-10",
        },
      })
    ),
    prisma.$transaction((tx) =>
      notificationIntentService.persist(tx, {
        adminId: adminAId,
        customerId: customerAId,
        eventType: NOTIFICATION_EVENTS.FEED_SALE_CREATED,
        referenceId: sharedRefId,
        recipientPhone: "9876511111",
        payload: {
          dairyName: "Sahyadri Dairy",
          feedName: "Sugras",
          quantity: "2",
          quantityUnit: "bags",
          totalAmount: "2400",
          transactionDate: "2026-12-10",
        },
      })
    ),
  ]);

  assert.equal(res1.notificationId, res2.notificationId);
  assert.equal(res1.outboxId, res2.outboxId);
  assert.equal([res1.created, res2.created].filter(Boolean).length, 1);
  assert.equal([res1.deduplicated, res2.deduplicated].filter(Boolean).length, 1);

  const count = await prisma.notification.count({
    where: { idempotencyKey: res1.idempotencyKey },
  });
  assert.equal(count, 1);

  // Detect inconsistent identity associated with existing key
  const mockMismatchTx = {
    notification: {
      findUnique: async () => ({
        id: "existing-id",
        adminId: adminAId,
        customerId: customerAId,
        eventType: NotificationEventType.FEED_SALE_CREATED,
        referenceId: "different-ref-id",
        priority: NotificationPriority.NORMAL,
        templateVersion: "v1.0.0",
        outbox: { id: "outbox-1" },
      }),
    },
  } as any;

  await assert.rejects(
    () =>
      notificationIntentService.persist(mockMismatchTx, {
        adminId: adminAId,
        customerId: customerAId,
        eventType: NOTIFICATION_EVENTS.FEED_SALE_CREATED,
        referenceId: sharedRefId,
        recipientPhone: "9876511111",
        payload: {
          dairyName: "Sahyadri Dairy",
          feedName: "Sugras",
          quantity: "2",
          quantityUnit: "bags",
          totalAmount: "2400",
          transactionDate: "2026-12-10",
        },
      }),
    (err: any) => err.code === "IDEMPOTENCY_IDENTITY_MISMATCH"
  );
});

test("Distinct correction & reversal event identities: MilkEntry + 2 MilkEntryAudit corrections + 1 reversal coexist", async () => {
  const milk = await prisma.milkEntry.create({
    data: {
      customerId: customerAId,
      date: new Date("2026-12-10T05:00:00.000Z"),
      shift: "MORNING",
      milkType: "COW",
      quantity: "10.00",
      fat: "4.00",
      rate: "35.0000",
      totalAmount: "350.00",
    },
  });

  const audit1 = await prisma.milkEntryAudit.create({
    data: {
      milkEntryId: milk.id,
      adminId: adminAId,
      customerId: customerAId,
      action: MilkEntryAuditAction.CORRECTED,
      reason: "Correction 1",
    },
  });

  const audit2 = await prisma.milkEntryAudit.create({
    data: {
      milkEntryId: milk.id,
      adminId: adminAId,
      customerId: customerAId,
      action: MilkEntryAuditAction.CORRECTED,
      reason: "Correction 2",
    },
  });

  const auditRev = await prisma.milkEntryAudit.create({
    data: {
      milkEntryId: milk.id,
      adminId: adminAId,
      customerId: customerAId,
      action: MilkEntryAuditAction.REVERSED,
      reason: "Reversed",
    },
  });

  const rCreate = await prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
      referenceId: milk.id,
      recipientPhone: "9876511111",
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

  const rCorr1 = await prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CORRECTED,
      referenceId: audit1.id,
      recipientPhone: "9876511111",
      payload: {
        dairyName: "Sahyadri Dairy",
        collectionDate: "2026-12-10",
        shift: "MORNING",
        quantity: "11",
        fat: "4.1",
        rate: "36",
        totalAmount: "396",
        previousAmount: "350",
      },
    })
  );

  const rCorr2 = await prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_CORRECTED,
      referenceId: audit2.id,
      recipientPhone: "9876511111",
      payload: {
        dairyName: "Sahyadri Dairy",
        collectionDate: "2026-12-10",
        shift: "MORNING",
        quantity: "12",
        fat: "4.2",
        rate: "37",
        totalAmount: "444",
        previousAmount: "396",
      },
    })
  );

  const rRev = await prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NOTIFICATION_EVENTS.MILK_COLLECTION_REVERSED,
      referenceId: auditRev.id,
      recipientPhone: "9876511111",
      payload: {
        dairyName: "Sahyadri Dairy",
        collectionDate: "2026-12-10",
        shift: "MORNING",
        quantity: "12",
        reversedAmount: "444",
      },
    })
  );

  const uniqueIds = new Set([
    rCreate.notificationId,
    rCorr1.notificationId,
    rCorr2.notificationId,
    rRev.notificationId,
  ]);
  assert.equal(uniqueIds.size, 4);
});

test("Tenant isolation & historical snapshot preservation: cross-tenant rejected, phone/message preserved on replay", async () => {
  // Cross-tenant customer rejected by DB composite FK
  await assert.rejects(() =>
    prisma.$transaction((tx) =>
      notificationIntentService.persist(tx, {
        adminId: adminAId,
        customerId: customerBId,
        eventType: NOTIFICATION_EVENTS.ADVANCE_ISSUED,
        referenceId: `cross_${RUN_TAG}`,
        recipientPhone: "9876522222",
        payload: {
          dairyName: "Sahyadri Dairy",
          advanceAmount: "1000",
          outstandingBalance: "1000",
          transactionDate: "2026-12-10",
        },
      })
    )
  );

  // Snapshot preservation even if customer phone changes & repeated persist is called
  const snapRef = `snap_${RUN_TAG}`;
  const first = await prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NOTIFICATION_EVENTS.ADVANCE_REPAID,
      referenceId: snapRef,
      recipientPhone: "9876511111",
      payload: {
        dairyName: "Sahyadri Dairy",
        repaidAmount: "500",
        remainingBalance: "1500",
        transactionDate: "2026-12-10",
      },
    })
  );

  await prisma.customer.update({
    where: { id: customerAId },
    data: { mobile: "9999977777" },
  });

  // Simulate status already advanced to SENT; replay must NOT overwrite phone, message, or reset status
  await prisma.notification.update({
    where: { id: first.notificationId },
    data: { status: NotificationStatus.SENT },
  });

  const replay = await prisma.$transaction((tx) =>
    notificationIntentService.persist(tx, {
      adminId: adminAId,
      customerId: customerAId,
      eventType: NOTIFICATION_EVENTS.ADVANCE_REPAID,
      referenceId: snapRef,
      recipientPhone: "9999977777",
      payload: {
        dairyName: "Different Name",
        repaidAmount: "999",
        remainingBalance: "0",
        transactionDate: "2026-12-10",
      },
    })
  );

  assert.equal(replay.deduplicated, true);
  assert.equal(replay.created, false);

  const afterReplay = await prisma.notification.findUniqueOrThrow({
    where: { id: first.notificationId },
  });
  assert.equal(afterReplay.recipientPhone, "+919876511111");
  assert.equal(afterReplay.status, NotificationStatus.SENT);
  assert.ok(afterReplay.messageBody.includes("Sahyadri Dairy"));
  assert.ok(afterReplay.messageBody.includes("Advance Repaid: Rs.500"));
});

