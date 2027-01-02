export type TaperRaceDistanceId = '5k' | '10k' | 'half' | 'marathon';

export interface TaperSimulationInput {
  distanceId: TaperRaceDistanceId;
  weeksToRace: number; // 2..16
  currentWeeklyMeters: number;
  peakWeeklyMeters: number;
  taperWeeks: 1 | 2 | 3;
  taperReductionPct: number; // 20..55
  currentCtl: number;
  currentAtl: number;
  baseVdot?: number;
  thresholdPaceSecsPerKm?: number;
  /** Optional canonical baseline race time (seconds) from computeAthleteRacePredictions so Taper matches Overview exactly. */
  baselineRaceSecsOverride?: number;
}

export interface TaperSimulationDay {
  dayIndex: number; // 1..weeksToRace*7
  weekNum: number;
  ctl: number;
  atl: number;
  tsb: number;
  dailyTss: number;
  isTaper: boolean;
}

export interface TaperSimulationWeek {
  weekNum: number;
  plannedMeters: number;
  weeklyTss: number;
  phase: 'BUILD' | 'DELOAD' | 'TAPER';
  endCtl: number;
  endAtl: number;
  endTsb: number;
  rampPctVsPrev: number;
}

export interface TaperSimulationResult {
  distanceId: TaperRaceDistanceId;
  distanceMeters: number;
  weeks: TaperSimulationWeek[];
  days: TaperSimulationDay[];
  raceDayCtl: number;
  raceDayAtl: number;
  raceDayTsb: number;
  peakCtl: number;
  maxWeeklyRampPct: number;
  maxAcwr: number;
  readinessBand: 'PEAK_FRESH' | 'RACE_READY' | 'UNDER_TAPERED' | 'OVER_TAPERED';
  readinessLabel: string;
  boneStressRisk: 'LOW' | 'MODERATE' | 'HIGH';
  baselineRaceSecs: number;
  predictedRaceSecs: number;
  deltaSecsVsCurrent: number;
  predictedRaceFormatted: string;
  baselineRaceFormatted: string;
}

const RACE_DISTANCES_METERS: Record<TaperRaceDistanceId, number> = {
  '5k': 5000,
  '10k': 10000,
  half: 21097.5,
  marathon: 42195,
};

const CTL_DECAY = Math.exp(-1 / 42);
const ATL_DECAY = Math.exp(-1 / 7);

