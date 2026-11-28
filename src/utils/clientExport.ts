import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import type { ExportFormat, ExportQuality, ExportResolution } from '../types/studio';

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;

async function getBrowserFfmpeg(onStatus?: (label: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    const ffmpeg = new FFmpeg();
    onStatus?.('Cargando motor de conversión en el navegador...');

    const cdnBases = [
      'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm',
      'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm',
    ];

    let loaded = false;
    let lastError: unknown = null;

    for (const baseURL of cdnBases) {
      try {
        await ffmpeg.load({
          coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
          wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        });
        loaded = true;
        break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!loaded) {
      loadPromise = null;
      throw lastError instanceof Error
        ? lastError
        : new Error('No se pudo cargar el motor FFmpeg en el navegador.');
    }

    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  return loadPromise;
}

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  gif: 'image/gif',
};

export async function transcodeInBrowser(
  sourceBlob: Blob,
  inputExt: string,
  format: ExportFormat,
  quality: ExportQuality,
  resolution: ExportResolution,
  onProgress?: (pct: number, statusLabel: string) => void,
): Promise<Blob> {
  const ffmpeg = await getBrowserFfmpeg((msg) => onProgress?.(5, msg));

  const progressHandler = ({ progress }: { progress: number }) => {
    const clamped = Math.max(5, Math.min(98, Math.round(progress * 100)));
    onProgress?.(clamped, `Convirtiendo a ${format.toUpperCase()} (${clamped}%)...`);
  };

  ffmpeg.on('progress', progressHandler);

  const inName = `input.${inputExt}`;
  const outName = `output.${format}`;

  try {
    onProgress?.(10, 'Preparando archivo de video...');
    await ffmpeg.writeFile(inName, await fetchFile(sourceBlob));

    const scaleFilter =
      resolution === '1080p'
        ? 'scale=-2:min(ih\\,1080)'
        : resolution === '720p'
        ? 'scale=-2:min(ih\\,720)'
        : resolution === '480p'
        ? 'scale=-2:min(ih\\,480)'
        : 'scale=trunc(iw/2)*2:trunc(ih/2)*2';

    const crfH264 = quality === 'high' ? '20' : quality === 'balanced' ? '24' : '29';
    const crfVp9 = quality === 'high' ? '26' : quality === 'balanced' ? '32' : '38';
    const audioBitrate = quality === 'high' ? '160k' : quality === 'balanced' ? '128k' : '96k';

    const args: string[] = ['-y', '-i', inName];

    if (format === 'mp4') {
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-movflags', '+faststart',
        outName,
      );
    } else if (format === 'mov') {
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-f', 'mov',
        outName,
      );
    } else if (format === 'mkv') {
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-f', 'matroska',
        outName,
      );
    } else if (format === 'webm') {
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'libvpx',
        '-crf', crfVp9,
        '-b:v', '1M',
        '-c:a', 'libvorbis',
        '-b:a', audioBitrate,
        '-f', 'webm',
        outName,
      );
    } else if (format === 'avi') {
      const qscale = quality === 'high' ? '4' : quality === 'balanced' ? '6' : '9';
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'mpeg4',
        '-q:v', qscale,
        '-c:a', 'libmp3lame',
        '-b:a', audioBitrate,
        '-f', 'avi',
        outName,
      );
    } else if (format === 'gif') {
      const gifWidth = resolution === '480p' ? 480 : resolution === '720p' ? 720 : 960;
      const gifFps = quality === 'compact' ? 10 : 12;
      args.push(
        '-an',
        '-vf',
        `fps=${gifFps},scale=min(iw\\,${gifWidth}):-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=256[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5`,
        '-f', 'gif',
        outName,
      );
    }

    onProgress?.(15, `Convirtiendo a ${format.toUpperCase()}...`);
    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      throw new Error(`La conversión en el navegador finalizó con código ${exitCode}.`);
    }

    const data = await ffmpeg.readFile(outName);
    const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new TextEncoder().encode(data);
    onProgress?.(100, 'Exportación completada');
    return new Blob([bytes], { type: MIME_BY_FORMAT[format] });
  } finally {
    ffmpeg.off('progress', progressHandler);
    try {
      await ffmpeg.deleteFile(inName);
    } catch {}
    try {
      await ffmpeg.deleteFile(outName);
    } catch {}
  }
}
