import type {
  CraftBadgeEvaluation,
  CuratedShareSummary,
  FeedCardStyleId,
  PhotoOverlayStyleId,
  RouteWebStyleId,
  RouteWebTransformConfig,
  ShoeIntelligenceRow,
  StoryDeckCardId,
  WorkoutRecipePreset,
} from '../types';
import { generateQrMatrix } from './qrCodeSvg';
import {
  VELOCITY_CHEVRON_M_LEFT_PATH,
  VELOCITY_CHEVRON_M_RIGHT_PATH,
} from './brandVectors';
import { MEETREADY_INSTAGRAM_HANDLE } from './shareStudioCurator';
import { drawRouteWebToCanvas } from './shareStudioRouteWeb';

const SHARE_BADGE_CATEGORY_LABELS: Record<string, string> = {
  BREAKTHROUGHS_PRS: 'Breakthroughs & PRs',
  FIRST_STEPS: 'First Steps',
  CONSISTENCY: 'Consistency',
  TIME_OF_DAY: 'Time & Lifestyle',
  PACING_CRAFT: 'Pacing Craft',
  WEATHER_SEASONS: 'Weather & Seasons',
  EXPLORATION: 'Exploration',
  TRACK_FIELD: 'Track & Field',
  VERTICAL_TRAIL: 'Vertical & Trail',
  CROSS_TRAINING: 'Cross-Train & Care',
  MILESTONES_COMMUNITY: 'Milestones & Crew',
};

const SHARE_BADGE_TIER_LABELS: Record<number, string> = {
  1: 'Base',
  2: 'Silver',
  3: 'Gold',
  4: 'Platinum',
  5: 'Obsidian',
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  const used = lines.join(' ').split(/\s+/).filter(Boolean).length;
  const leftover = words.slice(used).join(' ');
  if (leftover && lines.length < maxLines) {
    let tail = leftover;
    while (tail.length > 3 && ctx.measureText(tail).width > maxWidth) {
      tail = `${tail.slice(0, -4).trimEnd()}…`;
    }
    lines.push(tail);
  }
  return lines.slice(0, maxLines);
}

function drawAtelierBadgeEmblemToCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  badge: CraftBadgeEvaluation
): void {
  const effTier = badge.tier && badge.tier >= 1 ? Math.min(5, badge.tier) : 1;
  const accent = badge.def.accentHex || '#B83A24';
  const s = radius / 30;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.translate(-42, -42);

  const makeGrad = (stops: Array<[number, string]>, x0 = 14, y0 = 10, x1 = 70, y1 = 74) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    return g;
  };
  const steelGrad = makeGrad([
    [0, '#DDE1E5'],
    [0.32, '#A9B0B7'],
    [0.68, '#7A828A'],
    [1, '#565D64'],
  ]);
  const rhodiumGrad = makeGrad([
    [0, '#F4F6F8'],
    [0.3, '#C8CFD6'],
    [0.72, '#8F98A2'],
    [1, '#636C75'],
  ]);
  const goldGrad = makeGrad([
    [0, '#F8EBC2'],
    [0.34, '#D7B15D'],
    [0.7, '#AC8230'],
    [1, '#6E5116'],
  ]);
  const goldDarkGrad = makeGrad(
    [
      [0, '#6B4E14'],
      [0.52, '#C49A42'],
      [1, '#F2DFAA'],
    ],
    14,
    70,
    70,
    14
  );
  const platGrad = makeGrad([
    [0, '#FAFBFD'],
    [0.38, '#D0D7DF'],
    [0.72, '#8D97A2'],
    [1, '#5A636D'],
  ]);
  const obsGrad = makeGrad([
    [0, '#323734'],
    [0.48, '#121413'],
    [1, '#070808'],
  ]);
  const drawPath = (pathStr: string, fill?: string | CanvasGradient, stroke?: string | CanvasGradient, lineW = 1) => {
    const p = new Path2D(pathStr);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(p);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineW;
      ctx.stroke(p);
    }
  };

  const shieldOuter = 'M42 13 L63 19.5 L61.8 43.5 C60.8 56.2 51.8 65.2 42 71 C32.2 65.2 23.2 56.2 22.2 43.5 L21 19.5 Z';
  const shieldFilet = 'M42 16.2 L60.2 21.8 L59.1 43 C58.3 54 50.4 62 42 67.2 C33.6 62 25.7 54 24.9 43 L23.8 21.8 Z';
  const shieldDial = 'M42 18.4 L58.4 23.4 L57.4 42.6 C56.7 52.6 49.6 59.8 42 64.6 C34.4 59.8 27.3 52.6 26.6 42.6 L25.6 23.4 Z';

  ctx.shadowColor = 'rgba(18,20,19,0.24)';
  ctx.shadowBlur = 1.6 * s;
  ctx.shadowOffsetY = 0.8 * s;

  if (effTier >= 3) {
    const fillOuter = effTier === 3 ? goldGrad : effTier === 4 ? platGrad : obsGrad;
    const fillInner = effTier === 3 ? goldDarkGrad : goldGrad;
    const edge = effTier === 3 ? '#7D5E1E' : effTier === 4 ? '#5E6872' : '#C89B3C';
    const drawSide = (flip: boolean) => {
      ctx.save();
      if (flip) {
        ctx.translate(84, 0);
        ctx.scale(-1, 1);
      }
      ctx.lineWidth = 0.65;
      ctx.lineJoin = 'miter';
      drawPath('M22.5 22 L4 15 L8.5 21.5 L22.8 27.5 Z', fillOuter, edge, 0.65);
      drawPath('M23.2 29 L8 25.5 L11.5 31 L23.4 34 Z', fillInner, edge, 0.65);
      drawPath('M23.6 36 L12 35 L15 39.5 L23.7 40.5 Z', fillOuter, edge, 0.65);
      if (effTier >= 4) {
        drawPath('M24 42 L15.8 43 L18.2 46.8 L24.4 45.8 Z', fillInner, edge, 0.65);
      }
      if (effTier === 5) {
        ctx.strokeStyle = '#D8FF2A';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(5.2, 15.8);
        ctx.lineTo(22.4, 22.5);
        ctx.stroke();
      }
      ctx.restore();
    };
    drawSide(false);
    drawSide(true);
  }

  if (effTier === 1) {
    ctx.beginPath();
    ctx.arc(42, 42, 30.5, 0, Math.PI * 2);
    ctx.fillStyle = steelGrad;
    ctx.fill();
    ctx.strokeStyle = '#3C4248';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.arc(42, 42, 26.4, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.strokeStyle = 'rgba(242,245,247,0.6)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  } else if (effTier === 2) {
    drawPath(shieldOuter, rhodiumGrad, '#4C545C', 0.85);
    ctx.shadowColor = 'transparent';
    drawPath(shieldFilet, undefined, 'rgba(255,255,255,0.55)', 0.6);
    drawPath(shieldDial, accent, '#58616A', 0.7);
  } else if (effTier === 3) {
    drawPath(shieldOuter, goldGrad, '#6B4E14', 0.85);
    ctx.shadowColor = 'transparent';
    drawPath(shieldFilet, undefined, 'rgba(255,244,209,0.65)', 0.65);
    drawPath(shieldDial, accent, '#6E5116', 0.7);
  } else if (effTier === 4) {
    drawPath(shieldOuter, platGrad, '#4F5862', 0.85);
    ctx.shadowColor = 'transparent';
    drawPath(shieldFilet, undefined, goldGrad, 1.45);
    drawPath(shieldDial, accent, '#6E5116', 0.55);
  } else {
    drawPath(shieldOuter, goldGrad, '#121413', 0.9);
    ctx.shadowColor = 'transparent';
    drawPath(shieldFilet, obsGrad, '#D8FF2A', 0.95);
    drawPath(shieldDial, obsGrad);
  }

  if (effTier >= 3) {
    ctx.strokeStyle =
      effTier === 5 ? 'rgba(216,255,42,0.16)' : effTier === 4 ? 'rgba(255,255,255,0.16)' : 'rgba(255,243,204,0.18)';
    ctx.lineWidth = 0.45;
    for (let i = 0; i < 12; i++) {
      const ang = (i * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(42 + Math.cos(ang) * 7, 40 + Math.sin(ang) * 7);
      ctx.lineTo(42 + Math.cos(ang) * 19.5, 40 + Math.sin(ang) * 19.5);
      ctx.stroke();
    }
  }

  if (effTier >= 4) {
    const isVolt = effTier === 5;
    ctx.save();
    ctx.translate(42, 8.5);
    drawPath(
      'M0 -6.5 L1.8 -1.8 L6.5 0 L1.8 1.8 L0 6.5 L-1.8 1.8 L-6.5 0 L-1.8 -1.8 Z',
      isVolt ? '#D8FF2A' : '#F6F8FA',
      isVolt ? '#121413' : '#6B747E',
      0.7
    );
    ctx.restore();
  }

  const ink = effTier === 5 ? '#D8FF2A' : effTier === 3 ? '#FFF9E8' : '#F6F3EC';
  const subInk =
    effTier === 5 ? '#E5C675' : effTier === 3 ? '#F2D896' : effTier === 4 ? '#E6ECF2' : 'rgba(246,243,236,0.78)';
  const mScale = effTier >= 2 ? 0.78 : 0.84;
  ctx.save();
  ctx.translate(42, effTier >= 2 ? 40 : 42);
  ctx.scale(mScale, mScale);
  ctx.translate(-32, -32);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const k = badge.def.emblemKind;
  if (k === 'TROPHY_PR') {
    const cup = new Path2D('M21 17 H43 V27.5 C43 34 38 38.5 32 38.5 C26 38.5 21 34 21 27.5 Z');
    if (effTier >= 3) {
      ctx.globalAlpha = effTier === 5 ? 0.92 : 0.24;
      ctx.fill(cup);
      ctx.globalAlpha = 1;
    }
    ctx.stroke(cup);
    ctx.strokeStyle = subInk;
    ctx.lineWidth = 1.9;
    ctx.stroke(new Path2D('M21 21 H15.5 C15.5 27.5 17.5 30.8 21 30.8'));
    ctx.stroke(new Path2D('M43 21 H48.5 C48.5 27.5 46.5 30.8 43 30.8'));
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(32, 38.5);
    ctx.lineTo(32, 46.5);
    ctx.stroke();
    ctx.fillRect(22, 46.5, 20, 4);
  } else if (k === 'BOLT_PEAK') {
    const bolt = new Path2D('M35.5 11 L18 34.5 L31.2 34.5 L28.2 53 L46 28.5 L32.8 28.5 Z');
    if (effTier >= 3) {
      ctx.globalAlpha = effTier === 5 ? 0.95 : 0.24;
      ctx.fill(bolt);
      ctx.globalAlpha = 1;
    }
    ctx.stroke(bolt);
  } else if (k === 'BARS_ASCEND') {
    ctx.fillStyle = subInk;
    ctx.fillRect(16, 34, 6.5, 14);
    ctx.fillStyle = ink;
    ctx.fillRect(28.75, 25, 6.5, 23);
    ctx.fillRect(41.5, 16, 6.5, 32);
  } else if (k === 'OVAL_RING') {
    ctx.beginPath();
    ctx.ellipse(32, 32, 19, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = subInk;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(32, 32, 13, 7.4, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (k === 'CHEVRON_DOWN') {
    ctx.stroke(new Path2D('M17 22 L32 33 L47 22'));
    ctx.strokeStyle = subInk;
    ctx.stroke(new Path2D('M17 33 L32 44 L47 33'));
  } else if (k === 'MOUNTAIN_PEAK') {
    ctx.stroke(new Path2D('M13 44 L25 22 L34 36 L42 26 L51 44'));
  } else if (k === 'CLOCK_DIAL') {
    ctx.strokeStyle = subInk;
    ctx.beginPath();
    ctx.arc(32, 32, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.stroke(new Path2D('M32 19 L32 32 L42 36'));
  } else {
    const star = new Path2D('M32 13 L37 25.8 L50.5 27 L40.3 35.8 L43.2 49 L32 42 L20.8 49 L23.7 35.8 L13.5 27 L27 25.8 Z');
    if (effTier >= 3) {
      ctx.globalAlpha = effTier === 5 ? 0.92 : 0.25;
      ctx.fill(star);
      ctx.globalAlpha = 1;
    }
    ctx.stroke(star);
  }
  ctx.restore();
  ctx.restore();
}

const DISPLAY_FONT = '"Barlow Condensed", "Archivo", system-ui, sans-serif';
const SANS_FONT = '"Archivo", system-ui, sans-serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, monospace';

const MOSAIC_COLORS_LIGHT = ['#E5E0D4', '#A7DFC5', '#49B98A', '#1E7E57', '#1E4D36'];

let grainPatternCanvas: HTMLCanvasElement | null = null;

/**
 * Waits briefly for web fonts (`Barlow Condensed`, `Archivo`, `JetBrains Mono`) so exported
 * Canvas 2D PNGs never silently fall back to system Arial/Courier like SVG-in-<img> did.
 */
export async function ensureShareStudioFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    const loaders = Promise.allSettled([
      document.fonts.load('800 96px "Barlow Condensed"'),
      document.fonts.load('800 40px "Archivo"'),
      document.fonts.load('600 28px "JetBrains Mono"'),
      document.fonts.ready,
    ]);
    await Promise.race([
      loaders,
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, 1200);
      }),
    ]);
  } catch {
    // Non-fatal fallback
  }
}

function drawRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, rad);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawVelocityChevronMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sizePx: number,
  leftHex: string,
  rightHex: string
): void {
  if (typeof Path2D === 'undefined') return;
  const scale = sizePx / 128;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = leftHex;
  ctx.fill(new Path2D(VELOCITY_CHEVRON_M_LEFT_PATH));
  ctx.fillStyle = rightHex;
  ctx.fill(new Path2D(VELOCITY_CHEVRON_M_RIGHT_PATH));
  ctx.restore();
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  opts: {
    weight: number;
    sizePx: number;
    minSizePx?: number;
    family: string;
    color: string;
    align?: CanvasTextAlign;
  }
): number {
  const minSize = opts.minSizePx ?? Math.max(12, Math.round(opts.sizePx * 0.42));
  let size = opts.sizePx;
  ctx.save();
  ctx.fillStyle = opts.color;
  ctx.textAlign = opts.align ?? 'left';
  while (size > minSize) {
    ctx.font = `${opts.weight} ${size}px ${opts.family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  ctx.font = `${opts.weight} ${size}px ${opts.family}`;
  ctx.fillText(text, x, y, maxWidth);
  const measured = ctx.measureText(text).width;
  ctx.restore();
  return measured;
}

function drawMicroGrain(ctx: CanvasRenderingContext2D, w: number, h: number, alpha = 0.035): void {
  if (typeof document === 'undefined') return;
  if (!grainPatternCanvas) {
    grainPatternCanvas = document.createElement('canvas');
    grainPatternCanvas.width = 96;
    grainPatternCanvas.height = 96;
    const gCtx = grainPatternCanvas.getContext('2d');
    if (gCtx) {
      const img = gCtx.createImageData(96, 96);
      let seed = 1337;
      for (let i = 0; i < img.data.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        const v = (seed & 0xff) > 127 ? 255 : 0;
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 28;
      }
      gCtx.putImageData(img, 0, 0);
    }
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  const pat = ctx.createPattern(grainPatternCanvas, 'repeat');
  if (pat) {
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawElevationSkyline(
  ctx: CanvasRenderingContext2D,
  profile: number[],
  x: number,
  y: number,
  w: number,
  h: number,
  strokeColor: string,
  lineWidth: number,
  highlightPeakColor?: string
): void {
  if (profile.length < 2) return;
  const pts = profile.map((v, i) => ({
    px: x + (i / (profile.length - 1)) * w,
    py: y + h - Math.max(0.05, Math.min(1, v)) * h,
    v,
  }));
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.px, p.py);
    else ctx.lineTo(p.px, p.py);
  });
  ctx.stroke();

  if (highlightPeakColor) {
    let peak = pts[0];
    for (const p of pts) {
      if (p.v > peak.v) peak = p;
    }
    ctx.fillStyle = highlightPeakColor;
    ctx.beginPath();
    ctx.arc(peak.px, peak.py, Math.max(6, lineWidth * 1.9), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawTrackOvalSculpture(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  width: number,
  height: number,
  laneColor: string,
  accentColor: string,
  progressFrac: number
): void {
  ctx.save();
  for (let lane = 0; lane < 5; lane++) {
    const lw = width - lane * 26;
    const lh = height - lane * 26;
    if (lw <= 40 || lh <= 40) continue;
    const r = lh / 2;
    ctx.strokeStyle = laneColor;
    ctx.globalAlpha = lane === 0 ? 0.92 : Math.max(0.24, 0.72 - lane * 0.14);
    ctx.lineWidth = lane === 0 ? 4 : 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - lw / 2 + r, cy - lh / 2);
    ctx.lineTo(cx + lw / 2 - r, cy - lh / 2);
    ctx.arc(cx + lw / 2 - r, cy, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(cx - lw / 2 + r, cy + lh / 2);
    ctx.arc(cx - lw / 2 + r, cy, r, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Starter Volt progress arc along top straight & right curve
  const innerW = width - 16;
  const innerH = height - 16;
  const r = innerH / 2;
  const straightLen = Math.max(10, innerW - innerH);
  const curveLen = Math.PI * r;
  const totalP = straightLen * 2 + curveLen * 2;
  const clamped = Math.max(0.18, Math.min(0.92, progressFrac));

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.setLineDash([totalP * clamped, totalP * 2]);
  ctx.beginPath();
  ctx.moveTo(cx - innerW / 2 + r, cy - innerH / 2);
  ctx.lineTo(cx + innerW / 2 - r, cy - innerH / 2);
  ctx.arc(cx + innerW / 2 - r, cy, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(cx - innerW / 2 + r, cy + innerH / 2);
  ctx.arc(cx - innerW / 2 + r, cy, r, Math.PI / 2, -Math.PI / 2);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawBrandFooterLockup(
  ctx: CanvasRenderingContext2D,
  x: number,
  baselineY: number,
  width: number,
  mode: 'DARK' | 'LIGHT',
  includeIgTag: boolean,
  rightOverride?: string
): void {
  const leftMark = mode === 'DARK' ? '#F6F3EC' : '#121413';
  const rightMark = mode === 'DARK' ? '#D8FF2A' : '#B83A24';
  const wordInk = mode === 'DARK' ? '#F6F3EC' : '#121413';
  const mutedInk = mode === 'DARK' ? '#A39E93' : '#57544D';
  const markSize = Math.round(Math.min(54, Math.max(38, width * 0.045)));

  drawVelocityChevronMark(ctx, x, baselineY - markSize + 8, markSize, leftMark, rightMark);
  ctx.save();
  ctx.fillStyle = wordInk;
  ctx.font = `800 ${Math.round(markSize * 0.72)}px ${SANS_FONT}`;
  ctx.fillText('MeetReady', x + markSize + 14, baselineY);

  const rightText = rightOverride ?? (includeIgTag ? MEETREADY_INSTAGRAM_HANDLE : '');
  if (rightText) {
    ctx.fillStyle = mutedInk;
    ctx.font = `600 ${Math.round(markSize * 0.48)}px ${MONO_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(rightText, x + width, baselineY - 2);
  }
  ctx.restore();
}

function drawAspectFillImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (iw <= 0 || ih <= 0) return;
  const imgRatio = iw / ih;
  const boxRatio = w / h;
  let dw = w;
  let dh = h;
  let dx = 0;
  let dy = 0;
  if (imgRatio > boxRatio) {
    dh = h;
    dw = h * imgRatio;
    dx = (w - dw) / 2;
  } else {
    dw = w;
    dh = w / imgRatio;
    dy = (h - dh) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
}

// ── 1. 9:16 STORY DECK RENDERER (1080×1920) ─────────────────────────────────

export function renderStoryDeckCard(
  canvas: HTMLCanvasElement,
  cardId: StoryDeckCardId,
  summary: CuratedShareSummary,
  opts: { includeIgTag: boolean }
): void {
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (cardId === 'VOLUME_COVER') {
    // Full-bleed Mondo Clay + diagonal Track Asphalt split
    ctx.fillStyle = '#B83A24';
    ctx.fillRect(0, 0, W, H);

    // Subtle stadium track lane curves top-right
    ctx.save();
    ctx.strokeStyle = 'rgba(246, 243, 236, 0.22)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(990, 260, 280 + i * 58, 430 + i * 58, -0.18, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Diagonal asphalt split across lower half
    ctx.fillStyle = '#121413';
    ctx.beginPath();
    ctx.moveTo(0, 1110);
    ctx.lineTo(W, 880);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // Top brand mark & period
    drawVelocityChevronMark(ctx, 76, 86, 62, '#F6F3EC', '#F6F3EC');
    ctx.fillStyle = '#F6F3EC';
    ctx.font = `800 38px ${SANS_FONT}`;
    ctx.fillText('MeetReady', 152, 132);
    ctx.textAlign = 'right';
    ctx.font = `600 32px ${MONO_FONT}`;
    ctx.fillStyle = 'rgba(246,243,236,0.92)';
    ctx.fillText(summary.periodShortTag, W - 76, 130);
    ctx.textAlign = 'left';

    // Colossal hero distance
    drawFittedText(ctx, summary.displayDistanceNumber, W / 2, 1020, W - 120, {
      weight: 800,
      sizePx: 340,
      minSizePx: 140,
      family: DISPLAY_FONT,
      color: '#FFFFFF',
      align: 'center',
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#F6F3EC';
    ctx.font = `700 48px ${MONO_FONT}`;
    ctx.fillText(`${summary.unitWordUpper} · ${summary.periodShortTag}`, W / 2, 1118);

    const subMetaParts: string[] = [`${summary.runCount} ${summary.runCount === 1 ? 'RUN' : 'RUNS'}`];
    if (summary.elevGainDisplay) subMetaParts.push(summary.elevGainDisplay);
    if (summary.rainierMultiples >= 0.5) subMetaParts.push(`${summary.rainierMultiples}× RAINIER`);
    drawFittedText(ctx, subMetaParts.join(' · '), W / 2, 1188, W - 140, {
      weight: 500,
      sizePx: 29,
      minSizePx: 20,
      family: MONO_FONT,
      color: '#D6D1C7',
      align: 'center',
    });
    ctx.textAlign = 'left';

    // Bottom Starter Volt identity badge
    if (summary.earnedPersonaBadge) {
      const pillW = Math.min(W - 140, Math.max(520, summary.earnedPersonaBadge.length * 24 + 90));
      const pillX = (W - pillW) / 2;
      const pillY = 1660;
      ctx.fillStyle = '#D8FF2A';
      drawRoundRectPath(ctx, pillX, pillY, pillW, 92, 46);
      ctx.fill();
      drawFittedText(ctx, summary.earnedPersonaBadge, W / 2, pillY + 57, pillW - 56, {
        weight: 800,
        sizePx: 32,
        minSizePx: 20,
        family: MONO_FONT,
        color: '#121413',
        align: 'center',
      });
    }
    if (opts.includeIgTag) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#A39E93';
      ctx.font = `600 34px ${MONO_FONT}`;
      ctx.fillText(MEETREADY_INSTAGRAM_HANDLE, W / 2, 1828);
      ctx.textAlign = 'left';
    }
    drawMicroGrain(ctx, W, H, 0.03);
    return;
  }

  if (cardId === 'BREAKTHROUGH_PR') {
    ctx.fillStyle = '#121413';
    ctx.fillRect(0, 0, W, H);

    // Subtle top progress bar mimicking story deck
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i === 1 ? '#D8FF2A' : '#2C312E';
      drawRoundRectPath(ctx, 76 + i * 238, 76, 224, 6, 3);
      ctx.fill();
    }

    const hero = summary.heroPr || {
      label: 'AVG PACE',
      displayTime: summary.avgPaceLabel,
      isOfficialFat: false,
      is12MoPr: false,
      deltaLabel: summary.periodShortTag,
      sourceLabel: 'MeetReady',
    };

    const tagText = hero.deltaLabel || 'PERSONAL RECORD';
    const tagW = Math.min(W - 180, Math.max(320, tagText.length * 22 + 80));
    ctx.fillStyle = '#B83A24';
    drawRoundRectPath(ctx, (W - tagW) / 2, 430, tagW, 74, 37);
    ctx.fill();
    drawFittedText(ctx, tagText, W / 2, 478, tagW - 48, {
      weight: 700,
      sizePx: 28,
      minSizePx: 20,
      family: MONO_FONT,
      color: '#FFFFFF',
      align: 'center',
    });

    drawFittedText(ctx, hero.displayTime, W / 2, 740, W - 120, {
      weight: 800,
      sizePx: 256,
      minSizePx: 120,
      family: DISPLAY_FONT,
      color: '#D8FF2A',
      align: 'center',
    });

    drawFittedText(ctx, `${hero.label} PERSONAL RECORD`, W / 2, 826, W - 140, {
      weight: 600,
      sizePx: 38,
      minSizePx: 24,
      family: MONO_FONT,
      color: '#F6F3EC',
      align: 'center',
    });

    // Horizontal split rows for top PRs
    const list = summary.topPrs.slice(0, 3);
    const startY = 1010;
    list.forEach((pr, idx) => {
      const y = startY + idx * 140;
      ctx.strokeStyle = '#2C312E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(86, y + 48);
      ctx.lineTo(W - 86, y + 48);
      ctx.stroke();

      // Subtle velocity bar proportional to index
      ctx.fillStyle = pr.is12MoPr || pr.isOfficialFat ? '#D8FF2A' : '#3A403D';
      drawRoundRectPath(ctx, 86, y + 45, 160 + (2 - idx) * 140, 6, 3);
      ctx.fill();

      ctx.fillStyle = '#A39E93';
      ctx.font = `600 42px ${MONO_FONT}`;
      ctx.fillText(pr.label, 86, y + 16);

      ctx.textAlign = 'right';
      ctx.fillStyle = pr.is12MoPr || pr.isOfficialFat ? '#D8FF2A' : '#F6F3EC';
      ctx.font = `700 48px ${MONO_FONT}`;
      ctx.fillText(pr.displayTime, W - 86, y + 18);
      ctx.textAlign = 'left';
    });

    // Footer note & lockup
    const footerNote = summary.fastestYearNote || `${summary.athleteName.toUpperCase()} · ${summary.periodShortTag}`;
    drawFittedText(ctx, `${footerNote} · MeetReady`, W / 2, 1796, W - 120, {
      weight: 500,
      sizePx: 24,
      minSizePx: 18,
      family: MONO_FONT,
      color: '#A39E93',
      align: 'center',
    });
    if (opts.includeIgTag) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#D8FF2A';
      ctx.font = `600 34px ${MONO_FONT}`;
      ctx.fillText(MEETREADY_INSTAGRAM_HANDLE, W / 2, 1844);
      ctx.textAlign = 'left';
    }
    drawMicroGrain(ctx, W, H, 0.03);
    return;
  }

  if (cardId === 'CONSISTENCY') {
    ctx.fillStyle = '#F6F3EC';
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#57544D';
    ctx.font = `600 34px ${MONO_FONT}`;
    ctx.fillText(`${summary.athleteName.toUpperCase()} · ${summary.periodShortTag}`, W / 2, 460);

    const headlineL1 =
      summary.activeWeeklyStreak >= 2
        ? `${summary.activeWeeklyStreak} ${summary.activeWeeklyStreak === 1 ? 'WEEK' : 'WEEKS'}`
        : `${summary.activeDaysCount} ${summary.activeDaysCount === 1 ? 'DAY' : 'DAYS'}`;
    const headlineL2 = summary.activeWeeklyStreak >= 2 ? 'UNBROKEN' : 'SHOWED UP';

    drawFittedText(ctx, headlineL1, W / 2, 620, W - 120, {
      weight: 800,
      sizePx: 164,
      minSizePx: 96,
      family: DISPLAY_FONT,
      color: '#121413',
      align: 'center',
    });
    drawFittedText(ctx, headlineL2, W / 2, 766, W - 120, {
      weight: 800,
      sizePx: 164,
      minSizePx: 96,
      family: DISPLAY_FONT,
      color: '#121413',
      align: 'center',
    });
    ctx.textAlign = 'left';

    // Jewel-like 52-week matrix (13 cols × 4 rows) with Mondo Clay race diamonds
    const cols = 13;
    const rows = 4;
    const cell = 60;
    const gap = 14;
    const gridW = cols * cell + (cols - 1) * gap;
    const startX = (W - gridW) / 2;
    const startY = 910;
    for (let i = 0; i < 52; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = startX + c * (cell + gap);
      const y = startY + r * (cell + gap);
      const item = summary.weeklyCells52[i] || { tier: 0, hasOfficialRace: false };
      ctx.fillStyle = MOSAIC_COLORS_LIGHT[item.tier];
      drawRoundRectPath(ctx, x, y, cell, cell, 12);
      ctx.fill();
      if (item.hasOfficialRace) {
        ctx.save();
        ctx.translate(x + cell / 2, y + cell / 2);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#B83A24';
        ctx.fillRect(-13, -13, 26, 26);
        ctx.restore();
      }
    }

    // Bottom crisp mono summary
    const footParts = [`${summary.activeDaysCount} DAYS ACTIVE`];
    if (summary.negativeSplitPct !== null && summary.negativeSplitPct >= 40) {
      footParts.push(`${summary.negativeSplitPct}% NEG SPLITS`);
    }
    footParts.push('MeetReady');
    drawFittedText(ctx, footParts.join(' · '), W / 2, 1786, W - 120, {
      weight: 600,
      sizePx: 26,
      minSizePx: 18,
      family: MONO_FONT,
      color: '#57544D',
      align: 'center',
    });
    if (opts.includeIgTag) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#B83A24';
      ctx.font = `600 34px ${MONO_FONT}`;
      ctx.fillText(MEETREADY_INSTAGRAM_HANDLE, W / 2, 1838);
      ctx.textAlign = 'left';
    }
    drawMicroGrain(ctx, W, H, 0.025);
    return;
  }

  // TRACK_TERRITORY
  ctx.fillStyle = '#1E4D36';
  ctx.fillRect(0, 0, W, H);

  const lapProgress =
    summary.trackLaps400m > 0
      ? Math.min(0.92, Math.max(0.28, (summary.trackLaps400m % 400) / 400 || 0.72))
      : 0.65;
  drawTrackOvalSculpture(ctx, W / 2, 560, 790, 410, '#F6F3EC', '#D8FF2A', lapProgress);

  let heroText = `${summary.trackLaps400m.toLocaleString()} LAPS`;
  let heroSub = summary.trackOvalDistanceLabel;
  if (summary.trackLaps400m <= 0) {
    const sc = summary.statesVisited.length;
    const cc = summary.countriesVisited.length;
    heroText = sc > 0 ? `${sc} ${sc === 1 ? 'STATE' : 'STATES'}` : `${cc} ${cc === 1 ? 'COUNTRY' : 'COUNTRIES'}`;
    heroSub = summary.uniqueStreetLabel || `${summary.runCount} SESSIONS · ${summary.periodShortTag}`;
  }

  drawFittedText(ctx, heroText, W / 2, 1020, W - 120, {
    weight: 800,
    sizePx: 184,
    minSizePx: 92,
    family: DISPLAY_FONT,
    color: '#FFFFFF',
    align: 'center',
  });
  drawFittedText(ctx, heroSub, W / 2, 1098, W - 140, {
    weight: 600,
    sizePx: 34,
    minSizePx: 22,
    family: MONO_FONT,
    color: '#D8FF2A',
    align: 'center',
  });

  // Passport-style thin-bordered tags
  const tags: string[] = [];
  if (summary.statesVisited.length > 0 || summary.countriesVisited.length > 0) {
    const parts: string[] = [];
    if (summary.statesVisited.length > 0) {
      parts.push(`${summary.statesVisited.length} ${summary.statesVisited.length === 1 ? 'STATE' : 'STATES'}`);
    }
    if (summary.countriesVisited.length > 0) {
      parts.push(`${summary.countriesVisited.length} ${summary.countriesVisited.length === 1 ? 'COUNTRY' : 'COUNTRIES'}`);
    }
    tags.push(parts.join(' · '));
  }
  if (summary.uniqueStreetLabel) tags.push(summary.uniqueStreetLabel);
  if (tags.length === 0 && summary.earnedPersonaBadge) tags.push(summary.earnedPersonaBadge);

  tags.slice(0, 2).forEach((t, idx) => {
    const tw = Math.min(W - 180, Math.max(460, t.length * 24 + 92));
    const tx = (W - tw) / 2;
    const ty = 1196 + idx * 116;
    ctx.strokeStyle = 'rgba(246, 243, 236, 0.42)';
    ctx.lineWidth = 3;
    drawRoundRectPath(ctx, tx, ty, tw, 84, 14);
    ctx.stroke();
    drawFittedText(ctx, t, W / 2, ty + 53, tw - 48, {
      weight: 600,
      sizePx: 30,
      minSizePx: 20,
      family: MONO_FONT,
      color: '#F6F3EC',
      align: 'center',
    });
  });

  drawBrandFooterLockup(
    ctx,
    W / 2 - 145,
    1810,
    290,
    'DARK',
    false,
    ''
  );
  if (opts.includeIgTag) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(246,243,236,0.75)';
    ctx.font = `600 34px ${MONO_FONT}`;
    ctx.fillText(MEETREADY_INSTAGRAM_HANDLE, W / 2, 1858);
    ctx.textAlign = 'left';
  }
  drawMicroGrain(ctx, W, H, 0.03);
}

