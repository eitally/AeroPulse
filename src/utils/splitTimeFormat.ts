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
 * Builds a canonical 400m-oval interval config for non-standard/practice distances
 * (e.g., 300m flat, 500m, 600m, 1000m, 1200m, 2000m, or arbitrary <N>m reps).
 * Always starts at the Start/Finish line (`startOffsetMeters: 0`).
 */
function buildPracticeIntervalConfig(meters: number, rawLabel?: string): RaceEventSplitConfig {
  const safeMeters = Math.max(50, Math.round(meters));
  const splitLabels: string[] = [];
  if (safeMeters <= 400) {
    splitLabels.push(safeMeters === 400 ? 'Finish' : `${safeMeters}m`);
  } else {
    const fullLaps = Math.floor(safeMeters / 400);
    const rem = safeMeters % 400;
    for (let lap = 1; lap <= fullLaps; lap += 1) {
      splitLabels.push(`${lap * 400}m`);
    }
    if (rem > 0) {
      splitLabels.push(`${safeMeters}m`);
    }
  }
  const estLapMs =
    safeMeters <= 400
      ? 56_000
      : safeMeters <= 800
        ? 64_000
        : safeMeters <= 1200
          ? 68_000
          : safeMeters <= 2000
            ? 72_000
            : 76_000;
  return {
    eventCode: `${safeMeters}m`,
    label: rawLabel?.trim() || `${safeMeters}m Interval`,
    distanceMeters: safeMeters,
    maxSplits: Math.max(1, splitLabels.length),
    splitLabels,
    estLapMs,
    startOffsetMeters: 0,
  };
}

/**
 * Resolves exact maxSplits, relay flags, and lap labels for any track event or practice interval string.
 * Parses exact numeric distances so `1000m`, `1200m`, `600m`, `500m`, `300m` (flat), and `2000m`
 * never mis-match `100m`, `200m`, `60m`, or `300mH`.
 */
export function getRaceEventSplitConfig(eventCode: string): RaceEventSplitConfig {
  const norm = eventCode.trim().toLowerCase().replace(/×/g, 'x');

  // 1. Relays (exact relay markers first so leg distances don't match individual events)
  if (/\bsmr\b/.test(norm) || norm.includes('sprint medley')) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === 'SMR')!;
  }
  if (/\bdmr\b/.test(norm) || norm.includes('distance medley')) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === 'DMR')!;
  }
  if (/\b4\s*x\s*mile\b/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4xMile')!;
  }
  if (/\b4\s*x\s*1600(?![0-9])/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x1600m')!;
  }
  if (/\b4\s*x\s*800(?![0-9])/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x800m')!;
  }
  if (/\b4\s*x\s*400(?![0-9])/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x400m')!;
  }
  if (/\b4\s*x\s*200(?![0-9])/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x200m')!;
  }
  if (/\b4\s*x\s*100(?![0-9])/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x100m')!;
  }

  // 2. Named distance tokens (5k, 3k, 2 mile, Mile)
  if (/\b5k\b/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '5000m')!;
  }
  if (/\b3k\b/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '3000m')!;
  }
  if (/\b2\s*(?:mile|mi)\b/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '3200m')!;
  }
  if (/\bmile\b/.test(norm)) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === 'Mile')!;
  }

  // 3. Exact numeric distance token (word/non-digit boundary prevents 1000m -> 100m, 600m -> 60m, 1200m -> 200m)
  const distMatch = norm.match(/(?:^|[^0-9x])(\d{2,5})(?![0-9])/);
  const isHurdles = /\b\d{2,3}\s*m?\s*h\b|\bhurdles?\b/.test(norm);
  const meters = distMatch ? Number(distMatch[1]) : 400;

  if (meters === 5000) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '5000m')!;
  if (meters === 3200) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '3200m')!;
  if (meters === 3000) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '3000m')!;
  if (meters === 1600) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '1600m')!;
  if (meters === 1500) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '1500m')!;
  if (meters === 800) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '800m')!;
  if (meters === 400) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '400m')!;
  if (meters === 300 && isHurdles) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '300mH')!;
  }
  if (meters === 200) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '200m')!;
  if (meters === 110) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '110mH')!;
  if (meters === 100 && isHurdles) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '100mH')!;
  }
  if (meters === 100 || meters === 60) {
    return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '100m')!;
  }

  // Common practice intervals (300m flat, 500m, 600m, 1000m, 1200m, 2000m) & any arbitrary <N>m
  return buildPracticeIntervalConfig(meters, eventCode.trim() || `${meters}m`);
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

