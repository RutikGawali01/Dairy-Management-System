import { PanelLeft, Plus, Sparkles } from 'lucide-react';
import { useTranslation } from '../../../store';

interface AssistantHeaderProps {
  onNewConversation: () => void;
  onToggleHistory: () => void;
  isLoading: boolean;
}

export function AssistantHeader({
  onNewConversation,
  onToggleHistory,
  isLoading,
}: AssistantHeaderProps) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-gray-200 bg-white shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleHistory}
          className="lg:hidden p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition cursor-pointer"
          title={t('assistant', 'conversationHistory')}
        >
          <PanelLeft className="w-4 h-4" />
        </button>
        <div className="w-9 h-9 rounded-xl bg-[#0052cc] flex items-center justify-center text-white shadow-sm shrink-0">
          <Sparkles className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[#091e42] truncate">
            {t('assistant', 'title')}
          </h2>
          <p className="text-[11px] text-gray-500 truncate hidden sm:block">
            {t('assistant', 'subtitle')}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onNewConversation}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0052cc] text-white hover:bg-[#0747a6] disabled:opacity-50 transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('assistant', 'newConversation')}</span>
        </button>
      </div>
    </div>
  );
}
