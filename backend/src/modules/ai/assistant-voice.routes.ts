import { Router } from "express";
import authMiddleware from "../../middleware/auth.middleware.js";
import { assistantVoiceController } from "./assistant-voice.controller.js";
import { voiceAudioUpload, voiceUploadLimiter } from "./assistant-voice.middleware.js";

const router = Router();

router.post("/chat", authMiddleware, assistantVoiceController.handleChat);
router.post("/chat/stream", authMiddleware, assistantVoiceController.handleChatStream);
router.get("/conversations", authMiddleware, assistantVoiceController.listConversations);
router.get("/conversations/:id", authMiddleware, assistantVoiceController.getConversation);
router.patch("/conversations/:id", authMiddleware, assistantVoiceController.renameConversation);
router.delete("/conversations/:id", authMiddleware, assistantVoiceController.deleteConversation);

router.post(
  "/voice",
  authMiddleware,
  voiceUploadLimiter,
  voiceAudioUpload.single("audio"),
  assistantVoiceController.handleVoice
);

router.post(
  "/speech",
  authMiddleware,
  voiceUploadLimiter,
  assistantVoiceController.handleSpeech
);

router.get(
  "/speech/audio/:audioId",
  authMiddleware,
  assistantVoiceController.streamSpeechAudio
);

export default router;
