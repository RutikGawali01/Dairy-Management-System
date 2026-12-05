import { prisma }
from "../../db/index.js";


import ApiError
from "../../utils/ApiError.js";
import { cacheInvalidation } from "../../services/cacheInvalidation.service.js";
import { buildPaginationMeta, type PaginationQuery } from "../../utils/pagination.js";

/**
 * =====================================================
 * CREATE FOOD PURCHASE
 * =====================================================
 */

export const createFoodPurchase =
    async (
        adminId: string,
        data: any
    ) => {

        /**
         * CHECK DEALER EXISTS
         */

        const dealer =
            await prisma.foodDealer.findFirst({
                where: {
                    id:
                        data.dealerId,

                    adminId,
                },
            });

        if (!dealer) {
            throw new ApiError(
                404,
                "Dealer not found"
            );
        }

        /**
         * CALCULATIONS
         */

        const totalAmount =
            data.quantity *
            data.buyRate;

        const pendingAmount =
            totalAmount -
            data.amountPaid;

        /**
         * VALIDATION
         */

        if (
            data.amountPaid >
            totalAmount
        ) {
            throw new ApiError(
                400,
                "Amount paid cannot exceed total amount"
            );
        }

        /**
         * CREATE PURCHASE
         */

        const purchase = await prisma.foodPurchase.create({
            data: {
                adminId,

                dealerId:
                    data.dealerId,

                foodName:
                    data.foodName,

                quantity:
                    data.quantity,

                remainingQuantity:
                    data.quantity,

                buyRate:
                    data.buyRate,

                sellRate:
                    data.sellRate,

                totalAmount,

                amountPaid:
                    data.amountPaid,

                pendingAmount,

                purchaseDate:
                    new Date(
                        data.purchaseDate
                    ),
            },

            include: {
                dealer: {
                    select: {
                        id: true,

                        code: true,

                        name: true,
                    },
                },
            },
        });
        await cacheInvalidation.onFeedInventoryChanged(adminId);
        return purchase;
    };

/**
 * =====================================================
 * GET ALL FOOD PURCHASES
 * =====================================================
 */

export const getAllFoodPurchases =
    async (adminId: string, pagination?: PaginationQuery) => {
        const isPaginated = pagination?.isPaginated ?? false;
        const where = { adminId };

        const [purchases, total] = await Promise.all([
            prisma.foodPurchase.findMany({
                where,
                include: {
                    dealer: {
                        select: {
                            code: true,
                            name: true,
                        },
                    },
                },
                orderBy: {
                    createdAt: "desc",
                },
                ...(isPaginated ? { skip: pagination!.skip, take: pagination!.limit } : {}),
            }),
            isPaginated ? prisma.foodPurchase.count({ where }) : Promise.resolve(0),
        ]);

        if (isPaginated) {
            return {
                purchases,
                pagination: buildPaginationMeta(total, pagination!.page!, pagination!.limit!),
            };
        }

        return purchases;
    };

/**
 * =====================================================
 * GET AVAILABLE STOCK
 * =====================================================
 */

export const getAvailableStock =
    async (adminId: string) => {

        return prisma.foodPurchase.findMany({
            where: {
                adminId,

                remainingQuantity: {
                    gt: 0,
                },
            },

            include: {
                dealer: {
                    select: {
                        code: true,

                        name: true,
                    },
                },
            },

            orderBy: {
                createdAt:
                    "desc",
            },
        });
    };

/**
 * =====================================================
 * GET OUT OF STOCK
 * =====================================================
 */

export const getOutOfStockItems =
    async (adminId: string) => {

        return prisma.foodPurchase.findMany({
            where: {
                adminId,

                remainingQuantity: {
                    lte: 0,
                },
            },

            include: {
                dealer: {
                    select: {
                        code: true,

                        name: true,
                    },
                },
            },

            orderBy: {
                createdAt:
                    "desc",
            },
        });
    };