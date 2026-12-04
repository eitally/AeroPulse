import type { UnifiedWellnessDay } from '../types.ts';
import type { NativeHealthRecoverySample } from './nativeMobileBridge.ts';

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
