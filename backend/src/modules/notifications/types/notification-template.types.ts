import type {
  NotificationEvent,
  NotificationLanguage,
  NotificationPriority,
} from "./notification-event.types.js";
import type { NotificationPayloadMap } from "./notification-payload.types.js";

export type SmsTemplateEncoding = "GSM_7" | "UCS_2";

export type NotificationTemplateFn<E extends NotificationEvent> = (
  payload: NotificationPayloadMap[E]
) => string;

export type EventTemplateSet<E extends NotificationEvent> = Record<
  NotificationLanguage,
  NotificationTemplateFn<E>
>;

export type NotificationTemplateRegistry = {
  [E in NotificationEvent]: EventTemplateSet<E>;
};

export interface RenderNotificationInput<
  E extends NotificationEvent = NotificationEvent,
> {
  event: E;
  language?: NotificationLanguage;
  payload: NotificationPayloadMap[E];
}

export interface RenderedNotificationResult<
  E extends NotificationEvent = NotificationEvent,
> {
  event: E;
  priority: NotificationPriority;
  language: NotificationLanguage;
  message: string;
  encoding: SmsTemplateEncoding;
  characterCount: number;
  segmentCount: number;
  exceedsSingleSegment: boolean;
  exceedsPreferredBudget: boolean;
}

export interface SmsSegmentAnalysis {
  encoding: SmsTemplateEncoding;
  characterCount: number;
  segmentCount: number;
  singleSegmentLimit: number;
  multipartSegmentLimit: number;
  exceedsSingleSegment: boolean;
  exceedsPreferredBudget: boolean;
}

