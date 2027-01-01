import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from '../icons/PhosphorIcons';
import { MobileBottomSheet } from '../MobileBottomSheet';
import type {
  AnnualMileageGoal,
  CompetitiveSeasonKey,
  DistanceUnit,
  RetrospectiveHorizonMode,
  SportCategory,
  TrailingWindowDays,
  UnifiedActivity,
} from '../../types';
import {
  computeCareerNotablesAndEchoes,
  computeCareerPrDepthMatrix,
  computeCareerWeeklyMosaic,
  computeHabitAndCircadianProfile,
  computeTrailingRibbonSeries,
  filterActivitiesByRetrospectiveScope,
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
  resolveActivityIsoDate,
  resolveActivityPaceSecsPerKm,
} from '../../physiology/retrospectiveEngine';
import { buildRepeatedSegmentsFromActivities } from '../SegmentEffortOverTimeChart';
import { formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';
import { RetrospectiveTimeSpine } from './RetrospectiveTimeSpine';
import { TrailingMomentumGhostChart } from './TrailingMomentumGhostChart';
import { CareerWeeklyMosaic } from './CareerWeeklyMosaic';
import { HabitAutobiographyStrip } from './HabitAutobiographyStrip';
import { CareerPrDepthMatrix } from './CareerPrDepthMatrix';

export interface ProgressSummaryHubProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  annualMileageGoals?: AnnualMileageGoal[];
  schoolMode?: boolean;
  safeSportHideWeight?: boolean;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onCompareActivities?: (primary: UnifiedActivity, compareActivityId: string) => void;
  onInspectNinetyDayPeak?: (activityId: string) => void;
  onScopedActivitiesChange?: (scoped: UnifiedActivity[], label: string) => void;
}

type ScopeMode = 'WEEK' | 'MONTH' | 'YEAR' | 'ALL';

