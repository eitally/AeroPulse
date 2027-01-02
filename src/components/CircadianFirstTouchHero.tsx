import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Timer } from './icons/PhosphorIcons';
import { QuickRunLoggerCard } from './QuickRunLoggerCard';
import {
  inferTrackWorkoutSpecFromPlannedEvent,
  stageWorkoutInTracksideStopwatch,
} from '../hooks/useTracksideStopwatch';
import {
  defaultZonePaceSecsPerKm,
  formatPacePerUnit,
  formatTrackSplitFromPacePerKm,
  parseSyntaxToEditableBlocks,
  serializeEditableBlocksToSyntax,
  summarizeBlocksToReadableLines,
  TodayWorkoutBlockEditor,
  type EditableWorkoutBlock,
  type WorkoutBlockTypeId,
  WORKOUT_BLOCK_TYPES,
} from './today/TodayWorkoutBlockEditor';
import { TodayStatusBroadsheet } from './today/TodayStatusBroadsheet';
import { TodayFitnessFreshnessBand } from './today/TodayFitnessFreshnessBand';
import { MobileBottomSheet } from './MobileBottomSheet';
import { useIsMobileViewport } from '../hooks/useIsMobileViewport';
import {
  TodayPendingCheckInCard,
  isActivityPendingRecentDebrief,
} from './today/TodayPendingCheckInCard';
import { buildActivityEffortBars } from './calendar/calendarEffortUtils';
import { formatDistance } from '../utils/formatters';
import { useOptionalTelemetryWorkspace } from '../contexts/TelemetryWorkspaceContext';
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
import type { WatchlessCompletionInput } from './AthleteSessionCheckInCard';
import { type CircadianHeroMode } from '../physiology/eveningHabitEngine';
import {
  formatPracticeTime12h,
  sortPlannedEventsChronologically,
} from '../utils/workoutScheduleUtils';
import type { SafetySwapEventInput } from '../physiology/sessionCheckInAndDigestEngine';
import {
  evaluateRollingTrainingProductivity,
  getLocalDateIso,
} from '../physiology/trainingProductivityEngine';
import { computeSessionFuelPlan } from '../physiology/sessionFuelingEngine';
import {
  buildPrescriptionAdaptationReceipt,
  scaleBlocksToTimeBudget,
  type TimeBudgetSelection,
} from '../physiology/prescriptionScalingEngine';
import { evaluateActivityExecution } from '../physiology/workoutExecutionEngine';
import { PageGuideTrigger } from './ui/PageGuideTrigger';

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
  isSampleDemoMode?: boolean;
}

