import type { NextFunction, Request, Response } from "express";
import prisma from "../../../db/index.js";
import ApiError from "../../../utils/ApiError.js";
import { BullMqSmsNotificationProducer } from "../queues/sms-notification.queue.js";
import { SmsGatewayWebhookService } from "../services/sms-gateway-webhook.service.js";

const webhookProducer = new BullMqSmsNotificationProducer();
const webhookService = new SmsGatewayWebhookService({
  prisma,
  producer: webhookProducer,
});

export const handleSmsGatewayWebhook = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : typeof req.body === "string"
        ? Buffer.from(req.body, "utf8")
        : null;

    if (!rawBody) {
      throw new ApiError(400, "Raw JSON body is required for webhook verification", {
        code: "WEBHOOK_RAW_BODY_MISSING",
      });
    }

    const signatureHeader = req.header("x-signature") ?? undefined;
    const timestampHeader = req.header("x-timestamp") ?? undefined;

    const result = await webhookService.handleWebhook({
      rawBody,
      signatureHeader,
      timestampHeader,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
};

