import express, { Router } from "express";
import rateLimit from "express-rate-limit";
import { handleSmsGatewayWebhook } from "../controllers/sms-gateway-webhook.controller.js";

const router = Router();

const smsWebhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many webhook requests",
  },
});

router.post(
  "/sms-gateway",
  smsWebhookLimiter,
  express.raw({ type: "application/json", limit: "64kb" }),
  handleSmsGatewayWebhook
);

export default router;

