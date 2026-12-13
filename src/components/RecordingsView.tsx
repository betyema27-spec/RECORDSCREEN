import { useEffect, useRef, useState } from 'react';
import { Download, Film, Play, Trash2 } from 'lucide-react';
import type { RecordingItem, SubtitleLanguage } from '../types/studio';
import { formatBytes, formatDuration } from '../utils/masks';
import { SubtitleCanvasOverlay } from './SubtitleCanvasOverlay';
import { SubtitleEditorPanel } from './SubtitleEditorPanel';

interface RecordingsViewProps {
  recordings: RecordingItem[];
  selectedId: string | null;
  defaultLanguage: SubtitleLanguage;
  onSelect: (id: string) => void;
  onUpdateRecording: (id: string, updater: (item: RecordingItem) => RecordingItem) => void;
  onExport: (item: RecordingItem) => void;
  onDelete: (id: string) => void;
  onBackToStudio: () => void;
}

export function RecordingsView({
  recordings,
  selectedId,
  defaultLanguage,
  onSelect,
  onUpdateRecording,
  onExport,
  onDelete,
  onBackToStudio,
}: RecordingsViewProps) {
  const activeItem =
    recordings.find((r) => r.id === selectedId) ?? recordings[0] ?? null;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [currentPlaybackMs, setCurrentPlaybackMs] = useState<number>(0);

  useEffect(() => {
    setCurrentPlaybackMs(0);
  }, [activeItem?.id]);

  const handleSeekToMs = (ms: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = Math.max(0, ms / 1000);
    setCurrentPlaybackMs(ms);
  };

  if (recordings.length === 0) {
    return (
      <main className="flex-1 flex items-center justify-center p-8 bg-[#0B0E14]">
        <div className="max-w-md text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-xl bg-[#121721] border border-[#1E2533] flex items-center justify-center">
            <Film className="w-6 h-6 text-[#64748B]" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-semibold text-[#F1F5F9]">
              Aún no hay grabaciones
            </h1>
            <p className="text-sm text-[#94A3B8]">
              Cuando detengas una grabación en el estudio, aparecerá aquí lista para editar subtítulos y exportar en MP4, WebM, MOV, MKV, AVI o GIF.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-sm font-medium transition-colors cursor-pointer"
          >
            Volver al estudio
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 flex overflow-hidden bg-[#0B0E14]">
      {/* Lista lateral de tomas */}
      <div className="w-[260px] shrink-0 border-r border-[#1E2533] bg-[#121721] flex flex-col">
        <div className="px-4 py-3.5 border-b border-[#1E2533] flex items-center justify-between">
          <h1 className="font-display text-sm font-semibold text-[#F1F5F9]">
            Grabaciones
          </h1>
          <span className="font-mono-tabular text-xs text-[#94A3B8]">
            {recordings.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#1E2533]">
          {recordings.map((item) => {
            const isSelected = activeItem?.id === item.id;
            return (
              <div
                key={item.id}
                className={`p-3.5 flex items-start justify-between gap-2 transition-colors ${
                  isSelected ? 'bg-[#18202E]' : 'hover:bg-[#151B27]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <Play className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" aria-hidden="true" />
                    <span className="text-xs font-medium text-[#F1F5F9] truncate">
                      {item.name}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#94A3B8] font-mono-tabular">
                    <span>{formatDuration(item.durationMs)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.width}×{item.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(item.sizeBytes)}</span>
                  </div>
                  {item.subtitles.length > 0 && (
                    <p className="mt-1 text-[11px] text-[#60A5FA]">
                      {item.subtitles.length} subtítulos
                    </p>
                  )}
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onExport(item)}
                    title="Exportar"
                    className="p-1.5 rounded-md bg-[#0B0E14] hover:bg-[#3B82F6] text-[#CBD5E1] hover:text-white border border-[#1E2533] transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    title="Eliminar"
                    className="p-1.5 rounded-md bg-[#0B0E14] hover:bg-[#DC2626] text-[#94A3B8] hover:text-white border border-[#1E2533] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Reproductor principal con vista previa en tiempo real de subtítulos */}
      {activeItem && (
        <>
          <div className="flex-1 min-w-0 p-6 flex flex-col justify-between overflow-y-auto">
            <div className="max-w-4xl w-full mx-auto space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold text-[#F1F5F9] truncate">
                    {activeItem.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#94A3B8] font-mono-tabular">
                    {new Date(activeItem.createdAt).toLocaleString('es-ES')} · {activeItem.width} ×{' '}
                    {activeItem.height} px · {formatDuration(activeItem.durationMs)} ·{' '}
                    {formatBytes(activeItem.sizeBytes)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onExport(activeItem)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Exportar video
                </button>
              </div>

              <div className="rounded-xl bg-black border border-[#1E2533] p-2 flex items-center justify-center shadow-2xl">
                <div
                  className="relative w-full max-h-[62vh] overflow-hidden rounded-lg bg-black"
                  style={{
                    aspectRatio: `${activeItem.width} / ${Math.max(1, activeItem.height)}`,
                  }}
                >
                  <video
                    ref={videoRef}
                    key={activeItem.id}
                    src={activeItem.url}
                    controls
                    playsInline
                    onTimeUpdate={(e) =>
                      setCurrentPlaybackMs(Math.round(e.currentTarget.currentTime * 1000))
                    }
                    onSeeked={(e) =>
                      setCurrentPlaybackMs(Math.round(e.currentTarget.currentTime * 1000))
                    }
                    className="w-full h-full object-contain block"
                  />

                  {activeItem.burnSubtitlesOnExport && activeItem.subtitles.length > 0 && (
                    <SubtitleCanvasOverlay
                      width={activeItem.width}
                      height={activeItem.height}
                      style={activeItem.subtitleStyle}
                      cues={activeItem.subtitles}
                      videoRef={videoRef}
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    />
                  )}
                </div>
              </div>

              <p className="text-xs text-[#94A3B8]">
                {activeItem.subtitles.length > 0
                  ? activeItem.burnSubtitlesOnExport
                    ? 'Los subtítulos mostrados arriba se incrustarán en el video final al pulsar Exportar video.'
                    : 'Incrustación desactivada: el video se exportará limpio sin subtítulos.'
                  : 'Puedes añadir o dictar subtítulos en el panel derecho antes de exportar.'}
              </p>
            </div>
          </div>

          <SubtitleEditorPanel
            cues={activeItem.subtitles}
            style={activeItem.subtitleStyle}
            burnOnExport={activeItem.burnSubtitlesOnExport}
            currentPlaybackMs={currentPlaybackMs}
            durationMs={activeItem.durationMs}
            recordingName={activeItem.name}
            recordingBlob={activeItem.blob}
            hasAudio={activeItem.hasAudio}
            defaultLanguage={defaultLanguage}
            onChangeCues={(nextCues) =>
              onUpdateRecording(activeItem.id, (prev) => ({
                ...prev,
                subtitles: nextCues,
              }))
            }
            onChangeStyle={(updater) =>
              onUpdateRecording(activeItem.id, (prev) => ({
                ...prev,
                subtitleStyle: updater(prev.subtitleStyle),
              }))
            }
            onToggleBurnOnExport={(burn) =>
              onUpdateRecording(activeItem.id, (prev) => ({
                ...prev,
                burnSubtitlesOnExport: burn,
              }))
            }
            onSeekToMs={handleSeekToMs}
          />
        </>
      )}
    </main>
  );
}
