import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { ControlSidebar } from './components/ControlSidebar';
import { ExportModal } from './components/ExportModal';
import { RecordingsView } from './components/RecordingsView';
import { StudioStage } from './components/StudioStage';
import { TopBar } from './components/TopBar';
import { useAudioMixer } from './hooks/useAudioMixer';
import { useMediaDevices } from './hooks/useMediaDevices';
import { useScreenRecorder } from './hooks/useScreenRecorder';
import { useSpeechSubtitles } from './hooks/useSpeechSubtitles';
import {
  DEFAULT_SUBTITLE_STYLE,
  type AudioConfig,
  type CameraConfig,
  type CaptureMode,
  type CropArea,
  type RecordingItem,
  type RecordingSettings,
  type SubtitleCue,
  type SubtitleDictationConfig,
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

  const [subtitleConfig, setSubtitleConfig] = useState<SubtitleDictationConfig>(() => {
    const hasWebSpeech =
      typeof window !== 'undefined' &&
      Boolean(
        (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
          .SpeechRecognition ??
          (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition,
      );
    return {
      enabled: true,
      engine: hasWebSpeech ? 'webspeech' : 'whisper',
      language: 'es-ES',
      showPreviewSample: false,
      sampleText:
        'Ejemplo de subtítulos en vivo configurables directamente en tu navegador',
      style: { ...DEFAULT_SUBTITLE_STYLE },
    };
  });

  const [isTestingDictation, setIsTestingDictation] = useState(false);
  const [sampleReplayToken, setSampleReplayToken] = useState(0);

  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);
  const [exportingRecordingId, setExportingRecordingId] = useState<string | null>(null);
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

  const [liveMicStream, setLiveMicStream] = useState<MediaStream | null>(null);
  const [liveScreenStream, setLiveScreenStream] = useState<MediaStream | null>(null);

  const { micLevel, systemLevel, getMixedAudioStream, ensureContext } = useAudioMixer(
    liveMicStream,
    liveScreenStream,
    audioConfig,
  );

  // Refs para coordinar finalización exacta de subtítulos al detener grabación
  const pendingFinalCuesRef = useRef<SubtitleCue[] | null>(null);
  const finalizeCuesRef = useRef<() => SubtitleCue[]>(() => []);
  const subtitleConfigRef = useRef(subtitleConfig);
  subtitleConfigRef.current = subtitleConfig;

  const handleRecordingComplete = useCallback((item: RecordingItem) => {
    const capturedCues = pendingFinalCuesRef.current ?? finalizeCuesRef.current();
    pendingFinalCuesRef.current = null;

    const currentSubtitleConfig = subtitleConfigRef.current;
    const enriched: RecordingItem = {
      ...item,
      subtitles: capturedCues,
      subtitleStyle: { ...currentSubtitleConfig.style },
      burnSubtitlesOnExport: capturedCues.length > 0,
    };

    setRecordings((prev) => [enriched, ...prev]);
    setSelectedRecordingId(enriched.id);

    // Si hay dictado activo o subtítulos generados, abrir la vista de Grabaciones para editar antes de exportar
    if (capturedCues.length > 0 || currentSubtitleConfig.enabled) {
      setActiveTab('recordings');
    } else {
      setExportingRecordingId(enriched.id);
    }
  }, []);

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
    getActiveElapsedMs,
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

  const {
    isSupported: speechSupported,
    webSpeechSupported,
    isListening: isSpeechListening,
    speechError,
    cues: recordedCues,
    interimText: liveInterimText,
    whisperState,
    whisperProgress,
    whisperLabel,
    preloadWhisper,
    resetCues,
    finalizeAndGetCues,
  } = useSpeechSubtitles({
    enabled: subtitleConfig.enabled,
    engine: subtitleConfig.engine,
    language: subtitleConfig.language,
    maxLines: subtitleConfig.style.maxLines,
    status,
    micStream,
    micDeviceId: audioConfig.micDeviceId,
    getRecordingElapsedMs: getActiveElapsedMs,
    isTesting: isTestingDictation,
    onError: showError,
  });

  finalizeCuesRef.current = finalizeAndGetCues;

  useEffect(() => {
    setLiveMicStream(micStream);
  }, [micStream]);

  useEffect(() => {
    setLiveScreenStream(screenStream);
  }, [screenStream]);

  const handleStartRecording = () => {
    ensureContext();
    setIsTestingDictation(false);
    pendingFinalCuesRef.current = null;
    resetCues();
    startRecording();
  };

  const handleStopRecording = () => {
    pendingFinalCuesRef.current = finalizeAndGetCues();
    stopRecording();
  };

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

  const handleUpdateRecording = useCallback(
    (id: string, updater: (item: RecordingItem) => RecordingItem) => {
      setRecordings((prev) => prev.map((rec) => (rec.id === id ? updater(rec) : rec)));
    },
    [],
  );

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
    if (exportingRecordingId === id) {
      setExportingRecordingId(null);
    }
  };

  const outputDimensions = computeOutputDimensions();
  const exportingItem =
    recordings.find((r) => r.id === exportingRecordingId) ?? null;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0B0E14] text-[#F1F5F9] overflow-hidden">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        recordingsCount={recordings.length}
        status={status}
        elapsedMs={elapsedMs}
        countdownValue={countdownValue}
        onStartRecording={handleStartRecording}
        onPauseRecording={pauseRecording}
        onResumeRecording={resumeRecording}
        onStopRecording={handleStopRecording}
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
            subtitleConfig={subtitleConfig}
            onSubtitleConfigChange={setSubtitleConfig}
            speechSupported={speechSupported}
            webSpeechSupported={webSpeechSupported}
            isSpeechListening={isSpeechListening}
            isTestingDictation={isTestingDictation}
            onToggleTestingDictation={() => setIsTestingDictation((v) => !v)}
            speechError={speechError}
            whisperState={whisperState}
            whisperProgress={whisperProgress}
            whisperLabel={whisperLabel}
            onPreloadWhisper={preloadWhisper}
            onReplaySubtitleSample={() => setSampleReplayToken((n) => n + 1)}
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
            subtitleConfig={subtitleConfig}
            liveInterimText={liveInterimText}
            recordedCues={recordedCues}
            elapsedMs={elapsedMs}
            isSpeechListening={isSpeechListening}
            sampleReplayToken={sampleReplayToken}
          />
        </div>
      ) : (
        <RecordingsView
          recordings={recordings}
          selectedId={selectedRecordingId}
          defaultLanguage={subtitleConfig.language}
          onSelect={setSelectedRecordingId}
          onUpdateRecording={handleUpdateRecording}
          onExport={(item) => setExportingRecordingId(item.id)}
          onDelete={handleDeleteRecording}
          onBackToStudio={() => setActiveTab('studio')}
        />
      )}

      {exportingItem && (
        <ExportModal
          recording={exportingItem}
          onClose={() => setExportingRecordingId(null)}
          onOpenSubtitleEditor={() => {
            setSelectedRecordingId(exportingItem.id);
            setExportingRecordingId(null);
            setActiveTab('recordings');
          }}
        />
      )}
    </div>
  );
}
