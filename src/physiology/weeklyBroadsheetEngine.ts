import type {
  DistanceUnit,
  PlannedWorkoutEvent,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';

export type WeekdayLetter = 'M' | 'T' | 'W' | 'R' | 'F' | 'S';

export interface WeeklyBroadsheetDayBar {
  iso: string;
  label: WeekdayLetter;
  distanceMeters: number;
  tss: number;
  runCount: number;
  isKeyDay: boolean;
}

export interface WeeklyBroadsheetHighlight {
  activityId: string;
  name: string;
  dateIso: string;
  distanceMeters: number;
  avgPaceSecsPerKm: number | null;
  avgHr: number | null;
  tss: number;
  driftPct: number | null;
  isRace: boolean;
}

export interface WeeklyBroadsheetNextKey {
  eventId?: string;
  name: string;
  dateIso: string;
  plannedDurationMins: number;
  plannedLoad: number;
}

export interface WeeklyBroadsheetDigest {
  weekStartIso: string;
  weekEndIso: string;
  weekRangeLabel: string;
  totalDistanceMeters: number;
  prevWeekDistanceMeters: number;
  volumeDeltaPct: number | null;
  runCount: number;
  excludedCount: number;
  movingTimeSecs: number;
  totalTss: number;
  elevGainMeters: number;
  ctlStart: number;
  ctlEnd: number;
  ctlDelta: number;
  tsbEnd: number;
  formTag: string;
  streakWeeks: number;
  days: WeeklyBroadsheetDayBar[];
  highlightSession: WeeklyBroadsheetHighlight | null;
  nextKeySession: WeeklyBroadsheetNextKey | null;
  editorialVerdict: string;
}

const WEEKDAY_LABELS: WeekdayLetter[] = ['M', 'T', 'W', 'R', 'F', 'S', 'S'];
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parseIsoUtcNoon(iso: string): Date | null {
  const clean = (iso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const dt = new Date(`${clean}T12:00:00Z`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function addDaysIso(iso: string, deltaDays: number): string {
  const dt = parseIsoUtcNoon(iso);
  if (!dt) return iso.slice(0, 10);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function mondayOfIso(iso: string): string {
  const dt = parseIsoUtcNoon(iso);
  if (!dt) return iso.slice(0, 10);
  const dow = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

function formatShortMonthDay(iso: string): string {
  const mo = MONTHS_SHORT[Math.max(0, Number(iso.slice(5, 7)) - 1)] || '';
  const day = Number(iso.slice(8, 10));
  return `${mo} ${day}`;
}

function classifyFormTag(tsb: number): string {
  if (tsb >= 15) return 'Very Fresh';
  if (tsb >= 5) return 'Fresh';
  if (tsb >= -10) return 'Neutral';
  if (tsb >= -25) return 'Optimal Build';
  return 'Heavy Load';
}

function formatDistCompact(meters: number, unit: DistanceUnit): string {
  const val = unit === 'mi' ? meters / 1609.344 : meters / 1000;
  return `${val.toFixed(1)} ${unit}`;
}

function formatPaceCompact(secsPerKm: number, unit: DistanceUnit): string {
  const perUnit = unit === 'mi' ? secsPerKm * 1.609344 : secsPerKm;
  const whole = Math.max(1, Math.round(perUnit));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}/${unit}`;
}

export interface BuildWeeklyBroadsheetInput {
  activities: UnifiedActivity[];
  wellnessDays?: UnifiedWellnessDay[];
  plannedEvents?: PlannedWorkoutEvent[];
  anchorDateIso?: string;
}

export function buildWeeklyBroadsheetDigest(
  input: BuildWeeklyBroadsheetInput
): WeeklyBroadsheetDigest {
  const { activities = [], wellnessDays = [], plannedEvents = [] } = input;

  const sortedDates = activities
    .map((a) => (a.startDateLocal || '').slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const anchorIso =
    input.anchorDateIso && /^\d{4}-\d{2}-\d{2}$/.test(input.anchorDateIso.slice(0, 10))
      ? input.anchorDateIso.slice(0, 10)
      : sortedDates[sortedDates.length - 1] || new Date().toISOString().slice(0, 10);

  const weekStartIso = mondayOfIso(anchorIso);
  const weekEndIso = addDaysIso(weekStartIso, 6);
  const prevStartIso = addDaysIso(weekStartIso, -7);
  const prevEndIso = addDaysIso(weekStartIso, -1);

  const dayMap = new Map<string, WeeklyBroadsheetDayBar>();
  const days: WeeklyBroadsheetDayBar[] = [];
  for (let i = 0; i < 7; i += 1) {
    const iso = addDaysIso(weekStartIso, i);
    const bar: WeeklyBroadsheetDayBar = {
      iso,
      label: WEEKDAY_LABELS[i],
      distanceMeters: 0,
      tss: 0,
      runCount: 0,
      isKeyDay: false,
    };
    days.push(bar);
    dayMap.set(iso, bar);
  }

  let totalDistanceMeters = 0;
  let prevWeekDistanceMeters = 0;
  let runCount = 0;
  let excludedCount = 0;
  let movingTimeSecs = 0;
  let totalTss = 0;
  let elevGainMeters = 0;
  const weekIncludedActs: UnifiedActivity[] = [];
  const activeWeekKeys = new Set<string>();

  for (const act of activities) {
    const d = (act.startDateLocal || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    if (act.quickLog?.excludeFromMetrics) {
      if (d >= weekStartIso && d <= weekEndIso) excludedCount += 1;
      continue;
    }
    const dist = Math.max(0, Number(act.distanceMeters || 0));
    const tss = Math.max(0, Number(act.trainingLoad || 0));
    const dur = Math.max(0, Number(act.movingTimeSecs || 0));
    const elev = Math.max(0, Number(act.elevationGainMeters || 0));

    if (dist > 0 || dur > 0) {
      activeWeekKeys.add(mondayOfIso(d));
    }

    if (d >= weekStartIso && d <= weekEndIso) {
      totalDistanceMeters += dist;
      totalTss += tss;
      movingTimeSecs += dur;
      elevGainMeters += elev;
      runCount += 1;
      weekIncludedActs.push(act);
      const bar = dayMap.get(d);
      if (bar) {
        bar.distanceMeters += dist;
        bar.tss += tss;
        bar.runCount += 1;
        if (act.quickLog?.isRace || act.officialRaceData || tss >= 75) {
          bar.isKeyDay = true;
        }
      }
    } else if (d >= prevStartIso && d <= prevEndIso) {
      prevWeekDistanceMeters += dist;
    }
  }

  // Mark highest-TSS day as key day if none flagged yet and at least one run exists
  if (weekIncludedActs.length > 0 && !days.some((d) => d.isKeyDay)) {
    let bestDay = days[0];
    for (const d of days) {
      if (d.tss > bestDay.tss || (d.tss === bestDay.tss && d.distanceMeters > bestDay.distanceMeters)) {
        bestDay = d;
      }
    }
    if (bestDay.runCount > 0) bestDay.isKeyDay = true;
  }

  // Consecutive active weeks ending at current week (or previous week if current is empty)
  let streakWeeks = 0;
  let cursorMon = activeWeekKeys.has(weekStartIso) ? weekStartIso : addDaysIso(weekStartIso, -7);
  for (let i = 0; i < 104; i += 1) {
    if (!activeWeekKeys.has(cursorMon)) break;
    streakWeeks += 1;
    cursorMon = addDaysIso(cursorMon, -7);
  }

  const volumeDeltaPct =
    prevWeekDistanceMeters > 100
      ? Math.round(((totalDistanceMeters - prevWeekDistanceMeters) / prevWeekDistanceMeters) * 100)
      : null;

  // Wellness CTL/TSB shift across this week
  const sortedWellness = [...wellnessDays]
    .filter((w) => /^\d{4}-\d{2}-\d{2}$/.test((w.date || '').slice(0, 10)))
    .sort((a, b) => a.date.localeCompare(b.date));
  const weekWellness = sortedWellness.filter((w) => w.date >= weekStartIso && w.date <= weekEndIso);
  const lastBefore = [...sortedWellness].reverse().find((w) => w.date < weekStartIso);
  const latestAny = weekWellness[weekWellness.length - 1] || sortedWellness[sortedWellness.length - 1];

  const ctlStart = Number((lastBefore?.ctl ?? weekWellness[0]?.ctl ?? latestAny?.ctl ?? 0).toFixed(1));
  const ctlEnd = Number((latestAny?.ctl ?? ctlStart).toFixed(1));
  const ctlDelta = Number((ctlEnd - ctlStart).toFixed(1));
  const tsbEnd = Number(
    (
      typeof latestAny?.tsb === 'number'
        ? latestAny.tsb
        : (latestAny?.ctl ?? 0) - (latestAny?.atl ?? 0)
    ).toFixed(1)
  );
  const formTag = classifyFormTag(tsbEnd);

  // Highlight session: prefer race, else highest TSS, else longest distance
  const rankedHighlight = [...weekIncludedActs].sort((a, b) => {
    const aRace = a.quickLog?.isRace || a.officialRaceData ? 1 : 0;
    const bRace = b.quickLog?.isRace || b.officialRaceData ? 1 : 0;
    if (aRace !== bRace) return bRace - aRace;
    const tssDiff = (b.trainingLoad || 0) - (a.trainingLoad || 0);
    if (Math.abs(tssDiff) > 2) return tssDiff;
    return (b.distanceMeters || 0) - (a.distanceMeters || 0);
  })[0];

  const highlightSession: WeeklyBroadsheetHighlight | null = rankedHighlight
    ? {
        activityId: rankedHighlight.id,
        name: rankedHighlight.name,
        dateIso: (rankedHighlight.startDateLocal || '').slice(0, 10),
        distanceMeters: Number(rankedHighlight.distanceMeters || 0),
        avgPaceSecsPerKm:
          rankedHighlight.avgPaceSecsPerKm && rankedHighlight.avgPaceSecsPerKm > 0
            ? rankedHighlight.avgPaceSecsPerKm
            : null,
        avgHr:
          rankedHighlight.avgHr && rankedHighlight.avgHr > 0
            ? Math.round(rankedHighlight.avgHr)
            : null,
        tss: Math.round(rankedHighlight.trainingLoad || 0),
        driftPct:
          typeof rankedHighlight.aerobicDecouplingPct === 'number' &&
          Number.isFinite(rankedHighlight.aerobicDecouplingPct)
            ? Number(rankedHighlight.aerobicDecouplingPct.toFixed(1))
            : null,
        isRace: Boolean(rankedHighlight.quickLog?.isRace || rankedHighlight.officialRaceData),
      }
    : null;

  // Next key session in upcoming 7–14 days
  const nextWindowStart = addDaysIso(weekEndIso, 1);
  const upcomingCandidates = [...plannedEvents]
    .filter((p) => (p.date || '').slice(0, 10) >= nextWindowStart)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const upcomingKey =
    upcomingCandidates.find((p) => (p.plannedLoad || 0) >= 55) || upcomingCandidates[0] || null;
  const nextKeySession: WeeklyBroadsheetNextKey | null = upcomingKey
    ? {
        eventId: upcomingKey.id,
        name: upcomingKey.name,
        dateIso: (upcomingKey.date || '').slice(0, 10),
        plannedDurationMins: Math.round((upcomingKey.plannedDurationSecs || 0) / 60),
        plannedLoad: Math.round(upcomingKey.plannedLoad || 0),
      }
    : null;

  // Crisp, non-verbose 1-sentence editorial verdict
  let editorialVerdict = 'Log runs this week to compile your Sunday broadsheet.';
  if (runCount > 0) {
    if (ctlDelta >= 1.2) {
      editorialVerdict = 'Strong aerobic build — bank one easy day before next week.';
    } else if (tsbEnd >= 6) {
      editorialVerdict = 'Fresh legs — prime window for a sharp session.';
    } else if (tsbEnd <= -15) {
      editorialVerdict = 'Big load absorbed — prioritize sleep and easy rhythm.';
    } else {
      editorialVerdict = 'Even week — fitness holding right on plan.';
    }
  }

  return {
    weekStartIso,
    weekEndIso,
    weekRangeLabel: `${formatShortMonthDay(weekStartIso)} – ${formatShortMonthDay(weekEndIso)}`,
    totalDistanceMeters,
    prevWeekDistanceMeters,
    volumeDeltaPct,
    runCount,
    excludedCount,
    movingTimeSecs,
    totalTss: Math.round(totalTss),
    elevGainMeters: Math.round(elevGainMeters),
    ctlStart,
    ctlEnd,
    ctlDelta,
    tsbEnd,
    formTag,
    streakWeeks,
    days,
    highlightSession,
    nextKeySession,
    editorialVerdict,
  };
}

export function buildWeeklyDigestPlainText(
  digest: WeeklyBroadsheetDigest,
  distanceUnit: DistanceUnit
): string {
  const lines: string[] = [
    `MeetReady Weekly Broadsheet · ${digest.weekRangeLabel}`,
    `Volume: ${formatDistCompact(digest.totalDistanceMeters, distanceUnit)} (${digest.runCount} runs · ${digest.totalTss} TSS)`,
    `Fitness: CTL ${digest.ctlEnd.toFixed(1)} (${digest.ctlDelta >= 0 ? '+' : ''}${digest.ctlDelta.toFixed(1)}) · Form ${digest.tsbEnd >= 0 ? '+' : ''}${digest.tsbEnd.toFixed(1)} ${digest.formTag}`,
  ];
  if (digest.highlightSession) {
    const h = digest.highlightSession;
    const paceStr = h.avgPaceSecsPerKm ? ` @ ${formatPaceCompact(h.avgPaceSecsPerKm, distanceUnit)}` : '';
    lines.push(`Highlight: ${h.name} — ${formatDistCompact(h.distanceMeters, distanceUnit)}${paceStr} (${h.tss} TSS)`);
  }
  if (digest.nextKeySession) {
    lines.push(`Next Key: ${digest.nextKeySession.name} (${formatShortMonthDay(digest.nextKeySession.dateIso)})`);
  }
  lines.push(digest.editorialVerdict);
  lines.push('meetready.app · @meetready.app');
  return lines.join('\n');
}
