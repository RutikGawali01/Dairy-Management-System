import { Bot, Mic, User } from 'lucide-react';
import type { AssistantMessage } from '../types/assistant.types';
import { formatMessageTime } from '../utils/messageFormatter';
import { ToolResultCard } from './ToolResultCard';

interface ChatMessageProps {
  message: AssistantMessage;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === 'USER';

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
        className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
          isUser
            ? 'bg-[#0052cc] text-white rounded-tr-sm'
            : 'bg-white text-[#091e42] border border-gray-200 rounded-tl-sm'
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

        <div className="whitespace-pre-wrap break-words">{message.content}</div>
        {!isUser && (
          <ToolResultCard type={message.responseType} data={message.data} />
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
