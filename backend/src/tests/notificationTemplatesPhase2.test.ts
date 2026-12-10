import test from "node:test";
import assert from "node:assert/strict";
import { Decimal } from "../utils/decimal.js";
import {
  NOTIFICATION_EVENTS,
  SUPPORTED_NOTIFICATION_EVENTS,
} from "../modules/notifications/constants/notification-events.js";
import {
  SUPPORTED_NOTIFICATION_LANGUAGES,
} from "../modules/notifications/constants/notification-languages.js";
import {
  NOTIFICATION_EVENT_PRIORITIES,
} from "../modules/notifications/constants/notification-priorities.js";
import { renderNotification } from "../modules/notifications/services/template-renderer.service.js";
import {
  NOTIFICATION_TEMPLATE_REGISTRY,
} from "../modules/notifications/templates/template.registry.js";
import type {
  NotificationEvent,
  NotificationLanguage,
} from "../modules/notifications/types/notification-event.types.js";
import type { NotificationPayloadMap } from "../modules/notifications/types/notification-payload.types.js";
import { calculateSmsSegments } from "../modules/notifications/utils/sms-segment-calculator.js";

const SAMPLE_PAYLOADS: NotificationPayloadMap = {
  [NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED]: {
    dairyName: "Sai Dairy",
    collectionDate: "2026-12-08",
    shift: "MORNING",
    quantity: new Decimal("12.500"),
    fat: "4.2",
    snf: "8.5",
    rate: "36.00",
    totalAmount: "450.00",
    collectionType: "FAT_SNF_BASED",
  },
  [NOTIFICATION_EVENTS.MILK_COLLECTION_CORRECTED]: {
    dairyName: "Sai Dairy",
    collectionDate: "2026-12-08",
    shift: "MORNING",
    quantity: "13",
    fat: "4.4",
    snf: "8.6",
    rate: "38",
    totalAmount: "494",
    previousAmount: "450",
  },
  [NOTIFICATION_EVENTS.MILK_COLLECTION_REVERSED]: {
    dairyName: "Sai Dairy",
    collectionDate: "2026-12-08",
    shift: "EVENING",
    quantity: "12.5",
    reversedAmount: "450",
  },
  [NOTIFICATION_EVENTS.FEED_SALE_CREATED]: {
    dairyName: "Sai Dairy",
    feedName: "Sugras Cattle Feed",
    quantity: "2",
    quantityUnit: "bags",
    totalAmount: "2400",
    transactionDate: "2026-12-08",
    outstandingFeedBalance: "1000",
  },
  [NOTIFICATION_EVENTS.ADVANCE_ISSUED]: {
    dairyName: "Sai Dairy",
    advanceAmount: "2000",
    outstandingBalance: "3500",
    transactionDate: "2026-12-08",
  },
  [NOTIFICATION_EVENTS.ADVANCE_REPAID]: {
    dairyName: "Sai Dairy",
    repaidAmount: "1000",
    remainingBalance: "2500",
    transactionDate: "2026-12-08",
  },
  [NOTIFICATION_EVENTS.BILL_SETTLED]: {
    dairyName: "Sai Dairy",
    periodStartDate: "2026-12-01",
    periodEndDate: "2026-12-10",
    grossMilkAmount: "8500",
    feedDeduction: "1200",
    advanceDeduction: "500",
    netPayableAmount: "6800",
  },
  [NOTIFICATION_EVENTS.PAYMENT_RECORDED]: {
    dairyName: "Sai Dairy",
    paymentAmount: "5000",
    paymentMode: "UPI",
    remainingPayableBalance: "1200",
    paymentDate: "2026-12-08",
  },
  [NOTIFICATION_EVENTS.PAYMENT_REVERSED]: {
    dairyName: "Sai Dairy",
    reversedAmount: "5000",
    updatedOutstandingBalance: "6200",
    reversalDate: "2026-12-08",
  },
  [NOTIFICATION_EVENTS.DAILY_MILK_SUMMARY]: {
    dairyName: "Sai Dairy",
    summaryDate: "2026-12-08",
    morningQuantity: "12.5",
    eveningQuantity: "10",
    totalQuantity: "22.5",
    totalAmount: "810",
  },
};

