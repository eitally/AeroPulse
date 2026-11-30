/**
 * Canonical Track & Field Split Formatting, Event Lap Rules & 400m Oval Kinematics.
 *
 * - Splits < 90.0s render as `:ss.s` (e.g., `:11.8`, `:58.4`, `:64.2`, `:89.9`).
 * - Splits >= 90.0s render as `m:ss.s` (e.g., `1:30.0`, `2:04.5`, `4:32.8`).
 * - Race events enforce exact max split counts (e.g., 800m = 2 splits, 1600m = 4 splits,
 *   100m/200m/400m = 1 finish split) so coaches and fans never accidentally record extra laps.
 * - 400m oval geometry starts at the exact Start/Finish line `(255, 120)` and progresses
 *   smoothly counter-clockwise from 0ms with zero initial jump.
 */

export interface RaceEventSplitConfig {
  eventCode: string;
  label: string;
  distanceMeters: number;
  maxSplits: number;
  splitLabels: string[];
  estLapMs: number;
}

export const STANDARD_TRACK_EVENT_CONFIGS: ReadonlyArray<RaceEventSplitConfig> = [
  { eventCode: '100m', label: '100m Dash', distanceMeters: 100, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 48_000 },
  { eventCode: '100mH', label: '100m Hurdles', distanceMeters: 100, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 56_000 },
  { eventCode: '110mH', label: '110m Hurdles', distanceMeters: 110, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 56_000 },
  { eventCode: '200m', label: '200m Dash', distanceMeters: 200, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 50_000 },
  { eventCode: '300mH', label: '300m Hurdles', distanceMeters: 300, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 58_000 },
  { eventCode: '400m', label: '400m Dash', distanceMeters: 400, maxSplits: 1, splitLabels: ['Finish'], estLapMs: 54_000 },
  { eventCode: '800m', label: '800m Run', distanceMeters: 800, maxSplits: 2, splitLabels: ['400m', '800m'], estLapMs: 62_000 },
  { eventCode: '1500m', label: '1500m Run', distanceMeters: 1500, maxSplits: 4, splitLabels: ['300m', '700m', '1100m', '1500m'], estLapMs: 68_000 },
  { eventCode: '1600m', label: '1600m Run', distanceMeters: 1600, maxSplits: 4, splitLabels: ['400m', '800m', '1200m', '1600m'], estLapMs: 70_000 },
  { eventCode: 'Mile', label: '1 Mile Run', distanceMeters: 1609, maxSplits: 4, splitLabels: ['400m', '800m', '1200m', 'Mile'], estLapMs: 70_000 },
  {
    eventCode: '3000m',
    label: '3000m Run',
    distanceMeters: 3000,
    maxSplits: 8,
    splitLabels: ['200m', '600m', '1000m', '1400m', '1800m', '2200m', '2600m', '3000m'],
    estLapMs: 74_000,
  },
  {
    eventCode: '3200m',
    label: '3200m Run',
    distanceMeters: 3200,
    maxSplits: 8,
    splitLabels: ['400m', '800m', '1200m', '1600m', '2000m', '2400m', '2800m', '3200m'],
    estLapMs: 76_000,
  },
  {
    eventCode: '5000m',
    label: '5000m Run',
    distanceMeters: 5000,
    maxSplits: 13,
    splitLabels: [
      '200m', '600m', '1000m', '1400m', '1800m', '2200m',
      '2600m', '3000m', '3400m', '3800m', '4200m', '4600m', '5000m',
    ],
    estLapMs: 78_000,
  },
  { eventCode: '4x100m', label: '4×100m Relay', distanceMeters: 400, maxSplits: 4, splitLabels: ['Leg 1', 'Leg 2', 'Leg 3', 'Anchor'], estLapMs: 46_000 },
  { eventCode: '4x400m', label: '4×400m Relay', distanceMeters: 1600, maxSplits: 4, splitLabels: ['Leg 1', 'Leg 2', 'Leg 3', 'Anchor'], estLapMs: 56_000 },
  { eventCode: '4x800m', label: '4×800m Relay', distanceMeters: 3200, maxSplits: 4, splitLabels: ['Leg 1', 'Leg 2', 'Leg 3', 'Anchor'], estLapMs: 65_000 },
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
 * Resolves exact maxSplits and lap labels for any track event string
 * (e.g. "800m", "Boys 800m Run", "1600m", "4x400m Relay", "100m").
 */
export function getRaceEventSplitConfig(eventCode: string): RaceEventSplitConfig {
  const norm = eventCode.trim().toLowerCase().replace(/×/g, 'x');
  if (norm.includes('4x100')) return STANDARD_TRACK_EVENT_CONFIGS.find((c) => c.eventCode === '4x100m')!;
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

// 400m Oval Track SVG Geometry (viewBox 0 0 360 140)
const OVAL_CX1 = 105;
const OVAL_CX2 = 255;
const OVAL_CY = 70;
const OVAL_RX = 50;
const OVAL_RY = 50;
const OVAL_STRAIGHT = OVAL_CX2 - OVAL_CX1; // 150
const OVAL_CURVE = Math.PI * OVAL_RX; // ~157.08
const OVAL_PERIM = 2 * OVAL_STRAIGHT + 2 * OVAL_CURVE; // ~614.16

/**
 * Exact normalized perimeter coordinate `u` of the Start/Finish line at `(255, 120)`.
 * Advancing `u` positively moves runners counter-clockwise:
 *   right curve `(255,120) -> (255,20)` -> top backstretch -> left curve -> home straight -> `(255,120)`.
 */
export const OVAL_START_FINISH_U =
  (OVAL_STRAIGHT + OVAL_CURVE + OVAL_STRAIGHT) / OVAL_PERIM;

export function pointOn400mOval(u: number): { x: number; y: number } {
  let d = (((u % 1) + 1) % 1) * OVAL_PERIM;
  if (d < OVAL_STRAIGHT) return { x: OVAL_CX2 - d, y: OVAL_CY - OVAL_RY };
  d -= OVAL_STRAIGHT;
  if (d < OVAL_CURVE) {
    const a = -Math.PI / 2 - (d / OVAL_CURVE) * Math.PI;
    return { x: OVAL_CX1 + OVAL_RX * Math.cos(a), y: OVAL_CY + OVAL_RY * Math.sin(a) };
  }
  d -= OVAL_CURVE;
  if (d < OVAL_STRAIGHT) return { x: OVAL_CX1 + d, y: OVAL_CY + OVAL_RY };
  d -= OVAL_STRAIGHT;
  const a = Math.PI / 2 - (d / OVAL_CURVE) * Math.PI;
  return { x: OVAL_CX2 + OVAL_RX * Math.cos(a), y: OVAL_CY + OVAL_RY * Math.sin(a) };
}

/**
 * Computes smooth counter-clockwise position `u` on the 400m oval starting cleanly
 * at the Start/Finish line (0m) when elapsedMs = 0, with zero jump when Start is clicked.
 */
export function computeOvalRunnerProgressU(params: {
  elapsedMs: number;
  runnerIndex: number;
  splitsRecorded: number;
  maxSplits: number;
  estLapMs?: number;
  distanceMeters?: number;
}): number {
  const {
    elapsedMs,
    runnerIndex,
    splitsRecorded,
    maxSplits,
    estLapMs = 66_000,
    distanceMeters = 400,
  } = params;

  // Finished runners rest right past the finish line
  if (maxSplits > 0 && splitsRecorded >= maxSplits) {
    return (OVAL_START_FINISH_U + 0.015 + runnerIndex * 0.008) % 1;
  }

  // Starting position: stacked cleanly right behind the start/finish line
  const startU =
    distanceMeters === 100
      ? (OVAL_START_FINISH_U - 0.24 + 1) % 1 // 100m start on home straight
      : distanceMeters === 200
        ? (OVAL_START_FINISH_U - 0.5 + 1) % 1 // 200m start at top of curve
        : OVAL_START_FINISH_U;

  const packOffset = runnerIndex * 0.005;
  if (elapsedMs <= 0) {
    return (startU - packOffset + 1) % 1;
  }

  const paceFactor = Math.max(0.84, 1 - runnerIndex * 0.022);
  const lapProgress = (elapsedMs / Math.max(20_000, estLapMs)) * paceFactor;
  return (startU - packOffset + lapProgress + 1) % 1;
}
