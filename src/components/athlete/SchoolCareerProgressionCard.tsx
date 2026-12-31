import React, { useMemo, useState } from 'react';
import type { AthleteProfile, DistanceUnit, TeamSummaryWithRole, UnifiedActivity } from '../../types';
import {
  computeCareerPrDepthMatrix,
  computeHabitAndCircadianProfile,
  isOfficialRaceActivity,
  resolveActivityDistanceMeters,
  resolveActivityIsoDate,
  resolveActivitySourceTag,
} from '../../physiology/retrospectiveEngine';
import { formatDistance, formatStopwatch } from '../../utils/formatters';

export interface SchoolCareerProgressionCardProps {
  activities: UnifiedActivity[];
  athleteProfile?: AthleteProfile | null;
  activeTeam?: TeamSummaryWithRole | null;
  distanceUnit: DistanceUnit;
  seedMarkLabel?: string | null;
  summerTargetMiles?: number;
  onSelectActivity?: (activity: UnifiedActivity) => void;
}

export const SchoolCareerProgressionCard: React.FC<SchoolCareerProgressionCardProps> = ({
  activities,
  activeTeam,
  distanceUnit,
  seedMarkLabel,
  summerTargetMiles = 300,
  onSelectActivity,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const habit = useMemo(
    () => computeHabitAndCircadianProfile(activities, { sport: 'Running', weeklyTargetDays: 4, distanceUnit }),
    [activities, distanceUnit]
  );

  const prRows = useMemo(
    () => computeCareerPrDepthMatrix(activities, { distanceUnit, schoolMode: true }),
    [activities, distanceUnit]
  );

  // Pick primary progression event (prefer 1600m / 1 Mile / XC 5K official marks)
  const officialMarks = useMemo(() => {
    const offs = activities
      .filter((a) => isOfficialRaceActivity(a) && a.officialRaceData && a.officialRaceData.fatTimeSecs > 0)
      .sort((a, b) => resolveActivityIsoDate(a).localeCompare(resolveActivityIsoDate(b)));
    const byEvent = new Map<string, UnifiedActivity[]>();
    for (const a of offs) {
      const ev = a.officialRaceData?.eventLabel || 'Race';
      const arr = byEvent.get(ev) || [];
      arr.push(a);
      byEvent.set(ev, arr);
    }
    let bestEvent: string | null = null;
    let bestArr: UnifiedActivity[] = [];
    for (const [ev, arr] of byEvent.entries()) {
      if (arr.length > bestArr.length) {
        bestEvent = ev;
        bestArr = arr;
      }
    }
    return { eventLabel: bestEvent, marks: bestArr };
  }, [activities]);

  // Summer Base Club (Jun 16 - Aug 14 latest year)
  const summerMeters = useMemo(() => {
    const latestYr = activities.reduce(
      (mx, a) => Math.max(mx, Number(resolveActivityIsoDate(a).slice(0, 4)) || 0),
      new Date().getFullYear()
    );
    return activities
      .filter((a) => {
        const iso = resolveActivityIsoDate(a);
        const mmdd = iso.slice(5, 10);
        return Number(iso.slice(0, 4)) === latestYr && mmdd >= '06-16' && mmdd <= '08-14';
      })
      .reduce((s, a) => s + resolveActivityDistanceMeters(a), 0);
  }, [activities]);
  const summerTargetMeters =
    distanceUnit === 'km'
      ? Math.round(summerTargetMiles * 1.609344) * 1000
      : summerTargetMiles * 1609.344;
  const summerTargetLabel =
    distanceUnit === 'km' ? `${Math.round(summerTargetMiles * 1.609344)} km` : `${summerTargetMiles} mi`;
  const summerPct = Math.min(100, Math.round((summerMeters / summerTargetMeters) * 100));

  const marks = officialMarks.marks;
  const progDeltaSecs =
    marks.length >= 2
      ? Math.round((marks[marks.length - 1].officialRaceData!.fatTimeSecs - marks[0].officialRaceData!.fatTimeSecs) * 10) / 10
      : null;

  const isXcOnly = activeTeam?.brand?.programDiscipline === 'CROSS_COUNTRY';

  return (
    <section
      data-testid="school-career-progression-card"
      data-safesport-hide-weight="1"
      className="border-t-[1.5px] border-b border-[#121413] dark:border-[#F6F3EC] border-b-[#CFC9BC] dark:border-b-[#2C312E] py-4 space-y-4"
    >
      {/* Weekly Practice Consistency Streak (Respects Rest Days) */}
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[14px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
            Practice Consistency
          </h3>
          <span className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
            ≥{habit.streaks.weeklyTargetDays} d/wk
          </span>
        </div>
        <div className="flex items-baseline gap-2.5">
          <span className="font-display font-extrabold text-[40px] leading-none text-[#1E4D36] dark:text-[#86EFAC] tabular-nums">
            {habit.streaks.activeWeeklyConsistencyStreak}
          </span>
          <span className="text-[13px] font-bold text-[#121413] dark:text-[#F6F3EC]">
            weeks consistent
          </span>
          {habit.streaks.longestWeeklyConsistencyStreak > habit.streaks.activeWeeklyConsistencyStreak && (
            <span className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums">
              (Best: {habit.streaks.longestWeeklyConsistencyStreak})
            </span>
          )}
        </div>
        <div className="grid grid-cols-8 gap-1 pt-1">
          {(habit.streaks.recentWeeklyActiveDots.length > 0
            ? habit.streaks.recentWeeklyActiveDots
            : Array.from({ length: 8 }, (_, i) => ({ weekStartIso: `w${i}`, daysActive: 0, met: false }))
          ).map((dot) => (
            <div
              key={dot.weekStartIso}
              title={`${dot.weekStartIso}: ${dot.daysActive} active day(s)`}
              className={`h-2.5 ${
                dot.met
                  ? 'bg-[#065F46] dark:bg-[#34D399]'
                  : dot.daysActive > 0
                    ? 'bg-[#6ED4A8] dark:bg-[#059669]'
                    : 'bg-[#E8E3D7] dark:bg-[#222624]'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Watchless Official Marks Progression Sparkline (Athletic.net / MileSplit / TFRRS / FAT) */}
      {marks.length === 1 && (
        <div className="pt-3 border-t border-[#CFC9BC] dark:border-[#2C312E] text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
          Latest official mark: <strong className="text-[#121413] dark:text-[#F6F3EC]">{officialMarks.eventLabel} {marks[0].officialRaceData!.displayFatTime}</strong> ({resolveActivityIsoDate(marks[0])}). Log 1 more official mark to plot progression.
        </div>
      )}
      {marks.length >= 2 && (
        <div className="pt-3 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
              {officialMarks.eventLabel} Official Progression
            </h3>
            {progDeltaSecs !== null && (
              <span className="px-2 py-0.5 rounded-full border border-[#A9CBB8] bg-[#E4EFE9] dark:bg-[#1E4D36]/35 text-[#1E4D36] dark:text-[#86EFAC] font-mono text-[11px] font-bold tabular-nums">
                FAT {progDeltaSecs <= 0 ? '−' : '+'}{Math.abs(progDeltaSecs).toFixed(1)}s
              </span>
            )}
          </div>
          {(() => {
            const times = marks.map((m) => m.officialRaceData!.fatTimeSecs);
            const minT = Math.min(...times) - 2;
            const maxT = Math.max(...times) + 2;
            const W = 380;
            const H = 112;
            const pL = 46;
            const pR = 14;
            const pT = 14;
            const pB = 26;
            const pw = W - pL - pR;
            const ph = H - pT - pB;
            const xOf = (i: number) => pL + (i / Math.max(1, marks.length - 1)) * pw;
            const yOf = (s: number) => pT + ((s - minT) / Math.max(1, maxT - minT)) * ph; // faster top
            const pathD = marks
              .map((m, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(m.officialRaceData!.fatTimeSecs).toFixed(1)}`)
              .join(' ');
            const hov = hoveredIdx !== null ? marks[hoveredIdx] : null;
            return (
              <div className="relative">
                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  className="w-full h-auto block"
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  {[minT + 2, (minT + maxT) / 2, maxT - 2].map((tk, idx) => (
                    <g key={idx}>
                      <line x1={pL} y1={yOf(tk)} x2={W - pR} y2={yOf(tk)} className="stroke-[#E2DDD1] dark:stroke-[#2C312E]" />
                      <text x={pL - 6} y={yOf(tk) + 4} textAnchor="end" fontSize="11" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                        {formatStopwatch(Math.round(tk))}
                      </text>
                    </g>
                  ))}
                  <path d={pathD} fill="none" className="stroke-[#1E4D36] dark:stroke-[#34D399]" strokeWidth={2.2} />
                  {marks.map((m, i) => {
                    const cx = xOf(i);
                    const cy = yOf(m.officialRaceData!.fatTimeSecs);
                    return (
                      <g
                        key={m.id}
                        tabIndex={0}
                        role="button"
                        aria-label={`${officialMarks.eventLabel} ${m.officialRaceData!.displayFatTime} on ${resolveActivityIsoDate(m)}`}
                        className="cursor-pointer focus:outline-none"
                        onMouseEnter={() => setHoveredIdx(i)}
                        onFocus={() => setHoveredIdx(i)}
                        onBlur={() => setHoveredIdx(null)}
                        onClick={() => {
                          setHoveredIdx(i);
                          onSelectActivity?.(m);
                        }}
                      >
                        <polygon
                          points={`${cx},${cy - 5.5} ${cx + 5.5},${cy} ${cx},${cy + 5.5} ${cx - 5.5},${cy}`}
                          className="fill-[#1E4D36] dark:fill-[#34D399]"
                          stroke="#F6F3EC"
                          strokeWidth={1.3}
                        />
                        <text x={cx} y={H - 6} textAnchor="middle" fontSize="11" className="fill-[#57544D] dark:fill-[#A39E93] tabular-nums">
                          {resolveActivityIsoDate(m).slice(2, 7)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                {hov && (
                  <div className="pointer-events-none absolute right-2 top-0 rounded-[4px] bg-[#121413] text-[#F6F3EC] px-2 py-1 text-[11px] font-mono tabular-nums shadow-md">
                    {hov.officialRaceData!.displayFatTime} · {resolveActivitySourceTag(hov)} ({resolveActivityIsoDate(hov)})
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Career Marks Table (All-Time & 12-Mo PRs) */}
      <div className="pt-3 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
            {isXcOnly ? 'XC Career Marks' : 'Season & Career Marks'}
          </h3>
          <span className="text-[10.5px] text-[#57544D] dark:text-[#A39E93]">
            Athletic.net · MileSplit · FAT
          </span>
        </div>

        {prRows.length === 0 ? (
          seedMarkLabel ? (
            <div className="text-xs text-[#121413] dark:text-[#F6F3EC] tabular-nums">
              Seed PR on file: <strong>{seedMarkLabel}</strong>. Additional official meet marks appear here once recorded or imported.
            </div>
          ) : (
            <div className="text-xs text-[#57544D] dark:text-[#A39E93]">
              Official marks and timed efforts appear here automatically once recorded or imported.
            </div>
          )
        ) : (
          <table className="w-full text-[11.5px] border-collapse">
            <thead>
              <tr className="text-left text-[10px] font-bold text-[#57544D] dark:text-[#A39E93] border-b-[1.5px] border-[#121413] dark:border-[#F6F3EC]">
                <th className="py-1 pr-2">Event</th>
                <th className="py-1 pr-2">All-Time</th>
                <th className="py-1 pr-2">12-Mo</th>
                <th className="py-1 text-right">Source</th>
              </tr>
            </thead>
            <tbody>
              {prRows.slice(0, 6).map((row) => (
                <tr key={row.bracketKey} className="border-b border-black/[0.08] dark:border-white/[0.08] last:border-none">
                  <td className="py-1.5 pr-2 font-bold text-[#121413] dark:text-[#F6F3EC]">{row.label}</td>
                  <td className="py-1.5 pr-2 font-bold tabular-nums">{row.allTimeBest?.displayTime || '—'}</td>
                  <td className="py-1.5 pr-2 tabular-nums text-[#1E4D36] dark:text-[#86EFAC] font-semibold">
                    {row.trailing12MoBest
                      ? `${row.trailing12MoBest.displayTime}${row.isMatchedIn12Mo ? ' ★' : ''}`
                      : '—'}
                  </td>
                  <td className="py-1.5 text-right font-mono text-[10px] text-[#57544D] dark:text-[#A39E93]">
                    {row.allTimeBest?.sourceLabel || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Summer Base Club */}
      {summerMeters > 0 && (
        <div className="pt-3 border-t border-[#CFC9BC] dark:border-[#2C312E] space-y-1">
          <div className="flex items-baseline justify-between text-[11.5px]">
            <strong className="text-[#121413] dark:text-[#F6F3EC]">
              Summer Base Club
            </strong>
            <span className="font-bold text-[#1E4D36] dark:text-[#86EFAC] tabular-nums">
              {formatDistance(summerMeters, distanceUnit, 0)} / {summerTargetLabel}
            </span>
          </div>
          <div className="h-1.5 w-full bg-[#EDE9DF] dark:bg-[#242826] overflow-hidden">
            <div className="h-full bg-[#1E4D36] dark:bg-[#34D399]" style={{ width: `${summerPct}%` }} />
          </div>
        </div>
      )}
    </section>
  );
};
