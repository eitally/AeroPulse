import type {
  AthleteGearItem,
  AthleteProfile,
  BiomechanicsAndGearTrendsResult,
  DistanceUnit,
  DualLensAerobicPoint,
  DualLensPeakPoint,
  DualLensProgressionResult,
  HistoricalTrainingBandBucket,
  NinetyDayBuildupPoint,
  NinetyDayPeakBlueprint,
  TargetGoal,
  UnifiedActivity,
} from '../types';
import { formatStopwatch } from '../utils/formatters';
import { readSavedActivityQuickLogs } from '../utils/gearClosetUtils';
import {
  estimateVdotFromMark,
  isOfficialRaceActivity,
  isSyntheticWatchlessRace,
  predictSecsFromVdot,
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
  resolveActivityIsoDate,
  resolveActivityPaceSecsPerKm,
  resolveActivitySourceTag,
} from './retrospectiveEngine';

const vdotPredictCache = new Map<string, number | null>();
function cachedPredictSecsFromVdot(vdot: number, targetMeters: number): number | null {
  const key = `${Math.round(vdot * 10)}:${Math.round(targetMeters)}`;
  if (vdotPredictCache.has(key)) return vdotPredictCache.get(key)!;
  const val = predictSecsFromVdot(vdot, targetMeters);
  if (vdotPredictCache.size < 4000) vdotPredictCache.set(key, val);
  return val;
}

const DAY_MS = 86_400_000;
const MILE_M = 1609.344;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseMs(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return 0;
  return Date.UTC(y, m - 1, d, 12, 0, 0);
}

