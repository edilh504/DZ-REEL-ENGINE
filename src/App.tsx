import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Wand2,
  X,
} from 'lucide-react';
import {
  ALL_ROTATING_STYLES,
  AdScript,
  BatchExportProgress,
  CustomReferenceStyle,
  ExportFormat,
  HistoryEntry,
  IconTheme,
  MusicAssetInfo,
  REEL_STYLES,
  ReelColors,
  ReelItem,
  ReelStyleId,
  StudioConfig,
  StyleSelectionMode,
  getTodayISO,
  resolveReelTimings,
} from './types';
import {
  DEFAULT_CONFIG,
  loadConfig,
  loadHistory,
  loadLogoDataUrl,
  loadMusicAsset,
  loadQueue,
  loadVoiceBlob,
  saveConfig,
  saveHistory,
  saveLogoDataUrl,
  saveMusicAsset,
  saveQueue,
  saveVoiceBlob,
  deleteVoiceBlob,
} from './lib/storage';
import {
  DecodedMusicData,
  NarrationSegment,
  base64ToBlob,
  computeBeatEnvelope,
  decodeMusicBlob,
  detectVoiceSceneTimings,
  mixVoiceAndMusic,
} from './lib/audioUtils';
import {
  buildReelFilename,
  detectExportCapabilities,
  exportSingleReel,
  packageReelsZip,
  triggerBlobDownload,
} from './lib/videoExporter';
import { LeftConfigPanel } from './components/LeftConfigPanel';
import { PreviewStage } from './components/PreviewStage';
import { ReelQueuePanel } from './components/ReelQueuePanel';
import { EditReelModal } from './components/EditReelModal';
import { HistoryView } from './components/HistoryView';
import { CustomScriptPayload, ScriptsView } from './components/ScriptsView';
import { preloadSocialRedAssets } from './lib/socialRedRenderer';
import { preloadVisualAssets3D } from './lib/visualAssets3D';

interface NoticeBanner {
  type: 'info' | 'warning' | 'error' | 'success';
  message: string;
}

type AppTab = 'studio' | 'scripts' | 'history';
type MobileSection = 'config' | 'preview' | 'queue';

