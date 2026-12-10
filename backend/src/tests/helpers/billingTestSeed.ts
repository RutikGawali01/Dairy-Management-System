import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CollectionShift,
  CollectionType,
  MilkType,
  PaymentPeriod,
  RateCalculationMethod,
  RateChartStatus,
} from "@prisma/client";
import prisma from "../../db/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, "../../..");

const TARGET_MOBILE = "8767537562";
const OTHER_MOBILE = "9000000002";

export async function ensureIsolatedBillingFixtures(): Promise<void> {
  const dbUrl = process.env.DATABASE_URL || "";
  if (dbUrl.includes("supabase")) {
    throw new Error("Refusing to seed billing test fixtures against Supabase");
  }

  let admin = await prisma.admin.findFirst({
    where: { OR: [{ mobile: TARGET_MOBILE }, { mobile: `+91${TARGET_MOBILE}` }] },
  });

  if (!admin) {
    admin = await prisma.admin.create({
      data: {
        ownerName: "Billing Test Owner",
        mobile: TARGET_MOBILE,
        password: "hashed-test-password",
        dairyName: "Billing Test Dairy",
        village: "Shirur",
        taluka: "Shirur",
        district: "Pune",
        state: "Maharashtra",
        collectionType: CollectionType.FAT_SNF_BASED,
        milkType: MilkType.COW,
        collectionShift: CollectionShift.BOTH,
        paymentPeriod: PaymentPeriod.TEN_DAY,
      },
    });
  }

  const otherAdmin = await prisma.admin.findFirst({
    where: { id: { not: admin.id } },
  });

  if (!otherAdmin) {
    await prisma.admin.create({
      data: {
        ownerName: "Other Dairy Owner",
        mobile: OTHER_MOBILE,
        password: "hashed-test-password",
        dairyName: "Other Test Dairy",
        village: "Daund",
        taluka: "Daund",
        district: "Pune",
        state: "Maharashtra",
        collectionType: CollectionType.FAT_SNF_BASED,
        milkType: MilkType.COW,
        collectionShift: CollectionShift.BOTH,
        paymentPeriod: PaymentPeriod.TEN_DAY,
      },
    });
  }

  const existingChart = await prisma.rateChart.findFirst({
    where: {
      adminId: admin.id,
      milkType: MilkType.COW,
      status: RateChartStatus.ACTIVE,
    },
  });

  if (!existingChart) {
    await prisma.rateChart.create({
      data: {
        adminId: admin.id,
        name: "Billing Seed Cow Differential Chart",
        milkType: MilkType.COW,
        method: RateCalculationMethod.BASE_DIFFERENTIAL,
        status: RateChartStatus.ACTIVE,
        effectiveFrom: new Date("2025-01-01T00:00:00.000Z"),
        differential: {
          create: {
            baseFat: 3.5,
            baseSnf: 8.5,
            baseRate: 35.0,
            fatDifferential: 0.4,
            snfDifferential: 0.3,
            differentialUnit: 0.1,
            minFat: 2.0,
            maxFat: 8.0,
            minSnf: 7.0,
            maxSnf: 10.5,
          },
        },
      },
    });
  }

  // Check if seed scripts have already populated this isolated DB
  const existingRamesh = await prisma.customer.findFirst({
    where: { adminId: admin.id, code: 101 },
  });
  const existingFeed = await prisma.foodSale.findFirst({
    where: { adminId: admin.id },
  });
  const existingAdv = await prisma.advance.findFirst({
    where: { adminId: admin.id },
  });

  if (existingRamesh && existingFeed && existingAdv) {
    return;
  }

  const tsxCmd =
    process.platform === "win32"
      ? ".\\node_modules\\.bin\\tsx.cmd"
      : "./node_modules/.bin/tsx";

  const scripts = [
    "prisma/seedTestDairy.ts",
    "prisma/seedFeedInventory.ts",
    "prisma/seedFeedSales.ts",
    "prisma/seedAdvances.ts",
  ];

  for (const script of scripts) {
    execFileSync(tsxCmd, [script], {
      cwd: BACKEND_ROOT,
      env: process.env,
      shell: process.platform === "win32",
      stdio: "pipe",
    });
  }
}

