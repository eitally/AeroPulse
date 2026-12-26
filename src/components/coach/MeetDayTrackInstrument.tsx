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
  const [showMoreInstrumentActions, setShowMoreInstrumentActions] = useState(false);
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
    <div className="space-y-2.5 sm:space-y-4">
      {/* Trackside Instrument Stage: Complies with Selected Light / Dark Theme */}
      <div
        data-testid="meet-day-track-instrument"
        className="sticky top-[52px] md:static z-20 rounded-2xl bg-[var(--mr-surface-elevated,#FFFFFF)] dark:bg-[#141514] text-ap-ink dark:text-[#F7F5F0] border border-black/[0.08] dark:border-white/[0.12] p-2.5 sm:p-5 space-y-2 sm:space-y-3.5 shadow-sm"
      >
        <div className="flex flex-wrap md:grid md:grid-cols-[164px_1fr] gap-x-2 gap-y-2 md:gap-x-5 md:gap-y-3 items-center">
          {/* Event Heading (mobile: compact row 1; desktop: right column row 1) */}
          <div className="w-full min-w-0 md:col-start-2 md:row-start-1 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm sm:text-lg font-extrabold leading-tight text-ap-ink dark:text-[#F7F5F0] truncate">
                {item.divisionLabel &&
                item.divisionLabel.toLowerCase().startsWith(item.eventCode.toLowerCase())
                  ? item.divisionLabel
                  : `${item.eventCode} · ${item.divisionLabel}`}
              </div>
              <div className="text-2xs sm:text-xs leading-snug text-ap-muted dark:text-ap-muted-dark truncate">
                {effectiveIsPractice
                  ? `${item.eventLabel} · ${item.heatOrFlightLabel}`
                  : `${item.heatOrFlightLabel} · ${item.scheduledTimeLabel} · ${item.athletes.length} runner${item.athletes.length === 1 ? '' : 's'}`}
              </div>
            </div>
          </div>

          {/* Clock Readout: compact inline value on mobile (< md), 60s Radial-Sweep Chronometer on md+ */}
          <div className="relative flex items-center justify-center shrink-0 md:col-start-1 md:row-start-1 md:row-span-3 md:w-[152px] md:h-[152px] md:mx-0">
            <svg
              width="132"
              height="132"
              viewBox="0 0 168 168"
              aria-hidden="true"
              className="hidden md:block absolute inset-0 w-full h-full -rotate-90"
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
            <div className="relative z-10 md:text-center">
              <div
                data-testid="meet-day-live-clock"
                className="font-mono tabular-nums text-2xl sm:text-[28px] font-extrabold tracking-tight leading-none text-ap-ink dark:text-[#F7F5F0] min-w-[58px] md:min-w-0"
              >
                {formatHundredthsClock(effectiveElapsedMs)}
              </div>
              <div className="hidden md:block mt-1 text-2xs font-semibold uppercase tracking-widest text-ap-muted dark:text-ap-muted-dark">
                {replayMs !== null
                  ? 'Replay'
                  : running
                    ? 'Live'
                    : elapsedMs > 0
                      ? 'Paused'
                      : 'Ready'}
              </div>
              <div className="hidden md:block mt-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                {maxSplits === 1 ? '1 finish' : `${maxSplits} splits max`}
              </div>
            </div>
          </div>

          {/* Custom 400m Stadium Oval Track SVG (Enlarged on desktop, collapsible via ⋮ menu on mobile) */}
          <svg
            data-testid="meet-day-oval-svg"
            viewBox="0 0 380 148"
            role="img"
            aria-label={`Live 400m oval track view for ${item.eventCode}`}
            className={`${showMobileOval ? 'block order-last w-full' : 'hidden md:block'} md:order-none md:col-start-2 md:row-start-2 w-full max-w-[600px] md:max-w-[640px] max-h-[248px] h-auto`}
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
                    : 'fill-ap-muted dark:fill-ap-muted-dark'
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
                    : 'fill-ap-muted dark:fill-ap-muted-dark'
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
                          : 'fill-ap-muted dark:fill-ap-muted-dark'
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

              {/* Infield Center Identity */}
              <text
                x={trackCenterX}
                y="76"
                textAnchor="middle"
                fill="rgba(246,243,236,0.45)"
                fontSize="11"
                fontWeight="800"
                letterSpacing="3"
              >
                {schoolMonogram} · 400M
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

          {/* Primary Control Row: Single-row inline with clock on mobile, right column row 3 on md+ */}
          <div className="flex-1 min-w-0 flex flex-wrap md:flex-wrap items-center justify-end sm:justify-start gap-1.5 sm:gap-2 md:col-start-2 md:row-start-3">
            <div className={onChuteTap ? 'w-full sm:w-auto' : 'shrink-0'}>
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
                  className={`ap-btn-primary rounded-full !min-h-[44px] px-3 sm:px-5 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer ${
                    onChuteTap ? 'w-full sm:w-auto' : ''
                  }`}
                >
                  <Timer className="w-4 h-4 shrink-0" />
                  <span>
                    {running ? (
                      confirmTouchPause ? (
                        <>
                          <span className="sm:hidden">Tap to Pause</span>
                          <span className="hidden sm:inline">Tap again to Pause</span>
                        </>
                      ) : (
                        <>
                          <span className="sm:hidden">Pause</span>
                          <span className="hidden sm:inline">Pause Clock</span>
                        </>
                      )
                    ) : elapsedMs > 0 ? (
                      'Resume'
                    ) : (
                      'Start Gun'
                    )}
                  </span>
                </button>
              </ActionTooltip>
            </div>

            <ActionTooltip tip="Stop the clock and clear all unsaved splits for this heat (requires 2 taps when clock/splits are active).">
              <button
                type="button"
                data-testid="meet-day-reset-btn"
                onClick={handleResetClick}
                className={`min-h-[44px] justify-center px-2.5 sm:px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  confirmReset
                    ? 'ap-status-caution font-bold'
                    : 'ap-btn-secondary'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {confirmReset ? (
                    <>
                      <span className="sm:hidden">Confirm?</span>
                      <span className="hidden sm:inline">Tap again to confirm Reset</span>
                    </>
                  ) : (
                    'Reset'
                  )}
                </span>
              </button>
            </ActionTooltip>

            {onChuteTap && (
              <ActionTooltip tip="Finish chute: tap each time a runner crosses the line to queue exact times in order, then assign athlete names below.">
                <button
                  type="button"
                  data-testid="fan-chute-tap-btn"
                  onClick={onChuteTap}
                  className="ap-btn-secondary rounded-full min-h-[44px] w-full sm:w-auto justify-center px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                  <span>Chute Tap</span>
                  {chuteQueueCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-ap-clay text-[#F6F3EC] font-mono text-2xs leading-none">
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
                  className="hidden md:inline-flex items-center justify-center ap-btn-secondary rounded-full min-h-[44px] px-3.5 text-xs font-semibold cursor-pointer"
                >
                  Delegate (QR)
                </button>
              </ActionTooltip>
            )}

            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="meet-day-more-menu-btn"
                aria-expanded={showMoreInstrumentActions}
                aria-label="More timing options"
                onClick={() => setShowMoreInstrumentActions((v) => !v)}
                className="ap-btn-secondary rounded-full min-h-[44px] min-w-[44px] px-2.5 text-sm font-bold cursor-pointer inline-flex items-center justify-center"
              >
                ⋮
              </button>
              {showMoreInstrumentActions && (
                <div className="absolute right-0 mt-1.5 z-30 min-w-[200px] rounded-xl bg-[var(--mr-wb-surface,#FFFFFF)] dark:bg-[#1A1C1B] border border-[var(--mr-wb-hairline-strong)] shadow-lg p-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileOval((v) => !v);
                      setShowMoreInstrumentActions(false);
                    }}
                    className="md:hidden w-full text-left ap-btn-secondary rounded-full min-h-[44px] px-3 text-xs font-semibold cursor-pointer"
                  >
                    {showMobileOval ? 'Hide 400m Oval' : 'Show 400m Oval'}
                  </button>
                  {onDelegateQr && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreInstrumentActions(false);
                        onDelegateQr();
                      }}
                      className="md:hidden w-full text-left ap-btn-secondary rounded-full min-h-[44px] px-3 text-xs font-semibold cursor-pointer"
                    >
                      Delegate (QR)
                    </button>
                  )}
                  {onOpenFullStopwatch && (
                    <button
                      type="button"
                      data-testid="meet-day-full-stopwatch-btn"
                      onClick={() => {
                        setShowMoreInstrumentActions(false);
                        onOpenFullStopwatch();
                      }}
                      className="w-full text-left ap-btn-secondary rounded-full min-h-[44px] sm:min-h-[40px] px-3 text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Waves &amp; Finish Chute ↗
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="chrono-kb-shortcuts-toggle"
                    aria-pressed={keyboardShortcutsEnabled}
                    onClick={() => setKeyboardShortcutsEnabled((prev) => !prev)}
                    className="w-full text-left ap-btn-secondary rounded-full min-h-[44px] sm:min-h-[40px] px-3 font-mono text-2xs font-bold cursor-pointer"
                  >
                    {keyboardShortcutLabel}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sleek MeetReady Finish Tape Strip */}
        <div
          data-testid="meet-day-finish-tape"
          className={`pt-2 border-t border-[var(--mr-wb-hairline)] space-y-1.5 ${
            tapePins.length === 0 && elapsedMs === 0 ? 'hidden md:block' : ''
          }`}
        >
          {tapePins.length === 0 ? (
            <div className="flex items-center justify-between gap-2 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
              <span className="uppercase tracking-wider font-bold">Finish Tape</span>
              <div className="flex-1 h-1.5 rounded-full bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/[0.06]" />
              <span className="tabular-nums">0 pinned</span>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span className="uppercase tracking-wider font-bold">Finish Tape</span>
                <span className="tabular-nums">
                  {tapePins.length} pinned
                </span>
              </div>
              <div
                className="relative h-12 border-y border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/[0.04] rounded-md overflow-hidden"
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
                      <span className="absolute bottom-1 left-1.5 whitespace-nowrap font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                        {formatTrackSplitTime(p.secs)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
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
                className="ap-btn-secondary rounded-full min-h-[44px] sm:min-h-[34px] px-3 font-mono text-2xs font-bold cursor-pointer disabled:opacity-45"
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
                className="ap-btn-secondary rounded-full min-h-[44px] sm:min-h-[34px] px-3 font-mono text-2xs font-bold text-ap-clay dark:text-[#D8FF2A] cursor-pointer"
              >
                Live
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Editorial Full-Bleed Lane Tap Strips (Open-Canvas Surface) */}
      <div className="mr-open-surface overflow-hidden">
        <div className="px-3 sm:px-5 py-2 sm:py-3 border-b border-[var(--mr-wb-hairline)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark">
              {effectiveIsPractice ? 'Runners' : 'Lanes'} ({totalRecordedRunners}/{item.athletes.length})
            </span>
            {onRenameRunner && (
              <span className="hidden sm:inline text-2xs text-ap-muted dark:text-ap-muted-dark">
                · Click a name to edit inline
              </span>
            )}
          </div>
          {(headerExtraControls || onSaveAndNext) && (
            <div
              className={`flex flex-wrap items-center gap-2 ${
                !headerExtraControls && totalRecordedRunners === 0 ? 'hidden sm:flex' : ''
              }`}
            >
              {headerExtraControls}
              {onSaveAndNext && (
                <ActionTooltip tip="Save all recorded splits for this heat to athlete profiles and advance to the next scheduled event.">
                  <button
                    type="button"
                    data-testid="meet-day-save-next-btn"
                    disabled={isSavingHeat || (effectiveIsPractice && totalRecordedRunners === 0)}
                    onClick={onSaveAndNext}
                    className={`${
                      effectiveIsPractice && totalRecordedRunners > 0
                        ? 'ap-btn-primary'
                        : 'ap-btn-secondary'
                    } ${
                      totalRecordedRunners === 0 ? 'hidden sm:inline-flex' : 'inline-flex'
                    } items-center justify-center rounded-full !min-h-[44px] sm:!min-h-[36px] px-4 py-1 text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
                  >
                    {isSavingHeat
                      ? 'Saving…'
                      : saveAndNextLabel ||
                        (totalRecordedRunners > 0
                          ? 'Save & Next →'
                          : 'Next Event →')}
                  </button>
                </ActionTooltip>
              )}
            </div>
          )}
        </div>

        <div
          className={
            onRenameRunner
              ? 'divide-y divide-black/[0.05] dark:divide-white/[0.06]'
              : 'grid grid-cols-2 sm:grid-cols-1 gap-2 p-2 sm:p-0 sm:gap-0 sm:divide-y sm:divide-black/[0.05] sm:dark:divide-white/[0.06]'
          }
        >
          {item.athletes.map((ath, idx) => {
            const splits = splitsByRunner[ath.entryId] || [];
            const lastSplit = splits[splits.length - 1];
            const isFinished = splits.length >= maxSplits;
            const nextSplitLabel = splitLabels[splits.length] || `Split ${splits.length + 1}`;
            const hasSplit = lastSplit !== undefined;
            return (
              <div
                key={ath.entryId}
                className={`flex items-stretch transition-colors ${
                  !onRenameRunner
                    ? `rounded-xl border sm:rounded-none sm:border-0 ${
                        hasSplit ? 'col-span-2 sm:col-span-1 border-[var(--ap-school-accent)]/40' : 'border-[var(--mr-wb-hairline)]'
                      }`
                    : ''
                } ${
                  isFinished || hasSplit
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
                      className={`min-w-[2rem] h-8 sm:min-w-[2.25rem] sm:h-9 px-1.5 rounded-full whitespace-nowrap shrink-0 inline-flex items-center justify-center font-mono text-xs font-extrabold ${
                        lastSplit !== undefined
                          ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)]'
                          : 'ap-card-inset text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      {ath.laneOrHip || `#${idx + 1}`}
                    </span>
                    <input
                      type="text"
                      aria-label={`Rename runner ${idx + 1}`}
                      value={ath.name}
                      onChange={(e) => onRenameRunner(ath.entryId, e.target.value)}
                      className="w-24 sm:w-36 min-h-[44px] sm:min-h-[34px] px-2 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-sm font-bold text-ap-ink dark:text-ap-chalk focus:outline-none focus:ring-2 focus:ring-ap-clay/50 transition-colors"
                    />
                    {ath.schoolName && (
                      <span className="hidden sm:inline font-mono text-2xs text-ap-muted dark:text-ap-muted-dark px-2 py-0.5 rounded-full bg-[var(--mr-wb-inset,#F4F1EA)] dark:bg-white/[0.08]">
                        {ath.schoolName}
                      </span>
                    )}
                    {onRemoveRunner && canRemoveRunner && (
                      <button
                        type="button"
                        aria-label={`Remove ${ath.name}`}
                        onClick={() => onRemoveRunner(ath.entryId)}
                        className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] !p-0 inline-flex items-center justify-center text-ap-muted hover:text-rose-600 dark:text-ap-muted-dark dark:hover:text-rose-400 cursor-pointer"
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
                    onRenameRunner
                      ? 'px-2 sm:px-4 py-3 min-h-[72px] flex items-center justify-between gap-3'
                      : hasSplit
                        ? 'px-3 sm:px-4 py-2.5 sm:py-3 min-h-[60px] sm:min-h-[72px] flex items-center justify-between gap-2 sm:gap-3'
                        : 'px-2.5 sm:px-4 py-2 sm:py-3 min-h-[56px] sm:min-h-[72px] flex flex-col justify-center sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-3'
                  } select-none ${
                    isFinished ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    {!onRenameRunner && (
                      <span
                        className={`min-w-[1.75rem] h-7 sm:min-w-[2.25rem] sm:h-9 px-1.5 rounded-full whitespace-nowrap shrink-0 inline-flex items-center justify-center font-mono text-2xs sm:text-xs font-extrabold ${
                          hasSplit
                            ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)]'
                            : 'ap-card-inset text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        {ath.laneOrHip || `#${idx + 1}`}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-extrabold text-ap-ink dark:text-ap-chalk truncate flex items-center gap-1.5 sm:gap-2">
                        {!onRenameRunner && <span className="truncate">{ath.name}</span>}
                        {keyboardShortcutsEnabled && idx < 8 && !isFinished && (
                          <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded-full bg-[var(--mr-wb-inset)] font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark">
                            {idx + 1}
                          </kbd>
                        )}
                        {isFinished && (
                          <span
                            data-testid={`meet-day-runner-finished-${idx}`}
                            className="px-2 py-0.5 rounded-full bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)] font-mono text-2xs font-bold uppercase shrink-0"
                          >
                            Finished
                          </span>
                        )}
                      </div>
                      <div className="text-2xs sm:text-xs font-mono text-ap-muted dark:text-ap-muted-dark truncate">
                        {!onRenameRunner &&
                          (ath.seedMark
                            ? /^(?:target|pod)\b/i.test(ath.seedMark)
                              ? ath.seedMark
                              : `Seed ${ath.seedMark}`
                            : 'No seed')}
                        {onRenameRunner &&
                          splits.length === 0 &&
                          (ath.seedMark
                            ? /^(?:target|pod)\b/i.test(ath.seedMark)
                              ? ath.seedMark
                              : `Seed ${ath.seedMark}`
                            : 'Ready')}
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

                  <div
                    className={`${
                      !onRenameRunner && !hasSplit
                        ? 'hidden sm:flex'
                        : 'flex'
                    } text-right shrink-0 flex-col items-end gap-0.5`}
                  >
                    {lastSplit !== undefined ? (
                      <>
                        <div className="font-mono tabular-nums text-xl sm:text-2xl font-black text-ap-ink dark:text-ap-chalk leading-none">
                          {formatTrackSplitTime(lastSplit)}
                        </div>
                        <span className="text-2xs sm:text-xs font-bold ap-text-brand">
                          {isFinished
                            ? `Done (${splits.length}/${maxSplits})`
                            : `${splits.length}/${maxSplits} · Next: ${nextSplitLabel}`}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                        {nextSplitLabel.replace(/\s*\(\d+m\)$/, '')}
                      </span>
                    )}
                  </div>
                </button>

                {/* Dedicated Undo Button Separated From Tap-To-Split Lane Row */}
                {lastSplit !== undefined && (
                  <div className="flex items-center pr-3 pl-1 border-l border-[var(--mr-wb-hairline)] shrink-0">
                    <ActionTooltip tip="Remove the last recorded split for this runner so you can re-tap.">
                      <button
                        type="button"
                        data-testid={`meet-day-runner-undo-${idx}`}
                        aria-label={`Undo last split for ${ath.name}`}
                        onClick={(e) => onUndoRunnerSplit(ath.entryId, e)}
                        className="ap-btn-secondary rounded-full min-h-[44px] min-w-[44px] px-3 text-xs font-bold hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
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

        {/* Recorded Splits Summary Footer (only shown once splits exist; timed runners only) */}
        {totalRecordedRunners > 0 && (
          <div
            data-testid="meet-day-recorded-splits-table"
            className="px-4 py-2.5 bg-ap-inset/60 dark:bg-ap-turf/70 border-t border-ap-frame/15 dark:border-ap-edge-dark space-y-1 text-xs"
          >
            {item.athletes
              .filter((ath) => (splitsByRunner[ath.entryId] || []).length > 0)
              .map((ath) => {
                const list = splitsByRunner[ath.entryId] || [];
                return (
                  <div key={`split-row-${ath.entryId}`} className="flex flex-wrap items-center gap-3">
                    <span className="font-bold text-ap-ink dark:text-ap-chalk min-w-[130px]">
                      {ath.name}
                    </span>
                    <span className="font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                      {list
                        .map((s, i) => `${splitLabels[i] || `L${i + 1}`}: ${formatTrackSplitTime(s)}`)
                        .join('  ·  ')}
                    </span>
                  </div>
                );
              })}
          </div>
        )}
      </div>
    </div>
  );
};
