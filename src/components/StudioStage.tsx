import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crop,
  FlipHorizontal,
  Maximize2,
  Monitor,
  Move,
  RotateCcw,
} from 'lucide-react';
import type {
  CameraConfig,
  CaptureMode,
  CropArea,
  RecordingSettings,
  RecordingStatus,
  SubtitleCue,
  SubtitleDictationConfig,
} from '../types/studio';
import {
  getActivePolygonPoints,
  getAspectMultiplier,
  polygonPointsToCssClipPath,
  polygonPointsToSvgPoints,
} from '../utils/masks';
import { SubtitleCanvasOverlay } from './SubtitleCanvasOverlay';

interface StudioStageProps {
  screenStream: MediaStream | null;
  cameraStream: MediaStream | null;
  screenResolution: { width: number; height: number };
  captureMode: CaptureMode;
  cropArea: CropArea;
  onCropAreaChange: (crop: CropArea) => void;
  cameraConfig: CameraConfig;
  onCameraConfigChange: (updater: (prev: CameraConfig) => CameraConfig) => void;
  settings: RecordingSettings;
  onSettingsChange: (updater: (prev: RecordingSettings) => RecordingSettings) => void;
  outputDimensions: { width: number; height: number };
  status: RecordingStatus;
  countdownValue: number;
  micLevel: number;
  systemLevel: number;
  micEnabled: boolean;
  systemAudioEnabled: boolean;
  screenPolicyBlocked: boolean;
  onSelectScreenMode: (mode: CaptureMode) => void;
  onToggleCamera: () => void;
  subtitleConfig: SubtitleDictationConfig;
  liveInterimText: string;
  recordedCues: SubtitleCue[];
  elapsedMs: number;
  isSpeechListening: boolean;
  sampleReplayToken: number;
}

type DragKind =
  | { type: 'cam-move'; startX: number; startY: number; origX: number; origY: number }
  | { type: 'cam-resize'; corner: 'nw' | 'ne' | 'sw' | 'se'; startX: number; origX: number; origY: number; origW: number }
  | { type: 'crop-move'; startX: number; startY: number; orig: CropArea }
  | {
      type: 'crop-resize';
      handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
      startX: number;
      startY: number;
      orig: CropArea;
    };

