import type {
  AthleteProfile,
  CustomStrengthPrs,
  DistanceUnit,
  PlannedWorkoutEvent,
  RetrospectiveHighlightsSummary,
  UnifiedActivity,
} from '../types';
import { resolveGeoRegionFromLatLng } from '../utils/geoRegionLookup';
import {
  isOfficialRaceActivity,
  isSyntheticWatchlessRace,
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
  resolveActivityIsoDate,
  resolveActivitySourceTag,
  resolveRaceEventDistanceMeters,
} from './retrospectiveEngine';

export { resolveGeoRegionFromLatLng };

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MILE_M = 1609.344;
const MT_RAINIER_ELEV_M = 4392;
const EVEREST_ELEV_M = 8848.86;
const DAY_MS = 86_400_000;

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

function localTodayIso(nowMs?: number): string {
  const dt = new Date(nowMs ?? Date.now());
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function isPlacementWin(placeFinish: string): boolean {
  return /\b1st\b|\bwinner\b|^1\s*\//i.test(placeFinish);
}

function isPlacementPodium(placeFinish: string): boolean {
  return /\b(?:1st|2nd|3rd)\b|^[123]\s*\//i.test(placeFinish);
}

function isTruePaceNegativeSplit(act: UnifiedActivity): boolean | null {
  if (isSyntheticWatchlessRace(act)) return null;
  const sDist = act.streams?.distance;
  const sTime = act.streams?.time;
  if (Array.isArray(sDist) && Array.isArray(sTime) && sDist.length >= 20 && sDist.length === sTime.length) {
    const totalD = sDist[sDist.length - 1] - sDist[0];
    const totalT = sTime[sTime.length - 1] - sTime[0];
    if (totalD >= 5 * MILE_M * 0.9 && totalT > 600) {
      const halfD = sDist[0] + totalD / 2;
      let midIdx = Math.floor(sDist.length / 2);
      for (let i = 1; i < sDist.length; i++) {
        if (sDist[i] >= halfD) {
          midIdx = i;
          break;
        }
      }
      const d1 = sDist[midIdx] - sDist[0];
      const t1 = sTime[midIdx] - sTime[0];
      const d2 = sDist[sDist.length - 1] - sDist[midIdx];
      const t2 = sTime[sTime.length - 1] - sTime[midIdx];
      if (d1 > 500 && d2 > 500 && t1 > 60 && t2 > 60) {
        return t2 / d2 <= t1 / d1; // Faster second-half pace = true negative split!
      }
    }
  }
  if (act.firstHalfEf > 0.3 && act.secondHalfEf > 0.3) {
    return act.secondHalfEf >= act.firstHalfEf;
  }
  return null;
}

/**
 * Computes rich configurable "beyond pure running" highlights:
 * Track Laps (excluding synthetic warmups), States & Countries (all 50 US states + DC + global),
 * Unique Hometown Street Miles (1Hz cumulative decimation + cos(lat) grid scaling),
 * Strava Segment PRs / KOMs / Local Legends (strictly local-only when includeStravaSegments=true!),
 * Official FAT Race Placements (excluding hand-timed), Programmed Workout Compliance % (>=65% threshold),
 * Cross-Sport & Strength Lift PRs, True Pace Negative Splits, Weather Extremes, and Elevation Equivalents.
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
    nowMs?: number;
  }
): RetrospectiveHighlightsSummary {
  const running = activities.filter((a) => a.sportCategory === 'Running');
  const latestYr = running.reduce(
    (mx, a) => Math.max(mx, Number(resolveActivityIsoDate(a).slice(0, 4)) || 0),
    new Date(opts.nowMs ?? Date.now()).getFullYear()
  );
  const targetYear = opts.targetYear || latestYr;
  const nowMs = opts.nowMs ?? Date.now();
  const cutoff90dIso = localTodayIso(nowMs - 90 * DAY_MS);

  // 1. Track Laps (400m equivalent, excluding synthetic warmup/cooldown buffers)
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
    const dist = act.officialRaceData?.eventDistanceMeters
      ? resolveRaceEventDistanceMeters(act)
      : resolveActivityDistanceMeters(act);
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

  // 2. States & Countries visited (compact offline lookup, zero external calls)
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

  // 3. Unique Hometown Street Miles (cumulative >=20m decimation so 1Hz GPS runs count accurately, cos(lat) scaled)
  let homeCluster: { lat: number; lng: number; count: number } | null = null;
  for (const cl of roundedClusters.values()) {
    if (!homeCluster || cl.count > homeCluster.count) homeCluster = cl;
  }
  const uniqueEdges = new Set<string>();
  let totalLocalMeters = 0;
  let uniqueLocalMeters = 0;
  if (homeCluster) {
    const cosLat = Math.max(0.25, Math.cos((homeCluster.lat * Math.PI) / 180));
    const latScale = 2500;
    const lngScale = Math.round(2500 * cosLat);
    for (const act of running) {
      const pts = act.routeLatLngs || act.streams?.latlng;
      if (!Array.isArray(pts) || pts.length < 2) continue;
      if (Math.abs(pts[0][0] - homeCluster.lat) > 0.35 || Math.abs(pts[0][1] - homeCluster.lng) > 0.45) {
        continue;
      }
      let anchor = pts[0];
      for (let i = 1; i < pts.length; i++) {
        const p1 = pts[i];
        const segLen = haversineMeters(anchor, p1);
        if (segLen > 500) {
          anchor = p1; // skip GPS jump
          continue;
        }
        if (segLen < 20 && i < pts.length - 1) continue;
        if (segLen < 5) continue;
        totalLocalMeters += segLen;
        const k0 = `${Math.round(anchor[0] * latScale)},${Math.round(anchor[1] * lngScale)}`;
        const k1 = `${Math.round(p1[0] * latScale)},${Math.round(p1[1] * lngScale)}`;
        anchor = p1;
        if (k0 === k1) continue;
        const edgeKey = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
        if (!uniqueEdges.has(edgeKey)) {
          uniqueEdges.add(edgeKey);
          uniqueLocalMeters += segLen;
        }
      }
    }
  }
  const hometownRegion = homeCluster
    ? resolveGeoRegionFromLatLng(homeCluster.lat, homeCluster.lng)
    : { state: null, country: null };
  const hometownLabel = hometownRegion.state || hometownRegion.country || 'Hometown';

  // 4. Local-Only Strava Segment PRs / KOMs / 90d Local Legends
  let localStravaSegments: RetrospectiveHighlightsSummary['localStravaSegments'] = null;
  if (opts.includeStravaSegments) {
    let prCount = 0;
    let komQomCount = 0;
    const segCounts90d = new Map<string, number>();
    for (const act of activities) {
      if (isSyntheticWatchlessRace(act)) continue;
      const actPr = act.stravaPrCount || 0;
      const effortPrs = (act.segmentEfforts || []).filter((e) => e.prRank === 1).length;
      prCount += actPr > 0 ? actPr : effortPrs;
      const iso = resolveActivityIsoDate(act);
      for (const eff of act.segmentEfforts || []) {
        if (eff.komRank !== null && eff.komRank >= 1 && eff.komRank <= 10) komQomCount += 1;
        if (eff.segmentId && iso >= cutoff90dIso) {
          segCounts90d.set(eff.segmentId, (segCounts90d.get(eff.segmentId) || 0) + 1);
        }
      }
    }
    let localLegendCount = 0;
    for (const cnt of segCounts90d.values()) {
      if (cnt >= 10) localLegendCount += 1;
    }
    localStravaSegments = { prCount, komQomCount, localLegendCount };
  }

  // 5. Official FAT Timed Event Placements (hand-timed excluded)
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

  // 6. Programmed Workout Compliance % (local date + >= 65% target duration/distance/TSS)
  const planned = (opts.plannedEvents || []).filter(
    (ev) => !ev.sportCategory || ev.sportCategory === 'Running'
  );
  const todayIso = localTodayIso(nowMs);
  const pastPlanned = planned.filter((ev) => (ev.date || '').slice(0, 10) <= todayIso);
  const dayTotals = new Map<string, { dur: number; dist: number; tss: number }>();
  for (const act of running) {
    const d = resolveActivityIsoDate(act);
    const prev = dayTotals.get(d) || { dur: 0, dist: 0, tss: 0 };
    dayTotals.set(d, {
      dur: prev.dur + resolveActivityDurationSecs(act),
      dist: prev.dist + resolveActivityDistanceMeters(act),
      tss: prev.tss + Number(act.trainingLoad || 0),
    });
  }
  let completedPlanned = 0;
  let keyTotal = 0;
  let keyCompleted = 0;
  for (const ev of pastPlanned) {
    const d = (ev.date || '').slice(0, 10);
    const actual = dayTotals.get(d);
    let hit = false;
    if (actual) {
      if (ev.plannedDurationSecs && ev.plannedDurationSecs > 0) {
        hit = actual.dur >= ev.plannedDurationSecs * 0.65;
      } else if (ev.plannedLoad && ev.plannedLoad > 0) {
        hit = actual.tss >= ev.plannedLoad * 0.65;
      } else {
        hit = actual.dist > 0 || actual.dur > 0;
      }
    }
    if (hit) completedPlanned += 1;
    const isKey = (ev.plannedLoad || 0) >= 60 || /tempo|threshold|interval|race|long/i.test(ev.name || '');
    if (isKey) {
      keyTotal += 1;
      if (hit) keyCompleted += 1;
    }
  }

  // 7. Cross-Sport & Strength Lift PRs (exclude flat Walking from Mt. Rainier elevation equivalents)
  const cycling = activities.filter((a) => a.sportCategory === 'Cycling');
  const swimming = activities.filter((a) => a.sportCategory === 'Swimming');
  const strength = activities.filter((a) => a.sportCategory === 'Strength');
  const hiking = activities.filter((a) => a.subType === 'Hiking');
  const hikingElev = hiking.reduce((s, a) => s + (a.elevationGainMeters || 0), 0);

  // 8. Negative-Split Discipline (true pace-half splits when streams exist)
  const negResults = running
    .filter((a) => resolveActivityDistanceMeters(a) >= 5 * MILE_M * 0.95)
    .map(isTruePaceNegativeSplit)
    .filter((v): v is boolean => v !== null);
  const negWins = negResults.filter(Boolean).length;

  // 9. Weather Extremes parsed from notes (°F & °C supported)
  let minTempF: number | null = null;
  let maxTempF: number | null = null;
  for (const a of running) {
    const notes = a.quickLog?.notes || '';
    const mf = notes.match(/\b(-?\d{1,3})\s*°?\s*F\b/i);
    const mc = !mf ? notes.match(/\b(-?\d{1,2})\s*°?\s*C\b/i) : null;
    const t = mf ? Number(mf[1]) : mc ? Math.round((Number(mc[1]) * 9) / 5 + 32) : NaN;
    if (Number.isFinite(t) && t >= -20 && t <= 125) {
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
      negResults.length >= 3 ? Math.round((negWins / negResults.length) * 100) : null,
    negativeSplitSampleCount: negResults.length,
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
