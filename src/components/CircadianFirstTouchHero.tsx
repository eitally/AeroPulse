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
import { TodayReadinessPanel } from './today/TodayReadinessPanel';
import { TodayPostSessionCard } from './today/TodayPostSessionCard';
import { TodayStatusBroadsheet } from './today/TodayStatusBroadsheet';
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
  evaluateSessionImpactReceipt,
  getLocalDateIso,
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

export const CircadianFirstTouchHero: React.FC<CircadianFirstTouchHeroProps> = ({
  wellnessDays,
  activities,
  plannedEvents,
  athleteProfile,
  gearItems = [],
  distanceUnit,
  orthopedicSummary = null,
  studentGuardrail = null,
  rxSport: controlledRxSport,
  onRxSportChange,
  mode: controlledMode,
  onModeChange,
  sessionCheckIns = [],
  onRecordSessionCheckIn,
  onSelectActivity,
  onOpenAthleteProfileModal,
  onOpenDataSources,
  onQuickLogRun,
  onOpenTracksideStopwatch,
  isWorkbenchExpanded,
  onToggleWorkbench,
}) => {
  const wsCtx = useOptionalTelemetryWorkspace();
  const [dismissedCheckInIds, setDismissedCheckInIds] = useState<Set<string>>(() => new Set());
  const todayIso = useMemo(() => getLocalDateIso(), []);

  const todayCompletedCount = useMemo(
    () => activities.filter((a) => (a.startDateLocal || '').slice(0, 10) === todayIso).length,
    [activities, todayIso]
  );
  const hasCompletedToday = todayCompletedCount > 0;

  const sortedRecentActivities = useMemo(() => {
    if (activities.length === 0) return [];
    return [...activities]
      .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''))
      .slice(0, 6);
  }, [activities]);

  const latestActivity = sortedRecentActivities[0] || null;

  // Interactive Compare hand-off from Today Analytics cards directly into Post-Session Studio
  const [requestedCompareId, setRequestedCompareId] = useState<string | null>(null);

  // Status-First Overview leads by default; pending <48h check-in appears inline above status until saved/skipped
  const [internalMode, setInternalMode] = useState<'MORNING' | 'POST_SESSION'>('MORNING');
  const rawMode = controlledMode ?? internalMode;
  const activeTab: 'MORNING' | 'POST_SESSION' =
    rawMode === 'POST_SESSION' || rawMode === 'TONIGHT' ? 'POST_SESSION' : 'MORNING';

  const setActiveTab = (next: 'MORNING' | 'POST_SESSION') => {
    setInternalMode(next);
    onModeChange?.(next);
  };

  const handleOpenCompareInStudio = (compareActivity?: UnifiedActivity | null) => {
    if (compareActivity) {
      setRequestedCompareId(compareActivity.id);
    } else if (activities.length >= 2 && latestActivity) {
      const otherSameSport = activities.find(
        (a) => a.id !== latestActivity.id && a.sportCategory === latestActivity.sportCategory
      );
      setRequestedCompareId(otherSameSport?.id || '__AUTO__');
    } else {
      setRequestedCompareId('__AUTO__');
    }
    setActiveTab('POST_SESSION');
  };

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
  const [blocks, setBlocks] = useState<EditableWorkoutBlock[]>(() =>
    parseSyntaxToEditableBlocks(baseSyntax)
  );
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

  useEffect(() => {
    setBlocks(parseSyntaxToEditableBlocks(baseSyntax));
  }, [baseSyntax]);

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

  const formatShortDay = (iso: string): string => {
    const dt = new Date(`${iso.slice(0, 10)}T12:00:00`);
    if (Number.isNaN(dt.getTime())) return iso.slice(5);
    return dt.toLocaleDateString('en-US', { weekday: 'short' });
  };

  return (
    <div className="space-y-4">
      {/* Main Unified Hero Container */}
      <section className="relative mr-telemetry-sheet border border-[var(--mr-wb-hairline)] overflow-hidden">

        {/* Bespoke Editorial Header: Display Title + Hairline Underline Tab Rail */}
        <div className="relative px-3 sm:px-5 pt-2.5 pb-0 border-b border-[var(--ap-card-border)] bg-ap-paper dark:bg-ap-asphalt flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5 pb-2.5">
            <h1 className="font-display font-bold uppercase tracking-[-0.015em] text-2xl sm:text-3xl leading-none text-ap-ink dark:text-ap-chalk">
              Today
            </h1>
            {activeTab === 'POST_SESSION' && latestActivity && (
              <span className="hidden sm:inline text-xs font-mono text-ap-muted dark:text-ap-muted-dark tabular-nums">
                · {(latestActivity.startDateLocal || '').slice(0, 10)} · Studio
              </span>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Today workspace view"
            className="mr-tab-rail inline-flex items-center text-xs"
          >
            <button
              type="button"
              role="tab"
              data-testid="today-tab-plan"
              aria-selected={activeTab === 'MORNING'}
              onClick={() => setActiveTab('MORNING')}
              className={`mr-tab-item min-h-[44px] sm:min-h-[34px] px-3 sm:px-3.5 text-xs font-semibold cursor-pointer ${
                activeTab === 'MORNING'
                  ? 'mr-tab-item-active'
                  : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              role="tab"
              data-testid="today-tab-post-session"
              aria-selected={activeTab === 'POST_SESSION'}
              onClick={() => setActiveTab('POST_SESSION')}
              className={`mr-tab-item min-h-[44px] sm:min-h-[34px] px-3 sm:px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                activeTab === 'POST_SESSION'
                  ? 'mr-tab-item-active'
                  : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
              }`}
            >
              <span>Session Analysis</span>
              {hasCompletedToday && (
                <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Analytics-First Body Stage */}
        {activeTab === 'POST_SESSION' ? (
          <div className="p-2 sm:p-4 lg:p-2.5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4 lg:gap-2.5 items-start">
            <div className={latestActivity ? 'lg:col-span-12 xl:col-span-9' : 'lg:col-span-7'}>
              <TodayPostSessionCard
                todayIso={todayIso}
                activities={activities}
                plannedEvents={plannedEvents}
                sessionReceipt={sessionReceipt}
                athleteProfile={athleteProfile}
                distanceUnit={distanceUnit}
                sessionCheckIns={sessionCheckIns}
                initialCompareActivityId={
                  requestedCompareId === '__AUTO__' ? null : requestedCompareId
                }
                autoOpenCompare={requestedCompareId !== null}
                onRecordSessionCheckIn={onRecordSessionCheckIn}
                onSelectActivity={onSelectActivity}
              />
            </div>

            <div className={latestActivity ? 'lg:col-span-12 xl:col-span-3' : 'lg:col-span-5'}>
              <TodayReadinessPanel
                productivity={productivity}
                orthopedicSummary={orthopedicSummary}
                studentGuardrail={studentGuardrail}
                activities={activities}
                distanceUnit={distanceUnit}
                primarySport={activeSport}
                onOpenDataSources={onOpenDataSources}
                onOpenAthleteProfileModal={onOpenAthleteProfileModal}
                onSelectActivity={onSelectActivity}
                onCompareActivities={(_a, b) => handleOpenCompareInStudio(b)}
              />
            </div>
          </div>
        ) : (
          <div className="p-2 sm:p-3 lg:p-2.5 space-y-2.5">
            {/* CONDITIONAL <48H PENDING DEBRIEF: Shown ONLY when latest activity is <48h old AND lacks RPE/notes */}
            {latestActivity &&
              isActivityPendingRecentDebrief(latestActivity, sessionCheckIns, dismissedCheckInIds) && (
                <TodayPendingCheckInCard
                  activity={latestActivity}
                  distanceUnit={distanceUnit}
                  gearItems={gearItems}
                  onDismiss={(id) =>
                    setDismissedCheckInIds((prev) => {
                      const next = new Set(prev);
                      next.add(id);
                      return next;
                    })
                  }
                  onOpenStudio={(act) => onSelectActivity?.(act)}
                  onSaveCheckIn={async ({ activity, quickLog, rpe, legFeel, painArea, notes }) => {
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

            {/* STATUS-FIRST FULL-WIDTH 3-COLUMN BROADSHEET (Readiness + Fitness/PMC/Race + Z1-Z6 Mix) */}
            <TodayStatusBroadsheet
              productivity={productivity}
              orthopedicSummary={orthopedicSummary ?? null}
              studentGuardrail={studentGuardrail ?? null}
              wellnessDays={wellnessDays}
              activities={activities}
              athleteProfile={athleteProfile}
              distanceUnit={distanceUnit}
              onOpenDataSources={onOpenDataSources}
              onOpenProfile={onOpenAthleteProfileModal}
            />

            {/* SECOND ROW: Today's Prescription (Left 7 cols) + Clickable Recent Sessions Ledger (Right 5 cols) */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-stretch">
            <div
              data-testid="today-plan-card"
              className="xl:col-span-7 mr-telemetry-sheet border border-[var(--mr-wb-hairline)] p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-3">
                {/* Pure Workout Title + Metadata (Zero Shoe Slop, Zero Mystery Guardrail Pills) */}
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[var(--mr-wb-hairline)]">
                  <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                    <h2 className="font-display font-bold uppercase tracking-[0.015em] text-lg text-ap-ink dark:text-ap-chalk leading-snug">
                      Today’s Prescription · {baseTitle}
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                      {totalMins} min · {activeSport === 'Cycling' ? 'Cycling' : 'Run'}
                    </span>
                  </div>

                  {loadedBikeAlternative && (
                    <button
                      type="button"
                      onClick={() => setLoadedBikeAlternative(false)}
                      className="text-xs font-semibold underline text-ap-muted dark:text-ap-muted-dark cursor-pointer"
                    >
                      ← Prescribed Run
                    </button>
                  )}
                </div>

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
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-mono font-semibold truncate max-w-[200px] cursor-pointer ${
                              active
                                ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                                : 'ap-card-inset text-ap-ink dark:text-ap-chalk'
                            }`}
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
                          <span className="font-mono font-bold tabular-nums text-ap-muted dark:text-ap-muted-dark">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                          <span className="text-ap-ink dark:text-ap-chalk">{line}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Live Target Splits (Hairline KPI Strip) */}
                  {activeSport === 'Running' && (
                    <div
                      data-testid="today-target-splits"
                      className="space-y-1.5 text-xs pt-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ap-ink dark:text-ap-chalk">
                          Target Splits ({WORKOUT_BLOCK_TYPES[primaryWorkZone].label})
                        </span>
                        <span className="font-mono text-ap-muted dark:text-ap-muted-dark">
                          {isHotWeather ? '84°F (+4%)' : 'Optimal'}
                        </span>
                      </div>
                      <div className="mr-hairline-kpi-strip grid grid-cols-4 font-mono tabular-nums">
                        <div className="mr-hairline-kpi-cell px-2.5 py-1.5">
                          <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">
                            400m
                          </div>
                          <div className="font-extrabold text-ap-ink dark:text-ap-chalk">
                            {formatTrackSplitFromPacePerKm(primaryWorkPaceKm, 400)}
                          </div>
                        </div>
                        <div className="mr-hairline-kpi-cell px-2.5 py-1.5">
                          <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">
                            800m
                          </div>
                          <div className="font-extrabold text-ap-ink dark:text-ap-chalk">
                            {formatTrackSplitFromPacePerKm(primaryWorkPaceKm, 800)}
                          </div>
                        </div>
                        <div className="mr-hairline-kpi-cell px-2.5 py-1.5">
                          <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">
                            {distanceUnit === 'mi' ? '1 mi' : '1 km'}
                          </div>
                          <div className="font-extrabold text-ap-ink dark:text-ap-chalk">
                            {formatPacePerUnit(
                              distanceUnit === 'mi'
                                ? primaryWorkPaceKm * 1.609344
                                : primaryWorkPaceKm,
                              distanceUnit
                            ).replace(`/${distanceUnit}`, '')}
                          </div>
                        </div>
                        <div className="mr-hairline-kpi-cell px-2.5 py-1.5">
                          <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">
                            Easy
                          </div>
                          <div className="font-extrabold text-ap-ink dark:text-ap-chalk">
                            {formatPacePerUnit(
                              distanceUnit === 'mi' ? easyPaceKm * 1.609344 : easyPaceKm,
                              distanceUnit
                            ).replace(`/${distanceUnit}`, '')}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Suggested Bike Alternative Placed BELOW Prescribed Workout */}
                  {shouldOfferBikeAlternative && !loadedBikeAlternative && orthopedicSummary && (
                    <div
                      data-testid="today-suggested-alternative"
                      className="border-t border-b border-[var(--mr-wb-hairline)] border-l-2 border-l-[#B83A24] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold tabular-nums text-[#B83A24] dark:text-[#FCA5A5]">
                          7d Leg Impact {orthopedicSummary.impactAcwr.toFixed(2)}×
                        </span>
                        <span className="text-ap-ink dark:text-ap-chalk">
                          Swap to {orthopedicSummary.suggestedBikeDurationMins}m Easy Bike
                        </span>
                      </div>
                      <button
                        type="button"
                        data-testid="hero-load-bike-alt-btn"
                        onClick={() => setLoadedBikeAlternative(true)}
                        className="ap-btn-secondary !min-h-[34px] px-3 py-1 text-xs font-bold cursor-pointer"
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
                      className={`!min-h-[44px] sm:!min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        isCustomizing
                          ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                          : 'ap-btn-secondary'
                      }`}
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
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] px-3 py-2 text-xs font-semibold cursor-pointer"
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
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] px-2.5 py-2 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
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
                    <div className="rounded-xl ap-card-inset p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setIsHotWeather(false)}
                          className={`px-2.5 py-1 rounded-md font-mono font-semibold cursor-pointer ${
                            !isHotWeather
                              ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                              : 'bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk border border-[var(--ap-card-border)]'
                          }`}
                        >
                          64°F
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsHotWeather(true)}
                          className={`px-2.5 py-1 rounded-md font-mono font-semibold cursor-pointer ${
                            isHotWeather
                              ? 'bg-[#B83A24] text-white'
                              : 'bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk border border-[var(--ap-card-border)]'
                          }`}
                        >
                          84°F (+4%)
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (loadedBikeAlternative) {
                              setLoadedBikeAlternative(false);
                            } else {
                              handleSelectRxSport(activeSport === 'Running' ? 'Cycling' : 'Running');
                            }
                          }}
                          className="ap-btn-secondary !min-h-[34px] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          {activeSport === 'Running' ? 'Switch to Bike' : 'Switch to Run'}
                        </button>
                        <button
                          type="button"
                          data-testid="today-open-workbench-btn"
                          onClick={onToggleWorkbench}
                          className="ap-btn-secondary !min-h-[34px] px-2.5 py-1 text-xs font-semibold cursor-pointer"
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
                            className="ap-btn-secondary !min-h-[34px] px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Timer className="w-3.5 h-3.5" />
                            <span>Stopwatch</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {rxToast && (
                    <div className="rounded-lg ap-status-prime px-3 py-1.5 text-xs font-medium">
                      {rxToast}
                    </div>
                  )}
                </div>
              </div>

              {/* Right 5 cols: Clickable Recent Sessions Ledger (opens Full-Width Session Studio) */}
              <div
                data-testid="today-recent-sessions-ledger"
                className="xl:col-span-5 mr-telemetry-sheet border border-[var(--mr-wb-hairline)] p-3.5 flex flex-col justify-between gap-2"
              >
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[var(--mr-wb-hairline)]">
                    <div className="flex items-baseline gap-2">
                      <h2 className="font-display font-bold uppercase tracking-[0.015em] text-base text-ap-ink dark:text-ap-chalk">
                        Recent Sessions
                      </h2>
                      <span className="text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                        {sortedRecentActivities.length}
                      </span>
                    </div>
                    {wsCtx?.handleOpenActivitiesTab && (
                      <button
                        type="button"
                        onClick={() => wsCtx.handleOpenActivitiesTab()}
                        className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white cursor-pointer"
                      >
                        All Archive →
                      </button>
                    )}
                  </div>

                  {sortedRecentActivities.length === 0 ? (
                    <div className="py-8 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
                      No recent activities synced yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--mr-wb-hairline)]">
                      <div className="grid grid-cols-[44px_minmax(0,1fr)_52px_54px_42px_36px] gap-1.5 pb-1 text-[10px] font-mono uppercase tracking-[0.08em] text-ap-muted dark:text-ap-muted-dark">
                        <span>Date</span>
                        <span>Session</span>
                        <span className="text-center">Zones</span>
                        <span className="text-right">Dist</span>
                        <span className="text-right">TSS</span>
                        <span className="text-right">RPE</span>
                      </div>
                      {sortedRecentActivities.map((act) => {
                        const bars = buildActivityEffortBars(act);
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
                            className="w-full py-2 grid grid-cols-[44px_minmax(0,1fr)_52px_54px_42px_36px] gap-1.5 items-center text-left hover:bg-[#121413]/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                          >
                            <span className="text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                              {(act.startDateLocal || '').slice(5, 10)}
                            </span>
                            <span className="text-xs font-semibold text-ap-ink dark:text-ap-chalk truncate">
                              {act.name}
                            </span>
                            <span
                              className="h-3.5 flex items-end justify-center gap-[1.5px]"
                              aria-hidden="true"
                            >
                              {bars.slice(0, 8).map((bar, bi) => (
                                <span
                                  key={bi}
                                  className="w-[4px] rounded-t-[1px]"
                                  style={{
                                    height: `${Math.max(22, bar.heightPct)}%`,
                                    backgroundColor: bar.colorHex,
                                  }}
                                />
                              ))}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-right text-ap-ink dark:text-ap-chalk">
                              {distLabel}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-right text-ap-muted dark:text-ap-muted-dark">
                              {Math.round(act.trainingLoad || 0)}
                            </span>
                            <span className="text-[11px] font-mono font-bold tabular-nums text-right text-ap-ink dark:text-ap-chalk">
                              {rpeVal != null ? rpeVal : '—'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-[var(--mr-wb-hairline)] text-[11px] text-ap-muted dark:text-ap-muted-dark">
                  Click any session to inspect in full-width Session Studio.
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
