import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bike,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Footprints,
  HeartPulse,
  MapPin,
  Moon,
  Sliders,
  Sparkles,
  Sun,
  Timer,
  TrendingUp,
  Zap,
} from './icons/PhosphorIcons';
import { formatHumanReadableStepLine } from '../utils/workoutParser';
import { formatDistance, formatDuration } from '../utils/formatters';
import {
  formatOneHzHint,
  formatOptimalTunnelLabel,
  formatSystemBucketLabel,
  formatVerdictLabel,
} from '../utils/plainLanguage';
import { TodayConditionsPacingStrip } from './today/TodayConditionsPacingStrip';
import { QuickRunLoggerCard } from './QuickRunLoggerCard';
import {
  inferTrackWorkoutSpecFromPlannedEvent,
  stageWorkoutInTracksideStopwatch,
} from '../hooks/useTracksideStopwatch';
import {
  BracketedIntervalTape,
  VitalsCorridorBulletRow,
} from './charts/MicroGraphics';
import type {
  AthleteGearItem,
  AthleteProfile,
  DistanceUnit,
  OrthopedicLoadSummary,
  PlannedWorkoutCompliance,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  SportCategory,
  StudentAthleteGuardrailResult,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import { ChartInfoTooltip } from './ChartInfoTooltip';
import { EveningCloseoutCard } from './today/EveningCloseoutCard';
import { HeroPostSessionReceiptView } from './today/HeroPostSessionReceiptView';
import type { WatchlessCompletionInput } from './AthleteSessionCheckInCard';
import {
  findMorningContinuityFromLastNight,
  resolveCircadianHeroMode,
  type CircadianHeroMode,
} from '../physiology/eveningHabitEngine';
import {
  formatPracticeTime12h,
  formatSessionLogisticsLine,
  sortPlannedEventsChronologically,
} from '../utils/workoutScheduleUtils';
import type { SafetySwapEventInput } from '../physiology/sessionCheckInAndDigestEngine';
import {
  evaluateRollingTrainingProductivity,
  evaluateSessionImpactReceipt,
  getLocalDateIso,
  type LoadFocusBucketSummary,
} from '../physiology/trainingProductivityEngine';

export type { CircadianHeroMode };

interface CircadianFirstTouchHeroProps {
  wellnessDays: UnifiedWellnessDay[];
  activities: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
  athleteProfile?: AthleteProfile | null;
  gearItems?: AthleteGearItem[];
  distanceUnit: DistanceUnit;
  plainLanguageMode?: boolean;
  onTogglePlainLanguage?: () => void;
  todayCompliance?: PlannedWorkoutCompliance | null;
  orthopedicSummary?: OrthopedicLoadSummary | null;
  studentGuardrail?: StudentAthleteGuardrailResult | null;
  isWorkbenchExpanded: boolean;
  onToggleWorkbench: () => void;
  rxSport?: 'Cycling' | 'Running';
  onRxSportChange?: (sport: 'Cycling' | 'Running') => void;
  mode?: CircadianHeroMode;
  onModeChange?: (mode: CircadianHeroMode) => void;
  sessionCheckIns?: SessionCheckInRecord[];
  onRecordSessionCheckIn?: (
    input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>,
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
  onLogWatchlessCompletion?: (input: WatchlessCompletionInput) => Promise<void> | void;
  isDuskMode?: boolean;
  onToggleDuskMode?: () => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onSyncMorphedToCalendar?: (eventInput: {
    date: string;
    name: string;
    sportCategory: SportCategory;
    environmentPreference: 'OUTDOOR' | 'INDOOR' | 'FLEXIBLE';
    plannedDurationSecs: number;
    plannedLoad: number;
    workoutSyntax: string;
    description: string;
    replaceExistingDate?: boolean;
  }) => Promise<void>;
  onOpenAthleteProfileModal?: () => void;
  onOpenDataSources?: () => void;
  onOpenCoachWithPrompt?: (prompt: string) => void;
  onQuickLogRun?: (activity: UnifiedActivity) => void;
  onOpenTracksideStopwatch?: () => void;
}

const TONE_BADGE_CLASSES = {
  prime: 'ap-status-prime',
  info: 'ap-status-info',
  caution: 'ap-status-caution',
  strained: 'ap-status-strained',
} as const;
const toneBadgeClass = (tone: keyof typeof TONE_BADGE_CLASSES): string => TONE_BADGE_CLASSES[tone];

const LoadFocusGaugeRow: React.FC<{
  bucket: LoadFocusBucketSummary;
  plainLanguageMode?: boolean;
}> = ({ bucket, plainLanguageMode = false }) => {
  const clampedPct = Math.min(100, Math.max(0, bucket.sharePct));

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-2xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: bucket.colorHex }}
          />
          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
            {formatSystemBucketLabel(bucket.key, plainLanguageMode)}
          </span>
          <span className="text-2xs font-mono text-slate-600 dark:text-slate-400 hidden sm:inline">
            {bucket.zoneSubtitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 font-mono tabular-nums shrink-0">
          <span className="font-bold text-slate-900 dark:text-white">
            {bucket.loadPts}
          </span>
          <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
            ({bucket.sharePct}%)
          </span>
          {bucket.status === 'OPTIMAL' ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <Check className="w-3 h-3 shrink-0" weight="bold" />
              <span>Target</span>
            </span>
          ) : bucket.status === 'SHORTFALL' ? (
            <span className="px-1.5 py-0.5 rounded text-2xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
              {bucket.deltaPtsToTarget} pts
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded text-2xs font-bold bg-orange-500/15 text-orange-700 dark:text-orange-300">
              +{bucket.deltaPtsToTarget} pts
            </span>
          )}
        </div>
      </div>

      {/* Horizontal Gauge Track with Garmin-style Dashed Optimal Target Box */}
      <div className="relative h-2.5 rounded-full bg-slate-200/80 dark:bg-slate-800/90 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${Math.max(clampedPct > 0 ? 3 : 0, clampedPct)}%`,
            backgroundColor: bucket.colorHex,
          }}
        />
        {/* Dashed Target Corridor Overlay */}
        <div
          className="absolute top-0 bottom-0 border-x-2 border-dashed border-slate-700/70 dark:border-white/75 bg-slate-900/[0.06] dark:bg-white/[0.09] pointer-events-none"
          style={{
            left: `${bucket.targetMinPct}%`,
            width: `${Math.max(4, bucket.targetMaxPct - bucket.targetMinPct)}%`,
          }}
          title={`Optimal Target Zone: ${bucket.targetMinPct}%–${bucket.targetMaxPct}% (${bucket.targetMinPts}–${bucket.targetMaxPts} pts)`}
        />
      </div>
    </div>
  );
};

const ReadinessMetricCell: React.FC<{
  label: React.ReactNode;
  subLabel: React.ReactNode;
  value: React.ReactNode;
  bullet?: React.ReactNode;
  className?: string;
  truncateValue?: boolean;
}> = ({ label, subLabel, value, bullet, className = '', truncateValue = false }) => (
  <div
    className={`p-2 lg:p-0 lg:py-2 rounded-lg lg:rounded-none bg-slate-100/50 dark:bg-white/5 lg:bg-transparent lg:dark:bg-transparent ${className}`}
  >
    <div className="flex items-center justify-between text-2xs font-sans text-ap-muted dark:text-ap-muted-dark">
      {label}
      <span className="text-2xs opacity-85">{subLabel}</span>
    </div>
    <div
      className={`mt-0.5 ${
        bullet ? 'flex items-center justify-between gap-2 ' : ''
      }text-xs sm:text-sm font-bold text-ap-ink dark:text-white${truncateValue ? ' truncate' : ''}`}
    >
      <span>{value}</span>
      {bullet}
    </div>
  </div>
);

