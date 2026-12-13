import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

env.allowLocalModels = false;
env.useBrowserCache = true;

let transcriberPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null;
let loadedInstance: AutomaticSpeechRecognitionPipeline | null = null;

const MODEL_ID = 'Xenova/whisper-tiny';

function mapWhisperLanguage(langCode: string): string {
  if (langCode.startsWith('es')) return 'spanish';
  if (langCode.startsWith('en')) return 'english';
  if (langCode.startsWith('pt')) return 'portuguese';
  if (langCode.startsWith('fr')) return 'french';
  return 'spanish';
}

async function getTranscriber(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (loadedInstance) return loadedInstance;
  if (transcriberPromise) return transcriberPromise;

  const fileProgress: Record<string, number> = {};

  transcriberPromise = pipeline('automatic-speech-recognition', MODEL_ID, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (info) => {
      if (info.status === 'progress' && typeof info.progress === 'number') {
        const key = info.file || 'model';
        fileProgress[key] = info.progress;
        const values = Object.values(fileProgress);
        const avg = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
        self.postMessage({
          type: 'progress',
          progress: Math.min(99, Math.round(avg)),
          file: info.file || '',
        });
      }
    },
  })
    .then((inst) => {
      loadedInstance = inst;
      self.postMessage({ type: 'ready' });
      return inst;
    })
    .catch((err) => {
      transcriberPromise = null;
      throw err;
    });

  return transcriberPromise;
}

self.onmessage = async (event: MessageEvent) => {
  const data = event.data as
    | { type: 'load' }
    | {
        type: 'transcribe';
        id: string;
        audio: Float32Array;
        language: string;
        returnTimestamps?: boolean;
      };

  if (data.type === 'load') {
    try {
      await getTranscriber();
      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : 'No se pudo cargar Whisper local.',
      });
    }
    return;
  }

  if (data.type === 'transcribe') {
    try {
      const transcriber = await getTranscriber();
      const output = await transcriber(data.audio, {
        language: mapWhisperLanguage(data.language),
        task: 'transcribe',
        return_timestamps: Boolean(data.returnTimestamps),
        chunk_length_s: 28,
        stride_length_s: 4,
      });

      const single = Array.isArray(output) ? output[0] : output;
      self.postMessage({
        type: 'result',
        id: data.id,
        text: single?.text || '',
        chunks: single?.chunks || [],
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id: data.id,
        error: err instanceof Error ? err.message : 'Error al transcribir audio en el navegador.',
      });
    }
  }
};
