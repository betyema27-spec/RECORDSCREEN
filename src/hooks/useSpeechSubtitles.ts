import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  RecordingStatus,
  SubtitleCue,
  SubtitleEngine,
  SubtitleLanguage,
} from '../types/studio';
import { splitTranscriptToCues } from '../utils/subtitleHelpers';
import {
  cleanWhisperText,
  isLocalWhisperReady,
  loadLocalWhisperModel,
  transcribeAudioWithLocalWhisper,
} from '../utils/whisperClient';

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

function downsampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === 16000) return new Float32Array(input);
  const ratio = inputRate / 16000;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[idx] ?? 0;
    const b = input[Math.min(idx + 1, input.length - 1)] ?? a;
    output[i] = a + (b - a) * frac;
  }
  return output;
}

function concatFloat32(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

interface UseSpeechSubtitlesParams {
  enabled: boolean;
  engine: SubtitleEngine;
  language: SubtitleLanguage;
  maxLines: number;
  status: RecordingStatus;
  micStream: MediaStream | null;
  micDeviceId: string;
  getRecordingElapsedMs: () => number;
  isTesting: boolean;
  onError?: (msg: string) => void;
}

export type WhisperModelState = 'idle' | 'loading' | 'ready' | 'error';

export function useSpeechSubtitles({
  enabled,
  engine,
  language,
  maxLines,
  status,
  micStream,
  micDeviceId,
  getRecordingElapsedMs,
  isTesting,
  onError,
}: UseSpeechSubtitlesParams) {
  const webSpeechSupported = Boolean(getSpeechRecognitionCtor());

  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [interimText, setInterimText] = useState<string>('');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [whisperState, setWhisperState] = useState<WhisperModelState>(
    isLocalWhisperReady() ? 'ready' : 'idle',
  );
  const [whisperProgress, setWhisperProgress] = useState<number>(
    isLocalWhisperReady() ? 100 : 0,
  );
  const [whisperLabel, setWhisperLabel] = useState<string>('');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const shouldBeRunningRef = useRef<boolean>(false);
  const modeRef = useRef<'recording' | 'testing' | 'off'>('off');
  const utteranceStartMsRef = useRef<number | null>(null);
  const interimTextRef = useRef<string>('');
  const cuesRef = useRef<SubtitleCue[]>([]);
  const restartTimerRef = useRef<number | null>(null);

  // Whisper live audio capture refs
  const whisperAudioCtxRef = useRef<AudioContext | null>(null);
  const whisperOwnedStreamRef = useRef<MediaStream | null>(null);
  const whisperProcRef = useRef<ScriptProcessorNode | null>(null);
  const whisperQueueRef = useRef<Promise<void>>(Promise.resolve());
  const flushWhisperSegmentRef = useRef<(() => void) | null>(null);

  const getElapsedRef = useRef(getRecordingElapsedMs);
  getElapsedRef.current = getRecordingElapsedMs;

  const languageRef = useRef(language);
  languageRef.current = language;

  const maxLinesRef = useRef(maxLines);
  maxLinesRef.current = maxLines;

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const commitTextAsCues = useCallback((text: string, startMs: number, endMs: number) => {
    const newCues = splitTranscriptToCues(text, startMs, endMs, maxLinesRef.current);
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

  const stopWebSpeechInstance = useCallback(() => {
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
        // Ignore
      }
    }
    setIsListening(false);
  }, []);

  const stopWhisperCapture = useCallback(() => {
    flushWhisperSegmentRef.current?.();
    flushWhisperSegmentRef.current = null;

    if (whisperProcRef.current) {
      whisperProcRef.current.disconnect();
      whisperProcRef.current.onaudioprocess = null;
      whisperProcRef.current = null;
    }
    if (whisperAudioCtxRef.current) {
      whisperAudioCtxRef.current.close().catch(() => {});
      whisperAudioCtxRef.current = null;
    }
    if (whisperOwnedStreamRef.current) {
      whisperOwnedStreamRef.current.getTracks().forEach((t) => t.stop());
      whisperOwnedStreamRef.current = null;
    }
    setIsListening(false);
  }, []);

  const preloadWhisper = useCallback(async () => {
    if (isLocalWhisperReady()) {
      setWhisperState('ready');
      setWhisperProgress(100);
      setWhisperLabel('Modelo Whisper listo en navegador');
      return;
    }
    setWhisperState('loading');
    setSpeechError(null);
    try {
      await loadLocalWhisperModel((pct, label) => {
        setWhisperProgress(pct);
        setWhisperLabel(label);
      });
      setWhisperState('ready');
      setWhisperProgress(100);
      setWhisperLabel('Modelo Whisper listo en navegador');
    } catch (err) {
      setWhisperState('error');
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el modelo Whisper en el navegador.';
      setSpeechError(msg);
    }
  }, []);

  const startWebSpeechInstance = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setSpeechError(
        'El dictado directo no está disponible en este navegador. Cambia al motor "Whisper local" para transcribir sin APIs.',
      );
      return;
    }

    if (recognitionRef.current) {
      stopWebSpeechInstance();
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
          'El servicio de dictado directo fue denegado o no está disponible en Chromium. Puedes usar el motor "Whisper local" directamente en el navegador.';
        setSpeechError(msg);
        onErrorRef.current?.(msg);
        setIsListening(false);
        return;
      }
      if (code === 'audio-capture') {
        setSpeechError('No se detectó un micrófono disponible para el dictado de voz.');
        return;
      }
      if (code === 'network') {
        setSpeechError(
          'Dictado directo sin conexión al servicio de voz (común en Chromium). Cambia a "Whisper local" para transcribir sin red.',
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
            startWebSpeechInstance();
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
  }, [commitTextAsCues, flushInterimToCues, stopWebSpeechInstance]);

  const startWhisperCapture = useCallback(async () => {
    stopWhisperCapture();
    setSpeechError(null);

    try {
      await preloadWhisper();

      let captureStream = micStream;
      if (!captureStream || captureStream.getAudioTracks().length === 0) {
        captureStream = await navigator.mediaDevices.getUserMedia({
          audio: micDeviceId
            ? { deviceId: { exact: micDeviceId }, echoCancellation: true, noiseSuppression: true }
            : { echoCancellation: true, noiseSuppression: true },
          video: false,
        });
        whisperOwnedStreamRef.current = captureStream;
      }

      const audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      whisperAudioCtxRef.current = audioCtx;

      const source = audioCtx.createMediaStreamSource(captureStream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(audioCtx.destination);
      whisperProcRef.current = processor;

      let segmentChunks: Float32Array[] = [];
      let segmentSamples = 0;
      let speechDetected = false;
      let segStartMs = 0;
      let lastSpeechTimestamp = 0;

      const enqueueTranscription = (pcm: Float32Array, sMs: number, eMs: number, modeSnapshot: 'recording' | 'testing' | 'off') => {
        if (pcm.length < 16000 * 0.45) return;
        whisperQueueRef.current = whisperQueueRef.current.then(async () => {
          try {
            const res = await transcribeAudioWithLocalWhisper(
              pcm,
              languageRef.current,
              false,
            );
            const cleaned = cleanWhisperText(res.text);
            if (!cleaned) return;
            if (modeSnapshot === 'recording') {
              commitTextAsCues(cleaned, sMs, Math.max(sMs + 700, eMs));
            } else if (modeSnapshot === 'testing') {
              setInterimText(cleaned);
            }
          } catch {
            // Ignorar fallo aislado de segmento
          }
        });
      };

      const flushSegment = () => {
        if (!speechDetected || segmentSamples < 16000 * 0.45) {
          segmentChunks = [];
          segmentSamples = 0;
          speechDetected = false;
          return;
        }
        const merged = concatFloat32(segmentChunks);
        const endMs = getElapsedRef.current();
        const startMs = segStartMs;
        const modeSnap = modeRef.current;

        segmentChunks = [];
        segmentSamples = 0;
        speechDetected = false;

        enqueueTranscription(merged, startMs, endMs, modeSnap);
      };

      flushWhisperSegmentRef.current = flushSegment;

      processor.onaudioprocess = (ev) => {
        if (modeRef.current === 'off') return;
        const input = ev.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) {
          sumSq += input[i] * input[i];
        }
        const rms = Math.sqrt(sumSq / input.length);
        const now = performance.now();
        const resampled = downsampleTo16k(input, audioCtx.sampleRate);

        if (rms > 0.012) {
          if (!speechDetected) {
            speechDetected = true;
            segStartMs = Math.max(0, getElapsedRef.current() - 150);
          }
          lastSpeechTimestamp = now;
        }

        if (speechDetected) {
          segmentChunks.push(resampled);
          segmentSamples += resampled.length;
          const durationSec = segmentSamples / 16000;
          const silenceMs = now - lastSpeechTimestamp;

          if ((silenceMs > 750 && durationSec >= 1.2) || durationSec >= 5.2) {
            flushSegment();
          }
        }
      };

      setIsListening(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar la captura de audio para Whisper local.';
      setSpeechError(msg);
      stopWhisperCapture();
    }
  }, [commitTextAsCues, micDeviceId, micStream, preloadWhisper, stopWhisperCapture]);

  // Sincronizar ciclo de vida con status de grabación, motor y prueba en vivo
  useEffect(() => {
    const shouldRunRecording = status === 'recording' && enabled;
    const shouldRunTesting = status === 'idle' && isTesting && enabled;

    if (shouldRunRecording || shouldRunTesting) {
      modeRef.current = shouldRunRecording ? 'recording' : 'testing';

      if (engine === 'webspeech') {
        stopWhisperCapture();
        if (!recognitionRef.current) {
          startWebSpeechInstance();
        }
      } else {
        stopWebSpeechInstance();
        if (!whisperProcRef.current) {
          startWhisperCapture();
        }
      }
      return;
    }

    if (status === 'paused') {
      flushInterimToCues();
      flushWhisperSegmentRef.current?.();
      modeRef.current = 'off';
      stopWebSpeechInstance();
      stopWhisperCapture();
      return;
    }

    if (status === 'idle') {
      if (modeRef.current === 'recording') {
        flushInterimToCues();
      }
      modeRef.current = 'off';
      stopWebSpeechInstance();
      stopWhisperCapture();
    }
  }, [
    enabled,
    engine,
    flushInterimToCues,
    isTesting,
    startWebSpeechInstance,
    startWhisperCapture,
    status,
    stopWebSpeechInstance,
    stopWhisperCapture,
  ]);

  // Reiniciar si cambia el idioma mientras escucha en Web Speech
  useEffect(() => {
    if (engine === 'webspeech' && shouldBeRunningRef.current && recognitionRef.current) {
      startWebSpeechInstance();
    }
  }, [engine, language, startWebSpeechInstance]);

  useEffect(() => {
    return () => {
      stopWebSpeechInstance();
      stopWhisperCapture();
    };
  }, [stopWebSpeechInstance, stopWhisperCapture]);

  const resetCues = useCallback(() => {
    cuesRef.current = [];
    setCues([]);
    interimTextRef.current = '';
    utteranceStartMsRef.current = null;
    setInterimText('');
  }, []);

  const finalizeAndGetCues = useCallback((): SubtitleCue[] => {
    flushInterimToCues();
    stopWebSpeechInstance();
    stopWhisperCapture();
    modeRef.current = 'off';
    return [...cuesRef.current];
  }, [flushInterimToCues, stopWebSpeechInstance, stopWhisperCapture]);

  return {
    isSupported: engine === 'whisper' ? true : webSpeechSupported,
    webSpeechSupported,
    isListening,
    speechError,
    cues,
    interimText,
    whisperState,
    whisperProgress,
    whisperLabel,
    preloadWhisper,
    resetCues,
    finalizeAndGetCues,
  };
}
