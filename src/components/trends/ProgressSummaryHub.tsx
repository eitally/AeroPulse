import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnnualMileageGoal,
  DistanceUnit,
  SportCategory,
  UnifiedActivity,
} from '../../types';
import {
  computePeriodProgressAnalytics,
  type PeriodBarBucket,
  type SummaryPeriodMode,
} from '../../physiology/workoutReviewAndProgressEngine';
import { buildRepeatedSegmentsFromActivities } from '../SegmentEffortOverTimeChart';
import { formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';

export interface ProgressSummaryHubProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  annualMileageGoals?: AnnualMileageGoal[];
  schoolMode?: boolean;
  safeSportHideWeight?: boolean;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onCompareActivities?: (primary: UnifiedActivity, compareActivityId: string) => void;
}

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// Canonical monotonic Mondo Clay intensity progression (Rest -> Peak)
const HEATMAP_TIER_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-stone-200/70 dark:bg-white/10',
  1: 'bg-[#F3DDD8] dark:bg-[#B83A24]/25',
  2: 'bg-[#E29F92] dark:bg-[#B83A24]/50',
  3: 'bg-[#CC614C] dark:bg-[#B83A24]/75',
  4: 'bg-[#B83A24] dark:bg-[#E05238]',
};

export const ProgressSummaryHub: React.FC<ProgressSummaryHubProps> = ({
  activities,
  distanceUnit,
  annualMileageGoals = [],
  schoolMode = false,
  safeSportHideWeight = false,
  onSelectActivity,
  onCompareActivities,
}) => {
  const latestActivity = useMemo(() => {
    if (activities.length === 0) return null;
    return (
      [...activities].sort((a, b) =>
        (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
      )[0] || null
    );
  }, [activities]);

  const initialYear = useMemo(() => {
    const latestYear = latestActivity
      ? Number((latestActivity.startDateLocal || '').slice(0, 4))
      : new Date().getFullYear();
    return Number.isFinite(latestYear) && latestYear >= 2005
      ? latestYear
      : new Date().getFullYear();
  }, [latestActivity]);

  const initialMonth = useMemo(() => {
    const m = latestActivity
      ? Number((latestActivity.startDateLocal || '').slice(5, 7)) - 1
      : new Date().getMonth();
    return Number.isFinite(m) && m >= 0 && m <= 11 ? m : new Date().getMonth();
  }, [latestActivity]);

  const [period, setPeriod] = useState<SummaryPeriodMode>('YEAR');
  const [selectedYear, setSelectedYear] = useState<number>(initialYear);
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(initialMonth);
  const [sport, setSport] = useState<SportCategory | 'ALL'>('ALL');
  const [volumeMetric, setVolumeMetric] = useState<'DISTANCE' | 'LOAD'>('DISTANCE');
  const [volumeGranularity, setVolumeGranularity] = useState<'YEARLY' | 'MONTHLY' | 'WEEKLY'>(
    'MONTHLY'
  );
  const [selectedBucket, setSelectedBucket] = useState<PeriodBarBucket | null>(null);

  const [scatterMode, setScatterMode] = useState<'PACE_DISTANCE' | 'EF_TIME' | 'LOAD_HR'>(
    'PACE_DISTANCE'
  );
  const [showAllHistoryDots, setShowAllHistoryDots] = useState(true);
  const [showRecent90Dots, setShowRecent90Dots] = useState(true);
  const [showBaselineCurve, setShowBaselineCurve] = useState(true);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [hoveredDotId, setHoveredDotId] = useState<string | null>(null);

  // Sync default selectedYear/Month when real activities hydrate asynchronously after initial mount
  useEffect(() => {
    setSelectedYear(initialYear);
  }, [initialYear]);

  useEffect(() => {
    setSelectedMonthIdx(initialMonth);
  }, [initialMonth]);

  // Drag-box Zoom state for Scatter Plot (in normalized 0..1 plot coordinates)
  const [scatterZoom, setScatterZoom] = useState<{
    x0: number;
    x1: number;
    y0: number;
    y1: number;
  } | null>(null);
  const [scatterDragBox, setScatterDragBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number; clientX: number; clientY: number } | null>(
    null
  );
  const didScatterDragRef = useRef(false);

  const [selectedHeatmapCell, setSelectedHeatmapCell] = useState<{
    year: number;
    label: string;
    sessions: number;
    distanceMeters: number;
    loadTss: number;
    topActivityId: string | null;
    activityIds: string[];
  } | null>(null);

  const [expandedSegmentId, setExpandedSegmentId] = useState<string | null>(null);
  const [selectedSegmentEffortActId, setSelectedSegmentEffortActId] = useState<string | null>(null);

  const activityById = useMemo(() => {
    const map = new Map<string, UnifiedActivity>();
    for (const a of activities) map.set(a.id, a);
    return map;
  }, [activities]);

  const matchedGoalMeters = useMemo(() => {
    const targetSport = sport === 'ALL' ? 'Running' : sport;
    const match =
      annualMileageGoals.find(
        (g) => g.year === selectedYear && g.sportCategory === targetSport
      ) ||
      annualMileageGoals.find((g) => g.sportCategory === targetSport) ||
      annualMileageGoals[0];
    return match?.targetDistanceMeters || 0;
  }, [annualMileageGoals, selectedYear, sport]);

  const analytics = useMemo(
    () =>
      computePeriodProgressAnalytics(activities, {
        period,
        year: selectedYear,
        monthIndex: selectedMonthIdx,
        sport,
        annualGoalMeters: matchedGoalMeters,
        distanceUnit,
        schoolMode,
      }),
    [activities, period, selectedYear, selectedMonthIdx, sport, matchedGoalMeters, distanceUnit, schoolMode]
  );

  const sportFilteredActs = useMemo(
    () => (sport === 'ALL' ? activities : activities.filter((a) => a.sportCategory === sport)),
    [activities, sport]
  );

  const repeatedSegments = useMemo(
    () => buildRepeatedSegmentsFromActivities(sportFilteredActs).slice(0, 6),
    [sportFilteredActs]
  );

  const secondLatestSameSport = useMemo(() => {
    if (!latestActivity) return null;
    return (
      [...activities]
        .filter((a) => a.id !== latestActivity.id && a.sportCategory === latestActivity.sportCategory)
        .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''))[0] || null
    );
  }, [activities, latestActivity]);

  const handleOpenById = (actId: string) => {
    const act = activityById.get(actId);
    if (act && onSelectActivity) onSelectActivity(act);
  };

  const handleCompareById = (actId: string) => {
    const targetAct = activityById.get(actId);
    if (!targetAct) return;
    const primary =
      latestActivity && latestActivity.id !== targetAct.id && latestActivity.sportCategory === targetAct.sportCategory
        ? latestActivity
        : activities.find(
            (a) => a.id !== targetAct.id && a.sportCategory === targetAct.sportCategory
          ) ||
          secondLatestSameSport ||
          targetAct;
    if (onCompareActivities) {
      onCompareActivities(primary, primary.id === targetAct.id ? '' : targetAct.id);
    } else if (onSelectActivity) {
      onSelectActivity(targetAct);
    }
  };

  const selectedScatterAct = selectedActivityId ? activityById.get(selectedActivityId) || null : null;
  const hoveredScatterPt = hoveredDotId
    ? analytics.scatterPoints.find((p) => p.activityId === hoveredDotId) || null
    : null;
  const hoveredFullAct = hoveredScatterPt ? activityById.get(hoveredScatterPt.activityId) || null : null;

  const activeBars =
    volumeGranularity === 'YEARLY'
      ? analytics.trailingYearlySeries
      : volumeGranularity === 'WEEKLY'
        ? analytics.weeklySeries
        : analytics.monthlySeries;

  const maxBarVal = Math.max(
    1,
    ...activeBars.map((b) => (volumeMetric === 'LOAD' ? b.loadTss : b.valueMeters))
  );

  const bucketActivities = useMemo(() => {
    if (!selectedBucket) return [];
    return selectedBucket.activityIds
      .map((id) => activityById.get(id))
      .filter((a): a is UnifiedActivity => Boolean(a))
      .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''));
  }, [selectedBucket, activityById]);

  const bucketZoneMix = useMemo(() => {
    if (bucketActivities.length === 0) return null;
    let z12 = 0;
    let z34 = 0;
    let z5 = 0;
    for (const act of bucketActivities) {
      const hr = act.zoneSecs?.hr;
      if (!Array.isArray(hr) || hr.length < 3) continue;
      z12 += (hr[0] || 0) + (hr[1] || 0);
      z34 += (hr[2] || 0) + (hr[3] || 0);
      z5 += hr[4] || 0;
    }
    const tot = z12 + z34 + z5;
    if (tot < 60) return null;
    return {
      z12Pct: Math.round((z12 / tot) * 100),
      z34Pct: Math.round((z34 / tot) * 100),
      z5Pct: Math.max(0, 100 - Math.round((z12 / tot) * 100) - Math.round((z34 / tot) * 100)),
    };
  }, [bucketActivities]);

  const heatmapCellActivities = useMemo(() => {
    if (!selectedHeatmapCell) return [];
    return selectedHeatmapCell.activityIds
      .map((id) => activityById.get(id))
      .filter((a): a is UnifiedActivity => Boolean(a))
      .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''));
  }, [selectedHeatmapCell, activityById]);

  const heatmapConsistencySummary = useMemo(() => {
    const primaryRow =
      analytics.heatmapRows.find((r) => r.year === selectedYear) || analytics.heatmapRows[0];
    if (!primaryRow || primaryRow.cells.length === 0) return null;
    const active = primaryRow.cells.filter((c) => c.sessions > 0).length;
    const pct = Math.round((active / primaryRow.cells.length) * 100);
    const peak = [...primaryRow.cells].sort((a, b) => b.loadTss - a.loadTss)[0];
    return {
      year: primaryRow.year,
      active,
      total: primaryRow.cells.length,
      pct,
      peakLabel: peak && peak.sessions > 0 ? peak.label : null,
      peakTss: peak && peak.sessions > 0 ? peak.loadTss : 0,
      peakSessions: peak && peak.sessions > 0 ? peak.sessions : 0,
    };
  }, [analytics.heatmapRows, selectedYear]);

  const scatterLayout = useMemo(() => {
    const visiblePts = analytics.scatterPoints.filter((p) =>
      p.isRecent90d ? showRecent90Dots : showAllHistoryDots
    );
    const sportSafePts =
      scatterMode === 'PACE_DISTANCE' && sport === 'ALL'
        ? visiblePts.filter((p) => p.sportCategory === 'Running')
        : visiblePts;

    const valid =
      scatterMode === 'PACE_DISTANCE'
        ? sportSafePts.filter((p) => p.distanceMeters > 0 && p.paceSecsPerKm > 0)
        : scatterMode === 'EF_TIME'
          ? sportSafePts.filter((p) => p.efficiencyFactor != null && p.efficiencyFactor > 0.3)
          : sportSafePts.filter((p) => p.trainingLoad > 0 || p.avgHr > 0);

    const distances = valid.map((p) => p.distanceMeters);
    const paces = valid.map((p) => p.paceSecsPerKm);
    const loads = valid.map((p) => p.trainingLoad);
    const hrs = valid.map((p) => p.avgHr || 145);
    const efs = valid
      .map((p) => p.efficiencyFactor)
      .filter((v): v is number => v != null && v > 0);

    const baseMinDist = distances.length ? Math.min(...distances) * 0.9 : 1000;
    const baseMaxDist = Math.max(
      baseMinDist + 500,
      distances.length ? Math.max(...distances) * 1.05 : 22000
    );
    const baseMinPace = paces.length ? Math.max(130, Math.min(...paces) - 15) : 210;
    const baseMaxPace = Math.max(
      baseMinPace + 20,
      paces.length ? Math.min(600, Math.max(...paces) + 15) : 420
    );
    const baseMinLoad = loads.length ? Math.max(0, Math.min(...loads) - 10) : 0;
    const baseMaxLoad = Math.max(
      baseMinLoad + 20,
      loads.length ? Math.max(80, Math.max(...loads) + 15) : 160
    );
    const baseMinHr = hrs.length ? Math.max(95, Math.min(...hrs) - 8) : 110;
    const baseMaxHr = Math.max(baseMinHr + 15, hrs.length ? Math.min(205, Math.max(...hrs) + 8) : 190);
    const baseMinEf = efs.length ? Math.max(0.5, Math.min(...efs) - 0.1) : 1.0;
    const baseMaxEf = Math.max(baseMinEf + 0.2, efs.length ? Math.max(...efs) + 0.1 : 2.2);

    const sortedDates = [...valid].sort((a, b) => a.date.localeCompare(b.date));
    const minTs = sortedDates.length
      ? Date.parse(sortedDates[0].date)
      : Date.now() - 86_400_000 * 90;
    const maxTs = Math.max(
      minTs + 86_400_000,
      sortedDates.length ? Date.parse(sortedDates[sortedDates.length - 1].date) : Date.now()
    );

    // Anchor Riegel curve to fastest qualified run >= 4900m (or analytics avg at 8km fallback)
    const qualifiedRiegelAnchors = valid
      .filter((p) => p.distanceMeters >= 4900 && p.paceSecsPerKm > 120)
      .sort((a, b) => a.paceSecsPerKm - b.paceSecsPerKm);
    const riegelAnchor = qualifiedRiegelAnchors[0]
      ? {
          distMeters: qualifiedRiegelAnchors[0].distanceMeters,
          paceSecsKm: qualifiedRiegelAnchors[0].paceSecsPerKm,
        }
      : analytics.avgPaceSecsPerKm
        ? { distMeters: 8000, paceSecsKm: analytics.avgPaceSecsPerKm }
        : null;

    // OLS linear regression for EF Trend (EF vs timestamp)
    let efOlsLine: { slopePer30d: number; intercept: number; startMs: number } | null = null;
    if (scatterMode === 'EF_TIME' && valid.length >= 3) {
      const pairs = valid
        .map((p) => ({ ms: Date.parse(p.date), ef: p.efficiencyFactor }))
        .filter(
          (p): p is { ms: number; ef: number } =>
            Number.isFinite(p.ms) && p.ef != null && Number.isFinite(p.ef)
        );
      if (pairs.length >= 3) {
        const startMs = Math.min(...pairs.map((p) => p.ms));
        const xs = pairs.map((p) => (p.ms - startMs) / (86_400_000 * 30));
        const ys = pairs.map((p) => p.ef);
        const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
        const my = ys.reduce((a, b) => a + b, 0) / ys.length;
        let num = 0;
        let den = 0;
        for (let i = 0; i < xs.length; i++) {
          num += (xs[i] - mx) * (ys[i] - my);
          den += (xs[i] - mx) * (xs[i] - mx);
        }
        if (den > 1e-6) {
          const slopePer30d = num / den;
          const intercept = my - slopePer30d * mx;
          efOlsLine = { slopePer30d, intercept, startMs };
        }
      }
    }

    const interp = (a: number, b: number, f0: number, f1: number) => [
      a + f0 * (b - a),
      a + f1 * (b - a),
    ];

    const zx0 = scatterZoom ? scatterZoom.x0 : 0;
    const zx1 = scatterZoom ? scatterZoom.x1 : 1;
    const zy0 = scatterZoom ? scatterZoom.y0 : 0;
    const zy1 = scatterZoom ? scatterZoom.y1 : 1;

    const [minDist, maxDist] = interp(baseMinDist, baseMaxDist, zx0, zx1);
    const [minHr, maxHr] = interp(baseMinHr, baseMaxHr, zx0, zx1);
    const [minTimeMs, maxTimeMs] = interp(minTs, maxTs, zx0, zx1);

    const [minPace, maxPace] = interp(baseMinPace, baseMaxPace, zy0, zy1);
    const [minLoad, maxLoad] = interp(baseMinLoad, baseMaxLoad, 1 - zy1, 1 - zy0);
    const [minEf, maxEf] = interp(baseMinEf, baseMaxEf, 1 - zy1, 1 - zy0);

    return {
      points: valid,
      minDist,
      maxDist: Math.max(minDist + 100, maxDist),
      minPace,
      maxPace: Math.max(minPace + 5, maxPace),
      minLoad,
      maxLoad: Math.max(minLoad + 5, maxLoad),
      minHr,
      maxHr: Math.max(minHr + 4, maxHr),
      minEf,
      maxEf: Math.max(minEf + 0.05, maxEf),
      minTimeMs,
      maxTimeMs: Math.max(minTimeMs + 86_400_000, maxTimeMs),
      riegelAnchor,
      efOlsLine,
    };
  }, [
    analytics.scatterPoints,
    analytics.avgPaceSecsPerKm,
    scatterMode,
    sport,
    showAllHistoryDots,
    showRecent90Dots,
    scatterZoom,
  ]);

  if (activities.length === 0) return null;

  const scW = 440;
  const scH = 166;
  const scPadL = 44;
  const scPadR = 14;
  const scPadT = 14;
  const scPadB = 26;
  const scPlotW = scW - scPadL - scPadR;
  const scPlotH = scH - scPadT - scPadB;

  const handleScatterPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xFrac = Math.max(
      0,
      Math.min(1, (((e.clientX - rect.left) / Math.max(1, rect.width)) * scW - scPadL) / scPlotW)
    );
    const yFrac = Math.max(
      0,
      Math.min(1, (((e.clientY - rect.top) / Math.max(1, rect.height)) * scH - scPadT) / scPlotH)
    );
    dragOriginRef.current = { x: xFrac, y: yFrac, clientX: e.clientX, clientY: e.clientY };
    didScatterDragRef.current = false;
  };

  const handleScatterPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragOriginRef.current) return;
    const distPx = Math.hypot(
      e.clientX - dragOriginRef.current.clientX,
      e.clientY - dragOriginRef.current.clientY
    );
    if (distPx < 8) return;
    if (!didScatterDragRef.current) {
      didScatterDragRef.current = true;
      try {
        if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
      } catch {
        // Ignore synthetic JSDOM events
      }
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const xFrac = Math.max(
      0,
      Math.min(1, (((e.clientX - rect.left) / Math.max(1, rect.width)) * scW - scPadL) / scPlotW)
    );
    const yFrac = Math.max(
      0,
      Math.min(1, (((e.clientY - rect.top) / Math.max(1, rect.height)) * scH - scPadT) / scPlotH)
    );
    setScatterDragBox({
      x0: Math.min(dragOriginRef.current.x, xFrac),
      x1: Math.max(dragOriginRef.current.x, xFrac),
      y0: Math.min(dragOriginRef.current.y, yFrac),
      y1: Math.max(dragOriginRef.current.y, yFrac),
    });
  };

  const finishScatterPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (
      scatterDragBox &&
      scatterDragBox.x1 - scatterDragBox.x0 >= 0.06 &&
      scatterDragBox.y1 - scatterDragBox.y0 >= 0.06
    ) {
      const curX0 = scatterZoom ? scatterZoom.x0 : 0;
      const curXSpan = scatterZoom ? scatterZoom.x1 - scatterZoom.x0 : 1;
      const curY0 = scatterZoom ? scatterZoom.y0 : 0;
      const curYSpan = scatterZoom ? scatterZoom.y1 - scatterZoom.y0 : 1;
      setScatterZoom({
        x0: curX0 + scatterDragBox.x0 * curXSpan,
        x1: curX0 + scatterDragBox.x1 * curXSpan,
        y0: curY0 + scatterDragBox.y0 * curYSpan,
        y1: curY0 + scatterDragBox.y1 * curYSpan,
      });
    }
    dragOriginRef.current = null;
    setScatterDragBox(null);
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const handleScatterPointerCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    dragOriginRef.current = null;
    didScatterDragRef.current = false;
    setScatterDragBox(null);
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const paceKpiTargetId =
    sport === 'Cycling'
      ? analytics.longestActivityId
      : analytics.longestRunActivityId || analytics.longestActivityId;
  const paceKpiDistMeters =
    sport === 'Cycling'
      ? analytics.longestDistanceMeters
      : analytics.longestRunDistanceMeters || analytics.longestDistanceMeters;

  return (
    <section
      data-testid="progress-summary-hub"
      aria-label="Training Progress and Summary Hub"
      className="mr-telemetry-sheet border border-[var(--mr-wb-hairline)] p-3 sm:p-4 lg:p-3 space-y-3"
    >
      {/* 1. PERIOD SCOPE + YEAR/MONTH + SPORT FILTER HEADER */}
      <div
        data-safesport-hide-weight={safeSportHideWeight ? '1' : undefined}
        className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5"
      >
        <div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h2 className="font-display font-bold uppercase tracking-[-0.015em] text-2xl sm:text-[26px] leading-none text-ap-ink dark:text-ap-chalk">
              Progress &amp; Summary · {analytics.periodLabel}
            </h2>
            <span className="font-mono tabular-nums text-[11px] font-bold ap-ink-emerald">
              {analytics.activityCount} sessions · {analytics.totalLoadTss.toLocaleString()} TSS
            </span>
          </div>
          <p className="text-[11px] text-ap-muted dark:text-ap-muted-dark font-mono">
            Click any volume bar, heatmap cell, PR, segment effort, or scatter point to open or compare head-to-head.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Summary period scope" className="mr-detent-bank text-xs">
            {(
              [
                { id: 'WEEK', label: 'Week', testId: 'progress-scope-week' },
                { id: 'MONTH', label: 'Month', testId: 'progress-scope-month' },
                { id: 'YEAR', label: 'Year', testId: 'progress-scope-year' },
                { id: 'ALL', label: 'All Time', testId: 'progress-scope-all' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={item.testId}
                aria-pressed={period === item.id}
                onClick={() => {
                  setPeriod(item.id);
                  setSelectedBucket(null);
                }}
                className="mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>

          <div role="group" aria-label="Sport category filter" className="mr-detent-bank text-xs">
            {(['ALL', 'Running', 'Cycling'] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                data-testid={`progress-sport-${sp.toLowerCase()}`}
                aria-pressed={sport === sp}
                onClick={() => {
                  setSport(sp);
                  setScatterZoom(null);
                  setSelectedBucket(null);
                }}
                className="mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 cursor-pointer"
              >
                {sp === 'ALL' ? 'All' : sp === 'Running' ? 'Run' : 'Bike'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inline Year + Month Selection Rails (Rendered only when switching multi-year history or Month view) */}
      {((period === 'YEAR' || period === 'MONTH') &&
        (analytics.availableYears.length > 1 || period === 'MONTH')) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {analytics.availableYears.length > 1 && (
            <div className="mr-detent-bank text-xs font-mono">
              {analytics.availableYears.slice(0, 6).map((yr) => (
                <button
                  key={yr}
                  type="button"
                  data-testid={`progress-year-${yr}`}
                  aria-pressed={selectedYear === yr}
                  onClick={() => setSelectedYear(yr)}
                  className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2.5 cursor-pointer"
                >
                  {yr}
                </button>
              ))}
            </div>
          )}

          {period === 'MONTH' && (
            <div className="mr-tab-rail flex-wrap">
              {MONTH_NAMES.map((mName, idx) => (
                <button
                  key={mName}
                  type="button"
                  data-testid={`progress-month-${idx}`}
                  onClick={() => setSelectedMonthIdx(idx)}
                  className={`mr-tab-item min-h-[44px] sm:min-h-[28px] px-2 font-mono text-[11px] font-bold cursor-pointer ${
                    selectedMonthIdx === idx
                      ? 'mr-tab-item-active'
                      : 'text-ap-muted dark:text-ap-muted-dark'
                  }`}
                >
                  {mName}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. HAIRLINE-RULED KPI BROADSHEET STRIP */}
      <div className="mr-hairline-kpi-strip grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 font-mono tabular-nums">
        <div className="mr-hairline-kpi-cell px-3 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Distance
          </div>
          <div className="font-display text-2xl sm:text-[28px] font-extrabold leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {formatDistance(analytics.totalDistanceMeters, distanceUnit, 1)}
          </div>
          <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark truncate">
            {sport === 'ALL' && analytics.bikeCount > 0 && analytics.runCount > 0
              ? `Run ${formatDistance(analytics.runDistanceMeters, distanceUnit, 0)} · Bike ${formatDistance(analytics.bikeDistanceMeters, distanceUnit, 0)}`
              : `Avg ${formatDistance(analytics.avgRunMeters, distanceUnit, 1)}/session`}
          </div>
        </div>

        <div className="mr-hairline-kpi-cell px-3 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Moving Time
          </div>
          <div className="font-display text-2xl sm:text-[28px] font-extrabold leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {(analytics.totalMovingSecs / 3600).toFixed(1)}h
          </div>
          <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
            AM {analytics.amCount} · PM {analytics.pmCount}
          </div>
        </div>

        <div className="mr-hairline-kpi-cell px-3 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            {sport === 'ALL' ? 'Avg Run Pace' : 'Avg Pace'}
          </div>
          <div className="font-display text-2xl sm:text-[28px] font-extrabold leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {analytics.avgPaceSecsPerKm ? formatPace(analytics.avgPaceSecsPerKm, distanceUnit) : '—'}
          </div>
          <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
            {paceKpiTargetId && (
              <button
                type="button"
                onClick={() => handleOpenById(paceKpiTargetId)}
                className="inline-flex items-center min-h-[44px] sm:min-h-0 underline cursor-pointer hover:text-[#B83A24]"
              >
                {sport === 'Cycling' ? 'Longest ride' : 'Longest run'}{' '}
                {formatDistance(paceKpiDistMeters, distanceUnit, 1)}
              </button>
            )}
          </div>
        </div>

        <div className="mr-hairline-kpi-cell px-3 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Load (TSS)
          </div>
          <div className="font-display text-2xl sm:text-[28px] font-extrabold leading-none tracking-tight ap-text-brand">
            {analytics.totalLoadTss.toLocaleString()} TSS
          </div>
          <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark flex flex-wrap gap-1.5">
            <span>
              ~{analytics.weeklyAvgTss} TSS/wk ({analytics.activeSpanWeeks}w)
            </span>
            {analytics.periodDeltaPct != null && (
              <span className={analytics.periodDeltaPct >= 0 ? 'ap-ink-emerald font-bold' : ''}>
                ({analytics.periodDeltaPct >= 0 ? '+' : ''}
                {analytics.periodDeltaPct}%)
              </span>
            )}
          </div>
        </div>

        <div className="mr-hairline-kpi-cell px-3 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Elevation
          </div>
          <div className="font-display text-2xl sm:text-[28px] font-extrabold leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {distanceUnit === 'mi'
              ? `+${Math.round(analytics.totalElevGainMeters * 3.28084).toLocaleString()} ft`
              : `+${analytics.totalElevGainMeters.toLocaleString()} m`}
          </div>
          <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
            {analytics.activityCount} activities
          </div>
        </div>

        <div className="mr-hairline-kpi-cell px-3 py-2 space-y-0.5">
          <div className="flex items-center justify-between font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            <span>{selectedYear} {sport === 'Cycling' ? 'Bike' : 'Run'} Goal</span>
            <span className="font-mono font-bold ap-ink-emerald">
              {analytics.goalProgressPct}%
            </span>
          </div>
          <div className="mt-1.5 h-2 rounded-full bg-stone-200 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#1E4D36] dark:bg-[#86EFAC]"
              style={{ width: `${Math.min(100, analytics.goalProgressPct)}%` }}
            />
          </div>
          <div className="mt-1 text-[11px] text-ap-muted dark:text-ap-muted-dark truncate">
            {formatDistance(analytics.remainingMeters, distanceUnit, 0)} to{' '}
            {formatDistance(analytics.goalTargetMeters, distanceUnit, 0)}
          </div>
        </div>
      </div>

      {/* 3. ROW A: ARCHITECTURAL HAIRLINE GRID (VOLUME BARS | HEATMAP — Zero Nested Boxes) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--ap-card-border)]">
        {/* Volume / Load Bar Chart with Uniform Editorial Palette + Bucket Zone Drawer */}
        <div
          data-testid="progress-volume-chart"
          className="lg:col-span-6 pb-3 lg:pb-1 lg:pr-4 space-y-2.5 flex flex-col justify-between"
        >
          <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
            <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
              Volume Over Time ({selectedYear})
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
              <div className="mr-detent-bank">
                <button
                  type="button"
                  aria-pressed={volumeMetric === 'DISTANCE'}
                  data-testid="progress-volume-metric-distance"
                  onClick={() => setVolumeMetric('DISTANCE')}
                  className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2 cursor-pointer"
                >
                  Distance
                </button>
                <button
                  type="button"
                  aria-pressed={volumeMetric === 'LOAD'}
                  data-testid="progress-volume-metric-load"
                  onClick={() => setVolumeMetric('LOAD')}
                  className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2 cursor-pointer"
                >
                  Load
                </button>
              </div>
              <div className="mr-detent-bank">
                {(
                  [
                    { id: 'WEEKLY', label: '10w' },
                    { id: 'MONTHLY', label: '12m' },
                    { id: 'YEARLY', label: 'Yrs' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    aria-pressed={volumeGranularity === g.id}
                    onClick={() => {
                      setVolumeGranularity(g.id);
                      setSelectedBucket(null);
                    }}
                    className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2 cursor-pointer"
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <svg
            viewBox="0 0 380 142"
            className="w-full h-[142px] block"
            aria-label="Training volume over time"
          >
            {[0, 0.5, 1].map((frac) => {
              const y = 112 - frac * 94;
              const tickVal = Math.round(maxBarVal * frac);
              const label =
                volumeMetric === 'LOAD'
                  ? `${tickVal}`
                  : distanceUnit === 'mi'
                    ? `${Math.round(tickVal / 1609.344)}mi`
                    : `${Math.round(tickVal / 1000)}k`;
              return (
                <g key={frac}>
                  <line
                    x1="40"
                    y1={y}
                    x2="372"
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity="0.1"
                  />
                  <text
                    x="36"
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {activeBars.map((bar, idx) => {
              const plotW = 328;
              const slotW = plotW / Math.max(1, activeBars.length);
              const barW = Math.max(8, Math.min(26, slotW - 5));
              const x = 42 + idx * slotW + (slotW - barW) / 2;
              const rawVal = volumeMetric === 'LOAD' ? bar.loadTss : bar.valueMeters;
              const barH = Math.max(3, Math.round((rawVal / maxBarVal) * 94));
              const y = 112 - barH;
              const isSelected =
                selectedBucket?.label === bar.label && selectedBucket.valueMeters === bar.valueMeters;
              const isHighlighted = isSelected || bar.isCurrent;
              const valueText =
                volumeMetric === 'LOAD'
                  ? `${bar.loadTss} TSS`
                  : formatDistance(bar.valueMeters, distanceUnit, 1);

              return (
                <g
                  key={`${bar.label}-${idx}`}
                  className="cursor-pointer"
                  onClick={() => {
                    setSelectedBucket(isSelected ? null : bar);
                    if (volumeGranularity === 'MONTHLY' && typeof bar.monthIdx === 'number') {
                      setPeriod('MONTH');
                      setSelectedMonthIdx(bar.monthIdx);
                    }
                  }}
                >
                  <rect x={42 + idx * slotW} y={8} width={slotW} height={116} fill="transparent">
                    <title>{`${bar.label}: ${valueText} · ${bar.sessionCount} sessions · ${bar.loadTss} TSS`}</title>
                  </rect>
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx="1.5"
                    className={`${
                      isHighlighted
                        ? 'fill-[#B83A24] dark:fill-[#E05238]'
                        : 'fill-[#78716C] dark:fill-[#A8A29E]'
                    } ${
                      isSelected ? 'stroke-[#121413] dark:stroke-[#F6F3EC]' : ''
                    } pointer-events-none`}
                    strokeWidth={isSelected ? 1.4 : 0}
                    fillOpacity={isHighlighted ? 0.96 : 0.72}
                  />
                  <text
                    x={x + barW / 2}
                    y="132"
                    textAnchor="middle"
                    fontSize="11"
                    className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums pointer-events-none"
                  >
                    {bar.label}
                  </text>
                </g>
              );
            })}
          </svg>
          </div>

          {!selectedBucket && activeBars.length > 0 && (() => {
            const peakBar = [...activeBars].sort((a, b) =>
              volumeMetric === 'LOAD' ? b.loadTss - a.loadTss : b.valueMeters - a.valueMeters
            )[0];
            return (
              <div className="pt-2 border-t border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                <span>
                  {selectedYear} Volume:{' '}
                  <strong className="text-ap-ink dark:text-ap-chalk">
                    {volumeMetric === 'LOAD'
                      ? `${analytics.totalLoadTss.toLocaleString()} TSS`
                      : formatDistance(analytics.totalDistanceMeters, distanceUnit, 1)}
                  </strong>{' '}
                  ({analytics.activityCount} sessions)
                </span>
                {peakBar && peakBar.sessionCount > 0 && (
                  <span>
                    Peak <strong className="ap-text-brand">{peakBar.label}</strong> (
                    {volumeMetric === 'LOAD'
                      ? `${peakBar.loadTss} TSS`
                      : formatDistance(peakBar.valueMeters, distanceUnit, 1)}
                    )
                  </span>
                )}
              </div>
            );
          })()}

          {selectedBucket && (
            <div
              data-testid="progress-bucket-drawer"
              className="pt-2 border-t border-[var(--ap-card-border)] space-y-2 text-xs"
            >
              <div className="flex items-center justify-between font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark">
                <span>
                  <strong className="text-ap-ink dark:text-ap-chalk">{selectedBucket.label}</strong> ·{' '}
                  {selectedBucket.sessionCount} sessions ·{' '}
                  {formatDistance(selectedBucket.valueMeters, distanceUnit, 1)} ·{' '}
                  {selectedBucket.loadTss} TSS
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedBucket(null)}
                  className="min-h-[44px] sm:min-h-[26px] px-1 underline cursor-pointer"
                >
                  Close
                </button>
              </div>

              {bucketZoneMix && (
                <div className="space-y-1 font-mono text-[11px]">
                  <div className="h-1.5 rounded-full overflow-hidden flex gap-0.5 bg-stone-200 dark:bg-white/10">
                    <div
                      className="bg-[#0D9488]"
                      style={{ width: `${bucketZoneMix.z12Pct}%` }}
                      title={`Z1–2 Easy ${bucketZoneMix.z12Pct}%`}
                    />
                    <div
                      className="bg-[#D97706]"
                      style={{ width: `${bucketZoneMix.z34Pct}%` }}
                      title={`Z3–4 Tempo ${bucketZoneMix.z34Pct}%`}
                    />
                    <div
                      className="bg-[#B83A24]"
                      style={{ width: `${bucketZoneMix.z5Pct}%` }}
                      title={`Z5+ Threshold ${bucketZoneMix.z5Pct}%`}
                    />
                  </div>
                  <div className="text-ap-muted dark:text-ap-muted-dark tabular-nums">
                    HR Mix: Z1–2 {bucketZoneMix.z12Pct}% · Z3–4 {bucketZoneMix.z34Pct}% · Z5+{' '}
                    {bucketZoneMix.z5Pct}%
                  </div>
                </div>
              )}

              {bucketActivities.length > 0 && (
                <div className="divide-y divide-[var(--ap-card-border)] max-h-[136px] overflow-y-auto">
                  {bucketActivities.slice(0, 6).map((act) => (
                    <div
                      key={act.id}
                      className="py-1 flex items-center justify-between gap-2 font-mono text-[11px]"
                    >
                      <span className="truncate text-ap-ink dark:text-ap-chalk">
                        {act.startDateLocal.slice(0, 10)} · {act.name} (
                        {formatDistance(act.distanceMeters, distanceUnit, 1)})
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenById(act.id)}
                          className="min-h-[44px] sm:min-h-[28px] px-1.5 font-bold underline decoration-dotted underline-offset-4 hover:text-[#B83A24] cursor-pointer"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCompareById(act.id)}
                          className="min-h-[44px] sm:min-h-[28px] px-2 bg-[#B83A24] text-white font-bold cursor-pointer"
                        >
                          Compare
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Multi-Year Consistency Heatmap */}
        <div
          data-testid="progress-consistency-heatmap"
          className="lg:col-span-6 pt-3 pb-1 lg:pt-0 lg:pl-4 space-y-2.5 flex flex-col justify-between"
        >
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                Multi-Year Consistency Heatmap
              </div>
              <div className="flex items-center gap-1 text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>Rest</span>
                {([0, 1, 2, 3, 4] as const).map((tier) => (
                  <span key={tier} className={`w-2.5 h-2.5 ${HEATMAP_TIER_CLASSES[tier]}`} />
                ))}
                <span>Peak</span>
              </div>
            </div>

            <div className="mr-scroll-track space-y-1.5 overflow-x-auto pb-1">
              <div className="min-w-[560px] space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-10 shrink-0" />
                  <div
                    className="grid gap-1 flex-1 text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark"
                    style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))' }}
                  >
                    {MONTH_NAMES.map((m) => (
                      <span key={m} className="truncate">
                        {m}
                      </span>
                    ))}
                  </div>
                </div>

                {analytics.heatmapRows.map((row) => (
                  <div key={row.year} className="flex items-center gap-2">
                    <span className="w-10 shrink-0 font-mono text-[11px] font-bold text-ap-ink dark:text-ap-chalk tabular-nums">
                      {row.year}
                    </span>
                    <div
                      className="grid gap-1 flex-1"
                      style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                    >
                      {row.cells.map((cell) => {
                        const isSel =
                          selectedHeatmapCell?.year === row.year &&
                          selectedHeatmapCell?.label === cell.label;
                        return (
                          <button
                            key={`${row.year}-${cell.bucketIndex}`}
                            type="button"
                            disabled={cell.sessions === 0}
                            aria-label={`${cell.label}: ${cell.sessions} sessions, ${cell.loadTss} TSS`}
                            title={`${cell.label}: ${cell.sessions} sessions · ${formatDistance(cell.distanceMeters, distanceUnit, 1)} · ${cell.loadTss} TSS`}
                            onClick={() =>
                              setSelectedHeatmapCell(
                                isSel
                                  ? null
                                  : {
                                      year: row.year,
                                      label: cell.label,
                                      sessions: cell.sessions,
                                      distanceMeters: cell.distanceMeters,
                                      loadTss: cell.loadTss,
                                      topActivityId: cell.topActivityId,
                                      activityIds: cell.activityIds,
                                    }
                              )
                            }
                            className={`min-h-[44px] sm:min-h-[20px] sm:h-5 transition-transform ${
                              HEATMAP_TIER_CLASSES[cell.tier]
                            } ${isSel ? 'ring-2 ring-[#121413] dark:ring-[#F6F3EC]' : ''} ${
                              cell.sessions > 0 ? 'cursor-pointer hover:scale-110' : 'cursor-default'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {heatmapConsistencySummary && (
            <div className="pt-2 border-t border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
              <span>
                {heatmapConsistencySummary.year} Consistency:{' '}
                <strong className="text-ap-ink dark:text-ap-chalk">
                  {heatmapConsistencySummary.active}/{heatmapConsistencySummary.total}
                </strong>{' '}
                half-months ({heatmapConsistencySummary.pct}%)
              </span>
              {heatmapConsistencySummary.peakLabel && (
                <span>
                  Peak{' '}
                  <strong className="ap-text-brand">{heatmapConsistencySummary.peakLabel}</strong> (
                  {heatmapConsistencySummary.peakTss} TSS · {heatmapConsistencySummary.peakSessions}×)
                </span>
              )}
            </div>
          )}

          {selectedHeatmapCell && (
            <div className="pt-2 border-t border-[var(--ap-card-border)] space-y-1.5 text-xs font-mono">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-ap-ink dark:text-ap-chalk font-bold">
                  {selectedHeatmapCell.label}: {selectedHeatmapCell.sessions} sessions ·{' '}
                  {formatDistance(selectedHeatmapCell.distanceMeters, distanceUnit, 1)} ·{' '}
                  {selectedHeatmapCell.loadTss} TSS
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedHeatmapCell(null)}
                  className="min-h-[44px] sm:min-h-[26px] px-1 text-ap-muted dark:text-ap-muted-dark underline cursor-pointer"
                >
                  Close
                </button>
              </div>
              {heatmapCellActivities.length > 0 && (
                <div className="divide-y divide-[var(--ap-card-border)] max-h-[120px] overflow-y-auto">
                  {heatmapCellActivities.map((act) => (
                    <div
                      key={act.id}
                      className="py-1 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="truncate text-ap-ink dark:text-ap-chalk">
                        {act.startDateLocal.slice(0, 10)} · {act.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenById(act.id)}
                          className="min-h-[44px] sm:min-h-[28px] px-1.5 font-bold underline decoration-dotted underline-offset-4 cursor-pointer"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCompareById(act.id)}
                          className="min-h-[44px] sm:min-h-[28px] px-2 bg-[#B83A24] text-white font-bold cursor-pointer"
                        >
                          Compare
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4. ROW B: INTERACTIVE SCATTER | REPEATED SEGMENTS + PR LADDER (Flat Hairline Split) */}
      <div className="pt-3 border-t border-[var(--ap-card-border)] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--ap-card-border)] items-stretch">
        <div
          data-testid="progress-scatter-chart"
          className="lg:col-span-7 pb-3 lg:pb-0 lg:pr-4 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="mr-detent-bank text-[11px] font-mono">
                {(
                  [
                    { id: 'PACE_DISTANCE', label: 'Pace vs Dist' },
                    { id: 'EF_TIME', label: 'EF Trend' },
                    { id: 'LOAD_HR', label: 'Load & HR' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={scatterMode === m.id}
                    onClick={() => {
                      setScatterMode(m.id);
                      setScatterZoom(null);
                    }}
                    className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2 cursor-pointer"
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {scatterMode === 'PACE_DISTANCE' && sport === 'ALL' && (
                <span className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                  (Run)
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono font-bold">
              <button
                type="button"
                data-testid="progress-series-all"
                aria-pressed={showAllHistoryDots}
                onClick={() => setShowAllHistoryDots((v) => !v)}
                className="mr-channel-toggle px-1.5 py-0.5 cursor-pointer text-ap-ink dark:text-ap-chalk"
              >
                <span className="w-2 h-2 rounded-full bg-stone-500" />
                <span>Archive</span>
              </button>
              <button
                type="button"
                data-testid="progress-series-recent90"
                aria-pressed={showRecent90Dots}
                onClick={() => setShowRecent90Dots((v) => !v)}
                className="mr-channel-toggle px-1.5 py-0.5 cursor-pointer text-ap-ink dark:text-ap-chalk"
              >
                <span className="w-2 h-2 rounded-full bg-[#B83A24]" />
                <span>90d</span>
              </button>
              {scatterMode !== 'LOAD_HR' && (
                <button
                  type="button"
                  data-testid="progress-series-baseline"
                  aria-pressed={showBaselineCurve}
                  onClick={() => setShowBaselineCurve((v) => !v)}
                  className="mr-channel-toggle px-1.5 py-0.5 cursor-pointer text-ap-ink dark:text-ap-chalk"
                >
                  <span className="w-2.5 h-1 bg-[#1E4D36] dark:bg-[#86EFAC]" />
                  <span>{scatterMode === 'EF_TIME' ? 'OLS Trend' : 'Riegel'}</span>
                </button>
              )}
              {scatterZoom && (
                <button
                  type="button"
                  onClick={() => setScatterZoom(null)}
                  className="min-h-[44px] sm:min-h-[28px] px-2 border border-[#B83A24]/45 ap-text-brand cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
            {hoveredScatterPt ? (
              <span className="text-ap-ink dark:text-ap-chalk font-bold truncate">
                {hoveredScatterPt.date} · {hoveredScatterPt.name} ·{' '}
                {scatterMode === 'EF_TIME'
                  ? `EF ${hoveredScatterPt.efficiencyFactor?.toFixed(2) ?? '—'}${
                      hoveredFullAct?.aerobicDecouplingPct != null
                        ? ` · Drift ${hoveredFullAct.aerobicDecouplingPct.toFixed(1)}%`
                        : ''
                    } · ${hoveredScatterPt.avgHr || '—'} bpm`
                  : scatterMode === 'LOAD_HR'
                    ? `${hoveredScatterPt.trainingLoad} TSS · ${hoveredScatterPt.avgHr || '—'} bpm · ${formatDistance(hoveredScatterPt.distanceMeters, distanceUnit, 1)}`
                    : `${formatDistance(hoveredScatterPt.distanceMeters, distanceUnit, 1)} · ${formatPace(hoveredScatterPt.paceSecsPerKm, distanceUnit)} · ${hoveredScatterPt.trainingLoad} TSS`}
              </span>
            ) : (
              <span>
                Drag to zoom box · Tap any point to inspect or compare
                {scatterMode !== 'LOAD_HR' ? ' · Amber ring = Drift >5%' : ''}
              </span>
            )}
          </div>

          <svg
            viewBox={`0 0 ${scW} ${scH}`}
            className="w-full h-[170px] block select-none touch-none cursor-crosshair"
            aria-label="Performance scatter chart"
            onPointerDown={handleScatterPointerDown}
            onPointerMove={handleScatterPointerMove}
            onPointerUp={finishScatterPointer}
            onPointerCancel={handleScatterPointerCancel}
            onPointerLeave={() => {
              if (!dragOriginRef.current) setHoveredDotId(null);
            }}
          >
            {[0, 0.5, 1].map((f) => {
              const y = scPadT + f * scPlotH;
              const yLabel =
                scatterMode === 'PACE_DISTANCE'
                  ? formatPace(
                      Math.round(
                        scatterLayout.minPace + f * (scatterLayout.maxPace - scatterLayout.minPace)
                      ),
                      distanceUnit
                    ).replace(/\/(mi|km)/, '')
                  : scatterMode === 'EF_TIME'
                    ? (scatterLayout.maxEf - f * (scatterLayout.maxEf - scatterLayout.minEf)).toFixed(2)
                    : `${Math.round(
                        scatterLayout.maxLoad - f * (scatterLayout.maxLoad - scatterLayout.minLoad)
                      )}`;
              return (
                <g key={f}>
                  <line
                    x1={scPadL}
                    y1={y}
                    x2={scW - scPadR}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity="0.12"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={scPadL - 5}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
                  >
                    {yLabel}
                  </text>
                </g>
              );
            })}

            {/* Anchored Riegel Curve (Pace vs Dist) */}
            {showBaselineCurve &&
              scatterMode === 'PACE_DISTANCE' &&
              scatterLayout.riegelAnchor && (
                <path
                  d={(() => {
                    const anchor = scatterLayout.riegelAnchor!;
                    const pts: string[] = [];
                    for (let i = 0; i <= 12; i++) {
                      const frac = i / 12;
                      const distM =
                        scatterLayout.minDist + frac * (scatterLayout.maxDist - scatterLayout.minDist);
                      const predPace =
                        anchor.paceSecsKm *
                        Math.pow(Math.max(1000, distM) / anchor.distMeters, 0.06);
                      const x = scPadL + frac * scPlotW;
                      const yFrac =
                        (predPace - scatterLayout.minPace) /
                        (scatterLayout.maxPace - scatterLayout.minPace);
                      const y = scPadT + Math.max(0, Math.min(1, yFrac)) * scPlotH;
                      pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
                    }
                    return pts.join(' ');
                  })()}
                  fill="none"
                  className="stroke-[#1E4D36] dark:stroke-[#86EFAC]"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />
              )}

            {/* OLS Linear Trendline (EF Trend) */}
            {showBaselineCurve &&
              scatterMode === 'EF_TIME' &&
              scatterLayout.efOlsLine &&
              (() => {
                const { slopePer30d, intercept, startMs } = scatterLayout.efOlsLine!;
                const ef0 =
                  intercept +
                  slopePer30d * ((scatterLayout.minTimeMs - startMs) / (86_400_000 * 30));
                const ef1 =
                  intercept +
                  slopePer30d * ((scatterLayout.maxTimeMs - startMs) / (86_400_000 * 30));
                const y0Frac = Math.max(
                  0,
                  Math.min(1, 1 - (ef0 - scatterLayout.minEf) / (scatterLayout.maxEf - scatterLayout.minEf))
                );
                const y1Frac = Math.max(
                  0,
                  Math.min(1, 1 - (ef1 - scatterLayout.minEf) / (scatterLayout.maxEf - scatterLayout.minEf))
                );
                return (
                  <line
                    x1={scPadL}
                    y1={scPadT + y0Frac * scPlotH}
                    x2={scW - scPadR}
                    y2={scPadT + y1Frac * scPlotH}
                    className="stroke-[#1E4D36] dark:stroke-[#86EFAC]"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                  />
                );
              })()}

            {scatterDragBox && (
              <rect
                x={scPadL + scatterDragBox.x0 * scPlotW}
                y={scPadT + scatterDragBox.y0 * scPlotH}
                width={(scatterDragBox.x1 - scatterDragBox.x0) * scPlotW}
                height={(scatterDragBox.y1 - scatterDragBox.y0) * scPlotH}
                fill="#B83A24"
                fillOpacity="0.14"
                stroke="#B83A24"
                strokeWidth="1"
              />
            )}

            {scatterLayout.points.map((pt, idx) => {
              const ptMs = Date.parse(pt.date);
              const xFrac =
                scatterMode === 'PACE_DISTANCE'
                  ? (pt.distanceMeters - scatterLayout.minDist) /
                    (scatterLayout.maxDist - scatterLayout.minDist)
                  : scatterMode === 'EF_TIME'
                    ? (ptMs - scatterLayout.minTimeMs) /
                      (scatterLayout.maxTimeMs - scatterLayout.minTimeMs)
                    : (pt.avgHr - scatterLayout.minHr) /
                      (scatterLayout.maxHr - scatterLayout.minHr);

              const yFrac =
                scatterMode === 'PACE_DISTANCE'
                  ? (pt.paceSecsPerKm - scatterLayout.minPace) /
                    (scatterLayout.maxPace - scatterLayout.minPace)
                  : scatterMode === 'EF_TIME'
                    ? 1 -
                      ((pt.efficiencyFactor || 1.4) - scatterLayout.minEf) /
                        (scatterLayout.maxEf - scatterLayout.minEf)
                    : 1 -
                      (pt.trainingLoad - scatterLayout.minLoad) /
                        (scatterLayout.maxLoad - scatterLayout.minLoad);

              if (xFrac < -0.02 || xFrac > 1.02 || yFrac < -0.02 || yFrac > 1.02) return null;
              const x = scPadL + Math.max(0, Math.min(1, xFrac)) * scPlotW;
              const y = scPadT + Math.max(0, Math.min(1, yFrac)) * scPlotH;
              const isSelected = selectedActivityId === pt.activityId;
              const fullAct = activityById.get(pt.activityId);
              const highDrift = (fullAct?.aerobicDecouplingPct ?? 0) > 5;

              return (
                <g key={pt.activityId} data-scatter-dot="true">
                  {(pt.isLatest || isSelected) && (
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 8.5 : 7.8}
                      fill="none"
                      stroke="#B83A24"
                      strokeWidth={1.3}
                      strokeOpacity={0.55}
                      className="pointer-events-none"
                    />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r="12"
                    fill="transparent"
                    data-testid={`progress-scatter-dot-${idx}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${pt.name} (${pt.date}) · ${formatDistance(pt.distanceMeters, distanceUnit, 1)}`}
                    className="cursor-pointer focus:outline-none"
                    onMouseEnter={() => setHoveredDotId(pt.activityId)}
                    onClick={() => {
                      if (didScatterDragRef.current) return;
                      setSelectedActivityId(isSelected ? null : pt.activityId);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedActivityId(isSelected ? null : pt.activityId);
                      }
                    }}
                  >
                    <title>{`${pt.name} (${pt.date}) · ${formatDistance(pt.distanceMeters, distanceUnit, 1)} · ${formatPace(pt.paceSecsPerKm, distanceUnit)} · ${pt.trainingLoad} TSS`}</title>
                  </circle>
                  <circle
                    cx={x}
                    cy={y}
                    r={isSelected ? 5.8 : pt.isLatest ? 5.2 : pt.isRecent90d ? 4 : 3.2}
                    fill={
                      pt.isLatest || pt.isRecent90d
                        ? '#B83A24'
                        : '#6B675E'
                    }
                    stroke={
                      highDrift
                        ? '#D97706'
                        : isSelected || pt.isLatest
                          ? '#FFFFFF'
                          : 'none'
                    }
                    strokeWidth={highDrift || isSelected || pt.isLatest ? 1.6 : 0}
                    className="pointer-events-none"
                  />
                </g>
              );
            })}

            <text
              x={scPadL}
              y={scH - 6}
              fontSize="11"
              className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
            >
              {scatterMode === 'PACE_DISTANCE'
                ? formatDistance(scatterLayout.minDist, distanceUnit, 1)
                : scatterMode === 'EF_TIME'
                  ? new Date(scatterLayout.minTimeMs).toISOString().slice(0, 10)
                  : `${Math.round(scatterLayout.minHr)} bpm`}
            </text>
            <text
              x={scW - scPadR}
              y={scH - 6}
              textAnchor="end"
              fontSize="11"
              className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
            >
              {scatterMode === 'PACE_DISTANCE'
                ? `${formatDistance(scatterLayout.maxDist, distanceUnit, 1)} (faster higher)`
                : scatterMode === 'EF_TIME'
                  ? `${new Date(scatterLayout.maxTimeMs).toISOString().slice(0, 10)} (higher EF = fitter)`
                  : `${Math.round(scatterLayout.maxHr)} bpm`}
            </text>
          </svg>

          {selectedScatterAct && (
            <div
              data-testid="progress-selected-dot-bar"
              className="pt-2 border-t border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 font-mono text-[11px] tabular-nums">
                <strong className="font-sans text-ap-ink dark:text-ap-chalk">
                  {selectedScatterAct.name}
                </strong>{' '}
                · {selectedScatterAct.startDateLocal.slice(0, 10)} ·{' '}
                {formatDistance(selectedScatterAct.distanceMeters, distanceUnit, 1)} ·{' '}
                {Math.round(selectedScatterAct.trainingLoad)} TSS
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="progress-open-selected-run-btn"
                  onClick={() => handleOpenById(selectedScatterAct.id)}
                  className="min-h-[44px] sm:min-h-[30px] px-2.5 border border-[var(--ap-card-border)] font-bold text-ap-ink dark:text-ap-chalk hover:border-ap-ink/40 cursor-pointer"
                >
                  Open Review
                </button>
                <button
                  type="button"
                  data-testid="progress-compare-selected-run-btn"
                  onClick={() => handleCompareById(selectedScatterAct.id)}
                  className="min-h-[44px] sm:min-h-[30px] px-2.5 bg-[#B83A24] text-white font-bold cursor-pointer"
                >
                  Compare vs Latest
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Stack: Repeated Segments + PR Ladder (Hairline Divided) */}
        <div className="lg:col-span-5 pt-3 lg:pt-0 lg:pl-4 divide-y divide-[var(--ap-card-border)] min-w-0">
          <div
            data-testid="progress-repeated-segments"
            className="pb-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                Repeated Segments ({repeatedSegments.length})
              </div>
              <span className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                Tap for progression
              </span>
            </div>
            {repeatedSegments.length === 0 ? (
              <div className="text-xs text-ap-muted dark:text-ap-muted-dark py-1">
                Matched segments populate automatically from synced outdoor GPS routes.
              </div>
            ) : (
              <div className="divide-y divide-[var(--ap-card-border)]">
                {repeatedSegments.map((seg) => {
                  const sortedChrono = [...seg.efforts].sort((a, b) =>
                    a.startDateLocal.localeCompare(b.startDateLocal)
                  );
                  const latestEff = sortedChrono[sortedChrono.length - 1];
                  const isOpen = expandedSegmentId === seg.segmentId;
                  return (
                    <div key={seg.segmentId} className="py-1.5 first:pt-0 last:pb-0 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedSegmentId(isOpen ? null : seg.segmentId)}
                        className="w-full min-h-[44px] sm:min-h-[30px] text-left flex items-center justify-between gap-2 text-xs cursor-pointer hover:underline"
                      >
                        <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                          {seg.name}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] shrink-0 text-ap-muted dark:text-ap-muted-dark">
                          PR <strong className="ap-ink-emerald">{formatStopwatch(seg.prElapsedTimeSecs)}</strong> ·{' '}
                          {seg.efforts.length}×
                        </span>
                      </button>

                      {isOpen && (
                        <div className="pt-1.5 border-t border-[var(--ap-card-border)] space-y-2 text-[11px] font-mono">
                          {/* Embedded Scrollable Segment Time Progression SVG */}
                          {sortedChrono.length >= 2 && (() => {
                            const times = sortedChrono.map((e) => e.elapsedTimeSecs);
                            const minT = Math.min(...times) - 2;
                            const maxT = Math.max(...times) + 2;
                            const span = Math.max(1, maxT - minT);
                            const W = Math.max(260, sortedChrono.length * 40);
                            const H = 62;
                            const pX = 12;
                            const pT = 8;
                            const pB = 18;
                            const plotH = H - pT - pB;
                            return (
                              <div className="mr-scroll-track overflow-x-auto border border-[var(--ap-card-border)] p-1">
                                <svg
                                  width={W}
                                  height={H}
                                  viewBox={`0 0 ${W} ${H}`}
                                  className="block"
                                  aria-label={`${seg.name} progression`}
                                >
                                  <path
                                    d={sortedChrono
                                      .map((e, i) => {
                                        const x =
                                          sortedChrono.length === 1
                                            ? W / 2
                                            : pX +
                                              (i / Math.max(1, sortedChrono.length - 1)) *
                                                (W - pX * 2);
                                        const y = pT + ((e.elapsedTimeSecs - minT) / span) * plotH;
                                        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                                      })
                                      .join(' ')}
                                    fill="none"
                                    className="stroke-[#1E4D36] dark:stroke-[#86EFAC]"
                                    strokeWidth="1.7"
                                  />
                                  {sortedChrono.map((e, i) => {
                                    const x =
                                      sortedChrono.length === 1
                                        ? W / 2
                                        : pX +
                                          (i / Math.max(1, sortedChrono.length - 1)) * (W - pX * 2);
                                    const y = pT + ((e.elapsedTimeSecs - minT) / span) * plotH;
                                    const isPr = e.elapsedTimeSecs === seg.prElapsedTimeSecs;
                                    const isPicked = selectedSegmentEffortActId === e.activityId;
                                    return (
                                      <g key={e.effortId}>
                                        <circle
                                          cx={x}
                                          cy={y}
                                          r="12"
                                          fill="transparent"
                                          className="cursor-pointer"
                                          onClick={() => setSelectedSegmentEffortActId(e.activityId)}
                                        />
                                        <circle
                                          cx={x}
                                          cy={y}
                                          r={isPicked || isPr ? 4.8 : 3.4}
                                          fill={isPicked ? '#B83A24' : isPr ? '#1E4D36' : '#57544D'}
                                          stroke="#FFFFFF"
                                          strokeWidth="1.4"
                                          className="pointer-events-none"
                                        />
                                        <text
                                          x={x}
                                          y={H - 4}
                                          fontSize="10"
                                          textAnchor="middle"
                                          className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums pointer-events-none"
                                        >
                                          {e.date.slice(5)}
                                        </text>
                                      </g>
                                    );
                                  })}
                                </svg>
                              </div>
                            );
                          })()}

                          <div className="flex flex-wrap gap-1.5">
                            {sortedChrono.slice(-8).map((eff) => (
                              <button
                                key={eff.effortId}
                                type="button"
                                onClick={() => setSelectedSegmentEffortActId(eff.activityId)}
                                className={`min-h-[44px] sm:min-h-[26px] px-2 border cursor-pointer ${
                                  selectedSegmentEffortActId === eff.activityId
                                    ? 'bg-[#B83A24] border-[#B83A24] text-white'
                                    : eff.elapsedTimeSecs === seg.prElapsedTimeSecs
                                      ? 'border-[#1E4D36]/50 ap-ink-emerald font-bold'
                                      : 'border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk'
                                }`}
                              >
                                {eff.date.slice(5)} · {formatStopwatch(eff.elapsedTimeSecs)}
                              </button>
                            ))}
                          </div>
                          {(selectedSegmentEffortActId || latestEff?.activityId) && (
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenById(selectedSegmentEffortActId || latestEff.activityId)
                                }
                                className="min-h-[44px] sm:min-h-[28px] px-2 border border-[var(--ap-card-border)] font-bold cursor-pointer"
                              >
                                Open Run
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCompareById(
                                    selectedSegmentEffortActId || latestEff.activityId
                                  )
                                }
                                className="min-h-[44px] sm:min-h-[28px] px-2.5 bg-[#B83A24] text-white font-bold cursor-pointer"
                              >
                                Compare
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Clickable Personal Records Ladder */}
          <div
            data-testid="progress-pr-ladder"
            className="pt-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--ap-card-border)]">
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                {schoolMode ? 'Track & XC Benchmarks' : 'Personal Records'}
              </div>
              <span className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                Tap row to open or compare
              </span>
            </div>
            {analytics.personalRecords.length === 0 ? (
              <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
                Standard race &amp; time-trial benchmarks appear once timed efforts sync.
              </div>
            ) : (
              <div className="divide-y divide-[var(--ap-card-border)]">
                {analytics.personalRecords.map((pr) => (
                  <div
                    key={pr.bracketKey}
                    className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenById(pr.activityId)}
                      className="min-h-[44px] sm:min-h-[28px] text-left min-w-0 cursor-pointer hover:underline"
                    >
                      <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                        {pr.label}
                      </span>{' '}
                      <span className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        · {pr.date}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                      <span className="font-extrabold ap-ink-emerald">{pr.displayTime}</span>
                      <span className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        ({pr.displayPace})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCompareById(pr.activityId)}
                        className="min-h-[44px] sm:min-h-[28px] px-1.5 font-bold underline decoration-dotted underline-offset-4 text-ap-ink dark:text-ap-chalk hover:text-[#B83A24] dark:hover:text-[#F07A65] cursor-pointer"
                      >
                        Compare →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
