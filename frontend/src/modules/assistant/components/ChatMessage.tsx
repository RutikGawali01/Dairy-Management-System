import { useState } from 'react';
import { Bot, ChevronDown, ChevronUp, Mic, User } from 'lucide-react';
import { useAssistantStore } from '../store/assistant.store';
import { useTranslation } from '../../../store';
import type { AssistantMessage } from '../types/assistant.types';
import { formatMessageTime } from '../utils/messageFormatter';
import { MarkdownMessage } from './MarkdownMessage';
import { ToolResultCard } from './ToolResultCard';
import { VoiceResponsePlayer } from './VoiceResponsePlayer';

interface ChatMessageProps {
  message: AssistantMessage;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const { t } = useTranslation();
  const isUser = message.role === 'USER';
  const voiceOutputMode = useAssistantStore((s) => s.voiceOutputMode);
  const [showTranscriptInVoiceOnly, setShowTranscriptInVoiceOnly] = useState(false);

  const showVoicePlayer =
    !isUser && (voiceOutputMode !== 'TEXT_ONLY' || Boolean(message.speech));
  const isVoiceOnlyCollapsed =
    !isUser && voiceOutputMode === 'VOICE_ONLY' && !showTranscriptInVoiceOnly;

  return (
    <div className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div
        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
          isUser ? 'bg-[#0052cc] text-white' : 'bg-[#091e42] text-white'
        }`}
      >
        {isUser ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
      </div>

      <div
        className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
          isUser
            ? 'max-w-[85%] sm:max-w-[75%] bg-[#0052cc] text-white rounded-tr-sm'
            : 'max-w-[92%] sm:max-w-[82%] bg-white text-[#091e42] border border-gray-200 rounded-tl-sm'
        }`}
      >
        {isUser && message.isVoice && (
          <div className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider bg-blue-700/60 text-blue-100 px-2 py-0.5 rounded-full mb-1.5">
            <Mic className="w-2.5 h-2.5" />
            <span>
              Voice{message.detectedLanguage ? ` • ${message.detectedLanguage}` : ''}
            </span>
          </div>
        )}

        {isVoiceOnlyCollapsed ? (
          <div className="text-[11px] text-gray-500 italic">
            {t('assistant', 'voiceResponseReady')}
          </div>
        ) : isUser ? (
          <div className="whitespace-pre-wrap break-words">{message.content}</div>
        ) : (
          <MarkdownMessage content={message.content} />
        )}

        {!isUser && (
          <ToolResultCard type={message.responseType} data={message.data} />
        )}

        {!isUser &&
          message.metadata &&
          message.metadata.isComplete === false &&
          (message.metadata.unavailableDomains?.length ?? 0) > 0 && (
            <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
              {t('assistant', 'partialResponse')}{' '}
              <span className="font-semibold">
                {message.metadata.unavailableDomains?.join(', ')}
              </span>
            </div>
          )}

        {showVoicePlayer && (
          <VoiceResponsePlayer
            messageId={message.id}
            text={message.content}
            initialSpeech={message.speech}
            autoPlay={message.autoPlaySpeech}
          />
        )}

        {!isUser && voiceOutputMode === 'VOICE_ONLY' && (
          <button
            type="button"
            onClick={() => setShowTranscriptInVoiceOnly((v) => !v)}
            className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-[#0052cc] hover:underline cursor-pointer"
          >
            {showTranscriptInVoiceOnly ? (
              <>
                <ChevronUp className="w-3 h-3" /> {t('assistant', 'hideTranscript')}
              </>
            ) : (
              <>
                <ChevronDown className="w-3 h-3" /> {t('assistant', 'showTranscript')}
              </>
            )}
          </button>
        )}

        <div
          className={`text-[10px] mt-1.5 ${
            isUser ? 'text-blue-100 text-right' : 'text-gray-400'
          }`}
        >
          {formatMessageTime(message.createdAt)}
        </div>
      </div>
    </div>
  );
}
