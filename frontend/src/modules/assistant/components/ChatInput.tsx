import { useEffect, useState } from 'react';
import { Mic, RotateCcw, Send, Square, Trash2, Upload } from 'lucide-react';
import type { RecordedAudio } from '../hooks/useVoiceRecorder';
import type { VoiceDraft } from '../types/assistant.types';
import { useAuthStore, useTranslation } from '../../../store';

interface ChatInputProps {
  onSend: (message: string) => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onCancelRecording: () => void;
  onSendVoice: () => void;
  onDiscardVoice: () => void;
  onRetryVoice: () => void;
  onClearDraft: () => void;
  isLoading: boolean;
  isRecording: boolean;
  recordingDuration: number;
  recordedAudio: RecordedAudio | null;
  uploadProgress: number;
  voiceDraft: VoiceDraft | null;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ChatInput({
  onSend,
  onStartRecording,
  onStopRecording,
  onCancelRecording,
  onSendVoice,
  onDiscardVoice,
  onRetryVoice,
  onClearDraft,
  isLoading,
  isRecording,
  recordingDuration,
  recordedAudio,
  uploadProgress,
  voiceDraft,
}: ChatInputProps) {
  const { t } = useTranslation();
  const userId = useAuthStore((s) => s.user?.id);
  const draftKey = userId ? `lactoflow_chat_draft:${userId}` : null;
  const [text, setText] = useState(() =>
    draftKey && typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(draftKey) || '' : ''
  );

  useEffect(() => {
    if (!draftKey || typeof sessionStorage === 'undefined') {
      setText('');
      return;
    }
    setText(sessionStorage.getItem(draftKey) || '');
  }, [draftKey]);

  const updateText = (val: string) => {
    setText(val);
    if (draftKey && typeof sessionStorage !== 'undefined') {
      if (val) {
        sessionStorage.setItem(draftKey, val);
      } else {
        sessionStorage.removeItem(draftKey);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || isLoading || isRecording) return;
    onSend(trimmed);
    updateText('');
  };

  return (
    <div className="p-3 border-t border-gray-200 bg-white shrink-0 space-y-2">
      {/* Recording in progress bar */}
      {isRecording && (
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs">
          <div className="flex items-center gap-2 text-red-700 font-semibold">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping" />
            <span>{t('assistant', 'recording')} {formatDuration(recordingDuration)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancelRecording}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-100 font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t('assistant', 'cancel')}
            </button>
            <button
              type="button"
              onClick={onStopRecording}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 font-semibold cursor-pointer"
            >
              <Square className="w-3 h-3" />
              {t('assistant', 'stop')}
            </button>
          </div>
        </div>
      )}

      {/* Recorded audio preview before upload */}
      {!isRecording && recordedAudio && (
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50/60 border border-blue-200 text-xs">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <audio
              controls
              src={recordedAudio.url}
              className="h-8 max-w-full sm:max-w-[260px]"
            />
            <span className="text-[11px] text-gray-600 shrink-0">
              {formatDuration(recordedAudio.durationSeconds)}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isLoading}
              onClick={onDiscardVoice}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 disabled:opacity-50 font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t('assistant', 'discard')}
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={onSendVoice}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0052cc] text-white hover:bg-[#0747a6] disabled:opacity-50 font-semibold cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {isLoading ? `${t('assistant', 'uploading')} ${uploadProgress}%` : t('assistant', 'sendVoice')}
            </button>
          </div>
        </div>
      )}

      {/* Upload progress bar */}
      {isLoading && uploadProgress > 0 && uploadProgress < 100 && (
        <div className="max-w-4xl mx-auto">
          <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0052cc] transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Failed / offline voice draft retry bar */}
      {!isRecording && !isLoading && voiceDraft?.awaitingRetry && (
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <span>{t('assistant', 'voiceDraftAwaitingRetry')}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClearDraft}
              className="px-2 py-1 rounded border border-amber-300 bg-white text-amber-800 hover:bg-amber-100 cursor-pointer"
            >
              {t('assistant', 'discard')}
            </button>
            <button
              type="button"
              onClick={onRetryVoice}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-600 text-white hover:bg-amber-700 font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {t('assistant', 'retry')}
            </button>
          </div>
        </div>
      )}

      {/* Standard text + mic input row */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 max-w-4xl mx-auto"
      >
        <button
          type="button"
          onClick={isRecording ? onStopRecording : onStartRecording}
          disabled={isLoading}
          title={isRecording ? t('assistant', 'stopRecording') : t('assistant', 'recordVoice')}
          aria-label={isRecording ? t('assistant', 'stopRecording') : t('assistant', 'recordVoice')}
          className={`p-2.5 rounded-xl border transition cursor-pointer disabled:opacity-50 ${
            isRecording
              ? 'bg-red-50 border-red-300 text-red-600'
              : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
          }`}
        >
          {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <input
          type="text"
          value={text}
          onChange={(e) => updateText(e.target.value)}
          disabled={isLoading || isRecording}
          placeholder={t('assistant', 'inputPlaceholder')}
          className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-[#fafbfc] text-xs text-[#091e42] placeholder:text-gray-400 focus:outline-none focus:border-[#0052cc] focus:bg-white disabled:opacity-60"
        />

        <button
          type="submit"
          disabled={isLoading || isRecording || !text.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0052cc] text-white text-xs font-semibold hover:bg-[#0747a6] disabled:opacity-50 transition cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('assistant', 'send')}</span>
        </button>
      </form>
    </div>
  );
}
