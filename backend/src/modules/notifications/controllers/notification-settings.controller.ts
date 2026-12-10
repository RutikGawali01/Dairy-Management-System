import type { Request, Response } from "express";
import { prisma } from "../../../db/index.js";
import ApiResponse from "../../../utils/ApiResponse.js";
import asyncHandler from "../../../utils/asyncHandler.js";
import { NotificationSettingsService } from "../services/notification-settings.service.js";

const settingsService = new NotificationSettingsService(prisma);

export const getDairyNotificationSettingsHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const adminId = req.user!.id as string;
    const actorRole = req.user?.role as string | undefined;

    const data = await settingsService.getDairyNotificationSettings(
      adminId,
      actorRole
    );

    return res
      .status(200)
      .json(new ApiResponse(200, "Notification settings fetched", data));
  }
);

export const updateDairyNotificationSettingsHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const adminId = req.user!.id as string;
    const actorRole = req.user?.role as string | undefined;

    const data = await settingsService.updateDairyNotificationSettings(
      adminId,
      req.body,
      actorRole
    );

    return res
      .status(200)
      .json(new ApiResponse(200, "Notification settings updated", data));
  }
);

export const getCustomerNotificationPreferenceHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const adminId = req.user!.id as string;
    const actorRole = req.user?.role as string | undefined;
    const customerId = String(req.params.customerId);

    const data = await settingsService.getCustomerNotificationPreference(
      adminId,
      customerId,
      actorRole
    );

    return res
      .status(200)
      .json(new ApiResponse(200, "Customer notification preference fetched", data));
  }
);

export const upsertCustomerNotificationPreferenceHandler = asyncHandler(
  async (req: Request, res: Response) => {
    const adminId = req.user!.id as string;
    const actorRole = req.user?.role as string | undefined;
    const customerId = String(req.params.customerId);

    const data = await settingsService.upsertCustomerNotificationPreference(
      adminId,
      customerId,
      req.body,
      actorRole
    );

    return res
      .status(200)
      .json(new ApiResponse(200, "Customer notification preference updated", data));
  }
);

