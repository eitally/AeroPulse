import type { DistanceUnit, OfficialRacePlatform, SportCategory } from './telemetry.ts';
import type { CraftBadgeEmblemKind } from './community.ts';

export type RetrospectiveLensId = 'SUMMARY' | 'TRENDS' | 'COHORTS' | 'CURVES';

export type RetrospectiveHorizonMode =
  | 'ALL'
  | 'YEAR'
  | 'SEASON'
  | 'MONTH'
  | 'WEEK'
  | 'CUSTOM_BRUSH';

export type CompetitiveSeasonKey =
  | 'FALL_XC'
  | 'WINTER_INDOOR'
  | 'SPRING_TRACK'
  | 'SUMMER_BASE';

export type TrailingWindowDays = 7 | 30 | 90 | 365;

export interface TrailingRibbonPoint {
  date: string;
  dayIndex: number;
  valueMeters: number;
  loadTss: number;
  hours: number;
}

export interface TrailingBarBucket {
  label: string;
  startIso: string;
  endIso: string;
  valueMeters: number;
  loadTss: number;
  priorMeters: number;
  priorLoadTss: number;
  sessionCount: number;
}

export interface TrailingRibbonSeries {
  windowDays: TrailingWindowDays;
  horizonLabel: string;
  currentPoints: TrailingRibbonPoint[];
  priorYearGhost: Array<{ dayIndex: number; valueMeters: number; loadTss: number; date?: string }>;
  peakPeriodGhost: {
    label: string;
    peakValueMeters: number;
    peakLoadTss: number;
    points: Array<{ dayIndex: number; valueMeters: number; loadTss: number }>;
  } | null;
  discreteBars?: TrailingBarBucket[];
  goalPacePerDayMeters: number | null;
  goalAnnualMeters: number | null;
  currentTotalMeters: number;
  currentPeakRollingMeters: number;
}

export interface MosaicDayWorkoutSummary {
  id: string;
  name: string;
  distanceMeters: number;
  movingTimeSecs: number;
  paceSecsPerKm: number | null;
  avgHr: number;
  loadTss: number;
  sourceTag: string;
  isOfficialRace: boolean;
  isPr: boolean;
  displayTime?: string;
}

export interface MosaicDailyOverview {
  iso: string;
  weekdayShort: string;
  totalMeters: number;
  workouts: MosaicDayWorkoutSummary[];
}

export interface CareerMosaicWeekCell {
  year: number;
  weekIndex: number; // 0..51
  startDateIso: string;
  endDateIso: string;
  distanceMeters: number;
  loadTss: number;
  movingSecs: number;
  sessionCount: number;
  tier: 0 | 1 | 2 | 3 | 4;
  hasOfficialRace: boolean;
  hasPr: boolean;
  hasLongRun: boolean;
  activityIds: string[];
  dailyOverviews: MosaicDailyOverview[];
}

export interface CareerMosaicYearRow {
  year: number;
  totalDistanceMeters: number;
  totalSessions: number;
  cells: CareerMosaicWeekCell[];
}

export interface HabitAndCircadianProfile {
  mostOftenWeekday: {
    weekdayIdx: number;
    label: string;
    count: number;
    avgDistanceMeters: number;
  } | null;
  leastOftenWeekday: {
    weekdayIdx: number;
    label: string;
    count: number;
    avgDistanceMeters: number;
  } | null;
  weekdayBuckets: Array<{
    weekdayIdx: number;
    label: string;
    shortLabel: string;
    count: number;
    totalMeters: number;
    avgMeters: number;
    avgEf: number | null;
  }>;
  circadian: {
    amCount: number; // < 11:00
    middayCount: number; // 11:00 - 15:59
    pmCount: number; // >= 16:00
    doubleDayCount: number;
    amAvgGapSecsKm: number | null;
    pmAvgGapSecsKm: number | null;
    amAvgEf: number | null;
    pmAvgEf: number | null;
    efDeltaPctPmVsAm: number | null;
    gapDeltaSecsPerKmPmVsAm: number | null;
    payoffSummary: string | null;
  };
  streaks: {
    activeDayStreak: number;
    longestDayStreak: { days: number; startIso: string; endIso: string } | null;
    longestBreak: { days: number; startIso: string; endIso: string } | null;
    comebackChapter: {
      sinceIso: string;
      daysActiveSinceBreak: number;
      distanceMetersSinceBreak: number;
    } | null;
    activeWeeklyConsistencyStreak: number;
    longestWeeklyConsistencyStreak: number;
    weeklyTargetDays: number;
    recentWeeklyActiveDots: Array<{ weekStartIso: string; daysActive: number; met: boolean }>;
  };
}

