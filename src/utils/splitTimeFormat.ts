/**
 * Canonical Track & Field Split Formatting, Event Lap Rules & 400m Oval Kinematics.
 *
 * - Splits < 90.0s render as `:ss.s` (e.g., `:11.8`, `:58.4`, `:64.2`, `:89.9`).
 * - Splits >= 90.0s render as `m:ss.s` (e.g., `1:30.0`, `2:04.5`, `4:32.8`).
 * - Race events enforce exact max split counts (e.g., 800m = 2 splits, 1600m = 4 splits,
 *   100m/200m/400m = 1 finish split) and support Relays (4x100, 4x400, 4x800, 4x1600,
 *   4xMile, SMR, DMR) plus true Mile (409m 1st lap, -9m waterfall) & 1500m (300m 1st lap).
 * - 400m oval geometry supports concentric lanes, 110mH chute start, Mile -9m start,
 *   and 1500m 300m-waterfall start with zero jump when the gun fires.
 */

export interface RaceEventSplitConfig {
  eventCode: string;
  label: string;
  distanceMeters: number;
  maxSplits: number;
  splitLabels: string[];
  estLapMs: number;
  isRelay?: boolean;
  /** Individual leg distances in meters for relay events (Legs 1..4) */
  legDistancesMeters?: number[];
  firstLapMeters?: number;
  /** Offset in meters relative to Start/Finish along the 400m oval (-9 for Mile, +100 for 1500m) */
  startOffsetMeters?: number;
}

