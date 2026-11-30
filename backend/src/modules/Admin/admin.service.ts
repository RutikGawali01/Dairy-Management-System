import bcrypt from "bcrypt";

import { prisma }
from "../../db/index.js";

import { cache }
from "../../services/cache.service.js";

import { cacheKeys }
from "../../utils/cacheKeys.js";

import ApiError
from "../../utils/ApiError.js";

/**
 * =====================================================
 * GET PROFILE
 * =====================================================
 */

export const getProfile =
    async (adminId: string) => {
        const sessionKey = cacheKeys.adminSession(adminId);
        const cached = await cache.get<any>(sessionKey);
        if (cached) {
            return cached;
        }

        const admin =
            await prisma.admin.findUnique({
                where: {
                    id: adminId,
                },

                select: {
                    id: true,

                    ownerName:
                        true,

                    mobile:
                        true,

                    dairyName:
                        true,

                    village:
                        true,

                    taluka:
                        true,

                    district:
                        true,

                    state:
                        true,

                    collectionType:
                        true,

                    milkType:
                        true,

                    collectionShift:
                        true,

                    morningShiftStart:
                        true,

                    morningShiftEnd:
                        true,

                    eveningShiftStart:
                        true,

                    eveningShiftEnd:
                        true,

                    paymentPeriod:
                        true,

                    createdAt:
                        true,

                    updatedAt:
                        true,
                },
            });

        if (!admin) {
            throw new ApiError(
                404,
                "Admin not found"
            );
        }

        await cache.set(sessionKey, admin, 300);
        return admin;

        return admin;
    };

/**
 * =====================================================
 * UPDATE PROFILE
 * =====================================================
 */

