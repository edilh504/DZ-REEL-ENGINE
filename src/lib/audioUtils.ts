import { REEL_FPS } from '../types';

const MAX_ENVELOPE_SECONDS = 32;
const MAX_ENVELOPE_FRAMES = MAX_ENVELOPE_SECONDS * REEL_FPS;

export interface DecodedMusicData {
  audioBuffer: AudioBuffer;
  beatEnvelope: number[]; // covers up to 32s @ 30fps, normalized 0..1
  durationSec: number;
}

export async function decodeMusicBlob(blob: Blob): Promise<DecodedMusicData> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const beatEnvelope = computeBeatEnvelope(audioBuffer);
    return {
      audioBuffer,
      beatEnvelope,
      durationSec: audioBuffer.duration,
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function computeBeatEnvelope(buffer: AudioBuffer): number[] {
  const ch0 = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const samplesPerFrame = Math.floor(sampleRate / REEL_FPS);
  const envelope: number[] = [];
  let maxRms = 0.001;

  for (let frame = 0; frame < MAX_ENVELOPE_FRAMES; frame++) {
    const start = frame * samplesPerFrame;
    if (start >= ch0.length) {
      envelope.push(0);
      continue;
    }
    const end = Math.min(ch0.length, start + samplesPerFrame);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = ch0[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    if (rms > maxRms) maxRms = rms;
    envelope.push(rms);
  }

  const out: number[] = [];
  let prev = 0;
  for (let i = 0; i < envelope.length; i++) {
    const norm = Math.min(1, envelope[i] / maxRms);
    const boosted = Math.pow(norm, 1.35);
    prev = boosted > prev ? prev * 0.35 + boosted * 0.65 : prev * 0.78 + boosted * 0.22;
    out.push(prev);
  }
  return out;
}

export interface NarrationSegment {
  key: 'hook' | 'idea' | 'detail' | 'cta';
  text: string;
}

export interface VoiceAlignmentResult {
  sceneTimings: import('../types').SceneTimings;
  voiceLeadOffset: number; // leading silence trimmed from raw WAV (seconds)
  voicePlaybackRate: number; // subtle speed adjust (1.0 normally, <= 1.15 if slightly long)
  speechEndOnTimeline: number; // where last word ends on final reel timeline
}

function estimateSegmentWeight(text: string): number {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 1;
  // Spanish speech duration tracks vowel/syllable count + light punctuation pause closely
  const vowels = (clean.match(/[aeiouáéíóúü]/gi) || []).length;
  const pauses = (clean.match(/[,;:.!?…—]/g) || []).length * 1.4;
  return Math.max(2, vowels + pauses + clean.length * 0.12);
}

/**
 * Analyses the real decoded voiceover waveform (20ms RMS windows) to:
 * 1) Trim leading/trailing dead air so speech starts crisply at 0.14s.
 * 2) Locate natural inter-sentence pauses near weighted character anchors.
 * 3) Produce exact SceneTimings so every scene switches AND every word reveals
 *    precisely as the narrator speaks it.
 */
export function detectVoiceSceneTimings(
  voiceBuffer: AudioBuffer,
  segments: NarrationSegment[],
  targetDurationSec: number,
): VoiceAlignmentResult {
  const clampedDur = Math.max(8, Math.min(30, targetDurationSec));
  const ch0 = voiceBuffer.getChannelData(0);
  const sr = voiceBuffer.sampleRate;
  const winSec = 0.02; // 20ms resolution
  const winSamples = Math.max(1, Math.floor(sr * winSec));
  const numWins = Math.max(1, Math.floor(ch0.length / winSamples));

  const rms: number[] = new Array(numWins);
  let peakRms = 0.0001;
  for (let w = 0; w < numWins; w++) {
    const start = w * winSamples;
    const end = Math.min(ch0.length, start + winSamples);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = ch0[i];
      sumSq += s * s;
    }
    const val = Math.sqrt(sumSq / Math.max(1, end - start));
    rms[w] = val;
    if (val > peakRms) peakRms = val;
  }

  // Smooth RMS lightly over 3 windows (60ms) to avoid consonant dip false positives
  const smooth: number[] = new Array(numWins);
  for (let w = 0; w < numWins; w++) {
    const a = rms[Math.max(0, w - 1)];
    const b = rms[w];
    const c = rms[Math.min(numWins - 1, w + 1)];
    smooth[w] = (a + b * 2 + c) / 4;
  }

  const silenceThresh = peakRms * 0.055;
  let firstSpeechWin = 0;
  while (firstSpeechWin < numWins - 1 && smooth[firstSpeechWin] < silenceThresh) {
    firstSpeechWin++;
  }
  let lastSpeechWin = numWins - 1;
  while (lastSpeechWin > firstSpeechWin && smooth[lastSpeechWin] < silenceThresh) {
    lastSpeechWin--;
  }

  // Preserve a tiny 30ms attack before first syllable so consonants aren't clipped
  const rawStartSec = Math.max(0, firstSpeechWin * winSec - 0.03);
  const rawEndSec = Math.min(voiceBuffer.duration, (lastSpeechWin + 1) * winSec + 0.08);
  const rawSpanSec = Math.max(1.2, rawEndSec - rawStartSec);

  const timelineVoiceStart = 0.08;
  const maxAllowedSpan = Math.max(3, clampedDur - timelineVoiceStart - 0.35);
  // Keep narration energetic and tight for Reels:
  // brisk baseline (~1.08x if TTS dragged slowly relative to word count) up to 1.28x if audio exceeds slot
  const activeWordCount = segments
    .map((s) => s.text.trim().split(/\s+/).filter(Boolean).length)
    .reduce((a, b) => a + b, 0);
  const naturalBriskSec = Math.max(2.5, activeWordCount / 3.05);
  const baseBriskRate = rawSpanSec > naturalBriskSec * 1.12 ? Math.min(1.22, rawSpanSec / naturalBriskSec) : 1.06;
  const fitRate = rawSpanSec > maxAllowedSpan ? rawSpanSec / maxAllowedSpan : 1.0;
  const voicePlaybackRate = Math.min(1.28, Math.max(baseBriskRate, fitRate));

  const mapRawToTimeline = (rawSec: number) =>
    Math.min(clampedDur - 0.1, timelineVoiceStart + Math.max(0, rawSec - rawStartSec) / voicePlaybackRate);

  const activeSegments = segments.filter((s) => s.text.trim().length > 0);
  const totalWeight = activeSegments.reduce((acc, s) => acc + estimateSegmentWeight(s.text), 0) || 1;

  // Find exact pause valleys between consecutive segments
  const rawBoundaries: number[] = [];
  let accumWeight = 0;
  let prevBoundaryRaw = rawStartSec;

  for (let i = 0; i < activeSegments.length - 1; i++) {
    accumWeight += estimateSegmentWeight(activeSegments[i].text);
    const estRaw = rawStartSec + (accumWeight / totalWeight) * rawSpanSec;
    const minRaw = prevBoundaryRaw + Math.max(0.75, rawSpanSec * 0.12);
    const remainingCount = activeSegments.length - 1 - i;
    const maxRaw = rawEndSec - remainingCount * Math.max(0.75, rawSpanSec * 0.12);

    const searchFrom = Math.max(minRaw, estRaw - 1.05);
    const searchTo = Math.min(maxRaw, estRaw + 1.05);

    if (searchTo <= searchFrom) {
      const clamped = Math.max(minRaw, Math.min(maxRaw, estRaw));
      rawBoundaries.push(clamped);
      prevBoundaryRaw = clamped;
      continue;
    }

    const startW = Math.max(0, Math.floor(searchFrom / winSec));
    const endW = Math.min(numWins - 1, Math.ceil(searchTo / winSec));

    // Score each candidate window: lowest smoothed RMS with mild preference for closeness to estimate
    let bestW = Math.round(estRaw / winSec);
    let bestScore = Number.POSITIVE_INFINITY;
    const halfSpan = Math.max(0.3, (searchTo - searchFrom) * 0.5);

    for (let w = startW; w <= endW; w++) {
      // Average over 100ms around candidate so we pick true inter-sentence pause, not a plosive gap
      let localAvg = 0;
      let count = 0;
      for (let k = Math.max(0, w - 2); k <= Math.min(numWins - 1, w + 2); k++) {
        localAvg += smooth[k];
        count++;
      }
      localAvg /= Math.max(1, count);
      const tCand = w * winSec;
      const distPenalty = (Math.abs(tCand - estRaw) / halfSpan) * peakRms * 0.11;
      const score = localAvg + distPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestW = w;
      }
    }

    const boundaryRaw = bestW * winSec;
    rawBoundaries.push(boundaryRaw);
    prevBoundaryRaw = boundaryRaw;
  }

  // Convert raw pause centers into clean spoken windows and visual scene cuts
  // Visual cut starts ~0.07s before the next sentence speaks (smooth L-cut feel)
  const keyMap: Record<string, { s: number; e: number }> = {};
  const edgeRaws = [rawStartSec, ...rawBoundaries, rawEndSec];
  activeSegments.forEach((seg, idx) => {
    keyMap[seg.key] = {
      s: mapRawToTimeline(edgeRaws[idx]),
      e: mapRawToTimeline(edgeRaws[idx + 1]),
    };
  });

  const hookSpan = keyMap.hook ?? { s: timelineVoiceStart, e: mapRawToTimeline(rawStartSec + rawSpanSec * 0.28) };
  const ideaSpan = keyMap.idea ?? { s: hookSpan.e, e: mapRawToTimeline(rawStartSec + rawSpanSec * 0.65) };
  const hasDetail = Boolean(keyMap.detail);
  const detailSpan = keyMap.detail;
  const ctaSpan = keyMap.cta ?? { s: (detailSpan?.e ?? ideaSpan.e), e: mapRawToTimeline(rawEndSec) };

  const cutLead = 0.07;
  const hookEnd = Number(Math.max(1.2, Math.min(clampedDur - 2.4, ideaSpan.s - cutLead)).toFixed(2));
  const ideaEnd = Number(
    Math.max(
      hookEnd + 1.2,
      Math.min(clampedDur - 1.2, (hasDetail ? detailSpan!.s : ctaSpan.s) - cutLead),
    ).toFixed(2),
  );
  const detailEnd = hasDetail
    ? Number(Math.max(ideaEnd + 1.2, Math.min(clampedDur - 1.1, ctaSpan.s - cutLead)).toFixed(2))
    : ideaEnd;

  const speechEndOnTimeline = Number(mapRawToTimeline(rawEndSec).toFixed(2));

  return {
    voiceLeadOffset: rawStartSec,
    voicePlaybackRate,
    speechEndOnTimeline,
    sceneTimings: {
      duration: clampedDur,
      hookEnd,
      ideaEnd,
      detailEnd,
      hasDedicatedDetailScene: hasDetail,
      hookSpeechStart: Number(hookSpan.s.toFixed(2)),
      hookSpeechEnd: Number(Math.max(hookSpan.s + 0.4, hookSpan.e - 0.06).toFixed(2)),
      ideaSpeechStart: Number(ideaSpan.s.toFixed(2)),
      ideaSpeechEnd: Number(Math.max(ideaSpan.s + 0.4, ideaSpan.e - 0.06).toFixed(2)),
      ...(hasDetail && detailSpan
        ? {
            detailSpeechStart: Number(detailSpan.s.toFixed(2)),
            detailSpeechEnd: Number(Math.max(detailSpan.s + 0.4, detailSpan.e - 0.06).toFixed(2)),
          }
        : {}),
      ctaSpeechStart: Number(ctaSpan.s.toFixed(2)),
      ctaSpeechEnd: Number(Math.max(ctaSpan.s + 0.4, ctaSpan.e).toFixed(2)),
    },
  };
}

