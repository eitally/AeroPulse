import type {
  DistanceUnit,
  RecipeGamificationState,
  WorkoutRecipeBlock,
  WorkoutRecipePreset,
} from '../types';

export const RECIPE_GAMIFICATION_STORAGE_KEY = 'thresh_recipe_gamification_v1';

const MONA_BLOCKS: WorkoutRecipeBlock[] = [
  { label: '90s ON', secs: 90, zone: 4, isWork: true },
  { label: '90s FLOAT', secs: 90, zone: 2, isWork: false },
  { label: '90s ON', secs: 90, zone: 5, isWork: true },
  { label: '90s FLOAT', secs: 90, zone: 2, isWork: false },
  { label: '60s ON', secs: 60, zone: 5, isWork: true },
  { label: '60s FLOAT', secs: 60, zone: 2, isWork: false },
  { label: '60s ON', secs: 60, zone: 5, isWork: true },
  { label: '60s FLOAT', secs: 60, zone: 2, isWork: false },
  { label: '60s ON', secs: 60, zone: 4, isWork: true },
  { label: '60s FLOAT', secs: 60, zone: 2, isWork: false },
  { label: '60s ON', secs: 60, zone: 5, isWork: true },
  { label: '60s FLOAT', secs: 60, zone: 2, isWork: false },
  { label: '30s ON', secs: 30, zone: 4, isWork: true },
  { label: '30s FLOAT', secs: 30, zone: 2, isWork: false },
  { label: '30s ON', secs: 30, zone: 4, isWork: true },
  { label: '30s FLOAT', secs: 30, zone: 2, isWork: false },
  { label: '30s ON', secs: 30, zone: 4, isWork: true },
  { label: '30s FLOAT', secs: 30, zone: 2, isWork: false },
  { label: '30s ON', secs: 30, zone: 4, isWork: true },
  { label: '30s FLOAT', secs: 30, zone: 2, isWork: false },
  { label: '15s ON', secs: 15, zone: 4, isWork: true },
  { label: '15s FLOAT', secs: 15, zone: 2, isWork: false },
  { label: '15s ON', secs: 15, zone: 4, isWork: true },
  { label: '15s FLOAT', secs: 15, zone: 2, isWork: false },
  { label: '15s ON', secs: 15, zone: 4, isWork: true },
  { label: '15s FLOAT', secs: 15, zone: 2, isWork: false },
  { label: '15s ON', secs: 15, zone: 4, isWork: true },
  { label: '15s FLOAT', secs: 15, zone: 2, isWork: false },
];

export const CANONICAL_WORKOUT_RECIPES: WorkoutRecipePreset[] = [
  {
    slug: 'mona-fartlek',
    title: 'Mona Fartlek · 20 min continuous',
    subtitle: 'Classic Steve Moneghetti speed-play progression',
    authorHandle: '@elliot-tally',
    workoutSyntax:
      'Warmup\n- 15m 68% Pace\n\nMain Set\n- 2x 90s ON / 90s float\n- 4x 60s ON / 60s float\n- 4x 30s ON / 30s float\n- 4x 15s ON / 15s float\n\nCooldown\n- 10m 62% Pace',
    plannedDurationSecs: 2700,
    blocks: MONA_BLOCKS,
    repLine: '2×90s · 4×60s · 4×30s · 4×15s',
    onPaceFactorVs5k: 0.975,
    floatPaceFactorVs5k: 1.163,
  },
  {
    slug: '6x1k-threshold',
    title: '6×1,000m Threshold',
    subtitle: 'Controlled cruise intervals with 60s float jog',
    authorHandle: '@meetready.app',
    workoutSyntax:
      'Warmup\n- 15m 68% Pace\n\nMain Set\n- 6x 1000m @ threshold w/ 60s jog\n\nCooldown\n- 10m 62% Pace',
    plannedDurationSecs: 3000,
    blocks: Array.from({ length: 6 }, (_, i) => [
      { label: `Rep ${i + 1} · 1K`, secs: 220, zone: 4 as const, isWork: true },
      { label: '60s jog', secs: 60, zone: 2 as const, isWork: false },
    ]).flat(),
    repLine: '6×1,000m · 60s FLOAT',
    onPaceFactorVs5k: 1.045,
    floatPaceFactorVs5k: 1.24,
  },
  {
    slug: '3x2mi-tempo',
    title: '3×2 Mile Cruise Tempo',
    subtitle: 'Aerobic threshold stamina builder for 10K–Half',
    authorHandle: '@meetready.app',
    workoutSyntax:
      'Warmup\n- 15m 68% Pace\n\nMain Set\n- 3x 3218m @ tempo w/ 2m jog\n\nCooldown\n- 10m 62% Pace',
    plannedDurationSecs: 3600,
    blocks: [
      { label: '2 mi Tempo #1', secs: 780, zone: 3, isWork: true },
      { label: '2m jog', secs: 120, zone: 2, isWork: false },
      { label: '2 mi Tempo #2', secs: 780, zone: 4, isWork: true },
      { label: '2m jog', secs: 120, zone: 2, isWork: false },
      { label: '2 mi Tempo #3', secs: 780, zone: 4, isWork: true },
    ],
    repLine: '3×2 MI · 2M FLOAT',
    onPaceFactorVs5k: 1.075,
    floatPaceFactorVs5k: 1.28,
  },
  {
    slug: '8x400-track',
    title: '8×400m Track Intervals',
    subtitle: 'Mile-rhythm turnover with relaxed 200m jog',
    authorHandle: '@meetready.app',
    workoutSyntax:
      'Warmup\n- 15m 68% Pace\n\nMain Set\n- 8x 400m @ mile pace w/ 200m jog\n\nCooldown\n- 10m 62% Pace',
    plannedDurationSecs: 2700,
    blocks: Array.from({ length: 8 }, (_, i) => [
      { label: `400m #${i + 1}`, secs: 78, zone: 5 as const, isWork: true },
      { label: '200m jog', secs: 65, zone: 2 as const, isWork: false },
    ]).flat(),
    repLine: '8×400m · 200m JOG',
    onPaceFactorVs5k: 0.915,
    floatPaceFactorVs5k: 1.32,
  },
  {
    slug: 'progression-long',
    title: 'Progression Long Run · 80 min',
    subtitle: 'Finish strong from easy aerobic to steady tempo',
    authorHandle: '@meetready.app',
    workoutSyntax:
      'Main Set\n- 45m 70% Pace\n- 25m 82% Pace\n- 10m 90% Pace',
    plannedDurationSecs: 4800,
    blocks: [
      { label: 'Easy Base · 45m', secs: 2700, zone: 2, isWork: false },
      { label: 'Steady · 25m', secs: 1500, zone: 3, isWork: true },
      { label: 'Fast Finish · 10m', secs: 600, zone: 4, isWork: true },
    ],
    repLine: '45M EASY · 25M STEADY · 10M TEMPO',
    onPaceFactorVs5k: 1.12,
    floatPaceFactorVs5k: 1.32,
  },
];

