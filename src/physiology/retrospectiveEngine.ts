import type {
  CareerMosaicWeekCell,
  CareerMosaicYearRow,
  CareerNotableItem,
  CareerPrDepthRow,
  CompetitiveSeasonKey,
  DistanceUnit,
  HabitAndCircadianProfile,
  MonographHallmark,
  MosaicDailyOverview,
  MosaicDayWorkoutSummary,
  OnThisWeekEcho,
  PrMarkDetail,
  RetrospectiveHorizonMode,
  SportCategory,
  TrailingBarBucket,
  TrailingRibbonSeries,
  TrailingWindowDays,
  UnifiedActivity,
} from '../types';
import { formatDistance, formatPace, formatStopwatch } from '../utils/formatters';

const DAY_MS = 86_400_000;
const MILE_M = 1609.344;
const KM_M = 1000;
const WEEKDAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const COMPETITIVE_SEASON_OPTIONS: Array<{
  key: CompetitiveSeasonKey;
  label: string;
  shortLabel: string;
  rangeLabel: string;
}> = [
  { key: 'FALL_XC', label: 'Fall XC', shortLabel: 'Fall XC', rangeLabel: 'Aug 15 – Nov 30' },
  { key: 'WINTER_INDOOR', label: 'Winter', shortLabel: 'Winter', rangeLabel: 'Dec 1 – Feb 28' },
  { key: 'SPRING_TRACK', label: 'Spring', shortLabel: 'Spring', rangeLabel: 'Mar 1 – Jun 15' },
  { key: 'SUMMER_BASE', label: 'Summer', shortLabel: 'Summer', rangeLabel: 'Jun 16 – Aug 14' },
];

export function isHandTimedActivity(act: UnifiedActivity): boolean {
  if (act.officialRaceData?.timingMethod === 'HAND') return true;
  if (act.officialRaceData?.platform === 'MeetReady Stopwatch') return true;
  const badges = act.sourceBadges || [];
  return badges.includes('Hand-Timed') && !badges.includes('Official FAT');
}

export function isSyntheticWatchlessRace(act: UnifiedActivity): boolean {
  if (!act.officialRaceData) return false;
  if (act.streams && Array.isArray(act.streams.heartrate) && act.streams.heartrate.length > 0) {
    return false;
  }
  const dev = String(act.deviceName || '').toLowerCase();
  if (dev.includes('watchless fat timing') || dev.includes('meetready coach stopwatch')) {
    return true;
  }
  // Legacy cached watchless synthetic races lacked real hardware badges
  const badges = act.sourceBadges || [];
  const hasHardware = badges.some((b) =>
    ['Garmin', 'COROS', 'Wahoo', 'Polar', 'Apple Watch', 'Health Connect', 'Strava', 'Intervals.icu'].includes(b)
  );
  return !hasHardware;
}

export function isOfficialRaceActivity(act: UnifiedActivity): boolean {
  if (isHandTimedActivity(act)) return false;
  if (act.officialRaceData && act.officialRaceData.fatTimeSecs > 0) return true;
  if (act.isCompetitionDay) return true;
  const badges = act.sourceBadges || [];
  return badges.some(
    (b) =>
      b === 'Athletic.net' ||
      b === 'TFRRS' ||
      b === 'MileSplit' ||
      b === 'RunSignup' ||
      b === 'Official FAT'
  );
}

/** True event distance excluding synthetic warmup/cooldown buffers when present. */
export function resolveRaceEventDistanceMeters(act: UnifiedActivity): number {
  if (act.officialRaceData?.eventDistanceMeters && act.officialRaceData.eventDistanceMeters > 0) {
    return act.officialRaceData.eventDistanceMeters;
  }
  return resolveActivityDistanceMeters(act);
}

export function resolveActivitySourceTag(act: UnifiedActivity): string {
  if (act.officialRaceData?.platform) {
    if (act.officialRaceData.platform === 'Athletic.net') return 'Athletic.net';
    if (act.officialRaceData.platform === 'TFRRS') return 'TFRRS';
    if (act.officialRaceData.platform === 'MileSplit') return 'MileSplit';
    if (act.officialRaceData.platform === 'RunSignup') return 'RunSignup';
    if (act.officialRaceData.platform === 'Official FAT') return 'Official FAT';
  }
  const b = act.sourceBadges || [];
  if (b.includes('Athletic.net')) return 'Athletic.net';
  if (b.includes('TFRRS')) return 'TFRRS';
  if (b.includes('MileSplit')) return 'MileSplit';
  if (b.includes('Official FAT')) return 'FAT';
  if (b.includes('Garmin')) return 'Garmin FIT';
  if (b.includes('COROS')) return 'COROS';
  if (b.includes('Wahoo')) return 'Wahoo';
  if (b.includes('Polar')) return 'Polar';
  if (b.includes('Apple Watch')) return 'Apple Watch';
  if (b.includes('Health Connect')) return 'Health Connect';
  if (b.includes('MeetReady Stopwatch')) return 'Stopwatch';
  if (b.includes('Intervals.icu')) return 'Intervals';
  if (b.includes('Strava')) return 'Strava';
  if (b.includes('Self-Logged')) return 'Self-Logged';
  return 'GPS';
}

export function resolveActivityIsoDate(act: UnifiedActivity): string {
  return String(act.startDateLocal || '').slice(0, 10);
}

export function resolveActivityDistanceMeters(act: UnifiedActivity): number {
  if (act.distanceMeters > 0) return act.distanceMeters;
  if (act.officialRaceData?.eventDistanceMeters && act.officialRaceData.eventDistanceMeters > 0) {
    return act.officialRaceData.eventDistanceMeters;
  }
  return 0;
}

export function resolveActivityDurationSecs(act: UnifiedActivity): number {
  if (act.officialRaceData?.fatTimeSecs && act.officialRaceData.fatTimeSecs > 0 && act.movingTimeSecs <= 0) {
    return act.officialRaceData.fatTimeSecs;
  }
  return act.movingTimeSecs || act.officialRaceData?.fatTimeSecs || 0;
}

export function resolveActivityPaceSecsPerKm(act: UnifiedActivity): number | null {
  if (act.avgPaceSecsPerKm && act.avgPaceSecsPerKm > 0 && Number.isFinite(act.avgPaceSecsPerKm)) {
    return act.avgPaceSecsPerKm;
  }
  const dist = resolveActivityDistanceMeters(act);
  const secs = resolveActivityDurationSecs(act);
  if (dist >= 100 && secs > 0) {
    return secs / (dist / 1000);
  }
  return null;
}

/** Jack Daniels / Gilbert VDOT estimate from distance (m) and time (s). */
export function estimateVdotFromMark(distanceMeters: number, timeSecs: number): number {
  if (!Number.isFinite(distanceMeters) || !Number.isFinite(timeSecs) || distanceMeters < 200 || timeSecs < 20) {
    return 0;
  }
  const timeMin = timeSecs / 60;
  const v = distanceMeters / timeMin; // meters/min
  const vo2 = -4.6 + 0.182258 * v + 0.000104 * v * v;
  const pctMax =
    0.8 +
    0.1894393 * Math.exp(-0.012778 * timeMin) +
    0.2989558 * Math.exp(-0.1932605 * timeMin);
  if (pctMax <= 0.1) return 0;
  const vdot = vo2 / pctMax;
  return Number.isFinite(vdot) ? Math.max(20, Math.min(88, Math.round(vdot * 10) / 10)) : 0;
}

/** Approximate race time (secs) for a target distance given a VDOT using binary search. */
export function predictSecsFromVdot(vdot: number, targetMeters: number): number | null {
  if (!Number.isFinite(vdot) || vdot < 20 || targetMeters < 200) return null;
  let lo = Math.max(30, targetMeters / 10);
  let hi = Math.max(lo + 60, targetMeters * 1.2);
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    const est = estimateVdotFromMark(targetMeters, mid);
    if (est > vdot) lo = mid;
    else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}

export function dateInCompetitiveSeason(iso: string, season: CompetitiveSeasonKey): boolean {
  if (!iso || iso.length < 10) return false;
  const mmdd = iso.slice(5, 10);
  if (season === 'FALL_XC') return mmdd >= '08-15' && mmdd <= '11-30';
  if (season === 'WINTER_INDOOR') return mmdd >= '12-01' || mmdd <= '02-29';
  if (season === 'SPRING_TRACK') return mmdd >= '03-01' && mmdd <= '06-15';
  return mmdd >= '06-16' && mmdd <= '08-14';
}

function parseIsoUtcMs(iso: string): number {
  const clean = iso.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return NaN;
  return Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
}

