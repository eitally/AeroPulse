import type { PlannedWorkoutEvent, UnifiedActivity } from '../types';

export type ExecutionMode = 'PLAN' | 'EXEC';
export type ExecutionTone = 'PRIME' | 'INFO' | 'CAUTION';

export interface ActivityExecutionEvaluation {
  score: number;
  mode: ExecutionMode;
  pacingTag: string;
  badgeLabel: string;
  shortLabel: string;
  tone: ExecutionTone;
  tooltip: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Athletica.ai-inspired dual-mode Workout Execution & Pacing Discipline evaluator.
 * - Scheduled days (`mode: 'PLAN'`): scores Duration Adherence (35%), Load/Zone Adherence (35%),
 *   and Pacing/Drift Discipline (30%).
 * - Unscheduled days (`mode: 'EXEC'`): scores intrinsic pacing steadiness, interval fade, and
 *   cardiac decoupling so ad-hoc sessions never show dead "Unscheduled" placeholders.
 */
export function evaluateActivityExecution(
  activity: UnifiedActivity,
  matchedPlan?: PlannedWorkoutEvent | null
): ActivityExecutionEvaluation {
  const actSecs = Math.max(0, Number(activity.movingTimeSecs || 0));
  const actLoad = Math.max(0, Number(activity.trainingLoad || 0));
  const drift =
    typeof activity.aerobicDecouplingPct === 'number' &&
    Number.isFinite(activity.aerobicDecouplingPct)
      ? activity.aerobicDecouplingPct
      : null;
  const vi =
    typeof activity.variabilityIndex === 'number' && Number.isFinite(activity.variabilityIndex)
      ? activity.variabilityIndex
      : 1.02;

  // Evaluate work-interval pacing consistency when intervals exist
  const workIntervals = (activity.intervals || []).filter(
    (iv) => iv.type === 'WORK' && ((iv.avgPaceSecsPerKm || 0) > 0 || (iv.avgWatts || 0) > 0)
  );

  let paceScore = 92;
  let pacingTag = 'Steady';

  if (workIntervals.length >= 2) {
    const metrics = workIntervals.map((iv) =>
      activity.sportCategory === 'Cycling' && (iv.avgWatts || 0) > 0
        ? Number(iv.avgWatts)
        : Number(iv.avgPaceSecsPerKm || 240)
    );
    const mean = metrics.reduce((a, b) => a + b, 0) / Math.max(1, metrics.length);
    const variance =
      metrics.reduce((acc, m) => acc + (m - mean) * (m - mean), 0) / Math.max(1, metrics.length);
    const cvPct = mean > 0 ? (Math.sqrt(variance) / mean) * 100 : 0;

    const first = metrics[0];
    const last = metrics[metrics.length - 1];
    // For running pace (s/km), positive delta = slowed down; for cycling watts, negative delta = faded
    const fadePct =
      activity.sportCategory === 'Cycling' && (workIntervals[0].avgWatts || 0) > 0
        ? ((first - last) / Math.max(1, mean)) * 100
        : ((last - first) / Math.max(1, mean)) * 100;

    paceScore = clamp(
      Math.round(98 - Math.max(0, cvPct - 1.4) * 5.2 - Math.max(0, fadePct - 1.5) * 3.8),
      48,
      99
    );

    if (fadePct <= -1.0) pacingTag = 'Neg Split';
    else if (Math.abs(fadePct) < 2.5 && cvPct <= 3.2) pacingTag = 'Even';
    else if (fadePct >= 2.5) pacingTag = 'Fade';
    else pacingTag = 'Controlled';
  } else {
    const effectiveDrift = drift != null ? Math.abs(drift) : 2.8;
    const surgePenalty = vi > 1.09 ? Math.min(12, Math.round((vi - 1.09) * 90)) : 0;
    paceScore = clamp(
      Math.round(96 - Math.max(0, effectiveDrift - 3.2) * 4.5 - surgePenalty),
      52,
      98
    );

    if (effectiveDrift <= 3.8 && vi <= 1.05) pacingTag = 'Steady';
    else if (effectiveDrift <= 5.5) pacingTag = 'Controlled';
    else pacingTag = 'Drift';
  }

  if (matchedPlan && ((matchedPlan.plannedDurationSecs || 0) > 0 || (matchedPlan.plannedLoad || 0) > 0)) {
    const planSecs = Math.max(900, Number(matchedPlan.plannedDurationSecs || actSecs || 2700));
    const planLoad = Math.max(20, Number(matchedPlan.plannedLoad || actLoad || 50));

    const durErr = Math.abs(actSecs - planSecs) / planSecs;
    const durScore = clamp(Math.round(100 - Math.max(0, durErr - 0.08) * 105), 35, 100);

    const loadErr = Math.abs(actLoad - planLoad) / planLoad;
    const isPlannedEasy = /easy|recovery|z1|z2|flush|base/i.test(
      `${matchedPlan.name} ${matchedPlan.targetZoneSummary || ''}`
    );
    const zArr = activity.zoneSecs?.hr || activity.zoneSecs?.pace || activity.zoneSecs?.power || [];
    const totalZoneSecs = zArr.reduce((a, b) => a + (b || 0), 0);
    const hardZoneShare =
      totalZoneSecs > 0
        ? ((zArr[2] || 0) + (zArr[3] || 0) + (zArr[4] || 0) + (zArr[5] || 0)) / totalZoneSecs
        : 0;
    const overcookPenalty = isPlannedEasy && hardZoneShare > 0.38 ? 10 : 0;

    const loadScore = clamp(
      Math.round(100 - Math.max(0, loadErr - 0.1) * 92 - overcookPenalty),
      35,
      100
    );

    const composite = clamp(
      Math.round(0.35 * durScore + 0.35 * loadScore + 0.3 * paceScore),
      35,
      99
    );
    const tone: ExecutionTone = composite >= 85 ? 'PRIME' : composite >= 70 ? 'INFO' : 'CAUTION';

    return {
      score: composite,
      mode: 'PLAN',
      pacingTag,
      badgeLabel: `${composite}% Plan · ${pacingTag}`,
      shortLabel: `${composite}%`,
      tone,
      tooltip: `Plan Execution ${composite}% vs "${matchedPlan.name}" (Duration ${durScore}% · Load ${loadScore}% · Pacing ${paceScore}%)`,
    };
  }

  // Unscheduled / ad-hoc session execution quality
  const zArr = activity.zoneSecs?.hr || activity.zoneSecs?.pace || activity.zoneSecs?.power || [];
  const totalZ = zArr.reduce((a, b) => a + (b || 0), 0);
  const greyZoneShare = totalZ > 0 ? (zArr[2] || 0) / totalZ : 0.15;
  const polarizationScore = clamp(Math.round(95 - Math.max(0, greyZoneShare - 0.35) * 45), 68, 97);
  const execScore = clamp(Math.round(0.6 * paceScore + 0.4 * polarizationScore), 50, 98);
  const tone: ExecutionTone = execScore >= 86 ? 'INFO' : execScore >= 72 ? 'INFO' : 'CAUTION';

  return {
    score: execScore,
    mode: 'EXEC',
    pacingTag,
    badgeLabel: `${execScore}% Exec · ${pacingTag}`,
    shortLabel: `${execScore}%`,
    tone,
    tooltip: `Intrinsic Execution ${execScore}% (${pacingTag} pacing & aerobic discipline)`,
  };
}

/**
 * Determines whether whole-session aerobic decoupling (Pa:Hr Drift %) is physiologically valid
 * to display in summary tables (suppressing structured track/threshold interval sessions).
 */
export function isSteadySessionForWholeDrift(activity: UnifiedActivity): boolean {
  if (typeof activity.aerobicDecouplingPct !== 'number' || !Number.isFinite(activity.aerobicDecouplingPct)) {
    return false;
  }
  if ((activity.variabilityIndex || 0) >= 1.07) return false;
  if ((activity.intensityFactor || 0) >= 0.89) return false;
  const workReps = (activity.intervals || []).filter((iv) => iv.type === 'WORK').length;
  if (workReps >= 2) return false;
  if (/(\d+\s*x\s*\d+|interval|track|threshold|tempo|vo2|fartlek|race)/i.test(activity.name || '')) {
    return false;
  }
  return true;
}