export const STANDARD_TRACK_EVENT_CONFIGS: ReadonlyArray<RaceEventSplitConfig> = [
  { eventCode: '100m', label: '100m Dash', distanceMeters: 100, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 48_000 },
  { eventCode: '100mH', label: '100m Hurdles', distanceMeters: 100, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 56_000 },
  { eventCode: '110mH', label: '110m Hurdles', distanceMeters: 110, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 56_000 },
  { eventCode: '200m', label: '200m Dash', distanceMeters: 200, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 50_000 },
  { eventCode: '300mH', label: '300m Hurdles', distanceMeters: 300, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 58_000 },
  { eventCode: '400m', label: '400m Dash', distanceMeters: 400, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 54_000 },
  { eventCode: '800m', label: '800m Run', distanceMeters: 800, maxSplits: 2, splitLabels: ['400m', '800m'], estLapMs: 62_000 },
  {
    eventCode: '1500m',
    label: '1500m Run',
    distanceMeters: 1500,
    maxSplits: 4,
    firstLapMeters: 300,
    startOffsetMeters: 100,
    splitLabels: ['300m', '700m', '1100m', '1500m'],
    estLapMs: 68_000,
  },
  { eventCode: '1600m', label: '1600m Run', distanceMeters: 1600, maxSplits: 4, firstLapMeters: 400, splitLabels: ['400m', '800m', '1200m', '1600m'], estLapMs: 70_000 },
  {
    eventCode: 'Mile',
    label: '1 Mile Run',
    distanceMeters: 1609,
    maxSplits: 4,
    firstLapMeters: 409,
    startOffsetMeters: -9,
    splitLabels: ['409m', '809m', '1209m', 'Mile'],
    estLapMs: 70_000,
  },
  {
    eventCode: '3000m',
    label: '3000m Run',
    distanceMeters: 3000,
    maxSplits: 8,
    firstLapMeters: 200,
    startOffsetMeters: 200,
    splitLabels: ['200m', '600m', '1000m', '1400m', '1800m', '2200m', '2600m', '3000m'],
    estLapMs: 74_000,
  },
  {
    eventCode: '3200m',
    label: '3200m Run',
    distanceMeters: 3200,
    maxSplits: 8,
    firstLapMeters: 400,
    splitLabels: ['400m', '800m', '1200m', '1600m', '2000m', '2400m', '2800m', '3200m'],
    estLapMs: 76_000,
  },
  {
    eventCode: '5000m',
    label: '5000m Run',
    distanceMeters: 5000,
    maxSplits: 13,
    firstLapMeters: 200,
    startOffsetMeters: 200,
    splitLabels: [
      '200m', '600m', '1000m', '1400m', '1800m', '2200m',
      '2600m', '3000m', '3400m', '3800m', '4200m', '4600m', '5000m',
    ],
    estLapMs: 78_000,
  },
  {
    eventCode: '4x100m',
    label: '4×100m Relay',
    distanceMeters: 400,
    maxSplits: 4,
    isRelay: true,
    legDistancesMeters: [100, 100, 100, 100],
    splitLabels: ['Leg 1 (100m)', 'Leg 2 (100m)', 'Leg 3 (100m)', 'Anchor (100m)'],
    estLapMs: 46_000,
  },
  {
    eventCode: '4x200m',
    label: '4×200m Relay',
    distanceMeters: 800,
    maxSplits: 4,
    isRelay: true,
    legDistancesMeters: [200, 200, 200, 200],
    splitLabels: ['Leg 1 (200m)', 'Leg 2 (200m)', 'Leg 3 (200m)', 'Anchor (200m)'],
    estLapMs: 52_000,
  },
  {
    eventCode: '4x400m',
    label: '4×400m Relay',
    distanceMeters: 1600,
    maxSplits: 4,
    isRelay: true,
    legDistancesMeters: [400, 400, 400, 400],
    splitLabels: ['Leg 1 (400m)', 'Leg 2 (400m)', 'Leg 3 (400m)', 'Anchor (400m)'],
    estLapMs: 56_000,
  },
  {
    eventCode: '4x800m',
    label: '4×800m Relay',
    distanceMeters: 3200,
    maxSplits: 4,
    isRelay: true,
    legDistancesMeters: [800, 800, 800, 800],
    splitLabels: ['Leg 1 (800m)', 'Leg 2 (800m)', 'Leg 3 (800m)', 'Anchor (800m)'],
    estLapMs: 65_000,
  },
  {
    eventCode: '4x1600m',
    label: '4×1600m Relay',
    distanceMeters: 6400,
    maxSplits: 4,
    isRelay: true,
    legDistancesMeters: [1600, 1600, 1600, 1600],
    splitLabels: ['Leg 1 (1600m)', 'Leg 2 (1600m)', 'Leg 3 (1600m)', 'Anchor (1600m)'],
    estLapMs: 72_000,
  },
  {
    eventCode: '4xMile',
    label: '4×Mile Relay',
    distanceMeters: 6437,
    maxSplits: 4,
    isRelay: true,
    legDistancesMeters: [1609, 1609, 1609, 1609],
    firstLapMeters: 409,
    startOffsetMeters: -9,
    splitLabels: ['Leg 1 (Mile)', 'Leg 2 (Mile)', 'Leg 3 (Mile)', 'Anchor (Mile)'],
    estLapMs: 72_000,
  },
  {
    eventCode: 'SMR',
    label: 'SMR (200-200-400-800)',
    distanceMeters: 1600,
    maxSplits: 4,
    isRelay: true,
    legDistancesMeters: [200, 200, 400, 800],
    splitLabels: ['Leg 1 (200m)', 'Leg 2 (200m)', 'Leg 3 (400m)', 'Anchor (800m)'],
    estLapMs: 58_000,
  },
  {
    eventCode: 'DMR',
    label: 'DMR (1200-400-800-1600)',
    distanceMeters: 4000,
    maxSplits: 4,
    isRelay: true,
    legDistancesMeters: [1200, 400, 800, 1600],
    splitLabels: ['Leg 1 (1200m)', 'Leg 2 (400m)', 'Leg 3 (800m)', 'Anchor (1600m)'],
    estLapMs: 68_000,
  },
];

/**
 * Formats a track split duration in seconds:
 * - < 90 seconds  => `:ss.s` (e.g. `:08.4`, `:58.2`, `:89.9`)
 * - >= 90 seconds => `m:ss.s` (e.g. `1:30.0`, `2:04.5`, `10:12.4`)
 */
