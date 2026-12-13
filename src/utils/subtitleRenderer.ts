import type { SubtitleCue, SubtitleStyleConfig, SubtitleWordTiming } from '../types/studio';
import { buildWordTimings } from './subtitleHelpers';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp01(t) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (full.length !== 6) return `rgba(0, 0, 0, ${alpha})`;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(0, 0, 0, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${clamp01(alpha)})`;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}

interface PositionedWord {
  text: string;
  wordIndex: number;
  x: number;
  y: number;
  width: number;
  isActive: boolean;
  isSpoken: boolean;
}

interface PositionedLine {
  words: PositionedWord[];
  x: number;
  y: number;
  width: number;
  height: number;
}

export function findActiveSubtitleCue(
  cues: SubtitleCue[],
  currentMs: number,
): SubtitleCue | null {
  for (let i = cues.length - 1; i >= 0; i--) {
    const cue = cues[i];
    if (currentMs >= cue.startMs && currentMs <= cue.endMs) {
      return cue;
    }
  }
  return null;
}

export function drawSubtitleOnCanvas(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  cue: SubtitleCue,
  currentMs: number,
  style: SubtitleStyleConfig,
) {
  const rawText = cue.text.trim();
  if (!rawText || canvasWidth <= 0 || canvasHeight <= 0) return;

  const scale = canvasHeight / 1080;
  const fontSizePx = Math.max(12, style.fontSize * scale);
  const letterSpacingPx = style.letterSpacing * scale;
  const lineHeightPx = fontSizePx * style.lineHeight;
  const maxBoxWidth = Math.max(
    fontSizePx * 4,
    canvasWidth * (Math.max(30, Math.min(96, style.maxWidthPct)) / 100),
  );

  // Calcular texto visible según animación typewriter
  const cueDuration = Math.max(400, cue.endMs - cue.startMs);
  const elapsedInCue = Math.max(0, currentMs - cue.startMs);
  const speedMs =
    style.animationSpeed === 'fast' ? 160 : style.animationSpeed === 'smooth' ? 420 : 260;
  const animProgress = clamp01(elapsedInCue / speedMs);

  const formattedFull = style.uppercase ? rawText.toUpperCase() : rawText;
  let visibleFullText = formattedFull;

  if (style.animation === 'typewriter') {
    const revealDuration = Math.min(cueDuration * 0.78, Math.max(480, formattedFull.length * 36));
    const charRatio = clamp01(elapsedInCue / revealDuration);
    const charCount = Math.max(1, Math.ceil(formattedFull.length * charRatio));
    visibleFullText = formattedFull.slice(0, charCount);
  }

  // Preparar palabras y tiempos
  const sourceWords: SubtitleWordTiming[] =
    cue.words && cue.words.length > 0
      ? cue.words.map((w) => ({
          ...w,
          word: style.uppercase ? w.word.toUpperCase() : w.word,
        }))
      : buildWordTimings(formattedFull, cue.startMs, cue.endMs);

  const visibleWordStrings = visibleFullText.split(/\s+/).filter(Boolean);
  if (visibleWordStrings.length === 0) return;

  let activeWordIdx = -1;
  for (let i = 0; i < sourceWords.length; i++) {
    const wt = sourceWords[i];
    if (currentMs >= wt.startMs && currentMs <= wt.endMs) {
      activeWordIdx = i;
      break;
    }
    if (currentMs > wt.endMs) {
      activeWordIdx = i;
    }
  }
  if (activeWordIdx === -1 && sourceWords.length > 0) {
    activeWordIdx = 0;
  }

  ctx.save();
  ctx.font = `${style.italic ? 'italic ' : ''}${style.fontWeight} ${fontSizePx}px "${style.fontFamily}", "Plus Jakarta Sans", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  if ('letterSpacing' in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
      `${letterSpacingPx}px`;
  }

  const spaceWidth = ctx.measureText(' ').width;

  // Envolver palabras en líneas dentro de maxBoxWidth
  const wrappedLines: { text: string; wordIndex: number; width: number }[][] = [];
  let currentLine: { text: string; wordIndex: number; width: number }[] = [];
  let currentLineWidth = 0;

  visibleWordStrings.forEach((wordStr, idx) => {
    const wWidth = ctx.measureText(wordStr).width;
    const addedWidth = currentLine.length === 0 ? wWidth : spaceWidth + wWidth;

    if (currentLine.length > 0 && currentLineWidth + addedWidth > maxBoxWidth) {
      wrappedLines.push(currentLine);
      currentLine = [{ text: wordStr, wordIndex: idx, width: wWidth }];
      currentLineWidth = wWidth;
    } else {
      currentLine.push({ text: wordStr, wordIndex: idx, width: wWidth });
      currentLineWidth += addedWidth;
    }
  });
  if (currentLine.length > 0) {
    wrappedLines.push(currentLine);
  }

  // Limitar filas visibles al máximo configurado (por defecto 2 filas) sin perder palabras
  const maxLines = Math.max(1, Math.round(style.maxLines || 2));
  let visibleLines = wrappedLines;
  if (wrappedLines.length > maxLines) {
    if (cue.id === '__live__') {
      visibleLines = wrappedLines.slice(-maxLines);
    } else {
      const targetWordIdx =
        style.animation === 'typewriter'
          ? Math.max(0, visibleWordStrings.length - 1)
          : Math.max(0, activeWordIdx);
      let activeLineIndex = wrappedLines.findIndex((line) =>
        line.some((w) => w.wordIndex === targetWordIdx),
      );
      if (activeLineIndex === -1) activeLineIndex = 0;
      const pageIdx = Math.floor(activeLineIndex / maxLines);
      visibleLines = wrappedLines.slice(pageIdx * maxLines, (pageIdx + 1) * maxLines);
    }
  }

  const totalTextHeight = visibleLines.length * lineHeightPx;
  const maxRenderedLineWidth = visibleLines.reduce((max, line) => {
    const lw =
      line.reduce((sum, item) => sum + item.width, 0) +
      Math.max(0, line.length - 1) * spaceWidth;
    return Math.max(max, lw);
  }, 0);

  // Calcular caja de anclaje en el lienzo
  const edgePadX = canvasWidth * 0.05;
  const edgePadY = canvasHeight * 0.05;

  let blockLeft = (canvasWidth - maxRenderedLineWidth) / 2;
  if (style.positionPreset === 'custom') {
    const targetCenterX = (style.xPct / 100) * canvasWidth;
    if (style.align === 'left') blockLeft = targetCenterX;
    else if (style.align === 'right') blockLeft = targetCenterX - maxRenderedLineWidth;
    else blockLeft = targetCenterX - maxRenderedLineWidth / 2;
  } else {
    if (style.align === 'left') blockLeft = edgePadX;
    else if (style.align === 'right') blockLeft = canvasWidth - edgePadX - maxRenderedLineWidth;
    else blockLeft = (canvasWidth - maxRenderedLineWidth) / 2;
  }

  blockLeft = Math.max(
    edgePadX,
    Math.min(canvasWidth - edgePadX - maxRenderedLineWidth, blockLeft),
  );

  let blockTop = canvasHeight * 0.85 - totalTextHeight;
  if (style.positionPreset === 'top') {
    blockTop = canvasHeight * 0.08;
  } else if (style.positionPreset === 'middle') {
    blockTop = (canvasHeight - totalTextHeight) / 2;
  } else if (style.positionPreset === 'bottom') {
    blockTop = canvasHeight * 0.9 - totalTextHeight;
  } else {
    blockTop = (style.yPct / 100) * canvasHeight - totalTextHeight / 2;
  }

  blockTop = Math.max(edgePadY, Math.min(canvasHeight - edgePadY - totalTextHeight, blockTop));

  const positionedLines: PositionedLine[] = visibleLines.map((line, lineIdx) => {
    const lw =
      line.reduce((sum, item) => sum + item.width, 0) +
      Math.max(0, line.length - 1) * spaceWidth;
    let lineX = blockLeft;
    if (style.align === 'center') {
      lineX = blockLeft + (maxRenderedLineWidth - lw) / 2;
    } else if (style.align === 'right') {
      lineX = blockLeft + (maxRenderedLineWidth - lw);
    }

    const lineCenterY = blockTop + lineIdx * lineHeightPx + lineHeightPx / 2;
    let cursorX = lineX;

    const pWords: PositionedWord[] = line.map((item) => {
      const pw: PositionedWord = {
        text: item.text,
        wordIndex: item.wordIndex,
        x: cursorX,
        y: lineCenterY,
        width: item.width,
        isActive: item.wordIndex === activeWordIdx,
        isSpoken: item.wordIndex <= activeWordIdx,
      };
      cursorX += item.width + spaceWidth;
      return pw;
    });

    return {
      words: pWords,
      x: lineX,
      y: lineCenterY,
      width: lw,
      height: lineHeightPx,
    };
  });

  // Transformaciones de animación de bloque
  const blockCenterX = blockLeft + maxRenderedLineWidth / 2;
  const blockCenterY = blockTop + totalTextHeight / 2;

  let animAlpha = 1;
  let animScale = 1;
  let animOffsetY = 0;

  if (style.animation === 'fade') {
    animAlpha = easeOutCubic(animProgress);
  } else if (style.animation === 'pop') {
    animAlpha = clamp01(animProgress * 3);
    animScale = 0.78 + 0.22 * easeOutBack(animProgress);
  } else if (style.animation === 'slide-up') {
    const eased = easeOutCubic(animProgress);
    animAlpha = clamp01(animProgress * 2.2);
    animOffsetY = (1 - eased) * 28 * scale;
  } else if (style.animation === 'zoom') {
    const eased = easeOutCubic(animProgress);
    animAlpha = clamp01(animProgress * 2.5);
    animScale = 0.68 + 0.32 * eased;
  }

  ctx.globalAlpha = animAlpha;
  ctx.translate(blockCenterX, blockCenterY + animOffsetY);
  ctx.scale(animScale, animScale);
  ctx.translate(-blockCenterX, -blockCenterY);

  // 1. Fondos / Resaltado (100% transparente cuando highlightMode === 'none' o highlightOpacity === 0)
  const padPx = style.highlightPadding * scale;
  const radiusPx = style.highlightRadius * scale;
  const hasVisibleBg = style.highlightMode !== 'none' && style.highlightOpacity > 0.005;
  const bgRgba = hexToRgba(style.highlightColor, style.highlightOpacity);

  if (hasVisibleBg && style.highlightMode === 'box') {
    ctx.fillStyle = bgRgba;
    drawRoundedRectPath(
      ctx,
      blockLeft - padPx,
      blockTop - padPx * 0.55,
      maxRenderedLineWidth + padPx * 2,
      totalTextHeight + padPx * 1.1,
      radiusPx,
    );
    ctx.fill();
  } else if (hasVisibleBg && style.highlightMode === 'line-pill') {
    ctx.fillStyle = bgRgba;
    for (const line of positionedLines) {
      drawRoundedRectPath(
        ctx,
        line.x - padPx,
        line.y - line.height / 2 - padPx * 0.3,
        line.width + padPx * 2,
        line.height + padPx * 0.6,
        radiusPx,
      );
      ctx.fill();
    }
  } else if (hasVisibleBg && style.highlightMode === 'active-word') {
    ctx.fillStyle = bgRgba;
    for (const line of positionedLines) {
      for (const word of line.words) {
        if (word.isActive) {
          const wPadX = Math.max(4 * scale, padPx * 0.65);
          const wPadY = Math.max(2 * scale, padPx * 0.25);
          drawRoundedRectPath(
            ctx,
            word.x - wPadX,
            word.y - fontSizePx * 0.55 - wPadY,
            word.width + wPadX * 2,
            fontSizePx * 1.1 + wPadY * 2,
            Math.min(radiusPx, fontSizePx * 0.55),
          );
          ctx.fill();
        }
      }
    }
  }

  // Helper para dibujar texto palabra por palabra en una coordenada desplazada
  const renderWordsPass = (
    offsetX: number,
    offsetY: number,
    mode: 'fill' | 'stroke',
    fillResolver: (word: PositionedWord) => string | CanvasGradient,
    strokeColor?: string,
    strokeWidthPx?: number,
  ) => {
    if (mode === 'stroke' && strokeColor && strokeWidthPx) {
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = strokeWidthPx;
      ctx.strokeStyle = strokeColor;
    }

    for (const line of positionedLines) {
      for (const word of line.words) {
        const wx = word.x + offsetX;
        const wy = word.y + offsetY;
        if (mode === 'stroke') {
          ctx.strokeText(word.text, wx, wy);
        } else {
          ctx.fillStyle = fillResolver(word);
          ctx.fillText(word.text, wx, wy);
        }
      }
    }
  };

  // Gradiente maestro sobre el bloque
  let masterGradient: CanvasGradient | null = null;
  if (style.useGradient) {
    const rad = (style.gradientAngle * Math.PI) / 180;
    const dx = Math.cos(rad) * (maxRenderedLineWidth / 2);
    const dy = Math.sin(rad) * (totalTextHeight / 2);
    masterGradient = ctx.createLinearGradient(
      blockCenterX - dx,
      blockCenterY - dy,
      blockCenterX + dx,
      blockCenterY + dy,
    );
    masterGradient.addColorStop(0, style.gradientStart);
    masterGradient.addColorStop(1, style.gradientEnd);
  }

  // 2. Efectos 3D (detrás del texto principal)
  if (style.effect3d !== 'none') {
    const depthSteps = Math.max(2, Math.round(style.effect3dDepth * scale));

    if (style.effect3d === 'extrude') {
      for (let step = depthSteps; step >= 1; step--) {
        if (style.outlineEnabled && style.outlineWidth > 0) {
          renderWordsPass(
            step * 0.85,
            step * 0.85,
            'stroke',
            () => style.effect3dColor,
            style.effect3dColor,
            style.outlineWidth * scale * 2,
          );
        }
        renderWordsPass(step * 0.85, step * 0.85, 'fill', () => style.effect3dColor);
      }
    } else if (style.effect3d === 'long-shadow') {
      for (let step = depthSteps * 1.4; step >= 1; step--) {
        ctx.save();
        ctx.globalAlpha = animAlpha * (0.18 + 0.65 * (1 - step / (depthSteps * 1.5)));
        renderWordsPass(step * 0.9, step * 0.9, 'fill', () => style.effect3dColor);
        ctx.restore();
      }
    } else if (style.effect3d === 'anaglyph') {
      const shift = Math.max(2, style.effect3dDepth * scale * 0.7);
      ctx.save();
      ctx.globalAlpha = animAlpha * 0.78;
      renderWordsPass(-shift, 0, 'fill', () => '#06B6D4');
      renderWordsPass(shift, 0, 'fill', () => '#F43F5E');
      ctx.restore();
    }
  }

  // 3. Resplandor Neón (Glow)
  if (style.glowEnabled && style.glowBlur > 0) {
    ctx.save();
    ctx.shadowColor = style.glowColor;
    ctx.shadowBlur = style.glowBlur * scale;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    renderWordsPass(0, 0, 'fill', () => style.glowColor);
    ctx.restore();
  }

  // 4. Sombra proyectada (Drop Shadow) aplicada al trazo o al relleno
  ctx.save();
  if (style.shadowEnabled) {
    ctx.shadowColor = hexToRgba(style.shadowColor, 0.85);
    ctx.shadowBlur = style.shadowBlur * scale;
    ctx.shadowOffsetX = style.shadowOffsetX * scale;
    ctx.shadowOffsetY = style.shadowOffsetY * scale;
  }

  // Contorno (Outline)
  if (style.outlineEnabled && style.outlineWidth > 0) {
    renderWordsPass(
      0,
      0,
      'stroke',
      () => style.outlineColor,
      style.outlineColor,
      style.outlineWidth * scale * 2,
    );
  }
  ctx.restore();

  // 5. Relleno principal (Sólido, Degradado o Palabra Activa / Karaoke)
  const resolveFill = (word: PositionedWord): string | CanvasGradient => {
    if (style.animation === 'karaoke' && word.isSpoken) {
      return style.activeWordColor;
    }
    if (style.highlightMode === 'active-word' && word.isActive) {
      return style.activeWordColor;
    }
    if (masterGradient) {
      return masterGradient;
    }
    return style.color;
  };

  // Si no hubo outline, la sombra debe aplicarse al relleno
  ctx.save();
  if (style.shadowEnabled && (!style.outlineEnabled || style.outlineWidth <= 0)) {
    ctx.shadowColor = hexToRgba(style.shadowColor, 0.85);
    ctx.shadowBlur = style.shadowBlur * scale;
    ctx.shadowOffsetX = style.shadowOffsetX * scale;
    ctx.shadowOffsetY = style.shadowOffsetY * scale;
  }
  renderWordsPass(0, 0, 'fill', resolveFill);
  ctx.restore();

  ctx.restore();
}
