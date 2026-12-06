-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- Enable btree_gist for exclusion constraints on (TEXT, TEXT, tsrange)
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateEnum
CREATE TYPE "CollectionType" AS ENUM ('FIXED_RATE', 'FAT_BASED', 'FAT_SNF_BASED');

-- CreateEnum
CREATE TYPE "MilkType" AS ENUM ('COW', 'BUFFALO');

-- CreateEnum
CREATE TYPE "CollectionShift" AS ENUM ('MORNING', 'EVENING', 'BOTH');

-- CreateEnum
CREATE TYPE "PaymentPeriod" AS ENUM ('DAILY', 'WEEKLY', 'TEN_DAY', 'BIWEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('CASH', 'ONLINE', 'UPI', 'BANK_TRANSFER', 'CREDIT');

-- CreateEnum
CREATE TYPE "RateCalculationMethod" AS ENUM ('RATE_TABLE', 'BASE_DIFFERENTIAL');

-- CreateEnum
CREATE TYPE "RateChartStatus" AS ENUM ('DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AdvanceStatus" AS ENUM ('ACTIVE', 'PARTIALLY_RECOVERED', 'CLOSED');

-- CreateEnum
CREATE TYPE "AdvanceTransactionType" AS ENUM ('ISSUED', 'MANUAL_REPAYMENT', 'BILL_SETTLEMENT_RECOVERY');

-- CreateEnum
CREATE TYPE "MilkEntryAuditAction" AS ENUM ('CREATED', 'CORRECTED', 'REVERSED', 'DELETED');

-- CreateEnum
CREATE TYPE "BillSettlementStatus" AS ENUM ('FINALIZED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Admin" (
    "id" TEXT NOT NULL,
    "ownerName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "dairyName" TEXT NOT NULL,
    "village" TEXT NOT NULL,
    "taluka" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "collectionType" "CollectionType" NOT NULL,
    "milkType" "MilkType" NOT NULL,
    "collectionShift" "CollectionShift" NOT NULL,
    "morningShiftStart" TEXT NOT NULL DEFAULT '06:00',
    "morningShiftEnd" TEXT NOT NULL DEFAULT '12:00',
    "eveningShiftStart" TEXT NOT NULL DEFAULT '16:00',
    "eveningShiftEnd" TEXT NOT NULL DEFAULT '21:00',
    "paymentPeriod" "PaymentPeriod" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Admin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "code" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "address" TEXT,
    "milkType" "MilkType" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "adminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MilkEntry" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "shift" "CollectionShift" NOT NULL,
    "milkType" "MilkType" NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,
    "fat" DECIMAL(5,2),
    "snf" DECIMAL(5,2),
    "rate" DECIMAL(12,4),
    "totalAmount" DECIMAL(14,2),
    "calculationSnapshot" JSONB,
    "isCorrected" BOOLEAN NOT NULL DEFAULT false,
    "isReversed" BOOLEAN NOT NULL DEFAULT false,
    "isSettled" BOOLEAN NOT NULL DEFAULT false,
    "correctionReason" TEXT,
    "reversalReason" TEXT,
    "customerId" TEXT NOT NULL,
    "rateChartId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MilkEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodEntry" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "itemName" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "receiptNo" TEXT,
    "paymentMode" "PaymentMode" NOT NULL,
    "notes" TEXT,
    "customerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FoodEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateChart" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "milkType" "MilkType" NOT NULL,
    "method" "RateCalculationMethod" NOT NULL,
    "status" "RateChartStatus" NOT NULL DEFAULT 'DRAFT',
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "sourceFileName" TEXT,
    "totalCells" INTEGER,
    "minFat" DECIMAL(5,2),
    "maxFat" DECIMAL(5,2),
    "minSnf" DECIMAL(5,2),
    "maxSnf" DECIMAL(5,2),
    "importedAt" TIMESTAMP(3),
    "importedBy" TEXT,
    "adminId" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateChart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateChartCell" (
    "id" TEXT NOT NULL,
    "rateChartId" TEXT NOT NULL,
    "fat" DECIMAL(5,2) NOT NULL,
    "snf" DECIMAL(5,2) NOT NULL,
    "rate" DECIMAL(10,4) NOT NULL,

    CONSTRAINT "RateChartCell_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateChartDifferential" (
    "id" TEXT NOT NULL,
    "rateChartId" TEXT NOT NULL,
    "baseFat" DECIMAL(5,2) NOT NULL,
    "baseSnf" DECIMAL(5,2) NOT NULL,
    "baseRate" DECIMAL(10,4) NOT NULL,
    "fatDifferential" DECIMAL(10,4) NOT NULL,
    "snfDifferential" DECIMAL(10,4) NOT NULL,
    "differentialUnit" DECIMAL(5,3) NOT NULL DEFAULT 0.1,
    "minFat" DECIMAL(5,2),
    "maxFat" DECIMAL(5,2),
    "minSnf" DECIMAL(5,2),
    "maxSnf" DECIMAL(5,2),
    "minRate" DECIMAL(10,4),
    "maxRate" DECIMAL(10,4),

    CONSTRAINT "RateChartDifferential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodDealer" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "adminId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FoodDealer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodPurchase" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "dealerId" TEXT NOT NULL,
    "foodName" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "remainingQuantity" DOUBLE PRECISION NOT NULL,
    "buyRate" DOUBLE PRECISION NOT NULL,
    "sellRate" DOUBLE PRECISION NOT NULL,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "amountPaid" DOUBLE PRECISION NOT NULL,
    "pendingAmount" DOUBLE PRECISION NOT NULL,
    "purchaseDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FoodPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodSale" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "foodPurchaseId" TEXT NOT NULL,
    "foodName" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "sellRate" DOUBLE PRECISION NOT NULL,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "amountPaid" DOUBLE PRECISION NOT NULL,
    "pendingAmount" DOUBLE PRECISION NOT NULL,
    "isCashPayment" BOOLEAN NOT NULL DEFAULT false,
    "saleDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FoodSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "advances" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "advanceNumber" TEXT NOT NULL,
    "originalAmount" DECIMAL(12,2) NOT NULL,
    "recoveredAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "pendingAmount" DECIMAL(12,2) NOT NULL,
    "status" "AdvanceStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "givenDate" TIMESTAMP(3) NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "advances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "advance_transactions" (
    "id" TEXT NOT NULL,
    "advanceId" TEXT NOT NULL,
    "type" "AdvanceTransactionType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settlementId" TEXT,

    CONSTRAINT "advance_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MilkEntryAudit" (
    "id" TEXT NOT NULL,
    "milkEntryId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "rateChartId" TEXT,
    "action" "MilkEntryAuditAction" NOT NULL,
    "originalValues" JSONB,
    "newValues" JSONB,
    "reason" TEXT,
    "performedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MilkEntryAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill_settlements" (
    "id" TEXT NOT NULL,
    "settlementNumber" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "paymentPeriod" "PaymentPeriod",
    "cycleStartDate" TIMESTAMP(3) NOT NULL,
    "cycleEndDate" TIMESTAMP(3) NOT NULL,
    "totalLitres" DECIMAL(12,2) NOT NULL,
    "avgFat" DECIMAL(5,2) NOT NULL,
    "avgSnf" DECIMAL(5,2) NOT NULL,
    "grossMilkAmount" DECIMAL(14,2) NOT NULL,
    "previousFeedPending" DECIMAL(14,2) NOT NULL,
    "feedDeductionAmount" DECIMAL(14,2) NOT NULL,
    "remainingFeedBalance" DECIMAL(14,2) NOT NULL,
    "previousAdvancePending" DECIMAL(14,2) NOT NULL,
    "advanceDeductionAmount" DECIMAL(14,2) NOT NULL,
    "remainingAdvanceBalance" DECIMAL(14,2) NOT NULL,
    "netPayableAmount" DECIMAL(14,2) NOT NULL,
    "paymentMode" "PaymentMode" NOT NULL DEFAULT 'CASH',
    "status" "BillSettlementStatus" NOT NULL DEFAULT 'FINALIZED',
    "remarks" TEXT,
    "settledBy" TEXT,
    "settledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bill_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_milk_entries" (
    "id" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "milkEntryId" TEXT NOT NULL,
    "collectionDate" TIMESTAMP(3) NOT NULL,
    "shift" "CollectionShift" NOT NULL,
    "milkType" "MilkType" NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,
    "fat" DECIMAL(5,2),
    "snf" DECIMAL(5,2),
    "rate" DECIMAL(12,4) NOT NULL,
    "totalAmount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_milk_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_feed_allocations" (
    "id" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "foodSaleId" TEXT NOT NULL,
    "originalSaleAmount" DECIMAL(14,2) NOT NULL,
    "previousPendingAmount" DECIMAL(14,2) NOT NULL,
    "allocatedAmount" DECIMAL(14,2) NOT NULL,
    "remainingPendingAmount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_feed_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_advance_allocations" (
    "id" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "advanceId" TEXT NOT NULL,
    "originalAdvanceAmount" DECIMAL(14,2) NOT NULL,
    "previousPendingAmount" DECIMAL(14,2) NOT NULL,
    "allocatedAmount" DECIMAL(14,2) NOT NULL,
    "remainingPendingAmount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_advance_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_preview_records" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_preview_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_idempotency_keys" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "settlementId" TEXT,
    "responseSnapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_audit_logs" (
    "id" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "performedBy" TEXT,
    "cycleStartDate" TIMESTAMP(3) NOT NULL,
    "cycleEndDate" TIMESTAMP(3) NOT NULL,
    "grossMilkAmount" DECIMAL(14,2) NOT NULL,
    "feedDeducted" DECIMAL(14,2) NOT NULL,
    "advanceDeducted" DECIMAL(14,2) NOT NULL,
    "netPayable" DECIMAL(14,2) NOT NULL,
    "action" TEXT NOT NULL DEFAULT 'FINALIZED',
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_ledger_entries" (
    "id" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "entryDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "grossMilkAmount" DECIMAL(14,2) NOT NULL,
    "totalDeductions" DECIMAL(14,2) NOT NULL,
    "netPayableAmount" DECIMAL(14,2) NOT NULL,
    "remainingFeedBalance" DECIMAL(14,2) NOT NULL,
    "remainingAdvanceBalance" DECIMAL(14,2) NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Admin_mobile_key" ON "Admin"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_adminId_code_key" ON "Customer"("adminId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_adminId_mobile_key" ON "Customer"("adminId", "mobile");

-- CreateIndex
CREATE INDEX "MilkEntry_customerId_idx" ON "MilkEntry"("customerId");

-- CreateIndex
CREATE INDEX "MilkEntry_date_idx" ON "MilkEntry"("date");

-- CreateIndex
CREATE INDEX "MilkEntry_customerId_date_idx" ON "MilkEntry"("customerId", "date");

-- CreateIndex
CREATE INDEX "MilkEntry_customerId_isReversed_date_idx" ON "MilkEntry"("customerId", "isReversed", "date");

-- CreateIndex
CREATE INDEX "MilkEntry_customerId_isReversed_isSettled_idx" ON "MilkEntry"("customerId", "isReversed", "isSettled");

-- CreateIndex
CREATE INDEX "MilkEntry_rateChartId_idx" ON "MilkEntry"("rateChartId");

-- CreateIndex
CREATE INDEX "FoodEntry_customerId_idx" ON "FoodEntry"("customerId");

-- CreateIndex
CREATE INDEX "FoodEntry_date_idx" ON "FoodEntry"("date");

-- CreateIndex
CREATE INDEX "FoodEntry_customerId_date_idx" ON "FoodEntry"("customerId", "date");

-- CreateIndex
CREATE INDEX "RateChart_adminId_milkType_status_idx" ON "RateChart"("adminId", "milkType", "status");

-- CreateIndex
CREATE INDEX "RateChart_adminId_effectiveFrom_effectiveTo_idx" ON "RateChart"("adminId", "effectiveFrom", "effectiveTo");

-- CreateIndex
CREATE INDEX "RateChart_adminId_idx" ON "RateChart"("adminId");

-- CreateIndex
CREATE INDEX "RateChartCell_rateChartId_fat_snf_idx" ON "RateChartCell"("rateChartId", "fat", "snf");

-- CreateIndex
CREATE UNIQUE INDEX "RateChartCell_rateChartId_fat_snf_key" ON "RateChartCell"("rateChartId", "fat", "snf");

-- CreateIndex
CREATE UNIQUE INDEX "RateChartDifferential_rateChartId_key" ON "RateChartDifferential"("rateChartId");

-- CreateIndex
CREATE INDEX "FoodDealer_adminId_idx" ON "FoodDealer"("adminId");

-- CreateIndex
CREATE INDEX "FoodDealer_name_idx" ON "FoodDealer"("name");

-- CreateIndex
CREATE INDEX "FoodDealer_phone_idx" ON "FoodDealer"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "FoodDealer_adminId_code_key" ON "FoodDealer"("adminId", "code");

-- CreateIndex
CREATE INDEX "FoodPurchase_adminId_idx" ON "FoodPurchase"("adminId");

-- CreateIndex
CREATE INDEX "FoodPurchase_adminId_remainingQuantity_idx" ON "FoodPurchase"("adminId", "remainingQuantity");

-- CreateIndex
CREATE INDEX "FoodPurchase_adminId_createdAt_idx" ON "FoodPurchase"("adminId", "createdAt");

-- CreateIndex
CREATE INDEX "FoodPurchase_dealerId_idx" ON "FoodPurchase"("dealerId");

-- CreateIndex
CREATE INDEX "FoodPurchase_foodName_idx" ON "FoodPurchase"("foodName");

-- CreateIndex
CREATE INDEX "FoodPurchase_purchaseDate_idx" ON "FoodPurchase"("purchaseDate");

-- CreateIndex
CREATE INDEX "FoodPurchase_remainingQuantity_idx" ON "FoodPurchase"("remainingQuantity");

-- CreateIndex
CREATE INDEX "FoodSale_adminId_idx" ON "FoodSale"("adminId");

-- CreateIndex
CREATE INDEX "FoodSale_adminId_isActive_customerId_idx" ON "FoodSale"("adminId", "isActive", "customerId");

-- CreateIndex
CREATE INDEX "FoodSale_adminId_isActive_saleDate_idx" ON "FoodSale"("adminId", "isActive", "saleDate");

-- CreateIndex
CREATE INDEX "FoodSale_customerId_idx" ON "FoodSale"("customerId");

-- CreateIndex
CREATE INDEX "FoodSale_foodPurchaseId_idx" ON "FoodSale"("foodPurchaseId");

-- CreateIndex
CREATE INDEX "FoodSale_saleDate_idx" ON "FoodSale"("saleDate");

-- CreateIndex
CREATE UNIQUE INDEX "advances_advanceNumber_key" ON "advances"("advanceNumber");

-- CreateIndex
CREATE INDEX "advances_adminId_idx" ON "advances"("adminId");

-- CreateIndex
CREATE INDEX "advances_adminId_customerId_status_idx" ON "advances"("adminId", "customerId", "status");

-- CreateIndex
CREATE INDEX "advances_adminId_givenDate_idx" ON "advances"("adminId", "givenDate");

-- CreateIndex
CREATE INDEX "advances_adminId_createdAt_idx" ON "advances"("adminId", "createdAt");

-- CreateIndex
CREATE INDEX "advances_customerId_idx" ON "advances"("customerId");

-- CreateIndex
CREATE INDEX "advances_status_idx" ON "advances"("status");

-- CreateIndex
CREATE INDEX "advance_transactions_advanceId_idx" ON "advance_transactions"("advanceId");

-- CreateIndex
CREATE INDEX "advance_transactions_settlementId_idx" ON "advance_transactions"("settlementId");

-- CreateIndex
CREATE INDEX "MilkEntryAudit_milkEntryId_idx" ON "MilkEntryAudit"("milkEntryId");

-- CreateIndex
CREATE INDEX "MilkEntryAudit_adminId_idx" ON "MilkEntryAudit"("adminId");

-- CreateIndex
CREATE INDEX "MilkEntryAudit_customerId_idx" ON "MilkEntryAudit"("customerId");

-- CreateIndex
CREATE INDEX "MilkEntryAudit_createdAt_idx" ON "MilkEntryAudit"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "bill_settlements_settlementNumber_key" ON "bill_settlements"("settlementNumber");

-- CreateIndex
CREATE INDEX "bill_settlements_adminId_idx" ON "bill_settlements"("adminId");

-- CreateIndex
CREATE INDEX "bill_settlements_customerId_idx" ON "bill_settlements"("customerId");

-- CreateIndex
CREATE INDEX "bill_settlements_adminId_customerId_cycleStartDate_cycleEnd_idx" ON "bill_settlements"("adminId", "customerId", "cycleStartDate", "cycleEndDate");

-- CreateIndex
CREATE INDEX "bill_settlements_adminId_settledAt_idx" ON "bill_settlements"("adminId", "settledAt");

-- CreateIndex
CREATE INDEX "bill_settlements_adminId_status_settledAt_idx" ON "bill_settlements"("adminId", "status", "settledAt");

-- CreateIndex
CREATE INDEX "bill_settlements_adminId_createdAt_idx" ON "bill_settlements"("adminId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_milk_entries_milkEntryId_key" ON "settlement_milk_entries"("milkEntryId");

-- CreateIndex
CREATE INDEX "settlement_milk_entries_settlementId_idx" ON "settlement_milk_entries"("settlementId");

-- CreateIndex
CREATE INDEX "settlement_feed_allocations_settlementId_idx" ON "settlement_feed_allocations"("settlementId");

-- CreateIndex
CREATE INDEX "settlement_feed_allocations_foodSaleId_idx" ON "settlement_feed_allocations"("foodSaleId");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_feed_allocations_settlementId_foodSaleId_key" ON "settlement_feed_allocations"("settlementId", "foodSaleId");

-- CreateIndex
CREATE INDEX "settlement_advance_allocations_settlementId_idx" ON "settlement_advance_allocations"("settlementId");

-- CreateIndex
CREATE INDEX "settlement_advance_allocations_advanceId_idx" ON "settlement_advance_allocations"("advanceId");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_advance_allocations_settlementId_advanceId_key" ON "settlement_advance_allocations"("settlementId", "advanceId");

-- CreateIndex
CREATE INDEX "billing_preview_records_adminId_customerId_idx" ON "billing_preview_records"("adminId", "customerId");

-- CreateIndex
CREATE INDEX "billing_idempotency_keys_settlementId_idx" ON "billing_idempotency_keys"("settlementId");

-- CreateIndex
CREATE UNIQUE INDEX "billing_idempotency_keys_adminId_idempotencyKey_key" ON "billing_idempotency_keys"("adminId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "settlement_audit_logs_settlementId_idx" ON "settlement_audit_logs"("settlementId");

-- CreateIndex
CREATE INDEX "settlement_audit_logs_adminId_customerId_idx" ON "settlement_audit_logs"("adminId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_ledger_entries_settlementId_key" ON "settlement_ledger_entries"("settlementId");

-- CreateIndex
CREATE INDEX "settlement_ledger_entries_adminId_customerId_idx" ON "settlement_ledger_entries"("adminId", "customerId");

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MilkEntry" ADD CONSTRAINT "MilkEntry_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MilkEntry" ADD CONSTRAINT "MilkEntry_rateChartId_fkey" FOREIGN KEY ("rateChartId") REFERENCES "RateChart"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodEntry" ADD CONSTRAINT "FoodEntry_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateChart" ADD CONSTRAINT "RateChart_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateChartCell" ADD CONSTRAINT "RateChartCell_rateChartId_fkey" FOREIGN KEY ("rateChartId") REFERENCES "RateChart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RateChartDifferential" ADD CONSTRAINT "RateChartDifferential_rateChartId_fkey" FOREIGN KEY ("rateChartId") REFERENCES "RateChart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodDealer" ADD CONSTRAINT "FoodDealer_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodPurchase" ADD CONSTRAINT "FoodPurchase_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodPurchase" ADD CONSTRAINT "FoodPurchase_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "FoodDealer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodSale" ADD CONSTRAINT "FoodSale_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodSale" ADD CONSTRAINT "FoodSale_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodSale" ADD CONSTRAINT "FoodSale_foodPurchaseId_fkey" FOREIGN KEY ("foodPurchaseId") REFERENCES "FoodPurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advances" ADD CONSTRAINT "advances_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advances" ADD CONSTRAINT "advances_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advance_transactions" ADD CONSTRAINT "advance_transactions_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "bill_settlements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "advance_transactions" ADD CONSTRAINT "advance_transactions_advanceId_fkey" FOREIGN KEY ("advanceId") REFERENCES "advances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MilkEntryAudit" ADD CONSTRAINT "MilkEntryAudit_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MilkEntryAudit" ADD CONSTRAINT "MilkEntryAudit_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_settlements" ADD CONSTRAINT "bill_settlements_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_settlements" ADD CONSTRAINT "bill_settlements_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_milk_entries" ADD CONSTRAINT "settlement_milk_entries_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "bill_settlements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_milk_entries" ADD CONSTRAINT "settlement_milk_entries_milkEntryId_fkey" FOREIGN KEY ("milkEntryId") REFERENCES "MilkEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_feed_allocations" ADD CONSTRAINT "settlement_feed_allocations_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "bill_settlements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_feed_allocations" ADD CONSTRAINT "settlement_feed_allocations_foodSaleId_fkey" FOREIGN KEY ("foodSaleId") REFERENCES "FoodSale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_advance_allocations" ADD CONSTRAINT "settlement_advance_allocations_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "bill_settlements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_advance_allocations" ADD CONSTRAINT "settlement_advance_allocations_advanceId_fkey" FOREIGN KEY ("advanceId") REFERENCES "advances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_preview_records" ADD CONSTRAINT "billing_preview_records_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_preview_records" ADD CONSTRAINT "billing_preview_records_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_idempotency_keys" ADD CONSTRAINT "billing_idempotency_keys_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_idempotency_keys" ADD CONSTRAINT "billing_idempotency_keys_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "bill_settlements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_audit_logs" ADD CONSTRAINT "settlement_audit_logs_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "bill_settlements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_audit_logs" ADD CONSTRAINT "settlement_audit_logs_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_audit_logs" ADD CONSTRAINT "settlement_audit_logs_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_ledger_entries" ADD CONSTRAINT "settlement_ledger_entries_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "bill_settlements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_ledger_entries" ADD CONSTRAINT "settlement_ledger_entries_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_ledger_entries" ADD CONSTRAINT "settlement_ledger_entries_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Custom Exclusion Constraint (Phase 9): Prevent overlapping FINALIZED settlements for the same (adminId, customerId)
ALTER TABLE "bill_settlements"
  DROP CONSTRAINT IF EXISTS "bill_settlements_no_overlapping_finalized_period";

ALTER TABLE "bill_settlements"
  ADD CONSTRAINT "bill_settlements_no_overlapping_finalized_period"
  EXCLUDE USING gist (
    "adminId" WITH =,
    "customerId" WITH =,
    tsrange("cycleStartDate", "cycleEndDate", '[]') WITH &&
  )
  WHERE ("status" = 'FINALIZED');
