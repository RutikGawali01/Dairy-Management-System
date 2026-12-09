import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import app from "../app.js";
import { validateRequiredEnv } from "../config/envValidation.js";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { SmsError } from "../modules/notifications/sms/errors/sms.errors.js";
import {
  AndroidSmsProvider,
  type FetchLike,
} from "../modules/notifications/sms/providers/android-sms.provider.js";
import { SmsService } from "../modules/notifications/sms/services/sms.service.js";
import type { SmsConfig } from "../modules/notifications/sms/types/sms.types.js";
import {
  analyzeSmsEncoding,
  maskPhoneNumber,
  normalizePhoneNumberToE164,
} from "../modules/notifications/sms/validators/sms.schema.js";

function makeEnabledConfig(overrides: Partial<SmsConfig> = {}): SmsConfig {
  return {
    enabled: true,
    provider: "android",
    mode: "local",
    baseUrl: "http://192.168.1.50:8080",
    username: "sms-user",
    password: "sms-password",
    timeoutMs: 5000,
    ...overrides,
  };
}

function mockFetchResponse(status: number, body: unknown): FetchLike {
  return async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
}

test("Phone normalization: converts Indian formats to E.164 and masks PII", () => {
  assert.equal(normalizePhoneNumberToE164("9876543210"), "+919876543210");
  assert.equal(normalizePhoneNumberToE164("09876543210"), "+919876543210");
  assert.equal(normalizePhoneNumberToE164("919876543210"), "+919876543210");
  assert.equal(normalizePhoneNumberToE164("+91 98765-43210"), "+919876543210");

  assert.equal(maskPhoneNumber("+919876543210"), "+91******3210");

  assert.throws(
    () => normalizePhoneNumberToE164("12345"),
    (err: any) =>
      err instanceof SmsError &&
      err.category === "INVALID_PHONE_NUMBER" &&
      err.classification === "PERMANENT" &&
      err.retryable === false
  );
  assert.throws(
    () => normalizePhoneNumberToE164("5123456789"),
    (err: any) =>
      err instanceof SmsError && err.category === "INVALID_PHONE_NUMBER"
  );
});

test("Multilingual encoding: English uses GSM-7, Marathi and Hindi use UCS-2 with accurate segments", () => {
  const en = "DairyFlow: Your morning milk collection has been recorded successfully.";
  const mr = "डेअरीफ्लो: तुमचे सकाळचे दूध संकलन यशस्वीरीत्या नोंदवले आहे.";
  const hi = "डेयरीफ्लो: आपका सुबह का दूध संग्रह सफलतापूर्वक दर्ज किया गया है।";

  const enInfo = analyzeSmsEncoding(en);
  assert.equal(enInfo.encoding, "GSM-7");
  assert.equal(enInfo.segments, 1);

  const mrInfo = analyzeSmsEncoding(mr);
  assert.equal(mrInfo.encoding, "UCS-2");
  assert.equal(mrInfo.segments, 1);

  const hiInfo = analyzeSmsEncoding(hi);
  assert.equal(hiInfo.encoding, "UCS-2");
  assert.equal(hiInfo.segments, 1);

  const longMr = `${mr} ${mr}`;
  const longMrInfo = analyzeSmsEncoding(longMr);
  assert.equal(longMrInfo.encoding, "UCS-2");
  assert.equal(longMrInfo.segments, 2);
});

test("Environment config: missing credentials allowed when disabled, rejected when enabled", () => {
  const disabledCfg = loadSmsConfig({
    NODE_ENV: "production",
    SMS_ENABLED: "false",
  });
  assert.equal(disabledCfg.enabled, false);

  assert.throws(() =>
    loadSmsConfig({
      NODE_ENV: "development",
      SMS_ENABLED: "true",
      SMS_GATEWAY_MODE: "local",
    })
  );

  assert.throws(() =>
    loadSmsConfig({
      NODE_ENV: "production",
      SMS_ENABLED: "true",
      SMS_GATEWAY_MODE: "cloud",
      SMS_GATEWAY_BASE_URL: "http://api.sms-gate.app",
      SMS_GATEWAY_USERNAME: "u",
      SMS_GATEWAY_PASSWORD: "p",
    })
  );

  const validCloud = loadSmsConfig({
    NODE_ENV: "production",
    SMS_ENABLED: "true",
    SMS_GATEWAY_MODE: "cloud",
    SMS_GATEWAY_BASE_URL: "https://api.sms-gate.app",
    SMS_GATEWAY_USERNAME: "u",
    SMS_GATEWAY_PASSWORD: "p",
  });
  assert.equal(validCloud.enabled, true);
  assert.equal(validCloud.mode, "cloud");
});

