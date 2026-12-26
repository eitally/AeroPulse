import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Trophy,
} from '../icons/PhosphorIcons';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import {
  buildMeetDayOrderOfEvents,
  eventMatchesCoachGroups,
  formatMeetShortDate,
  type MeetDayQueueItem,
  type ScheduledMeetItem,
} from '../../utils/meetDayScheduleHelpers';
import {
  formatHandTimedTenths,
  roundHandTimeUpToTenth,
  synthesizeOfficialRaceActivity,
} from '../../utils/officialRaceSynthesizer';
import type { MeetEntryRecord } from '../../physiology/meetDayOpsEngine';
import type {
  AthleteProfile,
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  DistanceUnit,
  FieldEventCode,
  MeetSeedingAuthority,
  TeamEventRsvpRecord,
  TeamEventRsvpStatus,
  TeamEventTravelMode,
  TeamSummaryWithRole,
} from '../../types';
import type { SaveTeamEventInput } from '../../utils/teamEventsApi';
import type {
  SavedStopwatchEntry,
  TracksideStopwatchLaunchPreset,
} from '../TracksideStopwatchView';
import type { CoachDelegateTimingPreset } from '../stopwatch/CoachDelegateTimingModal';
import type { StopwatchSaveResult } from '../../utils/stopwatchTeamSync';
import { formatClockTenths, MeetDayTrackInstrument } from './MeetDayTrackInstrument';
import { getRaceEventSplitConfig } from '../../utils/splitTimeFormat';

const MEETDAY_LIVE_CLOCK_STORAGE_KEY = 'meetready_meetday_live_clock_v1';

interface PersistedMeetDayClockState {
  meetId: string;
  runningTrackHeatId: string | null;
  running: boolean;
  startedAtEpochMs: number;
  accumulatedMs: number;
  splitsByRunner: Record<string, number[]>;
}

