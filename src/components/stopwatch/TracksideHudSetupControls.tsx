import React, { useState } from 'react';
import { ActionTooltip } from '../ui/ActionTooltip';
import type {
  CoachEventGroup,
  TrackLaneNumber,
  TrackRepDistanceMeters,
} from '../../types';
import {
  RACE_STOPWATCH_PRESETS,
  WORKOUT_STOPWATCH_PRESETS,
  type RunnerSplitTelemetry,
} from '../../hooks/useTracksideStopwatch';
import { formatTrackMark } from '../../physiology/scholasticEngine';
import {
  EVENT_GROUP_FILTER_LABELS,
  REST_OPTIONS_SECS,
} from './tracksideStopwatchHelpers';
import {
  ArrowsLeftRight,
  FlagCheckered,
  Lightning,
  Play,
  ShareNetwork,
  Timer,
  Waves,
  WifiSlash,
} from '../icons/PhosphorIcons';

interface ModeRadioGroupProps {
  compact?: boolean;
  sessionType: 'WORKOUT' | 'RACE';
  setSessionType: (next: 'WORKOUT' | 'RACE') => void;
  onClearFeedback: () => void;
}

export const TracksideModeRadioGroup: React.FC<ModeRadioGroupProps> = ({
  compact = false,
  sessionType,
  setSessionType,
  onClearFeedback,
}) => (
  <div
    role="radiogroup"
    aria-label="Session Mode"
    className="inline-flex items-center gap-1 p-0.5 sm:p-1 rounded-xl liquid-capsule-track shrink-0"
  >
    <ActionTooltip tip="Time structured interval repeats with automatic rep counters, recovery countdowns, and pace-pod splits.">
      <button
        type="button"
        role="radio"
        aria-checked={sessionType === 'WORKOUT'}
        data-testid="stopwatch-mode-workout"
        onClick={() => {
          setSessionType('WORKOUT');
          onClearFeedback();
        }}
        className={`min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg font-bold transition-all cursor-pointer ${
          compact ? 'px-2 text-2xs' : 'px-3.5 py-1.5 text-xs gap-1.5'
        } ${
          sessionType === 'WORKOUT'
            ? 'liquid-capsule-active'
            : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
        }`}
      >
        <Timer
          className={compact ? 'w-3.5 h-3.5 ap-text-brand' : 'w-4 h-4 ap-text-brand'}
          weight="duotone"
        />
        <span>WORKOUT</span>
      </button>
    </ActionTooltip>

    <ActionTooltip tip="Time a continuous meet race with lap splits, projected finish times, and hand-timed meet results.">
      <button
        type="button"
        role="radio"
        aria-checked={sessionType === 'RACE'}
        data-testid="stopwatch-mode-race"
        onClick={() => {
          setSessionType('RACE');
          onClearFeedback();
        }}
        className={`min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-lg font-bold transition-all cursor-pointer ${
          compact ? 'px-2 text-2xs' : 'px-3.5 py-1.5 text-xs gap-1.5'
        } ${
          sessionType === 'RACE'
            ? 'liquid-capsule-active'
            : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
        }`}
      >
        <FlagCheckered
          className={compact ? 'w-3.5 h-3.5 ap-text-brand' : 'w-4 h-4 ap-text-brand'}
          weight="duotone"
        />
        <span>RACE</span>
      </button>
    </ActionTooltip>
  </div>
);

interface HeaderBarProps {
  onOpenActivitiesTab: () => void;
  isOnline: boolean;
  onOpenDelegateTiming?: () => void;
  pendingTimingCount: number;
  soundEnabled: boolean;
  setSoundEnabled: (next: boolean) => void;
  sessionType: 'WORKOUT' | 'RACE';
  setSessionType: (next: 'WORKOUT' | 'RACE') => void;
  onClearFeedback: () => void;
}

