import { MessageSquare } from 'lucide-react';
import { useTranslation } from '../../../store';

interface SuggestedQuestionsProps {
  onSelect: (question: string) => void;
  disabled?: boolean;
}

const SUGGESTION_KEYS = [
  'suggestion1',
  'suggestion2',
  'suggestion3',
  'suggestion4',
  'suggestion5',
  'suggestion6',
] as const;

export function SuggestedQuestions({ onSelect, disabled }: SuggestedQuestionsProps) {
  const { t } = useTranslation();

  return (
    <div className="w-full max-w-2xl mx-auto">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-2.5 text-center">
        {t('assistant', 'suggestedQuestions')}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {SUGGESTION_KEYS.map((key) => {
          const q = t('assistant', key);
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(q)}
              className="flex items-center gap-2 text-left px-3 py-2.5 rounded-xl border border-gray-200 bg-white hover:border-[#0052cc] hover:bg-blue-50/40 text-xs text-[#091e42] font-medium transition disabled:opacity-50 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#0052cc] shrink-0" />
              <span>{q}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

