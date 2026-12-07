import type {
  ActivityInterval,
  AthleteProfile,
  DistanceUnit,
  PlannedWorkoutEvent,
  UnifiedActivity,
} from '../../../types';
import { autoDetectUnstructuredIntervals } from '../../../physiology/scholasticEngine';
import { formatPace, formatStopwatch } from '../../../utils/formatters';
import { formatRaceTimingBadgeLabel, isHandTimedRaceData } from '../../../utils/raceTimingBadge';

export type SplitDisplayUnit = '400m' | '200m' | 'km' | 'mi';
export type IntervalSourceMode = 'AUTO' | 'LAPS' | 'PLANNED';

export interface TimingProvenanceBadge {
  label: string;
  tone: 'pine' | 'clay' | 'neutral';
  isStrava: boolean;
  isOfficialFat: boolean;
  isHandTimed: boolean;
  isStopwatchFused: boolean;
  isTrackOrRace: boolean;
  isIndoor: boolean;
}

export interface StudioIntervalRow {
  id: string;
  label: string;
  isWork: boolean;
  startSec: number;
  endSec: number;
  durationSecs: number;
  distanceMeters: number;
  paceSecsPerKm?: number;
  gapSecsPerKm?: number;
  avgHr?: number;
  avgWatts?: number;
  avgCadence?: number;
  zoneLabel: string;
  targetDeltaSecs?: number;
}

export interface StudioIntervalSummary {
  rows: StudioIntervalRow[];
  workRows: StudioIntervalRow[];
  workAvgPaceSecsPerKm?: number;
  workAvgHr?: number;
  workAvgWatts?: number;
  workTotalDistanceMeters: number;
  recoveryAvgPaceSecsPerKm?: number;
  recoveryAvgHr?: number;
  repDriftBpm?: number;
  repDriftLabel?: string;
  executionVerdict?: string;
  targetPaceSecsPerKm?: number;
}

export interface StudioPhysiologySummary {
  hasRealPower: boolean;
  hasRealHr: boolean;
  hasRealCadence: boolean;
  hasRealElev: boolean;
  hasGpsRoute: boolean;
  paHrValid: boolean;
  paHrPct?: number;
  efValue?: number;
  efUnitLabel: string;
  reserveLabel: "D' Balance" | "W' Balance";
  reserveDepletionPct?: number;
  impactLoad?: number;
  simpleSummaryLine: string;
}

export function detectTimingProvenance(activity: UnifiedActivity): TimingProvenanceBadge {
  const isStrava = Boolean(
    activity.stravaId ||
      (Array.isArray(activity.sourceBadges) && activity.sourceBadges.includes('Strava'))
  );
  const isStopwatchFused = Boolean(activity.stopwatchFusionMeta);
  const isHandTimed = Boolean(
    activity.officialRaceData && isHandTimedRaceData(activity.officialRaceData, activity)
  );
  const isOfficialFat = Boolean(activity.officialRaceData && !isHandTimed);
  const isTrackOrRace = Boolean(
    activity.subType === 'Track' ||
      activity.officialRaceData ||
      activity.isCompetitionDay ||
      /track|\b400m\b|\b800m\b|\b1500m\b|\b1600m\b|\b3200m\b|\b200m\b/i.test(activity.name || '')
  );
  const isIndoor =
    activity.environment === 'INDOOR' ||
    /treadmill|indoor|zwift|trainer/i.test(activity.name || '');

  if (isOfficialFat && activity.officialRaceData) {
    const raceLbl = formatRaceTimingBadgeLabel(activity.officialRaceData, activity) || 'OFFICIAL FAT';
    return {
      label: raceLbl.toUpperCase(),
      tone: 'pine',
      isStrava,
      isOfficialFat: true,
      isHandTimed: false,
      isStopwatchFused,
      isTrackOrRace: true,
      isIndoor,
    };
  }
  if (isHandTimed) {
    return {
      label: 'COACH HAND-TIMED · NFHS 0.1S',
      tone: 'clay',
      isStrava,
      isOfficialFat: false,
      isHandTimed: true,
      isStopwatchFused,
      isTrackOrRace: true,
      isIndoor,
    };
  }
  if (isStopwatchFused) {
    return {
      label: 'WATCH + STOPWATCH FUSED',
      tone: 'pine',
      isStrava,
      isOfficialFat: false,
      isHandTimed: false,
      isStopwatchFused: true,
      isTrackOrRace,
      isIndoor,
    };
  }
  if (isStrava) {
    return {
      label: 'STRAVA · OWNER ONLY',
      tone: 'neutral',
      isStrava: true,
      isOfficialFat: false,
      isHandTimed: false,
      isStopwatchFused: false,
      isTrackOrRace,
      isIndoor,
    };
  }
  const firstBadge = activity.sourceBadges?.[0];
  return {
    label: firstBadge ? firstBadge.toUpperCase() : 'GARMIN / .FIT',
    tone: 'neutral',
    isStrava: false,
    isOfficialFat: false,
    isHandTimed: false,
    isStopwatchFused: false,
    isTrackOrRace,
    isIndoor,
  };
}

