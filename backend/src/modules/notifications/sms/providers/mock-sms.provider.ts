import { SmsError } from "../errors/sms.errors.js";
import type {
  GatewayHealth,
  SmsDeliveryStatus,
  SmsErrorCategory,
  SmsNormalizedStatus,
  SmsProviderType,
  SmsSendRequest,
  SmsSendResult,
} from "../types/sms.types.js";
import type { SmsProvider } from "./sms-provider.interface.js";

export type MockSmsOutcomeMode =
  | "accept"
  | "retryable_failure"
  | "permanent_failure"
  | "ambiguous_outcome"
  | "timeout_after_accept";

export interface MockSmsProviderOptions {
  mode?: MockSmsOutcomeMode;
  deviceId?: string;
  initialStatus?: SmsNormalizedStatus;
  healthStatus?: GatewayHealth["status"];
  retryableCategory?: Extract<
    SmsErrorCategory,
    "GATEWAY_UNAVAILABLE" | "DEVICE_OFFLINE" | "RATE_LIMITED" | "PROVIDER_ERROR"
  >;
  permanentCategory?: Extract<
    SmsErrorCategory,
    "INVALID_PHONE_NUMBER" | "INVALID_MESSAGE" | "AUTHENTICATION_FAILED" | "DELIVERY_FAILED"
  >;
  ambiguousCategory?: Extract<SmsErrorCategory, "REQUEST_TIMEOUT" | "UNKNOWN_OUTCOME">;
}

/**
 * In-memory deterministic SMS provider for local development and automated tests.
 * Never performs external HTTP calls or sends real SMS messages.
 */
export class MockSmsProvider implements SmsProvider {
  readonly name: SmsProviderType = "mock";

  private outcomeMode: MockSmsOutcomeMode;
  private readonly deviceId: string;
  private initialStatus: SmsNormalizedStatus;
  private healthStatus: GatewayHealth["status"];
  private retryableCategory: NonNullable<MockSmsProviderOptions["retryableCategory"]>;
  private permanentCategory: NonNullable<MockSmsProviderOptions["permanentCategory"]>;
  private ambiguousCategory: NonNullable<MockSmsProviderOptions["ambiguousCategory"]>;

  private sequence = 0;
  private readonly sentRequests: SmsSendRequest[] = [];
  private readonly messageStore = new Map<string, SmsDeliveryStatus>();

  constructor(options: MockSmsProviderOptions = {}) {
    this.outcomeMode = options.mode ?? "accept";
    this.deviceId = options.deviceId ?? "mock-device-01";
    this.initialStatus = options.initialStatus ?? "ACCEPTED";
    this.healthStatus = options.healthStatus ?? "up";
    this.retryableCategory = options.retryableCategory ?? "GATEWAY_UNAVAILABLE";
    this.permanentCategory = options.permanentCategory ?? "INVALID_PHONE_NUMBER";
    this.ambiguousCategory = options.ambiguousCategory ?? "REQUEST_TIMEOUT";
  }

  setOutcomeMode(mode: MockSmsOutcomeMode): void {
    this.outcomeMode = mode;
  }

  setHealthStatus(status: GatewayHealth["status"]): void {
    this.healthStatus = status;
  }

  setMessageStatus(providerMessageId: string, status: SmsNormalizedStatus, error?: string): void {
    const existing = this.messageStore.get(providerMessageId);
    this.messageStore.set(providerMessageId, {
      provider: this.name,
      providerMessageId,
      status,
      rawState: status.toLowerCase(),
      recipient: existing?.recipient,
      error,
      updatedAt: new Date().toISOString(),
    });
  }

  getRecordedRequests(): readonly SmsSendRequest[] {
    return [...this.sentRequests];
  }

  async send(request: SmsSendRequest): Promise<SmsSendResult> {
    this.sentRequests.push({ ...request });

    if (this.outcomeMode === "retryable_failure") {
      throw new SmsError(503, `Mock retryable SMS failure (${this.retryableCategory})`, {
        category: this.retryableCategory,
        providerCode: `MOCK_${this.retryableCategory}`,
      });
    }

    if (this.outcomeMode === "permanent_failure") {
      throw new SmsError(400, `Mock permanent SMS failure (${this.permanentCategory})`, {
        category: this.permanentCategory,
        providerCode: `MOCK_${this.permanentCategory}`,
      });
    }

    if (this.outcomeMode === "ambiguous_outcome") {
      throw new SmsError(504, `Mock ambiguous SMS outcome (${this.ambiguousCategory})`, {
        category: this.ambiguousCategory,
        providerCode: `MOCK_${this.ambiguousCategory}`,
      });
    }

    if (this.outcomeMode === "timeout_after_accept") {
      // Simulates gateway accepting the SMS while the HTTP response times out
      const providerMessageId = request.correlationId || `mock-msg-${++this.sequence}`;
      const timestamp = new Date().toISOString();
      this.messageStore.set(providerMessageId, {
        provider: this.name,
        providerMessageId,
        status: this.initialStatus,
        rawState: this.initialStatus.toLowerCase(),
        recipient: request.to,
        updatedAt: timestamp,
      });
      throw new SmsError(504, "Mock HTTP response timeout after gateway accepted", {
        category: "REQUEST_TIMEOUT",
        providerCode: "MOCK_TIMEOUT_AFTER_ACCEPT",
      });
    }

    this.sequence += 1;
    const providerMessageId = request.correlationId || `mock-msg-${this.sequence}`;
    const timestamp = new Date().toISOString();

    this.messageStore.set(providerMessageId, {
      provider: this.name,
      providerMessageId,
      status: this.initialStatus,
      rawState: this.initialStatus.toLowerCase(),
      recipient: request.to,
      updatedAt: timestamp,
    });

    return {
      success: true,
      provider: this.name,
      providerMessageId,
      correlationId: request.correlationId,
      recipient: request.to,
      status: this.initialStatus,
      rawState: this.initialStatus.toLowerCase(),
      encoding: request.encoding,
      segments: request.segments,
      deviceId: request.deviceId ?? this.deviceId,
      timestamp,
    };
  }

  async getStatus(providerMessageId: string): Promise<SmsDeliveryStatus> {
    const stored = this.messageStore.get(providerMessageId);
    if (!stored) {
      throw new SmsError(404, `Mock SMS message ${providerMessageId} not found`, {
        category: "PROVIDER_ERROR",
        providerMessageId,
      });
    }

    return { ...stored };
  }

  async healthCheck(): Promise<GatewayHealth> {
    return {
      reachable: this.healthStatus === "up" || this.healthStatus === "degraded",
      mode: "local",
      status: this.healthStatus,
      latencyMs: 1,
      details: {
        provider: this.name,
        deviceId: this.deviceId,
        outcomeMode: this.outcomeMode,
      },
    };
  }
}

