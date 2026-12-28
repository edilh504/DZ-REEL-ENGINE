import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Loader2,
  Mic,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CustomReferenceStyle,
  REEL_HEIGHT,
  REEL_STYLES,
  REEL_WIDTH,
  ReelColors,
  ReelItem,
  ReelStyleId,
  getSceneTimings,
  getStyleMeta,
  resolveReelTimings,
} from '../types';
import { getBeatAtTime } from '../lib/audioUtils';
import { renderReelFrame } from '../lib/reelRenderer';

interface PreviewStageProps {
  reel: ReelItem | null;
  businessName: string;
  topic: string;
  durationSec: number;
  colors: ReelColors;
  customRefStyle?: CustomReferenceStyle | null;
  logoImage: HTMLImageElement | null;
  audioBuffer: AudioBuffer | null;
  beatEnvelope: number[] | null;
  hasVoice: boolean;
  isGeneratingVoice: boolean;
  isGenerating: boolean;
  isExportingThis: boolean;
  exportProgressRatio: number;
  onGenerateVoice: (reel: ReelItem) => void;
  onOpenScript: (reel: ReelItem) => void;
  onCycleStyle: (reelId: string, nextStyle: ReelStyleId) => void;
  onDownloadReel: (reel: ReelItem) => void;
  onGenerateToday: () => void;
  canGenerate: boolean;
}

function formatTime(sec: number, maxSec: number): string {
  const clamped = Math.max(0, Math.min(maxSec, sec));
  return `${clamped.toFixed(1).padStart(4, '0')} s`;
}

