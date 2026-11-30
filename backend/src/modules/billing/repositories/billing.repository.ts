import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Prisma } from '@prisma/client';
import prisma from '../../../db/index.js';
import logger from '../../../config/logger.js';
import { Decimal, ROUND_HALF_UP } from '../../../utils/decimal.js';
import { cache } from '../../../services/cache.service.js';
import { cacheKeys } from '../../../utils/cacheKeys.js';
import { PaginatedBillingFarmers, SettlementRecord } from '../types/billing.types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../../../data');
const SETTLEMENTS_FILE = path.join(DATA_DIR, 'settlements.json');

function ensureStorage(): SettlementRecord[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(SETTLEMENTS_FILE)) {
      fs.writeFileSync(SETTLEMENTS_FILE, JSON.stringify([]), 'utf-8');
      return [];
    }
    const raw = fs.readFileSync(SETTLEMENTS_FILE, 'utf-8');
    return JSON.parse(raw || '[]');
  } catch (err) {
    logger.error('Failed reading settlements storage:', err);
    return [];
  }
}

function saveStorage(records: SettlementRecord[]): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(SETTLEMENTS_FILE, JSON.stringify(records, null, 2), 'utf-8');
  } catch (err) {
    logger.error('Failed saving settlements storage:', err);
  }
}

export class BillingRepository {
  public static async findFarmersWithOutstandingBalances(
    adminId: string,
    params: { search?: string; page: number; limit: number }
  ): Promise<PaginatedBillingFarmers> {
    const page = Math.max(1, params.page);
    const limit = Math.min(100, Math.max(1, params.limit));
    const skip = (page - 1) * limit;
    const search = params.search?.trim() || '';

    const cacheKey = cacheKeys.billingFarmers(adminId, search, page, limit);
    const cached = await cache.get<PaginatedBillingFarmers>(cacheKey);
    if (cached) {
      return cached;
    }

    let searchCondition = Prisma.empty;
    if (search) {
      const likePattern = `%${search}%`;
      const isIntCode = /^\d+$/.test(search);
      const parsedCode = isIntCode ? Number(search) : -1;
      const validIntCode =
        isIntCode && Number.isInteger(parsedCode) && parsedCode >= 0 && parsedCode <= 2147483647;

      searchCondition = validIntCode
        ? Prisma.sql`AND (c."name" ILIKE ${likePattern} OR c."mobile" LIKE ${likePattern} OR c."code" = ${parsedCode})`
        : Prisma.sql`AND (c."name" ILIKE ${likePattern} OR c."mobile" LIKE ${likePattern})`;
    }

    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        code: number;
        name: string;
        mobile: string;
        isActive: boolean;
        feedDue: string | number;
        advDue: string | number;
        totalCount: number;
      }>
    >(Prisma.sql`
      SELECT
        c."id",
        c."code",
        c."name",
        c."mobile",
        c."isActive",
        COALESCE(fs."feedDue", 0) AS "feedDue",
        COALESCE(adv."advDue", 0) AS "advDue",
        COUNT(*) OVER()::int AS "totalCount"
      FROM "Customer" c
      LEFT JOIN (
        SELECT "customerId", SUM("pendingAmount") AS "feedDue"
        FROM "FoodSale"
        WHERE "adminId" = ${adminId} AND "isActive" = true AND "pendingAmount" > 0
        GROUP BY "customerId"
      ) fs ON fs."customerId" = c."id"
      LEFT JOIN (
        SELECT "customerId", SUM("pendingAmount") AS "advDue"
        FROM "advances"
        WHERE "adminId" = ${adminId} AND "status"::text IN ('ACTIVE', 'PARTIALLY_RECOVERED') AND "pendingAmount" > 0
        GROUP BY "customerId"
      ) adv ON adv."customerId" = c."id"
      WHERE c."adminId" = ${adminId}
        ${searchCondition}
      ORDER BY c."code" ASC
      LIMIT ${limit} OFFSET ${skip}
    `);

    const total = rows.length > 0 ? Number(rows[0].totalCount) : 0;

    const result: PaginatedBillingFarmers = {
      farmers: rows.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        mobile: c.mobile,
        isActive: c.isActive,
        outstandingFeedAmount: new Decimal(c.feedDue.toString()).toDecimalPlaces(2, ROUND_HALF_UP).toFixed(2),
        outstandingAdvanceAmount: new Decimal(c.advDue.toString()).toDecimalPlaces(2, ROUND_HALF_UP).toFixed(2),
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };

    await cache.set(cacheKey, result, 60);
    return result;
  }

  public static async findCustomerForDairy(adminId: string, customerId: string) {
    return prisma.customer.findFirst({
      where: { id: customerId, adminId },
      select: {
        id: true,
        code: true,
        name: true,
        mobile: true,
        isActive: true,
      },
    });
  }

  public static async findDairyPaymentPeriod(adminId: string) {
    const admin = await prisma.admin.findUnique({
      where: { id: adminId },
      select: { paymentPeriod: true },
    });
    return admin?.paymentPeriod;
  }

  public static async saveSettlement(record: SettlementRecord): Promise<SettlementRecord> {
    const allRecords = ensureStorage();
    allRecords.unshift(record);
    saveStorage(allRecords);
    return record;
  }

  public static async findSettlementsByAdmin(
    adminId: string,
    customerId?: string
  ): Promise<SettlementRecord[]> {
    const allRecords = ensureStorage();
    return allRecords.filter((r) => {
      if (r.adminId !== adminId) return false;
      if (customerId && r.customerId !== customerId) return false;
      return true;
    });
  }
}

