import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AthleteProfile,
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  DistanceUnit,
  PlannedWorkoutEvent,
  TeamSummaryWithRole,
} from '../../types';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import type { MeetDayQueueItem } from '../../utils/meetDayScheduleHelpers';
import {
  formatFatTime,
  synthesizeOfficialRaceActivity,
} from '../../utils/officialRaceSynthesizer';
import { formatTrackSplitTime } from '../../utils/splitTimeFormat';
import type {
  SavedStopwatchEntry,
  TracksideStopwatchLaunchPreset,
} from '../TracksideStopwatchView';
import type { StopwatchOutboxFlushResult, StopwatchSaveResult } from '../../utils/stopwatchTeamSync';
import { MeetDayTrackInstrument } from './MeetDayTrackInstrument';
import { MeetDayFieldInstruments } from './MeetDayFieldInstruments';
import { ActionTooltip } from '../ui/ActionTooltip';
import { CheckCircle2, Target, Timer } from '../icons/PhosphorIcons';

const TracksideStopwatchView = lazyWithRetry(
  () => import('../TracksideStopwatchView').then((m) => ({ default: m.TracksideStopwatchView })),
  { chunkKey: 'PracticeTracksideStopwatchView', restoreTab: 'coach' }
);

const TracksideFieldEventsSheet = lazyWithRetry(
  () =>
    import('../track/TracksideFieldEventsSheet').then((m) => ({
      default: m.TracksideFieldEventsSheet,
    })),
  { chunkKey: 'PracticeTracksideFieldEventsSheet', restoreTab: 'coach' }
);

const PRACTICE_FIELD_EVENTS = [
  { code: 'LJ', label: 'Long Jump' },
  { code: 'TJ', label: 'Triple Jump' },
  { code: 'HJ', label: 'High Jump' },
  { code: 'PV', label: 'Pole Vault' },
  { code: 'SP', label: 'Shot Put' },
  { code: 'DT', label: 'Discus' },
  { code: 'JT', label: 'Javelin' },
] as const;

export interface CoachPracticeLivePanelProps {
  todayIso: string;
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  connectedAthletes: ConnectedAthleteRecord[];
  stopwatchRoster: ConnectedAthleteRecord[];
  teamPlanEvents: PlannedWorkoutEvent[];
  primaryAthleteDisplayName: string;
  selfProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  complexityTier: CoachComplexityTier;
  defaultEventGroup?: CoachEventGroup;
  initialMode?: 'TRACK' | 'FIELD' | 'ADVANCED_STOPWATCH';
  stopwatchLaunchPreset?: TracksideStopwatchLaunchPreset | null;
  pendingTimingCount?: number;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onSaveStopwatchActivities: (
    entries: SavedStopwatchEntry[]
  ) => Promise<StopwatchSaveResult> | StopwatchSaveResult | number;
  onFlushStopwatchOutbox?: () => Promise<StopwatchOutboxFlushResult>;
  onOpenDelegateTiming?: () => void;
  onOpenBuildWorkout: () => void;
  onOpenRosterModal: () => void;
}

function isFieldEventGroup(group?: CoachEventGroup): boolean {
  return group === 'JUMPS' || group === 'POLE_VAULT' || group === 'THROWS';
}