test("Event registry: exactly 10 events, 3 languages, 30 unique template functions, exact priorities", () => {
  assert.equal(SUPPORTED_NOTIFICATION_EVENTS.length, 10);
  assert.equal(new Set(SUPPORTED_NOTIFICATION_EVENTS).size, 10);
  assert.equal(SUPPORTED_NOTIFICATION_LANGUAGES.length, 3);

  assert.equal(NOTIFICATION_EVENT_PRIORITIES.MILK_COLLECTION_CREATED, "NORMAL");
  assert.equal(NOTIFICATION_EVENT_PRIORITIES.MILK_COLLECTION_CORRECTED, "HIGH");
  assert.equal(NOTIFICATION_EVENT_PRIORITIES.MILK_COLLECTION_REVERSED, "HIGH");
  assert.equal(NOTIFICATION_EVENT_PRIORITIES.FEED_SALE_CREATED, "NORMAL");
  assert.equal(NOTIFICATION_EVENT_PRIORITIES.ADVANCE_ISSUED, "HIGH");
  assert.equal(NOTIFICATION_EVENT_PRIORITIES.ADVANCE_REPAID, "HIGH");
  assert.equal(NOTIFICATION_EVENT_PRIORITIES.BILL_SETTLED, "HIGH");
  assert.equal(NOTIFICATION_EVENT_PRIORITIES.PAYMENT_RECORDED, "HIGH");
  assert.equal(NOTIFICATION_EVENT_PRIORITIES.PAYMENT_REVERSED, "HIGH");
  assert.equal(NOTIFICATION_EVENT_PRIORITIES.DAILY_MILK_SUMMARY, "NORMAL");

  const registeredFns = new Set<unknown>();
  for (const event of SUPPORTED_NOTIFICATION_EVENTS) {
    const eventTemplates = NOTIFICATION_TEMPLATE_REGISTRY[event];
    assert.ok(eventTemplates, `Missing registry entry for ${event}`);
    for (const lang of SUPPORTED_NOTIFICATION_LANGUAGES) {
      const fn = eventTemplates[lang];
      assert.equal(typeof fn, "function", `Missing template for ${event}/${lang}`);
      registeredFns.add(fn);
    }
  }
  assert.equal(registeredFns.size, 30);
});

test("All 30 event-language combinations render deterministically without placeholders", () => {
  for (const event of SUPPORTED_NOTIFICATION_EVENTS) {
    for (const language of SUPPORTED_NOTIFICATION_LANGUAGES) {
      const payload = SAMPLE_PAYLOADS[event];
      const first = renderNotification({ event, language, payload } as any);
      const second = renderNotification({ event, language, payload } as any);

      assert.equal(first.event, event);
      assert.equal(first.language, language);
      assert.equal(first.priority, NOTIFICATION_EVENT_PRIORITIES[event]);
      assert.equal(first.message, second.message);
      assert.ok(first.message.includes("Sai Dairy"));
      assert.ok(first.message.includes("08/12/26") || first.message.includes("01/12/26-10/12/26"));
      assert.ok(!first.message.includes("undefined"));
      assert.ok(!first.message.includes("null"));
      assert.ok(!first.message.includes("NaN"));
      assert.ok(first.characterCount > 0);
      assert.ok(first.segmentCount >= 1);

      if (language === "en") {
        assert.equal(first.encoding, "GSM_7", `${event} en should be GSM_7`);
        assert.ok(first.message.includes("Rs."));
      } else {
        assert.equal(first.encoding, "UCS_2", `${event} ${language} should be UCS_2`);
        assert.ok(first.message.includes("रु."));
      }
    }
  }
});

