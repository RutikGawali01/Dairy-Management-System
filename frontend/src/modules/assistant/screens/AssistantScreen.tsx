import { useState } from 'react';
import { CheckCircle2, History, MessageSquare, ShieldAlert, Trash2, X } from 'lucide-react';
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
    uploadProgress,
    voiceDraft,
    voiceOutputMode,
    pendingAction,
    error,
    voiceLanguage,
    setVoiceLanguage,
    setVoiceOutputMode,
    recorder,
    submitRecordedVoice,
    retryVoiceDraft,
    clearVoiceDraft,
    confirmPendingAction,
    cancelPendingAction,
    sendMessage,
    loadConversation,
    createConversation,
    deleteConversation,
    clearError,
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
          voiceOutputMode={voiceOutputMode}
          onChangeVoiceOutputMode={setVoiceOutputMode}
          isLoading={isLoading}
        />

        {error && <AssistantError message={error} onDismiss={clearError} />}

        <MessageList
          messages={messages}
          isLoading={isLoading}
          onSelectSuggestion={(q) => sendMessage(q)}
        />

        {/* Confirmation / Clarification card for voice business commands */}
        {pendingAction && (
          <div className="mx-4 mb-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-amber-900">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {pendingAction.category === 'CLARIFICATION'
                  ? 'Clarification Needed Before Proceeding'
                  : 'Confirm Voice Command'}
              </span>
            </div>
            {pendingAction.originalTranscript && (
              <p className="text-amber-900">
                <span className="font-semibold">Original transcript:</span> &ldquo;
                {pendingAction.originalTranscript}&rdquo;
              </p>
            )}
            <p className="text-amber-800">{pendingAction.summary}</p>
            {pendingAction.validatedValues &&
              Object.keys(pendingAction.validatedValues).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(pendingAction.validatedValues).map(([k, v]) => (
                    <span
                      key={k}
                      className="px-2 py-0.5 rounded bg-white border border-amber-200 text-[11px] font-medium text-[#091e42]"
                    >
                      {k}: {String(v)}
                    </span>
                  ))}
                </div>
              )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={cancelPendingAction}
                className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 hover:bg-amber-100 font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={confirmPendingAction}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0052cc] text-white hover:bg-[#0747a6] disabled:opacity-50 font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm &amp; Continue
              </button>
            </div>
          </div>
        )}

        <ChatInput
          onSend={(msg) => sendMessage(msg)}
          onStartRecording={recorder.startRecording}
          onStopRecording={recorder.stopRecording}
          onCancelRecording={recorder.cancelRecording}
          onSendVoice={submitRecordedVoice}
          onDiscardVoice={recorder.clearRecordedAudio}
          onRetryVoice={retryVoiceDraft}
          onClearDraft={clearVoiceDraft}
          voiceLanguage={voiceLanguage}
          onChangeVoiceLanguage={setVoiceLanguage}
          isLoading={isLoading}
          isRecording={isRecording}
          recordingDuration={recorder.durationSeconds}
          recordedAudio={recorder.recordedAudio}
          uploadProgress={uploadProgress}
          voiceDraft={voiceDraft}
        />
      </div>
    </div>
  );
}
