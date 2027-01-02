import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  ActivityStreamSet,
  AthleteProfile,
  BenchmarkSegmentHistory,
  ConnectedAthleteRecord,
  DistanceUnit,
  EnvironmentFilter,
  PowerPaceCurvePoint,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import { formatPace, formatStopwatch } from '../utils/formatters';
import { ChartInfoTooltip } from './ChartInfoTooltip';
import { ChevronDown, ChevronUp } from './icons/PhosphorIcons';
import { loadAllActivityStreamsMapFromDexie } from '../db/workoutStore';
import { buildEmpiricalMmpSummary } from '../physiology/mmpCurves';
import { computeFatigueSlicedDurability } from '../physiology/durabilityEngine';
import { useIsMobileViewport } from '../hooks/useIsMobileViewport';

import { lazyWithRetry } from '../utils/lazyWithRetry';
import { WorkspaceErrorBoundary } from './WorkspaceErrorBoundary';

const AthletePerformanceRadar = lazyWithRetry(
  () => import('./AthletePerformanceRadar').then((m) => ({ default: m.AthletePerformanceRadar })),
  { chunkKey: 'AthletePerformanceRadar', restoreTab: 'curves' }
);

const EMPTY_CONNECTED_ATHLETES: ConnectedAthleteRecord[] = [];

interface PhysiologyViewProps {
  curves: PowerPaceCurvePoint[];
  benchmarkSegments: BenchmarkSegmentHistory[];
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  envFilter: EnvironmentFilter;
  distanceUnit: DistanceUnit;
  athleteWeightKg: number;
  athleteProfile?: AthleteProfile;
  onScanMoreSegments?: () => Promise<void>;
  isScanningSegments?: boolean;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onOpenActivitiesSegments?: () => void;
  onOpenCoachWithPrompt: (prompt: string) => void;
}

