import type {
  AthleteProfile,
  CustomStrengthPrs,
  DistanceUnit,
  PlannedWorkoutEvent,
  RetrospectiveHighlightsSummary,
  UnifiedActivity,
} from '../types';
import {
  isOfficialRaceActivity,
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
  resolveActivityIsoDate,
  resolveActivitySourceTag,
} from './retrospectiveEngine';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MILE_M = 1609.344;
const MT_RAINIER_ELEV_M = 4392;
const EVEREST_ELEV_M = 8848.86;

// Compact offline bounding boxes for major US states & frequent running countries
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
  { code: 'NM', minLat: 31.33, maxLat: 37.0, minLng: -109.05, maxLng: -103.0 },
  { code: 'TX', minLat: 25.84, maxLat: 36.5, minLng: -106.65, maxLng: -93.51 },
  { code: 'MN', minLat: 43.5, maxLat: 49.38, minLng: -97.24, maxLng: -89.49 },
  { code: 'WI', minLat: 42.49, maxLat: 47.08, minLng: -92.89, maxLng: -86.25 },
  { code: 'IL', minLat: 36.97, maxLat: 42.51, minLng: -91.51, maxLng: -87.5 },
  { code: 'MI', minLat: 41.7, maxLat: 48.2, minLng: -90.42, maxLng: -82.4 },
  { code: 'OH', minLat: 38.4, maxLat: 41.98, minLng: -84.82, maxLng: -80.52 },
  { code: 'PA', minLat: 39.72, maxLat: 42.27, minLng: -80.52, maxLng: -74.69 },
  { code: 'NY', minLat: 40.49, maxLat: 45.01, minLng: -79.76, maxLng: -71.86 },
  { code: 'MA', minLat: 41.24, maxLat: 42.89, minLng: -73.5, maxLng: -69.93 },
  { code: 'VT', minLat: 42.73, maxLat: 45.02, minLng: -73.44, maxLng: -71.47 },
  { code: 'NH', minLat: 42.7, maxLat: 45.31, minLng: -72.56, maxLng: -70.61 },
  { code: 'ME', minLat: 42.98, maxLat: 47.46, minLng: -71.08, maxLng: -66.95 },
  { code: 'CT', minLat: 40.98, maxLat: 42.05, minLng: -73.73, maxLng: -71.79 },
  { code: 'NJ', minLat: 38.93, maxLat: 41.36, minLng: -75.56, maxLng: -73.89 },
  { code: 'VA', minLat: 36.54, maxLat: 39.47, minLng: -83.68, maxLng: -75.24 },
  { code: 'NC', minLat: 33.84, maxLat: 36.59, minLng: -84.32, maxLng: -75.46 },
  { code: 'GA', minLat: 30.36, maxLat: 35.0, minLng: -85.61, maxLng: -80.84 },
  { code: 'FL', minLat: 24.52, maxLat: 31.0, minLng: -87.63, maxLng: -80.03 },
  { code: 'TN', minLat: 34.98, maxLat: 36.68, minLng: -90.31, maxLng: -81.65 },
  { code: 'HI', minLat: 18.9, maxLat: 22.25, minLng: -160.25, maxLng: -154.8 },
  { code: 'AK', minLat: 51.2, maxLat: 71.4, minLng: -179.1, maxLng: -129.9 },
];

const COUNTRY_BOXES: Array<{ code: string; minLat: number; maxLat: number; minLng: number; maxLng: number }> = [
  { code: 'US', minLat: 24.4, maxLat: 49.01, minLng: -125.0, maxLng: -66.8 },
  { code: 'CA', minLat: 49.02, maxLat: 70.0, minLng: -141.0, maxLng: -52.6 },
  { code: 'MX', minLat: 14.5, maxLat: 32.6, minLng: -118.4, maxLng: -86.7 },
  { code: 'UK', minLat: 49.9, maxLat: 60.9, minLng: -8.6, maxLng: 1.8 },
  { code: 'IE', minLat: 51.4, maxLat: 55.4, minLng: -10.5, maxLng: -6.0 },
  { code: 'FR', minLat: 41.3, maxLat: 51.1, minLng: -5.2, maxLng: 9.6 },
  { code: 'DE', minLat: 47.2, maxLat: 55.1, minLng: 5.8, maxLng: 15.1 },
  { code: 'CH', minLat: 45.8, maxLat: 47.9, minLng: 5.9, maxLng: 10.5 },
  { code: 'IT', minLat: 36.6, maxLat: 47.1, minLng: 6.6, maxLng: 18.5 },
  { code: 'ES', minLat: 36.0, maxLat: 43.8, minLng: -9.3, maxLng: 3.3 },
  { code: 'JP', minLat: 30.9, maxLat: 45.6, minLng: 129.4, maxLng: 145.8 },
  { code: 'AU', minLat: -43.7, maxLat: -10.7, minLng: 113.0, maxLng: 153.7 },
  { code: 'NZ', minLat: -47.3, maxLat: -34.3, minLng: 166.4, maxLng: 178.6 },
];

