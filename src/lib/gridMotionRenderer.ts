import {
  GRID_MOTION_ACCENTS,
  REEL_HEIGHT,
  REEL_WIDTH,
  ReelColors,
  ReelItem,
  SceneTimings,
  resolveReelTimings,
} from '../types';
import {
  drawAnimatedBarChart,
  drawBullseyeTarget,
  drawDashedSpotlightMedallion,
  drawGlossySphere,
  drawPuzzleHero,
  drawSparkleShard,
} from './gridMotionHeroes';
import {
  draw3DAsset,
  getVisual3DImage,
  pick3DAssetForReel,
} from './visualAssets3D';

export interface GridMotionRenderOptions {
  businessName: string;
  topic: string;
  colors: ReelColors;
  logoImage: HTMLImageElement | null;
  durationSec?: number;
  sceneTimings?: SceneTimings;
  beatEnergy?: number;
  showSafeGuides?: boolean;
}

const SAFE_LEFT = 108;
const SAFE_RIGHT = REEL_WIDTH - 108;
const SAFE_WIDTH = SAFE_RIGHT - SAFE_LEFT; // 864px
const SAFE_TOP = 220;
const SAFE_BOTTOM = 1600;
const CENTER_X = REEL_WIDTH / 2;

const CROSSFADE = 0.28;

function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  const x = clamp(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutQuint(t: number): number {
  const x = clamp(t);
  return 1 - Math.pow(1 - x, 5);
}

function easeInOutCubic(t: number): number {
  const x = clamp(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp(t);
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function isLightBg(hex: string): boolean {
  const clean = hex.replace('#', '').padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(clean, 16);
  if (!Number.isFinite(n)) return true;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.52;
}

function getPalette(reel: ReelItem, colors: ReelColors) {
  const idx = (reel.accentPaletteIndex ?? reel.index) % GRID_MOTION_ACCENTS.length;
  const accent = GRID_MOTION_ACCENTS[Math.abs(idx)];
  const light = isLightBg(colors.background);
  const bg = light ? colors.background : '#F2F2EF';
  const useCustom = reel.index === 0 || reel.accentPaletteIndex === undefined;
  const primary = useCustom ? colors.primary || accent.primary : accent.primary;
  const secondary = useCustom ? colors.secondary || accent.secondary : accent.secondary;
  const shard = accent.shard;
  return {
    bg,
    primary,
    secondary,
    shard,
    amber: '#F59E0B',
    ink: '#111827',
    muted: '#6B7280',
  };
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  startSize: number,
  minSize: number,
  fontBuilder: (size: number) => string,
  lineHeightRatio: number,
  maxLines: number,
): { fontSize: number; lineHeight: number; lines: string[]; totalHeight: number } {
  const clean = text.trim() || ' ';
  for (let size = startSize; size >= minSize; size -= 2) {
    ctx.font = fontBuilder(size);
    const lines = wrapText(ctx, clean, maxWidth);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const lineHeight = size * lineHeightRatio;
    const totalHeight = lines.length * lineHeight;
    if (widest <= maxWidth && totalHeight <= maxHeight && lines.length <= maxLines) {
      return { fontSize: size, lineHeight, lines, totalHeight };
    }
  }
  const size = minSize;
  ctx.font = fontBuilder(size);
  const lines = wrapText(ctx, clean, maxWidth).slice(0, maxLines);
  const lineHeight = size * lineHeightRatio;
  return { fontSize: size, lineHeight, lines, totalHeight: lines.length * lineHeight };
}

function drawSyncedWords(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
  align: 'left' | 'center',
  font: string,
  activeColor: string,
  inactiveColor: string,
  currentTime: number,
  speechStart: number,
  speechEnd: number,
  baseAlpha = 1,
  accentColor?: string,
  slidePx = 10,
): void {
  const lineWordLists = lines.map((l) => l.split(/\s+/).filter(Boolean));
  const weights: number[] = [];
  for (const lw of lineWordLists) {
    for (const w of lw) weights.push(Math.max(1.8, w.replace(/[.,!?¿¡;:]/g, '').length + 0.8));
  }
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const span = Math.max(0.35, speechEnd - speechStart);

  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const spaceW = ctx.measureText(' ').width;

  let idx = 0;
  let accum = 0;

  for (let li = 0; li < lineWordLists.length; li++) {
    const words = lineWordLists[li];
    const widths = words.map((w) => ctx.measureText(w).width);
    const totalLineW =
      widths.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * spaceW;

    let cursorX = align === 'center' ? x - totalLineW / 2 : x;
    const lineY = startY + li * lineHeight;

    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const wW = widths[wi];
      const weight = weights[idx];
      const wStart = speechStart + (accum / totalWeight) * span;
      const wDur = Math.max(0.16, (weight / totalWeight) * span);
      const wEnd = wStart + wDur;
      accum += weight;
      idx++;

      const rp = easeOutQuint(clamp((currentTime - (wStart - 0.08)) / 0.22));
      const spoken = currentTime >= wStart - 0.08;
      const activeNow = currentTime >= wStart - 0.06 && currentTime <= wEnd + 0.06;

      ctx.save();
      if (!spoken) {
        ctx.globalAlpha = clamp(baseAlpha * 0.28);
        ctx.fillStyle = inactiveColor;
        ctx.fillText(word, cursorX, lineY + slidePx * 0.5);
      } else {
        ctx.globalAlpha = clamp(baseAlpha * (0.4 + 0.6 * rp));
        ctx.fillStyle = activeColor;
        ctx.fillText(word, cursorX, lineY + (1 - rp) * slidePx);
        if (accentColor && activeNow) {
          const prog = easeOutCubic(clamp((currentTime - (wStart - 0.06)) / Math.max(0.12, wDur)));
          ctx.fillStyle = accentColor;
          ctx.globalAlpha = clamp(baseAlpha * 0.8);
          ctx.beginPath();
          ctx.roundRect(cursorX, lineY + lineHeight * 0.88, wW * Math.min(1, prog * 1.15), 5, 2.5);
          ctx.fill();
        }
      }
      ctx.restore();
      cursorX += wW + spaceW;
    }
  }
  ctx.restore();
}

function drawGraphPaperBase(ctx: CanvasRenderingContext2D, bgHex: string, dim = false): void {
  const grad = ctx.createLinearGradient(0, 0, REEL_WIDTH, REEL_HEIGHT);
  if (dim) {
    grad.addColorStop(0, '#EBEBE8');
    grad.addColorStop(0.55, '#E4E4E0');
    grad.addColorStop(1, '#DCDCD8');
  } else {
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.55, bgHex);
    grad.addColorStop(1, '#EAEAE7');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  const cell = 72;
  ctx.save();
  ctx.strokeStyle = dim ? 'rgba(17, 24, 39, 0.085)' : 'rgba(17, 24, 39, 0.062)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = 0; x <= REEL_WIDTH; x += cell) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, REEL_HEIGHT);
  }
  for (let y = 0; y <= REEL_HEIGHT; y += cell) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(REEL_WIDTH, y + 0.5);
  }
  ctx.stroke();
  ctx.restore();
}

