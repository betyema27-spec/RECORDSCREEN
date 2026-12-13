import { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Layers,
  Palette,
  RotateCcw,
  Sparkles,
  Type,
} from 'lucide-react';
import type {
  Subtitle3DEffect,
  SubtitleAlign,
  SubtitleAnimation,
  SubtitleAnimationSpeed,
  SubtitleFontFamily,
  SubtitleHighlightMode,
  SubtitlePositionPreset,
  SubtitleStyleConfig,
} from '../types/studio';
import { DEFAULT_SUBTITLE_STYLE } from '../types/studio';
import { applySubtitlePreset, SUBTITLE_STYLE_PRESETS } from '../utils/subtitleHelpers';

interface SubtitleStylePanelProps {
  style: SubtitleStyleConfig;
  onChange: (updater: (prev: SubtitleStyleConfig) => SubtitleStyleConfig) => void;
}

const FONT_OPTIONS: { id: SubtitleFontFamily; label: string }[] = [
  { id: 'Montserrat', label: 'Montserrat (Urbano)' },
  { id: 'Plus Jakarta Sans', label: 'Jakarta Sans (Limpio)' },
  { id: 'Bebas Neue', label: 'Bebas Neue (Impacto)' },
  { id: 'Fredoka', label: 'Fredoka (Redondeada)' },
  { id: 'Bangers', label: 'Bangers (Cómic)' },
  { id: 'Playfair Display', label: 'Playfair (Editorial)' },
  { id: 'JetBrains Mono', label: 'JetBrains Mono (Código)' },
];

const SWATCH_COLORS = [
  '#FFFFFF',
  '#FACC15',
  '#38BDF8',
  '#4ADE80',
  '#FB7185',
  '#C084FC',
  '#0F172A',
];

type StyleGroupTab = 'layout' | 'color' | 'effects' | 'motion';

