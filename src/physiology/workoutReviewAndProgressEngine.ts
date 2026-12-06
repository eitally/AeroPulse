import type {
  ActivityInterval,
  DistanceUnit,
  SessionCheckInRecord,
  SportCategory,
  UnifiedActivity,
} from '../types';
import { resolveActivityStartEpochMs } from '../utils/activityTimestamp';
import { formatDistance, formatPace, formatStopwatch } from '../utils/formatters';

export type SplitsMetricDeltaTone = 'FASTER' | 'SLOWER' | 'EVEN';

export interface ComputedActivitySplit {
  index: number;
  label: string;
  distanceMeters: number;
  durationSecs: number;
  paceSecsPerKm: number | null;
  gapSecsPerKm: number | null;
  elevGainMeters: number;
  elevLossMeters: number;
  netElevMeters: number;
  avgPower: number | null;
  avgHr: number | null;
  avgCadence: number | null;
  /** Percentage delta vs session average pace (negative = faster than average, positive = slower). */
  paceDeltaPct: number;
  paceDeltaSecsPerUnit: number;
  /** Signed intensity ratio for power/effort fallback when pace is absent. */
  powerDeltaPct: number;
  tone: SplitsMetricDeltaTone;
  startTimeSecs: number;
  endTimeSecs: number;
  startFrac: number;
  endFrac: number;
}

export interface WorkoutNotableItem {
  id: string;
  kind: 'PACE' | 'LOAD' | 'RANK' | 'ELEV' | 'SEGMENT';
  label: string;
  prime: boolean;
  targetActivityId?: string;
  actionHint?: 'OPEN_COMPARE' | 'OPEN_SEGMENT' | 'OPEN_ACTIVITY';
  segmentId?: string;
}

export interface Context90dPoint {
  activityId: string;
  name: string;
  date: string;
  startDateLocal: string;
  distanceMeters: number;
  movingTimeSecs: number;
  paceSecsPerKm: number | null;
  avgHr: number;
  trainingLoad: number;
  elevationGainMeters: number;
  isCurrent: boolean;
}

export interface SimilarDistanceRankEntry {
  rank: number;
  activityId: string;
  name: string;
  date: string;
  paceSecsPerKm: number;
  avgHr: number;
  trainingLoad: number;
  elevationGainMeters: number;
  isCurrent: boolean;
}

export interface Prior90DayContextResult {
  points90d: Context90dPoint[];
  avgLoad90d: number;
  avgPaceSecsPerKm90d: number | null;
  avgHr90d: number | null;
  similarRank: number | null;
  similarTotal: number;
  similarRuns: SimilarDistanceRankEntry[];
}

export interface AlignedComparePoint {
  stepIndex: number;
  frac: number;
  distanceMeters: number;
  label: string;
  paceASecsKm: number | null;
  paceBSecsKm: number | null;
  gapASecsKm: number | null;
  gapBSecsKm: number | null;
  powerA: number | null;
  powerB: number | null;
  hrA: number | null;
  hrB: number | null;
  elevAMeters: number | null;
  elevBMeters: number | null;
  /** Negative means Activity A is faster / ahead of Activity B at this point. */
  cumTimeDeltaSecs: number | null;
}

export interface CompareSplitDeltaRow {
  index: number;
  label: string;
  paceASecsKm: number | null;
  paceBSecsKm: number | null;
  durationASecs: number;
  durationBSecs: number;
  deltaSecs: number;
  cumDeltaSecs: number;
  elevDeltaMeters: number;
  powerDeltaW: number | null;
  hrDeltaBpm: number | null;
}

export interface HeadToHeadComparisonResult {
  actA: UnifiedActivity;
  actB: UnifiedActivity;
  alignedBy: 'DISTANCE' | 'PERCENT';
  commonDistanceMeters: number;
  points: AlignedComparePoint[];
  splitDeltas: CompareSplitDeltaRow[];
  summary: {
    paceDeltaSecsPerKm: number | null;
    timeDeltaAtCommonDistSecs: number | null;
    elevDeltaMeters: number;
    loadDeltaTss: number;
    hrDeltaBpm: number | null;
    powerDeltaW: number | null;
    efDelta: number | null;
  };
}

export interface CompareCandidateEntry {
  activity: UnifiedActivity;
  badge: 'PR Similar' | 'Recent Similar' | 'Shared Segment' | 'Same Sport';
}

export type SummaryPeriodMode = 'WEEK' | 'MONTH' | 'YEAR' | 'ALL';

export interface PeriodProgressOptions {
  period: SummaryPeriodMode;
  year: number;
  monthIndex: number; // 0..11
  sport: SportCategory | 'ALL';
  annualGoalMeters?: number;
  distanceUnit: DistanceUnit;
  schoolMode?: boolean;
  nowMs?: number;
}

export interface HeatmapBucketCell {
  bucketIndex: number;
  distanceMeters: number;
  loadTss: number;
  sessions: number;
  tier: 0 | 1 | 2 | 3 | 4;
  topActivityId: string | null;
  label: string;
}

export interface YearHeatmapRow {
  year: number;
  cells: HeatmapBucketCell[];
}

export interface ScatterActivityPoint {
  activityId: string;
  name: string;
  date: string;
  distanceMeters: number;
  movingTimeSecs: number;
  paceSecsPerKm: number;
  avgHr: number;
  trainingLoad: number;
  elevationGainMeters: number;
  isRecent90d: boolean;
  isLatest: boolean;
}

export interface PersonalRecordRow {
  bracketKey: string;
  label: string;
  targetMeters: number;
  activityId: string;
  activityName: string;
  date: string;
  bestSecs: number;
  paceSecsPerKm: number;
  displayTime: string;
  displayPace: string;
  attemptCount: number;
}

export interface PeriodProgressAnalyticsResult {
  periodLabel: string;
  totalDistanceMeters: number;
  activityCount: number;
  totalMovingSecs: number;
  avgPaceSecsPerKm: number | null;
  totalElevGainMeters: number;
  totalLoadTss: number;
  avgRunMeters: number;
  longestActivityId: string | null;
  longestDistanceMeters: number;
  amCount: number;
  pmCount: number;
  goalTargetMeters: number;
  goalProgressPct: number;
  remainingMeters: number;
  trailingYearlySeries: Array<{ label: string; valueMeters: number; loadTss: number; isCurrent: boolean }>;
  monthlySeries: Array<{ label: string; monthIdx: number; valueMeters: number; loadTss: number; isCurrent: boolean }>;
  weeklySeries: Array<{ label: string; valueMeters: number; loadTss: number; isCurrent: boolean }>;
  heatmapRows: YearHeatmapRow[];
  scatterPoints: ScatterActivityPoint[];
  personalRecords: PersonalRecordRow[];
  availableYears: number[];
}

const MILE_METERS = 1609.344;
const KM_METERS = 1000;
const DAY_MS = 86_400_000;

function resolveActivityEndEpochMs(act: UnifiedActivity): number {
  const start = resolveActivityStartEpochMs(act);
  if (!Number.isFinite(start) || start <= 0) return 0;
  return start + Math.max(0, Number(act.movingTimeSecs || 0)) * 1000;
}