// ── 2. PHOTO OVERLAYS & TRANSPARENT PNG STICKER (1080×1920) ──────────────────

function drawDefaultTrackBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // Dusk stadium atmosphere until user selects their own photo
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0D1419');
  sky.addColorStop(0.45, '#1D2933');
  sky.addColorStop(0.62, '#3D2E28');
  sky.addColorStop(0.66, '#7E2E1D');
  sky.addColorStop(1, '#3D150D');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Subtle floodlight bokeh halos
  const drawGlow = (gx: number, gy: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
  };
  drawGlow(230, 520, 260, 'rgba(255, 224, 168, 0.36)');
  drawGlow(860, 570, 220, 'rgba(255, 224, 168, 0.28)');

  // Terracotta perspective track lanes
  ctx.strokeStyle = 'rgba(246, 243, 236, 0.32)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(w * 0.52, h * 0.62);
    ctx.quadraticCurveTo(w * (0.38 - i * 0.08), h * 0.78, -80 + i * 210, h);
    ctx.stroke();
  }
}

function drawDefaultTrailBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#9DA8AB');
  sky.addColorStop(0.32, '#E2C99A');
  sky.addColorStop(0.55, '#6C7D72');
  sky.addColorStop(1, '#101D17');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Layered misty ridge silhouettes
  const layers = [
    { baseY: 900, amp: 140, color: '#506459', seed: 1.2 },
    { baseY: 1090, amp: 170, color: '#2F463B', seed: 2.7 },
    { baseY: 1290, amp: 130, color: '#172920', seed: 4.1 },
  ];
  layers.forEach((lay) => {
    ctx.fillStyle = lay.color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 24) {
      const t = x / w;
      const py =
        lay.baseY -
        Math.sin(t * Math.PI * 2.4 + lay.seed) * lay.amp * 0.6 -
        Math.sin(t * Math.PI * 6.5 + lay.seed * 2) * lay.amp * 0.25;
      ctx.lineTo(x, py);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  });
}