/**
 * Mixes a documentary voiceover track on top of optional background music with automatic ducking
 * (lowering music smoothly to ~18% while narration plays, rising smoothly after).
 * Trims leading dead silence so voice aligns precisely to detected SceneTimings!
 */
export async function mixVoiceAndMusic(
  voiceBuffer: AudioBuffer | null,
  musicBuffer: AudioBuffer | null,
  durationSec: number,
  voiceLeadOffset = 0,
  voicePlaybackRate = 1,
): Promise<AudioBuffer | null> {
  if (!voiceBuffer && !musicBuffer) return null;

  const targetDur = Math.max(1, Math.min(MAX_ENVELOPE_SECONDS, durationSec));
  const sampleRate = 48000;
  const totalSamples = Math.round(targetDur * sampleRate);
  const numberOfChannels = 2;

  const offline = new OfflineAudioContext(numberOfChannels, totalSamples, sampleRate);
  const safeOffset = Math.max(0, Math.min(voiceBuffer ? Math.max(0, voiceBuffer.duration - 0.2) : 0, voiceLeadOffset));
  const safeRate = Math.max(0.95, Math.min(1.3, voicePlaybackRate || 1));
  const voiceTimelineStart = 0.08;
  const effectiveVoiceDur = voiceBuffer
    ? Math.max(0.1, (voiceBuffer.duration - safeOffset) / safeRate)
    : 0;

  if (musicBuffer) {
    const musicSrc = offline.createBufferSource();
    musicSrc.buffer = musicBuffer;
    const musicGain = offline.createGain();
    const baseVol = voiceBuffer ? 0.18 : 0.85;
    musicGain.gain.setValueAtTime(0, 0);
    musicGain.gain.linearRampToValueAtTime(baseVol, Math.min(0.22, targetDur * 0.05));

    if (voiceBuffer) {
      // Gently swell music back up smoothly once narration finishes
      const voiceEnd = Math.min(targetDur - 0.9, voiceTimelineStart + effectiveVoiceDur - 0.1);
      if (voiceEnd > 0.5) {
        musicGain.gain.setValueAtTime(baseVol, voiceEnd);
        musicGain.gain.linearRampToValueAtTime(0.52, Math.min(targetDur - 0.7, voiceEnd + 0.65));
      }
    }

    musicGain.gain.setValueAtTime(
      voiceBuffer ? 0.48 : 0.85,
      Math.max(0.2, targetDur - 0.75),
    );
    musicGain.gain.linearRampToValueAtTime(0, targetDur);

    musicSrc.connect(musicGain);
    musicGain.connect(offline.destination);
    musicSrc.start(0, 0, Math.min(targetDur, musicBuffer.duration));
  }

  if (voiceBuffer) {
    const voiceSrc = offline.createBufferSource();
    voiceSrc.buffer = voiceBuffer;
    voiceSrc.playbackRate.value = safeRate;

    const voiceGain = offline.createGain();
    const maxPlayTimeline = Math.max(0.1, targetDur - voiceTimelineStart);

    // Subtle cinematic warmth / presence using gentle EQ
    const lowShelf = offline.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 175;
    lowShelf.gain.value = 2.2;

    const clarity = offline.createBiquadFilter();
    clarity.type = 'peaking';
    clarity.frequency.value = 3200;
    clarity.Q.value = 0.95;
    clarity.gain.value = 1.9;

    voiceGain.gain.setValueAtTime(0, voiceTimelineStart);
    voiceGain.gain.linearRampToValueAtTime(1.0, voiceTimelineStart + 0.04);
    voiceGain.gain.setValueAtTime(1.0, Math.max(voiceTimelineStart + 0.12, targetDur - 0.42));
    voiceGain.gain.linearRampToValueAtTime(0, targetDur);

    voiceSrc.connect(lowShelf);
    lowShelf.connect(clarity);
    clarity.connect(voiceGain);
    voiceGain.connect(offline.destination);
    voiceSrc.start(
      voiceTimelineStart,
      safeOffset,
      Math.min(maxPlayTimeline * safeRate, Math.max(0.05, voiceBuffer.duration - safeOffset)),
    );
  }

  return await offline.startRendering();
}