const PhysiologyViewComponent: React.FC<PhysiologyViewProps> = ({
  curves,
  activities,
  wellnessDays,
  envFilter,
  distanceUnit,
  athleteWeightKg,
  athleteProfile,
  onSelectActivity,
  onOpenCoachWithPrompt,
}) => {
  const hideWeight = Boolean(athleteProfile?.safeSportHideWeight);
  const validWeightKg = !hideWeight && athleteWeightKg > 0 ? Math.max(35, athleteWeightKg) : 0;
  const isMobile = useIsMobileViewport();
  const hasCyclingActivities = useMemo(
    () =>
      athleteProfile?.primarySport === 'Cycling' ||
      athleteProfile?.primarySport === 'Triathlon' ||
      activities.some((a) => a.sportCategory === 'Cycling'),
    [activities, athleteProfile?.primarySport]
  );
  const [curveDiscipline, setCurveDiscipline] = useState<'Cycling' | 'Running'>(() =>
    athleteProfile?.primarySport === 'Cycling' ? 'Cycling' : 'Running'
  );
  const [curveRange, setCurveRange] = useState<'42D' | '90D' | 'YTD' | '1Y' | 'ALL'>('90D');
  const [compareMode, setCompareMode] = useState<'OFF' | 'ALL_TIME' | 'PRIOR_YEAR'>('ALL_TIME');
  const [localEnvFilter, setLocalEnvFilter] = useState<EnvironmentFilter>(envFilter);
  const [showModelCurve, setShowModelCurve] = useState<boolean>(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [labSplitsOpen, setLabSplitsOpen] = useState(false);
  const [labDurabilityOpen, setLabDurabilityOpen] = useState(false);
  const [labRadarOpen, setLabRadarOpen] = useState(false);
  const [streamMap, setStreamMap] = useState<ReadonlyMap<string, ActivityStreamSet>>(
    () => new Map()
  );

  useEffect(() => {
    setLocalEnvFilter(envFilter);
  }, [envFilter]);

  useEffect(() => {
    let active = true;
    loadAllActivityStreamsMapFromDexie()
      .then((loaded) => {
        if (active) setStreamMap(loaded);
      })
      .catch(() => {
        // Non-blocking fallback when IndexedDB is unavailable
      });
    return () => {
      active = false;
    };
  }, [activities.length]);

  const envFilteredActivities = useMemo(
    () =>
      localEnvFilter === 'COMBINED'
        ? activities
        : activities.filter((a) => a.environment === localEnvFilter),
    [activities, localEnvFilter]
  );

  const activityById = useMemo(() => {
    const map = new Map<string, UnifiedActivity>();
    for (const a of activities) map.set(a.id, a);
    return map;
  }, [activities]);

  const anchorDateIso = useMemo(() => {
    let latest = '';
    for (const a of envFilteredActivities) {
      const iso = (a.startDateLocal || '').slice(0, 10);
      if (iso > latest) latest = iso;
    }
    return latest || new Date().toISOString().slice(0, 10);
  }, [envFilteredActivities]);

  const rangeFilteredActivities = useMemo(() => {
    if (curveRange === 'ALL') return envFilteredActivities;
    const anchorMs = Date.parse(`${anchorDateIso}T12:00:00Z`);
    const anchorYr = anchorDateIso.slice(0, 4);
    const filtered = envFilteredActivities.filter((a) => {
      const iso = (a.startDateLocal || '').slice(0, 10);
      if (!iso) return false;
      if (curveRange === 'YTD') return iso.startsWith(anchorYr);
      const days = curveRange === '42D' ? 42 : curveRange === '90D' ? 90 : 365;
      const ms = Date.parse(`${iso}T12:00:00Z`);
      return Number.isFinite(ms) && anchorMs - ms <= days * 86_400_000;
    });
    return filtered;
  }, [envFilteredActivities, curveRange, anchorDateIso]);

  const compareActivities = useMemo(() => {
    if (compareMode === 'OFF') return [];
    if (compareMode === 'ALL_TIME') return envFilteredActivities;
    const priorYr = String(Number(anchorDateIso.slice(0, 4)) - 1);
    return envFilteredActivities.filter((a) => (a.startDateLocal || '').startsWith(priorYr));
  }, [envFilteredActivities, compareMode, anchorDateIso]);

  const effectiveActiveActivities =
    rangeFilteredActivities.length > 0 ? rangeFilteredActivities : envFilteredActivities;
  const effectiveRangeLabel =
    curveRange === 'ALL'
      ? 'All Time'
      : rangeFilteredActivities.length === 0
        ? `All Time (no ${curveRange} runs)`
        : curveRange === '42D'
          ? 'Last 42d'
          : curveRange === '90D'
            ? 'Last 90d'
            : curveRange === 'YTD'
              ? `YTD ${anchorDateIso.slice(0, 4)}`
              : 'Last 1Y';

  const empiricalSummary = useMemo(
    () => buildEmpiricalMmpSummary(effectiveActiveActivities, streamMap, athleteProfile),
    [effectiveActiveActivities, streamMap, athleteProfile]
  );

  const ghostSummary = useMemo(
    () =>
      compareActivities.length > 0 && curveRange !== 'ALL'
        ? buildEmpiricalMmpSummary(compareActivities, streamMap, athleteProfile)
        : null,
    [compareActivities, curveRange, streamMap, athleteProfile]
  );

  const ghostByDuration = useMemo(() => {
    const map = new Map<number, (typeof empiricalSummary.points)[number]>();
    if (ghostSummary) {
      for (const pt of ghostSummary.points) map.set(pt.durationSecs, pt);
    }
    return map;
  }, [ghostSummary]);

  const durabilityReport = useMemo(
    () =>
      computeFatigueSlicedDurability({
        discipline: curveDiscipline,
        activities: effectiveActiveActivities,
        streamMap,
        athleteProfile,
      }),
    [curveDiscipline, effectiveActiveActivities, streamMap, athleteProfile]
  );

  const empiricalByDuration = useMemo(() => {
    const map = new Map<number, (typeof empiricalSummary.points)[number]>();
    for (const pt of empiricalSummary.points) {
      map.set(pt.durationSecs, pt);
    }
    return map;
  }, [empiricalSummary.points]);

  const curveDiagnosis = useMemo(() => {
    if (curveDiscipline === 'Running') {
      const p5 = empiricalByDuration.get(300)?.bestGapSecsPerKm;
      const p20 = empiricalByDuration.get(1200)?.bestGapSecsPerKm;
      const g5 = ghostByDuration.get(300)?.bestGapSecsPerKm;
      const g20 = ghostByDuration.get(1200)?.bestGapSecsPerKm;
      if (p20 && g20 && curveRange !== 'ALL' && rangeFilteredActivities.length > 0) {
        const deltaPct = ((p20 - g20) / g20) * 100;
        if (Math.abs(deltaPct) < 1) {
          return `${effectiveRangeLabel} 20m threshold pace matches your ${compareMode === 'PRIOR_YEAR' ? 'prior year' : 'all-time'} best.`;
        }
        if (deltaPct > 0) {
          return `${effectiveRangeLabel} 20m pace sits ${deltaPct.toFixed(1)}% behind your ${compareMode === 'PRIOR_YEAR' ? 'prior year' : 'all-time'} peak — steady threshold work has the highest return.`;
        }
        return `${effectiveRangeLabel} 20m pace is ${Math.abs(deltaPct).toFixed(1)}% faster than your ${compareMode === 'PRIOR_YEAR' ? 'prior year' : 'baseline'} curve.`;
      }
      if (p5 && p20) {
        const ratio = p20 / p5;
        return ratio > 1.13
          ? 'Strong short-end speed relative to 20m pace — extending steady tempo volume will lift your right side.'
          : 'Well-balanced aerobic curve across 5m–20m efforts; add fast strides/repeats for extra top-end headroom.';
      }
      if (g5 && !p5 && curveRange !== 'ALL') {
        return `No maximal 5m–20m efforts recorded in ${effectiveRangeLabel}. Comparing dashed ${compareMode === 'PRIOR_YEAR' ? 'prior year' : 'all-time'} baseline.`;
      }
      return `Showing ${effectiveRangeLabel} running efforts (${effectiveActiveActivities.length} sessions · ${localEnvFilter === 'COMBINED' ? 'All venues' : localEnvFilter}).`;
    }
    const w20 = empiricalByDuration.get(1200)?.bestWatts;
    const gw20 = ghostByDuration.get(1200)?.bestWatts;
    if (w20 && gw20 && curveRange !== 'ALL' && rangeFilteredActivities.length > 0) {
      const deltaPct = ((w20 - gw20) / gw20) * 100;
      return `${effectiveRangeLabel} 20m power is ${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}% vs. ${compareMode === 'PRIOR_YEAR' ? 'prior year' : 'all-time'} best (${gw20}W).`;
    }
    return `Showing ${effectiveRangeLabel} cycling power curve (${effectiveActiveActivities.length} sessions · ${localEnvFilter === 'COMBINED' ? 'All venues' : localEnvFilter}).`;
  }, [
    curveDiscipline,
    curveRange,
    compareMode,
    effectiveRangeLabel,
    effectiveActiveActivities.length,
    rangeFilteredActivities.length,
    localEnvFilter,
    empiricalByDuration,
    ghostByDuration,
  ]);

  // Dynamically calibrate Power & Pace Duration Curves from athlete's real eFTP, W', Pmax & synced activities
  const { calibratedCurves, hasPowerCalibration, hasPaceCalibration } = useMemo(() => {
    const latestWithMetrics = [...wellnessDays]
      .reverse()
      .find((w) => (w.rideEftp && w.rideEftp > 120) || (w.runEftp && w.runEftp > 120));

    const outdoorBikes = activities.filter(
      (a) =>
        a.sportCategory === 'Cycling' &&
        a.environment === 'OUTDOOR' &&
        (a.normalizedPower || a.avgPower || 0) > 0
    );
    const indoorBikes = activities.filter(
      (a) =>
        a.sportCategory === 'Cycling' &&
        a.environment === 'INDOOR' &&
        (a.normalizedPower || a.avgPower || 0) > 0
    );

    const maxOutNp =
      outdoorBikes.length > 0
        ? Math.max(...outdoorBikes.map((a) => a.normalizedPower || a.avgPower || 0))
        : 0;
    const maxInNp =
      indoorBikes.length > 0
        ? Math.max(...indoorBikes.map((a) => a.normalizedPower || a.avgPower || 0))
        : 0;

    const rideEftp =
      empiricalSummary.criticalPowerWatts ||
      latestWithMetrics?.rideEftp ||
      athleteProfile?.ftp ||
      athleteProfile?.indoorFtp ||
      Math.max(maxOutNp, maxInNp) ||
      0;
    const hasPower = rideEftp > 0;
    const rideWPrime =
      empiricalSummary.wPrimeJoules ||
      latestWithMetrics?.rideWPrime ||
      (hasPower ? Math.round(rideEftp * 75) : 0);
    const ridePMax =
      empiricalSummary.pMaxWatts ||
      latestWithMetrics?.ridePMax ||
      (hasPower ? Math.round(rideEftp * 3.6) : 0);

    const outRatio =
      hasPower && maxOutNp > 0
        ? Math.max(0.85, Math.min(1.15, maxOutNp / Math.max(150, rideEftp)))
        : hasPower
          ? 1
          : 0;
    const inRatio =
      hasPower && maxInNp > 0
        ? Math.max(0.85, Math.min(1.15, maxInNp / Math.max(150, rideEftp)))
        : hasPower && athleteProfile?.indoorFtp
          ? athleteProfile.indoorFtp / rideEftp
          : outRatio;

    const outdoorRuns = activities.filter(
      (a) =>
        a.sportCategory === 'Running' &&
        a.environment === 'OUTDOOR' &&
        (a.gapPaceSecsPerKm || a.avgPaceSecsPerKm || 0) > 0
    );
    const indoorRuns = activities.filter(
      (a) =>
        a.sportCategory === 'Running' &&
        a.environment === 'INDOOR' &&
        (a.gapPaceSecsPerKm || a.avgPaceSecsPerKm || 0) > 0
    );
    const bestOutRunPace =
      outdoorRuns.length > 0
        ? Math.min(...outdoorRuns.map((a) => a.gapPaceSecsPerKm || a.avgPaceSecsPerKm || 999))
        : 0;
    const bestInRunPace =
      indoorRuns.length > 0
        ? Math.min(...indoorRuns.map((a) => a.gapPaceSecsPerKm || a.avgPaceSecsPerKm || 999))
        : 0;

    const runEftp = latestWithMetrics?.runEftp || athleteProfile?.runFtp || 0;
    const baseThresholdPaceSecsKm =
      empiricalSummary.criticalPaceSecsPerKm ||
      athleteProfile?.thresholdPaceSecsPerKm ||
      (bestOutRunPace > 0 && bestOutRunPace < 900
        ? bestOutRunPace
        : runEftp > 0
          ? Math.round(1000 / (3.25 + ((runEftp - 300) / 180) * 0.92))
          : 0);
    const hasPace = baseThresholdPaceSecsKm > 0;

    const durations = [
      { durationSecs: 5, durationLabel: '5 sec', runFactor: 0.68 },
      { durationSecs: 60, durationLabel: '1 min', runFactor: 0.78 },
      { durationSecs: 300, durationLabel: '5 min', runFactor: 0.89 },
      { durationSecs: 1200, durationLabel: '20 min', runFactor: 0.97 },
      { durationSecs: 3600, durationLabel: '60 min', runFactor: 1.05 },
      { durationSecs: 7200, durationLabel: '2 hr', runFactor: 1.11 },
    ];

    const pts = durations.map((d, idx) => {
      if (curves[idx]) return curves[idx];
      const empiricalPt = empiricalByDuration.get(d.durationSecs);

      // 3-parameter Critical Power model: P(t) = CP + W' / (t + W' / (Pmax - CP))
      const modelWatts = hasPower
        ? Math.round(
            rideEftp + rideWPrime / (d.durationSecs + rideWPrime / Math.max(100, ridePMax - rideEftp))
          )
        : 0;
      const cyclingOutdoorWatts = hasPower ? Math.round(modelWatts * outRatio) : 0;
      const cyclingIndoorWatts = hasPower ? Math.round(modelWatts * inRatio) : 0;
      const cyclingSeasonBestWatts = Math.max(
        cyclingOutdoorWatts,
        cyclingIndoorWatts,
        empiricalPt?.bestWatts || 0
      );

      const runningOutdoorPaceSecsKm = hasPace
        ? Math.round(baseThresholdPaceSecsKm * d.runFactor)
        : 0;
      const runningIndoorPaceSecsKm =
        bestInRunPace > 0 && bestInRunPace < 900
          ? Math.round(bestInRunPace * d.runFactor)
          : 0;
      const modeledBestPace =
        runningOutdoorPaceSecsKm > 0 && runningIndoorPaceSecsKm > 0
          ? Math.min(runningOutdoorPaceSecsKm, runningIndoorPaceSecsKm)
          : runningOutdoorPaceSecsKm || runningIndoorPaceSecsKm;
      const runningSeasonBestPaceSecsKm =
        empiricalPt?.bestGapSecsPerKm && empiricalPt.bestGapSecsPerKm > 0
          ? modeledBestPace > 0
            ? Math.min(modeledBestPace, Math.round(empiricalPt.bestGapSecsPerKm))
            : Math.round(empiricalPt.bestGapSecsPerKm)
          : modeledBestPace;

      return {
        durationSecs: d.durationSecs,
        durationLabel: d.durationLabel,
        cyclingOutdoorWatts,
        cyclingIndoorWatts,
        cyclingSeasonBestWatts,
        runningOutdoorPaceSecsKm,
        runningIndoorPaceSecsKm,
        runningSeasonBestPaceSecsKm,
      };
    });

    // Enforce strict monotonic pace & power envelopes across increasing durations (5s -> 2h)
    for (let i = pts.length - 2; i >= 0; i--) {
      if (
        pts[i + 1].runningSeasonBestPaceSecsKm > 0 &&
        (pts[i].runningSeasonBestPaceSecsKm === 0 ||
          pts[i].runningSeasonBestPaceSecsKm > pts[i + 1].runningSeasonBestPaceSecsKm)
      ) {
        pts[i] = {
          ...pts[i],
          runningSeasonBestPaceSecsKm: pts[i + 1].runningSeasonBestPaceSecsKm,
        };
      }
      if (pts[i].cyclingSeasonBestWatts < pts[i + 1].cyclingSeasonBestWatts) {
        pts[i] = {
          ...pts[i],
          cyclingSeasonBestWatts: pts[i + 1].cyclingSeasonBestWatts,
        };
      }
    }

    return {
      calibratedCurves: pts,
      hasPowerCalibration: hasPower,
      hasPaceCalibration: hasPace,
    };
  }, [wellnessDays, activities, curves, athleteProfile, empiricalSummary, empiricalByDuration]);

  const activeCurveHover =
    hoverIdx !== null && calibratedCurves[hoverIdx]
      ? calibratedCurves[hoverIdx]
      : calibratedCurves[3]; // 20 min default

  return (
    <div className="space-y-4">
      {/* 1. Sport-Aware Pace or Power Duration Curve */}
      <section className="mr-open-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
              <span className="md:hidden">
                {curveDiscipline === 'Cycling' ? 'Best efforts' : 'Best efforts'}
              </span>
              <span className="hidden md:inline">
                {curveDiscipline === 'Cycling' ? 'Power Duration Curve' : 'Pace Duration Curve'}
              </span>
            </h2>
            <ChartInfoTooltip
              title={
                curveDiscipline === 'Cycling'
                  ? 'Critical Power & Duration Curve (5s – 2hr)'
                  : 'Critical Speed & Pace Duration Curve (5s – 2hr)'
              }
              subtitle={
                curveDiscipline === 'Cycling'
                  ? "3-Parameter Critical Power Model (Pmax · W' · CP)"
                  : "Critical Speed (CS) & Speed Reserve (D')"
              }
              whatItMeasures="Maps your maximum sustainable output across sprint (5s–15s), speed reserve (1m–5m), and endurance threshold (20m–2h), split by Outdoor vs. Indoor."
              benchmarks="Indoor 20m output is typically within 3–6% of Outdoor output."
              liveStatus={{
                label:
                  curveDiscipline === 'Cycling'
                    ? hasPowerCalibration
                      ? `20m Outdoor: ${calibratedCurves[3]?.cyclingOutdoorWatts || 0}W`
                      : 'Awaiting Power Calibration'
                    : hasPaceCalibration
                      ? `20m Outdoor: ${formatPace(calibratedCurves[3]?.runningOutdoorPaceSecsKm || 0, distanceUnit)}`
                      : 'Awaiting Pace Calibration',
                state:
                  (curveDiscipline === 'Cycling' ? hasPowerCalibration : hasPaceCalibration)
                    ? 'optimal'
                    : 'neutral',
                interpretation: `Showing ${curveDiscipline} duration curve calibrated to your synced workouts.`,
              }}
              coachingAction="Use your 20m–60m curve for threshold workouts and short peaks for race speed."
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasCyclingActivities ? (
              <div className="mr-pill-group">
                {(['Running', 'Cycling'] as const).map((disc) => (
                  <button
                    key={disc}
                    type="button"
                    aria-pressed={curveDiscipline === disc}
                    onClick={() => setCurveDiscipline(disc)}
                    className="mr-pill-btn min-h-[44px] sm:min-h-[30px]"
                  >
                    {disc === 'Cycling'
                      ? validWeightKg > 0
                        ? 'Cycling (W/kg)'
                        : 'Cycling (W)'
                      : `Running (/${distanceUnit})`}
                  </button>
                ))}
              </div>
            ) : (
              <span className="px-2.5 py-1 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-[11px] font-bold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
                Running (/{distanceUnit})
              </span>
            )}
          </div>
        </div>

        {/* Always-Visible Curves Control Bar: Date Range, Ghost Overlay, Environment & Model Fit */}
        <div
          data-testid="curves-control-bar"
          className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--mr-wb-hairline)]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Curves date range"
              className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-[11px]"
            >
              {([
                ['42D', '42d'],
                ['90D', '90d'],
                ['YTD', 'YTD'],
                ['1Y', '1Y'],
                ['ALL', 'All Time'],
              ] as const).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`curves-range-${id.toLowerCase()}`}
                  aria-pressed={curveRange === id}
                  onClick={() => setCurveRange(id)}
                  className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full font-bold whitespace-nowrap cursor-pointer ${
                    curveRange === id
                      ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                      : 'text-[#57544D] dark:text-[#A39E93]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Curves compare overlay"
              className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-[11px]"
            >
              {([
                ['OFF', 'No Overlay'],
                ['ALL_TIME', 'vs All-Time'],
                ['PRIOR_YEAR', 'vs Prior Yr'],
              ] as const).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`curves-compare-${id.toLowerCase()}`}
                  aria-pressed={compareMode === id}
                  onClick={() => setCompareMode(id)}
                  className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full font-semibold whitespace-nowrap cursor-pointer ${
                    compareMode === id
                      ? 'bg-[#B83A24] text-white'
                      : 'text-[#57544D] dark:text-[#A39E93]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Curves venue filter"
              className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-[11px]"
            >
              {([
                ['COMBINED', 'All'],
                ['OUTDOOR', 'Outdoor'],
                ['INDOOR', 'Indoor'],
              ] as const).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`curves-env-${id.toLowerCase()}`}
                  aria-pressed={localEnvFilter === id}
                  onClick={() => setLocalEnvFilter(id)}
                  className={`min-h-[44px] min-w-[44px] sm:min-h-[26px] sm:min-w-0 px-3 rounded-full font-semibold whitespace-nowrap cursor-pointer ${
                    localEnvFilter === id
                      ? 'bg-[#1E4D36] text-white'
                      : 'text-[#57544D] dark:text-[#A39E93]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="curves-model-toggle"
              aria-pressed={showModelCurve}
              onClick={() => setShowModelCurve((v) => !v)}
              className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full border text-[11px] font-mono font-bold whitespace-nowrap cursor-pointer ${
                showModelCurve
                  ? 'border-[#1E4D36] bg-[#E4EFE9] dark:bg-[#1E4D36]/30 text-[#1E4D36] dark:text-[#86EFAC]'
                  : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93]'
              }`}
            >
              {curveDiscipline === 'Cycling' ? 'CP Model' : 'CS Model'}
            </button>
          </div>
        </div>

        {/* 1-Sentence Auto-Diagnosis Callout */}
        <div
          data-testid="curves-diagnosis"
          className="text-xs font-medium text-[#121413] dark:text-[#F6F3EC] bg-[#EDE9DF]/55 dark:bg-[#1A1D1B] border border-[#DDD8CC] dark:border-[#2A2F2D] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2"
        >
          <span>{curveDiagnosis}</span>
          <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums whitespace-nowrap">
            {effectiveRangeLabel} · n={effectiveActiveActivities.length}
          </span>
        </div>

        {/* Clean 3-Metric Curve Summary Strip (1+2 compact hairline on mobile) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div className="col-span-2 sm:col-span-1 rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5">
            <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
              <span className="md:hidden">
                {curveDiscipline === 'Cycling' ? 'Hard power' : 'Hard pace'}
              </span>
              <span className="hidden md:inline">
                {curveDiscipline === 'Cycling' ? 'Critical Power (CP)' : 'Critical Speed (CS)'}
              </span>
            </div>
            <div className="mt-0.5 text-lg font-bold tracking-tight tabular-nums text-ap-ink dark:text-ap-chalk">
              {curveDiscipline === 'Cycling'
                ? empiricalSummary.criticalPowerWatts
                  ? `${empiricalSummary.criticalPowerWatts} W${validWeightKg > 0 ? ` (${(empiricalSummary.criticalPowerWatts / validWeightKg).toFixed(2)} W/kg)` : ''}`
                  : '—'
                : empiricalSummary.criticalPaceSecsPerKm
                  ? `${formatPace(Math.round(empiricalSummary.criticalPaceSecsPerKm), distanceUnit)}${
                      athleteProfile?.thresholdPaceSecsPerKm
                        ? ` · ${isMobile ? 'Threshold' : 'LT2'} ${formatPace(Math.round(athleteProfile.thresholdPaceSecsPerKm), distanceUnit)}`
                        : ''
                    }`
                  : '—'}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5">
            <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
              {curveDiscipline === 'Cycling' ? (
                'Anaerobic Reserve'
              ) : (
                <>
                  <span className="md:hidden">Kick above hard pace</span>
                  <span className="hidden md:inline">Speed Reserve</span>
                </>
              )}
            </div>
            <div className="mt-0.5 text-lg font-bold tracking-tight tabular-nums text-ap-ink dark:text-ap-chalk">
              {curveDiscipline === 'Cycling'
                ? empiricalSummary.wPrimeJoules
                  ? `${(empiricalSummary.wPrimeJoules / 1000).toFixed(1)} kJ`
                  : '—'
                : empiricalSummary.dPrimeMeters
                  ? `${empiricalSummary.dPrimeMeters} m`
                  : '—'}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5">
            <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
              {curveDiscipline === 'Cycling' ? 'Sprint Peak' : '15s Sprint Peak'}
            </div>
            <div className="mt-0.5 text-lg font-bold tracking-tight tabular-nums ap-ink-emerald">
              {curveDiscipline === 'Cycling'
                ? empiricalSummary.pMaxWatts
                  ? `${empiricalSummary.pMaxWatts} W`
                  : '—'
                : (() => {
                    const emp15 = empiricalByDuration.get(15)?.bestGapSecsPerKm || 0;
                    const p5 = calibratedCurves[0]?.runningOutdoorPaceSecsKm || 0;
                    const p60 = calibratedCurves[1]?.runningOutdoorPaceSecsKm || 0;
                    const modeled15 = p5 > 0 && p60 > 0 ? Math.round(p5 + (p60 - p5) * 0.28) : 0;
                    const best15 =
                      emp15 > 0 && modeled15 > 0
                        ? Math.min(Math.round(emp15), modeled15)
                        : emp15 > 0
                          ? Math.round(emp15)
                          : modeled15;
                    return best15 > 0 ? formatPace(best15, distanceUnit) : '—';
                  })()}
            </div>
          </div>
        </div>

        {/* Interactive Power / Pace Duration Curve SVG Chart with Explicit X & Y Axis Labels */}
        {(curveDiscipline === 'Cycling' && !hasPowerCalibration) ||
        (curveDiscipline === 'Running' && !hasPaceCalibration) ? (
          <div className="rounded-xl bg-[var(--mr-wb-inset)] p-8 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
            {curveDiscipline === 'Cycling'
              ? 'No cycling FTP or power telemetry calibrated yet. Set your FTP in Athlete Profile or upload a power-meter .FIT file to unlock your Critical Power curve.'
              : 'No running threshold pace or GPS run telemetry calibrated yet. Set your Threshold Pace in Athlete Profile or upload a run to unlock your Critical Speed curve.'}
          </div>
        ) : (() => {
        const hasAnyIndoorRunHeader = calibratedCurves.some((c) => c.runningIndoorPaceSecsKm > 0);
        return (
        <div
          className="rounded-xl bg-[var(--mr-wb-inset)]/60 p-2.5 sm:p-4 space-y-2 select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-mono tabular-nums">
            <span className="font-sans font-bold text-ap-ink dark:text-ap-chalk">
              <span className="md:hidden">Fastest pace by duration</span>
              <span className="hidden md:inline">
                {curveDiscipline === 'Cycling'
                  ? 'Mean Maximal Power Curve (Outdoor Blue · Indoor Trainer Emerald · Season Best Amber)'
                  : hasAnyIndoorRunHeader
                    ? 'Mean Maximal Running Velocity Curve (Outdoor Clay · Treadmill Emerald · Season Best Amber)'
                    : 'Mean Maximal Running Velocity Curve (Outdoor Clay · Critical Speed)'}
              </span>
            </span>
            {activeCurveHover && (() => {
              const hovEmp = empiricalByDuration.get(activeCurveHover.durationSecs);
              const hovGhost = ghostByDuration.get(activeCurveHover.durationSecs);
              return (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-bold text-ap-ink dark:text-ap-chalk">
                    {activeCurveHover.durationLabel}
                  </span>
                  {curveDiscipline === 'Cycling' ? (
                    <>
                      <span className="text-blue-500 font-bold">
                        {hovEmp?.bestWatts ? `Actual ${hovEmp.bestWatts}W` : `Model ${activeCurveHover.cyclingOutdoorWatts}W`}
                      </span>
                      {hovGhost?.bestWatts && (
                        <span className="text-ap-muted dark:text-ap-muted-dark">
                          Ghost {hovGhost.bestWatts}W
                        </span>
                      )}
                      {hovEmp?.sourceActivityName && (
                        <span className="text-ap-muted dark:text-ap-muted-dark truncate max-w-[200px]">
                          · {hovEmp.sourceActivityName}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="text-ap-clay dark:text-ap-volt font-bold">
                        {hovEmp?.bestGapSecsPerKm
                          ? `Actual ${formatPace(Math.round(hovEmp.bestGapSecsPerKm), distanceUnit)}`
                          : `Model ${formatPace(activeCurveHover.runningOutdoorPaceSecsKm, distanceUnit)}`}
                      </span>
                      {hovGhost?.bestGapSecsPerKm && curveRange !== 'ALL' && (
                        <span className="text-ap-muted dark:text-ap-muted-dark">
                          Ghost {formatPace(Math.round(hovGhost.bestGapSecsPerKm), distanceUnit)}
                        </span>
                      )}
                      {hovEmp?.paceSourceActivityName && (
                        <span className="text-ap-muted dark:text-ap-muted-dark truncate max-w-[220px]">
                          · {hovEmp.paceSourceActivityName}
                          {hovEmp.paceSourceActivityDate ? ` (${hovEmp.paceSourceActivityDate.slice(5)})` : ''}
                        </span>
                      )}
                    </>
                  )}
                </div>
              );
            })()}
          </div>

          {(() => {
            const svgW = isMobile ? 360 : 1160;
            const svgH = isMobile ? 215 : 240;
            const plotLeft = isMobile ? 38 : 68;
            const plotRight = isMobile ? 348 : 1124;
            const plotW = plotRight - plotLeft;
            const plotTop = isMobile ? 16 : 25;
            const plotBottom = isMobile ? 182 : 190;
            const plotH = plotBottom - plotTop;
            const len = calibratedCurves.length;
            const xForIdx = (i: number) => plotLeft + (i / Math.max(1, len - 1)) * plotW;
            const hitColW = plotW / Math.max(1, len);

            if (curveDiscipline === 'Cycling') {
              const maxW = Math.max(
                1100,
                ...calibratedCurves.map((c) => c.cyclingSeasonBestWatts)
              );
              const toY = (w: number) => plotBottom - (w / maxW) * plotH;

              const outPts = calibratedCurves
                .map((c, i) => `${xForIdx(i)},${toY(c.cyclingOutdoorWatts)}`)
                .join(' ');
              const inPts = calibratedCurves
                .map((c, i) => `${xForIdx(i)},${toY(c.cyclingIndoorWatts)}`)
                .join(' ');
              const bestPts = calibratedCurves
                .map((c, i) => `${xForIdx(i)},${toY(c.cyclingSeasonBestWatts)}`)
                .join(' ');

              return (
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className={isMobile ? 'w-full h-auto' : 'w-full h-60'}
                >
                  {!isMobile && (
                    <text
                      x={16}
                      y={108}
                      transform="rotate(-90 16 108)"
                      textAnchor="middle"
                      className="fill-blue-500 text-2xs font-sans font-bold"
                    >
                      Power Output (Watts)
                    </text>
                  )}

                  {[0.25, 0.5, 0.75, 1].map((f, idx) => {
                    const y = plotBottom - f * plotH;
                    return (
                      <g key={idx}>
                        <line
                          x1={plotLeft}
                          y1={y}
                          x2={plotRight}
                          y2={y}
                          stroke="currentColor"
                          className="text-black/[0.08] dark:text-white/[0.1]"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={plotLeft - 6}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-ap-muted dark:fill-ap-muted-dark text-2xs font-mono"
                        >
                          {Math.round(f * maxW)}W
                        </text>
                      </g>
                    );
                  })}

                  <polyline
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2"
                    strokeDasharray="5 3"
                    points={bestPts}
                  />
                  <polyline fill="none" stroke="#10B981" strokeWidth="2.25" points={inPts} />
                  <polyline fill="none" stroke="#3B82F6" strokeWidth="2.5" points={outPts} />

                  {calibratedCurves.map((c, i) => {
                    const x = xForIdx(i);
                    return (
                      <g key={c.durationLabel}>
                        <circle cx={x} cy={toY(c.cyclingOutdoorWatts)} r={4.5} fill="#3B82F6" />
                        <circle cx={x} cy={toY(c.cyclingIndoorWatts)} r={4} fill="#10B981" />
                        <text
                          x={x}
                          y={plotBottom + 16}
                          textAnchor="middle"
                          className="fill-ap-muted dark:fill-ap-muted-dark text-2xs font-mono font-semibold"
                        >
                          {c.durationLabel}
                        </text>
                        <rect
                          x={x - hitColW / 2}
                          y={0}
                          width={hitColW}
                          height={plotBottom + 20}
                          fill="transparent"
                          className="cursor-pointer"
                          onMouseEnter={() => setHoverIdx(i)}
                        />
                      </g>
                    );
                  })}

                  <text
                    x={plotLeft + plotW / 2}
                    y={svgH - 6}
                    textAnchor="middle"
                    className="fill-ap-ink dark:fill-ap-chalk text-2xs sm:text-xs font-sans font-bold"
                  >
                    {isMobile
                      ? 'Effort Duration (5s → 2h)'
                      : 'Effort Duration (Logarithmic Intervals: 5 sec → 2 hours)'}
                  </text>
                </svg>
              );
            }

            // Running Pace Curve (faster pace = lower secs/km = higher on chart), dynamically scaled
            const observedPaces = calibratedCurves
              .flatMap((c) => [
                c.runningOutdoorPaceSecsKm,
                c.runningIndoorPaceSecsKm,
                c.runningSeasonBestPaceSecsKm,
              ])
              .filter((p) => Number.isFinite(p) && p > 60 && p < 1200);
            const rawMinPace = observedPaces.length > 0 ? Math.min(...observedPaces) : 160;
            const rawMaxPace = observedPaces.length > 0 ? Math.max(...observedPaces) : 340;
            const minSecs = Math.max(120, Math.floor((rawMinPace - 15) / 10) * 10);
            const maxSecs = Math.max(minSecs + 80, Math.ceil((rawMaxPace + 20) / 10) * 10);
            const toY = (secs: number) =>
              plotBottom - ((maxSecs - Math.min(maxSecs, Math.max(minSecs, secs))) / (maxSecs - minSecs)) * plotH;

            const hasAnyIndoorRun = calibratedCurves.some((c) => c.runningIndoorPaceSecsKm > 0);
            const outCoords = calibratedCurves.map((c, i) => ({
              x: xForIdx(i),
              y: toY(c.runningOutdoorPaceSecsKm),
            }));
            const smoothOutPath = outCoords.reduce((acc, pt, i, arr) => {
              if (i === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
              const prev = arr[i - 1];
              const cx1 = (prev.x + (pt.x - prev.x) * 0.45).toFixed(1);
              const cx2 = (prev.x + (pt.x - prev.x) * 0.55).toFixed(1);
              return `${acc} C ${cx1} ${prev.y.toFixed(1)}, ${cx2} ${pt.y.toFixed(1)}, ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
            }, '');
            const areaOutPath =
              outCoords.length > 1
                ? `${smoothOutPath} L ${outCoords[outCoords.length - 1].x.toFixed(1)} ${plotBottom} L ${outCoords[0].x.toFixed(1)} ${plotBottom} Z`
                : '';
            const csAsymptoteY =
              empiricalSummary.criticalPaceSecsPerKm && empiricalSummary.criticalPaceSecsPerKm > 0
                ? toY(empiricalSummary.criticalPaceSecsPerKm)
                : null;
            const inPts = hasAnyIndoorRun
              ? calibratedCurves
                  .map((c, i) => `${xForIdx(i)},${toY(c.runningIndoorPaceSecsKm)}`)
                  .join(' ')
              : '';

            return (
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className={isMobile ? 'w-full h-auto' : 'w-full h-60'}
              >
                <defs>
                  <linearGradient id="mrRunCurveWash" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#B83A24" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#B83A24" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {!isMobile && (
                  <text
                    x={16}
                    y={108}
                    transform="rotate(-90 16 108)"
                    textAnchor="middle"
                    className="fill-[#57544D] dark:fill-[#A39E93] text-2xs font-sans font-bold"
                  >
                    Running Pace (/{distanceUnit})
                  </text>
                )}

                {[0.2, 0.5, 0.8, 1].map((f, idx) => {
                  const y = plotBottom - f * plotH;
                  const unitMult = distanceUnit === 'mi' ? 1.609344 : 1;
                  const rawDisplaySecs = (maxSecs - f * (maxSecs - minSecs)) * unitMult;
                  const snappedDisplaySecs = Math.round(rawDisplaySecs / 30) * 30;
                  const snappedKmSecs = Math.max(100, Math.round(snappedDisplaySecs / unitMult));
                  return (
                    <g key={idx}>
                      <line
                        x1={plotLeft}
                        y1={y}
                        x2={plotRight}
                        y2={y}
                        stroke="currentColor"
                        className="text-black/[0.08] dark:text-white/[0.1]"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={plotLeft - 6}
                        y={y + 4}
                        textAnchor="end"
                        fontSize={isMobile ? '12' : '11'}
                        className="fill-[#57544D] dark:fill-[#A39E93] font-mono"
                      >
                        {formatPace(snappedKmSecs, distanceUnit).replace(`/${distanceUnit}`, '')}
                      </text>
                    </g>
                  );
                })}

                {/* Smooth Mondo Clay Hyperbolic Velocity Wash & Stroke */}
                {showModelCurve && areaOutPath && <path d={areaOutPath} fill="url(#mrRunCurveWash)" />}

                {/* Dashed Ghost Compare Curve (All-Time / Prior Year) */}
                {ghostSummary && curveRange !== 'ALL' && (() => {
                  const ghostPts = calibratedCurves
                    .map((c, i) => {
                      const gp = ghostByDuration.get(c.durationSecs)?.bestGapSecsPerKm;
                      return gp && gp > 60 && gp < 1200 ? `${xForIdx(i).toFixed(1)},${toY(gp).toFixed(1)}` : null;
                    })
                    .filter((s): s is string => Boolean(s));
                  if (ghostPts.length < 2) return null;
                  return (
                    <polyline
                      data-testid="curves-ghost-overlay"
                      fill="none"
                      stroke="#57544D"
                      strokeWidth="1.75"
                      strokeDasharray="4 4"
                      opacity="0.7"
                      points={ghostPts.join(' ')}
                    />
                  );
                })()}

                {/* Dashed Infield Pine Critical Speed (CS) Asymptote */}
                {showModelCurve && csAsymptoteY !== null && (
                  <g>
                    <line
                      x1={plotLeft}
                      y1={csAsymptoteY}
                      x2={plotRight}
                      y2={csAsymptoteY}
                      stroke="#1E4D36"
                      strokeWidth="1.5"
                      strokeDasharray="5 4"
                      opacity="0.85"
                    />
                    <text
                      x={plotRight - 4}
                      y={csAsymptoteY - 9}
                      textAnchor="end"
                      fontSize={isMobile ? '12' : '11'}
                      className="fill-[#1E4D36] dark:fill-[#86EFAC] font-mono font-bold"
                    >
                      {isMobile ? 'Hard' : 'CS'} {formatPace(Math.round(empiricalSummary.criticalPaceSecsPerKm!), distanceUnit)}
                    </text>
                  </g>
                )}

                {showModelCurve && hasAnyIndoorRun && (
                  <polyline fill="none" stroke="#1E4D36" strokeWidth="2.25" points={inPts} />
                )}
                {showModelCurve && (
                  <path
                    d={smoothOutPath}
                    fill="none"
                    stroke="#B83A24"
                    strokeWidth="2.75"
                    strokeLinecap="round"
                  />
                )}

                {calibratedCurves.map((c, i) => {
                  const x = xForIdx(i);
                  const empPt = empiricalByDuration.get(c.durationSecs);
                  const empPace = empPt?.bestGapSecsPerKm;
                  const empActId = empPt?.paceSourceActivityId;
                  const empAct = empActId ? activityById.get(empActId) : undefined;
                  const dotPace = empPace && empPace > 60 && empPace < 1200 ? empPace : c.runningOutdoorPaceSecsKm;
                  const isEmpirical = Boolean(empPace && empPace > 60 && empPace < 1200);
                  return (
                    <g key={c.durationLabel}>
                      <circle
                        cx={x}
                        cy={toY(dotPace)}
                        r={isEmpirical ? 5.5 : 4}
                        fill={isEmpirical ? '#B83A24' : '#FDFCF9'}
                        stroke="#B83A24"
                        strokeWidth={isEmpirical ? '1.8' : '1.5'}
                      />
                      {hasAnyIndoorRun && c.runningIndoorPaceSecsKm > 0 && showModelCurve && (
                        <circle
                          cx={x}
                          cy={toY(c.runningIndoorPaceSecsKm)}
                          r={4}
                          fill="#10B981"
                        />
                      )}
                      <text
                        x={x}
                        y={plotBottom + 16}
                        textAnchor="middle"
                        fontSize={isMobile ? '12' : '11'}
                        className="fill-ap-muted dark:fill-ap-muted-dark font-mono font-semibold"
                      >
                        {c.durationLabel}
                      </text>
                      <rect
                        x={x - hitColW / 2}
                        y={0}
                        width={hitColW}
                        height={plotBottom + 20}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoverIdx(i)}
                        onClick={() => {
                          if (empAct && onSelectActivity) onSelectActivity(empAct);
                        }}
                      />
                    </g>
                  );
                })}

                {!isMobile && (
                  <text
                    x={plotLeft + plotW / 2}
                    y={svgH - 6}
                    textAnchor="middle"
                    fontSize="11"
                    className="fill-ap-ink dark:fill-ap-chalk font-sans font-bold"
                  >
                    Effort Duration (Logarithmic Intervals: 5 sec → 2 hours)
                  </text>
                )}
              </svg>
            );
          })()}
        </div>
        );
        })()}

        {(() => {
          const anyIndoorRunCurve =
            curveDiscipline === 'Cycling' ||
            calibratedCurves.some((c) => c.runningIndoorPaceSecsKm > 0);
          const csPaceSecsKm = calibratedCurves[calibratedCurves.length - 2]?.runningOutdoorPaceSecsKm || 228;
          return (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[var(--mr-wb-hairline)] text-ap-muted dark:text-ap-muted-dark text-xs">
                <th className="py-2.5 px-4">Duration</th>
                <th className="py-2.5 px-4 text-right">
                  {Array.from(empiricalByDuration.values()).some(
                    (p) => (p.bestGapSecsPerKm ?? 0) > 0 || (p.bestWatts ?? 0) > 0
                  )
                    ? `Outdoor Peak ${envFilter === 'OUTDOOR' ? '(Active)' : ''}`
                    : `Modeled Outdoor (CS + D')`}
                </th>
                {anyIndoorRunCurve ? (
                  <>
                    <th className="py-2.5 px-4 text-right">
                      Indoor ({curveDiscipline === 'Cycling' ? 'Smart Trainer' : 'Treadmill'}){' '}
                      {envFilter === 'INDOOR' ? '(Active)' : ''}
                    </th>
                    <th className="py-2.5 px-4 text-right">Outdoor vs. Indoor Delta</th>
                  </>
                ) : (
                  <>
                    <th className="py-2.5 px-4 text-right">Per 400m Split</th>
                    <th className="py-2.5 px-4 text-right">% of Threshold</th>
                  </>
                )}
                <th className="py-2.5 px-4 text-right">Season All-Time Best</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--mr-wb-hairline)] font-mono tabular-nums">
              {calibratedCurves.map((pt) => {
                if (curveDiscipline === 'Cycling') {
                  const outWkg =
                    validWeightKg > 0 ? (pt.cyclingOutdoorWatts / validWeightKg).toFixed(2) : null;
                  const inWkg =
                    validWeightKg > 0 ? (pt.cyclingIndoorWatts / validWeightKg).toFixed(2) : null;
                  const bestWkg =
                    validWeightKg > 0
                      ? (pt.cyclingSeasonBestWatts / validWeightKg).toFixed(2)
                      : null;
                  const diffW = pt.cyclingOutdoorWatts - pt.cyclingIndoorWatts;
                  return (
                    <tr key={pt.durationLabel} className="hover:bg-[var(--mr-wb-inset)]/60">
                      <td className="py-3 px-4 font-bold text-ap-ink dark:text-ap-chalk">
                        {pt.durationLabel}
                      </td>
                      <td className="py-3 px-4 text-right text-ap-ink dark:text-ap-chalk font-semibold">
                        {pt.cyclingOutdoorWatts} W{outWkg ? ` (${outWkg} W/kg)` : ''}
                      </td>
                      <td className="py-3 px-4 text-right text-[#1E4D36] dark:text-[#34D399] font-semibold">
                        {pt.cyclingIndoorWatts} W{inWkg ? ` (${inWkg} W/kg)` : ''}
                      </td>
                      <td className="py-3 px-4 text-right text-ap-muted dark:text-ap-muted-dark">
                        {diffW >= 0 ? `+${diffW} W Outdoor` : `${Math.abs(diffW)} W Indoor`}
                      </td>
                      <td className="py-3 px-4 text-right text-ap-ink dark:text-ap-chalk font-semibold">
                        {pt.cyclingSeasonBestWatts} W{bestWkg ? ` (${bestWkg} W/kg)` : ''}
                      </td>
                    </tr>
                  );
                }

                const hasIndoorRun = pt.runningIndoorPaceSecsKm > 0;
                const rawDiffSecs = hasIndoorRun
                  ? pt.runningIndoorPaceSecsKm - pt.runningOutdoorPaceSecsKm
                  : 0;
                const diffSecs =
                  distanceUnit === 'mi' ? Math.round(rawDiffSecs * 1.609344) : rawDiffSecs;
                const per400Secs = Math.max(30, Math.round(pt.runningOutdoorPaceSecsKm * 0.4));
                const per400Label =
                  per400Secs >= 60
                    ? `${Math.floor(per400Secs / 60)}:${String(per400Secs % 60).padStart(2, '0')}`
                    : `${per400Secs}s`;
                const pctOfThreshold = Math.round(
                  (csPaceSecsKm / Math.max(90, pt.runningOutdoorPaceSecsKm)) * 100
                );
                return (
                  <tr key={pt.durationLabel} className="hover:bg-[var(--mr-wb-inset)]/60">
                    <td className="py-3 px-4 font-bold text-ap-ink dark:text-ap-chalk">
                      {pt.durationLabel}
                    </td>
                    <td className="py-3 px-4 text-right text-ap-ink dark:text-ap-chalk font-semibold">
                      {formatPace(pt.runningOutdoorPaceSecsKm, distanceUnit)}
                    </td>
                    {anyIndoorRunCurve ? (
                      <>
                        <td className="py-3 px-4 text-right text-[#1E4D36] dark:text-[#34D399] font-semibold">
                          {hasIndoorRun ? formatPace(pt.runningIndoorPaceSecsKm, distanceUnit) : '—'}
                        </td>
                        <td className="py-3 px-4 text-right text-ap-muted dark:text-ap-muted-dark">
                          {!hasIndoorRun
                            ? '—'
                            : diffSecs === 0
                              ? `Even (0s/${distanceUnit})`
                              : diffSecs > 0
                                ? `-${diffSecs}s/${distanceUnit} faster Outdoor`
                                : `${Math.abs(diffSecs)}s/${distanceUnit} faster Treadmill`}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-3 px-4 text-right text-ap-muted dark:text-ap-muted-dark">
                          {per400Label} /400m
                        </td>
                        <td className="py-3 px-4 text-right text-ap-muted dark:text-ap-muted-dark">
                          {pctOfThreshold}%
                        </td>
                      </>
                    )}
                    <td className="py-3 px-4 text-right text-ap-ink dark:text-ap-chalk font-semibold">
                      {formatPace(pt.runningSeasonBestPaceSecsKm, distanceUnit)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
          );
        })()}

        {/* Empirical 1Hz Peak Efforts & PR Provenance Ledger */}
        {empiricalSummary.points.some((p) =>
          curveDiscipline === 'Cycling' ? p.bestWatts != null : p.bestGapSecsPerKm != null
        ) && (
          <div className="pt-4 border-t border-[var(--mr-wb-hairline)] space-y-3">
            {isMobile ? (
              <button
                type="button"
                aria-expanded={labSplitsOpen}
                onClick={() => setLabSplitsOpen((v) => !v)}
                className="w-full min-h-[48px] flex items-center justify-between gap-2 text-left text-[13px] font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
              >
                <span>{labSplitsOpen ? 'Hide all-time best splits' : 'Lab tools · All-time best splits'}</span>
                {labSplitsOpen ? (
                  <ChevronUp className="w-4 h-4 shrink-0 text-ap-muted" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0 text-ap-muted" />
                )}
              </button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                    Empirical 1Hz Peak Efforts &amp; Workout PR Provenance
                  </h2>
                  <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                    Exact sliding-window bests scanned from local 1Hz telemetry streams and synced workouts. Click any source workout to inspect its stream.
                  </p>
                </div>
                <span className="ap-status-info px-2.5 py-0.5 rounded-full text-2xs font-mono font-semibold">
                  1s – 2h Prefix-Sum MMP
                </span>
              </div>
            )}

            {(!isMobile || labSplitsOpen) && (
            <div className="overflow-x-auto rounded-xl border border-[var(--mr-wb-hairline)]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--mr-wb-hairline)] text-ap-muted dark:text-ap-muted-dark">
                    <th className="py-2 px-3">Window</th>
                    <th className="py-2 px-3 text-right">Empirical 1Hz Best</th>
                    <th className="py-2 px-3 text-right">Modeled CP/CS Target</th>
                    <th className="py-2 px-3 text-right">Timestamp</th>
                    <th className="py-2 px-3">PR Provenance Workout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mr-wb-hairline)] font-mono tabular-nums">
                  {empiricalSummary.points
                    .filter((pt) => [1, 5, 15, 60, 300, 1200, 3600, 7200].includes(pt.durationSecs))
                    .map((pt) => {
                      const isCycling = curveDiscipline === 'Cycling';
                      const hasEmp = isCycling ? pt.bestWatts != null : pt.bestGapSecsPerKm != null;
                      if (!hasEmp && (isCycling ? !pt.modeledWatts : !pt.modeledGapSecsPerKm)) {
                        return null;
                      }
                      const srcId = isCycling ? pt.sourceActivityId : pt.paceSourceActivityId;
                      const srcName = isCycling ? pt.sourceActivityName : pt.paceSourceActivityName;
                      const srcDate = isCycling ? pt.sourceActivityDate : pt.paceSourceActivityDate;
                      const startOffset = isCycling
                        ? pt.startSecondOffset
                        : pt.paceStartSecondOffset;
                      const matchedAct = srcId ? activities.find((a) => a.id === srcId) : undefined;

                      return (
                        <tr
                          key={`emp-${pt.durationSecs}`}
                          className="hover:bg-[var(--mr-wb-inset)]/60"
                        >
                          <td className="py-2.5 px-3 font-bold text-ap-ink dark:text-ap-chalk">
                            {pt.label}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold ap-ink-sky">
                            {isCycling
                              ? pt.bestWatts != null
                                ? `${pt.bestWatts} W${validWeightKg > 0 ? ` (${(pt.bestWatts / validWeightKg).toFixed(2)} W/kg)` : ''}`
                                : '—'
                              : pt.bestGapSecsPerKm != null
                                ? `${formatPace(Math.round(pt.bestGapSecsPerKm), distanceUnit)} GAP`
                                : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right text-ap-muted dark:text-ap-muted-dark">
                            {isCycling
                              ? pt.modeledWatts != null
                                ? `${pt.modeledWatts} W`
                                : '—'
                              : pt.modeledGapSecsPerKm != null
                                ? formatPace(Math.round(pt.modeledGapSecsPerKm), distanceUnit)
                                : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right text-ap-muted dark:text-ap-muted-dark">
                            {startOffset != null && startOffset > 0
                              ? `@ ${formatStopwatch(startOffset)}`
                              : hasEmp
                                ? 'Full effort'
                                : '—'}
                          </td>
                          <td className="py-2.5 px-3 font-sans">
                            {matchedAct && onSelectActivity ? (
                              <button
                                type="button"
                                onClick={() => onSelectActivity(matchedAct)}
                                className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 text-xs ap-text-brand whitespace-nowrap max-w-[240px] overflow-hidden"
                              >
                                <span className="truncate block max-w-[170px]">{srcName}</span>
                                {srcDate && (
                                  <span className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
                                    ({srcDate.slice(5)})
                                  </span>
                                )}
                              </button>
                            ) : srcName ? (
                              <span className="text-ap-ink dark:text-ap-chalk">
                                {srcName} {srcDate ? `(${srcDate})` : ''}
                              </span>
                            ) : (
                              <span className="text-ap-muted dark:text-ap-muted-dark">Modeled baseline</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
            )}
          </div>
        )}
      </section>

      {/* 1B. Fatigue-Sliced Physiological Durability Engine */}
      {isMobile && !labDurabilityOpen ? (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setLabDurabilityOpen(true)}
          className="w-full min-h-[48px] px-4 py-3 border-y border-[#DDD8CC] dark:border-[#2A2F2D] flex items-center justify-between gap-2 text-left text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
        >
          <span>Lab tools · Late-run stamina</span>
          <ChevronDown className="w-4 h-4 shrink-0 text-[#57544D] dark:text-[#A39E93]" />
        </button>
      ) : (
      <section className="mr-open-surface p-5 space-y-4">
        {isMobile && (
          <button
            type="button"
            aria-expanded={true}
            onClick={() => setLabDurabilityOpen(false)}
            className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC] border-b border-[#DDD8CC] dark:border-[#2A2F2D] pb-2 cursor-pointer"
          >
            <span>Hide late-run stamina</span>
            <ChevronUp className="w-4 h-4 shrink-0 text-[#57544D] dark:text-[#A39E93]" />
          </button>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
              <span className="md:hidden">Late-run stamina</span>
              <span className="hidden md:inline">
                {curveDiscipline === 'Cycling'
                  ? 'Endurance Work Durability (0 → 40 kJ/kg Retention)'
                  : 'Endurance Pace Durability (0 → 2,000 kcal Retention)'}
              </span>
            </h2>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
              Measures how much of your fresh 5-minute and 20-minute output survives deep into long runs and races.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <span
              className={`px-2.5 py-1 rounded-full font-semibold ${
                durabilityReport.durabilityTier === 'PRO_TOUR_RESILIENT' ||
                durabilityReport.durabilityTier === 'WELL_CONDITIONED'
                  ? 'ap-status-prime'
                  : durabilityReport.durabilityTier === 'MODERATE_FADE'
                    ? 'ap-status-caution'
                    : 'ap-status-strained'
              }`}
            >
              {curveDiscipline === 'Running' &&
              durabilityReport.durabilityTier === 'PRO_TOUR_RESILIENT'
                ? 'Championship Resilient'
                : durabilityReport.durabilityTier
                    .toLowerCase()
                    .replace(/_/g, ' ')
                    .replace(/\b\w/g, (c) => c.toUpperCase())}{' '}
              · {durabilityReport.retentionAtDeepFatiguePct.toFixed(1)}% Retained
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk font-medium">
              -{durabilityReport.decaySlopePerUnitPct}% / bucket
            </span>
          </div>
        </div>

        {/* 5-Bucket Durability Retention Visual Bars */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          {durabilityReport.buckets.map((b) => {
            const barColor =
              b.retentionPct >= 95
                ? 'bg-emerald-500'
                : b.retentionPct >= 90
                  ? 'bg-blue-500'
                  : b.retentionPct >= 85
                    ? 'bg-amber-500'
                    : 'bg-rose-500';
            return (
              <div
                key={b.bucketIndex}
                className="rounded-xl bg-[var(--mr-wb-inset)] p-3 space-y-2 tabular-nums"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-ap-ink dark:text-ap-chalk">
                    {b.fatigueLabel}
                  </span>
                  <span className="font-bold ap-ink-emerald">
                    {b.retentionPct.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full ${barColor} transition-all`}
                    style={{ width: `${Math.max(25, Math.min(100, b.retentionPct))}%` }}
                  />
                </div>
                <div className="space-y-0.5 text-xs text-ap-muted dark:text-ap-muted-dark">
                  <div className="flex justify-between">
                    <span>20m Hold</span>
                    <strong className="text-ap-ink dark:text-ap-chalk">
                      {curveDiscipline === 'Cycling'
                        ? `${b.best20mWatts ?? 0}W`
                        : formatPace(b.best20mGapSecsPerKm ?? 250, distanceUnit)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>5m Peak</span>
                    <strong className="text-ap-ink dark:text-ap-chalk">
                      {curveDiscipline === 'Cycling'
                        ? `${b.best5mWatts ?? 0}W`
                        : formatPace(b.best5mGapSecsPerKm ?? 230, distanceUnit)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>HR Drift</span>
                    <span>+{b.heartRateDriftPct.toFixed(1)}%</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Limiter Attribution & Fueling Prescription */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-[var(--mr-wb-inset)] p-3.5 space-y-1">
            <div className="font-semibold text-ap-ink dark:text-ap-chalk">
              <span className="md:hidden">
                {durabilityReport.primaryLimiter === 'NEUROMUSCULAR_DECAY'
                  ? 'Legs faded slightly late'
                  : 'Late-run fade check'}
              </span>
              <span className="hidden md:inline">
                Late-Race Limiter · {durabilityReport.primaryLimiter.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="text-ap-muted dark:text-ap-muted-dark leading-relaxed">
              {durabilityReport.limiterExplanation}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--mr-wb-inset)] p-3.5 space-y-1">
            <div className="font-semibold text-ap-ink dark:text-ap-chalk">
              Fueling &amp; Durability Guidance
            </div>
            <p className="text-ap-muted dark:text-ap-muted-dark leading-relaxed">
              {durabilityReport.fuelingPrescription}
            </p>
          </div>
        </div>
      </section>
      )}

      {/* 2. Age-Graded Percentile Radar */}
      {athleteProfile && (
        isMobile && !labRadarOpen ? (
          <button
            type="button"
            data-testid="curves-lab-radar-toggle"
            aria-expanded={false}
            onClick={() => setLabRadarOpen(true)}
            className="w-full min-h-[48px] px-4 py-3 border-y border-[#DDD8CC] dark:border-[#2A2F2D] flex items-center justify-between gap-2 text-left text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
          >
            <span>Lab tools · Strengths profile</span>
            <ChevronDown className="w-4 h-4 shrink-0 text-[#57544D] dark:text-[#A39E93]" />
          </button>
        ) : (
        <WorkspaceErrorBoundary fallbackTitle="Performance Radar" restoreTab="curves">
          {isMobile && (
            <button
              type="button"
              aria-expanded={true}
              onClick={() => setLabRadarOpen(false)}
              className="w-full min-h-[44px] px-4 flex items-center justify-between gap-2 text-left text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
            >
              <span>Hide strengths profile</span>
              <ChevronUp className="w-4 h-4 shrink-0 text-[#57544D] dark:text-[#A39E93]" />
            </button>
          )}
          <Suspense
            fallback={
              <div className="h-64 mr-open-surface flex items-center justify-center text-xs text-ap-muted dark:text-ap-muted-dark">
                Loading Performance Radar…
              </div>
            }
          >
            <AthletePerformanceRadar
              selfName={athleteProfile.name || 'Athlete'}
              selfProfile={athleteProfile}
              selfWellnessDays={wellnessDays}
              selfActivities={activities}
              connectedAthletes={EMPTY_CONNECTED_ATHLETES}
              onOpenCoachWithPrompt={onOpenCoachWithPrompt}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
        )
      )}
    </div>
  );
};

export const PhysiologyView = React.memo(PhysiologyViewComponent);
