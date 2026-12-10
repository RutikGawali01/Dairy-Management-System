export type SmsProviderType = "android" | "mock";

export type SmsGatewayMode = "local" | "cloud" | "private";

export type SmsNormalizedStatus =
  | "ACCEPTED"
  | "QUEUED"
  | "SENT"
  | "DELIVERED"
  | "FAILED"
  | "CANCELLED"
  | "SKIPPED_DISABLED"
  | "UNKNOWN";

export type SmsErrorCategory =
  | "INVALID_PHONE_NUMBER"
  | "INVALID_MESSAGE"
  | "AUTHENTICATION_FAILED"
  | "SIM_UNAVAILABLE"
  | "GATEWAY_UNAVAILABLE"
  | "DEVICE_OFFLINE"
  | "REQUEST_TIMEOUT"
  | "RATE_LIMITED"
  | "PROVIDER_ERROR"
  | "DELIVERY_FAILED"
  | "UNKNOWN_OUTCOME";

export type SmsRetryClassification =
  | "RETRYABLE"
  | "PERMANENT"
  | "RECONCILE_REQUIRED";

export type SmsEncoding = "GSM-7" | "UCS-2";

export interface SmsConfig {
  enabled: boolean;
  provider: SmsProviderType;
  mode: SmsGatewayMode;
  baseUrl: string;
  username: string;
  password: string;
  timeoutMs: number;
  deviceId?: string;
  simNumber?: number;
  webhookSecret?: string;
  testRecipient?: string;
  maxAttempts?: number;
  dailySegmentLimit?: number;
}

export interface SendSmsInput {
  to: string;
  message: string;
  correlationId?: string;
  simNumber?: number;
  ttlSeconds?: number;
  withDeliveryReport?: boolean;
  deviceId?: string;
}

export interface NormalizedSendSmsInput {
  to: string;
  message: string;
  correlationId?: string;
  simNumber?: number;
  ttlSeconds?: number;
  withDeliveryReport: boolean;
  deviceId?: string;
  encoding: SmsEncoding;
  segments: number;
}

export interface SendSmsResult {
  success: boolean;
  skipped?: boolean;
  provider: SmsProviderType;
  providerMessageId: string | null;
  correlationId?: string;
  recipient: string;
  status: SmsNormalizedStatus;
  rawState?: string;
  encoding: SmsEncoding;
  segments: number;
  deviceId?: string;
  timestamp: string;
  reason?: string;
}

export interface SmsStatusResult {
  provider: SmsProviderType;
  providerMessageId: string;
  status: SmsNormalizedStatus;
  rawState?: string;
  recipient?: string;
  error?: string;
  updatedAt?: string;
}

export interface GatewayHealthResult {
  reachable: boolean;
  mode: SmsGatewayMode;
  status: "up" | "down" | "degraded" | "disabled";
  latencyMs: number;
  details?: Record<string, unknown>;
}

export interface SmsFailureInfo {
  category: SmsErrorCategory;
  classification: SmsRetryClassification;
  retryable: boolean;
  message: string;
  statusCode: number;
  providerCode?: string;
  providerMessageId?: string;
  retryAfterMs?: number;
}

/**
 * Standardized Phase 6A provider contract type aliases.
 */
export type SmsSendRequest = NormalizedSendSmsInput;
export type SmsSendResult = SendSmsResult;
export type SmsDeliveryStatus = SmsStatusResult;
export type GatewayHealth = GatewayHealthResult;