export function formatRaceFinishClock(totalSecs: number): string {
  const safe = Math.max(60, Math.round(totalSecs));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function estimateBaselineRaceSecs(
  distanceId: TaperRaceDistanceId,
  thresholdPaceSecsPerKm: number,
  baseVdot?: number
): number {
  const distKm = RACE_DISTANCES_METERS[distanceId] / 1000;
  // Derive an effective 10K/LT2 anchor: use thresholdPaceSecsPerKm directly (default ~4:05/km if missing),
  // gently calibrated when VDOT is provided.
  let lt2Pace = thresholdPaceSecsPerKm > 150 && thresholdPaceSecsPerKm < 540 ? thresholdPaceSecsPerKm : 245;
  if (baseVdot && Number.isFinite(baseVdot) && baseVdot >= 28 && baseVdot <= 88) {
    // Smooth empirical inverse mapping from VDOT to approximate LT2 pace (s/km)
    const vdotLt2 = Math.max(165, Math.min(460, 495 - (baseVdot - 30) * 5.6));
    lt2Pace = thresholdPaceSecsPerKm > 150 && thresholdPaceSecsPerKm < 540
      ? lt2Pace * 0.65 + vdotLt2 * 0.35
      : vdotLt2;
  }
  const paceFactor: Record<TaperRaceDistanceId, number> = {
    '5k': 0.94,
    '10k': 0.985,
    half: 1.035,
    marathon: 1.11,
  };
  return Math.round(distKm * lt2Pace * paceFactor[distanceId]);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function simulateRaceTaperPlan(input: TaperSimulationInput): TaperSimulationResult {
  const weeksToRace = clamp(Math.round(input.weeksToRace || 8), 2, 16);
  const taperWeeks = clamp(Math.round(input.taperWeeks || 2), 1, Math.min(3, weeksToRace - 1)) as
    | 1
    | 2
    | 3;
  const taperReductionPct = clamp(input.taperReductionPct || 35, 20, 55);
  const startMeters = Math.max(8000, input.currentWeeklyMeters || 32000);
  const peakMeters = Math.max(startMeters * 0.85, Math.min(180000, input.peakWeeklyMeters || startMeters * 1.2));
  const startCtl = clamp(Number.isFinite(input.currentCtl) ? input.currentCtl : 38, 5, 160);
  const startAtl = clamp(Number.isFinite(input.currentAtl) ? input.currentAtl : startCtl, 0, 220);

  // Anchor TSS/km to athlete's current CTL/volume ratio so simulations stay physiologically faithful
  const baseWeeklyTssHeuristic = Math.max(120, startCtl * 7);
  const rawTssPerKm = baseWeeklyTssHeuristic / Math.max(10, startMeters / 1000);
  const tssPerKm = clamp(rawTssPerKm, 5.2, 10.5);

  const buildWeeksCount = weeksToRace - taperWeeks;
  const weeks: TaperSimulationWeek[] = [];
  const days: TaperSimulationDay[] = [];

  let ctl = startCtl;
  let atl = startAtl;
  let peakCtl = startCtl;
  let maxWeeklyRampPct = 0;
  let maxAcwr = startCtl > 0 ? startAtl / startCtl : 1;
  let prevMeters = startMeters;

  // Classic daily distribution weights (Mon easy, Tue quality, Wed easy, Thu tempo, Fri easy, Sat long, Sun rest/shakeout)
  const dayWeights = [0.11, 0.17, 0.12, 0.16, 0.10, 0.24, 0.10];

  let dayIndex = 0;
  for (let w = 1; w <= weeksToRace; w += 1) {
    let phase: 'BUILD' | 'DELOAD' | 'TAPER' = 'BUILD';
    let plannedMeters = peakMeters;

    if (w <= buildWeeksCount) {
      const progress = buildWeeksCount <= 1 ? 1 : (w - 1) / (buildWeeksCount - 1);
      const linearMeters = startMeters + (peakMeters - startMeters) * progress;
      const isAbsorptionWeek = buildWeeksCount >= 5 && w < buildWeeksCount && w % 4 === 0;
      if (isAbsorptionWeek) {
        phase = 'DELOAD';
        plannedMeters = linearMeters * 0.82;
      } else {
        plannedMeters = linearMeters;
      }
    } else {
      phase = 'TAPER';
      const tStep = w - buildWeeksCount; // 1..taperWeeks
      const tFrac = tStep / taperWeeks; // reaches 1 on race week
      const endMult = 1 - taperReductionPct / 100;
      const stepMult = 1 - (1 - endMult) * tFrac;
      plannedMeters = peakMeters * stepMult;
    }

    const rampPctVsPrev =
      prevMeters > 0 ? Math.round(((plannedMeters - prevMeters) / prevMeters) * 1000) / 10 : 0;
    if (phase === 'BUILD' && rampPctVsPrev > maxWeeklyRampPct) {
      maxWeeklyRampPct = rampPctVsPrev;
    }

    const intensityFactor = phase === 'TAPER' ? 1.06 : phase === 'DELOAD' ? 0.94 : 1.0;
    const weeklyTss = (plannedMeters / 1000) * tssPerKm * intensityFactor;

    for (let d = 0; d < 7; d += 1) {
      dayIndex += 1;
      const dailyTss = weeklyTss * dayWeights[d];
      ctl = ctl * CTL_DECAY + dailyTss * (1 - CTL_DECAY);
      atl = atl * ATL_DECAY + dailyTss * (1 - ATL_DECAY);
      const tsb = ctl - atl;
      if (ctl > peakCtl) peakCtl = ctl;
      const acwr = ctl > 10 ? atl / ctl : 1;
      if (acwr > maxAcwr) maxAcwr = acwr;

      days.push({
        dayIndex,
        weekNum: w,
        ctl: Number(ctl.toFixed(1)),
        atl: Number(atl.toFixed(1)),
        tsb: Number(tsb.toFixed(1)),
        dailyTss: Number(dailyTss.toFixed(1)),
        isTaper: phase === 'TAPER',
      });
    }

    weeks.push({
      weekNum: w,
      plannedMeters: Math.round(plannedMeters),
      weeklyTss: Math.round(weeklyTss),
      phase,
      endCtl: Number(ctl.toFixed(1)),
      endAtl: Number(atl.toFixed(1)),
      endTsb: Number((ctl - atl).toFixed(1)),
      rampPctVsPrev,
    });

    prevMeters = plannedMeters;
  }

  const raceDayCtl = Number(ctl.toFixed(1));
  const raceDayAtl = Number(atl.toFixed(1));
  const raceDayTsb = Number((ctl - atl).toFixed(1));

  let readinessBand: TaperSimulationResult['readinessBand'] = 'PEAK_FRESH';
  let readinessLabel = 'Peak Fresh';
  if (raceDayTsb < 0) {
    readinessBand = 'UNDER_TAPERED';
    readinessLabel = 'Under-Tapered';
  } else if (raceDayTsb < 6) {
    readinessBand = 'RACE_READY';
    readinessLabel = 'Race Ready';
  } else if (raceDayTsb > 22) {
    readinessBand = 'OVER_TAPERED';
    readinessLabel = 'Over-Tapered';
  }

  let boneStressRisk: TaperSimulationResult['boneStressRisk'] = 'LOW';
  if (maxWeeklyRampPct > 15 || maxAcwr > 1.38) {
    boneStressRisk = 'HIGH';
  } else if (maxWeeklyRampPct > 10 || maxAcwr > 1.22) {
    boneStressRisk = 'MODERATE';
  }

  const baselineRaceSecs =
    typeof input.baselineRaceSecsOverride === 'number' &&
    Number.isFinite(input.baselineRaceSecsOverride) &&
    input.baselineRaceSecsOverride > 60
      ? Math.round(input.baselineRaceSecsOverride)
      : estimateBaselineRaceSecs(
          input.distanceId,
          input.thresholdPaceSecsPerKm || 245,
          input.baseVdot
        );

  // Smooth performance projection:
  // - CTL gain yields up to ~2.8% endurance speed gain (scaled more for longer races).
  // - TSB freshness peaks around +12; carried fatigue (< 0) or excessive detraining (> +22) costs time.
  const distGainWeight: Record<TaperRaceDistanceId, number> = {
    '5k': 0.55,
    '10k': 0.78,
    half: 1.0,
    marathon: 1.22,
  };
  const ctlDeltaPct = clamp((raceDayCtl - startCtl) / Math.max(25, startCtl), -0.25, 0.45);
  const fitnessGainFrac = ctlDeltaPct * 0.085 * distGainWeight[input.distanceId];

  let freshnessBonusFrac = 0;
  if (raceDayTsb >= 6 && raceDayTsb <= 18) {
    freshnessBonusFrac = 0.012;
  } else if (raceDayTsb >= 0 && raceDayTsb < 6) {
    freshnessBonusFrac = 0.004 + (raceDayTsb / 6) * 0.008;
  } else if (raceDayTsb < 0) {
    freshnessBonusFrac = clamp(raceDayTsb * 0.0018, -0.04, 0);
  } else {
    freshnessBonusFrac = 0.012 - clamp((raceDayTsb - 18) * 0.0012, 0, 0.028);
  }

  const totalSpeedAdj = clamp(fitnessGainFrac + freshnessBonusFrac, -0.06, 0.065);
  const predictedRaceSecs = Math.round(baselineRaceSecs * (1 - totalSpeedAdj));
  const deltaSecsVsCurrent = predictedRaceSecs - baselineRaceSecs;

  return {
    distanceId: input.distanceId,
    distanceMeters: RACE_DISTANCES_METERS[input.distanceId],
    weeks,
    days,
    raceDayCtl,
    raceDayAtl,
    raceDayTsb,
    peakCtl: Number(peakCtl.toFixed(1)),
    maxWeeklyRampPct: Number(maxWeeklyRampPct.toFixed(1)),
    maxAcwr: Number(maxAcwr.toFixed(2)),
    readinessBand,
    readinessLabel,
    boneStressRisk,
    baselineRaceSecs,
    predictedRaceSecs,
    deltaSecsVsCurrent,
    predictedRaceFormatted: formatRaceFinishClock(predictedRaceSecs),
    baselineRaceFormatted: formatRaceFinishClock(baselineRaceSecs),
  };
}
