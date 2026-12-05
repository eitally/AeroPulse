import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { ShareNetwork } from '../icons/PhosphorIcons';
import { InteractiveRouteMap } from '../activities/activityLazyViews';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { formatDistance, formatDuration, formatPace, formatStopwatch } from '../../utils/formatters';
import type {
  AthleteProfile,
  DistanceUnit,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  UnifiedActivity,
} from '../../types';
import type { SessionImpactReceipt } from '../../physiology/trainingProductivityEngine';
import type { SafetySwapEventInput } from '../../physiology/sessionCheckInAndDigestEngine';
import { evaluateTomorrowLockIn } from '../../physiology/eveningHabitEngine';

const TodayShareRunCardModal = lazyWithRetry(
  () => import('./TodayShareRunCardModal').then((m) => ({ default: m.TodayShareRunCardModal })),
  { chunkKey: 'TodayShareRunCardModal', restoreTab: 'fitness' }
);

const RPE_WORDS: Record<number, string> = {
  1: 'Rest',
  2: 'Very Easy',
  3: 'Easy',
  4: 'Light',
  5: 'Moderate',
  6: 'Steady',
  7: 'Hard',
  8: 'Very Hard',
  9: 'Near Max',
  10: 'Max',
};

const PAIN_AREAS: Array<{ id: NonNullable<SessionCheckInRecord['painArea']>; label: string }> = [
  { id: 'SHIN', label: 'Shin' },
  { id: 'ACHILLES', label: 'Achilles' },
  { id: 'KNEE', label: 'Knee' },
  { id: 'HAMSTRING', label: 'Hamstring' },
  { id: 'QUAD', label: 'Quad' },
  { id: 'FOOT', label: 'Foot' },
  { id: 'HIP', label: 'Hip' },
  { id: 'SHOULDER', label: 'Shoulder' },
];