export const CoachPracticeLivePanel: React.FC<CoachPracticeLivePanelProps> = ({
  todayIso,
  activeTeam,
  myTeams,
  connectedAthletes,
  stopwatchRoster,
  teamPlanEvents,
  primaryAthleteDisplayName,
  selfProfile,
  distanceUnit,
  complexityTier,
  defaultEventGroup,
  initialMode,
  stopwatchLaunchPreset = null,
  pendingTimingCount = 0,
  onTeamsUpdated,
  onSaveStopwatchActivities,
  onFlushStopwatchOutbox,
  onOpenDelegateTiming,
  onOpenBuildWorkout,
  onOpenRosterModal,
}) => {
  const [practiceSurface, setPracticeSurface] = useState<'TRACK' | 'FIELD' | 'ADVANCED_STOPWATCH'>(
    () => {
      if (initialMode) return initialMode;
      return isFieldEventGroup(defaultEventGroup) ? 'FIELD' : 'TRACK';
    }
  );

  useEffect(() => {
    if (initialMode) setPracticeSurface(initialMode);
  }, [initialMode]);

  // Discover today's workouts (or nearest upcoming scheduled practice)
  const practiceWorkouts = useMemo(() => {
    const todays = teamPlanEvents.filter((ev) => (ev.date || '').slice(0, 10) === todayIso);
    if (todays.length > 0) return todays;
    const broadcasts = (activeTeam?.broadcastWorkouts || []).slice(0, 5).map((bw) => ({
      id: bw.broadcastId,
      date: bw.date || todayIso,
      name: bw.name,
      sportCategory: bw.sportCategory || ('Running' as const),
      environmentPreference: 'OUTDOOR' as const,
      plannedDurationSecs: bw.plannedDurationSecs || 2700,
      plannedLoad: bw.plannedLoad || 60,
      workoutSyntax: bw.workoutSyntax || '',
      description: bw.description || '',
      trackSpec: bw.trackSpec,
    }));
    if (broadcasts.length > 0) return broadcasts;
    return teamPlanEvents.slice(0, 5);
  }, [teamPlanEvents, activeTeam?.broadcastWorkouts, todayIso]);

  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string>(
    () => practiceWorkouts[0]?.id || ''
  );

  const activeWorkout = useMemo(
    () => practiceWorkouts.find((w) => w.id === selectedWorkoutId) || practiceWorkouts[0] || null,
    [practiceWorkouts, selectedWorkoutId]
  );

  // Training Pod filter (derived cleanly from team memberships' squadGroup)
  const podOptions = useMemo(() => {
    const set = new Set<string>();
    for (const m of activeTeam?.memberships || []) {
      if (m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.squadGroup?.trim()) {
        set.add(m.squadGroup.trim());
      }
    }
    return Array.from(set).sort();
  }, [activeTeam?.memberships]);

  const [selectedPod, setSelectedPod] = useState<string>('ALL');
  const [selectedFieldCode, setSelectedFieldCode] = useState<string>(() =>
    defaultEventGroup === 'THROWS'
      ? 'SP'
      : defaultEventGroup === 'POLE_VAULT'
        ? 'PV'
        : 'LJ'
  );

  const memberPodById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of activeTeam?.memberships || []) {
      if (m.squadGroup) {
        map.set(m.membershipId, m.squadGroup);
        map.set(`team-mem-${m.membershipId}`, m.squadGroup);
      }
    }
    return map;
  }, [activeTeam?.memberships]);

  const filteredAthletes = useMemo(() => {
    if (selectedPod === 'ALL') return connectedAthletes;
    return connectedAthletes.filter((a) => memberPodById.get(a.id) === selectedPod);
  }, [connectedAthletes, memberPodById, selectedPod]);

  // Workout rep/split metadata (coherent with today's prescribed workout!)
  const repCount = useMemo(() => {
    const spec = activeWorkout?.trackSpec;
    if (spec?.sets && spec.sets.length > 0) {
      return spec.sets.reduce((acc, s) => acc + Math.max(1, s.repCount || 1), 0);
    }
    if (spec?.repCount && spec.repCount > 0) return spec.repCount;
    const match = (activeWorkout?.name || activeWorkout?.workoutSyntax || '').match(/(\d+)\s*[x×]\s*\d+/i);
    if (match) return Math.min(20, Math.max(1, Number(match[1])));
    return 4;
  }, [activeWorkout]);

  const repDistanceMeters = useMemo(() => {
    const spec = activeWorkout?.trackSpec;
    if (spec?.sets && spec.sets.length > 0 && spec.sets[0]?.repDistanceMeters) {
      return spec.sets[0].repDistanceMeters;
    }
    if (spec?.repDistanceMeters && spec.repDistanceMeters > 0) return spec.repDistanceMeters;
    const match = (activeWorkout?.name || activeWorkout?.workoutSyntax || '').match(/\d+\s*[x×]\s*(\d{2,4})m?/i);
    if (match) return Number(match[1]);
    return 400;
  }, [activeWorkout]);

  const splitLabels = useMemo(
    () => Array.from({ length: repCount }, (_, i) => `Rep ${i + 1} (${repDistanceMeters}m)`),
    [repCount, repDistanceMeters]
  );

  // Live Practice Track Clock State
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAtRef = useRef(0);
  const accumulatedRef = useRef(0);
  const [splitsByRunner, setSplitsByRunner] = useState<Record<string, number[]>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!running) return;
    let rafId = 0;
    const tick = () => {
      setElapsedMs(accumulatedRef.current + (performance.now() - startedAtRef.current));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [running]);

  const handleToggleGun = useCallback(() => {
    setSaveNotice(null);
    if (running) {
      accumulatedRef.current += performance.now() - startedAtRef.current;
      setElapsedMs(accumulatedRef.current);
      setRunning(false);
    } else {
      startedAtRef.current = performance.now();
      setRunning(true);
    }
  }, [running]);

  const handleReset = useCallback(() => {
    setRunning(false);
    accumulatedRef.current = 0;
    startedAtRef.current = 0;
    setElapsedMs(0);
    setSplitsByRunner({});
    setSaveNotice(null);
  }, []);

  const handleTapSplit = useCallback(
    (entryId: string) => {
      const existing = splitsByRunner[entryId] || [];
      if (existing.length >= repCount) return;

      let currentMs = elapsedMs;
      if (!running && currentMs === 0) {
        startedAtRef.current = performance.now();
        setRunning(true);
        currentMs = 100;
      } else if (running) {
        currentMs = accumulatedRef.current + (performance.now() - startedAtRef.current);
        setElapsedMs(currentMs);
      }
      const splitSecs = Math.max(0.1, Math.round((currentMs / 1000) * 100) / 100);
      setSplitsByRunner((prev) => {
        const list = prev[entryId] || [];
        if (list.length >= repCount) return prev;
        return { ...prev, [entryId]: [...list, splitSecs] };
      });
    },
    [elapsedMs, repCount, running, splitsByRunner]
  );

  const handleUndoSplit = useCallback((entryId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSplitsByRunner((prev) => {
      const list = prev[entryId] || [];
      if (list.length === 0) return prev;
      return { ...prev, [entryId]: list.slice(0, -1) };
    });
  }, []);

  const practiceQueueItem = useMemo<MeetDayQueueItem>(() => {
    const runners =
      filteredAthletes.length > 0
        ? filteredAthletes.slice(0, 12).map((ath, idx) => ({
            entryId: ath.id,
            membershipId: ath.id.startsWith('team-mem-')
              ? ath.id.slice('team-mem-'.length)
              : ath.id,
            name: ath.name,
            laneOrHip: memberPodById.get(ath.id)?.slice(0, 3).toUpperCase() || `#${idx + 1}`,
            seedMark: ath.athleteProfile.thresholdPaceSecsPerKm
              ? `Pod ${memberPodById.get(ath.id) || 'General'}`
              : undefined,
          }))
        : [
            {
              entryId: 'SELF',
              name: primaryAthleteDisplayName || 'Practice Runner',
              laneOrHip: 'L1',
            },
          ];

    return {
      id: `practice-${activeWorkout?.id || 'session'}`,
      kind: practiceSurface === 'FIELD' ? 'FIELD' : 'TRACK',
      eventCode:
        practiceSurface === 'FIELD'
          ? selectedFieldCode
          : `${repDistanceMeters}m`,
      eventLabel:
        practiceSurface === 'FIELD'
          ? selectedFieldCode
          : `${repCount} × ${repDistanceMeters}m`,
      divisionLabel: activeWorkout?.name || 'Daily Practice Session',
      heatOrFlightLabel:
        selectedPod === 'ALL'
          ? `${repCount} × ${repDistanceMeters}m · All Pods`
          : `${selectedPod} · ${repCount} × ${repDistanceMeters}m`,
      scheduledTimeLabel: todayIso,
      hasDelayApplied: false,
      sortMinutes: 0,
      catalogOrder: 0,
      athletes: runners,
    };
  }, [
    activeWorkout,
    filteredAthletes,
    memberPodById,
    practiceSurface,
    primaryAthleteDisplayName,
    repCount,
    repDistanceMeters,
    selectedFieldCode,
    selectedPod,
    todayIso,
  ]);

  const totalRecordedRunners = useMemo(
    () =>
      practiceQueueItem.athletes.filter((a) => (splitsByRunner[a.entryId] || []).length > 0).length,
    [practiceQueueItem.athletes, splitsByRunner]
  );

  const handleSavePracticeSplits = async () => {
    const timed = practiceQueueItem.athletes.filter(
      (a) => (splitsByRunner[a.entryId] || []).length > 0
    );
    if (timed.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      const entries: SavedStopwatchEntry[] = timed.map((ath) => {
        const cum = splitsByRunner[ath.entryId] || [];
        const finalSecs = cum[cum.length - 1] || 0;
        const deltas = cum.map((v, i) =>
          i === 0 ? v : Math.max(0.1, Math.round((v - cum[i - 1]) * 100) / 100)
        );
        const totalDist = repDistanceMeters * cum.length;
        const act = synthesizeOfficialRaceActivity(
          {
            id: `practice-${todayIso}-${ath.entryId}-${Date.now()}`,
            date: todayIso,
            meetName: activeWorkout?.name || 'Track Practice',
            eventLabel: `${cum.length}×${repDistanceMeters}m Practice`,
            eventDistanceMeters: totalDist,
            fatTimeSecs: finalSecs,
            displayFatTime: formatFatTime(finalSecs, true),
            platform: 'MeetReady Stopwatch',
            trackType: 'OUTDOOR_400M',
            lapSplitDistanceMeters: repDistanceMeters <= 100 ? 100 : repDistanceMeters <= 200 ? 200 : 400,
            lapSplitsSecs: deltas,
            splitsEstimated: false,
            includeWarmupCooldown: false,
          },
          selfProfile.thresholdPaceSecsPerKm || 250
        );
        return {
          runnerId: ath.entryId,
          runnerName: ath.name,
          isSelf: ath.entryId === 'SELF',
          isWalkOn: false,
          activity: { ...act, type: 'Run' },
        };
      });
      await onSaveStopwatchActivities(entries);
      setSaveNotice(
        `Saved practice splits for ${timed.length} athlete${timed.length === 1 ? '' : 's'} (${timed
          .slice(0, 3)
          .map((t) => {
            const list = splitsByRunner[t.entryId] || [];
            return `${t.name.split(' ')[0]} ${formatTrackSplitTime(list[list.length - 1] || 0)}`;
          })
          .join(', ')}).`
      );
      handleReset();
    } finally {
      setIsSaving(false);
    }
  };

  const schoolMonogram = (activeTeam?.brand.shortName || activeTeam?.brand.name || 'MR')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 4)
    .toUpperCase();

  return (
    <div data-testid="coach-practice-live-panel" className="space-y-3.5">
      {/* Unified Today's Practice Header: Linked Directly to Today's Workout + Pod Filter + Surface Switch */}
      <div className="rounded-2xl liquid-glass p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-md ap-status-info font-mono text-2xs font-bold uppercase tracking-wider">
                Today&apos;s Practice · {todayIso}
              </span>
              {activeWorkout && (
                <h2 className="text-sm sm:text-base font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                  {activeWorkout.name}
                </h2>
              )}
            </div>
            {activeWorkout?.description && (
              <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5 line-clamp-1">
                {activeWorkout.description}
              </p>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Practice timing instrument"
            className="inline-flex items-center gap-1 p-1 rounded-xl liquid-capsule-track shrink-0"
          >
            <ActionTooltip tip="Time track intervals and repeats with our live oval chronometer and tap-to-split lane strips.">
              <button
                type="button"
                role="tab"
                data-testid="practice-mode-track"
                aria-selected={practiceSurface === 'TRACK'}
                onClick={() => setPracticeSurface('TRACK')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  practiceSurface === 'TRACK'
                    ? 'liquid-capsule-active'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                <Timer className="w-3.5 h-3.5" />
                <span>Track Timer</span>
              </button>
            </ActionTooltip>
            <ActionTooltip tip="Record practice jumps, throws, and vault progressions with voice dictation and crossbar tracking.">
              <button
                type="button"
                role="tab"
                data-testid="practice-mode-field"
                aria-selected={practiceSurface === 'FIELD'}
                onClick={() => setPracticeSurface('FIELD')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  practiceSurface === 'FIELD'
                    ? 'liquid-capsule-active'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>Field Marks</span>
              </button>
            </ActionTooltip>
            <ActionTooltip tip="Switch to multi-pod staggered waves, finish chute queue, and lane/weather physics stopwatch.">
              <button
                type="button"
                role="tab"
                data-testid="practice-mode-advanced"
                aria-selected={practiceSurface === 'ADVANCED_STOPWATCH'}
                onClick={() => setPracticeSurface('ADVANCED_STOPWATCH')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                  practiceSurface === 'ADVANCED_STOPWATCH'
                    ? 'liquid-capsule-active'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                <span>Multi-Pod Waves</span>
              </button>
            </ActionTooltip>
          </div>
        </div>

        {/* Workout Selector + Training Pod Filter */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-ap-frame/10 dark:border-white/10">
          {practiceWorkouts.length > 0 ? (
            <label className="inline-flex items-center gap-1.5 text-xs">
              <span className="font-mono text-2xs font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                Workout
              </span>
              <select
                data-testid="practice-workout-select"
                value={activeWorkout?.id || ''}
                onChange={(e) => {
                  setSelectedWorkoutId(e.target.value);
                  handleReset();
                }}
                className="min-h-[36px] rounded-xl ap-card-inset px-2.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
              >
                {practiceWorkouts.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.date})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <button
              type="button"
              onClick={onOpenBuildWorkout}
              className="ap-btn-secondary !min-h-[36px] px-3 text-xs font-semibold cursor-pointer"
            >
              + Create Today&apos;s Workout
            </button>
          )}

          {podOptions.length > 0 && practiceSurface !== 'ADVANCED_STOPWATCH' && (
            <label className="inline-flex items-center gap-1.5 text-xs">
              <span className="font-mono text-2xs font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                Training Pod
              </span>
              <select
                data-testid="practice-pod-filter"
                value={selectedPod}
                onChange={(e) => setSelectedPod(e.target.value)}
                className="min-h-[36px] rounded-xl ap-card-inset px-2.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
              >
                <option value="ALL">All Pods ({connectedAthletes.length})</option>
                {podOptions.map((pod) => (
                  <option key={pod} value={pod}>
                    {pod}
                  </option>
                ))}
              </select>
            </label>
          )}

          {practiceSurface === 'FIELD' && (
            <label className="inline-flex items-center gap-1.5 text-xs">
              <span className="font-mono text-2xs font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                Field Event
              </span>
              <select
                data-testid="practice-field-event-select"
                value={selectedFieldCode}
                onChange={(e) => setSelectedFieldCode(e.target.value)}
                className="min-h-[36px] rounded-xl ap-card-inset px-2.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
              >
                {PRACTICE_FIELD_EVENTS.map((ev) => (
                  <option key={ev.code} value={ev.code}>
                    {ev.label} ({ev.code})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {saveNotice && (
        <div
          role="status"
          className="rounded-xl ap-status-prime px-4 py-2.5 text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* Active Practice Surface */}
      {practiceSurface === 'TRACK' && (
        <MeetDayTrackInstrument
          item={practiceQueueItem}
          schoolMonogram={schoolMonogram}
          running={running}
          elapsedMs={elapsedMs}
          splitsByRunner={splitsByRunner}
          totalRecordedRunners={totalRecordedRunners}
          isSavingHeat={isSaving}
          maxSplitsOverride={repCount}
          splitLabelsOverride={splitLabels}
          onToggleGun={handleToggleGun}
          onReset={handleReset}
          onDelegateQr={onOpenDelegateTiming}
          onOpenFullStopwatch={() => setPracticeSurface('ADVANCED_STOPWATCH')}
          onTapRunnerSplit={handleTapSplit}
          onUndoRunnerSplit={handleUndoSplit}
          onSaveAndNext={() => void handleSavePracticeSplits()}
          saveAndNextLabel={
            totalRecordedRunners > 0
              ? `Save Practice Splits (${totalRecordedRunners})`
              : 'Save Practice Splits'
          }
        />
      )}

      {practiceSurface === 'FIELD' && (
        <div className="space-y-3">
          <MeetDayFieldInstruments item={practiceQueueItem} />
          <Suspense
            fallback={
              <div className="h-48 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                Loading Practice Field Sheet…
              </div>
            }
          >
            <TracksideFieldEventsSheet
              activeTeam={activeTeam}
              myTeams={myTeams}
              rosterAthletes={filteredAthletes}
              defaultEventGroup={defaultEventGroup}
              distanceUnit={distanceUnit}
              complexityTier={complexityTier}
              onTeamsUpdated={onTeamsUpdated}
            />
          </Suspense>
        </div>
      )}

      {practiceSurface === 'ADVANCED_STOPWATCH' && (
        <Suspense
          fallback={
            <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
              Loading Multi-Pod Stopwatch…
            </div>
          }
        >
          <TracksideStopwatchView
            selfName={primaryAthleteDisplayName}
            selfProfile={selfProfile}
            roster={stopwatchRoster}
            myTeams={myTeams}
            activeTeamId={activeTeam?.brand.teamId || null}
            onSaveStopwatchActivities={onSaveStopwatchActivities}
            onFlushStopwatchOutbox={onFlushStopwatchOutbox}
            onOpenActivitiesTab={() => setPracticeSurface('TRACK')}
            postSaveActionLabel="Back to Today's Practice"
            onOpenRosterModal={onOpenRosterModal}
            onOpenDelegateTiming={onOpenDelegateTiming}
            pendingTimingCount={pendingTimingCount}
            launchPreset={stopwatchLaunchPreset}
            complexityTier={complexityTier}
          />
        </Suspense>
      )}
    </div>
  );
};
