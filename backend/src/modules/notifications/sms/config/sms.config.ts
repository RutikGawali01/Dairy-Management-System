import { z } from "zod";
import type { SmsConfig, SmsGatewayMode, SmsProviderType } from "../types/sms.types.js";

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_DAILY_SEGMENT_LIMIT = 100;

const baseNumericAndProviderSchema = z.object({
  SMS_PROVIDER: z.enum(["android", "mock"]).default("android"),
  SMS_GATEWAY_MODE: z.enum(["local", "cloud", "private"]).default("local"),
  SMS_GATEWAY_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000, "SMS_GATEWAY_TIMEOUT_MS must be at least 1000ms")
    .max(60000, "SMS_GATEWAY_TIMEOUT_MS must not exceed 60000ms")
    .default(DEFAULT_TIMEOUT_MS),
  SMS_MAX_ATTEMPTS: z.coerce
    .number()
    .int()
    .min(1, "SMS_MAX_ATTEMPTS must be at least 1")
    .max(20, "SMS_MAX_ATTEMPTS must not exceed 20")
    .default(DEFAULT_MAX_ATTEMPTS),
  SMS_DAILY_SEGMENT_LIMIT: z.coerce
    .number()
    .int()
    .min(1, "SMS_DAILY_SEGMENT_LIMIT must be at least 1")
    .max(100_000, "SMS_DAILY_SEGMENT_LIMIT must not exceed 100000")
    .default(DEFAULT_DAILY_SEGMENT_LIMIT),
  SMS_GATEWAY_DEVICE_ID: z.string().trim().optional(),
  SMS_GATEWAY_SIM_NUMBER: z.preprocess(
    (val) => (val === "" || val === undefined ? undefined : Number(val)),
    z.number().int().min(1).max(2).optional()
  ),
  SMS_WEBHOOK_SECRET: z.string().trim().optional(),
  SMS_TEST_RECIPIENT: z.string().trim().optional(),
});

const enabledSmsEnvSchema = baseNumericAndProviderSchema
  .extend({
    SMS_GATEWAY_BASE_URL: z.string().trim().optional(),
    SMS_GATEWAY_USERNAME: z.string().trim().optional(),
    SMS_GATEWAY_PASSWORD: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.SMS_PROVIDER !== "android") {
      return;
    }

    const baseUrl = data.SMS_GATEWAY_BASE_URL ?? "";
    let isValidUrl = false;
    try {
      const parsedUrl = new URL(baseUrl);
      isValidUrl = parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:";
    } catch {
      isValidUrl = false;
    }

    if (!isValidUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SMS_GATEWAY_BASE_URL"],
        message: "SMS_GATEWAY_BASE_URL must be a valid http:// or https:// URL when SMS_ENABLED=true",
      });
    }

    if (!data.SMS_GATEWAY_USERNAME || data.SMS_GATEWAY_USERNAME.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SMS_GATEWAY_USERNAME"],
        message: "SMS_GATEWAY_USERNAME is required when SMS_ENABLED=true",
      });
    }

    if (!data.SMS_GATEWAY_PASSWORD || data.SMS_GATEWAY_PASSWORD.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SMS_GATEWAY_PASSWORD"],
        message: "SMS_GATEWAY_PASSWORD is required when SMS_ENABLED=true",
      });
    }
  });

function parseBooleanFlag(val: string | undefined): boolean {
  if (!val) return false;
  return val.trim().toLowerCase() === "true";
}

function normalizeBaseUrl(url: string): string {
  return url.replace(/\/+$/, "");
}

/**
 * Loads and validates SMS configuration from environment variables.
 * When SMS_ENABLED is false (default), missing gateway credentials will NOT throw,
 * ensuring the core DairyFlow backend starts normally without an SMS gateway.
 */
