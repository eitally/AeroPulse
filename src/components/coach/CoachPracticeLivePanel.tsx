import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AthleteProfile,
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  DistanceUnit,
  FieldEventCode,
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
import { MobileBottomSheet } from '../MobileBottomSheet';
import { ActionTooltip } from '../ui/ActionTooltip';
import { Check, CheckCircle2, Search, SlidersHorizontal, Target, Timer } from '../icons/PhosphorIcons';

const PRACTICE_LIVE_CLOCK_STORAGE_KEY = 'meetready_practice_live_clock_v1';

interface PersistedPracticeClockState {
  date: string;
  workoutId: string;
  running: boolean;
  startedAtEpochMs: number;
  accumulatedMs: number;
  splitsByRunner: Record<string, number[]>;
}

function readPersistedPracticeClock(todayIso: string): PersistedPracticeClockState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PRACTICE_LIVE_CLOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedPracticeClockState>;
    if (parsed.date !== todayIso) return null;
    return {
      date: todayIso,
      workoutId: typeof parsed.workoutId === 'string' ? parsed.workoutId : '',
      running: Boolean(parsed.running),
      startedAtEpochMs: typeof parsed.startedAtEpochMs === 'number' ? parsed.startedAtEpochMs : 0,
      accumulatedMs: typeof parsed.accumulatedMs === 'number' ? parsed.accumulatedMs : 0,
      splitsByRunner:
        parsed.splitsByRunner && typeof parsed.splitsByRunner === 'object'
          ? parsed.splitsByRunner
          : {},
    };
  } catch {
    return null;
  }
}

function writePersistedPracticeClock(state: PersistedPracticeClockState | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!state) {
      window.localStorage.removeItem(PRACTICE_LIVE_CLOCK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PRACTICE_LIVE_CLOCK_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore quota errors
  }
}

