import { useEffect, useState } from 'react';
import { useLanguageStore } from '../../../store';
import { useAssistantStore } from '../store/assistant.store';
import type { VoiceLanguage } from '../types/assistant.types';
import { useVoiceRecorder } from './useVoiceRecorder';

export function useAssistant() {
  const store = useAssistantStore();
  const appLanguage = useLanguageStore((s) => s.language);
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguage>(
    appLanguage === 'hi' || appLanguage === 'mr' || appLanguage === 'en' ? appLanguage : 'auto'
  );

  const recorder = useVoiceRecorder((msg) => store.setError(msg));

  useEffect(() => {
    store.loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    store.setRecording(recorder.isRecording);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.isRecording]);

  const submitRecordedVoice = async () => {
    if (!recorder.recordedAudio || store.isLoading) return;
    const { blob, filename } = recorder.recordedAudio;
    const ok = await store.sendVoiceAudio(blob, filename, voiceLanguage);
    if (ok) {
      recorder.clearRecordedAudio();
    }
  };

  return {
    ...store,
    voiceLanguage,
    setVoiceLanguage,
    recorder,
    submitRecordedVoice,
  };
}
