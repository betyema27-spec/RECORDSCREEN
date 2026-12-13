import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  MkvOutputFormat,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_LOW,
  QUALITY_MEDIUM,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
  type AudioCodec,
  type OutputFormat,
  type VideoCodec,
} from 'mediabunny';
import type {
  ExportFormat,
  ExportQuality,
  ExportResolution,
  RecordingItem,
} from '../types/studio';
import { drawSubtitleOnCanvas, findActiveSubtitleCue } from './subtitleRenderer';

export type WebCodecsExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv';

function computeExportDimensions(
  srcW: number,
  srcH: number,
  resolution: ExportResolution,
): { width: number; height: number } {
  const maxHeight =
    resolution === '1080p'
      ? 1080
      : resolution === '720p'
      ? 720
      : resolution === '480p'
      ? 480
      : Infinity;

  let outW = Math.max(2, srcW || 1920);
  let outH = Math.max(2, srcH || 1080);

  if (outH > maxHeight) {
    const ratio = maxHeight / outH;
    outW = Math.round(outW * ratio);
    outH = Math.round(outH * ratio);
  }

  outW = Math.max(2, outW - (outW % 2));
  outH = Math.max(2, outH - (outH % 2));
  return { width: outW, height: outH };
}

export function canUseWebCodecsExport(format: ExportFormat): format is WebCodecsExportFormat {
  if (
    format !== 'mp4' &&
    format !== 'webm' &&
    format !== 'mov' &&
    format !== 'mkv'
  ) {
    return false;
  }

  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoDecoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined'
  );
}

async function ensureSubtitleFontLoaded(recording: RecordingItem): Promise<void> {
  try {
    const st = recording.subtitleStyle;
    await document.fonts.load(
      `${st.italic ? 'italic ' : ''}${st.fontWeight} 48px "${st.fontFamily}"`,
    );
    await document.fonts.ready;
  } catch {
    // Continuar con las tipografías ya disponibles
  }
}

function createMediabunnyOutputFormat(format: WebCodecsExportFormat): OutputFormat {
  switch (format) {
    case 'mp4':
      return new Mp4OutputFormat({ fastStart: 'in-memory' });
    case 'mov':
      return new MovOutputFormat({ fastStart: 'in-memory' });
    case 'mkv':
      return new MkvOutputFormat();
    case 'webm':
      return new WebMOutputFormat();
  }
}

function mapQuality(quality: ExportQuality) {
  switch (quality) {
    case 'high':
      return QUALITY_HIGH;
    case 'balanced':
      return QUALITY_MEDIUM;
    case 'compact':
      return QUALITY_LOW;
  }
}

async function pickPreferredVideoCodec(
  format: WebCodecsExportFormat,
  width: number,
  height: number,
  quality: ExportQuality,
): Promise<VideoCodec | undefined> {
  const q = mapQuality(quality);

  if (format === 'webm') {
    // VP8 suele codificar varias veces más rápido que VP9 en el navegador manteniendo buena nitidez
    const order: VideoCodec[] = quality === 'high' ? ['vp9', 'vp8', 'av1'] : ['vp8', 'vp9', 'av1'];
    for (const codec of order) {
      if (await canEncodeVideo(codec, { width, height, quality: q })) {
        return codec;
      }
    }
    return undefined;
  }

  // Para MP4 / MOV / MKV preferimos H.264 (AVC) por aceleración por hardware y compatibilidad universal
  const order: VideoCodec[] =
    format === 'mkv' ? ['avc', 'vp9', 'vp8', 'hevc', 'av1'] : ['avc', 'hevc', 'vp9', 'av1'];

  for (const codec of order) {
    if (await canEncodeVideo(codec, { width, height, quality: q })) {
      return codec;
    }
  }
  return undefined;
}

async function pickPreferredAudioCodec(
  format: WebCodecsExportFormat,
): Promise<AudioCodec | undefined> {
  const order: AudioCodec[] =
    format === 'webm'
      ? ['opus', 'vorbis']
      : format === 'mkv'
      ? ['opus', 'aac']
      : ['aac', 'opus'];

  for (const codec of order) {
    if (await canEncodeAudio(codec)) {
      return codec;
    }
  }
  return undefined;
}

/**
 * Exporta o incrusta subtítulos en una sola pasada fuera de tiempo real usando WebCodecs (acelerado por hardware).
 * Evita esperar 1x de reproducción y evita doble recodificación con ffmpeg.wasm.
 */
