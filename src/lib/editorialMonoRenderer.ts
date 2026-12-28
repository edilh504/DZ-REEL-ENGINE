import {
  REEL_HEIGHT,
  REEL_WIDTH,
  ReelColors,
  ReelItem,
  SceneTimings,
  resolveReelTimings,
} from '../types';
import { drawThemeIcon } from './reelIcons';
import {
  Visual3DKey,
  draw3DAsset,
  getVisual3DImage,
  pick3DAssetForReel,
} from './visualAssets3D';

export interface EditorialMonoRenderOptions {
  businessName: string;
  topic: string;
  colors: ReelColors;
  logoImage: HTMLImageElement | null;
  durationSec?: number;
  sceneTimings?: SceneTimings;
  beatEnergy?: number;
  showSafeGuides?: boolean;
}

const SAFE_LEFT = 104;
const SAFE_RIGHT = REEL_WIDTH - 104;
const SAFE_WIDTH = SAFE_RIGHT - SAFE_LEFT; // 872px
const SAFE_TOP = 210;
const SAFE_BOTTOM = 1600;
const CENTER_X = REEL_WIDTH / 2;

const CROSSFADE = 0.28;

let cachedMaskCanvas: HTMLCanvasElement | null = null;
function getStencilMaskCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!cachedMaskCanvas) {
    cachedMaskCanvas = document.createElement('canvas');
    cachedMaskCanvas.width = 960;
    cachedMaskCanvas.height = 560;
  }
  return cachedMaskCanvas;
}

let asset3DForPoster: Visual3DKey | null = null;

const SANS = '"Plus Jakarta Sans", "Inter", system-ui, sans-serif';
const SERIF_ITALIC = 'italic 600';
const SERIF_FAMILY = '"Playfair Display", Georgia, "Times New Roman", serif';
const MONO = '"JetBrains Mono", monospace';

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
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '').padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(clean, 16);
  if (!Number.isFinite(n)) return true;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.58;
}

function getMonoPalette(colors: ReelColors) {
  const paper = isLightHex(colors.background) ? colors.background : '#E6E6E8';
  const ink = '#14171D';
  const plateBg = '#151921';
  const accent = isLightHex(colors.primary) ? '#14171D' : colors.primary;
  return {
    paper,
    paperEdge: '#D8D9DE',
    paperLight: '#F3F3F5',
    ink,
    inkMuted: '#4B5563',
    inkSoft: '#6B7280',
    plateBg,
    accent,
    ribbon: 'rgba(20, 23, 29, 0.22)',
    ribbonDark: '#1E222A',
    chromeLight: '#F5F6F8',
    chromeMid: '#9CA3AF',
    chromeDark: '#262B33',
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

function splitLeadAndHighlight(text: string): { lead: string; highlight: string } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return { lead: text.trim(), highlight: '' };
  if (words.length === 2) return { lead: words[0], highlight: words[1] };
  const cut = Math.max(1, Math.min(3, Math.ceil(words.length * 0.42)));
  return {
    lead: words.slice(0, cut).join(' '),
    highlight: words.slice(cut).join(' '),
  };
}

function drawPaperBackdrop(ctx: CanvasRenderingContext2D, pal: ReturnType<typeof getMonoPalette>, t: number): void {
  // Base studio paper wash
  const base = ctx.createLinearGradient(0, 0, REEL_WIDTH * 0.35, REEL_HEIGHT);
  base.addColorStop(0, pal.paperLight);
  base.addColorStop(0.5, pal.paper);
  base.addColorStop(1, pal.paperEdge);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  // Subtle moving studio softbox pool
  const gx = CENTER_X + Math.sin(t * 0.4) * 90;
  const gy = 760 + Math.cos(t * 0.35) * 60;
  const rad = ctx.createRadialGradient(gx, gy, 80, gx, gy, 980);
  rad.addColorStop(0, 'rgba(255,255,255,0.46)');
  rad.addColorStop(1, 'rgba(20,23,29,0.06)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
}

/**
 * Minimalist editorial barcode stamp from the reference video.
 */
function drawBarcodeStamp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  width: number,
  height: number,
  seed: number,
  alpha = 1,
): void {
  const pattern = [3, 1, 2, 1, 4, 1, 2, 2, 1, 3, 1, 1, 4, 2, 1, 2, 1, 3, 2, 1, 1, 3, 1, 2, 4, 1, 2, 1, 3];
  const totalUnits = pattern.reduce((a, b) => a + b + 1, 0);
  const unitW = width / totalUnits;
  let x = cx - width / 2;

  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  ctx.shadowColor = 'rgba(0,0,0,0.14)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#14171D';
  for (let i = 0; i < pattern.length; i++) {
    const idx = (i + Math.abs(seed)) % pattern.length;
    const barW = pattern[idx] * unitW * 0.92;
    if (i % 2 === 0 || idx > 2) {
      ctx.fillRect(x, y, barW, height);
    }
    x += (pattern[idx] + 1) * unitW;
  }
  ctx.restore();
}

/**
 * Matte-black sharp corner chevron blades seen across Shots 3, 4, and 6 of the reference.
 */
function drawCornerBlades(
  ctx: CanvasRenderingContext2D,
  progress: number,
  drift = 0,
  alpha = 1,
): void {
  const p = easeOutQuint(progress);
  const slide = (1 - p) * 160;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha * p);
  ctx.strokeStyle = '#14171D';
  ctx.lineWidth = 34;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 12;

  // Top-right angled blade
  ctx.beginPath();
  ctx.moveTo(REEL_WIDTH - 220 + slide, -40 + drift);
  ctx.lineTo(REEL_WIDTH - 46 + slide, 118 + drift);
  ctx.lineTo(REEL_WIDTH + 60 + slide, 44 + drift);
  ctx.stroke();

  // Bottom-left angled blade
  ctx.beginPath();
  ctx.moveTo(-60 - slide, REEL_HEIGHT - 120 - drift);
  ctx.lineTo(96 - slide, REEL_HEIGHT - 188 - drift);
  ctx.lineTo(240 - slide, REEL_HEIGHT + 30 - drift);
  ctx.stroke();

  ctx.restore();
}