export interface PrMarkDetail {
  activityId: string;
  activityName: string;
  date: string;
  timeSecs: number;
  paceSecsPerKm: number;
  displayTime: string;
  sourceLabel: string;
  isOfficial: boolean;
  platform?: OfficialRacePlatform;
  meetName?: string;
  placeFinish?: string;
  surface?: string;
  vdot: number;
}

export interface CareerPrDepthRow {
  bracketKey: string;
  label: string;
  targetMeters: number;
  allTimeBest: PrMarkDetail | null;
  officialFatBest: PrMarkDetail | null;
  gpsInterpolatedBest: PrMarkDetail | null;
  trailing12MoBest: PrMarkDetail | null;
  ytdBest?: PrMarkDetail | null;
  trailing12MoDeltaSecs: number | null;
  isMatchedIn12Mo: boolean;
  lifetimeRunsAtOrAboveDistance: number;
  effectiveVdot: number;
  vdotDeltaVsAnchor: number;
  estimatedDeltaSecsToAnchor: number | null;
  isStrongestAnchor: boolean;
  isRipeBreakthroughCandidate: boolean;
}

export interface CareerNotableItem {
  id: string;
  kind: 'RANK' | 'MILESTONE' | 'COMEBACK' | 'EFFICIENCY' | 'STREAK' | 'OFFICIAL';
  headline: string;
  detail: string;
  activityId?: string;
  prime?: boolean;
}

export interface OnThisWeekEcho {
  activityId: string;
  year: number;
  yearsAgo: number;
  date: string;
  name: string;
  distanceMeters: number;
  paceSecsPerKm: number | null;
  avgHr: number;
  efficiencyFactor: number;
  elevationGainMeters: number;
  isOfficialRace: boolean;
  displayTime?: string;
}

export interface MonographHallmark {
  id: string;
  category: 'VOLUME_CLUB' | 'VERTICAL' | 'DISTANCE_CENTURION' | 'CONSISTENCY' | 'SURFACE_SEASON';
  title: string;
  subtitle: string;
  currentValue: number;
  targetValue: number;
  unitLabel: string;
  unlockedAtIso: string | null;
  progressPct: number;
  subSlots?: Array<{ label: string; active: boolean }>;
}

// ── Wave 2 Types ──────────────────────────────────────────────────────────────

export interface DualLensPeakPoint {
  activityId: string;
  name: string;
  date: string;
  distanceMeters: number;
  rawTimeSecs: number;
  rawMileEquivSecs: number;
  adjustedMileEquivSecs: number;
  adjustedVdot: number;
  adjustmentDeltaSecs: number;
  adjustmentNote: string;
  isOfficialMeet: boolean;
  sourceLabel: string;
  placeFinish?: string;
  hasHrTelemetry: boolean;
  gapAtRefHrSecsKm: number | null;
}

export interface DualLensAerobicPoint {
  date: string;
  activityId: string;
  name: string;
  gapSecsPerKm: number;
  avgHr: number;
  gapAtRefHrSecsKm: number;
}

export interface DualLensProgressionResult {
  refHrBpm: number;
  peakPoints: DualLensPeakPoint[];
  aerobicPoints: DualLensAerobicPoint[];
  peakSlopeSecsPer90d: number | null;
  peakRSquared: number | null;
  startMileEquivSecs: number | null;
  currentMileEquivSecs: number | null;
  currentVdot: number | null;
  equiv5kSecs: number | null;
  equiv10kSecs: number | null;
  aerobicStartGapSecsKm: number | null;
  aerobicCurrentGapSecsKm: number | null;
  goalTargetMileSecs: number | null;
  goalTargetLabel: string | null;
  projectedGoalWindowLabel: string | null;
}

