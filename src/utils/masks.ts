import type { CameraAspect, CameraConfig, PolygonPoint, PolygonPreset } from '../types/studio';

export function getAspectMultiplier(aspect: CameraAspect): number {
  switch (aspect) {
    case '1:1':
      return 1;
    case '4:3':
      return 4 / 3;
    case '16:9':
      return 16 / 9;
  }
}

export function generateRegularPolygonPoints(sides: number, rotationDeg: number): PolygonPoint[] {
  const count = Math.max(3, Math.min(12, Math.round(sides)));
  const offsetRad = ((rotationDeg - 90) * Math.PI) / 180;
  const points: PolygonPoint[] = [];

  for (let i = 0; i < count; i++) {
    const angle = offsetRad + (i * 2 * Math.PI) / count;
    points.push({
      x: Number((0.5 + 0.49 * Math.cos(angle)).toFixed(4)),
      y: Number((0.5 + 0.49 * Math.sin(angle)).toFixed(4)),
    });
  }
  return points;
}

export function generateStarPoints(
  spikes = 5,
  rotationDeg = 0,
  innerRatio = 0.44,
): PolygonPoint[] {
  const count = Math.max(4, Math.min(12, Math.round(spikes)));
  const offsetRad = ((rotationDeg - 90) * Math.PI) / 180;
  const points: PolygonPoint[] = [];

  for (let i = 0; i < count * 2; i++) {
    const r = i % 2 === 0 ? 0.49 : 0.49 * innerRatio;
    const angle = offsetRad + (i * Math.PI) / count;
    points.push({
      x: Number((0.5 + r * Math.cos(angle)).toFixed(4)),
      y: Number((0.5 + r * Math.sin(angle)).toFixed(4)),
    });
  }
  return points;
}

export function getPresetDefaultPoints(
  preset: PolygonPreset,
  sides: number,
  rotationDeg: number,
): PolygonPoint[] {
  switch (preset) {
    case 'triangle':
      return generateRegularPolygonPoints(3, rotationDeg);
    case 'diamond':
      return generateRegularPolygonPoints(4, rotationDeg);
    case 'pentagon':
      return generateRegularPolygonPoints(5, rotationDeg);
    case 'hexagon':
      return generateRegularPolygonPoints(6, rotationDeg);
    case 'octagon':
      return generateRegularPolygonPoints(8, rotationDeg);
    case 'star':
      return generateStarPoints(Math.max(4, Math.min(10, sides)), rotationDeg);
    case 'custom':
    default:
      return generateRegularPolygonPoints(sides, rotationDeg);
  }
}

export function getActivePolygonPoints(camera: CameraConfig): PolygonPoint[] {
  if (camera.polygonPreset === 'custom' && camera.customPoints.length >= 3) {
    return camera.customPoints;
  }
  return getPresetDefaultPoints(camera.polygonPreset, camera.polygonSides, camera.polygonRotation);
}

export function polygonPointsToCssClipPath(points: PolygonPoint[]): string {
  if (points.length < 3) return 'none';
  const coords = points
    .map((pt) => `${(pt.x * 100).toFixed(2)}% ${(pt.y * 100).toFixed(2)}%`)
    .join(', ');
  return `polygon(${coords})`;
}

export function polygonPointsToSvgPoints(points: PolygonPoint[], size = 100): string {
  return points.map((pt) => `${(pt.x * size).toFixed(2)},${(pt.y * size).toFixed(2)}`).join(' ');
}

function drawVideoCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  mirror: boolean,
) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;

  const targetRatio = dw / dh;
  const videoRatio = vw / vh;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (videoRatio > targetRatio) {
    sw = vh * targetRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / targetRatio;
    sy = (vh - sh) / 2;
  }

  ctx.save();
  if (mirror) {
    ctx.translate(dx + dw / 2, dy + dh / 2);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  } else {
    ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
}

export function drawCameraMaskOnCanvas(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  camera: CameraConfig,
  scaleFactor = 1,
) {
  if (!video || video.readyState < 2 || dw <= 0 || dh <= 0) return;

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, camera.opacity));

  const tracePath = () => {
    ctx.beginPath();
    if (camera.maskShape === 'circle') {
      const cx = dx + dw / 2;
      const cy = dy + dh / 2;
      ctx.ellipse(cx, cy, dw / 2, dh / 2, 0, 0, Math.PI * 2);
      ctx.closePath();
    } else if (camera.maskShape === 'rounded-rect') {
      const minDim = Math.min(dw, dh);
      const radius = (camera.cornerRadius / 100) * minDim;
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(dx, dy, dw, dh, radius);
      } else {
        const r = Math.min(radius, dw / 2, dh / 2);
        ctx.moveTo(dx + r, dy);
        ctx.lineTo(dx + dw - r, dy);
        ctx.quadraticCurveTo(dx + dw, dy, dx + dw, dy + r);
        ctx.lineTo(dx + dw, dy + dh - r);
        ctx.quadraticCurveTo(dx + dw, dy + dh, dx + dw - r, dy + dh);
        ctx.lineTo(dx + r, dy + dh);
        ctx.quadraticCurveTo(dx, dy + dh, dx, dy + dh - r);
        ctx.lineTo(dx, dy + r);
        ctx.quadraticCurveTo(dx, dy, dx + r, dy);
        ctx.closePath();
      }
    } else {
      const pts = getActivePolygonPoints(camera);
      if (pts.length >= 3) {
        pts.forEach((pt, idx) => {
          const px = dx + pt.x * dw;
          const py = dy + pt.y * dh;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
      } else {
        ctx.rect(dx, dy, dw, dh);
      }
    }
  };

  // Drop shadow behind camera
  ctx.save();
  tracePath();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 18 * scaleFactor;
  ctx.shadowOffsetY = 6 * scaleFactor;
  ctx.fillStyle = 'rgba(0,0,0,0.01)';
  ctx.fill();
  ctx.restore();

  // Clipped video
  ctx.save();
  tracePath();
  ctx.clip();
  drawVideoCover(ctx, video, dx, dy, dw, dh, camera.mirror);
  ctx.restore();

  // Optional crisp border
  if (camera.borderWidth > 0) {
    tracePath();
    ctx.lineWidth = camera.borderWidth * scaleFactor * 1.5;
    ctx.strokeStyle = camera.borderColor;
    ctx.stroke();
  }

  ctx.restore();
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}