export function formatTrackSplitTime(rawSeconds: number): string {
  const safeSecs = Number.isFinite(rawSeconds) ? Math.max(0, rawSeconds) : 0;
  const roundedTenths = Math.round(safeSecs * 10);
  if (roundedTenths < 900) {
    const wholeSecs = Math.floor(roundedTenths / 10);
    const tenths = roundedTenths % 10;
    return `:${String(wholeSecs).padStart(2, '0')}.${tenths}`;
  }
  const totalSecs = Math.floor(roundedTenths / 10);
  const tenths = roundedTenths % 10;
  const mins = Math.floor(totalSecs / 60);
  const remSecs = totalSecs % 60;
  return `${mins}:${String(remSecs).padStart(2, '0')}.${tenths}`;
}

/**
 * Formats live chronometer display from milliseconds using the same <90s / >=90s rule.
 */
export function formatTrackClockDisplay(elapsedMs: number): string {
  const safeMs = Math.max(0, Math.floor(elapsedMs));
  const totalTenths = Math.floor(safeMs / 100);
  if (totalTenths < 900) {
    const wholeSecs = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    return `:${String(wholeSecs).padStart(2, '0')}.${tenths}`;
  }
  const totalSecs = Math.floor(totalTenths / 10);
  const tenths = totalTenths % 10;
  const mins = Math.floor(totalSecs / 60);
  const remSecs = totalSecs % 60;
  return `${mins}:${String(remSecs).padStart(2, '0')}.${tenths}`;
}

/**
 * Resolves exact maxSplits, relay flags, and lap labels for any track event string.
 */
export function getRaceEventSplitConfig(eventCode: string): RaceEventSplitConfig {
  const norm = eventCode.trim().toLowerCase().replace(/×/g, 'x');
  if (norm.includes('smr') || norm.includes('sprint medley')) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === 'SMR')!;
  }
  if (norm.includes('dmr') || norm.includes('distance medley')) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === 'DMR')!;
  }
  if (norm.includes('4xmile') || norm.includes('4x mile') || norm.includes('4 x mile')) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4xMile')!;
  }
  if (norm.includes('4x1600') || norm.includes('4 x 1600')) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x1600m')!;
  }
  if (norm.includes('4x100')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x100m')!;
  if (norm.includes('4x200')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x200m')!;
  if (norm.includes('4x400')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x400m')!;
  if (norm.includes('4x800')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x800m')!;
  if (norm.includes('5000') || norm.includes('5k')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '5000m')!;
  if (norm.includes('3200') || norm.includes('2 mile') || norm.includes('2mi')) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '3200m')!;
  }
  if (norm.includes('3000') || norm.includes('3k')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '3000m')!;
  if (norm.includes('1600')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '1600m')!;
  if (norm.includes('mile')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === 'Mile')!;
  if (norm.includes('1500')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '1500m')!;
  if (norm.includes('800')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '800m')!;
  if (norm.includes('400')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '400m')!;
  if (norm.includes('300')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '300mH')!;
  if (norm.includes('200')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '200m')!;
  if (norm.includes('110')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '110mH')!;
  if (norm.includes('100') && norm.includes('h')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '100mH')!;
  if (norm.includes('100') || norm.includes('60')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '100m')!;

  const mMatch = norm.match(/(\d{2,5})/);
  const meters = mMatch ? Number(mMatch[1]) : 400;
  const laps = Math.max(1, Math.round(meters / 400));
  return {
    eventCode: eventCode.trim() || `${meters}m`,
    label: eventCode.trim() || `${meters}m`,
    distanceMeters: meters,
    maxSplits: laps,
    splitLabels:
      laps === 1
        ? ['Finish']
        : Array.from({ length: laps }, (_, idx) => `${(idx + 1) * 400}m`),
    estLapMs: 66_000,
  };
}

/** Parses "L4", "Lane 3", "Hip 2" into a 0-based lane index (0..7) */
export function parseLaneIndex(laneOrHip?: string, fallbackIdx = 0): number {
  if (laneOrHip) {
    const m = laneOrHip.match(/(\d+)/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 1) return Math.min(7, n - 1);
    }
  }
  return Math.min(7, Math.max(0, fallbackIdx));
}

