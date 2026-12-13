export type CaptureMode = 'screen' | 'window' | 'area';

export type MaskShape = 'circle' | 'rounded-rect' | 'polygon';

export type PolygonPreset =
  | 'hexagon'
  | 'octagon'
  | 'diamond'
  | 'triangle'
  | 'pentagon'
  | 'star'
  | 'custom';

export interface PolygonPoint {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export type CameraAspect = '1:1' | '4:3' | '16:9';

export interface CameraConfig {
  enabled: boolean;
  deviceId: string;
  mirror: boolean;
  maskShape: MaskShape;
  cornerRadius: number; // 0..50 (%)
  aspect: CameraAspect;
  polygonPreset: PolygonPreset;
  polygonSides: number; // 3..12
  polygonRotation: number; // 0..360 deg
  customPoints: PolygonPoint[];
  x: number; // normalized top-left 0..1 of stage width
  y: number; // normalized top-left 0..1 of stage height
  width: number; // normalized 0.10..0.65 of stage width
  opacity: number; // 0.1..1.0
  borderWidth: number; // 0..10 px
  borderColor: string;
}

export interface CropArea {
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0.1..1
  height: number; // 0.1..1
}

export interface AudioConfig {
  micEnabled: boolean;
  micDeviceId: string;
  micGain: number; // 0..1.5
  systemAudioEnabled: boolean;
  systemGain: number; // 0..1.5
}

export interface RecordingSettings {
  fps: 30 | 60;
  resolutionPreset: 'original' | '1080p' | '720p';
  countdownSeconds: 0 | 3;
}

export type RecordingStatus = 'idle' | 'countdown' | 'recording' | 'paused';

export type SubtitleLanguage =
  | 'es-ES'
  | 'es-MX'
  | 'es-AR'
  | 'es-CO'
  | 'en-US'
  | 'pt-BR'
  | 'fr-FR';

export type SubtitlePositionPreset = 'top' | 'middle' | 'bottom' | 'custom';
export type SubtitleAlign = 'left' | 'center' | 'right';
export type SubtitleFontFamily =
  | 'Plus Jakarta Sans'
  | 'Montserrat'
  | 'Bebas Neue'
  | 'Fredoka'
  | 'Playfair Display'
  | 'Bangers'
  | 'JetBrains Mono';

export type SubtitleHighlightMode = 'none' | 'box' | 'line-pill' | 'active-word';
export type Subtitle3DEffect = 'none' | 'extrude' | 'long-shadow' | 'anaglyph';
export type SubtitleAnimation =
  | 'none'
  | 'fade'
  | 'pop'
  | 'slide-up'
  | 'zoom'
  | 'typewriter'
  | 'karaoke';
export type SubtitleAnimationSpeed = 'fast' | 'normal' | 'smooth';

export interface SubtitleWordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface SubtitleCue {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  words?: SubtitleWordTiming[];
}

export interface SubtitleStyleConfig {
  // Posición y diseño
  positionPreset: SubtitlePositionPreset;
  align: SubtitleAlign;
  xPct: number; // 10..90 (%)
  yPct: number; // 8..92 (%)
  maxWidthPct: number; // 35..95 (%)
  maxLines: number; // 1..5 filas visibles máximo (por defecto 2)

  // Tipografía y tamaño
  fontFamily: SubtitleFontFamily;
  fontSize: number; // px base sobre altura 1080p (24..92)
  fontWeight: '500' | '700' | '800' | '900';
  italic: boolean;
  uppercase: boolean;
  letterSpacing: number; // -2..12 px
  lineHeight: number; // 1.05..1.6

  // Color y degradado
  color: string;
  useGradient: boolean;
  gradientStart: string;
  gradientEnd: string;
  gradientAngle: number; // 0..360 deg

  // Sombra
  shadowEnabled: boolean;
  shadowColor: string;
  shadowBlur: number; // 0..32
  shadowOffsetX: number; // -16..16
  shadowOffsetY: number; // -16..16

  // Contorno (Outline)
  outlineEnabled: boolean;
  outlineColor: string;
  outlineWidth: number; // 1..14

  // Resaltado y caja de fondo
  highlightMode: SubtitleHighlightMode;
  highlightColor: string;
  highlightOpacity: number; // 0.1..1
  highlightPadding: number; // 4..24
  highlightRadius: number; // 0..24
  activeWordColor: string;

  // Efecto 3D
  effect3d: Subtitle3DEffect;
  effect3dDepth: number; // 2..16
  effect3dColor: string;

  // Resplandor neón (Glow)
  glowEnabled: boolean;
  glowColor: string;
  glowBlur: number; // 4..36

  // Animación
  animation: SubtitleAnimation;
  animationSpeed: SubtitleAnimationSpeed;
}

export type SubtitleEngine = 'webspeech' | 'whisper';

export interface SubtitleDictationConfig {
  enabled: boolean;
  engine: SubtitleEngine;
  language: SubtitleLanguage;
  showPreviewSample: boolean;
  sampleText: string;
  style: SubtitleStyleConfig;
}

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyleConfig = {
  positionPreset: 'bottom',
  align: 'center',
  xPct: 50,
  yPct: 86,
  maxWidthPct: 82,
  maxLines: 2,

  fontFamily: 'Montserrat',
  fontSize: 46,
  fontWeight: '800',
  italic: false,
  uppercase: false,
  letterSpacing: 0,
  lineHeight: 1.25,

  color: '#FFFFFF',
  useGradient: false,
  gradientStart: '#38BDF8',
  gradientEnd: '#A855F7',
  gradientAngle: 90,

  shadowEnabled: true,
  shadowColor: '#000000',
  shadowBlur: 12,
  shadowOffsetX: 0,
  shadowOffsetY: 4,

  outlineEnabled: true,
  outlineColor: '#090D16',
  outlineWidth: 5,

  highlightMode: 'none',
  highlightColor: '#0B0E14',
  highlightOpacity: 0,
  highlightPadding: 12,
  highlightRadius: 10,
  activeWordColor: '#FACC15',

  effect3d: 'none',
  effect3dDepth: 6,
  effect3dColor: '#1E3A8A',

  glowEnabled: false,
  glowColor: '#3B82F6',
  glowBlur: 16,

  animation: 'pop',
  animationSpeed: 'normal',
};

export interface RecordingItem {
  id: string;
  name: string;
  createdAt: number;
  durationMs: number;
  blob: Blob;
  url: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  hasAudio: boolean;
  subtitles: SubtitleCue[];
  subtitleStyle: SubtitleStyleConfig;
  burnSubtitlesOnExport: boolean;
}

export type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'gif';
export type ExportQuality = 'high' | 'balanced' | 'compact';
export type ExportResolution = 'original' | '1080p' | '720p' | '480p';

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
}