const ZONE_COLORS = ['#94A3B8', '#0D9488', '#D97706', '#EA580C', '#DC2626', '#7C3AED'];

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
  onRecordSessionCheckIn,
  onSelectActivity,
}) => {
  const todaySessions = useMemo(() => {
    const todays = activities
      .filter((a) => (a.startDateLocal || '').slice(0, 10) === todayIso)
      .sort((a, b) => (a.startDateLocal || '').localeCompare(b.startDateLocal || ''));
    if (todays.length > 0) return todays;
    if (sessionReceipt?.primaryActivity) return [sessionReceipt.primaryActivity];
    return [];
  }, [activities, todayIso, sessionReceipt]);

  const [activeIdx, setActiveIdx] = useState<number>(0);
  useEffect(() => {
    setActiveIdx((prev) => (prev < todaySessions.length ? prev : 0));
  }, [todaySessions.length]);

  const activeSession = todaySessions[activeIdx] || null;

  // Detect Brick (Run starting within 45 min after a Bike on the same day)
  const isBrickRun = useMemo(() => {
    if (!activeSession || activeSession.sportCategory !== 'Running' || todaySessions.length < 2) {
      return false;
    }
    const runStart = new Date(activeSession.startDateLocal).getTime();
    return todaySessions.some((other) => {
      if (other.id === activeSession.id || other.sportCategory !== 'Cycling') return false;
      const bikeEnd = new Date(other.startDateLocal).getTime() + (other.movingTimeSecs || 0) * 1000;
      const gapMins = (runStart - bikeEnd) / 60000;
      return gapMins >= -15 && gapMins <= 45;
    });
  }, [activeSession, todaySessions]);

  const existingTodayCheckIn = useMemo(
    () => sessionCheckIns.find((c) => (c.date || '').slice(0, 10) === todayIso) || null,
    [sessionCheckIns, todayIso]
  );

  // Independent per-activity RPE, Leg Feel, and Notes state
  const [perSessionCheckIn, setPerSessionCheckIn] = useState<
    Record<string, { rpe: number; legs: 'FRESH' | 'NORMAL' | 'HEAVY'; note: string }>
  >({});

  const activeId = activeSession?.id || 'day';
  const curCheckIn = perSessionCheckIn[activeId] || {
    rpe: activeSession?.quickLog?.rpe || existingTodayCheckIn?.rpe || 6,
    legs: existingTodayCheckIn?.legFeel || (isBrickRun ? 'HEAVY' : 'NORMAL'),
    note: activeSession?.quickLog?.notes || existingTodayCheckIn?.sorenessNote || '',
  };

  const updateCurCheckIn = (
    patch: Partial<{ rpe: number; legs: 'FRESH' | 'NORMAL' | 'HEAVY'; note: string }>
  ) => {
    setPerSessionCheckIn((prev) => ({
      ...prev,
      [activeId]: { ...curCheckIn, ...patch },
    }));
  };

  const [painOpen, setPainOpen] = useState<boolean>(Boolean(existingTodayCheckIn?.painFlag));
  const [painArea, setPainArea] = useState<NonNullable<SessionCheckInRecord['painArea']>>(
    existingTodayCheckIn?.painArea || 'SHIN'
  );
  const [zoneTab, setZoneTab] = useState<'HR' | 'PACE' | 'POWER'>('HR');
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);
  const [segmentsExpanded, setSegmentsExpanded] = useState<boolean>(false);
  const [segmentsPrOnly, setSegmentsPrOnly] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState<boolean>(false);

  // Aggregate daily total across all sports/sessions today
  const aggregateDaySummary = useMemo(() => {
    if (todaySessions.length === 0) return null;
    const bySport = new Map<string, number>();
    let totalSecs = 0;
    for (const s of todaySessions) {
      totalSecs += s.movingTimeSecs || 0;
      const sportKey = s.sportCategory === 'Cycling' ? 'Bike' : s.sportCategory === 'Running' ? 'Run' : s.sportCategory;
      bySport.set(sportKey, (bySport.get(sportKey) || 0) + (s.distanceMeters || 0));
    }
    const parts: string[] = [];
    bySport.forEach((meters, sport) => {
      if (meters > 0) parts.push(`${formatDistance(meters, distanceUnit, 1)} ${sport}`);
    });
    return `${parts.join(' + ')}${parts.length > 0 ? ' · ' : ''}${formatDuration(totalSecs)}`;
  }, [todaySessions, distanceUnit]);

  const sortedSegments = useMemo(() => {
    const segs = activeSession?.segmentEfforts || [];
    return [...segs].sort((a, b) => {
      const rankA = a.prRank || 99;
      const rankB = b.prRank || 99;
      if (rankA !== rankB) return rankA - rankB;
      return (b.distanceMeters || 0) - (a.distanceMeters || 0);
    });
  }, [activeSession]);

  const prSegmentsCount = useMemo(
    () => sortedSegments.filter((s) => s.prRank === 1).length,
    [sortedSegments]
  );

  const visibleSegments = useMemo(() => {
    const base = segmentsPrOnly ? sortedSegments.filter((s) => s.prRank === 1) : sortedSegments;
    return segmentsExpanded ? base : base.slice(0, 3);
  }, [sortedSegments, segmentsPrOnly, segmentsExpanded]);

  const hasDistance = (activeSession?.distanceMeters || 0) > 10;
  const hasPowerZones =
    Array.isArray(activeSession?.zoneSecs?.power) &&
    activeSession.zoneSecs.power.some((s) => s > 0);
  const availableZoneTabs: Array<'HR' | 'PACE' | 'POWER'> = hasDistance
    ? ['HR', 'PACE', 'POWER']
    : hasPowerZones
      ? ['HR', 'POWER']
      : ['HR'];
  const activeZoneTab = availableZoneTabs.includes(zoneTab) ? zoneTab : 'HR';

  const zoneRows = useMemo(
    () =>
      activeSession
        ? buildActivityZoneRows(activeSession, activeZoneTab, athleteProfile, distanceUnit)
        : [],
    [activeSession, activeZoneTab, athleteProfile, distanceUnit]
  );

  const lockIn = useMemo(
    () =>
      evaluateTomorrowLockIn({
        todayIso,
        plannedEvents,
        rpe: curCheckIn.rpe,
        painFlag: painOpen,
        painArea,
        lifeStressFlag: false,
        legFeel: isBrickRun && curCheckIn.legs === 'HEAVY' ? 'NORMAL' : curCheckIn.legs,
      }),
    [todayIso, plannedEvents, curCheckIn.rpe, curCheckIn.legs, painOpen, painArea, isBrickRun]
  );

  const handleSaveCheckIn = async () => {
    if (!onRecordSessionCheckIn) return;
    setIsSaving(true);
    try {
      await onRecordSessionCheckIn(
        {
          date: todayIso,
          ...(activeSession ? { workoutName: activeSession.name } : {}),
          rpe: curCheckIn.rpe,
          painFlag: painOpen,
          ...(painOpen ? { painArea } : {}),
          ...(curCheckIn.note.trim() ? { sorenessNote: curCheckIn.note.trim() } : {}),
          legFeel: curCheckIn.legs,
          tomorrowLocked: true,
          ritualSlot: 'TONIGHT',
        },
        lockIn.swapEvaluation.shouldSwap ? lockIn.swapEvaluation.replacementEventInput : null
      );
      setSavedToast(
        painOpen
          ? lockIn.swapEvaluation.shouldSwap && lockIn.swapEvaluation.replacementEventInput
            ? `Saved RPE ${curCheckIn.rpe}/10 · ${painArea} flagged · Swapped tomorrow to low-impact recovery (${lockIn.swapEvaluation.replacementEventInput.name}).`
            : `Saved RPE ${curCheckIn.rpe}/10 · ${painArea} flagged — tomorrow protected.`
          : `Saved RPE ${curCheckIn.rpe}/10 (${curCheckIn.legs.toLowerCase()} legs).`
      );
    } finally {
      setIsSaving(false);
    }
  };

  const renderCheckInBlock = () => (
    <div
      data-testid="athlete-session-checkin-card"
      className="rounded-xl ap-card-inset p-3.5 space-y-3 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-ap-ink dark:text-ap-chalk">
          {activeSession
            ? activities.length > 1
              ? `Check-In · ${activeSession.name}`
              : 'Check-In'
            : 'Watchless Session Check-In'}
        </span>
        <span
          data-testid="post-session-rpe-readout"
          className="font-mono font-bold ap-text-brand"
        >
          RPE {curCheckIn.rpe}/10 · {RPE_WORDS[curCheckIn.rpe]}
        </span>
      </div>

      {/* 1–10 Dot-on-a-Line RPE Rail */}
      <div className="space-y-1">
        <div className="relative py-2">
          <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-stone-300/80 dark:bg-white/20" />
          <div
            className="absolute left-3 top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-[#B83A24] transition-all"
            style={{ width: `calc(${((curCheckIn.rpe - 1) / 9) * 100}% - 12px)` }}
          />
          <div className="relative grid grid-cols-10">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => {
              const active = v === curCheckIn.rpe;
              const filled = v <= curCheckIn.rpe;
              return (
                <button
                  key={v}
                  type="button"
                  data-testid={`checkin-rpe-${v}`}
                  aria-label={`RPE ${v} ${RPE_WORDS[v]}`}
                  aria-pressed={active}
                  onClick={() => updateCurCheckIn({ rpe: v })}
                  className="flex items-center justify-center min-h-[44px] sm:min-h-[36px] cursor-pointer group"
                >
                  <span
                    className={`rounded-full transition-all flex items-center justify-center font-mono font-extrabold ${
                      active
                        ? 'w-6 h-6 text-xs bg-[#D8FF2A] text-[#121413] border-2 border-[#121413]'
                        : filled
                          ? 'w-3.5 h-3.5 bg-[#B83A24] border-2 border-[#B83A24] group-hover:scale-125'
                          : 'w-3.5 h-3.5 bg-white dark:bg-ap-carbon border-2 border-stone-400/70 dark:border-white/30 group-hover:scale-125'
                    }`}
                  >
                    {active ? v : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex justify-between text-xs font-mono text-ap-muted dark:text-ap-muted-dark px-1">
          <span>1 Easy</span>
          <span>5 Mod</span>
          <span>10 Max</span>
        </div>
      </div>

      {/* Legs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <span className="font-bold text-ap-ink dark:text-ap-chalk">Legs</span>
          {isBrickRun && (
            <span className="ap-status-info px-1.5 py-0.5 rounded font-mono text-[11px]">
              Brick
            </span>
          )}
        </div>
        <div className="inline-flex gap-1">
          {(['FRESH', 'NORMAL', 'HEAVY'] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              aria-pressed={curCheckIn.legs === opt}
              onClick={() => updateCurCheckIn({ legs: opt })}
              className={`min-h-[44px] sm:min-h-[30px] px-3 py-1 rounded-lg font-semibold capitalize cursor-pointer ${
                curCheckIn.legs === opt
                  ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                  : 'bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk border border-[var(--ap-card-border)]'
              }`}
            >
              {opt.toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Notes */}
      <textarea
        rows={2}
        value={curCheckIn.note}
        maxLength={200}
        onChange={(e) => updateCurCheckIn({ note: e.target.value })}
        placeholder="Session notes…"
        aria-label="Session notes"
        className="w-full px-2.5 py-2 rounded-lg text-xs resize-none bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk"
      />

      {/* Whole-Day Tightness / Tomorrow Lock-In */}
      <div className="pt-2 border-t border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2">
        <span
          data-testid="checkin-safety-swap-preview"
          className="text-ap-muted dark:text-ap-muted-dark"
        >
          Tomorrow:{' '}
          <strong className="text-ap-ink dark:text-ap-chalk">
            {painOpen && lockIn.swapEvaluation.replacementEventInput
              ? lockIn.swapEvaluation.replacementEventInput.name
              : lockIn.plannedEvent?.name || 'Easy Recovery'}
          </strong>
        </span>
        <button
          type="button"
          data-testid="checkin-toggle-pain"
          aria-pressed={painOpen}
          onClick={() => setPainOpen((prev) => !prev)}
          className={`min-h-[44px] sm:min-h-[32px] px-2 font-bold cursor-pointer ${
            painOpen ? 'ap-text-brand' : 'text-ap-ink dark:text-ap-chalk'
          }`}
        >
          {painOpen ? '✓ Tightness flagged' : '+ Flag tightness / pain'}
        </button>
      </div>

      {painOpen && (
        <div className="flex flex-wrap gap-1.5">
          {PAIN_AREAS.map((area) => (
            <button
              key={area.id}
              type="button"
              data-testid={`checkin-pain-${area.id}`}
              onClick={() => setPainArea(area.id)}
              className={`min-h-[36px] px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                painArea === area.id
                  ? 'bg-[#B83A24] text-white'
                  : 'bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk border border-[var(--ap-card-border)]'
              }`}
            >
              {area.label}
            </button>
          ))}
        </div>
      )}

      {savedToast && (
        <div
          data-testid="checkin-logged-summary"
          className="rounded-lg ap-status-prime px-2.5 py-1.5 text-xs font-medium"
        >
          {savedToast}
        </div>
      )}
    </div>
  );

  if (!activeSession) {
    return (
      <div
        data-testid="today-post-session-empty"
        className="rounded-xl liquid-glass-subtle p-4 sm:p-5 flex flex-col justify-between gap-4 h-full"
      >
        <div className="space-y-3">
          <div className="relative h-36 rounded-xl overflow-hidden border border-[var(--ap-card-border)]">
            <img
              src="/media/hero-track.webp"
              alt="Track surface"
              loading="lazy"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#121413]/85 via-[#121413]/30 to-transparent flex items-end p-4">
              <div>
                <h2 className="text-base font-extrabold text-white">No GPS session synced yet today</h2>
                <p className="text-xs text-[#D6D1C7]">
                  Log a watchless check-in below, or finish a workout and it’ll sync automatically.
                </p>
              </div>
            </div>
          </div>

          {renderCheckInBlock()}

          {onRecordSessionCheckIn && (
            <button
              type="button"
              data-testid={painOpen ? 'checkin-submit-pain-swap' : 'checkin-submit-clear'}
              disabled={isSaving}
              onClick={() => void handleSaveCheckIn()}
              className="ap-btn-primary w-full px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {isSaving
                ? 'Saving…'
                : painOpen
                  ? 'Save & Protect Tomorrow'
                  : 'Save Check-In'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const hasMapRoute =
    (Array.isArray(activeSession.routeLatLngs) && activeSession.routeLatLngs.length >= 2) ||
    Boolean(activeSession.summaryPolyline);
  const activityTypeLabel = activeSession.subType || activeSession.sportCategory;
  const hasCalories = typeof activeSession.calories === 'number' && activeSession.calories > 0;
  const elevFeet = Math.round((activeSession.elevationGainMeters || 0) * 3.28084);
  const elevDisplay =
    distanceUnit === 'mi'
      ? `+${elevFeet} ft`
      : `+${Math.round(activeSession.elevationGainMeters || 0)} m`;
  const speedOrPaceDisplay =
    activeSession.sportCategory === 'Running' && activeSession.avgPaceSecsPerKm
      ? formatPace(activeSession.avgPaceSecsPerKm, distanceUnit)
      : activeSession.movingTimeSecs > 0 && activeSession.distanceMeters > 0
        ? distanceUnit === 'mi'
          ? `${((activeSession.distanceMeters / 1609.344) / (activeSession.movingTimeSecs / 3600)).toFixed(1)} mph`
          : `${((activeSession.distanceMeters / 1000) / (activeSession.movingTimeSecs / 3600)).toFixed(1)} km/h`
        : '—';

  return (
    <div
      data-testid="today-post-session-card"
      className="rounded-xl liquid-glass-subtle p-4 sm:p-5 flex flex-col justify-between gap-4 h-full"
    >
      <div className="space-y-4">
        {/* Aggregate Day Bar + Multi-Session Switcher */}
        {aggregateDaySummary && (
          <div className="rounded-lg ap-card-inset px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono tabular-nums text-ap-ink dark:text-ap-chalk">
              <strong className="font-sans">Day Total:</strong> {aggregateDaySummary}
            </span>
            {todaySessions.length > 1 && (
              <div className="inline-flex rounded-md p-0.5 bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)] text-xs font-semibold">
                {todaySessions.map((sess, idx) => (
                  <button
                    key={sess.id}
                    type="button"
                    onClick={() => {
                      setActiveIdx(idx);
                      setSelectedSegId(null);
                      setSegmentsExpanded(false);
                    }}
                    className={`min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2 py-0.5 rounded cursor-pointer ${
                      idx === activeIdx
                        ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                        : 'text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    {idx + 1}.{' '}
                    {sess.sportCategory === 'Cycling'
                      ? 'Bike'
                      : sess.sportCategory === 'Running'
                        ? 'Run'
                        : sess.subType || sess.sportCategory}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Activity Title + Gear/Type/Date */}
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-extrabold tracking-tight text-ap-ink dark:text-ap-chalk">
            {activeSession.name}
          </h2>
          <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
            {(activeSession.startDateLocal || '').slice(0, 10)}
            {(!hasMapRoute || activeSession.sportCategory !== 'Running') &&
              ` · ${activityTypeLabel}${activeSession.environment === 'INDOOR' ? ' · Indoor' : ''}`}
            {activeSession.gearName ? ` · ${activeSession.gearName}` : ''}
          </span>
        </div>

        {/* 4-Stat Strip (Distance-aware for Run/Ride vs Time/Load/HR/Calories for HIIT/Strength) */}
        {hasDistance ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-xs">
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">Distance</div>
              <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk mt-0.5">
                {formatDistance(activeSession.distanceMeters || 0, distanceUnit, 2)}
              </div>
            </div>
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">Time</div>
              <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk mt-0.5">
                {formatDuration(activeSession.movingTimeSecs || 0)}
              </div>
            </div>
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">
                {activeSession.sportCategory === 'Cycling' ? 'Speed' : 'Pace'}
              </div>
              <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk mt-0.5">
                {speedOrPaceDisplay}
              </div>
            </div>
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">Elev</div>
              <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk mt-0.5">
                {elevDisplay}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-xs">
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">Time</div>
              <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk mt-0.5">
                {formatDuration(activeSession.movingTimeSecs || 0)}
              </div>
            </div>
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">Training Load</div>
              <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk mt-0.5">
                {Math.round(activeSession.trainingLoad || 0)} TSS
              </div>
            </div>
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">Avg HR</div>
              <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk mt-0.5">
                {activeSession.avgHr ? `${Math.round(activeSession.avgHr)} bpm` : '—'}
              </div>
            </div>
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">
                {hasCalories ? 'Calories' : 'Max HR'}
              </div>
              <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk mt-0.5">
                {hasCalories
                  ? `${Math.round(activeSession.calories!)} kcal`
                  : activeSession.maxHr
                    ? `${Math.round(activeSession.maxHr)} bpm`
                    : '—'}
              </div>
            </div>
          </div>
        )}

        {/* Square Interactive Map (only when GPS route exists) + Workout Zones */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
          {hasMapRoute && (
            <div className="md:col-span-6">
              <div className="aspect-square w-full rounded-xl overflow-hidden border border-[var(--ap-card-border)]">
                <Suspense
                  fallback={
                    <div className="w-full h-full ap-card-inset flex items-center justify-center text-xs font-mono text-ap-muted">
                      Loading route map…
                    </div>
                  }
                >
                  <InteractiveRouteMap
                    mode="SINGLE"
                    compact
                    activity={activeSession}
                    distanceUnit={distanceUnit}
                    selectedSegmentId={selectedSegId}
                    onSelectSegmentId={setSelectedSegId}
                    heightClass="h-full"
                  />
                </Suspense>
              </div>
            </div>
          )}

          <div
            className={`${hasMapRoute ? 'md:col-span-6' : 'md:col-span-12'} rounded-xl ap-card-inset p-3 flex flex-col justify-between gap-3`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk">
                  {availableZoneTabs.length > 1 ? 'Zones' : 'HR Zones'}
                </span>
                {availableZoneTabs.length > 1 && (
                  <div className="inline-flex rounded-md p-0.5 text-xs font-mono font-semibold bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)]">
                    {availableZoneTabs.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setZoneTab(t)}
                        className={`min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2 py-0.5 rounded cursor-pointer ${
                          activeZoneTab === t
                            ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink font-bold'
                            : 'text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {t === 'HR' ? 'HR' : t === 'PACE' ? 'Pace' : 'Power'}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 text-xs">
                {zoneRows.length === 0 ? (
                  <div className="rounded-lg bg-white/70 dark:bg-ap-carbon/60 border border-[var(--ap-card-border)] px-3 py-4 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
                    No {activeZoneTab === 'HR' ? 'heart-rate' : activeZoneTab === 'PACE' ? 'pace' : 'power'} zone stream recorded for this session.
                  </div>
                ) : (
                  zoneRows.map((r) => (
                    <div key={r.z} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                        <span className="truncate text-ap-ink dark:text-ap-chalk">
                          <strong>{r.z}</strong>{' '}
                          <span className="text-ap-muted dark:text-ap-muted-dark">{r.range}</span>
                        </span>
                        <span className="font-bold text-ap-ink dark:text-ap-chalk shrink-0">
                          {r.mins}{' '}
                          <span className="font-normal text-ap-muted dark:text-ap-muted-dark">
                            {r.pct}%
                          </span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full overflow-hidden bg-white dark:bg-ap-carbon">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(r.pct > 0 ? 4 : 0, Math.min(100, r.pct))}%`,
                            backgroundColor: r.color,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--ap-card-border)] text-xs font-mono tabular-nums">
              <div>
                <span className="font-sans block text-ap-muted dark:text-ap-muted-dark">
                  Avg / Max HR
                </span>
                <strong className="text-ap-ink dark:text-ap-chalk">
                  {activeSession.avgHr || '—'} / {activeSession.maxHr || '—'}
                </strong>
              </div>
              <div>
                <span className="font-sans block text-ap-muted dark:text-ap-muted-dark">
                  {activeZoneTab === 'POWER' && activeSession.normalizedPower ? 'Norm Power' : 'Drift'}
                </span>
                <strong className="ap-ink-emerald">
                  {activeZoneTab === 'POWER' && activeSession.normalizedPower
                    ? `${Math.round(activeSession.normalizedPower)} W`
                    : typeof activeSession.aerobicDecouplingPct === 'number'
                      ? `${activeSession.aerobicDecouplingPct.toFixed(1)}%`
                      : 'Coupled'}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Scalable Segment Performance (Top 3 + All/PR Filter + Bounded Scroll) */}
        {sortedSegments.length > 0 && (
          <div className="space-y-1.5" data-testid="post-session-segments">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-ap-ink dark:text-ap-chalk">
                  Segments ({sortedSegments.length})
                </span>
                {prSegmentsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded font-mono font-extrabold bg-[#D8FF2A] text-[#121413]">
                    {prSegmentsCount} PR{prSegmentsCount > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              {sortedSegments.length > 3 && prSegmentsCount > 0 && (
                <div className="inline-flex rounded-md p-0.5 ap-card-inset text-xs font-mono font-semibold">
                  <button
                    type="button"
                    onClick={() => setSegmentsPrOnly(false)}
                    className={`min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2 py-0.5 rounded cursor-pointer ${
                      !segmentsPrOnly
                        ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                        : 'text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSegmentsPrOnly(true)}
                    className={`min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2 py-0.5 rounded cursor-pointer ${
                      segmentsPrOnly
                        ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                        : 'text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    PRs
                  </button>
                </div>
              )}
            </div>

            <div
              className={`divide-y divide-[var(--ap-card-border)] rounded-lg overflow-hidden border border-[var(--ap-card-border)] ${
                segmentsExpanded ? 'max-h-[220px] overflow-y-auto' : ''
              }`}
            >
              {visibleSegments.map((seg) => {
                const isPr = seg.prRank === 1;
                const badge = isPr ? 'PR' : seg.prRank === 2 ? '2nd' : seg.prRank === 3 ? '3rd' : '—';
                const active = selectedSegId === seg.segmentId;
                return (
                  <button
                    key={seg.id || `${seg.segmentId}-${seg.elapsedTimeSecs}`}
                    type="button"
                    onClick={() =>
                      setSelectedSegId(active ? null : seg.segmentId)
                    }
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs cursor-pointer ${
                      active
                        ? 'bg-[#EDE9DF] dark:bg-ap-turf'
                        : 'bg-white dark:bg-ap-carbon hover:bg-[#FAF8F4] dark:hover:bg-ap-turf/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono font-extrabold shrink-0 ${
                          isPr ? 'bg-[#D8FF2A] text-[#121413]' : 'ap-status-info'
                        }`}
                      >
                        {badge}
                      </span>
                      <span className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                        {seg.name}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums shrink-0 flex items-center gap-2">
                      {seg.avgPaceSecsPerKm ? (
                        <span className="text-ap-muted dark:text-ap-muted-dark">
                          {formatPace(seg.avgPaceSecsPerKm, distanceUnit)}
                        </span>
                      ) : null}
                      <strong className="text-ap-ink dark:text-ap-chalk">
                        {formatStopwatch(seg.elapsedTimeSecs)}
                      </strong>
                    </div>
                  </button>
                );
              })}
            </div>

            {(segmentsPrOnly ? prSegmentsCount : sortedSegments.length) > 3 && (
              <button
                type="button"
                onClick={() => setSegmentsExpanded((prev) => !prev)}
                className="w-full py-1.5 rounded-lg ap-card-inset text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
              >
                {segmentsExpanded
                  ? 'Show top 3 ▴'
                  : `All ${segmentsPrOnly ? prSegmentsCount : sortedSegments.length} segments ▾`}
              </button>
            )}
          </div>
        )}

        {/* Per-Activity Check-In: 1–10 Dot-Rail RPE + Legs + Notes + Whole-Day Tightness */}
        {renderCheckInBlock()}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ap-card-border)]">
        {onRecordSessionCheckIn && (
          <button
            type="button"
            data-testid={painOpen ? 'checkin-submit-pain-swap' : 'checkin-submit-clear'}
            disabled={isSaving}
            onClick={() => void handleSaveCheckIn()}
            className="ap-btn-primary px-4 py-2 text-xs font-bold flex-1 min-w-[140px] cursor-pointer disabled:opacity-60"
          >
            {isSaving ? 'Saving…' : painOpen ? 'Save & Protect Tomorrow' : 'Save Check-In'}
          </button>
        )}
        <button
          type="button"
          data-testid="post-session-share-card-btn"
          onClick={() => setShareOpen(true)}
          className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ShareNetwork className="w-3.5 h-3.5" />
          <span>Share</span>
        </button>
        {onSelectActivity && (
          <button
            type="button"
            onClick={() => onSelectActivity(activeSession)}
            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            1Hz Telemetry →
          </button>
        )}
      </div>

      {shareOpen && (
        <Suspense fallback={null}>
          <TodayShareRunCardModal
            activity={activeSession}
            distanceUnit={distanceUnit}
            rpe={curCheckIn.rpe}
            onClose={() => setShareOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
};
