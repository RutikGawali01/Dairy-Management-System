import { Request, Response } from "express";
import ApiError from "../../utils/ApiError.js";
import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import logger from "../../config/logger.js";
import { assertValidAudioBuffer } from "./assistant-voice.middleware.js";

const ALLOWED_LANGUAGES = new Set(["en", "hi", "mr", "auto"]);
const SAFE_RESOURCE_ID = /^[a-zA-Z0-9-]+$/;

function resolveTrustedIdentity(req: Request): {
  adminId: string;
  role: string;
  requestId: string;
  aiServiceBaseUrl: string;
  aiServiceApiKey: string;
} {
  const adminId = req.user?.id;
  if (!adminId) {
    throw new ApiError(401, "Unauthorized access", { code: "UNAUTHORIZED" });
  }
  // Server-derived role: Admin accounts own their dairy; never trust client X-USER-ROLE headers.
  const rawRole = (req.user as { role?: string } | undefined)?.role;
  const role = rawRole && typeof rawRole === "string" ? rawRole.trim().toUpperCase() : "OWNER";
  const requestId =
    (typeof req.headers["x-request-id"] === "string" && req.headers["x-request-id"].trim()) ||
    resRequestFallback(req);
  const aiServiceBaseUrl = process.env.AI_SERVICE_URL || "http://localhost:8080";
  const aiServiceApiKey = process.env.AI_SERVICE_API_KEY || "";

  if (!aiServiceApiKey) {
    throw new ApiError(503, "AI service credentials are not configured", {
      code: "AI_SERVICE_UNCONFIGURED",
    });
  }
  return { adminId, role, requestId, aiServiceBaseUrl, aiServiceApiKey };
}

function resRequestFallback(req: Request): string {
  return (req as { requestId?: string }).requestId || "gateway-req";
}

function buildUpstreamHeaders(
  identity: ReturnType<typeof resolveTrustedIdentity>,
  extra?: Record<string, string>
): Record<string, string> {
  return {
    "X-API-KEY": identity.aiServiceApiKey,
    "X-DAIRY-ID": identity.adminId,
    "X-USER-ID": identity.adminId,
    "X-USER-ROLE": identity.role,
    "X-Request-ID": identity.requestId,
    ...extra,
  };
}

