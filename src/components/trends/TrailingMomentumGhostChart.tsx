import React, { useMemo, useState } from 'react';
import type { DistanceUnit, TrailingRibbonSeries, TrailingWindowDays } from '../../types';
import { formatDistance } from '../../utils/formatters';

export interface TrailingMomentumGhostChartProps {
  series: TrailingRibbonSeries;
  distanceUnit: DistanceUnit;
  metric?: 'DISTANCE' | 'LOAD';
  onToggleMode?: (mode: 'RIBBON' | 'BARS') => void;
  mode?: 'RIBBON' | 'BARS';
  onSelectWindowDays?: (days: TrailingWindowDays) => void;
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatAxisDate(iso: string, spanDays: number): string {
  if (!iso || iso.length < 10) return iso;
  const yr = iso.slice(0, 4);
  const mo = MONTH_ABBR[Math.max(0, Number(iso.slice(5, 7)) - 1)] || '';
  const day = Number(iso.slice(8, 10));
  if (spanDays <= 95) return `${mo} ${day}`;
  if (spanDays <= 450) return `${mo} ’${yr.slice(2)}`;
  return yr;
}

export const TrailingMomentumGhostChart: React.FC<TrailingMomentumGhostChartProps> = ({
  series,
  distanceUnit,
  metric = 'DISTANCE',
  onToggleMode,
  mode = 'RIBBON',
  onSelectWindowDays,
}) => {
  const [showPrior, setShowPrior] = useState(true);
  const [showPeak, setShowPeak] = useState(true);
  const [showGoal, setShowGoal] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverBarIdx, setHoverBarIdx] = useState<number | null>(null);

  const isLoad = metric === 'LOAD';
  const unitFactor = isLoad ? 1 : distanceUnit === 'km' ? 1000 : 1609.344;
  const pts = series.currentPoints;
  const bars = series.discreteBars || [];
  const valOf = (p: { valueMeters: number; loadTss: number }) => (isLoad ? p.loadTss : p.valueMeters);
  const barValOf = (b: { valueMeters: number; loadTss: number }) => (isLoad ? b.loadTss : b.valueMeters);
  const barPriorOf = (b: { priorMeters: number; priorLoadTss: number }) =>
    isLoad ? b.priorLoadTss : b.priorMeters;

  const hasPeakData = Boolean(
    series.peakPeriodGhost &&
      (isLoad ? series.peakPeriodGhost.peakLoadTss > 0 : series.peakPeriodGhost.peakValueMeters > 0)
  );
  const hasPriorData =
    mode === 'BARS'
      ? bars.some((b) => barPriorOf(b) > 0)
      : series.priorYearGhost.length >= 2 && series.priorYearGhost.some((p) => valOf(p) > 0);
  const goalLineMeters =
    !isLoad && mode === 'RIBBON' && series.goalAnnualMeters
      ? series.goalAnnualMeters * (series.windowDays / 365)
      : null;

  const bounds = useMemo(() => {
    if (mode === 'BARS') {
      let maxVal = isLoad ? 40 : 1000;
      for (const b of bars) {
        const v = barValOf(b);
        if (v > maxVal) maxVal = v;
        if (showPrior) {
          const pv = barPriorOf(b);
          if (pv > maxVal) maxVal = pv;
        }
      }
      const step = isLoad ? 10 : maxVal / unitFactor > 50 ? 10 : 5;
      return Math.max(step * unitFactor, Math.ceil((maxVal * 1.16) / unitFactor / step) * step * unitFactor);
    }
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
    if (showPeak && hasPeakData && series.peakPeriodGhost) {
      for (const p of series.peakPeriodGhost.points) {
        const v = valOf(p);
        if (v > maxVal) maxVal = v;
      }
      const pkCeiling = isLoad ? series.peakPeriodGhost.peakLoadTss : series.peakPeriodGhost.peakValueMeters;
      if (pkCeiling > maxVal) maxVal = pkCeiling;
    }
    if (showGoal && goalLineMeters) {
      maxVal = Math.max(maxVal, goalLineMeters);
    }
    const step = isLoad ? 25 : maxVal / unitFactor > 60 ? 10 : 5;
    return Math.max(step * unitFactor, Math.ceil((maxVal * 1.14) / unitFactor / step) * step * unitFactor);
  }, [pts, bars, series, showPrior, showPeak, showGoal, unitFactor, isLoad, mode, hasPeakData, goalLineMeters]);

