import type {
  SmsSegmentAnalysis,
  SmsTemplateEncoding,
} from "../types/notification-template.types.js";

// GSM 03.38 Basic Character Set (each counts as 1 septet)
const GSM7_BASIC_CHARS = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà".split(
    ""
  )
);

// GSM 03.38 Extension Table (each counts as 2 septets: escape 0x1B + char)
const GSM7_EXTENSION_CHARS = new Set("^{}\\[~]|€".split(""));

export const GSM7_SINGLE_LIMIT = 160;
export const GSM7_MULTIPART_LIMIT = 153;
export const UCS2_SINGLE_LIMIT = 70;
export const UCS2_MULTIPART_LIMIT = 67;

/**
 * Calculates SMS encoding (GSM_7 vs UCS_2) and estimated segment count
 * following standard GSM 03.38 and UCS-2 (UTF-16 code unit) rules.
 *
 * Note: Calculated segment counts are estimates based on standard SMS rules;
 * actual carrier/gateway/device segmentation may vary.
 */
export function calculateSmsSegments(message: string): SmsSegmentAnalysis {
  if (!message || message.length === 0) {
    return {
      encoding: "GSM_7",
      characterCount: 0,
      segmentCount: 0,
      singleSegmentLimit: GSM7_SINGLE_LIMIT,
      multipartSegmentLimit: GSM7_MULTIPART_LIMIT,
      exceedsSingleSegment: false,
      exceedsPreferredBudget: false,
    };
  }

  let isGsm7 = true;
  let gsm7Septets = 0;

  for (const ch of message) {
    if (GSM7_BASIC_CHARS.has(ch)) {
      gsm7Septets += 1;
    } else if (GSM7_EXTENSION_CHARS.has(ch)) {
      gsm7Septets += 2;
    } else {
      isGsm7 = false;
      break;
    }
  }

  const encoding: SmsTemplateEncoding = isGsm7 ? "GSM_7" : "UCS_2";
  // For UCS-2, SMS uses UTF-16 code units (message.length), so surrogate pairs count as 2 code units.
  const characterCount = isGsm7 ? gsm7Septets : message.length;
  const singleSegmentLimit = isGsm7 ? GSM7_SINGLE_LIMIT : UCS2_SINGLE_LIMIT;
  const multipartSegmentLimit = isGsm7
    ? GSM7_MULTIPART_LIMIT
    : UCS2_MULTIPART_LIMIT;

  const segmentCount =
    characterCount <= singleSegmentLimit
      ? 1
      : Math.ceil(characterCount / multipartSegmentLimit);

  const preferredMaxSegments = isGsm7 ? 1 : 2;

  return {
    encoding,
    characterCount,
    segmentCount,
    singleSegmentLimit,
    multipartSegmentLimit,
    exceedsSingleSegment: segmentCount > 1,
    exceedsPreferredBudget: segmentCount > preferredMaxSegments,
  };
}

