/**
 * Pure numerical and data-honesty helpers for Trackside Atelier v5.0.
 * Zero React dependencies — shared across Coach Home, Stopwatch, Meet Day, Physiology, and Roster.
 */

export interface LargestRemainderZoneMix {
  easyPct: number;
  modPct: number;
  hardPct: number;
  totalMins: number;
  zonePcts: readonly [number, number, number, number, number, number];
}

function roundLargestRemainder(values: readonly number[], targetSum = 100): number[] {
  const total = values.reduce((acc, v) => acc + Math.max(0, v), 0);
  if (total <= 0) return values.map(() => 0);

  const exact = values.map((v) => (Math.max(0, v) / total) * targetSum);
  const floors = exact.map((e) => Math.floor(e));
  let remainder = targetSum - floors.reduce((acc, f) => acc + f, 0);

  const indices = exact
    .map((e, i) => ({ i, frac: e - floors[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);

  for (let k = 0; k < indices.length && remainder > 0; k++) {
    floors[indices[k].i] += 1;
    remainder -= 1;
  }
  return floors;
}

/**
 * Computes 3-tier (Easy / Quality / Peak) and 6-zone integer percentages using
 * largest-remainder rounding so Easy + Quality + Peak ALWAYS equals 100% when total > 0.
 * Fixes the 70 / 28 / 1 = 99% rounding bug -> 70 / 28 / 2 = 100%.
 */
export function computeLargestRemainderZoneMix(
  totalsSecs: readonly number[]
): LargestRemainderZoneMix {
  const z = [0, 1, 2, 3, 4, 5].map((i) => Math.max(0, Number(totalsSecs[i] || 0)));
  const totalSecs = z.reduce((acc, v) => acc + v, 0);
  const totalMins = z.reduce((acc, v) => acc + Math.round(v / 60), 0);

  if (totalSecs <= 0) {
    return {
      easyPct: 0,
      modPct: 0,
      hardPct: 0,
      totalMins: 0,
      zonePcts: [0, 0, 0, 0, 0, 0],
    };
  }

  const easySecs = z[0] + z[1];
  const modSecs = z[2] + z[3];
  const hardSecs = z[4] + z[5];
  const [easyPct, modPct, hardPct] = roundLargestRemainder([easySecs, modSecs, hardSecs], 100);
  const zRounded = roundLargestRemainder(z, 100);

  return {
    easyPct,
    modPct,
    hardPct,
    totalMins,
    zonePcts: [zRounded[0], zRounded[1], zRounded[2], zRounded[3], zRounded[4], zRounded[5]],
  };
}

export interface CanonicalPmcSnapshot {
  ctl: number;
  atl: number;
  tsb: number;
  ctlText: string;
  atlText: string;
  tsbText: string;
  equationLabel: string;
}

/**
 * Formats CTL, ATL, and TSB at consistent 1-decimal precision where
 * TSB is strictly derived from rounded CTL - rounded ATL so displayed arithmetic
 * ALWAYS reconciles (e.g. 40.5 - 36.2 = +4.3, never 41 - 36 = +4).
 */
export function formatCanonicalPmcSnapshot(rawCtl: number, rawAtl: number): CanonicalPmcSnapshot {
  const ctl = Number((Number.isFinite(rawCtl) ? rawCtl : 0).toFixed(1));
  const atl = Number((Number.isFinite(rawAtl) ? rawAtl : 0).toFixed(1));
  const tsb = Number((ctl - atl).toFixed(1));
  const ctlText = ctl.toFixed(1);
  const atlText = atl.toFixed(1);
  const tsbText = tsb > 0 ? `+${tsb.toFixed(1)}` : tsb.toFixed(1);
  return {
    ctl,
    atl,
    tsb,
    ctlText,
    atlText,
    tsbText,
    equationLabel: `${ctlText} − ${atlText}`,
  };
}

/**
 * Returns honest ± uncertainty whisker duration (in seconds) for race projections.
 * Uncertainty widens at longer race distances and when recent weekly volume is lower.
 */
export function computeRaceProjectionWhiskerSecs(
  distanceId: '5k' | '10k' | 'half' | string,
  weeklyMiles: number
): number {
  const baseById: Record<string, number> = {
    '5k': 18,
    '10k': 55,
    half: 165,
    marathon: 420,
  };
  const id = distanceId.toLowerCase();
  const base = baseById[id] ?? 30;
  const volFactor = weeklyMiles > 0 && weeklyMiles < 30 ? 1.15 : weeklyMiles >= 50 ? 0.9 : 1;
  return Math.round(base * volFactor);
}

export function formatWhiskerDelta(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `± ${mins}:${String(rem).padStart(2, '0')}`;
}

const EVENT_PREFIX_RE =
  /^(5000m|5k|3200m|3000msc|2000msc|3000m|mile|1600m|1500m|800m|400mh|400m|300mh|200m|110mh|100mh|100m|60mh|60m|4x\d+m?|dmr|smr|lj|tj|hj|pv|sp|dt|discus|jt|javelin|ht|hammer|wt)\s+(.+)$/i;

function normalizeEventToken(raw: string): string {
  const token = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (token === '5k' || token === '5000') return '5000m';
  if (token === 'dt' || token === 'discus') return 'discus';
  if (token === 'jt' || token === 'javelin') return 'javelin';
  if (token === 'ht' || token === 'hammer') return 'hammer';
  return token;
}

/**
 * Returns an athlete's seed mark ONLY if `seedMarkOrFtp` has no conflicting event prefix
 * or its event prefix matches `eventCode`.
 * Prevents a 5000m PR (e.g. "5000m 16:42.30") from appearing as a 1600m or 800m seed.
 */
export function resolveEventMatchedSeedMark(
  seedMarkOrFtp: string | undefined | null,
  eventCode: string
): string {
  const raw = (seedMarkOrFtp || '').trim();
  if (!raw || raw.toUpperCase() === 'NT' || raw.toUpperCase() === 'NM') return 'NT';

  const m = raw.match(EVENT_PREFIX_RE);
  if (!m) return raw;

  const prefixNorm = normalizeEventToken(m[1]);
  const targetNorm = normalizeEventToken(eventCode);
  if (prefixNorm !== targetNorm) return 'NT';
  return m[2].trim() || 'NT';
}

/**
 * Returns true when `seedMarkOrFtp` matches `eventCode` or carries no conflicting event prefix.
 */
export function isSeedMarkCompatibleWithEvent(
  seedMarkOrFtp: string | undefined | null,
  eventCode: string
): boolean {
  const raw = (seedMarkOrFtp || '').trim();
  if (!raw) return false;
  const m = raw.match(EVENT_PREFIX_RE);
  if (!m) return true;
  return normalizeEventToken(m[1]) === normalizeEventToken(eventCode);
}
