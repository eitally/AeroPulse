import React, { useMemo, useState } from 'react';
import { X } from '../icons/PhosphorIcons';
import type {
  CareerMosaicWeekCell,
  CareerMosaicYearRow,
  DistanceUnit,
  UnifiedActivity,
} from '../../types';
import { formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';

export interface CareerWeeklyMosaicProps {
  rows: CareerMosaicYearRow[];
  activitiesById: Map<string, UnifiedActivity>;
  distanceUnit: DistanceUnit;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onCompareActivities?: (primary: UnifiedActivity, compareActivityId: string) => void;
  onInspectNinetyDayPeak?: (activity: UnifiedActivity) => void;
}

const TIER_FILL = [
  'fill-[#E8E3D7] dark:fill-[#222624]',
  'fill-[#C8E9D8] dark:fill-[#064E3B]',
  'fill-[#6ED4A8] dark:fill-[#059669]',
  'fill-[#10A876] dark:fill-[#10B981]',
  'fill-[#065F46] dark:fill-[#34D399]',
] as const;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const CareerWeeklyMosaic: React.FC<CareerWeeklyMosaicProps> = ({
  rows,
  activitiesById,
  distanceUnit,
  onSelectActivity,
  onCompareActivities,
  onInspectNinetyDayPeak,
}) => {
  const [hoveredCell, setHoveredCell] = useState<{
    cell: CareerMosaicWeekCell;
    anchorX: number;
    anchorY: number;
    viewW: number;
  } | null>(null);
  const [selectedCell, setSelectedCell] = useState<CareerMosaicWeekCell | null>(null);
  const [drillScope, setDrillScope] = useState<'DAY' | 'WEEK' | 'MONTH'>('WEEK');
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);
  const visibleRows = useMemo(() => rows.slice(0, 14), [rows]);
  const initialActivePos = useMemo(() => {
    for (let yi = 0; yi < visibleRows.length; yi++) {
      const wi = visibleRows[yi].cells.findIndex((c) => c.sessionCount > 0);
      if (wi >= 0) return { yi, wi };
    }
    return { yi: 0, wi: 0 };
  }, [visibleRows]);
  const [focusPos, setFocusPos] = useState<{ yi: number; wi: number } | null>(null);
  const effectiveFocusPos = focusPos ?? initialActivePos;
  const maxWeeklyMeters = useMemo(() => {
    let mx = 0;
    for (const r of visibleRows) {
      for (const c of r.cells) {
        if (c.distanceMeters > mx) mx = c.distanceMeters;
      }
    }
    return mx;
  }, [visibleRows]);

  const drilledWorkouts = useMemo(() => {
    if (!selectedCell) return [];
    const targetYm = selectedCell.startDateIso.slice(0, 7);
    const list: UnifiedActivity[] = [];
    if (drillScope === 'MONTH') {
      const yrRow = rows.find((r) => r.year === selectedCell.year);
      const ids = new Set<string>();
      for (const c of yrRow?.cells || []) {
        if (c.startDateIso.slice(0, 7) === targetYm || c.endDateIso.slice(0, 7) === targetYm) {
          for (const id of c.activityIds) ids.add(id);
        }
      }
      ids.forEach((id) => {
        const act = activitiesById.get(id);
        if (act) list.push(act);
      });
    } else if (drillScope === 'DAY' && selectedDayIso) {
      for (const id of selectedCell.activityIds) {
        const act = activitiesById.get(id);
        if (act && (act.startDateLocal || '').slice(0, 10) === selectedDayIso) {
          list.push(act);
        }
      }
    } else {
      for (const id of selectedCell.activityIds) {
        const act = activitiesById.get(id);
        if (act) list.push(act);
      }
    }
    return list.sort((a, b) =>
      String(b.startDateLocal || '').localeCompare(String(a.startDateLocal || ''))
    );
  }, [selectedCell, drillScope, selectedDayIso, rows, activitiesById]);

  if (visibleRows.length === 0) return null;

  const cell = 14;
  const gap = 3;
  const step = cell + gap;
  const pL = 44;
  const pT = 18;
  const pR = 62;
  const W = pL + 52 * step + pR;
  const H = pT + visibleRows.length * step + 4;

  const handleCellClick = (c: CareerMosaicWeekCell) => {
    if (c.sessionCount === 0) return;
    setSelectedCell(c);
    setDrillScope('WEEK');
    setSelectedDayIso(c.dailyOverviews[0]?.iso || null);
  };

  return (
    <div data-testid="progress-consistency-heatmap" className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-[13.5px] font-extrabold tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
            Weekly Mosaic ({visibleRows[visibleRows.length - 1]?.year}–{visibleRows[0]?.year})
          </h3>
          <span className="px-2 py-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-[10.5px] font-semibold text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            All Time
          </span>
          <span className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            Hover to preview · Click to drill in
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
          <span className="inline-flex items-center gap-1">
            <span>0</span>
            {[0, 1, 2, 3, 4].map((t) => (
              <svg key={t} width="10" height="10" viewBox="0 0 10 10">
                <rect width="10" height="10" rx="2" className={TIER_FILL[t]} />
              </svg>
            ))}
            <span>{maxWeeklyMeters > 0 ? formatDistance(maxWeeklyMeters, distanceUnit, 0) : 'max'}/wk</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <svg width="9" height="9" viewBox="0 0 10 10">
              <polygon points="5,0 10,5 5,10 0,5" fill="#B83A24" />
            </svg>
            Race / PR
          </span>
          <span className="inline-flex items-center gap-1">
            <svg width="7" height="7" viewBox="0 0 8 8">
              <circle cx="4" cy="4" r="3" className="fill-[#121413] dark:fill-[#F6F3EC]" />
            </svg>
            Long (≥{distanceUnit === 'km' ? '16 km' : '10 mi'} / 80m)
          </span>
        </div>
      </div>

      <div className="relative overflow-x-auto [scrollbar-width:thin]">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full min-w-[660px] h-auto block select-none"
          role="img"
          aria-label="Multi-year weekly training consistency mosaic"
          onMouseLeave={() => setHoveredCell(null)}
        >
          {MONTHS.map((m, i) => (
            <text
              key={m}
              x={pL + Math.round(i * 4.33) * step + 1}
              y={11}
              fontSize="9.5"
              className="fill-[#57544D] dark:fill-[#A39E93]"
            >
              {m}
            </text>
          ))}

          {visibleRows.map((row, yi) => {
            const y = pT + yi * step;
            return (
              <g key={row.year}>
                <text
                  x={pL - 8}
                  y={y + 10.5}
                  textAnchor="end"
                  fontSize="10"
                  fontWeight={yi === 0 ? '700' : '500'}
                  className={yi === 0 ? 'fill-[#121413] dark:fill-[#F6F3EC]' : 'fill-[#57544D] dark:fill-[#A39E93]'}
                >
                  {row.year}
                </text>
                {row.cells.map((c) => {
                  const x = pL + c.weekIndex * step;
                  const isSel =
                    selectedCell?.year === c.year && selectedCell?.weekIndex === c.weekIndex;
                  const isHov =
                    hoveredCell?.cell.year === c.year &&
                    hoveredCell?.cell.weekIndex === c.weekIndex;
                  const isRovingFocus = effectiveFocusPos.yi === yi && effectiveFocusPos.wi === c.weekIndex;
                  return (
                    <g
                      key={`${c.year}-${c.weekIndex}`}
                      data-testid={`mosaic-cell-${c.year}-w${c.weekIndex + 1}`}
                      tabIndex={isRovingFocus ? 0 : -1}
                      role="button"
                      aria-label={`Week ${c.weekIndex + 1} ${c.year}: ${c.sessionCount} sessions, ${formatDistance(c.distanceMeters, distanceUnit, 1)}`}
                      className={c.sessionCount > 0 ? 'cursor-pointer focus:outline-none' : 'focus:outline-none'}
                      onMouseEnter={() =>
                        setHoveredCell({ cell: c, anchorX: x, anchorY: y, viewW: W })
                      }
                      onFocus={() => {
                        setFocusPos({ yi, wi: c.weekIndex });
                        setHoveredCell({ cell: c, anchorX: x, anchorY: y, viewW: W });
                      }}
                      onClick={() => {
                        setFocusPos({ yi, wi: c.weekIndex });
                        handleCellClick(c);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          const nextW = Math.min(51, c.weekIndex + 1);
                          setFocusPos({ yi, wi: nextW });
                        } else if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          const prevW = Math.max(0, c.weekIndex - 1);
                          setFocusPos({ yi, wi: prevW });
                        } else if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setFocusPos({ yi: Math.min(visibleRows.length - 1, yi + 1), wi: c.weekIndex });
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setFocusPos({ yi: Math.max(0, yi - 1), wi: c.weekIndex });
                        } else if ((e.key === 'Enter' || e.key === ' ') && c.sessionCount > 0) {
                          e.preventDefault();
                          handleCellClick(c);
                        }
                      }}
                    >
                      <rect
                        x={x}
                        y={y}
                        width={cell}
                        height={cell}
                        rx={2}
                        className={`${TIER_FILL[c.tier]} ${isSel || isHov ? 'stroke-[#121413] dark:stroke-[#F6F3EC]' : ''}`}
                        strokeWidth={isSel ? 2 : isHov ? 1.5 : 0}
                      />
                      {c.hasOfficialRace || c.hasPr ? (
                        <polygon
                          points={`${x + cell / 2},${y + 2.5} ${x + cell - 2.5},${y + cell / 2} ${x + cell / 2},${y + cell - 2.5} ${x + 2.5},${y + cell / 2}`}
                          fill="#B83A24"
                          stroke="#FFFFFF"
                          strokeWidth={0.8}
                        />
                      ) : c.hasLongRun ? (
                        <circle
                          cx={x + cell / 2}
                          cy={y + cell / 2}
                          r={2}
                          className="fill-[#121413] dark:fill-[#F6F3EC]"
                        />
                      ) : null}
                    </g>
                  );
                })}
                <text
                  x={pL + 52 * step + 7}
                  y={y + 10.5}
                  fontSize="9.5"
                  className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
                >
                  {formatDistance(row.totalDistanceMeters, distanceUnit, 0)}
                </text>
              </g>
            );
          })}
        </svg>

        {/* On-Hover Daily Workout Overview Popover */}
        {hoveredCell && (
          <div
            data-testid="mosaic-hover-tooltip"
            className="pointer-events-none absolute z-30 w-[280px] sm:w-[304px] rounded-[6px] bg-[#121413] text-[#F6F3EC] border-t-2 border-[#B83A24] px-3 py-2.5 shadow-xl text-[11px]"
            style={{
              top: `${Math.max(4, Math.min(82, (hoveredCell.anchorY / H) * 100 - 4))}%`,
              left:
                hoveredCell.anchorX > hoveredCell.viewW * 0.56
                  ? `calc(${(hoveredCell.anchorX / hoveredCell.viewW) * 100}% - 308px)`
                  : `calc(${((hoveredCell.anchorX + step) / hoveredCell.viewW) * 100}% + 8px)`,
            }}
          >
            <div className="flex items-baseline justify-between gap-2 pb-1.5 mb-1 border-b border-[#2C312E]">
              <strong className="tabular-nums text-[11.5px]">
                W{hoveredCell.cell.weekIndex + 1} · {hoveredCell.cell.startDateIso.slice(5)} – {hoveredCell.cell.endDateIso.slice(5)}, {hoveredCell.cell.year}
              </strong>
              <span className="font-mono text-[10px] font-bold text-[#D8FF2A] tabular-nums">
                {formatDistance(hoveredCell.cell.distanceMeters, distanceUnit, 1)}
              </span>
            </div>

            {hoveredCell.cell.dailyOverviews.length === 0 ? (
              <div className="text-[#A39E93] py-1">Rest week · 0 sessions logged</div>
            ) : (
              <div className="space-y-1">
                {hoveredCell.cell.dailyOverviews.slice(0, 5).map((day) => {
                  const first = day.workouts[0];
                  return (
                    <div
                      key={day.iso}
                      className="flex items-center justify-between gap-2 py-0.5 border-b border-[#2C312E]/60 last:border-none"
                    >
                      <span className="truncate text-[#D6D1C7]">
                        <strong className={first?.isOfficialRace ? 'text-[#D8FF2A]' : 'text-[#A39E93]'}>
                          {day.weekdayShort}
                        </strong>{' '}
                        {day.workouts.length > 1 ? `${day.workouts.length} sessions` : first?.name}
                        {first?.isOfficialRace && (
                          <span className="ml-1 text-[#F07A65] font-mono text-[9.5px] font-bold">
                            {first.sourceTag}
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[10px] shrink-0 tabular-nums text-[#F6F3EC]">
                        {first?.displayTime
                          ? first.displayTime
                          : formatDistance(day.totalMeters, distanceUnit, 1)}
                      </span>
                    </div>
                  );
                })}
                {hoveredCell.cell.dailyOverviews.length > 5 && (
                  <div className="text-[10px] text-[#A39E93]">
                    +{hoveredCell.cell.dailyOverviews.length - 5} more day(s)
                  </div>
                )}
              </div>
            )}

            {hoveredCell.cell.sessionCount > 0 && (
              <div className="mt-1.5 pt-1 border-t border-[#2C312E] flex justify-between text-[9.5px] text-[#A39E93]">
                <span>{hoveredCell.cell.sessionCount} session(s) · {hoveredCell.cell.loadTss} TSS</span>
                <span>Click to drill in</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Clicked-Block Inline Drilldown Panel (Day | Week | Month) */}
      {selectedCell && (
        <div
          data-testid="mosaic-drilldown-panel"
          className="border-t-[1.5px] border-[#121413] dark:border-[#F6F3EC] bg-[#F1EDE3] dark:bg-[#171A18] px-3.5 py-2.5 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#CFC9BC] dark:border-[#2C312E]">
            <div className="flex flex-wrap items-center gap-3">
              <strong className="text-[12.5px] text-[#121413] dark:text-[#F6F3EC] tabular-nums">
                W{selectedCell.weekIndex + 1} {selectedCell.year} ({selectedCell.startDateIso.slice(5)} – {selectedCell.endDateIso.slice(5)})
              </strong>
              <div className="inline-flex items-center gap-2.5 text-[11.5px]">
                {(['DAY', 'WEEK', 'MONTH'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    data-testid={`mosaic-drill-scope-${sc.toLowerCase()}`}
                    aria-pressed={drillScope === sc}
                    onClick={() => setDrillScope(sc)}
                    className={`min-h-[44px] sm:min-h-[24px] px-2.5 rounded-full font-semibold cursor-pointer ${
                      drillScope === sc
                        ? 'bg-[#B83A24] text-white'
                        : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {sc === 'DAY' ? 'Day' : sc === 'WEEK' ? `Week (${selectedCell.sessionCount})` : 'Month'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 text-[11px]">
              <span className="tabular-nums text-[#2C2A26] dark:text-[#D6D1C7]">
                <strong>{formatDistance(selectedCell.distanceMeters, distanceUnit, 1)}</strong> · {selectedCell.loadTss} TSS
              </span>
              {onInspectNinetyDayPeak && drilledWorkouts[0] && (
                <button
                  type="button"
                  onClick={() => onInspectNinetyDayPeak(drilledWorkouts[0])}
                  className="px-2.5 py-0.5 rounded-full border border-[#B83A24]/35 bg-[#B83A24]/8 text-[#9E2E1A] dark:text-[#F07A65] text-[11px] font-semibold hover:bg-[#B83A24]/15 cursor-pointer min-h-[44px] sm:min-h-[24px]"
                >
                  90d Blueprint
                </button>
              )}
              <button
                type="button"
                aria-label="Close week drilldown"
                onClick={() => setSelectedCell(null)}
                className="min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] rounded-full border border-[#CFC9BC] dark:border-[#2C312E] inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {drillScope === 'DAY' && selectedCell.dailyOverviews.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selectedCell.dailyOverviews.map((d) => (
                <button
                  key={d.iso}
                  type="button"
                  onClick={() => setSelectedDayIso(d.iso)}
                  className={`min-h-[44px] sm:min-h-[26px] px-3 rounded-full text-[11px] font-semibold tabular-nums cursor-pointer ${
                    selectedDayIso === d.iso
                      ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                      : 'border border-[#CFC9BC] dark:border-[#2C312E] text-[#2C2A26] dark:text-[#D6D1C7]'
                  }`}
                >
                  {d.weekdayShort} {d.iso.slice(5)} ({formatDistance(d.totalMeters, distanceUnit, 1)})
                </button>
              ))}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="text-left text-[10.5px] font-bold text-[#57544D] dark:text-[#A39E93] border-b border-[#121413] dark:border-[#F6F3EC]">
                  <th className="py-1.5 pr-3">Date</th>
                  <th className="py-1.5 pr-3">Workout</th>
                  <th className="py-1.5 pr-3">Source</th>
                  <th className="py-1.5 pr-3 text-right">Dist</th>
                  <th className="py-1.5 pr-3 text-right">Time / Pace</th>
                  <th className="py-1.5 pr-3 text-right">HR / EF</th>
                  <th className="py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {drilledWorkouts.slice(0, 12).map((act) => {
                  const hasHr = act.avgHr > 0;
                  const src = act.officialRaceData?.platform || act.sourceBadges?.[0] || 'GPS';
                  return (
                    <tr
                      key={act.id}
                      className="border-b border-black/[0.08] dark:border-white/[0.08] last:border-none"
                    >
                      <td className="py-1.5 pr-3 font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
                        {(act.startDateLocal || '').slice(0, 10)}
                      </td>
                      <td className="py-1.5 pr-3 font-semibold text-[#121413] dark:text-[#F6F3EC]">
                        {act.name}
                      </td>
                      <td className="py-1.5 pr-3">
                        <span className="inline-block px-1.5 py-0.5 rounded-[3px] border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-[9.5px] font-semibold">
                          {src}
                        </span>
                      </td>
                      <td className="py-1.5 pr-3 text-right tabular-nums whitespace-nowrap">
                        {formatDistance(act.distanceMeters || act.officialRaceData?.eventDistanceMeters || 0, distanceUnit, 2)}
                      </td>
                      <td className="py-1.5 pr-3 text-right tabular-nums whitespace-nowrap">
                        {act.officialRaceData?.displayFatTime || formatStopwatch(Math.round(act.movingTimeSecs || 0))}
                        {act.avgPaceSecsPerKm ? ` · ${formatPace(act.avgPaceSecsPerKm, distanceUnit)}` : ''}
                      </td>
                      <td className="py-1.5 pr-3 text-right tabular-nums text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
                        {hasHr
                          ? `${Math.round(act.avgHr)} · ${act.efficiencyFactor > 0.3 ? act.efficiencyFactor.toFixed(2) : '—'}`
                          : '— / —'}
                      </td>
                      <td className="py-1.5 text-right whitespace-nowrap space-x-2">
                        {onSelectActivity && (
                          <button
                            type="button"
                            onClick={() => onSelectActivity(act)}
                            className="px-2.5 py-0.5 rounded-full border border-[#B83A24]/35 bg-[#B83A24]/8 text-[#9E2E1A] dark:text-[#F07A65] text-[11px] font-semibold hover:bg-[#B83A24]/15 cursor-pointer min-h-[44px] sm:min-h-[24px]"
                          >
                            Studio
                          </button>
                        )}
                        {onCompareActivities && (
                          <button
                            type="button"
                            onClick={() => onCompareActivities(act, '')}
                            className="px-2.5 py-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93] text-[11px] font-semibold hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] cursor-pointer min-h-[44px] sm:min-h-[24px]"
                          >
                            Compare
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