/**
 * Thin sweeping organic ink ribbon curving across the studio paper.
 */
function drawInkRibbon(
  ctx: CanvasRenderingContext2D,
  t: number,
  variant: 'hook' | 'bottom' | 'crescent',
  alpha = 1,
  color = 'rgba(20, 23, 29, 0.28)',
): void {
  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  ctx.lineCap = 'round';

  if (variant === 'hook') {
    const wave = Math.sin(t * 0.9) * 18;
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(390, -40);
    ctx.bezierCurveTo(440 + wave, 180, 270 - wave, 260, 240, 420);
    ctx.bezierCurveTo(210, 560, 420, 620, 580, 740);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(20, 23, 29, 0.14)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-40, 1480 + wave);
    ctx.bezierCurveTo(220, 1420, 290, 1620, 560, 1590 - wave);
    ctx.bezierCurveTo(790, 1560, 880, 1740, 1120, 1760);
    ctx.stroke();
  } else if (variant === 'bottom') {
    const shift = Math.sin(t * 0.8) * 16;
    ctx.strokeStyle = '#191D24';
    ctx.lineWidth = 10;
    ctx.shadowColor = 'rgba(0,0,0,0.16)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.moveTo(-40, 1760 + shift);
    ctx.bezierCurveTo(260, 1560, 520, 1690, 780, 1510 - shift);
    ctx.bezierCurveTo(920, 1420, 1020, 1470, 1120, 1430);
    ctx.stroke();
  } else {
    // Dramatic closing tapered crescent sweep (reference final frame)
    const swing = easeOutCubic(clamp(t / 0.85));
    ctx.translate(CENTER_X, 980);
    ctx.scale(0.86 + 0.14 * swing, 0.86 + 0.14 * swing);
    ctx.fillStyle = 'rgba(20, 23, 29, 0.34)';
    ctx.shadowColor = 'rgba(0,0,0,0.14)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 12;
    ctx.beginPath();
    ctx.moveTo(-480, -340);
    ctx.bezierCurveTo(60, -290, 510, -140, 490, 160);
    ctx.bezierCurveTo(470, 390, 120, 490, -190, 520);
    ctx.bezierCurveTo(100, 430, 390, 310, 395, 130);
    ctx.bezierCurveTo(400, -110, -20, -240, -480, -340);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Editorial chromatic shadow text (tiny cool/warm dual offset without expensive blur).
 */
function drawOffsetText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  fill: string,
  align: CanvasTextAlign = 'center',
  baseline: CanvasTextBaseline = 'top',
  alpha = 1,
): void {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.globalAlpha = clamp(alpha);

  // Subtle printed offset depth (reference signature)
  ctx.fillStyle = 'rgba(56, 120, 190, 0.16)';
  ctx.fillText(text, x - 2.5, y + 1.5);
  ctx.fillStyle = 'rgba(180, 110, 40, 0.16)';
  ctx.fillText(text, x + 2.5, y + 2);

  ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/**
 * Draws words synced to voiceover speech interval with subtle slide-in & editorial weight contrast.
 */
function drawSyncedEditorialWords(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  centerX: number,
  startY: number,
  lineHeight: number,
  font: string,
  color: string,
  mutedColor: string,
  currentTime: number,
  speechStart: number,
  speechEnd: number,
  baseAlpha: number,
  align: 'center' | 'left' = 'center',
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
    let cx = align === 'center' ? centerX - totalW / 2 : centerX;
    const ly = startY + li * lineHeight;

    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const wW = widths[wi];
      const weight = weights[idx];
      const wStart = speechStart + (accum / totalWeight) * span;
      accum += weight;
      idx++;

      const rp = easeOutQuint(clamp((currentTime - (wStart - 0.08)) / 0.24));
      const spoken = currentTime >= wStart - 0.08;
      if (!spoken) {
        drawOffsetText(ctx, word, cx, ly + 8, font, mutedColor, 'left', 'top', baseAlpha * 0.26);
      } else {
        drawOffsetText(
          ctx,
          word,
          cx,
          ly + (1 - rp) * 10,
          font,
          color,
          'left',
          'top',
          baseAlpha * (0.35 + 0.65 * rp),
        );
      }
      cx += wW + spaceW;
    }
  }
  ctx.restore();
}

