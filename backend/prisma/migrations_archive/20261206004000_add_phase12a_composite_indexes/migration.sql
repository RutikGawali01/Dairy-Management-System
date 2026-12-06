-- Phase 12A non-destructive composite indexes for AI analytics & cross-module aggregations

CREATE INDEX IF NOT EXISTS "MilkEntry_customerId_isReversed_date_idx"
  ON "MilkEntry"("customerId", "isReversed", "date");

CREATE INDEX IF NOT EXISTS "MilkEntry_customerId_isReversed_isSettled_idx"
  ON "MilkEntry"("customerId", "isReversed", "isSettled");

CREATE INDEX IF NOT EXISTS "FoodPurchase_adminId_remainingQuantity_idx"
  ON "FoodPurchase"("adminId", "remainingQuantity");

CREATE INDEX IF NOT EXISTS "FoodPurchase_adminId_createdAt_idx"
  ON "FoodPurchase"("adminId", "createdAt");

CREATE INDEX IF NOT EXISTS "FoodSale_adminId_isActive_customerId_idx"
  ON "FoodSale"("adminId", "isActive", "customerId");

CREATE INDEX IF NOT EXISTS "FoodSale_adminId_isActive_saleDate_idx"
  ON "FoodSale"("adminId", "isActive", "saleDate");

CREATE INDEX IF NOT EXISTS "advances_adminId_customerId_status_idx"
  ON "advances"("adminId", "customerId", "status");

CREATE INDEX IF NOT EXISTS "advances_adminId_givenDate_idx"
  ON "advances"("adminId", "givenDate");

CREATE INDEX IF NOT EXISTS "advances_adminId_createdAt_idx"
  ON "advances"("adminId", "createdAt");

CREATE INDEX IF NOT EXISTS "bill_settlements_adminId_status_settledAt_idx"
  ON "bill_settlements"("adminId", "status", "settledAt");

CREATE INDEX IF NOT EXISTS "bill_settlements_adminId_createdAt_idx"
  ON "bill_settlements"("adminId", "createdAt");