export function renderPhotoOverlayCard(
  canvas: HTMLCanvasElement,
  styleId: PhotoOverlayStyleId,
  summary: CuratedShareSummary,
  photoImg: HTMLImageElement | null,
  opts: { includeIgTag: boolean; stickerInk: 'LIGHT' | 'DARK' }
): void {
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (styleId === 'TRANSPARENT_STICKER') {
    // True alpha = 0 transparent canvas for pasting on top of IG Stories / Strava photos!
    ctx.clearRect(0, 0, W, H);
    const ink = opts.stickerInk === 'DARK' ? '#121413' : '#FFFFFF';
    const accent = opts.stickerInk === 'DARK' ? '#B83A24' : '#D8FF2A';
    const subInk = opts.stickerInk === 'DARK' ? 'rgba(18,20,19,0.78)' : 'rgba(255,255,255,0.88)';

    // Centered brand mark
    drawVelocityChevronMark(ctx, W / 2 - 175, 598, 60, ink, accent);
    ctx.fillStyle = ink;
    ctx.font = `800 44px ${SANS_FONT}`;
    ctx.fillText('MeetReady', W / 2 - 102, 646);

    // Big hero numeral
    drawFittedText(ctx, `${summary.displayDistanceNumber} ${summary.unitUpper}`, W / 2, 856, W - 140, {
      weight: 800,
      sizePx: 230,
      minSizePx: 112,
      family: DISPLAY_FONT,
      color: ink,
      align: 'center',
    });

    // Elevation skyline stroke
    drawElevationSkyline(ctx, summary.elevationProfile32, 160, 916, W - 320, 128, accent, 8, accent);

    // Up to 3 crisp floating stat pills
    const pills: string[] = [];
    if (summary.heroPr) pills.push(`${summary.heroPr.label} ${summary.heroPr.displayTime}`);
    if (summary.activeWeeklyStreak >= 2) pills.push(`${summary.activeWeeklyStreak}-WK`);
    if (summary.trackLaps400m > 0) pills.push(`${summary.trackLaps400m} LAPS`);
    else if (summary.runCount > 0) pills.push(`${summary.runCount} RUNS`);

    const pillGap = 20;
    const pillPadX = 32;
    ctx.font = `700 34px ${MONO_FONT}`;
    const widths = pills.slice(0, 3).map((p) => ctx.measureText(p).width + pillPadX * 2);
    const totalW = widths.reduce((s, n) => s + n, 0) + Math.max(0, widths.length - 1) * pillGap;
    let curX = (W - totalW) / 2;
    const pillY = 1104;
    pills.slice(0, 3).forEach((p, idx) => {
      const pw = widths[idx];
      ctx.strokeStyle = subInk;
      ctx.lineWidth = 3.5;
      drawRoundRectPath(ctx, curX, pillY, pw, 68, 34);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.font = `700 34px ${MONO_FONT}`;
      ctx.fillText(p, curX + pw / 2, pillY + 45);
      curX += pw + pillGap;
    });
    ctx.textAlign = 'left';

    if (opts.includeIgTag) {
      ctx.textAlign = 'center';
      ctx.fillStyle = subInk;
      ctx.font = `600 34px ${MONO_FONT}`;
      ctx.fillText(MEETREADY_INSTAGRAM_HANDLE, W / 2, 1244);
      ctx.textAlign = 'left';
    }
    return;
  }

  // TRACK_MAGAZINE or TRAIL_ELEVATION
  if (photoImg) {
    drawAspectFillImage(ctx, photoImg, W, H);
  } else if (styleId === 'TRAIL_ELEVATION') {
    drawDefaultTrailBackdrop(ctx, W, H);
  } else {
    drawDefaultTrackBackdrop(ctx, W, H);
  }

  // Clean dark scrims for guaranteed legibility over any photo
  const topScrim = ctx.createLinearGradient(0, 0, 0, 320);
  topScrim.addColorStop(0, 'rgba(0,0,0,0.52)');
  topScrim.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, 320);

  const botScrim = ctx.createLinearGradient(0, H * 0.56, 0, H);
  botScrim.addColorStop(0, 'rgba(0,0,0,0)');
  botScrim.addColorStop(0.55, 'rgba(10,12,11,0.72)');
  botScrim.addColorStop(1, 'rgba(10,12,11,0.92)');
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, H * 0.56, W, H * 0.44);

  if (styleId === 'TRAIL_ELEVATION') {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `600 30px ${MONO_FONT}`;
    ctx.fillText(`${summary.athleteName.toUpperCase()} · ${summary.periodShortTag}`, 76, 114);

    drawElevationSkyline(ctx, summary.elevationProfile32, 76, 1320, W - 152, 195, '#FFFFFF', 6);
    const bigVal = summary.elevGainDisplay || `${summary.displayDistanceNumber} ${summary.unitUpper}`;
    drawFittedText(ctx, bigVal, 76, 1712, W - 152, {
      weight: 800,
      sizePx: 204,
      minSizePx: 100,
      family: DISPLAY_FONT,
      color: '#FFFFFF',
    });

    const parts: string[] = [];
    if (summary.elevGainDisplay && summary.rainierMultiples >= 0.5) {
      parts.push(`${summary.rainierMultiples}× MT. RAINIER`);
    }
    parts.push(`${summary.runCount} ${summary.runCount === 1 ? 'RUN' : 'RUNS'}`);
    parts.push('MeetReady');
    if (opts.includeIgTag) parts.push(MEETREADY_INSTAGRAM_HANDLE);
    drawFittedText(ctx, parts.join(' · '), 76, 1786, W - 152, {
      weight: 600,
      sizePx: 28,
      minSizePx: 20,
      family: MONO_FONT,
      color: 'rgba(255,255,255,0.92)',
    });
    return;
  }

  // TRACK_MAGAZINE
  drawVelocityChevronMark(ctx, 76, 86, 56, '#FFFFFF', '#D8FF2A');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 38px ${SANS_FONT}`;
  ctx.fillText('MeetReady', 148, 128);

  const distW = drawFittedText(
    ctx,
    `${summary.displayDistanceNumber} ${summary.unitUpper}`,
    76,
    1700,
    W - 290,
    {
      weight: 800,
      sizePx: 208,
      minSizePx: 104,
      family: DISPLAY_FONT,
      color: '#FFFFFF',
    }
  );
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = `700 48px ${DISPLAY_FONT}`;
  ctx.fillText(summary.periodShortTag, Math.min(W - 190, 96 + distW), 1696);

  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(76, 1738);
  ctx.lineTo(W - 76, 1738);
  ctx.stroke();

  const stats: string[] = [];
  if (summary.heroPr) stats.push(`${summary.heroPr.label} ${summary.heroPr.displayTime}`);
  if (summary.activeWeeklyStreak >= 2) stats.push(`${summary.activeWeeklyStreak}-WK STREAK`);
  if (summary.trackLaps400m > 0) stats.push(`${summary.trackLaps400m.toLocaleString()} LAPS`);
  else if (summary.runCount > 0) stats.push(`${summary.runCount} RUNS`);
  if (opts.includeIgTag) stats.push(MEETREADY_INSTAGRAM_HANDLE);

  drawFittedText(ctx, stats.join(' · '), 76, 1796, W - 152, {
    weight: 600,
    sizePx: 28,
    minSizePx: 20,
    family: MONO_FONT,
    color: 'rgba(255,255,255,0.92)',
  });
}

// ── 3. GENERATIVE ROUTE-WEB POSTERS (1600×2000, 4:5) ─────────────────────────

export function renderRouteWebPoster(
  canvas: HTMLCanvasElement,
  styleId: RouteWebStyleId,
  summary: CuratedShareSummary,
  transform: RouteWebTransformConfig,
  opts: { includeIgTag: boolean; showInteractiveReticle?: boolean }
): { drawnCount: number } {
  const W = 1600;
  const H = 2000;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { drawnCount: 0 };

  const cityTitle = (summary.locationLabel.split(',')[0] || summary.athleteName || 'MY CITY')
    .trim()
    .toUpperCase();

  if (styleId === 'ASPHALT_HEAT') {
    ctx.fillStyle = '#121413';
    ctx.fillRect(0, 0, W, H);
    const { drawnCount } = drawRouteWebToCanvas(
      ctx,
      summary.routePolylines,
      { x: 0, y: 0, w: W, h: 1580 },
      'ASPHALT_HEAT',
      transform,
      { showInteractiveReticle: opts.showInteractiveReticle }
    );

    ctx.strokeStyle = '#2C312E';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(88, 1580);
    ctx.lineTo(W - 88, 1580);
    ctx.stroke();

    drawFittedText(ctx, cityTitle, 88, 1766, 980, {
      weight: 800,
      sizePx: 146,
      minSizePx: 68,
      family: DISPLAY_FONT,
      color: '#F6F3EC',
    });

    const leftSub = summary.uniqueStreetLabel
      ? `${summary.uniqueStreetLabel}${summary.newRoadPct > 0 ? ` · ${summary.newRoadPct}% NEW ROADS` : ''}`
      : `${summary.runCount} ${summary.runCount === 1 ? 'RUN' : 'RUNS'} · AVG ${summary.avgPaceLabel}`;
    drawFittedText(ctx, leftSub, 88, 1842, 980, {
      weight: 500,
      sizePx: 30,
      minSizePx: 20,
      family: MONO_FONT,
      color: '#A39E93',
    });

    // Right side totals + brand
    ctx.textAlign = 'right';
    ctx.fillStyle = '#D6D1C7';
    ctx.font = `600 32px ${MONO_FONT}`;
    ctx.fillText(`${summary.displayDistanceNumber} ${summary.unitUpper} · ${summary.periodShortTag}`, W - 88, 1696);
    ctx.textAlign = 'left';

    drawBrandFooterLockup(
      ctx,
      W - 438,
      1846,
      350,
      'DARK',
      false,
      ''
    );
    if (opts.includeIgTag) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#A39E93';
      ctx.font = `600 34px ${MONO_FONT}`;
      ctx.fillText(MEETREADY_INSTAGRAM_HANDLE, W - 88, 1916);
      ctx.textAlign = 'left';
    }
    drawMicroGrain(ctx, W, H, 0.025);
    return { drawnCount };
  }

  // CHALK_GALLERY
  ctx.fillStyle = '#F6F3EC';
  ctx.fillRect(0, 0, W, H);
  const { drawnCount } = drawRouteWebToCanvas(
    ctx,
    summary.routePolylines,
    { x: 96, y: 96, w: W - 192, h: 1460 },
    'CHALK_GALLERY',
    transform,
    { showInteractiveReticle: opts.showInteractiveReticle }
  );

  ctx.strokeStyle = '#121413';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(96, 1598);
  ctx.lineTo(W - 96, 1598);
  ctx.stroke();

  const headerLine = `${summary.athleteName.toUpperCase()} — ${cityTitle} ${summary.periodShortTag}`;
  drawFittedText(ctx, headerLine, 96, 1664, W - 260, {
    weight: 600,
    sizePx: 30,
    minSizePx: 20,
    family: MONO_FONT,
    color: '#57544D',
  });

  drawFittedText(ctx, `${summary.displayDistanceNumber} ${summary.unitUpper}`, 96, 1812, 920, {
    weight: 800,
    sizePx: 144,
    minSizePx: 72,
    family: DISPLAY_FONT,
    color: '#121413',
  });

  const metaBits: string[] = [];
  if (summary.statesVisited.length > 0) {
    metaBits.push(`${summary.statesVisited.length} ${summary.statesVisited.length === 1 ? 'STATE' : 'STATES'}`);
  }
  if (summary.countriesVisited.length > 0) {
    metaBits.push(`${summary.countriesVisited.length} ${summary.countriesVisited.length === 1 ? 'COUNTRY' : 'COUNTRIES'}`);
  }
  if (summary.heroPr) metaBits.push(`${summary.heroPr.label} ${summary.heroPr.displayTime}`);
  if (metaBits.length === 0) metaBits.push(`${summary.runCount} RUNS`);

  drawFittedText(ctx, metaBits.join(' · '), 96, 1882, 960, {
    weight: 600,
    sizePx: 28,
    minSizePx: 20,
    family: MONO_FONT,
    color: '#2C2A26',
  });

  drawBrandFooterLockup(ctx, W - 446, 1878, 350, 'LIGHT', false, '');
  if (opts.includeIgTag) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#57544D';
    ctx.font = `600 34px ${MONO_FONT}`;
    ctx.fillText(MEETREADY_INSTAGRAM_HANDLE, W - 96, 1936);
    ctx.textAlign = 'left';
  }
  drawMicroGrain(ctx, W, H, 0.02);
  return { drawnCount };
}

// ── 4. ASYMMETRIC 4:5 FEED SUMMARY CARDS (1600×2000) ─────────────────────────

export function renderFeedSummaryCard(
  canvas: HTMLCanvasElement,
  styleId: FeedCardStyleId,
  summary: CuratedShareSummary,
  opts: { includeIgTag: boolean }
): void {
  const W = 1600;
  const H = 2000;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (styleId === 'NIGHT_TRACK') {
    ctx.fillStyle = '#121413';
    ctx.fillRect(0, 0, W, H);

    // Top asymmetric hero: left mileage, right mini route web
    ctx.fillStyle = '#A39E93';
    ctx.font = `600 32px ${MONO_FONT}`;
    drawFittedText(
      ctx,
      `${summary.periodShortTag} · ${summary.athleteName.toUpperCase()}`,
      88,
      268,
      780,
      { weight: 600, sizePx: 32, minSizePx: 20, family: MONO_FONT, color: '#A39E93' }
    );
    drawFittedText(
      ctx,
      `${summary.displayDistanceNumber} ${summary.unitUpper}`,
      88,
      462,
      810,
      { weight: 800, sizePx: 196, minSizePx: 96, family: DISPLAY_FONT, color: '#D8FF2A' }
    );
    const topSub = [
      `${summary.runCount} ${summary.runCount === 1 ? 'RUN' : 'RUNS'}`,
      summary.elevGainDisplay || `AVG ${summary.avgPaceLabel}`,
    ].join(' · ');
    drawFittedText(ctx, topSub, 88, 536, 780, {
      weight: 600,
      sizePx: 32,
      minSizePx: 22,
      family: MONO_FONT,
      color: '#F6F3EC',
    });

    // Right mini route-web vignette
    drawRouteWebToCanvas(
      ctx,
      summary.routePolylines,
      { x: 928, y: 0, w: W - 928, h: 780 },
      'ASPHALT_HEAT',
      { privacyMode: 'NONE', focusX: 0.5, focusY: 0.5, radiusFrac: 0.16, zoomLevel: 1.5 },
      { mini: true }
    );

    // Subtle structural hairlines
    ctx.strokeStyle = '#2C312E';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(928, 0);
    ctx.lineTo(928, 780);
    ctx.moveTo(88, 780);
    ctx.lineTo(W - 88, 780);
    ctx.moveTo(800, 820);
    ctx.lineTo(800, 1460);
    ctx.moveTo(88, 1490);
    ctx.lineTo(W - 88, 1490);
    ctx.moveTo(88, 1730);
    ctx.lineTo(W - 88, 1730);
    ctx.stroke();

    // Middle left: Finish-clock PR block
    const prList = summary.topPrs.slice(0, 3);
    if (prList.length > 0) {
      prList.forEach((pr, idx) => {
        const y = 1000 + idx * 144;
        const accent = pr.is12MoPr || pr.isOfficialFat;
        ctx.fillStyle = accent ? '#D8FF2A' : '#A39E93';
        ctx.font = `700 40px ${MONO_FONT}`;
        ctx.fillText(pr.label, 88, y);

        ctx.textAlign = 'right';
        ctx.fillStyle = accent ? '#D8FF2A' : '#F6F3EC';
        ctx.font = `700 46px ${MONO_FONT}`;
        ctx.fillText(`${pr.displayTime}${accent ? ' ★' : ''}`, 742, y);
        ctx.textAlign = 'left';
      });
    } else {
      ctx.fillStyle = '#A39E93';
      ctx.font = `600 34px ${MONO_FONT}`;
      ctx.fillText('AVERAGE PACE', 88, 1080);
      drawFittedText(ctx, summary.avgPaceLabel, 88, 1210, 640, {
        weight: 800,
        sizePx: 120,
        minSizePx: 64,
        family: DISPLAY_FONT,
        color: '#D8FF2A',
      });
    }

    // Middle right: Sculptural 12-month vertical bar silhouette
    const activeMonths = summary.monthlyMeters12.filter((v) => v > 0).length;
    const barVals =
      activeMonths >= 2
        ? summary.monthlyMeters12
        : summary.elevationProfile32.slice(0, 12);
    const maxB = Math.max(1, ...barVals);
    const bStartX = 876;
    const bW = 36;
    const bGap = 20;
    const bBot = 1368;
    const bMaxH = 400;
    barVals.forEach((v, i) => {
      const h = v > 0 ? Math.max(20, (v / maxB) * bMaxH) : 10;
      const isPeak = v >= maxB * 0.88 && v > 0;
      ctx.fillStyle = v <= 0 ? '#242826' : isPeak ? '#D8FF2A' : '#B83A24';
      drawRoundRectPath(ctx, bStartX + i * (bW + bGap), bBot - h, bW, h, 8);
      ctx.fill();
    });

    // Bottom 3-pillar non-zero strip
    const pillars = summary.nonZeroHighlights.slice(0, 3);
    pillars.forEach((p, idx) => {
      const colW = (W - 176) / Math.max(1, pillars.length);
      const cx = 88 + colW * idx + colW / 2;
      drawFittedText(ctx, p.shortPill, cx, 1624, colW - 36, {
        weight: 700,
        sizePx: 30,
        minSizePx: 20,
        family: MONO_FONT,
        color: '#F6F3EC',
        align: 'center',
      });
      if (idx < pillars.length - 1) {
        ctx.strokeStyle = '#2C312E';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(88 + colW * (idx + 1), 1580);
        ctx.lineTo(88 + colW * (idx + 1), 1650);
        ctx.stroke();
      }
    });

    drawBrandFooterLockup(ctx, 88, 1876, W - 176, 'DARK', opts.includeIgTag);
    drawMicroGrain(ctx, W, H, 0.03);
    return;
  }

  // TRACK_CLUB (Mondo Clay upper third + Stadium Chalk lower two-thirds)
  ctx.fillStyle = '#F6F3EC';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#B83A24';
  ctx.fillRect(0, 0, W, 720);

  // Diagonal stadium lane curves
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, 720);
  ctx.clip();
  ctx.strokeStyle = 'rgba(246,243,236,0.20)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(980, -60, 760 + i * 82, 520 + i * 64, -0.18, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Race-bib corner stamp
  const stampText = summary.heroPr?.isOfficialFat
    ? `${summary.periodShortTag} · FAT VERIFIED`
    : `${summary.periodShortTag} · MeetReady`;
  ctx.font = `600 34px ${MONO_FONT}`;
  const sw = Math.max(360, ctx.measureText(stampText).width + 64);
  ctx.strokeStyle = 'rgba(246,243,236,0.75)';
  ctx.lineWidth = 2.5;
  drawRoundRectPath(ctx, W - 88 - sw, 82, sw, 68, 10);
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(stampText, W - 88 - sw / 2, 126);
  ctx.textAlign = 'left';

  drawFittedText(
    ctx,
    `${summary.displayDistanceNumber} ${summary.unitWordUpper}`,
    88,
    510,
    W - 176,
    { weight: 800, sizePx: 190, minSizePx: 96, family: DISPLAY_FONT, color: '#FFFFFF' }
  );
  const clubSub = [summary.athleteName.toUpperCase(), summary.locationLabel.split(',')[0].toUpperCase()]
    .filter(Boolean)
    .join(' · ');
  drawFittedText(ctx, clubSub, 88, 594, W - 176, {
    weight: 600,
    sizePx: 36,
    minSizePx: 22,
    family: MONO_FONT,
    color: 'rgba(255,255,255,0.92)',
  });

  // 52-week dot-matrix ribbon (26 cols × 2 rows × 2 = 26 cols × 2 rows showing 52 weeks cleanly)
  const dCols = 26;
  const dGap = 54;
  const dStartX = (W - (dCols - 1) * dGap) / 2;
  const dStartY = 860;
  for (let i = 0; i < 52; i++) {
    const col = i % dCols;
    const row = Math.floor(i / dCols);
    const cx = dStartX + col * dGap;
    const cy = dStartY + row * 56;
    const item = summary.weeklyCells52[i] || { tier: 0, hasOfficialRace: false };
    if (item.hasOfficialRace) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#B83A24';
      ctx.fillRect(-13, -13, 26, 26);
      ctx.restore();
    } else {
      ctx.fillStyle = MOSAIC_COLORS_LIGHT[item.tier];
      ctx.beginPath();
      ctx.arc(cx, cy, item.tier === 0 ? 11 : 13, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bold breakthrough spotlight
  const spotHeadline = summary.heroPr
    ? `${summary.heroPr.label} ${summary.heroPr.displayTime}`
    : `${summary.runCount} ${summary.runCount === 1 ? 'RUN' : 'RUNS'} · ${summary.avgPaceLabel}`;
  const spotBadge = summary.heroPr?.deltaLabel || summary.earnedPersonaBadge || null;

  const hW = drawFittedText(ctx, spotHeadline, 88, 1296, spotBadge ? 980 : W - 176, {
    weight: 800,
    sizePx: 146,
    minSizePx: 72,
    family: DISPLAY_FONT,
    color: '#121413',
  });
  if (spotBadge) {
    const bx = Math.min(W - 88 - 280, 128 + hW);
    const bw = Math.min(W - 88 - bx, Math.max(240, spotBadge.length * 18 + 56));
    if (bw >= 180) {
      ctx.fillStyle = '#1E4D36';
      drawRoundRectPath(ctx, bx, 1210, bw, 84, 42);
      ctx.fill();
      drawFittedText(ctx, spotBadge, bx + bw / 2, 1264, bw - 36, {
        weight: 700,
        sizePx: 28,
        minSizePx: 18,
        family: MONO_FONT,
        color: '#FFFFFF',
        align: 'center',
      });
    }
  }

  // Up to 3 high-contrast highlight pills
  const pills = summary.nonZeroHighlights.slice(0, 3);
  let px = 88;
  pills.forEach((p, idx) => {
    ctx.font = `700 34px ${MONO_FONT}`;
    const pw = Math.min(460, ctx.measureText(p.shortPill).width + 72);
    const py = 1430;
    if (idx === 1) {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#121413';
      ctx.lineWidth = 3.5;
      drawRoundRectPath(ctx, px, py, pw, 84, 42);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#121413';
    } else {
      ctx.fillStyle = '#121413';
      drawRoundRectPath(ctx, px, py, pw, 84, 42);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
    }
    drawFittedText(ctx, p.shortPill, px + pw / 2, py + 53, pw - 40, {
      weight: 700,
      sizePx: 28,
      minSizePx: 18,
      family: MONO_FONT,
      color: idx === 1 ? '#121413' : '#FFFFFF',
      align: 'center',
    });
    px += pw + 26;
  });

  ctx.strokeStyle = '#CFC9BC';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(88, 1756);
  ctx.lineTo(W - 88, 1756);
  ctx.stroke();

  drawBrandFooterLockup(
    ctx,
    88,
    1874,
    W - 176,
    'LIGHT',
    opts.includeIgTag,
    opts.includeIgTag
      ? `SHARE STUDIO · ${MEETREADY_INSTAGRAM_HANDLE}`
      : `SHARE STUDIO · ${summary.periodShortTag}`
  );
  drawMicroGrain(ctx, W, H, 0.022);
}

// ── 5. 9:16 YEAR IN SHOES CARD (1080×1920) ──────────────────────────────────

export function renderShoeRotationCard(
  canvas: HTMLCanvasElement,
  shoes: ShoeIntelligenceRow[],
  summary: CuratedShareSummary,
  opts: { includeIgTag: boolean }
): void {
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#121413';
  ctx.fillRect(0, 0, W, H);

  drawVelocityChevronMark(ctx, 76, 86, 56, '#F6F3EC', '#D8FF2A');
  ctx.fillStyle = '#F6F3EC';
  ctx.font = `800 38px ${SANS_FONT}`;
  ctx.fillText('MeetReady', 148, 128);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#A39E93';
  ctx.font = `600 30px ${MONO_FONT}`;
  ctx.fillText(summary.periodShortTag, W - 76, 126);
  ctx.textAlign = 'left';

  const unitFactor = summary.distanceUnit === 'km' ? 1000 : 1609.344;
  const totalShoeM = shoes.reduce((s, r) => s + r.distanceMeters, 0);
  const totalDisp = Math.round((totalShoeM > 0 ? totalShoeM : summary.totalDistanceMeters) / unitFactor).toLocaleString();

  drawFittedText(
    ctx,
    `${shoes.length} ${shoes.length === 1 ? 'PAIR' : 'PAIRS'}`,
    76,
    400,
    W - 152,
    { weight: 800, sizePx: 148, minSizePx: 88, family: DISPLAY_FONT, color: '#FFFFFF' }
  );
  drawFittedText(
    ctx,
    `${totalDisp} ${summary.unitUpper}`,
    76,
    540,
    W - 152,
    { weight: 800, sizePx: 148, minSizePx: 88, family: DISPLAY_FONT, color: '#D8FF2A' }
  );

  const barColors = ['#F6F3EC', '#B83A24', '#D8FF2A', '#1E4D36', '#0D9488'];
  const shown = shoes.slice(0, 5);
  const maxD = Math.max(1, ...shown.map((s) => s.distanceMeters));
  const barTop = 690;
  const maxBarW = W - 152;
  shown.forEach((shoe, idx) => {
    const y = barTop + idx * 172;
    const miStr = Math.round(shoe.distanceMeters / unitFactor).toLocaleString();
    drawFittedText(
      ctx,
      `${shoe.name.toUpperCase()} · ${miStr} ${summary.unitUpper}`,
      76,
      y,
      W - 152,
      { weight: 600, sizePx: 30, minSizePx: 20, family: MONO_FONT, color: '#D6D1C7' }
    );
    const barW = Math.max(48, (shoe.distanceMeters / maxD) * maxBarW);
    ctx.fillStyle = barColors[idx % barColors.length];
    drawRoundRectPath(ctx, 76, y + 26, barW, 82, 8);
    ctx.fill();
  });

  const fastest = shoes.find((s) => s.isFastestPair);
  if (fastest) {
    drawFittedText(
      ctx,
      `FASTEST PAIR: ${fastest.name.toUpperCase()} (${fastest.efficiencyNote.split(' at')[0].toUpperCase()})`,
      76,
      1742,
      W - 152,
      { weight: 600, sizePx: 26, minSizePx: 18, family: MONO_FONT, color: '#D8FF2A' }
    );
  }
  drawBrandFooterLockup(ctx, 76, 1850, W - 152, 'DARK', opts.includeIgTag);
  drawMicroGrain(ctx, W, H, 0.03);
}

// ── 6. 9:16 BADGE UNLOCKED CARD (1080×1920) ──────────────────────────────────

export function renderBadgeUnlockedCard(
  canvas: HTMLCanvasElement,
  badge: CraftBadgeEvaluation,
  summary: CuratedShareSummary,
  opts: {
    includeIgTag: boolean;
    customCaption?: string;
    officialResultsUrl?: string;
    raceNameOverride?: string;
  }
): void {
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const tier = badge.tier && badge.tier >= 1 ? badge.tier : 1;
  const isObsidian = tier === 5;
  const catLabel = (SHARE_BADGE_CATEGORY_LABELS[badge.def.category] || 'Badge').toUpperCase();
  const tierLabel = SHARE_BADGE_TIER_LABELS[tier] || 'Base';

  ctx.fillStyle = '#F6F3EC';
  ctx.fillRect(0, 0, W, H);

  if (isObsidian) {
    ctx.fillStyle = '#121413';
    ctx.fillRect(0, 0, W, 24);
    ctx.fillStyle = '#D8FF2A';
    ctx.fillRect(0, 24, W, 8);
  } else {
    ctx.fillStyle = badge.def.accentHex || '#B83A24';
    ctx.fillRect(0, 0, W, 26);
  }

  // Bold readable top eyebrow (NO level call-out on Base / Tier 1!)
  const eyebrow = badge.def.hidden
    ? `HIDDEN BADGE${tier >= 2 ? ` · LEVEL ${tier} ${tierLabel.toUpperCase()}` : ''}`
    : tier >= 2
      ? `${catLabel} · LEVEL ${tier} ${tierLabel.toUpperCase()}`
      : catLabel;
  drawFittedText(ctx, eyebrow, W / 2, 134, W - 120, {
    weight: 700,
    sizePx: 40,
    minSizePx: 28,
    family: MONO_FONT,
    color: '#3A3832',
    align: 'center',
  });

  // Large haute-horlogerie evolved emblem centerpiece
  drawAtelierBadgeEmblemToCanvas(ctx, W / 2, 470, 215, badge);

  // Massive Display Badge Name
  drawFittedText(ctx, badge.def.name.toUpperCase(), W / 2, 858, W - 96, {
    weight: 800,
    sizePx: 164,
    minSizePx: 78,
    family: DISPLAY_FONT,
    color: '#121413',
    align: 'center',
  });

  // Split Hero Metric & Plain-Language Sub-Metric
  const rawMetric = (badge.metricHighlight || badge.evidenceSummary || '')
    .replace(/\bWMA\b/g, 'AGE-GRADED')
    .trim();
  const metricParts = rawMetric.split('·').map((s) => s.trim()).filter(Boolean);
  let cursorY = 980;

  if (metricParts.length >= 1 && /\d/.test(metricParts[0])) {
    drawFittedText(ctx, metricParts[0].toUpperCase(), W / 2, 1020, W - 104, {
      weight: 800,
      sizePx: 136,
      minSizePx: 66,
      family: DISPLAY_FONT,
      color: '#1E4D36',
      align: 'center',
    });
    const subBits = metricParts.slice(1);
    if (badge.repeatCount && badge.repeatCount > 1 && !rawMetric.includes('×')) {
      subBits.push(`${badge.repeatCount}×`);
    }
    if (subBits.length > 0) {
      drawFittedText(ctx, subBits.join(' · ').toUpperCase(), W / 2, 1106, W - 110, {
        weight: 700,
        sizePx: 44,
        minSizePx: 30,
        family: MONO_FONT,
        color: '#2C2A26',
        align: 'center',
      });
      cursorY = 1176;
    } else {
      cursorY = 1110;
    }
  } else {
    drawFittedText(ctx, badge.def.criteriaShort, W / 2, 968, W - 110, {
      weight: 600,
      sizePx: 50,
      minSizePx: 34,
      family: SANS_FONT,
      color: '#2C2A26',
      align: 'center',
    });
    cursorY = 1054;
  }

  // Prominent Race Name (+ Official Place Finish)
  const raceName = (opts.raceNameOverride || badge.raceName || '').trim();
  if (raceName) {
    const raceLine = badge.officialPlaceFinish
      ? `${raceName.toUpperCase()} · ${badge.officialPlaceFinish.toUpperCase()}`
      : raceName.toUpperCase();
    drawFittedText(ctx, raceLine, W / 2, cursorY + 46, W - 110, {
      weight: 800,
      sizePx: 46,
      minSizePx: 30,
      family: SANS_FONT,
      color: '#B83A24',
      align: 'center',
    });
    cursorY += 116;
  } else {
    cursorY += 24;
  }

  // Custom Athlete Caption (up to 2 wrapped, generously legible lines)
  const customCap = (opts.customCaption || '').trim();
  if (customCap) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2C2A26';
    ctx.font = `600 42px ${SANS_FONT}`;
    const lines = wrapCanvasText(ctx, `“${customCap}”`, W - 140, 2);
    lines.forEach((line, idx) => {
      ctx.fillText(line, W / 2, cursorY + 34 + idx * 54);
    });
    cursorY += lines.length * 54 + 44;
  }

  // Bold Athlete & Date Line
  const dateDisplay = badge.unlockedAtIso || new Date().toISOString().slice(0, 10);
  drawFittedText(
    ctx,
    `${summary.athleteName.toUpperCase()} · ${dateDisplay}`,
    W / 2,
    Math.min(1485, cursorY + 46),
    W - 120,
    {
      weight: 700,
      sizePx: 40,
      minSizePx: 28,
      family: MONO_FONT,
      color: '#1E4D36',
      align: 'center',
    }
  );

  // Optional Official Results Scannable QR Code + Domain Label
  const rawUrl = (opts.officialResultsUrl || badge.officialResultsUrl || '').trim();
  let parsedDomain = '';
  if (/^https:\/\//i.test(rawUrl)) {
    try {
      parsedDomain = new URL(rawUrl).hostname.replace(/^www\./i, '');
    } catch {
      parsedDomain = '';
    }
  }
  if (parsedDomain) {
    const matrix = generateQrMatrix(rawUrl.length <= 120 ? rawUrl : `https://${parsedDomain}`);
    if (matrix.length > 0) {
      const qrPx = 152;
      const boxX = 88;
      const boxY = 1548;
      ctx.fillStyle = '#FFFFFF';
      drawRoundRectPath(ctx, boxX, boxY, qrPx + 24, qrPx + 24, 14);
      ctx.fill();
      ctx.strokeStyle = '#CFC9BC';
      ctx.lineWidth = 2;
      ctx.stroke();
      const mod = qrPx / matrix.length;
      ctx.fillStyle = '#121413';
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (matrix[r][c]) {
            ctx.fillRect(boxX + 12 + c * mod, boxY + 12 + r * mod, Math.ceil(mod), Math.ceil(mod));
          }
        }
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = '#57544D';
      ctx.font = `700 30px ${MONO_FONT}`;
      ctx.fillText('OFFICIAL RESULTS · SCAN QR', boxX + qrPx + 54, boxY + 72);
      drawFittedText(ctx, parsedDomain, boxX + qrPx + 54, boxY + 128, W - (boxX + qrPx + 142), {
        weight: 800,
        sizePx: 42,
        minSizePx: 28,
        family: SANS_FONT,
        color: '#121413',
      });
    }
  }

  ctx.textAlign = 'left';
  ctx.strokeStyle = '#CFC9BC';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(88, 1768);
  ctx.lineTo(W - 88, 1768);
  ctx.stroke();
  drawBrandFooterLockup(ctx, 88, 1864, W - 176, 'LIGHT', opts.includeIgTag);
  drawMicroGrain(ctx, W, H, 0.02);
}

