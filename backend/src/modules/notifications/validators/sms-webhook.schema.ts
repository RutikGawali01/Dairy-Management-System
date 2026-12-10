import { z } from "zod";

export const smsGatewayWebhookEventEnum = z.enum([
  "sms:sent",
  "sms:delivered",
  "sms:failed",
  "sms:received",
  "system:ping",
]);

export type SmsGatewayWebhookEventType = z.infer<
  typeof smsGatewayWebhookEventEnum
>;

export const smsGatewayWebhookPayloadSchema = z
  .object({
    id: z.string().trim().min(1).max(128),
    webhookId: z.string().trim().min(1).max(128).optional(),
    deviceId: z.string().trim().min(1).max(128),
    event: smsGatewayWebhookEventEnum,
    payload: z.object({
      messageId: z.string().trim().min(1).max(128).optional(),
      phoneNumber: z.string().trim().max(32).optional(),
      recipient: z.string().trim().max(32).optional(),
      sender: z.string().trim().max(32).optional(),
      simNumber: z.number().int().min(1).max(2).nullable().optional(),
      partsCount: z.number().int().min(1).max(50).optional(),
      reason: z.string().max(500).optional(),
      sentAt: z.string().datetime({ offset: true }).optional(),
      deliveredAt: z.string().datetime({ offset: true }).optional(),
      failedAt: z.string().datetime({ offset: true }).optional(),
      receivedAt: z.string().datetime({ offset: true }).optional(),
    }),
  })
  .superRefine((data, ctx) => {
    const isOutboundStatusEvent =
      data.event === "sms:sent" ||
      data.event === "sms:delivered" ||
      data.event === "sms:failed";

    if (isOutboundStatusEvent && !data.payload.messageId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["payload", "messageId"],
        message: "payload.messageId is required for outbound SMS status events",
      });
    }
  });

export type SmsGatewayWebhookPayload = z.infer<
  typeof smsGatewayWebhookPayloadSchema
>;

