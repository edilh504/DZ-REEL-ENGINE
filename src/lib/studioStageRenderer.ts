import {
  REEL_HEIGHT,
  REEL_WIDTH,
  ReelColors,
  ReelItem,
  SceneTimings,
  resolveReelTimings,
} from '../types';
import {
  Visual3DKey,
  draw3DAsset,
  matchGearForText,
  matchServiceObjectForText,
  pick3DAssetForReel,
  pickCharacterForReel,
} from './visualAssets3D';

export interface StudioStageRenderOptions {
  businessName: string;
  topic: string;
  colors: ReelColors;
  logoImage: HTMLImageElement | null;
  durationSec?: number;
  sceneTimings?: SceneTimings;
  beatEnergy?: number;
  showSafeGuides?: boolean;
}

type LayoutArchetype = 'revista_split' | 'poster_sticker' | 'diagonal_kinetic' | 'galeria_minimal';
type StickerKind = 'pill' | 'tape' | 'stamp' | 'chamfer';
type MotionPhysics = 'elastic' | 'slide' | 'snap' | 'glide';

interface StudioPalette {
  lightBg: string;
  tintBg: string;
  softBg: string;
  darkBg: string;
  primary: string;
  secondary: string;
  pop: string;
  ink: string;
  inkSoft: string;
}

const STUDIO_PALETTES: StudioPalette[] = [
  {
    lightBg: '#FAF5EE',
    tintBg: '#E4F4F1',
    softBg: '#FFF0E4',
    darkBg: '#0E1A24',
    primary: '#0F766E',
    secondary: '#EA580C',
    pop: '#FACC15',
    ink: '#17202A',
    inkSoft: '#475569',
  },
  {
    lightBg: '#F6F2FF',
    tintBg: '#FDECF4',
    softBg: '#E5FAF2',
    darkBg: '#161029',
    primary: '#6D28D9',
    secondary: '#DB2777',
    pop: '#10B981',
    ink: '#1D1830',
    inkSoft: '#524B66',
  },
  {
    lightBg: '#F0F5FF',
    tintBg: '#FFF7DF',
    softBg: '#E2F7FC',
    darkBg: '#0B1224',
    primary: '#1D4ED8',
    secondary: '#F59E0B',
    pop: '#06B6D4',
    ink: '#0F172A',
    inkSoft: '#475569',
  },
  {
    lightBg: '#FFF4EE',
    tintBg: '#E7F7EF',
    softBg: '#FEF9C3',
    darkBg: '#201410',
    primary: '#C2410C',
    secondary: '#059669',
    pop: '#FDE047',
    ink: '#221611',
    inkSoft: '#5C4A42',
  },
  {
    lightBg: '#FFF1F4',
    tintBg: '#E3F6FA',
    softBg: '#F1FCE0',
    darkBg: '#151A24',
    primary: '#BE123C',
    secondary: '#0891B2',
    pop: '#84CC16',
    ink: '#18181B',
    inkSoft: '#52525B',
  },
  {
    lightBg: '#F5F7F2',
    tintBg: '#EBE8FF',
    softBg: '#FFE8D9',
    darkBg: '#111917',
    primary: '#3F6212',
    secondary: '#4F46E5',
    pop: '#FB923C',
    ink: '#1A241E',
    inkSoft: '#4B5850',
  },
];

const ARCHETYPES: LayoutArchetype[] = [
  'revista_split',
  'poster_sticker',
  'diagonal_kinetic',
  'galeria_minimal',
];

const STICKERS: StickerKind[] = ['pill', 'tape', 'stamp', 'chamfer'];
const PHYSICS: MotionPhysics[] = ['elastic', 'slide', 'snap', 'glide'];

const SAFE_LEFT = 86;
const SAFE_RIGHT = REEL_WIDTH - 86;
const SAFE_WIDTH = SAFE_RIGHT - SAFE_LEFT; // 908px
const SAFE_TOP = 200;
const SAFE_BOTTOM = 1610;
const CENTER_X = REEL_WIDTH / 2;

const SANS = '"Plus Jakarta Sans", "Inter", system-ui, sans-serif';
const SERIF_ITALIC = 'italic 700';
const SERIF_FAMILY = '"Playfair Display", Georgia, serif';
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

