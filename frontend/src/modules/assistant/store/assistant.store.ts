import { create } from 'zustand';
import { useLanguageStore } from '../../../store';
import { assistantApi } from '../services/assistant.api';
import type {
  AssistantMessage,
  AssistantState,
  VoiceLanguage,
  VoiceOutputMode,
} from '../types/assistant.types';

const VOICE_MODE_STORAGE_KEY = 'lactoflow_voice_output_mode';

function resolveSpeechLanguage(
  detectedLanguage?: string | null,
  sampleText?: string | null,
  fallback?: string | null
): VoiceLanguage {
  const norm = (detectedLanguage || '').trim().toLowerCase();
  if (norm === 'mr' || norm === 'mr-in' || norm === 'marathi') return 'mr';
  if (norm === 'hi' || norm === 'hi-in' || norm === 'hindi') return 'hi';

  const text = sampleText || '';
  if (/[\u0900-\u097F]/.test(text)) {
    if (/[\u0933]|आहे|नाही|आजचे|दाखवा|संकलन|मला|तुमचे|रुपये|झाले/.test(text)) {
      return 'mr';
    }
    return 'hi';
  }

  if (norm === 'en' || norm === 'en-in' || norm === 'english') return 'en';
  const fb = (fallback || '').trim().toLowerCase();
  if (fb === 'mr' || fb === 'hi' || fb === 'en') return fb;
  return 'en';
}

function getInitialVoiceOutputMode(): VoiceOutputMode {
  return 'TEXT_ONLY';
}