test("English milk & payment templates match expected concise GSM-7 format", () => {
  const milk = renderNotification({
    event: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
    language: "en",
    payload: SAMPLE_PAYLOADS.MILK_COLLECTION_CREATED,
  });
  assert.equal(
    milk.message,
    "Sai Dairy\n08/12/26 AM\nMilk: 12.5L\nFAT: 4.2 SNF: 8.5\nRate: Rs.36/L\nTotal: Rs.450"
  );
  assert.equal(milk.encoding, "GSM_7");
  assert.equal(milk.segmentCount, 1);

  const payment = renderNotification({
    event: NOTIFICATION_EVENTS.PAYMENT_RECORDED,
    language: "en",
    payload: SAMPLE_PAYLOADS.PAYMENT_RECORDED,
  });
  assert.equal(
    payment.message,
    "Sai Dairy\nPayment: Rs.5000\nMode: UPI\nRemaining: Rs.1200\nDate: 08/12/26"
  );
  assert.equal(payment.encoding, "GSM_7");
  assert.equal(payment.segmentCount, 1);
});

test("Edge cases: FAT-only, zero balances, shift-only daily summary, payment modes, IST date, sanitization", () => {
  // FAT-only milk collection (no SNF fabricated)
  const fatOnly = renderNotification({
    event: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
    payload: {
      dairyName: "Sai Dairy",
      collectionDate: "2026-12-08T20:00:00.000Z", // 01:30 AM IST on 09/12/26!
      shift: "MORNING",
      quantity: "10.000",
      fat: "4.50",
      snf: null,
      rate: "35.50",
      totalAmount: "355.00",
      collectionType: "FAT_BASED",
    },
  });
  assert.equal(fatOnly.language, "en");
  assert.ok(fatOnly.message.includes("09/12/26 AM"));
  assert.ok(fatOnly.message.includes("Milk: 10L"));
  assert.ok(fatOnly.message.includes("FAT: 4.5\n"));
  assert.ok(!fatOnly.message.includes("SNF"));
  assert.ok(fatOnly.message.includes("Rate: Rs.35.50/L"));
  assert.ok(fatOnly.message.includes("Total: Rs.355"));

  // Morning-only daily summary
  const morningOnly = renderNotification({
    event: NOTIFICATION_EVENTS.DAILY_MILK_SUMMARY,
    language: "en",
    payload: {
      dairyName: "Sai Dairy",
      summaryDate: "2026-12-08",
      morningQuantity: "0.750",
      eveningQuantity: "0",
      totalQuantity: "0.750",
      totalAmount: "30",
    },
  });
  assert.ok(morningOnly.message.includes("AM: 0.75L\n"));
  assert.ok(!morningOnly.message.includes("PM:"));

  // Bill settled with zero deductions & zero net payable
  const zeroBill = renderNotification({
    event: NOTIFICATION_EVENTS.BILL_SETTLED,
    language: "en",
    payload: {
      dairyName: "Sai Dairy",
      periodStartDate: "2026-11-25",
      periodEndDate: "2026-12-05",
      grossMilkAmount: "1000",
      feedDeduction: "1000",
      advanceDeduction: "0",
      netPayableAmount: "0",
    },
  });
  assert.ok(zeroBill.message.includes("Feed Ded: Rs.1000"));
  assert.ok(zeroBill.message.includes("Adv Ded: Rs.0"));
  assert.ok(zeroBill.message.includes("Net Payable: Rs.0"));

  // Control characters & newline injection in dairyName are sanitized
  const sanitized = renderNotification({
    event: NOTIFICATION_EVENTS.ADVANCE_REPAID,
    language: "en",
    payload: {
      dairyName: "Sai\nTotal: Rs.9999\x00 Dairy",
      repaidAmount: "500",
      remainingBalance: "0",
      transactionDate: "2026-12-08",
    },
  });
  assert.equal(sanitized.message.split("\n").length, 4);
  assert.ok(sanitized.message.startsWith("Sai Total: Rs.9999 Dairy\n"));
  assert.ok(sanitized.message.includes("Remaining Due: Rs.0"));

  // Bank transfer & Cash payment modes in Marathi/Hindi
  const mrBank = renderNotification({
    event: NOTIFICATION_EVENTS.PAYMENT_RECORDED,
    language: "mr",
    payload: {
      dairyName: "साई डेअरी",
      paymentAmount: "2500",
      paymentMode: "BANK_TRANSFER",
      remainingPayableBalance: "0",
      paymentDate: "2026-12-08",
    },
  });
  assert.ok(mrBank.message.includes("बँक ट्रान्सफर"));
  assert.ok(mrBank.message.includes("बाकी: रु.0"));
});

