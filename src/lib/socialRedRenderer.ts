import {
  REEL_HEIGHT,
  REEL_WIDTH,
  ReelColors,
  ReelItem,
  SceneTimings,
  resolveReelTimings,
} from '../types';
import {
  draw3DAsset,
  getVisual3DImage,
  pick3DAssetForReel,
} from './visualAssets3D';

export interface SocialRedRenderOptions {
  businessName: string;
  topic: string;
  colors: ReelColors;
  logoImage: HTMLImageElement | null;
  durationSec?: number;
  sceneTimings?: SceneTimings;
  beatEnergy?: number;
  showSafeGuides?: boolean;
}

const SAFE_LEFT = 98;
const SAFE_RIGHT = REEL_WIDTH - 98;
const SAFE_WIDTH = SAFE_RIGHT - SAFE_LEFT; // 884px
const SAFE_TOP = 210;
const SAFE_BOTTOM = 1600;
const CENTER_X = REEL_WIDTH / 2;
const CROSSFADE = 0.24;

const SANS = '"Plus Jakarta Sans", "Inter", system-ui, sans-serif';
const SERIF_ITALIC = 'italic 600';
const SERIF_FAMILY = '"Playfair Display", Georgia, serif';
const MONO = '"JetBrains Mono", monospace';

// Generated studio editorial assets matching the Social Red reference video
const ASSET_PATHS = {
  statue: '/src/assets/images/social_red_statue_1798415322444.jpg',
  executive: '/src/assets/images/social_red_executive_1798415322130.jpg',
  storefront: '/src/assets/images/social_red_storefront_1798415322084.jpg',
  studioPhoto: '/src/assets/images/social_red_studio_photo_1798415323580.jpg',
  leaves: '/src/assets/images/social_red_leaves_1798415322411.jpg',
} as const;

type AssetKey = keyof typeof ASSET_PATHS;
const loadedImages: Partial<Record<AssetKey, HTMLImageElement>> = {};
let assetsInitStarted = false;
let preloadPromise: Promise<void> | null = null;

function startLoadAssets(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (preloadPromise) return preloadPromise;
  assetsInitStarted = true;
  const entries = Object.entries(ASSET_PATHS) as Array<[AssetKey, string]>;
  preloadPromise = Promise.all(
    entries.map(
      ([key, src]) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            loadedImages[key] = img;
            resolve();
          };
          img.onerror = () => resolve();
          img.src = src;
        }),
    ),
  ).then(() => undefined);
  return preloadPromise;
}

export function preloadSocialRedAssets(): Promise<void> {
  return startLoadAssets();
}

function getAsset(key: AssetKey): HTMLImageElement | null {
  if (!assetsInitStarted) {
    void startLoadAssets();
  }
  const img = loadedImages[key];
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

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

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '').padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(clean, 16);
  if (!Number.isFinite(n)) return false;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.56;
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

