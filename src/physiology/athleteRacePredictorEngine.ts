import type {
  AthleteProfile,
  TargetGoal,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types.ts';
import {
  computeRawMarkVdot,
  pctVo2MaxAtDurationMins,
  solveVelocityMpmForTargetVo2,
  vo2AtVelocityMpm,
} from './trackSpeedReserveEngine.ts';

export interface RaceDistanceCatalogEntry {
  id: string;
  label: string;
  distanceMeters: number;
  isBaseline: boolean;
  isSprintOrMid: boolean;
}

export const RACE_DISTANCE_CATALOG: RaceDistanceCatalogEntry[] = [
  { id: '100m', label: '100m', distanceMeters: 100, isBaseline: false, isSprintOrMid: true },
  { id: '200m', label: '200m', distanceMeters: 200, isBaseline: false, isSprintOrMid: true },
  { id: '400m', label: '400m', distanceMeters: 400, isBaseline: false, isSprintOrMid: true },
  { id: '800m', label: '800m', distanceMeters: 800, isBaseline: false, isSprintOrMid: true },
  { id: '1500m', label: '1500m', distanceMeters: 1500, isBaseline: false, isSprintOrMid: false },
  { id: '1600m', label: '1600m', distanceMeters: 1600, isBaseline: false, isSprintOrMid: false },
  { id: 'mile', label: 'Mile', distanceMeters: 1609.344, isBaseline: false, isSprintOrMid: false },
  { id: '3000m', label: '3000m', distanceMeters: 3000, isBaseline: false, isSprintOrMid: false },
  { id: '3200m', label: '3200m', distanceMeters: 3200, isBaseline: false, isSprintOrMid: false },
  { id: '5k', label: '5K', distanceMeters: 5000, isBaseline: true, isSprintOrMid: false },
  { id: '10k', label: '10K', distanceMeters: 10000, isBaseline: true, isSprintOrMid: false },
  { id: 'half', label: 'Half', distanceMeters: 21097.5, isBaseline: true, isSprintOrMid: false },
  { id: 'marathon', label: 'Marathon', distanceMeters: 42195, isBaseline: false, isSprintOrMid: false },
];

export interface PredictedRaceEntry {
  id: string;
  label: string;
  distanceMeters: number;
  predictedSecs: number;
  predictedFormatted: string;
  paceSecsPerKm: number;
  previouslyRun: boolean;
  isGoal: boolean;
  previousBestSecs?: number;
  previousBestFormatted?: string;
  model: 'SPEED_RESERVE' | 'VDOT';
}

export interface AthleteRacePredictionsReport {
  vdot: number;
  thresholdPaceSecsPerKm: number;
  vo2maxRun: number;
  predictions: PredictedRaceEntry[];
  previouslyRunCount: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function formatRacePredictionTime(secs: number): string {
  if (!Number.isFinite(secs) || secs <= 0) return '—';
  if (secs < 60) {
    return `${secs.toFixed(1)}s`;
  }
  if (secs < 900) {
    const mins = Math.floor(secs / 60);
    const rem = secs - mins * 60;
    return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
  }
  const rounded = Math.round(secs);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const remSecs = rounded % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(remSecs).padStart(2, '0')}`;
  }
  return `${mins}:${String(remSecs).padStart(2, '0')}`;
}

function matchCatalogByText(rawText: string): RaceDistanceCatalogEntry | null {
  const s = rawText.toLowerCase();
  if (!s) return null;
  if (/\bmarathon\b/.test(s) && !/\bhalf\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === 'marathon') || null;
  if (/\bhalf[\s-]*marathon\b|\b13\.1\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === 'half') || null;
  if (/\b10\s*k\b|\b10000\s*m?\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '10k') || null;
  if (/\b5\s*k\b|\b5000\s*m?\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '5k') || null;
  if (/\b3200\s*m?\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '3200m') || null;
  if (/\b3000\s*m?\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '3000m') || null;
  if (/\b1\s*mile\b|\bmile\b|\b1609\s*m?\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === 'mile') || null;
  if (/\b1600\s*m?\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '1600m') || null;
  if (/\b1500\s*m?\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '1500m') || null;
  if (/\b800\s*m\b|\b800m\b|\b800\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '800m') || null;
  if (/\b400\s*m\b|\b400m\b|\b400\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '400m') || null;
  if (/\b200\s*m\b|\b200m\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '200m') || null;
  if (/\b100\s*m\b|\b100m\b/.test(s)) return RACE_DISTANCE_CATALOG.find((c) => c.id === '100m') || null;
  return null;
}

function matchCatalogByMeters(meters: number): RaceDistanceCatalogEntry | null {
  if (!Number.isFinite(meters) || meters < 90) return null;
  let best: RaceDistanceCatalogEntry | null = null;
  let bestRelErr = 1;
  for (const entry of RACE_DISTANCE_CATALOG) {
    const relErr = Math.abs(meters - entry.distanceMeters) / entry.distanceMeters;
    const tolerance = entry.distanceMeters <= 1650 ? 0.045 : 0.05;
    if (relErr <= tolerance && relErr < bestRelErr) {
      best = entry;
      bestRelErr = relErr;
    }
  }
  return best;
}

function solveDanielsDurationSecs(vdot: number, distanceMeters: number): number {
  let tMins = clamp(distanceMeters / 250, 1.5, 360);
  for (let i = 0; i < 14; i++) {
    const targetVo2 = vdot * pctVo2MaxAtDurationMins(tMins);
    const velMpm = solveVelocityMpmForTargetVo2(targetVo2);
    tMins = distanceMeters / Math.max(85, velMpm);
  }
  return tMins * 60;
}

/**
 * Pure dynamic race-time predictor across 100m -> Marathon using:
 *  - Anaerobic Speed Reserve (ASR) for 100m-800m, calibrated to sprint/mid-distance PRs when run
 *  - Daniels-Gilbert VDOT solver for 1500m-Marathon
 * Automatically surfaces every distance the athlete has previously run plus baseline 5K/10K/Half.
 */
export function computeAthleteRacePredictions(params: {
  activities: UnifiedActivity[];
  athleteProfile?: AthleteProfile | null;
  wellnessDays?: UnifiedWellnessDay[];
  targetGoals?: TargetGoal[];
  includeBaselineDefaultShort?: boolean;
}): AthleteRacePredictionsReport {
  const {
    activities,
    athleteProfile,
    wellnessDays = [],
    targetGoals = [],
    includeBaselineDefaultShort = false,
  } = params;

  const prevBestByDistId = new Map<string, number>();
  const prevRunDistIds = new Set<string>();
  const goalDistIds = new Set<string>();

  const recordBest = (distId: string, timeSecs?: number) => {
    prevRunDistIds.add(distId);
    if (typeof timeSecs === 'number' && Number.isFinite(timeSecs) && timeSecs > 5) {
      const existing = prevBestByDistId.get(distId);
      if (!existing || timeSecs < existing) {
        prevBestByDistId.set(distId, timeSecs);
      }
    }
  };

  for (const act of activities) {
    if (act.sportCategory !== 'Running') continue;
    const lowerName = (act.name || '').toLowerCase();
    const looksLikeRaceKeyword =
      Boolean(act.officialRaceData) ||
      Boolean(act.isCompetitionDay) ||
      /\b(race|time trial|tt\b|meet|invitational|invite|championship|prelim|final|all-comers)\b/.test(
        lowerName
      );

    // 1. Official FAT/meet metadata takes highest precedence
    if (act.officialRaceData) {
      const labelMatch =
        matchCatalogByText(act.officialRaceData.eventLabel || '') ||
        matchCatalogByMeters(act.officialRaceData.eventDistanceMeters) ||
        matchCatalogByText(act.name || '') ||
        matchCatalogByMeters(act.distanceMeters);
      if (labelMatch) {
        const markSecs =
          act.officialRaceData.fatTimeSecs > 5
            ? act.officialRaceData.fatTimeSecs
            : act.movingTimeSecs > 5
              ? act.movingTimeSecs
              : undefined;
        recordBest(labelMatch.id, markSecs);
        continue;
      }
    }

    // 2. Exact activity distance matches a standard race distance (~+-4.5%)
    const meterMatch = matchCatalogByMeters(act.distanceMeters);
    const textMatch = matchCatalogByText(act.name || '');

    if (meterMatch && act.movingTimeSecs > 8) {
      const avgSpeedMps = act.distanceMeters / act.movingTimeSecs;
      const isCompetitivePace =
        (meterMatch.distanceMeters <= 850 && avgSpeedMps >= 3.2) ||
        (meterMatch.distanceMeters > 850 && avgSpeedMps >= 2.2);
      if (looksLikeRaceKeyword || meterMatch.distanceMeters >= 800 || isCompetitivePace) {
        const chosen =
          textMatch &&
          Math.abs(textMatch.distanceMeters - act.distanceMeters) / act.distanceMeters <= 0.08
            ? textMatch
            : meterMatch;
        recordBest(chosen.id, act.movingTimeSecs);
        continue;
      }
    }

    // 3. Explicit race title naming a shorter track distance (e.g. "400m Finals" w/ warmup GPS)
    if (looksLikeRaceKeyword && textMatch) {
      recordBest(textMatch.id, undefined);
    }
  }

  for (const goal of targetGoals) {
    if (goal.sportCategory && goal.sportCategory !== 'Running') continue;
    const matched = matchCatalogByText(goal.title || '');
    if (matched) {
      goalDistIds.add(matched.id);
    }
  }

  // Calibrate aerobic VDOT from LT2 pace, VO2max, or best previously run distance mark >= 1500m
  const rawLt = athleteProfile?.thresholdPaceSecsPerKm;
  const lt2PaceSecsPerKm =
    typeof rawLt === 'number' && rawLt >= 130 && rawLt <= 540 ? rawLt : 228;
  const ltVelMpm = 60000 / lt2PaceSecsPerKm;
  const vdotFromLt2 = vo2AtVelocityMpm(ltVelMpm) / 0.865;

  let bestEnduranceMarkVdot = 0;
  for (const entry of RACE_DISTANCE_CATALOG) {
    if (entry.distanceMeters >= 1500) {
      const bestSecs = prevBestByDistId.get(entry.id);
      if (bestSecs && bestSecs > 120) {
        const v = computeRawMarkVdot(entry.distanceMeters, bestSecs);
        if (v > bestEnduranceMarkVdot) bestEnduranceMarkVdot = v;
      }
    }
  }

  const latestWellness = [...wellnessDays].reverse().find((w) => (w.vo2MaxRunning || 0) > 0);
  const vo2maxRun = athleteProfile?.vo2MaxRunning || latestWellness?.vo2MaxRunning || 0;

  const baseVdot =
    bestEnduranceMarkVdot > 0
      ? clamp(vdotFromLt2 * 0.45 + bestEnduranceMarkVdot * 0.55, 25, 88)
      : clamp(vdotFromLt2, 25, 88);

  // Calibrate Maximum Sprint Speed (MSS) for 100m-800m Speed Reserve
  const secs1500 = solveDanielsDurationSecs(baseVdot, 1500);
  const speed1500Mps = 1500 / secs1500;
  let mssMps = clamp(speed1500Mps * 1.48, 6.2, 9.7);

  // If athlete has run a fast 100m, 200m, 400m, or 800m mark, tune MSS toward their true speed profile
  const sprintAnchors: Array<{ dist: number; secs: number }> = [];
  for (const id of ['100m', '200m', '400m'] as const) {
    const s = prevBestByDistId.get(id);
    const meta = RACE_DISTANCE_CATALOG.find((c) => c.id === id);
    if (s && meta) sprintAnchors.push({ dist: meta.distanceMeters, secs: s });
  }
  if (sprintAnchors.length > 0) {
    // 100m avg + reaction offset (~0.7s fly differential), 400m ratio ~1.18 to peak speed
    const inferredMssList = sprintAnchors.map((a) => {
      const avgSpeed = a.dist / a.secs;
      const factor = a.dist <= 120 ? 1.12 : a.dist <= 220 ? 1.1 : 1.19;
      return clamp(avgSpeed * factor, 5.5, 10.2);
    });
    const avgInferredMss =
      inferredMssList.reduce((acc, val) => acc + val, 0) / inferredMssList.length;
    mssMps = clamp(mssMps * 0.25 + avgInferredMss * 0.75, 5.5, 10.2);
  }

  // Build selected distance set (Always include 5K/10K/Half + every previously run distance + goal distances)
  const includeIds = new Set<string>(
    RACE_DISTANCE_CATALOG.filter((c) => c.isBaseline).map((c) => c.id)
  );
  if (includeBaselineDefaultShort) {
    includeIds.add('800m');
    includeIds.add('mile');
  }
  for (const id of prevRunDistIds) includeIds.add(id);
  for (const id of goalDistIds) includeIds.add(id);

  // Decay parameter mapping d in [100m..1500m] smoothly from MSS to 1500m speed
  const predictions: PredictedRaceEntry[] = [];
  for (const entry of RACE_DISTANCE_CATALOG) {
    if (!includeIds.has(entry.id)) continue;

    let predictedSecs: number;
    let model: 'SPEED_RESERVE' | 'VDOT' = 'VDOT';

    if (entry.distanceMeters < 1500) {
      model = 'SPEED_RESERVE';
      const frac = clamp((entry.distanceMeters - 100) / (1500 - 100), 0, 1);
      // Smooth physiological ASR curve plus subtle block-start reaction allowance on <= 200m
      const asrFraction = Math.pow(Math.max(0, 1 - frac), 1.42);
      const speedMps = speed1500Mps + (mssMps - speed1500Mps) * asrFraction;
      const startOverhead = entry.distanceMeters <= 120 ? 0.55 : entry.distanceMeters <= 220 ? 0.35 : 0.15;
      predictedSecs = entry.distanceMeters / Math.max(2.5, speedMps) + startOverhead;
    } else {
      predictedSecs = solveDanielsDurationSecs(baseVdot, entry.distanceMeters);
    }

    const paceSecsPerKm = predictedSecs / (entry.distanceMeters / 1000);
    const prevBestSecs = prevBestByDistId.get(entry.id);

    predictions.push({
      id: entry.id,
      label: entry.label,
      distanceMeters: entry.distanceMeters,
      predictedSecs: Number(predictedSecs.toFixed(1)),
      predictedFormatted: formatRacePredictionTime(predictedSecs),
      paceSecsPerKm: Math.round(paceSecsPerKm),
      previouslyRun: prevRunDistIds.has(entry.id),
      isGoal: goalDistIds.has(entry.id),
      ...(prevBestSecs
        ? {
            previousBestSecs: Number(prevBestSecs.toFixed(1)),
            previousBestFormatted: formatRacePredictionTime(prevBestSecs),
          }
        : {}),
      model,
    });
  }

  return {
    vdot: Number(baseVdot.toFixed(1)),
    thresholdPaceSecsPerKm: Math.round(lt2PaceSecsPerKm),
    vo2maxRun: vo2maxRun > 0 ? Math.round(vo2maxRun) : Math.round(baseVdot),
    predictions,
    previouslyRunCount: prevRunDistIds.size,
  };
}