function formatIsoFromMs(ms: number): string {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export interface RetrospectiveScopeFilter {
  horizon: RetrospectiveHorizonMode;
  year: number;
  season?: CompetitiveSeasonKey | null;
  monthIndex?: number; // 0..11
  customStartIso?: string | null;
  customEndIso?: string | null;
  sport: SportCategory | 'ALL';
}

function isLeapYear(yr: number): boolean {
  return (yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0;
}

function clampPriorYearIso(iso: string): string {
  const yr = Number(iso.slice(0, 4)) - 1;
  const mmdd = iso.slice(5, 10);
  if (mmdd === '02-29' && !isLeapYear(yr)) {
    return `${yr}-02-28`;
  }
  return `${yr}-${mmdd}`;
}

export function filterActivitiesByRetrospectiveScope(
  activities: UnifiedActivity[],
  filter: RetrospectiveScopeFilter
): UnifiedActivity[] {
  let latestSportIso = '';
  if (filter.horizon === 'WEEK') {
    for (const a of activities) {
      if (filter.sport !== 'ALL' && a.sportCategory !== filter.sport) continue;
      const iso = resolveActivityIsoDate(a);
      if (iso && iso > latestSportIso) latestSportIso = iso;
    }
  }
  const weekCutoffIso =
    filter.horizon === 'WEEK' && latestSportIso
      ? formatIsoFromMs(parseIsoUtcMs(latestSportIso) - 6 * DAY_MS)
      : '';

  return activities.filter((act) => {
    if (act.quickLog?.excludeFromMetrics) return false;
    if (filter.sport !== 'ALL' && act.sportCategory !== filter.sport) return false;
    const iso = resolveActivityIsoDate(act);
    if (!iso) return false;
    if (filter.horizon === 'ALL') return true;
    if (filter.horizon === 'WEEK') {
      if (!weekCutoffIso) return true;
      return iso >= weekCutoffIso && iso <= latestSportIso;
    }
    if (filter.horizon === 'CUSTOM_BRUSH') {
      if (filter.customStartIso && iso < filter.customStartIso) return false;
      if (filter.customEndIso && iso > filter.customEndIso) return false;
      return true;
    }
    if (filter.horizon === 'SEASON' && filter.season) {
      const yr = Number(iso.slice(0, 4));
      if (filter.season === 'WINTER_INDOOR') {
        // Dec of prior year + Jan/Feb (incl. Feb 29 on leap years) of selected year
        return (
          (yr === filter.year - 1 && iso.slice(5, 7) === '12') ||
          (yr === filter.year && (iso.slice(5, 7) === '01' || iso.slice(5, 7) === '02'))
        );
      }
      return yr === filter.year && dateInCompetitiveSeason(iso, filter.season);
    }
    if (filter.horizon === 'YEAR') {
      return Number(iso.slice(0, 4)) === filter.year;
    }
    if (filter.horizon === 'MONTH') {
      const targetMonth = String((filter.monthIndex ?? 0) + 1).padStart(2, '0');
      return Number(iso.slice(0, 4)) === filter.year && iso.slice(5, 7) === targetMonth;
    }
    return true;
  });
}

/** O(N) continuous rolling trailing sum series (365d All-Time, 90d Year/Season, 30d Month, 7d Week) with Ghost Overlays. */
export function computeTrailingRibbonSeries(
  activities: UnifiedActivity[],
  opts: {
    horizon: RetrospectiveHorizonMode;
    year: number;
    season?: CompetitiveSeasonKey | null;
    monthIndex?: number;
    sport: SportCategory | 'ALL';
    annualGoalMeters?: number;
    explicitWindowDays?: TrailingWindowDays;
  }
): TrailingRibbonSeries {
  const windowDays: TrailingWindowDays =
    opts.explicitWindowDays ||
    (opts.horizon === 'ALL'
      ? 365
      : opts.horizon === 'YEAR' || opts.horizon === 'SEASON'
        ? 90
        : opts.horizon === 'MONTH'
          ? 30
          : 7);

  const sportActs = activities.filter(
    (a) => !a.quickLog?.excludeFromMetrics && (opts.sport === 'ALL' || a.sportCategory === opts.sport)
  );

  // Aggregate daily totals
  const dailyMap = new Map<string, { meters: number; load: number; secs: number; count: number }>();
  let minIso = '';
  let maxIso = '';
  const yearlyTotals = new Map<number, { meters: number; load: number }>();
  for (const act of sportActs) {
    const iso = resolveActivityIsoDate(act);
    if (!iso || iso.length !== 10) continue;
    const d = resolveActivityDistanceMeters(act);
    const l = act.trainingLoad || 0;
    const s = resolveActivityDurationSecs(act);
    const prev = dailyMap.get(iso) || { meters: 0, load: 0, secs: 0, count: 0 };
    dailyMap.set(iso, {
      meters: prev.meters + d,
      load: prev.load + l,
      secs: prev.secs + s,
      count: prev.count + 1,
    });
    const yr = Number(iso.slice(0, 4));
    const yPrev = yearlyTotals.get(yr) || { meters: 0, load: 0 };
    yearlyTotals.set(yr, { meters: yPrev.meters + d, load: yPrev.load + l });
    if (!minIso || iso < minIso) minIso = iso;
    if (!maxIso || iso > maxIso) maxIso = iso;
  }

  if (!minIso || !maxIso) {
    return {
      windowDays,
      horizonLabel: 'No data',
      currentPoints: [],
      priorYearGhost: [],
      peakPeriodGhost: null,
      discreteBars: [],
      goalPacePerDayMeters: opts.annualGoalMeters ? opts.annualGoalMeters / 365 : null,
      goalAnnualMeters: opts.annualGoalMeters || null,
      currentTotalMeters: 0,
      currentPeakRollingMeters: 0,
    };
  }

  const buildRolling = (startIso: string, endIso: string, maxPts = 160) => {
    const startMs = parseIsoUtcMs(startIso);
    const endMs = parseIsoUtcMs(endIso);
    const totalDays = Math.max(1, Math.min(6000, Math.round((endMs - startMs) / DAY_MS) + 1));
    // Seed buffer windowDays - 1 days before startIso
    const bufStartMs = startMs - (windowDays - 1) * DAY_MS;
    const bufLen = totalDays + windowDays - 1;
    const mArr = new Float64Array(bufLen);
    const lArr = new Float64Array(bufLen);
    const sArr = new Float64Array(bufLen);
    for (let i = 0; i < bufLen; i++) {
      const iso = formatIsoFromMs(bufStartMs + i * DAY_MS);
      const b = dailyMap.get(iso);
      if (b) {
        mArr[i] = b.meters;
        lArr[i] = b.load;
        sArr[i] = b.secs;
      }
    }
    let rollM = 0;
    let rollL = 0;
    let rollS = 0;
    const rawPts: Array<{ date: string; dayIndex: number; valueMeters: number; loadTss: number; hours: number }> = [];
    for (let i = 0; i < bufLen; i++) {
      rollM += mArr[i];
      rollL += lArr[i];
      rollS += sArr[i];
      if (i >= windowDays) {
        rollM -= mArr[i - windowDays];
        rollL -= lArr[i - windowDays];
        rollS -= sArr[i - windowDays];
      }
      if (i >= windowDays - 1) {
        const dayIndex = i - (windowDays - 1);
        rawPts.push({
          date: formatIsoFromMs(bufStartMs + i * DAY_MS),
          dayIndex,
          valueMeters: Math.max(0, Math.round(rollM)),
          loadTss: Math.round(rollL),
          hours: Math.round((rollS / 3600) * 10) / 10,
        });
      }
    }
    if (rawPts.length <= maxPts) return rawPts;
    const stride = rawPts.length / (maxPts - 1);
    const out = [];
    for (let i = 0; i < maxPts; i++) {
      out.push(rawPts[Math.min(rawPts.length - 1, Math.round(i * stride))]);
    }
    return out;
  };

  let curStart = minIso;
  let curEnd = maxIso;
  let horizonLabel = `All Time (${minIso.slice(0, 4)}–${maxIso.slice(0, 4)})`;

  if (opts.horizon === 'WEEK') {
    curEnd = maxIso;
    curStart = formatIsoFromMs(parseIsoUtcMs(maxIso) - 27 * DAY_MS);
    horizonLabel = 'Last 4 Wks (7d view)';
  } else if (opts.horizon === 'YEAR') {
    curStart = `${opts.year}-01-01`;
    curEnd = maxIso.startsWith(String(opts.year)) ? maxIso : `${opts.year}-12-31`;
    // Early-January rollover guard: ensure at least 14 days (or windowDays) ending at curEnd
    // so the rolling ribbon chart renders a smooth continuous trajectory on Jan 1–13.
    const yearSpanDays = Math.round((parseIsoUtcMs(curEnd) - parseIsoUtcMs(curStart)) / DAY_MS) + 1;
    if (yearSpanDays < 14) {
      const minSpan = Math.max(14, Math.min(windowDays, 90));
      curStart = formatIsoFromMs(parseIsoUtcMs(curEnd) - (minSpan - 1) * DAY_MS);
    }
    horizonLabel = `${opts.year}`;
  } else if (opts.horizon === 'MONTH') {
    const m = (opts.monthIndex ?? 0) + 1;
    const lastDay = new Date(Date.UTC(opts.year, m, 0)).getUTCDate();
    curStart = `${opts.year}-${String(m).padStart(2, '0')}-01`;
    curEnd = `${opts.year}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    horizonLabel = `${MONTH_NAMES[m - 1]} ${opts.year}`;
  } else if (opts.horizon === 'SEASON' && opts.season) {
    const meta = COMPETITIVE_SEASON_OPTIONS.find((s) => s.key === opts.season);
    horizonLabel = `${meta?.label || opts.season} ${opts.year}`;
    if (opts.season === 'FALL_XC') {
      curStart = `${opts.year}-08-15`;
      curEnd = `${opts.year}-11-30`;
    } else if (opts.season === 'WINTER_INDOOR') {
      const febLast = new Date(Date.UTC(opts.year, 2, 0)).getUTCDate();
      curStart = `${opts.year - 1}-12-01`;
      curEnd = `${opts.year}-02-${String(febLast).padStart(2, '0')}`;
    } else if (opts.season === 'SPRING_TRACK') {
      curStart = `${opts.year}-03-01`;
      curEnd = `${opts.year}-06-15`;
    } else {
      curStart = `${opts.year}-06-16`;
      curEnd = `${opts.year}-08-14`;
    }
  }

  const currentPoints = buildRolling(curStart, curEnd);
  const currentTotalMeters = currentPoints.length
    ? currentPoints[currentPoints.length - 1].valueMeters
    : 0;
  const currentPeakRollingMeters = currentPoints.reduce(
    (mx, p) => Math.max(mx, p.valueMeters),
    0
  );

  // Prior Year Ghost aligned accurately by subtracting 1 calendar year from each date
  const priorStart = clampPriorYearIso(curStart);
  const priorEnd = clampPriorYearIso(curEnd);
  const priorLookupPts =
    opts.horizon === 'ALL'
      ? (() => {
          const allPriorStart = clampPriorYearIso(minIso);
          const allPriorEnd = clampPriorYearIso(maxIso);
          const mapByDate = new Map<string, { valueMeters: number; loadTss: number }>();
          for (const p of buildRolling(allPriorStart, allPriorEnd, 240)) {
            mapByDate.set(p.date, { valueMeters: p.valueMeters, loadTss: p.loadTss });
          }
          return currentPoints.map((p) => {
            const targetPriorIso = clampPriorYearIso(p.date);
            const hit = mapByDate.get(targetPriorIso);
            return {
              dayIndex: p.dayIndex,
              valueMeters: hit?.valueMeters ?? 0,
              loadTss: hit?.loadTss ?? 0,
              date: targetPriorIso,
            };
          });
        })()
      : buildRolling(priorStart, priorEnd).map((p) => ({
          dayIndex: p.dayIndex,
          valueMeters: p.valueMeters,
          loadTss: p.loadTss,
          date: p.date,
        }));

  // Peak Historical Year Ghost (highest total distance year != selected year, aligned to active horizon)
  let peakYear: number | null = null;
  let peakYearMeters = 0;
  for (const [yr, tot] of yearlyTotals.entries()) {
    if (opts.horizon !== 'ALL' && yr === opts.year) continue;
    if (tot.meters > peakYearMeters) {
      peakYearMeters = tot.meters;
      peakYear = yr;
    }
  }

  let peakPeriodGhost: TrailingRibbonSeries['peakPeriodGhost'] = null;
  if (peakYear !== null && peakYearMeters > 0) {
    let pkStart = `${peakYear}-01-01`;
    let pkEnd = `${peakYear}-12-31`;
    if (opts.horizon === 'MONTH') {
      const m = (opts.monthIndex ?? 0) + 1;
      const lastDay = new Date(Date.UTC(peakYear, m, 0)).getUTCDate();
      pkStart = `${peakYear}-${String(m).padStart(2, '0')}-01`;
      pkEnd = `${peakYear}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    } else if (opts.horizon === 'SEASON' && opts.season) {
      if (opts.season === 'FALL_XC') {
        pkStart = `${peakYear}-08-15`;
        pkEnd = `${peakYear}-11-30`;
      } else if (opts.season === 'WINTER_INDOOR') {
        const febLast = new Date(Date.UTC(peakYear, 2, 0)).getUTCDate();
        pkStart = `${peakYear - 1}-12-01`;
        pkEnd = `${peakYear}-02-${String(febLast).padStart(2, '0')}`;
      } else if (opts.season === 'SPRING_TRACK') {
        pkStart = `${peakYear}-03-01`;
        pkEnd = `${peakYear}-06-15`;
      } else {
        pkStart = `${peakYear}-06-16`;
        pkEnd = `${peakYear}-08-14`;
      }
    }
    const pkPts = buildRolling(pkStart, pkEnd);
    const pkMax = pkPts.reduce((mx, p) => Math.max(mx, p.valueMeters), 0);
    const pkLoadMax = pkPts.reduce((mx, p) => Math.max(mx, p.loadTss), 0);
    peakPeriodGhost = {
      label: `${peakYear} Peak`,
      peakValueMeters: pkMax,
      peakLoadTss: pkLoadMax,
      points: pkPts.map((p) => ({
        dayIndex: p.dayIndex,
        valueMeters: p.valueMeters,
        loadTss: p.loadTss,
      })),
    };
  }

  // Discrete Bars (daily for WEEK/MONTH, weekly for SEASON/YEAR, monthly/quarterly for ALL)
  const sumRange = (sMs: number, eMs: number) => {
    let meters = 0;
    let load = 0;
    let count = 0;
    for (let ms = sMs; ms <= eMs; ms += DAY_MS) {
      const b = dailyMap.get(formatIsoFromMs(ms));
      if (b) {
        meters += b.meters;
        load += b.load;
        count += b.count;
      }
    }
    return { meters: Math.round(meters), load: Math.round(load), count };
  };

  const discreteBars: TrailingBarBucket[] = [];
  const startMs = parseIsoUtcMs(curStart);
  const endMs = parseIsoUtcMs(curEnd);
  const spanDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
  if (spanDays <= 35) {
    // Daily bars
    for (let ms = startMs; ms <= endMs; ms += DAY_MS) {
      const iso = formatIsoFromMs(ms);
      const cur = dailyMap.get(iso);
      const pr = dailyMap.get(clampPriorYearIso(iso));
      discreteBars.push({
        label: iso.slice(5),
        startIso: iso,
        endIso: iso,
        valueMeters: Math.round(cur?.meters || 0),
        loadTss: Math.round(cur?.load || 0),
        priorMeters: Math.round(pr?.meters || 0),
        priorLoadTss: Math.round(pr?.load || 0),
        sessionCount: cur?.count || 0,
      });
    }
  } else if (spanDays <= 400) {
    // Weekly or bi-weekly bars (<= 30 bars)
    const bucketDays = spanDays <= 190 ? 7 : 14;
    for (let ms = startMs; ms <= endMs; ms += bucketDays * DAY_MS) {
      const bEndMs = Math.min(endMs, ms + (bucketDays - 1) * DAY_MS);
      const sIso = formatIsoFromMs(ms);
      const eIso = formatIsoFromMs(bEndMs);
      const cur = sumRange(ms, bEndMs);
      const pr = sumRange(parseIsoUtcMs(clampPriorYearIso(sIso)), parseIsoUtcMs(clampPriorYearIso(eIso)));
      discreteBars.push({
        label: `${MONTH_NAMES[Number(sIso.slice(5, 7)) - 1]} ${Number(sIso.slice(8, 10))}`,
        startIso: sIso,
        endIso: eIso,
        valueMeters: cur.meters,
        loadTss: cur.load,
        priorMeters: pr.meters,
        priorLoadTss: pr.load,
        sessionCount: cur.count,
      });
    }
  } else {
    // ALL-TIME: monthly or yearly buckets (<= 24 bars)
    const yearsSpan = Number(curEnd.slice(0, 4)) - Number(curStart.slice(0, 4)) + 1;
    if (yearsSpan > 3) {
      for (let yr = Number(curStart.slice(0, 4)); yr <= Number(curEnd.slice(0, 4)); yr++) {
        const sIso = `${yr}-01-01`;
        const eIso = `${yr}-12-31`;
        const cur = sumRange(parseIsoUtcMs(sIso), parseIsoUtcMs(eIso));
        discreteBars.push({
          label: String(yr),
          startIso: sIso,
          endIso: eIso,
          valueMeters: cur.meters,
          loadTss: cur.load,
          priorMeters: 0,
          priorLoadTss: 0,
          sessionCount: cur.count,
        });
      }
    } else {
      let y = Number(curStart.slice(0, 4));
      let m = Number(curStart.slice(5, 7));
      const endYm = curEnd.slice(0, 7);
      while (`${y}-${String(m).padStart(2, '0')}` <= endYm && discreteBars.length < 36) {
        const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const sIso = `${y}-${String(m).padStart(2, '0')}-01`;
        const eIso = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        const cur = sumRange(parseIsoUtcMs(sIso), parseIsoUtcMs(eIso));
        const pr = sumRange(parseIsoUtcMs(clampPriorYearIso(sIso)), parseIsoUtcMs(clampPriorYearIso(eIso)));
        discreteBars.push({
          label: `${MONTH_NAMES[m - 1]} ’${String(y).slice(2)}`,
          startIso: sIso,
          endIso: eIso,
          valueMeters: cur.meters,
          loadTss: cur.load,
          priorMeters: pr.meters,
          priorLoadTss: pr.load,
          sessionCount: cur.count,
        });
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
      }
    }
  }

  return {
    windowDays,
    horizonLabel,
    currentPoints,
    priorYearGhost: priorLookupPts,
    peakPeriodGhost,
    discreteBars,
    goalPacePerDayMeters: opts.annualGoalMeters ? opts.annualGoalMeters / 365 : null,
    goalAnnualMeters: opts.annualGoalMeters || null,
    currentTotalMeters,
    currentPeakRollingMeters,
  };
}

/** Career Years × 52 Weeks mosaic with per-day hover overviews, Official Race / PR diamonds, and Long Run dots. */
export function computeCareerWeeklyMosaic(
  activities: UnifiedActivity[],
  opts?: { sport?: SportCategory | 'ALL'; prActivityIds?: Set<string> }
): CareerMosaicYearRow[] {
  const sport = opts?.sport ?? 'ALL';
  const prIds = opts?.prActivityIds ?? new Set<string>();
  const filtered = activities.filter(
    (a) => !a.quickLog?.excludeFromMetrics && (sport === 'ALL' || a.sportCategory === sport)
  );
  if (filtered.length === 0) return [];

  const yearSet = new Set<number>();
  const byWeek = new Map<string, UnifiedActivity[]>();
  const allPosScores: number[] = [];

  for (const act of filtered) {
    const iso = resolveActivityIsoDate(act);
    if (!iso || iso.length < 10) continue;
    const yr = Number(iso.slice(0, 4));
    if (!Number.isFinite(yr) || yr < 1995 || yr > 2100) continue;
    yearSet.add(yr);
    const jan1Ms = Date.UTC(yr, 0, 1, 12, 0, 0);
    const actMs = parseIsoUtcMs(iso);
    const dayOfYear = Math.max(0, Math.floor((actMs - jan1Ms) / DAY_MS));
    const weekIdx = Math.min(51, Math.floor(dayOfYear / 7));
    const key = `${yr}-${weekIdx}`;
    const arr = byWeek.get(key) || [];
    arr.push(act);
    byWeek.set(key, arr);
  }

  for (const acts of byWeek.values()) {
    const dist = acts.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0);
    const load = acts.reduce((s, a) => s + (a.trainingLoad || 0), 0);
    const score = dist > 0 ? dist : load * 100;
    if (score > 0) allPosScores.push(score);
  }
  allPosScores.sort((a, b) => a - b);

  const q1 = allPosScores[Math.floor(allPosScores.length * 0.25)] || 0;
  const q2 = allPosScores[Math.floor(allPosScores.length * 0.5)] || 0;
  const q3 = allPosScores[Math.floor(allPosScores.length * 0.78)] || 0;

  const years = Array.from(yearSet).sort((a, b) => b - a);
  return years.map((yr) => {
    const jan1Ms = Date.UTC(yr, 0, 1, 12, 0, 0);
    let totalDistanceMeters = 0;
    let totalSessions = 0;
    const cells: CareerMosaicWeekCell[] = [];

    for (let w = 0; w < 52; w++) {
      const startMs = jan1Ms + w * 7 * DAY_MS;
      const endMs = startMs + 6 * DAY_MS;
      const startDateIso = formatIsoFromMs(startMs);
      const endDateIso = formatIsoFromMs(endMs);
      const acts = (byWeek.get(`${yr}-${w}`) || []).sort((a, b) =>
        String(a.startDateLocal || '').localeCompare(String(b.startDateLocal || ''))
      );

      let distanceMeters = 0;
      let loadTss = 0;
      let movingSecs = 0;
      let hasOfficialRace = false;
      let hasPr = false;
      let hasLongRun = false;
      const dailyBuckets = new Map<string, MosaicDayWorkoutSummary[]>();

      for (const act of acts) {
        const d = resolveActivityDistanceMeters(act);
        const secs = resolveActivityDurationSecs(act);
        const pace = resolveActivityPaceSecsPerKm(act);
        const isOff = isOfficialRaceActivity(act);
        const isPr = prIds.has(act.id) || (act.stravaPrCount || 0) > 0;
        distanceMeters += d;
        loadTss += Math.round(act.trainingLoad || 0);
        movingSecs += secs;
        if (isOff) hasOfficialRace = true;
        if (isPr) hasPr = true;
        if (d >= 10 * MILE_M * 0.985 || (act.sportCategory === 'Running' && secs >= 80 * 60)) {
          hasLongRun = true;
        }
        const iso = resolveActivityIsoDate(act);
        const list = dailyBuckets.get(iso) || [];
        list.push({
          id: act.id,
          name: act.officialRaceData?.eventLabel
            ? `${act.officialRaceData.meetName || act.name} (${act.officialRaceData.eventLabel})`
            : act.name,
          distanceMeters: d,
          movingTimeSecs: secs,
          paceSecsPerKm: pace,
          avgHr: act.avgHr || 0,
          loadTss: Math.round(act.trainingLoad || 0),
          sourceTag: resolveActivitySourceTag(act),
          isOfficialRace: isOff,
          isPr,
          displayTime: act.officialRaceData?.displayFatTime,
        });
        dailyBuckets.set(iso, list);
      }

      const score = distanceMeters > 0 ? distanceMeters : loadTss * 100;
      let tier: 0 | 1 | 2 | 3 | 4 = 0;
      if (score > 0 || acts.length > 0) {
        if (score >= q3 && q3 > 0) tier = 4;
        else if (score >= q2 && q2 > 0) tier = 3;
        else if (score >= q1 && q1 > 0) tier = 2;
        else tier = 1;
      }

      const dailyOverviews: MosaicDailyOverview[] = Array.from(dailyBuckets.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([iso, workouts]) => {
          const dt = new Date(`${iso}T12:00:00Z`);
          return {
            iso,
            weekdayShort: WEEKDAY_SHORT[dt.getUTCDay()],
            totalMeters: workouts.reduce((s, x) => s + x.distanceMeters, 0),
            workouts,
          };
        });

      totalDistanceMeters += distanceMeters;
      totalSessions += acts.length;
      cells.push({
        year: yr,
        weekIndex: w,
        startDateIso,
        endDateIso,
        distanceMeters,
        loadTss,
        movingSecs,
        sessionCount: acts.length,
        tier,
        hasOfficialRace,
        hasPr,
        hasLongRun,
        activityIds: acts.map((a) => a.id),
        dailyOverviews,
      });
    }

    return {
      year: yr,
      totalDistanceMeters,
      totalSessions,
      cells,
    };
  });
}

