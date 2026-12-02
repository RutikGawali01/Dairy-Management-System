import multer from "multer";
import rateLimit from "express-rate-limit";
import ApiError from "../../utils/ApiError.js";

export const MAX_VOICE_FILE_BYTES = Number(process.env.VOICE_MAX_FILE_BYTES) || 10 * 1024 * 1024;

export const voiceUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: {
    success: false,
    message: "Too many voice upload requests. Please wait a few minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const voiceAudioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_VOICE_FILE_BYTES,
    files: 1,
  },
});

export function hasValidAudioSignature(buf: Buffer): boolean {
  if (!buf || buf.length < 4) {
    return false;
  }
  // WebM / Matroska
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return true;
  }
  // OGG ("OggS")
  if (buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) {
    return true;
  }
  // WAV ("RIFF....WAVE")
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x41 && buf[10] === 0x56 && buf[11] === 0x45
  ) {
    return true;
  }
  // MP3 ("ID3" or MPEG frame sync)
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    return true;
  }
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) {
    return true;
  }
  // MP4 / M4A ("ftyp" at offset 4)
  if (
    buf.length >= 8 &&
    buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70
  ) {
    return true;
  }
  return false;
}

export function assertValidAudioBuffer(file?: Express.Multer.File): Express.Multer.File {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new ApiError(400, "Audio file is required", { code: "MISSING_AUDIO" });
  }
  if (file.buffer.length > MAX_VOICE_FILE_BYTES) {
    throw new ApiError(413, "Audio file exceeds maximum allowed size", {
      code: "AUDIO_TOO_LARGE",
    });
  }
  if (!hasValidAudioSignature(file.buffer)) {
    throw new ApiError(415, "Unsupported audio format. Supported: WebM, OGG, WAV, MP3, M4A", {
      code: "UNSUPPORTED_AUDIO_FORMAT",
    });
  }
  return file;
}

