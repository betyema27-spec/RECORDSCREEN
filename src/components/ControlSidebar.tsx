import { useState } from 'react';
import {
  Camera,
  Captions,
  Crop,
  Eye,
  FlipHorizontal,
  Mic,
  MicOff,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Square,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioConfig,
  CameraAspect,
  CameraConfig,
  CaptureMode,
  CropArea,
  MaskShape,
  MediaDeviceOption,
  PolygonPreset,
  RecordingSettings,
  SubtitleDictationConfig,
  SubtitleLanguage,
} from '../types/studio';
import { getActivePolygonPoints, getPresetDefaultPoints } from '../utils/masks';
import { PolygonEditor } from './PolygonEditor';
import { SubtitleStylePanel } from './SubtitleStylePanel';

interface ControlSidebarProps {
  captureMode: CaptureMode;
  onCaptureModeChange: (mode: CaptureMode) => void;
  hasScreenStream: boolean;
  hasSystemAudioTrack: boolean;
  screenResolution: { width: number; height: number };
  screenSourceLabel: string;
  screenPolicyBlocked: boolean;
  onSelectScreenSource: (mode: CaptureMode) => void;
  onStopScreenSource: () => void;
  cropArea: CropArea;
  onCropAreaChange: (crop: CropArea) => void;

  cameraConfig: CameraConfig;
  onCameraConfigChange: (updater: (prev: CameraConfig) => CameraConfig) => void;
  onToggleCamera: (enabled: boolean) => void;
  onChangeCameraDevice: (deviceId: string) => void;

  audioConfig: AudioConfig;
  onAudioConfigChange: (updater: (prev: AudioConfig) => AudioConfig) => void;
  onToggleMic: (enabled: boolean) => void;
  onChangeMicDevice: (deviceId: string) => void;
  micLevel: number;
  systemLevel: number;

  cameras: MediaDeviceOption[];
  microphones: MediaDeviceOption[];
  isScanningDevices: boolean;
  onRefreshDevices: () => void;

  settings: RecordingSettings;
  onSettingsChange: (updater: (prev: RecordingSettings) => RecordingSettings) => void;

  subtitleConfig: SubtitleDictationConfig;
  onSubtitleConfigChange: (
    updater: (prev: SubtitleDictationConfig) => SubtitleDictationConfig,
  ) => void;
  speechSupported: boolean;
  webSpeechSupported: boolean;
  isSpeechListening: boolean;
  isTestingDictation: boolean;
  onToggleTestingDictation: () => void;
  speechError: string | null;
  whisperState: 'idle' | 'loading' | 'ready' | 'error';
  whisperProgress: number;
  whisperLabel: string;
  onPreloadWhisper: () => void;
  onReplaySubtitleSample: () => void;
}

const POLYGON_PRESETS: { id: PolygonPreset; label: string }[] = [
  { id: 'hexagon', label: 'Hexágono' },
  { id: 'octagon', label: 'Octágono' },
  { id: 'diamond', label: 'Rombo' },
  { id: 'triangle', label: 'Triángulo' },
  { id: 'pentagon', label: 'Pentágono' },
  { id: 'star', label: 'Estrella' },
  { id: 'custom', label: 'Libre' },
];

const BORDER_COLORS = ['#F1F5F9', '#3B82F6', '#E11D48', '#10B981', '#F59E0B', '#0F172A'];

const LANGUAGE_OPTIONS: { id: SubtitleLanguage; label: string }[] = [
  { id: 'es-ES', label: 'Español (España)' },
  { id: 'es-MX', label: 'Español (México)' },
  { id: 'es-AR', label: 'Español (Argentina)' },
  { id: 'es-CO', label: 'Español (Colombia)' },
  { id: 'en-US', label: 'Inglés (EE. UU.)' },
  { id: 'pt-BR', label: 'Portugués (Brasil)' },
  { id: 'fr-FR', label: 'Francés' },
];

