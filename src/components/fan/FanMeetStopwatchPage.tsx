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

const PUBLIC_MEET_SCHEDULE = [
  { time: '3:30 PM', eventCode: '4x800m', label: 'Varsity 4×800m Relay', status: 'Completed' },
  { time: '3:55 PM', eventCode: '100mH', label: 'Girls 100m Hurdles', status: 'Completed' },
  { time: '4:05 PM', eventCode: '110mH', label: 'Boys 110m Hurdles', status: 'Completed' },
  { time: '4:15 PM', eventCode: '100m', label: 'Varsity 100m Dash', status: 'Up Next' },
  { time: '4:30 PM', eventCode: '1600m', label: 'Varsity 1600m Run', status: 'Checking In' },
  { time: '4:50 PM', eventCode: '4x100m', label: 'Varsity 4×100m Relay', status: 'Scheduled' },
  { time: '5:05 PM', eventCode: '400m', label: 'Varsity 400m Dash', status: 'Scheduled' },
  { time: '5:25 PM', eventCode: '800m', label: 'Varsity 800m Run', status: 'Scheduled' },
  { time: '5:45 PM', eventCode: '200m', label: 'Varsity 200m Dash', status: 'Scheduled' },
  { time: '6:05 PM', eventCode: '3200m', label: 'Varsity 3200m Run', status: 'Scheduled' },
  { time: '6:30 PM', eventCode: '4x400m', label: 'Varsity 4×400m Relay', status: 'Scheduled' },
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
  const [runners, setRunners] = useState<FanRunner[]>([
    { id: 'fan-r1', name: 'Runner 1', lane: 'L1' },
    { id: 'fan-r2', name: 'Runner 2', lane: 'L2' },
    { id: 'fan-r3', name: 'Runner 3', lane: 'L3' },
  ]);
  const [newRunnerName, setNewRunnerName] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Strictly ephemeral in-memory stopwatch state (zero localStorage / zero server writes!)
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const startedAtRef = useRef(0);
  const accumulatedRef = useRef(0);
  const [splitsByRunner, setSplitsByRunner] = useState<Record<string, number[]>>({});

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
    setCopiedSummary(false);
  }, []);

  const handleSelectEvent = (code: string) => {
    setSelectedEventCode(code);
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
      heatOrFlightLabel: `${eventConfig.maxSplits === 1 ? '1 Finish Split' : `${eventConfig.maxSplits} Lap Splits`} · Ephemeral`,
      scheduledTimeLabel: 'Fan Mode',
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

  const handleCopySummary = async () => {
    const lines = [
      `MeetReady Fan Splits — ${eventConfig.label}`,
      ...runners
        .filter((r) => (splitsByRunner[r.id] || []).length > 0)
        .map((r) => {
          const list = splitsByRunner[r.id] || [];
          const formatted = list
            .map((s, i) => `${eventConfig.splitLabels[i] || `L${i + 1}`} ${formatTrackSplitTime(s)}`)
            .join(' · ');
          return `${r.name}: ${formatted}`;
        }),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore clipboard errors
    }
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
        {/* Clean Editorial Sub-Tabs + Ephemeral Notice */}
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
            Ephemeral session · Splits stay in your browser tab only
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
                        {ev.label} ({ev.maxSplits === 1 ? '1 finish' : `${ev.maxSplits} splits`})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center gap-2">
                  {totalRecordedRunners > 0 && (
                    <ActionTooltip tip="Copy all recorded times and splits from this heat to paste into a text message.">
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
                            <span>Copy Splits</span>
                          </>
                        )}
                      </button>
                    </ActionTooltip>
                  )}
                </div>
              </div>

              {/* Quick Add / Rename Athletes in Heat */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-ap-frame/10 dark:border-white/10">
                {runners.map((r, idx) => (
                  <div
                    key={r.id}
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
