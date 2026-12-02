import axios, { type AxiosInstance } from 'axios';
import { useAuthStore } from '../../../store';
import type {
  ChatApiRequest,
  ChatApiResponse,
  ConversationDetail,
  ConversationSummary,
} from '../types/assistant.types';

const AI_BASE_URL =
  import.meta.env.VITE_AI_SERVICE_URL || 'http://localhost:8080/api/assistant';

const AI_API_KEY =
  import.meta.env.VITE_AI_API_KEY || '';

const assistantAxios: AxiosInstance = axios.create({
  baseURL: AI_BASE_URL,
  timeout: 35000,
  headers: {
    'Content-Type': 'application/json',
  },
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

function extractErrorMessage(err: any): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as any;
    if (data?.detail) return String(data.detail);
    if (data?.message) return String(data.message);
    if (err.code === 'ECONNABORTED') return 'Assistant request timed out. Please try again.';
    if (!err.response) return 'Unable to reach the AI assistant service.';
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
};
