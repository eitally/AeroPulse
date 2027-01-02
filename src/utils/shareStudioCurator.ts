import type {
  AthleteProfile,
  CareerPrDepthRow,
  CuratedHighlightPill,
  CuratedPrLine,
  CuratedShareSummary,
  CuratedWeeklyCell,
  DistanceUnit,
  MonographModuleId,
  PlannedWorkoutEvent,
  ShareStudioPeriodPreset,
  StoryDeckCardId,
  UnifiedActivity,
} from '../types';
import {
  computeCareerPrDepthMatrix,
  computeCareerWeeklyMosaic,
  computeHabitAndCircadianProfile,
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
  resolveActivityIsoDate,
} from '../physiology/retrospectiveEngine';
import { computeRetrospectiveHighlights } from '../physiology/retrospectiveHighlightsEngine';
import { formatDistance, formatPace } from './formatters';
import { exportOrShareNativeFile, isNativeCapacitorApp } from './nativeMobileBridge';

export const MEETREADY_INSTAGRAM_HANDLE = '@meetready.app';
export const MEETREADY_INSTAGRAM_URL = 'https://www.instagram.com/meetready.app/';

const MILE_M = 1609.344;
const MT_RAINIER_ELEV_M = 4392;
const DAY_MS = 86_400_000;

function plural(n: number, singular: string, pluralForm: string): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