/** Weekday rhythm, AM/Midday/PM circadian EF payoff, consecutive streaks, breaks, comeback chapters, and weekly consistency. */
export function computeHabitAndCircadianProfile(
  activities: UnifiedActivity[],
  opts?: { sport?: SportCategory | 'ALL'; weeklyTargetDays?: number; distanceUnit?: DistanceUnit; nowMs?: number }
): HabitAndCircadianProfile {
  const sport = opts?.sport ?? 'ALL';
  const weeklyTargetDays = opts?.weeklyTargetDays ?? 3;
  const filtered = activities.filter(
    (a) => !a.quickLog?.excludeFromMetrics && (sport === 'ALL' || a.sportCategory === sport)
  );

  const wdCounts = Array.from({ length: 7 }, (_, i) => ({
    weekdayIdx: i,
    label: WEEKDAY_LABELS[i],
    shortLabel: WEEKDAY_SHORT[i],
    count: 0,
    totalMeters: 0,
    efSum: 0,
    efCount: 0,
  }));

  let amCount = 0;
  let middayCount = 0;
  let pmCount = 0;
  const byDateCount = new Map<string, number>();
  let amGapSum = 0;
  let amGapN = 0;
  let pmGapSum = 0;
  let pmGapN = 0;
  let amEfSum = 0;
  let amEfN = 0;
  let pmEfSum = 0;
  let pmEfN = 0;

  const activeDateSet = new Set<string>();
  const dayDistanceMap = new Map<string, number>();

  for (const act of filtered) {
    const iso = resolveActivityIsoDate(act);
    if (!iso || iso.length !== 10) continue;
    activeDateSet.add(iso);
    const d = resolveActivityDistanceMeters(act);
    dayDistanceMap.set(iso, (dayDistanceMap.get(iso) || 0) + d);
    byDateCount.set(iso, (byDateCount.get(iso) || 0) + 1);

    const dt = new Date(`${iso}T12:00:00Z`);
    const wd = dt.getUTCDay();
    wdCounts[wd].count += 1;
    wdCounts[wd].totalMeters += d;
    const isSynthetic = isSyntheticWatchlessRace(act);
    const hasRealEf = !isSynthetic && act.efficiencyFactor > 0.4 && act.efficiencyFactor < 4 && act.avgHr > 0;
    if (hasRealEf) {
      wdCounts[wd].efSum += act.efficiencyFactor;
      wdCounts[wd].efCount += 1;
    }

    const hourStr = String(act.startDateLocal || '').slice(11, 13);
    const hasExplicitHour = /^\d{2}$/.test(hourStr);
    const hour = hasExplicitHour ? Number(hourStr) : 12;
    // Stratify circadian EF/GAP comparison by steady aerobic runs only to avoid Simpson's paradox
    const isSteadyAerobic = !isSynthetic && !isOfficialRaceActivity(act) && (!act.intensityFactor || act.intensityFactor < 0.86);
    const hasEf = hasRealEf && isSteadyAerobic;
    const gap =
      !isSynthetic && isSteadyAerobic && act.gapPaceSecsPerKm && act.gapPaceSecsPerKm > 0
        ? act.gapPaceSecsPerKm
        : null;

    if (hasExplicitHour && hour < 11) {
      amCount += 1;
      if (hasEf) {
        amEfSum += act.efficiencyFactor;
        amEfN += 1;
      }
      if (gap) {
        amGapSum += gap;
        amGapN += 1;
      }
    } else if (!hasExplicitHour || hour < 16) {
      middayCount += 1;
    } else {
      pmCount += 1;
      if (hasEf) {
        pmEfSum += act.efficiencyFactor;
        pmEfN += 1;
      }
      if (gap) {
        pmGapSum += gap;
        pmGapN += 1;
      }
    }
  }

  let doubleDayCount = 0;
  for (const c of byDateCount.values()) {
    if (c >= 2) doubleDayCount += 1;
  }

  const weekdayBuckets = wdCounts.map((b) => ({
    weekdayIdx: b.weekdayIdx,
    label: b.label,
    shortLabel: b.shortLabel,
    count: b.count,
    totalMeters: b.totalMeters,
    avgMeters: b.count > 0 ? b.totalMeters / b.count : 0,
    avgEf: b.efCount > 0 ? Math.round((b.efSum / b.efCount) * 100) / 100 : null,
  }));

  const nonZeroDays = weekdayBuckets.filter((b) => b.count > 0);
  const mostOftenWeekday = nonZeroDays.length
    ? nonZeroDays.reduce((best, cur) => (cur.count > best.count ? cur : best))
    : null;
  const leastOftenWeekday = nonZeroDays.length
    ? nonZeroDays.reduce((best, cur) => (cur.count < best.count ? cur : best))
    : null;

  const amAvgEf = amEfN >= 3 ? Math.round((amEfSum / amEfN) * 100) / 100 : null;
  const pmAvgEf = pmEfN >= 3 ? Math.round((pmEfSum / pmEfN) * 100) / 100 : null;
  const amAvgGapSecsKm = amGapN >= 3 ? amGapSum / amGapN : null;
  const pmAvgGapSecsKm = pmGapN >= 3 ? pmGapSum / pmGapN : null;
  const efDeltaPctPmVsAm =
    amAvgEf && pmAvgEf ? Math.round(((pmAvgEf - amAvgEf) / amAvgEf) * 1000) / 10 : null;
  const gapDeltaSecsPerKmPmVsAm =
    amAvgGapSecsKm && pmAvgGapSecsKm ? Math.round(pmAvgGapSecsKm - amAvgGapSecsKm) : null;

  let payoffSummary: string | null = null;
  if (efDeltaPctPmVsAm !== null && Math.abs(efDeltaPctPmVsAm) >= 0.8) {
    const fasterSide = efDeltaPctPmVsAm > 0 ? 'PM' : 'AM';
    payoffSummary = `${fasterSide}: +${Math.abs(efDeltaPctPmVsAm).toFixed(1)}% EF`;
    if (gapDeltaSecsPerKmPmVsAm !== null && Math.abs(gapDeltaSecsPerKmPmVsAm) >= 2) {
      const unitFactor = opts?.distanceUnit === 'km' ? 1 : 1.609344;
      const secsDiff = Math.round(Math.abs(gapDeltaSecsPerKmPmVsAm) * unitFactor);
      const uLbl = opts?.distanceUnit === 'km' ? 'km' : 'mi';
      payoffSummary += ` · −${secsDiff}s/${uLbl} GAP`;
    }
  }

  // Consecutive-day streaks, longest break & comeback chapter
  const sortedDates = Array.from(activeDateSet).sort();
  let longestDayStreak: HabitAndCircadianProfile['streaks']['longestDayStreak'] = null;
  let longestBreak: HabitAndCircadianProfile['streaks']['longestBreak'] = null;
  let activeDayStreak = 0;
  let comebackStartIso: string | null = null;

  if (sortedDates.length > 0) {
    let runStart = sortedDates[0];
    let runLen = 1;
    let longestLen = 1;
    let longestStart = sortedDates[0];
    let longestEnd = sortedDates[0];

    for (let i = 1; i < sortedDates.length; i++) {
      const prevMs = parseIsoUtcMs(sortedDates[i - 1]);
      const curMs = parseIsoUtcMs(sortedDates[i]);
      const diffDays = Math.round((curMs - prevMs) / DAY_MS);
      if (diffDays === 1) {
        runLen += 1;
      } else {
        if (diffDays > 1) {
          const breakDays = diffDays - 1;
          if (!longestBreak || breakDays > longestBreak.days) {
            longestBreak = {
              days: breakDays,
              startIso: formatIsoFromMs(prevMs + DAY_MS),
              endIso: formatIsoFromMs(curMs - DAY_MS),
            };
          }
          if (breakDays >= 21) {
            comebackStartIso = sortedDates[i];
          }
        }
        runStart = sortedDates[i];
        runLen = 1;
      }
      if (runLen > longestLen) {
        longestLen = runLen;
        longestStart = runStart;
        longestEnd = sortedDates[i];
      }
    }
    longestDayStreak = { days: longestLen, startIso: longestStart, endIso: longestEnd };

    // Anchor active day streak to real clock (opts.nowMs ?? Date.now()) with 1-day rest grace
    const nowRefMs = opts?.nowMs ?? Date.now();
    const todayIso = formatIsoFromMs(nowRefMs);
    const yesterdayIso = formatIsoFromMs(nowRefMs - DAY_MS);
    const lastIso = sortedDates[sortedDates.length - 1];
    if (lastIso >= yesterdayIso || lastIso === todayIso) {
      activeDayStreak = 1;
      for (let i = sortedDates.length - 1; i > 0; i--) {
        const d = Math.round((parseIsoUtcMs(sortedDates[i]) - parseIsoUtcMs(sortedDates[i - 1])) / DAY_MS);
        if (d === 1) activeDayStreak += 1;
        else break;
      }
    } else {
      activeDayStreak = 0;
    }
  }

  let comebackChapter: HabitAndCircadianProfile['streaks']['comebackChapter'] = null;
  if (comebackStartIso) {
    let distSince = 0;
    let daysSince = 0;
    for (const d of sortedDates) {
      if (d >= comebackStartIso) {
        daysSince += 1;
        distSince += dayDistanceMap.get(d) || 0;
      }
    }
    comebackChapter = {
      sinceIso: comebackStartIso,
      daysActiveSinceBreak: daysSince,
      distanceMetersSinceBreak: distSince,
    };
  }

  // Weekly consistency streak (SafeSport friendly: rest days never break it)
  const weekDaysMap = new Map<string, Set<string>>();
  for (const iso of sortedDates) {
    const ms = parseIsoUtcMs(iso);
    const dt = new Date(ms);
    const dow = (dt.getUTCDay() + 6) % 7; // Mon=0
    const mondayIso = formatIsoFromMs(ms - dow * DAY_MS);
    const set = weekDaysMap.get(mondayIso) || new Set<string>();
    set.add(iso);
    weekDaysMap.set(mondayIso, set);
  }

  let activeWeeklyConsistencyStreak = 0;
  let longestWeeklyConsistencyStreak = 0;
  const recentWeeklyActiveDots: Array<{ weekStartIso: string; daysActive: number; met: boolean }> = [];
  if (sortedDates.length > 0) {
    const firstMs = parseIsoUtcMs(sortedDates[0]);
    const lastMs = parseIsoUtcMs(sortedDates[sortedDates.length - 1]);
    const firstMonMs = firstMs - (((new Date(firstMs).getUTCDay() + 6) % 7) * DAY_MS);
    const lastMonMs = lastMs - (((new Date(lastMs).getUTCDay() + 6) % 7) * DAY_MS);
    const nowRefMs = opts?.nowMs ?? Date.now();
    const curMonMs = nowRefMs - (((new Date(nowRefMs).getUTCDay() + 6) % 7) * DAY_MS);
    const prevMonMs = curMonMs - 7 * DAY_MS;
    const isRecentEnough = lastMonMs >= prevMonMs;
    const loopEndMonMs = Math.max(lastMonMs, isRecentEnough ? lastMonMs : lastMonMs);
    const totalWeeks = Math.min(1200, Math.round((loopEndMonMs - firstMonMs) / (7 * DAY_MS)) + 1);
    let curRun = 0;
    const allWeeks: Array<{ weekStartIso: string; daysActive: number; met: boolean }> = [];
    for (let i = 0; i < totalWeeks; i++) {
      const wIso = formatIsoFromMs(firstMonMs + i * 7 * DAY_MS);
      const count = weekDaysMap.get(wIso)?.size || 0;
      const met = count >= weeklyTargetDays;
      allWeeks.push({ weekStartIso: wIso, daysActive: count, met });
      if (met) {
        curRun += 1;
        if (curRun > longestWeeklyConsistencyStreak) longestWeeklyConsistencyStreak = curRun;
      } else {
        curRun = 0;
      }
    }
    if (isRecentEnough) {
      // Allow current in-progress week to still show streak from prior completed week
      const latestWeekCount = weekDaysMap.get(formatIsoFromMs(curMonMs))?.size || 0;
      if (lastMonMs === curMonMs && latestWeekCount < weeklyTargetDays && allWeeks.length >= 2) {
        let trailingRun = 0;
        for (let i = allWeeks.length - 2; i >= 0; i--) {
          if (allWeeks[i].met) trailingRun += 1;
          else break;
        }
        activeWeeklyConsistencyStreak = trailingRun;
      } else {
        activeWeeklyConsistencyStreak = curRun;
      }
    } else {
      activeWeeklyConsistencyStreak = 0;
    }
    recentWeeklyActiveDots.push(...allWeeks.slice(-8));
  }

  return {
    mostOftenWeekday: mostOftenWeekday
      ? {
          weekdayIdx: mostOftenWeekday.weekdayIdx,
          label: mostOftenWeekday.label,
          count: mostOftenWeekday.count,
          avgDistanceMeters: mostOftenWeekday.avgMeters,
        }
      : null,
    leastOftenWeekday: leastOftenWeekday
      ? {
          weekdayIdx: leastOftenWeekday.weekdayIdx,
          label: leastOftenWeekday.label,
          count: leastOftenWeekday.count,
          avgDistanceMeters: leastOftenWeekday.avgMeters,
        }
      : null,
    weekdayBuckets,
    circadian: {
      amCount,
      middayCount,
      pmCount,
      doubleDayCount,
      amAvgGapSecsKm,
      pmAvgGapSecsKm,
      amAvgEf,
      pmAvgEf,
      efDeltaPctPmVsAm,
      gapDeltaSecsPerKmPmVsAm,
      payoffSummary,
    },
    streaks: {
      activeDayStreak,
      longestDayStreak,
      longestBreak,
      comebackChapter,
      activeWeeklyConsistencyStreak,
      longestWeeklyConsistencyStreak,
      weeklyTargetDays,
      recentWeeklyActiveDots,
    },
  };
}

