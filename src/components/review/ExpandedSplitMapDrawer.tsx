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
  // 0 = slower/easy (Teal) -> 0.5 = tempo (Ochre/Vermilion) -> 1 = fast/peak (Starter Volt)
  if (ratio01 >= 0.8) return '#D8FF2A';
  if (ratio01 >= 0.58) return '#EA580C';
  if (ratio01 >= 0.35) return '#D97706';
  return '#0D9488';
}

export const ExpandedSplitMapDrawer: React.FC<ExpandedSplitMapDrawerProps> = ({
  activity,
  splits,
  distanceUnit,
  comparison = null,
  scrubFrac = null,
  onScrubFracChange,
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

  // Bucket projectedA into colored segments matching Pace | Power | HR | Grade streams
  const coloredSegments = useMemo(() => {
    if (projectedA.length < 2) return [];
    const count = Math.min(28, projectedA.length - 1);
    const s = activity.streams;
    const vals: number[] = [];

    for (let i = 0; i < count; i++) {
      const fMid = (i + 0.5) / count;
      const stIdx = s?.time ? Math.min(s.time.length - 1, Math.floor(fMid * s.time.length)) : 0;
      let val = 0.5;
      if (overlay === 'PACE' && s?.velocitySmooth?.[stIdx]) {
        val = s.velocitySmooth[stIdx] as number;
      } else if (overlay === 'POWER' && s?.watts?.[stIdx] != null) {
        val = s.watts[stIdx] as number;
      } else if (overlay === 'HR' && s?.heartrate?.[stIdx]) {
        val = s.heartrate[stIdx] as number;
      } else if (overlay === 'GRADE' && s?.altitude && s.altitude.length > 2) {
        const iNext = Math.min(s.altitude.length - 1, stIdx + 2);
        val = (s.altitude[iNext] || 0) - (s.altitude[stIdx] || 0);
      } else if (splits.length > 0) {
        const sp = splits[Math.min(splits.length - 1, Math.floor(fMid * splits.length))];
        val = overlay === 'HR' ? sp.avgHr || 150 : sp.avgPower || (sp.paceSecsPerKm ? 1000 / sp.paceSecsPerKm : 3);
      }
      vals.push(val);
    }

    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(1e-4, maxV - minV);

    const out: Array<{ d: string; color: string; startFrac: number; endFrac: number }> = [];
    for (let i = 0; i < count; i++) {
      const p0 = Math.floor((i / count) * (projectedA.length - 1));
      const p1 = Math.min(projectedA.length - 1, Math.ceil(((i + 1) / count) * (projectedA.length - 1)));
      const slice = projectedA.slice(p0, p1 + 1);
      if (slice.length < 2) continue;
      const ratio = (vals[i] - minV) / span;
      out.push({
        d: slice.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x},${pt.y}`).join(' '),
        color: colorForFraction(ratio),
        startFrac: i / count,
        endFrac: (i + 1) / count,
      });
    }
    return out;
  }, [projectedA, activity.streams, splits, overlay]);

  // Compute mile / split pin coordinates along projectedA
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

  const beaconPt = useMemo(() => {
    if (projectedA.length < 2) return null;
    const f = scrubFrac ?? 0.58;
    const idx = Math.min(projectedA.length - 1, Math.max(0, Math.round(f * (projectedA.length - 1))));
    return projectedA[idx];
  }, [projectedA, scrubFrac]);

  const hasPower =
    Boolean(activity.avgPower) ||
    Boolean(activity.streams?.watts?.some((w) => w != null && w > 0));

  return (
    <div
      data-testid="expanded-split-map-drawer"
      className="rounded-xl bg-[#121413] text-[#F6F3EC] border border-white/15 p-3 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['PACE', 'POWER', 'HR', 'GRADE'] as const)
            .filter((k) => k !== 'POWER' || hasPower)
            .map((k) => (
              <button
                key={k}
                type="button"
                data-testid={`map-overlay-${k.toLowerCase()}`}
                onClick={() => setOverlay(k)}
                className={`min-h-[30px] px-2.5 py-0.5 rounded-md border font-mono text-[11px] font-bold cursor-pointer ${
                  overlay === k
                    ? 'bg-[#D8FF2A] text-[#121413] border-[#D8FF2A]'
                    : 'bg-[#1A1D1B] text-[#D6D1C7] border-white/15'
                }`}
              >
                Color: {k === 'HR' ? 'HR' : k[0] + k.slice(1).toLowerCase()}
              </button>
            ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[10.5px] text-[#A39E93]">
            {formatDistance(activity.distanceMeters, distanceUnit, 2)} ·{' '}
            {formatStopwatch(activity.movingTimeSecs)}
          </span>
          {onClose && (
            <button
              type="button"
              data-testid="close-expanded-map-btn"
              onClick={onClose}
              className="min-h-[30px] px-2.5 py-0.5 rounded-md border border-white/20 bg-[#1A1D1B] text-xs font-bold text-[#F6F3EC] cursor-pointer"
            >
              Collapse Map
            </button>
          )}
        </div>
      </div>

      {projectedA.length < 2 ? (
        <div className="rounded-lg bg-[#1A1D1B] border border-white/10 p-4 text-xs font-mono text-[#A39E93]">
          No GPS coordinates stored for this activity.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="rounded-lg bg-[#151816] border border-white/10 overflow-hidden">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[220px] sm:h-[260px] block" aria-label="Split Map View">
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
                  strokeOpacity="0.48"
                  strokeWidth="2.4"
                  strokeDasharray="5 4"
                />
              )}

              {/* Color-Coded Activity A Route Segments */}
              {coloredSegments.map((seg, idx) => {
                const selectedSplit = selectedSplitIdx != null ? splits[selectedSplitIdx] : null;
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
                    className="cursor-pointer"
                    onClick={() => onScrubFracChange?.((seg.startFrac + seg.endFrac) / 2)}
                  />
                );
              })}

              {/* Mile / Km Split Markers */}
              {splitPins.slice(0, -1).map((pin) => (
                <g
                  key={pin.label}
                  className="cursor-pointer"
                  onClick={() => onSelectSplit?.(pin.split)}
                >
                  <circle
                    cx={pin.pt.x}
                    cy={pin.pt.y}
                    r="8.5"
                    fill="#1A1D1B"
                    stroke="#F6F3EC"
                    strokeWidth="1.4"
                  />
                  <text
                    x={pin.pt.x}
                    y={pin.pt.y + 3.5}
                    textAnchor="middle"
                    fill="#F6F3EC"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="9"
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
                r="9"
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
                fontSize="9.5"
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
                    <circle cx={fx} cy={fy} r="8.5" fill="#B83A24" stroke="#F6F3EC" strokeWidth="1.5" />
                    <text
                      x={fx}
                      y={fy + 3.5}
                      textAnchor="middle"
                      fill="#F6F3EC"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="9"
                      fontWeight="700"
                    >
                      F
                    </text>
                  </>
                );
              })()}

              {/* Synced Stream Scrubber Beacon */}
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

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-[#A39E93]">
            <span>
              {activity.avgPaceSecsPerKm
                ? `Avg ${formatPace(activity.avgPaceSecsPerKm, distanceUnit)}`
                : ''}
              {activity.elevationGainMeters > 0
                ? ` · +${distanceUnit === 'mi' ? Math.round(activity.elevationGainMeters * 3.28084) + ' ft' : Math.round(activity.elevationGainMeters) + ' m'} climb`
                : ''}
            </span>
            <span>Tap route or splits to scrub beacon</span>
          </div>
        </div>
      )}
    </div>
  );
};
