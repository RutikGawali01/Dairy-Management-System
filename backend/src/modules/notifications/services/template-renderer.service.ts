import ApiError from "../../../utils/ApiError.js";
import { DEFAULT_NOTIFICATION_LANGUAGE } from "../constants/notification-languages.js";
import {
  resolveNotificationPriority,
  resolveNotificationTemplate,
} from "../templates/template.registry.js";
import type {
  NotificationEvent,
  NotificationLanguage,
} from "../types/notification-event.types.js";
import type {
  RenderedNotificationResult,
  RenderNotificationInput,
} from "../types/notification-template.types.js";
import { calculateSmsSegments } from "../utils/sms-segment-calculator.js";
import {
  NOTIFICATION_PAYLOAD_SCHEMAS,
  notificationEventSchema,
  notificationLanguageSchema,
} from "../validators/notification-payload.schema.js";

/**
 * Deterministic, side-effect-free notification template rendering service.
 * Validates event, language, and event-specific payload, resolves priority and template,
 * renders the SMS text, and calculates SMS encoding and segment counts.
 */
export function renderNotification<E extends NotificationEvent>(
  input: RenderNotificationInput<E>
): RenderedNotificationResult<E> {
  const eventParsed = notificationEventSchema.safeParse(input?.event);
  if (!eventParsed.success) {
    throw new ApiError(
      400,
      `Unsupported notification event: ${String((input as any)?.event)}`,
      {
        code: "UNSUPPORTED_NOTIFICATION_EVENT",
        errors: eventParsed.error.issues,
      }
    );
  }
  const event = eventParsed.data as E;

  const rawLanguage =
    input.language === undefined ? DEFAULT_NOTIFICATION_LANGUAGE : input.language;
  const languageParsed = notificationLanguageSchema.safeParse(rawLanguage);
  if (!languageParsed.success) {
    throw new ApiError(
      400,
      `Unsupported notification language: ${String(rawLanguage)}`,
      {
        code: "UNSUPPORTED_NOTIFICATION_LANGUAGE",
        errors: languageParsed.error.issues,
      }
    );
  }
  const language: NotificationLanguage = languageParsed.data;

  const payloadSchema = NOTIFICATION_PAYLOAD_SCHEMAS[event];
  const payloadParsed = payloadSchema.safeParse(input.payload);
  if (!payloadParsed.success) {
    throw new ApiError(
      400,
      `Invalid notification payload for ${event}: ${
        payloadParsed.error.issues[0]?.message || "Validation failed"
      }`,
      {
        code: "INVALID_NOTIFICATION_PAYLOAD",
        errors: payloadParsed.error.issues,
      }
    );
  }

  const priority = resolveNotificationPriority(event);
  const templateFn = resolveNotificationTemplate(event, language);
  const message = templateFn(payloadParsed.data);

  if (!message || message.trim().length === 0) {
    throw new ApiError(
      500,
      `Rendered notification message is empty for ${event} (${language})`,
      { code: "EMPTY_RENDERED_NOTIFICATION" }
    );
  }

  const segments = calculateSmsSegments(message);

  return {
    event,
    priority,
    language,
    message,
    encoding: segments.encoding,
    characterCount: segments.characterCount,
    segmentCount: segments.segmentCount,
    exceedsSingleSegment: segments.exceedsSingleSegment,
    exceedsPreferredBudget: segments.exceedsPreferredBudget,
  };
}

