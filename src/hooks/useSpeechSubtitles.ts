import { useCallback, useEffect, useRef, useState } from 'react';
import type { RecordingStatus, SubtitleCue, SubtitleLanguage } from '../types/studio';
import { splitTranscriptToCues } from '../utils/subtitleHelpers';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: ((ev: Event) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((ev: Event) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface UseSpeechSubtitlesParams {
  enabled: boolean;
  language: SubtitleLanguage;
  status: RecordingStatus;
  getRecordingElapsedMs: () => number;
  isTesting: boolean;
  onError?: (msg: string) => void;
}

export function useSpeechSubtitles({
  enabled,
  language,
  status,
  getRecordingElapsedMs,
  isTesting,
  onError,
}: UseSpeechSubtitlesParams) {
  const isSupported = Boolean(getSpeechRecognitionCtor());

  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [interimText, setInterimText] = useState<string>('');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldBeRunningRef = useRef<boolean>(false);
  const modeRef = useRef<'recording' | 'testing' | 'off'>('off');
  const utteranceStartMsRef = useRef<number | null>(null);
  const interimTextRef = useRef<string>('');
  const cuesRef = useRef<SubtitleCue[]>([]);
  const restartTimerRef = useRef<number | null>(null);

  const getElapsedRef = useRef(getRecordingElapsedMs);
  getElapsedRef.current = getRecordingElapsedMs;

  const languageRef = useRef(language);
  languageRef.current = language;

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const commitTextAsCues = useCallback((text: string, startMs: number, endMs: number) => {
    const newCues = splitTranscriptToCues(text, startMs, endMs);
    if (newCues.length === 0) return;
    cuesRef.current = [...cuesRef.current, ...newCues];
    setCues(cuesRef.current);
  }, []);

  const flushInterimToCues = useCallback(() => {
    const pending = interimTextRef.current.trim();
    if (pending && modeRef.current === 'recording') {
      const start = utteranceStartMsRef.current ?? Math.max(0, getElapsedRef.current() - 1200);
      const end = Math.max(start + 700, getElapsedRef.current());
      commitTextAsCues(pending, start, end);
    }
    interimTextRef.current = '';
    utteranceStartMsRef.current = null;
    setInterimText('');
  }, [commitTextAsCues]);

  const stopRecognitionInstance = useCallback(() => {
    shouldBeRunningRef.current = false;
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    setIsListening(false);
  }, []);

  const startRecognitionInstance = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError(
        'El dictado directo en el navegador requiere Google Chrome o Microsoft Edge.',
      );
      return;
    }

    if (recognitionRef.current) {
      stopRecognitionInstance();
    }

    shouldBeRunningRef.current = true;
    setSpeechError(null);

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = languageRef.current;

    rec.onstart = () => {
      setIsListening(true);
      setSpeechError(null);
    };

    rec.onresult = (event) => {
      let currentInterim = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript ?? '';
        if (!transcript) continue;

        if (res.isFinal) {
          const cleanFinal = transcript.trim();
          if (cleanFinal && modeRef.current === 'recording') {
            const nowMs = getElapsedRef.current();
            const startMs =
              utteranceStartMsRef.current !== null
                ? utteranceStartMsRef.current
                : Math.max(0, nowMs - Math.max(900, cleanFinal.length * 55));
            commitTextAsCues(cleanFinal, startMs, Math.max(startMs + 700, nowMs));
          }
          utteranceStartMsRef.current = null;
        } else {
          if (utteranceStartMsRef.current === null && modeRef.current === 'recording') {
            utteranceStartMsRef.current = getElapsedRef.current();
          }
          currentInterim += transcript;
        }
      }

      const trimmedInterim = currentInterim.trim();
      interimTextRef.current = trimmedInterim;
      setInterimText(trimmedInterim);
    };

    rec.onerror = (event) => {
      const code = event.error;
      if (code === 'no-speech' || code === 'aborted') {
        return;
      }
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        shouldBeRunningRef.current = false;
        const msg =
          'Permiso de micrófono denegado para el dictado de subtítulos. Habilita el acceso en Google Chrome.';
        setSpeechError(msg);
        onErrorRef.current?.(msg);
        setIsListening(false);
        return;
      }
      if (code === 'audio-capture') {
        const msg = 'No se detectó un micrófono disponible para el dictado de voz.';
        setSpeechError(msg);
        return;
      }
      if (code === 'network') {
        setSpeechError(
          'El motor de dictado de Chrome perdió conexión momentánea. Reintentando...',
        );
      }
    };

    rec.onend = () => {
      setIsListening(false);
      if (interimTextRef.current && modeRef.current === 'recording') {
        flushInterimToCues();
      }
      if (shouldBeRunningRef.current) {
        restartTimerRef.current = window.setTimeout(() => {
          if (shouldBeRunningRef.current) {
            startRecognitionInstance();
          }
        }, 180);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      // Silenciar error si ya estaba iniciando
    }
  }, [commitTextAsCues, flushInterimToCues, stopRecognitionInstance]);

  // Sincronizar ciclo de vida con status de grabación y prueba en vivo
  useEffect(() => {
    if (status === 'recording' && enabled) {
      modeRef.current = 'recording';
      if (!recognitionRef.current) {
        startRecognitionInstance();
      }
      return;
    }

    if (status === 'paused') {
      flushInterimToCues();
      modeRef.current = 'off';
      stopRecognitionInstance();
      return;
    }

    if (status === 'idle') {
      if (modeRef.current === 'recording') {
        flushInterimToCues();
      }
      if (isTesting && enabled) {
        modeRef.current = 'testing';
        if (!recognitionRef.current) {
          startRecognitionInstance();
        }
      } else {
        modeRef.current = 'off';
        stopRecognitionInstance();
      }
    }
  }, [
    enabled,
    flushInterimToCues,
    isTesting,
    startRecognitionInstance,
    status,
    stopRecognitionInstance,
  ]);

  // Reiniciar si cambia el idioma mientras escucha
  useEffect(() => {
    if (shouldBeRunningRef.current && recognitionRef.current) {
      startRecognitionInstance();
    }
  }, [language, startRecognitionInstance]);

  useEffect(() => {
    return () => {
      stopRecognitionInstance();
    };
  }, [stopRecognitionInstance]);

  const resetCues = useCallback(() => {
    cuesRef.current = [];
    setCues([]);
    interimTextRef.current = '';
    utteranceStartMsRef.current = null;
    setInterimText('');
  }, []);

  const finalizeAndGetCues = useCallback((): SubtitleCue[] => {
    flushInterimToCues();
    stopRecognitionInstance();
    modeRef.current = 'off';
    return [...cuesRef.current];
  }, [flushInterimToCues, stopRecognitionInstance]);

  return {
    isSupported,
    isListening,
    speechError,
    cues,
    interimText,
    resetCues,
    finalizeAndGetCues,
  };
}
