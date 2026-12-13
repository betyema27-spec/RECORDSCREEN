import { useRef, useState } from 'react';
import {
  Captions,
  Download,
  Loader2,
  Mic,
  Palette,
  Play,
  Plus,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SubtitleCue, SubtitleLanguage, SubtitleStyleConfig } from '../types/studio';
import {
  buildWordTimings,
  exportCuesToSrt,
  formatSubtitleTimestamp,
  parseSrtOrVttToCues,
  parseSubtitleTimestampInput,
} from '../utils/subtitleHelpers';
import { transcribeRecordingBlobWithWhisper } from '../utils/whisperClient';
import { SubtitleStylePanel } from './SubtitleStylePanel';

interface SubtitleEditorPanelProps {
  cues: SubtitleCue[];
  style: SubtitleStyleConfig;
  burnOnExport: boolean;
  currentPlaybackMs: number;
  durationMs: number;
  recordingName: string;
  recordingBlob: Blob;
  hasAudio: boolean;
  defaultLanguage: SubtitleLanguage;
  onChangeCues: (nextCues: SubtitleCue[]) => void;
  onChangeStyle: (updater: (prev: SubtitleStyleConfig) => SubtitleStyleConfig) => void;
  onToggleBurnOnExport: (burn: boolean) => void;
  onSeekToMs: (ms: number) => void;
}

