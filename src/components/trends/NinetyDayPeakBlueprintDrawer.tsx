import React, { useMemo, useRef, useState } from 'react';
import { X } from '../icons/PhosphorIcons';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap';
import { computeNinetyDayPeakBlueprint } from '../../physiology/retrospectivePerformanceEngine';
import { formatDistance, formatPace } from '../../utils/formatters';

export interface NinetyDayPeakBlueprintDrawerProps {
  targetActivityId: string | null;
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  onClose: () => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
}

const ZONE_COLORS = ['#94A3B8', '#0D9488', '#D97706', '#EA580C', '#DC2626', '#7C3AED'];

export const NinetyDayPeakBlueprintDrawer: React.FC<NinetyDayPeakBlueprintDrawerProps> = ({
  targetActivityId,
  activities,
  distanceUnit,
  onClose,
  onSelectActivity,
}) => {
  const [overlayCurrent, setOverlayCurrent] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  useDialogFocusTrap(Boolean(targetActivityId), panelRef, onClose);

  const blueprint = useMemo(
    () => (targetActivityId ? computeNinetyDayPeakBlueprint(activities, targetActivityId) : null),
    [activities, targetActivityId]
  );

  if (!targetActivityId || !blueprint) return null;

  const curve = blueprint.curve;
  const maxVal = Math.max(
    1000,
    ...curve.map((p) =>
      Math.max(p.rolling7dMeters, overlayCurrent ? p.currentRolling7dMeters || 0 : 0)
    )
  ) * 1.15;

  const unitFactor = distanceUnit === 'km' ? 1000 : 1609.344;
  const W = 740;
  const H = 220;
  const pL = 40;
  const pR = 44;
  const pT = 18;
  const pB = 26;
  const pw = W - pL - pR;
  const ph = H - pT - pB;

  const xOf = (offset: number) => pL + ((offset + 90) / 90) * pw;
  const yOf = (meters: number) => pT + ph - (meters / maxVal) * ph;

  const prPath = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.dayOffset).toFixed(1)},${yOf(p.rolling7dMeters).toFixed(1)}`)
    .join(' ');
  const curPath =
    overlayCurrent
      ? curve
          .filter((p) => p.currentRolling7dMeters !== null)
          .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.dayOffset).toFixed(1)},${yOf(p.currentRolling7dMeters || 0).toFixed(1)}`)
          .join(' ')
      : '';

  const hov = hoverIdx !== null && curve[hoverIdx] ? curve[hoverIdx] : null;
  const volDeltaPct =
    blueprint.total90dMeters > 0
      ? Math.round(((blueprint.current90d.total90dMeters - blueprint.total90dMeters) / blueprint.total90dMeters) * 100)
      : null;

  const handleMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (((e.clientX - rect.left) / Math.max(1, rect.width)) * W - pL) / pw));
    setHoverIdx(Math.round(frac * (curve.length - 1)));
  };

  return (
    <div
      data-testid="ninety-day-peak-blueprint-drawer"
      className="fixed inset-0 z-50 bg-[#121413]/72 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="90-Day Pre-Peak Blueprint"
      onClick={onClose}
    >
      <aside
        ref={panelRef}
        className="w-full max-w-[820px] h-full bg-[#F6F3EC] dark:bg-[#121413] border-t-4 border-[#B83A24] border-l border-[#121413] dark:border-[#2C312E] p-5 sm:p-7 overflow-y-auto flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b-2 border-[#121413] dark:border-[#F6F3EC]">
          <div>
            <h2 className="text-[22px] font-extrabold tracking-[-0.025em] text-[#121413] dark:text-[#F6F3EC] leading-tight">
              {blueprint.targetName} · <span className="font-mono">{blueprint.targetDisplayTime}</span>
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
              <span className="px-2 py-0.5 rounded-full border border-[#A9CBB8] bg-[#E4EFE9] dark:bg-[#1E4D36]/35 text-[#1E4D36] dark:text-[#86EFAC] font-mono text-[11px] font-bold">
                {blueprint.sourceLabel}
              </span>
              <span>{blueprint.windowStartIso} → {blueprint.windowEndIso}</span>
              {blueprint.targetVdot ? <span>· VDOT {blueprint.targetVdot.toFixed(1)}</span> : null}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              data-testid="blueprint-overlay-current-toggle"
              aria-pressed={overlayCurrent}
              onClick={() => setOverlayCurrent((v) => !v)}
              className={`min-h-[44px] sm:min-h-[30px] px-3.5 rounded-full text-[11.5px] font-bold cursor-pointer ${
                overlayCurrent
                  ? 'bg-[#1E4D36] text-white'
                  : 'border border-[#CFC9BC] dark:border-[#2C312E] text-[#121413] dark:text-[#F6F3EC]'
              }`}
            >
              {overlayCurrent ? '✓ Current 90d Overlay' : 'Overlay Current 90d'}
            </button>
            <button
              type="button"
              aria-label="Close 90-Day Blueprint"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Flat Hairline 4-Column Comparison Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-[#CFC9BC] dark:border-[#2C312E] pb-3.5 gap-y-3">
          <div className="pr-3 sm:border-r border-[#CFC9BC] dark:border-[#2C312E]">
            <div className="text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">90d Volume</div>
            <div className="font-sans font-extrabold text-[28px] leading-none text-[#121413] dark:text-[#F6F3EC] tabular-nums mt-0.5">
              {formatDistance(blueprint.total90dMeters, distanceUnit, 0)}
            </div>
            {overlayCurrent && (
              <div className="text-[11px] font-semibold text-[#1E4D36] dark:text-[#86EFAC] tabular-nums mt-0.5">
                Now: {formatDistance(blueprint.current90d.total90dMeters, distanceUnit, 0)}
                {volDeltaPct !== null ? ` (${volDeltaPct >= 0 ? '+' : ''}${volDeltaPct}%)` : ''}
              </div>
            )}
          </div>
          <div className="sm:px-3 sm:border-r border-[#CFC9BC] dark:border-[#2C312E]">
            <div className="text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">Long Runs</div>
            <div className="font-sans font-extrabold text-[28px] leading-none text-[#121413] dark:text-[#F6F3EC] tabular-nums mt-0.5">
              {blueprint.longRunCount}
            </div>
            {overlayCurrent && (
              <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums mt-0.5">
                Now: {blueprint.current90d.longRunCount}
              </div>
            )}
          </div>
          <div className="pr-3 sm:px-3 sm:border-r border-[#CFC9BC] dark:border-[#2C312E]">
            <div className="text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">Threshold + Speed</div>
            <div className="font-sans font-extrabold text-[28px] leading-none text-[#121413] dark:text-[#F6F3EC] tabular-nums mt-0.5">
              {blueprint.thresholdSpeedPct}%
            </div>
            {overlayCurrent && (
              <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums mt-0.5">
                Now: {blueprint.current90d.thresholdSpeedPct}%
              </div>
            )}
          </div>
          <div className="sm:pl-3">
            <div className="text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93]">14d Taper Ratio</div>
            <div className="font-sans font-extrabold text-[28px] leading-none text-[#121413] dark:text-[#F6F3EC] tabular-nums mt-0.5">
              {blueprint.taperRatio14d !== null ? `${blueprint.taperRatio14d.toFixed(2)}×` : '—'}
            </div>
            {overlayCurrent && (
              <div className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums mt-0.5">
                Now: {blueprint.current90d.taperRatio14d !== null ? `${blueprint.current90d.taperRatio14d.toFixed(2)}×` : '—'}
              </div>
            )}
          </div>
        </div>

        {/* Trailing 7-Day Volume Curve (D-90 -> Race Day) */}
        <div className="space-y-1.5 pb-3 border-b border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="flex items-center justify-between text-[12px]">
            <strong className="text-[#121413] dark:text-[#F6F3EC]">Trailing 7-Day Volume (D−90 → Race Day)</strong>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-[2.5px] bg-[#B83A24] inline-block" /> Peak Block</span>
              {overlayCurrent && (
                <span className="inline-flex items-center gap-1"><span className="w-3 border-t-2 border-dashed border-[#1E4D36] dark:border-[#34D399] inline-block" /> Current 90d</span>
              )}
            </div>
          </div>

          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto block select-none touch-pan-y cursor-crosshair"
            onPointerMove={handleMove}
            onPointerLeave={() => setHoverIdx(null)}
          >
            <rect x={xOf(-14)} y={pT} width={xOf(0) - xOf(-14)} height={ph} fill="#B83A24" opacity={0.07} />
            <line x1={xOf(-14)} y1={pT} x2={xOf(-14)} y2={pT + ph} stroke="#B83A24" strokeDasharray="3 3" opacity={0.65} />
            <text x={xOf(-7)} y={pT + 14} textAnchor="middle" fontSize="11" fontWeight="700" className="fill-[#9E2E1A] dark:fill-[#F07A65]">14d Taper</text>

            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const v = f * maxVal;
              return (
                <g key={f}>
                  <line x1={pL} y1={yOf(v)} x2={W - pR} y2={yOf(v)} stroke="currentColor" className="text-[#E2DDD1] dark:text-[#2C312E]" />
                  <text x={pL - 6} y={yOf(v) + 4} textAnchor="end" fontSize="11" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                    {Math.round(v / unitFactor)}
                  </text>
                </g>
              );
            })}
            {[-90, -75, -60, -45, -30, -14, 0].map((d) => (
              <text key={d} x={xOf(d)} y={H - 6} textAnchor="middle" fontSize="11" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                {d === 0 ? 'Race Day' : `D${d}`}
              </text>
            ))}

            <path d={`${prPath} L${xOf(0)},${pT + ph} L${xOf(-90)},${pT + ph} Z`} fill="#B83A24" opacity={0.09} />
            <path d={prPath} fill="none" stroke="#B83A24" strokeWidth={2.4} />
            {curPath && <path d={curPath} fill="none" className="stroke-[#1E4D36] dark:stroke-[#34D399]" strokeWidth={2.4} strokeDasharray="6 4" />}

            {hov && (() => {
              const cx = xOf(hov.dayOffset);
              const bx = cx > W - pR - 170 ? cx - 172 : cx + 8;
              return (
                <g>
                  <line x1={cx} y1={pT} x2={cx} y2={pT + ph} className="stroke-[#121413] dark:stroke-[#F6F3EC]" strokeDasharray="3 3" opacity={0.65} />
                  <circle cx={cx} cy={yOf(hov.rolling7dMeters)} r={4} fill="#B83A24" stroke="#F6F3EC" strokeWidth={1.5} />
                  <rect x={bx} y={pT + 6} width={162} height={46} rx={4} fill="#121413" />
                  <text x={bx + 8} y={pT + 22} fontSize="10" fontWeight="700" fill="#F6F3EC" className="tabular-nums">
                    D{hov.dayOffset} · {hov.date}
                  </text>
                  <text x={bx + 8} y={pT + 39} fontSize="10" fontWeight="700" fill="#D8FF2A" className="tabular-nums">
                    PR {formatDistance(hov.rolling7dMeters, distanceUnit, 1)}
                    {overlayCurrent && hov.currentRolling7dMeters !== null
                      ? ` · Now ${formatDistance(hov.currentRolling7dMeters, distanceUnit, 1)}`
                      : ''}
                  </text>
                </g>
              );
            })()}
          </svg>
        </div>

        {/* Paired Training Band Mix */}
        <div className="space-y-2 pb-3 border-b border-[#CFC9BC] dark:border-[#2C312E]">
          <strong className="text-[12.5px] text-[#121413] dark:text-[#F6F3EC]">Training Band Mix</strong>
          {[
            { label: 'Peak Block', mix: blueprint.bandMixPct, color: 'text-[#9E2E1A] dark:text-[#F07A65]' },
            ...(overlayCurrent
              ? [{ label: 'Current 90d', mix: blueprint.current90d.bandMixPct, color: 'text-[#1E4D36] dark:text-[#86EFAC]' }]
              : []),
          ].map((row) => (
            <div key={row.label} className="grid grid-cols-[100px_1fr_80px] items-center gap-3 text-[11px]">
              <span className={`font-bold ${row.color}`}>{row.label}</span>
              <div className="flex h-4 overflow-hidden">
                {row.mix.map((pct, zi) => (
                  <div key={zi} style={{ width: `${pct}%`, backgroundColor: ZONE_COLORS[zi] }} title={`Z${zi + 1}: ${pct}%`} />
                ))}
              </div>
              <span className="font-mono text-right tabular-nums text-[#57544D] dark:text-[#A39E93]">
                {row.mix[0] + row.mix[1]}/{row.mix[2]}/{row.mix[3] + row.mix[4] + row.mix[5]}%
              </span>
            </div>
          ))}
        </div>

        {/* Key Buildup Sessions */}
        <div className="space-y-2">
          <strong className="text-[12.5px] text-[#121413] dark:text-[#F6F3EC]">Key Buildup Sessions</strong>
          {blueprint.keyWorkouts.length === 0 ? (
            <div className="text-xs text-[#57544D] dark:text-[#A39E93]">No logged workouts in the 90 days preceding this event.</div>
          ) : (
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="text-left text-[10.5px] font-bold text-[#57544D] dark:text-[#A39E93] border-b-[1.5px] border-[#121413] dark:border-[#F6F3EC]">
                  <th className="py-1.5 pr-3">Day</th>
                  <th className="py-1.5 pr-3">Workout</th>
                  <th className="py-1.5 pr-3 text-right">Dist</th>
                  <th className="py-1.5 pr-3 text-right">GAP</th>
                  <th className="py-1.5 pr-3 text-right">HR</th>
                  <th className="py-1.5 text-right" />
                </tr>
              </thead>
              <tbody>
                {blueprint.keyWorkouts.map((wk) => (
                  <tr key={wk.activityId} className="border-b border-black/[0.08] dark:border-white/[0.08] last:border-none">
                    <td className="py-1.5 pr-3 font-mono text-[11px] text-[#57544D] dark:text-[#A39E93]">D{wk.dayOffset}</td>
                    <td className="py-1.5 pr-3 font-semibold text-[#121413] dark:text-[#F6F3EC]">{wk.name}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{formatDistance(wk.distanceMeters, distanceUnit, 1)}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{wk.gapSecsPerKm ? formatPace(wk.gapSecsPerKm, distanceUnit) : '—'}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{wk.avgHr > 0 ? wk.avgHr : '—'}</td>
                    <td className="py-1.5 text-right">
                      {onSelectActivity && (
                        <button
                          type="button"
                          onClick={() => {
                            const act = activities.find((a) => a.id === wk.activityId);
                            if (act) {
                              onClose();
                              onSelectActivity(act);
                            }
                          }}
                          className="px-2.5 py-0.5 rounded-full border border-[#B83A24]/35 bg-[#B83A24]/8 text-[#9E2E1A] dark:text-[#F07A65] text-[11px] font-semibold hover:bg-[#B83A24]/15 cursor-pointer min-h-[44px] sm:min-h-[24px]"
                        >
                          Studio
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </aside>
    </div>
  );
};