export function ControlSidebar({
  captureMode,
  onCaptureModeChange,
  hasScreenStream,
  hasSystemAudioTrack,
  screenResolution,
  screenSourceLabel,
  screenPolicyBlocked,
  onSelectScreenSource,
  onStopScreenSource,
  cropArea,
  onCropAreaChange,
  cameraConfig,
  onCameraConfigChange,
  onToggleCamera,
  onChangeCameraDevice,
  audioConfig,
  onAudioConfigChange,
  onToggleMic,
  onChangeMicDevice,
  micLevel,
  systemLevel,
  cameras,
  microphones,
  isScanningDevices,
  onRefreshDevices,
  settings,
  onSettingsChange,
  subtitleConfig,
  onSubtitleConfigChange,
  speechSupported,
  webSpeechSupported,
  isSpeechListening,
  isTestingDictation,
  onToggleTestingDictation,
  speechError,
  whisperState,
  whisperProgress,
  whisperLabel,
  onPreloadWhisper,
  onReplaySubtitleSample,
}: ControlSidebarProps) {
  const [sidebarTab, setSidebarTab] = useState<'sources' | 'subtitles'>('sources');
  const activePolyPoints = getActivePolygonPoints(cameraConfig);

  const applyCropPreset = (ratio: number | null) => {
    if (!ratio) {
      onCropAreaChange({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
      return;
    }
    const stageAspect = screenResolution.width / Math.max(1, screenResolution.height);
    let w = 0.72;
    let h = (w * stageAspect) / ratio;
    if (h > 0.82) {
      h = 0.82;
      w = (h * ratio) / stageAspect;
    }
    onCropAreaChange({
      x: Number(((1 - w) / 2).toFixed(3)),
      y: Number(((1 - h) / 2).toFixed(3)),
      width: Number(w.toFixed(3)),
      height: Number(h.toFixed(3)),
    });
  };

  const snapCameraPosition = (pos: 'tl' | 'tr' | 'bl' | 'br' | 'center') => {
    const margin = 0.03;
    const w = cameraConfig.width;
    const stageRatio = screenResolution.width / Math.max(1, screenResolution.height);
    const camRatio =
      cameraConfig.maskShape === 'circle'
        ? 1
        : cameraConfig.aspect === '1:1'
        ? 1
        : cameraConfig.aspect === '4:3'
        ? 4 / 3
        : 16 / 9;
    const h = (w * stageRatio) / camRatio;

    onCameraConfigChange((prev) => {
      if (pos === 'tl') return { ...prev, x: margin, y: margin };
      if (pos === 'tr') return { ...prev, x: Math.max(margin, 1 - w - margin), y: margin };
      if (pos === 'bl') return { ...prev, x: margin, y: Math.max(margin, 1 - h - margin) };
      if (pos === 'br') {
        return {
          ...prev,
          x: Math.max(margin, 1 - w - margin),
          y: Math.max(margin, 1 - h - margin),
        };
      }
      return {
        ...prev,
        x: Math.max(0, (1 - w) / 2),
        y: Math.max(0, (1 - h) / 2),
      };
    });
  };

  return (
    <aside className="w-[340px] shrink-0 border-r border-[#1E2533] bg-[#121721] flex flex-col overflow-hidden">
      {/* Selector superior de sección */}
      <div className="p-2.5 border-b border-[#1E2533] bg-[#0E131C] shrink-0">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
          <button
            type="button"
            onClick={() => setSidebarTab('sources')}
            className={`py-1.5 px-2 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sidebarTab === 'sources'
                ? 'bg-[#1E2533] text-[#F1F5F9]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            Fuentes y cámara
          </button>
          <button
            type="button"
            onClick={() => {
              setSidebarTab('subtitles');
              if (!subtitleConfig.showPreviewSample && !isTestingDictation) {
                onSubtitleConfigChange((prev) => ({ ...prev, showPreviewSample: true }));
              }
            }}
            className={`py-1.5 px-2 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sidebarTab === 'subtitles'
                ? 'bg-[#1E2533] text-[#F1F5F9]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            <Captions className="w-3.5 h-3.5" aria-hidden="true" />
            Subtítulos
          </button>
        </div>
      </div>

      {sidebarTab === 'sources' ? (
        <div className="flex-1 overflow-y-auto flex flex-col divide-y divide-[#1E2533]">
      {/* SECCIÓN 1: CAPTURA DE PANTALLA */}
      <section className="p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xs font-semibold tracking-wide text-[#CBD5E1]">
            Captura de pantalla
          </h2>
          {hasScreenStream && (
            <button
              type="button"
              onClick={onStopScreenSource}
              className="text-xs text-[#94A3B8] hover:text-[#FB7185] transition-colors cursor-pointer"
            >
              Desconectar
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
          {(
            [
              { id: 'screen', label: 'Pantalla' },
              { id: 'window', label: 'Ventana' },
              { id: 'area', label: 'Área' },
            ] as { id: CaptureMode; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onCaptureModeChange(item.id);
                if (item.id !== 'area' && !hasScreenStream) {
                  onSelectScreenSource(item.id);
                }
              }}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                captureMode === item.id
                  ? 'bg-[#1E2533] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onSelectScreenSource(captureMode)}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#1E2533] hover:bg-[#273145] text-[#F1F5F9] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Monitor className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
          {hasScreenStream
            ? 'Cambiar pantalla o ventana'
            : captureMode === 'window'
            ? 'Elegir ventana'
            : captureMode === 'area'
            ? 'Elegir fuente para recortar'
            : 'Elegir pantalla o pestaña'}
        </button>

        {hasScreenStream && (
          <p className="text-[11px] text-[#4ADE80] font-mono-tabular truncate">
            Activa: {screenSourceLabel || 'Fuente compartida'} · {screenResolution.width}×
            {screenResolution.height}
          </p>
        )}

        {screenPolicyBlocked && (
          <div className="p-2.5 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 space-y-2 text-[11px] text-[#FDE68A]">
            <p className="leading-snug">
              Este visor embebido restringe la captura de pantalla. Ábrelo en una pestaña nueva para elegir pantalla, ventana o área.
            </p>
            <a
              href={typeof window !== 'undefined' ? window.location.href : '/'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center w-full py-1.5 px-2.5 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0E14] font-semibold transition-colors"
            >
              Abrir estudio en pestaña nueva
            </a>
          </div>
        )}

        {captureMode === 'area' && (
          <div className="pt-1 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#94A3B8]">
              <span className="inline-flex items-center gap-1.5">
                <Crop className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
                Área personalizada
              </span>
              <button
                type="button"
                onClick={() => onCropAreaChange({ x: 0, y: 0, width: 1, height: 1 })}
                className="inline-flex items-center gap-1 text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Completa
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => applyCropPreset(16 / 9)}
                className="py-1 rounded bg-[#0B0E14] hover:bg-[#1E2533] border border-[#1E2533] text-[11px] text-[#CBD5E1] cursor-pointer"
              >
                16:9
              </button>
              <button
                type="button"
                onClick={() => applyCropPreset(4 / 3)}
                className="py-1 rounded bg-[#0B0E14] hover:bg-[#1E2533] border border-[#1E2533] text-[11px] text-[#CBD5E1] cursor-pointer"
              >
                4:3
              </button>
              <button
                type="button"
                onClick={() => applyCropPreset(9 / 16)}
                className="py-1 rounded bg-[#0B0E14] hover:bg-[#1E2533] border border-[#1E2533] text-[11px] text-[#CBD5E1] cursor-pointer"
              >
                9:16
              </button>
              <button
                type="button"
                onClick={() => applyCropPreset(1)}
                className="py-1 rounded bg-[#0B0E14] hover:bg-[#1E2533] border border-[#1E2533] text-[11px] text-[#CBD5E1] cursor-pointer"
              >
                1:1
              </button>
            </div>
            <p className="font-mono-tabular text-[11px] text-[#94A3B8]">
              Recorte: {Math.round(cropArea.width * screenResolution.width)} ×{' '}
              {Math.round(cropArea.height * screenResolution.height)} px
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <label className="space-y-1">
            <span className="block text-[11px] text-[#94A3B8]">Resolución</span>
            <select
              value={settings.resolutionPreset}
              onChange={(e) =>
                onSettingsChange((prev) => ({
                  ...prev,
                  resolutionPreset: e.target.value as RecordingSettings['resolutionPreset'],
                }))
              }
              className="w-full h-8 px-2 rounded-md bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
            >
              <option value="original">Original</option>
              <option value="1080p">1080p HD</option>
              <option value="720p">720p</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-[11px] text-[#94A3B8]">Fluidez</span>
            <select
              value={settings.fps}
              onChange={(e) =>
                onSettingsChange((prev) => ({
                  ...prev,
                  fps: Number(e.target.value) as 30 | 60,
                }))
              }
              className="w-full h-8 px-2 rounded-md bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
            >
              <option value={30}>30 fps</option>
              <option value={60}>60 fps</option>
            </select>
          </label>
        </div>
      </section>

      {/* SECCIÓN 2: CÁMARA Y MÁSCARAS */}
      <section className="p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xs font-semibold tracking-wide text-[#CBD5E1]">
            Cámara y máscara
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onCameraConfigChange((prev) => ({ ...prev, mirror: !prev.mirror }))
              }
              title="Voltear horizontalmente (espejo)"
              className={`p-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                cameraConfig.mirror
                  ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-[#60A5FA]'
                  : 'bg-[#0B0E14] border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onToggleCamera(!cameraConfig.enabled)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                cameraConfig.enabled
                  ? 'bg-[#3B82F6] text-white'
                  : 'bg-[#0B0E14] border border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {cameraConfig.enabled ? (
                <>
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  Activa
                </>
              ) : (
                <>
                  <VideoOff className="w-3.5 h-3.5" aria-hidden="true" />
                  Inactiva
                </>
              )}
            </button>
          </div>
        </div>

        {/* Selector de fuente de cámara */}
        <label className="block space-y-1">
          <span className="block text-[11px] text-[#94A3B8]">Dispositivo de cámara</span>
          <select
            value={cameraConfig.deviceId}
            onChange={(e) => onChangeCameraDevice(e.target.value)}
            className="w-full h-8 px-2.5 rounded-md bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
          >
            {cameras.length === 0 && <option value="">Cámara predeterminada</option>}
            {cameras.map((cam) => (
              <option key={cam.deviceId} value={cam.deviceId}>
                {cam.label}
              </option>
            ))}
          </select>
        </label>

        {/* Selector de forma de máscara */}
        <div className="space-y-1.5">
          <span className="block text-[11px] text-[#94A3B8]">Forma de máscara</span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
            {(
              [
                { id: 'circle', label: 'Circular' },
                { id: 'rounded-rect', label: 'Cuadrada' },
                { id: 'polygon', label: 'Polígono' },
              ] as { id: MaskShape; label: string }[]
            ).map((shape) => (
              <button
                key={shape.id}
                type="button"
                onClick={() =>
                  onCameraConfigChange((prev) => ({ ...prev, maskShape: shape.id }))
                }
                className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  cameraConfig.maskShape === shape.id
                    ? 'bg-[#1E2533] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {shape.label}
              </button>
            ))}
          </div>
        </div>

        {/* Opciones de Cuadrada (redondez + relación de aspecto) */}
        {cameraConfig.maskShape === 'rounded-rect' && (
          <div className="space-y-2.5 pt-0.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#94A3B8]">Redondez de esquinas</span>
                <span className="font-mono-tabular text-[#CBD5E1]">
                  {cameraConfig.cornerRadius}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={50}
                value={cameraConfig.cornerRadius}
                onChange={(e) =>
                  onCameraConfigChange((prev) => ({
                    ...prev,
                    cornerRadius: Number(e.target.value),
                  }))
                }
                className="studio-range"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#94A3B8]">Proporción</span>
              <div className="flex items-center gap-1">
                {(['1:1', '4:3', '16:9'] as CameraAspect[]).map((asp) => (
                  <button
                    key={asp}
                    type="button"
                    onClick={() =>
                      onCameraConfigChange((prev) => ({ ...prev, aspect: asp }))
                    }
                    className={`px-2 py-1 rounded text-[11px] font-mono-tabular cursor-pointer ${
                      cameraConfig.aspect === asp
                        ? 'bg-[#3B82F6] text-white'
                        : 'bg-[#0B0E14] border border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {asp}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Opciones de Polígonos personalizables */}
        {cameraConfig.maskShape === 'polygon' && (
          <div className="space-y-3 pt-0.5">
            <div className="grid grid-cols-4 gap-1">
              {POLYGON_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onCameraConfigChange((prev) => {
                      const nextCustom =
                        preset.id === 'custom'
                          ? prev.customPoints.length >= 3
                            ? prev.customPoints
                            : getPresetDefaultPoints(
                                prev.polygonPreset === 'custom' ? 'hexagon' : prev.polygonPreset,
                                prev.polygonSides,
                                prev.polygonRotation,
                              )
                          : prev.customPoints;
                      return {
                        ...prev,
                        polygonPreset: preset.id,
                        customPoints: nextCustom,
                      };
                    })
                  }
                  className={`py-1.5 px-1 rounded text-[11px] font-medium transition-colors truncate cursor-pointer ${
                    cameraConfig.polygonPreset === preset.id
                      ? 'bg-[#3B82F6] text-white'
                      : 'bg-[#0B0E14] border border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {cameraConfig.polygonPreset !== 'custom' ? (
              <div className="space-y-2.5">
                {cameraConfig.polygonPreset === 'star' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#94A3B8]">Puntas de estrella</span>
                      <span className="font-mono-tabular text-[#CBD5E1]">
                        {cameraConfig.polygonSides}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={10}
                      value={cameraConfig.polygonSides}
                      onChange={(e) =>
                        onCameraConfigChange((prev) => ({
                          ...prev,
                          polygonSides: Number(e.target.value),
                        }))
                      }
                      className="studio-range"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#94A3B8]">Rotación</span>
                    <span className="font-mono-tabular text-[#CBD5E1]">
                      {cameraConfig.polygonRotation}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={cameraConfig.polygonRotation}
                    onChange={(e) =>
                      onCameraConfigChange((prev) => ({
                        ...prev,
                        polygonRotation: Number(e.target.value),
                      }))
                    }
                    className="studio-range"
                  />
                </div>
              </div>
            ) : (
              <PolygonEditor
                points={activePolyPoints}
                onChange={(pts) =>
                  onCameraConfigChange((prev) => ({
                    ...prev,
                    polygonPreset: 'custom',
                    customPoints: pts,
                  }))
                }
                onReset={() =>
                  onCameraConfigChange((prev) => ({
                    ...prev,
                    customPoints: getPresetDefaultPoints('hexagon', 6, 0),
                  }))
                }
              />
            )}
          </div>
        )}

        {/* Tamaño, Opacidad y Borde */}
        <div className="space-y-2.5 pt-1">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">Tamaño de cámara</span>
              <span className="font-mono-tabular text-[#CBD5E1]">
                {Math.round(cameraConfig.width * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={12}
              max={60}
              value={Math.round(cameraConfig.width * 100)}
              onChange={(e) =>
                onCameraConfigChange((prev) => ({
                  ...prev,
                  width: Number(e.target.value) / 100,
                }))
              }
              className="studio-range"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">Opacidad</span>
              <span className="font-mono-tabular text-[#CBD5E1]">
                {Math.round(cameraConfig.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              value={Math.round(cameraConfig.opacity * 100)}
              onChange={(e) =>
                onCameraConfigChange((prev) => ({
                  ...prev,
                  opacity: Number(e.target.value) / 100,
                }))
              }
              className="studio-range"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">Borde</span>
              <span className="font-mono-tabular text-[#CBD5E1]">
                {cameraConfig.borderWidth} px
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                min={0}
                max={8}
                value={cameraConfig.borderWidth}
                onChange={(e) =>
                  onCameraConfigChange((prev) => ({
                    ...prev,
                    borderWidth: Number(e.target.value),
                  }))
                }
                className="studio-range flex-1"
              />
              <div className="flex items-center gap-1 shrink-0">
                {BORDER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Color de borde ${c}`}
                    onClick={() =>
                      onCameraConfigChange((prev) => ({ ...prev, borderColor: c }))
                    }
                    className={`w-4 h-4 rounded-full border cursor-pointer ${
                      cameraConfig.borderColor === c
                        ? 'border-[#3B82F6] scale-110'
                        : 'border-[#334155]'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Posición rápida */}
          <div className="space-y-1">
            <span className="block text-[11px] text-[#94A3B8]">Posición rápida</span>
            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  { id: 'tl', label: 'Sup. I' },
                  { id: 'tr', label: 'Sup. D' },
                  { id: 'center', label: 'Centro' },
                  { id: 'bl', label: 'Inf. I' },
                  { id: 'br', label: 'Inf. D' },
                ] as const
              ).map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => snapCameraPosition(pos.id)}
                  className="py-1 rounded bg-[#0B0E14] hover:bg-[#1E2533] border border-[#1E2533] text-[11px] text-[#CBD5E1] cursor-pointer"
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECCIÓN 3: FUENTES DE AUDIO */}
      <section className="p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xs font-semibold tracking-wide text-[#CBD5E1]">
            Fuentes de audio
          </h2>
          <button
            type="button"
            onClick={onRefreshDevices}
            disabled={isScanningDevices}
            title="Actualizar lista de dispositivos"
            className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
          >
            <RefreshCw
              className={`w-3 h-3 ${isScanningDevices ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Actualizar
          </button>
        </div>

        {/* Micrófono */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#E2E8F0]">Micrófono</span>
            <button
              type="button"
              onClick={() => onToggleMic(!audioConfig.micEnabled)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                audioConfig.micEnabled
                  ? 'bg-[#16A34A]/20 text-[#4ADE80] border border-[#16A34A]/40'
                  : 'bg-[#0B0E14] border border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {audioConfig.micEnabled ? (
                <>
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  Activo
                </>
              ) : (
                <>
                  <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                  Silenciado
                </>
              )}
            </button>
          </div>

          <select
            value={audioConfig.micDeviceId}
            onChange={(e) => onChangeMicDevice(e.target.value)}
            className="w-full h-8 px-2.5 rounded-md bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
          >
            {microphones.length === 0 && <option value="">Micrófono predeterminado</option>}
            {microphones.map((mic) => (
              <option key={mic.deviceId} value={mic.deviceId}>
                {mic.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2.5">
            <input
              type="range"
              min={0}
              max={150}
              value={Math.round(audioConfig.micGain * 100)}
              onChange={(e) =>
                onAudioConfigChange((prev) => ({
                  ...prev,
                  micGain: Number(e.target.value) / 100,
                }))
              }
              className="studio-range flex-1"
            />
            <span className="font-mono-tabular text-[11px] text-[#94A3B8] w-9 text-right">
              {Math.round(audioConfig.micGain * 100)}%
            </span>
          </div>

          {/* Medidor VU Micrófono */}
          <div className="h-1.5 w-full rounded-full bg-[#0B0E14] overflow-hidden border border-[#1E2533]">
            <div
              className="h-full bg-[#16A34A] transition-[width] duration-75"
              style={{ width: `${Math.round(micLevel * 100)}%` }}
            />
          </div>
        </div>

        {/* Audio del equipo (sistema) */}
        <div className="space-y-2 pt-2 border-t border-[#1E2533]/60">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#E2E8F0]">Audio del equipo</span>
            <button
              type="button"
              onClick={() =>
                onAudioConfigChange((prev) => ({
                  ...prev,
                  systemAudioEnabled: !prev.systemAudioEnabled,
                }))
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                audioConfig.systemAudioEnabled
                  ? 'bg-[#3B82F6]/20 text-[#60A5FA] border border-[#3B82F6]/40'
                  : 'bg-[#0B0E14] border border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {audioConfig.systemAudioEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Incluido
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                  Excluido
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <input
              type="range"
              min={0}
              max={150}
              value={Math.round(audioConfig.systemGain * 100)}
              onChange={(e) =>
                onAudioConfigChange((prev) => ({
                  ...prev,
                  systemGain: Number(e.target.value) / 100,
                }))
              }
              className="studio-range flex-1"
            />
            <span className="font-mono-tabular text-[11px] text-[#94A3B8] w-9 text-right">
              {Math.round(audioConfig.systemGain * 100)}%
            </span>
          </div>

          {/* Medidor VU Sistema */}
          <div className="h-1.5 w-full rounded-full bg-[#0B0E14] overflow-hidden border border-[#1E2533]">
            <div
              className="h-full bg-[#3B82F6] transition-[width] duration-75"
              style={{ width: `${Math.round(systemLevel * 100)}%` }}
            />
          </div>

          {hasScreenStream && !hasSystemAudioTrack && audioConfig.systemAudioEnabled && (
            <p className="text-[11px] text-[#F59E0B] leading-snug">
              La fuente compartida no incluyó audio del sistema. Marca "Compartir audio" al elegir la pantalla o pestaña.
            </p>
          )}
        </div>
      </section>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto flex flex-col divide-y divide-[#1E2533]">
          {/* Dictado de voz en el navegador */}
          <section className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xs font-semibold tracking-wide text-[#CBD5E1]">
                Transcripción en navegador
              </h2>
              <button
                type="button"
                onClick={() =>
                  onSubtitleConfigChange((prev) => ({ ...prev, enabled: !prev.enabled }))
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  subtitleConfig.enabled
                    ? 'bg-[#3B82F6] text-white'
                    : 'bg-[#0B0E14] border border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {subtitleConfig.enabled ? 'Activado' : 'Desactivado'}
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] text-[#94A3B8]">Motor (sin APIs ni nube)</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
                <button
                  type="button"
                  onClick={() =>
                    onSubtitleConfigChange((prev) => ({ ...prev, engine: 'webspeech' }))
                  }
                  className={`py-1.5 px-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    subtitleConfig.engine === 'webspeech'
                      ? 'bg-[#1E2533] text-[#F1F5F9]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  Dictado directo
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSubtitleConfigChange((prev) => ({ ...prev, engine: 'whisper' }))
                  }
                  className={`py-1.5 px-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    subtitleConfig.engine === 'whisper'
                      ? 'bg-[#1E2533] text-[#F1F5F9]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  Whisper local
                </button>
              </div>
              <p className="text-[11px] text-[#94A3B8] leading-snug">
                {subtitleConfig.engine === 'webspeech'
                  ? 'Usa el dictado nativo de Chrome en tiempo real. Los subtítulos se editan tras grabar y solo se incrustan al exportar.'
                  : 'Descarga y ejecuta Whisper directamente en Chrome/Chromium sin claves API. Ideal si Chromium bloquea el dictado directo.'}
              </p>
            </div>

            {subtitleConfig.engine === 'webspeech' && !webSpeechSupported && (
              <div className="p-2.5 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 space-y-2 text-[11px] text-[#FDE68A] leading-snug">
                <p>
                  Este navegador no expone Web Speech API. Puedes usar Whisper local para transcribir directamente en el navegador.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onSubtitleConfigChange((prev) => ({ ...prev, engine: 'whisper' }))
                  }
                  className="w-full py-1 px-2 rounded bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0E14] font-semibold cursor-pointer"
                >
                  Cambiar a Whisper local
                </button>
              </div>
            )}

            {subtitleConfig.engine === 'whisper' && (
              <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#1E2533] space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#CBD5E1] truncate">
                    {whisperState === 'ready'
                      ? 'Modelo Whisper en caché listo'
                      : whisperState === 'loading'
                      ? whisperLabel || 'Descargando modelo...'
                      : 'Modelo local (~40 MB, 1 sola vez)'}
                  </span>
                  {whisperState === 'loading' && (
                    <span className="font-mono-tabular text-[#60A5FA] shrink-0">
                      {whisperProgress}%
                    </span>
                  )}
                </div>
                {whisperState === 'loading' && (
                  <div className="h-1.5 w-full rounded-full bg-[#121721] overflow-hidden">
                    <div
                      className="h-full bg-[#3B82F6] transition-[width] duration-150"
                      style={{ width: `${whisperProgress}%` }}
                    />
                  </div>
                )}
                {whisperState !== 'ready' && (
                  <button
                    type="button"
                    disabled={whisperState === 'loading'}
                    onClick={onPreloadWhisper}
                    className="w-full py-1.5 px-2.5 rounded-md bg-[#1E2533] hover:bg-[#273145] disabled:opacity-50 text-xs font-medium text-[#F1F5F9] cursor-pointer"
                  >
                    {whisperState === 'loading'
                      ? 'Descargando Whisper...'
                      : 'Descargar Whisper ahora'}
                  </button>
                )}
              </div>
            )}

            {speechError && (
              <div className="p-2.5 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/40 text-[11px] text-[#FCA5A5] space-y-1.5 leading-snug">
                <p>{speechError}</p>
                {subtitleConfig.engine === 'webspeech' && (
                  <button
                    type="button"
                    onClick={() =>
                      onSubtitleConfigChange((prev) => ({ ...prev, engine: 'whisper' }))
                    }
                    className="underline text-[#FDE68A] hover:text-white cursor-pointer"
                  >
                    Cambiar a Whisper local en navegador
                  </button>
                )}
              </div>
            )}

            <label className="block space-y-1">
              <span className="block text-[11px] text-[#94A3B8]">Idioma de dictado</span>
              <select
                value={subtitleConfig.language}
                onChange={(e) =>
                  onSubtitleConfigChange((prev) => ({
                    ...prev,
                    language: e.target.value as SubtitleLanguage,
                  }))
                }
                className="w-full h-8 px-2.5 rounded-md bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!speechSupported || !subtitleConfig.enabled}
                onClick={onToggleTestingDictation}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${
                  isTestingDictation && isSpeechListening
                    ? 'bg-[#16A34A]/20 border-[#16A34A]/50 text-[#4ADE80]'
                    : 'bg-[#0B0E14] hover:bg-[#18202E] border-[#1E2533] text-[#CBD5E1]'
                }`}
              >
                {isTestingDictation ? (
                  <>
                    <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                    Detener prueba
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
                    Probar dictado
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  onSubtitleConfigChange((prev) => ({
                    ...prev,
                    showPreviewSample: !prev.showPreviewSample,
                  }))
                }
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  subtitleConfig.showPreviewSample
                    ? 'bg-[#1E2533] border-[#3B82F6]/60 text-[#F1F5F9]'
                    : 'bg-[#0B0E14] border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                Muestra
              </button>
            </div>

            {subtitleConfig.showPreviewSample && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={subtitleConfig.sampleText}
                  onChange={(e) =>
                    onSubtitleConfigChange((prev) => ({
                      ...prev,
                      sampleText: e.target.value,
                    }))
                  }
                  placeholder="Texto de muestra en el lienzo..."
                  className="flex-1 h-8 px-2.5 rounded-md bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
                />
                <button
                  type="button"
                  onClick={onReplaySubtitleSample}
                  title="Repetir animación"
                  className="h-8 px-2.5 rounded-md bg-[#0B0E14] hover:bg-[#1E2533] border border-[#1E2533] text-[#CBD5E1] cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>

          {/* Estilos y efectos previos */}
          <section className="p-4">
            <SubtitleStylePanel
              style={subtitleConfig.style}
              onChange={(updater) =>
                onSubtitleConfigChange((prev) => ({
                  ...prev,
                  style: updater(prev.style),
                }))
              }
            />
          </section>
        </div>
      )}
    </aside>
  );
}