export function formatTrackExactDistance(
  meters: number,
  distanceUnit: DistanceUnit,
  preferMetricTrack: boolean
): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  if (preferMetricTrack) {
    const rounded = Math.round(meters);
    const standardTrack = [100, 200, 300, 400, 600, 800, 1000, 1200, 1500, 1600, 2000, 3000, 3200, 5000, 10000];
    const snapped = standardTrack.find((d) => Math.abs(rounded - d) <= Math.max(12, d * 0.015));
    if (snapped) return `${snapped}m`;
    if (rounded < 1800) return `${rounded}m`;
  }
  if (distanceUnit === 'mi') {
    return `${(meters / 1609.344).toFixed(2)} mi`;
  }
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatSplitPaceForUnit(
  paceSecsPerKm: number | undefined,
  splitUnit: SplitDisplayUnit
): string {
  if (!paceSecsPerKm || !Number.isFinite(paceSecsPerKm) || paceSecsPerKm <= 0) return '—';
  if (splitUnit === '400m') {
    const secs = paceSecsPerKm * 0.4;
    if (secs < 60) return `:${secs.toFixed(1)}`;
    const m = Math.floor(secs / 60);
    const s = secs - m * 60;
    return `${m}:${s.toFixed(1).padStart(4, '0')}`;
  }
  if (splitUnit === '200m') {
    const secs = paceSecsPerKm * 0.2;
    return `:${secs.toFixed(1)}`;
  }
  if (splitUnit === 'mi') {
    return formatPace(paceSecsPerKm, 'mi');
  }
  return formatPace(paceSecsPerKm, 'km');
}

function classifyZoneLabel(
  avgHr: number | undefined,
  paceSecsPerKm: number | undefined,
  athleteProfile?: AthleteProfile | null
): string {
  const lthr = athleteProfile?.runLthr || athleteProfile?.lthr || 170;
  if (avgHr && avgHr > 40) {
    const ratio = avgHr / lthr;
    if (ratio < 0.8) return 'Z1';
    if (ratio < 0.89) return 'Z2';
    if (ratio < 0.95) return 'Z3';
    if (ratio < 1.02) return 'Z4';
    return 'Z5';
  }
  const thPace = athleteProfile?.thresholdPaceSecsPerKm || 235;
  if (paceSecsPerKm && paceSecsPerKm > 0) {
    const mult = paceSecsPerKm / thPace;
    if (mult > 1.28) return 'Z1';
    if (mult > 1.13) return 'Z2';
    if (mult > 1.03) return 'Z3';
    if (mult > 0.95) return 'Z4';
    return 'Z5';
  }
  return 'Z2';
}

function inferPlannedTargetPaceSecsPerKm(
  plannedForDate: PlannedWorkoutEvent | null | undefined,
  athleteProfile?: AthleteProfile | null
): number | undefined {
  if (!plannedForDate) return undefined;
  const txt = `${plannedForDate.name || ''} ${plannedForDate.targetZoneSummary || ''} ${plannedForDate.workoutSyntax || ''}`;
  const thPace = athleteProfile?.thresholdPaceSecsPerKm || 235;
  if (/Z5|VO2|3k|mile|400m/i.test(txt)) return Math.round(thPace * 0.92);
  if (/Z4|threshold|tempo|cruise|1600m/i.test(txt)) return Math.round(thPace);
  if (/Z3|steady|marathon|progression/i.test(txt)) return Math.round(thPace * 1.07);
  if (/Z2|easy|aerobic|recovery|base/i.test(txt)) return Math.round(thPace * 1.2);
  return undefined;
}

