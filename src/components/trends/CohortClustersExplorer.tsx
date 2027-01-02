import React, { useMemo, useState } from 'react';
import type {
  CohortClusterColorMode,
  CohortClusterDimension,
  CohortClusterDot,
  DistanceUnit,
  UnifiedActivity,
} from '../../types';
import { computeActivityCohortClusters } from '../../physiology/retrospectiveCohortsEngine';
import { formatDistance, formatPace } from '../../utils/formatters';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';

export interface CohortClustersExplorerProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  onSelectActivity?: (activityId: string) => void;
}

const DIMENSIONS: Array<{ id: CohortClusterDimension; label: string }> = [
  { id: 'YEAR', label: 'Year' },
  { id: 'SEASON', label: 'Season' },
  { id: 'TIME_OF_DAY', label: 'Time of Day' },
  { id: 'TEMP_BAND', label: 'Temp Band' },
  { id: 'SURFACE', label: 'Surface' },
  { id: 'DISTANCE_TIER', label: 'Distance' },
  { id: 'GEAR', label: 'Shoe' },
];

function dotColor(dot: CohortClusterDot, colorMode: CohortClusterColorMode, minVal: number, maxVal: number): string {
  const span = Math.max(0.01, maxVal - minVal);
  const f = (dot.metricValue - minVal) / span;
  if (colorMode === 'EF') {
    if (dot.metricValue >= 1.5) return '#065F46';
    if (dot.metricValue >= 1.4) return '#10A876';
    if (dot.metricValue >= 1.3) return '#D97706';
    return '#B83A24';
  }
  if (colorMode === 'GAP') {
    return f < 0.3 ? '#065F46' : f < 0.55 ? '#10A876' : f < 0.8 ? '#D97706' : '#B83A24';
  }
  return f > 0.7 ? '#1E4D36' : f > 0.4 ? '#0D9488' : '#8E887B';
}

