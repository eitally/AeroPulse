import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, Timer } from '../icons/PhosphorIcons';
import { ActionTooltip } from '../ui/ActionTooltip';
import type { MeetDayQueueItem } from '../../utils/meetDayScheduleHelpers';
import {
  formatTrackClockDisplay,
  formatTrackSplitTime,
  getRaceEventSplitConfig,
  parseLaneIndex,
  pointForTrackEvent,
  pointOn400mOval,
  OVAL_START_FINISH_U,
} from '../../utils/splitTimeFormat';

export interface MeetDayTrackInstrumentProps {
  item: MeetDayQueueItem;
  schoolMonogram: string;
  running: boolean;
  elapsedMs: number;
  splitsByRunner: Record<string, number[]>;
  totalRecordedRunners: number;
  isSavingHeat: boolean;
  maxSplitsOverride?: number;
  splitLabelsOverride?: string[];
  onToggleGun: () => void;
  onReset: () => void;
  onDelegateQr?: () => void;
  onOpenFullStopwatch?: () => void;
  onTapRunnerSplit: (entryId: string) => void;
  onUndoRunnerSplit: (entryId: string, e: React.MouseEvent) => void;
  onSaveAndNext?: () => void;
  saveAndNextLabel?: string;
}

/**
 * Backwards-compatible clock/split formatter using canonical MeetReady rules:
 * < 90s => `:ss.s`, >= 90s => `m:ss.s`.
 */
export function formatClockTenths(elapsedMs: number): string {
  return formatTrackClockDisplay(elapsedMs);
}

