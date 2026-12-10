import { NotificationStatus } from "@prisma/client";

/**
 * Lifecycle state mapping notes:
 * - Conceptual `CREATED` -> Prisma `NotificationStatus.PENDING`
 * - Conceptual `UNKNOWN` -> Prisma `NotificationStatus.UNKNOWN_OUTCOME`
 * - Conceptual `DEAD_LETTERED` -> Prisma `NotificationStatus.DEAD_LETTER`
 */
export const ALLOWED_NOTIFICATION_TRANSITIONS: Record<
  NotificationStatus,
  readonly NotificationStatus[]
> = {
  [NotificationStatus.PENDING]: [
    NotificationStatus.QUEUED,
    NotificationStatus.CANCELLED,
    NotificationStatus.EXPIRED,
  ],
  [NotificationStatus.QUEUED]: [
    NotificationStatus.PROCESSING,
    NotificationStatus.RETRY_SCHEDULED,
    NotificationStatus.DEFERRED_QUOTA,
    NotificationStatus.CANCELLED,
    NotificationStatus.EXPIRED,
    NotificationStatus.DEAD_LETTER,
  ],
  [NotificationStatus.PROCESSING]: [
    NotificationStatus.ACCEPTED,
    NotificationStatus.RETRY_SCHEDULED,
    NotificationStatus.DEFERRED_QUOTA,
    NotificationStatus.UNKNOWN_OUTCOME,
    NotificationStatus.FAILED,
    NotificationStatus.DEAD_LETTER,
  ],
  [NotificationStatus.RETRY_SCHEDULED]: [
    NotificationStatus.PROCESSING,
    NotificationStatus.RETRY_SCHEDULED,
    NotificationStatus.DEFERRED_QUOTA,
    NotificationStatus.CANCELLED,
    NotificationStatus.EXPIRED,
    NotificationStatus.DEAD_LETTER,
  ],
  [NotificationStatus.DEFERRED_QUOTA]: [
    NotificationStatus.PROCESSING,
    NotificationStatus.DEFERRED_QUOTA,
    NotificationStatus.RETRY_SCHEDULED,
    NotificationStatus.CANCELLED,
    NotificationStatus.EXPIRED,
    NotificationStatus.DEAD_LETTER,
  ],
  // UNKNOWN_OUTCOME may ONLY exit via reconciliation (never blind dispatch).
  [NotificationStatus.UNKNOWN_OUTCOME]: [
    NotificationStatus.ACCEPTED,
    NotificationStatus.SENT,
    NotificationStatus.DELIVERED,
    NotificationStatus.FAILED,
    NotificationStatus.RETRY_SCHEDULED,
    NotificationStatus.DEAD_LETTER,
    NotificationStatus.EXPIRED,
  ],
  [NotificationStatus.ACCEPTED]: [
    NotificationStatus.SENT,
    NotificationStatus.DELIVERED,
    NotificationStatus.FAILED,
  ],
  [NotificationStatus.SENT]: [
    NotificationStatus.DELIVERED,
    NotificationStatus.FAILED,
  ],
  [NotificationStatus.DELIVERED]: [],
  [NotificationStatus.FAILED]: [],
  [NotificationStatus.DEAD_LETTER]: [],
  [NotificationStatus.CANCELLED]: [],
  [NotificationStatus.EXPIRED]: [],
};

export const TERMINAL_NOTIFICATION_STATUSES = new Set<NotificationStatus>([
  NotificationStatus.DELIVERED,
  NotificationStatus.FAILED,
  NotificationStatus.DEAD_LETTER,
  NotificationStatus.CANCELLED,
  NotificationStatus.EXPIRED,
]);

export function canTransitionNotificationStatus(
  from: NotificationStatus,
  to: NotificationStatus
): boolean {
  const allowed = ALLOWED_NOTIFICATION_TRANSITIONS[from];
  return allowed.includes(to);
}

export function assertValidNotificationTransition(
  from: NotificationStatus,
  to: NotificationStatus
): void {
  if (!canTransitionNotificationStatus(from, to)) {
    throw new Error(
      `Invalid notification lifecycle transition: ${from} -> ${to}`
    );
  }
}