export const CohortClustersExplorer: React.FC<CohortClustersExplorerProps> = ({
  activities,
  distanceUnit,
  onSelectActivity,
}) => {
  const isMobile = useIsMobileViewport(768);
  const [groupBy, setGroupBy] = useState<CohortClusterDimension>('SEASON');
  const [colorBy, setColorBy] = useState<CohortClusterColorMode>('EF');
  const [yearFilter, setYearFilter] = useState<number | 'ALL'>('ALL');
  const [steadyAerobicOnly, setSteadyAerobicOnly] = useState<boolean>(false);
  const [hovDot, setHovDot] = useState<{ dot: CohortClusterDot; x: number; y: number; W: number; H: number } | null>(null);
  const [selectedDot, setSelectedDot] = useState<CohortClusterDot | null>(null);

  const availableYears = useMemo(() => {
    const yrs = new Set<number>();
    for (const a of activities) {
      if (a.sportCategory !== 'Running') continue;
      const y = Number((a.startDateLocal || '').slice(0, 4));
      if (Number.isFinite(y) && y >= 2005 && y <= 2100) yrs.add(y);
    }
    return Array.from(yrs).sort((a, b) => b - a);
  }, [activities]);

  const sampleStratifiedDots = (dots: CohortClusterDot[], cap = 120): CohortClusterDot[] => {
    if (dots.length <= cap) return dots;
    const sorted = [...dots].sort((a, b) => a.metricValue - b.metricValue);
    const step = (sorted.length - 1) / (cap - 1);
    return Array.from({ length: cap }, (_, i) => sorted[Math.round(i * step)]);
  };

  const result = useMemo(
    () =>
      computeActivityCohortClusters(activities, {
        groupBy,
        colorBy,
        distanceUnit,
        yearFilter,
        steadyAerobicOnly,
      }),
    [activities, groupBy, colorBy, distanceUnit, yearFilter, steadyAerobicOnly]
  );

  // Clamp Y-axis to P5–P95 when >= 10 dots exist so outliers never flatten real 4–8% EF differences.
  const allVals = result.buckets
    .flatMap((b) => b.dots.map((d) => d.metricValue))
    .sort((a, b) => a - b);
  const p5 = allVals.length >= 10 ? allVals[Math.floor(allVals.length * 0.05)] : allVals[0] ?? 1;
  const p95 = allVals.length >= 10 ? allVals[Math.min(allVals.length - 1, Math.floor(allVals.length * 0.95))] : allVals[allVals.length - 1] ?? 2;
  const minV = allVals.length ? p5 : 1;
  const maxV = allVals.length ? p95 : 2;
  const spanV = Math.max(colorBy === 'EF' ? 0.06 : 1, maxV - minV);
  const padMin = minV - spanV * 0.1;
  const padMax = maxV + spanV * 0.12;

  const W = 980;
  const H = 266;
  const pL = 86;
  const pR = 20;
  const pT = 34;
  const pB = 62;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const yOf = (val: number) => {
    const f = Math.max(0, Math.min(1, (val - padMin) / Math.max(0.01, padMax - padMin)));
    return colorBy === 'GAP' ? pT + f * ph : pT + ph - f * ph; // faster/higher on top
  };

  return (
    <section
      data-testid="cohort-clusters-explorer"
      className="py-4 border-b border-[#CFC9BC] dark:border-[#2C312E] space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <strong className="text-[13.5px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
            <span className="md:hidden">Compare by</span>
            <span className="hidden md:inline">Cohort Clusters</span>
          </strong>
          <div className="inline-flex flex-wrap items-center gap-2.5 text-[11.5px]">
            {DIMENSIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                data-testid={`cohort-group-${d.id.toLowerCase()}`}
                aria-pressed={groupBy === d.id}
                onClick={() => {
                  setGroupBy(d.id);
                  if (d.id === 'YEAR' && yearFilter !== 'ALL') {
                    setYearFilter('ALL');
                  }
                }}
                className={`min-h-[44px] sm:min-h-[24px] px-2.5 rounded-full font-semibold cursor-pointer ${
                  groupBy === d.id
                    ? 'bg-[#B83A24] text-white'
                    : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableYears.length > 0 && (
            <select
              aria-label="Filter cohorts by year"
              data-testid="cohort-year-filter"
              value={yearFilter === 'ALL' ? 'ALL' : String(yearFilter)}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === 'ALL') {
                  setYearFilter('ALL');
                } else {
                  setYearFilter(Number(raw));
                  if (groupBy === 'YEAR') setGroupBy('SEASON');
                }
              }}
              className="min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-[11px] font-mono font-bold text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
            >
              <option value="ALL">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            data-testid="cohort-steady-toggle"
            aria-pressed={steadyAerobicOnly}
            onClick={() => setSteadyAerobicOnly((v) => !v)}
            className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full border text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
              steadyAerobicOnly
                ? 'border-[#1E4D36] bg-[#1E4D36] text-white'
                : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
            }`}
          >
            Steady ≥20m
          </button>
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-[#57544D] dark:text-[#A39E93]">
            <span className="md:hidden">Metric:</span>
            <span className="hidden md:inline">Y-Axis:</span>
          </span>
          <div className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-[11px]">
            {(['EF', 'GAP', 'RECENCY'] as const).map((cm) => (
              <button
                key={cm}
                type="button"
                aria-pressed={colorBy === cm}
                onClick={() => setColorBy(cm)}
                className={`min-h-[44px] sm:min-h-[24px] px-3 rounded-full font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  colorBy === cm
                    ? 'bg-[#1E4D36] text-white'
                    : 'text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                {cm === 'GAP' ? (
                  <>
                    <span className="md:hidden">Pace</span>
                    <span className="hidden md:inline">GAP</span>
                  </>
                ) : cm === 'EF' ? (
                  <>
                    <span className="md:hidden">Efficiency</span>
                    <span className="hidden md:inline">HR Efficiency</span>
                  </>
                ) : (
                  <>
                    <span className="md:hidden">Recent</span>
                    <span className="hidden md:inline">Recency</span>
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="hidden md:flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[#57544D] dark:text-[#A39E93]">
        <span>
          <strong className="text-[#121413] dark:text-[#F6F3EC]">Y-axis:</strong>{' '}
          {colorBy === 'EF'
            ? 'GAP-adjusted Aerobic Efficiency (GAP speed ÷ HR, P5–P95 range)'
            : colorBy === 'GAP'
              ? `Grade-Adjusted Pace (min/${distanceUnit}, faster is higher, P5–P95)`
              : 'Year (newer is higher)'}
        </span>
        {colorBy === 'EF' && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#065F46] inline-block" />≥1.50
            <span className="w-2 h-2 rounded-full bg-[#10A876] inline-block" />1.40
            <span className="w-2 h-2 rounded-full bg-[#D97706] inline-block" />1.30
            <span className="w-2 h-2 rounded-full bg-[#B83A24] inline-block" />&lt;1.30
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-[2.5px] bg-[#121413] dark:bg-[#F6F3EC] inline-block" />
          Column median
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-[#1E4D36]/20 border border-[#1E4D36]/40 inline-block" />
          Best cohort
        </span>
      </div>

      {result.buckets.length === 0 ? (
        <div className="py-6 text-xs text-[#57544D] dark:text-[#A39E93]">
          No eligible running sessions with {colorBy === 'EF' ? 'heart rate telemetry' : 'pace data'} for this grouping.
        </div>
      ) : (
        <div className="relative overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full min-w-[600px] h-auto block select-none"
            role="img"
            aria-label={`Cohort clusters grouped by ${groupBy}`}
            onMouseLeave={() => setHovDot(null)}
          >
            <text
              x={pL - 10}
              y={18}
              textAnchor="end"
              fontSize="19"
              fontWeight="700"
              className="fill-[#121413] dark:fill-[#F6F3EC] font-mono"
            >
              {colorBy === 'EF' ? (isMobile ? 'Eff. ↑' : 'EF ↑') : colorBy === 'GAP' ? `/${distanceUnit} ↑` : 'Year ↑'}
            </text>
            {[0, 0.33, 0.66, 1].map((f) => {
              const v = padMin + f * (padMax - padMin);
              const y = yOf(v);
              const label =
                colorBy === 'GAP'
                  ? formatPace(distanceUnit === 'km' ? v : v / 1.609344, distanceUnit).replace(`/${distanceUnit}`, '')
                  : colorBy === 'EF'
                    ? v.toFixed(2)
                    : String(Math.round(v));
              return (
                <g key={f}>
                  <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="currentColor" className="text-[#E2DDD1] dark:text-[#2C312E]" />
                  <text x={pL - 10} y={y + 6} textAnchor="end" fontSize="19" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                    {label}
                  </text>
                </g>
              );
            })}

            {result.buckets.map((b, bi) => {
              const lw = pw / result.buckets.length;
              const lx = pL + bi * lw;
              const cx = lx + lw / 2;
              const my = yOf(b.medianMetric);
              const medText =
                colorBy === 'GAP'
                  ? formatPace(distanceUnit === 'km' ? b.medianMetric : b.medianMetric / 1.609344, distanceUnit).replace(`/${distanceUnit}`, '')
                  : colorBy === 'EF'
                    ? b.medianMetric.toFixed(2)
                    : String(Math.round(b.medianMetric));
              return (
                <g key={b.key}>
                  {b.isPeak && (
                    <rect x={lx + 4} y={pT} width={lw - 8} height={ph} fill="#1E4D36" opacity={0.06} />
                  )}
                  {bi > 0 && (
                    <line x1={lx} y1={pT} x2={lx} y2={pT + ph} className="stroke-[#CFC9BC] dark:stroke-[#2C312E]" strokeDasharray="3 3" />
                  )}
                  {sampleStratifiedDots(b.dots, 120).map((dot) => {
                    const dx = cx + dot.jitterFrac * Math.min(lw * 0.65, 180);
                    const dy = Math.max(pT + 6, Math.min(pT + ph - 6, yOf(dot.metricValue)));
                    const r = Math.max(2.6, Math.min(7.5, 2.5 + Math.sqrt(dot.distanceMeters / 1609.344) * 1.1));
                    const fill = dotColor(dot, colorBy, minV, maxV);
                    const activeDot =
                      hovDot?.dot.activityId === dot.activityId ||
                      selectedDot?.activityId === dot.activityId;
                    return (
                      <circle
                        key={dot.activityId}
                        tabIndex={0}
                        role="button"
                        aria-label={`${dot.name}, ${dot.date}, ${formatDistance(dot.distanceMeters, distanceUnit, 1)}`}
                        cx={dx}
                        cy={dy}
                        r={activeDot ? r + 2 : r}
                        fill={fill}
                        opacity={0.78}
                        className={activeDot ? 'cursor-pointer stroke-[#121413] dark:stroke-[#F6F3EC]' : 'cursor-pointer stroke-[#F6F3EC]'}
                        strokeWidth={activeDot ? 1.8 : 0.6}
                        onMouseEnter={() => setHovDot({ dot, x: dx, y: dy, W, H })}
                        onFocus={() => setHovDot({ dot, x: dx, y: dy, W, H })}
                        onBlur={() => setHovDot(null)}
                        onClick={() => setSelectedDot(dot)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedDot(dot);
                          }
                        }}
                      />
                    );
                  })}
                  {(() => {
                    const halfMed = Math.min(lw * 0.34, 110);
                    return (
                      <line x1={cx - halfMed} y1={my} x2={cx + halfMed} y2={my} className="stroke-[#121413] dark:stroke-[#F6F3EC]" strokeWidth={2.2} />
                    );
                  })()}
                  <rect
                    x={cx - 44}
                    y={my - 28}
                    width={88}
                    height={24}
                    rx={12}
                    className="fill-[#F6F3EC] dark:fill-[#121413] stroke-[#CFC9BC] dark:stroke-[#2C312E]"
                    strokeWidth={1}
                  />
                  <text x={cx} y={my - 10} textAnchor="middle" fontSize="19" fontWeight="800" className="fill-[#121413] dark:fill-[#F6F3EC] tabular-nums">
                    {medText}
                  </text>
                  <text
                    x={cx}
                    y={H - 36}
                    textAnchor="middle"
                    fontSize="19"
                    fontWeight="700"
                    className={b.isPeak ? 'fill-[#1E4D36] dark:fill-[#86EFAC]' : 'fill-[#121413] dark:fill-[#F6F3EC]'}
                  >
                    {b.label}
                  </text>
                  <text x={cx} y={H - 17} textAnchor="middle" fontSize="16" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                    {b.count > 120 ? `120/${b.count}` : `n=${b.count}`}
                    {typeof b.deltaVsOverallPct === 'number' && Math.abs(b.deltaVsOverallPct) >= 0.1
                      ? ` · ${b.deltaVsOverallPct > 0 ? '+' : ''}${b.deltaVsOverallPct.toFixed(1)}%`
                      : ''}
                  </text>
                </g>
              );
            })}
          </svg>

          {hovDot && (
            <div
              data-testid="cohort-hover-tooltip"
              className="pointer-events-none absolute z-20 w-[216px] rounded-[5px] bg-[#121413] text-[#F6F3EC] border-t-2 border-[#B83A24] px-2.5 py-2 text-[10.5px] font-mono tabular-nums shadow-lg"
              style={{
                top: `${Math.max(4, Math.min(68, (hovDot.y / hovDot.H) * 100 - 12))}%`,
                left: hovDot.x > hovDot.W * 0.62 ? `calc(${(hovDot.x / hovDot.W) * 100}% - 224px)` : `calc(${(hovDot.x / hovDot.W) * 100}% + 12px)`,
              }}
            >
              <div className="font-bold truncate">{hovDot.dot.name}</div>
              <div className="text-[#D8FF2A] font-bold">
                {formatDistance(hovDot.dot.distanceMeters, distanceUnit, 1)}
                {hovDot.dot.gapSecsPerKm ? ` · ${formatPace(hovDot.dot.gapSecsPerKm, distanceUnit)}` : ''}
              </div>
              <div className="text-[#A39E93]">
                {hovDot.dot.date}
                {hovDot.dot.avgHr > 0 ? ` · ${Math.round(hovDot.dot.avgHr)} bpm` : ''}
                {hovDot.dot.efficiencyFactor > 0 ? ` · EF ${hovDot.dot.efficiencyFactor.toFixed(2)}` : ''}
              </div>
            </div>
          )}
        </div>
      )}

      {selectedDot && (
        <div
          data-testid="cohort-selected-dot-bar"
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border border-[#121413] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-xs tabular-nums"
        >
          <span className="truncate">
            <strong>{selectedDot.name}</strong> · {selectedDot.date} · {formatDistance(selectedDot.distanceMeters, distanceUnit, 1)}
            {selectedDot.gapSecsPerKm ? ` · ${formatPace(selectedDot.gapSecsPerKm, distanceUnit)}` : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDot(null)}
              className="min-h-[44px] sm:min-h-[26px] px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] font-semibold cursor-pointer"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => onSelectActivity?.(selectedDot.activityId)}
              className="min-h-[44px] sm:min-h-[26px] px-3.5 rounded-full bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413] font-bold cursor-pointer"
            >
              Open Run →
            </button>
          </div>
        </div>
      )}

      {result.insightSummary && (
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] text-[11.5px] font-semibold text-[#1E4D36] dark:text-[#86EFAC] tabular-nums">
          {isMobile
            ? result.insightSummary
                .replace(/^(.+?)\s+peak cohort\s*·\s*Median EF\s*([\d.]+)\s*\((\d+)\s*runs?\)$/i, '$1 runs showed your best efficiency ($2 across $3 runs).')
                .replace(/\bMedian EF\b/gi, 'Efficiency')
                .replace(/\bEF\b/g, 'efficiency')
                .replace(/\bGAP\b/g, 'pace')
            : result.insightSummary}
        </div>
      )}
    </section>
  );
};