export const MeetDayTrackInstrument: React.FC<MeetDayTrackInstrumentProps> = ({
  item,
  schoolMonogram,
  running,
  elapsedMs,
  splitsByRunner,
  totalRecordedRunners,
  isSavingHeat,
  maxSplitsOverride,
  splitLabelsOverride,
  onToggleGun,
  onReset,
  onDelegateQr,
  onOpenFullStopwatch,
  onTapRunnerSplit,
  onUndoRunnerSplit,
  onSaveAndNext,
  saveAndNextLabel,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const confirmResetTimerRef = useRef<number | null>(null);
  const lastTapTimeByRunnerRef = useRef<Record<string, number>>({});
  const [keyboardShortcutsEnabled, setKeyboardShortcutsEnabled] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [replayMs, setReplayMs] = useState<number | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const shortcutHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});

  useEffect(() => {
    return () => {
      if (confirmResetTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(confirmResetTimerRef.current);
      }
    };
  }, []);

  const handleResetClick = () => {
    const hasLiveData = running || elapsedMs > 0 || totalRecordedRunners > 0;
    if (!hasLiveData) {
      setConfirmReset(false);
      onReset();
      return;
    }
    if (!confirmReset) {
      setConfirmReset(true);
      if (confirmResetTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(confirmResetTimerRef.current);
      }
      if (typeof window !== 'undefined') {
        confirmResetTimerRef.current = window.setTimeout(() => {
          setConfirmReset(false);
          confirmResetTimerRef.current = null;
        }, 3000);
      }
      return;
    }
    if (confirmResetTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(confirmResetTimerRef.current);
      confirmResetTimerRef.current = null;
    }
    setConfirmReset(false);
    onReset();
  };

  const handleDebouncedRunnerTap = (entryId: string, isFinished: boolean) => {
    if (isFinished) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = lastTapTimeByRunnerRef.current[entryId] || 0;
    if (now - last < 350) return;
    lastTapTimeByRunnerRef.current[entryId] = now;
    onTapRunnerSplit(entryId);
  };

  const eventConfig = getRaceEventSplitConfig(item.eventCode);
  const maxSplits =
    typeof maxSplitsOverride === 'number' && maxSplitsOverride > 0
      ? maxSplitsOverride
      : eventConfig.maxSplits;
  const splitLabels =
    splitLabelsOverride && splitLabelsOverride.length > 0
      ? splitLabelsOverride
      : eventConfig.splitLabels;

  const tapePins = item.athletes
    .map((ath) => {
      const list = splitsByRunner[ath.entryId] || [];
      const last = list[list.length - 1];
      return last !== undefined
        ? {
            id: ath.entryId,
            firstName: ath.name.split(' ')[0],
            secs: last,
          }
        : null;
    })
    .filter((p): p is { id: string; firstName: string; secs: number } => Boolean(p))
    .sort((a, b) => a.secs - b.secs);

  const minSecs = tapePins.length > 0 ? tapePins[0].secs : 0;
  const maxSecs =
    tapePins.length > 1
      ? Math.max(minSecs + 4, tapePins[tapePins.length - 1].secs + 1.5)
      : minSecs + 8;

  const replayMaxMs = Math.max(
    elapsedMs,
    ...tapePins.map((p) => Math.round(p.secs * 1000)),
    1000
  );
  const effectiveElapsedMs = replayMs !== null ? replayMs : elapsedMs;

  useEffect(() => {
    setReplayMs(null);
    setIsReplaying(false);
  }, [item.id]);

  useEffect(() => {
    if (running) {
      setReplayMs(null);
      setIsReplaying(false);
    }
  }, [running]);

  useEffect(() => {
    if (!isReplaying || running || typeof window === 'undefined') return;
    let rafId = 0;
    let lastTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const step = (now: number) => {
      const dt = Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;
      setReplayMs((prev) => {
        const next = (prev ?? 0) + dt;
        if (next >= replayMaxMs) {
          setIsReplaying(false);
          return replayMaxMs;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isReplaying, running, replayMaxMs]);

  shortcutHandlerRef.current = (e: KeyboardEvent) => {
    if (e.repeat) return;
    if (!keyboardShortcutsEnabled || e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      typeof document !== 'undefined' &&
      document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')
    ) {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (e.code === 'Space') {
      const interactiveTarget = target?.closest(
        'button, a, [role="button"], [role="slider"], [role="tab"]'
      );
      if (
        interactiveTarget &&
        interactiveTarget.getAttribute('data-testid') !== 'meet-day-gun-btn'
      ) {
        return;
      }
      e.preventDefault();
      onToggleGun();
      return;
    }
    if (/^[1-8]$/.test(e.key)) {
      if (replayMs !== null) return;
      const ath = item.athletes[Number(e.key) - 1];
      if (!ath) return;
      const athSplits = splitsByRunner[ath.entryId] || [];
      const athFinished = athSplits.length >= maxSplits;
      e.preventDefault();
      handleDebouncedRunnerTap(ath.entryId, athFinished);
    }
  };

  useEffect(() => {
    if (!keyboardShortcutsEnabled || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => shortcutHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [keyboardShortcutsEnabled]);

  const radius = 74;
  const circumference = 2 * Math.PI * radius;
  const secsFraction = (effectiveElapsedMs % 60_000) / 60_000;
  const dashOffset = circumference * (1 - secsFraction);

  return (
    <div className="space-y-4">
      {/* Dark Trackside Instrument Stage: Radial Chronometer + Live 400m Oval + Finish Tape */}
      <div
        data-testid="meet-day-track-instrument"
        className="rounded-2xl bg-[#141514] text-[#F7F5F0] p-4 sm:p-5 space-y-4 shadow-sm"
      >
        <div className="grid grid-cols-1 md:grid-cols-[168px_1fr] gap-5 items-center">
          {/* Tactile 60s Radial-Sweep Chronometer */}
          <div className="relative w-[168px] h-[168px] mx-auto md:mx-0 flex items-center justify-center shrink-0">
            <svg
              width="168"
              height="168"
              viewBox="0 0 168 168"
              aria-hidden="true"
              className="absolute inset-0 -rotate-90"
            >
              <circle
                cx="84"
                cy="84"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="4"
              />
              <circle
                cx="84"
                cy="84"
                r={radius}
                fill="none"
                stroke="var(--ap-school-accent-dark, #E06B55)"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={circumference.toFixed(1)}
                strokeDashoffset={dashOffset.toFixed(1)}
              />
            </svg>
            <div className="relative z-10 text-center">
              <div
                data-testid="meet-day-live-clock"
                className="font-mono tabular-nums text-3xl sm:text-[34px] font-extrabold tracking-tight leading-none text-[#F7F5F0]"
              >
                {formatTrackClockDisplay(effectiveElapsedMs)}
              </div>
              <div className="mt-1.5 text-xs font-semibold uppercase tracking-widest text-stone-300">
                {replayMs !== null
                  ? 'Replay Scrub'
                  : running
                    ? 'Clock Live'
                    : elapsedMs > 0
                      ? 'Paused'
                      : 'Ready'}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-stone-300">
                {maxSplits === 1 ? '1 finish split' : `${maxSplits} splits max`}
              </div>
            </div>
          </div>

          {/* Right Side of Instrument: Heading + Live 400m Oval + Single-Accent Controls */}
          <div className="space-y-3 min-w-0">
            <div>
              <div className="text-lg font-extrabold leading-tight text-[#F7F5F0]">
                {item.eventCode} · {item.divisionLabel}
              </div>
              <div className="text-xs text-stone-400">
                {item.heatOrFlightLabel} · {item.scheduledTimeLabel} · {item.athletes.length}{' '}
                runner{item.athletes.length === 1 ? '' : 's'}
                {splitLabels.length > 0 ? ` · Splits: ${splitLabels.join(' → ')}` : ''}
              </div>
            </div>

            {/* Custom 400m Oval Track SVG: Concentric Dotted Lane Lines + 110m Chute + Accurate Start Marks */}
            <svg
              data-testid="meet-day-oval-svg"
              viewBox="0 0 360 144"
              role="img"
              aria-label={`Live 400m oval track view for ${item.eventCode}`}
              className="w-full max-w-[400px] h-auto block"
            >
              {/* 110m Hurdles Chute Extension (bottom-left of finishing straight) */}
              <rect
                x="72"
                y="112"
                width="44"
                height="18"
                rx="2"
                fill="rgba(255,255,255,0.08)"
              />
              {/* 110mH Chute dotted lane guides */}
              {[0, 1, 2, 3, 4, 5].map((laneIdx) => {
                const y = 114 + laneIdx * 2.2;
                return (
                  <line
                    key={`chute-lane-${laneIdx}`}
                    x1="74"
                    y1={y.toFixed(1)}
                    x2="105"
                    y2={y.toFixed(1)}
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="0.6"
                    strokeDasharray="2 3"
                  />
                );
              })}

              {/* Track surface band */}
              <rect
                x="44"
                y="10"
                width="272"
                height="120"
                rx="60"
                fill="none"
                stroke="rgba(255,255,255,0.13)"
                strokeWidth="18"
              />

              {/* Concentric Lightly Dotted/Dashed Lane Lines (6 Lanes) */}
              {[0, 1, 2, 3, 4, 5].map((laneIdx) => {
                const r = 44 + laneIdx * 2.2;
                const x = 105 - r;
                const y = 70 - r;
                const w = 150 + 2 * r;
                const h = 2 * r;
                return (
                  <rect
                    key={`oval-lane-${laneIdx}`}
                    data-testid={`oval-lane-line-${laneIdx}`}
                    x={x.toFixed(1)}
                    y={y.toFixed(1)}
                    width={w.toFixed(1)}
                    height={h.toFixed(1)}
                    rx={r.toFixed(1)}
                    fill="none"
                    stroke={laneIdx === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.17)'}
                    strokeWidth={laneIdx === 0 ? '0.9' : '0.65'}
                    strokeDasharray={laneIdx === 0 ? undefined : '2.5 3.5'}
                  />
                );
              })}

              {/* 110mH Start Line Mark */}
              {eventConfig.eventCode === '110mH' && (
                <>
                  <line
                    data-testid="oval-start-mark-110mh"
                    x1="84"
                    y1="111"
                    x2="84"
                    y2="132"
                    stroke="var(--ap-school-accent-dark, #E06B55)"
                    strokeWidth="2"
                  />
                  <text x="84" y="141" textAnchor="middle" fill="rgba(255,255,255,0.78)" fontSize="9.5" fontFamily="monospace">
                    110mH START
                  </text>
                </>
              )}

              {/* Mile / 4xMile -9m Waterfall Start Mark */}
              {(eventConfig.eventCode === 'Mile' || eventConfig.eventCode === '4xMile') && (() => {
                const pInner = pointOn400mOval(OVAL_START_FINISH_U - 9 / 400, 0);
                const pOuter = pointOn400mOval(OVAL_START_FINISH_U - 9 / 400, 6);
                return (
                  <>
                    <line
                      data-testid="oval-start-mark-mile"
                      x1={pInner.x.toFixed(1)}
                      y1={pInner.y.toFixed(1)}
                      x2={pOuter.x.toFixed(1)}
                      y2={pOuter.y.toFixed(1)}
                      stroke="var(--ap-school-accent-dark, #E06B55)"
                      strokeWidth="2"
                    />
                    <text
                      x={(pInner.x - 18).toFixed(1)}
                      y="141"
                      textAnchor="middle"
                      fill="rgba(255,255,255,0.78)"
                      fontSize="9.5"
                      fontFamily="monospace"
                    >
                      MILE (-9m)
                    </text>
                  </>
                );
              })()}

              {/* 1500m 300m-Waterfall Start Mark */}
              {eventConfig.eventCode === '1500m' && (() => {
                const pInner = pointOn400mOval(OVAL_START_FINISH_U + 100 / 400, 0);
                const pOuter = pointOn400mOval(OVAL_START_FINISH_U + 100 / 400, 6);
                return (
                  <line
                    data-testid="oval-start-mark-1500m"
                    x1={pInner.x.toFixed(1)}
                    y1={pInner.y.toFixed(1)}
                    x2={pOuter.x.toFixed(1)}
                    y2={pOuter.y.toFixed(1)}
                    stroke="var(--ap-school-accent-dark, #E06B55)"
                    strokeWidth="2"
                  />
                );
              })()}

              {/* Primary Start / Finish Line */}
              <line x1="255" y1="112" x2="255" y2="132" stroke="#FFFFFF" strokeWidth="2.5" />
              <text
                x="255"
                y="141"
                textAnchor="middle"
                fill="rgba(255,255,255,0.75)"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="monospace"
              >
                FINISH
              </text>
              <text
                x="180"
                y="68"
                textAnchor="middle"
                fill="rgba(255,255,255,0.3)"
                fontSize="11"
                fontWeight="800"
                letterSpacing="3"
              >
                {schoolMonogram} · 400M
              </text>
              <text
                x="180"
                y="83"
                textAnchor="middle"
                fill="rgba(255,255,255,0.62)"
                fontSize="10"
                fontFamily="monospace"
              >
                {replayMs !== null
                  ? 'REPLAY SCRUB'
                  : running
                    ? 'LIVE LAP TRACKING'
                    : 'READY ON MARKS'}
              </text>
              {item.athletes.slice(0, 8).map((ath, idx) => {
                const splits = splitsByRunner[ath.entryId] || [];
                const effectiveSplitsCount =
                  replayMs !== null
                    ? splits.filter((s) => s * 1000 <= replayMs).length
                    : splits.length;
                const laneIdx = parseLaneIndex(ath.laneOrHip, idx);
                const pos = pointForTrackEvent({
                  eventCode: item.eventCode,
                  elapsedMs: effectiveElapsedMs,
                  runnerIndex: idx,
                  laneIndex: laneIdx,
                  splitsRecorded: effectiveSplitsCount,
                  maxSplits,
                  estLapMs: eventConfig.estLapMs,
                  distanceMeters: eventConfig.distanceMeters,
                });
                return (
                  <circle
                    key={ath.entryId}
                    data-testid={`oval-runner-dot-${idx}`}
                    cx={pos.x.toFixed(1)}
                    cy={pos.y.toFixed(1)}
                    r={idx === 0 ? 5.2 : 4}
                    fill={idx === 0 ? 'var(--ap-school-accent-dark, #E06B55)' : '#F7F5F0'}
                    stroke="#141514"
                    strokeWidth="1.6"
                  />
                );
              })}
            </svg>

            {/* Primary Control Row: Strict 1 Primary Color + Quiet Neutral Secondary + Hover Tooltips */}
            <div className="flex flex-wrap items-center gap-2">
              <ActionTooltip
                tip={
                  running
                    ? 'Pause the live heat clock without clearing recorded splits.'
                    : elapsedMs > 0
                      ? 'Resume timing this heat from the paused clock.'
                      : 'Fire the starting gun to begin timing all runners in this heat.'
                }
              >
                <button
                  type="button"
                  data-testid="meet-day-gun-btn"
                  onClick={onToggleGun}
                  className="ap-btn-primary !min-h-[44px] px-5 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Timer className="w-4 h-4" />
                  <span>{running ? 'Pause Clock' : elapsedMs > 0 ? 'Resume' : 'Start Gun'}</span>
                </button>
              </ActionTooltip>

              <ActionTooltip tip="Stop the clock and clear all unsaved splits for this heat (requires 2 taps when clock/splits are active).">
                <button
                  type="button"
                  data-testid="meet-day-reset-btn"
                  onClick={handleResetClick}
                  className={`min-h-[44px] px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    confirmReset
                      ? 'border-amber-400 bg-amber-500/25 text-amber-200 font-bold'
                      : 'border-white/20 bg-white/10 hover:bg-white/15 text-[#F7F5F0]'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{confirmReset ? 'Tap again to confirm Reset' : 'Reset'}</span>
                </button>
              </ActionTooltip>

              {onDelegateQr && (
                <ActionTooltip tip="Show a zero-login QR pass so an assistant coach or parent volunteer can time this heat from their phone.">
                  <button
                    type="button"
                    data-testid="meet-day-delegate-qr-btn"
                    onClick={onDelegateQr}
                    className="min-h-[44px] px-3.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#F7F5F0] cursor-pointer"
                  >
                    Delegate (QR)
                  </button>
                </ActionTooltip>
              )}

              {onOpenFullStopwatch && (
                <ActionTooltip tip="Open the full multi-pod stopwatch with finish chute, wave starts, and lane/weather physics.">
                  <button
                    type="button"
                    data-testid="meet-day-full-stopwatch-btn"
                    onClick={onOpenFullStopwatch}
                    className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-stone-300 hover:text-white hover:underline cursor-pointer"
                  >
                    Full Stopwatch ↗
                  </button>
                </ActionTooltip>
              )}

              <button
                type="button"
                data-testid="chrono-kb-shortcuts-toggle"
                aria-pressed={keyboardShortcutsEnabled}
                onClick={() => setKeyboardShortcutsEnabled((prev) => !prev)}
                className="hidden md:inline-flex items-center justify-center whitespace-nowrap min-h-[44px] px-3 rounded-lg border border-white/20 bg-white/5 hover:bg-white/15 font-mono text-[11px] font-bold text-[#F7F5F0] cursor-pointer"
              >
                {keyboardShortcutsEnabled ? 'Keys 1–8 / Space: ON' : 'Keys 1–8: OFF'}
              </button>
            </div>
          </div>
        </div>

        {/* Rolling MeetReady Split Tape Strip */}
        <div
          data-testid="meet-day-finish-tape"
          className="pt-3 border-t border-white/10 space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-stone-400">
            <span className="uppercase tracking-wider font-bold">Finish Tape · Split Spacing</span>
            <span>
              {tapePins.length > 0
                ? `${tapePins.length} runner${tapePins.length === 1 ? '' : 's'} pinned`
                : 'Tap any lane below to drop a split pin'}
            </span>
          </div>
          <div
            className="relative h-12 border-y border-white/15 overflow-hidden"
            style={{
              backgroundImage:
                'repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 28px)',
            }}
          >
            {tapePins.map((p) => {
              const leftPct = 6 + ((p.secs - minSecs) / Math.max(0.5, maxSecs - minSecs)) * 78;
              return (
                <div
                  key={p.id}
                  style={{ left: `${leftPct.toFixed(1)}%` }}
                  className="absolute top-0 bottom-0 w-[2px] bg-[var(--ap-school-accent-dark,#E06B55)]"
                >
                  <span className="absolute top-1 left-1.5 whitespace-nowrap text-xs font-bold text-[#F7F5F0]">
                    {p.firstName}
                  </span>
                  <span className="absolute bottom-1 left-1.5 whitespace-nowrap font-mono text-[11px] text-stone-200">
                    {formatTrackSplitTime(p.secs)}
                  </span>
                </div>
              );
            })}
          </div>
          {(tapePins.length > 0 || (!running && elapsedMs > 0)) && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                data-testid="chrono-replay-toggle-btn"
                disabled={running}
                onClick={() => {
                  if (isReplaying) {
                    setIsReplaying(false);
                    return;
                  }
                  if (replayMs === null || replayMs >= replayMaxMs) {
                    setReplayMs(0);
                  }
                  setIsReplaying(true);
                }}
                className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded border border-white/20 bg-white/10 font-mono text-[11px] font-bold text-[#F7F5F0] cursor-pointer disabled:opacity-45"
              >
                {isReplaying ? '❚❚ Pause' : '▶ Replay'}
              </button>
              <input
                type="range"
                data-testid="chrono-tape-scrub-range"
                aria-label="MeetReady Split Tape Replay Scrub"
                disabled={running}
                min={0}
                max={replayMaxMs}
                value={Math.min(replayMaxMs, Math.round(effectiveElapsedMs))}
                onChange={(e) => {
                  setIsReplaying(false);
                  setReplayMs(Number(e.target.value));
                }}
                className="flex-1 min-w-[140px] accent-[#D8FF2A] cursor-pointer disabled:opacity-45"
              />
              <button
                type="button"
                data-testid="chrono-replay-live-btn"
                onClick={() => {
                  setIsReplaying(false);
                  setReplayMs(null);
                }}
                className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded border border-white/20 bg-white/5 font-mono text-[11px] font-bold text-[#D8FF2A] cursor-pointer"
              >
                Live
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Editorial Full-Bleed Lane Tap Strips (Zero Box-Inside-Box Clutter) */}
      <div className="rounded-2xl liquid-glass overflow-hidden">
        <div className="px-4 py-2.5 border-b-2 border-ap-ink dark:border-ap-chalk/40 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Tap Athlete Lane to Split ({totalRecordedRunners}/{item.athletes.length})
          </span>
          {onSaveAndNext && (
            <ActionTooltip tip="Save all recorded splits for this heat to athlete profiles and advance to the next scheduled event.">
              <button
                type="button"
                data-testid="meet-day-save-next-btn"
                disabled={isSavingHeat}
                onClick={onSaveAndNext}
                className="ap-btn-primary !min-h-[36px] px-3.5 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isSavingHeat
                  ? 'Saving…'
                  : saveAndNextLabel ||
                    (totalRecordedRunners > 0
                      ? `Save ${totalRecordedRunners} & Next Event →`
                      : 'Next Event →')}
              </button>
            </ActionTooltip>
          )}
        </div>

        <div className="divide-y divide-ap-frame/15 dark:divide-ap-edge-dark">
          {item.athletes.map((ath, idx) => {
            const splits = splitsByRunner[ath.entryId] || [];
            const lastSplit = splits[splits.length - 1];
            const isFinished = splits.length >= maxSplits;
            const nextSplitLabel = splitLabels[splits.length] || `Split ${splits.length + 1}`;
            return (
              <div
                key={ath.entryId}
                className={`flex items-stretch transition-colors ${
                  isFinished
                    ? 'bg-[var(--ap-school-accent-tint)] border-l-4 border-l-[var(--ap-school-accent)]'
                    : lastSplit !== undefined
                      ? 'bg-[var(--ap-school-accent-tint)] border-l-4 border-l-[var(--ap-school-accent)]'
                      : 'hover:bg-ap-inset/60 dark:hover:bg-ap-turf'
                }`}
              >
                <button
                  type="button"
                  aria-disabled={isFinished ? 'true' : undefined}
                  data-testid={`meet-day-runner-card-${idx}`}
                  onClick={() => handleDebouncedRunnerTap(ath.entryId, isFinished)}
                  className={`flex-1 min-w-0 text-left px-4 py-3 min-h-[72px] flex items-center justify-between gap-3 select-none ${
                    isFinished ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-full shrink-0 inline-flex items-center justify-center font-mono text-xs font-extrabold border ${
                        lastSplit !== undefined
                          ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)] border-transparent'
                          : 'border-ap-frame/25 dark:border-ap-edge-dark text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      {ath.laneOrHip || `#${idx + 1}`}
                    </span>
                    <div className="min-w-0">
                      <div className="text-base font-extrabold text-ap-ink dark:text-ap-chalk truncate flex items-center gap-2">
                        <span>{ath.name}</span>
                        {keyboardShortcutsEnabled && idx < 8 && !isFinished && (
                          <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded-[2px] border border-ap-frame/25 dark:border-white/25 font-mono text-[10px] font-bold text-ap-muted dark:text-stone-300">
                            {idx + 1}
                          </kbd>
                        )}
                        {isFinished && (
                          <span
                            data-testid={`meet-day-runner-finished-${idx}`}
                            className="px-1.5 py-0.5 rounded bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)] font-mono text-[11px] font-bold uppercase"
                          >
                            Finished
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark truncate">
                        {ath.seedMark ? `Seed ${ath.seedMark}` : 'No seed'}
                        {splits.length > 0
                          ? ` · ${splits
                              .map((s, i) => {
                                const lapDelta = i === 0 ? s : Math.max(0.1, s - splits[i - 1]);
                                const lbl = splitLabels[i] || `L${i + 1}`;
                                return i === 0
                                  ? `${lbl} ${formatTrackSplitTime(s)}`
                                  : `${lbl} ${formatTrackSplitTime(s)} (${formatTrackSplitTime(lapDelta)})`;
                              })
                              .join(' · ')}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                    {lastSplit !== undefined ? (
                      <>
                        <div className="font-mono tabular-nums text-2xl font-black text-ap-ink dark:text-ap-chalk leading-none">
                          {formatTrackSplitTime(lastSplit)}
                        </div>
                        <span className="text-xs font-bold ap-text-brand">
                          {isFinished
                            ? `Done (${splits.length}/${maxSplits})`
                            : `${splits.length}/${maxSplits} · Next: ${nextSplitLabel}`}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                        Tap for {nextSplitLabel}
                      </span>
                    )}
                  </div>
                </button>

                {/* Dedicated Undo Button Separated From Tap-To-Split Lane Row */}
                {lastSplit !== undefined && (
                  <div className="flex items-center pr-3 pl-1 border-l border-ap-frame/10 dark:border-white/10 shrink-0">
                    <ActionTooltip tip="Remove the last recorded split for this runner so you can re-tap.">
                      <button
                        type="button"
                        data-testid={`meet-day-runner-undo-${idx}`}
                        aria-label={`Undo last split for ${ath.name}`}
                        onClick={(e) => onUndoRunnerSplit(ath.entryId, e)}
                        className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-ap-frame/25 dark:border-ap-edge-dark bg-white/80 dark:bg-ap-carbon text-xs font-bold text-ap-ink dark:text-ap-chalk hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-500/40 cursor-pointer"
                      >
                        Undo
                      </button>
                    </ActionTooltip>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Always-Visible Recorded Splits Summary Footer */}
        <div
          data-testid="meet-day-recorded-splits-table"
          className="px-4 py-2.5 bg-ap-inset/60 dark:bg-ap-turf/70 border-t border-ap-frame/15 dark:border-ap-edge-dark space-y-1 text-xs"
        >
          {item.athletes.map((ath) => {
            const list = splitsByRunner[ath.entryId] || [];
            return (
              <div key={`split-row-${ath.entryId}`} className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-ap-ink dark:text-ap-chalk min-w-[130px]">
                  {ath.name}
                </span>
                <span className="font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                  {list.length > 0
                    ? list
                        .map((s, i) => `${splitLabels[i] || `L${i + 1}`}: ${formatTrackSplitTime(s)}`)
                        .join('  ·  ')
                    : 'No splits yet'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
