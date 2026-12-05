export type AssistantResponseType =
  | 'TEXT'
  | 'COLLECTION_SUMMARY'
  | 'FARMER_DETAILS'
  | 'PAYMENT_SUMMARY'
  | 'INVENTORY_SUMMARY'
  | 'ANALYTICS'
  | 'ACTION_CONFIRMATION';

export type VoiceLanguage = 'auto' | 'en' | 'hi' | 'mr';

export type VoiceOutputMode = 'TEXT_ONLY' | 'VOICE_ONLY' | 'TEXT_AND_VOICE';

export interface SpeechInfo {
  success: boolean;
  audioUrl?: string | null;
  audioFormat?: string | null;
  language?: string | null;
  voice?: string | null;
  spokenText?: string | null;
  error?: string | null;
}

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
  speech?: SpeechInfo | null;
  autoPlaySpeech?: boolean;
  metadata?: AssistantResponseMetadata | null;
  createdAt: string;
}

export interface AssistantResponseMetadata {
  availableDomains?: string[];
  unavailableDomains?: string[];
  isComplete?: boolean;
  retrievedAt?: string;
  resolvedPeriod?: string | null;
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
  voiceOutputMode?: VoiceOutputMode;
  language?: VoiceLanguage;
  voice?: string;
}

export interface ChatApiResponse {
  response: string;
  status: string;
  conversationId: string | null;
  type?: AssistantResponseType;
  data?: Record<string, any> | null;
  speech?: SpeechInfo | null;
  autoPlaySpeech?: boolean;
  metadata?: AssistantResponseMetadata | null;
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

export type AssistantStreamEventType =
  | 'REQUEST_ACCEPTED'
  | 'TOOL_STARTED'
  | 'TOOL_COMPLETED'
  | 'TEXT_DELTA'
  | 'CONTENT_BLOCK'
  | 'RESPONSE_COMPLETED'
  | 'ERROR';

export interface AssistantStreamEvent {
  requestId?: string;
  type: AssistantStreamEventType;
  conversationId?: string | null;
  domain?: string | null;
  status?: string | null;
  isComplete?: boolean | null;
  message?: string | null;
  delta?: string | null;
  contentType?: AssistantResponseType | string | null;
  data?: Record<string, any> | null;
  speech?: SpeechInfo | null;
  metadata?: AssistantResponseMetadata | null;
  code?: string | null;
}

export interface AssistantState {
  conversationId: string | null;
  conversations: ConversationSummary[];
  messages: AssistantMessage[];
  isLoading: boolean;
  streamStatusMessage: string | null;
  isLoadingHistory: boolean;
  isRecording: boolean;
  uploadProgress: number;
  voiceDraft: VoiceDraft | null;
  voiceOutputMode: VoiceOutputMode;
  activeAudioMessageId: string | null;
  error: string | null;
  pendingAction: PendingAction | null;

  sendMessage: (message: string) => Promise<void>;
  cancelActiveStream: () => void;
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
  setVoiceOutputMode: (mode: VoiceOutputMode) => void;
  setActiveAudioMessageId: (id: string | null) => void;
  setError: (error: string | null) => void;
  clearError: () => void;
}