const PR_BRACKETS: Array<{ key: string; label: string; meters: number; schoolOnly?: boolean }> = [
  { key: '400m', label: '400m', meters: 400 },
  { key: '800m', label: '800m', meters: 800 },
  { key: '1600m', label: '1600m', meters: 1600, schoolOnly: true },
  { key: '1mi', label: '1 Mile', meters: 1609.344 },
  { key: '3k', label: '3K', meters: 3000 },
  { key: '3200m', label: '3200m', meters: 3200, schoolOnly: true },
  { key: '5k', label: '5K', meters: 5000 },
  { key: '4mi', label: '4 Mile', meters: 6437.376 },
  { key: '5mi', label: '5 Mile', meters: 8046.72 },
  { key: '10k', label: '10K', meters: 10000 },
  { key: '10mi', label: '10 Mile', meters: 16093.44 },
  { key: 'hm', label: 'Half', meters: 21097.5 },
  { key: '20mi', label: '20 Mile', meters: 32186.88 },
  { key: 'mar', label: 'Marathon', meters: 42195 },
  { key: '50k', label: '50K', meters: 50000 },
  { key: '50mi', label: '50 Mile', meters: 80467.2 },
  { key: '100k', label: '100K', meters: 100000 },
  { key: '100mi', label: '100 Mile', meters: 160934.4 },
];

