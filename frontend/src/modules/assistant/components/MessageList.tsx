import { useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import type { AssistantMessage } from '../types/assistant.types';
import { useTranslation } from '../../../store';
import { ChatMessage } from './ChatMessage';
import { SuggestedQuestions } from './SuggestedQuestions';
import { TypingIndicator } from './TypingIndicator';

interface MessageListProps {
  messages: AssistantMessage[];
  isLoading: boolean;
  onSelectSuggestion: (question: string) => void;
}

export function MessageList({
  messages,
  isLoading,
  onSelectSuggestion,
}: MessageListProps) {
  const { t } = useTranslation();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  if (messages.length === 0 && !isLoading) {
    return (
      <div className="flex-1 overflow-y-auto px-4 py-8 flex flex-col items-center justify-center gap-6">
        <div className="text-center max-w-md space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#0052cc] flex items-center justify-center mx-auto">
            <Sparkles className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-[#091e42]">
            {t('assistant', 'welcomeTitle')}
          </h3>
          <p className="text-xs text-gray-500">
            {t('assistant', 'welcomeDesc')}
          </p>
        </div>

        <SuggestedQuestions onSelect={onSelectSuggestion} disabled={isLoading} />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
      {messages.map((msg) => (
        <ChatMessage key={msg.id} message={msg} />
      ))}
      {isLoading && <TypingIndicator />}
      <div ref={bottomRef} />
    </div>
  );
}