function normalizePracticeFieldCode(code: string): FieldEventCode {
  const c = code.trim().toUpperCase();
  if (c === 'DT' || c === 'DISCUS') return 'DISCUS';
  if (c === 'JT' || c === 'JAVELIN') return 'JAVELIN';
  if (c === 'HT' || c === 'HAMMER') return 'HAMMER';
  if (c === 'LJ' || c === 'TJ' || c === 'HJ' || c === 'PV' || c === 'SP' || c === 'PENT' || c === 'HEPT' || c === 'DEC') {
    return c;
  }
  return 'LJ';
}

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
  const isXcOnlyTeam = activeTeam?.brand?.programDiscipline === 'CROSS_COUNTRY';
  const [practiceSurface, setPracticeSurface] = useState<'TRACK' | 'FIELD' | 'ADVANCED_STOPWATCH'>(
    () => {
      if (isXcOnlyTeam && initialMode === 'FIELD') return 'TRACK';
      if (initialMode) return initialMode;
      return !isXcOnlyTeam && isFieldEventGroup(defaultEventGroup) ? 'FIELD' : 'TRACK';
    }
  );

  useEffect(() => {
    if (isXcOnlyTeam && practiceSurface === 'FIELD') {
      setPracticeSurface('TRACK');
    }
  }, [isXcOnlyTeam, practiceSurface]);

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
  const [athleteSearch, setAthleteSearch] = useState<string>('');
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState<boolean>(false);
  const [showAllPracticeRunners, setShowAllPracticeRunners] = useState<boolean>(false);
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

  const athleteById = useMemo(() => {
    const map = new Map<string, ConnectedAthleteRecord>();
    for (const a of connectedAthletes) {
      map.set(a.id, a);
      if (a.id.startsWith('team-mem-')) {
        map.set(a.id.slice('team-mem-'.length), a);
      }
    }
    return map;
  }, [connectedAthletes]);

  const filteredAthletes = useMemo(() => {
    const q = athleteSearch.trim().toLowerCase();
    return connectedAthletes.filter((a) => {
      if (selectedPod !== 'ALL' && memberPodById.get(a.id) !== selectedPod) return false;
      if (q && !a.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [connectedAthletes, memberPodById, selectedPod, athleteSearch]);

  const DEFAULT_VISIBLE_PRACTICE_ATHLETES = 12;
  const visiblePracticeAthletes = useMemo(
    () =>
      showAllPracticeRunners || filteredAthletes.length <= DEFAULT_VISIBLE_PRACTICE_ATHLETES
        ? filteredAthletes
        : filteredAthletes.slice(0, DEFAULT_VISIBLE_PRACTICE_ATHLETES),
    [filteredAthletes, showAllPracticeRunners]
  );

  const isActiveWorkoutToday = Boolean(
    !activeWorkout || (activeWorkout.date || '').slice(0, 10) === todayIso
  );

  // Multi-set coherent rep distances (respects each set's repDistanceMeters!)
  const repDistancesList = useMemo<number[]>(() => {
    const spec = activeWorkout?.trackSpec;
    if (spec?.sets && spec.sets.length > 0) {
      const list: number[] = [];
      for (const s of spec.sets) {
        const count = Math.max(1, Math.min(24, s.repCount || 1));
        const dist = s.repDistanceMeters || spec.repDistanceMeters || 400;
        for (let i = 0; i < count; i += 1) {
          list.push(dist);
        }
      }
      if (list.length > 0) return list;
    }
    const count =
      spec?.repCount && spec.repCount > 0
        ? Math.min(24, spec.repCount)
        : (() => {
            const match = (activeWorkout?.name || activeWorkout?.workoutSyntax || '').match(
              /(\d+)\s*[x×]\s*\d+/i
            );
            return match ? Math.min(20, Math.max(1, Number(match[1]))) : 4;
          })();
    const dist =
      spec?.repDistanceMeters && spec.repDistanceMeters > 0
        ? spec.repDistanceMeters
        : (() => {
            const match = (activeWorkout?.name || activeWorkout?.workoutSyntax || '').match(
              /\d+\s*[x×]\s*(\d{2,5})m?/i
            );
            return match ? Number(match[1]) : 400;
          })();
    return Array.from({ length: count }, () => dist);
  }, [activeWorkout]);

  const repCount = repDistancesList.length;
  const repDistanceMeters = repDistancesList[0] || 400;
  const splitLabels = useMemo(
    () => repDistancesList.map((d, i) => `Rep ${i + 1} (${d}m)`),
    [repDistancesList]
  );

  // Live Practice Track Clock State (with localStorage crash recovery + WakeLock!)
  const [running, setRunning] = useState<boolean>(() =>
    Boolean(readPersistedPracticeClock(todayIso)?.running)
  );
  const [elapsedMs, setElapsedMs] = useState<number>(() => {
    const saved = readPersistedPracticeClock(todayIso);
    if (!saved) return 0;
    return saved.running && saved.startedAtEpochMs > 0
      ? saved.accumulatedMs + Math.max(0, Date.now() - saved.startedAtEpochMs)
      : saved.accumulatedMs;
  });
  const startedAtRef = useRef<number>(
    (() => {
      const saved = readPersistedPracticeClock(todayIso);
      if (saved?.running && saved.startedAtEpochMs > 0 && typeof performance !== 'undefined') {
        return performance.now() - Math.max(0, Date.now() - saved.startedAtEpochMs);
      }
      return 0;
    })()
  );
  const startedAtEpochRef = useRef<number>(
    readPersistedPracticeClock(todayIso)?.startedAtEpochMs || 0
  );
  const accumulatedRef = useRef<number>(
    readPersistedPracticeClock(todayIso)?.accumulatedMs || 0
  );
  const [splitsByRunner, setSplitsByRunner] = useState<Record<string, number[]>>(
    () => readPersistedPracticeClock(todayIso)?.splitsByRunner || {}
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    const hasSplits = Object.values(splitsByRunner).some((list) => list.length > 0);
    if (!running && accumulatedRef.current === 0 && !hasSplits) {
      writePersistedPracticeClock(null);
      return;
    }
    writePersistedPracticeClock({
      date: todayIso,
      workoutId: activeWorkout?.id || '',
      running,
      startedAtEpochMs: startedAtEpochRef.current,
      accumulatedMs: accumulatedRef.current,
      splitsByRunner,
    });
  }, [todayIso, activeWorkout?.id, running, splitsByRunner]);

  useEffect(() => {
    if (!running || typeof navigator === 'undefined') return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) return;
    let active = true;
    let sentinel: { release: () => Promise<void> } | null = null;
    const acquire = () => {
      nav.wakeLock
        ?.request('screen')
        .then((s) => {
          if (!active) void s.release().catch(() => {});
          else sentinel = s;
        })
        .catch(() => {});
    };
    acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible' && active) acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release().catch(() => {});
    };
  }, [running]);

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
      startedAtEpochRef.current = 0;
      setElapsedMs(accumulatedRef.current);
      setRunning(false);
    } else {
      startedAtRef.current = performance.now();
      startedAtEpochRef.current = Date.now();
      setRunning(true);
    }
  }, [running]);

  const handleReset = useCallback(() => {
    setRunning(false);
    accumulatedRef.current = 0;
    startedAtRef.current = 0;
    startedAtEpochRef.current = 0;
    setElapsedMs(0);
    setSplitsByRunner({});
    setSaveNotice(null);
    writePersistedPracticeClock(null);
  }, []);

  const handleTapSplit = useCallback(
    (entryId: string) => {
      const existing = splitsByRunner[entryId] || [];
      if (existing.length >= repCount) return;

      // Pre-gun tap starts the clock cleanly at 0ms WITHOUT logging a bogus :00.1 ghost split
      if (!running && elapsedMs === 0) {
        startedAtRef.current = performance.now();
        startedAtEpochRef.current = Date.now();
        setRunning(true);
        return;
      }

      const currentMs = running
        ? accumulatedRef.current + (performance.now() - startedAtRef.current)
        : elapsedMs;
      if (running) setElapsedMs(currentMs);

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
      visiblePracticeAthletes.length > 0
        ? visiblePracticeAthletes.map((ath, idx) => {
            const tpSecsPerKm = ath.athleteProfile.thresholdPaceSecsPerKm;
            const targetRepSecs =
              tpSecsPerKm && tpSecsPerKm > 0
                ? (tpSecsPerKm * repDistanceMeters) / 1000
                : null;
            return {
              entryId: ath.id,
              membershipId: ath.id.startsWith('team-mem-')
                ? ath.id.slice('team-mem-'.length)
                : ath.id,
              name: ath.name,
              laneOrHip: memberPodById.get(ath.id)?.slice(0, 3).toUpperCase() || `#${idx + 1}`,
              seedMark: targetRepSecs
                ? `Target ${formatTrackSplitTime(targetRepSecs)} · ${memberPodById.get(ath.id) || 'General'}`
                : memberPodById.get(ath.id)
                  ? `Pod ${memberPodById.get(ath.id)}`
                  : undefined,
            };
          })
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
          ? normalizePracticeFieldCode(selectedFieldCode)
          : `${repDistanceMeters}m`,
      eventLabel:
        practiceSurface === 'FIELD'
          ? normalizePracticeFieldCode(selectedFieldCode)
          : `${repCount} × ${repDistanceMeters}m`,
      divisionLabel: activeWorkout?.name || 'Daily Practice Session',
      heatOrFlightLabel:
        selectedPod === 'ALL'
          ? `${repCount} reps · All Pods (${filteredAthletes.length})`
          : `${selectedPod} · ${repCount} reps (${filteredAthletes.length})`,
      scheduledTimeLabel: activeWorkout?.date || todayIso,
      hasDelayApplied: false,
      sortMinutes: 0,
      catalogOrder: 0,
      athletes: runners,
    };
  }, [
    activeWorkout,
    filteredAthletes.length,
    visiblePracticeAthletes,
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
        const totalDist = repDistancesList
          .slice(0, cum.length)
          .reduce((sum, d) => sum + d, 0) || repDistanceMeters * cum.length;
        const matchedAthlete = athleteById.get(ath.entryId);
        const athleteThresholdPace =
          matchedAthlete?.athleteProfile.thresholdPaceSecsPerKm ||
          selfProfile.thresholdPaceSecsPerKm ||
          250;
        const athleteLthr =
          matchedAthlete?.athleteProfile.lthr || selfProfile.lthr || 172;
        const athleteMaxHr =
          matchedAthlete?.athleteProfile.maxHr || selfProfile.maxHr || 192;
        const distinctDists = Array.from(new Set(repDistancesList.slice(0, cum.length)));
        const repSummaryLabel =
          distinctDists.length === 1
            ? `${cum.length}×${distinctDists[0]}m Practice`
            : `${cum.length} Multi-Set Reps (${totalDist}m) Practice`;
        const act = synthesizeOfficialRaceActivity(
          {
            id: `practice-${todayIso}-${ath.entryId}-${Date.now()}`,
            date: todayIso,
            meetName: activeWorkout?.name || 'Track Practice',
            eventLabel: repSummaryLabel,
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
          athleteLthr,
          athleteMaxHr
        );
        return {
          runnerId: ath.entryId,
          runnerName: ath.name,
          isSelf: ath.entryId === 'SELF',
          isWalkOn: false,
          activity: {
            ...act,
            type: 'Run',
            officialRaceData: act.officialRaceData
              ? {
                  ...act.officialRaceData,
                  meetName: `${act.officialRaceData.meetName} (T-Pace ${Math.round(athleteThresholdPace)}s/km)`,
                }
              : act.officialRaceData,
          },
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

  const activeMobileFilterCount =
    (selectedPod !== 'ALL' ? 1 : 0) + (athleteSearch.trim() ? 1 : 0);

  return (
    <div data-testid="coach-practice-live-panel" className="space-y-2.5 md:space-y-4">
      {/* Unified Today's Practice Header: 1-line Mobile Top Bar + Sheet / Full Desktop Toolbar */}
      <div className="mr-open-surface mr-mobile-flat-card px-2.5 py-2 md:p-5 md:space-y-3.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="hidden md:block min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full ap-status-info font-mono text-2xs font-semibold">
                {isActiveWorkoutToday
                  ? `Today's Practice · ${todayIso}`
                  : `Recent Workout · ${(activeWorkout?.date || '').slice(0, 10)}`}
              </span>
              {activeWorkout && (
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk truncate">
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
            className="mr-segmented-control min-w-0 shrink"
          >
            <ActionTooltip tip="Time track intervals and repeats with our live oval chronometer and tap-to-split lane strips.">
              <button
                type="button"
                role="tab"
                data-testid="practice-mode-track"
                aria-selected={practiceSurface === 'TRACK'}
                onClick={() => setPracticeSurface('TRACK')}
                className="mr-segmented-btn min-h-[44px] md:min-h-[34px] px-2.5 md:px-3"
              >
                <Timer className="w-3.5 h-3.5 shrink-0" />
                <span className="md:hidden">{isXcOnlyTeam ? 'Timer' : 'Track'}</span>
                <span className="hidden md:inline">
                  {isXcOnlyTeam ? 'Practice Timer' : 'Track Timer'}
                </span>
              </button>
            </ActionTooltip>
            {!isXcOnlyTeam && (
              <ActionTooltip tip="Record practice jumps, throws, and vault progressions with voice dictation and crossbar tracking.">
                <button
                  type="button"
                  role="tab"
                  data-testid="practice-mode-field"
                  aria-selected={practiceSurface === 'FIELD'}
                  onClick={() => setPracticeSurface('FIELD')}
                  className="mr-segmented-btn min-h-[44px] md:min-h-[34px] px-2.5 md:px-3"
                >
                  <Target className="w-3.5 h-3.5 shrink-0" />
                  <span className="md:hidden">Field</span>
                  <span className="hidden md:inline">Field Marks</span>
                </button>
              </ActionTooltip>
            )}
            <ActionTooltip tip="Switch to multi-pod staggered waves, finish chute queue, and lane/weather physics stopwatch.">
              <button
                type="button"
                role="tab"
                data-testid="practice-mode-advanced"
                aria-selected={practiceSurface === 'ADVANCED_STOPWATCH'}
                onClick={() => setPracticeSurface('ADVANCED_STOPWATCH')}
                className="mr-segmented-btn min-h-[44px] md:min-h-[34px] px-2.5 md:px-3"
              >
                <span className="md:hidden">Waves</span>
                <span className="hidden md:inline">Multi-Pod Waves</span>
              </button>
            </ActionTooltip>
          </div>

          <button
            type="button"
            data-testid="mobile-practice-filter-btn"
            onClick={() => setShowMobileFilterSheet(true)}
            className="md:hidden ap-btn-secondary rounded-full !min-h-[44px] px-3 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 ap-text-brand shrink-0" />
            <span>Filter</span>
            {activeMobileFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-ap-clay text-[#F6F3EC] font-mono text-2xs leading-none">
                {activeMobileFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Mobile (<768px) 1-line Today's Workout Summary */}
        <div className="md:hidden flex items-center justify-between gap-2 pt-1.5 mt-1.5 border-t border-[var(--mr-wb-hairline)] text-xs min-w-0">
          <span className="font-bold text-ap-ink dark:text-ap-chalk truncate min-w-0">
            {activeWorkout?.name || "Today's Practice"}
          </span>
          <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark tabular-nums shrink-0">
            {practiceSurface === 'FIELD'
              ? `${selectedFieldCode} · ${filteredAthletes.length} ath`
              : `${repCount}×${repDistanceMeters}m · ${
                  selectedPod === 'ALL' ? `${filteredAthletes.length} ath` : selectedPod
                }`}
          </span>
        </div>

        {/* Desktop (md+) Workout Selector + Training Pod Filter */}
        <div className="hidden md:flex flex-wrap items-center gap-2.5 pt-3 border-t border-black/[0.05] dark:border-white/[0.06]">
          {practiceWorkouts.length > 0 ? (
            <label className="flex items-center gap-1.5 text-xs max-w-full min-w-0">
              <span className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark shrink-0">
                Workout
              </span>
              <select
                data-testid="practice-workout-select"
                value={activeWorkout?.id || ''}
                onChange={(e) => {
                  setSelectedWorkoutId(e.target.value);
                  handleReset();
                }}
                className="min-w-0 max-w-full flex-1 sm:flex-none truncate min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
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
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-semibold cursor-pointer"
            >
              + Create Today&apos;s Workout
            </button>
          )}

          {podOptions.length > 0 && practiceSurface !== 'ADVANCED_STOPWATCH' && (
            <label className="inline-flex items-center gap-1.5 text-xs">
              <span className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                Pod
              </span>
              <select
                data-testid="practice-pod-filter"
                value={selectedPod}
                onChange={(e) => {
                  setSelectedPod(e.target.value);
                  setShowAllPracticeRunners(false);
                }}
                className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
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

          {practiceSurface !== 'ADVANCED_STOPWATCH' && connectedAthletes.length > 0 && (
            <div className="relative min-w-[170px] flex-1 max-w-[240px]">
              <Search className="w-3.5 h-3.5 text-ap-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                data-testid="practice-athlete-search"
                aria-label="Filter practice athletes by name"
                value={athleteSearch}
                onChange={(e) => setAthleteSearch(e.target.value)}
                placeholder={`Search ${filteredAthletes.length} athletes…`}
                className="w-full min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] pl-8.5 pr-3 text-xs font-medium text-ap-ink dark:text-ap-chalk focus:outline-none focus:ring-2 focus:ring-[var(--ap-school-accent)]/30"
              />
            </div>
          )}

          {practiceSurface === 'FIELD' && (
            <label className="inline-flex items-center gap-1.5 text-xs">
              <span className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                Field Event
              </span>
              <select
                data-testid="practice-field-event-select"
                value={selectedFieldCode}
                onChange={(e) => setSelectedFieldCode(e.target.value)}
                className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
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
        <div className="space-y-2.5">
          <MeetDayTrackInstrument
            item={practiceQueueItem}
            schoolMonogram={schoolMonogram}
            running={running}
            elapsedMs={elapsedMs}
            splitsByRunner={splitsByRunner}
            totalRecordedRunners={totalRecordedRunners}
            isSavingHeat={isSaving}
            isPracticeMode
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
          {filteredAthletes.length > DEFAULT_VISIBLE_PRACTICE_ATHLETES && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--mr-wb-hairline)] md:border-t-0 md:rounded-xl md:ap-card-inset px-1 md:px-3.5 py-2 text-xs">
              <span className="font-mono text-ap-muted dark:text-ap-muted-dark">
                Showing {visiblePracticeAthletes.length} of {filteredAthletes.length} athletes
              </span>
              <button
                type="button"
                data-testid="practice-show-all-athletes-btn"
                onClick={() => setShowAllPracticeRunners((v) => !v)}
                className="ap-btn-secondary rounded-full min-h-[44px] md:!min-h-[34px] px-3 text-xs font-bold cursor-pointer"
              >
                {showAllPracticeRunners
                  ? `Collapse to ${DEFAULT_VISIBLE_PRACTICE_ATHLETES}`
                  : `Show all ${filteredAthletes.length} athletes`}
              </button>
            </div>
          )}
        </div>
      )}

      {practiceSurface === 'FIELD' && (
        <Suspense
          fallback={
            <div className="h-48 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
              Loading Practice Field Sheet…
            </div>
          }
        >
          <TracksideFieldEventsSheet
            key={selectedFieldCode}
            activeTeam={activeTeam}
            myTeams={myTeams}
            rosterAthletes={filteredAthletes}
            defaultEventGroup={defaultEventGroup}
            distanceUnit={distanceUnit}
            complexityTier={complexityTier}
            externalEventCode={normalizePracticeFieldCode(selectedFieldCode)}
            externalFlightAthletes={filteredAthletes.map((a) => ({
              membershipId: a.id.startsWith('team-mem-') ? a.id.slice('team-mem-'.length) : a.id,
              athleteName: a.name,
            }))}
            externalMeetContext={{
              meetTitle: activeWorkout?.name || 'Daily Practice Session',
              meetDate: todayIso,
              flightLabel: selectedPod === 'ALL' ? 'Practice Flight' : selectedPod,
              isCompetition: false,
            }}
            onTeamsUpdated={onTeamsUpdated}
          />
        </Suspense>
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
      <MobileBottomSheet
        isOpen={showMobileFilterSheet}
        onClose={() => setShowMobileFilterSheet(false)}
        testId="mobile-practice-filter-sheet"
        title="Practice Filter & Waves"
        subtitle={activeWorkout?.name || "Today's Practice"}
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowMobileFilterSheet(false);
                onOpenBuildWorkout();
              }}
              className="ap-btn-secondary rounded-full flex-1 min-h-[44px] text-xs font-semibold cursor-pointer"
            >
              Build / Edit Plan
            </button>
            <button
              type="button"
              onClick={() => setShowMobileFilterSheet(false)}
              className="ap-btn-primary rounded-full flex-1 min-h-[44px] text-xs font-bold cursor-pointer"
            >
              Done
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark">
              Timing Instrument
            </div>
            <div className="mr-mobile-divider-list">
              {(
                [
                  {
                    id: 'TRACK' as const,
                    label: isXcOnlyTeam ? 'Practice Timer' : 'Track Timer',
                    desc: 'Live oval clock & tap-to-split lane rows',
                  },
                  ...(!isXcOnlyTeam
                    ? [
                        {
                          id: 'FIELD' as const,
                          label: 'Field Marks',
                          desc: 'Jumps, throws & vault progression sheet',
                        },
                      ]
                    : []),
                  {
                    id: 'ADVANCED_STOPWATCH' as const,
                    label: 'Multi-Pod Waves',
                    desc: 'Staggered waves, finish chute & lane physics',
                  },
                ]
              ).map((opt) => {
                const active = practiceSurface === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPracticeSurface(opt.id);
                      setShowMobileFilterSheet(false);
                    }}
                    className="mr-mobile-divider-row w-full text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ap-ink dark:text-ap-chalk">
                        {opt.label}
                      </div>
                      <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
                        {opt.desc}
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 ap-text-brand shrink-0" weight="bold" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-3">
            {practiceWorkouts.length > 0 ? (
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold text-ap-muted dark:text-ap-muted-dark">
                  Today&apos;s Workout
                </span>
                <select
                  data-testid="mobile-practice-workout-select"
                  value={activeWorkout?.id || ''}
                  onChange={(e) => {
                    setSelectedWorkoutId(e.target.value);
                    handleReset();
                  }}
                  className="w-full min-h-[44px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-sm font-semibold text-ap-ink dark:text-ap-chalk"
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
                onClick={() => {
                  setShowMobileFilterSheet(false);
                  onOpenBuildWorkout();
                }}
                className="ap-btn-secondary rounded-full w-full min-h-[44px] px-4 text-xs font-semibold cursor-pointer"
              >
                + Create Today&apos;s Workout
              </button>
            )}

            {podOptions.length > 0 && practiceSurface !== 'ADVANCED_STOPWATCH' && (
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold text-ap-muted dark:text-ap-muted-dark">
                  Training Pod
                </span>
                <select
                  data-testid="mobile-practice-pod-filter"
                  value={selectedPod}
                  onChange={(e) => {
                    setSelectedPod(e.target.value);
                    setShowAllPracticeRunners(false);
                  }}
                  className="w-full min-h-[44px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-sm font-semibold text-ap-ink dark:text-ap-chalk"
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

            {practiceSurface !== 'ADVANCED_STOPWATCH' && connectedAthletes.length > 0 && (
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold text-ap-muted dark:text-ap-muted-dark">
                  Find Athlete
                </span>
                <div className="relative">
                  <Search className="w-4 h-4 text-ap-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    data-testid="mobile-practice-athlete-search"
                    aria-label="Filter practice athletes by name"
                    value={athleteSearch}
                    onChange={(e) => setAthleteSearch(e.target.value)}
                    placeholder={`Search ${filteredAthletes.length} athletes…`}
                    className="w-full min-h-[44px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] pl-9 pr-3 text-sm font-medium text-ap-ink dark:text-ap-chalk focus:outline-none focus:ring-2 focus:ring-[var(--ap-school-accent)]/30"
                  />
                </div>
              </label>
            )}

            {practiceSurface === 'FIELD' && (
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold text-ap-muted dark:text-ap-muted-dark">
                  Field Event
                </span>
                <select
                  data-testid="mobile-practice-field-event-select"
                  value={selectedFieldCode}
                  onChange={(e) => setSelectedFieldCode(e.target.value)}
                  className="w-full min-h-[44px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-sm font-semibold text-ap-ink dark:text-ap-chalk"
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
      </MobileBottomSheet>
    </div>
  );
};
