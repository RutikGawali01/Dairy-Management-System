import { useState } from 'react';
import { Mic, MicOff, Send } from 'lucide-react';

interface ChatInputProps {
  onSend: (message: string) => void;
  onToggleVoice: (onTranscript: (text: string) => void) => void;
  isLoading: boolean;
  isRecording: boolean;
}

export function ChatInput({
  onSend,
  onToggleVoice,
  isLoading,
  isRecording,
}: ChatInputProps) {
  const [text, setText] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    onSend(trimmed);
    setText('');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-3 border-t border-gray-200 bg-white shrink-0"
    >
      <div className="flex items-center gap-2 max-w-4xl mx-auto">
        <button
          type="button"
          onClick={() =>
            onToggleVoice((transcript) =>
              setText((prev) => (prev ? `${prev} ${transcript}` : transcript))
            )
          }
          disabled={isLoading}
          title={isRecording ? 'Stop recording' : 'Voice input'}
          className={`p-2.5 rounded-xl border transition cursor-pointer disabled:opacity-50 ${
            isRecording
              ? 'bg-red-50 border-red-300 text-red-600 animate-pulse'
              : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
          }`}
        >
          {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={isLoading}
          placeholder="Ask about milk collection, farmer 105, feed stock, expenses..."
          className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-[#fafbfc] text-xs text-[#091e42] placeholder:text-gray-400 focus:outline-none focus:border-[#0052cc] focus:bg-white disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={isLoading || !text.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0052cc] text-white text-xs font-semibold hover:bg-[#0747a6] disabled:opacity-50 transition cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </div>
    </form>
  );
}