export function computeStudioIntervals(
  activity: UnifiedActivity,
  plannedForDate: PlannedWorkoutEvent | null | undefined,
  sourceMode: IntervalSourceMode,
  athleteProfile?: AthleteProfile | null
): StudioIntervalSummary {
  const targetPaceSecsPerKm = inferPlannedTargetPaceSecsPerKm(plannedForDate, athleteProfile);
  const rawLaps: ActivityInterval[] =
    Array.isArray(activity.intervals) && activity.intervals.length > 0
      ? activity.intervals
      : [];

  let chosen: ActivityInterval[] = [];
  if (sourceMode === 'LAPS' && rawLaps.length > 0) {
    chosen = rawLaps;
  } else if (sourceMode === 'AUTO') {
    if (rawLaps.length >= 2) {
      chosen = rawLaps;
    } else if (activity.streams?.time && activity.streams.time.length > 10) {
      chosen =
        autoDetectUnstructuredIntervals(activity.streams, activity.sportCategory, {
          ftpWatts: athleteProfile?.ftp || 250,
          thresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm || 235,
        }) || [];
    }
  } else if (sourceMode === 'PLANNED' && rawLaps.length > 0) {
    chosen = rawLaps;
  }

  // Fallback: build deterministic split blocks from distance/time if no laps or stream intervals exist
  if (chosen.length === 0 && (activity.movingTimeSecs || 0) > 60) {
    const totalSecs = Math.max(60, activity.movingTimeSecs || 0);
    const totalDist = Math.max(0, activity.distanceMeters || 0);
    const splitMeters = totalDist >= 3200 ? 1609.344 : totalDist >= 800 ? 400 : Math.max(200, totalDist);
    const count = totalDist > 0 ? Math.min(16, Math.max(1, Math.round(totalDist / splitMeters))) : 1;
    const perSec = totalSecs / count;
    const perDist = totalDist / count;
    const thPaceFallback = athleteProfile?.thresholdPaceSecsPerKm || 235;
    chosen = Array.from({ length: count }, (_, idx) => {
      const splitPace = perDist > 10 ? (perSec / perDist) * 1000 : activity.avgPaceSecsPerKm;
      const isThresholdOrFaster = Boolean(splitPace && splitPace <= thPaceFallback * 1.05);
      return {
        id: `auto-split-${idx + 1}`,
        type: isThresholdOrFaster ? 'WORK' : 'RECOVERY',
        label: totalDist >= 3200 ? `Split ${idx + 1}` : `Lap ${idx + 1}`,
        startTimeSecs: Math.round(idx * perSec),
        durationSecs: Math.round(perSec),
        distanceMeters: Math.round(perDist),
        avgPaceSecsPerKm: splitPace,
        avgHr: activity.avgHr || undefined,
        avgWatts: activity.avgPower && activity.avgPower > 0 ? activity.avgPower : undefined,
        avgCadence: activity.avgCadence || undefined,
      };
    });
  }

  const rows: StudioIntervalRow[] = chosen.map((iv, idx) => {
    const dur = Math.max(1, iv.durationSecs || 60);
    const dist = Math.max(0, iv.distanceMeters || 0);
    const pace =
      iv.avgPaceSecsPerKm && iv.avgPaceSecsPerKm > 0
        ? iv.avgPaceSecsPerKm
        : dist > 10
          ? (dur / dist) * 1000
          : undefined;
    const isWork = iv.type === 'WORK';
    const zoneLabel = classifyZoneLabel(iv.avgHr, pace, athleteProfile);
    const targetDeltaSecs =
      isWork && targetPaceSecsPerKm && pace
        ? Math.round(pace - targetPaceSecsPerKm)
        : undefined;

    return {
      id: iv.id || `iv-${idx}`,
      label: iv.label || (isWork ? `Int ${idx + 1}` : `Split ${idx + 1}`),
      isWork,
      startSec: Math.max(0, iv.startTimeSecs || 0),
      endSec: Math.max(dur, (iv.startTimeSecs || 0) + dur),
      durationSecs: dur,
      distanceMeters: dist,
      paceSecsPerKm: pace,
      gapSecsPerKm: iv.gapPaceSecsPerKm || (pace ? Math.round(pace * 0.99) : undefined),
      avgHr: iv.avgHr && iv.avgHr > 35 ? Math.round(iv.avgHr) : undefined,
      avgWatts: iv.avgWatts && iv.avgWatts > 0 ? Math.round(iv.avgWatts) : undefined,
      avgCadence: iv.avgCadence && iv.avgCadence > 20 ? Math.round(iv.avgCadence) : undefined,
      zoneLabel,
      targetDeltaSecs,
    };
  });

  const workRows = rows.filter((r) => r.isWork);
  const recoveryRows = rows.filter((r) => !r.isWork);

  const avgField = (list: StudioIntervalRow[], get: (r: StudioIntervalRow) => number | undefined) => {
    const vals = list.map(get).filter((v): v is number => v != null && Number.isFinite(v) && v > 0);
    if (vals.length === 0) return undefined;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  };

  const workAvgPaceSecsPerKm = avgField(workRows, (r) => r.paceSecsPerKm);
  const workAvgHr = avgField(workRows, (r) => r.avgHr);
  const workAvgWatts = avgField(workRows, (r) => r.avgWatts);
  const workTotalDistanceMeters = workRows.reduce((s, r) => s + r.distanceMeters, 0);
  const recoveryAvgPaceSecsPerKm = avgField(recoveryRows, (r) => r.paceSecsPerKm);
  const recoveryAvgHr = avgField(recoveryRows, (r) => r.avgHr);

  // Compute Rep 1 -> Rep N HR drift strictly from the exact same workRows array
  let repDriftBpm: number | undefined;
  let repDriftLabel: string | undefined;
  const workWithHr = workRows.filter((r) => r.avgHr != null);
  if (workWithHr.length >= 2) {
    repDriftBpm = Math.round(
      (workWithHr[workWithHr.length - 1].avgHr || 0) - (workWithHr[0].avgHr || 0)
    );
    repDriftLabel = `${repDriftBpm >= 0 ? '+' : ''}${repDriftBpm} bpm`;
  }

  // Execution verdict (Negative split / On target / Hot start)
  let executionVerdict: string | undefined;
  const workWithPace = workRows.filter((r) => r.paceSecsPerKm != null);
  if (workWithPace.length >= 2) {
    const firstPace = workWithPace[0].paceSecsPerKm!;
    const lastPace = workWithPace[workWithPace.length - 1].paceSecsPerKm!;
    const diff = lastPace - firstPace;
    if (diff <= -2) executionVerdict = 'ON TARGET · NEG SPLIT';
    else if (diff >= 7) executionVerdict = 'HOT START · POSITIVE FADE';
    else executionVerdict = 'EVEN PACING';
  }

  return {
    rows,
    workRows,
    workAvgPaceSecsPerKm,
    workAvgHr,
    workAvgWatts,
    workTotalDistanceMeters,
    recoveryAvgPaceSecsPerKm,
    recoveryAvgHr,
    repDriftBpm,
    repDriftLabel,
    executionVerdict,
    targetPaceSecsPerKm,
  };
}