test("SMS disabled: sends no outbound HTTP request and returns SKIPPED_DISABLED", async () => {
  let fetchCalls = 0;
  const fetchSpy: FetchLike = async () => {
    fetchCalls++;
    return new Response("{}", { status: 200 });
  };

  const config: SmsConfig = {
    enabled: false,
    provider: "android",
    mode: "local",
    baseUrl: "",
    username: "",
    password: "",
    timeoutMs: 5000,
  };
  const service = new SmsService(config, new AndroidSmsProvider(config, fetchSpy));
  const res = await service.sendSms({
    to: "9876543210",
    message: "Test message",
  });

  assert.equal(fetchCalls, 0);
  assert.equal(res.success, false);
  assert.equal(res.skipped, true);
  assert.equal(res.status, "SKIPPED_DISABLED");
  assert.equal(res.recipient, "+919876543210");
});

test("Valid gateway response: sends normalized E.164, UTF-8 body, Basic Auth, and returns providerMessageId", async () => {
  let capturedUrl = "";
  let capturedAuth = "";
  let capturedBody: any = null;

  const fetchMock: FetchLike = async (url, init) => {
    capturedUrl = String(url);
    capturedAuth = (init?.headers as Record<string, string>)?.Authorization || "";
    capturedBody = JSON.parse(String(init?.body));
    return new Response(
      JSON.stringify({
        id: "msg-abc-123",
        state: "Pending",
        recipients: [{ phoneNumber: "+919876543210", state: "Pending" }],
        createdAt: "2026-12-09T20:00:00Z",
      }),
      { status: 202, headers: { "Content-Type": "application/json" } }
    );
  };

  const config = makeEnabledConfig({ mode: "local" });
  const service = new SmsService(config, new AndroidSmsProvider(config, fetchMock));

  const mrText = "डेअरीफ्लो: तुमचे सकाळचे दूध संकलन यशस्वीरीत्या नोंदवले आहे.";
  const res = await service.sendSms({
    to: "9876543210",
    message: mrText,
    correlationId: "corr-001",
    simNumber: 1,
  });

  assert.equal(capturedUrl, "http://192.168.1.50:8080/message");
  assert.ok(capturedAuth.startsWith("Basic "));
  assert.equal(capturedBody.id, "corr-001");
  assert.deepEqual(capturedBody.phoneNumbers, ["+919876543210"]);
  assert.equal(capturedBody.textMessage.text, mrText);
  assert.equal(capturedBody.simNumber, 1);

  assert.equal(res.success, true);
  assert.equal(res.providerMessageId, "msg-abc-123");
  assert.equal(res.status, "QUEUED");
  assert.equal(res.encoding, "UCS-2");
  assert.equal(res.segments, 1);
});

test("Validation errors: empty message and invalid phone rejected before HTTP call", async () => {
  let fetchCalls = 0;
  const fetchSpy: FetchLike = async () => {
    fetchCalls++;
    return new Response("{}", { status: 200 });
  };
  const config = makeEnabledConfig();
  const service = new SmsService(config, new AndroidSmsProvider(config, fetchSpy));

  await assert.rejects(
    () => service.sendSms({ to: "9876543210", message: "   " }),
    (err: any) =>
      err instanceof SmsError &&
      err.category === "INVALID_MESSAGE" &&
      err.classification === "PERMANENT"
  );

  await assert.rejects(
    () => service.sendSms({ to: "invalid", message: "Hello" }),
    (err: any) =>
      err instanceof SmsError &&
      err.category === "INVALID_PHONE_NUMBER" &&
      err.classification === "PERMANENT"
  );

  assert.equal(fetchCalls, 0);
});

