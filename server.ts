import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn, execFileSync } from 'child_process';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const app = express();

type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'gif';
type ExportQuality = 'high' | 'balanced' | 'compact';
type ExportResolution = 'original' | '1080p' | '720p' | '480p';

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  gif: 'image/gif',
};

function hasFfmpeg(): boolean {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, ffmpeg: hasFfmpeg() });
});

app.post('/api/export', async (req, res) => {
  req.setTimeout(0);
  res.setTimeout(0);

  const rawFormat = String(req.query.format || 'mp4').toLowerCase();
  const rawQuality = String(req.query.quality || 'high').toLowerCase();
  const rawResolution = String(req.query.resolution || 'original').toLowerCase();

  const validFormats: ExportFormat[] = ['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif'];
  const validQualities: ExportQuality[] = ['high', 'balanced', 'compact'];
  const validResolutions: ExportResolution[] = ['original', '1080p', '720p', '480p'];

  if (!validFormats.includes(rawFormat as ExportFormat)) {
    res.status(400).json({ error: 'Formato de exportación no válido.' });
    return;
  }

  const format = rawFormat as ExportFormat;
  const quality: ExportQuality = validQualities.includes(rawQuality as ExportQuality)
    ? (rawQuality as ExportQuality)
    : 'high';
  const resolution: ExportResolution = validResolutions.includes(rawResolution as ExportResolution)
    ? (rawResolution as ExportResolution)
    : 'original';

  if (!hasFfmpeg()) {
    res.status(503).json({ error: 'El codificador FFmpeg no está disponible en el servidor.' });
    return;
  }

  const id = crypto.randomUUID();
  const inputExt = String(req.headers['x-input-ext'] || 'webm').replace(/[^a-z0-9]/gi, '') || 'webm';
  const inputPath = path.join(os.tmpdir(), `kromarec-in-${id}.${inputExt}`);
  const outputPath = path.join(os.tmpdir(), `kromarec-out-${id}.${format}`);

  const cleanup = () => {
    fs.promises.unlink(inputPath).catch(() => {});
    fs.promises.unlink(outputPath).catch(() => {});
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const writeStream = fs.createWriteStream(inputPath);
      req.pipe(writeStream);
      writeStream.on('finish', resolve);
      writeStream.on('error', reject);
      req.on('error', reject);
    });

    const stats = await fs.promises.stat(inputPath);
    if (stats.size === 0) {
      cleanup();
      res.status(400).json({ error: 'El archivo de grabación recibido está vacío.' });
      return;
    }

    const scaleFilter = (() => {
      if (resolution === '1080p') return 'scale=-2:min(ih\\,1080)';
      if (resolution === '720p') return 'scale=-2:min(ih\\,720)';
      if (resolution === '480p') return 'scale=-2:min(ih\\,480)';
      return 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
    })();

    const crfH264 = quality === 'high' ? '18' : quality === 'balanced' ? '23' : '28';
    const crfVp9 = quality === 'high' ? '24' : quality === 'balanced' ? '30' : '36';
    const audioBitrate = quality === 'high' ? '192k' : quality === 'balanced' ? '128k' : '96k';

    const args: string[] = ['-y', '-i', inputPath];

    if (format === 'mp4') {
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-movflags', '+faststart',
        outputPath,
      );
    } else if (format === 'mov') {
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-movflags', '+faststart',
        '-f', 'mov',
        outputPath,
      );
    } else if (format === 'mkv') {
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', crfH264,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', audioBitrate,
        '-f', 'matroska',
        outputPath,
      );
    } else if (format === 'webm') {
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'libvpx-vp9',
        '-crf', crfVp9,
        '-b:v', '0',
        '-deadline', 'realtime',
        '-cpu-used', '4',
        '-c:a', 'libopus',
        '-b:a', audioBitrate,
        '-f', 'webm',
        outputPath,
      );
    } else if (format === 'avi') {
      const qscale = quality === 'high' ? '3' : quality === 'balanced' ? '5' : '8';
      args.push(
        '-vf', scaleFilter,
        '-c:v', 'mpeg4',
        '-q:v', qscale,
        '-c:a', 'libmp3lame',
        '-b:a', audioBitrate,
        '-f', 'avi',
        outputPath,
      );
    } else if (format === 'gif') {
      const gifWidth = resolution === '480p' ? 640 : resolution === '720p' ? 960 : 1280;
      const gifFps = quality === 'compact' ? 10 : 15;
      args.push(
        '-an',
        '-vf',
        `fps=${gifFps},scale=min(iw\\,${gifWidth}):-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=256[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5`,
        '-f', 'gif',
        outputPath,
      );
    }

    await new Promise<void>((resolve, reject) => {
      const proc = spawn('ffmpeg', args);
      let stderrLog = '';
      proc.stderr.on('data', (chunk: Buffer) => {
        stderrLog += chunk.toString();
        if (stderrLog.length > 4000) {
          stderrLog = stderrLog.slice(-4000);
        }
      });
      proc.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`FFmpeg finalizó con código ${code}: ${stderrLog}`));
        }
      });
      proc.on('error', reject);
    });

    const outStats = await fs.promises.stat(outputPath);
    res.setHeader('Content-Type', MIME_BY_FORMAT[format]);
    res.setHeader('Content-Length', String(outStats.size));
    res.setHeader('Content-Disposition', `attachment; filename="grabacion-kromarec.${format}"`);

    const readStream = fs.createReadStream(outputPath);
    readStream.pipe(res);
    readStream.on('close', cleanup);
    readStream.on('error', () => {
      cleanup();
    });
  } catch (err) {
    cleanup();
    const message = err instanceof Error ? err.message : 'Error al procesar el video.';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KromaRec Studio server listening on http://localhost:${PORT}`);
  });
}

startServer();
