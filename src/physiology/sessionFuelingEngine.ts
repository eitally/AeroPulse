import type { EditableWorkoutBlock } from '../components/today/TodayWorkoutBlockEditor';
import type { PlannedWorkoutEvent, SportCategory } from '../types';

export type CarbCodingTier = 'HIGH' | 'MODERATE' | 'BASELINE';

export interface SessionFuelPlan {
  tier: CarbCodingTier;
  tierLabel: string;
  dotColorLight: string;
  dotColorDark: string;
  whyShort: string;
  carbsLabel: string;
  hydrationLabel: string;
  inSessionLine: string;
  totalMins: number;
  qualityMins: number;
}

export interface SessionFuelInput {
  sport: SportCategory;
  blocks: EditableWorkoutBlock[];
  yesterdayLoadTss?: number;
  tomorrowPlannedLoadTss?: number;
  isHotWeather?: boolean;
  plainLanguageMode?: boolean;
}

/**
 * SafeSport & RED-S compliant glycogen periodization and intra-session fueling engine.
 * Grounded in Impey et al. (2018) "Fuel for the Work Required" and Jeukendrup (2014)
 * intestinal SGLT1/GLUT5 oxidation limits (zero body-weight or restrictive calorie inputs).
 */
export function computeSessionFuelPlan(input: SessionFuelInput): SessionFuelPlan {
  const {
    sport,
    blocks,
    yesterdayLoadTss = 0,
    tomorrowPlannedLoadTss = 0,
    isHotWeather = false,
    plainLanguageMode = false,
  } = input;

  let totalMins = 0;
  let tempoMins = 0;
  let thresholdMins = 0;
  let vo2SprintMins = 0;

  for (const b of blocks) {
    const m = Math.max(0, Number(b.mins || 0));
    totalMins += m;
    if (b.type === 'z3') tempoMins += m;
    else if (b.type === 'z4') thresholdMins += m;
    else if (b.type === 'z5' || b.type === 'sprint') vo2SprintMins += m;
  }

  const qualityMins = Number(
    (0.6 * tempoMins + 1.15 * thresholdMins + 1.45 * vo2SprintMins).toFixed(1)
  );
  const gwi = totalMins + 1.35 * qualityMins;
  const isCycling = sport === 'Cycling';

  let tier: CarbCodingTier = 'MODERATE';
  let whyShort = `${totalMins}m aerobic support`;

  if (
    totalMins >= 85 ||
    qualityMins >= 22 ||
    gwi >= 88 ||
    (yesterdayLoadTss >= 95 && totalMins >= 45) ||
    tomorrowPlannedLoadTss >= 95
  ) {
    tier = 'HIGH';
    if (thresholdMins + vo2SprintMins >= 16) {
      whyShort = `${Math.round(thresholdMins + vo2SprintMins)}m high-glycolytic work`;
    } else if (totalMins >= 85) {
      whyShort = `${totalMins}m endurance demand`;
    } else if (tomorrowPlannedLoadTss >= 95) {
      whyShort = '24h pre-load for tomorrow';
    } else {
      whyShort = 'Glycogen replenishment';
    }
  } else if (
    totalMins <= 42 &&
    qualityMins < 6 &&
    yesterdayLoadTss < 85 &&
    tomorrowPlannedLoadTss < 90
  ) {
    tier = 'BASELINE';
    whyShort = 'Short aerobic session';
  } else if (yesterdayLoadTss >= 85) {
    tier = 'MODERATE';
    whyShort = 'Restore yesterday’s load';
  } else if (qualityMins >= 10) {
    tier = 'MODERATE';
    whyShort = `${Math.round(tempoMins + thresholdMins + vo2SprintMins)}m quality stimulus`;
  }

  if (isHotWeather) {
    whyShort = `${whyShort} · Heat`;
  }

  // Intra-session exogenous carbohydrate rate (g/hr) based on intestinal transporter limits
  let carbsLabel = 'Water only';
  if (totalMins > 150) {
    carbsLabel = isCycling ? '85–95 g/hr (1:0.8 dual)' : '75–85 g/hr (1:0.8 dual)';
  } else if (totalMins >= 90 || (totalMins >= 75 && gwi >= 112)) {
    carbsLabel = isCycling ? '70–85 g/hr (2:1 dual)' : '60–75 g/hr (2:1 dual)';
  } else if (totalMins >= 60 && gwi >= 72) {
    carbsLabel = isCycling ? '45–60 g/hr carbs' : '30–45 g/hr carbs';
  } else if (totalMins >= 45 && qualityMins >= 16) {
    carbsLabel = isCycling ? '30–40 g/hr carbs' : '25–30 g/hr carbs';
  } else if (totalMins >= 60) {
    carbsLabel = isCycling ? '30–45 g/hr carbs' : '25–35 g/hr carbs';
  }

  // Fluid & sodium replacement
  const heatFluidBonus = isHotWeather ? 200 : 0;
  const heatSodiumBonus = isHotWeather ? 250 : 0;

  let hydrationLabel = 'Sip to thirst';
  if (totalMins >= 75) {
    hydrationLabel = `${600 + heatFluidBonus} mL/hr · ${550 + heatSodiumBonus} mg Na+`;
  } else if (totalMins >= 45 || isHotWeather) {
    hydrationLabel = `${500 + heatFluidBonus} mL/hr · ${450 + heatSodiumBonus} mg Na+`;
  }

  const tierLabel = plainLanguageMode
    ? tier === 'HIGH'
      ? 'High Carb Day'
      : tier === 'MODERATE'
        ? 'Moderate Carb Day'
        : 'Balanced Meals'
    : tier === 'HIGH'
      ? 'High Carb'
      : tier === 'MODERATE'
        ? 'Moderate Carb'
        : 'Baseline Carb';

  const dotColorLight =
    tier === 'HIGH' ? '#1E4D36' : tier === 'MODERATE' ? '#D97706' : '#57544D';
  const dotColorDark =
    tier === 'HIGH' ? '#34D399' : tier === 'MODERATE' ? '#FBBF24' : '#A39E93';

  const inSessionLine =
    carbsLabel === 'Water only' && hydrationLabel === 'Sip to thirst'
      ? plainLanguageMode
        ? 'During: Water to thirst'
        : 'In-session: Water to thirst'
      : `${carbsLabel} · ${hydrationLabel}`;

  return {
    tier,
    tierLabel,
    dotColorLight,
    dotColorDark,
    whyShort,
    carbsLabel,
    hydrationLabel,
    inSessionLine,
    totalMins,
    qualityMins,
  };
}

export function computePlannedEventFuelCue(ev: PlannedWorkoutEvent): string | null {
  const mins = Math.max(0, Math.round((ev.plannedDurationSecs || 0) / 60));
  const load = Math.max(0, Number(ev.plannedLoad || 0));
  const text = `${ev.name || ''} ${ev.targetZoneSummary || ''} ${ev.workoutSyntax || ''}`;
  const isQuality = /threshold|lt2|vo2|tempo|interval|race|marathon|sweet\s*spot|z4|z5/i.test(text);
  const isCycling = ev.sportCategory === 'Cycling';

  if (mins < 55 && !isQuality && load < 65) return null;

  if (mins >= 95) {
    return `Fuel: High Carb · ${isCycling ? '70–85' : '60–75'} g/hr · 600 mL/hr`;
  }
  if (mins >= 60 || isQuality) {
    return `Fuel: ${mins >= 75 || load >= 80 ? 'High' : 'Moderate'} Carb · ${isCycling ? '35–50' : '25–40'} g/hr · 500 mL/hr`;
  }
  return null;
}
