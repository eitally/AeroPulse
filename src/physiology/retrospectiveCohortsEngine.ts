import type {
  CareerLedgerFilter,
  CareerLedgerSummary,
  CohortClusterBucket,
  CohortClusterColorMode,
  CohortClusterDimension,
  CohortClusterDot,
  CohortClusterResult,
  CompetitiveSeasonKey,
  DistanceUnit,
  UnifiedActivity,
} from '../types';
import {
  dateInCompetitiveSeason,
  isOfficialRaceActivity,
  isSyntheticWatchlessRace,
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
  resolveActivityIsoDate,
  resolveActivityPaceSecsPerKm,
  resolveActivitySourceTag,
} from './retrospectiveEngine';
import { formatDistance, formatPace, formatStopwatch } from '../utils/formatters';

const MILE_M = 1609.344;

function deterministicJitter(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((Math.abs(h) % 1000) / 1000) - 0.5;
}

function resolveSeasonLabel(iso: string): { key: CompetitiveSeasonKey; label: string } {
  if (dateInCompetitiveSeason(iso, 'FALL_XC')) return { key: 'FALL_XC', label: 'Fall XC' };
  if (dateInCompetitiveSeason(iso, 'WINTER_INDOOR')) return { key: 'WINTER_INDOOR', label: 'Winter' };
  if (dateInCompetitiveSeason(iso, 'SPRING_TRACK')) return { key: 'SPRING_TRACK', label: 'Spring' };
  return { key: 'SUMMER_BASE', label: 'Summer' };
}

function parseTempF(act: UnifiedActivity): number | null {
  const m = (act.quickLog?.notes || '').match(/\b(-?\d{1,3})\s*°?\s*F\b/i);
  if (!m) return null;
  const val = Number(m[1]);
  return val >= -20 && val <= 125 ? val : null;
}

