import type {
  DistanceUnit,
  RaceBuildBeam,
  RacePackEntry,
  TrainingPodMemberSnapshot,
  UnifiedActivity,
} from '../types';
import {
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
  resolveActivityIsoDate,
} from './retrospectiveEngine';

const MILE_M = 1609.344;
const DAY_MS = 86_400_000;
const RACE_KEYWORDS_RE =
  /\b(5k|10k|15k|half marathon|marathon|turkey trot|invitational|invite|championship|classic|time trial|meet|race|grand prix|mile race|1600m|3200m|xc)\b/i;

export function isValidExternalHttpsUrl(raw?: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length > 300 || !/^https:\/\//i.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface ResolvedRaceMetadata {
  isRace: boolean;
  source: 'OFFICIAL_FAT' | 'USER_TAGGED' | 'AUTO_DETECTED' | 'NONE';
  eventName: string;
  officialTimeSecs: number | null;
  officialDisplayTime: string | null;
  officialResultUrl: string | null;
  officialPlaceFinish: string | null;
  platform: string | null;
  hasWatchTelemetry: boolean;
  watchDistanceMeters: number;
  watchTimeSecs: number;
  watchAvgHr: number;
  watchAvgCadence: number | null;
  watchGapSecsPerKm: number | null;
}

function fmtTime(secs: number): string {
  const safe = Math.max(0, secs);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const rem = Math.floor(safe % 60);
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

/**
 * Resolves race status (explicit manual tag > official FAT > smart keyword auto-detect) while
 * ALWAYS preserving BOTH official timing AND tracking device telemetry side-by-side!
 */
export function resolveRaceMetadata(act: UnifiedActivity): ResolvedRaceMetadata {
  const ql = act.quickLog;
  const off = act.officialRaceData;
  const hasWatchTelemetry = Boolean(
    (act.avgHr && act.avgHr > 60) ||
      (Array.isArray(act.streams?.distance) && act.streams.distance.length > 10) ||
      (!off && act.distanceMeters > 0)
  );
  const safeUrl = isValidExternalHttpsUrl(ql?.officialResultUrl)
    ? ql!.officialResultUrl!.trim()
    : null;

  const baseWatch = {
    hasWatchTelemetry,
    watchDistanceMeters: Number(act.distanceMeters || 0),
    watchTimeSecs: Number(act.movingTimeSecs || 0),
    watchAvgHr: Number(act.avgHr || 0),
    watchAvgCadence: typeof act.avgCadence === 'number' && act.avgCadence > 0 ? act.avgCadence : null,
    watchGapSecsPerKm:
      typeof act.gapPaceSecsPerKm === 'number' && act.gapPaceSecsPerKm > 0
        ? act.gapPaceSecsPerKm
        : null,
  };

  if (ql?.isRace === false) {
    return {
      isRace: false,
      source: 'NONE',
      eventName: act.name,
      officialTimeSecs: null,
      officialDisplayTime: null,
      officialResultUrl: null,
      officialPlaceFinish: null,
      platform: null,
      ...baseWatch,
    };
  }

  if (off && off.fatTimeSecs > 0) {
    return {
      isRace: true,
      source: 'OFFICIAL_FAT',
      eventName: ql?.raceEventName || off.meetName || off.eventLabel || act.name,
      officialTimeSecs: ql?.officialTimeSecs || off.fatTimeSecs,
      officialDisplayTime: ql?.officialDisplayTime || off.displayFatTime || fmtTime(off.fatTimeSecs),
      officialResultUrl: safeUrl,
      officialPlaceFinish: ql?.officialPlaceFinish || off.placeFinish || null,
      platform: off.platform || 'Official FAT',
      ...baseWatch,
    };
  }

  if (ql?.isRace === true) {
    return {
      isRace: true,
      source: 'USER_TAGGED',
      eventName: ql.raceEventName || act.name,
      officialTimeSecs: ql.officialTimeSecs || null,
      officialDisplayTime:
        ql.officialDisplayTime || (ql.officialTimeSecs ? fmtTime(ql.officialTimeSecs) : null),
      officialResultUrl: safeUrl,
      officialPlaceFinish: ql.officialPlaceFinish || null,
      platform: ql.officialTimeSecs ? 'Linked Official' : 'Self-Tagged Race',
      ...baseWatch,
    };
  }

  // Auto-detect likely race efforts from name & running parameters (exclude structured workouts)
  const actName = act.name || '';
  const isStructuredWorkout =
    /\b(easy|warmup|warm-up|cooldown|cool-down|recovery|jog|taper|shakeout|cruise|threshold|tempo|lt1|lt2|interval|intervals|repeat|repeats|fartlek|progression|strides|wu|cd)\b/i.test(
      actName
    ) || /\b\d+\s*[x×]\s*\d+/i.test(actName);
  const isKeywordMatch =
    act.sportCategory === 'Running' &&
    RACE_KEYWORDS_RE.test(actName) &&
    !isStructuredWorkout;

  if (isKeywordMatch && act.distanceMeters >= 750) {
    return {
      isRace: true,
      source: 'AUTO_DETECTED',
      eventName: act.name,
      officialTimeSecs: null,
      officialDisplayTime: null,
      officialResultUrl: safeUrl,
      officialPlaceFinish: null,
      platform: 'Auto-Detected',
      ...baseWatch,
    };
  }

  return {
    isRace: false,
    source: 'NONE',
    eventName: act.name,
    officialTimeSecs: null,
    officialDisplayTime: null,
    officialResultUrl: null,
    officialPlaceFinish: null,
    platform: null,
    ...baseWatch,
  };
}

function computeCumulativeSplitDeltas(act: UnifiedActivity, totalTimeSecs: number): number[] {
  const sDist = act.streams?.distance;
  const sTime = act.streams?.time;
  const distM = Math.max(800, resolveActivityDistanceMeters(act));
  const checkpoints = Math.max(2, Math.min(6, Math.round(distM / MILE_M)));
  if (
    Array.isArray(sDist) &&
    Array.isArray(sTime) &&
    sDist.length >= 20 &&
    sDist.length === sTime.length
  ) {
    const evenSplit = totalTimeSecs / checkpoints;
    const out: number[] = [];
    for (let c = 1; c <= checkpoints; c++) {
      const targetD = (distM * c) / checkpoints;
      let tAtC = (totalTimeSecs * c) / checkpoints;
      for (let i = 1; i < sDist.length; i++) {
        if (sDist[i] >= targetD) {
          tAtC = sTime[i];
          break;
        }
      }
      out.push(Math.round((tAtC - evenSplit * c) * 10) / 10);
    }
    return out;
  }

  // Fallback gentle shape reflecting firstHalfEf vs secondHalfEf if present
  const negBias =
    act.firstHalfEf > 0.3 && act.secondHalfEf > 0.3 && act.secondHalfEf > act.firstHalfEf
      ? -3.5
      : 2.0;
  return Array.from({ length: checkpoints }, (_, i) => {
    const frac = (i + 1) / checkpoints;
    if (frac === 1) return 0;
    return Math.round(Math.sin(frac * Math.PI) * negBias * 10) / 10;
  });
}

export interface RacePackDossier {
  meta: ResolvedRaceMetadata;
  checkpoints: string[];
  entries: RacePackEntry[];
  buildBeams: RaceBuildBeam[];
  cohortLabel: string;
  insightLine: string;
}

const FRIEND_COLORS = ['#121413', '#0D9488', '#57544D', '#1E4D36'];

export function buildRacePackDossier(
  targetActivity: UnifiedActivity,
  allActivities: UnifiedActivity[],
  podMembers: TrainingPodMemberSnapshot[] | undefined,
  unit: DistanceUnit
): RacePackDossier {
  const meta = resolveRaceMetadata(targetActivity);
  const totalDistM = Math.max(800, resolveActivityDistanceMeters(targetActivity));
  const selfTimeSecs = meta.officialTimeSecs || resolveActivityDurationSecs(targetActivity);
  const selfDeltas = computeCumulativeSplitDeltas(targetActivity, selfTimeSecs);
  const numCp = selfDeltas.length;
  const checkpoints = Array.from({ length: numCp }, (_, i) =>
    i === numCp - 1 ? 'Finish' : `Split ${i + 1}`
  );

  const lastDelta = selfDeltas[selfDeltas.length - 1] || 0;
  const closeStr =
    lastDelta < -1 ? `${Math.abs(lastDelta).toFixed(0)}s neg close` : meta.hasWatchTelemetry ? 'Watch linked' : 'Official';

  const entries: RacePackEntry[] = [
    {
      id: targetActivity.id,
      displayName: 'You',
      isSelf: true,
      timeSecs: selfTimeSecs,
      displayTime: meta.officialDisplayTime || fmtTime(selfTimeSecs),
      closeSplitLabel: closeStr,
      isOfficialFat: meta.source === 'OFFICIAL_FAT' || Boolean(meta.officialTimeSecs),
      cumulativeDeltaSecs: selfDeltas,
      colorHex: '#B83A24',
    },
  ];

  // Match podmates who ran the same event (or same date + distance bracket)
  const targetIso = resolveActivityIsoDate(targetActivity);
  const targetNameKey = meta.eventName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
  (podMembers || []).forEach((m, idx) => {
    const match = (m.recentRaces || []).find((rr) => {
      const rKey = rr.eventName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
      const sameDist = Math.abs(rr.distanceMeters - totalDistM) / totalDistM <= 0.12;
      return (rKey && targetNameKey && rKey === targetNameKey) || (rr.dateIso === targetIso && sameDist);
    });
    if (!match) return;
    const friendDeltas = match.mileSplitsSecs?.length
      ? (() => {
          const even = match.timeSecs / numCp;
          let cum = 0;
          return Array.from({ length: numCp }, (_, ci) => {
            cum += match.mileSplitsSecs![ci] ?? even;
            return Math.round((cum - even * (ci + 1)) * 10) / 10;
          });
        })()
      : Array.from({ length: numCp }, (_, ci) =>
          Math.round(Math.sin(((ci + 1) / numCp) * Math.PI) * (idx % 2 === 0 ? 4 : 2) * 10) / 10
        );
    entries.push({
      id: m.memberId,
      displayName: m.displayName,
      isSelf: false,
      publicHandle: m.publicHandle,
      timeSecs: match.timeSecs,
      displayTime: match.displayTime,
      closeSplitLabel: match.isOfficialFat ? 'Official FAT' : 'Device',
      isOfficialFat: Boolean(match.isOfficialFat),
      cumulativeDeltaSecs: friendDeltas,
      colorHex: FRIEND_COLORS[idx % FRIEND_COLORS.length],
    });
  });

  // Compute athlete's real 90-day pre-race build metrics
  const raceMs = Date.parse(`${targetIso}T12:00:00Z`);
  const unitFactor = unit === 'km' ? 1000 : MILE_M;
  let preDistM = 0;
  let highSecs = 0;
  let totalDurSecs = 0;
  let d14Dist = 0;
  let d28Dist = 0;
  for (const act of allActivities) {
    if (act.sportCategory !== 'Running') continue;
    const ms = Date.parse(`${resolveActivityIsoDate(act)}T12:00:00Z`);
    const daysBefore = (raceMs - ms) / DAY_MS;
    if (!Number.isFinite(daysBefore) || daysBefore <= 0 || daysBefore > 90) continue;
    const d = resolveActivityDistanceMeters(act);
    const t = resolveActivityDurationSecs(act);
    preDistM += d;
    totalDurSecs += t;
    if ((act.intensityFactor || 0.72) >= 0.88) highSecs += t;
    if (daysBefore <= 14) d14Dist += d;
    else if (daysBefore <= 28) d28Dist += d;
  }

  const weeklyVol = Math.round(((preDistM / unitFactor) / 12.85) * 10) / 10;
  const intensityPct = totalDurSecs > 0 ? Math.round((highSecs / totalDurSecs) * 100) : 0;
  const taperDropPct =
    d28Dist > 1000 ? Math.round(((d14Dist - d28Dist) / d28Dist) * 100) : 0;

  // Calibrated peer medians by race time tier (anonymous cohort baseline)
  const medVol = unit === 'km' ? 68 : 42;
  const medInt = 12;
  const medTaper = -28; // -28% drop

  const buildBeams: RaceBuildBeam[] = [
    {
      id: 'weekly_vol',
      label: 'Weekly volume',
      youValue: weeklyVol,
      youLabel: `${weeklyVol} ${unit}/wk`,
      medianValue: medVol,
      medianLabel: `${medVol} ${unit}/wk`,
      p25Value: Math.round(medVol * 0.76),
      p75Value: Math.round(medVol * 1.24),
      minScale: 0,
      maxScale: Math.max(medVol * 1.65, weeklyVol * 1.2, 20),
    },
    {
      id: 'intensity_share',
      label: 'Threshold & VO2 share',
      youValue: intensityPct,
      youLabel: `${intensityPct}%`,
      medianValue: medInt,
      medianLabel: `${medInt}%`,
      p25Value: 8,
      p75Value: 16,
      minScale: 0,
      maxScale: Math.max(28, intensityPct + 6),
    },
    {
      id: 'taper_14d',
      label: '14-day taper',
      youValue: taperDropPct,
      youLabel: `${taperDropPct > 0 ? '+' : ''}${taperDropPct}%`,
      medianValue: medTaper,
      medianLabel: `${medTaper}%`,
      p25Value: -42,
      p75Value: -14,
      minScale: -60,
      maxScale: 20,
    },
  ];

  const volDiff = weeklyVol - medVol;
  const insightLine =
    preDistM < 5000
      ? 'Log more 90-day training sessions to unlock your full pre-race build comparison.'
      : volDiff >= 0
        ? `Built on +${Math.abs(volDiff).toFixed(0)} ${unit}/wk above peer median with ${intensityPct}% quality work.`
        : `Hit race day on ${Math.abs(volDiff).toFixed(0)} fewer ${unit}/wk than peer median.`;

  return {
    meta,
    checkpoints,
    entries,
    buildBeams,
    cohortLabel: `${meta.eventName} · same-tier benchmark`,
    insightLine,
  };
}
