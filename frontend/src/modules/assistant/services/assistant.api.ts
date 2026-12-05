import axios, { type AxiosInstance } from 'axios';
import { useAuthStore } from '../../../store';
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

const AI_BASE_URL =
  import.meta.env.VITE_AI_SERVICE_URL || 'http://localhost:8080/api/assistant';

const AI_API_KEY =
  import.meta.env.VITE_AI_API_KEY || '';

const NODE_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1').replace(/\/api\/v1\/?$/, '');

const assistantAxios: AxiosInstance = axios.create({
  baseURL: AI_BASE_URL,
  timeout: 35000,
  headers: {
    'Content-Type': 'application/json',
  },
});

const nodeGatewayAxios: AxiosInstance = axios.create({
  baseURL: NODE_API_BASE_URL,
  timeout: 40000,
  withCredentials: true,
});

assistantAxios.interceptors.request.use((config) => {
  const user = useAuthStore.getState().user;
  if (AI_API_KEY) {
    config.headers['X-API-KEY'] = AI_API_KEY;
  }
  if (user?.id) {
    config.headers['X-DAIRY-ID'] = user.id;
    config.headers['X-USER-ID'] = user.id;
  }
  return config;
});

nodeGatewayAxios.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }
  return config;
});

function extractErrorMessage(err: any): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as any;
    if (data?.detail) return String(data.detail);
    if (data?.message) return String(data.message);
    if (err.code === 'ECONNABORTED') return 'Assistant request timed out. Please try again.';
    if (!err.response) return 'Network unavailable. Your voice draft has been preserved for manual retry.';
  }
  return err?.message || 'Unexpected error communicating with the AI assistant.';
}

export const assistantApi = {
  async sendMessage(payload: ChatApiRequest): Promise<ChatApiResponse> {
    try {
      const user = useAuthStore.getState().user;
      const body: ChatApiRequest = {
        ...payload,
        tenantId: payload.tenantId || user?.id,
        userId: payload.userId || user?.id,
      };
      const { data } = await assistantAxios.post<ChatApiResponse>('/chat', body);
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
    const user = useAuthStore.getState().user;
    const body: ChatApiRequest = {
      ...payload,
      tenantId: payload.tenantId || user?.id,
      userId: payload.userId || user?.id,
    };

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    };
    if (AI_API_KEY) {
      headers['X-API-KEY'] = AI_API_KEY;
    }
    if (user?.id) {
      headers['X-DAIRY-ID'] = user.id;
      headers['X-USER-ID'] = user.id;
    }

    const res = await fetch(`${AI_BASE_URL}/chat/stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });

    if (!res.ok || !res.body) {
      let detail = `Assistant stream failed (${res.status})`;
      try {
        const errJson = await res.json();
        detail = errJson?.detail || errJson?.message || detail;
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
      const user = useAuthStore.getState().user;
      const { data } = await assistantAxios.get<ConversationSummary[]>('/conversations', {
        params: user?.id ? { tenantId: user.id, userId: user.id } : undefined,
      });
      return data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async getConversation(id: string): Promise<ConversationDetail> {
    try {
      const user = useAuthStore.getState().user;
      const { data } = await assistantAxios.get<ConversationDetail>(`/conversations/${id}`, {
        params: user?.id ? { tenantId: user.id, userId: user.id } : undefined,
      });
      return data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async renameConversation(id: string, title: string): Promise<ConversationSummary> {
    try {
      const user = useAuthStore.getState().user;
      const { data } = await assistantAxios.patch<ConversationSummary>(
        `/conversations/${id}`,
        { title },
        { params: user?.id ? { tenantId: user.id, userId: user.id } : undefined }
      );
      return data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  async deleteConversation(id: string): Promise<void> {
    try {
      const user = useAuthStore.getState().user;
      await assistantAxios.delete(`/conversations/${id}`, {
        params: user?.id ? { tenantId: user.id, userId: user.id } : undefined,
      });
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