/**
 * Finds activities finished within `windowHours` that have not yet been reviewed or dismissed.
 */
export function findPendingUnreviewedActivities(
  activities: UnifiedActivity[],
  sessionCheckIns: SessionCheckInRecord[] = [],
  nowMs: number = Date.now(),
  windowHours = 24
): UnifiedActivity[] {
  const minEpoch = nowMs - windowHours * 3_600_000;
  const maxEpoch = nowMs + 4 * 3_600_000; // absorb minor watch TZ skew

  const reviewedActivityIds = new Set<string>();
  const singleDateReviewed = new Map<string, boolean>();
  for (const ci of sessionCheckIns) {
    if (ci.activityId) reviewedActivityIds.add(ci.activityId);
    if (ci.rpe > 0 && ci.date) {
      singleDateReviewed.set(ci.date.slice(0, 10), true);
    }
  }

  const countByDate = new Map<string, number>();
  for (const act of activities) {
    const day = (act.startDateLocal || '').slice(0, 10);
    if (day) countByDate.set(day, (countByDate.get(day) || 0) + 1);
  }

  return activities
    .filter((act) => {
      if (act.quickLog?.reviewedAt || act.quickLog?.dismissedReviewAt) return false;
      if (act.quickLog && act.quickLog.rpe > 0) return false;
      if (reviewedActivityIds.has(act.id)) return false;

      const day = (act.startDateLocal || '').slice(0, 10);
      if (day && (countByDate.get(day) || 0) === 1 && singleDateReviewed.get(day)) {
        return false;
      }

      const endMs = resolveActivityEndEpochMs(act);
      return endMs >= minEpoch && endMs <= maxEpoch;
    })
    .sort((a, b) => resolveActivityEndEpochMs(b) - resolveActivityEndEpochMs(a));
}

function estimateGapSecsPerKm(rawPaceSecsKm: number, gradeFrac: number): number {
  if (!(rawPaceSecsKm > 0) || !Number.isFinite(gradeFrac)) return rawPaceSecsKm;
  // Minetti-style gentle Grade-Adjusted Pace approximation bounded cleanly
  const clampedGrade = Math.max(-0.25, Math.min(0.25, gradeFrac));
  const multiplier =
    clampedGrade >= 0
      ? 1 + clampedGrade * 3.1
      : Math.max(0.75, 1 + clampedGrade * 1.45);
  return Math.round(rawPaceSecsKm / multiplier);
}

function buildSplitFromIntervals(
  intervals: ActivityInterval[],
  sessionAvgPaceKm: number,
  sessionAvgPower: number,
  unitMeters: number
): ComputedActivitySplit[] {
  const totalDur = Math.max(
    1,
    intervals.reduce((acc, it) => acc + Math.max(1, it.durationSecs || 0), 0)
  );
  let elapsedCursor = 0;

  return intervals.map((it, idx) => {
    const dur = Math.max(1, Math.round(it.durationSecs || 1));
    const dist = Math.max(0, it.distanceMeters || 0);
    const paceSecsPerKm =
      it.avgPaceSecsPerKm && it.avgPaceSecsPerKm > 0
        ? Math.round(it.avgPaceSecsPerKm)
        : dist > 20
          ? Math.round(dur / (dist / 1000))
          : null;
    const avgPower =
      typeof it.avgWatts === 'number' && it.avgWatts > 0 ? Math.round(it.avgWatts) : null;
    const avgHr = typeof it.avgHr === 'number' && it.avgHr > 0 ? Math.round(it.avgHr) : null;
    const avgCadence =
      typeof it.avgCadence === 'number' && it.avgCadence > 0 ? Math.round(it.avgCadence) : null;

    let paceDeltaPct = 0;
    let paceDeltaSecsPerUnit = 0;
    if (paceSecsPerKm && sessionAvgPaceKm > 0) {
      paceDeltaPct = Number((((paceSecsPerKm - sessionAvgPaceKm) / sessionAvgPaceKm) * 100).toFixed(1));
      paceDeltaSecsPerUnit = Math.round(((paceSecsPerKm - sessionAvgPaceKm) * unitMeters) / 1000);
    }
    const powerDeltaPct =
      avgPower && sessionAvgPower > 0
        ? Number((((avgPower - sessionAvgPower) / sessionAvgPower) * 100).toFixed(1))
        : 0;

    const tone: SplitsMetricDeltaTone =
      paceSecsPerKm != null
        ? paceDeltaPct <= -1.2
          ? 'FASTER'
          : paceDeltaPct >= 1.2
            ? 'SLOWER'
            : 'EVEN'
        : powerDeltaPct >= 4
          ? 'FASTER'
          : powerDeltaPct <= -4
            ? 'SLOWER'
            : 'EVEN';

    const startTimeSecs = Math.round(it.startTimeSecs ?? elapsedCursor);
    const endTimeSecs = startTimeSecs + dur;
    elapsedCursor = endTimeSecs;

    return {
      index: idx,
      label: it.label || `S${idx + 1}`,
      distanceMeters: dist,
      durationSecs: dur,
      paceSecsPerKm,
      gapSecsPerKm: paceSecsPerKm,
      elevGainMeters: 0,
      elevLossMeters: 0,
      netElevMeters: 0,
      avgPower,
      avgHr,
      avgCadence,
      paceDeltaPct,
      paceDeltaSecsPerUnit,
      powerDeltaPct,
      tone,
      startTimeSecs,
      endTimeSecs,
      startFrac: startTimeSecs / totalDur,
      endFrac: endTimeSecs / totalDur,
    };
  });
}

/**
 * Computes dense split breakdowns with diverging delta vs session average, elevation gain/loss,
 * GAP, average power, HR, and cadence. Works from real streams or intervals without fabricated numbers.
 */
