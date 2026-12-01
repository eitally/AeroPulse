import React from 'react';
import { Calendar, Plus } from '../icons/PhosphorIcons';
import {
  MEET_READINESS_AREAS,
  formatMeetShortDate,
  type ScheduledMeetItem,
} from '../../utils/meetDayScheduleHelpers';
import type { TeamEventRsvpCounts } from '../../types';

export interface SeasonHorizonBarProps {
  meets: ScheduledMeetItem[];
  selectedMeetId: string | null;
  rsvpCountsByEventId: Record<string, TeamEventRsvpCounts>;
  todayIso: string;
  showMonthGrid: boolean;
  onSelectMeet: (meetId: string) => void;
  onToggleMonthGrid: () => void;
  onOpenScheduleMeet: () => void;
}

function runWithViewTransition(fn: () => void): void {
  if (
    typeof document !== 'undefined' &&
    typeof (document as Document & { startViewTransition?: (cb: () => void) => unknown })
      .startViewTransition === 'function'
  ) {
    (
      document as Document & { startViewTransition: (cb: () => void) => unknown }
    ).startViewTransition(fn);
    return;
  }
  fn();
}

function SignOffProgressRing({
  signedCount,
  total,
  isSelected,
}: {
  signedCount: number;
  total: number;
  isSelected: boolean;
}) {
  const safeTotal = Math.max(1, total);
  const segments = Array.from({ length: safeTotal }, (_, i) => i);
  const cx = 12;
  const cy = 12;
  const r = 9;
  const spanDeg = 360 / safeTotal;
  const gapDeg = 8;

  const arcPath = (idx: number) => {
    const startAngle = (-90 + idx * spanDeg + gapDeg / 2) * (Math.PI / 180);
    const endAngle = (-90 + (idx + 1) * spanDeg - gapDeg / 2) * (Math.PI / 180);
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  };

  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      {segments.map((idx) => {
        const filled = idx < signedCount;
        return (
          <path
            key={idx}
            d={arcPath(idx)}
            fill="none"
            strokeWidth="2.4"
            strokeLinecap="round"
            stroke={
              filled
                ? signedCount >= safeTotal
                  ? isSelected
                    ? '#86EFAC'
                    : '#1E4D36'
                  : isSelected
                    ? 'var(--ap-school-accent-dark, #F07A65)'
                    : 'var(--ap-school-accent-text, #9E2E1A)'
                : isSelected
                  ? 'rgba(246,243,236,0.28)'
                  : 'rgba(18,20,19,0.22)'
            }
          />
        );
      })}
      <text
        x="12"
        y="14.5"
        textAnchor="middle"
        fontSize="7"
        fontWeight="800"
        fontFamily="monospace"
        fill={isSelected ? '#F6F3EC' : 'currentColor'}
      >
        {signedCount}
      </text>
    </svg>
  );
}

/**
 * Continuous 76px desktop Season & Week Horizon strip (Horizon Studio Pillar).
 * Reclaims horizontal viewport width from the monthly calendar rail while keeping
 * one-click access to the monthly grid and meet scheduling composer.
 */
export const SeasonHorizonBar: React.FC<SeasonHorizonBarProps> = ({
  meets,
  selectedMeetId,
  rsvpCountsByEventId,
  todayIso,
  showMonthGrid,
  onSelectMeet,
  onToggleMonthGrid,
  onOpenScheduleMeet,
}) => {
  return (
    <section
      data-testid="season-horizon-bar"
      aria-label="Season Meet Horizon"
      className="hidden lg:flex items-center gap-3 min-h-[76px] border-y border-ap-frame/15 dark:border-ap-edge-dark bg-ap-surface-warm/75 dark:bg-ap-carbon/60 px-3 py-2"
    >
      <div className="shrink-0 pr-3 border-r border-ap-frame/15 dark:border-ap-edge-dark">
        <div className="font-mono text-2xs font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
          Season Horizon
        </div>
        <div className="font-mono text-xs font-extrabold tabular-nums text-ap-ink dark:text-ap-chalk">
          {meets.length} Meet{meets.length === 1 ? '' : 's'}
        </div>
      </div>

      <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
        {meets.length === 0 ? (
          <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark px-2">
            No meets scheduled yet — add your dual or invitational meet on the right.
          </span>
        ) : (
          meets.map((m) => {
            const isSelected = m.id === selectedMeetId;
            const signedCount = Object.keys(m.coachAreaSignOffs || {}).length;
            const counts = m.eventId ? rsvpCountsByEventId[m.eventId] : undefined;
            const isToday = m.date === todayIso;
            const totalResponses = counts ? counts.going + counts.late + counts.out + counts.conflict : 0;
            const goingPct =
              counts && totalResponses > 0 ? Math.round((counts.going / totalResponses) * 100) : 0;
            return (
              <button
                key={m.id}
                type="button"
                data-testid={`horizon-meet-node-${m.id}`}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => runWithViewTransition(() => onSelectMeet(m.id))}
                className={`shrink-0 min-w-[188px] max-w-[232px] px-2.5 py-1.5 text-left rounded-[2px] border transition-colors cursor-pointer flex items-center gap-2.5 ${
                  isSelected
                    ? 'bg-ap-obsidian text-ap-chalk border-ap-obsidian dark:bg-ap-turf dark:border-[var(--ap-school-accent-dark)]'
                    : 'bg-white dark:bg-ap-carbon border-ap-frame/15 dark:border-ap-edge-dark text-ap-ink dark:text-ap-chalk hover:border-ap-frame/45'
                }`}
              >
                <SignOffProgressRing
                  signedCount={signedCount}
                  total={MEET_READINESS_AREAS.length}
                  isSelected={isSelected}
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-1 font-mono text-2xs tabular-nums">
                    <span
                      className={
                        isSelected
                          ? 'text-ap-volt font-bold'
                          : isToday
                            ? 'ap-text-brand font-bold'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                      }
                    >
                      {isToday ? 'TODAY' : formatMeetShortDate(m.date)}
                    </span>
                    {counts && (
                      <span className={isSelected ? 'text-stone-300' : 'text-ap-muted dark:text-ap-muted-dark'}>
                        {counts.going} going
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-extrabold truncate leading-tight">{m.title}</div>
                  <div
                    className={`h-1 w-full overflow-hidden rounded-[1px] ${
                      isSelected ? 'bg-white/20' : 'bg-black/10 dark:bg-white/10'
                    }`}
                  >
                    <div
                      className={`h-full ${
                        isSelected ? 'bg-[#86EFAC]' : 'bg-[#1E4D36] dark:bg-emerald-400'
                      }`}
                      style={{ width: `${Math.max(goingPct, signedCount > 0 ? 15 : 0)}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="shrink-0 flex items-center gap-2 pl-2 border-l border-ap-frame/15 dark:border-ap-edge-dark">
        <button
          type="button"
          data-testid="horizon-toggle-month-grid"
          aria-pressed={showMonthGrid}
          onClick={onToggleMonthGrid}
          className={`mr-bracket-action min-h-[36px] ${
            showMonthGrid ? 'underline decoration-2 underline-offset-4 ap-text-brand' : ''
          }`}
        >
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span>{showMonthGrid ? '[ Hide Grid ]' : '[ Month Grid ]'}</span>
        </button>
        <button
          type="button"
          data-testid="horizon-schedule-meet-btn"
          onClick={onOpenScheduleMeet}
          className="mr-ink-stamp min-h-[36px] px-3 py-1.5 text-2xs font-mono uppercase tracking-wide inline-flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>Schedule Meet</span>
        </button>
      </div>
    </section>
  );
};
