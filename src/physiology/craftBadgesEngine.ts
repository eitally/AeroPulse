import type {
  AthleteGearItem,
  AthleteProfile,
  CareerPrDepthRow,
  CraftBadgeCategory,
  CraftBadgeDefinition,
  CraftBadgeEmblemKind,
  CraftBadgeEvaluation,
  PlannedWorkoutEvent,
  RecipeGamificationState,
  SessionCheckInRecord,
  UnifiedActivity,
} from '../types';
import {
  computeCareerPrDepthMatrix,
  computeHabitAndCircadianProfile,
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
  resolveActivityIsoDate,
} from './retrospectiveEngine';
import { computeRetrospectiveHighlights } from './retrospectiveHighlightsEngine';
import { computeAthleteWmaAndPeers } from './wmaAgeGradingEngine';

const MILE_M = 1609.344;
const MT_RAINIER_M = 4392;
const EVEREST_M = 8848.86;

export const CRAFT_BADGE_CATEGORY_LABELS: Record<CraftBadgeCategory, string> = {
  FIRST_STEPS: 'First Steps',
  CONSISTENCY: 'Consistency',
  TIME_OF_DAY: 'Time & Lifestyle',
  PACING_CRAFT: 'Pacing Craft',
  WEATHER_SEASONS: 'Weather & Seasons',
  EXPLORATION: 'Exploration',
  TRACK_FIELD: 'Track & Field',
  VERTICAL_TRAIL: 'Vertical & Trail',
  CROSS_TRAINING: 'Cross-Train & Care',
  MILESTONES_COMMUNITY: 'Milestones & Crew',
};

function def(
  num: number,
  id: string,
  name: string,
  criteriaShort: string,
  category: CraftBadgeCategory,
  levelVibe: string,
  emblemKind: CraftBadgeEmblemKind,
  accentHex: string,
  hidden = false
): CraftBadgeDefinition {
  return { num, id, name, criteriaShort, category, levelVibe, emblemKind, accentHex, hidden };
}

/**
 * Exact 100-badge inclusive catalog (10 categories × 10 badges = 100, with 15 hidden surprises).
 * Zero body-weight or calorie badges anywhere — ~85% achievable at any pace or level.
 */
