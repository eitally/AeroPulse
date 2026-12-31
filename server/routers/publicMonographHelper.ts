import { sanitizeTelemetryForCleanRoom } from '../cleanRoomFirewall.ts';
import type {
  CareerPrDepthRow,
  MonographModuleId,
  PublicMonographConfig,
  PublicMonographSnapshot,
  PlannedWorkoutEvent,
  RetrospectiveHighlightsSummary,
  UnifiedActivity,
} from '../../src/types.ts';

const MILE_M = 1609.344;
const MT_RAINIER_ELEV_M = 4392;
const EVEREST_ELEV_M = 8848.86;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const PUBLIC_MONOGRAPH_ALLOWED_MODULES: ReadonlySet<MonographModuleId> = new Set([
  'pr_chronometer',
  'track_laps',
  'territory',
  'hometown_streets',
  'official_placements',
  'plan_compliance',
  'cross_sport',
  'weather_extremes',
  'negative_splits',
]);

export function sanitizePublicMonographHandle(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

const US_STATE_BOXES: Array<{ code: string; minLat: number; maxLat: number; minLng: number; maxLng: number }> = [
  { code: 'WA', minLat: 45.55, maxLat: 49.01, minLng: -124.8, maxLng: -116.92 },
  { code: 'OR', minLat: 41.99, maxLat: 46.29, minLng: -124.6, maxLng: -116.46 },
  { code: 'CA', minLat: 32.53, maxLat: 42.01, minLng: -124.45, maxLng: -114.13 },
  { code: 'NV', minLat: 35.0, maxLat: 42.0, minLng: -120.0, maxLng: -114.04 },
  { code: 'ID', minLat: 41.99, maxLat: 49.0, minLng: -117.24, maxLng: -111.04 },
  { code: 'MT', minLat: 44.36, maxLat: 49.0, minLng: -116.05, maxLng: -104.04 },
  { code: 'WY', minLat: 41.0, maxLat: 45.0, minLng: -111.05, maxLng: -104.05 },
  { code: 'UT', minLat: 37.0, maxLat: 42.0, minLng: -114.05, maxLng: -109.04 },
  { code: 'AZ', minLat: 31.33, maxLat: 37.0, minLng: -114.82, maxLng: -109.04 },
  { code: 'CO', minLat: 36.99, maxLat: 41.0, minLng: -109.06, maxLng: -102.04 },
  { code: 'TX', minLat: 25.84, maxLat: 36.5, minLng: -106.65, maxLng: -93.51 },
  { code: 'MN', minLat: 43.5, maxLat: 49.38, minLng: -97.24, maxLng: -89.49 },
  { code: 'IL', minLat: 36.97, maxLat: 42.51, minLng: -91.51, maxLng: -87.5 },
  { code: 'MI', minLat: 41.7, maxLat: 48.2, minLng: -90.42, maxLng: -82.4 },
  { code: 'NY', minLat: 40.49, maxLat: 45.01, minLng: -79.76, maxLng: -71.86 },
  { code: 'MA', minLat: 41.24, maxLat: 42.89, minLng: -73.5, maxLng: -69.93 },
  { code: 'PA', minLat: 39.72, maxLat: 42.27, minLng: -80.52, maxLng: -74.69 },
  { code: 'VA', minLat: 36.54, maxLat: 39.47, minLng: -83.68, maxLng: -75.24 },
  { code: 'NC', minLat: 33.84, maxLat: 36.59, minLng: -84.32, maxLng: -75.46 },
  { code: 'GA', minLat: 30.36, maxLat: 35.0, minLng: -85.61, maxLng: -80.84 },
  { code: 'FL', minLat: 24.52, maxLat: 31.0, minLng: -87.63, maxLng: -80.03 },
];

const COUNTRY_BOXES: Array<{ code: string; minLat: number; maxLat: number; minLng: number; maxLng: number }> = [
  { code: 'US', minLat: 24.4, maxLat: 49.01, minLng: -125.0, maxLng: -66.8 },
  { code: 'CA', minLat: 49.02, maxLat: 70.0, minLng: -141.0, maxLng: -52.6 },
  { code: 'MX', minLat: 14.5, maxLat: 32.6, minLng: -118.4, maxLng: -86.7 },
  { code: 'UK', minLat: 49.9, maxLat: 60.9, minLng: -8.6, maxLng: 1.8 },
  { code: 'FR', minLat: 41.3, maxLat: 51.1, minLng: -5.2, maxLng: 9.6 },
  { code: 'DE', minLat: 47.2, maxLat: 55.1, minLng: 5.8, maxLng: 15.1 },
  { code: 'JP', minLat: 30.9, maxLat: 45.6, minLng: 129.4, maxLng: 145.8 },
  { code: 'AU', minLat: -43.7, maxLat: -10.7, minLng: 113.0, maxLng: 153.7 },
];

function lookupRegion(lat: number, lng: number): { state: string | null; country: string | null } {
  for (const st of US_STATE_BOXES) {
    if (lat >= st.minLat && lat <= st.maxLat && lng >= st.minLng && lng <= st.maxLng) {
      return { state: st.code, country: 'US' };
    }
  }
  for (const ct of COUNTRY_BOXES) {
    if (lat >= ct.minLat && lat <= ct.maxLat && lng >= ct.minLng && lng <= ct.maxLng) {
      return { state: null, country: ct.code };
    }
  }
  return { state: null, country: null };
}

function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * s2 * s2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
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
    return act.officialRaceData.eventDistanceMeters;
  }
  return Number(act.distanceMeters || 0);
}