function easeOutBack(t: number): number {
  const x = clamp(t);
  const c1 = 1.6;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function motionEase(t: number, mode: MotionPhysics): number {
  const x = clamp(t);
  if (mode === 'elastic') return easeOutBack(x);
  if (mode === 'snap') return easeOutQuint(x);
  if (mode === 'slide') return easeOutCubic(x);
  return 1 - Math.pow(1 - x, 2.2);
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

/**
 * Always fills an opaque base first so the canvas can NEVER flash black.
 * Fast pure gradient + lightweight decorative geometry (no slow dot loops or heavy blur).
 */
function drawFastBackdrop(
  ctx: CanvasRenderingContext2D,
  bgA: string,
  bgB: string,
  pal: StudioPalette,
  arch: LayoutArchetype,
  t: number,
  dark = false,
): void {
  const g = ctx.createLinearGradient(0, 0, REEL_WIDTH * 0.4, REEL_HEIGHT);
  g.addColorStop(0, bgA);
  g.addColorStop(1, bgB);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  const drift = Math.sin(t * 1.1) * 18;
  ctx.save();

  if (arch === 'revista_split') {
    // Crisp editorial vertical color rail on the left edge
    ctx.fillStyle = dark ? pal.primary : pal.primary;
    ctx.globalAlpha = dark ? 0.35 : 0.14;
    ctx.fillRect(0, 0, 128, REEL_HEIGHT);
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : `${pal.ink}18`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, REEL_HEIGHT);
    ctx.stroke();
  } else if (arch === 'diagonal_kinetic') {
    // Bold angled kinetic stripes
    ctx.translate(CENTER_X, REEL_HEIGHT * 0.5);
    ctx.rotate(-0.18);
    ctx.fillStyle = pal.secondary;
    ctx.globalAlpha = dark ? 0.16 : 0.1;
    ctx.fillRect(-900, -520 + drift, 1800, 170);
    ctx.fillStyle = pal.primary;
    ctx.globalAlpha = dark ? 0.18 : 0.08;
    ctx.fillRect(-900, 220 - drift, 1800, 210);
  } else if (arch === 'poster_sticker') {
    // Playful oversized color arc corners
    ctx.fillStyle = pal.pop;
    ctx.globalAlpha = dark ? 0.2 : 0.32;
    ctx.beginPath();
    ctx.arc(REEL_WIDTH + 60, 140 + drift, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.secondary;
    ctx.globalAlpha = dark ? 0.18 : 0.18;
    ctx.beginPath();
    ctx.arc(-50, REEL_HEIGHT - 160 - drift, 290, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Galeria minimal: crisp architectural border frame & soft spotlight oval
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.18)' : `${pal.ink}22`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(48, 128, REEL_WIDTH - 96, REEL_HEIGHT - 280);
    const oval = ctx.createRadialGradient(CENTER_X, 820, 40, CENTER_X, 820, 560);
    oval.addColorStop(0, dark ? `${pal.primary}44` : 'rgba(255,255,255,0.72)');
    oval.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = oval;
    ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
  }

  ctx.restore();
}

function drawGraphicSticker(
  ctx: CanvasRenderingContext2D,
  label: string,
  cx: number,
  cy: number,
  kind: StickerKind,
  bg: string,
  fg: string,
  borderColor: string,
  tilt = 0,
  scale = 1,
): void {
  if (scale <= 0.02) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);

  ctx.font = `800 24px ${MONO}`;
  const clean = label.toUpperCase().slice(0, 22);
  const w = Math.max(200, Math.min(540, ctx.measureText(clean).width + 64));
  const h = 62;

  if (kind === 'pill') {
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 31);
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (kind === 'tape') {
    ctx.fillStyle = bg;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    // Subtle torn notch highlights
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-w / 2, -h / 2, 16, h);
    ctx.fillRect(w / 2 - 16, -h / 2, 16, h);
  } else if (kind === 'stamp') {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = bg;
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // Chamfered geometric badge
    const c = 16;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + c, -h / 2);
    ctx.lineTo(w / 2 - c, -h / 2);
    ctx.lineTo(w / 2, -h / 2 + c);
    ctx.lineTo(w / 2, h / 2 - c);
    ctx.lineTo(w / 2 - c, h / 2);
    ctx.lineTo(-w / 2 + c, h / 2);
    ctx.lineTo(-w / 2, h / 2 - c);
    ctx.lineTo(-w / 2, -h / 2 + c);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = kind === 'stamp' ? bg : fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(clean, 0, 2, w - 32);
  ctx.restore();
}

function drawFastCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  fill: string,
  border: string,
  offsetShadow?: string,
): void {
  ctx.save();
  if (offsetShadow) {
    ctx.fillStyle = offsetShadow;
    ctx.beginPath();
    ctx.roundRect(x + 11, y + 11, w, h, radius);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(15,23,42,0.09)';
    ctx.beginPath();
    ctx.roundRect(x + 6, y + 10, w, h, radius);
    ctx.fill();
  }
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = offsetShadow ? 3.5 : 2;
  ctx.stroke();
  ctx.restore();
}

function drawStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: number,
  color: string,
  rotation: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / spikes;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Tight word-by-word reveal synchronized slightly AHEAD of speech (-0.06s lead)
 * so text feels ultra-responsive and never lags behind the narrator.
 */
function drawSyncedLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  anchorX: number,
  startY: number,
  lineHeight: number,
  font: string,
  baseColor: string,
  accentColor: string,
  mutedColor: string,
  currentTime: number,
  speechStart: number,
  speechEnd: number,
  align: 'center' | 'left' = 'center',
  accentEvery = 3,
): void {
  const lineWords = lines.map((l) => l.split(/\s+/).filter(Boolean));
  const weights: number[] = [];
  for (const lw of lineWords) {
    for (const w of lw) weights.push(Math.max(1.5, w.replace(/[.,!?¿¡;:]/g, '').length + 0.6));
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
  for (let li = 0; li < lineWords.length; li++) {
    const words = lineWords[li];
    const widths = words.map((w) => ctx.measureText(w).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * spaceW;
    let cx = align === 'center' ? anchorX - totalW / 2 : anchorX;
    const ly = startY + li * lineHeight;

    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const wW = widths[wi];
      const weight = weights[idx];
      const isAccent = (idx + 1) % accentEvery === 0 || (li === lineWords.length - 1 && wi === words.length - 1);
      const wStart = speechStart + (accum / totalWeight) * span - 0.1;
      accum += weight;
      idx++;

      const rp = easeOutCubic(clamp((currentTime - wStart) / 0.16));
      const spoken = currentTime >= wStart;

      ctx.save();
      if (!spoken) {
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = mutedColor;
        ctx.fillText(word, cx, ly + 4);
      } else {
        ctx.globalAlpha = 0.45 + 0.55 * rp;
        ctx.fillStyle = isAccent ? accentColor : baseColor;
        ctx.fillText(word, cx, ly + (1 - rp) * 7);
      }
      ctx.restore();
      cx += wW + spaceW;
    }
  }
  ctx.restore();
}

/**
 * Lightweight, smooth scene transition accent (never covers screen black!).
 */
function drawLightTransition(
  ctx: CanvasRenderingContext2D,
  t: number,
  cutTime: number,
  pal: StudioPalette,
  kind: 'ribbon' | 'iris' | 'flash',
): void {
  const half = 0.18;
  const dist = Math.abs(t - cutTime);
  if (dist > half) return;
  const p = 1 - dist / half; // peaks at cutTime

  ctx.save();
  if (kind === 'flash') {
    ctx.globalAlpha = p * 0.42;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
  } else if (kind === 'iris') {
    ctx.globalAlpha = p * 0.65;
    ctx.strokeStyle = pal.pop;
    ctx.lineWidth = 24 * p;
    ctx.beginPath();
    ctx.arc(CENTER_X, 960, 140 + (1 - p) * 980, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const progress = (t - (cutTime - half)) / (half * 2);
    const x = -REEL_WIDTH * 0.5 + progress * REEL_WIDTH * 1.9;
    ctx.globalAlpha = Math.sin(progress * Math.PI) * 0.55;
    ctx.fillStyle = pal.primary;
    ctx.fillRect(x, 0, 120, REEL_HEIGHT);
    ctx.fillStyle = pal.pop;
    ctx.fillRect(x + 120, 0, 40, REEL_HEIGHT);
  }
  ctx.restore();
}

/**
 * Draws decorative motion-graphics elements when NO studio equipment is mentioned in a scene,
 * keeping every frame dynamic and relevant with zero unrelated tripods or green screens.
 */
function drawAbstractFocusGraphic(
  ctx: CanvasRenderingContext2D,
  pal: StudioPalette,
  cx: number,
  cy: number,
  r: number,
  t: number,
  beat: number,
  dark: boolean,
  variant: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  const pulse = 1 + beat * 0.06;

  if (variant % 3 === 0) {
    // Rising kinetic progress bars
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.05)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const h = (0.32 + 0.14 * i + Math.sin(t * 3 + i) * 0.08) * r * 1.2;
      ctx.fillStyle = i % 2 === 0 ? pal.primary : pal.secondary;
      ctx.beginPath();
      ctx.roundRect(-r * 0.58 + i * (r * 0.25), r * 0.52 - h, r * 0.16, h, 10);
      ctx.fill();
    }
  } else if (variant % 3 === 1) {
    // Orbiting concentric geometric rings
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88 * pulse, t * 0.5, t * 0.5 + Math.PI * 1.45);
    ctx.stroke();
    ctx.strokeStyle = pal.secondary;
    ctx.lineWidth = 4;
    ctx.setLineDash([16, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, -t * 0.7, -t * 0.7 + Math.PI * 1.65);
    ctx.stroke();
    ctx.setLineDash([]);
    drawStarburst(ctx, 0, 0, r * 0.34 * pulse, r * 0.15, 8, pal.pop, t * 0.6);
  } else {
    // Bold angled graphic cards echoing motion-design composition
    ctx.rotate(-0.08 + Math.sin(t * 1.2) * 0.03);
    drawFastCard(ctx, -r * 0.68, -r * 0.55, r * 1.36, r * 1.1, 28, pal.primary, dark ? '#FFFFFF' : pal.ink, pal.pop);
    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.roundRect(-r * 0.48, -r * 0.28, r * 0.96, 18, 9);
    ctx.roundRect(-r * 0.48, -r * 0.04, r * 0.68, 18, 9);
    ctx.roundRect(-r * 0.48, r * 0.2, r * 0.82, 18, 9);
    ctx.fill();
  }
  ctx.restore();
}

