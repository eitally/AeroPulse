export type CraftBadgeCategory =
  | 'BREAKTHROUGHS_PRS'
  | 'FIRST_STEPS'
  | 'CONSISTENCY'
  | 'TIME_OF_DAY'
  | 'PACING_CRAFT'
  | 'WEATHER_SEASONS'
  | 'EXPLORATION'
  | 'TRACK_FIELD'
  | 'VERTICAL_TRAIL'
  | 'CROSS_TRAINING'
  | 'MILESTONES_COMMUNITY';

export type CraftBadgeEmblemKind =
  | 'SUN_RISE'
  | 'CHEVRON_DOWN'
  | 'BARS_ASCEND'
  | 'RAIN_HATCH'
  | 'OVAL_RING'
  | 'COMEBACK_LINE'
  | 'FOUR_QUAD'
  | 'COMPASS_GRID'
  | 'SPLIT_DOTS'
  | 'MOUNTAIN_PEAK'
  | 'CLOCK_DIAL'
  | 'STAR_MARK'
  | 'SHOES_STEP'
  | 'WAVE_POOL'
  | 'IRON_BAR'
  | 'TROPHY_PR'
  | 'BOLT_PEAK';

export type CraftBadgeTier = 0 | 1 | 2 | 3 | 4 | 5;

export type CraftBadgeRarity = 'COMMON' | 'RARE' | 'EPIC' | 'SIGNATURE';

export interface CraftBadgeDefinition {
  num: number; // 1..112
  id: string;
  name: string;
  criteriaShort: string;
  category: CraftBadgeCategory;
  levelVibe: string;
  hidden?: boolean;
  emblemKind: CraftBadgeEmblemKind;
  accentHex: string;
  tierThresholds?: [number, number, number, number, number];
  tierUnit?: string;
  repeatable?: boolean;
  rarity?: CraftBadgeRarity;
}

export type CraftBadgeEvidenceBasis =
  | 'SINGLE_ACTIVITY'
  | 'MULTI_ACTIVITY'
  | 'GEAR_OR_PROFILE';

export interface CraftBadgeActivityRef {
  activityId: string;
  dateIso: string;
  startTimeLabel?: string;
  name: string;
  sportCategory: string;
  subType?: string;
  distanceMeters: number;
  durationSecs: number;
  elevationGainMeters?: number;
  metricDetail?: string;
}

export interface CraftBadgeEvaluation {
  def: CraftBadgeDefinition;
  unlocked: boolean;
  unlockedAtIso: string | null;
  progressPct: number; // 0..100
  progressLabel: string;
  revealed: boolean; // false when hidden && !unlocked
  evidenceBasis: CraftBadgeEvidenceBasis;
  evidenceSummary: string;
  evidenceExplanation: string;
  unlockingActivity?: CraftBadgeActivityRef;
  qualifyingActivities: CraftBadgeActivityRef[];
  qualifyingActivityCount: number;
  dateSpanLabel?: string;
  tier?: CraftBadgeTier;
  tierLabel?: string;
  nextTierTarget?: number | null;
  nextTierProgressPct?: number;
  nextTierLabel?: string;
  repeatCount?: number;
  earnedCurrentYear?: boolean;
  currentYearLabel?: string;
  metricHighlight?: string;
  raceName?: string;
  officialResultsUrl?: string;
  officialPlaceFinish?: string;
}

export interface RecipeGamificationState {
  createdCount: number;
  sharedCount: number;
  scaledCount: number;
  completedCount: number;
  completedSlugs: string[];
  updatedAt: string;
}

export interface TrainingPodRace {
  id: string;
  title: string;
  dateIso: string;
  distanceLabel: string;
  registrationUrl?: string;
  resultsUrl?: string;
  racerHandles: string[];
}

export interface TrainingPodProp {
  id: string;
  fromName: string;
  toMemberId: string;
  label: 'Negative split' | 'Strong split' | 'Track PR' | 'Solid build';
  createdAt: string;
}

export interface TrainingPodRecentRace {
  eventKey: string;
  eventName: string;
  dateIso: string;
  distanceMeters: number;
  timeSecs: number;
  displayTime: string;
  mileSplitsSecs?: number[];
  isOfficialFat?: boolean;
}

export type TrainingPodCelebrationKind =
  | 'BADGE_UNLOCK'
  | 'BADGE_TIER_UP'
  | 'PR_MARK'
  | 'MILESTONE';

export type TrainingPodCheerKind = 'KUDOS' | 'FIRE' | 'CLAP' | 'TROPHY';

export interface TrainingPodCheer {
  memberId: string;
  displayName: string;
  kind: TrainingPodCheerKind;
  createdAt: string;
}

export interface TrainingPodCelebrationComment {
  id: string;
  authorMemberId: string;
  authorName: string;
  authorInitials: string;
  authorHandle?: string;
  text: string;
  createdAt: string;
}

