import assert from "node:assert/strict";
import { MilkType, RateCalculationMethod } from "@prisma/client";
import { registerSchema } from "../modules/auth/auth.validate.schema.js";
import { updateProfileSchema, updateSettingsSchema } from "../modules/Admin/admin.schema.js";
import { addCustomerSchema, updateCustomerSchema } from "../modules/customer/customer.schema.js";
import { addMilkEntrySchema, updateMilkEntrySchema } from "../modules/milkEntry/milkEntry.schema.js";
import { createRateChartSchema, queryRateChartsSchema } from "../modules/rateChart/chart.schema.js";

console.log("Running MilkType (COW & BUFFALO only) regression tests...");

// 1. Prisma enum check
const enumValues = Object.values(MilkType);
assert.deepEqual(enumValues.sort(), ["BUFFALO", "COW"], "Prisma MilkType enum must only contain COW and BUFFALO");
assert.equal((MilkType as Record<string, string>)["MIX"], undefined, "Prisma MilkType.MIX must not exist");

// 2. Auth registerSchema
const baseRegister = {
  tempToken: "tok",
  password: "password123",
  dairyName: "Test Dairy",
  village: "V",
  taluka: "T",
  district: "D",
  state: "S",
  collectionType: "FAT_SNF_BASED" as const,
  collectionShift: "BOTH" as const,
  paymentPeriod: "WEEKLY" as const,
};
assert.equal(registerSchema.safeParse({ ...baseRegister, milkType: "COW" }).success, true);
assert.equal(registerSchema.safeParse({ ...baseRegister, milkType: "BUFFALO" }).success, true);
assert.equal(registerSchema.safeParse({ ...baseRegister, milkType: "MIX" }).success, false);

// 3. Admin schemas
assert.equal(updateProfileSchema.safeParse({ milkType: "COW" }).success, true);
assert.equal(updateProfileSchema.safeParse({ milkType: "BUFFALO" }).success, true);
assert.equal(updateProfileSchema.safeParse({ milkType: "MIX" }).success, false);

const baseSettings = {
  collectionType: "FAT_SNF_BASED" as const,
  collectionShift: "BOTH" as const,
  paymentPeriod: "WEEKLY" as const,
};
assert.equal(updateSettingsSchema.safeParse({ ...baseSettings, milkType: "COW" }).success, true);
assert.equal(updateSettingsSchema.safeParse({ ...baseSettings, milkType: "BUFFALO" }).success, true);
assert.equal(updateSettingsSchema.safeParse({ ...baseSettings, milkType: "MIX" }).success, false);

// 4. Customer schemas
assert.equal(addCustomerSchema.safeParse({ mobile: "9876543210", milkType: "COW" }).success, true);
assert.equal(addCustomerSchema.safeParse({ mobile: "9876543210", milkType: "BUFFALO" }).success, true);
assert.equal(addCustomerSchema.safeParse({ mobile: "9876543210", milkType: "MIX" }).success, false);
assert.equal(updateCustomerSchema.safeParse({ milkType: "MIX" }).success, false);

// 5. Milk entry schemas
const baseEntry = { shift: "MORNING" as const, quantity: 10, fat: 4.2 };
assert.equal(addMilkEntrySchema.safeParse({ ...baseEntry, milkType: "COW" }).success, true);
assert.equal(addMilkEntrySchema.safeParse({ ...baseEntry, milkType: "BUFFALO" }).success, true);
assert.equal(addMilkEntrySchema.safeParse({ ...baseEntry, milkType: "MIX" }).success, false);
assert.equal(updateMilkEntrySchema.safeParse({ milkType: "MIX" }).success, false);

// 6. Rate chart schemas
const baseChart = {
  name: "Test Chart",
  method: RateCalculationMethod.RATE_TABLE,
  effectiveFrom: new Date().toISOString(),
};
assert.equal(createRateChartSchema.safeParse({ ...baseChart, milkType: "COW" }).success, true);
assert.equal(createRateChartSchema.safeParse({ ...baseChart, milkType: "BUFFALO" }).success, true);
assert.equal(createRateChartSchema.safeParse({ ...baseChart, milkType: "MIX" }).success, false);
assert.equal(queryRateChartsSchema.safeParse({ milkType: "COW" }).success, true);
assert.equal(queryRateChartsSchema.safeParse({ milkType: "BUFFALO" }).success, true);
assert.equal(queryRateChartsSchema.safeParse({ milkType: "MIX" }).success, false);

console.log("✅ All MilkType regression tests passed!");