export const assistantVoiceController = {
  handleChat: asyncHandler(async (req: Request, res: Response) => {
    const identity = resolveTrustedIdentity(req);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35000);

    const payload = {
      message: req.body?.message,
      conversationId: req.body?.conversationId ?? null,
      voiceOutputMode: req.body?.voiceOutputMode,
      language: req.body?.language,
      voice: req.body?.voice,
      tenantId: identity.adminId,
      userId: identity.adminId,
    };

    let aiResponse: globalThis.Response;
    try {
      aiResponse = await fetch(`${identity.aiServiceBaseUrl}/api/assistant/chat`, {
        method: "POST",
        headers: buildUpstreamHeaders(identity, { "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err: any) {
      logger.error("Failed to reach Spring Boot AI chat endpoint", {
        adminId: identity.adminId,
        requestId: identity.requestId,
        error: err?.name === "AbortError" ? "TIMEOUT" : "UPSTREAM_UNREACHABLE",
      });
      throw new ApiError(503, "AI assistant service is temporarily unavailable", {
        code: "AI_CHAT_UNAVAILABLE",
      });
    } finally {
      clearTimeout(timeout);
    }

    const raw = await aiResponse.text();
    let parsed: any = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = {};
    }

    if (!aiResponse.ok) {
      throw new ApiError(
        aiResponse.status >= 400 && aiResponse.status < 500 ? aiResponse.status : 503,
        aiResponse.status === 400 ? parsed?.detail || "Invalid assistant request" : "AI assistant request failed",
        { code: "AI_CHAT_ERROR" }
      );
    }

    res.status(200).json(parsed);
  }),

  handleChatStream: asyncHandler(async (req: Request, res: Response) => {
    const identity = resolveTrustedIdentity(req);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35000);

    req.on("close", () => {
      controller.abort();
    });

    const payload = {
      message: req.body?.message,
      conversationId: req.body?.conversationId ?? null,
      voiceOutputMode: req.body?.voiceOutputMode,
      language: req.body?.language,
      voice: req.body?.voice,
      tenantId: identity.adminId,
      userId: identity.adminId,
    };

    let aiResponse: globalThis.Response;
    try {
      aiResponse = await fetch(`${identity.aiServiceBaseUrl}/api/assistant/chat/stream`, {
        method: "POST",
        headers: buildUpstreamHeaders(identity, {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        }),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err: any) {
      clearTimeout(timeout);
      logger.error("Failed to open Spring Boot AI SSE stream", {
        adminId: identity.adminId,
        requestId: identity.requestId,
        error: err?.name === "AbortError" ? "TIMEOUT" : "UPSTREAM_UNREACHABLE",
      });
      throw new ApiError(503, "AI assistant stream is temporarily unavailable", {
        code: "AI_STREAM_UNAVAILABLE",
      });
    }

    if (!aiResponse.ok || !aiResponse.body) {
      clearTimeout(timeout);
      throw new ApiError(
        aiResponse.status >= 400 && aiResponse.status < 500 ? aiResponse.status : 503,
        "AI assistant stream failed",
        { code: "AI_STREAM_ERROR" }
      );
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const reader = aiResponse.body.getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && !res.writableEnded) {
          res.write(Buffer.from(value));
        }
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        logger.warn("SSE proxy stream interrupted", {
          adminId: identity.adminId,
          requestId: identity.requestId,
        });
      }
    } finally {
      clearTimeout(timeout);
      if (!res.writableEnded) {
        res.end();
      }
    }
  }),

  listConversations: asyncHandler(async (req: Request, res: Response) => {
    const identity = resolveTrustedIdentity(req);
    const aiResponse = await fetch(`${identity.aiServiceBaseUrl}/api/assistant/conversations`, {
      method: "GET",
      headers: buildUpstreamHeaders(identity),
    });
    if (!aiResponse.ok) {
      throw new ApiError(503, "Unable to load conversations", { code: "AI_CONVERSATIONS_ERROR" });
    }
    const data = await aiResponse.json();
    res.status(200).json(data);
  }),

  getConversation: asyncHandler(async (req: Request, res: Response) => {
    const identity = resolveTrustedIdentity(req);
    const id = String(req.params.id || "").trim();
    if (!id || !SAFE_RESOURCE_ID.test(id)) {
      throw new ApiError(400, "Invalid conversation identifier", { code: "INVALID_CONVERSATION_ID" });
    }
    const aiResponse = await fetch(`${identity.aiServiceBaseUrl}/api/assistant/conversations/${id}`, {
      method: "GET",
      headers: buildUpstreamHeaders(identity),
    });
    if (!aiResponse.ok) {
      throw new ApiError(aiResponse.status === 404 ? 404 : 503, "Conversation not found or unavailable", {
        code: "AI_CONVERSATION_ERROR",
      });
    }
    const data = await aiResponse.json();
    res.status(200).json(data);
  }),

  renameConversation: asyncHandler(async (req: Request, res: Response) => {
    const identity = resolveTrustedIdentity(req);
    const id = String(req.params.id || "").trim();
    if (!id || !SAFE_RESOURCE_ID.test(id)) {
      throw new ApiError(400, "Invalid conversation identifier", { code: "INVALID_CONVERSATION_ID" });
    }
    const aiResponse = await fetch(`${identity.aiServiceBaseUrl}/api/assistant/conversations/${id}`, {
      method: "PATCH",
      headers: buildUpstreamHeaders(identity, { "Content-Type": "application/json" }),
      body: JSON.stringify({ title: req.body?.title }),
    });
    if (!aiResponse.ok) {
      throw new ApiError(aiResponse.status === 404 ? 404 : 400, "Unable to rename conversation", {
        code: "AI_CONVERSATION_ERROR",
      });
    }
    const data = await aiResponse.json();
    res.status(200).json(data);
  }),

  deleteConversation: asyncHandler(async (req: Request, res: Response) => {
    const identity = resolveTrustedIdentity(req);
    const id = String(req.params.id || "").trim();
    if (!id || !SAFE_RESOURCE_ID.test(id)) {
      throw new ApiError(400, "Invalid conversation identifier", { code: "INVALID_CONVERSATION_ID" });
    }
    const aiResponse = await fetch(`${identity.aiServiceBaseUrl}/api/assistant/conversations/${id}`, {
      method: "DELETE",
      headers: buildUpstreamHeaders(identity),
    });
    if (!aiResponse.ok) {
      throw new ApiError(aiResponse.status === 404 ? 404 : 503, "Unable to delete conversation", {
        code: "AI_CONVERSATION_ERROR",
      });
    }
    res.status(204).send();
  }),

  handleVoice: asyncHandler(async (req: Request, res: Response) => {
    const identity = resolveTrustedIdentity(req);
    const adminId = identity.adminId;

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
      aiResponse = await fetch(`${identity.aiServiceBaseUrl}/api/assistant/voice`, {
        method: "POST",
        headers: buildUpstreamHeaders(identity),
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

    const identity = resolveTrustedIdentity(req);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let aiResponse: globalThis.Response;
    try {
      aiResponse = await fetch(`${identity.aiServiceBaseUrl}/api/assistant/speech`, {
        method: "POST",
        headers: buildUpstreamHeaders(identity, { "Content-Type": "application/json" }),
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

    const identity = resolveTrustedIdentity(req);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let aiResponse: globalThis.Response;
    try {
      aiResponse = await fetch(`${identity.aiServiceBaseUrl}/api/assistant/speech/audio/${audioId}`, {
        method: "GET",
        headers: buildUpstreamHeaders(identity),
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

