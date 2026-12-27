import type {
  ActivityEnvironment,
  ActivitySubType,
  AthleteProfile,
  SportCategory,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types.ts';
import type { NativeHealthWorkoutRecord } from './nativeHardwarePlugins.ts';
import type { NativeHealthRecoverySample } from './nativeMobileBridge.ts';

export const NATIVE_HEALTH_ENABLED_STORAGE_KEY = 'meetready_native_health_enabled';

/**
 * Sports-Science Native Biometrics Normalization Engine
 * (Apple HealthKit SDNN vs Android Health Connect RMSSD)
 *
 * Key physiological rule (per sports science audit):
 * - Apple Watch records sporadic/nocturnal **SDNN** (typically lower/more variable than RMSSD).
 * - Android Health Connect / optical wearables typically record pre-wake **RMSSD**.
 * - We normalize each metric strictly against its OWN 14-day rolling baseline so Apple Watch
 *   SDNN never corrupts an athlete's RMSSD trendline, while producing a consistent readiness-safe
 *   `UnifiedWellnessDay` projection that passes cleanly through the Strava Clean-Room AI Firewall.
 */

export interface NormalizedHealthBiometricRecord {
  date: string;
  source: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT';
  sleepSecs?: number;
  deepSleepSecs?: number;
  remSleepSecs?: number;
  sleepScore?: number;
  restingHR?: number;
  hrvSdnnMs?: number;
  hrvRmssdMs?: number;
  hrvMetricType?: 'SDNN' | 'RMSSD';
  hrvBaselineMs?: number;
  hrvBaselineZScore?: number;
  normalizedHrvEquivalentMs?: number;
  syncedAt: string;
}

export interface NativeHealthSyncSummary {
  connected: boolean;
  source: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT' | null;
  lastSyncedAt: string | null;
  daysSynced: number;
  latestDay?: NormalizedHealthBiometricRecord | null;
  sdnnBaselineMs?: number | null;
  rmssdBaselineMs?: number | null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function computeMeanAndStd(values: number[]): { mean: number; std: number } | null {
  if (values.length === 0) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (values.length < 2) {
    return { mean, std: Math.max(4, mean * 0.12) };
  }
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / (values.length - 1);
  return { mean, std: Math.max(3.5, Math.sqrt(variance)) };
}

export function deriveSleepScoreFromStages(params: {
  sleepSecs?: number;
  deepSleepSecs?: number;
  remSleepSecs?: number;
  explicitScore?: number;
}): number | undefined {
  if (
    typeof params.explicitScore === 'number' &&
    Number.isFinite(params.explicitScore) &&
    params.explicitScore > 0
  ) {
    return Math.round(clamp(params.explicitScore, 1, 100));
  }
  if (typeof params.sleepSecs !== 'number' || !Number.isFinite(params.sleepSecs) || params.sleepSecs <= 0) {
    return undefined;
  }
  // Base duration score: 8.0h (28,800s) -> 84 pts; 9h+ -> 94 pts; 6h -> 63 pts
  const hours = params.sleepSecs / 3600;
  let score = clamp((hours / 8.0) * 84, 30, 94);
  if (
    typeof params.deepSleepSecs === 'number' &&
    typeof params.remSleepSecs === 'number' &&
    params.sleepSecs > 0
  ) {
    const restorativeRatio = (params.deepSleepSecs + params.remSleepSecs) / params.sleepSecs;
    // Healthy restorative share is ~38–45%
    score += clamp((restorativeRatio - 0.35) * 40, -6, 8);
  }
  return Math.round(clamp(score, 25, 100));
}

/**
 * Normalizes a batch of Apple HealthKit / Health Connect samples using separate
 * SDNN vs RMSSD rolling baselines.
 */
export function normalizeNativeHealthSamples(
  samples: NativeHealthRecoverySample[],
  nowIso = new Date().toISOString()
): {
  records: NormalizedHealthBiometricRecord[];
  sdnnBaselineMs: number | null;
  rmssdBaselineMs: number | null;
} {
  const dedupedByDate = new Map<string, NativeHealthRecoverySample>();
  for (const raw of samples) {
    const date = String(raw.date || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    dedupedByDate.set(date, { ...raw, date });
  }
  const sorted = Array.from(dedupedByDate.values()).sort((a, b) => a.date.localeCompare(b.date));

  const sdnnVals = sorted
    .map((s) => s.hrvSdnnMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 5 && v <= 300);
  const rmssdVals = sorted
    .map((s) => s.hrvRmssdMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 5 && v <= 300);

  const sdnnStats = computeMeanAndStd(sdnnVals.slice(-14));
  const rmssdStats = computeMeanAndStd(rmssdVals.slice(-14));

  const records: NormalizedHealthBiometricRecord[] = sorted.map((s) => {
    const sleepSecs =
      typeof s.sleepSecs === 'number' && Number.isFinite(s.sleepSecs) && s.sleepSecs >= 600 && s.sleepSecs <= 72000
        ? Math.round(s.sleepSecs)
        : undefined;
    const deepSleepSecs =
      typeof s.deepSleepSecs === 'number' && Number.isFinite(s.deepSleepSecs) && s.deepSleepSecs >= 0
        ? Math.round(s.deepSleepSecs)
        : undefined;
    const remSleepSecs =
      typeof s.remSleepSecs === 'number' && Number.isFinite(s.remSleepSecs) && s.remSleepSecs >= 0
        ? Math.round(s.remSleepSecs)
        : undefined;
    const restingHR =
      typeof s.restingHR === 'number' && Number.isFinite(s.restingHR) && s.restingHR >= 28 && s.restingHR <= 130
        ? Math.round(s.restingHR)
        : undefined;
    const hrvRmssdMs =
      typeof s.hrvRmssdMs === 'number' && Number.isFinite(s.hrvRmssdMs) && s.hrvRmssdMs >= 5 && s.hrvRmssdMs <= 300
        ? Math.round(s.hrvRmssdMs * 10) / 10
        : undefined;
    const hrvSdnnMs =
      typeof s.hrvSdnnMs === 'number' && Number.isFinite(s.hrvSdnnMs) && s.hrvSdnnMs >= 5 && s.hrvSdnnMs <= 300
        ? Math.round(s.hrvSdnnMs * 10) / 10
        : undefined;

    let hrvMetricType: 'SDNN' | 'RMSSD' | undefined;
    let hrvBaselineMs: number | undefined;
    let hrvBaselineZScore: number | undefined;
    let normalizedHrvEquivalentMs: number | undefined;

    if (hrvRmssdMs !== undefined && rmssdStats) {
      hrvMetricType = 'RMSSD';
      hrvBaselineMs = Math.round(rmssdStats.mean * 10) / 10;
      hrvBaselineZScore = Math.round(((hrvRmssdMs - rmssdStats.mean) / rmssdStats.std) * 100) / 100;
      normalizedHrvEquivalentMs = Math.round(hrvRmssdMs);
    } else if (hrvSdnnMs !== undefined && sdnnStats) {
      // Apple Watch SDNN normalized strictly against SDNN baseline (never mixed into raw RMSSD baseline)
      hrvMetricType = 'SDNN';
      hrvBaselineMs = Math.round(sdnnStats.mean * 10) / 10;
      hrvBaselineZScore = Math.round(((hrvSdnnMs - sdnnStats.mean) / sdnnStats.std) * 100) / 100;
      // Project SDNN z-score onto canonical 62ms readiness scale so Readiness dial reflects true deviation
      normalizedHrvEquivalentMs = Math.round(clamp(62 + hrvBaselineZScore * 12, 24, 120));
    }

    const sleepScore = deriveSleepScoreFromStages({
      sleepSecs,
      deepSleepSecs,
      remSleepSecs,
      explicitScore: s.sleepScore,
    });

    return {
      date: s.date,
      source: s.source === 'HEALTH_CONNECT' ? 'HEALTH_CONNECT' : 'APPLE_HEALTHKIT',
      ...(sleepSecs !== undefined ? { sleepSecs } : {}),
      ...(deepSleepSecs !== undefined ? { deepSleepSecs } : {}),
      ...(remSleepSecs !== undefined ? { remSleepSecs } : {}),
      ...(sleepScore !== undefined ? { sleepScore } : {}),
      ...(restingHR !== undefined ? { restingHR } : {}),
      ...(hrvSdnnMs !== undefined ? { hrvSdnnMs } : {}),
      ...(hrvRmssdMs !== undefined ? { hrvRmssdMs } : {}),
      ...(hrvMetricType ? { hrvMetricType } : {}),
      ...(hrvBaselineMs !== undefined ? { hrvBaselineMs } : {}),
      ...(hrvBaselineZScore !== undefined ? { hrvBaselineZScore } : {}),
      ...(normalizedHrvEquivalentMs !== undefined ? { normalizedHrvEquivalentMs } : {}),
      syncedAt: nowIso,
    };
  });

  return {
    records,
    sdnnBaselineMs: sdnnStats ? Math.round(sdnnStats.mean * 10) / 10 : null,
    rmssdBaselineMs: rmssdStats ? Math.round(rmssdStats.mean * 10) / 10 : null,
  };
}

/**
 * Merges normalized Apple HealthKit / Health Connect records into existing `UnifiedWellnessDay[]`
 * without overwriting CTL/ATL/TSB training loads.
 */
export function mergeNativeBiometricsIntoWellnessDays(
  existingDays: UnifiedWellnessDay[],
  records: NormalizedHealthBiometricRecord[]
): UnifiedWellnessDay[] {
  const byDate = new Map<string, UnifiedWellnessDay>();
  for (const d of existingDays) {
    byDate.set(d.date.slice(0, 10), { ...d });
  }
  for (const rec of records) {
    const prev = byDate.get(rec.date);
    const base: UnifiedWellnessDay = prev || {
      date: rec.date,
      ctl: 0,
      atl: 0,
      tsb: 0,
      rampRate: 0,
      dailyLoad: 0,
      hrvRMSSD: 62,
      hrvBaseline7d: 62,
      restingHR: 52,
      sleepSecs: 28800,
      sleepScore: 78,
      weightKg: 65,
      readinessStatus: 'Optimal',
    };
    const nextHrv = rec.hrvRmssdMs ?? rec.normalizedHrvEquivalentMs ?? base.hrvRMSSD;
    const nextSleepSecs = rec.sleepSecs ?? base.sleepSecs;
    const nextSleepScore = rec.sleepScore ?? base.sleepScore;
    const nextRhr = rec.restingHR ?? base.restingHR;
    const nextBaseline =
      rec.hrvMetricType === 'RMSSD' && rec.hrvBaselineMs !== undefined
        ? Math.round(rec.hrvBaselineMs)
        : rec.hrvMetricType === 'SDNN'
          ? 62
          : base.hrvBaseline7d;
    const nextStatus: UnifiedWellnessDay['readinessStatus'] =
      (rec.hrvBaselineZScore !== undefined && rec.hrvBaselineZScore <= -1.2) || nextSleepScore < 55
        ? 'Strain'
        : (rec.hrvBaselineZScore !== undefined && rec.hrvBaselineZScore <= -0.5) || nextSleepScore < 70
          ? 'Caution'
          : 'Optimal';

    byDate.set(rec.date, {
      ...base,
      sleepSecs: nextSleepSecs,
      sleepScore: nextSleepScore,
      restingHR: nextRhr,
      hrvRMSSD: Math.round(nextHrv),
      hrvBaseline7d: nextBaseline,
      readinessStatus: nextStatus,
    });
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatLocalWallClockIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/**
 * Classifies whether a HealthKit / Health Connect workout record originated from
 * Strava (must be skipped for Strava API Sec 5.3 Clean-Room compliance) or from
 * MeetReady itself (must be skipped to prevent self-echo duplicates).
 */
export function isThirdPartyOrSelfEchoHealthWorkout(
  rec: NativeHealthWorkoutRecord
): 'strava' | 'self' | null {
  const combined = `${rec.sourceName || ''} ${rec.sourceBundleId || ''}`.toLowerCase();
  if (combined.includes('strava')) return 'strava';
  if (
    combined.includes('meetready') ||
    combined.includes('aeropulse') ||
    combined.includes('app.meetready.')
  ) {
    return 'self';
  }
  return null;
}

function mapNativeWorkoutType(
  rawType: string | undefined,
  isIndoor: boolean
): {
  sportCategory: SportCategory;
  subType: ActivitySubType;
  environment: ActivityEnvironment;
  label: string;
} {
  const key = String(rawType || '').trim().toLowerCase();
  switch (key) {
    case 'run':
    case 'running':
      return {
        sportCategory: 'Running',
        subType: isIndoor ? 'Treadmill' : 'Road',
        environment: isIndoor ? 'INDOOR' : 'OUTDOOR',
        label: isIndoor ? 'Treadmill Run' : 'Apple Watch Run',
      };
    case 'ride':
    case 'cycling':
    case 'bike':
      return {
        sportCategory: 'Cycling',
        subType: isIndoor ? 'Smart Trainer' : 'Road',
        environment: isIndoor ? 'INDOOR' : 'OUTDOOR',
        label: isIndoor ? 'Indoor Ride' : 'Ride',
      };
    case 'swim':
    case 'swimming':
      return {
        sportCategory: 'Swimming',
        subType: isIndoor ? 'Pool' : 'Open Water',
        environment: isIndoor ? 'INDOOR' : 'OUTDOOR',
        label: isIndoor ? 'Pool Swim' : 'Open Water Swim',
      };
    case 'strength':
      return {
        sportCategory: 'Strength',
        subType: 'Gym',
        environment: 'INDOOR',
        label: 'Strength Training',
      };
    case 'walk':
    case 'walking':
      return {
        sportCategory: 'Multisport',
        subType: 'Walking',
        environment: isIndoor ? 'INDOOR' : 'OUTDOOR',
        label: 'Walk',
      };
    case 'hike':
    case 'hiking':
      return {
        sportCategory: 'Multisport',
        subType: 'Hiking',
        environment: 'OUTDOOR',
        label: 'Hike',
      };
    case 'row':
    case 'rowing':
      return {
        sportCategory: 'Multisport',
        subType: 'Rowing',
        environment: isIndoor ? 'INDOOR' : 'OUTDOOR',
        label: isIndoor ? 'Indoor Row' : 'Row',
      };
    case 'elliptical':
      return {
        sportCategory: 'Multisport',
        subType: 'Elliptical',
        environment: 'INDOOR',
        label: 'Elliptical',
      };
    default:
      return {
        sportCategory: 'Multisport',
        subType: 'Gym',
        environment: isIndoor ? 'INDOOR' : 'OUTDOOR',
        label: 'Workout',
      };
  }
}

export interface NormalizeNativeWorkoutsResult {
  activities: UnifiedActivity[];
  skippedStravaCount: number;
  skippedSelfEchoCount: number;
  skippedInvalidCount: number;
}

/**
 * Pure normalization engine converting native Apple HealthKit (`HKWorkout`) or
 * Android Health Connect (`ExerciseSessionRecord`) workout rows into clean-room
 * first-party `UnifiedActivity` records ready for `mergeActivitiesNonDestructive`.
 */
export function normalizeNativeHealthWorkoutsToActivities(
  workouts: NativeHealthWorkoutRecord[],
  options?: {
    source?: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT';
    athleteProfile?: Partial<AthleteProfile> | null;
  }
): NormalizeNativeWorkoutsResult {
  const source = options?.source === 'HEALTH_CONNECT' ? 'HEALTH_CONNECT' : 'APPLE_HEALTHKIT';
  const profile = options?.athleteProfile || null;
  const thresholdPace =
    typeof profile?.thresholdPaceSecsPerKm === 'number' && profile.thresholdPaceSecsPerKm > 0
      ? profile.thresholdPaceSecsPerKm
      : 270;
  const lthr = typeof profile?.lthr === 'number' && profile.lthr > 0 ? profile.lthr : 170;
  const rhr = typeof profile?.restingHr === 'number' && profile.restingHr > 0 ? profile.restingHr : 52;

  const activities: UnifiedActivity[] = [];
  let skippedStravaCount = 0;
  let skippedSelfEchoCount = 0;
  let skippedInvalidCount = 0;

  for (const rec of workouts || []) {
    const cleanId = String(rec?.id || '').trim();
    const parsedDate = rec?.startDateIso ? new Date(rec.startDateIso) : null;
    const durationSecs = Number(rec?.durationSecs);

    if (
      !cleanId ||
      !parsedDate ||
      !Number.isFinite(parsedDate.getTime()) ||
      !Number.isFinite(durationSecs) ||
      durationSecs < 60
    ) {
      skippedInvalidCount += 1;
      continue;
    }

    const originFlag = isThirdPartyOrSelfEchoHealthWorkout(rec);
    if (originFlag === 'strava') {
      skippedStravaCount += 1;
      continue;
    }
    if (originFlag === 'self') {
      skippedSelfEchoCount += 1;
      continue;
    }

    const isIndoor = Boolean(rec.isIndoor);
    const mapped = mapNativeWorkoutType(rec.workoutType, isIndoor);
    const movingTimeSecs = Math.round(durationSecs);
    const distanceMeters =
      typeof rec.distanceMeters === 'number' && Number.isFinite(rec.distanceMeters) && rec.distanceMeters > 0
        ? Math.round(rec.distanceMeters)
        : 0;
    const elevationGainMeters =
      typeof rec.elevationGainMeters === 'number' &&
      Number.isFinite(rec.elevationGainMeters) &&
      rec.elevationGainMeters > 0
        ? Math.round(rec.elevationGainMeters)
        : 0;
    const calories =
      typeof rec.caloriesKcal === 'number' && Number.isFinite(rec.caloriesKcal) && rec.caloriesKcal > 0
        ? Math.round(rec.caloriesKcal)
        : undefined;
    const avgHr =
      typeof rec.avgHr === 'number' && Number.isFinite(rec.avgHr) && rec.avgHr >= 35 && rec.avgHr <= 230
        ? Math.round(rec.avgHr)
        : 0;
    const rawMaxHr =
      typeof rec.maxHr === 'number' && Number.isFinite(rec.maxHr) && rec.maxHr >= 35 && rec.maxHr <= 230
        ? Math.round(rec.maxHr)
        : 0;
    const maxHr = rawMaxHr > 0 ? Math.max(rawMaxHr, avgHr) : avgHr;

    const avgPaceSecsPerKm =
      mapped.sportCategory === 'Running' && distanceMeters >= 100
        ? Math.round(movingTimeSecs / (distanceMeters / 1000))
        : undefined;

    let trainingLoad: number;
    if (mapped.sportCategory === 'Running' && distanceMeters >= 400 && avgPaceSecsPerKm && avgPaceSecsPerKm > 0) {
      const intensityFactor = clamp(thresholdPace / avgPaceSecsPerKm, 0.45, 1.35);
      trainingLoad = Math.round(clamp((movingTimeSecs / 3600) * intensityFactor * intensityFactor * 100, 1, 450));
    } else if (avgHr >= 70) {
      const hrr = clamp((avgHr - rhr) / Math.max(30, lthr - rhr), 0.3, 1.25);
      trainingLoad = Math.round(clamp((movingTimeSecs / 3600) * ((0.64 * Math.exp(1.92 * hrr)) / 2.2) * 100, 1, 450));
    } else {
      trainingLoad = Math.round(
        clamp((movingTimeSecs / 3600) * (mapped.sportCategory === 'Strength' ? 42 : 52), 1, 300)
      );
    }

    const efficiencyFactor =
      mapped.sportCategory === 'Running' && avgHr > 0 && distanceMeters > 0
        ? Math.round((((distanceMeters / movingTimeSecs) * 60) / avgHr) * 100) / 100
        : 0;

    const hrZones = [0, 0, 0, 0, 0, 0, 0];
    if (avgHr > 0) {
      const ratio = avgHr / lthr;
      const idx =
        ratio < 0.72
          ? 0
          : ratio < 0.81
            ? 1
            : ratio < 0.89
              ? 2
              : ratio < 0.96
                ? 3
                : ratio < 1.03
                  ? 4
                  : ratio < 1.1
                    ? 5
                    : 6;
      hrZones[idx] = movingTimeSecs;
    }

    const defaultLabel =
      source === 'HEALTH_CONNECT' && mapped.label === 'Apple Watch Run'
        ? 'Health Connect Run'
        : mapped.label;

    const activity: UnifiedActivity = {
      id: `${source === 'HEALTH_CONNECT' ? 'hc' : 'apple-hk'}-${cleanId}`,
      ...(source === 'HEALTH_CONNECT'
        ? { healthConnectId: cleanId }
        : { appleHealthId: cleanId }),
      startDateLocal: formatLocalWallClockIso(parsedDate),
      startDateUtcMs: parsedDate.getTime(),
      name: rec.title?.trim() || defaultLabel,
      sportCategory: mapped.sportCategory,
      environment: mapped.environment,
      subType: mapped.subType,
      movingTimeSecs,
      distanceMeters,
      elevationGainMeters,
      trainingLoad,
      loadModelVersion: 3,
      avgHr,
      maxHr,
      ...(avgPaceSecsPerKm !== undefined ? { avgPaceSecsPerKm } : {}),
      aerobicDecouplingPct: 0,
      efficiencyFactor,
      firstHalfEf: efficiencyFactor,
      secondHalfEf: efficiencyFactor,
      ...(calories !== undefined ? { calories } : {}),
      deviceName: rec.sourceName?.trim() || (source === 'HEALTH_CONNECT' ? 'Health Connect' : 'Apple Watch'),
      zoneSecs: { hr: hrZones },
      stravaPrCount: 0,
      segmentEfforts: [],
      sourceBadges: [source === 'HEALTH_CONNECT' ? 'Health Connect' : 'Apple Watch'],
    };

    activities.push(activity);
  }

  return {
    activities,
    skippedStravaCount,
    skippedSelfEchoCount,
    skippedInvalidCount,
  };
}
