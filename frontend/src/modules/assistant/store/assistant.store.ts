import { create } from 'zustand';
import { assistantApi } from '../services/assistant.api';
import type { AssistantMessage, AssistantState } from '../types/assistant.types';

export const useAssistantStore = create<AssistantState>((set, get) => ({
  conversationId: null,
  conversations: [],
  messages: [],
  isLoading: false,
  isLoadingHistory: false,
  isRecording: false,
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
      const res = await assistantApi.sendMessage({
        message: trimmed,
        conversationId: get().conversationId,
      });

      const assistantMsg: AssistantMessage = {
        id: `local-assistant-${Date.now()}`,
        role: 'ASSISTANT',
        content: res.response,
        responseType: res.type || 'TEXT',
        data: res.data ?? null,
        createdAt: new Date().toISOString(),
      };

      set((state) => ({
        conversationId: res.conversationId || state.conversationId,
        messages: [...state.messages, assistantMsg],
        isLoading: false,
      }));

      // Refresh conversation list in background so new/updated title appears
      get().loadConversations().catch(() => undefined);
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.message || 'Failed to send message',
      });
    }
  },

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
    set({ isLoading: true, error: null });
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
        ...(state.conversationId === id ? { conversationId: null, messages: [] } : {}),
      }));
    } catch (err: any) {
      set({ error: err?.message || 'Failed to delete conversation' });
    }
  },

  setRecording: (isRecording: boolean) => set({ isRecording }),
  clearError: () => set({ error: null }),
}));