function extractBestTimeForBracket(act: UnifiedActivity, targetMeters: number): number | null {
  // 1. Official exact race match
  if (act.officialRaceData && act.officialRaceData.fatTimeSecs > 0) {
    const evDist = act.officialRaceData.eventDistanceMeters;
    if (evDist > 0 && Math.abs(evDist - targetMeters) / targetMeters <= 0.03) {
      return act.officialRaceData.fatTimeSecs;
    }
  }
  const dist = resolveActivityDistanceMeters(act);
  const secs = resolveActivityDurationSecs(act);
  if (dist < targetMeters * 0.985 || secs <= 0) return null;

  // 2. Interpolated sliding window via distance stream when available
  const sDist = act.streams?.distance;
  const sTime = act.streams?.time;
  if (Array.isArray(sDist) && Array.isArray(sTime) && sDist.length >= 10 && sDist.length === sTime.length) {
    let best = Infinity;
    let left = 0;
    for (let right = 0; right < sDist.length; right++) {
      while (left < right && sDist[right] - sDist[left] >= targetMeters) {
        const spanD = sDist[right] - sDist[left];
        const spanT = sTime[right] - sTime[left];
        if (spanT > 10) {
          const scaled = spanT * (targetMeters / spanD);
          if (scaled < best) best = scaled;
        }
        left += 1;
      }
    }
    if (Number.isFinite(best) && best > 10) return best;
  }

  // 3. Conservative distance-scaled whole-activity fallback for near-exact race distances
  if (dist >= targetMeters * 0.985 && dist <= targetMeters * 1.18) {
    return secs * (targetMeters / dist);
  }
  return null;
}

