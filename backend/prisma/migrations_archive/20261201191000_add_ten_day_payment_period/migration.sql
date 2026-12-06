-- Add TEN_DAY to PaymentPeriod enum safely without modifying existing data
ALTER TYPE "PaymentPeriod" ADD VALUE IF NOT EXISTS 'TEN_DAY';

