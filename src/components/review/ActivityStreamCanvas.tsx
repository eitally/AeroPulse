import React, { useMemo, useState } from 'react';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import type {
  ComputedActivitySplit,
  HeadToHeadComparisonResult,
} from '../../physiology/workoutReviewAndProgressEngine';
import { formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';

export type StreamSeriesKey = 'pace' | 'power' | 'hr' | 'elev' | 'cadence';

interface SampledStreamPoint {
  frac: number;
  timeSecs: number;
  distMeters: number;
  paceSecsKm: number | null;
  powerW: number | null;
  hr: number | null;
  elevM: number | null;
  cadence: number | null;
}

export interface ActivityStreamCanvasProps {
  activity: UnifiedActivity;
  distanceUnit: DistanceUnit;
  dualTrack?: boolean;
  comparison?: HeadToHeadComparisonResult | null;
  selectedSplit?: ComputedActivitySplit | null;
  highlightWindowFrac?: [number, number] | null;
  scrubFrac?: number | null;
  onScrubFracChange?: (frac: number | null) => void;
  safeSportHideWeight?: boolean;
  isLoadingStreams?: boolean;
}

function downsampleActivityStreams(act: UnifiedActivity, targetCount = 72): SampledStreamPoint[] {
  const s = act.streams;
  if (!s || !Array.isArray(s.time) || s.time.length < 2) return [];
  const rawLen = s.time.length;
  const count = Math.min(targetCount, rawLen);
  const t0 = s.time[0] || 0;
  const d0 = s.distance?.[0] || 0;
  const totalT = Math.max(1, (s.time[rawLen - 1] || t0 + 1) - t0);
  const out: SampledStreamPoint[] = [];

  for (let i = 0; i < count; i++) {
    const rawIdx = Math.min(rawLen - 1, Math.round((i / Math.max(1, count - 1)) * (rawLen - 1)));
    const t = Math.max(0, Math.round((s.time[rawIdx] || t0) - t0));
    const dist = s.distance && s.distance[rawIdx] != null ? Math.max(0, s.distance[rawIdx] - d0) : 0;
    const vel = s.velocitySmooth?.[rawIdx];
    const paceSecsKm =
      vel != null && vel > 0.35 ? Math.min(1200, Math.max(105, Math.round(1000 / vel))) : null;
    const pow = s.watts?.[rawIdx];
    const hr = s.heartrate?.[rawIdx];
    const elev = s.altitude?.[rawIdx];
    const cad = s.cadence?.[rawIdx];

    out.push({
      frac: t / totalT,
      timeSecs: t,
      distMeters: dist,
      paceSecsKm,
      powerW: pow != null && Number.isFinite(pow) && pow >= 0 ? Math.round(pow) : null,
      hr: hr != null && Number.isFinite(hr) && hr > 35 ? Math.round(hr) : null,
      elevM: elev != null && Number.isFinite(elev) ? Number(elev.toFixed(1)) : null,
      cadence: cad != null && Number.isFinite(cad) && cad > 20 ? Math.round(cad) : null,
    });
  }
  return out;
}

function buildPolylinePath<T>(
  pts: T[],
  getVal: (p: T) => number | null,
  minV: number,
  maxV: number,
  width: number,
  height: number,
  padX: number,
  padY: number,
  invertY = false
): string {
  const span = Math.max(1e-3, maxV - minV);
  let d = '';
  let started = false;
  for (let i = 0; i < pts.length; i++) {
    const val = getVal(pts[i]);
    if (val == null || !Number.isFinite(val)) {
      started = false;
      continue;
    }
    const x = padX + (i / Math.max(1, pts.length - 1)) * (width - padX * 2);
    const norm = Math.max(0, Math.min(1, (val - minV) / span));
    const yRatio = invertY ? norm : 1 - norm;
    const y = padY + yRatio * (height - padY * 2);
    d += `${started ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
    started = true;
  }
  return d.trim();
}

export const ActivityStreamCanvas: React.FC<ActivityStreamCanvasProps> = ({
  activity,
  distanceUnit,
  dualTrack = true,
  comparison = null,
  selectedSplit = null,
  highlightWindowFrac = null,
  scrubFrac = null,
  onScrubFracChange,
  isLoadingStreams = false,
}) => {
  const sampled = useMemo(() => downsampleActivityStreams(activity, 76), [activity]);

  const hasPace = useMemo(
    () => sampled.some((p) => p.paceSecsKm != null && p.paceSecsKm > 0),
    [sampled]
  );
  const hasPower = useMemo(
    () => sampled.some((p) => p.powerW != null && p.powerW > 0),
    [sampled]
  );
  const hasHr = useMemo(() => sampled.some((p) => p.hr != null && p.hr > 35), [sampled]);
  const hasElev = useMemo(() => sampled.some((p) => p.elevM != null), [sampled]);
  const hasCadence = useMemo(
    () => sampled.some((p) => p.cadence != null && p.cadence > 20),
    [sampled]
  );

  const [enabledSeries, setEnabledSeries] = useState<Record<StreamSeriesKey, boolean>>({
    pace: true,
    power: true,
    hr: true,
    elev: true,
    cadence: false,
  });

  const toggleSeries = (key: StreamSeriesKey) => {
    setEnabledSeries((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeWindow = useMemo<[number, number] | null>(() => {
    if (highlightWindowFrac) return highlightWindowFrac;
    if (selectedSplit) return [selectedSplit.startFrac, selectedSplit.endFrac];
    return null;
  }, [highlightWindowFrac, selectedSplit]);

  const effectiveScrubFrac = scrubFrac ?? (sampled.length > 0 ? 0.58 : null);

  // When comparison is active, render Comparison Aligned Streams + Ghost Cumulative Delta Track
  if (comparison) {
    const pts = comparison.points;
    const W = 560;
    const H = dualTrack ? 128 : 132;
    const pX = 8;
    const pY = 14;

    const cmpHasPace = pts.some((p) => p.paceASecsKm != null || p.paceBSecsKm != null);
    const cmpHasPower = pts.some((p) => p.powerA != null || p.powerB != null);
    const cmpHasHr = pts.some((p) => p.hrA != null || p.hrB != null);
    const cmpHasElev = pts.some((p) => p.elevAMeters != null || p.elevBMeters != null);

    const paceVals = pts.flatMap((p) => [p.paceASecsKm, p.paceBSecsKm]).filter((v): v is number => v != null && v > 0);
    const pMin = paceVals.length ? Math.min(...paceVals) - 10 : 180;
    const pMax = paceVals.length ? Math.max(...paceVals) + 10 : 360;

    const powVals = pts.flatMap((p) => [p.powerA, p.powerB]).filter((v): v is number => v != null && v > 0);
    const wMin = powVals.length ? Math.min(...powVals) - 15 : 100;
    const wMax = powVals.length ? Math.max(...powVals) + 15 : 350;

    const hrVals = pts.flatMap((p) => [p.hrA, p.hrB]).filter((v): v is number => v != null && v > 35);
    const hMin = hrVals.length ? Math.min(...hrVals) - 5 : 110;
    const hMax = hrVals.length ? Math.max(...hrVals) + 5 : 190;

    const elVals = pts.flatMap((p) => [p.elevAMeters, p.elevBMeters]).filter((v): v is number => v != null);
    const eMin = elVals.length ? Math.min(...elVals) - 10 : 0;
    const eMax = elVals.length ? Math.max(...elVals) + 20 : 100;

    const ghostVals = pts.map((p) => p.cumTimeDeltaSecs ?? 0);
    const gAbsMax = Math.max(10, ...ghostVals.map((v) => Math.abs(v)));

    const scrubIdx =
      effectiveScrubFrac != null
        ? Math.min(pts.length - 1, Math.max(0, Math.round(effectiveScrubFrac * (pts.length - 1))))
        : pts.length - 1;
    const sp = pts[scrubIdx];
    const sx = pX + (scrubIdx / Math.max(1, pts.length - 1)) * (W - pX * 2);

    const handlePointer = (clientX: number, rect: DOMRect) => {
      const f = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      onScrubFracChange?.(f);
    };

    const gZeroY = 34;

    return (
      <div
        data-testid="stream-compare-overlay-chart"
        className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-2.5 sm:p-3 space-y-2"
      >
        {/* Top Series Toggle Chips + Dual Run Scrub Readout */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {cmpHasPace && (
              <button
                type="button"
                onClick={() => toggleSeries('pace')}
                aria-pressed={enabledSeries.pace}
                data-testid="series-toggle-pace"
                className={`px-2 py-1 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  enabledSeries.pace
                    ? 'border-[#0284C7]/60 bg-[#0284C7]/10 text-[#0369A1] dark:text-[#38BDF8]'
                    : 'border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark opacity-60'
                }`}
              >
                <span className="w-2 h-2 rounded-xs bg-[#0284C7]" />
                <span>Pace</span>
              </button>
            )}
            {cmpHasPower && (
              <button
                type="button"
                onClick={() => toggleSeries('power')}
                aria-pressed={enabledSeries.power}
                data-testid="series-toggle-power"
                className={`px-2 py-1 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  enabledSeries.power
                    ? 'border-[#D97706]/60 bg-[#D97706]/10 text-[#B45309] dark:text-[#FBBF24]'
                    : 'border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark opacity-60'
                }`}
              >
                <span className="w-2 h-2 rounded-xs bg-[#D97706]" />
                <span>Power</span>
              </button>
            )}
            {cmpHasHr && (
              <button
                type="button"
                onClick={() => toggleSeries('hr')}
                aria-pressed={enabledSeries.hr}
                data-testid="series-toggle-hr"
                className={`px-2 py-1 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  enabledSeries.hr
                    ? 'border-[#DC2626]/60 bg-[#DC2626]/10 text-[#B91C1C] dark:text-[#FB7185]'
                    : 'border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark opacity-60'
                }`}
              >
                <span className="w-2 h-2 rounded-xs bg-[#DC2626]" />
                <span>HR</span>
              </button>
            )}
            {cmpHasElev && (
              <button
                type="button"
                onClick={() => toggleSeries('elev')}
                aria-pressed={enabledSeries.elev}
                data-testid="series-toggle-elev"
                className={`px-2 py-1 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  enabledSeries.elev
                    ? 'border-stone-500/60 bg-stone-500/10 text-ap-ink dark:text-ap-chalk'
                    : 'border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark opacity-60'
                }`}
              >
                <span className="w-2 h-2 rounded-xs bg-stone-500" />
                <span>Elev</span>
              </button>
            )}
          </div>

          {sp && (
            <div className="font-mono tabular-nums text-[11px] text-ap-ink dark:text-ap-chalk">
              <strong>{sp.label}</strong>
              {sp.paceASecsKm != null && (
                <span>
                  {' '}
                  · A {formatPace(sp.paceASecsKm, distanceUnit)}
                  {sp.paceBSecsKm != null ? ` vs B ${formatPace(sp.paceBSecsKm, distanceUnit)}` : ''}
                </span>
              )}
              {sp.hrA != null && (
                <span>
                  {' '}
                  · HR {sp.hrA}
                  {sp.hrB != null ? `/${sp.hrB}` : ''} bpm
                </span>
              )}
              {sp.cumTimeDeltaSecs != null && (
                <strong
                  className={
                    sp.cumTimeDeltaSecs <= 0
                      ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                      : 'text-[#B83A24] dark:text-[#F07A65]'
                  }
                >
                  {' '}
                  · {sp.cumTimeDeltaSecs <= 0 ? `-${Math.abs(sp.cumTimeDeltaSecs)}s ahead` : `+${sp.cumTimeDeltaSecs}s behind`}
                </strong>
              )}
            </div>
          )}
        </div>

        {/* Overlaid Curves SVG (Solid = Run A, Dashed = Run B) */}
        <div
          className="w-full cursor-crosshair select-none"
          onClick={(e) => handlePointer(e.clientX, e.currentTarget.getBoundingClientRect())}
          onMouseMove={(e) => {
            if (e.buttons === 1) handlePointer(e.clientX, e.currentTarget.getBoundingClientRect());
          }}
        >
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" aria-label="Head-to-Head Overlaid Stream Comparison">
            <line x1={pX} y1={H * 0.25} x2={W - pX} y2={H * 0.25} stroke="currentColor" strokeOpacity="0.08" />
            <line x1={pX} y1={H * 0.55} x2={W - pX} y2={H * 0.55} stroke="currentColor" strokeOpacity="0.08" />
            <line x1={pX} y1={H * 0.85} x2={W - pX} y2={H * 0.85} stroke="currentColor" strokeOpacity="0.08" />

            {enabledSeries.elev && cmpHasElev && (
              <>
                <path
                  d={buildPolylinePath(pts, (p) => p.elevBMeters, eMin, eMax, W, H, pX, pY)}
                  fill="none"
                  stroke="#78716C"
                  strokeOpacity="0.55"
                  strokeWidth="1.2"
                  strokeDasharray="4 3"
                />
                <path
                  d={buildPolylinePath(pts, (p) => p.elevAMeters, eMin, eMax, W, H, pX, pY)}
                  fill="none"
                  stroke="#78716C"
                  strokeOpacity="0.85"
                  strokeWidth="1.4"
                />
              </>
            )}

            {enabledSeries.pace && cmpHasPace && (
              <>
                <path
                  d={buildPolylinePath(pts, (p) => p.paceBSecsKm, pMin, pMax, W, H, pX, pY, true)}
                  fill="none"
                  stroke="#0284C7"
                  strokeOpacity="0.55"
                  strokeWidth="1.6"
                  strokeDasharray="5 3"
                />
                <path
                  d={buildPolylinePath(pts, (p) => p.paceASecsKm, pMin, pMax, W, H, pX, pY, true)}
                  fill="none"
                  stroke="#0284C7"
                  strokeWidth="2.2"
                />
              </>
            )}

            {enabledSeries.power && cmpHasPower && (
              <>
                <path
                  d={buildPolylinePath(pts, (p) => p.powerB, wMin, wMax, W, H, pX, pY)}
                  fill="none"
                  stroke="#D97706"
                  strokeOpacity="0.55"
                  strokeWidth="1.4"
                  strokeDasharray="5 3"
                />
                <path
                  d={buildPolylinePath(pts, (p) => p.powerA, wMin, wMax, W, H, pX, pY)}
                  fill="none"
                  stroke="#D97706"
                  strokeWidth="2"
                />
              </>
            )}

            {enabledSeries.hr && cmpHasHr && (
              <>
                <path
                  d={buildPolylinePath(pts, (p) => p.hrB, hMin, hMax, W, H, pX, pY)}
                  fill="none"
                  stroke="#DC2626"
                  strokeOpacity="0.55"
                  strokeWidth="1.4"
                  strokeDasharray="5 3"
                />
                <path
                  d={buildPolylinePath(pts, (p) => p.hrA, hMin, hMax, W, H, pX, pY)}
                  fill="none"
                  stroke="#DC2626"
                  strokeWidth="2"
                />
              </>
            )}

            <line
              x1={sx}
              y1="4"
              x2={sx}
              y2={H - 12}
              stroke="#B83A24"
              strokeWidth="1.2"
              strokeDasharray="2 2"
            />
            <text x={pX} y={H - 2} className="fill-ap-muted dark:fill-ap-muted-dark font-mono text-[9px]">
              0
            </text>
            <text
              x={W / 2}
              y={H - 2}
              textAnchor="middle"
              className="fill-ap-muted dark:fill-ap-muted-dark font-mono text-[9px]"
            >
              Solid: Current · Dashed: Compare
            </text>
            <text
              x={W - pX}
              y={H - 2}
              textAnchor="end"
              className="fill-ap-muted dark:fill-ap-muted-dark font-mono text-[9px]"
            >
              {pts[pts.length - 1]?.label || ''}
            </text>
          </svg>
        </div>

        {/* Cumulative Ghost Ahead / Behind Track */}
        <div className="pt-1 border-t border-[var(--ap-card-border)]">
          <div className="flex items-center justify-between text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark mb-0.5">
            <span>GHOST TIME DELTA (ABOVE ZERO = CURRENT AHEAD)</span>
            {comparison.summary.timeDeltaAtCommonDistSecs != null && (
              <strong
                className={
                  comparison.summary.timeDeltaAtCommonDistSecs <= 0
                    ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                    : 'text-[#B83A24] dark:text-[#F07A65]'
                }
              >
                Finish Gap:{' '}
                {comparison.summary.timeDeltaAtCommonDistSecs <= 0
                  ? `-${Math.abs(comparison.summary.timeDeltaAtCommonDistSecs)}s`
                  : `+${comparison.summary.timeDeltaAtCommonDistSecs}s`}
              </strong>
            )}
          </div>
          <svg viewBox={`0 0 ${W} 68`} className="w-full h-[54px] block" aria-label="Cumulative Ghost Ahead/Behind Delta">
            <line x1={pX} y1={gZeroY} x2={W - pX} y2={gZeroY} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="3 3" />
            <path
              d={pts
                .map((p, i) => {
                  const x = pX + (i / Math.max(1, pts.length - 1)) * (W - pX * 2);
                  const val = p.cumTimeDeltaSecs ?? 0;
                  // Negative delta = Run A ahead = plot UP above centerline
                  const y = gZeroY + (val / gAbsMax) * 26;
                  return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${Math.max(4, Math.min(64, y)).toFixed(1)}`;
                })
                .join(' ')}
              fill="none"
              stroke={
                (comparison.summary.timeDeltaAtCommonDistSecs ?? 0) <= 0 ? '#1E4D36' : '#B83A24'
              }
              strokeWidth="2.2"
            />
            <line x1={sx} y1="2" x2={sx} y2="66" stroke="currentColor" strokeOpacity="0.4" strokeDasharray="2 2" />
          </svg>
        </div>
      </div>
    );
  }

  // No second-by-second streams yet: show concise non-blocking hydration note + intervals if available
  if (sampled.length === 0) {
    return (
      <div
        data-testid="stream-canvas-fallback"
        className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-3 text-xs text-ap-muted dark:text-ap-muted-dark flex items-center justify-between gap-2"
      >
        <span>
          {isLoadingStreams
            ? 'Loading second-by-second pace, power, HR & elevation streams…'
            : 'Stream channels unavailable for this session summary.'}
        </span>
        {activity.elevationGainMeters > 0 && (
          <span className="font-mono tabular-nums text-ap-ink dark:text-ap-chalk font-semibold">
            {distanceUnit === 'mi'
              ? `+${Math.round(activity.elevationGainMeters * 3.28084)} ft`
              : `+${Math.round(activity.elevationGainMeters)} m`}
          </span>
        )}
      </div>
    );
  }

  // Standard Mode: Render Series Toggle Chips + Dual Track (Desktop) or Compact Single Track (Mobile)
  const W = 560;
  const pX = 8;
  const pY = 14;

  const paceVals = sampled.map((p) => p.paceSecsKm).filter((v): v is number => v != null && v > 0);
  const pMin = paceVals.length ? Math.min(...paceVals) - 8 : 180;
  const pMax = paceVals.length ? Math.max(...paceVals) + 8 : 360;

  const powVals = sampled.map((p) => p.powerW).filter((v): v is number => v != null && v > 0);
  const wMin = powVals.length ? Math.min(...powVals) - 18 : 100;
  const wMax = powVals.length ? Math.max(...powVals) + 18 : 350;

  const hrVals = sampled.map((p) => p.hr).filter((v): v is number => v != null && v > 35);
  const hMin = hrVals.length ? Math.min(...hrVals) - 4 : 110;
  const hMax = hrVals.length ? Math.max(...hrVals) + 4 : 190;

  const elVals = sampled.map((p) => p.elevM).filter((v): v is number => v != null);
  const eMin = elVals.length ? Math.min(...elVals) - 12 : 0;
  const eMax = elVals.length ? Math.max(...elVals) + 18 : 100;

  const cadVals = sampled.map((p) => p.cadence).filter((v): v is number => v != null && v > 20);
  const cMin = cadVals.length ? Math.min(...cadVals) - 8 : 140;
  const cMax = cadVals.length ? Math.max(...cadVals) + 8 : 200;

  const scrubIdx =
    effectiveScrubFrac != null
      ? Math.min(sampled.length - 1, Math.max(0, Math.round(effectiveScrubFrac * (sampled.length - 1))))
      : sampled.length - 1;
  const curPt = sampled[scrubIdx];
  const sx = pX + (scrubIdx / Math.max(1, sampled.length - 1)) * (W - pX * 2);

  const renderTrackSvg = (height: number, trackKind: 'ALL' | 'T1' | 'T2') => {
    const showPaceLine = (trackKind === 'ALL' || trackKind === 'T1') && hasPace && enabledSeries.pace;
    const showPowLine = (trackKind === 'ALL' || trackKind === 'T1') && hasPower && enabledSeries.power;
    const showCadLine = (trackKind === 'ALL' || trackKind === 'T1') && hasCadence && enabledSeries.cadence;
    const showHrLine = (trackKind === 'ALL' || trackKind === 'T2') && hasHr && enabledSeries.hr;
    const showElevArea = (trackKind === 'ALL' || trackKind === 'T2') && hasElev && enabledSeries.elev;

    let elevAreaPath = '';
    let elevLinePath = '';
    if (showElevArea) {
      const span = Math.max(1, eMax - eMin);
      const coords: string[] = [];
      for (let i = 0; i < sampled.length; i++) {
        const val = sampled[i].elevM;
        if (val == null) continue;
        const x = pX + (i / Math.max(1, sampled.length - 1)) * (W - pX * 2);
        const y = pY + (1 - (val - eMin) / span) * (height - pY - 8);
        coords.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      }
      if (coords.length >= 2) {
        elevLinePath = `M${coords.join(' L')}`;
        const firstX = coords[0].split(',')[0];
        const lastX = coords[coords.length - 1].split(',')[0];
        elevAreaPath = `M${firstX},${height - 6} L${coords.join(' L')} L${lastX},${height - 6} Z`;
      }
    }

    const paceRangeHint =
      showPaceLine && paceVals.length
        ? `${formatPace(Math.max(...paceVals), distanceUnit)}–${formatPace(Math.min(...paceVals), distanceUnit)}`
        : showHrLine && hrVals.length
          ? `${Math.min(...hrVals)}–${Math.max(...hrVals)} bpm`
          : '';
    const rightRangeHint =
      trackKind === 'T1'
        ? showPowLine && powVals.length
          ? `${Math.min(...powVals)}–${Math.max(...powVals)} W`
          : ''
        : showElevArea && elVals.length
          ? distanceUnit === 'mi'
            ? `${Math.round(Math.min(...elVals) * 3.28084)}–${Math.round(Math.max(...elVals) * 3.28084)} ft`
            : `${Math.round(Math.min(...elVals))}–${Math.round(Math.max(...elVals))} m`
          : '';

    const totalSecs = sampled[sampled.length - 1]?.timeSecs || activity.movingTimeSecs || 0;

    return (
      <div
        className="w-full cursor-crosshair select-none"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const f = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          onScrubFracChange?.(f);
        }}
        onMouseMove={(e) => {
          if (e.buttons !== 1) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const f = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          onScrubFracChange?.(f);
        }}
      >
        <svg viewBox={`0 0 ${W} ${height}`} className="w-full h-auto block" aria-label="Activity Telemetry Streams">
          <line x1={pX} y1={height * 0.26} x2={W - pX} y2={height * 0.26} stroke="currentColor" strokeOpacity="0.08" />
          <line x1={pX} y1={height * 0.56} x2={W - pX} y2={height * 0.56} stroke="currentColor" strokeOpacity="0.08" />
          <line x1={pX} y1={height * 0.84} x2={W - pX} y2={height * 0.84} stroke="currentColor" strokeOpacity="0.08" />

          {activeWindow && (
            <rect
              x={pX + activeWindow[0] * (W - pX * 2)}
              y="0"
              width={Math.max(8, (activeWindow[1] - activeWindow[0]) * (W - pX * 2))}
              height={height}
              fill="#B83A24"
              fillOpacity="0.13"
            />
          )}

          {elevAreaPath && <path d={elevAreaPath} fill="currentColor" fillOpacity="0.08" />}
          {elevLinePath && <path d={elevLinePath} fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.2" />}

          {showPaceLine && (
            <path
              d={buildPolylinePath(sampled, (p) => p.paceSecsKm, pMin, pMax, W, height, pX, pY, true)}
              fill="none"
              stroke="#0284C7"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          )}

          {showPowLine && (
            <path
              d={buildPolylinePath(sampled, (p) => p.powerW, wMin, wMax, W, height, pX, pY)}
              fill="none"
              stroke="#D97706"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          )}

          {showCadLine && (
            <path
              d={buildPolylinePath(sampled, (p) => p.cadence, cMin, cMax, W, height, pX, pY)}
              fill="none"
              stroke="#7C3AED"
              strokeWidth="1.4"
              strokeDasharray="3 2"
            />
          )}

          {showHrLine && (
            <path
              d={buildPolylinePath(sampled, (p) => p.hr, hMin, hMax, W, height, pX, pY)}
              fill="none"
              stroke="#DC2626"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          )}

          <line
            x1={sx}
            y1="4"
            x2={sx}
            y2={height - 12}
            stroke="#B83A24"
            strokeWidth="1.2"
            strokeDasharray="2 2"
          />

          {paceRangeHint && (
            <text x={pX} y="10" className="fill-ap-muted dark:fill-ap-muted-dark font-mono text-[9px] font-semibold">
              {paceRangeHint}
            </text>
          )}
          {rightRangeHint && (
            <text
              x={W - pX}
              y="10"
              textAnchor="end"
              className="fill-ap-muted dark:fill-ap-muted-dark font-mono text-[9px] font-semibold"
            >
              {rightRangeHint}
            </text>
          )}

          <text x={pX} y={height - 2} className="fill-ap-muted dark:fill-ap-muted-dark font-mono text-[8.5px]">
            0:00
          </text>
          <text
            x={W * 0.5}
            y={height - 2}
            textAnchor="middle"
            className="fill-ap-muted dark:fill-ap-muted-dark font-mono text-[8.5px]"
          >
            {formatStopwatch(Math.round(totalSecs * 0.5))}
          </text>
          <text
            x={W - pX}
            y={height - 2}
            textAnchor="end"
            className="fill-ap-muted dark:fill-ap-muted-dark font-mono text-[8.5px]"
          >
            {formatStopwatch(Math.round(totalSecs))}
          </text>
        </svg>
      </div>
    );
  };

  return (
    <div
      data-testid="activity-stream-canvas"
      className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-2.5 sm:p-3 space-y-2"
    >
      {/* Interactive Activate/Deactivate Series Pills + Live Scrub Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {hasPace && (
            <button
              type="button"
              onClick={() => toggleSeries('pace')}
              aria-pressed={enabledSeries.pace}
              data-testid="series-toggle-pace"
              className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                enabledSeries.pace
                  ? 'border-[#0284C7]/60 bg-[#0284C7]/10 text-[#0369A1] dark:text-[#38BDF8]'
                  : 'border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark opacity-55'
              }`}
            >
              <span className="w-2 h-2 rounded-xs bg-[#0284C7]" />
              <span>Pace</span>
            </button>
          )}
          {hasPower && (
            <button
              type="button"
              onClick={() => toggleSeries('power')}
              aria-pressed={enabledSeries.power}
              data-testid="series-toggle-power"
              className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                enabledSeries.power
                  ? 'border-[#D97706]/60 bg-[#D97706]/10 text-[#B45309] dark:text-[#FBBF24]'
                  : 'border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark opacity-55'
              }`}
            >
              <span className="w-2 h-2 rounded-xs bg-[#D97706]" />
              <span>Power</span>
            </button>
          )}
          {hasHr && (
            <button
              type="button"
              onClick={() => toggleSeries('hr')}
              aria-pressed={enabledSeries.hr}
              data-testid="series-toggle-hr"
              className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                enabledSeries.hr
                  ? 'border-[#DC2626]/60 bg-[#DC2626]/10 text-[#B91C1C] dark:text-[#FB7185]'
                  : 'border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark opacity-55'
              }`}
            >
              <span className="w-2 h-2 rounded-xs bg-[#DC2626]" />
              <span>HR</span>
            </button>
          )}
          {hasElev && (
            <button
              type="button"
              onClick={() => toggleSeries('elev')}
              aria-pressed={enabledSeries.elev}
              data-testid="series-toggle-elev"
              className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                enabledSeries.elev
                  ? 'border-stone-500/60 bg-stone-500/10 text-ap-ink dark:text-ap-chalk'
                  : 'border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark opacity-55'
              }`}
            >
              <span className="w-2 h-2 rounded-xs bg-stone-500" />
              <span>Elev</span>
            </button>
          )}
          {hasCadence && (
            <button
              type="button"
              onClick={() => toggleSeries('cadence')}
              aria-pressed={enabledSeries.cadence}
              data-testid="series-toggle-cadence"
              className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                enabledSeries.cadence
                  ? 'border-[#7C3AED]/60 bg-[#7C3AED]/10 text-[#6D28D9] dark:text-[#C4B5FD]'
                  : 'border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark opacity-55'
              }`}
            >
              <span className="w-2 h-2 rounded-xs bg-[#7C3AED]" />
              <span>Cad</span>
            </button>
          )}
        </div>

        {curPt && (
          <div className="font-mono tabular-nums text-[11px] font-semibold text-ap-ink dark:text-ap-chalk">
            <span>{formatStopwatch(curPt.timeSecs)}</span>
            {curPt.distMeters > 0 && <span> · {formatDistance(curPt.distMeters, distanceUnit, 2)}</span>}
            {curPt.paceSecsKm != null && enabledSeries.pace && (
              <span> · {formatPace(curPt.paceSecsKm, distanceUnit)}</span>
            )}
            {curPt.powerW != null && enabledSeries.power && <span> · {curPt.powerW} W</span>}
            {curPt.hr != null && enabledSeries.hr && <span> · {curPt.hr} bpm</span>}
            {curPt.elevM != null && enabledSeries.elev && (
              <span>
                {' '}
                ·{' '}
                {distanceUnit === 'mi'
                  ? `${Math.round(curPt.elevM * 3.28084)} ft`
                  : `${Math.round(curPt.elevM)} m`}
              </span>
            )}
          </div>
        )}
      </div>

      {dualTrack && (hasPace || hasPower) && (hasHr || hasElev) ? (
        <div className="space-y-1.5">
          {renderTrackSvg(114, 'T1')}
          <div className="border-t border-[var(--ap-card-border)] pt-1.5">
            {renderTrackSvg(96, 'T2')}
          </div>
        </div>
      ) : (
        renderTrackSvg(118, 'ALL')
      )}
    </div>
  );
};