// 400m Oval Track SVG Geometry (viewBox 0 0 360 144)
const OVAL_CX1 = 105;
const OVAL_CX2 = 255;
const OVAL_CY = 70;
const OVAL_BASE_R = 44; // Inner rail radius (Lane 1 sits around 45.5, Lane 6 around 56.5)
const OVAL_LANE_STEP = 2.2;
const OVAL_STRAIGHT = OVAL_CX2 - OVAL_CX1; // 150 (= 100m straightaway)
const OVAL_CURVE_REF = Math.PI * 50; // ~157.08
const OVAL_PERIM_REF = 2 * OVAL_STRAIGHT + 2 * OVAL_CURVE_REF; // ~614.16

/**
 * Exact normalized perimeter coordinate `u` of the Start/Finish line at `(255, 120)`.
 * Advancing `u` positively moves runners counter-clockwise:
 *   right curve -> top backstretch -> left curve -> home straight -> `(255, 120)`.
 */
export const OVAL_START_FINISH_U =
  (OVAL_STRAIGHT + OVAL_CURVE_REF + OVAL_STRAIGHT) / OVAL_PERIM_REF;

/**
 * Maps normalized perimeter coordinate `u` (0..1) and optional 0-based laneIndex (0..7)
 * onto concentric lanes of the 400m track oval.
 */
export function pointOn400mOval(u: number, laneIndex = 2): { x: number; y: number } {
  const r = OVAL_BASE_R + Math.min(7, Math.max(0, laneIndex)) * OVAL_LANE_STEP;
  const curve = Math.PI * r;
  const perim = 2 * OVAL_STRAIGHT + 2 * curve;
  let d = (((u % 1) + 1) % 1) * perim;
  if (d < OVAL_STRAIGHT) return { x: OVAL_CX2 - d, y: OVAL_CY - r };
  d -= OVAL_STRAIGHT;
  if (d < curve) {
    const a = -Math.PI / 2 - (d / curve) * Math.PI;
    return { x: OVAL_CX1 + r * Math.cos(a), y: OVAL_CY + r * Math.sin(a) };
  }
  d -= curve;
  if (d < OVAL_STRAIGHT) return { x: OVAL_CX1 + d, y: OVAL_CY + r };
  d -= OVAL_STRAIGHT;
  const a = Math.PI / 2 - (d / curve) * Math.PI;
  return { x: OVAL_CX2 + r * Math.cos(a), y: OVAL_CY + r * Math.sin(a) };
}

/**
 * Computes smooth counter-clockwise position `u` on the 400m oval for any event,
 * respecting event-specific start lines (Mile -9m, 1500m 300m-waterfall, 200m/300mH/400m lane stagger)
 * with zero jump at t=0.
 */
