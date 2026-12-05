import { prisma }
from "../../db/index.js";



import ApiError
from "../../utils/ApiError.js";
import { cacheInvalidation } from "../../services/cacheInvalidation.service.js";
import { buildPaginationMeta, type PaginationQuery } from "../../utils/pagination.js";

/**
 * =====================================================
 * CREATE DEALER
 * =====================================================
 */

export const createFoodDealer =
    async (
        adminId: string,
        data: any
    ) => {

        /**
         * CHECK DEALER CODE EXISTS
         */

        const existingDealer =
            await prisma.foodDealer.findFirst({
                where: {
                    adminId,

                    code:
                        data.code,
                },
            });

        if (existingDealer) {
            throw new ApiError(
                400,
                "Dealer code already exists"
            );
        }

        /**
         * CREATE DEALER
         */

        const dealer = await prisma.foodDealer.create({
            data: {
                adminId,

                code:
                    data.code,

                name:
                    data.name,

                phone:
                    data.phone,

                address:
                    data.address,

                isActive:
                    data.isActive ?? true,
            },

            select: {
                id: true,

                code: true,

                name: true,

                phone: true,

                address: true,

                isActive: true,

                createdAt: true,
            },
        });
        await cacheInvalidation.onFeedInventoryChanged(adminId);
        return dealer;
    };

/**
 * =====================================================
 * UPDATE DEALER
 * =====================================================
 */

export const updateFoodDealer =
    async (
        adminId: string,
        dealerId: string,
        data: any
    ) => {

        /**
         * CHECK DEALER EXISTS
         */

        const dealer =
            await prisma.foodDealer.findFirst({
                where: {
                    id: dealerId,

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
         * CHECK DUPLICATE CODE
         */

        if (data.code) {

            const duplicateCode =
                await prisma.foodDealer.findFirst({
                    where: {
                        adminId,

                        code:
                            data.code,

                        NOT: {
                            id:
                                dealerId,
                        },
                    },
                });

            if (duplicateCode) {
                throw new ApiError(
                    400,
                    "Dealer code already exists"
                );
            }
        }

        /**
         * UPDATE DEALER
         */

        const updated = await prisma.foodDealer.update({
            where: {
                id: dealerId,
            },

            data: {
                code:
                    data.code,

                name:
                    data.name,

                phone:
                    data.phone,

                address:
                    data.address,

                isActive:
                    data.isActive,
            },

            select: {
                id: true,

                code: true,

                name: true,

                phone: true,

                address: true,

                isActive: true,

                updatedAt: true,
            },
        });
        await cacheInvalidation.onFeedInventoryChanged(adminId);
        return updated;
    };

/**
 * =====================================================
 * GET ALL DEALERS
 * =====================================================
 */

export const getAllFoodDealers =
    async (adminId: string, pagination?: PaginationQuery) => {
        const isPaginated = pagination?.isPaginated ?? false;
        const where = { adminId };

        const [dealers, total] = await Promise.all([
            prisma.foodDealer.findMany({
                where,
                orderBy: {
                    createdAt: "desc",
                },
                select: {
                    id: true,
                    code: true,
                    name: true,
                    phone: true,
                    address: true,
                    isActive: true,
                    createdAt: true,
                    updatedAt: true,
                },
                ...(isPaginated ? { skip: pagination!.skip, take: pagination!.limit } : {}),
            }),
            isPaginated ? prisma.foodDealer.count({ where }) : Promise.resolve(0),
        ]);

        if (isPaginated) {
            return {
                dealers,
                pagination: buildPaginationMeta(total, pagination!.page!, pagination!.limit!),
            };
        }

        return dealers;
    };