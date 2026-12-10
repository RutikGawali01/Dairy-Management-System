import { SmsError } from "../errors/sms.errors.js";
import type {
  GatewayHealthResult,
  NormalizedSendSmsInput,
  SendSmsResult,
  SmsConfig,
  SmsNormalizedStatus,
  SmsStatusResult,
} from "../types/sms.types.js";
import type { SmsProvider } from "./sms-provider.interface.js";

interface AndroidGatewayRecipient {
  phoneNumber?: string;
  state?: string;
  error?: string | null;
}

interface AndroidGatewayMessageResponse {
  id?: string;
  state?: string;
  recipients?: AndroidGatewayRecipient[];
  isEncrypted?: boolean;
  createdAt?: string;
  updatedAt?: string;
  message?: string;
  error?: string;
  code?: string;
}

export type FetchLike = typeof globalThis.fetch;

/**
 * Provider implementation for SMS Gateway for Android (capcom6 / sms-gate.app).
 * Supports Local Server mode (`POST /message`, `GET /message/:id`) and
 * Cloud / Private Server mode (`POST /3rdparty/v1/messages`, `GET /3rdparty/v1/messages/:id`).
 */
export class AndroidSmsProvider implements SmsProvider {
  readonly name = "android" as const;
  private readonly config: SmsConfig;
  private readonly fetchFn: FetchLike;

  constructor(config: SmsConfig, fetchFn: FetchLike = globalThis.fetch) {
    this.config = config;
    this.fetchFn = fetchFn;
  }

  private getAuthHeader(): string {
    const token = Buffer.from(
      `${this.config.username}:${this.config.password}`,
      "utf-8"
    ).toString("base64");
    return `Basic ${token}`;
  }

  private getSendEndpoint(): string {
    if (this.config.mode === "local") {
      return `${this.config.baseUrl}/message`;
    }
    return `${this.config.baseUrl}/3rdparty/v1/messages`;
  }

  private getStatusEndpoint(messageId: string): string {
    const encodedId = encodeURIComponent(messageId);
    if (this.config.mode === "local") {
      return `${this.config.baseUrl}/message/${encodedId}`;
    }
    return `${this.config.baseUrl}/3rdparty/v1/messages/${encodedId}`;
  }

  private getHealthEndpoint(): string {
    return `${this.config.baseUrl}/health`;
  }

  private normalizeState(rawState?: string): SmsNormalizedStatus {
    if (!rawState) return "UNKNOWN";
    switch (rawState.trim().toLowerCase()) {
      case "pending":
        return "QUEUED";
      case "processed":
        return "ACCEPTED";
      case "sent":
        return "SENT";
      case "delivered":
        return "DELIVERED";
      case "failed":
        return "FAILED";
      case "cancelled":
      case "cancelling":
        return "CANCELLED";
      default:
        return "UNKNOWN";
    }
  }

  private isOfflineMessage(text: string): boolean {
    const lower = text.toLowerCase();
    return (
      lower.includes("device offline") ||
      lower.includes("device_offline") ||
      lower.includes("phone offline") ||
      lower.includes("is offline") ||
      lower.includes("not connected")
    );
  }

