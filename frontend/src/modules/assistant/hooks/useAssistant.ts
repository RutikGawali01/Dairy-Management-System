import { useEffect, useRef } from 'react';
import { useAssistantStore } from '../store/assistant.store';

export function useAssistant() {
  const store = useAssistantStore();
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    store.loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleVoiceInput = (onTranscript: (text: string) => void) => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      useAssistantStore.setState({
        error: 'Voice input is not supported in this browser. Please type your message.',
      });
      return;
    }

    if (store.isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      store.setRecording(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => store.setRecording(true);
    recognition.onend = () => store.setRecording(false);
    recognition.onerror = () => {
      store.setRecording(false);
      useAssistantStore.setState({ error: 'Could not capture voice input. Please try again.' });
    };
    recognition.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript;
      if (transcript) {
        onTranscript(transcript);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  return {
    ...store,
    toggleVoiceInput,
  };
}