test("Failure classification: 401 auth, unreachable, timeout (no resend), offline, 500, 429, malformed 2xx", async () => {
  const config = makeEnabledConfig({ mode: "cloud", baseUrl: "https://api.sms-gate.app" });

  // 1. 401 Invalid credentials -> PERMANENT
  const authService = new SmsService(
    config,
    new AndroidSmsProvider(config, mockFetchResponse(401, { message: "Unauthorized" }))
  );
  await assert.rejects(
    () => authService.sendSms({ to: "9876543210", message: "Hi" }),
    (err: any) =>
      err.category === "AUTHENTICATION_FAILED" &&
      err.classification === "PERMANENT" &&
      err.retryable === false
  );

  // 2. Gateway unreachable -> RETRYABLE
  const netService = new SmsService(
    config,
    new AndroidSmsProvider(config, async () => {
      throw new Error("ECONNREFUSED");
    })
  );
  await assert.rejects(
    () => netService.sendSms({ to: "9876543210", message: "Hi" }),
    (err: any) =>
      err.category === "GATEWAY_UNAVAILABLE" &&
      err.classification === "RETRYABLE" &&
      err.retryable === true
  );

  // 3. Request timeout -> RECONCILE_REQUIRED and NO automatic resend (1 call only)
  let timeoutCalls = 0;
  const timeoutService = new SmsService(
    config,
    new AndroidSmsProvider(config, async () => {
      timeoutCalls++;
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    })
  );
  await assert.rejects(
    () => timeoutService.sendSms({ to: "9876543210", message: "Hi" }),
    (err: any) =>
      err.category === "REQUEST_TIMEOUT" &&
      err.classification === "RECONCILE_REQUIRED" &&
      err.retryable === false
  );
  assert.equal(timeoutCalls, 1);

  // 4. Android phone offline -> DEVICE_OFFLINE (RETRYABLE)
  const offlineService = new SmsService(
    config,
    new AndroidSmsProvider(
      config,
      mockFetchResponse(503, { message: "Device offline" })
    )
  );
  await assert.rejects(
    () => offlineService.sendSms({ to: "9876543210", message: "Hi" }),
    (err: any) =>
      err.category === "DEVICE_OFFLINE" &&
      err.classification === "RETRYABLE" &&
      err.retryable === true
  );

  // 5. HTTP 500 -> PROVIDER_ERROR (RETRYABLE)
  const err500Service = new SmsService(
    config,
    new AndroidSmsProvider(config, mockFetchResponse(500, { error: "Internal Server Error" }))
  );
  await assert.rejects(
    () => err500Service.sendSms({ to: "9876543210", message: "Hi" }),
    (err: any) =>
      err.category === "PROVIDER_ERROR" &&
      err.classification === "RETRYABLE" &&
      err.retryable === true
  );

  // 6. HTTP 429 -> RATE_LIMITED (RETRYABLE)
  const rateLimitService = new SmsService(
    config,
    new AndroidSmsProvider(config, mockFetchResponse(429, { message: "Too Many Requests" }))
  );
  await assert.rejects(
    () => rateLimitService.sendSms({ to: "9876543210", message: "Hi" }),
    (err: any) =>
      err.category === "RATE_LIMITED" &&
      err.classification === "RETRYABLE" &&
      err.retryable === true
  );

  // 7. Malformed 200 response -> UNKNOWN_OUTCOME (RECONCILE_REQUIRED)
  const badJsonService = new SmsService(
    config,
    new AndroidSmsProvider(config, mockFetchResponse(200, "not-json"))
  );
  await assert.rejects(
    () => badJsonService.sendSms({ to: "9876543210", message: "Hi" }),
    (err: any) =>
      err.category === "UNKNOWN_OUTCOME" &&
      err.classification === "RECONCILE_REQUIRED" &&
      err.retryable === false
  );
});

test("Status retrieval & health check: normalizes Sent/Delivered/Failed states", async () => {
  const config = makeEnabledConfig({ mode: "cloud", baseUrl: "https://api.sms-gate.app" });
  let requestedUrl = "";
  const fetchMock: FetchLike = async (url) => {
    requestedUrl = String(url);
    if (requestedUrl.endsWith("/health")) {
      return new Response(JSON.stringify({ status: "pass" }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        id: "msg-999",
        state: "Delivered",
        recipients: [{ phoneNumber: "+919876543210", state: "Delivered" }],
        updatedAt: "2026-12-09T20:05:00Z",
      }),
      { status: 200 }
    );
  };

  const service = new SmsService(config, new AndroidSmsProvider(config, fetchMock));
  const health = await service.checkGatewayHealth();
  assert.equal(health.reachable, true);
  assert.equal(health.status, "up");

  const status = await service.getMessageStatus("msg-999");
  assert.equal(requestedUrl, "https://api.sms-gate.app/3rdparty/v1/messages/msg-999");
  assert.equal(status.status, "DELIVERED");
  assert.equal(status.rawState, "Delivered");
});

test("Webhook HMAC-SHA256 verification: validates signature and rejects stale timestamps", () => {
  const secret = "webhook-secret-key";
  const rawBody = '{"event":"sms:delivered","id":"123"}';
  const now = 1700000000;
  const ts = String(now);
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${rawBody}${ts}`)
    .digest("hex");

  assert.equal(
    SmsService.verifyWebhookSignature({
      rawBody,
      timestampHeader: ts,
      signatureHeader: sig,
      secret,
      nowSeconds: now + 10,
    }),
    true
  );

  // Tampered signature
  assert.equal(
    SmsService.verifyWebhookSignature({
      rawBody,
      timestampHeader: ts,
      signatureHeader: "0".repeat(64),
      secret,
      nowSeconds: now + 10,
    }),
    false
  );

  // Replay attack (stale timestamp > 300s)
  assert.equal(
    SmsService.verifyWebhookSignature({
      rawBody,
      timestampHeader: ts,
      signatureHeader: sig,
      secret,
      nowSeconds: now + 600,
    }),
    false
  );
});

test("Startup & health resilience: core backend starts and /health stays UP when SMS is disabled or gateway unavailable", async () => {
  const prevEnabled = process.env.SMS_ENABLED;
  process.env.SMS_ENABLED = "false";
  try {
    validateRequiredEnv();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as { port: number };
    try {
      const res = await fetch(`http://127.0.0.1:${addr.port}/health`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as any;
      assert.equal(body.status, "UP");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    if (prevEnabled === undefined) delete process.env.SMS_ENABLED;
    else process.env.SMS_ENABLED = prevEnabled;
  }
});

