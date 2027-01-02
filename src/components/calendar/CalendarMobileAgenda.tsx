import React, { useState } from 'react';
import {
  ArrowsLeftRight,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileText,
  Flame,
  Heart,
  MapPin,
  Moon,
  Plus,
  ShareNetwork,
  Sparkles,
  Timer,
  Trash2,
  Trophy,
} from '../icons/PhosphorIcons';
import type {
  AthleteProfile,
  DistanceUnit,
  PlannedWorkoutEvent,
  PracticeVenueCategory,
  SportCategory,
  TrackWorkoutSpec,
  UnifiedActivity,
  UnifiedWellnessDay,
  WorkoutSessionSlot,
} from '../../types';
import { formatDistance, formatPace } from '../../utils/formatters';
import { formatSessionLogisticsLine } from '../../utils/workoutScheduleUtils';
import { inferTrackWorkoutSpecFromPlannedEvent } from '../../hooks/useTracksideStopwatch';
import {
  buildActivityEffortPresentation,
  buildDayPlannedEffortStripe,
  formatCompactDuration,
  formatHeaderDate,
  type CalendarWeekSummary,
} from './calendarEffortUtils';
import { CalendarCopyWeekPopover } from './CalendarCopyWeekPopover';
import { CalendarWatchPushItems } from './CalendarWatchPushItems';
import {
  buildCopiedWeekBatchItems,
  buildReschedulePlannedEventPatch,
} from './calendarDragAndWeekCopyUtils';
import {
  formatSimpleCalendarEventSubtitle,
  plainEnglishRunningCopy,
} from './calendarRoleMode';
import type { PlannedEventBatchItem } from '../GoalsView';

export interface CalendarMobileAgendaProps {
  calendarWeeks: CalendarWeekSummary[];
  showDayEffortStripe: boolean;
  showCellWellness: boolean;
  todayIso: string;
  distanceUnit: DistanceUnit;
  athleteFtp: number;
  athleteProfile?: AthleteProfile;
  pendingDeletePlannedId: string | null;
  setPendingDeletePlannedId: React.Dispatch<React.SetStateAction<string | null>>;
  onSelectActivity: (activity: UnifiedActivity) => void;
  onOpenTodayWorkout?: () => void;
  onUpdatePlannedEvent?: (
    id: string,
    patch: {
      date: string;
      name: string;
      sportCategory: SportCategory;
      environmentPreference: 'OUTDOOR' | 'INDOOR' | 'FLEXIBLE';
      plannedDurationSecs: number;
      plannedLoad: number;
      workoutSyntax: string;
      description: string;
      scheduledTime?: string;
      sessionSlot?: WorkoutSessionSlot;
      locationName?: string;
      locationCategory?: PracticeVenueCategory;
      meetingNotes?: string;
      trackSpec?: TrackWorkoutSpec;
    }
  ) => Promise<void>;
  onDeletePlannedEvent?: (id: string) => Promise<void>;
  onBatchCreatePlannedEvents?: (events: PlannedEventBatchItem[]) => Promise<void>;
  onOpenCoachWithPrompt?: (prompt: string) => void;
  onOpenTracksideStopwatch?: () => void;
  onOpenBuilderForDate: (dateStr: string, ev?: PlannedWorkoutEvent | null) => void;
  handleLaunchPlannedInStopwatch: (ev: PlannedWorkoutEvent) => void;
  handleExportPlannedFit: (ev: PlannedWorkoutEvent) => void;
  handleExportPlannedZwo: (ev: PlannedWorkoutEvent) => void;
  handleExportPlannedErg: (ev: PlannedWorkoutEvent) => void;
  handleSharePlannedWorkout: (ev: PlannedWorkoutEvent) => void;
  onWatchPushResult?: (message: string, pushed: boolean) => void;
  getSportIcon: (sport: SportCategory, className?: string) => React.ReactNode;
  isSimpleReadOnlyMode?: boolean;
  hideProMetrics?: boolean;
}

