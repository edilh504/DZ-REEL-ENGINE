import { IconTheme } from '../types';

/**
 * Draws crisp minimalist geometric vector icons centered at (0, 0) within a [-1, 1] normalized space,
 * scaled by `radius`. Guaranteed no external assets and clean rendering at 1080x1920.
 */
export function drawThemeIcon(
  ctx: CanvasRenderingContext2D,
  theme: IconTheme,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  lineWidth = 4.5,
  drawProgress = 1,
): void {
  const p = Math.max(0, Math.min(1, drawProgress));
  if (p <= 0.01) return;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(radius, radius);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth / radius;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha *= p;

  const s = 0.72 + 0.28 * p;
  ctx.scale(s, s);

  switch (theme) {
    case 'spark': {
      // Clean four-point star
      ctx.beginPath();
      ctx.moveTo(0, -0.82);
      ctx.quadraticCurveTo(0.08, -0.08, 0.82, 0);
      ctx.quadraticCurveTo(0.08, 0.08, 0, 0.82);
      ctx.quadraticCurveTo(-0.08, 0.08, -0.82, 0);
      ctx.quadraticCurveTo(-0.08, -0.08, 0, -0.82);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.56, -0.56, 0.07, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'growth': {
      // Ascending bar + trend arrow
      ctx.beginPath();
      ctx.moveTo(-0.72, 0.62);
      ctx.lineTo(0.74, 0.62);
      ctx.moveTo(-0.56, 0.28);
      ctx.lineTo(-0.18, -0.06);
      ctx.lineTo(0.12, 0.14);
      ctx.lineTo(0.62, -0.48);
      ctx.moveTo(0.32, -0.48);
      ctx.lineTo(0.62, -0.48);
      ctx.lineTo(0.62, -0.18);
      ctx.stroke();
      break;
    }

    case 'clock': {
      ctx.beginPath();
      ctx.arc(0, 0, 0.74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -0.44);
      ctx.lineTo(0, 0.02);
      ctx.lineTo(0.34, 0.22);
      ctx.stroke();
      break;
    }

    case 'target': {
      ctx.beginPath();
      ctx.arc(0, 0, 0.76, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 0.44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 0.14, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'heart': {
      ctx.beginPath();
      ctx.moveTo(0, 0.68);
      ctx.bezierCurveTo(-0.92, 0.14, -0.88, -0.68, -0.34, -0.68);
      ctx.bezierCurveTo(-0.12, -0.68, 0, -0.46, 0, -0.42);
      ctx.bezierCurveTo(0, -0.46, 0.12, -0.68, 0.34, -0.68);
      ctx.bezierCurveTo(0.88, -0.68, 0.92, 0.14, 0, 0.68);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'shield': {
      ctx.beginPath();
      ctx.moveTo(0, -0.78);
      ctx.lineTo(0.66, -0.48);
      ctx.lineTo(0.66, 0.08);
      ctx.quadraticCurveTo(0.66, 0.56, 0, 0.8);
      ctx.quadraticCurveTo(-0.66, 0.56, -0.66, 0.08);
      ctx.lineTo(-0.66, -0.48);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.26, 0.02);
      ctx.lineTo(-0.04, 0.24);
      ctx.lineTo(0.32, -0.18);
      ctx.stroke();
      break;
    }

    case 'bolt': {
      ctx.beginPath();
      ctx.moveTo(0.14, -0.8);
      ctx.lineTo(-0.48, 0.12);
      ctx.lineTo(0.06, 0.12);
      ctx.lineTo(-0.14, 0.8);
      ctx.lineTo(0.5, -0.12);
      ctx.lineTo(-0.04, -0.12);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'compass': {
      ctx.beginPath();
      ctx.arc(0, 0, 0.74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.14, -0.14);
      ctx.lineTo(0.42, -0.42);
      ctx.lineTo(0.14, 0.14);
      ctx.lineTo(-0.42, 0.42);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'layers': {
      const drawDiamond = (dy: number) => {
        ctx.beginPath();
        ctx.moveTo(0, dy - 0.28);
        ctx.lineTo(0.72, dy);
        ctx.lineTo(0, dy + 0.28);
        ctx.lineTo(-0.72, dy);
        ctx.closePath();
        ctx.stroke();
      };
      drawDiamond(-0.32);
      ctx.beginPath();
      ctx.moveTo(-0.72, 0.04);
      ctx.lineTo(0, 0.32);
      ctx.lineTo(0.72, 0.04);
      ctx.moveTo(-0.72, 0.36);
      ctx.lineTo(0, 0.64);
      ctx.lineTo(0.72, 0.36);
      ctx.stroke();
      break;
    }

    case 'award': {
      ctx.beginPath();
      ctx.arc(0, -0.18, 0.48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.28, 0.24);
      ctx.lineTo(-0.42, 0.78);
      ctx.lineTo(0, 0.56);
      ctx.lineTo(0.42, 0.78);
      ctx.lineTo(0.28, 0.24);
      ctx.stroke();
      break;
    }

    case 'message': {
      ctx.beginPath();
      ctx.roundRect(-0.74, -0.58, 1.48, 1.0, 0.24);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.34, 0.42);
      ctx.lineTo(-0.56, 0.74);
      ctx.lineTo(0.02, 0.42);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.34, -0.12);
      ctx.lineTo(0.34, -0.12);
      ctx.moveTo(-0.34, 0.14);
      ctx.lineTo(0.14, 0.14);
      ctx.stroke();
      break;
    }

    case 'leaf': {
      ctx.beginPath();
      ctx.moveTo(-0.58, 0.64);
      ctx.quadraticCurveTo(-0.68, -0.58, 0.64, -0.68);
      ctx.quadraticCurveTo(0.56, 0.64, -0.58, 0.64);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.58, 0.64);
      ctx.lineTo(0.28, -0.26);
      ctx.stroke();
      break;
    }

    case 'flame': {
      ctx.beginPath();
      ctx.moveTo(0, -0.78);
      ctx.bezierCurveTo(0.56, -0.28, 0.7, 0.18, 0.52, 0.52);
      ctx.bezierCurveTo(0.34, 0.84, -0.34, 0.84, -0.52, 0.52);
      ctx.bezierCurveTo(-0.7, 0.18, -0.5, -0.2, -0.16, -0.42);
      ctx.bezierCurveTo(-0.22, -0.18, -0.08, -0.12, 0, -0.78);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? 0.78 : 0.34;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'briefcase': {
      ctx.beginPath();
      ctx.roundRect(-0.76, -0.36, 1.52, 1.0, 0.16);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-0.3, -0.66, 0.6, 0.3, 0.08);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.76, 0.1);
      ctx.lineTo(0.76, 0.1);
      ctx.stroke();
      break;
    }

    case 'camera': {
      ctx.beginPath();
      ctx.roundRect(-0.76, -0.42, 1.52, 1.02, 0.16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.34, -0.42);
      ctx.lineTo(-0.18, -0.66);
      ctx.lineTo(0.18, -0.66);
      ctx.lineTo(0.34, -0.42);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0.1, 0.32, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'music': {
      ctx.beginPath();
      ctx.arc(-0.36, 0.44, 0.22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.42, 0.32, 0.22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.14, 0.44);
      ctx.lineTo(-0.14, -0.54);
      ctx.lineTo(0.64, -0.68);
      ctx.lineTo(0.64, 0.32);
      ctx.stroke();
      break;
    }

    case 'coffee': {
      ctx.beginPath();
      ctx.moveTo(-0.56, -0.18);
      ctx.lineTo(0.42, -0.18);
      ctx.lineTo(0.32, 0.48);
      ctx.quadraticCurveTo(0.28, 0.66, -0.07, 0.66);
      ctx.quadraticCurveTo(-0.42, 0.66, -0.46, 0.48);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.46, 0.12, 0.2, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.24, -0.42);
      ctx.lineTo(-0.16, -0.66);
      ctx.moveTo(0.12, -0.42);
      ctx.lineTo(0.2, -0.66);
      ctx.stroke();
      break;
    }

    case 'home': {
      ctx.beginPath();
      ctx.moveTo(-0.74, -0.04);
      ctx.lineTo(0, -0.72);
      ctx.lineTo(0.74, -0.04);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.54, -0.16);
      ctx.lineTo(-0.54, 0.68);
      ctx.lineTo(0.54, 0.68);
      ctx.lineTo(0.54, -0.16);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-0.18, 0.2, 0.36, 0.48, 0.06);
      ctx.stroke();
      break;
    }

    case 'globe': {
      ctx.beginPath();
      ctx.arc(0, 0, 0.74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.34, 0.74, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.72, 0);
      ctx.lineTo(0.72, 0);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}
