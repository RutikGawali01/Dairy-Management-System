-- Phase 8B: Add DEFERRED_QUOTA status to NotificationStatus enum
ALTER TYPE "NotificationStatus" ADD VALUE IF NOT EXISTS 'DEFERRED_QUOTA';

