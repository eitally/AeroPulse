import React, { useMemo, useState } from 'react';
import type {
  AnnualMileageGoal,
  DistanceUnit,
  SportCategory,
  UnifiedActivity,
} from '../../types';
import {
  computePeriodProgressAnalytics,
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

const HEATMAP_TIER_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-stone-200/70 dark:bg-white/10',
  1: 'bg-[#F0D8D2] dark:bg-[#B83A24]/30',
  2: 'bg-[#E09B8D] dark:bg-[#B83A24]/55',
  3: 'bg-[#C85B45] dark:bg-[#B83A24]/85',
  4: 'bg-[#1E4D36] dark:bg-[#86EFAC]',
};

export const ProgressSummaryHub: React.FC<ProgressSummaryHubProps> = ({
  activities,
  distanceUnit,
  annualMileageGoals = [],
  schoolMode = false,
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
  const [scatterMode, setScatterMode] = useState<'PACE_DISTANCE' | 'LOAD_HR'>('PACE_DISTANCE');
  const [showAllHistoryDots, setShowAllHistoryDots] = useState(true);
  const [showRecent90Dots, setShowRecent90Dots] = useState(true);
  const [showBaselineCurve, setShowBaselineCurve] = useState(true);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [selectedHeatmapCell, setSelectedHeatmapCell] = useState<{
    year: number;
    label: string;
    sessions: number;
    distanceMeters: number;
    loadTss: number;
    topActivityId: string | null;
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
      latestActivity && latestActivity.id !== targetAct.id
        ? latestActivity
        : secondLatestSameSport || targetAct;
    if (onCompareActivities) {
      onCompareActivities(primary, primary.id === targetAct.id ? '' : targetAct.id);
    } else if (onSelectActivity) {
      onSelectActivity(targetAct);
    }
  };

  const selectedScatterAct = selectedActivityId ? activityById.get(selectedActivityId) || null : null;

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

  const weeklyAvgTss = useMemo(() => {
    const weeks =
      period === 'WEEK'
        ? 1
        : period === 'MONTH'
          ? 4.3
          : Math.max(1, Math.min(52, Math.ceil(analytics.activityCount / 3)));
    return Math.round(analytics.totalLoadTss / weeks);
  }, [analytics.activityCount, analytics.totalLoadTss, period]);

  const scatterLayout = useMemo(() => {
    const visiblePts = analytics.scatterPoints.filter((p) =>
      p.isRecent90d ? showRecent90Dots : showAllHistoryDots
    );
    const valid =
      scatterMode === 'PACE_DISTANCE'
        ? visiblePts.filter((p) => p.distanceMeters > 0 && p.paceSecsPerKm > 0)
        : visiblePts.filter((p) => p.trainingLoad > 0 || p.avgHr > 0);
    const distances = valid.map((p) => p.distanceMeters);
    const paces = valid.map((p) => p.paceSecsPerKm);
    const loads = valid.map((p) => p.trainingLoad);
    const hrs = valid.map((p) => p.avgHr || 145);

    const minDist = distances.length ? Math.min(...distances) * 0.9 : 1000;
    const maxDist = distances.length ? Math.max(...distances) * 1.05 : 22000;
    const minPace = paces.length ? Math.max(130, Math.min(...paces) - 15) : 210;
    const maxPace = paces.length ? Math.min(600, Math.max(...paces) + 15) : 420;
    const minLoad = loads.length ? Math.max(0, Math.min(...loads) - 10) : 0;
    const maxLoad = loads.length ? Math.max(80, Math.max(...loads) + 15) : 160;
    const minHr = hrs.length ? Math.max(95, Math.min(...hrs) - 8) : 110;
    const maxHr = hrs.length ? Math.min(205, Math.max(...hrs) + 8) : 190;

    return {
      points: valid,
      minDist,
      maxDist: Math.max(minDist + 500, maxDist),
      minPace,
      maxPace: Math.max(minPace + 20, maxPace),
      minLoad,
      maxLoad: Math.max(minLoad + 20, maxLoad),
      minHr,
      maxHr: Math.max(minHr + 15, maxHr),
    };
  }, [analytics.scatterPoints, scatterMode, showAllHistoryDots, showRecent90Dots]);

  if (activities.length === 0) return null;

  return (
    <section
      data-testid="progress-summary-hub"
      aria-label="Training Progress and Summary Hub"
      className="rounded-2xl liquid-glass p-4 sm:p-5 space-y-4 border border-[var(--ap-card-border)]"
    >
      {/* 1. PERIOD SCOPE + YEAR/MONTH + SPORT FILTER HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-ap-ink dark:text-ap-chalk">
              Progress &amp; Summary · {analytics.periodLabel}
            </h2>
            <span className="px-2 py-0.5 rounded-md ap-card-inset font-mono text-[11px] font-bold text-[#1E4D36] dark:text-[#86EFAC]">
              {analytics.activityCount} sessions · {analytics.totalLoadTss.toLocaleString()} TSS
            </span>
          </div>
          <p className="text-[11px] text-ap-muted dark:text-ap-muted-dark font-mono">
            Click any bar bucket, heatmap block, PR, segment dot, or scatter run to inspect or compare head-to-head.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Week | Month | Year | All Time */}
          <div
            role="group"
            aria-label="Summary period scope"
            className="inline-flex rounded-lg p-0.5 ap-card-inset text-xs font-bold"
          >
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
                onClick={() => setPeriod(item.id)}
                className={`min-h-[36px] px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  period === item.id
                    ? 'bg-[#121413] text-[#D8FF2A] dark:bg-[#D8FF2A] dark:text-[#121413]'
                    : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Sport Filter */}
          <div
            role="group"
            aria-label="Sport category filter"
            className="inline-flex rounded-lg p-0.5 ap-card-inset text-xs font-semibold"
          >
            {(['ALL', 'Running', 'Cycling'] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                data-testid={`progress-sport-${sp.toLowerCase()}`}
                aria-pressed={sport === sp}
                onClick={() => setSport(sp)}
                className={`min-h-[36px] px-2.5 py-1 rounded-md cursor-pointer ${
                  sport === sp
                    ? 'bg-[#B83A24] text-white'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                {sp === 'ALL' ? 'All' : sp === 'Running' ? 'Run' : 'Bike'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Year Pills + Month Chips */}
      {(period === 'YEAR' || period === 'MONTH') && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {analytics.availableYears.slice(0, 6).map((yr) => (
              <button
                key={yr}
                type="button"
                data-testid={`progress-year-${yr}`}
                onClick={() => setSelectedYear(yr)}
                className={`min-h-[32px] px-2.5 py-0.5 rounded-md font-mono text-xs font-bold border cursor-pointer ${
                  selectedYear === yr
                    ? 'bg-ap-ink text-ap-chalk border-ap-ink dark:bg-ap-chalk dark:text-ap-ink'
                    : 'bg-white dark:bg-ap-carbon border-[var(--ap-card-border)] text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>

          {period === 'MONTH' && (
            <div className="flex flex-wrap items-center gap-1">
              {MONTH_NAMES.map((mName, idx) => (
                <button
                  key={mName}
                  type="button"
                  data-testid={`progress-month-${idx}`}
                  onClick={() => setSelectedMonthIdx(idx)}
                  className={`min-h-[30px] px-2 py-0.5 rounded font-mono text-[11px] font-bold cursor-pointer ${
                    selectedMonthIdx === idx
                      ? 'bg-[#B83A24] text-white'
                      : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
                  }`}
                >
                  {mName}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. DENSE PERIOD KPI + GOAL PACING STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="rounded-xl ap-card-inset px-3 py-2">
          <div className="text-[10px] font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
            Distance
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-ap-ink dark:text-ap-chalk">
            {formatDistance(analytics.totalDistanceMeters, distanceUnit, 1)}
          </div>
          <div className="text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark">
            Avg {formatDistance(analytics.avgRunMeters, distanceUnit, 1)}/run
          </div>
        </div>

        <div className="rounded-xl ap-card-inset px-3 py-2">
          <div className="text-[10px] font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
            Moving Time
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-ap-ink dark:text-ap-chalk">
            {(analytics.totalMovingSecs / 3600).toFixed(1)}h
          </div>
          <div className="text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark">
            AM {analytics.amCount} · PM {analytics.pmCount}
          </div>
        </div>

        <div className="rounded-xl ap-card-inset px-3 py-2">
          <div className="text-[10px] font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
            Avg Pace
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-ap-ink dark:text-ap-chalk">
            {analytics.avgPaceSecsPerKm ? formatPace(analytics.avgPaceSecsPerKm, distanceUnit) : '—'}
          </div>
          <div className="text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark">
            {analytics.longestActivityId && (
              <button
                type="button"
                onClick={() => handleOpenById(analytics.longestActivityId!)}
                className="underline cursor-pointer hover:text-[#B83A24]"
              >
                Longest {formatDistance(analytics.longestDistanceMeters, distanceUnit, 1)}
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl ap-card-inset px-3 py-2">
          <div className="text-[10px] font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
            Load (TSS)
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-[#B83A24] dark:text-[#F07A65]">
            {analytics.totalLoadTss.toLocaleString()} TSS
          </div>
          <div className="text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark">
            ~{weeklyAvgTss} TSS/wk avg
          </div>
        </div>

        <div className="rounded-xl ap-card-inset px-3 py-2">
          <div className="text-[10px] font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
            Elevation Gain
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-ap-ink dark:text-ap-chalk">
            {distanceUnit === 'mi'
              ? `+${Math.round(analytics.totalElevGainMeters * 3.28084).toLocaleString()} ft`
              : `+${analytics.totalElevGainMeters.toLocaleString()} m`}
          </div>
          <div className="text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark">
            {analytics.activityCount} activities
          </div>
        </div>

        <div className="rounded-xl ap-card-inset px-3 py-2">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
            <span>{selectedYear} Goal</span>
            <span className="font-bold text-[#1E4D36] dark:text-[#86EFAC]">
              {analytics.goalProgressPct}%
            </span>
          </div>
          <div className="mt-1.5 h-2 rounded-full bg-stone-200 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#1E4D36] dark:bg-[#86EFAC]"
              style={{ width: `${Math.min(100, analytics.goalProgressPct)}%` }}
            />
          </div>
          <div className="mt-1 text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark truncate">
            {formatDistance(analytics.remainingMeters, distanceUnit, 0)} to{' '}
            {formatDistance(analytics.goalTargetMeters, distanceUnit, 0)}
          </div>
        </div>
      </div>

      {/* 3. ROW A: VOLUME CHART + MULTI-YEAR CONSISTENCY HEATMAP */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Volume / Load Bar Chart */}
        <div
          data-testid="progress-volume-chart"
          className="lg:col-span-6 rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
              Volume Over Time ({selectedYear})
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono font-bold">
              <div className="inline-flex rounded-md p-0.5 ap-card-inset">
                <button
                  type="button"
                  data-testid="progress-volume-metric-distance"
                  onClick={() => setVolumeMetric('DISTANCE')}
                  className={`px-2 py-0.5 rounded cursor-pointer ${
                    volumeMetric === 'DISTANCE'
                      ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                      : 'text-ap-muted dark:text-ap-muted-dark'
                  }`}
                >
                  Distance
                </button>
                <button
                  type="button"
                  data-testid="progress-volume-metric-load"
                  onClick={() => setVolumeMetric('LOAD')}
                  className={`px-2 py-0.5 rounded cursor-pointer ${
                    volumeMetric === 'LOAD'
                      ? 'bg-[#B83A24] text-white'
                      : 'text-ap-muted dark:text-ap-muted-dark'
                  }`}
                >
                  Load (TSS)
                </button>
              </div>
              <div className="inline-flex rounded-md p-0.5 ap-card-inset">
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
                    onClick={() => setVolumeGranularity(g.id)}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      volumeGranularity === g.id
                        ? 'bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk shadow-xs'
                        : 'text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <svg viewBox="0 0 360 128" className="w-full h-[128px] block" aria-label="Training volume over time">
            {activeBars.map((bar, idx) => {
              const slotW = 340 / Math.max(1, activeBars.length);
              const barW = Math.max(8, Math.min(26, slotW - 5));
              const x = 10 + idx * slotW + (slotW - barW) / 2;
              const rawVal = volumeMetric === 'LOAD' ? bar.loadTss : bar.valueMeters;
              const barH = Math.max(2, Math.round((rawVal / maxBarVal) * 94));
              const y = 104 - barH;
              const barFill = bar.isCurrent
                ? '#B83A24'
                : volumeMetric === 'LOAD'
                  ? '#D97706'
                  : '#1E4D36';
              const valueText =
                volumeMetric === 'LOAD'
                  ? `${bar.loadTss} TSS`
                  : formatDistance(bar.valueMeters, distanceUnit, 1);

              return (
                <g key={`${bar.label}-${idx}`}>
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx="3"
                    fill={barFill}
                    fillOpacity={bar.isCurrent ? 0.95 : 0.72}
                    className="cursor-pointer hover:opacity-100"
                    onClick={() => {
                      const maybeMonthIdx = (bar as { monthIdx?: unknown }).monthIdx;
                      if (volumeGranularity === 'MONTHLY' && typeof maybeMonthIdx === 'number') {
                        setPeriod('MONTH');
                        setSelectedMonthIdx(maybeMonthIdx);
                      }
                    }}
                  >
                    <title>{`${bar.label}: ${valueText} · ${bar.loadTss} TSS`}</title>
                  </rect>
                  <text
                    x={x + barW / 2}
                    y="120"
                    textAnchor="middle"
                    className="fill-stone-500 dark:fill-stone-400 text-[9px] font-mono"
                  >
                    {bar.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Multi-Year Weekly Consistency Heatmap */}
        <div
          data-testid="progress-consistency-heatmap"
          className="lg:col-span-6 rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
              Multi-Year Consistency Heatmap
            </div>
            <div className="flex items-center gap-1 text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark">
              <span>Rest</span>
              {([0, 1, 2, 3, 4] as const).map((tier) => (
                <span key={tier} className={`w-2.5 h-2.5 rounded-xs ${HEATMAP_TIER_CLASSES[tier]}`} />
              ))}
              <span>Peak</span>
            </div>
          </div>

          <div className="space-y-1.5 overflow-x-auto">
            {analytics.heatmapRows.map((row) => (
              <div key={row.year} className="flex items-center gap-2 min-w-[320px]">
                <span className="w-10 shrink-0 font-mono text-[11px] font-bold text-ap-ink dark:text-ap-chalk">
                  {row.year}
                </span>
                <div
                  className="grid gap-1 flex-1"
                  style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                >
                  {row.cells.map((cell) => (
                    <button
                      key={`${row.year}-${cell.bucketIndex}`}
                      type="button"
                      disabled={cell.sessions === 0}
                      title={`${cell.label}: ${cell.sessions} sessions · ${formatDistance(cell.distanceMeters, distanceUnit, 1)} · ${cell.loadTss} TSS`}
                      onClick={() =>
                        setSelectedHeatmapCell({
                          year: row.year,
                          label: cell.label,
                          sessions: cell.sessions,
                          distanceMeters: cell.distanceMeters,
                          loadTss: cell.loadTss,
                          topActivityId: cell.topActivityId,
                        })
                      }
                      className={`h-4 rounded-xs transition-transform ${
                        HEATMAP_TIER_CLASSES[cell.tier]
                      } ${cell.sessions > 0 ? 'cursor-pointer hover:scale-125' : 'cursor-default'}`}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>

          {selectedHeatmapCell ? (
            <div className="rounded-lg ap-card-inset px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-ap-ink dark:text-ap-chalk font-bold">
                {selectedHeatmapCell.label}: {selectedHeatmapCell.sessions} sessions ·{' '}
                {formatDistance(selectedHeatmapCell.distanceMeters, distanceUnit, 1)} ·{' '}
                {selectedHeatmapCell.loadTss} TSS
              </span>
              {selectedHeatmapCell.topActivityId && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenById(selectedHeatmapCell.topActivityId!)}
                    className="px-2 py-0.5 rounded border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-bold cursor-pointer"
                  >
                    Open Top Run
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCompareById(selectedHeatmapCell.topActivityId!)}
                    className="px-2 py-0.5 rounded bg-[#B83A24] text-white font-bold cursor-pointer"
                  >
                    Compare
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex justify-between text-[9.5px] font-mono text-ap-muted dark:text-ap-muted-dark pl-12">
              {MONTH_NAMES.filter((_, idx) => idx % 2 === 0).map((m) => (
                <span key={m}>{m}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. ROW B: INTERACTIVE PERFORMANCE SCATTER + REPEATED SEGMENTS + PR LADDER */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        {/* Clickable Scatter + Series Activation Pills */}
        <div
          data-testid="progress-scatter-chart"
          className="lg:col-span-7 rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-3 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-md p-0.5 ap-card-inset text-[10.5px] font-mono font-bold">
              <button
                type="button"
                onClick={() => setScatterMode('PACE_DISTANCE')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  scatterMode === 'PACE_DISTANCE'
                    ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                Pace vs. Distance
              </button>
              <button
                type="button"
                onClick={() => setScatterMode('LOAD_HR')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  scatterMode === 'LOAD_HR'
                    ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                Load (TSS) &amp; HR
              </button>
            </div>

            {/* Activate/Deactivate Series */}
            <div className="flex flex-wrap items-center gap-1 text-[10.5px] font-mono font-bold">
              <button
                type="button"
                data-testid="progress-series-all"
                aria-pressed={showAllHistoryDots}
                onClick={() => setShowAllHistoryDots((v) => !v)}
                className={`px-2 py-0.5 rounded border cursor-pointer ${
                  showAllHistoryDots
                    ? 'bg-stone-700 text-white border-stone-700'
                    : 'bg-white dark:bg-ap-carbon text-ap-muted border-[var(--ap-card-border)] opacity-55'
                }`}
              >
                All History
              </button>
              <button
                type="button"
                data-testid="progress-series-recent90"
                aria-pressed={showRecent90Dots}
                onClick={() => setShowRecent90Dots((v) => !v)}
                className={`px-2 py-0.5 rounded border cursor-pointer ${
                  showRecent90Dots
                    ? 'bg-[#B83A24] text-white border-[#B83A24]'
                    : 'bg-white dark:bg-ap-carbon text-ap-muted border-[var(--ap-card-border)] opacity-55'
                }`}
              >
                Last 90d
              </button>
              <button
                type="button"
                data-testid="progress-series-baseline"
                aria-pressed={showBaselineCurve}
                onClick={() => setShowBaselineCurve((v) => !v)}
                className={`px-2 py-0.5 rounded border cursor-pointer ${
                  showBaselineCurve
                    ? 'bg-[#1E4D36] text-white border-[#1E4D36]'
                    : 'bg-white dark:bg-ap-carbon text-ap-muted border-[var(--ap-card-border)] opacity-55'
                }`}
              >
                Baseline Curve
              </button>
            </div>
          </div>

          <svg
            viewBox="0 0 420 156"
            className="w-full h-[156px] block rounded-lg ap-card-inset"
            aria-label="Performance scatter chart"
          >
            {[0.25, 0.5, 0.75].map((f) => (
              <line
                key={f}
                x1="36"
                y1={16 + f * 116}
                x2="404"
                y2={16 + f * 116}
                stroke="currentColor"
                strokeOpacity="0.14"
                strokeDasharray="3 3"
              />
            ))}

            {/* Baseline Riegel fatigue curve when enabled in Pace-vs-Distance mode */}
            {showBaselineCurve && scatterMode === 'PACE_DISTANCE' && analytics.avgPaceSecsPerKm && (
              <path
                d={(() => {
                  const baseP = analytics.avgPaceSecsPerKm;
                  const pts: string[] = [];
                  for (let i = 0; i <= 10; i++) {
                    const frac = i / 10;
                    const distM =
                      scatterLayout.minDist + frac * (scatterLayout.maxDist - scatterLayout.minDist);
                    const predPace = baseP * Math.pow(Math.max(1000, distM) / 8000, 0.06);
                    const x = 36 + frac * 368;
                    const yFrac =
                      (predPace - scatterLayout.minPace) /
                      (scatterLayout.maxPace - scatterLayout.minPace);
                    const y = 16 + Math.max(0, Math.min(1, yFrac)) * 116;
                    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
                  }
                  return pts.join(' ');
                })()}
                fill="none"
                stroke="#1E4D36"
                strokeWidth="2"
                strokeDasharray="5 4"
              />
            )}

            {scatterLayout.points.map((pt, idx) => {
              const xFrac =
                scatterMode === 'PACE_DISTANCE'
                  ? (pt.distanceMeters - scatterLayout.minDist) /
                    (scatterLayout.maxDist - scatterLayout.minDist)
                  : (pt.avgHr - scatterLayout.minHr) /
                    (scatterLayout.maxHr - scatterLayout.minHr);
              const yFrac =
                scatterMode === 'PACE_DISTANCE'
                  ? (pt.paceSecsPerKm - scatterLayout.minPace) /
                    (scatterLayout.maxPace - scatterLayout.minPace)
                  : 1 -
                    (pt.trainingLoad - scatterLayout.minLoad) /
                      (scatterLayout.maxLoad - scatterLayout.minLoad);
              const x = 36 + Math.max(0, Math.min(1, xFrac)) * 368;
              const y = 16 + Math.max(0, Math.min(1, yFrac)) * 116;
              const isSelected = selectedActivityId === pt.activityId;

              return (
                <g key={pt.activityId}>
                  <circle
                    cx={x}
                    cy={y}
                    r="11"
                    fill="transparent"
                    data-testid={`progress-scatter-dot-${idx}`}
                    className="cursor-pointer"
                    onClick={() => setSelectedActivityId(isSelected ? null : pt.activityId)}
                  >
                    <title>{`${pt.name} (${pt.date}) · ${formatDistance(pt.distanceMeters, distanceUnit, 1)} · ${formatPace(pt.paceSecsPerKm, distanceUnit)} · ${pt.trainingLoad} TSS`}</title>
                  </circle>
                  <circle
                    cx={x}
                    cy={y}
                    r={isSelected ? 6 : pt.isLatest ? 5.2 : pt.isRecent90d ? 4 : 3}
                    fill={
                      pt.isLatest
                        ? '#D8FF2A'
                        : pt.isRecent90d
                          ? '#B83A24'
                          : '#6B675E'
                    }
                    stroke={isSelected || pt.isLatest ? '#121413' : 'none'}
                    strokeWidth={isSelected || pt.isLatest ? 1.8 : 0}
                    className="pointer-events-none"
                  />
                </g>
              );
            })}

            <text x="36" y="148" className="fill-stone-500 dark:fill-stone-400 text-[9.5px] font-mono">
              {scatterMode === 'PACE_DISTANCE'
                ? `${formatDistance(scatterLayout.minDist, distanceUnit, 1)} → ${formatDistance(scatterLayout.maxDist, distanceUnit, 1)} (faster higher)`
                : `${Math.round(scatterLayout.minHr)} → ${Math.round(scatterLayout.maxHr)} bpm vs. Load (TSS)`}
            </text>
          </svg>

          {selectedScatterAct && (
            <div
              data-testid="progress-selected-dot-bar"
              className="rounded-lg ap-card-inset px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 font-mono text-[11px]">
                <strong className="font-sans text-ap-ink dark:text-ap-chalk">
                  {selectedScatterAct.name}
                </strong>{' '}
                · {selectedScatterAct.startDateLocal.slice(0, 10)} ·{' '}
                {formatDistance(selectedScatterAct.distanceMeters, distanceUnit, 1)} ·{' '}
                {Math.round(selectedScatterAct.trainingLoad)} TSS
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="progress-open-selected-run-btn"
                  onClick={() => handleOpenById(selectedScatterAct.id)}
                  className="min-h-[34px] px-2.5 py-1 rounded-md border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
                >
                  Open Review
                </button>
                <button
                  type="button"
                  data-testid="progress-compare-selected-run-btn"
                  onClick={() => handleCompareById(selectedScatterAct.id)}
                  className="min-h-[34px] px-2.5 py-1 rounded-md bg-[#B83A24] text-white font-bold cursor-pointer"
                >
                  Compare vs Latest
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Stack: Repeated Segments + PR Ladder */}
        <div className="lg:col-span-5 space-y-3 min-w-0">
          {/* Repeated Segments Leaderboard */}
          <div
            data-testid="progress-repeated-segments"
            className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                Repeated Segments ({repeatedSegments.length})
              </div>
              <span className="text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark">
                Tap segment for history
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
                        onClick={() =>
                          setExpandedSegmentId(isOpen ? null : seg.segmentId)
                        }
                        className="w-full text-left flex items-center justify-between gap-2 text-xs cursor-pointer hover:underline"
                      >
                        <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                          {seg.name}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] shrink-0 text-ap-muted dark:text-ap-muted-dark">
                          PR <strong className="text-[#1E4D36] dark:text-[#86EFAC]">{formatStopwatch(seg.prElapsedTimeSecs)}</strong> ·{' '}
                          {seg.efforts.length}×
                        </span>
                      </button>

                      {isOpen && (
                        <div className="rounded-lg ap-card-inset p-2 space-y-1.5 text-[11px] font-mono">
                          <div className="flex flex-wrap gap-1.5">
                            {sortedChrono.slice(-8).map((eff) => (
                              <button
                                key={eff.effortId}
                                type="button"
                                onClick={() => setSelectedSegmentEffortActId(eff.activityId)}
                                className={`px-2 py-0.5 rounded border cursor-pointer ${
                                  selectedSegmentEffortActId === eff.activityId
                                    ? 'bg-[#B83A24] border-[#B83A24] text-white'
                                    : eff.elapsedTimeSecs === seg.prElapsedTimeSecs
                                      ? 'ap-status-prime'
                                      : 'bg-white dark:bg-ap-carbon border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk'
                                }`}
                              >
                                {eff.date.slice(5)} · {formatStopwatch(eff.elapsedTimeSecs)}
                              </button>
                            ))}
                          </div>
                          {(selectedSegmentEffortActId || latestEff?.activityId) && (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenById(selectedSegmentEffortActId || latestEff.activityId)
                                }
                                className="px-2 py-0.5 rounded border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-bold cursor-pointer"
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
                                className="px-2 py-0.5 rounded bg-[#B83A24] text-white font-bold cursor-pointer"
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
            className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                {schoolMode ? 'Track & XC Benchmarks' : 'Personal Records'}
              </div>
              <span className="text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark">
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
                      className="text-left min-w-0 cursor-pointer hover:underline"
                    >
                      <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                        {pr.label}
                      </span>{' '}
                      <span className="font-mono text-[10.5px] text-ap-muted dark:text-ap-muted-dark">
                        · {pr.date}
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                      <span className="font-extrabold text-[#1E4D36] dark:text-[#86EFAC]">
                        {pr.displayTime}
                      </span>
                      <span className="text-[10.5px] text-ap-muted dark:text-ap-muted-dark">
                        ({pr.displayPace})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCompareById(pr.activityId)}
                        className="px-1.5 py-0.5 rounded border border-[var(--ap-card-border)] text-[10px] font-bold hover:border-[#B83A24] cursor-pointer"
                      >
                        Compare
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