/** Career PR & Distance-Depth Matrix separating Official FAT / Athletic.net from GPS bests, showing BOTH All-Time & 12-Mo Trailing PRs. */
export function computeCareerPrDepthMatrix(
  activities: UnifiedActivity[],
  opts?: { distanceUnit?: DistanceUnit; schoolMode?: boolean; nowMs?: number }
): CareerPrDepthRow[] {
  const schoolMode = Boolean(opts?.schoolMode);
  const runningActs = activities.filter(
    (a) => !a.quickLog?.excludeFromMetrics && a.sportCategory === 'Running'
  );
  const maxActMs = runningActs.reduce(
    (mx, a) => Math.max(mx, parseIsoUtcMs(resolveActivityIsoDate(a)) || 0),
    0
  );
  const anchorMs = opts?.nowMs && opts.nowMs > maxActMs - 365 * DAY_MS ? opts.nowMs : maxActMs || Date.now();
  const cutoff12MoIso = formatIsoFromMs(anchorMs - 365 * DAY_MS);
  const currentYearPrefix = String(new Date(anchorMs).getUTCFullYear());

  const brackets = PR_BRACKETS.filter((b) =>
    schoolMode ? true : !b.schoolOnly
  );

  const rows: CareerPrDepthRow[] = brackets.map((br) => {
    let officialFatBest: PrMarkDetail | null = null;
    let gpsInterpolatedBest: PrMarkDetail | null = null;
    let trailing12MoBest: PrMarkDetail | null = null;
    let ytdBest: PrMarkDetail | null = null;
    let lifetimeRunsAtOrAboveDistance = 0;

    for (const act of runningActs) {
      const dist = act.officialRaceData?.eventDistanceMeters
        ? act.officialRaceData.eventDistanceMeters
        : resolveActivityDistanceMeters(act);
      if (dist >= br.meters * 0.985) lifetimeRunsAtOrAboveDistance += 1;
      const tSecs = extractBestTimeForBracket(act, br.meters);
      if (!tSecs || !Number.isFinite(tSecs) || tSecs <= 10) continue;

      const isOff = isOfficialRaceActivity(act);
      const iso = resolveActivityIsoDate(act);
      const paceSecsPerKm = tSecs / (br.meters / 1000);
      const vdot = estimateVdotFromMark(br.meters, tSecs);
      const detail: PrMarkDetail = {
        activityId: act.id,
        activityName: act.officialRaceData?.meetName
          ? `${act.officialRaceData.meetName} (${act.officialRaceData.eventLabel})`
          : act.name,
        date: iso,
        timeSecs: Math.round(tSecs * 10) / 10,
        paceSecsPerKm,
        displayTime:
          act.officialRaceData?.displayFatTime &&
          Math.abs((act.officialRaceData.eventDistanceMeters || 0) - br.meters) / br.meters <= 0.03
            ? act.officialRaceData.displayFatTime
            : formatStopwatch(Math.round(tSecs)),
        sourceLabel: resolveActivitySourceTag(act),
        isOfficial: isOff,
        platform: act.officialRaceData?.platform,
        meetName: act.officialRaceData?.meetName,
        placeFinish: act.officialRaceData?.placeFinish,
        surface: act.officialRaceData?.trackType || act.subType,
        vdot,
      };

      if (isOff) {
        if (!officialFatBest || detail.timeSecs < officialFatBest.timeSecs) {
          officialFatBest = detail;
        }
      } else if (!gpsInterpolatedBest || detail.timeSecs < gpsInterpolatedBest.timeSecs) {
        gpsInterpolatedBest = detail;
      }

      if (iso >= cutoff12MoIso) {
        if (!trailing12MoBest || detail.timeSecs < trailing12MoBest.timeSecs) {
          trailing12MoBest = detail;
        }
      }
      if (iso.startsWith(currentYearPrefix)) {
        if (!ytdBest || detail.timeSecs < ytdBest.timeSecs) {
          ytdBest = detail;
        }
      }
    }

    const allTimeBest =
      officialFatBest && gpsInterpolatedBest
        ? officialFatBest.timeSecs <= gpsInterpolatedBest.timeSecs
          ? officialFatBest
          : gpsInterpolatedBest
        : officialFatBest || gpsInterpolatedBest;

    const trailing12MoDeltaSecs =
      allTimeBest && trailing12MoBest
        ? Math.max(0, Math.round(trailing12MoBest.timeSecs - allTimeBest.timeSecs))
        : null;
    const isMatchedIn12Mo = Boolean(
      allTimeBest && trailing12MoBest && trailing12MoDeltaSecs !== null && trailing12MoDeltaSecs <= 0.5
    );

    return {
      bracketKey: br.key,
      label: br.label,
      targetMeters: br.meters,
      allTimeBest,
      officialFatBest,
      gpsInterpolatedBest,
      trailing12MoBest,
      ytdBest,
      trailing12MoDeltaSecs,
      isMatchedIn12Mo,
      lifetimeRunsAtOrAboveDistance,
      effectiveVdot: allTimeBest?.vdot || 0,
      vdotDeltaVsAnchor: 0,
      estimatedDeltaSecsToAnchor: null,
      isStrongestAnchor: false,
      isRipeBreakthroughCandidate: false,
    };
  });

  // Compute strongest aerobic VDOT anchor (>= 1500m only so 400m/800m sprints never flag 5K-Marathon as Ripe)
  const populated = rows.filter((r) => r.effectiveVdot > 0 && r.targetMeters >= 1500);
  if (populated.length > 0) {
    const anchor = populated.reduce((best, cur) =>
      cur.effectiveVdot > best.effectiveVdot ? cur : best
    );
    for (const r of rows) {
      if (r.effectiveVdot <= 0) continue;
      r.vdotDeltaVsAnchor = Math.round((r.effectiveVdot - anchor.effectiveVdot) * 10) / 10;
      r.isStrongestAnchor = r.bracketKey === anchor.bracketKey;
      if (
        !r.isStrongestAnchor &&
        r.allTimeBest &&
        r.targetMeters >= 1500 &&
        r.vdotDeltaVsAnchor <= -1.2 &&
        r.targetMeters <= 16094
      ) {
        const predicted = predictSecsFromVdot(anchor.effectiveVdot, r.targetMeters);
        const gapSecs = predicted ? Math.round(r.allTimeBest.timeSecs - predicted) : 0;
        if (predicted && gapSecs >= 5 && gapSecs <= r.allTimeBest.timeSecs * 0.25) {
          r.isRipeBreakthroughCandidate = true;
          r.estimatedDeltaSecsToAnchor = gapSecs;
        }
      }
    }
  }

  return rows.filter((r) => r.allTimeBest || r.lifetimeRunsAtOrAboveDistance > 0);
}