// 400m Oval Track SVG Geometry (viewBox 0 0 380 148) with Tangential 110mH Extended Chute
export const OVAL_CX1 = 128;
export const OVAL_CX2 = 278;
export const OVAL_CY = 72;
export const OVAL_BASE_R = 42; // Lane 1 center (inner rail at 40.9, 8 lanes out to 58.5)
export const OVAL_LANE_STEP = 2.2;
export const CHUTE_110H_START_X = 50;
export const CHUTE_100M_START_X = 74;
const OVAL_STRAIGHT = OVAL_CX2 - OVAL_CX1; // 150 (= 100m straightaway)

/**
 * Exact normalized track coordinate `u` of the Start/Finish line at `(278, 114+)` across all lanes.
 * Track quarters:
 *   [0.00, 0.25) top backstretch  (OVAL_CX2 -> OVAL_CX1)
 *   [0.25, 0.50) left curve       (-PI/2 -> -3*PI/2 around OVAL_CX1)
 *   [0.50, 0.75) home straight    (OVAL_CX1 -> OVAL_CX2)
 *   [0.75, 1.00) right curve      (+PI/2 -> -PI/2 around OVAL_CX2)
 * Advancing `u` positively moves runners smoothly counter-clockwise.
 */
export const OVAL_START_FINISH_U = 0.75;

/**
 * Maps normalized track coordinate `u` (0..1) and optional 0-based laneIndex (0..7)
 * onto concentric lanes of the 400m track oval so Start/Finish (`0.75`), 200m (`0.25`),
 * 1500m (`0.00`), and Mile (`0.75 - 9/400`) align perpendicularly across all 8 lanes.
 */
export function pointOn400mOval(u: number, laneIndex = 2): { x: number; y: number } {
  const r = OVAL_BASE_R + Math.min(7, Math.max(0, laneIndex)) * OVAL_LANE_STEP;
  const q = (((u % 1) + 1) % 1) * 4;
  if (q < 1) {
    return { x: OVAL_CX2 - q * OVAL_STRAIGHT, y: OVAL_CY - r };
  }
  if (q < 2) {
    const a = -Math.PI / 2 - (q - 1) * Math.PI;
    return { x: OVAL_CX1 + r * Math.cos(a), y: OVAL_CY + r * Math.sin(a) };
  }
  if (q < 3) {
    return { x: OVAL_CX1 + (q - 2) * OVAL_STRAIGHT, y: OVAL_CY + r };
  }
  const a = Math.PI / 2 - (q - 3) * Math.PI;
  return { x: OVAL_CX2 + r * Math.cos(a), y: OVAL_CY + r * Math.sin(a) };
}