export const CRAFT_BADGES_CATALOG: ReadonlyArray<CraftBadgeDefinition> = [
  // 1. First Steps & Welcome (01–10)
  def(1, 'first_mark', 'First Mark', 'Log your first activity', 'FIRST_STEPS', 'Everyone · Day 1', 'STAR_MARK', '#B83A24'),
  def(2, 'laced_up', 'Laced Up', '3 sessions in first 14 days', 'FIRST_STEPS', 'Beginner', 'SHOES_STEP', '#1E4D36'),
  def(3, 'first_mile', 'First Mile', 'Complete a 1-mile session', 'FIRST_STEPS', 'Everyone', 'OVAL_RING', '#121413'),
  def(4, 'first_5k', 'First 5K', 'Cover 5K in one outing', 'FIRST_STEPS', 'Beginner', 'BARS_ASCEND', '#B83A24'),
  def(5, 'first_10k', 'First 10K', 'Cover 10K in one outing', 'FIRST_STEPS', 'Milestone', 'BARS_ASCEND', '#1E4D36'),
  def(6, 'out_the_door', 'Out the Door', 'Log a session under 20 min', 'FIRST_STEPS', 'Anti-perfection', 'CLOCK_DIAL', '#0D9488'),
  def(7, 'two_weeks_in', 'Two Weeks In', '2 consecutive active weeks', 'FIRST_STEPS', 'Habit starter', 'SPLIT_DOTS', '#1E4D36'),
  def(8, 'first_official', 'First Official', 'Log your first timed race', 'FIRST_STEPS', 'Road & track', 'STAR_MARK', '#B83A24'),
  def(9, 'notebook_habit', 'Notebook Habit', 'Add 5 check-ins or RPE notes', 'FIRST_STEPS', 'Mindful', 'SPLIT_DOTS', '#57544D'),
  def(10, 'fresh_pair', 'Fresh Pair', 'Add shoes to Shoe Rotation', 'FIRST_STEPS', 'Gear starter', 'SHOES_STEP', '#121413'),

  // 2. Consistency & Rhythm (11–20)
  def(11, 'seven_straight', 'Seven Straight', '7 consecutive active days', 'CONSISTENCY', 'Accessible', 'SPLIT_DOTS', '#1E4D36'),
  def(12, 'month_of_motion', 'Month of Motion', '20+ active days in 1 month', 'CONSISTENCY', 'All levels', 'FOUR_QUAD', '#B83A24'),
  def(13, 'quarter_keeper', 'Quarter Keeper', '12 consecutive active weeks', 'CONSISTENCY', 'Steady', 'SPLIT_DOTS', '#1E4D36'),
  def(14, 'half_year_unbroken', 'Half-Year Unbroken', '26 consecutive active weeks', 'CONSISTENCY', 'Committed', 'SPLIT_DOTS', '#1E4D36'),
  def(15, 'full_orbit', 'Full Orbit', '52 consecutive active weeks', 'CONSISTENCY', 'Signature', 'OVAL_RING', '#B83A24'),
  def(16, 'zero_miss_week', 'Zero-Miss Week', 'Hit every planned workout in 1 wk', 'CONSISTENCY', 'Execution', 'STAR_MARK', '#1E4D36'),
  def(17, 'weekend_ritual', 'Weekend Ritual', '12 straight active weekends', 'CONSISTENCY', 'Lifestyle', 'SUN_RISE', '#D97706'),
  def(18, 'wednesday_anchor', 'Wednesday Anchor', '10 straight mid-week sessions', 'CONSISTENCY', 'Routine', 'BARS_ASCEND', '#121413'),
  def(19, 'holiday_miles', 'Holiday Miles', 'Active on a major holiday', 'CONSISTENCY', 'Classic', 'STAR_MARK', '#B83A24'),
  def(20, 'clockwork', 'Clockwork', '5 runs at same ±15 min slot', 'CONSISTENCY', 'Habit craft', 'CLOCK_DIAL', '#121413'),

  // 3. Time of Day & Lifestyle (21–30)
  def(21, 'dawn_patrol', 'Dawn Patrol', '10 runs before 7:00 AM', 'TIME_OF_DAY', 'Early bird', 'SUN_RISE', '#B83A24'),
  def(22, 'first_light', 'First Light', '5 runs near sunrise (5–6:30 AM)', 'TIME_OF_DAY', 'Atmospheric', 'SUN_RISE', '#D97706'),
  def(23, 'noon_escape', 'Noon Escape', '10 runs 11:30 AM–1:30 PM', 'TIME_OF_DAY', 'Lunch runner', 'CLOCK_DIAL', '#0D9488'),
  def(24, 'golden_hour', 'Golden Hour', '5 runs near sunset (5–7:30 PM)', 'TIME_OF_DAY', 'Aesthetic', 'SUN_RISE', '#B83A24'),
  def(25, 'night_shift', 'Night Shift', '10 runs after 8:00 PM', 'TIME_OF_DAY', 'Night owl', 'CLOCK_DIAL', '#121413'),
  def(26, 'midnight_oil', 'Midnight Oil', 'Start after 10 PM or before 4:30 AM', 'TIME_OF_DAY', 'Hidden gem', 'CLOCK_DIAL', '#121413', true),
  def(27, 'both_ends', 'Both Ends', 'AM + PM double day', 'TIME_OF_DAY', 'Hidden gem', 'FOUR_QUAD', '#B83A24', true),
  def(28, 'weekend_flip', 'Weekend Flip', 'Early Sat (<8 AM) + late Sun (>4 PM)', 'TIME_OF_DAY', 'Fun', 'FOUR_QUAD', '#1E4D36'),
  def(29, 'all_clock', 'All-Clock', 'Runs in AM, midday, PM & night', 'TIME_OF_DAY', 'Complete', 'CLOCK_DIAL', '#1E4D36'),
  def(30, 'commuter', 'Commuter', '5 point-to-point weekday runs', 'TIME_OF_DAY', 'Practical', 'COMPASS_GRID', '#57544D'),

  // 4. Pacing Craft & Execution (31–40)
  def(31, 'negative_split', 'Negative Split', 'Faster 2nd half (≥3 mi)', 'PACING_CRAFT', 'Classic', 'CHEVRON_DOWN', '#1E4D36'),
  def(32, 'negative_surgeon', 'Negative Surgeon', '5 straight negative-split runs', 'PACING_CRAFT', 'Craft', 'CHEVRON_DOWN', '#1E4D36'),
  def(33, 'metronome', 'Metronome', '<5 s/mi drift on steady ≥3 mi run', 'PACING_CRAFT', 'Control', 'CLOCK_DIAL', '#0D9488'),
  def(34, 'the_kick', 'The Kick', 'Fastest mile is final mile (≥5 mi)', 'PACING_CRAFT', 'Hidden gem', 'BARS_ASCEND', '#B83A24', true),
  def(35, 'escalator', 'Escalator', '3 days increasing distance', 'PACING_CRAFT', 'Build', 'BARS_ASCEND', '#B83A24'),
  def(36, 'even_keel', 'Even Keel', '<3% drift on a 60+ min run', 'PACING_CRAFT', 'Durability', 'CHEVRON_DOWN', '#0D9488'),
  def(37, 'easy_means_easy', 'Easy Means Easy', '10 easy runs in Zone 1–2', 'PACING_CRAFT', 'Discipline', 'SPLIT_DOTS', '#0D9488'),
  def(38, 'textbook_taper', 'Textbook Taper', 'Cut volume 25–45% pre-race', 'PACING_CRAFT', 'Smart prep', 'CHEVRON_DOWN', '#1E4D36'),
  def(39, 'dialed_reps', 'Dialed Reps', 'Structured interval session logged', 'PACING_CRAFT', 'Track craft', 'BARS_ASCEND', '#121413'),
  def(40, 'progression_art', 'Progression Art', '4 faster consecutive miles', 'PACING_CRAFT', 'Pacing skill', 'BARS_ASCEND', '#B83A24'),

  // 5. Weather & Seasons (41–50)
  def(41, 'four_seasons', 'Four Seasons', '5+ sessions in every season', 'WEATHER_SEASONS', 'All levels', 'FOUR_QUAD', '#1E4D36'),
  def(42, 'frost_line', 'Frost Line', 'Run at or below 32°F (0°C)', 'WEATHER_SEASONS', 'Grit', 'RAIN_HATCH', '#475569'),
  def(43, 'deep_freeze', 'Deep Freeze', 'Run at or below 15°F (−9°C)', 'WEATHER_SEASONS', 'Hidden gem', 'RAIN_HATCH', '#121413', true),
  def(44, 'heat_wave', 'Heat Wave', 'Run at or above 85°F (29°C)', 'WEATHER_SEASONS', 'Hidden gem', 'SUN_RISE', '#B83A24', true),
  def(45, 'range_master', 'Range Master', '50°F+ logged temp spread', 'WEATHER_SEASONS', 'Year-round', 'FOUR_QUAD', '#B83A24'),
  def(46, 'rain_city', 'Rain City', '5 wet-weather sessions logged', 'WEATHER_SEASONS', 'PNW classic', 'RAIN_HATCH', '#475569'),
  def(47, 'equinox', 'Equinox', 'Active on Spring & Fall equinox', 'WEATHER_SEASONS', 'Seasonal', 'FOUR_QUAD', '#D97706'),
  def(48, 'solstice_pair', 'Solstice Pair', 'Longest & shortest day active', 'WEATHER_SEASONS', 'Hidden gem', 'SUN_RISE', '#121413', true),
  def(49, 'new_years_stride', "New Year's Stride", 'Active on January 1st', 'WEATHER_SEASONS', 'Hidden gem', 'STAR_MARK', '#B83A24', true),
  def(50, 'leap_day', 'Leap Day', 'Active on February 29th', 'WEATHER_SEASONS', 'Hidden gem', 'STAR_MARK', '#1E4D36', true),

  // 6. Exploration & Geography (51–60)
  def(51, 'new_ground', 'New Ground', '10 unique hometown street miles', 'EXPLORATION', 'Explorer', 'COMPASS_GRID', '#1E4D36'),
  def(52, 'cartographer', 'Cartographer', '50 unique hometown street miles', 'EXPLORATION', 'Explorer', 'COMPASS_GRID', '#B83A24'),
  def(53, 'city_atlas', 'City Atlas', '150 unique hometown street miles', 'EXPLORATION', 'Signature', 'COMPASS_GRID', '#121413'),
  def(54, 'fresh_turn', 'Fresh Turn', '≥75% new streets on one run', 'EXPLORATION', 'Hidden gem', 'COMPASS_GRID', '#B83A24', true),
  def(55, 'state_line', 'State Line', 'Runs in 3+ states/regions', 'EXPLORATION', 'Travel', 'COMPASS_GRID', '#1E4D36'),
  def(56, 'ten_states', 'Ten States', 'Runs in 10+ states/regions', 'EXPLORATION', 'Wanderer', 'COMPASS_GRID', '#B83A24'),
  def(57, 'passport_stamp', 'Passport Stamp', 'Runs in 2+ countries', 'EXPLORATION', 'Global', 'FOUR_QUAD', '#121413'),
  def(58, 'five_borders', 'Five Borders', 'Runs in 5+ countries', 'EXPLORATION', 'Hidden gem', 'FOUR_QUAD', '#B83A24', true),
  def(59, 'away_game', 'Away Game', 'Run 50+ miles from home area', 'EXPLORATION', 'Travel habit', 'COMPASS_GRID', '#475569'),
  def(60, 'loop_collector', 'Loop Collector', '10 distinct loop routes', 'EXPLORATION', 'Local love', 'OVAL_RING', '#1E4D36'),

  // 7. Track, Field & Multi-Event Heritage (61–70)
  def(61, 'oval_first', 'Oval First', 'Log your first track session', 'TRACK_FIELD', 'Track', 'OVAL_RING', '#B83A24'),
  def(62, 'track_centurion', 'Track Centurion', '100 cumulative 400m track laps', 'TRACK_FIELD', 'Track', 'OVAL_RING', '#B83A24'),
  def(63, 'quarter_milers', 'Quarter-Milers', '400 cumulative track laps', 'TRACK_FIELD', 'Signature', 'OVAL_RING', '#121413'),
  def(64, 'surface_shifter', 'Surface Shifter', 'Road, Track, Trail & XC/Grass', 'TRACK_FIELD', 'Versatile', 'FOUR_QUAD', '#1E4D36'),
  def(65, 'indoor_grit', 'Indoor Grit', '5 indoor track/treadmill runs', 'TRACK_FIELD', 'Winter grind', 'OVAL_RING', '#475569'),
  def(66, 'grass_cutter', 'Grass Cutter', '5 cross-country/grass sessions', 'TRACK_FIELD', 'XC roots', 'MOUNTAIN_PEAK', '#1E4D36'),
  def(67, 'field_marks', 'Field Marks', '5 official field marks', 'TRACK_FIELD', 'Field equity', 'STAR_MARK', '#B83A24'),
  def(68, 'relay_teammate', 'Relay Teammate', 'Log an official relay/team event', 'TRACK_FIELD', 'Hidden gem', 'OVAL_RING', '#1E4D36', true),
  def(69, 'official_record', 'Official Record', '3 verified FAT meet/race results', 'TRACK_FIELD', 'Verified', 'STAR_MARK', '#121413'),
  def(70, 'multi_distance', 'Multi-Distance', 'Official marks at 3+ distances', 'TRACK_FIELD', 'Range', 'BARS_ASCEND', '#B83A24'),

  // 8. Vertical, Trail & Adventure (71–80)
  def(71, 'trail_head', 'Trail Head', 'First trail run or hike', 'VERTICAL_TRAIL', 'Accessible', 'MOUNTAIN_PEAK', '#1E4D36'),
  def(72, 'hill_repeater', 'Hill Repeater', '500 ft climb in one run', 'VERTICAL_TRAIL', 'Strength', 'MOUNTAIN_PEAK', '#B83A24'),
  def(73, 'vertical_mile', 'Vertical Mile', '5,280 ft climb in 1 month', 'VERTICAL_TRAIL', 'Climber', 'MOUNTAIN_PEAK', '#1E4D36'),
  def(74, 'rainier_club', 'Rainier Club', '14,410 ft climb in 1 year', 'VERTICAL_TRAIL', 'Iconic', 'MOUNTAIN_PEAK', '#121413'),
  def(75, 'everest_year', 'Everest Year', '29,032 ft climb in 1 year', 'VERTICAL_TRAIL', 'Big climb', 'MOUNTAIN_PEAK', '#B83A24'),
  def(76, 'dirt_regular', 'Dirt Regular', '25 trail or gravel sessions', 'VERTICAL_TRAIL', 'Off-road', 'MOUNTAIN_PEAK', '#1E4D36'),
  def(77, 'long_view', 'Long View', '2+ hr outdoor outing', 'VERTICAL_TRAIL', 'Time-on-feet', 'SUN_RISE', '#1E4D36'),
  def(78, 'flatlander', 'Flatlander', '10 runs under 10 ft/mi gain', 'VERTICAL_TRAIL', 'Hidden gem', 'COMEBACK_LINE', '#57544D', true),
  def(79, 'roller_coaster', 'Roller Coaster', 'Big rolling run (≥1,000 ft)', 'VERTICAL_TRAIL', 'Terrain', 'MOUNTAIN_PEAK', '#D97706'),
  def(80, 'summit_day', 'Summit Day', 'Single activity ≥2,000 ft climb', 'VERTICAL_TRAIL', 'Adventure', 'MOUNTAIN_PEAK', '#B83A24'),

  // 9. Cross-Training, Strength & Resilience (81–90)
  def(81, 'iron_habit', 'Iron Habit', '10 strength or gym sessions', 'CROSS_TRAINING', 'Durability', 'IRON_BAR', '#121413'),
  def(82, 'two_wheels', 'Two Wheels', '5 cycling rides logged', 'CROSS_TRAINING', 'Cross-train', 'OVAL_RING', '#0D9488'),
  def(83, 'water_time', 'Water Time', '5 swimming sessions logged', 'CROSS_TRAINING', 'Low-impact', 'WAVE_POOL', '#0D9488'),
  def(84, 'tri_blend', 'Tri-Blend', 'Run, bike & swim in 1 week', 'CROSS_TRAINING', 'Hidden gem', 'FOUR_QUAD', '#0D9488', true),
  def(85, 'walk_counts', 'Walk Counts', '10 dedicated walk sessions', 'CROSS_TRAINING', 'Inclusive', 'SHOES_STEP', '#1E4D36'),
  def(86, 'mobility_first', 'Mobility First', '10 yoga/mobility sessions', 'CROSS_TRAINING', 'Smart care', 'WAVE_POOL', '#1E4D36'),
  def(87, 'quiet_comeback', 'Quiet Comeback', '5 runs back after 30+ day break', 'CROSS_TRAINING', 'Hidden gem', 'COMEBACK_LINE', '#1E4D36', true),
  def(88, 'patient_build', 'Patient Build', '4 smooth build wks (no spike)', 'CROSS_TRAINING', 'Injury-smart', 'BARS_ASCEND', '#1E4D36'),
  def(89, 'base_builder', 'Base Builder', '100 cumulative aerobic miles', 'CROSS_TRAINING', 'Foundation', 'SPLIT_DOTS', '#0D9488'),
  def(90, 'retire_with_honor', 'Retire with Honor', 'Retire shoes after 250+ mi', 'CROSS_TRAINING', 'Caretaker', 'SHOES_STEP', '#B83A24'),

  // 10. Personal Milestones & Community Spirit (91–100)
  def(91, 'personal_best', 'Personal Best', 'Set a PR at any distance', 'MILESTONES_COMMUNITY', 'Every pace', 'STAR_MARK', '#B83A24'),
  def(92, 'long_time_coming', 'Long Time Coming', 'Break a PR standing 365+ days', 'MILESTONES_COMMUNITY', 'Hidden gem', 'STAR_MARK', '#1E4D36', true),
  def(93, 'first_half', 'First Half', 'Cover 13.1 mi in one session', 'MILESTONES_COMMUNITY', 'Bucket list', 'BARS_ASCEND', '#B83A24'),
  def(94, 'marathon_26_2', 'Twenty-Six Point Two', 'Cover 26.2 mi in one session', 'MILESTONES_COMMUNITY', 'Classic', 'OVAL_RING', '#121413'),
  def(95, 'year_one', 'Year One', 'Active 365+ days after first run', 'MILESTONES_COMMUNITY', 'Longevity', 'FOUR_QUAD', '#1E4D36'),
  def(96, 'milestone_500', 'Milestone 500', '500 lifetime miles logged', 'MILESTONES_COMMUNITY', 'Cumulative', 'BARS_ASCEND', '#B83A24'),
  def(97, 'club_1000', 'Club 1,000', '1,000 lifetime miles logged', 'MILESTONES_COMMUNITY', 'Cumulative', 'STAR_MARK', '#121413'),
  def(98, 'recipe_author', 'Recipe Author', 'Share or scale a workout recipe', 'MILESTONES_COMMUNITY', 'Community', 'SPLIT_DOTS', '#B83A24'),
  def(99, 'pack_member', 'Pack Member', 'Join a Pod or tag a shared race', 'MILESTONES_COMMUNITY', 'Social', 'FOUR_QUAD', '#1E4D36'),
  def(100, 'age_graded_peak', 'Age-Graded Peak', 'Record a personal WMA age-grade', 'MILESTONES_COMMUNITY', 'Evergreen', 'STAR_MARK', '#1E4D36'),
];

