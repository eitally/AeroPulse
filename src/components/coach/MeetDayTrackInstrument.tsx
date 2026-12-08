import React, { useEffect, useRef, useState } from 'react';
import { Flag, RotateCcw, Timer, Trash } from '../icons/PhosphorIcons';
import { ActionTooltip } from '../ui/ActionTooltip';
import {
  acquireNativeKeepAwake,
  releaseNativeKeepAwake,
  triggerNativeHaptic,
} from '../../utils/nativeMobileBridge';
import type { MeetDayQueueItem } from '../../utils/meetDayScheduleHelpers';
import {
  CHUTE_100M_START_X,
  CHUTE_110H_START_X,
  formatTrackClockDisplay,
  formatTrackSplitTime,
  getRaceEventSplitConfig,
  OVAL_BASE_R,
  OVAL_CX1,
  OVAL_CX2,
  OVAL_CY,
  OVAL_LANE_STEP,
  OVAL_START_FINISH_U,
  parseLaneIndex,
  pointForTrackEvent,
  pointOn400mOval,
} from '../../utils/splitTimeFormat';

export interface MeetDayTrackInstrumentProps {
  item: MeetDayQueueItem;
  schoolMonogram: string;
  running: boolean;
  elapsedMs: number;
  splitsByRunner: Record<string, number[]>;
  totalRecordedRunners: number;
  isSavingHeat: boolean;
  isPracticeMode?: boolean;
  maxSplitsOverride?: number;
  splitLabelsOverride?: string[];
  onToggleGun: () => void;
  onReset: () => void;
  onDelegateQr?: () => void;
  onOpenFullStopwatch?: () => void;
  onTapRunnerSplit: (entryId: string) => void;
  onUndoRunnerSplit: (entryId: string, e: React.MouseEvent) => void;
  onChuteTap?: () => void;
  chuteQueueCount?: number;
  onRenameRunner?: (entryId: string, nextName: string) => void;
  onRemoveRunner?: (entryId: string) => void;
  canRemoveRunner?: boolean;
  headerExtraControls?: React.ReactNode;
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
  isPracticeMode,
  maxSplitsOverride,
  splitLabelsOverride,
  onToggleGun,
  onReset,
  onDelegateQr,
  onOpenFullStopwatch,
  onTapRunnerSplit,
  onUndoRunnerSplit,
  onChuteTap,
  chuteQueueCount = 0,
  onRenameRunner,
  onRemoveRunner,
  canRemoveRunner = false,
  headerExtraControls,
  onSaveAndNext,
  saveAndNextLabel,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const confirmResetTimerRef = useRef<number | null>(null);
  const [confirmTouchPause, setConfirmTouchPause] = useState(false);
  const confirmTouchPauseTimerRef = useRef<number | null>(null);
  const lastGunPointerTypeRef = useRef<string>('');
  const lastTapTimeByRunnerRef = useRef<Record<string, number>>({});
  const [keyboardShortcutsEnabled, setKeyboardShortcutsEnabled] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [replayMs, setReplayMs] = useState<number | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const [showMobileOval, setShowMobileOval] = useState(false);
  const shortcutHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const formatHundredthsClock = (ms: number) => {
    const safe = Math.max(0, Math.floor(ms));
    const mins = Math.floor(safe / 60000);
    const secs = Math.floor((safe % 60000) / 1000);
    const cs = Math.floor((safe % 1000) / 10);
    return mins > 0
      ? `${mins}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
      : `${secs}.${String(cs).padStart(2, '0')}`;
  };

  useEffect(() => {
    return () => {
      if (confirmResetTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(confirmResetTimerRef.current);
      }
      if (confirmTouchPauseTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(confirmTouchPauseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!running && confirmTouchPause) {
      setConfirmTouchPause(false);
    }
  }, [running, confirmTouchPause]);

  // Keep screen awake on native iOS/Android & web browsers while live heat clock is running
  useEffect(() => {
    if (!running) return;
    void acquireNativeKeepAwake();
    return () => {
      void releaseNativeKeepAwake();
    };
  }, [running]);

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
    triggerNativeHaptic('LIGHT');
    onTapRunnerSplit(entryId);
  };

  const effectiveIsPractice = Boolean(isPracticeMode ?? item.id.startsWith('practice-'));
  const eventConfig = getRaceEventSplitConfig(item.eventCode);
  const maxSplits =
    typeof maxSplitsOverride === 'number' && maxSplitsOverride > 0
      ? maxSplitsOverride
      : eventConfig.maxSplits;
  const splitLabels =
    splitLabelsOverride && splitLabelsOverride.length > 0
      ? splitLabelsOverride
      : eventConfig.splitLabels;

  // Authentic 8-lane stadium track & tangential 110mH chute geometry (viewBox 0 0 380 148)
  const trackLaneCount = 8;
  const trackInnerR = OVAL_BASE_R - OVAL_LANE_STEP / 2; // 40.9
  const trackOuterR = OVAL_BASE_R + (trackLaneCount - 1) * OVAL_LANE_STEP + OVAL_LANE_STEP / 2; // 58.5
  const trackStraightLen = OVAL_CX2 - OVAL_CX1; // 150
  const trackCenterX = (OVAL_CX1 + OVAL_CX2) / 2; // 203
  const chuteLeftX = 34;
  const chuteTopY = OVAL_CY + trackInnerR; // 112.9
  const chuteBottomY = OVAL_CY + trackOuterR; // 130.5
  const chuteHeight = trackOuterR - trackInnerR; // 17.6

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

  const shortcutCount = Math.min(8, item.athletes.length);
  const keyboardShortcutLabel =
    shortcutCount <= 0
      ? keyboardShortcutsEnabled
        ? 'Space: ON'
        : 'Shortcuts: OFF'
      : shortcutCount === 1
        ? keyboardShortcutsEnabled
          ? 'Key 1 / Space: ON'
          : 'Key 1: OFF'
        : keyboardShortcutsEnabled
          ? `Keys 1–${shortcutCount} / Space: ON`
          : `Keys 1–${shortcutCount}: OFF`;

  return (
    <div className="space-y-4">
      {/* Trackside Instrument Stage: Complies with Selected Light / Dark Theme */}
      <div
        data-testid="meet-day-track-instrument"
        className="sticky top-[52px] md:static z-20 rounded-2xl bg-[var(--mr-surface-elevated,#FFFFFF)] dark:bg-[#141514] text-ap-ink dark:text-[#F7F5F0] border border-black/[0.08] dark:border-white/[0.12] p-3.5 sm:p-5 space-y-3.5 shadow-sm"
      >
        <div className="grid grid-cols-1 md:grid-cols-[164px_1fr] gap-5 items-center">
          {/* Tactile 60s Radial-Sweep Chronometer (0.01s Precision) */}
          <div className="relative w-[132px] h-[132px] md:w-[152px] md:h-[152px] mx-auto md:mx-0 flex items-center justify-center shrink-0">
            <svg
              width="132"
              height="132"
              viewBox="0 0 168 168"
              aria-hidden="true"
              className="absolute inset-0 w-full h-full -rotate-90"
            >
              <circle
                cx="84"
                cy="84"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                className="text-black/[0.10] dark:text-white/[0.14]"
              />
              <circle
                cx="84"
                cy="84"
                r={radius}
                fill="none"
                stroke="var(--ap-school-accent, #B83A24)"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={circumference.toFixed(1)}
                strokeDashoffset={dashOffset.toFixed(1)}
              />
            </svg>
            <div className="relative z-10 text-center">
              <div
                data-testid="meet-day-live-clock"
                className="font-mono tabular-nums text-2xl sm:text-[28px] font-extrabold tracking-tight leading-none text-ap-ink dark:text-[#F7F5F0]"
              >
                {formatHundredthsClock(effectiveElapsedMs)}
              </div>
              <div className="mt-1 text-[11px] font-semibold uppercase tracking-widest text-ap-muted dark:text-stone-300">
                {replayMs !== null
                  ? 'Replay'
                  : running
                    ? 'Live'
                    : elapsedMs > 0
                      ? 'Paused'
                      : 'Ready'}
              </div>
              <div className="mt-0.5 text-[10px] font-mono text-ap-muted dark:text-stone-300">
                {maxSplits === 1 ? '1 finish' : `${maxSplits} splits max`}
              </div>
            </div>
          </div>

          {/* Right Side of Instrument: Heading + Enlarged Desktop 400m Oval + Controls */}
          <div className="space-y-3 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-base sm:text-lg font-extrabold leading-tight text-ap-ink dark:text-[#F7F5F0] truncate">
                  {item.divisionLabel &&
                  item.divisionLabel.toLowerCase().startsWith(item.eventCode.toLowerCase())
                    ? item.divisionLabel
                    : `${item.eventCode} · ${item.divisionLabel}`}
                </div>
                <div className="text-xs leading-snug text-ap-muted dark:text-stone-400 sm:truncate">
                  {item.heatOrFlightLabel} · {item.scheduledTimeLabel} · {item.athletes.length}{' '}
                  runner{item.athletes.length === 1 ? '' : 's'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileOval((v) => !v)}
                className="md:hidden min-h-[44px] px-3 rounded-lg border border-black/[0.12] dark:border-white/20 bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/10 text-xs font-mono font-bold text-ap-ink dark:text-[#F7F5F0] shrink-0 cursor-pointer"
              >
                {showMobileOval ? 'Hide Oval' : 'Oval'}
              </button>
            </div>

            {/* Custom 400m Stadium Oval Track SVG (Enlarged on desktop, collapsible on mobile) */}
            <svg
              data-testid="meet-day-oval-svg"
              viewBox="0 0 380 148"
              role="img"
              aria-label={`Live 400m oval track view for ${item.eventCode}`}
              className={`${showMobileOval ? 'block' : 'hidden md:block'} w-full max-w-[600px] md:max-w-[640px] max-h-[248px] h-auto`}
            >
              {/* Outer 400m Mondo Clay Track Surface */}
              <rect
                x={(OVAL_CX1 - trackOuterR).toFixed(1)}
                y={(OVAL_CY - trackOuterR).toFixed(1)}
                width={(trackStraightLen + 2 * trackOuterR).toFixed(1)}
                height={(2 * trackOuterR).toFixed(1)}
                rx={trackOuterR.toFixed(1)}
                fill="#9E2E1A"
              />

              {/* Tangential 110mH / 100m Extended Straightaway Chute (flush left extension of home straight) */}
              <rect
                data-testid="oval-110h-chute"
                x={chuteLeftX}
                y={chuteTopY.toFixed(1)}
                width={(OVAL_CX2 - chuteLeftX).toFixed(1)}
                height={chuteHeight.toFixed(1)}
                rx="1.5"
                fill="#9E2E1A"
              />

              {/* Infield Pine Green Inner Field */}
              <rect
                x={(OVAL_CX1 - trackInnerR).toFixed(1)}
                y={(OVAL_CY - trackInnerR).toFixed(1)}
                width={(trackStraightLen + 2 * trackInnerR).toFixed(1)}
                height={(2 * trackInnerR).toFixed(1)}
                rx={trackInnerR.toFixed(1)}
                fill="#173B2A"
              />

              {/* Concentric 8-Lane Oval Divider Lines */}
              {Array.from({ length: trackLaneCount }, (_, laneIdx) => {
                const r = trackInnerR + laneIdx * OVAL_LANE_STEP;
                const x = OVAL_CX1 - r;
                const y = OVAL_CY - r;
                const w = trackStraightLen + 2 * r;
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
                    stroke={laneIdx === 0 ? 'rgba(246,243,236,0.72)' : 'rgba(246,243,236,0.28)'}
                    strokeWidth={laneIdx === 0 ? '1' : '0.6'}
                  />
                );
              })}

              {/* Outer Track Rail */}
              <rect
                x={(OVAL_CX1 - trackOuterR).toFixed(1)}
                y={(OVAL_CY - trackOuterR).toFixed(1)}
                width={(trackStraightLen + 2 * trackOuterR).toFixed(1)}
                height={(2 * trackOuterR).toFixed(1)}
                rx={trackOuterR.toFixed(1)}
                fill="none"
                stroke="rgba(246,243,236,0.58)"
                strokeWidth="0.95"
              />

              {/* Tangential Chute Horizontal Lane Lines (continuing flush past left curve) */}
              {Array.from({ length: trackLaneCount + 1 }, (_, k) => {
                const y = chuteTopY + k * OVAL_LANE_STEP;
                const isEdge = k === 0 || k === trackLaneCount;
                return (
                  <line
                    key={`chute-lane-${k}`}
                    x1={chuteLeftX}
                    y1={y.toFixed(1)}
                    x2={k === 0 ? OVAL_CX1 : OVAL_CX2}
                    y2={y.toFixed(1)}
                    stroke={isEdge ? 'rgba(246,243,236,0.62)' : 'rgba(246,243,236,0.28)'}
                    strokeWidth={isEdge ? '0.95' : '0.6'}
                  />
                );
              })}
              {/* Left End Cap of 110mH Chute */}
              <line
                x1={chuteLeftX}
                y1={chuteTopY.toFixed(1)}
                x2={chuteLeftX}
                y2={chuteBottomY.toFixed(1)}
                stroke="rgba(246,243,236,0.62)"
                strokeWidth="0.95"
              />

              {/* 110mH Start Chalk Line (far left on tangential chute) */}
              <line
                data-testid={eventConfig.eventCode === '110mH' ? 'oval-start-mark-110mh' : undefined}
                x1={CHUTE_110H_START_X}
                y1={chuteTopY.toFixed(1)}
                x2={CHUTE_110H_START_X}
                y2={chuteBottomY.toFixed(1)}
                stroke={eventConfig.eventCode === '110mH' ? '#D8FF2A' : 'rgba(246,243,236,0.72)'}
                strokeWidth={eventConfig.eventCode === '110mH' ? '2.2' : '1.1'}
              />
              <text
                x={CHUTE_110H_START_X}
                y="142"
                textAnchor="middle"
                className={
                  eventConfig.eventCode === '110mH'
                    ? 'fill-ap-clay dark:fill-[#D8FF2A]'
                    : 'fill-ap-muted dark:fill-stone-300'
                }
                fontSize="8.5"
                fontWeight={eventConfig.eventCode === '110mH' ? '700' : '600'}
                fontFamily="monospace"
              >
                110H
              </text>

              {/* 100m / 100mH Start Chalk Line */}
              <line
                x1={CHUTE_100M_START_X}
                y1={chuteTopY.toFixed(1)}
                x2={CHUTE_100M_START_X}
                y2={chuteBottomY.toFixed(1)}
                stroke={
                  eventConfig.eventCode === '100m' || eventConfig.eventCode === '100mH'
                    ? '#D8FF2A'
                    : 'rgba(246,243,236,0.65)'
                }
                strokeWidth={
                  eventConfig.eventCode === '100m' || eventConfig.eventCode === '100mH' ? '2.2' : '1.1'
                }
              />
              <text
                x={CHUTE_100M_START_X}
                y="142"
                textAnchor="middle"
                className={
                  eventConfig.eventCode === '100m' || eventConfig.eventCode === '100mH'
                    ? 'fill-ap-clay dark:fill-[#D8FF2A]'
                    : 'fill-ap-muted dark:fill-stone-300'
                }
                fontSize="8.5"
                fontWeight={
                  eventConfig.eventCode === '100m' || eventConfig.eventCode === '100mH' ? '700' : '600'
                }
                fontFamily="monospace"
              >
                100m
              </text>

              {/* 200m Curve Start Chalk Mark */}
              {(() => {
                const pInner = pointOn400mOval(OVAL_START_FINISH_U - 0.5, 0);
                const pOuter = pointOn400mOval(OVAL_START_FINISH_U - 0.5, 7);
                const is200 = eventConfig.eventCode === '200m';
                return (
                  <>
                    <line
                      data-testid={is200 ? 'oval-start-mark-200m' : undefined}
                      x1={pInner.x.toFixed(1)}
                      y1={pInner.y.toFixed(1)}
                      x2={pOuter.x.toFixed(1)}
                      y2={pOuter.y.toFixed(1)}
                      stroke={is200 ? '#D8FF2A' : 'rgba(246,243,236,0.62)'}
                      strokeWidth={is200 ? '2.2' : '1.1'}
                    />
                    <text
                      x={(pOuter.x - 4).toFixed(1)}
                      y="10"
                      textAnchor="middle"
                      className={
                        is200
                          ? 'fill-ap-clay dark:fill-[#D8FF2A]'
                          : 'fill-ap-muted dark:fill-stone-300'
                      }
                      fontSize="8.5"
                      fontWeight={is200 ? '700' : '600'}
                      fontFamily="monospace"
                    >
                      200m
                    </text>
                  </>
                );
              })()}

              {/* Official Meet Mile / 4xMile -9m Waterfall Start Mark */}
              {!effectiveIsPractice &&
                (eventConfig.eventCode === 'Mile' || eventConfig.eventCode === '4xMile') &&
                (() => {
                  const pInner = pointOn400mOval(OVAL_START_FINISH_U - 9 / 400, 0);
                  const pOuter = pointOn400mOval(OVAL_START_FINISH_U - 9 / 400, 7);
                  return (
                    <>
                      <line
                        data-testid="oval-start-mark-mile"
                        x1={pInner.x.toFixed(1)}
                        y1={pInner.y.toFixed(1)}
                        x2={pOuter.x.toFixed(1)}
                        y2={pOuter.y.toFixed(1)}
                        stroke="#D8FF2A"
                        strokeWidth="2"
                      />
                      <text
                        x={(pInner.x - 22).toFixed(1)}
                        y="142"
                        textAnchor="middle"
                        className="fill-ap-clay dark:fill-[#D8FF2A]"
                        fontSize="8.5"
                        fontFamily="monospace"
                      >
                        MILE (-9m)
                      </text>
                    </>
                  );
                })()}

              {/* Official Meet 1500m 300m-Waterfall Start Mark */}
              {!effectiveIsPractice &&
                eventConfig.eventCode === '1500m' &&
                (() => {
                  const pInner = pointOn400mOval(OVAL_START_FINISH_U + 100 / 400, 0);
                  const pOuter = pointOn400mOval(OVAL_START_FINISH_U + 100 / 400, 7);
                  return (
                    <line
                      data-testid="oval-start-mark-1500m"
                      x1={pInner.x.toFixed(1)}
                      y1={pInner.y.toFixed(1)}
                      x2={pOuter.x.toFixed(1)}
                      y2={pOuter.y.toFixed(1)}
                      stroke="#D8FF2A"
                      strokeWidth="2"
                    />
                  );
                })()}

              {/* Primary Start / Finish Checkered Chalk Line */}
              <line
                x1={OVAL_CX2}
                y1={chuteTopY.toFixed(1)}
                x2={OVAL_CX2}
                y2={chuteBottomY.toFixed(1)}
                stroke="#F6F3EC"
                strokeWidth="3"
              />
              <line
                x1={OVAL_CX2}
                y1={chuteTopY.toFixed(1)}
                x2={OVAL_CX2}
                y2={chuteBottomY.toFixed(1)}
                stroke="#121413"
                strokeWidth="2"
                strokeDasharray="2.2 2.2"
              />
              <text
                x={OVAL_CX2}
                y="142"
                textAnchor="middle"
                className="fill-ap-ink dark:fill-[#F6F3EC]"
                fontSize="9"
                fontWeight="700"
                fontFamily="monospace"
              >
                S/F
              </text>

              {/* Infield Center Identity & Live Status */}
              <text
                x={trackCenterX}
                y="69"
                textAnchor="middle"
                fill="rgba(246,243,236,0.45)"
                fontSize="11"
                fontWeight="800"
                letterSpacing="3"
              >
                {schoolMonogram} · 400M
              </text>
              <text
                x={trackCenterX}
                y="84"
                textAnchor="middle"
                fill="rgba(246,243,236,0.8)"
                fontSize="9.5"
                fontFamily="monospace"
              >
                {replayMs !== null
                  ? 'REPLAY SCRUB'
                  : running
                    ? 'LIVE LAP TRACKING'
                    : 'READY ON MARKS'}
              </text>

              {/* Live Runner Dots */}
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
                  isPractice: effectiveIsPractice,
                });
                return (
                  <circle
                    key={ath.entryId}
                    data-testid={`oval-runner-dot-${idx}`}
                    cx={pos.x.toFixed(1)}
                    cy={pos.y.toFixed(1)}
                    r={idx === 0 ? 4.8 : 3.8}
                    fill={idx === 0 ? '#D8FF2A' : '#F6F3EC'}
                    stroke="#121413"
                    strokeWidth="1.5"
                  />
                );
              })}
            </svg>

            {/* Primary Control Row: Strict 1 Primary Color + Quiet Neutral Secondary + Hover Tooltips */}
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <div className={onChuteTap ? 'col-span-2 sm:col-span-1 w-full sm:w-auto' : ''}>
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
                    onPointerDown={(e) => {
                      lastGunPointerTypeRef.current = e.pointerType || '';
                    }}
                    onClick={() => {
                      if (running && lastGunPointerTypeRef.current === 'touch' && !confirmTouchPause) {
                        setConfirmTouchPause(true);
                        triggerNativeHaptic('WARNING');
                        if (confirmTouchPauseTimerRef.current !== null && typeof window !== 'undefined') {
                          window.clearTimeout(confirmTouchPauseTimerRef.current);
                        }
                        if (typeof window !== 'undefined') {
                          confirmTouchPauseTimerRef.current = window.setTimeout(() => {
                            setConfirmTouchPause(false);
                            confirmTouchPauseTimerRef.current = null;
                          }, 2500);
                        }
                        return;
                      }
                      if (confirmTouchPauseTimerRef.current !== null && typeof window !== 'undefined') {
                        window.clearTimeout(confirmTouchPauseTimerRef.current);
                        confirmTouchPauseTimerRef.current = null;
                      }
                      setConfirmTouchPause(false);
                      triggerNativeHaptic('MEDIUM');
                      onToggleGun();
                    }}
                    className={`ap-btn-primary !min-h-[44px] px-5 text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      onChuteTap ? 'w-full sm:w-auto' : ''
                    }`}
                  >
                    <Timer className="w-4 h-4" />
                    <span>
                      {running
                        ? confirmTouchPause
                          ? 'Tap again to Pause'
                          : 'Pause Clock'
                        : elapsedMs > 0
                          ? 'Resume'
                          : 'Start Gun'}
                    </span>
                  </button>
                </ActionTooltip>
              </div>

              <ActionTooltip tip="Stop the clock and clear all unsaved splits for this heat (requires 2 taps when clock/splits are active).">
                <button
                  type="button"
                  data-testid="meet-day-reset-btn"
                  onClick={handleResetClick}
                  className={`min-h-[44px] w-full sm:w-auto justify-center px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    confirmReset
                      ? 'border-amber-600/50 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:bg-amber-500/25 dark:text-amber-200 font-bold'
                      : 'border-black/[0.12] dark:border-white/20 bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/10 hover:bg-black/[0.06] dark:hover:bg-white/15 text-ap-ink dark:text-[#F7F5F0]'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{confirmReset ? 'Tap again to confirm Reset' : 'Reset'}</span>
                </button>
              </ActionTooltip>