/** Interactive Cohort Clusters regrouping every career run by facet (Year, Season, Time, Temp, Surface, Distance, Gear). */
export function computeActivityCohortClusters(
  activities: UnifiedActivity[],
  opts: {
    groupBy: CohortClusterDimension;
    colorBy: CohortClusterColorMode;
    distanceUnit?: DistanceUnit;
    yearFilter?: number | 'ALL';
    steadyAerobicOnly?: boolean;
  }
): CohortClusterResult {
  const unit = opts.distanceUnit ?? 'mi';
  const yearFilter = opts.yearFilter ?? 'ALL';
  const steadyOnly = Boolean(opts.steadyAerobicOnly);
  const running = activities.filter((a) => {
    if (a.sportCategory !== 'Running') return false;
    if (yearFilter !== 'ALL') {
      const yr = Number(resolveActivityIsoDate(a).slice(0, 4));
      if (yr !== yearFilter) return false;
    }
    if (steadyOnly) {
      if (isOfficialRaceActivity(a) || isSyntheticWatchlessRace(a)) return false;
      if (resolveActivityDurationSecs(a) < 1200) return false;
      if (/\b(interval|intervals|repeat|repeats|cruise|threshold|lt2|vo2|fartlek|strides)\b|\b\d+\s*[x×]\s*\d+/i.test(a.name || '')) {
        return false;
      }
    }
    return true;
  });
  const map = new Map<string, { label: string; order: number; dots: CohortClusterDot[] }>();

  const metricLabel =
    opts.colorBy === 'EF' ? 'EF' : opts.colorBy === 'GAP' ? `GAP /${unit}` : 'Year';

  for (const act of running) {
    const iso = resolveActivityIsoDate(act);
    if (!iso) continue;
    const dist = resolveActivityDistanceMeters(act);
    const pace = resolveActivityPaceSecsPerKm(act);
    const gap = act.gapPaceSecsPerKm && act.gapPaceSecsPerKm > 0 ? act.gapPaceSecsPerKm : pace;
    const gapEf =
      gap && gap > 120 && act.avgHr > 60
        ? Math.round((((1000 / gap) * 60) / act.avgHr) * 100) / 100
        : 0;
    const rawEf = act.efficiencyFactor > 0.4 && act.efficiencyFactor < 4 ? act.efficiencyFactor : 0;
    const ef = gapEf > 0.4 && gapEf < 4 ? gapEf : rawEf;

    let metricValue = 0;
    if (opts.colorBy === 'EF') {
      if (isSyntheticWatchlessRace(act) || ef <= 0 || act.avgHr <= 0) continue;
      metricValue = ef;
    } else if (opts.colorBy === 'GAP') {
      if (!gap || gap <= 120) continue;
      metricValue = unit === 'km' ? gap : gap * 1.609344;
    } else {
      metricValue = Number(iso.slice(0, 4)) + (Number(iso.slice(5, 7)) - 1) / 12;
    }

    let key = 'other';
    let label = 'Other';
    let order = 50;

    if (opts.groupBy === 'YEAR') {
      key = iso.slice(0, 4);
      label = key;
      order = Number(key);
    } else if (opts.groupBy === 'SEASON') {
      const s = resolveSeasonLabel(iso);
      key = s.key;
      label = s.label;
      order = s.key === 'WINTER_INDOOR' ? 1 : s.key === 'SPRING_TRACK' ? 2 : s.key === 'SUMMER_BASE' ? 3 : 4;
    } else if (opts.groupBy === 'TIME_OF_DAY') {
      const hStr = (act.startDateLocal || '').slice(11, 13);
      const h = /^\d{2}$/.test(hStr) ? Number(hStr) : 12;
      if (h < 11) {
        key = 'AM';
        label = 'AM (<11)';
        order = 1;
      } else if (h < 16) {
        key = 'MID';
        label = 'Midday';
        order = 2;
      } else {
        key = 'PM';
        label = 'PM (≥4)';
        order = 3;
      }
    } else if (opts.groupBy === 'TEMP_BAND') {
      const temp = parseTempF(act);
      if (temp === null) {
        key = 'UNKNOWN';
        label = 'No Temp';
        order = 6;
      } else if (temp < 40) {
        key = 'T_COLD';
        label = '< 40°F';
        order = 1;
      } else if (temp < 55) {
        key = 'T_COOL';
        label = '40–55°F';
        order = 2;
      } else if (temp < 70) {
        key = 'T_MILD';
        label = '55–70°F';
        order = 3;
      } else if (temp < 82) {
        key = 'T_WARM';
        label = '70–82°F';
        order = 4;
      } else {
        key = 'T_HOT';
        label = '> 82°F';
        order = 5;
      }
    } else if (opts.groupBy === 'SURFACE') {
      key = act.subType || 'Road';
      label = key;
      order = key === 'Track' ? 1 : key === 'Road' ? 2 : key === 'Trail' ? 3 : key === 'Cross Country' ? 4 : 5;
    } else if (opts.groupBy === 'DISTANCE_TIER') {
      const mi = dist / MILE_M;
      if (mi < 3.5) {
        key = 'SHORT';
        label = '< 3.5 mi';
        order = 1;
      } else if (mi < 6.5) {
        key = 'MED';
        label = '3.5–6.5 mi';
        order = 2;
      } else if (mi < 10.5) {
        key = 'MIDLONG';
        label = '6.5–10.5 mi';
        order = 3;
      } else {
        key = 'LONG';
        label = '10.5+ mi';
        order = 4;
      }
    } else {
      key = act.gearId || act.gearName || 'UNTAGGED';
      label = act.gearName || (key === 'UNTAGGED' ? 'Untagged' : key);
      order = key === 'UNTAGGED' ? 99 : 10;
    }

    const bucket = map.get(key) || { label, order, dots: [] };
    bucket.dots.push({
      activityId: act.id,
      name: act.name,
      date: iso,
      bucketKey: key,
      distanceMeters: dist,
      paceSecsPerKm: pace,
      gapSecsPerKm: gap,
      avgHr: act.avgHr || 0,
      efficiencyFactor: ef,
      metricValue,
      jitterFrac: deterministicJitter(act.id),
      isOfficialRace: isOfficialRaceActivity(act),
    });
    map.set(key, bucket);
  }

  const sortedEntries = Array.from(map.entries()).sort(
    (a, b) => a[1].order - b[1].order || b[1].dots.length - a[1].dots.length
  );
  // Keep the most recent 8 years on 14-year archives instead of dropping 2020–2026!
  const rawBuckets =
    opts.groupBy === 'YEAR' ? sortedEntries.slice(-8) : sortedEntries.slice(0, 8);

  const allPlottedVals = rawBuckets
    .flatMap(([, b]) => b.dots.map((d) => d.metricValue))
    .sort((a, c) => a - c);
  const overallMedian = allPlottedVals.length
    ? allPlottedVals[Math.floor(allPlottedVals.length / 2)]
    : 0;

  const buckets: CohortClusterBucket[] = rawBuckets.map(([key, b]) => {
    const vals = b.dots.map((d) => d.metricValue).sort((a, c) => a - c);
    const median = vals[Math.floor(vals.length / 2)] || 0;
    const deltaVsOverallPct =
      opts.colorBy !== 'RECENCY' && overallMedian > 0 && median > 0
        ? Math.round(
            (opts.colorBy === 'EF'
              ? ((median - overallMedian) / overallMedian) * 100
              : ((overallMedian - median) / overallMedian) * 100) * 10
          ) / 10
        : null;
    return {
      key,
      label: b.label,
      count: b.dots.length,
      medianMetric: Math.round(median * 100) / 100,
      deltaVsOverallPct,
      isPeak: false,
      dots: b.dots,
    };
  });

  if (buckets.length > 0 && opts.colorBy !== 'RECENCY') {
    const peak = buckets.reduce((best, cur) =>
      opts.colorBy === 'EF'
        ? cur.medianMetric > best.medianMetric
          ? cur
          : best
        : cur.medianMetric < best.medianMetric
          ? cur
          : best
    );
    peak.isPeak = true;
    const isMixedPeak = peak.dots.some((d) => {
      const src = activities.find((a) => a.id === d.activityId);
      return src && src.sportCategory !== 'Running';
    });
    const peakUnitLabel = isMixedPeak ? 'sessions' : 'runs';
    var insightSummary: string | null =
      opts.colorBy === 'EF'
        ? `${peak.label} peak cohort · Median EF ${peak.medianMetric.toFixed(2)} (${peak.count} ${peakUnitLabel})`
        : `${peak.label} fastest cohort · Median GAP ${formatPace(
            unit === 'km' ? peak.medianMetric : peak.medianMetric / 1.609344,
            unit
          )} (${peak.count} ${peakUnitLabel})`;
  } else {
    var insightSummary: string | null = null;
  }

  return {
    dimension: opts.groupBy,
    colorMode: opts.colorBy,
    metricLabel,
    buckets,
    insightSummary,
  };
}

