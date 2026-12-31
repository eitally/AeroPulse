import React, { useMemo, useState } from 'react';
import type { DistanceUnit, TrailingRibbonSeries } from '../../types';
import { formatDistance } from '../../utils/formatters';

export interface TrailingMomentumGhostChartProps {
  series: TrailingRibbonSeries;
  distanceUnit: DistanceUnit;
  metric?: 'DISTANCE' | 'LOAD';
  onToggleMode?: (mode: 'RIBBON' | 'BARS') => void;
  mode?: 'RIBBON' | 'BARS';
}

export const TrailingMomentumGhostChart: React.FC<TrailingMomentumGhostChartProps> = ({
  series,
  distanceUnit,
  metric = 'DISTANCE',
  onToggleMode,
  mode = 'RIBBON',
}) => {
  const [showPrior, setShowPrior] = useState(true);
  const [showPeak, setShowPeak] = useState(true);
  const [showGoal, setShowGoal] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const isLoad = metric === 'LOAD';
  const unitFactor = isLoad ? 1 : distanceUnit === 'km' ? 1000 : 1609.344;
  const pts = series.currentPoints;
  const valOf = (p: { valueMeters: number; loadTss: number }) => (isLoad ? p.loadTss : p.valueMeters);

  const bounds = useMemo(() => {
    let maxVal = isLoad ? 50 : 1000;
    for (const p of pts) {
      const v = valOf(p);
      if (v > maxVal) maxVal = v;
    }
    if (showPrior) {
      for (const p of series.priorYearGhost) {
        const v = valOf(p);
        if (v > maxVal) maxVal = v;
      }
    }
    if (!isLoad && showPeak && series.peakPeriodGhost) {
      if (series.peakPeriodGhost.peakValueMeters > maxVal && series.windowDays === 365) {
        maxVal = Math.max(maxVal, series.peakPeriodGhost.peakValueMeters);
      } else {
        for (const p of series.peakPeriodGhost.points) {
          if (p.valueMeters > maxVal) maxVal = p.valueMeters;
        }
      }
    }
    if (!isLoad && showGoal && series.goalAnnualMeters && series.windowDays === 365) {
      maxVal = Math.max(maxVal, series.goalAnnualMeters);
    }
    return Math.ceil((maxVal * 1.14) / unitFactor / 10) * 10 * unitFactor || 100 * unitFactor;
  }, [pts, series, showPrior, showPeak, showGoal, unitFactor, isLoad]);

  if (pts.length < 2) {
    return (
      <div className="py-6 text-xs text-[#57544D] dark:text-[#A39E93]">
        Add activities across multiple weeks to plot rolling {series.windowDays}-day momentum.
      </div>
    );
  }

  const W = 980;
  const H = 200;
  const pL = 52;
  const pR = 20;
  const pT = 22;
  const pB = 26;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const xOf = (idx: number, len = pts.length) => pL + (idx / Math.max(1, len - 1)) * pw;
  const yOf = (meters: number) => pT + ph - Math.min(1, Math.max(0, meters / bounds)) * ph;

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(valOf(p)).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${xOf(pts.length - 1).toFixed(1)},${(pT + ph).toFixed(1)} L${pL},${(pT + ph).toFixed(1)} Z`;

  const priorPath =
    showPrior && series.priorYearGhost.length >= 2
      ? series.priorYearGhost
          .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i, series.priorYearGhost.length).toFixed(1)},${yOf(valOf(p)).toFixed(1)}`)
          .join(' ')
      : '';

  const goalLineMeters =
    !isLoad && series.windowDays === 365 && series.goalAnnualMeters ? series.goalAnnualMeters : null;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((bounds * f) / unitFactor));

  const activePoint = hoverIdx !== null && pts[hoverIdx] ? pts[hoverIdx] : null;
  const activePrior =
    hoverIdx !== null && series.priorYearGhost.length > 0
      ? series.priorYearGhost[
          Math.min(
            series.priorYearGhost.length - 1,
            Math.round((hoverIdx / Math.max(1, pts.length - 1)) * (series.priorYearGhost.length - 1))
          )
        ]
      : null;

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(
      0,
      Math.min(1, (((e.clientX - rect.left) / Math.max(1, rect.width)) * W - pL) / pw)
    );
    setHoverIdx(Math.round(frac * (pts.length - 1)));
  };

  return (
    <div data-testid="trailing-momentum-chart" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-[13.5px] font-extrabold tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
            Trailing {series.windowDays}-Day {isLoad ? 'Load (TSS)' : distanceUnit === 'mi' ? 'Mileage' : 'Distance'}
          </h3>
          {onToggleMode && (
            <div className="inline-flex items-center gap-1.5 text-[11.5px]">
              <button
                type="button"
                aria-pressed={mode === 'RIBBON'}
                onClick={() => onToggleMode('RIBBON')}
                className={`min-h-[44px] sm:min-h-[24px] px-2.5 rounded-full font-semibold cursor-pointer ${
                  mode === 'RIBBON'
                    ? 'bg-[#B83A24] text-white'
                    : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`}
              >
                Ribbon
              </button>
              <button
                type="button"
                aria-pressed={mode === 'BARS'}
                onClick={() => onToggleMode('BARS')}
                className={`min-h-[44px] sm:min-h-[24px] px-2.5 rounded-full font-semibold cursor-pointer ${
                  mode === 'BARS'
                    ? 'bg-[#B83A24] text-white'
                    : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`}
              >
                Bars
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[#121413] dark:text-[#F6F3EC] font-semibold">
            <span className="w-3 h-[2.5px] bg-[#B83A24] inline-block" />
            Current
          </span>
          {series.peakPeriodGhost && (
            <button
              type="button"
              aria-pressed={showPeak}
              onClick={() => setShowPeak((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 rounded-full cursor-pointer min-h-[44px] sm:min-h-[24px] ${
                showPeak ? 'text-[#1E4D36] dark:text-[#86EFAC] font-semibold' : 'text-[#57544D] opacity-50'
              }`}
            >
              <span className="w-3 border-t-2 border-dashed border-[#1E4D36] dark:border-[#86EFAC] inline-block" />
              {series.peakPeriodGhost.label}
            </button>
          )}
          {series.priorYearGhost.length >= 2 && (
            <button
              type="button"
              aria-pressed={showPrior}
              onClick={() => setShowPrior((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 rounded-full cursor-pointer min-h-[44px] sm:min-h-[24px] ${
                showPrior ? 'text-[#57544D] dark:text-[#D6D1C7] font-semibold' : 'text-[#57544D] opacity-50'
              }`}
            >
              <span className="w-3 h-[1.5px] bg-[#8E887B] inline-block" />
              Prior Year
            </button>
          )}
          {goalLineMeters && (
            <button
              type="button"
              aria-pressed={showGoal}
              onClick={() => setShowGoal((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 rounded-full cursor-pointer min-h-[44px] sm:min-h-[24px] ${
                showGoal ? 'text-[#121413] dark:text-[#F6F3EC] font-semibold' : 'text-[#57544D] opacity-50'
              }`}
            >
              <span className="w-3 border-t border-dashed border-[#121413] dark:border-[#F6F3EC] inline-block" />
              Goal Pace
            </button>
          )}
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block select-none touch-none cursor-crosshair"
          role="img"
          aria-label={`Trailing ${series.windowDays}-day ${distanceUnit} momentum chart`}
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoverIdx(null)}
        >
          {ticks.map((t) => {
            const y = yOf(t * unitFactor);
            return (
              <g key={t}>
                <line
                  x1={pL}
                  y1={y}
                  x2={W - pR}
                  y2={y}
                  stroke="currentColor"
                  className="text-[#E2DDD1] dark:text-[#2C312E]"
                  strokeWidth={1}
                />
                <text
                  x={pL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
                >
                  {t.toLocaleString()}
                </text>
              </g>
            );
          })}
          <text
            x={pL - 8}
            y={pT - 9}
            textAnchor="end"
            fontSize="9"
            fontWeight="600"
            className="fill-[#57544D] dark:fill-[#A39E93]"
          >
            {isLoad ? 'TSS' : distanceUnit}/{series.windowDays}d
          </text>

          {!isLoad && showPeak && series.peakPeriodGhost && (
            <line
              x1={pL}
              y1={yOf(series.peakPeriodGhost.peakValueMeters)}
              x2={W - pR}
              y2={yOf(series.peakPeriodGhost.peakValueMeters)}
              stroke="#1E4D36"
              strokeWidth={1.1}
              strokeDasharray="4 4"
              opacity={0.72}
            />
          )}

          {showGoal && goalLineMeters && (
            <g>
              <line
                x1={pL}
                y1={yOf(goalLineMeters)}
                x2={W - pR}
                y2={yOf(goalLineMeters)}
                stroke="currentColor"
                className="text-[#121413] dark:text-[#F6F3EC]"
                strokeWidth={1.1}
                strokeDasharray="5 4"
                opacity={0.85}
              />
              <text
                x={W - pR}
                y={yOf(goalLineMeters) - 5}
                textAnchor="end"
                fontSize="9.5"
                fontWeight="700"
                className="fill-[#121413] dark:fill-[#F6F3EC]"
              >
                Goal {formatDistance(goalLineMeters, distanceUnit, 0)}
              </text>
            </g>
          )}

          <path d={areaPath} fill="#B83A24" opacity={0.1} />
          {priorPath && (
            <path d={priorPath} fill="none" stroke="#8E887B" strokeWidth={1.4} opacity={0.72} />
          )}
          <path d={linePath} fill="none" stroke="#B83A24" strokeWidth={2.4} strokeLinejoin="round" />

          {/* X-axis date labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const idx = Math.round(frac * (pts.length - 1));
            const label = pts[idx]?.date ? (series.windowDays === 365 ? pts[idx].date.slice(0, 4) : pts[idx].date.slice(5)) : '';
            return (
              <text
                key={frac}
                x={xOf(idx)}
                y={H - 7}
                textAnchor={frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}
                fontSize="10"
                className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
              >
                {label}
              </text>
            );
          })}

          {/* Universal Hover Crosshair + Datum Popover */}
          {activePoint && hoverIdx !== null && (() => {
            const cx = xOf(hoverIdx);
            const cy = yOf(valOf(activePoint));
            const boxW = 198;
            const boxH = 66;
            const bx = cx > W - pR - boxW - 14 ? cx - boxW - 10 : cx + 10;
            const by = Math.max(pT, Math.min(pT + ph - boxH, cy - 28));
            const deltaM = activePrior ? activePoint.valueMeters - activePrior.valueMeters : null;
            const deltaTss = activePrior ? activePoint.loadTss - activePrior.loadTss : null;
            return (
              <g data-testid="trailing-hover-tooltip">
                <line
                  x1={cx}
                  y1={pT}
                  x2={cx}
                  y2={pT + ph}
                  stroke="#121413"
                  strokeWidth={1.1}
                  strokeDasharray="3 3"
                  opacity={0.7}
                />
                <circle cx={cx} cy={cy} r={4.5} fill="#B83A24" stroke="#F6F3EC" strokeWidth={1.8} />
                <rect x={bx} y={by} width={boxW} height={boxH} rx={5} fill="#121413" />
                <rect x={bx} y={by} width={boxW} height={2.5} rx={1} fill="#D8FF2A" />
                <text x={bx + 10} y={by + 18} fontSize="10.5" fontWeight="700" fill="#F6F3EC" className="tabular-nums">
                  {activePoint.date} · {series.windowDays}d
                </text>
                <text x={bx + 10} y={by + 36} fontSize="11" fontWeight="700" fill="#D8FF2A" className="tabular-nums">
                  {isLoad
                    ? `${activePoint.loadTss.toLocaleString()} TSS · ${formatDistance(activePoint.valueMeters, distanceUnit, 1)}`
                    : `${formatDistance(activePoint.valueMeters, distanceUnit, 1)} · ${activePoint.loadTss} TSS`}
                </text>
                <text x={bx + 10} y={by + 53} fontSize="9.5" fill="#D6D1C7" className="tabular-nums">
                  {activePoint.hours.toFixed(1)} hrs
                  {isLoad && deltaTss !== null
                    ? ` · ${deltaTss >= 0 ? '+' : ''}${Math.round(deltaTss)} TSS vs prior`
                    : deltaM !== null
                      ? ` · ${deltaM >= 0 ? '+' : ''}${formatDistance(Math.abs(deltaM), distanceUnit, 1)} vs prior`
                      : ''}
                </text>
              </g>
            );
          })()}
        </svg>
      </div>
    </div>
  );
};
