import { useEffect, useRef } from 'react';
import type { SubtitleCue, SubtitleStyleConfig } from '../types/studio';
import { drawSubtitleOnCanvas, findActiveSubtitleCue } from '../utils/subtitleRenderer';

interface SubtitleCanvasOverlayProps {
  width: number;
  height: number;
  style: SubtitleStyleConfig;
  cues?: SubtitleCue[];
  currentMs?: number;
  liveText?: string;
  liveStartMs?: number;
  /** Si se pasa un elemento video, sincroniza con video.currentTime * 1000 en rAF */
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  className?: string;
}

export function SubtitleCanvasOverlay({
  width,
  height,
  style,
  cues = [],
  currentMs = 0,
  liveText = '',
  liveStartMs = 0,
  videoRef,
  className = '',
}: SubtitleCanvasOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const propsRef = useRef({
    width,
    height,
    style,
    cues,
    currentMs,
    liveText,
    liveStartMs,
  });
  propsRef.current = { width, height, style, cues, currentMs, liveText, liveStartMs };

  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const cvs = canvasRef.current;
      if (cvs) {
        const {
          width: targetW,
          height: targetH,
          style: st,
          cues: list,
          currentMs: propMs,
          liveText: live,
          liveStartMs: liveStart,
        } = propsRef.current;

        const safeW = Math.max(320, Math.round(targetW));
        const safeH = Math.max(180, Math.round(targetH));

        if (cvs.width !== safeW || cvs.height !== safeH) {
          cvs.width = safeW;
          cvs.height = safeH;
        }

        const ctx = cvs.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, safeW, safeH);

          const vid = videoRef?.current;
          const timeMs = vid ? vid.currentTime * 1000 : propMs;

          let activeCue: SubtitleCue | null = null;
          if (live.trim()) {
            const start = liveStart > 0 ? liveStart : Math.max(0, timeMs - 200);
            activeCue = {
              id: '__live__',
              startMs: start,
              endMs: start + 10000,
              text: live,
            };
          } else if (list.length > 0) {
            activeCue = findActiveSubtitleCue(list, timeMs);
          }

          if (activeCue) {
            drawSubtitleOnCanvas(ctx, safeW, safeH, activeCue, timeMs, st);
          }
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [videoRef]);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none select-none ${className}`}
    />
  );
}
