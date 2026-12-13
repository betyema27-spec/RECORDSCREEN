import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SUBTITLE_STYLE,
  type CameraConfig,
  type CaptureMode,
  type CropArea,
  type RecordingItem,
  type RecordingSettings,
  type RecordingStatus,
} from '../types/studio';
import { drawCameraMaskOnCanvas, getAspectMultiplier } from '../utils/masks';

interface UseScreenRecorderParams {
  cameraConfig: CameraConfig;
  captureMode: CaptureMode;
  cropArea: CropArea;
  settings: RecordingSettings;
  getMixedAudioStream: () => MediaStream | null;
  onDevicePermissionsUpdated: () => void;
  onRecordingComplete: (item: RecordingItem) => void;
  onError: (msg: string) => void;
}

function selectBestMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=h264,opus',
    'video/webm;codecs=vp9',
    'video/webm',
    'video/mp4',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export function useScreenRecorder({
  cameraConfig,
  captureMode,
  cropArea,
  settings,
  getMixedAudioStream,
  onDevicePermissionsUpdated,
  onRecordingComplete,
  onError,
}: UseScreenRecorderParams) {
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);

  const [screenResolution, setScreenResolution] = useState<{ width: number; height: number }>({
    width: 1920,
    height: 1080,
  });
  const [screenSourceLabel, setScreenSourceLabel] = useState<string>('');
  const [screenPolicyBlocked, setScreenPolicyBlocked] = useState<boolean>(false);
  const [hasSystemAudioTrack, setHasSystemAudioTrack] = useState(false);

  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [countdownValue, setCountdownValue] = useState<number>(0);
  const [elapsedMs, setElapsedMs] = useState<number>(0);

  // Video elements ocultos para leer frames en el canvas de composición
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const workerRef = useRef<Worker | null>(null);

  // Refs sincronizados para que el bucle del canvas lea los cambios en vivo durante la grabación
  const cameraConfigRef = useRef(cameraConfig);
  const captureModeRef = useRef(captureMode);
  const cropAreaRef = useRef(cropArea);
  const settingsRef = useRef(settings);

  cameraConfigRef.current = cameraConfig;
  captureModeRef.current = captureMode;
  cropAreaRef.current = cropArea;
  settingsRef.current = settings;

  // Cronómetro preciso con soporte de pausa
  const activeRunStartRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);

  const getActiveElapsedMs = useCallback(() => {
    if (status === 'recording' && activeRunStartRef.current > 0) {
      return accumulatedMsRef.current + (Date.now() - activeRunStartRef.current);
    }
    return accumulatedMsRef.current;
  }, [status]);

  useEffect(() => {
    if (status !== 'recording') return;
    const interval = window.setInterval(() => {
      setElapsedMs(accumulatedMsRef.current + (Date.now() - activeRunStartRef.current));
    }, 200);
    return () => window.clearInterval(interval);
  }, [status]);

  const stopScreenCapture = useCallback(() => {
    setScreenStream((prev) => {
      if (prev) {
        prev.getTracks().forEach((t) => t.stop());
      }
      return null;
    });
    setHasSystemAudioTrack(false);
    setScreenSourceLabel('');
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
  }, []);

  const startScreenCapture = useCallback(
    async (preferredMode?: CaptureMode): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        onError('Tu navegador no admite la captura de pantalla (getDisplayMedia).');
        return null;
      }

      const mode = preferredMode ?? captureModeRef.current;
      setScreenPolicyBlocked(false);

      const acquireWithFallbacks = async (): Promise<MediaStream> => {
        const videoConstraints: MediaTrackConstraints & { displaySurface?: string } = {
          frameRate: { ideal: settingsRef.current.fps },
        };
        if (mode === 'window') {
          videoConstraints.displaySurface = 'window';
        } else if (mode === 'screen') {
          videoConstraints.displaySurface = 'monitor';
        }

        const primaryOptions: DisplayMediaStreamOptions & { selfBrowserSurface?: string } = {
          video: videoConstraints,
          audio: true,
        };

        try {
          return await navigator.mediaDevices.getDisplayMedia(primaryOptions);
        } catch (firstErr) {
          const errName = firstErr instanceof DOMException ? firstErr.name : '';
          // Si el usuario canceló o la política lo bloquea, no reintentar con fallback
          if (errName === 'NotAllowedError' || errName === 'AbortError' || errName === 'SecurityError') {
            throw firstErr;
          }
          // Fallback sin restricciones avanzadas de displaySurface / frameRate
          try {
            return await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: true,
            });
          } catch (secondErr) {
            const secondName = secondErr instanceof DOMException ? secondErr.name : '';
            if (
              secondName === 'NotAllowedError' ||
              secondName === 'AbortError' ||
              secondName === 'SecurityError'
            ) {
              throw secondErr;
            }
            // Último fallback solo video
            return await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: false,
            });
          }
        }
      };

      try {
        const stream = await acquireWithFallbacks();

        // Detener captura anterior si existe
        setScreenStream((prev) => {
          if (prev) prev.getTracks().forEach((t) => t.stop());
          return stream;
        });

        const videoTrack = stream.getVideoTracks()[0];
        const trackSettings = videoTrack?.getSettings() as
          | (MediaTrackSettings & { displaySurface?: string })
          | undefined;
        if (trackSettings?.width && trackSettings?.height) {
          setScreenResolution({
            width: trackSettings.width,
            height: trackSettings.height,
          });
        }

        const surfaceMap: Record<string, string> = {
          monitor: 'Pantalla completa',
          window: 'Ventana',
          browser: 'Pestaña del navegador',
        };
        const surfaceName = trackSettings?.displaySurface
          ? surfaceMap[trackSettings.displaySurface] || 'Fuente compartida'
          : videoTrack?.label || 'Fuente compartida';
        setScreenSourceLabel(surfaceName);

        setHasSystemAudioTrack(stream.getAudioTracks().length > 0);

        if (!screenVideoRef.current) {
          const vid = document.createElement('video');
          vid.muted = true;
          vid.playsInline = true;
          vid.autoplay = true;
          screenVideoRef.current = vid;
        }
        screenVideoRef.current.srcObject = stream;
        screenVideoRef.current.onloadedmetadata = () => {
          const vw = screenVideoRef.current?.videoWidth;
          const vh = screenVideoRef.current?.videoHeight;
          if (vw && vh) {
            setScreenResolution({ width: vw, height: vh });
          }
          screenVideoRef.current?.play().catch(() => {});
        };

        videoTrack?.addEventListener('ended', () => {
          setScreenStream(null);
          setHasSystemAudioTrack(false);
          setScreenSourceLabel('');
        });

        return stream;
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (
          msg.includes('permissions policy') ||
          msg.includes('disallowed') ||
          name === 'SecurityError'
        ) {
          setScreenPolicyBlocked(true);
          onError(
            'El navegador bloqueó la captura de pantalla dentro de este marco embebido. Abre la aplicación en una pestaña independiente para seleccionar pantalla, ventana o área.',
          );
        } else if (name === 'AbortError' || name === 'NotAllowedError') {
          onError('Captura de pantalla cancelada o permiso denegado por el navegador.');
        } else {
          onError('No se pudo iniciar la captura de pantalla. Verifica los permisos del navegador.');
        }
        return null;
      }
    },
    [onError],
  );

  const stopCamera = useCallback(() => {
    setCameraStream((prev) => {
      if (prev) prev.getTracks().forEach((t) => t.stop());
      return null;
    });
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        onError('Tu navegador no admite acceso a cámara.');
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId
            ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });

        setCameraStream((prev) => {
          if (prev) prev.getTracks().forEach((t) => t.stop());
          return stream;
        });

        if (!cameraVideoRef.current) {
          const vid = document.createElement('video');
          vid.muted = true;
          vid.playsInline = true;
          vid.autoplay = true;
          cameraVideoRef.current = vid;
        }
        cameraVideoRef.current.srcObject = stream;
        cameraVideoRef.current.play().catch(() => {});

        onDevicePermissionsUpdated();
        return stream;
      } catch {
        onError('No se pudo acceder a la cámara seleccionada. Verifica los permisos.');
        return null;
      }
    },
    [onDevicePermissionsUpdated, onError],
  );

  const stopMicrophone = useCallback(() => {
    setMicStream((prev) => {
      if (prev) prev.getTracks().forEach((t) => t.stop());
      return null;
    });
  }, []);

  const startMicrophone = useCallback(
    async (deviceId?: string): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        onError('Tu navegador no admite acceso a micrófono.');
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: deviceId
            ? {
                deviceId: { exact: deviceId },
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              }
            : {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
          video: false,
        });

        setMicStream((prev) => {
          if (prev) prev.getTracks().forEach((t) => t.stop());
          return stream;
        });

        onDevicePermissionsUpdated();
        return stream;
      } catch {
        onError('No se pudo acceder al micrófono seleccionado. Verifica los permisos.');
        return null;
      }
    },
    [onDevicePermissionsUpdated, onError],
  );

  // Calcula dimensiones de salida exactas según modo (completo o área) y resolución objetivo
  const computeOutputDimensions = useCallback(() => {
    const srcW = screenVideoRef.current?.videoWidth || screenResolution.width || 1920;
    const srcH = screenVideoRef.current?.videoHeight || screenResolution.height || 1080;

    const isArea = captureModeRef.current === 'area' && Boolean(screenVideoRef.current?.srcObject);
    const crop = cropAreaRef.current;

    let rawW = isArea ? Math.max(64, Math.round(srcW * crop.width)) : srcW;
    let rawH = isArea ? Math.max(64, Math.round(srcH * crop.height)) : srcH;

    const preset = settingsRef.current.resolutionPreset;
    const maxHeight = preset === '1080p' ? 1080 : preset === '720p' ? 720 : Infinity;

    if (rawH > maxHeight) {
      const ratio = maxHeight / rawH;
      rawW = Math.round(rawW * ratio);
      rawH = Math.round(rawH * ratio);
    }

    // Asegurar dimensiones pares para compatibilidad con códecs H.264 / VP9
    const evenW = Math.max(2, rawW - (rawW % 2));
    const evenH = Math.max(2, rawH - (rawH % 2));
    return { width: evenW, height: evenH };
  }, [screenResolution]);

  const stopCompositorWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  const beginMediaRecorder = useCallback(() => {
    const { width: outW, height: outH } = computeOutputDimensions();

    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas');
    }
    const canvas = canvasRef.current;
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      onError('No se pudo inicializar el lienzo de composición de video.');
      setStatus('idle');
      return;
    }

    const renderFrame = () => {
      ctx.fillStyle = '#0B0E14';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const sVid = screenVideoRef.current;
      if (sVid && sVid.readyState >= 2 && sVid.videoWidth > 0) {
        if (captureModeRef.current === 'area') {
          const c = cropAreaRef.current;
          const sx = Math.max(0, Math.round(c.x * sVid.videoWidth));
          const sy = Math.max(0, Math.round(c.y * sVid.videoHeight));
          const sw = Math.max(16, Math.round(c.width * sVid.videoWidth));
          const sh = Math.max(16, Math.round(c.height * sVid.videoHeight));
          ctx.drawImage(sVid, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        } else {
          ctx.drawImage(sVid, 0, 0, canvas.width, canvas.height);
        }
      } else {
        // Fondo de estudio si se graba solo cámara sin pantalla compartida
        const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        grad.addColorStop(0, '#0F1522');
        grad.addColorStop(1, '#090C12');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      const cam = cameraConfigRef.current;
      const cVid = cameraVideoRef.current;
      if (cam.enabled && cVid && cVid.readyState >= 2) {
        const dw = cam.width * canvas.width;
        const aspect = cam.maskShape === 'circle' ? 1 : getAspectMultiplier(cam.aspect);
        const dh = dw / aspect;
        const dx = cam.x * canvas.width;
        const dy = cam.y * canvas.height;
        const scaleFactor = canvas.width / 1280;
        drawCameraMaskOnCanvas(ctx, cVid, dx, dy, dw, dh, cam, scaleFactor);
      }
    };

    // Primer frame inmediato
    renderFrame();

    // Web Worker timer para evitar throttling de requestAnimationFrame en pestañas en segundo plano
    stopCompositorWorker();
    const fps = settingsRef.current.fps;
    const workerCode = `
      let timer = null;
      self.onmessage = function(e) {
        if (e.data.cmd === 'start') {
          if (timer) clearInterval(timer);
          timer = setInterval(() => self.postMessage('tick'), e.data.interval);
        } else if (e.data.cmd === 'stop') {
          if (timer) clearInterval(timer);
        }
      };
    `;
    const workerBlob = new Blob([workerCode], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(workerBlob);
    const worker = new Worker(workerUrl);
    URL.revokeObjectURL(workerUrl);
    worker.onmessage = () => {
      renderFrame();
    };
    worker.postMessage({ cmd: 'start', interval: Math.round(1000 / fps) });
    workerRef.current = worker;

    const canvasStream = canvas.captureStream(fps);
    const mixedAudio = getMixedAudioStream();
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    if (mixedAudio) {
      mixedAudio.getAudioTracks().forEach((t) => tracks.push(t));
    }
    const combinedStream = new MediaStream(tracks);

    const mimeType = selectBestMimeType();
    const bitrate = outH >= 1080 ? 6_500_000 : 3_800_000;

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(
        combinedStream,
        mimeType ? { mimeType, videoBitsPerSecond: bitrate } : { videoBitsPerSecond: bitrate },
      );
    } catch {
      recorder = new MediaRecorder(combinedStream);
    }

    chunksRef.current = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onstop = () => {
      stopCompositorWorker();
      const finalDuration = accumulatedMsRef.current + (activeRunStartRef.current ? Date.now() - activeRunStartRef.current : 0);
      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const blob = new Blob(chunksRef.current, { type: finalMime });
      const url = URL.createObjectURL(blob);

      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
        now.getDate(),
      ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
        now.getMinutes(),
      ).padStart(2, '0')}`;

      onRecordingComplete({
        id: crypto.randomUUID(),
        name: `Grabación ${stamp}`,
        createdAt: Date.now(),
        durationMs: finalDuration || elapsedMs,
        blob,
        url,
        mimeType: finalMime,
        sizeBytes: blob.size,
        width: canvas.width,
        height: canvas.height,
        hasAudio: Boolean(mixedAudio && mixedAudio.getAudioTracks().length > 0),
        subtitles: [],
        subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE },
        burnSubtitlesOnExport: false,
      });

      accumulatedMsRef.current = 0;
      activeRunStartRef.current = 0;
      setElapsedMs(0);
      setStatus('idle');
    };

    recorderRef.current = recorder;
    accumulatedMsRef.current = 0;
    activeRunStartRef.current = Date.now();
    setElapsedMs(0);
    setStatus('recording');
    recorder.start(500);
  }, [computeOutputDimensions, elapsedMs, getMixedAudioStream, onError, onRecordingComplete, stopCompositorWorker]);

  const startRecording = useCallback(async () => {
    if (status !== 'idle') return;

    // Si no hay pantalla ni cámara activa, solicitar pantalla automáticamente
    let hasActiveScreen = Boolean(screenStream && screenStream.getVideoTracks().some((t) => t.readyState === 'live'));
    const hasActiveCam = Boolean(cameraStream && cameraStream.getVideoTracks().some((t) => t.readyState === 'live') && cameraConfigRef.current.enabled);

    if (!hasActiveScreen && !hasActiveCam) {
      const acquired = await startScreenCapture(captureModeRef.current);
      if (!acquired) return;
      hasActiveScreen = true;
    }

    const waitSeconds = settingsRef.current.countdownSeconds;
    if (waitSeconds > 0) {
      setStatus('countdown');
      setCountdownValue(waitSeconds);
      let remaining = waitSeconds;
      const timer = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          window.clearInterval(timer);
          setCountdownValue(0);
          beginMediaRecorder();
        } else {
          setCountdownValue(remaining);
        }
      }, 1000);
    } else {
      beginMediaRecorder();
    }
  }, [beginMediaRecorder, cameraStream, screenStream, startScreenCapture, status]);

  const pauseRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec || rec.state !== 'recording') return;
    rec.pause();
    accumulatedMsRef.current += Date.now() - activeRunStartRef.current;
    activeRunStartRef.current = 0;
    setElapsedMs(accumulatedMsRef.current);
    setStatus('paused');
  }, []);

  const resumeRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec || rec.state !== 'paused') return;
    rec.resume();
    activeRunStartRef.current = Date.now();
    setStatus('recording');
  }, []);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) {
      stopCompositorWorker();
      setStatus('idle');
      return;
    }
    if (rec.state === 'recording') {
      accumulatedMsRef.current += Date.now() - activeRunStartRef.current;
      activeRunStartRef.current = 0;
    }
    if (rec.state !== 'inactive') {
      rec.stop();
    }
  }, [stopCompositorWorker]);

  useEffect(() => {
    return () => {
      stopCompositorWorker();
      stopScreenCapture();
      stopCamera();
      stopMicrophone();
    };
  }, [stopCamera, stopCompositorWorker, stopMicrophone, stopScreenCapture]);

  return {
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
  };
}
