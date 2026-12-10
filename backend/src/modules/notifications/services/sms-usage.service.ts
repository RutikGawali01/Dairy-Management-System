import { SmsReservationStatus, type Prisma, type PrismaClient } from "@prisma/client";
import crypto from "node:crypto";
import { getIstStartOfDay } from "../../rateChart/utils/dateUtils.js";

export interface ReserveQuotaInput {
  adminId: string;
  gatewayDeviceId: string;
  simSlot: number;
  usageDate: Date;
  requiredSegments: number;
  configuredLimit: number;
  attemptId?: string;
}

export interface ReserveQuotaResult {
  allowed: boolean;
  alreadyReserved?: boolean;
  exceedsConfiguredLimit?: boolean;
  effectiveLimit: number;
  submittedSegments: number;
  reservedSegments: number;
  remainingEstimatedAllowance: number;
  reason?: string;
}

export interface SmsUsageSummary {
  adminId: string;
  gatewayDeviceId: string;
  simSlot: number;
  usageDate: string;
  nextResetAt: string;
  configuredDailyLimit: number;
  reservedSegments: number;
  submittedSegments: number;
  remainingEstimatedAllowance: number;
  failedTransmissions: number;
  uncertainTransmissions: number;
  gatewayAvailable: boolean;
  isEstimated: true;
}

/**
 * Authoritative PostgreSQL SMS usage & atomic quota reservation service.
 * Tracks usage per (adminId, gatewayDeviceId, simSlot, usageDate) in IST.
 * Note: Calculated segments and limits represent application-level estimates,
 * not authoritative carrier/SIM billing balances.
 */
export class SmsUsageService {
  constructor(private readonly prisma: PrismaClient) {}

  async reserveQuotaInTx(
    tx: Prisma.TransactionClient,
    input: ReserveQuotaInput
  ): Promise<ReserveQuotaResult> {
    const {
      adminId,
      gatewayDeviceId,
      simSlot,
      usageDate,
      requiredSegments,
      configuredLimit,
      attemptId,
    } = input;

    if (attemptId) {
      const existingAttempt = await tx.notificationAttempt.findUnique({
        where: { id: attemptId },
        select: {
          reservationStatus: true,
          reservedSegments: true,
        },
      });
      if (
        existingAttempt?.reservationStatus === SmsReservationStatus.RESERVED ||
        existingAttempt?.reservationStatus === SmsReservationStatus.COMMITTED
      ) {
        return {
          allowed: true,
          alreadyReserved: true,
          effectiveLimit: configuredLimit,
          submittedSegments: 0,
          reservedSegments: existingAttempt.reservedSegments,
          remainingEstimatedAllowance: Math.max(0, configuredLimit),
        };
      }
    }

    const usageDateIso = usageDate.toISOString().slice(0, 10);
    const rowId = `usage_${crypto.randomUUID()}`;
    await tx.$executeRaw`
      INSERT INTO "sms_usage" (
        "id", "adminId", "gatewayDeviceId", "simSlot", "usageDate",
        "segmentCount", "reservedSegments", "failedTransmissions", "uncertainTransmissions",
        "dailyLimitSnapshot", "createdAt", "updatedAt"
      )
      VALUES (
        ${rowId}, ${adminId}, ${gatewayDeviceId}, ${simSlot}, ${usageDateIso}::date,
        0, 0, 0, 0,
        ${configuredLimit}, NOW(), NOW()
      )
      ON CONFLICT ("adminId", "gatewayDeviceId", "simSlot", "usageDate") DO NOTHING
    `;

    const lockedRows = await tx.$queryRaw<
      Array<{
        id: string;
        segmentCount: number;
        reservedSegments: number;
      }>
    >`
      SELECT "id", "segmentCount", "reservedSegments"
      FROM "sms_usage"
      WHERE "adminId" = ${adminId}
        AND "gatewayDeviceId" = ${gatewayDeviceId}
        AND "simSlot" = ${simSlot}
        AND "usageDate" = ${usageDateIso}::date
      FOR UPDATE
    `;

    const usageRow = lockedRows[0];
    if (!usageRow) {
      throw new Error("Failed to acquire lock on sms_usage row");
    }
    const submitted = usageRow.segmentCount;
    const reserved = usageRow.reservedSegments;
    const totalCommittedOrReserved = submitted + reserved;
    const remaining = Math.max(0, configuredLimit - totalCommittedOrReserved);

    if (requiredSegments > configuredLimit) {
      return {
        allowed: false,
        exceedsConfiguredLimit: true,
        effectiveLimit: configuredLimit,
        submittedSegments: submitted,
        reservedSegments: reserved,
        remainingEstimatedAllowance: remaining,
        reason: `Message requires ${requiredSegments} segments which exceeds configured daily limit (${configuredLimit})`,
      };
    }

    if (totalCommittedOrReserved + requiredSegments > configuredLimit) {
      return {
        allowed: false,
        effectiveLimit: configuredLimit,
        submittedSegments: submitted,
        reservedSegments: reserved,
        remainingEstimatedAllowance: remaining,
        reason: `Daily SMS segment limit exceeded (submitted=${submitted}, reserved=${reserved}, required=${requiredSegments}, limit=${configuredLimit})`,
      };
    }

    await tx.smsUsage.update({
      where: { id: usageRow.id },
      data: {
        reservedSegments: { increment: requiredSegments },
        dailyLimitSnapshot: configuredLimit,
      },
    });

    if (attemptId) {
      await tx.notificationAttempt.update({
        where: { id: attemptId },
        data: {
          simSlot,
          reservedSegments: requiredSegments,
          reservationStatus: SmsReservationStatus.RESERVED,
        },
      });
    }

    return {
      allowed: true,
      effectiveLimit: configuredLimit,
      submittedSegments: submitted,
      reservedSegments: reserved + requiredSegments,
      remainingEstimatedAllowance: Math.max(0, remaining - requiredSegments),
    };
  }

