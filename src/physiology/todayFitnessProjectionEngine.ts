import type {
  PlannedWorkoutEvent,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types.ts';
import {
  BANISTER_ATL_DECAY,
  BANISTER_CTL_DECAY,
  shiftIsoDate,
} from './stravaLoadCalibration.ts';

export type FormZoneId = 'TRANSITION' | 'FRESH' | 'GREY' | 'OPTIMAL' | 'HIGH_RISK';
export type RampRateStatus = 'HIGH_RISK' | 'OPTIMAL' | 'STEADY' | 'TAPER' | 'DETRAINING';
export type DailyLoadTier = 'EASY' | 'TEMPO' | 'HARD' | 'PLANNED';

export interface FormZoneMeta {
  id: FormZoneId;
  label: string;
  shortLabel: string;
  rangeText: string;
}

export interface RampRateGuardrail {
  status: RampRateStatus;
  label: string;
  deltaText: string;
}

export interface TodayFitnessPoint {
  date: string;
  ctl: number;
  atl: number;
  tsb: number;
  dailyLoad: number;
  loadTier: DailyLoadTier;
  isProjected: boolean;
  isToday: boolean;
  isRaceDay: boolean;
  workoutTitle?: string;
  raceLabel?: string;
  hrvMs?: number;
  rhrBpm?: number;
}

export interface RaceDayForecast {
  title: string;
  dateIso: string;
  days: number;
  projectedCtl: number;
  projectedAtl: number;
  projectedTsb: number;
  formZone: FormZoneMeta;
}

export interface TodayFitnessProjectionSeries {
  points: TodayFitnessPoint[];
  todayIndex: number;
  raceIndex: number | null;
  minLoad: number;
  midLoad: number;
  maxLoad: number;
  maxDailyLoad: number;
  minTsb: number;
  maxTsb: number;
  hrvMin: number;
  hrvMax: number;
  hasHrvData: boolean;
  hasPlannedForecast: boolean;
  raceDayForecast: RaceDayForecast | null;
}

/**
 * Canonical 5-zone Intervals.icu Form (TSB = CTL - ATL) classification.
 * Shared across Today's chart, tooltips, and Race-Day forecasts so labels never diverge.
 */
export function getCanonicalFormZone(tsb: number): FormZoneMeta {
  if (tsb > 20) {
    return { id: 'TRANSITION', label: 'Transition', shortLabel: 'Transition', rangeText: '> +20' };
  }
  if (tsb >= 5) {
    return { id: 'FRESH', label: 'Fresh · Race Ready', shortLabel: 'Fresh', rangeText: '+5..+20' };
  }
  if (tsb >= -10) {
    return { id: 'GREY', label: 'Grey Zone', shortLabel: 'Grey', rangeText: '−10..+5' };
  }
  if (tsb >= -30) {
    return { id: 'OPTIMAL', label: 'Optimal Build', shortLabel: 'Optimal', rangeText: '−30..−10' };
  }
  return { id: 'HIGH_RISK', label: 'High Risk', shortLabel: 'High Risk', rangeText: '< −30' };
}

/**
 * 4-state physiological ramp-rate guardrail:
 * - > +7.0 CTL/wk: fast ramp / bone-stress risk
 * - +2.0..+6.0 (up to 7.0): optimal aerobic build
 * - -1.0..+1.9: steady / holding
 * - < -1.0: desirable taper when a race is <= 14d away, otherwise easing/detraining
 */
export function classifyRampRateGuardrail(
  ctlRamp7d: number,
  daysToRace: number | null = null
): RampRateGuardrail {
  const rounded = Number((Number.isFinite(ctlRamp7d) ? ctlRamp7d : 0).toFixed(1));
  const deltaText = `${rounded >= 0 ? '+' : ''}${rounded.toFixed(1)}/wk`;
  if (rounded > 7.0) {
    return { status: 'HIGH_RISK', label: 'Fast ramp', deltaText };
  }
  if (rounded >= 2.0) {
    return { status: 'OPTIMAL', label: 'Optimal build', deltaText };
  }
  if (rounded >= -1.0) {
    return { status: 'STEADY', label: 'Steady', deltaText };
  }
  if (daysToRace !== null && daysToRace >= 0 && daysToRace <= 14) {
    return { status: 'TAPER', label: 'Tapering', deltaText };
  }
  return { status: 'DETRAINING', label: 'Easing', deltaText };
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso.slice(0, 10)}T12:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function buildTodayFitnessProjectionSeries(params: {
  wellnessDays: UnifiedWellnessDay[];
  activities?: UnifiedActivity[];
  plannedEvents?: PlannedWorkoutEvent[];
  rangeDays: 42 | 90 | 180 | 365;
  forecastDays?: number;
  nextRace?: { title: string; dateIso: string; days: number } | null;
  anchorCtl?: number;
  anchorAtl?: number;
}): TodayFitnessProjectionSeries {
  const {
    wellnessDays,
    activities = [],
    plannedEvents = [],
    rangeDays,
    forecastDays = 14,
    nextRace = null,
    anchorCtl,
    anchorAtl,
  } = params;

  const sortedW = [...wellnessDays]
    .filter((d) => Boolean(d.date && d.date.length >= 10))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (sortedW.length === 0) {
    return {
      points: [],
      todayIndex: -1,
      raceIndex: null,
      minLoad: 0,
      midLoad: 25,
      maxLoad: 50,
      maxDailyLoad: 100,
      minTsb: -30,
      maxTsb: 25,
      hrvMin: 40,
      hrvMax: 80,
      hasHrvData: false,
      hasPlannedForecast: false,
      raceDayForecast: null,
    };
  }

  // Group historical activities by ISO date for daily load, workout name & race flags
  const actsByDate = new Map<
    string,
    { totalLoad: number; topLoad: number; topTitle: string; isRace: boolean; raceLabel?: string }
  >();
  for (const act of activities) {
    if (act.quickLog?.excludeFromMetrics) continue;
    const d = (act.startDateLocal || '').slice(0, 10);
    if (!d) continue;
    const load = Math.max(0, Number(act.trainingLoad || 0));
    const isRace = Boolean(act.officialRaceData || act.quickLog?.isRace);
    const cur = actsByDate.get(d) || { totalLoad: 0, topLoad: -1, topTitle: '', isRace: false };
    cur.totalLoad += load;
    if (load > cur.topLoad || (isRace && !cur.isRace)) {
      cur.topLoad = load;
      cur.topTitle = act.name || 'Workout';
    }
    if (isRace) {
      cur.isRace = true;
      cur.raceLabel = act.officialRaceData?.eventLabel || act.name;
    }
    actsByDate.set(d, cur);
  }

  // Group planned events by ISO date for forward Banister projection
  const plannedByDate = new Map<
    string,
    { totalLoad: number; topLoad: number; topTitle: string; isRace: boolean; raceLabel?: string }
  >();
  for (const ev of plannedEvents) {
    const d = (ev.date || '').slice(0, 10);
    if (!d) continue;
    const load = Math.max(0, Number(ev.plannedLoad || 0));
    const isRace = Boolean(
      ev.meetPriorityTier ||
        (nextRace?.dateIso && d === nextRace.dateIso.slice(0, 10)) ||
        /\b(race|marathon|half|5k|10k|meet|invitational|championship)\b/i.test(ev.name || '')
    );
    const cur = plannedByDate.get(d) || { totalLoad: 0, topLoad: -1, topTitle: '', isRace: false };
    cur.totalLoad += load;
    if (load > cur.topLoad) {
      cur.topLoad = load;
      cur.topTitle = ev.name || 'Planned workout';
    }
    if (isRace) {
      cur.isRace = true;
      cur.raceLabel = ev.name;
    }
    plannedByDate.set(d, cur);
  }

  // Build historical slice
  const rawHist = sortedW.slice(-Math.min(sortedW.length, rangeDays));
  const lastHist = rawHist[rawHist.length - 1];
  const todayIso = lastHist.date.slice(0, 10);

  let histPoints: TodayFitnessPoint[] = rawHist.map((wd, idx) => {
    const iso = wd.date.slice(0, 10);
    const isLast = idx === rawHist.length - 1;
    const cRaw = isLast && typeof anchorCtl === 'number' && Number.isFinite(anchorCtl) ? anchorCtl : wd.ctl ?? 0;
    const aRaw = isLast && typeof anchorAtl === 'number' && Number.isFinite(anchorAtl) ? anchorAtl : wd.atl ?? 0;
    const c = Number(cRaw.toFixed(1));
    const a = Number(aRaw.toFixed(1));
    const tsb = Number((c - a).toFixed(1));
    const agg = actsByDate.get(iso);
    const dailyLoad = Math.round(agg?.totalLoad || wd.dailyLoad || 0);
    const loadTier: DailyLoadTier =
      agg?.isRace || dailyLoad >= 85
        ? 'HARD'
        : dailyLoad >= 50
          ? 'TEMPO'
          : 'EASY';
    return {
      date: iso,
      ctl: c,
      atl: a,
      tsb,
      dailyLoad,
      loadTier,
      isProjected: false,
      isToday: isLast,
      isRaceDay: Boolean(agg?.isRace),
      workoutTitle: agg?.topTitle || undefined,
      raceLabel: agg?.raceLabel,
      hrvMs: wd.hrvRMSSD && wd.hrvRMSSD > 0 ? Math.round(wd.hrvRMSSD) : undefined,
      rhrBpm: wd.restingHR && wd.restingHR > 0 ? Math.round(wd.restingHR) : undefined,
    };
  });

  // Downsample long 1Y histories cleanly while keeping race days and today exact
  if (histPoints.length > 120) {
    const keep: TodayFitnessPoint[] = [];
    const maxHist = 110;
    const stride = (histPoints.length - 1) / (maxHist - 1);
    const idxSet = new Set<number>([0, histPoints.length - 1]);
    for (let i = 0; i < maxHist; i++) {
      idxSet.add(Math.min(histPoints.length - 1, Math.round(i * stride)));
    }
    histPoints.forEach((p, idx) => {
      if (idxSet.has(idx) || p.isRaceDay || p.isToday) keep.push(p);
    });
    histPoints = keep;
  }

  // Forward Banister EWMA projection over plannedEvents
  const raceIso = nextRace?.dateIso ? nextRace.dateIso.slice(0, 10) : null;
  const raceDaysFromAnchor = raceIso ? daysBetweenIso(todayIso, raceIso) : null;
  const effectiveForecastDays = Math.max(
    0,
    Math.min(
      21,
      raceDaysFromAnchor !== null && raceDaysFromAnchor > 0 && raceDaysFromAnchor <= 20
        ? Math.max(forecastDays, raceDaysFromAnchor + 1)
        : forecastDays
    )
  );

  const projectedPoints: TodayFitnessPoint[] = [];
  let curCtl = histPoints[histPoints.length - 1].ctl;
  let curAtl = histPoints[histPoints.length - 1].atl;
  let hasPlannedForecast = false;

  const loopHorizon =
    raceDaysFromAnchor !== null && raceDaysFromAnchor > 0 && raceDaysFromAnchor <= 28
      ? Math.max(effectiveForecastDays, raceDaysFromAnchor)
      : effectiveForecastDays;

  let raceDayForecast: RaceDayForecast | null = null;
  if (nextRace && raceDaysFromAnchor === 0) {
    const c = Number(curCtl.toFixed(1));
    const a = Number(curAtl.toFixed(1));
    const t = Number((c - a).toFixed(1));
    raceDayForecast = {
      title: nextRace.title,
      dateIso: raceIso || todayIso,
      days: 0,
      projectedCtl: c,
      projectedAtl: a,
      projectedTsb: t,
      formZone: getCanonicalFormZone(t),
    };
  }

  const futureHasAnyPlannedWork = (() => {
    for (let d = 1; d <= loopHorizon; d++) {
      const iso = shiftIsoDate(todayIso, d);
      if ((plannedByDate.get(iso)?.totalLoad || 0) > 0) return true;
    }
    return false;
  })();

  if (futureHasAnyPlannedWork || (raceDaysFromAnchor !== null && raceDaysFromAnchor > 0 && raceDaysFromAnchor <= 28)) {
    for (let d = 1; d <= loopHorizon; d++) {
      const iso = shiftIsoDate(todayIso, d);
      const plan = plannedByDate.get(iso);
      const dailyLoad = Math.round(plan?.totalLoad || 0);
      if (dailyLoad > 0) hasPlannedForecast = true;
      curCtl = curCtl * BANISTER_CTL_DECAY + dailyLoad * (1 - BANISTER_CTL_DECAY);
      curAtl = curAtl * BANISTER_ATL_DECAY + dailyLoad * (1 - BANISTER_ATL_DECAY);
      const c = Number(curCtl.toFixed(1));
      const a = Number(curAtl.toFixed(1));
      const tsb = Number((c - a).toFixed(1));
      const isTargetRace = Boolean(raceIso && iso === raceIso);

      if (isTargetRace && nextRace) {
        raceDayForecast = {
          title: nextRace.title,
          dateIso: iso,
          days: d,
          projectedCtl: c,
          projectedAtl: a,
          projectedTsb: tsb,
          formZone: getCanonicalFormZone(tsb),
        };
      }

      if (d <= effectiveForecastDays) {
        projectedPoints.push({
          date: iso,
          ctl: c,
          atl: a,
          tsb,
          dailyLoad,
          loadTier: 'PLANNED',
          isProjected: true,
          isToday: false,
          isRaceDay: Boolean(isTargetRace || plan?.isRace),
          workoutTitle: plan?.topTitle || (dailyLoad === 0 ? 'Planned rest / taper' : undefined),
          raceLabel: isTargetRace ? nextRace?.title : plan?.raceLabel,
        });
      }
    }
  }

  const points = [...histPoints, ...projectedPoints];
  const todayIndex = histPoints.length - 1;
  let raceIndex: number | null = null;
  if (raceIso) {
    const found = points.findIndex((p) => p.date === raceIso);
    if (found >= todayIndex) raceIndex = found;
  }

  // Tight auto-scaled Load Y-axis (no wasted 10..70 dead band for a 40.5 CTL athlete!)
  const loadVals = points.flatMap((p) => [p.ctl, p.atl]);
  const rawMin = Math.min(...loadVals);
  const rawMax = Math.max(...loadVals);
  const pad = Math.max(3, (rawMax - rawMin) * 0.14);
  const minLoad = Math.max(0, Math.floor((rawMin - pad) / 5) * 5);
  const maxLoad = Math.max(minLoad + 15, Math.ceil((rawMax + pad) / 5) * 5);
  const midLoad = Math.round((minLoad + maxLoad) / 2);

  const maxDailyLoad = Math.max(80, ...points.map((p) => p.dailyLoad));

  // Form / TSB Y-axis spans canonical 5 zones cleanly
  const tsbVals = points.map((p) => p.tsb);
  const rawMinTsb = Math.min(...tsbVals);
  const rawMaxTsb = Math.max(...tsbVals);
  const minTsb = rawMinTsb < -30 ? Math.floor((rawMinTsb - 4) / 5) * 5 : -30;
  const maxTsb = Math.max(25, Math.ceil((rawMaxTsb + 4) / 5) * 5);

  const hrvVals = histPoints
    .map((p) => p.hrvMs)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const hasHrvData = hrvVals.length >= 3;
  const hrvMin = hasHrvData ? Math.max(15, Math.min(...hrvVals) - 6) : 40;
  const hrvMax = hasHrvData ? Math.max(...hrvVals) + 6 : 80;

  return {
    points,
    todayIndex,
    raceIndex,
    minLoad,
    midLoad,
    maxLoad,
    maxDailyLoad,
    minTsb,
    maxTsb,
    hrvMin,
    hrvMax,
    hasHrvData,
    hasPlannedForecast,
    raceDayForecast,
  };
}