function drawDiagonalRibbon(
  ctx: CanvasRenderingContext2D,
  progress: number,
  flipped = false,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.fillStyle = 'rgba(17, 24, 39, 0.095)';
  const shift = (1 - easeOutCubic(progress)) * 120;
  ctx.beginPath();
  if (!flipped) {
    ctx.moveTo(-140, REEL_HEIGHT * 0.88 + shift);
    ctx.quadraticCurveTo(REEL_WIDTH * 0.56, REEL_HEIGHT * 0.52, REEL_WIDTH * 0.96, -20);
    ctx.quadraticCurveTo(REEL_WIDTH * 0.45, REEL_HEIGHT * 0.48, -140, REEL_HEIGHT * 0.78 + shift);
  } else {
    ctx.moveTo(REEL_WIDTH + 140, REEL_HEIGHT * 0.85 - shift);
    ctx.quadraticCurveTo(REEL_WIDTH * 0.4, REEL_HEIGHT * 0.54, 40, -20);
    ctx.quadraticCurveTo(REEL_WIDTH * 0.54, REEL_HEIGHT * 0.5, REEL_WIDTH + 140, REEL_HEIGHT * 0.76 - shift);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Figma-style dashed bounding box with solid black corner & midpoint handles
 * matching Shot 5 of the reference video exactly.
 */
function drawSelectionTagBox(
  ctx: CanvasRenderingContext2D,
  label: string,
  cx: number,
  cy: number,
  width: number,
  height: number,
  progress: number,
): void {
  if (progress <= 0.01) return;
  const p = easeOutBack(clamp(progress));

  ctx.save();
  ctx.globalAlpha = clamp(progress * 1.45);
  ctx.translate(cx, cy + (1 - easeOutCubic(progress)) * 16);
  ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);

  const x = -width / 2;
  const y = -height / 2;

  ctx.fillStyle = 'rgba(244, 244, 241, 0.94)';
  ctx.fillRect(x, y, width, height);

  ctx.strokeStyle = '#1F2937';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 9]);
  ctx.strokeRect(x, y, width, height);
  ctx.setLineDash([]);

  const handles: Array<[number, number]> = [
    [x, y],
    [x + width, y],
    [x, y + height],
    [x + width, y + height],
    [0, y],
    [0, y + height],
  ];
  ctx.fillStyle = '#0F172A';
  for (const [ax, ay] of handles) {
    ctx.beginPath();
    ctx.arc(ax, ay, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  const fit = fitText(
    ctx,
    label,
    width - 52,
    height - 20,
    56,
    32,
    (s) => `italic 600 ${s}px "Playfair Display", Georgia, serif`,
    1.1,
    1,
  );
  ctx.font = `italic 600 ${fit.fontSize}px "Playfair Display", Georgia, serif`;
  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fit.lines[0], 0, 2, width - 48);

  ctx.restore();
}

