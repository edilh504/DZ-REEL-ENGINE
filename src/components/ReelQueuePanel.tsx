import React from 'react';
import {
  Archive,
  Download,
  FileText,
  Loader2,
  Mic,
  Pencil,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  BatchExportProgress,
  ExportFormat,
  ReelItem,
  getStyleMeta,
} from '../types';

interface ReelQueuePanelProps {
  reels: ReelItem[];
  selectedReelId: string | null;
  preferredFormat: ExportFormat;
  batchProgress: BatchExportProgress | null;
  isGenerating: boolean;
  onSelectReel: (reelId: string) => void;
  onEditReel: (reel: ReelItem) => void;
  onOpenScript: (reel: ReelItem) => void;
  onGenerateVoice: (reel: ReelItem) => void;
  onRegenerateReel: (reel: ReelItem) => void;
  onDownloadReel: (reel: ReelItem) => void;
  onDownloadAllZip: () => void;
  onCancelExport: () => void;
}

function getStatusLabel(reel: ReelItem): { text: string; colorClass: string } {
  switch (reel.status) {
    case 'regenerating':
      return { text: 'Regenerando…', colorClass: 'text-amber-400' };
    case 'exporting':
      return { text: 'Exportando…', colorClass: 'text-[#FF5C35]' };
    case 'exported':
      return {
        text: `Listo (${(reel.exportedFormat ?? 'mp4').toUpperCase()})`,
        colorClass: 'text-emerald-400',
      };
    case 'error':
      return { text: 'Error', colorClass: 'text-red-400' };
    default:
      return { text: 'Listo', colorClass: 'text-slate-400' };
  }
}

