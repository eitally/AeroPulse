import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  RotateCcw,
  Timer,
  Trophy,
} from '../icons/PhosphorIcons';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import {
  buildMeetDayOrderOfEvents,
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

function formatClockTenths(elapsedMs: number): string {
  const safeMs = Math.max(0, Math.floor(elapsedMs));
  const totalTenths = Math.floor(safeMs / 100);
  const tenths = totalTenths % 10;
  const totalSecs = Math.floor(totalTenths / 10);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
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

  // Blend 2 Live Timer State
  const [running, setRunning] = useState<boolean>(false);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const startedAtPerfRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const [splitsByRunner, setSplitsByRunner] = useState<Record<string, number[]>>({});
  const [isSavingHeat, setIsSavingHeat] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const queueItems = useMemo<MeetDayQueueItem[]>(
    () =>
      buildMeetDayOrderOfEvents({
        entries,
        partitionByDivision,
        meetDelayMinutes,
        seedingAuthority,
      }),
    [entries, partitionByDivision, meetDelayMinutes, seedingAuthority]
  );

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

  // High-resolution rAF timer loop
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
    accumulatedMsRef.current = 0;
    startedAtPerfRef.current = 0;
    setElapsedMs(0);
    setSplitsByRunner({});
  }, []);

  const handleSelectQueueItem = (item: MeetDayQueueItem) => {
    if (item.id === activeItem?.id) return;
    resetTimer();
    setSaveFeedback(null);
    setSelectedQueueId(item.id);
  };

  const handleToggleGun = () => {
    setSaveFeedback(null);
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
    let currentMs = elapsedMs;
    if (!running && currentMs === 0) {
      // Auto-start clock if coach taps a runner before hitting Start Gun
      startedAtPerfRef.current = performance.now();
      setRunning(true);
      currentMs = 100;
    } else if (running) {
      currentMs = accumulatedMsRef.current + (performance.now() - startedAtPerfRef.current);
      setElapsedMs(currentMs);
    }
    const splitSecs = Math.max(0.1, Math.round((currentMs / 1000) * 100) / 100);
    setSplitsByRunner((prev) => ({
      ...prev,
      [entryId]: [...(prev[entryId] || []), splitSecs],
    }));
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
    if (!activeItem) return 0;
    return activeItem.athletes.filter((a) => (splitsByRunner[a.entryId] || []).length > 0).length;
  }, [activeItem, splitsByRunner]);

  const handleSaveAndNextEvent = async () => {
    if (!activeItem || !selectedMeet || isSavingHeat) return;

    // Pause clock if still running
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

    // Advance to the next untimed track heat (or next item in queue)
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
        <Trophy className="w-8 h-8 text-ap-clay dark:text-ap-volt mx-auto" />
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

  return (
    <div data-testid="coach-meet-day-console" className="space-y-3.5">
      {/* Slim Calendar-Free Active Meet Bar (clustered left, never stretched) */}
      <div className="rounded-2xl liquid-glass px-4 py-2.5 flex flex-wrap items-center gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Trophy className="w-4 h-4 text-ap-clay dark:text-ap-volt shrink-0" />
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
              className="min-h-[38px] rounded-xl border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 text-sm font-extrabold text-ap-ink dark:text-ap-chalk"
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
          <span className="px-2 py-0.5 rounded-md font-mono text-xs font-bold bg-ap-clay/15 text-ap-clay dark:bg-ap-volt/20 dark:text-ap-volt">
            {formatMeetShortDate(selectedMeet.date)}
          </span>
          {selectedMeet.locationName && (
            <span className="text-xs text-ap-muted dark:text-ap-muted-dark font-medium">
              · {selectedMeet.locationName}
            </span>
          )}
          {meetDelayMinutes > 0 && (
            <span className="px-2 py-0.5 rounded-md font-mono text-xs font-bold bg-amber-500/20 text-amber-800 dark:text-amber-200">
              +{meetDelayMinutes}m Delay
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {safeLiveUrl && (
            <a
              href={safeLiveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-2.5 py-1 rounded-xl bg-ap-pine/15 text-ap-pine dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1 hover:underline"
            >
              <span>{selectedMeet.liveResultsLabel || 'Live Timing'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            data-testid="meet-day-edit-plan-btn"
            onClick={onBackToPlanning}
            className="ap-btn-secondary !min-h-[36px] px-3 py-1 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
          className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT 40% (lg:col-span-5): Blend 1 Order of Events WITH Athlete Names per Event */}
          <section
            data-testid="meet-day-order-of-events"
            aria-label="Order of Events"
            className="lg:col-span-5 rounded-2xl liquid-glass p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Order of Events ({queueItems.length})
              </h2>
              <div
                role="group"
                aria-label="Filter heats and flights"
                className="inline-flex items-center gap-1 p-0.5 rounded-xl liquid-capsule-track text-2xs font-bold"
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
                    className={`min-h-[32px] px-2.5 rounded-lg cursor-pointer transition-colors ${
                      queueFilter === tab.id
                        ? 'ap-nav-volt-active'
                        : 'text-ap-ink dark:text-ap-chalk'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 max-h-[680px] overflow-y-auto pr-0.5">
              {visibleQueueItems.map((item, idx) => {
                const isSelected = activeItem?.id === item.id;
                const isDone = Boolean(completedHeatIds[item.id]);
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
                    className={`w-full text-left rounded-xl p-3 border transition-colors cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'bg-ap-asphalt text-ap-chalk border-ap-asphalt dark:bg-ap-carbon dark:border-ap-volt shadow-sm'
                        : 'ap-card-inset border-transparent hover:border-ap-clay/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`font-mono text-xs font-bold tabular-nums ${
                              isSelected
                                ? 'text-ap-volt'
                                : item.hasDelayApplied
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-ap-clay dark:text-ap-volt'
                            }`}
                          >
                            {item.scheduledTimeLabel}
                          </span>
                          <span className="text-sm font-extrabold">
                            {item.eventCode}
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              isSelected ? 'text-stone-300' : 'text-ap-muted dark:text-ap-muted-dark'
                            }`}
                          >
                            · {item.divisionLabel} · {item.heatOrFlightLabel}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          isDone
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            : item.kind === 'FIELD'
                              ? isSelected
                                ? 'bg-white/15 text-ap-chalk'
                                : 'bg-stone-200 dark:bg-ap-edge-dark text-ap-ink dark:text-ap-chalk'
                              : isSelected
                                ? 'bg-ap-volt text-ap-asphalt'
                                : 'bg-ap-clay/15 text-ap-clay dark:bg-ap-volt/15 dark:text-ap-volt'
                        }`}
                      >
                        {isDone ? 'Timed ✓' : item.kind === 'FIELD' ? 'Field' : 'Track'}
                      </span>
                    </div>

                    {/* Blend 1 Athlete Names Detail for Every Event */}
                    <div
                      data-testid={`meet-day-queue-athletes-${idx}`}
                      className={`text-xs leading-relaxed ${
                        isSelected ? 'text-stone-200' : 'text-ap-ink/85 dark:text-ap-chalk/85'
                      }`}
                    >
                      {athleteSummary || 'No athletes assigned'}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* RIGHT 60% (lg:col-span-7): Blend 2 Extra-Large Live Timer (or Field Marks Sheet) */}
          <section
            data-testid="meet-day-timing-stage"
            className="lg:col-span-7 space-y-3.5"
          >
            {activeItem && activeItem.kind === 'FIELD' ? (
              <div className="rounded-2xl liquid-glass p-3.5 space-y-3">
                <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-ap-frame/15 dark:border-ap-edge-dark">
                  <span className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                    {activeItem.eventLabel} · {activeItem.divisionLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded-md font-mono text-xs font-bold bg-ap-clay/15 text-ap-clay dark:bg-ap-volt/20 dark:text-ap-volt">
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
                    distanceUnit={distanceUnit}
                    complexityTier={complexityTier}
                    onTeamsUpdated={onTeamsUpdated}
                  />
                </Suspense>
              </div>
            ) : activeItem ? (
              <div className="rounded-2xl liquid-glass p-4 sm:p-5 space-y-4">
                {/* Blend 2 Extra-Large Outdoor Clock & Clustered Controls */}
                <div className="flex flex-wrap items-center gap-3.5">
                  <div
                    data-testid="meet-day-live-clock"
                    className="font-mono tabular-nums text-4xl sm:text-5xl font-black px-5 py-2.5 rounded-2xl bg-ap-asphalt text-ap-volt tracking-tight shadow-sm"
                  >
                    {formatClockTenths(elapsedMs)}
                  </div>

                  <div className="space-y-0.5 min-w-0">
                    <div className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk leading-tight">
                      {activeItem.eventCode} · {activeItem.divisionLabel}
                    </div>
                    <div className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                      {activeItem.heatOrFlightLabel} · {activeItem.scheduledTimeLabel} ·{' '}
                      {activeItem.athletes.length} runner{activeItem.athletes.length === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>

                {/* Primary Controls Clustered Tight */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="meet-day-gun-btn"
                    onClick={handleToggleGun}
                    className="min-h-[46px] px-5 py-2 rounded-xl bg-ap-volt text-ap-asphalt hover:brightness-95 text-sm font-black inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Timer className="w-4 h-4" />
                    <span>{running ? 'Pause' : elapsedMs > 0 ? 'Resume' : 'Start Gun'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="meet-day-reset-btn"
                    onClick={resetTimer}
                    className="ap-btn-secondary !min-h-[46px] px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    data-testid="meet-day-delegate-qr-btn"
                    onClick={() =>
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
                    className="ap-btn-secondary !min-h-[46px] px-3.5 py-2 text-xs font-bold cursor-pointer"
                  >
                    Delegate (QR)
                  </button>
                  <button
                    type="button"
                    data-testid="meet-day-full-stopwatch-btn"
                    onClick={() =>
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
                    className="ap-btn-secondary !min-h-[46px] px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Full Stopwatch ↗
                  </button>
                </div>

                {/* Blend 2 Big Touch-Friendly Runner Tap Cards (Zero Pod Clutter) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeItem.athletes.map((ath, idx) => {
                    const splits = splitsByRunner[ath.entryId] || [];
                    const lastSplit = splits[splits.length - 1];
                    return (
                      <div
                        key={ath.entryId}
                        role="button"
                        tabIndex={0}
                        data-testid={`meet-day-runner-card-${idx}`}
                        onClick={() => handleTapRunnerSplit(ath.entryId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleTapRunnerSplit(ath.entryId);
                          }
                        }}
                        className={`text-left rounded-xl p-4 min-h-[82px] border-2 transition-colors cursor-pointer flex items-center justify-between gap-3 select-none ${
                          lastSplit !== undefined
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-ap-pine dark:border-emerald-400'
                            : 'bg-white dark:bg-ap-carbon border-ap-frame/20 dark:border-ap-edge-dark hover:border-ap-clay'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-mono font-bold text-ap-muted dark:text-ap-muted-dark">
                            {ath.laneOrHip || `Runner ${idx + 1}`}
                            {ath.seedMark ? ` · Seed ${ath.seedMark}` : ''}
                          </div>
                          <div className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                            {ath.name}
                          </div>
                        </div>

                        <div className="text-right shrink-0 flex flex-col items-end gap-1">
                          {lastSplit !== undefined ? (
                            <>
                              <div className="font-mono tabular-nums text-2xl font-black text-ap-ink dark:text-ap-chalk leading-none">
                                {formatClockTenths(lastSplit * 1000)}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-ap-pine dark:text-emerald-300">
                                  Lap {splits.length}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => handleUndoRunnerSplit(ath.entryId, e)}
                                  className="text-[11px] font-semibold underline text-ap-muted dark:text-ap-muted-dark hover:text-rose-600 cursor-pointer"
                                >
                                  Undo
                                </button>
                              </div>
                            </>
                          ) : (
                            <span className="px-3 py-1.5 rounded-lg ap-card-inset text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                              Tap Split
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Blend 2 Always-Visible Inline Recorded Splits Table */}
                <div
                  data-testid="meet-day-recorded-splits-table"
                  className="rounded-xl bg-white dark:bg-ap-carbon border border-ap-frame/20 dark:border-ap-edge-dark overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 border-b border-ap-frame/15 dark:border-ap-edge-dark flex flex-wrap items-center gap-3">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                      Recorded Splits ({totalRecordedRunners}/{activeItem.athletes.length})
                    </span>
                    <button
                      type="button"
                      data-testid="meet-day-save-next-btn"
                      disabled={isSavingHeat}
                      onClick={() => void handleSaveAndNextEvent()}
                      className="min-h-[38px] px-3.5 py-1 rounded-lg bg-ap-pine text-white hover:brightness-110 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      {isSavingHeat
                        ? 'Saving…'
                        : totalRecordedRunners > 0
                          ? `Save ${totalRecordedRunners} & Next Event →`
                          : 'Next Event →'}
                    </button>
                  </div>
                  <div className="divide-y divide-ap-frame/10 dark:divide-ap-edge-dark text-sm">
                    {activeItem.athletes.map((ath) => {
                      const list = splitsByRunner[ath.entryId] || [];
                      return (
                        <div
                          key={`row-${ath.entryId}`}
                          className="px-3.5 py-2 flex flex-wrap items-center gap-3"
                        >
                          <span className="font-bold text-ap-ink dark:text-ap-chalk min-w-[140px]">
                            {ath.name}
                          </span>
                          <span className="font-mono tabular-nums text-xs text-ap-muted dark:text-ap-muted-dark">
                            {list.length > 0
                              ? list
                                  .map(
                                    (secs, i) => `L${i + 1}: ${formatClockTenths(secs * 1000)}`
                                  )
                                  .join('  ·  ')
                              : 'No splits yet'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
};
