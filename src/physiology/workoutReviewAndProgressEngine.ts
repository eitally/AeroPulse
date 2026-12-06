import type {
  ActivityInterval,
  AthleteProfile,
  DistanceUnit,
  SessionCheckInRecord,
  SportCategory,
  UnifiedActivity,
} from '../types';
import { resolveActivityStartEpochMs } from '../utils/activityTimestamp';
import { formatDistance, formatPace, formatStopwatch } from '../utils/formatters';
import { computeSlidingWindowPeaks } from './mmpCurves';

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
  avgGradePct: number;
  avgPower: number | null;
  avgHr: number | null;
  avgCadence: number | null;
  splitEf: number | null;
  strideLengthMeters: number | null;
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
  elevDeltaMeters: number | null;
  powerDeltaW: number | null;
  hrDeltaBpm: number | null;
  startFrac: number;
  endFrac: number;
}

export interface HeadToHeadComparisonResult {
  actA: UnifiedActivity;
  actB: UnifiedActivity;
  runBHasStreams: boolean;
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
  activityIds: string[];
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
  sportCategory: SportCategory;
  distanceMeters: number;
  movingTimeSecs: number;
  paceSecsPerKm: number;
  avgHr: number;
  trainingLoad: number;
  elevationGainMeters: number;
  efficiencyFactor: number | null;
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

export interface PeriodBarBucket {
  label: string;
  valueMeters: number;
  loadTss: number;
  movingSecs: number;
  sessionCount: number;
  activityIds: string[];
  isCurrent: boolean;
  monthIdx?: number;
}

export interface PeriodProgressAnalyticsResult {
  periodLabel: string;
  totalDistanceMeters: number;
  runDistanceMeters: number;
  bikeDistanceMeters: number;
  runCount: number;
  bikeCount: number;
  activityCount: number;
  totalMovingSecs: number;
  avgPaceSecsPerKm: number | null;
  totalElevGainMeters: number;
  totalLoadTss: number;
  weeklyAvgTss: number;
  periodDeltaPct: number | null;
  prevPeriodLabel: string | null;
  avgRunMeters: number;
  longestActivityId: string | null;
  longestDistanceMeters: number;
  longestRunActivityId: string | null;
  longestRunDistanceMeters: number;
  activeSpanWeeks: number;
  amCount: number;
  pmCount: number;
  goalTargetMeters: number;
  goalProgressPct: number;
  remainingMeters: number;
  trailingYearlySeries: PeriodBarBucket[];
  monthlySeries: Array<PeriodBarBucket & { monthIdx: number }>;
  weeklySeries: PeriodBarBucket[];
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

function computeSplitEfAndStride(
  distMeters: number,
  durSecs: number,
  avgPower: number | null,
  avgHr: number | null,
  avgCadence: number | null,
  sport: SportCategory,
  gapSecsPerKm?: number | null
): { splitEf: number | null; strideLengthMeters: number | null } {
  let splitEf: number | null = null;
  if (avgHr && avgHr > 45 && durSecs > 10) {
    if (sport === 'Cycling' && avgPower && avgPower > 20) {
      splitEf = Number((avgPower / avgHr).toFixed(2));
    } else if (sport === 'Running' && gapSecsPerKm && gapSecsPerKm > 60) {
      // Grade-adjusted speed (m/min) normalized by HR removes terrain bias from split EF
      const gapSpeedMpm = (1000 / gapSecsPerKm) * 60;
      splitEf = Number((gapSpeedMpm / avgHr).toFixed(2));
    } else if (distMeters > 20) {
      const speedMpm = distMeters / (durSecs / 60);
      splitEf = Number((speedMpm / avgHr).toFixed(2));
    }
  }
  let strideLengthMeters: number | null = null;
  if (sport === 'Running' && avgCadence && avgCadence > 25 && distMeters > 20 && durSecs > 10) {
    // Strava/Garmin running cadence may arrive as single-foot cycles (~75-95) or full SPM (~150-190).
    const spm = avgCadence < 120 ? avgCadence * 2 : avgCadence;
    const stride = ((distMeters / durSecs) * 60) / spm;
    if (stride >= 0.45 && stride <= 2.75) {
      strideLengthMeters = Number(stride.toFixed(2));
    }
  }
  return { splitEf, strideLengthMeters };
}

function smoothAltitudeArray(raw: Array<number | null | undefined>): number[] | null {
  const n = raw.length;
  if (n === 0) return null;
  let validCount = 0;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let cnt = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
      const v = raw[j];
      if (typeof v === 'number' && Number.isFinite(v)) {
        sum += v;
        cnt++;
      }
    }
    if (cnt > 0) {
      validCount++;
      out[i] = sum / cnt;
    } else {
      out[i] = Number.NaN;
    }
  }
  return validCount >= 2 ? out : null;
}

