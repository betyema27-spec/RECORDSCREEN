import type { ExportQuality, ExportResolution, RecordingItem } from '../types/studio';
import { drawSubtitleOnCanvas, findActiveSubtitleCue } from './subtitleRenderer';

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

function selectBurnMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=h264,opus',
    'video/webm',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export async function burnSubtitlesIntoVideoBlob(
  recording: RecordingItem,
  resolution: ExportResolution,
  quality: ExportQuality,
  onProgress?: (pct: number, label: string) => void,
): Promise<Blob> {
  onProgress?.(3, 'Cargando tipografías y preparando subtítulos...');

  try {
    const st = recording.subtitleStyle;
    await document.fonts.load(
      `${st.italic ? 'italic ' : ''}${st.fontWeight} 48px "${st.fontFamily}"`,
    );
    await document.fonts.ready;
  } catch {
    // Continuar con fuentes disponibles
  }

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

  const mimeType = selectBurnMimeType();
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

  // Worker para evitar pausa del bucle si el usuario cambia momentáneamente de pestaña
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