/** Fast client-side filter + aggregate summary ribbon for 3,000–10,000 career workouts. */
export function filterAndSummarizeCareerLedger(
  activities: UnifiedActivity[],
  filter: CareerLedgerFilter
): { rows: UnifiedActivity[]; summary: CareerLedgerSummary } {
  const q = filter.searchQuery.trim().toLowerCase();
  const rows = activities.filter((act) => {
    const iso = resolveActivityIsoDate(act);
    if (filter.startIso && iso < filter.startIso) return false;
    if (filter.endIso && iso > filter.endIso) return false;
    if (filter.minDistanceMeters > 0 && resolveActivityDistanceMeters(act) < filter.minDistanceMeters) {
      return false;
    }
    if (filter.surface !== 'ALL' && act.subType !== filter.surface) return false;
    if (filter.gearId !== 'ALL' && act.gearId !== filter.gearId && act.gearName !== filter.gearId) {
      return false;
    }
    if (filter.officialOrPrOnly && !isOfficialRaceActivity(act) && (act.stravaPrCount || 0) <= 0) {
      return false;
    }
    if (q) {
      const hay = `${act.name} ${act.subType} ${act.gearName || ''} ${act.officialRaceData?.meetName || ''} ${act.quickLog?.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const decorated = rows.map((act) => ({
    act,
    iso: resolveActivityIsoDate(act),
    dist: resolveActivityDistanceMeters(act),
    pace: resolveActivityPaceSecsPerKm(act) || 9999,
  }));
  decorated.sort((a, b) => {
    if (filter.sortBy === 'DATE_ASC') return a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0;
    if (filter.sortBy === 'DIST_ASC') return a.dist - b.dist;
    if (filter.sortBy === 'DIST_DESC') return b.dist - a.dist;
    if (filter.sortBy === 'PACE_ASC') return a.pace - b.pace;
    if (filter.sortBy === 'PACE_DESC') return b.pace - a.pace;
    if (filter.sortBy === 'HR_ASC') return (a.act.avgHr || 999) - (b.act.avgHr || 999);
    if (filter.sortBy === 'HR_DESC') return (b.act.avgHr || 0) - (a.act.avgHr || 0);
    if (filter.sortBy === 'EF_ASC') return (a.act.efficiencyFactor || 99) - (b.act.efficiencyFactor || 99);
    if (filter.sortBy === 'EF_DESC') return (b.act.efficiencyFactor || 0) - (a.act.efficiencyFactor || 0);
    if (filter.sortBy === 'TSS_ASC') return (a.act.trainingLoad || 0) - (b.act.trainingLoad || 0);
    if (filter.sortBy === 'TSS_DESC') return (b.act.trainingLoad || 0) - (a.act.trainingLoad || 0);
    return b.iso < a.iso ? -1 : b.iso > a.iso ? 1 : 0;
  });
  const sortedRows = decorated.map((d) => d.act);

  let totalDistanceMeters = 0;
  let totalMovingSecs = 0;
  let totalElevGainMeters = 0;
  let gapWeightedSum = 0;
  let gapWeight = 0;
  let hrSum = 0;
  let hrCount = 0;
  let zLow = 0;
  let zMod = 0;
  let zHigh = 0;

  let runGapWeightedSum = 0;
  let runGapWeight = 0;
  for (const act of sortedRows) {
    const d = resolveActivityDistanceMeters(act);
    const secs = resolveActivityDurationSecs(act);
    totalDistanceMeters += d;
    totalMovingSecs += secs;
    totalElevGainMeters += act.elevationGainMeters || 0;
    const gap = act.gapPaceSecsPerKm && act.gapPaceSecsPerKm > 0 ? act.gapPaceSecsPerKm : resolveActivityPaceSecsPerKm(act);
    if (gap && gap > 100 && d > 0) {
      gapWeightedSum += gap * d;
      gapWeight += d;
      if (act.sportCategory === 'Running') {
        runGapWeightedSum += gap * d;
        runGapWeight += d;
      }
    }
    if (!isSyntheticWatchlessRace(act) && act.avgHr > 0) {
      hrSum += act.avgHr;
      hrCount += 1;
    }
    const z = act.zoneSecs?.hr?.some((s) => s > 0)
      ? act.zoneSecs.hr
      : act.zoneSecs?.pace?.some((s) => s > 0)
        ? act.zoneSecs.pace
        : act.zoneSecs?.power;
    if (z && z.some((s) => s > 0)) {
      zLow += (z[0] || 0) + (z[1] || 0);
      zMod += (z[2] || 0) + (z[3] || 0);
      zHigh += (z[4] || 0) + (z[5] || 0) + (z[6] || 0);
    }
  }

  const zTot = zLow + zMod + zHigh;
  const zoneLowPct = zTot > 0 ? Math.round((zLow / zTot) * 100) : 0;
  const zoneModPct = zTot > 0 ? Math.round((zMod / zTot) * 100) : 0;
  const zoneHighPct = zTot > 0 ? Math.max(0, 100 - zoneLowPct - zoneModPct) : 0;

  return {
    rows: sortedRows,
    summary: {
      runCount: sortedRows.length,
      totalDistanceMeters,
      totalMovingSecs,
      totalElevGainMeters,
      avgGapSecsPerKm:
        runGapWeight > 0
          ? runGapWeightedSum / runGapWeight
          : gapWeight > 0
            ? gapWeightedSum / gapWeight
            : null,
      avgHr: hrCount > 0 ? Math.round(hrSum / hrCount) : null,
      zoneLowPct,
      zoneModPct,
      zoneHighPct,
      hasZoneData: zTot > 0,
    },
  };
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializeCareerLedgerCsv(
  rows: UnifiedActivity[],
  distanceUnit: DistanceUnit
): string {
  const header = ['Date', 'Activity', 'Source', 'Surface', `Distance (${distanceUnit})`, 'Duration', `Pace (/${distanceUnit})`, 'Avg HR', 'EF', 'TSS', 'Gear'];
  const lines = [header.join(',')];
  for (const act of rows) {
    const d = resolveActivityDistanceMeters(act);
    const secs = resolveActivityDurationSecs(act);
    const pace = resolveActivityPaceSecsPerKm(act);
    lines.push(
      [
        resolveActivityIsoDate(act),
        act.name,
        resolveActivitySourceTag(act),
        act.subType,
        formatDistance(d, distanceUnit, 2).replace(/\s*(mi|km)$/, ''),
        formatStopwatch(Math.round(secs)),
        pace ? formatPace(pace, distanceUnit).replace(/\s*\/(mi|km)$/, '') : '',
        act.avgHr > 0 ? Math.round(act.avgHr) : '',
        act.efficiencyFactor > 0.4 ? act.efficiencyFactor.toFixed(2) : '',
        act.trainingLoad > 0 ? Math.round(act.trainingLoad) : '',
        act.gearName || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}
