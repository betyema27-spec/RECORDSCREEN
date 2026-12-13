import { useRef, useState } from 'react';
import { Captions, Download, Film, Loader2, X } from 'lucide-react';
import type {
  ExportFormat,
  ExportQuality,
  ExportResolution,
  RecordingItem,
} from '../types/studio';
import { transcodeInBrowser } from '../utils/clientExport';
import { formatBytes, formatDuration } from '../utils/masks';
import {
  burnSubtitlesIntoVideoBlob,
  canUseWebCodecsExport,
  exportRecordingWithWebCodecs,
} from '../utils/subtitleExport';
import { exportCuesToSrt } from '../utils/subtitleHelpers';
import { SubtitleCanvasOverlay } from './SubtitleCanvasOverlay';

interface ExportModalProps {
  recording: RecordingItem;
  onClose: () => void;
  onOpenSubtitleEditor?: () => void;
}

const FORMAT_OPTIONS: {
  id: ExportFormat;
  label: string;
  codec: string;
  desc: string;
}[] = [
  { id: 'webm', label: 'WebM', codec: 'VP8/VP9 + Opus', desc: 'Nativo instantáneo en web' },
  { id: 'mp4', label: 'MP4', codec: 'H.264 + AAC', desc: 'Máxima compatibilidad universal' },
  { id: 'mov', label: 'MOV', codec: 'QuickTime H.264', desc: 'Ideal para macOS y editores' },
  { id: 'mkv', label: 'MKV', codec: 'Matroska H.264', desc: 'Contenedor multimedia flexible' },
  { id: 'avi', label: 'AVI', codec: 'MPEG-4 + MP3', desc: 'Compatibilidad clásica Windows' },
  { id: 'gif', label: 'GIF', codec: 'Animado sin audio', desc: 'Clips cortos compartibles' },
];