// ── 7. 9:16 WORKOUT RECIPE CARD WITH SCANNABLE QR (1080×1920) ────────────────

export function renderWorkoutRecipeCard(
  canvas: HTMLCanvasElement,
  recipe: WorkoutRecipePreset,
  scaled: { onPaceLabel: string; floatPaceLabel: string; unitLabel: string },
  shareUrl: string,
  opts: { includeIgTag: boolean }
): void {
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#121413';
  ctx.fillRect(0, 0, W, H);

  drawVelocityChevronMark(ctx, 76, 86, 56, '#F6F3EC', '#D8FF2A');
  ctx.fillStyle = '#F6F3EC';
  ctx.font = `800 38px ${SANS_FONT}`;
  ctx.fillText('MeetReady', 148, 128);

  const titleWords = recipe.title.split('·')[0].trim().toUpperCase().split(/\s+/);
  drawFittedText(ctx, titleWords.slice(0, 2).join(' '), 76, 480, W - 152, {
    weight: 800,
    sizePx: 148,
    minSizePx: 78,
    family: DISPLAY_FONT,
    color: '#FFFFFF',
  });
  if (titleWords.length > 2) {
    drawFittedText(ctx, titleWords.slice(2).join(' '), 76, 610, W - 152, {
      weight: 800,
      sizePx: 120,
      minSizePx: 68,
      family: DISPLAY_FONT,
      color: '#D8FF2A',
    });
  }

  // Stepped zone silhouette
  const chartTop = 760;
  const chartH = 380;
  const chartW = W - 152;
  const totSecs = Math.max(1, recipe.blocks.reduce((s, b) => s + b.secs, 0));
  let bx = 76;
  recipe.blocks.forEach((b) => {
    const bw = Math.max(8, (b.secs / totSecs) * chartW - 5);
    const bh = b.isWork ? chartH * (b.zone >= 5 ? 0.96 : 0.78) : chartH * 0.34;
    ctx.fillStyle = b.isWork ? '#D8FF2A' : '#B83A24';
    drawRoundRectPath(ctx, bx, chartTop + chartH - bh, bw, bh, 5);
    ctx.fill();
    bx += bw + 5;
  });

  drawFittedText(ctx, recipe.repLine, 76, 1246, W - 152, {
    weight: 700,
    sizePx: 40,
    minSizePx: 24,
    family: MONO_FONT,
    color: '#F6F3EC',
  });
  ctx.fillStyle = '#A39E93';
  ctx.font = `600 32px ${MONO_FONT}`;
  ctx.fillText(
    `ON ${scaled.onPaceLabel}${scaled.unitLabel} · FLOAT ${scaled.floatPaceLabel}${scaled.unitLabel}`,
    76,
    1320
  );

  // Scannable QR Code bottom-right
  const qrTarget = shareUrl.length <= 106 ? shareUrl : `https://meetready.app/w/${recipe.slug}`;
  const matrix = generateQrMatrix(qrTarget);
  if (matrix.length > 0) {
    const qrPx = 220;
    const mod = qrPx / matrix.length;
    const qx = W - 76 - qrPx - 20;
    const qy = 1560;
    ctx.fillStyle = '#FFFFFF';
    drawRoundRectPath(ctx, qx - 16, qy - 16, qrPx + 32, qrPx + 32, 12);
    ctx.fill();
    ctx.fillStyle = '#121413';
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (matrix[r][c]) {
          ctx.fillRect(qx + c * mod, qy + r * mod, Math.ceil(mod), Math.ceil(mod));
        }
      }
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#D6D1C7';
    ctx.font = `600 34px ${MONO_FONT}`;
    ctx.fillText('Scan to scale', qx - 36, qy + 88);
    ctx.fillText('to your pace', qx - 36, qy + 126);
    ctx.textAlign = 'left';
  }

  if (opts.includeIgTag) {
    ctx.fillStyle = '#A39E93';
    ctx.font = `600 34px ${MONO_FONT}`;
    ctx.fillText(MEETREADY_INSTAGRAM_HANDLE, 76, 1790);
  }
  drawMicroGrain(ctx, W, H, 0.03);
}