export function computeActivitySplits(
  activity: UnifiedActivity,
  distanceUnit: DistanceUnit
): ComputedActivitySplit[] {
  const unitMeters = distanceUnit === 'mi' ? MILE_METERS : KM_METERS;
  const sessionAvgPaceKm =
    activity.avgPaceSecsPerKm && activity.avgPaceSecsPerKm > 0
      ? activity.avgPaceSecsPerKm
      : activity.distanceMeters > 50 && activity.movingTimeSecs > 0
        ? Math.round(activity.movingTimeSecs / (activity.distanceMeters / 1000))
        : 0;
  const sessionAvgPower = activity.avgPower || 0;

  const s = activity.streams;
  if (s && Array.isArray(s.time) && s.time.length >= 6) {
    const n = s.time.length;
    const totalTimeSecs = Math.max(1, s.time[n - 1] - s.time[0]);

    // Distance-based slicing (1 mi or 1 km) if cumulative distance stream is valid
    const hasDistStream =
      Array.isArray(s.distance) && s.distance.length === n && (s.distance[n - 1] || 0) > 250;

    if (hasDistStream && s.distance) {
      const distArr = s.distance;
      const totalDist = distArr[n - 1] - distArr[0];
      const splitCount = Math.min(40, Math.max(1, Math.ceil(totalDist / unitMeters)));
      const splits: ComputedActivitySplit[] = [];

      let startIdx = 0;
      for (let sp = 0; sp < splitCount && startIdx < n - 1; sp++) {
        const targetEndDist = distArr[0] + Math.min(totalDist, (sp + 1) * unitMeters);
        let endIdx = startIdx;
        while (endIdx < n - 1 && distArr[endIdx] < targetEndDist) {
          endIdx++;
        }
        if (endIdx <= startIdx) endIdx = Math.min(n - 1, startIdx + 1);

        const segDist = Math.max(1, distArr[endIdx] - distArr[startIdx]);
        const segDur = Math.max(1, Math.round(s.time[endIdx] - s.time[startIdx]));
        const isPartial = segDist < unitMeters * 0.92;
        const unitPrefix = distanceUnit === 'mi' ? 'M' : 'K';
        const label = isPartial
          ? `${(segDist / unitMeters).toFixed(2)}`
          : `${unitPrefix}${sp + 1}`;

        let hrSum = 0;
        let hrCnt = 0;
        let powSum = 0;
        let powCnt = 0;
        let cadSum = 0;
        let cadCnt = 0;
        let gainM = 0;
        let lossM = 0;

        for (let k = startIdx; k <= endIdx; k++) {
          const hr = s.heartrate?.[k];
          if (hr != null && hr > 35) {
            hrSum += hr;
            hrCnt++;
          }
          const pw = s.watts?.[k];
          if (pw != null && pw >= 0) {
            powSum += pw;
            powCnt++;
          }
          const cad = s.cadence?.[k];
          if (cad != null && cad > 20) {
            cadSum += cad;
            cadCnt++;
          }
          if (k > startIdx && s.altitude && s.altitude[k] != null && s.altitude[k - 1] != null) {
            const dz = (s.altitude[k] as number) - (s.altitude[k - 1] as number);
            if (dz > 0.3) gainM += dz;
            else if (dz < -0.3) lossM += -dz;
          }
        }

        const paceSecsPerKm = segDist > 20 ? Math.round(segDur / (segDist / 1000)) : null;
        const netElev = Math.round(gainM - lossM);
        const gapSecsPerKm =
          paceSecsPerKm != null && activity.sportCategory === 'Running'
            ? estimateGapSecsPerKm(paceSecsPerKm, netElev / segDist)
            : paceSecsPerKm;

        const avgPower = powCnt > 0 ? Math.round(powSum / powCnt) : null;
        const avgHr = hrCnt > 0 ? Math.round(hrSum / hrCnt) : null;
        const avgCadence = cadCnt > 0 ? Math.round(cadSum / cadCnt) : null;

        let paceDeltaPct = 0;
        let paceDeltaSecsPerUnit = 0;
        if (paceSecsPerKm && sessionAvgPaceKm > 0) {
          paceDeltaPct = Number(
            (((paceSecsPerKm - sessionAvgPaceKm) / sessionAvgPaceKm) * 100).toFixed(1)
          );
          paceDeltaSecsPerUnit = Math.round(((paceSecsPerKm - sessionAvgPaceKm) * unitMeters) / 1000);
        }
        const powerDeltaPct =
          avgPower != null && sessionAvgPower > 0
            ? Number((((avgPower - sessionAvgPower) / sessionAvgPower) * 100).toFixed(1))
            : 0;

        const tone: SplitsMetricDeltaTone =
          paceDeltaPct <= -1.2 ? 'FASTER' : paceDeltaPct >= 1.2 ? 'SLOWER' : 'EVEN';

        const startTimeSecs = Math.round(s.time[startIdx] - s.time[0]);
        const endTimeSecs = Math.round(s.time[endIdx] - s.time[0]);

        splits.push({
          index: sp,
          label,
          distanceMeters: Math.round(segDist),
          durationSecs: segDur,
          paceSecsPerKm,
          gapSecsPerKm,
          elevGainMeters: Math.round(gainM),
          elevLossMeters: Math.round(lossM),
          netElevMeters: netElev,
          avgPower,
          avgHr,
          avgCadence,
          paceDeltaPct,
          paceDeltaSecsPerUnit,
          powerDeltaPct,
          tone,
          startTimeSecs,
          endTimeSecs,
          startFrac: startTimeSecs / totalTimeSecs,
          endFrac: endTimeSecs / totalTimeSecs,
        });

        startIdx = endIdx;
      }

      if (splits.length > 0) return splits;
    }

    // Time-bucketed split breakdown for non-GPS / HIIT / indoor activities with HR/Watt streams
    const bucketCount = Math.min(8, Math.max(4, Math.round(totalTimeSecs / 300)));
    const bucketDur = totalTimeSecs / bucketCount;
    const splits: ComputedActivitySplit[] = [];
    for (let b = 0; b < bucketCount; b++) {
      const i0 = Math.floor((b / bucketCount) * (n - 1));
      const i1 = Math.min(n - 1, Math.floor(((b + 1) / bucketCount) * (n - 1)));
      let hrSum = 0;
      let hrCnt = 0;
      let powSum = 0;
      let powCnt = 0;
      for (let k = i0; k <= i1; k++) {
        const hr = s.heartrate?.[k];
        if (hr != null && hr > 35) {
          hrSum += hr;
          hrCnt++;
        }
        const pw = s.watts?.[k];
        if (pw != null && pw >= 0) {
          powSum += pw;
          powCnt++;
        }
      }
      const avgHr = hrCnt > 0 ? Math.round(hrSum / hrCnt) : null;
      const avgPower = powCnt > 0 ? Math.round(powSum / powCnt) : null;
      const hrDeltaPct =
        avgHr && activity.avgHr > 0
          ? Number((((avgHr - activity.avgHr) / activity.avgHr) * 100).toFixed(1))
          : 0;
      const powerDeltaPct =
        avgPower && sessionAvgPower > 0
          ? Number((((avgPower - sessionAvgPower) / sessionAvgPower) * 100).toFixed(1))
          : hrDeltaPct;

      splits.push({
        index: b,
        label: `B${b + 1}`,
        distanceMeters: 0,
        durationSecs: Math.round(bucketDur),
        paceSecsPerKm: null,
        gapSecsPerKm: null,
        elevGainMeters: 0,
        elevLossMeters: 0,
        netElevMeters: 0,
        avgPower,
        avgHr,
        avgCadence: null,
        paceDeltaPct: hrDeltaPct,
        paceDeltaSecsPerUnit: 0,
        powerDeltaPct,
        tone: powerDeltaPct >= 3 ? 'FASTER' : powerDeltaPct <= -3 ? 'SLOWER' : 'EVEN',
        startTimeSecs: Math.round(b * bucketDur),
        endTimeSecs: Math.round((b + 1) * bucketDur),
        startFrac: b / bucketCount,
        endFrac: (b + 1) / bucketCount,
      });
    }
    return splits;
  }

  if (Array.isArray(activity.intervals) && activity.intervals.length > 0) {
    return buildSplitFromIntervals(
      activity.intervals,
      sessionAvgPaceKm,
      sessionAvgPower,
      unitMeters
    );
  }

  return [];
}