export function renderStudioStageFrame(
  ctx: CanvasRenderingContext2D,
  reel: ReelItem,
  timeSec: number,
  opts: StudioStageRenderOptions,
): void {
  const timings = opts.sceneTimings ?? resolveReelTimings(reel, opts.durationSec);
  const t = clamp(timeSec, 0, timings.duration);
  const beat = clamp(opts.beatEnergy ?? 0, 0, 1);

  const hash = Math.abs((reel.seed || 0) + (reel.index || 0) * 7 + (reel.accentPaletteIndex ?? 0) * 3);
  const pal = STUDIO_PALETTES[hash % STUDIO_PALETTES.length];
  const arch = ARCHETYPES[hash % ARCHETYPES.length];
  const sticker = STICKERS[(hash + 1) % STICKERS.length];
  const physics = PHYSICS[(hash + 2) % PHYSICS.length];
  const mirror = hash % 2 === 1;

  const hookEnd = timings.hookEnd;
  const ideaEnd = timings.ideaEnd;
  const detailEnd = timings.hasDedicatedDetailScene ? timings.detailEnd : timings.ideaEnd;

  const keywords =
    reel.keywords && reel.keywords.length >= 3
      ? reel.keywords.slice(0, 3)
      : ['Enfoque claro', 'Valor real', 'Acción directa'];

  const bizName = (opts.businessName || 'DZ Studio').trim();
  const detailText = (reel.detail && reel.detail.trim()) || reel.idea;

  // STRICT contextual lookup: studio equipment appears ONLY when the text actually mentions it!
  const hookGear = matchGearForText(reel.hook);
  const ideaGear = matchGearForText(reel.idea);
  const detailGear = matchGearForText(detailText);

  const hookService = matchServiceObjectForText(reel.hook);
  const ideaService = matchServiceObjectForText(reel.idea);
  const detailService = matchServiceObjectForText(detailText) ?? pick3DAssetForReel(reel);

  const p1 = pickCharacterForReel(reel, 0);
  const p2 = pickCharacterForReel(reel, 1);
  const p3 = pickCharacterForReel(reel, 2);
  const p4 = pickCharacterForReel(reel, 3);

  ctx.save();

  // Select EXACT single active scene so scenes never bleed to 0 opacity / black!
  if (t < hookEnd) {
    // ----------------------------------------------------------------
    // SCENE 1: HOOK — Full opacity right from t=0!
    // ----------------------------------------------------------------
    const lt = t;
    const enter = motionEase(Math.min(1, lt / 0.32 + 0.35), physics);
    const darkHook = arch === 'diagonal_kinetic';

    drawFastBackdrop(
      ctx,
      darkHook ? pal.darkBg : pal.lightBg,
      darkHook ? '#0B0F18' : pal.softBg,
      pal,
      arch,
      t,
      darkHook,
    );

    // Big architectural index watermark in revista_split
    if (arch === 'revista_split') {
      ctx.save();
      ctx.font = `900 290px ${SANS}`;
      ctx.strokeStyle = `${pal.primary}26`;
      ctx.lineWidth = 4;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.strokeText('01', SAFE_RIGHT, 175);
      ctx.restore();
    }

    drawGraphicSticker(
      ctx,
      bizName.slice(0, 20),
      arch === 'poster_sticker' ? CENTER_X : SAFE_LEFT + 175,
      238,
      sticker,
      darkHook ? pal.pop : pal.primary,
      darkHook ? pal.ink : '#FFFFFF',
      darkHook ? '#FFFFFF' : pal.ink,
      arch === 'poster_sticker' ? -0.04 : 0,
      clamp(0.7 + 0.3 * enter),
    );

    const hookFit = fitText(
      ctx,
      reel.hook,
      SAFE_WIDTH - (arch === 'revista_split' ? 70 : 40),
      290,
      arch === 'poster_sticker' ? 82 : 74,
      42,
      (s) => (arch === 'galeria_minimal' ? `${SERIF_ITALIC} ${s}px ${SERIF_FAMILY}` : `800 ${s}px ${SANS}`),
      1.12,
      3,
    );
    const textX = arch === 'poster_sticker' || arch === 'galeria_minimal' ? CENTER_X : SAFE_LEFT + (arch === 'revista_split' ? 60 : 20);
    const textAlign = arch === 'poster_sticker' || arch === 'galeria_minimal' ? 'center' : 'left';
    const textY = 315;

    if (arch === 'poster_sticker') {
      drawFastCard(ctx, SAFE_LEFT, textY - 24, SAFE_WIDTH, hookFit.totalHeight + 68, 28, '#FFFFFF', pal.ink, pal.secondary);
    }

    drawSyncedLines(
      ctx,
      hookFit.lines,
      textX,
      textY + (arch === 'poster_sticker' ? 10 : 0),
      hookFit.lineHeight,
      arch === 'galeria_minimal' ? `${SERIF_ITALIC} ${hookFit.fontSize}px ${SERIF_FAMILY}` : `800 ${hookFit.fontSize}px ${SANS}`,
      darkHook ? '#FFFFFF' : pal.ink,
      darkHook ? pal.pop : pal.secondary,
      darkHook ? '#94A3B8' : pal.inkSoft,
      t,
      timings.hookSpeechStart ?? 0.08,
      timings.hookSpeechEnd ?? Math.max(0.6, hookEnd - 0.1),
      textAlign,
      2,
    );

    // Visual stage: strictly mentioned gear OR matching service object OR clean abstract graphic + presenter!
    const sideItem: Visual3DKey | null = hookGear[0] ?? hookService;
    const presX = mirror ? 365 : 715;
    const sideX = mirror ? 750 : 300;
    const floorY = 1495;

    if (sideItem) {
      if (darkHook) {
        draw3DAsset(ctx, sideItem, sideX, 1100, 355 * (0.9 + 0.1 * enter), {
          circularPlate: true,
          plateColor: '#FFFFFF',
          shadow: true,
        });
      } else {
        draw3DAsset(ctx, sideItem, sideX, floorY - 30, 480 * (0.92 + 0.08 * enter), {
          multiply: true,
          anchorBottom: true,
        });
      }
    } else {
      drawAbstractFocusGraphic(ctx, pal, sideX, 1080, 175, t, beat, darkHook, hash);
    }

    // Presenter model anchored cleanly
    ctx.save();
    ctx.fillStyle = darkHook ? `${pal.pop}30` : `${pal.primary}22`;
    ctx.beginPath();
    ctx.arc(presX, 1090, 210, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (darkHook) {
      draw3DAsset(ctx, p1, presX, 1110, 450 * (0.9 + 0.1 * enter), {
        circularPlate: true,
        plateColor: pal.softBg,
        shadow: true,
      });
    } else {
      draw3DAsset(ctx, p1, presX, floorY + Math.sin(t * 2.1) * 4, 730 * (0.92 + 0.08 * enter), {
        multiply: true,
        anchorBottom: true,
        flipX: mirror,
      });
    }

    if (arch === 'poster_sticker') {
      drawStarburst(ctx, REEL_WIDTH - 120, 740, 46 + beat * 8, 19, 8, pal.pop, t * 0.8);
    }
  } else if (t < ideaEnd) {
    // ----------------------------------------------------------------
    // SCENE 2: IDEA — Contrasting color & distinct layout!
    // ----------------------------------------------------------------
    const lt = t - hookEnd;
    const enter = motionEase(lt / 0.34, physics);
    const darkIdea = arch === 'galeria_minimal' || arch === 'poster_sticker';

    drawFastBackdrop(
      ctx,
      darkIdea ? pal.darkBg : pal.tintBg,
      darkIdea ? '#090D16' : pal.lightBg,
      pal,
      ARCHETYPES[(hash + 1) % ARCHETYPES.length],
      t,
      darkIdea,
    );

    drawGraphicSticker(
      ctx,
      'IDEA CLAVE',
      CENTER_X,
      240,
      STICKERS[(hash + 2) % STICKERS.length],
      pal.secondary,
      '#FFFFFF',
      darkIdea ? '#FFFFFF' : pal.ink,
      arch === 'diagonal_kinetic' ? -0.05 : 0.03,
      clamp(enter),
    );

    const ideaFit = fitText(
      ctx,
      reel.idea,
      SAFE_WIDTH - 76,
      300,
      64,
      36,
      (s) => `800 ${s}px ${SANS}`,
      1.15,
      4,
    );
    const cardY = 315;
    const cardH = Math.max(210, ideaFit.totalHeight + 76);

    if (!darkIdea) {
      drawFastCard(ctx, SAFE_LEFT, cardY, SAFE_WIDTH, cardH, 28, '#FFFFFF', pal.ink, pal.primary);
    } else {
      ctx.fillStyle = pal.pop;
      ctx.beginPath();
      ctx.roundRect(CENTER_X - 55, cardY - 12, 110, 8, 4);
      ctx.fill();
    }

    drawSyncedLines(
      ctx,
      ideaFit.lines,
      darkIdea ? CENTER_X : SAFE_LEFT + 38,
      cardY + 34,
      ideaFit.lineHeight,
      `800 ${ideaFit.fontSize}px ${SANS}`,
      darkIdea ? '#FFFFFF' : pal.ink,
      darkIdea ? pal.pop : pal.primary,
      darkIdea ? '#94A3B8' : pal.inkSoft,
      t,
      timings.ideaSpeechStart ?? hookEnd + 0.04,
      timings.ideaSpeechEnd ?? Math.max(hookEnd + 0.6, ideaEnd - 0.1),
      darkIdea ? 'center' : 'left',
      3,
    );

    // STRICT: Only show studio gear if actually mentioned in reel.idea!
    const mentionedGear = ideaGear[0] ?? null;
    const visualObj: Visual3DKey | null = mentionedGear ?? ideaService;
    const objX = mirror ? 740 : 320;
    const presX = mirror ? 305 : 755;

    if (visualObj) {
      draw3DAsset(ctx, visualObj, objX, 1080 + Math.sin(t * 1.9) * 8, darkIdea ? 375 : 440, {
        circularPlate: darkIdea,
        plateColor: '#FFFFFF',
        multiply: !darkIdea,
        shadow: darkIdea,
      });
    } else {
      drawAbstractFocusGraphic(ctx, pal, objX, 1080, 185, t, beat, darkIdea, hash + 1);
    }

    draw3DAsset(ctx, p2, presX, darkIdea ? 1100 : 1495, darkIdea ? 430 : 690, {
      circularPlate: darkIdea,
      plateColor: pal.softBg,
      multiply: !darkIdea,
      anchorBottom: !darkIdea,
      shadow: darkIdea,
      flipX: !mirror,
    });

    // Keyword chip #1 neatly grounded at bottom center
    drawGraphicSticker(
      ctx,
      `01 · ${keywords[0]}`,
      CENTER_X,
      1525,
      sticker,
      pal.primary,
      '#FFFFFF',
      darkIdea ? pal.pop : pal.ink,
      0,
      clamp(motionEase((lt - 0.18) / 0.3, physics)),
    );
  } else if (timings.hasDedicatedDetailScene && t < detailEnd) {
    // ----------------------------------------------------------------
    // SCENE 3: DETAIL — Clean 3-point breakdown + mentioned gear ONLY!
    // ----------------------------------------------------------------
    const lt = t - ideaEnd;
    const enter = motionEase(lt / 0.34, physics);
    const brightDetail = true;

    drawFastBackdrop(
      ctx,
      pal.softBg,
      pal.tintBg,
      pal,
      ARCHETYPES[(hash + 2) % ARCHETYPES.length],
      t,
      false,
    );

    const dFit = fitText(
      ctx,
      detailText,
      SAFE_WIDTH - 40,
      220,
      58,
      34,
      (s) => `800 ${s}px ${SANS}`,
      1.15,
      3,
    );
    drawSyncedLines(
      ctx,
      dFit.lines,
      CENTER_X,
      235,
      dFit.lineHeight,
      `800 ${dFit.fontSize}px ${SANS}`,
      pal.ink,
      pal.primary,
      pal.inkSoft,
      t,
      timings.detailSpeechStart ?? ideaEnd + 0.04,
      timings.detailSpeechEnd ?? Math.max(ideaEnd + 0.6, detailEnd - 0.1),
      'center',
      2,
    );

    // 3 stylized keyword rows — show a mentioned object ONLY on the matching keyword if present!
    const kwObjects: Array<Visual3DKey | null> = keywords.map((kw, i) => {
      const g = matchGearForText(kw);
      if (g.length > 0) return g[0];
      const s = matchServiceObjectForText(kw);
      if (s) return s;
      // Only slot 0 may display the explicitly mentioned detail gear/service object
      if (i === 0) return detailGear[0] ?? detailService;
      return null;
    });

    const rowBaseY = 530;
    keywords.forEach((kw, idx) => {
      const rp = motionEase((lt - idx * 0.12) / 0.36, physics);
      const cw = 540;
      const ch = 195;
      const rx = SAFE_LEFT + (idx % 2 === 1 ? 26 : 0);
      const ry = rowBaseY + idx * 240;
      const accent = idx % 2 === 0 ? pal.primary : pal.secondary;

      ctx.save();
      ctx.translate(rx + cw / 2, ry + ch / 2 + (1 - rp) * 26);
      ctx.rotate(arch === 'poster_sticker' ? (idx % 2 === 0 ? -0.024 : 0.02) : 0);
      ctx.scale(0.92 + 0.08 * rp, 0.92 + 0.08 * rp);

      drawFastCard(
        ctx,
        -cw / 2,
        -ch / 2,
        cw,
        ch,
        arch === 'diagonal_kinetic' ? 14 : 26,
        '#FFFFFF',
        pal.ink,
        accent,
      );

      const obj = kwObjects[idx];
      if (obj) {
        ctx.fillStyle = `${accent}1E`;
        ctx.beginPath();
        ctx.arc(-cw / 2 + 98, 0, 68, 0, Math.PI * 2);
        ctx.fill();
        draw3DAsset(ctx, obj, -cw / 2 + 98, 0, 124, { multiply: brightDetail });
        ctx.font = `700 22px ${MONO}`;
        ctx.fillStyle = accent;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(`0${idx + 1}`, -cw / 2 + 190, -48);
        ctx.font = `800 34px ${SANS}`;
        ctx.fillStyle = pal.ink;
        ctx.fillText(kw, -cw / 2 + 190, -10, cw - 220);
      } else {
        // Bold typographic badge instead of forcing random unrelated equipment!
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(-cw / 2 + 78, 0, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = `900 32px ${MONO}`;
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`0${idx + 1}`, -cw / 2 + 78, 2);

        ctx.font = `800 38px ${SANS}`;
        ctx.fillStyle = pal.ink;
        ctx.textAlign = 'left';
        ctx.fillText(kw, -cw / 2 + 148, 2, cw - 176);
      }
      ctx.restore();
    });

    // Distinct presenter model #3 guiding the 3 points
    draw3DAsset(ctx, p3, 825, 1495, 700 * (0.94 + 0.06 * clamp(enter)), {
      multiply: true,
      anchorBottom: true,
    });
  } else {
    // ----------------------------------------------------------------
    // CLOSING SCENE: Crisp Brand Medallion + Synced CTA + Presenter #4
    // ----------------------------------------------------------------
    const lt = t - detailEnd;
    const enter = motionEase(lt / 0.36, physics);

    drawFastBackdrop(
      ctx,
      pal.lightBg,
      pal.tintBg,
      pal,
      ARCHETYPES[(hash + 3) % ARCHETYPES.length],
      t,
      false,
    );

    drawGraphicSticker(
      ctx,
      'SIGUIENTE PASO',
      CENTER_X,
      315,
      sticker,
      pal.primary,
      '#FFFFFF',
      pal.ink,
      0,
      clamp(enter),
    );

    const logoSize = 264;
    const logoCY = 560;
    const logoPop = clamp(0.84 + 0.16 * enter);

    ctx.save();
    ctx.translate(CENTER_X, logoCY);
    ctx.scale(logoPop, logoPop);
    ctx.strokeStyle = pal.secondary;
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, logoSize / 2 + 24, t * 0.4, t * 0.4 + Math.PI * 1.85);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, logoSize / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 6;
    ctx.stroke();

    if (opts.logoImage && opts.logoImage.complete && opts.logoImage.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, logoSize / 2 - 14, 0, Math.PI * 2);
      ctx.clip();
      const box = logoSize - 46;
      const ratio = Math.min(box / opts.logoImage.naturalWidth, box / opts.logoImage.naturalHeight);
      const dw = opts.logoImage.naturalWidth * ratio;
      const dh = opts.logoImage.naturalHeight * ratio;
      ctx.drawImage(opts.logoImage, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    } else {
      const initials = bizName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('');
      ctx.font = `900 94px ${SANS}`;
      ctx.fillStyle = pal.primary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials || 'DZ', 0, 4);
    }
    ctx.restore();

    const bizFit = fitText(
      ctx,
      bizName,
      SAFE_WIDTH,
      135,
      74,
      42,
      (s) => `800 ${s}px ${SANS}`,
      1.08,
      2,
    );
    let y = 748;
    ctx.font = `800 ${bizFit.fontSize}px ${SANS}`;
    ctx.fillStyle = pal.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    bizFit.lines.forEach((line, idx) => {
      ctx.fillText(line, CENTER_X, y + idx * bizFit.lineHeight, SAFE_WIDTH);
    });
    y += bizFit.totalHeight + 28;

    const ctaFit = fitText(
      ctx,
      reel.cta,
      SAFE_WIDTH - 96,
      240,
      54,
      32,
      (s) => `800 ${s}px ${SANS}`,
      1.2,
      3,
    );
    drawSyncedLines(
      ctx,
      ctaFit.lines,
      CENTER_X,
      y,
      ctaFit.lineHeight,
      `800 ${ctaFit.fontSize}px ${SANS}`,
      pal.ink,
      pal.secondary,
      pal.inkSoft,
      t,
      timings.ctaSpeechStart ?? detailEnd + 0.04,
      timings.ctaSpeechEnd ?? Math.max(detailEnd + 0.5, timings.duration - 0.35),
      'center',
      2,
    );

    // Final cameo: Presenter #4 cleanly bottom-right + matching graphic bottom-left
    drawAbstractFocusGraphic(ctx, pal, 215, 1390, 105, t, beat, false, hash + 2);
    draw3DAsset(ctx, p4, 830, 1525, 490 * (0.94 + 0.06 * clamp(enter)), {
      multiply: true,
      anchorBottom: true,
    });
  }

  // Smooth brief cut transitions that NEVER turn the screen black
  drawLightTransition(ctx, t, hookEnd, pal, hash % 2 === 0 ? 'ribbon' : 'iris');
  drawLightTransition(ctx, t, ideaEnd, pal, 'flash');
  if (timings.hasDedicatedDetailScene) {
    drawLightTransition(ctx, t, detailEnd, pal, 'iris');
  }

  if (opts.showSafeGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 118, 110, 0.45)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(SAFE_LEFT, SAFE_TOP, SAFE_WIDTH, SAFE_BOTTOM - SAFE_TOP);
    ctx.setLineDash([]);
    ctx.fillStyle = pal.primary;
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
