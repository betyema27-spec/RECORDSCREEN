import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioConfig } from '../types/studio';

function computeRmsLevel(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buffer);
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i++) {
    const norm = (buffer[i] - 128) / 128;
    sumSq += norm * norm;
  }
  const rms = Math.sqrt(sumSq / buffer.length);
  return Math.min(1, rms * 2.8);
}

export function useAudioMixer(
  micStream: MediaStream | null,
  screenStream: MediaStream | null,
  audioConfig: AudioConfig,
) {
  const ctxRef = useRef<AudioContext | null>(null);
  const destRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);

  const sysSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const sysGainRef = useRef<GainNode | null>(null);
  const sysAnalyserRef = useRef<AnalyserNode | null>(null);
  const keepAliveGainRef = useRef<GainNode | null>(null);

  const [micLevel, setMicLevel] = useState(0);
  const [systemLevel, setSystemLevel] = useState(0);

  const ensureContext = useCallback(() => {
    if (!ctxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();

      // Nodo silencioso para mantener vivo el stream de destino durante grabaciones
      const osc = ctx.createOscillator();
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      osc.connect(silentGain);
      silentGain.connect(dest);
      osc.start();

      ctxRef.current = ctx;
      destRef.current = dest;
      keepAliveGainRef.current = silentGain;
    }
    if (ctxRef.current.state === 'suspended') {
      ctxRef.current.resume().catch(() => {});
    }
    return { ctx: ctxRef.current, dest: destRef.current! };
  }, []);

  // Conectar / desconectar micrófono
  useEffect(() => {
    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {}
      micSourceRef.current = null;
    }
    if (micGainRef.current) {
      try {
        micGainRef.current.disconnect();
      } catch {}
      micGainRef.current = null;
    }
    if (micAnalyserRef.current) {
      try {
        micAnalyserRef.current.disconnect();
      } catch {}
      micAnalyserRef.current = null;
    }

    if (!micStream || micStream.getAudioTracks().length === 0) {
      setMicLevel(0);
      return;
    }

    const { ctx, dest } = ensureContext();
    const source = ctx.createMediaStreamSource(micStream);
    const gain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;

    gain.gain.value = audioConfig.micEnabled ? audioConfig.micGain : 0;

    source.connect(gain);
    gain.connect(analyser);
    gain.connect(dest);

    micSourceRef.current = source;
    micGainRef.current = gain;
    micAnalyserRef.current = analyser;
  }, [micStream, ensureContext]);

  // Conectar / desconectar audio del sistema
  useEffect(() => {
    if (sysSourceRef.current) {
      try {
        sysSourceRef.current.disconnect();
      } catch {}
      sysSourceRef.current = null;
    }
    if (sysGainRef.current) {
      try {
        sysGainRef.current.disconnect();
      } catch {}
      sysGainRef.current = null;
    }
    if (sysAnalyserRef.current) {
      try {
        sysAnalyserRef.current.disconnect();
      } catch {}
      sysAnalyserRef.current = null;
    }

    if (!screenStream || screenStream.getAudioTracks().length === 0) {
      setSystemLevel(0);
      return;
    }

    const { ctx, dest } = ensureContext();
    const audioOnlyStream = new MediaStream(screenStream.getAudioTracks());
    const source = ctx.createMediaStreamSource(audioOnlyStream);
    const gain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;

    gain.gain.value = audioConfig.systemAudioEnabled ? audioConfig.systemGain : 0;

    source.connect(gain);
    gain.connect(analyser);
    gain.connect(dest);

    sysSourceRef.current = source;
    sysGainRef.current = gain;
    sysAnalyserRef.current = analyser;
  }, [screenStream, ensureContext]);

  // Actualizar ganancias en tiempo real
  useEffect(() => {
    if (micGainRef.current && ctxRef.current) {
      micGainRef.current.gain.setTargetAtTime(
        audioConfig.micEnabled ? audioConfig.micGain : 0,
        ctxRef.current.currentTime,
        0.02,
      );
    }
    if (sysGainRef.current && ctxRef.current) {
      sysGainRef.current.gain.setTargetAtTime(
        audioConfig.systemAudioEnabled ? audioConfig.systemGain : 0,
        ctxRef.current.currentTime,
        0.02,
      );
    }
  }, [audioConfig]);

  // Medidores VU en tiempo real
  useEffect(() => {
    let rafId = 0;
    const micBuf = new Uint8Array(new ArrayBuffer(256));
    const sysBuf = new Uint8Array(new ArrayBuffer(256));
    let lastUpdate = 0;

    const tick = (now: number) => {
      if (now - lastUpdate > 50) {
        lastUpdate = now;
        if (micAnalyserRef.current && audioConfig.micEnabled) {
          setMicLevel(computeRmsLevel(micAnalyserRef.current, micBuf));
        } else {
          setMicLevel(0);
        }

        if (sysAnalyserRef.current && audioConfig.systemAudioEnabled) {
          setSystemLevel(computeRmsLevel(sysAnalyserRef.current, sysBuf));
        } else {
          setSystemLevel(0);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [audioConfig.micEnabled, audioConfig.systemAudioEnabled]);

  const getMixedAudioStream = useCallback((): MediaStream | null => {
    const hasMic = Boolean(micStream && micStream.getAudioTracks().length > 0 && audioConfig.micEnabled);
    const hasSys = Boolean(
      screenStream && screenStream.getAudioTracks().length > 0 && audioConfig.systemAudioEnabled,
    );

    if (!hasMic && !hasSys) {
      return null;
    }

    const { dest } = ensureContext();
    return dest.stream;
  }, [micStream, screenStream, audioConfig.micEnabled, audioConfig.systemAudioEnabled, ensureContext]);

  useEffect(() => {
    return () => {
      if (ctxRef.current) {
        ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
      }
    };
  }, []);

  return {
    micLevel,
    systemLevel,
    getMixedAudioStream,
    ensureContext,
  };
}