  async commitReservationInTx(
    tx: Prisma.TransactionClient,
    params: {
      attemptId: string;
      usageDate?: Date;
      fallbackSegments?: number;
      fallbackAdminId?: string;
      fallbackGatewayDeviceId?: string;
      fallbackSimSlot?: number;
    }
  ): Promise<void> {
    const attempt = await tx.notificationAttempt.findUnique({
      where: { id: params.attemptId },
      select: {
        id: true,
        adminId: true,
        gatewayDeviceId: true,
        simSlot: true,
        reservedSegments: true,
        reservationStatus: true,
        startedAt: true,
      },
    });
    if (!attempt) return;

    if (attempt.reservationStatus === SmsReservationStatus.COMMITTED) {
      return;
    }

    const gwId = attempt.gatewayDeviceId ?? params.fallbackGatewayDeviceId;
    if (!gwId) return;

    const simSlot = attempt.simSlot ?? params.fallbackSimSlot ?? 1;
    // Settle against the IST date when the reservation was created (safe across IST midnight)
    const usageDate = getIstStartOfDay(attempt.startedAt);
    const segments =
      attempt.reservedSegments > 0
        ? attempt.reservedSegments
        : params.fallbackSegments ?? 0;

    const wasReserved =
      attempt.reservationStatus === SmsReservationStatus.RESERVED ||
      attempt.reservationStatus === SmsReservationStatus.UNCERTAIN;
    const wasUncertain =
      attempt.reservationStatus === SmsReservationStatus.UNCERTAIN;

    const usage = await tx.smsUsage.findUnique({
      where: {
        adminId_gatewayDeviceId_simSlot_usageDate: {
          adminId: attempt.adminId,
          gatewayDeviceId: gwId,
          simSlot,
          usageDate,
        },
      },
      select: { reservedSegments: true, uncertainTransmissions: true },
    });

    if (usage) {
      const nextReserved = wasReserved
        ? Math.max(0, usage.reservedSegments - attempt.reservedSegments)
        : usage.reservedSegments;
      const nextUncertain = wasUncertain
        ? Math.max(0, usage.uncertainTransmissions - 1)
        : usage.uncertainTransmissions;

      await tx.smsUsage.update({
        where: {
          adminId_gatewayDeviceId_simSlot_usageDate: {
            adminId: attempt.adminId,
            gatewayDeviceId: gwId,
            simSlot,
            usageDate,
          },
        },
        data: {
          reservedSegments: nextReserved,
          uncertainTransmissions: nextUncertain,
          segmentCount: { increment: segments },
        },
      });
    } else if (segments > 0) {
      await tx.smsUsage.create({
        data: {
          adminId: attempt.adminId,
          gatewayDeviceId: gwId,
          simSlot,
          usageDate,
          segmentCount: segments,
        },
      });
    }

    await tx.notificationAttempt.update({
      where: { id: attempt.id },
      data: { reservationStatus: SmsReservationStatus.COMMITTED },
    });
  }