export const CircadianFirstTouchHero: React.FC<CircadianFirstTouchHeroProps> = ({
  wellnessDays,
  activities,
  plannedEvents,
  athleteProfile,
  gearItems = [],
  distanceUnit,
  plainLanguageMode = false,
  onTogglePlainLanguage,
  todayCompliance,
  orthopedicSummary = null,
  studentGuardrail = null,
  isWorkbenchExpanded,
  onToggleWorkbench,
  rxSport: controlledRxSport,
  onRxSportChange,
  mode: controlledMode,
  onModeChange,
  sessionCheckIns = [],
  onRecordSessionCheckIn,
  onLogWatchlessCompletion,
  isDuskMode = false,
  onToggleDuskMode,
  onSelectActivity,
  onSyncMorphedToCalendar,
  onOpenAthleteProfileModal,
  onOpenDataSources,
  onOpenCoachWithPrompt,
  onQuickLogRun,
  onOpenTracksideStopwatch,
}) => {
  const todayIso = useMemo(() => getLocalDateIso(), []);

  const hasCompletedToday = useMemo(
    () =>
      activities.some((a) => (a.startDateLocal || '').slice(0, 10) === todayIso),
    [activities, todayIso]
  );

  const latestCompletedActivity = useMemo(() => {
    if (hasCompletedToday || activities.length === 0) return null;
    return (
      [...activities].sort((a, b) =>
        (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
      )[0] || null
    );
  }, [hasCompletedToday, activities]);

  const [internalMode, setInternalMode] = useState<CircadianHeroMode>(() =>
    resolveCircadianHeroMode({ hasCompletedToday })
  );
  const mode = controlledMode ?? internalMode;
  const setMode = (next: CircadianHeroMode) => {
    setInternalMode(next);
    onModeChange?.(next);
  };

  // Auto-flip into Post-Session Receipt as soon as a workout syncs for today (without overriding explicit Tonight mode)
  useEffect(() => {
    if (controlledMode) return;
    setInternalMode((prev) => {
      if (hasCompletedToday) return prev === 'MORNING' ? 'POST_SESSION' : prev;
      return prev === 'POST_SESSION' ? resolveCircadianHeroMode({ hasCompletedToday: false }) : prev;
    });
  }, [hasCompletedToday, controlledMode]);

  const lastNightContinuity = useMemo(
    () => findMorningContinuityFromLastNight(sessionCheckIns, todayIso),
    [sessionCheckIns, todayIso]
  );

  const productivity = useMemo(
    () =>
      evaluateRollingTrainingProductivity({
        activities,
        wellnessDays,
        athleteProfile,
        asOfDateIso: todayIso,
        distanceUnit,
      }),
    [activities, wellnessDays, athleteProfile, todayIso, distanceUnit]
  );

  const sessionReceipt = useMemo(
    () =>
      evaluateSessionImpactReceipt({
        activities,
        wellnessDays,
        athleteProfile,
        todayIso,
        distanceUnit,
      }),
    [activities, wellnessDays, athleteProfile, todayIso, distanceUnit]
  );

  const inferredDefaultSport = useMemo<'Cycling' | 'Running'>(() => {
    const todayPlanned = plannedEvents.find(
      (ev) =>
        (ev.date || '').slice(0, 10) === todayIso &&
        (ev.sportCategory === 'Running' || ev.sportCategory === 'Cycling')
    );
    if (todayPlanned?.sportCategory === 'Running' || todayPlanned?.sportCategory === 'Cycling') {
      return todayPlanned.sportCategory;
    }
    if (athleteProfile?.primarySport === 'Running') return 'Running';
    if (athleteProfile?.primarySport === 'Cycling') return 'Cycling';
    return productivity.efPrimarySport === 'Running' ? 'Running' : 'Cycling';
  }, [plannedEvents, todayIso, athleteProfile?.primarySport, productivity.efPrimarySport]);

  const [internalRxSport, setInternalRxSport] = useState<'Cycling' | 'Running'>(
    inferredDefaultSport
  );
  const [hasManualSportOverride, setHasManualSportOverride] = useState<boolean>(false);

  useEffect(() => {
    if (!hasManualSportOverride && controlledRxSport === undefined) {
      setInternalRxSport(inferredDefaultSport);
    }
  }, [inferredDefaultSport, hasManualSportOverride, controlledRxSport]);

  const rxSport = controlledRxSport ?? internalRxSport;
  const handleSelectRxSport = (nextSport: 'Cycling' | 'Running') => {
    setHasManualSportOverride(true);
    if (onRxSportChange) {
      onRxSportChange(nextSport);
    } else {
      setInternalRxSport(nextSport);
    }
  };
  const [isSavingRx, setIsSavingRx] = useState<boolean>(false);
  const [rxToast, setRxToast] = useState<string | null>(null);
  const [selectedTodayIdx, setSelectedTodayIdx] = useState<number>(0);
  const [showAllWorkoutSteps, setShowAllWorkoutSteps] = useState<boolean>(false);
  const [showEasyAltDrawer, setShowEasyAltDrawer] = useState<boolean>(false);
  const [guardrailPreviewMode, setGuardrailPreviewMode] = useState<'SCHEDULED' | 'SWAP'>('SCHEDULED');
  const [isExportingFit, setIsExportingFit] = useState<boolean>(false);

  const todayScheduledList = useMemo(
    () =>
      sortPlannedEventsChronologically(
        plannedEvents.filter((ev) => (ev.date || '').slice(0, 10) === todayIso)
      ),
    [plannedEvents, todayIso]
  );

  const todayScheduled = useMemo(() => {
    if (todayScheduledList.length === 0) return null;
    if (selectedTodayIdx > 0 && selectedTodayIdx < todayScheduledList.length) {
      return todayScheduledList[selectedTodayIdx];
    }
    const sportMatched =
      todayScheduledList.find(
        (ev) => ev.sportCategory === rxSport || ev.sportCategory === 'Multisport'
      ) || todayScheduledList[0];
    return sportMatched || null;
  }, [todayScheduledList, selectedTodayIdx, rxSport]);

  useEffect(() => {
    setShowAllWorkoutSteps(false);
    setShowEasyAltDrawer(false);
    setGuardrailPreviewMode('SCHEDULED');
  }, [todayScheduled?.id, rxSport]);

  const todayCombinedPlannedTss = useMemo(
    () => todayScheduledList.reduce((acc, ev) => acc + (ev.plannedLoad || 0), 0),
    [todayScheduledList]
  );

  const activeRxTitle =
    rxSport === 'Running'
      ? productivity.gapPrescription.recommendedTitleRunning
      : productivity.gapPrescription.recommendedTitleCycling;
  const activeRxSyntax =
    rxSport === 'Running'
      ? productivity.gapPrescription.workoutSyntaxRunning
      : productivity.gapPrescription.workoutSyntaxCycling;

  const isBoneStressStop = studentGuardrail?.status === 'BONE_STRESS_STOP';
  const isHighImpactGuardrail =
    orthopedicSummary?.riskTier === 'HIGH_IMPACT_GUARDRAIL' || isBoneStressStop;
  const shouldOfferGuardrailSwap = Boolean(
    isHighImpactGuardrail &&
      orthopedicSummary?.canMorphTodayRunToBike &&
      (todayScheduled ? todayScheduled.sportCategory === 'Running' : rxSport === 'Running')
  );

  const handleCommitGuardrailSwap = async () => {
    if (!onSyncMorphedToCalendar || !orthopedicSummary) return;
    setIsSavingRx(true);
    setRxToast(null);
    try {
      await onSyncMorphedToCalendar({
        date: todayIso,
        name: `Orthopedic Swap: ${orthopedicSummary.suggestedBikeDurationMins}m High-Cadence Z2 Ride`,
        sportCategory: 'Cycling',
        environmentPreference: 'FLEXIBLE',
        plannedDurationSecs: orthopedicSummary.suggestedBikeDurationMins * 60,
        plannedLoad: orthopedicSummary.suggestedBikeTss,
        workoutSyntax: orthopedicSummary.suggestedBikeWorkoutSyntax,
        description:
          'Cross-modal aerobic-equivalent ride generated by MeetReady Orthopedic Interference Engine (zero tibial/Achilles impact).',
        replaceExistingDate: true,
      });
      setRxToast(
        `Swapped today to ${orthopedicSummary.suggestedBikeDurationMins}m Zero-Impact Z2 Ride (${orthopedicSummary.suggestedBikeTss} TSS).`
      );
      window.setTimeout(() => setRxToast(null), 5000);
    } finally {
      setIsSavingRx(false);
    }
  };

  const handleCommitGapRx = async () => {
    if (!onSyncMorphedToCalendar) return;
    setIsSavingRx(true);
    setRxToast(null);
    try {
      await onSyncMorphedToCalendar({
        date: todayIso,
        name: activeRxTitle,
        sportCategory: rxSport,
        environmentPreference: 'FLEXIBLE',
        plannedDurationSecs:
          productivity.gapPrescription.recommendedDurationMins * 60,
        plannedLoad: productivity.gapPrescription.recommendedTss,
        workoutSyntax: activeRxSyntax,
        description: `${productivity.gapPrescription.rationale} [Auto-tuned by MeetReady 7-Day Rolling Load Focus Engine]`,
        replaceExistingDate: true,
      });
      setRxToast(
        `Scheduled "${activeRxTitle}" (${productivity.gapPrescription.recommendedTss} TSS) for today.`
      );
      window.setTimeout(() => setRxToast(null), 5000);
    } finally {
      setIsSavingRx(false);
    }
  };

  // Acute Load Tunnel Gauge geometry (scale 0 .. 1.6x chronicWeeklyLoad)
  const tunnelScaleMax = Math.max(
    180,
    Math.round(productivity.chronicWeeklyLoad * 1.6),
    productivity.acuteLoad7d + 25
  );
  const acuteMarkerPct = Math.min(
    98,
    Math.max(2, Math.round((productivity.acuteLoad7d / tunnelScaleMax) * 100))
  );
  const optStartPct = Math.round(
    (productivity.optimalLoadMin / tunnelScaleMax) * 100
  );
  const optWidthPct = Math.max(
    8,
    Math.round(
      ((productivity.optimalLoadMax - productivity.optimalLoadMin) /
        tunnelScaleMax) *
        100
    )
  );

  const maxSparkDayLoad = Math.max(45, ...productivity.dailyWindow.map((d) => d.totalLoad));
  const isShowingSwapPreview = Boolean(
    shouldOfferGuardrailSwap && orthopedicSummary && guardrailPreviewMode === 'SWAP'
  );
  const previewSport: 'Cycling' | 'Running' = isShowingSwapPreview
    ? 'Cycling'
    : todayScheduled?.sportCategory === 'Cycling'
      ? 'Cycling'
      : todayScheduled?.sportCategory === 'Running'
        ? 'Running'
        : rxSport || 'Running';
  const previewTitle = isShowingSwapPreview
    ? `${orthopedicSummary?.suggestedBikeDurationMins || 70}m Zero-Impact Aerobic Ride`
    : todayScheduled
      ? todayScheduled.name
      : activeRxTitle;
  const previewDurationMins = isShowingSwapPreview
    ? orthopedicSummary?.suggestedBikeDurationMins || 70
    : todayScheduled
      ? Math.round((todayScheduled.plannedDurationSecs || 3600) / 60)
      : productivity.gapPrescription.recommendedDurationMins;
  const previewTss = isShowingSwapPreview
    ? orthopedicSummary?.suggestedBikeTss || 56
    : todayScheduled
      ? todayScheduled.plannedLoad
      : productivity.gapPrescription.recommendedTss;
  const previewSyntax = isShowingSwapPreview && orthopedicSummary
    ? orthopedicSummary.suggestedBikeWorkoutSyntax
    : todayScheduled?.workoutSyntax || activeRxSyntax;
  const allPreviewLines = previewSyntax.split('\n').filter((line) => line.trim().length > 0);
  const INITIAL_WORKOUT_PREVIEW_STEPS = 6;
  const visiblePreviewLines = showAllWorkoutSteps
    ? allPreviewLines
    : allPreviewLines.slice(0, INITIAL_WORKOUT_PREVIEW_STEPS);

  const recommendedShoe = useMemo(() => {
    if (previewSport !== 'Running') return null;
    const activeShoes = gearItems.filter((g) => !g.retired && g.type === 'SHOE');
    if (activeShoes.length === 0) return null;
    const isTempoOrSpeed = /\b(tempo|threshold|interval|vo2|track|repeat|race|speed|800m|400m|1600m)\b/i.test(
      previewTitle
    );
    if (isHighImpactGuardrail) {
      return (
        activeShoes.find((g) => g.footwearClass === 'DAILY_TRAINER') ||
        activeShoes.find((g) => g.primary) ||
        activeShoes[0]
      );
    }
    if (isTempoOrSpeed) {
      return (
        activeShoes.find(
          (g) => g.footwearClass === 'CARBON_ROAD_RACER' || g.footwearClass === 'CARBON_SUPER_SPIKE'
        ) ||
        activeShoes.find((g) => g.primary) ||
        activeShoes[0]
      );
    }
    return activeShoes.find((g) => g.primary) || activeShoes[0];
  }, [gearItems, previewSport, previewTitle, isHighImpactGuardrail]);

  const handleQuickExportFit = async () => {
    if (!athleteProfile || isExportingFit) return;
    setIsExportingFit(true);
    try {
      const { exportWorkoutAsFit } = await import('../utils/workoutExportActions');
      const ok = exportWorkoutAsFit({
        name: previewTitle,
        sport: previewSport,
        workoutSyntax: previewSyntax,
        ftpWatts: athleteProfile.ftp || 250,
        lthrBpm: athleteProfile.runLthr || athleteProfile.lthr,
        thresholdPaceSecsPerKm: athleteProfile.thresholdPaceSecsPerKm,
        dateIso: todayIso,
      });
      setRxToast(
        ok
          ? `Downloaded ${previewSport === 'Running' ? 'pace-targeted' : 'power-targeted'} Garmin .FIT for "${previewTitle}".`
          : 'Unable to build .FIT file for this workout.'
      );
    } catch {
      setRxToast('Unable to export .FIT file right now.');
    } finally {
      setIsExportingFit(false);
    }
  };

  const renderCustomizeExportBtn = (primary: boolean) => (
    <button
      type="button"
      aria-expanded={isWorkbenchExpanded}
      onClick={onToggleWorkbench}
      className={
        primary
          ? 'ap-btn-primary px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 flex-1 justify-center cursor-pointer'
          : 'ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer'
      }
      title="Open full Skyline Interval Workbench, Garmin Push & .FIT/.ZWO Export"
    >
      <Sliders className="w-3.5 h-3.5" />
      <span>{isWorkbenchExpanded ? 'Compact Workout' : 'Customize & Export'}</span>
      {isWorkbenchExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
    </button>
  );

  return (
    <section className="relative rounded-xl liquid-glass overflow-hidden">
      {/* Signature 3px MeetReady Top Rail */}
      <div className="absolute top-0 left-0 right-0 h-[3px] ap-brand-hairline pointer-events-none" />

      {/* Top Circadian Header Bar — Canonical Warm Chalk / Matte Carbon */}
      <div className="relative px-4 sm:px-5 py-3 border-b border-[var(--ap-card-border)] bg-[#FAF8F4] dark:bg-ap-carbon flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="text-base sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {mode === 'TONIGHT'
              ? 'Tonight Closeout & Tomorrow Lock-In'
              : mode === 'MORNING'
                ? 'Today’s Readiness & Prescription'
                : 'Today’s Session Receipt'}
          </h1>
          {mode === 'TONIGHT' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-2xs font-mono font-semibold uppercase tracking-wider bg-ap-inset text-ap-clay dark:bg-ap-turf dark:text-ap-volt">
              <Moon className="w-3.5 h-3.5" />
              <span>Bedtime Ritual · {todayIso}</span>
            </span>
          ) : mode === 'MORNING' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-2xs font-mono font-semibold uppercase tracking-wider bg-ap-inset text-ap-clay dark:bg-ap-turf dark:text-ap-volt">
              <Sun className="w-3.5 h-3.5" />
              <span>7d Rolling</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg ap-status-prime text-2xs font-mono font-bold uppercase tracking-wide">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {sessionReceipt?.isTodaySession
                  ? `Session Complete · ${todayIso}`
                  : `Latest Session Receipt · ${sessionReceipt?.sessionDateIso || todayIso}`}
              </span>
            </span>
          )}

          {mode === 'POST_SESSION' &&
            sessionReceipt?.isTodaySession &&
            todayCompliance &&
            todayCompliance.matchedActivityId && (
              <span className="px-2 py-0.5 rounded-md text-2xs font-mono font-semibold ap-status-info">
                {todayCompliance.summaryLabel}
              </span>
            )}

          {athleteProfile && onOpenAthleteProfileModal && (() => {
            const pacePerUnitSecs =
              athleteProfile.thresholdPaceSecsPerKm > 0
                ? distanceUnit === 'mi'
                  ? athleteProfile.thresholdPaceSecsPerKm * 1.609344
                  : athleteProfile.thresholdPaceSecsPerKm
                : 0;
            const paceWholeSecs = Math.round(pacePerUnitSecs);
            const paceFormatted =
              paceWholeSecs > 0
                ? `${Math.floor(paceWholeSecs / 60)}:${String(paceWholeSecs % 60).padStart(2, '0')}/${distanceUnit}`
                : null;
            return (
              <button
                type="button"
                onClick={onOpenAthleteProfileModal}
                className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg liquid-capsule-track text-2xs font-mono tabular-nums text-slate-600 dark:text-slate-300 hover:text-[#166534] dark:hover:text-ap-volt transition-colors cursor-pointer"
                title="Inspect or update Strava / Garmin / Intervals thresholds & HR zones"
              >
                {rxSport === 'Running' ? (
                  <>
                    {paceFormatted && (
                      <>
                        <span>LT2 {paceFormatted}</span>
                        <span className="opacity-40">·</span>
                      </>
                    )}
                    <span>
                      LTHR {athleteProfile.runLthr > 0 ? athleteProfile.runLthr : athleteProfile.lthr}{' '}
                      bpm
                    </span>
                  </>
                ) : (
                  <>
                    <span>FTP {athleteProfile.ftp}W</span>
                    <span className="opacity-40">·</span>
                    <span>LTHR {athleteProfile.lthr} bpm</span>
                  </>
                )}
              </button>
            );
          })()}
          {onTogglePlainLanguage && (
            <button
              type="button"
              data-testid="today-plain-pro-toggle"
              aria-pressed={plainLanguageMode}
              onClick={onTogglePlainLanguage}
              className="min-h-[34px] px-2.5 py-1 rounded-lg liquid-capsule-track text-2xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
              title="Switch between Plain English and Pro Sports-Science terminology"
            >
              {plainLanguageMode ? 'Plain ✓ · Pro' : 'Pro ✓ · Plain'}
            </button>
          )}
        </div>

        {/* Tri-Modal Circadian Switcher */}
        <div className="flex items-center gap-2">
          <div className="p-1 rounded-xl liquid-capsule-track inline-flex items-center text-xs">
            <button
              type="button"
              aria-pressed={mode === 'MORNING'}
              onClick={() => setMode('MORNING')}
              className={`min-h-[44px] sm:min-h-[34px] px-2.5 sm:px-3 py-1 rounded-lg inline-flex items-center gap-1.5 font-semibold transition-all cursor-pointer ${
                mode === 'MORNING'
                  ? 'liquid-capsule-active text-ap-ink dark:text-[#ECF2EE]'
                  : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
              }`}
            >
              <Sun className="w-3.5 h-3.5 text-ap-cobalt dark:text-ap-volt" />
              <span>Morning Brief</span>
            </button>
            <button
              type="button"
              aria-pressed={mode === 'POST_SESSION'}
              onClick={() => setMode('POST_SESSION')}
              disabled={!sessionReceipt}
              className={`min-h-[44px] sm:min-h-[34px] px-2.5 sm:px-3 py-1 rounded-lg inline-flex items-center gap-1.5 font-semibold transition-all ${
                !sessionReceipt
                  ? 'opacity-40 cursor-not-allowed text-ap-muted dark:text-ap-muted-dark'
                  : mode === 'POST_SESSION'
                    ? 'liquid-capsule-active text-ap-ink dark:text-[#ECF2EE] cursor-pointer'
                    : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white cursor-pointer'
              }`}
            >
              <Zap className="w-3.5 h-3.5 text-ap-cobalt dark:text-ap-volt" />
              <span>Post-Session</span>
              {hasCompletedToday && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              )}
            </button>
            <button
              type="button"
              data-testid="circadian-mode-tonight"
              aria-pressed={mode === 'TONIGHT'}
              onClick={() => setMode('TONIGHT')}
              className={`min-h-[44px] sm:min-h-[34px] px-2.5 sm:px-3 py-1 rounded-lg inline-flex items-center gap-1.5 font-semibold transition-all cursor-pointer ${
                mode === 'TONIGHT'
                  ? 'liquid-capsule-active text-ap-ink dark:text-[#ECF2EE]'
                  : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
              }`}
            >
              <Moon className="w-3.5 h-3.5 text-ap-cobalt dark:text-ap-volt" />
              <span>Tonight</span>
            </button>
          </div>
        </div>
      </div>

      {/* ==========================================================================
          MODE C: TONIGHT CLOSEOUT & TOMORROW LOCK-IN (15s Bedtime Ritual)
         ========================================================================== */}
      {mode === 'TONIGHT' ? (
        <EveningCloseoutCard
          todayIso={todayIso}
          activities={activities}
          plannedEvents={plannedEvents}
          latestWellness={wellnessDays.length > 0 ? wellnessDays[wellnessDays.length - 1] : null}
          distanceUnit={distanceUnit}
          safeSportHideWeight={Boolean(athleteProfile?.safeSportHideWeight)}
          sessionCheckIns={sessionCheckIns}
          onRecordCheckIn={onRecordSessionCheckIn || (() => {})}
          onLogWatchlessCompletion={onLogWatchlessCompletion}
          isDuskMode={isDuskMode}
          onToggleDuskMode={onToggleDuskMode || (() => {})}
        />
      ) : mode === 'MORNING' || !sessionReceipt ? (
        <div className="p-3.5 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          {/* Mobile-Only Compact Readiness Strip — keeps Morning Readiness AND Today's Workout 100% above the 844px fold on 390px phones */}
          <div className="lg:hidden order-0 rounded-lg ap-card-inset px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-2xs font-mono tabular-nums">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-sans font-extrabold text-ap-ink dark:text-ap-chalk">
                Morning Readiness
              </h2>
              <span className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                {productivity.verdict === 'CALIBRATING' || productivity.readinessScore === 0
                  ? '—'
                  : `${productivity.readinessScore}/100`}
              </span>
              <span className={`px-1.5 py-0.5 rounded-md font-bold uppercase ${isHighImpactGuardrail ? 'ap-status-caution' : 'ap-status-prime'}`}>
                {isHighImpactGuardrail ? 'Impact Guardrail' : productivity.autonomicState}
              </span>
            </div>
            <div className="flex items-center gap-2 text-ap-muted dark:text-ap-muted-dark">
              {productivity.hrvLatestMs > 0 && <span>HRV {productivity.hrvLatestMs}ms</span>}
              {productivity.sleepScoreLatest > 0 && <span>· Sleep {productivity.sleepScoreLatest}</span>}
              <span>· Form {productivity.tsb >= 0 ? `+${productivity.tsb.toFixed(0)}` : productivity.tsb.toFixed(0)}</span>
            </div>
          </div>

          {/* CARD 1 (5 Cols): 7-Day Rolling Training Productivity & 3-System Load Focus */}
          <div className="order-3 lg:order-1 lg:col-span-5 rounded-xl liquid-glass-subtle p-3.5 sm:p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold uppercase tracking-wide ${toneBadgeClass(
                      productivity.verdictTone
                    )}`}
                  >
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />
                    <span>{formatVerdictLabel(productivity.verdictLabel, plainLanguageMode)}</span>
                  </span>
                  <ChartInfoTooltip
                    title="7-Day Rolling Training Productivity & Load Focus"
                    subtitle="Transparent Ramp Corridor + 3-System Zone Strain + Sport-Matched EF"
                    whatItMeasures="Synthesizes your rolling 7-day acute load against your 42-day chronic tunnel (0.80x–1.25x), partitions time-in-zone across Low Aerobic (Z1–Z2), High Aerobic (Z3–Z4), and Neuromuscular/VO2 (Z5–Z7), and checks sport-matched Aerobic Efficiency (Output/HR) + overnight HRV absorption."
                    benchmarks="Optimal Polarization Corridor: 65–78% Low Aerobic, 15–25% High Aerobic, 6–14% Neuromuscular/Anaerobic, with weekly CTL ramp between +1.0 and +5.5 pts/wk."
                    liveStatus={{
                      label: `${productivity.verdictLabel} · ${productivity.acuteLoad7d} TSS (${productivity.acwr.toFixed(2)}x ACWR)`,
                      state:
                        productivity.verdictTone === 'prime'
                          ? 'optimal'
                          : productivity.verdictTone === 'strained' ||
                              productivity.verdictTone === 'caution'
                            ? 'warning'
                            : 'neutral',
                      interpretation: productivity.headlineWhy,
                    }}
                    coachingAction={productivity.actionCallout}
                  />
                </div>

                <div className="flex items-center gap-1.5 font-mono text-2xs tabular-nums">
                  <span className="px-2 py-0.5 rounded-md liquid-capsule-track text-slate-700 dark:text-slate-200 font-semibold">
                    {productivity.ctlRamp7d >= 0
                      ? `+${productivity.ctlRamp7d}`
                      : productivity.ctlRamp7d}{' '}
                    CTL/wk
                  </span>
                  {productivity.efDeltaPct !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-md font-semibold ${
                        productivity.efDeltaPct >= 0
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                      title={`7-day vs 28-day ${productivity.efPrimarySport} Aerobic Efficiency Factor`}
                    >
                      EF{' '}
                      {productivity.efDeltaPct >= 0
                        ? `+${productivity.efDeltaPct}%`
                        : `${productivity.efDeltaPct}%`}
                    </span>
                  )}
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {productivity.headlineWhy}
              </p>
              {lastNightContinuity && (
                <div className="rounded-lg ap-card-inset px-2.5 py-1.5 text-2xs font-mono text-slate-700 dark:text-slate-200">
                  Last night: RPE {lastNightContinuity.rpe}/10
                  {lastNightContinuity.legFeel ? ` · Legs ${lastNightContinuity.legFeel}` : ''}
                  {lastNightContinuity.autoSwappedToRecovery
                    ? ' · Tomorrow auto-morphed to recovery'
                    : lastNightContinuity.sleepTargetHours
                      ? ` · Sleep target ${lastNightContinuity.sleepTargetHours}h`
                      : ''}
                </div>
              )}

              {/* 7-Day Acute Load Tunnel Bar */}
              <div className="pt-0.5 space-y-1">
                <div className="flex items-center justify-between text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                  <span>
                    7d Acute Load:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {productivity.acuteLoad7d} TSS
                    </strong>{' '}
                    ({productivity.acwr.toFixed(2)}x)
                  </span>
                  <span>
                    {formatOptimalTunnelLabel(plainLanguageMode)}: {productivity.optimalLoadMin}–
                    {productivity.optimalLoadMax}
                  </span>
                </div>
                <div className="relative h-2 rounded-full bg-slate-200/85 dark:bg-slate-800/90 overflow-hidden">
                  <div
                    className="absolute top-0 bottom-0 bg-emerald-500/22 dark:bg-emerald-400/20 border-x border-emerald-600/50 dark:border-emerald-400/50"
                    style={{
                      left: `${optStartPct}%`,
                      width: `${optWidthPct}%`,
                    }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-2 rounded-full bg-slate-900 dark:bg-white shadow-xs"
                    style={{ left: `calc(${acuteMarkerPct}% - 4px)` }}
                  />
                </div>
              </div>
            </div>

            {/* 3-System Load Focus Bars with Dashed Target Boxes */}
            <div className="space-y-2.5 pt-1 border-t border-ap-cobalt/12 dark:border-white/10">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                <span>7-Day Load Focus Mix</span>
                <span className="text-2xs opacity-85">Dashed Box = Target</span>
              </div>
              {productivity.buckets.map((bucket) => (
                <LoadFocusGaugeRow key={bucket.key} bucket={bucket} plainLanguageMode={plainLanguageMode} />
              ))}
            </div>

            {/* Mini 7-Day Daily Stacked Bar Strip */}
            <div className="pt-2 border-t border-ap-cobalt/12 dark:border-white/10">
              <div className="grid grid-cols-7 gap-1.5 items-end h-11">
                {productivity.dailyWindow.map((day) => {
                  const lowH = Math.round((day.lowAerobicLoad / maxSparkDayLoad) * 28);
                  const highH = Math.round((day.highAerobicLoad / maxSparkDayLoad) * 28);
                  const neuroH = Math.round((day.neuromuscularLoad / maxSparkDayLoad) * 28);
                  return (
                    <div
                      key={day.date}
                      className="flex flex-col items-center gap-1"
                      title={`${day.date}: ${day.totalLoad} TSS (Low ${day.lowAerobicLoad} · High ${day.highAerobicLoad} · Neuro ${day.neuromuscularLoad})`}
                    >
                      <div className="w-full max-w-[24px] h-7 flex flex-col-reverse rounded-xs overflow-hidden bg-slate-200/55 dark:bg-slate-800/60">
                        {day.totalLoad > 0 && (
                          <>
                            <div style={{ height: `${Math.max(lowH > 0 ? 2 : 0, lowH)}px`, backgroundColor: '#0D9488' }} />
                            <div style={{ height: `${Math.max(highH > 0 ? 2 : 0, highH)}px`, backgroundColor: '#EA580C' }} />
                            <div style={{ height: `${Math.max(neuroH > 0 ? 2 : 0, neuroH)}px`, backgroundColor: '#7C3AED' }} />
                          </>
                        )}
                      </div>
                      <span
                        className={`text-2xs font-mono leading-none ${
                          day.dayShort === 'Today'
                            ? 'font-bold text-ap-cobalt dark:text-ap-volt'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {day.dayShort}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* CARD 2 (3 Cols): Overnight Autonomic & Strain Readiness — Single Recessed Well + Hairline Rows */}
          <div className="order-2 lg:order-2 lg:col-span-3 rounded-xl liquid-glass-subtle p-3.5 sm:p-4 flex flex-col justify-between space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-ap-cobalt/12 dark:border-white/10">
              <h2 className="hidden lg:block text-sm sm:text-base font-bold text-ap-ink dark:text-white leading-snug">
                Morning Readiness
              </h2>
              <span className="lg:hidden text-sm font-bold text-ap-ink dark:text-white leading-snug">
                Overnight Biometrics
              </span>
              <div className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <span className="ap-kpi-value text-2xl sm:text-3xl font-extrabold text-ap-ink dark:text-white">
                  {productivity.verdict === 'CALIBRATING' || productivity.readinessScore === 0
                    ? '—'
                    : `${productivity.readinessScore}/100`}
                </span>
                <span
                  data-testid="morning-readiness-state-badge"
                  className={`px-2 py-0.5 rounded-full text-2xs font-mono font-bold uppercase ${
                    productivity.verdict === 'CALIBRATING' || productivity.readinessScore === 0
                      ? 'ap-status-info'
                      : isBoneStressStop
                        ? 'ap-status-strained'
                        : isHighImpactGuardrail &&
                            (productivity.autonomicState === 'PRIME' ||
                              productivity.autonomicState === 'BALANCED')
                          ? 'ap-status-caution'
                          : productivity.autonomicState === 'PRIME'
                            ? 'ap-status-prime'
                            : productivity.autonomicState === 'BALANCED'
                              ? 'ap-status-info'
                              : productivity.autonomicState === 'CAUTION'
                                ? 'ap-status-caution'
                                : 'ap-status-strained'
                  }`}
                >
                  {productivity.verdict === 'CALIBRATING' || productivity.readinessScore === 0
                    ? 'Calibrating'
                    : isBoneStressStop
                      ? 'Bone-Stress Stop'
                      : isHighImpactGuardrail &&
                          (productivity.autonomicState === 'PRIME' ||
                            productivity.autonomicState === 'BALANCED')
                        ? 'Impact Guardrail'
                        : productivity.autonomicState}
                </span>
              </div>
            </div>

            {isHighImpactGuardrail &&
              (productivity.autonomicState === 'PRIME' ||
                productivity.autonomicState === 'BALANCED') && (
                <p
                  data-testid="readiness-guardrail-reconciliation"
                  className="text-2xs rounded-lg ap-status-caution px-2.5 py-1.5 font-medium leading-snug"
                >
                  Cardio/HRV recovered ({productivity.readinessScore}/100),{' '}
                  {isBoneStressStop && studentGuardrail
                    ? `but bone-stress safeguard is active — switch to zero-impact cross-training.`
                    : `but 7d running impact is ${orthopedicSummary?.impactAcwr.toFixed(2)}x normal — protect legs.`}
                </p>
              )}

            {productivity.hrvLatestMs === 0 &&
            productivity.sleepScoreLatest === 0 &&
            productivity.sleepHoursLatest === 0 &&
            productivity.rhrLatestBpm === 0 ? (
              <div
                data-testid="strava-only-readiness-summary"
                className="grid grid-cols-2 lg:grid-cols-1 gap-2 lg:gap-0 lg:divide-y lg:divide-ap-cobalt/12 lg:dark:divide-white/10 font-mono tabular-nums flex-1"
              >
                <ReadinessMetricCell
                  className="lg:first:pt-0"
                  label={<span className="font-medium">Form (TSB)</span>}
                  subLabel="Freshness"
                  value={productivity.tsb > 0 ? `+${productivity.tsb.toFixed(0)}` : productivity.tsb.toFixed(0)}
                  bullet={
                    <VitalsCorridorBulletRow
                      valuePct={50 + productivity.tsb}
                      bandStartPct={30}
                      bandWidthPct={45}
                      tone={productivity.tsb < -20 ? 'caution' : 'prime'}
                    />
                  }
                />
                <ReadinessMetricCell
                  label={<span className="font-medium">Fitness (CTL)</span>}
                  subLabel={productivity.ctlRamp7d >= 0 ? `+${productivity.ctlRamp7d}/wk` : `${productivity.ctlRamp7d}/wk`}
                  value={productivity.ctl.toFixed(0)}
                />
                <ReadinessMetricCell
                  label={<span className="font-medium">7d Acute Load</span>}
                  subLabel={`${productivity.acwr.toFixed(2)}x ACWR`}
                  value={`${productivity.acuteLoad7d} TSS`}
                  bullet={
                    <VitalsCorridorBulletRow
                      valuePct={((productivity.acwr - 0.4) / 1.4) * 100}
                      tone={productivity.acwr >= 1.35 ? 'strained' : productivity.acwr >= 1.2 ? 'caution' : 'prime'}
                    />
                  }
                />
                {onOpenDataSources || onOpenAthleteProfileModal ? (
                  <button
                    type="button"
                    data-testid="circadian-link-wearable-btn"
                    onClick={onOpenDataSources || onOpenAthleteProfileModal}
                    className="col-span-2 lg:col-span-1 pt-2 min-h-[44px] sm:min-h-[32px] text-left font-sans text-2xs font-medium text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-volt underline underline-offset-2 cursor-pointer transition-colors"
                  >
                    Link Garmin, Wahoo, Polar, or Intervals.icu for overnight HRV &amp; sleep →
                  </button>
                ) : (
                  <div className="col-span-2 lg:col-span-1 pt-2 font-sans text-2xs text-ap-muted dark:text-ap-muted-dark">
                    Optional: link Garmin, Wahoo, Polar, or Intervals.icu for overnight HRV &amp; sleep.
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-1 gap-2 lg:gap-0 lg:divide-y lg:divide-ap-cobalt/12 lg:dark:divide-white/10 font-mono tabular-nums flex-1">
                <ReadinessMetricCell
                  className="lg:first:pt-0"
                  label={
                    <span className="inline-flex items-center gap-1 font-medium" title="Overnight HRV (rMSSD)">
                      <HeartPulse className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      Overnight HRV
                    </span>
                  }
                  subLabel={productivity.hrv7dAvgMs > 0 ? `${productivity.hrv7dAvgMs}ms` : 'Wearable'}
                  value={productivity.hrvLatestMs > 0 ? `${productivity.hrvLatestMs} ms` : 'Wearable needed'}
                  bullet={
                    productivity.hrvLatestMs > 0 ? (
                      <VitalsCorridorBulletRow
                        valuePct={
                          productivity.hrv7dAvgMs > 0
                            ? 50 + ((productivity.hrvLatestMs - productivity.hrv7dAvgMs) / Math.max(10, productivity.hrv7dAvgMs * 0.25)) * 25
                            : 55
                        }
                        tone={productivity.autonomicState === 'SUPPRESSED' ? 'strained' : productivity.autonomicState === 'CAUTION' ? 'caution' : 'prime'}
                      />
                    ) : null
                  }
                />
                <ReadinessMetricCell
                  truncateValue
                  label={
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Moon className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                      Overnight Sleep
                    </span>
                  }
                  subLabel={productivity.sleepHoursLatest > 0 ? `${productivity.sleepHoursLatest}h` : '—'}
                  value={
                    productivity.sleepScoreLatest > 0
                      ? `Score ${productivity.sleepScoreLatest}`
                      : productivity.sleepHoursLatest > 0
                        ? `${productivity.sleepHoursLatest} hrs`
                        : 'Awaiting sync'
                  }
                  bullet={
                    productivity.sleepHoursLatest > 0 ? (
                      <VitalsCorridorBulletRow
                        valuePct={(productivity.sleepHoursLatest / 9.5) * 100}
                        bandStartPct={68}
                        bandWidthPct={25}
                        tone={productivity.sleepHoursLatest < 6.5 ? 'caution' : 'info'}
                      />
                    ) : null
                  }
                />
                <ReadinessMetricCell
                  label={<span className="font-medium">Resting HR</span>}
                  subLabel={
                    productivity.rhrLatestBpm === 0
                      ? 'Wearable'
                      : productivity.rhrDeltaBpm === 0
                        ? 'Base'
                        : `${productivity.rhrDeltaBpm > 0 ? `+${productivity.rhrDeltaBpm}` : productivity.rhrDeltaBpm} base`
                  }
                  value={productivity.rhrLatestBpm > 0 ? `${productivity.rhrLatestBpm} bpm` : 'Wearable needed'}
                  bullet={
                    productivity.rhrLatestBpm > 0 ? (
                      <VitalsCorridorBulletRow
                        valuePct={50 + productivity.rhrDeltaBpm * 4}
                        bandStartPct={32}
                        bandWidthPct={36}
                        tone={productivity.rhrDeltaBpm >= 5 ? 'caution' : 'prime'}
                      />
                    ) : null
                  }
                />
                <ReadinessMetricCell
                  className="lg:last:pb-0"
                  label={<span className="font-medium">Form (TSB)</span>}
                  subLabel={`CTL ${productivity.ctl.toFixed(0)}`}
                  value={productivity.tsb > 0 ? `+${productivity.tsb.toFixed(0)}` : productivity.tsb.toFixed(0)}
                />
              </div>
            )}
          </div>

          {/* CARD 3 (4 Cols): Prepare for Today — Coherent Scheduled or Proposed Guardrail Prescription (Order 1 on Mobile!) */}
          <div className="order-1 lg:order-3 lg:col-span-4 rounded-xl liquid-glass-subtle p-3.5 sm:p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-ap-ink dark:text-ap-chalk leading-snug">
                  {previewTitle}
                </h2>

                <div
                  role="group"
                  aria-label="Target workout sport"
                  className="p-0.5 rounded-lg liquid-capsule-track inline-flex items-center text-2xs shrink-0"
                >
                  <button
                    type="button"
                    aria-pressed={previewSport === 'Cycling'}
                    onClick={() => {
                      if (shouldOfferGuardrailSwap) {
                        setGuardrailPreviewMode('SWAP');
                      } else {
                        handleSelectRxSport('Cycling');
                      }
                    }}
                    className={`min-h-[40px] sm:min-h-[30px] px-2.5 sm:px-2 py-0.5 rounded-md inline-flex items-center gap-1 font-semibold cursor-pointer ${
                      previewSport === 'Cycling'
                        ? 'liquid-capsule-active text-ap-ink dark:text-ap-chalk'
                        : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
                    }`}
                  >
                    <Bike className="w-3 h-3 text-ap-cobalt dark:text-ap-volt" />
                    <span>Bike</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={previewSport === 'Running'}
                    onClick={() => {
                      if (shouldOfferGuardrailSwap) {
                        setGuardrailPreviewMode('SCHEDULED');
                      } else {
                        handleSelectRxSport('Running');
                      }
                    }}
                    className={`min-h-[40px] sm:min-h-[30px] px-2.5 sm:px-2 py-0.5 rounded-md inline-flex items-center gap-1 font-semibold cursor-pointer ${
                      previewSport === 'Running'
                        ? 'liquid-capsule-active text-ap-ink dark:text-ap-chalk'
                        : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
                    }`}
                  >
                    <Footprints className="w-3 h-3 text-ap-cobalt dark:text-ap-volt" />
                    <span>Run</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                <span className="px-2 py-0.5 rounded-md ap-status-info font-bold">
                  {isShowingSwapPreview
                    ? 'Proposed Swap'
                    : todayScheduled
                      ? todayScheduledList.length > 1
                        ? `Double Day (${todayScheduledList.length} sessions · ${todayCombinedPlannedTss} TSS)`
                        : 'Scheduled Today'
                      : 'Recommended'}
                </span>
                <span>{previewDurationMins} min</span>
                <span>·</span>
                <span className="font-bold text-ap-ink dark:text-ap-chalk">
                  {isShowingSwapPreview || !todayScheduled ? `~${previewTss} TSS` : `${previewTss} TSS`}
                </span>
                {athleteProfile && (
                  <>
                    <span>·</span>
                    <span>
                      {previewSport === 'Running'
                        ? `LTHR ${athleteProfile.runLthr || athleteProfile.lthr} bpm`
                        : `FTP ${athleteProfile.ftp}W`}
                    </span>
                  </>
                )}
              </div>

              {recommendedShoe && (
                <div
                  data-testid="hero-shoe-pick-chip"
                  className="inline-flex flex-wrap items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#EDE9DF] dark:bg-ap-turf border border-[var(--ap-inset-border)] text-2xs font-mono text-ap-ink dark:text-ap-chalk"
                >
                  <Footprints className="w-3 h-3 ap-text-brand shrink-0" />
                  <span className="font-semibold truncate max-w-[190px]">{recommendedShoe.name}</span>
                  <span className="text-ap-muted dark:text-ap-muted-dark tabular-nums">
                    · {Math.round(
                      distanceUnit === 'mi'
                        ? recommendedShoe.distanceMeters / 1609.344
                        : recommendedShoe.distanceMeters / 1000
                    )}/
                    {Math.round(
                      distanceUnit === 'mi'
                        ? recommendedShoe.maxRecommendedMeters / 1609.344
                        : recommendedShoe.maxRecommendedMeters / 1000
                    )}{' '}
                    {distanceUnit}
                  </span>
                </div>
              )}

              {shouldOfferGuardrailSwap && orthopedicSummary && (
                <div
                  data-testid="hero-guardrail-comparison"
                  className="rounded-lg border border-amber-500/35 bg-amber-500/8 dark:bg-amber-500/10 p-2.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 text-2xs font-mono font-bold text-amber-800 dark:text-amber-300">
                      <Zap className="w-3 h-3 shrink-0" weight="fill" />
                      <span>
                        Leg Impact {orthopedicSummary.impactAcwr.toFixed(2)}x Normal — Guardrail Active
                      </span>
                    </span>
                    <div
                      role="group"
                      aria-label="Compare scheduled run vs proposed zero-impact swap"
                      className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-white/80 dark:bg-ap-obsidian border border-[var(--ap-inset-border)] text-[10px] font-mono font-bold"
                    >
                      <button
                        type="button"
                        data-testid="hero-preview-scheduled-btn"
                        aria-pressed={!isShowingSwapPreview}
                        onClick={() => setGuardrailPreviewMode('SCHEDULED')}
                        className={`px-2 py-0.5 rounded cursor-pointer ${
                          !isShowingSwapPreview
                            ? 'bg-[#121413] text-[#F6F3EC] dark:bg-ap-volt dark:text-ap-volt-ink'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        Scheduled Run
                      </button>
                      <button
                        type="button"
                        data-testid="hero-preview-swap-btn"
                        aria-pressed={isShowingSwapPreview}
                        onClick={() => setGuardrailPreviewMode('SWAP')}
                        className={`px-2 py-0.5 rounded cursor-pointer ${
                          isShowingSwapPreview
                            ? 'bg-[#121413] text-[#F6F3EC] dark:bg-ap-volt dark:text-ap-volt-ink'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        Zero-Impact Swap
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] leading-snug">
                    <div className="rounded-md bg-white/75 dark:bg-ap-carbon/80 px-2 py-1 border border-[var(--ap-inset-border)]">
                      <div className="font-mono font-bold text-ap-ink dark:text-ap-chalk">
                        Keep Run ({todayScheduled?.plannedLoad || 78} TSS)
                      </div>
                      <div className="text-ap-muted dark:text-ap-muted-dark">
                        Adds tibial impact · raises fatigue risk
                      </div>
                    </div>
                    <div className="rounded-md bg-white/75 dark:bg-ap-carbon/80 px-2 py-1 border border-emerald-600/30">
                      <div className="font-mono font-bold text-[#1E4D36] dark:text-emerald-400">
                        Swap Ride (~{orthopedicSummary.suggestedBikeTss} TSS)
                      </div>
                      <div className="text-ap-muted dark:text-ap-muted-dark">
                        0 leg impact · preserves aerobic base
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {todayScheduled && formatSessionLogisticsLine(todayScheduled) && (
                <div
                  data-testid="hero-session-logistics-badge"
                  className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-md border border-ap-cobalt/20 dark:border-ap-edge-dark text-2xs font-mono font-semibold text-ap-cobalt dark:text-ap-volt"
                >
                  {todayScheduled.scheduledTime && <Clock className="w-3 h-3 shrink-0" />}
                  {todayScheduled.locationName && <MapPin className="w-3 h-3 shrink-0" />}
                  <span>{formatSessionLogisticsLine(todayScheduled)}</span>
                </div>
              )}

              {todayScheduledList.length > 1 && (
                <div
                  role="group"
                  aria-label="Today's multiple sessions"
                  data-testid="hero-double-day-switcher"
                  className="flex flex-wrap items-center gap-1"
                >
                  {todayScheduledList.map((ev, idx) => {
                    const active = todayScheduled?.id === ev.id;
                    const slotTag =
                      ev.sessionSlot && ev.sessionSlot !== 'SINGLE'
                        ? ev.sessionSlot
                        : formatPracticeTime12h(ev.scheduledTime) || `#${idx + 1}`;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedTodayIdx(idx)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-2xs font-mono font-semibold truncate max-w-[200px] cursor-pointer ${
                          active
                            ? 'ap-nav-volt-active'
                            : 'liquid-capsule-track text-[#1F3528] dark:text-[#C8D8CE]'
                        }`}
                        title={formatSessionLogisticsLine(ev) || ev.name}
                      >
                        {slotTag} · {ev.name}
                      </button>
                    );
                  })}
                </div>
              )}

              {!shouldOfferGuardrailSwap && (
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-2xs font-mono ap-status-caution">
                  <Zap className="w-3 h-3 shrink-0" weight="fill" />
                  <span>{productivity.gapPrescription.focusBadge}</span>
                </div>
              )}

              {!shouldOfferGuardrailSwap && (
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark leading-snug">
                  {todayScheduled
                    ? todayScheduled.description ||
                      `Scheduled ${todayScheduled.sportCategory.toLowerCase()} session on your calendar.`
                    : productivity.gapPrescription.rationale}
                </p>
              )}

              {/* Zone Effort Tape Skyline */}
              <BracketedIntervalTape workoutSyntax={previewSyntax} compact />

              {/* Hairline-Divided Step Preview (Zero Nested Sub-Cards; Always Resolved to Pace or Watts) */}
              <div className="pt-2 border-t border-[var(--ap-inset-border)] divide-y divide-[var(--ap-inset-border)] font-mono text-2xs text-ap-ink dark:text-ap-chalk">
                {visiblePreviewLines.map((stepLine, idx) => {
                  const readableLine = formatHumanReadableStepLine(
                    stepLine,
                    previewSport,
                    athleteProfile?.thresholdPaceSecsPerKm,
                    distanceUnit,
                    athleteProfile?.ftp
                  );
                  return (
                    <div key={idx} className="py-1 first:pt-0 last:pb-0 truncate" title={readableLine}>
                      {readableLine.replace(/^-\s*/, '· ')}
                    </div>
                  );
                })}
              </div>
              {allPreviewLines.length > INITIAL_WORKOUT_PREVIEW_STEPS && (
                <button
                  type="button"
                  data-testid="hero-toggle-all-steps-btn"
                  aria-expanded={showAllWorkoutSteps}
                  onClick={() => setShowAllWorkoutSteps((prev) => !prev)}
                  className="text-2xs font-mono font-semibold text-ap-cobalt dark:text-ap-volt hover:underline inline-flex items-center gap-1 cursor-pointer min-h-[34px]"
                >
                  <span>
                    {showAllWorkoutSteps
                      ? 'Show fewer steps'
                      : `Show all ${allPreviewLines.length} steps`}
                  </span>
                  {showAllWorkoutSteps ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              )}
            </div>

            {previewSport === 'Running' && athleteProfile && (
              <TodayConditionsPacingStrip
                baseThresholdPaceSecsPerKm={athleteProfile.thresholdPaceSecsPerKm || 228}
                distanceUnit={distanceUnit}
                plainLanguageMode={plainLanguageMode}
              />
            )}

            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {shouldOfferGuardrailSwap && orthopedicSummary && onSyncMorphedToCalendar ? (
                  <>
                    <button
                      type="button"
                      data-testid="hero-guardrail-swap-btn"
                      disabled={isSavingRx}
                      onClick={() => void handleCommitGuardrailSwap()}
                      className="ap-btn-primary px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 flex-1 justify-center cursor-pointer"
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      <span>
                        {isSavingRx
                          ? 'Swapping…'
                          : `Swap Run → ${orthopedicSummary.suggestedBikeDurationMins}m Zero-Impact Ride`}
                      </span>
                    </button>
                    {renderCustomizeExportBtn(false)}
                  </>
                ) : todayScheduled ? (
                  <>
                    {renderCustomizeExportBtn(true)}
                    <button
                      type="button"
                      data-testid="hero-preview-easy-alt-btn"
                      aria-expanded={showEasyAltDrawer}
                      onClick={() => setShowEasyAltDrawer((prev) => !prev)}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      title="Preview an optional lower-strain alternative without overwriting Coach's prescribed session"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Flag Soreness / Request Easy Swap</span>
                    </button>
                  </>
                ) : (
                  <>
                    {onSyncMorphedToCalendar && (
                      <button
                        type="button"
                        disabled={isSavingRx}
                        onClick={handleCommitGapRx}
                        className="ap-btn-primary px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 flex-1 justify-center cursor-pointer"
                      >
                        <CalendarCheck className="w-3.5 h-3.5" />
                        <span>{isSavingRx ? 'Scheduling…' : "Schedule Today's Workout"}</span>
                      </button>
                    )}
                    {renderCustomizeExportBtn(false)}
                  </>
                )}

                {athleteProfile && (
                  <button
                    type="button"
                    data-testid="hero-quick-fit-export-btn"
                    disabled={isExportingFit}
                    onClick={() => void handleQuickExportFit()}
                    className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold cursor-pointer"
                    title="Download structured Garmin .FIT workout with pace/watt targets"
                  >
                    <Download className="w-3.5 h-3.5 ap-text-brand" />
                    <span>{isExportingFit ? 'Building…' : '.FIT Watch'}</span>
                  </button>
                )}

                {onOpenTracksideStopwatch && previewSport === 'Running' && (
                  <button
                    type="button"
                    data-testid="today-open-stopwatch-btn"
                    onClick={() => {
                      if (todayScheduled) {
                        const spec = inferTrackWorkoutSpecFromPlannedEvent(todayScheduled);
                        if (spec) {
                          stageWorkoutInTracksideStopwatch({
                            title: todayScheduled.name,
                            spec,
                          });
                        }
                      }
                      onOpenTracksideStopwatch();
                    }}
                    className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold cursor-pointer transition-colors"
                  >
                    <Timer className="w-3.5 h-3.5" weight="bold" />
                    <span>Time on Track</span>
                  </button>
                )}

                {onOpenCoachWithPrompt && (
                  <button
                    type="button"
                    aria-label="Ask AI Coach about your 7-day productivity and load focus"
                    onClick={() =>
                      onOpenCoachWithPrompt(
                        `My 7-day rolling training status is ${productivity.verdictLabel} (${productivity.acuteLoad7d} TSS; Low Aerobic ${productivity.buckets[0].sharePct}%, High Aerobic ${productivity.buckets[1].sharePct}%, Neuromuscular ${productivity.buckets[2].sharePct}%; Readiness ${productivity.readinessScore}/100). How should I approach today and the next 3 days?`
                      )
                    }
                    className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Ask AI Coach about your 7-day productivity & load focus"
                  >
                    <Sparkles className="w-3.5 h-3.5 ap-text-brand" />
                    <span>Ask AI</span>
                  </button>
                )}
              </div>

              {onQuickLogRun &&
                athleteProfile &&
                (todayScheduled?.sportCategory || rxSport) === 'Running' && (
                  <QuickRunLoggerCard
                    compact
                    distanceUnit={distanceUnit}
                    athleteProfile={athleteProfile}
                    onSaveRun={onQuickLogRun}
                  />
                )}

              {showEasyAltDrawer && todayScheduled && (
                <div
                  data-testid="hero-easy-alternative-drawer"
                  className="rounded-xl ap-card-inset p-3 space-y-2 border border-ap-frame/25 dark:border-ap-edge-dark"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded ap-status-info font-mono text-2xs font-bold uppercase">
                      Preview Easy Alternative
                    </span>
                    <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      {productivity.gapPrescription.recommendedDurationMins}m · ~
                      {productivity.gapPrescription.recommendedTss} TSS
                    </span>
                  </div>
                  <div className="text-xs font-bold text-ap-ink dark:text-ap-chalk">
                    {activeRxTitle}
                  </div>
                  <p className="text-2xs text-ap-muted dark:text-ap-muted-dark leading-snug">
                    Coach&apos;s prescribed session (&ldquo;{todayScheduled.name}&rdquo;) stays
                    untouched unless you explicitly confirm replacing it or ask your coach.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {onOpenCoachWithPrompt && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCoachWithPrompt(
                            `Coach prescribed "${todayScheduled.name}" today, and my legs feel sore. Should I swap to "${activeRxTitle}" (${productivity.gapPrescription.recommendedDurationMins}m)?`
                          )
                        }
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-xs font-semibold cursor-pointer"
                      >
                        Ask AI Coach First
                      </button>
                    )}
                    {onSyncMorphedToCalendar && (
                      <button
                        type="button"
                        data-testid="hero-confirm-easy-swap-btn"
                        disabled={isSavingRx}
                        onClick={async () => {
                          await handleCommitGapRx();
                          setShowEasyAltDrawer(false);
                        }}
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-xs font-semibold cursor-pointer"
                      >
                        {isSavingRx ? 'Swapping…' : "Confirm Replace Today's Plan"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowEasyAltDrawer(false)}
                      className="min-h-[44px] sm:min-h-[34px] px-2.5 py-1 text-2xs font-mono font-semibold text-ap-muted dark:text-ap-muted-dark hover:underline cursor-pointer"
                    >
                      Keep Coach Plan
                    </button>
                  </div>
                </div>
              )}

              {rxToast && (
                <div className="rounded-lg ap-status-prime px-2.5 py-1.5 text-2xs font-medium">
                  {rxToast}
                </div>
              )}
            </div>
          </div>

          {latestCompletedActivity && onSelectActivity && (
            <div
              data-testid="today-last-run-strip"
              className="order-4 lg:col-span-12 rounded-xl ap-card-inset px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-md liquid-capsule-track font-mono text-2xs font-bold uppercase text-ap-cobalt dark:text-ap-volt shrink-0">
                  Last Session
                </span>
                <span className="text-xs font-bold text-ap-ink dark:text-white truncate max-w-[240px] sm:max-w-[360px]">
                  {latestCompletedActivity.name}
                </span>
                <span className="text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                  {(latestCompletedActivity.startDateLocal || '').slice(0, 10)} ·{' '}
                  {formatDistance(latestCompletedActivity.distanceMeters || 0, distanceUnit)} ·{' '}
                  {formatDuration(latestCompletedActivity.movingTimeSecs || 0)} ·{' '}
                  {Math.round(latestCompletedActivity.trainingLoad || 0)} TSS
                </span>
              </div>
              <button
                type="button"
                data-testid="today-last-run-inspect-btn"
                onClick={() => onSelectActivity(latestCompletedActivity)}
                className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <span>Inspect</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <HeroPostSessionReceiptView
          sessionReceipt={sessionReceipt}
          productivity={productivity}
          plainLanguageMode={plainLanguageMode}
          isWorkbenchExpanded={isWorkbenchExpanded}
          onToggleWorkbench={onToggleWorkbench}
          onSelectActivity={onSelectActivity}
          toneBadgeClass={toneBadgeClass}
        />
      )}
    </section>
  );
};
