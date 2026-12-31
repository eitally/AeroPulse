import React, { useState } from 'react';
import type {
  DistanceUnit,
  HabitAndCircadianProfile,
  OnThisWeekEcho,
} from '../../types';
import { formatDistance, formatPace } from '../../utils/formatters';

export interface HabitAutobiographyStripProps {
  profile: HabitAndCircadianProfile;
  echoes: OnThisWeekEcho[];
  distanceUnit: DistanceUnit;
  schoolMode?: boolean;
  onOpenEchoActivity?: (activityId: string) => void;
}

export const HabitAutobiographyStrip: React.FC<HabitAutobiographyStripProps> = ({
  profile,
  echoes,
  distanceUnit,
  schoolMode = false,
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
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[13.5px] font-extrabold tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
          Rhythm &amp; Streaks
        </h3>
        <span className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
          {totalSessions.toLocaleString()} sessions
        </span>
      </div>

      {/* Interactive Weekday Bars with Hover Datum Readout */}
      <div className="relative">
        <svg viewBox="0 0 420 88" className="w-full h-auto block" role="img" aria-label="Weekday run frequency">
          {orderedDays.map((d, i) => {
            const bw = 44;
            const gap = 14;
            const x = 14 + i * (bw + gap);
            const h = Math.max(4, (d.count / maxDayCount) * 44);
            const y = 60 - h;
            const isMost = profile.mostOftenWeekday?.weekdayIdx === d.weekdayIdx && d.count > 0;
            const isLeast =
              profile.leastOftenWeekday?.weekdayIdx === d.weekdayIdx &&
              d.count > 0 &&
              profile.mostOftenWeekday?.weekdayIdx !== d.weekdayIdx;
            const fill = isMost ? '#1E4D36' : isLeast ? '#B83A24' : '#CFC9BC';
            return (
              <g
                key={d.shortLabel}
                onMouseEnter={() => setHoveredDayIdx(i)}
                onMouseLeave={() => setHoveredDayIdx(null)}
                className="cursor-pointer"
              >
                <rect x={x} y={y} width={bw} height={h} rx={2} fill={fill} opacity={hoveredDayIdx === i ? 1 : 0.88} />
                <text
                  x={x + bw / 2}
                  y={y - 4}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  className="fill-[#121413] dark:fill-[#F6F3EC] tabular-nums"
                >
                  {d.count}
                </text>
                <text
                  x={x + bw / 2}
                  y={73}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  className="fill-[#121413] dark:fill-[#F6F3EC]"
                >
                  {d.shortLabel}
                </text>
                <text
                  x={x + bw / 2}
                  y={85}
                  textAnchor="middle"
                  fontSize="8.5"
                  className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums"
                >
                  {d.count > 0 ? formatDistance(d.avgMeters, distanceUnit, 1).replace(` ${distanceUnit}`, '') : '—'}
                </text>
              </g>
            );
          })}
        </svg>

        {hovDay && (
          <div className="pointer-events-none absolute right-0 top-0 rounded-[4px] bg-[#121413] text-[#F6F3EC] px-2 py-1 text-[10px] font-mono tabular-nums shadow-md">
            {hovDay.label}: {hovDay.count} runs · avg {formatDistance(hovDay.avgMeters, distanceUnit, 1)}
            {hovDay.avgEf ? ` · EF ${hovDay.avgEf.toFixed(2)}` : ''}
          </div>
        )}
      </div>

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
        <div className="flex h-3 w-full overflow-hidden">
          <div style={{ width: `${amPct}%` }} className="bg-[#0D9488]" title={`AM: ${profile.circadian.amCount}`} />
          <div style={{ width: `${midPct}%` }} className="bg-[#D97706]" title={`Midday: ${profile.circadian.middayCount}`} />
          <div style={{ width: `${pmPct}%` }} className="bg-[#121413] dark:bg-[#F6F3EC]" title={`PM: ${profile.circadian.pmCount}`} />
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-[10.5px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
          <span>AM {amPct}% ({profile.circadian.amCount})</span>
          <span>Mid {midPct}% ({profile.circadian.middayCount})</span>
          <span>PM {pmPct}% ({profile.circadian.pmCount})</span>
          {profile.circadian.doubleDayCount > 0 && (
            <span>2× {profile.circadian.doubleDayCount}</span>
          )}
        </div>
      </div>

      {/* Streaks & Comebacks Hairline Strip (School/U18 emphasizes Weekly Consistency) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-b border-[#CFC9BC] dark:border-[#2C312E] py-2 gap-y-2">
        <div className="pr-2 sm:border-r border-[#CFC9BC] dark:border-[#2C312E]">
          <div className="text-[14px] font-bold text-[#1E4D36] dark:text-[#86EFAC] tabular-nums">
            {profile.streaks.activeWeeklyConsistencyStreak} wks
          </div>
          <div className="text-[10px] text-[#57544D] dark:text-[#A39E93]">
            ≥{profile.streaks.weeklyTargetDays} d/wk
          </div>
        </div>
        {!schoolMode ? (
          <>
            <div className="sm:px-2.5 sm:border-r border-[#CFC9BC] dark:border-[#2C312E]">
              <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] tabular-nums">
                {profile.streaks.longestDayStreak?.days || 0} d
              </div>
              <div className="text-[10px] text-[#57544D] dark:text-[#A39E93]">
                Best {profile.streaks.longestDayStreak?.startIso.slice(0, 4) || 'streak'}
              </div>
            </div>
            <div className="pr-2 sm:px-2.5 sm:border-r border-[#CFC9BC] dark:border-[#2C312E]">
              <div className="text-[14px] font-bold text-[#9E2E1A] dark:text-[#F07A65] tabular-nums">
                {profile.streaks.longestBreak?.days || 0} d
              </div>
              <div className="text-[10px] text-[#57544D] dark:text-[#A39E93]">Longest break</div>
            </div>
            <div className="sm:pl-2.5">
              <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] tabular-nums">
                {profile.streaks.comebackChapter
                  ? `+${formatDistance(profile.streaks.comebackChapter.distanceMetersSinceBreak, distanceUnit, 0)}`
                  : `${profile.streaks.activeDayStreak} d`}
              </div>
              <div className="text-[10px] text-[#57544D] dark:text-[#A39E93]">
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
            <div className="text-[10px] text-[#57544D] dark:text-[#A39E93]">
              Rest days preserve weekly consistency
            </div>
          </div>
        )}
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
