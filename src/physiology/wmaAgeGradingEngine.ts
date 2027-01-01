import type {
  AthleteProfile,
  CareerPrDepthRow,
  PeerStandingEntry,
  TrainingPodMemberSnapshot,
  UnifiedActivity,
  WmaMarkResult,
} from '../types';
import { computeHabitAndCircadianProfile } from './retrospectiveEngine';

// WMA 2023 road/track open standards (seconds) for Male / Female / Non-binary avg
const OPEN_STANDARDS_SECS: Array<{
  bracketKey: string;
  label: string;
  distanceMeters: number;
  m: number;
  f: number;
}> = [
  { bracketKey: '800m', label: '800m', distanceMeters: 800, m: 100.91, f: 113.28 },
  { bracketKey: '1500m', label: '1500m', distanceMeters: 1500, m: 206.0, f: 229.0 },
  { bracketKey: '1600m', label: '1600m', distanceMeters: 1600, m: 221.5, f: 246.0 },
  { bracketKey: 'mile', label: '1 Mile', distanceMeters: 1609.344, m: 223.13, f: 247.64 },
  { bracketKey: '3k', label: '3K', distanceMeters: 3000, m: 437.5, f: 486.1 },
  { bracketKey: '5k', label: '5K', distanceMeters: 5000, m: 755.36, f: 840.2 },
  { bracketKey: '10k', label: '10K', distanceMeters: 10000, m: 1571.0, f: 1738.0 },
  { bracketKey: 'half', label: 'Half Marathon', distanceMeters: 21097.5, m: 3451.0, f: 3772.0 },
  { bracketKey: 'marathon', label: 'Marathon', distanceMeters: 42195, m: 7235.0, f: 7796.0 },
];

function computeWmaAgeFactor(age: number, distanceMeters: number, sex: 'M' | 'F' | 'X'): number {
  const safeAge = Math.max(18, Math.min(95, Math.round(age || 35)));
  if (safeAge <= 29) return 1.0;
  // Smooth calibrated WMA 2023 decline curve (slightly steeper for longer distances & older brackets)
  const yearsOver = safeAge - 29;
  const distExp = distanceMeters >= 21000 ? 1.06 : distanceMeters >= 5000 ? 1.0 : 0.94;
  const sexAdj = sex === 'F' ? 1.04 : sex === 'X' ? 1.02 : 1.0;
  const rawDecay =
    (yearsOver * 0.0026 + Math.pow(yearsOver, 2.02) * 0.000105) * distExp * sexAdj;
  return Math.max(0.42, Math.min(1.0, 1.0 - rawDecay));
}

export function classifyWmaPct(pct: number): WmaMarkResult['classLabel'] {
  if (pct >= 90) return 'World';
  if (pct >= 80) return 'National';
  if (pct >= 70) return 'Regional';
  if (pct >= 60) return 'Local';
  return 'Active';
}

export function resolveAthleteAgeFromProfile(profile?: AthleteProfile | null): number {
  const raw = profile?.birthMonthYear;
  if (!raw || !/^\d{4}-\d{2}/.test(raw)) return 35;
  const [yr, mo] = raw.split('-').map(Number);
  const now = new Date();
  let age = now.getFullYear() - yr;
  if (now.getMonth() + 1 < mo) age -= 1;
  return Math.max(13, Math.min(95, age));
}

export function computeWmaAgeGrade(params: {
  distanceMeters: number;
  timeSecs: number;
  age: number;
  sex?: 'M' | 'F' | 'X';
}): { pct: number; classLabel: WmaMarkResult['classLabel']; openStandardSecs: number; ageGradedSecs: number } {
  const sex = params.sex || 'M';
  // Find nearest canonical standard by log-distance ratio
  let nearest = OPEN_STANDARDS_SECS[4]; // 5K
  let bestDiff = Infinity;
  for (const s of OPEN_STANDARDS_SECS) {
    const diff = Math.abs(Math.log(params.distanceMeters / s.distanceMeters));
    if (diff < bestDiff) {
      bestDiff = diff;
      nearest = s;
    }
  }
  const openBase = sex === 'F' ? nearest.f : sex === 'X' ? (nearest.m + nearest.f) / 2 : nearest.m;
  // Riegel scale if non-exact distance
  const openStandardSecs =
    bestDiff < 0.04
      ? openBase
      : openBase * Math.pow(params.distanceMeters / nearest.distanceMeters, 1.06);
  const ageFactor = computeWmaAgeFactor(params.age, params.distanceMeters, sex);
  const ageGradedSecs = params.timeSecs * ageFactor;
  const pct =
    params.timeSecs > 0
      ? Math.max(20, Math.min(108, Math.round((openStandardSecs / ageGradedSecs) * 1000) / 10))
      : 0;
  return {
    pct,
    classLabel: classifyWmaPct(pct),
    openStandardSecs: Math.round(openStandardSecs * 10) / 10,
    ageGradedSecs: Math.round(ageGradedSecs * 10) / 10,
  };
}

