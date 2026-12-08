import React, { Suspense, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from '../icons/PhosphorIcons';
import type {
  AthleteGearItem,
  AthleteProfile,
  ConnectedAthleteRecord,
  DistanceUnit,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  SportCategory,
  TeamSummaryWithRole,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../types';
import type { SafetySwapEventInput } from '../../physiology/sessionCheckInAndDigestEngine';
import { STANDARD_ZONE_COLORS } from '../../physiology/zoneColors';
import { formatDistance } from '../../utils/formatters';
import { getLocalDateIso } from '../../physiology/stravaLoadCalibration';
import {
  buildActivityEffortBars,
  buildPlannedEffortBars,
  computeWeekZoneBreakdown,
  formatCompactDuration,
  getIsoWeekNumber,
  sortPlannedEventsChronologically,
  toDateIso,
} from './calendarEffortUtils';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const TelemetryStudioWorkbench = lazyWithRetry(
  () =>
    import('../activities/studio/TelemetryStudioWorkbench').then((m) => ({
      default: m.TelemetryStudioWorkbench,
    })),
  { chunkKey: 'TelemetryStudioWorkbench', restoreTab: 'calendar' }
);

export type CalendarSplitSportFilter = 'ALL' | 'Running' | 'Cycling' | 'Swimming' | 'TRACK' | 'RACE';

export interface CalendarSplitStudioShellProps {
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents: PlannedWorkoutEvent[];
  selectedActivity: UnifiedActivity | null;
  onSelectActivity: (activity: UnifiedActivity | null) => void;
  onExpandFullStudio: () => void;
  onOpenCompare?: () => void;
  onOpenTracksideStopwatch?: () => void;
  onOpenTodayWorkout?: () => void;
  onOpenScheduleBuilder?: () => void;
  onLoadActivityStreams?: (activity: UnifiedActivity) => Promise<void>;
  onRecordSessionCheckIn?: (
    input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>,
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
  onAddCoachComment?: (activity: UnifiedActivity, commentText: string) => Promise<void> | void;
  onUpdateActivityGear?: (activityId: string, gearId: string | null) => void;
  sessionCheckIns?: SessionCheckInRecord[];
  gearItems?: AthleteGearItem[];
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  plainLanguageMode?: boolean;
  onTogglePlainLanguage?: () => void;
  activeTeam?: TeamSummaryWithRole | null;
  combinedRoster?: ConnectedAthleteRecord[];
  activeViewedAthleteId?: string;
  onSelectAthleteViewport?: (athleteId: string) => void;
  latestCtl?: number | null;
  latestHrvMs?: number | null;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const SHORT_DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function matchesCalendarFilter(
  act: UnifiedActivity,
  filter: CalendarSplitSportFilter
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'TRACK') return act.subType === 'Track' || /track|400m|800m|1600m|oval/i.test(act.name || '');
  if (filter === 'RACE') return Boolean(act.officialRaceData || act.isCompetitionDay || /\brace\b|5k|10k|marathon|invitational/i.test(act.name || ''));
  return act.sportCategory === filter;
}

function matchesPlannedFilter(
  ev: PlannedWorkoutEvent,
  filter: CalendarSplitSportFilter
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'TRACK') return /track|400m|800m|1600m|oval/i.test(`${ev.name} ${ev.description || ''}`);
  if (filter === 'RACE') return Boolean(/\brace\b|goal|meet|invitational/i.test(ev.name || ''));
  return ev.sportCategory === filter;
}

function matchesSearchText(text: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return text.toLowerCase().includes(q);
}

export const CalendarSplitStudioShell: React.FC<CalendarSplitStudioShellProps> = ({
  activities,
  wellnessDays,
  plannedEvents,
  selectedActivity,
  onSelectActivity,
  onExpandFullStudio,
  onOpenCompare,
  onOpenTracksideStopwatch,
  onOpenTodayWorkout,
  onOpenScheduleBuilder,
  onLoadActivityStreams,
  onRecordSessionCheckIn,
  onAddCoachComment,
  onUpdateActivityGear,
  sessionCheckIns = [],
  gearItems = [],
  athleteProfile,
  distanceUnit,
  plainLanguageMode = false,
  onTogglePlainLanguage,
  activeTeam = null,
  combinedRoster = [],
  activeViewedAthleteId = 'SELF',
  onSelectAthleteViewport,
  latestCtl = null,
  latestHrvMs = null,
}) => {
  const todayIso = useMemo(() => getLocalDateIso(), []);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [splitPct, setSplitPct] = useState<number>(46);
  const [sportFilter, setSportFilter] = useState<CalendarSplitSportFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hoveredWeekIdx, setHoveredWeekIdx] = useState<number | null>(null);

  const initialDate = useMemo(() => {
    if (activities.length > 0) {
      const latestStr = (activities[0].startDateLocal || '').slice(0, 10);
      const [y, m] = latestStr.split('-').map(Number);
      if (y && m) return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [activities]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  const activeStudioActivity = useMemo(
    () => selectedActivity || activities[0] || null,
    [selectedActivity, activities]
  );

  const wellnessByDate = useMemo(() => {
    const map = new Map<string, UnifiedWellnessDay>();
    for (const w of wellnessDays) map.set(w.date, w);
    return map;
  }, [wellnessDays]);

  const filteredActivitiesByDate = useMemo(() => {
    const map = new Map<string, UnifiedActivity[]>();
    for (const act of activities) {
      if (!matchesCalendarFilter(act, sportFilter)) continue;
      const dateStr = (act.startDateLocal || '').slice(0, 10);
      const list = map.get(dateStr) || [];
      list.push(act);
      map.set(dateStr, list);
    }
    return map;
  }, [activities, sportFilter]);

  const filteredPlannedByDate = useMemo(() => {
    const map = new Map<string, PlannedWorkoutEvent[]>();
    for (const ev of sortPlannedEventsChronologically(plannedEvents)) {
      if (!matchesPlannedFilter(ev, sportFilter)) continue;
      const dateStr = (ev.date || '').slice(0, 10);
      const list = map.get(dateStr) || [];
      list.push(ev);
      map.set(dateStr, list);
    }
    return map;
  }, [plannedEvents, sportFilter]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const { calendarWeeks, matchCount } = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const lastDayOfMonth = new Date(viewYear, viewMonth + 1, 0);
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const endOffset = (7 - ((lastDayOfMonth.getDay() + 6) % 7) - 1 + 7) % 7;
    const gridStart = new Date(viewYear, viewMonth, 1 - startOffset);
    const gridEnd = new Date(viewYear, viewMonth + 1, endOffset);

    let matches = 0;
    const weeks: Array<{
      weekIndex: number;
      isoWeekNum: number;
      days: Array<{
        dateStr: string;
        dayNumber: number;
        isCurrentMonth: boolean;
        dayActivities: UnifiedActivity[];
        dayPlanned: PlannedWorkoutEvent[];
      }>;
      totalDurationSecs: number;
      totalDistanceMeters: number;
      totalLoad: number;
      ramp7d: number;
      eowCtl: number | null;
      eowTsb: number | null;
      weekZoneSharesPct: [number, number, number, number, number, number];
    }> = [];

    const cursor = new Date(gridStart);
    let weekIdx = 0;
    while (cursor <= gridEnd) {
      const weekMonday = new Date(cursor);
      const days: Array<{
        dateStr: string;
        dayNumber: number;
        isCurrentMonth: boolean;
        dayActivities: UnifiedActivity[];
        dayPlanned: PlannedWorkoutEvent[];
      }> = [];
      let totalDurationSecs = 0;
      let totalDistanceMeters = 0;
      let totalLoad = 0;
      const weekActs: UnifiedActivity[] = [];
      let startWellness: UnifiedWellnessDay | undefined;
      let eowWellness: UnifiedWellnessDay | undefined;

      for (let d = 0; d < 7; d++) {
        const dateStr = toDateIso(cursor);
        const dayActivities = filteredActivitiesByDate.get(dateStr) || [];
        const dayPlanned = filteredPlannedByDate.get(dateStr) || [];
        const w = wellnessByDate.get(dateStr);
        if (d === 0 && w) startWellness = w;
        if (w) eowWellness = w;

        for (const a of dayActivities) {
          totalDurationSecs += a.movingTimeSecs || 0;
          totalDistanceMeters += a.distanceMeters || 0;
          totalLoad += a.trainingLoad || 0;
          weekActs.push(a);
          if (
            normalizedQuery &&
            matchesSearchText(
              `${a.name} ${a.quickLog?.notes || ''} ${a.sportCategory} ${a.subType || ''}`,
              normalizedQuery
            )
          ) {
            matches += 1;
          }
        }
        if (dayActivities.length === 0) {
          for (const p of dayPlanned) {
            if (
              normalizedQuery &&
              matchesSearchText(
                `${p.name} ${p.description || ''} ${p.sportCategory}`,
                normalizedQuery
              )
            ) {
              matches += 1;
            }
          }
        }

        days.push({
          dateStr,
          dayNumber: cursor.getDate(),
          isCurrentMonth: cursor.getMonth() === viewMonth,
          dayActivities,
          dayPlanned,
        });
        cursor.setDate(cursor.getDate() + 1);
      }

      const prevSun = new Date(weekMonday);
      prevSun.setDate(prevSun.getDate() - 1);
      const prevWellness = wellnessByDate.get(toDateIso(prevSun)) || startWellness;
      const ramp7d =
        eowWellness && prevWellness
          ? Number(((eowWellness.ctl || 0) - (prevWellness.ctl || 0)).toFixed(1))
          : 0;
      const zoneBreakdown = computeWeekZoneBreakdown(
        weekActs,
        athleteProfile?.ftp || 250,
        athleteProfile
      );

      weeks.push({
        weekIndex: weekIdx++,
        isoWeekNum: getIsoWeekNumber(toDateIso(weekMonday)),
        days,
        totalDurationSecs,
        totalDistanceMeters,
        totalLoad: Math.round(totalLoad),
        ramp7d,
        eowCtl: eowWellness ? Math.round(eowWellness.ctl) : null,
        eowTsb: eowWellness ? Math.round(eowWellness.tsb) : null,
        weekZoneSharesPct: zoneBreakdown.sharesPct,
      });
    }

    return { calendarWeeks: weeks, matchCount: matches };
  }, [
    viewYear,
    viewMonth,
    filteredActivitiesByDate,
    filteredPlannedByDate,
    wellnessByDate,
    athleteProfile,
    normalizedQuery,
  ]);

  const handleStartDragSplit = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      const pct = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      setSplitPct(Math.max(36, Math.min(58, Math.round(pct))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const jumpToToday = () => {
    const [y, m] = todayIso.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  };

  return (
    <div
      ref={containerRef}
      data-testid="calendar-split-studio-shell"
      className="flex border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] overflow-hidden xl:h-[calc(100dvh-164px)] xl:min-h-[600px] xl:max-h-[960px]"
    >
      {/* LEFT PANE: Wider 46% Searchable Calendar with Intensity Sparklines & Weekly Zones/Ramp */}
      <div
        style={{ width: `${splitPct}%` }}
        className="flex flex-col min-w-0 shrink-0 bg-[var(--mr-wb-surface)] border-r border-[var(--mr-wb-hairline)]"
      >
        {/* Compact Calendar Controls + Search + Sport Filter */}
        <div className="px-2.5 py-2 border-b border-[var(--mr-wb-hairline)] space-y-1.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h2 className="font-display font-extrabold uppercase tracking-tight text-base text-ap-ink dark:text-ap-chalk">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </h2>
              <div className="inline-flex items-center border border-[var(--mr-wb-hairline)] divide-x divide-[var(--mr-wb-hairline)] text-[11px] font-mono">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => shiftMonth(-1)}
                  className="px-1.5 py-0.5 hover:bg-[var(--mr-wb-inset)] cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={jumpToToday}
                  className="px-2 py-0.5 font-semibold hover:bg-[var(--mr-wb-inset)] cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => shiftMonth(1)}
                  className="px-1.5 py-0.5 hover:bg-[var(--mr-wb-inset)] cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 font-mono text-[10px]">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'Running', label: 'Run' },
                  { id: 'Cycling', label: 'Ride' },
                  { id: 'TRACK', label: 'Track' },
                  { id: 'RACE', label: 'Race' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`split-cal-filter-${opt.id.toLowerCase()}`}
                  onClick={() => setSportFilter(opt.id)}
                  className={`px-2 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                    sportFilter === opt.id
                      ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                      : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {onOpenScheduleBuilder && (
                <button
                  type="button"
                  onClick={onOpenScheduleBuilder}
                  title="Schedule workout"
                  className="ml-1 inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-[#B83A24] text-white font-bold cursor-pointer hover:opacity-95"
                >
                  <Plus className="w-3 h-3" weight="bold" />
                  <span>Schedule</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="search"
              data-testid="split-calendar-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sessions, workouts, or notes..."
              aria-label="Search calendar activities"
              className="w-full px-2.5 py-1 rounded border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] text-xs text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted focus:outline-none focus:border-[#B83A24]"
            />
            {normalizedQuery && (
              <span className="font-mono text-[10px] font-bold text-[#1E4D36] dark:text-[#34D399] whitespace-nowrap">
                {matchCount} match{matchCount === 1 ? '' : 'es'}
              </span>
            )}
          </div>
        </div>

        {/* Day Column Headers */}
        <div className="grid grid-cols-[78px_repeat(7,minmax(0,1fr))] border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] text-[9.5px] font-mono font-bold text-ap-muted dark:text-ap-muted-dark shrink-0">
          <div className="px-1.5 py-1 border-r border-[var(--mr-wb-hairline)]">WK / ZONES</div>
          {SHORT_DAYS.map((day) => (
            <div
              key={day}
              className="py-1 text-center border-r last:border-r-0 border-[var(--mr-wb-hairline)]"
            >
              {day}
            </div>
          ))}
        </div>

        {/* Scrollable Weeks Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--mr-wb-hairline)]">
          {calendarWeeks.map((week) => {
            const rampColor =
              week.ramp7d > 4.5
                ? 'text-[#EF4444]'
                : week.ramp7d >= 0.5
                  ? 'text-[#1E4D36] dark:text-[#34D399]'
                  : week.ramp7d < 0
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-ap-muted';
            const totalMins = Math.round(week.totalDurationSecs / 60);

            return (
              <div
                key={`split-wk-${week.weekIndex}`}
                className="grid grid-cols-[78px_repeat(7,minmax(0,1fr))] min-h-[104px]"
              >
                {/* Enriched Weekly Summary Cell: Ramp (+/-), Volume, Load, CTL, Z1-Z6 Bar + Hover Breakdown */}
                <div
                  className="relative px-1.5 py-1.5 border-r border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)]/60 flex flex-col justify-between font-mono text-[9.5px] tabular-nums"
                  onMouseEnter={() => setHoveredWeekIdx(week.weekIndex)}
                  onMouseLeave={() => setHoveredWeekIdx((prev) => (prev === week.weekIndex ? null : prev))}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-ap-ink dark:text-ap-chalk">
                        W{week.isoWeekNum}
                      </span>
                      <span
                        data-testid={`split-wk-ramp-${week.weekIndex}`}
                        className={`font-extrabold ${rampColor}`}
                        title="Weekly CTL ramp rate"
                      >
                        {week.ramp7d > 0 ? `+${week.ramp7d}` : week.ramp7d === 0 ? '0.0' : `${week.ramp7d}`}
                      </span>
                    </div>
                    <div className="text-ap-ink dark:text-ap-chalk font-semibold truncate">
                      {week.totalDistanceMeters > 100
                        ? formatDistance(week.totalDistanceMeters, distanceUnit, 1)
                        : formatCompactDuration(week.totalDurationSecs)}
                    </div>
                    <div className="text-ap-muted dark:text-ap-muted-dark truncate">
                      {week.totalLoad} {plainLanguageMode ? 'Effort' : 'TSS'}
                    </div>
                    {!plainLanguageMode && week.eowCtl != null && (
                      <div className="text-[9px] text-ap-muted dark:text-ap-muted-dark truncate">
                        CTL {week.eowCtl} · {week.eowTsb != null && week.eowTsb > 0 ? `+${week.eowTsb}` : week.eowTsb}
                      </div>
                    )}
                  </div>

                  {/* Standardized Z1-Z6 Weekly Stacked Zone Bar */}
                  {week.totalDurationSecs > 0 && (
                    <div
                      data-testid={`split-wk-zones-${week.weekIndex}`}
                      className="h-1.5 w-full rounded-full overflow-hidden flex bg-black/10 dark:bg-white/10 mt-1"
                    >
                      {week.weekZoneSharesPct.map((pct, zIdx) =>
                        pct > 0 ? (
                          <div
                            key={zIdx}
                            style={{
                              width: `${pct}%`,
                              backgroundColor: STANDARD_ZONE_COLORS[zIdx],
                            }}
                          />
                        ) : null
                      )}
                    </div>
                  )}

                  {/* Non-occluding Hover Breakdown Popover for Weekly Zones */}
                  {hoveredWeekIdx === week.weekIndex && week.totalDurationSecs > 0 && (
                    <div
                      role="tooltip"
                      className="absolute left-full top-1 ml-1.5 z-40 w-[216px] rounded-md bg-[#121413] text-[#F6F3EC] border border-[#D8FF2A]/45 p-2 shadow-xl pointer-events-none"
                    >
                      <div className="flex items-center justify-between pb-1 mb-1 border-b border-white/15 text-[10px]">
                        <span className="font-bold text-[#D8FF2A]">
                          W{week.isoWeekNum} ZONES · RAMP {week.ramp7d > 0 ? `+${week.ramp7d}` : week.ramp7d}
                        </span>
                        <span>{formatCompactDuration(week.totalDurationSecs)}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9.5px]">
                        {week.weekZoneSharesPct.map((pct, idx) => {
                          const zMins = Math.round((totalMins * pct) / 100);
                          return (
                            <span key={idx} className="inline-flex items-center gap-1">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: STANDARD_ZONE_COLORS[idx] }}
                              />
                              <span>
                                Z{idx + 1}: {zMins}m ({pct}%)
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 7 Day Cells */}
                {week.days.map((day) => {
                  const isToday = day.dateStr === todayIso;
                  return (
                    <div
                      key={day.dateStr}
                      className={`p-1 border-r last:border-r-0 border-[var(--mr-wb-hairline)] flex flex-col gap-1 min-w-0 ${
                        !day.isCurrentMonth ? 'opacity-45 bg-[var(--mr-wb-inset)]/35' : ''
                      } ${isToday ? 'shadow-[inset_0_2px_0_#B83A24] bg-[#B83A24]/[0.03]' : ''}`}
                    >
                      <div className="flex items-center justify-between font-mono text-[9px] font-bold">
                        <span className={isToday ? 'text-[#B83A24]' : 'text-ap-muted dark:text-ap-muted-dark'}>
                          {day.dayNumber}
                        </span>
                        {isToday && (
                          <span className="text-[8px] text-[#B83A24] uppercase tracking-wider">
                            Today
                          </span>
                        )}
                      </div>

                      {/* Completed Activities (Solid Borderless Tint + 2px Left Accent + Z1-Z6 Sparkline) */}
                      {day.dayActivities.map((act) => {
                        const isSelected = activeStudioActivity?.id === act.id;
                        const isSearchMatch =
                          !normalizedQuery ||
                          matchesSearchText(
                            `${act.name} ${act.quickLog?.notes || ''} ${act.sportCategory} ${act.subType || ''}`,
                            normalizedQuery
                          );
                        const bars = buildActivityEffortBars(
                          act,
                          athleteProfile?.ftp || 250,
                          athleteProfile
                        );
                        const distLabel =
                          (act.distanceMeters || 0) > 100
                            ? formatDistance(act.distanceMeters, distanceUnit, 1)
                            : `${Math.round((act.movingTimeSecs || 0) / 60)} min`;
                        return (
                          <button
                            key={act.id}
                            type="button"
                            data-testid={`split-cal-activity-${act.id}`}
                            onClick={() => onSelectActivity(act)}
                            className={`w-full text-left px-1.5 py-1 rounded-[3px] transition-all cursor-pointer flex flex-col gap-0.5 border-l-2 ${
                              isSelected
                                ? 'bg-[#121413] text-[#F6F3EC] border-l-[#D8FF2A] ring-1 ring-[#B83A24]'
                                : 'bg-[var(--mr-wb-inset)]/80 hover:bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk border-l-[#1E4D36] dark:border-l-[#34D399]'
                            } ${normalizedQuery && !isSearchMatch ? 'opacity-30' : ''} ${
                              normalizedQuery && isSearchMatch && !isSelected
                                ? 'ring-1 ring-[#B83A24]'
                                : ''
                            }`}
                          >
                            <span className="text-[9.5px] font-bold leading-tight truncate">
                              {act.quickLog?.customTitle || act.name}
                            </span>
                            <div
                              className={`flex items-center justify-between gap-0.5 font-mono text-[8.5px] tabular-nums leading-tight ${
                                isSelected ? 'text-[#D6D3CD]' : 'text-ap-muted dark:text-ap-muted-dark'
                              }`}
                            >
                              <span className="whitespace-nowrap">
                                {act.distanceMeters > 0
                                  ? `${(act.distanceMeters / (distanceUnit === 'mi' ? 1609.344 : 1000)).toFixed(1)}${distanceUnit}`
                                  : distLabel}
                              </span>
                              <span className={`whitespace-nowrap ${isSelected ? 'text-[#D8FF2A] font-bold' : 'font-semibold'}`}>
                                {Math.round(act.trainingLoad || 0)} {plainLanguageMode ? 'eff' : 'TSS'}
                              </span>
                            </div>
                            {bars.length > 0 && (
                              <div className="flex items-end gap-[1px] h-3 pt-0.5" aria-hidden="true">
                                {bars.slice(0, 12).map((b, i) => (
                                  <span
                                    key={i}
                                    className="flex-1 rounded-t-[1px]"
                                    style={{
                                      height: `${Math.max(18, Math.min(100, b.heightPct))}%`,
                                      backgroundColor: b.color,
                                    }}
                                  />
                                ))}
                              </div>
                            )}
                          </button>
                        );
                      })}

                      {/* Planned Workouts (Distinct Dashed Hairline + Translucent Step Profile + ~TSS) */}
                      {day.dayPlanned.map((ev) => {
                        const isSearchMatch =
                          !normalizedQuery ||
                          matchesSearchText(
                            `${ev.name} ${ev.description || ''} ${ev.sportCategory}`,
                            normalizedQuery
                          );
                        const pBars = buildPlannedEffortBars(ev);
                        const mins = Math.max(1, Math.round((ev.plannedDurationSecs || 0) / 60));
                        return (
                          <div
                            key={ev.id}
                            className={`px-1.5 py-1 rounded-[3px] border border-dashed border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-ap-ink dark:text-ap-chalk flex flex-col gap-0.5 ${
                              normalizedQuery && !isSearchMatch ? 'opacity-30' : ''
                            } ${normalizedQuery && isSearchMatch ? 'border-[#B83A24]' : ''}`}
                          >
                            <span
                              className={`text-[9.5px] font-semibold leading-tight truncate ${
                                /\brace\b|goal|meet|invitational/i.test(ev.name || '') ? 'text-[#B83A24] font-bold' : ''
                              }`}
                            >
                              {ev.name}
                            </span>
                            <div className="flex items-center justify-between font-mono text-[8.5px] text-ap-muted dark:text-ap-muted-dark">
                              <span>{mins} min</span>
                              <span>~{Math.round(ev.plannedLoad || 0)} TSS</span>
                            </div>
                            {pBars.length > 0 && (
                              <div className="flex items-end gap-[1px] h-2.5 opacity-80" aria-hidden="true">
                                {pBars.slice(0, 12).map((b, i) => (
                                  <span
                                    key={i}
                                    className="flex-1 rounded-t-[1px]"
                                    style={{
                                      height: `${Math.max(18, Math.min(100, b.heightPct))}%`,
                                      backgroundColor: b.color,
                                    }}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* DRAGGABLE VERTICAL SPLITTER HANDLE */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize calendar and studio panes"
        onPointerDown={handleStartDragSplit}
        className="w-1.5 shrink-0 cursor-col-resize bg-[var(--mr-wb-inset)] hover:bg-[#B83A24]/30 transition-colors flex items-center justify-center text-[10px] text-ap-muted select-none"
      >
        ⋮
      </div>

      {/* RIGHT PANE: Live 54% Editorial Telemetry Session Studio */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <Suspense
          fallback={
            <div className="p-8 text-center font-mono text-xs text-ap-muted animate-pulse">
              Loading Session Studio...
            </div>
          }
        >
          <TelemetryStudioWorkbench
            activities={activities}
            plannedEvents={plannedEvents}
            selectedActivity={activeStudioActivity}
            onSelectActivity={onSelectActivity}
            athleteProfile={athleteProfile}
            distanceUnit={distanceUnit}
            plainLanguageMode={plainLanguageMode}
            onTogglePlainLanguage={onTogglePlainLanguage}
            sessionCheckIns={sessionCheckIns}
            onRecordSessionCheckIn={onRecordSessionCheckIn}
            onLoadActivityStreams={onLoadActivityStreams}
            onOpenCompare={onOpenCompare}
            onOpenTracksideStopwatch={onOpenTracksideStopwatch}
            onOpenTodayPlanEditor={onOpenTodayWorkout}
            onAddCoachComment={onAddCoachComment}
            activeTeam={activeTeam}
            combinedRoster={combinedRoster}
            activeViewedAthleteId={activeViewedAthleteId}
            onSelectAthleteViewport={onSelectAthleteViewport}
            latestCtl={latestCtl}
            latestHrvMs={latestHrvMs}
            hideSidebar
            compactSplit
            onExpandFullStudio={onExpandFullStudio}
            gearItems={gearItems}
            onUpdateActivityGear={onUpdateActivityGear}
          />
        </Suspense>
      </div>
    </div>
  );
};
