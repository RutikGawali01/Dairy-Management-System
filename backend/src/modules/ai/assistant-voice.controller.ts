import { Request, Response } from "express";
import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import logger from "../../config/logger.js";
import { assertValidAudioBuffer } from "./assistant-voice.middleware.js";

const ALLOWED_LANGUAGES = new Set(["en", "hi", "mr", "auto"]);

export const assistantVoiceController = {
  handleVoice: asyncHandler(async (req: Request, res: Response) => {
    const adminId = req.user?.id;
    if (!adminId) {
      throw new ApiError(401, "Unauthorized access", { code: "UNAUTHORIZED" });
    }

    const file = assertValidAudioBuffer(req.file);

    const rawLang = typeof req.body?.language === "string" ? req.body.language.trim().toLowerCase() : "";
    const language = rawLang && ALLOWED_LANGUAGES.has(rawLang) ? rawLang : undefined;
    const conversationId =
      typeof req.body?.conversationId === "string" && req.body.conversationId.trim()
        ? req.body.conversationId.trim()
        : undefined;
    const confirmed = req.body?.confirmed === "true" || req.body?.confirmed === true;

    const aiServiceBaseUrl = process.env.AI_SERVICE_URL || "http://localhost:8080";
    const aiServiceApiKey = process.env.AI_SERVICE_API_KEY || "";

    if (!aiServiceApiKey) {
      throw new ApiError(503, "AI voice service credentials are not configured", {
        code: "AI_SERVICE_UNCONFIGURED",
      });
    }

    const formData = new FormData();
    const audioBlob = new Blob([new Uint8Array(file.buffer)], {
      type: file.mimetype || "audio/webm",
    });
    formData.append("audio", audioBlob, file.originalname || "voice-input.webm");
    if (language && language !== "auto") {
      formData.append("language", language);
    }
    if (conversationId) {
      formData.append("conversationId", conversationId);
    }
    formData.append("confirmed", String(confirmed));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35000);

    let aiResponse: globalThis.Response;
    try {
      aiResponse = await fetch(`${aiServiceBaseUrl}/api/assistant/voice`, {
        method: "POST",
        headers: {
          "X-API-KEY": aiServiceApiKey,
          "X-DAIRY-ID": adminId,
          "X-USER-ID": adminId,
        },
        body: formData,
        signal: controller.signal,
      });
    } catch (err: any) {
      logger.error("Failed to reach Spring Boot AI voice endpoint", {
        adminId,
        error: err?.name === "AbortError" ? "TIMEOUT" : err?.message,
      });
      throw new ApiError(503, "AI voice service is temporarily unavailable", {
        code: "AI_VOICE_UNAVAILABLE",
      });
    } finally {
      clearTimeout(timeout);
    }

    const text = await aiResponse.text();
    let parsed: any = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { detail: text };
    }

    if (!aiResponse.ok) {
      throw new ApiError(
        aiResponse.status,
        parsed?.detail || parsed?.message || "Voice transcription failed",
        { code: "AI_VOICE_ERROR" }
      );
    }

    logger.info("AI voice request processed", {
      adminId,
      language: parsed?.detectedLanguage,
      status: parsed?.status,
      confirmationRequired: Boolean(parsed?.confirmationRequired),
    });

    res.status(200).json(new ApiResponse(200, "Voice command processed", parsed));
  }),

  handleSpeech: asyncHandler(async (req: Request, res: Response) => {
    const adminId = req.user?.id;
    if (!adminId) {
      throw new ApiError(401, "Unauthorized access", { code: "UNAUTHORIZED" });
    }

    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text) {
      throw new ApiError(400, "Speech text is required", { code: "MISSING_SPEECH_TEXT" });
    }
    if (text.length > 4000) {
      throw new ApiError(400, "Speech text exceeds maximum length of 4000 characters", {
        code: "SPEECH_TEXT_TOO_LONG",
      });
    }

    const rawLang = typeof req.body?.language === "string" ? req.body.language.trim().toLowerCase() : "en";
    const language = ALLOWED_LANGUAGES.has(rawLang) ? rawLang : "en";
    const voice = typeof req.body?.voice === "string" && req.body.voice.trim()
      ? req.body.voice.trim()
      : "default";

    const aiServiceBaseUrl = process.env.AI_SERVICE_URL || "http://localhost:8080";
    const aiServiceApiKey = process.env.AI_SERVICE_API_KEY || "";
    if (!aiServiceApiKey) {
      throw new ApiError(503, "AI speech service credentials are not configured", {
        code: "AI_SERVICE_UNCONFIGURED",
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let aiResponse: globalThis.Response;
    try {
      aiResponse = await fetch(`${aiServiceBaseUrl}/api/assistant/speech`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": aiServiceApiKey,
          "X-DAIRY-ID": adminId,
          "X-USER-ID": adminId,
        },
        body: JSON.stringify({ text, language, voice }),
        signal: controller.signal,
      });
    } catch (err: any) {
      logger.error("Failed to reach Spring Boot AI speech endpoint", {
        adminId,
        error: err?.name === "AbortError" ? "TIMEOUT" : err?.message,
      });
      throw new ApiError(503, "Text-to-Speech service is temporarily unavailable", {
        code: "AI_SPEECH_UNAVAILABLE",
      });
    } finally {
      clearTimeout(timeout);
    }

    const raw = await aiResponse.text();
    let parsed: any = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = { detail: raw };
    }

    if (!aiResponse.ok) {
      throw new ApiError(
        aiResponse.status,
        parsed?.detail || parsed?.message || "Speech generation failed",
        { code: "AI_SPEECH_ERROR" }
      );
    }

    res.status(200).json(new ApiResponse(200, "Speech generated", parsed));
  }),

  streamSpeechAudio: asyncHandler(async (req: Request, res: Response) => {
    const adminId = req.user?.id;
    if (!adminId) {
      throw new ApiError(401, "Unauthorized access", { code: "UNAUTHORIZED" });
    }

    const audioId = String(req.params.audioId || "").trim();
    if (!audioId || !/^[a-zA-Z0-9-]+$/.test(audioId)) {
      throw new ApiError(400, "Invalid audio identifier", { code: "INVALID_AUDIO_ID" });
    }

    const aiServiceBaseUrl = process.env.AI_SERVICE_URL || "http://localhost:8080";
    const aiServiceApiKey = process.env.AI_SERVICE_API_KEY || "";
    if (!aiServiceApiKey) {
      throw new ApiError(503, "AI speech service credentials are not configured", {
        code: "AI_SERVICE_UNCONFIGURED",
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let aiResponse: globalThis.Response;
    try {
      aiResponse = await fetch(`${aiServiceBaseUrl}/api/assistant/speech/audio/${audioId}`, {
        method: "GET",
        headers: {
          "X-API-KEY": aiServiceApiKey,
          "X-DAIRY-ID": adminId,
          "X-USER-ID": adminId,
        },
        signal: controller.signal,
      });
    } catch {
      throw new ApiError(503, "Audio stream temporarily unavailable", {
        code: "AI_AUDIO_UNAVAILABLE",
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!aiResponse.ok) {
      throw new ApiError(aiResponse.status, "Audio clip not found or expired", {
        code: "AI_AUDIO_NOT_FOUND",
      });
    }

    const arrayBuffer = await aiResponse.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Cache-Control", "private, no-store");
    res.status(200).send(buffer);
  }),
};

