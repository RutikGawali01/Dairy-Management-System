import axios, { type AxiosInstance } from 'axios';
import type {
  AssistantStreamEvent,
  ChatApiRequest,
  ChatApiResponse,
  ConversationDetail,
  ConversationSummary,
  SpeechInfo,
  VoiceApiResponse,
  VoiceLanguage,
} from '../types/assistant.types';

const NODE_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1').replace(/\/api\/v1\/?$/, '');

const nodeGatewayAxios: AxiosInstance = axios.create({
  baseURL: NODE_API_BASE_URL,
  timeout: 40000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

nodeGatewayAxios.interceptors.request.use((config) => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('token') : null;
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }
  return config;
});

function extractErrorMessage(err: any): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as any;
    if (data?.message) return String(data.message);
    if (err.code === 'ECONNABORTED') return 'Assistant request timed out. Please try again.';
    if (!err.response) return 'Network unavailable. Your voice draft has been preserved for manual retry.';
  }
  return err?.message || 'Unexpected error communicating with the AI assistant.';
}

export const assistantApi = {
  async sendMessage(payload: ChatApiRequest): Promise<ChatApiResponse> {
    try {
      const { data } = await nodeGatewayAxios.post<ChatApiResponse>('/api/assistant/chat', {
        message: payload.message,
        conversationId: payload.conversationId,
        voiceOutputMode: payload.voiceOutputMode,
        language: payload.language,
        voice: payload.voice,
      });
      return data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async sendMessageStream(
    payload: ChatApiRequest,
    options: {
      signal?: AbortSignal;
      onEvent: (event: AssistantStreamEvent) => void;
    }
  ): Promise<void> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    };
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('token') : null;
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${NODE_API_BASE_URL}/api/assistant/chat/stream`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({
        message: payload.message,
        conversationId: payload.conversationId,
        voiceOutputMode: payload.voiceOutputMode,
        language: payload.language,
        voice: payload.voice,
      }),
      signal: options.signal,
    });

    if (!res.ok || !res.body) {
      let detail = `Assistant stream failed (${res.status})`;
      try {
        const errJson = await res.json();
        detail = errJson?.message || detail;
      } catch {
        // ignore non-json error body
      }
      throw new Error(detail);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    const dispatchBlock = (rawBlock: string) => {
      if (!rawBlock.trim()) return;
      const lines = rawBlock.split(/\r?\n/);
      const dataLines: string[] = [];
      let eventName = '';
      for (const line of lines) {
        if (line.startsWith(':')) continue;
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
      if (dataLines.length === 0) return;
      const joined = dataLines.join('\n');
      try {
        const parsed = JSON.parse(joined) as AssistantStreamEvent;
        if (!parsed.type && eventName) {
          parsed.type = eventName as AssistantStreamEvent['type'];
        }
        options.onEvent(parsed);
      } catch {
        // Ignore malformed SSE JSON chunk safely
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        dispatchBlock(part);
      }
    }

    if (buffer.trim()) {
      dispatchBlock(buffer);
    }
  },

  async sendVoiceAudio(
    blob: Blob,
    filename: string,
    options: {
      language?: VoiceLanguage;
      conversationId?: string | null;
      confirmed?: boolean;
      onUploadProgress?: (percent: number) => void;
    }
  ): Promise<VoiceApiResponse> {
    try {
      const formData = new FormData();
      formData.append('audio', blob, filename);
      if (options.language && options.language !== 'auto') {
        formData.append('language', options.language);
      }
      if (options.conversationId) {
        formData.append('conversationId', options.conversationId);
      }
      formData.append('confirmed', String(Boolean(options.confirmed)));

      const { data } = await nodeGatewayAxios.post<{
        success: boolean;
        data: VoiceApiResponse;
      }>('/api/assistant/voice', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (options.onUploadProgress && evt.total) {
            options.onUploadProgress(Math.min(100, Math.round((evt.loaded * 100) / evt.total)));
          }
        },
      });

      return data.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async listConversations(): Promise<ConversationSummary[]> {
    try {
      const { data } = await nodeGatewayAxios.get<ConversationSummary[]>('/api/assistant/conversations');
      return data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async getConversation(id: string): Promise<ConversationDetail> {
    try {
      const { data } = await nodeGatewayAxios.get<ConversationDetail>(`/api/assistant/conversations/${encodeURIComponent(id)}`);
      return data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async renameConversation(id: string, title: string): Promise<ConversationSummary> {
    try {
      const { data } = await nodeGatewayAxios.patch<ConversationSummary>(
        `/api/assistant/conversations/${encodeURIComponent(id)}`,
        { title }
      );
      return data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async deleteConversation(id: string): Promise<void> {
    try {
      await nodeGatewayAxios.delete(`/api/assistant/conversations/${encodeURIComponent(id)}`);
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async generateSpeech(
    text: string,
    language = 'en',
    voice = 'default'
  ): Promise<SpeechInfo> {
    try {
      const { data } = await nodeGatewayAxios.post<{
        success: boolean;
        data: SpeechInfo;
      }>('/api/assistant/speech', { text, language, voice });
      return data.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async fetchSpeechAudioBlob(audioUrl: string): Promise<Blob> {
    if (!audioUrl.startsWith('/api/assistant/speech/audio/')) {
      throw new Error('Invalid speech audio path');
    }
    try {
      const { data } = await nodeGatewayAxios.get<Blob>(audioUrl, {
        responseType: 'blob',
      });
      return data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },
};
