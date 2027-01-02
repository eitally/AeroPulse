import type {
  AthleteGearItem,
  AthleteProfile,
  CareerPrDepthRow,
  CraftBadgeActivityRef,
  CraftBadgeCategory,
  CraftBadgeDefinition,
  CraftBadgeEmblemKind,
  CraftBadgeEvaluation,
  CraftBadgeEvidenceBasis,
  CraftBadgeTier,
  DistanceUnit,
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
import { isValidExternalHttpsUrl, resolveRaceMetadata } from './racePackEngine';

const MILE_M = 1609.344;
const MT_RAINIER_M = 4392;
const EVEREST_M = 8848.86;
const MAX_QUALIFYING_REFS = 12;

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const CRAFT_BADGE_CATEGORY_LABELS: Record<CraftBadgeCategory, string> = {
  BREAKTHROUGHS_PRS: 'Breakthroughs & PRs',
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
  def(100, 'age_graded_peak', 'Age-Graded Peak', 'Record a personal age-graded score', 'MILESTONES_COMMUNITY', 'Evergreen', 'STAR_MARK', '#1E4D36'),

  // 11. Breakthroughs & PRs (101–112) — living performance & physiological evolutions
  def(101, 'pr_mile', 'Mile Best', 'Set & evolve your fastest Mile', 'BREAKTHROUGHS_PRS', 'Speed PR', 'TROPHY_PR', '#B83A24'),
  def(102, 'pr_5k', '5K Best', 'Set & evolve your fastest 5K', 'BREAKTHROUGHS_PRS', 'Signature PR', 'TROPHY_PR', '#B83A24'),
  def(103, 'pr_10k', '10K Best', 'Set & evolve your fastest 10K', 'BREAKTHROUGHS_PRS', 'Endurance PR', 'TROPHY_PR', '#1E4D36'),
  def(104, 'pr_half', 'Half Marathon Best', 'Set & evolve your fastest 13.1 mi', 'BREAKTHROUGHS_PRS', 'Road PR', 'TROPHY_PR', '#121413'),
  def(105, 'pr_marathon', 'Marathon Best', 'Set & evolve your fastest 26.2 mi', 'BREAKTHROUGHS_PRS', 'Classic PR', 'TROPHY_PR', '#B83A24'),
  def(106, 'pr_ultra', 'Ultra Distance Best', 'Complete 50K, 50mi, 100K, or 100mi', 'BREAKTHROUGHS_PRS', 'Ultra PR', 'MOUNTAIN_PEAK', '#121413'),
  def(107, 'pr_speed_track', 'Track Speed Best', 'Set a 400m or 800m speed PR', 'BREAKTHROUGHS_PRS', 'Track PR', 'BOLT_PEAK', '#B83A24'),
  def(108, 'pr_lt2_climber', 'Threshold Climber', 'Push your LT2 threshold pace', 'BREAKTHROUGHS_PRS', 'Engine PR', 'BOLT_PEAK', '#0D9488'),
  def(109, 'pr_eftp_ceiling', 'Wattage Ceiling', 'Lift your cycling eFTP / 20m power', 'BREAKTHROUGHS_PRS', 'Power PR', 'BOLT_PEAK', '#D97706'),
  def(110, 'pr_ef_peak', 'Efficiency Peak', 'Hit a new steady-run GAP EF high', 'BREAKTHROUGHS_PRS', 'Physio PR', 'BOLT_PEAK', '#1E4D36'),
  def(111, 'pr_durability_iron', 'Iron Durability', 'Lowest Pa:HR drift on 60m+ steady run', 'BREAKTHROUGHS_PRS', 'Durability PR', 'CHEVRON_DOWN', '#0D9488'),
  def(112, 'pr_comeback_best', 'Fitness Crest', 'Multi-distance PR collection crest', 'BREAKTHROUGHS_PRS', 'Career PR', 'STAR_MARK', '#1E4D36'),
];

export const CRAFT_BADGE_TIER_LABELS: Record<CraftBadgeTier, string> = {
  0: 'Locked',
  1: 'Base',
  2: 'Silver',
  3: 'Gold',
  4: 'Platinum',
  5: 'Obsidian',
};

const REPEATABLE_TIER_THRESHOLDS: Record<string, { t: [number, number, number, number, number]; unit: string }> = {
  dawn_patrol: { t: [10, 25, 60, 125, 250], unit: 'runs' },
  noon_escape: { t: [10, 25, 60, 120, 200], unit: 'runs' },
  golden_hour: { t: [5, 15, 40, 85, 150], unit: 'runs' },
  night_shift: { t: [10, 25, 55, 100, 175], unit: 'runs' },
  negative_split: { t: [1, 8, 20, 45, 90], unit: 'runs' },
  easy_means_easy: { t: [10, 30, 75, 150, 300], unit: 'runs' },
  dialed_reps: { t: [1, 8, 20, 45, 90], unit: 'sessions' },
  rain_city: { t: [5, 12, 25, 50, 100], unit: 'sessions' },
  frost_line: { t: [1, 4, 10, 25, 50], unit: 'runs' },
  track_centurion: { t: [100, 250, 500, 1000, 2000], unit: 'laps' },
  dirt_regular: { t: [25, 50, 100, 175, 300], unit: 'sessions' },
  hill_repeater: { t: [1, 8, 20, 45, 90], unit: 'runs' },
  long_view: { t: [1, 6, 15, 35, 70], unit: 'outings' },
  iron_habit: { t: [10, 25, 55, 110, 200], unit: 'sessions' },
  two_wheels: { t: [5, 20, 50, 120, 250], unit: 'rides' },
  water_time: { t: [5, 15, 40, 90, 180], unit: 'swims' },
  walk_counts: { t: [10, 25, 60, 120, 200], unit: 'walks' },
  mobility_first: { t: [10, 25, 60, 120, 200], unit: 'sessions' },
  quarter_keeper: { t: [12, 26, 52, 78, 104], unit: 'wks' },
  seven_straight: { t: [7, 21, 42, 75, 120], unit: 'days' },
  milestone_500: { t: [500, 1000, 2000, 3500, 5000], unit: 'mi' },
  club_1000: { t: [1000, 2000, 3500, 6000, 10000], unit: 'mi' },
  new_ground: { t: [10, 35, 85, 175, 300], unit: 'mi' },
  official_record: { t: [3, 8, 16, 30, 50], unit: 'meets' },
  notebook_habit: { t: [5, 20, 50, 120, 250], unit: 'notes' },
  first_5k: { t: [1, 8, 25, 75, 150], unit: 'runs' },
  first_10k: { t: [1, 8, 20, 50, 100], unit: 'runs' },
  first_half: { t: [1, 3, 6, 12, 25], unit: 'runs' },
  marathon_26_2: { t: [1, 2, 4, 7, 12], unit: 'runs' },
  pr_comeback_best: { t: [1, 3, 5, 8, 11], unit: 'PRs' },
};

function computeTierFromThresholds(
  value: number,
  thresholds: [number, number, number, number, number],
  unit: string
): { tier: CraftBadgeTier; nextTarget: number | null; nextPct: number; nextLabel: string } {
  const [t1, t2, t3, t4, t5] = thresholds;
  if (value >= t5) return { tier: 5, nextTarget: null, nextPct: 100, nextLabel: `Obsidian · ${Math.round(value)} ${unit}` };
  if (value >= t4) {
    return {
      tier: 4,
      nextTarget: t5,
      nextPct: Math.min(99, Math.round(((value - t4) / Math.max(1, t5 - t4)) * 100)),
      nextLabel: `${Math.round(value)} / ${t5} ${unit} → V`,
    };
  }
  if (value >= t3) {
    return {
      tier: 3,
      nextTarget: t4,
      nextPct: Math.min(99, Math.round(((value - t3) / Math.max(1, t4 - t3)) * 100)),
      nextLabel: `${Math.round(value)} / ${t4} ${unit} → IV`,
    };
  }
  if (value >= t2) {
    return {
      tier: 2,
      nextTarget: t3,
      nextPct: Math.min(99, Math.round(((value - t2) / Math.max(1, t3 - t2)) * 100)),
      nextLabel: `${Math.round(value)} / ${t3} ${unit} → III`,
    };
  }
  if (value >= t1) {
    return {
      tier: 1,
      nextTarget: t2,
      nextPct: Math.min(99, Math.round(((value - t1) / Math.max(1, t2 - t1)) * 100)),
      nextLabel: `${Math.round(value)} / ${t2} ${unit} → II`,
    };
  }
  return {
    tier: 0,
    nextTarget: t1,
    nextPct: Math.min(99, Math.round((value / Math.max(1, t1)) * 100)),
    nextLabel: `${Math.round(value)} / ${t1} ${unit}`,
  };
}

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

function formatShortIsoDate(iso: string | null | undefined, includeYear = true): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  const y = iso.slice(0, 4);
  const mIdx = Math.max(0, Math.min(11, Number(iso.slice(5, 7)) - 1));
  const day = Number(iso.slice(8, 10));
  return includeYear ? `${MONTH_SHORT[mIdx]} ${day}, ${y}` : `${MONTH_SHORT[mIdx]} ${day}`;
}

function formatDateSpan(firstIso: string | null | undefined, lastIso: string | null | undefined): string | undefined {
  if (!firstIso || !lastIso) return undefined;
  const f = firstIso.slice(0, 10);
  const l = lastIso.slice(0, 10);
  if (f === l) return formatShortIsoDate(f, true);
  const sameYear = f.slice(0, 4) === l.slice(0, 4);
  return `${formatShortIsoDate(f, !sameYear)} – ${formatShortIsoDate(l, true)}`;
}

function formatStartTime12h(startDateLocal: string): string | undefined {
  const hm = parseStartHour(startDateLocal);
  if (!hm) return undefined;
  const suffix = hm.h >= 12 ? 'PM' : 'AM';
  const h12 = hm.h % 12 === 0 ? 12 : hm.h % 12;
  return `${h12}:${String(hm.m).padStart(2, '0')} ${suffix}`;
}

function formatDistShort(meters: number, unit: DistanceUnit): string {
  if (!meters || meters <= 0) return '0';
  if (unit === 'km') return `${(meters / 1000).toFixed(meters >= 10000 ? 1 : 2)} km`;
  return `${(meters / MILE_M).toFixed(meters >= 10 * MILE_M ? 1 : 2)} mi`;
}