function buildSplitFromIntervals(
  intervals: ActivityInterval[],
  sessionAvgPaceKm: number,
  sessionAvgPower: number,
  unitMeters: number,
  sport: SportCategory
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
    const { splitEf, strideLengthMeters } = computeSplitEfAndStride(
      dist,
      dur,
      avgPower,
      avgHr,
      avgCadence,
      sport
    );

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
      avgGradePct: 0,
      avgPower,
      avgHr,
      avgCadence,
      splitEf,
      strideLengthMeters,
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

      const smoothedAlt =
        Array.isArray(s.altitude) && s.altitude.length === n ? smoothAltitudeArray(s.altitude) : null;

      let startIdx = 0;
      let prevEndDist = distArr[0] || 0;
      let prevEndTimeSecs = s.time[0] || 0;
      for (let sp = 0; sp < splitCount && startIdx < n - 1; sp++) {
        const targetEndDist = distArr[0] + Math.min(totalDist, (sp + 1) * unitMeters);
        let endIdx = startIdx;
        while (endIdx < n - 1 && distArr[endIdx] < targetEndDist) {
          endIdx++;
        }
        if (endIdx <= startIdx) endIdx = Math.min(n - 1, startIdx + 1);

        let exactEndTime = s.time[endIdx] || 0;
        let actualEndDist = distArr[endIdx] || prevEndDist;
        if (
          endIdx > startIdx &&
          distArr[endIdx] > targetEndDist &&
          distArr[endIdx] > distArr[endIdx - 1]
        ) {
          const prevD = distArr[endIdx - 1];
          const frac = Math.max(
            0,
            Math.min(1, (targetEndDist - prevD) / Math.max(1e-3, distArr[endIdx] - prevD))
          );
          exactEndTime =
            (s.time[endIdx - 1] || 0) + frac * ((s.time[endIdx] || 0) - (s.time[endIdx - 1] || 0));
          actualEndDist = targetEndDist;
        }

        const segDist = Math.max(1, actualEndDist - prevEndDist);
        const segDur = Math.max(1, Math.round(exactEndTime - prevEndTimeSecs));
        const splitStartTimeRel = prevEndTimeSecs - s.time[0];
        const splitEndTimeRel = exactEndTime - s.time[0];
        prevEndDist = actualEndDist;
        prevEndTimeSecs = exactEndTime;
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

        // 0.8m hysteresis band filters 1Hz barometric/GPS jitter while preserving gentle continuous grades
        let anchorAlt =
          smoothedAlt && Number.isFinite(smoothedAlt[startIdx]) ? smoothedAlt[startIdx] : Number.NaN;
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
          if (smoothedAlt && Number.isFinite(smoothedAlt[k])) {
            if (!Number.isFinite(anchorAlt)) {
              anchorAlt = smoothedAlt[k];
            } else {
              const dz = smoothedAlt[k] - anchorAlt;
              if (dz >= 0.8) {
                gainM += dz;
                anchorAlt = smoothedAlt[k];
              } else if (dz <= -0.8) {
                lossM += -dz;
                anchorAlt = smoothedAlt[k];
              }
            }
          }
        }

        // Preserve gentle endpoint net delta if sub-threshold slope never crossed hysteresis inside a short split
        let unroundedNet = gainM - lossM;
        if (smoothedAlt && Number.isFinite(smoothedAlt[startIdx]) && Number.isFinite(smoothedAlt[endIdx])) {
          const endNet = smoothedAlt[endIdx] - smoothedAlt[startIdx];
          if (gainM === 0 && lossM === 0 && Math.abs(endNet) >= 0.4) {
            if (endNet > 0) gainM = endNet;
            else lossM = -endNet;
            unroundedNet = endNet;
          }
        }

        const paceSecsPerKm = segDist > 20 ? Math.round(segDur / (segDist / 1000)) : null;
        const netElev = Math.round(unroundedNet);
        const avgGradePct = Number(((unroundedNet / Math.max(10, segDist)) * 100).toFixed(1));
        const gapSecsPerKm =
          paceSecsPerKm != null && activity.sportCategory === 'Running'
            ? estimateGapSecsPerKm(paceSecsPerKm, unroundedNet / segDist)
            : paceSecsPerKm;

        const avgPower = powCnt > 0 ? Math.round(powSum / powCnt) : null;
        const avgHr = hrCnt > 0 ? Math.round(hrSum / hrCnt) : null;
        const avgCadence = cadCnt > 0 ? Math.round(cadSum / cadCnt) : null;
        const { splitEf, strideLengthMeters } = computeSplitEfAndStride(
          segDist,
          segDur,
          avgPower,
          avgHr,
          avgCadence,
          activity.sportCategory,
          gapSecsPerKm
        );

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

        const startTimeSecs = Math.round(splitStartTimeRel);
        const endTimeSecs = Math.round(splitEndTimeRel);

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
          avgGradePct,
          avgPower,
          avgHr,
          avgCadence,
          splitEf,
          strideLengthMeters,
          paceDeltaPct,
          paceDeltaSecsPerUnit,
          powerDeltaPct,
          tone,
          startTimeSecs,
          endTimeSecs,
          startFrac: splitStartTimeRel / totalTimeSecs,
          endFrac: splitEndTimeRel / totalTimeSecs,
        });

        startIdx = endIdx > startIdx && distArr[endIdx] > targetEndDist ? endIdx - 1 : endIdx;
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

      const { splitEf } = computeSplitEfAndStride(
        0,
        Math.round(bucketDur),
        avgPower,
        avgHr,
        null,
        activity.sportCategory
      );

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
        avgGradePct: 0,
        avgPower,
        avgHr,
        avgCadence: null,
        splitEf,
        strideLengthMeters: null,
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
      unitMeters,
      activity.sportCategory
    );
  }

  return [];
}

export interface SessionPeakEffortChip {
  durationSecs: number;
  label: string;
  valueDisplay: string;
  startSec: number;
  endSec: number;
  startFrac: number;
  endFrac: number;
}

