import { useState } from 'react';
import { History, Trash2, MessageSquare, X } from 'lucide-react';
import { AssistantError } from '../components/AssistantError';
import { AssistantHeader } from '../components/AssistantHeader';
import { ChatInput } from '../components/ChatInput';
import { MessageList } from '../components/MessageList';
import { useAssistant } from '../hooks/useAssistant';

export function AssistantScreen() {
  const {
    conversationId,
    conversations,
    messages,
    isLoading,
    isLoadingHistory,
    isRecording,
    error,
    sendMessage,
    loadConversation,
    createConversation,
    deleteConversation,
    clearError,
    toggleVoiceInput,
  } = useAssistant();

  const [historyOpen, setHistoryOpen] = useState(false);

  const historySidebar = (
    <div className="w-64 h-full bg-white border-r border-gray-200 flex flex-col shrink-0">
      <div className="px-3.5 py-3 border-b border-gray-200 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-bold text-[#091e42] uppercase tracking-wider">
          <History className="w-3.5 h-3.5 text-[#0052cc]" />
          Conversations
        </div>
        <button
          type="button"
          onClick={() => setHistoryOpen(false)}
          className="lg:hidden p-1 rounded text-gray-500 hover:bg-gray-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {isLoadingHistory && conversations.length === 0 && (
          <p className="text-xs text-gray-400 px-2 py-3">Loading history...</p>
        )}

        {!isLoadingHistory && conversations.length === 0 && (
          <p className="text-xs text-gray-400 px-2 py-3">
            No conversations yet. Start by asking a question.
          </p>
        )}

        {conversations.map((conv) => {
          const active = conv.id === conversationId;
          return (
            <div
              key={conv.id}
              className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-xs transition cursor-pointer ${
                active
                  ? 'bg-blue-50 text-[#0052cc] font-semibold'
                  : 'text-[#091e42] hover:bg-gray-100'
              }`}
              onClick={() => {
                loadConversation(conv.id);
                setHistoryOpen(false);
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-70" />
                <span className="truncate">{conv.title}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteConversation(conv.id);
                }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-100 text-gray-400 hover:text-red-600 transition cursor-pointer"
                title="Delete conversation"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="h-[calc(100vh-8rem)] min-h-[520px] rounded-xl border border-gray-200 bg-[#fafbfc] overflow-hidden flex relative shadow-xs">
      {/* Desktop history sidebar */}
      <div className="hidden lg:block h-full">{historySidebar}</div>

      {/* Mobile history drawer */}
      {historyOpen && (
        <div className="lg:hidden absolute inset-0 z-30 flex">
          {historySidebar}
          <div
            className="flex-1 bg-black/30"
            onClick={() => setHistoryOpen(false)}
          />
        </div>
      )}

      {/* Main chat area */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        <AssistantHeader
          onNewConversation={createConversation}
          onToggleHistory={() => setHistoryOpen(true)}
          isLoading={isLoading}
        />

        {error && <AssistantError message={error} onDismiss={clearError} />}

        <MessageList
          messages={messages}
          isLoading={isLoading}
          onSelectSuggestion={(q) => sendMessage(q)}
        />

        <ChatInput
          onSend={(msg) => sendMessage(msg)}
          onToggleVoice={toggleVoiceInput}
          isLoading={isLoading}
          isRecording={isRecording}
        />
      </div>
    </div>
  );
}

