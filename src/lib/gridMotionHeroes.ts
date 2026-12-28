import { IconTheme } from '../types';
import { drawThemeIcon } from './reelIcons';

function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  const x = clamp(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t: number): number {
  const x = clamp(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function drawGlossySphere(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  baseHex: string,
  highlightHex = '#F7FEE7',
): void {
  ctx.save();
  // Soft drop shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = radius * 0.55;
  ctx.shadowOffsetX = radius * 0.14;
  ctx.shadowOffsetY = radius * 0.22;

  const grad = ctx.createRadialGradient(
    cx - radius * 0.32,
    cy - radius * 0.34,
    radius * 0.08,
    cx,
    cy,
    radius,
  );
  grad.addColorStop(0, highlightHex);
  grad.addColorStop(0.45, baseHex);
  grad.addColorStop(1, '#1A2E05');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawSparkleShard(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  rotationRad: number,
  colorTop: string,
  colorBottom: string,
  alpha = 1,
): void {
  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  ctx.translate(cx, cy);
  ctx.rotate(rotationRad);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 12;

  const grad = ctx.createLinearGradient(-size, -size, size, size);
  grad.addColorStop(0, colorTop);
  grad.addColorStop(1, colorBottom);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.16, -size * 0.16, size, 0);
  ctx.quadraticCurveTo(size * 0.16, size * 0.16, 0, size);
  ctx.quadraticCurveTo(-size * 0.16, size * 0.16, -size, 0);
  ctx.quadraticCurveTo(-size * 0.16, -size * 0.16, 0, -size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draws the signature rising gradient bar chart with crisp trend arrow from the reference video.
 */
export function drawAnimatedBarChart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  progress: number,
  primary: string,
): void {
  const barW = 86;
  const gap = 36;
  const bars = [
    { h: 120, top: '#5EEAD4', bottom: '#0F766E' },
    { h: 225, top: '#818CF8', bottom: primary },
    { h: 175, top: '#F472B6', bottom: '#BE185D' },
    { h: 290, top: '#FBBF24', bottom: '#EA580C' },
  ];
  const totalW = bars.length * barW + (bars.length - 1) * gap;
  const baseLineY = cy + 150;
  const startX = cx - totalW / 2;

  ctx.save();
  // Soft floor shadow
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.beginPath();
  ctx.roundRect(startX - 24, baseLineY, totalW + 48, 8, 4);
  ctx.fill();

  const tops: Array<{ x: number; y: number }> = [];

  bars.forEach((bar, i) => {
    const bp = easeOutBack(clamp((progress - i * 0.11) / 0.55));
    const curH = Math.max(8, bar.h * bp);
    const x = startX + i * (barW + gap);
    const y = baseLineY - curH;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.16)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;

    const grad = ctx.createLinearGradient(x, y, x, baseLineY);
    grad.addColorStop(0, bar.top);
    grad.addColorStop(1, bar.bottom);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, barW, curH, [10, 10, 2, 2]);
    ctx.fill();
    ctx.restore();

    tops.push({ x: x + barW / 2, y: y - 16 });
  });

  // Sharp rising trendline arrow connecting bar tops
  const lineP = easeOutCubic(clamp((progress - 0.35) / 0.5));
  if (lineP > 0.02) {
    ctx.save();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 4.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tops[0].x, tops[0].y);
    const segs = tops.length - 1;
    const totalLen = lineP * segs;
    let tipX = tops[0].x;
    let tipY = tops[0].y;
    let prevX = tops[0].x;
    let prevY = tops[0].y;

    for (let s = 0; s < segs; s++) {
      if (totalLen <= s) break;
      const frac = Math.min(1, totalLen - s);
      prevX = tops[s].x;
      prevY = tops[s].y;
      tipX = prevX + (tops[s + 1].x - prevX) * frac;
      tipY = prevY + (tops[s + 1].y - prevY) * frac;
      ctx.lineTo(tipX, tipY);
    }
    ctx.stroke();

    // Arrowhead
    const angle = Math.atan2(tipY - prevY, tipX - prevX);
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-16, -9);
    ctx.moveTo(0, 0);
    ctx.lineTo(-16, 9);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws the interlocking puzzle piece + snapping dot from the reference video.
 */
export function drawPuzzleHero(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  progress: number,
  primary: string,
  shardColor: string,
): void {
  const p = easeOutBack(clamp(progress / 0.65));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.42 + (1 - p) * 0.35);
  ctx.scale(0.8 + 0.25 * p, 0.8 + 0.25 * p);

  // Drop shadow
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 14;

  const grad = ctx.createLinearGradient(-110, -110, 110, 110);
  grad.addColorStop(0, shardColor);
  grad.addColorStop(1, primary);
  ctx.fillStyle = grad;

  // Crisp rounded puzzle silhouette
  const s = 102;
  ctx.beginPath();
  ctx.moveTo(-s, -s + 24);
  ctx.quadraticCurveTo(-s, -s, -s + 24, -s);
  ctx.lineTo(-28, -s);
  ctx.arc(0, -s - 22, 32, Math.PI * 0.82, Math.PI * 0.18, false);
  ctx.lineTo(s - 24, -s);
  ctx.quadraticCurveTo(s, -s, s, -s + 24);
  ctx.lineTo(s, -28);
  ctx.arc(s + 22, 0, 32, -Math.PI * 0.68, Math.PI * 0.68, false);
  ctx.lineTo(s, s - 24);
  ctx.quadraticCurveTo(s, s, s - 24, s);
  ctx.lineTo(28, s);
  ctx.arc(0, s - 20, 30, 0.15, Math.PI - 0.15, true);
  ctx.lineTo(-s + 24, s);
  ctx.quadraticCurveTo(-s, s, -s, s - 24);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Floating snapping dot arriving from above
  const dotP = easeOutCubic(clamp((progress - 0.18) / 0.52));
  const dotX = cx - 96 + (1 - dotP) * -40;
  const dotY = cy - 135 + (1 - dotP) * -55;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = shardColor;
  ctx.beginPath();
  ctx.arc(dotX, dotY, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws the crisp angled 3D bullseye target + flying arrow hitting center from the reference video.
 */
export function drawBullseyeTarget(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  progress: number,
  accentHex: string,
  scale = 1,
): void {
  const arrowP = easeOutCubic(clamp((progress - 0.2) / 0.45));
  const impactShake = progress > 0.65 && progress < 0.85 ? Math.sin((progress - 0.65) * 90) * 6 : 0;

  ctx.save();
  ctx.translate(cx + impactShake, cy);
  ctx.scale(scale, scale);

  // Subtle angled 3D ellipse perspective target
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetX = -8;
  ctx.shadowOffsetY = 18;

  // Rim side depth
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.ellipse(-10, 6, 152, 168, -0.06, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  const rings = [
    { rx: 150, ry: 166, color: '#FFFFFF' },
    { rx: 118, ry: 132, color: accentHex },
    { rx: 84, ry: 94, color: '#FFFFFF' },
    { rx: 50, ry: 56, color: accentHex },
    { rx: 22, ry: 25, color: '#FFFFFF' },
  ];

  rings.forEach((r) => {
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, r.rx, r.ry, -0.06, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // Animated dart arrow flying in from right into bullseye
  const startX = 430;
  const endX = 8;
  const arrowX = startX + (endX - startX) * arrowP;

  ctx.save();
  ctx.translate(arrowX, 0);
  // Shaft
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(195, -8);
  ctx.stroke();

  // Tip shadow/steel
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(16, -9);
  ctx.lineTo(16, 9);
  ctx.closePath();
  ctx.fill();

  // Fletching feathers
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(158, -6);
  ctx.lineTo(196, -28);
  ctx.lineTo(208, -22);
  ctx.lineTo(182, -7);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(158, -6);
  ctx.lineTo(196, 16);
  ctx.lineTo(208, 10);
  ctx.lineTo(182, -6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/**
 * Renders the hero visual inside Scene 2 of Grid Motion, matching the reference video aesthetic.
 */
export function drawDashedSpotlightMedallion(
  ctx: CanvasRenderingContext2D,
  theme: IconTheme,
  cx: number,
  cy: number,
  progress: number,
  primary: string,
  secondary: string,
): void {
  const pop = easeOutBack(clamp(progress / 0.55));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(0.84 + 0.16 * pop, 0.84 + 0.16 * pop);

  // Signature dashed spotlight circle from Shot 3 of the reference video
  ctx.save();
  ctx.strokeStyle = 'rgba(17, 24, 39, 0.42)';
  ctx.lineWidth = 3.2;
  ctx.setLineDash([10, 9]);
  ctx.beginPath();
  ctx.arc(0, 0, 198, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Tactile off-white elevated 3D disc
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.19)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 18;
  const discGrad = ctx.createLinearGradient(-145, -145, 145, 145);
  discGrad.addColorStop(0, '#FFFFFF');
  discGrad.addColorStop(1, '#E2E8F0');
  ctx.fillStyle = discGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 148, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawGlossySphere(ctx, 114, -110, 26, secondary);
  drawThemeIcon(ctx, theme, 0, 0, 74, primary, 6.2, easeOutCubic(clamp(progress / 0.58)));
  ctx.restore();
}

export function drawGridMotionHero(
  ctx: CanvasRenderingContext2D,
  theme: IconTheme,
  cx: number,
  cy: number,
  progress: number,
  primary: string,
  secondary: string,
  shardColor: string,
): void {
  if (
    theme === 'growth' ||
    theme === 'briefcase' ||
    theme === 'award' ||
    theme === 'globe'
  ) {
    drawAnimatedBarChart(ctx, cx, cy, progress, primary);
    return;
  }

  if (theme === 'target' || theme === 'compass' || theme === 'bolt' || theme === 'flame') {
    drawBullseyeTarget(ctx, cx, cy, progress, '#B91C1C', 1.0);
    return;
  }

  if (theme === 'layers' || theme === 'spark' || theme === 'star') {
    drawPuzzleHero(ctx, cx, cy, progress, primary, shardColor);
    return;
  }

  drawDashedSpotlightMedallion(ctx, theme, cx, cy, progress, primary, secondary);
}