  private async requestWithTimeout(
    url: string,
    init: RequestInit
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      return await this.fetchFn(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (error: any) {
      if (error?.name === "AbortError") {
        throw new SmsError(
          504,
          `SMS gateway request timed out after ${this.config.timeoutMs}ms`,
          { category: "REQUEST_TIMEOUT" }
        );
      }
      throw new SmsError(
        503,
        `SMS gateway unreachable: ${error?.message || "Network error"}`,
        { category: "GATEWAY_UNAVAILABLE" }
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private parseRetryAfterMs(headerValue?: string | null): number | undefined {
    if (!headerValue) return undefined;
    const trimmed = headerValue.trim();
    if (!trimmed) return undefined;

    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.round(seconds * 1000);
    }

    const parsedDate = Date.parse(trimmed);
    if (Number.isFinite(parsedDate)) {
      const diff = parsedDate - Date.now();
      return diff > 0 ? diff : undefined;
    }

    return undefined;
  }

  private isSimUnavailableMessage(text: string): boolean {
    const lower = text.toLowerCase();
    return (
      lower.includes("no sim") ||
      lower.includes("sim unavailable") ||
      lower.includes("sim card unavailable") ||
      lower.includes("sim missing") ||
      lower.includes("sim absent") ||
      lower.includes("sim not ready")
    );
  }

  private mapHttpError(
    status: number,
    bodyText: string,
    parsed?: any,
    retryAfterHeader?: string | null,
    isSubmission = false
  ): SmsError {
    const detail =
      (typeof parsed?.message === "string" && parsed.message) ||
      (typeof parsed?.error === "string" && parsed.error) ||
      bodyText.slice(0, 200) ||
      `HTTP ${status}`;

    const providerCode = typeof parsed?.code === "string" ? parsed.code : undefined;

    if (status === 401 || status === 403) {
      return new SmsError(status, "SMS gateway authentication failed", {
        category: "AUTHENTICATION_FAILED",
        providerCode,
      });
    }

    if (status === 429) {
      const retryAfterMs = this.parseRetryAfterMs(retryAfterHeader);
      return new SmsError(429, "SMS gateway rate limit exceeded", {
        category: "RATE_LIMITED",
        providerCode,
        retryAfterMs,
      });
    }

    if (this.isSimUnavailableMessage(detail)) {
      return new SmsError(503, `Android SIM card unavailable: ${detail}`, {
        category: "SIM_UNAVAILABLE",
        providerCode,
      });
    }

    if (this.isOfflineMessage(detail)) {
      return new SmsError(503, `Android SMS device offline: ${detail}`, {
        category: "DEVICE_OFFLINE",
        providerCode,
      });
    }

    if (status === 400 || status === 422) {
      const lower = detail.toLowerCase();
      const category =
        lower.includes("phone") || lower.includes("number") || lower.includes("recipient")
          ? "INVALID_PHONE_NUMBER"
          : "INVALID_MESSAGE";
      return new SmsError(status, `SMS gateway rejected request: ${detail}`, {
        category,
        providerCode,
      });
    }

    if (isSubmission && (status === 502 || status === 504)) {
      return new SmsError(
        status,
        `Ambiguous gateway response (HTTP ${status}); reconciliation required before retry`,
        {
          category: status === 504 ? "REQUEST_TIMEOUT" : "UNKNOWN_OUTCOME",
          providerCode,
        }
      );
    }

    if (status === 502 || status === 503 || status === 504) {
      return new SmsError(status, `SMS gateway unavailable (HTTP ${status})`, {
        category: "GATEWAY_UNAVAILABLE",
        providerCode,
      });
    }

    return new SmsError(status >= 400 ? status : 502, `SMS gateway error (HTTP ${status}): ${detail}`, {
      category: "PROVIDER_ERROR",
      providerCode,
    });
  }

  async send(input: NormalizedSendSmsInput): Promise<SendSmsResult> {
    const payload: Record<string, unknown> = {
      textMessage: {
        text: input.message,
      },
      phoneNumbers: [input.to],
      withDeliveryReport: input.withDeliveryReport,
    };

    if (input.correlationId) {
      payload.id = input.correlationId;
    }

    const simNumber = input.simNumber ?? this.config.simNumber;
    if (simNumber !== undefined) {
      payload.simNumber = simNumber;
    }

    if (input.ttlSeconds !== undefined) {
      payload.ttl = input.ttlSeconds;
    }

    const deviceId = input.deviceId ?? this.config.deviceId;
    if (deviceId && this.config.mode !== "local") {
      payload.deviceId = deviceId;
    }

    const response = await this.requestWithTimeout(this.getSendEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: this.getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });

    const rawText = await response.text();
    let parsed: AndroidGatewayMessageResponse | undefined;
    try {
      parsed = rawText ? (JSON.parse(rawText) as AndroidGatewayMessageResponse) : undefined;
    } catch {
      parsed = undefined;
    }

    if (!response.ok) {
      const retryAfter = response.headers?.get?.("retry-after");
      throw this.mapHttpError(response.status, rawText, parsed, retryAfter, true);
    }

    if (!parsed || typeof parsed.id !== "string" || !parsed.id.trim()) {
      throw new SmsError(
        502,
        "SMS gateway returned 2xx without a valid message identifier; reconciliation required",
        { category: "UNKNOWN_OUTCOME" }
      );
    }

    const recipientEntry = Array.isArray(parsed.recipients)
      ? parsed.recipients[0]
      : undefined;
    const rawState = recipientEntry?.state || parsed.state;
    const normalizedStatus = this.normalizeState(rawState);

    if (normalizedStatus === "FAILED") {
      const errMsg = recipientEntry?.error || parsed.error || "Message failed at gateway";
      if (this.isOfflineMessage(errMsg)) {
        throw new SmsError(503, `Android SMS device offline: ${errMsg}`, {
          category: "DEVICE_OFFLINE",
          providerMessageId: parsed.id,
        });
      }
      throw new SmsError(502, errMsg, {
        category: "DELIVERY_FAILED",
        providerMessageId: parsed.id,
      });
    }

    return {
      success: true,
      provider: this.name,
      providerMessageId: parsed.id,
      correlationId: input.correlationId,
      recipient: recipientEntry?.phoneNumber || input.to,
      status: normalizedStatus === "UNKNOWN" ? "ACCEPTED" : normalizedStatus,
      rawState,
      encoding: input.encoding,
      segments: input.segments,
      deviceId,
      timestamp: parsed.createdAt || new Date().toISOString(),
    };
  }

  async getStatus(messageId: string): Promise<SmsStatusResult> {
    const response = await this.requestWithTimeout(
      this.getStatusEndpoint(messageId),
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: this.getAuthHeader(),
        },
      }
    );

    const rawText = await response.text();
    let parsed: AndroidGatewayMessageResponse | undefined;
    try {
      parsed = rawText ? (JSON.parse(rawText) as AndroidGatewayMessageResponse) : undefined;
    } catch {
      parsed = undefined;
    }

    if (!response.ok) {
      const retryAfter = response.headers?.get?.("retry-after");
      throw this.mapHttpError(response.status, rawText, parsed, retryAfter, true);
    }

    if (!parsed || typeof parsed !== "object") {
      throw new SmsError(502, "Invalid status response from SMS gateway", {
        category: "PROVIDER_ERROR",
        providerMessageId: messageId,
      });
    }

    const recipientEntry = Array.isArray(parsed.recipients)
      ? parsed.recipients[0]
      : undefined;
    const rawState = recipientEntry?.state || parsed.state;

    return {
      provider: this.name,
      providerMessageId: parsed.id || messageId,
      status: this.normalizeState(rawState),
      rawState,
      recipient: recipientEntry?.phoneNumber,
      error: recipientEntry?.error || parsed.error || undefined,
      updatedAt: parsed.updatedAt || parsed.createdAt,
    };
  }

  async healthCheck(): Promise<GatewayHealthResult> {
    const startMs = Date.now();
    try {
      const response = await this.requestWithTimeout(this.getHealthEndpoint(), {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: this.getAuthHeader(),
        },
      });
      const latencyMs = Date.now() - startMs;

      if (!response.ok) {
        return {
          reachable: false,
          mode: this.config.mode,
          status: "degraded",
          latencyMs,
          details: { httpStatus: response.status },
        };
      }

      let details: Record<string, unknown> | undefined;
      try {
        details = (await response.json()) as Record<string, unknown>;
      } catch {
        details = undefined;
      }

      return {
        reachable: true,
        mode: this.config.mode,
        status: "up",
        latencyMs,
        details,
      };
    } catch (error: any) {
      return {
        reachable: false,
        mode: this.config.mode,
        status: "down",
        latencyMs: Date.now() - startMs,
        details: {
          category: error?.category || "GATEWAY_UNAVAILABLE",
          message: error?.message || "Gateway unreachable",
        },
      };
    }
  }
}

