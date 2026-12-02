import { MessageSquare } from 'lucide-react';

interface SuggestedQuestionsProps {
  onSelect: (question: string) => void;
  disabled?: boolean;
}

const DEFAULT_SUGGESTIONS = [
  "How much milk was collected today?",
  "Show yesterday's milk collection summary.",
  "Find farmer 105 and show their advance balance.",
  "Show available feed stock.",
  "Show monthly expenses for this month.",
  "Show daily milk collection trends for the last 7 days.",
];

export function SuggestedQuestions({ onSelect, disabled }: SuggestedQuestionsProps) {
  return (
    <div className="w-full max-w-2xl mx-auto">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-2.5 text-center">
        Suggested Questions
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {DEFAULT_SUGGESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(q)}
            className="flex items-center gap-2 text-left px-3 py-2.5 rounded-xl border border-gray-200 bg-white hover:border-[#0052cc] hover:bg-blue-50/40 text-xs text-[#091e42] font-medium transition disabled:opacity-50 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#0052cc] shrink-0" />
            <span>{q}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