export function SubtitleStylePanel({ style, onChange }: SubtitleStylePanelProps) {
  const [groupTab, setGroupTab] = useState<StyleGroupTab>('layout');

  const update = <K extends keyof SubtitleStyleConfig>(
    key: K,
    value: SubtitleStyleConfig[K],
  ) => {
    onChange((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="space-y-4">
      {/* Estilos rápidos */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[#94A3B8]">Estilos rápidos</span>
          <button
            type="button"
            onClick={() => onChange(() => ({ ...DEFAULT_SUBTITLE_STYLE }))}
            className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Restablecer
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {SUBTITLE_STYLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange((prev) => applySubtitlePreset(prev, preset.id))}
              className="p-2 rounded-lg bg-[#0B0E14] hover:bg-[#18202E] border border-[#1E2533] hover:border-[#334155] text-left transition-colors cursor-pointer"
            >
              <span className="block text-xs font-medium text-[#F1F5F9] truncate">
                {preset.label}
              </span>
              <span className="block text-[10px] text-[#94A3B8] truncate">
                {preset.description}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Sub-navegación de categorías de diseño */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
        {(
          [
            { id: 'layout', label: 'Fuente', icon: Type },
            { id: 'color', label: 'Color', icon: Palette },
            { id: 'effects', label: 'Efectos', icon: Layers },
            { id: 'motion', label: 'Animar', icon: Sparkles },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = groupTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGroupTab(tab.id)}
              className={`py-1.5 px-1 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#1E2533] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* GRUPO 1: POSICIÓN Y TIPOGRAFÍA */}
      {groupTab === 'layout' && (
        <div className="space-y-3.5">
          {/* Posición vertical */}
          <div className="space-y-1.5">
            <span className="block text-[11px] text-[#94A3B8]">Posición en pantalla</span>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
              {(
                [
                  { id: 'top', label: 'Arriba' },
                  { id: 'middle', label: 'Centro' },
                  { id: 'bottom', label: 'Abajo' },
                  { id: 'custom', label: 'Libre' },
                ] as { id: SubtitlePositionPreset; label: string }[]
              ).map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => update('positionPreset', pos.id)}
                  className={`py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    style.positionPreset === pos.id
                      ? 'bg-[#3B82F6] text-white'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>

          {style.positionPreset === 'custom' && (
            <div className="grid grid-cols-2 gap-2.5 p-2.5 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#94A3B8]">Eje X</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">{style.xPct}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={90}
                  value={style.xPct}
                  onChange={(e) => update('xPct', Number(e.target.value))}
                  className="studio-range"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#94A3B8]">Eje Y</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">{style.yPct}%</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={92}
                  value={style.yPct}
                  onChange={(e) => update('yPct', Number(e.target.value))}
                  className="studio-range"
                />
              </div>
            </div>
          )}

          {/* Alineación, ancho y máximo de filas */}
          <div className="grid grid-cols-2 gap-2.5 items-end">
            <div className="space-y-1">
              <span className="block text-[11px] text-[#94A3B8]">Alineación</span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
                {(
                  [
                    { id: 'left', icon: AlignLeft, label: 'Izquierda' },
                    { id: 'center', icon: AlignCenter, label: 'Centro' },
                    { id: 'right', icon: AlignRight, label: 'Derecha' },
                  ] as { id: SubtitleAlign; icon: typeof AlignLeft; label: string }[]
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.label}
                      onClick={() => update('align', item.id)}
                      className={`py-1 flex items-center justify-center rounded cursor-pointer ${
                        style.align === item.id
                          ? 'bg-[#1E2533] text-[#F1F5F9]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#94A3B8]">Ancho máx.</span>
                <span className="font-mono-tabular text-[#CBD5E1]">{style.maxWidthPct}%</span>
              </div>
              <input
                type="range"
                min={35}
                max={95}
                value={style.maxWidthPct}
                onChange={(e) => update('maxWidthPct', Number(e.target.value))}
                className="studio-range"
              />
            </div>
          </div>

          {/* Máximo de filas */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#94A3B8]">Máximo de filas visibles</span>
              <span className="font-mono-tabular text-[#CBD5E1]">
                {style.maxLines} {style.maxLines === 1 ? 'fila' : 'filas'}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => update('maxLines', n)}
                  className={`py-1 rounded font-mono-tabular text-xs font-medium transition-colors cursor-pointer ${
                    style.maxLines === n
                      ? 'bg-[#3B82F6] text-white'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          {/* Fuente */}
          <label className="block space-y-1">
            <span className="block text-[11px] text-[#94A3B8]">Familia tipográfica</span>
            <select
              value={style.fontFamily}
              onChange={(e) => update('fontFamily', e.target.value as SubtitleFontFamily)}
              className="w-full h-8 px-2.5 rounded-md bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          {/* Tamaño y grosor */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#94A3B8]">Tamaño</span>
                <span className="font-mono-tabular text-[#CBD5E1]">{style.fontSize} px</span>
              </div>
              <input
                type="range"
                min={24}
                max={92}
                value={style.fontSize}
                onChange={(e) => update('fontSize', Number(e.target.value))}
                className="studio-range"
              />
            </div>

            <label className="space-y-1">
              <span className="block text-[11px] text-[#94A3B8]">Peso</span>
              <select
                value={style.fontWeight}
                onChange={(e) =>
                  update('fontWeight', e.target.value as SubtitleStyleConfig['fontWeight'])
                }
                className="w-full h-7 px-2 rounded-md bg-[#0B0E14] border border-[#1E2533] text-xs text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
              >
                <option value="500">Medio (500)</option>
                <option value="700">Negrita (700)</option>
                <option value="800">Extra (800)</option>
                <option value="900">Ultra (900)</option>
              </select>
            </label>
          </div>

          {/* Cursiva y Mayúsculas */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => update('italic', !style.italic)}
              className={`py-1.5 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                style.italic
                  ? 'bg-[#3B82F6]/15 border-[#3B82F6] text-[#F1F5F9]'
                  : 'bg-[#0B0E14] border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Cursiva
            </button>
            <button
              type="button"
              onClick={() => update('uppercase', !style.uppercase)}
              className={`py-1.5 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                style.uppercase
                  ? 'bg-[#3B82F6]/15 border-[#3B82F6] text-[#F1F5F9]'
                  : 'bg-[#0B0E14] border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              MAYÚSCULAS
            </button>
          </div>

          {/* Espaciado e interlineado */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#94A3B8]">Espaciado</span>
                <span className="font-mono-tabular text-[#CBD5E1]">
                  {style.letterSpacing} px
                </span>
              </div>
              <input
                type="range"
                min={-2}
                max={12}
                value={style.letterSpacing}
                onChange={(e) => update('letterSpacing', Number(e.target.value))}
                className="studio-range"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#94A3B8]">Interlineado</span>
                <span className="font-mono-tabular text-[#CBD5E1]">
                  {style.lineHeight.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={105}
                max={160}
                value={Math.round(style.lineHeight * 100)}
                onChange={(e) => update('lineHeight', Number(e.target.value) / 100)}
                className="studio-range"
              />
            </div>
          </div>
        </div>
      )}

      {/* GRUPO 2: COLOR Y DEGRADADO */}
      {groupTab === 'color' && (
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
            <button
              type="button"
              onClick={() => update('useGradient', false)}
              className={`py-1.5 rounded text-xs font-medium cursor-pointer ${
                !style.useGradient
                  ? 'bg-[#1E2533] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Color sólido
            </button>
            <button
              type="button"
              onClick={() => update('useGradient', true)}
              className={`py-1.5 rounded text-xs font-medium cursor-pointer ${
                style.useGradient
                  ? 'bg-[#1E2533] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              Degradado
            </button>
          </div>

          {!style.useGradient ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#94A3B8]">Color principal</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={style.color}
                    onChange={(e) => update('color', e.target.value)}
                    aria-label="Selector de color de texto"
                    className="w-7 h-7 rounded border border-[#1E2533] bg-transparent cursor-pointer"
                  />
                  <span className="font-mono-tabular text-xs text-[#CBD5E1] uppercase">
                    {style.color}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {SWATCH_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Color ${hex}`}
                    onClick={() => update('color', hex)}
                    className={`w-6 h-6 rounded-md border cursor-pointer ${
                      style.color.toUpperCase() === hex
                        ? 'border-[#3B82F6] scale-110'
                        : 'border-[#334155]'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="p-2 rounded-lg bg-[#0B0E14] border border-[#1E2533] space-y-1">
                  <span className="block text-[11px] text-[#94A3B8]">Inicio</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={style.gradientStart}
                      onChange={(e) => update('gradientStart', e.target.value)}
                      className="w-6 h-6 rounded bg-transparent cursor-pointer"
                    />
                    <span className="font-mono-tabular text-[11px] text-[#CBD5E1] uppercase">
                      {style.gradientStart}
                    </span>
                  </div>
                </label>

                <label className="p-2 rounded-lg bg-[#0B0E14] border border-[#1E2533] space-y-1">
                  <span className="block text-[11px] text-[#94A3B8]">Final</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={style.gradientEnd}
                      onChange={(e) => update('gradientEnd', e.target.value)}
                      className="w-6 h-6 rounded bg-transparent cursor-pointer"
                    />
                    <span className="font-mono-tabular text-[11px] text-[#CBD5E1] uppercase">
                      {style.gradientEnd}
                    </span>
                  </div>
                </label>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#94A3B8]">Ángulo del degradado</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">{style.gradientAngle}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={style.gradientAngle}
                  onChange={(e) => update('gradientAngle', Number(e.target.value))}
                  className="studio-range"
                />
              </div>
            </div>
          )}

          {/* Color de palabra activa */}
          <div className="pt-2 border-t border-[#1E2533] flex items-center justify-between">
            <div>
              <span className="block text-xs text-[#E2E8F0]">Color palabra activa</span>
              <span className="block text-[10px] text-[#94A3B8]">
                Usado en modo Karaoke o Palabra activa
              </span>
            </div>
            <input
              type="color"
              value={style.activeWordColor}
              onChange={(e) => update('activeWordColor', e.target.value)}
              aria-label="Color de palabra activa"
              className="w-7 h-7 rounded border border-[#1E2533] bg-transparent cursor-pointer shrink-0"
            />
          </div>

          {/* Fondo de los subtítulos (por defecto 100% transparente / sin fondo) */}
          <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#1E2533] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#E2E8F0]">Fondo del subtítulo</span>
              <span className="font-mono-tabular text-[11px] text-[#94A3B8]">
                {style.highlightMode === 'none' || style.highlightOpacity === 0
                  ? 'Sin fondo (100% transp.)'
                  : `${Math.round(style.highlightOpacity * 100)}% opacidad`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: 'none', label: 'Sin fondo' },
                  { id: 'box', label: 'Caja completa' },
                  { id: 'line-pill', label: 'Píldora línea' },
                  { id: 'active-word', label: 'Palabra activa' },
                ] as { id: SubtitleHighlightMode; label: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      highlightMode: m.id,
                      highlightOpacity:
                        m.id === 'none'
                          ? 0
                          : prev.highlightOpacity === 0
                          ? 0.78
                          : prev.highlightOpacity,
                    }))
                  }
                  className={`py-1 px-1.5 rounded text-[11px] font-medium cursor-pointer ${
                    style.highlightMode === m.id
                      ? 'bg-[#3B82F6] text-white'
                      : 'bg-[#121721] border border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <input
                type="color"
                value={style.highlightColor}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    highlightColor: e.target.value,
                    highlightMode: prev.highlightMode === 'none' ? 'box' : prev.highlightMode,
                    highlightOpacity: prev.highlightOpacity === 0 ? 0.78 : prev.highlightOpacity,
                  }))
                }
                aria-label="Color de fondo de subtítulo"
                className="w-6 h-6 rounded bg-transparent cursor-pointer shrink-0"
              />
              <span className="text-[11px] text-[#94A3B8] whitespace-nowrap">Opacidad</span>
              <input
                type="range"
                min={0}
                max={100}
                value={
                  style.highlightMode === 'none' ? 0 : Math.round(style.highlightOpacity * 100)
                }
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  onChange((prev) => ({
                    ...prev,
                    highlightOpacity: pct / 100,
                    highlightMode:
                      pct === 0
                        ? 'none'
                        : prev.highlightMode === 'none'
                        ? 'box'
                        : prev.highlightMode,
                  }));
                }}
                className="studio-range flex-1"
              />
            </div>

            {style.highlightMode !== 'none' && style.highlightOpacity > 0 && (
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <div className="space-y-0.5">
                  <span className="text-[10px] text-[#94A3B8]">
                    Relleno ({style.highlightPadding} px)
                  </span>
                  <input
                    type="range"
                    min={4}
                    max={24}
                    value={style.highlightPadding}
                    onChange={(e) => update('highlightPadding', Number(e.target.value))}
                    className="studio-range"
                  />
                </div>
                <div className="space-y-0.5">
                  <span className="text-[10px] text-[#94A3B8]">
                    Redondez ({style.highlightRadius} px)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={style.highlightRadius}
                    onChange={(e) => update('highlightRadius', Number(e.target.value))}
                    className="studio-range"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* GRUPO 3: EFECTOS DE TEXTO */}
      {groupTab === 'effects' && (
        <div className="space-y-3.5">
          {/* Contorno (Outline) */}
          <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#1E2533] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#E2E8F0]">Contorno (Outline)</span>
              <button
                type="button"
                onClick={() => update('outlineEnabled', !style.outlineEnabled)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                  style.outlineEnabled
                    ? 'bg-[#3B82F6] text-white'
                    : 'bg-[#121721] border border-[#1E2533] text-[#94A3B8]'
                }`}
              >
                {style.outlineEnabled ? 'Activo' : 'Desactivado'}
              </button>
            </div>
            {style.outlineEnabled && (
              <div className="flex items-center gap-2.5">
                <input
                  type="color"
                  value={style.outlineColor}
                  onChange={(e) => update('outlineColor', e.target.value)}
                  className="w-6 h-6 rounded bg-transparent cursor-pointer shrink-0"
                />
                <input
                  type="range"
                  min={1}
                  max={14}
                  value={style.outlineWidth}
                  onChange={(e) => update('outlineWidth', Number(e.target.value))}
                  className="studio-range flex-1"
                />
                <span className="font-mono-tabular text-[11px] text-[#CBD5E1] w-9 text-right">
                  {style.outlineWidth} px
                </span>
              </div>
            )}
          </div>

          {/* Sombra */}
          <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#1E2533] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#E2E8F0]">Sombra proyectada</span>
              <button
                type="button"
                onClick={() => update('shadowEnabled', !style.shadowEnabled)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                  style.shadowEnabled
                    ? 'bg-[#3B82F6] text-white'
                    : 'bg-[#121721] border border-[#1E2533] text-[#94A3B8]'
                }`}
              >
                {style.shadowEnabled ? 'Activa' : 'Desactivada'}
              </button>
            </div>
            {style.shadowEnabled && (
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    value={style.shadowColor}
                    onChange={(e) => update('shadowColor', e.target.value)}
                    className="w-6 h-6 rounded bg-transparent cursor-pointer shrink-0"
                  />
                  <input
                    type="range"
                    min={0}
                    max={32}
                    value={style.shadowBlur}
                    onChange={(e) => update('shadowBlur', Number(e.target.value))}
                    className="studio-range flex-1"
                  />
                  <span className="font-mono-tabular text-[11px] text-[#CBD5E1] w-10 text-right">
                    {style.shadowBlur} px
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-[#94A3B8]">Despl. X ({style.shadowOffsetX})</span>
                    <input
                      type="range"
                      min={-16}
                      max={16}
                      value={style.shadowOffsetX}
                      onChange={(e) => update('shadowOffsetX', Number(e.target.value))}
                      className="studio-range"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-[#94A3B8]">Despl. Y ({style.shadowOffsetY})</span>
                    <input
                      type="range"
                      min={-16}
                      max={16}
                      value={style.shadowOffsetY}
                      onChange={(e) => update('shadowOffsetY', Number(e.target.value))}
                      className="studio-range"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Efecto 3D */}
          <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#1E2533] space-y-2.5">
            <span className="block text-xs font-medium text-[#E2E8F0]">Efecto 3D</span>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: 'none', label: 'Ninguno' },
                  { id: 'extrude', label: 'Extrusión 3D' },
                  { id: 'long-shadow', label: 'Sombra larga' },
                  { id: 'anaglyph', label: 'Anaglifo 3D' },
                ] as { id: Subtitle3DEffect; label: string }[]
              ).map((eff) => (
                <button
                  key={eff.id}
                  type="button"
                  onClick={() => update('effect3d', eff.id)}
                  className={`py-1 px-1.5 rounded text-[11px] font-medium cursor-pointer ${
                    style.effect3d === eff.id
                      ? 'bg-[#3B82F6] text-white'
                      : 'bg-[#121721] border border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {eff.label}
                </button>
              ))}
            </div>

            {style.effect3d !== 'none' && (
              <div className="flex items-center gap-2.5 pt-1">
                {style.effect3d !== 'anaglyph' && (
                  <input
                    type="color"
                    value={style.effect3dColor}
                    onChange={(e) => update('effect3dColor', e.target.value)}
                    className="w-6 h-6 rounded bg-transparent cursor-pointer shrink-0"
                  />
                )}
                <span className="text-[11px] text-[#94A3B8]">Profundidad</span>
                <input
                  type="range"
                  min={2}
                  max={16}
                  value={style.effect3dDepth}
                  onChange={(e) => update('effect3dDepth', Number(e.target.value))}
                  className="studio-range flex-1"
                />
                <span className="font-mono-tabular text-[11px] text-[#CBD5E1] w-8 text-right">
                  {style.effect3dDepth}
                </span>
              </div>
            )}
          </div>

          {/* Resplandor Neón */}
          <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#1E2533] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#E2E8F0]">Resplandor neón (Glow)</span>
              <button
                type="button"
                onClick={() => update('glowEnabled', !style.glowEnabled)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                  style.glowEnabled
                    ? 'bg-[#3B82F6] text-white'
                    : 'bg-[#121721] border border-[#1E2533] text-[#94A3B8]'
                }`}
              >
                {style.glowEnabled ? 'Activo' : 'Desactivado'}
              </button>
            </div>
            {style.glowEnabled && (
              <div className="flex items-center gap-2.5">
                <input
                  type="color"
                  value={style.glowColor}
                  onChange={(e) => update('glowColor', e.target.value)}
                  className="w-6 h-6 rounded bg-transparent cursor-pointer shrink-0"
                />
                <input
                  type="range"
                  min={4}
                  max={36}
                  value={style.glowBlur}
                  onChange={(e) => update('glowBlur', Number(e.target.value))}
                  className="studio-range flex-1"
                />
                <span className="font-mono-tabular text-[11px] text-[#CBD5E1] w-10 text-right">
                  {style.glowBlur} px
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* GRUPO 4: ANIMACIONES */}
      {groupTab === 'motion' && (
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <span className="block text-[11px] text-[#94A3B8]">Animación de entrada / texto</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'none', label: 'Sin animación' },
                  { id: 'fade', label: 'Desvanecer' },
                  { id: 'pop', label: 'Rebote Pop' },
                  { id: 'slide-up', label: 'Deslizar arriba' },
                  { id: 'zoom', label: 'Zoom suave' },
                  { id: 'typewriter', label: 'Máquina escribir' },
                  { id: 'karaoke', label: 'Karaoke palabra' },
                ] as { id: SubtitleAnimation; label: string }[]
              ).map((anim) => (
                <button
                  key={anim.id}
                  type="button"
                  onClick={() => update('animation', anim.id)}
                  className={`py-2 px-2.5 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer ${
                    style.animation === anim.id
                      ? 'bg-[#3B82F6]/15 border-[#3B82F6] text-[#F1F5F9]'
                      : 'bg-[#0B0E14] border-[#1E2533] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {anim.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] text-[#94A3B8]">Velocidad de animación</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#1E2533]">
              {(
                [
                  { id: 'fast', label: 'Rápida' },
                  { id: 'normal', label: 'Normal' },
                  { id: 'smooth', label: 'Suave' },
                ] as { id: SubtitleAnimationSpeed; label: string }[]
              ).map((spd) => (
                <button
                  key={spd.id}
                  type="button"
                  onClick={() => update('animationSpeed', spd.id)}
                  className={`py-1.5 rounded text-xs font-medium cursor-pointer ${
                    style.animationSpeed === spd.id
                      ? 'bg-[#1E2533] text-[#F1F5F9]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {spd.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
