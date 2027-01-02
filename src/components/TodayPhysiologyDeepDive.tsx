import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Database,
  LineChart,
  ShareNetwork,
  Table,
  Timer,
  TrendingUp,
} from './icons/PhosphorIcons';
import type {
  AnnualMileageGoal,
  AthleteGearItem,
  AthleteProfile,
  BenchmarkSegmentHistory,
  DistanceUnit,
  EnvironmentFilter,
  PlannedWorkoutEvent,
  StravaSyncWindow,
  TargetGoal,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import { INITIAL_POWER_PACE_CURVES } from '../data/mockTelemetry';
import { PhysiologyView } from './PhysiologyView';
import { PhysiologicalTrendsView } from './PhysiologicalTrendsView';
import { CustomChartsView } from './CustomChartsView';
import { ProgressFitnessPmcPanel } from './progress/ProgressFitnessPmcPanel';
import { PageGuideTrigger } from './ui/PageGuideTrigger';
import { useIsMobileViewport } from '../hooks/useIsMobileViewport';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import {
  computeAnnualMileageSummary,
  formatDistance,
  formatPace,
} from '../utils/formatters';
import { computeAthleteRacePredictions } from '../physiology/athleteRacePredictorEngine';
import { getLocalDateIso } from '../physiology/stravaLoadCalibration';
import { buildCompleteAthleteProfile } from '../utils/telemetryStorage';
import {
  computeCareerPrDepthMatrix,
  computeHabitAndCircadianProfile,
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
} from '../physiology/retrospectiveEngine';

const ProgressSummaryHub = lazyWithRetry(
  () => import('./trends/ProgressSummaryHub').then((m) => ({ default: m.ProgressSummaryHub })),
  { chunkKey: 'ProgressSummaryHub', restoreTab: 'trends' }
);
const DualLensPaceProgressionPanel = lazyWithRetry(
  () =>
    import('./trends/DualLensPaceProgressionPanel').then((m) => ({
      default: m.DualLensPaceProgressionPanel,
    })),
  { chunkKey: 'DualLensPaceProgressionPanel', restoreTab: 'trends' }
);
const HistoricalTrainingBandsChart = lazyWithRetry(
  () =>
    import('./trends/HistoricalTrainingBandsChart').then((m) => ({
      default: m.HistoricalTrainingBandsChart,
    })),
  { chunkKey: 'HistoricalTrainingBandsChart', restoreTab: 'trends' }
);
const BiomechanicsAndGearTrendsPanel = lazyWithRetry(
  () =>
    import('./trends/BiomechanicsAndGearTrendsPanel').then((m) => ({
      default: m.BiomechanicsAndGearTrendsPanel,
    })),
  { chunkKey: 'BiomechanicsAndGearTrendsPanel', restoreTab: 'trends' }
);
const NinetyDayPeakBlueprintDrawer = lazyWithRetry(
  () =>
    import('./trends/NinetyDayPeakBlueprintDrawer').then((m) => ({
      default: m.NinetyDayPeakBlueprintDrawer,
    })),
  { chunkKey: 'NinetyDayPeakBlueprintDrawer', restoreTab: 'trends' }
);
const RetrospectiveCohortsAndLedgerView = lazyWithRetry(
  () =>
    import('./trends/RetrospectiveCohortsAndLedgerView').then((m) => ({
      default: m.RetrospectiveCohortsAndLedgerView,
    })),
  { chunkKey: 'RetrospectiveCohortsAndLedgerView', restoreTab: 'trends' }
);
const MonographHallmarksDrawer = lazyWithRetry(
  () =>
    import('./trends/MonographHallmarksDrawer').then((m) => ({
      default: m.MonographHallmarksDrawer,
    })),
  { chunkKey: 'MonographHallmarksDrawer', restoreTab: 'trends' }
);
const MonographShareModal = lazyWithRetry(
  () =>
    import('./trends/MonographShareModal').then((m) => ({
      default: m.MonographShareModal,
    })),
  { chunkKey: 'MonographShareModal', restoreTab: 'trends' }
);
const WmaAndPeerStandingPanel = lazyWithRetry(
  () =>
    import('./trends/WmaAndPeerStandingPanel').then((m) => ({
      default: m.WmaAndPeerStandingPanel,
    })),
  { chunkKey: 'WmaAndPeerStandingPanel', restoreTab: 'trends' }
);
const SameRacePackPanel = lazyWithRetry(
  () =>
    import('./trends/SameRacePackPanel').then((m) => ({
      default: m.SameRacePackPanel,
    })),
  { chunkKey: 'SameRacePackPanel', restoreTab: 'trends' }
);
const TrackProgressionAndCalibrationPanel = lazyWithRetry(
  () =>
    import('./track/TrackProgressionAndCalibrationPanel').then((m) => ({
      default: m.TrackProgressionAndCalibrationPanel,
    })),
  { chunkKey: 'TrackProgressionAndCalibrationPanel', restoreTab: 'trends' }
);

export type DeepDiveSectionId = 'SUMMARY' | 'TRENDS' | 'COHORTS' | 'CURVES';

export interface TodayPhysiologyDeepDiveProps {
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents?: PlannedWorkoutEvent[];
  annualMileageGoals: AnnualMileageGoal[];
  targetGoals: TargetGoal[];
  benchmarkSegments: BenchmarkSegmentHistory[];
  envFilter: EnvironmentFilter;
  onSelectEnvFilter: (env: EnvironmentFilter) => void;
  distanceUnit: DistanceUnit;
  athleteWeightKg: number;
  currentCtl: number;
  athleteProfile: AthleteProfile;
  gearItems?: AthleteGearItem[];
  isScanningSegments: boolean;
  stravaSyncWindow?: StravaSyncWindow;
  initialOpen?: boolean;
  initialSection?: DeepDiveSectionId;
  standalone?: boolean;
  onScanMoreSegments: () => Promise<void>;
  onSelectActivity: (act: UnifiedActivity) => void;
  onCompareActivities?: (primary: UnifiedActivity, compareActivityId: string) => void;
  onOpenActivitiesSegments: () => void;
  onOpenCoachWithPrompt: (prompt: string) => void;
  onUpdateAnnualMileageGoal: (sport: 'Running' | 'Cycling' | 'Swimming', targetMeters: number) => void;
  onSaveProfileOverride: (updated: AthleteProfile) => Promise<void>;
  onSaveGearItems?: (items: AthleteGearItem[]) => void | Promise<void>;
  onOpenOfficialRaceModal?: () => void;
  onOpenDataSources?: () => void;
  onOpenSettings?: () => void;
  onUpdateActivityQuickLog?: (
    activityId: string,
    quickLog: import('../types').WorkoutQuickLog,
    opts?: { syncGear?: boolean }
  ) => void;
  onOpenExplorer?: () => void;
  onOpenBadges?: () => void;
}

const TodayPhysiologyDeepDiveInner: React.FC<TodayPhysiologyDeepDiveProps> = ({
  activities,
  wellnessDays,
  plannedEvents = [],
  annualMileageGoals,
  targetGoals,
  benchmarkSegments,
  envFilter,
  distanceUnit,
  athleteWeightKg,
  athleteProfile,
  gearItems = [],
  isScanningSegments,
  stravaSyncWindow,
  initialOpen = false,
  initialSection = 'SUMMARY',
  standalone = false,
  onScanMoreSegments,
  onSelectActivity,
  onCompareActivities,
  onOpenActivitiesSegments,
  onOpenCoachWithPrompt,
  onOpenOfficialRaceModal,
  onOpenDataSources,
  onOpenSettings,
  onSaveProfileOverride,
  onSaveGearItems,
  onUpdateActivityQuickLog,
  onOpenExplorer,
  onOpenBadges,
}) => {
  const isCompactHeader = useIsMobileViewport(640);
  const [isOpen, setIsOpen] = useState<boolean>(() => {
    if (initialOpen) return true;
    try {
      return window.localStorage.getItem('thresh_today_deep_dive_open') === '1';
    } catch {
      return false;
    }
  });
  const [blueprintActivityId, setBlueprintActivityId] = useState<string | null>(null);
  const [isHallmarksOpen, setIsHallmarksOpen] = useState(false);
  const [isShareMonographOpen, setIsShareMonographOpen] = useState(false);
  const [shareInitialTab, setShareInitialTab] = useState<import('../types').ShareStudioTabId | undefined>(undefined);

  useEffect(() => {
    try {
      const pendingTab = window.sessionStorage.getItem('thresh_share_studio_initial_tab');
      if (pendingTab === 'ROUTE_WEB') {
        window.sessionStorage.removeItem('thresh_share_studio_initial_tab');
        setShareInitialTab('ROUTE_WEB');
        setIsShareMonographOpen(true);
      }
    } catch {
      // ignore
    }
  }, []);

  const resolveHashSection = (): DeepDiveSectionId | null => {
    if (typeof window === 'undefined') return null;
    const h = window.location.hash.replace(/^#/, '').split('?')[0].trim().toLowerCase();
    if (h === 'trends') return 'TRENDS';
    if (h === 'cohorts' || h === 'ledger') return 'COHORTS';
    if (h === 'curves' || h === 'charts') return 'CURVES';
    try {
      const stored = sessionStorage.getItem('thresh_progress_subview');
      if (stored === 'SUMMARY' || stored === 'TRENDS' || stored === 'COHORTS' || stored === 'CURVES') {
        return stored;
      }
    } catch {
      // ignore
    }
    if (h === 'progress') return 'SUMMARY';
    return null;
  };

  const [activeSection, setActiveSection] = useState<DeepDiveSectionId>(
    () => resolveHashSection() || initialSection
  );
  const [totalsPeriod, setTotalsPeriod] = useState<'28d' | '90d' | 'YTD' | 'ALL'>('90d');
  const [syncedOverviewActivities, setSyncedOverviewActivities] = useState<UnifiedActivity[] | null>(null);
  const [syncedOverviewLabel, setSyncedOverviewLabel] = useState<string>('');
  const handleScopedActivitiesChange = useCallback((list: UnifiedActivity[], label: string) => {
    setSyncedOverviewActivities(list);
    setSyncedOverviewLabel(label);
  }, []);

  useEffect(() => {
    if (initialOpen || standalone) {
      setIsOpen(true);
    }
  }, [initialOpen, standalone]);

  useEffect(() => {
    const hashSec = resolveHashSection();
    if (hashSec) {
      setActiveSection(hashSec);
    } else if (initialSection) {
      setActiveSection(initialSection);
    }
  }, [initialSection]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHash = () => {
      const hashSec = resolveHashSection();
      if (hashSec) setActiveSection(hashSec);
    };
    const onCustomSubview = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail === 'SUMMARY' || detail === 'TRENDS' || detail === 'COHORTS' || detail === 'CURVES') {
        setActiveSection(detail);
      }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('thresh-progress-subview', onCustomSubview);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('thresh-progress-subview', onCustomSubview);
    };
  }, []);

  const setOpenPersisted = (next: boolean) => {
    setIsOpen(next);
    try {
      window.localStorage.setItem('thresh_today_deep_dive_open', next ? '1' : '0');
    } catch {
      // ignore storage failure
    }
  };

  const handleSelectSection = (sec: DeepDiveSectionId) => {
    setActiveSection(sec);
    try {
      window.sessionStorage.setItem('thresh_progress_subview', sec);
    } catch {
      // ignore
    }
    if (!isOpen) {
      setOpenPersisted(true);
    }
  };

  const currentYear = new Date().getFullYear();
  const todayIso = getLocalDateIso();
  const latestActivityYear = useMemo(() => {
    let maxY = 0;
    for (const a of activities) {
      const y = Number(String(a.startDateLocal || '').slice(0, 4));
      if (Number.isFinite(y) && y > maxY) maxY = y;
    }
    return maxY || currentYear;
  }, [activities, currentYear]);
  const [paceDeepOpen, setPaceDeepOpen] = useState(false);
  const [curvesLabOpen, setCurvesLabOpen] = useState(false);
  const isMobileViewport = useIsMobileViewport(768);

  const hasRunningActivities = useMemo(
    () => activities.some((a) => a.sportCategory === 'Running'),
    [activities]
  );
  const showRunningRacePredictor =
    hasRunningActivities || athleteProfile.primarySport !== 'Cycling';

  const hasCyclingActivities = useMemo(
    () => activities.some((a) => a.sportCategory === 'Cycling'),
    [activities]
  );
  const showCyclingVolume =
    hasCyclingActivities ||
    athleteProfile.primarySport === 'Cycling' ||
    athleteProfile.primarySport === 'Triathlon';

  const runGoal = annualMileageGoals.find((g) => g.sportCategory === 'Running') || {
    sportCategory: 'Running' as const,
    year: currentYear,
    targetDistanceMeters: 0,
  };
  const bikeGoal = annualMileageGoals.find((g) => g.sportCategory === 'Cycling') || {
    sportCategory: 'Cycling' as const,
    year: currentYear,
    targetDistanceMeters: 0,
  };

  const runSummaryRaw = useMemo(
    () => computeAnnualMileageSummary('Running', runGoal.targetDistanceMeters, activities, envFilter),
    [runGoal.targetDistanceMeters, activities, envFilter]
  );
  const runSummary = useMemo(
    () =>
      runSummaryRaw.workoutCount === 0 && latestActivityYear !== currentYear
        ? computeAnnualMileageSummary(
            'Running',
            runGoal.targetDistanceMeters,
            activities,
            envFilter,
            latestActivityYear
          )
        : runSummaryRaw,
    [runSummaryRaw, latestActivityYear, currentYear, runGoal.targetDistanceMeters, activities, envFilter]
  );
  const bikeSummaryRaw = useMemo(
    () => computeAnnualMileageSummary('Cycling', bikeGoal.targetDistanceMeters, activities, envFilter),
    [bikeGoal.targetDistanceMeters, activities, envFilter]
  );
  const bikeSummary = useMemo(
    () =>
      bikeSummaryRaw.workoutCount === 0 && latestActivityYear !== currentYear
        ? computeAnnualMileageSummary(
            'Cycling',
            bikeGoal.targetDistanceMeters,
            activities,
            envFilter,
            latestActivityYear
          )
        : bikeSummaryRaw,
    [bikeSummaryRaw, latestActivityYear, currentYear, bikeGoal.targetDistanceMeters, activities, envFilter]
  );

  const racePredictions = useMemo(
    () =>
      computeAthleteRacePredictions({
        activities,
        athleteProfile,
        wellnessDays,
        targetGoals,
        includeBaselineDefaultShort: true,
      }),
    [activities, athleteProfile, wellnessDays, targetGoals]
  );

  const shareSummary = useMemo(() => {
    if (!isShareMonographOpen) return null;
    const running = activities.filter((a) => a.sportCategory === 'Running');
    const dist = running.reduce((s, a) => s + resolveActivityDistanceMeters(a), 0);
    const dur = running.reduce((s, a) => s + resolveActivityDurationSecs(a), 0);
    const elev = running.reduce((s, a) => s + Number(a.elevationGainMeters || 0), 0);
    const prs = computeCareerPrDepthMatrix(running, { distanceUnit });
    const habit = computeHabitAndCircadianProfile(running, { sport: 'Running', distanceUnit });
    return {
      totalDistanceMeters: dist,
      runCount: running.length,
      elevGainMeters: elev,
      avgGapLabel: dist > 0 && dur > 0 ? formatPace(dur / (dist / 1000), distanceUnit) : '—',
      prRows: prs,
      activeWeeklyStreak: habit.streaks.activeWeeklyConsistencyStreak,
    };
  }, [isShareMonographOpen, activities, distanceUnit]);

  const totalsAndPolarization = useMemo(() => {
    const latestDate =
      activities.length > 0 ? activities[0].startDateLocal.slice(0, 10) : todayIso;
    const latestMs = new Date(`${latestDate}T23:59:59Z`).getTime();
    const filtered = syncedOverviewActivities
      ? syncedOverviewActivities.filter((act) => envFilter === 'COMBINED' || act.environment === envFilter)
      : activities.filter((act) => {
          if (envFilter !== 'COMBINED' && act.environment !== envFilter) return false;
          const d = act.startDateLocal.slice(0, 10);
          if (totalsPeriod === 'YTD') return d.startsWith(latestDate.slice(0, 4));
          if (totalsPeriod === 'ALL') return true;
          const days = totalsPeriod === '28d' ? 28 : 90;
          const actMs = new Date(`${d}T12:00:00Z`).getTime();
          return latestMs - actMs <= days * 86400 * 1000;
        });

    let totalLoad = 0;
    let totalDistMeters = 0;
    let lowSecs = 0;
    let modSecs = 0;
    let highSecs = 0;
    for (const act of filtered) {
      totalLoad += act.trainingLoad || 0;
      totalDistMeters += act.distanceMeters || 0;
      const zArr =
        act.zoneSecs?.pace && act.zoneSecs.pace.some((s) => s > 0)
          ? act.zoneSecs.pace
          : act.zoneSecs?.hr || act.zoneSecs?.power || [];
      if (zArr.some((s) => s > 0)) {
        lowSecs += (zArr[0] || 0) + (zArr[1] || 0);
        modSecs += zArr[2] || 0;
        highSecs += (zArr[3] || 0) + (zArr[4] || 0) + (zArr[5] || 0) + (zArr[6] || 0);
      } else {
        const ifVal = act.intensityFactor || 0.72;
        if (ifVal < 0.78) lowSecs += act.movingTimeSecs;
        else if (ifVal < 0.9) modSecs += act.movingTimeSecs;
        else highSecs += act.movingTimeSecs;
      }
    }
    const totZ = Math.max(1, lowSecs + modSecs + highSecs);
    const lowPct = Math.round((lowSecs / totZ) * 100);
    const modPct = Math.round((modSecs / totZ) * 100);
    const highPct = Math.max(0, 100 - lowPct - modPct);
    const distributionStyle =
      lowPct >= 75 && highPct >= 12 && modPct <= 12
        ? 'Polarized 80/20'
        : modPct >= 25
          ? 'Threshold-Heavy'
          : lowPct >= 82
            ? 'Aerobic Base'
            : 'Pyramidal';
    return {
      count: filtered.length,
      totalDistMeters,
      totalLoad,
      lowPct,
      modPct,
      highPct,
      distributionStyle,
    };
  }, [activities, envFilter, totalsPeriod, todayIso, syncedOverviewActivities]);

  const navTabs: Array<{
    id: DeepDiveSectionId;
    label: string;
    mobileLabel: string;
    icon: typeof BarChart3;
  }> = [
    { id: 'SUMMARY', label: 'Overview', mobileLabel: 'Overview', icon: BarChart3 },
    { id: 'TRENDS', label: 'Pace & Fitness', mobileLabel: 'Pace', icon: TrendingUp },
    { id: 'COHORTS', label: 'Cohorts & Ledger', mobileLabel: 'Ledger', icon: Table },
    { id: 'CURVES', label: 'Curves', mobileLabel: 'Curves', icon: LineChart },
  ];

  const renderStrava90dCue = () => {
    if (stravaSyncWindow !== '90d') return null;
    return (
      <div
        data-testid="strava-90d-history-cue"
        className="mr-open-surface mr-mobile-flat-card px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="flex items-center gap-2 text-ap-ink dark:text-ap-chalk">
          <Database className="w-4 h-4 ap-text-brand shrink-0" />
          <span>
            Showing your recent <strong>90-day Strava sync window</strong>. Sync full history or upload a Strava <code>.zip</code> archive anytime in Settings.
          </span>
        </div>
        {onOpenDataSources && (
          <button
            type="button"
            onClick={onOpenDataSources}
            className="min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer whitespace-nowrap"
          >
            Sync Full History
          </button>
        )}
      </div>
    );
  };

  const effectiveOpen = standalone ? true : isOpen;

  return (
    <section
      data-testid={standalone ? 'standalone-progress-view' : 'today-physiology-deep-dive'}
      aria-label="Progress and Physiology Analytics"
      className={
        standalone
          ? 'space-y-2.5 sm:space-y-4'
          : 'mr-open-surface mr-mobile-flat-card p-3.5 sm:p-5 space-y-3 sm:space-y-4'
      }
    >
      <div
        data-testid={standalone ? 'today-physiology-deep-dive' : undefined}
        className={
          standalone
            ? 'px-2 sm:px-1 pt-0.5 sm:pt-1 flex flex-wrap items-center justify-between gap-2 sm:gap-3'
            : 'flex flex-wrap items-center justify-between gap-3'
        }
      >
        {standalone ? (
          !isCompactHeader && (
            <div className="flex items-center gap-3">
              <h1 className="font-sans font-bold tracking-[-0.025em] text-[28px] leading-none text-ap-ink dark:text-ap-chalk shrink-0">
                Progress
              </h1>
              <button
                type="button"
                data-testid="open-hallmarks-drawer-btn"
                onClick={() => setIsHallmarksOpen(true)}
                className="min-h-[30px] px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]"
              >
                <Award className="w-3.5 h-3.5 text-[#1E4D36] dark:text-[#D8FF2A]" />
                <span>Hallmarks</span>
              </button>
              {onOpenBadges && (
                <button
                  type="button"
                  data-testid="progress-open-badges-btn"
                  onClick={onOpenBadges}
                  className="inline-flex min-h-[30px] px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[11px] font-bold items-center gap-1.5 cursor-pointer hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]"
                >
                  <span>Badges</span>
                </button>
              )}
              <button
                type="button"
                data-testid="open-monograph-share-btn"
                onClick={() => setIsShareMonographOpen(true)}
                className="min-h-[30px] px-3.5 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ShareNetwork className="w-3.5 h-3.5" />
                <span>Share Studio</span>
              </button>
            </div>
          )
        ) : (
          <button
            type="button"
            data-testid="today-physiology-deep-dive-toggle"
            aria-expanded={effectiveOpen}
            onClick={() => setOpenPersisted(!isOpen)}
            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-2 text-left cursor-pointer group"
          >
            <span className="font-sans font-semibold tracking-[-0.015em] text-base text-ap-ink dark:text-ap-chalk group-hover:opacity-75 transition-opacity">
              Physiology Deep-Dive
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-muted dark:text-ap-muted-dark">
              <span>{effectiveOpen ? 'Hide' : 'Explore'}</span>
              {effectiveOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </span>
          </button>
        )}

        <div
          data-tour-anchor="progress-lens-switcher"
          className={
            standalone
              ? 'flex items-center justify-between gap-2 w-full sm:w-auto px-2 sm:px-0 border-b border-[#DDD8CC] dark:border-[#2A2F2D] sm:border-b-0'
              : 'flex flex-wrap items-center gap-2 w-full sm:w-auto'
          }
        >
          {/* Desktop pill switcher (also used on non-standalone embedded mobile deep dive) */}
          {(!standalone || !isCompactHeader) && (
            <div
              role="tablist"
              aria-label="Progress sections"
              className={`${standalone ? 'inline-flex' : 'w-full sm:w-auto grid grid-cols-4 sm:inline-flex'} mr-pill-group`}
            >
              {navTabs.map((tab) => {
                const Icon = tab.icon;
                const active = effectiveOpen && activeSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`today-deep-dive-tab-${tab.id.toLowerCase()}`}
                    onClick={() => handleSelectSection(tab.id)}
                    className="mr-pill-btn min-h-[44px] sm:min-h-[32px] !px-2 sm:!px-3"
                  >
                    <Icon className="hidden sm:block w-3.5 h-3.5" weight={active ? 'fill' : 'duotone'} />
                    <span className="sm:hidden">{tab.mobileLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Mobile standalone: single 44px underline tab bar + 2 minimal circular icon buttons */}
          {standalone && isCompactHeader && (
            <div className="flex items-center justify-between gap-1.5 w-full">
              <div role="tablist" aria-label="Progress sections" className="flex items-center gap-1 min-w-0">
                {navTabs.map((tab) => {
                  const active = effectiveOpen && activeSection === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`today-deep-dive-tab-${tab.id.toLowerCase()}`}
                      onClick={() => handleSelectSection(tab.id)}
                      className={`min-h-[44px] min-w-[44px] px-1.5 border-t-0 border-l-0 border-r-0 border-b-2 text-[13px] whitespace-nowrap cursor-pointer transition-colors ${
                        active
                          ? 'border-[#B83A24] text-[#121413] dark:text-[#F6F3EC] font-bold'
                          : 'border-transparent text-[#57544D] dark:text-[#A39E93] font-medium'
                      }`}
                    >
                      {tab.mobileLabel}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onOpenBadges && (
                  <button
                    type="button"
                    data-testid="progress-open-badges-btn"
                    aria-label="Badges"
                    onClick={onOpenBadges}
                    className="w-11 h-11 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
                  >
                    <Award className="w-4 h-4 text-[#1E4D36] dark:text-[#D8FF2A]" />
                  </button>
                )}
                <button
                  type="button"
                  data-testid="open-monograph-share-btn"
                  aria-label="Share Studio"
                  onClick={() => setIsShareMonographOpen(true)}
                  className="w-11 h-11 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
                >
                  <ShareNetwork className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {standalone && <PageGuideTrigger pageId="progress" />}
        </div>
      </div>

      {effectiveOpen && (
        <div className="space-y-4">
          {renderStrava90dCue()}

          {/* VIEW 1: RETROSPECTIVE OVERVIEW */}
          {activeSection === 'SUMMARY' && (
            <div className="space-y-4">
              <Suspense
                fallback={
                  <div className="mr-open-surface p-8 text-center text-xs text-ap-muted animate-pulse">
                    Loading retrospective overview…
                  </div>
                }
              >
                <ProgressSummaryHub
                  activities={activities}
                  wellnessDays={wellnessDays}
                  plannedEvents={plannedEvents}
                  athleteName={athleteProfile.name}
                  distanceUnit={distanceUnit}
                  annualMileageGoals={annualMileageGoals}
                  safeSportHideWeight={Boolean(athleteProfile.safeSportHideWeight)}
                  onSelectActivity={onSelectActivity}
                  onCompareActivities={onCompareActivities}
                  onInspectNinetyDayPeak={(id) => setBlueprintActivityId(id)}
                  onScopedActivitiesChange={handleScopedActivitiesChange}
                />
              </Suspense>

              <div
                data-tour-anchor="progress-race-outlook"
                className="grid grid-cols-1 lg:grid-cols-12 gap-4"
              >
                {showRunningRacePredictor && (
                  <section className="lg:col-span-6 mr-open-surface mr-mobile-flat-card p-3.5 sm:p-5 space-y-3 border-t md:border-t-0 border-[var(--mr-wb-hairline)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
                        <Timer className="w-4 h-4 ap-ink-emerald shrink-0" />
                        <span>Race Time Outlook</span>
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        {racePredictions.thresholdPaceSecsPerKm > 0 && (
                          <span className="text-xs font-medium tabular-nums text-ap-muted dark:text-ap-muted-dark">
                            <span className="md:hidden">
                              Based on recent runs
                            </span>
                            <span className="hidden md:inline">
                              LT2 {formatPace(racePredictions.thresholdPaceSecsPerKm, distanceUnit)}
                              {racePredictions.vo2maxRun > 0 ? ` · VO2max ${racePredictions.vo2maxRun}` : ''}
                            </span>
                          </span>
                        )}
                        {onOpenOfficialRaceModal && (
                          <button
                            type="button"
                            onClick={onOpenOfficialRaceModal}
                            className="min-h-[44px] sm:min-h-[30px] px-3 py-1 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer whitespace-nowrap"
                          >
                            + Log Race
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      data-testid="progress-race-predictors-grid"
                      className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums"
                    >
                      {racePredictions.predictions.map((ev) => (
                        <div key={ev.id} className="rounded-xl bg-[var(--mr-wb-inset)] px-3 py-2.5 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark truncate">
                              {ev.label}
                            </span>
                            {ev.previouslyRun && (
                              <span className="text-xs font-semibold ap-ink-emerald shrink-0">
                                Run
                              </span>
                            )}
                          </div>
                          <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                            {ev.predictedFormatted}
                          </div>
                          <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark leading-snug">
                            {ev.previousBestFormatted
                              ? `All-time best ${ev.previousBestFormatted}`
                              : ev.paceSecsPerKm > 0
                                ? formatPace(ev.paceSecsPerKm, distanceUnit)
                                : 'Recent fitness'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section
                  className={`${
                    showRunningRacePredictor ? 'lg:col-span-6' : 'lg:col-span-12'
                  } mr-open-surface mr-mobile-flat-card p-3.5 sm:p-5 flex flex-col justify-between gap-4 border-t md:border-t-0 border-[var(--mr-wb-hairline)]`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
                        <span className="md:hidden">Easy vs. hard mix</span>
                        <span className="hidden md:inline">
                          {syncedOverviewActivities ? `${syncedOverviewLabel}` : `${currentYear}`} Volume &amp; Intensity Mix ({totalsAndPolarization.distributionStyle})
                        </span>
                      </h2>
                      <div className="mr-pill-group">
                        {(['28d', '90d', 'YTD', 'ALL'] as const).map((p) => (
                          <button
                            key={p}
                            type="button"
                            aria-pressed={!syncedOverviewActivities && totalsPeriod === p}
                            onClick={() => {
                              setSyncedOverviewActivities(null);
                              setSyncedOverviewLabel('');
                              setTotalsPeriod(p);
                            }}
                            className="mr-pill-btn min-h-[44px] sm:min-h-[28px]"
                          >
                            {p === 'ALL' ? 'All' : p}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 tabular-nums">
                      <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3 py-2.5">
                        <div className="text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark">
                          <span className="md:hidden">Easy</span>
                          <span className="hidden md:inline">Low (Z1–Z2)</span>
                        </div>
                        <div className="text-lg font-bold tracking-tight ap-ink-emerald mt-0.5">
                          {totalsAndPolarization.lowPct}%
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3 py-2.5">
                        <div className="text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark">
                          <span className="md:hidden">Steady</span>
                          <span className="hidden md:inline">Tempo (Z3)</span>
                        </div>
                        <div className="text-lg font-bold tracking-tight text-[#D97706] dark:text-[#FBBF24] mt-0.5">
                          {totalsAndPolarization.modPct}%
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3 py-2.5">
                        <div className="text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark">
                          <span className="md:hidden">Hard</span>
                          <span className="hidden md:inline">High (Z4+)</span>
                        </div>
                        <div className="text-lg font-bold tracking-tight ap-text-brand mt-0.5">
                          {totalsAndPolarization.highPct}%
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-1 tabular-nums text-xs">
                      {hasRunningActivities && (
                        <div className="space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="font-medium text-ap-ink dark:text-ap-chalk truncate">
                              {runSummary.year !== currentYear ? `Running (${runSummary.year})` : 'Running YTD'} · {formatDistance(runSummary.combinedTotalMeters, distanceUnit, 1)}
                            </span>
                            <span className="font-semibold ap-ink-emerald whitespace-nowrap shrink-0">
                              <span className="md:hidden">{runSummary.pctOfAnnualTarget}% of goal</span>
                              <span className="hidden md:inline">{runSummary.pctOfAnnualTarget}% of annual target</span>
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[var(--mr-wb-inset)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#10B981]"
                              style={{ width: `${Math.min(100, runSummary.pctOfAnnualTarget)}%` }}
                            />
                          </div>
                        </div>
                      )}
                      {showCyclingVolume && (
                        <div className="space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="font-medium text-ap-ink dark:text-ap-chalk truncate">
                              {bikeSummary.year !== currentYear ? `Cycling (${bikeSummary.year})` : 'Cycling YTD'} · {formatDistance(bikeSummary.combinedTotalMeters, distanceUnit, 1)}
                            </span>
                            <span className="font-semibold text-ap-ink dark:text-ap-chalk whitespace-nowrap shrink-0">
                              <span className="md:hidden">{bikeSummary.pctOfAnnualTarget}% of goal</span>
                              <span className="hidden md:inline">{bikeSummary.pctOfAnnualTarget}% of annual target</span>
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[var(--mr-wb-inset)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#0284C7]"
                              style={{ width: `${Math.min(100, bikeSummary.pctOfAnnualTarget)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[var(--mr-wb-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
                    <span>
                      {totalsAndPolarization.count} sessions ·{' '}
                      {formatDistance(totalsAndPolarization.totalDistMeters, distanceUnit, 1)}
                      <span className="hidden md:inline">
                        {' '}· {totalsAndPolarization.totalLoad.toLocaleString()} TSS
                      </span>
                    </span>
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px]"
                      >
                        Edit zones &amp; targets in Settings
                      </button>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* VIEW 2: PACE & FITNESS (WAVE 2 + PMC — ATELIER BENTO GRID) */}
          {activeSection === 'TRENDS' && (
            <div className="space-y-4">
              {/* Row 1 (Hero): Full-feature Fitness, Fatigue & Freshness (PMC + Load Bars + Form + Ramp) */}
              <div data-tour-anchor="progress-pmc-trends">
                <ProgressFitnessPmcPanel
                  wellnessDays={wellnessDays}
                  plannedEvents={plannedEvents}
                  activities={activities}
                  athleteProfile={athleteProfile}
                  distanceUnit={distanceUnit}
                  onSelectActivity={onSelectActivity}
                  onOpenCoachWithPrompt={onOpenCoachWithPrompt}
                />
              </div>

              {/* Row 2 (Full-width): Normalized Dual-Lens Progression */}
              <Suspense
                fallback={
                  <div className="p-6 text-center text-xs font-mono text-ap-muted">
                    Loading Dual-Lens Pace Progression…
                  </div>
                }
              >
                <div className="mr-open-surface mr-mobile-flat-card rounded-xl border border-[#DDD8CC] dark:border-[#2A2F2D] bg-[#FDFCF9] dark:bg-[#171A18] p-3.5 sm:p-5">
                  <DualLensPaceProgressionPanel
                    activities={activities}
                    athleteProfile={athleteProfile}
                    targetGoals={targetGoals}
                    distanceUnit={distanceUnit}
                    onInspectNinetyDayPeak={(id) => setBlueprintActivityId(id)}
                  />
                </div>
              </Suspense>

              {isMobileViewport && (
                <button
                  type="button"
                  aria-expanded={paceDeepOpen}
                  data-testid="progress-pace-explore-deeper-btn"
                  onClick={() => setPaceDeepOpen((v) => !v)}
                  className="w-full min-h-[48px] px-4 py-3 border-y border-[#DDD8CC] dark:border-[#2A2F2D] flex items-center justify-between gap-2 text-left text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
                >
                  <span>
                    {paceDeepOpen ? 'Hide deeper labs' : 'Explore deeper · Bands, gear, age-graded & trends'}
                  </span>
                  {paceDeepOpen ? (
                    <ChevronUp className="w-4 h-4 shrink-0 text-[#57544D] dark:text-[#A39E93]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0 text-[#57544D] dark:text-[#A39E93]" />
                  )}
                </button>
              )}

              {(!isMobileViewport || paceDeepOpen) && (
                <Suspense fallback={null}>
                  {/* Row 3 (50/50 Bento): Training Bands | Footwear Efficiency + Manage Gear */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                    <div className="lg:col-span-6 mr-open-surface mr-mobile-flat-card rounded-xl border border-[#DDD8CC] dark:border-[#2A2F2D] bg-[#FDFCF9] dark:bg-[#171A18] p-3.5 sm:p-5">
                      <HistoricalTrainingBandsChart
                        activities={activities}
                        athleteProfile={athleteProfile}
                        distanceUnit={distanceUnit}
                        inBentoCard
                      />
                    </div>
                    <div className="lg:col-span-6 mr-open-surface mr-mobile-flat-card rounded-xl border border-[#DDD8CC] dark:border-[#2A2F2D] bg-[#FDFCF9] dark:bg-[#171A18] p-3.5 sm:p-5">
                      <BiomechanicsAndGearTrendsPanel
                        activities={activities}
                        gearItems={gearItems}
                        athleteName={athleteProfile.name || 'Athlete'}
                        primarySport={athleteProfile?.primarySport}
                        distanceUnit={distanceUnit}
                        onSaveGearItems={onSaveGearItems}
                        inBentoCard
                      />
                    </div>
                  </div>

                  {/* Row 4 (50/50 Bento): Age-Graded & Peer Standing | 5-Axis Track Progression */}
                  {(() => {
                    const showTrackCalibration =
                      athleteProfile?.primarySport !== 'Cycling' || hasRunningActivities;
                    return (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                        <div
                          className={`${
                            showTrackCalibration ? 'lg:col-span-6' : 'lg:col-span-12'
                          } mr-open-surface mr-mobile-flat-card rounded-xl border border-[#DDD8CC] dark:border-[#2A2F2D] bg-[#FDFCF9] dark:bg-[#171A18] p-3.5 sm:p-5`}
                        >
                          <WmaAndPeerStandingPanel
                            activities={activities}
                            athleteProfile={athleteProfile}
                            prRows={computeCareerPrDepthMatrix(
                              activities.filter((a) => a.sportCategory === 'Running'),
                              { distanceUnit }
                            )}
                            inBentoCard
                            onOpenShareStudio={() => {
                              setShareInitialTab('STORY_DECK');
                              setIsShareMonographOpen(true);
                            }}
                            onOpenAthleteHandle={(handle) => {
                              window.location.assign(`/athlete/${encodeURIComponent(handle)}`);
                            }}
                          />
                        </div>
                        {showTrackCalibration && (
                          <div className="lg:col-span-6 h-full">
                            <TrackProgressionAndCalibrationPanel
                              activities={activities}
                              wellnessDays={wellnessDays}
                              athleteProfile={athleteProfile}
                              distanceUnit={distanceUnit}
                              onApplyPosteriorCalibration={async (updatedPaceSecsKm, vdotAer) => {
                                const updated = buildCompleteAthleteProfile(
                                  {
                                    ...athleteProfile,
                                    thresholdPaceSecsPerKm: Math.round(updatedPaceSecsKm),
                                    vo2MaxRunning: Math.round(vdotAer),
                                    source: 'CUSTOM_OVERRIDE',
                                    lastSyncedAt: new Date().toISOString(),
                                  },
                                  wellnessDays[0] || undefined
                                );
                                await onSaveProfileOverride(updated);
                              }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Row 5: Same-Race Pack & Long-Term Physio Trends */}
                  <div className="mr-open-surface mr-mobile-flat-card rounded-xl border border-[#DDD8CC] dark:border-[#2A2F2D] bg-[#FDFCF9] dark:bg-[#171A18] p-3.5 sm:p-5">
                    <SameRacePackPanel
                      activities={activities}
                      distanceUnit={distanceUnit}
                      onUpdateActivityQuickLog={onUpdateActivityQuickLog}
                    />
                  </div>
                  <PhysiologicalTrendsView
                    activities={activities}
                    wellnessDays={wellnessDays}
                    athleteWeightKg={athleteWeightKg}
                    primarySport={athleteProfile?.primarySport}
                    safeSportHideWeight={Boolean(athleteProfile?.safeSportHideWeight)}
                    annualMileageGoals={annualMileageGoals}
                    onSelectActivity={onSelectActivity}
                    distanceUnit={distanceUnit}
                    onOpenCoachWithPrompt={onOpenCoachWithPrompt}
                  />
                </Suspense>
              )}
            </div>
          )}

          {/* VIEW 3: COHORTS & CAREER LEDGER (WAVE 3) */}
          {activeSection === 'COHORTS' && (
            <Suspense
              fallback={
                <div className="p-6 text-center text-xs font-mono text-ap-muted">
                  Loading cohorts &amp; career ledger…
                </div>
              }
            >
              <RetrospectiveCohortsAndLedgerView
                activities={activities}
                distanceUnit={distanceUnit}
                onSelectActivity={onSelectActivity}
                onCompareActivities={onCompareActivities}
              />
            </Suspense>
          )}

          {/* VIEW 4: CURVES & LAB */}
          {activeSection === 'CURVES' && (
            <div className="space-y-4">
              <div data-tour-anchor="progress-duration-curves">
                <PhysiologyView
                  curves={INITIAL_POWER_PACE_CURVES}
                  benchmarkSegments={benchmarkSegments}
                  activities={activities}
                  wellnessDays={wellnessDays}
                  envFilter={envFilter}
                  distanceUnit={distanceUnit}
                  athleteWeightKg={athleteWeightKg}
                  athleteProfile={athleteProfile}
                  onScanMoreSegments={onScanMoreSegments}
                  isScanningSegments={isScanningSegments}
                  onSelectActivity={onSelectActivity}
                  onOpenActivitiesSegments={onOpenActivitiesSegments}
                  onOpenCoachWithPrompt={onOpenCoachWithPrompt}
                />
              </div>

              {isMobileViewport && (
                <button
                  type="button"
                  aria-expanded={curvesLabOpen}
                  data-testid="progress-curves-lab-tools-btn"
                  onClick={() => setCurvesLabOpen((v) => !v)}
                  className="w-full min-h-[48px] px-4 py-3 border-y border-[#DDD8CC] dark:border-[#2A2F2D] flex items-center justify-between gap-2 text-left text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
                >
                  <span>{curvesLabOpen ? 'Hide custom chart' : 'Lab tools · Custom chart'}</span>
                  {curvesLabOpen ? (
                    <ChevronUp className="w-4 h-4 shrink-0 text-[#57544D] dark:text-[#A39E93]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 shrink-0 text-[#57544D] dark:text-[#A39E93]" />
                  )}
                </button>
              )}

              {(!isMobileViewport || curvesLabOpen) && (
                <CustomChartsView
                  activities={activities}
                  wellnessDays={wellnessDays}
                  distanceUnit={distanceUnit}
                  safeSportHideWeight={Boolean(athleteProfile?.safeSportHideWeight)}
                  onOpenCoachWithPrompt={onOpenCoachWithPrompt}
                />
              )}
            </div>
          )}
        </div>
      )}

      {blueprintActivityId && (
        <Suspense fallback={null}>
          <NinetyDayPeakBlueprintDrawer
            targetActivityId={blueprintActivityId}
            activities={activities}
            distanceUnit={distanceUnit}
            onClose={() => setBlueprintActivityId(null)}
            onSelectActivity={onSelectActivity}
          />
        </Suspense>
      )}

      {isHallmarksOpen && (
        <Suspense fallback={null}>
          <MonographHallmarksDrawer
            isOpen={isHallmarksOpen}
            onClose={() => setIsHallmarksOpen(false)}
            activities={activities}
            distanceUnit={distanceUnit}
            gearItems={gearItems}
            athleteProfile={athleteProfile}
            onOpenBadges={onOpenBadges}
          />
        </Suspense>
      )}

      {isShareMonographOpen && shareSummary && (
        <Suspense fallback={null}>
          <MonographShareModal
            isOpen={isShareMonographOpen}
            onClose={() => {
              setIsShareMonographOpen(false);
              setShareInitialTab(undefined);
            }}
            initialTab={shareInitialTab}
            activities={activities}
            scopedActivities={syncedOverviewActivities || undefined}
            scopeLabel={syncedOverviewLabel || undefined}
            plannedEvents={plannedEvents}
            athleteProfile={athleteProfile}
            distanceUnit={distanceUnit}
            prRows={shareSummary.prRows}
            activeWeeklyStreak={shareSummary.activeWeeklyStreak}
            avgGapLabel={shareSummary.avgGapLabel}
            editionLabel={`${currentYear} EDITION`}
            totalDistanceMeters={shareSummary.totalDistanceMeters}
            runCount={shareSummary.runCount}
            elevGainMeters={shareSummary.elevGainMeters}
          />
        </Suspense>
      )}
    </section>
  );
};

export const TodayPhysiologyDeepDive = React.memo(TodayPhysiologyDeepDiveInner);
