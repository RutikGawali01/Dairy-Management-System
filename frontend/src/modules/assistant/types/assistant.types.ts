export type AssistantResponseType =
  | 'TEXT'
  | 'COLLECTION_SUMMARY'
  | 'FARMER_DETAILS'
  | 'PAYMENT_SUMMARY'
  | 'INVENTORY_SUMMARY'
  | 'ANALYTICS'
  | 'ACTION_CONFIRMATION';

export interface PendingAction {
  actionId: string;
  category: string;
  tool: string;
  summary: string;
  expiresAt?: string;
}

export interface AssistantMessage {
  id: string;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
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

export interface AssistantState {
  conversationId: string | null;
  conversations: ConversationSummary[];
  messages: AssistantMessage[];
  isLoading: boolean;
  isLoadingHistory: boolean;
  isRecording: boolean;
  error: string | null;
  pendingAction: PendingAction | null;

  sendMessage: (message: string) => Promise<void>;
  loadConversations: () => Promise<void>;
  loadConversation: (id: string) => Promise<void>;
  createConversation: () => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  setRecording: (isRecording: boolean) => void;
  clearError: () => void;
}