export async function exportRecordingWithWebCodecs(
  recording: RecordingItem,
  format: WebCodecsExportFormat,
  resolution: ExportResolution,
  quality: ExportQuality,
  burnSubtitles: boolean,
  onProgress?: (pct: number, label: string) => void,
): Promise<Blob> {
  const shouldBurn = burnSubtitles && recording.subtitles.length > 0;

  if (shouldBurn) {
    onProgress?.(3, 'Cargando tipografías y preparando WebCodecs...');
    await ensureSubtitleFontLoaded(recording);
  } else {
    onProgress?.(4, `Preparando exportación rápida a ${format.toUpperCase()}...`);
  }

  const input = new Input({
    source: new BlobSource(recording.blob),
    formats: ALL_FORMATS,
  });

  let conversion: Conversion | null = null;

  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) {
      throw new Error('WEBCODECS_UNSUPPORTED');
    }

    const srcW = (await videoTrack.getSquarePixelWidth().catch(() => 0)) || recording.width;
    const srcH = (await videoTrack.getSquarePixelHeight().catch(() => 0)) || recording.height;
    const { width: outW, height: outH } = computeExportDimensions(srcW, srcH, resolution);

    const outputFormat = createMediabunnyOutputFormat(format);
    const target = new BufferTarget();
    const output = new Output({
      format: outputFormat,
      target,
    });

    const qualityObj = mapQuality(quality);
    const [preferredVideoCodec, preferredAudioCodec] = await Promise.all([
      pickPreferredVideoCodec(format, outW, outH, quality),
      pickPreferredAudioCodec(format),
    ]);

    let canvas: HTMLCanvasElement | null = null;
    let ctx: CanvasRenderingContext2D | null = null;

    if (shouldBurn) {
      canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        throw new Error('WEBCODECS_UNSUPPORTED');
      }
    }

    const cues = recording.subtitles;
    const style = recording.subtitleStyle;

    conversion = await Conversion.init({
      input,
      output,
      showWarnings: false,
      video: {
        width: resolution === 'original' && !shouldBurn ? undefined : outW,
        height: resolution === 'original' && !shouldBurn ? undefined : outH,
        fit: resolution === 'original' && !shouldBurn ? undefined : 'fill',
        codec: preferredVideoCodec,
        quality: qualityObj,
        processedWidth: shouldBurn ? outW : undefined,
        processedHeight: shouldBurn ? outH : undefined,
        process:
          shouldBurn && canvas && ctx
            ? (sample) => {
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, outW, outH);
                sample.draw(ctx, 0, 0, outW, outH);
                const currentMs = sample.timestamp * 1000;
                const activeCue = findActiveSubtitleCue(cues, currentMs);
                if (activeCue) {
                  drawSubtitleOnCanvas(ctx, outW, outH, activeCue, currentMs, style);
                }
                return canvas;
              }
            : undefined,
      },
      audio: preferredAudioCodec ? { codec: preferredAudioCodec } : undefined,
    });

    if (!conversion.isValid) {
      await conversion.cancel().catch(() => {});
      throw new Error('WEBCODECS_UNSUPPORTED');
    }

    let lastReportedPct = -1;
    let lastReportTime = 0;

    conversion.onProgress = (progress) => {
      const pct = Math.max(5, Math.min(98, Math.round(progress * 100)));
      const now = performance.now();
      if (pct !== lastReportedPct && (now - lastReportTime > 90 || pct >= 98)) {
        lastReportedPct = pct;
        lastReportTime = now;
        const actionLabel = shouldBurn
          ? `Incrustando subtítulos en ${format.toUpperCase()} (${pct}%)...`
          : `Exportando ${format.toUpperCase()} (${pct}%)...`;
        onProgress?.(pct, actionLabel);
      }
    };

    onProgress?.(
      6,
      shouldBurn
        ? `Procesando video con subtítulos (${format.toUpperCase()})...`
        : `Convirtiendo a ${format.toUpperCase()} con WebCodecs...`,
    );

    await conversion.execute();

    if (!target.buffer) {
      throw new Error('WEBCODECS_UNSUPPORTED');
    }

    onProgress?.(100, 'Exportación completada');
    return new Blob([target.buffer], { type: outputFormat.mimeType });
  } catch (err) {
    if (conversion && conversion.state === 'executing') {
      await conversion.cancel().catch(() => {});
    }
    throw err;
  } finally {
    input.dispose();
  }
}