/**
 * Computes smooth counter-clockwise position `u` on the 400m oval for any event,
 * respecting event-specific start lines (Mile -9m, 1500m 300m-waterfall, 200m/300mH/400m lane stagger)
 * with zero jump at t=0.
 *
 * When `isPractice` is true:
 * - `200m` starts at the 200m curve start (`OVAL_START_FINISH_U - 0.5`)
 * - `100m`/`100mH`/`110mH` start on the tangential chute (handled in `pointForTrackEvent`)
 * - Every other interval (`300m`, `400m`, `500m`, `600m`, `800m`, `1000m`, `1200m`, `1600m`, `2000m`, etc.)
 *   starts cleanly at the Start/Finish line (`OVAL_START_FINISH_U`) and loops continuously.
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
  isPractice?: boolean;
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
    isPractice = false,
  } = params;

  const cfg = eventCode ? getRaceEventSplitConfig(eventCode) : null;
  const effectiveDist = cfg?.distanceMeters ?? distanceMeters;

  // Finished runners rest cleanly right past the finish line
  if (maxSplits > 0 && splitsRecorded >= maxSplits) {
    return (OVAL_START_FINISH_U + 0.015 + runnerIndex * 0.006) % 1;
  }

  let startU = OVAL_START_FINISH_U;
  if (isPractice) {
    if (effectiveDist === 200 || cfg?.eventCode === '200m') {
      // 200m ALWAYS starts at the 200m start halfway around the oval on the curve
      startU = (OVAL_START_FINISH_U - 0.5 + laneIndex * 0.008 + 1) % 1;
    } else if (
      cfg?.eventCode === '100m' ||
      cfg?.eventCode === '100mH' ||
      cfg?.eventCode === '110mH' ||
      (!cfg && (effectiveDist === 100 || effectiveDist === 110))
    ) {
      startU = (OVAL_START_FINISH_U - 0.25 + 1) % 1;
    } else {
      // Every other practice interval (1000m, 1200m, 600m, 500m, 300m flat, 400m, 800m, 1600m, 2000m, etc.)
      startU = OVAL_START_FINISH_U;
    }
  } else if (cfg?.startOffsetMeters !== undefined) {
    // e.g. Mile = -9m (-0.0225), 1500m = +100m (+0.25), 3000m/5000m = +200m, 1000m/1200m/600m = 0m
    startU = (OVAL_START_FINISH_U + cfg.startOffsetMeters / 400 + 1) % 1;
  } else if (effectiveDist === 100 || effectiveDist === 110) {
    startU = (OVAL_START_FINISH_U - 0.25 + 1) % 1;
  } else if (effectiveDist === 200) {
    // 200m staggered curve start
    startU = (OVAL_START_FINISH_U - 0.5 + laneIndex * 0.008 + 1) % 1;
  } else if (cfg?.eventCode === '300mH') {
    // 300mH staggered backstretch start
    startU = (OVAL_START_FINISH_U - 0.75 + laneIndex * 0.01 + 1) % 1;
  } else if (effectiveDist === 400 || cfg?.eventCode === '4x200m' || cfg?.eventCode === '4x400m') {
    // 400m / 4x200m / 4x400m lane stagger
    startU = (OVAL_START_FINISH_U + laneIndex * 0.014 + 1) % 1;
  }

  // Waterfall races stack gently; laned sprints sit directly on their lane mark
  const isLanedSprint =
    !isPractice &&
    (effectiveDist <= 400 ||
      cfg?.eventCode === '4x100m' ||
      cfg?.eventCode === '4x200m' ||
      cfg?.eventCode === '4x400m');
  const packOffset = isLanedSprint ? 0 : runnerIndex * 0.004;

  if (elapsedMs <= 0) {
    return (startU - packOffset + 1) % 1;
  }

  const paceFactor = Math.max(0.84, 1 - runnerIndex * 0.022);
  const lapProgress = (elapsedMs / Math.max(12_000, estLapMs)) * paceFactor;
  return (startU - packOffset + lapProgress + 1) % 1;
}

/**
 * Exact (x, y) SVG coordinates for any track runner, including tangential straightaway chute starts
 * (110mH begins on the extended left chute at x=50; 100m/100mH at x=74; Finish at x=278).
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
  isPractice?: boolean;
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
    isPractice = false,
  } = params;
  const cfg = getRaceEventSplitConfig(eventCode);
  const clampedLane = Math.min(7, Math.max(0, laneIndex));
  const laneY = OVAL_CY + OVAL_BASE_R + clampedLane * OVAL_LANE_STEP;

  // Straightaway events (100m, 100mH, 110mH): linear motion along tangential extended chute / home straight
  if (cfg.eventCode === '110mH' || cfg.eventCode === '100m' || cfg.eventCode === '100mH') {
    const startX = cfg.eventCode === '110mH' ? CHUTE_110H_START_X : CHUTE_100M_START_X;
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
    isPractice,
  });
  return pointOn400mOval(u, clampedLane);
}
