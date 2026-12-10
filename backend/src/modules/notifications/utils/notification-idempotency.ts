import ApiError from "../../../utils/ApiError.js";
import { formatIstDate } from "../../rateChart/utils/dateUtils.js";
import { SUPPORTED_NOTIFICATION_EVENTS } from "../constants/notification-events.js";
import type { NotificationEvent } from "../types/notification-event.types.js";

const VALID_EVENTS = new Set<string>(SUPPORTED_NOTIFICATION_EVENTS);

function assertIdempotencySegment(value: string, fieldName: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new ApiError(400, `${fieldName} is required for notification idempotency key`, {
      code: "INVALID_IDEMPOTENCY_COMPONENT",
    });
  }
  if (trimmed.includes(":")) {
    throw new ApiError(
      400,
      `${fieldName} must not contain ':' delimiter in notification idempotency key`,
      { code: "INVALID_IDEMPOTENCY_COMPONENT" }
    );
  }
  return trimmed;
}

/**
 * Builds the deterministic Phase 3 notification idempotency key:
 *   sms:{adminId}:{eventType}:{referenceId}:{customerId}
 *
 * Uses no random values or implicit current timestamps.
 */
export function buildNotificationIdempotencyKey(params: {
  adminId: string;
  eventType: NotificationEvent;
  referenceId: string;
  customerId: string;
}): string {
  if (!VALID_EVENTS.has(params.eventType)) {
    throw new ApiError(400, `Unsupported notification event: ${String(params.eventType)}`, {
      code: "UNSUPPORTED_NOTIFICATION_EVENT",
    });
  }

  const adminId = assertIdempotencySegment(params.adminId, "adminId");
  const referenceId = assertIdempotencySegment(params.referenceId, "referenceId");
  const customerId = assertIdempotencySegment(params.customerId, "customerId");

  return `sms:${adminId}:${params.eventType}:${referenceId}:${customerId}`;
}

/**
 * Returns the deterministic IST business-date reference identifier (YYYY-MM-DD)
 * for DAILY_MILK_SUMMARY notifications.
 */
export function buildDailySummaryReferenceId(businessDate: Date | string): string {
  return formatIstDate(businessDate);
}

