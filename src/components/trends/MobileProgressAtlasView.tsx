import React, { useMemo, useState } from 'react';
import { SlidersHorizontal } from '../icons/PhosphorIcons';
import type {
  CareerPrDepthRow,
  DistanceUnit,
  PlannedWorkoutEvent,
  RetrospectiveHorizonMode,
  TrailingRibbonSeries,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../types';
import {
  resolveActivityDistanceMeters,
  resolveActivityIsoDate,
} from '../../physiology/retrospectiveEngine';
import { formatDistance, formatPace } from '../../utils/formatters';
import { TrailingMomentumGhostChart } from './TrailingMomentumGhostChart';
import { WeeklyBroadsheetDigestCard } from './WeeklyBroadsheetDigestCard';
import { buildWeeklyBroadsheetDigest } from '../../physiology/weeklyBroadsheetEngine';

export type AtlasRangeKey = '1W' | '1M' | '3M' | 'YTD' | '1Y' | 'ALL';

export interface MobileProgressAtlasViewProps {
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents?: PlannedWorkoutEvent[];
  athleteName?: string;
  distanceUnit: DistanceUnit;
  trailingSeries: TrailingRibbonSeries;
  kpis: {
    count: number;
    dist: number;
    load: number;
    avgPace: number | null;
  };
  allTimePrRows: CareerPrDepthRow[];
  ytdPrRows: CareerPrDepthRow[];
  horizon: RetrospectiveHorizonMode;
  metric: 'DISTANCE' | 'LOAD';
  ribbonMode: 'RIBBON' | 'BARS';
  onSelectRange: (range: AtlasRangeKey) => void;
  onToggleMode: (mode: 'RIBBON' | 'BARS') => void;
  onOpenFilters: () => void;
  onOpenLab: () => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
}

const WEEKDAY_PREFIXES = ['M', 'T', 'W', 'R', 'F', 'S', 'S'] as const;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortMonDay(iso: string): string {
  if (!iso || iso.length < 10) return '';
  const mo = MONTH_SHORT[Math.max(0, Number(iso.slice(5, 7)) - 1)] || '';
  const day = Number(iso.slice(8, 10));
  return `${mo} ${day}`;
}

function getMondayMs(ms: number): number {
  const dt = new Date(ms);
  const dow = (dt.getUTCDay() + 6) % 7; // Mon=0 ... Sun=6
  return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate() - dow, 12, 0, 0);
}

function isoFromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function rangeDaysForKey(range: AtlasRangeKey): number {
  if (range === '1W') return 7;
  if (range === '1M') return 30;
  if (range === '3M') return 90;
  if (range === '1Y') return 365;
  if (range === 'YTD') return 365;
  return 9999;
}