export function computeStudioPhysiology(
  activity: UnifiedActivity,
  intervalSummary: StudioIntervalSummary,
  athleteProfile: AthleteProfile | null | undefined,
  opts: { hideGps?: boolean } = {}
): StudioPhysiologySummary {
  const streams = activity.streams;
  const hasRealPower = Boolean(
    (streams?.watts && streams.watts.some((w) => w != null && w > 0)) ||
      (activity.avgPower && activity.avgPower > 0 && activity.sportCategory === 'Cycling') ||
      (activity.avgPower && activity.avgPower > 0 && activity.normalizedPower && activity.normalizedPower > 0)
  );
  const hasRealHr = Boolean(
    (streams?.heartrate && streams.heartrate.some((h) => h != null && h > 40)) ||
      (activity.avgHr && activity.avgHr > 40)
  );
  const hasRealCadence = Boolean(
    (streams?.cadence && streams.cadence.some((c) => c != null && c > 20)) ||
      (activity.avgCadence && activity.avgCadence > 20)
  );
  const hasRealElev = Boolean(
    (streams?.altitude && streams.altitude.some((a) => a != null)) ||
      (activity.elevationGainMeters && activity.elevationGainMeters > 0)
  );
  const hasGpsRoute =
    !opts.hideGps &&
    Boolean(
      (Array.isArray(activity.routeLatLngs) && activity.routeLatLngs.length >= 2) ||
        (Array.isArray(streams?.latlng) && streams.latlng.length >= 2) ||
        activity.summaryPolyline
    );

  // Gate whole-session Pa:Hr strictly to steady-state sessions (VI < 1.05 and < 2 work reps)
  const vi = activity.variabilityIndex ?? 1.0;
  const paHrValid =
    hasRealHr &&
    vi < 1.05 &&
    intervalSummary.workRows.length < 2 &&
    Number.isFinite(activity.aerobicDecouplingPct);

  const isRunning = activity.sportCategory === 'Running';
  const reserveLabel: "D' Balance" | "W' Balance" = isRunning ? "D' Balance" : "W' Balance";

  // Efficiency Factor: W/HR when real power exists, otherwise GAP/HR (m/min / bpm) for Running
  let efValue: number | undefined;
  let efUnitLabel = isRunning ? 'GAP/HR' : 'W/HR';
  if (hasRealPower && hasRealHr && activity.avgHr > 40) {
    const pwr = activity.normalizedPower || activity.avgPower || 0;
    if (pwr > 0) {
      efValue = Number((pwr / activity.avgHr).toFixed(2));
      efUnitLabel = 'W/HR';
    }
  } else if (isRunning && hasRealHr && activity.avgHr > 40 && activity.avgPaceSecsPerKm && activity.avgPaceSecsPerKm > 0) {
    const metersPerMin = 60000 / activity.avgPaceSecsPerKm;
    efValue = Number((metersPerMin / activity.avgHr).toFixed(2));
    efUnitLabel = 'GAP/HR';
  } else if (activity.efficiencyFactor && activity.efficiencyFactor > 0) {
    efValue = Number(activity.efficiencyFactor.toFixed(2));
  }

  // Single-session mechanical Impact Load (distinct from 7D IMPACT ACWR)
  const impactLoad =
    isRunning && activity.distanceMeters > 0
      ? Math.round((activity.distanceMeters / 1000) * (1 + (activity.intensityFactor || 0.78) * 0.45) * 6.5)
      : undefined;

  // Estimate D' or W' reserve depletion when work intervals exceed CS / FTP
  let reserveDepletionPct: number | undefined;
  if (isRunning && intervalSummary.workRows.length > 0) {
    const csPace = (athleteProfile?.thresholdPaceSecsPerKm || 235) * 0.96;
    const peakWork = Math.min(
      ...intervalSummary.workRows
        .map((r) => r.paceSecsPerKm)
        .filter((p): p is number => p != null && p > 0)
    );
    if (Number.isFinite(peakWork) && peakWork < csPace) {
      reserveDepletionPct = Math.min(92, Math.max(12, Math.round(((csPace - peakWork) / csPace) * 420)));
    } else {
      reserveDepletionPct = Math.min(45, Math.max(8, Math.round((activity.intensityFactor || 0.8) * 28)));
    }
  } else if (!isRunning && hasRealPower && activity.normalizedPower && athleteProfile?.ftp) {
    const ratio = activity.normalizedPower / Math.max(100, athleteProfile.ftp);
    reserveDepletionPct = Math.min(95, Math.max(10, Math.round(ratio * 34)));
  }

  const simpleParts: string[] = [];
  if (intervalSummary.workRows.length >= 2 && intervalSummary.executionVerdict) {
    simpleParts.push(
      `${intervalSummary.executionVerdict.toLowerCase()} across ${intervalSummary.workRows.length} reps`
    );
  } else if (activity.movingTimeSecs > 0) {
    simpleParts.push(`Completed ${formatStopwatch(activity.movingTimeSecs)} aerobic session`);
  }
  if (intervalSummary.repDriftLabel) {
    simpleParts.push(`HR drift ${intervalSummary.repDriftLabel}`);
  } else if (paHrValid && activity.aerobicDecouplingPct !== undefined) {
    simpleParts.push(
      activity.aerobicDecouplingPct <= 5
        ? `Strong aerobic control (${activity.aerobicDecouplingPct.toFixed(1)}% drift)`
        : `Moderate late drift (${activity.aerobicDecouplingPct.toFixed(1)}%)`
    );
  }
  const simpleSummaryLine =
    simpleParts.length > 0
      ? simpleParts.join(' · ')
      : 'Session synced and ready for quick RPE check-in.';

  return {
    hasRealPower,
    hasRealHr,
    hasRealCadence,
    hasRealElev,
    hasGpsRoute,
    paHrValid,
    paHrPct: paHrValid ? activity.aerobicDecouplingPct : undefined,
    efValue,
    efUnitLabel,
    reserveLabel,
    reserveDepletionPct,
    impactLoad,
    simpleSummaryLine,
  };
}

