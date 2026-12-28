import React, { useRef } from 'react';
import {
  ImagePlus,
  Loader2,
  Mic,
  Music,
  Play,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  COLOR_PRESETS,
  MusicAssetInfo,
  REEL_STYLES,
  ReelColors,
  ReelStyleId,
  StudioConfig,
  StyleSelectionMode,
  VOICE_PRESETS,
} from '../types';
import { DEFAULT_SERVICES_TOPIC } from '../lib/storage';

const STYLE_SWATCHES: Record<ReelStyleId, { bg: string; accent: string }> = {
  grid_motion: { bg: '#F2F2EF', accent: '#1E12A8' },
  editorial_mono: { bg: '#E6E6E8', accent: '#14171D' },
  social_red: { bg: '#0D0E11', accent: '#E11D2E' },
  studio_stage: { bg: '#FAF5EE', accent: '#0F766E' },
  kinetic_zoom: { bg: '#0E0D0B', accent: '#FF4F17' },
  neon_wave: { bg: '#070B1A', accent: '#22D3EE' },
  custom_ref: { bg: '#1B1F2E', accent: '#FF5C35' },
};

interface LeftConfigPanelProps {
  config: StudioConfig;
  logoDataUrl: string | null;
  musicInfo: MusicAssetInfo | null;
  hasReels: boolean;
  isGenerating: boolean;
  isAnalyzingRef: boolean;
  isExporting: boolean;
  onChangeConfig: (patch: Partial<StudioConfig>) => void;
  onApplyStyleMode: (mode: StyleSelectionMode) => void;
  onChangeColors: (colors: ReelColors) => void;
  onUploadLogo: (file: File) => void;
  onRemoveLogo: () => void;
  onUploadMusic: (file: File) => void;
  onRemoveMusic: () => void;
  onAnalyzeReference: (file: File) => void;
  onGenerateToday: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const LeftConfigPanel: React.FC<LeftConfigPanelProps> = ({
  config,
  logoDataUrl,
  musicInfo,
  hasReels,
  isGenerating,
  isAnalyzingRef,
  isExporting,
  onChangeConfig,
  onApplyStyleMode,
  onChangeColors,
  onUploadLogo,
  onRemoveLogo,
  onUploadMusic,
  onRemoveMusic,
  onAnalyzeReference,
  onGenerateToday,
}) => {
  const logoInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);
  const refImageInputRef = useRef<HTMLInputElement>(null);

  const canGenerate =
    config.businessName.trim().length > 0 &&
    (config.topic.trim().length > 0 || config.customHook.trim().length > 0) &&
    !isGenerating;

