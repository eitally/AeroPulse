import type { RouteWebStyleId, RouteWebTransformConfig } from '../types';

export interface RouteWebRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ProjectedRouteWebResult {
  projected: [number, number][][];
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  count: number;
}

/**
 * Selects the densest local 3×3 neighborhood of 0.5°×0.5° grid cells so a runner who logs
 * 150 hometown runs + 2 vacation runs gets a crisp, full-frame hometown street web instead
 * of a shrunken continental map.
 */
export function selectDominantRouteCluster(polylines: [number, number][][]): [number, number][][] {
  if (polylines.length <= 2) return polylines;

  const centroids = polylines.map((poly) => {
    let sLat = 0;
    let sLng = 0;
    for (const [lat, lng] of poly) {
      sLat += lat;
      sLng += lng;
    }
    return {
      poly,
      lat: sLat / poly.length,
      lng: sLng / poly.length,
    };
  });

  const cellCounts = new Map<string, number>();
  const keyOf = (lat: number, lng: number) => `${Math.floor(lat * 2)}:${Math.floor(lng * 2)}`;
  for (const c of centroids) {
    const k = keyOf(c.lat, c.lng);
    cellCounts.set(k, (cellCounts.get(k) || 0) + 1);
  }

  let bestScore = -1;
  let bestCy = 0;
  let bestCx = 0;
  for (const key of cellCounts.keys()) {
    const [cy, cx] = key.split(':').map(Number);
    let score = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        score += cellCounts.get(`${cy + dy}:${cx + dx}`) || 0;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCy = cy;
      bestCx = cx;
    }
  }

  const clustered = centroids
    .filter((c) => {
      const cy = Math.floor(c.lat * 2);
      const cx = Math.floor(c.lng * 2);
      return Math.abs(cy - bestCy) <= 1 && Math.abs(cx - bestCx) <= 1;
    })
    .map((c) => c.poly);

  return clustered.length > 0 ? clustered : polylines;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1))));
  return sorted[idx];
}

export function projectPolylinesToRect(
  polylines: [number, number][][],
  rect: RouteWebRect,
  transform: RouteWebTransformConfig
): ProjectedRouteWebResult {
  const cluster = selectDominantRouteCluster(polylines);
  if (cluster.length === 0) {
    return {
      projected: [],
      bounds: { minLat: 0, maxLat: 0, minLng: 0, maxLng: 0 },
      count: 0,
    };
  }

  const lats: number[] = [];
  const lngs: number[] = [];
  for (const poly of cluster) {
    for (const [lat, lng] of poly) {
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        lats.push(lat);
        lngs.push(lng);
      }
    }
  }
  lats.sort((a, b) => a - b);
  lngs.sort((a, b) => a - b);

  const useTrim = lats.length >= 60;
  let minLat = useTrim ? percentile(lats, 0.02) : lats[0];
  let maxLat = useTrim ? percentile(lats, 0.98) : lats[lats.length - 1];
  let minLng = useTrim ? percentile(lngs, 0.02) : lngs[0];
  let maxLng = useTrim ? percentile(lngs, 0.98) : lngs[lngs.length - 1];

  const midLat = (minLat + maxLat) / 2;
  const cosLat = Math.max(0.25, Math.cos((midLat * Math.PI) / 180));
  const rawLatSpan = Math.max(0.004, maxLat - minLat);
  const rawLngSpan = Math.max(0.004, maxLng - minLng);

  // Subtle margin inside frame so outer routes breathe nicely
  const padFrac = 0.07;
  const availW = rect.w * (1 - padFrac * 2);
  const availH = rect.h * (1 - padFrac * 2);
  const baseScale = Math.min(availW / (rawLngSpan * cosLat), availH / rawLatSpan);

  const baseOffsetX = rect.x + (rect.w - rawLngSpan * cosLat * baseScale) / 2;
  const baseOffsetY = rect.y + (rect.h - rawLatSpan * baseScale) / 2;

  const isZoom = transform.privacyMode === 'ZOOM_CROP';
  const zoom = isZoom ? Math.max(1.15, Math.min(3.5, transform.zoomLevel || 1.75)) : 1;
  const focalPxX = rect.x + Math.max(0.05, Math.min(0.95, transform.focusX)) * rect.w;
  const focalPxY = rect.y + Math.max(0.05, Math.min(0.95, transform.focusY)) * rect.h;
  const centerPxX = rect.x + rect.w / 2;
  const centerPxY = rect.y + rect.h / 2;

  const projected: [number, number][][] = cluster.map((poly) =>
    poly.map(([lat, lng]) => {
      const bx = baseOffsetX + (lng - minLng) * cosLat * baseScale;
      const by = baseOffsetY + (maxLat - lat) * baseScale;
      if (!isZoom) return [bx, by];
      return [
        centerPxX + (bx - focalPxX) * zoom,
        centerPxY + (by - focalPxY) * zoom,
      ];
    })
  );

  return {
    projected,
    bounds: { minLat, maxLat, minLng, maxLng },
    count: cluster.length,
  };
}

