import crypto from "crypto";
import logger from "../../../../config/logger.js";
import { loadSmsConfig } from "../config/sms.config.js";
import { SmsError } from "../errors/sms.errors.js";
import { AndroidSmsProvider } from "../providers/android-sms.provider.js";
import type { SmsProvider } from "../providers/sms-provider.interface.js";
import type {
  GatewayHealthResult,
  SendSmsInput,
  SendSmsResult,
  SmsConfig,
  SmsStatusResult,
} from "../types/sms.types.js";
import {
  analyzeSmsEncoding,
  maskPhoneNumber,
  normalizePhoneNumberToE164,
  sendSmsSchema,
  smsMessageIdSchema,
} from "../validators/sms.schema.js";

/**
 * Core SMS Service.
 * Validates inputs, normalizes Indian phone numbers to E.164,
 * delegates to the configured SmsProvider, and logs safely without exposing credentials or PII.
 */
export class SmsService {
  private readonly config: SmsConfig;
  private readonly provider: SmsProvider;

  constructor(config?: SmsConfig, provider?: SmsProvider) {
    this.config = config ?? loadSmsConfig();
    this.provider = provider ?? new AndroidSmsProvider(this.config);
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  getConfigSummary(): {
    enabled: boolean;
    provider: string;
    mode: string;
    timeoutMs: number;
    hasDeviceId: boolean;
  } {
    return {
      enabled: this.config.enabled,
      provider: this.config.provider,
      mode: this.config.mode,
      timeoutMs: this.config.timeoutMs,
      hasDeviceId: Boolean(this.config.deviceId),
    };
  }

  async sendSms(input: SendSmsInput): Promise<SendSmsResult> {
    const parsed = sendSmsSchema.safeParse(input);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      const field = String(firstIssue?.path[0] || "");
      const category =
        field === "to" ? "INVALID_PHONE_NUMBER" : "INVALID_MESSAGE";
      throw new SmsError(400, firstIssue?.message || "Invalid SMS input", {
        category,
        errors: parsed.error.issues,
      });
    }

    const normalizedTo = normalizePhoneNumberToE164(parsed.data.to);
    const { encoding, length, segments } = analyzeSmsEncoding(parsed.data.message);

    if (!this.config.enabled) {
      logger.info("SMS send skipped because SMS_ENABLED is false", {
        recipient: maskPhoneNumber(normalizedTo),
        correlationId: parsed.data.correlationId,
        encoding,
        segments,
        messageLength: length,
      });

      return {
        success: false,
        skipped: true,
        provider: this.provider.name,
        providerMessageId: null,
        correlationId: parsed.data.correlationId,
        recipient: normalizedTo,
        status: "SKIPPED_DISABLED",
        encoding,
        segments,
        timestamp: new Date().toISOString(),
        reason: "SMS_DISABLED",
      };
    }

    logger.info("Dispatching SMS via gateway", {
      provider: this.provider.name,
      mode: this.config.mode,
      recipient: maskPhoneNumber(normalizedTo),
      correlationId: parsed.data.correlationId,
      encoding,
      segments,
      messageLength: length,
    });

    try {
      const result = await this.provider.sendSms({
        to: normalizedTo,
        message: parsed.data.message,
        correlationId: parsed.data.correlationId,
        simNumber: parsed.data.simNumber,
        ttlSeconds: parsed.data.ttlSeconds,
        withDeliveryReport: parsed.data.withDeliveryReport ?? true,
        deviceId: parsed.data.deviceId,
        encoding,
        segments,
      });

      logger.info("SMS accepted by gateway", {
        provider: result.provider,
        providerMessageId: result.providerMessageId,
        correlationId: result.correlationId,
        recipient: maskPhoneNumber(result.recipient),
        status: result.status,
        rawState: result.rawState,
        segments: result.segments,
      });

      return result;
    } catch (error: any) {
      logger.error("SMS gateway dispatch failed", {
        provider: this.provider.name,
        recipient: maskPhoneNumber(normalizedTo),
        correlationId: parsed.data.correlationId,
        category: error?.category || "PROVIDER_ERROR",
        classification: error?.classification || "RETRYABLE",
        retryable: Boolean(error?.retryable),
        providerMessageId: error?.providerMessageId,
        message: error?.message,
      });
      throw error;
    }
  }

  async getMessageStatus(messageId: string): Promise<SmsStatusResult> {
    const parsedId = smsMessageIdSchema.safeParse(messageId);
    if (!parsedId.success) {
      throw new SmsError(400, parsedId.error.issues[0]?.message || "Invalid message ID", {
        category: "INVALID_MESSAGE",
      });
    }

    if (!this.config.enabled) {
      throw new SmsError(503, "SMS functionality is disabled", {
        category: "GATEWAY_UNAVAILABLE",
      });
    }

    const statusResult = await this.provider.getMessageStatus(parsedId.data);
    logger.info("Retrieved SMS status from gateway", {
      provider: statusResult.provider,
      providerMessageId: statusResult.providerMessageId,
      status: statusResult.status,
      rawState: statusResult.rawState,
    });
    return statusResult;
  }

  async checkGatewayHealth(): Promise<GatewayHealthResult> {
    if (!this.config.enabled) {
      return {
        reachable: false,
        mode: this.config.mode,
        status: "disabled",
        latencyMs: 0,
      };
    }
    return this.provider.checkHealth();
  }

  /**
   * Verifies an incoming SMS Gateway webhook signature using HMAC-SHA256(rawBody + timestamp)
   * and enforces a replay-protection timestamp window.
   */
  static verifyWebhookSignature(params: {
    rawBody: string;
    timestampHeader: string | undefined;
    signatureHeader: string | undefined;
    secret: string | undefined;
    maxSkewSeconds?: number;
    nowSeconds?: number;
  }): boolean {
    const {
      rawBody,
      timestampHeader,
      signatureHeader,
      secret,
      maxSkewSeconds = 300,
      nowSeconds = Math.floor(Date.now() / 1000),
    } = params;

    if (!secret || !timestampHeader || !signatureHeader) {
      return false;
    }

    const parsedTimestamp = Number(timestampHeader);
    if (!Number.isFinite(parsedTimestamp) || Math.abs(nowSeconds - parsedTimestamp) > maxSkewSeconds) {
      return false;
    }

    const expectedHex = crypto
      .createHmac("sha256", secret)
      .update(`${rawBody}${timestampHeader}`)
      .digest("hex");

    const actualBuf = Buffer.from(signatureHeader.trim().toLowerCase(), "utf-8");
    const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "utf-8");

    if (actualBuf.length !== expectedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  }
}

export function createSmsService(): SmsService {
  return new SmsService(loadSmsConfig());
}

