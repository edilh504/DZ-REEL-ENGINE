import { ReelItem } from '../types';

export type Visual3DKey =
  | 'camera'
  | 'wedding'
  | 'video'
  | 'growth'
  | 'social'
  | 'sports'
  | 'softbox'
  | 'cinemaCam'
  | 'umbrella'
  | 'ringLight'
  | 'mirrorless'
  | 'greenScreen'
  | 'ledPanel'
  | 'truss'
  | 'photographer'
  | 'director'
  | 'strategist'
  | 'editorWoman'
  | 'modelWoman'
  | 'videographer';

export type Character3DKey =
  | 'photographer'
  | 'director'
  | 'strategist'
  | 'editorWoman'
  | 'modelWoman'
  | 'videographer';

export type Gear3DKey =
  | 'softbox'
  | 'cinemaCam'
  | 'umbrella'
  | 'ringLight'
  | 'mirrorless'
  | 'greenScreen'
  | 'ledPanel'
  | 'truss';

export const ALL_CHARACTERS: Character3DKey[] = [
  'photographer',
  'director',
  'strategist',
  'editorWoman',
  'modelWoman',
  'videographer',
];

export const ALL_GEAR: Gear3DKey[] = [
  'softbox',
  'cinemaCam',
  'umbrella',
  'ringLight',
  'mirrorless',
  'greenScreen',
  'ledPanel',
  'truss',
];

const VISUAL_3D_PATHS: Record<Visual3DKey, string> = {
  // 6 Service 3D Objects
  camera: '/src/assets/images/obj_3d_camera_1798415793394.jpg',
  wedding: '/src/assets/images/obj_3d_wedding_1798415793539.jpg',
  video: '/src/assets/images/obj_3d_video_1798415793997.jpg',
  growth: '/src/assets/images/obj_3d_growth_1798415793923.jpg',
  social: '/src/assets/images/obj_3d_social_1798415795018.jpg',
  sports: '/src/assets/images/obj_3d_sports_1798415795228.jpg',
  // 8 Individual Studio Equipment 3D Objects
  softbox: '/src/assets/images/gear_3d_softbox_1798416256606.jpg',
  cinemaCam: '/src/assets/images/gear_3d_cinema_cam_1798416257526.jpg',
  umbrella: '/src/assets/images/gear_3d_ring_umbrella_1798416257344.jpg',
  ringLight: '/src/assets/images/gear_3d_ring_light_1798416804968.jpg',
  mirrorless: '/src/assets/images/gear_3d_mirrorless_1798416805606.jpg',
  greenScreen: '/src/assets/images/gear_3d_green_screen_1798416805628.jpg',
  ledPanel: '/src/assets/images/gear_3d_led_panel_1798416806142.jpg',
  truss: '/src/assets/images/gear_3d_truss_1798416827483.jpg',
  // 6 Individual Pixar-style 3D Presenter Characters
  photographer: '/src/assets/images/char_3d_photographer_1798416255234.jpg',
  director: '/src/assets/images/char_3d_director_1798416255699.jpg',
  strategist: '/src/assets/images/char_3d_strategist_1798416256829.jpg',
  editorWoman: '/src/assets/images/char_3d_editor_woman_1798416828244.jpg',
  modelWoman: '/src/assets/images/char_3d_model_woman_1798416828219.jpg',
  videographer: '/src/assets/images/char_3d_videographer_1798416829173.jpg',
};

const cache: Partial<Record<Visual3DKey, HTMLImageElement>> = {};
let started = false;
let loadPromise: Promise<void> | null = null;

export function preloadVisualAssets3D(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (loadPromise) return loadPromise;
  started = true;
  const entries = Object.entries(VISUAL_3D_PATHS) as Array<[Visual3DKey, string]>;
  loadPromise = Promise.all(
    entries.map(
      ([key, src]) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            cache[key] = img;
            resolve();
          };
          img.onerror = () => resolve();
          img.src = src;
        }),
    ),
  ).then(() => undefined);
  return loadPromise;
}

