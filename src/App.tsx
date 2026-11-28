import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { ControlSidebar } from './components/ControlSidebar';
import { ExportModal } from './components/ExportModal';
import { RecordingsView } from './components/RecordingsView';
import { StudioStage } from './components/StudioStage';
import { TopBar } from './components/TopBar';
import { useAudioMixer } from './hooks/useAudioMixer';
import { useMediaDevices } from './hooks/useMediaDevices';
import { useScreenRecorder } from './hooks/useScreenRecorder';
import type {
  AudioConfig,
  CameraConfig,
  CaptureMode,
  CropArea,
  RecordingItem,
  RecordingSettings,
} from './types/studio';
import { generateRegularPolygonPoints } from './utils/masks';

export default function App() {
  const [activeTab, setActiveTab] = useState<'studio' | 'recordings'>('studio');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('screen');
  const [cropArea, setCropArea] = useState<CropArea>({
    x: 0.12,
    y: 0.12,
    width: 0.76,
    height: 0.76,
  });

  const [cameraConfig, setCameraConfig] = useState<CameraConfig>({
    enabled: false,
    deviceId: '',
    mirror: true,
    maskShape: 'circle',
    cornerRadius: 16,
    aspect: '1:1',
    polygonPreset: 'hexagon',
    polygonSides: 5,
    polygonRotation: 0,
    customPoints: generateRegularPolygonPoints(6, 0),
    x: 0.75,
    y: 0.65,
    width: 0.21,
    opacity: 1,
    borderWidth: 2,
    borderColor: '#F1F5F9',
  });

  const [audioConfig, setAudioConfig] = useState<AudioConfig>({
    micEnabled: false,
    micDeviceId: '',
    micGain: 1,
    systemAudioEnabled: true,
    systemGain: 1,
  });

  const [settings, setSettings] = useState<RecordingSettings>({
    fps: 30,
    resolutionPreset: 'original',
    countdownSeconds: 3,
  });

  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);
  const [exportingItem, setExportingItem] = useState<RecordingItem | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const showError = useCallback((msg: string) => {
    setErrorBanner(msg);
  }, []);

  useEffect(() => {
    if (!errorBanner) return;
    const t = window.setTimeout(() => setErrorBanner(null), 6500);
    return () => window.clearTimeout(t);
  }, [errorBanner]);

  const { cameras, microphones, isScanning, enumerate, refreshWithPermissions } =
    useMediaDevices();

  // Seleccionar primer dispositivo disponible si aún no hay uno fijado
  useEffect(() => {
    if (cameras.length > 0 && !cameraConfig.deviceId) {
      setCameraConfig((prev) => ({ ...prev, deviceId: cameras[0].deviceId }));
    }
  }, [cameras, cameraConfig.deviceId]);

  useEffect(() => {
    if (microphones.length > 0 && !audioConfig.micDeviceId) {
      setAudioConfig((prev) => ({ ...prev, micDeviceId: microphones[0].deviceId }));
    }
  }, [microphones, audioConfig.micDeviceId]);

  const handleRecordingComplete = useCallback((item: RecordingItem) => {
    setRecordings((prev) => [item, ...prev]);
    setSelectedRecordingId(item.id);
    setExportingItem(item);
  }, []);

  // Instanciamos primero el mixer con refs o lo conectamos después de useScreenRecorder:
  // Para evitar ciclos, usamos un bridge con estado controlado en App.
  const [liveMicStream, setLiveMicStream] = useState<MediaStream | null>(null);
  const [liveScreenStream, setLiveScreenStream] = useState<MediaStream | null>(null);

  const { micLevel, systemLevel, getMixedAudioStream, ensureContext } = useAudioMixer(
    liveMicStream,
    liveScreenStream,
    audioConfig,
  );

  const {
    screenStream,
    cameraStream,
    micStream,
    screenResolution,
    screenSourceLabel,
    screenPolicyBlocked,
    hasSystemAudioTrack,
    status,
    countdownValue,
    elapsedMs,
    startScreenCapture,
    stopScreenCapture,
    startCamera,
    stopCamera,
    startMicrophone,
    stopMicrophone,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    computeOutputDimensions,
  } = useScreenRecorder({
    cameraConfig,
    captureMode,
    cropArea,
    settings,
    getMixedAudioStream,
    onDevicePermissionsUpdated: enumerate,
    onRecordingComplete: handleRecordingComplete,
    onError: showError,
  });

  useEffect(() => {
    setLiveMicStream(micStream);
  }, [micStream]);

  useEffect(() => {
    setLiveScreenStream(screenStream);
  }, [screenStream]);

  const handleToggleCamera = async (enabled: boolean) => {
    if (enabled) {
      const stream = await startCamera(cameraConfig.deviceId || undefined);
      if (stream) {
        setCameraConfig((prev) => ({ ...prev, enabled: true }));
      }
    } else {
      stopCamera();
      setCameraConfig((prev) => ({ ...prev, enabled: false }));
    }
  };

  const handleChangeCameraDevice = async (deviceId: string) => {
    setCameraConfig((prev) => ({ ...prev, deviceId }));
    if (cameraConfig.enabled) {
      await startCamera(deviceId || undefined);
    }
  };

  const handleToggleMic = async (enabled: boolean) => {
    ensureContext();
    if (enabled) {
      const stream = await startMicrophone(audioConfig.micDeviceId || undefined);
      if (stream) {
        setAudioConfig((prev) => ({ ...prev, micEnabled: true }));
      }
    } else {
      stopMicrophone();
      setAudioConfig((prev) => ({ ...prev, micEnabled: false }));
    }
  };

  const handleChangeMicDevice = async (deviceId: string) => {
    setAudioConfig((prev) => ({ ...prev, micDeviceId: deviceId }));
    if (audioConfig.micEnabled) {
      ensureContext();
      await startMicrophone(deviceId || undefined);
    }
  };

  const handleSelectScreenSource = async (mode: CaptureMode) => {
    ensureContext();
    await startScreenCapture(mode);
  };

  const handleDeleteRecording = (id: string) => {
    setRecordings((prev) => {
      const target = prev.find((r) => r.id === id);
      if (target) {
        URL.revokeObjectURL(target.url);
      }
      return prev.filter((r) => r.id !== id);
    });
    if (selectedRecordingId === id) {
      setSelectedRecordingId(null);
    }
    if (exportingItem?.id === id) {
      setExportingItem(null);
    }
  };

  const outputDimensions = computeOutputDimensions();

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0E14] text-[#F1F5F9] overflow-hidden">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        recordingsCount={recordings.length}
        status={status}
        elapsedMs={elapsedMs}
        countdownValue={countdownValue}
        onStartRecording={() => {
          ensureContext();
          startRecording();
        }}
        onPauseRecording={pauseRecording}
        onResumeRecording={resumeRecording}
        onStopRecording={stopRecording}
      />

      {errorBanner && (
        <div
          role="alert"
          className="px-5 py-2.5 bg-[#DC2626]/15 border-b border-[#DC2626]/40 flex items-center justify-between gap-4 text-xs text-[#FCA5A5] shrink-0"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Cerrar aviso"
            className="p-1 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeTab === 'studio' ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <ControlSidebar
            captureMode={captureMode}
            onCaptureModeChange={setCaptureMode}
            hasScreenStream={Boolean(screenStream)}
            hasSystemAudioTrack={hasSystemAudioTrack}
            screenResolution={screenResolution}
            screenSourceLabel={screenSourceLabel}
            screenPolicyBlocked={screenPolicyBlocked}
            onSelectScreenSource={handleSelectScreenSource}
            onStopScreenSource={stopScreenCapture}
            cropArea={cropArea}
            onCropAreaChange={setCropArea}
            cameraConfig={cameraConfig}
            onCameraConfigChange={setCameraConfig}
            onToggleCamera={handleToggleCamera}
            onChangeCameraDevice={handleChangeCameraDevice}
            audioConfig={audioConfig}
            onAudioConfigChange={setAudioConfig}
            onToggleMic={handleToggleMic}
            onChangeMicDevice={handleChangeMicDevice}
            micLevel={micLevel}
            systemLevel={systemLevel}
            cameras={cameras}
            microphones={microphones}
            isScanningDevices={isScanning}
            onRefreshDevices={refreshWithPermissions}
            settings={settings}
            onSettingsChange={setSettings}
          />

          <StudioStage
            screenStream={screenStream}
            cameraStream={cameraStream}
            screenResolution={screenResolution}
            captureMode={captureMode}
            cropArea={cropArea}
            onCropAreaChange={setCropArea}
            cameraConfig={cameraConfig}
            onCameraConfigChange={setCameraConfig}
            settings={settings}
            onSettingsChange={setSettings}
            outputDimensions={outputDimensions}
            status={status}
            countdownValue={countdownValue}
            micLevel={micLevel}
            systemLevel={systemLevel}
            micEnabled={audioConfig.micEnabled}
            systemAudioEnabled={audioConfig.systemAudioEnabled}
            screenPolicyBlocked={screenPolicyBlocked}
            onSelectScreenMode={(mode) => {
              setCaptureMode(mode);
              handleSelectScreenSource(mode);
            }}
            onToggleCamera={() => handleToggleCamera(!cameraConfig.enabled)}
          />
        </div>
      ) : (
        <RecordingsView
          recordings={recordings}
          selectedId={selectedRecordingId}
          onSelect={setSelectedRecordingId}
          onExport={(item) => setExportingItem(item)}
          onDelete={handleDeleteRecording}
          onBackToStudio={() => setActiveTab('studio')}
        />
      )}

      {exportingItem && (
        <ExportModal
          recording={exportingItem}
          onClose={() => setExportingItem(null)}
        />
      )}
    </div>
  );
}