/**
 * Monochrome halftone dot field clipped inside panels.
 */
function drawHalftoneCorner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color = 'rgba(20,23,29,0.22)',
): void {
  ctx.save();
  ctx.fillStyle = color;
  const step = 14;
  for (let gy = y; gy < y + h; gy += step) {
    for (let gx = x; gx < x + w; gx += step) {
      const nx = (gx - x) / Math.max(1, w);
      const ny = (gy - y) / Math.max(1, h);
      const r = Math.max(0, (1 - Math.hypot(nx, ny)) * 4.2);
      if (r > 0.6) {
        ctx.beginPath();
        ctx.arc(gx, gy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/**
 * Matte-black circular medallion with rotating segmented dashed ring (Shot 1 hero).
 */
function drawMonoDiscHero(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  iconTheme: ReelItem['iconTheme'],
  t: number,
  pop: number,
  asset3DKey?: Visual3DKey,
): void {
  const s = easeOutBack(clamp(pop));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);

  // Outer dashed rotating ring
  ctx.save();
  ctx.rotate(t * 0.25);
  ctx.strokeStyle = '#14171D';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 12]);
  ctx.beginPath();
  ctx.arc(0, 0, radius + 34, 0, Math.PI * 2);
  ctx.stroke();

  // Outer solid partial sweep arc
  ctx.setLineDash([]);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, radius + 62, -Math.PI * 0.55, Math.PI * 0.12);
  ctx.stroke();
  ctx.restore();

  // Elevated matte-black studio disc
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.34)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 22;
  const discGrad = ctx.createRadialGradient(-radius * 0.28, -radius * 0.3, 18, 0, 0, radius);
  discGrad.addColorStop(0, '#323741');
  discGrad.addColorStop(0.55, '#181B21');
  discGrad.addColorStop(1, '#090B0E');
  ctx.fillStyle = discGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Thin metallic inner ring
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 14, 0, Math.PI * 2);
  ctx.stroke();

  // Matching real 3D studio object displayed crisply on white circular aperture, or vector fallback
  const iconScale = 1 + Math.sin(t * 2.2) * 0.03;
  if (asset3DKey && getVisual3DImage(asset3DKey)) {
    draw3DAsset(ctx, asset3DKey, 0, 0, radius * 1.48 * iconScale, {
      circularPlate: true,
      plateColor: '#F6F7F9',
      shadow: false,
    });
  } else {
    ctx.save();
    ctx.scale(iconScale, iconScale);
    drawThemeIcon(ctx, iconTheme, 0, 0, radius * 0.44, '#E5E7EB', 5.5, easeOutCubic(clamp(pop * 1.15)));
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Figma-style dashed selection box with 4 solid black corner nodes (Shot 4 signature).
 */
function drawDashedSelectionNode(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  width: number,
  height: number,
  pop: number,
  fontSize = 54,
): void {
  const p = easeOutQuint(clamp(pop));
  if (p <= 0.01) return;
  const s = 0.9 + 0.1 * p;

  ctx.save();
  ctx.globalAlpha *= p;
  ctx.translate(cx, cy + (1 - p) * 28);
  ctx.scale(s, s);

  const x = -width / 2;
  const y = -height / 2;

  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(x, y, width, height);

  ctx.strokeStyle = '#1F242D';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 9]);
  ctx.strokeRect(x, y, width, height);
  ctx.setLineDash([]);

  // 4 solid black corner anchor dots
  const corners = [
    [x, y],
    [x + width, y],
    [x, y + height],
    [x + width, y + height],
  ];
  ctx.fillStyle = '#111318';
  for (const [dx, dy] of corners) {
    ctx.beginPath();
    ctx.arc(dx, dy, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  drawOffsetText(
    ctx,
    text,
    0,
    2,
    `${SERIF_ITALIC} ${fontSize}px ${SERIF_FAMILY}`,
    '#14171D',
    'center',
    'middle',
    p,
  );
  ctx.restore();
}

/**
 * Draws the dynamic monochrome architectural speedlines scene used inside stencil mask,
 * vertical framed poster card, and tri-strip showcase.
 */
function drawMonochromeMotionScene(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
  iconTheme: ReelItem['iconTheme'],
  variant: 'stencil' | 'poster' | 'strip',
  stripIndex = 0,
): void {
  ctx.save();
  // Rich high-contrast monochrome gradient
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  if (variant === 'strip' && stripIndex === 1) {
    g.addColorStop(0, '#D1D5DB');
    g.addColorStop(0.55, '#6B7280');
    g.addColorStop(1, '#111318');
  } else {
    g.addColorStop(0, '#F3F4F6');
    g.addColorStop(0.42, '#9CA3AF');
    g.addColorStop(1, '#111318');
  }
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  // Diagonal architectural light beams / road perspective
  const cx = x + w * (variant === 'strip' ? 0.35 + stripIndex * 0.25 : 0.5);
  const horizonY = y + h * (variant === 'poster' ? 0.56 : 0.62);
  const sweep = Math.sin(t * 1.1 + stripIndex) * 40;

  ctx.fillStyle = 'rgba(20, 23, 29, 0.26)';
  ctx.beginPath();
  ctx.moveTo(x, horizonY);
  ctx.lineTo(x + w, horizonY - 120);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();

  // Perspective speed lines converging toward vanishing point
  ctx.strokeStyle = 'rgba(255,255,255,0.48)';
  ctx.lineWidth = 3;
  for (let i = -5; i <= 5; i++) {
    const startX = cx + i * (w * 0.16) + sweep * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx, horizonY - 24);
    ctx.lineTo(startX, y + h + 40);
    ctx.stroke();
  }

  // Diagonal overhead truss bars (echoing Porsche track photography)
  ctx.strokeStyle = 'rgba(17, 19, 24, 0.32)';
  ctx.lineWidth = 6;
  for (let i = 0; i < 6; i++) {
    const lx = x + ((i * w * 0.28 + t * 48) % (w + 180)) - 90;
    ctx.beginPath();
    ctx.moveTo(lx, y - 20);
    ctx.lineTo(lx - 130, horizonY);
    ctx.stroke();
  }

  // Sweeping spotlight sheen
  const beamX = x + ((t * 180 + stripIndex * 90) % (w + 260)) - 130;
  const beam = ctx.createLinearGradient(beamX - 80, y, beamX + 80, y + h);
  beam.addColorStop(0, 'rgba(255,255,255,0)');
  beam.addColorStop(0.5, 'rgba(255,255,255,0.28)');
  beam.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = beam;
  ctx.fillRect(x, y, w, h);

  // Halftone corner print texture
  drawHalftoneCorner(ctx, x, y, Math.min(260, w * 0.6), Math.min(280, h * 0.38));

  // Crisp centered hero 3D object / emblem inside poster / strips
  if (variant === 'poster') {
    const r = Math.min(w, h) * 0.21;
    const posterCX = x + w / 2;
    const posterCY = y + h * 0.52 + Math.sin(t * 2) * 8;
    const pKey = asset3DForPoster;
    if (pKey && getVisual3DImage(pKey)) {
      draw3DAsset(ctx, pKey, posterCX, posterCY, Math.min(w, h) * 0.64, {
        circularPlate: true,
        plateColor: '#F6F7F9',
        shadow: true,
      });
    } else {
      ctx.save();
      ctx.translate(posterCX, posterCY);
      ctx.fillStyle = 'rgba(17, 19, 24, 0.88)';
      ctx.shadowColor = 'rgba(0,0,0,0.38)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 16;
      ctx.beginPath();
      ctx.arc(0, 0, r + 30, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r + 16, 0, Math.PI * 2);
      ctx.stroke();

      drawThemeIcon(ctx, iconTheme, 0, 0, r * 0.68, '#F8FAFC', 5, 1);
      ctx.restore();
    }
  } else if (variant === 'strip' && stripIndex === 1) {
    ctx.save();
    ctx.translate(x + w / 2, y + h * 0.56);
    drawThemeIcon(ctx, iconTheme, 0, 0, Math.min(w, h) * 0.24, '#FFFFFF', 5, 1);
    ctx.restore();
  }

  ctx.restore();
}

