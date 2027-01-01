import type {
  AthleteGearItem,
  DistanceUnit,
  ShoeIntelligenceRow,
  UnifiedActivity,
} from '../types';
import {
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
} from './retrospectiveEngine';

const MILE_M = 1609.344;

function median(vals: number[]): number | null {
  if (vals.length === 0) return null;
  const sorted = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Computes Shoe Rotation Intelligence: real cumulative mileage, HR-matched efficiency delta
 * (`sec/unit` vs daily trainer baseline), and cushion fade drift alerts past high mileage.
 */
export function computeShoeRotationIntelligence(
  activities: UnifiedActivity[],
  gearItems: AthleteGearItem[] | undefined,
  unit: DistanceUnit
): ShoeIntelligenceRow[] {
  const unitFactor = unit === 'km' ? 1000 : MILE_M;
  const byId = new Map<
    string,
    {
      gearId: string;
      name: string;
      distanceMeters: number;
      maxMeters: number;
      runCount: number;
      isRetired: boolean;
      isTrail: boolean;
      speedPerHrSamples: number[];
      earlyDrifts: number[];
      lateDrifts: number[];
    }
  >();

  // Seed from configured gearItems
  for (const g of gearItems || []) {
    if (g.type !== 'SHOE') continue;
    byId.set(g.id, {
      gearId: g.id,
      name: g.name,
      distanceMeters: Number(g.distanceMeters || 0),
      maxMeters: Number(g.maxRecommendedMeters || 400 * MILE_M),
      runCount: 0,
      isRetired: Boolean(g.retired),
      isTrail: /trail|tecton|speedgoat|peregrine|cascadia|mafate|trabuco/i.test(g.name),
      speedPerHrSamples: [],
      earlyDrifts: [],
      lateDrifts: [],
    });
  }

  // Track running mileage & HR-matched efficiency per shoe
  const running = [...activities]
    .filter((a) => a.sportCategory === 'Running')
    .sort((a, b) => (a.startDateLocal || '').localeCompare(b.startDateLocal || ''));

  const runningCumByShoe = new Map<string, number>();

  for (const act of running) {
    const key = act.gearId || (act.gearName ? `name:${act.gearName.toLowerCase()}` : '');
    if (!key) continue;
    let entry = byId.get(key);
    if (!entry) {
      const label = act.gearName || 'Running Shoe';
      entry = {
        gearId: key,
        name: label,
        distanceMeters: 0,
        maxMeters: /vaporfly|alphafly|metaspeed|adios pro|cielo|endorphin pro/i.test(label)
          ? 250 * MILE_M
          : 400 * MILE_M,
        runCount: 0,
        isRetired: false,
        isTrail:
          act.subType === 'Trail' ||
          /trail|tecton|speedgoat|peregrine|cascadia|mafate/i.test(label),
        speedPerHrSamples: [],
        earlyDrifts: [],
        lateDrifts: [],
      };
      byId.set(key, entry);
    }

    const d = resolveActivityDistanceMeters(act);
    const t = resolveActivityDurationSecs(act);
    const cumBefore = runningCumByShoe.get(key) || 0;
    runningCumByShoe.set(key, cumBefore + d);
    entry.runCount += 1;
    // Prefer computed activity sum if gearItem didn't carry authoritative odometer
    if (!(gearItems || []).some((g) => g.id === key && g.distanceMeters > 0)) {
      entry.distanceMeters += d;
    }

    if (act.environment === 'OUTDOOR' && d >= 3000 && t > 600 && act.avgHr >= 115 && act.avgHr <= 190) {
      const speedMps = d / t;
      entry.speedPerHrSamples.push(speedMps / act.avgHr);
    }

    if (
      d >= 8000 &&
      Number.isFinite(act.aerobicDecouplingPct) &&
      act.aerobicDecouplingPct > -5 &&
      act.aerobicDecouplingPct < 25
    ) {
      if (cumBefore < 150 * MILE_M) entry.earlyDrifts.push(act.aerobicDecouplingPct);
      else if (cumBefore >= 260 * MILE_M) entry.lateDrifts.push(act.aerobicDecouplingPct);
    }
  }

  const allEntries = Array.from(byId.values()).sort((a, b) => b.distanceMeters - a.distanceMeters);
  if (allEntries.length === 0) return [];

  // Baseline = median efficiency across non-trail shoes (or highest-mileage shoe)
  const nonTrailSamples = allEntries
    .filter((e) => !e.isTrail)
    .flatMap((e) => e.speedPerHrSamples);
  const baselineRatio = median(nonTrailSamples);
  const refHr = 152;

  const rows: ShoeIntelligenceRow[] = allEntries.map((e) => {
    const wearPct = Math.min(130, Math.round((e.distanceMeters / Math.max(1, e.maxMeters)) * 100));
    const shoeRatio = median(e.speedPerHrSamples);
    let effDeltaSecsPerUnit: number | null = null;
    if (baselineRatio && shoeRatio && e.speedPerHrSamples.length >= 2) {
      const basePace = unitFactor / (baselineRatio * refHr);
      const shoePace = unitFactor / (shoeRatio * refHr);
      effDeltaSecsPerUnit = Math.round((shoePace - basePace) * 10) / 10;
    }

    const earlyD = median(e.earlyDrifts);
    const lateD = median(e.lateDrifts);
    const driftDeltaPct =
      earlyD !== null && lateD !== null ? Math.round((lateD - earlyD) * 10) / 10 : null;
    const retireSoon = !e.isRetired && (wearPct >= 85 || (driftDeltaPct !== null && driftDeltaPct >= 2.5));

    let efficiencyNote = e.isTrail ? 'Trail baseline' : 'Steady daily baseline';
    if (e.isRetired) {
      efficiencyNote = 'Retired';
    } else if (retireSoon && driftDeltaPct !== null && driftDeltaPct >= 2.5) {
      efficiencyNote = `+${driftDeltaPct.toFixed(1)}% drift past ${Math.round((e.maxMeters * 0.75) / unitFactor)} ${unit} · Retire soon`;
    } else if (retireSoon) {
      efficiencyNote = `${wearPct}% worn · Retire soon`;
    } else if (effDeltaSecsPerUnit !== null && Math.abs(effDeltaSecsPerUnit) >= 1) {
      efficiencyNote = `${effDeltaSecsPerUnit > 0 ? '+' : '−'}${Math.abs(effDeltaSecsPerUnit).toFixed(0)} s/${unit} at same HR`;
    }

    return {
      gearId: e.gearId,
      name: e.name,
      distanceMeters: Math.round(e.distanceMeters),
      maxRecommendedMeters: Math.round(e.maxMeters),
      wearPct,
      runCount: e.runCount,
      efficiencyDeltaSecsPerUnit: effDeltaSecsPerUnit,
      efficiencyNote,
      driftDeltaPct,
      retireSoon,
      isRetired: e.isRetired,
      isFastestPair: false,
      isTrail: e.isTrail,
    };
  });

  // Mark fastest active pair
  const fastest = rows
    .filter((r) => !r.isRetired && r.efficiencyDeltaSecsPerUnit !== null && r.efficiencyDeltaSecsPerUnit < -0.5)
    .sort((a, b) => (a.efficiencyDeltaSecsPerUnit || 0) - (b.efficiencyDeltaSecsPerUnit || 0))[0];
  if (fastest) fastest.isFastestPair = true;

  return rows;
}