export const useAssistantStore = create<AssistantState>((set, get) => ({
  conversationId: null,
  conversations: [],
  messages: [],
  isLoading: false,
  isLoadingHistory: false,
  isRecording: false,
  uploadProgress: 0,
  voiceDraft: null,
  voiceOutputMode: getInitialVoiceOutputMode(),
  activeAudioMessageId: null,
  error: null,
  pendingAction: null,

  sendMessage: async (rawMessage: string) => {
    const trimmed = rawMessage.trim();
    if (!trimmed || get().isLoading) return;

    const optimisticUserMsg: AssistantMessage = {
      id: `local-user-${Date.now()}`,
      role: 'USER',
      content: trimmed,
      responseType: 'TEXT',
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      messages: [...state.messages, optimisticUserMsg],
      isLoading: true,
      error: null,
    }));

    try {
      const lang = resolveSpeechLanguage(undefined, trimmed, useLanguageStore.getState().language);
      const mode = get().voiceOutputMode;
      const res = await assistantApi.sendMessage({
        message: trimmed,
        conversationId: get().conversationId,
        voiceOutputMode: mode,
        language: lang,
      });

      const assistantMsg: AssistantMessage = {
        id: `local-assistant-${Date.now()}`,
        role: 'ASSISTANT',
        content: res.response,
        responseType: res.type || 'TEXT',
        data: res.data ?? null,
        speech: res.speech ?? null,
        autoPlaySpeech: mode !== 'TEXT_ONLY',
        metadata: res.metadata ?? null,
        createdAt: new Date().toISOString(),
      };

      set((state) => ({
        conversationId: res.conversationId || state.conversationId,
        messages: [...state.messages, assistantMsg],
        isLoading: false,
      }));

      get().loadConversations().catch(() => undefined);
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to send message',
      });
    }
  },

  sendVoiceAudio: async (blob: Blob, filename: string, language: VoiceLanguage) => {
    if (get().isLoading) return false;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      set({
        voiceDraft: { blob, filename, language, awaitingRetry: true },
        error: 'You are offline. Voice recording saved locally for manual retry when reconnected.',
      });
      return false;
    }

    set({
      isLoading: true,
      uploadProgress: 0,
      error: null,
      voiceDraft: { blob, filename, language, awaitingRetry: false },
    });

    try {
      const voiceRes = await assistantApi.sendVoiceAudio(blob, filename, {
        language,
        conversationId: get().conversationId,
        confirmed: false,
        onUploadProgress: (pct) => set({ uploadProgress: pct }),
      });

      const userMsg: AssistantMessage = {
        id: `local-voice-user-${Date.now()}`,
        role: 'USER',
        content: voiceRes.originalTranscript,
        originalTranscript: voiceRes.originalTranscript,
        detectedLanguage: voiceRes.detectedLanguage,
        isVoice: true,
        responseType: 'TEXT',
        createdAt: new Date().toISOString(),
      };

      if (voiceRes.confirmationRequired || voiceRes.clarificationRequired) {
        set((state) => ({
          messages: [...state.messages, userMsg],
          isLoading: false,
          uploadProgress: 0,
          voiceDraft: null,
          pendingAction: {
            actionId: `voice-${Date.now()}`,
            category: voiceRes.clarificationRequired ? 'CLARIFICATION' : 'CONFIRMATION',
            tool: 'voice-command',
            summary: voiceRes.normalizedInterpretation,
            originalTranscript: voiceRes.originalTranscript,
            normalizedInterpretation: voiceRes.normalizedInterpretation,
            detectedLanguage: voiceRes.detectedLanguage,
            validatedValues: voiceRes.validatedValues,
          },
        }));
        return true;
      }

      const aiResp = voiceRes.assistantResponse;
      let speech = aiResp?.speech ?? null;
      if (!speech && aiResp?.response) {
        try {
          const speechLang = resolveSpeechLanguage(
            voiceRes.detectedLanguage,
            aiResp.response || voiceRes.originalTranscript,
            useLanguageStore.getState().language
          );
          speech = await assistantApi.generateSpeech(aiResp.response, speechLang);
        } catch (ttsErr: any) {
          speech = { success: false, error: ttsErr?.message || 'Speech generation failed' };
        }
      }

      const assistantMsg: AssistantMessage = {
        id: `local-voice-assistant-${Date.now()}`,
        role: 'ASSISTANT',
        content: aiResp?.response || voiceRes.normalizedInterpretation,
        responseType: aiResp?.type || 'TEXT',
        data: aiResp?.data ?? null,
        speech,
        autoPlaySpeech: true,
        metadata: aiResp?.metadata ?? null,
        createdAt: new Date().toISOString(),
      };

      set((state) => ({
        conversationId: aiResp?.conversationId || state.conversationId,
        messages: [...state.messages, userMsg, assistantMsg],
        isLoading: false,
        uploadProgress: 0,
        voiceDraft: null,
      }));

      get().loadConversations().catch(() => undefined);
      return true;
    } catch (err: any) {
      set((state) => ({
        isLoading: false,
        uploadProgress: 0,
        voiceDraft: state.voiceDraft
          ? { ...state.voiceDraft, awaitingRetry: true }
          : { blob, filename, language, awaitingRetry: true },
        error: err?.message || 'Voice upload failed. You can retry manually.',
      }));
      return false;
    }
  },

  retryVoiceDraft: async () => {
    const draft = get().voiceDraft;
    if (!draft) return false;
    return get().sendVoiceAudio(draft.blob, draft.filename, draft.language);
  },

  clearVoiceDraft: () => set({ voiceDraft: null, uploadProgress: 0 }),

  confirmPendingAction: async () => {
    const pending = get().pendingAction;
    if (!pending || get().isLoading) return;
    const textToSend = pending.originalTranscript || pending.summary;
    const isVoiceOrigin = pending.tool === 'voice-command';
    set({ pendingAction: null });
    if (!isVoiceOrigin) {
      await get().sendMessage(textToSend);
      return;
    }

    set({ isLoading: true, error: null });
    try {
      const lang = resolveSpeechLanguage(
        pending.detectedLanguage,
        textToSend,
        useLanguageStore.getState().language
      );
      const res = await assistantApi.sendMessage({
        message: textToSend,
        conversationId: get().conversationId,
        voiceOutputMode: 'TEXT_AND_VOICE',
        language: lang,
      });

      const assistantMsg: AssistantMessage = {
        id: `local-voice-confirmed-${Date.now()}`,
        role: 'ASSISTANT',
        content: res.response,
        responseType: res.type || 'TEXT',
        data: res.data ?? null,
        speech: res.speech ?? null,
        autoPlaySpeech: true,
        createdAt: new Date().toISOString(),
      };

      set((state) => ({
        conversationId: res.conversationId || state.conversationId,
        messages: [...state.messages, assistantMsg],
        isLoading: false,
      }));
      get().loadConversations().catch(() => undefined);
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to confirm voice command',
      });
    }
  },

  cancelPendingAction: () => set({ pendingAction: null }),

  loadConversations: async () => {
    set({ isLoadingHistory: true });
    try {
      const conversations = await assistantApi.listConversations();
      set({ conversations, isLoadingHistory: false });
    } catch (err: any) {
      set({
        isLoadingHistory: false,
        error: err?.message || 'Failed to load conversations',
      });
    }
  },

  loadConversation: async (id: string) => {
    set({ isLoading: true, error: null, activeAudioMessageId: null });
    try {
      const detail = await assistantApi.getConversation(id);
      const mapped: AssistantMessage[] = detail.messages.map((m) => ({
        id: m.id,
        role: m.role === 'ASSISTANT' ? 'ASSISTANT' : m.role === 'SYSTEM' ? 'SYSTEM' : 'USER',
        content: m.content,
        responseType: 'TEXT',
        createdAt: m.createdAt,
      }));
      set({
        conversationId: detail.id,
        messages: mapped,
        isLoading: false,
        pendingAction: null,
      });
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to load conversation',
      });
    }
  },

  createConversation: async () => {
    set({
      conversationId: null,
      messages: [],
      error: null,
      pendingAction: null,
      voiceDraft: null,
      uploadProgress: 0,
      activeAudioMessageId: null,
    });
  },

  renameConversation: async (id: string, title: string) => {
    try {
      const updated = await assistantApi.renameConversation(id, title);
      set((state) => ({
        conversations: state.conversations.map((c) => (c.id === id ? updated : c)),
      }));
    } catch (err: any) {
      set({ error: err?.message || 'Failed to rename conversation' });
    }
  },

  deleteConversation: async (id: string) => {
    try {
      await assistantApi.deleteConversation(id);
      set((state) => ({
        conversations: state.conversations.filter((c) => c.id !== id),
        ...(state.conversationId === id
          ? { conversationId: null, messages: [], activeAudioMessageId: null }
          : {}),
      }));
    } catch (err: any) {
      set({ error: err?.message || 'Failed to delete conversation' });
    }
  },

  setRecording: (isRecording: boolean) => set({ isRecording }),
  setVoiceOutputMode: (mode: VoiceOutputMode) => {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(VOICE_MODE_STORAGE_KEY, mode);
    }
    set({ voiceOutputMode: mode });
  },
  setActiveAudioMessageId: (id: string | null) => set({ activeAudioMessageId: id }),
  setError: (error: string | null) => set({ error }),
  clearError: () => set({ error: null }),
}));