export const CircadianFirstTouchHero: React.FC<CircadianFirstTouchHeroProps> = ({
  wellnessDays,
  activities,
  plannedEvents,
  athleteProfile,
  gearItems = [],
  distanceUnit,
  plainLanguageMode = false,
  orthopedicSummary = null,
  studentGuardrail = null,
  rxSport: controlledRxSport,
  onRxSportChange,
  sessionCheckIns = [],
  onRecordSessionCheckIn,
  onSelectActivity,
  onOpenAthleteProfileModal,
  onOpenDataSources,
  onQuickLogRun,
  onOpenTracksideStopwatch,
  isSampleDemoMode = false,
  isWorkbenchExpanded,
  onToggleWorkbench,
}) => {
  const isMobile = useIsMobileViewport(768);
  const wsCtx = useOptionalTelemetryWorkspace();
  const [dismissedCheckInIds, setDismissedCheckInIds] = useState<Set<string>>(() => new Set());
  const todayIso = useMemo(() => getLocalDateIso(), []);

  const sortedRecentActivities = useMemo(() => {
    if (activities.length === 0) return [];
    return [...activities]
      .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''))
      .slice(0, 6);
  }, [activities]);

  const latestActivity = sortedRecentActivities[0] || null;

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

  const [internalRxSport, setInternalRxSport] = useState<'Cycling' | 'Running'>(inferredDefaultSport);
  const [hasManualSportOverride, setHasManualSportOverride] = useState<boolean>(false);
  useEffect(() => {
    if (!hasManualSportOverride && controlledRxSport === undefined) {
      setInternalRxSport(inferredDefaultSport);
    }
  }, [inferredDefaultSport, hasManualSportOverride, controlledRxSport]);

  const rxSport = controlledRxSport ?? internalRxSport;
  const handleSelectRxSport = (nextSport: 'Cycling' | 'Running') => {
    setHasManualSportOverride(true);
    if (onRxSportChange) onRxSportChange(nextSport);
    else setInternalRxSport(nextSport);
  };

  // Today's scheduled sessions & upcoming look-ahead
  const todayScheduledList = useMemo(
    () =>
      sortPlannedEventsChronologically(
        plannedEvents.filter((ev) => (ev.date || '').slice(0, 10) === todayIso)
      ),
    [plannedEvents, todayIso]
  );
  const [selectedTodayIdx, setSelectedTodayIdx] = useState<number>(0);
  const todayScheduled = useMemo(() => {
    if (todayScheduledList.length === 0) return null;
    if (selectedTodayIdx > 0 && selectedTodayIdx < todayScheduledList.length) {
      return todayScheduledList[selectedTodayIdx];
    }
    return (
      todayScheduledList.find(
        (ev) => ev.sportCategory === rxSport || ev.sportCategory === 'Multisport'
      ) || todayScheduledList[0]
    );
  }, [todayScheduledList, selectedTodayIdx, rxSport]);

  const upcomingLookAhead = useMemo(() => {
    return plannedEvents
      .filter((ev) => (ev.date || '').slice(0, 10) > todayIso)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
      .slice(0, 2);
  }, [plannedEvents, todayIso]);

  // Always lead with prescribed workout; only show Easy Bike when athlete explicitly loads the alternative
  const [loadedBikeAlternative, setLoadedBikeAlternative] = useState<boolean>(false);
  const isBoneStressStop = studentGuardrail?.status === 'BONE_STRESS_STOP';
  const isHighImpactGuardrail =
    orthopedicSummary?.riskTier === 'HIGH_IMPACT_GUARDRAIL' || isBoneStressStop;
  const shouldOfferBikeAlternative = Boolean(
    isHighImpactGuardrail &&
      orthopedicSummary?.canMorphTodayRunToBike &&
      (todayScheduled ? todayScheduled.sportCategory === 'Running' : rxSport === 'Running')
  );

  const activeSport: 'Running' | 'Cycling' = loadedBikeAlternative
    ? 'Cycling'
    : todayScheduled?.sportCategory === 'Cycling'
      ? 'Cycling'
      : todayScheduled?.sportCategory === 'Running'
        ? 'Running'
        : rxSport;

  const baseTitle = loadedBikeAlternative
    ? 'Easy Aerobic Bike'
    : todayScheduled?.name ||
      (rxSport === 'Running'
        ? productivity.gapPrescription.recommendedTitleRunning
        : productivity.gapPrescription.recommendedTitleCycling);

  const baseSyntax = useMemo(() => {
    if (loadedBikeAlternative && orthopedicSummary) {
      return orthopedicSummary.suggestedBikeWorkoutSyntax;
    }
    if (todayScheduled?.workoutSyntax) return todayScheduled.workoutSyntax;
    return rxSport === 'Running'
      ? productivity.gapPrescription.workoutSyntaxRunning
      : productivity.gapPrescription.workoutSyntaxCycling;
  }, [loadedBikeAlternative, orthopedicSummary, todayScheduled, rxSport, productivity]);

  // Graphical drag-and-drop workout block editor state
  const baseParsedBlocks = useMemo(() => parseSyntaxToEditableBlocks(baseSyntax), [baseSyntax]);
  const [blocks, setBlocks] = useState<EditableWorkoutBlock[]>(() => baseParsedBlocks);
  const [timeBudget, setTimeBudget] = useState<TimeBudgetSelection>('PLAN');
  const [zonePaceOverridesKm, setZonePaceOverridesKm] = useState<
    Partial<Record<WorkoutBlockTypeId, number>>
  >({});
  const [zoneWattOverrides, setZoneWattOverrides] = useState<
    Partial<Record<WorkoutBlockTypeId, number>>
  >({});
  const [isCustomizing, setIsCustomizing] = useState<boolean>(false);
  const [showMoreOptions, setShowMoreOptions] = useState<boolean>(false);
  const [showQuickLog, setShowQuickLog] = useState<boolean>(false);
  const [isHotWeather, setIsHotWeather] = useState<boolean>(false);
  const [isExportingFit, setIsExportingFit] = useState<boolean>(false);
  const [rxToast, setRxToast] = useState<string | null>(null);
  const [dismissedInjuryKey, setDismissedInjuryKey] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const greetingLabel = useMemo(() => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const todayDisplayDate = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
    []
  );

  const nextRaceCountdown = useMemo(() => {
    const nowMs = Date.parse(`${todayIso}T12:00:00Z`);
    const candidates = plannedEvents
      .filter((ev) => {
        const d = (ev.date || '').slice(0, 10);
        if (!d || d < todayIso) return false;
        return Boolean(
          ev.meetPriorityTier ||
            /\b(race|marathon|half|5k|10k|meet|invitational|championship|time trial)\b/i.test(
              ev.name || ''
            )
        );
      })
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const next = candidates[0];
    if (!next) return null;
    const days = Math.max(
      0,
      Math.round((Date.parse(`${next.date.slice(0, 10)}T12:00:00Z`) - nowMs) / 86_400_000)
    );
    return { title: next.name, days };
  }, [plannedEvents, todayIso]);

  const recentWeekCount = useMemo(() => {
    const cutoff = Date.parse(`${todayIso}T12:00:00Z`) - 6 * 86_400_000;
    return activities.filter((a) => {
      if (a.quickLog?.excludeFromMetrics) return false;
      const ts = Date.parse(`${(a.startDateLocal || '').slice(0, 10)}T12:00:00Z`);
      return Number.isFinite(ts) && ts >= cutoff;
    }).length;
  }, [activities, todayIso]);

  const recentInjuryMemory = useMemo(() => {
    const nowMs = Date.parse(`${todayIso}T12:00:00Z`);
    const alreadyFollowedUpToday = sessionCheckIns.some((c) => {
      const d = (c.date || '').slice(0, 10);
      return d === todayIso && (c.ritualSlot === 'MORNING' || Boolean(c.painArea));
    });
    if (alreadyFollowedUpToday) return null;
    const match = [...sessionCheckIns]
      .filter((c) => {
        if (!c.painArea) return false;
        const d = (c.date || '').slice(0, 10);
        if (!d || d >= todayIso) return false;
        const ageDays = (nowMs - Date.parse(`${d}T12:00:00Z`)) / 86_400_000;
        return Number.isFinite(ageDays) && ageDays >= 1 && ageDays <= 5;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
    if (!match?.painArea) return null;
    const key = `${match.date}:${match.painArea}`;
    if (dismissedInjuryKey === key) return null;
    const pretty =
      match.painArea.charAt(0) + match.painArea.slice(1).toLowerCase();
    return { key, rawArea: match.painArea, pretty, date: match.date };
  }, [sessionCheckIns, todayIso, dismissedInjuryKey]);

  useEffect(() => {
    setTimeBudget('PLAN');
    setBlocks(baseParsedBlocks);
  }, [baseParsedBlocks]);

  const handleSelectTimeBudget = (next: TimeBudgetSelection) => {
    setTimeBudget(next);
    if (next === 'PLAN') {
      setBlocks(baseParsedBlocks);
    } else {
      setBlocks(scaleBlocksToTimeBudget(baseParsedBlocks, next));
    }
  };

  const prescribedRunTitle =
    todayScheduled?.name || productivity.gapPrescription.recommendedTitleRunning;

  const plannedByDate = useMemo(() => {
    const map = new Map<string, PlannedWorkoutEvent>();
    for (const ev of plannedEvents) {
      const d = (ev.date || '').slice(0, 10);
      if (d && !map.has(d)) map.set(d, ev);
    }
    return map;
  }, [plannedEvents]);

  const yesterdayAndTomorrowLoad = useMemo(() => {
    const dt = new Date(`${todayIso}T12:00:00Z`);
    const yestIso = new Date(dt.getTime() - 86_400_000).toISOString().slice(0, 10);
    const tomIso = new Date(dt.getTime() + 86_400_000).toISOString().slice(0, 10);
    const yesterdayLoadTss = activities
      .filter((a) => (a.startDateLocal || '').slice(0, 10) === yestIso)
      .reduce((acc, a) => acc + (a.trainingLoad || 0), 0);
    const tomorrowPlannedLoadTss = plannedEvents
      .filter((ev) => (ev.date || '').slice(0, 10) === tomIso)
      .reduce((acc, ev) => acc + (ev.plannedLoad || 0), 0);
    return { yesterdayLoadTss, tomorrowPlannedLoadTss };
  }, [activities, plannedEvents, todayIso]);

  const fuelPlan = useMemo(
    () =>
      computeSessionFuelPlan({
        sport: activeSport,
        blocks,
        yesterdayLoadTss: yesterdayAndTomorrowLoad.yesterdayLoadTss,
        tomorrowPlannedLoadTss: yesterdayAndTomorrowLoad.tomorrowPlannedLoadTss,
        isHotWeather,
        plainLanguageMode,
      }),
    [activeSport, blocks, yesterdayAndTomorrowLoad, isHotWeather, plainLanguageMode]
  );

  const adaptationReceipt = useMemo(
    () =>
      buildPrescriptionAdaptationReceipt({
        baseBlocks: baseParsedBlocks,
        activeBlocks: blocks,
        baseTitle,
        prescribedRunTitle,
        timeBudget,
        loadedBikeAlternative,
        shouldOfferBikeAlternative,
        impactAcwr: orthopedicSummary?.impactAcwr ?? 0,
        readinessScore: productivity.readinessScore,
        isHotWeather,
        plainLanguageMode,
      }),
    [
      baseParsedBlocks,
      blocks,
      baseTitle,
      prescribedRunTitle,
      timeBudget,
      loadedBikeAlternative,
      shouldOfferBikeAlternative,
      orthopedicSummary?.impactAcwr,
      productivity.readinessScore,
      isHotWeather,
      plainLanguageMode,
    ]
  );

  const conditionsMultiplier = isHotWeather && activeSport === 'Running' ? 1.04 : 1;
  const thresholdPaceKm = athleteProfile?.thresholdPaceSecsPerKm || 228;
  const athleteFtp = athleteProfile?.ftp || 250;

  const totalMins = useMemo(
    () => blocks.reduce((acc, b) => acc + b.mins, 0),
    [blocks]
  );

  const readableStepLines = useMemo(
    () =>
      summarizeBlocksToReadableLines(
        blocks,
        activeSport,
        distanceUnit,
        thresholdPaceKm,
        athleteFtp,
        zonePaceOverridesKm,
        zoneWattOverrides,
        conditionsMultiplier
      ),
    [
      blocks,
      activeSport,
      distanceUnit,
      thresholdPaceKm,
      athleteFtp,
      zonePaceOverridesKm,
      zoneWattOverrides,
      conditionsMultiplier,
    ]
  );

  const primaryWorkZone: WorkoutBlockTypeId = useMemo(() => {
    const found = blocks.find((b) => ['z4', 'z5', 'z3', 'sprint'].includes(b.type));
    return found ? found.type : 'z2';
  }, [blocks]);

  const primaryWorkPaceKm = Math.round(
    (zonePaceOverridesKm[primaryWorkZone] ?? defaultZonePaceSecsPerKm(primaryWorkZone, thresholdPaceKm)) *
      conditionsMultiplier
  );
  const easyPaceKm = Math.round(
    (zonePaceOverridesKm.z2 ?? defaultZonePaceSecsPerKm('z2', thresholdPaceKm)) * conditionsMultiplier
  );

  const handleSendToWatch = async () => {
    if (isExportingFit) return;
    setIsExportingFit(true);
    try {
      const effectiveSyntax = serializeEditableBlocksToSyntax(
        blocks,
        activeSport,
        thresholdPaceKm,
        athleteFtp,
        zonePaceOverridesKm,
        zoneWattOverrides
      );
      const { exportWorkoutAsFit } = await import('../utils/workoutExportActions');
      const ok = exportWorkoutAsFit({
        name: baseTitle,
        sport: activeSport,
        workoutSyntax: effectiveSyntax,
        ftpWatts: athleteFtp,
        lthrBpm: athleteProfile?.runLthr || athleteProfile?.lthr || 170,
        thresholdPaceSecsPerKm: Math.round(thresholdPaceKm * conditionsMultiplier),
        dateIso: todayIso,
      });
      setRxToast(
        ok
          ? `Sent "${baseTitle}" (${totalMins}m) to watch (.FIT).`
          : 'Unable to build .FIT workout file.'
      );
      window.setTimeout(() => setRxToast(null), 4500);
    } catch {
      setRxToast('Unable to export .FIT file right now.');
    } finally {
      setIsExportingFit(false);
    }
  };

  const mobileButlerLine = (() => {
    if (productivity.verdict === 'CALIBRATING' || productivity.readinessScore === 0) {
      return 'Still learning your baseline — keep today light and easy while we gather a few more mornings.';
    }
    if (isHighImpactGuardrail) {
      return `Your energy is strong (${Math.round(productivity.readinessScore)}%), but leg impact ran high this week — swap to an easy bike spin or keep today gentle.`;
    }
    if (activeSport === 'Cycling') {
      return `You're rested and ready — ride ${totalMins} min easy today to keep momentum smooth.`;
    }
    const pace = formatPacePerUnit(
      (primaryWorkZone === 'z2' ? easyPaceKm : primaryWorkPaceKm) * (distanceUnit === 'mi' ? 1.609344 : 1),
      distanceUnit
    );
    return primaryWorkZone === 'z2'
      ? `You're rested and ready — enjoy an easy ${totalMins} min run around ${pace} today.`
      : `You're rested and ready — run today's ${totalMins} min session at ${pace}, or swap to an easy bike spin.`;
  })();

  const formatShortDay = (iso: string): string => {
    const dt = new Date(`${iso.slice(0, 10)}T12:00:00`);
    if (Number.isNaN(dt.getTime())) return iso.slice(5);
    return dt.toLocaleDateString('en-US', { weekday: 'short' });
  };

  return (
    <div className="space-y-3 sm:space-y-5">
      {/* Open-Canvas Today Stage (Zero Outer Box Cage) */}
      <section className="space-y-0 sm:space-y-4">

        {/* Desktop Editorial Header (Mobile uses Swiss Broadsheet Masthead directly inside TodayStatusBroadsheet) */}
        {!isMobile && (
          <div className="px-1 pt-1 flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-x-3 min-w-0">
              <h1 className="font-sans font-bold tracking-[-0.025em] text-[28px] leading-none text-ap-ink dark:text-ap-chalk shrink-0">
                Today
              </h1>
              <span className="text-[13px] font-medium text-[#57544D] dark:text-[#A39E93]">
                {greetingLabel} · {todayDisplayDate}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 min-w-0">
              {nextRaceCountdown ? (
                <span
                  data-testid="today-race-countdown-pill"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] px-3 py-1 text-[11.5px] font-semibold tabular-nums"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#D8FF2A] shrink-0" aria-hidden="true" />
                  <span className="truncate max-w-[220px]">{nextRaceCountdown.title}</span>
                  <span className="opacity-75">·</span>
                  <span className="font-mono font-bold text-[#D8FF2A] dark:text-[#B83A24] shrink-0">
                    {nextRaceCountdown.days === 0 ? 'Today' : `${nextRaceCountdown.days}d`}
                  </span>
                </span>
              ) : recentWeekCount > 0 ? (
                <span
                  data-testid="today-rhythm-pill"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1E4D36]/10 dark:bg-[#86EFAC]/12 text-[#1E4D36] dark:text-[#86EFAC] px-3 py-1 text-[11.5px] font-semibold tabular-nums"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1E4D36] dark:bg-[#86EFAC]" aria-hidden="true" />
                  {recentWeekCount} session{recentWeekCount === 1 ? '' : 's'} this week
                </span>
              ) : null}
              <PageGuideTrigger pageId="today" />
            </div>
          </div>
        )}

        {/* Persistent Micro-Injury Follow-Up Memory Strip */}
        {recentInjuryMemory && (
          <div
            data-testid="today-injury-memory-strip"
            className="mr-open-surface mr-mobile-flat-card px-3.5 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              backgroundImage:
                'linear-gradient(90deg, rgba(184,58,36,0.06) 0%, transparent 60%)',
            }}
          >
            <span className="text-ap-ink dark:text-ap-chalk font-medium">
              <strong>{recentInjuryMemory.pretty}</strong> check-in: how is it today?
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="injury-memory-good-btn"
                onClick={() => {
                  setDismissedInjuryKey(recentInjuryMemory.key);
                  void onRecordSessionCheckIn?.({
                    date: todayIso,
                    rpe: 0,
                    painFlag: false,
                    painArea: recentInjuryMemory.rawArea,
                    sorenessNote: 'Morning follow-up: feeling good',
                    ritualSlot: 'MORNING',
                  });
                  setRxToast(`${recentInjuryMemory.pretty} noted as feeling good.`);
                  window.setTimeout(() => setRxToast(null), 4000);
                }}
                className="min-h-[44px] sm:min-h-[28px] px-3 rounded-full bg-[#1E4D36]/10 dark:bg-[#86EFAC]/14 text-[#1E4D36] dark:text-[#86EFAC] font-semibold cursor-pointer"
              >
                Feeling good
              </button>
              <button
                type="button"
                data-testid="injury-memory-tender-btn"
                onClick={() => {
                  setDismissedInjuryKey(recentInjuryMemory.key);
                  void onRecordSessionCheckIn?.({
                    date: todayIso,
                    rpe: 0,
                    painFlag: true,
                    painArea: recentInjuryMemory.rawArea,
                    sorenessNote: 'Morning follow-up: still tender — eased today',
                    autoSwappedToRecovery: true,
                    ritualSlot: 'MORNING',
                  });
                  if (shouldOfferBikeAlternative) setLoadedBikeAlternative(true);
                  else handleSelectTimeBudget(30);
                  setRxToast(`Logged ${recentInjuryMemory.pretty} follow-up · eased today's session.`);
                  window.setTimeout(() => setRxToast(null), 4500);
                }}
                className="min-h-[44px] sm:min-h-[28px] px-3 rounded-full bg-[#B83A24]/12 dark:bg-[#F07A65]/18 text-[#9E2E1A] dark:text-[#F07A65] font-semibold cursor-pointer"
              >
                Still tender · Ease
              </button>
            </div>
          </div>
        )}

        {/* Pure Single-View Today Stage */}
        <div className="space-y-0 sm:space-y-4">
          {/* Desktop only: slim top ribbon (Mobile embeds Check In right inside Latest Run band!) */}
          {!isMobile &&
            latestActivity &&
            isActivityPendingRecentDebrief(latestActivity, sessionCheckIns, dismissedCheckInIds) && (
              <TodayPendingCheckInCard
                activity={latestActivity}
                distanceUnit={distanceUnit}
                gearItems={gearItems}
                autoOpenInLiveSession={!isSampleDemoMode}
                onDismiss={(id) =>
                  setDismissedCheckInIds((prev) => {
                    const next = new Set(prev);
                    next.add(id);
                    return next;
                  })
                }
                onOpenStudio={(act) => onSelectActivity?.(act)}
                onSaveCheckIn={async ({ activity, quickLog, rpe, legFeel, painArea }) => {
                  wsCtx?.handleUpdateActivityQuickLog?.(activity.id, quickLog, { syncGear: true });
                  if (onRecordSessionCheckIn) {
                    await onRecordSessionCheckIn({
                      date: (activity.startDateLocal || todayIso).slice(0, 10),
                      activityId: activity.id,
                      rpe,
                      legFeel,
                      painArea,
                    });
                  }
                  setDismissedCheckInIds((prev) => {
                    const next = new Set(prev);
                    next.add(activity.id);
                    return next;
                  });
                }}
              />
            )}

          {/* STATUS-FIRST OPEN 3-COLUMN SURFACE (Desktop: full broadsheet; Mobile: Swiss Broadsheet Masthead) */}
          <TodayStatusBroadsheet
            productivity={productivity}
            orthopedicSummary={orthopedicSummary ?? null}
            studentGuardrail={studentGuardrail ?? null}
            wellnessDays={wellnessDays}
            activities={activities}
            athleteProfile={athleteProfile}
            distanceUnit={distanceUnit}
            plainLanguageMode={plainLanguageMode}
            sectionMode={isMobile ? 'READINESS_ONLY' : 'ALL'}
            nextRaceKicker={
              nextRaceCountdown
                ? `${nextRaceCountdown.title.split(/\s+/).slice(0, 2).join(' ')} IN ${nextRaceCountdown.days}D`
                : null
            }
            onOpenDataSources={onOpenDataSources}
            onOpenProfile={onOpenAthleteProfileModal}
            butlerLine={isMobile ? mobileButlerLine : null}
          />

          {/* Mobile Swiss Broadsheet Open Bands: Today's Session + Latest Run (Zero card cages, 1px hairlines) */}
          {isMobile && (() => {
            const effortLabel = primaryWorkZone === 'z5' || primaryWorkZone === 'sprint' ? 'hard' : primaryWorkZone === 'z4' || primaryWorkZone === 'z3' ? 'moderate' : 'easy';
            const primarySplitUnit = formatPacePerUnit(primaryWorkPaceKm * (distanceUnit === 'mi' ? 1.609344 : 1), distanceUnit);
            const easySplitUnit = formatPacePerUnit(easyPaceKm * (distanceUnit === 'mi' ? 1.609344 : 1), distanceUnit);
            const pendingLatest =
              latestActivity &&
              isActivityPendingRecentDebrief(latestActivity, sessionCheckIns, dismissedCheckInIds);
            const latestDateIso = (latestActivity?.startDateLocal || '').slice(0, 10);
            const latestWhen = !latestDateIso
              ? ''
              : latestDateIso === todayIso
                ? 'TODAY'
                : 'YESTERDAY';
            const latestPts = latestActivity?.routeLatLngs || [];
            let miniPath = 'M16 40 C10 28, 18 14, 30 14 C40 14, 46 24, 42 36 C38 46, 22 48, 16 40 Z';
            if (latestPts.length >= 4) {
              let minLa = Infinity, maxLa = -Infinity, minLn = Infinity, maxLn = -Infinity;
              for (const [la, ln] of latestPts) {
                if (la < minLa) minLa = la;
                if (la > maxLa) maxLa = la;
                if (ln < minLn) minLn = ln;
                if (ln > maxLn) maxLn = ln;
              }
              const sLa = Math.max(0.002, maxLa - minLa);
              const sLn = Math.max(0.002, maxLn - minLn);
              const step = Math.max(1, Math.floor(latestPts.length / 40));
              const cmds: string[] = [];
              for (let i = 0; i < latestPts.length; i += step) {
                const [la, ln] = latestPts[i];
                const x = 8 + ((ln - minLn) / sLn) * 40;
                const y = 48 - ((la - minLa) / sLa) * 40;
                cmds.push(`${cmds.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
              }
              miniPath = cmds.join(' ');
            }

            return (
              <div className="bg-transparent">
                {/* Band 2: Open Today's Session */}
                <div
                  data-testid="today-plan-card"
                  data-tour-anchor="today-prescription"
                  className="w-full px-4 py-5 border-b border-[#DDD8CC] dark:border-[#2A2F2D] space-y-3.5 bg-transparent"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-sans text-[11px] font-semibold tracking-[0.08em] text-[#57544D] dark:text-[#A39E93] uppercase">
                        Today&apos;s Session
                      </div>
                      <h2 className="font-display font-extrabold text-[23px] leading-[1.1] tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC] mt-1 line-clamp-2">
                        {baseTitle}
                      </h2>
                      <div className="text-[12px] text-[#57544D] dark:text-[#A39E93] tabular-nums mt-1">
                        ~{totalMins}m {effortLabel} · {activeSport === 'Cycling' ? 'Easy cycling' : 'Track or road'}
                        {timeBudget !== 'PLAN' ? ` · ${timeBudget}m fit` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="today-more-options-btn"
                      aria-label="Workout options and customization"
                      onClick={() => setMobileMenuOpen(true)}
                      className="min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] font-bold text-lg leading-none cursor-pointer shrink-0 -mr-1.5 -mt-1"
                    >
                      ⋯
                    </button>
                  </div>

                  {/* Compact Skyline with >=11px Axis Labels */}
                  <TodayWorkoutBlockEditor
                    blocks={blocks}
                    onChangeBlocks={setBlocks}
                    sport={activeSport}
                    distanceUnit={distanceUnit}
                    thresholdPaceSecsPerKm={thresholdPaceKm}
                    ftp={athleteFtp}
                    conditionsMultiplier={conditionsMultiplier}
                    zonePaceOverridesKm={zonePaceOverridesKm}
                    onChangeZonePaceOverridesKm={setZonePaceOverridesKm}
                    zoneWattOverrides={zoneWattOverrides}
                    onChangeZoneWattOverrides={setZoneWattOverrides}
                    isEditing={isCustomizing}
                    compactMobileBroadsheet
                    onReset={() => {
                      setBlocks(parseSyntaxToEditableBlocks(baseSyntax));
                      setZonePaceOverridesKm({});
                      setZoneWattOverrides({});
                    }}
                  />

                  {/* Crisp Target Splits Row */}
                  {activeSport === 'Running' && (
                    <div data-testid="today-target-splits" className="text-[11.5px] font-mono text-[#57544D] dark:text-[#A39E93] tabular-nums text-center flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
                      <span>{WORKOUT_BLOCK_TYPES[primaryWorkZone].label.split(' ')[0]} <strong className="text-[#121413] dark:text-[#F6F3EC]">{primarySplitUnit}</strong></span>
                      <span aria-hidden="true">·</span>
                      <span>400m <strong className="text-[#121413] dark:text-[#F6F3EC]">{formatTrackSplitFromPacePerKm(primaryWorkPaceKm, 400)}</strong></span>
                      <span aria-hidden="true">·</span>
                      <span>Easy <strong className="text-[#121413] dark:text-[#F6F3EC]">{easySplitUnit}</strong></span>
                    </div>
                  )}

                  {(orthopedicSummary?.riskTier === 'HIGH_IMPACT_GUARDRAIL' || studentGuardrail?.status === 'BONE_STRESS_STOP') && (
                    <div data-testid="today-mobile-impact-note" className="border-y border-[#B83A24]/25 dark:border-[#F07A65]/30 py-2 text-[12px] text-[#8F2414] dark:text-[#F07A65]">
                      <strong>Suggested today:</strong> Easy spin or gentle jog while legs recover.
                    </div>
                  )}

                  {/* Clean 2-Button Single-Line Action Row (>=44px touch targets) */}
                  <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                    <button
                      type="button"
                      data-testid="hero-quick-fit-export-btn"
                      disabled={isExportingFit}
                      onClick={() => void handleSendToWatch()}
                      className="ap-btn-primary !min-h-[44px] !text-[13px] font-bold whitespace-nowrap cursor-pointer"
                    >
                      {isExportingFit ? 'Building…' : 'Send to Watch'}
                    </button>
                    <button
                      type="button"
                      data-testid="hero-switch-sport-btn"
                      onClick={() => {
                        if (loadedBikeAlternative) setLoadedBikeAlternative(false);
                        else if (shouldOfferBikeAlternative) setLoadedBikeAlternative(true);
                        else handleSelectRxSport(activeSport === 'Running' ? 'Cycling' : 'Running');
                      }}
                      className="min-h-[44px] px-4 rounded-full bg-[#EDE9DF] dark:bg-[#222624] text-[#121413] dark:text-[#F6F3EC] text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {activeSport === 'Running' ? 'Switch to Bike' : 'Switch to Run'}
                    </button>
                  </div>

                  {timeBudget !== 'PLAN' && (
                    <div
                      data-testid="today-adaptation-receipt"
                      className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-full bg-[#EDE9DF] dark:bg-[#1E2220] text-[12px] font-medium text-[#121413] dark:text-[#F6F3EC]"
                    >
                      <span className="truncate tabular-nums">
                        Adapted to <strong>{timeBudget}m window</strong> ({totalMins}m)
                      </span>
                      <button
                        type="button"
                        data-testid="today-adaptation-reset-btn"
                        onClick={() => handleSelectTimeBudget('PLAN')}
                        className="min-h-[34px] rounded-full px-3 bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0 inline-flex items-center"
                      >
                        Reset
                      </button>
                    </div>
                  )}

                  {rxToast && (
                    <div className="rounded-full ap-status-prime px-3.5 py-1.5 text-[12px] font-medium">
                      {rxToast}
                    </div>
                  )}
                </div>

                <TodayFitnessFreshnessBand wellnessDays={wellnessDays} ctl={wellnessDays[wellnessDays.length - 1]?.ctl ?? productivity.ctl} atl={wellnessDays[wellnessDays.length - 1]?.atl ?? productivity.ctl} ctlRamp7d={productivity.ctlRamp7d} plainLanguageMode mobile />

                {/* Band 3: Open Latest Run Band w/ Warm Chalk Route Thumbnail */}
                {latestActivity && (
                  <div
                    data-testid="today-recent-sessions-ledger"
                    className="w-full px-4 py-5 border-b border-[#DDD8CC] dark:border-[#2A2F2D] space-y-2.5"
                  >
                    <div className="font-sans text-[11px] font-semibold tracking-[0.08em] text-[#57544D] dark:text-[#A39E93] uppercase">
                      Latest Run{latestWhen ? ` · ${latestWhen}` : ''}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          aria-label={`Open ${latestActivity.name}`}
                          onClick={() => onSelectActivity?.(latestActivity)}
                          className="w-full min-h-[44px] flex items-center gap-3 text-left cursor-pointer"
                        >
                          <div className="w-14 h-14 rounded-xl overflow-hidden bg-[#EDE9DF] dark:bg-[#1E2220] border border-[#DDD8CC] dark:border-[#2C312E] shrink-0">
                            <svg viewBox="0 0 56 56" className="w-full h-full block" aria-hidden="true">
                              <path d="M0 14h56M0 28h56M0 42h56M14 0v56M28 0v56M42 0v56" stroke="#D8D2C5" strokeWidth="0.6" opacity="0.7" />
                              <path d={miniPath} fill="none" stroke="#121413" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.22" />
                              <path d={miniPath} fill="none" stroke="#B83A24" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[14px] font-semibold text-[#121413] dark:text-[#F6F3EC] leading-snug line-clamp-2">
                              {latestActivity.name}
                            </div>
                            <div className="text-[11.5px] font-sans text-[#57544D] dark:text-[#A39E93] tabular-nums mt-0.5 flex flex-wrap items-center gap-x-1">
                              <span className="whitespace-nowrap">{formatDistance(latestActivity.distanceMeters || 0, distanceUnit, 2)}</span>
                              {latestActivity.avgPaceSecsPerKm && (
                                <span className="whitespace-nowrap">· {formatPacePerUnit(distanceUnit === 'mi' ? latestActivity.avgPaceSecsPerKm * 1.609344 : latestActivity.avgPaceSecsPerKm, distanceUnit)}</span>
                              )}
                              {latestActivity.avgHr && (
                                <span className="whitespace-nowrap">· {Math.round(latestActivity.avgHr)} bpm</span>
                              )}
                            </div>
                            {typeof latestActivity.aerobicDecouplingPct === 'number' && Number.isFinite(latestActivity.aerobicDecouplingPct) && (
                              <span className={`inline-flex mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${latestActivity.aerobicDecouplingPct > 5 ? 'bg-[#9A6414]/12 dark:bg-[#FBBF24]/15 text-[#9A6414] dark:text-[#FBBF24]' : 'bg-[#1E4D36]/12 dark:bg-[#86EFAC]/15 text-[#1E4D36] dark:text-[#86EFAC]'}`}>
                                {latestActivity.aerobicDecouplingPct > 5 ? 'HR drifted slightly' : 'Steady HR'}
                              </span>
                            )}
                          </div>
                        </button>
                      </div>
                      {pendingLatest ? (
                        <TodayPendingCheckInCard
                          activity={latestActivity}
                          distanceUnit={distanceUnit}
                          gearItems={gearItems}
                          compactTriggerOnly
                          autoOpenInLiveSession={!isSampleDemoMode}
                          onDismiss={(id) =>
                            setDismissedCheckInIds((prev) => {
                              const next = new Set(prev);
                              next.add(id);
                              return next;
                            })
                          }
                          onOpenStudio={(act) => onSelectActivity?.(act)}
                          onSaveCheckIn={async ({ activity, quickLog, rpe, legFeel, painArea }) => {
                            wsCtx?.handleUpdateActivityQuickLog?.(activity.id, quickLog, { syncGear: true });
                            if (onRecordSessionCheckIn) {
                              await onRecordSessionCheckIn({
                                date: (activity.startDateLocal || todayIso).slice(0, 10),
                                activityId: activity.id,
                                rpe,
                                legFeel,
                                painArea,
                              });
                            }
                            setDismissedCheckInIds((prev) => {
                              const next = new Set(prev);
                              next.add(activity.id);
                              return next;
                            });
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectActivity?.(latestActivity)}
                          className="min-h-[44px] px-4 rounded-full bg-[#EDE9DF] dark:bg-[#222624] text-[12.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap cursor-pointer shrink-0 inline-flex items-center"
                        >
                          Open →
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Mobile Overflow Options Sheet (Time-Fit, Customize, Weather, Log, Stopwatch) */}
                <MobileBottomSheet
                  isOpen={mobileMenuOpen}
                  onClose={() => setMobileMenuOpen(false)}
                  testId="today-mobile-options-sheet"
                  title="Workout Options"
                  subtitle={`${baseTitle} · ${totalMins}m`}
                >
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                        Time Available Today
                      </div>
                      <div className="mr-pill-group w-full">
                        {(['PLAN', 30, 45, 60] as const).map((opt) => (
                          <button
                            key={String(opt)}
                            type="button"
                            data-testid={`today-time-fit-${String(opt).toLowerCase()}`}
                            aria-pressed={timeBudget === opt}
                            onClick={() => {
                              handleSelectTimeBudget(opt);
                              setMobileMenuOpen(false);
                            }}
                            className="mr-pill-btn flex-1 !min-h-[44px] justify-center tabular-nums"
                          >
                            {opt === 'PLAN' ? 'Planned' : `${opt}m`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      data-testid="today-fueling-strip"
                      className="rounded-xl bg-[#EDE9DF]/70 dark:bg-[#1E2220] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold text-ap-ink dark:text-ap-chalk">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: fuelPlan.dotColorLight }}
                          aria-hidden="true"
                        />
                        {fuelPlan.tierLabel}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-ap-muted dark:text-ap-muted-dark">
                        {fuelPlan.inSessionLine}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                        Weather Adjustment
                      </div>
                      <div className="mr-pill-group">
                        <button
                          type="button"
                          aria-pressed={!isHotWeather}
                          onClick={() => setIsHotWeather(false)}
                          className="mr-pill-btn !min-h-[44px]"
                        >
                          64°F Optimal
                        </button>
                        <button
                          type="button"
                          aria-pressed={isHotWeather}
                          onClick={() => setIsHotWeather(true)}
                          className="mr-pill-btn !min-h-[44px]"
                        >
                          84°F (+4%)
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomizing((prev) => !prev);
                          setMobileMenuOpen(false);
                        }}
                        className="ap-btn-secondary !min-h-[44px]"
                      >
                        {isCustomizing ? 'Done Editing' : 'Edit Blocks'}
                      </button>
                      {onOpenTracksideStopwatch && (
                        <button
                          type="button"
                          onClick={() => {
                            setMobileMenuOpen(false);
                            onOpenTracksideStopwatch();
                          }}
                          className="ap-btn-secondary !min-h-[44px]"
                        >
                          Stopwatch
                        </button>
                      )}
                      {onQuickLogRun && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowQuickLog(true);
                            setMobileMenuOpen(false);
                          }}
                          className="ap-btn-secondary !min-h-[44px]"
                        >
                          Quick Log Run
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="today-open-workbench-btn"
                        onClick={() => {
                          onToggleWorkbench();
                          setMobileMenuOpen(false);
                        }}
                        className="ap-btn-secondary !min-h-[44px]"
                      >
                        Workbench
                      </button>
                    </div>
                  </div>
                </MobileBottomSheet>
              </div>
            );
          })()}

            {/* SECOND ROW (Desktop >= 768px): Today's Workout (Left 7 cols) + Clickable Recent Sessions (Right 5 cols) */}
            {!isMobile && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 sm:gap-4 items-stretch">
            <div
              data-testid="today-plan-card"
              data-tour-anchor="today-prescription"
              className="xl:col-span-7 mr-open-surface mr-mobile-flat-card p-3.5 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4"
            >
              <div className="space-y-3 sm:space-y-4">
                {/* Clean Modern Workout Heading + JOIN Time-Fit Selector */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
                    <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk leading-snug">
                      {plainLanguageMode ? 'Today’s Workout' : 'Today’s Prescription'} · {baseTitle}
                    </h2>
                    <span className="text-xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
                      {totalMins} min · {activeSport === 'Cycling' ? 'Cycling' : 'Run'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      data-testid="today-time-fit-selector"
                      role="group"
                      aria-label="Scale workout to time available today"
                      className="mr-pill-group"
                    >
                      {(['PLAN', 30, 45, 60] as const).map((opt) => (
                        <button
                          key={String(opt)}
                          type="button"
                          data-testid={`today-time-fit-${String(opt).toLowerCase()}`}
                          aria-pressed={timeBudget === opt}
                          onClick={() => handleSelectTimeBudget(opt)}
                          className="mr-pill-btn min-h-[44px] min-w-[44px] sm:min-h-[26px] sm:min-w-0 !px-2 !py-0.5 !text-[11.5px] tabular-nums"
                        >
                          {opt === 'PLAN' ? 'As Planned' : `${opt}m`}
                        </button>
                      ))}
                    </div>

                    {loadedBikeAlternative && (
                      <button
                        type="button"
                        onClick={() => setLoadedBikeAlternative(false)}
                        className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 !text-xs font-semibold"
                      >
                        ← Prescribed Run
                      </button>
                    )}
                  </div>
                </div>

                {/* IntervalCoach-Inspired Transparent Adaptation Receipt ("Every change comes with the reason") */}
                {adaptationReceipt.trigger !== 'NONE' && (
                  <div
                    data-testid="today-adaptation-receipt"
                    className="rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5 space-y-1 text-xs"
                  >
                    {adaptationReceipt.isAdapted ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="line-through text-ap-muted dark:text-ap-muted-dark tabular-nums">
                            {adaptationReceipt.originalSummary}
                          </span>
                          <span className="text-ap-muted dark:text-ap-muted-dark" aria-hidden="true">
                            →
                          </span>
                          <span className="font-semibold text-ap-ink dark:text-ap-chalk tabular-nums">
                            {adaptationReceipt.adaptedSummary}
                          </span>
                        </div>
                        <button
                          type="button"
                          data-testid="today-adaptation-reset-btn"
                          onClick={() => {
                            setLoadedBikeAlternative(false);
                            setIsHotWeather(false);
                            handleSelectTimeBudget('PLAN');
                          }}
                          className="mr-action-quiet !min-h-[44px] sm:!min-h-[26px] !px-2.5 !text-xs font-medium"
                        >
                          Reset
                        </button>
                      </div>
                    ) : null}
                    <p className="text-xs text-ap-muted dark:text-ap-muted-dark leading-snug">
                      <strong className="font-semibold text-ap-ink dark:text-ap-chalk">Why ·</strong>{' '}
                      {adaptationReceipt.whyReason}
                    </p>
                  </div>
                )}

                  {/* Double-Day Switcher if Multiple Sessions Scheduled Today */}
                  {todayScheduledList.length > 1 && !loadedBikeAlternative && (
                    <div
                      data-testid="hero-double-day-switcher"
                      className="flex flex-wrap items-center gap-1.5"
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
                            onClick={() => setSelectedTodayIdx(idx)}
                            className={`${
                              active
                                ? 'ap-btn-primary !bg-ap-ink !text-ap-chalk dark:!bg-ap-chalk dark:!text-ap-ink'
                                : 'ap-btn-secondary'
                            } !min-h-[44px] sm:!min-h-[34px] !px-3 !py-1 !text-xs font-mono font-semibold truncate max-w-[200px]`}
                          >
                            {slotTag} · {ev.name}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Graphical Drag-and-Drop Workout Skyline & Editor */}
                  <TodayWorkoutBlockEditor
                    blocks={blocks}
                    onChangeBlocks={setBlocks}
                    sport={activeSport}
                    distanceUnit={distanceUnit}
                    thresholdPaceSecsPerKm={thresholdPaceKm}
                    ftp={athleteFtp}
                    conditionsMultiplier={conditionsMultiplier}
                    zonePaceOverridesKm={zonePaceOverridesKm}
                    onChangeZonePaceOverridesKm={setZonePaceOverridesKm}
                    zoneWattOverrides={zoneWattOverrides}
                    onChangeZoneWattOverrides={setZoneWattOverrides}
                    isEditing={isCustomizing}
                    onReset={() => {
                      setBlocks(parseSyntaxToEditableBlocks(baseSyntax));
                      setZonePaceOverridesKm({});
                      setZoneWattOverrides({});
                    }}
                  />

                  {/* Readable Step Summary (when not editing) */}
                  {!isCustomizing && (
                    <ul className="divide-y divide-[var(--ap-card-border)] text-xs">
                      {readableStepLines.slice(0, 6).map((line, i) => (
                        <li key={i} className="py-1.5 flex items-baseline gap-2.5">
                          <span className="font-semibold tabular-nums text-ap-muted dark:text-ap-muted-dark">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                          <span className="text-ap-ink dark:text-ap-chalk">{line}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Live Target Splits (Enlarged Unified Data Figures) */}
                  {activeSport === 'Running' && (
                    <div
                      data-testid="today-target-splits"
                      className="space-y-2 pt-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ap-ink dark:text-ap-chalk">
                          Target Splits ({WORKOUT_BLOCK_TYPES[primaryWorkZone].label})
                        </span>
                        <span className="font-medium tabular-nums text-ap-muted dark:text-ap-muted-dark">
                          {isHotWeather ? '84°F (+4%)' : 'Optimal'}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 sm:gap-2 tabular-nums">
                        <div className="rounded-xl bg-[var(--mr-wb-inset)] px-2 py-2 sm:px-3 sm:py-2.5 min-w-0">
                          <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                            400m
                          </div>
                          <div className="text-base sm:text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                            {formatTrackSplitFromPacePerKm(primaryWorkPaceKm, 400)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[var(--mr-wb-inset)] px-2 py-2 sm:px-3 sm:py-2.5 min-w-0">
                          <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                            800m
                          </div>
                          <div className="text-base sm:text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                            {formatTrackSplitFromPacePerKm(primaryWorkPaceKm, 800)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[var(--mr-wb-inset)] px-2 py-2 sm:px-3 sm:py-2.5 min-w-0">
                          <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                            {distanceUnit === 'mi' ? '1 mi' : '1 km'}
                          </div>
                          <div className="text-base sm:text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                            {formatPacePerUnit(
                              distanceUnit === 'mi'
                                ? primaryWorkPaceKm * 1.609344
                                : primaryWorkPaceKm,
                              distanceUnit
                            ).replace(`/${distanceUnit}`, '')}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[var(--mr-wb-inset)] px-2 py-2 sm:px-3 sm:py-2.5 min-w-0">
                          <div className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                            Easy
                          </div>
                          <div className="text-base sm:text-lg font-bold tracking-tight text-ap-ink dark:text-ap-chalk mt-0.5 truncate">
                            {formatPacePerUnit(
                              distanceUnit === 'mi' ? easyPaceKm * 1.609344 : easyPaceKm,
                              distanceUnit
                            ).replace(`/${distanceUnit}`, '')}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Hexis-Inspired SafeSport-Safe Session Fueling & Hydration Strip */}
                  <div
                    data-testid="today-fueling-strip"
                    className="pt-2.5 border-t border-black/[0.05] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs"
                  >
                    <div className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: fuelPlan.dotColorLight }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-ap-ink dark:text-ap-chalk">
                        {fuelPlan.tierLabel}
                      </span>
                      <span className="text-ap-muted dark:text-ap-muted-dark truncate">
                        · {fuelPlan.whyShort}
                      </span>
                    </div>
                    <span className="font-mono text-[11.5px] font-medium tabular-nums text-ap-ink dark:text-ap-chalk">
                      {fuelPlan.inSessionLine}
                    </span>
                  </div>

                  {/* Suggested Bike Alternative Placed BELOW Prescribed Workout */}
                  {shouldOfferBikeAlternative && !loadedBikeAlternative && orthopedicSummary && (
                    <div
                      data-testid="today-suggested-alternative"
                      className="rounded-xl bg-[#B83A24]/[0.06] dark:bg-[#EF4444]/[0.1] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold tabular-nums text-[#B83A24] dark:text-[#FCA5A5]">
                          {plainLanguageMode
                            ? 'High leg impact this week'
                            : `7d Leg Impact ${orthopedicSummary.impactAcwr.toFixed(2)}×`}
                        </span>
                        <span className="text-ap-ink dark:text-ap-chalk">
                          Swap to {orthopedicSummary.suggestedBikeDurationMins}m Easy Bike
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid="hero-load-bike-alt-btn"
                        onClick={() => setLoadedBikeAlternative(true)}
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-xs font-bold cursor-pointer shrink-0"
                      >
                        Load Bike
                      </button>
                    </div>
                  )}

                  {/* Compact Up-Next Look-Ahead */}
                  {upcomingLookAhead.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ap-muted dark:text-ap-muted-dark px-1">
                      {upcomingLookAhead.map((ev) => (
                        <span key={ev.id} className="truncate">
                          <strong className="text-ap-ink dark:text-ap-chalk">
                            {formatShortDay(ev.date)}:
                          </strong>{' '}
                          {ev.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Clean Action Footer: Direct Send to Watch + Customize + Log + More */}
                <div className="space-y-2.5 pt-2 border-t border-[var(--ap-card-border)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="hero-quick-fit-export-btn"
                      disabled={isExportingFit}
                      onClick={() => void handleSendToWatch()}
                      className="ap-btn-primary px-4 py-2 text-xs font-bold flex-1 min-w-[140px] cursor-pointer"
                    >
                      {isExportingFit ? 'Building…' : 'Send to Watch'}
                    </button>
                    <button
                      type="button"
                      data-testid="hero-customize-workout-btn"
                      aria-expanded={isCustomizing}
                      onClick={() => {
                        setIsCustomizing((prev) => !prev);
                        setShowMoreOptions(false);
                        setShowQuickLog(false);
                      }}
                      className={`${
                        isCustomizing
                          ? 'ap-btn-primary !bg-ap-ink !text-ap-chalk dark:!bg-ap-chalk dark:!text-ap-ink'
                          : 'ap-btn-secondary'
                      } !min-h-[44px] sm:!min-h-[38px] !px-3.5 !py-2 !text-xs font-bold`}
                    >
                      {isCustomizing ? 'Done' : 'Customize'}
                    </button>
                    {onQuickLogRun && athleteProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowQuickLog((prev) => !prev);
                          setShowMoreOptions(false);
                        }}
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] !px-3 !py-2 !text-xs font-semibold"
                      >
                        Log
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="today-more-options-btn"
                      aria-expanded={showMoreOptions}
                      onClick={() => {
                        setShowMoreOptions((prev) => !prev);
                        setShowQuickLog(false);
                      }}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] !px-2.5 !py-2 !text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <span>More</span>
                      {showMoreOptions ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {showQuickLog && onQuickLogRun && athleteProfile && (
                    <QuickRunLoggerCard
                      compact
                      distanceUnit={distanceUnit}
                      athleteProfile={athleteProfile}
                      onSaveRun={(act) => {
                        onQuickLogRun(act);
                        setShowQuickLog(false);
                      }}
                    />
                  )}

                  {showMoreOptions && (
                    <div className="rounded-2xl bg-[var(--mr-wb-inset)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="mr-pill-group">
                        <button
                          type="button"
                          aria-pressed={!isHotWeather}
                          onClick={() => setIsHotWeather(false)}
                          className="mr-pill-btn !min-h-[44px] sm:!min-h-[30px] !px-3 !text-xs font-mono font-semibold"
                        >
                          64°F
                        </button>
                        <button
                          type="button"
                          aria-pressed={isHotWeather}
                          onClick={() => setIsHotWeather(true)}
                          className="mr-pill-btn !min-h-[44px] sm:!min-h-[30px] !px-3 !text-xs font-mono font-semibold"
                        >
                          84°F (+4%)
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (loadedBikeAlternative) {
                              setLoadedBikeAlternative(false);
                            } else {
                              handleSelectRxSport(activeSport === 'Running' ? 'Cycling' : 'Running');
                            }
                          }}
                          className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3 !py-1 !text-xs font-semibold"
                        >
                          {activeSport === 'Running' ? 'Switch to Bike' : 'Switch to Run'}
                        </button>
                        <button
                          type="button"
                          data-testid="today-open-workbench-btn"
                          onClick={onToggleWorkbench}
                          className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3 !py-1 !text-xs font-semibold"
                        >
                          {isWorkbenchExpanded ? 'Hide Workbench' : 'Advanced Workbench'}
                        </button>
                        {onOpenTracksideStopwatch && activeSport === 'Running' && (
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
                            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3 !py-1 !text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Timer className="w-3.5 h-3.5" />
                            <span>Stopwatch</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {rxToast && (
                    <div className="rounded-full ap-status-prime px-3.5 py-1.5 text-xs font-medium">
                      {rxToast}
                    </div>
                  )}
                </div>
              </div>

              {/* Right 5 cols: Clickable Recent Sessions (opens Full-Width Session Studio) */}
              <div
                data-testid="today-recent-sessions-ledger"
                data-tour-anchor="today-recent-sessions"
                className="xl:col-span-5 mr-open-surface mr-mobile-flat-card p-3.5 sm:p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <h2 className="font-sans font-semibold tracking-[-0.015em] text-[15px] text-ap-ink dark:text-ap-chalk">
                        Recent Sessions
                      </h2>
                      <span className="text-xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
                        {sortedRecentActivities.length}
                      </span>
                    </div>
                    {wsCtx?.handleOpenActivitiesTab && (
                      <button
                        type="button"
                        onClick={() => wsCtx.handleOpenActivitiesTab()}
                        className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 !text-xs font-medium"
                      >
                        All Activities
                      </button>
                    )}
                  </div>

                  {sortedRecentActivities.length === 0 ? (
                    <div className="py-8 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
                      No recent activities synced yet.
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      <div className="px-1.5 sm:px-2 grid grid-cols-[42px_minmax(0,1fr)_40px_52px_36px_42px] sm:grid-cols-[48px_minmax(0,1fr)_52px_58px_42px_46px] gap-1 sm:gap-1.5 pb-1.5 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                        <span>Date</span>
                        <span>Session</span>
                        <span className="text-center">Zones</span>
                        <span className="text-right">Dist</span>
                        <span className="text-right">{plainLanguageMode ? 'Effort' : 'TSS'}</span>
                        <span className="text-right">Exec</span>
                      </div>
                      {sortedRecentActivities.map((act) => {
                        const bars = buildActivityEffortBars(act);
                        const actDay = (act.startDateLocal || '').slice(0, 10);
                        const matchedPlan = plannedByDate.get(actDay) || null;
                        const exec = evaluateActivityExecution(act, matchedPlan);
                        const rpeVal =
                          act.quickLog?.rpe ??
                          sessionCheckIns.find((c) => c.activityId === act.id)?.rpe ??
                          null;
                        const distLabel =
                          act.distanceMeters > 0
                            ? formatDistance(act.distanceMeters, distanceUnit)
                            : `${Math.round((act.movingTimeSecs || 0) / 60)}m`;
                        return (
                          <button
                            key={act.id}
                            type="button"
                            onClick={() => onSelectActivity?.(act)}
                            title={
                              rpeVal != null
                                ? `${exec.tooltip} · RPE ${rpeVal}/10`
                                : exec.tooltip
                            }
                            className="w-full min-h-[44px] sm:min-h-0 px-1.5 sm:px-2 py-2.5 rounded-xl grid grid-cols-[42px_minmax(0,1fr)_40px_52px_36px_42px] sm:grid-cols-[48px_minmax(0,1fr)_52px_58px_42px_46px] gap-1 sm:gap-1.5 items-center text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer tabular-nums"
                          >
                            <span className="text-xs text-ap-muted dark:text-ap-muted-dark">
                              {(act.startDateLocal || '').slice(5, 10)}
                            </span>
                            <span className="text-xs font-medium text-ap-ink dark:text-ap-chalk truncate">
                              {act.name}
                            </span>
                            <span
                              className="h-3.5 flex items-end justify-center gap-[1.5px]"
                              aria-hidden="true"
                            >
                              {bars.slice(0, 8).map((bar, bi) => (
                                <span
                                  key={bi}
                                  className="w-[4px] rounded-t-[1.5px]"
                                  style={{
                                    height: `${Math.max(22, bar.heightPct)}%`,
                                    backgroundColor: bar.colorHex,
                                  }}
                                />
                              ))}
                            </span>
                            <span className="text-xs font-medium text-right text-ap-ink dark:text-ap-chalk">
                              {distLabel}
                            </span>
                            <span className="text-xs text-right text-ap-muted dark:text-ap-muted-dark">
                              {Math.round(act.trainingLoad || 0)}
                            </span>
                            <span
                              className={`text-xs font-semibold text-right ${
                                exec.mode === 'PLAN' && exec.score >= 85
                                  ? 'text-[#1E4D36] dark:text-[#34D399]'
                                  : 'text-ap-ink dark:text-ap-chalk'
                              }`}
                            >
                              {exec.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06] text-xs text-ap-muted dark:text-ap-muted-dark">
                  Click any session to inspect splits, heart rate &amp; route map in Activities.
                </div>
              </div>
            </div>
            )}

          {/* Mobile (<768px): Fitness, Strain, Race Readiness & 7-Day Zone Mix sit cleanly below Today's Workout */}
          {isMobile && (
            <TodayStatusBroadsheet
              productivity={productivity}
              orthopedicSummary={orthopedicSummary ?? null}
              studentGuardrail={studentGuardrail ?? null}
              wellnessDays={wellnessDays}
              activities={activities}
              athleteProfile={athleteProfile}
              distanceUnit={distanceUnit}
              plainLanguageMode={plainLanguageMode}
              sectionMode="SECONDARY_ONLY"
              onOpenDataSources={onOpenDataSources}
              onOpenProfile={onOpenAthleteProfileModal}
            />
          )}
        </div>
      </section>
    </div>
  );
};