/**
 * Returns planar float32 stereo PCM trimmed/padded to `durationSec` (up to 20s)
 * with a gentle fade-in and 0.8s fade-out so reels end smoothly.
 */
export function renderTrimmedAudioBuffer(
  source: AudioBuffer,
  durationSec: number,
  targetSampleRate = 48000,
): {
  channels: Float32Array[];
  sampleRate: number;
  numberOfChannels: number;
  totalFrames: number;
} {
  const clampedDur = Math.max(1, Math.min(MAX_ENVELOPE_SECONDS, durationSec));
  const numberOfChannels = Math.min(2, Math.max(1, source.numberOfChannels));
  const totalFrames = Math.round(targetSampleRate * clampedDur);
  const channels: Float32Array[] = [];
  const fadeOutSamples = Math.round(targetSampleRate * 0.8);
  const fadeInSamples = Math.round(targetSampleRate * 0.12);

  for (let ch = 0; ch < numberOfChannels; ch++) {
    const src = source.getChannelData(Math.min(ch, source.numberOfChannels - 1));
    const dst = new Float32Array(totalFrames);
    const ratio = source.sampleRate / targetSampleRate;
    const srcMaxFrames = src.length;

    for (let i = 0; i < totalFrames; i++) {
      const srcPos = i * ratio;
      if (srcPos >= srcMaxFrames - 1) break;
      const idx = Math.floor(srcPos);
      const frac = srcPos - idx;
      let sample = src[idx] * (1 - frac) + src[idx + 1] * frac;

      if (i < fadeInSamples) {
        sample *= i / fadeInSamples;
      } else if (i > totalFrames - fadeOutSamples) {
        sample *= Math.max(0, (totalFrames - i) / fadeOutSamples);
      }

      dst[i] = Math.max(-1, Math.min(1, sample * 0.92));
    }
    channels.push(dst);
  }

  return { channels, sampleRate: targetSampleRate, numberOfChannels, totalFrames };
}

export function getBeatAtTime(envelope: number[] | null | undefined, timeSec: number): number {
  if (!envelope || envelope.length === 0) return 0;
  const idx = Math.min(envelope.length - 1, Math.max(0, Math.floor(timeSec * REEL_FPS)));
  return envelope[idx] ?? 0;
}
