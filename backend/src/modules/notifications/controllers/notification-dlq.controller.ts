import type { Request, Response } from "express";
import { prisma } from "../../../db/index.js";
import ApiResponse from "../../../utils/ApiResponse.js";
import asyncHandler from "../../../utils/asyncHandler.js";
import { BullMqSmsNotificationProducer } from "../queues/sms-notification.queue.js";
import { DlqRecoveryService } from "../services/dlq-recovery.service.js";

let sharedProducer: BullMqSmsNotificationProducer | null = null;

function getDlqRecoveryService(): DlqRecoveryService {
  if (!sharedProducer) {
    sharedProducer = new BullMqSmsNotificationProducer();
  }
  return new DlqRecoveryService(prisma, sharedProducer);
}

export const listFailedNotificationsHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const adminId = req.user!.id as string;
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const data = await getDlqRecoveryService().listFailuresAndAlerts(
      adminId,
      Number.isFinite(limit) ? limit : 50
    );
    return res
      .status(200)
      .json(new ApiResponse(200, "Failed notifications fetched", data));
  }
);

export const retryFailedNotificationHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const adminId = req.user!.id as string;
    const actorRole = req.user?.role as string | undefined;
    const notificationId = String(req.params.notificationId);

    const result = await getDlqRecoveryService().retryFailedNotification({
      adminId,
      actorRole,
      notificationId,
    });

    return res
      .status(200)
      .json(new ApiResponse(200, "Manual retry scheduled", result));
  }
);

export const dismissFailedNotificationHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const adminId = req.user!.id as string;
    const actorRole = req.user?.role as string | undefined;
    const notificationId = String(req.params.notificationId);

    const result = await getDlqRecoveryService().dismissFailedNotification({
      adminId,
      actorRole,
      notificationId,
    });

    return res
      .status(200)
      .json(new ApiResponse(200, "Notification dismissed", result));
  }
);