              {onChuteTap && (
                <ActionTooltip tip="Finish chute: tap each time a runner crosses the line to queue exact times in order, then assign athlete names below.">
                  <button
                    type="button"
                    data-testid="fan-chute-tap-btn"
                    onClick={onChuteTap}
                    className="min-h-[44px] w-full sm:w-auto justify-center px-3.5 rounded-lg border border-black/[0.12] dark:border-white/20 bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/10 hover:bg-black/[0.06] dark:hover:bg-white/15 text-xs font-semibold text-ap-ink dark:text-[#F7F5F0] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Flag className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                    <span>Chute Tap</span>
                    {chuteQueueCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-ap-clay text-[#F6F3EC] font-mono text-[10px] leading-none">
                        {chuteQueueCount}
                      </span>
                    )}
                  </button>
                </ActionTooltip>
              )}

              {onDelegateQr && (
                <ActionTooltip tip="Show a zero-login QR pass so an assistant coach or parent volunteer can time this heat from their phone.">
                  <button
                    type="button"
                    data-testid="meet-day-delegate-qr-btn"
                    onClick={onDelegateQr}
                    className="min-h-[44px] px-3.5 rounded-lg border border-black/[0.12] dark:border-white/20 bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/10 hover:bg-black/[0.06] dark:hover:bg-white/15 text-xs font-semibold text-ap-ink dark:text-[#F7F5F0] cursor-pointer"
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
                    className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-ap-muted hover:text-ap-ink dark:text-stone-300 dark:hover:text-white hover:underline cursor-pointer"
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
                className="hidden md:inline-flex items-center justify-center whitespace-nowrap min-h-[44px] px-3 rounded-lg border border-black/[0.12] dark:border-white/20 bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/5 hover:bg-black/[0.06] dark:hover:bg-white/15 font-mono text-[11px] font-bold text-ap-ink dark:text-[#F7F5F0] cursor-pointer"
              >
                {keyboardShortcutLabel}
              </button>
            </div>
          </div>
        </div>

        {/* Rolling MeetReady Split Tape Strip (compact header until first split pin drops) */}
        <div
          data-testid="meet-day-finish-tape"
          className="pt-2.5 border-t border-black/[0.08] dark:border-white/10 space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] font-mono text-ap-muted dark:text-stone-400">
            <span className="uppercase tracking-wider font-bold">Finish Tape · Split Spacing</span>
            <span>
              {tapePins.length > 0 ? (
                `${tapePins.length} runner${tapePins.length === 1 ? '' : 's'} pinned`
              ) : (
                <>
                  <span className="sm:hidden">Tap a lane to split</span>
                  <span className="hidden sm:inline">Tap any lane below to drop a split pin</span>
                </>
              )}
            </span>
          </div>
          {tapePins.length > 0 && (
            <div
              className="relative h-12 border-y border-black/[0.08] dark:border-white/15 bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/[0.04] rounded-md overflow-hidden"
            >
              {tapePins.map((p) => {
                const leftPct = 6 + ((p.secs - minSecs) / Math.max(0.5, maxSecs - minSecs)) * 78;
                return (
                  <div
                    key={p.id}
                    style={{ left: `${leftPct.toFixed(1)}%` }}
                    className="absolute top-0 bottom-0 w-[2px] bg-[var(--ap-school-accent,#B83A24)]"
                  >
                    <span className="absolute top-1 left-1.5 whitespace-nowrap text-xs font-bold text-ap-ink dark:text-[#F7F5F0]">
                      {p.firstName}
                    </span>
                    <span className="absolute bottom-1 left-1.5 whitespace-nowrap font-mono text-[11px] text-ap-muted dark:text-stone-200">
                      {formatTrackSplitTime(p.secs)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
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
                className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded border border-black/[0.12] dark:border-white/20 bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/10 font-mono text-[11px] font-bold text-ap-ink dark:text-[#F7F5F0] cursor-pointer disabled:opacity-45"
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
                className="flex-1 min-w-[140px] accent-[var(--ap-school-accent,#B83A24)] dark:accent-[#D8FF2A] cursor-pointer disabled:opacity-45"
              />
              <button
                type="button"
                data-testid="chrono-replay-live-btn"
                onClick={() => {
                  setIsReplaying(false);
                  setReplayMs(null);
                }}
                className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded border border-black/[0.12] dark:border-white/20 bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/5 font-mono text-[11px] font-bold text-ap-clay dark:text-[#D8FF2A] cursor-pointer"
              >
                Live
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Editorial Full-Bleed Lane Tap Strips (Open-Canvas Surface) */}
      <div className="mr-open-surface overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark">
              Tap Athlete Lane to Split ({totalRecordedRunners}/{item.athletes.length})
            </span>
            {onRenameRunner && (
              <span className="hidden sm:inline text-[11px] text-ap-muted dark:text-ap-muted-dark">
                · Click a name to edit inline
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {headerExtraControls}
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
        </div>

        <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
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
                {onRenameRunner && (
                  <div
                    data-testid={`fan-runner-chip-${idx}`}
                    className="flex items-center gap-1.5 sm:gap-2 pl-3 sm:pl-4 pr-1 sm:pr-2 py-2.5 shrink-0"
                  >
                    <span
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full shrink-0 inline-flex items-center justify-center font-mono text-xs font-extrabold border ${
                        lastSplit !== undefined
                          ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)] border-transparent'
                          : 'border-ap-frame/25 dark:border-ap-edge-dark text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      {ath.laneOrHip || `#${idx + 1}`}
                    </span>
                    <input
                      type="text"
                      aria-label={`Rename runner ${idx + 1}`}
                      value={ath.name}
                      onChange={(e) => onRenameRunner(ath.entryId, e.target.value)}
                      className="w-24 sm:w-36 min-h-[44px] sm:min-h-[34px] px-2 rounded-lg bg-[var(--mr-wb-inset,#F4F1EA)]/75 dark:bg-white/[0.06] border border-transparent hover:border-black/[0.14] dark:hover:border-white/[0.18] focus:border-ap-clay dark:focus:border-ap-volt focus:bg-white dark:focus:bg-ap-carbon text-sm font-bold text-ap-ink dark:text-ap-chalk focus:outline-none transition-colors"
                    />
                    {ath.schoolName && (
                      <span className="hidden sm:inline font-mono text-[10px] text-ap-muted dark:text-ap-muted-dark px-1.5 py-0.5 rounded bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/[0.08]">
                        {ath.schoolName}
                      </span>
                    )}
                    {onRemoveRunner && canRemoveRunner && (
                      <button
                        type="button"
                        aria-label={`Remove ${ath.name}`}
                        onClick={() => onRemoveRunner(ath.entryId)}
                        className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] inline-flex items-center justify-center rounded-lg text-ap-muted hover:text-rose-600 dark:text-ap-muted-dark dark:hover:text-rose-400 cursor-pointer transition-colors"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  aria-disabled={isFinished ? 'true' : undefined}
                  data-testid={`meet-day-runner-card-${idx}`}
                  onClick={() => handleDebouncedRunnerTap(ath.entryId, isFinished)}
                  className={`flex-1 min-w-0 text-left ${
                    onRenameRunner ? 'px-2 sm:px-4' : 'px-4'
                  } py-3 min-h-[72px] flex items-center justify-between gap-3 select-none ${
                    isFinished ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {!onRenameRunner && (
                      <span
                        className={`w-9 h-9 rounded-full shrink-0 inline-flex items-center justify-center font-mono text-xs font-extrabold border ${
                          lastSplit !== undefined
                            ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)] border-transparent'
                            : 'border-ap-frame/25 dark:border-ap-edge-dark text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        {ath.laneOrHip || `#${idx + 1}`}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-base font-extrabold text-ap-ink dark:text-ap-chalk truncate flex items-center gap-2">
                        {!onRenameRunner && <span>{ath.name}</span>}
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
                        {!onRenameRunner && (ath.seedMark ? `Seed ${ath.seedMark}` : 'No seed')}
                        {onRenameRunner && splits.length === 0 && (ath.seedMark ? `Seed ${ath.seedMark}` : 'Ready to split')}
                        {splits.length > 0
                          ? `${!onRenameRunner ? ' · ' : ''}${splits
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
