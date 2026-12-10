-- AlterTable
ALTER TABLE "notification_outbox" ADD COLUMN     "claimToken" TEXT,
ADD COLUMN     "claimedAt" TIMESTAMP(3),
ADD COLUMN     "leaseExpiresAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "notification_outbox_status_leaseExpiresAt_nextRetryAt_idx" ON "notification_outbox"("status", "leaseExpiresAt", "nextRetryAt");
