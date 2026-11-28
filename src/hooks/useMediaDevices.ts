import { useCallback, useEffect, useState } from 'react';
import type { MediaDeviceOption } from '../types/studio';

export function useMediaDevices() {
  const [cameras, setCameras] = useState<MediaDeviceOption[]>([]);
  const [microphones, setMicrophones] = useState<MediaDeviceOption[]>([]);
  const [isScanning, setIsScanning] = useState(false);

  const enumerate = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs: MediaDeviceOption[] = [];
      const audioInputs: MediaDeviceOption[] = [];

      let camIndex = 1;
      let micIndex = 1;

      for (const dev of devices) {
        if (dev.kind === 'videoinput') {
          videoInputs.push({
            deviceId: dev.deviceId,
            label: dev.label || `Cámara ${camIndex++}`,
          });
        } else if (dev.kind === 'audioinput') {
          audioInputs.push({
            deviceId: dev.deviceId,
            label: dev.label || `Micrófono ${micIndex++}`,
          });
        }
      }

      setCameras(videoInputs);
      setMicrophones(audioInputs);
    } catch {
      // Ignorar errores silenciosos de enumeración si el navegador bloquea antes del permiso
    }
  }, []);

  const refreshWithPermissions = useCallback(async () => {
    setIsScanning(true);
    try {
      await enumerate();
    } finally {
      setIsScanning(false);
    }
  }, [enumerate]);

  useEffect(() => {
    enumerate();
    const nav = navigator.mediaDevices;
    if (!nav?.addEventListener) return;
    const onChange = () => {
      enumerate();
    };
    nav.addEventListener('devicechange', onChange);
    return () => {
      nav.removeEventListener('devicechange', onChange);
    };
  }, [enumerate]);

  return {
    cameras,
    microphones,
    isScanning,
    enumerate,
    refreshWithPermissions,
  };
}
