import { prisma } from "../../db/index.js";
import ApiError from "../../utils/ApiError.js";
import { cacheInvalidation } from "../../services/cacheInvalidation.service.js";
import { buildPaginationMeta, type PaginationQuery } from "../../utils/pagination.js";

/**
 * =====================================================
 * ADD CUSTOMER
 * =====================================================
 */

export const addCustomer = async (data: any) => {
  const rawCode = data.customerCode ?? data.code;
  const rawName = data.fullName ?? data.name ?? "";
  const codeNum = typeof rawCode === "number" ? rawCode : parseInt(String(rawCode), 10);
  const finalCode = isNaN(codeNum) ? 0 : codeNum;

  /**
   * CHECK EXISTING CODE
   */
  const existingCode = await prisma.customer.findFirst({
    where: {
      adminId: data.adminId,
      code: finalCode,
    },
  });

  if (existingCode) {
    throw new ApiError(400, "Customer code already exists. Please enter a different code.");
  }

  /**
   * CHECK EXISTING MOBILE
   */
  const existingMobile = await prisma.customer.findFirst({
    where: {
      adminId: data.adminId,
      mobile: data.mobile,
    },
  });

  if (existingMobile) {
    throw new ApiError(400, "Customer with this mobile number already exists");
  }

  /**
   * CREATE CUSTOMER
   */
  const created = await prisma.customer.create({
    data: {
      adminId: data.adminId,
      code: finalCode,
      name: rawName,
      mobile: data.mobile,
      address: data.address ?? "",
      milkType: data.milkType,
    },
  });
  await cacheInvalidation.onFarmerChanged(data.adminId, { newCode: String(created.code) });
  return created;
};

/**
 * =====================================================
 * GET CUSTOMERS
 * =====================================================
 */

export const getCustomers = async (adminId: string, pagination?: PaginationQuery) => {
  const isPaginated = pagination?.isPaginated ?? false;
  const where = { adminId };

  const [customers, total, advanceAggs] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: {
        createdAt: "desc",
      },
      ...(isPaginated ? { skip: pagination!.skip, take: pagination!.limit } : {}),
    }),
    isPaginated ? prisma.customer.count({ where }) : Promise.resolve(0),
    prisma.advance.groupBy({
      by: ["customerId"],
      where: {
        adminId,
        status: { in: ["ACTIVE", "PARTIALLY_RECOVERED"] },
        pendingAmount: { gt: 0 },
      },
      _sum: {
        pendingAmount: true,
      },
    }),
  ]);

  const advanceMap = new Map<string, number>();
  for (const row of advanceAggs) {
    advanceMap.set(row.customerId, Number(row._sum.pendingAmount ?? 0));
  }

  const mapped = customers.map((customer) => ({
    ...customer,
    advanceBalance: advanceMap.get(customer.id) ?? 0,
  }));

  if (isPaginated) {
    return {
      customers: mapped,
      pagination: buildPaginationMeta(total, pagination!.page!, pagination!.limit!),
    };
  }

  return mapped;
};

export const getCustomerById = async (id: string, adminId: string) => {
  const [customer, advanceAgg] = await Promise.all([
    prisma.customer.findFirst({
      where: { id, adminId },
    }),
    prisma.advance.aggregate({
      where: {
        adminId,
        customerId: id,
        status: { in: ["ACTIVE", "PARTIALLY_RECOVERED"] },
        pendingAmount: { gt: 0 },
      },
      _sum: {
        pendingAmount: true,
      },
    }),
  ]);
  if (!customer) {
    throw new ApiError(404, "Customer not found");
  }
  return {
    ...customer,
    advanceBalance: Number(advanceAgg._sum.pendingAmount ?? 0),
  };
};

export const updateCustomer = async (id: string, data: any, adminId: string) => {
  const existing = await prisma.customer.findFirst({
    where: { id, adminId }
  });
  if (!existing) {
    throw new ApiError(404, "Customer not found");
  }

  if (data.mobile && data.mobile !== existing.mobile) {
    const mobileExists = await prisma.customer.findFirst({
      where: { adminId, mobile: data.mobile }
    });
    if (mobileExists) throw new ApiError(400, "Customer with this mobile number already exists");
  }

  const rawName = data.fullName ?? data.name;
  
  const updated = await prisma.customer.update({
    where: { id },
    data: {
      name: rawName !== undefined ? rawName : undefined,
      mobile: data.mobile,
      address: data.address,
      milkType: data.milkType,
    }
  });
  await cacheInvalidation.onFarmerChanged(adminId, {
    oldCode: String(existing.code),
    newCode: String(updated.code),
  });
  return updated;
};

export const toggleCustomerStatus = async (id: string, adminId: string) => {
  const existing = await prisma.customer.findFirst({
    where: { id, adminId }
  });
  if (!existing) {
    throw new ApiError(404, "Customer not found");
  }
  const nextStatus = existing.isActive !== undefined ? !existing.isActive : false;
  const updated = await prisma.customer.update({
    where: { id },
    data: {
      isActive: nextStatus,
    }
  });
  await cacheInvalidation.onFarmerChanged(adminId, { oldCode: String(existing.code) });
  return updated;
};

export const debugService = async () => {
  console.log('\n========================');
  console.log('[DEBUG SERVICE HIT]');
  console.log('========================');

  const totalCustomers = await prisma.customer.count();

  console.log('[DEBUG SERVICE DB SUCCESS]');

  return {
    totalCustomers,
    timestamp: new Date(),
  };
};