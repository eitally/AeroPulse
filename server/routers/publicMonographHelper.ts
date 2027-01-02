import { sanitizeTelemetryForCleanRoom } from '../cleanRoomFirewall.ts';
import type {
  CraftBadgeEmblemKind,
  MonographModuleId,
  PlannedWorkoutEvent,
  PublicMonographConfig,
  PublicMonographSnapshot,
  PublicShowcaseBadge,
  RetrospectiveHighlightsSummary,
  UnifiedActivity,
} from '../../src/types.ts';

const MILE_M = 1609.344;
const MT_RAINIER_ELEV_M = 4392;
const EVEREST_ELEV_M = 8848.86;
const DAY_MS = 86_400_000;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const MAX_PUBLIC_MONOGRAPH_ACTIVITIES = 5000;
export const MAX_PUBLIC_MONOGRAPH_PLANNED_EVENTS = 450;

export const PUBLIC_MONOGRAPH_ALLOWED_MODULES: ReadonlySet<MonographModuleId> = new Set([
  'pr_chronometer',
  'track_laps',
  'territory',
  'hometown_streets',
  'official_placements',
  'plan_compliance',
  'cross_sport',
  'negative_splits',
]);

export const RESERVED_PUBLIC_HANDLES: ReadonlySet<string> = new Set([
  'admin',
  'api',
  'app',
  'athlete',
  'athletes',
  'auth',
  'brand',
  'coach',
  'demo',
  'help',
  'join',
  'login',
  'logout',
  'meet',
  'meetready',
  'merch',
  'parent',
  'privacy',
  'public',
  'root',
  'settings',
  'share',
  'signin',
  'signup',
  'support',
  'team',
  'teams',
  'terms',
  'www',
]);

export interface ClientGeoAggregateInput {
  statesVisited?: unknown;
  countriesVisited?: unknown;
  totalCitiesOrAreas?: unknown;
  uniqueStreetMiles?: unknown;
  uniqueStreetKm?: unknown;
  newRoadPct?: unknown;
  hometownLabel?: unknown;
}