// ── 8. 9:16 BRANDED TEAM MEET RECAP & WEEKLY PR CARD (1080×1920) ────────────

export interface TeamHighlightShareItem {
  mark: string;
  eventLabel: string;
  athleteName: string;
  subline?: string;
  tier?: 1 | 2 | 3 | 4 | 5;
}

export interface TeamHighlightCardParams {
  teamName: string;
  schoolMonogram?: string;
  accentHex?: string;
  eventTitle: string;
  dateLabel?: string;
  headline?: string;
  highlights: TeamHighlightShareItem[];
  customCaption?: string;
  officialResultsUrl?: string;
  ferpaPhotoSafeCount?: number;
  includeIgTag?: boolean;
}

export function renderTeamHighlightCard(
  canvas: HTMLCanvasElement,
  params: TeamHighlightCardParams
): void {
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const accent = params.accentHex || '#B83A24';
  const rows = params.highlights.slice(0, 4);

  // Stadium Chalk paper ground
  ctx.fillStyle = '#F6F3EC';
  ctx.fillRect(0, 0, W, H);

  // School accent bar
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 26);

  // School monogram crest + Team Name
  const monogram = (params.schoolMonogram || params.teamName.slice(0, 2) || 'MR')
    .trim()
    .slice(0, 3)
    .toUpperCase();
  ctx.fillStyle = accent;
  drawRoundRectPath(ctx, 84, 80, 68, 68, 12);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 30px ${SANS_FONT}`;
  ctx.fillText(monogram, 118, 125);

  ctx.textAlign = 'left';
  drawFittedText(ctx, params.teamName.toUpperCase(), 174, 127, W - 260, {
    weight: 800,
    sizePx: 38,
    minSizePx: 26,
    family: SANS_FONT,
    color: '#121413',
  });

  // Event / Week eyebrow
  const eyebrow = params.dateLabel
    ? `${params.eventTitle.toUpperCase()} · ${params.dateLabel.toUpperCase()}`
    : params.eventTitle.toUpperCase();
  drawFittedText(ctx, eyebrow, 84, 214, W - 168, {
    weight: 700,
    sizePx: 32,
    minSizePx: 22,
    family: MONO_FONT,
    color: accent,
  });

  // Massive Display Headline
  const headlineText = (
    params.headline ||
    `MEET HIGHLIGHTS · ${rows.length} NEW ${rows.length === 1 ? 'PR' : 'PRS'}`
  ).toUpperCase();
  drawFittedText(ctx, headlineText, 84, 342, W - 168, {
    weight: 800,
    sizePx: 118,
    minSizePx: 64,
    family: DISPLAY_FONT,
    color: '#121413',
  });

  // Top thick editorial rule
  ctx.strokeStyle = '#121413';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(84, 386);
  ctx.lineTo(W - 84, 386);
  ctx.stroke();

  // Up to 4 Oversized PR Rows w/ Haute Horlogerie Metallic Shields
  const rowGap = rows.length <= 2 ? 270 : rows.length === 3 ? 235 : 210;
  let ry = 426;
  rows.forEach((item, idx) => {
    const rowMidY = ry + rowGap / 2 - 12;
    const fakeBadge = {
      def: {
        emblemKind: 'TROPHY_PR',
        accentHex: idx === 0 ? accent : '#1E4D36',
      },
      tier: item.tier || (idx === 0 ? 3 : idx === 1 ? 2 : 1),
    } as CraftBadgeEvaluation;
    drawAtelierBadgeEmblemToCanvas(ctx, 150, rowMidY, 54, fakeBadge);

    drawFittedText(ctx, item.mark, 238, rowMidY + 8, W - 326, {
      weight: 800,
      sizePx: 108,
      minSizePx: 60,
      family: DISPLAY_FONT,
      color: idx === 0 ? '#1E4D36' : '#121413',
    });

    const meta = [item.athleteName.toUpperCase(), item.eventLabel.toUpperCase(), item.subline]
      .filter(Boolean)
      .join(' · ');
    drawFittedText(ctx, meta, 238, rowMidY + 60, W - 326, {
      weight: 700,
      sizePx: 34,
      minSizePx: 24,
      family: SANS_FONT,
      color: '#3A3832',
    });

    if (idx < rows.length - 1) {
      ctx.strokeStyle = '#CFC9BC';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(84, ry + rowGap - 14);
      ctx.lineTo(W - 84, ry + rowGap - 14);
      ctx.stroke();
    }
    ry += rowGap;
  });

  // Optional Coach Caption
  const caption = (params.customCaption || '').trim();
  if (caption) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#2C2A26';
    ctx.font = `600 38px ${SANS_FONT}`;
    const lines = wrapCanvasText(ctx, `“${caption}”`, W - 168, 2);
    lines.forEach((line, idx) => {
      ctx.fillText(line, 84, Math.min(1440, ry + 54) + idx * 48);
    });
  }

  // Bottom Metadata Strip: Optional Results QR + FERPA Photo-Safe Pill
  const rawUrl = (params.officialResultsUrl || '').trim();
  let parsedDomain = '';
  if (/^https:\/\//i.test(rawUrl)) {
    try {
      parsedDomain = new URL(rawUrl).hostname.replace(/^www\./i, '');
    } catch {
      parsedDomain = '';
    }
  }

  const stripY = 1524;
  if (parsedDomain) {
    const matrix = generateQrMatrix(rawUrl.length <= 120 ? rawUrl : `https://${parsedDomain}`);
    if (matrix.length > 0) {
      const qrPx = 148;
      ctx.fillStyle = '#FFFFFF';
      drawRoundRectPath(ctx, 84, stripY, qrPx + 24, qrPx + 24, 14);
      ctx.fill();
      ctx.strokeStyle = '#CFC9BC';
      ctx.lineWidth = 2;
      ctx.stroke();
      const mod = qrPx / matrix.length;
      ctx.fillStyle = '#121413';
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (matrix[r][c]) {
            ctx.fillRect(96 + c * mod, stripY + 12 + r * mod, Math.ceil(mod), Math.ceil(mod));
          }
        }
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = '#57544D';
      ctx.font = `700 26px ${MONO_FONT}`;
      ctx.fillText('OFFICIAL MEET RESULTS · SCAN QR', 290, stripY + 56);
      drawFittedText(ctx, parsedDomain, 290, stripY + 106, W - 380, {
        weight: 800,
        sizePx: 38,
        minSizePx: 26,
        family: SANS_FONT,
        color: '#121413',
      });
    }
  }

  // FERPA Photo-Safe Verified Pill
  const pillX = parsedDomain ? 290 : 84;
  const pillY = parsedDomain ? stripY + 128 : stripY + 58;
  ctx.fillStyle = '#E4EFE9';
  drawRoundRectPath(ctx, pillX, pillY, 440, 44, 22);
  ctx.fill();
  ctx.strokeStyle = '#A9CBB8';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#1E4D36';
  ctx.font = `700 24px ${MONO_FONT}`;
  ctx.fillText('✓ FERPA PHOTO-SAFE VERIFIED', pillX + 24, pillY + 30);

  // Footer
  ctx.textAlign = 'left';
  ctx.strokeStyle = '#CFC9BC';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(84, 1768);
  ctx.lineTo(W - 84, 1768);
  ctx.stroke();
  drawBrandFooterLockup(ctx, 84, 1864, W - 168, 'LIGHT', params.includeIgTag !== false);
  drawMicroGrain(ctx, W, H, 0.02);
}
