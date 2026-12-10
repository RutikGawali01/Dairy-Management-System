import ApiError from "../../../../utils/ApiError.js";
import type {
  SmsErrorCategory,
  SmsFailureInfo,
  SmsRetryClassification,
} from "../types/sms.types.js";

export function classifySmsError(
  category: SmsErrorCategory,
  httpStatus?: number
): { classification: SmsRetryClassification; retryable: boolean } {
  switch (category) {
    case "INVALID_PHONE_NUMBER":
    case "INVALID_MESSAGE":
    case "AUTHENTICATION_FAILED":
    case "DELIVERY_FAILED":
      return { classification: "PERMANENT", retryable: false };

    case "REQUEST_TIMEOUT":
    case "UNKNOWN_OUTCOME":
      // Do NOT auto-resend after timeout or ambiguous 2xx: gateway may have accepted the request.
      return { classification: "RECONCILE_REQUIRED", retryable: false };

    case "GATEWAY_UNAVAILABLE":
    case "DEVICE_OFFLINE":
    case "RATE_LIMITED":
    case "SIM_UNAVAILABLE":
      return { classification: "RETRYABLE", retryable: true };

    case "PROVIDER_ERROR":
      if (httpStatus !== undefined && httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429) {
        return { classification: "PERMANENT", retryable: false };
      }
      return { classification: "RETRYABLE", retryable: true };
  }
}

export class SmsError extends ApiError {
  readonly category: SmsErrorCategory;
  readonly classification: SmsRetryClassification;
  readonly retryable: boolean;
  readonly providerCode?: string;
  readonly providerMessageId?: string;
  readonly retryAfterMs?: number;

  constructor(
    statusCode: number,
    message: string,
    options: {
      category: SmsErrorCategory;
      providerCode?: string;
      providerMessageId?: string;
      retryAfterMs?: number;
      errors?: unknown[];
    }
  ) {
    super(statusCode, message, {
      code: options.category,
      errors: options.errors,
      isOperational: true,
    });

    const { classification, retryable } = classifySmsError(
      options.category,
      statusCode
    );
    this.category = options.category;
    this.classification = classification;
    this.retryable = retryable;
    this.providerCode = options.providerCode;
    this.providerMessageId = options.providerMessageId;
    this.retryAfterMs = options.retryAfterMs;
  }

  toFailureInfo(): SmsFailureInfo {
    return {
      category: this.category,
      classification: this.classification,
      retryable: this.retryable,
      message: this.message,
      statusCode: this.statusCode,
      providerCode: this.providerCode,
      providerMessageId: this.providerMessageId,
      retryAfterMs: this.retryAfterMs,
    };
  }
}