export const CalendarMobileAgenda: React.FC<CalendarMobileAgendaProps> = ({
  calendarWeeks,
  showDayEffortStripe,
  showCellWellness,
  todayIso,
  distanceUnit,
  athleteFtp,
  athleteProfile,
  pendingDeletePlannedId,
  setPendingDeletePlannedId,
  onSelectActivity,
  onOpenTodayWorkout,
  onUpdatePlannedEvent,
  onDeletePlannedEvent,
  onBatchCreatePlannedEvents,
  onOpenCoachWithPrompt,
  onOpenTracksideStopwatch,
  onOpenBuilderForDate: handleOpenBuilderForDate,
  handleLaunchPlannedInStopwatch,
  handleExportPlannedFit,
  handleExportPlannedZwo,
  handleExportPlannedErg,
  handleSharePlannedWorkout,
  onWatchPushResult,
  getSportIcon,
  isSimpleReadOnlyMode = false,
  hideProMetrics = false,
}) => {
  const suppressProMetrics = isSimpleReadOnlyMode || hideProMetrics;
  const [copyWeekIndex, setCopyWeekIndex] = useState<number | null>(null);
  const [movingEventId, setMovingEventId] = useState<string | null>(null);
  const [moveTargetDate, setMoveTargetDate] = useState<string>('');
  const [localPushBanner, setLocalPushBanner] = useState<{
    text: string;
    tone: 'ok' | 'warn';
  } | null>(null);

  // Dedicated mobile 7-day focus strip (starts on the week containing today, with All Weeks toggle)
  const initialWeekIdx = Math.max(
    0,
    calendarWeeks.findIndex((w) => w.days.some((d) => d.dateStr === todayIso))
  );
  const [focusedWeekIdx, setFocusedWeekIdx] = useState<number>(initialWeekIdx);
  const [selectedMobileDate, setSelectedMobileDate] = useState<string | null>(null);

  const safeWeekIdx = Math.min(Math.max(0, focusedWeekIdx), Math.max(0, calendarWeeks.length - 1));
  const focusedWeek = calendarWeeks[safeWeekIdx] || null;
  const visibleWeeks = selectedMobileDate && focusedWeek
    ? [
        {
          ...focusedWeek,
          days: focusedWeek.days.filter((d) => d.dateStr === selectedMobileDate),
        },
      ]
    : focusedWeek
      ? [focusedWeek]
      : calendarWeeks;

  const emitPushResult = (message: string, pushed: boolean) => {
    if (onWatchPushResult) {
      onWatchPushResult(message, pushed);
    } else {
      setLocalPushBanner({ text: message, tone: pushed ? 'ok' : 'warn' });
    }
  };

  return (
    <section className="xl:hidden space-y-3" data-testid="calendar-mobile-agenda">
      {/* Dedicated Mobile 7-Day Strip (Native Phone Ergonomics) */}
      {focusedWeek && (
        <div
          data-testid="calendar-mobile-week-strip"
          className="liquid-glass px-3 py-2.5 space-y-2 border-y border-[var(--ap-card-border)]"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous week"
                disabled={safeWeekIdx <= 0}
                onClick={() => {
                  setFocusedWeekIdx((i) => Math.max(0, i - 1));
                  setSelectedMobileDate(null);
                }}
                className="ap-btn-secondary !min-h-[44px] !min-w-[44px] sm:!min-h-[34px] sm:!min-w-[34px] !p-0 flex items-center justify-center font-mono disabled:opacity-35 cursor-pointer"
              >
                ‹
              </button>
              <span className="font-mono text-[11.5px] font-semibold text-ap-ink dark:text-ap-chalk whitespace-nowrap">
                {formatHeaderDate(focusedWeek.days[0]?.dateStr || todayIso)} –{' '}
                {formatHeaderDate(focusedWeek.days[focusedWeek.days.length - 1]?.dateStr || todayIso)}
              </span>
              <button
                type="button"
                aria-label="Next week"
                disabled={safeWeekIdx >= calendarWeeks.length - 1}
                onClick={() => {
                  setFocusedWeekIdx((i) => Math.min(calendarWeeks.length - 1, i + 1));
                  setSelectedMobileDate(null);
                }}
                className="ap-btn-secondary !min-h-[44px] !min-w-[44px] sm:!min-h-[34px] sm:!min-w-[34px] !p-0 flex items-center justify-center font-mono disabled:opacity-35 cursor-pointer"
              >
                ›
              </button>
            </div>

            {selectedMobileDate && (
              <button
                type="button"
                onClick={() => setSelectedMobileDate(null)}
                className="mr-action-quiet !min-h-[44px] sm:!min-h-[34px] !px-3 text-xs ap-text-brand"
              >
                Full Week
              </button>
            )}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {focusedWeek.days.map((day) => {
              const dt = new Date(`${day.dateStr}T12:00:00`);
              const dayLetter = ['S', 'M', 'T', 'W', 'T', 'F', 'S'][dt.getDay()] || '';
              const dayNum = dt.getDate();
              const isSelected = selectedMobileDate === day.dateStr;
              const isToday = day.dateStr === todayIso;
              const hasWork = day.dayActivities.length > 0 || day.dayPlanned.length > 0;
              return (
                <button
                  key={day.dateStr}
                  type="button"
                  onClick={() =>
                    setSelectedMobileDate((prev) => (prev === day.dateStr ? null : day.dateStr))
                  }
                  className={`min-h-[52px] rounded-full flex flex-col items-center justify-center gap-0.5 font-mono transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#D8FF2A] text-[#121413] font-extrabold'
                      : isToday
                        ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink font-bold'
                        : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk hover:opacity-90'
                  }`}
                >
                  <span className="text-[11px] opacity-75">{dayLetter}</span>
                  <span className="text-xs font-bold tabular-nums">{dayNum}</span>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      day.dayActivities.length > 0
                        ? 'bg-[#B83A24]'
                        : day.dayPlanned.length > 0
                          ? 'bg-[#0D9488]'
                          : hasWork
                            ? 'bg-current'
                            : 'bg-transparent'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!onWatchPushResult && localPushBanner && (
        <div
          role="status"
          data-testid="mobile-calendar-push-toast"
          className={`rounded-xl px-3.5 py-2 text-xs font-medium flex items-center justify-between gap-2 ${
            localPushBanner.tone === 'warn' ? 'ap-status-caution' : 'ap-status-prime'
          }`}
        >
          <span>{localPushBanner.text}</span>
          <button
            type="button"
            onClick={() => setLocalPushBanner(null)}
            className="mr-action-quiet !min-h-[44px] sm:!min-h-[34px] !px-2.5 font-mono text-2xs"
          >
            Dismiss
          </button>
        </div>
      )}
          {visibleWeeks.map((week) => {
            const eow = week.endOfWeekWellness;
            const tsbVal = eow ? Math.round(eow.tsb) : null;
            const activeDays = week.days.filter(
              (d) =>
                d.isCurrentMonth ||
                d.dayActivities.length > 0 ||
                d.dayPlanned.length > 0 ||
                d.dateStr === todayIso
            );
            if (activeDays.length === 0) return null;

            return (
              <div
                key={`mob-wk-${week.weekIndex}`}
                className="rounded-2xl mr-open-surface mr-mobile-flat-card overflow-hidden max-md:border-t max-md:border-[var(--mr-wb-hairline)]"
              >
                {/* Mobile Week Summary Header (compact — no duplicate "This week" banner) */}
                <div className="px-3 py-2 border-b border-[var(--mr-wb-hairline)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                      <span className="font-semibold text-ap-ink dark:text-ap-chalk tabular-nums whitespace-nowrap">
                        {formatDistance(week.totalDistanceMeters, distanceUnit, 1)} total
                      </span>
                      <span className="whitespace-nowrap">· {formatCompactDuration(week.totalDurationSecs)}</span>
                    </div>
                    <div className="shrink-0">
                    {!suppressProMetrics && (
                      <details className="relative shrink-0">
                        <summary className="list-none cursor-pointer select-none min-h-[44px] min-w-[44px] px-3.5 rounded-full bg-[var(--mr-wb-inset)] inline-flex items-center justify-center text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                          Week ▾
                        </summary>
                        <div className="absolute right-0 top-full mt-1 z-30 w-44 rounded-2xl bg-[var(--mr-wb-surface)] border border-[var(--mr-wb-hairline-strong)] shadow-xl p-1.5 space-y-1">
                          {onBatchCreatePlannedEvents && (
                            <button
                              type="button"
                              data-testid={`mobile-copy-week-btn-w${week.isoWeekNum}`}
                              onClick={() =>
                                setCopyWeekIndex((prev) =>
                                  prev === week.weekIndex ? null : week.weekIndex
                                )
                              }
                              className="mr-action-quiet !w-full !justify-start !min-h-[44px] !px-3 text-left text-xs font-semibold cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 shrink-0" />
                              <span>Copy Week</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onOpenCoachWithPrompt?.(
                                `Analyze Week ${week.isoWeekNum} (${week.days[0]?.dateStr || todayIso} to ${week.days[week.days.length - 1]?.dateStr || todayIso}): Total time ${formatCompactDuration(week.totalDurationSecs)}, Load ${week.totalLoad}, Fitness ${eow ? Math.round(eow.ctl) : '-'}, Form ${tsbVal ?? '-'}, Zone focus ${week.weekZoneLabel}.`
                              )
                            }
                            className="mr-action-quiet !w-full !justify-start !min-h-[44px] !px-3 text-left text-xs font-semibold ap-text-brand cursor-pointer"
                          >
                            AI Coach
                          </button>
                        </div>
                      </details>
                    )}
                    </div>
                  </div>
                  {!isSimpleReadOnlyMode && copyWeekIndex === week.weekIndex && onBatchCreatePlannedEvents && (
                    <CalendarCopyWeekPopover
                      isoWeekNum={week.isoWeekNum}
                      sourceMondayIso={week.days[0].dateStr}
                      plannedCount={week.days.reduce((sum, d) => sum + d.dayPlanned.length, 0)}
                      onConfirmCopy={async (targetMondayIso) => {
                        const batch = buildCopiedWeekBatchItems(week.days, targetMondayIso);
                        if (batch.length > 0) {
                          await onBatchCreatePlannedEvents(batch);
                        }
                      }}
                      onClose={() => setCopyWeekIndex(null)}
                    />
                  )}
                  {!suppressProMetrics && (
                    <div className="grid grid-cols-4 divide-x divide-[var(--mr-wb-hairline)] pt-2 border-t border-[var(--mr-wb-hairline)] text-[11px] font-mono tabular-nums">
                      <div className="pr-2">
                        <span className="text-[11px] uppercase text-ap-muted dark:text-ap-muted-dark block">Time</span>
                        <strong className="text-ap-ink dark:text-ap-chalk">
                          {week.totalDurationSecs > 0
                            ? formatCompactDuration(week.totalDurationSecs)
                            : '0m'}
                        </strong>
                      </div>
                      <div className="px-2">
                        <span className="text-[11px] uppercase text-ap-muted dark:text-ap-muted-dark block">Effort</span>
                        <strong className="text-ap-ink dark:text-ap-chalk">{week.totalLoad}</strong>
                      </div>
                      <div className="px-2">
                        <span className="text-[11px] uppercase text-ap-muted dark:text-ap-muted-dark block">Fitness</span>
                        <strong className="text-[#0F766E] dark:text-[#2DD4BF]">
                          {eow ? Math.round(eow.ctl) : '—'}
                        </strong>
                      </div>
                      <div className="pl-2">
                        <span className="text-[11px] uppercase text-ap-muted dark:text-ap-muted-dark block">Fresh</span>
                        <strong className="ap-ink-emerald">
                          {tsbVal !== null ? (tsbVal > 0 ? `+${tsbVal}` : tsbVal) : '—'}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                {/* Mobile Daily Cards */}
                <div className="divide-y divide-[var(--mr-wb-hairline)]">
                  {activeDays.map((day) => {
                    const isToday = day.dateStr === todayIso;
                    const dayStripe = buildDayPlannedEffortStripe(
                      day.dateStr,
                      day.dayPlanned,
                      day.wellness,
                      day.dayActivities
                    );
                    const w = day.wellness;
                    const sleepH =
                      w && w.sleepSecs > 0 ? `${(w.sleepSecs / 3600).toFixed(1)}h` : null;

                    return (
                      <div
                        key={`mob-day-${day.dateStr}`}
                        className={`p-3 space-y-2 ${
                          isToday
                            ? 'bg-[var(--ap-school-accent-tint)]'
                            : !day.isCurrentMonth
                              ? 'bg-[var(--mr-wb-inset)]/50'
                              : 'bg-[var(--mr-wb-surface)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`text-xs font-bold font-mono ${
                                isToday
                                  ? 'px-2.5 py-0.5 rounded-full bg-ap-clay text-white dark:bg-ap-volt dark:text-ap-volt-ink'
                                  : 'text-ap-ink dark:text-ap-chalk'
                              }`}
                            >
                              {formatHeaderDate(day.dateStr)}
                            </span>
                            {!isSimpleReadOnlyMode && showCellWellness && w && (
                              <div className="flex items-center gap-2 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                                {sleepH && <span>{sleepH}</span>}
                                {w.restingHR > 0 && <span>{w.restingHR}bpm</span>}
                                {w.hrvRMSSD > 0 && (
                                  <span className="ap-ink-emerald font-semibold">
                                    {Math.round(w.hrvRMSSD)}ms
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          {!isSimpleReadOnlyMode && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenBuilderForDate(
                                  day.dateStr,
                                  dayStripe ? dayStripe.primaryEvent : null
                                )
                              }
                              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3 !py-1 text-xs"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{dayStripe ? 'Edit' : 'Plan'}</span>
                            </button>
                          )}
                        </div>

                        {/* Planned Effort Stripe (Compact strip only when day also has completed sessions; avoids double-render with planned card below) */}
                        {!isSimpleReadOnlyMode && showDayEffortStripe && dayStripe && day.dayActivities.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenBuilderForDate(day.dateStr, dayStripe.primaryEvent)
                            }
                            className="w-full text-left rounded-xl bg-[var(--mr-wb-inset)] p-2 space-y-1 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2 text-2xs">
                              <span className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                                {dayStripe.sportCategory === 'Running'
                                  ? 'Run'
                                  : dayStripe.sportCategory === 'Cycling'
                                    ? 'Bike'
                                    : dayStripe.sportCategory}{' '}
                                Rx: {dayStripe.workoutName}
                              </span>
                              <span
                                className={`font-mono font-bold shrink-0 ${dayStripe.dominantZone.inkClass}`}
                              >
                                {dayStripe.dominantZone.code} · {dayStripe.totalDurationMins}m
                              </span>
                            </div>
                            <div className="h-3 w-full flex items-end gap-[1px] rounded-xs bg-[var(--mr-wb-surface)]/70 px-0.5 pt-0.5 overflow-hidden">
                              {dayStripe.steps.map((s, idx) => (
                                <div
                                  key={idx}
                                  style={{
                                    width: `${s.widthPct}%`,
                                    height: `${s.heightPct}%`,
                                    backgroundColor: s.color,
                                  }}
                                  className="rounded-t-[1px]"
                                />
                              ))}
                            </div>
                          </button>
                        )}

                        {/* Completed Activities — Calm Domus Hairline Rows + 6px Status Dot */}
                        {day.dayActivities.map((act) => {
                          const effort = buildActivityEffortPresentation(
                            act,
                            athleteFtp,
                            athleteProfile
                          );
                          const isRun = act.sportCategory === 'Running';
                          const isBike = act.sportCategory === 'Cycling';
                          const dotClass =
                            act.quickLog?.isRace || act.officialRaceData || (act.trainingLoad || 0) >= 85
                              ? 'bg-[#B83A24] dark:bg-[#F07A65]'
                              : isBike
                                ? 'bg-[#2563EB] dark:bg-[#60A5FA]'
                                : 'bg-[#1E4D36] dark:bg-[#86EFAC]';
                          return (
                            <button
                              key={`mob-act-${act.id}`}
                              type="button"
                              onClick={() => onSelectActivity(act)}
                              className="w-full text-left cursor-pointer border-b border-[#DDD8CC] dark:border-[#2A2F2D] bg-transparent px-1 py-2.5 space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ap-cobalt dark:focus-visible:ring-ap-volt"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0 text-[13.5px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
                                  <span className="truncate">{act.name}</span>
                                </div>
                                <span className="text-[11px] font-mono text-[#57544D] dark:text-[#A39E93] tabular-nums shrink-0 whitespace-nowrap">
                                  {isSimpleReadOnlyMode
                                    ? formatCompactDuration(act.movingTimeSecs)
                                    : `${formatCompactDuration(act.movingTimeSecs)}`}
                                </span>
                              </div>
                              <div className="pl-3.5 flex items-center justify-between gap-3 text-[11.5px] font-mono text-[#57544D] dark:text-[#A39E93] tabular-nums">
                                <span>
                                  {act.distanceMeters > 0
                                    ? formatDistance(act.distanceMeters, distanceUnit, 1)
                                    : act.subType}
                                </span>
                                <div className="flex items-center gap-2.5">
                                  {isRun && act.avgPaceSecsPerKm ? (
                                    <span className="font-semibold text-[#121413] dark:text-[#F6F3EC]">
                                      {formatPace(act.avgPaceSecsPerKm, distanceUnit)}
                                    </span>
                                  ) : isBike && (act.normalizedPower || act.avgPower) ? (
                                    <span className="font-semibold text-[#121413] dark:text-[#F6F3EC]">
                                      {act.normalizedPower || act.avgPower}W
                                    </span>
                                  ) : null}
                                  {act.avgHr ? <span>{act.avgHr} bpm</span> : null}
                                </div>
                              </div>
                              <div className="pl-3.5">
                                <div className="h-2.5 w-full flex items-end gap-[1px] bg-[#EFEBE1] dark:bg-[#1E2220] rounded-xs overflow-hidden">
                                  {effort.slices.map((sl, sIdx) => (
                                    <div
                                      key={sIdx}
                                      style={{
                                        width: `${sl.widthPct}%`,
                                        height: `${sl.heightPct}%`,
                                        backgroundColor: sl.color,
                                      }}
                                    />
                                  ))}
                                </div>
                              </div>
                            </button>
                          );
                        })}

                        {/* Explicitly Scheduled Planned Events */}
                        {day.dayPlanned.map((ev) => {
                          if (isSimpleReadOnlyMode) {
                            return (
                              <div
                                key={`mob-plan-${ev.id}`}
                                data-testid={`calendar-planned-card-${ev.id}`}
                                className="rounded-xl bg-[var(--mr-wb-inset)] px-3 py-2.5 min-h-[44px] flex flex-col justify-center gap-0.5"
                              >
                                <div className="text-xs font-bold text-ap-ink dark:text-ap-chalk line-clamp-2 leading-snug">
                                  {plainEnglishRunningCopy(ev.name)}
                                </div>
                                <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark inline-flex items-center gap-1 truncate">
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span className="truncate">
                                    {formatSimpleCalendarEventSubtitle(ev)}
                                  </span>
                                </div>
                                {ev.description && (
                                  <p className="text-2xs text-ap-muted dark:text-ap-muted-dark line-clamp-2 leading-snug">
                                    {plainEnglishRunningCopy(ev.description)}
                                  </p>
                                )}
                              </div>
                            );
                          }
                          const trackSpec =
                            ev.sportCategory === 'Running'
                              ? inferTrackWorkoutSpecFromPlannedEvent(ev)
                              : null;
                          return (
                            <div
                              key={`mob-plan-${ev.id}`}
                              className="rounded-xl bg-[var(--mr-wb-inset)] p-2.5 flex flex-col gap-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  data-testid="calendar-edit-planned-workout"
                                  onClick={() => handleOpenBuilderForDate(ev.date.slice(0, 10), ev)}
                                  className="min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <div className="text-[13px] font-bold text-ap-ink dark:text-ap-chalk line-clamp-2 leading-snug">
                                    {ev.name}
                                  </div>
                                  <div className="mt-0.5 text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark font-medium">
                                    Planned · {ev.sportCategory} ·{' '}
                                    {formatCompactDuration(ev.plannedDurationSecs)}
                                  </div>
                                  {formatSessionLogisticsLine(ev) && (
                                    <div className="mt-0.5 text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark inline-flex items-center gap-1 truncate max-w-full">
                                      <Clock className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{formatSessionLogisticsLine(ev)}</span>
                                    </div>
                                  )}
                                </button>
                                {pendingDeletePlannedId === ev.id ? (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void onDeletePlannedEvent?.(ev.id);
                                        setPendingDeletePlannedId(null);
                                      }}
                                      className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-3 !py-1 text-xs"
                                    >
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setPendingDeletePlannedId(null)}
                                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3 !py-1 text-xs"
                                    >
                                      Keep
                                    </button>
                                  </div>
                                ) : (
                                  <details className="relative shrink-0">
                                    <summary
                                      aria-label={`More options for ${ev.name}`}
                                      className="list-none cursor-pointer select-none min-h-[44px] min-w-[44px] px-2.5 rounded-full inline-flex items-center justify-center text-xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk"
                                    >
                                      More
                                    </summary>
                                    <div className="absolute right-0 top-full mt-1 z-30 w-52 rounded-2xl bg-[var(--mr-wb-surface)] p-1.5 space-y-0.5 shadow-xl border border-[var(--mr-wb-hairline-strong)]">
                                      {onUpdatePlannedEvent && (
                                        <button
                                          type="button"
                                          data-testid={`mobile-move-planned-btn-${ev.id}`}
                                          aria-label={`Move ${ev.name} to another date`}
                                          onClick={() => {
                                            setMovingEventId((prev) =>
                                              prev === ev.id ? null : ev.id
                                            );
                                            setMoveTargetDate(ev.date.slice(0, 10));
                                          }}
                                          className="mr-action-quiet !w-full !justify-start !min-h-[44px] !px-3 text-left text-xs font-semibold"
                                        >
                                          <ArrowsLeftRight className="w-3.5 h-3.5" />
                                          <span>Move date</span>
                                        </button>
                                      )}
                                      {ev.workoutSyntax && (
                                        <>
                                          <CalendarWatchPushItems
                                            options={{
                                              name: ev.name,
                                              sport: ev.sportCategory,
                                              workoutSyntax: ev.workoutSyntax,
                                              description: ev.description,
                                              ftpWatts: athleteProfile?.ftp || athleteFtp || 280,
                                              lthrBpm: athleteProfile?.lthr || 170,
                                              thresholdPaceSecsPerKm:
                                                athleteProfile?.thresholdPaceSecsPerKm || 250,
                                              dateIso: ev.date.slice(0, 10),
                                            }}
                                            onPushResult={emitPushResult}
                                            itemClassName="mr-action-quiet !w-full !justify-start !min-h-[44px] !px-3 text-left text-xs font-semibold"
                                          />
                                          <button
                                            type="button"
                                            data-testid="calendar-export-fit"
                                            onClick={() => handleExportPlannedFit(ev)}
                                            className="mr-action-quiet !w-full !justify-start !min-h-[44px] !px-3 text-left text-xs font-semibold"
                                          >
                                            <Download className="w-3.5 h-3.5" weight="bold" />
                                            <span>Export .FIT</span>
                                          </button>
                                          <button
                                            type="button"
                                            data-testid="calendar-export-zwo"
                                            onClick={() => handleExportPlannedZwo(ev)}
                                            className="mr-action-quiet !w-full !justify-start !min-h-[44px] !px-3 text-left text-xs font-semibold"
                                          >
                                            <Download className="w-3.5 h-3.5" weight="bold" />
                                            <span>Export .ZWO</span>
                                          </button>
                                          {ev.sportCategory === 'Cycling' && (
                                            <button
                                              type="button"
                                              data-testid="calendar-export-erg"
                                              onClick={() => handleExportPlannedErg(ev)}
                                              className="mr-action-quiet !w-full !justify-start !min-h-[44px] !px-3 text-left text-xs font-semibold"
                                            >
                                              <Download className="w-3.5 h-3.5" weight="bold" />
                                              <span>Export .ERG</span>
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            data-testid="calendar-share-workout"
                                            onClick={() => handleSharePlannedWorkout(ev)}
                                            className="mr-action-quiet !w-full !justify-start !min-h-[44px] !px-3 text-left text-xs font-semibold"
                                          >
                                            <ShareNetwork className="w-3.5 h-3.5" weight="bold" />
                                            <span>Share</span>
                                          </button>
                                        </>
                                      )}
                                      <div className="border-t border-[var(--mr-wb-hairline)] my-0.5" />
                                      <button
                                        type="button"
                                        onClick={() => setPendingDeletePlannedId(ev.id)}
                                        aria-label={`Delete planned workout ${ev.name}`}
                                        className="mr-action-quiet !w-full !justify-start !min-h-[44px] !px-3 text-left text-xs font-semibold text-rose-700 dark:text-rose-300"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Delete</span>
                                      </button>
                                    </div>
                                  </details>
                                )}
                              </div>
                              {(trackSpec || movingEventId === ev.id) && (
                                <div className="space-y-2 pt-1.5 border-t border-[var(--mr-wb-hairline)]">
                                  {trackSpec && (
                                    <button
                                      type="button"
                                      data-testid="calendar-launch-stopwatch"
                                      onClick={() => handleLaunchPlannedInStopwatch(ev)}
                                      className="ap-btn-primary !min-h-[44px] !px-3.5 !py-1 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                                    >
                                      <Timer className="w-3.5 h-3.5" weight="bold" />
                                      <span>Time on Track</span>
                                    </button>
                                  )}
                                  {movingEventId === ev.id && onUpdatePlannedEvent && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <input
                                        type="date"
                                        aria-label={`New date for ${ev.name}`}
                                        data-testid={`mobile-move-date-input-${ev.id}`}
                                        value={moveTargetDate}
                                        onChange={(e) => setMoveTargetDate(e.target.value)}
                                        className="min-h-[44px] flex-1 min-w-[140px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
                                      />
                                      <button
                                        type="button"
                                        data-testid={`mobile-move-confirm-${ev.id}`}
                                        onClick={() => {
                                          if (
                                            moveTargetDate &&
                                            moveTargetDate !== ev.date.slice(0, 10)
                                          ) {
                                            void onUpdatePlannedEvent(
                                              ev.id,
                                              buildReschedulePlannedEventPatch(ev, moveTargetDate)
                                            );
                                          }
                                          setMovingEventId(null);
                                        }}
                                        className="ap-btn-primary !min-h-[44px] !px-3.5 !py-1 text-xs cursor-pointer"
                                      >
                                        Apply Move
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
    </section>
  );
};