export const PreviewStage: React.FC<PreviewStageProps> = ({
  reel,
  businessName,
  topic,
  durationSec,
  colors,
  customRefStyle,
  logoImage,
  audioBuffer,
  beatEnvelope,
  hasVoice,
  isGeneratingVoice,
  isGenerating,
  isExportingThis,
  exportProgressRatio,
  onGenerateVoice,
  onOpenScript,
  onCycleStyle,
  onDownloadReel,
  onGenerateToday,
  canGenerate,
}) => {
  const timings = reel ? resolveReelTimings(reel, durationSec) : getSceneTimings(durationSec);
  const activeDuration = timings.duration;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [showSafeGuides, setShowSafeGuides] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  const playStartWallRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const timeRef = useRef<number>(0);
  const onLandingFrameRef = useRef<boolean>(true);

  const stopAudio = () => {
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
        audioSourceRef.current.disconnect();
      } catch {
        // Ignore already stopped
      }
      audioSourceRef.current = null;
    }
  };

  const startAudioFrom = (offsetSec: number) => {
    stopAudio();
    if (!audioBuffer || isMuted || offsetSec >= Math.min(activeDuration, audioBuffer.duration)) {
      return;
    }
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => undefined);
      }
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = audioBuffer;
      const remaining = Math.max(0.05, Math.min(activeDuration, audioBuffer.duration) - offsetSec);
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.85, now);
      if (remaining > 0.8) {
        gain.gain.setValueAtTime(0.85, now + remaining - 0.8);
      }
      gain.gain.linearRampToValueAtTime(0, now + remaining);

      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0, offsetSec, remaining);
      audioSourceRef.current = src;
    } catch {
      // Audio playback optional if blocked by browser policy
    }
  };

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      stopAudio();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, []);

  // Reset playhead when switching reels — show a settled hook thumbnail, start Play from 0s
  useEffect(() => {
    stopAudio();
    setIsPlaying(false);
    const landing = reel ? Math.min(1.1, Math.max(0.55, timings.hookEnd * 0.45)) : 0;
    onLandingFrameRef.current = true;
    setCurrentTime(landing);
    timeRef.current = landing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reel?.id]);

  // Mute / unmute during active playback
  useEffect(() => {
    if (!isPlaying) return;
    if (isMuted) {
      stopAudio();
    } else {
      startAudioFrom(timeRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMuted]);

  // Store latest render inputs in refs so rAF draws directly with zero React overhead
  const renderInputsRef = useRef({
    reel,
    businessName,
    topic,
    activeDuration,
    timings,
    colors,
    customRefStyle,
    logoImage,
    beatEnvelope,
    showSafeGuides,
  });
  renderInputsRef.current = {
    reel,
    businessName,
    topic,
    activeDuration,
    timings,
    colors,
    customRefStyle,
    logoImage,
    beatEnvelope,
    showSafeGuides,
  };

  const drawFrameAt = (t: number) => {
    const canvas = canvasRef.current;
    const inp = renderInputsRef.current;
    if (!canvas || !inp.reel) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    renderReelFrame(ctx, inp.reel, t, {
      businessName: inp.businessName,
      topic: inp.topic,
      durationSec: inp.activeDuration,
      sceneTimings: inp.timings,
      colors: inp.colors,
      customRefStyle: inp.customRefStyle,
      logoImage: inp.logoImage,
      beatEnergy: getBeatAtTime(inp.beatEnvelope, t),
      showSafeGuides: inp.showSafeGuides,
    });
  };

  // Redraw once when fonts finish loading on mount
  useEffect(() => {
    let active = true;
    if (document.fonts?.ready) {
      document.fonts.ready
        .then(() => {
          if (active) drawFrameAt(timeRef.current);
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draw paused/scrubbed frame whenever inputs change (not during active rAF loop)
  useEffect(() => {
    if (!reel) return;
    if (!isPlaying) {
      drawFrameAt(timeRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reel, currentTime, isPlaying, businessName, topic, activeDuration, timings, colors, customRefStyle, logoImage, beatEnvelope, showSafeGuides]);

  // Ultra-fluid direct-to-canvas animation loop (UI slider updates throttled to ~12fps)
  useEffect(() => {
    if (!isPlaying || !reel) return;
    let rafId = 0;
    let lastUiSync = 0;

    const tick = (now: number) => {
      const elapsed = (now - playStartWallRef.current) / 1000;
      let nextT = playStartOffsetRef.current + elapsed;
      if (nextT >= activeDuration) {
        playStartWallRef.current = now;
        playStartOffsetRef.current = 0;
        nextT = 0;
        startAudioFrom(0);
      }
      timeRef.current = nextT;
      drawFrameAt(nextT);

      if (now - lastUiSync > 80 || nextT === 0) {
        lastUiSync = now;
        setCurrentTime(nextT);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, reel?.id, audioBuffer, isMuted, activeDuration]);

  const handleTogglePlay = () => {
    if (!reel) return;
    if (isPlaying) {
      stopAudio();
      setIsPlaying(false);
    } else {
      const startAt =
        onLandingFrameRef.current || timeRef.current >= activeDuration - 0.1
          ? 0
          : timeRef.current;
      onLandingFrameRef.current = false;
      playStartOffsetRef.current = startAt;
      playStartWallRef.current = performance.now();
      timeRef.current = startAt;
      setCurrentTime(startAt);
      setIsPlaying(true);
      startAudioFrom(startAt);
    }
  };

  const handleRestart = () => {
    if (!reel) return;
    onLandingFrameRef.current = false;
    playStartOffsetRef.current = 0;
    playStartWallRef.current = performance.now();
    timeRef.current = 0;
    setCurrentTime(0);
    if (!isPlaying) {
      setIsPlaying(true);
    }
    startAudioFrom(0);
  };

  const handleSeek = (val: number) => {
    onLandingFrameRef.current = false;
    timeRef.current = val;
    setCurrentTime(val);
    if (isPlaying) {
      playStartOffsetRef.current = val;
      playStartWallRef.current = performance.now();
      startAudioFrom(val);
    }
  };

  const handleCycleStyle = () => {
    if (!reel) return;
    const idx = REEL_STYLES.findIndex((s) => s.id === reel.styleId);
    const next = REEL_STYLES[(idx + 1) % REEL_STYLES.length];
    onCycleStyle(reel.id, next.id);
  };

  const activeSceneLabel = timings.hasDedicatedDetailScene
    ? currentTime < timings.hookEnd
      ? 'Escena 1 · Gancho'
      : currentTime < timings.ideaEnd
        ? 'Escena 2 · Idea'
        : currentTime < timings.detailEnd
          ? 'Escena 3 · Detalle'
          : 'Escena 4 · Cierre'
    : currentTime < timings.hookEnd
      ? 'Escena 1 · Gancho'
      : currentTime < timings.ideaEnd
        ? 'Escena 2 · Idea'
        : 'Escena 3 · Cierre';

  const progressPct = Math.min(100, (currentTime / activeDuration) * 100);
  const styleMeta = reel ? getStyleMeta(reel.styleId) : null;

  return (
    <section className="flex flex-col items-center justify-between gap-4 bg-[#0D1117] border border-[#1E2530] rounded-xl p-4 sm:p-5 lg:h-[calc(100vh-88px)]">
      {/* Top quiet stage bar */}
      <div className="w-full flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
          {reel ? (
            <>
              <span className="font-mono tabular-nums text-slate-200 font-medium">
                Reel {String(reel.index + 1).padStart(2, '0')}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate text-slate-300">{styleMeta?.name}</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline whitespace-nowrap">{activeSceneLabel}</span>
            </>
          ) : (
            <span>Vista previa vertical 9:16</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {reel && (
            <>
              <button
                type="button"
                disabled={isGeneratingVoice || isExportingThis}
                onClick={() => onGenerateVoice(reel)}
                title={hasVoice ? 'Regenerar narración documental' : 'Generar narración documental'}
                className={`h-8 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                  hasVoice
                    ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-300 hover:text-white'
                    : 'bg-[#141923] border-[#232B38] text-slate-300 hover:text-white hover:border-[#FF5C35]'
                }`}
              >
                {isGeneratingVoice ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5C35]" />
                ) : (
                  <Mic className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {isGeneratingVoice ? 'Creando voz…' : hasVoice ? 'Con voz' : 'Generar voz'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenScript(reel)}
                title="Ver y copiar guion publicitario"
                className="h-8 px-2.5 rounded-md bg-[#141923] border border-[#232B38] text-xs font-medium text-slate-300 hover:text-white hover:border-[#FF5C35] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Guion</span>
              </button>
              <button
                type="button"
                onClick={handleCycleStyle}
                title="Cambiar estilo visual"
                className="h-8 px-2.5 rounded-md bg-[#141923] border border-[#232B38] text-xs font-medium text-slate-300 hover:text-white hover:border-slate-500 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Palette className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Estilo</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSafeGuides((v) => !v)}
                title="Mostrar u ocultar zona segura"
                className={`h-8 px-2.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showSafeGuides
                    ? 'bg-[#FF5C35]/15 border-[#FF5C35] text-white'
                    : 'bg-[#141923] border-[#232B38] text-slate-300 hover:text-white hover:border-slate-500'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Guía segura</span>
              </button>
              {audioBuffer && (
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? 'Activar audio' : 'Silenciar audio'}
                  className="h-8 w-8 rounded-md bg-[#141923] border border-[#232B38] text-slate-300 hover:text-white hover:border-slate-500 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Center 9:16 Viewport */}
      <div className="flex-1 w-full flex items-center justify-center min-h-[380px] sm:min-h-[440px] lg:min-h-0">
        {reel ? (
          <div className="relative h-full max-h-[62vh] lg:max-h-[calc(100vh-268px)] aspect-[9/16] rounded-[22px] overflow-hidden border border-[#2A3342] bg-[#090B0E] shadow-2xl shadow-black/70">
            <canvas
              ref={canvasRef}
              width={REEL_WIDTH}
              height={REEL_HEIGHT}
              onClick={handleTogglePlay}
              className="w-full h-full block cursor-pointer"
            />
            {isExportingThis && (
              <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex flex-col items-center justify-center gap-3 p-6 text-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#FF5C35]" />
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-semibold text-white">Exportando video</p>
                  <p className="font-mono tabular-nums text-xs text-slate-300">
                    {Math.round(exportProgressRatio * 100)}%
                  </p>
                </div>
                <div className="w-40 h-1.5 bg-white/15 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#FF5C35] transition-all duration-150"
                    style={{ width: `${Math.round(exportProgressRatio * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="h-full max-h-[58vh] lg:max-h-[calc(100vh-268px)] aspect-[9/16] rounded-[22px] border border-dashed border-[#2A3342] bg-[#090B0E] flex flex-col items-center justify-center gap-4 px-7 text-center">
            {isGenerating ? (
              <>
                <Loader2 className="w-8 h-8 animate-spin text-[#FF5C35]" />
                <div className="flex flex-col gap-1.5">
                  <p className="text-sm font-semibold text-slate-100">
                    Creando tus reels de hoy
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Gemini está redactando ganchos, ideas y cierres sin repetir temas.
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-2xl bg-[#141923] border border-[#232B38] flex items-center justify-center text-slate-400">
                  <Play className="w-5 h-5" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <p className="text-sm font-semibold text-slate-100">
                    Tu vista previa 9:16
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Escribe tu negocio y tema, y pulsa «Generar reels de hoy» para crear los guiones animados.
                  </p>
                </div>
                {canGenerate && (
                  <button
                    type="button"
                    onClick={onGenerateToday}
                    className="h-9 px-4 rounded-lg bg-[#FF5C35] hover:bg-[#ff6d4a] text-[#0B0E14] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Generar reels de hoy
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Bottom timeline & playback controls */}
      <div className="w-full max-w-[440px] flex flex-col gap-2.5">
        {/* Timeline track with scene dividers at 3.4s and 6.8s */}
        <div className="relative flex flex-col gap-1">
          <div className="relative h-5 flex items-center">
            <div className="absolute inset-x-0 h-1 rounded-full bg-[#1F2632] overflow-hidden">
              <div
                className="h-full bg-[#FF5C35]"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {/* Scene markers */}
            <div
              className="absolute top-1.5 w-[2px] h-2 bg-slate-500/80 pointer-events-none"
              style={{ left: `${(timings.hookEnd / activeDuration) * 100}%` }}
            />
            <div
              className="absolute top-1.5 w-[2px] h-2 bg-slate-500/80 pointer-events-none"
              style={{ left: `${(timings.ideaEnd / activeDuration) * 100}%` }}
            />
            {timings.hasDedicatedDetailScene && (
              <div
                className="absolute top-1.5 w-[2px] h-2 bg-slate-500/80 pointer-events-none"
                style={{ left: `${(timings.detailEnd / activeDuration) * 100}%` }}
              />
            )}
            <input
              type="range"
              min={0}
              max={activeDuration}
              step={0.05}
              disabled={!reel}
              value={Math.min(activeDuration, currentTime)}
              aria-label="Posición del reel"
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="studio-slider relative z-10 w-full disabled:opacity-40"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
            <span>{formatTime(currentTime, activeDuration)}</span>
            <span className="font-sans text-[11px] text-slate-500">
              {timings.hasDedicatedDetailScene
                ? 'Gancho · Idea · Detalle · Cierre'
                : 'Gancho · Idea · Cierre'}
            </span>
            <span>{activeDuration.toFixed(1)} s</span>
          </div>
        </div>

        {/* Transport buttons */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!reel}
              onClick={handleTogglePlay}
              className="h-10 px-4 rounded-lg bg-[#F1F5F9] hover:bg-white disabled:opacity-35 disabled:cursor-not-allowed text-[#0B0E14] text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Reproducir</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={!reel}
              onClick={handleRestart}
              aria-label="Reiniciar reproducción"
              className="h-10 w-10 rounded-lg bg-[#141923] border border-[#232B38] hover:border-slate-500 disabled:opacity-35 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={!reel || isExportingThis}
            onClick={() => reel && onDownloadReel(reel)}
            className="h-10 px-4 rounded-lg bg-[#141923] border border-[#232B38] hover:border-[#FF5C35] disabled:opacity-35 disabled:cursor-not-allowed text-slate-200 hover:text-white text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExportingThis ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5C35]" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Descargar</span>
          </button>
        </div>
      </div>
    </section>
  );
};
