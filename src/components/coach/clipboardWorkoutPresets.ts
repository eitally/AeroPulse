import { SWIM_TRI_CLIPBOARD_TEMPLATES } from '../../physiology/swimZones';
import { ALL_TF_PRACTICE_TEMPLATES } from '../../physiology/fieldEventsEngine';
import type {
  TeamWorkoutLibraryCategory,
  TeamWorkoutLibraryTemplate,
  TrackRepDistanceMeters,
  TrackTrainingZoneCode,
  VdotPodIntensity,
} from '../../types';

export const VALID_REP_DISTS: TrackRepDistanceMeters[] = [
  10, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 300, 400, 500, 600, 800, 1000, 1200, 1600,
];

export const SWIM_REP_DISTS: number[] = [50, 100, 150, 200, 300, 400, 500, 800];

export const BUILTIN_WORKOUT_LIBRARY: Array<TeamWorkoutLibraryTemplate & { isBuiltin?: boolean }> = [
  {
    id: 'builtin-cv-5x800',
    name: '5×800m CV + 4×200m R',
    category: 'TRACK',
    sportCategory: 'Running',
    workoutSyntax:
      'Warmup\n- 2mi Z1 Warmup\n\nMain Set 1\n- 5x800m at CV pace (90s jog)\n\nMain Set 2\n- 4x200m at mile pace (200m jog)\n\nCooldown\n- 1.5mi Z1 Cooldown',
    description: 'Critical Velocity aerobic power with fast closing 200m mechanics.',
    plannedDurationSecs: 3300,
    plannedLoad: 76,
    createdByName: 'MeetReady Library',
    createdAt: '2026-01-01T00:00:00Z',
    isBuiltin: true,
  },
  {
    id: 'builtin-xc-threshold',
    name: '6×1000m Sub-T Track Ladder',
    category: 'XC_TEMPO',
    sportCategory: 'Running',
    workoutSyntax:
      'Warmup\n- 2mi Z1 Warmup\n\nMain Set 1\n- 6x1000m at Sub-T pace (60s jog)\n\nCooldown\n- 1.5mi Z1 Cooldown',
    description: 'High-control Sub-Threshold reps for midseason XC & 5000m strength.',
    plannedDurationSecs: 3600,
    plannedLoad: 78,
    createdByName: 'MeetReady Library',
    createdAt: '2026-01-01T00:00:00Z',
    isBuiltin: true,
  },
  {
    id: 'builtin-road-prog',
    name: '30m Aerobic Progression',
    category: 'ROAD',
    sportCategory: 'Running',
    workoutSyntax: 'Warmup\n- 10m 68% Pace\n\nMain Set 1\n- 30m 84% Pace\n\nCooldown\n- 10m 65% Pace',
    description: 'Progressive aerobic steady block ending near Marathon effort.',
    plannedDurationSecs: 3000,
    plannedLoad: 64,
    createdByName: 'MeetReady Library',
    createdAt: '2026-01-01T00:00:00Z',
    isBuiltin: true,
  },
  {
    id: 'builtin-cyc-ss',
    name: '3×10m Sweet Spot Trainer',
    category: 'CYCLING',
    sportCategory: 'Cycling',
    workoutSyntax:
      'Warmup\n- 15m 58% FTP Warmup\n\nMain Set 1\n- 3x 10m 88% FTP (3m recovery)\n\nCooldown\n- 10m 54% FTP Cooldown',
    description: 'Zero-impact aerobic engine support at 88% FTP.',
    plannedDurationSecs: 3600,
    plannedLoad: 72,
    createdByName: 'MeetReady Library',
    createdAt: '2026-01-01T00:00:00Z',
    isBuiltin: true,
  },
  {
    id: 'builtin-rec-strides',
    name: 'Pre-Meet Shakeout + Strides',
    category: 'RECOVERY',
    sportCategory: 'Running',
    workoutSyntax:
      'Warmup\n- 1.5mi Z1 Warmup\n\nMain Set 1\n- 4x150m at mile pace (90s walk)\n\nCooldown\n- 1mi Z1 Cooldown',
    description: 'Low-strain neuromuscular opener 24 hours before competition.',
    plannedDurationSecs: 1800,
    plannedLoad: 32,
    createdByName: 'MeetReady Library',
    createdAt: '2026-01-01T00:00:00Z',
    isBuiltin: true,
  },
  ...SWIM_TRI_CLIPBOARD_TEMPLATES,
  ...ALL_TF_PRACTICE_TEMPLATES,
];

export const LIBRARY_CATEGORY_CHIPS: Array<{ id: 'ALL' | TeamWorkoutLibraryCategory; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'TRACK', label: 'Track' },
  { id: 'XC_TEMPO', label: 'XC / Tempo' },
  { id: 'ROAD', label: 'Road' },
  { id: 'CYCLING', label: 'Cycling' },
  { id: 'SWIMMING', label: 'Swimming' },
  { id: 'TRIATHLON', label: 'Triathlon' },
  { id: 'RECOVERY', label: 'Recovery' },
];

export const WARMUP_COOLDOWN_PRESETS = [
  { meters: 1609, label: '1 mi', syntax: '1mi' },
  { meters: 2414, label: '1.5 mi', syntax: '1.5mi' },
  { meters: 3219, label: '2 mi', syntax: '2mi' },
  { meters: 2000, label: '2 km', syntax: '2km' },
  { meters: 3000, label: '3 km', syntax: '3km' },
];