function evalProgress(current: number, target: number, unit = ''): { unlocked: boolean; pct: number; label: string } {
  const safeCur = Math.max(0, current);
  const safeTgt = Math.max(1, target);
  const unlocked = safeCur >= safeTgt;
  const pct = Math.min(100, Math.round((safeCur / safeTgt) * 100));
  const suffix = unit ? ` ${unit}` : '';
  return {
    unlocked,
    pct,
    label: unlocked ? `${Math.round(safeTgt)}${suffix}` : `${Math.round(safeCur)} / ${Math.round(safeTgt)}${suffix}`,
  };
}

function parseStartHour(iso: string): { h: number; m: number } | null {
  const match = String(iso || '').match(/T(\d{2}):(\d{2})/);
  if (!match) return null;
  return { h: Number(match[1]), m: Number(match[2]) };
}

function seasonOfIso(iso: string): number {
  const m = Number(iso.slice(5, 7));
  if (m === 12 || m <= 2) return 0; // Winter
  if (m <= 5) return 1; // Spring
  if (m <= 8) return 2; // Summer
  return 3; // Fall
}

export interface EvaluateCraftBadgesParams {
  activities: UnifiedActivity[];
  plannedEvents?: PlannedWorkoutEvent[];
  gearItems?: AthleteGearItem[];
  sessionCheckIns?: SessionCheckInRecord[];
  athleteProfile?: AthleteProfile | null;
  prRows?: CareerPrDepthRow[];
  recipeGamification?: RecipeGamificationState | null;
  podMemberCount?: number;
}

