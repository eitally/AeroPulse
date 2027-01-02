import React, { useMemo, useState } from 'react';
import type { DistanceUnit } from '../../../types';
import type { BentoSportFilter, TodayBentoSnapshot } from '../../../physiology/todayBentoEngine';

type WeekMetricKey = 'distance' | 'time' | 'load';

export interface TodayBentoThisWeekTileProps {
  thisWeek: TodayBentoSnapshot['thisWeek'];
  distanceUnit: DistanceUnit;
  sportFilter: BentoSportFilter;
  availableSports: TodayBentoSnapshot['availableSports'];
  onChangeSportFilter: (sport: BentoSportFilter) => void;
  compact?: boolean;
  showSportSelector?: boolean;
  onOpenProgress?: () => void;
}

const MILE_M = 1609.344;
const KM_M = 1000;

export const TodayBentoThisWeekTile: React.FC<TodayBentoThisWeekTileProps> = ({
  thisWeek,
  distanceUnit,
  sportFilter,
  availableSports,
  onChangeSportFilter,
  compact = false,
  showSportSelector = false,
  onOpenProgress,
}) => {
  const [metric, setMetric] = useState<WeekMetricKey>('distance');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const cycleSport = () => {
    const idx = availableSports.findIndex((s) => s.id === sportFilter);
    const next = availableSports[(idx + 1) % availableSports.length];
    if (next) onChangeSportFilter(next.id);
  };

  const activeSportLabel =
    availableSports.find((s) => s.id === sportFilter)?.label || 'All Sports';

  const series = useMemo(() => {
    const toVal = (w: (typeof thisWeek.past12Weeks)[number]) => {
      if (metric === 'time') return w.timeSecs / 3600;
      if (metric === 'load') return w.loadTss;
      return distanceUnit === 'mi' ? w.distanceMeters / MILE_M : w.distanceMeters / KM_M;
    };
    const vals = thisWeek.past12Weeks.map(toVal);
    const projVal =
      metric === 'time'
        ? thisWeek.projectedNextWeek.timeSecs / 3600
        : metric === 'load'
          ? thisWeek.projectedNextWeek.loadTss
          : distanceUnit === 'mi'
            ? thisWeek.projectedNextWeek.distanceMeters / MILE_M
            : thisWeek.projectedNextWeek.distanceMeters / KM_M;

    const maxRaw = Math.max(...vals, projVal, metric === 'time' ? 2 : metric === 'load' ? 120 : 10);
    const niceStep = metric === 'time' ? 1 : metric === 'load' ? 50 : 10;
    const maxY = Math.ceil((maxRaw * 1.16) / niceStep) * niceStep;
    return { vals, projVal, maxY, hasProjection: projVal > 0 };
  }, [thisWeek, metric, distanceUnit]);

  const formatMetricVal = (v: number): string => {
    if (metric === 'time') {
      const totalMins = Math.round(v * 60);
      const h = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
    }
    if (metric === 'load') return `${Math.round(v)} TSS`;
    return `${v.toFixed(v >= 100 ? 0 : 1)} ${distanceUnit}`;
  };

  const formatAxisTick = (v: number): string => {
    if (metric === 'time') return `${Math.round(v)}h`;
    if (metric === 'load') return `${Math.round(v)}`;
    return `${Math.round(v)} ${distanceUnit}`;
  };

  // Pure SVG geometry
  const W = compact ? 320 : 360;
  const H = compact ? 88 : 92;
  const pL = 6;
  const pR = compact ? 10 : 40;
  const pT = 10;
  const pB = 20;
  const plotW = W - pL - pR;
  const plotH = H - pT - pB;
  const n = thisWeek.past12Weeks.length;
  const totalSlots = series.hasProjection ? n : Math.max(1, n - 1);

  const xAt = (i: number) => pL + (i / Math.max(1, totalSlots)) * plotW;
  const yAt = (v: number) => pT + plotH - (Math.max(0, v) / Math.max(1, series.maxY)) * plotH;

  const linePath = series.vals
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${xAt(n - 1).toFixed(1)},${(pT + plotH).toFixed(1)} L${pL},${(pT + plotH).toFixed(1)} Z`;
  const lastX = xAt(n - 1);
  const lastY = yAt(series.vals[n - 1] ?? 0);
  const projX = xAt(n);
  const projY = yAt(series.projVal);

  const gradId = compact ? 'bento-wk-grad-sm' : 'bento-wk-grad-lg';
  const hoveredWeek = hoverIdx !== null ? thisWeek.past12Weeks[hoverIdx] : null;
  const hoveredVal = hoverIdx !== null ? series.vals[hoverIdx] : null;

  const monthTicks = useMemo(() => {
    const out: Array<{ x: number; label: string }> = [];
    let lastLabel = '';
    thisWeek.past12Weeks.forEach((w, i) => {
      if (w.monthLabel !== lastLabel && (i === 0 || i - (out[out.length - 1] ? -1 : 0) >= 0)) {
        if (out.length === 0 || xAt(i) - out[out.length - 1].x > 52) {
          out.push({ x: xAt(i), label: w.monthLabel });
          lastLabel = w.monthLabel;
        }
      }
    });
    return out;
  }, [thisWeek.past12Weeks, totalSlots]);

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const frac = Math.max(0, Math.min(1, (px - pL) / Math.max(1, plotW)));
    const idx = Math.max(0, Math.min(n - 1, Math.round(frac * totalSlots)));
    setHoverIdx(idx);
  };

  return (
    <article
      data-testid={compact ? 'today-bento-this-week-desktop' : 'today-bento-this-week-mobile'}
      className={`rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] ${
        compact ? 'p-3.5 sm:p-4 gap-2.5' : 'p-3 gap-1.5'
      } flex flex-col justify-between min-w-0`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <h3 className="font-sans text-[13.5px] font-semibold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
            {compact ? 'This Week Volume' : 'This week'}
          </h3>
          {hoveredWeek && hoveredVal !== null && (
            <span className="text-[11px] font-mono tabular-nums text-[#B83A24] dark:text-[#F07A65] truncate">
              {hoveredWeek.weekStartIso.slice(5)} · {formatMetricVal(hoveredVal)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showSportSelector && availableSports.length > 1 && (
            <button
              type="button"
              data-testid="bento-sport-filter-btn"
              onClick={cycleSport}
              aria-label={`Filter sport: ${activeSportLabel}. Click to switch.`}
              className="min-h-[30px] px-2.5 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] border border-[#DDD8CC] dark:border-[#343A37] text-[11px] font-semibold text-[#121413] dark:text-[#F6F3EC] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>{activeSportLabel}</span>
              <span aria-hidden="true" className="text-[9px] opacity-75">▾</span>
            </button>
          )}
          {onOpenProgress && (
            <button
              type="button"
              onClick={onOpenProgress}
              aria-label="Open Progress view"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer text-sm leading-none shrink-0"
            >
              ›
            </button>
          )}
        </div>
      </div>

      {/* Headline Telemetry */}
      {compact ? (
        <div className="space-y-1">
          <div className="text-[10.5px] font-medium text-[#57544D] dark:text-[#A39E93]">
            Past 12 Weeks
          </div>
          <div className="font-mono text-[13px] font-bold tabular-nums text-[#121413] dark:text-[#F6F3EC] flex flex-wrap items-baseline gap-x-1.5">
            <span>{thisWeek.distanceLabel}</span>
            <span className="opacity-45">·</span>
            <span>{thisWeek.timeLabel}</span>
            <span className="opacity-45">·</span>
            <span className="text-[#57544D] dark:text-[#A39E93] font-medium">+{thisWeek.elevLabel}</span>
          </div>
        </div>
      ) : (
        <div className="flex items-end justify-between gap-2 flex-nowrap">
          <div className="grid grid-cols-3 gap-x-2.5 tabular-nums min-w-0">
            <div>
              <div className="text-[10px] font-medium text-[#57544D] dark:text-[#A39E93]">Time</div>
              <div className="font-display text-[15px] font-bold text-[#121413] dark:text-[#F6F3EC] leading-tight whitespace-nowrap">
                {thisWeek.timeLabel}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-[#57544D] dark:text-[#A39E93]">Distance</div>
              <div className="font-display text-[15px] font-bold text-[#121413] dark:text-[#F6F3EC] leading-tight whitespace-nowrap">
                {thisWeek.distanceLabel}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-[#57544D] dark:text-[#A39E93]">Load</div>
              <div className="font-display text-[15px] font-bold text-[#121413] dark:text-[#F6F3EC] leading-tight whitespace-nowrap">
                {thisWeek.loadTss} <span className="text-[10px] font-mono font-medium opacity-70">TSS</span>
              </div>
            </div>
          </div>

          <div className="inline-flex items-center gap-0.5 rounded-full bg-[#EDE9DF] dark:bg-[#222624] p-0.5 shrink-0">
            {([
              ['time', 'Time'],
              ['distance', 'Dist'],
              ['load', 'Load'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={metric === key}
                onClick={() => setMetric(key)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  metric === key
                    ? 'bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413]'
                    : 'text-[#57544D] dark:text-[#A39E93]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Luminous 12-Week Area Sparkline + Dotted Next-Week Plan */}
      <div className="relative">
        {!compact && (
          <div className="text-[10.5px] font-medium text-[#57544D] dark:text-[#A39E93] mb-0.5">
            Past 12 weeks{series.hasProjection ? ' · dashed = next wk planned' : ''}
          </div>
        )}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block touch-pan-y select-none"
          role="img"
          aria-label="Past 12 weeks training volume trend"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D65A3F" stopOpacity="0.40" />
              <stop offset="100%" stopColor="#D65A3F" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal reference lines */}
          {[0, 0.5, 1].map((frac) => {
            const y = pT + plotH * (1 - frac);
            return (
              <g key={frac}>
                <line
                  x1={pL}
                  y1={y}
                  x2={pL + plotW}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={frac === 0 ? 0.14 : 0.08}
                  strokeWidth="1"
                />
                {!compact && (
                  <text
                    x={pL + plotW + 5}
                    y={y + 3.5}
                    fill="currentColor"
                    opacity="0.55"
                    fontSize="9.5"
                    fontFamily="ui-monospace, monospace"
                  >
                    {frac === 0 ? '0' : formatAxisTick(series.maxY * frac)}
                  </text>
                )}
              </g>
            );
          })}

          <path d={areaPath} fill={`url(#${gradId})`} />
          <path
            d={linePath}
            fill="none"
            stroke="#C9452C"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Dotted planned continuation */}
          {series.hasProjection && (
            <line
              x1={lastX}
              y1={lastY}
              x2={projX}
              y2={projY}
              stroke="#C9452C"
              strokeWidth="1.5"
              strokeDasharray="3 3"
              opacity="0.65"
            />
          )}

          {/* Hollow historical nodes */}
          {series.vals.map((v, i) => {
            if (i === n - 1) return null;
            const isHover = hoverIdx === i;
            return (
              <circle
                key={i}
                cx={xAt(i)}
                cy={yAt(v)}
                r={isHover ? 4 : compact ? 1.8 : 2.6}
                fill={isHover ? '#D65A3F' : '#1A1D1B'}
                className={isHover ? '' : 'fill-[#FDFCF9] dark:fill-[#1A1D1B]'}
                stroke="#C9452C"
                strokeWidth={isHover ? 2 : 1.5}
              />
            );
          })}

          {/* Glowing current-week endpoint */}
          <circle cx={lastX} cy={lastY} r="7.5" fill="#D65A3F" opacity="0.22" />
          <circle cx={lastX} cy={lastY} r="3.6" fill="#F07A65" stroke="#FDFCF9" strokeWidth="1.4" />

          {/* Planned next-week faint dot */}
          {series.hasProjection && (
            <circle cx={projX} cy={projY} r="2.2" fill="#F07A65" opacity="0.6" />
          )}

          {/* Active hover vertical crosshair */}
          {hoverIdx !== null && (
            <line
              x1={xAt(hoverIdx)}
              y1={pT}
              x2={xAt(hoverIdx)}
              y2={pT + plotH}
              stroke="#D65A3F"
              strokeWidth="1"
              strokeDasharray="2 2"
              opacity="0.7"
            />
          )}

          {/* Month ticks */}
          {!compact &&
            monthTicks.map((t) => (
              <text
                key={`${t.label}-${t.x}`}
                x={t.x}
                y={H - 4}
                fill="currentColor"
                opacity="0.52"
                fontSize="9.5"
                fontFamily="ui-monospace, monospace"
              >
                {t.label}
              </text>
            ))}
        </svg>
      </div>
    </article>
  );
};
