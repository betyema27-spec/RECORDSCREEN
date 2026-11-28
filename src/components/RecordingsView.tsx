import { Download, Film, Play, Trash2 } from 'lucide-react';
import type { RecordingItem } from '../types/studio';
import { formatBytes, formatDuration } from '../utils/masks';

interface RecordingsViewProps {
  recordings: RecordingItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onExport: (item: RecordingItem) => void;
  onDelete: (id: string) => void;
  onBackToStudio: () => void;
}

export function RecordingsView({
  recordings,
  selectedId,
  onSelect,
  onExport,
  onDelete,
  onBackToStudio,
}: RecordingsViewProps) {
  const activeItem =
    recordings.find((r) => r.id === selectedId) ?? recordings[0] ?? null;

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
              Cuando detengas una grabación en el estudio, aparecerá aquí lista para previsualizar y exportar en MP4, WebM, MOV, MKV, AVI o GIF.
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
      <div className="w-[360px] shrink-0 border-r border-[#1E2533] bg-[#121721] flex flex-col">
        <div className="px-5 py-3.5 border-b border-[#1E2533] flex items-center justify-between">
          <h1 className="font-display text-sm font-semibold text-[#F1F5F9]">
            Grabaciones de esta sesión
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
                className={`p-4 flex items-start justify-between gap-3 transition-colors ${
                  isSelected ? 'bg-[#18202E]' : 'hover:bg-[#151B27]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className="flex-1 text-left min-w-0 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Play className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" aria-hidden="true" />
                    <span className="text-sm font-medium text-[#F1F5F9] truncate">
                      {item.name}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-[#94A3B8] font-mono-tabular">
                    <span>{formatDuration(item.durationMs)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.width}×{item.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(item.sizeBytes)}</span>
                  </div>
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

      {/* Reproductor principal */}
      {activeItem && (
        <div className="flex-1 p-8 flex flex-col justify-between overflow-y-auto">
          <div className="max-w-4xl w-full mx-auto space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-xl font-semibold text-[#F1F5F9] truncate">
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

            <div className="rounded-xl overflow-hidden bg-black border border-[#1E2533] aspect-video flex items-center justify-center shadow-2xl">
              <video
                key={activeItem.id}
                src={activeItem.url}
                controls
                playsInline
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