interface ApiReelScript {
  title: string;
  hook: string;
  idea: string;
  detail?: string;
  cta: string;
  keywords?: string[];
  iconTheme: IconTheme;
  adScript?: AdScript;
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildCacheKey(
  reel: ReelItem,
  config: StudioConfig,
  logoSig: string,
  musicSig: string,
): string {
  return JSON.stringify([
    reel.title,
    reel.hook,
    reel.idea,
    reel.detail ?? '',
    reel.cta,
    reel.keywords ?? [],
    reel.accentPaletteIndex ?? 0,
    reel.iconTheme,
    reel.styleId,
    reel.seed,
    reel.voicePresetUsed ?? '',
    reel.voiceDurationSec ?? 0,
    reel.voiceLeadOffset ?? 0,
    reel.voicePlaybackRate ?? 1,
    reel.voiceSceneTimings?.hookEnd ?? 0,
    reel.voiceSceneTimings?.ideaEnd ?? 0,
    reel.voiceSceneTimings?.detailEnd ?? 0,
    config.durationSec,
    config.businessName,
    config.topic,
    config.colors.primary,
    config.colors.secondary,
    config.colors.background,
    config.enableSfx,
    config.customRefStyle?.name ?? '',
    config.customRefStyle?.bgA ?? '',
    config.customRefStyle?.primary ?? '',
    logoSig,
    musicSig,
  ]);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen del logo.'));
    img.src = src;
  });
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [config, setConfig] = useState<StudioConfig>(DEFAULT_CONFIG);
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [selectedReelId, setSelectedReelId] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [logoImage, setLogoImage] = useState<HTMLImageElement | null>(null);
  const [musicInfo, setMusicInfo] = useState<MusicAssetInfo | null>(null);
  const [decodedMusic, setDecodedMusic] = useState<DecodedMusicData | null>(null);
  const [voiceBuffers, setVoiceBuffers] = useState<Record<string, AudioBuffer>>({});
  const [previewMixedAudio, setPreviewMixedAudio] = useState<{
    audioBuffer: AudioBuffer | null;
    beatEnvelope: number[] | null;
  }>({ audioBuffer: null, beatEnvelope: null });

  const [preferredFormat, setPreferredFormat] = useState<ExportFormat>('mp4');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAnalyzingRef, setIsAnalyzingRef] = useState(false);
  const [editingReel, setEditingReel] = useState<ReelItem | null>(null);
  const [batchProgress, setBatchProgress] = useState<BatchExportProgress | null>(null);
  const [singleExportProgress, setSingleExportProgress] = useState<{
    reelId: string;
    ratio: number;
  } | null>(null);

  const [notice, setNotice] = useState<NoticeBanner | null>(null);
  const [appTab, setAppTab] = useState<AppTab>('studio');
  const [highlightedScriptId, setHighlightedScriptId] = useState<string | null>(null);
  const [mobileSection, setMobileSection] = useState<MobileSection>('preview');

  const exportAbortRef = useRef<AbortController | null>(null);
  const exportedCacheRef = useRef<Map<string, { key: string; blob: Blob; format: ExportFormat }>>(
    new Map(),
  );
  const autoGenAttemptedRef = useRef(false);

  const logoSig = logoDataUrl ? `${logoDataUrl.length}-${logoDataUrl.slice(-16)}` : 'none';
  const musicSig = musicInfo ? `${musicInfo.name}-${musicInfo.sizeBytes}` : 'none';

  // Hydrate persisted state from localStorage + IndexedDB on first mount
  useEffect(() => {
    let active = true;
    const loadedConfig = loadConfig();
    const loadedQueue = loadQueue();
    const loadedHistory = loadHistory();

    setConfig(loadedConfig);
    setHistory(loadedHistory);

    if (loadedQueue && loadedQueue.reels.length > 0) {
      setReels(loadedQueue.reels);
      setSelectedReelId(loadedQueue.reels[0].id);
    }

    Promise.all([
      detectExportCapabilities(),
      loadLogoDataUrl(),
      loadMusicAsset(),
      preloadSocialRedAssets(),
      preloadVisualAssets3D(),
    ])
      .then(async ([caps, savedLogo, savedMusic]) => {
        if (!active) return;
        setPreferredFormat(caps.preferredFormat);

        if (savedLogo) {
          setLogoDataUrl(savedLogo);
          try {
            const img = await loadImageElement(savedLogo);
            if (active) setLogoImage(img);
          } catch {
            // Keep clean monogram fallback
          }
        }

        if (savedMusic) {
          try {
            const decoded = await decodeMusicBlob(savedMusic.blob);
            if (active) {
              setDecodedMusic(decoded);
              setMusicInfo({
                name: savedMusic.name,
                sizeBytes: savedMusic.sizeBytes,
                durationSec: decoded.durationSec,
              });
            }
          } catch {
            // Ignore unreadable audio file
          }
        }

        if (loadedQueue && loadedQueue.reels.length > 0) {
          const restoredVoices: Record<string, AudioBuffer> = {};
          const alignedUpdates: Record<string, ReturnType<typeof detectVoiceSceneTimings>> = {};
          for (const r of loadedQueue.reels) {
            if (r.voiceStatus === 'ready') {
              const vBlob = await loadVoiceBlob(r.id);
              if (vBlob) {
                try {
                  const decodedV = await decodeMusicBlob(vBlob);
                  restoredVoices[r.id] = decodedV.audioBuffer;
                  if (!r.voiceSceneTimings) {
                    const dur = r.durationSec ?? loadedConfig.durationSec;
                    const includeDetail = dur >= 13.5 && Boolean(r.detail && r.detail !== r.idea);
                    const segs: NarrationSegment[] = [
                      ...(r.hook ? [{ key: 'hook' as const, text: r.hook }] : []),
                      ...(r.idea ? [{ key: 'idea' as const, text: r.idea }] : []),
                      ...(includeDetail ? [{ key: 'detail' as const, text: r.detail! }] : []),
                      ...(r.cta ? [{ key: 'cta' as const, text: r.cta }] : []),
                    ];
                    alignedUpdates[r.id] = detectVoiceSceneTimings(decodedV.audioBuffer, segs, dur);
                  }
                } catch {
                  // Skip unreadable voice blob
                }
              }
            }
          }
          if (active && Object.keys(restoredVoices).length > 0) {
            setVoiceBuffers(restoredVoices);
          }
          if (active && Object.keys(alignedUpdates).length > 0) {
            setReels((prev) =>
              prev.map((r) => {
                const align = alignedUpdates[r.id];
                if (!align) return r;
                return {
                  ...r,
                  voiceLeadOffset: align.voiceLeadOffset,
                  voicePlaybackRate: align.voicePlaybackRate,
                  voiceSceneTimings: align.sceneTimings,
                };
              }),
            );
          }
        }
      })
      .finally(() => {
        if (active) setHydrated(true);
      });

    return () => {
      active = false;
    };
  }, []);

  // Persist config changes
  useEffect(() => {
    if (!hydrated) return;
    saveConfig(config);
  }, [config, hydrated]);

  // Persist queue changes
  useEffect(() => {
    if (!hydrated) return;
    saveQueue(reels, getTodayISO());
  }, [reels, hydrated]);

  // Persist history changes
  useEffect(() => {
    if (!hydrated) return;
    saveHistory(history);
  }, [history, hydrated]);

  const showNotice = useCallback((type: NoticeBanner['type'], message: string) => {
    setNotice({ type, message });
  }, []);

  const selectedReel = reels.find((r) => r.id === selectedReelId) ?? reels[0] ?? null;

  // Build live mixed preview audio (documentary voiceover + ducked background music + optional cut SFX)
  useEffect(() => {
    let active = true;
    const voiceBuf = selectedReel ? voiceBuffers[selectedReel.id] ?? null : null;
    const musicBuf = decodedMusic?.audioBuffer ?? null;
    const reelTimings = selectedReel ? resolveReelTimings(selectedReel, config.durationSec) : null;
    const sfxTimes =
      config.enableSfx && reelTimings
        ? [
            reelTimings.hookEnd,
            reelTimings.ideaEnd,
            ...(reelTimings.hasDedicatedDetailScene ? [reelTimings.detailEnd] : []),
          ]
        : undefined;

    if (!voiceBuf && !musicBuf && (!sfxTimes || sfxTimes.length === 0)) {
      setPreviewMixedAudio({ audioBuffer: null, beatEnvelope: null });
      return;
    }

    if (!voiceBuf && musicBuf && (!sfxTimes || sfxTimes.length === 0)) {
      setPreviewMixedAudio({
        audioBuffer: musicBuf,
        beatEnvelope: decodedMusic?.beatEnvelope ?? null,
      });
      return;
    }

    mixVoiceAndMusic(
      voiceBuf,
      musicBuf,
      config.durationSec,
      selectedReel?.voiceLeadOffset ?? 0,
      selectedReel?.voicePlaybackRate ?? 1,
      sfxTimes,
    )
      .then((mixed) => {
        if (!active) return;
        setPreviewMixedAudio({
          audioBuffer: mixed,
          beatEnvelope: mixed ? computeBeatEnvelope(mixed) : decodedMusic?.beatEnvelope ?? null,
        });
      })
      .catch(() => {
        if (!active) return;
        setPreviewMixedAudio({
          audioBuffer: voiceBuf ?? musicBuf,
          beatEnvelope: decodedMusic?.beatEnvelope ?? null,
        });
      });

    return () => {
      active = false;
    };
  }, [
    selectedReel?.id,
    selectedReel?.voiceLeadOffset,
    selectedReel?.voicePlaybackRate,
    selectedReel?.voiceSceneTimings,
    voiceBuffers,
    decodedMusic,
    config.durationSec,
    config.enableSfx,
  ]);

  const handleGenerateVoice = useCallback(
    async (reel: ReelItem, presetOverride?: StudioConfig['voicePreset'], silent = false) => {
      const voicePreset = presetOverride ?? config.voicePreset;
      setReels((prev) =>
        prev.map((r) =>
          r.id === reel.id ? { ...r, voiceStatus: 'generating' } : r,
        ),
      );

      try {
        const res = await fetch('/api/generate-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hook: reel.hook,
            idea: reel.idea,
            detail: reel.detail,
            cta: reel.cta,
            customNarration: reel.adScript?.voiceOver,
            voicePreset,
            durationSec: reel.durationSec ?? config.durationSec,
          }),
        });

        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload?.error || 'No se pudo generar la voz documental.');
        }

        const audioBase64 = typeof payload?.audioBase64 === 'string' ? payload.audioBase64 : '';
        if (!audioBase64) {
          throw new Error('No se recibió el audio de la voz.');
        }

        const blob = base64ToBlob(audioBase64, payload?.mimeType || 'audio/wav');
        const decoded = await decodeMusicBlob(blob);
        const reelDur = reel.durationSec ?? config.durationSec;

        const apiSegments = Array.isArray(payload?.segments)
          ? (payload.segments as NarrationSegment[])
          : ([
              ...(reel.hook ? [{ key: 'hook' as const, text: reel.hook }] : []),
              ...(reel.idea ? [{ key: 'idea' as const, text: reel.idea }] : []),
              ...(reelDur >= 13.5 && reel.detail && reel.detail !== reel.idea
                ? [{ key: 'detail' as const, text: reel.detail }]
                : []),
              ...(reel.cta ? [{ key: 'cta' as const, text: reel.cta }] : []),
            ] as NarrationSegment[]);

        const alignment = detectVoiceSceneTimings(decoded.audioBuffer, apiSegments, reelDur);

        await saveVoiceBlob(reel.id, blob);
        exportedCacheRef.current.delete(reel.id);

        setVoiceBuffers((prev) => ({ ...prev, [reel.id]: decoded.audioBuffer }));
        setReels((prev) =>
          prev.map((r) =>
            r.id === reel.id
              ? {
                  ...r,
                  voiceStatus: 'ready',
                  voicePresetUsed: voicePreset,
                  voiceDurationSec: decoded.durationSec,
                  voiceLeadOffset: alignment.voiceLeadOffset,
                  voicePlaybackRate: alignment.voicePlaybackRate,
                  voiceSceneTimings: alignment.sceneTimings,
                  status: r.status === 'exported' ? 'ready' : r.status,
                }
              : r,
          ),
        );

        if (!silent) {
          showNotice(
            'success',
            `Voz documental lista para el Reel ${String(reel.index + 1).padStart(2, '0')}.`,
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al generar la voz documental.';
        setReels((prev) =>
          prev.map((r) =>
            r.id === reel.id ? { ...r, voiceStatus: 'error' } : r,
          ),
        );
        if (!silent) {
          showNotice('error', msg);
        }
      }
    },
    [config.voicePreset, config.durationSec, showNotice],
  );

  const handleChangeConfig = (patch: Partial<StudioConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleChangeColors = (colors: ReelColors) => {
    setConfig((prev) => ({ ...prev, colors }));
  };

  const handleUploadLogo = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      showNotice('error', 'Selecciona una imagen válida (PNG, JPG, WebP o SVG) para el logo.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      showNotice('error', 'El logo es demasiado pesado. Usa una imagen menor a 4 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!dataUrl) return;
      try {
        const img = await loadImageElement(dataUrl);
        setLogoDataUrl(dataUrl);
        setLogoImage(img);
        await saveLogoDataUrl(dataUrl);
        showNotice('success', 'Logo actualizado y guardado en este navegador.');
      } catch {
        showNotice('error', 'No se pudo cargar la imagen seleccionada.');
      }
    };
    reader.onerror = () => {
      showNotice('error', 'No se pudo leer el archivo del logo.');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = async () => {
    setLogoDataUrl(null);
    setLogoImage(null);
    await saveLogoDataUrl(null);
    showNotice('info', 'Logo quitado. Se mostrará un monograma en la escena de cierre.');
  };

  const handleUploadMusic = async (file: File) => {
    if (!file.type.startsWith('audio/') && !file.name.toLowerCase().endsWith('.mp3')) {
      showNotice('error', 'Selecciona un archivo de audio MP3 válido.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showNotice('error', 'El archivo de audio supera los 15 MB. Prueba con una pista más corta.');
      return;
    }

    try {
      const decoded = await decodeMusicBlob(file);
      setDecodedMusic(decoded);
      const info: MusicAssetInfo = {
        name: file.name,
        sizeBytes: file.size,
        durationSec: decoded.durationSec,
      };
      setMusicInfo(info);
      await saveMusicAsset({
        blob: file,
        name: file.name,
        sizeBytes: file.size,
        durationSec: decoded.durationSec,
      });
      showNotice(
        'success',
        `Música cargada. Se usarán los primeros ${config.durationSec} segundos con cierre suave.`,
      );
    } catch {
      showNotice('error', 'No se pudo leer la pista de audio. Verifica que sea un MP3 válido.');
    }
  };

  const handleRemoveMusic = async () => {
    setDecodedMusic(null);
    setMusicInfo(null);
    await saveMusicAsset(null);
    showNotice('info', 'Música de fondo quitada.');
  };

  const handleAnalyzeReference = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      showNotice('error', 'Sube una imagen PNG, JPG o WebP de tu referencia visual.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      showNotice('error', 'La imagen de referencia supera los 6 MB. Usa una captura más ligera.');
      return;
    }

    setIsAnalyzingRef(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('No se pudo leer la imagen.'));
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/analyze-reference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: dataUrl }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.style) {
        throw new Error(payload?.error || 'No se pudo analizar la referencia visual.');
      }

      const extracted = payload.style as CustomReferenceStyle;
      exportedCacheRef.current.clear();
      setConfig((prev) => ({
        ...prev,
        customRefStyle: extracted,
        styleMode: 'custom_ref',
        lockReferenceStyle: false,
      }));
      if (reels.length > 0) {
        setReels((prev) =>
          prev.map((r) => ({
            ...r,
            styleId: 'custom_ref',
            status: r.status === 'exported' ? 'ready' : r.status,
            exportedFormat: undefined,
          })),
        );
      }
      showNotice(
        'success',
        `Referencia aplicada: «${extracted.name}» (${extracted.layout} · corte ${extracted.transition}).`,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo copiar la referencia visual.';
      showNotice('error', msg);
    } finally {
      setIsAnalyzingRef(false);
    }
  };

  const handleGenerateToday = useCallback(
    async (isAuto = false) => {
      const businessName = config.businessName.trim();
      const topic = config.topic.trim();
      const customHook = config.customHook.trim();
      if (!businessName || (!topic && !customHook)) {
        if (!isAuto) {
          showNotice(
            'warning',
            'Escribe el nombre del negocio y un tema o gancho antes de generar.',
          );
        }
        return;
      }

      setIsGenerating(true);
      setNotice(null);
      setAppTab('studio');
      if (!isAuto) {
        setMobileSection('preview');
      }

      const previousHooks = [
        ...reels.map((r) => r.hook),
        ...history.map((h) => h.hook),
      ].slice(0, 40);
      const avoidTitles = [
        ...reels.map((r) => r.title),
        ...history.map((h) => h.title),
      ].slice(0, 40);
      const previousCtas = [
        ...reels.map((r) => r.cta),
        ...history.map((h) => h.cta),
      ].slice(0, 30);

      try {
        const res = await fetch('/api/generate-reels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            businessName,
            topic,
            customHook,
            durationSec: config.durationSec,
            count: config.reelCount,
            previousHooks,
            avoidTitles,
            previousCtas,
          }),
        });

        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload?.error || 'No se pudieron generar los reels de hoy.');
        }

        const scripts = (Array.isArray(payload?.reels) ? payload.reels : []) as ApiReelScript[];
        if (scripts.length === 0) {
          throw new Error('Gemini no devolvió guiones válidos. Inténtalo de nuevo.');
        }

        const today = getTodayISO();
        const nowIso = new Date().toISOString();
        const newReels: ReelItem[] = scripts.map((script, idx) => ({
          id: makeId(),
          index: idx,
          title: script.title,
          hook: script.hook,
          idea: script.idea,
          detail: script.detail || script.idea,
          cta: script.cta,
          keywords:
            Array.isArray(script.keywords) && script.keywords.length === 3
              ? script.keywords
              : ['Paso claro', 'Punto clave', 'Resultado'],
          accentPaletteIndex: idx,
          iconTheme: script.iconTheme,
          styleId:
            config.styleMode === 'rotate'
              ? ALL_ROTATING_STYLES[idx % ALL_ROTATING_STYLES.length] ?? REEL_STYLES[0].id
              : config.styleMode,
          adScript: script.adScript,
          seed: Math.floor(Math.random() * 100000) + idx * 137 + 11,
          durationSec: config.durationSec,
          status: 'ready',
          createdAt: nowIso,
        }));

        const newHistoryEntries: HistoryEntry[] = newReels.map((r) => ({
          id: r.id,
          date: today,
          createdAt: nowIso,
          businessName,
          topic: topic || customHook,
          title: r.title,
          hook: r.hook,
          idea: r.idea,
          cta: r.cta,
        }));

        exportedCacheRef.current.clear();
        setReels(newReels);
        setSelectedReelId(newReels[0]?.id ?? null);
        setHistory((prev) => [...newHistoryEntries, ...prev].slice(0, 150));
        setConfig((prev) => ({ ...prev, lastAutoGenDate: today }));

        showNotice(
          'success',
          isAuto
            ? `Se generaron automáticamente ${newReels.length} reels para hoy.`
            : config.enableVoice
              ? `${newReels.length} ${newReels.length === 1 ? 'reel listo' : 'reels listos'}. Generando voz documental…`
              : `${newReels.length} ${newReels.length === 1 ? 'reel listo' : 'reels listos'} de ${config.durationSec} s.`,
        );

        // Auto-generate cinematic documentary voiceovers sequentially when enabled
        if (config.enableVoice) {
          void (async () => {
            for (const nr of newReels) {
              await handleGenerateVoice(nr, config.voicePreset, true);
            }
          })();
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Ocurrió un error al generar los guiones. Inténtalo nuevamente.';
        showNotice('error', msg);
      } finally {
        setIsGenerating(false);
      }
    },
    [
      config.businessName,
      config.topic,
      config.customHook,
      config.durationSec,
      config.reelCount,
      config.styleMode,
      config.enableVoice,
      config.voicePreset,
      handleGenerateVoice,
      reels,
      history,
      showNotice,
    ],
  );

  // Auto-generate once per day on open when enabled
  useEffect(() => {
    if (!hydrated || autoGenAttemptedRef.current) return;
    autoGenAttemptedRef.current = true;
    const today = getTodayISO();
    if (
      config.autoGenerateDaily &&
      config.lastAutoGenDate !== today &&
      config.businessName.trim().length > 0 &&
      config.topic.trim().length > 0
    ) {
      handleGenerateToday(true);
    }
  }, [hydrated, config, handleGenerateToday]);

  const handleRegenerateReel = async (target: ReelItem) => {
    const businessName = config.businessName.trim();
    const topic = config.topic.trim();
    if (!businessName || (!topic && !config.customHook.trim())) {
      showNotice('warning', 'Completa el nombre del negocio y el tema o gancho para regenerar.');
      return;
    }

    setReels((prev) =>
      prev.map((r) =>
        r.id === target.id ? { ...r, status: 'regenerating', errorMessage: undefined } : r,
      ),
    );

    const previousHooks = [
      ...reels.map((r) => r.hook),
      ...history.map((h) => h.hook),
    ].slice(0, 40);
    const avoidTitles = [
      ...reels.map((r) => r.title),
      ...history.map((h) => h.title),
    ].slice(0, 40);
    const previousCtas = [
      ...reels.map((r) => r.cta),
      ...history.map((h) => h.cta),
    ].slice(0, 30);

    try {
      const res = await fetch('/api/generate-reels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName,
          topic: topic || config.customHook.trim(),
          durationSec: config.durationSec,
          count: 1,
          previousHooks,
          avoidTitles,
          previousCtas,
          isRegenerate: true,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || 'No se pudo regenerar este reel.');
      }

      const script = payload?.reels?.[0] as ApiReelScript | undefined;
      if (!script) {
        throw new Error('Gemini no devolvió una opción válida.');
      }

      const nowIso = new Date().toISOString();
      const today = getTodayISO();
      const updatedReel: ReelItem = {
        ...target,
        title: script.title,
        hook: script.hook,
        idea: script.idea,
        detail: script.detail || script.idea,
        cta: script.cta,
        keywords:
          Array.isArray(script.keywords) && script.keywords.length === 3
            ? script.keywords
            : target.keywords ?? ['Paso claro', 'Punto clave', 'Resultado'],
        iconTheme: script.iconTheme,
        adScript: script.adScript ?? target.adScript,
        durationSec: config.durationSec,
        seed: Math.floor(Math.random() * 100000) + 19,
        status: 'ready',
        errorMessage: undefined,
        exportedFormat: undefined,
      };

      exportedCacheRef.current.delete(target.id);
      void deleteVoiceBlob(target.id);
      setVoiceBuffers((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      setReels((prev) =>
        prev.map((r) =>
          r.id === target.id
            ? {
                ...updatedReel,
                voiceStatus: 'none',
                voiceLeadOffset: undefined,
                voicePlaybackRate: undefined,
                voiceSceneTimings: undefined,
              }
            : r,
        ),
      );
      setSelectedReelId(target.id);
      setHistory((prev) =>
        [
          {
            id: makeId(),
            date: today,
            createdAt: nowIso,
            businessName,
            topic,
            title: updatedReel.title,
            hook: updatedReel.hook,
            idea: updatedReel.idea,
            cta: updatedReel.cta,
          },
          ...prev,
        ].slice(0, 150),
      );
      showNotice('success', `Reel ${String(target.index + 1).padStart(2, '0')} regenerado.`);
      if (config.enableVoice) {
        void handleGenerateVoice(updatedReel, config.voicePreset, true);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al regenerar el reel.';
      setReels((prev) =>
        prev.map((r) =>
          r.id === target.id ? { ...r, status: 'error', errorMessage: msg } : r,
        ),
      );
      showNotice('error', msg);
    }
  };

  const handleSaveEditedReel = (
    reelId: string,
    patch: Pick<ReelItem, 'title' | 'hook' | 'idea' | 'detail' | 'cta' | 'keywords' | 'iconTheme' | 'styleId'>,
  ) => {
    exportedCacheRef.current.delete(reelId);
    const prevReel = reels.find((r) => r.id === reelId);
    const textChanged =
      prevReel &&
      (prevReel.hook !== patch.hook ||
        prevReel.idea !== patch.idea ||
        (prevReel.detail ?? '') !== (patch.detail ?? '') ||
        prevReel.cta !== patch.cta);

    if (textChanged) {
      void deleteVoiceBlob(reelId);
      setVoiceBuffers((prev) => {
        const next = { ...prev };
        delete next[reelId];
        return next;
      });
    }

    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId
          ? {
              ...r,
              ...patch,
              adScript: textChanged ? undefined : r.adScript,
              voiceStatus: textChanged ? 'none' : r.voiceStatus,
              voiceLeadOffset: textChanged ? undefined : r.voiceLeadOffset,
              voicePlaybackRate: textChanged ? undefined : r.voicePlaybackRate,
              voiceSceneTimings: textChanged ? undefined : r.voiceSceneTimings,
              status: 'ready',
              errorMessage: undefined,
              exportedFormat: undefined,
            }
          : r,
      ),
    );
    showNotice(
      'success',
      textChanged
        ? 'Cambios guardados. Pulsa «Generar voz» para actualizar la narración.'
        : 'Cambios guardados en la vista previa.',
    );
  };

  const handleCycleStyle = (reelId: string, nextStyle: ReelStyleId) => {
    exportedCacheRef.current.delete(reelId);
    setReels((prev) =>
      prev.map((r) =>
        r.id === reelId
          ? { ...r, styleId: nextStyle, status: r.status === 'exported' ? 'ready' : r.status }
          : r,
      ),
    );
  };

  const handleApplyStyleMode = (mode: StyleSelectionMode) => {
    setConfig((prev) => ({
      ...prev,
      styleMode: mode,
      lockReferenceStyle: mode === 'grid_motion',
    }));
    exportedCacheRef.current.clear();
    if (reels.length > 0) {
      setReels((prev) =>
        prev.map((r, idx) => ({
          ...r,
          styleId:
            mode === 'rotate'
              ? ALL_ROTATING_STYLES[idx % ALL_ROTATING_STYLES.length] ?? REEL_STYLES[0].id
              : mode,
          status: r.status === 'exported' ? 'ready' : r.status,
          exportedFormat: undefined,
        })),
      );
      showNotice(
        'success',
        mode === 'rotate'
          ? 'Se aplicó la alternancia entre las 6 referencias a la cola actual.'
          : 'Se aplicó el estilo de referencia seleccionado a todos los reels de la cola.',
      );
    }
  };

  const handleCreateFromScript = (payload: CustomScriptPayload) => {
    const { adScript, styleId, generateVoice, title } = payload;
    const bodySentences = adScript.body
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const idea = bodySentences[0] ?? adScript.body.slice(0, 120);
    const detail =
      bodySentences.length >= 2
        ? bodySentences.slice(1).join(' ').slice(0, 120)
        : adScript.body.slice(0, 120);

    const kwSource =
      adScript.onScreenText.length > 0
        ? adScript.onScreenText
        : bodySentences.length >= 3
          ? bodySentences.slice(0, 3)
          : ['Enfoque claro', 'Calidad real', 'Cierra hoy'];
    const keywords = [0, 1, 2].map((i) =>
      (kwSource[i] ?? kwSource[0] ?? 'Punto clave').slice(0, 22),
    );

    const lower = `${title} ${adScript.hook} ${adScript.body}`.toLowerCase();
    const iconTheme: IconTheme = lower.includes('foto') || lower.includes('boda') || lower.includes('retrato') || lower.includes('15')
      ? 'camera'
      : lower.includes('video') || lower.includes('reel') || lower.includes('edici')
        ? 'bolt'
        : lower.includes('marketing') || lower.includes('venta') || lower.includes('cliente')
          ? 'growth'
          : 'target';

    const nowIso = new Date().toISOString();
    const newReel: ReelItem = {
      id: makeId(),
      index: reels.length,
      title,
      hook: adScript.hook,
      idea,
      detail,
      cta: adScript.cta,
      keywords,
      adScript,
      accentPaletteIndex: reels.length,
      iconTheme,
      styleId,
      seed: Math.floor(Math.random() * 100000) + 29,
      durationSec: config.durationSec,
      status: 'ready',
      createdAt: nowIso,
    };

    exportedCacheRef.current.clear();
    setReels((prev) => [newReel, ...prev].map((r, idx) => ({ ...r, index: idx })));
    setSelectedReelId(newReel.id);
    setHighlightedScriptId(newReel.id);
    setHistory((prev) =>
      [
        {
          id: newReel.id,
          date: getTodayISO(),
          createdAt: nowIso,
          businessName: config.businessName.trim() || 'Tu Negocio',
          topic: config.topic.trim() || title,
          title: newReel.title,
          hook: newReel.hook,
          idea: newReel.idea,
          cta: newReel.cta,
        },
        ...prev,
      ].slice(0, 150),
    );
    setAppTab('studio');
    setMobileSection('preview');
    showNotice(
      'success',
      generateVoice
        ? 'Reel creado con tu guion exacto. Generando voz documental…'
        : 'Reel creado con tu guion exacto y listo en la vista previa.',
    );
    if (generateVoice) {
      void handleGenerateVoice(newReel, config.voicePreset, false);
    }
  };

  const handleOpenScript = (reel: ReelItem) => {
    setSelectedReelId(reel.id);
    setHighlightedScriptId(reel.id);
    setAppTab('scripts');
    setTimeout(() => {
      document.getElementById(`script-${reel.id}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  };

  const handleDownloadReel = async (reel: ReelItem) => {
    if (batchProgress?.active) return;

    const key = buildCacheKey(reel, config, logoSig, musicSig);
    const cached = exportedCacheRef.current.get(reel.id);
    if (cached && cached.key === key) {
      triggerBlobDownload(cached.blob, buildReelFilename(reel, cached.format));
      showNotice('success', `Descargado ${buildReelFilename(reel, cached.format)}.`);
      return;
    }

    const abort = new AbortController();
    exportAbortRef.current = abort;

    setSelectedReelId(reel.id);
    setSingleExportProgress({ reelId: reel.id, ratio: 0 });
    setReels((prev) =>
      prev.map((r) => (r.id === reel.id ? { ...r, status: 'exporting', errorMessage: undefined } : r)),
    );

    try {
      const voiceBuf = voiceBuffers[reel.id] ?? null;
      const reelTimings = resolveReelTimings(reel, config.durationSec);
      const sfxTimes = config.enableSfx
        ? [
            reelTimings.hookEnd,
            reelTimings.ideaEnd,
            ...(reelTimings.hasDedicatedDetailScene ? [reelTimings.detailEnd] : []),
          ]
        : undefined;
      const mixedBuffer = await mixVoiceAndMusic(
        voiceBuf,
        decodedMusic?.audioBuffer ?? null,
        config.durationSec,
        reel.voiceLeadOffset ?? 0,
        reel.voicePlaybackRate ?? 1,
        sfxTimes,
      );
      const exportEnvelope = mixedBuffer ? computeBeatEnvelope(mixedBuffer) : decodedMusic?.beatEnvelope ?? null;

      const result = await exportSingleReel({
        reel,
        renderOpts: {
          businessName: config.businessName.trim() || 'Tu Negocio',
          topic: config.topic.trim(),
          durationSec: config.durationSec,
          sceneTimings: reelTimings,
          colors: config.colors,
          customRefStyle: config.customRefStyle,
          logoImage,
        },
        audioBuffer: mixedBuffer,
        beatEnvelope: exportEnvelope,
        signal: abort.signal,
        onProgress: (ratio) => {
          setSingleExportProgress({ reelId: reel.id, ratio });
        },
      });

      exportedCacheRef.current.set(reel.id, {
        key,
        blob: result.blob,
        format: result.format,
      });

      setPreferredFormat(result.format);
      setReels((prev) =>
        prev.map((r) =>
          r.id === reel.id ? { ...r, status: 'exported', exportedFormat: result.format } : r,
        ),
      );
      triggerBlobDownload(result.blob, result.filename);

      if (result.warning) {
        showNotice('warning', result.warning);
      } else {
        showNotice('success', `Reel descargado en ${result.format.toUpperCase()}: ${result.filename}`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setReels((prev) =>
          prev.map((r) => (r.id === reel.id ? { ...r, status: 'ready' } : r)),
        );
        showNotice('info', 'Exportación cancelada.');
      } else {
        const msg =
          err instanceof Error ? err.message : 'No se pudo exportar este reel en tu navegador.';
        setReels((prev) =>
          prev.map((r) =>
            r.id === reel.id ? { ...r, status: 'error', errorMessage: msg } : r,
          ),
        );
        showNotice('error', msg);
      }
    } finally {
      setSingleExportProgress(null);
      exportAbortRef.current = null;
    }
  };

  const handleDownloadAllZip = async () => {
    if (reels.length === 0 || batchProgress?.active) return;

    const abort = new AbortController();
    exportAbortRef.current = abort;
    const files: Array<{ filename: string; blob: Blob }> = [];
    let anyWebmFallback = false;
    let firstWarning: string | undefined;

    setBatchProgress({
      active: true,
      currentIndex: 1,
      total: reels.length,
      reelTitle: reels[0].title,
      reelProgress: 0,
      overallProgress: 0,
      format: preferredFormat,
      phase: 'rendering',
    });

    try {
      for (let i = 0; i < reels.length; i++) {
        if (abort.signal.aborted) {
          throw new DOMException('Exportación cancelada.', 'AbortError');
        }
        const reel = reels[i];
        const key = buildCacheKey(reel, config, logoSig, musicSig);
        const cached = exportedCacheRef.current.get(reel.id);

        if (cached && cached.key === key) {
          files.push({ filename: buildReelFilename(reel, cached.format), blob: cached.blob });
          if (cached.format === 'webm') anyWebmFallback = true;
          setBatchProgress({
            active: true,
            currentIndex: i + 1,
            total: reels.length,
            reelTitle: reel.title,
            reelProgress: 1,
            overallProgress: ((i + 1) / reels.length) * 0.92,
            format: cached.format,
            phase: 'rendering',
          });
          continue;
        }

        setReels((prev) =>
          prev.map((r) =>
            r.id === reel.id ? { ...r, status: 'exporting', errorMessage: undefined } : r,
          ),
        );

        const voiceBuf = voiceBuffers[reel.id] ?? null;
        const reelTimings = resolveReelTimings(reel, config.durationSec);
        const sfxTimes = config.enableSfx
          ? [
              reelTimings.hookEnd,
              reelTimings.ideaEnd,
              ...(reelTimings.hasDedicatedDetailScene ? [reelTimings.detailEnd] : []),
            ]
          : undefined;
        const mixedBuffer = await mixVoiceAndMusic(
          voiceBuf,
          decodedMusic?.audioBuffer ?? null,
          config.durationSec,
          reel.voiceLeadOffset ?? 0,
          reel.voicePlaybackRate ?? 1,
          sfxTimes,
        );
        const exportEnvelope = mixedBuffer ? computeBeatEnvelope(mixedBuffer) : decodedMusic?.beatEnvelope ?? null;

        const result = await exportSingleReel({
          reel,
          renderOpts: {
            businessName: config.businessName.trim() || 'Tu Negocio',
            topic: config.topic.trim(),
            durationSec: config.durationSec,
            sceneTimings: reelTimings,
            colors: config.colors,
            customRefStyle: config.customRefStyle,
            logoImage,
          },
          audioBuffer: mixedBuffer,
          beatEnvelope: exportEnvelope,
          signal: abort.signal,
          onProgress: (ratio) => {
            setBatchProgress({
              active: true,
              currentIndex: i + 1,
              total: reels.length,
              reelTitle: reel.title,
              reelProgress: ratio,
              overallProgress: ((i + ratio) / reels.length) * 0.92,
              format: preferredFormat,
              phase: 'rendering',
            });
          },
        });

        if (result.format === 'webm') anyWebmFallback = true;
        if (result.warning && !firstWarning) firstWarning = result.warning;

        exportedCacheRef.current.set(reel.id, {
          key,
          blob: result.blob,
          format: result.format,
        });

        setReels((prev) =>
          prev.map((r) =>
            r.id === reel.id ? { ...r, status: 'exported', exportedFormat: result.format } : r,
          ),
        );

        files.push({ filename: result.filename, blob: result.blob });
      }

      setBatchProgress({
        active: true,
        currentIndex: reels.length,
        total: reels.length,
        reelTitle: '',
        reelProgress: 1,
        overallProgress: 0.96,
        format: anyWebmFallback ? 'webm' : 'mp4',
        phase: 'zipping',
      });

      const dateLabel = getTodayISO();
      const zipBlob = await packageReelsZip(files, dateLabel);
      const zipName = `DZ-Reels-${dateLabel}.zip`;
      triggerBlobDownload(zipBlob, zipName);

      if (anyWebmFallback) {
        showNotice(
          'warning',
          firstWarning ||
            'Tu navegador no permitió exportar en MP4; los reels se incluyeron en WebM dentro del ZIP.',
        );
      } else if (firstWarning) {
        showNotice('warning', `ZIP descargado (${zipName}). ${firstWarning}`);
      } else {
        showNotice('success', `Se descargó ${zipName} con ${files.length} reels en MP4.`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setReels((prev) =>
          prev.map((r) => (r.status === 'exporting' ? { ...r, status: 'ready' } : r)),
        );
        showNotice('info', 'Exportación ZIP cancelada.');
      } else {
        const msg = err instanceof Error ? err.message : 'Error al generar el archivo ZIP.';
        showNotice('error', msg);
        setReels((prev) =>
          prev.map((r) => (r.status === 'exporting' ? { ...r, status: 'ready' } : r)),
        );
      }
    } finally {
      setBatchProgress(null);
      exportAbortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleClearHistory = () => {
    setHistory([]);
    showNotice('info', 'Historial limpiado.');
  };

  const canGenerate =
    config.businessName.trim().length > 0 &&
    (config.topic.trim().length > 0 || config.customHook.trim().length > 0) &&
    !isGenerating;
  const isAnyExporting = Boolean(batchProgress?.active || singleExportProgress);

  return (
    <div className="min-h-screen bg-[#090B0E] text-slate-100 flex flex-col">
      {/* Clean single-row top bar */}
      <header className="sticky top-0 z-30 h-14 px-4 lg:px-5 bg-[#090B0E]/92 backdrop-blur-md border-b border-[#1A202B] flex items-center justify-between gap-4">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setAppTab('studio');
          }}
          className="font-display font-bold text-[15px] sm:text-base tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          DZ Reels Engine
        </a>

        <nav className="flex items-center gap-5 text-xs sm:text-sm font-medium">
          <button
            type="button"
            onClick={() => setAppTab('studio')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              appTab === 'studio'
                ? 'text-white underline underline-offset-8 decoration-[#FF5C35] decoration-2'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Estudio
          </button>
          <button
            type="button"
            onClick={() => setAppTab('scripts')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              appTab === 'scripts'
                ? 'text-white underline underline-offset-8 decoration-[#FF5C35] decoration-2'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Guiones{reels.length > 0 ? ` (${reels.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setAppTab('history')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              appTab === 'history'
                ? 'text-white underline underline-offset-8 decoration-[#FF5C35] decoration-2'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Historial{history.length > 0 ? ` (${history.length})` : ''}
          </button>
        </nav>

        <button
          type="button"
          disabled={!canGenerate || isAnyExporting}
          onClick={() => handleGenerateToday(false)}
          className="h-9 px-3.5 sm:px-4 rounded-lg bg-[#FF5C35] hover:bg-[#ff6d4a] disabled:opacity-40 disabled:cursor-not-allowed text-[#0B0E14] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isGenerating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Wand2 className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">Generar reels de hoy</span>
          <span className="sm:hidden">Generar</span>
        </button>
      </header>

      {/* Subtle status/error/fallback notice banner */}
      {notice && (
        <div className="px-4 lg:px-5 pt-3">
          <div
            role="status"
            className={`max-w-[1600px] mx-auto px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2.5 ${
              notice.type === 'error'
                ? 'bg-red-500/10 border-red-500/35 text-red-200'
                : notice.type === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                  : notice.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-[#131822] border-[#263042] text-slate-200'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle
                className={`w-4 h-4 shrink-0 ${
                  notice.type === 'error'
                    ? 'text-red-400'
                    : notice.type === 'warning'
                      ? 'text-amber-400'
                      : 'text-slate-400'
                }`}
              />
            )}
            <span className="flex-1 leading-snug">{notice.message}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Cerrar aviso"
              className="text-slate-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1680px] mx-auto p-4 lg:p-5">
        {appTab === 'history' ? (
          <HistoryView entries={history} onClearHistory={handleClearHistory} />
        ) : appTab === 'scripts' ? (
          <ScriptsView
            reels={reels}
            highlightedReelId={highlightedScriptId}
            defaultStyleId={config.styleMode === 'rotate' ? 'grid_motion' : config.styleMode}
            defaultEnableVoice={config.enableVoice}
            onCreateFromScript={handleCreateFromScript}
            onOpenInStudio={(id) => {
              setSelectedReelId(id);
              setAppTab('studio');
              setMobileSection('preview');
            }}
          />
        ) : (
          <>
            {/* Mobile section switcher */}
            <div className="lg:hidden grid grid-cols-3 gap-1 p-1 mb-4 rounded-xl bg-[#0F1319] border border-[#1E2530]">
              {(
                [
                  { id: 'config', label: 'Configurar' },
                  { id: 'preview', label: 'Vista previa' },
                  { id: 'queue', label: `Cola (${reels.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMobileSection(tab.id)}
                  className={`h-9 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    mobileSection === tab.id
                      ? 'bg-[#1D2431] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* 3-Panel Studio Grid on Desktop, Tabbed on Mobile */}
            <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_330px] xl:grid-cols-[320px_minmax(0,1fr)_360px] gap-4 items-start">
              <div className={mobileSection === 'config' ? 'block' : 'hidden lg:block'}>
                <LeftConfigPanel
                  config={config}
                  logoDataUrl={logoDataUrl}
                  musicInfo={musicInfo}
                  hasReels={reels.length > 0}
                  isGenerating={isGenerating}
                  isAnalyzingRef={isAnalyzingRef}
                  isExporting={isAnyExporting}
                  onChangeConfig={handleChangeConfig}
                  onApplyStyleMode={handleApplyStyleMode}
                  onChangeColors={handleChangeColors}
                  onUploadLogo={handleUploadLogo}
                  onRemoveLogo={handleRemoveLogo}
                  onUploadMusic={handleUploadMusic}
                  onRemoveMusic={handleRemoveMusic}
                  onAnalyzeReference={handleAnalyzeReference}
                  onGenerateToday={() => handleGenerateToday(false)}
                />
              </div>

              <div className={mobileSection === 'preview' ? 'block' : 'hidden lg:block'}>
                <PreviewStage
                  reel={selectedReel}
                  businessName={config.businessName.trim()}
                  topic={config.topic.trim()}
                  durationSec={config.durationSec}
                  colors={config.colors}
                  customRefStyle={config.customRefStyle}
                  logoImage={logoImage}
                  audioBuffer={previewMixedAudio.audioBuffer}
                  beatEnvelope={previewMixedAudio.beatEnvelope}
                  hasVoice={Boolean(selectedReel && voiceBuffers[selectedReel.id])}
                  isGeneratingVoice={Boolean(selectedReel && selectedReel.voiceStatus === 'generating')}
                  isGenerating={isGenerating}
                  isExportingThis={
                    Boolean(
                      selectedReel &&
                        singleExportProgress &&
                        singleExportProgress.reelId === selectedReel.id,
                    )
                  }
                  exportProgressRatio={
                    selectedReel &&
                    singleExportProgress &&
                    singleExportProgress.reelId === selectedReel.id
                      ? singleExportProgress.ratio
                      : 0
                  }
                  onGenerateVoice={(r) => handleGenerateVoice(r)}
                  onOpenScript={handleOpenScript}
                  onCycleStyle={handleCycleStyle}
                  onDownloadReel={handleDownloadReel}
                  onGenerateToday={() => handleGenerateToday(false)}
                  canGenerate={canGenerate}
                />
              </div>

              <div className={mobileSection === 'queue' ? 'block' : 'hidden lg:block'}>
                <ReelQueuePanel
                  reels={reels}
                  selectedReelId={selectedReel?.id ?? null}
                  preferredFormat={preferredFormat}
                  batchProgress={batchProgress}
                  isGenerating={isGenerating}
                  onSelectReel={(id) => {
                    setSelectedReelId(id);
                    setMobileSection('preview');
                  }}
                  onEditReel={(reel) => setEditingReel(reel)}
                  onOpenScript={handleOpenScript}
                  onGenerateVoice={(reel) => handleGenerateVoice(reel)}
                  onRegenerateReel={handleRegenerateReel}
                  onDownloadReel={handleDownloadReel}
                  onDownloadAllZip={handleDownloadAllZip}
                  onCancelExport={handleCancelExport}
                />
              </div>
            </div>
          </>
        )}
      </main>

      <EditReelModal
        reel={editingReel}
        onClose={() => setEditingReel(null)}
        onSave={handleSaveEditedReel}
      />
    </div>
  );
}