export const MobileProgressAtlasView: React.FC<MobileProgressAtlasViewProps> = ({
  activities,
  wellnessDays,
  plannedEvents = [],
  athleteName,
  distanceUnit,
  trailingSeries,
  kpis,
  allTimePrRows,
  ytdPrRows,
  metric,
  ribbonMode,
  onSelectRange,
  onToggleMode,
  onOpenFilters,
  onOpenLab,
  onSelectActivity,
}) => {
  const [chartTab, setChartTab] = useState<'FITNESS' | 'MILEAGE'>('FITNESS');
  const [rangeKey, setRangeKey] = useState<AtlasRangeKey>('YTD');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);

  const activityById = useMemo(() => {
    const map = new Map<string, UnifiedActivity>();
    for (const a of activities) map.set(a.id, a);
    return map;
  }, [activities]);

  // Canonical weekly digest so hero and Weekly Broadsheet ALWAYS agree
  const weeklyDigest = useMemo(
    () => buildWeeklyBroadsheetDigest({ activities, wellnessDays, plannedEvents }),
    [activities, wellnessDays, plannedEvents]
  );

  // Fitness & Freshness series sliced by active scrubber range
  const fitnessSeries = useMemo(() => {
    const sorted = [...wellnessDays].sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length === 0) return [];
    const lastIso = sorted[sorted.length - 1].date;
    const lastYr = lastIso.slice(0, 4);
    if (rangeKey === 'YTD') {
      const ytd = sorted.filter((d) => d.date.startsWith(lastYr));
      return ytd.length >= 7 ? ytd : sorted.slice(-90);
    }
    if (rangeKey === 'ALL') return sorted;
    const days = rangeDaysForKey(rangeKey);
    return sorted.slice(-Math.min(sorted.length, Math.max(7, days)));
  }, [wellnessDays, rangeKey]);

  const latestFit = fitnessSeries[fitnessSeries.length - 1] || null;
  const ctlVal = weeklyDigest.ctlEnd || (latestFit ? latestFit.ctl : 0);
  const atlVal = latestFit ? latestFit.atl : 0;
  const tsbVal = weeklyDigest.tsbEnd;
  const ctlDelta7d = weeklyDigest.ctlDelta;
  const formTag = weeklyDigest.formTag;
  const plainFormTag =
    formTag === 'Very Fresh'
      ? 'Very fresh'
      : formTag === 'Fresh'
        ? 'Fresh'
        : formTag === 'Neutral'
          ? 'Balanced'
          : formTag === 'Optimal Build'
            ? 'Building'
            : 'Heavy week';
  const butlerSentence =
    tsbVal >= 5
      ? 'You look rested and ready for faster pacing this week.'
      : ctlDelta7d >= 0.8
        ? 'Your fitness is climbing smoothly—keep easy days truly easy.'
        : tsbVal <= -12
          ? 'You absorbed a big load recently—prioritize sleep and light recovery.'
          : 'Your fitness is holding steady with balanced recovery.';

  // Scaled 12-week Monday–Sunday daily mosaic anchored to the latest activity date
  const mosaicData = useMemo(() => {
    const dayMap = new Map<string, { meters: number; load: number; count: number; topAct: UnifiedActivity | null }>();
    let maxIso = '';
    for (const a of activities) {
      if (a.quickLog?.excludeFromMetrics) continue;
      const iso = resolveActivityIsoDate(a);
      if (!iso || iso.length !== 10) continue;
      if (iso > maxIso) maxIso = iso;
      const dist = resolveActivityDistanceMeters(a);
      const load = Number(a.trainingLoad || 0);
      const prev = dayMap.get(iso) || { meters: 0, load: 0, count: 0, topAct: null };
      const topAct = !prev.topAct || dist >= resolveActivityDistanceMeters(prev.topAct) ? a : prev.topAct;
      dayMap.set(iso, {
        meters: prev.meters + dist,
        load: prev.load + load,
        count: prev.count + 1,
        topAct,
      });
    }
    const anchorIso = maxIso || new Date().toISOString().slice(0, 10);
    const anchorMs = Date.parse(`${anchorIso}T12:00:00Z`);
    const endMonMs = getMondayMs(anchorMs);
    const weeks = 12;
    const cols: Array<{
      monIso: string;
      monLabel: string;
      days: Array<{ iso: string; meters: number; load: number; count: number; tier: 0 | 1 | 2 | 3; topAct: UnifiedActivity | null }>;
    }> = [];
    let totalSessions = 0;

    for (let w = weeks - 1; w >= 0; w--) {
      const monMs = endMonMs - w * 7 * 86_400_000;
      const monIso = isoFromMs(monMs);
      const days: Array<{ iso: string; meters: number; load: number; count: number; tier: 0 | 1 | 2 | 3; topAct: UnifiedActivity | null }> = [];
      for (let d = 0; d < 7; d++) {
        const iso = isoFromMs(monMs + d * 86_400_000);
        const rec = dayMap.get(iso);
        const meters = rec?.meters || 0;
        const load = rec?.load || 0;
        const count = rec?.count || 0;
        totalSessions += count;
        const tier: 0 | 1 | 2 | 3 =
          count === 0
            ? 0
            : load >= 85 || meters >= 16000
              ? 3
              : load >= 45 || meters >= 8000
                ? 2
                : 1;
        days.push({ iso, meters, load, count, tier, topAct: rec?.topAct || null });
      }
      cols.push({ monIso, monLabel: formatShortMonDay(monIso), days });
    }

    return { cols, anchorIso, runsPerWk: totalSessions / weeks };
  }, [activities]);

  const selectedDayCell = useMemo(() => {
    if (!selectedDayIso) return null;
    for (const c of mosaicData.cols) {
      const found = c.days.find((d) => d.iso === selectedDayIso);
      if (found) return found;
    }
    return null;
  }, [mosaicData.cols, selectedDayIso]);

  // Dual-column PR rows (All-Time + YTD)
  const ytdByBracket = useMemo(() => {
    const map = new Map<string, CareerPrDepthRow>();
    for (const r of ytdPrRows) map.set(r.bracketKey, r);
    return map;
  }, [ytdPrRows]);

  const visiblePrRows = useMemo(
    () => allTimePrRows.filter((r) => Boolean(r.allTimeBest)).slice(0, 6),
    [allTimePrRows]
  );

  // Dual Fitness / Form SVG geometry
  const W = 360;
  const topH = 118;
  const gapH = 26;
  const tsbH = 48;
  const totalH = topH + gapH + tsbH + 22;
  const pL = 32;
  const pR = 6;
  const pT = 14;
  const pw = W - pL - pR;

  const chartMath = useMemo(() => {
    if (fitnessSeries.length < 2) return null;
    const vals = fitnessSeries.flatMap((d) => [d.ctl, d.atl]);
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const minV = Math.max(0, Math.floor((rawMin - 4) / 10) * 10);
    const maxV = Math.max(minV + 20, Math.ceil((rawMax + 6) / 10) * 10);
    const span = Math.max(10, maxV - minV);
    const xOf = (i: number) => pL + (i / Math.max(1, fitnessSeries.length - 1)) * pw;
    const yOf = (v: number) => pT + (1 - (v - minV) / span) * (topH - pT - 6);
    const ctlPath = fitnessSeries
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(d.ctl).toFixed(1)}`)
      .join(' ');
    const atlPath = fitnessSeries
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(d.atl).toFixed(1)}`)
      .join(' ');
    const ctlArea = `${ctlPath} L${xOf(fitnessSeries.length - 1).toFixed(1)},${topH - 6} L${pL},${topH - 6} Z`;

    const tsbTop = topH + gapH;
    const tsbZero = tsbTop + tsbH / 2;
    const maxAbs = Math.max(12, ...fitnessSeries.map((d) => Math.abs(d.ctl - d.atl)));
    const yTsb = (v: number) => tsbZero - (Math.max(-maxAbs, Math.min(maxAbs, v)) / maxAbs) * (tsbH * 0.42);
    const tsbPath = fitnessSeries
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yTsb(d.ctl - d.atl).toFixed(1)}`)
      .join(' ');

    const midTick = Math.round((minV + maxV) / 2);
    const firstMs = Date.parse(`${fitnessSeries[0].date}T12:00:00Z`);
    const lastMs = Date.parse(`${fitnessSeries[fitnessSeries.length - 1].date}T12:00:00Z`);
    const spanDays = Number.isFinite(firstMs) && Number.isFinite(lastMs) ? (lastMs - firstMs) / 86_400_000 : 90;
    const xLabels: Array<{ frac: number; x: number; label: string }> = [];
    const seenIdx = new Set<number>();
    const seenLabels = new Set<string>();
    for (const frac of [0, 0.5, 1]) {
      const idx = Math.round(frac * (fitnessSeries.length - 1));
      if (seenIdx.has(idx)) continue;
      const iso = fitnessSeries[idx]?.date || '';
      const label =
        spanDays <= 45
          ? formatShortMonDay(iso)
          : MONTH_SHORT[Math.max(0, Number(iso.slice(5, 7)) - 1)] || '';
      if (!label || seenLabels.has(label)) continue;
      const x = xOf(idx);
      const prev = xLabels[xLabels.length - 1];
      if (prev && Math.abs(x - prev.x) < 56) continue;
      seenIdx.add(idx);
      seenLabels.add(label);
      xLabels.push({ frac, x, label });
    }

    return { minV, midTick, maxV, xOf, yOf, ctlPath, atlPath, ctlArea, tsbTop, tsbZero, tsbPath, xLabels };
  }, [fitnessSeries, pw]);

  const activePoint =
    hoverIdx !== null && fitnessSeries[hoverIdx]
      ? fitnessSeries[hoverIdx]
      : latestFit;

  const handleScrub = (e: React.PointerEvent<SVGSVGElement>) => {
    if (fitnessSeries.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (((e.clientX - rect.left) / Math.max(1, rect.width)) * W - pL) / pw));
    setHoverIdx(Math.round(frac * (fitnessSeries.length - 1)));
  };

  const rangeKeys: AtlasRangeKey[] = ['1W', '1M', '3M', 'YTD', '1Y', 'ALL'];
  const tierColors = [
    'bg-[#E6E1D6] dark:bg-[#242826]',
    'bg-[#A8C1B1] dark:bg-[#27513D]',
    'bg-[#1E4D36] dark:bg-[#34D399]',
    'bg-[#B83A24] dark:bg-[#E05238]',
  ];

  return (
    <section
      data-testid="progress-summary-hub"
      aria-label="Mobile Progress Editorial Data Atlas"
      className="bg-transparent px-4 pt-3 pb-24 space-y-3"
    >
      {/* Hero Metric + Minimal Inline Fitness | Mileage Switcher */}
      <div className="flex items-start justify-between gap-2">
        {chartTab === 'FITNESS' ? (
          <div className="min-w-0">
            <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
              Fitness
            </div>
            <div className="flex items-baseline gap-2 tabular-nums mt-0.5">
              <span className="font-display font-extrabold text-[36px] leading-none tracking-[-0.02em] text-[#121413] dark:text-[#F6F3EC]">
                {(activePoint?.ctl ?? ctlVal).toFixed(1)}
              </span>
              <span
                className={`font-mono text-[11.5px] font-bold ${
                  ctlDelta7d >= 0 ? 'text-[#1E4D36] dark:text-[#86EFAC]' : 'text-[#B83A24] dark:text-[#F07A65]'
                }`}
              >
                {ctlDelta7d >= 0 ? `+${ctlDelta7d.toFixed(1)}` : ctlDelta7d.toFixed(1)}/wk
              </span>
            </div>
            <div className="font-mono text-[11.5px] text-[#57544D] dark:text-[#A39E93] tabular-nums mt-1">
              Fatigue {(activePoint?.atl ?? atlVal).toFixed(1)} · Freshness{' '}
              {((activePoint ? activePoint.ctl - activePoint.atl : tsbVal) >= 0 ? '+' : '')}
              {(activePoint ? activePoint.ctl - activePoint.atl : tsbVal).toFixed(1)} · {plainFormTag}
            </div>
          </div>
        ) : (
          <div className="min-w-0">
            <div className="text-[11px] font-mono font-semibold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
              Distance
            </div>
            <div className="font-display font-extrabold text-[36px] leading-none tracking-[-0.02em] text-[#121413] dark:text-[#F6F3EC] tabular-nums mt-0.5">
              {formatDistance(kpis.dist, distanceUnit, 1)}
            </div>
            <div className="font-mono text-[11.5px] text-[#57544D] dark:text-[#A39E93] tabular-nums mt-1">
              {kpis.avgPace ? formatPace(kpis.avgPace, distanceUnit) : '—'} · {kpis.count} runs
            </div>
          </div>
        )}

        {/* Zero-Pill Inline Text Toggle: Fitness | Mileage */}
        <div
          role="tablist"
          aria-label="Primary chart metric"
          className="flex items-center gap-1 shrink-0"
        >
          <button
            type="button"
            role="tab"
            data-testid="atlas-toggle-fitness"
            aria-selected={chartTab === 'FITNESS'}
            onClick={() => setChartTab('FITNESS')}
            className={`min-h-[44px] min-w-[44px] px-2 border-t-0 border-l-0 border-r-0 border-b-2 text-[12px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
              chartTab === 'FITNESS'
                ? 'border-[#121413] dark:border-[#F6F3EC] text-[#121413] dark:text-[#F6F3EC]'
                : 'border-transparent text-[#57544D] dark:text-[#A39E93]'
            }`}
          >
            Fitness
          </button>
          <button
            type="button"
            role="tab"
            data-testid="atlas-toggle-mileage"
            aria-selected={chartTab === 'MILEAGE'}
            onClick={() => setChartTab('MILEAGE')}
            className={`min-h-[44px] min-w-[44px] px-2 border-t-0 border-l-0 border-r-0 border-b-2 text-[12px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
              chartTab === 'MILEAGE'
                ? 'border-[#121413] dark:border-[#F6F3EC] text-[#121413] dark:text-[#F6F3EC]'
                : 'border-transparent text-[#57544D] dark:text-[#A39E93]'
            }`}
          >
            Mileage
          </button>
        </div>
      </div>

      <p className="text-[12.5px] leading-snug text-[#57544D] dark:text-[#A39E93]">
        {butlerSentence}
      </p>

      {/* Primary Chart Stage */}
      {chartTab === 'FITNESS' ? (
        <div className="relative" data-testid="atlas-fitness-chart">
          {chartMath ? (
            <>
            <svg
              viewBox={`0 0 ${W} ${totalH}`}
              className="w-full h-auto block select-none touch-pan-y cursor-crosshair"
              role="img"
              aria-label="Fitness CTL, fatigue ATL, and form TSB trend"
              onPointerMove={handleScrub}
              onPointerDown={handleScrub}
              onPointerLeave={() => setHoverIdx(null)}
            >
              <defs>
                <linearGradient id="mr-atlas-ctl-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1E4D36" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#1E4D36" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {[
                { v: chartMath.maxV, lbl: `${chartMath.maxV}` },
                { v: chartMath.midTick, lbl: `${chartMath.midTick}` },
                { v: chartMath.minV, lbl: `${chartMath.minV}` },
              ].map((tk) => (
                <g key={tk.v}>
                  <line
                    x1={pL}
                    x2={W - pR}
                    y1={chartMath.yOf(tk.v)}
                    y2={chartMath.yOf(tk.v)}
                    stroke="currentColor"
                    className="text-[#DDD8CC] dark:text-[#2A2F2D]"
                    strokeWidth={0.75}
                    strokeDasharray="2 3"
                  />
                  <text
                    x={pL - 5}
                    y={chartMath.yOf(tk.v) + 4}
                    textAnchor="end"
                    fontSize="11.5"
                    className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
                  >
                    {tk.lbl}
                  </text>
                </g>
              ))}

              <path d={chartMath.ctlArea} fill="url(#mr-atlas-ctl-grad)" />
              <path
                d={chartMath.atlPath}
                fill="none"
                stroke="#B83A24"
                strokeWidth="1.25"
                strokeDasharray="3.5 3"
                opacity="0.9"
              />
              <path
                d={chartMath.ctlPath}
                fill="none"
                stroke="#1E4D36"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Synchronized Form (TSB) Mini-Ribbon */}
              <line
                x1={pL}
                x2={W - pR}
                y1={chartMath.tsbTop}
                y2={chartMath.tsbTop}
                stroke="currentColor"
                className="text-[#DDD8CC] dark:text-[#2A2F2D]"
                strokeWidth="0.75"
              />
              <line
                x1={pL}
                x2={W - pR}
                y1={chartMath.tsbZero}
                y2={chartMath.tsbZero}
                stroke="currentColor"
                className="text-[#CFC9BC] dark:text-[#2F3532]"
                strokeWidth="0.75"
                strokeDasharray="2 2"
              />
              <path
                d={chartMath.tsbPath}
                fill="none"
                stroke="#1E4D36"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.88"
              />
              <text
                x={W - pR}
                y={chartMath.tsbTop - 5}
                textAnchor="end"
                fontSize="11.5"
                fontWeight="700"
                className="fill-[#1E4D36] dark:fill-[#86EFAC] tabular-nums"
              >
                {`${tsbVal >= 0 ? '+' : ''}${tsbVal.toFixed(1)} ${plainFormTag}`}
              </text>

              {/* Active / Hover Endpoint & Crosshair */}
              {(() => {
                const idx = hoverIdx !== null ? hoverIdx : fitnessSeries.length - 1;
                const pt = fitnessSeries[idx];
                if (!pt) return null;
                const cx = chartMath.xOf(idx);
                const cy = chartMath.yOf(pt.ctl);
                return (
                  <g>
                    <line
                      x1={cx}
                      x2={cx}
                      y1={pT}
                      y2={chartMath.tsbTop + tsbH}
                      stroke="#121413"
                      strokeWidth="0.75"
                      opacity="0.28"
                    />
                    <circle cx={cx} cy={cy} r={6} fill="#1E4D36" opacity={0.18} />
                    <circle cx={cx} cy={cy} r={3.5} fill="#1E4D36" stroke="#F6F3EC" strokeWidth={1.5} />
                  </g>
                );
              })()}

              {chartMath.xLabels.map((xl) => (
                <text
                  key={xl.frac}
                  x={xl.x}
                  y={totalH - 4}
                  textAnchor={xl.frac === 0 ? 'start' : xl.frac === 1 ? 'end' : 'middle'}
                  fontSize="11.5"
                  className="fill-[#57544D] dark:fill-[#A39E93]"
                >
                  {xl.label}
                </text>
              ))}
            </svg>
            <div className="flex items-center gap-4 pt-1 text-[11px] font-mono text-[#57544D] dark:text-[#A39E93]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-[2px] bg-[#1E4D36] dark:bg-[#86EFAC] inline-block" />
                Fitness
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 border-t-[1.5px] border-dashed border-[#B83A24] dark:border-[#F07A65] inline-block" />
                Fatigue
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-[1.5px] bg-[#1E4D36]/80 inline-block" />
                Freshness
              </span>
            </div>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-[#57544D] dark:text-[#A39E93]">
              Sync workouts to plot Fitness &amp; Freshness.
            </div>
          )}
        </div>
      ) : (
        <div data-testid="progress-volume-chart">
          <TrailingMomentumGhostChart
            series={trailingSeries}
            distanceUnit={distanceUnit}
            metric={metric}
            mode={ribbonMode}
            onToggleMode={onToggleMode}
          />
        </div>
      )}

      {/* Minimal Robinhood-Style Scrubber Row + Single Filters Icon */}
      <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-[#DDD8CC] dark:border-[#2A2F2D]">
        <div role="tablist" aria-label="Timeframe" className="flex items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
          {rangeKeys.map((k) => {
            const active = rangeKey === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`atlas-range-${k.toLowerCase()}`}
                onClick={() => {
                  setRangeKey(k);
                  setHoverIdx(null);
                  onSelectRange(k);
                }}
                className={`min-h-[44px] min-w-[44px] px-2 border-t-0 border-l-0 border-r-0 border-b-2 text-[11.5px] font-mono font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'border-[#B83A24] text-[#B83A24] dark:text-[#F07A65]'
                    : 'border-transparent text-[#57544D] dark:text-[#A39E93]'
                }`}
              >
                {k}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="progress-mobile-filters-btn"
          aria-label="Chart and sport filters"
          onClick={onOpenFilters}
          className="w-11 h-11 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Scaled 12-Week Consistency Mosaic WITH ALL 7 DAY PREFIXES (M, T, W, R, F, S, S) & Top Date Markers */}
      <div data-testid="progress-consistency-heatmap" className="space-y-1.5 pt-0.5 pb-3 border-b border-[#DDD8CC] dark:border-[#2A2F2D]">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-mono font-semibold text-[#57544D] dark:text-[#A39E93]">
            Consistency ·{' '}
            <strong className="text-[#121413] dark:text-[#F6F3EC]">
              {mosaicData.runsPerWk.toFixed(1)}/wk
            </strong>
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">
            <span>Less</span>
            {tierColors.map((cls, i) => (
              <span key={i} className={`w-2 h-2 rounded-[2px] inline-block ${cls}`} />
            ))}
            <span>More</span>
          </span>
        </div>

        {/* Top Date Axis Markers */}
        <div className="grid grid-cols-[16px_1fr] gap-1.5 items-end">
          <span aria-hidden="true" />
          <div className="flex items-center justify-between font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums px-0.5">
            <span>{mosaicData.cols[0]?.monLabel}</span>
            <span>{mosaicData.cols[6]?.monLabel}</span>
            <span>{formatShortMonDay(mosaicData.anchorIso)}</span>
          </div>
        </div>

        {/* 7-Row (M, T, W, R, F, S, S) × 12-Column Day Squares */}
        <div className="grid grid-cols-[16px_1fr] gap-1.5 items-stretch">
          <div
            data-testid="mosaic-day-prefixes"
            className="grid grid-rows-7 gap-[3px] font-mono text-[11px] font-bold text-[#57544D] dark:text-[#A39E93] leading-none items-center text-center select-none"
          >
            {WEEKDAY_PREFIXES.map((lbl, idx) => (
              <span key={idx}>{lbl}</span>
            ))}
          </div>

          <div className="grid grid-cols-12 gap-[3px]">
            {mosaicData.cols.map((col) => (
              <div key={col.monIso} className="grid grid-rows-7 gap-[3px]">
                {col.days.map((day) => {
                  const isSel = selectedDayIso === day.iso;
                  return (
                    <button
                      key={day.iso}
                      type="button"
                      aria-label={`${day.iso}: ${day.count} run${day.count === 1 ? '' : 's'}`}
                      onClick={() => setSelectedDayIso(isSel ? null : day.iso)}
                      className={`w-full aspect-square rounded-[2.5px] cursor-pointer transition-opacity ${
                        tierColors[day.tier]
                      } ${isSel ? 'ring-1.5 ring-[#121413] dark:ring-[#F6F3EC]' : ''}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {selectedDayCell && (
          <div className="flex items-center justify-between gap-2 pt-1 font-mono text-[11px] text-[#121413] dark:text-[#F6F3EC] tabular-nums">
            <span className="truncate">
              <strong>{formatShortMonDay(selectedDayCell.iso)}</strong> ·{' '}
              {selectedDayCell.count > 0
                ? `${formatDistance(selectedDayCell.meters, distanceUnit, 1)}${
                    selectedDayCell.topAct ? ` · ${selectedDayCell.topAct.name}` : ''
                  }`
                : 'Rest day'}
            </span>
            {selectedDayCell.topAct && onSelectActivity && (
              <button
                type="button"
                onClick={() => onSelectActivity(selectedDayCell.topAct!)}
                className="text-[#B83A24] dark:text-[#F07A65] font-bold whitespace-nowrap cursor-pointer rounded-full px-2"
              >
                Open →
              </button>
            )}
          </div>
        )}
      </div>

      {/* Personal Records: ALL-TIME + YTD Columns */}
      <div data-testid="progress-pr-ladder" className="space-y-1">
        <div className="grid grid-cols-[1fr_104px_64px] gap-3 items-center pb-1 border-b border-[#DDD8CC] dark:border-[#2A2F2D] font-mono text-[11px] font-bold tracking-[0.04em] text-[#57544D] dark:text-[#A39E93] uppercase">
          <span>Personal Records</span>
          <span className="text-right pr-[34px]">Best</span>
          <span className="text-right">Year</span>
        </div>
        {visiblePrRows.length === 0 ? (
          <p className="py-3 text-xs text-[#57544D] dark:text-[#A39E93]">
            Sync runs or official meet times to populate PRs.
          </p>
        ) : (
          <div className="divide-y divide-[#E6E1D6] dark:divide-[#252A28]">
            {visiblePrRows.map((row) => {
              const allTime = row.allTimeBest;
              const ytd = ytdByBracket.get(row.bracketKey)?.allTimeBest;
              return (
                <div
                  key={row.bracketKey}
                  className="py-2 grid grid-cols-[1fr_104px_64px] gap-3 items-center tabular-nums"
                >
                  <span className="text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
                    {row.label}
                  </span>
                  <span className="flex items-center justify-end gap-1.5">
                    {allTime ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const act = activityById.get(allTime.activityId);
                            if (act) onSelectActivity?.(act);
                          }}
                          className="font-mono text-[13px] font-bold text-[#121413] dark:text-[#F6F3EC] cursor-pointer rounded-full px-0.5 hover:text-[#B83A24] whitespace-nowrap"
                        >
                          {allTime.displayTime}
                        </button>
                        <span className="w-[34px] shrink-0 flex justify-center">
                          {allTime.isOfficial && (
                            <span className="px-1.5 py-0.5 rounded bg-[#1E4D36]/12 dark:bg-[#86EFAC]/15 text-[#1E4D36] dark:text-[#86EFAC] font-mono text-[11px] font-bold leading-none">
                              Race
                            </span>
                          )}
                        </span>
                      </>
                    ) : (
                      <span className="font-mono text-[12px] text-[#57544D] pr-[34px]">—</span>
                    )}
                  </span>
                  <span className="text-right font-mono text-[12.5px] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
                    {ytd ? ytd.displayTime : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          data-testid="progress-mobile-lab-trigger"
          onClick={onOpenLab}
          className="mt-2 w-full min-h-[44px] px-4 rounded-full bg-[#EDE9DF] dark:bg-[#1E2220] text-[#121413] dark:text-[#F6F3EC] text-xs font-bold flex items-center justify-center cursor-pointer"
        >
          Full mosaic, habits &amp; segments →
        </button>
      </div>

      <WeeklyBroadsheetDigestCard
        activities={activities}
        wellnessDays={wellnessDays}
        plannedEvents={plannedEvents}
        athleteName={athleteName}
        distanceUnit={distanceUnit}
        digestOverride={weeklyDigest}
        onSelectActivity={onSelectActivity}
      />
    </section>
  );
};
