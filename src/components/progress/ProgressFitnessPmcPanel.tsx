import React, { Suspense, useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  SlidersHorizontal,
} from '../icons/PhosphorIcons';
import type {
  AthleteProfile,
  DistanceUnit,
  PlannedWorkoutEvent,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../types';
import { getIntervalsFormZone } from '../FourteenDayReadinessLedger';
import { ChartInfoTooltip } from '../ChartInfoTooltip';
import { MobileBottomSheet } from '../MobileBottomSheet';
import { FitnessSnapshotMetricCards } from '../fitness/FitnessSnapshotMetricCards';
import {
  buildDayLoadSegments,
  classifyActivityGarminLoad,
  classifyGarminLoadType,
  type PMCDayPoint,
} from '../../physiology/garminLoadFocus';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { isHandTimedRaceData } from '../../utils/raceTimingBadge';
import { WorkspaceErrorBoundary } from '../WorkspaceErrorBoundary';
import { getLocalDateIso } from '../../physiology/trainingProductivityEngine';
import {
  BANISTER_ATL_DECAY,
  BANISTER_CTL_DECAY,
  shiftIsoDate,
} from '../../physiology/stravaLoadCalibration';

const UPlotPMCDashboard = lazyWithRetry(
  () => import('../charts/UPlotPMCDashboard').then((m) => ({ default: m.UPlotPMCDashboard })),
  { chunkKey: 'UPlotPMCDashboard', restoreTab: 'trends' }
);

type DateRangePreset = '7D' | '1M' | '42D' | '3M' | '6M' | '1Y' | '2Y' | 'ALL' | 'CUSTOM';
type MilestoneCategory = 'EFTP_BREAKTHROUGH' | 'RACE_OR_DISTANCE_PR' | 'POWER_OR_BENCHMARK_PR';

interface PmcMilestone {
  category: MilestoneCategory;
  shortLabel: string;
  detailLabel: string;
  colorHex: string;
  activity?: UnifiedActivity;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatIntervalsRangeLabel(startStr: string, endStr: string): string {
  const fmt = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    if (!y || !m || !d) return s;
    return `${String(d).padStart(2, '0')} ${SHORT_MONTHS[m - 1]} ${y}`;
  };
  return `${fmt(startStr)} – ${fmt(endStr)}`;
}

export interface ProgressFitnessPmcPanelProps {
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents?: PlannedWorkoutEvent[];
  activities: UnifiedActivity[];
  athleteProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onOpenCoachWithPrompt: (prompt: string) => void;
}

export const ProgressFitnessPmcPanel: React.FC<ProgressFitnessPmcPanelProps> = ({
  wellnessDays,
  plannedEvents = [],
  activities,
  athleteProfile,
  distanceUnit,
  onSelectActivity,
  onOpenCoachWithPrompt,
}) => {
  const formId = useId();
  const todayIso = useMemo(() => getLocalDateIso(), []);
  const [rangePreset, setRangePreset] = useState<DateRangePreset>('42D');
  const [customStart, setCustomStart] = useState<string>(() => shiftIsoDate(getLocalDateIso(), -365));
  const [customEnd, setCustomEnd] = useState<string>(() => getLocalDateIso());
  const [isDatePickerOpen, setIsDatePickerOpen] = useState<boolean>(false);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState<boolean>(false);
  const [forwardDays, setForwardDays] = useState<0 | 14 | 28 | 42>(0);
  const [simulatedDailyTss, setSimulatedDailyTss] = useState<number>(65);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [isLedgerOpen, setIsLedgerOpen] = useState<boolean>(false);
  const [isMobileOptionsOpen, setIsMobileOptionsOpen] = useState<boolean>(false);
  const [isCompactMobile, setIsCompactMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setIsCompactMobile(window.innerWidth < 640);
      setIsMobileViewport(window.innerWidth < 768);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const hasCyclingPowerData = useMemo(
    () =>
      athleteProfile.primarySport === 'Cycling' ||
      activities.some((a) => a.sportCategory === 'Cycling' && (a.normalizedPower || a.avgPower || 0) > 0),
    [athleteProfile.primarySport, activities]
  );

  const latestDay = wellnessDays[wellnessDays.length - 1] || {
    date: todayIso,
    ctl: 0,
    atl: 0,
    tsb: 0,
    loadRatio: 0,
    rampRate: 0,
    hrvRMSSD: 0,
    hrvBaseline7d: 0,
    hrvNormalBandLow: 0,
    hrvNormalBandHigh: 0,
    hrvStatus: 'Balanced' as const,
    restingHR: 0,
    sleepSecs: 0,
    sleepScore: 0,
    sleepQuality: 0,
    sleepDebt7dSecs: 0,
    weightKg: athleteProfile?.weightKg || 70,
    vo2MaxCycling: athleteProfile?.vo2MaxCycling || 0,
    vo2MaxRunning: athleteProfile?.vo2MaxRunning || 0,
    rideEftp: athleteProfile?.eFtp || 0,
    rideWPrime: athleteProfile?.wPrime || 0,
    ridePMax: athleteProfile?.pMax || 0,
    runEftp: athleteProfile?.runEFtp || 0,
    garminTrainingStatus: activities.length > 0 ? ('Productive' as const) : undefined,
    readinessStatus: 'Optimal' as const,
    dailyLoad: 0,
  };

  const latestWithSleep = useMemo(() => {
    for (let i = wellnessDays.length - 1; i >= 0; i--) {
      if (wellnessDays[i].sleepSecs > 0 || wellnessDays[i].sleepScore > 0) return wellnessDays[i];
    }
    return latestDay;
  }, [wellnessDays, latestDay]);

  const latestWithHrv = useMemo(() => {
    for (let i = wellnessDays.length - 1; i >= 0; i--) {
      if (wellnessDays[i].hrvRMSSD > 0) return wellnessDays[i];
    }
    return latestDay;
  }, [wellnessDays, latestDay]);

  const activitiesByDate = useMemo(() => {
    const map = new Map<string, UnifiedActivity[]>();
    for (const act of activities) {
      const d = (act.startDateLocal || '').slice(0, 10);
      if (!d) continue;
      const existing = map.get(d);
      if (existing) existing.push(act);
      else map.set(d, [act]);
    }
    return map;
  }, [activities]);

  const chartSeries = useMemo(() => {
    let filtered = wellnessDays;
    if (rangePreset === '7D') filtered = wellnessDays.slice(-7);
    else if (rangePreset === '1M') filtered = wellnessDays.slice(-30);
    else if (rangePreset === '42D') filtered = wellnessDays.slice(-42);
    else if (rangePreset === '3M') filtered = wellnessDays.slice(-90);
    else if (rangePreset === '6M') filtered = wellnessDays.slice(-180);
    else if (rangePreset === '1Y') filtered = wellnessDays.slice(-365);
    else if (rangePreset === '2Y') filtered = wellnessDays.slice(-730);
    else if (rangePreset === 'CUSTOM') {
      filtered = wellnessDays.filter((w) => w.date >= customStart && w.date <= customEnd);
    }

    const base: (UnifiedWellnessDay & { isProjected?: boolean })[] =
      filtered.length > 0 ? [...filtered] : [latestDay];

    if (forwardDays > 0 && base.length > 0) {
      const last = base[base.length - 1];
      let curCtl = last.ctl;
      let curAtl = last.atl;
      const startDate = new Date(last.date);
      const plannedByDate = new Map<string, number>();
      for (const ev of plannedEvents) {
        const d = ev.date.slice(0, 10);
        plannedByDate.set(d, (plannedByDate.get(d) || 0) + (ev.plannedLoad || 0));
      }

      for (let d = 1; d <= forwardDays; d++) {
        const nextDate = new Date(startDate);
        nextDate.setUTCDate(nextDate.getUTCDate() + d);
        const dateStr = nextDate.toISOString().slice(0, 10);
        const dayLoad = plannedByDate.has(dateStr) ? plannedByDate.get(dateStr)! : simulatedDailyTss;
        curCtl = curCtl * BANISTER_CTL_DECAY + dayLoad * (1 - BANISTER_CTL_DECAY);
        curAtl = curAtl * BANISTER_ATL_DECAY + dayLoad * (1 - BANISTER_ATL_DECAY);
        base.push({
          ...last,
          date: dateStr,
          ctl: Number(curCtl.toFixed(1)),
          atl: Number(curAtl.toFixed(1)),
          tsb: Number((curCtl - curAtl).toFixed(1)),
          dailyLoad: dayLoad,
          isProjected: true,
        });
      }
    }
    return base;
  }, [
    wellnessDays,
    rangePreset,
    customStart,
    customEnd,
    forwardDays,
    simulatedDailyTss,
    plannedEvents,
    latestDay,
  ]);

  const enrichedSeries = useMemo(() => {
    let bestRunPaceInWindow = Infinity;
    let maxRideNpInWindow = 0;
    for (const day of chartSeries) {
      const acts = activitiesByDate.get(day.date) || [];
      for (const a of acts) {
        if (
          a.sportCategory === 'Running' &&
          a.distanceMeters >= 1500 &&
          a.avgPaceSecsPerKm &&
          a.avgPaceSecsPerKm > 140 &&
          a.avgPaceSecsPerKm < bestRunPaceInWindow
        ) {
          bestRunPaceInWindow = a.avgPaceSecsPerKm;
        }
        const np = a.normalizedPower || a.avgPower || 0;
        if (a.sportCategory === 'Cycling' && np > maxRideNpInWindow) {
          maxRideNpInWindow = np;
        }
      }
    }

    return chartSeries.map((day, idx) => {
      const dayActs = activitiesByDate.get(day.date) || [];
      let maxHr = 0;
      for (const a of dayActs) {
        if ((a.maxHr || 0) > maxHr) maxHr = a.maxHr || 0;
        else if ((a.avgHr || 0) > maxHr) maxHr = Math.round((a.avgHr || 0) * 1.12);
      }

      const milestones: PmcMilestone[] = [];
      if (!day.isProjected && idx > 0) {
        const prevDay = chartSeries[idx - 1];
        const prevRideEftp = prevDay?.rideEftp || 0;
        const currRideEftp = day.rideEftp || 0;
        if (hasCyclingPowerData && prevRideEftp > 0 && currRideEftp - prevRideEftp >= 2) {
          const delta = Math.round(currRideEftp - prevRideEftp);
          milestones.push({
            category: 'EFTP_BREAKTHROUGH',
            shortLabel: `eFTP ${currRideEftp}W (+${delta}W)`,
            detailLabel: `Cycling eFTP Breakthrough: ${currRideEftp}W (+${delta}W)`,
            colorHex: '#F97316',
            activity: dayActs.find((a) => a.sportCategory === 'Cycling') || dayActs[0],
          });
        }

        for (const a of dayActs) {
          const isOfficialRace = Boolean(a.officialRaceData);
          const isWindowFastestRun =
            a.sportCategory === 'Running' &&
            a.distanceMeters >= 1500 &&
            a.avgPaceSecsPerKm !== undefined &&
            Math.abs(a.avgPaceSecsPerKm - bestRunPaceInWindow) <= 0.5;

          if (isOfficialRace || isWindowFastestRun) {
            const raceLabel = a.officialRaceData
              ? `${isHandTimedRaceData(a.officialRaceData, a) ? 'Hand-Timed Race' : 'Official Race'} (${a.officialRaceData.eventLabel}: ${a.officialRaceData.displayFatTime})`
              : `Fastest Run in Window: ${a.name}`;
            milestones.push({
              category: 'RACE_OR_DISTANCE_PR',
              shortLabel: a.officialRaceData ? `${a.officialRaceData.eventLabel} Race` : 'Run PR',
              detailLabel: raceLabel,
              colorHex: '#F59E0B',
              activity: a,
            });
            break;
          }
        }
      }

      const prev7 = idx >= 7 ? chartSeries[idx - 7] : chartSeries[0];
      const computedRamp =
        typeof day.rampRate === 'number' && day.rampRate !== 0
          ? Number(day.rampRate.toFixed(1))
          : Number((day.ctl - (prev7?.ctl ?? day.ctl)).toFixed(1));
      const classifyOpts = {
        ftp: day.rideEftp || athleteProfile?.ftp || 300,
        lthr: athleteProfile?.lthr || 168,
        maxHr: athleteProfile?.maxHr || 190,
        thresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm || 245,
      };
      const activitySegments = buildDayLoadSegments(dayActs, day.dailyLoad || 0, day.date, classifyOpts);
      const garminFocus = classifyGarminLoadType(dayActs, day.dailyLoad || 0, maxHr, classifyOpts);

      return {
        ...day,
        rampRate: computedRamp,
        garminFocus,
        activitySegments,
        dayActivities: dayActs,
        maxHr,
        milestones,
      };
    });
  }, [chartSeries, activitiesByDate, athleteProfile, hasCyclingPowerData]);

  const echartsTimeline: PMCDayPoint[] = useMemo(() => {
    return enrichedSeries.map((d) => ({
      date: d.date,
      ctl: d.ctl,
      atl: d.atl,
      tsb: d.tsb,
      tss: d.dailyLoad || 0,
      eftp: d.rideEftp || d.runEftp || athleteProfile?.ftp || 310,
      rampRate: d.rampRate || 0,
      activities: d.dayActivities.map((a) => ({
        ...a,
        type: a.sportCategory,
        start_date: a.startDateLocal,
        distance: a.distanceMeters,
        moving_time: a.movingTimeSecs,
        tss: a.trainingLoad,
      })),
      wellness: d,
    }));
  }, [enrichedSeries, athleteProfile?.ftp]);

  const handlePmcSelectDate = useCallback(
    (dateStr: string) => {
      const foundIdx = enrichedSeries.findIndex((d) => d.date === dateStr);
      if (foundIdx >= 0) setHoverIdx(foundIdx);
    },
    [enrichedSeries]
  );

  const handlePmcSelectDateRange = useCallback((startStr: string, endStr: string) => {
    setCustomStart(startStr);
    setCustomEnd(endStr);
    setRangePreset('CUSTOM');
  }, []);

  const activeIdx =
    hoverIdx !== null && enrichedSeries[hoverIdx] ? hoverIdx : enrichedSeries.length - 1;
  const activePoint = enrichedSeries[activeIdx] || enrichedSeries[0];
  const startDateStr = enrichedSeries[0]?.date || customStart;
  const endDateStr = enrichedSeries[enrichedSeries.length - 1]?.date || customEnd;

  const aerobicDurabilityStats = useMemo(() => {
    const d28Cutoff = shiftIsoDate(todayIso, -28);
    const d90Cutoff = shiftIsoDate(todayIso, -90);
    const validEfActs = activities.filter(
      (a) => a.efficiencyFactor && a.efficiencyFactor > 0.7 && a.efficiencyFactor < 3.2
    );
    const ef28List = validEfActs
      .filter((a) => a.startDateLocal.slice(0, 10) >= d28Cutoff)
      .map((a) => a.efficiencyFactor);
    const ef90List = validEfActs
      .filter((a) => a.startDateLocal.slice(0, 10) >= d90Cutoff)
      .map((a) => a.efficiencyFactor);
    const avgEf28 =
      ef28List.length > 0
        ? Number((ef28List.reduce((s, v) => s + v, 0) / ef28List.length).toFixed(2))
        : 0;
    const avgEf90 =
      ef90List.length > 0
        ? Number((ef90List.reduce((s, v) => s + v, 0) / ef90List.length).toFixed(2))
        : avgEf28;
    const efPctDelta =
      avgEf28 > 0 && avgEf90 > 0
        ? Number((((avgEf28 - avgEf90) / Math.max(0.1, avgEf90)) * 100).toFixed(1))
        : 0;
    const enduranceActs = activities
      .filter(
        (a) =>
          a.movingTimeSecs >= 2700 &&
          typeof a.aerobicDecouplingPct === 'number' &&
          a.aerobicDecouplingPct >= -5 &&
          a.aerobicDecouplingPct <= 20
      )
      .slice(0, 24);
    const sampleCount = Math.max(enduranceActs.length, ef28List.length);
    if (sampleCount === 0) {
      return {
        avgEf28: 0,
        avgEf90: 0,
        efPctDelta: 0,
        avgDecoupling: 0,
        durabilityState: 'optimal' as const,
        durabilityLabel: 'Awaiting Endurance Sync',
        sampleCount: 0,
      };
    }
    const avgDecoupling =
      enduranceActs.length > 0
        ? Number(
            (
              enduranceActs.reduce((s, a) => s + a.aerobicDecouplingPct, 0) / enduranceActs.length
            ).toFixed(1)
          )
        : 0;
    const durabilityState: 'optimal' | 'caution' | 'warning' =
      enduranceActs.length === 0 || avgDecoupling <= 3.5
        ? 'optimal'
        : avgDecoupling <= 5.0
          ? 'caution'
          : 'warning';
    const durabilityLabel =
      enduranceActs.length === 0
        ? 'EF Calibrated · Awaiting ≥45m Drift Sample'
        : avgDecoupling <= 3.5
          ? 'High Aerobic Durability (<3.5%)'
          : avgDecoupling <= 5.0
            ? 'Moderate Drift (3.5–5.0%)'
            : 'Elevated Cardiac Drift (>5.0%)';
    return {
      avgEf28,
      avgEf90,
      efPctDelta,
      avgDecoupling,
      durabilityState,
      durabilityLabel,
      sampleCount,
    };
  }, [activities, todayIso]);

  const statusBadgeColor = (status?: string) => {
    switch (status) {
      case 'Peaking':
        return 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300';
      case 'Productive':
        return 'ap-status-prime';
      case 'Maintaining':
        return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
      case 'Recovery':
        return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
      case 'Strained':
      case 'Overreaching':
        return 'ap-status-strained';
      default:
        return 'ap-status-caution';
    }
  };

  return (
    <div className="space-y-4">
      <section id="fitness-sec-pmc" className="mr-open-surface mr-mobile-flat-card px-2.5 py-3.5 sm:px-3.5 sm:py-4 lg:p-5 space-y-3">
        {/* Clean Open-Canvas Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
              Fitness, Fatigue &amp; Freshness
            </h2>
            {!isMobileViewport && (
              <ChartInfoTooltip
                title="Performance Management Chart (PMC) — CTL, ATL & TSB Form"
                subtitle="Banister Impulse-Response & 5-Zone Form Model"
                whatItMeasures="Models Chronic Training Load (CTL, 42-day exponential fitness average), Acute Training Load (ATL, 7-day fatigue average), and Training Stress Balance (TSB = CTL − ATL, net freshness/form) alongside daily Garmin Load Focus TSS bars."
                benchmarks="Optimal Productive Training: TSB between -10 and -30. Race-Ready Freshness: TSB between +5 and +20. High Overreaching Risk: TSB below -30 or weekly CTL ramp > 7/wk."
                liveStatus={{
                  label: `CTL ${latestDay.ctl.toFixed(0)} · ATL ${latestDay.atl.toFixed(0)} · Form ${
                    latestDay.tsb > 0 ? `+${latestDay.tsb.toFixed(0)}` : latestDay.tsb.toFixed(0)
                  } (${getIntervalsFormZone(latestDay.tsb).label})`,
                  state:
                    latestDay.tsb < -30
                      ? 'warning'
                      : latestDay.tsb <= -10 || (latestDay.tsb >= 5 && latestDay.tsb <= 20)
                        ? 'optimal'
                        : 'neutral',
                  interpretation: `Form is in the ${getIntervalsFormZone(latestDay.tsb).label} zone.`,
                }}
                coachingAction="Keep Fatigue (ATL) modestly above Fitness (CTL) during build blocks, then shed ATL 10–14 days before peak races so Form rises into the Fresh zone (+5 to +20)."
              />
            )}
            <span className="text-xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
              {formatIntervalsRangeLabel(startDateStr, endDateStr)}
            </span>
            {rangePreset === 'CUSTOM' && (
              <button
                type="button"
                onClick={() => setRangePreset('1Y')}
                className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px] !px-2.5 text-xs"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Zoom</span>
              </button>
            )}
          </div>

          {isMobileViewport ? (
            <div className="w-full flex items-center gap-2">
              <div className="mr-segmented-control !grid grid-cols-5 flex-1 min-w-0" role="group" aria-label="PMC date range">
                {(
                  [
                    { id: '7D', label: '7d' },
                    { id: '42D', label: '42d' },
                    { id: '3M', label: '90d' },
                    { id: '1Y', label: '1y' },
                    { id: 'ALL', label: 'All' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={rangePreset === p.id}
                    onClick={() => {
                      setRangePreset(p.id);
                      setIsDatePickerOpen(false);
                    }}
                    className="mr-segmented-btn whitespace-nowrap !px-2"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                data-testid="pmc-mobile-options-trigger"
                aria-label="Custom date range and projection options"
                onClick={() => setIsMobileOptionsOpen(true)}
                className="ap-btn-secondary !min-h-[44px] !min-w-[44px] !p-0 shrink-0"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="mr-pill-group">
                {(
                  [
                    { id: '7D', label: '7d' },
                    { id: '42D', label: '42d' },
                    { id: '3M', label: '90d' },
                    { id: '1Y', label: '1y' },
                    { id: 'ALL', label: 'All' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={rangePreset === p.id}
                    onClick={() => {
                      setRangePreset(p.id);
                      setIsDatePickerOpen(false);
                    }}
                    className="mr-pill-btn !min-h-[44px] !min-w-[44px] shrink-0 sm:!min-h-[30px] sm:!min-w-0"
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={rangePreset === 'CUSTOM' || isDatePickerOpen}
                  onClick={() => setIsDatePickerOpen((prev) => !prev)}
                  className="mr-pill-btn min-h-[44px] sm:min-h-[30px]"
                >
                  Custom…
                </button>
              </div>

              <div className="relative flex items-center gap-1.5">
                <select
                  value={forwardDays}
                  aria-label="Project future CTL, ATL and Form"
                  onChange={(e) => {
                    const nextDays = Number(e.target.value) as 0 | 14 | 28 | 42;
                    setForwardDays(nextDays);
                    if (nextDays === 0) setIsCustomizeOpen(false);
                  }}
                  className="min-h-[44px] sm:min-h-[32px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1 text-xs font-medium text-ap-ink dark:text-ap-chalk cursor-pointer"
                >
                  <option value={0}>Projection: Off</option>
                  <option value={14}>+14d Projection</option>
                  <option value={28}>+28d Projection</option>
                  <option value={42}>+42d Projection</option>
                </select>

                {forwardDays > 0 && (
                  <button
                    type="button"
                    data-testid="pmc-customize-chart-btn"
                    onClick={() => setIsCustomizeOpen((prev) => !prev)}
                    className="ap-btn-secondary !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1 text-xs"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{simulatedDailyTss} TSS/d</span>
                  </button>
                )}

                {isCustomizeOpen && forwardDays > 0 && (
                  <div className="absolute right-0 top-10 z-30 w-64 rounded-2xl mr-open-surface border border-[var(--mr-wb-hairline)] p-4 space-y-3 text-xs shadow-xl">
                    <div className="flex justify-between font-medium">
                      <label htmlFor={`${formId}-sim-daily-tss`}>Simulated daily load</label>
                      <span className="font-bold tabular-nums">{simulatedDailyTss} TSS</span>
                    </div>
                    <input
                      id={`${formId}-sim-daily-tss`}
                      type="range"
                      min={0}
                      max={150}
                      step={5}
                      value={simulatedDailyTss}
                      onChange={(e) => setSimulatedDailyTss(Number(e.target.value))}
                      className="w-full accent-[#1E4D36] dark:accent-[#D8FF2A]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomizeOpen(false);
                        onOpenCoachWithPrompt(
                          `My current Fitness (CTL) is ${latestDay.ctl}, Fatigue (ATL) is ${latestDay.atl}, and Form (TSB) is ${latestDay.tsb} (${getIntervalsFormZone(latestDay.tsb).label}). Analyze my fitness/fatigue trend and recommend adjustments for the coming week.`
                        );
                      }}
                      className="w-full ap-btn-primary text-xs font-semibold py-2 cursor-pointer"
                    >
                      Ask AI Coach About My PMC
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {!isMobileViewport && isDatePickerOpen && (
          <div className="rounded-xl bg-[var(--mr-wb-inset)] p-3 flex flex-wrap items-end gap-3 text-xs">
            <div>
              <label htmlFor={`${formId}-pmc-start`} className="block text-ap-muted dark:text-ap-muted-dark mb-1">
                Start Date
              </label>
              <input
                id={`${formId}-pmc-start`}
                type="date"
                value={customStart}
                onChange={(e) => {
                  setCustomStart(e.target.value);
                  setRangePreset('CUSTOM');
                }}
                className="min-h-[44px] sm:min-h-[34px] rounded-[10px] bg-[var(--mr-wb-surface)] border border-[var(--mr-wb-hairline-strong)] px-2.5 py-1 text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor={`${formId}-pmc-end`} className="block text-ap-muted dark:text-ap-muted-dark mb-1">
                End Date
              </label>
              <input
                id={`${formId}-pmc-end`}
                type="date"
                value={customEnd}
                onChange={(e) => {
                  setCustomEnd(e.target.value);
                  setRangePreset('CUSTOM');
                }}
                className="min-h-[44px] sm:min-h-[34px] rounded-[10px] bg-[var(--mr-wb-surface)] border border-[var(--mr-wb-hairline-strong)] px-2.5 py-1 text-xs tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={() => setIsDatePickerOpen(false)}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        )}

        {/* Active Day Scrub Strip */}
        <div
          className={
            isMobileViewport
              ? 'py-2 border-y border-[var(--mr-wb-hairline)] flex flex-wrap items-center gap-2 text-xs tabular-nums'
              : 'px-3 py-2 rounded-xl bg-[var(--mr-wb-inset)] flex flex-wrap items-center gap-2 text-xs tabular-nums'
          }
        >
          <span className="font-semibold text-ap-ink dark:text-ap-chalk">{activePoint.date}</span>
          {activePoint.dayActivities.length > 0 ? (
            activePoint.dayActivities.slice(0, isMobileViewport ? 2 : 4).map((act) => {
              const segMatch = activePoint.activitySegments?.find((s) => s.activityId === act.id);
              const actFocus =
                segMatch?.focus ||
                classifyActivityGarminLoad(act, {
                  ftp: activePoint.rideEftp || athleteProfile?.ftp || 300,
                  lthr: athleteProfile?.lthr || 168,
                  maxHr: athleteProfile?.maxHr || 190,
                  thresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm || 245,
                });
              const actLoad = segMatch ? segMatch.load : Math.round(act.trainingLoad || 0);
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => onSelectActivity?.(act)}
                  className="ap-btn-secondary !min-h-[44px] sm:!min-h-[28px] !px-2.5 !py-1 !bg-[var(--mr-wb-surface)] text-xs font-medium cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: actFocus.solidColor }} />
                  <span className="truncate max-w-[140px] sm:max-w-[180px]">{act.name}</span>
                  <span className="text-ap-muted dark:text-ap-muted-dark">
                    {isMobileViewport ? `${actLoad} effort` : `${actLoad} TSS · ${actFocus.shortLabel}`}
                  </span>
                </button>
              );
            })
          ) : (
            <span className="text-ap-muted dark:text-ap-muted-dark">
              {isMobileViewport ? (
                <>
                  Rest / Recovery Day · Fitness {activePoint.ctl.toFixed(1)} · Fatigue {activePoint.atl.toFixed(1)} · Freshness{' '}
                  {activePoint.tsb > 0 ? `+${activePoint.tsb.toFixed(1)}` : activePoint.tsb.toFixed(1)}
                </>
              ) : (
                <>
                  Rest / Recovery Day · CTL {activePoint.ctl.toFixed(1)} · ATL {activePoint.atl.toFixed(1)} · Form{' '}
                  {activePoint.tsb > 0 ? `+${activePoint.tsb.toFixed(1)}` : activePoint.tsb.toFixed(1)}
                </>
              )}
            </span>
          )}
        </div>

        <WorkspaceErrorBoundary fallbackTitle="Performance Management Chart" restoreTab="trends">
          <Suspense
            fallback={
              <div
                className="w-full rounded-xl bg-[var(--mr-wb-inset)] flex items-center justify-center text-xs text-ap-muted dark:text-ap-muted-dark"
                style={{ height: `${isCompactMobile ? 320 : 390}px` }}
              >
                Loading Performance Management Chart…
              </div>
            }
          >
            <UPlotPMCDashboard
              embedded
              timeline={echartsTimeline}
              onSelectActivity={onSelectActivity}
              onSelectDate={handlePmcSelectDate}
              onSelectDateRange={handlePmcSelectDateRange}
              height={isCompactMobile ? 320 : 390}
              allowCyclingPowerOverlay={hasCyclingPowerData}
              defaultShowEftpOverlay={athleteProfile.primarySport === 'Cycling'}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      </section>

      {/* Collapsible 14-Day Readiness Ledger & Key Biometrics */}
      <section id="fitness-sec-ledger" className="mr-open-surface mr-mobile-flat-card p-3.5 sm:p-5 space-y-4 max-md:border-t max-md:border-[var(--mr-wb-hairline)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <Calendar className="w-4 h-4 ap-ink-emerald shrink-0" />
            <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
              14-Day Readiness Ledger &amp; Biometrics
            </h2>
            <span className="text-xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
              {isMobileViewport ? (
                <>
                  Recovery {latestWithHrv.hrvRMSSD > 0 ? `${latestWithHrv.hrvRMSSD} ms` : '—'} · Efficiency{' '}
                  {aerobicDurabilityStats.avgEf28 > 0 ? aerobicDurabilityStats.avgEf28 : '—'}
                </>
              ) : (
                <>
                  HRV {latestWithHrv.hrvRMSSD > 0 ? `${latestWithHrv.hrvRMSSD} ms` : '—'} · EF{' '}
                  {aerobicDurabilityStats.avgEf28 > 0 ? aerobicDurabilityStats.avgEf28 : '—'}
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            aria-expanded={isLedgerOpen}
            onClick={() => setIsLedgerOpen((prev) => !prev)}
            className="mr-action-quiet !min-h-[44px] sm:!min-h-[32px] !px-3 text-xs"
          >
            <span>{isLedgerOpen ? 'Hide Ledger' : 'Expand Ledger'}</span>
            {isLedgerOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {isLedgerOpen && (
          <FitnessSnapshotMetricCards
            wellnessDays={wellnessDays}
            hasWellnessTelemetry={wellnessDays.length > 0}
            latestDay={latestDay}
            latestWithSleep={latestWithSleep}
            latestWithHrv={latestWithHrv}
            aerobicDurabilityStats={aerobicDurabilityStats}
            statusBadgeColor={statusBadgeColor}
            athleteProfile={athleteProfile}
            activities={activities}
            distanceUnit={distanceUnit}
            onOpenCoachWithPrompt={onOpenCoachWithPrompt}
          />
        )}
      </section>

      {isMobileViewport && (
        <MobileBottomSheet
          isOpen={isMobileOptionsOpen}
          onClose={() => setIsMobileOptionsOpen(false)}
          testId="pmc-mobile-options-sheet"
          title="Chart Range & Projection"
          subtitle={formatIntervalsRangeLabel(startDateStr, endDateStr)}
        >
          <div className="space-y-4 text-xs">
            <div className="space-y-2 pb-3 border-b border-[var(--mr-wb-hairline)]">
              <div className="font-semibold text-ap-ink dark:text-ap-chalk">Custom Date Range</div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor={`${formId}-pmc-start`} className="block text-ap-muted dark:text-ap-muted-dark mb-1">
                    Start Date
                  </label>
                  <input
                    id={`${formId}-pmc-start`}
                    type="date"
                    value={customStart}
                    onChange={(e) => {
                      setCustomStart(e.target.value);
                      setRangePreset('CUSTOM');
                    }}
                    className="w-full min-h-[44px] rounded-[10px] bg-[var(--mr-wb-surface)] border border-[var(--mr-wb-hairline-strong)] px-2.5 py-1 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor={`${formId}-pmc-end`} className="block text-ap-muted dark:text-ap-muted-dark mb-1">
                    End Date
                  </label>
                  <input
                    id={`${formId}-pmc-end`}
                    type="date"
                    value={customEnd}
                    onChange={(e) => {
                      setCustomEnd(e.target.value);
                      setRangePreset('CUSTOM');
                    }}
                    className="w-full min-h-[44px] rounded-[10px] bg-[var(--mr-wb-surface)] border border-[var(--mr-wb-hairline-strong)] px-2.5 py-1 text-xs tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2 pb-3 border-b border-[var(--mr-wb-hairline)]">
              <label htmlFor={`${formId}-pmc-proj-mobile`} className="block font-semibold text-ap-ink dark:text-ap-chalk">
                Forward Load Projection
              </label>
              <select
                id={`${formId}-pmc-proj-mobile`}
                value={forwardDays}
                aria-label="Project future CTL, ATL and Form"
                onChange={(e) => {
                  const nextDays = Number(e.target.value) as 0 | 14 | 28 | 42;
                  setForwardDays(nextDays);
                }}
                className="w-full min-h-[44px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1 text-xs font-medium text-ap-ink dark:text-ap-chalk"
              >
                <option value={0}>Projection: Off</option>
                <option value={14}>+14d Projection</option>
                <option value={28}>+28d Projection</option>
                <option value={42}>+42d Projection</option>
              </select>

              {forwardDays > 0 && (
                <div className="pt-2 space-y-2">
                  <div className="flex justify-between font-medium">
                    <label htmlFor={`${formId}-sim-daily-tss`}>Simulated daily load</label>
                    <span className="font-bold tabular-nums">{simulatedDailyTss} TSS</span>
                  </div>
                  <input
                    id={`${formId}-sim-daily-tss`}
                    type="range"
                    min={0}
                    max={150}
                    step={5}
                    value={simulatedDailyTss}
                    onChange={(e) => setSimulatedDailyTss(Number(e.target.value))}
                    className="w-full accent-[#1E4D36] dark:accent-[#D8FF2A]"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setIsMobileOptionsOpen(false);
                onOpenCoachWithPrompt(
                  `My current Fitness (CTL) is ${latestDay.ctl}, Fatigue (ATL) is ${latestDay.atl}, and Form (TSB) is ${latestDay.tsb} (${getIntervalsFormZone(latestDay.tsb).label}). Analyze my fitness/fatigue trend and recommend adjustments for the coming week.`
                );
              }}
              className="w-full ap-btn-primary !min-h-[44px] text-xs font-semibold cursor-pointer"
            >
              Ask AI Coach About My PMC
            </button>
          </div>
        </MobileBottomSheet>
      )}
    </div>
  );
};
