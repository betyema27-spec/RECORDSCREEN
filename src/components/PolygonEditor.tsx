import { useRef, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { PolygonPoint } from '../types/studio';
import { polygonPointsToSvgPoints } from '../utils/masks';

interface PolygonEditorProps {
  points: PolygonPoint[];
  onChange: (points: PolygonPoint[]) => void;
  onReset: () => void;
}

export function PolygonEditor({ points, onChange, onReset }: PolygonEditorProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

  const updatePointFromEvent = (idx: number, clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width));
    const ny = Math.max(0.02, Math.min(0.98, (clientY - rect.top) / rect.height));
    const next = points.map((p, i) => (i === idx ? { x: nx, y: ny } : p));
    onChange(next);
  };

  const handleAddVertex = () => {
    if (points.length >= 12) return;
    // Insertar un vértice en el punto medio del segmento más largo
    let maxDist = -1;
    let bestIdx = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      if (dist > maxDist) {
        maxDist = dist;
        bestIdx = i;
      }
    }
    const a = points[bestIdx];
    const b = points[(bestIdx + 1) % points.length];
    const mid: PolygonPoint = {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
    const next = [...points];
    next.splice(bestIdx + 1, 0, mid);
    onChange(next);
  };

  const handleRemoveVertex = () => {
    if (points.length <= 3) return;
    onChange(points.slice(0, -1));
  };

  return (
    <div className="pt-2 space-y-2.5">
      <div className="flex items-center justify-between text-xs text-[#94A3B8]">
        <span>Arrastra los vértices ({points.length})</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleAddVertex}
            disabled={points.length >= 12}
            title="Añadir vértice"
            className="p-1 rounded bg-[#18202E] hover:bg-[#232D40] text-[#E2E8F0] disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRemoveVertex}
            disabled={points.length <= 3}
            title="Quitar último vértice"
            className="p-1 rounded bg-[#18202E] hover:bg-[#232D40] text-[#E2E8F0] disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onReset}
            title="Restablecer polígono"
            className="p-1 rounded bg-[#18202E] hover:bg-[#232D40] text-[#E2E8F0] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex justify-center">
        <svg
          ref={svgRef}
          viewBox="0 0 100 100"
          className="w-44 h-44 rounded-lg bg-[#0B0E14] border border-[#1E2533] touch-none select-none"
          onPointerMove={(e) => {
            if (draggingIdx !== null) {
              updatePointFromEvent(draggingIdx, e.clientX, e.clientY);
            }
          }}
          onPointerUp={() => setDraggingIdx(null)}
          onPointerCancel={() => setDraggingIdx(null)}
        >
          {/* Cuadrícula guía */}
          <line x1="50" y1="0" x2="50" y2="100" stroke="#1E2533" strokeWidth="0.6" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="#1E2533" strokeWidth="0.6" />
          <rect
            x="2"
            y="2"
            width="96"
            height="96"
            fill="none"
            stroke="#1E2533"
            strokeWidth="0.5"
            strokeDasharray="2 2"
          />

          {/* Forma del polígono */}
          <polygon
            points={polygonPointsToSvgPoints(points, 100)}
            fill="rgba(59, 130, 246, 0.18)"
            stroke="#3B82F6"
            strokeWidth="1.5"
          />

          {/* Nodos arrastrables */}
          {points.map((pt, idx) => (
            <circle
              key={idx}
              cx={pt.x * 100}
              cy={pt.y * 100}
              r={draggingIdx === idx ? 4.5 : 3.6}
              fill={draggingIdx === idx ? '#F1F5F9' : '#3B82F6'}
              stroke="#0B0E14"
              strokeWidth="1.2"
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.target as SVGElement).setPointerCapture(e.pointerId);
                setDraggingIdx(idx);
              }}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
