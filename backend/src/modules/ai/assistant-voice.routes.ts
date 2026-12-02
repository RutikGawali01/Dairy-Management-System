import { Router } from "express";
import authMiddleware from "../../middleware/auth.middleware.js";
import { assistantVoiceController } from "./assistant-voice.controller.js";
import { voiceAudioUpload, voiceUploadLimiter } from "./assistant-voice.middleware.js";

const router = Router();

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

