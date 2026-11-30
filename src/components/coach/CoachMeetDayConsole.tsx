import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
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
  formatFatTime,
  OFFICIAL_RACE_EVENTS,
  synthesizeOfficialRaceActivity,
} from '../../utils/officialRaceSynthesizer';
import type { MeetEntryRecord } from '../../physiology/meetDayOpsEngine';
import type {
  AthleteProfile,
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  DistanceUnit,
  MeetSeedingAuthority,
  TeamSummaryWithRole,
} from '../../types';
import type {
  SavedStopwatchEntry,
  TracksideStopwatchLaunchPreset,
} from '../TracksideStopwatchView';
import type { CoachDelegateTimingPreset } from '../stopwatch/CoachDelegateTimingModal';
import type { StopwatchSaveResult } from '../../utils/stopwatchTeamSync';
import { formatClockTenths, MeetDayTrackInstrument } from './MeetDayTrackInstrument';
import { MeetDayFieldInstruments } from './MeetDayFieldInstruments';
import { getRaceEventSplitConfig } from '../../utils/splitTimeFormat';

const TracksideFieldEventsSheet = lazyWithRetry(
  () =>
    import('../track/TracksideFieldEventsSheet').then((m) => ({
      default: m.TracksideFieldEventsSheet,
    })),
  { chunkKey: 'TracksideFieldEventsSheet', restoreTab: 'coach' }
);

export interface CoachMeetDayConsoleProps {
  meets: ScheduledMeetItem[];
  selectedMeet: ScheduledMeetItem | null;
  onSelectMeet: (meetId: string) => void;
  onBackToPlanning: () => void;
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
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onSaveStopwatchActivities: (
    entries: SavedStopwatchEntry[]
  ) => Promise<StopwatchSaveResult> | StopwatchSaveResult | number;
  onLaunchStopwatchPreset: (preset: TracksideStopwatchLaunchPreset) => void;
  onDelegateEventTimer: (preset: CoachDelegateTimingPreset) => void;
}

function resolveRaceEventDistance(eventCode: string): { distanceMeters: number; label: string } {
  const normalized = eventCode.trim().toLowerCase();
  const match = OFFICIAL_RACE_EVENTS.find(
    (ev) => ev.label.toLowerCase() === normalized || normalized.startsWith(ev.label.toLowerCase())
  );
  if (match) {
    return { distanceMeters: match.distanceMeters, label: match.label };
  }
  const numMatch = eventCode.match(/(\d{2,5})/);
  const meters = numMatch ? Number(numMatch[1]) : 400;
  return { distanceMeters: Number.isFinite(meters) && meters > 0 ? meters : 400, label: eventCode };
}