export function ExportModal({
  recording,
  onClose,
  onOpenSubtitleEditor,
}: ExportModalProps) {
  const nativeFormat: ExportFormat = recording.mimeType.includes('mp4') ? 'mp4' : 'webm';

  const [format, setFormat] = useState<ExportFormat>(nativeFormat);
  const [quality, setQuality] = useState<ExportQuality>('high');
  const [resolution, setResolution] = useState<ExportResolution>('original');
  const [burnSubtitles, setBurnSubtitles] = useState<boolean>(
    recording.burnSubtitlesOnExport && recording.subtitles.length > 0,
  );
  const [fileName, setFileName] = useState(
    recording.name.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-'),
  );
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportStatusLabel, setExportStatusLabel] = useState<string>('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const hasSubtitles = recording.subtitles.length > 0;
  const shouldBurnSubtitles = hasSubtitles && burnSubtitles;
  const isNativeMatch =
    !shouldBurnSubtitles &&
    format === nativeFormat &&
    quality === 'high' &&
    resolution === 'original';

  const triggerDownload = (blob: Blob, ext: string) => {
    const cleanBase = fileName.trim() || 'grabacion-kromarec';
    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${cleanBase}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 4000);
  };

  const handleDownloadSrt = () => {
    if (!hasSubtitles) return;
    const srtContent = exportCuesToSrt(recording.subtitles);
    const srtBlob = new Blob([srtContent], { type: 'text/plain;charset=utf-8' });
    triggerDownload(srtBlob, 'srt');
    setExportSuccess('Subtítulos descargados como archivo .SRT.');
  };

  const handleExport = async () => {
    setExportError(null);
    setExportSuccess(null);
    setExportProgress(0);
    setExportStatusLabel('');

    if (isNativeMatch) {
      triggerDownload(recording.blob, format);
      setExportSuccess(`Video ${format.toUpperCase()} descargado al instante.`);
      return;
    }

    setIsExporting(true);
    try {
      // Vía rápida principal: WebCodecs en una sola pasada (fuera de tiempo real, acelerado por hardware)
      if (canUseWebCodecsExport(format)) {
        try {
          const fastBlob = await exportRecordingWithWebCodecs(
            recording,
            format,
            resolution,
            quality,
            shouldBurnSubtitles,
            (pct, label) => {
              setExportProgress(pct);
              setExportStatusLabel(label);
            },
          );

          triggerDownload(fastBlob, format);
          setExportSuccess(
            `Exportado en ${format.toUpperCase()}${
              shouldBurnSubtitles ? ' con subtítulos incrustados' : ''
            } (${formatBytes(fastBlob.size)}).`,
          );
          return;
        } catch (webCodecsErr) {
          console.warn(
            'WebCodecs export no disponible para esta toma, usando respaldo estándar:',
            webCodecsErr,
          );
        }
      }

      // Respaldo estándar (AVI / GIF o navegadores sin WebCodecs compatible)
      let sourceBlob = recording.blob;
      let inputExt = recording.mimeType.includes('mp4') ? 'mp4' : 'webm';

      if (shouldBurnSubtitles) {
        const burnedBlob = await burnSubtitlesIntoVideoBlob(
          recording,
          resolution,
          quality,
          (pct, label) => {
            const scaledPct =
              format === 'webm' ? pct : Math.round(pct * 0.55);
            setExportProgress(scaledPct);
            setExportStatusLabel(label);
          },
          format,
        );

        const burnedIsMp4 = burnedBlob.type.includes('mp4');
        const burnedIsWebm = burnedBlob.type.includes('webm');

        if ((format === 'webm' && burnedIsWebm) || (format === 'mp4' && burnedIsMp4)) {
          triggerDownload(burnedBlob, format);
          setExportSuccess(
            `Exportado en ${format.toUpperCase()} con subtítulos incrustados (${formatBytes(burnedBlob.size)}).`,
          );
          return;
        }

        sourceBlob = burnedBlob;
        inputExt = burnedIsMp4 ? 'mp4' : 'webm';
      }

      const query = new URLSearchParams({
        format,
        quality,
        resolution: shouldBurnSubtitles ? 'original' : resolution,
      });

      let serverBlob: Blob | null = null;
      let shouldFallbackToBrowser = false;

      try {
        setExportStatusLabel(`Convirtiendo a ${format.toUpperCase()}...`);
        const response = await fetch(`/api/export?${query.toString()}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Input-Ext': inputExt,
          },
          body: sourceBlob,
        });

        if (response.ok) {
          serverBlob = await response.blob();
        } else if (
          response.status === 404 ||
          response.status === 405 ||
          response.status === 501 ||
          response.status === 503
        ) {
          shouldFallbackToBrowser = true;
        } else {
          let errText = 'No se pudo convertir el video.';
          try {
            const data = (await response.json()) as { error?: string };
            if (data.error) errText = data.error;
          } catch {
            // Usar mensaje genérico
          }
          throw new Error(errText);
        }
      } catch (networkErr) {
        if (!serverBlob && !(networkErr instanceof Error && networkErr.message.includes('FFmpeg'))) {
          shouldFallbackToBrowser = true;
        } else {
          throw networkErr;
        }
      }

      const outBlob = shouldFallbackToBrowser
        ? await transcodeInBrowser(
            sourceBlob,
            inputExt,
            format,
            quality,
            shouldBurnSubtitles ? 'original' : resolution,
            (pct, label) => {
              const adjusted = shouldBurnSubtitles ? 55 + Math.round(pct * 0.45) : pct;
              setExportProgress(adjusted);
              setExportStatusLabel(label);
            },
          )
        : serverBlob!;

      triggerDownload(outBlob, format);
      setExportSuccess(
        `Exportado como ${format.toUpperCase()}${
          shouldBurnSubtitles ? ' con subtítulos' : ''
        } (${formatBytes(outBlob.size)}).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error durante la exportación.';
      setExportError(msg);
    } finally {
      setIsExporting(false);
      setExportProgress(0);
      setExportStatusLabel('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-4xl rounded-xl bg-[#121721] border border-[#1E2533] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Cabecera */}
        <div className="px-6 py-4 border-b border-[#1E2533] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Film className="w-5 h-5 text-[#3B82F6] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="export-modal-title"
                className="font-display text-base font-semibold text-[#F1F5F9] truncate"
              >
                Exportar grabación
              </h2>
              <p className="text-xs text-[#94A3B8] font-mono-tabular">
                {recording.width} × {recording.height} px · {formatDuration(recording.durationMs)} ·{' '}
                {formatBytes(recording.sizeBytes)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de exportación"
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#1E2533] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenido en dos columnas */}
        <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Vista previa */}
          <div className="lg:col-span-7 space-y-3">
            <div className="rounded-lg overflow-hidden bg-[#0B0E14] border border-[#1E2533] p-1 flex items-center justify-center">
              <div
                className="relative w-full max-h-[340px] bg-black"
                style={{
                  aspectRatio: `${recording.width} / ${Math.max(1, recording.height)}`,
                }}
              >
                <video
                  ref={previewVideoRef}
                  src={recording.url}
                  controls
                  playsInline
                  className="w-full h-full object-contain block"
                />
                {shouldBurnSubtitles && (
                  <SubtitleCanvasOverlay
                    width={recording.width}
                    height={recording.height}
                    style={recording.subtitleStyle}
                    cues={recording.subtitles}
                    videoRef={previewVideoRef}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  />
                )}
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-[#94A3B8]">Nombre del archivo</span>
              <div className="flex items-center rounded-lg bg-[#0B0E14] border border-[#1E2533] focus-within:border-[#3B82F6] overflow-hidden">
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  className="flex-1 px-3 py-2 bg-transparent text-sm text-[#F1F5F9] focus:outline-none"
                  placeholder="grabacion-kromarec"
                />
                <span className="px-3 py-2 text-xs font-mono-tabular text-[#94A3B8] border-l border-[#1E2533] bg-[#0E131C]">
                  .{format}
                </span>
              </div>
            </label>

            {/* Control de incrustación de subtítulos */}
            <div className="p-3 rounded-lg bg-[#0B0E14] border border-[#1E2533] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-medium text-[#F1F5F9]">
                  <Captions className="w-4 h-4 text-[#3B82F6] shrink-0" aria-hidden="true" />
                  <span>
                    {hasSubtitles
                      ? `Incrustar ${recording.subtitles.length} subtítulos al video`
                      : 'Sin subtítulos generados'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                  {hasSubtitles
                    ? shouldBurnSubtitles
                      ? canUseWebCodecsExport(format)
                        ? 'Se renderizan en una pasada rápida con WebCodecs (acelerado por hardware).'
                        : 'Se renderizan permanentemente sobre el video durante la exportación.'
                      : 'Desactivado: el video se exporta sin recodificar; puedes bajar el .SRT aparte.'
                    : 'Puedes añadir o dictar subtítulos desde el editor antes de exportar.'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {hasSubtitles && (
                  <button
                    type="button"
                    onClick={handleDownloadSrt}
                    title="Descargar subtítulos aparte en formato .SRT"
                    className="px-2.5 py-1.5 rounded-md bg-[#121721] hover:bg-[#1E2533] border border-[#1E2533] text-xs text-[#CBD5E1] cursor-pointer whitespace-nowrap"
                  >
                    .SRT
                  </button>
                )}
                {onOpenSubtitleEditor && (
                  <button
                    type="button"
                    onClick={onOpenSubtitleEditor}
                    className="px-2.5 py-1.5 rounded-md bg-[#121721] hover:bg-[#1E2533] border border-[#1E2533] text-xs text-[#CBD5E1] cursor-pointer whitespace-nowrap"
                  >
                    Editar
                  </button>
                )}
                {hasSubtitles && (
                  <input
                    type="checkbox"
                    checked={burnSubtitles}
                    onChange={(e) => setBurnSubtitles(e.target.checked)}
                    aria-label="Incrustar subtítulos en la exportación"
                    className="w-4 h-4 accent-[#3B82F6] cursor-pointer"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Configuración de formato */}
          <div className="lg:col-span-5 space-y-4">
            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#94A3B8]">Formato de salida</span>
              <div className="grid grid-cols-2 gap-2">
                {FORMAT_OPTIONS.map((opt) => {
                  const isNative = opt.id === nativeFormat;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormat(opt.id)}
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        format === opt.id
                          ? 'bg-[#3B82F6]/15 border-[#3B82F6] text-[#F1F5F9]'
                          : 'bg-[#0B0E14] border-[#1E2533] text-[#CBD5E1] hover:border-[#334155]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-sm font-semibold">
                          {opt.label}
                          {isNative && (
                            <span className="ml-1 text-[10px] font-normal text-[#60A5FA]">
                              (Nativo)
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] font-mono-tabular text-[#94A3B8]">
                          {opt.codec}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#94A3B8] truncate">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="block text-xs font-medium text-[#94A3B8]">Calidad</span>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as ExportQuality)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
                >
                  <option value="high">Alta (Nitidez máxima)</option>
                  <option value="balanced">Equilibrada</option>
                  <option value="compact">Ligera (Menor peso)</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="block text-xs font-medium text-[#94A3B8]">Resolución</span>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as ExportResolution)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
                >
                  <option value="original">Original ({recording.height}p)</option>
                  <option value="1080p">1080p Full HD</option>
                  <option value="720p">720p HD</option>
                  <option value="480p">480p Compacto</option>
                </select>
              </label>
            </div>

            {isExporting && exportStatusLabel && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#CBD5E1]">
                  <span className="truncate">{exportStatusLabel}</span>
                  {exportProgress > 0 && (
                    <span className="font-mono-tabular shrink-0">{exportProgress}%</span>
                  )}
                </div>
                {exportProgress > 0 && (
                  <div className="h-1.5 w-full rounded-full bg-[#0B0E14] border border-[#1E2533] overflow-hidden">
                    <div
                      className="h-full bg-[#3B82F6] transition-[width] duration-150"
                      style={{ width: `${exportProgress}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {exportError && (
              <div className="p-3 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/40 text-xs text-[#FCA5A5]">
                {exportError}
              </div>
            )}

            {exportSuccess && (
              <div className="p-3 rounded-lg bg-[#16A34A]/15 border border-[#16A34A]/40 text-xs text-[#86EFAC]">
                {exportSuccess}
              </div>
            )}

            <div className="pt-2 flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                disabled={isExporting}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Procesando {format.toUpperCase()}...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" aria-hidden="true" />
                    {isNativeMatch
                      ? `Exportar en ${format.toUpperCase()} (Instantáneo)`
                      : shouldBurnSubtitles
                      ? `Exportar ${format.toUpperCase()} con subtítulos`
                      : `Exportar en ${format.toUpperCase()}`}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
