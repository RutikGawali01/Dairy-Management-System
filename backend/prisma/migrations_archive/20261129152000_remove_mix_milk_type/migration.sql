-- Safe migration to remove 'MIX' from MilkType enum while preserving all historical records.
-- Any existing historical 'MIX' records are mapped to 'COW' before altering the enum type.

UPDATE "Admin" SET "milkType" = 'COW' WHERE "milkType"::text = 'MIX';
UPDATE "Customer" SET "milkType" = 'COW' WHERE "milkType"::text = 'MIX';
UPDATE "MilkEntry" SET "milkType" = 'COW' WHERE "milkType"::text = 'MIX';
UPDATE "RateChart" SET "milkType" = 'COW' WHERE "milkType"::text = 'MIX';
UPDATE "settlement_milk_entries" SET "milkType" = 'COW' WHERE "milkType"::text = 'MIX';
UPDATE "SettlementItem" SET "milkType" = 'COW' WHERE "milkType"::text = 'MIX';

CREATE TYPE "MilkType_new" AS ENUM ('COW', 'BUFFALO');

ALTER TABLE "Admin" ALTER COLUMN "milkType" TYPE "MilkType_new" USING ("milkType"::text::"MilkType_new");
ALTER TABLE "Customer" ALTER COLUMN "milkType" TYPE "MilkType_new" USING ("milkType"::text::"MilkType_new");
ALTER TABLE "MilkEntry" ALTER COLUMN "milkType" TYPE "MilkType_new" USING ("milkType"::text::"MilkType_new");
ALTER TABLE "RateChart" ALTER COLUMN "milkType" TYPE "MilkType_new" USING ("milkType"::text::"MilkType_new");
ALTER TABLE "settlement_milk_entries" ALTER COLUMN "milkType" TYPE "MilkType_new" USING ("milkType"::text::"MilkType_new");
ALTER TABLE "SettlementItem" ALTER COLUMN "milkType" TYPE "MilkType_new" USING ("milkType"::text::"MilkType_new");

ALTER TYPE "MilkType" RENAME TO "MilkType_old";
ALTER TYPE "MilkType_new" RENAME TO "MilkType";
DROP TYPE "MilkType_old";

