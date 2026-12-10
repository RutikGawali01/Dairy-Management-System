-- CreateEnum
CREATE TYPE "NotificationEventType" AS ENUM ('MILK_COLLECTION_CREATED', 'MILK_COLLECTION_CORRECTED', 'MILK_COLLECTION_REVERSED', 'FEED_SALE_CREATED', 'ADVANCE_ISSUED', 'ADVANCE_REPAID', 'BILL_SETTLED', 'PAYMENT_RECORDED', 'PAYMENT_REVERSED', 'DAILY_MILK_SUMMARY');

-- CreateEnum
CREATE TYPE "NotificationPriority" AS ENUM ('NORMAL', 'HIGH');

-- CreateEnum
CREATE TYPE "NotificationLanguage" AS ENUM ('en', 'mr', 'hi');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'QUEUED', 'PROCESSING', 'ACCEPTED', 'SENT', 'DELIVERED', 'RETRY_SCHEDULED', 'FAILED', 'DEAD_LETTER', 'UNKNOWN_OUTCOME', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "NotificationAttemptStatus" AS ENUM ('STARTED', 'ACCEPTED', 'FAILED', 'UNKNOWN_OUTCOME');

-- CreateEnum
CREATE TYPE "NotificationOutboxStatus" AS ENUM ('PENDING', 'PUBLISHED', 'FAILED');