function actDurationSecs(act: UnifiedActivity): number {
  if (act.officialRaceData?.fatTimeSecs && act.officialRaceData.fatTimeSecs > 0) {
    return act.officialRaceData.fatTimeSecs;
  }
  return Number(act.movingTimeSecs || 0);
}

function isOfficial(act: UnifiedActivity): boolean {
  return Boolean(act.officialRaceData && act.officialRaceData.fatTimeSecs > 0);
}

function weekStartIso(iso: string): string {
  const dt = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso;
  const dow = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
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
  snapshot: PublicMonographSnapshot;
}

/**
 * Pure server-side Clean-Room snapshot compiler for `/athlete/:handle`.
 * - Strips 100% of Strava-origin activities, segments, and body-weight fields via `cleanRoomFirewall.ts`.
 * - Emits ZERO GPS polylines, startLatLng, endLatLng, or activity streams into the persisted snapshot.
 * - Never includes `localStravaSegments` (strictly `null`).
 */
export function buildCleanRoomPublicMonographSnapshot(params: {
  rawActivities: unknown[];
  plannedEvents: PlannedWorkoutEvent[];
  config: PublicMonographConfig;
  nowIso?: string;
}): PublicMonographSnapshot {
  const cleanResult = sanitizeTelemetryForCleanRoom(
    { activities: Array.isArray(params.rawActivities) ? params.rawActivities : [] },
    { requireFirstPartyProvenance: true, forceZeroWeight: true }
  );
  const firstPartyActs = (cleanResult.activities as UnifiedActivity[]) || [];
  const stravaRecordsExcluded = cleanResult.stravaRecordsFiltered || 0;

  const running = firstPartyActs
    .filter((a) => a && a.sportCategory === 'Running' && /^\d{4}-\d{2}-\d{2}/.test(actIsoDate(a)))
    .sort((a, b) => actIsoDate(a).localeCompare(actIsoDate(b)));

  const todayIso = (params.nowIso || new Date().toISOString()).slice(0, 10);
  const anchorMs = new Date(`${todayIso}T12:00:00Z`).getTime();
  const cutoff12MoIso = new Date(anchorMs - 365 * 86400 * 1000).toISOString().slice(0, 10);

  // Yearly summaries + totals
  let totalDistanceMeters = 0;
  let totalDurationSecs = 0;
  const byYear = new Map<number, { dist: number; dur: number; count: number }>();
  const dayTotals = new Map<string, number>();

  for (const act of running) {
    const iso = actIsoDate(act);
    const dist = actDistanceMeters(act);
    const dur = actDurationSecs(act);
    totalDistanceMeters += dist;
    totalDurationSecs += dur;
    dayTotals.set(iso, (dayTotals.get(iso) || 0) + dist);
    const yr = Number(iso.slice(0, 4));
    const prev = byYear.get(yr) || { dist: 0, dur: 0, count: 0 };
    prev.dist += dist;
    prev.dur += dur;
    prev.count += 1;
    byYear.set(yr, prev);
  }

  const availableYears = Array.from(byYear.keys()).sort((a, b) => b - a);
  const yearlySummaries = availableYears.map((yr) => {
    const y = byYear.get(yr)!;
    return {
      year: yr,
      distanceMeters: Math.round(y.dist),
      avgPaceSecsPerKm: y.dist > 0 && y.dur > 0 ? Math.round((y.dur / (y.dist / 1000)) * 10) / 10 : null,
      runCount: y.count,
    };
  });

  // Weekly consistency streak (target >= 3 runs/week)
  const weekDaysActive = new Map<string, Set<string>>();
  for (const act of running) {
    const iso = actIsoDate(act);
    const wk = weekStartIso(iso);
    const s = weekDaysActive.get(wk) || new Set<string>();
    s.add(iso);
    weekDaysActive.set(wk, s);
  }
  const latestWk = weekStartIso(running.length > 0 ? actIsoDate(running[running.length - 1]) : todayIso);
  let activeWeeklyStreak = 0;
  let cursorMs = new Date(`${latestWk}T12:00:00Z`).getTime();
  for (let i = 0; i < 200; i++) {
    const iso = new Date(cursorMs).toISOString().slice(0, 10);
    if ((weekDaysActive.get(iso)?.size || 0) >= 3) {
      activeWeeklyStreak += 1;
      cursorMs -= 7 * 86400 * 1000;
    } else {
      break;
    }
  }

  // Rolling 365-day series (sampled cleanly up to 52 weekly points for compact storage)
  const trailing365Series: Array<{ date: string; valueMeters: number }> = [];
  if (running.length > 0) {
    const endIso = actIsoDate(running[running.length - 1]);
    const endMs = new Date(`${endIso}T12:00:00Z`).getTime();
    for (let w = 51; w >= 0; w--) {
      const pointMs = endMs - w * 7 * 86400 * 1000;
      const pointIso = new Date(pointMs).toISOString().slice(0, 10);
      const startIso = new Date(pointMs - 365 * 86400 * 1000).toISOString().slice(0, 10);
      let sum = 0;
      for (const act of running) {
        const d = actIsoDate(act);
        if (d > startIso && d <= pointIso) sum += actDistanceMeters(act);
      }
      trailing365Series.push({ date: pointIso, valueMeters: Math.round(sum) });
    }
  }

  // Mosaic (up to 6 most recent years, compact weekly summary with zero activity IDs or coordinates)
  const mosaicYears = availableYears.slice(0, 6).map((yr) => {
    const wkMap = new Map<number, { dist: number; count: number; off: boolean; startIso: string }>();
    for (const act of running) {
      const iso = actIsoDate(act);
      if (Number(iso.slice(0, 4)) !== yr) continue;
      const jan1 = Date.UTC(yr, 0, 1);
      const dtMs = Date.parse(`${iso}T12:00:00Z`);
      const wkIdx = Math.min(51, Math.max(0, Math.floor((dtMs - jan1) / (7 * 86400 * 1000))));
      const cur = wkMap.get(wkIdx) || { dist: 0, count: 0, off: false, startIso: iso };
      cur.dist += actDistanceMeters(act);
      cur.count += 1;
      if (isOfficial(act)) cur.off = true;
      wkMap.set(wkIdx, cur);
    }
    const maxWkDist = Math.max(1, ...Array.from(wkMap.values()).map((v) => v.dist));
    const cells = Array.from({ length: 52 }, (_, weekIndex) => {
      const cur = wkMap.get(weekIndex);
      const dist = cur?.dist || 0;
      const frac = dist / maxWkDist;
      const tier: 0 | 1 | 2 | 3 | 4 =
        dist <= 0 ? 0 : frac >= 0.78 ? 4 : frac >= 0.52 ? 3 : frac >= 0.25 ? 2 : 1;
      const startDateIso =
        cur?.startIso ||
        new Date(Date.UTC(yr, 0, 1) + weekIndex * 7 * 86400 * 1000).toISOString().slice(0, 10);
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

  // PR Depth Matrix (All-Time + 12-Mo Trailing)
  const prMatrix: PublicMonographSnapshot['prMatrix'] = [];
  for (const br of PR_BRACKETS) {
    let allBest: { secs: number; iso: string; src: string; display: string } | null = null;
    let trailBest: { secs: number } | null = null;
    let runsAtOrAbove = 0;

    for (const act of running) {
      const dist = actDistanceMeters(act);
      const dur = actDurationSecs(act);
      const iso = actIsoDate(act);
      if (dist >= br.meters * 0.98) {
        runsAtOrAbove += 1;
      }
      if (dist >= br.meters * 0.98 && dist <= br.meters * 1.05 && dur > 0) {
        const scaledSecs = dur * (br.meters / dist);
        const src = isOfficial(act)
          ? act.officialRaceData?.platform || 'Official FAT'
          : (act.sourceBadges && act.sourceBadges[0]) || 'First-Party';
        const display =
          isOfficial(act) && act.officialRaceData?.displayFatTime
            ? act.officialRaceData.displayFatTime
            : formatClockTime(scaledSecs);
        if (!allBest || scaledSecs < allBest.secs) {
          allBest = { secs: scaledSecs, iso, src, display };
        }
        if (iso >= cutoff12MoIso && (!trailBest || scaledSecs < trailBest.secs)) {
          trailBest = { secs: scaledSecs };
        }
      }
    }

    if (allBest || runsAtOrAbove > 0) {
      const deltaSecs =
        allBest && trailBest ? Math.max(0, Math.round(trailBest.secs - allBest.secs)) : null;
      prMatrix.push({
        bracketKey: br.key,
        label: br.label,
        allTimeDisplay: allBest?.display || null,
        allTimeDate: allBest?.iso || null,
        allTimeSource: allBest?.src || null,
        trailing12MoDisplay: trailBest ? formatClockTime(trailBest.secs) : null,
        trailing12MoDeltaSecs: deltaSecs,
        isMatchedIn12Mo: deltaSecs !== null && deltaSecs <= 1,
        lifetimeRunsAtOrAboveDistance: runsAtOrAbove,
      });
    }
  }

  // Highlights (zero Strava segments, zero raw coordinates emitted!)
  const latestYr = availableYears[0] || Number(todayIso.slice(0, 4));
  const monthlyLaps = Array.from({ length: 12 }, (_, monthIdx) => ({
    monthIdx,
    label: MONTH_SHORT[monthIdx],
    laps: 0,
  }));
  let ytdOvalMeters = 0;
  let lifetimeLaps400m = 0;
  const statesSet = new Set<string>();
  const countriesSet = new Set<string>();
  const clusters = new Map<string, { lat: number; lng: number; count: number }>();

  for (const act of running) {
    const isTrack =
      act.subType === 'Track' ||
      Boolean(act.stopwatchFusionMeta) ||
      Boolean(act.officialRaceData?.trackType);
    if (isTrack) {
      const d = actDistanceMeters(act);
      const l = Math.round(d / 400);
      lifetimeLaps400m += l;
      const iso = actIsoDate(act);
      if (Number(iso.slice(0, 4)) === latestYr) {
        const m = Number(iso.slice(5, 7)) - 1;
        if (m >= 0 && m <= 11) {
          monthlyLaps[m].laps += l;
          ytdOvalMeters += d;
        }
      }
    }
    const coord =
      act.startLatLng ||
      (Array.isArray(act.routeLatLngs) && act.routeLatLngs[0]) ||
      (Array.isArray(act.streams?.latlng) && act.streams.latlng[0]);
    if (coord && coord.length >= 2 && Number.isFinite(coord[0]) && Number.isFinite(coord[1])) {
      const r = lookupRegion(coord[0], coord[1]);
      if (r.state) statesSet.add(r.state);
      if (r.country) countriesSet.add(r.country);
      const key = `${coord[0].toFixed(1)},${coord[1].toFixed(1)}`;
      const prev = clusters.get(key);
      clusters.set(key, { lat: coord[0], lng: coord[1], count: (prev?.count || 0) + 1 });
    }
  }

  let homeCluster: { lat: number; lng: number; count: number } | null = null;
  for (const cl of clusters.values()) {
    if (!homeCluster || cl.count > homeCluster.count) homeCluster = cl;
  }
  const uniqueEdges = new Set<string>();
  let totalLocalM = 0;
  let uniqueLocalM = 0;
  if (homeCluster) {
    for (const act of running) {
      const pts = act.routeLatLngs || act.streams?.latlng;
      if (!Array.isArray(pts) || pts.length < 2) continue;
      if (Math.abs(pts[0][0] - homeCluster.lat) > 0.35 || Math.abs(pts[0][1] - homeCluster.lng) > 0.45) {
        continue;
      }
      for (let i = 1; i < pts.length; i++) {
        const seg = haversineMeters(pts[i - 1], pts[i]);
        if (seg < 12 || seg > 500) continue;
        totalLocalM += seg;
        const k0 = `${Math.round(pts[i - 1][0] * 2500)},${Math.round(pts[i - 1][1] * 1800)}`;
        const k1 = `${Math.round(pts[i][0] * 2500)},${Math.round(pts[i][1] * 1800)}`;
        if (k0 === k1) continue;
        const ek = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
        if (!uniqueEdges.has(ek)) {
          uniqueEdges.add(ek);
          uniqueLocalM += seg;
        }
      }
    }
  }
  const homeRegion = homeCluster ? lookupRegion(homeCluster.lat, homeCluster.lng) : { state: null, country: null };

  const offRaces = running.filter((a) => isOfficial(a) && a.officialRaceData);
  let wins = 0;
  let podiums = 0;
  const placementRows = offRaces.slice(-8).reverse().map((act) => {
    const place = act.officialRaceData!.placeFinish || 'Finished';
    if (/\b1st\b|\bwinner\b|^1\s*\//i.test(place)) wins += 1;
    if (/\b(?:1st|2nd|3rd)\b|^[123]\s*\//i.test(place)) podiums += 1;
    return {
      activityId: act.id,
      eventName: act.officialRaceData!.meetName
        ? `${act.officialRaceData!.meetName} (${act.officialRaceData!.eventLabel})`
        : act.name,
      date: actIsoDate(act),
      displayTime: act.officialRaceData!.displayFatTime,
      placeFinish: place,
      sourceLabel: act.officialRaceData!.platform || 'Official FAT',
    };
  });

  const planned = (params.plannedEvents || []).filter((e) => !e.sportCategory || e.sportCategory === 'Running');
  const pastPlanned = planned.filter((e) => String(e.date || '').slice(0, 10) <= todayIso);
  const completedPlanned = pastPlanned.filter((e) => dayTotals.has(String(e.date || '').slice(0, 10))).length;

  const negCands = running.filter(
    (a) => actDistanceMeters(a) >= 5 * MILE_M * 0.95 && a.firstHalfEf > 0.3 && a.secondHalfEf > 0.3
  );
  const negWins = negCands.filter((a) => a.secondHalfEf >= a.firstHalfEf).length;

  const cycling = firstPartyActs.filter((a) => a.sportCategory === 'Cycling');
  const swimming = firstPartyActs.filter((a) => a.sportCategory === 'Swimming');
  const strength = firstPartyActs.filter((a) => a.sportCategory === 'Strength');
  const hiking = firstPartyActs.filter((a) => a.subType === 'Hiking' || a.subType === 'Walking');
  const hikingElev = hiking.reduce((s, a) => s + Number(a.elevationGainMeters || 0), 0);

  const annualElev = running
    .filter((a) => Number(actIsoDate(a).slice(0, 4)) === latestYr)
    .reduce((s, a) => s + Number(a.elevationGainMeters || 0), 0);

  const peakMo = monthlyLaps.reduce((best, cur) => (cur.laps > best.laps ? cur : best), monthlyLaps[0]);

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
      statesVisited: Array.from(statesSet).sort(),
      countriesVisited: Array.from(countriesSet).sort(),
      totalCitiesOrAreas: clusters.size,
    },
    hometownStreets: {
      uniqueStreetMiles: Math.round((uniqueLocalM / MILE_M) * 10) / 10,
      uniqueStreetKm: Math.round((uniqueLocalM / 1000) * 10) / 10,
      newRoadPct: totalLocalM > 0 ? Math.min(100, Math.round((uniqueLocalM / totalLocalM) * 100)) : 0,
      hometownLabel: homeRegion.state || homeRegion.country || 'Hometown',
    },
    localStravaSegments: null,
    officialPlacements: {
      totalRaces: offRaces.length,
      wins,
      podiums,
      rows: placementRows,
    },
    planCompliance: {
      compliancePct: pastPlanned.length > 0 ? Math.round((completedPlanned / pastPlanned.length) * 100) : null,
      completedCount: completedPlanned,
      plannedCount: pastPlanned.length,
      keyWorkoutPct: null,
    },
    crossSport: {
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
    },
    negativeSplitPct: negCands.length >= 3 ? Math.round((negWins / negCands.length) * 100) : null,
    negativeSplitSampleCount: negCands.length,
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

  return {
    config: {
      ...params.config,
      enabledModules: params.config.enabledModules.filter((m) =>
        PUBLIC_MONOGRAPH_ALLOWED_MODULES.has(m)
      ),
    },
    cleanRoomVerified: true,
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
    availableYears,
    yearlySummaries,
    sportCategory: 'Running',
  };
}
