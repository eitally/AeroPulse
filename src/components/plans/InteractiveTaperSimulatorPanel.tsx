import React, { useEffect, useId, useMemo, useState } from 'react';
import type {
  AthleteProfile,
  DistanceUnit,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../types';
import {
  simulateRaceTaperPlan,
  type TaperRaceDistanceId,
} from '../../physiology/taperSimulatorEngine';
import { computeAthleteRacePredictions } from '../../physiology/athleteRacePredictorEngine';

export interface InteractiveTaperSimulatorPanelProps {
  activities: UnifiedActivity[];
  wellnessDays?: UnifiedWellnessDay[];
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
}

const DISTANCE_TABS: Array<{ id: TaperRaceDistanceId; label: string }> = [
  { id: '5k', label: '5K' },
  { id: '10k', label: '10K' },
  { id: 'half', label: 'Half' },
  { id: 'marathon', label: 'Marathon' },
];

export const InteractiveTaperSimulatorPanel: React.FC<InteractiveTaperSimulatorPanelProps> = ({
  activities,
  wellnessDays = [],
  athleteProfile,
  distanceUnit,
}) => {
  const formId = useId();
  const isImperial = distanceUnit === 'mi';
  const metersPerUnit = isImperial ? 1609.344 : 1000;

  // Derive realistic athlete baseline from recent 4 weeks of runs + latest CTL/ATL
  const baseline = useMemo(() => {
    const latestW = wellnessDays[wellnessDays.length - 1];
    const currentCtl = Number((latestW?.ctl ?? 38).toFixed(1));
    const currentAtl = Number((latestW?.atl ?? currentCtl).toFixed(1));
    const runActs = activities.filter(
      (a) => !a.quickLog?.excludeFromMetrics && (a.sportCategory === 'Running' || !a.sportCategory)
    );
    const recentRuns = runActs.slice(0, 28);
    const totalMeters = recentRuns.reduce((acc, a) => acc + (a.distanceMeters || 0), 0);
    const dates = recentRuns
      .map((a) => (a.startDateLocal || '').slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    let spanWeeks = 4;
    if (dates.length >= 2) {
      const msSpan =
        new Date(`${dates[dates.length - 1]}T12:00:00Z`).getTime() -
        new Date(`${dates[0]}T12:00:00Z`).getTime();
      spanWeeks = Math.max(1, Math.min(4, Math.ceil((msSpan / 86_400_000 + 1) / 7)));
    } else if (dates.length === 1) {
      spanWeeks = 1;
    }
    const inferredWeekly = totalMeters > 0 ? Math.round(totalMeters / spanWeeks) : 48000;
    const minByCtl = currentCtl >= 30 ? 36000 : 16000;
    const currentWeeklyMeters = Math.max(minByCtl, Math.min(130000, inferredWeekly));
    return {
      currentCtl,
      currentAtl,
      currentWeeklyMeters,
    };
  }, [activities, wellnessDays]);

  const minPeakUnits = isImperial ? 15 : 25;
  const maxPeakUnits = isImperial ? 90 : 145;
  const defaultPeakUnits = Math.max(
    minPeakUnits,
    Math.min(maxPeakUnits, Math.round((baseline.currentWeeklyMeters * 1.25) / metersPerUnit))
  );

  const [distanceId, setDistanceId] = useState<TaperRaceDistanceId>('half');
  const [weeksToRace, setWeeksToRace] = useState<number>(8);
  const [peakVolumeUnits, setPeakVolumeUnits] = useState<number>(defaultPeakUnits);
  const [taperWeeks, setTaperWeeks] = useState<1 | 2 | 3>(2);
  const [taperReductionPct, setTaperReductionPct] = useState<number>(35);
  const [hoverWeekIdx, setHoverWeekIdx] = useState<number | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const canonicalPredictions = useMemo(
    () =>
      computeAthleteRacePredictions({
        activities,
        athleteProfile,
        wellnessDays,
      }),
    [activities, athleteProfile, wellnessDays]
  );

  const result = useMemo(() => {
    const matchedPred = canonicalPredictions.predictions.find((p) => p.id === distanceId);
    return simulateRaceTaperPlan({
      distanceId,
      weeksToRace,
      currentWeeklyMeters: baseline.currentWeeklyMeters,
      peakWeeklyMeters: peakVolumeUnits * metersPerUnit,
      taperWeeks,
      taperReductionPct,
      currentCtl: baseline.currentCtl,
      currentAtl: baseline.currentAtl,
      baseVdot: canonicalPredictions.vdot,
      thresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm,
      baselineRaceSecsOverride: matchedPred?.predictedSecs,
    });
  }, [
    distanceId,
    weeksToRace,
    baseline,
    peakVolumeUnits,
    metersPerUnit,
    taperWeeks,
    taperReductionPct,
    athleteProfile?.thresholdPaceSecsPerKm,
    canonicalPredictions,
  ]);

  const activeWeek =
    hoverWeekIdx !== null && result.weeks[hoverWeekIdx]
      ? result.weeks[hoverWeekIdx]
      : result.weeks[result.weeks.length - 1];

  // SVG chart layout (native 360px viewBox on mobile <768px so SVG text >= 11px actual CSS px)
  const W = isMobile ? 360 : 540;
  const topH = isMobile ? 112 : 128;
  const botH = isMobile ? 58 : 62;
  const gapY = isMobile ? 22 : 16;
  const totalH = topH + gapY + botH + (isMobile ? 28 : 22);
  const pL = isMobile ? 34 : 32;
  const pR = isMobile ? 10 : 14;
  const plotW = W - pL - pR;
  const svgFontSize = isMobile ? 11.5 : 9;

  const chartMath = useMemo(() => {
    const maxVol = Math.max(...result.weeks.map((w) => w.plannedMeters), 16000) * 1.15;
    const allLoad = result.days.flatMap((d) => [d.ctl, d.atl]);
    const minLoad = Math.max(0, Math.floor((Math.min(...allLoad, 15) - 4) / 5) * 5);
    const maxLoad = Math.ceil((Math.max(...allLoad, 50) + 6) / 5) * 5;
    const allTsb = result.days.map((d) => d.tsb);
    const minTsb = Math.min(-20, Math.floor((Math.min(...allTsb) - 4) / 5) * 5);
    const maxTsb = Math.max(25, Math.ceil((Math.max(...allTsb) + 4) / 5) * 5);

    const nDays = Math.max(1, result.days.length - 1);
    const xDay = (i: number) => pL + (i / nDays) * plotW;
    const yLoad = (v: number) => 12 + (1 - (v - minLoad) / Math.max(1, maxLoad - minLoad)) * (topH - 18);
    const botTop = topH + gapY;
    const yTsb = (v: number) => botTop + 6 + (1 - (v - minTsb) / Math.max(1, maxTsb - minTsb)) * (botH - 12);

    const ctlPath = result.days
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xDay(i).toFixed(1)},${yLoad(d.ctl).toFixed(1)}`)
      .join(' ');
    const atlPath = result.days
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xDay(i).toFixed(1)},${yLoad(d.atl).toFixed(1)}`)
      .join(' ');
    const tsbPath = result.days
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xDay(i).toFixed(1)},${yTsb(d.tsb).toFixed(1)}`)
      .join(' ');

    return { maxVol, minLoad, maxLoad, minTsb, maxTsb, xDay, yLoad, yTsb, ctlPath, atlPath, tsbPath, botTop };
  }, [result, plotW, topH, botH, gapY, pL]);

  const riskColor =
    result.boneStressRisk === 'HIGH'
      ? 'text-[#B83A24] dark:text-[#F07A65]'
      : result.boneStressRisk === 'MODERATE'
        ? 'text-[#B45309] dark:text-[#FBBF24]'
        : 'text-[#1E4D36] dark:text-[#86EFAC]';

  const deltaLabel =
    result.deltaSecsVsCurrent === 0
      ? 'On current fitness'
      : result.deltaSecsVsCurrent < 0
        ? `${Math.abs(result.deltaSecsVsCurrent)}s faster`
        : `+${result.deltaSecsVsCurrent}s slower`;

  const sliderStyle = (val: number, min: number, max: number) =>
    ({
      '--control-value': String(val),
      '--attr-min': String(min),
      '--attr-max': String(max),
    }) as React.CSSProperties;

  return (
    <section
      data-testid="interactive-taper-simulator"
      className="mr-open-surface mr-mobile-flat-card p-3.5 sm:p-5 pb-8 max-md:pb-28 space-y-4 max-md:border-t max-md:border-[#DDD8CC] dark:max-md:border-[#2A2F2D]"
    >
      {/* Header + Underline Distance Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#DDD8CC] dark:border-[#2A2F2D]">
        <div>
          <div className="font-mono text-[11px] font-bold tracking-[0.06em] uppercase text-[#57544D] dark:text-[#A39E93]">
            Race Taper &amp; Volume Simulator
          </div>
          <div className="text-[12px] text-[#57544D] dark:text-[#A39E93] mt-0.5">
            Project race-day fitness, freshness &amp; ramp risk
          </div>
        </div>
        <div role="tablist" aria-label="Target race distance" className="flex items-center gap-1 md:gap-3.5">
          {DISTANCE_TABS.map((t) => {
            const active = distanceId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`taper-dist-${t.id}`}
                onClick={() => setDistanceId(t.id)}
                className={`min-h-[44px] min-w-[44px] px-2 md:min-h-[34px] md:min-w-0 md:px-0 border-t-0 border-l-0 border-r-0 border-b-2 text-[12px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                  active
                    ? 'border-[#B83A24] text-[#121413] dark:text-[#F6F3EC]'
                    : 'border-transparent text-[#57544D] dark:text-[#A39E93]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Column Canonical Hairline KPI Readout */}
      <div className="grid grid-cols-3 divide-x divide-[#DDD8CC] dark:divide-[#2A2F2D] pb-3 border-b border-[#E6E1D6] dark:border-[#252A28] tabular-nums">
        <div className="pr-2.5">
          <div className="font-mono text-[11px] font-bold uppercase text-[#57544D] dark:text-[#A39E93]">
            <span className="md:hidden">Finish</span>
            <span className="hidden md:inline">Projected Finish</span>
          </div>
          <div
            data-testid="taper-projected-finish"
            className="font-display font-extrabold text-[26px] sm:text-[34px] leading-none text-[#121413] dark:text-[#F6F3EC] mt-0.5"
          >
            {result.predictedRaceFormatted}
          </div>
          <div
            className={`font-mono text-[11px] font-semibold mt-0.5 ${
              result.deltaSecsVsCurrent <= 0
                ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                : 'text-[#B83A24] dark:text-[#F07A65]'
            }`}
          >
            {deltaLabel}
          </div>
        </div>
        <div className="px-2.5">
          <div className="font-mono text-[11px] font-bold uppercase text-[#57544D] dark:text-[#A39E93]">
            <span className="md:hidden">Freshness</span>
            <span className="hidden md:inline">Race-Day Form</span>
          </div>
          <div className="font-display font-extrabold text-[26px] sm:text-[34px] leading-none text-[#1E4D36] dark:text-[#86EFAC] mt-0.5">
            {result.raceDayTsb >= 0 ? '+' : ''}
            {result.raceDayTsb.toFixed(1)}
          </div>
          <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] mt-0.5 truncate">
            {result.readinessLabel}
            <span className="hidden sm:inline"> · CTL {result.raceDayCtl.toFixed(0)}</span>
          </div>
        </div>
        <div className="pl-2.5">
          <div className="font-mono text-[11px] font-bold uppercase text-[#57544D] dark:text-[#A39E93]">
            <span className="md:hidden">Build Caution</span>
            <span className="hidden md:inline">Bone Risk</span>
          </div>
          <div className={`font-display font-extrabold text-[26px] sm:text-[34px] leading-none mt-0.5 ${riskColor}`}>
            {result.boneStressRisk === 'LOW'
              ? 'Low'
              : result.boneStressRisk === 'MODERATE'
                ? 'Mod'
                : 'High'}
          </div>
          <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] mt-0.5">
            <span className="md:hidden">+{Math.round(result.maxWeeklyRampPct)}%/wk jump</span>
            <span className="hidden md:inline">Max +{result.maxWeeklyRampPct.toFixed(1)}%/wk</span>
          </div>
        </div>
      </div>

      {/* Controls Grid: Native Brand-Consistent Sliders + Taper Length Pills */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-x-5 gap-y-2.5">
        <div>
          <div className="flex items-center justify-between text-[11.5px]">
            <label htmlFor={`${formId}-weeks`} className="font-semibold text-[#121413] dark:text-[#F6F3EC]">
              Weeks to Race
            </label>
            <span className="font-mono font-bold text-[#B83A24] dark:text-[#F07A65] tabular-nums">
              {weeksToRace} wks
            </span>
          </div>
          <input
            id={`${formId}-weeks`}
            data-testid="taper-slider-weeks"
            type="range"
            min={2}
            max={16}
            step={1}
            value={weeksToRace}
            aria-valuetext={`${weeksToRace} weeks to race`}
            onChange={(e) => {
              const next = Number(e.target.value);
              setWeeksToRace(next);
              if (taperWeeks >= next) setTaperWeeks(Math.max(1, next - 1) as 1 | 2 | 3);
            }}
            style={sliderStyle(weeksToRace, 2, 16)}
            className="mr-range-slider min-h-[44px] md:min-h-0"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-[11.5px]">
            <label htmlFor={`${formId}-peak`} className="font-semibold text-[#121413] dark:text-[#F6F3EC]">
              Peak Volume
            </label>
            <span className="font-mono font-bold text-[#B83A24] dark:text-[#F07A65] tabular-nums">
              {peakVolumeUnits} {distanceUnit}/wk
            </span>
          </div>
          <input
            id={`${formId}-peak`}
            data-testid="taper-slider-peak"
            type="range"
            min={minPeakUnits}
            max={maxPeakUnits}
            step={1}
            value={peakVolumeUnits}
            aria-valuetext={`${peakVolumeUnits} ${distanceUnit} per week peak volume`}
            onChange={(e) => setPeakVolumeUnits(Number(e.target.value))}
            style={sliderStyle(peakVolumeUnits, minPeakUnits, maxPeakUnits)}
            className="mr-range-slider min-h-[44px] md:min-h-0"
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <label htmlFor={`${formId}-cut`} className="font-semibold text-[#121413] dark:text-[#F6F3EC]">
              Taper Cutback
            </label>
            <span className="font-mono font-bold text-[#B83A24] dark:text-[#F07A65] tabular-nums">
              -{taperReductionPct}% · {taperWeeks}w
            </span>
          </div>
          <input
            id={`${formId}-cut`}
            data-testid="taper-slider-cutback"
            type="range"
            min={20}
            max={55}
            step={5}
            value={taperReductionPct}
            aria-valuetext={`${taperReductionPct} percent taper reduction`}
            onChange={(e) => setTaperReductionPct(Number(e.target.value))}
            style={sliderStyle(taperReductionPct, 20, 55)}
            className="mr-range-slider min-h-[44px] md:min-h-0"
          />
        </div>
      </div>

      {/* Taper Length Pill Selector + Live Scrubber Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5">
          <span className="font-mono uppercase text-[11px] font-bold text-[#57544D] dark:text-[#A39E93] mr-1">
            Taper Length
          </span>
          {([1, 2, 3] as const).map((tw) => {
            const disabled = tw >= weeksToRace;
            const active = taperWeeks === tw;
            return (
              <button
                key={tw}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => setTaperWeeks(tw)}
                className={`min-h-[44px] min-w-[44px] md:min-h-[30px] md:min-w-0 px-3 rounded-full font-mono text-[11px] font-bold cursor-pointer transition-colors disabled:opacity-35 ${
                  active
                    ? 'bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413]'
                    : 'bg-[#EDE9DF] dark:bg-[#1E2220] text-[#57544D] dark:text-[#A39E93]'
                }`}
              >
                {tw}w
              </button>
            );
          })}
        </div>

        {activeWeek && (
          <div className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            <strong className="text-[#121413] dark:text-[#F6F3EC]">
              W{activeWeek.weekNum} ({activeWeek.phase})
            </strong>{' '}
            · {(activeWeek.plannedMeters / metersPerUnit).toFixed(1)} {distanceUnit} ·{' '}
            <span className="md:hidden">Fitness</span>
            <span className="hidden md:inline">CTL</span> {activeWeek.endCtl.toFixed(1)} ·{' '}
            <span className="md:hidden">Fresh</span>
            <span className="hidden md:inline">Form</span>{' '}
            {activeWeek.endTsb >= 0 ? '+' : ''}
            {activeWeek.endTsb.toFixed(1)}
          </div>
        )}
      </div>

      {/* Dual-Panel Projected Load & Race-Day Freshness Chart */}
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${totalH}`}
          className="w-full h-auto block select-none touch-pan-y"
          role="img"
          aria-label="Projected weekly volume, CTL, ATL, and race-day TSB taper curve"
          onPointerLeave={() => setHoverWeekIdx(null)}
        >
          {/* Top panel background grid */}
          {[chartMath.maxLoad, Math.round((chartMath.maxLoad + chartMath.minLoad) / 2), chartMath.minLoad].map((v) => (
            <g key={v}>
              <line
                x1={pL}
                x2={W - pR}
                y1={chartMath.yLoad(v)}
                y2={chartMath.yLoad(v)}
                stroke="currentColor"
                className="text-[#DDD8CC] dark:text-[#2A2F2D]"
                strokeWidth={0.75}
                strokeDasharray="2 3"
              />
              <text
                x={pL - 5}
                y={chartMath.yLoad(v) + 4}
                textAnchor="end"
                fontSize={svgFontSize}
                className="fill-[#57544D] dark:fill-[#A39E93] font-mono"
              >
                {v}
              </text>
            </g>
          ))}

          {/* Weekly volume bars */}
          {result.weeks.map((wk, idx) => {
            const slotW = plotW / result.weeks.length;
            const barW = Math.max(6, slotW - 5);
            const x = pL + idx * slotW + (slotW - barW) / 2;
            const h = (wk.plannedMeters / chartMath.maxVol) * (topH - 22);
            const y = topH - 6 - h;
            const fill =
              wk.phase === 'TAPER'
                ? '#B83A24'
                : wk.phase === 'DELOAD'
                  ? '#1E4D36'
                  : '#D6D0C2';
            return (
              <g
                key={wk.weekNum}
                onPointerEnter={() => setHoverWeekIdx(idx)}
                onClick={() => setHoverWeekIdx(idx)}
                className="cursor-crosshair"
              >
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={Math.max(4, h)}
                  rx={2}
                  fill={fill}
                  opacity={hoverWeekIdx === idx ? 0.65 : wk.phase === 'TAPER' ? 0.28 : 0.42}
                />
                {(!isMobile ||
                  idx === 0 ||
                  idx === result.weeks.length - 1 ||
                  result.weeks.length <= 7 ||
                  idx % 2 === 0) && (
                  <text
                    x={x + barW / 2}
                    y={totalH - 6}
                    textAnchor="middle"
                    fontSize={svgFontSize}
                    className={`font-mono ${
                      idx === result.weeks.length - 1
                        ? 'fill-[#B83A24] dark:fill-[#F07A65] font-bold'
                        : 'fill-[#57544D] dark:fill-[#A39E93]'
                    }`}
                  >
                    {idx === result.weeks.length - 1 ? 'RACE' : `W${wk.weekNum}`}
                  </text>
                )}
              </g>
            );
          })}

          {/* ATL (dashed clay) & CTL (solid pine) */}
          <path
            d={chartMath.atlPath}
            fill="none"
            stroke="#B83A24"
            strokeWidth={1.6}
            strokeDasharray="4 3"
          />
          <path d={chartMath.ctlPath} fill="none" stroke="#1E4D36" strokeWidth={2.4} />

          {/* Bottom panel: Optimal +5..+20 green freshness zone + zero baseline */}
          <rect
            x={pL}
            y={chartMath.yTsb(20)}
            width={plotW}
            height={Math.max(4, chartMath.yTsb(5) - chartMath.yTsb(20))}
            fill="#1E4D36"
            opacity={0.1}
          />
          <line
            x1={pL}
            x2={W - pR}
            y1={chartMath.yTsb(0)}
            y2={chartMath.yTsb(0)}
            stroke="currentColor"
            className="text-[#8A8478] dark:text-[#4B504D]"
            strokeWidth={0.85}
            strokeDasharray="3 3"
          />
          <text
            x={pL - 5}
            y={chartMath.yTsb(0) + 4}
            textAnchor="end"
            fontSize={svgFontSize}
            className="fill-[#57544D] dark:fill-[#A39E93] font-mono"
          >
            0
          </text>
          <path d={chartMath.tsbPath} fill="none" stroke="#1E4D36" strokeWidth={1.9} />

          {/* Race-day freshness pin */}
          <circle
            cx={chartMath.xDay(result.days.length - 1)}
            cy={chartMath.yTsb(result.raceDayTsb)}
            r={4.2}
            fill="#B83A24"
            stroke="#F6F3EC"
            strokeWidth={1.6}
          />
        </svg>
      </div>
    </section>
  );
};