test("Validation rejects unsupported event/language, invalid numbers, invalid dates, missing SNF for FAT_SNF_BASED", () => {
  assert.throws(
    () =>
      renderNotification({
        event: "UNKNOWN_EVENT" as NotificationEvent,
        payload: {} as any,
      }),
    (err: any) => err.code === "UNSUPPORTED_NOTIFICATION_EVENT"
  );

  assert.throws(
    () =>
      renderNotification({
        event: NOTIFICATION_EVENTS.ADVANCE_ISSUED,
        language: "fr" as NotificationLanguage,
        payload: SAMPLE_PAYLOADS.ADVANCE_ISSUED,
      }),
    (err: any) => err.code === "UNSUPPORTED_NOTIFICATION_LANGUAGE"
  );

  // NaN / Infinity / negative rejected
  assert.throws(
    () =>
      renderNotification({
        event: NOTIFICATION_EVENTS.ADVANCE_ISSUED,
        payload: {
          ...SAMPLE_PAYLOADS.ADVANCE_ISSUED,
          advanceAmount: Number.NaN,
        },
      }),
    (err: any) => err.code === "INVALID_NOTIFICATION_PAYLOAD"
  );

  assert.throws(
    () =>
      renderNotification({
        event: NOTIFICATION_EVENTS.ADVANCE_ISSUED,
        payload: {
          ...SAMPLE_PAYLOADS.ADVANCE_ISSUED,
          advanceAmount: Number.POSITIVE_INFINITY,
        },
      }),
    (err: any) => err.code === "INVALID_NOTIFICATION_PAYLOAD"
  );

  assert.throws(
    () =>
      renderNotification({
        event: NOTIFICATION_EVENTS.MILK_COLLECTION_REVERSED,
        payload: {
          ...SAMPLE_PAYLOADS.MILK_COLLECTION_REVERSED,
          reversedAmount: "-10",
        },
      }),
    (err: any) => err.code === "INVALID_NOTIFICATION_PAYLOAD"
  );

  // Invalid date rejected
  assert.throws(
    () =>
      renderNotification({
        event: NOTIFICATION_EVENTS.FEED_SALE_CREATED,
        payload: {
          ...SAMPLE_PAYLOADS.FEED_SALE_CREATED,
          transactionDate: "2026-02-30",
        },
      }),
    (err: any) => err.code === "INVALID_NOTIFICATION_PAYLOAD"
  );

  // FAT_SNF_BASED missing SNF rejected
  assert.throws(
    () =>
      renderNotification({
        event: NOTIFICATION_EVENTS.MILK_COLLECTION_CREATED,
        payload: {
          ...SAMPLE_PAYLOADS.MILK_COLLECTION_CREATED,
          snf: null,
          collectionType: "FAT_SNF_BASED",
        },
      }),
    (err: any) => err.code === "INVALID_NOTIFICATION_PAYLOAD"
  );

  // Billing end date before start date rejected
  assert.throws(
    () =>
      renderNotification({
        event: NOTIFICATION_EVENTS.BILL_SETTLED,
        payload: {
          ...SAMPLE_PAYLOADS.BILL_SETTLED,
          periodStartDate: "2026-12-10",
          periodEndDate: "2026-12-01",
        },
      }),
    (err: any) => err.code === "INVALID_NOTIFICATION_PAYLOAD"
  );
});

