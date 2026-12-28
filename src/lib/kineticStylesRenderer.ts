import {
  CustomReferenceStyle,
  REEL_HEIGHT,
  REEL_WIDTH,
  ReelColors,
  ReelItem,
  SceneTimings,
  resolveReelTimings,
} from '../types';
import {
  draw3DAsset,
  matchGearForText,
  matchServiceObjectForText,
  pickCharacterForReel,
} from './visualAssets3D';

export interface KineticStyleRenderOptions {
  businessName: string;
  topic: string;
  colors: ReelColors;
  logoImage: HTMLImageElement | null;
  durationSec?: number;
  sceneTimings?: SceneTimings;
  beatEnergy?: number;
  showSafeGuides?: boolean;
  customRefStyle?: CustomReferenceStyle | null;
}

const SAFE_LEFT = 84;
const SAFE_RIGHT = REEL_WIDTH - 84;
const SAFE_WIDTH = SAFE_RIGHT - SAFE_LEFT;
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

function easeOutExpo(t: number): number {
  const x = clamp(t);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${cur} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) cur = next;
    else {
      lines.push(cur);
      cur = words[i];
    }
  }
  lines.push(cur);
  return lines;
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxHeight: number,
  startSize: number,
  minSize: number,
  fontFn: (s: number) => string,
  lhRatio: number,
  maxLines: number,
) {
  const clean = text.trim() || ' ';
  for (let s = startSize; s >= minSize; s -= 2) {
    ctx.font = fontFn(s);
    const lines = wrapText(ctx, clean, maxWidth);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const lh = s * lhRatio;
    const totalH = lines.length * lh;
    if (widest <= maxWidth && totalH <= maxHeight && lines.length <= maxLines) {
      return { fontSize: s, lineHeight: lh, lines, totalHeight: totalH };
    }
  }
  ctx.font = fontFn(minSize);
  const lines = wrapText(ctx, clean, maxWidth).slice(0, maxLines);
  const lh = minSize * lhRatio;
  return { fontSize: minSize, lineHeight: lh, lines, totalHeight: lines.length * lh };
}

function drawSyncedWords(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  anchorX: number,
  startY: number,
  lineHeight: number,
  font: string,
  baseColor: string,
  accentColor: string,
  mutedColor: string,
  t: number,
  sStart: number,
  sEnd: number,
  align: 'center' | 'left' = 'center',
  accentEvery = 2,
): void {
  const lw = lines.map((l) => l.split(/\s+/).filter(Boolean));
  const weights: number[] = [];
  for (const row of lw) {
    for (const w of row) weights.push(Math.max(1.5, w.length + 0.6));
  }
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  const span = Math.max(0.35, sEnd - sStart);

  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const sp = ctx.measureText(' ').width;
  let idx = 0;
  let acc = 0;

  for (let li = 0; li < lw.length; li++) {
    const words = lw[li];
    const ws = words.map((w) => ctx.measureText(w).width);
    const rowW = ws.reduce((a, b) => a + b, 0) + Math.max(0, words.length - 1) * sp;
    let cx = align === 'center' ? anchorX - rowW / 2 : anchorX;
    const ly = startY + li * lineHeight;

    for (let wi = 0; wi < words.length; wi++) {
      const word = words[wi];
      const wStart = sStart + (acc / totalW) * span - 0.1;
      acc += weights[idx];
      const isAcc = (idx + 1) % accentEvery === 0 || (li === lw.length - 1 && wi === words.length - 1);
      idx++;

      const rp = easeOutCubic(clamp((t - wStart) / 0.14));
      ctx.save();
      if (t < wStart) {
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = mutedColor;
        ctx.fillText(word, cx, ly + 6);
      } else {
        ctx.globalAlpha = 0.45 + 0.55 * rp;
        ctx.fillStyle = isAcc ? accentColor : baseColor;
        ctx.fillText(word, cx, ly + (1 - rp) * 10);
      }
      ctx.restore();
      cx += ws[wi] + sp;
    }
  }
  ctx.restore();
}

