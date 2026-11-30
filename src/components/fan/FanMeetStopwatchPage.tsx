import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AeroPulseLogo } from '../AeroPulseLogo';
import { MeetDayTrackInstrument } from '../coach/MeetDayTrackInstrument';
import { ActionTooltip } from '../ui/ActionTooltip';
import type { MeetDayQueueItem } from '../../utils/meetDayScheduleHelpers';
import {
  formatTrackSplitTime,
  getRaceEventSplitConfig,
  STANDARD_TRACK_EVENT_CONFIGS,
} from '../../utils/splitTimeFormat';
import {
  ArrowLeft,
  Check,
  Copy,
  Flag,
  Moon,
  Plus,
  Sun,
  Timer,
  Trash,
  Trophy,
} from '../icons/PhosphorIcons';

interface FanRunner {
  id: string;
  name: string;
  lane: string;
}

interface FanChuteEntry {
  id: string;
  place: number;
  timeSecs: number;
  assignedRunnerId?: string;
}

export interface FanSavedUnofficialHeat {
  id: string;
  savedAtIso: string;
  eventCode: string;
  eventLabel: string;
  runners: Array<{
    name: string;
    splitsSecs: number[];
    splitLabels: string[];
  }>;
}

const FAN_UNOFFICIAL_SPLITS_STORAGE_KEY = 'meetready_fan_unofficial_splits_v1';

function loadSavedFanHeats(): FanSavedUnofficialHeat[] {
  try {
    const raw = window.localStorage.getItem(FAN_UNOFFICIAL_SPLITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 25) : [];
  } catch {
    return [];
  }
}

function saveFanHeatsToDevice(heats: FanSavedUnofficialHeat[]): void {
  try {
    window.localStorage.setItem(
      FAN_UNOFFICIAL_SPLITS_STORAGE_KEY,
      JSON.stringify(heats.slice(0, 25))
    );
  } catch {
    // ignore storage quota errors
  }
}

function buildDefaultFanRunners(isRelay: boolean): FanRunner[] {
  if (isRelay) {
    return [
      { id: 'fan-r1', name: 'Leg 1', lane: 'L1' },
      { id: 'fan-r2', name: 'Leg 2', lane: 'L2' },
      { id: 'fan-r3', name: 'Leg 3', lane: 'L3' },
      { id: 'fan-r4', name: 'Anchor', lane: 'L4' },
    ];
  }
  return [
    { id: 'fan-r1', name: 'Runner 1', lane: 'L1' },
    { id: 'fan-r2', name: 'Runner 2', lane: 'L2' },
    { id: 'fan-r3', name: 'Runner 3', lane: 'L3' },
  ];
}

const PUBLIC_MEET_SCHEDULE = [
  { time: '3:30 PM', eventCode: '4x800m', label: 'Varsity 4×800m Relay', status: 'Completed' },
  { time: '3:55 PM', eventCode: '100mH', label: 'Girls 100m Hurdles', status: 'Completed' },
  { time: '4:05 PM', eventCode: '110mH', label: 'Boys 110m Hurdles', status: 'Completed' },
  { time: '4:15 PM', eventCode: '100m', label: 'Varsity 100m Dash', status: 'Up Next' },
  { time: '4:30 PM', eventCode: '1600m', label: 'Varsity 1600m Run', status: 'Checking In' },
  { time: '4:45 PM', eventCode: 'Mile', label: 'Varsity 1 Mile Run', status: 'Scheduled' },
  { time: '5:00 PM', eventCode: '4x100m', label: 'Varsity 4×100m Relay', status: 'Scheduled' },
  { time: '5:15 PM', eventCode: '400m', label: 'Varsity 400m Dash', status: 'Scheduled' },
  { time: '5:30 PM', eventCode: '800m', label: 'Varsity 800m Run', status: 'Scheduled' },
  { time: '5:45 PM', eventCode: '200m', label: 'Varsity 200m Dash', status: 'Scheduled' },
  { time: '6:05 PM', eventCode: '3200m', label: 'Varsity 3200m Run', status: 'Scheduled' },
  { time: '6:25 PM', eventCode: 'SMR', label: 'Sprint Medley Relay (SMR)', status: 'Scheduled' },
  { time: '6:40 PM', eventCode: 'DMR', label: 'Distance Medley Relay (DMR)', status: 'Scheduled' },
  { time: '7:00 PM', eventCode: '4x400m', label: 'Varsity 4×400m Relay', status: 'Scheduled' },
] as const;

