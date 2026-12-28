import {
  CustomReferenceStyle,
  ReelColors,
  ReelItem,
  SceneTimings,
  resolveReelTimings,
} from '../types';
import { renderGridMotionFrame } from './gridMotionRenderer';
import { renderEditorialMonoFrame } from './editorialMonoRenderer';
import { renderSocialRedFrame } from './socialRedRenderer';
import { renderStudioStageFrame } from './studioStageRenderer';
import {
  renderCustomRefFrame,
  renderKineticZoomFrame,
  renderNeonWaveFrame,
} from './kineticStylesRenderer';

export interface RenderReelOptions {
  businessName: string;
  topic: string;
  colors: ReelColors;
  logoImage: HTMLImageElement | null;
  durationSec?: number;
  sceneTimings?: SceneTimings;
  beatEnergy?: number; // 0..1 optional real audio reactivity
  showSafeGuides?: boolean;
  customRefStyle?: CustomReferenceStyle | null;
}

export function renderReelFrame(
  ctx: CanvasRenderingContext2D,
  reel: ReelItem,
  timeSec: number,
  opts: RenderReelOptions,
): void {
  const timings = opts.sceneTimings ?? resolveReelTimings(reel, opts.durationSec);
  const resolvedOpts = { ...opts, sceneTimings: timings };

  // Reset core 2D state every frame so nothing leaks or turns the canvas black
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;

  try {
    if (reel.styleId === 'editorial_mono') {
      renderEditorialMonoFrame(ctx, reel, timeSec, resolvedOpts);
      return;
    }

    if (reel.styleId === 'social_red') {
      renderSocialRedFrame(ctx, reel, timeSec, resolvedOpts);
      return;
    }

    if (reel.styleId === 'studio_stage') {
      renderStudioStageFrame(ctx, reel, timeSec, resolvedOpts);
      return;
    }

    if (reel.styleId === 'kinetic_zoom') {
      renderKineticZoomFrame(ctx, reel, timeSec, resolvedOpts);
      return;
    }

    if (reel.styleId === 'neon_wave') {
      renderNeonWaveFrame(ctx, reel, timeSec, resolvedOpts);
      return;
    }

    if (reel.styleId === 'custom_ref') {
      renderCustomRefFrame(ctx, reel, timeSec, resolvedOpts);
      return;
    }

    renderGridMotionFrame(ctx, reel, timeSec, resolvedOpts);
  } catch (err) {
    console.warn('Error dibujando frame del reel:', err);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = opts.colors?.background || '#F2F2EF';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
}