/**
 * Returns same-sport activities within +/-18% distance ordered fastest pace first.
 */
function collectSimilarDistanceRuns(
  activity: UnifiedActivity,
  allActivities: UnifiedActivity[]
): SimilarDistanceRankEntry[] {
  const dist = activity.distanceMeters || 0;
  if (dist < 400) return [];
  const low = dist * 0.82;
  const high = dist * 1.18;

  const candidates = allActivities.filter((a) => {
    if (a.sportCategory !== activity.sportCategory) return false;
    const d = a.distanceMeters || 0;
    const pace =
      a.avgPaceSecsPerKm && a.avgPaceSecsPerKm > 0
        ? a.avgPaceSecsPerKm
        : d > 100 && a.movingTimeSecs > 0
          ? a.movingTimeSecs / (d / 1000)
          : 0;
    return d >= low && d <= high && pace > 0;
  });

  const sorted = [...candidates]
    .map((a) => {
      const pace =
        a.avgPaceSecsPerKm && a.avgPaceSecsPerKm > 0
          ? Math.round(a.avgPaceSecsPerKm)
          : Math.round(a.movingTimeSecs / (a.distanceMeters / 1000));
      return {
        activityId: a.id,
        name: a.name,
        date: (a.startDateLocal || '').slice(0, 10),
        paceSecsPerKm: pace,
        avgHr: Math.round(a.avgHr || 0),
        trainingLoad: Math.round(a.trainingLoad || 0),
        elevationGainMeters: Math.round(a.elevationGainMeters || 0),
        isCurrent: a.id === activity.id,
      };
    })
    .sort((a, b) => a.paceSecsPerKm - b.paceSecsPerKm);

  return sorted.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Computes up to 4 high-signal notables (using canonical Load/TSS, Pace, Rank, Climbing, Segments — never Performance Index).
 */
export function computeWorkoutNotables(
  activity: UnifiedActivity,
  allActivities: UnifiedActivity[],
  distanceUnit: DistanceUnit
): WorkoutNotableItem[] {
  const notables: WorkoutNotableItem[] = [];
  const actMs = resolveActivityStartEpochMs(activity) || Date.now();
  const sameSport = allActivities.filter((a) => a.sportCategory === activity.sportCategory);

  // 1. Similar-distance ranking (#1 = PR, top 50 clickable rank)
  const similarRuns = collectSimilarDistanceRuns(activity, sameSport);
  const currentSimilar = similarRuns.find((r) => r.isCurrent);
  if (currentSimilar && similarRuns.length >= 2) {
    const fastestOther = similarRuns.find((r) => !r.isCurrent);
    const distLabel = formatDistance(activity.distanceMeters, distanceUnit, 1);
    notables.push({
      id: 'notable-similar-rank',
      kind: 'RANK',
      label:
        currentSimilar.rank === 1
          ? `Fastest ${distLabel} in archive`
          : `#${currentSimilar.rank} fastest of ${similarRuns.length} (~${distLabel})`,
      prime: currentSimilar.rank <= 3,
      targetActivityId: fastestOther?.activityId,
      actionHint: fastestOther ? 'OPEN_COMPARE' : 'OPEN_ACTIVITY',
    });
  }

  // 2. Trailing 90-day Load / TSS percentile
  const recent90d = sameSport.filter((a) => {
    const ms = resolveActivityStartEpochMs(a);
    return ms >= actMs - 90 * DAY_MS && ms <= actMs && (a.trainingLoad || 0) > 0;
  });
  if ((activity.trainingLoad || 0) > 0 && recent90d.length >= 4) {
    const lowerCount = recent90d.filter((a) => a.trainingLoad < activity.trainingLoad).length;
    const topPct = Math.max(1, Math.round((1 - lowerCount / recent90d.length) * 100));
    if (topPct <= 25) {
      notables.push({
        id: 'notable-load-90d',
        kind: 'LOAD',
        label: `Top ${topPct}% Load (${Math.round(activity.trainingLoad)} TSS · 90d)`,
        prime: topPct <= 10,
      });
    }
  }

  // 3. Fastest in 90d / 12m window for similar distance
  if (currentSimilar && similarRuns.length >= 2) {
    const currentPace = currentSimilar.paceSecsPerKm;
    const prior12mFastest = sameSport.some((a) => {
      if (a.id === activity.id) return false;
      const ms = resolveActivityStartEpochMs(a);
      if (ms < actMs - 365 * DAY_MS || ms > actMs) return false;
      if (a.distanceMeters < activity.distanceMeters * 0.85) return false;
      const p =
        a.avgPaceSecsPerKm ||
        (a.distanceMeters > 0 ? a.movingTimeSecs / (a.distanceMeters / 1000) : 0);
      return p > 0 && p <= currentPace;
    });
    if (!prior12mFastest && activity.sportCategory === 'Running') {
      notables.push({
        id: 'notable-fastest-year',
        kind: 'PACE',
        label: `Fastest ${formatDistance(activity.distanceMeters, distanceUnit, 1)} in 12 mo`,
        prime: true,
      });
    }
  }

  // 4. Segment PR notable
  const prSeg = (activity.segmentEfforts || []).find((seg) => seg.prRank === 1);
  if (prSeg) {
    notables.push({
      id: `notable-seg-${prSeg.segmentId}`,
      kind: 'SEGMENT',
      label: `Segment PR · ${prSeg.name}`,
      prime: true,
      segmentId: prSeg.segmentId,
      actionHint: 'OPEN_SEGMENT',
    });
  }

  // 5. Climbing notable in 30d
  if ((activity.elevationGainMeters || 0) >= 80) {
    const recent30dMaxElev = sameSport
      .filter((a) => {
        const ms = resolveActivityStartEpochMs(a);
        return a.id !== activity.id && ms >= actMs - 30 * DAY_MS && ms <= actMs;
      })
      .reduce((m, a) => Math.max(m, a.elevationGainMeters || 0), 0);
    if (activity.elevationGainMeters > recent30dMaxElev) {
      const gainStr =
        distanceUnit === 'mi'
          ? `+${Math.round(activity.elevationGainMeters * 3.28084)} ft`
          : `+${Math.round(activity.elevationGainMeters)} m`;
      notables.push({
        id: 'notable-elev-30d',
        kind: 'ELEV',
        label: `Most climbing in 30d (${gainStr})`,
        prime: false,
      });
    }
  }

  return notables.slice(0, 4);
}

/**
 * Returns trailing-90-day points + similar-distance ranked runs (every dot links to its Activity).
 */
export function computePrior90DayContext(
  activity: UnifiedActivity,
  allActivities: UnifiedActivity[]
): Prior90DayContextResult {
  const actMs = resolveActivityStartEpochMs(activity) || Date.now();
  const minMs = actMs - 90 * DAY_MS;

  const inWindow = allActivities
    .filter((a) => {
      if (a.sportCategory !== activity.sportCategory) return false;
      const ms = resolveActivityStartEpochMs(a);
      return ms >= minMs && ms <= actMs;
    })
    .sort((a, b) => resolveActivityStartEpochMs(a) - resolveActivityStartEpochMs(b));

  const points90d: Context90dPoint[] = inWindow.map((a) => ({
    activityId: a.id,
    name: a.name,
    date: (a.startDateLocal || '').slice(0, 10),
    startDateLocal: a.startDateLocal,
    distanceMeters: Math.round(a.distanceMeters || 0),
    movingTimeSecs: Math.round(a.movingTimeSecs || 0),
    paceSecsPerKm:
      a.avgPaceSecsPerKm && a.avgPaceSecsPerKm > 0
        ? Math.round(a.avgPaceSecsPerKm)
        : a.distanceMeters > 100 && a.movingTimeSecs > 0
          ? Math.round(a.movingTimeSecs / (a.distanceMeters / 1000))
          : null,
    avgHr: Math.round(a.avgHr || 0),
    trainingLoad: Math.round(a.trainingLoad || 0),
    elevationGainMeters: Math.round(a.elevationGainMeters || 0),
    isCurrent: a.id === activity.id,
  }));

  const priorOnly = points90d.filter((p) => !p.isCurrent);
  const loadPool = priorOnly.length > 0 ? priorOnly : points90d;
  const avgLoad90d =
    loadPool.length > 0
      ? Math.round(loadPool.reduce((acc, p) => acc + p.trainingLoad, 0) / loadPool.length)
      : 0;

  const pacePts = loadPool.filter((p) => p.paceSecsPerKm && p.paceSecsPerKm > 0);
  const avgPaceSecsPerKm90d =
    pacePts.length > 0
      ? Math.round(
          pacePts.reduce((acc, p) => acc + (p.paceSecsPerKm || 0), 0) / pacePts.length
        )
      : null;

  const hrPts = loadPool.filter((p) => p.avgHr > 40);
  const avgHr90d =
    hrPts.length > 0
      ? Math.round(hrPts.reduce((acc, p) => acc + p.avgHr, 0) / hrPts.length)
      : null;

  const similarRuns = collectSimilarDistanceRuns(activity, allActivities);
  const currentEntry = similarRuns.find((r) => r.isCurrent);

  return {
    points90d,
    avgLoad90d,
    avgPaceSecsPerKm90d,
    avgHr90d,
    similarRank: currentEntry?.rank ?? null,
    similarTotal: similarRuns.length,
    similarRuns,
  };
}

function sampleActivityStreamAtFrac(
  act: UnifiedActivity,
  frac: number,
  targetDistMeters: number | null
): {
  timeSecs: number | null;
  paceSecsKm: number | null;
  powerW: number | null;
  hr: number | null;
  elevM: number | null;
} {
  const s = act.streams;
  const fallbackPace =
    act.avgPaceSecsPerKm ||
    (act.distanceMeters > 50 && act.movingTimeSecs > 0
      ? Math.round(act.movingTimeSecs / (act.distanceMeters / 1000))
      : null);

  if (!s || !Array.isArray(s.time) || s.time.length < 2) {
    const estTime =
      targetDistMeters != null && act.distanceMeters > 50
        ? Math.round((targetDistMeters / act.distanceMeters) * (act.movingTimeSecs || 0))
        : Math.round(frac * (act.movingTimeSecs || 0));
    return {
      timeSecs: estTime,
      paceSecsKm: fallbackPace,
      powerW: act.avgPower ? Math.round(act.avgPower) : null,
      hr: act.avgHr > 40 ? Math.round(act.avgHr) : null,
      elevM: null,
    };
  }

  let idx = Math.min(s.time.length - 1, Math.max(0, Math.round(frac * (s.time.length - 1))));
  if (targetDistMeters != null && Array.isArray(s.distance) && s.distance.length === s.time.length) {
    const baseDist = s.distance[0] || 0;
    const goalDist = baseDist + targetDistMeters;
    // Binary search nearest index in s.distance
    let lo = 0;
    let hi = s.distance.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((s.distance[mid] || 0) < goalDist) lo = mid + 1;
      else hi = mid;
    }
    idx = lo;
  }

  const vel = s.velocitySmooth?.[idx];
  const paceSecsKm =
    vel != null && vel > 0.35
      ? Math.min(1200, Math.max(110, Math.round(1000 / vel)))
      : fallbackPace;
  const pow = s.watts?.[idx];
  const hr = s.heartrate?.[idx];
  const elev = s.altitude?.[idx];

  return {
    timeSecs: Math.round((s.time[idx] || 0) - (s.time[0] || 0)),
    paceSecsKm,
    powerW: pow != null && pow >= 0 ? Math.round(pow) : null,
    hr: hr != null && hr > 35 ? Math.round(hr) : null,
    elevM: elev != null && Number.isFinite(elev) ? Math.round(elev) : null,
  };
}

