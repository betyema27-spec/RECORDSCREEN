import type {
  SubtitleCue,
  SubtitleStyleConfig,
  SubtitleWordTiming,
} from '../types/studio';
import { DEFAULT_SUBTITLE_STYLE } from '../types/studio';

export interface SubtitlePresetItem {
  id: string;
  label: string;
  description: string;
  patch: Partial<SubtitleStyleConfig>;
}

export const SUBTITLE_STYLE_PRESETS: SubtitlePresetItem[] = [
  {
    id: 'classic-cinema',
    label: 'Cine clásico',
    description: 'Limpio, legible, sombra suave',
    patch: {
      fontFamily: 'Plus Jakarta Sans',
      fontWeight: '700',
      italic: false,
      uppercase: false,
      color: '#FFFFFF',
      useGradient: false,
      shadowEnabled: true,
      shadowColor: '#000000',
      shadowBlur: 12,
      shadowOffsetX: 0,
      shadowOffsetY: 3,
      outlineEnabled: true,
      outlineColor: '#090D16',
      outlineWidth: 4,
      highlightMode: 'none',
      highlightOpacity: 0,
      effect3d: 'none',
      glowEnabled: false,
      animation: 'fade',
    },
  },
  {
    id: 'creator-pop',
    label: 'Creador viral',
    description: 'Palabra activa resaltada y rebote',
    patch: {
      fontFamily: 'Montserrat',
      fontWeight: '900',
      italic: false,
      uppercase: true,
      color: '#FFFFFF',
      useGradient: false,
      shadowEnabled: true,
      shadowColor: '#000000',
      shadowBlur: 10,
      shadowOffsetX: 0,
      shadowOffsetY: 4,
      outlineEnabled: true,
      outlineColor: '#000000',
      outlineWidth: 7,
      highlightMode: 'active-word',
      highlightOpacity: 0,
      activeWordColor: '#FACC15',
      effect3d: 'none',
      glowEnabled: false,
      animation: 'pop',
    },
  },
  {
    id: 'neon-3d',
    label: 'Neón 3D',
    description: 'Degradado, extrusión 3D y brillo',
    patch: {
      fontFamily: 'Bebas Neue',
      fontWeight: '800',
      italic: false,
      uppercase: true,
      useGradient: true,
      gradientStart: '#38BDF8',
      gradientEnd: '#C084FC',
      gradientAngle: 90,
      outlineEnabled: true,
      outlineColor: '#0B1120',
      outlineWidth: 4,
      highlightMode: 'none',
      highlightOpacity: 0,
      effect3d: 'extrude',
      effect3dDepth: 7,
      effect3dColor: '#1E1B4B',
      glowEnabled: true,
      glowColor: '#38BDF8',
      glowBlur: 18,
      shadowEnabled: false,
      animation: 'zoom',
    },
  },
  {
    id: 'editorial-box',
    label: 'Caja editorial',
    description: 'Fondo sólido con bordes redondeados',
    patch: {
      fontFamily: 'Plus Jakarta Sans',
      fontWeight: '700',
      italic: false,
      uppercase: false,
      color: '#F8FAFC',
      useGradient: false,
      outlineEnabled: false,
      shadowEnabled: false,
      highlightMode: 'box',
      highlightColor: '#0F172A',
      highlightOpacity: 0.86,
      highlightPadding: 14,
      highlightRadius: 10,
      effect3d: 'none',
      glowEnabled: false,
      animation: 'slide-up',
    },
  },
  {
    id: 'comic-impact',
    label: 'Cómic 3D',
    description: 'Sombra larga y trazo marcado',
    patch: {
      fontFamily: 'Bangers',
      fontWeight: '700',
      italic: false,
      uppercase: false,
      color: '#FDE047',
      useGradient: false,
      outlineEnabled: true,
      outlineColor: '#111827',
      outlineWidth: 7,
      highlightMode: 'none',
      highlightOpacity: 0,
      effect3d: 'long-shadow',
      effect3dDepth: 9,
      effect3dColor: '#DC2626',
      glowEnabled: false,
      shadowEnabled: true,
      shadowColor: '#000000',
      shadowBlur: 6,
      shadowOffsetX: 3,
      shadowOffsetY: 5,
      animation: 'pop',
    },
  },
  {
    id: 'karaoke-pill',
    label: 'Karaoke píldora',
    description: 'Resaltado progresivo por palabra',
    patch: {
      fontFamily: 'Fredoka',
      fontWeight: '700',
      italic: false,
      uppercase: false,
      color: '#E2E8F0',
      useGradient: false,
      outlineEnabled: true,
      outlineColor: '#0B0E14',
      outlineWidth: 4,
      highlightMode: 'line-pill',
      highlightColor: '#1D4ED8',
      highlightOpacity: 0.85,
      highlightPadding: 10,
      highlightRadius: 14,
      activeWordColor: '#FDE047',
      effect3d: 'none',
      glowEnabled: false,
      animation: 'karaoke',
    },
  },
];

export function applySubtitlePreset(
  current: SubtitleStyleConfig,
  presetId: string,
): SubtitleStyleConfig {
  const preset = SUBTITLE_STYLE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return current;
  return {
    ...DEFAULT_SUBTITLE_STYLE,
    positionPreset: current.positionPreset,
    align: current.align,
    xPct: current.xPct,
    yPct: current.yPct,
    maxWidthPct: current.maxWidthPct,
    maxLines: current.maxLines,
    fontSize: current.fontSize,
    ...preset.patch,
  };
}

