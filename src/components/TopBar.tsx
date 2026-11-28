import { Pause, Play, Radio, Square } from 'lucide-react';
import type { RecordingStatus } from '../types/studio';
import { formatDuration } from '../utils/masks';

interface TopBarProps {
  activeTab: 'studio' | 'recordings';
  onTabChange: (tab: 'studio' | 'recordings') => void;
  recordingsCount: number;
  status: RecordingStatus;
  elapsedMs: number;
  countdownValue: number;
  onStartRecording: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onStopRecording: () => void;
}

export function TopBar({
  activeTab,
  onTabChange,
  recordingsCount,
  status,
  elapsedMs,
  countdownValue,
  onStartRecording,
  onPauseRecording,
  onResumeRecording,
  onStopRecording,
}: TopBarProps) {
  const isRecordingOrPaused = status === 'recording' || status === 'paused';

  return (
    <header className="h-14 px-5 border-b border-[#1E2533] bg-[#0B0E14] flex items-center justify-between gap-8 shrink-0">
      {/* Zona 1: Marca en una sola línea */}
      <div className="flex items-center shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0">
          KromaRec Studio
        </span>
      </div>

      {/* Zona 2: Navegación principal en una sola línea */}
      <nav className="flex items-center gap-6" aria-label="Navegación principal">
        <button
          type="button"
          onClick={() => onTabChange('studio')}
          className={`py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
            activeTab === 'studio'
              ? 'text-[#F1F5F9] border-[#3B82F6]'
              : 'text-[#94A3B8] border-transparent hover:text-[#F1F5F9]'
          }`}
        >
          Estudio de grabación
        </button>
        <button
          type="button"
          onClick={() => onTabChange('recordings')}
          className={`py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
            activeTab === 'recordings'
              ? 'text-[#F1F5F9] border-[#3B82F6]'
              : 'text-[#94A3B8] border-transparent hover:text-[#F1F5F9]'
          }`}
        >
          Grabaciones{recordingsCount > 0 ? ` (${recordingsCount})` : ''}
        </button>
      </nav>

      {/* Zona 3: Acción principal de grabación y cronómetro */}
      <div className="flex items-center gap-3 shrink-0">
        {status === 'countdown' && (
          <span className="font-mono-tabular text-sm font-semibold text-[#F59E0B] whitespace-nowrap shrink-0">
            Iniciando en {countdownValue}s
          </span>
        )}

        {isRecordingOrPaused && (
          <div className="flex items-center gap-2.5 pr-2 border-r border-[#1E2533]">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                status === 'recording' ? 'text-[#FB7185]' : 'text-[#F59E0B]'
              }`}
            >
              <Radio className="w-3.5 h-3.5" aria-hidden="true" />
              {status === 'recording' ? 'Grabando' : 'En pausa'}
            </span>
            <span className="font-mono-tabular text-sm font-semibold text-[#F1F5F9] whitespace-nowrap shrink-0">
              {formatDuration(elapsedMs)}
            </span>
          </div>
        )}

        {status === 'idle' && (
          <button
            type="button"
            onClick={onStartRecording}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D48] cursor-pointer"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white" aria-hidden="true" />
            Iniciar grabación
          </button>
        )}

        {isRecordingOrPaused && (
          <div className="flex items-center gap-2 shrink-0">
            {status === 'recording' ? (
              <button
                type="button"
                onClick={onPauseRecording}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E2533] hover:bg-[#2A3346] text-[#F1F5F9] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pause className="w-4 h-4" aria-hidden="true" />
                Pausar
              </button>
            ) : (
              <button
                type="button"
                onClick={onResumeRecording}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                Reanudar
              </button>
            )}

            <button
              type="button"
              onClick={onStopRecording}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              Detener
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
