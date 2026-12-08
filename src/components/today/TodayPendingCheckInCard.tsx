import React, { Suspense, useMemo, useState } from 'react';
import { InteractiveRouteMap } from '../activities/activityLazyViews';
import { formatDistance, formatDuration, formatPace } from '../../utils/formatters';
import type {
  AthleteGearItem,
  DistanceUnit,
  SessionCheckInRecord,
  UnifiedActivity,
  WorkoutQuickLog,
} from '../../types';
import type { SafetySwapEventInput } from '../../physiology/sessionCheckInAndDigestEngine';

const PAIN_AREAS: Array<{ id: NonNullable<SessionCheckInRecord['painArea']>; label: string }> = [
  { id: 'SHIN', label: 'Shin' },
  { id: 'ACHILLES', label: 'Achilles' },
  { id: 'KNEE', label: 'Knee' },
  { id: 'HAMSTRING', label: 'Hamstring' },
  { id: 'HIP', label: 'Hip' },
  { id: 'FOOT', label: 'Foot' },
];

export interface TodayPendingCheckInCardProps {
  activity: UnifiedActivity;
  distanceUnit: DistanceUnit;
  gearItems: AthleteGearItem[];
  onSaveCheckIn: (payload: {
    activity: UnifiedActivity;
    quickLog: WorkoutQuickLog;
    rpe: number;
    legFeel: 'FRESH' | 'NORMAL' | 'HEAVY';
    painArea?: SessionCheckInRecord['painArea'];
    notes: string;
    gearId?: string;
    gearName?: string;
  }, safetySwapEvent?: SafetySwapEventInput | null) => Promise<void> | void;
  onDismiss: (activityId: string) => void;
  onOpenStudio: (activity: UnifiedActivity) => void;
}

/**
 * Checks whether an activity is recent (< 48h) and still lacks RPE / notes in MeetReady.
 */
export function isActivityPendingRecentDebrief(
  activity: UnifiedActivity | null | undefined,
  sessionCheckIns: SessionCheckInRecord[],
  dismissedIds: Set<string>,
  nowMs: number = Date.now()
): boolean {
  if (!activity) return false;
  if (dismissedIds.has(activity.id)) return false;
  if (activity.quickLog?.rpe || (activity.quickLog?.notes && activity.quickLog.notes.trim().length > 0)) {
    return false;
  }
  const actDate = (activity.startDateLocal || '').slice(0, 10);
  if (
    sessionCheckIns.some(
      (c) => c.activityId === activity.id || (actDate && c.date === actDate && c.rpe > 0)
    )
  ) {
    return false;
  }
  const parsedTs = Date.parse(activity.startDateLocal || '');
  if (!Number.isFinite(parsedTs)) return false;
  const ageHours = (nowMs - parsedTs) / 3_600_000;
  return ageHours >= -12 && ageHours <= 48;
}