export function renderEditorialMonoFrame(
  ctx: CanvasRenderingContext2D,
  reel: ReelItem,
  timeSec: number,
  opts: EditorialMonoRenderOptions,
): void {
  const timings = opts.sceneTimings ?? resolveReelTimings(reel, opts.durationSec);
  const t = clamp(timeSec, 0, timings.duration);
  const pal = getMonoPalette(opts.colors);
  const beat = clamp(opts.beatEnergy ?? 0, 0, 1);
  const asset3DKey = pick3DAssetForReel(reel);
  asset3DForPoster = asset3DKey;
  const keywords =
    reel.keywords && reel.keywords.length >= 3
      ? reel.keywords.slice(0, 3)
      : ['Enfoque claro', 'Ritmo limpio', 'Alta precisión'];

  // 6-shot timeline boundaries synced to sceneTimings
  const hookEnd = timings.hookEnd;
  const ideaMid = timings.hookEnd + (timings.ideaEnd - timings.hookEnd) * 0.48;
  const ideaEnd = timings.ideaEnd;
  const detailEnd = timings.hasDedicatedDetailScene ? timings.detailEnd : timings.ideaEnd;
  const detailMid = timings.hasDedicatedDetailScene
    ? ideaEnd + (detailEnd - ideaEnd) * 0.48
    : ideaEnd;

  ctx.save();
  drawPaperBackdrop(ctx, pal, t);

  // Subtle top editorial progress hairline
  const segCount = 6;
  const progRatio = clamp(t / Math.max(0.1, timings.duration));
  ctx.save();
  ctx.fillStyle = 'rgba(20,23,29,0.12)';
  ctx.fillRect(SAFE_LEFT, 134, SAFE_WIDTH, 4);
  ctx.fillStyle = pal.accent;
  ctx.fillRect(SAFE_LEFT, 134, SAFE_WIDTH * progRatio, 4);
  ctx.font = `600 20px ${MONO}`;
  ctx.fillStyle = pal.inkSoft;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText((opts.businessName || 'DZ REELS').toUpperCase().slice(0, 22), SAFE_LEFT, 168);
  ctx.textAlign = 'right';
  const curShot =
    t < hookEnd
      ? 1
      : t < ideaMid
        ? 2
        : t < ideaEnd
          ? 3
          : timings.hasDedicatedDetailScene && t < detailMid
            ? 4
            : timings.hasDedicatedDetailScene && t < detailEnd
              ? 5
              : segCount;
  ctx.fillText(`0${curShot} / 0${segCount}`, SAFE_RIGHT, 168);
  ctx.restore();

  // ------------------------------------------------------------------
  // SHOT 1: HOOK — Bold sans + dark highlight bar + matte-black disc hero
  // ------------------------------------------------------------------
  if (t < hookEnd + CROSSFADE) {
    const enter = easeOutQuint(t / 0.45);
    const exit = clamp((t - (hookEnd - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawInkRibbon(ctx, t, 'hook', alpha * 0.9);

      const { lead, highlight } = splitLeadAndHighlight(reel.hook);
      const leadFit = fitText(ctx, lead, SAFE_WIDTH, 160, 88, 50, (s) => `800 ${s}px ${SANS}`, 1.06, 2);
      const hlFit = fitText(
        ctx,
        highlight || reel.title,
        SAFE_WIDTH - 48,
        150,
        66,
        36,
        (s) => `${SERIF_ITALIC} ${s}px ${SERIF_FAMILY}`,
        1.12,
        2,
      );

      // Lead bold headline
      let hy = 290 - (1 - enter) * 28;
      leadFit.lines.forEach((line, idx) => {
        drawOffsetText(
          ctx,
          line,
          CENTER_X,
          hy + idx * leadFit.lineHeight,
          `800 ${leadFit.fontSize}px ${SANS}`,
          pal.ink,
          'center',
          'top',
          alpha,
        );
      });
      hy += leadFit.totalHeight + 20;

      // Signature dark matte rectangular highlight plate with italic serif text
      const plateW = Math.min(
        SAFE_WIDTH,
        Math.max(...hlFit.lines.map((l) => {
          ctx.font = `${SERIF_ITALIC} ${hlFit.fontSize}px ${SERIF_FAMILY}`;
          return ctx.measureText(l).width;
        })) + 56,
      );
      const plateH = hlFit.totalHeight + 28;
      const platePop = easeOutCubic(clamp((t - 0.16) / 0.34));
      ctx.save();
      ctx.fillStyle = pal.plateBg;
      ctx.shadowColor = 'rgba(0,0,0,0.24)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.fillRect(CENTER_X - plateW / 2, hy, plateW * platePop, plateH);
      ctx.restore();

      if (platePop > 0.25) {
        hlFit.lines.forEach((line, idx) => {
          ctx.font = `${SERIF_ITALIC} ${hlFit.fontSize}px ${SERIF_FAMILY}`;
          ctx.fillStyle = '#F8FAFC';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(line, CENTER_X, hy + 14 + idx * hlFit.lineHeight, SAFE_WIDTH - 48);
        });
      }

      // Matte-black disc hero with rotating segmented ring & real 3D object
      drawMonoDiscHero(
        ctx,
        CENTER_X,
        960 + beat * -4,
        248 + beat * 8,
        reel.iconTheme,
        t,
        clamp((t - 0.05) / 0.55),
        asset3DKey,
      );

      // Bottom editorial payoff line
      const subFit = fitText(
        ctx,
        reel.title,
        SAFE_WIDTH - 40,
        140,
        62,
        36,
        (s) => `800 ${s}px ${SANS}`,
        1.1,
        2,
      );
      const subAlpha = easeOutQuint(clamp((t - 0.35) / 0.45));
      subFit.lines.forEach((line, idx) => {
        drawOffsetText(
          ctx,
          line,
          CENTER_X,
          1320 + idx * subFit.lineHeight + (1 - subAlpha) * 20,
          `800 ${subFit.fontSize}px ${SANS}`,
          pal.ink,
          'center',
          'top',
          alpha * subAlpha,
        );
      });

      // Micro caption echoing reference fine print
      const microFit = fitText(
        ctx,
        opts.topic || reel.idea,
        SAFE_WIDTH - 120,
        84,
        22,
        18,
        (s) => `500 ${s}px ${SANS}`,
        1.32,
        3,
      );
      ctx.save();
      ctx.globalAlpha = alpha * subAlpha * 0.72;
      ctx.font = `500 ${microFit.fontSize}px ${SANS}`;
      ctx.fillStyle = pal.inkMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      microFit.lines.forEach((line, idx) => {
        ctx.fillText(line, CENTER_X, 1468 + idx * microFit.lineHeight, SAFE_WIDTH - 120);
      });
      ctx.restore();

      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 2: IDEA PART A — Barcode stamp + Oversized Stencil Numeral Mask
  // ------------------------------------------------------------------
  if (t >= hookEnd - CROSSFADE && t < ideaMid + CROSSFADE) {
    const localT = t - hookEnd;
    const enter = easeOutQuint(localT / 0.38);
    const exit = clamp((t - (ideaMid - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawInkRibbon(ctx, t, 'bottom', alpha);
      drawBarcodeStamp(ctx, CENTER_X, 275, 250, 96, reel.seed, alpha * 0.92);

      const leadText = splitLeadAndHighlight(reel.idea).lead;
      drawOffsetText(
        ctx,
        leadText,
        SAFE_LEFT + 12,
        455,
        `700 54px ${SANS}`,
        pal.ink,
        'left',
        'top',
        alpha * easeOutCubic(clamp(localT / 0.32)),
      );

      // Oversized stencil numeral window (01, 02, 03...) clipped with motion graphics!
      const numeral = String((reel.index ?? 0) + 1).padStart(2, '0');
      const stencilScale = 0.88 + 0.12 * easeOutBack(clamp(localT / 0.55));
      ctx.save();
      ctx.translate(CENTER_X, 895);
      ctx.scale(stencilScale, stencilScale);
      ctx.font = `900 590px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Subtle outer drop edge
      ctx.fillStyle = 'rgba(20, 23, 29, 0.12)';
      ctx.fillText(numeral, 10, 18);

      // Clip stencil mask via reusable offscreen canvas to avoid per-frame allocations
      ctx.save();
      const maskCanvas = getStencilMaskCanvas();
      const mctx = maskCanvas?.getContext('2d');
      if (maskCanvas && mctx) {
        mctx.save();
        mctx.globalCompositeOperation = 'source-over';
        mctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
        mctx.fillStyle = '#000';
        mctx.font = `900 590px ${SANS}`;
        mctx.textAlign = 'center';
        mctx.textBaseline = 'middle';
        mctx.fillText(numeral, 480, 285);
        mctx.globalCompositeOperation = 'source-in';
        drawMonochromeMotionScene(mctx, 0, 0, 960, 560, t, reel.iconTheme, 'stencil');
        mctx.restore();
        ctx.drawImage(maskCanvas, -480, -285);
      }
      ctx.restore();

      // Thin crisp outline on stencil digits
      ctx.strokeStyle = 'rgba(20, 23, 29, 0.25)';
      ctx.lineWidth = 3;
      ctx.strokeText(numeral, 0, 0);
      ctx.restore();

      // Crisp payoff caption aligned bottom-right
      const restText = splitLeadAndHighlight(reel.idea).highlight || keywords[0];
      const restFit = fitText(
        ctx,
        restText,
        SAFE_WIDTH - 40,
        240,
        66,
        38,
        (s) => `800 ${s}px ${SANS}`,
        1.14,
        3,
      );
      drawSyncedEditorialWords(
        ctx,
        restFit.lines,
        CENTER_X,
        1210,
        restFit.lineHeight,
        `800 ${restFit.fontSize}px ${SANS}`,
        pal.ink,
        pal.inkSoft,
        t,
        timings.ideaSpeechStart ?? hookEnd + 0.08,
        (timings.ideaSpeechStart ?? hookEnd + 0.08) + Math.max(0.8, (ideaMid - hookEnd) * 0.9),
        alpha,
      );

      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 3: IDEA PART B — Corner blades + Tall Editorial Framed Poster Card
  // ------------------------------------------------------------------
  if (t >= ideaMid - CROSSFADE && t < ideaEnd + CROSSFADE) {
    const localT = t - ideaMid;
    const enter = easeOutQuint(localT / 0.36);
    const exit = clamp((t - (ideaEnd - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawCornerBlades(ctx, localT / 0.48, Math.sin(t * 1.4) * 8, alpha);

      const ideaFit = fitText(
        ctx,
        reel.idea,
        SAFE_WIDTH - 24,
        190,
        66,
        36,
        (s) => `800 ${s}px ${SANS}`,
        1.12,
        3,
      );
      drawSyncedEditorialWords(
        ctx,
        ideaFit.lines,
        CENTER_X,
        280,
        ideaFit.lineHeight,
        `800 ${ideaFit.fontSize}px ${SANS}`,
        pal.ink,
        pal.inkSoft,
        t,
        ideaMid,
        ideaEnd - 0.1,
        alpha,
      );

      // Elevated tall vertical monochrome poster frame
      const cardW = 730;
      const cardH = 950;
      const cardX = CENTER_X - cardW / 2;
      const cardY = 530 + (1 - enter) * 44;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.32)';
      ctx.shadowBlur = 46;
      ctx.shadowOffsetX = 12;
      ctx.shadowOffsetY = 26;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cardX - 6, cardY - 6, cardW + 12, cardH + 12);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(cardX, cardY, cardW, cardH);
      ctx.clip();
      drawMonochromeMotionScene(ctx, cardX, cardY, cardW, cardH, t, reel.iconTheme, 'poster');
      ctx.restore();

      // Subtle inner frame hairline
      ctx.strokeStyle = 'rgba(20, 23, 29, 0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(cardX, cardY, cardW, cardH);

      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 4: DETAIL PART A — Corner blades + Stacked Dashed Selection Boxes
  // ------------------------------------------------------------------
  if (timings.hasDedicatedDetailScene && t >= ideaEnd - CROSSFADE && t < detailMid + CROSSFADE) {
    const localT = t - ideaEnd;
    const enter = easeOutQuint(localT / 0.35);
    const exit = clamp((t - (detailMid - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawCornerBlades(ctx, localT / 0.45, -Math.sin(t * 1.2) * 10, alpha);

      const detailText = (reel.detail && reel.detail.trim()) || reel.idea;
      const dFit = fitText(
        ctx,
        detailText,
        SAFE_WIDTH - 40,
        210,
        54,
        34,
        (s) => `700 ${s}px ${SANS}`,
        1.18,
        3,
      );
      drawSyncedEditorialWords(
        ctx,
        dFit.lines,
        CENTER_X,
        320,
        dFit.lineHeight,
        `700 ${dFit.fontSize}px ${SANS}`,
        pal.ink,
        pal.inkSoft,
        t,
        timings.detailSpeechStart ?? ideaEnd + 0.08,
        detailMid - 0.1,
        alpha,
      );

      // 3 stacked Figma dashed selection boxes with black corner anchor dots
      const boxW = 690;
      const boxH = 168;
      const startY = 720;
      const gapY = 216;
      const stepDur = Math.max(0.45, (detailMid - ideaEnd - 0.3) / 3);
      keywords.forEach((kw, idx) => {
        const pop = (localT - 0.12 - idx * stepDur * 0.72) / 0.42;
        drawDashedSelectionNode(ctx, CENTER_X, startY + idx * gapY, kw, boxW, boxH, pop, 56);
      });

      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 5: DETAIL PART B — Tri-Strip Editorial Showcase + Barcode below
  // ------------------------------------------------------------------
  if (timings.hasDedicatedDetailScene && t >= detailMid - CROSSFADE && t < detailEnd + CROSSFADE) {
    const localT = t - detailMid;
    const enter = easeOutQuint(localT / 0.35);
    const exit = clamp((t - (detailEnd - CROSSFADE)) / CROSSFADE);
    const alpha = enter * (1 - easeInOutCubic(exit));

    if (alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha;
      drawInkRibbon(ctx, t, 'bottom', alpha * 0.85);

      const { lead, highlight } = splitLeadAndHighlight(reel.title);
      drawOffsetText(ctx, lead, SAFE_LEFT, 320, `800 66px ${SANS}`, pal.ink, 'left', 'top', alpha);
      drawOffsetText(
        ctx,
        highlight || keywords[2],
        SAFE_RIGHT,
        326,
        `${SERIF_ITALIC} 54px ${SERIF_FAMILY}`,
        pal.ink,
        'right',
        'top',
        alpha,
      );

      // 3 staggered monochrome vertical strip panels
      const stripW = 248;
      const stripGap = 24;
      const stripBaseX = CENTER_X - (stripW * 3 + stripGap * 2) / 2;
      const heights = [620, 680, 600];
      const offsetsY = [40, -18, 54];
      for (let i = 0; i < 3; i++) {
        const sp = easeOutQuint(clamp((localT - i * 0.09) / 0.45));
        const sx = stripBaseX + i * (stripW + stripGap);
        const sy = 560 + offsetsY[i] + (1 - sp) * 58;
        const sh = heights[i];

        ctx.save();
        ctx.globalAlpha = alpha * sp;
        ctx.shadowColor = 'rgba(0,0,0,0.28)';
        ctx.shadowBlur = 32;
        ctx.shadowOffsetX = 6;
        ctx.shadowOffsetY = 18;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(sx - 4, sy - 4, stripW + 8, sh + 8);
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = alpha * sp;
        ctx.beginPath();
        ctx.rect(sx, sy, stripW, sh);
        ctx.clip();
        drawMonochromeMotionScene(ctx, sx, sy, stripW, sh, t, reel.iconTheme, 'strip', i);
        ctx.restore();
      }

      // Horizontal sleek highlight band gliding across lower edge of strips
      const slide = easeOutCubic(clamp((localT - 0.25) / 0.55));
      const bandW = 790 * slide;
      ctx.save();
      ctx.fillStyle = pal.plateBg;
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 10;
      ctx.fillRect(CENTER_X - bandW / 2, 1170, bandW, 84);
      ctx.restore();

      if (slide > 0.35) {
        ctx.font = `700 32px ${SANS}`;
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(keywords.join('  ·  ').toUpperCase(), CENTER_X, 1212, 740);
      }

      // Barcode stamp anchored below
      drawBarcodeStamp(ctx, CENTER_X, 1380, 270, 92, reel.seed + 7, alpha * 0.9);
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------
  // SHOT 6: CLOSING STATEMENT — Crescent sweep + Brand logo + Italic CTA
  // ------------------------------------------------------------------
  if (t >= detailEnd - CROSSFADE) {
    const localT = t - detailEnd;
    const enter = easeOutQuint(localT / 0.42);
    if (enter > 0.01) {
      ctx.save();
      ctx.globalAlpha = enter;
      drawCornerBlades(ctx, localT / 0.5, 0, enter);
      drawInkRibbon(ctx, localT, 'crescent', enter);

      // Uploaded logo or bold monochrome monogram medallion
      const logoSize = 240;
      const logoCY = 610;
      const logoPop = easeOutBack(clamp(localT / 0.52));

      ctx.save();
      ctx.translate(CENTER_X, logoCY);
      ctx.scale(logoPop, logoPop);
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 38;
      ctx.shadowOffsetY = 18;
      ctx.fillStyle = '#14171D';
      ctx.beginPath();
      ctx.arc(0, 0, logoSize / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(CENTER_X, logoCY);
      ctx.scale(logoPop, logoPop);
      if (opts.logoImage && opts.logoImage.complete && opts.logoImage.naturalWidth > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, logoSize / 2 - 10, 0, Math.PI * 2);
        ctx.clip();
        const box = logoSize - 36;
        const ratio = Math.min(box / opts.logoImage.naturalWidth, box / opts.logoImage.naturalHeight);
        const dw = opts.logoImage.naturalWidth * ratio;
        const dh = opts.logoImage.naturalHeight * ratio;
        ctx.drawImage(opts.logoImage, -dw / 2, -dh / 2, dw, dh);
      } else {
        const initials = (opts.businessName || 'DZ')
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? '')
          .join('');
        ctx.font = `800 88px ${SANS}`;
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials || 'DZ', 0, 4);
      }
      ctx.restore();

      // Brand name in bold tight sans
      const bizName = (opts.businessName || 'DZ Studio').trim();
      const bizFit = fitText(
        ctx,
        bizName,
        SAFE_WIDTH,
        170,
        92,
        46,
        (s) => `800 ${s}px ${SANS}`,
        1.06,
        2,
      );
      let y = 820;
      bizFit.lines.forEach((line, idx) => {
        drawOffsetText(
          ctx,
          line,
          CENTER_X,
          y + idx * bizFit.lineHeight,
          `800 ${bizFit.fontSize}px ${SANS}`,
          pal.ink,
          'center',
          'top',
          enter,
        );
      });
      y += bizFit.totalHeight + 36;

      // Closing italic serif CTA synced to final voiceover segment
      const ctaFit = fitText(
        ctx,
        reel.cta,
        SAFE_WIDTH - 48,
        280,
        66,
        36,
        (s) => `${SERIF_ITALIC} ${s}px ${SERIF_FAMILY}`,
        1.2,
        3,
      );
      drawSyncedEditorialWords(
        ctx,
        ctaFit.lines,
        CENTER_X,
        y,
        ctaFit.lineHeight,
        `${SERIF_ITALIC} ${ctaFit.fontSize}px ${SERIF_FAMILY}`,
        pal.ink,
        pal.inkSoft,
        t,
        timings.ctaSpeechStart ?? detailEnd + 0.08,
        timings.ctaSpeechEnd ?? Math.max(detailEnd + 0.6, timings.duration - 0.45),
        enter,
      );

      // Clean minimal hairline bar anchored below
      const barW = 240 * easeOutCubic(clamp((localT - 0.3) / 0.45));
      ctx.fillStyle = pal.accent;
      ctx.fillRect(CENTER_X - barW / 2, 1365, barW, 8);

      ctx.restore();
    }
  }

  // Optional safe zone guides
  if (opts.showSafeGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(20, 23, 29, 0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(SAFE_LEFT, SAFE_TOP, SAFE_WIDTH, SAFE_BOTTOM - SAFE_TOP);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(20, 23, 29, 0.85)';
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
