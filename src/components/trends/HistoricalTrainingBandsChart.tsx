import React, { useMemo, useState } from 'react';
import type { AthleteProfile, DistanceUnit, UnifiedActivity } from '../../types';
import { computeHistoricalTrainingBands } from '../../physiology/retrospectivePerformanceEngine';
import { formatPace } from '../../utils/formatters';

export interface HistoricalTrainingBandsChartProps {
  activities: UnifiedActivity[];
  athleteProfile?: AthleteProfile | null;
  distanceUnit?: DistanceUnit;
  inBentoCard?: boolean;
}

const ZONE_COLORS = ['#94A3B8', '#0D9488', '#D97706', '#EA580C', '#DC2626', '#7C3AED'];
const PACE_LABELS = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6'];
const GRADE_LABELS = ['≤−4%', '−4–−1.5', 'Flat', '+1.5–4', '+4–7', '≥7%'];

export const HistoricalTrainingBandsChart: React.FC<HistoricalTrainingBandsChartProps> = ({
  activities,
  athleteProfile,
  distanceUnit = 'mi',
  inBentoCard = false,
}) => {
  const [mode, setMode] = useState<'PACE' | 'HR' | 'GRADE'>('PACE');
  const [granularity, setGranularity] = useState<'MONTHLY' | 'WEEKLY'>('MONTHLY');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const buckets = useMemo(
    () =>
      computeHistoricalTrainingBands(activities, {
        mode,
        granularity,
        maxBuckets: granularity === 'MONTHLY' ? 18 : 20,
        athleteProfile,
      }),
    [activities, mode, granularity, athleteProfile]
  );

  if (buckets.length === 0) return null;

  const labels = mode === 'GRADE' ? GRADE_LABELS : PACE_LABELS;
  const avgPct = labels.map((_, zi) =>
    Math.round(buckets.reduce((s, b) => s + b.zonePct[zi], 0) / buckets.length)
  );
  const ltPace = athleteProfile?.thresholdPaceSecsPerKm || 245;
  const lthr = Math.round(athleteProfile?.runLthr || 172);
  const anchorSubtitle =
    mode === 'PACE'
      ? `Pace zones · ${formatPace(ltPace, distanceUnit)} LT2`
      : mode === 'HR'
        ? `HR zones · ${lthr} bpm LTHR`
        : 'Terrain grade · % slope';

  const W = inBentoCard ? 560 : 980;
  const H = inBentoCard ? 196 : 176;
  const pL = 44;
  const pR = 14;
  const pT = 12;
  const pB = 26;
  const pw = W - pL - pR;
  const ph = H - pT - pB;
  const slotW = pw / buckets.length;

  const hov = hoverIdx !== null ? buckets[hoverIdx] : null;

  return (
    <section
      data-testid="historical-training-bands"
      className={
        inBentoCard
          ? 'flex flex-col h-full justify-between space-y-3'
          : 'py-4 border-b border-[#CFC9BC] dark:border-[#2C312E] space-y-2.5'
      }
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[13.5px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
              Training Bands
            </h3>
            <p
              data-testid="training-bands-anchor"
              className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums"
            >
              {anchorSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 text-[11.5px]">
              {(['PACE', 'HR', 'GRADE'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  data-testid={`training-bands-mode-${m.toLowerCase()}`}
                  aria-pressed={mode === m}
                  onClick={() => setMode(m)}
                  className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full font-semibold cursor-pointer ${
                    mode === m
                      ? 'bg-[#B83A24] text-white'
                      : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {m === 'PACE' ? 'Pace' : m === 'HR' ? 'HR' : 'Grade'}
                </button>
              ))}
            </div>
            <div
              role="group"
              aria-label="Training bands granularity"
              className="inline-flex p-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] bg-[#EDE9DF] dark:bg-[#1A1D1B] text-[10.5px]"
            >
              {(['MONTHLY', 'WEEKLY'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={granularity === g}
                  onClick={() => setGranularity(g)}
                  className={`min-h-[44px] sm:min-h-[24px] px-2.5 rounded-full font-semibold cursor-pointer transition-colors ${
                    granularity === g
                      ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                      : 'text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                  }`}
                >
                  {g === 'MONTHLY' ? 'Monthly' : 'Weekly'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-[#2C2A26] dark:text-[#D6D1C7]">
          {labels.map((lbl, zi) => (
            <span key={lbl} className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="w-2.5 h-2.5 inline-block rounded-[1px]" style={{ backgroundColor: ZONE_COLORS[zi] }} />
              {lbl} {avgPct[zi]}%
            </span>
          ))}
        </div>
      </div>

      <div className={!inBentoCard && buckets.length <= 3 ? 'relative max-w-[440px]' : 'relative w-full'}>
        <svg
          viewBox={`0 0 ${!inBentoCard && buckets.length <= 3 ? 420 : W} ${H}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`Historical training bands by ${mode.toLowerCase()}`}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {(() => {
            const effW = !inBentoCard && buckets.length <= 3 ? 420 : W;
            const effPw = effW - pL - pR;
            const effSlotW = effPw / buckets.length;
            const effBw = Math.min(inBentoCard ? 68 : 64, Math.max(16, effSlotW - 10));
            return (
              <>
                {[0, 50, 100].map((pct) => {
                  const y = pT + ph - (pct / 100) * ph;
                  return (
                    <g key={pct}>
                      <line x1={pL} y1={y} x2={effW - pR} y2={y} stroke="currentColor" className="text-[#E2DDD1] dark:text-[#2C312E]" />
                      <text x={pL - 6} y={y + 4} textAnchor="end" fontSize="12" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                        {pct}%
                      </text>
                    </g>
                  );
                })}
                {buckets.map((b, i) => {
                  const x = pL + i * effSlotW + (effSlotW - effBw) / 2;
                  let curY = pT + ph;
                  const isHov = hoverIdx === i;
                  const showLabel =
                    buckets.length <= (inBentoCard ? 7 : 12) ||
                    i % (inBentoCard && buckets.length > 10 ? 3 : 2) === 0 ||
                    i === buckets.length - 1;
                  return (
                    <g
                      key={b.key}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoverIdx(i)}
                      onClick={() => setHoverIdx(i)}
                    >
                      <rect x={x - 3} y={pT} width={effBw + 6} height={ph} fill="transparent" />
                      {b.zonePct.map((pct, zi) => {
                        const h = (pct / 100) * ph;
                        curY -= h;
                        return h > 0.2 ? (
                          <rect
                            key={zi}
                            x={x}
                            y={curY}
                            width={effBw}
                            height={h}
                            fill={ZONE_COLORS[zi]}
                            opacity={hoverIdx === null || isHov ? 0.94 : 0.45}
                          />
                        ) : null;
                      })}
                      {showLabel && (
                        <text x={x + effBw / 2} y={H - 5} textAnchor="middle" fontSize="11.5" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                          {b.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </>
            );
          })()}
        </svg>

        {hov && hoverIdx !== null && (
          <div
            data-testid="training-bands-hover-tooltip"
            className="pointer-events-none absolute top-1 z-20 rounded-[5px] bg-[#121413] text-[#F6F3EC] border-t-2 border-[#B83A24] px-3 py-2 text-[10.5px] font-mono tabular-nums shadow-lg max-w-[240px]"
            style={{
              left: hoverIdx > buckets.length * 0.5 ? undefined : `min(calc(${((pL + (hoverIdx + 0.5) * slotW) / W) * 100}% + 10px), calc(100% - 210px))`,
              right: hoverIdx > buckets.length * 0.5 ? '8px' : undefined,
            }}
          >
            <div className="font-bold text-[#D8FF2A] mb-1 whitespace-nowrap">
              {hov.label} · {(hov.totalSecs / 3600).toFixed(1)} hrs ({hov.sessionCount})
            </div>
            <div className="grid grid-cols-3 gap-x-3 gap-y-0.5 whitespace-nowrap">
              {labels.map((lbl, zi) => (
                <span key={lbl}>
                  <span className="inline-block w-2 h-2 mr-1" style={{ backgroundColor: ZONE_COLORS[zi] }} />
                  {lbl} {hov.zonePct[zi]}%
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
