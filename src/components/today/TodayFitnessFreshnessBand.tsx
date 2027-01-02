import React, { useMemo, useState } from 'react';
import type {
  PlannedWorkoutEvent,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../types';
import {
  buildTodayFitnessProjectionSeries,
  classifyRampRateGuardrail,
  getCanonicalFormZone,
} from '../../physiology/todayFitnessProjectionEngine';

export type FitnessRangeKey = '6W' | '3M' | '6M' | '1Y';

export interface TodayFitnessFreshnessBandProps {
  wellnessDays: UnifiedWellnessDay[];
  activities?: UnifiedActivity[];
  plannedEvents?: PlannedWorkoutEvent[];
  nextRaceCountdown?: { title: string; dateIso: string; days: number } | null;
  ctl?: number;
  atl?: number;
  tsb?: number;
  ctlRamp7d: number;
  plainLanguageMode?: boolean;
  mobile?: boolean;
  onOpenProgress?: () => void;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortDate(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const m = Number(iso.slice(5, 7)) - 1;
  const d = Number(iso.slice(8, 10));
  return `${MONTH_SHORT[Math.max(0, Math.min(11, m))] || ''} ${d}`;
}

function daysForRange(key: FitnessRangeKey): 42 | 90 | 180 | 365 {
  if (key === '6W') return 42;
  if (key === '3M') return 90;
  if (key === '6M') return 180;
  return 365;
}

const RAMP_TONE_CLASS = {
  HIGH_RISK: 'text-[#B83A24] dark:text-[#F07A65] bg-[#B83A24]/10 dark:bg-[#F07A65]/15',
  OPTIMAL: 'text-[#1E4D36] dark:text-[#86EFAC] bg-[#1E4D36]/10 dark:bg-[#86EFAC]/15',
  STEADY: 'text-[#524E46] dark:text-[#C8C2B6] bg-[#EDE9DF] dark:bg-[#222624]',
  TAPER: 'text-[#0369A1] dark:text-[#7DD3FC] bg-[#0284C7]/10 dark:bg-[#38BDF8]/15',
  DETRAINING: 'text-[#9A6414] dark:text-[#FBBF24] bg-[#D97706]/10 dark:bg-[#FBBF24]/15',
} as const;

const FORM_BADGE_CLASS = {
  TRANSITION: 'text-[#9A6414] dark:text-[#FBBF24] bg-[#D97706]/12',
  FRESH: 'text-[#0369A1] dark:text-[#7DD3FC] bg-[#0284C7]/12',
  GREY: 'text-[#524E46] dark:text-[#C8C2B6] bg-[#EDE9DF] dark:bg-[#222624]',
  OPTIMAL: 'text-[#1E4D36] dark:text-[#86EFAC] bg-[#1E4D36]/12',
  HIGH_RISK: 'text-[#B83A24] dark:text-[#F07A65] bg-[#B83A24]/12',
} as const;

const BAR_FILL_BY_TIER = {
  EASY: 'rgba(176, 169, 154, 0.50)',
  TEMPO: 'rgba(217, 119, 6, 0.56)',
  HARD: 'rgba(184, 58, 36, 0.62)',
  PLANNED: 'transparent',
} as const;

/**
 * Intervals.icu-grade Fitness & Freshness dual-pane SVG chart for MeetReady Today.
 * Pure SVG + pure engine (zero extra bundle weight, zero FourteendayReadinessLedger/ChartInfoTooltip imports).
 * Features:
 * - Tight 5-step dynamic Y-axis scaling (no wasted 10..70 dead band)
 * - Intensity-tinted daily TSS impulse bars + hollow outlined future planned bars
 * - Solid history -> dashed 7d (mobile) / 14d (desktop) Banister projection + vertical TODAY & RACE pins
 * - Canonical 5-zone Intervals.icu Form (TSB) lower spectrum (+20 / +5 / 0 / -10 / -30)
 * - 4-state ramp-rate guardrail + Race-Day Freshness forecast + optional +HRV overlay on desktop
 */
export const TodayFitnessFreshnessBand: React.FC<TodayFitnessFreshnessBandProps> = ({
  wellnessDays,
  activities = [],
  plannedEvents = [],
  nextRaceCountdown = null,
  ctl,
  atl,
  ctlRamp7d,
  plainLanguageMode = false,
  mobile = false,
  onOpenProgress,
}) => {
  const defaultRange: FitnessRangeKey = mobile
    ? '6W'
    : wellnessDays.length >= 60
      ? '3M'
      : '6W';
  const [rangeKey, setRangeKey] = useState<FitnessRangeKey>(defaultRange);
  const [showHrvOverlay, setShowHrvOverlay] = useState<boolean>(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const usePlain = plainLanguageMode || mobile;
  const rangeChoices: FitnessRangeKey[] = mobile ? ['6W', '3M', '6M'] : ['6W', '3M', '6M', '1Y'];

  const model = useMemo(
    () =>
      buildTodayFitnessProjectionSeries({
        wellnessDays,
        activities,
        plannedEvents,
        rangeDays: daysForRange(rangeKey),
        forecastDays: mobile ? 7 : 14,
        nextRace: nextRaceCountdown,
        anchorCtl: ctl,
        anchorAtl: atl,
      }),
    [wellnessDays, activities, plannedEvents, rangeKey, mobile, nextRaceCountdown, ctl, atl]
  );

  const hasSeries = model.points.length >= 2 && model.todayIndex >= 0;
  const todayPt = hasSeries ? model.points[model.todayIndex] : null;
  const activePt = hoverIdx !== null && model.points[hoverIdx] ? model.points[hoverIdx] : todayPt;
  const isScrubbing = hoverIdx !== null && Boolean(model.points[hoverIdx]);

  const dispCtl = activePt ? activePt.ctl : Number((ctl ?? 0).toFixed(1));
  const dispAtl = activePt ? activePt.atl : Number((atl ?? 0).toFixed(1));
  const dispTsb = Number((dispCtl - dispAtl).toFixed(1));
  const tsbText = dispTsb >= 0 ? `+${dispTsb.toFixed(1)}` : dispTsb.toFixed(1);

  const activeZone = getCanonicalFormZone(dispTsb);
  const ramp = classifyRampRateGuardrail(ctlRamp7d, nextRaceCountdown?.days ?? null);

  // SVG Layout — native 360px viewBox on mobile so >=11.5px text renders >=11.5px actual CSS px
  const W = mobile ? 360 : 720;
  const H = mobile ? 222 : 280;
  const pL = mobile ? 28 : 34;
  const pR = mobile ? 30 : 88;
  const plotW = W - pL - pR;
  const upperTop = mobile ? 24 : 24;
  const upperBot = mobile ? 116 : 146;
  const lowerTop = mobile ? 132 : 164;
  const lowerBot = mobile ? 198 : 244;
  const axisY = mobile ? 216 : 264;
  const fs = mobile ? 11.5 : 11;

  const geometry = useMemo(() => {
    if (!hasSeries) return null;
    const pts = model.points;
    const n = pts.length;
    const loadSpan = Math.max(10, model.maxLoad - model.minLoad);
    const tsbSpan = Math.max(20, model.maxTsb - model.minTsb);
    const upperH = upperBot - upperTop;
    const lowerH = lowerBot - lowerTop;

    const xAt = (i: number) => pL + (i / Math.max(1, n - 1)) * plotW;
    const yLoad = (v: number) => upperBot - ((v - model.minLoad) / loadSpan) * upperH;
    const yTsb = (v: number) =>
      lowerBot - ((Math.max(model.minTsb, Math.min(model.maxTsb, v)) - model.minTsb) / tsbSpan) * lowerH;
    const yHrv = (v: number) => {
      const span = Math.max(10, model.hrvMax - model.hrvMin);
      return upperBot - 10 - ((v - model.hrvMin) / span) * (upperH - 22);
    };

    const histPts = pts.slice(0, model.todayIndex + 1);
    const projPts = pts.slice(model.todayIndex);

    const buildPath = (slice: typeof pts, startOffset: number, fn: (p: (typeof pts)[number]) => number) =>
      slice
        .map((p, k) => `${k === 0 ? 'M' : 'L'}${xAt(startOffset + k).toFixed(1)},${fn(p).toFixed(1)}`)
        .join(' ');

    const histCtlPath = buildPath(histPts, 0, (p) => yLoad(p.ctl));
    const histAtlPath = buildPath(histPts, 0, (p) => yLoad(p.atl));
    const histCtlArea = `${histCtlPath} L${xAt(model.todayIndex).toFixed(1)},${upperBot} L${pL},${upperBot} Z`;
    const projCtlPath = projPts.length >= 2 ? buildPath(projPts, model.todayIndex, (p) => yLoad(p.ctl)) : '';
    const projAtlPath = projPts.length >= 2 ? buildPath(projPts, model.todayIndex, (p) => yLoad(p.atl)) : '';

    const histTsbPath = buildPath(histPts, 0, (p) => yTsb(p.tsb));
    const projTsbPath = projPts.length >= 2 ? buildPath(projPts, model.todayIndex, (p) => yTsb(p.tsb)) : '';

    const barW = Math.max(mobile ? 2.5 : 3.2, Math.min(mobile ? 8 : 11, (plotW / Math.max(1, n)) * 0.62));
    const maxBarH = upperH * 0.44;
    const barScale = Math.max(80, model.maxDailyLoad);

    const yZero = yTsb(0);
    const zoneBands = [
      { id: 'TRANSITION', label: 'Transition >+20', top: lowerTop, bot: yTsb(20), fill: 'rgba(217, 119, 6, 0.13)', text: '#9A6414' },
      { id: 'FRESH', label: 'Fresh +5..+20', top: yTsb(20), bot: yTsb(5), fill: 'rgba(2, 132, 199, 0.14)', text: '#0369A1' },
      { id: 'GREY', label: 'Grey −10..+5', top: yTsb(5), bot: yTsb(-10), fill: 'rgba(120, 116, 106, 0.08)', text: '#57544D' },
      { id: 'OPTIMAL', label: 'Optimal −30..−10', top: yTsb(-10), bot: yTsb(-30), fill: 'rgba(30, 77, 54, 0.13)', text: '#1E4D36' },
      { id: 'HIGH_RISK', label: 'High Risk <−30', top: yTsb(-30), bot: lowerBot, fill: 'rgba(184, 58, 36, 0.14)', text: '#B83A24' },
    ];

    const startLbl = formatShortDate(pts[0].date);
    const midIdx = Math.floor(model.todayIndex / 2);
    const midLbl = formatShortDate(pts[midIdx].date);
    const xTicks = [
      { x: pL, anchor: 'start' as const, label: startLbl },
      { x: xAt(midIdx), anchor: 'middle' as const, label: midLbl },
      { x: xAt(model.todayIndex), anchor: 'middle' as const, label: 'Today' },
    ];

    return {
      xAt,
      yLoad,
      yTsb,
      yHrv,
      yZero,
      histCtlPath,
      histAtlPath,
      histCtlArea,
      projCtlPath,
      projAtlPath,
      histTsbPath,
      projTsbPath,
      barW,
      maxBarH,
      barScale,
      zoneBands,
      xTicks,
    };
  }, [hasSeries, model, pL, plotW, upperTop, upperBot, lowerTop, lowerBot, mobile]);

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!hasSeries) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const frac = Math.max(0, Math.min(1, (px - pL) / Math.max(1, plotW)));
    setHoverIdx(Math.round(frac * (model.points.length - 1)));
  };

  const activeIdx = hoverIdx !== null && model.points[hoverIdx] ? hoverIdx : model.todayIndex;
  const raceForecast = model.raceDayForecast;

  return (
    <section
      data-testid={mobile ? 'today-mobile-fitness-band' : 'today-fitness-freshness-band'}
      data-tour-anchor="today-fitness-pmc"
      aria-label="Fitness and Freshness trend"
      className={
        mobile
          ? 'w-full px-4 py-3.5 border-b border-[#DDD8CC] dark:border-[#2A2F2D] space-y-2 bg-transparent'
          : 'space-y-2'
      }
    >
      {/* Top Row: Title + Ramp Guardrail + Race Forecast | Range Tabs (+ HRV on desktop) */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="min-w-0 flex flex-wrap items-center gap-2">
          <h3 className="font-sans text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            {usePlain ? 'Fitness & Freshness' : 'Fitness & Freshness · CTL / ATL / TSB'}
          </h3>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums whitespace-nowrap ${RAMP_TONE_CLASS[ramp.status]}`}
          >
            {ramp.deltaText} · {ramp.label}
          </span>
          {raceForecast && !mobile && (
            <span
              data-testid="today-race-day-forecast-pill"
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums whitespace-nowrap ${FORM_BADGE_CLASS[raceForecast.formZone.id]}`}
            >
              Race {raceForecast.days}d: CTL {raceForecast.projectedCtl.toFixed(1)} ·{' '}
              {raceForecast.projectedTsb >= 0 ? `+${raceForecast.projectedTsb.toFixed(0)}` : raceForecast.projectedTsb.toFixed(0)}{' '}
              {raceForecast.formZone.shortLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Fitness and freshness range"
            className="inline-flex items-center gap-2"
          >
            {rangeChoices.map((rk) => {
              const active = rangeKey === rk;
              return (
                <button
                  key={rk}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`today-fitness-range-${rk.toLowerCase()}`}
                  onClick={() => {
                    setRangeKey(rk);
                    setHoverIdx(null);
                  }}
                  className={`${
                    mobile ? 'min-h-[44px] min-w-[28px]' : 'min-h-[26px]'
                  } px-1 border-b-[1.5px] text-[11px] font-mono font-semibold tabular-nums cursor-pointer whitespace-nowrap transition-colors ${
                    active
                      ? 'border-[#B83A24] text-[#121413] dark:text-[#F6F3EC]'
                      : 'border-transparent text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                  }`}
                >
                  {rk}
                </button>
              );
            })}
          </div>

          {!mobile && model.hasHrvData && (
            <button
              type="button"
              data-testid="today-fitness-hrv-toggle"
              aria-pressed={showHrvOverlay}
              onClick={() => setShowHrvOverlay((v) => !v)}
              className={`min-h-[26px] px-2.5 rounded-full border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                showHrvOverlay
                  ? 'border-[#1E4D36] bg-[#1E4D36]/12 text-[#1E4D36] dark:border-[#86EFAC] dark:text-[#86EFAC]'
                  : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
              }`}
            >
              + HRV
            </button>
          )}
        </div>
      </div>

      {/* Live Readout Row */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 tabular-nums text-[12px]">
        <div className="flex items-baseline gap-x-3 flex-wrap">
          <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-[#1E4D36] dark:bg-[#86EFAC] self-center" aria-hidden="true" />
            <span className="text-[#57544D] dark:text-[#A39E93]">{usePlain ? 'Fitness' : 'CTL'}</span>
            <strong className="font-display text-[17px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
              {dispCtl.toFixed(1)}
            </strong>
          </span>
          <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-[#B83A24] dark:bg-[#F07A65] self-center" aria-hidden="true" />
            <span className="text-[#57544D] dark:text-[#A39E93]">{usePlain ? 'Fatigue' : 'ATL'}</span>
            <strong className="text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
              {dispAtl.toFixed(1)}
            </strong>
          </span>
          <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
            <span className="text-[#57544D] dark:text-[#A39E93]">{usePlain ? 'Freshness' : 'Form (TSB)'}</span>
            <strong className="text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
              {tsbText}
            </strong>
            <span className={`ml-0.5 px-1.5 py-[1px] rounded-full text-[10.5px] font-semibold ${FORM_BADGE_CLASS[activeZone.id]}`}>
              {activeZone.shortLabel}
            </span>
          </span>
        </div>

        {raceForecast && mobile && (
          <span className={`text-[11px] font-semibold whitespace-nowrap ${FORM_BADGE_CLASS[raceForecast.formZone.id]} px-2 py-0.5 rounded-full`}>
            Race: {raceForecast.projectedTsb >= 0 ? `+${raceForecast.projectedTsb.toFixed(0)}` : raceForecast.projectedTsb.toFixed(0)}{' '}
            {raceForecast.formZone.shortLabel}
          </span>
        )}
        {isScrubbing && activePt && !mobile && (
          <span className="text-[11px] font-mono text-[#57544D] dark:text-[#A39E93] truncate max-w-[260px]">
            {formatShortDate(activePt.date)}
            {activePt.workoutTitle ? ` · ${activePt.workoutTitle}` : ''}
          </span>
        )}
      </div>

      {/* Dual-Pane Interactive SVG (Tight Auto-Scaled Load + Daily Bars + Projection + 5-Zone TSB) */}
      {geometry ? (
        <div className="relative">
          <svg
            data-testid="today-pmc-scrub-chart"
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto block cursor-crosshair select-none touch-pan-y"
            role="img"
            aria-label="Fitness, fatigue, daily load, planned forecast, and 5-zone freshness chart"
            onPointerMove={handlePointer}
            onPointerLeave={() => setHoverIdx(null)}
            onClick={handlePointer}
          >
            <defs>
              <linearGradient id={`mr-ctl-fill-${mobile ? 'm' : 'd'}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1E4D36" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#1E4D36" stopOpacity="0.01" />
              </linearGradient>
              <clipPath id={`mr-tsb-clip-${mobile ? 'm' : 'd'}`}>
                <rect x={pL} y={lowerTop} width={plotW} height={lowerBot - lowerTop} />
              </clipPath>
            </defs>

            {/* Upper Pane Tight Gridlines */}
            {[model.maxLoad, model.midLoad, model.minLoad].map((tk) => (
              <g key={tk}>
                <line
                  x1={pL}
                  y1={geometry.yLoad(tk)}
                  x2={pL + plotW}
                  y2={geometry.yLoad(tk)}
                  stroke="#DDD8CC"
                  className="dark:stroke-[#2A2F2D]"
                  strokeWidth="0.85"
                />
                <text
                  x={pL - 5}
                  y={geometry.yLoad(tk) + 3.5}
                  textAnchor="end"
                  fill="#57544D"
                  className="dark:fill-[#A39E93] tabular-nums"
                  fontSize={fs}
                >
                  {tk}
                </text>
              </g>
            ))}

            {/* Daily Training Load Impulse Bars (Historical Solid + Future Outlined) */}
            {model.points.map((pt, idx) => {
              if (pt.dailyLoad <= 0) return null;
              const barH = Math.max(3, Math.min(geometry.maxBarH, (pt.dailyLoad / geometry.barScale) * geometry.maxBarH));
              const bx = geometry.xAt(idx) - geometry.barW / 2;
              const by = upperBot - barH;
              return pt.isProjected ? (
                <rect
                  key={`b-${idx}`}
                  x={bx.toFixed(1)}
                  y={by.toFixed(1)}
                  width={geometry.barW.toFixed(1)}
                  height={barH.toFixed(1)}
                  rx="1"
                  fill="none"
                  stroke="#8E887B"
                  className="dark:stroke-[#6D716E]"
                  strokeWidth="0.9"
                  strokeDasharray="2 1.5"
                />
              ) : (
                <rect
                  key={`b-${idx}`}
                  x={bx.toFixed(1)}
                  y={by.toFixed(1)}
                  width={geometry.barW.toFixed(1)}
                  height={barH.toFixed(1)}
                  rx="1"
                  fill={BAR_FILL_BY_TIER[pt.loadTier]}
                />
              );
            })}

            {/* Optional Ghosted HRV Dots on Desktop */}
            {!mobile && showHrvOverlay && model.hasHrvData &&
              model.points.map((pt, idx) =>
                !pt.isProjected && pt.hrvMs ? (
                  <circle
                    key={`hrv-${idx}`}
                    cx={geometry.xAt(idx)}
                    cy={geometry.yHrv(pt.hrvMs)}
                    r="2.2"
                    fill="#1E4D36"
                    className="dark:fill-[#86EFAC]"
                    opacity="0.45"
                  />
                ) : null
              )}

            {/* Historical Solid CTL Fill, CTL Curve & ATL Curve */}
            <path d={geometry.histCtlArea} fill={`url(#mr-ctl-fill-${mobile ? 'm' : 'd'})`} />
            <path d={geometry.histAtlPath} fill="none" stroke="#B83A24" className="dark:stroke-[#F07A65]" strokeWidth="1.6" strokeLinejoin="round" />
            <path d={geometry.histCtlPath} fill="none" stroke="#1E4D36" className="dark:stroke-[#86EFAC]" strokeWidth="2.3" strokeLinejoin="round" />

            {/* Forward Projected Dashed Curves */}
            {geometry.projAtlPath && (
              <path
                d={geometry.projAtlPath}
                fill="none"
                stroke="#B83A24"
                className="dark:stroke-[#F07A65]"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                opacity="0.85"
              />
            )}
            {geometry.projCtlPath && (
              <path
                d={geometry.projCtlPath}
                fill="none"
                stroke="#1E4D36"
                className="dark:stroke-[#86EFAC]"
                strokeWidth="2.1"
                strokeDasharray="4 3"
                opacity="0.9"
              />
            )}

            {/* Vertical TODAY Hairline */}
            <line
              x1={geometry.xAt(model.todayIndex)}
              y1={upperTop - 4}
              x2={geometry.xAt(model.todayIndex)}
              y2={lowerBot}
              stroke="#57544D"
              className="dark:stroke-[#A39E93]"
              strokeWidth="1"
              strokeDasharray="2.5 2.5"
              opacity="0.7"
            />
            <text
              x={geometry.xAt(model.todayIndex) - (model.raceIndex !== null ? 4 : 0)}
              y={upperTop - 7}
              textAnchor={model.raceIndex !== null ? 'end' : 'middle'}
              fill="#121413"
              className="dark:fill-[#F6F3EC] font-mono"
              fontSize={mobile ? 11 : 10}
              fontWeight="700"
            >
              TODAY
            </text>

            {/* Vertical RACE Day Flag Pin */}
            {model.raceIndex !== null && (() => {
              const rx = geometry.xAt(model.raceIndex);
              const tx = geometry.xAt(model.todayIndex);
              const roomRight = pL + plotW - rx;
              const raceLabel = mobile ? 'RACE' : `RACE · ${formatShortDate(model.points[model.raceIndex].date)}`;
              const useStart = rx - tx < (mobile ? 56 : 96) && roomRight >= (mobile ? 34 : 74);
              return (
                <g>
                  <line
                    x1={rx}
                    y1={upperTop - 2}
                    x2={rx}
                    y2={lowerBot}
                    stroke="#B83A24"
                    className="dark:stroke-[#F07A65]"
                    strokeWidth="1.2"
                  />
                  <circle
                    cx={rx}
                    cy={upperTop - 2}
                    r="3.2"
                    fill="#B83A24"
                    className="dark:fill-[#F07A65]"
                  />
                  <text
                    x={useStart ? rx + 4 : rx - (rx - tx < 42 ? 0 : 4)}
                    y={rx - tx < (mobile ? 38 : 60) && !useStart ? upperTop - 16 : upperTop - 7}
                    textAnchor={useStart ? 'start' : 'end'}
                    fill="#B83A24"
                    className="dark:fill-[#F07A65] font-mono"
                    fontSize={mobile ? 11 : 10}
                    fontWeight="700"
                  >
                    {raceLabel}
                  </text>
                </g>
              );
            })()}

            {/* Lower Pane: Full 5-Zone Intervals.icu Form (TSB) Spectrum */}
            <g clipPath={`url(#mr-tsb-clip-${mobile ? 'm' : 'd'})`}>
              {geometry.zoneBands.map((z) => {
                const h = Math.max(0, z.bot - z.top);
                if (h <= 0.5) return null;
                return (
                  <rect
                    key={z.id}
                    x={pL}
                    y={z.top}
                    width={plotW}
                    height={h}
                    fill={z.fill}
                  />
                );
              })}
              <line
                x1={pL}
                y1={geometry.yZero}
                x2={pL + plotW}
                y2={geometry.yZero}
                stroke="#57544D"
                className="dark:stroke-[#A39E93]"
                strokeWidth="0.9"
                strokeDasharray="2 2"
                opacity="0.7"
              />
              <path
                d={geometry.histTsbPath}
                fill="none"
                stroke="#121413"
                className="dark:stroke-[#F6F3EC]"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
              {geometry.projTsbPath && (
                <path
                  d={geometry.projTsbPath}
                  fill="none"
                  stroke="#121413"
                  className="dark:stroke-[#F6F3EC]"
                  strokeWidth="1.65"
                  strokeDasharray="4 3"
                  opacity="0.88"
                />
              )}
            </g>

            {/* Form Pane Left Axis Scale (cleanly spaced so +5 never collides with 0) */}
            {(mobile ? [20, 0, -30] : [20, 0, -15, -30]).map((tick) => (
              <text
                key={tick}
                x={pL - 5}
                y={geometry.yTsb(tick) + 3.5}
                textAnchor="end"
                fill="#57544D"
                className="dark:fill-[#A39E93] tabular-nums"
                fontSize={mobile ? 10.5 : 10}
              >
                {tick > 0 ? `+${tick}` : tick}
              </text>
            ))}

            {!mobile &&
              geometry.zoneBands.map((z) => {
                const cy = (z.top + z.bot) / 2;
                if (z.bot - z.top < 10) return null;
                return (
                  <text
                    key={`zl-${z.id}`}
                    x={pL + plotW + 6}
                    y={cy + 3.5}
                    textAnchor="start"
                    fill={z.text}
                    fontSize="9.5"
                    fontWeight="600"
                  >
                    {z.label}
                  </text>
                );
              })}

            {/* Active / Scrub Hairline & Dots */}
            {hasSeries && (
              <g>
                {isScrubbing && (
                  <line
                    x1={geometry.xAt(activeIdx)}
                    y1={upperTop}
                    x2={geometry.xAt(activeIdx)}
                    y2={lowerBot}
                    stroke="#121413"
                    className="dark:stroke-[#F6F3EC]"
                    strokeWidth="1"
                    opacity="0.55"
                  />
                )}
                <circle
                  cx={geometry.xAt(activeIdx)}
                  cy={geometry.yLoad(model.points[activeIdx].ctl)}
                  r="3.5"
                  fill="#1E4D36"
                  className="dark:fill-[#86EFAC]"
                />
                <circle
                  cx={geometry.xAt(activeIdx)}
                  cy={geometry.yLoad(model.points[activeIdx].atl)}
                  r="3.2"
                  fill="#B83A24"
                  className="dark:fill-[#F07A65]"
                />
                <circle
                  cx={geometry.xAt(activeIdx)}
                  cy={geometry.yTsb(model.points[activeIdx].tsb)}
                  r="3"
                  fill="#121413"
                  className="dark:fill-[#F6F3EC]"
                />
              </g>
            )}

            {/* Bottom Date Axis */}
            {geometry.xTicks.map((t, i) => (
              <text
                key={i}
                x={t.x}
                y={axisY}
                textAnchor={t.anchor}
                fill="#57544D"
                className="dark:fill-[#A39E93]"
                fontSize={fs}
              >
                {t.label}
              </text>
            ))}
          </svg>

          {/* Floating Dark Track Asphalt Scrub Tooltip */}
          {isScrubbing && activePt && (
            <div
              role="tooltip"
              className={`pointer-events-none absolute top-1 z-20 rounded-xl bg-[#121413] text-[#F6F3EC] border border-[#D8FF2A]/35 px-3 py-2 text-[11px] leading-snug shadow-lg max-w-[230px] tabular-nums ${
                activeIdx > model.points.length * 0.55 ? 'left-8' : 'right-24 max-md:right-2'
              }`}
            >
              <div className="font-semibold text-[#D8FF2A]">
                {formatShortDate(activePt.date)}
                {activePt.isProjected ? ' · Planned' : ''}
              </div>
              {activePt.workoutTitle && (
                <div className="text-[#F6F3EC] font-medium truncate">{activePt.workoutTitle}</div>
              )}
              <div className="text-[#D6D1C7] mt-0.5">
                {activePt.dailyLoad > 0 ? `${activePt.dailyLoad} load · ` : ''}
                {usePlain ? 'Fit' : 'CTL'} {activePt.ctl.toFixed(1)} · {usePlain ? 'Fat' : 'ATL'} {activePt.atl.toFixed(1)}
                {activePt.hrvMs ? ` · HRV ${activePt.hrvMs}` : ''}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="py-5 text-[12px] text-[#57544D] dark:text-[#A39E93]">
          Log a few more workouts to chart your Fitness &amp; Freshness curve.
        </div>
      )}

      {/* Quiet 1-Line Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#57544D] dark:text-[#A39E93]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-[2px] bg-[#1E4D36] dark:bg-[#86EFAC] inline-block" />
            {usePlain ? 'Fitness' : 'CTL'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-[2px] bg-[#B83A24] dark:bg-[#F07A65] inline-block" />
            {usePlain ? 'Fatigue' : 'ATL'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2.5 rounded-[1px] bg-[#B0A99A]/70 inline-block" />
            Daily load
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 border-t-[1.5px] border-dashed border-[#57544D] inline-block" />
            {mobile ? '7d planned' : '14d planned'}
          </span>
        </div>
        {onOpenProgress && (
          <button
            type="button"
            onClick={onOpenProgress}
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-[#1E4D36] dark:text-[#86EFAC] hover:bg-[#1E4D36]/8 cursor-pointer whitespace-nowrap"
          >
            Full atlas →
          </button>
        )}
      </div>
    </section>
  );
};