export const TodayPendingCheckInCard: React.FC<TodayPendingCheckInCardProps> = ({
  activity,
  distanceUnit,
  gearItems,
  onSaveCheckIn,
  onDismiss,
  onOpenStudio,
}) => {
  const activeGear = useMemo(() => gearItems.filter((g) => !g.retired), [gearItems]);
  const defaultGear = useMemo(() => {
    const wantBike = activity.sportCategory === 'Cycling';
    return (
      activeGear.find((g) => g.id === (activity.quickLog?.gearId || activity.gearId)) ||
      activeGear.find((g) => g.primary && (wantBike ? g.type === 'BIKE' : g.type === 'SHOE')) ||
      activeGear.find((g) => (wantBike ? g.type === 'BIKE' : g.type === 'SHOE')) ||
      null
    );
  }, [activeGear, activity]);

  const [rpe, setRpe] = useState<number>(6);
  const [legFeel, setLegFeel] = useState<'FRESH' | 'NORMAL' | 'HEAVY'>('NORMAL');
  const [painOpen, setPainOpen] = useState<boolean>(false);
  const [painArea, setPainArea] = useState<SessionCheckInRecord['painArea']>(undefined);
  const [selectedGearId, setSelectedGearId] = useState<string>(() => defaultGear?.id || '');
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const hasMapRoute =
    (Array.isArray(activity.routeLatLngs) && activity.routeLatLngs.length >= 2) ||
    Boolean(activity.summaryPolyline);

  const paceDisplay =
    activity.sportCategory === 'Running' && activity.avgPaceSecsPerKm
      ? formatPace(activity.avgPaceSecsPerKm, distanceUnit)
      : activity.movingTimeSecs > 0 && activity.distanceMeters > 100
        ? distanceUnit === 'mi'
          ? `${((activity.distanceMeters / 1609.344) / (activity.movingTimeSecs / 3600)).toFixed(1)} mph`
          : `${((activity.distanceMeters / 1000) / (activity.movingTimeSecs / 3600)).toFixed(1)} km/h`
        : null;

  const handleSave = async () => {
    setSaving(true);
    try {
      const chosenGear = activeGear.find((g) => g.id === selectedGearId) || null;
      const quickLog: WorkoutQuickLog = {
        ...(activity.quickLog || {}),
        rpe,
        feelRating: legFeel === 'FRESH' ? 'STRONG' : legFeel === 'HEAVY' ? 'HEAVY' : 'NORMAL',
        legFeel,
        painFlag: painOpen && Boolean(painArea),
        painArea: painOpen ? painArea : undefined,
        notes: notes.trim() || undefined,
        gearId: chosenGear?.id,
        gearName: chosenGear?.name,
        reviewedAt: new Date().toISOString(),
        loggedAt: new Date().toISOString(),
      };
      await onSaveCheckIn({
        activity,
        quickLog,
        rpe,
        legFeel,
        painArea: painOpen ? painArea : undefined,
        notes: notes.trim(),
        gearId: chosenGear?.id,
        gearName: chosenGear?.name,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      data-testid="today-pending-checkin-card"
      className="mr-open-surface overflow-hidden grid grid-cols-1 lg:grid-cols-[240px_1fr]"
    >
      {/* Left: Compact Short-Blend HR Route Preview (when GPS exists) */}
      {hasMapRoute ? (
        <div className="hidden lg:block border-r border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] min-h-[150px]">
          <Suspense fallback={<div className="h-full min-h-[150px] bg-[var(--mr-wb-inset)]" />}>
            <InteractiveRouteMap
              mode="SINGLE"
              activity={activity}
              distanceUnit={distanceUnit}
              compact
              hideSatellite
            />
          </Suspense>
        </div>
      ) : (
        <div className="hidden lg:flex flex-col justify-center px-4 py-3 border-r border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] text-xs">
          <span className="text-[11.5px] font-medium text-ap-muted dark:text-ap-muted-dark">Latest Sync</span>
          <span className="font-mono text-2xl font-bold tabular-nums text-ap-ink dark:text-ap-chalk mt-0.5">
            {formatDuration(activity.movingTimeSecs || 0)}
          </span>
          <span className="font-mono text-xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
            {Math.round(activity.trainingLoad || 0)} TSS
          </span>
        </div>
      )}

      {/* Right: Tailored Inline RPE + Legs + Gear Used + Notes Form */}
      <div className="p-4 sm:px-5 flex flex-col justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--mr-wb-hairline)]">
          <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold ap-text-brand">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: 'var(--ap-school-accent, #B83A24)' }}
                aria-hidden="true"
              />
              <span>Post-Session Check-In</span>
            </span>
            <h2 className="text-sm font-semibold text-ap-ink dark:text-ap-chalk truncate">
              {activity.name}
            </h2>
            <span className="font-mono text-xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
              {(activity.distanceMeters || 0) > 100 &&
                `${formatDistance(activity.distanceMeters, distanceUnit, 2)} · `}
              {formatDuration(activity.movingTimeSecs || 0)}
              {paceDisplay ? ` · ${paceDisplay}` : ''}
              {activity.avgHr ? ` · ${Math.round(activity.avgHr)} bpm` : ''}
              {activity.trainingLoad ? ` · ${Math.round(activity.trainingLoad)} TSS` : ''}
            </span>
            <button
              type="button"
              onClick={() => onOpenStudio(activity)}
              className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk underline underline-offset-2 cursor-pointer"
            >
              Inspect →
            </button>
          </div>
          <button
            type="button"
            data-testid="today-pending-checkin-skip"
            onClick={() => onDismiss(activity.id)}
            className="min-h-[44px] sm:min-h-[28px] px-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer"
          >
            Skip
          </button>
        </div>

        {/* Row 1: RPE 1-10 + Legs + Gear Used */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark mr-1">
              RPE
            </span>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <button
                key={n}
                type="button"
                data-testid={`today-checkin-rpe-${n}`}
                onClick={() => setRpe(n)}
                className={`min-h-[44px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px] px-1.5 rounded-lg font-mono text-xs font-semibold tabular-nums border transition-colors cursor-pointer ${
                  rpe === n
                    ? 'bg-[var(--ap-school-accent,#B83A24)] border-transparent text-[var(--ap-school-accent-ink,#FFFFFF)]'
                    : 'bg-[var(--mr-wb-inset)] border-transparent text-ap-ink dark:text-ap-chalk hover:border-[var(--mr-wb-hairline-strong)]'
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
              Legs
            </span>
            <div className="mr-pill-group">
              {(['FRESH', 'NORMAL', 'HEAVY'] as const).map((lf) => (
                <button
                  key={lf}
                  type="button"
                  aria-pressed={legFeel === lf}
                  onClick={() => setLegFeel(lf)}
                  className="mr-pill-btn min-h-[44px] sm:min-h-[28px] !px-2.5 !text-xs"
                >
                  {lf === 'FRESH' ? 'Fresh' : lf === 'HEAVY' ? 'Weak' : 'Normal'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPainOpen((p) => !p)}
              className={`min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                painOpen
                  ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)] border-transparent'
                  : 'bg-[var(--mr-wb-inset)] border-transparent text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
              }`}
            >
              + Soreness
            </button>
          </div>

          <div className="flex items-center gap-1.5 min-w-[180px]">
            <label
              htmlFor="today-checkin-gear-select"
              className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark shrink-0"
            >
              Gear
            </label>
            <select
              id="today-checkin-gear-select"
              data-testid="today-checkin-gear-select"
              value={selectedGearId}
              onChange={(e) => setSelectedGearId(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] sm:min-h-[32px] px-2.5 py-1 rounded-lg border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] text-xs text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <option value="">None selected</option>
              {activeGear.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.type === 'BIKE' ? 'Bike' : 'Shoe'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {painOpen && (
          <div className="flex flex-wrap items-center gap-1.5">
            {PAIN_AREAS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPainArea(p.id)}
                className={`min-h-[44px] sm:min-h-[28px] px-2.5 py-0.5 rounded-full text-xs font-medium border cursor-pointer ${
                  painArea === p.id
                    ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)] border-transparent'
                    : 'bg-[var(--mr-wb-inset)] border-transparent text-ap-ink dark:text-ap-chalk'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}

        {/* Row 2: Notes + Save & Dismiss */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="text"
            data-testid="today-checkin-notes-input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Quick session notes (optional — pacing, weather, soreness)..."
            className="flex-1 min-w-[200px] min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] text-xs text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted focus:outline-none focus:border-[var(--ap-school-accent,#B83A24)]"
          />
          <button
            type="button"
            data-testid="today-checkin-save-btn"
            disabled={saving}
            onClick={() => void handleSave()}
            className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] px-4 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save Check-In'}
          </button>
        </div>
      </div>
    </section>
  );
};