/**
 * Produces synchronized distance-aligned (or %-aligned) overlaid comparison series,
 * a cumulative ghost ahead/behind delta curve, and split-by-split deltas between Run A and Run B.
 */
export function computeHeadToHeadComparison(
  actA: UnifiedActivity,
  actB: UnifiedActivity,
  distanceUnit: DistanceUnit
): HeadToHeadComparisonResult {
  const alignByDistance = actA.distanceMeters > 300 && actB.distanceMeters > 300;
  const commonDistanceMeters = alignByDistance
    ? Math.min(actA.distanceMeters, actB.distanceMeters)
    : 0;

  const STEPS = 48;
  const points: AlignedComparePoint[] = [];

  for (let i = 0; i < STEPS; i++) {
    const frac = i / (STEPS - 1);
    const dMeters = alignByDistance ? Math.round(frac * commonDistanceMeters) : 0;
    const pA = sampleActivityStreamAtFrac(actA, frac, alignByDistance ? dMeters : null);
    const pB = sampleActivityStreamAtFrac(actB, frac, alignByDistance ? dMeters : null);
    const cumTimeDeltaSecs =
      pA.timeSecs != null && pB.timeSecs != null ? pA.timeSecs - pB.timeSecs : null;

    points.push({
      stepIndex: i,
      frac,
      distanceMeters: dMeters,
      label: alignByDistance
        ? formatDistance(dMeters, distanceUnit, 2)
        : `${Math.round(frac * 100)}%`,
      paceASecsKm: pA.paceSecsKm,
      paceBSecsKm: pB.paceSecsKm,
      gapASecsKm: pA.paceSecsKm,
      gapBSecsKm: pB.paceSecsKm,
      powerA: pA.powerW,
      powerB: pB.powerW,
      hrA: pA.hr,
      hrB: pB.hr,
      elevAMeters: pA.elevM,
      elevBMeters: pB.elevM,
      cumTimeDeltaSecs,
    });
  }

  const splitsA = computeActivitySplits(actA, distanceUnit);
  const splitsB = computeActivitySplits(actB, distanceUnit);
  const paceA =
    actA.avgPaceSecsPerKm ||
    (actA.distanceMeters > 0 ? Math.round(actA.movingTimeSecs / (actA.distanceMeters / 1000)) : null);
  const paceB =
    actB.avgPaceSecsPerKm ||
    (actB.distanceMeters > 0 ? Math.round(actB.movingTimeSecs / (actB.distanceMeters / 1000)) : null);

  const synthesizeEvenBaselineSplits = (
    template: ComputedActivitySplit[],
    act: UnifiedActivity,
    paceSecsKm: number | null
  ): ComputedActivitySplit[] => {
    if (template.length === 0 || !(act.distanceMeters > 300) || !(act.movingTimeSecs > 60) || !paceSecsKm) {
      return [];
    }
    const out: ComputedActivitySplit[] = [];
    let accDist = 0;
    let accTime = 0;
    for (const tpl of template) {
      if (accDist >= act.distanceMeters * 0.99) break;
      const segDist = Math.min(
        tpl.distanceMeters > 0 ? tpl.distanceMeters : act.distanceMeters / template.length,
        act.distanceMeters - accDist
      );
      if (segDist <= 10) break;
      const durSecs = Math.max(1, Math.round((segDist / 1000) * paceSecsKm));
      const elevGain = Math.round((segDist / act.distanceMeters) * (act.elevationGainMeters || 0));
      out.push({
        ...tpl,
        distanceMeters: Math.round(segDist),
        durationSecs: durSecs,
        paceSecsPerKm: paceSecsKm,
        gapSecsPerKm: paceSecsKm,
        elevGainMeters: elevGain,
        elevLossMeters: 0,
        netElevMeters: elevGain,
        avgPower: act.avgPower ? Math.round(act.avgPower) : null,
        avgHr: act.avgHr > 40 ? Math.round(act.avgHr) : null,
        avgCadence: act.avgCadence ? Math.round(act.avgCadence) : null,
        paceDeltaPct: 0,
        paceDeltaSecsPerUnit: 0,
        powerDeltaPct: 0,
        tone: 'EVEN',
        startTimeSecs: accTime,
        endTimeSecs: accTime + durSecs,
      });
      accDist += segDist;
      accTime += durSecs;
    }
    return out;
  };

  const effSplitsA =
    splitsA.length > 0 ? splitsA : synthesizeEvenBaselineSplits(splitsB, actA, paceA);
  const effSplitsB =
    splitsB.length > 0 ? splitsB : synthesizeEvenBaselineSplits(splitsA, actB, paceB);

  const splitRowsCount = Math.min(effSplitsA.length, effSplitsB.length);
  const splitDeltas: CompareSplitDeltaRow[] = [];
  let runningCumDelta = 0;

  for (let i = 0; i < splitRowsCount; i++) {
    const sa = effSplitsA[i];
    const sb = effSplitsB[i];
    const deltaSecs = sa.durationSecs - sb.durationSecs;
    runningCumDelta += deltaSecs;
    splitDeltas.push({
      index: i,
      label: sa.label,
      paceASecsKm: sa.paceSecsPerKm,
      paceBSecsKm: sb.paceSecsPerKm,
      durationASecs: sa.durationSecs,
      durationBSecs: sb.durationSecs,
      deltaSecs,
      cumDeltaSecs: runningCumDelta,
      elevDeltaMeters: sa.elevGainMeters - sb.elevGainMeters,
      powerDeltaW: sa.avgPower != null && sb.avgPower != null ? sa.avgPower - sb.avgPower : null,
      hrDeltaBpm: sa.avgHr != null && sb.avgHr != null ? sa.avgHr - sb.avgHr : null,
    });
  }

  const lastPt = points[points.length - 1];

  return {
    actA,
    actB,
    alignedBy: alignByDistance ? 'DISTANCE' : 'PERCENT',
    commonDistanceMeters,
    points,
    splitDeltas,
    summary: {
      paceDeltaSecsPerKm: paceA != null && paceB != null ? paceA - paceB : null,
      timeDeltaAtCommonDistSecs: lastPt?.cumTimeDeltaSecs ?? null,
      elevDeltaMeters: Math.round((actA.elevationGainMeters || 0) - (actB.elevationGainMeters || 0)),
      loadDeltaTss: Math.round((actA.trainingLoad || 0) - (actB.trainingLoad || 0)),
      hrDeltaBpm:
        actA.avgHr > 0 && actB.avgHr > 0 ? Math.round(actA.avgHr - actB.avgHr) : null,
      powerDeltaW:
        actA.avgPower && actB.avgPower ? Math.round(actA.avgPower - actB.avgPower) : null,
      efDelta:
        actA.efficiencyFactor > 0 && actB.efficiencyFactor > 0
          ? Number((actA.efficiencyFactor - actB.efficiencyFactor).toFixed(2))
          : null,
    },
  };
}