/** Deterministic zero-fluff Career Notables + "On This Week in Past Years" flashbacks. */
export function computeCareerNotablesAndEchoes(
  activities: UnifiedActivity[],
  opts?: { distanceUnit?: DistanceUnit; targetActivityId?: string; nowMs?: number }
): { notables: CareerNotableItem[]; echoes: OnThisWeekEcho[] } {
  const unit = opts?.distanceUnit ?? 'mi';
  const runningActs = [...activities]
    .filter((a) => a.sportCategory === 'Running')
    .sort((a, b) => String(b.startDateLocal || '').localeCompare(String(a.startDateLocal || '')));
  const notables: CareerNotableItem[] = [];

  if (runningActs.length > 0) {
    const target = opts?.targetActivityId
      ? runningActs.find((a) => a.id === opts.targetActivityId) || runningActs[0]
      : runningActs[0];
    const targetDist = resolveActivityDistanceMeters(target);
    const targetPace = resolveActivityPaceSecsPerKm(target);
    const targetIso = resolveActivityIsoDate(target);

    if (isOfficialRaceActivity(target) && target.officialRaceData) {
      notables.push({
        id: `off-${target.id}`,
        kind: 'OFFICIAL',
        headline: `${target.officialRaceData.platform} · ${target.officialRaceData.displayFatTime}`,
        detail: target.officialRaceData.placeFinish
          ? `${target.officialRaceData.eventLabel} · ${target.officialRaceData.placeFinish}`
          : target.officialRaceData.eventLabel,
        activityId: target.id,
        prime: true,
      });
    }

    // Multi-year pace rank among similar distance runs
    if (targetDist >= 1500 && targetPace && targetPace > 0) {
      const similar = runningActs.filter((a) => {
        const d = resolveActivityDistanceMeters(a);
        return d >= targetDist * 0.85 && d <= targetDist * 1.15 && resolveActivityPaceSecsPerKm(a);
      });
      if (similar.length >= 4) {
        const sorted = [...similar].sort(
          (a, b) => (resolveActivityPaceSecsPerKm(a) || 9999) - (resolveActivityPaceSecsPerKm(b) || 9999)
        );
        const rank = sorted.findIndex((a) => a.id === target.id) + 1;
        if (rank > 0 && rank <= 5) {
          notables.push({
            id: `rank-${target.id}`,
            kind: 'RANK',
            headline: `#${rank} fastest of ${similar.length} similar runs`,
            detail: `${formatDistance(targetDist, unit, 1)} · ${formatPace(targetPace, unit)}`,
            activityId: target.id,
            prime: rank <= 2,
          });
        }
      }
    }

    // Distance centurion / milestone count
    const count5Mi = runningActs.filter((a) => resolveActivityDistanceMeters(a) >= 5 * MILE_M * 0.985).length;
    if (count5Mi >= 10) {
      const nextRound = Math.ceil((count5Mi + 1) / 50) * 50;
      const diff = nextRound - count5Mi;
      if (diff <= 15) {
        notables.push({
          id: `depth-5mi-${count5Mi}`,
          kind: 'MILESTONE',
          headline: `${diff} runs from ${nextRound}× 5-mi+`,
          detail: `${count5Mi} lifetime runs ≥ 5 mi`,
          prime: diff <= 5,
        });
      }
    }

    // Career efficiency callout (exclude synthetic watchless races)
    const efEligible = runningActs.filter(
      (a) =>
        !isSyntheticWatchlessRace(a) &&
        a.efficiencyFactor > 0.5 &&
        a.avgHr > 0 &&
        resolveActivityDistanceMeters(a) >= 5000
    );
    if (
      efEligible.length >= 10 &&
      !isSyntheticWatchlessRace(target) &&
      target.efficiencyFactor > 0.5 &&
      target.avgHr > 0
    ) {
      const sortedEf = [...efEligible].sort((a, b) => b.efficiencyFactor - a.efficiencyFactor);
      const idx = sortedEf.findIndex((a) => a.id === target.id);
      if (idx >= 0) {
        const pct = Math.max(1, Math.round(((idx + 1) / sortedEf.length) * 100));
        if (pct <= 15) {
          notables.push({
            id: `ef-${target.id}`,
            kind: 'EFFICIENCY',
            headline: `Top ${pct}% career EF`,
            detail: `EF ${target.efficiencyFactor.toFixed(2)} across ${sortedEf.length} runs (${targetIso})`,
            activityId: target.id,
            prime: pct <= 5,
          });
        }
      }
    }
  }

  // "On This Week in Past Years" (±3 day-of-year window, strictly prior years)
  const nowDate = new Date(opts?.nowMs || Date.now());
  const curYear = nowDate.getFullYear();
  const refYearDoy = Math.floor(
    (Date.UTC(curYear, nowDate.getMonth(), nowDate.getDate()) - Date.UTC(curYear, 0, 1)) / DAY_MS
  );
  const echoes: OnThisWeekEcho[] = [];
  const seenYear = new Set<number>();

  for (const act of runningActs) {
    const iso = resolveActivityIsoDate(act);
    if (!iso || iso.length !== 10) continue;
    const yr = Number(iso.slice(0, 4));
    if (yr >= curYear || seenYear.has(yr)) continue;
    const mo = Number(iso.slice(5, 7)) - 1;
    const da = Number(iso.slice(8, 10));
    const doy = Math.floor((Date.UTC(yr, mo, da) - Date.UTC(yr, 0, 1)) / DAY_MS);
    const yrDays = isLeapYear(yr) ? 366 : 365;
    const diff = Math.min(Math.abs(doy - refYearDoy), yrDays - Math.abs(doy - refYearDoy));
    if (diff <= 4) {
      seenYear.add(yr);
      echoes.push({
        activityId: act.id,
        year: yr,
        yearsAgo: curYear - yr,
        date: iso,
        name: act.name,
        distanceMeters: resolveActivityDistanceMeters(act),
        paceSecsPerKm: resolveActivityPaceSecsPerKm(act),
        avgHr: act.avgHr || 0,
        efficiencyFactor: act.efficiencyFactor || 0,
        elevationGainMeters: act.elevationGainMeters || 0,
        isOfficialRace: isOfficialRaceActivity(act),
        displayTime: act.officialRaceData?.displayFatTime,
      });
      if (echoes.length >= 4) break;
    }
  }

  return { notables: notables.slice(0, 4), echoes };
}