function readPersistedMeetDayClock(meetId?: string): PersistedMeetDayClockState | null {
  if (typeof window === 'undefined' || !meetId) return null;
  try {
    const raw = window.localStorage.getItem(MEETDAY_LIVE_CLOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedMeetDayClockState>;
    if (parsed.meetId !== meetId) return null;
    return {
      meetId,
      runningTrackHeatId: typeof parsed.runningTrackHeatId === 'string' ? parsed.runningTrackHeatId : null,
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

function writePersistedMeetDayClock(state: PersistedMeetDayClockState | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!state) {
      window.localStorage.removeItem(MEETDAY_LIVE_CLOCK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(MEETDAY_LIVE_CLOCK_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore quota errors
  }
}

function normalizeMeetFieldEventCode(raw: string): FieldEventCode {
  const c = raw.trim().toUpperCase();
  if (c === 'DT' || c === 'DISCUS') return 'DISCUS';
  if (c === 'JT' || c === 'JAVELIN') return 'JAVELIN';
  if (c === 'HT' || c === 'HAMMER') return 'HAMMER';
  if (c === 'LJ' || c === 'TJ' || c === 'HJ' || c === 'PV' || c === 'SP' || c === 'PENT' || c === 'HEPT' || c === 'DEC') {
    return c;
  }
  return 'LJ';
}

const TracksideFieldEventsSheet = lazyWithRetry(
  () =>
    import('../track/TracksideFieldEventsSheet').then((m) => ({
      default: m.TracksideFieldEventsSheet,
    })),
  { chunkKey: 'TracksideFieldEventsSheet', restoreTab: 'coach' }
);

const CoachMeetLogisticsPanel = lazyWithRetry(
  () =>
    import('./CoachMeetLogisticsPanel').then((m) => ({
      default: m.CoachMeetLogisticsPanel,
    })),
  { chunkKey: 'CoachMeetLogisticsPanel', restoreTab: 'coach' }
);

export interface CoachMeetDayConsoleProps {
  meets: ScheduledMeetItem[];
  selectedMeet: ScheduledMeetItem | null;
  onSelectMeet: (meetId: string) => void;
  onBackToPlanning: () => void;
  onOpenMobileSwitch?: () => void;
  entries: MeetEntryRecord[];
  partitionByDivision: boolean;
  meetDelayMinutes: number;
  seedingAuthority: MeetSeedingAuthority;
  allowedEventGroups?: CoachEventGroup[] | null;
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  connectedAthletes: ConnectedAthleteRecord[];
  selfProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  complexityTier: CoachComplexityTier;
  todayIso?: string;
  rsvps?: TeamEventRsvpRecord[];
  photoOptOutAthleteNames?: string[];
  isSavingTeamEvent?: boolean;
  onSaveTeamEvent?: (
    input: SaveTeamEventInput
  ) => Promise<{ photoReleaseOptOutNames?: string[] } | void>;
  onSubmitAthleteRsvp?: (params: {
    eventId: string;
    membershipId: string;
    status: TeamEventRsvpStatus;
    travelMode?: TeamEventTravelMode;
  }) => Promise<boolean>;
  onDeleteMeetEvent?: (eventId: string) => Promise<void>;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onSaveStopwatchActivities: (
    entries: SavedStopwatchEntry[]
  ) => Promise<StopwatchSaveResult> | StopwatchSaveResult | number;
  onLaunchStopwatchPreset: (preset: TracksideStopwatchLaunchPreset) => void;
  onDelegateEventTimer: (preset: CoachDelegateTimingPreset) => void;
}

export const CoachMeetDayConsole: React.FC<CoachMeetDayConsoleProps> = ({
  meets,
  selectedMeet,
  onSelectMeet,
  onBackToPlanning,
  onOpenMobileSwitch,
  entries,
  partitionByDivision,
  meetDelayMinutes,
  seedingAuthority,
  allowedEventGroups = null,
  activeTeam,
  myTeams,
  connectedAthletes,
  selfProfile,
  distanceUnit,
  complexityTier,
  todayIso,
  rsvps = [],
  photoOptOutAthleteNames = [],
  isSavingTeamEvent = false,
  onSaveTeamEvent,
  onSubmitAthleteRsvp,
  onDeleteMeetEvent,
  onTeamsUpdated,
  onSaveStopwatchActivities,
  onLaunchStopwatchPreset,
  onDelegateEventTimer,
}) => {
  const [queueFilter, setQueueFilter] = useState<'ALL' | 'TRACK' | 'FIELD'>('ALL');
  const [selectedQueueId, setSelectedQueueId] = useState<string | null>(null);
  const [completedHeatIds, setCompletedHeatIds] = useState<Record<string, boolean>>({});
  const [showMobileEventList, setShowMobileEventList] = useState(false);
  const [showHostToolsDrawer, setShowHostToolsDrawer] = useState(false);

  // Concurrent-Safe Live Track Clock State (survives switching over to a Field Flight & reloads!)
  const [runningTrackHeatId, setRunningTrackHeatId] = useState<string | null>(() => {
    const saved = readPersistedMeetDayClock(selectedMeet?.id);
    return saved?.runningTrackHeatId || null;
  });
  const [running, setRunning] = useState<boolean>(() => {
    const saved = readPersistedMeetDayClock(selectedMeet?.id);
    return Boolean(saved?.running);
  });
  const [elapsedMs, setElapsedMs] = useState<number>(() => {
    const saved = readPersistedMeetDayClock(selectedMeet?.id);
    if (!saved) return 0;
    return saved.running && saved.startedAtEpochMs > 0
      ? saved.accumulatedMs + Math.max(0, Date.now() - saved.startedAtEpochMs)
      : saved.accumulatedMs;
  });
  const startedAtPerfRef = useRef<number>(
    (() => {
      const saved = readPersistedMeetDayClock(selectedMeet?.id);
      if (saved?.running && saved.startedAtEpochMs > 0 && typeof performance !== 'undefined') {
        return performance.now() - Math.max(0, Date.now() - saved.startedAtEpochMs);
      }
      return 0;
    })()
  );
  const startedAtEpochRef = useRef<number>(
    readPersistedMeetDayClock(selectedMeet?.id)?.startedAtEpochMs || 0
  );
  const accumulatedMsRef = useRef<number>(
    readPersistedMeetDayClock(selectedMeet?.id)?.accumulatedMs || 0
  );
  const [splitsByRunner, setSplitsByRunner] = useState<Record<string, number[]>>(
    () => readPersistedMeetDayClock(selectedMeet?.id)?.splitsByRunner || {}
  );
  const [isSavingHeat, setIsSavingHeat] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Persist active clock & splits to localStorage so mobile screen locks/reloads never lose live heat splits
  useEffect(() => {
    if (!selectedMeet?.id) return;
    const hasSplits = Object.values(splitsByRunner).some((list) => list.length > 0);
    if (!running && accumulatedMsRef.current === 0 && !hasSplits) {
      writePersistedMeetDayClock(null);
      return;
    }
    writePersistedMeetDayClock({
      meetId: selectedMeet.id,
      runningTrackHeatId,
      running,
      startedAtEpochMs: startedAtEpochRef.current,
      accumulatedMs: accumulatedMsRef.current,
      splitsByRunner,
    });
  }, [selectedMeet?.id, runningTrackHeatId, running, splitsByRunner]);

  // Keep mobile screen awake while live track clock is running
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
          if (!active) {
            void s.release().catch(() => {});
          } else {
            sentinel = s;
          }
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

  const allQueueItems = useMemo<MeetDayQueueItem[]>(
    () =>
      buildMeetDayOrderOfEvents({
        entries,
        partitionByDivision,
        meetDelayMinutes,
        seedingAuthority,
      }),
    [entries, partitionByDivision, meetDelayMinutes, seedingAuthority]
  );

  // Default to the coach's own event group(s) when scoped
  const scopedQueueItems = useMemo(
    () => allQueueItems.filter((q) => eventMatchesCoachGroups(q.eventCode, allowedEventGroups)),
    [allQueueItems, allowedEventGroups]
  );

  const queueItems = scopedQueueItems.length > 0 ? scopedQueueItems : allQueueItems;

  const trackCount = useMemo(
    () => queueItems.filter((q) => q.kind === 'TRACK').length,
    [queueItems]
  );
  const fieldCount = useMemo(
    () => queueItems.filter((q) => q.kind === 'FIELD').length,
    [queueItems]
  );

  const visibleQueueItems = useMemo(() => {
    if (queueFilter === 'ALL') return queueItems;
    return queueItems.filter((q) => q.kind === queueFilter);
  }, [queueItems, queueFilter]);

  const activeItem = useMemo<MeetDayQueueItem | null>(() => {
    if (visibleQueueItems.length === 0) return queueItems[0] || null;
    return (
      visibleQueueItems.find((q) => q.id === selectedQueueId) ||
      visibleQueueItems[0] ||
      queueItems[0] ||
      null
    );
  }, [visibleQueueItems, queueItems, selectedQueueId]);

  const runningTrackItem = useMemo(
    () => (runningTrackHeatId ? allQueueItems.find((q) => q.id === runningTrackHeatId) || null : null),
    [allQueueItems, runningTrackHeatId]
  );

  const isViewingRunningTrackHeat =
    activeItem?.kind === 'TRACK' &&
    (!runningTrackHeatId || runningTrackHeatId === activeItem.id);

  // High-resolution rAF timer loop (keeps ticking even when coach peeks at a Field Flight!)
  useEffect(() => {
    if (!running) return;
    let rafId = 0;
    const tick = () => {
      const now = performance.now();
      setElapsedMs(accumulatedMsRef.current + (now - startedAtPerfRef.current));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [running]);

  const resetTimer = useCallback(() => {
    setRunning(false);
    setRunningTrackHeatId(null);
    accumulatedMsRef.current = 0;
    startedAtPerfRef.current = 0;
    startedAtEpochRef.current = 0;
    setElapsedMs(0);
    setSplitsByRunner({});
    writePersistedMeetDayClock(null);
  }, []);

  const handleSelectQueueItem = (item: MeetDayQueueItem) => {
    setShowMobileEventList(false);
    if (item.id === activeItem?.id) return;
    setSaveFeedback(null);
    // CRITICAL CONCURRENCY SAFETY:
    // Switching to a FIELD flight NEVER resets a running TRACK clock!
    if (item.kind === 'TRACK' && runningTrackHeatId && item.id !== runningTrackHeatId && !running && elapsedMs === 0) {
      resetTimer();
    }
    setSelectedQueueId(item.id);
  };

  const handleToggleGun = () => {
    if (!activeItem || activeItem.kind !== 'TRACK') return;
    setSaveFeedback(null);
    if (runningTrackHeatId && runningTrackHeatId !== activeItem.id) {
      // Starting a brand-new track heat resets the previous completed/paused one
      accumulatedMsRef.current = 0;
      setSplitsByRunner({});
    }
    setRunningTrackHeatId(activeItem.id);
    if (running) {
      accumulatedMsRef.current += performance.now() - startedAtPerfRef.current;
      startedAtEpochRef.current = 0;
      setElapsedMs(accumulatedMsRef.current);
      setRunning(false);
    } else {
      startedAtPerfRef.current = performance.now();
      startedAtEpochRef.current = Date.now();
      setRunning(true);
    }
  };

  const handleTapRunnerSplit = (entryId: string) => {
    if (!activeItem || activeItem.kind !== 'TRACK') return;
    const maxSplits = getRaceEventSplitConfig(activeItem.eventCode).maxSplits;
    const isSwitchingHeats = Boolean(runningTrackHeatId && runningTrackHeatId !== activeItem.id);
    const existingForRunner = isSwitchingHeats ? [] : splitsByRunner[entryId] || [];
    if (existingForRunner.length >= maxSplits) {
      return;
    }
    if (isSwitchingHeats) {
      accumulatedMsRef.current = 0;
      setSplitsByRunner({});
    }
    setRunningTrackHeatId(activeItem.id);

    // Pre-gun tap starts the clock cleanly at 0ms WITHOUT logging a bogus :00.1 ghost split
    if (!running && elapsedMs === 0) {
      startedAtPerfRef.current = performance.now();
      startedAtEpochRef.current = Date.now();
      setRunning(true);
      return;
    }

    const currentMs = running
      ? accumulatedMsRef.current + (performance.now() - startedAtPerfRef.current)
      : elapsedMs;
    if (running) setElapsedMs(currentMs);

    const splitSecs = Math.max(0.1, Math.round((currentMs / 1000) * 100) / 100);
    setSplitsByRunner((prev) => {
      const current = prev[entryId] || [];
      if (current.length >= maxSplits) return prev;
      return {
        ...prev,
        [entryId]: [...current, splitSecs],
      };
    });
  };

  const handleUndoRunnerSplit = (entryId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSplitsByRunner((prev) => {
      const list = prev[entryId] || [];
      if (list.length === 0) return prev;
      return { ...prev, [entryId]: list.slice(0, -1) };
    });
  };

  const totalRecordedRunners = useMemo(() => {
    if (!activeItem || !isViewingRunningTrackHeat) return 0;
    return activeItem.athletes.filter((a) => (splitsByRunner[a.entryId] || []).length > 0).length;
  }, [activeItem, isViewingRunningTrackHeat, splitsByRunner]);

  const handleSaveAndNextEvent = async () => {
    if (!activeItem || !selectedMeet || isSavingHeat) return;

    if (running) {
      accumulatedMsRef.current += performance.now() - startedAtPerfRef.current;
      setElapsedMs(accumulatedMsRef.current);
      setRunning(false);
    }

    const timedAthletes = activeItem.athletes.filter(
      (a) => (splitsByRunner[a.entryId] || []).length > 0
    );

    if (timedAthletes.length > 0) {
      setIsSavingHeat(true);
      try {
        const splitConfig = getRaceEventSplitConfig(activeItem.eventCode);
        const distanceMeters = splitConfig.distanceMeters;
        const eventLabel = splitConfig.eventCode;
        const rosterByMember = new Map<string, ConnectedAthleteRecord>();
        for (const ath of connectedAthletes) {
          rosterByMember.set(ath.id, ath);
          if (ath.id.startsWith('team-mem-')) {
            rosterByMember.set(ath.id.slice('team-mem-'.length), ath);
          }
        }

        const saveEntries: SavedStopwatchEntry[] = [];
        const nowStamp = Date.now();

        for (const ath of timedAthletes) {
          const cumulativeSplits = splitsByRunner[ath.entryId] || [];
          const lapDeltas = cumulativeSplits.map((cum, idx) =>
            idx === 0 ? cum : Math.max(0.1, Math.round((cum - cumulativeSplits[idx - 1]) * 100) / 100)
          );

          // Relay quartets: emit a separate saved entry for EACH leg attributed to that leg's athlete + exact leg distance
          if (splitConfig.isRelay && ath.relayLegs && ath.relayLegs.length > 0) {
            const legsToSave = Math.min(cumulativeSplits.length, ath.relayLegs.length);
            for (let legIdx = 0; legIdx < legsToSave; legIdx += 1) {
              const leg = ath.relayLegs[legIdx];
              const legSplitSecs = lapDeltas[legIdx] || 0;
              if (legSplitSecs <= 0) continue;
              const legDist =
                splitConfig.legDistancesMeters?.[legIdx] ||
                Math.max(100, Math.round(distanceMeters / 4));
              const legSplitStep: 60 | 100 | 200 | 400 | 1000 =
                legDist <= 100 ? 100 : legDist <= 400 ? 200 : 400;
              const matchedLegRoster = leg.membershipId
                ? rosterByMember.get(leg.membershipId)
                : undefined;
              const legRunnerId =
                matchedLegRoster?.id ||
                (leg.membershipId
                  ? `team-mem-${leg.membershipId}`
                  : `walkon-${ath.entryId}-leg${leg.legOrder}`);

              const legHandTimedSecs = roundHandTimeUpToTenth(legSplitSecs);
              const legActivity = synthesizeOfficialRaceActivity(
                {
                  id: `meetday-${selectedMeet.id}-${ath.entryId}-leg${leg.legOrder}-${nowStamp}`,
                  date: selectedMeet.date,
                  meetName: `${selectedMeet.title} · ${activeItem.heatOrFlightLabel}`,
                  eventLabel: `${splitConfig.eventCode} Leg ${leg.legOrder} (${legDist}m)`,
                  eventDistanceMeters: legDist,
                  fatTimeSecs: legHandTimedSecs,
                  displayFatTime: formatHandTimedTenths(legHandTimedSecs),
                  platform: 'MeetReady Stopwatch',
                  timingMethod: 'HAND',
                  handTimedTotalSecs: legHandTimedSecs,
                  trackType: 'OUTDOOR_400M',
                  lapSplitDistanceMeters: legSplitStep,
                  lapSplitsSecs: [legHandTimedSecs],
                  splitsEstimated: false,
                  includeWarmupCooldown: false,
                },
                matchedLegRoster?.athleteProfile.lthr || selfProfile.lthr || 172,
                matchedLegRoster?.athleteProfile.maxHr || selfProfile.maxHr || 192
              );

              saveEntries.push({
                runnerId: legRunnerId,
                runnerName: leg.athleteName,
                activity: legActivity,
              });
            }
            continue;
          }

          const finalTimeSecs = cumulativeSplits[cumulativeSplits.length - 1] || 0;
          const handTimedTotalSecs = roundHandTimeUpToTenth(finalTimeSecs);
          const matchedRoster = ath.membershipId ? rosterByMember.get(ath.membershipId) : undefined;
          const runnerId =
            matchedRoster?.id ||
            (ath.membershipId ? `team-mem-${ath.membershipId}` : `walkon-${ath.entryId}`);

          // 5000m uses 400m oval lap splits (matching 400m split labels), never 1000m
          const splitDist: 60 | 100 | 200 | 400 | 1000 =
            distanceMeters <= 100
              ? 100
              : distanceMeters <= 400
                ? 200
                : 400;

          const activity = synthesizeOfficialRaceActivity(
            {
              id: `meetday-${selectedMeet.id}-${ath.entryId}-${nowStamp}`,
              date: selectedMeet.date,
              meetName: `${selectedMeet.title} · ${activeItem.heatOrFlightLabel}`,
              eventLabel,
              eventDistanceMeters: distanceMeters,
              fatTimeSecs: handTimedTotalSecs,
              displayFatTime: formatHandTimedTenths(handTimedTotalSecs),
              platform: 'MeetReady Stopwatch',
              timingMethod: 'HAND',
              handTimedTotalSecs,
              trackType: 'OUTDOOR_400M',
              lapSplitDistanceMeters: splitDist,
              lapSplitsSecs: lapDeltas,
              splitsEstimated: false,
              includeWarmupCooldown: false,
            },
            matchedRoster?.athleteProfile.lthr || selfProfile.lthr || 172,
            matchedRoster?.athleteProfile.maxHr || selfProfile.maxHr || 192
          );

          saveEntries.push({
            runnerId,
            runnerName: ath.name,
            activity,
          });
        }

        await onSaveStopwatchActivities(saveEntries);
        setCompletedHeatIds((prev) => ({ ...prev, [activeItem.id]: true }));
        setSaveFeedback(
          `Saved ${saveEntries.length} ${activeItem.eventCode} race mark${saveEntries.length === 1 ? '' : 's'} to MeetReady.`
        );
      } finally {
        setIsSavingHeat(false);
      }
    } else {
      setCompletedHeatIds((prev) => ({ ...prev, [activeItem.id]: true }));
      setSaveFeedback(`Marked ${activeItem.eventCode} (${activeItem.heatOrFlightLabel}) complete.`);
    }

    const currentIdx = queueItems.findIndex((q) => q.id === activeItem.id);
    const nextItem =
      queueItems.slice(currentIdx + 1).find((q) => !completedHeatIds[q.id]) ||
      queueItems.find((q) => q.id !== activeItem.id && !completedHeatIds[q.id]) ||
      null;

    resetTimer();
    if (nextItem) {
      setSelectedQueueId(nextItem.id);
    }
  };

  if (!selectedMeet) {
    return (
      <section
        data-testid="coach-meet-day-empty"
        className="rounded-2xl liquid-glass p-6 text-center space-y-3"
      >
        <Trophy className="w-8 h-8 ap-text-brand mx-auto" />
        <h2 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
          No Scheduled Meets Yet
        </h2>
        <p className="text-sm text-ap-muted dark:text-ap-muted-dark max-w-md mx-auto">
          Schedule a meet and add athlete entries in Meet Planning first. Meet Day will
          automatically load your heats, flights, and live race timer here.
        </p>
        <button
          type="button"
          onClick={onBackToPlanning}
          className="ap-btn-primary rounded-full !min-h-[44px] px-4 py-2 text-xs font-bold cursor-pointer"
        >
          Go to Meet Planning
        </button>
      </section>
    );
  }

  const safeLiveUrl =
    selectedMeet.liveResultsUrl && /^https:\/\//i.test(selectedMeet.liveResultsUrl.trim())
      ? selectedMeet.liveResultsUrl.trim()
      : null;

  const schoolMonogram = (
    activeTeam?.brand.shortName ||
    activeTeam?.brand.name ||
    'MR'
  )
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 4)
    .toUpperCase();

  const isHostMeet =
    seedingAuthority === 'HOST_DUAL_MEET' || selectedMeet.meetHostingMode === 'HOME';

  return (
    <div data-testid="coach-meet-day-console" className="space-y-3 md:space-y-3.5 min-w-0 overflow-x-clip">
      {/* Return-to-Running-Heat Ribbon: shown ONLY when viewing a different event while clock is running */}
      {runningTrackItem && (running || elapsedMs > 0) && activeItem?.id !== runningTrackItem.id && (
        <div
          data-testid="meet-day-venue-pulse-ribbon"
          className="rounded-xl bg-[#141514] text-[#F7F5F0] px-3 py-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs min-w-0"
        >
          <button
            type="button"
            data-testid="meet-day-background-clock-pill"
            onClick={() => {
              setQueueFilter('ALL');
              setSelectedQueueId(runningTrackItem.id);
            }}
            className="mr-action-quiet rounded-full inline-flex items-center gap-2 font-bold text-[#F7F5F0] hover:bg-white/10 min-h-[44px] sm:min-h-[30px] px-2 max-w-full cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-[var(--ap-school-accent-dark,#E06B55)] shrink-0" />
            <span className="truncate">
              {runningTrackItem.eventCode} {runningTrackItem.heatOrFlightLabel}
            </span>
            <span className="font-mono tabular-nums font-extrabold shrink-0">
              {formatClockTenths(elapsedMs)}
            </span>
            <span className="text-ap-muted-dark font-medium shrink-0">· Return</span>
          </button>
        </div>
      )}

      {/* Slim Calendar-Free Active Meet Header */}
      <div className="mr-mobile-flat-card md:rounded-2xl md:liquid-glass px-0.5 md:px-4 py-1.5 md:py-2.5 border-b border-[var(--mr-wb-hairline)] md:border-b-0 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 sm:gap-2 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto sm:flex-1">
          <Trophy className="w-4 h-4 ap-text-brand shrink-0 hidden sm:inline" />
          {meets.length > 1 ? (
            <select
              aria-label="Select Active Meet"
              data-testid="meet-day-meet-select"
              value={selectedMeet.id}
              onChange={(e) => {
                resetTimer();
                setSelectedQueueId(null);
                setSaveFeedback(null);
                setShowMobileEventList(false);
                onSelectMeet(e.target.value);
              }}
              className="w-full sm:w-auto max-w-full min-w-0 min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-sm font-extrabold text-ap-ink dark:text-ap-chalk"
            >
              {meets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({formatMeetShortDate(m.date)})
                </option>
              ))}
            </select>
          ) : (
            <span className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk truncate">
              {selectedMeet.title}
            </span>
          )}
          {meets.length <= 1 && (
            <span className="px-2.5 py-0.5 rounded-full font-mono text-xs font-bold ap-card-inset text-ap-ink dark:text-ap-chalk">
              {formatMeetShortDate(selectedMeet.date)}
            </span>
          )}
          {selectedMeet.locationName && (
            <span className="hidden sm:inline text-xs text-ap-muted dark:text-ap-muted-dark font-medium truncate max-w-full">
              · {selectedMeet.locationName}
            </span>
          )}
          {meetDelayMinutes > 0 && (
            <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full font-mono text-xs font-bold ap-status-caution">
              +{meetDelayMinutes}m Delay
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto sm:ml-auto shrink-0">
          {meetDelayMinutes > 0 && (
            <span className="sm:hidden mr-auto px-2 py-0.5 rounded-full font-mono text-2xs font-bold ap-status-caution shrink-0">
              +{meetDelayMinutes}m Delay
            </span>
          )}
          {safeLiveUrl && (
            <a
              href={safeLiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[36px] px-3 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>{selectedMeet.liveResultsLabel || 'Live Timing'}</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          )}
          {isHostMeet && (
            <button
              type="button"
              data-testid="meet-day-host-tools-btn"
              aria-expanded={showHostToolsDrawer}
              onClick={() => setShowHostToolsDrawer((v) => !v)}
              className={`rounded-full !min-h-[44px] sm:!min-h-[36px] px-3.5 py-1 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                showHostToolsDrawer ? 'ap-status-info font-bold' : 'ap-btn-secondary'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Host Tools</span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  showHostToolsDrawer ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
          <button
            type="button"
            data-testid="meet-day-edit-plan-btn"
            onClick={onBackToPlanning}
            className="md:hidden ap-btn-secondary rounded-full !min-h-[44px] px-3 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span>Edit Plan</span>
          </button>
          {onOpenMobileSwitch && (
            <button
              type="button"
              data-testid="mobile-meets-tools-btn"
              onClick={onOpenMobileSwitch}
              className="md:hidden ap-btn-secondary rounded-full !min-h-[44px] px-3 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>Switch</span>
              <ChevronDown className="w-3.5 h-3.5 ap-text-brand shrink-0" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Live Host Tools Drawer (Ticker, Weather/Lightning, Lynx .LIF, Field Pass) */}
      {isHostMeet && showHostToolsDrawer && (
        <div data-testid="meet-day-host-tools-drawer">
          <Suspense
            fallback={
              <div className="h-32 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                Loading Host Tools…
              </div>
            }
          >
            <CoachMeetLogisticsPanel
              mode="MEET_DAY_HOST"
              isHomeMeet
              meet={selectedMeet}
              teamName={activeTeam?.brand.name}
              todayIso={todayIso || selectedMeet.date}
              rsvps={rsvps}
              memberships={activeTeam?.memberships || []}
              injuryCases={activeTeam?.injuryCases || []}
              photoOptOutAthleteNames={photoOptOutAthleteNames}
              isSaving={isSavingTeamEvent}
              onSaveMeetEvent={onSaveTeamEvent || (async () => undefined)}
              onSubmitAthleteRsvp={onSubmitAthleteRsvp}
              onDeleteMeetEvent={onDeleteMeetEvent}
            />
          </Suspense>
        </div>
      )}

      {saveFeedback && (
        <div
          role="status"
          data-testid="meet-day-save-feedback"
          className="rounded-2xl ap-card-inset px-4 py-2.5 text-xs font-bold text-ap-ink dark:text-ap-chalk flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 ap-text-brand" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {queueItems.length === 0 ? (
        <section className="mr-mobile-flat-card md:rounded-2xl md:liquid-glass p-4 md:p-6 text-center space-y-2.5">
          <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            No Heats or Flights Entered for {selectedMeet.title}
          </div>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark max-w-md mx-auto">
            Add athlete entries or paste a heat sheet in Meet Planning to build today&apos;s Order
            of Events.
          </p>
          <button
            type="button"
            onClick={onBackToPlanning}
            className="ap-btn-primary rounded-full !min-h-[44px] px-4 py-1.5 text-xs font-bold cursor-pointer"
          >
            Add Entries in Meet Planning
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:gap-5 items-start min-w-0">
          {/* Mobile (< lg) Compact Active Event Switcher ("Active Event First") */}
          {(() => {
            const navItems = visibleQueueItems.length > 0 ? visibleQueueItems : queueItems;
            const activeIdx = activeItem
              ? navItems.findIndex((q) => q.id === activeItem.id)
              : -1;
            const hasPrev = activeIdx > 0;
            const hasNext = activeIdx >= 0 && activeIdx < navItems.length - 1;
            const activeSummary = activeItem
              ? `${activeItem.eventCode} · ${activeItem.divisionLabel} · ${activeItem.heatOrFlightLabel} (${activeIdx + 1}/${navItems.length})`
              : `Events (${navItems.length})`;
            return (
              <div className="lg:hidden flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  aria-label="Previous event"
                  disabled={!hasPrev}
                  onClick={() => {
                    if (hasPrev) handleSelectQueueItem(navItems[activeIdx - 1]);
                  }}
                  className="ap-btn-secondary rounded-full min-h-[44px] min-w-[44px] p-0 inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  data-testid="meet-day-mobile-events-toggle"
                  aria-expanded={showMobileEventList}
                  onClick={() => setShowMobileEventList((v) => !v)}
                  className="flex-1 min-w-0 ap-btn-secondary rounded-full min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer"
                >
                  <span className="truncate">{activeSummary}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                      showMobileEventList ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                <button
                  type="button"
                  aria-label="Next event"
                  disabled={!hasNext}
                  onClick={() => {
                    if (hasNext) handleSelectQueueItem(navItems[activeIdx + 1]);
                  }}
                  className="ap-btn-secondary rounded-full min-h-[44px] min-w-[44px] p-0 inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            );
          })()}

          {/* LEFT 40% (lg:col-span-5): Blend 1 Order of Events WITH Athlete Names per Event */}
          <section
            data-testid="meet-day-order-of-events"
            aria-label="Order of Events"
            className={`${
              showMobileEventList ? 'block' : 'hidden lg:block'
            } lg:col-span-5 min-w-0 mr-mobile-flat-card md:rounded-2xl md:liquid-glass overflow-hidden border-b border-[var(--mr-wb-hairline)] md:border-b-0`}
          >
            <div className="px-1 md:px-4 py-2.5 md:py-3 border-b border-[var(--mr-wb-hairline)] md:border-b-2 md:border-ap-ink md:dark:border-ap-chalk/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Order of Events
              </h2>
              <div
                role="group"
                aria-label="Filter heats and flights"
                className="mr-segmented-control w-full sm:w-auto"
              >
                {(
                  [
                    { id: 'ALL', label: `All (${queueItems.length})` },
                    { id: 'TRACK', label: `Track (${trackCount})` },
                    { id: 'FIELD', label: `Field (${fieldCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`meet-day-filter-${tab.id.toLowerCase()}`}
                    aria-pressed={queueFilter === tab.id}
                    onClick={() => setQueueFilter(tab.id)}
                    className="mr-segmented-btn min-h-[44px] sm:min-h-[30px] px-3 cursor-pointer"
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[var(--mr-wb-hairline)] max-h-[220px] md:max-h-[680px] overflow-y-auto">
              {visibleQueueItems.map((item, idx) => {
                const isSelected = activeItem?.id === item.id;
                const isDone = Boolean(completedHeatIds[item.id]);
                const isRunningThis = runningTrackHeatId === item.id && running;
                const athleteSummary = item.athletes
                  .map((a) => (a.laneOrHip ? `${a.name} (${a.laneOrHip})` : a.name))
                  .join(' · ');
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`meet-day-queue-item-${idx}`}
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => handleSelectQueueItem(item)}
                    className={`w-full text-left px-2 md:px-4 py-2.5 md:py-3 transition-colors cursor-pointer space-y-1 ${
                      isSelected
                        ? 'bg-[var(--ap-school-accent-tint)] border-l-4 border-l-[var(--ap-school-accent)]'
                        : 'hover:bg-ap-inset/60 dark:hover:bg-ap-turf'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold tabular-nums text-ap-muted dark:text-ap-muted-dark">
                          {item.scheduledTimeLabel}
                        </span>
                        <span className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                          {item.eventCode}
                        </span>
                        <span className="text-xs text-ap-muted dark:text-ap-muted-dark">
                          · {item.divisionLabel} · {item.heatOrFlightLabel}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 px-2.5 py-0.5 rounded-full text-2xs font-bold ${
                          isRunningThis
                            ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)]'
                            : isDone
                              ? 'ap-card-inset text-ap-ink dark:text-ap-chalk'
                              : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {isRunningThis ? 'Live ●' : isDone ? 'Timed ✓' : item.kind === 'FIELD' ? 'Field' : 'Track'}
                      </span>
                    </div>

                    {/* Blend 1 Athlete Names Detail for Every Event */}
                    <div
                      data-testid={`meet-day-queue-athletes-${idx}`}
                      className="text-xs leading-relaxed text-ap-ink/85 dark:text-ap-chalk/85"
                    >
                      {athleteSummary || 'No athletes assigned'}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* RIGHT 60% (lg:col-span-7): Bespoke Track Instrument OR Field Visualizer + Sheet */}
          <section data-testid="meet-day-timing-stage" className="lg:col-span-7 min-w-0 space-y-3.5">
            {activeItem && activeItem.kind === 'FIELD' ? (
              <div className="mr-mobile-flat-card md:rounded-2xl md:liquid-glass px-0.5 py-2 md:p-3.5 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-ap-frame/15 dark:border-ap-edge-dark">
                  <span className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                    {activeItem.eventLabel} · {activeItem.divisionLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded font-mono text-xs font-bold ap-card-inset">
                    {activeItem.heatOrFlightLabel}
                  </span>
                </div>
                <Suspense
                  fallback={
                    <div className="h-64 rounded-xl ap-card-inset flex items-center justify-center text-xs font-mono text-ap-muted">
                      Loading Field Marks Sheet…
                    </div>
                  }
                >
                  <TracksideFieldEventsSheet
                    key={activeItem.id}
                    activeTeam={activeTeam}
                    myTeams={myTeams}
                    rosterAthletes={connectedAthletes}
                    allowedEventGroups={allowedEventGroups || undefined}
                    distanceUnit={distanceUnit}
                    complexityTier={complexityTier}
                    externalEventCode={normalizeMeetFieldEventCode(activeItem.eventCode)}
                    externalFlightAthletes={activeItem.athletes.map((a) => ({
                      membershipId: a.membershipId,
                      athleteName: a.name,
                      seedMark: a.seedMark,
                    }))}
                    externalMeetContext={{
                      meetTitle: selectedMeet.title,
                      meetDate: selectedMeet.date,
                      flightLabel: activeItem.heatOrFlightLabel,
                      isCompetition: true,
                    }}
                    onTeamsUpdated={onTeamsUpdated}
                  />
                </Suspense>
              </div>
            ) : activeItem ? (
              <MeetDayTrackInstrument
                item={activeItem}
                schoolMonogram={schoolMonogram}
                running={isViewingRunningTrackHeat ? running : false}
                elapsedMs={isViewingRunningTrackHeat ? elapsedMs : 0}
                splitsByRunner={isViewingRunningTrackHeat ? splitsByRunner : {}}
                totalRecordedRunners={totalRecordedRunners}
                isSavingHeat={isSavingHeat}
                onToggleGun={handleToggleGun}
                onReset={resetTimer}
                onDelegateQr={() =>
                  onDelegateEventTimer({
                    meetTitle: selectedMeet.title,
                    meetDate: selectedMeet.date,
                    eventCode: activeItem.eventCode,
                    heatLabel: activeItem.heatOrFlightLabel,
                    runners: activeItem.athletes.map((a) => ({
                      membershipId: a.membershipId,
                      athleteName: a.name,
                      hipOrLane: a.laneOrHip,
                    })),
                  })
                }
                onOpenFullStopwatch={() =>
                  onLaunchStopwatchPreset({
                    meetTitle: selectedMeet.title,
                    meetDate: selectedMeet.date,
                    eventCode: activeItem.eventCode,
                    heatLabel: activeItem.heatOrFlightLabel,
                    sessionType: 'RACE',
                    runners: activeItem.athletes.map((a) => ({
                      membershipId: a.membershipId,
                      athleteName: a.name,
                      hipOrLane: a.laneOrHip,
                    })),
                  })
                }
                onTapRunnerSplit={handleTapRunnerSplit}
                onUndoRunnerSplit={handleUndoRunnerSplit}
                onSaveAndNext={() => void handleSaveAndNextEvent()}
              />
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
};