export interface TrainingPodCelebration {
  id: string;
  memberId: string;
  memberName: string;
  memberInitials: string;
  memberHandle?: string;
  kind: TrainingPodCelebrationKind;
  badgeId?: string;
  badgeName: string;
  emblemKind?: CraftBadgeEmblemKind;
  accentHex?: string;
  tier?: CraftBadgeTier;
  tierLabel?: string;
  metricHighlight?: string;
  note?: string;
  createdAt: string;
  cheers: TrainingPodCheer[];
  comments: TrainingPodCelebrationComment[];
}

export interface TrainingPodChatMessage {
  id: string;
  authorMemberId: string;
  authorName: string;
  authorInitials: string;
  authorHandle?: string;
  text: string;
  replyToId?: string;
  replyToAuthor?: string;
  replyToExcerpt?: string;
  celebrationRefId?: string;
  reactions?: Record<string, string[]>;
  createdAt: string;
}

export interface TrainingPodRecentBadgeHighlight {
  badgeId: string;
  badgeName: string;
  emblemKind: CraftBadgeEmblemKind;
  accentHex: string;
  tier?: CraftBadgeTier;
  tierLabel?: string;
  metricHighlight?: string;
  unlockedAtIso?: string;
}

export interface TrainingPodMemberSnapshot {
  memberId: string;
  displayName: string;
  initials: string;
  publicHandle?: string;
  weeklyMiles: number;
  zoneLowPct: number;
  zoneModPct: number;
  zoneHighPct: number;
  latestStamp?: string;
  wmaBestPct?: number;
  consistencyWeeks?: number;
  durabilityDriftPct?: number;
  sharedWorkoutSplitsSecs?: number[];
  recentRaces?: TrainingPodRecentRace[];
  recentBadgeHighlight?: TrainingPodRecentBadgeHighlight;
  updatedAt: string;
}

export interface TrainingPodRecord {
  podId: string;
  name: string;
  description?: string;
  inviteCode: string;
  createdByUserId: string;
  createdAt: string;
  targetRaces: TrainingPodRace[];
  members: TrainingPodMemberSnapshot[];
  props: TrainingPodProp[];
  celebrations?: TrainingPodCelebration[];
  messages?: TrainingPodChatMessage[];
  pulseReactions?: Record<string, string>;
  sharedWorkoutTitle?: string;
}

export interface WorkoutRecipeBlock {
  label: string;
  secs: number;
  zone: 1 | 2 | 3 | 4 | 5 | 6;
  isWork: boolean;
}

export interface WorkoutRecipePreset {
  slug: string;
  title: string;
  subtitle: string;
  authorHandle: string;
  workoutSyntax: string;
  plannedDurationSecs: number;
  blocks: WorkoutRecipeBlock[];
  repLine: string;
  onPaceFactorVs5k: number; // e.g., 0.97 means slightly faster than 5K pace
  floatPaceFactorVs5k: number; // e.g., 1.16 means steady float recovery
}

export type StreetExplorerBaseMap = 'ASPHALT' | 'CHALK' | 'DARK_TILES' | 'LIGHT_TILES';
export type StreetExplorerColorMode = 'BY_SPORT' | 'NEW_THIS_MONTH' | 'SINGLE_COLOR';

export interface ShoeIntelligenceRow {
  gearId: string;
  name: string;
  distanceMeters: number;
  maxRecommendedMeters: number;
  wearPct: number;
  runCount: number;
  efficiencyDeltaSecsPerUnit: number | null;
  efficiencyNote: string;
  driftDeltaPct: number | null;
  retireSoon: boolean;
  isRetired: boolean;
  isFastestPair: boolean;
  isTrail: boolean;
}

export interface WmaMarkResult {
  bracketKey: string;
  label: string;
  distanceMeters: number;
  timeSecs: number;
  displayTime: string;
  pct: number; // e.g., 79.8
  classLabel: 'World' | 'National' | 'Regional' | 'Local' | 'Active';
  openStandardSecs: number;
  ageGradedSecs: number;
  isOfficialFat: boolean;
}

export interface PeerStandingEntry {
  memberId: string;
  displayName: string;
  initials: string;
  publicHandle?: string;
  isSelf: boolean;
  wmaBestPct: number | null;
  consistencyWeeks: number;
  durabilityDriftPct: number | null;
  weeklyMiles: number;
  rank: number;
}

export interface RacePackEntry {
  id: string;
  displayName: string;
  isSelf: boolean;
  publicHandle?: string;
  timeSecs: number;
  displayTime: string;
  closeSplitLabel: string;
  isOfficialFat: boolean;
  cumulativeDeltaSecs: number[]; // vs even pace at each mile/checkpoint
  colorHex: string;
}

export interface RaceBuildBeam {
  id: string;
  label: string;
  youValue: number;
  youLabel: string;
  medianValue: number;
  medianLabel: string;
  p25Value: number;
  p75Value: number;
  minScale: number;
  maxScale: number;
}
