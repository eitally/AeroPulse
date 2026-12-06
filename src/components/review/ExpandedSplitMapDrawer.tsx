import React, { useMemo, useState } from 'react';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import { decodeGooglePolylineClient } from '../../utils/telemetryStorage';
import type {
  ComputedActivitySplit,
  HeadToHeadComparisonResult,
} from '../../physiology/workoutReviewAndProgressEngine';
import { formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';

export type MapColorOverlay = 'PACE' | 'POWER' | 'HR' | 'GRADE';

export interface ExpandedSplitMapDrawerProps {
  activity: UnifiedActivity;
  splits: ComputedActivitySplit[];
  distanceUnit: DistanceUnit;
  comparison?: HeadToHeadComparisonResult | null;
  scrubFrac?: number | null;
  onScrubFracChange?: (frac: number | null) => void;
  pinnedFrac?: number | null;
  onPinnedFracChange?: (frac: number | null) => void;
  selectedSplitIdx?: number | null;
  onSelectSplit?: (split: ComputedActivitySplit | null) => void;
  onClose?: () => void;
}

interface ProjectedPoint {
  x: number;
  y: number;
  frac: number;
  lat: number;
  lng: number;
}

function projectLatLngs(
  coords: [number, number][],
  width: number,
  height: number,
  pad: number
): ProjectedPoint[] {
  if (coords.length < 2) return [];
  let minLat = coords[0][0];
  let maxLat = coords[0][0];
  let minLng = coords[0][1];
  let maxLng = coords[0][1];
  for (const [lat, lng] of coords) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const midLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const cosLat = Math.max(0.25, Math.cos(midLatRad));
  const rawW = Math.max(1e-5, (maxLng - minLng) * cosLat);
  const rawH = Math.max(1e-5, maxLat - minLat);
  const scale = Math.min((width - pad * 2) / rawW, (height - pad * 2) / rawH);
  const offsetX = (width - rawW * scale) / 2;
  const offsetY = (height - rawH * scale) / 2;

  return coords.map(([lat, lng], idx) => ({
    x: Number((offsetX + (lng - minLng) * cosLat * scale).toFixed(1)),
    y: Number((offsetY + (maxLat - lat) * scale).toFixed(1)),
    frac: idx / Math.max(1, coords.length - 1),
    lat,
    lng,
  }));
}

function colorForFraction(ratio01: number): string {
  if (ratio01 >= 0.8) return '#D8FF2A';
  if (ratio01 >= 0.58) return '#EA580C';
  if (ratio01 >= 0.35) return '#D97706';
  return '#0D9488';
}

function percentileBounds(vals: number[], lowPct = 0.02, highPct = 0.98): { min: number; max: number } {
  if (vals.length === 0) return { min: 0, max: 1 };
  const sorted = [...vals].sort((a, b) => a - b);
  if (sorted.length < 6) {
    return { min: sorted[0], max: sorted[sorted.length - 1] };
  }
  const lo = sorted[Math.floor(lowPct * (sorted.length - 1))];
  const hi = sorted[Math.ceil(highPct * (sorted.length - 1))];
  return { min: lo, max: Math.max(lo + 1e-4, hi) };
}

export const ExpandedSplitMapDrawer: React.FC<ExpandedSplitMapDrawerProps> = ({
  activity,
  splits,
  distanceUnit,
  comparison = null,
  scrubFrac = null,
  onScrubFracChange,
  pinnedFrac = null,
  onPinnedFracChange,
  selectedSplitIdx = null,
  onSelectSplit,
  onClose,
}) => {
  const [overlay, setOverlay] = useState<MapColorOverlay>('PACE');

  const routeA = useMemo<[number, number][]>(() => {
    if (Array.isArray(activity.streams?.latlng) && activity.streams.latlng.length >= 2) {
      return activity.streams.latlng;
    }
    if (Array.isArray(activity.routeLatLngs) && activity.routeLatLngs.length >= 2) {
      return activity.routeLatLngs;
    }
    return decodeGooglePolylineClient(activity.summaryPolyline) || [];
  }, [activity]);

  const routeB = useMemo<[number, number][]>(() => {
    if (!comparison) return [];
    const b = comparison.actB;
    if (Array.isArray(b.streams?.latlng) && b.streams.latlng.length >= 2) {
      return b.streams.latlng;
    }
    if (Array.isArray(b.routeLatLngs) && b.routeLatLngs.length >= 2) {
      return b.routeLatLngs;
    }
    return decodeGooglePolylineClient(b.summaryPolyline) || [];
  }, [comparison]);

  const W = 580;
  const H = 280;
  const PAD = 24;

  const projectedA = useMemo(() => projectLatLngs(routeA, W, H, PAD), [routeA]);
  const projectedB = useMemo(() => projectLatLngs(routeB, W, H, PAD), [routeB]);

  const selectedSplit = selectedSplitIdx != null ? splits[selectedSplitIdx] || null : null;

  // Compute zoom viewBox around selected split when active
  const activeViewBox = useMemo(() => {
    if (!selectedSplit || projectedA.length < 4) {
      return { x: 0, y: 0, w: W, h: H, zoomed: false };
    }
    const pts = projectedA.filter(
      (pt) => pt.frac >= selectedSplit.startFrac && pt.frac <= selectedSplit.endFrac
    );
    if (pts.length < 2) return { x: 0, y: 0, w: W, h: H, zoomed: false };
    let minX = pts[0].x;
    let maxX = pts[0].x;
    let minY = pts[0].y;
    let maxY = pts[0].y;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const spanX = Math.max(85, maxX - minX + 72);
    const spanY = Math.max(48, maxY - minY + 48);
    const aspect = W / H;
    let vw = spanX;
    let vh = spanX / aspect;
    if (vh < spanY) {
      vh = spanY;
      vw = spanY * aspect;
    }
    vw = Math.min(W, vw);
    vh = Math.min(H, vh);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const vx = Math.max(0, Math.min(W - vw, cx - vw / 2));
    const vy = Math.max(0, Math.min(H - vh, cy - vh / 2));
    return {
      x: Number(vx.toFixed(1)),
      y: Number(vy.toFixed(1)),
      w: Number(vw.toFixed(1)),
      h: Number(vh.toFixed(1)),
      zoomed: true,
    };
  }, [selectedSplit, projectedA]);

  const coloredSegments = useMemo(() => {
    if (projectedA.length < 2) return [];
    const count = Math.min(28, projectedA.length - 1);
    const s = activity.streams;
    const vals: Array<number | null> = [];

    for (let i = 0; i < count; i++) {
      const fMid = (i + 0.5) / count;
      const stIdx = s?.time ? Math.min(s.time.length - 1, Math.floor(fMid * s.time.length)) : 0;
      let val: number | null = null;
      if (overlay === 'PACE' && s?.velocitySmooth?.[stIdx] != null) {
        const vel = s.velocitySmooth[stIdx] as number;
        // Filter out stopped GPS pauses (<= 0.6 m/s) from color normalization range
        val = vel > 0.6 ? vel : null;
      } else if (overlay === 'POWER' && s?.watts?.[stIdx] != null) {
        val = (s.watts[stIdx] as number) > 0 ? (s.watts[stIdx] as number) : null;
      } else if (overlay === 'HR' && s?.heartrate?.[stIdx] != null) {
        val = (s.heartrate[stIdx] as number) > 40 ? (s.heartrate[stIdx] as number) : null;
      } else if (overlay === 'GRADE' && s?.altitude && s.altitude.length > 2) {
        const iNext = Math.min(s.altitude.length - 1, stIdx + 2);
        val = (s.altitude[iNext] || 0) - (s.altitude[stIdx] || 0);
      } else if (splits.length > 0) {
        const sp = splits[Math.min(splits.length - 1, Math.floor(fMid * splits.length))];
        val =
          overlay === 'HR'
            ? sp.avgHr || 150
            : sp.avgPower || (sp.paceSecsPerKm ? 1000 / sp.paceSecsPerKm : 3);
      }
      vals.push(val);
    }

    const validMoving = vals.filter((v): v is number => v != null && Number.isFinite(v));
    const { min: minV, max: maxV } = percentileBounds(validMoving, 0.02, 0.98);
    const span = Math.max(1e-4, maxV - minV);

    const out: Array<{ d: string; color: string; startFrac: number; endFrac: number }> = [];
    for (let i = 0; i < count; i++) {
      const p0 = Math.floor((i / count) * (projectedA.length - 1));
      const p1 = Math.min(
        projectedA.length - 1,
        Math.ceil(((i + 1) / count) * (projectedA.length - 1))
      );
      const slice = projectedA.slice(p0, p1 + 1);
      if (slice.length < 2) continue;
      const v = vals[i];
      const ratio = v == null ? 0 : Math.max(0, Math.min(1, (v - minV) / span));
      out.push({
        d: slice.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x},${pt.y}`).join(' '),
        color: colorForFraction(ratio),
        startFrac: i / count,
        endFrac: (i + 1) / count,
      });
    }
    return out;
  }, [projectedA, activity.streams, splits, overlay]);

  const splitPins = useMemo(() => {
    if (projectedA.length < 2 || splits.length === 0) return [];
    return splits.slice(0, Math.min(splits.length, 15)).map((sp) => {
      const pIdx = Math.min(
        projectedA.length - 1,
        Math.max(0, Math.round(sp.endFrac * (projectedA.length - 1)))
      );
      return { label: String(sp.index + 1), pt: projectedA[pIdx], split: sp };
    });
  }, [projectedA, splits]);

  const displayScrubFrac = scrubFrac ?? pinnedFrac;

  const beaconPt = useMemo(() => {
    if (projectedA.length < 2 || displayScrubFrac == null) return null;
    const idx = Math.min(
      projectedA.length - 1,
      Math.max(0, Math.round(displayScrubFrac * (projectedA.length - 1)))
    );
    return projectedA[idx];
  }, [projectedA, displayScrubFrac]);

  const beaconPtB = useMemo(() => {
    if (!comparison || projectedB.length < 2 || displayScrubFrac == null) return null;
    const idx = Math.min(
      projectedB.length - 1,
      Math.max(0, Math.round(displayScrubFrac * (projectedB.length - 1)))
    );
    return projectedB[idx];
  }, [comparison, projectedB, displayScrubFrac]);

  const hasPower =
    Boolean(activity.avgPower) ||
    Boolean(activity.streams?.watts?.some((w) => w != null && w > 0));

  const handleSvgPointer = (clientX: number, clientY: number, rect: DOMRect, pinPoint = false) => {
    if (projectedA.length < 2 || !onScrubFracChange) return;
    const svgX = activeViewBox.x + ((clientX - rect.left) / Math.max(1, rect.width)) * activeViewBox.w;
    const svgY = activeViewBox.y + ((clientY - rect.top) / Math.max(1, rect.height)) * activeViewBox.h;
    let bestFrac = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    const step = projectedA.length > 250 ? Math.floor(projectedA.length / 200) : 1;
    for (let i = 0; i < projectedA.length; i += step) {
      const pt = projectedA[i];
      const d = Math.hypot(svgX - pt.x, svgY - pt.y);
      if (d < bestDist) {
        bestDist = d;
        bestFrac = pt.frac;
      }
    }
    if (bestDist <= 42) {
      onScrubFracChange(bestFrac);
      if (pinPoint) onPinnedFracChange?.(bestFrac);
    }
  };

  return (
    <div
      data-testid="expanded-split-map-drawer"
      className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-3 space-y-2.5"
    >
      {/* Adaptive Editorial Outer Chrome */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
        <div role="tablist" aria-label="Route color channel" className="mr-tab-rail">
          {(['PACE', 'POWER', 'HR', 'GRADE'] as const)
            .filter((k) => k !== 'POWER' || hasPower)
            .map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={overlay === k}
                data-testid={`map-overlay-${k.toLowerCase()}`}
                onClick={() => setOverlay(k)}
                className={`mr-tab-item min-h-[44px] sm:min-h-[30px] text-xs font-mono cursor-pointer ${
                  overlay === k
                    ? 'mr-tab-item-active'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                {k === 'HR' ? 'HR' : k[0] + k.slice(1).toLowerCase()}
              </button>
            ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark tabular-nums">
            {formatDistance(activity.distanceMeters, distanceUnit, 2)} ·{' '}
            {formatStopwatch(activity.movingTimeSecs)}
          </span>
          {activeViewBox.zoomed && onSelectSplit && (
            <button
              type="button"
              data-testid="reset-map-zoom-btn"
              onClick={() => onSelectSplit(null)}
              className="min-h-[44px] sm:min-h-[30px] px-2.5 py-1 border border-[#B83A24]/45 text-[11px] font-mono font-bold ap-text-brand cursor-pointer hover:bg-[#B83A24]/10"
            >
              Reset Map Zoom
            </button>
          )}
          {onClose && (
            <button
              type="button"
              data-testid="close-expanded-map-btn"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[32px] px-2.5 py-1 border border-[var(--ap-card-border)] text-xs font-bold text-ap-ink dark:text-ap-chalk hover:border-ap-ink/40 cursor-pointer"
            >
              Collapse Map
            </button>
          )}
        </div>
      </div>

      {projectedA.length < 2 ? (
        <div className="p-4 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
          No GPS coordinates stored for this activity.
        </div>
      ) : (
        <div className="space-y-2">
          {/* Canonical Track Asphalt #121413 Route Stage */}
          <div className="relative bg-[#121413] border border-white/15 overflow-hidden touch-none">
            {projectedB.length >= 2 && (
              <div className="pointer-events-none absolute top-2 left-2 z-10 px-2 py-0.5 bg-[#121413]/85 border border-white/15 font-mono text-[11px] font-bold text-[#F6F3EC]">
                Solid: A · Dashed: B
              </div>
            )}
            <svg
              viewBox={`${activeViewBox.x} ${activeViewBox.y} ${activeViewBox.w} ${activeViewBox.h}`}
              className="w-full h-[220px] sm:h-[260px] block cursor-crosshair select-none"
              aria-label="Split Map View"
              onPointerMove={(e) =>
                handleSvgPointer(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect(), false)
              }
              onPointerDown={(e) =>
                handleSvgPointer(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect(), true)
              }
              onPointerLeave={() => onScrubFracChange?.(pinnedFrac ?? null)}
            >
              <path
                d={`M0 70 H${W} M0 140 H${W} M0 210 H${W} M145 0 V${H} M290 0 V${H} M435 0 V${H}`}
                stroke="rgba(246,243,236,0.06)"
                strokeWidth="1"
              />

              {/* Compare B Route Overlay */}
              {projectedB.length >= 2 && (
                <path
                  d={projectedB.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x},${pt.y}`).join(' ')}
                  fill="none"
                  stroke="#94A3B8"
                  strokeOpacity="0.52"
                  strokeWidth="2.4"
                  strokeDasharray="5 4"
                />
              )}

              {/* Color-Coded Activity A Route Segments */}
              {coloredSegments.map((seg, idx) => {
                const matchesSelected =
                  selectedSplit &&
                  seg.endFrac >= selectedSplit.startFrac &&
                  seg.startFrac <= selectedSplit.endFrac;
                const dimmed = Boolean(selectedSplit && !matchesSelected);
                return (
                  <path
                    key={idx}
                    d={seg.d}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={matchesSelected ? 6.5 : 4.2}
                    strokeLinecap="round"
                    strokeOpacity={dimmed ? 0.3 : 0.96}
                  />
                );
              })}

              {/* Mile / Km Split Markers (with stopPropagation so pin taps don't fight SVG scrub) */}
              {splitPins.slice(0, -1).map((pin) => (
                <g
                  key={pin.label}
                  className="cursor-pointer"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() =>
                    onSelectSplit?.(selectedSplitIdx === pin.split.index ? null : pin.split)
                  }
                >
                  <circle cx={pin.pt.x} cy={pin.pt.y} r="14" fill="transparent" />
                  <circle
                    cx={pin.pt.x}
                    cy={pin.pt.y}
                    r="9"
                    fill={selectedSplitIdx === pin.split.index ? '#B83A24' : '#1A1D1B'}
                    stroke="#F6F3EC"
                    strokeWidth="1.4"
                  />
                  <text
                    x={pin.pt.x}
                    y={pin.pt.y + 3.5}
                    textAnchor="middle"
                    fill="#F6F3EC"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="11"
                    fontWeight="700"
                  >
                    {pin.label}
                  </text>
                </g>
              ))}

              {/* Start (S) & Finish (F) Pins */}
              <circle
                cx={projectedA[0].x}
                cy={projectedA[0].y}
                r="9.5"
                fill="#1E4D36"
                stroke="#F6F3EC"
                strokeWidth="1.5"
              />
              <text
                x={projectedA[0].x}
                y={projectedA[0].y + 3.5}
                textAnchor="middle"
                fill="#F6F3EC"
                fontFamily="JetBrains Mono, monospace"
                fontSize="11"
                fontWeight="700"
              >
                S
              </text>

              {(() => {
                const startPt = projectedA[0];
                const rawEnd = projectedA[projectedA.length - 1];
                const tooClose = Math.hypot(rawEnd.x - startPt.x, rawEnd.y - startPt.y) < 18;
                const fx = tooClose ? Math.min(W - 14, rawEnd.x + 18) : rawEnd.x;
                const fy = tooClose ? Math.min(H - 14, rawEnd.y + 8) : rawEnd.y;
                return (
                  <>
                    <circle
                      cx={fx}
                      cy={fy}
                      r="9.5"
                      fill="#B83A24"
                      stroke="#F6F3EC"
                      strokeWidth="1.5"
                    />
                    <text
                      x={fx}
                      y={fy + 3.5}
                      textAnchor="middle"
                      fill="#F6F3EC"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="11"
                      fontWeight="700"
                    >
                      F
                    </text>
                  </>
                );
              })()}

              {/* Compare Run B Ghost Beacon */}
              {beaconPtB && (
                <circle
                  cx={beaconPtB.x}
                  cy={beaconPtB.y}
                  r="5.5"
                  fill="#94A3B8"
                  stroke="#121413"
                  strokeWidth="1.8"
                />
              )}

              {/* Active Stream Scrubber Beacon */}
              {beaconPt && (
                <circle
                  cx={beaconPt.x}
                  cy={beaconPt.y}
                  r="6.5"
                  fill="#D8FF2A"
                  stroke="#121413"
                  strokeWidth="2"
                />
              )}
            </svg>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
            <span>
              {activity.avgPaceSecsPerKm
                ? `Avg ${formatPace(activity.avgPaceSecsPerKm, distanceUnit)}`
                : ''}
              {activity.elevationGainMeters > 0
                ? ` · +${distanceUnit === 'mi' ? Math.round(activity.elevationGainMeters * 3.28084) + ' ft' : Math.round(activity.elevationGainMeters) + ' m'} climb`
                : ''}
              {projectedB.length >= 2 ? ' · Solid: A / Dashed: B' : ''}
            </span>
            <span>Hover route to sync beacon · Tap split pin to zoom</span>
          </div>
        </div>
      )}
    </div>
  );
};