function decodeEncodedPolyline(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const len = encoded.length;
  while (index < len) {
    let shift = 0;
    let result = 0;
    let b = 0;
    do {
      if (index >= len) return coords;
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      if (index >= len) return coords;
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    coords.push([lat / 1e5, lng / 1e5]);
  }
  return coords;
}

function decimatePolyline(pts: [number, number][], maxPts = 110): [number, number][] {
  const clean = pts.filter(
    (p): p is [number, number] =>
      Array.isArray(p) &&
      p.length >= 2 &&
      Number.isFinite(p[0]) &&
      Number.isFinite(p[1]) &&
      Math.abs(p[0]) <= 90 &&
      Math.abs(p[1]) <= 180 &&
      !(Math.abs(p[0]) < 0.001 && Math.abs(p[1]) < 0.001)
  );
  if (clean.length <= maxPts) return clean;
  const out: [number, number][] = [];
  const step = (clean.length - 1) / (maxPts - 1);
  for (let i = 0; i < maxPts; i++) {
    out.push(clean[Math.round(i * step)]);
  }
  return out;
}

export function extractPolylinesFromActivities(
  activities: UnifiedActivity[],
  maxPolylines = 260
): [number, number][][] {
  const sorted = [...activities].sort((a, b) =>
    (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
  );
  const out: [number, number][][] = [];
  for (const act of sorted) {
    if (out.length >= maxPolylines) break;
    let raw: [number, number][] | null = null;
    if (Array.isArray(act.routeLatLngs) && act.routeLatLngs.length >= 2) {
      raw = act.routeLatLngs;
    } else if (typeof act.summaryPolyline === 'string' && act.summaryPolyline.length >= 6) {
      raw = decodeEncodedPolyline(act.summaryPolyline);
    } else if (Array.isArray(act.streams?.latlng) && act.streams.latlng.length >= 2) {
      raw = act.streams.latlng;
    }
    if (!raw || raw.length < 2) continue;
    const dec = decimatePolyline(raw, 110);
    if (dec.length >= 2) out.push(dec);
  }
  return out;
}

function parseIsoDayMs(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return NaN;
  return Date.UTC(y, m - 1, d, 12, 0, 0);
}

export function filterActivitiesForSharePeriod(
  allActivities: UnifiedActivity[],
  scopedActivities: UnifiedActivity[] | undefined,
  preset: ShareStudioPeriodPreset,
  scopeLabel?: string
): { activities: UnifiedActivity[]; periodLabel: string; periodShortTag: string } {
  if (preset === 'CURRENT_SCOPE') {
    const list =
      Array.isArray(scopedActivities) && scopedActivities.length > 0
        ? scopedActivities
        : allActivities;
    const cleanScope = (scopeLabel || '').trim();
    const label = cleanScope || 'CURRENT VIEW';
    const shortTag = label.length <= 16 ? label.toUpperCase() : 'CURRENT';
    return { activities: list, periodLabel: label, periodShortTag: shortTag };
  }

  if (preset === 'ALL_TIME') {
    return { activities: allActivities, periodLabel: 'All Time', periodShortTag: 'ALL TIME' };
  }

  const latestIso = allActivities.reduce((best, a) => {
    const iso = resolveActivityIsoDate(a);
    return iso > best ? iso : best;
  }, '');
  const anchorIso = latestIso || new Date().toISOString().slice(0, 10);
  const anchorYear = Number(anchorIso.slice(0, 4)) || new Date().getFullYear();

  if (preset === 'YTD') {
    const list = allActivities.filter((a) => resolveActivityIsoDate(a).startsWith(String(anchorYear)));
    return {
      activities: list.length > 0 ? list : allActivities,
      periodLabel: String(anchorYear),
      periodShortTag: String(anchorYear),
    };
  }

  const days = preset === 'LAST_90D' ? 90 : 30;
  const anchorMs = parseIsoDayMs(anchorIso);
  const list = allActivities.filter((a) => {
    const ms = parseIsoDayMs(resolveActivityIsoDate(a));
    return Number.isFinite(ms) && anchorMs - ms >= 0 && anchorMs - ms <= days * DAY_MS;
  });
  return {
    activities: list.length > 0 ? list : allActivities,
    periodLabel: `Last ${days} Days`,
    periodShortTag: `LAST ${days}D`,
  };
}

function formatLiftPrShort(lbs: number | undefined, unit: DistanceUnit): string | null {
  if (!lbs || lbs <= 0) return null;
  if (unit === 'km') return `${Math.round(lbs * 0.453592)} KG DL`;
  return `${Math.round(lbs)} LB DL`;
}

function buildElevationProfile32(activities: UnifiedActivity[]): number[] {
  const ordered = [...activities]
    .filter((a) => Number.isFinite(resolveActivityDistanceMeters(a)))
    .sort((a, b) => resolveActivityIsoDate(a).localeCompare(resolveActivityIsoDate(b)));
  if (ordered.length === 0) return Array(32).fill(0.18);
  const useElev = ordered.some((a) => Number(a.elevationGainMeters || 0) > 10);
  const buckets = Array(32).fill(0);
  for (let i = 0; i < ordered.length; i++) {
    const b = Math.min(31, Math.floor((i / Math.max(1, ordered.length)) * 32));
    const val = useElev
      ? Math.max(0, Number(ordered[i].elevationGainMeters || 0))
      : Math.max(0, resolveActivityDistanceMeters(ordered[i]));
    buckets[b] += val;
  }
  const maxVal = Math.max(1, ...buckets);
  return buckets.map((v) => Math.max(0.06, Math.min(1, v / maxVal)));
}

function parseStartHour(iso: string): number | null {
  const match = String(iso || '').match(/T(\d{2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  return Number.isFinite(h) && h >= 0 && h <= 23 ? h : null;
}

const CANONICAL_PR_ORDER = ['mile', '1600m', '5k', '10k', 'half', 'marathon', '800m', '3k'];

function selectTopPrLines(prRows: CareerPrDepthRow[]): CuratedPrLine[] {
  const withMarks = prRows.filter(
    (r) =>
      r.allTimeBest &&
      r.allTimeBest.displayTime &&
      (r.targetMeters >= 1000 || r.allTimeBest.isOfficial)
  );
  if (withMarks.length === 0) return [];
  const ranked = [...withMarks].sort((a, b) => {
    const idxA = CANONICAL_PR_ORDER.indexOf(a.bracketKey);
    const idxB = CANONICAL_PR_ORDER.indexOf(b.bracketKey);
    const orderA = idxA === -1 ? 99 : idxA;
    const orderB = idxB === -1 ? 99 : idxB;
    if (orderA !== orderB) return orderA - orderB;
    return a.targetMeters - b.targetMeters;
  });

  // Prioritize official FAT or 12-mo PR when choosing hero order
  const lines: CuratedPrLine[] = ranked.slice(0, 4).map((r) => {
    const best = r.allTimeBest!;
    const isOfficialFat = Boolean(best.isOfficial && best.sourceLabel.toUpperCase().includes('FAT'));
    const deltaLabel = isOfficialFat
      ? 'OFFICIAL FAT'
      : r.isMatchedIn12Mo
        ? '12-MO PR'
        : r.trailing12MoDeltaSecs !== null && r.trailing12MoDeltaSecs > 0
          ? `${r.trailing12MoDeltaSecs}s off PR`
          : null;
    return {
      label: r.label.toUpperCase(),
      displayTime: best.displayTime,
      isOfficialFat,
      is12MoPr: r.isMatchedIn12Mo,
      deltaLabel,
      sourceLabel: best.sourceLabel,
    };
  });
  return lines;
}

export interface BuildCuratedShareSummaryParams {
  athleteName: string;
  locationLabel?: string;
  allActivities: UnifiedActivity[];
  periodActivities: UnifiedActivity[];
  periodLabel: string;
  periodShortTag: string;
  plannedEvents?: PlannedWorkoutEvent[];
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  prRows?: CareerPrDepthRow[];
  enabledModules?: MonographModuleId[];
}

export function buildCuratedShareSummary(params: BuildCuratedShareSummaryParams): CuratedShareSummary {
  const {
    athleteName,
    locationLabel = '',
    allActivities,
    periodActivities,
    periodLabel,
    periodShortTag,
    plannedEvents = [],
    athleteProfile = null,
    distanceUnit,
    enabledModules,
  } = params;

  const isModEnabled = (m: MonographModuleId) =>
    !enabledModules || enabledModules.includes(m);

  const periodRuns = periodActivities.filter((a) => a.sportCategory === 'Running');
  const activePool = periodRuns.length > 0 ? periodRuns : periodActivities;
  const allRuns = allActivities.filter((a) => a.sportCategory === 'Running');
  const careerPool = allRuns.length > 0 ? allRuns : allActivities;

  const unitFactor = distanceUnit === 'km' ? 1000 : MILE_M;
  const totalDistanceMeters = activePool.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0);
  const careerDistanceMeters = careerPool.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0);
  const totalDurSecs = activePool.reduce((s, a) => s + resolveActivityDurationSecs(a), 0);
  const elevGainMeters = activePool.reduce(
    (s, a) => s + Math.max(0, Number(a.elevationGainMeters || 0)),
    0
  );
  const rainierMultiples = Math.round((elevGainMeters / MT_RAINIER_ELEV_M) * 10) / 10;

  const rawDist = totalDistanceMeters / unitFactor;
  const displayDistanceNumber =
    rawDist >= 100
      ? Math.round(rawDist).toLocaleString()
      : rawDist > 0
        ? rawDist.toFixed(1)
        : '0';

  const elevGainDisplay =
    elevGainMeters >= 100
      ? distanceUnit === 'km'
        ? `+${Math.round(elevGainMeters).toLocaleString()} M`
        : `+${Math.round(elevGainMeters * 3.28084).toLocaleString()} FT`
      : null;

  const avgPaceLabel =
    totalDistanceMeters > 0 && totalDurSecs > 0
      ? formatPace(totalDurSecs / (totalDistanceMeters / 1000), distanceUnit)
      : '—';

  const uniqueDates = new Set<string>();
  for (const a of activePool) {
    const iso = resolveActivityIsoDate(a);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) uniqueDates.add(iso);
  }
  const activeDaysCount = uniqueDates.size;

  const prRows = params.prRows ?? computeCareerPrDepthMatrix(careerPool, { distanceUnit });
  const habit = computeHabitAndCircadianProfile(careerPool, {
    sport: periodRuns.length > 0 ? 'Running' : 'ALL',
    distanceUnit,
  });
  const highlights = computeRetrospectiveHighlights(periodActivities, {
    plannedEvents,
    athleteProfile,
    distanceUnit,
    includeStravaSegments: true,
  });

  const activeWeeklyStreak = habit.streaks.activeWeeklyConsistencyStreak;
  const longestWeeklyStreak = habit.streaks.longestWeeklyConsistencyStreak;
  const streakForDisplay =
    activeWeeklyStreak >= 2 ? activeWeeklyStreak : longestWeeklyStreak >= 2 ? longestWeeklyStreak : 0;

  // 12-month volume distribution
  const latestYr = activePool.reduce(
    (mx, a) => Math.max(mx, Number(resolveActivityIsoDate(a).slice(0, 4)) || 0),
    new Date().getFullYear()
  );
  const monthlyMeters12 = Array(12).fill(0);
  for (const a of activePool) {
    const iso = resolveActivityIsoDate(a);
    if (Number(iso.slice(0, 4)) !== latestYr && periodShortTag !== 'ALL TIME') continue;
    const m = Number(iso.slice(5, 7)) - 1;
    if (m >= 0 && m <= 11) monthlyMeters12[m] += resolveActivityDistanceMeters(a);
  }

  // 52-week mosaic cells (latest year row)
  const prIdSet = new Set<string>();
  for (const r of prRows) {
    if (r.allTimeBest?.activityId) prIdSet.add(r.allTimeBest.activityId);
  }
  const mosaicRows = computeCareerWeeklyMosaic(careerPool, {
    sport: periodRuns.length > 0 ? 'Running' : 'ALL',
    prActivityIds: prIdSet,
  });
  const latestMosaic = mosaicRows[0];
  const weeklyCells52: CuratedWeeklyCell[] = latestMosaic
    ? latestMosaic.cells.map((c) => ({ tier: c.tier, hasOfficialRace: c.hasOfficialRace }))
    : Array.from({ length: 52 }, () => ({ tier: 0 as const, hasOfficialRace: false }));

  // Auto-curated PR lines (hero prefers official FAT or 5K/Mile/10K 12-mo PR)
  const topPrs = isModEnabled('pr_chronometer') ? selectTopPrLines(prRows) : [];
  const heroPr =
    topPrs.find((p) => p.isOfficialFat && p.is12MoPr) ||
    topPrs.find((p) => p.is12MoPr) ||
    topPrs.find((p) => p.isOfficialFat) ||
    topPrs[0] ||
    null;

  const fastestYearNote = heroPr
    ? heroPr.is12MoPr
      ? `BEST ${heroPr.label} IN THE PAST 12 MONTHS`
      : `VERIFIED ALL-TIME ${heroPr.label} MARK`
    : null;

  // Real data earned persona badge (NEVER invented!)
  let timedCount = 0;
  let earlyDawnCount = 0;
  let amCount = 0;
  let pmCount = 0;
  for (const a of activePool) {
    const h = parseStartHour(a.startDateLocal);
    if (h === null) continue;
    timedCount += 1;
    if (h < 7) earlyDawnCount += 1;
    if (h < 11) amCount += 1;
    if (h >= 16) pmCount += 1;
  }
  const earlyPct = timedCount > 0 ? Math.round((earlyDawnCount / timedCount) * 100) : 0;
  const amPct = timedCount > 0 ? Math.round((amCount / timedCount) * 100) : 0;
  const pmPct = timedCount > 0 ? Math.round((pmCount / timedCount) * 100) : 0;
  const trackLaps400m = highlights.trackLaps.ytdLaps400m > 0
    ? highlights.trackLaps.ytdLaps400m
    : highlights.trackLaps.lifetimeLaps400m;

  let earnedPersonaBadge: string | null = null;
  if (earlyPct >= 45 && timedCount >= 6) {
    earnedPersonaBadge = `DAWN PATROL · ${earlyPct}% BEFORE 7 AM`;
  } else if (amPct >= 58 && timedCount >= 6) {
    earnedPersonaBadge = `MORNING RUNNER · ${amPct}% AM`;
  } else if (pmPct >= 58 && timedCount >= 6) {
    earnedPersonaBadge = `EVENING RUNNER · ${pmPct}% PM`;
  } else if (isModEnabled('track_laps') && trackLaps400m >= 80) {
    earnedPersonaBadge = `TRACK REGULAR · ${trackLaps400m.toLocaleString()} LAPS`;
  } else if (isModEnabled('negative_splits') && highlights.negativeSplitPct !== null && highlights.negativeSplitPct >= 55) {
    earnedPersonaBadge = `NEGATIVE SPLITTER · ${highlights.negativeSplitPct}%`;
  } else if (streakForDisplay >= 6) {
    earnedPersonaBadge = `${streakForDisplay} WEEKS UNBROKEN`;
  } else if (activePool.length > 0) {
    earnedPersonaBadge = `${plural(activePool.length, 'SESSION', 'SESSIONS')} · ${periodShortTag}`;
  }

  // Strictly non-zero curated highlights (ZERO "0 Wins", "0%", "0 m", "0-wk"!)
  const nonZeroHighlights: CuratedHighlightPill[] = [];
  if (isModEnabled('track_laps') && trackLaps400m > 0) {
    nonZeroHighlights.push({
      id: 'track_laps',
      value: `${trackLaps400m.toLocaleString()}`,
      label: 'TRACK LAPS',
      shortPill: `${trackLaps400m.toLocaleString()} LAPS`,
    });
  }
  if (streakForDisplay >= 2) {
    nonZeroHighlights.push({
      id: 'streak',
      value: `${streakForDisplay}-WK`,
      label: activeWeeklyStreak >= 2 ? 'ACTIVE STREAK' : 'BEST STREAK',
      shortPill: `${streakForDisplay}-WK STREAK`,
    });
  }
  const stLen = highlights.territory.statesVisited.length;
  const ctLen = highlights.territory.countriesVisited.length;
  if (isModEnabled('territory') && (stLen > 0 || ctLen > 0)) {
    const parts: string[] = [];
    if (stLen > 0) parts.push(plural(stLen, 'STATE', 'STATES'));
    if (ctLen > 0) parts.push(plural(ctLen, 'COUNTRY', 'COUNTRIES'));
    const joined = parts.join(' · ');
    nonZeroHighlights.push({
      id: 'territory',
      value: joined,
      label: 'TERRITORY',
      shortPill: joined,
    });
  }
  const uniqueStreetNum =
    distanceUnit === 'km'
      ? highlights.hometownStreets.uniqueStreetKm
      : highlights.hometownStreets.uniqueStreetMiles;
  const uniqueStreetLabel =
    isModEnabled('hometown_streets') && highlights.hometownStreets.uniqueStreetMiles >= 1
      ? `${uniqueStreetNum} ${distanceUnit.toUpperCase()} STREETS`
      : null;
  if (uniqueStreetLabel) {
    nonZeroHighlights.push({
      id: 'hometown_streets',
      value: `${uniqueStreetNum}`,
      label: 'NEW STREETS',
      shortPill: `${uniqueStreetNum} ${distanceUnit.toUpperCase()} STREETS`,
    });
  }
  if (
    isModEnabled('negative_splits') &&
    highlights.negativeSplitPct !== null &&
    highlights.negativeSplitPct >= 40
  ) {
    nonZeroHighlights.push({
      id: 'negative_splits',
      value: `${highlights.negativeSplitPct}%`,
      label: 'NEG SPLITS',
      shortPill: `${highlights.negativeSplitPct}% NEG SPLIT`,
    });
  }
  if (
    isModEnabled('official_placements') &&
    (highlights.officialPlacements.wins > 0 || highlights.officialPlacements.podiums > 0)
  ) {
    const wp: string[] = [];
    if (highlights.officialPlacements.wins > 0) {
      wp.push(plural(highlights.officialPlacements.wins, 'WIN', 'WINS'));
    }
    if (highlights.officialPlacements.podiums > 0) {
      wp.push(plural(highlights.officialPlacements.podiums, 'PODIUM', 'PODIUMS'));
    }
    nonZeroHighlights.push({
      id: 'official_placements',
      value: wp.join(' · '),
      label: 'PLACEMENTS',
      shortPill: wp.join(' · '),
    });
  }
  if (
    isModEnabled('plan_compliance') &&
    highlights.planCompliance.compliancePct !== null &&
    highlights.planCompliance.compliancePct >= 40
  ) {
    nonZeroHighlights.push({
      id: 'plan_compliance',
      value: `${highlights.planCompliance.compliancePct}%`,
      label: 'PLAN COMP',
      shortPill: `${highlights.planCompliance.compliancePct}% ON PLAN`,
    });
  }
  if (isModEnabled('cross_sport')) {
    const liftShort = formatLiftPrShort(highlights.crossSport.strengthPrs.deadliftLbs, distanceUnit);
    if (liftShort) {
      nonZeroHighlights.push({
        id: 'cross_sport_lift',
        value: liftShort,
        label: 'STRENGTH PR',
        shortPill: liftShort,
      });
    } else if (highlights.crossSport.cyclingMeters >= 16093) {
      const bikeStr = formatDistance(highlights.crossSport.cyclingMeters, distanceUnit, 0).toUpperCase();
      nonZeroHighlights.push({
        id: 'cross_sport_bike',
        value: bikeStr,
        label: 'CYCLING',
        shortPill: `${bikeStr} BIKE`,
      });
    }
  }

  const availableStoryCards: StoryDeckCardId[] = ['VOLUME_COVER'];
  if (topPrs.length > 0) availableStoryCards.push('BREAKTHROUGH_PR');
  if (activeDaysCount >= 3) availableStoryCards.push('CONSISTENCY');
  if (trackLaps400m > 0 || stLen > 0 || ctLen > 0 || uniqueStreetLabel !== null) {
    availableStoryCards.push('TRACK_TERRITORY');
  }

  const ovalMeters = trackLaps400m * 400;
  const trackOvalDistanceLabel = `${(ovalMeters / unitFactor).toFixed(1)} ${distanceUnit.toUpperCase()} ON THE TRACK`;

  const routePolylines = extractPolylinesFromActivities(periodActivities, 260);
  const fallbackPolylines =
    routePolylines.length > 0 ? routePolylines : extractPolylinesFromActivities(allActivities, 260);

  return {
    athleteName: athleteName.trim() || 'Athlete',
    locationLabel: locationLabel.trim(),
    periodLabel,
    periodShortTag,
    distanceUnit,
    unitUpper: distanceUnit.toUpperCase(),
    unitWordUpper: distanceUnit === 'km' ? 'KILOMETERS' : 'MILES',
    totalDistanceMeters,
    displayDistanceNumber,
    careerDistanceMeters,
    runCount: activePool.length,
    activeDaysCount,
    elevGainMeters,
    elevGainDisplay,
    rainierMultiples,
    avgPaceLabel,
    activeWeeklyStreak: streakForDisplay,
    longestWeeklyStreak,
    earnedPersonaBadge,
    heroPr,
    topPrs,
    fastestYearNote,
    nonZeroHighlights,
    availableStoryCards,
    elevationProfile32: buildElevationProfile32(activePool),
    monthlyMeters12,
    weeklyCells52,
    trackLaps400m,
    trackOvalDistanceLabel,
    statesVisited: highlights.territory.statesVisited,
    countriesVisited: highlights.territory.countriesVisited,
    uniqueStreetLabel,
    newRoadPct: highlights.hometownStreets.newRoadPct,
    negativeSplitPct: highlights.negativeSplitPct,
    routePolylines: fallbackPolylines,
    highlights,
  };
}

export function buildInstagramShareCaption(summary: CuratedShareSummary): string {
  const parts: string[] = [];
  if (summary.totalDistanceMeters > 0) {
    parts.push(`${summary.displayDistanceNumber} ${summary.distanceUnit}`);
  }
  if (summary.runCount > 0) {
    parts.push(plural(summary.runCount, 'run', 'runs'));
  }
  if (summary.heroPr) {
    parts.push(`${summary.heroPr.label} ${summary.heroPr.displayTime}`);
  }
  if (summary.activeWeeklyStreak >= 2) {
    parts.push(`${summary.activeWeeklyStreak}-wk streak`);
  }
  const lead = parts.length > 0 ? `${parts.join(' · ')} (${summary.periodLabel})` : summary.periodLabel;
  return `${lead} — tracked on ${MEETREADY_INSTAGRAM_HANDLE} #MeetReady`;
}

export function exportCanvasAsPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not export PNG from canvas.'));
      },
      'image/png',
      1
    );
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export async function shareCanvasForInstagram(
  canvas: HTMLCanvasElement,
  opts: { filename: string; caption: string; title?: string; preferWebShare?: boolean }
): Promise<{ method: 'NATIVE' | 'WEB_SHARE' | 'DOWNLOADED' | 'CANCELLED'; captionCopied: boolean }> {
  let captionCopied = false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(opts.caption);
      captionCopied = true;
    }
  } catch {
    // Clipboard unavailable
  }

  if (isNativeCapacitorApp()) {
    const dataUrl = canvas.toDataURL('image/png');
    const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
    const shared = await exportOrShareNativeFile({
      filename: opts.filename,
      mimeType: 'image/png',
      base64Data,
      title: opts.title || 'MeetReady Share Studio',
    });
    if (shared) return { method: 'NATIVE', captionCopied };
  }

  const blob = await exportCanvasAsPngBlob(canvas);

  if (opts.preferWebShare && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], opts.filename, { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: opts.title || 'MeetReady Share Studio',
          text: opts.caption,
        });
        return { method: 'WEB_SHARE', captionCopied };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { method: 'CANCELLED', captionCopied };
      }
      // Fall through to direct download
    }
  }

  downloadBlob(blob, opts.filename);
  return { method: 'DOWNLOADED', captionCopied };
}
