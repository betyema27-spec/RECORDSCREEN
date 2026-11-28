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
  x: number; // normalized center or top-left 0..1 of stage width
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
}

export type ExportFormat = 'mp4' | 'webm' | 'mov' | 'mkv' | 'avi' | 'gif';
export type ExportQuality = 'high' | 'balanced' | 'compact';
export type ExportResolution = 'original' | '1080p' | '720p' | '480p';

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
}