export function getVisual3DImage(key: Visual3DKey): HTMLImageElement | null {
  if (!started) {
    void preloadVisualAssets3D();
  }
  const img = cache[key];
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

function reelSeedOffset(reel: ReelItem): number {
  return Math.abs((reel.seed || 0) + (reel.index || 0) * 3);
}

/**
 * Picks the most relevant 3D service illustration matching what the reel is explaining.
 */
export function pick3DAssetForReel(reel: ReelItem): Visual3DKey {
  const hay = `${reel.title} ${reel.hook} ${reel.idea} ${reel.detail ?? ''} ${(reel.keywords ?? []).join(' ')}`.toLowerCase();

  if (/boda|voda|novi|matrimoni|anillo|ceremoni|15\s*a[nñ]os|quincea[nñ]|quince/.test(hay)) {
    return 'wedding';
  }
  if (/deport|acci[oó]n|partido|torneo|velocidad|obtur|r[aá]faga|cron[oó]m|tiempo|minuto/.test(hay)) {
    return 'sports';
  }
  if (/video|v[ií]deo|edici[oó]n|reel|corte|grab|subt[ií]tulo|audio|gui[oó]n/.test(hay)) {
    return 'video';
  }
  if (/marketing|venta|cliente|crec|estrat|campa[nñ]|anunci|resultado|conversion|conversi[oó]n/.test(hay)) {
    return 'growth';
  }
  if (/redes|instagram|tiktok|perfil|seguidor|contenido|publica|dm|mensaje|algoritmo/.test(hay)) {
    return 'social';
  }
  if (/foto|retrato|lente|ilumina|estudio|sesi[oó]n|encuadre|pose/.test(hay)) {
    return 'camera';
  }

  switch (reel.iconTheme) {
    case 'heart':
    case 'star':
      return 'wedding';
    case 'clock':
    case 'bolt':
    case 'flame':
      return 'sports';
    case 'music':
    case 'layers':
      return 'video';
    case 'growth':
    case 'target':
    case 'award':
    case 'briefcase':
      return 'growth';
    case 'message':
    case 'globe':
      return 'social';
    default:
      return 'camera';
  }
}

/**
 * Picks distinct individual 3D presenter characters from our 6-person cast,
 * rotated by topic & reel seed so every reel and scene feels fresh.
 */
export function pickCharacterForReel(reel: ReelItem, slot = 0): Character3DKey {
  const hay = `${reel.title} ${reel.hook} ${reel.idea} ${reel.detail ?? ''}`.toLowerCase();
  let preferredOrder: Character3DKey[];

  if (/boda|voda|15\s*a[nñ]os|quince|retrato|pose|belleza/.test(hay)) {
    preferredOrder = ['modelWoman', 'photographer', 'editorWoman', 'director', 'videographer', 'strategist'];
  } else if (/video|v[ií]deo|edici|reel|corte|grab|cine|deport/.test(hay)) {
    preferredOrder = ['videographer', 'editorWoman', 'photographer', 'director', 'strategist', 'modelWoman'];
  } else if (/marketing|redes|venta|cliente|anunci|perfil|instagram|tiktok|estrat/.test(hay)) {
    preferredOrder = ['strategist', 'editorWoman', 'director', 'modelWoman', 'videographer', 'photographer'];
  } else {
    preferredOrder = ['photographer', 'director', 'modelWoman', 'videographer', 'editorWoman', 'strategist'];
  }

  const startOffset = slot === 0 ? reelSeedOffset(reel) % 2 : reelSeedOffset(reel) % preferredOrder.length;
  return preferredOrder[(startOffset + slot) % preferredOrder.length];
}

/**
 * Picks a distinct individual 3D studio equipment piece from our full 8-item kit.
 */
export function pickGearForReel(reel: ReelItem, slot = 0): Gear3DKey {
  const hay = `${reel.title} ${reel.hook} ${reel.idea} ${reel.detail ?? ''}`.toLowerCase();
  let order: Gear3DKey[];

  if (/video|v[ií]deo|edici|reel|grab|cine/.test(hay)) {
    order = ['cinemaCam', 'ledPanel', 'greenScreen', 'truss', 'mirrorless', 'ringLight', 'softbox', 'umbrella'];
  } else if (/retrato|boda|voda|15|quince|belleza|pose/.test(hay)) {
    order = ['ringLight', 'umbrella', 'mirrorless', 'softbox', 'truss', 'ledPanel', 'greenScreen', 'cinemaCam'];
  } else if (/deport|acci[oó]n|partido|torneo|velocidad/.test(hay)) {
    order = ['mirrorless', 'ledPanel', 'truss', 'cinemaCam', 'softbox', 'umbrella', 'ringLight', 'greenScreen'];
  } else {
    order = ['softbox', 'ringLight', 'cinemaCam', 'truss', 'mirrorless', 'greenScreen', 'ledPanel', 'umbrella'];
  }

  const shift = reelSeedOffset(reel) % 3;
  return order[(slot + shift) % order.length];
}

/**
 * Picks 3 distinct individual 3D objects to illustrate a 3-point breakdown cleanly without repeating.
 */
export function pickThreeObjectsForReel(reel: ReelItem): [Visual3DKey, Visual3DKey, Visual3DKey] {
  const primary = pick3DAssetForReel(reel);
  const gearA = pickGearForReel(reel, 1);
  const gearB = pickGearForReel(reel, 3);
  return [primary, gearA, gearB];
}

/**
 * Returns 4 unique gear pieces for a rapid studio gear showcase.
 */
export function pickFourGearForReel(reel: ReelItem): [Gear3DKey, Gear3DKey, Gear3DKey, Gear3DKey] {
  return [
    pickGearForReel(reel, 0),
    pickGearForReel(reel, 2),
    pickGearForReel(reel, 4),
    pickGearForReel(reel, 6),
  ];
}

/**
 * STRICT contextual matcher: returns ONLY studio gear explicitly mentioned in the given text.
 * Never returns random unrelated equipment.
 */
export function matchGearForText(text: string): Gear3DKey[] {
  const hay = text.toLowerCase();
  const hits: Gear3DKey[] = [];
  if (/pantalla\s*verde|croma|chroma|fondo\s*verde|set\s*virtual/.test(hay)) hits.push('greenScreen');
  if (/truss|estructura\s+a[eé]rea|puente\s+de\s+luces|escenario|iluminaci[oó]n\s+a[eé]rea/.test(hay)) hits.push('truss');
  if (/aro\s+de\s+luz|ring\s*light|aro\s+led|\baro\b/.test(hay)) hits.push('ringLight');
  if (/softbox|caja\s+de\s+luz|difusor|luz\s+suave|luz\s+difusa/.test(hay)) hits.push('softbox');
  if (/paraguas|sombrilla|rebote|flash\b|estrob/.test(hay)) hits.push('umbrella');
  if (/panel\s*led|\bled\b|foco|reflector|visera|luz\s+continua|luz\s+c[aá]lida/.test(hay)) hits.push('ledPanel');
  if (/c[aá]mara\s+de\s+cine|\bcine\b|rodaje|grabaci[oó]n\s+comercial/.test(hay)) hits.push('cinemaCam');
  if (/mirrorless|telefoto|lente|obturaci[oó]n|r[aá]faga|enfoque|\bc[aá]mara\b/.test(hay)) hits.push('mirrorless');
  // Broad lighting mention -> clean softbox only (not random green screen or truss!)
  if (hits.length === 0 && /ilumina|iluminaci[oó]n|\bluz\b|luces/.test(hay)) {
    hits.push('softbox');
  }
  return hits;
}

/**
 * STRICT service object matcher for a specific scene's text.
 * Returns null if the text does not clearly refer to a service object.
 */
export function matchServiceObjectForText(text: string): Visual3DKey | null {
  const hay = text.toLowerCase();
  if (/boda|voda|novi|matrimoni|anillo|ceremoni|15\s*a[nñ]os|quince/.test(hay)) return 'wedding';
  if (/deport|partido|torneo|acci[oó]n|velocidad|jugada|atleta|estadio/.test(hay)) return 'sports';
  if (/video|v[ií]deo|edici[oó]n|reel|corte|subt[ií]tulo|clip|audio|transici/.test(hay)) return 'video';
  if (/marketing|venta|cliente|crec|estrat|campa[nñ]|anunci|negocio|conversi|embudo/.test(hay)) return 'growth';
  if (/redes|instagram|tiktok|perfil|seguidor|publica|dm|contenido|algoritmo|mensaje/.test(hay)) return 'social';
  if (/foto|retrato|sesi[oó]n|encuadre|pose/.test(hay)) return 'camera';
  return null;
}

/**
 * Draws any 3D asset cleanly preserving natural aspect ratio.
 * On light paper backgrounds, `multiply: true` makes pure white disappear seamlessly.
 */
export function draw3DAsset(
  ctx: CanvasRenderingContext2D,
  key: Visual3DKey,
  cx: number,
  cy: number,
  size: number,
  opts?: {
    multiply?: boolean;
    circularPlate?: boolean;
    plateColor?: string;
    shadow?: boolean;
    alpha?: number;
    anchorBottom?: boolean;
    flipX?: boolean;
    rotateRad?: number;
  },
): boolean {
  const img = getVisual3DImage(key);
  if (!img) return false;

  const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const drawW = aspect >= 1 ? size : size * aspect;
  const drawH = aspect >= 1 ? size / aspect : size;
  const topY = opts?.anchorBottom ? -drawH : -drawH / 2;

  const alpha = opts?.alpha ?? 1;
  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
  ctx.translate(cx, cy);
  if (opts?.rotateRad) ctx.rotate(opts.rotateRad);
  if (opts?.flipX) ctx.scale(-1, 1);

  if (opts?.circularPlate) {
    const r = size / 2;
    ctx.save();
    if (opts.shadow !== false) {
      ctx.shadowColor = 'rgba(0,0,0,0.24)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 14;
    }
    ctx.fillStyle = opts.plateColor ?? '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
    ctx.clip();
    const fit = (size * 0.86) / Math.max(drawW, drawH);
    const iw = drawW * fit;
    const ih = drawH * fit;
    ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  } else {
    if (opts?.multiply) {
      ctx.globalCompositeOperation = 'multiply';
    } else if (opts?.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.22)';
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 14;
    }
    ctx.drawImage(img, -drawW / 2, topY, drawW, drawH);
  }

  ctx.restore();
  return true;
}