/**
 * Ranks ideal head-to-head comparison candidates for `activity` (PR similar, recent similar, shared segment, same sport).
 */
export function findBestCompareCandidates(
  activity: UnifiedActivity,
  allActivities: UnifiedActivity[]
): CompareCandidateEntry[] {
  const others = allActivities.filter(
    (a) => a.id !== activity.id && a.sportCategory === activity.sportCategory
  );
  if (others.length === 0) return [];

  const result: CompareCandidateEntry[] = [];
  const usedIds = new Set<string>();

  const similar = collectSimilarDistanceRuns(activity, allActivities).filter((r) => !r.isCurrent);
  const fastestSimilar = similar[0];
  if (fastestSimilar) {
    const match = others.find((a) => a.id === fastestSimilar.activityId);
    if (match) {
      result.push({ activity: match, badge: 'PR Similar' });
      usedIds.add(match.id);
    }
  }

  const mostRecentSimilar = [...similar].sort((a, b) => b.date.localeCompare(a.date))[0];
  if (mostRecentSimilar && !usedIds.has(mostRecentSimilar.activityId)) {
    const match = others.find((a) => a.id === mostRecentSimilar.activityId);
    if (match) {
      result.push({ activity: match, badge: 'Recent Similar' });
      usedIds.add(match.id);
    }
  }

  const actSegIds = new Set((activity.segmentEfforts || []).map((s) => String(s.segmentId)));
  if (actSegIds.size > 0) {
    const segMatch = others
      .filter(
        (a) =>
          !usedIds.has(a.id) &&
          (a.segmentEfforts || []).some((s) => actSegIds.has(String(s.segmentId)))
      )
      .sort((a, b) => resolveActivityStartEpochMs(b) - resolveActivityStartEpochMs(a))[0];
    if (segMatch) {
      result.push({ activity: segMatch, badge: 'Shared Segment' });
      usedIds.add(segMatch.id);
    }
  }

  const rest = others
    .filter((a) => !usedIds.has(a.id))
    .sort((a, b) => resolveActivityStartEpochMs(b) - resolveActivityStartEpochMs(a));
  for (const act of rest.slice(0, 30)) {
    result.push({ activity: act, badge: 'Same Sport' });
  }

  return result;
}