export interface NinetyDayBuildupPoint {
  dayOffset: number; // -90..0
  date: string;
  rolling7dMeters: number;
  currentRolling7dMeters: number | null;
}

export interface NinetyDayPeakBlueprint {
  targetActivityId: string;
  targetName: string;
  targetDate: string;
  targetDistanceMeters: number;
  targetDisplayTime: string;
  targetVdot: number | null;
  sourceLabel: string;
  windowStartIso: string;
  windowEndIso: string;
  curve: NinetyDayBuildupPoint[];
  peakWeeklyMeters: number;
  total90dMeters: number;
  longRunCount: number;
  thresholdSpeedPct: number;
  taperRatio14d: number | null;
  bandMixPct: [number, number, number, number, number, number];
  keyWorkouts: Array<{
    activityId: string;
    dayOffset: number;
    date: string;
    name: string;
    subType: string;
    distanceMeters: number;
    gapSecsPerKm: number | null;
    avgHr: number;
    loadTss: number;
  }>;
  current90d: {
    total90dMeters: number;
    peakWeeklyMeters: number;
    longRunCount: number;
    thresholdSpeedPct: number;
    taperRatio14d: number | null;
    bandMixPct: [number, number, number, number, number, number];
  };
}

export interface HistoricalTrainingBandBucket {
  key: string;
  label: string;
  totalSecs: number;
  zoneSecs: [number, number, number, number, number, number];
  zonePct: [number, number, number, number, number, number];
  highIntensitySecs: number;
  sessionCount: number;
}

export interface BiomechanicsAndGearTrendsResult {
  cadenceByPaceBuckets: Array<{
    bucketLabel: string;
    avgCadenceSpm: number;
    avgStrideMeters: number | null;
    sampleCount: number;
  }>;
  durabilityByQuarter: Array<{
    quarterLabel: string;
    medianDecouplingPct: number;
    sampleCount: number;
  }>;
  footwearRows: Array<{
    gearId: string;
    name: string;
    footwearClass?: string;
    distanceMeters: number;
    maxRecommendedMeters: number;
    wearPct: number;
    runCount: number;
    efDeltaPct: number | null;
    status: 'RACE_PRIME' | 'ACTIVE' | 'RETIRE_SOON' | 'RETIRED';
  }>;
  longRunSampleCount: number;
}

// ── Wave 3 Types ──────────────────────────────────────────────────────────────

export type CohortClusterDimension =
  | 'YEAR'
  | 'SEASON'
  | 'TIME_OF_DAY'
  | 'TEMP_BAND'
  | 'SURFACE'
  | 'DISTANCE_TIER'
  | 'GEAR';

export type CohortClusterColorMode = 'GAP' | 'EF' | 'RECENCY';

export interface CohortClusterDot {
  activityId: string;
  name: string;
  date: string;
  bucketKey: string;
  distanceMeters: number;
  paceSecsPerKm: number | null;
  gapSecsPerKm: number | null;
  avgHr: number;
  efficiencyFactor: number;
  metricValue: number;
  jitterFrac: number; // -0.5..0.5
  isOfficialRace: boolean;
}

export interface CohortClusterBucket {
  key: string;
  label: string;
  count: number;
  medianMetric: number;
  deltaVsOverallPct?: number | null;
  isPeak: boolean;
  dots: CohortClusterDot[];
}

export interface CohortClusterResult {
  dimension: CohortClusterDimension;
  colorMode: CohortClusterColorMode;
  metricLabel: string;
  buckets: CohortClusterBucket[];
  insightSummary: string | null;
}

export interface CareerLedgerFilter {
  searchQuery: string;
  minDistanceMeters: number;
  surface: string; // 'ALL' | subType
  gearId: string; // 'ALL' | id
  officialOrPrOnly: boolean;
  startIso: string | null;
  endIso: string | null;
  sortBy:
    | 'DATE_DESC'
    | 'DATE_ASC'
    | 'DIST_DESC'
    | 'DIST_ASC'
    | 'PACE_ASC'
    | 'PACE_DESC'
    | 'HR_DESC'
    | 'HR_ASC'
    | 'EF_DESC'
    | 'EF_ASC'
    | 'TSS_DESC'
    | 'TSS_ASC';
}