export function StudioStage({
  screenStream,
  cameraStream,
  screenResolution,
  captureMode,
  cropArea,
  onCropAreaChange,
  cameraConfig,
  onCameraConfigChange,
  settings,
  onSettingsChange,
  outputDimensions,
  status,
  countdownValue,
  micLevel,
  systemLevel,
  micEnabled,
  systemAudioEnabled,
  screenPolicyBlocked,
  onSelectScreenMode,
  onToggleCamera,
  subtitleConfig,
  liveInterimText,
  recordedCues,
  elapsedMs,
  isSpeechListening,
  sampleReplayToken,
}: StudioStageProps) {
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const croppedVideoCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isEditingCrop, setIsEditingCrop] = useState(true);
  const [stageBackdrop, setStageBackdrop] = useState<'dark' | 'grid'>('grid');
  const [dragState, setDragState] = useState<DragKind | null>(null);
  const [isCameraHovered, setIsCameraHovered] = useState(false);
  const [sampleNowMs, setSampleNowMs] = useState<number>(0);

  // Reloj cíclico para previsualizar animaciones de subtítulos en modo muestra
  useEffect(() => {
    if (status !== 'idle' || !subtitleConfig.showPreviewSample) return;
    const startedAt = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      setSampleNowMs((now - startedAt) % 3400);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    status,
    subtitleConfig.showPreviewSample,
    subtitleConfig.style.animation,
    sampleReplayToken,
  ]);

  // Cuando cambia a modo área, activar edición de recorte por defecto
  useEffect(() => {
    if (captureMode === 'area') {
      setIsEditingCrop(true);
    }
  }, [captureMode]);

  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = screenStream;
      if (screenStream) {
        screenVideoRef.current.play().catch(() => {});
      }
    }
  }, [screenStream]);

  useEffect(() => {
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = cameraStream;
      if (cameraStream) {
        camVideoRef.current.play().catch(() => {});
      }
    }
  }, [cameraStream]);

  // Si está en modo área y el usuario elige "Vista recortada", renderizar vista previa recortada en canvas
  const showCroppedPreview = captureMode === 'area' && !isEditingCrop && Boolean(screenStream);

  useEffect(() => {
    if (!showCroppedPreview || !screenStream) return;
    let rafId = 0;
    const draw = () => {
      const vid = screenVideoRef.current;
      const cvs = croppedVideoCanvasRef.current;
      if (vid && cvs && vid.readyState >= 2 && vid.videoWidth > 0) {
        const sx = Math.round(cropArea.x * vid.videoWidth);
        const sy = Math.round(cropArea.y * vid.videoHeight);
        const sw = Math.max(16, Math.round(cropArea.width * vid.videoWidth));
        const sh = Math.max(16, Math.round(cropArea.height * vid.videoHeight));
        if (cvs.width !== sw || cvs.height !== sh) {
          cvs.width = sw;
          cvs.height = sh;
        }
        const ctx = cvs.getContext('2d');
        if (ctx) {
          ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, sw, sh);
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [showCroppedPreview, screenStream, cropArea]);

  const stageAspectRatio = useMemo(() => {
    if (showCroppedPreview) {
      const w = Math.max(1, cropArea.width * screenResolution.width);
      const h = Math.max(1, cropArea.height * screenResolution.height);
      return w / h;
    }
    return screenResolution.width / Math.max(1, screenResolution.height);
  }, [showCroppedPreview, cropArea, screenResolution]);

  // Proporción de la cámara en coordenadas del contenedor actual
  const camStageMetrics = useMemo(() => {
    const camAspect =
      cameraConfig.maskShape === 'circle' ? 1 : getAspectMultiplier(cameraConfig.aspect);
    const areaFactorW = captureMode === 'area' && isEditingCrop ? cropArea.width : 1;
    const areaFactorH = captureMode === 'area' && isEditingCrop ? cropArea.height : 1;
    const areaOffsetX = captureMode === 'area' && isEditingCrop ? cropArea.x : 0;
    const areaOffsetY = captureMode === 'area' && isEditingCrop ? cropArea.y : 0;

    // Altura normalizada relativa al área de salida
    const outAspect = outputDimensions.width / Math.max(1, outputDimensions.height);
    const normWInOut = cameraConfig.width;
    const normHInOut = (normWInOut * outAspect) / camAspect;

    return {
      leftPct: (areaOffsetX + cameraConfig.x * areaFactorW) * 100,
      topPct: (areaOffsetY + cameraConfig.y * areaFactorH) * 100,
      widthPct: normWInOut * areaFactorW * 100,
      heightPct: normHInOut * areaFactorH * 100,
      normHInOut,
      areaFactorW,
      areaFactorH,
    };
  }, [cameraConfig, captureMode, isEditingCrop, cropArea, outputDimensions]);

  // Gestión global de arrastre y redimensionado con Pointer Events
  useEffect(() => {
    if (!dragState) return;

    const onPointerMove = (e: PointerEvent) => {
      const box = stageBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dx = (e.clientX - dragState.startX) / rect.width;

      if (dragState.type === 'cam-move') {
        const dy = (e.clientY - dragState.startY) / rect.height;
        const relDx = dx / camStageMetrics.areaFactorW;
        const relDy = dy / camStageMetrics.areaFactorH;
        const maxX = Math.max(0, 1 - cameraConfig.width);
        const maxY = Math.max(0, 1 - camStageMetrics.normHInOut);
        const nx = Math.max(0, Math.min(maxX, dragState.origX + relDx));
        const ny = Math.max(0, Math.min(maxY, dragState.origY + relDy));
        onCameraConfigChange((prev) => ({ ...prev, x: nx, y: ny }));
      } else if (dragState.type === 'cam-resize') {
        const relDx = dx / camStageMetrics.areaFactorW;
        let nextW = dragState.origW;
        let nextX = dragState.origX;

        if (dragState.corner === 'se' || dragState.corner === 'ne') {
          nextW = Math.max(0.1, Math.min(0.75, dragState.origW + relDx));
        } else {
          const proposedW = Math.max(0.1, Math.min(0.75, dragState.origW - relDx));
          const deltaW = proposedW - dragState.origW;
          nextW = proposedW;
          nextX = Math.max(0, dragState.origX - deltaW);
        }

        const outAspect = outputDimensions.width / Math.max(1, outputDimensions.height);
        const camAspect =
          cameraConfig.maskShape === 'circle' ? 1 : getAspectMultiplier(cameraConfig.aspect);
        const nextH = (nextW * outAspect) / camAspect;
        const clampedX = Math.max(0, Math.min(1 - nextW, nextX));
        const clampedY = Math.max(0, Math.min(1 - nextH, dragState.origY));

        onCameraConfigChange((prev) => ({
          ...prev,
          width: nextW,
          x: clampedX,
          y: clampedY,
        }));
      } else if (dragState.type === 'crop-move') {
        const dy = (e.clientY - dragState.startY) / rect.height;
        const nx = Math.max(0, Math.min(1 - dragState.orig.width, dragState.orig.x + dx));
        const ny = Math.max(0, Math.min(1 - dragState.orig.height, dragState.orig.y + dy));
        onCropAreaChange({
          ...dragState.orig,
          x: nx,
          y: ny,
        });
      } else if (dragState.type === 'crop-resize') {
        const dy = (e.clientY - dragState.startY) / rect.height;
        const minSize = 0.12;
        let { x, y, width, height } = dragState.orig;
        const h = dragState.handle;

        if (h.includes('e')) {
          width = Math.max(minSize, Math.min(1 - x, dragState.orig.width + dx));
        }
        if (h.includes('s')) {
          height = Math.max(minSize, Math.min(1 - y, dragState.orig.height + dy));
        }
        if (h.includes('w')) {
          const maxLeft = dragState.orig.x + dragState.orig.width - minSize;
          const nextX = Math.max(0, Math.min(maxLeft, dragState.orig.x + dx));
          width = dragState.orig.x + dragState.orig.width - nextX;
          x = nextX;
        }
        if (h.includes('n')) {
          const maxTop = dragState.orig.y + dragState.orig.height - minSize;
          const nextY = Math.max(0, Math.min(maxTop, dragState.orig.y + dy));
          height = dragState.orig.y + dragState.orig.height - nextY;
          y = nextY;
        }

        onCropAreaChange({ x, y, width, height });
      }
    };

    const onPointerUp = () => {
      setDragState(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [
    dragState,
    camStageMetrics.areaFactorW,
    camStageMetrics.areaFactorH,
    camStageMetrics.normHInOut,
    cameraConfig.width,
    cameraConfig.maskShape,
    cameraConfig.aspect,
    outputDimensions.width,
    outputDimensions.height,
    onCameraConfigChange,
    onCropAreaChange,
  ]);

  const activePolygonPoints = getActivePolygonPoints(cameraConfig);

  const cameraClipPath = useMemo(() => {
    if (cameraConfig.maskShape === 'circle') {
      return 'ellipse(50% 50% at 50% 50%)';
    }
    if (cameraConfig.maskShape === 'polygon') {
      return polygonPointsToCssClipPath(activePolygonPoints);
    }
    return undefined;
  }, [cameraConfig.maskShape, activePolygonPoints]);

  const roundedRectBorderRadius =
    cameraConfig.maskShape === 'rounded-rect' ? `${cameraConfig.cornerRadius}%` : undefined;

  return (
    <main className="flex-1 flex flex-col min-w-0 bg-[#0B0E14] overflow-hidden">
      {/* Barra contextual superior del lienzo */}
      <div className="h-11 px-5 border-b border-[#1E2533] bg-[#0E131C] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 text-xs text-[#94A3B8] min-w-0">
          <span className="font-mono-tabular text-[#CBD5E1] whitespace-nowrap">
            {outputDimensions.width} × {outputDimensions.height} px
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular whitespace-nowrap">{settings.fps} fps</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">
            {captureMode === 'screen'
              ? 'Pantalla completa'
              : captureMode === 'window'
              ? 'Ventana de aplicación'
              : 'Área personalizada'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {captureMode === 'area' && screenStream && (
            <button
              type="button"
              onClick={() => setIsEditingCrop((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isEditingCrop
                  ? 'bg-[#3B82F6] text-white'
                  : 'bg-[#18202E] text-[#CBD5E1] hover:text-white'
              }`}
            >
              {isEditingCrop ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Ver área recortada
                </>
              ) : (
                <>
                  <Crop className="w-3.5 h-3.5" aria-hidden="true" />
                  Ajustar recorte
                </>
              )}
            </button>
          )}

          {!screenStream && (
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0B0E14] border border-[#1E2533]">
              <button
                type="button"
                onClick={() => setStageBackdrop('grid')}
                className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                  stageBackdrop === 'grid'
                    ? 'bg-[#1E2533] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                Cuadrícula
              </button>
              <button
                type="button"
                onClick={() => setStageBackdrop('dark')}
                className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                  stageBackdrop === 'dark'
                    ? 'bg-[#1E2533] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                Sólido
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              onSettingsChange((prev) => ({
                ...prev,
                countdownSeconds: prev.countdownSeconds === 3 ? 0 : 3,
              }))
            }
            className="px-2.5 py-1 rounded-md bg-[#18202E] hover:bg-[#232D40] text-xs text-[#CBD5E1] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Espera: {settings.countdownSeconds === 3 ? '3 s' : '0 s'}
          </button>
        </div>
      </div>

      {/* Área central del escenario */}
      <div className="flex-1 p-6 flex items-center justify-center overflow-hidden relative">
        <div
          ref={stageBoxRef}
          className={`relative w-full max-w-[1060px] max-h-full rounded-xl overflow-hidden border border-[#1E2533] shadow-2xl select-none ${
            !screenStream && stageBackdrop === 'grid'
              ? 'studio-checkerboard'
              : 'bg-[#0D1119]'
          }`}
          style={{
            aspectRatio: `${stageAspectRatio}`,
          }}
        >
          {/* Video oculto siempre montado cuando hay screenStream */}
          <video
            ref={screenVideoRef}
            muted
            playsInline
            autoPlay
            className={`w-full h-full object-contain pointer-events-none ${
              screenStream && !showCroppedPreview ? 'block' : 'hidden'
            }`}
          />

          {/* Canvas recortado cuando se previsualiza el área final */}
          {showCroppedPreview && (
            <canvas
              ref={croppedVideoCanvasRef}
              className="w-full h-full object-contain pointer-events-none block"
            />
          )}

          {/* Estado vacío cuando aún no se comparte pantalla */}
          {!screenStream && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-8 text-center pointer-events-none">
              <div className="max-w-lg space-y-4 pointer-events-auto bg-[#0B0E14]/80 backdrop-blur-sm border border-[#1E2533] rounded-xl p-6">
                <div className="mx-auto w-11 h-11 rounded-xl bg-[#121721] border border-[#1E2533] flex items-center justify-center">
                  <Monitor className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="font-display text-base font-semibold text-[#F1F5F9]">
                    Elige qué deseas grabar
                  </h1>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    Selecciona pantalla completa, una ventana específica o define un área personalizada para recortar la captura.
                  </p>
                </div>

                {screenPolicyBlocked ? (
                  <div className="p-3 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 space-y-2.5 text-xs text-[#FDE68A]">
                    <p className="leading-relaxed">
                      El visor embebido bloquea la API de captura de pantalla por política del navegador. Abre el estudio en una pestaña independiente para seleccionar pantalla, ventana o área.
                    </p>
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0E14] font-semibold transition-colors"
                    >
                      Abrir estudio en pestaña nueva
                    </a>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectScreenMode('screen')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                      Elegir pantalla
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectScreenMode('window')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18202E] hover:bg-[#232D40] border border-[#242F42] text-[#F1F5F9] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Elegir ventana
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectScreenMode('area')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18202E] hover:bg-[#232D40] border border-[#242F42] text-[#F1F5F9] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Crop className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
                      Área personalizada
                    </button>
                    {!cameraConfig.enabled && (
                      <button
                        type="button"
                        onClick={onToggleCamera}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#18202E] hover:bg-[#232D40] border border-[#242F42] text-[#F1F5F9] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Activar cámara
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Selector interactivo de Área Personalizada */}
          {captureMode === 'area' && isEditingCrop && (
            <div className="absolute inset-0 pointer-events-none">
              {/* Máscara oscura exterior */}
              <div
                className="absolute inset-0 bg-black/55"
                style={{
                  clipPath: `polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% ${
                    cropArea.y * 100
                  }%, ${cropArea.x * 100}% ${cropArea.y * 100}%, ${cropArea.x * 100}% ${
                    (cropArea.y + cropArea.height) * 100
                  }%, ${(cropArea.x + cropArea.width) * 100}% ${
                    (cropArea.y + cropArea.height) * 100
                  }%, ${(cropArea.x + cropArea.width) * 100}% ${cropArea.y * 100}%, 0% ${
                    cropArea.y * 100
                  }%)`,
                }}
              />

              {/* Rectángulo de recorte arrastrable */}
              <div
                className="absolute border-2 border-[#3B82F6] pointer-events-auto cursor-move touch-none"
                style={{
                  left: `${cropArea.x * 100}%`,
                  top: `${cropArea.y * 100}%`,
                  width: `${cropArea.width * 100}%`,
                  height: `${cropArea.height * 100}%`,
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDragState({
                    type: 'crop-move',
                    startX: e.clientX,
                    startY: e.clientY,
                    orig: cropArea,
                  });
                }}
              >
                {/* Etiqueta de dimensiones del área */}
                <div className="absolute -top-7 left-0 px-2 py-0.5 rounded bg-[#3B82F6] text-white font-mono-tabular text-[11px] font-medium whitespace-nowrap">
                  {Math.round(cropArea.width * screenResolution.width)} ×{' '}
                  {Math.round(cropArea.height * screenResolution.height)} px
                </div>

                {/* 8 manejadores de redimensionado del área */}
                {(
                  [
                    { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                    { id: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                    { id: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
                    { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                    { id: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                    { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                    { id: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' },
                  ] as const
                ).map((handle) => (
                  <div
                    key={handle.id}
                    className={`absolute w-3 h-3 rounded-sm bg-white border border-[#3B82F6] ${handle.cls}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragState({
                        type: 'crop-resize',
                        handle: handle.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        orig: cropArea,
                      });
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Overlay interactivo de Cámara (arrastrable, redimensionable, con máscara y opacidad) */}
          {cameraConfig.enabled && (
            <div
              className="absolute z-20 touch-none group"
              style={{
                left: `${camStageMetrics.leftPct}%`,
                top: `${camStageMetrics.topPct}%`,
                width: `${camStageMetrics.widthPct}%`,
                height: `${camStageMetrics.heightPct}%`,
              }}
              onMouseEnter={() => setIsCameraHovered(true)}
              onMouseLeave={() => setIsCameraHovered(false)}
              onPointerDown={(e) => {
                e.stopPropagation();
                setDragState({
                  type: 'cam-move',
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: cameraConfig.x,
                  origY: cameraConfig.y,
                });
              }}
            >
              {/* Video recortado con máscara y opacidad */}
              <div
                className="w-full h-full relative overflow-hidden bg-[#121721] cursor-grab active:cursor-grabbing shadow-2xl"
                style={{
                  opacity: cameraConfig.opacity,
                  clipPath: cameraClipPath,
                  borderRadius: roundedRectBorderRadius,
                }}
              >
                {cameraStream ? (
                  <video
                    ref={camVideoRef}
                    muted
                    playsInline
                    autoPlay
                    className="w-full h-full object-cover pointer-events-none"
                    style={{
                      transform: cameraConfig.mirror ? 'scaleX(-1)' : undefined,
                    }}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-center p-2 bg-[#161D2B] text-[#94A3B8]">
                    <span className="text-xs font-medium">Sin señal de cámara</span>
                  </div>
                )}
              </div>

              {/* Contorno vectorial fiel al borde de la máscara */}
              {cameraConfig.borderWidth > 0 && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  style={{ opacity: cameraConfig.opacity }}
                >
                  {cameraConfig.maskShape === 'circle' && (
                    <ellipse
                      cx="50"
                      cy="50"
                      rx="49"
                      ry="49"
                      fill="none"
                      stroke={cameraConfig.borderColor}
                      strokeWidth={cameraConfig.borderWidth * 0.9}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {cameraConfig.maskShape === 'rounded-rect' && (
                    <rect
                      x="0.5"
                      y="0.5"
                      width="99"
                      height="99"
                      rx={cameraConfig.cornerRadius}
                      ry={cameraConfig.cornerRadius}
                      fill="none"
                      stroke={cameraConfig.borderColor}
                      strokeWidth={cameraConfig.borderWidth * 0.9}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {cameraConfig.maskShape === 'polygon' && (
                    <polygon
                      points={polygonPointsToSvgPoints(activePolygonPoints, 100)}
                      fill="none"
                      stroke={cameraConfig.borderColor}
                      strokeWidth={cameraConfig.borderWidth * 0.9}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </svg>
              )}

              {/* Marco de selección y manejadores de redimensionado */}
              <div
                className={`absolute -inset-1 rounded border border-dashed transition-opacity pointer-events-none ${
                  isCameraHovered || dragState?.type?.startsWith('cam')
                    ? 'opacity-100 border-[#3B82F6]'
                    : 'opacity-0 border-transparent'
                }`}
              />

              {/* Controles rápidos flotantes sobre la cámara */}
              <div
                className={`absolute -top-8 left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-1 rounded-md bg-[#0B0E14]/90 border border-[#1E2533] transition-opacity ${
                  isCameraHovered ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <span className="px-1 text-[10px] text-[#94A3B8] inline-flex items-center gap-1 whitespace-nowrap">
                  <Move className="w-3 h-3" aria-hidden="true" />
                  Arrastrar
                </span>
                <button
                  type="button"
                  title="Espejo"
                  onClick={() =>
                    onCameraConfigChange((prev) => ({ ...prev, mirror: !prev.mirror }))
                  }
                  className="p-1 rounded hover:bg-[#1E2533] text-[#CBD5E1] cursor-pointer"
                >
                  <FlipHorizontal className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Restablecer tamaño"
                  onClick={() =>
                    onCameraConfigChange((prev) => ({ ...prev, width: 0.22, opacity: 1 }))
                  }
                  className="p-1 rounded hover:bg-[#1E2533] text-[#CBD5E1] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>

              {/* Esquinas redimensionables */}
              {(
                [
                  { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                  { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                  { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                  { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                ] as const
              ).map((corner) => (
                <button
                  key={corner.id}
                  type="button"
                  aria-label="Redimensionar cámara"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragState({
                      type: 'cam-resize',
                      corner: corner.id,
                      startX: e.clientX,
                      origX: cameraConfig.x,
                      origY: cameraConfig.y,
                      origW: cameraConfig.width,
                    });
                  }}
                  className={`absolute w-3.5 h-3.5 rounded-full bg-[#F1F5F9] border-2 border-[#3B82F6] transition-opacity ${corner.cls} ${
                    isCameraHovered || dragState?.type?.startsWith('cam')
                      ? 'opacity-100'
                      : 'opacity-0'
                  }`}
                />
              ))}
            </div>
          )}

          {/* Vista previa no destructiva de subtítulos en vivo o muestra */}
          {(() => {
            const isActiveDictation =
              (status === 'recording' && subtitleConfig.enabled) || isSpeechListening;
            const latestCue =
              recordedCues.length > 0 ? recordedCues[recordedCues.length - 1] : null;
            const showRecentFinal =
              status === 'recording' &&
              latestCue &&
              elapsedMs - latestCue.endMs < 2200;

            if (isActiveDictation && (liveInterimText.trim() || showRecentFinal)) {
              const displayCues: SubtitleCue[] = liveInterimText.trim()
                ? []
                : latestCue
                ? [latestCue]
                : [];
              return (
                <SubtitleCanvasOverlay
                  width={outputDimensions.width}
                  height={outputDimensions.height}
                  style={subtitleConfig.style}
                  cues={displayCues}
                  currentMs={elapsedMs}
                  liveText={liveInterimText}
                  liveStartMs={Math.max(0, elapsedMs - 250)}
                  className="absolute inset-0 z-25 w-full h-full object-contain"
                />
              );
            }

            if (
              status === 'idle' &&
              subtitleConfig.showPreviewSample &&
              subtitleConfig.sampleText.trim()
            ) {
              const sampleCue: SubtitleCue = {
                id: '__sample__',
                startMs: 0,
                endMs: 3200,
                text: subtitleConfig.sampleText,
              };
              return (
                <SubtitleCanvasOverlay
                  width={outputDimensions.width}
                  height={outputDimensions.height}
                  style={subtitleConfig.style}
                  cues={[sampleCue]}
                  currentMs={sampleNowMs}
                  className="absolute inset-0 z-25 w-full h-full object-contain"
                />
              );
            }
            return null;
          })()}

          {/* Overlay de cuenta atrás */}
          {status === 'countdown' && countdownValue > 0 && (
            <div className="absolute inset-0 z-30 bg-black/65 flex flex-col items-center justify-center">
              <span className="font-display text-7xl font-bold text-white font-mono-tabular">
                {countdownValue}
              </span>
              <span className="mt-2 text-sm text-[#CBD5E1]">Preparando grabación</span>
            </div>
          )}
        </div>
      </div>

      {/* Barra inferior de niveles de audio y atajos */}
      <div className="h-10 px-5 border-t border-[#1E2533] bg-[#0E131C] flex items-center justify-between gap-6 text-xs text-[#94A3B8] shrink-0">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap">Micrófono:</span>
            <div className="w-24 h-1.5 rounded-full bg-[#0B0E14] border border-[#1E2533] overflow-hidden">
              <div
                className="h-full bg-[#16A34A] transition-[width] duration-75"
                style={{ width: `${micEnabled ? Math.round(micLevel * 100) : 0}%` }}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap">Equipo:</span>
            <div className="w-24 h-1.5 rounded-full bg-[#0B0E14] border border-[#1E2533] overflow-hidden">
              <div
                className="h-full bg-[#3B82F6] transition-[width] duration-75"
                style={{ width: `${systemAudioEnabled ? Math.round(systemLevel * 100) : 0}%` }}
              />
            </div>
          </div>
          {subtitleConfig.enabled && (
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span>Subtítulos:</span>
              <span className={isSpeechListening ? 'text-[#4ADE80]' : 'text-[#CBD5E1]'}>
                {isSpeechListening ? 'Escuchando dictado' : 'Listos para grabar'}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#94A3B8] whitespace-nowrap">
          <Maximize2 className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
          <span>Arrastra la cámara por todo el lienzo o ajusta sus esquinas para redimensionar</span>
        </div>
      </div>
    </main>
  );
}