const MONTH_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const ROAD_PR_BRACKETS = [
  { key: '1mi', label: '1 mile', targetMeters: 1609.344, min: 1500, max: 1750 },
  { key: '2mi', label: '2 mile', targetMeters: 3218.688, min: 3000, max: 3500 },
  { key: '5k', label: '5 km', targetMeters: 5000, min: 4750, max: 5350 },
  { key: '5mi', label: '5 mile', targetMeters: 8046.72, min: 7650, max: 8500 },
  { key: '10k', label: '10 km', targetMeters: 10000, min: 9500, max: 10600 },
  { key: '10mi', label: '10 mile', targetMeters: 16093.44, min: 15300, max: 16900 },
  { key: 'hm', label: 'Half Marathon', targetMeters: 21097.5, min: 20200, max: 22200 },
  { key: 'mar', label: 'Marathon', targetMeters: 42195, min: 40500, max: 44000 },
];

const SCHOOL_TRACK_PR_BRACKETS = [
  { key: '800m', label: '800m', targetMeters: 800, min: 760, max: 840 },
  { key: '1600m', label: '1600m / Mile', targetMeters: 1609.344, min: 1480, max: 1700 },
  { key: '3200m', label: '3200m / 2 Mi', targetMeters: 3218.688, min: 2950, max: 3400 },
  { key: '5k', label: '5K XC / Road', targetMeters: 5000, min: 4700, max: 5350 },
];

/**
 * Computes Smashrun-inspired period analytics (`Week | Month | Year | All Time`),
 * consistency heatmap across years, clickable Pace-vs-Distance scatter, and PR ladder.
 */
