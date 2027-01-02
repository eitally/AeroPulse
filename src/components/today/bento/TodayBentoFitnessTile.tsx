import React, { useMemo, useState } from 'react';
import type {
  PlannedWorkoutEvent,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../../types';
import {
  buildTodayFitnessProjectionSeries,
  classifyRampRateGuardrail,
} from '../../../physiology/todayFitnessProjectionEngine';
import { MobileBottomSheet } from '../../MobileBottomSheet';
import { TodayFitnessFreshnessBand } from '../TodayFitnessFreshnessBand';

export interface TodayBentoFitnessTileProps {
  wellnessDays: UnifiedWellnessDay[];
  activities: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
  nextRaceCountdown?: { title: string; dateIso: string; days: number } | null;
  ctl?: number;
  atl?: number;
  ctlRamp7d: number;
  plainLanguageMode?: boolean;
}

/**
 * Compact luminous Mobile Bento Fitness & Freshness glance tile.
 * Tapping expands a MobileBottomSheet with the full interactive Intervals.icu TodayFitnessFreshnessBand.
 */
export const TodayBentoFitnessTile: React.FC<TodayBentoFitnessTileProps> = ({
  wellnessDays,
  activities,
  plannedEvents,
  nextRaceCountdown = null,
  ctl,
  atl,
  ctlRamp7d,
  plainLanguageMode = true,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const model = useMemo(
    () =>
      buildTodayFitnessProjectionSeries({
        wellnessDays,
        activities,
        plannedEvents,
        rangeDays: 42,
        forecastDays: 7,
        nextRace: nextRaceCountdown,
        anchorCtl: ctl,
        anchorAtl: atl,
      }),
    [wellnessDays, activities, plannedEvents, nextRaceCountdown, ctl, atl]
  );

  const hasSeries = model.points.length >= 2 && model.todayIndex >= 0;
  const todayPt = hasSeries ? model.points[model.todayIndex] : null;
  const activePt = hoverIdx !== null && model.points[hoverIdx] ? model.points[hoverIdx] : todayPt;
  const dispCtl = activePt ? activePt.ctl : Number((ctl ?? 0).toFixed(1));
  const dispTsb = activePt ? activePt.tsb : Number(((ctl ?? 0) - (atl ?? 0)).toFixed(1));
  const ramp = classifyRampRateGuardrail(ctlRamp7d, nextRaceCountdown?.days ?? null);
  const raceForecast = model.raceDayForecast;

  // Compact sparkline geometry
  const W = 200;
  const H = 68;
  const pL = 4;
  const pR = 8;
  const pT = 10;
  const pB = 15;
  const plotW = W - pL - pR;
  const plotH = H - pT - pB;

  const geom = useMemo(() => {
    if (!hasSeries) return null;
    const pts = model.points;
    const n = pts.length;
    const span = Math.max(8, model.maxLoad - model.minLoad);
    const xAt = (i: number) => pL + (i / Math.max(1, n - 1)) * plotW;
    const yAt = (v: number) => pT + plotH - ((v - model.minLoad) / span) * plotH;
    const hist = pts.slice(0, model.todayIndex + 1);
    const proj = pts.slice(model.todayIndex);
    const toPath = (slice: typeof pts, offset: number, fn: (p: (typeof pts)[number]) => number) =>
      slice.map((p, k) => `${k === 0 ? 'M' : 'L'}${xAt(offset + k).toFixed(1)},${fn(p).toFixed(1)}`).join(' ');
    return {
      xAt,
      yAt,
      ctlHist: toPath(hist, 0, (p) => yAt(p.ctl)),
      atlHist: toPath(hist, 0, (p) => yAt(p.atl)),
      ctlProj: proj.length >= 2 ? toPath(proj, model.todayIndex, (p) => yAt(p.ctl)) : '',
      todayX: xAt(model.todayIndex),
      todayCtlY: yAt(pts[model.todayIndex].ctl),
      endX: xAt(n - 1),
      endCtlY: yAt(pts[n - 1].ctl),
    };
  }, [hasSeries, model, plotW, plotH]);

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!hasSeries) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const frac = Math.max(0, Math.min(1, (px - pL) / Math.max(1, plotW)));
    setHoverIdx(Math.round(frac * (model.points.length - 1)));
  };

  return (
    <>
      <article
        data-testid="today-mobile-fitness-band"
        className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5 space-y-1.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-sans text-[13.5px] font-semibold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]">
            Fitness &amp; Freshness
          </h3>
          <button
            type="button"
            data-testid="bento-open-fitness-sheet-btn"
            onClick={() => setSheetOpen(true)}
            className="min-h-[30px] px-2.5 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] text-[11px] font-semibold text-[#524E46] dark:text-[#C8C2B6] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <span>Past 6 weeks</span>
            <span aria-hidden="true">›</span>
          </button>
        </div>

        <div className="grid grid-cols-[1.08fr_1.18fr] items-center gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="font-display text-[28px] font-extrabold leading-none tabular-nums text-[#121413] dark:text-[#F6F3EC]">
                {dispCtl.toFixed(1)}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-semibold tabular-nums whitespace-nowrap ${
                  ramp.status === 'HIGH_RISK'
                    ? 'bg-[#B83A24]/12 text-[#B83A24] dark:text-[#F07A65]'
                    : 'bg-[#1E4D36]/12 dark:bg-[#4ADE80]/15 text-[#1E4D36] dark:text-[#86EFAC]'
                }`}
              >
                {ctlRamp7d >= 0 ? '▲' : '▼'} {ramp.deltaText}
              </span>
            </div>
            <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums leading-snug">
              Freshness{' '}
              <strong className="text-[#121413] dark:text-[#F6F3EC]">
                {dispTsb >= 0 ? `+${dispTsb.toFixed(1)}` : dispTsb.toFixed(1)}
              </strong>
              {raceForecast ? (
                <>
                  {' · '}Race {raceForecast.days}d:{' '}
                  <strong className="text-[#0369A1] dark:text-[#7DD3FC]">
                    {raceForecast.projectedTsb >= 0
                      ? `+${raceForecast.projectedTsb.toFixed(0)}`
                      : raceForecast.projectedTsb.toFixed(0)}{' '}
                    {raceForecast.formZone.shortLabel}
                  </strong>
                </>
              ) : null}
              {hoverIdx !== null && activePt && (
                <div className="font-mono text-[10px] text-[#B83A24] dark:text-[#F07A65] mt-0.5">
                  {activePt.date.slice(5)} · Fatigue {activePt.atl.toFixed(1)}
                </div>
              )}
            </div>
          </div>

          {geom ? (
            <div onClick={() => setSheetOpen(true)} className="cursor-pointer">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-auto block select-none"
                role="img"
                aria-label="Compact Fitness and Freshness trend with 7-day forecast"
                onPointerMove={handlePointer}
                onPointerDown={handlePointer}
                onPointerLeave={() => setHoverIdx(null)}
              >
                {/* Fatigue (Clay) */}
                <path
                  d={geom.atlHist}
                  fill="none"
                  stroke="#C9452C"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.88"
                />
                {/* Fitness (Pine/Emerald) */}
                <path
                  d={geom.ctlHist}
                  fill="none"
                  stroke="#22C55E"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Forecast dashed Pine->Blue */}
                {geom.ctlProj && (
                  <path
                    d={geom.ctlProj}
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="1.6"
                    strokeDasharray="3 3"
                    strokeLinecap="round"
                  />
                )}
                {/* TODAY divider */}
                <line
                  x1={geom.todayX}
                  y1={pT - 2}
                  x2={geom.todayX}
                  y2={pT + plotH}
                  stroke="currentColor"
                  strokeOpacity="0.28"
                  strokeDasharray="2.5 2.5"
                />
                <text
                  x={geom.todayX}
                  y={H - 2}
                  textAnchor="middle"
                  fill="currentColor"
                  opacity="0.58"
                  fontSize="8.5"
                  fontFamily="ui-monospace, monospace"
                >
                  TODAY
                </text>
                {/* Today dot */}
                <circle cx={geom.todayX} cy={geom.todayCtlY} r="3.2" fill="#22C55E" stroke="#1A1D1B" strokeWidth="1" />
                {/* Glowing blue forecast endpoint */}
                <circle cx={geom.endX} cy={geom.endCtlY} r="7" fill="#38BDF8" opacity="0.26" />
                <circle cx={geom.endX} cy={geom.endCtlY} r="3.3" fill="#38BDF8" />
                {hoverIdx !== null && (
                  <line
                    x1={geom.xAt(hoverIdx)}
                    y1={pT}
                    x2={geom.xAt(hoverIdx)}
                    y2={pT + plotH}
                    stroke="#38BDF8"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                )}
              </svg>
            </div>
          ) : (
            <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] text-right">
              Sync runs to chart trend
            </div>
          )}
        </div>
      </article>

      <MobileBottomSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        testId="today-fitness-detail-sheet"
        title="Fitness & Freshness"
        subtitle="Full Intervals.icu dual-pane load & form model"
      >
        <div className="-mx-4">
          <TodayFitnessFreshnessBand
            wellnessDays={wellnessDays}
            activities={activities}
            plannedEvents={plannedEvents}
            nextRaceCountdown={nextRaceCountdown}
            ctl={ctl}
            atl={atl}
            ctlRamp7d={ctlRamp7d}
            plainLanguageMode={plainLanguageMode}
            mobile
          />
        </div>
      </MobileBottomSheet>
    </>
  );
};