export interface CareerLedgerSummary {
  runCount: number;
  totalDistanceMeters: number;
  totalMovingSecs: number;
  totalElevGainMeters: number;
  avgGapSecsPerKm: number | null;
  avgHr: number | null;
  zoneLowPct: number;
  zoneModPct: number;
  zoneHighPct: number;
  hasZoneData: boolean;
}

export type MonographModuleId =
  | 'pr_chronometer'
  | 'track_laps'
  | 'territory'
  | 'hometown_streets'
  | 'official_placements'
  | 'plan_compliance'
  | 'cross_sport'
  | 'local_segments'
  | 'weather_extremes'
  | 'negative_splits';

export type MonographEditionId = 'BROADSHEET' | 'CHRONOGRAPH' | 'CLAY_PLATE';

export interface CustomStrengthPrs {
  deadliftLbs?: number;
  squatLbs?: number;
  benchLbs?: number;
  updatedAt?: string;
}

export interface RetrospectiveHighlightsSummary {
  trackLaps: {
    ytdLaps400m: number;
    lifetimeLaps400m: number;
    ytdOvalMeters: number;
    monthlyLaps: Array<{ monthIdx: number; label: string; laps: number }>;
    peakMonthLabel: string | null;
    peakMonthLaps: number;
  };
  territory: {
    statesVisited: string[];
    countriesVisited: string[];
    totalCitiesOrAreas: number;
  };
  hometownStreets: {
    uniqueStreetMiles: number;
    uniqueStreetKm: number;
    newRoadPct: number;
    hometownLabel: string;
  };
  localStravaSegments: {
    prCount: number;
    komQomCount: number;
    localLegendCount: number;
  } | null;
  officialPlacements: {
    totalRaces: number;
    wins: number;
    podiums: number;
    rows: Array<{
      activityId?: string;
      eventName: string;
      date: string;
      displayTime: string;
      placeFinish: string;
      sourceLabel: string;
    }>;
  };
  planCompliance: {
    compliancePct: number | null;
    completedCount: number;
    plannedCount: number;
    keyWorkoutPct: number | null;
  };
  crossSport: {
    cyclingMeters: number;
    cyclingRides: number;
    cyclingLongRides: number;
    cyclingFtpWatts: number;
    swimmingMeters: number;
    swimSessions: number;
    swimCssSecsPer100m: number;
    strengthSessions: number;
    strengthPrs: CustomStrengthPrs;
    hikingMeters: number;
    hikingElevGainMeters: number;
    rainierEquivalents: number;
  };
  negativeSplitPct: number | null;
  negativeSplitSampleCount: number;
  weatherExtremes: {
    minTempF: number | null;
    maxTempF: number | null;
    peakEfficiencyBandLabel: string | null;
  };
  elevationEquivalents: {
    annualElevGainMeters: number;
    rainierMultiples: number;
    everestPct: number;
  };
}

export interface PublicMonographConfig {
  handle: string;
  displayName: string;
  locationLabel?: string;
  disciplineLabel?: string;
  enabledModules: MonographModuleId[];
  defaultUnit: 'mi' | 'km';
  publishedAt: string;
  updatedAt: string;
}

export interface PublicShowcaseBadge {
  id: string;
  title: string;
  tier: 1 | 2 | 3 | 4 | 5;
  tierLabel: string;
  emblem: CraftBadgeEmblemKind;
  accentHex: string;
  evidenceSummary: string;
}

