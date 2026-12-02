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
};

