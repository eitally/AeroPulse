import React, { Suspense, useMemo, useState } from 'react';
import { InteractiveRouteMap } from '../activities/activityLazyViews';
import { MobileBottomSheet } from '../MobileBottomSheet';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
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

  const isMobile = useIsMobileViewport(768);
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [rpe, setRpe] = useState<number>(6);
  const [legFeel, setLegFeel] = useState<'FRESH' | 'NORMAL' | 'HEAVY'>('NORMAL');
  const [painOpen, setPainOpen] = useState<boolean>(false);
  const [painArea, setPainArea] = useState<SessionCheckInRecord['painArea']>(undefined);
  const [selectedGearId, setSelectedGearId] = useState<string>(() => defaultGear?.id || '');
  const [notes, setNotes] = useState<string>('');
  const [excludeFromMetrics, setExcludeFromMetrics] = useState<boolean>(
    Boolean(activity.quickLog?.excludeFromMetrics)
  );
  const [saving, setSaving] = useState<boolean>(false);

  const highlightBadge = useMemo(() => {
    if (
      typeof activity.aerobicDecouplingPct === 'number' &&
      Number.isFinite(activity.aerobicDecouplingPct) &&
      activity.aerobicDecouplingPct < 4
    ) {
      return `Strong aerobic control · ${activity.aerobicDecouplingPct.toFixed(1)}% drift`;
    }
    if ((activity.elevationGainMeters || 0) >= 180) {
      const gain =
        distanceUnit === 'mi'
          ? `${Math.round((activity.elevationGainMeters || 0) * 3.28084)} ft`
          : `${Math.round(activity.elevationGainMeters || 0)} m`;
      return `Solid vertical · +${gain}`;
    }
    if ((activity.distanceMeters || 0) >= 12000) {
      return 'Endurance builder';
    }
    return null;
  }, [activity, distanceUnit]);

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
        excludeFromMetrics: excludeFromMetrics || undefined,
        excludeReason: excludeFromMetrics ? 'Excluded during check-in' : undefined,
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
      setMobileSheetOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const summaryMetrics = [
    (activity.distanceMeters || 0) > 100
      ? formatDistance(activity.distanceMeters, distanceUnit, 2)
      : null,
    formatDuration(activity.movingTimeSecs || 0),
    paceDisplay,
    activity.avgHr ? `${Math.round(activity.avgHr)} bpm` : null,
    activity.trainingLoad ? `${Math.round(activity.trainingLoad)} TSS` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      data-testid="today-pending-checkin-card"
      className="mr-open-surface mr-mobile-flat-card overflow-hidden"
    >
      {/* Mobile (<768px): Single compact 1-tap prompt bar -> opens MobileBottomSheet */}
      <div className="md:hidden">
        <button
          type="button"
          data-testid="today-pending-checkin-open-sheet"
          onClick={() => setMobileSheetOpen(true)}
          className="w-full min-h-[48px] px-3.5 py-2 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--mr-wb-inset)]/60 transition-colors"
        >
          <span className="min-w-0 flex-1 flex items-center gap-2.5">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: 'var(--ap-school-accent, #B83A24)' }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 block">
              <span className="block text-sm font-semibold text-ap-ink dark:text-ap-chalk truncate leading-snug">
                {activity.name}
              </span>
              <span className="block text-xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark truncate mt-0.5">
                {summaryMetrics}
              </span>
            </span>
          </span>
          <span className="ap-btn-primary !min-h-[36px] !px-3.5 !py-1 text-xs font-semibold whitespace-nowrap shrink-0 pointer-events-none">
            Check In →
          </span>
        </button>

        {isMobile && (
          <MobileBottomSheet
            isOpen={mobileSheetOpen}
            onClose={() => setMobileSheetOpen(false)}
            testId="today-pending-checkin-sheet"
            title="Post-Session Check-In"
            subtitle={`${activity.name} · ${summaryMetrics}`}
            footer={
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="today-pending-checkin-skip"
                    onClick={() => {
                      setMobileSheetOpen(false);
                      onDismiss(activity.id);
                    }}
                    className="mr-action-quiet !min-h-[44px] !px-3"
                  >
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSheetOpen(false);
                      onOpenStudio(activity);
                    }}
                    className="mr-action-quiet !min-h-[44px] !px-3"
                  >
                    Inspect
                  </button>
                </div>
                <button
                  type="button"
                  data-testid="today-checkin-save-btn"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="ap-btn-primary !min-h-[44px] px-5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save Check-In'}
                </button>
              </div>
            }
          >
            <div className="space-y-4">
              {/* RPE 1-10 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                    Session Effort (RPE)
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums ap-text-brand">
                    {rpe} / 10
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                    const selected = rpe === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        data-testid={`today-checkin-rpe-${n}`}
                        aria-pressed={selected}
                        onClick={() => setRpe(n)}
                        className={`min-h-[44px] rounded-full inline-flex items-center justify-center font-mono text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)]'
                            : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Legs + Soreness */}
              <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-2.5">
                <span className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                  How did your legs feel?
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="mr-segmented-control flex-1 min-w-0">
                    {(['FRESH', 'NORMAL', 'HEAVY'] as const).map((lf) => {
                      const active = legFeel === lf;
                      return (
                        <button
                          key={lf}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setLegFeel(lf)}
                          className="mr-segmented-btn"
                        >
                          {lf === 'FRESH' ? 'Fresh' : lf === 'HEAVY' ? 'Weak' : 'Normal'}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    aria-pressed={painOpen}
                    onClick={() => setPainOpen((p) => !p)}
                    className={`min-h-[44px] px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                      painOpen
                        ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)]'
                        : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    + Soreness
                  </button>
                </div>

                {painOpen && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {PAIN_AREAS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={painArea === p.id}
                        onClick={() => setPainArea(p.id)}
                        className={`min-h-[44px] px-3.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                          painArea === p.id
                            ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)]'
                            : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Gear & Notes */}
              <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="today-checkin-gear-select-mobile"
                    className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                  >
                    Gear Used
                  </label>
                  <select
                    id="today-checkin-gear-select-mobile"
                    data-testid="today-checkin-gear-select"
                    value={selectedGearId}
                    onChange={(e) => setSelectedGearId(e.target.value)}
                    className="mr-input w-full min-h-[44px] px-3 py-2 text-sm cursor-pointer"
                  >
                    <option value="">None selected</option>
                    {activeGear.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.type === 'BIKE' ? 'Bike' : 'Shoe'})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="today-checkin-notes-mobile"
                    className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                  >
                    Session Notes
                  </label>
                  <input
                    id="today-checkin-notes-mobile"
                    type="text"
                    data-testid="today-checkin-notes-input"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Pacing, weather, feel (optional)…"
                    className="mr-input w-full min-h-[44px] px-3 py-2 text-sm placeholder:text-ap-muted focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-ap-muted dark:text-ap-muted-dark">
                    Bad GPS, stroller, or glitch?
                  </span>
                  <button
                    type="button"
                    data-testid="today-checkin-exclude-metrics"
                    aria-pressed={excludeFromMetrics}
                    onClick={() => setExcludeFromMetrics((v) => !v)}
                    className={`min-h-[40px] px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      excludeFromMetrics
                        ? 'bg-[#D97706]/18 text-[#92400E] dark:text-[#FBBF24]'
                        : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    {excludeFromMetrics ? 'Excluded from metrics' : 'Exclude from metrics'}
                  </button>
                </div>
              </div>
            </div>
          </MobileBottomSheet>
        )}
      </div>

      {/* Desktop (md+): Full inline RPE + Legs + Gear + Notes form preserved */}
      {!isMobile && (
        <div className="hidden md:grid grid-cols-1 lg:grid-cols-[240px_1fr]">
      {/* Left: Framed Short-Blend HR Route Preview (when GPS exists) */}
      {hasMapRoute ? (
        <div className="hidden lg:block p-3 border-r border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)]/45">
          <div className="h-full min-h-[146px] rounded-xl overflow-hidden shadow-inner">
            <Suspense fallback={<div className="h-full min-h-[146px] bg-[var(--mr-wb-inset)]" />}>
              <InteractiveRouteMap
                mode="SINGLE"
                activity={activity}
                distanceUnit={distanceUnit}
                compact
                hideSatellite
                minimalThumbnail
              />
            </Suspense>
          </div>
        </div>
      ) : (
        <div className="hidden lg:flex flex-col justify-center px-4 py-3 border-r border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] text-xs">
          <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Latest Sync</span>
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-[var(--mr-wb-hairline)]">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-w-0">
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
            {highlightBadge && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#1E4D36]/10 dark:bg-[#86EFAC]/12 text-[#1E4D36] dark:text-[#86EFAC] text-[11px] font-semibold">
                {highlightBadge}
              </span>
            )}
            <span className="font-mono text-xs text-ap-muted dark:text-ap-muted-dark tabular-nums">
              {(activity.distanceMeters || 0) > 100 &&
                `${formatDistance(activity.distanceMeters, distanceUnit, 2)} · `}
              {formatDuration(activity.movingTimeSecs || 0)}
              {paceDisplay ? ` · ${paceDisplay}` : ''}
              {activity.avgHr ? ` · ${Math.round(activity.avgHr)} bpm` : ''}
              {activity.trainingLoad ? (
                <span className="whitespace-nowrap">
                  {` · ${Math.round(activity.trainingLoad)} TSS`}
                </span>
              ) : null}
            </span>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenStudio(activity)}
              className="mr-action-quiet !min-h-[44px] !min-w-[44px] sm:!min-h-[30px] sm:!min-w-0"
            >
              Inspect
            </button>
            <button
              type="button"
              data-testid="today-pending-checkin-skip"
              onClick={() => onDismiss(activity.id)}
              className="mr-action-quiet !min-h-[44px] !min-w-[44px] sm:!min-h-[30px] sm:!min-w-0"
            >
              Skip
            </button>
          </div>
        </div>

        {/* Row 1: Connected 1-10 Linear RPE Rail + Legs + Gear Used */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <div className="w-full sm:w-auto flex flex-col sm:flex-row sm:items-center gap-2">
            <span className="text-[13px] font-semibold text-[#524E46] dark:text-[#A39E93] shrink-0">
              Effort (RPE)
            </span>
            <div
              role="group"
              aria-label="Effort rating 1 to 10"
              className="inline-flex flex-wrap items-center gap-1 w-full sm:w-auto"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                const selected = rpe === n;
                return (
                  <button
                    key={n}
                    type="button"
                    data-testid={`today-checkin-rpe-${n}`}
                    aria-pressed={selected}
                    onClick={() => setRpe(n)}
                    className={`min-w-[34px] min-h-[44px] sm:min-h-[34px] rounded-full border text-[13px] tabular-nums transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#121413] dark:border-[#F6F3EC] bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413] font-extrabold'
                        : 'border-[#CFC9BC] dark:border-[#2C312E] bg-transparent text-[#524E46] dark:text-[#A39E93] font-semibold hover:bg-[#EDE9DF] dark:hover:bg-[#1A1D1B]'
                    }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
              Legs
            </span>
            <div className="mr-pill-group">
              {(['FRESH', 'NORMAL', 'HEAVY'] as const).map((lf) => {
                const active = legFeel === lf;
                return (
                  <button
                    key={lf}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLegFeel(lf)}
                    className="mr-pill-btn !min-h-[44px] sm:!min-h-[30px]"
                  >
                    {lf === 'FRESH' ? 'Fresh' : lf === 'HEAVY' ? 'Weak' : 'Normal'}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              aria-pressed={painOpen}
              onClick={() => setPainOpen((p) => !p)}
              className={`min-h-[44px] sm:min-h-[30px] px-3 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                painOpen
                  ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)]'
                  : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
              }`}
            >
              + Soreness
            </button>
          </div>

          <div className="flex items-center gap-1.5 w-full sm:w-auto sm:min-w-[180px]">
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
              className="mr-input flex-1 min-w-0 min-h-[44px] sm:min-h-[32px] px-2.5 py-1 text-xs cursor-pointer"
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
                aria-pressed={painArea === p.id}
                onClick={() => setPainArea(p.id)}
                className={`min-h-[44px] sm:min-h-[30px] px-3 py-0.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                  painArea === p.id
                    ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)]'
                    : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk hover:opacity-85'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}

        {/* Row 2: Notes + Forgiving Exclude Toggle + Save */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            data-testid="today-checkin-notes-input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Quick notes (optional: pacing, weather, feel)…"
            className="mr-input w-full sm:flex-1 min-w-0 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 text-xs placeholder:text-ap-muted focus:outline-none"
          />
          <button
            type="button"
            data-testid="today-checkin-exclude-metrics"
            aria-pressed={excludeFromMetrics}
            onClick={() => setExcludeFromMetrics((v) => !v)}
            title="Keep workout visible while excluding bad GPS or stroller runs from PRs and totals"
            className={`min-h-[44px] sm:min-h-[36px] px-3 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              excludeFromMetrics
                ? 'bg-[#D97706]/18 text-[#92400E] dark:text-[#FBBF24]'
                : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
            }`}
          >
            {excludeFromMetrics ? 'Excluded from metrics' : 'Exclude from metrics'}
          </button>
          <button
            type="button"
            data-testid="today-checkin-save-btn"
            disabled={saving}
            onClick={() => void handleSave()}
            className="ap-btn-primary w-full sm:w-auto !min-h-[44px] sm:!min-h-[36px] px-4 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save Check-In'}
          </button>
        </div>
      </div>
        </div>
      )}
    </section>
  );
};