  return (
    <aside className="flex flex-col gap-5 bg-[#0F1319] border border-[#1E2530] rounded-xl p-5 lg:h-[calc(100vh-88px)] lg:overflow-y-auto">
      <div className="flex flex-col gap-1">
        <h2 className="text-[15px] font-semibold text-slate-100 tracking-tight">
          Configuración de marca
        </h2>
        <p className="text-xs text-slate-400">
          Se guarda automáticamente en este navegador.
        </p>
      </div>

      {/* Nombre del negocio */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="business-name" className="text-xs font-medium text-slate-300">
          Nombre del negocio
        </label>
        <input
          id="business-name"
          type="text"
          maxLength={80}
          value={config.businessName}
          onChange={(e) => onChangeConfig({ businessName: e.target.value })}
          placeholder="Ej. Café Altura"
          className="w-full h-10 px-3 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#FF5C35] transition-colors"
        />
      </div>

      {/* Tema o rubro */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="business-topic" className="text-xs font-medium text-slate-300">
            Servicios y temas
          </label>
          <button
            type="button"
            onClick={() => onChangeConfig({ topic: DEFAULT_SERVICES_TOPIC, customHook: '' })}
            className="text-[11px] text-[#FF5C35] hover:text-[#ff7d5e] underline underline-offset-2 transition-colors cursor-pointer"
          >
            Usar mis servicios
          </button>
        </div>
        <textarea
          id="business-topic"
          rows={3}
          maxLength={280}
          value={config.topic}
          onChange={(e) => onChangeConfig({ topic: e.target.value })}
          placeholder="Ej. Fotografía de bodas, retratos, 15 años y deportiva; edición de video para redes y negocios; marketing digital y manejo de redes"
          className="w-full px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#FF5C35] transition-colors resize-none leading-snug"
        />
        <p className="text-[11px] text-slate-500 leading-snug">
          Cada reel rota automáticamente a un servicio y diálogo distinto.
        </p>
      </div>

      {/* Gancho / tema exacto del usuario */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="custom-hook" className="text-xs font-medium text-slate-300">
            Tu gancho o tema exacto
          </label>
          <span className="text-[11px] text-slate-500">Opcional</span>
        </div>
        <textarea
          id="custom-hook"
          rows={2}
          maxLength={90}
          value={config.customHook}
          onChange={(e) => onChangeConfig({ customHook: e.target.value })}
          placeholder="Déjalo vacío para que cada reel tenga un tema distinto"
          className="w-full px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#FF5C35] transition-colors resize-none leading-snug"
        />
        <p className="text-[11px] text-slate-500 leading-snug">
          Si lo escribes, solo el primer reel usará ese gancho; los demás varían solos.
        </p>
      </div>

      {/* Logo */}
      <div className="flex flex-col gap-2 pt-1 border-t border-[#1C222D]">
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs font-medium text-slate-300">Logo</span>
          <span className="text-[11px] text-slate-500">PNG, JPG o SVG</span>
        </div>
        <input
          ref={logoInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadLogo(file);
            e.target.value = '';
          }}
        />
        {logoDataUrl ? (
          <div className="flex items-center gap-3 p-2.5 rounded-lg bg-[#090B0E] border border-[#232B38]">
            <div className="w-11 h-11 rounded-full bg-[#151A24] border border-[#2A3342] flex items-center justify-center overflow-hidden shrink-0">
              <img
                src={logoDataUrl}
                alt="Logo del negocio"
                className="w-full h-full object-contain p-1"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-slate-200 truncate">Logo cargado</p>
              <p className="text-[11px] text-slate-400">Visible en escena de cierre</p>
            </div>
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white rounded-md hover:bg-[#1A202B] transition-colors whitespace-nowrap shrink-0"
            >
              Cambiar
            </button>
            <button
              type="button"
              onClick={onRemoveLogo}
              aria-label="Quitar logo"
              className="p-1.5 text-slate-400 hover:text-red-400 rounded-md hover:bg-red-500/10 transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => logoInputRef.current?.click()}
            className="flex items-center justify-center gap-2 h-11 px-3 rounded-lg bg-[#090B0E] border border-dashed border-[#2C3545] text-xs font-medium text-slate-300 hover:border-[#FF5C35] hover:text-white transition-colors"
          >
            <ImagePlus className="w-4 h-4 text-slate-400" />
            <span>Subir imagen de logo</span>
          </button>
        )}
      </div>

      {/* Colores */}
      <div className="flex flex-col gap-2.5 pt-2 border-t border-[#1C222D]">
        <span className="text-xs font-medium text-slate-300">Colores del reel</span>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 cursor-pointer">
            <input
              type="color"
              value={config.colors.primary}
              onChange={(e) =>
                onChangeColors({ ...config.colors, primary: e.target.value })
              }
              className="color-swatch w-full h-8 rounded-md"
            />
            <span className="text-[11px] text-slate-400">Principal</span>
          </label>
          <label className="flex flex-col gap-1 cursor-pointer">
            <input
              type="color"
              value={config.colors.secondary}
              onChange={(e) =>
                onChangeColors({ ...config.colors, secondary: e.target.value })
              }
              className="color-swatch w-full h-8 rounded-md"
            />
            <span className="text-[11px] text-slate-400">Acento</span>
          </label>
          <label className="flex flex-col gap-1 cursor-pointer">
            <input
              type="color"
              value={config.colors.background}
              onChange={(e) =>
                onChangeColors({ ...config.colors, background: e.target.value })
              }
              className="color-swatch w-full h-8 rounded-md"
            />
            <span className="text-[11px] text-slate-400">Fondo</span>
          </label>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {COLOR_PRESETS.map((preset) => {
            const active =
              preset.colors.primary.toLowerCase() === config.colors.primary.toLowerCase() &&
              preset.colors.background.toLowerCase() === config.colors.background.toLowerCase();
            return (
              <button
                key={preset.name}
                type="button"
                title={preset.name}
                onClick={() => onChangeColors(preset.colors)}
                className={`flex items-center justify-center gap-0.5 h-7 rounded-md border transition-colors ${
                  active
                    ? 'border-[#FF5C35] bg-[#181D27]'
                    : 'border-[#232B38] bg-[#090B0E] hover:border-slate-500'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: preset.colors.primary }}
                />
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: preset.colors.secondary }}
                />
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/15"
                  style={{ backgroundColor: preset.colors.background }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Música MP3 */}
      <div className="flex flex-col gap-2 pt-2 border-t border-[#1C222D]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">Música de fondo</span>
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            MP3 · Primeros {config.durationSec} s
          </span>
        </div>
        <input
          ref={musicInputRef}
          type="file"
          accept="audio/mpeg,audio/mp3,audio/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadMusic(file);
            e.target.value = '';
          }}
        />
        {musicInfo ? (
          <div className="flex items-center gap-2.5 p-2.5 rounded-lg bg-[#090B0E] border border-[#232B38]">
            <Music className="w-4 h-4 text-[#FF5C35] shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-slate-200 truncate">{musicInfo.name}</p>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                {formatDuration(musicInfo.durationSec)} · Se recorta a 0:{String(config.durationSec).padStart(2, '0')}
              </p>
            </div>
            <button
              type="button"
              onClick={onRemoveMusic}
              aria-label="Quitar música"
              className="p-1.5 text-slate-400 hover:text-red-400 rounded-md hover:bg-red-500/10 transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => musicInputRef.current?.click()}
            className="flex items-center justify-center gap-2 h-11 px-3 rounded-lg bg-[#090B0E] border border-dashed border-[#2C3545] text-xs font-medium text-slate-300 hover:border-[#FF5C35] hover:text-white transition-colors"
          >
            <Upload className="w-4 h-4 text-slate-400" />
            <span>Subir pista MP3 (opcional)</span>
          </button>
        )}
      </div>

      {/* Voz Documental */}
      <div className="flex flex-col gap-2.5 pt-2 border-t border-[#1C222D]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5 text-[#FF5C35]" />
            <span>Voz documental</span>
          </span>
          <span className="text-[11px] text-slate-500">Estilo Netflix</span>
        </div>

        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={config.enableVoice}
            onChange={(e) => onChangeConfig({ enableVoice: e.target.checked })}
            className="mt-0.5 w-4 h-4 rounded accent-[#FF5C35] bg-[#090B0E] border-[#2C3545] cursor-pointer"
          />
          <span className="flex flex-col">
            <span className="text-xs font-medium text-slate-200">
              Narrar reels con voz automática
            </span>
            <span className="text-[11px] text-slate-400 leading-snug">
              Baja sola el volumen de la música mientras habla.
            </span>
          </span>
        </label>

        <div className="grid grid-cols-3 gap-1.5">
          {VOICE_PRESETS.map((preset) => {
            const active = config.voicePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.desc}
                onClick={() => onChangeConfig({ voicePreset: preset.id })}
                className={`h-8 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#FF5C35]/15 border-[#FF5C35] text-white'
                    : 'bg-[#090B0E] border-[#232B38] text-slate-400 hover:text-slate-200 hover:border-slate-500'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <label className="flex items-start gap-2.5 cursor-pointer select-none pt-1">
          <input
            type="checkbox"
            checked={config.enableSfx}
            onChange={(e) => onChangeConfig({ enableSfx: e.target.checked })}
            className="mt-0.5 w-4 h-4 rounded accent-[#FF5C35] bg-[#090B0E] border-[#2C3545] cursor-pointer"
          />
          <span className="flex flex-col">
            <span className="text-xs font-medium text-slate-200">
              Sonidos de corte (SFX)
            </span>
            <span className="text-[11px] text-slate-400 leading-snug">
              Whoosh en cortes, pops y remate al cierre.
            </span>
          </span>
        </label>
      </div>

      {/* Duración, cantidad y automatización */}
      <div className="flex flex-col gap-3 pt-2 border-t border-[#1C222D]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">Duración del reel</span>
          <span className="font-mono tabular-nums text-xs font-semibold text-slate-100">
            {config.durationSec} s
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {([10, 15, 20, 25, 30] as const).map((sec) => {
            const active = config.durationSec === sec;
            return (
              <button
                key={sec}
                type="button"
                onClick={() => onChangeConfig({ durationSec: sec })}
                className={`h-8 rounded-md text-[11px] font-mono tabular-nums font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FF5C35]/15 border-[#FF5C35] text-white'
                    : 'bg-[#090B0E] border-[#232B38] text-slate-400 hover:text-slate-200 hover:border-slate-500'
                }`}
              >
                {sec}s
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-1">
          <label htmlFor="reel-count" className="text-xs font-medium text-slate-300">
            Cantidad de reels
          </label>
          <span className="font-mono tabular-nums text-xs font-semibold text-slate-100">
            {config.reelCount}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {[1, 3, 5, 7, 10].map((val) => {
            const active = config.reelCount === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => onChangeConfig({ reelCount: val })}
                className={`flex-1 h-8 rounded-md text-xs font-mono tabular-nums font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FF5C35]/15 border-[#FF5C35] text-white'
                    : 'bg-[#090B0E] border-[#232B38] text-slate-400 hover:text-slate-200 hover:border-slate-500'
                }`}
              >
                {val}
              </button>
            );
          })}
        </div>

        {/* Selector de los 6 estilos de referencia + referencia propia */}
        <div className="flex flex-col gap-2 pt-2 border-t border-[#1C222D]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-300">
              Estilo visual (6 + tu referencia)
            </span>
            {hasReels && (
              <button
                type="button"
                onClick={() => onApplyStyleMode(config.styleMode)}
                className="text-[11px] text-[#FF5C35] hover:text-[#ff7d5e] underline underline-offset-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                Aplicar a la cola
              </button>
            )}
          </div>

          <input
            ref={refImageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onAnalyzeReference(file);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={isAnalyzingRef}
            onClick={() => refImageInputRef.current?.click()}
            className="w-full p-2.5 rounded-lg bg-[#141923] border border-dashed border-[#FF5C35]/60 hover:border-[#FF5C35] disabled:opacity-60 text-left flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <span className="w-7 h-7 rounded-md bg-[#FF5C35]/15 text-[#FF5C35] shrink-0 flex items-center justify-center">
              {isAnalyzingRef ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
            </span>
            <span className="flex flex-col min-w-0">
              <span className="text-xs font-semibold text-white leading-tight truncate">
                {isAnalyzingRef ? 'Analizando tu referencia…' : 'Copiar mi referencia visual'}
              </span>
              <span className="text-[10px] text-slate-400 leading-tight truncate mt-0.5">
                Sube una captura (PNG/JPG) para copiar paleta, fondo y cortes
              </span>
            </span>
          </button>

          {config.customRefStyle && (
            <div className="p-2 rounded-lg bg-[#090B0E] border border-[#232B38] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex items-center -space-x-1 shrink-0">
                  {[
                    config.customRefStyle.bgA,
                    config.customRefStyle.primary,
                    config.customRefStyle.secondary,
                    config.customRefStyle.accent,
                  ].map((hex, i) => (
                    <span
                      key={`${hex}-${i}`}
                      className="w-3.5 h-3.5 rounded-full border border-white/20"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <span className="text-[11px] font-medium text-slate-200 truncate">
                  {config.customRefStyle.name}
                </span>
              </div>
              <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                {config.customRefStyle.transition}
              </span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            {REEL_STYLES.map((style) => {
              const active = config.styleMode === style.id;
              const swatch =
                style.id === 'custom_ref' && config.customRefStyle
                  ? { bg: config.customRefStyle.bgA, accent: config.customRefStyle.primary }
                  : STYLE_SWATCHES[style.id];
              return (
                <button
                  key={style.id}
                  type="button"
                  title={style.shortDesc}
                  onClick={() => onApplyStyleMode(style.id)}
                  className={`w-full p-2.5 rounded-lg border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FF5C35]/15 border-[#FF5C35] text-white'
                      : 'bg-[#090B0E] border-[#232B38] text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <span
                    className="w-7 h-7 rounded-md border border-white/15 shrink-0 flex items-center justify-center"
                    style={{ backgroundColor: swatch.bg }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: swatch.accent }}
                    />
                  </span>
                  <span className="flex flex-col min-w-0">
                    <span className="text-xs font-semibold leading-tight truncate">
                      {style.id === 'custom_ref' && config.customRefStyle
                        ? `Mi Ref: ${config.customRefStyle.name}`
                        : style.name}
                    </span>
                    <span className="text-[10px] text-slate-400 leading-tight truncate mt-0.5">
                      {style.shortDesc}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onApplyStyleMode('rotate')}
            className={`w-full h-9 px-3 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
              config.styleMode === 'rotate'
                ? 'bg-[#FF5C35]/15 border-[#FF5C35] text-white'
                : 'bg-[#090B0E] border-[#232B38] text-slate-300 hover:border-slate-500'
            }`}
          >
            <span>Alternar entre las 6 referencias</span>
            <span className="font-mono tabular-nums text-[10px] text-slate-400">6/6</span>
          </button>
        </div>

        <label className="flex items-start gap-2.5 cursor-pointer pt-1 select-none">
          <input
            type="checkbox"
            checked={config.autoGenerateDaily}
            onChange={(e) => onChangeConfig({ autoGenerateDaily: e.target.checked })}
            className="mt-0.5 w-4 h-4 rounded accent-[#FF5C35] bg-[#090B0E] border-[#2C3545] cursor-pointer"
          />
          <span className="flex flex-col">
            <span className="text-xs font-medium text-slate-200">
              Generar automáticamente al abrir
            </span>
            <span className="text-[11px] text-slate-400 leading-snug">
              Solo una vez por día cuando haya negocio y tema.
            </span>
          </span>
        </label>
      </div>

      {/* Botón principal grande */}
      <div className="mt-auto pt-3">
        <button
          type="button"
          onClick={onGenerateToday}
          disabled={!canGenerate || isExporting}
          className="w-full h-12 rounded-xl bg-[#FF5C35] hover:bg-[#ff6d4a] active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed text-[#0B0E14] font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#FF5C35]/15 cursor-pointer"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Escribiendo guiones…</span>
            </>
          ) : (
            <>
              <Wand2 className="w-4 h-4" />
              <span>Generar reels de hoy</span>
            </>
          )}
        </button>
        {!config.businessName.trim() || (!config.topic.trim() && !config.customHook.trim()) ? (
          <p className="text-[11px] text-slate-500 text-center mt-2">
            Escribe el negocio y un tema o gancho para empezar.
          </p>
        ) : (
          <p className="text-[11px] text-slate-500 text-center mt-2 flex items-center justify-center gap-1.5 font-mono tabular-nums">
            <Play className="w-2.5 h-2.5 fill-current" />
            <span>1080×1920 · 30 fps · {config.durationSec} s</span>
          </p>
        )}
      </div>
    </aside>
  );
};
