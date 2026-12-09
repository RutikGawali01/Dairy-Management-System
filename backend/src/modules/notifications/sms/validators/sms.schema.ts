import { z } from "zod";
import { SmsError } from "../errors/sms.errors.js";
import type { SmsEncoding } from "../types/sms.types.js";

// Standard GSM 03.38 basic character set + common extension characters
const GSM7_REGEX =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\x1BÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

const E164_INDIA_MOBILE_REGEX = /^\+91[6-9]\d{9}$/;
const E164_GENERAL_REGEX = /^\+[1-9]\d{7,14}$/;

/**
 * Normalizes Indian phone numbers (10-digit, 0-prefixed, 91-prefixed, +91-prefixed)
 * to strict E.164 format (+91XXXXXXXXXX). Also accepts valid international E.164 numbers
 * when explicitly prefixed with '+'.
 */
export function normalizePhoneNumberToE164(rawPhone: string): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    throw new SmsError(400, "Phone number is required", {
      category: "INVALID_PHONE_NUMBER",
    });
  }

  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");

  if (!digits) {
    throw new SmsError(400, "Phone number must contain digits", {
      category: "INVALID_PHONE_NUMBER",
    });
  }

  // 10-digit Indian mobile number
  if (!hasPlus && digits.length === 10) {
    const candidate = `+91${digits}`;
    if (E164_INDIA_MOBILE_REGEX.test(candidate)) {
      return candidate;
    }
    throw new SmsError(400, "Invalid Indian mobile number", {
      category: "INVALID_PHONE_NUMBER",
    });
  }

  // 11-digit Indian mobile number with leading trunk 0
  if (!hasPlus && digits.length === 11 && digits.startsWith("0")) {
    const candidate = `+91${digits.slice(1)}`;
    if (E164_INDIA_MOBILE_REGEX.test(candidate)) {
      return candidate;
    }
    throw new SmsError(400, "Invalid Indian mobile number", {
      category: "INVALID_PHONE_NUMBER",
    });
  }

  // 12-digit Indian number starting with 91
  if (digits.length === 12 && digits.startsWith("91")) {
    const candidate = `+${digits}`;
    if (E164_INDIA_MOBILE_REGEX.test(candidate)) {
      return candidate;
    }
    throw new SmsError(400, "Invalid Indian mobile number", {
      category: "INVALID_PHONE_NUMBER",
    });
  }

  // Explicit international E.164
  if (hasPlus) {
    const candidate = `+${digits}`;
    if (E164_GENERAL_REGEX.test(candidate)) {
      return candidate;
    }
  }

  throw new SmsError(400, "Invalid phone number format; expected E.164 or 10-digit Indian mobile", {
    category: "INVALID_PHONE_NUMBER",
  });
}

/**
 * Masks a phone number for safe logging (e.g. +919876543210 -> +91******3210).
 */
export function maskPhoneNumber(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 4) return "****";
  if (clean.startsWith("+91") && clean.length === 13) {
    return `+91******${clean.slice(-4)}`;
  }
  return `${clean.slice(0, 3)}****${clean.slice(-4)}`;
}

/**
 * Analyzes SMS encoding (GSM-7 vs UCS-2) and calculates SMS segment count.
 * Marathi, Hindi, and other Devanagari/Unicode scripts require UCS-2 (70 chars single, 67 chars multipart).
 */
export function analyzeSmsEncoding(text: string): {
  encoding: SmsEncoding;
  length: number;
  segments: number;
} {
  const isGsm7 = GSM7_REGEX.test(text);
  const encoding: SmsEncoding = isGsm7 ? "GSM-7" : "UCS-2";
  const length = text.length;

  if (length === 0) {
    return { encoding, length: 0, segments: 0 };
  }

  const singleLimit = isGsm7 ? 160 : 70;
  const multiLimit = isGsm7 ? 153 : 67;
  const segments = length <= singleLimit ? 1 : Math.ceil(length / multiLimit);

  return { encoding, length, segments };
}

export const sendSmsSchema = z.object({
  to: z.string().trim().min(1, "Recipient phone number is required"),
  message: z
    .string()
    .trim()
    .min(1, "SMS message content cannot be empty")
    .max(1600, "SMS message exceeds maximum allowed length of 1600 characters"),
  correlationId: z.string().trim().min(1).max(64).optional(),
  simNumber: z.number().int().min(1).max(2).optional(),
  ttlSeconds: z.number().int().min(60).max(86400).optional(),
  withDeliveryReport: z.boolean().optional(),
  deviceId: z.string().trim().min(1).max(128).optional(),
});

export const smsMessageIdSchema = z
  .string()
  .trim()
  .min(1, "Message ID is required")
  .max(128, "Message ID is too long");