export function resolveGeoRegionFromLatLng(lat: number, lng: number): { state: string | null; country: string | null } {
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

function isPlacementWin(placeFinish: string): boolean {
  return /\b1st\b|\bwinner\b|^1\s*\//i.test(placeFinish);
}

function isPlacementPodium(placeFinish: string): boolean {
  return /\b(?:1st|2nd|3rd)\b|^[123]\s*\//i.test(placeFinish);
}

/**
 * Computes rich configurable "beyond pure running" highlights:
 * Track Laps, States & Countries, Unique Hometown Street Miles,
 * Strava Segment PRs / KOMs / Local Legends (strictly local-only when includeStravaSegments=true!),
 * Official Race Placements, Programmed Workout Compliance %, Cross-Sport & Strength Lift PRs,
 * Negative Splits, Weather Extremes, and Elevation Equivalents.
 */
export function computeRetrospectiveHighlights(
  activities: UnifiedActivity[],
  opts: {
    plannedEvents?: PlannedWorkoutEvent[];
    athleteProfile?: AthleteProfile | null;
    distanceUnit?: DistanceUnit;
    includeStravaSegments: boolean;
    customStrengthPrs?: CustomStrengthPrs;
    targetYear?: number;
  }
): RetrospectiveHighlightsSummary {
  const running = activities.filter((a) => a.sportCategory === 'Running');
  const latestYr = running.reduce(
    (mx, a) => Math.max(mx, Number(resolveActivityIsoDate(a).slice(0, 4)) || 0),
    new Date().getFullYear()
  );
  const targetYear = opts.targetYear || latestYr;

  // 1. Track Laps (400m equivalent, monthly + lifetime)
  const monthlyLaps = Array.from({ length: 12 }, (_, monthIdx) => ({
    monthIdx,
    label: MONTH_SHORT[monthIdx],
    laps: 0,
  }));
  let ytdOvalMeters = 0;
  let lifetimeLaps400m = 0;
  for (const act of running) {
    const isTrack =
      act.subType === 'Track' ||
      Boolean(act.stopwatchFusionMeta) ||
      act.officialRaceData?.trackType === 'OUTDOOR_400M' ||
      act.officialRaceData?.trackType === 'INDOOR_BANKED_200M' ||
      act.officialRaceData?.trackType === 'INDOOR_FLAT_200M';
    if (!isTrack) continue;
    const dist = resolveActivityDistanceMeters(act);
    const laps400 = Math.round(dist / 400);
    if (laps400 <= 0) continue;
    lifetimeLaps400m += laps400;
    const iso = resolveActivityIsoDate(act);
    if (Number(iso.slice(0, 4)) === targetYear) {
      const m = Number(iso.slice(5, 7)) - 1;
      if (m >= 0 && m <= 11) {
        monthlyLaps[m].laps += laps400;
        ytdOvalMeters += dist;
      }
    }
  }
  const ytdLaps400m = monthlyLaps.reduce((s, x) => s + x.laps, 0);
  const peakMo = monthlyLaps.reduce(
    (best, cur) => (cur.laps > best.laps ? cur : best),
    monthlyLaps[0]
  );

  // 2. States & Countries visited (offline bounding box lookup, zero external calls)
  const statesSet = new Set<string>();
  const countriesSet = new Set<string>();
  const roundedClusters = new Map<string, { lat: number; lng: number; count: number }>();
  for (const act of running) {
    const coord =
      act.startLatLng ||
      (Array.isArray(act.routeLatLngs) && act.routeLatLngs[0]) ||
      (Array.isArray(act.streams?.latlng) && act.streams.latlng[0]);
    if (!coord || coord.length < 2) continue;
    const [lat, lng] = coord;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const region = resolveGeoRegionFromLatLng(lat, lng);
    if (region.state) statesSet.add(region.state);
    if (region.country) countriesSet.add(region.country);
    const cellKey = `${lat.toFixed(1)},${lng.toFixed(1)}`;
    const prev = roundedClusters.get(cellKey);
    roundedClusters.set(cellKey, {
      lat,
      lng,
      count: (prev?.count || 0) + 1,
    });
  }

  // 3. Unique Hometown Street Miles (aggregate micro-grid edge hash around modal cluster; zero coordinates emitted!)
  let homeCluster: { lat: number; lng: number; count: number } | null = null;
  for (const cl of roundedClusters.values()) {
    if (!homeCluster || cl.count > homeCluster.count) homeCluster = cl;
  }
  const uniqueEdges = new Set<string>();
  let totalLocalMeters = 0;
  let uniqueLocalMeters = 0;
  if (homeCluster) {
    for (const act of running) {
      const pts = act.routeLatLngs || act.streams?.latlng;
      if (!Array.isArray(pts) || pts.length < 2) continue;
      if (Math.abs(pts[0][0] - homeCluster.lat) > 0.35 || Math.abs(pts[0][1] - homeCluster.lng) > 0.45) {
        continue;
      }
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const segLen = haversineMeters(p0, p1);
        if (segLen < 12 || segLen > 500) continue;
        totalLocalMeters += segLen;
        const k0 = `${Math.round(p0[0] * 2500)},${Math.round(p0[1] * 1800)}`;
        const k1 = `${Math.round(p1[0] * 2500)},${Math.round(p1[1] * 1800)}`;
        if (k0 === k1) continue;
        const edgeKey = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
        if (!uniqueEdges.has(edgeKey)) {
          uniqueEdges.add(edgeKey);
          uniqueLocalMeters += segLen;
        }
      }
    }
  }
  const hometownRegion = homeCluster ? resolveGeoRegionFromLatLng(homeCluster.lat, homeCluster.lng) : { state: null, country: null };
  const hometownLabel = hometownRegion.state || hometownRegion.country || 'Hometown';

  // 4. Local-Only Strava Segment PRs / KOMs / Local Legends (strictly omitted if includeStravaSegments=false!)
  let localStravaSegments: RetrospectiveHighlightsSummary['localStravaSegments'] = null;
  if (opts.includeStravaSegments) {
    let prCount = 0;
    let komQomCount = 0;
    const segCounts = new Map<string, number>();
    for (const act of activities) {
      prCount += act.stravaPrCount || 0;
      for (const eff of act.segmentEfforts || []) {
        if (eff.prRank === 1) prCount = Math.max(prCount, 1);
        if (eff.komRank !== null && eff.komRank >= 1 && eff.komRank <= 10) komQomCount += 1;
        if (eff.segmentId) segCounts.set(eff.segmentId, (segCounts.get(eff.segmentId) || 0) + 1);
      }
    }
    let localLegendCount = 0;
    for (const cnt of segCounts.values()) {
      if (cnt >= 10) localLegendCount += 1;
    }
    localStravaSegments = { prCount, komQomCount, localLegendCount };
  }

  // 5. Official Timed Event Placements
  const offRaces = running
    .filter((a) => isOfficialRaceActivity(a) && a.officialRaceData)
    .sort((a, b) => resolveActivityIsoDate(b).localeCompare(resolveActivityIsoDate(a)));
  let wins = 0;
  let podiums = 0;
  const placementRows = offRaces.map((act) => {
    const place = act.officialRaceData!.placeFinish || 'Finished';
    if (isPlacementWin(place)) wins += 1;
    if (isPlacementPodium(place)) podiums += 1;
    return {
      activityId: act.id,
      eventName: act.officialRaceData!.meetName
        ? `${act.officialRaceData!.meetName} (${act.officialRaceData!.eventLabel})`
        : act.name,
      date: resolveActivityIsoDate(act),
      displayTime: act.officialRaceData!.displayFatTime,
      placeFinish: place,
      sourceLabel: resolveActivitySourceTag(act),
    };
  });

  // 6. Programmed Workout Compliance %
  const planned = (opts.plannedEvents || []).filter(
    (ev) => !ev.sportCategory || ev.sportCategory === 'Running'
  );
  const todayIso = new Date().toISOString().slice(0, 10);
  const pastPlanned = planned.filter((ev) => (ev.date || '').slice(0, 10) <= todayIso);
  const actByDate = new Set(running.map((a) => resolveActivityIsoDate(a)));
  let completedPlanned = 0;
  let keyTotal = 0;
  let keyCompleted = 0;
  for (const ev of pastPlanned) {
    const d = (ev.date || '').slice(0, 10);
    const hit = actByDate.has(d);
    if (hit) completedPlanned += 1;
    const isKey = (ev.plannedLoad || 0) >= 60 || /tempo|threshold|interval|race|long/i.test(ev.name || '');
    if (isKey) {
      keyTotal += 1;
      if (hit) keyCompleted += 1;
    }
  }

  // 7. Cross-Sport & Strength Lift PRs
  const cycling = activities.filter((a) => a.sportCategory === 'Cycling');
  const swimming = activities.filter((a) => a.sportCategory === 'Swimming');
  const strength = activities.filter((a) => a.sportCategory === 'Strength');
  const hiking = activities.filter((a) => a.subType === 'Hiking' || a.subType === 'Walking');
  const hikingElev = hiking.reduce((s, a) => s + (a.elevationGainMeters || 0), 0);

  // 8. Negative-Split Discipline (>= 5 mi steady runs w/ firstHalfEf & secondHalfEf or streams)
  const negCandidates = running.filter(
    (a) =>
      resolveActivityDistanceMeters(a) >= 5 * MILE_M * 0.95 &&
      a.firstHalfEf > 0.3 &&
      a.secondHalfEf > 0.3
  );
  const negWins = negCandidates.filter((a) => a.secondHalfEf >= a.firstHalfEf).length;

  // 9. Weather Extremes parsed from notes (zero fake numbers)
  let minTempF: number | null = null;
  let maxTempF: number | null = null;
  for (const a of running) {
    const m = (a.quickLog?.notes || '').match(/\b(-?\d{1,3})\s*°?\s*F\b/i);
    if (!m) continue;
    const t = Number(m[1]);
    if (t >= -20 && t <= 125) {
      if (minTempF === null || t < minTempF) minTempF = t;
      if (maxTempF === null || t > maxTempF) maxTempF = t;
    }
  }

  const annualElev = running
    .filter((a) => Number(resolveActivityIsoDate(a).slice(0, 4)) === targetYear)
    .reduce((s, a) => s + (a.elevationGainMeters || 0), 0);

  return {
    trackLaps: {
      ytdLaps400m,
      lifetimeLaps400m,
      ytdOvalMeters,
      monthlyLaps,
      peakMonthLabel: peakMo && peakMo.laps > 0 ? peakMo.label : null,
      peakMonthLaps: peakMo?.laps || 0,
    },
    territory: {
      statesVisited: Array.from(statesSet).sort(),
      countriesVisited: Array.from(countriesSet).sort(),
      totalCitiesOrAreas: roundedClusters.size,
    },
    hometownStreets: {
      uniqueStreetMiles: Math.round((uniqueLocalMeters / MILE_M) * 10) / 10,
      uniqueStreetKm: Math.round((uniqueLocalMeters / 1000) * 10) / 10,
      newRoadPct:
        totalLocalMeters > 0 ? Math.min(100, Math.round((uniqueLocalMeters / totalLocalMeters) * 100)) : 0,
      hometownLabel,
    },
    localStravaSegments,
    officialPlacements: {
      totalRaces: offRaces.length,
      wins,
      podiums,
      rows: placementRows.slice(0, 8),
    },
    planCompliance: {
      compliancePct:
        pastPlanned.length > 0 ? Math.round((completedPlanned / pastPlanned.length) * 100) : null,
      completedCount: completedPlanned,
      plannedCount: pastPlanned.length,
      keyWorkoutPct: keyTotal > 0 ? Math.round((keyCompleted / keyTotal) * 100) : null,
    },
    crossSport: {
      cyclingMeters: cycling.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0),
      cyclingRides: cycling.length,
      cyclingLongRides: cycling.filter((a) => resolveActivityDistanceMeters(a) >= 40 * MILE_M * 0.98).length,
      cyclingFtpWatts: opts.athleteProfile?.ftp || 0,
      swimmingMeters: swimming.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0),
      swimSessions: swimming.length,
      swimCssSecsPer100m: opts.athleteProfile?.swimCssSecsPer100m || 0,
      strengthSessions: strength.length,
      strengthPrs: opts.customStrengthPrs || {},
      hikingMeters: hiking.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0),
      hikingElevGainMeters: hikingElev,
      rainierEquivalents: Math.round((hikingElev / MT_RAINIER_ELEV_M) * 10) / 10,
    },
    negativeSplitPct:
      negCandidates.length >= 3 ? Math.round((negWins / negCandidates.length) * 100) : null,
    negativeSplitSampleCount: negCandidates.length,
    weatherExtremes: {
      minTempF,
      maxTempF,
      peakEfficiencyBandLabel: null,
    },
    elevationEquivalents: {
      annualElevGainMeters: Math.round(annualElev),
      rainierMultiples: Math.round((annualElev / MT_RAINIER_ELEV_M) * 10) / 10,
      everestPct: Math.min(999, Math.round((annualElev / EVEREST_ELEV_M) * 100)),
    },
  };
}
