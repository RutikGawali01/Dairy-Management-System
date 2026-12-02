import { Bot } from 'lucide-react';

export function TypingIndicator() {
  return (
    <div className="flex items-start gap-2.5">
      <div className="w-7 h-7 rounded-lg bg-[#091e42] text-white flex items-center justify-center shrink-0">
        <Bot className="w-3.5 h-3.5" />
      </div>
      <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-white border border-gray-200 shadow-xs flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-[#0052cc] animate-bounce [animation-delay:-0.3s]" />
        <span className="w-1.5 h-1.5 rounded-full bg-[#0052cc] animate-bounce [animation-delay:-0.15s]" />
        <span className="w-1.5 h-1.5 rounded-full bg-[#0052cc] animate-bounce" />
      </div>
    </div>
  );
}