export const INTENSITY_TO_ZONE: Record<VdotPodIntensity, TrackTrainingZoneCode> = {
  EASY: 'E',
  MARATHON: 'SUB_T',
  SUB_THRESHOLD: 'SUB_T',
  THRESHOLD_CV: 'CV',
  INTERVAL_VO2: 'I',
  RACE_3200M: 'I',
  REPETITION: 'R',
  RACE_1600M: 'R',
  RACE_800M: 'FR',
  RACE_400M: 'FR',
};

export const INTENSITY_SHORT_LABEL: Record<VdotPodIntensity, string> = {
  EASY: 'Easy pace',
  MARATHON: 'Marathon pace',
  SUB_THRESHOLD: 'Sub-T pace',
  THRESHOLD_CV: 'CV pace',
  INTERVAL_VO2: '5K pace',
  RACE_3200M: '3200m pace',
  REPETITION: 'Repetition',
  RACE_1600M: 'mile pace',
  RACE_800M: '800m pace',
  RACE_400M: '400m pace',
};

export function snapRepDist(meters: number): TrackRepDistanceMeters {
  return VALID_REP_DISTS.reduce((best, cur) =>
    Math.abs(cur - meters) < Math.abs(best - meters) ? cur : best
  );
}

export function snapWuCdMeters(meters: number): number {
  return WARMUP_COOLDOWN_PRESETS.reduce((best, cur) =>
    Math.abs(cur.meters - meters) < Math.abs(best.meters - meters) ? cur : best
  ).meters;
}

export function parseRestLabelSecs(label: string): number {
  const m = label.match(/(\d+(?:\.\d+)?)\s*:\s*(\d{2})/);
  if (m) return Math.round(Number(m[1]) * 60 + Number(m[2]));
  const minMatch = label.match(/(\d+(?:\.\d+)?)\s*(?:m|min)/i);
  if (minMatch) return Math.round(Number(minMatch[1]) * 60);
  const secMatch = label.match(/(\d+(?:\.\d+)?)\s*s/i);
  if (secMatch) return Math.round(Number(secMatch[1]));
  return 60;
}

export function mapStepToPodIntensity(label: string, intensityPct: number): VdotPodIntensity {
  if (/\b400\s*m?\s*(?:race\s*)?(?:pace|effort)\b/i.test(label) || intensityPct >= 134) {
    return 'RACE_400M';
  }
  if (/\b800\s*m?\s*(?:race\s*)?(?:pace|effort)\b|\bFR\b/i.test(label) || intensityPct >= 126) {
    return 'RACE_800M';
  }
  if (/\b(?:1600|1500|1\s*mile|mile)\s*(?:race\s*)?(?:pace|effort)\b/i.test(label)) {
    return 'RACE_1600M';
  }
  if (/\b(?:3200|3000|2\s*mile)\s*(?:race\s*)?(?:pace|effort)\b/i.test(label)) {
    return 'RACE_3200M';
  }
  if (/\b(?:5k|5000|vo2|\bI\b)\b/i.test(label)) return 'INTERVAL_VO2';
  if (/\bsub-?t\b/i.test(label)) return 'SUB_THRESHOLD';
  if (/\b(?:cv|threshold|10k|tempo)\b/i.test(label)) return 'THRESHOLD_CV';
  if (intensityPct >= 114) return 'RACE_1600M';
  if (intensityPct >= 106) return 'INTERVAL_VO2';
  if (intensityPct >= 97) return 'THRESHOLD_CV';
  return 'SUB_THRESHOLD';
}

export interface ClipboardRunningPreset {
  label: string;
  text: string;
  presetLocation?: string;
  presetCategory?: 'TRACK' | 'XC_COURSE' | 'ROAD_CAMPUS' | 'GYM_WEIGHTS' | 'OTHER';
  presetTitle?: string;
}

export const CLIPBOARD_RUNNING_QUICK_PRESETS: ClipboardRunningPreset[] = [
  {
    label: '800/Mile Combo',
    text: '2mi warm-up, 2x200m at 800m pace, 4x800m at mile pace, 2x200m at 400m pace, 2mi cooldown',
  },
  {
    label: '5×1000m + 200s',
    text: '2mi warm-up, 5x1000m at CV pace (60s jog), 4x200m at 800m pace (200m jog), 2mi cooldown',
  },
  {
    label: '8×400m',
    text: '1.5mi warm-up, 8x400m at mile pace (90s jog), 1.5mi cooldown',
  },
  {
    label: '6×30m Flys',
    text: '6x30m flys (4m rest)',
  },
  {
    label: '4×60m Blocks',
    text: '4x60m blocks (4m rest)',
  },
  {
    label: 'Park Threshold (Off-Track)',
    text: '2mi WU, 1x4800m @ threshold (3m stretch), 1mi CD',
    presetLocation: 'Local Park',
    presetCategory: 'XC_COURSE',
    presetTitle: '2mi WU + Stretch + 3mi Threshold + 1mi CD',
  },
  {
    label: 'Road Easy + Strides',
    text: '4mi easy run, 6x100m strides (60s jog)',
    presetLocation: 'Campus Loop',
    presetCategory: 'ROAD_CAMPUS',
    presetTitle: 'Easy Road Run + 6×100m Strides',
  },
];
