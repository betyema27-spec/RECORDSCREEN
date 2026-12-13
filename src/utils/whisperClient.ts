import type { SubtitleCue, SubtitleLanguage } from '../types/studio';
import { splitTranscriptToCues } from './subtitleHelpers';

export interface WhisperChunk {
  timestamp: [number, number | null];
  text: string;
}

type ProgressListener = (pct: number, label: string) => void;

let workerInstance: Worker | null = null;
let modelReady = false;
const progressListeners = new Set<ProgressListener>();
const pendingRequests = new Map<
  string,
  {
    resolve: (res: { text: string; chunks: WhisperChunk[] }) => void;
    reject: (err: Error) => void;
  }
>();
let readyWaiters: { resolve: () => void; reject: (err: Error) => void }[] = [];

function ensureWorker(): Worker {
  if (workerInstance) return workerInstance;

  const w = new Worker(new URL('../workers/whisperWorker.ts', import.meta.url), {
    type: 'module',
  });

  w.onmessage = (event: MessageEvent) => {
    const msg = event.data as
      | { type: 'progress'; progress: number; file?: string }
      | { type: 'ready' }
      | { type: 'result'; id: string; text: string; chunks: WhisperChunk[] }
      | { type: 'error'; id?: string; error: string };

    if (msg.type === 'progress') {
      const label = `Descargando modelo Whisper en navegador (${msg.progress}%)...`;
      progressListeners.forEach((cb) => cb(msg.progress, label));
    } else if (msg.type === 'ready') {
      modelReady = true;
      progressListeners.forEach((cb) => cb(100, 'Modelo Whisper listo en navegador'));
      readyWaiters.forEach((r) => r.resolve());
      readyWaiters = [];
    } else if (msg.type === 'result') {
      const req = pendingRequests.get(msg.id);
      if (req) {
        pendingRequests.delete(msg.id);
        req.resolve({ text: msg.text, chunks: msg.chunks || [] });
      }
    } else if (msg.type === 'error') {
      if (msg.id) {
        const req = pendingRequests.get(msg.id);
        if (req) {
          pendingRequests.delete(msg.id);
          req.reject(new Error(msg.error));
        }
      } else {
        readyWaiters.forEach((r) => r.reject(new Error(msg.error)));
        readyWaiters = [];
      }
    }
  };

  workerInstance = w;
  return w;
}

export function isLocalWhisperReady(): boolean {
  return modelReady;
}

export async function loadLocalWhisperModel(onProgress?: ProgressListener): Promise<void> {
  if (modelReady) {
    onProgress?.(100, 'Modelo Whisper listo en navegador');
    return;
  }
  const w = ensureWorker();
  if (onProgress) progressListeners.add(onProgress);

  try {
    await new Promise<void>((resolve, reject) => {
      readyWaiters.push({ resolve, reject });
      onProgress?.(2, 'Iniciando descarga de Whisper local...');
      w.postMessage({ type: 'load' });
    });
  } finally {
    if (onProgress) progressListeners.delete(onProgress);
  }
}

export function cleanWhisperText(raw: string): string {
  const cleaned = raw
    .replace(/\[BLANK_AUDIO\]/gi, '')
    .replace(/\[SILENCE\]/gi, '')
    .replace(/\(silencio\)/gi, '')
    .replace(/\(música\)/gi, '')
    .replace(/\[música\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned;
}

export async function transcribeAudioWithLocalWhisper(
  audio16k: Float32Array,
  language: SubtitleLanguage,
  returnTimestamps: boolean,
  onProgress?: ProgressListener,
): Promise<{ text: string; chunks: WhisperChunk[] }> {
  const w = ensureWorker();
  if (onProgress) progressListeners.add(onProgress);

  const id = crypto.randomUUID();
  try {
    return await new Promise<{ text: string; chunks: WhisperChunk[] }>((resolve, reject) => {
      pendingRequests.set(id, { resolve, reject });
      const copy = new Float32Array(audio16k);
      w.postMessage(
        {
          type: 'transcribe',
          id,
          audio: copy,
          language,
          returnTimestamps,
        },
        [copy.buffer],
      );
    });
  } finally {
    if (onProgress) progressListeners.delete(onProgress);
  }
}

export async function extract16kMonoAudioFromBlob(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const decodeCtx = new AudioContext();
  try {
    const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer);
    const targetSampleRate = 16000;
    const frameCount = Math.max(1, Math.ceil(audioBuffer.duration * targetSampleRate));
    const offline = new OfflineAudioContext(1, frameCount, targetSampleRate);
    const source = offline.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    decodeCtx.close().catch(() => {});
  }
}

export async function transcribeRecordingBlobWithWhisper(
  blob: Blob,
  language: SubtitleLanguage,
  maxLines: number,
  durationMsFallback: number,
  onProgress?: ProgressListener,
): Promise<SubtitleCue[]> {
  onProgress?.(5, 'Extrayendo pista de audio del video...');
  const pcm16k = await extract16kMonoAudioFromBlob(blob);

  if (!modelReady) {
    await loadLocalWhisperModel(onProgress);
  }

  onProgress?.(60, 'Transcribiendo audio localmente en el navegador...');
  const { text, chunks } = await transcribeAudioWithLocalWhisper(
    pcm16k,
    language,
    true,
    onProgress,
  );

  const resultCues: SubtitleCue[] = [];
  if (chunks && chunks.length > 0) {
    for (const chunk of chunks) {
      const cleaned = cleanWhisperText(chunk.text);
      if (!cleaned) continue;
      const startSec = Math.max(0, chunk.timestamp?.[0] ?? 0);
      const endSec =
        chunk.timestamp?.[1] !== null && chunk.timestamp?.[1] !== undefined
          ? Math.max(startSec + 0.6, chunk.timestamp[1])
          : startSec + Math.max(1.2, cleaned.length * 0.06);
      const created = splitTranscriptToCues(
        cleaned,
        startSec * 1000,
        endSec * 1000,
        maxLines,
      );
      resultCues.push(...created);
    }
  } else {
    const cleaned = cleanWhisperText(text);
    if (cleaned) {
      resultCues.push(
        ...splitTranscriptToCues(cleaned, 0, Math.max(1500, durationMsFallback), maxLines),
      );
    }
  }

  onProgress?.(100, 'Transcripción completada');
  return resultCues;
}