function drawGridBackground(
  ctx: CanvasRenderingContext2D,
  dark: boolean,
  spacing = 84,
): void {
  ctx.fillStyle = dark ? '#0D0E11' : '#F6F6F8';
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  ctx.save();
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(17,24,39,0.075)';
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= REEL_WIDTH; x += spacing) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, REEL_HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y <= REEL_HEIGHT; y += spacing) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(REEL_WIDTH, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDarkLeaves(ctx: CanvasRenderingContext2D, t: number, alpha = 0.85): void {
  const leaves = getAsset('leaves');
  if (!leaves) return;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  ctx.globalCompositeOperation = 'screen';
  const floatY = Math.sin(t * 0.9) * 14;
  ctx.drawImage(leaves, -40, -20 + floatY, REEL_WIDTH + 80, REEL_WIDTH + 80);
  ctx.drawImage(leaves, -60, REEL_HEIGHT - REEL_WIDTH + 20 - floatY, REEL_WIDTH + 120, REEL_WIDTH + 120);
  ctx.restore();
}

function drawSweepingArc(
  ctx: CanvasRenderingContext2D,
  color: string,
  t: number,
  variant: 'top' | 'side',
  alpha = 0.8,
): void {
  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  const wave = Math.sin(t * 1.1) * 18;
  ctx.beginPath();
  if (variant === 'top') {
    ctx.moveTo(-40, 260 + wave);
    ctx.bezierCurveTo(320, 460, 740, 120, 1140, 420 - wave);
  } else {
    ctx.moveTo(1140, 620 + wave);
    ctx.bezierCurveTo(780, 740, 760, 1180, 1120, 1340 - wave);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws words synced to voiceover speech interval, highlighting keywords in vibrant crimson red.
 */
function drawCrimsonSyncedLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  centerX: number,
  startY: number,
  lineHeight: number,
  font: string,
  baseColor: string,
  accentColor: string,
  mutedColor: string,
  currentTime: number,
  speechStart: number,
  speechEnd: number,
  baseAlpha: number,
  highlightEvery = 3,
): void {
  const lineWords = lines.map((l) => l.split(/\s+/).filter(Boolean));
  const weights: number[] = [];
  for (const lw of lineWords) {
    for (const w of lw) weights.push(Math.max(1.8, w.replace(/[.,!?¿¡;:]/g, '').length + 0.8));
  }
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const span = Math.max(0.45, speechEnd - speechStart);

  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const spaceW = ctx.measureText(' ').width;

  let idx = 0;
  let accum = 0;
  for (let li = 0; li < lineWords.length; li++) {
    const words = lineWords[li];
    const widths = words.map((w) => ctx.measureText(w).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * spaceW;
    let cx = centerX - totalW / 2;
    const ly = startY + li * lineHeight;

    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const wW = widths[wi];
      const weight = weights[idx];
      const isAccent = (idx + 1) % highlightEvery === 0 || wi === words.length - 1 && li === lineWords.length - 1;
      const wStart = speechStart + (accum / totalWeight) * span;
      accum += weight;
      idx++;

      const rp = easeOutQuint(clamp((currentTime - (wStart - 0.08)) / 0.24));
      const spoken = currentTime >= wStart - 0.08;

      ctx.save();
      if (!spoken) {
        ctx.globalAlpha = clamp(baseAlpha * 0.24);
        ctx.fillStyle = mutedColor;
        ctx.fillText(word, cx, ly + 8);
      } else {
        ctx.globalAlpha = clamp(baseAlpha * (0.38 + 0.62 * rp));
        ctx.fillStyle = isAccent ? accentColor : baseColor;
        ctx.fillText(word, cx, ly + (1 - rp) * 12);
      }
      ctx.restore();
      cx += wW + spaceW;
    }
  }
  ctx.restore();
}

function drawActionBadgeIcon(
  ctx: CanvasRenderingContext2D,
  kind: 'cursor' | 'heart' | 'eye',
  cx: number,
  cy: number,
  size: number,
  accent: string,
  pop: number,
): void {
  const s = easeOutBack(clamp(pop));
  if (s <= 0.01) return;
  ctx.save();
  ctx.translate(cx, cy + (1 - clamp(pop)) * 28);
  ctx.scale(s, s);

  ctx.shadowColor = 'rgba(0,0,0,0.34)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(-size / 2, -size / 2, size, size, 24);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-size / 2 + 4, -size / 2 + 4, size - 8, size - 8, 20);
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'cursor') {
    ctx.beginPath();
    ctx.moveTo(-18, -26);
    ctx.lineTo(-18, 24);
    ctx.lineTo(-4, 12);
    ctx.lineTo(10, 30);
    ctx.lineTo(19, 25);
    ctx.lineTo(6, 7);
    ctx.lineTo(22, 5);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'heart') {
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.bezierCurveTo(-30, 2, -30, -24, -12, -24);
    ctx.bezierCurveTo(-4, -24, 0, -16, 0, -12);
    ctx.bezierCurveTo(0, -16, 4, -24, 12, -24);
    ctx.bezierCurveTo(30, -24, 30, 2, 0, 22);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(0, 0, 28, 17, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function renderSocialRedFrame(
  ctx: CanvasRenderingContext2D,
  reel: ReelItem,
  timeSec: number,
  opts: SocialRedRenderOptions,
): void {
  const timings = opts.sceneTimings ?? resolveReelTimings(reel, opts.durationSec);
  const t = clamp(timeSec, 0, timings.duration);
  const beat = clamp(opts.beatEnergy ?? 0, 0, 1);

  // Signature Social Red palette (overrides softly only if user chooses custom non-white dark color)
  const crimson = '#E11D2E';
  const brightRed = '#F01B2D';
  const ink = '#111216';
  const lightText = '#F9FAFB';
  const mutedLight = '#9CA3AF';
  const mutedDark = '#6B7280';

  const hookEnd = timings.hookEnd;
  const ideaMid = timings.hookEnd + (timings.ideaEnd - timings.hookEnd) * 0.5;
  const ideaEnd = timings.ideaEnd;
  const detailEnd = timings.hasDedicatedDetailScene ? timings.detailEnd : timings.ideaEnd;
  const detailMid = timings.hasDedicatedDetailScene
    ? ideaEnd + (detailEnd - ideaEnd) * 0.5
    : ideaEnd;

  const keywords =
    reel.keywords && reel.keywords.length >= 3
      ? reel.keywords.slice(0, 3)
      : ['Enfoque claro', 'Prueba real', 'Acción directa'];

  ctx.save();

  // ------------------------------------------------------------------
  // SHOT 1 (DARK): Hook + Crimson Trend Card + Dark Leaves
  // ------------------------------------------------------------------
  if (t < hookEnd + CROSSFADE) {
    const enter = easeOutQuint(t / 0.38);
    const exit = clamp((t - (hookEnd - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawGridBackground(ctx, true, 92);
      drawDarkLeaves(ctx, t, 0.72);
      drawSweepingArc(ctx, 'rgba(255,255,255,0.45)', t, 'top', alpha);

      const hookFit = fitText(ctx, reel.hook, SAFE_WIDTH - 20, 260, 74, 42, (s) => `800 ${s}px ${SANS}`, 1.12, 3);
      drawCrimsonSyncedLines(
        ctx,
        hookFit.lines,
        CENTER_X,
        310,
        hookFit.lineHeight,
        `800 ${hookFit.fontSize}px ${SANS}`,
        lightText,
        brightRed,
        mutedLight,
        t,
        timings.hookSpeechStart ?? 0.12,
        timings.hookSpeechEnd ?? Math.max(0.8, hookEnd - 0.18),
        alpha,
        2,
      );

      // Iconic vibrant crimson-red rounded graph card
      const cardW = 720;
      const cardH = 620;
      const cardX = CENTER_X - cardW / 2;
      const cardY = 670 + (1 - enter) * 48;
      const cardPop = easeOutBack(clamp((t - 0.08) / 0.48));

      ctx.save();
      ctx.translate(CENTER_X, cardY + cardH / 2);
      ctx.scale(0.88 + 0.12 * cardPop + beat * 0.015, 0.88 + 0.12 * cardPop + beat * 0.015);

      ctx.shadowColor = 'rgba(225, 29, 46, 0.42)';
      ctx.shadowBlur = 54;
      ctx.shadowOffsetY = 18;
      ctx.fillStyle = brightRed;
      ctx.beginPath();
      ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 42);
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.roundRect(-cardW / 2 + 12, -cardH / 2 + 12, cardW - 24, cardH - 24, 34);
      ctx.stroke();

      // Subtle inner horizontal chart grid lines
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      for (let i = 1; i <= 4; i++) {
        const gy = -cardH / 2 + (cardH / 5) * i;
        ctx.beginPath();
        ctx.moveTo(-cardW / 2 + 56, gy);
        ctx.lineTo(cardW / 2 - 56, gy);
        ctx.stroke();
      }

      // Animated jagged upward/impact line graph stroke inside red card
      const pts: Array<[number, number]> = [
        [-280, 190],
        [-195, 110],
        [-115, 140],
        [-30, 18],
        [60, 48],
        [155, -88],
        [275, -185],
      ];
      const graphP = easeOutCubic(clamp((t - 0.18) / Math.max(0.7, hookEnd * 0.65)));
      const segTotal = pts.length - 1;
      const drawTo = graphP * segTotal;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i <= Math.floor(drawTo); i++) {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
      const nextIdx = Math.floor(drawTo) + 1;
      if (nextIdx < pts.length) {
        const frac = drawTo - Math.floor(drawTo);
        const [x0, y0] = pts[nextIdx - 1];
        const [x1, y1] = pts[nextIdx];
        ctx.lineTo(x0 + (x1 - x0) * frac, y0 + (y1 - y0) * frac);
      }
      ctx.stroke();

      // Glowing tip dot
      const endIdx = Math.min(pts.length - 1, Math.floor(drawTo));
      const fracEnd = Math.min(1, drawTo - endIdx);
      const tx = endIdx < pts.length - 1 ? pts[endIdx][0] + (pts[endIdx + 1][0] - pts[endIdx][0]) * fracEnd : pts[endIdx][0];
      const ty = endIdx < pts.length - 1 ? pts[endIdx][1] + (pts[endIdx + 1][1] - pts[endIdx][1]) * fracEnd : pts[endIdx][1];
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(tx, ty, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Clean caption below card
      ctx.font = `600 30px ${MONO}`;
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((opts.businessName || 'DZ STUDIO').toUpperCase().slice(0, 26), CENTER_X, 1410);

      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 2 (LIGHT GRID): Crimson Classical Statue inside Baroque Frame
  // ------------------------------------------------------------------
  if (t >= hookEnd - CROSSFADE && t < ideaMid + CROSSFADE) {
    const localT = t - hookEnd;
    const enter = easeOutQuint(localT / 0.35);
    const exit = clamp((t - (ideaMid - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawGridBackground(ctx, false, 84);
      drawSweepingArc(ctx, crimson, t, 'side', alpha * 0.55);

      const ideaFit = fitText(ctx, reel.idea, SAFE_WIDTH - 24, 240, 68, 38, (s) => `800 ${s}px ${SANS}`, 1.12, 3);
      drawCrimsonSyncedLines(
        ctx,
        ideaFit.lines,
        CENTER_X,
        290,
        ideaFit.lineHeight,
        `800 ${ideaFit.fontSize}px ${SANS}`,
        ink,
        crimson,
        mutedDark,
        t,
        timings.ideaSpeechStart ?? hookEnd + 0.08,
        ideaMid - 0.1,
        alpha,
        3,
      );

      // Ornate minimalist charcoal/silver frame around the generated crimson statue
      const frameW = 730;
      const frameH = 730;
      const frameX = CENTER_X - frameW / 2;
      const frameY = 640 + (1 - enter) * 44;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.22)';
      ctx.shadowBlur = 42;
      ctx.shadowOffsetY = 20;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(frameX, frameY, frameW, frameH);
      ctx.restore();

      const statue = getAsset('statue');
      if (statue) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(frameX + 20, frameY + 20, frameW - 40, frameH - 40);
        ctx.clip();
        const zoom = 1.03 + Math.sin(t * 0.9) * 0.025;
        const dw = (frameW - 40) * zoom;
        const dh = (frameH - 40) * zoom;
        ctx.drawImage(statue, CENTER_X - dw / 2, frameY + frameH / 2 - dh / 2, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = crimson;
        ctx.beginPath();
        ctx.arc(CENTER_X, frameY + frameH / 2, 180, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp double editorial baroque-inspired matte border
      ctx.strokeStyle = '#3F444E';
      ctx.lineWidth = 18;
      ctx.strokeRect(frameX, frameY, frameW, frameH);
      ctx.strokeStyle = '#D1D5DB';
      ctx.lineWidth = 3;
      ctx.strokeRect(frameX + 18, frameY + 18, frameW - 36, frameH - 36);

      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 3 (DARK): Phone Mockup displaying Generated Studio Camera Shot + 3 Badges
  // ------------------------------------------------------------------
  if (t >= ideaMid - CROSSFADE && t < ideaEnd + CROSSFADE) {
    const localT = t - ideaMid;
    const enter = easeOutQuint(localT / 0.35);
    const exit = clamp((t - (ideaEnd - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawGridBackground(ctx, true, 88);
      drawDarkLeaves(ctx, t, 0.48);

      // Sleek floating white/dark smartphone mockup
      const phoneW = 630;
      const phoneH = 850;
      const phoneX = CENTER_X - phoneW / 2;
      const phoneY = 260 + (1 - enter) * 40;

      ctx.save();
      ctx.shadowColor = 'rgba(225,29,46,0.22)';
      ctx.shadowBlur = 50;
      ctx.shadowOffsetY = 24;
      ctx.fillStyle = '#0D0E12';
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(phoneX, phoneY, phoneW, phoneH, 54);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Clean profile header inside phone (no fake numbers!)
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 26px ${SANS}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText((opts.businessName || 'DZ STUDIO').slice(0, 20), phoneX + 42, phoneY + 58);

      ctx.fillStyle = brightRed;
      ctx.beginPath();
      ctx.arc(phoneX + phoneW - 46, phoneY + 58, 10, 0, Math.PI * 2);
      ctx.fill();

      // Embedded cinema camera / lens showcase image
      const imgX = phoneX + 26;
      const imgY = phoneY + 100;
      const imgW = phoneW - 52;
      const imgH = phoneH - 134;
      ctx.beginPath();
      ctx.roundRect(imgX, imgY, imgW, imgH, 30);
      ctx.clip();

      const studioImg = getAsset('studioPhoto');
      if (studioImg) {
        const s = 1.02 + Math.sin(t * 0.7) * 0.03;
        const dw = imgW * s;
        const dh = imgH * s;
        ctx.drawImage(studioImg, imgX + (imgW - dw) / 2, imgY + (imgH - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#181A20';
        ctx.fillRect(imgX, imgY, imgW, imgH);
      }
      ctx.restore();

      // 3 crisp floating action badges (cursor / heart / eye) springing beneath phone
      const badgesY = 1235;
      const gap = 190;
      drawActionBadgeIcon(ctx, 'cursor', CENTER_X - gap, badgesY, 134, brightRed, (localT - 0.14) / 0.36);
      drawActionBadgeIcon(ctx, 'heart', CENTER_X, badgesY, 134, brightRed, (localT - 0.24) / 0.36);
      drawActionBadgeIcon(ctx, 'eye', CENTER_X + gap, badgesY, 134, brightRed, (localT - 0.34) / 0.36);

      // Clean payoff keyword strip below badges
      ctx.font = `700 44px ${SANS}`;
      ctx.fillStyle = lightText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(reel.title, CENTER_X, 1410, SAFE_WIDTH - 40);

      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 4 (LIGHT): Matte-White 3D Executive Figurine + 3 Numbered Points
  // ------------------------------------------------------------------
  if (timings.hasDedicatedDetailScene && t >= ideaEnd - CROSSFADE && t < detailMid + CROSSFADE) {
    const localT = t - ideaEnd;
    const enter = easeOutQuint(localT / 0.35);
    const exit = clamp((t - (detailMid - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#F4F4F6';
      ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

      // Diagonal soft sunlit window streaks
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.translate(CENTER_X, 400);
      ctx.rotate(-0.42);
      ctx.fillRect(-700, -180, 1400, 120);
      ctx.fillRect(-700, 140, 1400, 160);
      ctx.restore();

      const detailText = (reel.detail && reel.detail.trim()) || reel.idea;
      const dFit = fitText(ctx, detailText, SAFE_WIDTH - 32, 220, 58, 34, (s) => `800 ${s}px ${SANS}`, 1.15, 3);
      drawCrimsonSyncedLines(
        ctx,
        dFit.lines,
        CENTER_X,
        250,
        dFit.lineHeight,
        `800 ${dFit.fontSize}px ${SANS}`,
        ink,
        crimson,
        mutedDark,
        t,
        timings.detailSpeechStart ?? ideaEnd + 0.08,
        detailMid - 0.1,
        alpha,
        2,
      );

      // Matching 3D illustration for the explained topic (or matte-white sculpted executive on general strategy)
      const topic3DKey = pick3DAssetForReel(reel);
      if (topic3DKey !== 'social' && topic3DKey !== 'growth' && getVisual3DImage(topic3DKey)) {
        draw3DAsset(ctx, topic3DKey, CENTER_X, 860 + (1 - enter) * 26 + Math.sin(t * 2) * 6, 560, {
          multiply: true,
        });
      } else {
        const exec = getAsset('executive');
        if (exec) {
          ctx.save();
          ctx.globalCompositeOperation = 'multiply';
          const size = 670;
          ctx.drawImage(exec, CENTER_X - size / 2, 540 + (1 - enter) * 28, size, size);
          ctx.restore();
        }
      }

      // 3 crisp numbered keyword rows beneath sculpture
      const startY = 1230;
      const rowH = 92;
      keywords.forEach((kw, idx) => {
        const rp = easeOutQuint(clamp((localT - 0.12 - idx * 0.16) / 0.36));
        if (rp <= 0.01) return;
        const ry = startY + idx * rowH + (1 - rp) * 24;
        ctx.save();
        ctx.globalAlpha = alpha * rp;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = 'rgba(225,29,46,0.38)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(SAFE_LEFT + 60, ry, SAFE_WIDTH - 120, 72, 18);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = crimson;
        ctx.font = `800 28px ${MONO}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`0${idx + 1}`, SAFE_LEFT + 94, ry + 37);

        ctx.fillStyle = ink;
        ctx.font = `700 32px ${SANS}`;
        ctx.fillText(kw, SAFE_LEFT + 162, ry + 37, SAFE_WIDTH - 260);
        ctx.restore();
      });

      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 5 (WHITE GRID): Isometric Red Storefront + Precision Crosshair
  // ------------------------------------------------------------------
  if (timings.hasDedicatedDetailScene && t >= detailMid - CROSSFADE && t < detailEnd + CROSSFADE) {
    const localT = t - detailMid;
    const enter = easeOutQuint(localT / 0.35);
    const exit = clamp((t - (detailEnd - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawGridBackground(ctx, false, 84);

      drawSweepingArc(ctx, crimson, t, 'top', alpha * 0.55);

      const labelTop = 'Tu imagen digital es';
      ctx.font = `700 44px ${SANS}`;
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(labelTop, CENTER_X, 310);

      ctx.font = `${SERIF_ITALIC} 78px ${SERIF_FAMILY}`;
      ctx.fillStyle = crimson;
      ctx.fillText('tu escaparate', CENTER_X, 375);

      // Precision crimson crosshair hairlines behind storefront
      const storeCY = 910;
      const crossSpan = 410 * easeOutCubic(clamp(localT / 0.48));
      ctx.save();
      ctx.strokeStyle = 'rgba(225, 29, 46, 0.36)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(CENTER_X - crossSpan, storeCY);
      ctx.lineTo(CENTER_X + crossSpan, storeCY);
      ctx.moveTo(CENTER_X, storeCY - crossSpan);
      ctx.lineTo(CENTER_X, storeCY + crossSpan);
      ctx.stroke();

      ctx.strokeRect(CENTER_X - 280, storeCY - 280, 560, 560);
      ctx.restore();

      const store = getAsset('storefront');
      if (store) {
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        const pop = easeOutBack(clamp(localT / 0.48));
        const sz = 620 * (0.88 + 0.12 * pop);
        ctx.drawImage(store, CENTER_X - sz / 2, storeCY - sz / 2, sz, sz);
        ctx.restore();
      }

      // Concise brand statement below storefront
      ctx.font = `800 46px ${SANS}`;
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.businessName || 'DZ Studio', CENTER_X, 1345, SAFE_WIDTH - 40);

      ctx.font = `500 28px ${SANS}`;
      ctx.fillStyle = mutedDark;
      ctx.fillText(keywords.join('  ·  '), CENTER_X, 1412, SAFE_WIDTH - 40);

      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 6 (LIGHT GRID): Closing Follow Pill + Brand Logo + Red CTA
  // ------------------------------------------------------------------
  if (t >= detailEnd - CROSSFADE) {
    const localT = t - detailEnd;
    const enter = easeOutQuint(localT / 0.4);
    if (enter > 0.01) {
      ctx.save();
      ctx.globalAlpha = enter;
      drawGridBackground(ctx, false, 84);

      // Decorative matte black corner ink swirls (reference ending echo)
      ctx.save();
      ctx.fillStyle = '#111216';
      ctx.beginPath();
      ctx.arc(REEL_WIDTH + 30, -20, 150, 0, Math.PI * 2);
      ctx.arc(-40, REEL_HEIGHT + 20, 175, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F6F6F8';
      ctx.beginPath();
      ctx.arc(REEL_WIDTH - 40, 48, 86, 0, Math.PI * 2);
      ctx.arc(46, REEL_HEIGHT - 54, 96, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Glossy crimson top button pill (SÍGUENOS / CONTACTAR)
      const pillW = 350;
      const pillH = 86;
      const pillY = 470;
      const pillPop = easeOutBack(clamp((localT - 0.1) / 0.42));
      ctx.save();
      ctx.translate(CENTER_X, pillY);
      ctx.scale(pillPop, pillPop);
      ctx.shadowColor = 'rgba(225,29,46,0.45)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = brightRed;
      ctx.beginPath();
      ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 22);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.font = `800 34px ${SANS}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SÍGUENOS', 0, 2);
      ctx.restore();

      // Centered Logo or Monogram Medallion
      const logoSize = 250;
      const logoCY = 720;
      const logoPop = easeOutBack(clamp(localT / 0.46));

      ctx.save();
      ctx.translate(CENTER_X, logoCY);
      ctx.scale(logoPop, logoPop);
      ctx.shadowColor = 'rgba(0,0,0,0.22)';
      ctx.shadowBlur = 36;
      ctx.shadowOffsetY = 16;
      ctx.fillStyle = isLightHex(opts.colors.background) ? '#FFFFFF' : '#111216';
      ctx.beginPath();
      ctx.arc(0, 0, logoSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = crimson;
      ctx.lineWidth = 6;
      ctx.stroke();

      if (opts.logoImage && opts.logoImage.complete && opts.logoImage.naturalWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, logoSize / 2 - 12, 0, Math.PI * 2);
        ctx.clip();
        const box = logoSize - 42;
        const ratio = Math.min(box / opts.logoImage.naturalWidth, box / opts.logoImage.naturalHeight);
        const dw = opts.logoImage.naturalWidth * ratio;
        const dh = opts.logoImage.naturalHeight * ratio;
        ctx.drawImage(opts.logoImage, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      } else {
        const initials = (opts.businessName || 'DZ')
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? '')
          .join('');
        ctx.font = `900 92px ${SANS}`;
        ctx.fillStyle = ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials || 'DZ', 0, 4);
      }
      ctx.restore();

      // Business name
      const bizFit = fitText(
        ctx,
        opts.businessName || 'DZ Studio',
        SAFE_WIDTH,
        150,
        78,
        42,
        (s) => `800 ${s}px ${SANS}`,
        1.08,
        2,
      );
      let y = 900;
      ctx.font = `800 ${bizFit.fontSize}px ${SANS}`;
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      bizFit.lines.forEach((line, idx) => {
        ctx.fillText(line, CENTER_X, y + idx * bizFit.lineHeight, SAFE_WIDTH);
      });
      y += bizFit.totalHeight + 34;

      // Synced CTA phrase with red highlight accent
      const ctaFit = fitText(ctx, reel.cta, SAFE_WIDTH - 48, 250, 56, 32, (s) => `700 ${s}px ${SANS}`, 1.22, 3);
      drawCrimsonSyncedLines(
        ctx,
        ctaFit.lines,
        CENTER_X,
        y,
        ctaFit.lineHeight,
        `700 ${ctaFit.fontSize}px ${SANS}`,
        ink,
        crimson,
        mutedDark,
        t,
        timings.ctaSpeechStart ?? detailEnd + 0.08,
        timings.ctaSpeechEnd ?? Math.max(detailEnd + 0.6, timings.duration - 0.45),
        enter,
        2,
      );

      // Subtle vignette frame echoing reference closing fade
      const vig = ctx.createRadialGradient(CENTER_X, 920, 460, CENTER_X, 960, 1180);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.22)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

      ctx.restore();
    }
  }

  if (opts.showSafeGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(225, 29, 46, 0.42)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(SAFE_LEFT, SAFE_TOP, SAFE_WIDTH, SAFE_BOTTOM - SAFE_TOP);
    ctx.setLineDash([]);
    ctx.fillStyle = crimson;
    ctx.fillRect(SAFE_LEFT + 12, SAFE_TOP + 12, 236, 40);
    ctx.font = `600 22px ${MONO}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Zona segura IG/TT', SAFE_LEFT + 24, SAFE_TOP + 33);
    ctx.restore();
  }

  ctx.restore();
}
