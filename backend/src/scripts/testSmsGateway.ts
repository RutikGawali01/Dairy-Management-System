import "dotenv/config";
import crypto from "crypto";
import { loadSmsConfig } from "../modules/notifications/sms/config/sms.config.js";
import { SmsService } from "../modules/notifications/sms/services/sms.service.js";
import {
  maskPhoneNumber,
  normalizePhoneNumberToE164,
} from "../modules/notifications/sms/validators/sms.schema.js";

const SAMPLE_MESSAGES: Record<string, string> = {
  en: "DairyFlow: Your morning milk collection has been recorded successfully.",
  mr: "डेअरीफ्लो: तुमचे सकाळचे दूध संकलन यशस्वीरीत्या नोंदवले आहे.",
  hi: "डेयरीफ्लो: आपका सुबह का दूध संग्रह सफलतापूर्वक दर्ज किया गया है।",
};

function parseCliArg(flag: string): string | undefined {
  const prefix = `--${flag}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}

async function main(): Promise<void> {
  console.log("=== DairyFlow Android SMS Gateway Test CLI ===");

  let config;
  try {
    config = loadSmsConfig();
  } catch (err: any) {
    console.error("Configuration validation failed:", err?.message || String(err));
    process.exit(1);
  }

  if (!config.enabled) {
    console.log(
      "SMS_ENABLED is false. Set SMS_ENABLED=true and configure SMS_GATEWAY_* and SMS_TEST_RECIPIENT in backend/.env to run a live gateway test."
    );
    process.exit(0);
  }

  const rawRecipient = parseCliArg("to") || config.testRecipient;
  if (!rawRecipient) {
    console.error(
      "Missing test recipient. Set SMS_TEST_RECIPIENT in backend/.env or pass --to=+91XXXXXXXXXX"
    );
    process.exit(1);
  }

  let recipient: string;
  try {
    recipient = normalizePhoneNumberToE164(rawRecipient);
  } catch (err: any) {
    console.error("Invalid test recipient:", err?.message || String(err));
    process.exit(1);
  }

  const lang = (parseCliArg("lang") || "en").toLowerCase();
  const message =
    parseCliArg("message") || SAMPLE_MESSAGES[lang] || SAMPLE_MESSAGES.en;

  const correlationId = `cli-${crypto.randomUUID().slice(0, 12)}`;
  const smsService = new SmsService(config);

  console.log("Configuration:", {
    provider: config.provider,
    mode: config.mode,
    baseUrl: config.baseUrl,
    timeoutMs: config.timeoutMs,
    recipient: maskPhoneNumber(recipient),
    lang,
    correlationId,
  });

  console.log("\n1. Checking gateway health...");
  const health = await smsService.checkGatewayHealth();
  console.log("Health result:", {
    reachable: health.reachable,
    status: health.status,
    latencyMs: health.latencyMs,
  });

  console.log("\n2. Sending controlled test SMS...");
  try {
    const result = await smsService.sendSms({
      to: recipient,
      message,
      correlationId,
      withDeliveryReport: true,
    });

    console.log("Sanitized send result:", {
      success: result.success,
      provider: result.provider,
      providerMessageId: result.providerMessageId,
      correlationId: result.correlationId,
      recipient: maskPhoneNumber(result.recipient),
      status: result.status,
      rawState: result.rawState,
      encoding: result.encoding,
      segments: result.segments,
      timestamp: result.timestamp,
    });

    if (result.providerMessageId) {
      console.log("\n3. Waiting 2s and retrieving message status...");
      await new Promise((r) => setTimeout(r, 2000));
      const statusResult = await smsService.getMessageStatus(
        result.providerMessageId
      );
      console.log("Status result:", {
        providerMessageId: statusResult.providerMessageId,
        status: statusResult.status,
        rawState: statusResult.rawState,
        recipient: statusResult.recipient
          ? maskPhoneNumber(statusResult.recipient)
          : undefined,
        error: statusResult.error,
        updatedAt: statusResult.updatedAt,
      });
    }
  } catch (err: any) {
    console.error("SMS test failed:", {
      category: err?.category || "UNKNOWN_ERROR",
      classification: err?.classification,
      retryable: err?.retryable,
      statusCode: err?.statusCode,
      providerMessageId: err?.providerMessageId,
      message: err?.message || String(err),
    });
    process.exit(1);
  }
}

main();