function drawSceneProgressBar(
  ctx: CanvasRenderingContext2D,
  t: number,
  timings: SceneTimings,
  primary: string,
  businessName: string,
): void {
  const ranges: Array<[number, number]> = timings.hasDedicatedDetailScene
    ? [
        [0, timings.hookEnd],
        [timings.hookEnd, timings.ideaEnd],
        [timings.ideaEnd, timings.detailEnd],
        [timings.detailEnd, timings.duration],
      ]
    : [
        [0, timings.hookEnd],
        [timings.hookEnd, timings.ideaEnd],
        [timings.ideaEnd, timings.duration],
      ];

  const barY = 132;
  const gap = 12;
  const segW = (SAFE_WIDTH - gap * (ranges.length - 1)) / ranges.length;

  ctx.save();
  ranges.forEach(([s, e], i) => {
    const x = SAFE_LEFT + i * (segW + gap);
    ctx.fillStyle = 'rgba(17, 24, 39, 0.14)';
    ctx.beginPath();
    ctx.roundRect(x, barY, segW, 5.5, 3);
    ctx.fill();
    const ratio = clamp((t - s) / Math.max(0.1, e - s));
    if (ratio > 0) {
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.roundRect(x, barY, segW * ratio, 5.5, 3);
      ctx.fill();
    }
  });

  const label = (businessName || 'DZ Reels').toUpperCase();
  ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(17, 24, 39, 0.54)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 28), CENTER_X, barY + 40);
  ctx.restore();
}

function getKeywords(reel: ReelItem): string[] {
  if (reel.keywords && reel.keywords.length >= 3) {
    return reel.keywords.slice(0, 3);
  }
  return ['Luz natural', 'Encuadre claro', 'Ritmo limpio'];
}

function splitWordsHalf(text: string): [string, string] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [text.trim(), ''];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

/**
 * Exact 6-shot choreography copied faithfully from the attached reference video:
 *  Shot 1: Solid Cobalt Sharp Rectangle + Glossy Lime 3D Sphere -> Whip Zoom UP!
 *  Shot 2: Diagonal Grey Ribbon + Lime Corner Shards + Mixed Bold/Italic Stack
 *  Shot 3: Dimmed Grid + Dashed Circular Spotlight Emblem + Glowing Amber Keyword Highlight
 *  Shot 4: Purple Sparkle Shard + Stacked Left Type + Purple Circle-to-Puzzle Hero
 *  Shot 5: Top-Left Italic Lead + 4-Color Gradient Bar Chart + Rising Arrow + 3 Figma Dashed Boxes
 *  Shot 6: Intersecting Ribbons Bridge -> Angled 3D Red Bullseye + Flying Arrow (or Logo Spotlight) + Brand Bar
 */
