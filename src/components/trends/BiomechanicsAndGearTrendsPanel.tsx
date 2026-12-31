import React, { useMemo, useState } from 'react';
import type { AthleteGearItem, DistanceUnit, UnifiedActivity } from '../../types';
import { computeBiomechanicsAndGearTrends } from '../../physiology/retrospectivePerformanceEngine';
import { formatDistance } from '../../utils/formatters';

export interface BiomechanicsAndGearTrendsPanelProps {
  activities: UnifiedActivity[];
  gearItems?: AthleteGearItem[];
  distanceUnit: DistanceUnit;
}

export const BiomechanicsAndGearTrendsPanel: React.FC<BiomechanicsAndGearTrendsPanelProps> = ({
  activities,
  gearItems = [],
  distanceUnit,
}) => {
  const [hovCad, setHovCad] = useState<number | null>(null);
  const [hovDur, setHovDur] = useState<number | null>(null);

  const data = useMemo(
    () => computeBiomechanicsAndGearTrends(activities, gearItems, { distanceUnit }),
    [activities, gearItems, distanceUnit]
  );

  const renderMiniLine = (
    points: Array<{ label: string; value: number; detail: string }>,
    strokeClass: string,
    fillClass: string,
    unit: string,
    hovIdx: number | null,
    setHov: (i: number | null) => void
  ) => {
    if (points.length < 2) {
      return (
        <div className="py-5 text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
          {points.length === 1
            ? `${points[0].label}: ${points[0].detail} — log more varied runs to plot a curve.`
            : 'Insufficient samples yet.'}
        </div>
      );
    }
    const vals = points.map((p) => p.value);
    const span = Math.max(...vals) - Math.min(...vals);
    if (span === 0) {
      return (
        <div className="py-5 text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
          Steady at <strong>{vals[0]}{unit}</strong> across {points.length} buckets (zero variance).
        </div>
      );
    }
    const minV = Math.floor(Math.min(...vals) - 2);
    const maxV = Math.ceil(Math.max(...vals) + 2);
    const W = 320;
    const H = 132;
    const pL = 40;
    const pR = 12;
    const pT = 14;
    const pB = 24;
    const pw = W - pL - pR;
    const ph = H - pT - pB;
    const xOf = (i: number) => pL + (i / Math.max(1, points.length - 1)) * pw;
    const yOf = (v: number) => pT + ph - ((v - minV) / Math.max(1, maxV - minV)) * ph;
    const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(' ');
    const hov = hovIdx !== null ? points[hovIdx] : null;
    return (
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" onMouseLeave={() => setHov(null)}>
          {[minV, (minV + maxV) / 2, maxV].map((tk, idx) => (
            <g key={idx}>
              <line x1={pL} y1={yOf(tk)} x2={W - pR} y2={yOf(tk)} stroke="currentColor" className="text-[#E2DDD1] dark:text-[#2C312E]" />
              <text x={pL - 5} y={yOf(tk) + 4} textAnchor="end" fontSize="11" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                {Math.round(tk)}{unit}
              </text>
            </g>
          ))}
          <path d={d} fill="none" className={strokeClass} strokeWidth={2.2} />
          {points.map((p, i) => (
            <g key={p.label} className="cursor-pointer" onMouseEnter={() => setHov(i)}>
              <circle cx={xOf(i)} cy={yOf(p.value)} r={hovIdx === i ? 5 : 3.4} className={fillClass} stroke="#F6F3EC" strokeWidth={1.2} />
              <text x={xOf(i)} y={H - 5} textAnchor="middle" fontSize="11" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                {p.label}
              </text>
            </g>
          ))}
        </svg>
        {hov && (
          <div className="pointer-events-none absolute right-0 top-0 rounded-[4px] bg-[#121413] text-[#F6F3EC] px-2 py-1 text-[11px] font-mono tabular-nums shadow-md">
            {hov.label}: {hov.detail}
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      data-testid="biomechanics-and-gear-panel"
      className="py-4 grid grid-cols-1 lg:grid-cols-12 gap-6"
    >
      <div className="lg:col-span-6 lg:pr-6 lg:border-r border-[#CFC9BC] dark:border-[#2C312E] space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
            Cadence &amp; Durability
          </h3>
          <span className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            Long runs ≥60m · n={data.longRunSampleCount}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="text-[11px] font-bold mb-1 text-[#121413] dark:text-[#F6F3EC]">Cadence vs. Pace</div>
            {renderMiniLine(
              data.cadenceByPaceBuckets.map((c) => ({
                label: c.bucketLabel,
                value: c.avgCadenceSpm,
                detail: `${c.avgCadenceSpm} spm${c.avgStrideMeters ? ` · ${c.avgStrideMeters}m` : ''} (n=${c.sampleCount})`,
              })),
              'stroke-[#121413] dark:stroke-[#F6F3EC]',
              'fill-[#121413] dark:fill-[#F6F3EC]',
              '',
              hovCad,
              setHovCad
            )}
          </div>
          <div>
            <div className="text-[11px] font-bold mb-1 text-[#121413] dark:text-[#F6F3EC]">Decoupling (Pa:HR)</div>
            {renderMiniLine(
              data.durabilityByQuarter.map((d) => ({
                label: d.quarterLabel,
                value: d.medianDecouplingPct,
                detail: `${d.medianDecouplingPct.toFixed(1)}% (n=${d.sampleCount})`,
              })),
              'stroke-[#1E4D36] dark:stroke-[#34D399]',
              'fill-[#1E4D36] dark:fill-[#34D399]',
              '%',
              hovDur,
              setHovDur
            )}
          </div>
        </div>
      </div>

      <div className="lg:col-span-6 space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
            Footwear Efficiency
          </h3>
          <span className="text-[11px] text-[#57544D] dark:text-[#A39E93]">vs. baseline EF</span>
        </div>

        {data.footwearRows.length === 0 ? (
          <div className="py-4 text-xs text-[#57544D] dark:text-[#A39E93]">
            Tag running shoes in Settings or post-run review to compare wear and efficiency.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="text-left text-[10.5px] font-bold text-[#57544D] dark:text-[#A39E93] border-b-[1.5px] border-[#121413] dark:border-[#F6F3EC]">
                  <th className="py-1.5 pr-3">Model</th>
                  <th className="py-1.5 pr-3">Wear</th>
                  <th className="py-1.5 pr-3 text-right">Runs</th>
                  <th className="py-1.5 pr-3 text-right">EF Δ</th>
                  <th className="py-1.5 text-right">State</th>
                </tr>
              </thead>
              <tbody>
                {data.footwearRows.map((row) => (
                  <tr key={row.gearId} className="border-b border-black/[0.08] dark:border-white/[0.08] last:border-none">
                    <td className="py-1.5 pr-3 font-bold text-[#121413] dark:text-[#F6F3EC]">{row.name}</td>
                    <td className="py-1.5 pr-3 whitespace-nowrap tabular-nums text-[11px]">
                      <span className="inline-block w-14 h-1.5 bg-[#EDE9DF] dark:bg-[#242826] mr-2 align-middle overflow-hidden">
                        <span
                          className="block h-full"
                          style={{
                            width: `${Math.min(100, row.wearPct)}%`,
                            backgroundColor: row.wearPct >= 82 ? '#B83A24' : row.wearPct >= 65 ? '#D97706' : '#1E4D36',
                          }}
                        />
                      </span>
                      {formatDistance(row.distanceMeters, distanceUnit, 0)}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{row.runCount}</td>
                    <td
                      className={`py-1.5 pr-3 text-right font-bold tabular-nums ${
                        row.efDeltaPct === null
                          ? 'text-[#57544D]'
                          : row.efDeltaPct >= 0
                            ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                            : 'text-[#9E2E1A] dark:text-[#F07A65]'
                      }`}
                    >
                      {row.efDeltaPct === null ? '—' : `${row.efDeltaPct >= 0 ? '+' : ''}${row.efDeltaPct.toFixed(1)}%`}
                    </td>
                    <td className="py-1.5 text-right">
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-[11px] font-bold border ${
                          row.status === 'RACE_PRIME'
                            ? 'border-[#A9CBB8] bg-[#E4EFE9] dark:bg-[#1E4D36]/35 text-[#1E4D36] dark:text-[#86EFAC]'
                            : row.status === 'RETIRE_SOON'
                              ? 'border-[#DCA69B] bg-[#F7E8E4] dark:bg-[#B83A24]/25 text-[#9E2E1A] dark:text-[#F6B8AC]'
                              : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93]'
                        }`}
                      >
                        {row.status === 'RACE_PRIME'
                          ? 'Race'
                          : row.status === 'RETIRE_SOON'
                            ? 'Retire'
                            : row.status === 'RETIRED'
                              ? 'Retired'
                              : 'Active'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