  if (mode === 'RIBBON' && pts.length < 2) {
    return (
      <div className="py-6 text-xs text-[#57544D] dark:text-[#A39E93]">
        Add activities across multiple weeks to plot rolling {series.windowDays}-day momentum.
      </div>
    );
  }
  if (mode === 'BARS' && bars.length === 0) {
    return (
      <div className="py-6 text-xs text-[#57544D] dark:text-[#A39E93]">
        No sessions in this window to plot discrete bars.
      </div>
    );
  }

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  const W = isMobile ? 520 : 980;
  const H = isMobile ? 236 : 218;
  const pL = isMobile ? 48 : 56;
  const pR = isMobile ? 16 : 20;
  const pT = 26;
  const pB = 30;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const xOf = (idx: number, len = pts.length) => pL + (idx / Math.max(1, len - 1)) * pw;
  const yOf = (val: number) => pT + ph - Math.min(1, Math.max(0, val / bounds)) * ph;

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(valOf(p)).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${xOf(pts.length - 1).toFixed(1)},${(pT + ph).toFixed(1)} L${pL},${(pT + ph).toFixed(1)} Z`;

  const priorPath =
    showPrior && hasPriorData
      ? series.priorYearGhost
          .map(
            (p, i) =>
              `${i === 0 ? 'M' : 'L'}${xOf(i, series.priorYearGhost.length).toFixed(1)},${yOf(valOf(p)).toFixed(1)}`
          )
          .join(' ')
      : '';

  const peakPath =
    showPeak && hasPeakData && series.peakPeriodGhost && series.peakPeriodGhost.points.length >= 2
      ? series.peakPeriodGhost.points
          .map(
            (p, i) =>
              `${i === 0 ? 'M' : 'L'}${xOf(i, series.peakPeriodGhost!.points.length).toFixed(1)},${yOf(valOf(p)).toFixed(1)}`
          )
          .join(' ')
      : '';

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round((bounds * f) / unitFactor));

  const spanDays =
    pts.length >= 2
      ? Math.max(
          1,
          Math.round(
            (Date.parse(`${pts[pts.length - 1].date}T12:00:00Z`) -
              Date.parse(`${pts[0].date}T12:00:00Z`)) /
              86_400_000
          )
        )
      : 30;

  const xTicks = (() => {
    const out: Array<{ frac: number; label: string }> = [];
    const seen = new Set<string>();
    const fracs = isMobile ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
    for (const frac of fracs) {
      const idx = Math.round(frac * (pts.length - 1));
      const lbl = formatAxisDate(pts[idx]?.date || '', spanDays);
      if (!lbl || seen.has(lbl)) continue;
      seen.add(lbl);
      out.push({ frac, label: lbl });
    }
    return out;
  })();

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

  const activeBar = hoverBarIdx !== null && bars[hoverBarIdx] ? bars[hoverBarIdx] : null;

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(
      0,
      Math.min(1, (((e.clientX - rect.left) / Math.max(1, rect.width)) * W - pL) / pw)
    );
    if (mode === 'BARS') {
      setHoverBarIdx(Math.min(bars.length - 1, Math.floor(frac * bars.length)));
    } else {
      setHoverIdx(Math.round(frac * (pts.length - 1)));
    }
  };

  const windowChoices: TrailingWindowDays[] = [7, 30, 90, 365];

  return (
    <div data-testid="trailing-momentum-chart" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-[13.5px] font-extrabold tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
            {mode === 'BARS'
              ? `Discrete ${isLoad ? 'Load (TSS)' : distanceUnit === 'mi' ? 'Mileage' : 'Distance'} Bars`
              : `Trailing ${series.windowDays}-Day ${isLoad ? 'Load (TSS)' : distanceUnit === 'mi' ? 'Mileage' : 'Distance'}`}
          </h3>
          {onToggleMode && (
            <div
              role="group"
              aria-label="Chart display mode"
              className="inline-flex items-center p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-[11.5px]"
            >
              <button
                type="button"
                data-testid="trailing-mode-ribbon"
                aria-pressed={mode === 'RIBBON'}
                onClick={() => {
                  setHoverBarIdx(null);
                  onToggleMode('RIBBON');
                }}
                className={`min-h-[44px] sm:min-h-[26px] px-3 rounded-full font-semibold cursor-pointer ${
                  mode === 'RIBBON'
                    ? 'bg-[#B83A24] text-white'
                    : 'text-[#57544D] dark:text-[#D6D1C7] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                Ribbon
              </button>
              <button
                type="button"
                data-testid="trailing-mode-bars"
                aria-pressed={mode === 'BARS'}
                onClick={() => {
                  setHoverIdx(null);
                  onToggleMode('BARS');
                }}
                className={`min-h-[44px] sm:min-h-[26px] px-3 rounded-full font-semibold cursor-pointer ${
                  mode === 'BARS'
                    ? 'bg-[#B83A24] text-white'
                    : 'text-[#57544D] dark:text-[#D6D1C7] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                Bars
              </button>
            </div>
          )}

          {mode === 'RIBBON' && onSelectWindowDays && (
            <div
              role="group"
              aria-label="Rolling window days"
              className="inline-flex items-center gap-0.5 text-[11px]"
            >
              {windowChoices.map((d) => {
                const active = series.windowDays === d;
                return (
                  <button
                    key={d}
                    type="button"
                    data-testid={`trailing-window-${d}d`}
                    aria-pressed={active}
                    onClick={() => onSelectWindowDays(d)}
                    className={`min-h-[44px] sm:min-h-[24px] px-2.5 rounded-full font-mono font-semibold tabular-nums cursor-pointer ${
                      active
                        ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                        : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    {d}d
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[#121413] dark:text-[#F6F3EC] font-semibold">
            <span className="w-3 h-[2.5px] bg-[#B83A24] inline-block" />
            Current
          </span>
          {mode === 'RIBBON' && hasPeakData && series.peakPeriodGhost && (
            <button
              type="button"
              data-testid="trailing-toggle-peak"
              aria-pressed={showPeak}
              onClick={() => setShowPeak((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 rounded-full cursor-pointer min-h-[44px] sm:min-h-[24px] border ${
                showPeak
                  ? 'border-[#1E4D36]/40 dark:border-[#34D399]/50 text-[#1E4D36] dark:text-[#86EFAC] font-semibold'
                  : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93] line-through'
              }`}
            >
              <span className="w-3 border-t-2 border-dashed border-[#1E4D36] dark:border-[#34D399] inline-block" />
              {series.peakPeriodGhost.label}
            </button>
          )}
          {hasPriorData && (
            <button
              type="button"
              data-testid="trailing-toggle-prior"
              aria-pressed={showPrior}
              onClick={() => setShowPrior((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 rounded-full cursor-pointer min-h-[44px] sm:min-h-[24px] border ${
                showPrior
                  ? 'border-[#8E887B]/60 text-[#2C2A26] dark:text-[#F6F3EC] font-semibold'
                  : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93] line-through'
              }`}
            >
              <span className="w-3 h-[2px] bg-[#57544D] dark:bg-[#A39E93] inline-block" />
              Prior Year
            </button>
          )}
          {goalLineMeters && (
            <button
              type="button"
              data-testid="trailing-toggle-goal"
              aria-pressed={showGoal}
              onClick={() => setShowGoal((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 rounded-full cursor-pointer min-h-[44px] sm:min-h-[24px] border ${
                showGoal
                  ? 'border-[#121413]/40 dark:border-[#F6F3EC]/40 text-[#121413] dark:text-[#F6F3EC] font-semibold'
                  : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93] line-through'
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
          data-chart-mode={mode}
          className="w-full h-auto min-h-[195px] sm:min-h-0 block select-none touch-pan-y cursor-crosshair"
          role="img"
          aria-label={`${mode === 'BARS' ? 'Discrete' : `Trailing ${series.windowDays}-day`} ${distanceUnit} momentum chart`}
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => {
            setHoverIdx(null);
            setHoverBarIdx(null);
          }}
        >
          <defs>
            <linearGradient id="mr-clay-area-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#B83A24" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#B83A24" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="mr-clay-bar-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D64E35" />
              <stop offset="100%" stopColor="#B83A24" />
            </linearGradient>
          </defs>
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
                  strokeDasharray="2 4"
                  opacity={0.65}
                />
                <text
                  x={pL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
                >
                  {t.toLocaleString()}
                </text>
              </g>
            );
          })}
          <text
            x={pL - 8}
            y={pT - 10}
            textAnchor="end"
            fontSize="11"
            fontWeight="600"
            className="fill-[#57544D] dark:fill-[#A39E93]"
          >
            {mode === 'BARS' ? (isLoad ? 'TSS' : distanceUnit) : isLoad ? `TSS/${series.windowDays}d` : `${distanceUnit}/${series.windowDays}d`}
          </text>

          {mode === 'BARS' ? (
            <g data-testid="trailing-bars-layer">
              {bars.map((b, i) => {
                const slotW = pw / bars.length;
                const bw = Math.max(4, Math.min(44, slotW - 4));
                const bx = pL + i * slotW + (slotW - bw) / 2;
                const curV = barValOf(b);
                const bh = Math.max(curV > 0 ? 3 : 0, (curV / bounds) * ph);
                const by = pT + ph - bh;
                const prV = barPriorOf(b);
                const py = yOf(prV);
                const isHov = hoverBarIdx === i;
                const showLbl =
                  bars.length <= (isMobile ? 6 : 12) ||
                  i % Math.ceil(bars.length / (isMobile ? 5 : 10)) === 0 ||
                  i === bars.length - 1;
                return (
                  <g key={`${b.startIso}-${i}`}>
                    <rect
                      x={pL + i * slotW}
                      y={pT}
                      width={slotW}
                      height={ph}
                      fill="transparent"
                    />
                    <rect
                      data-testid={`trailing-bar-${i}`}
                      x={bx}
                      y={by}
                      width={bw}
                      height={bh}
                      rx={5}
                      fill={isHov ? '#9E2E1A' : 'url(#mr-clay-bar-grad)'}
                      opacity={hoverBarIdx === null || isHov ? 0.96 : 0.45}
                    />
                    {showPrior && prV > 0 && (
                      <line
                        x1={bx - 1}
                        y1={py}
                        x2={bx + bw + 1}
                        y2={py}
                        className="stroke-[#57544D] dark:stroke-[#D6D1C7]"
                        strokeWidth={2}
                      />
                    )}
                    {showLbl && (
                      <text
                        x={bx + bw / 2}
                        y={H - 8}
                        textAnchor="middle"
                        fontSize="11"
                        className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
                      >
                        {b.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {activeBar && hoverBarIdx !== null && (() => {
                const slotW = pw / bars.length;
                const cx = pL + (hoverBarIdx + 0.5) * slotW;
                const boxW = 208;
                const boxH = 68;
                const bx = cx > W - pR - boxW - 14 ? cx - boxW - 10 : cx + 10;
                const by = pT + 8;
                const prVal = barPriorOf(activeBar);
                return (
                  <g data-testid="trailing-hover-tooltip">
                    <rect x={bx} y={by} width={boxW} height={boxH} rx={5} fill="#121413" />
                    <rect x={bx} y={by} width={boxW} height={2.5} rx={1} fill="#D8FF2A" />
                    <text x={bx + 10} y={by + 19} fontSize="11" fontWeight="700" fill="#F6F3EC" className="tabular-nums">
                      {activeBar.startIso === activeBar.endIso
                        ? activeBar.startIso
                        : `${activeBar.startIso.slice(5)} – ${activeBar.endIso.slice(5)}`}
                    </text>
                    <text x={bx + 10} y={by + 37} fontSize="11.5" fontWeight="700" fill="#D8FF2A" className="tabular-nums">
                      {isLoad
                        ? `${activeBar.loadTss.toLocaleString()} TSS · ${formatDistance(activeBar.valueMeters, distanceUnit, 1)}`
                        : `${formatDistance(activeBar.valueMeters, distanceUnit, 1)} · ${activeBar.loadTss} TSS`}
                    </text>
                    <text x={bx + 10} y={by + 55} fontSize="10.5" fill="#D6D1C7" className="tabular-nums">
                      {activeBar.sessionCount} session{activeBar.sessionCount === 1 ? '' : 's'}
                      {showPrior && prVal > 0
                        ? ` · Prior ${isLoad ? `${prVal} TSS` : formatDistance(prVal, distanceUnit, 1)}`
                        : ''}
                    </text>
                  </g>
                );
              })()}
            </g>
          ) : (
            <g data-testid="trailing-ribbon-layer">
              {showPeak && hasPeakData && series.peakPeriodGhost && (
                <g>
                  <line
                    x1={pL}
                    y1={yOf(isLoad ? series.peakPeriodGhost.peakLoadTss : series.peakPeriodGhost.peakValueMeters)}
                    x2={W - pR}
                    y2={yOf(isLoad ? series.peakPeriodGhost.peakLoadTss : series.peakPeriodGhost.peakValueMeters)}
                    className="stroke-[#1E4D36] dark:stroke-[#34D399]"
                    strokeWidth={1.1}
                    strokeDasharray="4 4"
                    opacity={0.78}
                  />
                  {peakPath && (
                    <path
                      d={peakPath}
                      fill="none"
                      className="stroke-[#1E4D36] dark:stroke-[#34D399]"
                      strokeWidth={1.4}
                      strokeDasharray="5 4"
                      opacity={0.65}
                    />
                  )}
                </g>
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
                    y={Math.max(pT + 12, yOf(goalLineMeters) - 5)}
                    textAnchor="end"
                    fontSize="11"
                    fontWeight="700"
                    className="fill-[#121413] dark:fill-[#F6F3EC]"
                  >
                    Goal {formatDistance(goalLineMeters, distanceUnit, 0)}
                  </text>
                </g>
              )}

              <path d={areaPath} fill="url(#mr-clay-area-grad)" />
              {priorPath && (
                <path
                  d={priorPath}
                  fill="none"
                  className="stroke-[#57544D] dark:stroke-[#A39E93]"
                  strokeWidth={1.5}
                  opacity={0.72}
                />
              )}
              <path d={linePath} fill="none" stroke="#B83A24" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              {pts.length > 0 && (() => {
                const lastX = xOf(pts.length - 1);
                const lastY = yOf(valOf(pts[pts.length - 1]));
                return (
                  <g pointerEvents="none">
                    <circle cx={lastX} cy={lastY} r={8} fill="#B83A24" opacity={0.18} />
                    <circle cx={lastX} cy={lastY} r={4} fill="#B83A24" stroke="#F6F3EC" strokeWidth={1.8} />
                  </g>
                );
              })()}

              {xTicks.map((tk) => {
                const idx = Math.round(tk.frac * (pts.length - 1));
                return (
                  <text
                    key={`${tk.frac}-${tk.label}`}
                    x={xOf(idx)}
                    y={H - 8}
                    textAnchor={tk.frac === 0 ? 'start' : tk.frac === 1 ? 'end' : 'middle'}
                    fontSize="11"
                    className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
                  >
                    {tk.label}
                  </text>
                );
              })}

              {activePoint && hoverIdx !== null && (() => {
                const cx = xOf(hoverIdx);
                const cy = yOf(valOf(activePoint));
                const boxW = 208;
                const boxH = 68;
                const bx = cx > W - pR - boxW - 14 ? cx - boxW - 10 : cx + 10;
                const by = Math.max(pT, Math.min(pT + ph - boxH, cy - 30));
                const deltaM = activePrior ? activePoint.valueMeters - activePrior.valueMeters : null;
                const deltaTss = activePrior ? activePoint.loadTss - activePrior.loadTss : null;
                return (
                  <g data-testid="trailing-hover-tooltip">
                    <line
                      x1={cx}
                      y1={pT}
                      x2={cx}
                      y2={pT + ph}
                      className="stroke-[#121413] dark:stroke-[#F6F3EC]"
                      strokeWidth={1.1}
                      strokeDasharray="3 3"
                      opacity={0.7}
                    />
                    <circle cx={cx} cy={cy} r={4.5} fill="#B83A24" stroke="#F6F3EC" strokeWidth={1.8} />
                    <rect x={bx} y={by} width={boxW} height={boxH} rx={5} fill="#121413" />
                    <rect x={bx} y={by} width={boxW} height={2.5} rx={1} fill="#D8FF2A" />
                    <text x={bx + 10} y={by + 19} fontSize="11" fontWeight="700" fill="#F6F3EC" className="tabular-nums">
                      {activePoint.date} · {series.windowDays}d
                    </text>
                    <text x={bx + 10} y={by + 37} fontSize="11.5" fontWeight="700" fill="#D8FF2A" className="tabular-nums">
                      {isLoad
                        ? `${activePoint.loadTss.toLocaleString()} TSS · ${formatDistance(activePoint.valueMeters, distanceUnit, 1)}`
                        : `${formatDistance(activePoint.valueMeters, distanceUnit, 1)} · ${activePoint.loadTss} TSS`}
                    </text>
                    <text x={bx + 10} y={by + 55} fontSize="10.5" fill="#D6D1C7" className="tabular-nums">
                      {activePoint.hours.toFixed(1)} hrs
                      {showPrior && isLoad && deltaTss !== null
                        ? ` · ${deltaTss >= 0 ? '+' : ''}${Math.round(deltaTss)} TSS vs prior`
                        : showPrior && deltaM !== null
                          ? ` · ${deltaM >= 0 ? '+' : ''}${formatDistance(Math.abs(deltaM), distanceUnit, 1)} vs prior`
                          : ''}
                    </text>
                  </g>
                );
              })()}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};