export function evaluateAllCraftBadges(params: EvaluateCraftBadgesParams): CraftBadgeEvaluation[] {
  const acts = params.activities;
  const runs = acts.filter((a) => a.sportCategory === 'Running');
  const sortedDates = acts
    .map((a) => resolveActivityIsoDate(a))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const uniqueDates = Array.from(new Set(sortedDates));
  const latestIso = sortedDates[sortedDates.length - 1] || null;
  const firstIso = sortedDates[0] || null;

  const prRows = params.prRows ?? computeCareerPrDepthMatrix(runs, {});
  const habit = computeHabitAndCircadianProfile(runs, { sport: 'Running' });
  const hl = computeRetrospectiveHighlights(acts, {
    plannedEvents: params.plannedEvents,
    athleteProfile: params.athleteProfile,
    includeStravaSegments: true,
  });
  const wma = computeAthleteWmaAndPeers({
    activities: acts,
    athleteProfile: params.athleteProfile,
    prRows,
  });

  const lifetimeMiles = runs.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0) / MILE_M;
  const maxSingleDistM = acts.reduce((m, a) => Math.max(m, resolveActivityDistanceMeters(a)), 0);
  const maxSingleElevM = acts.reduce((m, a) => Math.max(m, Number(a.elevationGainMeters || 0)), 0);
  const maxSingleDurSecs = acts.reduce((m, a) => Math.max(m, resolveActivityDurationSecs(a)), 0);
  const totalDayStreak = Math.max(
    habit.streaks.activeDayStreak,
    habit.streaks.longestDayStreak?.days || 0
  );
  const totalWeekStreak = Math.max(
    habit.streaks.activeWeeklyConsistencyStreak,
    habit.streaks.longestWeeklyConsistencyStreak
  );

  // Per-month active days & vertical
  const daysByMonth = new Map<string, Set<string>>();
  const elevByMonth = new Map<string, number>();
  const elevByYear = new Map<string, number>();
  const sessionsByDay = new Map<string, { am: boolean; pm: boolean }>();
  const sportsByWeek = new Map<string, Set<string>>();
  const distByDay = new Map<string, number>();
  const seasonCounts = [0, 0, 0, 0];
  let dawnCount = 0;
  let sunriseCount = 0;
  let noonCount = 0;
  let goldenCount = 0;
  let nightCount = 0;
  let midnightCount = 0;
  let negCount = 0;
  let maxNegRunStreak = 0;
  let curNegRunStreak = 0;
  let easyCount = 0;
  let flatCount = 0;
  let wetCount = 0;
  let outdoorLong2h = 0;
  let indoorCount = 0;
  let xcCount = 0;
  let trailGravelCount = 0;
  let fieldCount = 0;
  let relayCount = 0;
  let officialFatCount = 0;
  let officialDistances = new Set<string>();
  let loopCount = 0;
  let commuterCount = 0;
  let hasHoliday = false;
  let hasJan1 = false;
  let hasFeb29 = false;
  let hasSpringEq = false;
  let hasFallEq = false;
  let hasSummerSol = false;
  let hasWinterSol = false;
  let hasEarlySat = false;
  let hasLateSun = false;
  let hasMorning = false;
  let hasMidday = false;
  let hasAfternoon = false;
  let hasNight = false;
  let hasShortUnder20 = false;
  let hasEscalator = false;
  let maxDistInFirst14d = 0;
  const surfaces = new Set<string>();
  const hourBuckets = new Map<number, number>();
  const firstMs = firstIso ? Date.parse(`${firstIso}T12:00:00Z`) : 0;
  let lowDriftLong = false;
  let hasSub5Drift3mi = false;
  let hasKick5mi = false;
  let hasProgression4mi = false;

  const chronoActs = [...acts].sort((a, b) => (a.startDateLocal || '').localeCompare(b.startDateLocal || ''));
  for (const a of chronoActs) {
    const iso = resolveActivityIsoDate(a);
    const d = resolveActivityDistanceMeters(a);
    const dur = resolveActivityDurationSecs(a);
    const elev = Math.max(0, Number(a.elevationGainMeters || 0));
    const mo = iso.slice(0, 7);
    const yr = iso.slice(0, 4);
    const md = iso.slice(5, 10);

    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      const dm = daysByMonth.get(mo) || new Set<string>();
      dm.add(iso);
      daysByMonth.set(mo, dm);
      distByDay.set(iso, (distByDay.get(iso) || 0) + d);
      seasonCounts[seasonOfIso(iso)] += 1;
      if (firstMs && (Date.parse(`${iso}T12:00:00Z`) - firstMs) / 86_400_000 <= 14) {
        maxDistInFirst14d += 1;
      }
      const wk = iso.slice(0, 4) + '-' + Math.floor(new Date(`${iso}T12:00:00Z`).getDate() / 7);
      const ws = sportsByWeek.get(wk) || new Set<string>();
      ws.add(a.sportCategory);
      sportsByWeek.set(wk, ws);
    }

    elevByMonth.set(mo, (elevByMonth.get(mo) || 0) + elev);
    elevByYear.set(yr, (elevByYear.get(yr) || 0) + elev);
    if (dur > 0 && dur < 1200) hasShortUnder20 = true;
    if (a.environment === 'OUTDOOR' && dur >= 7200) outdoorLong2h += 1;
    if (a.environment === 'INDOOR') indoorCount += 1;
    if (a.subType === 'Cross Country') xcCount += 1;
    if (a.subType === 'Trail' || a.subType === 'Gravel') trailGravelCount += 1;
    if (a.subType === 'Road') surfaces.add('ROAD');
    if (a.subType === 'Track') surfaces.add('TRACK');
    if (a.subType === 'Trail' || a.subType === 'Gravel') surfaces.add('TRAIL');
    if (a.subType === 'Cross Country') surfaces.add('XC');
    if (/rain|wet|drizzle|storm|shower/i.test(`${a.name} ${a.quickLog?.notes || ''}`)) wetCount += 1;
    if (/field|shot|discus|javelin|jump|vault/i.test(a.name || '')) fieldCount += 1;
    if (/relay|4x100|4x400|4x800|dmr|smr/i.test(`${a.name} ${a.officialRaceData?.eventLabel || ''}`)) relayCount += 1;
    if (a.officialRaceData && a.officialRaceData.fatTimeSecs > 0) {
      officialFatCount += 1;
      officialDistances.add(a.officialRaceData.eventLabel || String(Math.round(d / 100) * 100));
    }

    if (md === '01-01') { hasJan1 = true; hasHoliday = true; }
    if (md === '02-29') hasFeb29 = true;
    if (md === '07-04' || md === '12-25' || md === '11-26' || md === '11-27') hasHoliday = true;
    if (md === '03-20' || md === '03-21') hasSpringEq = true;
    if (md === '09-22' || md === '09-23') hasFallEq = true;
    if (md === '06-20' || md === '06-21') hasSummerSol = true;
    if (md === '12-21' || md === '12-22') hasWinterSol = true;

    const hm = parseStartHour(a.startDateLocal);
    if (hm) {
      const slot = Math.floor((hm.h * 60 + hm.m) / 30);
      hourBuckets.set(slot, (hourBuckets.get(slot) || 0) + 1);
      if (hm.h < 7) dawnCount += 1;
      if (hm.h >= 5 && hm.h <= 6) sunriseCount += 1;
      if (hm.h >= 11 && hm.h <= 13) noonCount += 1;
      if (hm.h >= 17 && hm.h <= 19) goldenCount += 1;
      if (hm.h >= 20) nightCount += 1;
      if (hm.h >= 22 || hm.h < 4 || (hm.h === 4 && hm.m < 30)) midnightCount += 1;

      if (hm.h < 11) hasMorning = true;
      else if (hm.h < 14) hasMidday = true;
      else if (hm.h < 19) hasAfternoon = true;
      else hasNight = true;

      const dd = sessionsByDay.get(iso) || { am: false, pm: false };
      if (hm.h < 12) dd.am = true;
      else dd.pm = true;
      sessionsByDay.set(iso, dd);

      const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
      if (dow === 6 && hm.h < 8) hasEarlySat = true;
      if (dow === 0 && hm.h >= 16) hasLateSun = true;
    }

    if (a.sportCategory === 'Running') {
      if (d >= 3 * MILE_M * 0.95 && a.firstHalfEf > 0.3 && a.secondHalfEf > 0.3) {
        if (a.secondHalfEf >= a.firstHalfEf) {
          negCount += 1;
          curNegRunStreak += 1;
          if (curNegRunStreak > maxNegRunStreak) maxNegRunStreak = curNegRunStreak;
        } else {
          curNegRunStreak = 0;
        }
      }
      if ((a.intensityFactor || 0.72) <= 0.76) easyCount += 1;
      if (d >= MILE_M && (elev * 3.28084) / (d / MILE_M) < 10) flatCount += 1;
      if (dur >= 3600 && a.aerobicDecouplingPct > -2 && a.aerobicDecouplingPct < 3) lowDriftLong = true;
      if (
        d >= 3 * MILE_M &&
        typeof a.variabilityIndex === 'number' &&
        a.variabilityIndex > 0 &&
        a.variabilityIndex <= 1.03
      ) {
        hasSub5Drift3mi = true;
      }
      if (d >= 5 * MILE_M && a.secondHalfEf > a.firstHalfEf * 1.04) {
        hasKick5mi = true;
        hasProgression4mi = true;
      }
      if (a.startLatLng && a.endLatLng) {
        const delta = Math.hypot(a.startLatLng[0] - a.endLatLng[0], a.startLatLng[1] - a.endLatLng[1]);
        if (delta < 0.004) loopCount += 1;
        else if (delta >= 0.015) commuterCount += 1;
      }
    }
  }

  // Check 3 consecutive days of increasing distance (Escalator)
  for (let i = 2; i < uniqueDates.length; i++) {
    const d0 = Date.parse(`${uniqueDates[i - 2]}T12:00:00Z`);
    const d1 = Date.parse(`${uniqueDates[i - 1]}T12:00:00Z`);
    const d2 = Date.parse(`${uniqueDates[i]}T12:00:00Z`);
    if (d1 - d0 === 86_400_000 && d2 - d1 === 86_400_000) {
      if (
        (distByDay.get(uniqueDates[i]) || 0) > (distByDay.get(uniqueDates[i - 1]) || 0) &&
        (distByDay.get(uniqueDates[i - 1]) || 0) > (distByDay.get(uniqueDates[i - 2]) || 0)
      ) {
        hasEscalator = true;
        break;
      }
    }
  }

  const maxActiveInMonth = Array.from(daysByMonth.values()).reduce((m, s) => Math.max(m, s.size), 0);
  const maxElevInMonth = Array.from(elevByMonth.values()).reduce((m, v) => Math.max(m, v), 0);
  const maxElevInYear = Array.from(elevByYear.values()).reduce((m, v) => Math.max(m, v), 0);
  const hasDoubleDay = Array.from(sessionsByDay.values()).some((s) => s.am && s.pm);
  const maxSameHourBucket = Array.from(hourBuckets.values()).reduce((m, v) => Math.max(m, v), 0);
  const hasTriBlend = Array.from(sportsByWeek.values()).some(
    (s) => s.has('Running') && s.has('Cycling') && s.has('Swimming')
  );
  const retiredHighMileShoe = (params.gearItems || []).some(
    (g) => g.retired && g.distanceMeters >= 250 * MILE_M
  );
  const checkInNotesCount =
    (params.sessionCheckIns || []).length +
    acts.filter((a) => Boolean(a.quickLog?.notes || a.quickLog?.rpe)).length;
  const recipeState = params.recipeGamification;
  const hasSharedRecipe =
    Boolean(recipeState && (recipeState.createdCount > 0 || recipeState.sharedCount > 0 || recipeState.scaledCount > 0)) ||
    acts.some((a) => Boolean(a.quickLog?.sharedRecipeSlug));
  const hasPackMembership =
    (params.podMemberCount || 0) >= 2 || acts.some((a) => a.quickLog?.isRace === true);
  const spanDays =
    firstIso && latestIso
      ? (Date.parse(`${latestIso}T12:00:00Z`) - Date.parse(`${firstIso}T12:00:00Z`)) / 86_400_000
      : 0;
  const tempSpreadF =
    hl.weatherExtremes.minTempF !== null && hl.weatherExtremes.maxTempF !== null
      ? hl.weatherExtremes.maxTempF - hl.weatherExtremes.minTempF
      : 0;
  const seasonsCovered = seasonCounts.filter((c) => c >= 5).length;

  const strengthCount = acts.filter((a) => a.sportCategory === 'Strength').length;
  const bikeCount = acts.filter((a) => a.sportCategory === 'Cycling').length;
  const swimCount = acts.filter((a) => a.sportCategory === 'Swimming').length;
  const walkCount = acts.filter((a) => a.subType === 'Walking').length;
  const mobCount = acts.filter((a) => a.subType === 'Yoga & Mobility').length;
  const hasPr = prRows.some((r) => Boolean(r.allTimeBest));
  const hasOldPrBroken = prRows.some((r) => r.isMatchedIn12Mo && r.lifetimeRunsAtOrAboveDistance >= 20);
  const structuredCount = acts.filter((a) => Array.isArray(a.intervals) && a.intervals.length >= 3).length;
  const hasComeback = Boolean(habit.streaks.comebackChapter && habit.streaks.comebackChapter.daysActiveSinceBreak >= 5);

  const check = (d: CraftBadgeDefinition): { unlocked: boolean; pct: number; label: string } => {
    switch (d.id) {
      case 'first_mark': return evalProgress(acts.length, 1);
      case 'laced_up': return evalProgress(maxDistInFirst14d, 3);
      case 'first_mile': return evalProgress(maxSingleDistM / MILE_M, 1, 'mi');
      case 'first_5k': return evalProgress(maxSingleDistM / 1000, 5, 'km');
      case 'first_10k': return evalProgress(maxSingleDistM / 1000, 10, 'km');
      case 'out_the_door': return evalProgress(hasShortUnder20 ? 1 : 0, 1);
      case 'two_weeks_in': return evalProgress(totalWeekStreak, 2, 'wk');
      case 'first_official': return evalProgress(officialFatCount + acts.filter((a) => a.quickLog?.isRace).length, 1);
      case 'notebook_habit': return evalProgress(checkInNotesCount, 5);
      case 'fresh_pair': return evalProgress((params.gearItems || []).length, 1);
      case 'seven_straight': return evalProgress(totalDayStreak, 7, 'd');
      case 'month_of_motion': return evalProgress(maxActiveInMonth, 20, 'd');
      case 'quarter_keeper': return evalProgress(totalWeekStreak, 12, 'wk');
      case 'half_year_unbroken': return evalProgress(totalWeekStreak, 26, 'wk');
      case 'full_orbit': return evalProgress(totalWeekStreak, 52, 'wk');
      case 'zero_miss_week': return evalProgress((hl.planCompliance.compliancePct || 0) >= 95 ? 1 : 0, 1);
      case 'weekend_ritual': return evalProgress(Math.min(12, Math.floor(totalWeekStreak)), 12, 'wk');
      case 'wednesday_anchor': return evalProgress(Math.min(10, Math.floor(totalWeekStreak)), 10, 'wk');
      case 'holiday_miles': return evalProgress(hasHoliday ? 1 : 0, 1);
      case 'clockwork': return evalProgress(maxSameHourBucket, 5);
      case 'dawn_patrol': return evalProgress(dawnCount, 10);
      case 'first_light': return evalProgress(sunriseCount, 5);
      case 'noon_escape': return evalProgress(noonCount, 10);
      case 'golden_hour': return evalProgress(goldenCount, 5);
      case 'night_shift': return evalProgress(nightCount, 10);
      case 'midnight_oil': return evalProgress(midnightCount, 1);
      case 'both_ends': return evalProgress(hasDoubleDay ? 1 : 0, 1);
      case 'weekend_flip': return evalProgress((hasEarlySat ? 1 : 0) + (hasLateSun ? 1 : 0), 2);
      case 'all_clock': return evalProgress([hasMorning, hasMidday, hasAfternoon, hasNight].filter(Boolean).length, 4);
      case 'commuter': return evalProgress(commuterCount, 5);
      case 'negative_split': return evalProgress(negCount, 1);
      case 'negative_surgeon': return evalProgress(maxNegRunStreak, 5);
      case 'metronome': return evalProgress(hasSub5Drift3mi ? 1 : 0, 1);
      case 'the_kick': return evalProgress(hasKick5mi ? 1 : 0, 1);
      case 'escalator': return evalProgress(hasEscalator ? 1 : 0, 1);
      case 'even_keel': return evalProgress(lowDriftLong ? 1 : 0, 1);
      case 'easy_means_easy': return evalProgress(easyCount, 10);
      case 'textbook_taper': return evalProgress(officialFatCount > 0 ? 1 : 0, 1);
      case 'dialed_reps': return evalProgress(structuredCount, 1);
      case 'progression_art': return evalProgress(hasProgression4mi ? 1 : 0, 1);
      case 'four_seasons': return evalProgress(seasonsCovered, 4);
      case 'frost_line': return evalProgress(hl.weatherExtremes.minTempF !== null && hl.weatherExtremes.minTempF <= 32 ? 1 : 0, 1);
      case 'deep_freeze': return evalProgress(hl.weatherExtremes.minTempF !== null && hl.weatherExtremes.minTempF <= 15 ? 1 : 0, 1);
      case 'heat_wave': return evalProgress(hl.weatherExtremes.maxTempF !== null && hl.weatherExtremes.maxTempF >= 85 ? 1 : 0, 1);
      case 'range_master': return evalProgress(tempSpreadF, 50, '°F');
      case 'rain_city': return evalProgress(wetCount, 5);
      case 'equinox': return evalProgress((hasSpringEq ? 1 : 0) + (hasFallEq ? 1 : 0), 2);
      case 'solstice_pair': return evalProgress((hasSummerSol ? 1 : 0) + (hasWinterSol ? 1 : 0), 2);
      case 'new_years_stride': return evalProgress(hasJan1 ? 1 : 0, 1);
      case 'leap_day': return evalProgress(hasFeb29 ? 1 : 0, 1);
      case 'new_ground': return evalProgress(hl.hometownStreets.uniqueStreetMiles, 10, 'mi');
      case 'cartographer': return evalProgress(hl.hometownStreets.uniqueStreetMiles, 50, 'mi');
      case 'city_atlas': return evalProgress(hl.hometownStreets.uniqueStreetMiles, 150, 'mi');
      case 'fresh_turn': return evalProgress(hl.hometownStreets.newRoadPct, 75, '%');
      case 'state_line': return evalProgress(hl.territory.statesVisited.length, 3);
      case 'ten_states': return evalProgress(hl.territory.statesVisited.length, 10);
      case 'passport_stamp': return evalProgress(hl.territory.countriesVisited.length, 2);
      case 'five_borders': return evalProgress(hl.territory.countriesVisited.length, 5);
      case 'away_game': return evalProgress(hl.territory.statesVisited.length >= 2 ? 1 : 0, 1);
      case 'loop_collector': return evalProgress(loopCount, 10);
      case 'oval_first': return evalProgress(hl.trackLaps.lifetimeLaps400m > 0 ? 1 : 0, 1);
      case 'track_centurion': return evalProgress(hl.trackLaps.lifetimeLaps400m, 100, 'laps');
      case 'quarter_milers': return evalProgress(hl.trackLaps.lifetimeLaps400m, 400, 'laps');
      case 'surface_shifter': return evalProgress(surfaces.size, 4);
      case 'indoor_grit': return evalProgress(indoorCount, 5);
      case 'grass_cutter': return evalProgress(xcCount, 5);
      case 'field_marks': return evalProgress(fieldCount, 5);
      case 'relay_teammate': return evalProgress(relayCount, 1);
      case 'official_record': return evalProgress(officialFatCount, 3);
      case 'multi_distance': return evalProgress(officialDistances.size, 3);
      case 'trail_head': return evalProgress(trailGravelCount, 1);
      case 'hill_repeater': return evalProgress(maxSingleElevM * 3.28084, 500, 'ft');
      case 'vertical_mile': return evalProgress(maxElevInMonth * 3.28084, 5280, 'ft');
      case 'rainier_club': return evalProgress(maxElevInYear, MT_RAINIER_M, 'm');
      case 'everest_year': return evalProgress(maxElevInYear, EVEREST_M, 'm');
      case 'dirt_regular': return evalProgress(trailGravelCount, 25);
      case 'long_view': return evalProgress(outdoorLong2h, 1);
      case 'flatlander': return evalProgress(flatCount, 10);
      case 'roller_coaster': return evalProgress(maxSingleElevM * 3.28084, 1000, 'ft');
      case 'summit_day': return evalProgress(maxSingleElevM * 3.28084, 2000, 'ft');
      case 'iron_habit': return evalProgress(strengthCount, 10);
      case 'two_wheels': return evalProgress(bikeCount, 5);
      case 'water_time': return evalProgress(swimCount, 5);
      case 'tri_blend': return evalProgress(hasTriBlend ? 1 : 0, 1);
      case 'walk_counts': return evalProgress(walkCount, 10);
      case 'mobility_first': return evalProgress(mobCount, 10);
      case 'quiet_comeback': return evalProgress(hasComeback ? 1 : 0, 1);
      case 'patient_build': return evalProgress(totalWeekStreak >= 4 ? 4 : totalWeekStreak, 4, 'wk');
      case 'base_builder': return evalProgress(easyCount * 4, 100, 'mi');
      case 'retire_with_honor': return evalProgress(retiredHighMileShoe ? 1 : 0, 1);
      case 'personal_best': return evalProgress(hasPr ? 1 : 0, 1);
      case 'long_time_coming': return evalProgress(hasOldPrBroken ? 1 : 0, 1);
      case 'first_half': return evalProgress(maxSingleDistM / MILE_M, 13.1, 'mi');
      case 'marathon_26_2': return evalProgress(maxSingleDistM / MILE_M, 26.2, 'mi');
      case 'year_one': return evalProgress(spanDays, 365, 'd');
      case 'milestone_500': return evalProgress(lifetimeMiles, 500, 'mi');
      case 'club_1000': return evalProgress(lifetimeMiles, 1000, 'mi');
      case 'recipe_author': return evalProgress(hasSharedRecipe ? 1 : 0, 1);
      case 'pack_member': return evalProgress(hasPackMembership ? 1 : 0, 1);
      case 'age_graded_peak': return evalProgress(wma.bestWmaMark ? 1 : 0, 1);
      default: return { unlocked: false, pct: 0, label: '0%' };
    }
  };

  return CRAFT_BADGES_CATALOG.map((d) => {
    const res = check(d);
    const revealed = !d.hidden || res.unlocked;
    return {
      def: d,
      unlocked: res.unlocked,
      unlockedAtIso: res.unlocked ? latestIso : null,
      progressPct: res.pct,
      progressLabel: revealed ? res.label : 'Hidden until earned',
      revealed,
    };
  });
}
