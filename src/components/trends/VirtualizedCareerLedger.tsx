import React, { useMemo, useRef, useState } from 'react';
import type { CareerLedgerFilter, DistanceUnit, UnifiedActivity } from '../../types';
import {
  filterAndSummarizeCareerLedger,
  serializeCareerLedgerCsv,
} from '../../physiology/retrospectiveCohortsEngine';
import {
  isOfficialRaceActivity,
  resolveActivityDistanceMeters,
  resolveActivityDurationSecs,
  resolveActivityIsoDate,
  resolveActivitySourceTag,
} from '../../physiology/retrospectiveEngine';
import { formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';

export interface VirtualizedCareerLedgerProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onCompareActivities?: (primary: UnifiedActivity, compareActivityId: string) => void;
}

const ROW_HEIGHT = 38;
const VIEWPORT_HEIGHT = 340;

export const VirtualizedCareerLedger: React.FC<VirtualizedCareerLedgerProps> = ({
  activities,
  distanceUnit,
  onSelectActivity,
  onCompareActivities,
}) => {
  const [filter, setFilter] = useState<CareerLedgerFilter>({
    searchQuery: '',
    minDistanceMeters: 0,
    surface: 'ALL',
    gearId: 'ALL',
    officialOrPrOnly: false,
    startIso: null,
    endIso: null,
    sortBy: 'DATE_DESC',
  });
  const [scrollTop, setScrollTop] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hoverBarIdx, setHoverBarIdx] = useState<number | null>(null);
  const [rangeStartIso, setRangeStartIso] = useState<string | null>(null);
  const brushRef = useRef<SVGSVGElement | null>(null);

  const toggleSort = (asc: CareerLedgerFilter['sortBy'], desc: CareerLedgerFilter['sortBy'], defaultDesc = true) => {
    setFilter((f) => ({
      ...f,
      sortBy:
        f.sortBy === desc ? asc : f.sortBy === asc ? desc : defaultDesc ? desc : asc,
    }));
  };
  const sortArrow = (asc: CareerLedgerFilter['sortBy'], desc: CareerLedgerFilter['sortBy']) =>
    filter.sortBy === asc ? ' ↑' : filter.sortBy === desc ? ' ↓' : '';

  const { rows, summary } = useMemo(
    () => filterAndSummarizeCareerLedger(activities, filter),
    [activities, filter]
  );

  // Timeline Histogram buckets (by quarter across full archive)
  const timelineBuckets = useMemo(() => {
    const map = new Map<string, { label: string; startIso: string; endIso: string; meters: number; count: number }>();
    for (const act of activities) {
      const iso = resolveActivityIsoDate(act);
      if (!iso || iso.length < 7) continue;
      const yr = iso.slice(0, 4);
      const q = Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1;
      const startM = String((q - 1) * 3 + 1).padStart(2, '0');
      const endM = String(q * 3).padStart(2, '0');
      const key = `${yr}-Q${q}`;
      const cur = map.get(key) || {
        label: key,
        startIso: `${yr}-${startM}-01`,
        endIso: `${yr}-${endM}-31`,
        meters: 0,
        count: 0,
      };
      cur.meters += resolveActivityDistanceMeters(act);
      cur.count += 1;
      map.set(key, cur);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, v]) => v);
  }, [activities]);

  const maxBucketM = Math.max(1, ...timelineBuckets.map((b) => b.meters));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleDownload = (format: 'CSV' | 'JSON') => {
    const content =
      format === 'CSV'
        ? serializeCareerLedgerCsv(rows, distanceUnit)
        : JSON.stringify(
            rows.map((r) => ({
              date: resolveActivityIsoDate(r),
              name: r.name,
              source: resolveActivitySourceTag(r),
              surface: r.subType,
              distanceMeters: Math.round(resolveActivityDistanceMeters(r)),
              durationSecs: Math.round(resolveActivityDurationSecs(r)),
              avgHr: r.avgHr || null,
              efficiencyFactor: r.efficiencyFactor || null,
              trainingLoad: r.trainingLoad || null,
              gear: r.gearName || null,
            })),
            null,
            2
          );
    const blob = new Blob([content], { type: format === 'CSV' ? 'text/csv;charset=utf-8;' : 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meetready-career-ledger.${format.toLowerCase()}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Virtual windowing
  const totalHeight = rows.length * ROW_HEIGHT;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 4);
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + 8;
  const endIdx = Math.min(rows.length, startIdx + visibleCount);
  const visibleRows = rows.slice(startIdx, endIdx);

  const elevText =
    distanceUnit === 'km'
      ? `+${Math.round(summary.totalElevGainMeters).toLocaleString()} m`
      : `+${Math.round(summary.totalElevGainMeters * 3.28084).toLocaleString()} ft`;

  const selectedPair = selectedIds
    .map((id) => activities.find((a) => a.id === id))
    .filter((a): a is UnifiedActivity => Boolean(a));

  const hasMixedSports = useMemo(
    () => rows.some((r) => r.sportCategory !== 'Running'),
    [rows]
  );

  const hovBar = hoverBarIdx !== null ? timelineBuckets[hoverBarIdx] : null;

  return (
    <section data-testid="virtualized-career-ledger" className="py-4 pb-24 space-y-3">
      {/* Interactive Multi-Year Timeline Brush */}
      {timelineBuckets.length >= 2 && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <strong className="text-[#121413] dark:text-[#F6F3EC]">
              Timeline Filter
              {filter.startIso || filter.endIso
                ? ` · ${filter.startIso || 'Start'} – ${filter.endIso || 'Now'}`
                : ' · All Time (click quarter, or 2 quarters for range)'}
            </strong>
            <div className="flex items-center gap-3">
              {hovBar && (
                <span className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                  {hovBar.label}: {formatDistance(hovBar.meters, distanceUnit, 0)} ({hovBar.count})
                </span>
              )}
              {(filter.startIso || filter.endIso) && (
                <button
                  type="button"
                  onClick={() => {
                    setRangeStartIso(null);
                    setFilter((f) => ({ ...f, startIso: null, endIso: null }));
                  }}
                  className="px-2.5 rounded-full border border-[#B83A24]/35 bg-[#B83A24]/8 text-[#9E2E1A] dark:text-[#F07A65] text-[11px] font-semibold hover:bg-[#B83A24]/15 cursor-pointer min-h-[44px] sm:min-h-[24px]"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
          <svg
            ref={brushRef}
            viewBox="0 0 980 62"
            className="w-full h-auto block select-none cursor-pointer"
            role="img"
            aria-label="Career timeline histogram filter"
            onMouseLeave={() => setHoverBarIdx(null)}
          >
            {timelineBuckets.map((b, i) => {
              const slotW = 960 / timelineBuckets.length;
              const x = 10 + i * slotW;
              const bw = Math.max(3, slotW - 2);
              const h = Math.max(3, (b.meters / maxBucketM) * 38);
              const inWin =
                (!filter.startIso || b.endIso >= filter.startIso) &&
                (!filter.endIso || b.startIso <= filter.endIso);
              return (
                <g
                  key={b.label}
                  data-testid={`timeline-brush-bucket-${b.label}`}
                  onMouseEnter={() => setHoverBarIdx(i)}
                  onClick={() => {
                    if (filter.startIso === b.startIso && filter.endIso === b.endIso && !rangeStartIso) {
                      setFilter((f) => ({ ...f, startIso: null, endIso: null }));
                    } else if (!rangeStartIso) {
                      setRangeStartIso(b.startIso);
                      setFilter((f) => ({ ...f, startIso: b.startIso, endIso: b.endIso }));
                    } else {
                      const s = rangeStartIso <= b.startIso ? rangeStartIso : b.startIso;
                      const e = rangeStartIso <= b.startIso ? b.endIso : `${rangeStartIso.slice(0, 4)}-${String(Number(rangeStartIso.slice(5, 7)) + 2).padStart(2, '0')}-31`;
                      setRangeStartIso(null);
                      setFilter((f) => ({ ...f, startIso: s, endIso: e }));
                    }
                  }}
                >
                  <rect x={x} y={44 - h} width={bw} height={h} fill={inWin ? '#B83A24' : '#CFC9BC'} rx={1} />
                  {(timelineBuckets.length <= 16 || i % Math.ceil(timelineBuckets.length / 10) === 0) && (
                    <text x={x + bw / 2} y={58} textAnchor="middle" fontSize="9" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                      {b.label.slice(0, 4)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* Ruled Broadsheet Live Summary Strip */}
      <div
        data-testid="career-ledger-summary-strip"
        className="border-t-2 border-b-2 border-[#121413] dark:border-[#F6F3EC] bg-[#EFEBE1] dark:bg-[#171A18] px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 text-[12px] tabular-nums"
      >
        <span><strong>{summary.runCount}</strong> {hasMixedSports ? 'sessions' : 'runs'}</span>
        <span><strong>{formatDistance(summary.totalDistanceMeters, distanceUnit, 1)}</strong></span>
        <span><strong>{(summary.totalMovingSecs / 3600).toFixed(1)}h</strong></span>
        <span><strong>{elevText}</strong></span>
        <span><span className="md:hidden">Avg pace</span><span className="hidden md:inline">Avg GAP</span> <strong>{summary.avgGapSecsPerKm ? formatPace(summary.avgGapSecsPerKm, distanceUnit) : '—'}</strong></span>
        <span>Avg HR <strong>{summary.avgHr ? `${summary.avgHr} bpm` : '—'}</strong></span>
        {summary.hasZoneData && (
          <span>
            <span className="md:hidden">Easy / Steady / Hard: </span>
            <span className="hidden md:inline">Z1–2 / Z3–4 / Z5+: </span>
            <strong>{summary.zoneLowPct}/{summary.zoneModPct}/{summary.zoneHighPct}%</strong>
          </span>
        )}
      </div>

      {/* Filter Toolbar & Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="search"
            value={filter.searchQuery}
            onChange={(e) => setFilter((f) => ({ ...f, searchQuery: e.target.value }))}
            placeholder="Search title, meet, gear…"
            aria-label="Search career ledger"
            className="min-h-[44px] sm:min-h-[30px] w-56 px-2.5 rounded-[4px] bg-white dark:bg-[#1A1D1B] border border-[#CFC9BC] dark:border-[#2C312E] text-[12px] text-[#121413] dark:text-[#F6F3EC]"
          />
          <button
            type="button"
            aria-pressed={filter.minDistanceMeters > 0}
            onClick={() =>
              setFilter((f) => ({
                ...f,
                minDistanceMeters: f.minDistanceMeters > 0 ? 0 : 5 * 1609.344 * 0.985,
              }))
            }
            className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full text-[11.5px] font-semibold cursor-pointer ${
              filter.minDistanceMeters > 0
                ? 'bg-[#B83A24] text-white'
                : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
            }`}
          >
            Dist ≥ {distanceUnit === 'km' ? '8 km' : '5 mi'}
          </button>
          <button
            type="button"
            aria-pressed={filter.officialOrPrOnly}
            onClick={() => setFilter((f) => ({ ...f, officialOrPrOnly: !f.officialOrPrOnly }))}
            className={`min-h-[44px] sm:min-h-[26px] px-2.5 rounded-full text-[11.5px] font-semibold cursor-pointer ${
              filter.officialOrPrOnly
                ? 'bg-[#B83A24] text-white'
                : 'text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
            }`}
          >
            Official / PR
          </button>
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          <button type="button" onClick={() => handleDownload('CSV')} className="px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[11px] font-semibold text-[#121413] dark:text-[#F6F3EC] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] cursor-pointer min-h-[44px] sm:min-h-[26px]">
            Export CSV
          </button>
          <button type="button" onClick={() => handleDownload('JSON')} className="px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] cursor-pointer min-h-[44px] sm:min-h-[26px]">
            JSON
          </button>
        </div>
      </div>

      {selectedPair.length === 2 && (
        <div className="px-3 py-2 bg-[#E4EFE9] dark:bg-[#1E4D36]/30 border-l-3 border-[#1E4D36] flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="truncate">
            <strong>2 selected:</strong> {selectedPair[0].name} vs. {selectedPair[1].name}
          </span>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setSelectedIds([])} className="min-h-[44px] sm:min-h-[26px] px-3 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] text-[11px] font-semibold text-[#57544D] dark:text-[#A39E93] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220] cursor-pointer">
              Clear
            </button>
            {onCompareActivities && (
              <button
                type="button"
                onClick={() => onCompareActivities(selectedPair[0], selectedPair[1].id)}
                className="px-3.5 py-1 rounded-full bg-[#1E4D36] text-white text-[11px] font-bold cursor-pointer"
              >
                Compare in Studio →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Virtualized Scroll Table with Accessible Semantics & Reversible Sort Arrows */}
      <div className="overflow-x-auto">
        <div
          role="table"
          aria-label="Career workout ledger"
          aria-rowcount={rows.length + 1}
          className="min-w-[760px]"
        >
          <div role="rowgroup">
            <div
              role="row"
              aria-rowindex={1}
              className="grid grid-cols-[44px_92px_1fr_112px_80px_112px_58px_58px_58px] items-center px-1 py-1.5 border-b-[1.5px] border-[#121413] dark:border-[#F6F3EC] text-[11px] font-bold text-[#57544D] dark:text-[#A39E93]"
            >
              <span role="columnheader" aria-label="Select" />
              <button role="columnheader" type="button" className="text-left cursor-pointer hover:text-[#121413] dark:hover:text-[#F6F3EC]" onClick={() => toggleSort('DATE_ASC', 'DATE_DESC')}>Date{sortArrow('DATE_ASC', 'DATE_DESC')}</button>
              <span role="columnheader">Activity</span>
              <span role="columnheader">Source</span>
              <button role="columnheader" type="button" className="text-right cursor-pointer hover:text-[#121413] dark:hover:text-[#F6F3EC]" onClick={() => toggleSort('DIST_ASC', 'DIST_DESC')}>Dist{sortArrow('DIST_ASC', 'DIST_DESC')}</button>
              <button role="columnheader" type="button" className="text-right cursor-pointer hover:text-[#121413] dark:hover:text-[#F6F3EC]" onClick={() => toggleSort('PACE_ASC', 'PACE_DESC', false)}>Time / Pace{sortArrow('PACE_ASC', 'PACE_DESC')}</button>
              <button role="columnheader" type="button" className="text-right cursor-pointer hover:text-[#121413] dark:hover:text-[#F6F3EC]" onClick={() => toggleSort('HR_ASC', 'HR_DESC')}>HR{sortArrow('HR_ASC', 'HR_DESC')}</button>
              <button role="columnheader" type="button" className="text-right cursor-pointer hover:text-[#121413] dark:hover:text-[#F6F3EC]" onClick={() => toggleSort('EF_ASC', 'EF_DESC')}><span className="md:hidden">Eff.</span><span className="hidden md:inline">EF</span>{sortArrow('EF_ASC', 'EF_DESC')}</button>
              <button role="columnheader" type="button" className="text-right cursor-pointer hover:text-[#121413] dark:hover:text-[#F6F3EC]" onClick={() => toggleSort('TSS_ASC', 'TSS_DESC')}><span className="md:hidden">Effort</span><span className="hidden md:inline">TSS</span>{sortArrow('TSS_ASC', 'TSS_DESC')}</button>
            </div>
          </div>

          <div
            role="rowgroup"
            className="overflow-y-auto relative"
            style={{ maxHeight: `${VIEWPORT_HEIGHT}px` }}
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          >
            <div style={{ height: `${totalHeight}px`, position: 'relative' }}>
              {visibleRows.map((act, localIdx) => {
                const absIdx = startIdx + localIdx;
                const isSel = selectedIds.includes(act.id);
                const isOff = isOfficialRaceActivity(act);
                const dist = resolveActivityDistanceMeters(act);
                const secs = resolveActivityDurationSecs(act);
                const hasHr = act.avgHr > 0;
                return (
                  <div
                    key={act.id}
                    role="row"
                    aria-rowindex={absIdx + 2}
                    className={`grid grid-cols-[44px_92px_1fr_112px_80px_112px_58px_58px_58px] items-center px-1 border-b border-black/[0.07] dark:border-white/[0.07] text-[12px] ${
                      isSel ? 'bg-[#E4EFE9]/75 dark:bg-[#1E4D36]/25' : ''
                    }`}
                    style={{
                      position: 'absolute',
                      top: `${absIdx * ROW_HEIGHT}px`,
                      left: 0,
                      right: 0,
                      height: `${ROW_HEIGHT}px`,
                    }}
                  >
                    <label className="min-w-[44px] min-h-[38px] flex items-center justify-center cursor-pointer" role="cell">
                      <input
                        type="checkbox"
                        checked={isSel}
                        onChange={() => toggleSelect(act.id)}
                        aria-label={`Select ${act.name} for comparison`}
                        className="w-4 h-4 accent-[#1E4D36] cursor-pointer"
                      />
                    </label>
                    <span role="cell" className="font-mono text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
                      {resolveActivityIsoDate(act)}
                    </span>
                    <button
                      role="cell"
                      type="button"
                      onClick={() => onSelectActivity?.(act)}
                      className="text-left font-semibold truncate pr-2 text-[#121413] dark:text-[#F6F3EC] hover:text-[#B83A24] cursor-pointer"
                    >
                      {act.name}
                    </button>
                    <span role="cell">
                      <span
                        className={`inline-block whitespace-nowrap px-2 py-0.5 rounded-full font-mono text-[11px] font-bold border ${
                          isOff
                            ? 'border-[#A9CBB8] bg-[#E4EFE9] dark:bg-[#1E4D36]/35 text-[#1E4D36] dark:text-[#86EFAC]'
                            : 'border-[#CFC9BC] dark:border-[#2C312E] text-[#57544D] dark:text-[#A39E93]'
                        }`}
                      >
                        {resolveActivitySourceTag(act)}
                      </span>
                    </span>
                    <span role="cell" className="text-right tabular-nums">{formatDistance(dist, distanceUnit, 2)}</span>
                    <span role="cell" className="text-right tabular-nums">
                      {act.officialRaceData?.displayFatTime || formatStopwatch(Math.round(secs))}
                    </span>
                    <span role="cell" className="text-right tabular-nums text-[#57544D] dark:text-[#A39E93]">
                      {hasHr ? Math.round(act.avgHr) : '—'}
                    </span>
                    <span role="cell" className="text-right tabular-nums text-[#57544D] dark:text-[#A39E93]">
                      {hasHr && act.efficiencyFactor > 0.3 ? act.efficiencyFactor.toFixed(2) : '—'}
                    </span>
                    <span role="cell" className="text-right tabular-nums text-[#57544D] dark:text-[#A39E93]">
                      {act.trainingLoad > 0 ? Math.round(act.trainingLoad) : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