export interface SessionPacingAndPeaksSummary {
  firstHalfPaceSecsKm: number | null;
  secondHalfPaceSecsKm: number | null;
  pacingDeltaPct: number | null;
  pacingVerdict: 'Negative Split' | 'Even Split' | 'Positive Fade' | null;
  paceCvPct: number | null;
  decouplingPct: number | null;
  wPrimeMinPct: number | null;
  hrr60Bpm: number | null;
  peakEfforts: SessionPeakEffortChip[];
}

/**
 * Computes session-level exercise-science diagnostics (1st vs 2nd half split/fade, pacing CV%,
 * aerobic decoupling, Skiba W' reserve nadir, HRR60 recovery, and peak 1m/5m/20m windows).
 */
export function computeSessionPacingAndPeaks(
  activity: UnifiedActivity,
  distanceUnit: DistanceUnit,
  profile?: AthleteProfile
): SessionPacingAndPeaksSummary {
  const splits = computeActivitySplits(activity, distanceUnit);
  const fullPacedSplits = splits.filter(
    (s) => s.paceSecsPerKm != null && s.distanceMeters >= 350 && s.durationSecs >= 45
  );

  let firstHalfPaceSecsKm: number | null = null;
  let secondHalfPaceSecsKm: number | null = null;
  let pacingDeltaPct: number | null = null;
  let pacingVerdict: 'Negative Split' | 'Even Split' | 'Positive Fade' | null = null;
  let paceCvPct: number | null = null;

  if (fullPacedSplits.length >= 2) {
    const mid = Math.floor(fullPacedSplits.length / 2);
    const first = fullPacedSplits.slice(0, mid);
    const second = fullPacedSplits.slice(mid);
    const dist1 = first.reduce((acc, s) => acc + s.distanceMeters, 0);
    const dur1 = first.reduce((acc, s) => acc + s.durationSecs, 0);
    const dist2 = second.reduce((acc, s) => acc + s.distanceMeters, 0);
    const dur2 = second.reduce((acc, s) => acc + s.durationSecs, 0);
    if (dist1 > 100 && dist2 > 100) {
      firstHalfPaceSecsKm = Math.round(dur1 / (dist1 / 1000));
      secondHalfPaceSecsKm = Math.round(dur2 / (dist2 / 1000));
      // Positive % here means 2nd half was slower (fade); negative % means 2nd half was faster (negative split)
      pacingDeltaPct = Number(
        (((secondHalfPaceSecsKm - firstHalfPaceSecsKm) / firstHalfPaceSecsKm) * 100).toFixed(1)
      );
      pacingVerdict =
        pacingDeltaPct <= -1.2
          ? 'Negative Split'
          : pacingDeltaPct >= 1.5
            ? 'Positive Fade'
            : 'Even Split';
    }

    const paces = fullPacedSplits.map((s) => s.paceSecsPerKm as number);
    const mean = paces.reduce((a, b) => a + b, 0) / paces.length;
    if (mean > 0) {
      const variance = paces.reduce((acc, p) => acc + (p - mean) ** 2, 0) / paces.length;
      paceCvPct = Number(((Math.sqrt(variance) / mean) * 100).toFixed(1));
    }
  }

  let decouplingPct: number | null =
    typeof activity.aerobicDecouplingPct === 'number' &&
    Number.isFinite(activity.aerobicDecouplingPct)
      ? Number(activity.aerobicDecouplingPct.toFixed(1))
      : null;

  if (decouplingPct == null && splits.length >= 2) {
    const efSplits = splits.filter((s) => s.splitEf != null && s.durationSecs >= 90);
    if (efSplits.length >= 2) {
      const half = Math.floor(efSplits.length / 2);
      const ef1 =
        efSplits.slice(0, half).reduce((a, s) => a + (s.splitEf || 0), 0) / half;
      const ef2 =
        efSplits.slice(half).reduce((a, s) => a + (s.splitEf || 0), 0) /
        (efSplits.length - half);
      if (ef1 > 0) {
        decouplingPct = Number((((ef1 - ef2) / ef1) * 100).toFixed(1));
      }
    }
  }

  const s = activity.streams;
  const totalSec =
    s?.time && s.time.length >= 2
      ? Math.max(1, s.time[s.time.length - 1] - s.time[0])
      : Math.max(1, activity.movingTimeSecs || 1);

  // Lightweight Skiba W' minimum reserve pass over streams
  let wPrimeMinPct: number | null = null;
  if (s && Array.isArray(s.time) && Array.isArray(s.watts) && s.watts.length === s.time.length && s.watts.some((w) => w > 40)) {
    const cp =
      activity.sportCategory === 'Running'
        ? profile?.runFtp || profile?.ftp || 295
        : activity.environment === 'INDOOR'
          ? profile?.indoorFtp || 255
          : profile?.ftp || 265;
    const wCap = profile?.wPrime && profile.wPrime > 4000 ? profile.wPrime : 18000;
    let wBal = wCap;
    let minW = wCap;
    for (let i = 1; i < s.time.length; i++) {
      const dt = Math.max(1, (s.time[i] ?? i) - (s.time[i - 1] ?? i - 1));
      const p = s.watts[i] || 0;
      if (p > cp) {
        wBal = Math.max(0, wBal - (p - cp) * dt);
      } else {
        const dCp = Math.max(15, cp - p);
        const tau = 546 * Math.exp(-0.01 * dCp) + 316;
        wBal = wCap - (wCap - wBal) * Math.exp(-dt / tau);
      }
      if (wBal < minW) minW = wBal;
    }
    wPrimeMinPct = Math.max(0, Math.min(100, Math.round((minW / wCap) * 100)));
  }

  // Inter-rep HRR60 recovery drop (when structured intervals + HR stream exist)
  let hrr60Bpm: number | null = null;
  if (s?.time && s?.heartrate && Array.isArray(activity.intervals)) {
    for (const iv of activity.intervals) {
      if (iv.type !== 'WORK') continue;
      const tEnd = (iv.startTimeSecs || 0) + (iv.durationSecs || 0);
      const t60 = tEnd + 60;
      let startHr: number | null = null;
      let endHr: number | null = null;
      for (let i = 0; i < s.time.length; i++) {
        const relT = (s.time[i] || 0) - (s.time[0] || 0);
        if (startHr === null && relT >= tEnd) startHr = s.heartrate[i] ?? null;
        if (relT >= t60) {
          endHr = s.heartrate[i] ?? null;
          break;
        }
      }
      if (startHr && endHr && startHr - endHr >= 6) {
        const drop = Math.round(startHr - endHr);
        if (hrr60Bpm === null || drop > hrr60Bpm) hrr60Bpm = drop;
      }
    }
  }

  const peakEfforts: SessionPeakEffortChip[] = [];
  if (s && Array.isArray(s.time) && s.time.length >= 30) {
    const step =
      s.time.length > 2
        ? Math.max(1, (s.time[s.time.length - 1] - s.time[0]) / (s.time.length - 1))
        : 1;
    const windows = [
      { secs: 60, label: '1m Peak' },
      { secs: 300, label: '5m Peak' },
      { secs: 1200, label: '20m Peak' },
    ];
    const hasWatts = Array.isArray(s.watts) && s.watts.some((w) => w > 30);
    const hasVel =
      activity.sportCategory === 'Running' &&
      Array.isArray(s.velocitySmooth) &&
      s.velocitySmooth.some((v) => v > 1.0);

    if (hasVel && s.velocitySmooth) {
      const velPeaks = computeSlidingWindowPeaks(
        s.velocitySmooth,
        windows.map((w) => w.secs),
        step
      );
      for (const pk of velPeaks) {
        const wMeta = windows.find((w) => w.secs === pk.durationSecs);
        const paceSecKm = Math.round(1000 / Math.max(0.5, pk.bestValue));
        const endSec = Math.min(totalSec, pk.startSecondOffset + pk.durationSecs);
        peakEfforts.push({
          durationSecs: pk.durationSecs,
          label: wMeta?.label || `${Math.round(pk.durationSecs / 60)}m`,
          valueDisplay: formatPace(paceSecKm, distanceUnit),
          startSec: pk.startSecondOffset,
          endSec,
          startFrac: Math.max(0, Math.min(1, pk.startSecondOffset / totalSec)),
          endFrac: Math.max(0, Math.min(1, endSec / totalSec)),
        });
      }
    } else if (hasWatts && s.watts) {
      const wattPeaks = computeSlidingWindowPeaks(
        s.watts,
        windows.map((w) => w.secs),
        step
      );
      for (const pk of wattPeaks) {
        const wMeta = windows.find((w) => w.secs === pk.durationSecs);
        const endSec = Math.min(totalSec, pk.startSecondOffset + pk.durationSecs);
        peakEfforts.push({
          durationSecs: pk.durationSecs,
          label: wMeta?.label || `${Math.round(pk.durationSecs / 60)}m`,
          valueDisplay: `${Math.round(pk.bestValue)} W`,
          startSec: pk.startSecondOffset,
          endSec,
          startFrac: Math.max(0, Math.min(1, pk.startSecondOffset / totalSec)),
          endFrac: Math.max(0, Math.min(1, endSec / totalSec)),
        });
      }
    }
  }

  return {
    firstHalfPaceSecsKm,
    secondHalfPaceSecsKm,
    pacingDeltaPct,
    pacingVerdict,
    paceCvPct,
    decouplingPct,
    wPrimeMinPct,
    hrr60Bpm,
    peakEfforts,
  };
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
  distanceUnit: DistanceUnit,
  zoomRange: [number, number] | null = null,
  steps = 48
): HeadToHeadComparisonResult {
  const alignByDistance = actA.distanceMeters > 300 && actB.distanceMeters > 300;
  const commonDistanceMeters = alignByDistance
    ? Math.min(actA.distanceMeters, actB.distanceMeters)
    : 0;

  const z0 = zoomRange ? Math.max(0, Math.min(0.96, zoomRange[0])) : 0;
  const z1 = zoomRange ? Math.max(z0 + 0.04, Math.min(1, zoomRange[1])) : 1;
  const stepCount = Math.max(12, steps);
  const points: AlignedComparePoint[] = [];

  for (let i = 0; i < stepCount; i++) {
    const frac = z0 + (i / (stepCount - 1)) * (z1 - z0);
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
        avgGradePct: 0,
        avgPower: act.avgPower ? Math.round(act.avgPower) : null,
        avgHr: act.avgHr > 40 ? Math.round(act.avgHr) : null,
        avgCadence: act.avgCadence ? Math.round(act.avgCadence) : null,
        splitEf: null,
        strideLengthMeters: null,
        paceDeltaPct: 0,
        paceDeltaSecsPerUnit: 0,
        powerDeltaPct: 0,
        tone: 'EVEN',
        startTimeSecs: accTime,
        endTimeSecs: accTime + durSecs,
        startFrac: accTime / Math.max(1, act.movingTimeSecs || 1),
        endFrac: Math.min(1, (accTime + durSecs) / Math.max(1, act.movingTimeSecs || 1)),
      });
      accDist += segDist;
      accTime += durSecs;
    }
    return out;
  };

  const runBHasStreams = Boolean(actB.streams?.time && actB.streams.time.length >= 6);
  const runAHasAlt = Boolean(actA.streams?.altitude && actA.streams.altitude.length >= 6);
  const runBHasAlt = Boolean(actB.streams?.altitude && actB.streams.altitude.length >= 6);

  const effSplitsA =
    splitsA.length > 0 ? splitsA : synthesizeEvenBaselineSplits(splitsB, actA, paceA);
  const effSplitsB =
    splitsB.length > 0 ? splitsB : synthesizeEvenBaselineSplits(splitsA, actB, paceB);

  const splitRowsCount = Math.min(effSplitsA.length, effSplitsB.length);
  const splitDeltas: CompareSplitDeltaRow[] = [];
  let runningCumDelta = 0;
  let cumDist = 0;

  for (let i = 0; i < splitRowsCount; i++) {
    const sa = effSplitsA[i];
    const sb = effSplitsB[i];
    const splitDist = Math.min(
      sa.distanceMeters,
      sb.distanceMeters,
      Math.max(1, commonDistanceMeters - cumDist)
    );
    const durA =
      sa.distanceMeters > 0 ? Math.round(sa.durationSecs * (splitDist / sa.distanceMeters)) : sa.durationSecs;
    const durB =
      sb.distanceMeters > 0 ? Math.round(sb.durationSecs * (splitDist / sb.distanceMeters)) : sb.durationSecs;
    const deltaSecs = durA - durB;
    runningCumDelta += deltaSecs;
    const startFrac =
      commonDistanceMeters > 0 ? Math.max(0, Math.min(0.99, cumDist / commonDistanceMeters)) : sa.startFrac;
    const nextDist = cumDist + splitDist;
    const endFrac =
      commonDistanceMeters > 0
        ? Math.max(startFrac + 0.005, Math.min(1, nextDist / commonDistanceMeters))
        : sa.endFrac;
    cumDist = nextDist;

    splitDeltas.push({
      index: i,
      label: sa.label,
      paceASecsKm: sa.paceSecsPerKm,
      paceBSecsKm: sb.paceSecsPerKm,
      durationASecs: durA,
      durationBSecs: durB,
      deltaSecs,
      cumDeltaSecs: runningCumDelta,
      elevDeltaMeters: runAHasAlt && runBHasAlt ? sa.elevGainMeters - sb.elevGainMeters : null,
      powerDeltaW: sa.avgPower != null && sb.avgPower != null ? sa.avgPower - sb.avgPower : null,
      hrDeltaBpm: sa.avgHr != null && sb.avgHr != null ? sa.avgHr - sb.avgHr : null,
      startFrac,
      endFrac,
    });
  }

  const lastPt = points[points.length - 1];

  return {
    actA,
    actB,
    runBHasStreams,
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
 * Ranks ideal head-to-head comparison candidates for `activity` prioritizing stream-rich
 * same-archetype & similar-distance baselines (`PR Similar`, `Recent Similar`, `Shared Segment`, `Same Sport`).
 */
export function findBestCompareCandidates(
  activity: UnifiedActivity,
  allActivities: UnifiedActivity[]
): CompareCandidateEntry[] {
  const others = allActivities.filter(
    (a) => a.id !== activity.id && a.sportCategory === activity.sportCategory
  );
  if (others.length === 0) return [];

  const hasStreams = (a: UnifiedActivity) => Boolean(a.streams?.time && a.streams.time.length >= 10);
  const actSubType = (activity.subType || '').toLowerCase();
  const isSameArchetype = (a: UnifiedActivity) => {
    if (!actSubType) return false;
    const subB = (a.subType || '').toLowerCase();
    return Boolean(subB && subB === actSubType);
  };

  const scoreCandidate = (a: UnifiedActivity): number => {
    let score = 0;
    if (hasStreams(a)) score += 100;
    if (isSameArchetype(a)) score += 60;
    const maxDist = Math.max(1, activity.distanceMeters || 0, a.distanceMeters || 0);
    const distDiffFrac = Math.abs((activity.distanceMeters || 0) - (a.distanceMeters || 0)) / maxDist;
    score += Math.max(0, 40 - distDiffFrac * 80);
    return score;
  };

  const result: CompareCandidateEntry[] = [];
  const usedIds = new Set<string>();

  const similar = collectSimilarDistanceRuns(activity, allActivities).filter((r) => !r.isCurrent);
  const matchById = new Map(others.map((o) => [o.id, o]));
  // Rank similar-distance candidates prioritizing streams + same subtype/archetype + close pace
  const scoredSimilar = [...similar]
    .map((r) => {
      const m = matchById.get(r.activityId);
      if (!m) return null;
      return {
        entry: r,
        act: m,
        score: scoreCandidate(m) + Math.max(0, 30 - r.rank * 4),
      };
    })
    .filter((x): x is { entry: SimilarDistanceRankEntry; act: UnifiedActivity; score: number } => Boolean(x))
    .sort((a, b) => b.score - a.score || a.entry.paceSecsPerKm - b.entry.paceSecsPerKm);

  const primarySimilar = scoredSimilar[0];
  if (primarySimilar) {
    result.push({
      activity: primarySimilar.act,
      badge: primarySimilar.entry.rank === 1 ? 'PR Similar' : 'Recent Similar',
    });
    usedIds.add(primarySimilar.act.id);
  }

  const secondaryRecentSimilar = scoredSimilar
    .filter((s) => !usedIds.has(s.act.id))
    .sort((a, b) => {
      const streamDiff = Number(hasStreams(b.act)) - Number(hasStreams(a.act));
      if (streamDiff !== 0) return streamDiff;
      return b.entry.date.localeCompare(a.entry.date);
    })[0];
  if (secondaryRecentSimilar) {
    result.push({ activity: secondaryRecentSimilar.act, badge: 'Recent Similar' });
    usedIds.add(secondaryRecentSimilar.act.id);
  }

  const actSegIds = new Set((activity.segmentEfforts || []).map((s) => String(s.segmentId)));
  if (actSegIds.size > 0) {
    const segMatch = others
      .filter(
        (a) =>
          !usedIds.has(a.id) &&
          (a.segmentEfforts || []).some((s) => actSegIds.has(String(s.segmentId)))
      )
      .sort((a, b) => {
        const sDiff = scoreCandidate(b) - scoreCandidate(a);
        return sDiff !== 0 ? sDiff : resolveActivityStartEpochMs(b) - resolveActivityStartEpochMs(a);
      })[0];
    if (segMatch) {
      result.push({ activity: segMatch, badge: 'Shared Segment' });
      usedIds.add(segMatch.id);
    }
  }

  const rest = others
    .filter((a) => !usedIds.has(a.id))
    .sort((a, b) => {
      const sDiff = scoreCandidate(b) - scoreCandidate(a);
      return Math.abs(sDiff) >= 15
        ? sDiff
        : resolveActivityStartEpochMs(b) - resolveActivityStartEpochMs(a);
    });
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
  let longestRunActivityId: string | null = null;
  let longestRunDistanceMeters = 0;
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
    if (a.sportCategory === 'Running' && (a.distanceMeters || 0) > longestRunDistanceMeters) {
      longestRunDistanceMeters = a.distanceMeters || 0;
      longestRunActivityId = a.id;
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
      : periodActs.filter((a) => a.sportCategory === 'Running');
  const bikeOnlyActs = periodActs.filter((a) => a.sportCategory === 'Cycling');
  const runDistanceMeters = Math.round(
    runOnlyActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0)
  );
  const bikeDistanceMeters = Math.round(
    bikeOnlyActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0)
  );
  const runMovingSecs = runOnlyActs.reduce((acc, a) => acc + (a.movingTimeSecs || 0), 0);

  const avgPaceSecsPerKm =
    runDistanceMeters > 50 && runMovingSecs > 0
      ? Math.round(runMovingSecs / (runDistanceMeters / 1000))
      : sport !== 'ALL' && totalDistanceMeters > 50 && totalMovingSecs > 0
        ? Math.round(totalMovingSecs / (totalDistanceMeters / 1000))
        : null;

  const avgRunMeters =
    sport === 'ALL' && runOnlyActs.length > 0
      ? Math.round(runDistanceMeters / runOnlyActs.length)
      : periodActs.length > 0
        ? Math.round(totalDistanceMeters / periodActs.length)
        : 0;

  // Running distance drives annual running mileage goal when Viewing ALL so cycling km never skew run goals
  const goalSportPool =
    sport === 'ALL'
      ? sportFiltered.filter((a) => a.sportCategory === 'Running')
      : sportFiltered;
  const defaultGoal = distanceUnit === 'mi' ? 1000 * MILE_METERS : 1600 * KM_METERS;
  const resolvedGoalMeters = annualGoalMeters > 0 ? annualGoalMeters : defaultGoal;
  const ytdYearDist = goalSportPool
    .filter((a) => Number((a.startDateLocal || '').slice(0, 4)) === year)
    .reduce((acc, a) => acc + (a.distanceMeters || 0), 0);
  const goalProgressPct =
    resolvedGoalMeters > 0
      ? Math.min(100, Number(((ytdYearDist / resolvedGoalMeters) * 100).toFixed(1)))
      : 0;
  const remainingMeters = Math.max(0, Math.round(resolvedGoalMeters - ytdYearDist));

  // Accurate elapsed weeks for Weekly Avg TSS + prior-period delta comparison
  let elapsedWeeksInPeriod = 1;
  let prevPeriodActs: UnifiedActivity[] = [];
  let prevPeriodLabel: string | null = null;

  if (period === 'WEEK') {
    elapsedWeeksInPeriod = 1;
    const prevWeekEnd = currentWeekStartMs - 1;
    const prevWeekStart = currentWeekStartMs - 7 * DAY_MS;
    prevPeriodActs = sportFiltered.filter((a) => {
      const ms = resolveActivityStartEpochMs(a);
      return ms >= prevWeekStart && ms <= prevWeekEnd;
    });
    prevPeriodLabel = 'vs Prior 7d';
  } else if (period === 'MONTH') {
    const isCurrentMonth = year === nowDate.getFullYear() && monthIndex === nowDate.getMonth();
    const daysInMonth = isCurrentMonth
      ? Math.max(1, nowDate.getDate())
      : new Date(year, monthIndex + 1, 0).getDate();
    elapsedWeeksInPeriod = Math.max(1, daysInMonth / 7);
    const prevM = monthIndex === 0 ? 11 : monthIndex - 1;
    const prevY = monthIndex === 0 ? year - 1 : year;
    prevPeriodActs = sportFiltered.filter((a) => {
      const ds = (a.startDateLocal || '').slice(0, 10);
      return Number(ds.slice(0, 4)) === prevY && Number(ds.slice(5, 7)) - 1 === prevM;
    });
    prevPeriodLabel = `vs ${MONTH_SHORT[prevM] || 'Prior'}`;
  } else if (period === 'YEAR') {
    const isCurrentYear = year === nowDate.getFullYear();
    const startOfYearMs = Date.UTC(year, 0, 1);
    const periodActTimestamps = periodActs
      .map((a) => resolveActivityStartEpochMs(a))
      .filter((ms) => Number.isFinite(ms) && ms > 0);
    const firstActMs =
      periodActTimestamps.length > 0 ? Math.min(...periodActTimestamps) : startOfYearMs;
    const effectiveStartMs = Math.max(startOfYearMs, firstActMs);
    const daysElapsed = isCurrentYear
      ? Math.max(7, Math.floor((nowMs - effectiveStartMs) / DAY_MS) + 1)
      : Math.max(7, Math.floor((Date.UTC(year + 1, 0, 1) - effectiveStartMs) / DAY_MS));
    elapsedWeeksInPeriod = Math.max(1, daysElapsed / 7);
    prevPeriodActs = sportFiltered.filter(
      (a) => Number((a.startDateLocal || '').slice(0, 4)) === year - 1
    );
    prevPeriodLabel = `vs ${year - 1}`;
  } else {
    const earliestMs =
      sportFiltered.length > 0
        ? Math.min(...sportFiltered.map((a) => resolveActivityStartEpochMs(a) || nowMs))
        : nowMs;
    elapsedWeeksInPeriod = Math.max(1, (nowMs - earliestMs) / (7 * DAY_MS));
  }

  const activeSpanWeeks = Number(elapsedWeeksInPeriod.toFixed(1));
  const weeklyAvgTss = Math.round(totalLoadTss / Math.max(1, elapsedWeeksInPeriod));
  let periodDeltaPct: number | null = null;
  if (prevPeriodActs.length > 0) {
    const prevTss = prevPeriodActs.reduce((acc, a) => acc + (a.trainingLoad || 0), 0);
    const prevDist = prevPeriodActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0);
    if (prevTss > 0) {
      periodDeltaPct = Number((((totalLoadTss - prevTss) / prevTss) * 100).toFixed(0));
    } else if (prevDist > 0) {
      periodDeltaPct = Number((((totalDistanceMeters - prevDist) / prevDist) * 100).toFixed(0));
    }
  }

  // Yearly series (trailing bars)
  const trailingYears = [...availableYears].sort((a, b) => a - b).slice(-9);
  const trailingYearlySeries: PeriodBarBucket[] = trailingYears.map((yr) => {
    const yrActs = sportFiltered.filter((a) => Number((a.startDateLocal || '').slice(0, 4)) === yr);
    return {
      label: String(yr).slice(-2),
      valueMeters: Math.round(yrActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0)),
      loadTss: Math.round(yrActs.reduce((acc, a) => acc + (a.trainingLoad || 0), 0)),
      movingSecs: Math.round(yrActs.reduce((acc, a) => acc + (a.movingTimeSecs || 0), 0)),
      sessionCount: yrActs.length,
      activityIds: yrActs.map((a) => a.id),
      isCurrent: yr === year,
    };
  });

  // Monthly series for selectedYear
  const monthlySeries: Array<PeriodBarBucket & { monthIdx: number }> = MONTH_SHORT.map(
    (lbl, idx) => {
      const mActs = sportFiltered.filter((a) => {
        const ds = (a.startDateLocal || '').slice(0, 10);
        return Number(ds.slice(0, 4)) === year && Number(ds.slice(5, 7)) - 1 === idx;
      });
      return {
        label: lbl[0],
        monthIdx: idx,
        valueMeters: Math.round(mActs.reduce((acc, a) => acc + (a.distanceMeters || 0), 0)),
        loadTss: Math.round(mActs.reduce((acc, a) => acc + (a.trainingLoad || 0), 0)),
        movingSecs: Math.round(mActs.reduce((acc, a) => acc + (a.movingTimeSecs || 0), 0)),
        sessionCount: mActs.length,
        activityIds: mActs.map((a) => a.id),
        isCurrent: idx === (period === 'MONTH' ? monthIndex : nowDate.getMonth()),
      };
    }
  );

  // Recent 10 rolling weeks
  const weeklySeries: PeriodBarBucket[] = [];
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
      movingSecs: Math.round(wActs.reduce((acc, a) => acc + (a.movingTimeSecs || 0), 0)),
      sessionCount: wActs.length,
      activityIds: wActs.map((a) => a.id),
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
          activityIds: bucketActs.map((a) => a.id),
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
      sportCategory: a.sportCategory,
      distanceMeters: Math.round(a.distanceMeters),
      movingTimeSecs: Math.round(a.movingTimeSecs),
      paceSecsPerKm: pace,
      avgHr: Math.round(a.avgHr || 0),
      trainingLoad: Math.round(a.trainingLoad || 0),
      elevationGainMeters: Math.round(a.elevationGainMeters || 0),
      efficiencyFactor:
        typeof a.efficiencyFactor === 'number' && a.efficiencyFactor > 0.2
          ? Number(a.efficiencyFactor.toFixed(2))
          : a.avgHr > 45 && a.movingTimeSecs > 120 && a.distanceMeters > 200
            ? Number(((a.distanceMeters / (a.movingTimeSecs / 60)) / a.avgHr).toFixed(2))
            : null,
      isRecent90d: ms >= recentThresholdMs,
      isLatest: a.id === latestActId,
    };
  });

  // Exact Personal Records Ladder (strict full-distance qualification + sliding 1Hz distance-segment scan)
  const brackets = schoolMode ? SCHOOL_TRACK_PR_BRACKETS : ROAD_PR_BRACKETS;
  const personalRecords: PersonalRecordRow[] = [];
  const runPool = sport === 'Cycling' ? sportFiltered : activities.filter((a) => a.sportCategory === 'Running');

  const scanBestDistanceSegmentSecs = (act: UnifiedActivity, targetDistMeters: number): number | null => {
    const s = act.streams;
    if (!s || !Array.isArray(s.time) || !Array.isArray(s.distance) || s.time.length !== s.distance.length || s.time.length < 10) {
      return null;
    }
    const dist = s.distance;
    const time = s.time;
    const totalD = (dist[dist.length - 1] || 0) - (dist[0] || 0);
    if (totalD < targetDistMeters * 0.995) return null;
    let bestDur = Number.POSITIVE_INFINITY;
    let right = 0;
    for (let left = 0; left < dist.length - 1; left++) {
      const goalD = dist[left] + targetDistMeters;
      while (right < dist.length && dist[right] < goalD) right++;
      if (right >= dist.length) break;
      const dPrev = dist[right - 1];
      const dCurr = dist[right];
      const frac = dCurr > dPrev ? (goalD - dPrev) / (dCurr - dPrev) : 1;
      const exactEndT = (time[right - 1] || 0) + frac * ((time[right] || 0) - (time[right - 1] || 0));
      const dur = exactEndT - (time[left] || 0);
      if (dur > 45 && dur < bestDur) bestDur = dur;
    }
    return Number.isFinite(bestDur) ? Math.round(bestDur) : null;
  };

  for (const br of brackets) {
    let bestAct: UnifiedActivity | null = null;
    let bestSecs = Number.POSITIVE_INFINITY;
    let attemptCount = 0;

    for (const a of runPool) {
      const matchesWhole =
        Boolean(
          a.officialRaceData &&
            Math.abs(a.officialRaceData.eventDistanceMeters - br.targetMeters) <= br.targetMeters * 0.03
        ) ||
        (a.distanceMeters >= br.targetMeters * 0.99 && a.distanceMeters <= br.max && a.movingTimeSecs > 30);

      let candSecs: number | null = null;
      if (matchesWhole) {
        attemptCount++;
        const rawWhole =
          a.officialRaceData && a.officialRaceData.fatTimeSecs > 0
            ? a.officialRaceData.fatTimeSecs
            : a.movingTimeSecs;
        // Scale to exact targetMeters if whole run slightly exceeded bracket distance
        const actualDist = a.officialRaceData?.eventDistanceMeters || a.distanceMeters;
        candSecs =
          actualDist > br.targetMeters
            ? Math.round(rawWhole * (br.targetMeters / actualDist))
            : Math.round(rawWhole);
      } else if (br.targetMeters <= 10000 && a.distanceMeters >= br.targetMeters * 1.01) {
        const segBest = scanBestDistanceSegmentSecs(a, br.targetMeters);
        if (segBest != null) {
          attemptCount++;
          candSecs = segBest;
        }
      }

      if (candSecs != null && candSecs > 0 && candSecs < bestSecs) {
        bestSecs = candSecs;
        bestAct = a;
      }
    }

    if (!bestAct || !Number.isFinite(bestSecs)) continue;
    const isExactOfficialRace = Boolean(
      bestAct.officialRaceData &&
        Math.abs(bestAct.officialRaceData.eventDistanceMeters - br.targetMeters) <=
          br.targetMeters * 0.03
    );
    const paceKm = Math.round(bestSecs / (br.targetMeters / 1000));
    const unitMeters = distanceUnit === 'mi' ? 1609.344 : 1000;
    const exactUnitPaceSecs = Math.round(bestSecs / (br.targetMeters / unitMeters));
    const exactDisplayPace = `${Math.floor(exactUnitPaceSecs / 60)}:${String(exactUnitPaceSecs % 60).padStart(2, '0')} /${distanceUnit}`;
    personalRecords.push({
      bracketKey: br.key,
      label: br.label,
      targetMeters: br.targetMeters,
      activityId: bestAct.id,
      activityName: bestAct.name,
      date: (bestAct.startDateLocal || '').slice(0, 10),
      bestSecs: Math.round(bestSecs),
      paceSecsPerKm: paceKm,
      displayTime:
        isExactOfficialRace && bestAct.officialRaceData?.displayFatTime
          ? bestAct.officialRaceData.displayFatTime
          : formatStopwatch(Math.round(bestSecs)),
      displayPace: exactDisplayPace,
      attemptCount,
    });
  }

  return {
    periodLabel,
    totalDistanceMeters: Math.round(totalDistanceMeters),
    runDistanceMeters,
    bikeDistanceMeters,
    runCount: runOnlyActs.length,
    bikeCount: bikeOnlyActs.length,
    activityCount: periodActs.length,
    totalMovingSecs: Math.round(totalMovingSecs),
    avgPaceSecsPerKm,
    totalElevGainMeters: Math.round(totalElevGainMeters),
    totalLoadTss: Math.round(totalLoadTss),
    weeklyAvgTss,
    periodDeltaPct,
    prevPeriodLabel,
    avgRunMeters,
    longestActivityId,
    longestDistanceMeters: Math.round(longestDistanceMeters),
    longestRunActivityId,
    longestRunDistanceMeters: Math.round(longestRunDistanceMeters),
    activeSpanWeeks,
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