export const ProgressSummaryHub: React.FC<ProgressSummaryHubProps> = ({
  activities,
  distanceUnit,
  annualMileageGoals = [],
  schoolMode = false,
  safeSportHideWeight = false,
  onSelectActivity,
  onCompareActivities,
  onInspectNinetyDayPeak,
  onScopedActivitiesChange,
}) => {
  const latestActivity = useMemo(() => {
    if (activities.length === 0) return null;
    return (
      [...activities].sort((a, b) =>
        (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
      )[0] || null
    );
  }, [activities]);

  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const a of activities) {
      const y = Number(resolveActivityIsoDate(a).slice(0, 4));
      if (Number.isFinite(y) && y >= 2005 && y <= 2100) yrs.add(y);
    }
    if (yrs.size === 0) yrs.add(new Date().getFullYear());
    return Array.from(yrs).sort((a, b) => b - a);
  }, [activities]);

  const initialYear = availableYears[0] || new Date().getFullYear();
  const initialMonth = useMemo(() => {
    const m = latestActivity ? Number(resolveActivityIsoDate(latestActivity).slice(5, 7)) - 1 : new Date().getMonth();
    return Number.isFinite(m) && m >= 0 && m <= 11 ? m : new Date().getMonth();
  }, [latestActivity]);

  const [horizon, setHorizon] = useState<RetrospectiveHorizonMode>('YEAR');
  const [selectedYear, setSelectedYear] = useState<number>(initialYear);
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(initialMonth);
  const [selectedSeason, setSelectedSeason] = useState<CompetitiveSeasonKey | null>('FALL_XC');
  const [selectedSport, setSelectedSport] = useState<SportCategory | 'ALL'>('ALL');
  const [volumeMetric, setVolumeMetric] = useState<'DISTANCE' | 'LOAD'>('DISTANCE');
  const [ribbonMode, setRibbonMode] = useState<'RIBBON' | 'BARS'>('RIBBON');
  const [windowDaysOverride, setWindowDaysOverride] = useState<TrailingWindowDays | null>(null);
  const [showAllMosaicYears, setShowAllMosaicYears] = useState(false);
  const [scatterMode, setScatterMode] = useState<'PACE_DISTANCE' | 'EF_TIME' | 'LOAD_HR'>('PACE_DISTANCE');
  const [hoveredDotIdx, setHoveredDotIdx] = useState<number | null>(null);
  const [selectedDotActivityId, setSelectedDotActivityId] = useState<string | null>(null);
  const [expandedSegmentId, setExpandedSegmentId] = useState<string | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isMobileLabSheetOpen, setIsMobileLabSheetOpen] = useState(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);

  useEffect(() => {
    setSelectedYear(initialYear);
  }, [initialYear]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const activityById = useMemo(() => {
    const map = new Map<string, UnifiedActivity>();
    for (const a of activities) map.set(a.id, a);
    return map;
  }, [activities]);

  const scopedActivities = useMemo(
    () =>
      filterActivitiesByRetrospectiveScope(activities, {
        horizon,
        year: selectedYear,
        monthIndex: selectedMonthIdx,
        season: selectedSeason,
        sport: selectedSport,
      }),
    [activities, horizon, selectedYear, selectedMonthIdx, selectedSeason, selectedSport]
  );

  const sportFilteredAll = useMemo(
    () =>
      selectedSport === 'ALL'
        ? activities
        : activities.filter((a) => a.sportCategory === selectedSport),
    [activities, selectedSport]
  );

  const defaultWindowDays: TrailingWindowDays =
    horizon === 'WEEK' ? 7 : horizon === 'MONTH' ? 30 : horizon === 'SEASON' ? 30 : horizon === 'YEAR' ? 90 : 365;
  const trailingWindowDays: TrailingWindowDays = windowDaysOverride ?? defaultWindowDays;

  const matchedAnnualGoalMeters = useMemo(() => {
    const targetSp = selectedSport === 'ALL' ? 'Running' : selectedSport;
    const match =
      annualMileageGoals.find((g) => g.year === selectedYear && g.sportCategory === targetSp) ||
      annualMileageGoals.find((g) => g.sportCategory === targetSp);
    return match?.targetDistanceMeters || 0;
  }, [annualMileageGoals, selectedYear, selectedSport]);

  const trailingSeries = useMemo(
    () =>
      computeTrailingRibbonSeries(activities, {
        horizon,
        year: selectedYear,
        season: selectedSeason,
        monthIndex: selectedMonthIdx,
        sport: selectedSport,
        annualGoalMeters: matchedAnnualGoalMeters || undefined,
        explicitWindowDays: trailingWindowDays,
      }),
    [
      activities,
      horizon,
      selectedYear,
      selectedSeason,
      selectedMonthIdx,
      selectedSport,
      matchedAnnualGoalMeters,
      trailingWindowDays,
    ]
  );

  useEffect(() => {
    onScopedActivitiesChange?.(scopedActivities, trailingSeries.horizonLabel);
  }, [scopedActivities, trailingSeries.horizonLabel, onScopedActivitiesChange]);

  const prRows = useMemo(
    () =>
      computeCareerPrDepthMatrix(sportFilteredAll, {
        schoolMode,
      }),
    [sportFilteredAll, schoolMode]
  );

  const prActivityIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of prRows) {
      if (r.allTimeBest?.activityId) ids.add(r.allTimeBest.activityId);
    }
    return ids;
  }, [prRows]);

  const allMosaicRows = useMemo(
    () =>
      computeCareerWeeklyMosaic(sportFilteredAll, {
        sport: selectedSport,
        prActivityIds,
      }),
    [sportFilteredAll, selectedSport, prActivityIds]
  );

  const mosaicRows = useMemo(
    () => (showAllMosaicYears ? allMosaicRows.slice(0, 14) : allMosaicRows.slice(0, 6)),
    [allMosaicRows, showAllMosaicYears]
  );

  const habitProfile = useMemo(
    () =>
      computeHabitAndCircadianProfile(
        scopedActivities.length >= 6 ? scopedActivities : sportFilteredAll,
        { sport: selectedSport, distanceUnit, weeklyTargetDays: 4 }
      ),
    [scopedActivities, sportFilteredAll, selectedSport, distanceUnit]
  );

  const echoes = useMemo(
    () =>
      latestActivity
        ? computeCareerNotablesAndEchoes(sportFilteredAll, {
            distanceUnit,
            targetActivityId: latestActivity.id,
          }).echoes
        : [],
    [latestActivity, sportFilteredAll, distanceUnit]
  );

  const repeatedSegments = useMemo(
    () => buildRepeatedSegmentsFromActivities(sportFilteredAll).slice(0, 6),
    [sportFilteredAll]
  );

  // Headline KPIs for active scope
  const kpis = useMemo(() => {
    let dist = 0;
    let load = 0;
    let dur = 0;
    let elev = 0;
    let runDist = 0;
    let runDur = 0;
    let offCount = 0;
    let longestRunMeters = 0;
    let hasNonRun = false;
    for (const a of scopedActivities) {
      const d = resolveActivityDistanceMeters(a);
      const t = resolveActivityDurationSecs(a);
      dist += d;
      if (a.sportCategory === 'Running') {
        runDist += d;
        runDur += t;
        if (d > longestRunMeters) longestRunMeters = d;
      } else {
        hasNonRun = true;
      }
      dur += t;
      load += Number(a.trainingLoad || 0);
      elev += Number(a.elevationGainMeters || 0);
      if (a.officialRaceData) offCount += 1;
    }
    const paceDist = runDist > 0 ? runDist : dist;
    const paceDur = runDist > 0 ? runDur : dur;
    const avgPace = paceDist > 0 && paceDur > 0 ? paceDur / (paceDist / 1000) : null;
    const avgPaceLabel = runDist > 0 && hasNonRun ? 'Avg Run Pace' : 'Avg Pace';
    return {
      count: scopedActivities.length,
      dist,
      load: Math.round(load),
      elev: Math.round(elev),
      avgPace,
      avgPaceLabel,
      offCount,
      longestRunMeters,
    };
  }, [scopedActivities]);

  // Scatter dataset (Pace vs Distance, EF vs Time, Load vs HR)
  const scatterData = useMemo(() => {
    const pts = scopedActivities
      .map((act) => {
        const dist = resolveActivityDistanceMeters(act);
        const dur = resolveActivityDurationSecs(act);
        const pace = resolveActivityPaceSecsPerKm(act);
        const ef = Number(act.efficiencyFactor || 0);
        const hr = Number(act.avgHr || 0);
        const load = Number(act.trainingLoad || 0);
        if (scatterMode === 'PACE_DISTANCE' && (dist < 400 || !pace || pace > 1200)) return null;
        if (scatterMode === 'EF_TIME' && (ef <= 0.3 || dur < 600)) return null;
        if (scatterMode === 'LOAD_HR' && (load <= 0 || hr < 80)) return null;
        return {
          act,
          x:
            scatterMode === 'PACE_DISTANCE'
              ? dist / (distanceUnit === 'km' ? 1000 : 1609.344)
              : scatterMode === 'EF_TIME'
                ? dur / 60
                : hr,
          y:
            scatterMode === 'PACE_DISTANCE'
              ? pace!
              : scatterMode === 'EF_TIME'
                ? ef
                : load,
        };
      })
      .filter((p): p is { act: UnifiedActivity; x: number; y: number } => Boolean(p))
      .slice(0, 120);

    if (pts.length === 0) return null;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(0.1, maxX - minX);
    const spanY = Math.max(0.1, maxY - minY);
    const W = 560;
    const H = 200;
    const pL = 46;
    const pR = 16;
    const pT = 14;
    const pB = 26;
    const xOf = (v: number) => pL + ((v - minX) / spanX) * (W - pL - pR);
    const yOf = (v: number) =>
      scatterMode === 'PACE_DISTANCE'
        ? pT + ((v - minY) / spanY) * (H - pT - pB) // faster pace higher
        : H - pB - ((v - minY) / spanY) * (H - pT - pB);
    return { W, H, pL, pR, pT, pB, minX, maxX, minY, maxY, pts, xOf, yOf };
  }, [scopedActivities, scatterMode, distanceUnit]);

  const scopeButtons: Array<{ id: ScopeMode; label: string; testId: string }> = [
    { id: 'WEEK', label: 'Week', testId: 'progress-scope-week' },
    { id: 'MONTH', label: 'Month', testId: 'progress-scope-month' },
    { id: 'YEAR', label: 'Year', testId: 'progress-scope-year' },
    { id: 'ALL', label: 'All Time', testId: 'progress-scope-all' },
  ];

  const handleSelectScope = (next: ScopeMode) => {
    setHorizon(next);
    setWindowDaysOverride(null);
  };

  const selectedScatterAct = selectedDotActivityId
    ? activityById.get(selectedDotActivityId) || null
    : null;
  const hoveredScatterPt =
    hoveredDotIdx !== null && scatterData?.pts[hoveredDotIdx]
      ? scatterData.pts[hoveredDotIdx]
      : null;

  const renderHeaderAndKpis = () => (
    <div
      data-safesport-hide-weight={safeSportHideWeight ? '1' : undefined}
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b-[1.5px] border-[#121413] dark:border-[#F6F3EC]">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="font-sans text-base font-extrabold tracking-[-0.02em] text-[#121413] dark:text-[#F6F3EC]">
            Retrospective Overview
          </h2>
          <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            {kpis.count} session{kpis.count === 1 ? '' : 's'}
            {kpis.offCount > 0 ? ` · ${kpis.offCount} official` : ''}
          </span>
        </div>

        <div
          role="group"
          aria-label="Summary period scope"
          className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B]"
        >
          {scopeButtons.map((btn) => {
            const active = horizon === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                data-testid={btn.testId}
                aria-pressed={active}
                onClick={() => handleSelectScope(btn.id)}
                className={`min-h-[44px] sm:min-h-[28px] px-3 rounded-full text-[11.5px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                    : 'text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hairline KPI Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-4 sm:divide-x divide-[#CFC9BC] dark:divide-[#2C312E] border-b border-[#CFC9BC] dark:border-[#2C312E] pb-3 tabular-nums">
        <div className="pr-3 py-1.5 border-b sm:border-b-0 border-r sm:border-r-0 border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
            Volume
          </div>
          <div className="text-xl sm:text-2xl font-black tracking-tight text-[#121413] dark:text-[#F6F3EC]">
            {formatDistance(kpis.dist, distanceUnit, 1)}
          </div>
          {kpis.longestRunMeters > 0 && (
            <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
              Longest run {formatDistance(kpis.longestRunMeters, distanceUnit, 1)}
            </div>
          )}
        </div>
        <div className="pl-3 sm:px-4 py-1.5 border-b sm:border-b-0 border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
            {kpis.avgPaceLabel}
          </div>
          <div className="text-xl sm:text-2xl font-black tracking-tight text-[#121413] dark:text-[#F6F3EC]">
            {kpis.avgPace ? formatPace(kpis.avgPace, distanceUnit) : '—'}
          </div>
        </div>
        <div className="pr-3 sm:px-4 py-1.5 border-r sm:border-r-0 border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
            Load (TSS)
          </div>
          <div className="text-xl sm:text-2xl font-black tracking-tight text-[#121413] dark:text-[#F6F3EC]">
            {kpis.load.toLocaleString()} TSS
          </div>
        </div>
        <div className="pl-3 sm:pl-4 py-1.5">
          <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
            Consistency
          </div>
          {habitProfile.streaks.activeWeeklyConsistencyStreak > 0 ? (
            <div className="text-xl sm:text-2xl font-black tracking-tight text-[#1E4D36] dark:text-[#D8FF2A]">
              {habitProfile.streaks.activeWeeklyConsistencyStreak} wk streak
            </div>
          ) : (
            <>
              <div className="text-xl sm:text-2xl font-black tracking-tight text-[#121413] dark:text-[#F6F3EC]">
                {kpis.count} session{kpis.count === 1 ? '' : 's'}
              </div>
              <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
                {habitProfile.streaks.longestWeeklyConsistencyStreak > 0
                  ? `Best streak: ${habitProfile.streaks.longestWeeklyConsistencyStreak} wk${habitProfile.streaks.longestWeeklyConsistencyStreak === 1 ? '' : 's'}`
                  : 'Build a fresh rhythm'}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  const renderVolumeChart = () => (
    <div
      data-testid="progress-volume-chart"
      className="pt-2 pb-4 border-b border-[#CFC9BC] dark:border-[#2C312E] space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-extrabold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]" data-testid="progress-volume-headline">
          {trailingSeries.horizonLabel} Volume: {formatDistance(kpis.dist, distanceUnit, 0)} ·{' '}
          {ribbonMode === 'BARS'
            ? `Discrete ${volumeMetric === 'LOAD' ? 'Load (TSS)' : 'Distance'}`
            : `Rolling ${trailingWindowDays}-Day ${volumeMetric === 'LOAD' ? 'Load (TSS)' : 'Distance'}`}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="progress-volume-metric-distance"
            aria-pressed={volumeMetric === 'DISTANCE'}
            onClick={() => setVolumeMetric('DISTANCE')}
            className={`min-h-[44px] sm:min-h-[26px] px-3 rounded-full text-[11px] font-bold border cursor-pointer ${
              volumeMetric === 'DISTANCE'
                ? 'border-[#121413] bg-[#121413] text-[#F6F3EC] dark:border-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93]'
            }`}
          >
            Distance
          </button>
          <button
            type="button"
            data-testid="progress-volume-metric-load"
            aria-pressed={volumeMetric === 'LOAD'}
            onClick={() => setVolumeMetric('LOAD')}
            className={`min-h-[44px] sm:min-h-[26px] px-3 rounded-full text-[11px] font-bold border cursor-pointer ${
              volumeMetric === 'LOAD'
                ? 'border-[#121413] bg-[#121413] text-[#F6F3EC] dark:border-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93]'
            }`}
          >
            Load
          </button>
        </div>
      </div>

      <TrailingMomentumGhostChart
        series={trailingSeries}
        distanceUnit={distanceUnit}
        metric={volumeMetric}
        mode={ribbonMode}
        onToggleMode={setRibbonMode}
        onSelectWindowDays={setWindowDaysOverride}
      />
    </div>
  );

  const renderScatterAndSegments = () => (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-4 border-t border-[#CFC9BC] dark:border-[#2C312E]">
      {/* Effort Distribution Scatter Plot (Universal On-Hover Datum Popover) */}
      <div
        data-testid="progress-scatter-chart"
        className="lg:col-span-7 space-y-2.5 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13.5px] font-extrabold tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
            Session Distribution
          </h3>
          <div className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[10.5px] font-mono">
            {(
              [
                ['PACE_DISTANCE', 'Pace / Dist'],
                ['EF_TIME', 'EF / Time'],
                ['LOAD_HR', 'TSS / HR'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                aria-pressed={scatterMode === id}
                onClick={() => {
                  setScatterMode(id);
                  setHoveredDotIdx(null);
                }}
                className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full cursor-pointer font-semibold ${
                  scatterMode === id
                    ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                    : 'text-[#57544D] dark:text-[#A39E93]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="relative bg-[#F6F3EC] dark:bg-[#171A18] border border-[#CFC9BC] dark:border-[#2C312E] p-2">
          {!scatterData ? (
            <div className="py-10 text-center font-mono text-xs text-[#57544D] dark:text-[#A39E93]">
              No matching sessions in this scope.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${scatterData.W} ${scatterData.H}`}
              className="w-full h-auto"
              onMouseLeave={() => setHoveredDotIdx(null)}
            >
              {[0, 0.5, 1].map((t) => {
                const y = scatterData.pT + t * (scatterData.H - scatterData.pT - scatterData.pB);
                const val =
                  scatterMode === 'PACE_DISTANCE'
                    ? scatterData.minY + t * (scatterData.maxY - scatterData.minY)
                    : scatterData.maxY - t * (scatterData.maxY - scatterData.minY);
                return (
                  <g key={t}>
                    <line
                      x1={scatterData.pL}
                      x2={scatterData.W - scatterData.pR}
                      y1={y}
                      y2={y}
                      stroke="#CFC9BC"
                      strokeDasharray="3 3"
                      className="dark:stroke-[#2C312E]"
                    />
                    <text
                      x={scatterData.pL - 6}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                      className="fill-[#57544D] dark:fill-[#A39E93]"
                    >
                      {scatterMode === 'PACE_DISTANCE'
                        ? formatPace(val, distanceUnit).replace(/\/.+$/, '')
                        : scatterMode === 'EF_TIME'
                          ? val.toFixed(2)
                          : Math.round(val)}
                    </text>
                  </g>
                );
              })}

              {scatterData.pts.map((pt, idx) => {
                const cx = scatterData.xOf(pt.x);
                const cy = scatterData.yOf(pt.y);
                const isSelected = selectedDotActivityId === pt.act.id;
                const isHovered = hoveredDotIdx === idx;
                const isOfficial = Boolean(pt.act.officialRaceData);
                return (
                  <circle
                    key={pt.act.id}
                    data-testid={`progress-scatter-dot-${idx}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${pt.act.name}, ${resolveActivityIsoDate(pt.act)}, ${formatDistance(resolveActivityDistanceMeters(pt.act), distanceUnit, 1)}`}
                    cx={cx}
                    cy={cy}
                    r={isSelected || isHovered ? 6 : isOfficial ? 5 : 3.8}
                    fill={isOfficial ? '#B83A24' : isSelected ? '#1E4D36' : '#57544D'}
                    opacity={isHovered || isSelected ? 1 : 0.78}
                    stroke="#F6F3EC"
                    strokeWidth={isHovered || isSelected ? 1.8 : 0.8}
                    className="cursor-pointer transition-all focus:outline-none"
                    onMouseEnter={() => setHoveredDotIdx(idx)}
                    onFocus={() => setHoveredDotIdx(idx)}
                    onBlur={() => setHoveredDotIdx(null)}
                    onClick={() => setSelectedDotActivityId(pt.act.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDotActivityId(pt.act.id);
                      }
                    }}
                  />
                );
              })}
            </svg>
          )}

          {hoveredScatterPt && (
            <div className="mt-1.5 sm:mt-0 sm:absolute sm:top-2 sm:right-2 bg-[#121413] text-[#F6F3EC] px-2.5 py-1.5 font-mono text-[10.5px] tabular-nums pointer-events-none">
              <div className="font-bold truncate max-w-[220px]">{hoveredScatterPt.act.name}</div>
              <div>
                {resolveActivityIsoDate(hoveredScatterPt.act)} ·{' '}
                {formatDistance(resolveActivityDistanceMeters(hoveredScatterPt.act), distanceUnit, 2)} ·{' '}
                {hoveredScatterPt.act.officialRaceData?.displayFatTime ||
                  formatStopwatch(resolveActivityDurationSecs(hoveredScatterPt.act))}
              </div>
            </div>
          )}
        </div>

        {selectedScatterAct && (
          <div
            data-testid="progress-selected-dot-bar"
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border border-[#121413] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-xs"
          >
            <div className="min-w-0">
              <span className="font-bold truncate">{selectedScatterAct.name}</span>{' '}
              <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                {resolveActivityIsoDate(selectedScatterAct)}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="progress-open-selected-run-btn"
                onClick={() => onSelectActivity?.(selectedScatterAct)}
                className="min-h-[44px] sm:min-h-[28px] px-3.5 rounded-full bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413] font-bold cursor-pointer"
              >
                Open Run
              </button>
              {(onCompareActivities || onSelectActivity) && (
                <button
                  type="button"
                  data-testid="progress-compare-selected-run-btn"
                  onClick={() =>
                    onCompareActivities
                      ? onCompareActivities(selectedScatterAct, '')
                      : onSelectActivity?.(selectedScatterAct)
                  }
                  className="min-h-[44px] sm:min-h-[28px] px-3.5 rounded-full border border-[#121413] dark:border-[#CFC9BC] font-bold cursor-pointer"
                >
                  Compare
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Repeated Segments (Local History) */}
      <div
        data-testid="progress-repeated-segments"
        className="lg:col-span-5 space-y-2 lg:border-l lg:border-[#CFC9BC] dark:lg:border-[#2C312E] lg:pl-5 min-w-0"
      >
        <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-[#CFC9BC] dark:border-[#2C312E]">
          <h3 className="text-[13.5px] font-extrabold tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
            Repeated Segments ({repeatedSegments.length})
          </h3>
          <span className="font-mono text-[10px] text-[#57544D] dark:text-[#A39E93]">
            Local only
          </span>
        </div>
        {repeatedSegments.length === 0 ? (
          <p className="text-xs text-[#57544D] dark:text-[#A39E93] py-2">
            Matched segments populate from synced outdoor GPS routes.
          </p>
        ) : (
          <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E]">
            {repeatedSegments.map((seg) => {
              const isOpen = expandedSegmentId === seg.segmentId;
              return (
                <div key={seg.segmentId} className="py-1.5">
                  <button
                    type="button"
                    onClick={() => setExpandedSegmentId(isOpen ? null : seg.segmentId)}
                    className="w-full min-h-[44px] sm:min-h-[30px] px-2 rounded-full flex items-center justify-between gap-2 text-left text-xs cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                  >
                    <span className="font-bold truncate">{seg.name}</span>
                    <span className="font-mono text-[11px] tabular-nums shrink-0 text-[#57544D] dark:text-[#A39E93]">
                      PR <strong className="text-[#1E4D36] dark:text-[#D8FF2A]">{formatStopwatch(seg.prElapsedTimeSecs)}</strong> · {seg.efforts.length}×
                    </span>
                  </button>
                  {isOpen && (
                    <div className="pt-1.5 flex flex-wrap gap-1 font-mono text-[10.5px] tabular-nums">
                      {seg.efforts.slice(-6).map((eff) => (
                        <button
                          key={eff.effortId}
                          type="button"
                          onClick={() => {
                            const act = activityById.get(eff.activityId);
                            if (act) onSelectActivity?.(act);
                          }}
                          className="min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] cursor-pointer hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]"
                        >
                          {eff.date.slice(5)} · {formatStopwatch(eff.elapsedTimeSecs)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  if (isMobileViewport) {
    const mobileScopeValue = horizon === 'SEASON' && selectedSeason ? `SEASON:${selectedSeason}` : horizon;
    const handleMobileScopeChange = (val: string) => {
      if (val.startsWith('SEASON:')) {
        setSelectedSeason(val.replace('SEASON:', '') as CompetitiveSeasonKey);
        setHorizon('SEASON');
      } else {
        setHorizon(val as RetrospectiveHorizonMode);
      }
      setWindowDaysOverride(null);
    };

    return (
      <section
        data-testid="progress-summary-hub"
        aria-label="Training Progress and Summary Hub"
        className="space-y-2.5 bg-[var(--mr-wb-surface)] px-3 py-2.5 border-y border-[#DDD8CC] dark:border-[#2A2F2D]"
      >
        {/* Minimal 1-Row Mobile Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
          <select
            aria-label="Period scope"
            data-testid="progress-mobile-scope-select"
            value={mobileScopeValue}
            onChange={(e) => handleMobileScopeChange(e.target.value)}
            className="min-h-[36px] px-3 rounded-full bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413] text-xs font-bold cursor-pointer shrink-0"
          >
            <option value="WEEK">Week</option>
            <option value="MONTH">Month</option>
            <option value="YEAR">{selectedYear}</option>
            <option value="ALL">All Time</option>
            <option value="SEASON:FALL_XC">Fall XC</option>
            <option value="SEASON:WINTER_INDOOR">Winter</option>
            <option value="SEASON:SPRING_TRACK">Spring</option>
            <option value="SEASON:SUMMER_BASE">Summer</option>
          </select>

          <select
            aria-label="Sport filter"
            data-testid="progress-mobile-sport-select"
            value={selectedSport}
            onChange={(e) => setSelectedSport(e.target.value as SportCategory | 'ALL')}
            className="min-h-[36px] px-3 rounded-full bg-[#B83A24] text-white text-xs font-bold cursor-pointer shrink-0"
          >
            <option value="ALL">All Sports</option>
            <option value="Running">Run</option>
            <option value="Cycling">Bike</option>
            <option value="Swimming">Swim</option>
          </select>

          <button
            type="button"
            data-testid="progress-mobile-filters-btn"
            onClick={() => setIsMobileFiltersOpen(true)}
            className="ml-auto min-h-[36px] px-3 rounded-full bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Year / Mo ▾
          </button>
        </div>

        {/* Ultra-Compact 4-Column Horizontal KPI Strip */}
        <div className="grid grid-cols-4 divide-x divide-[#E6E1D6] dark:divide-[#2A2F2D] border-y border-[#E6E1D6] dark:border-[#2A2F2D] py-1.5 tabular-nums">
          <div className="pr-1.5 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[#57544D] dark:text-[#A39E93]">Vol</div>
            <div className="text-[14px] font-black leading-tight text-[#121413] dark:text-[#F6F3EC] truncate">
              {formatDistance(kpis.dist, distanceUnit, 0)}
            </div>
          </div>
          <div className="px-1.5 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[#57544D] dark:text-[#A39E93]">Pace</div>
            <div className="text-[14px] font-black leading-tight text-[#121413] dark:text-[#F6F3EC] truncate">
              {kpis.avgPace ? formatPace(kpis.avgPace, distanceUnit).replace(`/${distanceUnit}`, '') : '—'}
            </div>
          </div>
          <div className="px-1.5 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[#57544D] dark:text-[#A39E93]">Load</div>
            <div className="text-[14px] font-black leading-tight text-[#121413] dark:text-[#F6F3EC] truncate">
              {kpis.load}
            </div>
          </div>
          <div className="pl-1.5 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[#57544D] dark:text-[#A39E93]">Runs</div>
            <div className="text-[14px] font-black leading-tight text-[#1E4D36] dark:text-[#D8FF2A] truncate">
              {habitProfile.streaks.activeWeeklyConsistencyStreak > 0
                ? `${habitProfile.streaks.activeWeeklyConsistencyStreak}w strk`
                : `${kpis.count}`}
            </div>
          </div>
        </div>

        {/* Chart Immediately Front-and-Center Above the Fold */}
        {renderVolumeChart()}

        {prRows.length > 0 && (
          <div className="pt-1 border-b border-[#CFC9BC] dark:border-[#2C312E] pb-3">
            <CareerPrDepthMatrix
              rows={prRows.slice(0, 5)}
              distanceUnit={distanceUnit}
              onSelectActivityId={(id) => {
                const found = activityById.get(id);
                if (found) onSelectActivity?.(found);
              }}
              onInspectNinetyDayPeak={onInspectNinetyDayPeak}
            />
          </div>
        )}

        <button
          type="button"
          data-testid="progress-mobile-lab-trigger"
          onClick={() => setIsMobileLabSheetOpen(true)}
          className="w-full min-h-[44px] px-4 rounded-full border border-[#121413] dark:border-[#CFC9BC] flex items-center justify-between text-xs font-bold cursor-pointer"
        >
          <span>See full mosaic, habits &amp; segments</span>
          <ChevronRight className="w-4 h-4" />
        </button>

        <MobileBottomSheet
          isOpen={isMobileFiltersOpen}
          onClose={() => setIsMobileFiltersOpen(false)}
          testId="progress-mobile-filters-sheet"
          title="Filter Period & Sport"
          subtitle={trailingSeries.horizonLabel}
        >
          <div className="p-3">
            <RetrospectiveTimeSpine
              horizon={horizon}
              onSelectHorizon={(h) => {
                setHorizon(h);
                setWindowDaysOverride(null);
              }}
              selectedYear={selectedYear}
              onSelectYear={setSelectedYear}
              selectedSeason={selectedSeason}
              onSelectSeason={setSelectedSeason}
              availableYears={availableYears}
              selectedSport={selectedSport}
              onSelectSport={setSelectedSport}
              selectedMonthIdx={selectedMonthIdx}
              onSelectMonthIdx={setSelectedMonthIdx}
            />
          </div>
        </MobileBottomSheet>

        <MobileBottomSheet
          isOpen={isMobileLabSheetOpen}
          onClose={() => setIsMobileLabSheetOpen(false)}
          testId="progress-mobile-lab-sheet"
          title="Retrospective Lab"
          subtitle={`${kpis.count} sessions · ${formatDistance(kpis.dist, distanceUnit, 0)}`}
        >
          <div className="space-y-5 p-3">
            <CareerWeeklyMosaic
              rows={mosaicRows}
              activitiesById={activityById}
              distanceUnit={distanceUnit}
              onSelectActivity={onSelectActivity}
              onCompareActivities={onCompareActivities}
              onInspectNinetyDayPeak={
                onInspectNinetyDayPeak ? (act) => onInspectNinetyDayPeak(act.id) : undefined
              }
            />
            <HabitAutobiographyStrip
              profile={habitProfile}
              echoes={echoes}
              distanceUnit={distanceUnit}
              schoolMode={schoolMode}
              onOpenEchoActivity={(id) => {
                const found = activityById.get(id);
                if (found) onSelectActivity?.(found);
              }}
            />
            <CareerPrDepthMatrix
              rows={prRows}
              distanceUnit={distanceUnit}
              onSelectActivityId={(id) => {
                const found = activityById.get(id);
                if (found) onSelectActivity?.(found);
              }}
              onInspectNinetyDayPeak={onInspectNinetyDayPeak}
            />
            {renderScatterAndSegments()}
          </div>
        </MobileBottomSheet>
      </section>
    );
  }

  return (
    <section
      data-testid="progress-summary-hub"
      aria-label="Training Progress and Summary Hub"
      className="space-y-5 bg-[var(--mr-wb-surface)] p-4 sm:p-6 rounded-none sm:rounded-2xl border-y sm:border border-[#DDD8CC] dark:border-[#2A2F2D] sm:shadow-[0_1px_2px_rgba(18,20,19,0.04),0_12px_28px_-18px_rgba(18,20,19,0.14)]"
    >
      {renderHeaderAndKpis()}

      <RetrospectiveTimeSpine
        horizon={horizon}
        onSelectHorizon={(h) => {
          setHorizon(h);
          setWindowDaysOverride(null);
        }}
        selectedYear={selectedYear}
        onSelectYear={setSelectedYear}
        selectedSeason={selectedSeason}
        onSelectSeason={setSelectedSeason}
        availableYears={availableYears}
        selectedSport={selectedSport}
        onSelectSport={setSelectedSport}
        selectedMonthIdx={selectedMonthIdx}
        onSelectMonthIdx={setSelectedMonthIdx}
      />

      {renderVolumeChart()}

      <div className="space-y-2">
        <CareerWeeklyMosaic
          rows={mosaicRows}
          activitiesById={activityById}
          distanceUnit={distanceUnit}
          onSelectActivity={onSelectActivity}
          onCompareActivities={onCompareActivities}
          onInspectNinetyDayPeak={
            onInspectNinetyDayPeak ? (act) => onInspectNinetyDayPeak(act.id) : undefined
          }
        />
        {allMosaicRows.length > 6 && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="mosaic-toggle-all-years"
              onClick={() => setShowAllMosaicYears((v) => !v)}
              className="min-h-[44px] sm:min-h-[26px] px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer"
            >
              {showAllMosaicYears
                ? 'Compact (6 yrs)'
                : `Show all ${Math.min(14, allMosaicRows.length)} yrs`}
            </button>
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-[#CFC9BC] dark:border-[#2C312E]">
        <HabitAutobiographyStrip
          profile={habitProfile}
          echoes={echoes}
          distanceUnit={distanceUnit}
          schoolMode={schoolMode}
          onOpenEchoActivity={(id) => {
            const found = activityById.get(id);
            if (found) onSelectActivity?.(found);
          }}
        />
      </div>

      <div className="pt-4 border-t border-[#CFC9BC] dark:border-[#2C312E]">
        <CareerPrDepthMatrix
          rows={prRows}
          distanceUnit={distanceUnit}
          onSelectActivityId={(id) => {
            const found = activityById.get(id);
            if (found) onSelectActivity?.(found);
          }}
          onInspectNinetyDayPeak={onInspectNinetyDayPeak}
        />
      </div>

      {renderScatterAndSegments()}
    </section>
  );
};
