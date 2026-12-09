import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AthleteProfile, DistanceUnit, UnifiedActivity } from '../../types';
import {
  computeHeadToHeadComparison,
  type ComputedActivitySplit,
  type HeadToHeadComparisonResult,
} from '../../physiology/workoutReviewAndProgressEngine';
import { formatCyclingSpeed, formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';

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
  athleteProfile?: AthleteProfile | null;
  dualTrack?: boolean;
  comparison?: HeadToHeadComparisonResult | null;
  selectedSplit?: ComputedActivitySplit | null;
  highlightWindowFrac?: [number, number] | null;
  zoomFracRange?: [number, number] | null;
  onZoomFracRangeChange?: (range: [number, number] | null) => void;
  scrubFrac?: number | null;
  onScrubFracChange?: (frac: number | null) => void;
  pinnedFrac?: number | null;
  onPinnedFracChange?: (frac: number | null) => void;
  safeSportHideWeight?: boolean;
  isLoadingStreams?: boolean;
}

function downsampleActivityStreams(
  act: UnifiedActivity,
  targetCount = 220,
  zoomRange: [number, number] | null = null
): SampledStreamPoint[] {
  const s = act.streams;
  if (!s || !Array.isArray(s.time) || s.time.length < 2) return [];
  const rawLen = s.time.length;
  const t0 = s.time[0] || 0;
  const d0 = s.distance?.[0] || 0;
  const totalT = Math.max(1, (s.time[rawLen - 1] || t0 + 1) - t0);

  let idxStart = 0;
  let idxEnd = rawLen - 1;
  if (zoomRange) {
    const z0 = Math.max(0, Math.min(0.98, zoomRange[0]));
    const z1 = Math.max(z0 + 0.02, Math.min(1, zoomRange[1]));
    const tTarget0 = t0 + z0 * totalT;
    const tTarget1 = t0 + z1 * totalT;
    while (idxStart < rawLen - 2 && (s.time[idxStart] || t0) < tTarget0) idxStart++;
    idxEnd = idxStart + 1;
    while (idxEnd < rawLen - 1 && (s.time[idxEnd] || t0) < tTarget1) idxEnd++;
  }

  const sliceLen = Math.max(2, idxEnd - idxStart + 1);
  const count = Math.min(targetCount, sliceLen);
  const out: SampledStreamPoint[] = [];

  for (let i = 0; i < count; i++) {
    const rawIdx = Math.min(
      idxEnd,
      idxStart + Math.round((i / Math.max(1, count - 1)) * (sliceLen - 1))
    );
    const t = Math.max(0, Math.round((s.time[rawIdx] || t0) - t0));
    const dist =
      s.distance && s.distance[rawIdx] != null ? Math.max(0, s.distance[rawIdx] - d0) : 0;
    const vel = s.velocitySmooth?.[rawIdx];
    const minSecsKm = act.sportCategory === 'Cycling' ? 40 : 105;
    const paceSecsKm =
      vel != null && vel > 0.35 ? Math.min(1200, Math.max(minSecsKm, Math.round(1000 / vel))) : null;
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
  plotW: number,
  plotH: number,
  padX: number,
  padY: number,
  invertY = false
): { line: string; area: string } {
  const span = Math.max(1e-3, maxV - minV);
  let d = '';
  let firstX = '';
  let lastX = '';
  let started = false;
  const bottomY = (padY + plotH).toFixed(1);

  for (let i = 0; i < pts.length; i++) {
    const val = getVal(pts[i]);
    if (val == null || !Number.isFinite(val)) {
      started = false;
      continue;
    }
    const x = padX + (i / Math.max(1, pts.length - 1)) * plotW;
    const norm = Math.max(0, Math.min(1, (val - minV) / span));
    const yRatio = invertY ? norm : 1 - norm;
    const y = padY + yRatio * plotH;
    const xStr = x.toFixed(1);
    d += `${started ? 'L' : 'M'}${xStr},${y.toFixed(1)} `;
    if (!firstX) firstX = xStr;
    lastX = xStr;
    started = true;
  }
  const trimmed = d.trim();
  const area =
    trimmed && firstX && lastX ? `${trimmed} L${lastX},${bottomY} L${firstX},${bottomY} Z` : '';
  return { line: trimmed, area };
}

function avgNums(arr: Array<number | null | undefined>): number | null {
  const valid = arr.filter((v): v is number => v != null && Number.isFinite(v) && v > 0);
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
}

export const ActivityStreamCanvas: React.FC<ActivityStreamCanvasProps> = ({
  activity,
  distanceUnit,
  athleteProfile = null,
  dualTrack = true,
  comparison = null,
  selectedSplit = null,
  highlightWindowFrac = null,
  zoomFracRange: controlledZoomRange,
  onZoomFracRangeChange,
  scrubFrac = null,
  onScrubFracChange,
  pinnedFrac: controlledPinnedFrac,
  onPinnedFracChange,
  safeSportHideWeight = false,
  isLoadingStreams = false,
}) => {
  const [internalZoom, setInternalZoom] = useState<[number, number] | null>(null);
  const effectiveZoom = controlledZoomRange !== undefined ? controlledZoomRange : internalZoom;
  const setZoomRange = (next: [number, number] | null) => {
    setInternalZoom(next);
    onZoomFracRangeChange?.(next);
  };

  const [xAxisMode, setXAxisMode] = useState<'TIME' | 'DIST'>('TIME');
  const [internalPinnedFrac, setInternalPinnedFrac] = useState<number | null>(null);
  const pinnedFrac =
    controlledPinnedFrac !== undefined ? controlledPinnedFrac : internalPinnedFrac;
  const setPinnedFrac = (next: number | null) => {
    setInternalPinnedFrac(next);
    onPinnedFracChange?.(next);
  };
  const [brushDrag, setBrushDrag] = useState<{ startFrac: number; endFrac: number } | null>(null);
  const dragStartRef = useRef<{ localFrac: number; clientX: number } | null>(null);

  const [enabledSeries, setEnabledSeries] = useState<Record<StreamSeriesKey, boolean>>({
    pace: true,
    power: true,
    hr: true,
    elev: true,
    cadence: false,
  });

  useEffect(() => {
    setInternalPinnedFrac(null);
    setBrushDrag(null);
    dragStartRef.current = null;
  }, [activity.id, comparison?.actB.id]);

  useEffect(() => {
    if (pinnedFrac == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInternalPinnedFrac(null);
        onPinnedFracChange?.(null);
        onScrubFracChange?.(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pinnedFrac, onPinnedFracChange, onScrubFracChange]);

  const isCycling = activity.sportCategory === 'Cycling';
  const formatPrimaryMotion = (secsPerKm: number | undefined, includeUnit = true) =>
    isCycling
      ? formatCyclingSpeed(secsPerKm, distanceUnit, includeUnit)
      : includeUnit
        ? formatPace(secsPerKm, distanceUnit)
        : formatPace(secsPerKm, distanceUnit).replace(/\/(mi|km)/, '');

  const sampled = useMemo(
    () => downsampleActivityStreams(activity, 220, effectiveZoom),
    [activity, effectiveZoom]
  );

  const activeComparisonPts = useMemo(() => {
    if (!comparison) return [];
    if (!effectiveZoom) return comparison.points;
    return computeHeadToHeadComparison(
      comparison.actA,
      comparison.actB,
      distanceUnit,
      effectiveZoom,
      96
    ).points;
  }, [comparison, effectiveZoom, distanceUnit]);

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

  const toggleSeries = (key: StreamSeriesKey) => {
    setEnabledSeries((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeWindow = useMemo<[number, number] | null>(() => {
    if (highlightWindowFrac) return highlightWindowFrac;
    if (selectedSplit) return [selectedSplit.startFrac, selectedSplit.endFrac];
    return null;
  }, [highlightWindowFrac, selectedSplit]);

  const W = 580;
  const pX = 44;
  const pR = 56;
  const pY = 12;
  const plotW = W - pX - pR;

  const z0 = effectiveZoom ? effectiveZoom[0] : 0;
  const z1 = effectiveZoom ? effectiveZoom[1] : 1;
  const zSpan = Math.max(0.02, z1 - z0);
  const displayScrubFrac = scrubFrac ?? pinnedFrac;

  const panZoom = (dir: -1 | 1) => {
    if (!effectiveZoom) return;
    const step = zSpan * 0.2;
    let next0 = z0 + dir * step;
    let next1 = z1 + dir * step;
    if (next0 < 0) {
      next1 = Math.min(1, zSpan);
      next0 = 0;
    }
    if (next1 > 1) {
      next0 = Math.max(0, 1 - zSpan);
      next1 = 1;
    }
    setZoomRange([Number(next0.toFixed(4)), Number(next1.toFixed(4))]);
  };

  const toLocalFracFromClientX = (clientX: number, rect: DOMRect) => {
    const xInSvg = ((clientX - rect.left) / Math.max(1, rect.width)) * W;
    return Math.max(0, Math.min(1, (xInSvg - pX) / plotW));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const lf = toLocalFracFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
    dragStartRef.current = { localFrac: lf, clientX: e.clientX };
    onScrubFracChange?.(z0 + lf * zSpan);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const lf = toLocalFracFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
    onScrubFracChange?.(z0 + lf * zSpan);
    if (dragStartRef.current) {
      const dxPx = Math.abs(e.clientX - dragStartRef.current.clientX);
      if (dxPx >= 8) {
        try {
          if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }
        } catch {
          // Ignore synthetic JSDOM events without active pointerId
        }
        setBrushDrag({
          startFrac: Math.min(dragStartRef.current.localFrac, lf),
          endFrac: Math.max(dragStartRef.current.localFrac, lf),
        });
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const lf = toLocalFracFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
    if (brushDrag && brushDrag.endFrac - brushDrag.startFrac >= 0.035) {
      const nextZ0 = Math.max(0, Math.min(0.96, z0 + brushDrag.startFrac * zSpan));
      const nextZ1 = Math.min(1, Math.max(nextZ0 + 0.03, z0 + brushDrag.endFrac * zSpan));
      setZoomRange([nextZ0, nextZ1]);
    } else if (dragStartRef.current && Math.abs(e.clientX - dragStartRef.current.clientX) < 8) {
      const pin = Number((z0 + lf * zSpan).toFixed(4));
      setPinnedFrac(pin);
      onScrubFracChange?.(pin);
    }
    dragStartRef.current = null;
    setBrushDrag(null);
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic pointer errors
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartRef.current = null;
    setBrushDrag(null);
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const handlePointerLeave = () => {
    if (dragStartRef.current) return;
    onScrubFracChange?.(pinnedFrac);
  };

  const renderZoomPanControls = () => {
    if (!effectiveZoom) return null;
    return (
      <div className="flex items-center gap-1">
        <div className="mr-detent-bank">
          <button
            type="button"
            disabled={z0 <= 0.005}
            onClick={() => panZoom(-1)}
            aria-label="Pan stream window left"
            className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2 text-[11px] font-mono cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            ‹ Pan
          </button>
          <button
            type="button"
            disabled={z1 >= 0.995}
            onClick={() => panZoom(1)}
            aria-label="Pan stream window right"
            className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2 text-[11px] font-mono cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            Pan ›
          </button>
        </div>
        <button
          type="button"
          data-testid="stream-reset-zoom-btn"
          onClick={() => setZoomRange(null)}
          className="min-h-[44px] sm:min-h-[28px] px-2.5 border border-[#B83A24]/45 text-[11px] font-mono font-bold ap-text-brand cursor-pointer hover:bg-[#B83A24]/10"
        >
          Reset Zoom
        </button>
      </div>
    );
  };

  // ============================================================
  // COMPARE MODE: Stacked 2-Track Telemetry (Pace/Pow + HR/Elev) + Ghost Delta
  // ============================================================
  if (comparison) {
    const pts = activeComparisonPts;
    const cmpHasPace = pts.some((p) => p.paceASecsKm != null || p.paceBSecsKm != null);
    const cmpHasPower =
      !safeSportHideWeight && pts.some((p) => p.powerA != null || p.powerB != null);
    const cmpHasHr = pts.some((p) => p.hrA != null || p.hrB != null);
    const cmpHasElev = pts.some((p) => p.elevAMeters != null || p.elevBMeters != null);

    const paceVals = pts
      .flatMap((p) => [p.paceASecsKm, p.paceBSecsKm])
      .filter((v): v is number => v != null && v > 0);
    const pMin = paceVals.length ? Math.min(...paceVals) - 8 : 180;
    const pMax = paceVals.length ? Math.max(...paceVals) + 8 : 360;

    const powVals = pts
      .flatMap((p) => [p.powerA, p.powerB])
      .filter((v): v is number => v != null && v > 0);
    const wMin = powVals.length ? Math.min(...powVals) - 15 : 100;
    const wMax = powVals.length ? Math.max(...powVals) + 15 : 350;

    const hrVals = pts
      .flatMap((p) => [p.hrA, p.hrB])
      .filter((v): v is number => v != null && v > 35);
    const hMin = hrVals.length ? Math.min(...hrVals) - 5 : 110;
    const hMax = hrVals.length ? Math.max(...hrVals) + 5 : 190;

    const elVals = pts
      .flatMap((p) => [p.elevAMeters, p.elevBMeters])
      .filter((v): v is number => v != null);
    const eMin = elVals.length ? Math.min(...elVals) - 8 : 0;
    const eMax = elVals.length ? Math.max(...elVals) + 12 : 100;

    const ghostVals = pts.map((p) => p.cumTimeDeltaSecs ?? 0);
    const gAbsMax = Math.max(10, ...ghostVals.map((v) => Math.abs(v)));

    const scrubIdx = (() => {
      if (displayScrubFrac == null || pts.length === 0) return null;
      const localF = Math.max(0, Math.min(1, (displayScrubFrac - z0) / zSpan));
      return Math.min(pts.length - 1, Math.max(0, Math.round(localF * (pts.length - 1))));
    })();
    const sp = scrubIdx != null ? pts[scrubIdx] : null;
    const sx =
      scrubIdx != null ? pX + (scrubIdx / Math.max(1, pts.length - 1)) * plotW : null;

    // Common-distance session/window averages (NEVER trailing cooldown!)
    const idleAvgPaceA = avgNums(pts.map((p) => p.paceASecsKm));
    const idleAvgPaceB = avgNums(pts.map((p) => p.paceBSecsKm));
    const idleAvgHrA = avgNums(pts.map((p) => p.hrA));
    const idleAvgHrB = avgNums(pts.map((p) => p.hrB));
    const idleAvgPowA = avgNums(pts.map((p) => p.powerA));
    const idleAvgPowB = avgNums(pts.map((p) => p.powerB));
    const finishDelta = comparison.summary.timeDeltaAtCommonDistSecs;

    const gZeroY = 32;
    const ghostPoints = pts.map((p, i) => {
      const x = pX + (i / Math.max(1, pts.length - 1)) * plotW;
      const val = p.cumTimeDeltaSecs ?? 0;
      const y = Math.max(5, Math.min(59, gZeroY + (val / gAbsMax) * 24));
      return { x, y, val };
    });
    const ghostLine = ghostPoints
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(' ');
    const ghostArea =
      ghostPoints.length >= 2
        ? `${ghostLine} L${ghostPoints[ghostPoints.length - 1].x.toFixed(1)},${gZeroY} L${ghostPoints[0].x.toFixed(1)},${gZeroY} Z`
        : '';

    const renderCompareOverlayRects = (plotH: number) => (
      <>
        {activeWindow && (
          <rect
            x={pX + Math.max(0, (activeWindow[0] - z0) / zSpan) * plotW}
            y={pY}
            width={Math.max(
              6,
              (Math.min(1, (activeWindow[1] - z0) / zSpan) -
                Math.max(0, (activeWindow[0] - z0) / zSpan)) *
                plotW
            )}
            height={plotH}
            fill="#B83A24"
            fillOpacity="0.11"
          />
        )}
        {brushDrag && (
          <rect
            x={pX + brushDrag.startFrac * plotW}
            y={pY}
            width={Math.max(4, (brushDrag.endFrac - brushDrag.startFrac) * plotW)}
            height={plotH}
            fill="#B83A24"
            fillOpacity="0.18"
            stroke="#B83A24"
            strokeWidth="1"
          />
        )}
      </>
    );

    const renderCompareTrackSvg = (
      height: number,
      trackKind: 'T1' | 'T2',
      showXAxis: boolean
    ) => {
      const plotH = height - pY - (showXAxis ? 18 : 6);
      const showPace = trackKind === 'T1' && cmpHasPace && enabledSeries.pace;
      const showPow = trackKind === 'T1' && cmpHasPower && enabledSeries.power;
      const showElev = trackKind === 'T2' && cmpHasElev && enabledSeries.elev;
      const showHr = trackKind === 'T2' && cmpHasHr && enabledSeries.hr;

      const paceA = showPace
        ? buildPolylinePath(pts, (p) => p.paceASecsKm, pMin, pMax, plotW, plotH, pX, pY, true)
        : { line: '', area: '' };
      const paceB = showPace
        ? buildPolylinePath(pts, (p) => p.paceBSecsKm, pMin, pMax, plotW, plotH, pX, pY, true)
        : { line: '', area: '' };
      const powA = showPow
        ? buildPolylinePath(pts, (p) => p.powerA, wMin, wMax, plotW, plotH, pX, pY)
        : { line: '', area: '' };
      const powB = showPow
        ? buildPolylinePath(pts, (p) => p.powerB, wMin, wMax, plotW, plotH, pX, pY)
        : { line: '', area: '' };
      const elevA = showElev
        ? buildPolylinePath(pts, (p) => p.elevAMeters, eMin, eMax, plotW, plotH, pX, pY)
        : { line: '', area: '' };
      const elevB = showElev
        ? buildPolylinePath(pts, (p) => p.elevBMeters, eMin, eMax, plotW, plotH, pX, pY)
        : { line: '', area: '' };
      const hrA = showHr
        ? buildPolylinePath(pts, (p) => p.hrA, hMin, hMax, plotW, plotH, pX, pY)
        : { line: '', area: '' };
      const hrB = showHr
        ? buildPolylinePath(pts, (p) => p.hrB, hMin, hMax, plotW, plotH, pX, pY)
        : { line: '', area: '' };

      const yTop =
        trackKind === 'T1'
          ? showPace && paceVals.length
            ? formatPrimaryMotion(pMin + (isCycling ? 3 : 8))
            : showPow && powVals.length
              ? `${Math.round(wMax - 15)} W`
              : ''
          : showHr && hrVals.length
            ? `${Math.round(hMax - 5)} bpm`
            : showElev && elVals.length
              ? `${Math.round(distanceUnit === 'mi' ? (eMax - 12) * 3.28084 : eMax - 12)} ${distanceUnit === 'mi' ? 'ft' : 'm'}`
              : '';

      const yBot =
        trackKind === 'T1'
          ? showPace && paceVals.length
            ? formatPrimaryMotion(pMax - (isCycling ? 3 : 8), false)
            : showPow && powVals.length
              ? `${Math.round(wMin + 15)}W`
              : ''
          : showHr && hrVals.length
            ? `${Math.round(hMin + 5)}`
            : showElev && elVals.length
              ? `${Math.round(distanceUnit === 'mi' ? (eMin + 8) * 3.28084 : eMin + 8)}`
              : '';

      const yColor =
        trackKind === 'T1'
          ? showPace
            ? '#0284C7'
            : '#D97706'
          : showHr
            ? '#DC2626'
            : '#78716C';

      const secTop =
        trackKind === 'T1' && showPace && showPow && powVals.length
          ? `${Math.round(wMax - 15)}W`
          : trackKind === 'T2' && showHr && showElev && elVals.length
            ? `${Math.round(distanceUnit === 'mi' ? (eMax - 12) * 3.28084 : eMax - 12)}${distanceUnit === 'mi' ? 'ft' : 'm'}`
            : '';
      const secBot =
        trackKind === 'T1' && showPace && showPow && powVals.length
          ? `${Math.round(wMin + 15)}W`
          : trackKind === 'T2' && showHr && showElev && elVals.length
            ? `${Math.round(distanceUnit === 'mi' ? (eMin + 8) * 3.28084 : eMin + 8)}`
            : '';
      const secColor = trackKind === 'T1' ? '#D97706' : '#78716C';

      return (
        <svg
          viewBox={`0 0 ${W} ${height}`}
          className="w-full h-auto block"
          aria-label={
            trackKind === 'T1'
              ? 'Head-to-Head Overlaid Pace and Power Comparison'
              : 'Head-to-Head Overlaid Heart Rate and Elevation Comparison'
          }
        >
          {[0.15, 0.5, 0.85].map((r) => (
            <line
              key={r}
              x1={pX}
              y1={pY + r * plotH}
              x2={pX + plotW}
              y2={pY + r * plotH}
              stroke="currentColor"
              strokeOpacity="0.08"
            />
          ))}

          {renderCompareOverlayRects(plotH)}

          {secTop && (
            <text
              x={pX - 6}
              y={pY + 9}
              fontSize="10.5"
              textAnchor="end"
              fill={secColor}
              fillOpacity="0.9"
              className="font-mono font-semibold tabular-nums"
            >
              {secTop}
            </text>
          )}
          {secBot && (
            <text
              x={pX - 6}
              y={pY + plotH - 1}
              fontSize="10.5"
              textAnchor="end"
              fill={secColor}
              fillOpacity="0.76"
              className="font-mono tabular-nums"
            >
              {secBot}
            </text>
          )}

          {yTop && (
            <text
              x={W - pR + 4}
              y={pY + 9}
              fontSize="11"
              fill={yColor}
              className="font-mono font-semibold tabular-nums"
            >
              {yTop}
            </text>
          )}
          {yBot && (
            <text
              x={W - pR + 4}
              y={pY + plotH}
              fontSize="11"
              fill={yColor}
              fillOpacity="0.82"
              className="font-mono tabular-nums"
            >
              {yBot}
            </text>
          )}

          {elevB.line && (
            <path
              d={elevB.line}
              fill="none"
              stroke="#78716C"
              strokeOpacity="0.55"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
          )}
          {elevA.line && (
            <path
              d={elevA.line}
              fill="none"
              stroke="#78716C"
              strokeOpacity="0.88"
              strokeWidth="1.5"
            />
          )}

          {paceB.line && (
            <path
              d={paceB.line}
              fill="none"
              stroke="#0284C7"
              strokeOpacity="0.55"
              strokeWidth="1.6"
              strokeDasharray="5 3"
            />
          )}
          {paceA.area && <path d={paceA.area} fill="#0284C7" fillOpacity="0.06" />}
          {paceA.line && <path d={paceA.line} fill="none" stroke="#0284C7" strokeWidth="2.1" />}

          {powB.line && (
            <path
              d={powB.line}
              fill="none"
              stroke="#D97706"
              strokeOpacity="0.55"
              strokeWidth="1.4"
              strokeDasharray="5 3"
            />
          )}
          {powA.line && <path d={powA.line} fill="none" stroke="#D97706" strokeWidth="2" />}

          {hrB.line && (
            <path
              d={hrB.line}
              fill="none"
              stroke="#DC2626"
              strokeOpacity="0.55"
              strokeWidth="1.4"
              strokeDasharray="5 3"
            />
          )}
          {hrA.line && <path d={hrA.line} fill="none" stroke="#DC2626" strokeWidth="2" />}

          {sx != null && (
            <line
              x1={sx}
              y1={pY}
              x2={sx}
              y2={pY + plotH}
              stroke="#B83A24"
              strokeWidth={pinnedFrac != null && scrubFrac == null ? '1.6' : '1.2'}
              strokeDasharray={pinnedFrac != null && scrubFrac == null ? undefined : '2 2'}
            />
          )}

          {showXAxis && pts.length >= 2 && (
            <>
              <text
                x={pX}
                y={height - 3}
                fontSize="11"
                className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
              >
                {pts[0]?.label || '0'}
              </text>
              <text
                x={pX + plotW * 0.5}
                y={height - 3}
                fontSize="11"
                textAnchor="middle"
                className="fill-ap-muted dark:fill-ap-muted-dark font-mono"
              >
                Solid: A · Dashed: B
              </text>
              <text
                x={pX + plotW}
                y={height - 3}
                fontSize="11"
                textAnchor="end"
                className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
              >
                {pts[pts.length - 1]?.label || ''}
              </text>
            </>
          )}
        </svg>
      );
    };

    return (
      <div
        data-testid="stream-compare-overlay-chart"
        className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-3 space-y-2"
      >
        {!comparison.runBHasStreams && (
          <div className="px-2.5 py-1.5 border border-[var(--ap-card-border)] text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
            Compare session summary only — baseline lacks 1Hz stream curves (flat dashed pace shown).
          </div>
        )}

        {/* Channel Strip + Zoom/Pan + Pin State */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
          <div className="flex flex-wrap items-center gap-3">
            {cmpHasPace && (
              <button
                type="button"
                onClick={() => toggleSeries('pace')}
                aria-pressed={enabledSeries.pace}
                data-testid="series-toggle-pace"
                className="mr-channel-toggle text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
              >
                <span className="w-2.5 h-1 rounded-xs bg-[#0284C7]" />
                <span>{isCycling ? 'Speed' : 'Pace'}</span>
              </button>
            )}
            {cmpHasPower && (
              <button
                type="button"
                onClick={() => toggleSeries('power')}
                aria-pressed={enabledSeries.power}
                data-testid="series-toggle-power"
                className="mr-channel-toggle text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
              >
                <span className="w-2.5 h-1 rounded-xs bg-[#D97706]" />
                <span>Power</span>
              </button>
            )}
            {cmpHasHr && (
              <button
                type="button"
                onClick={() => toggleSeries('hr')}
                aria-pressed={enabledSeries.hr}
                data-testid="series-toggle-hr"
                className="mr-channel-toggle text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
              >
                <span className="w-2.5 h-1 rounded-xs bg-[#DC2626]" />
                <span>HR</span>
              </button>
            )}
            {cmpHasElev && (
              <button
                type="button"
                onClick={() => toggleSeries('elev')}
                aria-pressed={enabledSeries.elev}
                data-testid="series-toggle-elev"
                className="mr-channel-toggle text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
              >
                <span className="w-2.5 h-1 rounded-xs bg-ap-muted dark:bg-ap-muted-dark" />
                <span>Elev</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pinnedFrac != null && (
              <button
                type="button"
                data-testid="stream-unpin-btn"
                onClick={() => {
                  setPinnedFrac(null);
                  onScrubFracChange?.(null);
                }}
                className="min-h-[44px] sm:min-h-[28px] px-2 border border-[var(--ap-card-border)] text-[11px] font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:border-[#B83A24] cursor-pointer"
              >
                Unpin · Esc
              </button>
            )}
            {renderZoomPanControls()}
          </div>
        </div>

        {/* Compare Readout Bar (Common-Distance Averages when Idle; Live Telemetry when Scrubbed/Pinned) */}
        <div className="font-mono tabular-nums text-[11px] sm:text-xs text-ap-ink dark:text-ap-chalk flex flex-wrap items-center justify-between gap-2">
          {sp ? (
            <span>
              <strong>{pinnedFrac != null && scrubFrac == null ? `${sp.label} (Pinned)` : sp.label}</strong>
              {sp.paceASecsKm != null && (
                <span>
                  {' '}
                  · A {formatPrimaryMotion(sp.paceASecsKm)}
                  {sp.paceBSecsKm != null ? ` / B ${formatPrimaryMotion(sp.paceBSecsKm)}` : ''}
                </span>
              )}
              {sp.hrA != null && (
                <span>
                  {' '}
                  · HR {sp.hrA}
                  {sp.hrB != null ? `/${sp.hrB}` : ''}
                </span>
              )}
              {sp.powerA != null && !safeSportHideWeight && (
                <span>
                  {' '}
                  · {sp.powerA}
                  {sp.powerB != null ? `/${sp.powerB}` : ''}W
                </span>
              )}
              {sp.cumTimeDeltaSecs != null && (
                <strong className={sp.cumTimeDeltaSecs <= 0 ? 'ap-ink-emerald' : 'ap-text-brand'}>
                  {' '}
                  ·{' '}
                  {sp.cumTimeDeltaSecs <= 0
                    ? `-${Math.abs(sp.cumTimeDeltaSecs)}s ahead`
                    : `+${sp.cumTimeDeltaSecs}s behind`}
                </strong>
              )}
            </span>
          ) : (
            <span data-testid="compare-common-avg-readout">
              <strong>
                {effectiveZoom
                  ? 'Window Avg'
                  : `Common ${formatDistance(comparison.commonDistanceMeters, distanceUnit, 1)} Avg`}
              </strong>
              {idleAvgPaceA != null && (
                <span>
                  {' '}
                  · A {formatPrimaryMotion(idleAvgPaceA)}
                  {idleAvgPaceB != null ? ` / B ${formatPrimaryMotion(idleAvgPaceB)}` : ''}
                </span>
              )}
              {idleAvgHrA != null && (
                <span>
                  {' '}
                  · HR {idleAvgHrA}
                  {idleAvgHrB != null ? `/${idleAvgHrB}` : ''} bpm
                </span>
              )}
              {idleAvgPowA != null && !safeSportHideWeight && (
                <span>
                  {' '}
                  · {idleAvgPowA}
                  {idleAvgPowB != null ? `/${idleAvgPowB}` : ''} W
                </span>
              )}
              {finishDelta != null && !effectiveZoom && (
                <strong className={finishDelta <= 0 ? 'ap-ink-emerald' : 'ap-text-brand'}>
                  {' '}
                  · Finish {finishDelta <= 0 ? `-${Math.abs(finishDelta)}s` : `+${finishDelta}s`}
                </strong>
              )}
            </span>
          )}
          <span className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
            Click to pin · Drag to zoom
          </span>
        </div>

        {/* Stacked Compare Tracks (Track 1: Pace/Power · Track 2: HR/Elev) */}
        <div
          className="w-full cursor-crosshair select-none touch-none space-y-1.5"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onPointerLeave={handlePointerLeave}
        >
          {(cmpHasPace || cmpHasPower) && (cmpHasHr || cmpHasElev) ? (
            <>
              {renderCompareTrackSvg(dualTrack ? 96 : 84, 'T1', false)}
              <div className="border-t border-[var(--ap-card-border)] pt-1">
                {renderCompareTrackSvg(dualTrack ? 88 : 78, 'T2', true)}
              </div>
            </>
          ) : (
            renderCompareTrackSvg(104, cmpHasPace || cmpHasPower ? 'T1' : 'T2', true)
          )}
        </div>

        {/* Interactive Cumulative Ghost Ahead / Behind Track */}
        <div
          className="pt-1 border-t border-[var(--ap-card-border)] cursor-crosshair select-none touch-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onPointerLeave={handlePointerLeave}
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark mb-0.5">
            <span>Ghost Delta (Up = A ahead)</span>
            {finishDelta != null && (
              <strong className={finishDelta <= 0 ? 'ap-ink-emerald' : 'ap-text-brand'}>
                Finish: {finishDelta <= 0 ? `-${Math.abs(finishDelta)}s` : `+${finishDelta}s`}
              </strong>
            )}
          </div>
          <svg
            viewBox={`0 0 ${W} 64`}
            className="w-full h-[50px] block"
            aria-label="Cumulative Ghost Ahead/Behind Delta"
          >
            {renderCompareOverlayRects(60)}
            <line
              x1={pX}
              y1={gZeroY}
              x2={pX + plotW}
              y2={gZeroY}
              stroke="currentColor"
              strokeOpacity="0.28"
              strokeDasharray="3 3"
            />
            {ghostArea && (
              <path
                d={ghostArea}
                fill={(finishDelta ?? 0) <= 0 ? '#1E4D36' : '#B83A24'}
                fillOpacity="0.14"
              />
            )}
            {ghostLine && (
              <path
                d={ghostLine}
                fill="none"
                className={
                  (finishDelta ?? 0) <= 0
                    ? 'stroke-[#1E4D36] dark:stroke-[#86EFAC]'
                    : 'stroke-[#B83A24] dark:stroke-[#F07A65]'
                }
                strokeWidth="2.1"
              />
            )}
            <text
              x={W - pR + 4}
              y={14}
              fontSize="11"
              className="fill-[#1E4D36] dark:fill-[#86EFAC] font-mono tabular-nums"
            >
              -{Math.round(gAbsMax)}s
            </text>
            <text
              x={W - pR + 4}
              y={58}
              fontSize="11"
              className="fill-[#B83A24] dark:fill-[#F07A65] font-mono tabular-nums"
            >
              +{Math.round(gAbsMax)}s
            </text>
            {sx != null && (
              <line
                x1={sx}
                y1="2"
                x2={sx}
                y2="62"
                stroke="#B83A24"
                strokeWidth="1.2"
                strokeDasharray="2 2"
              />
            )}
          </svg>
        </div>
      </div>
    );
  }

  // Fallback when streams not loaded yet
  if (sampled.length === 0) {
    return (
      <div
        data-testid="stream-canvas-fallback"
        className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-3 text-xs text-ap-muted dark:text-ap-muted-dark flex items-center justify-between gap-2"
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

  // ============================================================
  // STANDARD MODE: 220pt Multi-Channel Telemetry Canvas + Pin + Brush-to-Zoom
  // ============================================================
  const paceVals = sampled
    .map((p) => p.paceSecsKm)
    .filter((v): v is number => v != null && v > 0);
  const pMin = paceVals.length ? Math.min(...paceVals) - 8 : 180;
  const pMax = paceVals.length ? Math.max(...paceVals) + 8 : 360;

  const powVals = sampled
    .map((p) => p.powerW)
    .filter((v): v is number => v != null && v > 0);
  const wMin = powVals.length ? Math.min(...powVals) - 18 : 100;
  const wMax = powVals.length ? Math.max(...powVals) + 18 : 350;

  const hrVals = sampled
    .map((p) => p.hr)
    .filter((v): v is number => v != null && v > 35);
  const hMin = hrVals.length ? Math.min(...hrVals) - 4 : 110;
  const hMax = hrVals.length ? Math.max(...hrVals) + 4 : 190;

  const elVals = sampled.map((p) => p.elevM).filter((v): v is number => v != null);
  const eMin = elVals.length ? Math.min(...elVals) - 8 : 0;
  const eMax = elVals.length ? Math.max(...elVals) + 12 : 100;

  const cadVals = sampled
    .map((p) => p.cadence)
    .filter((v): v is number => v != null && v > 20);
  const cMin = cadVals.length ? Math.min(...cadVals) - 8 : 140;
  const cMax = cadVals.length ? Math.max(...cadVals) + 8 : 200;

  const activeScrubPt = (() => {
    if (displayScrubFrac == null || sampled.length === 0) return null;
    const localF = Math.max(0, Math.min(1, (displayScrubFrac - z0) / zSpan));
    const idx = Math.min(
      sampled.length - 1,
      Math.max(0, Math.round(localF * (sampled.length - 1)))
    );
    return {
      pt: sampled[idx],
      x: pX + (idx / Math.max(1, sampled.length - 1)) * plotW,
    };
  })();

  const sliceSummary = (() => {
    if (!effectiveZoom || sampled.length < 2) return null;
    const durSecs = Math.max(1, sampled[sampled.length - 1].timeSecs - sampled[0].timeSecs);
    const distM = Math.max(0, sampled[sampled.length - 1].distMeters - sampled[0].distMeters);
    const avgHr = hrVals.length
      ? Math.round(hrVals.reduce((a, b) => a + b, 0) / hrVals.length)
      : null;
    const avgPow = powVals.length
      ? Math.round(powVals.reduce((a, b) => a + b, 0) / powVals.length)
      : null;
    const paceKm =
      distM > 20
        ? Math.round(durSecs / (distM / 1000))
        : paceVals.length
          ? Math.round(paceVals.reduce((a, b) => a + b, 0) / paceVals.length)
          : null;
    return { durSecs, distM, paceKm, avgHr, avgPow };
  })();

  const thresholdPaceSecs = athleteProfile?.thresholdPaceSecsPerKm || null;
  const thresholdFtp = athleteProfile?.ftp || null;

  const renderTrackSvg = (height: number, trackKind: 'ALL' | 'T1' | 'T2', showXAxis: boolean) => {
    const plotH = height - pY - (showXAxis ? 18 : 6);
    const showPaceLine = (trackKind === 'ALL' || trackKind === 'T1') && hasPace && enabledSeries.pace;
    const showPowLine =
      (trackKind === 'ALL' || trackKind === 'T1') &&
      hasPower &&
      enabledSeries.power &&
      !safeSportHideWeight;
    const showCadLine =
      (trackKind === 'ALL' || trackKind === 'T1') && hasCadence && enabledSeries.cadence;
    const showHrLine = (trackKind === 'ALL' || trackKind === 'T2') && hasHr && enabledSeries.hr;
    const showElevArea = (trackKind === 'ALL' || trackKind === 'T2') && hasElev && enabledSeries.elev;

    const elevPaths = showElevArea
      ? buildPolylinePath(sampled, (p) => p.elevM, eMin, eMax, plotW, plotH, pX, pY)
      : { line: '', area: '' };
    const pacePaths = showPaceLine
      ? buildPolylinePath(sampled, (p) => p.paceSecsKm, pMin, pMax, plotW, plotH, pX, pY, true)
      : { line: '', area: '' };
    const powPaths = showPowLine
      ? buildPolylinePath(sampled, (p) => p.powerW, wMin, wMax, plotW, plotH, pX, pY)
      : { line: '', area: '' };
    const cadPaths = showCadLine
      ? buildPolylinePath(sampled, (p) => p.cadence, cMin, cMax, plotW, plotH, pX, pY)
      : { line: '', area: '' };
    const hrPaths = showHrLine
      ? buildPolylinePath(sampled, (p) => p.hr, hMin, hMax, plotW, plotH, pX, pY)
      : { line: '', area: '' };

    let thLineY: number | null = null;
    if (
      trackKind !== 'T2' &&
      showPaceLine &&
      thresholdPaceSecs &&
      thresholdPaceSecs >= pMin &&
      thresholdPaceSecs <= pMax
    ) {
      thLineY = pY + ((thresholdPaceSecs - pMin) / Math.max(1, pMax - pMin)) * plotH;
    } else if (
      trackKind !== 'T2' &&
      showPowLine &&
      thresholdFtp &&
      thresholdFtp >= wMin &&
      thresholdFtp <= wMax
    ) {
      thLineY = pY + (1 - (thresholdFtp - wMin) / Math.max(1, wMax - wMin)) * plotH;
    }

    const yTopLabel =
      trackKind === 'T2'
        ? showHrLine && hrVals.length
          ? `${Math.round(hMax - 4)} bpm`
          : elVals.length
            ? `${Math.round(distanceUnit === 'mi' ? (eMax - 12) * 3.28084 : eMax - 12)} ${distanceUnit === 'mi' ? 'ft' : 'm'}`
            : ''
        : showPaceLine && paceVals.length
          ? formatPrimaryMotion(pMin + (isCycling ? 3 : 8))
          : showPowLine && powVals.length
            ? `${Math.round(wMax - 18)} W`
            : '';

    const yBotLabel =
      trackKind === 'T2'
        ? showHrLine && hrVals.length
          ? `${Math.round(hMin + 4)}`
          : elVals.length
            ? `${Math.round(distanceUnit === 'mi' ? (eMin + 8) * 3.28084 : eMin + 8)}`
            : ''
        : showPaceLine && paceVals.length
          ? formatPrimaryMotion(pMax - (isCycling ? 3 : 8), false)
          : showPowLine && powVals.length
            ? `${Math.round(wMin + 18)}W`
            : '';

    const yLabelColor =
      trackKind === 'T2'
        ? showHrLine
          ? '#DC2626'
          : '#78716C'
        : showPaceLine
          ? '#0284C7'
          : '#D97706';

    const secTopLabel =
      trackKind === 'T1' && showPaceLine && showPowLine && powVals.length
        ? `${Math.round(wMax - 18)}W`
        : trackKind === 'T2' && showHrLine && showElevArea && elVals.length
          ? `${Math.round(distanceUnit === 'mi' ? (eMax - 12) * 3.28084 : eMax - 12)}${distanceUnit === 'mi' ? 'ft' : 'm'}`
          : '';
    const secBotLabel =
      trackKind === 'T1' && showPaceLine && showPowLine && powVals.length
        ? `${Math.round(wMin + 18)}W`
        : trackKind === 'T2' && showHrLine && showElevArea && elVals.length
          ? `${Math.round(distanceUnit === 'mi' ? (eMin + 8) * 3.28084 : eMin + 8)}`
          : '';
    const secColor = trackKind === 'T1' ? '#D97706' : '#78716C';

    const firstPt = sampled[0];
    const midPt = sampled[Math.floor(sampled.length / 2)];
    const lastPt = sampled[sampled.length - 1];

    const fmtX = (p: SampledStreamPoint) =>
      xAxisMode === 'DIST' && p.distMeters >= 0
        ? formatDistance(p.distMeters, distanceUnit, 1)
        : formatStopwatch(p.timeSecs);

    return (
      <div
        className="w-full cursor-crosshair select-none touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
      >
        <svg
          viewBox={`0 0 ${W} ${height}`}
          className="w-full h-auto block"
          aria-label="Activity Telemetry Streams"
        >
          {[0.15, 0.5, 0.85].map((r) => (
            <line
              key={r}
              x1={pX}
              y1={pY + r * plotH}
              x2={pX + plotW}
              y2={pY + r * plotH}
              stroke="currentColor"
              strokeOpacity="0.08"
            />
          ))}

          {activeWindow && (
            <rect
              x={pX + Math.max(0, (activeWindow[0] - z0) / zSpan) * plotW}
              y={pY}
              width={Math.max(
                6,
                (Math.min(1, (activeWindow[1] - z0) / zSpan) -
                  Math.max(0, (activeWindow[0] - z0) / zSpan)) *
                  plotW
              )}
              height={plotH}
              fill="#B83A24"
              fillOpacity="0.11"
            />
          )}

          {brushDrag && (
            <rect
              x={pX + brushDrag.startFrac * plotW}
              y={pY}
              width={Math.max(4, (brushDrag.endFrac - brushDrag.startFrac) * plotW)}
              height={plotH}
              fill="#B83A24"
              fillOpacity="0.18"
              stroke="#B83A24"
              strokeWidth="1"
            />
          )}

          {thLineY != null && (
            <line
              x1={pX}
              y1={thLineY}
              x2={pX + plotW}
              y2={thLineY}
              stroke="#D97706"
              strokeOpacity="0.45"
              strokeDasharray="4 4"
            />
          )}

          {elevPaths.area && <path d={elevPaths.area} fill="currentColor" fillOpacity="0.07" />}
          {elevPaths.line && (
            <path
              d={elevPaths.line}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.42"
              strokeWidth="1.2"
            />
          )}

          {pacePaths.area && <path d={pacePaths.area} fill="#0284C7" fillOpacity="0.06" />}
          {pacePaths.line && (
            <path
              d={pacePaths.line}
              fill="none"
              stroke="#0284C7"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          )}

          {powPaths.area && <path d={powPaths.area} fill="#D97706" fillOpacity="0.06" />}
          {powPaths.line && (
            <path
              d={powPaths.line}
              fill="none"
              stroke="#D97706"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          )}

          {cadPaths.line && (
            <path
              d={cadPaths.line}
              fill="none"
              stroke="#7C3AED"
              strokeWidth="1.3"
              strokeDasharray="3 2"
            />
          )}

          {hrPaths.area && <path d={hrPaths.area} fill="#DC2626" fillOpacity="0.06" />}
          {hrPaths.line && (
            <path
              d={hrPaths.line}
              fill="none"
              stroke="#DC2626"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          )}

          {activeScrubPt && (
            <line
              x1={activeScrubPt.x}
              y1={pY}
              x2={activeScrubPt.x}
              y2={pY + plotH}
              stroke="#B83A24"
              strokeWidth={pinnedFrac != null && scrubFrac == null ? '1.6' : '1.2'}
              strokeDasharray={pinnedFrac != null && scrubFrac == null ? undefined : '2 2'}
            />
          )}

          {secTopLabel && (
            <text
              x={pX - 6}
              y={pY + 9}
              fontSize="10.5"
              textAnchor="end"
              fill={secColor}
              fillOpacity="0.9"
              className="font-mono font-semibold tabular-nums"
            >
              {secTopLabel}
            </text>
          )}
          {secBotLabel && (
            <text
              x={pX - 6}
              y={pY + plotH - 1}
              fontSize="10.5"
              textAnchor="end"
              fill={secColor}
              fillOpacity="0.76"
              className="font-mono tabular-nums"
            >
              {secBotLabel}
            </text>
          )}

          {yTopLabel && (
            <text
              x={W - pR + 4}
              y={pY + 9}
              fontSize="11"
              fill={yLabelColor}
              className="font-mono font-semibold tabular-nums"
            >
              {yTopLabel}
            </text>
          )}
          {yBotLabel && (
            <text
              x={W - pR + 4}
              y={pY + plotH}
              fontSize="11"
              fill={yLabelColor}
              fillOpacity="0.82"
              className="font-mono tabular-nums"
            >
              {yBotLabel}
            </text>
          )}

          {showXAxis && firstPt && midPt && lastPt && (
            <>
              <text
                x={pX}
                y={height - 3}
                fontSize="11"
                className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
              >
                {fmtX(firstPt)}
              </text>
              <text
                x={pX + plotW * 0.5}
                y={height - 3}
                fontSize="11"
                textAnchor="middle"
                className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
              >
                {fmtX(midPt)}
              </text>
              <text
                x={pX + plotW}
                y={height - 3}
                fontSize="11"
                textAnchor="end"
                className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
              >
                {fmtX(lastPt)}
              </text>
            </>
          )}
        </svg>
      </div>
    );
  };

  return (
    <div
      data-testid="activity-stream-canvas"
      className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-3 space-y-2"
    >
      {/* Borderless Channel Strip + Flush X-Axis Detent + Zoom/Pan */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
        <div className="flex flex-wrap items-center gap-3">
          {hasPace && (
            <button
              type="button"
              onClick={() => toggleSeries('pace')}
              aria-pressed={enabledSeries.pace}
              data-testid="series-toggle-pace"
              className="mr-channel-toggle text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span className="w-2.5 h-1 rounded-xs bg-[#0284C7]" />
              <span>Pace</span>
            </button>
          )}
          {hasPower && !safeSportHideWeight && (
            <button
              type="button"
              onClick={() => toggleSeries('power')}
              aria-pressed={enabledSeries.power}
              data-testid="series-toggle-power"
              className="mr-channel-toggle text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span className="w-2.5 h-1 rounded-xs bg-[#D97706]" />
              <span>Power</span>
            </button>
          )}
          {hasHr && (
            <button
              type="button"
              onClick={() => toggleSeries('hr')}
              aria-pressed={enabledSeries.hr}
              data-testid="series-toggle-hr"
              className="mr-channel-toggle text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span className="w-2.5 h-1 rounded-xs bg-[#DC2626]" />
              <span>HR</span>
            </button>
          )}
          {hasElev && (
            <button
              type="button"
              onClick={() => toggleSeries('elev')}
              aria-pressed={enabledSeries.elev}
              data-testid="series-toggle-elev"
              className="mr-channel-toggle text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span className="w-2.5 h-1 rounded-xs bg-ap-muted dark:bg-ap-muted-dark" />
              <span>Elev</span>
            </button>
          )}
          {hasCadence && (
            <button
              type="button"
              onClick={() => toggleSeries('cadence')}
              aria-pressed={enabledSeries.cadence}
              data-testid="series-toggle-cadence"
              className="mr-channel-toggle text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span className="w-2.5 h-1 rounded-xs bg-[#7C3AED]" />
              <span>Cad</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activity.distanceMeters > 100 && (
            <div className="mr-detent-bank text-[11px] font-mono">
              <button
                type="button"
                aria-pressed={xAxisMode === 'TIME'}
                onClick={() => setXAxisMode('TIME')}
                className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2.5 cursor-pointer"
              >
                Time
              </button>
              <button
                type="button"
                aria-pressed={xAxisMode === 'DIST'}
                onClick={() => setXAxisMode('DIST')}
                className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2.5 cursor-pointer"
              >
                Dist
              </button>
            </div>
          )}

          {renderZoomPanControls()}
        </div>
      </div>

      {/* Live Readout OR Pinned Readout OR Zoom Selection Telemetry Bar */}
      <div className="font-mono tabular-nums text-[11px] text-ap-ink dark:text-ap-chalk flex flex-wrap items-center justify-between gap-2">
        {activeScrubPt ? (
          <span>
            <strong>
              {formatStopwatch(activeScrubPt.pt.timeSecs)}
              {pinnedFrac != null && scrubFrac == null ? ' (Pinned)' : ''}
            </strong>
            {activeScrubPt.pt.distMeters > 0 && (
              <span> · {formatDistance(activeScrubPt.pt.distMeters, distanceUnit, 2)}</span>
            )}
            {activeScrubPt.pt.paceSecsKm != null && enabledSeries.pace && (
              <span> · {formatPrimaryMotion(activeScrubPt.pt.paceSecsKm)}</span>
            )}
            {activeScrubPt.pt.powerW != null && enabledSeries.power && !safeSportHideWeight && (
              <span> · {activeScrubPt.pt.powerW} W</span>
            )}
            {activeScrubPt.pt.hr != null && enabledSeries.hr && (
              <span> · {activeScrubPt.pt.hr} bpm</span>
            )}
            {activeScrubPt.pt.elevM != null && enabledSeries.elev && (
              <span>
                {' '}
                ·{' '}
                {distanceUnit === 'mi'
                  ? `${Math.round(activeScrubPt.pt.elevM * 3.28084)} ft`
                  : `${Math.round(activeScrubPt.pt.elevM)} m`}
              </span>
            )}
          </span>
        ) : sliceSummary ? (
          <span data-testid="stream-zoom-summary">
            <strong>Window</strong> · {formatStopwatch(sliceSummary.durSecs)}
            {sliceSummary.distM > 50 && ` · ${formatDistance(sliceSummary.distM, distanceUnit, 2)}`}
            {sliceSummary.paceKm && ` · ${formatPrimaryMotion(sliceSummary.paceKm)}`}
            {sliceSummary.avgHr && ` · ${sliceSummary.avgHr} bpm`}
            {sliceSummary.avgPow && !safeSportHideWeight ? ` · ${sliceSummary.avgPow} W` : ''}
          </span>
        ) : (
          <span className="text-ap-muted dark:text-ap-muted-dark">
            Hover to inspect · Click to pin · Drag across chart to zoom (1Hz)
          </span>
        )}

        {pinnedFrac != null && (
          <button
            type="button"
            data-testid="stream-unpin-btn"
            onClick={() => {
              setPinnedFrac(null);
              onScrubFracChange?.(null);
            }}
            className="min-h-[44px] sm:min-h-[26px] px-2 border border-[var(--ap-card-border)] text-[11px] font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:border-[#B83A24] cursor-pointer"
          >
            Unpin · Esc
          </button>
        )}
      </div>

      {/* Stacked Telemetry Tracks (Pace/Power + HR/Elev) */}
      {(hasPace || hasPower) && (hasHr || hasElev) ? (
        <div className="space-y-1.5">
          {renderTrackSvg(dualTrack ? 116 : 94, 'T1', false)}
          <div className="border-t border-[var(--ap-card-border)] pt-1">
            {renderTrackSvg(dualTrack ? 104 : 88, 'T2', true)}
          </div>
        </div>
      ) : (
        renderTrackSvg(124, 'ALL', true)
      )}
    </div>
  );
};