export interface PublicMonographSnapshot {
  config: PublicMonographConfig;
  cleanRoomVerified: true;
  cleanRoomProvenance?: 'CLIENT_FILTERED_FIRST_PARTY' | 'SERVER_VERIFIED_FIRST_PARTY';
  firstPartyActivityCount: number;
  stravaRecordsExcluded: number;
  totalDistanceMeters: number;
  avgPaceSecsPerKm: number | null;
  activeWeeklyStreak: number;
  trailing365Series: Array<{ date: string; valueMeters: number }>;
  mosaicYears: Array<{
    year: number;
    cells: Array<{ weekIndex: number; tier: 0 | 1 | 2 | 3 | 4; hasOfficialRace: boolean; distanceMeters: number; sessionCount: number; startDateIso: string }>;
  }>;
  prMatrix: Array<{
    bracketKey: string;
    label: string;
    allTimeDisplay: string | null;
    allTimeDate: string | null;
    allTimeSource: string | null;
    trailing12MoDisplay: string | null;
    trailing12MoDeltaSecs: number | null;
    isMatchedIn12Mo: boolean;
    lifetimeRunsAtOrAboveDistance: number;
  }>;
  highlights: Omit<RetrospectiveHighlightsSummary, 'localStravaSegments'> & {
    localStravaSegments: null;
  };
  featuredBadges?: PublicShowcaseBadge[];
  availableYears: number[];
  yearlySummaries: Array<{
    year: number;
    distanceMeters: number;
    avgPaceSecsPerKm: number | null;
    runCount: number;
  }>;
  sportCategory?: SportCategory;
}

// ── Share Studio Types ────────────────────────────────────────────────────────

export type ShareStudioTabId =
  | 'STORY_DECK'
  | 'PHOTO_STICKER'
  | 'ROUTE_WEB'
  | 'FEED_CARD'
  | 'PUBLIC_LINK';

export type StoryDeckCardId =
  | 'VOLUME_COVER'
  | 'BREAKTHROUGH_PR'
  | 'CONSISTENCY'
  | 'TRACK_TERRITORY';

export type PhotoOverlayStyleId =
  | 'TRACK_MAGAZINE'
  | 'TRAIL_ELEVATION'
  | 'TRANSPARENT_STICKER';

export type RouteWebStyleId = 'ASPHALT_HEAT' | 'CHALK_GALLERY';

export type RouteWebPrivacyMode = 'NONE' | 'BLUR_ZONE' | 'ZOOM_CROP';

export type FeedCardStyleId = 'NIGHT_TRACK' | 'TRACK_CLUB';

export type ShareStudioPeriodPreset =
  | 'CURRENT_SCOPE'
  | 'YTD'
  | 'LAST_90D'
  | 'LAST_30D'
  | 'ALL_TIME';

export interface RouteWebTransformConfig {
  privacyMode: RouteWebPrivacyMode;
  focusX: number; // 0..1 normalized X inside route frame
  focusY: number; // 0..1 normalized Y inside route frame
  radiusFrac: number; // 0.08..0.35 of min(frameW, frameH)
  zoomLevel: number; // 1.2..3.0 when ZOOM_CROP
}

export interface CuratedHighlightPill {
  id: string;
  value: string;
  label: string;
  shortPill: string;
}

export interface CuratedPrLine {
  label: string;
  displayTime: string;
  isOfficialFat: boolean;
  is12MoPr: boolean;
  deltaLabel: string | null;
  sourceLabel: string;
}

export interface CuratedWeeklyCell {
  tier: 0 | 1 | 2 | 3 | 4;
  hasOfficialRace: boolean;
}

export interface CuratedShareSummary {
  athleteName: string;
  locationLabel: string;
  periodLabel: string;
  periodShortTag: string;
  distanceUnit: DistanceUnit;
  unitUpper: string;
  unitWordUpper: string;
  totalDistanceMeters: number;
  displayDistanceNumber: string;
  careerDistanceMeters: number;
  runCount: number;
  activeDaysCount: number;
  elevGainMeters: number;
  elevGainDisplay: string | null;
  rainierMultiples: number;
  avgPaceLabel: string;
  activeWeeklyStreak: number;
  longestWeeklyStreak: number;
  earnedPersonaBadge: string | null;
  heroPr: CuratedPrLine | null;
  topPrs: CuratedPrLine[];
  fastestYearNote: string | null;
  nonZeroHighlights: CuratedHighlightPill[];
  availableStoryCards: StoryDeckCardId[];
  elevationProfile32: number[];
  monthlyMeters12: number[];
  weeklyCells52: CuratedWeeklyCell[];
  trackLaps400m: number;
  trackOvalDistanceLabel: string;
  statesVisited: string[];
  countriesVisited: string[];
  uniqueStreetLabel: string | null;
  newRoadPct: number;
  negativeSplitPct: number | null;
  routePolylines: [number, number][][];
  highlights: RetrospectiveHighlightsSummary;
}