export const ReelQueuePanel: React.FC<ReelQueuePanelProps> = ({
  reels,
  selectedReelId,
  preferredFormat,
  batchProgress,
  isGenerating,
  onSelectReel,
  onEditReel,
  onOpenScript,
  onGenerateVoice,
  onRegenerateReel,
  onDownloadReel,
  onDownloadAllZip,
  onCancelExport,
}) => {
  const isBatchActive = Boolean(batchProgress?.active);
  const anyBusy =
    isBatchActive ||
    isGenerating ||
    reels.some((r) => r.status === 'exporting' || r.status === 'regenerating');

  return (
    <aside className="flex flex-col bg-[#0F1319] border border-[#1E2530] rounded-xl lg:h-[calc(100vh-88px)] overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-[#1C222D] flex flex-col gap-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-slate-100 tracking-tight">
              Cola de reels
            </h2>
            <p className="text-xs text-slate-400 font-mono tabular-nums">
              {reels.length} {reels.length === 1 ? 'reel' : 'reels'} ·{' '}
              {preferredFormat.toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            disabled={reels.length === 0 || anyBusy}
            onClick={onDownloadAllZip}
            className="h-9 px-3 rounded-lg bg-[#1A212C] border border-[#2A3342] hover:border-[#FF5C35] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-slate-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Descargar todos</span>
          </button>
        </div>

        {/* Batch ZIP progress bar */}
        {isBatchActive && batchProgress && (
          <div className="flex flex-col gap-1.5 p-2.5 rounded-lg bg-[#090B0E] border border-[#232B38]">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-200 truncate">
                {batchProgress.phase === 'zipping'
                  ? 'Empaquetando archivo ZIP…'
                  : `Exportando ${batchProgress.currentIndex} de ${batchProgress.total}`}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-mono tabular-nums text-[#FF5C35] font-medium">
                  {Math.round(batchProgress.overallProgress * 100)}%
                </span>
                <button
                  type="button"
                  onClick={onCancelExport}
                  aria-label="Cancelar exportación"
                  className="text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#1E2530] overflow-hidden">
              <div
                className="h-full bg-[#FF5C35] transition-all duration-150"
                style={{ width: `${Math.round(batchProgress.overallProgress * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Queue List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#1A202B]">
        {isGenerating && reels.length === 0 ? (
          <div className="p-4 flex flex-col gap-3">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-28 rounded-lg bg-[#141923]/80 border border-[#1E2530] animate-pulse p-3.5 flex flex-col gap-2"
              >
                <div className="h-3 w-24 rounded bg-[#232B38]" />
                <div className="h-4 w-4/5 rounded bg-[#232B38]" />
                <div className="h-3 w-3/5 rounded bg-[#1C232F]" />
              </div>
            ))}
          </div>
        ) : reels.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center gap-2">
            <p className="text-sm font-medium text-slate-300">Sin reels en cola</p>
            <p className="text-xs text-slate-500 leading-relaxed max-w-[220px]">
              Pulsa «Generar reels de hoy» para crear tu lista de videos cortos.
            </p>
          </div>
        ) : (
          reels.map((reel) => {
            const isSelected = reel.id === selectedReelId;
            const status = getStatusLabel(reel);
            const style = getStyleMeta(reel.styleId);
            const busy = reel.status === 'exporting' || reel.status === 'regenerating';

            return (
              <div
                key={reel.id}
                onClick={() => onSelectReel(reel.id)}
                className={`p-4 flex flex-col gap-2.5 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#151B26]'
                    : 'bg-transparent hover:bg-[#121720]'
                }`}
              >
                {/* Meta header — unboxed clean typography */}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0 text-slate-400">
                    <span className="font-mono tabular-nums font-semibold text-slate-200">
                      {String(reel.index + 1).padStart(2, '0')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{style.name}</span>
                    {reel.voiceStatus === 'ready' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-400 whitespace-nowrap">Voz</span>
                      </>
                    )}
                    {reel.voiceStatus === 'generating' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-400 whitespace-nowrap">Voz…</span>
                      </>
                    )}
                  </div>
                  <span className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${status.colorClass}`}>
                    {status.text}
                  </span>
                </div>

                {/* Title & Hook snippet */}
                <div className="flex flex-col gap-1">
                  <h3 className="text-sm font-semibold text-slate-100 leading-snug line-clamp-2">
                    {reel.hook}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                    {reel.idea}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    Cierre: {reel.cta}
                  </p>
                </div>

                {reel.errorMessage && (
                  <p className="text-[11px] text-red-400 leading-snug">
                    {reel.errorMessage}
                  </p>
                )}

                {/* Per-reel Actions */}
                <div
                  className="flex items-center gap-1.5 pt-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={busy || isBatchActive}
                    onClick={() => onEditReel(reel)}
                    className="h-8 px-2.5 rounded-md bg-[#090B0E] border border-[#232B38] hover:border-slate-500 disabled:opacity-40 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Editar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenScript(reel)}
                    title="Ver y copiar guion publicitario de 6 partes"
                    aria-label="Ver guion publicitario"
                    className="h-8 w-8 rounded-md bg-[#090B0E] border border-[#232B38] hover:border-[#FF5C35] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <FileText className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={busy || isBatchActive || reel.voiceStatus === 'generating'}
                    onClick={() => onGenerateVoice(reel)}
                    title={reel.voiceStatus === 'ready' ? 'Regenerar voz' : 'Generar voz documental'}
                    aria-label="Generar voz documental"
                    className={`h-8 w-8 rounded-md bg-[#090B0E] border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 ${
                      reel.voiceStatus === 'ready'
                        ? 'border-emerald-500/40 text-emerald-400 hover:border-emerald-400'
                        : 'border-[#232B38] text-slate-300 hover:text-white hover:border-[#FF5C35]'
                    }`}
                  >
                    {reel.voiceStatus === 'generating' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Mic className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy || isBatchActive || isGenerating}
                    onClick={() => onRegenerateReel(reel)}
                    className="h-8 px-2.5 rounded-md bg-[#090B0E] border border-[#232B38] hover:border-slate-500 disabled:opacity-40 text-[11px] font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {reel.status === 'regenerating' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    <span>Regenerar</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || isBatchActive}
                    onClick={() => onDownloadReel(reel)}
                    className="ml-auto h-8 px-2.5 rounded-md bg-[#090B0E] border border-[#232B38] hover:border-[#FF5C35] disabled:opacity-40 text-[11px] font-medium text-slate-200 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {reel.status === 'exporting' ? (
                      <Loader2 className="w-3 h-3 animate-spin text-[#FF5C35]" />
                    ) : (
                      <Download className="w-3 h-3" />
                    )}
                    <span>Descargar</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
