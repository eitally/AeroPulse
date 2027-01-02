import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { AthleteProfile, DistanceUnit, UnifiedActivity } from '../../../types';
import { formatCyclingSpeed, formatDistance, formatStopwatch } from '../../../utils/formatters';
import {
  formatSplitPaceForUnit,
  type SplitDisplayUnit,
  type StudioIntervalRow,
  type StudioPhysiologySummary,
} from './studioTelemetryMath';

export interface StudioTelemetryChartProps {
  activity: UnifiedActivity;
  intervals: StudioIntervalRow[];
  physiology: StudioPhysiologySummary;
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  splitUnit: SplitDisplayUnit;
  selectedIntervalId: string | null;
  onSelectInterval: (id: string | null) => void;
  targetPaceSecsPerKm?: number;
  onHoverStreamIndex?: (streamIdx: number | null) => void;
}

interface SamplePt {
  t: number;
  dist: number;
  paceSecsPerKm?: number;
  hr?: number;
  pwr?: number;
  cad?: number;
  elev?: number;
}

function smoothSeries(arr: (number | undefined)[], win: number): (number | undefined)[] {
  if (win <= 1) return arr;
  const half = Math.floor(win / 2);
  return arr.map((_, i) => {
    let sum = 0;
    let cnt = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(arr.length - 1, i + half); j++) {
      const v = arr[j];
      if (v != null && Number.isFinite(v)) {
        sum += v;
        cnt++;
      }
    }
    return cnt > 0 ? sum / cnt : undefined;
  });
}