export function resolveWorkoutRecipeBySlug(slug: string | null | undefined): WorkoutRecipePreset | null {
  if (!slug) return null;
  const clean = slug.trim().toLowerCase();
  return CANONICAL_WORKOUT_RECIPES.find((r) => r.slug === clean) || null;
}

function formatPaceClock(secsPerUnit: number): string {
  const safe = Math.max(120, Math.round(secsPerUnit));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function scaleRecipeFor5kTime(
  recipe: WorkoutRecipePreset,
  fiveKSecs: number,
  unit: DistanceUnit
): {
  onPaceSecsPerKm: number;
  floatPaceSecsPerKm: number;
  onPaceLabel: string;
  floatPaceLabel: string;
  unitLabel: string;
} {
  const safe5k = Math.max(750, Math.min(3600, Number(fiveKSecs) || 1110)); // default 18:30
  const baseSecsPerKm = safe5k / 5;
  const onPaceSecsPerKm = baseSecsPerKm * recipe.onPaceFactorVs5k;
  const floatPaceSecsPerKm = baseSecsPerKm * recipe.floatPaceFactorVs5k;
  const factor = unit === 'mi' ? 1.609344 : 1;
  const unitLabel = unit === 'mi' ? '/mi' : '/km';
  return {
    onPaceSecsPerKm,
    floatPaceSecsPerKm,
    onPaceLabel: formatPaceClock(onPaceSecsPerKm * factor),
    floatPaceLabel: formatPaceClock(floatPaceSecsPerKm * factor),
    unitLabel,
  };
}

export function readRecipeGamificationState(): RecipeGamificationState {
  const empty: RecipeGamificationState = {
    createdCount: 0,
    sharedCount: 0,
    scaledCount: 0,
    completedCount: 0,
    completedSlugs: [],
    updatedAt: '',
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(RECIPE_GAMIFICATION_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<RecipeGamificationState>;
    return {
      createdCount: Math.max(0, Number(parsed.createdCount || 0)),
      sharedCount: Math.max(0, Number(parsed.sharedCount || 0)),
      scaledCount: Math.max(0, Number(parsed.scaledCount || 0)),
      completedCount: Math.max(0, Number(parsed.completedCount || 0)),
      completedSlugs: Array.isArray(parsed.completedSlugs) ? parsed.completedSlugs.slice(0, 50) : [],
      updatedAt: String(parsed.updatedAt || ''),
    };
  } catch {
    return empty;
  }
}

export function recordSharedWorkoutEvent(
  kind: 'CREATED' | 'SHARED' | 'SCALED' | 'COMPLETED',
  slug: string
): RecipeGamificationState {
  const cur = readRecipeGamificationState();
  const next: RecipeGamificationState = {
    ...cur,
    createdCount: cur.createdCount + (kind === 'CREATED' ? 1 : 0),
    sharedCount: cur.sharedCount + (kind === 'SHARED' ? 1 : 0),
    scaledCount: cur.scaledCount + (kind === 'SCALED' ? 1 : 0),
    completedCount: cur.completedCount + (kind === 'COMPLETED' ? 1 : 0),
    completedSlugs:
      kind === 'COMPLETED' && slug && !cur.completedSlugs.includes(slug)
        ? [...cur.completedSlugs, slug].slice(0, 50)
        : cur.completedSlugs,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECIPE_GAMIFICATION_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}
