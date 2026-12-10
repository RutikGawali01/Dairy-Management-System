-- Phase 8A: SMS Usage Tracking & Atomic Quota Reservation (Additive Migration)

CREATE TYPE "SmsReservationStatus" AS ENUM ('RESERVED', 'COMMITTED', 'RELEASED', 'UNCERTAIN');

ALTER TABLE "sms_gateway_devices"
  ADD COLUMN "simSlot" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "dailySegmentLimit" INTEGER;

ALTER TABLE "sms_gateway_devices"
  ADD CONSTRAINT "sms_gateway_devices_sim_slot_check" CHECK ("simSlot" IN (1, 2)),
  ADD CONSTRAINT "sms_gateway_devices_daily_limit_check" CHECK ("dailySegmentLimit" IS NULL OR "dailySegmentLimit" > 0);

ALTER TABLE "notification_attempts"
  ADD COLUMN "simSlot" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "reservedSegments" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "reservationStatus" "SmsReservationStatus";

ALTER TABLE "notification_attempts"
  ADD CONSTRAINT "notification_attempts_reserved_segments_check" CHECK ("reservedSegments" >= 0);

ALTER TABLE "sms_usage"
  ADD COLUMN "simSlot" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "reservedSegments" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "failedTransmissions" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "uncertainTransmissions" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "dailyLimitSnapshot" INTEGER;

DROP INDEX IF EXISTS "sms_usage_adminId_gatewayDeviceId_usageDate_key";
CREATE UNIQUE INDEX "sms_usage_adminId_gatewayDeviceId_simSlot_usageDate_key"
  ON "sms_usage"("adminId", "gatewayDeviceId", "simSlot", "usageDate");

ALTER TABLE "sms_usage"
  ADD CONSTRAINT "sms_usage_sim_slot_check" CHECK ("simSlot" IN (1, 2)),
  ADD CONSTRAINT "sms_usage_reserved_segments_check" CHECK ("reservedSegments" >= 0),
  ADD CONSTRAINT "sms_usage_failed_transmissions_check" CHECK ("failedTransmissions" >= 0),
  ADD CONSTRAINT "sms_usage_uncertain_transmissions_check" CHECK ("uncertainTransmissions" >= 0);