export const TracksideHeaderBar: React.FC<HeaderBarProps> = ({
  onOpenActivitiesTab,
  isOnline,
  onOpenDelegateTiming,
  pendingTimingCount,
  sessionType,
  setSessionType,
  onClearFeedback,
}) => (
  <div className="rounded-xl ap-card px-2.5 sm:px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
    <div className="flex flex-wrap items-center gap-2 min-w-0">
      <button
        type="button"
        data-testid="stopwatch-back-to-log-btn"
        onClick={onOpenActivitiesTab}
        aria-label="Back to Activities"
        className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] inline-flex items-center justify-center px-2 rounded-lg liquid-capsule-track text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer shrink-0"
      >
        ←
      </button>
      <h1 className="text-sm sm:text-base font-extrabold text-ap-ink dark:text-ap-chalk tracking-tight whitespace-nowrap shrink-0">
        Trackside Stopwatch
      </h1>
      {!isOnline && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-caution shrink-0">
          <WifiSlash className="w-3 h-3" weight="bold" />
          <span>Offline</span>
        </span>
      )}
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      {onOpenDelegateTiming && (
        <ActionTooltip tip="Generate a zero-login QR code or link so a parent or assistant can record splits and send them to your approval queue.">
          <button
            type="button"
            data-testid="stopwatch-delegate-timing-btn"
            onClick={onOpenDelegateTiming}
            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-2.5 rounded-lg ap-card-inset hover:border-ap-frame/40 text-xs font-sans font-bold text-ap-ink dark:text-ap-chalk border border-ap-frame/15 dark:border-white/15 cursor-pointer shrink-0"
          >
            <ShareNetwork className="w-3.5 h-3.5 shrink-0" weight="bold" />
            <span>Delegate</span>
            {pendingTimingCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-ap-clay text-[#F6F3EC] dark:bg-ap-volt dark:text-ap-volt-ink font-mono text-2xs leading-none">
                {pendingTimingCount}
              </span>
            )}
          </button>
        </ActionTooltip>
      )}
      <TracksideModeRadioGroup
        compact
        sessionType={sessionType}
        setSessionType={setSessionType}
        onClearFeedback={onClearFeedback}
      />
    </div>
  </div>
);

interface SetupFilterControlsProps {
  sessionType: 'WORKOUT' | 'RACE';
  workoutPresetId: string;
  setWorkoutPresetId: (id: string) => void;
  raceEventLabel: string;
  setRaceEventLabel: (label: string) => void;
  customPlanPreset: { label: string } | null;
  restDurationSecs: number;
  setRestDurationSecs: (secs: number) => void;
  selectedPodFilter: string;
  setSelectedPodFilter: (pod: string) => void;
  runnerTelemetries: RunnerSplitTelemetry[];
  activePodKeys: string[];
  hasAssignedEventGroups: boolean;
  isCoachingTeam: boolean;
  selectedEventGroupFilter: 'ALL' | CoachEventGroup;
  setSelectedEventGroupFilter: (group: 'ALL' | CoachEventGroup) => void;
  injuredAthleteCount: number;
  showInjuredAthletes: boolean;
  setShowInjuredAthletes: React.Dispatch<React.SetStateAction<boolean>>;
  runnerSearchQuery: string;
  setRunnerSearchQuery: (q: string) => void;
  onlyOnTrack: boolean;
  setOnlyOnTrack: React.Dispatch<React.SetStateAction<boolean>>;
  pinnedRunnerIds: string[];
  showPinStrip: boolean;
  setShowPinStrip: React.Dispatch<React.SetStateAction<boolean>>;
  showChuteBar: boolean;
  setShowChuteBar: (v: boolean) => void;
  showEnvPhysicsPanel: boolean;
  setShowEnvPhysicsPanel: React.Dispatch<React.SetStateAction<boolean>>;
  hasCustomEnvOrLane: boolean;
  trackLane: TrackLaneNumber;
  lapLengthMeters: number;
}