export function loadSmsConfig(env: NodeJS.ProcessEnv = process.env): SmsConfig {
  const enabled = parseBooleanFlag(env.SMS_ENABLED);
  const webhookSecretInput =
    env.SMS_WEBHOOK_SECRET?.trim() || env.SMS_GATEWAY_WEBHOOK_SECRET?.trim() || undefined;

  const commonInput = {
    SMS_PROVIDER: env.SMS_PROVIDER?.trim().toLowerCase() || "android",
    SMS_GATEWAY_MODE: env.SMS_GATEWAY_MODE?.trim().toLowerCase() || "local",
    SMS_GATEWAY_TIMEOUT_MS: env.SMS_GATEWAY_TIMEOUT_MS || DEFAULT_TIMEOUT_MS,
    SMS_MAX_ATTEMPTS: env.SMS_MAX_ATTEMPTS || env.SMS_QUEUE_ATTEMPTS || DEFAULT_MAX_ATTEMPTS,
    SMS_DAILY_SEGMENT_LIMIT: env.SMS_DAILY_SEGMENT_LIMIT || DEFAULT_DAILY_SEGMENT_LIMIT,
    SMS_GATEWAY_DEVICE_ID: env.SMS_GATEWAY_DEVICE_ID,
    SMS_GATEWAY_SIM_NUMBER: env.SMS_GATEWAY_SIM_NUMBER,
    SMS_WEBHOOK_SECRET: webhookSecretInput,
    SMS_TEST_RECIPIENT: env.SMS_TEST_RECIPIENT,
  };

  if (!enabled) {
    const parsedDisabled = baseNumericAndProviderSchema.safeParse(commonInput);
    if (!parsedDisabled.success) {
      const details = parsedDisabled.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      throw new Error(`Invalid SMS configuration: ${details}`);
    }

    return {
      enabled: false,
      provider: parsedDisabled.data.SMS_PROVIDER,
      mode: parsedDisabled.data.SMS_GATEWAY_MODE,
      baseUrl: env.SMS_GATEWAY_BASE_URL ? normalizeBaseUrl(env.SMS_GATEWAY_BASE_URL.trim()) : "",
      username: env.SMS_GATEWAY_USERNAME?.trim() || "",
      password: env.SMS_GATEWAY_PASSWORD || "",
      timeoutMs: parsedDisabled.data.SMS_GATEWAY_TIMEOUT_MS,
      deviceId: parsedDisabled.data.SMS_GATEWAY_DEVICE_ID || undefined,
      simNumber: parsedDisabled.data.SMS_GATEWAY_SIM_NUMBER,
      webhookSecret: parsedDisabled.data.SMS_WEBHOOK_SECRET || undefined,
      testRecipient: parsedDisabled.data.SMS_TEST_RECIPIENT || undefined,
      maxAttempts: parsedDisabled.data.SMS_MAX_ATTEMPTS,
      dailySegmentLimit: parsedDisabled.data.SMS_DAILY_SEGMENT_LIMIT,
    };
  }

  const parsed = enabledSmsEnvSchema.safeParse({
    ...commonInput,
    SMS_GATEWAY_BASE_URL: env.SMS_GATEWAY_BASE_URL,
    SMS_GATEWAY_USERNAME: env.SMS_GATEWAY_USERNAME,
    SMS_GATEWAY_PASSWORD: env.SMS_GATEWAY_PASSWORD,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid SMS configuration: ${details}`);
  }

  const normalizedUrl = parsed.data.SMS_GATEWAY_BASE_URL
    ? normalizeBaseUrl(parsed.data.SMS_GATEWAY_BASE_URL)
    : "";

  // Enforce HTTPS for remote Android gateway modes in production
  if (
    parsed.data.SMS_PROVIDER === "android" &&
    env.NODE_ENV === "production" &&
    (parsed.data.SMS_GATEWAY_MODE === "cloud" || parsed.data.SMS_GATEWAY_MODE === "private") &&
    !normalizedUrl.startsWith("https://")
  ) {
    throw new Error(
      "Invalid SMS configuration: SMS_GATEWAY_BASE_URL must use https:// in production for cloud/private mode"
    );
  }

  return {
    enabled: true,
    provider: parsed.data.SMS_PROVIDER,
    mode: parsed.data.SMS_GATEWAY_MODE,
    baseUrl: normalizedUrl,
    username: parsed.data.SMS_GATEWAY_USERNAME || "",
    password: parsed.data.SMS_GATEWAY_PASSWORD || "",
    timeoutMs: parsed.data.SMS_GATEWAY_TIMEOUT_MS,
    deviceId: parsed.data.SMS_GATEWAY_DEVICE_ID || undefined,
    simNumber: parsed.data.SMS_GATEWAY_SIM_NUMBER,
    webhookSecret: parsed.data.SMS_WEBHOOK_SECRET || undefined,
    testRecipient: parsed.data.SMS_TEST_RECIPIENT || undefined,
    maxAttempts: parsed.data.SMS_MAX_ATTEMPTS,
    dailySegmentLimit: parsed.data.SMS_DAILY_SEGMENT_LIMIT,
  };
}

