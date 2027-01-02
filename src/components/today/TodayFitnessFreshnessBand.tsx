import React, { useMemo, useState } from 'react';
import type { UnifiedWellnessDay } from '../../types';

export type FitnessRangeKey = '6W' | '3M' | '6M' | '1Y';

export interface TodayFitnessFreshnessBandProps {
  wellnessDays: UnifiedWellnessDay[];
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

function daysForRange(key: FitnessRangeKey): number {
  if (key === '6W') return 42;
  if (key === '3M') return 90;
  if (key === '6M') return 180;
  return 365;
}

function plainFreshnessLabel(tsb: number): { text: string; toneClass: string } {
  if (tsb >= 15) return { text: 'Peak rested', toneClass: 'text-[#1E4D36] dark:text-[#86EFAC]' };
  if (tsb >= 4) return { text: 'Fresh', toneClass: 'text-[#1E4D36] dark:text-[#86EFAC]' };
  if (tsb >= -10) return { text: 'Balanced', toneClass: 'text-[#524E46] dark:text-[#C8C2B6]' };
  if (tsb >= -25) return { text: 'Building', toneClass: 'text-[#9A6414] dark:text-[#FBBF24]' };
  return { text: 'Heavy week', toneClass: 'text-[#B83A24] dark:text-[#F07A65]' };
}

function proFormZoneLabel(tsb: number): string {
  if (tsb > 25) return 'Transition / Detraining';
  if (tsb >= 5) return 'Fresh · Race Ready';
  if (tsb >= -10) return 'Grey Zone · Maintenance';
  if (tsb >= -30) return 'Optimal Build';
  return 'High Risk · Overreach';
}

/**
 * Intervals.icu-inspired Fitness & Freshness top-line centerpiece for Today,
 * styled with Domus hairline serenity and zero extra bundle weight.
 * - Mobile (<768px): plain English (Fitness / Fatigue / Freshness), 6W|3M|6M, >=11.5px SVG text.
 * - Desktop (>=768px): exact CTL / ATL / Form (TSB), 6W|3M|6M|1Y, Intervals.icu form zone.
 */
export const TodayFitnessFreshnessBand: React.FC<TodayFitnessFreshnessBandProps> = ({
  wellnessDays,
  ctl,
  atl,
  tsb,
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
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const usePlain = plainLanguageMode || mobile;
  const rangeChoices: FitnessRangeKey[] = mobile ? ['6W', '3M', '6M'] : ['6W', '3M', '6M', '1Y'];

  const fullSorted = useMemo(() => {
    const sorted = [...wellnessDays]
      .filter((d) => Boolean(d.date))
      .sort((a, b) => a.date.localeCompare(b.date));
    return sorted.map((d) => {
      const c = Number((d.ctl ?? 0).toFixed(1));
      const a = Number((d.atl ?? 0).toFixed(1));
      return {
        date: d.date,
        ctl: c,
        atl: a,
        tsb: Number((c - a).toFixed(1)),
      };
    });
  }, [wellnessDays]);

  const series = useMemo(() => {
    if (fullSorted.length === 0) return [];
    const targetDays = daysForRange(rangeKey);
    const sliced = fullSorted.slice(-Math.min(fullSorted.length, targetDays));
    if (sliced.length <= 180) return sliced;
    // Downsample cleanly for 1Y SVG smoothness while keeping first & last exact
    const out = [];
    const maxPts = 140;
    const stride = (sliced.length - 1) / (maxPts - 1);
    for (let i = 0; i < maxPts; i++) {
      out.push(sliced[Math.min(sliced.length - 1, Math.round(i * stride))]);
    }
    return out;
  }, [fullSorted, rangeKey]);

  const hasSeries = series.length >= 2;
  const fallbackWd = fullSorted[fullSorted.length - 1];
  const baseCtl = typeof ctl === 'number' && Number.isFinite(ctl) ? ctl : fallbackWd?.ctl ?? 0;
  const baseAtl = typeof atl === 'number' && Number.isFinite(atl) ? atl : fallbackWd?.atl ?? baseCtl;
  const baseTsb = typeof tsb === 'number' && Number.isFinite(tsb) ? tsb : Number((baseCtl - baseAtl).toFixed(1));
  const latestPt = hasSeries ? series[series.length - 1] : { date: '', ctl: baseCtl, atl: baseAtl, tsb: baseTsb };
  const activePt = hoverIdx !== null && series[hoverIdx] ? series[hoverIdx] : latestPt;
  const isScrubbing = hoverIdx !== null && Boolean(series[hoverIdx]);

  // Keep latest readout exact with canonical Today KPI strip arithmetic
  const dispCtl = isScrubbing ? activePt.ctl : Number(baseCtl.toFixed(1));
  const dispAtl = isScrubbing ? activePt.atl : Number(baseAtl.toFixed(1));
  const dispTsb = Number((dispCtl - dispAtl).toFixed(1));
  const tsbText = dispTsb >= 0 ? `+${dispTsb.toFixed(1)}` : dispTsb.toFixed(1);

  const plainBadge = plainFreshnessLabel(dispTsb);
  const proZoneLabel = proFormZoneLabel(dispTsb);

  // SVG Layout — native 360px viewBox on mobile so 11.5px SVG text renders >= 11.5px CSS px
  const W = mobile ? 360 : 700;
  const H = mobile ? 178 : 212;
  const pL = mobile ? 2 : 4;
  const pR = mobile ? 30 : 34;
  const plotW = W - pL - pR;
  const upperTop = mobile ? 14 : 16;
  const upperBot = mobile ? 94 : 114;
  const lowerTop = mobile ? 112 : 134;
  const lowerBot = mobile ? 154 : 182;
  const axisY = mobile ? 171 : 202;
  const fs = mobile ? 11.5 : 11.5;

  const geometry = useMemo(() => {
    if (series.length < 2) return null;
    const loadVals = series.flatMap((p) => [p.ctl, p.atl]);
    const minLoad = Math.max(0, Math.floor((Math.min(...loadVals) - 4) / 10) * 10);
    const maxLoad = Math.max(minLoad + 20, Math.ceil((Math.max(...loadVals) + 6) / 10) * 10);
    const loadSpan = Math.max(10, maxLoad - minLoad);

    const maxAbsTsb = Math.max(
      18,
      Math.ceil(Math.max(...series.map((p) => Math.abs(p.tsb))) / 5) * 5
    );
    const tsbZero = lowerTop + (lowerBot - lowerTop) / 2;
    const xAt = (i: number) => pL + (i / Math.max(1, series.length - 1)) * plotW;
    const yLoad = (v: number) => upperBot - ((v - minLoad) / loadSpan) * (upperBot - upperTop);
    const yTsb = (v: number) =>
      tsbZero -
      (Math.max(-maxAbsTsb, Math.min(maxAbsTsb, v)) / maxAbsTsb) * ((lowerBot - lowerTop) * 0.44);

    const ctlPath = series
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yLoad(p.ctl).toFixed(1)}`)
      .join(' ');
    const ctlArea = `${ctlPath} L${xAt(series.length - 1).toFixed(1)},${upperBot} L${pL},${upperBot} Z`;
    const atlPath = series
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yLoad(p.atl).toFixed(1)}`)
      .join(' ');

    const bandTop = series
      .map((p, i) => `${xAt(i).toFixed(1)},${yLoad(p.ctl * 1.15).toFixed(1)}`)
      .join(' ');
    const bandBot = [...series]
      .reverse()
      .map((p, i) => `${xAt(series.length - 1 - i).toFixed(1)},${yLoad(p.ctl * 0.85).toFixed(1)}`)
      .join(' ');

    const tsbPath = series
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yTsb(p.tsb).toFixed(1)}`)
      .join(' ');

    // Subtle green "Fresh" band (+5 to +20)
    const freshTopY = yTsb(Math.min(maxAbsTsb, 20));
    const freshBotY = yTsb(Math.min(maxAbsTsb, 5));

    const midIdx = Math.floor((series.length - 1) / 2);
    const ticks = [
      { x: pL, anchor: 'start' as const, label: formatShortDate(series[0].date) },
      { x: xAt(midIdx), anchor: 'middle' as const, label: formatShortDate(series[midIdx].date) },
      { x: xAt(series.length - 1), anchor: 'end' as const, label: 'Today' },
    ];

    return {
      minLoad,
      maxLoad,
      tsbZero,
      xAt,
      yLoad,
      yTsb,
      ctlPath,
      ctlArea,
      atlPath,
      bandPolygon: `${bandTop} ${bandBot}`,
      tsbPath,
      freshTopY,
      freshBotY,
      ticks,
    };
  }, [series, pL, plotW, upperTop, upperBot, lowerTop, lowerBot]);

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!hasSeries) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const frac = Math.max(0, Math.min(1, (px - pL) / Math.max(1, plotW)));
    setHoverIdx(Math.round(frac * (series.length - 1)));
  };

  const activeIdx = hoverIdx !== null && series[hoverIdx] ? hoverIdx : series.length - 1;

  return (
    <section
      data-testid={mobile ? 'today-mobile-fitness-band' : 'today-fitness-freshness-band'}
      data-tour-anchor="today-fitness-pmc"
      aria-label="Fitness and Freshness trend"
      className={
        mobile
          ? 'w-full px-4 py-4 border-b border-[#DDD8CC] dark:border-[#2A2F2D] space-y-2.5 bg-transparent'
          : 'space-y-3'
      }
    >
      {/* Top Overline + Domus Underline Range Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <h3 className="font-sans text-[11px] font-semibold uppercase tracking-[0.08em] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            {usePlain ? 'Fitness & Freshness' : 'Fitness & Freshness · CTL / ATL / TSB'}
          </h3>
          {usePlain ? (
            <span className={`text-[11px] font-semibold whitespace-nowrap ${plainBadge.toneClass}`}>
              {plainBadge.text}
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-[#524E46] dark:text-[#A39E93] whitespace-nowrap">
              {proZoneLabel}
            </span>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Fitness and freshness range"
          className="inline-flex items-center gap-2.5 shrink-0"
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
                  mobile ? 'min-h-[44px] min-w-[30px]' : 'min-h-[28px]'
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
      </div>

      {/* Live Scrub Hairline Readout */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 tabular-nums">
        <div className="flex items-baseline gap-x-3.5 gap-y-0.5 flex-wrap text-[12px]">
          <span className="whitespace-nowrap">
            <span className="text-[#57544D] dark:text-[#A39E93]">
              {usePlain ? 'Fitness ' : 'CTL '}
            </span>
            <strong className="font-display text-[20px] sm:text-[18px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
              {dispCtl.toFixed(1)}
            </strong>
            {!isScrubbing && (
              <span
                className={`ml-1 text-[11px] font-medium ${
                  ctlRamp7d >= 0
                    ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                    : 'text-[#B83A24] dark:text-[#F07A65]'
                }`}
              >
                {ctlRamp7d >= 0 ? `+${ctlRamp7d.toFixed(1)}` : ctlRamp7d.toFixed(1)}/wk
              </span>
            )}
          </span>
          <span className="whitespace-nowrap">
            <span className="text-[#57544D] dark:text-[#A39E93]">
              {usePlain ? 'Fatigue ' : 'ATL '}
            </span>
            <strong className="text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
              {dispAtl.toFixed(1)}
            </strong>
          </span>
          <span className="whitespace-nowrap">
            <span className="text-[#57544D] dark:text-[#A39E93]">
              {usePlain ? 'Freshness ' : 'TSB '}
            </span>
            <strong
              className={`text-[13px] font-semibold ${
                dispTsb >= 0
                  ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                  : 'text-[#B83A24] dark:text-[#F07A65]'
              }`}
            >
              {tsbText}
            </strong>
          </span>
        </div>

        {isScrubbing && activePt.date && (
          <span className="text-[11px] font-mono text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            {formatShortDate(activePt.date)}
          </span>
        )}
      </div>

      {/* Dual-Pane Interactive SVG (Fitness/Fatigue + Freshness) */}
      {geometry ? (
        <svg
          data-testid="today-pmc-scrub-chart"
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block cursor-crosshair select-none touch-pan-y"
          role="img"
          aria-label="Fitness, fatigue, and freshness trend chart"
          onPointerMove={handlePointer}
          onPointerLeave={() => setHoverIdx(null)}
          onClick={handlePointer}
        >
          {/* Upper Pane Grid */}
          <line x1={pL} y1={upperTop} x2={pL + plotW} y2={upperTop} stroke="#E2DDD1" className="dark:stroke-[#2A2F2D]" strokeWidth="1" />
          <line x1={pL} y1={upperBot} x2={pL + plotW} y2={upperBot} stroke="#D4CEBF" className="dark:stroke-[#2E3431]" strokeWidth="1" />
          <text x={W - 2} y={upperTop + 4} textAnchor="end" fill="#57544D" className="dark:fill-[#A39E93]" fontSize={fs}>
            {geometry.maxLoad}
          </text>
          <text x={W - 2} y={upperBot + 3} textAnchor="end" fill="#57544D" className="dark:fill-[#A39E93]" fontSize={fs}>
            {geometry.minLoad}
          </text>

          {/* Subtle Optimal Zone Corridor & Pine Fitness Fill */}
          <polygon points={geometry.bandPolygon} fill="rgba(30,77,54,0.06)" />
          <path d={geometry.ctlArea} fill="rgba(30,77,54,0.09)" />
          <path d={geometry.ctlPath} fill="none" stroke="#1E4D36" className="dark:stroke-[#86EFAC]" strokeWidth="2.3" strokeLinejoin="round" />
          <path
            d={geometry.atlPath}
            fill="none"
            stroke="#B83A24"
            className="dark:stroke-[#F07A65]"
            strokeWidth="1.65"
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />

          {/* Lower Pane: Freshness / TSB */}
          <rect
            x={pL}
            y={Math.min(geometry.freshTopY, geometry.freshBotY)}
            width={plotW}
            height={Math.max(4, Math.abs(geometry.freshBotY - geometry.freshTopY))}
            fill="rgba(30,77,54,0.11)"
          />
          <line
            x1={pL}
            y1={geometry.tsbZero}
            x2={pL + plotW}
            y2={geometry.tsbZero}
            stroke="#CFC9BC"
            className="dark:stroke-[#2E3431]"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <text x={W - 2} y={geometry.tsbZero + 4} textAnchor="end" fill="#57544D" className="dark:fill-[#A39E93]" fontSize={fs}>
            0
          </text>
          <path
            d={geometry.tsbPath}
            fill="none"
            stroke={dispTsb >= 0 ? '#1E4D36' : '#B83A24'}
            className={dispTsb >= 0 ? 'dark:stroke-[#86EFAC]' : 'dark:stroke-[#F07A65]'}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />

          {/* Vertical Scrub Hairline + Live Dots */}
          <line
            x1={geometry.xAt(activeIdx)}
            y1={upperTop}
            x2={geometry.xAt(activeIdx)}
            y2={lowerBot}
            stroke="#121413"
            className="dark:stroke-[#F6F3EC]"
            strokeWidth="1"
            strokeDasharray="2 3"
            opacity={isScrubbing ? 0.65 : 0.28}
          />
          <circle
            cx={geometry.xAt(activeIdx)}
            cy={geometry.yLoad(series[activeIdx].ctl)}
            r="3.5"
            fill="#1E4D36"
            className="dark:fill-[#86EFAC]"
          />
          <circle
            cx={geometry.xAt(activeIdx)}
            cy={geometry.yLoad(series[activeIdx].atl)}
            r="3"
            fill="#B83A24"
            className="dark:fill-[#F07A65]"
          />
          <circle
            cx={geometry.xAt(activeIdx)}
            cy={geometry.yTsb(series[activeIdx].tsb)}
            r="3"
            fill={series[activeIdx].tsb >= 0 ? '#1E4D36' : '#B83A24'}
            className={series[activeIdx].tsb >= 0 ? 'dark:fill-[#86EFAC]' : 'dark:fill-[#F07A65]'}
          />

          {/* Bottom Date Axis */}
          {geometry.ticks.map((t, i) => (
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
      ) : (
        <div className="py-5 text-[12px] text-[#57544D] dark:text-[#A39E93]">
          Log a few more workouts to chart your Fitness &amp; Freshness curve.
        </div>
      )}

      {/* Quiet 1-Line Legend + Optional Atlas Link */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-[#57544D] dark:text-[#A39E93]">
        <div className="flex items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-[2px] bg-[#1E4D36] dark:bg-[#86EFAC] inline-block" />
            {usePlain ? 'Fitness' : 'CTL'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 border-t-[1.5px] border-dashed border-[#B83A24] dark:border-[#F07A65] inline-block" />
            {usePlain ? 'Fatigue' : 'ATL'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2 rounded-[1px] bg-[#1E4D36]/18 inline-block" />
            {usePlain ? 'Fresh zone' : 'Fresh (+5–20)'}
          </span>
        </div>
        {onOpenProgress && (
          <button
            type="button"
            onClick={onOpenProgress}
            className="text-[11px] font-semibold text-[#1E4D36] dark:text-[#86EFAC] hover:underline cursor-pointer whitespace-nowrap"
          >
            Full atlas →
          </button>
        )}
      </div>
    </section>
  );
};