  async releaseReservationInTx(
    tx: Prisma.TransactionClient,
    params: {
      attemptId: string;
      usageDate?: Date;
      countAsFailure?: boolean;
    }
  ): Promise<void> {
    const attempt = await tx.notificationAttempt.findUnique({
      where: { id: params.attemptId },
      select: {
        id: true,
        adminId: true,
        gatewayDeviceId: true,
        simSlot: true,
        reservedSegments: true,
        reservationStatus: true,
        startedAt: true,
      },
    });
    if (!attempt || !attempt.gatewayDeviceId) return;
    if (
      attempt.reservationStatus !== SmsReservationStatus.RESERVED &&
      attempt.reservationStatus !== SmsReservationStatus.UNCERTAIN
    ) {
      return;
    }

    const usageDate = getIstStartOfDay(attempt.startedAt);
    const wasUncertain =
      attempt.reservationStatus === SmsReservationStatus.UNCERTAIN;

    const usage = await tx.smsUsage.findUnique({
      where: {
        adminId_gatewayDeviceId_simSlot_usageDate: {
          adminId: attempt.adminId,
          gatewayDeviceId: attempt.gatewayDeviceId,
          simSlot: attempt.simSlot,
          usageDate,
        },
      },
      select: { reservedSegments: true, uncertainTransmissions: true },
    });

    if (usage) {
      await tx.smsUsage.update({
        where: {
          adminId_gatewayDeviceId_simSlot_usageDate: {
            adminId: attempt.adminId,
            gatewayDeviceId: attempt.gatewayDeviceId,
            simSlot: attempt.simSlot,
            usageDate,
          },
        },
        data: {
          reservedSegments: Math.max(
            0,
            usage.reservedSegments - attempt.reservedSegments
          ),
          uncertainTransmissions: wasUncertain
            ? Math.max(0, usage.uncertainTransmissions - 1)
            : usage.uncertainTransmissions,
          failedTransmissions: params.countAsFailure
            ? { increment: 1 }
            : undefined,
        },
      });
    }

    await tx.notificationAttempt.update({
      where: { id: attempt.id },
      data: { reservationStatus: SmsReservationStatus.RELEASED },
    });
  }

  async markReservationUncertainInTx(
    tx: Prisma.TransactionClient,
    params: { attemptId: string; usageDate?: Date }
  ): Promise<void> {
    const attempt = await tx.notificationAttempt.findUnique({
      where: { id: params.attemptId },
      select: {
        id: true,
        adminId: true,
        gatewayDeviceId: true,
        simSlot: true,
        reservationStatus: true,
        startedAt: true,
      },
    });
    if (!attempt || !attempt.gatewayDeviceId) return;
    if (attempt.reservationStatus !== SmsReservationStatus.RESERVED) {
      return;
    }

    const usageDate = getIstStartOfDay(attempt.startedAt);
    await tx.smsUsage.updateMany({
      where: {
        adminId: attempt.adminId,
        gatewayDeviceId: attempt.gatewayDeviceId,
        simSlot: attempt.simSlot,
        usageDate,
      },
      data: {
        uncertainTransmissions: { increment: 1 },
      },
    });

    await tx.notificationAttempt.update({
      where: { id: attempt.id },
      data: { reservationStatus: SmsReservationStatus.UNCERTAIN },
    });
  }

  async getUsageSummary(params: {
    adminId: string;
    gatewayDeviceId: string;
    simSlot?: number;
    now?: Date;
    defaultLimit?: number;
  }): Promise<SmsUsageSummary> {
    const now = params.now ?? new Date();
    const usageDate = getIstStartOfDay(now);
    const nextResetAt = new Date(usageDate.getTime() + 24 * 60 * 60 * 1000);

    const device = await this.prisma.smsGatewayDevice.findUnique({
      where: {
        adminId_id: { adminId: params.adminId, id: params.gatewayDeviceId },
      },
      select: { isActive: true, simSlot: true, dailySegmentLimit: true },
    });

    const simSlot = params.simSlot ?? device?.simSlot ?? 1;
    const configuredDailyLimit =
      device?.dailySegmentLimit ?? params.defaultLimit ?? 100;

    const usage = await this.prisma.smsUsage.findUnique({
      where: {
        adminId_gatewayDeviceId_simSlot_usageDate: {
          adminId: params.adminId,
          gatewayDeviceId: params.gatewayDeviceId,
          simSlot,
          usageDate,
        },
      },
    });

    const reservedSegments = usage?.reservedSegments ?? 0;
    const submittedSegments = usage?.segmentCount ?? 0;

    return {
      adminId: params.adminId,
      gatewayDeviceId: params.gatewayDeviceId,
      simSlot,
      usageDate: usageDate.toISOString().slice(0, 10),
      nextResetAt: nextResetAt.toISOString(),
      configuredDailyLimit,
      reservedSegments,
      submittedSegments,
      remainingEstimatedAllowance: Math.max(
        0,
        configuredDailyLimit - (submittedSegments + reservedSegments)
      ),
      failedTransmissions: usage?.failedTransmissions ?? 0,
      uncertainTransmissions: usage?.uncertainTransmissions ?? 0,
      gatewayAvailable: Boolean(device?.isActive),
      isEstimated: true,
    };
  }
}