export function computeOvalRunnerProgressU(params: {
  elapsedMs: number;
  runnerIndex: number;
  splitsRecorded: number;
  maxSplits: number;
  estLapMs?: number;
  distanceMeters?: number;
  eventCode?: string;
  laneIndex?: number;
}): number {
  const {
    elapsedMs,
    runnerIndex,
    splitsRecorded,
    maxSplits,
    estLapMs = 66_000,
    distanceMeters = 400,
    eventCode = '',
    laneIndex = runnerIndex,
  } = params;

  const cfg = eventCode ? getRaceEventSplitConfig(eventCode) : null;
  const effectiveDist = cfg?.distanceMeters ?? distanceMeters;

  // Finished runners rest cleanly right past the finish line
  if (maxSplits > 0 && splitsRecorded >= maxSplits) {
    return (OVAL_START_FINISH_U + 0.015 + runnerIndex * 0.006) % 1;
  }

  let startU = OVAL_START_FINISH_U;
  if (cfg?.startOffsetMeters !== undefined) {
    // e.g. Mile = -9m (-0.0225 behind finish), 1500m = +100m (+0.25 ahead of finish), 3000m/5000m = +200m
    startU = (OVAL_START_FINISH_U + cfg.startOffsetMeters / 400 + 1) % 1;
  } else if (effectiveDist === 100 || effectiveDist === 110) {
    startU = (OVAL_START_FINISH_U - 0.25 + 1) % 1;
  } else if (effectiveDist === 200) {
    // 200m staggered curve start
    startU = (OVAL_START_FINISH_U - 0.5 + laneIndex * 0.008 + 1) % 1;
  } else if (effectiveDist === 300) {
    // 300mH staggered backstretch start
    startU = (OVAL_START_FINISH_U - 0.75 + laneIndex * 0.01 + 1) % 1;
  } else if (effectiveDist === 400 || cfg?.eventCode === '4x200m' || cfg?.eventCode === '4x400m') {
    // 400m / 4x200m / 4x400m lane stagger
    startU = (OVAL_START_FINISH_U + laneIndex * 0.014 + 1) % 1;
  }

  // Waterfall races stack gently; laned sprints sit directly on their lane mark
  const isLanedSprint =
    effectiveDist <= 400 ||
    cfg?.eventCode === '4x100m' ||
    cfg?.eventCode === '4x200m' ||
    cfg?.eventCode === '4x400m';
  const packOffset = isLanedSprint ? 0 : runnerIndex * 0.004;

  if (elapsedMs <= 0) {
    return (startU - packOffset + 1) % 1;
  }

  const paceFactor = Math.max(0.84, 1 - runnerIndex * 0.022);
  const lapProgress = (elapsedMs / Math.max(12_000, estLapMs)) * paceFactor;
  return (startU - packOffset + lapProgress + 1) % 1;
}

/**
 * Exact (x, y) SVG coordinates for any track runner, including straightaway chute starts
 * (110mH begins on the bottom-left 110m chute at x=82, NOT the finish line; 100m/100mH at x=105).
 */
export function pointForTrackEvent(params: {
  eventCode: string;
  elapsedMs: number;
  runnerIndex: number;
  laneIndex: number;
  splitsRecorded: number;
  maxSplits: number;
  estLapMs?: number;
  distanceMeters?: number;
}): { x: number; y: number } {
  const {
    eventCode,
    elapsedMs,
    runnerIndex,
    laneIndex,
    splitsRecorded,
    maxSplits,
    estLapMs,
    distanceMeters,
  } = params;
  const cfg = getRaceEventSplitConfig(eventCode);
  const clampedLane = Math.min(7, Math.max(0, laneIndex));
  const laneY = OVAL_CY + OVAL_BASE_R + clampedLane * OVAL_LANE_STEP;

  // Straightaway events (100m, 100mH, 110mH): linear motion along home straight / 110m chute
  if (cfg.eventCode === '110mH' || cfg.eventCode === '100m' || cfg.eventCode === '100mH') {
    const startX = cfg.eventCode === '110mH' ? 84 : OVAL_CX1; // 110mH starts 10m further back in the chute!
    const finishX = OVAL_CX2;
    if (maxSplits > 0 && splitsRecorded >= maxSplits) {
      return { x: finishX + 8 + runnerIndex * 2.5, y: laneY };
    }
    if (elapsedMs <= 0) {
      return { x: startX, y: laneY };
    }
    const raceEstMs = cfg.eventCode === '100m' ? 12_000 : 15_000;
    const paceFactor = Math.max(0.86, 1 - runnerIndex * 0.02);
    const frac = Math.min(1.03, (elapsedMs / raceEstMs) * paceFactor);
    return { x: startX + (finishX - startX) * frac, y: laneY };
  }

  const u = computeOvalRunnerProgressU({
    elapsedMs,
    runnerIndex,
    splitsRecorded,
    maxSplits,
    estLapMs: estLapMs ?? cfg.estLapMs,
    distanceMeters: distanceMeters ?? cfg.distanceMeters,
    eventCode: cfg.eventCode,
    laneIndex: clampedLane,
  });
  return pointOn400mOval(u, clampedLane);
}