function isoFromMs(ms: number): string {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function parseGoalMileSecs(targetGoals: TargetGoal[]): { secs: number; label: string } | null {
  for (const g of targetGoals) {
    const t = `${g.title || ''} ${g.notes || ''}`.toLowerCase();
    if (t.includes('mile') || t.includes('1600')) {
      const m = `${g.title || ''} ${g.notes || ''}`.match(/\b(\d):([0-5]\d)\b/);
      if (m) {
        const secs = Number(m[1]) * 60 + Number(m[2]);
        if (secs >= 220 && secs <= 600) {
          return { secs, label: `${m[1]}:${m[2]} Mile` };
        }
      }
      if (g.targetValue >= 220 && g.targetValue <= 600 && g.unit.toLowerCase().includes('sec')) {
        const mins = Math.floor(g.targetValue / 60);
        const secs = Math.round(g.targetValue % 60);
        return { secs: g.targetValue, label: `${mins}:${String(secs).padStart(2, '0')} Mile` };
      }
    }
  }
  return null;
}

/**
 * Dual-Lens "Am I Getting Faster?" Engine:
 * - Lens A (Peak Frontier): Grade-, Heat-, and Surface-adjusted 1-Mile Equivalent & VDOT from top efforts,
 *   including watchless Official FAT / Athletic.net / TFRRS / MileSplit marks.
 * - Lens B (Aerobic Base): Submaximal Minetti GAP adjusted to athlete's reference Zone 2 HR.
 */
export function computeDualLensPaceProgression(
  activities: UnifiedActivity[],
  opts: {
    athleteProfile?: AthleteProfile | null;
    targetGoals?: TargetGoal[];
    distanceUnit?: DistanceUnit;
    adjustGrade?: boolean;
    adjustHeat?: boolean;
    adjustSurface?: boolean;
  }
): DualLensProgressionResult {
  const adjustGrade = opts.adjustGrade !== false;
  const adjustHeat = opts.adjustHeat !== false;
  const adjustSurface = opts.adjustSurface !== false;

  const runningActs = [...activities]
    .filter((a) => a.sportCategory === 'Running')
    .sort((a, b) => resolveActivityIsoDate(a).localeCompare(resolveActivityIsoDate(b)));

  // Reference Zone 2 HR (median of steady runs with real HR telemetry, or 75% maxHr)
  const rhr = Math.max(35, Math.min(85, opts.athleteProfile?.restingHr || 52));
  const lthr = opts.athleteProfile?.runLthr || 168;
  const hrSamples = runningActs
    .filter(
      (a) =>
        !isSyntheticWatchlessRace(a) &&
        !isOfficialRaceActivity(a) &&
        a.avgHr >= 105 &&
        a.avgHr <= 195 &&
        resolveActivityDurationSecs(a) >= 1200
    )
    .map((a) => a.avgHr)
    .sort((a, b) => a - b);
  const refHrBpm =
    hrSamples.length >= 5
      ? Math.round(hrSamples[Math.floor(hrSamples.length * 0.42)])
      : Math.round(lthr * 0.86);
  const aerobicHrCeiling = Math.min(refHrBpm + 12, Math.round(lthr * 0.91));

  // Peak Frontier: best adjusted Mile Eq per month + every official race
  const peakCandidates: DualLensPeakPoint[] = [];
  const aerobicPoints: DualLensAerobicPoint[] = [];

  for (const act of runningActs) {
    const iso = resolveActivityIsoDate(act);
    const dist = resolveActivityDistanceMeters(act);
    const secs = resolveActivityDurationSecs(act);
    if (!iso || dist < 800 || secs < 90) continue;

    const isOff = isOfficialRaceActivity(act);
    const isSynthetic = isSyntheticWatchlessRace(act);
    const rawPace = secs / (dist / 1000);
    const gap = act.gapPaceSecsPerKm && act.gapPaceSecsPerKm > 0 ? act.gapPaceSecsPerKm : rawPace;

    // Raw & adjusted mile equivalent via cached VDOT
    const rawVdot = estimateVdotFromMark(dist, secs);
    const rawMile = cachedPredictSecsFromVdot(rawVdot, MILE_M) || rawPace * 1.609344;

    let adjSecs = secs;
    const adjNotes: string[] = [];

    // Symmetric grade adjustment (uphill credit AND modest net-downhill penalty)
    if (adjustGrade && !isOff && Math.abs(gap - rawPace) > 1.5) {
      const ratio = gap / rawPace;
      adjSecs *= Math.max(0.88, Math.min(1.08, ratio));
      adjNotes.push('Grade GAP');
    }

    if (adjustSurface) {
      if (act.officialRaceData?.trackType === 'INDOOR_FLAT_200M') {
        adjSecs *= 0.985;
        adjNotes.push('Flat 200m');
      } else if (
        act.officialRaceData?.trackType === 'XC_COURSE' ||
        act.subType === 'Trail' ||
        act.subType === 'Cross Country'
      ) {
        adjSecs *= 0.97;
        adjNotes.push(act.officialRaceData?.trackType === 'XC_COURSE' ? 'XC Course' : act.subType);
      } else if (act.subType === 'Track') {
        adjNotes.push('400m Track');
      }
    }

    // Optional heat heuristic supporting both °F and °C tags in quickLog notes
    if (adjustHeat && act.quickLog?.notes) {
      const mf = act.quickLog.notes.match(/\b([789]\d|1\d{2})\s*°?\s*F\b/i);
      const mc = !mf ? act.quickLog.notes.match(/\b([234]\d)\s*°?\s*C\b/i) : null;
      const tempF = mf ? Number(mf[1]) : mc ? (Number(mc[1]) * 9) / 5 + 32 : 0;
      if (tempF >= 70) {
        const distScale = dist >= 10000 ? 1.15 : dist <= 1650 ? 0.65 : 1.0;
        const drag = Math.min(0.065, ((tempF - 65) / 10) * 0.012 * distScale);
        adjSecs *= 1 - drag;
        adjNotes.push(`${Math.round(tempF)}°F`);
      }
    }

    const adjVdot = estimateVdotFromMark(dist, adjSecs);
    const adjMile = cachedPredictSecsFromVdot(adjVdot, MILE_M) || rawMile;
    const hasHr = !isSynthetic && act.avgHr >= 100 && act.maxHr > 0;
    // Karvonen HRR scaling for submaximal aerobic trend
    const gapAtRefHr =
      hasHr && secs >= 1200 && act.avgHr > rhr + 15 && act.avgHr <= aerobicHrCeiling
        ? Math.round(gap * ((act.avgHr - rhr) / Math.max(20, refHrBpm - rhr)) * 10) / 10
        : null;

    if (isOff || dist >= 1500) {
      peakCandidates.push({
        activityId: act.id,
        name: act.officialRaceData?.meetName
          ? `${act.officialRaceData.meetName} (${act.officialRaceData.eventLabel})`
          : act.name,
        date: iso,
        distanceMeters: dist,
        rawTimeSecs: secs,
        rawMileEquivSecs: Math.round(rawMile * 10) / 10,
        adjustedMileEquivSecs: Math.round(adjMile * 10) / 10,
        adjustedVdot: adjVdot,
        adjustmentDeltaSecs: Math.round((adjMile - rawMile) * 10) / 10,
        adjustmentNote: adjNotes.join(' · ') || 'Flat / Standard',
        isOfficialMeet: isOff,
        sourceLabel: resolveActivitySourceTag(act),
        placeFinish: act.officialRaceData?.placeFinish,
        hasHrTelemetry: hasHr,
        gapAtRefHrSecsKm: gapAtRefHr,
      });
    }

    if (hasHr && !isOff && secs >= 1200 && gapAtRefHr && gapAtRefHr >= 180 && gapAtRefHr <= 560) {
      aerobicPoints.push({
        date: iso,
        activityId: act.id,
        name: act.name,
        gapSecsPerKm: Math.round(gap * 10) / 10,
        avgHr: Math.round(act.avgHr),
        gapAtRefHrSecsKm: gapAtRefHr,
      });
    }
  }

  // Keep best effort per month (+ all official meets) so Peak Frontier tracks upper envelope cleanly
  const bestByMonth = new Map<string, DualLensPeakPoint>();
  const officialPoints: DualLensPeakPoint[] = [];
  for (const pt of peakCandidates) {
    if (pt.isOfficialMeet) {
      officialPoints.push(pt);
    }
    const ym = pt.date.slice(0, 7);
    const prev = bestByMonth.get(ym);
    if (!prev || pt.adjustedMileEquivSecs < prev.adjustedMileEquivSecs) {
      bestByMonth.set(ym, pt);
    }
  }
  const mergedMap = new Map<string, DualLensPeakPoint>();
  for (const p of [...bestByMonth.values(), ...officialPoints]) {
    mergedMap.set(p.activityId, p);
  }
  const peakPoints = Array.from(mergedMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  // Weighted OLS on Peak Frontier (official meets weighted 2×, more recent half 1.5×)
  // Exclude slow non-official recovery outliers when faster efforts exist, and guard <21d slopes.
  let peakSlopeSecsPer90d: number | null = null;
  let peakRSquared: number | null = null;
  let startMileEquivSecs: number | null = null;
  let currentMileEquivSecs: number | null = null;

  if (peakPoints.length >= 2) {
    const bestMile = Math.min(...peakPoints.map((p) => p.adjustedMileEquivSecs));
    const filteredPeak = peakPoints.filter(
      (p) => p.isOfficialMeet || p.adjustedMileEquivSecs <= bestMile * 1.18
    );
    const olsPoints = filteredPeak.length >= 2 ? filteredPeak : peakPoints;
    const t0 = parseMs(olsPoints[0].date);
    const xs = olsPoints.map((p) => (parseMs(p.date) - t0) / DAY_MS);
    const ys = olsPoints.map((p) => p.adjustedMileEquivSecs);
    const spanDays = xs[xs.length - 1] - xs[0];

    if (spanDays >= 21 && olsPoints.length >= 3) {
      const ws = olsPoints.map((p, idx) => (p.isOfficialMeet ? 2 : 1) * (idx >= olsPoints.length / 2 ? 1.5 : 1));
      const wSum = ws.reduce((a, b) => a + b, 0);
      const mx = xs.reduce((a, x, i) => a + ws[i] * x, 0) / wSum;
      const my = ys.reduce((a, y, i) => a + ws[i] * y, 0) / wSum;
      let num = 0;
      let den = 0;
      for (let i = 0; i < xs.length; i++) {
        num += ws[i] * (xs[i] - mx) * (ys[i] - my);
        den += ws[i] * (xs[i] - mx) * (xs[i] - mx);
      }
      if (den > 1e-3) {
        const slopePerDay = num / den;
        const intercept = my - slopePerDay * mx;
        peakSlopeSecsPer90d = Math.round(slopePerDay * 90 * 10) / 10;
        startMileEquivSecs = Math.round(intercept);
        currentMileEquivSecs = Math.round(intercept + slopePerDay * xs[xs.length - 1]);
        let ssRes = 0;
        let ssTot = 0;
        for (let i = 0; i < xs.length; i++) {
          const pred = intercept + slopePerDay * xs[i];
          ssRes += ws[i] * (ys[i] - pred) * (ys[i] - pred);
          ssTot += ws[i] * (ys[i] - my) * (ys[i] - my);
        }
        peakRSquared = ssTot > 1e-6 ? Math.max(0, Math.round((1 - ssRes / ssTot) * 100) / 100) : null;
      }
    } else {
      startMileEquivSecs = Math.round(ys[0]);
      currentMileEquivSecs = Math.round(ys[ys.length - 1]);
    }
  } else if (peakPoints.length === 1) {
    startMileEquivSecs = Math.round(peakPoints[0].adjustedMileEquivSecs);
    currentMileEquivSecs = startMileEquivSecs;
  }

  const currentVdot = currentMileEquivSecs ? estimateVdotFromMark(MILE_M, currentMileEquivSecs) : null;
  const equiv5kSecs = currentVdot ? cachedPredictSecsFromVdot(currentVdot, 5000) : null;
  const equiv10kSecs = currentVdot ? cachedPredictSecsFromVdot(currentVdot, 10000) : null;

  // Goal projection
  const goal = parseGoalMileSecs(opts.targetGoals || []);
  let projectedGoalWindowLabel: string | null = null;
  if (goal && currentMileEquivSecs && peakSlopeSecsPer90d !== null && peakSlopeSecsPer90d < -0.5) {
    const gapSecs = currentMileEquivSecs - goal.secs;
    if (gapSecs <= 0) {
      projectedGoalWindowLabel = 'At target';
    } else {
      const daysNeeded = Math.min(730, (gapSecs / Math.abs(peakSlopeSecsPer90d)) * 90);
      const lastMs = peakPoints.length ? parseMs(peakPoints[peakPoints.length - 1].date) : Date.now();
      const targetDt = new Date(lastMs + daysNeeded * DAY_MS);
      projectedGoalWindowLabel = `${MONTH_SHORT[targetDt.getUTCMonth()]} ’${String(
        targetDt.getUTCFullYear()
      ).slice(2)}`;
    }
  }

  const aerobicStartGapSecsKm =
    aerobicPoints.length >= 2 ? Math.round(aerobicPoints.slice(0, Math.min(5, aerobicPoints.length)).reduce((s, p) => s + p.gapAtRefHrSecsKm, 0) / Math.min(5, aerobicPoints.length)) : null;
  const aerobicCurrentGapSecsKm =
    aerobicPoints.length >= 2 ? Math.round(aerobicPoints.slice(-Math.min(5, aerobicPoints.length)).reduce((s, p) => s + p.gapAtRefHrSecsKm, 0) / Math.min(5, aerobicPoints.length)) : null;

  return {
    refHrBpm,
    peakPoints,
    aerobicPoints,
    peakSlopeSecsPer90d,
    peakRSquared,
    startMileEquivSecs,
    currentMileEquivSecs,
    currentVdot,
    equiv5kSecs,
    equiv10kSecs,
    aerobicStartGapSecsKm,
    aerobicCurrentGapSecsKm,
    goalTargetMileSecs: goal?.secs || null,
    goalTargetLabel: goal?.label || null,
    projectedGoalWindowLabel,
  };
}

function summarizeZoneMix6(acts: UnifiedActivity[]): [number, number, number, number, number, number] {
  const z = [0, 0, 0, 0, 0, 0];
  for (const act of acts) {
    const src =
      act.zoneSecs?.pace?.some((s) => s > 0)
        ? act.zoneSecs.pace
        : act.zoneSecs?.hr?.some((s) => s > 0)
          ? act.zoneSecs.hr
          : null;
    if (src) {
      for (let i = 0; i < Math.min(src.length, 7); i++) {
        z[Math.min(5, i)] += src[i] || 0;
      }
    } else {
      const secs = Math.max(0, resolveActivityDurationSecs(act));
      const ifv = act.intensityFactor || 0.72;
      if (ifv < 0.65) z[0] += secs;
      else if (ifv < 0.78) z[1] += secs;
      else if (ifv < 0.87) z[2] += secs;
      else if (ifv < 0.96) z[3] += secs;
      else if (ifv < 1.04) z[4] += secs;
      else z[5] += secs;
    }
  }
  const sum = Math.max(1, z.reduce((a, b) => a + b, 0));
  const pct = z.map((v) => Math.round((v / sum) * 100));
  const drift = 100 - pct.reduce((a, b) => a + b, 0);
  if (drift !== 0) {
    const maxIdx = pct.indexOf(Math.max(...pct));
    pct[maxIdx] = Math.max(0, pct[maxIdx] + drift);
  }
  return pct as [number, number, number, number, number, number];
}

/** 90-Day Pre-Peak Blueprint archaeology + live Current Trailing 90 Days comparison overlay. */
export function computeNinetyDayPeakBlueprint(
  activities: UnifiedActivity[],
  targetActivityId: string,
  opts?: { nowMs?: number }
): NinetyDayPeakBlueprint | null {
  const runningActs = activities.filter((a) => a.sportCategory === 'Running');
  const target = runningActs.find((a) => a.id === targetActivityId) || activities.find((a) => a.id === targetActivityId);
  if (!target) return null;

  const targetIso = resolveActivityIsoDate(target);
  const targetMs = parseMs(targetIso);
  if (!targetMs) return null;

  const latestMs = runningActs.reduce((mx, a) => Math.max(mx, parseMs(resolveActivityIsoDate(a))), 0) || opts?.nowMs || Date.now();

  const buildWindow = (endMs: number) => {
    const startMs = endMs - 90 * DAY_MS;
    const seedMs = endMs - 97 * DAY_MS;
    const dailyM = new Map<string, number>();
    const windowActs: UnifiedActivity[] = [];
    for (const act of runningActs) {
      const ams = parseMs(resolveActivityIsoDate(act));
      if (ams >= seedMs && ams < endMs) {
        const iso = isoFromMs(ams);
        dailyM.set(iso, (dailyM.get(iso) || 0) + resolveActivityDistanceMeters(act));
        if (ams >= startMs) windowActs.push(act);
      }
    }
    const rolling: number[] = [];
    let sum90 = 0;
    let peakWeekly = 0;
    for (let offset = -90; offset <= 0; offset++) {
      const dayMs = endMs + offset * DAY_MS;
      const dVal = dailyM.get(isoFromMs(dayMs)) || 0;
      sum90 += dVal;
      let w7 = 0;
      for (let k = 0; k < 7; k++) {
        w7 += dailyM.get(isoFromMs(dayMs - k * DAY_MS)) || 0;
      }
      rolling.push(Math.round(w7));
      if (w7 > peakWeekly) peakWeekly = w7;
    }
    const longRuns = windowActs.filter(
      (a) => resolveActivityDistanceMeters(a) >= 10 * MILE_M * 0.985 || resolveActivityDurationSecs(a) >= 75 * 60
    ).length;
    const bandMixPct = summarizeZoneMix6(windowActs);
    const thresholdSpeedPct = bandMixPct[3] + bandMixPct[4] + bandMixPct[5];
    let last14Raw = 0;
    let prior14Raw = 0;
    for (let d = -14; d <= -1; d++) last14Raw += dailyM.get(isoFromMs(endMs + d * DAY_MS)) || 0;
    for (let d = -28; d <= -15; d++) prior14Raw += dailyM.get(isoFromMs(endMs + d * DAY_MS)) || 0;
    const taperRatio14d = prior14Raw > 7000 ? Math.round((last14Raw / prior14Raw) * 100) / 100 : null;
    return {
      rolling,
      windowActs,
      total90dMeters: Math.round(sum90),
      peakWeeklyMeters: Math.round(peakWeekly),
      longRunCount: longRuns,
      thresholdSpeedPct,
      taperRatio14d,
      bandMixPct,
    };
  };

  const nowRefMs = opts?.nowMs ?? Date.now();
  const curEndMs = Math.abs(nowRefMs - latestMs) <= 14 * DAY_MS ? nowRefMs : latestMs;
  const peakWin = buildWindow(targetMs);
  const curWin = buildWindow(curEndMs + DAY_MS);

  const curve: NinetyDayBuildupPoint[] = peakWin.rolling.map((val, idx) => ({
    dayOffset: idx - 90,
    date: isoFromMs(targetMs + (idx - 90) * DAY_MS),
    rolling7dMeters: val,
    currentRolling7dMeters: curWin.rolling[idx] ?? null,
  }));

  // Pick key buildup sessions by stimulus mix (longest run + hardest threshold/interval + top TSS)
  const sortedByTss = [...peakWin.windowActs].sort(
    (a, b) => (b.trainingLoad || 0) - (a.trainingLoad || 0) || resolveActivityDistanceMeters(b) - resolveActivityDistanceMeters(a)
  );
  const topLong = [...peakWin.windowActs].sort((a, b) => resolveActivityDistanceMeters(b) - resolveActivityDistanceMeters(a))[0];
  const topFast = [...peakWin.windowActs]
    .filter((a) => resolveActivityDistanceMeters(a) >= 1600 && resolveActivityPaceSecsPerKm(a))
    .sort((a, b) => (resolveActivityPaceSecsPerKm(a) || 9999) - (resolveActivityPaceSecsPerKm(b) || 9999))[0];
  const keyPickIds = new Set<string>();
  const keyList: UnifiedActivity[] = [];
  for (const cand of [topLong, topFast, ...sortedByTss]) {
    if (!cand || keyPickIds.has(cand.id)) continue;
    keyPickIds.add(cand.id);
    keyList.push(cand);
    if (keyList.length >= 5) break;
  }
  const keyWorkouts = keyList.map((act) => ({
      activityId: act.id,
      dayOffset: Math.round((parseMs(resolveActivityIsoDate(act)) - targetMs) / DAY_MS),
      date: resolveActivityIsoDate(act),
      name: act.name,
      subType: act.subType,
      distanceMeters: resolveActivityDistanceMeters(act),
      gapSecsPerKm: act.gapPaceSecsPerKm || resolveActivityPaceSecsPerKm(act),
      avgHr: isSyntheticWatchlessRace(act) ? 0 : Math.round(act.avgHr || 0),
      loadTss: Math.round(act.trainingLoad || 0),
    }));

  const targetDist = resolveActivityDistanceMeters(target);
  const targetSecs = resolveActivityDurationSecs(target);

  return {
    targetActivityId: target.id,
    targetName: target.officialRaceData?.eventLabel
      ? `${target.officialRaceData.eventLabel} · ${target.officialRaceData.meetName || target.name}`
      : target.name,
    targetDate: targetIso,
    targetDistanceMeters: targetDist,
    targetDisplayTime: target.officialRaceData?.displayFatTime || formatStopwatch(Math.round(targetSecs)),
    targetVdot: targetDist >= 400 && targetSecs > 0 ? estimateVdotFromMark(targetDist, targetSecs) : null,
    sourceLabel: resolveActivitySourceTag(target),
    windowStartIso: isoFromMs(targetMs - 90 * DAY_MS),
    windowEndIso: targetIso,
    curve,
    peakWeeklyMeters: peakWin.peakWeeklyMeters,
    total90dMeters: peakWin.total90dMeters,
    longRunCount: peakWin.longRunCount,
    thresholdSpeedPct: peakWin.thresholdSpeedPct,
    taperRatio14d: peakWin.taperRatio14d,
    bandMixPct: peakWin.bandMixPct,
    keyWorkouts,
    current90d: {
      total90dMeters: curWin.total90dMeters,
      peakWeeklyMeters: curWin.peakWeeklyMeters,
      longRunCount: curWin.longRunCount,
      thresholdSpeedPct: curWin.thresholdSpeedPct,
      taperRatio14d: curWin.taperRatio14d,
      bandMixPct: curWin.bandMixPct,
    },
  };
}

/** 100%-normalized Historical Stream Training Bands (Pace | HR | Grade) over weeks or months. */
export function computeHistoricalTrainingBands(
  activities: UnifiedActivity[],
  opts?: {
    granularity?: 'WEEKLY' | 'MONTHLY';
    mode?: 'PACE' | 'HR' | 'GRADE';
    maxBuckets?: number;
    athleteProfile?: AthleteProfile | null;
  }
): HistoricalTrainingBandBucket[] {
  const mode = opts?.mode ?? 'PACE';
  const granularity = opts?.granularity ?? 'MONTHLY';
  const maxBuckets = opts?.maxBuckets ?? 18;
  const ltPace = Math.max(150, opts?.athleteProfile?.thresholdPaceSecsPerKm || 245);
  const lthr = Math.max(120, opts?.athleteProfile?.runLthr || 172);
  const running = activities.filter((a) => a.sportCategory === 'Running');
  const anyHrData = running.some(
    (a) =>
      !isSyntheticWatchlessRace(a) &&
      (Boolean(a.zoneSecs?.hr?.some((s) => s > 0)) ||
        (Array.isArray(a.streams?.heartrate) && a.streams.heartrate.length >= 10) ||
        a.avgHr > 60)
  );

  const paceZoneIndex = (paceSecsPerKm: number): number => {
    const ratio = ltPace / Math.max(100, paceSecsPerKm);
    if (ratio < 0.76) return 0;
    if (ratio < 0.86) return 1;
    if (ratio < 0.94) return 2;
    if (ratio < 1.02) return 3;
    if (ratio < 1.1) return 4;
    return 5;
  };

  const hrZoneIndex = (bpm: number): number => {
    const ratio = bpm / lthr;
    if (ratio < 0.78) return 0;
    if (ratio < 0.85) return 1;
    if (ratio < 0.92) return 2;
    if (ratio < 0.98) return 3;
    if (ratio < 1.03) return 4;
    return 5;
  };

  const bucketMap = new Map<string, { label: string; zoneSecs: [number, number, number, number, number, number]; count: number }>();

  for (const act of running) {
    const iso = resolveActivityIsoDate(act);
    if (!iso || iso.length < 10) continue;
    let key = iso.slice(0, 7);
    let label = `${MONTH_SHORT[Math.max(0, Number(iso.slice(5, 7)) - 1)]} ’${iso.slice(2, 4)}`;
    if (granularity === 'WEEKLY') {
      const ms = parseMs(iso);
      const mon = isoFromMs(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS);
      key = mon;
      label = mon.slice(5);
    }

    const cur = bucketMap.get(key) || { label, zoneSecs: [0, 0, 0, 0, 0, 0], count: 0 };
    cur.count += 1;
    const secs = Math.max(0, resolveActivityDurationSecs(act));

    if (mode === 'GRADE') {
      const alt = act.streams?.altitude;
      const dist = act.streams?.distance;
      if (Array.isArray(alt) && Array.isArray(dist) && alt.length >= 10 && alt.length === dist.length) {
        // Smooth grade over >= 25m cumulative distance window to suppress 1Hz GPS altitude jitter
        let anchorIdx = 0;
        for (let i = 1; i < alt.length; i++) {
          const dd = dist[i] - dist[anchorIdx];
          if (dd < 25) continue;
          const gradePct = ((alt[i] - alt[anchorIdx]) / dd) * 100;
          const stepSec =
            act.streams?.time?.[i] !== undefined && act.streams?.time?.[anchorIdx] !== undefined
              ? Math.max(0, act.streams.time[i] - act.streams.time[anchorIdx])
              : (secs / alt.length) * (i - anchorIdx);
          if (gradePct <= -4) cur.zoneSecs[0] += stepSec;
          else if (gradePct <= -1.5) cur.zoneSecs[1] += stepSec;
          else if (gradePct <= 1.5) cur.zoneSecs[2] += stepSec;
          else if (gradePct <= 4) cur.zoneSecs[3] += stepSec;
          else if (gradePct <= 7) cur.zoneSecs[4] += stepSec;
          else cur.zoneSecs[5] += stepSec;
          anchorIdx = i;
        }
      } else {
        const gainPerKm = resolveActivityDistanceMeters(act) > 0
          ? (act.elevationGainMeters || 0) / (resolveActivityDistanceMeters(act) / 1000)
          : 0;
        if (gainPerKm < 6) {
          cur.zoneSecs[1] += secs * 0.2;
          cur.zoneSecs[2] += secs * 0.65;
          cur.zoneSecs[3] += secs * 0.15;
        } else if (gainPerKm < 20) {
          cur.zoneSecs[1] += secs * 0.22;
          cur.zoneSecs[2] += secs * 0.42;
          cur.zoneSecs[3] += secs * 0.24;
          cur.zoneSecs[4] += secs * 0.12;
        } else {
          cur.zoneSecs[0] += secs * 0.18;
          cur.zoneSecs[1] += secs * 0.15;
          cur.zoneSecs[2] += secs * 0.22;
          cur.zoneSecs[3] += secs * 0.2;
          cur.zoneSecs[4] += secs * 0.15;
          cur.zoneSecs[5] += secs * 0.1;
        }
      }
    } else if (mode === 'HR') {
      const hrZones = act.zoneSecs?.hr?.some((s) => s > 0) ? act.zoneSecs.hr : null;
      const hrStream = act.streams?.heartrate;
      if (hrZones) {
        for (let i = 0; i < Math.min(hrZones.length, 7); i++) {
          cur.zoneSecs[Math.min(5, i)] += hrZones[i] || 0;
        }
      } else if (Array.isArray(hrStream) && hrStream.length >= 10) {
        const timeStream = act.streams?.time;
        for (let i = 0; i < hrStream.length; i++) {
          const bpm = hrStream[i];
          if (!Number.isFinite(bpm) || bpm <= 40) continue;
          const dt =
            i > 0 && timeStream && timeStream[i] !== undefined && timeStream[i - 1] !== undefined
              ? Math.max(0, Math.min(60, timeStream[i] - timeStream[i - 1]))
              : secs / hrStream.length;
          cur.zoneSecs[hrZoneIndex(bpm)] += dt;
        }
      } else if (!isSyntheticWatchlessRace(act) && act.avgHr > 60) {
        cur.zoneSecs[hrZoneIndex(act.avgHr)] += secs;
      } else if (!anyHrData) {
        const ifv = act.intensityFactor || 0.72;
        if (ifv < 0.66) cur.zoneSecs[0] += secs;
        else if (ifv < 0.78) cur.zoneSecs[1] += secs;
        else if (ifv < 0.88) cur.zoneSecs[2] += secs;
        else if (ifv < 0.96) cur.zoneSecs[3] += secs;
        else if (ifv < 1.04) cur.zoneSecs[4] += secs;
        else cur.zoneSecs[5] += secs;
      }
    } else {
      // STRICT PACE MODE: Never fall back to act.zoneSecs.hr
      const paceZones = act.zoneSecs?.pace?.some((s) => s > 0) ? act.zoneSecs.pace : null;
      const velStream = act.streams?.velocitySmooth;
      const intervals = Array.isArray(act.intervals) && act.intervals.length > 0 ? act.intervals : null;
      const avgPace = resolveActivityPaceSecsPerKm(act);
      if (paceZones) {
        for (let i = 0; i < Math.min(paceZones.length, 7); i++) {
          cur.zoneSecs[Math.min(5, i)] += paceZones[i] || 0;
        }
      } else if (Array.isArray(velStream) && velStream.length >= 10) {
        const timeStream = act.streams?.time;
        for (let i = 0; i < velStream.length; i++) {
          const v = velStream[i];
          if (!Number.isFinite(v) || v <= 0.5) continue;
          const dt =
            i > 0 && timeStream && timeStream[i] !== undefined && timeStream[i - 1] !== undefined
              ? Math.max(0, Math.min(60, timeStream[i] - timeStream[i - 1]))
              : secs / velStream.length;
          cur.zoneSecs[paceZoneIndex(1000 / Math.max(0.5, v))] += dt;
        }
      } else if (intervals) {
        let handledAny = false;
        for (const iv of intervals) {
          const ivSecs = Number(iv.durationSecs || 0);
          const ivPace =
            iv.avgPaceSecsPerKm && iv.avgPaceSecsPerKm > 0
              ? iv.avgPaceSecsPerKm
              : iv.distanceMeters >= 50 && ivSecs >= 5
                ? ivSecs / (iv.distanceMeters / 1000)
                : 0;
          if (ivPace > 0 && ivSecs >= 5) {
            cur.zoneSecs[paceZoneIndex(ivPace)] += ivSecs;
            handledAny = true;
          }
        }
        if (!handledAny && avgPace && avgPace > 0) {
          cur.zoneSecs[paceZoneIndex(avgPace)] += secs;
        }
      } else if (avgPace && avgPace > 0) {
        cur.zoneSecs[paceZoneIndex(avgPace)] += secs;
      } else {
        const ifv = act.intensityFactor || 0.72;
        if (ifv < 0.66) cur.zoneSecs[0] += secs;
        else if (ifv < 0.78) cur.zoneSecs[1] += secs;
        else if (ifv < 0.88) cur.zoneSecs[2] += secs;
        else if (ifv < 0.96) cur.zoneSecs[3] += secs;
        else if (ifv < 1.04) cur.zoneSecs[4] += secs;
        else cur.zoneSecs[5] += secs;
      }
    }
    bucketMap.set(key, cur);
  }

  const keys = Array.from(bucketMap.keys()).sort().slice(-maxBuckets);
  return keys.map((key) => {
    const b = bucketMap.get(key)!;
    const totalSecs = Math.max(0, b.zoneSecs.reduce((s, v) => s + v, 0));
    const denom = Math.max(1, totalSecs);
    const pct = b.zoneSecs.map((v) => Math.round((v / denom) * 100));
    const drift = 100 - pct.reduce((s, v) => s + v, 0);
    if (totalSecs > 0) {
      const maxIdx = pct.indexOf(Math.max(...pct));
      pct[maxIdx] = Math.max(0, pct[maxIdx] + drift);
    }
    return {
      key,
      label: b.label,
      totalSecs: Math.round(totalSecs),
      zoneSecs: b.zoneSecs.map((v) => Math.round(v)) as [number, number, number, number, number, number],
      zonePct: pct as [number, number, number, number, number, number],
      highIntensitySecs: Math.round(b.zoneSecs[4] + b.zoneSecs[5]),
      sessionCount: b.count,
    };
  });
}

/** Biomechanics (Cadence × Stride vs Pace), Long-Run Durability (Pa:HR decoupling), and Footwear Efficiency Decay. */
export function computeBiomechanicsAndGearTrends(
  activities: UnifiedActivity[],
  gearItems: AthleteGearItem[] = [],
  opts?: { distanceUnit?: DistanceUnit }
): BiomechanicsAndGearTrendsResult {
  const isKm = opts?.distanceUnit === 'km';
  const running = activities.filter((a) => a.sportCategory === 'Running');

  // Cadence vs Pace Buckets
  const paceBands = isKm
    ? [
        { label: '5:30+', min: 320, max: 999 },
        { label: '5:00', min: 285, max: 320 },
        { label: '4:30', min: 255, max: 285 },
        { label: '4:00', min: 225, max: 255 },
        { label: '<3:45', min: 120, max: 225 },
      ]
    : [
        { label: '9:00', min: 320, max: 999 },
        { label: '8:20', min: 295, max: 320 },
        { label: '7:40', min: 270, max: 295 },
        { label: '7:00', min: 245, max: 270 },
        { label: '6:30', min: 220, max: 245 },
        { label: '6:00', min: 120, max: 220 },
      ];

  const cadenceByPaceBuckets = paceBands
    .map((pb) => {
      const hits = running.filter((a) => {
        if (isSyntheticWatchlessRace(a)) return false;
        const pace = resolveActivityPaceSecsPerKm(a);
        return pace && pace >= pb.min && pace < pb.max && a.avgCadence && a.avgCadence >= 60;
      });
      if (hits.length === 0) return null;
      const avgCad = hits.reduce((s, a) => s + (a.avgCadence! < 120 ? a.avgCadence! * 2 : a.avgCadence!), 0) / hits.length;
      const avgPace = hits.reduce((s, a) => s + (resolveActivityPaceSecsPerKm(a) || 0), 0) / hits.length;
      const avgStride = avgPace > 0 && avgCad > 0 ? Math.round(((1000 / avgPace) * 60 / avgCad) * 100) / 100 : null;
      return {
        bucketLabel: pb.label,
        avgCadenceSpm: Math.round(avgCad),
        avgStrideMeters: avgStride,
        sampleCount: hits.length,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // Long-Run Durability (Pa:HR decoupling % by quarter on >= 60 min steady runs, incl. 0.0%)
  const longRuns = running.filter(
    (a) =>
      !isSyntheticWatchlessRace(a) &&
      !isOfficialRaceActivity(a) &&
      resolveActivityDurationSecs(a) >= 3600 &&
      a.avgHr > 0 &&
      Number.isFinite(a.aerobicDecouplingPct) &&
      Math.abs(a.aerobicDecouplingPct) < 25
  );
  const byQ = new Map<string, number[]>();
  for (const act of longRuns) {
    const iso = resolveActivityIsoDate(act);
    const yr = iso.slice(2, 4);
    const q = Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1;
    const key = `${iso.slice(0, 4)}-Q${q}:Q${q}’${yr}`;
    const arr = byQ.get(key) || [];
    arr.push(act.aerobicDecouplingPct);
    byQ.set(key, arr);
  }
  const durabilityByQuarter = Array.from(byQ.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-8)
    .map(([k, vals]) => {
      vals.sort((a, b) => a - b);
      const med = vals[Math.floor(vals.length / 2)];
      return {
        quarterLabel: k.split(':')[1] || k,
        medianDecouplingPct: Math.round(med * 10) / 10,
        sampleCount: vals.length,
      };
    });

  // Footwear Efficiency Delta vs Baseline
  const efVals = running
    .filter((a) => a.efficiencyFactor > 0.5 && a.avgHr > 0)
    .map((a) => a.efficiencyFactor)
    .sort((a, b) => a - b);
  const baselineEf = efVals.length >= 3 ? efVals[Math.floor(efVals.length / 2)] : 0;

  const shoes = gearItems.filter((g) => g.type === 'SHOE');
  const savedQuickLogs = readSavedActivityQuickLogs();
  const normGearName = (raw?: string) =>
    String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
  const primaryActiveShoe =
    shoes.find((g) => !g.retired && g.primary) ||
    shoes.find((g) => !g.retired) ||
    null;

  const gearMap = new Map<string, { name: string; dist: number; maxDist: number; cls?: string; retired?: boolean; hasBaselineOdo: boolean; runs: UnifiedActivity[] }>();
  for (const g of shoes) {
    gearMap.set(g.id, {
      name: g.name,
      dist: g.distanceMeters || 0,
      maxDist: g.maxRecommendedMeters || 724205, // ~450 mi
      cls: g.footwearClass,
      retired: g.retired,
      hasBaselineOdo: (g.distanceMeters || 0) > 0,
      runs: [],
    });
  }

  for (const act of running) {
    const qlOverride = savedQuickLogs[act.id];
    const hasExplicitOverrideId = qlOverride !== undefined && qlOverride.gearId !== undefined;
    const explicitId = String(
      hasExplicitOverrideId ? qlOverride.gearId : act.gearId || act.quickLog?.gearId || ''
    ).trim();
    const explicitName = normGearName(
      qlOverride?.gearName !== undefined ? qlOverride.gearName : act.gearName || act.quickLog?.gearName
    );

    let key = '';
    if (explicitId && gearMap.has(explicitId)) {
      key = explicitId;
    } else if (explicitName) {
      const matched = shoes.find((s) => {
        const sn = normGearName(s.name);
        const sb = normGearName(s.brand);
        return explicitName === sn || (sb && explicitName === `${sb} ${sn}`);
      });
      key = matched ? matched.id : `name:${explicitName}`;
    } else if (explicitId) {
      key = explicitId;
    } else if (primaryActiveShoe && !isSyntheticWatchlessRace(act)) {
      key = primaryActiveShoe.id;
    }

    if (!key) continue;
    if (!gearMap.has(key)) {
      gearMap.set(key, {
        name: act.gearName || act.quickLog?.gearName || act.gearId || 'Shoe',
        dist: 0,
        maxDist: 724205,
        cls: act.footwearClass,
        hasBaselineOdo: false,
        runs: [],
      });
    }
    const entry = gearMap.get(key)!;
    entry.runs.push(act);
    if (!entry.hasBaselineOdo) {
      entry.dist += resolveActivityDistanceMeters(act);
    }
  }

  const footwearRows = Array.from(gearMap.entries())
    .map(([gearId, info]) => {
      const wearPct = Math.min(120, Math.round((info.dist / Math.max(1, info.maxDist)) * 100));
      const shoeEfs = info.runs
        .filter((a) => a.efficiencyFactor > 0.5 && a.avgHr > 0)
        .map((a) => a.efficiencyFactor)
        .sort((a, b) => a - b);
      const medEf = shoeEfs.length >= 2 ? shoeEfs[Math.floor(shoeEfs.length / 2)] : null;
      const efDeltaPct =
        medEf && baselineEf > 0 ? Math.round(((medEf - baselineEf) / baselineEf) * 1000) / 10 : null;
      const isRacer =
        info.cls === 'CARBON_ROAD_RACER' ||
        info.cls === 'CARBON_SUPER_SPIKE' ||
        /vaporfly|alphafly|meta.*speed|pro\s*3|dragonfly|spike/i.test(info.name);
      const status: BiomechanicsAndGearTrendsResult['footwearRows'][number]['status'] = info.retired
        ? 'RETIRED'
        : wearPct >= 82
          ? 'RETIRE_SOON'
          : isRacer
            ? 'RACE_PRIME'
            : 'ACTIVE';
      return {
        gearId,
        name: info.name,
        footwearClass: info.cls,
        distanceMeters: info.dist,
        maxRecommendedMeters: info.maxDist,
        wearPct,
        runCount: info.runs.length,
        efDeltaPct,
        status,
      };
    })
    .filter((r) => r.runCount > 0 || r.distanceMeters > 0)
    .sort((a, b) => b.runCount - a.runCount || b.distanceMeters - a.distanceMeters);

  return {
    cadenceByPaceBuckets,
    durabilityByQuarter,
    footwearRows: footwearRows.slice(0, 8),
    longRunSampleCount: longRuns.length,
  };
}
