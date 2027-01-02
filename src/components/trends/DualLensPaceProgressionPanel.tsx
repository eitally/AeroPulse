import React, { useMemo, useState } from 'react';
import type {
  AthleteProfile,
  DistanceUnit,
  DualLensPeakPoint,
  TargetGoal,
  UnifiedActivity,
} from '../../types';
import { computeDualLensPaceProgression } from '../../physiology/retrospectivePerformanceEngine';
import { computeAthleteRacePredictions } from '../../physiology/athleteRacePredictorEngine';
import { formatPace, formatStopwatch } from '../../utils/formatters';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';

export interface DualLensPaceProgressionPanelProps {
  activities: UnifiedActivity[];
  athleteProfile?: AthleteProfile | null;
  targetGoals?: TargetGoal[];
  distanceUnit: DistanceUnit;
  onInspectNinetyDayPeak?: (activityId: string) => void;
}

const fmtMinSec = (secs: number) => {
  const s = Math.max(0, Math.round(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const DualLensPaceProgressionPanel: React.FC<DualLensPaceProgressionPanelProps> = ({
  activities,
  athleteProfile,
  targetGoals = [],
  distanceUnit,
  onInspectNinetyDayPeak,
}) => {
  const isMobile = useIsMobileViewport(768);
  const [lens, setLens] = useState<'DUAL' | 'PEAK' | 'AEROBIC'>('DUAL');
  const [adjustGrade, setAdjustGrade] = useState(true);
  const [adjustHeat, setAdjustHeat] = useState(true);
  const [adjustSurface, setAdjustSurface] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverAeroIdx, setHoverAeroIdx] = useState<number | null>(null);

  const result = useMemo(
    () =>
      computeDualLensPaceProgression(activities, {
        athleteProfile,
        targetGoals,
        distanceUnit,
        adjustGrade,
        adjustHeat,
        adjustSurface,
      }),
    [activities, athleteProfile, targetGoals, distanceUnit, adjustGrade, adjustHeat, adjustSurface]
  );

  // Align 5K / 10K equivalents with Overview's canonical race predictor so screens agree to the second.
  const canonicalPredictions = useMemo(
    () =>
      computeAthleteRacePredictions({
        activities,
        athleteProfile,
        targetGoals,
      }),
    [activities, athleteProfile, targetGoals]
  );
  const canonical5kSecs = canonicalPredictions.predictions.find((p) => p.id === '5k')?.predictedSecs ?? result.equiv5kSecs;
  const canonical10kSecs = canonicalPredictions.predictions.find((p) => p.id === '10k')?.predictedSecs ?? result.equiv10kSecs;

  const peaks = result.peakPoints;
  const aero = result.aerobicPoints;

  if (peaks.length === 0 && aero.length === 0) {
    return (
      <section className="py-5 border-b border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#57544D] dark:text-[#A39E93]">
        Log running efforts or import official meet marks (Athletic.net, TFRRS, FAT) to unlock normalized progression trends.
      </section>
    );
  }

  const allDates = [
    ...peaks.map((p) => p.date),
    ...aero.map((a) => a.date),
  ].sort();
  const minMs = new Date(`${allDates[0]}T12:00:00Z`).getTime();
  const maxMs = Math.max(minMs + 86_400_000 * 14, new Date(`${allDates[allDates.length - 1]}T12:00:00Z`).getTime());
  const spanMs = Math.max(1, maxMs - minMs);

  const peakVals = peaks.map((p) => p.adjustedMileEquivSecs);
  if (result.goalTargetMileSecs) peakVals.push(result.goalTargetMileSecs);
  const minPeak = Math.max(200, Math.floor(((peakVals.length ? Math.min(...peakVals) : 330) - 10) / 10) * 10);
  const maxPeak = Math.ceil(((peakVals.length ? Math.max(...peakVals) : 440) + 10) / 10) * 10;

  const aeroFactor = distanceUnit === 'km' ? 1 : 1.609344;
  const aeroVals = aero.map((a) => a.gapAtRefHrSecsKm * aeroFactor);
  const minAero = aeroVals.length ? Math.floor((Math.min(...aeroVals) - 12) / 10) * 10 : 420;
  const maxAero = aeroVals.length ? Math.ceil((Math.max(...aeroVals) + 12) / 10) * 10 : 600;

  const W = isMobile ? 360 : 980;
  const H = isMobile ? 220 : 264;
  const pL = isMobile ? 44 : 60;
  const pR = isMobile ? 54 : 78;
  const pT = isMobile ? 24 : 26;
  const pB = isMobile ? 28 : 28;
  const pw = W - pL - pR;
  const ph = H - pT - pB;
  const svgFont = isMobile ? 11.5 : 11;

  const xOfDate = (iso: string) =>
    pL + ((new Date(`${iso}T12:00:00Z`).getTime() - minMs) / spanMs) * pw;
  const yL = (sec: number) => pT + ((sec - minPeak) / Math.max(10, maxPeak - minPeak)) * ph; // faster top
  const yR = (sec: number) => pT + ((sec - minAero) / Math.max(10, maxAero - minAero)) * ph;

  const showPeak = lens === 'DUAL' || lens === 'PEAK';
  const showAero = lens === 'DUAL' || lens === 'AEROBIC';

  const aeroPath =
    showAero && aero.length >= 2
      ? aero
          .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOfDate(pt.date).toFixed(1)},${yR(pt.gapAtRefHrSecsKm * aeroFactor).toFixed(1)}`)
          .join(' ')
      : '';

  const hovPeak: DualLensPeakPoint | null =
    showPeak && hoverIdx !== null && peaks[hoverIdx] ? peaks[hoverIdx] : null;
  const hovAero =
    !showPeak && showAero && hoverAeroIdx !== null && aero[hoverAeroIdx] ? aero[hoverAeroIdx] : null;

  const xTicks = (() => {
    const out: Array<{ f: number; label: string }> = [];
    const seen = new Set<string>();
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const iso = new Date(minMs + f * spanMs).toISOString().slice(0, 10);
      const lbl = spanMs < 60 * 86_400_000 ? iso.slice(5) : iso.slice(0, 7);
      if (seen.has(lbl)) continue;
      seen.add(lbl);
      out.push({ f, label: lbl });
    }
    return out;
  })();

  const handleSvgMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    if (!showPeak && showAero && aero.length > 0) {
      let bestI = 0;
      let bestDist = Infinity;
      aero.forEach((a, i) => {
        const d = Math.abs(xOfDate(a.date) - px);
        if (d < bestDist) {
          bestDist = d;
          bestI = i;
        }
      });
      setHoverIdx(null);
      setHoverAeroIdx(bestI);
      return;
    }
    if (peaks.length === 0) return;
    let bestI = 0;
    let bestDist = Infinity;
    peaks.forEach((p, i) => {
      const d = Math.abs(xOfDate(p.date) - px);
      if (d < bestDist) {
        bestDist = d;
        bestI = i;
      }
    });
    setHoverAeroIdx(null);
    setHoverIdx(bestI);
  };

  return (
    <section
      data-testid="dual-lens-pace-progression"
      className="space-y-3"
    >
      {/* Hairline KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#CFC9BC] dark:border-[#2C312E] pb-3 gap-y-3">
        <div className="pr-4 lg:border-r border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">
            <span className="md:hidden">Speed trend</span>
            <span className="hidden md:inline">Peak Frontier · Mile Eq</span>
          </div>
          <div className="font-display font-extrabold text-[26px] sm:text-[32px] leading-none text-[#121413] dark:text-[#F6F3EC] tabular-nums mt-0.5">
            {result.startMileEquivSecs && result.currentMileEquivSecs
              ? fmtMinSec(result.startMileEquivSecs) === fmtMinSec(result.currentMileEquivSecs)
                ? fmtMinSec(result.currentMileEquivSecs)
                : `${fmtMinSec(result.startMileEquivSecs)} → ${fmtMinSec(result.currentMileEquivSecs)}`
              : '—'}
          </div>
          {result.peakSlopeSecsPer90d !== null ? (
            <div className="text-[11px] font-semibold text-[#9E2E1A] dark:text-[#F07A65] mt-1 tabular-nums">
              {result.peakSlopeSecsPer90d > 0 ? '+' : ''}{result.peakSlopeSecsPer90d}s / 90d
              <span className="hidden md:inline">
                {result.peakRSquared !== null ? ` (r²=${result.peakRSquared})` : ''}
              </span>
            </div>
          ) : (
            result.startMileEquivSecs &&
            result.currentMileEquivSecs &&
            peaks.length >= 2 && (
              <div className="text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93] mt-1 tabular-nums">
                Observed · {peaks.length} efforts
              </div>
            )
          )}
        </div>
        <div className="lg:px-4 lg:border-r border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">
            {result.goalTargetLabel ? `${result.goalTargetLabel} Projection` : '5K Equivalent'}
          </div>
          <div className="font-display font-extrabold text-[26px] sm:text-[32px] leading-none text-[#121413] dark:text-[#F6F3EC] tabular-nums mt-0.5">
            {result.projectedGoalWindowLabel || (canonical5kSecs ? formatStopwatch(canonical5kSecs) : '—')}
          </div>
          <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] mt-1 tabular-nums">
            {canonical10kSecs ? `10K eq ${formatStopwatch(canonical10kSecs)}` : 'Current curve'}
          </div>
        </div>
        <div className="pr-4 lg:px-4 lg:border-r border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">
            <span className="md:hidden">Easy pace @ {result.refHrBpm} bpm</span>
            <span className="hidden md:inline">Aerobic Base · GAP @ {result.refHrBpm} bpm</span>
          </div>
          <div className="font-display font-extrabold text-[26px] sm:text-[32px] leading-none text-[#121413] dark:text-[#F6F3EC] tabular-nums mt-0.5">
            {result.aerobicStartGapSecsKm && result.aerobicCurrentGapSecsKm
              ? formatPace(result.aerobicStartGapSecsKm, distanceUnit).replace(`/${distanceUnit}`, '') ===
                formatPace(result.aerobicCurrentGapSecsKm, distanceUnit).replace(`/${distanceUnit}`, '')
                ? formatPace(result.aerobicCurrentGapSecsKm, distanceUnit)
                : `${formatPace(result.aerobicStartGapSecsKm, distanceUnit).replace(`/${distanceUnit}`, '')} → ${formatPace(result.aerobicCurrentGapSecsKm, distanceUnit).replace(`/${distanceUnit}`, '')}`
              : '—'}
          </div>
          <div className="text-[11px] font-semibold text-[#1E4D36] dark:text-[#86EFAC] mt-1 tabular-nums">
            {result.aerobicStartGapSecsKm && result.aerobicCurrentGapSecsKm
              ? `${result.aerobicCurrentGapSecsKm <= result.aerobicStartGapSecsKm ? '−' : '+'}${Math.round(Math.abs(result.aerobicCurrentGapSecsKm - result.aerobicStartGapSecsKm) * aeroFactor)}s /${distanceUnit}`
              : 'Watch HR runs ≥ 20 min'}
          </div>
        </div>
        <div className="lg:pl-4">
          <div className="text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">
            <span className="md:hidden">Race score</span>
            <span className="hidden md:inline">Adjusted VDOT</span>
          </div>
          <div className="font-display font-extrabold text-[26px] sm:text-[32px] leading-none text-[#121413] dark:text-[#F6F3EC] tabular-nums mt-0.5">
            {result.currentVdot ? result.currentVdot.toFixed(1) : '—'}
          </div>
          <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] mt-1">
            {(() => {
              const officialCount = peaks.filter((p) => p.isOfficialMeet).length;
              return `${officialCount} official mark${officialCount === 1 ? '' : 's'}`;
            })()}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <strong className="text-[13.5px] font-extrabold text-[#121413] dark:text-[#F6F3EC] mr-1">
            <span className="md:hidden">Speed &amp; easy pace</span>
            <span className="hidden md:inline">Normalized Progression</span>
          </strong>
          {(['DUAL', 'PEAK', 'AEROBIC'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={lens === mode}
              onClick={() => setLens(mode)}
              className={`min-h-[44px] sm:min-h-[24px] min-w-[44px] px-3 rounded-full font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                lens === mode
                  ? 'bg-[#B83A24] text-white'
                  : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
              }`}
            >
              {mode === 'DUAL' ? (
                'Both'
              ) : mode === 'PEAK' ? (
                <>
                  <span className="md:hidden">Peak</span>
                  <span className="hidden md:inline">Peak Frontier</span>
                </>
              ) : (
                <>
                  <span className="md:hidden">Base</span>
                  <span className="hidden md:inline">Aerobic Base</span>
                </>
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <button
            type="button"
            aria-pressed={adjustGrade}
            onClick={() => setAdjustGrade((v) => !v)}
            className={`min-h-[44px] sm:min-h-[24px] px-1 border-b-[1.5px] whitespace-nowrap cursor-pointer font-semibold ${
              adjustGrade
                ? 'border-[#1E4D36] text-[#1E4D36] dark:border-[#86EFAC] dark:text-[#86EFAC]'
                : 'border-transparent text-[#57544D] dark:text-[#A39E93] line-through'
            }`}
          >
            <span className="md:hidden">Hills</span>
            <span className="hidden md:inline">Grade GAP</span>
          </button>
          <button
            type="button"
            aria-pressed={adjustHeat}
            onClick={() => setAdjustHeat((v) => !v)}
            className={`min-h-[44px] sm:min-h-[24px] px-1 border-b-[1.5px] whitespace-nowrap cursor-pointer font-semibold ${
              adjustHeat
                ? 'border-[#1E4D36] text-[#1E4D36] dark:border-[#86EFAC] dark:text-[#86EFAC]'
                : 'border-transparent text-[#57544D] dark:text-[#A39E93] line-through'
            }`}
          >
            Heat
          </button>
          <button
            type="button"
            aria-pressed={adjustSurface}
            onClick={() => setAdjustSurface((v) => !v)}
            className={`min-h-[44px] sm:min-h-[24px] px-1 border-b-[1.5px] whitespace-nowrap cursor-pointer font-semibold ${
              adjustSurface
                ? 'border-[#1E4D36] text-[#1E4D36] dark:border-[#86EFAC] dark:text-[#86EFAC]'
                : 'border-transparent text-[#57544D] dark:text-[#A39E93] line-through'
            }`}
          >
            Surface
          </button>
        </div>
      </div>

      {/* Inline Line/Shape Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[#57544D] dark:text-[#A39E93]">
        {showPeak && result.startMileEquivSecs && result.currentMileEquivSecs && peaks.length >= 2 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-[2.5px] bg-[#B83A24] inline-block" />
            <span className="md:hidden">Trend line</span>
            <span className="hidden md:inline">Peak OLS trend</span>
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="3.5" fill="#B83A24" /></svg> GPS effort
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="10" height="10" viewBox="0 0 10 10"><polygon points="5,0 10,5 5,10 0,5" fill="#B83A24" /></svg> Official Meet
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-[2.5px] bg-[#1E4D36] dark:bg-[#34D399] inline-block" />
          <span className="md:hidden">Easy pace</span>
          <span className="hidden md:inline">GAP @ {result.refHrBpm} bpm</span>
        </span>
        {result.goalTargetLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 border-t border-dashed border-[#121413] dark:border-[#F6F3EC] inline-block" /> Goal ({result.goalTargetLabel})
          </span>
        )}
      </div>

      {/* Interactive Dual-Axis SVG w/ Vertical Crosshair & Track Asphalt Datum Popover */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto block select-none touch-pan-y cursor-crosshair"
        role="img"
        aria-label="Dual-lens peak frontier and aerobic base progression chart"
        onPointerMove={handleSvgMove}
        onPointerDown={handleSvgMove}
        onPointerLeave={() => {
          setHoverIdx(null);
          setHoverAeroIdx(null);
        }}
      >
        {(isMobile ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => {
          const valL = minPeak + f * (maxPeak - minPeak);
          const y = yL(valL);
          const valR = minAero + f * (maxAero - minAero);
          return (
            <g key={f}>
              <line x1={pL} y1={y} x2={W - pR} y2={y} stroke="currentColor" className="text-[#E2DDD1] dark:text-[#2C312E]" />
              {showPeak && (
                <text x={pL - 6} y={y + 4} textAnchor="end" fontSize={svgFont} className="fill-[#9E2E1A] dark:fill-[#F07A65] tabular-nums">
                  {fmtMinSec(valL)}
                </text>
              )}
              {showAero && aero.length >= 2 && (
                <text x={W - pR + 8} y={y + 4} textAnchor="start" fontSize={svgFont} className="fill-[#1E4D36] dark:fill-[#86EFAC] tabular-nums">
                  {fmtMinSec(valR)}
                </text>
              )}
            </g>
          );
        })}
        {showPeak && (
          <text x={pL - 6} y={pT - 9} textAnchor="end" fontSize={svgFont} fontWeight="700" className="fill-[#9E2E1A] dark:fill-[#F07A65]">
            {isMobile ? 'PEAK' : 'MILE EQ'}
          </text>
        )}
        {showAero && aero.length >= 2 && (
          <text x={W - 4} y={pT - 9} textAnchor="end" fontSize={svgFont} fontWeight="700" className="fill-[#1E4D36] dark:fill-[#86EFAC]">
            {isMobile ? 'EASY' : `GAP@${result.refHrBpm}`}
          </text>
        )}

        {/* Target goal line */}
        {showPeak && result.goalTargetMileSecs && (
          <g>
            <line
              x1={pL}
              y1={yL(result.goalTargetMileSecs)}
              x2={W - pR}
              y2={yL(result.goalTargetMileSecs)}
              className="stroke-[#121413] dark:stroke-[#F6F3EC]"
              strokeWidth={1.2}
              strokeDasharray="6 4"
            />
            <text x={pL + 8} y={yL(result.goalTargetMileSecs) - 6} fontSize={svgFont} fontWeight="700" className="fill-[#121413] dark:fill-[#F6F3EC]">
              Goal: {result.goalTargetLabel}
            </text>
          </g>
        )}

        {/* Aerobic Base Curve */}
        {aeroPath && <path d={aeroPath} fill="none" className="stroke-[#1E4D36] dark:stroke-[#34D399]" strokeWidth={2.4} strokeLinejoin="round" />}

        {/* Peak Frontier Regression Line */}
        {showPeak && result.startMileEquivSecs && result.currentMileEquivSecs && peaks.length >= 2 && (
          <line
            x1={xOfDate(peaks[0].date)}
            y1={yL(result.startMileEquivSecs)}
            x2={xOfDate(peaks[peaks.length - 1].date)}
            y2={yL(result.currentMileEquivSecs)}
            stroke="#B83A24"
            strokeWidth={2.4}
          />
        )}

        {/* Effort Markers (Diamonds for Official FAT / Athletic.net / TFRRS — Circles for GPS) */}
        {showPeak &&
          peaks.map((pt, i) => {
            const cx = xOfDate(pt.date);
            const cy = yL(pt.adjustedMileEquivSecs);
            const isHov = hoverIdx === i;
            return (
              <g
                key={pt.activityId}
                tabIndex={0}
                role="button"
                aria-label={`${pt.name} (${pt.date}), Mile eq ${fmtMinSec(pt.adjustedMileEquivSecs)}`}
                className="cursor-pointer focus:outline-none"
                onFocus={() => setHoverIdx(i)}
                onBlur={() => setHoverIdx(null)}
                onClick={() => onInspectNinetyDayPeak?.(pt.activityId)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onInspectNinetyDayPeak?.(pt.activityId);
                  }
                }}
              >
                {pt.isOfficialMeet ? (
                  <polygon
                    points={`${cx},${cy - (isHov ? 7.5 : 5.5)} ${cx + (isHov ? 7.5 : 5.5)},${cy} ${cx},${cy + (isHov ? 7.5 : 5.5)} ${cx - (isHov ? 7.5 : 5.5)},${cy}`}
                    fill="#B83A24"
                    className={isHov ? 'stroke-[#121413] dark:stroke-[#F6F3EC]' : 'stroke-[#F6F3EC]'}
                    strokeWidth={isHov ? 2 : 1.3}
                  />
                ) : (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHov ? 5.5 : 3.8}
                    fill="#B83A24"
                    opacity={isHov ? 1 : 0.78}
                    className={isHov ? 'stroke-[#121413] dark:stroke-[#F6F3EC]' : 'stroke-[#F6F3EC]'}
                    strokeWidth={isHov ? 2 : 1}
                  />
                )}
              </g>
            );
          })}

        {/* Deduplicated X-axis ticks */}
        {(isMobile ? xTicks.filter((_, idx) => idx === 0 || idx === xTicks.length - 1 || idx === Math.floor(xTicks.length / 2)) : xTicks).map((tk) => (
          <text
            key={`${tk.f}-${tk.label}`}
            x={pL + tk.f * pw}
            y={H - 8}
            textAnchor={tk.f === 0 ? 'start' : tk.f === 1 ? 'end' : 'middle'}
            fontSize={svgFont}
            className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
          >
            {tk.label}
          </text>
        ))}

        {/* Aerobic-only hover tooltip */}
        {hovAero && (() => {
          const cx = xOfDate(hovAero.date);
          const cy = yR(hovAero.gapAtRefHrSecsKm * aeroFactor);
          const bw = 236;
          const bh = 66;
          const bx = cx > W - pR - bw - 14 ? cx - bw - 12 : cx + 12;
          const by = Math.max(pT + 4, Math.min(pT + ph - bh, cy - 28));
          return (
            <g data-testid="dual-lens-hover-tooltip">
              <line x1={cx} y1={pT} x2={cx} y2={pT + ph} className="stroke-[#121413] dark:stroke-[#F6F3EC]" strokeWidth={1.1} strokeDasharray="3 3" opacity={0.65} />
              <circle cx={cx} cy={cy} r={4.5} className="fill-[#1E4D36] dark:fill-[#34D399]" stroke="#F6F3EC" strokeWidth={1.6} />
              <rect x={bx} y={by} width={bw} height={bh} rx={5} fill="#121413" />
              <rect x={bx} y={by} width={bw} height={3} rx={1} fill="#34D399" />
              <text x={bx + 10} y={by + 20} fontSize="11" fontWeight="700" fill="#F6F3EC">
                {hovAero.date} · {hovAero.name.slice(0, 22)}
              </text>
              <text x={bx + 10} y={by + 38} fontSize="11" fontWeight="700" fill="#D8FF2A" className="tabular-nums">
                GAP@{result.refHrBpm}: {fmtMinSec(hovAero.gapAtRefHrSecsKm * aeroFactor)} /{distanceUnit}
              </text>
              <text x={bx + 10} y={by + 54} fontSize="10.5" fill="#D6D1C7" className="tabular-nums">
                Avg HR {hovAero.avgHr} bpm · Raw {fmtMinSec(hovAero.gapSecsPerKm * aeroFactor)}
              </text>
            </g>
          );
        })()}

        {/* Peak Frontier Hover Crosshair & Datum Popover */}
        {hovPeak && (() => {
          const cx = xOfDate(hovPeak.date);
          const cy = yL(hovPeak.adjustedMileEquivSecs);
          const bw = 248;
          const bh = 90;
          const bx = cx > W - pR - bw - 14 ? cx - bw - 12 : cx + 12;
          const by = Math.max(pT + 4, Math.min(pT + ph - bh, cy - 36));
          return (
            <g data-testid="dual-lens-hover-tooltip">
              <line x1={cx} y1={pT} x2={cx} y2={pT + ph} className="stroke-[#121413] dark:stroke-[#F6F3EC]" strokeWidth={1.1} strokeDasharray="3 3" opacity={0.65} />
              <rect x={bx} y={by} width={bw} height={bh} rx={5} fill="#121413" />
              <rect x={bx} y={by} width={bw} height={3} rx={1} fill="#B83A24" />
              <text x={bx + 10} y={by + 19} fontSize="10.5" fontWeight="700" fill="#F6F3EC">
                {hovPeak.date} · {hovPeak.name.slice(0, 26)}
              </text>
              <text x={bx + 10} y={by + 37} fontSize="10" fill="#A39E93">Mile Eq:</text>
              <text x={bx + bw - 10} y={by + 37} textAnchor="end" fontSize="10.5" fontWeight="700" fill="#D8FF2A" className="tabular-nums">
                {fmtMinSec(hovPeak.adjustedMileEquivSecs)} (VDOT {hovPeak.adjustedVdot.toFixed(1)})
              </text>
              <text x={bx + 10} y={by + 53} fontSize="10" fill="#A39E93">Cond. Adj:</text>
              <text x={bx + bw - 10} y={by + 53} textAnchor="end" fontSize="9.5" fill="#F6F3EC">
                {hovPeak.adjustmentNote}
              </text>
              <text x={bx + 10} y={by + 71} fontSize="9.5" fill={hovPeak.isOfficialMeet ? '#F07A65' : '#86EFAC'}>
                {hovPeak.sourceLabel}
                {hovPeak.placeFinish ? ` · ${hovPeak.placeFinish}` : ''}
                {!hovPeak.hasHrTelemetry ? ' · Official (No HR)' : ''}
              </text>
              <text x={bx + bw - 10} y={by + 71} textAnchor="end" fontSize="9" fill="#A39E93">
                Click → 90d
              </text>
            </g>
          );
        })()}
      </svg>
    </section>
  );
};