export function renderGridMotionFrame(
  ctx: CanvasRenderingContext2D,
  reel: ReelItem,
  timeSec: number,
  opts: GridMotionRenderOptions,
): void {
  const timings = opts.sceneTimings ?? resolveReelTimings(reel, opts.durationSec);
  const t = clamp(timeSec, 0, timings.duration);
  const beat = clamp(opts.beatEnergy ?? 0, 0, 1);
  const palette = getPalette(reel, opts.colors);
  const keywords = getKeywords(reel);

  // Derive 6 sequential beat boundaries tightly locked to the real voiceover timings!
  const hookDur = Math.max(1.8, timings.hookEnd);
  const s1End = Number((hookDur * 0.62).toFixed(2)); // Cobalt box + lime sphere whip zoom up
  const s2End = timings.hookEnd; // Diagonal ribbon + mixed editorial bridge

  const ideaDur = Math.max(2.0, timings.ideaEnd - timings.hookEnd);
  const s3End = Number((timings.hookEnd + ideaDur * 0.6).toFixed(2)); // Dashed spotlight + glowing amber focal word
  const s4End = timings.ideaEnd; // Purple shard + circle-to-puzzle morph

  const hasDetail = timings.hasDedicatedDetailScene;
  const s5End = hasDetail ? timings.detailEnd : timings.ideaEnd; // Bar chart + 3 Figma selection boxes
  const ctaDur = Math.max(1.6, timings.duration - s5End);
  const s6BridgeEnd = Number((s5End + ctaDur * 0.34).toFixed(2)); // Intersecting ribbons bridge

  const hookStart = timings.hookSpeechStart ?? 0.12;
  const hookSpeakEnd = timings.hookSpeechEnd ?? Math.max(0.8, timings.hookEnd - 0.16);
  const ideaStart = timings.ideaSpeechStart ?? timings.hookEnd + 0.06;
  const ideaSpeakEnd = timings.ideaSpeechEnd ?? Math.max(ideaStart + 0.8, timings.ideaEnd - 0.16);
  const detailStart = timings.detailSpeechStart ?? timings.ideaEnd + 0.06;
  const detailSpeakEnd = timings.detailSpeechEnd ?? Math.max(detailStart + 0.8, timings.detailEnd - 0.16);
  const ctaStart = timings.ctaSpeechStart ?? s5End + 0.06;
  const ctaSpeakEnd = timings.ctaSpeechEnd ?? Math.max(ctaStart + 0.8, timings.duration - 0.45);

  const inDimmedSection = t >= s2End - 0.08 && t < s3End + 0.08;

  ctx.save();
  ctx.clearRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
  drawGraphPaperBase(ctx, palette.bg, inDimmedSection);
  drawSceneProgressBar(ctx, t, timings, palette.primary, opts.businessName);

  // =========================================================================
  // SHOT 1 (0 -> s1End): Sharp Cobalt Hook Rectangle + Glossy Lime Sphere -> Zoom Up
  // =========================================================================
  if (t < s1End + CROSSFADE) {
    const popIn = easeOutBack(clamp(t / 0.38));
    const zoomP = t > s1End - 0.28 ? easeInOutCubic(clamp((t - (s1End - 0.28)) / 0.42)) : 0;
    const alpha = clamp(easeOutCubic(t / 0.2) * (1 - zoomP * 1.15));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(CENTER_X, 920 - zoomP * 680);
      const scale = (0.88 + 0.12 * popIn) * (1 + zoomP * 2.4);
      ctx.scale(scale, scale);

      const boxW = 816;
      const hookFit = fitText(
        ctx,
        reel.hook,
        boxW - 92,
        400,
        94,
        46,
        (s) => `800 ${s}px "Plus Jakarta Sans", sans-serif`,
        1.1,
        3,
      );
      const boxH = Math.max(380, Math.min(500, hookFit.totalHeight + 148));

      // Sharp square rectangle just like the reference video!
      ctx.shadowColor = 'rgba(17, 24, 39, 0.22)';
      ctx.shadowBlur = 42;
      ctx.shadowOffsetY = 24;
      ctx.fillStyle = palette.primary;
      ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
      ctx.shadowColor = 'transparent';

      drawSyncedWords(
        ctx,
        hookFit.lines,
        0,
        -hookFit.totalHeight / 2 + 4,
        hookFit.lineHeight,
        'center',
        `800 ${hookFit.fontSize}px "Plus Jakarta Sans", sans-serif`,
        '#FFFFFF',
        'rgba(255,255,255,0.68)',
        t,
        hookStart,
        Math.min(s1End, hookSpeakEnd),
        1,
        palette.secondary,
        8,
      );

      // Glossy 3D sphere perched on top-right corner
      const sphereBounce = Math.sin(t * 4.4) * 7 + beat * 9;
      drawGlossySphere(ctx, boxW / 2 - 44, -boxH / 2 + 12 - sphereBounce, 78, palette.secondary);

      ctx.restore();
    }
  }

  // =========================================================================
  // SHOT 2 (s1End -> s2End): Diagonal Grey Ribbon + Lime Shards + Mixed Editorial Title
  // =========================================================================
  if (t >= s1End - 0.14 && t < s2End + CROSSFADE) {
    const enterP = easeOutQuint(clamp((t - (s1End - 0.14)) / 0.36));
    const exitP = t > s2End - 0.2 ? easeInOutCubic(clamp((t - (s2End - 0.2)) / 0.28)) : 0;
    const alpha = clamp(enterP * (1 - exitP));

    if (alpha > 0.01) {
      drawDiagonalRibbon(ctx, enterP, false, alpha);

      drawSparkleShard(
        ctx,
        68 - (1 - enterP) * 90,
        240,
        118,
        -0.38 + enterP * 0.2,
        palette.secondary,
        '#4D7C0F',
        alpha,
      );
      drawSparkleShard(
        ctx,
        REEL_WIDTH - 64 + (1 - enterP) * 90,
        1540,
        136,
        0.42 - enterP * 0.2,
        palette.secondary,
        '#65A30D',
        alpha,
      );

      const titleText = (reel.title || reel.hook).trim();
      const [firstHalf, secondHalf] = splitWordsHalf(titleText);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(0, -exitP * 32);

      const fitA = fitText(
        ctx,
        firstHalf,
        SAFE_WIDTH,
        220,
        112,
        54,
        (s) => `800 ${s}px "Plus Jakarta Sans", sans-serif`,
        1.04,
        2,
      );
      let y = 760 - fitA.totalHeight * 0.6;
      const slideInA = (1 - enterP) * 70;
      ctx.font = `800 ${fitA.fontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = palette.primary;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      fitA.lines.forEach((line, idx) => {
        ctx.fillText(line, SAFE_LEFT + slideInA, y + idx * fitA.lineHeight, SAFE_WIDTH);
      });
      y += fitA.totalHeight + 8;

      if (secondHalf) {
        const fitB = fitText(
          ctx,
          secondHalf,
          SAFE_WIDTH - 36,
          200,
          96,
          48,
          (s) => `italic 600 ${s}px "Playfair Display", Georgia, serif`,
          1.1,
          2,
        );
        const slideInB = (1 - enterP) * -56;
        ctx.font = `italic 600 ${fitB.fontSize}px "Playfair Display", Georgia, serif`;
        ctx.fillStyle = palette.ink;
        fitB.lines.forEach((line, idx) => {
          ctx.fillText(line, SAFE_LEFT + 32 + slideInB, y + idx * fitB.lineHeight, SAFE_WIDTH - 36);
        });
      }

      ctx.restore();
    }
  }

  // =========================================================================
  // SHOT 3 (s2End -> s3End): Dimmed Grid + Dashed Spotlight Emblem + Glowing Amber Highlight
  // =========================================================================
  if (t >= s2End - 0.14 && t < s3End + CROSSFADE) {
    const enterP = easeOutQuint(clamp((t - (s2End - 0.14)) / 0.38));
    const exitP = t > s3End - 0.22 ? easeInOutCubic(clamp((t - (s3End - 0.22)) / 0.28)) : 0;
    const alpha = clamp(enterP * (1 - exitP));

    if (alpha > 0.01) {
      const lt = Math.max(0, t - s2End);
      const dur = Math.max(1.0, s3End - s2End);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(0, (1 - enterP) * 28 - exitP * 28);

      // Top mixed stack (bold sans over italic serif, exact reference layout)
      const [ideaLead, ideaRest] = splitWordsHalf(reel.idea);
      const leadFit = fitText(
        ctx,
        ideaLead,
        SAFE_WIDTH,
        160,
        66,
        38,
        (s) => `800 ${s}px "Plus Jakarta Sans", sans-serif`,
        1.1,
        2,
      );
      ctx.font = `800 ${leadFit.fontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      let topY = SAFE_TOP + 68;
      leadFit.lines.forEach((line, idx) => {
        ctx.fillText(line, CENTER_X, topY + idx * leadFit.lineHeight, SAFE_WIDTH);
      });
      topY += leadFit.totalHeight + 6;

      // Center signature dashed circular spotlight framing the matching 3D studio object
      const spotY = Math.max(topY + 250, 825);
      const visual3DKey = pick3DAssetForReel(reel);
      if (getVisual3DImage(visual3DKey)) {
        const ringP = easeOutQuint(clamp((lt + 0.1) / 0.52));
        ctx.save();
        ctx.translate(CENTER_X, spotY);
        ctx.rotate(lt * 0.18);
        ctx.strokeStyle = palette.ink;
        ctx.globalAlpha = 0.55 * ringP;
        ctx.lineWidth = 4;
        ctx.setLineDash([14, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, 224, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        draw3DAsset(ctx, visual3DKey, CENTER_X, spotY + Math.sin(t * 2.1) * 7, 392 * (0.86 + 0.14 * ringP), {
          circularPlate: true,
          plateColor: '#FFFFFF',
          shadow: true,
        });
      } else {
        drawDashedSpotlightMedallion(
          ctx,
          reel.iconTheme,
          CENTER_X,
          spotY,
          clamp((lt + 0.1) / Math.max(0.9, dur * 0.6)),
          palette.primary,
          palette.secondary,
        );
      }

      // Signature warm amber highlight word (replaces fake counter with REAL concept keyword!)
      const glowY = spotY + 275;
      const kwFit = fitText(
        ctx,
        keywords[0].toUpperCase(),
        SAFE_WIDTH - 24,
        150,
        92,
        44,
        (s) => `800 ${s}px "Plus Jakarta Sans", sans-serif`,
        1.05,
        1,
      );
      ctx.save();
      ctx.shadowColor = 'rgba(245, 158, 11, 0.42)';
      ctx.shadowBlur = 24;
      ctx.font = `800 ${kwFit.fontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = palette.amber;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(kwFit.lines[0], CENTER_X, glowY, SAFE_WIDTH - 24);
      ctx.restore();

      // Rest of `reel.idea` synced smoothly right underneath in Playfair Display italic
      if (ideaRest) {
        const restFit = fitText(
          ctx,
          ideaRest,
          SAFE_WIDTH - 36,
          220,
          64,
          36,
          (s) => `italic 600 ${s}px "Playfair Display", Georgia, serif`,
          1.18,
          3,
        );
        drawSyncedWords(
          ctx,
          restFit.lines,
          CENTER_X,
          glowY + kwFit.lineHeight + 24,
          restFit.lineHeight,
          'center',
          `italic 600 ${restFit.fontSize}px "Playfair Display", Georgia, serif`,
          palette.ink,
          palette.muted,
          t,
          ideaStart,
          Math.min(s3End + 0.15, ideaSpeakEnd),
          1,
          palette.primary,
          8,
        );
      }

      ctx.restore();
    }
  }

  // =========================================================================
  // SHOT 4 (s3End -> s4End): Purple Corner Shard + Left Stacked Type + Puzzle Piece Hero
  // =========================================================================
  if (t >= s3End - 0.12 && t < s4End + CROSSFADE) {
    const enterP = easeOutQuint(clamp((t - (s3End - 0.12)) / 0.36));
    const exitP = t > s4End - 0.22 ? easeInOutCubic(clamp((t - (s4End - 0.22)) / 0.28)) : 0;
    const alpha = clamp(enterP * (1 - exitP));

    if (alpha > 0.01) {
      const lt = Math.max(0, t - s3End);
      const dur = Math.max(0.9, s4End - s3End);

      drawSparkleShard(
        ctx,
        REEL_WIDTH - 76,
        248 + Math.sin(t * 1.4) * 12,
        126,
        0.24 + lt * 0.22,
        '#C084FC',
        '#7E22CE',
        alpha,
      );

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(0, (1 - enterP) * 28 - exitP * 28);

      const bridgeText = hasDetail && reel.detail ? reel.detail : reel.idea;
      const [bTop, bBot] = splitWordsHalf(bridgeText);

      const topFit = fitText(
        ctx,
        bTop,
        SAFE_WIDTH - 40,
        180,
        66,
        38,
        (s) => `italic 600 ${s}px "Playfair Display", Georgia, serif`,
        1.14,
        2,
      );
      let y = SAFE_TOP + 130;
      ctx.font = `italic 600 ${topFit.fontSize}px "Playfair Display", Georgia, serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      topFit.lines.forEach((line, idx) => {
        ctx.fillText(line, SAFE_LEFT, y + idx * topFit.lineHeight, SAFE_WIDTH - 40);
      });
      y += topFit.totalHeight + 12;

      if (bBot) {
        const botFit = fitText(
          ctx,
          bBot,
          SAFE_WIDTH - 24,
          260,
          86,
          44,
          (s) => `800 ${s}px "Plus Jakarta Sans", sans-serif`,
          1.08,
          3,
        );
        drawSyncedWords(
          ctx,
          botFit.lines,
          SAFE_LEFT,
          y,
          botFit.lineHeight,
          'left',
          `800 ${botFit.fontSize}px "Plus Jakarta Sans", sans-serif`,
          palette.ink,
          palette.muted,
          t,
          hasDetail ? detailStart : Math.max(ideaStart, s3End),
          hasDetail ? Math.min(s4End + 1.2, detailSpeakEnd) : ideaSpeakEnd,
          1,
          '#9333EA',
          10,
        );
      }

      // Signature interlocking purple puzzle piece + snapping dot!
      drawPuzzleHero(
        ctx,
        CENTER_X + 12,
        1225,
        clamp((lt + 0.08) / Math.max(0.85, dur * 0.72)),
        palette.primary === '#1E12A8' ? '#7E22CE' : palette.primary,
        '#C084FC',
      );

      ctx.restore();
    }
  }

  // =========================================================================
  // SHOT 5 (s4End -> s5End, for 15s / 20s): 4-Color Bar Chart + Trend Arrow + 3 Figma Boxes
  // =========================================================================
  if (hasDetail && t >= s4End - 0.12 && t < s5End + CROSSFADE) {
    const enterP = easeOutQuint(clamp((t - (s4End - 0.12)) / 0.36));
    const exitP = t > s5End - 0.22 ? easeInOutCubic(clamp((t - (s5End - 0.22)) / 0.28)) : 0;
    const alpha = clamp(enterP * (1 - exitP));

    if (alpha > 0.01) {
      const lt = Math.max(0, t - s4End);
      const dur = Math.max(1.4, s5End - s4End);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(0, (1 - enterP) * 28 - exitP * 28);

      const leadText = (reel.detail && reel.detail.trim()) || reel.idea;
      const leadFit = fitText(
        ctx,
        leadText,
        SAFE_WIDTH - 40,
        180,
        58,
        36,
        (s) => `italic 600 ${s}px "Playfair Display", Georgia, serif`,
        1.16,
        2,
      );
      drawSyncedWords(
        ctx,
        leadFit.lines,
        SAFE_LEFT,
        SAFE_TOP + 34,
        leadFit.lineHeight,
        'left',
        `italic 600 ${leadFit.fontSize}px "Playfair Display", Georgia, serif`,
        palette.ink,
        palette.muted,
        t,
        detailStart,
        detailSpeakEnd,
        1,
        palette.primary,
        8,
      );

      // Glossy 3D growth bar chart / matching 3D explanatory object above the 3 dashed boxes
      const chartY = Math.max(SAFE_TOP + leadFit.totalHeight + 250, 745);
      const chartAssetKey = pick3DAssetForReel(reel) === 'wedding' || pick3DAssetForReel(reel) === 'camera' || pick3DAssetForReel(reel) === 'video' || pick3DAssetForReel(reel) === 'sports'
        ? pick3DAssetForReel(reel)
        : 'growth';
      if (getVisual3DImage(chartAssetKey)) {
        const pop3d = easeOutBack(clamp((lt + 0.08) / 0.56));
        draw3DAsset(ctx, chartAssetKey, CENTER_X, chartY - 12 + Math.sin(t * 1.9) * 6, 390 * (0.85 + 0.15 * pop3d), {
          multiply: true,
        });
      } else {
        drawAnimatedBarChart(
          ctx,
          CENTER_X,
          chartY,
          clamp((lt + 0.08) / Math.max(1.0, dur * 0.58)),
          palette.primary,
        );
      }

      // 3 stacked Figma dashed selection boxes with circular anchor handles
      const boxW = Math.min(SAFE_WIDTH - 140, 590);
      const boxH = 114;
      const boxGap = 28;
      const boxesStartY = Math.min(SAFE_BOTTOM - (boxH * 3 + boxGap * 2) - 30, chartY + 235);
      const kwSpan = Math.max(0.8, detailSpeakEnd - detailStart);

      keywords.forEach((word, idx) => {
        const trigger = detailStart + 0.12 + (idx / 3) * kwSpan * 0.78;
        const bp = clamp((t - trigger) / 0.42);
        drawSelectionTagBox(
          ctx,
          word,
          CENTER_X,
          boxesStartY + idx * (boxH + boxGap) + boxH / 2,
          boxW,
          boxH,
          bp,
        );
      });

      ctx.restore();
    }
  }

  // =========================================================================
  // SHOT 6A (s5End -> s6BridgeEnd): Intersecting Ribbons + Opposing Purple Shards Bridge
  // =========================================================================
  if (t >= s5End - 0.12 && t < s6BridgeEnd + 0.16) {
    const enterP = easeOutQuint(clamp((t - (s5End - 0.12)) / 0.34));
    const exitP =
      t > s6BridgeEnd - 0.16 ? easeInOutCubic(clamp((t - (s6BridgeEnd - 0.16)) / 0.24)) : 0;
    const alpha = clamp(enterP * (1 - exitP));

    if (alpha > 0.01) {
      drawDiagonalRibbon(ctx, enterP, false, alpha * 0.9);
      drawDiagonalRibbon(ctx, enterP, true, alpha * 0.9);

      drawSparkleShard(
        ctx,
        148,
        350,
        122,
        -0.3 + (t - s5End) * 0.2,
        '#C084FC',
        '#581C87',
        alpha,
      );
      drawSparkleShard(
        ctx,
        REEL_WIDTH - 130,
        1500,
        144,
        0.35 - (t - s5End) * 0.18,
        '#C084FC',
        '#581C87',
        alpha,
      );

      const [ctaLead] = splitWordsHalf(reel.cta);
      const bridgeFit = fitText(
        ctx,
        ctaLead,
        SAFE_WIDTH - 48,
        240,
        82,
        44,
        (s) => `italic 600 ${s}px "Playfair Display", Georgia, serif`,
        1.18,
        3,
      );
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `italic 600 ${bridgeFit.fontSize}px "Playfair Display", Georgia, serif`;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const cy = 940 - bridgeFit.totalHeight / 2 + bridgeFit.lineHeight / 2;
      bridgeFit.lines.forEach((line, idx) => {
        ctx.fillText(line, CENTER_X, cy + idx * bridgeFit.lineHeight, SAFE_WIDTH - 48);
      });
      ctx.restore();
    }
  }

  // =========================================================================
  // SHOT 6B (s6BridgeEnd -> duration): 3D Bullseye Target + Flying Arrow (or Logo) + Brand Bar
  // =========================================================================
  if (t >= s6BridgeEnd - 0.12) {
    const lt = Math.max(0, t - s6BridgeEnd);
    const enterP = easeOutQuint(clamp((t - (s6BridgeEnd - 0.12)) / 0.4));

    ctx.save();
    ctx.globalAlpha = clamp(enterP);
    ctx.translate(0, (1 - enterP) * 28);

    const ctaWords = reel.cta.trim().split(/\s+/).filter(Boolean);
    const highlightWord = ctaWords.length > 1 ? ctaWords.pop()! : '';
    const leadPhrase = ctaWords.join(' ') || reel.cta;

    const leadFit = fitText(
      ctx,
      leadPhrase,
      SAFE_WIDTH - 40,
      190,
      72,
      40,
      (s) => `italic 600 ${s}px "Playfair Display", Georgia, serif`,
      1.16,
      2,
    );
    let y = 355;
    drawSyncedWords(
      ctx,
      leadFit.lines,
      CENTER_X,
      y,
      leadFit.lineHeight,
      'center',
      `italic 600 ${leadFit.fontSize}px "Playfair Display", Georgia, serif`,
      palette.ink,
      palette.muted,
      t,
      ctaStart,
      Math.max(ctaStart + 0.4, ctaSpeakEnd - 0.35),
      1,
      palette.primary,
      8,
    );
    y += leadFit.totalHeight + 8;

    if (highlightWord) {
      const pop = easeOutBack(clamp((lt + 0.04) / 0.42));
      ctx.save();
      ctx.translate(CENTER_X, y + 48);
      ctx.scale(0.86 + 0.14 * pop, 0.86 + 0.14 * pop);
      ctx.font = '800 94px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = palette.primary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(highlightWord.toUpperCase(), 0, 0, SAFE_WIDTH);
      ctx.restore();
      y += 120;
    }

    const visualY = Math.max(y + 230, 965);
    if (opts.logoImage && opts.logoImage.complete && opts.logoImage.naturalWidth > 0) {
      const ringPop = easeOutBack(clamp((lt + 0.05) / 0.52));
      ctx.save();
      ctx.translate(CENTER_X, visualY);
      ctx.scale(0.88 + 0.12 * ringPop, 0.88 + 0.12 * ringPop);

      ctx.strokeStyle = 'rgba(17, 24, 39, 0.42)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, 212 + beat * 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.shadowColor = 'rgba(17, 24, 39, 0.2)';
      ctx.shadowBlur = 38;
      ctx.shadowOffsetY = 20;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 162, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'transparent';

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 146, 0, Math.PI * 2);
      ctx.clip();
      const box = 236;
      const ratio = Math.min(box / opts.logoImage.naturalWidth, box / opts.logoImage.naturalHeight);
      const dw = opts.logoImage.naturalWidth * ratio;
      const dh = opts.logoImage.naturalHeight * ratio;
      ctx.drawImage(opts.logoImage, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();

      drawGlossySphere(ctx, 138, -124, 44, palette.secondary);
      ctx.restore();
    } else {
      // Exact red angled 3D bullseye target + flying arrow hitting center!
      drawBullseyeTarget(ctx, CENTER_X, visualY, clamp((lt + 0.06) / 1.05), '#B91C1C', 1.24);
    }

    const brandName = (opts.businessName || 'Tu Negocio').trim();
    const plateY = Math.min(SAFE_BOTTOM - 155, visualY + 275);
    const plateW = Math.min(SAFE_WIDTH - 40, 740);
    const plateH = 112;
    const plateP = easeOutQuint(clamp((lt - 0.1) / 0.42));

    ctx.save();
    ctx.globalAlpha = clamp(enterP * plateP);
    ctx.translate(CENTER_X, plateY + plateH / 2 + (1 - plateP) * 20);
    ctx.shadowColor = 'rgba(0,0,0,0.18)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = palette.primary;
    ctx.fillRect(-plateW / 2, -plateH / 2, plateW, plateH);
    ctx.shadowColor = 'transparent';

    ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandName, 0, 2, plateW - 56);
    ctx.restore();

    ctx.restore();
  }

  if (opts.showSafeGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(17, 24, 39, 0.42)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(SAFE_LEFT, SAFE_TOP, SAFE_WIDTH, SAFE_BOTTOM - SAFE_TOP);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(17, 24, 39, 0.85)';
    ctx.fillRect(SAFE_LEFT + 12, SAFE_TOP + 12, 236, 40);
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Zona segura IG/TT', SAFE_LEFT + 24, SAFE_TOP + 33);
    ctx.restore();
  }

  ctx.restore();
}
