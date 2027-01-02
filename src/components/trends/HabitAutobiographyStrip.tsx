import React, { useState } from 'react';
import type {
  DistanceUnit,
  HabitAndCircadianProfile,
  OnThisWeekEcho,
} from '../../types';
import { formatDistance, formatPace } from '../../utils/formatters';
import { ChartInfoTooltip } from '../ChartInfoTooltip';

export interface HabitAutobiographyStripProps {
  profile: HabitAndCircadianProfile;
  echoes: OnThisWeekEcho[];
  distanceUnit: DistanceUnit;
  schoolMode?: boolean;
  scopeLabel?: string;
  onOpenEchoActivity?: (activityId: string) => void;
}

export const HabitAutobiographyStrip: React.FC<HabitAutobiographyStripProps> = ({
  profile,
  echoes,
  distanceUnit,
  schoolMode = false,
  scopeLabel,
  onOpenEchoActivity,
}) => {
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const totalSessions =
    profile.circadian.amCount + profile.circadian.middayCount + profile.circadian.pmCount;
  const denom = Math.max(1, totalSessions);
  const amPct = Math.round((profile.circadian.amCount / denom) * 100);
  const midPct = Math.round((profile.circadian.middayCount / denom) * 100);
  const pmPct = Math.max(0, 100 - amPct - midPct);

  const orderedDays = [1, 2, 3, 4, 5, 6, 0].map(
    (idx) => profile.weekdayBuckets.find((b) => b.weekdayIdx === idx)!
  );
  const maxDayCount = Math.max(1, ...orderedDays.map((d) => d.count));

  const hovDay = hoveredDayIdx !== null ? orderedDays[hoveredDayIdx] : null;

  return (
    <div data-testid="habit-autobiography-strip" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-[13.5px] font-extrabold tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
            Rhythm &amp; Streaks
          </h3>
          <ChartInfoTooltip
            title="Rhythm & Streaks"
            subtitle="Weekday habits, circadian timing & consistency"
            whatItMeasures="Bars show how many sessions you start on each weekday (count above each bar, average distance below). Green highlights your most frequent day; clay marks your least frequent. Time of Day splits AM (<11am), Midday (11am–4pm), and PM (≥4pm)."
            benchmarks="Weekly consistency tracks unbroken weeks meeting ≥4 active days. Longest Break counts your largest gap between logged sessions."
            coachingAction="Anchor key workouts to your most consistent day and time of day for better aerobic efficiency."
          />
          {scopeLabel && (
            <span className="px-2 py-0.5 rounded-full border border-[#CFC9BC] dark:border-[#2C312E] font-mono text-[10.5px] font-semibold text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
              {scopeLabel}
            </span>
          )}
          <span className="inline-flex items-center gap-3 text-[11px] font-mono text-[#57544D] dark:text-[#A39E93]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 inline-block rounded-[2px] bg-[#1E4D36] dark:bg-[#34D399]" /> Most
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 inline-block rounded-[2px] bg-[#B83A24]" /> Least
            </span>
          </span>
        </div>
        <span className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
          {totalSessions.toLocaleString()} sessions · count above, avg {distanceUnit} below
        </span>
      </div>

      {/* Crisp 2-Column Desktop Layout (prevents 1374x288 toy-block stretching) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 relative max-w-[520px] w-full">
          <svg viewBox="0 0 420 108" className="w-full h-auto block" role="img" aria-label="Weekday run frequency">
            {orderedDays.map((d, i) => {
              const bw = 42;
              const gap = 15;
              const x = 14 + i * (bw + gap);
              const h = Math.max(4, (d.count / maxDayCount) * 48);
              const y = 66 - h;
              const isMost = profile.mostOftenWeekday?.weekdayIdx === d.weekdayIdx && d.count > 0;
              const isLeast =
                profile.leastOftenWeekday?.weekdayIdx === d.weekdayIdx &&
                d.count > 0 &&
                profile.mostOftenWeekday?.weekdayIdx !== d.weekdayIdx;
              const fillClass = isMost
                ? 'fill-[#1E4D36] dark:fill-[#34D399]'
                : isLeast
                  ? 'fill-[#B83A24]'
                  : 'fill-[#CFC9BC] dark:fill-[#3A403C]';
              return (
                <g
                  key={d.shortLabel}
                  onMouseEnter={() => setHoveredDayIdx(i)}
                  onMouseLeave={() => setHoveredDayIdx(null)}
                  className="cursor-pointer"
                >
                  <rect x={x} y={y} width={bw} height={h} rx={2} className={fillClass} opacity={hoveredDayIdx === i ? 1 : 0.88} />
                  <text
                    x={x + bw / 2}
                    y={y - 5}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    className="fill-[#121413] dark:fill-[#F6F3EC] tabular-nums"
                  >
                    {d.count}
                  </text>
                  <text
                    x={x + bw / 2}
                    y={82}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    className="fill-[#121413] dark:fill-[#F6F3EC]"
                  >
                    {d.shortLabel}
                  </text>
                  <text
                    x={x + bw / 2}
                    y={98}
                    textAnchor="middle"
                    fontSize="11"
                    className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
                  >
                    {d.count > 0 ? formatDistance(d.avgMeters, distanceUnit, 1).replace(` ${distanceUnit}`, '') : '—'}
                  </text>
                </g>
              );
            })}
          </svg>

          {hovDay && (
            <div className="pointer-events-none absolute right-0 top-0 rounded-[4px] bg-[#121413] text-[#F6F3EC] px-2 py-1 text-[11px] font-mono tabular-nums shadow-md">
              {hovDay.label}: {hovDay.count} runs · avg {formatDistance(hovDay.avgMeters, distanceUnit, 1)}
              {hovDay.avgEf ? ` · EF ${hovDay.avgEf.toFixed(2)}` : ''}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-3.5">
          {/* Circadian Bar + EF Payoff */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-[11px]">
              <strong className="text-[#121413] dark:text-[#F6F3EC]">Time of Day</strong>
              {profile.circadian.payoffSummary && (
                <span className="font-semibold text-[#1E4D36] dark:text-[#86EFAC] tabular-nums">
                  {profile.circadian.payoffSummary}
                </span>
              )}
            </div>
            <div className="flex h-3 w-full overflow-hidden rounded-[2px]">
              <div style={{ width: `${amPct}%` }} className="bg-[#0D9488]" title={`AM: ${profile.circadian.amCount}`} />
              <div style={{ width: `${midPct}%` }} className="bg-[#D97706]" title={`Midday: ${profile.circadian.middayCount}`} />
              <div style={{ width: `${pmPct}%` }} className="bg-[#121413] dark:bg-[#F6F3EC]" title={`PM: ${profile.circadian.pmCount}`} />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
              <span>AM {amPct}% ({profile.circadian.amCount})</span>
              <span>Mid {midPct}% ({profile.circadian.middayCount})</span>
              <span>PM {pmPct}% ({profile.circadian.pmCount})</span>
              {profile.circadian.doubleDayCount > 0 && (
                <span>Double days: {profile.circadian.doubleDayCount}</span>
              )}
            </div>
          </div>

          {/* Streaks & Comebacks Hairline Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-b border-[#CFC9BC] dark:border-[#2C312E] py-2 gap-y-2">
            <div className="pr-2 sm:border-r border-[#CFC9BC] dark:border-[#2C312E]">
              <div className="text-[14px] font-bold text-[#1E4D36] dark:text-[#86EFAC] tabular-nums">
                {profile.streaks.activeWeeklyConsistencyStreak} wks
              </div>
              <div className="text-[11px] text-[#57544D] dark:text-[#A39E93]">
                ≥{profile.streaks.weeklyTargetDays} d/wk
              </div>
            </div>
            {!schoolMode ? (
              <>
                <div className="sm:px-2.5 sm:border-r border-[#CFC9BC] dark:border-[#2C312E]">
                  <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] tabular-nums">
                    {profile.streaks.longestDayStreak?.days || 0} d
                  </div>
                  <div className="text-[11px] text-[#57544D] dark:text-[#A39E93]">
                    Best {profile.streaks.longestDayStreak?.startIso.slice(0, 4) || 'streak'}
                  </div>
                </div>
                <div className="pr-2 sm:px-2.5 sm:border-r border-[#CFC9BC] dark:border-[#2C312E]">
                  <div className="text-[14px] font-bold text-[#9E2E1A] dark:text-[#F07A65] tabular-nums">
                    {profile.streaks.longestBreak?.days || 0} d
                  </div>
                  <div className="text-[11px] text-[#57544D] dark:text-[#A39E93]">Longest break</div>
                </div>
                <div className="sm:pl-2.5">
                  <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] tabular-nums">
                    {profile.streaks.comebackChapter
                      ? `+${formatDistance(profile.streaks.comebackChapter.distanceMetersSinceBreak, distanceUnit, 0)}`
                      : `${profile.streaks.activeDayStreak} d`}
                  </div>
                  <div className="text-[11px] text-[#57544D] dark:text-[#A39E93]">
                    {profile.streaks.comebackChapter
                      ? `since ${profile.streaks.comebackChapter.sinceIso.slice(0, 7)}`
                      : 'Current streak'}
                  </div>
                </div>
              </>
            ) : (
              <div className="sm:pl-2.5 col-span-1 sm:col-span-3">
                <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] tabular-nums">
                  Best: {profile.streaks.longestWeeklyConsistencyStreak} wks
                </div>
                <div className="text-[11px] text-[#57544D] dark:text-[#A39E93]">
                  Rest days preserve weekly consistency
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* On This Week in Past Years */}
      {echoes.length > 0 && (
        <div className="space-y-1">
          <div className="flex items-baseline justify-between text-[11px] font-bold text-[#121413] dark:text-[#F6F3EC]">
            <span>On This Week</span>
            <span className="font-normal text-[#57544D] dark:text-[#A39E93]">Prior years</span>
          </div>
          <div className="divide-y divide-black/[0.08] dark:divide-white/[0.08]">
            {echoes.map((echo) => (
              <button
                key={echo.activityId}
                type="button"
                onClick={() => onOpenEchoActivity?.(echo.activityId)}
                className="w-full min-h-[44px] sm:min-h-[28px] py-1.5 flex items-center justify-between gap-2 text-left text-[11.5px] hover:opacity-75 transition-opacity cursor-pointer"
              >
                <span className="truncate text-[#121413] dark:text-[#F6F3EC]">
                  <strong className="tabular-nums">{echo.year}</strong> · {echo.name}
                </span>
                <span className="shrink-0 tabular-nums text-[#57544D] dark:text-[#A39E93]">
                  {echo.displayTime
                    ? echo.displayTime
                    : `${formatDistance(echo.distanceMeters, distanceUnit, 1)}${
                        echo.paceSecsPerKm ? ` · ${formatPace(echo.paceSecsPerKm, distanceUnit)}` : ''
                      }`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