export const updateProfile =
    async (
        adminId: string,
        data: any
    ) => {

        /**
         * CHECK MOBILE EXISTS IF CHANGING
         */

        if (data.mobile) {
            const existingAdmin =
                await prisma.admin.findFirst({
                    where: {
                        mobile:
                            data.mobile,

                        NOT: {
                            id:
                                adminId,
                        },
                    },
                });

            if (existingAdmin) {
                throw new ApiError(
                    400,
                    "Mobile already exists"
                );
            }
        }

        /**
         * BUILD UPDATE PAYLOAD
         */

        const updateData: any = {};
        if (data.ownerName !== undefined) updateData.ownerName = data.ownerName;
        if (data.mobile !== undefined) updateData.mobile = data.mobile;
        if (data.dairyName !== undefined) updateData.dairyName = data.dairyName;
        if (data.village !== undefined) updateData.village = data.village;
        if (data.taluka !== undefined) updateData.taluka = data.taluka;
        if (data.district !== undefined) updateData.district = data.district;
        if (data.state !== undefined) updateData.state = data.state;
        if (data.collectionType !== undefined) updateData.collectionType = data.collectionType;
        if (data.milkType !== undefined) updateData.milkType = data.milkType;
        if (data.collectionShift !== undefined) updateData.collectionShift = data.collectionShift;
        if (data.morningShiftStart !== undefined) updateData.morningShiftStart = data.morningShiftStart;
        if (data.morningShiftEnd !== undefined) updateData.morningShiftEnd = data.morningShiftEnd;
        if (data.eveningShiftStart !== undefined) updateData.eveningShiftStart = data.eveningShiftStart;
        if (data.eveningShiftEnd !== undefined) updateData.eveningShiftEnd = data.eveningShiftEnd;
        if (data.paymentPeriod !== undefined) updateData.paymentPeriod = data.paymentPeriod;

        /**
         * UPDATE PROFILE
         */

        const updatedAdmin = await prisma.admin.update({
            where: {
                id: adminId,
            },

            data: updateData,

            select: {
                id: true,
                ownerName: true,
                mobile: true,
                dairyName: true,
                village: true,
                taluka: true,
                district: true,
                state: true,
                collectionType: true,
                milkType: true,
                collectionShift: true,
                morningShiftStart: true,
                morningShiftEnd: true,
                eveningShiftStart: true,
                eveningShiftEnd: true,
                paymentPeriod: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        // Invalidate cached session & login lookup so subsequent requests read the fresh profile
        await Promise.all([
            cache.del(cacheKeys.adminSession(adminId)),
            cache.del(cacheKeys.adminByMobile(updatedAdmin.mobile)),
        ]);

        return updatedAdmin;
    };

/**
 * =====================================================
 * UPDATE DAIRY INFO
 * =====================================================
 */

export const updateDairyInfo =
    async (
        adminId: string,
        data: any
    ) => {

        const updatedDairy = await prisma.admin.update({
            where: {
                id: adminId,
            },

            data: {
                dairyName:
                    data.dairyName,

                village:
                    data.village,

                taluka:
                    data.taluka,

                district:
                    data.district,

                state:
                    data.state,
            },

            select: {
                dairyName:
                    true,

                village:
                    true,

                taluka:
                    true,

                district:
                    true,

                state:
                    true,
            },
        });

        // Invalidate cached session & login lookup
        await Promise.all([
            cache.del(cacheKeys.adminSession(adminId)),
            cache.clearPattern("auth:admin:mobile:*"),
        ]);

        return updatedDairy;
    };

/**
 * =====================================================
 * UPDATE SETTINGS
 * =====================================================
 */

export const updateSettings =
    async (
        adminId: string,
        data: any
    ) => {

        const updatedSettings = await prisma.admin.update({
            where: {
                id: adminId,
            },

            data: {
                collectionType:
                    data.collectionType,

                milkType:
                    data.milkType,

                collectionShift:
                    data.collectionShift,

                ...(data.morningShiftStart !== undefined && { morningShiftStart: data.morningShiftStart }),
                ...(data.morningShiftEnd !== undefined && { morningShiftEnd: data.morningShiftEnd }),
                ...(data.eveningShiftStart !== undefined && { eveningShiftStart: data.eveningShiftStart }),
                ...(data.eveningShiftEnd !== undefined && { eveningShiftEnd: data.eveningShiftEnd }),

                paymentPeriod:
                    data.paymentPeriod,
            },

            select: {
                collectionType:
                    true,

                milkType:
                    true,

                collectionShift:
                    true,

                morningShiftStart:
                    true,

                morningShiftEnd:
                    true,

                eveningShiftStart:
                    true,

                eveningShiftEnd:
                    true,

                paymentPeriod:
                    true,
            },
        });

        // Invalidate cached session & login lookup
        await Promise.all([
            cache.del(cacheKeys.adminSession(adminId)),
            cache.clearPattern("auth:admin:mobile:*"),
        ]);

        return updatedSettings;
    };

/**
 * =====================================================
 * CHANGE PASSWORD
 * =====================================================
 */

export const changePassword =
    async (
        adminId: string,
        data: any
    ) => {

        const admin =
            await prisma.admin.findUnique({
                where: {
                    id: adminId,
                },
            });

        if (!admin) {
            throw new ApiError(
                404,
                "Admin not found"
            );
        }

        /**
         * CHECK OLD PASSWORD
         */

        const isPasswordCorrect =
            await bcrypt.compare(
                data.oldPassword,

                admin.password
            );

        if (!isPasswordCorrect) {
            throw new ApiError(
                400,
                "Old password is incorrect"
            );
        }

        /**
         * HASH NEW PASSWORD
         */

        const hashedPassword =
            await bcrypt.hash(
                data.newPassword,
                10
            );

        /**
         * UPDATE PASSWORD
         */

        await prisma.admin.update({
            where: {
                id: adminId,
            },

            data: {
                password:
                    hashedPassword,
            },
        });

        // Invalidate cached session & login lookup
        await Promise.all([
            cache.del(cacheKeys.adminSession(adminId)),
            cache.del(cacheKeys.adminByMobile(admin.mobile)),
        ]);

        return null;
    };

/**
 * =====================================================
 * DASHBOARD
 * =====================================================
 */

export const getDashboard =
    async (adminId: string) => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const [totalCustomers, todayEntries] = await Promise.all([
            prisma.customer.count({
                where: {
                    adminId,
                },
            }),
            prisma.milkEntry.findMany({
                where: {
                    customer: {
                        adminId,
                    },
                    date: {
                        gte: today,
                    },
                },
                select: {
                    quantity: true,
                    totalAmount: true,
                },
            }),
        ]);

        /**
         * CALCULATE TOTALS
         */

     const todayMilkCollection =
    todayEntries.reduce(
        (
            acc: number,

            item: {
                quantity: any;
            }
        ) =>
            acc + Number(item.quantity || 0),

        0
    );

       const todayAmount =
    todayEntries.reduce(
        (
            acc: number,

            item: {
                totalAmount:
                    any;
            }
        ) =>
            acc +
            Number(item.totalAmount || 0),

        0
    );

        return {
            totalCustomers,

            todayMilkCollection,

            todayAmount,
        };
    };