interface SpeechRecognitionQuick {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function SubtitleEditorPanel({
  cues,
  style,
  burnOnExport,
  currentPlaybackMs,
  durationMs,
  recordingName,
  recordingBlob,
  hasAudio,
  defaultLanguage,
  onChangeCues,
  onChangeStyle,
  onToggleBurnOnExport,
  onSeekToMs,
}: SubtitleEditorPanelProps) {
  const [editorTab, setEditorTab] = useState<'cues' | 'style'>('cues');
  const [dictatingCueId, setDictatingCueId] = useState<string | null>(null);
  const [draftTimestamps, setDraftTimestamps] = useState<Record<string, string>>({});
  const [isWhisperRunning, setIsWhisperRunning] = useState(false);
  const [whisperPct, setWhisperPct] = useState(0);
  const [whisperStatus, setWhisperStatus] = useState('');
  const [whisperErr, setWhisperErr] = useState<string | null>(null);
  const quickRecRef = useRef<SpeechRecognitionQuick | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleTranscribeRecordingLocal = async () => {
    if (!hasAudio || isWhisperRunning) return;
    setIsWhisperRunning(true);
    setWhisperErr(null);
    setWhisperPct(4);
    setWhisperStatus('Preparando transcripción local...');
    try {
      const generated = await transcribeRecordingBlobWithWhisper(
        recordingBlob,
        defaultLanguage,
        style.maxLines,
        durationMs,
        (pct, label) => {
          setWhisperPct(pct);
          setWhisperStatus(label);
        },
      );
      if (generated.length === 0) {
        setWhisperErr('No se detectó voz clara en la pista de audio.');
      } else {
        onChangeCues(generated);
        onToggleBurnOnExport(true);
      }
    } catch (err) {
      setWhisperErr(
        err instanceof Error ? err.message : 'No se pudo transcribir la grabación.',
      );
    } finally {
      setIsWhisperRunning(false);
    }
  };

  const sortedCues = [...cues].sort((a, b) => a.startMs - b.startMs);

  const updateCueText = (id: string, text: string) => {
    onChangeCues(
      sortedCues.map((c) =>
        c.id === id
          ? { ...c, text, words: buildWordTimings(text, c.startMs, c.endMs) }
          : c,
      ),
    );
  };

  const commitTimestamp = (id: string, field: 'startMs' | 'endMs', raw: string) => {
    const key = `${id}:${field}`;
    setDraftTimestamps((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

    const parsed = parseSubtitleTimestampInput(raw);
    if (parsed === null) return;

    onChangeCues(
      sortedCues.map((c) => {
        if (c.id !== id) return c;
        let nextStart = field === 'startMs' ? parsed : c.startMs;
        let nextEnd = field === 'endMs' ? parsed : c.endMs;
        if (field === 'startMs' && nextStart >= nextEnd) {
          nextEnd = nextStart + 500;
        }
        if (field === 'endMs' && nextEnd <= nextStart) {
          nextEnd = nextStart + 500;
        }
        return {
          ...c,
          startMs: nextStart,
          endMs: nextEnd,
          words: buildWordTimings(c.text, nextStart, nextEnd),
        };
      }),
    );
  };

  const handleAddCueAtCurrent = () => {
    const baseStart = Math.max(0, Math.round(currentPlaybackMs));
    const maxCap = durationMs > 0 ? durationMs : baseStart + 5000;
    const baseEnd = Math.min(Math.max(baseStart + 1800, baseStart + 1000), maxCap + 2000);
    const defaultText = 'Nuevo subtítulo';
    const created: SubtitleCue = {
      id: crypto.randomUUID(),
      startMs: baseStart,
      endMs: Math.max(baseStart + 600, baseEnd),
      text: defaultText,
      words: buildWordTimings(defaultText, baseStart, Math.max(baseStart + 600, baseEnd)),
    };
    onChangeCues([...sortedCues, created].sort((a, b) => a.startMs - b.startMs));
    if (!burnOnExport) {
      onToggleBurnOnExport(true);
    }
  };

  const handleSplitCue = (cue: SubtitleCue) => {
    const words = cue.text.trim().split(/\s+/).filter(Boolean);
    const midTime = Math.round((cue.startMs + cue.endMs) / 2);
    if (cue.endMs - cue.startMs < 500) return;

    let firstText = cue.text;
    let secondText = cue.text;
    if (words.length >= 2) {
      const half = Math.ceil(words.length / 2);
      firstText = words.slice(0, half).join(' ');
      secondText = words.slice(half).join(' ');
    }

    const firstCue: SubtitleCue = {
      id: cue.id,
      startMs: cue.startMs,
      endMs: midTime,
      text: firstText,
      words: buildWordTimings(firstText, cue.startMs, midTime),
    };
    const secondCue: SubtitleCue = {
      id: crypto.randomUUID(),
      startMs: midTime + 20,
      endMs: Math.max(midTime + 450, cue.endMs),
      text: secondText,
      words: buildWordTimings(secondText, midTime + 20, Math.max(midTime + 450, cue.endMs)),
    };

    onChangeCues(
      sortedCues
        .flatMap((c) => (c.id === cue.id ? [firstCue, secondCue] : [c]))
        .sort((a, b) => a.startMs - b.startMs),
    );
  };

  const handleDeleteCue = (id: string) => {
    onChangeCues(sortedCues.filter((c) => c.id !== id));
  };

  const handleVoiceDictateCue = (cueId: string) => {
    if (dictatingCueId === cueId && quickRecRef.current) {
      quickRecRef.current.stop();
      setDictatingCueId(null);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionQuick;
      webkitSpeechRecognition?: new () => SpeechRecognitionQuick;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;

    if (quickRecRef.current) {
      try {
        quickRecRef.current.stop();
      } catch {}
    }

    const rec = new Ctor();
    rec.lang = 'es-ES';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        updateCueText(cueId, transcript);
      }
    };
    rec.onerror = () => setDictatingCueId(null);
    rec.onend = () => {
      setDictatingCueId(null);
      quickRecRef.current = null;
    };

    quickRecRef.current = rec;
    setDictatingCueId(cueId);
    try {
      rec.start();
    } catch {
      setDictatingCueId(null);
    }
  };

  const handleExportSrt = () => {
    const srt = exportCuesToSrt(sortedCues);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${recordingName.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-')}.srt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleImportSrt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseSrtOrVttToCues(text);
    if (parsed.length > 0) {
      onChangeCues(parsed);
      onToggleBurnOnExport(true);
    }
    e.target.value = '';
  };

  const hasWebSpeech =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ??
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition,
    );

  return (
    <aside className="w-[390px] shrink-0 border-l border-[#1E2533] bg-[#121721] flex flex-col overflow-hidden">
      {/* Cabecera del editor */}
      <div className="px-4 py-3 border-b border-[#1E2533] bg-[#0E131C] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xs font-semibold text-[#F1F5F9]">
            Editor de subtítulos
          </h2>
          <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={burnOnExport}
              onChange={(e) => onToggleBurnOnExport(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#3B82F6] rounded cursor-pointer"
            />
            <span className="whitespace-nowrap">Incrustar al exportar</span>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
          <button
            type="button"
            onClick={() => setEditorTab('cues')}
            className={`py-1.5 px-2 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              editorTab === 'cues'
                ? 'bg-[#1E2533] text-[#F1F5F9]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            <Captions className="w-3.5 h-3.5" aria-hidden="true" />
            Guion ({sortedCues.length})
          </button>
          <button
            type="button"
            onClick={() => setEditorTab('style')}
            className={`py-1.5 px-2 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              editorTab === 'style'
                ? 'bg-[#1E2533] text-[#F1F5F9]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            <Palette className="w-3.5 h-3.5" aria-hidden="true" />
            Estilo y efectos
          </button>
        </div>
      </div>

      {editorTab === 'cues' ? (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Barra de acciones de guion */}
          <div className="px-4 py-2.5 border-b border-[#1E2533] space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleAddCueAtCurrent}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Añadir en {formatSubtitleTimestamp(currentPlaybackMs)}
              </button>

              <div className="flex items-center gap-1">
                {hasAudio && (
                  <button
                    type="button"
                    disabled={isWhisperRunning}
                    onClick={handleTranscribeRecordingLocal}
                    title="Transcribir audio con Whisper local en el navegador"
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-[#0B0E14] hover:bg-[#1E2533] disabled:opacity-50 border border-[#1E2533] text-[11px] font-medium text-[#CBD5E1] whitespace-nowrap cursor-pointer"
                  >
                    {isWhisperRunning ? (
                      <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-3 h-3 text-[#3B82F6]" aria-hidden="true" />
                    )}
                    Whisper local
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".srt,.vtt,text/plain"
                  onChange={handleImportSrt}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Importar subtítulos .srt o .vtt"
                  className="p-1.5 rounded-md bg-[#0B0E14] hover:bg-[#1E2533] border border-[#1E2533] text-[#CBD5E1] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={sortedCues.length === 0}
                  onClick={handleExportSrt}
                  title="Descargar archivo .srt"
                  className="p-1.5 rounded-md bg-[#0B0E14] hover:bg-[#1E2533] disabled:opacity-40 border border-[#1E2533] text-[#CBD5E1] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {isWhisperRunning && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#CBD5E1]">
                  <span className="truncate">{whisperStatus}</span>
                  <span className="font-mono-tabular shrink-0">{whisperPct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#0B0E14] overflow-hidden">
                  <div
                    className="h-full bg-[#3B82F6] transition-[width] duration-150"
                    style={{ width: `${whisperPct}%` }}
                  />
                </div>
              </div>
            )}

            {whisperErr && (
              <p className="text-[11px] text-[#FCA5A5] leading-snug">{whisperErr}</p>
            )}
          </div>

          {/* Lista de subtítulos editables */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {sortedCues.length === 0 ? (
              <div className="p-5 rounded-lg border border-dashed border-[#273145] text-center space-y-3">
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  No hay subtítulos generados para esta grabación. Puedes añadir líneas manualmente o importar un archivo SRT/VTT.
                </p>
                <button
                  type="button"
                  onClick={handleAddCueAtCurrent}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1E2533] hover:bg-[#273145] text-xs text-[#F1F5F9] font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Añadir primer subtítulo
                </button>
              </div>
            ) : (
              sortedCues.map((cue, index) => {
                const isActive =
                  currentPlaybackMs >= cue.startMs && currentPlaybackMs <= cue.endMs;
                const startKey = `${cue.id}:startMs`;
                const endKey = `${cue.id}:endMs`;

                return (
                  <div
                    key={cue.id}
                    className={`p-3 rounded-lg border transition-colors space-y-2 ${
                      isActive
                        ? 'bg-[#18202E] border-[#3B82F6]'
                        : 'bg-[#0B0E14] border-[#1E2533]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-tabular text-[11px] text-[#64748B] w-5">
                          #{index + 1}
                        </span>
                        <input
                          type="text"
                          value={draftTimestamps[startKey] ?? formatSubtitleTimestamp(cue.startMs)}
                          onChange={(e) =>
                            setDraftTimestamps((prev) => ({
                              ...prev,
                              [startKey]: e.target.value,
                            }))
                          }
                          onBlur={(e) => commitTimestamp(cue.id, 'startMs', e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          aria-label="Tiempo de inicio"
                          className="w-16 px-1.5 py-0.5 rounded bg-[#121721] border border-[#1E2533] font-mono-tabular text-[11px] text-[#CBD5E1] text-center focus:outline-none focus:border-[#3B82F6]"
                        />
                        <span className="text-[#64748B] text-[11px]">→</span>
                        <input
                          type="text"
                          value={draftTimestamps[endKey] ?? formatSubtitleTimestamp(cue.endMs)}
                          onChange={(e) =>
                            setDraftTimestamps((prev) => ({
                              ...prev,
                              [endKey]: e.target.value,
                            }))
                          }
                          onBlur={(e) => commitTimestamp(cue.id, 'endMs', e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          aria-label="Tiempo de fin"
                          className="w-16 px-1.5 py-0.5 rounded bg-[#121721] border border-[#1E2533] font-mono-tabular text-[11px] text-[#CBD5E1] text-center focus:outline-none focus:border-[#3B82F6]"
                        />
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSeekToMs(cue.startMs)}
                          title="Ir a este momento"
                          className="p-1 rounded hover:bg-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                        </button>
                        {hasWebSpeech && (
                          <button
                            type="button"
                            onClick={() => handleVoiceDictateCue(cue.id)}
                            title="Reemplazar dictando por voz"
                            className={`p-1 rounded cursor-pointer ${
                              dictatingCueId === cue.id
                                ? 'bg-[#E11D48] text-white'
                                : 'hover:bg-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
                            }`}
                          >
                            {dictatingCueId === cue.id ? (
                              <Square className="w-3 h-3 fill-current" />
                            ) : (
                              <Mic className="w-3 h-3" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSplitCue(cue)}
                          title="Dividir en dos subtítulos"
                          className="p-1 rounded hover:bg-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
                        >
                          <Scissors className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCue(cue.id)}
                          title="Eliminar subtítulo"
                          className="p-1 rounded hover:bg-[#DC2626]/20 text-[#94A3B8] hover:text-[#FB7185] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={cue.text}
                      onChange={(e) => updateCueText(cue.id, e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md bg-[#121721] border border-[#1E2533] text-xs text-[#F1F5F9] leading-relaxed resize-y focus:outline-none focus:border-[#3B82F6]"
                      placeholder="Texto del subtítulo..."
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4">
          <SubtitleStylePanel style={style} onChange={onChangeStyle} />
        </div>
      )}
    </aside>
  );
}