export function sanitizePublicMonographHandle(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function clampStr(raw: unknown, maxLen: number): string {
  return String(raw ?? '').trim().slice(0, maxLen);
}

function clampNum(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function formatClockTime(totalSecs: number): string {
  if (!Number.isFinite(totalSecs) || totalSecs <= 0) return '—';
  const rounded = Math.round(totalSecs);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function actIsoDate(act: UnifiedActivity): string {
  return String(act.startDateLocal || '').slice(0, 10);
}

function actDistanceMeters(act: UnifiedActivity): number {
  if (act.officialRaceData?.eventDistanceMeters && act.officialRaceData.eventDistanceMeters > 0) {
    return clampNum(act.officialRaceData.eventDistanceMeters, 0, 500_000);
  }
  return clampNum(act.distanceMeters, 0, 500_000);
}

function actDurationSecs(act: UnifiedActivity): number {
  if (act.officialRaceData?.fatTimeSecs && act.officialRaceData.fatTimeSecs > 0) {
    return clampNum(act.officialRaceData.fatTimeSecs, 0, 200_000);
  }
  return clampNum(act.movingTimeSecs, 0, 200_000);
}

function isOfficialFat(act: UnifiedActivity): boolean {
  if (act.officialRaceData?.timingMethod === 'HAND') return false;
  if (act.officialRaceData?.platform === 'MeetReady Stopwatch') return false;
  return Boolean(act.officialRaceData && act.officialRaceData.fatTimeSecs > 0);
}

function parseIsoMs(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return NaN;
  return Date.UTC(y, m - 1, d, 12, 0, 0);
}

function weekStartIsoFromMs(ms: number): string {
  const dt = new Date(ms);
  const dow = (dt.getUTCDay() + 6) % 7;
  return new Date(ms - dow * DAY_MS).toISOString().slice(0, 10);
}

const PR_BRACKETS: Array<{ key: string; label: string; meters: number }> = [
  { key: '800m', label: '800m', meters: 800 },
  { key: '1600m', label: '1600m', meters: 1600 },
  { key: 'mile', label: 'Mile', meters: 1609.344 },
  { key: '5k', label: '5K', meters: 5000 },
  { key: '10k', label: '10K', meters: 10000 },
  { key: 'half', label: 'Half Marathon', meters: 21097.5 },
  { key: 'marathon', label: 'Marathon', meters: 42195 },
];

export interface PublicMonographStoredRecord {
  ownerVaultKey: string;
  ownerUserId?: string;
  snapshot: PublicMonographSnapshot;
}

/**
 * Pure O(N) server-side Clean-Room snapshot compiler for `/athlete/:handle`.
 * - Strips 100% of Strava-origin activities, segments, and body-weight fields via `cleanRoomFirewall.ts`.
 * - Drops ALL incoming GPS coordinates/polylines (`routeLatLngs`, `startLatLng`, `streams`).
 * - Accepts pre-aggregated coarse `geoAggregate` (state/country codes + rounded street miles only).
 * - Projects ONLY enabled modules into the persisted & served snapshot (zero disabled-module JSON leakage).
 * - Omits internal `activityId` and free-form `act.name` fallbacks from public placement rows.
 */
const ALLOWED_BADGE_EMBLEMS: ReadonlySet<string> = new Set([
  'SUN_RISE',
  'CHEVRON_DOWN',
  'BARS_ASCEND',
  'RAIN_HATCH',
  'OVAL_RING',
  'COMEBACK_LINE',
  'FOUR_QUAD',
  'COMPASS_GRID',
  'SPLIT_DOTS',
  'MOUNTAIN_PEAK',
  'CLOCK_DIAL',
  'STAR_MARK',
  'SHOES_STEP',
  'WAVE_POOL',
  'IRON_BAR',
  'TROPHY_PR',
  'BOLT_PEAK',
]);

export function sanitizePublicShowcaseBadges(raw: unknown): PublicShowcaseBadge[] {
  if (!Array.isArray(raw)) return [];
  const out: PublicShowcaseBadge[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = String(obj.id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
    if (!id || seen.has(id)) continue;
    const title = String(obj.title || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 48);
    if (!title) continue;
    const rawTier = Number(obj.tier);
    const tierNum = Number.isFinite(rawTier) ? Math.min(5, Math.max(1, Math.round(rawTier))) : 1;
    const tier = tierNum as 1 | 2 | 3 | 4 | 5;
    const tierLabel = String(obj.tierLabel || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 20) || 'Base';
    const emblemRaw = String(obj.emblem || '').trim().toUpperCase();
    const emblem: CraftBadgeEmblemKind = ALLOWED_BADGE_EMBLEMS.has(emblemRaw)
      ? (emblemRaw as CraftBadgeEmblemKind)
      : 'STAR_MARK';
    const accentRaw = String(obj.accentHex || '').trim();
    const accentHex = /^#[0-9a-fA-F]{6}$/.test(accentRaw) ? accentRaw : '#B83A24';
    const evidenceSummary = String(obj.evidenceSummary || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 80);
    seen.add(id);
    out.push({ id, title, tier, tierLabel, emblem, accentHex, evidenceSummary });
    if (out.length >= 4) break;
  }
  return out;
}

export function buildCleanRoomPublicMonographSnapshot(params: {
  rawActivities: unknown[];
  plannedEvents: PlannedWorkoutEvent[];
  config: PublicMonographConfig;
  geoAggregate?: ClientGeoAggregateInput | null;
  featuredBadges?: unknown;
  nowIso?: string;
  cleanRoomProvenance?: 'CLIENT_FILTERED_FIRST_PARTY' | 'SERVER_VERIFIED_FIRST_PARTY';
}): PublicMonographSnapshot {
  const safeInput = (Array.isArray(params.rawActivities) ? params.rawActivities : [])
    .slice(0, MAX_PUBLIC_MONOGRAPH_ACTIVITIES)
    .map((item) => {
      if (!item || typeof item !== 'object') return item;
      const obj = { ...(item as Record<string, unknown>) };
      // Never retain or process raw GPS polylines or coordinate arrays on server
      delete obj.routeLatLngs;
      delete obj.startLatLng;
      delete obj.endLatLng;
      delete obj.streams;
      delete obj.segmentEfforts;
      return obj;
    });

  const cleanResult = sanitizeTelemetryForCleanRoom(
    { activities: safeInput },
    { requireFirstPartyProvenance: true, forceZeroWeight: true }
  );
  const firstPartyActs = (cleanResult.activities as UnifiedActivity[]) || [];
  const stravaRecordsExcluded = cleanResult.stravaRecordsFiltered || 0;

  const enabledSet = new Set(
    params.config.enabledModules.filter((m) => PUBLIC_MONOGRAPH_ALLOWED_MODULES.has(m))
  );
  const safeEnabledModules = Array.from(enabledSet);

  const runningEntries = firstPartyActs
    .filter((a) => a && a.sportCategory === 'Running' && /^\d{4}-\d{2}-\d{2}/.test(actIsoDate(a)))
    .map((act) => {
      const iso = actIsoDate(act);
      const ms = parseIsoMs(iso);
      return {
        act,
        iso,
        ms,
        year: Number(iso.slice(0, 4)),
        monthIdx: Math.max(0, Math.min(11, Number(iso.slice(5, 7)) - 1)),
        dist: actDistanceMeters(act),
        dur: actDurationSecs(act),
      };
    })
    .filter((e) => Number.isFinite(e.ms))
    .sort((a, b) => a.ms - b.ms);

  const todayIso = (params.nowIso || new Date().toISOString()).slice(0, 10);
  const anchorMs = parseIsoMs(todayIso);
  const cutoff12MoIso = new Date(anchorMs - 365 * DAY_MS).toISOString().slice(0, 10);

  let totalDistanceMeters = 0;
  let totalDurationSecs = 0;
  const byYear = new Map<number, { dist: number; dur: number; count: number }>();
  const dayTotals = new Map<string, number>();
  const weekDaysActive = new Map<string, Set<string>>();

  // Single-pass PR bracket accumulators
  const prAcc = PR_BRACKETS.map(() => ({
    allBest: null as { secs: number; iso: string; src: string; display: string } | null,
    trailBest: null as { secs: number } | null,
    runsAtOrAbove: 0,
  }));

  for (const e of runningEntries) {
    totalDistanceMeters += e.dist;
    totalDurationSecs += e.dur;
    dayTotals.set(e.iso, (dayTotals.get(e.iso) || 0) + e.dist);
    const prev = byYear.get(e.year) || { dist: 0, dur: 0, count: 0 };
    prev.dist += e.dist;
    prev.dur += e.dur;
    prev.count += 1;
    byYear.set(e.year, prev);

    const wk = weekStartIsoFromMs(e.ms);
    const set = weekDaysActive.get(wk) || new Set<string>();
    set.add(e.iso);
    weekDaysActive.set(wk, set);

    if (enabledSet.has('pr_chronometer')) {
      for (let bi = 0; bi < PR_BRACKETS.length; bi++) {
        const br = PR_BRACKETS[bi];
        const acc = prAcc[bi];
        if (e.dist >= br.meters * 0.98) acc.runsAtOrAbove += 1;
        if (e.dist >= br.meters * 0.98 && e.dist <= br.meters * 1.05 && e.dur > 0) {
          const scaledSecs = e.dur * (br.meters / e.dist);
          const isOff = isOfficialFat(e.act);
          const src = isOff
            ? clampStr(e.act.officialRaceData?.platform || 'Official FAT', 32)
            : clampStr((e.act.sourceBadges && e.act.sourceBadges[0]) || 'First-Party', 32);
          const display =
            isOff && e.act.officialRaceData?.displayFatTime
              ? clampStr(e.act.officialRaceData.displayFatTime, 24)
              : formatClockTime(scaledSecs);
          if (!acc.allBest || scaledSecs < acc.allBest.secs) {
            acc.allBest = { secs: scaledSecs, iso: e.iso, src, display };
          }
          if (e.iso >= cutoff12MoIso && (!acc.trailBest || scaledSecs < acc.trailBest.secs)) {
            acc.trailBest = { secs: scaledSecs };
          }
        }
      }
    }
  }

  const availableYears = Array.from(byYear.keys()).sort((a, b) => b - a);
  const yearlySummaries = availableYears.map((yr) => {
    const y = byYear.get(yr)!;
    return {
      year: yr,
      distanceMeters: Math.round(y.dist),
      avgPaceSecsPerKm:
        y.dist > 0 && y.dur > 0 ? Math.round((y.dur / (y.dist / 1000)) * 10) / 10 : null,
      runCount: y.count,
    };
  });

  // Active weekly consistency streak anchored to nowIso (current or prior calendar week)
  const latestEntryMs = runningEntries.length > 0 ? runningEntries[runningEntries.length - 1].ms : 0;
  const curWkIso = weekStartIsoFromMs(anchorMs);
  const prevWkIso = weekStartIsoFromMs(anchorMs - 7 * DAY_MS);
  const latestWkIso = latestEntryMs ? weekStartIsoFromMs(latestEntryMs) : '';
  let activeWeeklyStreak = 0;
  if (latestWkIso === curWkIso || latestWkIso === prevWkIso) {
    let cursorMs = latestWkIso === curWkIso && (weekDaysActive.get(curWkIso)?.size || 0) < 3
      ? parseIsoMs(prevWkIso)
      : parseIsoMs(latestWkIso);
    for (let i = 0; i < 200; i++) {
      const iso = new Date(cursorMs).toISOString().slice(0, 10);
      if ((weekDaysActive.get(iso)?.size || 0) >= 3) {
        activeWeeklyStreak += 1;
        cursorMs -= 7 * DAY_MS;
      } else {
        break;
      }
    }
  }

  // O(N) prefix-sum rolling 365-day series (up to 52 weekly samples)
  const trailing365Series: Array<{ date: string; valueMeters: number }> = [];
  if (runningEntries.length > 0) {
    const n = runningEntries.length;
    const prefix = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + runningEntries[i].dist;

    const endMs = runningEntries[n - 1].ms;
    let hi = 0;
    let lo = 0;
    for (let w = 51; w >= 0; w--) {
      const pointMs = endMs - w * 7 * DAY_MS;
      const startMs = pointMs - 365 * DAY_MS;
      while (hi < n && runningEntries[hi].ms <= pointMs) hi += 1;
      while (lo < n && runningEntries[lo].ms <= startMs) lo += 1;
      trailing365Series.push({
        date: new Date(pointMs).toISOString().slice(0, 10),
        valueMeters: Math.round(prefix[hi] - prefix[lo]),
      });
    }
  }

  // Single-pass mosaic builder (up to 6 most recent years, pre-parsed timestamps)
  const mosaicByYear = new Map<number, Map<number, { dist: number; count: number; off: boolean; startIso: string }>>();
  const recentYearSet = new Set(availableYears.slice(0, 6));
  for (const e of runningEntries) {
    if (!recentYearSet.has(e.year)) continue;
    const jan1 = Date.UTC(e.year, 0, 1);
    const wkIdx = Math.min(51, Math.max(0, Math.floor((e.ms - jan1) / (7 * DAY_MS))));
    let wkMap = mosaicByYear.get(e.year);
    if (!wkMap) {
      wkMap = new Map();
      mosaicByYear.set(e.year, wkMap);
    }
    const cur = wkMap.get(wkIdx) || { dist: 0, count: 0, off: false, startIso: e.iso };
    cur.dist += e.dist;
    cur.count += 1;
    if (isOfficialFat(e.act)) cur.off = true;
    wkMap.set(wkIdx, cur);
  }
  const mosaicYears = availableYears.slice(0, 6).map((yr) => {
    const wkMap = mosaicByYear.get(yr) || new Map();
    const maxWkDist = Math.max(1, ...Array.from(wkMap.values()).map((v) => v.dist));
    const cells = Array.from({ length: 52 }, (_, weekIndex) => {
      const cur = wkMap.get(weekIndex);
      const dist = cur?.dist || 0;
      const frac = dist / maxWkDist;
      const tier: 0 | 1 | 2 | 3 | 4 =
        dist <= 0 ? 0 : frac >= 0.78 ? 4 : frac >= 0.52 ? 3 : frac >= 0.25 ? 2 : 1;
      const startDateIso =
        cur?.startIso ||
        new Date(Date.UTC(yr, 0, 1) + weekIndex * 7 * DAY_MS).toISOString().slice(0, 10);
      return {
        weekIndex,
        tier,
        hasOfficialRace: Boolean(cur?.off),
        distanceMeters: Math.round(dist),
        sessionCount: cur?.count || 0,
        startDateIso,
      };
    });
    return { year: yr, cells };
  });

  const prMatrix: PublicMonographSnapshot['prMatrix'] = [];
  if (enabledSet.has('pr_chronometer')) {
    for (let bi = 0; bi < PR_BRACKETS.length; bi++) {
      const br = PR_BRACKETS[bi];
      const acc = prAcc[bi];
      if (acc.allBest || acc.runsAtOrAbove > 0) {
        const deltaSecs =
          acc.allBest && acc.trailBest
            ? Math.max(0, Math.round(acc.trailBest.secs - acc.allBest.secs))
            : null;
        prMatrix.push({
          bracketKey: br.key,
          label: br.label,
          allTimeDisplay: acc.allBest?.display || null,
          allTimeDate: acc.allBest?.iso || null,
          allTimeSource: acc.allBest?.src || null,
          trailing12MoDisplay: acc.trailBest ? formatClockTime(acc.trailBest.secs) : null,
          trailing12MoDeltaSecs: deltaSecs,
          isMatchedIn12Mo: deltaSecs !== null && deltaSecs <= 1,
          lifetimeRunsAtOrAboveDistance: acc.runsAtOrAbove,
        });
      }
    }
  }

  // Highlights strictly gated to enabledModules (zero disabled module data persisted or returned!)
  const latestYr = availableYears[0] || Number(todayIso.slice(0, 4));
  const monthlyLaps = Array.from({ length: 12 }, (_, monthIdx) => ({
    monthIdx,
    label: MONTH_SHORT[monthIdx],
    laps: 0,
  }));
  let ytdOvalMeters = 0;
  let lifetimeLaps400m = 0;
  if (enabledSet.has('track_laps')) {
    for (const e of runningEntries) {
      const isTrack =
        e.act.subType === 'Track' ||
        Boolean(e.act.stopwatchFusionMeta) ||
        Boolean(e.act.officialRaceData?.trackType);
      if (!isTrack) continue;
      const l = Math.round(e.dist / 400);
      lifetimeLaps400m += l;
      if (e.year === latestYr) {
        monthlyLaps[e.monthIdx].laps += l;
        ytdOvalMeters += e.dist;
      }
    }
  }
  const peakMo = monthlyLaps.reduce((best, cur) => (cur.laps > best.laps ? cur : best), monthlyLaps[0]);

  const geo = params.geoAggregate;
  const statesVisited = enabledSet.has('territory') && Array.isArray(geo?.statesVisited)
    ? Array.from(new Set(geo.statesVisited.map((s) => clampStr(s, 8).toUpperCase()).filter((s) => /^[A-Z]{2,3}$/.test(s)))).slice(0, 55).sort()
    : [];
  const countriesVisited = enabledSet.has('territory') && Array.isArray(geo?.countriesVisited)
    ? Array.from(new Set(geo.countriesVisited.map((c) => clampStr(c, 4).toUpperCase()).filter((c) => /^[A-Z]{2,3}$/.test(c)))).slice(0, 80).sort()
    : [];

  let wins = 0;
  let podiums = 0;
  let totalRaces = 0;
  let placementRows: RetrospectiveHighlightsSummary['officialPlacements']['rows'] = [];
  if (enabledSet.has('official_placements')) {
    const offEntries = runningEntries.filter((e) => isOfficialFat(e.act) && e.act.officialRaceData);
    totalRaces = offEntries.length;
    for (const e of offEntries) {
      const place = clampStr(e.act.officialRaceData!.placeFinish || 'Finished', 40);
      if (/\b1st\b|\bwinner\b|^1\s*\//i.test(place)) wins += 1;
      if (/\b(?:1st|2nd|3rd)\b|^[123]\s*\//i.test(place)) podiums += 1;
    }
    placementRows = offEntries.slice(-8).reverse().map((e, idx) => {
      const off = e.act.officialRaceData!;
      const evLbl = clampStr(off.eventLabel || 'Official Race', 40);
      const meet = off.meetName ? clampStr(off.meetName, 60) : '';
      return {
        activityId: `off-${idx}`,
        eventName: meet ? `${meet} (${evLbl})` : evLbl,
        date: e.iso,
        displayTime: clampStr(off.displayFatTime || '', 24),
        placeFinish: clampStr(off.placeFinish || 'Finished', 40),
        sourceLabel: clampStr(off.platform || 'Official FAT', 32),
      };
    });
  }

  let compliancePct: number | null = null;
  let completedCount = 0;
  let plannedCount = 0;
  if (enabledSet.has('plan_compliance')) {
    const planned = (Array.isArray(params.plannedEvents) ? params.plannedEvents : [])
      .slice(0, MAX_PUBLIC_MONOGRAPH_PLANNED_EVENTS)
      .filter((e) => e && (!e.sportCategory || e.sportCategory === 'Running'));
    const pastPlanned = planned.filter((e) => String(e.date || '').slice(0, 10) <= todayIso);
    plannedCount = pastPlanned.length;
    completedCount = pastPlanned.filter((e) => dayTotals.has(String(e.date || '').slice(0, 10))).length;
    compliancePct = plannedCount > 0 ? Math.round((completedCount / plannedCount) * 100) : null;
  }

  let negativeSplitPct: number | null = null;
  let negativeSplitSampleCount = 0;
  if (enabledSet.has('negative_splits')) {
    const negCands = runningEntries.filter(
      (e) =>
        e.dist >= 5 * MILE_M * 0.95 &&
        !isOfficialFat(e.act) &&
        e.act.firstHalfEf > 0.3 &&
        e.act.secondHalfEf > 0.3
    );
    negativeSplitSampleCount = negCands.length;
    const negWins = negCands.filter((e) => e.act.secondHalfEf >= e.act.firstHalfEf).length;
    negativeSplitPct = negCands.length >= 3 ? Math.round((negWins / negCands.length) * 100) : null;
  }

  let crossSport: RetrospectiveHighlightsSummary['crossSport'] = {
    cyclingMeters: 0,
    cyclingRides: 0,
    cyclingLongRides: 0,
    cyclingFtpWatts: 0,
    swimmingMeters: 0,
    swimSessions: 0,
    swimCssSecsPer100m: 0,
    strengthSessions: 0,
    strengthPrs: {},
    hikingMeters: 0,
    hikingElevGainMeters: 0,
    rainierEquivalents: 0,
  };
  if (enabledSet.has('cross_sport')) {
    const cycling = firstPartyActs.filter((a) => a.sportCategory === 'Cycling');
    const swimming = firstPartyActs.filter((a) => a.sportCategory === 'Swimming');
    const strength = firstPartyActs.filter((a) => a.sportCategory === 'Strength');
    const hiking = firstPartyActs.filter((a) => a.subType === 'Hiking');
    const hikingElev = hiking.reduce((s, a) => s + clampNum(a.elevationGainMeters, 0, 20_000), 0);
    crossSport = {
      cyclingMeters: Math.round(cycling.reduce((s, a) => s + actDistanceMeters(a), 0)),
      cyclingRides: cycling.length,
      cyclingLongRides: cycling.filter((a) => actDistanceMeters(a) >= 40 * MILE_M * 0.98).length,
      cyclingFtpWatts: 0,
      swimmingMeters: Math.round(swimming.reduce((s, a) => s + actDistanceMeters(a), 0)),
      swimSessions: swimming.length,
      swimCssSecsPer100m: 0,
      strengthSessions: strength.length,
      strengthPrs: {},
      hikingMeters: Math.round(hiking.reduce((s, a) => s + actDistanceMeters(a), 0)),
      hikingElevGainMeters: Math.round(hikingElev),
      rainierEquivalents: Math.round((hikingElev / MT_RAINIER_ELEV_M) * 10) / 10,
    };
  }

  const annualElev = runningEntries
    .filter((e) => e.year === latestYr)
    .reduce((s, e) => s + clampNum(e.act.elevationGainMeters, 0, 20_000), 0);

  const highlights: Omit<RetrospectiveHighlightsSummary, 'localStravaSegments'> & {
    localStravaSegments: null;
  } = {
    trackLaps: {
      ytdLaps400m: monthlyLaps.reduce((s, x) => s + x.laps, 0),
      lifetimeLaps400m,
      ytdOvalMeters,
      monthlyLaps,
      peakMonthLabel: peakMo && peakMo.laps > 0 ? peakMo.label : null,
      peakMonthLaps: peakMo?.laps || 0,
    },
    territory: {
      statesVisited,
      countriesVisited,
      totalCitiesOrAreas: enabledSet.has('territory') ? Math.round(clampNum(geo?.totalCitiesOrAreas, 0, 5000)) : 0,
    },
    hometownStreets: {
      uniqueStreetMiles: enabledSet.has('hometown_streets')
        ? Math.round(clampNum(geo?.uniqueStreetMiles, 0, 50_000) * 10) / 10
        : 0,
      uniqueStreetKm: enabledSet.has('hometown_streets')
        ? Math.round(clampNum(geo?.uniqueStreetKm, 0, 80_000) * 10) / 10
        : 0,
      newRoadPct: enabledSet.has('hometown_streets')
        ? Math.round(clampNum(geo?.newRoadPct, 0, 100))
        : 0,
      hometownLabel: enabledSet.has('hometown_streets')
        ? clampStr(geo?.hometownLabel || 'Hometown', 40)
        : 'Hometown',
    },
    localStravaSegments: null,
    officialPlacements: {
      totalRaces,
      wins,
      podiums,
      rows: placementRows,
    },
    planCompliance: {
      compliancePct,
      completedCount,
      plannedCount,
      keyWorkoutPct: null,
    },
    crossSport,
    negativeSplitPct,
    negativeSplitSampleCount,
    weatherExtremes: {
      minTempF: null,
      maxTempF: null,
      peakEfficiencyBandLabel: null,
    },
    elevationEquivalents: {
      annualElevGainMeters: Math.round(annualElev),
      rainierMultiples: Math.round((annualElev / MT_RAINIER_ELEV_M) * 10) / 10,
      everestPct: Math.min(999, Math.round((annualElev / EVEREST_ELEV_M) * 100)),
    },
  };

  const featuredBadges = sanitizePublicShowcaseBadges(params.featuredBadges);

  return {
    config: {
      ...params.config,
      enabledModules: safeEnabledModules,
    },
    cleanRoomVerified: true,
    cleanRoomProvenance: params.cleanRoomProvenance || 'CLIENT_FILTERED_FIRST_PARTY',
    firstPartyActivityCount: firstPartyActs.length,
    stravaRecordsExcluded,
    totalDistanceMeters: Math.round(totalDistanceMeters),
    avgPaceSecsPerKm:
      totalDistanceMeters > 0 && totalDurationSecs > 0
        ? Math.round((totalDurationSecs / (totalDistanceMeters / 1000)) * 10) / 10
        : null,
    activeWeeklyStreak,
    trailing365Series,
    mosaicYears,
    prMatrix,
    highlights,
    ...(featuredBadges.length > 0 ? { featuredBadges } : {}),
    availableYears,
    yearlySummaries,
    sportCategory: 'Running',
  };
}
