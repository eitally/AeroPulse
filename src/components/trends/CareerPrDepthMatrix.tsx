import React from 'react';
import type { CareerPrDepthRow, DistanceUnit } from '../../types';
import { formatStopwatch } from '../../utils/formatters';

export interface CareerPrDepthMatrixProps {
  rows: CareerPrDepthRow[];
  distanceUnit: DistanceUnit;
  onSelectActivityId?: (activityId: string) => void;
  onInspectNinetyDayPeak?: (activityId: string) => void;
}

export const CareerPrDepthMatrix: React.FC<CareerPrDepthMatrixProps> = ({
  rows,
  onSelectActivityId,
  onInspectNinetyDayPeak,
}) => {
  const anchor = rows.find((r) => r.isStrongestAnchor);

  return (
    <div data-testid="progress-pr-ladder" className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[13.5px] font-extrabold tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
            Personal Records &amp; Depth
          </h3>
          <span className="px-2 py-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-[10.5px] font-semibold text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            All Time + 12-Mo
          </span>
        </div>
        {anchor && (
          <span className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            Anchor: {anchor.label} (VDOT {anchor.effectiveVdot.toFixed(1)})
          </span>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="py-4 text-xs text-[#57544D] dark:text-[#A39E93]">
          Race marks and distance bests appear once runs or official meet times sync.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12px] border-collapse">
            <thead>
              <tr className="text-left text-[10.5px] font-bold text-[#57544D] dark:text-[#A39E93] border-b-[1.5px] border-[#121413] dark:border-[#F6F3EC]">
                <th className="py-1.5 pr-3">Distance</th>
                <th className="py-1.5 pr-3">All-Time PR</th>
                <th className="py-1.5 pr-3">Source / Date</th>
                <th className="py-1.5 pr-3">12-Mo PR</th>
                <th className="py-1.5 pr-3 text-right">Runs ≥</th>
                <th className="py-1.5 pr-3">VDOT</th>
                <th className="py-1.5 text-right">Peak Prep</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const best = row.allTimeBest;
                const mo12 = row.trailing12MoBest;
                const isOfficial = Boolean(best?.isOfficial);
                const isNet =
                  best?.sourceLabel === 'Athletic.net' ||
                  best?.sourceLabel === 'TFRRS' ||
                  best?.sourceLabel === 'MileSplit';
                const vdotBarPct = anchor?.effectiveVdot
                  ? Math.max(20, Math.min(100, Math.round((row.effectiveVdot / anchor.effectiveVdot) * 100)))
                  : 50;

                return (
                  <tr
                    key={row.bracketKey}
                    className={`border-b border-black/[0.08] dark:border-white/[0.08] last:border-none ${
                      row.isMatchedIn12Mo ? 'bg-[#EAEFE9]/75 dark:bg-[#1E4D36]/20' : ''
                    }`}
                  >
                    <td className="py-1.5 pr-3 font-bold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums whitespace-nowrap">
                      {best ? (
                        <button
                          type="button"
                          onClick={() => onSelectActivityId?.(best.activityId)}
                          className="px-2 rounded-full font-bold text-[#121413] dark:text-[#F6F3EC] hover:text-[#B83A24] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          {best.displayTime}
                        </button>
                      ) : (
                        <span className="text-[#57544D] dark:text-[#A39E93]">—</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap text-[11px] text-[#57544D] dark:text-[#A39E93]">
                      {best ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded-[3px] font-mono text-[9.5px] font-bold border ${
                              isNet
                                ? 'border-[#DCA69B] bg-[#F7E8E4] text-[#9E2E1A] dark:bg-[#B83A24]/25 dark:text-[#F6B8AC]'
                                : isOfficial
                                  ? 'border-[#A9CBB8] bg-[#E4EFE9] text-[#1E4D36] dark:bg-[#1E4D36]/35 dark:text-[#86EFAC]'
                                  : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#2C2A26] dark:text-[#D6D1C7]'
                            }`}
                          >
                            {best.sourceLabel}
                          </span>
                          <span className="tabular-nums">{best.date}</span>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-1.5 pr-3 tabular-nums whitespace-nowrap">
                      {mo12 ? (
                        row.isMatchedIn12Mo ? (
                          <span className="font-bold text-[#1E4D36] dark:text-[#86EFAC]">
                            {mo12.displayTime} ★
                          </span>
                        ) : (
                          <span className="text-[#121413] dark:text-[#F6F3EC]">
                            {mo12.displayTime}{' '}
                            {row.trailing12MoDeltaSecs !== null && row.trailing12MoDeltaSecs > 0 && (
                              <span className="text-[10px] text-[#57544D] dark:text-[#A39E93]">
                                +{formatStopwatch(row.trailing12MoDeltaSecs).replace(/^0:/, '')}
                              </span>
                            )}
                          </span>
                        )
                      ) : (
                        <span className="text-[#57544D] dark:text-[#A39E93]">—</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-3 text-right font-bold tabular-nums text-[#121413] dark:text-[#F6F3EC]">
                      {row.lifetimeRunsAtOrAboveDistance}
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 tabular-nums text-[11px]">
                        {row.effectiveVdot > 0 ? (
                          <>
                            <span className="w-10 h-1.5 bg-[#EDE9DF] dark:bg-[#242826] inline-block overflow-hidden">
                              <span
                                className="block h-full"
                                style={{
                                  width: `${vdotBarPct}%`,
                                  backgroundColor: row.isStrongestAnchor ? '#1E4D36' : '#0D9488',
                                }}
                              />
                            </span>
                            <span>{row.effectiveVdot.toFixed(1)}</span>
                          </>
                        ) : (
                          <span className="text-[#57544D] dark:text-[#A39E93]">—</span>
                        )}
                        {row.isRipeBreakthroughCandidate && row.estimatedDeltaSecsToAnchor && (
                          <span
                            title={`Estimated ${row.estimatedDeltaSecsToAnchor}s gap vs strongest aerobic VDOT anchor (${anchor?.label || 'anchor'})`}
                            className="px-2 py-0.5 rounded-full border border-[#E5CD8F] bg-[#FAF3DF] text-[#8A4A06] dark:bg-[#F59E0B]/20 dark:text-[#FCD34D] font-mono text-[10px] font-bold"
                          >
                            Ripe −{row.estimatedDeltaSecsToAnchor >= 60 ? `${Math.floor(row.estimatedDeltaSecsToAnchor / 60)}:${String(row.estimatedDeltaSecsToAnchor % 60).padStart(2, '0')}` : `${row.estimatedDeltaSecsToAnchor}s`}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-1.5 text-right whitespace-nowrap">
                      {best && onInspectNinetyDayPeak && (
                        <button
                          type="button"
                          data-testid={`pr-blueprint-btn-${row.bracketKey}`}
                          title="Inspect 90-day training buildup before this PR"
                          onClick={() => onInspectNinetyDayPeak(best.activityId)}
                          className="px-2.5 rounded-full border border-[#B83A24]/35 bg-[#B83A24]/8 text-[#9E2E1A] dark:text-[#F07A65] text-[11px] font-semibold hover:bg-[#B83A24]/15 cursor-pointer min-h-[44px] sm:min-h-[24px]"
                        >
                          Blueprint ↗
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