function strokeProjectedPaths(
  ctx: CanvasRenderingContext2D,
  paths: [number, number][][]
): void {
  ctx.beginPath();
  for (const poly of paths) {
    if (poly.length < 2) continue;
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) {
      ctx.lineTo(poly[i][0], poly[i][1]);
    }
  }
  ctx.stroke();
}

function applyCrossBrowserBlurZone(
  ctx: CanvasRenderingContext2D,
  rect: RouteWebRect,
  transform: RouteWebTransformConfig,
  isDark: boolean,
  showInteractiveReticle: boolean
): void {
  if (typeof document === 'undefined') return;
  const bx = rect.x + Math.max(0.05, Math.min(0.95, transform.focusX)) * rect.w;
  const by = rect.y + Math.max(0.05, Math.min(0.95, transform.focusY)) * rect.h;
  const br = Math.max(24, Math.min(0.4, transform.radiusFrac || 0.16) * Math.min(rect.w, rect.h));

  const srcX = Math.max(0, Math.floor(bx - br));
  const srcY = Math.max(0, Math.floor(by - br));
  const srcW = Math.max(12, Math.min(ctx.canvas.width - srcX, Math.ceil(br * 2)));
  const srcH = Math.max(12, Math.min(ctx.canvas.height - srcY, Math.ceil(br * 2)));

  // Downscale-upscale blur works identically in Safari, WebKit, Firefox, and Chromium
  const tiny = document.createElement('canvas');
  const tW = Math.max(4, Math.round(srcW / 14));
  const tH = Math.max(4, Math.round(srcH / 14));
  tiny.width = tW;
  tiny.height = tH;
  const tCtx = tiny.getContext('2d');
  if (tCtx) {
    tCtx.imageSmoothingEnabled = true;
    tCtx.drawImage(ctx.canvas, srcX, srcY, srcW, srcH, 0, 0, tW, tH);

    // Second smoothing pass removes sharp pixel edges
    const mid = document.createElement('canvas');
    mid.width = Math.max(8, Math.round(srcW / 6));
    mid.height = Math.max(8, Math.round(srcH / 6));
    const mCtx = mid.getContext('2d');
    if (mCtx) {
      mCtx.imageSmoothingEnabled = true;
      mCtx.drawImage(tiny, 0, 0, tW, tH, 0, 0, mid.width, mid.height);
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = isDark ? '#121413' : '#F6F3EC';
    ctx.fillRect(srcX, srcY, srcW, srcH);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(mid, 0, 0, mid.width, mid.height, srcX, srcY, srcW, srcH);
    // Soft feathered privacy wash
    const grad = ctx.createRadialGradient(bx, by, br * 0.25, bx, by, br);
    grad.addColorStop(0, isDark ? 'rgba(18,20,19,0.52)' : 'rgba(246,243,236,0.55)');
    grad.addColorStop(0.75, isDark ? 'rgba(18,20,19,0.28)' : 'rgba(246,243,236,0.32)');
    grad.addColorStop(1, isDark ? 'rgba(18,20,19,0)' : 'rgba(246,243,236,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(srcX, srcY, srcW, srcH);
    ctx.restore();
  }

  if (showInteractiveReticle) {
    ctx.save();
    ctx.strokeStyle = isDark ? '#D8FF2A' : '#B83A24';
    ctx.lineWidth = Math.max(2, rect.w * 0.0022);
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? '#D8FF2A' : '#B83A24';
    ctx.fill();
    ctx.restore();
  }
}

export function drawRouteWebToCanvas(
  ctx: CanvasRenderingContext2D,
  polylines: [number, number][][],
  rect: RouteWebRect,
  style: RouteWebStyleId,
  transform: RouteWebTransformConfig,
  opts?: { showInteractiveReticle?: boolean; mini?: boolean }
): { drawnCount: number } {
  const isDark = style === 'ASPHALT_HEAT';
  const mini = Boolean(opts?.mini);
  const { projected } = projectPolylinesToRect(polylines, rect, transform);

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();

  ctx.fillStyle = isDark ? '#121413' : '#F6F3EC';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  if (projected.length === 0) {
    // Sculptural 400m track oval geometry fallback when no GPS routes exist
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const scaleBase = Math.min(rect.w, rect.h);
    const ovalW = scaleBase * 0.68;
    const ovalH = scaleBase * 0.40;
    for (let lane = 0; lane < 5; lane++) {
      const lw = ovalW - lane * (scaleBase * 0.032);
      const lh = ovalH - lane * (scaleBase * 0.032);
      const r = lh / 2;
      ctx.strokeStyle = isDark
        ? lane === 0
          ? 'rgba(216, 255, 42, 0.72)'
          : 'rgba(184, 58, 36, 0.38)'
        : lane === 0
          ? 'rgba(184, 58, 36, 0.85)'
          : 'rgba(18, 20, 19, 0.2)';
      ctx.lineWidth = lane === 0 ? Math.max(2, scaleBase * 0.005) : Math.max(1.2, scaleBase * 0.0025);
      ctx.beginPath();
      ctx.moveTo(cx - lw / 2 + r, cy - lh / 2);
      ctx.lineTo(cx + lw / 2 - r, cy - lh / 2);
      ctx.arc(cx + lw / 2 - r, cy, r, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(cx - lw / 2 + r, cy + lh / 2);
      ctx.arc(cx - lw / 2 + r, cy, r, Math.PI / 2, -Math.PI / 2);
      ctx.closePath();
      ctx.stroke();
    }
    if (!mini) {
      ctx.fillStyle = isDark ? 'rgba(214,209,199,0.55)' : 'rgba(87,84,77,0.65)';
      ctx.font = `600 ${Math.round(scaleBase * 0.02)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('NO GPS ROUTES IN PERIOD · STADIUM GEOMETRY', cx, cy + ovalH / 2 + 48);
      ctx.textAlign = 'left';
    }
    ctx.restore();
    return { drawnCount: 0 };
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pick highlight subset (longest/most recent ~30% of runs)
  const highlightStep = Math.max(1, Math.floor(projected.length / Math.max(1, Math.round(projected.length * 0.32))));
  const corePaths = projected.filter((_, idx) => idx % highlightStep === 0);
  const wScale = mini ? 0.65 : 1;

  if (isDark) {
    // Pass 1: Ambient Mondo Clay glow halo
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(184, 58, 36, 0.22)';
    ctx.lineWidth = 6.2 * wScale;
    strokeProjectedPaths(ctx, projected);

    // Pass 2: Additive corridor heat accumulation (overlapping runs glow amber/clay!)
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(224, 82, 56, 0.26)';
    ctx.lineWidth = 2.6 * wScale;
    strokeProjectedPaths(ctx, projected);

    // Pass 3: Luminous Starter Volt core arteries
    ctx.strokeStyle = 'rgba(216, 255, 42, 0.34)';
    ctx.lineWidth = 1.45 * wScale;
    strokeProjectedPaths(ctx, corePaths);
    ctx.globalCompositeOperation = 'source-over';
  } else {
    // Archival fine-line gallery print on Stadium Chalk
    ctx.strokeStyle = 'rgba(18, 20, 19, 0.30)';
    ctx.lineWidth = 1.6 * wScale;
    strokeProjectedPaths(ctx, projected);

    ctx.strokeStyle = 'rgba(184, 58, 36, 0.62)';
    ctx.lineWidth = 2.4 * wScale;
    strokeProjectedPaths(ctx, corePaths);
  }

  if (transform.privacyMode === 'BLUR_ZONE') {
    applyCrossBrowserBlurZone(ctx, rect, transform, isDark, Boolean(opts?.showInteractiveReticle));
  } else if (transform.privacyMode === 'ZOOM_CROP' && opts?.showInteractiveReticle) {
    ctx.strokeStyle = isDark ? 'rgba(216,255,42,0.55)' : 'rgba(184,58,36,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(rect.x + 1.5, rect.y + 1.5, rect.w - 3, rect.h - 3);
  }

  ctx.restore();
  return { drawnCount: projected.length };
}
