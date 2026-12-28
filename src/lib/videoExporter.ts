import JSZip from 'jszip';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  ExportFormat,
  REEL_FPS,
  REEL_HEIGHT,
  REEL_WIDTH,
  ReelItem,
  resolveReelTimings,
} from '../types';
import { getBeatAtTime, renderTrimmedAudioBuffer } from './audioUtils';
import { RenderReelOptions, renderReelFrame } from './reelRenderer';
import { preloadSocialRedAssets } from './socialRedRenderer';
import { preloadVisualAssets3D } from './visualAssets3D';

export interface ExportResult {
  blob: Blob;
  format: ExportFormat;
  filename: string;
  warning?: string;
}

export interface ExportCapabilities {
  supportsMp4WebCodecs: boolean;
  supportsMp4MediaRecorder: boolean;
  supportsAacEncoder: boolean;
  preferredFormat: ExportFormat;
}

export interface ExportReelParams {
  reel: ReelItem;
  renderOpts: RenderReelOptions;
  audioBuffer?: AudioBuffer | null;
  beatEnvelope?: number[] | null;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}

let cachedCaps: ExportCapabilities | null = null;

function sanitizeSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 38) || 'reel'
  );
}

export function buildReelFilename(reel: ReelItem, format: ExportFormat): string {
  const num = String(reel.index + 1).padStart(2, '0');
  const slug = sanitizeSlug(reel.title || reel.hook);
  return `${num}-${slug}.${format}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function pickSupportedVideoCodec(): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const candidates = [
    'avc1.640028', // High Profile Level 4.0 (ideal for 1080x1920 @ 30fps)
    'avc1.4d002a', // Main Profile Level 4.2
    'avc1.420028', // Baseline Level 4.0
    'avc1.42001f', // Baseline fallback
  ];

  for (const codec of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width: REEL_WIDTH,
        height: REEL_HEIGHT,
        bitrate: 6_000_000,
        framerate: REEL_FPS,
      });
      if (support.supported) {
        return codec;
      }
    } catch {
      // Try next codec
    }
  }
  return null;
}

async function checkAacSupport(sampleRate: number, numberOfChannels: number): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  try {
    const res = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels,
      bitrate: 128_000,
    });
    return Boolean(res.supported);
  } catch {
    return false;
  }
}

export async function detectExportCapabilities(): Promise<ExportCapabilities> {
  if (cachedCaps) return cachedCaps;
  const h264Codec = await pickSupportedVideoCodec();
  const supportsAacEncoder = await checkAacSupport(48000, 2);
  const supportsMp4MediaRecorder =
    typeof MediaRecorder !== 'undefined' &&
    (MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E,mp4a.40.2') ||
      MediaRecorder.isTypeSupported('video/mp4;codecs=avc1') ||
      MediaRecorder.isTypeSupported('video/mp4'));

  cachedCaps = {
    supportsMp4WebCodecs: Boolean(h264Codec),
    supportsMp4MediaRecorder,
    supportsAacEncoder,
    preferredFormat: h264Codec || supportsMp4MediaRecorder ? 'mp4' : 'webm',
  };
  return cachedCaps;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Exportación cancelada.', 'AbortError');
  }
}

async function exportWithWebCodecsMp4(
  params: ExportReelParams,
  videoCodec: string,
): Promise<{ blob: Blob; warning?: string }> {
  const { reel, renderOpts, audioBuffer, beatEnvelope, onProgress, signal } = params;
  const timings = renderOpts.sceneTimings ?? resolveReelTimings(reel, renderOpts.durationSec);
  const targetDuration = timings.duration;
  const totalExportFrames = Math.round(targetDuration * REEL_FPS);

  const canvas = document.createElement('canvas');
  canvas.width = REEL_WIDTH;
  canvas.height = REEL_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo crear el lienzo de exportación.');
  }

  // Decide whether to include AAC audio track
  let includeAudio = false;
  let audioDataInfo: ReturnType<typeof renderTrimmedAudioBuffer> | null = null;
  let audioWarning: string | undefined;

  if (audioBuffer) {
    audioDataInfo = renderTrimmedAudioBuffer(audioBuffer, targetDuration, 48000);
    includeAudio = await checkAacSupport(audioDataInfo.sampleRate, audioDataInfo.numberOfChannels);
    if (!includeAudio) {
      audioWarning =
        'Este navegador no admite codificar audio AAC en MP4; el video se exportó sin pista de audio.';
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: REEL_WIDTH,
      height: REEL_HEIGHT,
    },
    ...(includeAudio && audioDataInfo
      ? {
          audio: {
            codec: 'aac',
            sampleRate: audioDataInfo.sampleRate,
            numberOfChannels: audioDataInfo.numberOfChannels,
          },
        }
      : {}),
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: videoCodec,
    width: REEL_WIDTH,
    height: REEL_HEIGHT,
    bitrate: 6_000_000,
    framerate: REEL_FPS,
    avc: { format: 'avc' },
  });

  try {
    // Wait for fonts so exported typography matches preview identically
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    const frameDurationUs = Math.round(1_000_000 / REEL_FPS);

    for (let i = 0; i < totalExportFrames; i++) {
      throwIfAborted(signal);
      if (encodeError) throw encodeError;

      const t = i / REEL_FPS;
      const beat = getBeatAtTime(beatEnvelope, t);

      renderReelFrame(ctx, reel, t, {
        ...renderOpts,
        durationSec: targetDuration,
        sceneTimings: timings,
        beatEnergy: beat,
        showSafeGuides: false,
      });

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });

      const isKeyFrame = i % 60 === 0;
      videoEncoder.encode(frame, { keyFrame: isKeyFrame });
      frame.close();

      // Keep encoder queue healthy without blocking UI
      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 4));
        throwIfAborted(signal);
      }

      // Yield periodically so progress UI paints smoothly
      if (i % 5 === 0 || i === totalExportFrames - 1) {
        const videoProgress = (i + 1) / totalExportFrames;
        onProgress?.(includeAudio ? videoProgress * 0.85 : videoProgress);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await videoEncoder.flush();
    if (encodeError) throw encodeError;

    // Encode trimmed 10s AAC audio if available and supported
    if (includeAudio && audioDataInfo) {
      let audioEncError: Error | null = null;
      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => {
          muxer.addAudioChunk(chunk, meta);
        },
        error: (err) => {
          audioEncError = err instanceof Error ? err : new Error(String(err));
        },
      });

      audioEncoder.configure({
        codec: 'mp4a.40.2',
        sampleRate: audioDataInfo.sampleRate,
        numberOfChannels: audioDataInfo.numberOfChannels,
        bitrate: 128_000,
      });

      const chunkSize = 1024;
      const { channels, sampleRate, numberOfChannels, totalFrames } = audioDataInfo;

      for (let offset = 0; offset < totalFrames; offset += chunkSize) {
        throwIfAborted(signal);
        if (audioEncError) throw audioEncError;

        const frames = Math.min(chunkSize, totalFrames - offset);
        const planar = new Float32Array(frames * numberOfChannels);
        for (let ch = 0; ch < numberOfChannels; ch++) {
          planar.set(channels[ch].subarray(offset, offset + frames), ch * frames);
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: frames,
          numberOfChannels,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar,
        });

        audioEncoder.encode(audioData);
        audioData.close();

        if (offset % (chunkSize * 20) === 0) {
          onProgress?.(0.85 + 0.14 * (offset / totalFrames));
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      await audioEncoder.flush();
      if (audioEncError) throw audioEncError;
      audioEncoder.close();
    }

    muxer.finalize();
    onProgress?.(1);

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    return { blob, warning: audioWarning };
  } finally {
    try {
      videoEncoder.close();
    } catch {
      // Ignore already closed
    }
  }
}

async function exportWithMediaRecorder(
  params: ExportReelParams,
  desiredFormat: ExportFormat,
): Promise<{ blob: Blob; format: ExportFormat; warning?: string }> {
  const { reel, renderOpts, audioBuffer, beatEnvelope, onProgress, signal } = params;
  const timings = renderOpts.sceneTimings ?? resolveReelTimings(reel, renderOpts.durationSec);
  const targetDuration = timings.duration;

  const canvas = document.createElement('canvas');
  canvas.width = REEL_WIDTH;
  canvas.height = REEL_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo crear el lienzo de grabación.');
  }

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  let mimeType = '';
  let actualFormat: ExportFormat = desiredFormat;

  const mp4Mimes = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1',
    'video/mp4',
  ];
  const webmMimes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];

  if (desiredFormat === 'mp4') {
    for (const m of mp4Mimes) {
      if (MediaRecorder.isTypeSupported(m)) {
        mimeType = m;
        break;
      }
    }
  }

  if (!mimeType) {
    actualFormat = 'webm';
    for (const m of webmMimes) {
      if (MediaRecorder.isTypeSupported(m)) {
        mimeType = m;
        break;
      }
    }
  }

  const stream = canvas.captureStream(REEL_FPS);

  // Attach audio track if user provided MP3
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  if (audioBuffer) {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioCtx();
      const dest = audioCtx.createMediaStreamDestination();
      const gain = audioCtx.createGain();
      gain.gain.setValueAtTime(0.92, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.92, audioCtx.currentTime + Math.max(0.1, targetDuration - 0.8));
      gain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + targetDuration);

      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = audioBuffer;
      audioSource.connect(gain);
      gain.connect(dest);

      for (const track of dest.stream.getAudioTracks()) {
        stream.addTrack(track);
      }
    } catch {
      // Proceed silently if audio stream routing isn't available
    }
  }

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(
    stream,
    mimeType
      ? { mimeType, videoBitsPerSecond: 6_000_000 }
      : { videoBitsPerSecond: 6_000_000 },
  );

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  return await new Promise<{ blob: Blob; format: ExportFormat; warning?: string }>((resolve, reject) => {
    let rafId = 0;
    let settled = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      stream.getTracks().forEach((tr) => tr.stop());
      if (audioSource) {
        try {
          audioSource.stop();
        } catch {
          // Ignore
        }
      }
      if (audioCtx) {
        audioCtx.close().catch(() => undefined);
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      if (recorder.state !== 'inactive') recorder.stop();
      cleanup();
      reject(new DOMException('Exportación cancelada.', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('El navegador interrumpió la grabación del video.'));
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      cleanup();
      const blob = new Blob(chunks, {
        type: actualFormat === 'mp4' ? 'video/mp4' : 'video/webm',
      });
      onProgress?.(1);
      resolve({
        blob,
        format: actualFormat,
        warning:
          actualFormat === 'webm'
            ? 'Tu navegador no permite exportar en MP4 de forma nativa, por lo que este reel se descargó en formato WebM.'
            : undefined,
      });
    };

    renderReelFrame(ctx, reel, 0, {
      ...renderOpts,
      durationSec: targetDuration,
      sceneTimings: timings,
      beatEnergy: getBeatAtTime(beatEnvelope, 0),
      showSafeGuides: false,
    });

    const startTime = performance.now();
    recorder.start(250);
    if (audioSource) {
      try {
        audioSource.start(0, 0, Math.min(targetDuration, audioBuffer?.duration ?? targetDuration));
      } catch {
        // Ignore
      }
    }

    const tick = () => {
      if (settled) return;
      const elapsed = (performance.now() - startTime) / 1000;
      const clampedT = Math.min(targetDuration, elapsed);
      renderReelFrame(ctx, reel, clampedT, {
        ...renderOpts,
        durationSec: targetDuration,
        sceneTimings: timings,
        beatEnergy: getBeatAtTime(beatEnvelope, clampedT),
        showSafeGuides: false,
      });
      onProgress?.(Math.min(0.98, clampedT / targetDuration));

      if (elapsed >= targetDuration + 0.06) {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}

export async function exportSingleReel(params: ExportReelParams): Promise<ExportResult> {
  await preloadVisualAssets3D();
  if (params.reel.styleId === 'social_red') {
    await preloadSocialRedAssets();
  }
  const h264Codec = await pickSupportedVideoCodec();

  if (h264Codec) {
    try {
      const { blob, warning } = await exportWithWebCodecsMp4(params, h264Codec);
      return {
        blob,
        format: 'mp4',
        filename: buildReelFilename(params.reel, 'mp4'),
        warning,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      console.warn('WebCodecs MP4 falló, intentando respaldo MediaRecorder:', err);
    }
  }

  // Try MediaRecorder MP4 first, then WebM fallback
  const result = await exportWithMediaRecorder(params, 'mp4');
  return {
    blob: result.blob,
    format: result.format,
    filename: buildReelFilename(params.reel, result.format),
    warning: result.warning,
  };
}

export async function packageReelsZip(
  files: Array<{ filename: string; blob: Blob }>,
  dateLabel: string,
): Promise<Blob> {
  const zip = new JSZip();
  const folder = zip.folder(`DZ-Reels-${dateLabel}`) ?? zip;
  for (const file of files) {
    folder.file(file.filename, file.blob);
  }
  return await zip.generateAsync({ type: 'blob', compression: 'STORE' });
}
