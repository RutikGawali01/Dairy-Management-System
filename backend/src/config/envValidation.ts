import logger from "./logger.js";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { loadOutboxConfig } from "../modules/notifications/config/outbox.config.js";
import { loadSmsQueueConfig } from "../modules/notifications/queues/notification-queues.config.js";

const INSECURE_PLACEHOLDERS = new Set([
  "change-me-in-production",
  "change_this_to_a_long_random_hmac_secret_2026",
  "super_secret_dairy_jwt_access_key_2026",
  "super_secret_dairy_jwt_refresh_key_2026",
]);

export function validateRequiredEnv(): void {
  const smsConfig = loadSmsConfig();
  const outboxConfig = loadOutboxConfig();
  loadSmsQueueConfig();

  logger.info("Environment validation started", {
    nodeEnv: process.env.NODE_ENV || "development",
    portConfigured: Boolean(process.env.PORT),
    redisConfigured: Boolean(process.env.REDIS_URL?.trim()),
    dedicatedQueueRedisConfigured: Boolean(process.env.QUEUE_REDIS_URL?.trim()),
    aiServiceConfigured: Boolean(process.env.AI_SERVICE_URL?.trim()),
    smsEnabled: smsConfig.enabled,
    smsProvider: smsConfig.provider,
    smsMode: smsConfig.mode,
    notificationOutboxEnabled: outboxConfig.enabled,
  });

  const required = ["DATABASE_URL", "JWT_SECRET", "JWT_REFRESH_SECRET"];
  const missing = required.filter((k) => !process.env[k] || process.env[k]!.trim() === "");

  if (missing.length > 0) {
    logger.error("Missing required environment variables", { missing });
    if (process.env.NODE_ENV === "production") {
      throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
    }
  }

  if (process.env.NODE_ENV === "production") {
    for (const secretKey of ["JWT_SECRET", "JWT_REFRESH_SECRET", "AI_INTERNAL_TOKEN_SECRET", "AI_SERVICE_API_KEY"]) {
      const val = process.env[secretKey]?.trim();
      if (!val || INSECURE_PLACEHOLDERS.has(val)) {
        throw new Error(`Security configuration error: ${secretKey} must be set to a non-default secret in production`);
      }
    }
  }

  logger.info("Environment validation completed");
}

