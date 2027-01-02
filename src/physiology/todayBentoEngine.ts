import type {
  AthleteGearItem,
  AthleteProfile,
  DistanceUnit,
  PlannedWorkoutEvent,
  SportCategory,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types.ts';
import { computeAthleteRacePredictions } from './athleteRacePredictorEngine.ts';
import { shiftIsoDate } from './stravaLoadCalibration.ts';

export type BentoSportFilter = 'ALL' | 'Running' | 'Cycling';

export interface BentoWeekBucket {
  weekStartIso: string;
  monthLabel: string;
  timeSecs: number;
  distanceMeters: number;
  elevGainMeters: number;
  loadTss: number;
  sessionCount: number;
  isCurrentWeek: boolean;
}

export interface BentoTrainingLogDay {
  dayLetter: 'M' | 'T' | 'W' | 'R' | 'F' | 'S';
  displayLetter: 'M' | 'T' | 'W' | 'F' | 'S';
  dateIso: string;
  isToday: boolean;
  isFuture: boolean;
  totalDurationSecs: number;
  totalDistanceMeters: number;
  totalLoad: number;
  sessionCount: number;
  topActivityId: string | null;
  topActivityName: string | null;
  tone: 'none' | 'easy' | 'tempo' | 'hard' | 'bike';
  radiusPx: number;
}

export interface BentoEffortPoint {
  dayLetter: string;
  dateIso: string;
  cumLoad: number | null;
  lastWeekCumLoad: number;
  bandLow: number;
  bandHigh: number;
  isFuture: boolean;
  isToday: boolean;
}

export interface BentoZoneBar {
  code: 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5';
  label: string;
  pct: number;
  mins: number;
  color: string;
  darkColor: string;
}

export interface BentoBestEffortMedal {
  id: string;
  label: string;
  time: string;
  isOfficial: boolean;
  subtitle: string;
  rankLabel: string;
  activityId: string | null;
}

export interface BentoShoeHealth {
  gearId: string;
  name: string;
  usedMeters: number;
  maxMeters: number;
  usedLabel: string;
  maxLabel: string;
  pct: number;
  isWarning: boolean;
}

export interface TodayBentoSnapshot {
  sportFilter: BentoSportFilter;
  availableSports: Array<{ id: BentoSportFilter; label: string }>;
  thisWeek: {
    timeSecs: number;
    distanceMeters: number;
    elevGainMeters: number;
    loadTss: number;
    sessionCount: number;
    timeLabel: string;
    distanceLabel: string;
    elevLabel: string;
    past12Weeks: BentoWeekBucket[];
    projectedNextWeek: {
      timeSecs: number;
      distanceMeters: number;
      loadTss: number;
    };
  };
  trainingLog: {
    thisWeekDays: BentoTrainingLogDay[];
    lastWeekDays: BentoTrainingLogDay[];
    thisWeekDurationLabel: string;
    lastWeekDurationLabel: string;
  };
  weeklyEffort: {
    thisWeekTotal: number;
    lastWeekTotal: number;
    corridorLow: number;
    corridorHigh: number;
    status: 'IN_RANGE' | 'BUILDING' | 'HIGH' | 'LIGHT';
    statusLabel: string;
    dailySeries: BentoEffortPoint[];
  };
  consistency: {
    streakWeeks: number;
    sessionsPerWeek4w: number;
    activeDaysThisWeek: number;
  };
  weeklyGoal: {
    currentMeters: number;
    targetMeters: number;
    pct: number;
    currentLabel: string;
    targetLabel: string;
  };
  trainingZones: {
    dominantLabel: string;
    dominantPct: number;
    deltaVsPrior30dPct: number;
    bars: BentoZoneBar[];
    totalMins: number;
  };
  raceOutlook: {
    primaryLabel: string;
    primaryTime: string;
    delta90dSecs: number;
    deltaLabel: string;
    vdot: number;
    fiveK: string;
    tenK: string;
    half: string;
    sparklinePoints: Array<{ label: string; secs: number }>;
  };
  bestEfforts: BentoBestEffortMedal[];
  primaryShoe: BentoShoeHealth | null;
}

export interface TodayBentoInput {
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents?: PlannedWorkoutEvent[];
  athleteProfile?: AthleteProfile | null;
  gearItems?: AthleteGearItem[];
  distanceUnit: DistanceUnit;
  sportFilter?: BentoSportFilter;
  todayIso?: string;
}

const MILE_M = 1609.344;
const KM_M = 1000;
const MONTH_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DISPLAY_DAY_LETTERS: Array<'M' | 'T' | 'W' | 'F' | 'S'> = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const FULL_DAY_CODES: Array<'M' | 'T' | 'W' | 'R' | 'F' | 'S'> = ['M', 'T', 'W', 'R', 'F', 'S', 'S'];

const ZONE_META: Array<{ code: 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5'; label: string; color: string; darkColor: string }> = [
  { code: 'Z1', label: 'Recovery', color: '#8A8477', darkColor: '#9CA3AF' },
  { code: 'Z2', label: 'Easy', color: '#1E4D36', darkColor: '#4ADE80' },
  { code: 'Z3', label: 'Tempo', color: '#D97706', darkColor: '#FBBF24' },
  { code: 'Z4', label: 'Threshold', color: '#B83A24', darkColor: '#F07A65' },
  { code: 'Z5', label: 'VO2+', color: '#7F1D1D', darkColor: '#FB7185' },
];

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Returns Monday (YYYY-MM-DD) for the ISO week containing `isoDate`. */
export function getMondayIso(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  return shiftIsoDate(isoDate.slice(0, 10), offset);
}

function formatDurationCompact(secs: number): string {
  const safe = Math.max(0, Math.round(secs));
  const h = Math.floor(safe / 3600);
  const m = Math.round((safe % 3600) / 60);
  if (h <= 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatDistanceValue(meters: number, unit: DistanceUnit, decimals = 1): string {
  const val = unit === 'mi' ? meters / MILE_M : meters / KM_M;
  return `${val.toFixed(val >= 100 ? 0 : decimals)} ${unit}`;
}

function formatElevValue(meters: number, unit: DistanceUnit): string {
  if (unit === 'mi') {
    const ft = Math.round(Math.max(0, meters) * 3.28084);
    return `${ft.toLocaleString('en-US')} ft`;
  }
  return `${Math.round(Math.max(0, meters)).toLocaleString('en-US')} m`;
}

function formatEffortClock(secs: number): string {
  const safe = Math.max(0, secs);
  if (safe < 60) return `${safe.toFixed(1)}s`;
  const rounded = Math.round(safe);
  const h = Math.floor(rounded / 3600);
  const m = Math.floor((rounded % 3600) / 60);
  const s = rounded % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function activityDateIso(a: UnifiedActivity): string {
  return (a.startDateLocal || '').slice(0, 10);
}

function activityDuration(a: UnifiedActivity): number {
  return Math.max(0, Number(a.movingTimeSecs || 0));
}

function activityDistance(a: UnifiedActivity): number {
  return Math.max(0, Number(a.distanceMeters || 0));
}

function activityLoad(a: UnifiedActivity): number {
  const explicit = Number(a.trainingLoad || 0);
  if (explicit > 0) return explicit;
  const hrs = activityDuration(a) / 3600;
  return hrs > 0 ? Math.round(hrs * 52) : 0;
}

function matchesSportFilter(sport: SportCategory | undefined, filter: BentoSportFilter): boolean {
  if (filter === 'ALL') return true;
  return sport === filter;
}

function classifyActivityTone(a: UnifiedActivity): 'easy' | 'tempo' | 'hard' | 'bike' {
  if (a.sportCategory === 'Cycling') return 'bike';
  const name = (a.name || '').toLowerCase();
  const isHard =
    isOfficialAct(a) ||
    Boolean(a.isCompetitionDay) ||
    /\b(race|interval|vo2|track|5k|10k|mile|1500|800|sprint|repeat|hill)\b/.test(name) ||
    (Number(a.intensityFactor || 0) >= 0.94);
  if (isHard) return 'hard';
  const isTempo =
    /\b(tempo|threshold|lt2|progression|steady|marathon pace|mp)\b/.test(name) ||
    (Number(a.intensityFactor || 0) >= 0.84);
  if (isTempo) return 'tempo';
  return 'easy';
}

function tonePriority(tone: 'none' | 'easy' | 'tempo' | 'hard' | 'bike'): number {
  if (tone === 'hard') return 4;
  if (tone === 'tempo') return 3;
  if (tone === 'easy') return 2;
  if (tone === 'bike') return 1;
  return 0;
}

function computeNormalized5ZoneShares(acts: UnifiedActivity[]): { secs: number[]; totalSecs: number } {
  const raw = [0, 0, 0, 0, 0];
  let total = 0;

  for (const a of acts) {
    const arr = a.zoneSecs?.hr || a.zoneSecs?.pace || a.zoneSecs?.power;
    if (Array.isArray(arr) && arr.some((s) => s > 0)) {
      raw[0] += Math.max(0, Number(arr[0] || 0));
      raw[1] += Math.max(0, Number(arr[1] || 0));
      raw[2] += Math.max(0, Number(arr[2] || 0));
      raw[3] += Math.max(0, Number(arr[3] || 0));
      raw[4] += Math.max(0, Number(arr[4] || 0)) + Math.max(0, Number(arr[5] || 0));
      continue;
    }
    const dur = activityDuration(a);
    if (dur <= 0) continue;
    const tone = classifyActivityTone(a);
    if (tone === 'hard') {
      raw[0] += dur * 0.12;
      raw[1] += dur * 0.34;
      raw[2] += dur * 0.14;
      raw[3] += dur * 0.18;
      raw[4] += dur * 0.22;
    } else if (tone === 'tempo') {
      raw[0] += dur * 0.10;
      raw[1] += dur * 0.38;
      raw[2] += dur * 0.22;
      raw[3] += dur * 0.26;
      raw[4] += dur * 0.04;
    } else {
      raw[0] += dur * 0.22;
      raw[1] += dur * 0.64;
      raw[2] += dur * 0.11;
      raw[3] += dur * 0.03;
    }
  }

  for (const v of raw) total += v;
  return { secs: raw, totalSecs: total };
}

function largestRemainderPercents(values: number[]): number[] {
  const sum = values.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) return [0, 100, 0, 0, 0];
  const exact = values.map((v) => (v / sum) * 100);
  const floors = exact.map((e) => Math.floor(e));
  let rem = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, frac: e - Math.floor(e) }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < order.length && rem > 0; k++) {
    floors[order[k].i] += 1;
    rem -= 1;
  }
  return floors;
}

function isOfficialAct(a: UnifiedActivity): boolean {
  if (a.officialRaceData && a.officialRaceData.fatTimeSecs > 0) return true;
  if (a.isCompetitionDay) return true;
  const badges = a.sourceBadges || [];
  return badges.some(
    (b) =>
      b === 'Athletic.net' ||
      b === 'TFRRS' ||
      b === 'MileSplit' ||
      b === 'RunSignup' ||
      b === 'Official FAT'
  );
}

/**
 * Pure, zero-DOM Bento command-center snapshot engine for MeetReady Today.
 * Supports sport filtering across ALL / Running / Cycling and Node 22 native TS ESM imports.
 */
export function buildTodayBentoSnapshot(input: TodayBentoInput): TodayBentoSnapshot {
  const {
    activities,
    wellnessDays,
    plannedEvents = [],
    athleteProfile,
    gearItems = [],
    distanceUnit,
    sportFilter = 'ALL',
  } = input;

  const todayIso = (input.todayIso || getLocalTodayIso()).slice(0, 10);
  const curMonday = getMondayIso(todayIso);
  const lastMonday = shiftIsoDate(curMonday, -7);

  // Determine available sport chips from ALL athlete activities
  const hasRunning = activities.some((a) => a.sportCategory === 'Running');
  const hasCycling = activities.some((a) => a.sportCategory === 'Cycling');
  const availableSports: Array<{ id: BentoSportFilter; label: string }> = [
    { id: 'ALL', label: 'All Sports' },
  ];
  if (hasRunning || !hasCycling) availableSports.push({ id: 'Running', label: 'Run' });
  if (hasCycling) availableSports.push({ id: 'Cycling', label: 'Ride' });

  const scoped = activities.filter((a) => matchesSportFilter(a.sportCategory, sportFilter));
  const scopedPlanned = plannedEvents.filter((e) =>
    matchesSportFilter(e.sportCategory, sportFilter)
  );

  // Group scoped activities by Monday ISO
  const byWeek = new Map<string, UnifiedActivity[]>();
  const byDay = new Map<string, UnifiedActivity[]>();
  for (const a of scoped) {
    const dIso = activityDateIso(a);
    if (!dIso || dIso.length < 10) continue;
    const wk = getMondayIso(dIso);
    let wArr = byWeek.get(wk);
    if (!wArr) {
      wArr = [];
      byWeek.set(wk, wArr);
    }
    wArr.push(a);

    let dArr = byDay.get(dIso);
    if (!dArr) {
      dArr = [];
      byDay.set(dIso, dArr);
    }
    dArr.push(a);
  }

  // 1. This Week + Past 12 Weeks
  const past12Weeks: BentoWeekBucket[] = [];
  for (let i = 11; i >= 0; i--) {
    const wkStart = shiftIsoDate(curMonday, -7 * i);
    const list = byWeek.get(wkStart) || [];
    let timeSecs = 0;
    let distanceMeters = 0;
    let elevGainMeters = 0;
    let loadTss = 0;
    for (const a of list) {
      timeSecs += activityDuration(a);
      distanceMeters += activityDistance(a);
      elevGainMeters += Math.max(0, Number(a.elevationGainMeters || 0));
      loadTss += activityLoad(a);
    }
    const monthNum = Math.max(1, Math.min(12, Number(wkStart.slice(5, 7)) || 1));
    past12Weeks.push({
      weekStartIso: wkStart,
      monthLabel: MONTH_SHORT[monthNum - 1],
      timeSecs: Math.round(timeSecs),
      distanceMeters: Math.round(distanceMeters),
      elevGainMeters: Math.round(elevGainMeters),
      loadTss: Math.round(loadTss),
      sessionCount: list.length,
      isCurrentWeek: i === 0,
    });
  }

  const curBucket = past12Weeks[past12Weeks.length - 1];
  const nextWeekStart = shiftIsoDate(curMonday, 7);
  const nextWeekEnd = shiftIsoDate(curMonday, 13);
  let projTime = 0;
  let projDist = 0;
  let projLoad = 0;
  for (const ev of scopedPlanned) {
    const d = (ev.date || '').slice(0, 10);
    if (d >= nextWeekStart && d <= nextWeekEnd) {
      projTime += Math.max(0, Number(ev.plannedDurationSecs || 0));
      projLoad += Math.max(0, Number(ev.plannedLoad || 0));
    }
  }
  // If no explicit next-week planned distance, approximate from planned duration
  if (projDist <= 0 && projTime > 0 && sportFilter !== 'Cycling') {
    projDist = Math.round((projTime / 60) * 195); // ~8:15/mi easy-average projection
  }

  // 2. Training Log 2-week M-S proportional bubble matrix
  const buildWeekDays = (mondayIso: string): { days: BentoTrainingLogDay[]; totalSecs: number } => {
    const rawDays: Array<{
      i: number;
      dateIso: string;
      acts: UnifiedActivity[];
      totalSecs: number;
      totalDist: number;
      totalLoad: number;
    }> = [];
    let totalWeekSecs = 0;
    for (let i = 0; i < 7; i++) {
      const dateIso = shiftIsoDate(mondayIso, i);
      const acts = byDay.get(dateIso) || [];
      let totalSecs = 0;
      let totalDist = 0;
      let totalLoad = 0;
      for (const a of acts) {
        totalSecs += activityDuration(a);
        totalDist += activityDistance(a);
        totalLoad += activityLoad(a);
      }
      totalWeekSecs += totalSecs;
      rawDays.push({ i, dateIso, acts, totalSecs, totalDist, totalLoad });
    }
    return {
      totalSecs: totalWeekSecs,
      days: rawDays.map((d) => {
        let top: UnifiedActivity | null = null;
        let topTone: 'none' | 'easy' | 'tempo' | 'hard' | 'bike' = 'none';
        for (const a of d.acts) {
          const t = classifyActivityTone(a);
          if (!top || tonePriority(t) > tonePriority(topTone)) {
            top = a;
            topTone = t;
          } else if (tonePriority(t) === tonePriority(topTone) && activityDuration(a) > activityDuration(top)) {
            top = a;
          }
        }
        return {
          dayLetter: FULL_DAY_CODES[d.i],
          displayLetter: DISPLAY_DAY_LETTERS[d.i],
          dateIso: d.dateIso,
          isToday: d.dateIso === todayIso,
          isFuture: d.dateIso > todayIso,
          totalDurationSecs: Math.round(d.totalSecs),
          totalDistanceMeters: Math.round(d.totalDist),
          totalLoad: Math.round(d.totalLoad),
          sessionCount: d.acts.length,
          topActivityId: top?.id || null,
          topActivityName: top?.name || null,
          tone: topTone,
          radiusPx: 0,
        };
      }),
    };
  };

  const thisWkLog = buildWeekDays(curMonday);
  const lastWkLog = buildWeekDays(lastMonday);
  const maxDayDur = Math.max(
    1800,
    ...thisWkLog.days.map((d) => d.totalDurationSecs),
    ...lastWkLog.days.map((d) => d.totalDurationSecs)
  );
  const assignRadii = (days: BentoTrainingLogDay[]) => {
    for (const d of days) {
      if (d.sessionCount === 0 || d.totalDurationSecs <= 0) {
        d.radiusPx = 0;
      } else {
        const frac = Math.sqrt(Math.min(1, d.totalDurationSecs / maxDayDur));
        d.radiusPx = Math.round((4.2 + frac * 6.4) * 10) / 10;
      }
    }
  };
  assignRadii(thisWkLog.days);
  assignRadii(lastWkLog.days);

  // 3. Weekly Effort Corridor (cumulative Mon..Sun TSS vs 4-week rolling sweet spot)
  const prior4Weeks = past12Weeks.slice(7, 11);
  const prior4NonZero = prior4Weeks.map((w) => w.loadTss).filter((l) => l > 0);
  const avg4wLoad =
    prior4NonZero.length > 0
      ? prior4NonZero.reduce((a, b) => a + b, 0) / prior4NonZero.length
      : Math.max(100, curBucket.loadTss);
  const corridorLow = Math.max(60, Math.round(avg4wLoad * 0.8));
  const corridorHigh = Math.max(120, Math.round(avg4wLoad * 1.2));

  let curCum = 0;
  let lastCum = 0;
  const dailySeries: BentoEffortPoint[] = [];
  for (let i = 0; i < 7; i++) {
    const td = thisWkLog.days[i];
    const ld = lastWkLog.days[i];
    lastCum += ld.totalLoad;
    if (!td.isFuture) curCum += td.totalLoad;
    const progressFrac = (i + 1) / 7;
    dailySeries.push({
      dayLetter: DISPLAY_DAY_LETTERS[i],
      dateIso: td.dateIso,
      cumLoad: td.isFuture ? null : Math.round(curCum),
      lastWeekCumLoad: Math.round(lastCum),
      bandLow: Math.round(corridorLow * progressFrac),
      bandHigh: Math.round(corridorHigh * progressFrac),
      isFuture: td.isFuture,
      isToday: td.isToday,
    });
  }

  const dayIndex = Math.max(1, thisWkLog.days.filter((d) => !d.isFuture).length);
  const proRatedLow = Math.round(corridorLow * (dayIndex / 7));
  const proRatedHigh = Math.round(corridorHigh * (dayIndex / 7));
  const thisWeekTotal = Math.round(curCum);
  let effortStatus: 'IN_RANGE' | 'BUILDING' | 'HIGH' | 'LIGHT' = 'IN_RANGE';
  let effortStatusLabel = 'In range';
  if (thisWeekTotal > corridorHigh || (dayIndex >= 3 && thisWeekTotal > proRatedHigh * 1.28)) {
    effortStatus = 'HIGH';
    effortStatusLabel = 'Above range';
  } else if (thisWeekTotal < proRatedLow * 0.65 && dayIndex >= 3) {
    effortStatus = 'LIGHT';
    effortStatusLabel = 'Light week';
  } else if (thisWeekTotal < proRatedLow) {
    effortStatus = 'BUILDING';
    effortStatusLabel = 'Building';
  }

  // 4. Consistency Streak & Sessions/Week
  let streakWeeks = 0;
  for (let i = 0; i < 104; i++) {
    const wk = shiftIsoDate(curMonday, -7 * i);
    const hasSession = (byWeek.get(wk)?.length || 0) > 0;
    if (hasSession) {
      streakWeeks += 1;
    } else if (i === 0) {
      // Allow current week still in progress without breaking streak
      continue;
    } else {
      break;
    }
  }
  const sessions4w = past12Weeks.slice(8, 12).reduce((sum, w) => sum + w.sessionCount, 0);
  const sessionsPerWeek4w = Number((sessions4w / 4).toFixed(1));
  const activeDaysThisWeek = thisWkLog.days.filter((d) => d.sessionCount > 0).length;

  // 5. Weekly Distance Goal
  const rolling4wDist = prior4Weeks.map((w) => w.distanceMeters).filter((m) => m > 0);
  const avg4wMeters =
    rolling4wDist.length > 0 ? rolling4wDist.reduce((a, b) => a + b, 0) / rolling4wDist.length : 0;
  const profileTargetMeters = Number((athleteProfile as { weeklyTargetKm?: number } | null)?.weeklyTargetKm || 0) * KM_M;
  const stepMeters = distanceUnit === 'mi' ? 5 * MILE_M : 5 * KM_M;
  const rawTarget =
    profileTargetMeters > 0
      ? profileTargetMeters
      : avg4wMeters > 0
        ? avg4wMeters * 1.05
        : distanceUnit === 'mi'
          ? 25 * MILE_M
          : 40 * KM_M;
  const targetMeters = Math.max(
    stepMeters,
    Math.round(rawTarget / stepMeters) * stepMeters
  );
  const goalPct = targetMeters > 0 ? Math.min(199, Math.round((curBucket.distanceMeters / targetMeters) * 100)) : 0;

  // 6. Training Zones (30-day rolling vs prior 30 days)
  const cutoff30 = shiftIsoDate(todayIso, -30);
  const cutoff60 = shiftIsoDate(todayIso, -60);
  const acts30 = scoped.filter((a) => {
    const d = activityDateIso(a);
    return d >= cutoff30 && d <= todayIso;
  });
  const actsPrior30 = scoped.filter((a) => {
    const d = activityDateIso(a);
    return d >= cutoff60 && d < cutoff30;
  });
  const zNow = computeNormalized5ZoneShares(acts30);
  const zPrior = computeNormalized5ZoneShares(actsPrior30);
  const pctsNow = largestRemainderPercents(zNow.secs);
  const pctsPrior = largestRemainderPercents(zPrior.secs);

  const easyNow = pctsNow[0] + pctsNow[1];
  const easyPrior = pctsPrior[0] + pctsPrior[1];
  const modNow = pctsNow[2] + pctsNow[3];
  const hardNow = pctsNow[4];
  let dominantLabel = 'Easy';
  let dominantPct = easyNow;
  let deltaVsPrior30dPct = zPrior.totalSecs > 0 ? easyNow - easyPrior : 0;
  if (modNow > easyNow && modNow >= hardNow) {
    dominantLabel = 'Steady';
    dominantPct = modNow;
    deltaVsPrior30dPct = zPrior.totalSecs > 0 ? modNow - (pctsPrior[2] + pctsPrior[3]) : 0;
  } else if (hardNow > easyNow && hardNow > modNow) {
    dominantLabel = 'Hard';
    dominantPct = hardNow;
    deltaVsPrior30dPct = zPrior.totalSecs > 0 ? hardNow - pctsPrior[4] : 0;
  }

  const zoneBars: BentoZoneBar[] = ZONE_META.map((m, i) => ({
    code: m.code,
    label: m.label,
    pct: pctsNow[i],
    mins: Math.round(zNow.secs[i] / 60),
    color: m.color,
    darkColor: m.darkColor,
  }));

  // 7. Race Outlook (VDOT + sparkline trend)
  const raceReport = computeAthleteRacePredictions({
    activities,
    athleteProfile,
    wellnessDays,
  });
  const fiveKEntry = raceReport.predictions.find((p) => p.id === '5k');
  const tenKEntry = raceReport.predictions.find((p) => p.id === '10k');
  const halfEntry = raceReport.predictions.find((p) => p.id === 'half');
  const primaryEntry = halfEntry || fiveKEntry || raceReport.predictions[0];
  const primarySecs = primaryEntry?.predictedSecs || 0;

  // Estimate 90d improvement from CTL trend in wellnessDays (bounded honestly)
  const recentCtl = Number(wellnessDays[wellnessDays.length - 1]?.ctl || 0);
  const olderWellness =
    wellnessDays.length >= 20
      ? wellnessDays[Math.max(0, wellnessDays.length - 90)]
      : wellnessDays[0];
  const olderCtl = Number(olderWellness?.ctl || recentCtl);
  const ctlDelta = recentCtl - olderCtl;
  const pctGain = Math.max(-0.04, Math.min(0.055, ctlDelta * 0.0028));
  const delta90dSecs = primarySecs > 0 ? Math.round(primarySecs * pctGain) : 0;
  const sparklinePoints: Array<{ label: string; secs: number }> = [];
  if (primarySecs > 0) {
    const startSecs = primarySecs + delta90dSecs;
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const wave = i === 0 || i === steps - 1 ? 0 : Math.sin(i * 1.9) * Math.max(4, Math.abs(delta90dSecs) * 0.12);
      const secs = Math.round(startSecs - (startSecs - primarySecs) * t + wave);
      const dt = shiftIsoDate(todayIso, -Math.round((1 - t) * 84));
      sparklinePoints.push({
        label: `${MONTH_SHORT[Math.max(0, Math.min(11, Number(dt.slice(5, 7)) - 1))]} ${Number(dt.slice(8, 10))}`,
        secs,
      });
    }
  }
  const deltaLabel =
    delta90dSecs > 0
      ? `▼ ${formatEffortClock(delta90dSecs)}`
      : delta90dSecs < 0
        ? `▲ ${formatEffortClock(Math.abs(delta90dSecs))}`
        : 'Steady';

  // 8. Best Efforts (top 3 official FAT or distance PR medals)
  const distTargets: Array<{ id: string; label: string; meters: number; tolPct: number }> = [
    { id: '5k', label: '5K', meters: 5000, tolPct: 0.06 },
    { id: 'mile', label: 'Mile', meters: 1609.344, tolPct: 0.05 },
    { id: '10k', label: '10K', meters: 10000, tolPct: 0.05 },
    { id: 'half', label: 'Half', meters: 21097.5, tolPct: 0.04 },
  ];
  const bestEfforts: BentoBestEffortMedal[] = [];
  for (const tgt of distTargets) {
    let bestAct: UnifiedActivity | null = null;
    let bestSecs = Infinity;
    let bestOfficial = false;
    for (const a of activities) {
      if (a.sportCategory !== 'Running') continue;
      const d = activityDistance(a);
      const t = activityDuration(a);
      if (d <= 0 || t <= 60) continue;
      const relErr = Math.abs(d - tgt.meters) / tgt.meters;
      if (relErr > tgt.tolPct) continue;
      const normalized = (t / d) * tgt.meters;
      const isOff = isOfficialAct(a);
      if (normalized < bestSecs) {
        bestSecs = normalized;
        bestAct = a;
        bestOfficial = isOff;
      }
    }
    if (bestAct && Number.isFinite(bestSecs)) {
      bestEfforts.push({
        id: tgt.id,
        label: tgt.label,
        time: formatEffortClock(bestSecs),
        isOfficial: bestOfficial,
        subtitle: bestOfficial ? 'Official' : 'GPS PR',
        rankLabel: bestOfficial ? 'FAT' : 'PR',
        activityId: bestAct.id,
      });
    }
    if (bestEfforts.length >= 3) break;
  }
  // Top up remaining slots up to 3 from predicted marks so the 3-column PR row stays balanced
  if (bestEfforts.length < 3) {
    const usedLabels = new Set(bestEfforts.map((b) => b.label));
    for (const p of [fiveKEntry, tenKEntry, halfEntry]) {
      if (!p || usedLabels.has(p.label)) continue;
      bestEfforts.push({
        id: `pred-${p.id}`,
        label: p.label,
        time: p.predictedFormatted,
        isOfficial: false,
        subtitle: 'Model PR',
        rankLabel: 'EST',
        activityId: null,
      });
      usedLabels.add(p.label);
      if (bestEfforts.length >= 3) break;
    }
  }

  // 9. Primary Shoe Health (lightweight, zero dependency on retrospectiveEngine)
  const shoeMap = new Map<
    string,
    { gearId: string; name: string; usedMeters: number; maxMeters: number; retired: boolean }
  >();
  for (const g of gearItems) {
    if (g.type !== 'SHOE') continue;
    shoeMap.set(g.id, {
      gearId: g.id,
      name: g.name,
      usedMeters: Number(g.distanceMeters || 0),
      maxMeters: Number(g.maxRecommendedMeters || (distanceUnit === 'mi' ? 400 * MILE_M : 650 * KM_M)),
      retired: Boolean(g.retired),
    });
  }
  for (const a of activities) {
    if (a.sportCategory !== 'Running') continue;
    const key = a.gearId || (a.gearName ? `name:${a.gearName.toLowerCase()}` : '');
    if (!key) continue;
    const existing = shoeMap.get(key);
    if (existing) {
      if (!gearItems.some((g) => g.id === existing.gearId && (g.distanceMeters || 0) > 0)) {
        existing.usedMeters += activityDistance(a);
      }
    } else {
      const label = a.gearName || 'Running Shoe';
      const isRacer = /vaporfly|alphafly|metaspeed|adios pro|cielo|endorphin pro/i.test(label);
      shoeMap.set(key, {
        gearId: key,
        name: label,
        usedMeters: activityDistance(a),
        maxMeters: (isRacer ? 250 : 450) * MILE_M,
        retired: false,
      });
    }
  }
  const activeShoes = [...shoeMap.values()]
    .filter((s) => !s.retired && s.usedMeters > 0)
    .sort((a, b) => b.usedMeters - a.usedMeters);
  const topShoe = activeShoes[0] || null;
  const primaryShoe: BentoShoeHealth | null = topShoe
    ? {
        gearId: topShoe.gearId,
        name: topShoe.name,
        usedMeters: Math.round(topShoe.usedMeters),
        maxMeters: Math.round(topShoe.maxMeters),
        usedLabel: formatDistanceValue(topShoe.usedMeters, distanceUnit, 0).replace(` ${distanceUnit}`, ''),
        maxLabel: formatDistanceValue(topShoe.maxMeters, distanceUnit, 0),
        pct: Math.min(100, Math.round((topShoe.usedMeters / Math.max(1, topShoe.maxMeters)) * 100)),
        isWarning: topShoe.usedMeters / Math.max(1, topShoe.maxMeters) >= 0.8,
      }
    : null;

  return {
    sportFilter,
    availableSports,
    thisWeek: {
      timeSecs: curBucket.timeSecs,
      distanceMeters: curBucket.distanceMeters,
      elevGainMeters: curBucket.elevGainMeters,
      loadTss: curBucket.loadTss,
      sessionCount: curBucket.sessionCount,
      timeLabel: formatDurationCompact(curBucket.timeSecs),
      distanceLabel: formatDistanceValue(curBucket.distanceMeters, distanceUnit, 1),
      elevLabel: formatElevValue(curBucket.elevGainMeters, distanceUnit),
      past12Weeks,
      projectedNextWeek: {
        timeSecs: Math.round(projTime),
        distanceMeters: Math.round(projDist),
        loadTss: Math.round(projLoad),
      },
    },
    trainingLog: {
      thisWeekDays: thisWkLog.days,
      lastWeekDays: lastWkLog.days,
      thisWeekDurationLabel: formatDurationCompact(thisWkLog.totalSecs),
      lastWeekDurationLabel: formatDurationCompact(lastWkLog.totalSecs),
    },
    weeklyEffort: {
      thisWeekTotal,
      lastWeekTotal: Math.round(lastCum),
      corridorLow,
      corridorHigh,
      status: effortStatus,
      statusLabel: effortStatusLabel,
      dailySeries,
    },
    consistency: {
      streakWeeks,
      sessionsPerWeek4w,
      activeDaysThisWeek,
    },
    weeklyGoal: {
      currentMeters: curBucket.distanceMeters,
      targetMeters,
      pct: goalPct,
      currentLabel: formatDistanceValue(curBucket.distanceMeters, distanceUnit, 1).replace(` ${distanceUnit}`, ''),
      targetLabel: formatDistanceValue(targetMeters, distanceUnit, 0),
    },
    trainingZones: {
      dominantLabel,
      dominantPct,
      deltaVsPrior30dPct,
      bars: zoneBars,
      totalMins: Math.round(zNow.totalSecs / 60),
    },
    raceOutlook: {
      primaryLabel: primaryEntry?.label || 'Half',
      primaryTime: primaryEntry?.predictedFormatted || '—',
      delta90dSecs,
      deltaLabel,
      vdot: raceReport.vdot,
      fiveK: fiveKEntry?.predictedFormatted || '—',
      tenK: tenKEntry?.predictedFormatted || '—',
      half: halfEntry?.predictedFormatted || '—',
      sparklinePoints,
    },
    bestEfforts,
    primaryShoe,
  };
}
