export type AssistantResponseType =
  | 'TEXT'
  | 'COLLECTION_SUMMARY'
  | 'FARMER_DETAILS'
  | 'PAYMENT_SUMMARY'
  | 'INVENTORY_SUMMARY'
  | 'ANALYTICS'
  | 'ACTION_CONFIRMATION';

export type VoiceLanguage = 'auto' | 'en' | 'hi' | 'mr';

export interface PendingAction {
  actionId: string;
  category: string;
  tool: string;
  summary: string;
  originalTranscript?: string;
  normalizedInterpretation?: string;
  detectedLanguage?: string;
  validatedValues?: Record<string, any>;
  expiresAt?: string;
}

export interface AssistantMessage {
  id: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  originalTranscript?: string;
  detectedLanguage?: string;
  isVoice?: boolean;
  responseType?: AssistantResponseType;
  data?: Record<string, any> | null;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  dairyId: string;
  userId: string;
  title: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  summary?: string | null;
  messages: Array<{
    id: string;
    role: string;
    content: string;
    createdAt: string;
  }>;
}

export interface ChatApiRequest {
  message: string;
  tenantId?: string;
  conversationId?: string | null;
  userId?: string;
}

export interface ChatApiResponse {
  response: string;
  status: string;
  conversationId: string | null;
  type?: AssistantResponseType;
  data?: Record<string, any> | null;
}

export interface VoiceApiResponse {
  originalTranscript: string;
  normalizedInterpretation: string;
  detectedLanguage: string;
  confidence?: number | null;
  confirmationRequired: boolean;
  clarificationRequired: boolean;
  status: string;
  validatedValues?: Record<string, any>;
  assistantResponse?: ChatApiResponse | null;
}

export interface VoiceDraft {
  blob: Blob;
  filename: string;
  language: VoiceLanguage;
  awaitingRetry: boolean;
  transcript?: string;
}

export interface AssistantState {
  conversationId: string | null;
  conversations: ConversationSummary[];
  messages: AssistantMessage[];
  isLoading: boolean;
  isLoadingHistory: boolean;
  isRecording: boolean;
  uploadProgress: number;
  voiceDraft: VoiceDraft | null;
  error: string | null;
  pendingAction: PendingAction | null;

  sendMessage: (message: string) => Promise<void>;
  sendVoiceAudio: (blob: Blob, filename: string, language: VoiceLanguage) => Promise<boolean>;
  retryVoiceDraft: () => Promise<boolean>;
  clearVoiceDraft: () => void;
  confirmPendingAction: () => Promise<void>;
  cancelPendingAction: () => void;
  loadConversations: () => Promise<void>;
  loadConversation: (id: string) => Promise<void>;
  createConversation: () => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  setRecording: (isRecording: boolean) => void;
  setError: (error: string | null) => void;
  clearError: () => void;
}