function drawSafeGuide(ctx: CanvasRenderingContext2D, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(SAFE_LEFT, SAFE_TOP, SAFE_WIDTH, SAFE_BOTTOM - SAFE_TOP);
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.fillRect(SAFE_LEFT + 12, SAFE_TOP + 12, 236, 40);
  ctx.font = `600 22px ${MONO}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Zona segura IG/TT', SAFE_LEFT + 24, SAFE_TOP + 33);
  ctx.restore();
}

function drawLogoMedallion(
  ctx: CanvasRenderingContext2D,
  logoImage: HTMLImageElement | null,
  bizName: string,
  cx: number,
  cy: number,
  size: number,
  ringColor: string,
  bgColor = '#FFFFFF',
  textColor = '#0F172A',
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 8;
  ctx.stroke();

  if (logoImage && logoImage.complete && logoImage.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, size / 2 - 14, 0, Math.PI * 2);
    ctx.clip();
    const box = size - 44;
    const ratio = Math.min(box / logoImage.naturalWidth, box / logoImage.naturalHeight);
    const dw = logoImage.naturalWidth * ratio;
    const dh = logoImage.naturalHeight * ratio;
    ctx.drawImage(logoImage, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  } else {
    const initials = (bizName || 'DZ')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
    ctx.font = `900 ${Math.round(size * 0.36)}px ${SANS}`;
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials || 'DZ', 0, 4);
  }
  ctx.restore();
}

/**
 * Applies fast cinematic camera punch-zoom + whip slide transform right after a scene cut.
 */
function applyCameraCut(
  ctx: CanvasRenderingContext2D,
  localT: number,
  mode: 'zoom' | 'whip' | 'iris' | 'flash',
  dir = 1,
): void {
  const p = easeOutExpo(clamp(localT / 0.28));
  if (mode === 'zoom') {
    const scale = 1 + (1 - p) * 0.16;
    ctx.translate(CENTER_X, REEL_HEIGHT / 2);
    ctx.scale(scale, scale);
    ctx.translate(-CENTER_X, -REEL_HEIGHT / 2);
  } else if (mode === 'whip') {
    ctx.translate((1 - p) * 240 * dir, 0);
  }
}

// ---------------------------------------------------------------------------
// STYLE 5: ZOOM CINÉTICO (Ref. 5) — Fast zooms, whip cuts, diagonals & pop energy
// ---------------------------------------------------------------------------
const KZ_PALETTES = [
  { bg: '#FFEA00', dark: '#111114', accent: '#FF2D55', pop: '#00E5FF' },
  { bg: '#0D1321', dark: '#FFFFFF', accent: '#FF6B00', pop: '#A3E635' },
  { bg: '#4F46E5', dark: '#FFFFFF', accent: '#FACC15', pop: '#FB7185' },
  { bg: '#FF3B30', dark: '#FFFFFF', accent: '#FDE047', pop: '#18181B' },
];

export function renderKineticZoomFrame(
  ctx: CanvasRenderingContext2D,
  reel: ReelItem,
  timeSec: number,
  opts: KineticStyleRenderOptions,
): void {
  const timings = opts.sceneTimings ?? resolveReelTimings(reel, opts.durationSec);
  const t = clamp(timeSec, 0, timings.duration);
  const beat = clamp(opts.beatEnergy ?? 0, 0, 1);

  const hookEnd = timings.hookEnd;
  const ideaEnd = timings.ideaEnd;
  const detailEnd = timings.hasDedicatedDetailScene ? timings.detailEnd : timings.ideaEnd;

  const sceneIdx =
    t < hookEnd ? 0 : t < ideaEnd ? 1 : timings.hasDedicatedDetailScene && t < detailEnd ? 2 : 3;
  const localT =
    sceneIdx === 0 ? t : sceneIdx === 1 ? t - hookEnd : sceneIdx === 2 ? t - ideaEnd : t - detailEnd;
  const pal = KZ_PALETTES[(Math.abs(reel.seed || 0) + sceneIdx) % KZ_PALETTES.length];
  const isLightBg = pal.bg === '#FFEA00';

  const detailText = (reel.detail && reel.detail.trim()) || reel.idea;
  const keywords = reel.keywords?.length ? reel.keywords.slice(0, 3) : ['Foco', 'Ritmo', 'Impacto'];
  const bizName = (opts.businessName || 'DZ Studio').trim();

  ctx.save();
  // Solid opaque background FIRST
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  applyCameraCut(ctx, localT, sceneIdx % 2 === 0 ? 'zoom' : 'whip', sceneIdx === 1 ? -1 : 1);

  // Kinetic diagonal motion slabs
  ctx.save();
  ctx.translate(CENTER_X, REEL_HEIGHT / 2);
  ctx.rotate(sceneIdx % 2 === 0 ? -0.18 : 0.16);
  const slide = Math.sin(t * 2.2) * 40;
  ctx.fillStyle = pal.accent;
  ctx.globalAlpha = 0.2;
  ctx.fillRect(-900 + slide, -620, 1800, 180);
  ctx.fillStyle = pal.pop;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(-900 - slide, 380, 1800, 140);
  ctx.restore();

  // Continuous horizontal ticker tape near top & bottom
  const drawTicker = (y: number, txt: string, dir: number, bg: string, fg: string) => {
    ctx.save();
    ctx.fillStyle = bg;
    ctx.fillRect(0, y, REEL_WIDTH, 54);
    ctx.font = `800 24px ${MONO}`;
    ctx.fillStyle = fg;
    ctx.textBaseline = 'middle';
    const chunk = `${txt.toUpperCase()}  ///  `;
    const cw = ctx.measureText(chunk).width;
    const offset = ((t * 140 * dir) % cw + cw) % cw;
    for (let x = -cw + offset; x < REEL_WIDTH + cw; x += cw) {
      ctx.fillText(chunk, x, y + 28);
    }
    ctx.restore();
  };

  drawTicker(118, `${bizName} · ${keywords.join(' · ')}`, 1, pal.dark, pal.bg);
  drawTicker(REEL_HEIGHT - 175, `${reel.title} · ${bizName}`, -1, pal.accent, '#FFFFFF');

  const presenter = pickCharacterForReel(reel, sceneIdx);

  if (sceneIdx === 0) {
    const f = fitText(ctx, reel.hook, SAFE_WIDTH - 40, 420, 96, 52, (s) => `900 ${s}px ${SANS}`, 1.04, 4);
    drawSyncedWords(
      ctx,
      f.lines,
      CENTER_X,
      360,
      f.lineHeight,
      `900 ${f.fontSize}px ${SANS}`,
      pal.dark,
      isLightBg ? pal.accent : pal.accent,
      isLightBg ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.32)',
      t,
      timings.hookSpeechStart ?? 0.08,
      timings.hookSpeechEnd ?? Math.max(0.6, hookEnd - 0.1),
      'center',
      2,
    );

    const hitGear = matchGearForText(reel.hook)[0] ?? matchServiceObjectForText(reel.hook);
    if (hitGear) {
      draw3DAsset(ctx, hitGear, 300, 1180 + beat * -18, 360, {
        circularPlate: true,
        plateColor: '#FFFFFF',
        shadow: true,
      });
      draw3DAsset(ctx, presenter, 760, 1210, 420, {
        circularPlate: true,
        plateColor: '#FFFFFF',
        shadow: true,
      });
    } else {
      draw3DAsset(ctx, presenter, CENTER_X, 1200 + Math.sin(t * 3) * 8, 480, {
        circularPlate: true,
        plateColor: '#FFFFFF',
        shadow: true,
      });
    }
  } else if (sceneIdx === 1) {
    // High-contrast tilted card + whip zoom reveal
    const f = fitText(ctx, reel.idea, SAFE_WIDTH - 100, 380, 74, 40, (s) => `900 ${s}px ${SANS}`, 1.1, 4);
    ctx.save();
    ctx.translate(CENTER_X, 560);
    ctx.rotate(-0.03);
    ctx.fillStyle = isLightBg ? '#111114' : '#FFFFFF';
    ctx.fillRect(-SAFE_WIDTH / 2, -f.totalHeight / 2 - 48, SAFE_WIDTH, f.totalHeight + 96);
    ctx.restore();

    drawSyncedWords(
      ctx,
      f.lines,
      CENTER_X,
      560 - f.totalHeight / 2,
      f.lineHeight,
      `900 ${f.fontSize}px ${SANS}`,
      isLightBg ? '#FFFFFF' : '#111114',
      pal.accent,
      'rgba(128,128,128,0.4)',
      t,
      timings.ideaSpeechStart ?? hookEnd + 0.04,
      timings.ideaSpeechEnd ?? Math.max(hookEnd + 0.6, ideaEnd - 0.1),
      'center',
      3,
    );

    const hitObj = matchGearForText(reel.idea)[0] ?? matchServiceObjectForText(reel.idea);
    if (hitObj) {
      draw3DAsset(ctx, hitObj, 300, 1180, 360, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
      draw3DAsset(ctx, presenter, 760, 1200, 420, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
    } else {
      draw3DAsset(ctx, presenter, CENTER_X, 1210, 460, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
    }
  } else if (sceneIdx === 2) {
    const f = fitText(ctx, detailText, SAFE_WIDTH - 60, 260, 62, 34, (s) => `800 ${s}px ${SANS}`, 1.12, 3);
    drawSyncedWords(
      ctx,
      f.lines,
      CENTER_X,
      270,
      f.lineHeight,
      `800 ${f.fontSize}px ${SANS}`,
      pal.dark,
      pal.accent,
      'rgba(150,150,150,0.4)',
      t,
      timings.detailSpeechStart ?? ideaEnd + 0.04,
      timings.detailSpeechEnd ?? Math.max(ideaEnd + 0.6, detailEnd - 0.1),
      'center',
      2,
    );

    keywords.forEach((kw, i) => {
      const rp = easeOutExpo(clamp((localT - i * 0.1) / 0.34));
      const y = 630 + i * 215;
      const offsetX = (1 - rp) * (i % 2 === 0 ? -360 : 360);
      ctx.save();
      ctx.translate(CENTER_X + offsetX, y);
      ctx.fillStyle = i === 1 ? pal.accent : pal.dark;
      ctx.fillRect(-SAFE_WIDTH / 2, 0, SAFE_WIDTH, 165);
      ctx.font = `900 44px ${MONO}`;
      ctx.fillStyle = i === 1 ? '#FFFFFF' : pal.bg;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${i + 1}`, -SAFE_WIDTH / 2 + 48, 84);
      ctx.font = `900 50px ${SANS}`;
      ctx.fillText(kw.toUpperCase(), -SAFE_WIDTH / 2 + 150, 84, SAFE_WIDTH - 200);
      ctx.restore();
    });

    draw3DAsset(ctx, presenter, CENTER_X, 1460, 290, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
  } else {
    drawLogoMedallion(ctx, opts.logoImage, bizName, CENTER_X, 540, 270, pal.accent, '#FFFFFF', '#111114');
    const bFit = fitText(ctx, bizName, SAFE_WIDTH, 140, 78, 42, (s) => `900 ${s}px ${SANS}`, 1.06, 2);
    ctx.font = `900 ${bFit.fontSize}px ${SANS}`;
    ctx.fillStyle = pal.dark;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    bFit.lines.forEach((line, i) => ctx.fillText(line, CENTER_X, 725 + i * bFit.lineHeight));

    const cFit = fitText(ctx, reel.cta, SAFE_WIDTH - 60, 280, 66, 36, (s) => `${SERIF_ITALIC} ${s}px ${SERIF_FAMILY}`, 1.15, 3);
    drawSyncedWords(
      ctx,
      cFit.lines,
      CENTER_X,
      910,
      cFit.lineHeight,
      `${SERIF_ITALIC} ${cFit.fontSize}px ${SERIF_FAMILY}`,
      pal.dark,
      pal.accent,
      'rgba(150,150,150,0.4)',
      t,
      timings.ctaSpeechStart ?? detailEnd + 0.04,
      timings.ctaSpeechEnd ?? Math.max(detailEnd + 0.5, timings.duration - 0.3),
      'center',
      2,
    );

    draw3DAsset(ctx, presenter, CENTER_X, 1440, 320, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
  }

  // Subtle flash pulse right at cut
  if (localT < 0.14) {
    ctx.save();
    ctx.globalAlpha = (1 - localT / 0.14) * 0.38;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
    ctx.restore();
  }

  ctx.restore();
  if (opts.showSafeGuides) drawSafeGuide(ctx, '#FF2D55');
}

// ---------------------------------------------------------------------------
// STYLE 6: NEON SYNTH (Ref. 6) — Dark stage, glowing wave ribbons, lens rings & live bars
// ---------------------------------------------------------------------------
export function renderNeonWaveFrame(
  ctx: CanvasRenderingContext2D,
  reel: ReelItem,
  timeSec: number,
  opts: KineticStyleRenderOptions,
): void {
  const timings = opts.sceneTimings ?? resolveReelTimings(reel, opts.durationSec);
  const t = clamp(timeSec, 0, timings.duration);
  const beat = clamp(opts.beatEnergy ?? 0, 0, 1);

  const hookEnd = timings.hookEnd;
  const ideaEnd = timings.ideaEnd;
  const detailEnd = timings.hasDedicatedDetailScene ? timings.detailEnd : timings.ideaEnd;
  const sceneIdx =
    t < hookEnd ? 0 : t < ideaEnd ? 1 : timings.hasDedicatedDetailScene && t < detailEnd ? 2 : 3;
  const localT =
    sceneIdx === 0 ? t : sceneIdx === 1 ? t - hookEnd : sceneIdx === 2 ? t - ideaEnd : t - detailEnd;

  const cyan = '#22D3EE';
  const magenta = '#F472B6';
  const lime = '#A3E635';
  const accents = [cyan, magenta, lime, cyan];
  const primary = accents[sceneIdx];
  const bizName = (opts.businessName || 'DZ Studio').trim();
  const detailText = (reel.detail && reel.detail.trim()) || reel.idea;
  const keywords = reel.keywords?.length ? reel.keywords.slice(0, 3) : ['Luz', 'Ritmo', 'Color'];

  ctx.save();
  // Rich deep gradient backdrop (always opaque!)
  const bg = ctx.createLinearGradient(0, 0, REEL_WIDTH, REEL_HEIGHT);
  bg.addColorStop(0, '#070A16');
  bg.addColorStop(0.55, '#111633');
  bg.addColorStop(1, '#080B18');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  applyCameraCut(ctx, localT, 'zoom');

  // Flowing glowing dual wave ribbons across canvas
  const drawWave = (yBase: number, amp: number, freq: number, speed: number, color: string, lw: number) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.globalAlpha = 0.45 + beat * 0.3;
    ctx.beginPath();
    for (let x = 0; x <= REEL_WIDTH; x += 24) {
      const y = yBase + Math.sin(x * freq + t * speed) * (amp + beat * 28);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  };
  drawWave(1480, 38, 0.008, 3.2, cyan, 6);
  drawWave(1525, 48, 0.006, -2.5, magenta, 4);
  drawWave(240, 26, 0.009, 2.2, lime, 3);

  // Subtle concentric rotating aperture rings behind center
  ctx.save();
  ctx.translate(CENTER_X, 1020);
  ctx.strokeStyle = primary;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 4;
  ctx.setLineDash([28, 18]);
  ctx.rotate(t * 0.35);
  ctx.beginPath();
  ctx.arc(0, 0, 360 + beat * 24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.rotate(-t * 0.7);
  ctx.strokeStyle = magenta;
  ctx.beginPath();
  ctx.arc(0, 0, 270, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Live spectrum bars at bottom safe edge
  ctx.save();
  const bars = 24;
  const barW = 24;
  const gap = 12;
  const startX = CENTER_X - (bars * (barW + gap) - gap) / 2;
  for (let i = 0; i < bars; i++) {
    const h = 18 + Math.abs(Math.sin(t * 4.5 + i * 0.55)) * 68 + beat * 52;
    ctx.fillStyle = i % 3 === 0 ? cyan : i % 3 === 1 ? magenta : lime;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.roundRect(startX + i * (barW + gap), 1650 - h, barW, h, 8);
    ctx.fill();
  }
  ctx.restore();

  const presenter = pickCharacterForReel(reel, sceneIdx + 1);

  if (sceneIdx === 0) {
    ctx.font = `700 24px ${MONO}`;
    ctx.fillStyle = primary;
    ctx.textAlign = 'center';
    ctx.fillText(`●  ${bizName.toUpperCase()}`, CENTER_X, 260);

    const f = fitText(ctx, reel.hook, SAFE_WIDTH - 40, 320, 80, 44, (s) => `800 ${s}px ${SANS}`, 1.1, 3);
    drawSyncedWords(
      ctx,
      f.lines,
      CENTER_X,
      340,
      f.lineHeight,
      `800 ${f.fontSize}px ${SANS}`,
      '#FFFFFF',
      primary,
      'rgba(255,255,255,0.28)',
      t,
      timings.hookSpeechStart ?? 0.08,
      timings.hookSpeechEnd ?? Math.max(0.6, hookEnd - 0.1),
      'center',
      2,
    );

    const obj = matchGearForText(reel.hook)[0] ?? matchServiceObjectForText(reel.hook);
    if (obj) {
      draw3DAsset(ctx, obj, 300, 1020, 340, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
      draw3DAsset(ctx, presenter, 760, 1040, 400, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
    } else {
      draw3DAsset(ctx, presenter, CENTER_X, 1020, 440, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
    }
  } else if (sceneIdx === 1) {
    const f = fitText(ctx, reel.idea, SAFE_WIDTH - 80, 320, 68, 38, (s) => `800 ${s}px ${SANS}`, 1.14, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(SAFE_LEFT, 310, SAFE_WIDTH, f.totalHeight + 88, 32);
    ctx.fill();
    ctx.stroke();

    drawSyncedWords(
      ctx,
      f.lines,
      CENTER_X,
      354,
      f.lineHeight,
      `800 ${f.fontSize}px ${SANS}`,
      '#FFFFFF',
      lime,
      'rgba(255,255,255,0.3)',
      t,
      timings.ideaSpeechStart ?? hookEnd + 0.04,
      timings.ideaSpeechEnd ?? Math.max(hookEnd + 0.6, ideaEnd - 0.1),
      'center',
      3,
    );

    const obj = matchGearForText(reel.idea)[0] ?? matchServiceObjectForText(reel.idea);
    if (obj) {
      draw3DAsset(ctx, obj, 310, 1090, 330, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
      draw3DAsset(ctx, presenter, 760, 1090, 390, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
    } else {
      draw3DAsset(ctx, presenter, CENTER_X, 1090, 420, { circularPlate: true, plateColor: '#FFFFFF', shadow: true });
    }
  } else if (sceneIdx === 2) {
    const f = fitText(ctx, detailText, SAFE_WIDTH - 60, 260, 58, 34, (s) => `800 ${s}px ${SANS}`, 1.14, 3);
    drawSyncedWords(
      ctx,
      f.lines,
      CENTER_X,
      290,
      f.lineHeight,
      `800 ${f.fontSize}px ${SANS}`,
      '#FFFFFF',
      magenta,
      'rgba(255,255,255,0.28)',
      t,
      timings.detailSpeechStart ?? ideaEnd + 0.04,
      timings.detailSpeechEnd ?? Math.max(ideaEnd + 0.6, detailEnd - 0.1),
      'center',
      2,
    );

    keywords.forEach((kw, i) => {
      const rp = easeOutExpo(clamp((localT - i * 0.12) / 0.35));
      const y = 620 + i * 205;
      const col = i === 0 ? cyan : i === 1 ? magenta : lime;
      ctx.save();
      ctx.globalAlpha = rp;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(SAFE_LEFT, y, SAFE_WIDTH, 155, 28);
      ctx.fill();
      ctx.stroke();

      ctx.font = `800 38px ${MONO}`;
      ctx.fillStyle = col;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${i + 1}`, SAFE_LEFT + 44, y + 78);

      ctx.font = `800 46px ${SANS}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(kw, SAFE_LEFT + 136, y + 78, SAFE_WIDTH - 180);
      ctx.restore();
    });
  } else {
    drawLogoMedallion(ctx, opts.logoImage, bizName, CENTER_X, 550, 270, cyan, '#FFFFFF', '#0B1020');
    const bFit = fitText(ctx, bizName, SAFE_WIDTH, 140, 74, 42, (s) => `800 ${s}px ${SANS}`, 1.08, 2);
    ctx.font = `800 ${bFit.fontSize}px ${SANS}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    bFit.lines.forEach((line, i) => ctx.fillText(line, CENTER_X, 740 + i * bFit.lineHeight));

    const cFit = fitText(ctx, reel.cta, SAFE_WIDTH - 80, 240, 56, 32, (s) => `${SERIF_ITALIC} ${s}px ${SERIF_FAMILY}`, 1.18, 3);
    drawSyncedWords(
      ctx,
      cFit.lines,
      CENTER_X,
      920,
      cFit.lineHeight,
      `${SERIF_ITALIC} ${cFit.fontSize}px ${SERIF_FAMILY}`,
      '#FFFFFF',
      lime,
      'rgba(255,255,255,0.3)',
      t,
      timings.ctaSpeechStart ?? detailEnd + 0.04,
      timings.ctaSpeechEnd ?? Math.max(detailEnd + 0.5, timings.duration - 0.3),
      'center',
      2,
    );
  }

  ctx.restore();
  if (opts.showSafeGuides) drawSafeGuide(ctx, cyan);
}

// ---------------------------------------------------------------------------
// STYLE 7: MI REFERENCIA — Exact visual DNA extracted from user's uploaded image!
// ---------------------------------------------------------------------------
const DEFAULT_REF: CustomReferenceStyle = {
  name: 'Estilo Referencia',
  bgA: '#12131A',
  bgB: '#1F1B33',
  primary: '#FF5C35',
  secondary: '#38BDF8',
  accent: '#FACC15',
  text: '#FFFFFF',
  muted: '#94A3B8',
  isDark: true,
  layout: 'poster',
  texture: 'grid',
  typography: 'serif_mix',
  transition: 'zoom',
  cardRadius: 24,
};

export function renderCustomRefFrame(
  ctx: CanvasRenderingContext2D,
  reel: ReelItem,
  timeSec: number,
  opts: KineticStyleRenderOptions,
): void {
  const s = opts.customRefStyle ?? DEFAULT_REF;
  const timings = opts.sceneTimings ?? resolveReelTimings(reel, opts.durationSec);
  const t = clamp(timeSec, 0, timings.duration);

  const hookEnd = timings.hookEnd;
  const ideaEnd = timings.ideaEnd;
  const detailEnd = timings.hasDedicatedDetailScene ? timings.detailEnd : timings.ideaEnd;
  const sceneIdx =
    t < hookEnd ? 0 : t < ideaEnd ? 1 : timings.hasDedicatedDetailScene && t < detailEnd ? 2 : 3;
  const localT =
    sceneIdx === 0 ? t : sceneIdx === 1 ? t - hookEnd : sceneIdx === 2 ? t - ideaEnd : t - detailEnd;

  const fontFam =
    s.typography === 'mono_tech' ? MONO : s.typography === 'serif_mix' ? SERIF_FAMILY : SANS;
  const fontPrefix =
    s.typography === 'serif_mix' ? SERIF_ITALIC : '800';
  const bizName = (opts.businessName || 'DZ Studio').trim();
  const detailText = (reel.detail && reel.detail.trim()) || reel.idea;
  const keywords = reel.keywords?.length ? reel.keywords.slice(0, 3) : ['Clave 1', 'Clave 2', 'Clave 3'];

  ctx.save();
  const g = ctx.createLinearGradient(0, 0, REEL_WIDTH * 0.45, REEL_HEIGHT);
  g.addColorStop(0, s.bgA);
  g.addColorStop(1, s.bgB);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  applyCameraCut(ctx, localT, s.transition, sceneIdx % 2 === 0 ? 1 : -1);

  // Extracted texture overlay
  ctx.save();
  ctx.strokeStyle = s.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
  ctx.fillStyle = s.isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)';
  ctx.lineWidth = 2;
  if (s.texture === 'grid') {
    for (let x = 0; x <= REEL_WIDTH; x += 90) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, REEL_HEIGHT); ctx.stroke();
    }
    for (let y = 0; y <= REEL_HEIGHT; y += 90) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(REEL_WIDTH, y); ctx.stroke();
    }
  } else if (s.texture === 'dots') {
    for (let x = 45; x < REEL_WIDTH; x += 90) {
      for (let y = 60; y < REEL_HEIGHT; y += 90) {
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (s.texture === 'stripes') {
    ctx.translate(CENTER_X, REEL_HEIGHT / 2);
    ctx.rotate(-0.2);
    ctx.fillStyle = s.primary;
    ctx.globalAlpha = 0.08;
    ctx.fillRect(-900, -400, 1800, 200);
    ctx.fillStyle = s.secondary;
    ctx.fillRect(-900, 260, 1800, 160);
  }
  ctx.restore();

  // Extracted layout ornament
  if (s.layout === 'split') {
    ctx.fillStyle = s.primary;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(0, 0, 120, REEL_HEIGHT);
    ctx.globalAlpha = 1;
  } else if (s.layout === 'gallery') {
    ctx.strokeStyle = s.primary;
    ctx.lineWidth = 3;
    ctx.strokeRect(52, 132, REEL_WIDTH - 104, REEL_HEIGHT - 280);
  }

  // Top style badge
  ctx.fillStyle = s.primary;
  ctx.beginPath();
  ctx.roundRect(CENTER_X - 200, 218, 400, 56, Math.max(8, s.cardRadius));
  ctx.fill();
  ctx.font = `700 22px ${MONO}`;
  ctx.fillStyle = s.isDark ? '#0B0E14' : '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.name.toUpperCase().slice(0, 22), CENTER_X, 247);

  const presenter = pickCharacterForReel(reel, sceneIdx);

  if (sceneIdx === 0) {
    const f = fitText(ctx, reel.hook, SAFE_WIDTH - 48, 340, 82, 44, (sz) => `${fontPrefix} ${sz}px ${fontFam}`, 1.12, 3);
    drawSyncedWords(
      ctx,
      f.lines,
      CENTER_X,
      340,
      f.lineHeight,
      `${fontPrefix} ${f.fontSize}px ${fontFam}`,
      s.text,
      s.accent,
      s.muted,
      t,
      timings.hookSpeechStart ?? 0.08,
      timings.hookSpeechEnd ?? Math.max(0.6, hookEnd - 0.1),
      'center',
      2,
    );

    const obj = matchGearForText(reel.hook)[0] ?? matchServiceObjectForText(reel.hook);
    if (obj) {
      draw3DAsset(ctx, obj, 300, 1140, 360, { circularPlate: s.isDark, plateColor: '#FFFFFF', multiply: !s.isDark, shadow: true });
      draw3DAsset(ctx, presenter, 760, 1160, 420, { circularPlate: s.isDark, plateColor: '#FFFFFF', multiply: !s.isDark, shadow: true });
    } else {
      draw3DAsset(ctx, presenter, CENTER_X, 1160, 480, { circularPlate: s.isDark, plateColor: '#FFFFFF', multiply: !s.isDark, shadow: true });
    }
  } else if (sceneIdx === 1) {
    const f = fitText(ctx, reel.idea, SAFE_WIDTH - 96, 330, 66, 38, (sz) => `800 ${sz}px ${SANS}`, 1.14, 4);
    ctx.fillStyle = s.isDark ? 'rgba(255,255,255,0.08)' : '#FFFFFF';
    ctx.strokeStyle = s.secondary;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(SAFE_LEFT, 330, SAFE_WIDTH, f.totalHeight + 92, s.cardRadius);
    ctx.fill();
    ctx.stroke();

    drawSyncedWords(
      ctx,
      f.lines,
      CENTER_X,
      376,
      f.lineHeight,
      `800 ${f.fontSize}px ${SANS}`,
      s.text,
      s.primary,
      s.muted,
      t,
      timings.ideaSpeechStart ?? hookEnd + 0.04,
      timings.ideaSpeechEnd ?? Math.max(hookEnd + 0.6, ideaEnd - 0.1),
      'center',
      3,
    );

    const obj = matchGearForText(reel.idea)[0] ?? matchServiceObjectForText(reel.idea);
    draw3DAsset(ctx, obj ?? presenter, CENTER_X, 1160, 440, {
      circularPlate: s.isDark,
      plateColor: '#FFFFFF',
      multiply: !s.isDark,
      shadow: true,
    });
  } else if (sceneIdx === 2) {
    const f = fitText(ctx, detailText, SAFE_WIDTH - 60, 260, 58, 34, (sz) => `${fontPrefix} ${sz}px ${fontFam}`, 1.14, 3);
    drawSyncedWords(
      ctx,
      f.lines,
      CENTER_X,
      320,
      f.lineHeight,
      `${fontPrefix} ${f.fontSize}px ${fontFam}`,
      s.text,
      s.secondary,
      s.muted,
      t,
      timings.detailSpeechStart ?? ideaEnd + 0.04,
      timings.detailSpeechEnd ?? Math.max(ideaEnd + 0.6, detailEnd - 0.1),
      'center',
      2,
    );

    keywords.forEach((kw, i) => {
      const y = 660 + i * 205;
      const col = i === 0 ? s.primary : i === 1 ? s.secondary : s.accent;
      ctx.fillStyle = s.isDark ? 'rgba(255,255,255,0.09)' : '#FFFFFF';
      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(SAFE_LEFT, y, SAFE_WIDTH, 155, s.cardRadius);
      ctx.fill();
      ctx.stroke();

      ctx.font = `800 34px ${MONO}`;
      ctx.fillStyle = col;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${i + 1}`, SAFE_LEFT + 44, y + 78);

      ctx.font = `800 44px ${SANS}`;
      ctx.fillStyle = s.text;
      ctx.fillText(kw, SAFE_LEFT + 132, y + 78, SAFE_WIDTH - 170);
    });
  } else {
    drawLogoMedallion(ctx, opts.logoImage, bizName, CENTER_X, 550, 270, s.primary, '#FFFFFF', '#0F172A');
    const bFit = fitText(ctx, bizName, SAFE_WIDTH, 140, 74, 42, (sz) => `800 ${sz}px ${SANS}`, 1.08, 2);
    ctx.font = `800 ${bFit.fontSize}px ${SANS}`;
    ctx.fillStyle = s.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    bFit.lines.forEach((line, i) => ctx.fillText(line, CENTER_X, 740 + i * bFit.lineHeight));

    const cFit = fitText(ctx, reel.cta, SAFE_WIDTH - 80, 260, 56, 32, (sz) => `${fontPrefix} ${sz}px ${fontFam}`, 1.18, 3);
    drawSyncedWords(
      ctx,
      cFit.lines,
      CENTER_X,
      920,
      cFit.lineHeight,
      `${fontPrefix} ${cFit.fontSize}px ${fontFam}`,
      s.text,
      s.accent,
      s.muted,
      t,
      timings.ctaSpeechStart ?? detailEnd + 0.04,
      timings.ctaSpeechEnd ?? Math.max(detailEnd + 0.5, timings.duration - 0.3),
      'center',
      2,
    );
  }

  ctx.restore();
  if (opts.showSafeGuides) drawSafeGuide(ctx, s.primary);
}
