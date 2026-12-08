import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Database,
  LineChart,
  Timer,
  TrendingUp,
} from './icons/PhosphorIcons';
import type {
  AnnualMileageGoal,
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
import { lazyWithRetry } from '../utils/lazyWithRetry';
import {
  computeAnnualMileageSummary,
  formatDistance,
  formatDuration,
  formatPace,
} from '../utils/formatters';
import { getLocalDateIso } from '../physiology/stravaLoadCalibration';

const ProgressSummaryHub = lazyWithRetry(
  () => import('./trends/ProgressSummaryHub').then((m) => ({ default: m.ProgressSummaryHub })),
  { chunkKey: 'ProgressSummaryHub', restoreTab: 'trends' }
);

export type DeepDiveSectionId = 'SUMMARY' | 'TRENDS' | 'CURVES';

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
  isScanningSegments: boolean;
  stravaSyncWindow?: StravaSyncWindow;
  initialOpen?: boolean;
  initialSection?: DeepDiveSectionId;
  standalone?: boolean;
  onScanMoreSegments: () => Promise<void>;
  onSelectActivity: (act: UnifiedActivity) => void;
  onOpenActivitiesSegments: () => void;
  onOpenCoachWithPrompt: (prompt: string) => void;
  onUpdateAnnualMileageGoal: (sport: 'Running' | 'Cycling' | 'Swimming', targetMeters: number) => void;
  onSaveProfileOverride: (updated: AthleteProfile) => Promise<void>;
  onOpenOfficialRaceModal?: () => void;
  onOpenDataSources?: () => void;
  onOpenSettings?: () => void;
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
  isScanningSegments,
  stravaSyncWindow,
  initialOpen = false,
  initialSection = 'SUMMARY',
  standalone = false,
  onScanMoreSegments,
  onSelectActivity,
  onOpenActivitiesSegments,
  onOpenCoachWithPrompt,
  onOpenOfficialRaceModal,
  onOpenDataSources,
  onOpenSettings,
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(() => {
    if (initialOpen) return true;
    try {
      return window.localStorage.getItem('thresh_today_deep_dive_open') === '1';
    } catch {
      return false;
    }
  });
  const resolveHashSection = (): DeepDiveSectionId | null => {
    if (typeof window === 'undefined') return null;
    const h = window.location.hash.replace(/^#/, '').split('?')[0].trim().toLowerCase();
    if (h === 'trends') return 'TRENDS';
    if (h === 'curves' || h === 'charts') return 'CURVES';
    try {
      const stored = sessionStorage.getItem('thresh_progress_subview');
      if (stored === 'SUMMARY' || stored === 'TRENDS' || stored === 'CURVES') {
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
      if (detail === 'SUMMARY' || detail === 'TRENDS' || detail === 'CURVES') {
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

  const runSummary = useMemo(
    () => computeAnnualMileageSummary('Running', runGoal.targetDistanceMeters, activities, envFilter),
    [runGoal.targetDistanceMeters, activities, envFilter]
  );
  const bikeSummary = useMemo(
    () => computeAnnualMileageSummary('Cycling', bikeGoal.targetDistanceMeters, activities, envFilter),
    [bikeGoal.targetDistanceMeters, activities, envFilter]
  );

  const racePredictions = useMemo(() => {
    const latestW = [...wellnessDays].reverse().find((w) => (w.vo2MaxRunning || 0) > 0);
    const vo2maxRun = athleteProfile.vo2MaxRunning || latestW?.vo2MaxRunning || 0;
    const thresholdPaceSecsPerKm =
      athleteProfile.thresholdPaceSecsPerKm &&
      athleteProfile.thresholdPaceSecsPerKm >= 130 &&
      athleteProfile.thresholdPaceSecsPerKm <= 600
        ? athleteProfile.thresholdPaceSecsPerKm
        : 0;

    const events = [
      { label: '800m', meters: 800, factor: 0.775 },
      { label: '1500m', meters: 1500, factor: 0.86 },
      { label: '1 Mile', meters: 1609.34, factor: 0.875 },
      { label: '3000m', meters: 3000, factor: 0.915 },
      { label: '5K', meters: 5000, factor: 0.952 },
      { label: '10K', meters: 10000, factor: 0.995 },
      { label: 'Half Marathon', meters: 21097.5, factor: 1.045 },
      { label: 'Marathon', meters: 42195, factor: 1.105 },
    ].map((d) => {
      const paceSecsPerKm =
        thresholdPaceSecsPerKm > 0 ? Math.round(thresholdPaceSecsPerKm * d.factor) : 0;
      const totalSecs =
        paceSecsPerKm > 0 ? Math.round((d.meters / 1000) * paceSecsPerKm) : 0;
      return { label: d.label, paceSecsPerKm, totalSecs };
    });

    return { vo2maxRun, thresholdPaceSecsPerKm, events };
  }, [wellnessDays, athleteProfile]);

  const totalsAndPolarization = useMemo(() => {
    const latestDate =
      activities.length > 0 ? activities[0].startDateLocal.slice(0, 10) : todayIso;
    const latestMs = new Date(`${latestDate}T23:59:59Z`).getTime();
    const filtered = activities.filter((act) => {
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
  }, [activities, envFilter, totalsPeriod, todayIso]);

  const navTabs: Array<{
    id: DeepDiveSectionId;
    label: string;
    mobileLabel: string;
    icon: typeof BarChart3;
  }> = [
    { id: 'SUMMARY', label: 'Summary & Consistency', mobileLabel: 'Summary', icon: BarChart3 },
    { id: 'TRENDS', label: 'Fitness & Trends', mobileLabel: 'Fitness & Trends', icon: TrendingUp },
    { id: 'CURVES', label: 'Curves & Lab', mobileLabel: 'Curves & Lab', icon: LineChart },
  ];

  const renderStrava90dCue = () => {
    if (stravaSyncWindow !== '90d') return null;
    return (
      <div
        data-testid="strava-90d-history-cue"
        className="mr-open-surface px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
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
      className={standalone ? 'space-y-4' : 'mr-open-surface p-4 sm:p-5 space-y-4'}
    >
      <div
        data-testid={standalone ? 'today-physiology-deep-dive' : undefined}
        className={
          standalone
            ? 'px-1 pt-1 flex flex-wrap items-center justify-between gap-3'
            : 'flex flex-wrap items-center justify-between gap-3'
        }
      >
        {standalone ? (
          <h1 className="font-sans font-bold tracking-[-0.025em] text-2xl sm:text-[28px] leading-none text-ap-ink dark:text-ap-chalk">
            Progress
          </h1>
        ) : (
          <button
            type="button"
            data-testid="today-physiology-deep-dive-toggle"
            aria-expanded={effectiveOpen}
            onClick={() => setOpenPersisted(!isOpen)}
            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-2 text-left cursor-pointer group"
          >
            <span className="font-sans font-semibold tracking-[-0.015em] text-base text-ap-ink dark:text-ap-chalk group-hover:underline">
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
          className="flex flex-wrap items-center gap-2 w-full sm:w-auto"
        >
          <div
            role="tablist"
            aria-label="Progress sections"
            className="mr-pill-group w-full sm:w-auto grid grid-cols-3 sm:inline-flex"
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
                  className="mr-pill-btn min-h-[44px] sm:min-h-[32px] !px-2 sm:!px-3.5"
                >
                  <Icon className="hidden sm:block w-3.5 h-3.5" weight={active ? 'fill' : 'duotone'} />
                  <span className="sm:hidden">{tab.mobileLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
          {standalone && <PageGuideTrigger pageId="progress" />}
        </div>
      </div>

      {effectiveOpen && (
        <div className="space-y-4">
          {renderStrava90dCue()}

          {/* VIEW 1: SUMMARY & CONSISTENCY */}
          {activeSection === 'SUMMARY' && (
            <div className="space-y-4">
              <Suspense
                fallback={
                  <div className="mr-open-surface p-8 text-center text-xs text-ap-muted animate-pulse">
                    Loading training summary &amp; consistency…
                  </div>
                }
              >
                <ProgressSummaryHub
                  activities={activities}
                  distanceUnit={distanceUnit}
                  annualMileageGoals={annualMileageGoals}
                  safeSportHideWeight={Boolean(athleteProfile.safeSportHideWeight)}
                  onSelectActivity={onSelectActivity}
                />
              </Suspense>

              <div
                data-tour-anchor="progress-race-outlook"
                className="grid grid-cols-1 lg:grid-cols-12 gap-4"
              >
                {showRunningRacePredictor && (
                  <section className="lg:col-span-6 mr-open-surface p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
                        <Timer className="w-4 h-4 ap-ink-emerald" />
                        <span>Race Time Outlook</span>
                      </h2>
                      <div className="flex items-center gap-2">
                        {racePredictions.thresholdPaceSecsPerKm > 0 && (
                          <span className="text-xs font-medium tabular-nums text-ap-muted dark:text-ap-muted-dark">
                            LT2 {formatPace(racePredictions.thresholdPaceSecsPerKm, distanceUnit)}
                            {racePredictions.vo2maxRun > 0 ? ` · VO2max ${racePredictions.vo2maxRun}` : ''}
                          </span>
                        )}
                        {onOpenOfficialRaceModal && (
                          <button
                            type="button"
                            onClick={onOpenOfficialRaceModal}
                            className="min-h-[44px] sm:min-h-[30px] px-3 py-1 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
                          >
                            + Log Race
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                      {racePredictions.events.map((ev) => (
                        <div key={ev.label} className="rounded-xl bg-[var(--mr-wb-inset)] px-3 py-2.5">
                          <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                            {ev.label}
                          </div>
                          <div className="text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5">
                            {ev.totalSecs > 0 ? formatDuration(ev.totalSecs) : '—'}
                          </div>
                          <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                            {ev.paceSecsPerKm > 0 ? formatPace(ev.paceSecsPerKm, distanceUnit) : '—'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section
                  className={`${
                    showRunningRacePredictor ? 'lg:col-span-6' : 'lg:col-span-12'
                  } mr-open-surface p-5 flex flex-col justify-between gap-4`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
                        {currentYear} Volume &amp; Intensity Mix ({totalsAndPolarization.distributionStyle})
                      </h2>
                      <div className="mr-pill-group">
                        {(['28d', '90d', 'YTD', 'ALL'] as const).map((p) => (
                          <button
                            key={p}
                            type="button"
                            aria-pressed={totalsPeriod === p}
                            onClick={() => setTotalsPeriod(p)}
                            className="mr-pill-btn min-h-[44px] sm:min-h-[28px]"
                          >
                            {p === 'ALL' ? 'All' : p}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 tabular-nums">
                      <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3 py-2.5">
                        <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Low (Z1–Z2)</div>
                        <div className="text-lg font-bold tracking-tight ap-ink-emerald mt-0.5">
                          {totalsAndPolarization.lowPct}%
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3 py-2.5">
                        <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Tempo (Z3)</div>
                        <div className="text-lg font-bold tracking-tight text-[#D97706] dark:text-[#FBBF24] mt-0.5">
                          {totalsAndPolarization.modPct}%
                        </div>
                      </div>
                      <div className="rounded-xl bg-[var(--mr-wb-inset)] px-3 py-2.5">
                        <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">High (Z4+)</div>
                        <div className="text-lg font-bold tracking-tight ap-text-brand mt-0.5">
                          {totalsAndPolarization.highPct}%
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-1 tabular-nums text-xs">
                      {hasRunningActivities && (
                        <div className="space-y-1">
                          <div className="flex justify-between">
                            <span className="font-medium text-ap-ink dark:text-ap-chalk">
                              Running YTD · {formatDistance(runSummary.combinedTotalMeters, distanceUnit, 1)}
                            </span>
                            <span className="font-semibold ap-ink-emerald">
                              {runSummary.pctOfAnnualTarget}% of annual target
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
                          <div className="flex justify-between">
                            <span className="font-medium text-ap-ink dark:text-ap-chalk">
                              Cycling YTD · {formatDistance(bikeSummary.combinedTotalMeters, distanceUnit, 1)}
                            </span>
                            <span className="font-semibold text-ap-ink dark:text-ap-chalk">
                              {bikeSummary.pctOfAnnualTarget}% of annual target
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

                  <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
                    <span>
                      {totalsAndPolarization.count} sessions ·{' '}
                      {formatDistance(totalsAndPolarization.totalDistMeters, distanceUnit, 1)} ·{' '}
                      {totalsAndPolarization.totalLoad.toLocaleString()} TSS
                    </span>
                    {onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="font-medium text-ap-ink dark:text-ap-chalk hover:underline cursor-pointer"
                      >
                        Edit zones &amp; targets in Settings →
                      </button>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* VIEW 2: FITNESS & TRENDS */}
          {activeSection === 'TRENDS' && (
            <div className="space-y-4">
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
            </div>
          )}

          {/* VIEW 3: CURVES & LAB */}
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

              <CustomChartsView
                activities={activities}
                wellnessDays={wellnessDays}
                distanceUnit={distanceUnit}
                safeSportHideWeight={Boolean(athleteProfile?.safeSportHideWeight)}
                onOpenCoachWithPrompt={onOpenCoachWithPrompt}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export const TodayPhysiologyDeepDive = React.memo(TodayPhysiologyDeepDiveInner);