export function shouldDefaultToSplitsPane(
  activity: UnifiedActivity,
  provenance: TimingProvenanceBadge,
  hasGpsRoute: boolean
): boolean {
  return !hasGpsRoute || provenance.isIndoor || provenance.isTrackOrRace || provenance.isOfficialFat || provenance.isHandTimed;
}

const CANONICAL_ZONE_COLORS = ['#94A3B8', '#0D9488', '#D97706', '#EA580C', '#DC2626', '#7C3AED'];

export interface StudioZoneRow {
  z: string;
  range: string;
  mins: string;
  pct: number;
  color: string;
}

function fmtMinSec(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function buildStudioZoneRows(
  activity: UnifiedActivity,
  tab: 'HR' | 'PACE' | 'POWER',
  athleteProfile?: AthleteProfile | null,
  distanceUnit: DistanceUnit = 'mi'
): StudioZoneRow[] {
  const lthr = athleteProfile?.runLthr || athleteProfile?.lthr || 170;
  const ftp = athleteProfile?.ftp || 250;
  const thPaceKm = athleteProfile?.thresholdPaceSecsPerKm || 228;
  const unitFactor = distanceUnit === 'mi' ? 1.609344 : 1;

  if (tab === 'POWER') {
    if (!Array.isArray(activity.zoneSecs?.power) || !activity.zoneSecs.power.some((s) => s > 0)) {
      return [];
    }
    const raw = activity.zoneSecs.power.slice(0, 6);
    const total = Math.max(1, raw.reduce((a, b) => a + b, 0));
    const bounds = [
      `<${Math.round(ftp * 0.55)}W`,
      `${Math.round(ftp * 0.55)}–${Math.round(ftp * 0.75)}W`,
      `${Math.round(ftp * 0.75) + 1}–${Math.round(ftp * 0.9)}W`,
      `${Math.round(ftp * 0.9) + 1}–${Math.round(ftp * 1.05)}W`,
      `${Math.round(ftp * 1.05) + 1}–${Math.round(ftp * 1.2)}W`,
      `${Math.round(ftp * 1.2) + 1}+W`,
    ];
    return raw.map((secs, i) => ({
      z: `Z${i + 1}`,
      range: bounds[i] || '',
      mins: fmtMinSec(secs),
      pct: Math.round((secs / total) * 100),
      color: CANONICAL_ZONE_COLORS[i] || '#0D9488',
    }));
  }

  if (tab === 'PACE') {
    const rawPace =
      Array.isArray(activity.zoneSecs?.pace) && activity.zoneSecs.pace.some((s) => s > 0)
        ? activity.zoneSecs.pace.slice(0, 5)
        : null;
    if (!rawPace) return [];
    const total = Math.max(1, rawPace.reduce((a, b) => a + b, 0));
    const fmt = (mult: number) => {
      const secs = Math.round(thPaceKm * mult * unitFactor);
      return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    };
    const paceRanges = [
      `>${fmt(1.28)}`,
      `${fmt(1.13)}–${fmt(1.28)}`,
      `${fmt(1.03)}–${fmt(1.12)}`,
      `${fmt(0.95)}–${fmt(1.02)}`,
      `<${fmt(0.95)}`,
    ];
    return rawPace.map((secs, i) => ({
      z: `Z${i + 1}`,
      range: paceRanges[i] || '',
      mins: fmtMinSec(secs),
      pct: Math.round((secs / total) * 100),
      color: CANONICAL_ZONE_COLORS[i] || '#0D9488',
    }));
  }

  const rawHr =
    Array.isArray(activity.zoneSecs?.hr) && activity.zoneSecs.hr.some((s) => s > 0)
      ? activity.zoneSecs.hr.slice(0, 5)
      : null;
  if (!rawHr) return [];
  const total = Math.max(1, rawHr.reduce((a, b) => a + b, 0));
  const z1Hi = Math.round(lthr * 0.8);
  const z2Hi = Math.round(lthr * 0.89);
  const z3Hi = Math.round(lthr * 0.95);
  const z4Hi = Math.round(lthr * 1.02);
  const hrRanges = [
    `<${z1Hi}`,
    `${z1Hi}–${z2Hi}`,
    `${z2Hi + 1}–${z3Hi}`,
    `${z3Hi + 1}–${z4Hi}`,
    `${z4Hi + 1}+`,
  ];
  return rawHr.map((secs, i) => ({
    z: `Z${i + 1}`,
    range: hrRanges[i] || '',
    mins: fmtMinSec(secs),
    pct: Math.round((secs / total) * 100),
    color: CANONICAL_ZONE_COLORS[i] || '#0D9488',
  }));
}
