/**
 * Canonical Endurance Intensity Zone Palette (Garmin / Intervals.icu / Zwift / Strava standard).
 * Separates physiological intensity data (Z1-Z6) from MeetReady brand chrome (Mondo Clay / Infield Pine).
 */

export const STANDARD_ZONE_HEX = {
  Z1: '#8E99A8', // Recovery (Cool Slate)
  Z2: '#2563EB', // Aerobic / Endurance (Blue)
  Z3: '#10B981', // Tempo (Emerald Green)
  Z4: '#F59E0B', // Lactate Threshold (Amber)
  Z5: '#EF4444', // VO2max (Red)
  Z6: '#8B5CF6', // Anaerobic / Sprint (Violet)
} as const;

export const STANDARD_ZONE_COLORS: readonly [string, string, string, string, string, string] = [
  STANDARD_ZONE_HEX.Z1,
  STANDARD_ZONE_HEX.Z2,
  STANDARD_ZONE_HEX.Z3,
  STANDARD_ZONE_HEX.Z4,
  STANDARD_ZONE_HEX.Z5,
  STANDARD_ZONE_HEX.Z6,
];

interface RgbStop {
  pos: number;
  r: number;
  g: number;
  b: number;
}

const SHORT_BLEND_STOPS: readonly RgbStop[] = [
  { pos: 0.0, r: 142, g: 153, b: 168 }, // Z1 #8E99A8
  { pos: 0.22, r: 37, g: 99, b: 235 },  // Z2 #2563EB
  { pos: 0.48, r: 16, g: 185, b: 129 }, // Z3 #10B981
  { pos: 0.74, r: 245, g: 158, b: 11 }, // Z4 #F59E0B
  { pos: 1.0, r: 239, g: 68, b: 68 },   // Z5 #EF4444
];

function hexByte(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .padStart(2, '0');
}

/**
 * Short-blend continuous zone color ramp:
 * Holds crisp canonical zone colors across 70% of each zone plateau, and blends smoothly
 * only within the tight ~30% transition corridor across zone boundaries so interval surges
 * remain spatially sharp while eliminating hard pixel seams.
 */
export function interpolateShortBlendZoneColor(rawFrac: number): string {
  const f = Math.max(0, Math.min(1, Number.isFinite(rawFrac) ? rawFrac : 0));
  for (let i = 0; i < SHORT_BLEND_STOPS.length - 1; i++) {
    const a = SHORT_BLEND_STOPS[i];
    const b = SHORT_BLEND_STOPS[i + 1];
    if (f <= b.pos || i === SHORT_BLEND_STOPS.length - 2) {
      const span = Math.max(0.0001, b.pos - a.pos);
      const local = Math.max(0, Math.min(1, (f - a.pos) / span));
      // Tight transition window centered at 0.5 (0.34..0.66) so plateaus stay crisp
      let t = 0;
      if (local <= 0.34) {
        t = 0;
      } else if (local >= 0.66) {
        t = 1;
      } else {
        const u = (local - 0.34) / 0.32;
        // Smoothstep easing inside the short blend window
        t = u * u * (3 - 2 * u);
      }
      const r = a.r + (b.r - a.r) * t;
      const g = a.g + (b.g - a.g) * t;
      const bl = a.b + (b.b - a.b) * t;
      return `#${hexByte(r)}${hexByte(g)}${hexByte(bl)}`;
    }
  }
  return STANDARD_ZONE_HEX.Z5;
}

export const HR_GRADIENT_CSS_RAMP =
  'linear-gradient(90deg, #8E99A8 0%, #2563EB 22%, #10B981 48%, #F59E0B 74%, #EF4444 100%)';