-- CreateTable
CREATE TABLE "sms_gateway_devices" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gatewayScope" TEXT NOT NULL,
    "externalDeviceId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sms_gateway_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "eventType" "NotificationEventType" NOT NULL,
    "referenceId" TEXT NOT NULL,
    "recipientPhone" TEXT NOT NULL,
    "messageBody" TEXT NOT NULL,
    "templateVersion" TEXT NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
    "priority" "NotificationPriority" NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "gatewayDeviceId" TEXT,
    "gatewayMessageId" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "lastErrorCode" TEXT,
    "lastErrorMessage" TEXT,
    "nextRetryAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_attempts" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "gatewayDeviceId" TEXT,
    "status" "NotificationAttemptStatus" NOT NULL,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "durationMs" INTEGER,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "notification_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_outbox" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "status" "NotificationOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "publishAttemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastErrorCode" TEXT,
    "lastErrorMessage" TEXT,
    "nextRetryAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_settings" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "smsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultLanguage" "NotificationLanguage" NOT NULL DEFAULT 'en',
    "milkCollectionEnabled" BOOLEAN NOT NULL DEFAULT false,
    "milkCorrectionEnabled" BOOLEAN NOT NULL DEFAULT false,
    "milkReversalEnabled" BOOLEAN NOT NULL DEFAULT false,
    "feedSaleEnabled" BOOLEAN NOT NULL DEFAULT false,
    "advanceIssuedEnabled" BOOLEAN NOT NULL DEFAULT false,
    "advanceRepaidEnabled" BOOLEAN NOT NULL DEFAULT false,
    "billSettledEnabled" BOOLEAN NOT NULL DEFAULT false,
    "paymentRecordedEnabled" BOOLEAN NOT NULL DEFAULT false,
    "paymentReversedEnabled" BOOLEAN NOT NULL DEFAULT false,
    "dailyMilkSummaryEnabled" BOOLEAN NOT NULL DEFAULT false,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_notification_preferences" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "smsConsent" BOOLEAN NOT NULL DEFAULT false,
    "preferredLanguage" "NotificationLanguage",
    "consentUpdatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customer_notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sms_usage" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "gatewayDeviceId" TEXT NOT NULL,
    "usageDate" DATE NOT NULL,
    "segmentCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sms_usage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sms_gateway_devices_adminId_isActive_idx" ON "sms_gateway_devices"("adminId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "sms_gateway_devices_adminId_id_key" ON "sms_gateway_devices"("adminId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sms_gateway_devices_adminId_gatewayScope_externalDeviceId_key" ON "sms_gateway_devices"("adminId", "gatewayScope", "externalDeviceId");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_idempotencyKey_key" ON "notifications"("idempotencyKey");

-- CreateIndex
CREATE INDEX "notifications_adminId_status_createdAt_idx" ON "notifications"("adminId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "notifications_status_nextRetryAt_idx" ON "notifications"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "notifications_customerId_createdAt_idx" ON "notifications"("customerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_adminId_id_key" ON "notifications"("adminId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_gatewayDeviceId_gatewayMessageId_key" ON "notifications"("gatewayDeviceId", "gatewayMessageId");

-- CreateIndex
CREATE INDEX "notification_attempts_notificationId_startedAt_idx" ON "notification_attempts"("notificationId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "notification_attempts_notificationId_attemptNumber_key" ON "notification_attempts"("notificationId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "notification_outbox_notificationId_key" ON "notification_outbox"("notificationId");

-- CreateIndex
CREATE INDEX "notification_outbox_status_nextRetryAt_idx" ON "notification_outbox"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "notification_outbox_adminId_status_createdAt_idx" ON "notification_outbox"("adminId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "notification_outbox_adminId_notificationId_key" ON "notification_outbox"("adminId", "notificationId");

-- CreateIndex
CREATE UNIQUE INDEX "notification_settings_adminId_key" ON "notification_settings"("adminId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_notification_preferences_adminId_customerId_key" ON "customer_notification_preferences"("adminId", "customerId");

-- CreateIndex
CREATE INDEX "sms_usage_adminId_usageDate_idx" ON "sms_usage"("adminId", "usageDate");

-- CreateIndex
CREATE UNIQUE INDEX "sms_usage_adminId_gatewayDeviceId_usageDate_key" ON "sms_usage"("adminId", "gatewayDeviceId", "usageDate");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_adminId_id_key" ON "Customer"("adminId", "id");

-- AddForeignKey
ALTER TABLE "sms_gateway_devices" ADD CONSTRAINT "sms_gateway_devices_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_adminId_customerId_fkey" FOREIGN KEY ("adminId", "customerId") REFERENCES "Customer"("adminId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_adminId_gatewayDeviceId_fkey" FOREIGN KEY ("adminId", "gatewayDeviceId") REFERENCES "sms_gateway_devices"("adminId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_attempts" ADD CONSTRAINT "notification_attempts_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_attempts" ADD CONSTRAINT "notification_attempts_adminId_notificationId_fkey" FOREIGN KEY ("adminId", "notificationId") REFERENCES "notifications"("adminId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_attempts" ADD CONSTRAINT "notification_attempts_adminId_gatewayDeviceId_fkey" FOREIGN KEY ("adminId", "gatewayDeviceId") REFERENCES "sms_gateway_devices"("adminId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_adminId_notificationId_fkey" FOREIGN KEY ("adminId", "notificationId") REFERENCES "notifications"("adminId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_notification_preferences" ADD CONSTRAINT "customer_notification_preferences_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_notification_preferences" ADD CONSTRAINT "customer_notification_preferences_adminId_customerId_fkey" FOREIGN KEY ("adminId", "customerId") REFERENCES "Customer"("adminId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_usage" ADD CONSTRAINT "sms_usage_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sms_usage" ADD CONSTRAINT "sms_usage_adminId_gatewayDeviceId_fkey" FOREIGN KEY ("adminId", "gatewayDeviceId") REFERENCES "sms_gateway_devices"("adminId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Phase 3 PostgreSQL CHECK constraints (not natively expressible in Prisma schema)
ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_attemptCount_check" CHECK ("attemptCount" >= 0),
  ADD CONSTRAINT "notifications_maxAttempts_check" CHECK ("maxAttempts" > 0),
  ADD CONSTRAINT "notifications_gatewayMessageId_scope_check" CHECK ("gatewayMessageId" IS NULL OR "gatewayDeviceId" IS NOT NULL);

ALTER TABLE "notification_attempts"
  ADD CONSTRAINT "notification_attempts_attemptNumber_check" CHECK ("attemptNumber" > 0),
  ADD CONSTRAINT "notification_attempts_durationMs_check" CHECK ("durationMs" IS NULL OR "durationMs" >= 0);

ALTER TABLE "notification_outbox"
  ADD CONSTRAINT "notification_outbox_publishAttemptCount_check" CHECK ("publishAttemptCount" >= 0);

ALTER TABLE "notification_settings"
  ADD CONSTRAINT "notification_settings_maxAttempts_check" CHECK ("maxAttempts" > 0);

ALTER TABLE "sms_usage"
  ADD CONSTRAINT "sms_usage_segmentCount_check" CHECK ("segmentCount" >= 0);