function formatDurShort(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatElevShort(meters: number, unit: DistanceUnit): string {
  if (unit === 'km') return `${Math.round(meters)} m climb`;
  return `${Math.round(meters * 3.28084).toLocaleString()} ft climb`;
}

function seasonOfIso(iso: string): number {
  const m = Number(iso.slice(5, 7));
  if (m === 12 || m <= 2) return 0; // Winter
  if (m <= 5) return 1; // Spring
  if (m <= 8) return 2; // Summer
  return 3; // Fall
}

function getIsoWeekKey(iso: string): string {
  const dt = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 7);
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function toActivityRef(act: UnifiedActivity, metricDetail?: string): CraftBadgeActivityRef {
  return {
    activityId: act.id,
    dateIso: resolveActivityIsoDate(act),
    startTimeLabel: formatStartTime12h(act.startDateLocal),
    name: act.name || act.sportCategory,
    sportCategory: act.sportCategory,
    subType: act.subType,
    distanceMeters: resolveActivityDistanceMeters(act),
    durationSecs: resolveActivityDurationSecs(act),
    elevationGainMeters: Number(act.elevationGainMeters || 0),
    ...(metricDetail ? { metricDetail } : {}),
  };
}

function dedupeActsById(acts: UnifiedActivity[]): UnifiedActivity[] {
  const seen = new Set<string>();
  const out: UnifiedActivity[] = [];
  for (const a of acts) {
    if (!a || seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

function pickQualifyingRefs(
  acts: UnifiedActivity[],
  unlockingAct: UnifiedActivity | undefined,
  detailFn?: (a: UnifiedActivity) => string | undefined
): CraftBadgeActivityRef[] {
  const unique = dedupeActsById(acts);
  const ordered: UnifiedActivity[] = [];
  if (unlockingAct) ordered.push(unlockingAct);
  for (let i = unique.length - 1; i >= 0 && ordered.length < MAX_QUALIFYING_REFS; i--) {
    const a = unique[i];
    if (unlockingAct && a.id === unlockingAct.id) continue;
    ordered.push(a);
  }
  return ordered.map((a) => toActivityRef(a, detailFn ? detailFn(a) : undefined));
}

function getTempF(a: UnifiedActivity): number | null {
  const extra = a as { weatherTempC?: number | null; avgTempC?: number | null; tempF?: number | null };
  const c = extra.weatherTempC ?? extra.avgTempC ?? null;
  if (typeof c === 'number' && Number.isFinite(c)) return (c * 9) / 5 + 32;
  if (typeof extra.tempF === 'number' && Number.isFinite(extra.tempF)) return extra.tempF;
  const notes = a.quickLog?.notes || '';
  const mf = notes.match(/\b(-?\d{1,3})\s*°?\s*F\b/i);
  const mc = !mf ? notes.match(/\b(-?\d{1,2})\s*°?\s*C\b/i) : null;
  const t = mf ? Number(mf[1]) : mc ? Math.round((Number(mc[1]) * 9) / 5 + 32) : NaN;
  if (Number.isFinite(t) && t >= -20 && t <= 125) return t;
  return null;
}

function truncateShort(text: string, maxLen = 22): string {
  const clean = text.trim();
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1).trim()}…`;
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
  distanceUnit?: DistanceUnit;
}

interface ProvenancePayload {
  unlocked: boolean;
  pct: number;
  label: string;
  evidenceBasis: CraftBadgeEvidenceBasis;
  evidenceSummary: string;
  evidenceExplanation: string;
  unlockedAtIso: string | null;
  unlockingActivity?: CraftBadgeActivityRef;
  qualifyingActivities: CraftBadgeActivityRef[];
  qualifyingActivityCount: number;
  dateSpanLabel?: string;
}

export function evaluateAllCraftBadges(params: EvaluateCraftBadgesParams): CraftBadgeEvaluation[] {
  const unit: DistanceUnit = params.distanceUnit === 'km' ? 'km' : 'mi';
  const acts = params.activities;
  const chronoActs = [...acts].sort((a, b) => (a.startDateLocal || '').localeCompare(b.startDateLocal || ''));
  const chronoRuns = chronoActs.filter((a) => a.sportCategory === 'Running');
  const runs = acts.filter((a) => a.sportCategory === 'Running');
  const actById = new Map<string, UnifiedActivity>();
  for (const a of chronoActs) actById.set(a.id, a);

  const sortedDates = chronoActs
    .map((a) => resolveActivityIsoDate(a))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const uniqueDates = Array.from(new Set(sortedDates));
  const firstIso = sortedDates[0] || null;
  const latestIso = sortedDates[sortedDates.length - 1] || null;
  const firstMs = firstIso ? Date.parse(`${firstIso}T12:00:00Z`) : 0;

  const prRows = params.prRows ?? computeCareerPrDepthMatrix(runs, { distanceUnit: unit });
  const habit = computeHabitAndCircadianProfile(runs, { sport: 'Running', distanceUnit: unit });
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
  const totalDayStreak = Math.max(
    habit.streaks.activeDayStreak,
    habit.streaks.longestDayStreak?.days || 0
  );
  const totalWeekStreak = Math.max(
    habit.streaks.activeWeeklyConsistencyStreak,
    habit.streaks.longestWeeklyConsistencyStreak
  );

  // Qualifying activity buckets populated in one chronological pass
  const first14dActs: UnifiedActivity[] = [];
  const oneMileActs: UnifiedActivity[] = [];
  const fiveKActs: UnifiedActivity[] = [];
  const tenKActs: UnifiedActivity[] = [];
  const halfActs: UnifiedActivity[] = [];
  const marathonActs: UnifiedActivity[] = [];
  const shortUnder20Acts: UnifiedActivity[] = [];
  const officialOrTaggedRaceActs: UnifiedActivity[] = [];
  const officialFatActs: UnifiedActivity[] = [];
  const noteOrRpeActs: UnifiedActivity[] = [];
  const holidayActs: UnifiedActivity[] = [];
  const jan1Acts: UnifiedActivity[] = [];
  const feb29Acts: UnifiedActivity[] = [];
  const springEqActs: UnifiedActivity[] = [];
  const fallEqActs: UnifiedActivity[] = [];
  const summerSolActs: UnifiedActivity[] = [];
  const winterSolActs: UnifiedActivity[] = [];
  const earlySatActs: UnifiedActivity[] = [];
  const lateSunActs: UnifiedActivity[] = [];
  const morningActs: UnifiedActivity[] = [];
  const middayActs: UnifiedActivity[] = [];
  const afternoonActs: UnifiedActivity[] = [];
  const nightBucketActs: UnifiedActivity[] = [];
  const dawnActs: UnifiedActivity[] = [];
  const sunriseActs: UnifiedActivity[] = [];
  const noonActs: UnifiedActivity[] = [];
  const goldenActs: UnifiedActivity[] = [];
  const nightShiftActs: UnifiedActivity[] = [];
  const midnightActs: UnifiedActivity[] = [];
  const commuterActs: UnifiedActivity[] = [];
  const loopActs: UnifiedActivity[] = [];
  const negSplitActs: UnifiedActivity[] = [];
  const metronomeActs: UnifiedActivity[] = [];
  const kick5miActs: UnifiedActivity[] = [];
  const progression4miActs: UnifiedActivity[] = [];
  const evenKeelActs: UnifiedActivity[] = [];
  const easyActs: UnifiedActivity[] = [];
  const structuredActs: UnifiedActivity[] = [];
  const frostActs: UnifiedActivity[] = [];
  const deepFreezeActs: UnifiedActivity[] = [];
  const heatWaveActs: UnifiedActivity[] = [];
  const wetActs: UnifiedActivity[] = [];
  const trackActs: UnifiedActivity[] = [];
  const indoorActs: UnifiedActivity[] = [];
  const xcActs: UnifiedActivity[] = [];
  const trailGravelActs: UnifiedActivity[] = [];
  const fieldActs: UnifiedActivity[] = [];
  const relayActs: UnifiedActivity[] = [];
  const hill500Acts: UnifiedActivity[] = [];
  const roller1000Acts: UnifiedActivity[] = [];
  const summit2000Acts: UnifiedActivity[] = [];
  const outdoorLong2hActs: UnifiedActivity[] = [];
  const flatActs: UnifiedActivity[] = [];
  const strengthActs: UnifiedActivity[] = [];
  const bikeActs: UnifiedActivity[] = [];
  const swimActs: UnifiedActivity[] = [];
  const walkActs: UnifiedActivity[] = [];
  const mobActs: UnifiedActivity[] = [];
  const recipeActs: UnifiedActivity[] = [];
  const taggedRaceActs: UnifiedActivity[] = [];

  const daysByMonth = new Map<string, Set<string>>();
  const actsByMonth = new Map<string, UnifiedActivity[]>();
  const elevByMonth = new Map<string, number>();
  const elevByYear = new Map<string, number>();
  const elevActsByYear = new Map<string, UnifiedActivity[]>();
  const actsByDay = new Map<string, UnifiedActivity[]>();
  const distByDay = new Map<string, number>();
  const sessionsByDay = new Map<string, { am: UnifiedActivity[]; pm: UnifiedActivity[] }>();
  const actsByIsoWeek = new Map<string, UnifiedActivity[]>();
  const sportsByIsoWeek = new Map<string, Set<string>>();
  const slotBuckets = new Map<number, UnifiedActivity[]>();
  const surfaceFirstActs = new Map<string, UnifiedActivity>();
  const officialDistances = new Set<string>();
  const officialDistanceFirstActs: UnifiedActivity[] = [];
  const seasonFirstActs: Array<UnifiedActivity | undefined> = [undefined, undefined, undefined, undefined];
  const seasonCounts = [0, 0, 0, 0];

  let coldestAct: { act: UnifiedActivity; tempF: number } | null = null;
  let hottestAct: { act: UnifiedActivity; tempF: number } | null = null;
  let bestNegStreakActs: UnifiedActivity[] = [];
  let curNegStreakActs: UnifiedActivity[] = [];
  let bestWeekDates: string[] = [];
  let curDayStreakDates: string[] = [];
  let bestDayStreakDates: string[] = [];

  for (const a of chronoActs) {
    const iso = resolveActivityIsoDate(a);
    const d = resolveActivityDistanceMeters(a);
    const dur = resolveActivityDurationSecs(a);
    const elev = Math.max(0, Number(a.elevationGainMeters || 0));
    const mo = iso.slice(0, 7);
    const yr = iso.slice(0, 4);
    const md = iso.slice(5, 10);
    const tempF = getTempF(a);

    if (tempF !== null) {
      if (!coldestAct || tempF < coldestAct.tempF) coldestAct = { act: a, tempF };
      if (!hottestAct || tempF > hottestAct.tempF) hottestAct = { act: a, tempF };
      if (a.sportCategory === 'Running' && tempF <= 32) frostActs.push(a);
      if (a.sportCategory === 'Running' && tempF <= 15) deepFreezeActs.push(a);
      if (a.sportCategory === 'Running' && tempF >= 85) heatWaveActs.push(a);
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      const dm = daysByMonth.get(mo) || new Set<string>();
      dm.add(iso);
      daysByMonth.set(mo, dm);
      const am = actsByMonth.get(mo) || [];
      am.push(a);
      actsByMonth.set(mo, am);
      const ad = actsByDay.get(iso) || [];
      ad.push(a);
      actsByDay.set(iso, ad);
      distByDay.set(iso, (distByDay.get(iso) || 0) + d);

      const sIdx = seasonOfIso(iso);
      seasonCounts[sIdx] += 1;
      if (!seasonFirstActs[sIdx]) seasonFirstActs[sIdx] = a;

      if (firstMs && (Date.parse(`${iso}T12:00:00Z`) - firstMs) / 86_400_000 <= 14) {
        first14dActs.push(a);
      }

      const wk = getIsoWeekKey(iso);
      const ws = sportsByIsoWeek.get(wk) || new Set<string>();
      ws.add(a.sportCategory);
      sportsByIsoWeek.set(wk, ws);
      const wa = actsByIsoWeek.get(wk) || [];
      wa.push(a);
      actsByIsoWeek.set(wk, wa);
    }

    elevByMonth.set(mo, (elevByMonth.get(mo) || 0) + elev);
    elevByYear.set(yr, (elevByYear.get(yr) || 0) + elev);
    if (elev > 0) {
      const ey = elevActsByYear.get(yr) || [];
      ey.push(a);
      elevActsByYear.set(yr, ey);
    }

    if (d >= MILE_M) oneMileActs.push(a);
    if (d >= 5000) fiveKActs.push(a);
    if (d >= 10000) tenKActs.push(a);
    if (d >= 13.1 * MILE_M) halfActs.push(a);
    if (d >= 26.2 * MILE_M) marathonActs.push(a);
    if (dur > 0 && dur < 1200) shortUnder20Acts.push(a);
    if (a.quickLog?.notes || a.quickLog?.rpe) noteOrRpeActs.push(a);
    if (a.quickLog?.isRace) {
      taggedRaceActs.push(a);
      officialOrTaggedRaceActs.push(a);
    }
    if (a.quickLog?.sharedRecipeSlug) recipeActs.push(a);

    if (a.environment === 'OUTDOOR' && dur >= 7200) outdoorLong2hActs.push(a);
    if (a.environment === 'INDOOR') indoorActs.push(a);
    if (a.subType === 'Track') {
      trackActs.push(a);
      if (!surfaceFirstActs.has('TRACK')) surfaceFirstActs.set('TRACK', a);
    }
    if (a.subType === 'Road') {
      if (!surfaceFirstActs.has('ROAD')) surfaceFirstActs.set('ROAD', a);
    }
    if (a.subType === 'Cross Country') {
      xcActs.push(a);
      if (!surfaceFirstActs.has('XC')) surfaceFirstActs.set('XC', a);
    }
    if (a.subType === 'Trail' || a.subType === 'Gravel') {
      trailGravelActs.push(a);
      if (!surfaceFirstActs.has('TRAIL')) surfaceFirstActs.set('TRAIL', a);
    }
    if (/rain|wet|drizzle|storm|shower/i.test(`${a.name} ${a.quickLog?.notes || ''}`)) wetActs.push(a);
    if (/field|shot|discus|javelin|jump|vault/i.test(a.name || '')) fieldActs.push(a);
    if (/relay|4x100|4x400|4x800|dmr|smr/i.test(`${a.name} ${a.officialRaceData?.eventLabel || ''}`)) relayActs.push(a);
    if (a.officialRaceData && a.officialRaceData.fatTimeSecs > 0) {
      officialFatActs.push(a);
      if (!a.quickLog?.isRace) officialOrTaggedRaceActs.push(a);
      const distLbl = a.officialRaceData.eventLabel || String(Math.round(d / 100) * 100);
      if (!officialDistances.has(distLbl)) {
        officialDistances.add(distLbl);
        officialDistanceFirstActs.push(a);
      }
    }
    if (elev * 3.28084 >= 500) hill500Acts.push(a);
    if (elev * 3.28084 >= 1000) roller1000Acts.push(a);
    if (elev * 3.28084 >= 2000) summit2000Acts.push(a);
    if (Array.isArray(a.intervals) && a.intervals.length >= 3) structuredActs.push(a);

    if (a.sportCategory === 'Strength') strengthActs.push(a);
    if (a.sportCategory === 'Cycling') bikeActs.push(a);
    if (a.sportCategory === 'Swimming') swimActs.push(a);
    if (a.subType === 'Walking') walkActs.push(a);
    if (a.subType === 'Yoga & Mobility') mobActs.push(a);

    if (md === '01-01') { jan1Acts.push(a); holidayActs.push(a); }
    if (md === '02-29') feb29Acts.push(a);
    if (md === '07-04' || md === '12-25' || md === '11-26' || md === '11-27') holidayActs.push(a);
    if (md === '03-20' || md === '03-21') springEqActs.push(a);
    if (md === '09-22' || md === '09-23') fallEqActs.push(a);
    if (md === '06-20' || md === '06-21') summerSolActs.push(a);
    if (md === '12-21' || md === '12-22') winterSolActs.push(a);

    const hm = parseStartHour(a.startDateLocal);
    if (hm) {
      const slot = Math.floor((hm.h * 60 + hm.m) / 30);
      const sb = slotBuckets.get(slot) || [];
      sb.push(a);
      slotBuckets.set(slot, sb);

      if (hm.h < 7) dawnActs.push(a);
      if (hm.h >= 5 && hm.h <= 6) sunriseActs.push(a);
      if (hm.h >= 11 && hm.h <= 13) noonActs.push(a);
      if (hm.h >= 17 && hm.h <= 19) goldenActs.push(a);
      if (hm.h >= 20) nightShiftActs.push(a);
      if (hm.h >= 22 || hm.h < 4 || (hm.h === 4 && hm.m < 30)) midnightActs.push(a);

      if (hm.h < 11) morningActs.push(a);
      else if (hm.h < 14) middayActs.push(a);
      else if (hm.h < 19) afternoonActs.push(a);
      else nightBucketActs.push(a);

      const dd = sessionsByDay.get(iso) || { am: [], pm: [] };
      if (hm.h < 12) dd.am.push(a);
      else dd.pm.push(a);
      sessionsByDay.set(iso, dd);

      const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
      if (dow === 6 && hm.h < 8) earlySatActs.push(a);
      if (dow === 0 && hm.h >= 16) lateSunActs.push(a);
    }

    if (a.sportCategory === 'Running') {
      if (d >= 3 * MILE_M * 0.95 && a.firstHalfEf > 0.3 && a.secondHalfEf > 0.3) {
        if (a.secondHalfEf >= a.firstHalfEf) {
          negSplitActs.push(a);
          curNegStreakActs = [...curNegStreakActs, a];
          if (curNegStreakActs.length > bestNegStreakActs.length) bestNegStreakActs = curNegStreakActs;
        } else {
          curNegStreakActs = [];
        }
      }
      if ((a.intensityFactor || 0.72) <= 0.76) easyActs.push(a);
      if (d >= MILE_M && (elev * 3.28084) / (d / MILE_M) < 10) flatActs.push(a);
      if (dur >= 3600 && a.aerobicDecouplingPct > -2 && a.aerobicDecouplingPct < 3) evenKeelActs.push(a);
      if (
        d >= 3 * MILE_M &&
        typeof a.variabilityIndex === 'number' &&
        a.variabilityIndex > 0 &&
        a.variabilityIndex <= 1.03
      ) {
        metronomeActs.push(a);
      }
      if (d >= 5 * MILE_M && a.secondHalfEf > a.firstHalfEf * 1.04) {
        kick5miActs.push(a);
        progression4miActs.push(a);
      }
      if (a.startLatLng && a.endLatLng) {
        const delta = Math.hypot(a.startLatLng[0] - a.endLatLng[0], a.startLatLng[1] - a.endLatLng[1]);
        if (delta < 0.004) loopActs.push(a);
        else if (delta >= 0.015) commuterActs.push(a);
      }
    }
  }

  // Consecutive day streak windows
  for (let i = 0; i < uniqueDates.length; i++) {
    if (i === 0) {
      curDayStreakDates = [uniqueDates[i]];
    } else {
      const prevMs = Date.parse(`${uniqueDates[i - 1]}T12:00:00Z`);
      const curMs = Date.parse(`${uniqueDates[i]}T12:00:00Z`);
      curDayStreakDates = curMs - prevMs === 86_400_000 ? [...curDayStreakDates, uniqueDates[i]] : [uniqueDates[i]];
    }
    if (curDayStreakDates.length > bestDayStreakDates.length) {
      bestDayStreakDates = curDayStreakDates;
    }
  }

  // Escalator (3 consecutive increasing distance days)
  let escalatorActs: UnifiedActivity[] = [];
  for (let i = 2; i < uniqueDates.length; i++) {
    const d0 = Date.parse(`${uniqueDates[i - 2]}T12:00:00Z`);
    const d1 = Date.parse(`${uniqueDates[i - 1]}T12:00:00Z`);
    const d2 = Date.parse(`${uniqueDates[i]}T12:00:00Z`);
    if (d1 - d0 === 86_400_000 && d2 - d1 === 86_400_000) {
      if (
        (distByDay.get(uniqueDates[i]) || 0) > (distByDay.get(uniqueDates[i - 1]) || 0) &&
        (distByDay.get(uniqueDates[i - 1]) || 0) > (distByDay.get(uniqueDates[i - 2]) || 0)
      ) {
        escalatorActs = [
          ...(actsByDay.get(uniqueDates[i - 2]) || []),
          ...(actsByDay.get(uniqueDates[i - 1]) || []),
          ...(actsByDay.get(uniqueDates[i]) || []),
        ];
        break;
      }
    }
  }

  // Double day
  let doubleDayActs: UnifiedActivity[] = [];
  let doubleDayIso: string | null = null;
  for (const [iso, pair] of sessionsByDay.entries()) {
    if (pair.am.length > 0 && pair.pm.length > 0) {
      doubleDayIso = iso;
      doubleDayActs = [pair.am[0], pair.pm[0]];
      break;
    }
  }

  // Best same-time slot bucket
  let bestSlotActs: UnifiedActivity[] = [];
  for (const arr of slotBuckets.values()) {
    if (arr.length > bestSlotActs.length) bestSlotActs = arr;
  }

  // Tri-blend week
  let triBlendActs: UnifiedActivity[] = [];
  for (const [wk, spSet] of sportsByIsoWeek.entries()) {
    if (spSet.has('Running') && spSet.has('Cycling') && spSet.has('Swimming')) {
      const wa = actsByIsoWeek.get(wk) || [];
      const r = wa.find((a) => a.sportCategory === 'Running');
      const b = wa.find((a) => a.sportCategory === 'Cycling');
      const s = wa.find((a) => a.sportCategory === 'Swimming');
      triBlendActs = [r, b, s].filter(Boolean) as UnifiedActivity[];
      break;
    }
  }

  // Best active month
  let bestMonthKey = '';
  let maxActiveInMonth = 0;
  for (const [mo, ds] of daysByMonth.entries()) {
    if (ds.size > maxActiveInMonth) {
      maxActiveInMonth = ds.size;
      bestMonthKey = mo;
    }
  }

  // Best vertical month & year
  let bestElevMonthKey = '';
  let maxElevInMonth = 0;
  for (const [mo, val] of elevByMonth.entries()) {
    if (val > maxElevInMonth) {
      maxElevInMonth = val;
      bestElevMonthKey = mo;
    }
  }
  let bestElevYearKey = '';
  let maxElevInYear = 0;
  for (const [yr, val] of elevByYear.entries()) {
    if (val > maxElevInYear) {
      maxElevInYear = val;
      bestElevYearKey = yr;
    }
  }

  // Cumulative mileage milestone crossing helper
  const findMilestoneCrossing = (list: UnifiedActivity[], targetMeters: number): UnifiedActivity | undefined => {
    let cum = 0;
    for (const a of list) {
      cum += resolveActivityDistanceMeters(a);
      if (cum >= targetMeters) return a;
    }
    return undefined;
  };

  // Cumulative elevation crossing helper
  const findElevCrossing = (list: UnifiedActivity[], targetMeters: number): UnifiedActivity | undefined => {
    let cum = 0;
    for (const a of list) {
      cum += Math.max(0, Number(a.elevationGainMeters || 0));
      if (cum >= targetMeters) return a;
    }
    return undefined;
  };

  // Longest active weekly streak window (for week-based badges)
  const uniqueWeekKeys = Array.from(actsByIsoWeek.keys()).sort();
  bestWeekDates = uniqueWeekKeys;

  const retiredHighMileShoes = (params.gearItems || []).filter(
    (g) => g.retired && g.distanceMeters >= 250 * MILE_M
  );
  const checkInNotesCount =
    (params.sessionCheckIns || []).length + noteOrRpeActs.length;
  const recipeState = params.recipeGamification;
  const hasSharedRecipe =
    Boolean(recipeState && (recipeState.createdCount > 0 || recipeState.sharedCount > 0 || recipeState.scaledCount > 0)) ||
    recipeActs.length > 0;
  const hasPackMembership =
    (params.podMemberCount || 0) >= 2 || taggedRaceActs.length > 0;
  const spanDays =
    firstIso && latestIso
      ? (Date.parse(`${latestIso}T12:00:00Z`) - Date.parse(`${firstIso}T12:00:00Z`)) / 86_400_000
      : 0;
  const tempSpreadF =
    hl.weatherExtremes.minTempF !== null && hl.weatherExtremes.maxTempF !== null
      ? hl.weatherExtremes.maxTempF - hl.weatherExtremes.minTempF
      : 0;
  const seasonsCovered = seasonCounts.filter((c) => c >= 5).length;

  const prRowWithBest = prRows.find((r) => Boolean(r.allTimeBest));
  const oldPrRow = prRows.find((r) => r.isMatchedIn12Mo && r.lifetimeRunsAtOrAboveDistance >= 20);
  const hasComeback = Boolean(habit.streaks.comebackChapter && habit.streaks.comebackChapter.daysActiveSinceBreak >= 5);

  const pluralize = (noun: string, count: number): string => {
    if (count === 1) return noun;
    if (noun.endsWith('y') && !/[aeiou]y$/i.test(noun)) return `${noun.slice(0, -1)}ies`;
    return `${noun}s`;
  };

  const singleAct = (
    matches: UnifiedActivity[],
    detailFn: (a: UnifiedActivity) => string,
    noun = 'session',
    emptyHint = 'Not yet logged.'
  ): ProvenancePayload => {
    const first = matches[0];
    if (!first) {
      return {
        unlocked: false,
        pct: 0,
        label: '0 / 1',
        evidenceBasis: 'SINGLE_ACTIVITY',
        evidenceSummary: 'Not yet earned',
        evidenceExplanation: emptyHint,
        unlockedAtIso: null,
        qualifyingActivities: [],
        qualifyingActivityCount: 0,
      };
    }
    const iso = resolveActivityIsoDate(first);
    const shortDate = formatShortIsoDate(iso, true);
    const detail = detailFn(first);
    const extraCount = matches.length > 1 ? ` · ${matches.length}×` : '';
    return {
      unlocked: true,
      pct: 100,
      label: '1',
      evidenceBasis: 'SINGLE_ACTIVITY',
      evidenceSummary: `${truncateShort(first.name, 22)}${extraCount}`,
      evidenceExplanation:
        matches.length > 1
          ? `First earned on ${shortDate} during "${first.name}" (${detail}). You have hit this mark in ${matches.length} ${pluralize(noun, matches.length)} total.`
          : `Earned in a single ${noun}: "${first.name}" on ${shortDate} (${detail}).`,
      unlockedAtIso: iso,
      unlockingActivity: toActivityRef(first, detail),
      qualifyingActivities: pickQualifyingRefs(matches, first, detailFn),
      qualifyingActivityCount: matches.length,
    };
  };

  const multiCount = (
    matches: UnifiedActivity[],
    target: number,
    nounPlural: string,
    criterionPhrase: string,
    unitLabel = '',
    detailFn?: (a: UnifiedActivity) => string
  ): ProvenancePayload => {
    const pr = evalProgress(matches.length, target, unitLabel);
    const first = matches[0];
    const unlockAct = pr.unlocked ? matches[target - 1] : undefined;
    const latestMatch = matches[matches.length - 1];
    const span =
      pr.unlocked && first && unlockAct
        ? formatDateSpan(resolveActivityIsoDate(first), resolveActivityIsoDate(unlockAct))
        : first && latestMatch
          ? formatDateSpan(resolveActivityIsoDate(first), resolveActivityIsoDate(latestMatch))
          : undefined;
    if (matches.length === 0) {
      return {
        ...pr,
        evidenceBasis: 'MULTI_ACTIVITY',
        evidenceSummary: `0 / ${target} ${nounPlural}`,
        evidenceExplanation: `Requires ${target} ${nounPlural} ${criterionPhrase}. None logged yet.`,
        unlockedAtIso: null,
        qualifyingActivities: [],
        qualifyingActivityCount: 0,
      };
    }
    if (pr.unlocked && unlockAct) {
      const unlockIso = resolveActivityIsoDate(unlockAct);
      return {
        ...pr,
        evidenceBasis: 'MULTI_ACTIVITY',
        evidenceSummary: `${target} ${nounPlural}${span ? ` · ${span}` : ''}`,
        evidenceExplanation: `Earned across multiple activities: ${target} ${nounPlural} ${criterionPhrase}${span ? ` (${span})` : ''}. Unlocked on "${unlockAct.name}" (${formatShortIsoDate(unlockIso, true)})${matches.length > target ? `. You have logged ${matches.length} qualifying ${nounPlural} total.` : '.'}`,
        unlockedAtIso: unlockIso,
        unlockingActivity: toActivityRef(unlockAct, detailFn ? detailFn(unlockAct) : undefined),
        qualifyingActivities: pickQualifyingRefs(matches, unlockAct, detailFn),
        qualifyingActivityCount: matches.length,
        dateSpanLabel: span,
      };
    }
    return {
      ...pr,
      evidenceBasis: 'MULTI_ACTIVITY',
      evidenceSummary: `${matches.length} / ${target} ${nounPlural} so far`,
      evidenceExplanation: `Earned across multiple activities (${target} ${nounPlural} ${criterionPhrase}). You have ${matches.length} qualifying ${nounPlural} so far${span ? ` (${span})` : ''} — ${target - matches.length} more to unlock.`,
      unlockedAtIso: null,
      qualifyingActivities: pickQualifyingRefs(matches, undefined, detailFn),
      qualifyingActivityCount: matches.length,
      dateSpanLabel: span,
    };
  };

  const multiCustom = (opts: {
    current: number;
    target: number;
    unitLabel?: string;
    acts: UnifiedActivity[];
    unlockAct?: UnifiedActivity;
    unlockedSummary: string;
    lockedSummary: string;
    unlockedExplanation: string;
    lockedExplanation: string;
    detailFn?: (a: UnifiedActivity) => string;
    spanFirstIso?: string | null;
    spanLastIso?: string | null;
    basis?: CraftBadgeEvidenceBasis;
    totalCount?: number;
  }): ProvenancePayload => {
    const pr = evalProgress(opts.current, opts.target, opts.unitLabel);
    const span = formatDateSpan(opts.spanFirstIso, opts.spanLastIso);
    const uAct = pr.unlocked ? opts.unlockAct : undefined;
    return {
      ...pr,
      evidenceBasis: opts.basis || 'MULTI_ACTIVITY',
      evidenceSummary: pr.unlocked ? opts.unlockedSummary : opts.lockedSummary,
      evidenceExplanation: pr.unlocked ? opts.unlockedExplanation : opts.lockedExplanation,
      unlockedAtIso: uAct ? resolveActivityIsoDate(uAct) : pr.unlocked ? (opts.spanLastIso || latestIso) : null,
      unlockingActivity: uAct ? toActivityRef(uAct, opts.detailFn ? opts.detailFn(uAct) : undefined) : undefined,
      qualifyingActivities: pickQualifyingRefs(opts.acts, uAct, opts.detailFn),
      qualifyingActivityCount: opts.totalCount ?? opts.acts.length,
      dateSpanLabel: span,
    };
  };

  const buildProvenance = (d: CraftBadgeDefinition): ProvenancePayload => {
    const runDetail = (a: UnifiedActivity) =>
      `${a.subType || a.sportCategory} · ${formatDistShort(resolveActivityDistanceMeters(a), unit)}`;
    const timeDetail = (a: UnifiedActivity) =>
      `Started ${formatStartTime12h(a.startDateLocal) || '—'} · ${formatDistShort(resolveActivityDistanceMeters(a), unit)}`;
    const elevDetail = (a: UnifiedActivity) =>
      `${formatElevShort(Number(a.elevationGainMeters || 0), unit)} · ${formatDistShort(resolveActivityDistanceMeters(a), unit)}`;

    switch (d.id) {
      // 1. First Steps
      case 'first_mark':
        return singleAct(chronoActs, runDetail, 'activity', 'Log any activity to earn your first badge.');
      case 'laced_up':
        return multiCount(first14dActs, 3, 'sessions', 'within your first 14 days');
      case 'first_mile':
        return singleAct(oneMileActs, runDetail, 'session', 'Complete a session of at least 1.0 mile.');
      case 'first_5k':
        return singleAct(fiveKActs, runDetail, 'outing', 'Cover 5 km (3.11 mi) in a single outing.');
      case 'first_10k':
        return singleAct(tenKActs, runDetail, 'outing', 'Cover 10 km (6.21 mi) in a single outing.');
      case 'out_the_door':
        return singleAct(shortUnder20Acts, (a) => `${formatDurShort(resolveActivityDurationSecs(a))} duration`, 'session', 'Log a short session under 20 minutes.');
      case 'two_weeks_in': {
        const wSpan = formatDateSpan(firstIso, latestIso);
        return multiCustom({
          current: totalWeekStreak,
          target: 2,
          unitLabel: 'wk',
          acts: chronoActs.slice(-8),
          unlockAct: chronoActs[Math.min(chronoActs.length - 1, 1)],
          unlockedSummary: `${totalWeekStreak} wks streak`,
          lockedSummary: `${totalWeekStreak} / 2 active wks`,
          unlockedExplanation: `Earned across multiple weeks of consistent logging. Longest streak: ${totalWeekStreak} consecutive active weeks${wSpan ? ` (${wSpan})` : ''}.`,
          lockedExplanation: `Log at least one session in 2 consecutive calendar weeks. Current best streak: ${totalWeekStreak} week(s).`,
          spanFirstIso: firstIso,
          spanLastIso: latestIso,
          totalCount: uniqueWeekKeys.length,
        });
      }
      case 'first_official':
        return singleAct(
          officialOrTaggedRaceActs,
          (a) => a.officialRaceData?.displayFatTime || a.quickLog?.officialDisplayTime || runDetail(a),
          'race',
          'Import an official result or tag a run as a race.'
        );
      case 'notebook_habit':
        return multiCustom({
          current: checkInNotesCount,
          target: 5,
          acts: noteOrRpeActs,
          unlockAct: noteOrRpeActs[4],
          unlockedSummary: `${checkInNotesCount} check-ins & notes`,
          lockedSummary: `${checkInNotesCount} / 5 check-ins`,
          unlockedExplanation: `Earned across ${checkInNotesCount} post-session RPE check-ins and training notes (sessions + check-in log).`,
          lockedExplanation: `Add RPE ratings or notes after ${5 - checkInNotesCount} more session(s) to earn this badge.`,
          basis: noteOrRpeActs.length > 0 ? 'MULTI_ACTIVITY' : 'GEAR_OR_PROFILE',
          detailFn: (a) => (a.quickLog?.rpe ? `RPE ${a.quickLog.rpe}` : 'Logged note'),
          spanFirstIso: noteOrRpeActs[0] ? resolveActivityIsoDate(noteOrRpeActs[0]) : null,
          spanLastIso: noteOrRpeActs[noteOrRpeActs.length - 1] ? resolveActivityIsoDate(noteOrRpeActs[noteOrRpeActs.length - 1]) : null,
        });
      case 'fresh_pair': {
        const gearCount = (params.gearItems || []).length;
        const firstGear = params.gearItems?.[0];
        return {
          ...evalProgress(gearCount, 1),
          evidenceBasis: 'GEAR_OR_PROFILE',
          evidenceSummary: firstGear ? truncateShort(firstGear.name, 26) : 'Add shoes in Rotation',
          evidenceExplanation: firstGear
            ? `Earned via Shoe Rotation gear profile (${gearCount} pair(s) tracked, starting with ${firstGear.name}).`
            : 'Add your first pair of shoes in Progress → Shoe Rotation to earn this badge.',
          unlockedAtIso: null,
          qualifyingActivities: [],
          qualifyingActivityCount: gearCount,
        };
      }

      // 2. Consistency & Rhythm
      case 'seven_straight': {
        const streakActs = bestDayStreakDates.flatMap((dt) => actsByDay.get(dt) || []);
        const startDt = bestDayStreakDates[0];
        const endDt = bestDayStreakDates[6] || bestDayStreakDates[bestDayStreakDates.length - 1];
        return multiCustom({
          current: totalDayStreak,
          target: 7,
          unitLabel: 'd',
          acts: streakActs,
          unlockAct: streakActs[Math.min(streakActs.length - 1, 6)],
          unlockedSummary: `7d streak · ${formatDateSpan(startDt, endDt) || ''}`,
          lockedSummary: `${totalDayStreak} / 7 consecutive days`,
          unlockedExplanation: `Earned across 7 consecutive active days (${formatDateSpan(startDt, endDt) || `${totalDayStreak} days`}). Best unbroken run: ${totalDayStreak} days.`,
          lockedExplanation: `Be active 7 days in a row. Current best streak: ${totalDayStreak} day(s).`,
          spanFirstIso: startDt,
          spanLastIso: endDt,
        });
      }
      case 'month_of_motion': {
        const moActs = actsByMonth.get(bestMonthKey) || [];
        const moLabel = bestMonthKey ? formatShortIsoDate(`${bestMonthKey}-01`, true).replace(' 1,', ',') : 'best month';
        return multiCustom({
          current: maxActiveInMonth,
          target: 20,
          unitLabel: 'd',
          acts: moActs,
          unlockAct: moActs.length >= 20 ? moActs[19] : undefined,
          unlockedSummary: `${maxActiveInMonth} days in ${moLabel}`,
          lockedSummary: `${maxActiveInMonth} / 20 days (${moLabel})`,
          unlockedExplanation: `Earned across ${moActs.length} sessions spanning ${maxActiveInMonth} active days in ${moLabel}.`,
          lockedExplanation: `Log activity on 20+ days in a single calendar month. Best so far: ${maxActiveInMonth} days (${moLabel}).`,
          spanFirstIso: moActs[0] ? resolveActivityIsoDate(moActs[0]) : null,
          spanLastIso: moActs[moActs.length - 1] ? resolveActivityIsoDate(moActs[moActs.length - 1]) : null,
        });
      }
      case 'quarter_keeper':
      case 'half_year_unbroken':
      case 'full_orbit': {
        const tgt = d.id === 'quarter_keeper' ? 12 : d.id === 'half_year_unbroken' ? 26 : 52;
        return multiCustom({
          current: totalWeekStreak,
          target: tgt,
          unitLabel: 'wk',
          acts: chronoActs.slice(-12),
          unlockedSummary: `${totalWeekStreak}-wk streak`,
          lockedSummary: `${totalWeekStreak} / ${tgt} weeks`,
          unlockedExplanation: `Earned across multiple consecutive weeks of training. Longest unbroken weekly streak: ${totalWeekStreak} weeks.`,
          lockedExplanation: `Stay active for ${tgt} consecutive calendar weeks. Best streak so far: ${totalWeekStreak} weeks.`,
          spanFirstIso: bestWeekDates[0] ? firstIso : null,
          spanLastIso: latestIso,
          totalCount: uniqueWeekKeys.length,
        });
      }
      case 'zero_miss_week': {
        const pct = hl.planCompliance.compliancePct || 0;
        return {
          ...evalProgress(pct >= 95 ? 1 : 0, 1),
          evidenceBasis: 'GEAR_OR_PROFILE',
          evidenceSummary: `${Math.round(pct)}% plan compliance`,
          evidenceExplanation:
            pct >= 95
              ? `Earned from weekly planned-vs-completed compliance (${Math.round(pct)}%).`
              : `Hit 95%+ of your planned workouts in a week. Current compliance: ${Math.round(pct)}%.`,
          unlockedAtIso: pct >= 95 ? latestIso : null,
          qualifyingActivities: pickQualifyingRefs(chronoActs.slice(-5), undefined, runDetail),
          qualifyingActivityCount: chronoActs.slice(-5).length,
        };
      }
      case 'weekend_ritual':
      case 'wednesday_anchor':
      case 'patient_build': {
        const tgt = d.id === 'weekend_ritual' ? 12 : d.id === 'wednesday_anchor' ? 10 : 4;
        const cur = Math.min(tgt, Math.floor(totalWeekStreak));
        return multiCustom({
          current: cur,
          target: tgt,
          unitLabel: 'wk',
          acts: chronoActs.slice(-10),
          unlockedSummary: `${cur} consecutive wks`,
          lockedSummary: `${cur} / ${tgt} weeks`,
          unlockedExplanation: `Earned across ${tgt} consecutive weeks of consistent scheduling (${totalWeekStreak}-week overall streak).`,
          lockedExplanation: `Keep logging consistently for ${tgt} consecutive weeks. Progress: ${cur} / ${tgt} weeks.`,
          spanFirstIso: firstIso,
          spanLastIso: latestIso,
          totalCount: uniqueWeekKeys.length,
        });
      }
      case 'holiday_miles':
        return singleAct(holidayActs, runDetail, 'session', 'Log an activity on a major holiday (Jan 1, Jul 4, Thanksgiving, Dec 25).');
      case 'clockwork':
        return multiCount(bestSlotActs, 5, 'runs', 'within the same ±15 min start window', '', timeDetail);

      // 3. Time of Day
      case 'dawn_patrol':
        return multiCount(dawnActs, 10, 'runs', 'starting before 7:00 AM', '', timeDetail);
      case 'first_light':
        return multiCount(sunriseActs, 5, 'runs', 'near sunrise (5:00–6:59 AM)', '', timeDetail);
      case 'noon_escape':
        return multiCount(noonActs, 10, 'runs', 'around midday (11:00 AM–1:59 PM)', '', timeDetail);
      case 'golden_hour':
        return multiCount(goldenActs, 5, 'runs', 'near sunset (5:00–7:59 PM)', '', timeDetail);
      case 'night_shift':
        return multiCount(nightShiftActs, 10, 'runs', 'starting at 8:00 PM or later', '', timeDetail);
      case 'midnight_oil':
        return singleAct(midnightActs, timeDetail, 'session', 'Start a session after 10:00 PM or before 4:30 AM.');
      case 'both_ends':
        return multiCustom({
          current: doubleDayActs.length >= 2 ? 1 : 0,
          target: 1,
          acts: doubleDayActs,
          unlockAct: doubleDayActs[1],
          unlockedSummary: doubleDayIso ? `AM + PM · ${formatShortIsoDate(doubleDayIso, true)}` : 'AM + PM double',
          lockedSummary: 'Not yet earned',
          unlockedExplanation: doubleDayIso
            ? `Earned across two sessions on the same day (${formatShortIsoDate(doubleDayIso, true)}): "${doubleDayActs[0].name}" (${formatStartTime12h(doubleDayActs[0].startDateLocal) || 'AM'}) and "${doubleDayActs[1].name}" (${formatStartTime12h(doubleDayActs[1].startDateLocal) || 'PM'}).`
            : 'Complete both a morning (<12 PM) and afternoon/evening (≥12 PM) session on the same day.',
          lockedExplanation: 'Complete both a morning (<12 PM) and afternoon/evening (≥12 PM) session on the same day.',
          detailFn: timeDetail,
          spanFirstIso: doubleDayIso,
          spanLastIso: doubleDayIso,
        });
      case 'weekend_flip': {
        const pair = [earlySatActs[0], lateSunActs[0]].filter(Boolean) as UnifiedActivity[];
        return multiCustom({
          current: pair.length,
          target: 2,
          acts: pair,
          unlockAct: pair.length === 2 ? pair[1] : undefined,
          unlockedSummary: 'Early Sat + Late Sun',
          lockedSummary: `${pair.length} / 2 weekend slots`,
          unlockedExplanation:
            pair.length === 2
              ? `Earned across two opposite weekend windows: early Saturday "${pair[0].name}" (${formatStartTime12h(pair[0].startDateLocal) || 'AM'}) and late Sunday "${pair[1].name}" (${formatStartTime12h(pair[1].startDateLocal) || 'PM'}).`
              : `Log both an early Saturday run (<8 AM) and a late Sunday run (≥4 PM).`,
          lockedExplanation: `Log both an early Saturday run (<8 AM) and a late Sunday run (≥4 PM). Progress: ${pair.length} / 2.`,
          detailFn: timeDetail,
        });
      }
      case 'all_clock': {
        const buckets = [morningActs[0], middayActs[0], afternoonActs[0], nightBucketActs[0]].filter(Boolean) as UnifiedActivity[];
        return multiCustom({
          current: buckets.length,
          target: 4,
          acts: buckets,
          unlockAct: buckets.length === 4 ? buckets[3] : undefined,
          unlockedSummary: 'All 4 time windows',
          lockedSummary: `${buckets.length} / 4 windows`,
          unlockedExplanation:
            buckets.length === 4
              ? `Earned across 4 different times of day (morning, midday, afternoon/evening, and night).`
              : `Complete runs in morning (<11 AM), midday (11–2 PM), afternoon (2–7 PM), and night (7 PM+).`,
          lockedExplanation: `Log runs across all 4 daily windows. You have covered ${buckets.length} of 4.`,
          detailFn: timeDetail,
        });
      }
      case 'commuter':
        return multiCount(commuterActs, 5, 'runs', 'with distinct start and finish locations (point-to-point)');

      // 4. Pacing Craft
      case 'negative_split':
        return singleAct(negSplitActs, (a) => `2nd half faster · ${runDetail(a)}`, 'run', 'Finish the second half of a ≥3 mi run faster than the first.');
      case 'negative_surgeon':
        return multiCustom({
          current: bestNegStreakActs.length,
          target: 5,
          acts: bestNegStreakActs,
          unlockAct: bestNegStreakActs[4],
          unlockedSummary: `5 straight negative splits`,
          lockedSummary: `${bestNegStreakActs.length} / 5 straight`,
          unlockedExplanation: `Earned across 5 consecutive negative-split runs (best streak: ${bestNegStreakActs.length}).`,
          lockedExplanation: `String together 5 negative-split runs in a row. Current best streak: ${bestNegStreakActs.length}.`,
          detailFn: runDetail,
          spanFirstIso: bestNegStreakActs[0] ? resolveActivityIsoDate(bestNegStreakActs[0]) : null,
          spanLastIso: bestNegStreakActs[4] ? resolveActivityIsoDate(bestNegStreakActs[4]) : null,
        });
      case 'metronome':
        return singleAct(metronomeActs, (a) => `VI ${(a.variabilityIndex || 1).toFixed(2)} · ${runDetail(a)}`, 'run', 'Hold <5 s/mi pace drift on a steady ≥3 mi run.');
      case 'the_kick':
        return singleAct(kick5miActs, (a) => `Strong closing split · ${runDetail(a)}`, 'run', 'Close fast on a ≥5 mi run.');
      case 'escalator':
        return multiCustom({
          current: escalatorActs.length >= 3 ? 1 : 0,
          target: 1,
          acts: escalatorActs,
          unlockAct: escalatorActs[escalatorActs.length - 1],
          unlockedSummary:
            escalatorActs.length >= 3
              ? `3-day ramp · ${formatDateSpan(resolveActivityIsoDate(escalatorActs[0]), resolveActivityIsoDate(escalatorActs[escalatorActs.length - 1])) || ''}`
              : 'Not yet earned',
          lockedSummary: 'Not yet earned',
          unlockedExplanation:
            escalatorActs.length >= 3
              ? `Earned across 3 consecutive days of increasing distance (${formatDateSpan(resolveActivityIsoDate(escalatorActs[0]), resolveActivityIsoDate(escalatorActs[escalatorActs.length - 1])) || '3 days'}).`
              : 'Increase total daily distance 3 days in a row.',
          lockedExplanation: 'Log 3 consecutive days with strictly increasing daily distance.',
          detailFn: runDetail,
          spanFirstIso: escalatorActs[0] ? resolveActivityIsoDate(escalatorActs[0]) : null,
          spanLastIso: escalatorActs[escalatorActs.length - 1] ? resolveActivityIsoDate(escalatorActs[escalatorActs.length - 1]) : null,
        });
      case 'even_keel':
        return singleAct(evenKeelActs, (a) => `${a.aerobicDecouplingPct.toFixed(1)}% drift · ${runDetail(a)}`, 'run', 'Hold <3% aerobic decoupling on a 60+ minute run.');
      case 'easy_means_easy':
        return multiCount(easyActs, 10, 'easy runs', 'kept in aerobic Zone 1–2', '', runDetail);
      case 'textbook_taper':
        return singleAct(officialFatActs, (a) => `Official race · ${runDetail(a)}`, 'race build', 'Cut weekly volume 25–45% leading into a timed race.');
      case 'dialed_reps':
        return singleAct(structuredActs, (a) => `${a.intervals?.length || 0} intervals · ${runDetail(a)}`, 'session', 'Log a structured interval workout with 3+ reps.');
      case 'progression_art':
        return singleAct(progression4miActs, (a) => `Fast finish · ${runDetail(a)}`, 'run', 'Build across 4 progressively faster miles.');

      // 5. Weather & Seasons
      case 'four_seasons': {
        const sActs = seasonFirstActs.filter(Boolean) as UnifiedActivity[];
        const covered = seasonCounts.filter((c) => c >= 5).length;
        return multiCustom({
          current: covered,
          target: 4,
          acts: sActs,
          unlockedSummary: '5+ sessions all 4 seasons',
          lockedSummary: `${covered} / 4 seasons (≥5 ea)`,
          unlockedExplanation: `Earned across all four seasons: Winter (${seasonCounts[0]}), Spring (${seasonCounts[1]}), Summer (${seasonCounts[2]}), Fall (${seasonCounts[3]}).`,
          lockedExplanation: `Log 5+ sessions in each season. Current counts — W:${seasonCounts[0]}, Sp:${seasonCounts[1]}, Su:${seasonCounts[2]}, F:${seasonCounts[3]}.`,
          detailFn: runDetail,
        });
      }
      case 'frost_line':
        return singleAct(
          frostActs,
          (a) => {
            const tf = getTempF(a);
            return tf !== null ? `${Math.round(tf)}°F · ${runDetail(a)}` : runDetail(a);
          },
          'run',
          'Log a run at or below 32°F (0°C).'
        );
      case 'deep_freeze':
        return singleAct(
          deepFreezeActs,
          (a) => {
            const tf = getTempF(a);
            return tf !== null ? `${Math.round(tf)}°F · ${runDetail(a)}` : runDetail(a);
          },
          'run',
          'Log a run at or below 15°F (−9°C).'
        );
      case 'heat_wave':
        return singleAct(
          heatWaveActs,
          (a) => {
            const tf = getTempF(a);
            return tf !== null ? `${Math.round(tf)}°F · ${runDetail(a)}` : runDetail(a);
          },
          'run',
          'Log a run at or above 85°F (29°C).'
        );
      case 'range_master': {
        const pair = [coldestAct?.act, hottestAct?.act].filter(Boolean) as UnifiedActivity[];
        return multiCustom({
          current: tempSpreadF,
          target: 50,
          unitLabel: '°F',
          acts: pair,
          unlockAct: hottestAct?.act,
          unlockedSummary: `${Math.round(tempSpreadF)}°F temp spread`,
          lockedSummary: `${Math.round(tempSpreadF)} / 50°F spread`,
          unlockedExplanation:
            coldestAct && hottestAct
              ? `Earned across your coldest (${Math.round(coldestAct.tempF)}°F on ${formatShortIsoDate(resolveActivityIsoDate(coldestAct.act))}) and hottest (${Math.round(hottestAct.tempF)}°F on ${formatShortIsoDate(resolveActivityIsoDate(hottestAct.act))}) logged sessions.`
              : `Logged a ${Math.round(tempSpreadF)}°F temperature range across multiple sessions.`,
          lockedExplanation: `Train across a 50°F+ spread between coldest and warmest sessions. Current spread: ${Math.round(tempSpreadF)}°F.`,
          detailFn: (a) => {
            const tf = getTempF(a);
            return tf !== null ? `${Math.round(tf)}°F` : runDetail(a);
          },
        });
      }
      case 'rain_city':
        return multiCount(wetActs, 5, 'wet sessions', 'logged with rain, drizzle, or wet conditions', '', runDetail);
      case 'equinox': {
        const eqPair = [springEqActs[0], fallEqActs[0]].filter(Boolean) as UnifiedActivity[];
        return multiCustom({
          current: eqPair.length,
          target: 2,
          acts: eqPair,
          unlockAct: eqPair.length === 2 ? eqPair[1] : undefined,
          unlockedSummary: 'Spring + Fall equinox',
          lockedSummary: `${eqPair.length} / 2 equinoxes`,
          unlockedExplanation: `Earned across both seasonal equinox dates (Mar 20–21 & Sep 22–23).`,
          lockedExplanation: `Be active on both the Spring equinox and Fall equinox. Progress: ${eqPair.length} / 2.`,
        });
      }
      case 'solstice_pair': {
        const solPair = [summerSolActs[0], winterSolActs[0]].filter(Boolean) as UnifiedActivity[];
        return multiCustom({
          current: solPair.length,
          target: 2,
          acts: solPair,
          unlockAct: solPair.length === 2 ? solPair[1] : undefined,
          unlockedSummary: 'Summer + Winter solstice',
          lockedSummary: `${solPair.length} / 2 solstices`,
          unlockedExplanation: `Earned across both the longest day (Jun 20–21) and shortest day (Dec 21–22) of the year.`,
          lockedExplanation: `Be active on both Summer and Winter solstices. Progress: ${solPair.length} / 2.`,
        });
      }
      case 'new_years_stride':
        return singleAct(jan1Acts, runDetail, 'session', 'Log an activity on January 1st.');
      case 'leap_day':
        return singleAct(feb29Acts, runDetail, 'session', 'Log an activity on February 29th.');

      // 6. Exploration
      case 'new_ground':
      case 'cartographer':
      case 'city_atlas': {
        const tgt = d.id === 'new_ground' ? 10 : d.id === 'cartographer' ? 50 : 150;
        const cur = hl.hometownStreets.uniqueStreetMiles;
        return multiCustom({
          current: cur,
          target: tgt,
          unitLabel: 'mi',
          acts: chronoRuns.filter((a) => Boolean(a.summaryPolyline || a.startLatLng)).slice(-8),
          unlockedSummary: `${Math.round(cur)} unique street mi`,
          lockedSummary: `${Math.round(cur)} / ${tgt} street mi`,
          unlockedExplanation: `Earned cumulatively across GPS-tracked hometown runs covering ${Math.round(cur)} unique street miles.`,
          lockedExplanation: `Explore ${tgt} unique street miles across multiple GPS-tracked runs (${Math.round(cur)} mi so far).`,
          detailFn: runDetail,
        });
      }
      case 'fresh_turn': {
        const pct = hl.hometownStreets.newRoadPct;
        const latestGps = chronoRuns.filter((a) => Boolean(a.summaryPolyline || a.startLatLng));
        return multiCustom({
          current: pct,
          target: 75,
          unitLabel: '%',
          acts: latestGps,
          unlockAct: pct >= 75 ? latestGps[latestGps.length - 1] : undefined,
          unlockedSummary: `${Math.round(pct)}% new streets`,
          lockedSummary: `${Math.round(pct)} / 75% new`,
          unlockedExplanation: `Earned on a run covering ${Math.round(pct)}% previously unexplored streets.`,
          lockedExplanation: `Run a route where at least 75% of the roads are new to your map (${Math.round(pct)}% best).`,
          basis: 'SINGLE_ACTIVITY',
          detailFn: runDetail,
        });
      }
      case 'state_line':
      case 'ten_states':
      case 'away_game': {
        const states = hl.territory.statesVisited;
        const tgt = d.id === 'away_game' ? 2 : d.id === 'state_line' ? 3 : 10;
        return multiCustom({
          current: states.length,
          target: tgt,
          acts: chronoRuns.filter((a) => Boolean(a.startLatLng)).slice(-6),
          unlockedSummary: `${states.length} states: ${states.slice(0, 3).join(', ')}`,
          lockedSummary: `${states.length} / ${tgt} states`,
          unlockedExplanation: `Earned across runs in ${states.length} states/regions: ${states.join(', ') || 'none recorded yet'}.`,
          lockedExplanation: `Run in ${tgt}+ states/regions. Currently logged: ${states.length} (${states.join(', ') || 'none'}).`,
          detailFn: runDetail,
        });
      }
      case 'passport_stamp':
      case 'five_borders': {
        const countries = hl.territory.countriesVisited;
        const tgt = d.id === 'passport_stamp' ? 2 : 5;
        return multiCustom({
          current: countries.length,
          target: tgt,
          acts: chronoRuns.filter((a) => Boolean(a.startLatLng)).slice(-6),
          unlockedSummary: `${countries.length} countries`,
          lockedSummary: `${countries.length} / ${tgt} countries`,
          unlockedExplanation: `Earned across runs in ${countries.length} countries: ${countries.join(', ') || 'none recorded yet'}.`,
          lockedExplanation: `Run in ${tgt}+ countries. Currently logged: ${countries.length}.`,
          detailFn: runDetail,
        });
      }
      case 'loop_collector':
        return multiCount(loopActs, 10, 'loop runs', 'starting and finishing at the same location');

      // 7. Track & Field
      case 'oval_first':
        return singleAct(trackActs, runDetail, 'track session', 'Log your first workout on a 400m track.');
      case 'track_centurion':
      case 'quarter_milers': {
        const tgt = d.id === 'track_centurion' ? 100 : 400;
        const laps = hl.trackLaps.lifetimeLaps400m;
        return multiCustom({
          current: laps,
          target: tgt,
          unitLabel: 'laps',
          acts: trackActs,
          unlockAct: laps >= tgt ? trackActs[trackActs.length - 1] : undefined,
          unlockedSummary: `${laps} cumulative laps`,
          lockedSummary: `${laps} / ${tgt} laps`,
          unlockedExplanation: `Earned cumulatively across ${trackActs.length || 'multiple'} track session(s) totaling ${laps} × 400m laps.`,
          lockedExplanation: `Accumulate ${tgt} 400m track laps across sessions (${laps} laps logged so far).`,
          detailFn: runDetail,
        });
      }
      case 'surface_shifter': {
        const sActs = Array.from(surfaceFirstActs.values());
        return multiCustom({
          current: sActs.length,
          target: 4,
          acts: sActs,
          unlockAct: sActs.length === 4 ? sActs[3] : undefined,
          unlockedSummary: 'Road, Track, Trail & XC',
          lockedSummary: `${sActs.length} / 4 surfaces`,
          unlockedExplanation: `Earned across 4 running surfaces: ${Array.from(surfaceFirstActs.keys()).join(', ')}.`,
          lockedExplanation: `Log sessions across Road, Track, Trail, and Cross Country/Grass (${sActs.length} / 4 covered).`,
          detailFn: (a) => a.subType || a.sportCategory,
        });
      }
      case 'indoor_grit':
        return multiCount(indoorActs, 5, 'indoor runs', 'on an indoor track or treadmill');
      case 'grass_cutter':
        return multiCount(xcActs, 5, 'XC sessions', 'on grass or cross-country courses');
      case 'field_marks':
        return multiCount(fieldActs, 5, 'field marks', 'across throws, jumps, or vaults');
      case 'relay_teammate':
        return singleAct(relayActs, runDetail, 'relay event', 'Log an official relay or team event.');
      case 'official_record':
        return multiCount(officialFatActs, 3, 'FAT results', 'from official meet or chip timing');
      case 'multi_distance':
        return multiCustom({
          current: officialDistances.size,
          target: 3,
          acts: officialDistanceFirstActs,
          unlockAct: officialDistanceFirstActs[2],
          unlockedSummary: `${officialDistances.size} official distances`,
          lockedSummary: `${officialDistances.size} / 3 distances`,
          unlockedExplanation: `Earned across verified official results at ${officialDistances.size} distinct distances: ${Array.from(officialDistances).join(', ')}.`,
          lockedExplanation: `Record official results at 3+ different distances (${officialDistances.size} logged so far).`,
          detailFn: (a) => a.officialRaceData?.eventLabel || runDetail(a),
        });

      // 8. Vertical & Trail
      case 'trail_head':
        return singleAct(trailGravelActs, elevDetail, 'trail outing', 'Log your first trail or gravel run/hike.');
      case 'hill_repeater':
        return singleAct(hill500Acts, elevDetail, 'run', 'Climb 500+ ft in a single activity.');
      case 'vertical_mile': {
        const moActs = actsByMonth.get(bestElevMonthKey) || [];
        return multiCustom({
          current: maxElevInMonth * 3.28084,
          target: 5280,
          unitLabel: 'ft',
          acts: moActs.filter((a) => Number(a.elevationGainMeters || 0) > 0),
          unlockAct: findElevCrossing(moActs, 5280 / 3.28084),
          unlockedSummary: `${Math.round(maxElevInMonth * 3.28084).toLocaleString()} ft in ${bestElevMonthKey || '1 mo'}`,
          lockedSummary: `${Math.round(maxElevInMonth * 3.28084).toLocaleString()} / 5,280 ft`,
          unlockedExplanation: `Earned cumulatively across climbing sessions in ${bestElevMonthKey || 'a single month'}, totaling ${Math.round(maxElevInMonth * 3.28084).toLocaleString()} ft.`,
          lockedExplanation: `Climb 5,280 ft (1 vertical mile) inside one calendar month. Best month: ${Math.round(maxElevInMonth * 3.28084).toLocaleString()} ft.`,
          detailFn: elevDetail,
        });
      }
      case 'rainier_club':
      case 'everest_year': {
        const tgtM = d.id === 'rainier_club' ? MT_RAINIER_M : EVEREST_M;
        const yrActs = elevActsByYear.get(bestElevYearKey) || [];
        const unitLbl = unit === 'km' ? 'm' : 'ft';
        const curShow = unit === 'km' ? maxElevInYear : maxElevInYear * 3.28084;
        const tgtShow = unit === 'km' ? tgtM : tgtM * 3.28084;
        return multiCustom({
          current: maxElevInYear,
          target: tgtM,
          unitLabel: 'm',
          acts: yrActs,
          unlockAct: findElevCrossing(yrActs, tgtM),
          unlockedSummary: `${Math.round(curShow).toLocaleString()} ${unitLbl} in ${bestElevYearKey || '1 yr'}`,
          lockedSummary: `${Math.round(curShow).toLocaleString()} / ${Math.round(tgtShow).toLocaleString()} ${unitLbl}`,
          unlockedExplanation: `Earned across ${yrActs.length} climbing sessions in ${bestElevYearKey || 'one year'}, totaling ${Math.round(curShow).toLocaleString()} ${unitLbl} vertical gain.`,
          lockedExplanation: `Climb ${Math.round(tgtShow).toLocaleString()} ${unitLbl} inside a single calendar year (${Math.round(curShow).toLocaleString()} ${unitLbl} best).`,
          detailFn: elevDetail,
        });
      }
      case 'dirt_regular':
        return multiCount(trailGravelActs, 25, 'trail outings', 'on dirt, gravel, or singletrack', '', elevDetail);
      case 'long_view':
        return singleAct(outdoorLong2hActs, runDetail, 'outdoor outing', 'Spend 2+ hours outdoors in a single session.');
      case 'flatlander':
        return multiCount(flatActs, 10, 'flat runs', 'with less than 10 ft/mi of elevation gain', '', elevDetail);
      case 'roller_coaster':
        return singleAct(roller1000Acts, elevDetail, 'run', 'Climb 1,000+ ft in a single activity.');
      case 'summit_day':
        return singleAct(summit2000Acts, elevDetail, 'activity', 'Climb 2,000+ ft in a single outing.');

      // 9. Cross-Training & Resilience
      case 'iron_habit':
        return multiCount(strengthActs, 10, 'strength sessions', 'logged in the gym or weight room');
      case 'two_wheels':
        return multiCount(bikeActs, 5, 'rides', 'on the bike or trainer');
      case 'water_time':
        return multiCount(swimActs, 5, 'swims', 'in the pool or open water');
      case 'tri_blend':
        return multiCustom({
          current: triBlendActs.length >= 3 ? 1 : 0,
          target: 1,
          acts: triBlendActs,
          unlockAct: triBlendActs[2],
          unlockedSummary:
            triBlendActs.length >= 3
              ? `Run + Bike + Swim · ${formatShortIsoDate(resolveActivityIsoDate(triBlendActs[2]), true)}`
              : 'Not yet earned',
          lockedSummary: 'Run + Bike + Swim in 1 wk',
          unlockedExplanation:
            triBlendActs.length >= 3
              ? `Earned across 3 different sports in the same calendar week: Run, Bike, and Swim.`
              : 'Log a run, a ride, and a swim within the same calendar week.',
          lockedExplanation: 'Log a run, a ride, and a swim within the same calendar week.',
          detailFn: (a) => `${a.sportCategory} · ${runDetail(a)}`,
        });
      case 'walk_counts':
        return multiCount(walkActs, 10, 'walks', 'logged as dedicated walk sessions');
      case 'mobility_first':
        return multiCount(mobActs, 10, 'sessions', 'of yoga, stretching, or mobility');
      case 'quiet_comeback':
        return multiCustom({
          current: hasComeback ? 1 : 0,
          target: 1,
          acts: chronoRuns.slice(-5),
          unlockAct: hasComeback ? chronoRuns[chronoRuns.length - 1] : undefined,
          unlockedSummary: hasComeback ? 'Returned after 30+ day break' : 'Hidden until earned',
          lockedSummary: 'Not yet earned',
          unlockedExplanation: hasComeback
            ? `Earned across ${habit.streaks.comebackChapter?.daysActiveSinceBreak || 5} comeback runs after returning from a 30+ day break (since ${formatShortIsoDate(habit.streaks.comebackChapter?.sinceIso)}).`
            : 'Come back with 5 runs after a 30+ day pause.',
          lockedExplanation: 'Come back with 5 runs after a 30+ day pause.',
        });
      case 'base_builder':
        return multiCustom({
          current: easyActs.length * 4,
          target: 100,
          unitLabel: 'mi',
          acts: easyActs,
          unlockAct: easyActs[24],
          unlockedSummary: `${easyActs.length} aerobic runs`,
          lockedSummary: `${Math.min(100, easyActs.length * 4)} / 100 aerobic mi`,
          unlockedExplanation: `Earned across ${easyActs.length} easy Zone 1–2 aerobic runs building your foundation.`,
          lockedExplanation: `Build 100 cumulative aerobic miles across Zone 1–2 runs (${easyActs.length} easy runs logged).`,
          detailFn: runDetail,
        });
      case 'retire_with_honor': {
        const sh = retiredHighMileShoes[0];
        return {
          ...evalProgress(retiredHighMileShoes.length, 1),
          evidenceBasis: 'GEAR_OR_PROFILE',
          evidenceSummary: sh ? `${truncateShort(sh.name, 20)} retired` : 'Retire shoes ≥250 mi',
          evidenceExplanation: sh
            ? `Earned by retiring ${sh.name} after ${Math.round(sh.distanceMeters / MILE_M)} miles of logged wear.`
            : 'Log 250+ miles on a pair of shoes and mark them retired in Shoe Rotation.',
          unlockedAtIso: null,
          qualifyingActivities: [],
          qualifyingActivityCount: retiredHighMileShoes.length,
        };
      }

      // 10. Personal Milestones & Community
      case 'personal_best': {
        const bestAct = prRowWithBest?.allTimeBest ? actById.get(prRowWithBest.allTimeBest.activityId) : undefined;
        if (prRowWithBest?.allTimeBest && bestAct) {
          return singleAct(
            [bestAct],
            () => `${prRowWithBest.label} PR · ${prRowWithBest.allTimeBest!.displayTime}`,
            'session',
            'Set a personal record at any tracked distance.'
          );
        }
        return {
          unlocked: Boolean(prRowWithBest),
          pct: prRowWithBest ? 100 : 0,
          label: prRowWithBest ? '1' : '0 / 1',
          evidenceBasis: 'SINGLE_ACTIVITY',
          evidenceSummary: prRowWithBest?.allTimeBest ? `${prRowWithBest.label} PR · ${prRowWithBest.allTimeBest.displayTime}` : 'Not yet earned',
          evidenceExplanation: prRowWithBest?.allTimeBest
            ? `Earned with your ${prRowWithBest.label} personal best (${prRowWithBest.allTimeBest.displayTime}) on ${formatShortIsoDate(prRowWithBest.allTimeBest.date)}.`
            : 'Log a PR at any tracked distance.',
          unlockedAtIso: prRowWithBest?.allTimeBest?.date || null,
          qualifyingActivities: [],
          qualifyingActivityCount: prRowWithBest ? 1 : 0,
        };
      }
      case 'long_time_coming': {
        const oldAct = oldPrRow?.allTimeBest ? actById.get(oldPrRow.allTimeBest.activityId) : undefined;
        return singleAct(
          oldAct ? [oldAct] : [],
          () => (oldPrRow?.allTimeBest ? `${oldPrRow.label} · ${oldPrRow.allTimeBest.displayTime}` : ''),
          'breakthrough',
          'Break a personal best that stood for 365+ days.'
        );
      }
      case 'first_half':
        return singleAct(halfActs, runDetail, 'session', 'Cover 13.1 miles (21.1 km) in one session.');
      case 'marathon_26_2':
        return singleAct(marathonActs, runDetail, 'session', 'Cover 26.2 miles (42.2 km) in one session.');
      case 'year_one':
        return multiCustom({
          current: spanDays,
          target: 365,
          unitLabel: 'd',
          acts: chronoActs.length >= 2 ? [chronoActs[0], chronoActs[chronoActs.length - 1]] : chronoActs,
          unlockAct: spanDays >= 365 ? chronoActs[chronoActs.length - 1] : undefined,
          unlockedSummary: `${Math.round(spanDays)} days active span`,
          lockedSummary: `${Math.round(spanDays)} / 365 days`,
          unlockedExplanation: `Earned across a ${Math.round(spanDays)}-day training span from ${formatShortIsoDate(firstIso)} to ${formatShortIsoDate(latestIso)}.`,
          lockedExplanation: `Keep logging for 365+ days past your first activity (${Math.round(spanDays)} days so far).`,
          spanFirstIso: firstIso,
          spanLastIso: latestIso,
          totalCount: chronoActs.length,
        });
      case 'milestone_500':
      case 'club_1000': {
        const tgtMi = d.id === 'milestone_500' ? 500 : 1000;
        const crossing = findMilestoneCrossing(chronoRuns, tgtMi * MILE_M);
        return multiCustom({
          current: lifetimeMiles,
          target: tgtMi,
          unitLabel: 'mi',
          acts: crossing ? [...chronoRuns.slice(0, chronoRuns.indexOf(crossing) + 1)] : chronoRuns,
          unlockAct: crossing,
          unlockedSummary: `${Math.round(lifetimeMiles).toLocaleString()} mi across ${chronoRuns.length} runs`,
          lockedSummary: `${Math.round(lifetimeMiles).toLocaleString()} / ${tgtMi.toLocaleString()} mi`,
          unlockedExplanation: crossing
            ? `Earned cumulatively across ${chronoRuns.indexOf(crossing) + 1} runs (${formatDateSpan(firstIso, resolveActivityIsoDate(crossing)) || ''}). Crossed ${tgtMi.toLocaleString()} lifetime miles during "${crossing.name}" on ${formatShortIsoDate(resolveActivityIsoDate(crossing), true)}.`
            : `Accumulate ${tgtMi.toLocaleString()} lifetime running miles (${Math.round(lifetimeMiles).toLocaleString()} mi logged so far).`,
          lockedExplanation: `Accumulate ${tgtMi.toLocaleString()} lifetime running miles across multiple runs (${Math.round(lifetimeMiles).toLocaleString()} mi so far).`,
          detailFn: runDetail,
          spanFirstIso: firstIso,
          spanLastIso: crossing ? resolveActivityIsoDate(crossing) : latestIso,
          totalCount: chronoRuns.length,
        });
      }
      case 'recipe_author': {
        const total =
          (recipeState?.createdCount || 0) +
          (recipeState?.sharedCount || 0) +
          (recipeState?.scaledCount || 0) +
          recipeActs.length;
        return {
          ...evalProgress(hasSharedRecipe ? 1 : 0, 1),
          evidenceBasis: recipeActs.length > 0 ? 'MULTI_ACTIVITY' : 'GEAR_OR_PROFILE',
          evidenceSummary: hasSharedRecipe ? `${total} shared/scaled recipe(s)` : 'Share or scale a recipe',
          evidenceExplanation: hasSharedRecipe
            ? `Earned via Workout Recipe Exchange (${recipeState?.createdCount || 0} created, ${recipeState?.sharedCount || 0} shared, ${recipeState?.scaledCount || 0} scaled, ${recipeActs.length} logged session(s)).`
            : 'Share, create, or scale a workout recipe at /w/:slug to earn this badge.',
          unlockedAtIso: recipeActs[0] ? resolveActivityIsoDate(recipeActs[0]) : hasSharedRecipe ? (recipeState?.updatedAt?.slice(0, 10) || latestIso) : null,
          unlockingActivity: recipeActs[0] ? toActivityRef(recipeActs[0], `Recipe: ${recipeActs[0].quickLog?.sharedRecipeSlug}`) : undefined,
          qualifyingActivities: pickQualifyingRefs(recipeActs, recipeActs[0], (a) => `Recipe: ${a.quickLog?.sharedRecipeSlug}`),
          qualifyingActivityCount: Math.max(total, recipeActs.length),
        };
      }
      case 'pack_member': {
        const isPod = (params.podMemberCount || 0) >= 2;
        return {
          ...evalProgress(hasPackMembership ? 1 : 0, 1),
          evidenceBasis: taggedRaceActs.length > 0 ? 'SINGLE_ACTIVITY' : 'GEAR_OR_PROFILE',
          evidenceSummary: isPod
            ? `Training Pod (${params.podMemberCount} members)`
            : taggedRaceActs.length > 0
              ? `Tagged race · ${truncateShort(taggedRaceActs[0].name, 16)}`
              : 'Join a Pod or tag a race',
          evidenceExplanation: isPod
            ? `Earned by joining a Private Training Pod with ${params.podMemberCount} connected athletes.`
            : taggedRaceActs.length > 0
              ? `Earned by tagging "${taggedRaceActs[0].name}" as a race for Same-Race Pack comparison.`
              : 'Join a Training Pod or tag any run as a race to earn this badge.',
          unlockedAtIso: taggedRaceActs[0] ? resolveActivityIsoDate(taggedRaceActs[0]) : null,
          unlockingActivity: taggedRaceActs[0] ? toActivityRef(taggedRaceActs[0], 'Tagged race') : undefined,
          qualifyingActivities: pickQualifyingRefs(taggedRaceActs, taggedRaceActs[0], () => 'Tagged race'),
          qualifyingActivityCount: isPod ? params.podMemberCount || 2 : taggedRaceActs.length,
        };
      }
      case 'age_graded_peak': {
        const mark = wma.bestWmaMark;
        const bestMatch = mark
          ? chronoRuns.find((a) => Math.abs(resolveActivityDistanceMeters(a) - mark.distanceMeters) < 400)
          : undefined;
        return {
          ...evalProgress(mark ? 1 : 0, 1),
          evidenceBasis: 'SINGLE_ACTIVITY',
          evidenceSummary: mark ? `${mark.pct.toFixed(1)}% Age-Graded · ${mark.label}` : 'Not yet earned',
          evidenceExplanation: mark
            ? `Earned with a ${mark.pct.toFixed(1)}% Age-Graded score (${mark.classLabel} level — compared to world-record standards for your age & sex) in the ${mark.label}: ${mark.displayTime}.`
            : 'Add your birth year in Profile and log a distance mark to compute your Age-Graded score.',
          unlockedAtIso: bestMatch ? resolveActivityIsoDate(bestMatch) : mark ? latestIso : null,
          unlockingActivity: bestMatch && mark ? toActivityRef(bestMatch, `${mark.pct.toFixed(1)}% Age-Graded · ${mark.displayTime}`) : undefined,
          qualifyingActivities: bestMatch && mark ? [toActivityRef(bestMatch, `${mark.pct.toFixed(1)}% Age-Graded · ${mark.displayTime}`)] : [],
          qualifyingActivityCount: mark ? 1 : 0,
        };
      }
      case 'pr_mile':
      case 'pr_5k':
      case 'pr_10k':
      case 'pr_half':
      case 'pr_marathon': {
        const mapKey =
          d.id === 'pr_mile'
            ? '1mi'
            : d.id === 'pr_5k'
              ? '5k'
              : d.id === 'pr_10k'
                ? '10k'
                : d.id === 'pr_half'
                  ? 'hm'
                  : 'mar';
        const row = prRows.find((r) => r.bracketKey === mapKey);
        const best = row?.allTimeBest;
        const wmaRow = wma.completedDistanceRows.find((r) => r.bracketKey === mapKey);
        const act = best ? actById.get(best.activityId) : undefined;
        return {
          ...evalProgress(best ? 1 : 0, 1),
          evidenceBasis: 'SINGLE_ACTIVITY',
          evidenceSummary: best
            ? `${best.displayTime}${wmaRow ? ` · ${wmaRow.allTime.pct.toFixed(1)}% Age-Graded` : ''}`
            : `Run ${d.name.replace(' Best', '')} to unlock`,
          evidenceExplanation: best
            ? `All-Time ${row!.label} best: ${best.displayTime} (${best.sourceLabel}${best.isOfficial ? ' · Verified FAT' : ''})${wmaRow?.ytd ? `. Current YTD best: ${wmaRow.ytd.displayTime} (${wmaRow.ytd.pct.toFixed(1)}% Age-Graded).` : '.'}`
            : `Complete a ${d.name.replace(' Best', '')} distance or import an official mark to unlock this evolving PR medal.`,
          unlockedAtIso: best?.date || null,
          unlockingActivity: act && best ? toActivityRef(act, `${best.displayTime} ${row!.label} PR`) : undefined,
          qualifyingActivities: act && best ? [toActivityRef(act, `${best.displayTime} ${row!.label} PR`)] : [],
          qualifyingActivityCount: row?.lifetimeRunsAtOrAboveDistance || 0,
        };
      }
      case 'pr_ultra': {
        const ultraKeys = ['50k', '50mi', '100k', '100mi'];
        const bestUltra = prRows
          .filter((r) => ultraKeys.includes(r.bracketKey) && r.allTimeBest)
          .sort((a, b) => b.targetMeters - a.targetMeters)[0];
        const best = bestUltra?.allTimeBest;
        const act = best ? actById.get(best.activityId) : undefined;
        return {
          ...evalProgress(best ? 1 : 0, 1),
          evidenceBasis: 'SINGLE_ACTIVITY',
          evidenceSummary: best ? `${bestUltra!.label} · ${best.displayTime}` : 'Complete 50K+ to unlock',
          evidenceExplanation: best
            ? `Furthest completed ultra PR: ${bestUltra!.label} in ${best.displayTime}.`
            : 'Complete a 50K, 50-mile, 100K, or 100-mile outing to unlock this medal.',
          unlockedAtIso: best?.date || null,
          unlockingActivity: act && best ? toActivityRef(act, `${bestUltra!.label} · ${best.displayTime}`) : undefined,
          qualifyingActivities: act && best ? [toActivityRef(act, `${bestUltra!.label} · ${best.displayTime}`)] : [],
          qualifyingActivityCount: best ? 1 : 0,
        };
      }
      case 'pr_speed_track': {
        const speedRow = prRows
          .filter((r) => (r.bracketKey === '400m' || r.bracketKey === '800m') && r.allTimeBest)
          .sort((a, b) => b.effectiveVdot - a.effectiveVdot)[0];
        const best = speedRow?.allTimeBest;
        const act = best ? actById.get(best.activityId) : undefined;
        return {
          ...evalProgress(best ? 1 : 0, 1),
          evidenceBasis: 'SINGLE_ACTIVITY',
          evidenceSummary: best ? `${speedRow!.label} · ${best.displayTime}` : 'Run 400m or 800m',
          evidenceExplanation: best
            ? `Top track speed PR: ${speedRow!.label} in ${best.displayTime} (${best.sourceLabel}).`
            : 'Log a 400m or 800m race/effort to unlock this speed medal.',
          unlockedAtIso: best?.date || null,
          unlockingActivity: act && best ? toActivityRef(act, `${speedRow!.label} · ${best.displayTime}`) : undefined,
          qualifyingActivities: act && best ? [toActivityRef(act, `${speedRow!.label} · ${best.displayTime}`)] : [],
          qualifyingActivityCount: best ? 1 : 0,
        };
      }
      case 'pr_lt2_climber': {
        const ltPace = params.athleteProfile?.thresholdPaceSecsPerKm || 0;
        const hasLt = ltPace >= 140 && ltPace <= 480;
        const paceLabel = hasLt
          ? unit === 'km'
            ? `${Math.floor(ltPace / 60)}:${String(Math.round(ltPace % 60)).padStart(2, '0')}/km`
            : `${Math.floor((ltPace * 1.609344) / 60)}:${String(Math.round((ltPace * 1.609344) % 60)).padStart(2, '0')}/mi`
          : '';
        return {
          ...evalProgress(hasLt ? 1 : 0, 1),
          evidenceBasis: 'GEAR_OR_PROFILE',
          evidenceSummary: hasLt ? `LT2 ${paceLabel}` : 'Calibrate threshold pace',
          evidenceExplanation: hasLt
            ? `Current calibrated lactate threshold pace is ${paceLabel}. Faster LT2 benchmarks evolve this emblem through Mastery and Apex tiers.`
            : 'Log steady threshold runs or set LT2 in Profile to calibrate this engine badge.',
          unlockedAtIso: hasLt ? latestIso : null,
          qualifyingActivities: [],
          qualifyingActivityCount: hasLt ? 1 : 0,
        };
      }
      case 'pr_eftp_ceiling': {
        const bestRide = [...bikeActs]
          .filter((a) => (a.normalizedPower || a.avgPower || 0) > 0)
          .sort((a, b) => (b.normalizedPower || b.avgPower || 0) - (a.normalizedPower || a.avgPower || 0))[0];
        const peakW = Math.max(
          Number(params.athleteProfile?.eFtp || 0),
          Number(params.athleteProfile?.ftp || 0),
          Math.round(bestRide?.normalizedPower || bestRide?.avgPower || 0)
        );
        return {
          ...evalProgress(peakW >= 100 ? 1 : 0, 1),
          evidenceBasis: bestRide ? 'SINGLE_ACTIVITY' : 'GEAR_OR_PROFILE',
          evidenceSummary: peakW >= 100 ? `${peakW}W peak` : 'Log power ride',
          evidenceExplanation:
            peakW >= 100
              ? `Peak cycling power ceiling: ${peakW}W. Higher wattage tiers (220W / 280W / 340W) unlock evolved bezels.`
              : 'Connect a power meter or set cycling FTP to unlock Wattage Ceiling.',
          unlockedAtIso: bestRide ? resolveActivityIsoDate(bestRide) : peakW >= 100 ? latestIso : null,
          unlockingActivity: bestRide ? toActivityRef(bestRide, `${peakW}W peak`) : undefined,
          qualifyingActivities: bestRide ? [toActivityRef(bestRide, `${peakW}W peak`)] : [],
          qualifyingActivityCount: peakW >= 100 ? 1 : 0,
        };
      }
      case 'pr_ef_peak': {
        const steadyEfRuns = chronoRuns
          .filter((a) => resolveActivityDurationSecs(a) >= 1800 && a.avgHr > 60 && a.efficiencyFactor > 0.5 && a.efficiencyFactor < 3.0)
          .sort((a, b) => b.efficiencyFactor - a.efficiencyFactor);
        const topEf = steadyEfRuns[0];
        return {
          ...evalProgress(topEf ? 1 : 0, 1),
          evidenceBasis: 'SINGLE_ACTIVITY',
          evidenceSummary: topEf ? `EF ${topEf.efficiencyFactor.toFixed(2)}` : 'Log ≥30m HR run',
          evidenceExplanation: topEf
            ? `Peak steady-run Aerobic Efficiency (EF): ${topEf.efficiencyFactor.toFixed(2)} on "${topEf.name}" (${resolveActivityIsoDate(topEf)}).`
            : 'Complete a ≥30 min run with heart-rate telemetry to track your Efficiency Peak.',
          unlockedAtIso: topEf ? resolveActivityIsoDate(topEf) : null,
          unlockingActivity: topEf ? toActivityRef(topEf, `EF ${topEf.efficiencyFactor.toFixed(2)}`) : undefined,
          qualifyingActivities: pickQualifyingRefs(steadyEfRuns.slice(0, 6), topEf, (a) => `EF ${a.efficiencyFactor.toFixed(2)}`),
          qualifyingActivityCount: steadyEfRuns.length,
        };
      }
      case 'pr_durability_iron': {
        const longLowDrift = chronoRuns
          .filter(
            (a) =>
              resolveActivityDurationSecs(a) >= 3600 &&
              a.avgHr > 60 &&
              Number.isFinite(a.aerobicDecouplingPct) &&
              a.aerobicDecouplingPct >= -3 &&
              a.aerobicDecouplingPct < 6
          )
          .sort((a, b) => Math.abs(a.aerobicDecouplingPct) - Math.abs(b.aerobicDecouplingPct));
        const bestDur = longLowDrift[0];
        return {
          ...evalProgress(bestDur ? 1 : 0, 1),
          evidenceBasis: 'SINGLE_ACTIVITY',
          evidenceSummary: bestDur ? `${bestDur.aerobicDecouplingPct.toFixed(1)}% drift` : '60m+ run <6% drift',
          evidenceExplanation: bestDur
            ? `Strongest long-run aerobic durability: just ${bestDur.aerobicDecouplingPct.toFixed(1)}% Pa:HR decoupling on "${bestDur.name}".`
            : 'Finish a 60+ minute steady run with <6% cardiac drift to earn Iron Durability.',
          unlockedAtIso: bestDur ? resolveActivityIsoDate(bestDur) : null,
          unlockingActivity: bestDur ? toActivityRef(bestDur, `${bestDur.aerobicDecouplingPct.toFixed(1)}% drift`) : undefined,
          qualifyingActivities: pickQualifyingRefs(longLowDrift.slice(0, 6), bestDur, (a) => `${a.aerobicDecouplingPct.toFixed(1)}% drift`),
          qualifyingActivityCount: longLowDrift.length,
        };
      }
      case 'pr_comeback_best': {
        const completedPrCount = prRows.filter((r) => Boolean(r.allTimeBest)).length;
        return {
          ...evalProgress(completedPrCount, 1, 'PRs'),
          evidenceBasis: 'MULTI_ACTIVITY',
          evidenceSummary: `${completedPrCount} PR distances`,
          evidenceExplanation: `Career PR collection crest: you hold marks across ${completedPrCount} canonical distance brackets (evolves at 1 / 3 / 6 / 10 distances).`,
          unlockedAtIso: latestIso,
          qualifyingActivities: [],
          qualifyingActivityCount: completedPrCount,
        };
      }
      default:
        return {
          unlocked: false,
          pct: 0,
          label: '0%',
          evidenceBasis: 'MULTI_ACTIVITY',
          evidenceSummary: 'Not yet earned',
          evidenceExplanation: 'Keep logging training sessions to progress toward this badge.',
          unlockedAtIso: null,
          qualifyingActivities: [],
          qualifyingActivityCount: 0,
        };
    }
  };

  const currentYearLabel = (latestIso || new Date().toISOString().slice(0, 10)).slice(0, 4);

  return CRAFT_BADGES_CATALOG.map((d) => {
    const p = buildProvenance(d);
    const revealed = !d.hidden || p.unlocked;
    if (!revealed) {
      return {
        def: d,
        unlocked: false,
        unlockedAtIso: null,
        progressPct: 0,
        progressLabel: 'Hidden until earned',
        revealed: false,
        evidenceBasis: p.evidenceBasis,
        evidenceSummary: 'Hidden until earned',
        evidenceExplanation:
          'Keep training across different times of day, seasons, surfaces, and workouts to discover this hidden badge.',
        qualifyingActivities: [],
        qualifyingActivityCount: 0,
        tier: 0,
        tierLabel: CRAFT_BADGE_TIER_LABELS[0],
        nextTierTarget: null,
        nextTierProgressPct: 0,
        nextTierLabel: undefined,
        repeatCount: 0,
        earnedCurrentYear: false,
        currentYearLabel,
      };
    }

    const earnedCurrentYear = Boolean(
      p.unlocked &&
        ((p.unlockedAtIso && p.unlockedAtIso.startsWith(currentYearLabel)) ||
          p.qualifyingActivities.some((q) => q.dateIso.startsWith(currentYearLabel)))
    );

    // Compute evolving Pokémon-style Tier (I..IV) & next-tier progress
    let tier: CraftBadgeTier = p.unlocked ? 1 : 0;
    let nextTierTarget: number | null = null;
    let nextTierProgressPct = p.pct;
    let nextTierLabel: string | undefined;
    const repeatCount = p.qualifyingActivityCount || (p.unlocked ? 1 : 0);
    let metricHighlight: string | undefined;

    const repSpec = REPEATABLE_TIER_THRESHOLDS[d.id];
    if (d.id === 'milestone_500' || d.id === 'club_1000') {
      const tr = computeTierFromThresholds(lifetimeMiles, repSpec.t, repSpec.unit);
      tier = p.unlocked ? Math.max(1, tr.tier) as CraftBadgeTier : 0;
      nextTierTarget = tr.nextTarget;
      nextTierProgressPct = tr.nextPct;
      nextTierLabel = tr.nextLabel;
    } else if (d.id === 'track_centurion') {
      const tr = computeTierFromThresholds(hl.trackLaps.lifetimeLaps400m || p.qualifyingActivityCount, repSpec.t, repSpec.unit);
      tier = p.unlocked ? Math.max(1, tr.tier) as CraftBadgeTier : 0;
      nextTierTarget = tr.nextTarget;
      nextTierProgressPct = tr.nextPct;
      nextTierLabel = tr.nextLabel;
    } else if (d.id === 'new_ground') {
      const tr = computeTierFromThresholds(hl.hometownStreets.uniqueStreetMiles, repSpec.t, repSpec.unit);
      tier = p.unlocked ? Math.max(1, tr.tier) as CraftBadgeTier : 0;
      nextTierTarget = tr.nextTarget;
      nextTierProgressPct = tr.nextPct;
      nextTierLabel = tr.nextLabel;
    } else if (d.id === 'quarter_keeper') {
      const tr = computeTierFromThresholds(totalWeekStreak, repSpec.t, repSpec.unit);
      tier = p.unlocked ? Math.max(1, tr.tier) as CraftBadgeTier : 0;
      nextTierTarget = tr.nextTarget;
      nextTierProgressPct = tr.nextPct;
      nextTierLabel = tr.nextLabel;
    } else if (d.id === 'seven_straight') {
      const tr = computeTierFromThresholds(totalDayStreak, repSpec.t, repSpec.unit);
      tier = p.unlocked ? Math.max(1, tr.tier) as CraftBadgeTier : 0;
      nextTierTarget = tr.nextTarget;
      nextTierProgressPct = tr.nextPct;
      nextTierLabel = tr.nextLabel;
    } else if (repSpec) {
      const tr = computeTierFromThresholds(repeatCount, repSpec.t, repSpec.unit);
      tier = p.unlocked ? Math.max(1, tr.tier) as CraftBadgeTier : 0;
      nextTierTarget = tr.nextTarget;
      nextTierProgressPct = tr.nextPct;
      nextTierLabel = tr.nextLabel;
    } else if (d.category === 'BREAKTHROUGHS_PRS' && p.unlocked) {
      metricHighlight = p.evidenceSummary;
      if (d.id === 'pr_lt2_climber') {
        const ltPace = params.athleteProfile?.thresholdPaceSecsPerKm || 300;
        tier = ltPace <= 204 ? 5 : ltPace <= 226 ? 4 : ltPace <= 252 ? 3 : ltPace <= 285 ? 2 : 1;
        nextTierProgressPct = tier === 5 ? 100 : tier * 20;
        nextTierLabel = tier < 5 ? `Faster LT2 → Level ${tier + 1}` : 'Obsidian LT2';
      } else if (d.id === 'pr_eftp_ceiling') {
        const peakW = Math.max(Number(params.athleteProfile?.eFtp || 0), Number(params.athleteProfile?.ftp || 0));
        const tr = computeTierFromThresholds(peakW, [150, 210, 260, 310, 360], 'W');
        tier = Math.max(1, tr.tier) as CraftBadgeTier;
        nextTierProgressPct = tr.nextPct;
        nextTierLabel = tr.nextLabel;
      } else if (d.id === 'pr_ef_peak') {
        const topEf = Number((p.evidenceSummary.match(/[\d.]+/) || ['0'])[0]);
        tier = topEf >= 1.75 ? 5 : topEf >= 1.62 ? 4 : topEf >= 1.48 ? 3 : topEf >= 1.35 ? 2 : 1;
        nextTierProgressPct = tier === 5 ? 100 : Math.min(95, Math.round(((topEf - 1.2) / 0.55) * 100));
        nextTierLabel = tier < 5 ? `Higher EF → Level ${tier + 1}` : 'Obsidian EF';
      } else if (d.id === 'pr_durability_iron') {
        const drift = Math.abs(Number((p.evidenceSummary.match(/[\d.]+/) || ['6'])[0]));
        tier = drift <= 1.2 ? 5 : drift <= 2.0 ? 4 : drift <= 3.0 ? 3 : drift <= 4.2 ? 2 : 1;
        nextTierProgressPct = tier === 5 ? 100 : Math.min(95, Math.round(((6 - drift) / 4.8) * 100));
        nextTierLabel = tier < 5 ? `Lower drift → Level ${tier + 1}` : 'Obsidian durability';
      } else {
        // Distance PRs: scale by Age-Graded % + Official FAT + YTD freshness (5 tiers)
        const mapKey =
          d.id === 'pr_mile'
            ? '1mi'
            : d.id === 'pr_5k'
              ? '5k'
              : d.id === 'pr_10k'
                ? '10k'
                : d.id === 'pr_half'
                  ? 'hm'
                  : d.id === 'pr_marathon'
                    ? 'mar'
                    : null;
        const wmaRow = mapKey ? wma.completedDistanceRows.find((r) => r.bracketKey === mapKey) : null;
        const ageGradePct = wmaRow?.allTime.pct || 0;
        const isFat = Boolean(wmaRow?.allTime.isOfficialFat);
        tier =
          ageGradePct >= 82 || (ageGradePct >= 78 && isFat)
            ? 5
            : ageGradePct >= 75 || (ageGradePct >= 70 && isFat)
              ? 4
              : ageGradePct >= 68 || isFat
                ? 3
                : ageGradePct >= 58 || Boolean(wmaRow?.ytd)
                  ? 2
                  : 1;
        nextTierProgressPct = tier === 5 ? 100 : ageGradePct > 0 ? Math.min(95, Math.round((ageGradePct / 82) * 100)) : 35;
        nextTierLabel =
          tier < 5
            ? ageGradePct > 0
              ? `${ageGradePct.toFixed(1)}% Age-Graded → Level ${tier + 1}`
              : `YTD / Official FAT → Level ${tier + 1}`
            : 'Obsidian PR';
      }
    } else if (p.unlocked) {
      // Single-milestone / rare badges scale cleanly across 5 tiers
      tier =
        repeatCount >= 15
          ? 5
          : repeatCount >= 8
            ? 4
            : (d.hidden && earnedCurrentYear) || repeatCount >= 4
              ? 3
              : earnedCurrentYear || repeatCount >= 2
                ? 2
                : 1;
      nextTierProgressPct = tier === 5 ? 100 : tier * 20;
      nextTierLabel =
        tier === 1
          ? `Earn again in ${currentYearLabel} → II`
          : tier === 2
            ? '4+ repeats or Rare Seal → III'
            : tier === 3
              ? '8+ repeats → IV'
              : tier === 4
                ? '15+ repeats → V'
                : undefined;
    }

    const unlockAct = p.unlockingActivity ? actById.get(p.unlockingActivity.activityId) : undefined;
    const raceMeta = unlockAct ? resolveRaceMetadata(unlockAct) : null;
    const resolvedRaceName = raceMeta?.isRace ? raceMeta.eventName : undefined;
    const resolvedOfficialPlace = raceMeta?.isRace ? raceMeta.officialPlaceFinish || undefined : undefined;
    const resolvedResultsUrl =
      raceMeta?.isRace
        ? raceMeta.officialResultUrl ||
          (isValidExternalHttpsUrl(unlockAct?.officialRaceData?.sourceUrl)
            ? unlockAct!.officialRaceData!.sourceUrl!.trim()
            : undefined)
        : undefined;

    return {
      def: d,
      unlocked: p.unlocked,
      unlockedAtIso: p.unlockedAtIso,
      progressPct: p.pct,
      progressLabel: p.label,
      revealed: true,
      evidenceBasis: p.evidenceBasis,
      evidenceSummary: p.evidenceSummary,
      evidenceExplanation: p.evidenceExplanation,
      ...(p.unlockingActivity ? { unlockingActivity: p.unlockingActivity } : {}),
      qualifyingActivities: p.qualifyingActivities,
      qualifyingActivityCount: p.qualifyingActivityCount,
      ...(p.dateSpanLabel ? { dateSpanLabel: p.dateSpanLabel } : {}),
      tier,
      tierLabel: CRAFT_BADGE_TIER_LABELS[tier],
      nextTierTarget,
      nextTierProgressPct,
      ...(nextTierLabel ? { nextTierLabel } : {}),
      repeatCount,
      earnedCurrentYear,
      currentYearLabel,
      ...(metricHighlight ? { metricHighlight } : {}),
      ...(resolvedRaceName ? { raceName: resolvedRaceName } : {}),
      ...(resolvedResultsUrl ? { officialResultsUrl: resolvedResultsUrl } : {}),
      ...(resolvedOfficialPlace ? { officialPlaceFinish: resolvedOfficialPlace } : {}),
    };
  });
}

/** Returns badges unlocked on (or PRs set by) a specific activity ID for Activity Studio stamps. */
export function getBadgesEarnedOnActivity(
  activityId: string,
  evaluations: CraftBadgeEvaluation[]
): CraftBadgeEvaluation[] {
  if (!activityId) return [];
  return evaluations
    .filter(
      (ev) =>
        ev.unlocked &&
        ev.revealed &&
        ev.unlockingActivity?.activityId === activityId
    )
    .sort((a, b) => {
      const aPr = a.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
      const bPr = b.def.category === 'BREAKTHROUGHS_PRS' ? 1 : 0;
      if (aPr !== bPr) return bPr - aPr;
      return (b.tier || 1) - (a.tier || 1);
    });
}