export const TracksideSetupFilterControls: React.FC<SetupFilterControlsProps> = ({
  sessionType,
  workoutPresetId,
  setWorkoutPresetId,
  raceEventLabel,
  setRaceEventLabel,
  customPlanPreset,
  restDurationSecs,
  setRestDurationSecs,
  selectedPodFilter,
  setSelectedPodFilter,
  runnerTelemetries,
  activePodKeys,
  hasAssignedEventGroups,
  isCoachingTeam,
  selectedEventGroupFilter,
  setSelectedEventGroupFilter,
  injuredAthleteCount,
  showInjuredAthletes,
  setShowInjuredAthletes,
  runnerSearchQuery,
  setRunnerSearchQuery,
  onlyOnTrack,
  setOnlyOnTrack,
  pinnedRunnerIds,
  showPinStrip,
  setShowPinStrip,
  showChuteBar,
  setShowChuteBar,
  showEnvPhysicsPanel,
  setShowEnvPhysicsPanel,
  hasCustomEnvOrLane,
  trackLane,
  lapLengthMeters,
}) => {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilterCount =
    (sessionType === 'WORKOUT' && selectedPodFilter !== 'ALL' ? 1 : 0) +
    (selectedEventGroupFilter !== 'ALL' ? 1 : 0) +
    (runnerSearchQuery.trim() ? 1 : 0) +
    (onlyOnTrack && pinnedRunnerIds.length > 0 ? 1 : 0) +
    (showInjuredAthletes ? 1 : 0) +
    (sessionType === 'WORKOUT' && showChuteBar ? 1 : 0);

  return (
  <>
    <div className="min-w-[140px] flex-1 sm:flex-initial sm:w-52">
      {sessionType === 'WORKOUT' ? (
        <select
          aria-label="Workout Preset"
          value={workoutPresetId}
          onChange={(e) => setWorkoutPresetId(e.target.value)}
          className="min-h-[44px] sm:min-h-[38px] rounded-xl ap-card-inset font-sans font-semibold text-ap-ink dark:text-ap-chalk focus:outline-none focus:ring-2 focus:ring-ap-clay dark:focus:ring-ap-volt w-full px-3 text-xs"
        >
          {customPlanPreset && (
            <option
              value="custom-plan"
              className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
            >
              Planned: {customPlanPreset.label}
            </option>
          )}
          {WORKOUT_STOPWATCH_PRESETS.map((p) => (
            <option
              key={p.id}
              value={p.id}
              className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
            >
              {p.label}
            </option>
          ))}
        </select>
      ) : (
        <select
          aria-label="Race Event Distance"
          value={raceEventLabel}
          onChange={(e) => setRaceEventLabel(e.target.value)}
          className="min-h-[44px] sm:min-h-[38px] rounded-xl ap-card-inset font-sans font-semibold text-ap-ink dark:text-ap-chalk focus:outline-none focus:ring-2 focus:ring-ap-clay dark:focus:ring-ap-volt w-full px-3 text-xs"
        >
          {RACE_STOPWATCH_PRESETS.map((evt) => (
            <option
              key={evt.label}
              value={evt.label}
              className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
            >
              {evt.label}
              {evt.targetLaps ? ` (${evt.targetLaps} x ${evt.splitMeters}m)` : ' (Open Laps)'}
            </option>
          ))}
        </select>
      )}
    </div>

    {sessionType === 'WORKOUT' && (
      <div className="w-44 shrink-0">
        <select
          aria-label="Recovery Countdown"
          title="Auto Recovery Countdown"
          value={restDurationSecs}
          onChange={(e) => setRestDurationSecs(Number(e.target.value))}
          className="w-full min-h-[44px] sm:min-h-[38px] rounded-xl ap-card-inset px-3 text-xs font-sans font-semibold text-ap-ink dark:text-ap-chalk focus:outline-none focus:ring-2 focus:ring-ap-clay dark:focus:ring-ap-volt"
        >
          {REST_OPTIONS_SECS.map((sec) => (
            <option
              key={sec}
              value={sec}
              className="bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk"
            >
              {sec === 0 ? 'Rest: Manual' : `Rest: ${sec}s`}
            </option>
          ))}
        </select>
      </div>
    )}

    <ActionTooltip tip="Adjust outer-lane distance (e.g. Lane 4), indoor 200m oval, temperature, and heat/humidity alerts.">
      <button
        type="button"
        data-testid="stopwatch-toggle-env-physics"
        aria-expanded={showEnvPhysicsPanel}
        onClick={() => setShowEnvPhysicsPanel((prev) => !prev)}
        className={`min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1 px-2.5 rounded-xl text-xs font-semibold border cursor-pointer shrink-0 ${
          hasCustomEnvOrLane
            ? 'ap-status-caution font-bold'
            : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
        }`}
      >
        <Waves className="w-3.5 h-3.5" weight="bold" />
        <span>
          {trackLane > 1 ? `L${trackLane} (${lapLengthMeters.toFixed(0)}m)` : 'Lane & Weather'}
        </span>
      </button>
    </ActionTooltip>

    <ActionTooltip tip="Filter runners by event group, search by name, pin a heat to the track, or enable rapid finish-chute mode.">
      <button
        type="button"
        data-testid="stopwatch-filters-toggle"
        aria-expanded={filtersOpen}
        onClick={() => setFiltersOpen((prev) => !prev)}
        className={`min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold border cursor-pointer shrink-0 ${
          filtersOpen || activeFilterCount > 0
            ? 'ap-status-info font-bold'
            : 'ap-card-inset text-ap-ink dark:text-ap-chalk'
        }`}
      >
        <span>{activeFilterCount > 0 ? `Filters & Heat (${activeFilterCount})` : 'Filters & Heat'}</span>
        <span aria-hidden="true">{filtersOpen ? '▴' : '▾'}</span>
      </button>
    </ActionTooltip>

    {filtersOpen && (
      <div
        data-testid="stopwatch-filters-drawer"
        className="w-full flex flex-wrap items-center gap-1.5 pt-2 mt-1 border-t border-ap-frame/10 dark:border-white/10"
      >
        {sessionType === 'WORKOUT' && (
          <select
            aria-label="Filter runners by pacing pod"
            value={selectedPodFilter}
            onChange={(e) => setSelectedPodFilter(e.target.value)}
            className="min-h-[44px] sm:min-h-[36px] rounded-xl ap-card-inset px-2.5 text-xs font-sans font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
          >
            <option value="ALL">All Pace Groups ({runnerTelemetries.length})</option>
            {activePodKeys.map((podKey) => {
              const count = runnerTelemetries.filter((t) => t.podKey === podKey).length;
              return (
                <option key={podKey} value={podKey}>
                  {podKey} ({count})
                </option>
              );
            })}
          </select>
        )}

        {(hasAssignedEventGroups || isCoachingTeam) && (
          <select
            data-testid="stopwatch-event-group-filter"
            aria-label="Filter runners by event group"
            value={selectedEventGroupFilter}
            onChange={(e) =>
              setSelectedEventGroupFilter(e.target.value as 'ALL' | CoachEventGroup)
            }
            className="min-h-[44px] sm:min-h-[36px] rounded-xl ap-card-inset px-2.5 text-xs font-sans font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
          >
            <option value="ALL">All Groups</option>
            {EVENT_GROUP_FILTER_LABELS.map((grp) => (
              <option key={grp.value} value={grp.value}>
                {grp.label}
              </option>
            ))}
          </select>
        )}

        <input
          type="search"
          aria-label="Find runner"
          value={runnerSearchQuery}
          onChange={(e) => setRunnerSearchQuery(e.target.value)}
          placeholder="Find runner..."
          className="min-h-[44px] sm:min-h-[36px] w-36 sm:w-44 rounded-xl ap-card-inset px-2.5 text-xs text-ap-ink dark:text-ap-chalk"
        />

        <div className="inline-flex items-center gap-1 shrink-0">
          <ActionTooltip tip="Filter the timing board to show only athletes pinned to the active heat.">
            <button
              type="button"
              data-testid="stopwatch-on-track-toggle"
              aria-pressed={onlyOnTrack}
              onClick={() => {
                if (pinnedRunnerIds.length === 0) setShowPinStrip(true);
                else setOnlyOnTrack((prev) => !prev);
              }}
              className={`min-h-[44px] sm:min-h-[36px] px-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                onlyOnTrack && pinnedRunnerIds.length > 0
                  ? 'liquid-capsule-active border-ap-frame/30 dark:border-ap-volt/50'
                  : 'ap-card-inset text-ap-ink dark:text-ap-chalk border-transparent'
              }`}
            >
              On Track{pinnedRunnerIds.length > 0 ? ` (${pinnedRunnerIds.length})` : ''}
            </button>
          </ActionTooltip>
          <ActionTooltip tip="Choose which athletes are stepping to the line for the current heat.">
            <button
              type="button"
              aria-expanded={showPinStrip}
              onClick={() => setShowPinStrip((prev) => !prev)}
              className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-xl ap-card-inset text-xs font-semibold text-ap-muted dark:text-ap-muted-dark cursor-pointer"
            >
              {showPinStrip ? 'Hide Heat' : 'Pin Heat'}
            </button>
          </ActionTooltip>
        </div>

        {sessionType === 'WORKOUT' && (
          <ActionTooltip tip="Open a rapid finish-chute tapper to capture tightly packed finishers first, then assign athlete names.">
            <button
              type="button"
              data-testid="stopwatch-toggle-chute"
              aria-pressed={showChuteBar}
              onClick={() => setShowChuteBar(!showChuteBar)}
              className={`min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded-xl text-xs font-semibold border cursor-pointer shrink-0 ${
                showChuteBar
                  ? 'ap-status-info font-bold'
                  : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <Lightning className="w-3.5 h-3.5" weight="bold" />
              <span>{showChuteBar ? 'Chute ON' : 'Finish Chute'}</span>
            </button>
          </ActionTooltip>
        )}

        {injuredAthleteCount > 0 && (
          <button
            type="button"
            data-testid="stopwatch-show-injured-toggle"
            aria-pressed={showInjuredAthletes}
            onClick={() => setShowInjuredAthletes((prev) => !prev)}
            className={`min-h-[44px] sm:min-h-[36px] px-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
              showInjuredAthletes
                ? 'ap-status-caution'
                : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark border-transparent'
            }`}
          >
            {showInjuredAthletes
              ? `Showing Injured (${injuredAthleteCount})`
              : `Show Injured (${injuredAthleteCount})`}
          </button>
        )}
      </div>
    )}
  </>
  );
};

interface WorkoutRepControlsProps {
  stopwatchRunning: boolean;
  restDurationSecs: number;
  podsAwaitingNextRep: Array<{ podKey: string; runnerIds: string[]; waitingCount: number }>;
  repCount: number;
  repDistanceMeters: TrackRepDistanceMeters;
  setCustomRepOverride: (count: number) => void;
  setCustomDistOverride: (dist: TrackRepDistanceMeters) => void;
  startNextRepAll: (targets: string[]) => number;
  startNextRepForPod: (podKey: string, runnerIds: string[]) => number;
  playFeedback: (kind: 'GUN' | 'SPLIT' | 'CHUTE' | 'BELL') => void;
  setLiveAnnouncement: (msg: string) => void;
}

export const TracksideWorkoutRepControls: React.FC<WorkoutRepControlsProps> = ({
  stopwatchRunning,
  restDurationSecs,
  podsAwaitingNextRep,
  repCount,
  repDistanceMeters,
  setCustomRepOverride,
  setCustomDistOverride,
  startNextRepAll,
  startNextRepForPod,
  playFeedback,
  setLiveAnnouncement,
}) => (
  <div
    data-testid="stopwatch-rep-stepper"
    className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 pt-2 border-t border-black/[0.08] dark:border-white/15"
  >
    {!stopwatchRunning && (
      <>
        <div className="inline-flex items-center gap-1 shrink-0">
          <span className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-white/70">
            Reps
          </span>
          <button
            type="button"
            data-testid="stopwatch-rep-dec"
            aria-label="Decrease workout rep count"
            onClick={() => setCustomRepOverride(Math.max(1, repCount - 1))}
            className="min-h-[44px] min-w-[40px] sm:min-h-[34px] sm:min-w-[34px] rounded-lg bg-[var(--mr-wb-inset,#F4F1EA)] hover:bg-black/[0.07] border border-black/[0.12] dark:bg-white/12 dark:hover:bg-white/20 dark:border-white/15 font-mono text-sm font-bold text-ap-ink dark:text-[#F6F3EC] cursor-pointer"
          >
            -
          </button>
          <span
            data-testid="stopwatch-rep-count"
            className="px-1.5 font-mono text-xs font-bold tabular-nums text-ap-ink dark:text-[#F6F3EC] whitespace-nowrap"
          >
            {repCount} reps
          </span>
          <button
            type="button"
            data-testid="stopwatch-rep-inc"
            aria-label="Increase workout rep count"
            onClick={() => setCustomRepOverride(Math.min(30, repCount + 1))}
            className="min-h-[44px] min-w-[40px] sm:min-h-[34px] sm:min-w-[34px] rounded-lg bg-[var(--mr-wb-inset,#F4F1EA)] hover:bg-black/[0.07] border border-black/[0.12] dark:bg-white/12 dark:hover:bg-white/20 dark:border-white/15 font-mono text-sm font-bold text-ap-ink dark:text-[#F6F3EC] cursor-pointer"
          >
            +
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Quick rep distance">
          {([30, 60, 100, 200, 400, 800, 1000, 1600] as const).map((dist) => {
            const isSelected = repDistanceMeters === dist;
            return (
              <button
                key={dist}
                type="button"
                data-testid={`stopwatch-dist-${dist}`}
                aria-pressed={isSelected}
                onClick={() => setCustomDistOverride(dist)}
                className={`min-h-[44px] sm:min-h-[34px] px-2 sm:px-2.5 rounded-lg font-mono text-2xs font-bold transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--ap-school-accent,#B83A24)] text-[#F6F3EC] border border-[var(--ap-school-accent,#B83A24)] dark:bg-[#D8FF2A] dark:text-[#121413] dark:border-[#D8FF2A] shadow-xs'
                    : 'bg-[var(--mr-wb-inset,#F4F1EA)] text-ap-muted hover:bg-black/[0.07] hover:text-ap-ink border border-black/[0.12] dark:bg-white/10 dark:text-white/80 dark:hover:bg-white/20 dark:hover:text-white dark:border-white/15'
                }`}
              >
                {dist}m
              </button>
            );
          })}
        </div>
      </>
    )}

    {stopwatchRunning && restDurationSecs > 0 && podsAwaitingNextRep.length > 0 && (
      <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto sm:ml-auto">
        <button
          type="button"
          data-testid="stopwatch-start-next-rep-btn"
          onClick={() => {
            const allTargets = Array.from(
              new Set(podsAwaitingNextRep.flatMap((p) => [p.podKey, ...p.runnerIds]))
            );
            const startSecs = startNextRepAll(allTargets);
            playFeedback('GUN');
            setLiveAnnouncement(
              `Started next rep for resting runners at ${formatTrackMark(startSecs, 2)}`
            );
          }}
          className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1 px-3 rounded-lg ap-btn-primary text-2xs font-bold cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" weight="fill" />
          <span>Start Next Rep</span>
        </button>
        {podsAwaitingNextRep.length > 1 &&
          podsAwaitingNextRep.map((pod) => (
            <button
              key={`next-rep-${pod.podKey}`}
              type="button"
              data-testid={`stopwatch-start-next-rep-${pod.podKey}`}
              onClick={() => {
                const startSecs = startNextRepForPod(pod.podKey, pod.runnerIds);
                playFeedback('GUN');
                setLiveAnnouncement(
                  `Started next rep for ${pod.podKey} at ${formatTrackMark(startSecs, 2)}`
                );
              }}
              className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg ap-status-info font-mono text-2xs font-bold cursor-pointer"
            >
              Go {pod.podKey} ({pod.waitingCount})
            </button>
          ))}
      </div>
    )}
  </div>
);

interface RecentSwapStripProps {
  tapGapSecs: number;
  prevRunnerName: string;
  lastRunnerName: string;
  onSwapLastTwo: () => void;
}

export const TracksideRecentSwapStrip: React.FC<RecentSwapStripProps> = ({
  tapGapSecs,
  prevRunnerName,
  lastRunnerName,
  onSwapLastTwo,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl ap-status-info px-3 py-2 text-xs">
    <span className="font-mono font-semibold truncate">
      Close finish detected ({tapGapSecs.toFixed(2)}s gap): {prevRunnerName} → {lastRunnerName}
    </span>
    <button
      type="button"
      data-testid="stopwatch-swap-last-two-btn"
      onClick={onSwapLastTwo}
      className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#121413] text-[#D8FF2A] font-mono text-2xs font-bold cursor-pointer shrink-0"
    >
      <ArrowsLeftRight className="w-3.5 h-3.5" weight="bold" />
      <span>Swap Last 2</span>
    </button>
  </div>
);