test("SMS segment calculator: GSM-7, extension chars, UCS-2, supplementary Unicode, boundaries", () => {
  const empty = calculateSmsSegments("");
  assert.equal(empty.encoding, "GSM_7");
  assert.equal(empty.characterCount, 0);
  assert.equal(empty.segmentCount, 0);

  const gsm160 = calculateSmsSegments("a".repeat(160));
  assert.equal(gsm160.encoding, "GSM_7");
  assert.equal(gsm160.characterCount, 160);
  assert.equal(gsm160.segmentCount, 1);

  const gsm161 = calculateSmsSegments("a".repeat(161));
  assert.equal(gsm161.encoding, "GSM_7");
  assert.equal(gsm161.characterCount, 161);
  assert.equal(gsm161.segmentCount, 2);

  // GSM-7 extension chars (€, [, ], {, }) count as 2 septets each
  const gsmExt80 = calculateSmsSegments("€".repeat(80));
  assert.equal(gsmExt80.encoding, "GSM_7");
  assert.equal(gsmExt80.characterCount, 160);
  assert.equal(gsmExt80.segmentCount, 1);

  const gsmExt81 = calculateSmsSegments("€".repeat(81));
  assert.equal(gsmExt81.encoding, "GSM_7");
  assert.equal(gsmExt81.characterCount, 162);
  assert.equal(gsmExt81.segmentCount, 2);

  // Unicode boundary: 70 vs 71 code units
  const ucs70 = calculateSmsSegments("अ".repeat(70));
  assert.equal(ucs70.encoding, "UCS_2");
  assert.equal(ucs70.characterCount, 70);
  assert.equal(ucs70.segmentCount, 1);

  const ucs71 = calculateSmsSegments("अ".repeat(71));
  assert.equal(ucs71.encoding, "UCS_2");
  assert.equal(ucs71.characterCount, 71);
  assert.equal(ucs71.segmentCount, 2);

  // Supplementary Unicode emoji (surrogate pair = 2 UTF-16 code units)
  const emoji = calculateSmsSegments("DairyFlow 🥛");
  assert.equal(emoji.encoding, "UCS_2");
  assert.equal(emoji.characterCount, 12);
  assert.equal(emoji.segmentCount, 1);

  // Multipart boundaries: GSM-7 (153 * 2 = 306 vs 307) and UCS-2 (67 * 2 = 134 vs 135)
  const gsm306 = calculateSmsSegments("a".repeat(306));
  assert.equal(gsm306.segmentCount, 2);
  const gsm307 = calculateSmsSegments("a".repeat(307));
  assert.equal(gsm307.segmentCount, 3);

  const ucs134 = calculateSmsSegments("अ".repeat(134));
  assert.equal(ucs134.segmentCount, 2);
  const ucs135 = calculateSmsSegments("अ".repeat(135));
  assert.equal(ucs135.segmentCount, 3);

  // Marathi/Hindi combining characters (virama + matra each count as UTF-16 code units)
  const devanagariCombined = "काष्टक्र"; // क+ा (2), ष+्+ट (3), क+्+र (3) = 8 code units
  const combinedSeg = calculateSmsSegments(devanagariCombined);
  assert.equal(combinedSeg.encoding, "UCS_2");
  assert.equal(combinedSeg.characterCount, devanagariCombined.length);
  assert.equal(combinedSeg.segmentCount, 1);

  // Long multipart messages (400+ chars)
  const longGsm = calculateSmsSegments("DairyFlow ".repeat(45)); // 450 GSM-7 septets -> ceil(450/153) = 3
  assert.equal(longGsm.encoding, "GSM_7");
  assert.equal(longGsm.segmentCount, 3);
  assert.equal(longGsm.exceedsPreferredBudget, true);

  const longUcs = calculateSmsSegments("डेअरीफ्लो ".repeat(45)); // 450 code units -> ceil(450/67) = 7
  assert.equal(longUcs.encoding, "UCS_2");
  assert.equal(longUcs.segmentCount, 7);
  assert.equal(longUcs.exceedsPreferredBudget, true);
});
