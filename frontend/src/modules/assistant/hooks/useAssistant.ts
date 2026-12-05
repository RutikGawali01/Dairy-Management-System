import { useEffect } from 'react';
import { useAssistantStore } from '../store/assistant.store';
import { useVoiceRecorder } from './useVoiceRecorder';

export function useAssistant() {
  const store = useAssistantStore();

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
    const ok = await store.sendVoiceAudio(blob, filename, 'auto');
    if (ok) {
      recorder.clearRecordedAudio();
    }
  };

  return {
    ...store,
    recorder,
    submitRecordedVoice,
  };
}