export const CoachMeetDayConsole: React.FC<CoachMeetDayConsoleProps> = ({
  meets,
  selectedMeet,
  onSelectMeet,
  onBackToPlanning,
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
  onTeamsUpdated,
  onSaveStopwatchActivities,
  onLaunchStopwatchPreset,
  onDelegateEventTimer,
}) => {
  const [queueFilter, setQueueFilter] = useState<'ALL' | 'TRACK' | 'FIELD'>('ALL');
  const [selectedQueueId, setSelectedQueueId] = useState<string | null>(null);
  const [completedHeatIds, setCompletedHeatIds] = useState<Record<string, boolean>>({});

  // Concurrent-Safe Live Track Clock State (survives switching over to a Field Flight!)
  const [runningTrackHeatId, setRunningTrackHeatId] = useState<string | null>(null);
  const [running, setRunning] = useState<boolean>(false);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const startedAtPerfRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const [splitsByRunner, setSplitsByRunner] = useState<Record<string, number[]>>({});
  const [isSavingHeat, setIsSavingHeat] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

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
    setElapsedMs(0);
    setSplitsByRunner({});
  }, []);

  const handleSelectQueueItem = (item: MeetDayQueueItem) => {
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
      setElapsedMs(accumulatedMsRef.current);
      setRunning(false);
    } else {
      startedAtPerfRef.current = performance.now();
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

    let currentMs = elapsedMs;
    if (!running && currentMs === 0) {
      startedAtPerfRef.current = performance.now();
      setRunning(true);
      currentMs = 100;
    } else if (running) {
      currentMs = accumulatedMsRef.current + (performance.now() - startedAtPerfRef.current);
      setElapsedMs(currentMs);
    }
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
        const { distanceMeters, label: eventLabel } = resolveRaceEventDistance(
          activeItem.eventCode
        );
        const rosterByMember = new Map<string, ConnectedAthleteRecord>();
        for (const ath of connectedAthletes) {
          rosterByMember.set(ath.id, ath);
          if (ath.id.startsWith('team-mem-')) {
            rosterByMember.set(ath.id.slice('team-mem-'.length), ath);
          }
        }

        const saveEntries: SavedStopwatchEntry[] = timedAthletes.map((ath) => {
          const cumulativeSplits = splitsByRunner[ath.entryId] || [];
          const finalTimeSecs = cumulativeSplits[cumulativeSplits.length - 1] || 0;
          const lapDeltas = cumulativeSplits.map((cum, idx) =>
            idx === 0 ? cum : Math.max(0.1, Math.round((cum - cumulativeSplits[idx - 1]) * 100) / 100)
          );
          const matchedRoster = ath.membershipId ? rosterByMember.get(ath.membershipId) : undefined;
          const runnerId =
            matchedRoster?.id ||
            (ath.membershipId ? `team-mem-${ath.membershipId}` : `walkon-${ath.entryId}`);

          const splitDist: 60 | 100 | 200 | 400 | 1000 =
            distanceMeters <= 100
              ? 100
              : distanceMeters <= 400
                ? 200
                : distanceMeters >= 5000
                  ? 1000
                  : 400;

          const activity = synthesizeOfficialRaceActivity(
            {
              id: `meetday-${selectedMeet.id}-${ath.entryId}-${Date.now()}`,
              date: selectedMeet.date,
              meetName: `${selectedMeet.title} · ${activeItem.heatOrFlightLabel}`,
              eventLabel,
              eventDistanceMeters: distanceMeters,
              fatTimeSecs: finalTimeSecs,
              displayFatTime: formatFatTime(finalTimeSecs, true),
              platform: 'MeetReady Stopwatch',
              trackType: 'OUTDOOR_400M',
              lapSplitDistanceMeters: splitDist,
              lapSplitsSecs: lapDeltas,
              splitsEstimated: false,
              includeWarmupCooldown: false,
            },
            matchedRoster?.athleteProfile.lthr || selfProfile.lthr || 172,
            matchedRoster?.athleteProfile.maxHr || selfProfile.maxHr || 192
          );

          return {
            runnerId,
            runnerName: ath.name,
            activity,
          };
        });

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
          className="ap-btn-primary !min-h-[42px] px-4 py-2 text-xs font-bold cursor-pointer"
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
    .slice(0, 3)
    .toUpperCase();

  const concurrentFieldItems = allQueueItems.filter((q) => q.kind === 'FIELD').slice(0, 2);

  return (
    <div data-testid="coach-meet-day-console" className="space-y-3.5">
      {/* Ambient Venue Pulse Ribbon — Concurrent Track & Field Awareness Without Clutter */}
      <div
        data-testid="meet-day-venue-pulse-ribbon"
        className="rounded-xl bg-[#141514] text-[#F7F5F0] px-3.5 py-2 flex flex-wrap items-center gap-3 text-xs"
      >
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-stone-400">
          Live Venue
        </span>
        {runningTrackItem && (running || elapsedMs > 0) ? (
          <button
            type="button"
            data-testid="meet-day-background-clock-pill"
            onClick={() => {
              setQueueFilter('ALL');
              setSelectedQueueId(runningTrackItem.id);
            }}
            className="inline-flex items-center gap-2 font-bold text-[#F7F5F0] hover:underline cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-[var(--ap-school-accent)]" />
            <span>
              {runningTrackItem.eventCode} {runningTrackItem.heatOrFlightLabel}
            </span>
            <span className="font-mono tabular-nums font-extrabold">
              {formatClockTenths(elapsedMs)}
            </span>
            {activeItem?.id !== runningTrackItem.id && (
              <span className="underline text-stone-300">Return →</span>
            )}
          </button>
        ) : (
          <span className="text-stone-400">Track clock ready</span>
        )}
        {concurrentFieldItems.map((fi) => (
          <button
            key={fi.id}
            type="button"
            onClick={() => {
              setQueueFilter('ALL');
              setSelectedQueueId(fi.id);
            }}
            className="inline-flex items-center gap-1.5 text-stone-300 hover:text-white hover:underline cursor-pointer border-l border-white/15 pl-3"
          >
            <span className="font-semibold">{fi.eventCode}</span>
            <span className="text-stone-400">
              {fi.heatOrFlightLabel} ({fi.athletes.length})
            </span>
          </button>
        ))}
      </div>

      {/* Slim Calendar-Free Active Meet Header */}
      <div className="rounded-2xl liquid-glass px-4 py-2.5 flex flex-wrap items-center gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Trophy className="w-4 h-4 ap-text-brand shrink-0" />
          {meets.length > 1 ? (
            <select
              aria-label="Select Active Meet"
              data-testid="meet-day-meet-select"
              value={selectedMeet.id}
              onChange={(e) => {
                resetTimer();
                setSelectedQueueId(null);
                setSaveFeedback(null);
                onSelectMeet(e.target.value);
              }}
              className="min-h-[38px] rounded-lg border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 text-sm font-extrabold text-ap-ink dark:text-ap-chalk"
            >
              {meets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({formatMeetShortDate(m.date)})
                </option>
              ))}
            </select>
          ) : (
            <span className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              {selectedMeet.title}
            </span>
          )}
          <span className="px-2 py-0.5 rounded-md font-mono text-xs font-bold ap-card-inset text-ap-ink dark:text-ap-chalk">
            {formatMeetShortDate(selectedMeet.date)}
          </span>
          {selectedMeet.locationName && (
            <span className="text-xs text-ap-muted dark:text-ap-muted-dark font-medium">
              · {selectedMeet.locationName}
            </span>
          )}
          {meetDelayMinutes > 0 && (
            <span className="px-2 py-0.5 rounded-md font-mono text-xs font-bold ap-status-caution">
              +{meetDelayMinutes}m Delay
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {safeLiveUrl && (
            <a
              href={safeLiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ap-btn-secondary !min-h-[36px] px-2.5 py-1 text-xs font-semibold inline-flex items-center gap-1"
            >
              <span>{selectedMeet.liveResultsLabel || 'Live Timing'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            data-testid="meet-day-edit-plan-btn"
            onClick={onBackToPlanning}
            className="ap-btn-secondary !min-h-[36px] px-3 py-1 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Edit Plan</span>
          </button>
        </div>
      </div>

      {saveFeedback && (
        <div
          role="status"
          data-testid="meet-day-save-feedback"
          className="rounded-xl ap-card-inset border border-ap-frame/20 dark:border-ap-edge-dark px-4 py-2 text-xs font-bold text-ap-ink dark:text-ap-chalk flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 ap-text-brand" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {queueItems.length === 0 ? (
        <section className="rounded-2xl liquid-glass p-6 text-center space-y-2.5">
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
            className="ap-btn-primary !min-h-[40px] px-4 py-1.5 text-xs font-bold cursor-pointer"
          >
            Add Entries in Meet Planning
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT 40% (lg:col-span-5): Blend 1 Order of Events WITH Athlete Names per Event */}
          <section
            data-testid="meet-day-order-of-events"
            aria-label="Order of Events"
            className="lg:col-span-5 rounded-2xl liquid-glass overflow-hidden"
          >
            <div className="px-4 py-3 border-b-2 border-ap-ink dark:border-ap-chalk/40 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Order of Events ({queueItems.length})
              </h2>
              <div
                role="group"
                aria-label="Filter heats and flights"
                className="inline-flex items-center gap-0.5 p-0.5 rounded-lg liquid-capsule-track text-2xs font-semibold"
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
                    className={`min-h-[30px] px-2.5 rounded-md cursor-pointer transition-colors ${
                      queueFilter === tab.id
                        ? 'ap-nav-volt-active'
                        : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-ap-frame/15 dark:divide-ap-edge-dark max-h-[680px] overflow-y-auto">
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
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer space-y-1 ${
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
                        className={`shrink-0 px-2 py-0.5 rounded text-[11px] font-bold ${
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
          <section data-testid="meet-day-timing-stage" className="lg:col-span-7 space-y-3.5">
            {activeItem && activeItem.kind === 'FIELD' ? (
              <div className="space-y-3">
                <MeetDayFieldInstruments item={activeItem} />
                <div className="rounded-2xl liquid-glass p-3.5 space-y-2.5">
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
                      activeTeam={activeTeam}
                      myTeams={myTeams}
                      rosterAthletes={connectedAthletes}
                      allowedEventGroups={allowedEventGroups || undefined}
                      distanceUnit={distanceUnit}
                      complexityTier={complexityTier}
                      onTeamsUpdated={onTeamsUpdated}
                    />
                  </Suspense>
                </div>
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
