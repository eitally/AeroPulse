import React, { useMemo } from 'react';
import type { DistanceUnit, PlannedWorkoutEvent, UnifiedActivity } from '../../types';
import { formatDistance } from '../../utils/formatters';

export interface MobileCalendarWeekStripProps {
  todayIso: string;
  activities: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
  distanceUnit: DistanceUnit;
}

function getMondayOfIso(iso: string): string {
  const dt = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  const dow = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const dt = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export const MobileCalendarWeekStrip: React.FC<MobileCalendarWeekStripProps> = ({
  todayIso,
  activities,
  plannedEvents,
  distanceUnit,
}) => {
  const summary = useMemo(() => {
    const startIso = getMondayOfIso(todayIso);
    const endIso = addDays(startIso, 6);
    let doneMeters = 0;
    let doneTss = 0;
    let doneCount = 0;
    for (const a of activities) {
      if (a.quickLog?.excludeFromMetrics) continue;
      const d = (a.startDateLocal || '').slice(0, 10);
      if (d >= startIso && d <= endIso) {
        doneMeters += a.distanceMeters || 0;
        doneTss += a.trainingLoad || 0;
        doneCount += 1;
      }
    }
    let targetTss = 0;
    let plannedCount = 0;
    for (const p of plannedEvents) {
      const d = (p.date || '').slice(0, 10);
      if (d >= startIso && d <= endIso) {
        targetTss += p.plannedLoad || 0;
        plannedCount += 1;
      }
    }
    const pct =
      targetTss > 0 ? Math.min(100, Math.round((doneTss / targetTss) * 100)) : doneCount > 0 ? 100 : 0;
    return {
      doneMeters,
      doneTss: Math.round(doneTss),
      targetTss: Math.round(targetTss),
      doneCount,
      plannedCount,
      pct,
    };
  }, [todayIso, activities, plannedEvents]);

  return (
    <div
      data-testid="calendar-mobile-load-summary-strip"
      className="px-2 py-2 border-y border-[#DDD8CC] dark:border-[#2A2F2D] flex items-center justify-between gap-3 text-[11px] font-mono tabular-nums"
    >
      <div className="flex items-center gap-2 min-w-0 truncate">
        <span className="font-bold tracking-[0.06em] text-[#57544D] dark:text-[#A39E93] uppercase shrink-0">
          This Week
        </span>
        <strong className="text-[#121413] dark:text-[#F6F3EC] shrink-0">
          {formatDistance(summary.doneMeters, distanceUnit, 1)}
        </strong>
        <span className="text-[#57544D] dark:text-[#A39E93] truncate">
          {summary.targetTss > 0 && summary.doneTss >= summary.targetTss
            ? '· Week goal met'
            : `· ${summary.doneCount} ${summary.doneCount === 1 ? 'session' : 'sessions'} done`}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {summary.targetTss > 0 && (
          <div className="w-12 h-1.5 rounded-full bg-[#E6E1D6] dark:bg-[#262B28] overflow-hidden" aria-hidden="true">
            <div
              className="h-full rounded-full bg-[#1E4D36] dark:bg-[#86EFAC]"
              style={{ width: `${summary.pct}%` }}
            />
          </div>
        )}
        <span className="text-[#57544D] dark:text-[#A39E93]">
          {summary.doneCount}/{Math.max(summary.plannedCount, summary.doneCount)}
        </span>
      </div>
    </div>
  );
};
