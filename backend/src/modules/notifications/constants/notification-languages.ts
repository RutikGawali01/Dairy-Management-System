export const NOTIFICATION_LANGUAGES = {
  EN: "en",
  MR: "mr",
  HI: "hi",
} as const;

export const SUPPORTED_NOTIFICATION_LANGUAGES = [
  NOTIFICATION_LANGUAGES.EN,
  NOTIFICATION_LANGUAGES.MR,
  NOTIFICATION_LANGUAGES.HI,
] as const;

export type NotificationLanguage =
  (typeof NOTIFICATION_LANGUAGES)[keyof typeof NOTIFICATION_LANGUAGES];

export const DEFAULT_NOTIFICATION_LANGUAGE: NotificationLanguage =
  NOTIFICATION_LANGUAGES.EN;

