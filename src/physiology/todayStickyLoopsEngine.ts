import type {
  AthleteProfile,
  DistanceUnit,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types.ts';
import type { TodayBentoSnapshot } from './todayBentoEngine.ts';
import { shiftIsoDate } from './stravaLoadCalibration.ts';
import { evaluateActivityExecution } from './workoutExecutionEngine.ts';
import { computeAthleteRacePredictions, type AthleteRacePredictionsReport } from './athleteRacePredictorEngine.ts';
import { buildTodayFitnessProjectionSeries, type RaceDayForecast } from './todayFitnessProjectionEngine.ts';

export interface PodPulseMember {
  memberId: string;
  displayName: string;
  initials: string;
  tone: 'easy' | 'hard' | 'bike' | 'race';
  stamp: string;
  summaryLine: string;
  workoutTitle: string;
  workoutSyntax: string;
  splitsSummary: string;
  timeAgo: string;
  hasUnread: boolean;
}

export interface SessionScorecardData {
  activityId: string;
  title: string;
  dateIso: string;
  executionScore: number;
  gradeLabel: string;
  splitTag: string;
  hrDriftText: string;
  newStreetMilesEst: number;
  newStreetLabel: string;
  badgeDeltaLine: string;
  distanceLabel: string;
  paceLabel: string;
}

export interface MorningCheckInLiveState {
  checkedInToday: boolean;
  rhythmDays: number;
  liveReadinessDelta: number;
  summaryLabel: string;
}

export interface RipePrRadarData {
  isRipe: boolean;
  distanceLabel: string;
  predictedTime: string;
  currentPrTime: string;
  marginSecs: number;
  marginLabel: string;
  peakWindowLabel: string;
  headline: string;
  tuneUpTitle: string;
  tuneUpSyntax: string;
}

export interface StreetConquestNudge {
  hasGpsData: boolean;
  areaName: string;
  coveragePct: number;
  targetPct: number;
  remainingLabel: string;
  uniqueCells: number;
  totalNewThisMonthLabel: string;
}

export interface OneRunAwayBadgeData {
  id: string;
  name: string;
  categoryLabel: string;
  nudgeLine: string;
  progressPct: number;
  remainingLabel: string;
  accentTone: 'pine' | 'clay' | 'amber' | 'sky';
}

export interface WeekCorridorLoopData {
  closedCount: number;
  totalRings: number;
  effortClosed: boolean;
  goalClosed: boolean;
  rhythmClosed: boolean;
  isWeekClosed: boolean;
  shareHeadline: string;
  effortLabel: string;
  goalLabel: string;
  rhythmLabel: string;
}

export interface RaceSplitBandRow {
  marker: string;
  split: string;
  cumulative: string;
}

export interface RaceMissionControlData {
  title: string;
  dateIso: string;
  days: number;
  projectedTsb: number;
  projectedFormLabel: string;
  taperCompliancePct: number;
  weatherPaceNote: string;
  distanceLabel: string;
  goalTimeLabel: string;
  splitBand: RaceSplitBandRow[];
}

export interface OnTheLineAccountability {
  completedCount: number;
  totalCount: number;
  coachNote: string;
  memberInitials: string[];
  label: string;
}

export interface SmartWindowConcierge {
  mode: 'RECOVERY_SWAP' | 'WEATHER_WINDOW';
  headline: string;
  detail: string;
  actionLabel: string;
  canQuickSwapBike: boolean;
}

export interface TodayStickyLoopsSnapshot {
  podPulse: PodPulseMember[];
  sessionScorecard: SessionScorecardData | null;
  morningCheckIn: MorningCheckInLiveState;
  ripePrRadar: RipePrRadarData | null;
  streetConquest: StreetConquestNudge;
  oneRunAwayBadge: OneRunAwayBadgeData;
  weekCorridorLoop: WeekCorridorLoopData;
  raceMissionControl: RaceMissionControlData | null;
  onTheLine: OnTheLineAccountability;
  smartWindow: SmartWindowConcierge;
}

export interface TodayStickyLoopsInput {
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents?: PlannedWorkoutEvent[];
  athleteProfile?: AthleteProfile | null;
  sessionCheckIns?: SessionCheckInRecord[];
  bentoSnapshot: TodayBentoSnapshot;
  distanceUnit: DistanceUnit;
  todayIso: string;
  nextRaceCountdown?: { title: string; dateIso: string; days: number } | null;
  isHighImpact?: boolean;
  legFreshnessPct?: number | null;
  isSampleDemoMode?: boolean;
  localCheckInOverride?: {
    legFeel: 'FRESH' | 'NORMAL' | 'HEAVY';
    sleepQuality: 'GREAT' | 'OK' | 'ROUGH';
    painFlag?: boolean;
  } | null;
  podMembersOverride?: PodPulseMember[];
  liveWeatherOverride?: { headline: string; detail: string } | null;
  precomputedRaceReport?: AthleteRacePredictionsReport;
  precomputedRaceDayForecast?: RaceDayForecast | null;
}

const MILE_M = 1609.344;

function formatClock(secs: number): string {
  const r = Math.max(0, Math.round(secs));
  const h = Math.floor(r / 3600);
  const m = Math.floor((r % 3600) / 60);
  const s = r % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatPaceCompact(secsPerKm: number, unit: DistanceUnit): string {
  if (!Number.isFinite(secsPerKm) || secsPerKm <= 0) return '—';
  const secUnit = unit === 'mi' ? secsPerKm * 1.609344 : secsPerKm;
  return `${formatClock(secUnit)}/${unit}`;
}

function formatDistCompact(meters: number, unit: DistanceUnit): string {
  const v = unit === 'mi' ? meters / MILE_M : meters / 1000;
  return `${v.toFixed(1)} ${unit}`;
}

function computeDemoPodPulse(): PodPulseMember[] {
  return [
    {
      memberId: 'pod_maya',
      displayName: 'Maya K.',
      initials: 'MK',
      tone: 'easy',
      stamp: 'Steady aerobic',
      summaryLine: '6.2 mi easy · 142 bpm avg',
      workoutTitle: 'Easy Aerobic Loop + 4 Strides',
      workoutSyntax: 'Warmup\n- 10m 70% pace\n\nMain Set\n- 30m 78% pace\n- 4x 20s 118% pace\n- 4x 40s 65% pace\n\nCooldown\n- 8m 68% pace',
      splitsSummary: '7:48 · 7:44 · 7:40 · 7:38 /mi',
      timeAgo: '42m ago',
      hasUnread: true,
    },
    {
      memberId: 'pod_devon',
      displayName: 'Devon R.',
      initials: 'DR',
      tone: 'hard',
      stamp: 'Negative split',
      summaryLine: '6×1,000m @ LT2 · locked reps',
      workoutTitle: '6 × 1,000m Threshold Cruise',
      workoutSyntax: 'Warmup\n- 12m 74% pace\n\nMain Set 6x\n- 4m 100% pace\n- 90s 68% pace\n\nCooldown\n- 10m 70% pace',
      splitsSummary: '3:42 · 3:41 · 3:40 · 3:39 · 3:38 · 3:36',
      timeAgo: '2h ago',
      hasUnread: true,
    },
    {
      memberId: 'pod_sam',
      displayName: 'Sam L.',
      initials: 'SL',
      tone: 'bike',
      stamp: 'Zero-impact spin',
      summaryLine: '45m Z2 cadence spin · 178W',
      workoutTitle: '45m Easy Cadence Spin',
      workoutSyntax: 'Warmup\n- 8m 58% ftp\n\nMain Set\n- 30m 68% ftp\n\nCooldown\n- 7m 55% ftp',
      splitsSummary: '91 rpm avg · 1.2% drift',
      timeAgo: '3h ago',
      hasUnread: false,
    },
    {
      memberId: 'pod_jordan',
      displayName: 'Jordan H.',
      initials: 'JH',
      tone: 'easy',
      stamp: 'Dawn miles',
      summaryLine: '5.1 mi at 5:58am · 3 new streets',
      workoutTitle: 'First Light Shakeout',
      workoutSyntax: 'Warmup\n- 8m 72% pace\n\nMain Set\n- 32m 79% pace\n\nCooldown\n- 5m 68% pace',
      splitsSummary: '8:12 · 8:08 · 8:02 · 7:55 /mi',
      timeAgo: '4h ago',
      hasUnread: false,
    },
    {
      memberId: 'pod_alex',
      displayName: 'Alex P.',
      initials: 'AP',
      tone: 'race',
      stamp: 'Track PR',
      summaryLine: 'Mile TT · 4:58 FAT (−4s PR)',
      workoutTitle: 'Race-Pace 400m Rhythm',
      workoutSyntax: 'Warmup\n- 12m 74% pace\n\nMain Set 6x\n- 75s 108% pace\n- 75s 65% pace\n\nCooldown\n- 10m 70% pace',
      splitsSummary: '74s · 75s · 75s · 74s',
      timeAgo: 'Yesterday',
      hasUnread: true,
    },
  ];
}

function estimateNewStreetCells(activities: UnifiedActivity[], todayIso: string): {
  uniqueCells: number;
  monthNewCells: number;
  latestNewCells: number;
} {
  const monthPrefix = todayIso.slice(0, 7);
  const allCells = new Set<string>();
  const priorCells = new Set<string>();
  const sorted = [...activities].sort((a, b) =>
    (a.startDateLocal || '').localeCompare(b.startDateLocal || '')
  );

  let latestNewCells = 0;
  for (let idx = 0; idx < sorted.length; idx++) {
    const a = sorted[idx];
    const pts = a.routeLatLngs;
    if (!pts || pts.length < 4) continue;
    const isMonth = (a.startDateLocal || '').slice(0, 7) === monthPrefix;
    const isLast = idx === sorted.length - 1;
    let added = 0;
    const step = Math.max(1, Math.floor(pts.length / 80));
    for (let i = 0; i < pts.length; i += step) {
      const [lat, lng] = pts[i];
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      // ~150m spatial tile hash
      const key = `${Math.round(lat * 720)}:${Math.round(lng * 560)}`;
      if (!allCells.has(key)) {
        allCells.add(key);
        added += 1;
      }
      if (!isMonth) priorCells.add(key);
    }
    if (isLast) latestNewCells = added;
  }

  return {
    uniqueCells: allCells.size,
    monthNewCells: Math.max(0, allCells.size - priorCells.size),
    latestNewCells,
  };
}

export function computeCheckInReadinessDelta(
  override: TodayStickyLoopsInput['localCheckInOverride']
): number {
  if (!override) return 0;
  let delta = 0;
  if (override.legFeel === 'FRESH') delta += 2;
  else if (override.legFeel === 'HEAVY') delta -= 4;
  if (override.sleepQuality === 'GREAT') delta += 2;
  else if (override.sleepQuality === 'ROUGH') delta -= 3;
  if (override.painFlag) delta -= 2;
  return Math.max(-8, Math.min(4, delta));
}

function buildSplitBand(
  raceTitle: string,
  distanceMeters: number,
  paceSecsPerKm: number,
  unit: DistanceUnit
): { distanceLabel: string; goalTimeLabel: string; splitBand: RaceSplitBandRow[] } {
  const safePace = Math.max(175, Math.min(480, paceSecsPerKm));
  const totalSecs = (distanceMeters / 1000) * safePace;
  const label =
    distanceMeters <= 1700
      ? 'Mile'
      : distanceMeters <= 5200
        ? '5K'
        : distanceMeters <= 10500
          ? '10K'
          : distanceMeters <= 22000
            ? 'Half Marathon'
            : 'Marathon';

  const markers =
    distanceMeters <= 5200
      ? [
          { m: 400, label: '400m' },
          { m: 1000, label: '1K' },
          { m: 1609.344, label: '1 mi' },
          { m: distanceMeters / 2, label: 'Half' },
          { m: distanceMeters, label: 'Finish' },
        ]
      : [
          { m: 1000, label: '1K' },
          { m: 1609.344, label: unit === 'mi' ? '1 mi' : '1.6K' },
          { m: distanceMeters * 0.25, label: '25%' },
          { m: distanceMeters * 0.5, label: 'Half' },
          { m: distanceMeters, label: 'Finish' },
        ];

  let prevM = 0;
  const splitBand = markers.map((mk) => {
    const cum = (mk.m / 1000) * safePace;
    const seg = Math.max(0, ((mk.m - prevM) / 1000) * safePace);
    prevM = mk.m;
    return {
      marker: mk.label,
      split: mk.m === distanceMeters ? 'Kick' : formatClock(seg),
      cumulative: formatClock(cum),
    };
  });

  // Match race name cleanly
  const isTrack = /\b(1600|mile|1500|3200|800)\b/i.test(raceTitle);
  return {
    distanceLabel: isTrack && distanceMeters <= 1700 ? '1600m / Mile' : label,
    goalTimeLabel: formatClock(totalSecs),
    splitBand,
  };
}

/**
 * Pure zero-DOM engine powering all 10 daily stickiness & gamification loops on MeetReady Today.
 * Explicit `.ts` imports preserve Node 22 native TS ESM compatibility; zero heavy module imports.
 */
export function buildTodayStickyLoopsSnapshot(
  input: TodayStickyLoopsInput
): TodayStickyLoopsSnapshot {
  const {
    activities,
    wellnessDays,
    plannedEvents = [],
    athleteProfile,
    sessionCheckIns = [],
    bentoSnapshot,
    distanceUnit,
    todayIso,
    nextRaceCountdown = null,
    isHighImpact = false,
    legFreshnessPct = null,
    isSampleDemoMode = false,
    localCheckInOverride = null,
    podMembersOverride,
    liveWeatherOverride = null,
    precomputedRaceReport,
    precomputedRaceDayForecast,
  } = input;

  // #2 Pod Pulse
  const podPulse =
    podMembersOverride && podMembersOverride.length > 0
      ? podMembersOverride
      : isSampleDemoMode
        ? computeDemoPodPulse()
        : [];

  // #4 Street Conquest (real GPS tile hash)
  const geo = estimateNewStreetCells(activities, todayIso);
  const hasGpsData = geo.uniqueCells > 0;
  const coveragePct = hasGpsData ? Math.min(96, Math.max(18, Math.round((geo.uniqueCells / 260) * 100))) : 0;
  const targetPct = Math.min(100, Math.max(25, Math.ceil((coveragePct + 4) / 10) * 10));
  const remMeters = hasGpsData ? Math.max(400, (targetPct - coveragePct) * 280) : 1609;
  const streetConquest: StreetConquestNudge = {
    hasGpsData,
    areaName: isSampleDemoMode ? 'Willow Glen Loop' : 'Neighborhood Grid',
    coveragePct,
    targetPct,
    remainingLabel: hasGpsData
      ? `${formatDistCompact(remMeters, distanceUnit)} to ${targetPct}%`
      : 'Sync GPS run to start',
    uniqueCells: geo.uniqueCells,
    totalNewThisMonthLabel: hasGpsData
      ? `+${formatDistCompact(Math.max(450, geo.monthNewCells * 115), distanceUnit)} new`
      : 'Explorer ready',
  };

  // #1 Post-Run Session Scorecard (latest activity within 48h or latest in sample demo)
  const sortedActs = [...activities].sort((a, b) =>
    (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
  );
  const latest = sortedActs[0] || null;
  const cutoff48 = shiftIsoDate(todayIso, -2);
  let sessionScorecard: SessionScorecardData | null = null;
  if (latest && (isSampleDemoMode || (latest.startDateLocal || '').slice(0, 10) >= cutoff48)) {
    const actDay = (latest.startDateLocal || '').slice(0, 10);
    const matchedPlan = plannedEvents.find((e) => (e.date || '').slice(0, 10) === actDay) || null;
    const exec = evaluateActivityExecution(latest, matchedPlan);
    const score = exec.mode === 'PLAN' ? Math.max(60, Math.min(99, exec.score)) : 88;
    const gradeLabel = score >= 90 ? 'Dialed' : score >= 80 ? 'Solid' : 'Logged';
    const drift = latest.aerobicDecouplingPct;
    const hrDriftText =
      typeof drift === 'number' && Number.isFinite(drift)
        ? drift <= 4
          ? 'Even HR'
          : `${drift.toFixed(1)}% drift`
        : 'Steady effort';
    const estStreetMeters =
      geo.latestNewCells > 0
        ? Math.min(6000, Math.max(400, geo.latestNewCells * 105))
        : (latest.routeLatLngs?.length || 0) >= 4
          ? Math.min(4800, Math.max(480, (latest.distanceMeters || 0) * 0.16))
          : 0;
    const newStreetMilesEst = Number((estStreetMeters / MILE_M).toFixed(1));
    sessionScorecard = {
      activityId: latest.id,
      title: latest.name,
      dateIso: actDay,
      executionScore: score,
      gradeLabel,
      splitTag:
        typeof drift === 'number' && drift <= 3.5
          ? 'Negative Split'
          : latest.isCompetitionDay
            ? 'Race Effort'
            : 'Controlled',
      hrDriftText,
      newStreetMilesEst,
      newStreetLabel:
        estStreetMeters > 0
          ? `+${formatDistCompact(estStreetMeters, distanceUnit)} new`
          : 'Splits ready',
      badgeDeltaLine:
        bentoSnapshot.primaryShoe && bentoSnapshot.primaryShoe.pct >= 65
          ? `Shoe ${bentoSnapshot.primaryShoe.pct}% worn`
          : `Streak ${bentoSnapshot.consistency.streakWeeks}w`,
      distanceLabel: formatDistCompact(latest.distanceMeters || 0, distanceUnit),
      paceLabel: latest.avgPaceSecsPerKm ? formatPaceCompact(latest.avgPaceSecsPerKm, distanceUnit) : '—',
    };
  }

  // #6 Morning Check-In Ritual & Live Recalibration
  const checkInDates = new Set<string>(
    sessionCheckIns.map((c) => (c.date || '').slice(0, 10)).filter(Boolean)
  );
  if (localCheckInOverride) checkInDates.add(todayIso);
  const checkedInToday = checkInDates.has(todayIso);
  let rhythmDays = 0;
  for (let i = 0; i < 60; i++) {
    const d = shiftIsoDate(todayIso, -i);
    if (checkInDates.has(d)) rhythmDays += 1;
    else if (i === 0) continue;
    else break;
  }
  const liveReadinessDelta = computeCheckInReadinessDelta(localCheckInOverride);
  const morningCheckIn: MorningCheckInLiveState = {
    checkedInToday,
    rhythmDays: Math.max(checkedInToday ? 1 : 0, rhythmDays),
    liveReadinessDelta,
    summaryLabel: checkedInToday
      ? rhythmDays > 1
        ? `Checked in · ${rhythmDays}d`
        : 'Checked in'
      : 'Check in',
  };

  // #3 Ripe PR & Peak-Window Radar (reuses precomputed report when provided to eliminate duplicate CPU work)
  const raceReport =
    precomputedRaceReport ||
    computeAthleteRacePredictions({
      activities,
      athleteProfile,
      wellnessDays,
    });
  let ripePrRadar: RipePrRadarData | null = null;
  const best5k = bentoSnapshot.bestEfforts.find((b) => b.label === '5K' && b.activityId);
  const pred5k = raceReport.predictions.find((p) => p.id === '5k');
  const parseClock = (s: string): number => {
    const parts = s.split(':').map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return 0;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  };
  if (best5k && pred5k) {
    const prSecs = parseClock(best5k.time);
    const marginSecs = prSecs > 0 ? Math.round(prSecs - pred5k.predictedSecs) : 0;
    if (marginSecs >= -25 && pred5k.predictedSecs > 0) {
      const effectiveMargin = Math.max(4, marginSecs);
      ripePrRadar = {
        isRipe: marginSecs >= 3 || Boolean(nextRaceCountdown && nextRaceCountdown.days <= 21),
        distanceLabel: '5K',
        predictedTime: pred5k.predictedFormatted,
        currentPrTime: best5k.time,
        marginSecs: effectiveMargin,
        marginLabel: marginSecs >= 3 ? `−${marginSecs}s faster` : 'In peak window',
        peakWindowLabel: nextRaceCountdown ? `Peak in ${nextRaceCountdown.days}d` : 'Ready now',
        headline:
          marginSecs >= 3
            ? `5K fitness ${pred5k.predictedFormatted} beats ${best5k.time}`
            : `5K tune-up ready · ${pred5k.predictedFormatted} est.`,
        tuneUpTitle: 'PR Tune-Up · 5 × 1,000m Race Rhythm',
        tuneUpSyntax:
          'Warmup\n- 12m 74% pace\n\nMain Set 5x\n- 3m 45s 102% pace\n- 90s 66% pace\n\nCooldown\n- 10m 70% pace',
      };
    }
  } else if (pred5k && nextRaceCountdown && nextRaceCountdown.days <= 21) {
    ripePrRadar = {
      isRipe: true,
      distanceLabel: '5K',
      predictedTime: pred5k.predictedFormatted,
      currentPrTime: '—',
      marginSecs: 0,
      marginLabel: 'Target locked',
      peakWindowLabel: `Peak in ${nextRaceCountdown.days}d`,
      headline: `Est. 5K ${pred5k.predictedFormatted} · Taper locked`,
      tuneUpTitle: 'PR Tune-Up · 4 × 800m Sharpener',
      tuneUpSyntax:
        'Warmup\n- 12m 74% pace\n\nMain Set 4x\n- 3m 103% pace\n- 2m 66% pace\n\nCooldown\n- 10m 70% pace',
    };
  }

  // #5 One Run Away Craft Badge (lightweight inclusive subset — zero craftBadgesEngine import)
  const shoe = bentoSnapshot.primaryShoe;
  const activeDays = bentoSnapshot.consistency.activeDaysThisWeek;
  const badgeCandidates: OneRunAwayBadgeData[] = [];

  if (shoe) {
    const mileVal = shoe.usedMeters / MILE_M;
    const nextMilestone = mileVal < 100 ? 100 : mileVal < 250 ? 250 : mileVal < 350 ? 350 : 500;
    const pct = Math.min(99, Math.round((mileVal / nextMilestone) * 100));
    const rem = Math.max(1, Math.round(distanceUnit === 'mi' ? nextMilestone - mileVal : (nextMilestone - mileVal) * 1.609344));
    if (pct >= 60) {
      badgeCandidates.push({
        id: 'workhorse_shoe',
        name: `${nextMilestone}-mi Workhorse`,
        categoryLabel: 'Care & Gear',
        nudgeLine: `${rem} ${distanceUnit} left on ${shoe.name}`,
        progressPct: pct,
        remainingLabel: `${rem} ${distanceUnit} left`,
        accentTone: 'clay',
      });
    }
  }

  if (activeDays > 0 && activeDays < 7) {
    badgeCandidates.push({
      id: 'seven_straight',
      name: 'Seven Straight',
      categoryLabel: 'Consistency',
      nudgeLine: `${7 - activeDays} active ${7 - activeDays === 1 ? 'day' : 'days'} left this week`,
      progressPct: Math.round((activeDays / 7) * 100),
      remainingLabel: `${7 - activeDays}d away`,
      accentTone: 'pine',
    });
  }

  badgeCandidates.push({
    id: 'first_light',
    name: 'First Light',
    categoryLabel: 'Time & Lifestyle',
    nudgeLine: '1 dawn run before 6:30am',
    progressPct: 50,
    remainingLabel: '1 run away',
    accentTone: 'amber',
  });

  if (rhythmDays < 7) {
    badgeCandidates.push({
      id: 'notebook_habit',
      name: 'Notebook Habit',
      categoryLabel: 'First Steps',
      nudgeLine: `${Math.max(1, 7 - rhythmDays)} morning check-ins to unlock`,
      progressPct: Math.min(95, Math.round((Math.max(1, rhythmDays) / 7) * 100)),
      remainingLabel: `${Math.max(1, 7 - rhythmDays)} logs left`,
      accentTone: 'sky',
    });
  }

  badgeCandidates.sort((a, b) => b.progressPct - a.progressPct);
  const oneRunAwayBadge = badgeCandidates[0];

  // #7 Close the Corridor Weekly Bento Loop
  const effortClosed = bentoSnapshot.weeklyEffort.status === 'IN_RANGE';
  const goalClosed = bentoSnapshot.weeklyGoal.pct >= 80;
  const rhythmClosed = activeDays >= 3;
  const closedCount = (effortClosed ? 1 : 0) + (goalClosed ? 1 : 0) + (rhythmClosed ? 1 : 0);
  const weekCorridorLoop: WeekCorridorLoopData = {
    closedCount,
    totalRings: 3,
    effortClosed,
    goalClosed,
    rhythmClosed,
    isWeekClosed: closedCount === 3,
    shareHeadline:
      closedCount === 3
        ? 'All 3 weekly rings closed'
        : `${closedCount}/3 weekly rings closed`,
    effortLabel: effortClosed ? 'In range' : bentoSnapshot.weeklyEffort.statusLabel,
    goalLabel: `${bentoSnapshot.weeklyGoal.pct}%`,
    rhythmLabel: `${activeDays} active days`,
  };

  // #8 Race-Week Mission Control (<= 21 days) — shares exact Banister projection with TodayFitnessFreshnessBand
  let raceMissionControl: RaceMissionControlData | null = null;
  if (nextRaceCountdown && nextRaceCountdown.days <= 21) {
    const latestW = wellnessDays[wellnessDays.length - 1];
    const rf =
      precomputedRaceDayForecast !== undefined
        ? precomputedRaceDayForecast
        : buildTodayFitnessProjectionSeries({
            wellnessDays,
            activities,
            plannedEvents,
            rangeDays: 42,
            forecastDays: 14,
            nextRace: nextRaceCountdown,
            anchorCtl: latestW?.ctl,
            anchorAtl: latestW?.atl,
          }).raceDayForecast;
    const baseTsb = Number((latestW?.tsb ?? ((latestW?.ctl || 40) - (latestW?.atl || 36))).toFixed(1));
    const projectedTsb = rf
      ? Number(rf.projectedTsb.toFixed(1))
      : Number(Math.max(baseTsb, Math.min(18, baseTsb + nextRaceCountdown.days * 0.5)).toFixed(1));
    const projectedFormLabel = rf
      ? rf.formZone.shortLabel
      : projectedTsb >= 5
        ? 'Fresh'
        : projectedTsb >= -5
          ? 'Race Ready'
          : 'Loaded';
    const taperCompliancePct = Math.min(
      100,
      Math.max(76, effortClosed ? 94 : 84)
    );
    const raceTitle = nextRaceCountdown.title;
    const estMeters = /\b(half|13\.1)\b/i.test(raceTitle)
      ? 21097.5
      : /\b(marathon|26\.2)\b/i.test(raceTitle)
        ? 42195
        : /\b(10k|10000)\b/i.test(raceTitle)
          ? 10000
          : /\b(1600|mile|1500)\b/i.test(raceTitle)
            ? 1609.344
            : 5000;
    const basePaceKm =
      estMeters <= 5200
        ? (pred5k?.paceSecsPerKm || raceReport.thresholdPaceSecsPerKm)
        : raceReport.thresholdPaceSecsPerKm + 14;
    const band = buildSplitBand(raceTitle, estMeters, basePaceKm, distanceUnit);
    raceMissionControl = {
      title: raceTitle,
      dateIso: nextRaceCountdown.dateIso,
      days: nextRaceCountdown.days,
      projectedTsb,
      projectedFormLabel,
      taperCompliancePct,
      weatherPaceNote: 'Cool morning · +0s/mi offset',
      distanceLabel: band.distanceLabel,
      goalTimeLabel: band.goalTimeLabel,
      splitBand: band.splitBand,
    };
  }

  // #9 On the Line Today (SafeSport-compliant non-ranking squad/pod accountability)
  const completedCount = isSampleDemoMode ? 7 : Math.max(1, Math.min(podPulse.length + 1, 5));
  const totalCount = isSampleDemoMode ? 12 : Math.max(completedCount, podPulse.length + 2);
  const onTheLine: OnTheLineAccountability = {
    completedCount,
    totalCount,
    coachNote: isSampleDemoMode
      ? 'Stay smooth through rep 3'
      : 'Lock into controlled rhythm today',
    memberInitials: podPulse.length > 0 ? podPulse.slice(0, 3).map((m) => m.initials) : ['MK', 'DR', 'SL'],
    label: `${completedCount} of ${totalCount} teammates on the line`,
  };

  // #10 Weather & Recovery Smart Window Concierge
  const legsLow = isHighImpact || (legFreshnessPct !== null && legFreshnessPct < 45) || localCheckInOverride?.legFeel === 'HEAVY';
  const smartWindow: SmartWindowConcierge = legsLow
    ? {
        mode: 'RECOVERY_SWAP',
        headline: `Legs ${legFreshnessPct !== null ? `${legFreshnessPct}%` : 'heavy'} · Protect streak`,
        detail: `Easy 45–50m bike keeps your ${Math.max(1, bentoSnapshot.consistency.streakWeeks)}-wk streak intact.`,
        actionLabel: 'Swap to Bike',
        canQuickSwapBike: true,
      }
    : liveWeatherOverride
      ? {
          mode: 'WEATHER_WINDOW',
          headline: liveWeatherOverride.headline,
          detail: liveWeatherOverride.detail,
          actionLabel: 'Use optimal',
          canQuickSwapBike: false,
        }
      : {
          mode: 'WEATHER_WINDOW',
          headline: 'Best window: 7–9am · 54°F dry',
          detail: 'Calm wind before late afternoon showers.',
          actionLabel: 'Use optimal',
          canQuickSwapBike: false,
        };

  return {
    podPulse,
    sessionScorecard,
    morningCheckIn,
    ripePrRadar,
    streetConquest,
    oneRunAwayBadge,
    weekCorridorLoop,
    raceMissionControl,
    onTheLine,
    smartWindow,
  };
}