export function buildWordTimings(
  text: string,
  startMs: number,
  endMs: number,
): SubtitleWordTiming[] {
  const rawWords = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (rawWords.length === 0) return [];

  const totalDuration = Math.max(250, endMs - startMs);
  const weights = rawWords.map((w) => Math.max(2, w.length));
  const totalWeight = weights.reduce((acc, val) => acc + val, 0);

  let cursor = startMs;
  return rawWords.map((word, idx) => {
    const portion = (weights[idx] / totalWeight) * totalDuration;
    const wStart = Math.round(cursor);
    const wEnd =
      idx === rawWords.length - 1 ? Math.round(endMs) : Math.round(cursor + portion);
    cursor += portion;
    return {
      word,
      startMs: wStart,
      endMs: Math.max(wStart + 60, wEnd),
    };
  });
}

export function splitTranscriptToCues(
  rawText: string,
  startMs: number,
  endMs: number,
  maxLines = 2,
): SubtitleCue[] {
  const clean = rawText.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const safeStart = Math.max(0, Math.round(startMs));
  const safeEnd = Math.max(safeStart + 700, Math.round(endMs));
  const words = clean.split(' ');

  const clampedLines = Math.max(1, Math.min(5, Math.round(maxLines)));
  const maxWordsPerCue = Math.max(5, clampedLines * 6);
  const maxCharsPerCue = Math.max(28, clampedLines * 36);

  // Dividir en bloques legibles proporcionados al máximo de filas
  const chunks: string[] = [];
  let current: string[] = [];
  let charCount = 0;

  for (const w of words) {
    const nextChars = charCount + (current.length > 0 ? 1 : 0) + w.length;
    if (
      current.length >= maxWordsPerCue ||
      (current.length >= 3 && nextChars > maxCharsPerCue)
    ) {
      chunks.push(current.join(' '));
      current = [w];
      charCount = w.length;
    } else {
      current.push(w);
      charCount = nextChars;
    }
  }
  if (current.length > 0) {
    chunks.push(current.join(' '));
  }

  const totalDur = safeEnd - safeStart;
  const totalChars = chunks.reduce((acc, c) => acc + c.length, 0) || 1;
  let cursor = safeStart;

  return chunks.map((chunkText, idx) => {
    const segDur = (chunkText.length / totalChars) * totalDur;
    const segStart = Math.round(cursor);
    const segEnd =
      idx === chunks.length - 1
        ? safeEnd
        : Math.max(segStart + 450, Math.round(cursor + segDur));
    cursor += segDur;
    return {
      id: crypto.randomUUID(),
      startMs: segStart,
      endMs: segEnd,
      text: chunkText,
      words: buildWordTimings(chunkText, segStart, segEnd),
    };
  });
}

export function formatSubtitleTimestamp(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const tenths = Math.floor((clamped % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function parseSubtitleTimestampInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Formato mm:ss.d o hh:mm:ss.ddd o segundos directos
  const colonParts = trimmed.split(':');
  if (colonParts.length === 1) {
    const num = Number(trimmed.replace(',', '.'));
    return Number.isFinite(num) && num >= 0 ? Math.round(num * 1000) : null;
  }
  if (colonParts.length === 2) {
    const mins = Number(colonParts[0]);
    const secs = Number(colonParts[1].replace(',', '.'));
    if (Number.isFinite(mins) && Number.isFinite(secs) && mins >= 0 && secs >= 0) {
      return Math.round((mins * 60 + secs) * 1000);
    }
  }
  if (colonParts.length === 3) {
    const hrs = Number(colonParts[0]);
    const mins = Number(colonParts[1]);
    const secs = Number(colonParts[2].replace(',', '.'));
    if (
      Number.isFinite(hrs) &&
      Number.isFinite(mins) &&
      Number.isFinite(secs) &&
      hrs >= 0 &&
      mins >= 0 &&
      secs >= 0
    ) {
      return Math.round((hrs * 3600 + mins * 60 + secs) * 1000);
    }
  }
  return null;
}

function formatSrtTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hrs = Math.floor(clamped / 3600000);
  const mins = Math.floor((clamped % 3600000) / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(
    secs,
  ).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

export function exportCuesToSrt(cues: SubtitleCue[]): string {
  return [...cues]
    .sort((a, b) => a.startMs - b.startMs)
    .map((cue, idx) => {
      return `${idx + 1}\n${formatSrtTime(cue.startMs)} --> ${formatSrtTime(
        cue.endMs,
      )}\n${cue.text.trim()}`;
    })
    .join('\n\n');
}

function parseSrtTimeToMs(timeStr: string): number {
  const match = timeStr
    .trim()
    .match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})$/);
  if (!match) return 0;
  const hrs = Number(match[1] ?? 0);
  const mins = Number(match[2] ?? 0);
  const secs = Number(match[3] ?? 0);
  const millis = Number((match[4] ?? '0').padEnd(3, '0').slice(0, 3));
  return hrs * 3600000 + mins * 60000 + secs * 1000 + millis;
}

export function parseSrtOrVttToCues(content: string): SubtitleCue[] {
  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .trim();

  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const result: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx === -1) continue;

    const [startRaw, endRaw] = lines[timingIdx].split('-->').map((s) => s.trim().split(' ')[0]);
    const startMs = parseSrtTimeToMs(startRaw);
    const endMs = Math.max(startMs + 400, parseSrtTimeToMs(endRaw));
    const text = lines
      .slice(timingIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (text) {
      result.push({
        id: crypto.randomUUID(),
        startMs,
        endMs,
        text,
        words: buildWordTimings(text, startMs, endMs),
      });
    }
  }

  return result.sort((a, b) => a.startMs - b.startMs);
}