/** Editorial typographic Career Hallmarks with optional annual reset year. */
export function computeMonographHallmarks(
  activities: UnifiedActivity[],
  opts?: { distanceUnit?: DistanceUnit; annualResetYear?: number | null }
): MonographHallmark[] {
  const unit = opts?.distanceUnit ?? 'mi';
  const isMi = unit === 'mi';
  const scoped = activities
    .filter((a) => {
      if (a.sportCategory !== 'Running') return false;
      if (opts?.annualResetYear) {
        return Number(resolveActivityIsoDate(a).slice(0, 4)) === opts.annualResetYear;
      }
      return true;
    })
    .sort((a, b) => resolveActivityIsoDate(a).localeCompare(resolveActivityIsoDate(b)));

  const totalMeters = scoped.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0);
  const totalUnitVal = isMi ? totalMeters / MILE_M : totalMeters / KM_M;
  const volTarget = totalUnitVal >= 5000 ? 10000 : totalUnitVal >= 2500 ? 5000 : totalUnitVal >= 1000 ? 2500 : totalUnitVal >= 500 ? 1000 : 500;
  const totalElevFt = scoped.reduce((s, a) => s + (a.elevationGainMeters || 0), 0) * 3.28084;
  const everestTargetFt = 29032;

  let volCrossedIso: string | null = null;
  let runningVol = 0;
  let centurionCrossedIso: string | null = null;
  let running10k = 0;
  let everestCrossedIso: string | null = null;
  let runningElevFt = 0;
  let slamCrossedIso: string | null = null;
  let surfaceCrossedIso: string | null = null;

  const count10k = scoped.filter((a) => resolveActivityDistanceMeters(a) >= 10000 * 0.985).length;
  const count5mi = scoped.filter((a) => resolveActivityDistanceMeters(a) >= 5 * MILE_M * 0.985).length;
  const seasonsPresent = new Set<CompetitiveSeasonKey>();
  const surfacesPresent = new Set<string>();
  for (const a of scoped) {
    const iso = resolveActivityIsoDate(a);
    const dist = resolveActivityDistanceMeters(a);
    runningVol += isMi ? dist / MILE_M : dist / KM_M;
    if (!volCrossedIso && runningVol >= volTarget) volCrossedIso = iso;
    if (dist >= 10000 * 0.985) {
      running10k += 1;
      if (!centurionCrossedIso && running10k >= 100) centurionCrossedIso = iso;
    }
    runningElevFt += (a.elevationGainMeters || 0) * 3.28084;
    if (!everestCrossedIso && runningElevFt >= everestTargetFt) everestCrossedIso = iso;
    for (const sk of ['WINTER_INDOOR', 'SPRING_TRACK', 'SUMMER_BASE', 'FALL_XC'] as CompetitiveSeasonKey[]) {
      if (dateInCompetitiveSeason(iso, sk)) seasonsPresent.add(sk);
    }
    if (!slamCrossedIso && seasonsPresent.size >= 4) slamCrossedIso = iso;
    if (a.subType) surfacesPresent.add(a.subType);
    if (!surfaceCrossedIso && surfacesPresent.size >= 4) surfaceCrossedIso = iso;
  }

  return [
    {
      id: 'volume-club',
      category: 'VOLUME_CLUB',
      title: `${volTarget.toLocaleString()}-${isMi ? 'Mile' : 'km'} Club`,
      subtitle: `${Math.round(totalUnitVal).toLocaleString()} / ${volTarget.toLocaleString()} ${unit}`,
      currentValue: Math.round(totalUnitVal),
      targetValue: volTarget,
      unitLabel: unit,
      unlockedAtIso: volCrossedIso,
      progressPct: Math.min(100, Math.round((totalUnitVal / Math.max(1, volTarget)) * 100)),
    },
    {
      id: 'centurion-10k',
      category: 'DISTANCE_CENTURION',
      title: '100× 10K Centurion',
      subtitle: `${count10k} runs ≥ 10K · ${count5mi} ≥ 5 mi`,
      currentValue: count10k,
      targetValue: 100,
      unitLabel: 'runs',
      unlockedAtIso: centurionCrossedIso,
      progressPct: Math.min(100, Math.round((count10k / 100) * 100)),
    },
    {
      id: 'everest-vert',
      category: 'VERTICAL',
      title: 'Everest Vertical',
      subtitle: isMi
        ? `${Math.round(totalElevFt).toLocaleString()} / 29,032 ft`
        : `${Math.round(totalElevFt / 3.28084).toLocaleString()} / 8,849 m`,
      currentValue: isMi ? Math.round(totalElevFt) : Math.round(totalElevFt / 3.28084),
      targetValue: isMi ? everestTargetFt : 8849,
      unitLabel: isMi ? 'ft' : 'm',
      unlockedAtIso: everestCrossedIso,
      progressPct: Math.min(100, Math.round((totalElevFt / everestTargetFt) * 100)),
    },
    {
      id: 'four-season-slam',
      category: 'CONSISTENCY',
      title: '4-Season Slam',
      subtitle: `${seasonsPresent.size}/4 competitive seasons active`,
      currentValue: seasonsPresent.size,
      targetValue: 4,
      unitLabel: 'seasons',
      unlockedAtIso: slamCrossedIso,
      progressPct: Math.round((seasonsPresent.size / 4) * 100),
      subSlots: [
        { label: 'Win', active: seasonsPresent.has('WINTER_INDOOR') },
        { label: 'Spr', active: seasonsPresent.has('SPRING_TRACK') },
        { label: 'Sum', active: seasonsPresent.has('SUMMER_BASE') },
        { label: 'Fall', active: seasonsPresent.has('FALL_XC') },
      ],
    },
    {
      id: 'surface-slam',
      category: 'SURFACE_SEASON',
      title: 'Surface Explorer',
      subtitle: `${surfacesPresent.size} surfaces (${Array.from(surfacesPresent).slice(0, 3).join(', ') || 'Road'})`,
      currentValue: surfacesPresent.size,
      targetValue: 4,
      unitLabel: 'surfaces',
      unlockedAtIso: surfaceCrossedIso,
      progressPct: Math.min(100, Math.round((surfacesPresent.size / 4) * 100)),
    },
  ];
}
