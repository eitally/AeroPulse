import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { formatDistance, formatDuration } from '../../utils/formatters';
import { useTelemetryWorkspace, type TelemetryWorkspaceContextValue } from '../../contexts/TelemetryWorkspaceContext';
import { findPendingUnreviewedActivities } from '../../physiology/workoutReviewAndProgressEngine';
import type {
  AthleteProfile,
  DistanceUnit,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  UnifiedActivity,
} from '../../types';
import type { SessionImpactReceipt } from '../../physiology/trainingProductivityEngine';
import type { SafetySwapEventInput } from '../../physiology/sessionCheckInAndDigestEngine';
import { AthleteSessionCheckInCard } from '../AthleteSessionCheckInCard';
import { UnifiedWorkoutReviewStudio } from '../review/UnifiedWorkoutReviewStudio';

const TodayShareRunCardModal = lazyWithRetry(
  () => import('./TodayShareRunCardModal').then((m) => ({ default: m.TodayShareRunCardModal })),
  { chunkKey: 'TodayShareRunCardModal', restoreTab: 'fitness' }
);

const ZONE_COLORS = ['#8E99A8', '#2563EB', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6'];

interface ZoneDisplayRow {
  z: string;
  range: string;
  mins: string;
  pct: number;
  color: string;
}

function formatSecsCompact(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function buildActivityZoneRows(
  activity: UnifiedActivity,
  tab: 'HR' | 'PACE' | 'POWER',
  athleteProfile?: AthleteProfile | null,
  distanceUnit: DistanceUnit = 'mi'
): ZoneDisplayRow[] {
  const lthr = athleteProfile?.runLthr || athleteProfile?.lthr || 170;
  const ftp = athleteProfile?.ftp || 250;
  const thPaceKm = athleteProfile?.thresholdPaceSecsPerKm || 228;
  const unitFactor = distanceUnit === 'mi' ? 1.609344 : 1;

  if (tab === 'POWER') {
    if (!Array.isArray(activity.zoneSecs?.power) || !activity.zoneSecs.power.some((s) => s > 0)) {
      return [];
    }
    const raw = activity.zoneSecs.power.slice(0, 6);
    const total = Math.max(1, raw.reduce((a, b) => a + b, 0));
    const bounds = [
      `<${Math.round(ftp * 0.55)}W`,
      `${Math.round(ftp * 0.55)}–${Math.round(ftp * 0.75)}W`,
      `${Math.round(ftp * 0.75) + 1}–${Math.round(ftp * 0.9)}W`,
      `${Math.round(ftp * 0.9) + 1}–${Math.round(ftp * 1.05)}W`,
      `${Math.round(ftp * 1.05) + 1}–${Math.round(ftp * 1.2)}W`,
      `${Math.round(ftp * 1.2) + 1}+W`,
    ];
    return raw.map((secs, i) => ({
      z: `Z${i + 1}`,
      range: bounds[i] || '',
      mins: formatSecsCompact(secs),
      pct: Math.round((secs / total) * 100),
      color: ZONE_COLORS[i] || '#0D9488',
    }));
  }

  if (tab === 'PACE') {
    const rawPace =
      Array.isArray(activity.zoneSecs?.pace) && activity.zoneSecs.pace.some((s) => s > 0)
        ? activity.zoneSecs.pace.slice(0, 5)
        : null;
    if (!rawPace) return [];
    const total = Math.max(1, rawPace.reduce((a, b) => a + b, 0));
    const fmt = (mult: number) => {
      const secs = Math.round(thPaceKm * mult * unitFactor);
      return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    };
    const paceRanges = [
      `>${fmt(1.28)}`,
      `${fmt(1.13)}–${fmt(1.28)}`,
      `${fmt(1.03)}–${fmt(1.12)}`,
      `${fmt(0.95)}–${fmt(1.02)}`,
      `<${fmt(0.95)}`,
    ];
    return rawPace.map((secs, i) => ({
      z: `Z${i + 1}`,
      range: paceRanges[i] || '',
      mins: formatSecsCompact(secs),
      pct: Math.round((secs / total) * 100),
      color: ZONE_COLORS[i] || '#0D9488',
    }));
  }

  const rawHr =
    Array.isArray(activity.zoneSecs?.hr) && activity.zoneSecs.hr.some((s) => s > 0)
      ? activity.zoneSecs.hr.slice(0, 5)
      : null;
  if (!rawHr) return [];
  const total = Math.max(1, rawHr.reduce((a, b) => a + b, 0));

  const z1Hi = Math.round(lthr * 0.8);
  const z2Hi = Math.round(lthr * 0.89);
  const z3Hi = Math.round(lthr * 0.95);
  const z4Hi = Math.round(lthr * 1.02);
  const hrRanges = [
    `<${z1Hi}`,
    `${z1Hi}–${z2Hi}`,
    `${z2Hi + 1}–${z3Hi}`,
    `${z3Hi + 1}–${z4Hi}`,
    `${z4Hi + 1}+`,
  ];
  return rawHr.map((secs, i) => ({
    z: `Z${i + 1}`,
    range: hrRanges[i] || '',
    mins: formatSecsCompact(secs),
    pct: Math.round((secs / total) * 100),
    color: ZONE_COLORS[i] || '#0D9488',
  }));
}

interface TodayPostSessionCardProps {
  todayIso: string;
  activities: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
  sessionReceipt: SessionImpactReceipt | null;
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  sessionCheckIns?: SessionCheckInRecord[];
  initialCompareActivityId?: string | null;
  autoOpenCompare?: boolean;
  onRecordSessionCheckIn?: (
    input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>,
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
}

export const TodayPostSessionCard: React.FC<TodayPostSessionCardProps> = ({
  todayIso,
  activities,
  plannedEvents,
  sessionReceipt,
  athleteProfile,
  distanceUnit,
  sessionCheckIns = [],
  initialCompareActivityId = null,
  autoOpenCompare = false,
  onRecordSessionCheckIn,
  onSelectActivity,
}) => {
  let wsCtx: TelemetryWorkspaceContextValue | null = null;
  try {
    wsCtx = useTelemetryWorkspace();
  } catch {
    wsCtx = null;
  }

  const allActivities = wsCtx?.effectiveActivities ?? activities;
  const gearItems = wsCtx?.effectiveGearItems ?? [];
  const onLoadActivityStreams = wsCtx?.loadStreamsForActivity;
  const onUpdateActivityQuickLog = wsCtx?.handleUpdateActivityQuickLog;

  const todayAndRecentSessions = useMemo(() => {
    const todays = activities
      .filter((a) => (a.startDateLocal || '').slice(0, 10) === todayIso)
      .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''));
    if (todays.length > 0) return todays;

    const pending24h = findPendingUnreviewedActivities(activities, sessionCheckIns, Date.now(), 24);
    if (pending24h.length > 0) return pending24h;

    if (sessionReceipt?.primaryActivity) return [sessionReceipt.primaryActivity];
    return [];
  }, [activities, sessionCheckIns, todayIso, sessionReceipt]);

  const [activeIdx, setActiveIdx] = useState<number>(0);
  useEffect(() => {
    setActiveIdx((prev) => (prev < todayAndRecentSessions.length ? prev : 0));
  }, [todayAndRecentSessions.length]);

  const activeSession = todayAndRecentSessions[activeIdx] || null;
  const [shareState, setShareState] = useState<{ activity: UnifiedActivity; rpe: number } | null>(
    null
  );

  // Aggregate daily total when >1 workouts synced today
  const aggregateDaySummary = useMemo(() => {
    if (todayAndRecentSessions.length === 0) return null;
    const bySport = new Map<string, number>();
    let totalSecs = 0;
    for (const s of todayAndRecentSessions) {
      totalSecs += s.movingTimeSecs || 0;
      const sportKey =
        s.sportCategory === 'Cycling' ? 'Bike' : s.sportCategory === 'Running' ? 'Run' : s.sportCategory;
      bySport.set(sportKey, (bySport.get(sportKey) || 0) + (s.distanceMeters || 0));
    }
    const parts: string[] = [];
    bySport.forEach((meters, sport) => {
      if (meters > 0) parts.push(`${formatDistance(meters, distanceUnit, 1)} ${sport}`);
    });
    return `${parts.join(' + ')}${parts.length > 0 ? ' · ' : ''}${formatDuration(totalSecs)}`;
  }, [todayAndRecentSessions, distanceUnit]);

  const safeSportHideWeight = Boolean(athleteProfile?.safeSportHideWeight);
  const schoolMode = Boolean(
    athleteProfile?.academicDivision && athleteProfile.academicDivision !== 'CLUB_OPEN'
  );

  // Watchless fallback when no session synced today or in last 24h unreviewed window
  if (!activeSession) {
    return (
      <div
        data-testid="today-post-session-empty"
        className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
              No workout synced yet
            </h2>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
              Sync a watch activity or record your effort manually below.
            </p>
          </div>
        </div>

        <AthleteSessionCheckInCard
          todayIso={todayIso}
          activities={activities}
          plannedEvents={plannedEvents}
          sessionCheckIns={sessionCheckIns}
          onRecordCheckIn={onRecordSessionCheckIn || (() => {})}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {todayAndRecentSessions.length > 1 && (
        <div className="border-b border-[var(--ap-card-border)] pb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono tabular-nums text-ap-ink dark:text-ap-chalk">
            <strong className="font-sans">Day Total:</strong> {aggregateDaySummary}
          </span>
          <div className="mr-detent-bank inline-flex items-center p-0.5 text-xs font-semibold">
            {todayAndRecentSessions.map((sess, idx) => (
              <button
                key={sess.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`min-h-[36px] sm:min-h-[28px] px-2.5 py-0.5 rounded cursor-pointer ${
                  idx === activeIdx
                    ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                {sess.sportCategory} · {sess.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <UnifiedWorkoutReviewStudio
        activity={activeSession}
        allActivities={allActivities}
        todayIso={todayIso}
        plannedEvents={plannedEvents}
        athleteProfile={athleteProfile}
        gearItems={gearItems}
        distanceUnit={distanceUnit}
        sessionCheckIns={sessionCheckIns}
        schoolMode={schoolMode}
        safeSportHideWeight={safeSportHideWeight}
        collapsibleSpotlight={false}
        initialCompareActivityId={initialCompareActivityId}
        autoOpenCompare={autoOpenCompare}
        onLoadActivityStreams={onLoadActivityStreams}
        onRecordSessionCheckIn={onRecordSessionCheckIn}
        onUpdateActivityQuickLog={onUpdateActivityQuickLog}
        onSelectActivity={onSelectActivity}
        onOpenShareModal={(act, chosenRpe) => setShareState({ activity: act, rpe: chosenRpe })}
        onOpenFullTelemetryLab={onSelectActivity}
      />

      {shareState && (
        <Suspense fallback={null}>
          <TodayShareRunCardModal
            activity={shareState.activity}
            distanceUnit={distanceUnit}
            rpe={shareState.rpe}
            onClose={() => setShareState(null)}
          />
        </Suspense>
      )}
    </div>
  );
};
