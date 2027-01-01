import React, { useState } from 'react';
import type {
  CompetitiveSeasonKey,
  RetrospectiveHorizonMode,
  SportCategory,
} from '../../types';
import { COMPETITIVE_SEASON_OPTIONS } from '../../physiology/retrospectiveEngine';

export interface RetrospectiveTimeSpineProps {
  horizon: RetrospectiveHorizonMode;
  onSelectHorizon: (h: RetrospectiveHorizonMode) => void;
  selectedYear: number;
  onSelectYear: (yr: number) => void;
  selectedSeason: CompetitiveSeasonKey | null;
  onSelectSeason: (s: CompetitiveSeasonKey) => void;
  availableYears: number[];
  selectedSport: SportCategory | 'ALL';
  onSelectSport: (sp: SportCategory | 'ALL') => void;
  selectedMonthIdx?: number;
  onSelectMonthIdx?: (mIdx: number) => void;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const RetrospectiveTimeSpine: React.FC<RetrospectiveTimeSpineProps> = ({
  horizon,
  onSelectHorizon,
  selectedYear,
  onSelectYear,
  selectedSeason,
  onSelectSeason,
  availableYears,
  selectedSport,
  onSelectSport,
  selectedMonthIdx = 0,
  onSelectMonthIdx,
}) => {
  const [mobileMonthsOpen, setMobileMonthsOpen] = useState(false);

  const sports: Array<{ id: SportCategory | 'ALL'; label: string }> = [
    { id: 'Running', label: 'Run' },
    { id: 'Cycling', label: 'Bike' },
    { id: 'Swimming', label: 'Swim' },
    { id: 'ALL', label: 'All' },
  ];

  const tabBase =
    'min-h-[44px] sm:min-h-[26px] px-2.5 py-1 rounded-full text-[11.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer';

  return (
    <div
      data-testid="retrospective-time-spine"
      className="py-2 border-b border-[#CFC9BC] dark:border-[#2C312E] space-y-1.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-0.5 sm:pb-0 [scrollbar-width:none]">
          {availableYears.slice(0, 14).map((yr) => {
            const active = (horizon === 'YEAR' || horizon === 'MONTH') && selectedYear === yr;
            return (
              <button
                key={yr}
                type="button"
                data-testid={`progress-year-${yr}`}
                aria-pressed={active}
                onClick={() => {
                  onSelectYear(yr);
                  onSelectHorizon('YEAR');
                }}
                className={`${tabBase} tabular-nums ${
                  active
                    ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                    : 'text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                {yr}
              </button>
            );
          })}

          <span className="hidden sm:inline-block w-px h-3.5 bg-[#CFC9BC] dark:bg-[#2C312E] mx-1.5 shrink-0" />

          {COMPETITIVE_SEASON_OPTIONS.map((s) => {
            const active = horizon === 'SEASON' && selectedSeason === s.key;
            return (
              <button
                key={s.key}
                type="button"
                data-testid={s.key === 'FALL_XC' ? 'progress-scope-season' : `progress-season-${s.key.toLowerCase()}`}
                aria-pressed={active}
                title={s.rangeLabel}
                onClick={() => {
                  onSelectSeason(s.key);
                  onSelectHorizon('SEASON');
                }}
                className={`${tabBase} ${
                  active
                    ? 'bg-[#1E4D36] text-white'
                    : 'text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                {s.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Sport filter">
          {sports.map((sp) => {
            const active = selectedSport === sp.id;
            return (
              <button
                key={sp.id}
                type="button"
                data-testid={`progress-sport-${sp.id.toLowerCase()}`}
                aria-pressed={active}
                onClick={() => onSelectSport(sp.id)}
                className={`${tabBase} ${
                  active
                    ? 'bg-[#B83A24] text-white'
                    : 'text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                }`}
              >
                {sp.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Month selector appears crisply on desktop; collapsible on mobile to prevent pill soup */}
      {(horizon === 'YEAR' || horizon === 'MONTH') && onSelectMonthIdx && (
        <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="sm:hidden flex items-center justify-between">
            <button
              type="button"
              aria-expanded={mobileMonthsOpen || horizon === 'MONTH'}
              onClick={() => setMobileMonthsOpen((v) => !v)}
              className="min-h-[36px] px-3 rounded-full bg-[var(--mr-wb-inset)] text-[11.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] cursor-pointer"
            >
              {horizon === 'MONTH' ? `${MONTHS[selectedMonthIdx]} ${selectedYear} ▾` : `Months (${selectedYear}) ▾`}
            </button>
          </div>
          <div
            className={`${
              mobileMonthsOpen || horizon === 'MONTH' ? 'flex' : 'hidden sm:flex'
            } items-center gap-1 overflow-x-auto pt-1 sm:pt-0 [scrollbar-width:none]`}
          >
            <button
              type="button"
              data-testid="spine-horizon-full-year"
              aria-pressed={horizon === 'YEAR'}
              onClick={() => {
                onSelectHorizon('YEAR');
                setMobileMonthsOpen(false);
              }}
              className={`${tabBase} ${
                horizon === 'YEAR'
                  ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
              }`}
            >
              Full {selectedYear}
            </button>
            {MONTHS.map((m, idx) => {
              const active = horizon === 'MONTH' && selectedMonthIdx === idx;
              return (
                <button
                  key={m}
                  type="button"
                  data-testid={`progress-month-${idx}`}
                  aria-pressed={active}
                  onClick={() => {
                    onSelectMonthIdx(idx);
                    onSelectHorizon('MONTH');
                  }}
                  className={`${tabBase} ${
                    active
                      ? 'bg-[#EDE9DF] dark:bg-[#242826] text-[#121413] dark:text-[#F6F3EC]'
                      : 'text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