export function computePeriodProgressAnalytics(
  activities: UnifiedActivity[],
  options: PeriodProgressOptions
): PeriodProgressAnalyticsResult {
  const {
    period,
    year,
    monthIndex,
    sport,
    annualGoalMeters = 0,
    distanceUnit,
    schoolMode = false,
    nowMs = Date.now(),
  } = options;

  const sportFiltered =
    sport === 'ALL' ? activities : activities.filter((a) => a.sportCategory === sport);

  const yearsSet = new Set<number>([year]);
  for (const a of sportFiltered) {
    const y = Number((a.startDateLocal || '').slice(0, 4));
    if (Number.isFinite(y) && y >= 2005 && y <= 2040) yearsSet.add(y);
  }
  const availableYears = Array.from(yearsSet).sort((a, b) => b - a);

  const nowDate = new Date(nowMs);
  const currentWeekStartMs = nowMs - 6 * DAY_MS;

  const periodActs = sportFiltered.filter((a) => {
    const dayStr = (a.startDateLocal || '').slice(0, 10);
    if (!dayStr) return false;
    const y = Number(dayStr.slice(0, 4));
    const m = Number(dayStr.slice(5, 7)) - 1;
    if (period === 'ALL') return true;
    if (period === 'YEAR') return y === year;
    if (period === 'MONTH') return y === year && m === monthIndex;
    // WEEK: rolling last 7 days ending today
    const ms = resolveActivityStartEpochMs(a);
    return ms >= currentWeekStartMs && ms <= nowMs + 12 * 3_600_000;
  });

  const periodLabel =
    period === 'WEEK'
      ? 'Last 7 Days'
      : period === 'MONTH'
        ? `${MONTH_SHORT[monthIndex] || 'DEC'} ${year}`
        : period === 'YEAR'
          ? `${year} YTD`
          : 'All Time';

  let totalDistanceMeters = 0;
  let totalMovingSecs = 0;
  let totalElevGainMeters = 0;
  let totalLoadTss = 0;
  let longestActivityId: string | null = null;
  let longestDistanceMeters = 0;
  let amCount = 0;
  let pmCount = 0;

  for (const a of periodActs) {
    totalDistanceMeters += a.distanceMeters || 0;
    totalMovingSecs += a.movingTimeSecs || 0;
    totalElevGainMeters += a.elevationGainMeters || 0;
    totalLoadTss += a.trainingLoad || 0;
    if ((a.distanceMeters || 0) > longestDistanceMeters) {
      longestDistanceMeters = a.distanceMeters || 0;
      longestActivityId = a.id;
    }
    const hour = Number((a.startDateLocal || '').slice(11, 13));
    if (Number.isFinite(hour)) {
      if (hour < 12) amCount++;
      else pmCount++;
    }
  }

  const runOnlyActs =
    sport === 'ALL'
      ? periodActs.filter((a) => a.sportCategory === 'Running')
      : periodActs;
  const runDistanceMeters = runOnlyActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0);
  const runMovingSecs = runOnlyActs.reduce((acc, a) => acc + (a.movingTimeSecs || 0), 0);

  const avgPaceSecsPerKm =
    runDistanceMeters > 50 && runMovingSecs > 0
      ? Math.round(runMovingSecs / (runDistanceMeters / 1000))
      : totalDistanceMeters > 50 && totalMovingSecs > 0
        ? Math.round(totalMovingSecs / (totalDistanceMeters / 1000))
        : null;

  const avgRunMeters = periodActs.length > 0 ? Math.round(totalDistanceMeters / periodActs.length) : 0;

  const defaultGoal = distanceUnit === 'mi' ? 1000 * MILE_METERS : 1600 * KM_METERS;
  const resolvedGoalMeters = annualGoalMeters > 0 ? annualGoalMeters : defaultGoal;
  const ytdYearDist = sportFiltered
    .filter((a) => Number((a.startDateLocal || '').slice(0, 4)) === year)
    .reduce((acc, a) => acc + (a.distanceMeters || 0), 0);
  const goalProgressPct =
    resolvedGoalMeters > 0
      ? Math.min(100, Number(((ytdYearDist / resolvedGoalMeters) * 100).toFixed(1)))
      : 0;
  const remainingMeters = Math.max(0, Math.round(resolvedGoalMeters - ytdYearDist));

  // Yearly series (trailing bars)
  const trailingYears = [...availableYears].sort((a, b) => a - b).slice(-9);
  const trailingYearlySeries = trailingYears.map((yr) => {
    const yrActs = sportFiltered.filter((a) => Number((a.startDateLocal || '').slice(0, 4)) === yr);
    return {
      label: String(yr).slice(-2),
      valueMeters: Math.round(yrActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0)),
      loadTss: Math.round(yrActs.reduce((acc, a) => acc + (a.trainingLoad || 0), 0)),
      isCurrent: yr === year,
    };
  });

  // Monthly series for selectedYear
  const monthlySeries = MONTH_SHORT.map((lbl, idx) => {
    const mActs = sportFiltered.filter((a) => {
      const ds = (a.startDateLocal || '').slice(0, 10);
      return Number(ds.slice(0, 4)) === year && Number(ds.slice(5, 7)) - 1 === idx;
    });
    return {
      label: lbl[0],
      monthIdx: idx,
      valueMeters: Math.round(mActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0)),
      loadTss: Math.round(mActs.reduce((acc, a) => acc + (a.trainingLoad || 0), 0)),
      isCurrent: idx === (period === 'MONTH' ? monthIndex : nowDate.getMonth()),
    };
  });

  // Recent 10 rolling weeks
  const weeklySeries: Array<{ label: string; valueMeters: number; loadTss: number; isCurrent: boolean }> = [];
  for (let w = 9; w >= 0; w--) {
    const wEnd = nowMs - w * 7 * DAY_MS;
    const wStart = wEnd - 6 * DAY_MS;
    const wActs = sportFiltered.filter((a) => {
      const ms = resolveActivityStartEpochMs(a);
      return ms >= wStart && ms <= wEnd + DAY_MS;
    });
    const dt = new Date(wEnd);
    weeklySeries.push({
      label: `${dt.getMonth() + 1}/${dt.getDate()}`,
      valueMeters: Math.round(wActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0)),
      loadTss: Math.round(wActs.reduce((acc, a) => acc + (a.trainingLoad || 0), 0)),
      isCurrent: w === 0,
    });
  }

  // Consistency Heatmap: top 4 years × 24 half-month blocks (2 cols per month)
  const heatmapYears = availableYears.slice(0, 4);
  const heatmapRows: YearHeatmapRow[] = heatmapYears.map((yr) => {
    const cells: HeatmapBucketCell[] = [];
    for (let m = 0; m < 12; m++) {
      for (let half = 0; half < 2; half++) {
        const minDay = half === 0 ? 1 : 16;
        const maxDay = half === 0 ? 15 : 31;
        const bucketActs = sportFiltered.filter((a) => {
          const ds = (a.startDateLocal || '').slice(0, 10);
          const ay = Number(ds.slice(0, 4));
          const am = Number(ds.slice(5, 7)) - 1;
          const ad = Number(ds.slice(8, 10));
          return ay === yr && am === m && ad >= minDay && ad <= maxDay;
        });
        const distM = Math.round(bucketActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0));
        const loadTss = Math.round(bucketActs.reduce((acc, a) => acc + (a.trainingLoad || 0), 0));
        const topAct = [...bucketActs].sort(
          (a, b) => (b.distanceMeters || 0) - (a.distanceMeters || 0)
        )[0];
        const tier: 0 | 1 | 2 | 3 | 4 =
          distM >= 45_000 || loadTss >= 420
            ? 4
            : distM >= 25_000 || loadTss >= 240
              ? 3
              : distM >= 10_000 || loadTss >= 100
                ? 2
                : bucketActs.length > 0
                  ? 1
                  : 0;
        cells.push({
          bucketIndex: m * 2 + half,
          distanceMeters: distM,
          loadTss,
          sessions: bucketActs.length,
          tier,
          topActivityId: topAct?.id ?? null,
          label: `${MONTH_SHORT[m]} ${minDay}–${maxDay}, ${yr}`,
        });
      }
    }
    return { year: yr, cells };
  });

  // Clickable Pace-vs-Distance Scatter across scope (falls back to all sportFiltered in Week mode so scatter is rich)
  const scatterSource = period === 'WEEK' ? sportFiltered : periodActs;
  const recentThresholdMs = nowMs - 90 * DAY_MS;
  const sortedByRecency = [...scatterSource]
    .filter((a) => (a.distanceMeters || 0) > 400 && (a.movingTimeSecs || 0) > 60)
    .sort((a, b) => resolveActivityStartEpochMs(b) - resolveActivityStartEpochMs(a));
  const latestActId = sortedByRecency[0]?.id;

  const scatterPoints: ScatterActivityPoint[] = sortedByRecency.slice(0, 140).map((a) => {
    const pace =
      a.avgPaceSecsPerKm && a.avgPaceSecsPerKm > 0
        ? Math.round(a.avgPaceSecsPerKm)
        : Math.round(a.movingTimeSecs / (a.distanceMeters / 1000));
    const ms = resolveActivityStartEpochMs(a);
    return {
      activityId: a.id,
      name: a.name,
      date: (a.startDateLocal || '').slice(0, 10),
      distanceMeters: Math.round(a.distanceMeters),
      movingTimeSecs: Math.round(a.movingTimeSecs),
      paceSecsPerKm: pace,
      avgHr: Math.round(a.avgHr || 0),
      trainingLoad: Math.round(a.trainingLoad || 0),
      elevationGainMeters: Math.round(a.elevationGainMeters || 0),
      isRecent90d: ms >= recentThresholdMs,
      isLatest: a.id === latestActId,
    };
  });

  // Exact Personal Records Ladder
  const brackets = schoolMode ? SCHOOL_TRACK_PR_BRACKETS : ROAD_PR_BRACKETS;
  const personalRecords: PersonalRecordRow[] = [];
  const runPool = sport === 'Cycling' ? sportFiltered : activities.filter((a) => a.sportCategory === 'Running');

  for (const br of brackets) {
    const matching = runPool.filter(
      (a) =>
        (a.officialRaceData &&
          Math.abs(a.officialRaceData.eventDistanceMeters - br.targetMeters) <= br.targetMeters * 0.06) ||
        (a.distanceMeters >= br.min && a.distanceMeters <= br.max && a.movingTimeSecs > 30)
    );
    if (matching.length === 0) continue;

    let bestAct = matching[0];
    let bestSecs = Number.POSITIVE_INFINITY;
    for (const m of matching) {
      const secs =
        m.officialRaceData && m.officialRaceData.fatTimeSecs > 0
          ? m.officialRaceData.fatTimeSecs
          : m.movingTimeSecs;
      if (secs > 0 && secs < bestSecs) {
        bestSecs = secs;
        bestAct = m;
      }
    }
    if (!Number.isFinite(bestSecs)) continue;
    const paceKm = Math.round(bestSecs / (br.targetMeters / 1000));
    personalRecords.push({
      bracketKey: br.key,
      label: br.label,
      targetMeters: br.targetMeters,
      activityId: bestAct.id,
      activityName: bestAct.name,
      date: (bestAct.startDateLocal || '').slice(0, 10),
      bestSecs: Math.round(bestSecs),
      paceSecsPerKm: paceKm,
      displayTime: bestAct.officialRaceData?.displayFatTime || formatStopwatch(Math.round(bestSecs)),
      displayPace: formatPace(paceKm, distanceUnit),
      attemptCount: matching.length,
    });
  }

  return {
    periodLabel,
    totalDistanceMeters: Math.round(totalDistanceMeters),
    activityCount: periodActs.length,
    totalMovingSecs: Math.round(totalMovingSecs),
    avgPaceSecsPerKm,
    totalElevGainMeters: Math.round(totalElevGainMeters),
    totalLoadTss: Math.round(totalLoadTss),
    avgRunMeters,
    longestActivityId,
    longestDistanceMeters: Math.round(longestDistanceMeters),
    amCount,
    pmCount,
    goalTargetMeters: Math.round(resolvedGoalMeters),
    goalProgressPct,
    remainingMeters,
    trailingYearlySeries,
    monthlySeries,
    weeklySeries,
    heatmapRows,
    scatterPoints,
    personalRecords,
    availableYears,
  };
}