function selectBurnMimeType(preferredFormat?: ExportFormat): string {
  const candidates =
    preferredFormat === 'mp4'
      ? [
          'video/mp4;codecs=avc1,mp4a.40.2',
          'video/mp4',
          'video/webm;codecs=vp8,opus',
          'video/webm;codecs=h264,opus',
          'video/webm;codecs=vp9,opus',
          'video/webm',
        ]
      : [
          // VP8/H264 en MediaRecorder consume mucha menos CPU que VP9
          'video/webm;codecs=vp8,opus',
          'video/webm;codecs=h264,opus',
          'video/webm;codecs=vp9,opus',
          'video/webm',
        ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

/**
 * Respaldo basado en MediaRecorder cuando WebCodecs no está disponible o el formato requiere paso previo.
 */
export async function burnSubtitlesIntoVideoBlob(
  recording: RecordingItem,
  resolution: ExportResolution,
  quality: ExportQuality,
  onProgress?: (pct: number, label: string) => void,
  preferredFormat?: ExportFormat,
): Promise<Blob> {
  onProgress?.(3, 'Cargando tipografías y preparando subtítulos...');
  await ensureSubtitleFontLoaded(recording);

  const video = document.createElement('video');
  video.src = recording.url;
  video.playsInline = true;
  video.preload = 'auto';
  video.muted = !recording.hasAudio;

  await new Promise<void>((resolve, reject) => {
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error('No se pudo cargar el video para incrustar los subtítulos.'));
    };
    const cleanup = () => {
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('error', onErr);
    };
    video.addEventListener('canplay', onReady);
    video.addEventListener('error', onErr);
    video.load();
  });

  const { width: outW, height: outH } = computeExportDimensions(
    video.videoWidth || recording.width,
    video.videoHeight || recording.height,
    resolution,
  );

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de renderizado.');
  }

  let audioCtx: AudioContext | null = null;
  let audioTracks: MediaStreamTrack[] = [];

  if (recording.hasAudio) {
    try {
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const sourceNode = audioCtx.createMediaElementSource(video);
      const destNode = audioCtx.createMediaStreamDestination();
      sourceNode.connect(destNode);
      audioTracks = destNode.stream.getAudioTracks();
    } catch {
      video.muted = true;
      audioTracks = [];
    }
  }

  const fps = 30;
  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...audioTracks,
  ]);

  const mimeType = selectBurnMimeType(preferredFormat);
  const bitrate =
    quality === 'high' ? 8_000_000 : quality === 'balanced' ? 4_500_000 : 2_400_000;

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(
      combinedStream,
      mimeType ? { mimeType, videoBitsPerSecond: bitrate } : { videoBitsPerSecond: bitrate },
    );
  } catch {
    recorder = new MediaRecorder(combinedStream);
  }

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const totalSec =
    Number.isFinite(video.duration) && video.duration > 0
      ? video.duration
      : Math.max(0.8, recording.durationMs / 1000);

  const workerCode = `
    let timer = null;
    self.onmessage = function(e) {
      if (e.data.cmd === 'start') {
        if (timer) clearInterval(timer);
        timer = setInterval(() => self.postMessage('tick'), e.data.interval);
      } else if (e.data.cmd === 'stop') {
        if (timer) clearInterval(timer);
      }
    };
  `;
  const workerBlob = new Blob([workerCode], { type: 'application/javascript' });
  const workerUrl = URL.createObjectURL(workerBlob);
  const worker = new Worker(workerUrl);
  URL.revokeObjectURL(workerUrl);

  const renderCurrentFrame = () => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, outW, outH);
    if (video.readyState >= 2) {
      ctx.drawImage(video, 0, 0, outW, outH);
    }
    const currentMs = video.currentTime * 1000;
    const activeCue = findActiveSubtitleCue(recording.subtitles, currentMs);
    if (activeCue) {
      drawSubtitleOnCanvas(ctx, outW, outH, activeCue, currentMs, recording.subtitleStyle);
    }
  };

  return await new Promise<Blob>((resolve, reject) => {
    let finished = false;
    let rafId = 0;

    const cleanupAll = () => {
      cancelAnimationFrame(rafId);
      worker.terminate();
      video.pause();
      video.removeAttribute('src');
      video.load();
      combinedStream.getTracks().forEach((t) => t.stop());
      if (audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
    };

    const finishRecording = () => {
      if (finished) return;
      finished = true;
      worker.postMessage({ cmd: 'stop' });
      window.setTimeout(() => {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, 120);
    };

    recorder.onerror = () => {
      cleanupAll();
      reject(new Error('Error al grabar el video con subtítulos incrustados.'));
    };

    recorder.onstop = () => {
      const outMime = recorder.mimeType || mimeType || 'video/webm';
      const resultBlob = new Blob(chunks, { type: outMime });
      cleanupAll();
      onProgress?.(100, 'Subtítulos incrustados');
      resolve(resultBlob);
    };

    const onFrameTick = () => {
      if (finished) return;
      renderCurrentFrame();
      const pct = Math.max(5, Math.min(98, Math.round((video.currentTime / totalSec) * 100)));
      onProgress?.(pct, `Incrustando subtítulos (${pct}%)...`);

      if (video.ended || (video.paused && video.currentTime >= totalSec - 0.08)) {
        finishRecording();
        return;
      }
      rafId = requestAnimationFrame(onFrameTick);
    };

    video.addEventListener('ended', finishRecording, { once: true });

    worker.onmessage = () => {
      if (!finished && document.hidden) {
        renderCurrentFrame();
        if (video.ended) {
          finishRecording();
        }
      }
    };

    video.currentTime = 0;
    renderCurrentFrame();
    recorder.start(350);
    worker.postMessage({ cmd: 'start', interval: Math.round(1000 / fps) });
    rafId = requestAnimationFrame(onFrameTick);

    video.play().catch((err) => {
      cleanupAll();
      reject(
        err instanceof Error
          ? err
          : new Error('No se pudo reproducir el video para incrustar los subtítulos.'),
      );
    });
  });
}
