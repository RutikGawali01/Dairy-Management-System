import { z } from "zod";
import type { SmsConfig, SmsGatewayMode, SmsProviderType } from "../types/sms.types.js";

const DEFAULT_TIMEOUT_MS = 10_000;

const enabledSmsEnvSchema = z.object({
  SMS_PROVIDER: z.enum(["android"]).default("android"),
  SMS_GATEWAY_MODE: z.enum(["local", "cloud", "private"]).default("local"),
  SMS_GATEWAY_BASE_URL: z
    .string()
    .trim()
    .url("SMS_GATEWAY_BASE_URL must be a valid URL when SMS_ENABLED=true")
    .refine(
      (url) => url.startsWith("http://") || url.startsWith("https://"),
      "SMS_GATEWAY_BASE_URL must use http:// or https://"
    ),
  SMS_GATEWAY_USERNAME: z
    .string()
    .trim()
    .min(1, "SMS_GATEWAY_USERNAME is required when SMS_ENABLED=true"),
  SMS_GATEWAY_PASSWORD: z
    .string()
    .min(1, "SMS_GATEWAY_PASSWORD is required when SMS_ENABLED=true"),
  SMS_GATEWAY_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000, "SMS_GATEWAY_TIMEOUT_MS must be at least 1000ms")
    .max(60000, "SMS_GATEWAY_TIMEOUT_MS must not exceed 60000ms")
    .default(DEFAULT_TIMEOUT_MS),
  SMS_GATEWAY_DEVICE_ID: z.string().trim().optional(),
  SMS_GATEWAY_SIM_NUMBER: z.preprocess(
    (val) => (val === "" || val === undefined ? undefined : Number(val)),
    z.number().int().min(1).max(2).optional()
  ),
  SMS_GATEWAY_WEBHOOK_SECRET: z.string().trim().optional(),
  SMS_TEST_RECIPIENT: z.string().trim().optional(),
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
  const rawTimeout = Number(env.SMS_GATEWAY_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(rawTimeout) && rawTimeout >= 1000 && rawTimeout <= 60000
      ? Math.floor(rawTimeout)
      : DEFAULT_TIMEOUT_MS;

  const rawSim = env.SMS_GATEWAY_SIM_NUMBER ? Number(env.SMS_GATEWAY_SIM_NUMBER) : undefined;
  const simNumber = rawSim === 1 || rawSim === 2 ? rawSim : undefined;

  const modeRaw = (env.SMS_GATEWAY_MODE || "local").trim().toLowerCase();
  const mode: SmsGatewayMode =
    modeRaw === "cloud" || modeRaw === "private" ? modeRaw : "local";

  const provider: SmsProviderType = "android";

  if (!enabled) {
    return {
      enabled: false,
      provider,
      mode,
      baseUrl: env.SMS_GATEWAY_BASE_URL ? normalizeBaseUrl(env.SMS_GATEWAY_BASE_URL.trim()) : "",
      username: env.SMS_GATEWAY_USERNAME?.trim() || "",
      password: env.SMS_GATEWAY_PASSWORD || "",
      timeoutMs,
      deviceId: env.SMS_GATEWAY_DEVICE_ID?.trim() || undefined,
      simNumber,
      webhookSecret: env.SMS_GATEWAY_WEBHOOK_SECRET?.trim() || undefined,
      testRecipient: env.SMS_TEST_RECIPIENT?.trim() || undefined,
    };
  }

  const parsed = enabledSmsEnvSchema.safeParse({
    SMS_PROVIDER: env.SMS_PROVIDER?.trim() || "android",
    SMS_GATEWAY_MODE: env.SMS_GATEWAY_MODE?.trim() || "local",
    SMS_GATEWAY_BASE_URL: env.SMS_GATEWAY_BASE_URL,
    SMS_GATEWAY_USERNAME: env.SMS_GATEWAY_USERNAME,
    SMS_GATEWAY_PASSWORD: env.SMS_GATEWAY_PASSWORD,
    SMS_GATEWAY_TIMEOUT_MS: env.SMS_GATEWAY_TIMEOUT_MS || DEFAULT_TIMEOUT_MS,
    SMS_GATEWAY_DEVICE_ID: env.SMS_GATEWAY_DEVICE_ID,
    SMS_GATEWAY_SIM_NUMBER: env.SMS_GATEWAY_SIM_NUMBER,
    SMS_GATEWAY_WEBHOOK_SECRET: env.SMS_GATEWAY_WEBHOOK_SECRET,
    SMS_TEST_RECIPIENT: env.SMS_TEST_RECIPIENT,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid SMS configuration: ${details}`);
  }

  const normalizedUrl = normalizeBaseUrl(parsed.data.SMS_GATEWAY_BASE_URL);

  // Enforce HTTPS for remote modes in production
  if (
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
    username: parsed.data.SMS_GATEWAY_USERNAME,
    password: parsed.data.SMS_GATEWAY_PASSWORD,
    timeoutMs: parsed.data.SMS_GATEWAY_TIMEOUT_MS,
    deviceId: parsed.data.SMS_GATEWAY_DEVICE_ID || undefined,
    simNumber: parsed.data.SMS_GATEWAY_SIM_NUMBER,
    webhookSecret: parsed.data.SMS_GATEWAY_WEBHOOK_SECRET || undefined,
    testRecipient: parsed.data.SMS_TEST_RECIPIENT || undefined,
  };
}