export const StudioTelemetryChart: React.FC<StudioTelemetryChartProps> = ({
  activity,
  intervals,
  physiology,
  athleteProfile,
  distanceUnit,
  splitUnit,
  selectedIntervalId,
  onSelectInterval,
  targetPaceSecsPerKm,
  onHoverStreamIndex,
}) => {
  const isCycling = activity.sportCategory === 'Cycling';
  const formatPrimaryMotion = useCallback(
    (paceSecsPerKm: number | undefined, includeUnit = true) =>
      isCycling
        ? formatCyclingSpeed(paceSecsPerKm, distanceUnit, includeUnit)
        : formatSplitPaceForUnit(paceSecsPerKm, splitUnit),
    [isCycling, distanceUnit, splitUnit]
  );
  // Expert consensus: default to 2 primary signals + subtle elevation fill (zero 5-curve spaghetti!)
  const [showPace, setShowPace] = useState<boolean>(!isCycling || !physiology.hasRealPower);
  const [showHr, setShowHr] = useState<boolean>(true);
  const [showPower, setShowPower] = useState<boolean>(isCycling && physiology.hasRealPower);
  const [showCadSubLane, setShowCadSubLane] = useState<boolean>(
    physiology.hasRealCadence || physiology.hasRealElev
  );
  const [layoutMode, setLayoutMode] = useState<'OVERLAY' | 'STACKED'>('OVERLAY');
  const [smoothSecs, setSmoothSecs] = useState<1 | 3 | 10 | 30>(3);
  const [xAxisMode, setXAxisMode] = useState<'TIME' | 'DISTANCE'>('TIME');

  // Imperative DOM refs for 60fps zero-re-render hover scrubbing!
  const svgWrapRef = useRef<HTMLDivElement | null>(null);
  const crosshairRef = useRef<SVGLineElement | null>(null);
  const roSegRef = useRef<HTMLSpanElement | null>(null);
  const roTimeRef = useRef<HTMLSpanElement | null>(null);
  const roPaceRef = useRef<HTMLSpanElement | null>(null);
  const roHrRef = useRef<HTMLSpanElement | null>(null);
  const roPwrRef = useRef<HTMLSpanElement | null>(null);
  const roCadRef = useRef<HTMLSpanElement | null>(null);
  const roElevRef = useRef<HTMLSpanElement | null>(null);

  // Downsample 1Hz streams to <=240 clean SVG points for silky-smooth rendering
  const { samples, hasStreams, totalX } = useMemo(() => {
    const rawTime = activity.streams?.time;
    if (!Array.isArray(rawTime) || rawTime.length < 4) {
      return { samples: [] as SamplePt[], hasStreams: false, totalX: Math.max(1, activity.movingTimeSecs || 60) };
    }
    const len = rawTime.length;
    const step = Math.max(1, Math.floor(len / 220));
    const indices: number[] = [];
    for (let i = 0; i < len; i += step) indices.push(i);
    if (indices[indices.length - 1] !== len - 1) indices.push(len - 1);

    const rawVel = activity.streams?.velocitySmooth;
    const rawHr = activity.streams?.heartrate;
    const rawPwr = activity.streams?.watts;
    const rawCad = activity.streams?.cadence;
    const rawAlt = activity.streams?.altitude;
    const rawDist = activity.streams?.distance;

    const paceRaw = indices.map((idx) => {
      const v = rawVel?.[idx];
      const minSecsKm = isCycling ? 40 : 120;
      return v != null && v > 0.6 ? Math.min(720, Math.max(minSecsKm, 1000 / v)) : undefined;
    });
    const hrRaw = indices.map((idx) => {
      const h = rawHr?.[idx];
      return h != null && h > 35 ? h : undefined;
    });
    const pwrRaw = indices.map((idx) => {
      const w = rawPwr?.[idx];
      return w != null && w > 0 ? w : undefined;
    });
    const cadRaw = indices.map((idx) => {
      const c = rawCad?.[idx];
      return c != null && c > 20 ? c : undefined;
    });
    const elevRaw = indices.map((idx) => {
      const a = rawAlt?.[idx];
      return a != null && Number.isFinite(a) ? a : undefined;
    });

    const winPts = smoothSecs === 1 ? 1 : smoothSecs === 3 ? 3 : smoothSecs === 10 ? 7 : 13;
    const pS = smoothSeries(paceRaw, winPts);
    const hS = smoothSeries(hrRaw, winPts);
    const wS = smoothSeries(pwrRaw, winPts);
    const cS = smoothSeries(cadRaw, winPts);
    const eS = smoothSeries(elevRaw, 3);

    const totalDistFallback = Math.max(1, activity.distanceMeters || 1000);
    const totalSecsFallback = Math.max(1, rawTime[len - 1] || activity.movingTimeSecs || 60);

    const pts: SamplePt[] = indices.map((rawIdx, k) => ({
      t: rawTime[rawIdx] ?? 0,
      dist:
        rawDist?.[rawIdx] != null
          ? rawDist[rawIdx]
          : ((rawTime[rawIdx] ?? 0) / totalSecsFallback) * totalDistFallback,
      paceSecsPerKm: pS[k],
      hr: hS[k],
      pwr: wS[k],
      cad: cS[k],
      elev: eS[k],
    }));

    const maxT = Math.max(1, pts[pts.length - 1]?.t || totalSecsFallback);
    const maxD = Math.max(1, pts[pts.length - 1]?.dist || totalDistFallback);
    return {
      samples: pts,
      hasStreams: true,
      totalX: xAxisMode === 'DISTANCE' ? maxD : maxT,
    };
  }, [activity, smoothSecs, xAxisMode]);

  const W = 1080;
  const mainH = layoutMode === 'STACKED' ? 196 : 158;
  const subH = showCadSubLane && hasStreams ? 50 : 0;
  const totalH = mainH + subH + 20;
  const padL = 46;
  const padR = 64;
  const padT = 20;
  const plotW = W - padL - padR;

  const bounds = useMemo(() => {
    const paces = samples.map((s) => s.paceSecsPerKm).filter((v): v is number => v != null);
    const hrs = samples.map((s) => s.hr).filter((v): v is number => v != null);
    const pwrs = samples.map((s) => s.pwr).filter((v): v is number => v != null);
    const cads = samples.map((s) => s.cad).filter((v): v is number => v != null);
    const elevs = samples.map((s) => s.elev).filter((v): v is number => v != null);

    const minPaceFloor = isCycling ? 40 : 130;
    return {
      minPace: paces.length ? Math.max(minPaceFloor, Math.min(...paces) - (isCycling ? 6 : 12)) : isCycling ? 90 : 200,
      maxPace: paces.length ? Math.min(620, Math.max(...paces) + 18) : isCycling ? 220 : 340,
      minHr: hrs.length ? Math.max(60, Math.min(...hrs) - 6) : 115,
      maxHr: hrs.length ? Math.min(215, Math.max(...hrs) + 6) : 185,
      minPwr: pwrs.length ? Math.max(0, Math.min(...pwrs) - 20) : 100,
      maxPwr: pwrs.length ? Math.max(150, Math.max(...pwrs) + 25) : 360,
      minCad: cads.length ? Math.max(40, Math.min(...cads) - 6) : 155,
      maxCad: cads.length ? Math.max(100, Math.max(...cads) + 6) : 195,
      minElev: elevs.length ? Math.min(...elevs) - 4 : 0,
      maxElev: elevs.length ? Math.max(...elevs) + 8 : 50,
    };
  }, [samples]);

  const xAtVal = useCallback(
    (val: number) => padL + Math.max(0, Math.min(1, val / Math.max(1, totalX))) * plotW,
    [totalX, plotW]
  );

  const buildLinePath = useCallback(
    (
      getter: (s: SamplePt) => number | undefined,
      minV: number,
      maxV: number,
      topY: number,
      heightY: number,
      invert = false
    ) => {
      const span = Math.max(1e-3, maxV - minV);
      let d = '';
      let penDown = false;
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i];
        const v = getter(s);
        if (v == null || !Number.isFinite(v)) {
          penDown = false;
          continue;
        }
        const x = xAtVal(xAxisMode === 'DISTANCE' ? s.dist : s.t);
        const norm = Math.max(0, Math.min(1, (v - minV) / span));
        const y = topY + (invert ? norm : 1 - norm) * heightY;
        d += `${penDown ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
        penDown = true;
      }
      return d.trim();
    },
    [samples, xAtVal, xAxisMode]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!hasStreams || samples.length === 0 || !svgWrapRef.current) return;
      const rect = svgWrapRef.current.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
      const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
      const idx = Math.min(samples.length - 1, Math.max(0, Math.round(frac * (samples.length - 1))));
      const pt = samples[idx];
      const cx = xAtVal(xAxisMode === 'DISTANCE' ? pt.dist : pt.t);

      if (crosshairRef.current) {
        crosshairRef.current.setAttribute('x1', cx.toFixed(1));
        crosshairRef.current.setAttribute('x2', cx.toFixed(1));
        crosshairRef.current.setAttribute('opacity', '0.85');
      }

      const activeIv = intervals.find((iv) => pt.t >= iv.startSec && pt.t <= iv.endSec);
      if (roSegRef.current) {
        roSegRef.current.textContent = activeIv ? activeIv.label.toUpperCase() : 'SESSION';
      }
      if (roTimeRef.current) {
        roTimeRef.current.textContent =
          xAxisMode === 'DISTANCE'
            ? formatDistance(pt.dist, distanceUnit)
            : formatStopwatch(Math.round(pt.t));
      }
      if (roPaceRef.current) {
        roPaceRef.current.textContent = formatPrimaryMotion(pt.paceSecsPerKm);
      }
      if (roHrRef.current) {
        roHrRef.current.textContent = pt.hr != null ? `${Math.round(pt.hr)} bpm` : '—';
      }
      if (roPwrRef.current) {
        roPwrRef.current.textContent = pt.pwr != null ? `${Math.round(pt.pwr)} W` : '—';
      }
      if (roCadRef.current) {
        roCadRef.current.textContent = pt.cad != null ? `${Math.round(pt.cad)} spm` : '—';
      }
      if (roElevRef.current) {
        roElevRef.current.textContent =
          pt.elev != null
            ? distanceUnit === 'mi'
              ? `${Math.round(pt.elev * 3.28084)} ft`
              : `${Math.round(pt.elev)} m`
            : '—';
      }

      if (onHoverStreamIndex && activity.streams?.time?.length) {
        const rawIdx = Math.round(frac * (activity.streams.time.length - 1));
        onHoverStreamIndex(rawIdx);
      }
    },
    [hasStreams, samples, plotW, xAtVal, xAxisMode, intervals, distanceUnit, splitUnit, onHoverStreamIndex, activity.streams?.time?.length]
  );

  const handleMouseLeave = useCallback(() => {
    if (crosshairRef.current) {
      crosshairRef.current.setAttribute('opacity', '0');
    }
    onHoverStreamIndex?.(null);
  }, [onHoverStreamIndex]);

  // Reference guides (LT2 / Target Pace)
  const thPace = targetPaceSecsPerKm || athleteProfile?.thresholdPaceSecsPerKm;
  const lthr = athleteProfile?.runLthr || athleteProfile?.lthr;

  // Discrete Lap Step-Timeline fallback when 1Hz wearable streams are absent (Official FAT / Coach Stopwatch)
  if (!hasStreams) {
    const totalDur = Math.max(
      1,
      intervals.reduce((acc, r) => acc + r.durationSecs, 0) || activity.movingTimeSecs || 60
    );
    const validPaces = intervals
      .map((r) => r.paceSecsPerKm)
      .filter((p): p is number => p != null && p > 0);
    const minP = validPaces.length ? Math.min(...validPaces) * 0.92 : 180;
    const maxP = validPaces.length ? Math.max(...validPaces) * 1.12 : 340;
    let cursorX = 0;

    return (
      <div
        data-testid="studio-discrete-step-timeline"
        className="border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] text-[11px] font-mono">
          <span className="font-bold text-[#B83A24] dark:text-[#E05238]">
            DISCRETE LAP STEP-TIMELINE
          </span>
          <span className="text-ap-muted dark:text-ap-muted-dark">
            Click any interval block or split row to lock highlight
          </span>
        </div>
        <div className="px-2.5 py-2" style={{ height: 'clamp(175px, 23vh, 224px)' }}>
          <svg
            viewBox={`0 0 ${W} 180`}
            preserveAspectRatio="none"
            className="w-full h-full block"
            role="img"
            aria-label="Discrete lap split step timeline"
          >
            {[0.25, 0.5, 0.75].map((f) => (
              <line
                key={f}
                x1={padL}
                x2={W - 12}
                y1={16 + f * 136}
                y2={16 + f * 136}
                stroke="var(--mr-wb-hairline)"
                strokeWidth="1"
              />
            ))}
            {intervals.map((iv) => {
              const x1 = padL + (cursorX / totalDur) * (W - padL - 12);
              const bw = Math.max(12, (iv.durationSecs / totalDur) * (W - padL - 12) - 3);
              cursorX += iv.durationSecs;
              const pace = iv.paceSecsPerKm || (minP + maxP) / 2;
              const normFast = Math.max(0.14, Math.min(0.95, 1 - (pace - minP) / Math.max(1, maxP - minP)));
              const barH = normFast * 132;
              const y = 152 - barH;
              const isSelected = selectedIntervalId === iv.id;
              return (
                <g
                  key={iv.id}
                  onClick={() => onSelectInterval(isSelected ? null : iv.id)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x1}
                    y={y}
                    width={bw}
                    height={barH}
                    rx="2"
                    fill={
                      isSelected
                        ? '#D8FF2A'
                        : iv.isWork
                          ? 'var(--mr-wb-clay)'
                          : 'var(--mr-wb-pine)'
                    }
                    opacity={isSelected ? 1 : iv.isWork ? 0.88 : 0.42}
                  />
                  {bw > 38 && (
                    <text
                      x={x1 + bw / 2}
                      y={Math.max(14, y - 4)}
                      textAnchor="middle"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="10"
                      fontWeight="700"
                      fill="currentColor"
                      className="hidden md:inline"
                    >
                      {formatPrimaryMotion(iv.paceSecsPerKm)}
                    </text>
                  )}
                </g>
              );
            })}
            <text x={6} y={24} fontFamily="JetBrains Mono, monospace" fontSize="10" fill="currentColor" opacity="0.65" className="hidden md:inline">
              Fast
            </text>
            <text x={6} y={152} fontFamily="JetBrains Mono, monospace" fontSize="10" fill="currentColor" opacity="0.65" className="hidden md:inline">
              Easy
            </text>
          </svg>
          <div className="md:hidden flex items-center justify-between text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark pt-1">
            <span>Fast top</span>
            <span>Easy bottom</span>
          </div>
        </div>
      </div>
    );
  }

  // Build paths for active streams
  const mainPlotH = mainH - padT - 6;
  const subTopY = mainH + 4;
  const subPlotH = Math.max(1, subH - 8);

  const pacePath =
    showPace && layoutMode === 'OVERLAY'
      ? buildLinePath((s) => s.paceSecsPerKm, bounds.minPace, bounds.maxPace, padT, mainPlotH, true)
      : '';
  const hrPath =
    showHr && physiology.hasRealHr && layoutMode === 'OVERLAY'
      ? buildLinePath((s) => s.hr, bounds.minHr, bounds.maxHr, padT, mainPlotH, false)
      : '';
  const pwrPath =
    showPower && physiology.hasRealPower && layoutMode === 'OVERLAY'
      ? buildLinePath((s) => s.pwr, bounds.minPwr, bounds.maxPwr, padT, mainPlotH, false)
      : '';

  const lastXPos =
    samples.length > 1
      ? xAtVal(xAxisMode === 'DISTANCE' ? samples[samples.length - 1].dist : samples[samples.length - 1].t).toFixed(1)
      : `${padL}`;
  const mainBaseY = (padT + mainPlotH).toFixed(1);
  const paceArea = pacePath && samples.length > 1 ? `${pacePath} L${lastXPos},${mainBaseY} L${padL},${mainBaseY} Z` : '';
  const hrArea = hrPath && samples.length > 1 ? `${hrPath} L${lastXPos},${mainBaseY} L${padL},${mainBaseY} Z` : '';

  const elevSubPath =
    showCadSubLane && physiology.hasRealElev
      ? buildLinePath((s) => s.elev, bounds.minElev, bounds.maxElev, subTopY, subPlotH, false)
      : '';
  const elevSubArea =
    elevSubPath && samples.length > 1
      ? `${elevSubPath} L${xAtVal(xAxisMode === 'DISTANCE' ? samples[samples.length - 1].dist : samples[samples.length - 1].t).toFixed(1)},${(subTopY + subPlotH).toFixed(1)} L${padL},${(subTopY + subPlotH).toFixed(1)} Z`
      : '';
  const cadSubPath =
    showCadSubLane && physiology.hasRealCadence
      ? buildLinePath((s) => s.cad, bounds.minCad, bounds.maxCad, subTopY, subPlotH, false)
      : '';

  // Stacked lanes (borrowed from Option C for >3 stream inspection)
  const stackedTracks = [
    showPace
      ? {
          key: 'pace',
          label: isCycling ? 'SPEED' : 'PACE',
          color: 'var(--mr-stream-pace)',
          min: bounds.minPace,
          max: bounds.maxPace,
          invert: true,
          get: (s: SamplePt) => s.paceSecsPerKm,
          topLbl: formatPrimaryMotion(bounds.minPace),
          botLbl: formatPrimaryMotion(bounds.maxPace),
        }
      : null,
    showHr && physiology.hasRealHr
      ? {
          key: 'hr',
          label: 'HR',
          color: 'var(--mr-stream-hr)',
          min: bounds.minHr,
          max: bounds.maxHr,
          invert: false,
          get: (s: SamplePt) => s.hr,
          topLbl: `${Math.round(bounds.maxHr)}`,
          botLbl: `${Math.round(bounds.minHr)}`,
        }
      : null,
    showPower && physiology.hasRealPower
      ? {
          key: 'pwr',
          label: 'PWR',
          color: 'var(--mr-stream-pwr)',
          min: bounds.minPwr,
          max: bounds.maxPwr,
          invert: false,
          get: (s: SamplePt) => s.pwr,
          topLbl: `${Math.round(bounds.maxPwr)}W`,
          botLbl: `${Math.round(bounds.minPwr)}W`,
        }
      : null,
  ].filter((t): t is NonNullable<typeof t> => t !== null);

  const thPaceY =
    layoutMode === 'OVERLAY' && showPace && thPace && thPace >= bounds.minPace && thPace <= bounds.maxPace
      ? padT + ((thPace - bounds.minPace) / Math.max(1, bounds.maxPace - bounds.minPace)) * mainPlotH
      : null;

  const lthrY =
    layoutMode === 'OVERLAY' && showHr && physiology.hasRealHr && lthr && lthr >= bounds.minHr && lthr <= bounds.maxHr
      ? padT + (1 - (lthr - bounds.minHr) / Math.max(1, bounds.maxHr - bounds.minHr)) * mainPlotH
      : null;

  return (
    <div
      data-testid="studio-telemetry-chart"
      className="border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] shrink-0"
    >
      {/* Live Imperative Hover Readout + Stream Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1 border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] text-[11px] font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <span ref={roSegRef} className="font-bold text-[#B83A24] dark:text-[#E05238]">
            ALL SESSION
          </span>
          <span>
            <span className="text-ap-muted dark:text-ap-muted-dark mr-1">
              {xAxisMode === 'DISTANCE' ? 'DIST' : 'TIME'}
            </span>
            <strong ref={roTimeRef}>{formatStopwatch(activity.movingTimeSecs || 0)}</strong>
          </span>
          {showPace && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--mr-stream-pace)' }} />
              <strong ref={roPaceRef}>{formatPrimaryMotion(activity.avgPaceSecsPerKm)}</strong>
            </span>
          )}
          {showHr && physiology.hasRealHr && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--mr-stream-hr)' }} />
              <strong ref={roHrRef}>{Math.round(activity.avgHr)} bpm</strong>
            </span>
          )}
          {showPower && physiology.hasRealPower && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--mr-stream-pwr)' }} />
              <strong ref={roPwrRef}>{Math.round(activity.avgPower || activity.normalizedPower || 0)} W</strong>
            </span>
          )}
          {showCadSubLane && physiology.hasRealCadence && (
            <span className="hidden md:inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--mr-stream-cad)' }} />
              <strong ref={roCadRef}>{Math.round(activity.avgCadence || 0)} spm</strong>
            </span>
          )}
          {showCadSubLane && physiology.hasRealElev && (
            <span className="hidden md:inline">
              <span className="text-ap-muted dark:text-ap-muted-dark mr-1">EL</span>
              <strong ref={roElevRef}>
                +{Math.round(distanceUnit === 'mi' ? (activity.elevationGainMeters || 0) * 3.28084 : activity.elevationGainMeters || 0)}{' '}
                {distanceUnit === 'mi' ? 'ft' : 'm'}
              </strong>
            </span>
          )}
        </div>

        {/* Unified Domus Monochrome Underline Metric Toggle Row + Subtle Secondary Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 w-full pt-0.5">
          <div className="flex items-center gap-3.5" role="tablist" aria-label="Active telemetry streams">
            <button
              type="button"
              role="tab"
              aria-selected={showPace}
              data-testid="studio-stream-pace"
              onClick={() => setShowPace((v) => !v)}
              className={`min-h-[44px] sm:min-h-[26px] px-0.5 border-b-[1.5px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                showPace
                  ? 'border-[#1D4ED8] text-[#121413] dark:text-[#F6F3EC] dark:border-[#60A5FA]'
                  : 'border-transparent text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
              }`}
            >
              {isCycling ? 'Speed' : 'Pace'}
            </button>
            {physiology.hasRealHr && (
              <button
                type="button"
                role="tab"
                aria-selected={showHr}
                data-testid="studio-stream-hr"
                onClick={() => setShowHr((v) => !v)}
                className={`min-h-[44px] sm:min-h-[26px] px-0.5 border-b-[1.5px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  showHr
                    ? 'border-[#B83A24] text-[#121413] dark:text-[#F6F3EC] dark:border-[#F07A65]'
                    : 'border-transparent text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                HR
              </button>
            )}
            {physiology.hasRealPower && (
              <button
                type="button"
                role="tab"
                aria-selected={showPower}
                data-testid="studio-stream-pwr"
                onClick={() => setShowPower((v) => !v)}
                className={`min-h-[44px] sm:min-h-[26px] px-0.5 border-b-[1.5px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  showPower
                    ? 'border-[#7C3AED] text-[#121413] dark:text-[#F6F3EC] dark:border-[#D8FF2A]'
                    : 'border-transparent text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                Power
              </button>
            )}
            {(physiology.hasRealCadence || physiology.hasRealElev) && (
              <button
                type="button"
                role="tab"
                aria-selected={showCadSubLane}
                data-testid="studio-stream-sublane"
                onClick={() => setShowCadSubLane((v) => !v)}
                className={`min-h-[44px] sm:min-h-[26px] px-0.5 border-b-[1.5px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  showCadSubLane
                    ? 'border-[#1E4D36] text-[#121413] dark:text-[#F6F3EC] dark:border-[#86EFAC]'
                    : 'border-transparent text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                {physiology.hasRealElev && !physiology.hasRealCadence ? 'Elev' : 'Cad/Elev'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setLayoutMode((m) => (m === 'OVERLAY' ? 'STACKED' : 'OVERLAY'))}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[26px] !px-2.5 !py-0.5 !text-[11px] font-medium cursor-pointer whitespace-nowrap"
              title="Switch between overlaid dual-axis and stacked individual stream tracks"
            >
              {layoutMode === 'OVERLAY' ? 'Stacked' : 'Overlay'}
            </button>
            <button
              type="button"
              onClick={() => setXAxisMode((x) => (x === 'TIME' ? 'DISTANCE' : 'TIME'))}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[26px] !px-2.5 !py-0.5 !text-[11px] font-medium cursor-pointer whitespace-nowrap"
              title="Toggle X-axis between elapsed time and distance"
            >
              {xAxisMode === 'TIME' ? 'Time' : 'Dist'}
            </button>
            <select
              aria-label="Chart smoothing window"
              value={smoothSecs}
              onChange={(e) => setSmoothSecs(Number(e.target.value) as 1 | 3 | 10 | 30)}
              className="min-h-[44px] sm:min-h-[24px] px-1.5 bg-transparent border-b border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC] font-mono text-[11px] cursor-pointer"
            >
              <option value={1}>1s</option>
              <option value={3}>3s</option>
              <option value={10}>10s</option>
              <option value={30}>30s</option>
            </select>
          </div>
        </div>
      </div>

      {/* Synchronized Multi-Stream SVG Canvas */}
      <div
        ref={svgWrapRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="w-full relative select-none cursor-crosshair"
        style={{ height: 'clamp(185px, 24vh, 240px)' }}
      >
        <svg
          viewBox={`0 0 ${W} ${totalH}`}
          preserveAspectRatio="none"
          className="w-full h-full block"
          role="img"
          aria-label="Synchronized multi-stream activity telemetry"
        >
          <defs>
            <linearGradient id="mr-studio-pace-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--mr-stream-pace)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--mr-stream-pace)" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="mr-studio-hr-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--mr-stream-hr)" stopOpacity="0.14" />
              <stop offset="100%" stopColor="var(--mr-stream-hr)" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {/* Detected Work Interval Shaded Bands + Clickable Top Chips */}
          {intervals
            .filter((iv) => iv.isWork)
            .map((iv, k) => {
              const totalTime = Math.max(1, samples[samples.length - 1]?.t || activity.movingTimeSecs || 1);
              const sFrac = iv.startSec / totalTime;
              const eFrac = iv.endSec / totalTime;
              const x1 = padL + Math.max(0, Math.min(1, sFrac)) * plotW;
              const x2 = padL + Math.max(0, Math.min(1, eFrac)) * plotW;
              const bw = Math.max(14, x2 - x1);
              const isSelected = selectedIntervalId === iv.id;
              return (
                <g
                  key={iv.id}
                  onClick={() => onSelectInterval(isSelected ? null : iv.id)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x1}
                    y={padT}
                    width={bw}
                    height={mainPlotH + subH}
                    fill={isSelected ? 'rgba(184, 58, 36, 0.16)' : 'rgba(184, 58, 36, 0.055)'}
                  />
                  <rect
                    x={x1}
                    y={3}
                    width={bw}
                    height={14}
                    rx="2"
                    fill={isSelected ? 'var(--mr-wb-clay)' : 'var(--mr-wb-inset)'}
                    stroke="var(--mr-wb-hairline)"
                  />
                  {bw >= 44 && (
                    <text
                      x={x1 + bw / 2}
                      y={13}
                      textAnchor="middle"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="9.5"
                      fontWeight="700"
                      fill={isSelected ? '#FFFFFF' : 'currentColor'}
                      className="hidden md:inline"
                    >
                      W{k + 1} · {formatPrimaryMotion(iv.paceSecsPerKm)}
                    </text>
                  )}
                </g>
              );
            })}

          {layoutMode === 'OVERLAY' ? (
            <>
              {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                <line
                  key={f}
                  x1={padL}
                  x2={padL + plotW}
                  y1={padT + f * mainPlotH}
                  y2={padT + f * mainPlotH}
                  stroke="var(--mr-wb-hairline)"
                  strokeWidth="1"
                  opacity="0.7"
                />
              ))}

              {/* Target / Threshold Guide Lines */}
              {thPaceY != null && (
                <line
                  x1={padL}
                  x2={padL + plotW}
                  y1={thPaceY}
                  y2={thPaceY}
                  stroke="var(--mr-wb-pine)"
                  strokeWidth="1"
                  strokeDasharray="4,3"
                  opacity="0.75"
                />
              )}
              {lthrY != null && (
                <line
                  x1={padL}
                  x2={padL + plotW}
                  y1={lthrY}
                  y2={lthrY}
                  stroke="var(--mr-stream-hr)"
                  strokeWidth="1"
                  strokeDasharray="2,3"
                  opacity="0.45"
                />
              )}

              {pwrPath && (
                <path d={pwrPath} fill="none" stroke="var(--mr-stream-pwr)" strokeWidth="1.5" opacity="0.88" />
              )}
              {paceArea && <path d={paceArea} fill="url(#mr-studio-pace-grad)" pointerEvents="none" />}
              {hrArea && <path d={hrArea} fill="url(#mr-studio-hr-grad)" pointerEvents="none" />}
              {pacePath && (
                <path d={pacePath} fill="none" stroke="var(--mr-stream-pace)" strokeWidth="1.9" />
              )}
              {hrPath && (
                <path d={hrPath} fill="none" stroke="var(--mr-stream-hr)" strokeWidth="1.8" />
              )}

              {/* Left Y-Axis (HR or Power) & Right Y-Axis (Inverted Pace) — Desktop SVG, Mobile HTML overlay below */}
              <g fontFamily="JetBrains Mono, monospace" fontSize="9.5" fill="currentColor" opacity="0.62" className="hidden md:inline">
                {physiology.hasRealHr && (
                  <>
                    <text x={padL - 5} y={padT + 4} textAnchor="end">{Math.round(bounds.maxHr)}</text>
                    <text x={padL - 5} y={padT + mainPlotH * 0.5 + 3} textAnchor="end">{Math.round((bounds.maxHr + bounds.minHr) / 2)}</text>
                    <text x={padL - 5} y={padT + mainPlotH} textAnchor="end">{Math.round(bounds.minHr)}</text>
                  </>
                )}
                {showPace && (
                  <>
                    <text x={padL + plotW + 5} y={padT + 4}>{formatPrimaryMotion(bounds.minPace)}</text>
                    <text x={padL + plotW + 5} y={padT + mainPlotH * 0.5 + 3}>{formatPrimaryMotion((bounds.minPace + bounds.maxPace) / 2, false)}</text>
                    <text x={padL + plotW + 5} y={padT + mainPlotH}>{formatPrimaryMotion(bounds.maxPace, false)}</text>
                  </>
                )}
              </g>
            </>
          ) : (
            /* Stacked Track Mode */
            stackedTracks.map((tr, idx) => {
              const laneH = mainPlotH / Math.max(1, stackedTracks.length);
              const y0 = padT + idx * laneH;
              const d = buildLinePath(tr.get, tr.min, tr.max, y0 + 3, laneH - 6, tr.invert);
              return (
                <g key={tr.key}>
                  <line x1={0} x2={W} y1={y0 + laneH} y2={y0 + laneH} stroke="var(--mr-wb-hairline)" strokeWidth="1" />
                  <text x={4} y={y0 + 13} fontFamily="JetBrains Mono, monospace" fontSize="9.5" fontWeight="700" fill={tr.color} className="hidden md:inline">
                    {tr.label}
                  </text>
                  <text x={padL + plotW + 4} y={y0 + 11} fontFamily="JetBrains Mono, monospace" fontSize="9" fill="currentColor" opacity="0.6" className="hidden md:inline">
                    {tr.topLbl}
                  </text>
                  <text x={padL + plotW + 4} y={y0 + laneH - 4} fontFamily="JetBrains Mono, monospace" fontSize="9" fill="currentColor" opacity="0.6" className="hidden md:inline">
                    {tr.botLbl}
                  </text>
                  {d && <path d={d} fill="none" stroke={tr.color} strokeWidth="1.65" />}
                </g>
              );
            })
          )}

          {/* Synced Lower Sub-Lane: Cadence + Elevation Profile */}
          {showCadSubLane && subH > 0 && (
            <g>
              <line x1={0} x2={W} y1={mainH} y2={mainH} stroke="var(--mr-wb-hairline-strong)" strokeWidth="1" />
              <text x={6} y={subTopY + 12} fontFamily="JetBrains Mono, monospace" fontSize="9" fontWeight="700" fill="var(--mr-stream-cad)" className="hidden md:inline">
                CAD/EL
              </text>
              {elevSubArea && <path d={elevSubArea} fill="var(--mr-stream-elev-fill)" />}
              {elevSubPath && <path d={elevSubPath} fill="none" stroke="var(--mr-stream-elev-stroke)" strokeWidth="1" />}
              {cadSubPath && (
                <path d={cadSubPath} fill="none" stroke="var(--mr-stream-cad)" strokeWidth="1.25" strokeDasharray="3,2" />
              )}
            </g>
          )}

          {/* X-Axis Ticks (Desktop SVG; Mobile uses crisp HTML row below) */}
          <g fontFamily="JetBrains Mono, monospace" fontSize="9.5" fill="currentColor" opacity="0.6" className="hidden md:inline">
            {[0, 0.2, 0.4, 0.6, 0.8, 1].map((frac) => {
              const v = totalX * frac;
              const lbl =
                xAxisMode === 'DISTANCE'
                  ? formatDistance(v, distanceUnit)
                  : formatStopwatch(Math.round(v));
              return (
                <text key={frac} x={padL + frac * plotW} y={totalH - 5} textAnchor="middle">
                  {lbl}
                </text>
              );
            })}
          </g>

          {/* Imperative 60fps Vertical Crosshair */}
          <line
            ref={crosshairRef}
            x1={padL}
            x2={padL}
            y1={padT}
            y2={mainH + subH}
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="3,2"
            opacity="0"
          />
        </svg>

        {/* Mobile (<768px): Crisp HTML Y-axis corner badges & X-axis rail (>=11px native text) */}
        {layoutMode === 'OVERLAY' && (
          <>
            {physiology.hasRealHr && (
              <div className="md:hidden pointer-events-none absolute top-1 left-2 text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark bg-[var(--mr-wb-surface)]/90 px-1 rounded">
                {Math.round(bounds.maxHr)} bpm
              </div>
            )}
            {showPace && (
              <div className="md:hidden pointer-events-none absolute top-1 right-2 text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark bg-[var(--mr-wb-surface)]/90 px-1 rounded">
                {formatPrimaryMotion(bounds.minPace)}
              </div>
            )}
          </>
        )}
      </div>
      <div className="md:hidden flex items-center justify-between px-3 py-1 border-t border-[var(--mr-wb-hairline)] text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
        {[0, 0.33, 0.67, 1].map((frac) => {
          const v = totalX * frac;
          return (
            <span key={frac}>
              {xAxisMode === 'DISTANCE'
                ? formatDistance(v, distanceUnit)
                : formatStopwatch(Math.round(v))}
            </span>
          );
        })}
      </div>
    </div>
  );
};