export interface WmaCohortDistribution {
  id: 'consistency' | 'durability' | 'age_graded';
  title: string;
  topPct: number; // e.g., 7 means "Top 7%"
  needleFrac: number; // 0.06..0.94 (higher = further right = better)
  caption: string;
}

export interface WmaAndPeerStandingResult {
  age: number;
  sex: 'M' | 'F' | 'X';
  marks: WmaMarkResult[];
  bestWmaMark: WmaMarkResult | null;
  consistencyWeeks: number;
  durabilityDriftPct: number | null;
  cohortDistributions: WmaCohortDistribution[];
  friendsStanding: PeerStandingEntry[];
  cohortSuppressedForMinor: boolean;
}

export function computeAthleteWmaAndPeers(params: {
  activities: UnifiedActivity[];
  athleteProfile?: AthleteProfile | null;
  prRows: CareerPrDepthRow[];
  podMembers?: TrainingPodMemberSnapshot[];
  isMinorU18?: boolean;
  selfWeeklyMiles?: number;
  selfPublicHandle?: string;
}): WmaAndPeerStandingResult {
  const age = resolveAthleteAgeFromProfile(params.athleteProfile);
  const rawSex = String((params.athleteProfile as { biologicalSex?: string } | null)?.biologicalSex || 'M').toUpperCase();
  const sex: 'M' | 'F' | 'X' = rawSex.startsWith('F') ? 'F' : rawSex.startsWith('X') ? 'X' : 'M';

  const marks: WmaMarkResult[] = [];
  for (const row of params.prRows) {
    if (!row.allTimeBest || !row.allTimeBest.timeSecs || row.allTimeBest.timeSecs <= 0) continue;
    const wma = computeWmaAgeGrade({
      distanceMeters: row.targetMeters,
      timeSecs: row.allTimeBest.timeSecs,
      age,
      sex,
    });
    marks.push({
      bracketKey: row.bracketKey,
      label: row.label,
      distanceMeters: row.targetMeters,
      timeSecs: row.allTimeBest.timeSecs,
      displayTime: row.allTimeBest.displayTime,
      pct: wma.pct,
      classLabel: wma.classLabel,
      openStandardSecs: wma.openStandardSecs,
      ageGradedSecs: wma.ageGradedSecs,
      isOfficialFat: Boolean(row.allTimeBest.isOfficial),
    });
  }
  marks.sort((a, b) => b.pct - a.pct);
  const bestWmaMark = marks[0] || null;

  const running = params.activities.filter((a) => a.sportCategory === 'Running');
  const habit = computeHabitAndCircadianProfile(running, { sport: 'Running' });
  const consistencyWeeks =
    habit.streaks.activeWeeklyConsistencyStreak >= 1
      ? habit.streaks.activeWeeklyConsistencyStreak
      : habit.streaks.longestWeeklyConsistencyStreak;

  const longDrifts = running
    .filter(
      (a) =>
        a.distanceMeters >= 11000 &&
        Number.isFinite(a.aerobicDecouplingPct) &&
        a.aerobicDecouplingPct > -5 &&
        a.aerobicDecouplingPct < 25
    )
    .map((a) => a.aerobicDecouplingPct)
    .sort((a, b) => a - b);
  const durabilityDriftPct =
    longDrifts.length > 0
      ? Math.round(longDrifts[Math.floor(longDrifts.length / 2)] * 10) / 10
      : null;

  if (params.isMinorU18) {
    return {
      age,
      sex,
      marks,
      bestWmaMark,
      consistencyWeeks,
      durabilityDriftPct,
      cohortDistributions: [],
      friendsStanding: [],
      cohortSuppressedForMinor: true,
    };
  }

  // Quiet anonymous cohort percentile curves (strictly calibrated needleFrac: better = further right!)
  const consistencyTopPct = Math.max(
    1,
    Math.min(95, Math.round(92 - Math.min(52, consistencyWeeks) * 1.75))
  );
  const driftTopPct =
    durabilityDriftPct !== null
      ? Math.max(2, Math.min(92, Math.round(durabilityDriftPct * 8.5 + 4)))
      : 50;
  const ageGradedTopPct = bestWmaMark
    ? Math.max(1, Math.min(96, Math.round(100 - Math.pow(bestWmaMark.pct / 90, 2.2) * 96)))
    : 50;

  const cohortDistributions: WmaCohortDistribution[] = [
    {
      id: 'consistency',
      title: 'Weekly consistency',
      topPct: consistencyTopPct,
      needleFrac: Math.max(0.08, Math.min(0.94, 1 - consistencyTopPct / 100)),
      caption: `${consistencyWeeks} ${consistencyWeeks === 1 ? 'week' : 'weeks'} unbroken`,
    },
    {
      id: 'durability',
      title: 'Long-run durability',
      topPct: driftTopPct,
      needleFrac: Math.max(0.08, Math.min(0.94, 1 - driftTopPct / 100)),
      caption:
        durabilityDriftPct !== null
          ? `${durabilityDriftPct.toFixed(1)}% cardiac drift`
          : 'Log 7+ mi HR runs',
    },
    {
      id: 'age_graded',
      title: bestWmaMark ? `${bestWmaMark.label} age-graded` : 'Age-graded score',
      topPct: ageGradedTopPct,
      needleFrac: Math.max(0.08, Math.min(0.94, 1 - ageGradedTopPct / 100)),
      caption: bestWmaMark ? `${bestWmaMark.pct.toFixed(1)}% WMA score` : 'Add a PR mark',
    },
  ];

  // Connected Friends Peer Standing (ranked alongside you!)
  const selfName = params.athleteProfile?.name || 'You';
  const selfInitials = selfName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase() || 'YO';

  const rawFriends: PeerStandingEntry[] = [
    {
      memberId: 'self',
      displayName: selfName,
      initials: selfInitials,
      publicHandle: params.selfPublicHandle,
      isSelf: true,
      wmaBestPct: bestWmaMark ? bestWmaMark.pct : null,
      consistencyWeeks,
      durabilityDriftPct,
      weeklyMiles: Math.round((params.selfWeeklyMiles || 0) * 10) / 10,
      rank: 1,
    },
    ...(params.podMembers || []).map((m) => ({
      memberId: m.memberId,
      displayName: m.displayName,
      initials: m.initials,
      publicHandle: m.publicHandle,
      isSelf: false,
      wmaBestPct: typeof m.wmaBestPct === 'number' ? m.wmaBestPct : null,
      consistencyWeeks: m.consistencyWeeks || 0,
      durabilityDriftPct: typeof m.durabilityDriftPct === 'number' ? m.durabilityDriftPct : null,
      weeklyMiles: m.weeklyMiles,
      rank: 1,
    })),
  ];

  rawFriends.sort((a, b) => {
    const wa = a.wmaBestPct ?? -1;
    const wb = b.wmaBestPct ?? -1;
    if (wa !== wb) return wb - wa;
    if (a.consistencyWeeks !== b.consistencyWeeks) return b.consistencyWeeks - a.consistencyWeeks;
    return b.weeklyMiles - a.weeklyMiles;
  });
  const friendsStanding = rawFriends.map((f, idx) => ({ ...f, rank: idx + 1 }));

  return {
    age,
    sex,
    marks,
    bestWmaMark,
    consistencyWeeks,
    durabilityDriftPct,
    cohortDistributions,
    friendsStanding,
    cohortSuppressedForMinor: false,
  };
}