export interface FanMeetStopwatchPageProps {
  isDark?: boolean;
  onToggleDark?: () => void;
  onBackToSignIn: () => void;
}

export const FanMeetStopwatchPage: React.FC<FanMeetStopwatchPageProps> = ({
  isDark = false,
  onToggleDark,
  onBackToSignIn,
}) => {
  const [fanTab, setFanTab] = useState<'STOPWATCH' | 'SCHEDULE'>('STOPWATCH');
  const [selectedEventCode, setSelectedEventCode] = useState<string>('800m');
  const [runners, setRunners] = useState<FanRunner[]>(() => buildDefaultFanRunners(false));
  const [newRunnerName, setNewRunnerName] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [savedHeats, setSavedHeats] = useState<FanSavedUnofficialHeat[]>(() =>
    loadSavedFanHeats()
  );

  // Live stopwatch + Finish Chute state
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAtRef = useRef(0);
  const accumulatedRef = useRef(0);
  const [splitsByRunner, setSplitsByRunner] = useState<Record<string, number[]>>({});
  const [chuteQueue, setChuteQueue] = useState<FanChuteEntry[]>([]);

  const eventConfig = useMemo(
    () => getRaceEventSplitConfig(selectedEventCode),
    [selectedEventCode]
  );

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

  const handleReset = useCallback(() => {
    setRunning(false);
    accumulatedRef.current = 0;
    startedAtRef.current = 0;
    setElapsedMs(0);
    setSplitsByRunner({});
    setChuteQueue([]);
    setCopiedSummary(false);
    setSavedNotice(null);
  }, []);

  const handleSelectEvent = (code: string) => {
    setSelectedEventCode(code);
    const nextCfg = getRaceEventSplitConfig(code);
    // Always default to 4 athletes for relays (Leg 1..Anchor); keep user-added runners if > 4
    setRunners((prev) => {
      if (nextCfg.isRelay) {
        if (prev.length < 4) {
          return buildDefaultFanRunners(true);
        }
        return prev;
      }
      const isDefaultRelayNames =
        prev.length === 4 &&
        prev[0]?.name === 'Leg 1' &&
        prev[3]?.name === 'Anchor';
      return isDefaultRelayNames ? buildDefaultFanRunners(false) : prev;
    });
    handleReset();
  };

  const handleToggleGun = useCallback(() => {
    if (running) {
      accumulatedRef.current += performance.now() - startedAtRef.current;
      setElapsedMs(accumulatedRef.current);
      setRunning(false);
    } else {
      startedAtRef.current = performance.now();
      setRunning(true);
    }
  }, [running]);

  const handleTapRunnerSplit = useCallback(
    (entryId: string) => {
      const existing = splitsByRunner[entryId] || [];
      if (existing.length >= eventConfig.maxSplits) return;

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
        if (list.length >= eventConfig.maxSplits) return prev;
        return { ...prev, [entryId]: [...list, splitSecs] };
      });
    },
    [elapsedMs, eventConfig.maxSplits, running, splitsByRunner]
  );

  const handleTapChute = useCallback(() => {
    let currentMs = elapsedMs;
    if (!running && currentMs === 0) {
      startedAtRef.current = performance.now();
      setRunning(true);
      currentMs = 100;
    } else if (running) {
      currentMs = accumulatedRef.current + (performance.now() - startedAtRef.current);
      setElapsedMs(currentMs);
    }
    const timeSecs = Math.max(0.1, Math.round((currentMs / 1000) * 100) / 100);
    setChuteQueue((prev) => [
      ...prev,
      {
        id: `chute-${Date.now()}-${prev.length + 1}`,
        place: prev.length + 1,
        timeSecs,
      },
    ]);
  }, [elapsedMs, running]);

  const handleAssignChuteToRunner = (chuteId: string, runnerId: string) => {
    const entry = chuteQueue.find((c) => c.id === chuteId);
    if (!entry) return;
    setChuteQueue((prev) =>
      prev.map((c) => (c.id === chuteId ? { ...c, assignedRunnerId: runnerId } : c))
    );
    setSplitsByRunner((prev) => {
      const list = prev[runnerId] || [];
      if (list.length >= eventConfig.maxSplits) return prev;
      return { ...prev, [runnerId]: [...list, entry.timeSecs] };
    });
  };

  const handleUndoRunnerSplit = useCallback((entryId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSplitsByRunner((prev) => {
      const list = prev[entryId] || [];
      if (list.length === 0) return prev;
      return { ...prev, [entryId]: list.slice(0, -1) };
    });
  }, []);

  const handleAddRunner = (e: React.FormEvent) => {
    e.preventDefault();
    if (runners.length >= 8) return;
    const idx = runners.length + 1;
    const cleanName = newRunnerName.trim() || `Runner ${idx}`;
    setRunners((prev) => [
      ...prev,
      { id: `fan-r-${Date.now()}-${idx}`, name: cleanName, lane: `L${idx}` },
    ]);
    setNewRunnerName('');
  };

  const handleRemoveRunner = (id: string) => {
    if (runners.length <= 1) return;
    setRunners((prev) => prev.filter((r) => r.id !== id));
    setSplitsByRunner((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const queueItem = useMemo<MeetDayQueueItem>(
    () => ({
      id: `fan-heat-${eventConfig.eventCode}`,
      kind: 'TRACK',
      eventCode: eventConfig.eventCode,
      eventLabel: eventConfig.label,
      divisionLabel: eventConfig.label,
      heatOrFlightLabel: eventConfig.isRelay ? 'Relay Mode · Unofficial' : 'Fan Mode · Unofficial',
      scheduledTimeLabel: 'Hand-Timed',
      hasDelayApplied: false,
      sortMinutes: 0,
      catalogOrder: 0,
      athletes: runners.map((r) => ({
        entryId: r.id,
        name: r.name,
        laneOrHip: r.lane,
      })),
    }),
    [eventConfig, runners]
  );

  const totalRecordedRunners = useMemo(
    () => runners.filter((r) => (splitsByRunner[r.id] || []).length > 0).length,
    [runners, splitsByRunner]
  );

  const buildHeatSummaryText = (
    evLabel: string,
    heatRunners: Array<{ name: string; splitsSecs: number[]; splitLabels: string[] }>
  ) => {
    const lines = [
      `MeetReady Unofficial Fan Splits — ${evLabel}`,
      ...heatRunners.map((r) => {
        const formatted = r.splitsSecs
          .map((s, i) => `${r.splitLabels[i] || `L${i + 1}`} ${formatTrackSplitTime(s)}`)
          .join(' · ');
        return `${r.name}: ${formatted}`;
      }),
    ];
    return lines.join('\n');
  };

  const handleCopySummary = async () => {
    const heatRunners = runners
      .filter((r) => (splitsByRunner[r.id] || []).length > 0)
      .map((r) => ({
        name: r.name,
        splitsSecs: splitsByRunner[r.id] || [],
        splitLabels: eventConfig.splitLabels,
      }));
    try {
      await navigator.clipboard.writeText(buildHeatSummaryText(eventConfig.label, heatRunners));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveUnofficialToDevice = () => {
    const heatRunners = runners
      .filter((r) => (splitsByRunner[r.id] || []).length > 0)
      .map((r) => ({
        name: r.name,
        splitsSecs: splitsByRunner[r.id] || [],
        splitLabels: eventConfig.splitLabels,
      }));
    if (heatRunners.length === 0) return;
    const entry: FanSavedUnofficialHeat = {
      id: `fan-save-${Date.now()}`,
      savedAtIso: new Date().toISOString(),
      eventCode: eventConfig.eventCode,
      eventLabel: eventConfig.label,
      runners: heatRunners,
    };
    const next = [entry, ...savedHeats].slice(0, 25);
    setSavedHeats(next);
    saveFanHeatsToDevice(next);
    setSavedNotice('Saved unofficial hand-timed splits privately on this device ✓');
  };

  const handleDeleteSavedHeat = (id: string) => {
    const next = savedHeats.filter((h) => h.id !== id);
    setSavedHeats(next);
    saveFanHeatsToDevice(next);
  };

  return (
    <div
      data-testid="fan-view-page"
      className="min-h-screen bg-[var(--ap-outer-bg)] text-ap-ink dark:text-ap-chalk flex flex-col"
    >
      {/* Clean Fan Header */}
      <header className="sticky top-0 z-30 liquid-glass-header border-b border-ap-frame/15 dark:border-white/15">
        <div className="max-w-[1040px] mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <AeroPulseLogo size="sm" mode="horizontal" teamBrand={null} />
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full ap-card-inset font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark">
              Public Fan View · No Login
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleDark && (
              <ActionTooltip tip={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}>
                <button
                  type="button"
                  onClick={onToggleDark}
                  aria-label="Toggle color theme"
                  className="min-h-[38px] w-[38px] rounded-lg ap-card-inset inline-flex items-center justify-center cursor-pointer"
                >
                  {isDark ? (
                    <Sun className="w-4 h-4 ap-text-brand" weight="fill" />
                  ) : (
                    <Moon className="w-4 h-4 text-ap-ink" weight="fill" />
                  )}
                </button>
              </ActionTooltip>
            )}
            <button
              type="button"
              data-testid="fan-view-back-btn"
              onClick={onBackToSignIn}
              className="ap-btn-secondary !min-h-[38px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Sign In / Team Hub</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1040px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4 flex-1">
        {/* Clean Editorial Sub-Tabs + Privacy Notice */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ap-frame/15 dark:border-white/15 pb-0.5">
          <div role="tablist" aria-label="Fan View modes" className="flex items-center gap-5">
            <button
              type="button"
              role="tab"
              data-testid="fan-tab-stopwatch"
              aria-selected={fanTab === 'STOPWATCH'}
              onClick={() => setFanTab('STOPWATCH')}
              className={`min-h-[42px] px-1 text-sm font-bold border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
                fanTab === 'STOPWATCH'
                  ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk'
                  : 'border-transparent text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <Timer className="w-4 h-4" />
              <span>Multi-Athlete Stopwatch</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="fan-tab-schedule"
              aria-selected={fanTab === 'SCHEDULE'}
              onClick={() => setFanTab('SCHEDULE')}
              className={`min-h-[42px] px-1 text-sm font-bold border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
                fanTab === 'SCHEDULE'
                  ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk'
                  : 'border-transparent text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>Meet Schedule</span>
            </button>
          </div>

          <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
            Private to your device · Hand-timed splits stay unofficial &amp; shareable
          </span>
        </div>

        {fanTab === 'STOPWATCH' ? (
          <div className="space-y-4">
            {/* Event Selector & Custom Runner Setup */}
            <section className="rounded-2xl liquid-glass p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                    Select Event
                  </span>
                  <select
                    data-testid="fan-event-select"
                    value={selectedEventCode}
                    onChange={(e) => handleSelectEvent(e.target.value)}
                    className="min-h-[40px] rounded-xl ap-card-inset px-3 text-sm font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
                  >
                    {STANDARD_TRACK_EVENT_CONFIGS.map((ev) => (
                      <option key={ev.eventCode} value={ev.eventCode}>
                        {ev.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  {totalRecordedRunners > 0 && (
                    <>
                      <ActionTooltip tip="Save these unofficial hand-timed splits privately on this device (visible only to you, even alongside official FAT times).">
                        <button
                          type="button"
                          data-testid="fan-save-unofficial-btn"
                          onClick={handleSaveUnofficialToDevice}
                          className="ap-btn-primary !min-h-[38px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Save Unofficial Splits (My Device)</span>
                        </button>
                      </ActionTooltip>
                      <ActionTooltip tip="Copy all recorded times and splits from this heat to share with runners via text message.">
                        <button
                          type="button"
                          data-testid="fan-copy-results-btn"
                          onClick={() => void handleCopySummary()}
                          className="ap-btn-secondary !min-h-[38px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedSummary ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copied Splits!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy / Share Splits</span>
                            </>
                          )}
                        </button>
                      </ActionTooltip>
                    </>
                  )}
                </div>
              </div>

              {savedNotice && (
                <div
                  role="status"
                  data-testid="fan-save-unofficial-notice"
                  className="rounded-xl ap-status-prime px-3 py-1.5 text-2xs font-semibold"
                >
                  {savedNotice}
                </div>
              )}

              {/* Quick Add / Rename Athletes in Heat */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-ap-frame/10 dark:border-white/10">
                {runners.map((r, idx) => (
                  <div
                    key={r.id}
                    data-testid={`fan-runner-chip-${idx}`}
                    className="inline-flex items-center gap-1 rounded-lg ap-card-inset px-2 py-1 text-xs"
                  >
                    <span className="font-mono text-2xs font-bold ap-text-brand">{r.lane}</span>
                    <input
                      type="text"
                      aria-label={`Rename runner ${idx + 1}`}
                      value={r.name}
                      onChange={(e) =>
                        setRunners((prev) =>
                          prev.map((item) =>
                            item.id === r.id ? { ...item, name: e.target.value } : item
                          )
                        )
                      }
                      className="w-24 bg-transparent text-xs font-semibold text-ap-ink dark:text-ap-chalk focus:outline-none"
                    />
                    {runners.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${r.name}`}
                        onClick={() => handleRemoveRunner(r.id)}
                        className="text-ap-muted hover:text-rose-600 cursor-pointer p-0.5"
                      >
                        <Trash className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}

                {runners.length < 8 && (
                  <form onSubmit={handleAddRunner} className="inline-flex items-center gap-1.5">
                    <input
                      type="text"
                      data-testid="fan-add-runner-input"
                      value={newRunnerName}
                      onChange={(e) => setNewRunnerName(e.target.value)}
                      placeholder="Add athlete name…"
                      className="min-h-[34px] w-36 rounded-lg border border-stone-300 dark:border-ap-edge bg-white dark:bg-ap-turf px-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      data-testid="fan-add-runner-btn"
                      className="ap-btn-secondary !min-h-[34px] px-2.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </form>
                )}
              </div>
            </section>

            {/* Bespoke Oval + Radial Chronometer + Finish Tape + Lane Tap Strips */}
            <MeetDayTrackInstrument
              item={queueItem}
              schoolMonogram="FAN"
              running={running}
              elapsedMs={elapsedMs}
              splitsByRunner={splitsByRunner}
              totalRecordedRunners={totalRecordedRunners}
              isSavingHeat={false}
              onToggleGun={handleToggleGun}
              onReset={handleReset}
              onTapRunnerSplit={handleTapRunnerSplit}
              onUndoRunnerSplit={handleUndoRunnerSplit}
            />

            {/* Finish Chute Capture Panel (mirrors Coach Stopwatch Chute + clear explanation) */}
            <section
              data-testid="fan-chute-panel"
              className="rounded-2xl liquid-glass p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                    <Flag className="w-4 h-4 ap-text-brand" />
                    <span>Finish Chute Mode</span>
                  </div>
                  <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                    How to use Chute: during a crowded finish, tap <strong>Record Chute Finish</strong> each time any runner crosses the line to capture exact times in order, then assign each runner below once the race settles.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="fan-chute-tap-btn"
                  onClick={handleTapChute}
                  className="ap-btn-primary !min-h-[42px] px-4 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Record Chute Finish ({chuteQueue.length})</span>
                </button>
              </div>

              {chuteQueue.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2 border-t border-ap-frame/10 dark:border-white/10">
                  {chuteQueue.map((entry) => (
                    <div
                      key={entry.id}
                      data-testid={`fan-chute-entry-${entry.place}`}
                      className="rounded-xl ap-card-inset p-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-mono text-2xs font-bold ap-text-brand mr-1.5">
                          #{entry.place}
                        </span>
                        <span className="font-mono tabular-nums font-extrabold text-ap-ink dark:text-ap-chalk">
                          {formatTrackSplitTime(entry.timeSecs)}
                        </span>
                      </div>
                      <select
                        aria-label={`Assign chute place #${entry.place}`}
                        value={entry.assignedRunnerId || ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            handleAssignChuteToRunner(entry.id, e.target.value);
                          }
                        }}
                        className="min-h-[30px] rounded-lg border border-stone-300 dark:border-ap-edge bg-white dark:bg-ap-carbon px-2 text-2xs font-semibold"
                      >
                        <option value="">Assign runner…</option>
                        {runners.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Saved Unofficial Hand-Timed Splits (Private to This Device Only) */}
            {savedHeats.length > 0 && (
              <section
                data-testid="fan-saved-unofficial-list"
                className="rounded-2xl liquid-glass p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                      Your Saved Unofficial Splits (This Device Only)
                    </h2>
                    <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                      Visible only in your browser — keep your hand-timed splits to text runners even when official FAT finish times post without lap splits.
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {savedHeats.map((heat) => (
                    <div
                      key={heat.id}
                      className="rounded-xl ap-card-inset p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                            {heat.eventLabel}
                          </span>
                          <span className="px-1.5 py-0.5 rounded font-mono text-2xs font-bold ap-status-info">
                            Unofficial · Private
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void navigator.clipboard?.writeText(
                                buildHeatSummaryText(heat.eventLabel, heat.runners)
                              )
                            }
                            className="text-2xs font-bold ap-text-brand hover:underline cursor-pointer"
                          >
                            Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSavedHeat(heat.id)}
                            className="text-2xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      <div className="space-y-0.5 font-mono tabular-nums text-2xs text-ap-muted dark:text-ap-muted-dark">
                        {heat.runners.map((r, i) => (
                          <div key={`${heat.id}-${i}`}>
                            <strong className="text-ap-ink dark:text-ap-chalk">{r.name}:</strong>{' '}
                            {r.splitsSecs
                              .map((s, si) => `${r.splitLabels[si] || `L${si + 1}`} ${formatTrackSplitTime(s)}`)
                              .join(' · ')}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <section
            data-testid="fan-meet-schedule"
            className="rounded-2xl liquid-glass overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-ap-frame/15 dark:border-white/15 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                  Standard Track Meet Order of Events
                </h2>
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Tap any event to jump straight into the multi-athlete stopwatch with exact lap splits.
                </p>
              </div>
            </div>
            <div className="divide-y divide-ap-frame/10 dark:divide-white/10">
              {PUBLIC_MEET_SCHEDULE.map((row) => (
                <div
                  key={row.eventCode}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-bold text-ap-muted dark:text-ap-muted-dark w-16">
                      {row.time}
                    </span>
                    <div>
                      <div className="font-extrabold text-ap-ink dark:text-ap-chalk">
                        {row.label}
                      </div>
                      <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        {getRaceEventSplitConfig(row.eventCode).splitLabels.join(' · ')}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md ap-card-inset font-mono text-2xs font-semibold">
                      {row.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectEvent(row.eventCode);
                        setFanTab('STOPWATCH');
                      }}
                      className="ap-btn-primary !min-h-[34px] px-3 text-xs font-bold cursor-pointer"
                    >
                      Time Event →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
