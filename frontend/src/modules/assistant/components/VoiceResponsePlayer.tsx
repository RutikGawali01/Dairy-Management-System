import { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { useLanguageStore } from '../../../store';
import { assistantApi } from '../services/assistant.api';
import { useAssistantStore } from '../store/assistant.store';
import type { SpeechInfo } from '../types/assistant.types';

export type PlaybackState =
  | 'idle'
  | 'generating'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'completed'
  | 'failed';

interface VoiceResponsePlayerProps {
  messageId: string;
  text: string;
  initialSpeech?: SpeechInfo | null;
  autoPlay?: boolean;
}

function formatAudioTime(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return '';
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function VoiceResponsePlayer({
  messageId,
  text,
  initialSpeech,
  autoPlay = false,
}: VoiceResponsePlayerProps) {
  const language = useLanguageStore((s) => s.language);
  const activeAudioMessageId = useAssistantStore((s) => s.activeAudioMessageId);
  const setActiveAudioMessageId = useAssistantStore((s) => s.setActiveAudioMessageId);

  const [playbackState, setPlaybackState] = useState<PlaybackState>(
    initialSpeech && initialSpeech.success === false ? 'failed' : 'idle'
  );
  const [speechError, setSpeechError] = useState<string | null>(
    initialSpeech && initialSpeech.success === false
      ? initialSpeech.error || 'Audio generation failed'
      : null
  );
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [speechInfo, setSpeechInfo] = useState<SpeechInfo | null>(initialSpeech ?? null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const autoPlayedRef = useRef(false);

  const releaseAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onloadedmetadata = null;
      audioRef.current = null;
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseAudio();
    };
  }, []);

  // Stop this player if another assistant message begins playing
  useEffect(() => {
    if (activeAudioMessageId !== messageId && (playbackState === 'playing' || playbackState === 'paused')) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setPlaybackState('idle');
    }
  }, [activeAudioMessageId, messageId, playbackState]);

  const loadAndPlay = async (forceRegenerate = false) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false && !blobUrlRef.current) {
      setPlaybackState('failed');
      setSpeechError('Offline. Connect to the internet and click Retry.');
      return;
    }

    setActiveAudioMessageId(messageId);
    setSpeechError(null);

    try {
      // Reuse existing loaded audio if already fetched
      if (audioRef.current && blobUrlRef.current && !forceRegenerate) {
        audioRef.current.currentTime = 0;
        await audioRef.current.play();
        if (mountedRef.current) setPlaybackState('playing');
        return;
      }

      let currentSpeech = speechInfo;
      if (!currentSpeech || !currentSpeech.success || !currentSpeech.audioUrl || forceRegenerate) {
        if (mountedRef.current) setPlaybackState('generating');
        const effectiveLang =
          currentSpeech?.language ||
          (/[\u0900-\u097F]/.test(text)
            ? /[\u0933]|आहे|नाही|आजचे|दाखवा|संकलन|मला|तुमचे|रुपये|झाले/.test(text)
              ? 'mr'
              : 'hi'
            : language);
        currentSpeech = await assistantApi.generateSpeech(text, effectiveLang);
        if (!mountedRef.current) return;
        setSpeechInfo(currentSpeech);
        if (!currentSpeech.success || !currentSpeech.audioUrl) {
          throw new Error(currentSpeech.error || 'Speech generation failed');
        }
      }

      if (mountedRef.current) setPlaybackState('loading');
      const blob = await assistantApi.fetchSpeechAudioBlob(currentSpeech.audioUrl);
      if (!mountedRef.current) return;

      releaseAudio();
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;

      const audio = new Audio(url);
      audio.onloadedmetadata = () => {
        if (mountedRef.current && Number.isFinite(audio.duration)) {
          setDurationSec(audio.duration);
        }
      };
      audio.onended = () => {
        if (mountedRef.current) {
          setPlaybackState('completed');
          setActiveAudioMessageId(null);
        }
      };
      audio.onerror = () => {
        if (mountedRef.current) {
          setPlaybackState('failed');
          setSpeechError('Audio playback failed. Click Retry to regenerate.');
          setActiveAudioMessageId(null);
        }
      };

      audioRef.current = audio;
      try {
        await audio.play();
        if (mountedRef.current) setPlaybackState('playing');
      } catch {
        // Browser autoplay policy blocked immediate playback; allow manual Play
        if (mountedRef.current) {
          setPlaybackState('paused');
          setSpeechError('Autoplay blocked by browser. Click Play to listen.');
        }
      }
    } catch (err: any) {
      if (mountedRef.current) {
        setPlaybackState('failed');
        setSpeechError(err?.message || 'Unable to generate or play audio.');
        setActiveAudioMessageId(null);
      }
    }
  };

  const handlePause = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      setPlaybackState('paused');
    }
  };

  const handleResume = async () => {
    if (audioRef.current) {
      setActiveAudioMessageId(messageId);
      setSpeechError(null);
      try {
        await audioRef.current.play();
        setPlaybackState('playing');
      } catch {
        setSpeechError('Click Play to resume audio.');
      }
    }
  };

  const handleStop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setActiveAudioMessageId(null);
    setPlaybackState('idle');
  };

  useEffect(() => {
    if (autoPlay && !autoPlayedRef.current && initialSpeech?.success && initialSpeech?.audioUrl) {
      autoPlayedRef.current = true;
      void loadAndPlay(false);
    }
  }, [autoPlay, initialSpeech?.success, initialSpeech?.audioUrl]);

  const busy = playbackState === 'generating' || playbackState === 'loading';

  return (
    <div className="mt-2 pt-2 border-t border-gray-100 flex flex-col gap-1.5">
      <div className="flex items-center flex-wrap gap-1.5 text-[11px]">
        <Volume2 className="w-3.5 h-3.5 text-[#0052cc] shrink-0" />

        {busy && (
          <span className="inline-flex items-center gap-1 text-gray-500 font-medium">
            <Loader2 className="w-3 h-3 animate-spin" />
            {playbackState === 'generating' ? 'Generating voice...' : 'Loading audio...'}
          </span>
        )}

        {(playbackState === 'idle' || playbackState === 'completed') && (
          <button
            type="button"
            onClick={() => loadAndPlay(false)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-[#0052cc] hover:bg-blue-100 font-semibold cursor-pointer"
          >
            {playbackState === 'completed' ? (
              <>
                <RotateCcw className="w-3 h-3" /> Replay
              </>
            ) : (
              <>
                <Play className="w-3 h-3" /> Play
              </>
            )}
          </button>
        )}

        {playbackState === 'playing' && (
          <>
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-[#0052cc] hover:bg-blue-100 font-semibold cursor-pointer"
            >
              <Pause className="w-3 h-3" /> Pause
            </button>
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium cursor-pointer"
            >
              <Square className="w-2.5 h-2.5" /> Stop
            </button>
          </>
        )}

        {playbackState === 'paused' && (
          <>
            <button
              type="button"
              onClick={handleResume}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-[#0052cc] hover:bg-blue-100 font-semibold cursor-pointer"
            >
              <Play className="w-3 h-3" /> Resume
            </button>
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium cursor-pointer"
            >
              <Square className="w-2.5 h-2.5" /> Stop
            </button>
          </>
        )}

        {playbackState === 'failed' && (
          <button
            type="button"
            onClick={() => loadAndPlay(true)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 hover:bg-amber-100 font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Retry Audio
          </button>
        )}

        {durationSec !== null && (
          <span className="text-[10px] text-gray-400 ml-auto">
            {formatAudioTime(durationSec)}
          </span>
        )}
      </div>

      {speechError && (
        <div className="text-[10px] text-amber-700">{speechError}</div>
      )}
    </div>
  );
}

