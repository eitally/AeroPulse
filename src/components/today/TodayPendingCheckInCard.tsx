import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { InteractiveRouteMap, type MapTileStyle } from '../activities/activityLazyViews';
import { MobileBottomSheet } from '../MobileBottomSheet';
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
  autoOpenInLiveSession?: boolean;
  initialModalOpen?: boolean;
  compactTriggerOnly?: boolean;
  /** Optional compact top-header pill label with clay dot (e.g., "Check in"). */
  topPillLabel?: string;
  onSaveCheckIn: (
    payload: {
      activity: UnifiedActivity;
      quickLog: WorkoutQuickLog;
      rpe: number;
      legFeel: 'FRESH' | 'NORMAL' | 'HEAVY';
      painArea?: SessionCheckInRecord['painArea'];
      notes: string;
      gearId?: string;
      gearName?: string;
    },
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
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
  if (
    activity.quickLog?.rpe ||
    (activity.quickLog?.notes && activity.quickLog.notes.trim().length > 0)
  ) {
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

const BACKDROP_OPTIONS: Array<{ id: MapTileStyle; label: string }> = [
  { id: 'CHALK', label: 'Chalk' },
  { id: 'STREET', label: 'Street' },
  { id: 'DARK', label: 'Dark' },
];

export const TodayPendingCheckInCard: React.FC<TodayPendingCheckInCardProps> = ({
  activity,
  distanceUnit,
  gearItems,
  autoOpenInLiveSession = false,
  initialModalOpen = false,
  compactTriggerOnly = false,
  topPillLabel,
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

  const [modalOpen, setModalOpen] = useState<boolean>(initialModalOpen);
  const [mapBackdrop, setMapBackdrop] = useState<MapTileStyle>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      ? 'DARK'
      : 'CHALK'
  );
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

  // Auto-open check-in modal once per newly synced (<24h) live activity
  useEffect(() => {
    if (!autoOpenInLiveSession || typeof window === 'undefined') return;
    const ts = Date.parse(activity.startDateLocal || '');
    if (!Number.isFinite(ts)) return;
    const ageHours = (Date.now() - ts) / 3_600_000;
    if (ageHours < -1 || ageHours > 24) return;
    const key = `mr_checkin_autopop_${activity.id}`;
    try {
      if (window.sessionStorage.getItem(key) === '1') return;
      window.sessionStorage.setItem(key, '1');
      setModalOpen(true);
    } catch {
      // ignore storage errors
    }
  }, [autoOpenInLiveSession, activity.id, activity.startDateLocal]);

  const highlightBadge = useMemo(() => {
    if (
      typeof activity.aerobicDecouplingPct === 'number' &&
      Number.isFinite(activity.aerobicDecouplingPct) &&
      activity.aerobicDecouplingPct < 4
    ) {
      return 'Strong control · Steady HR';
    }
    if ((activity.elevationGainMeters || 0) >= 180) {
      const gain =
        distanceUnit === 'mi'
          ? `${Math.round((activity.elevationGainMeters || 0) * 3.28084)} ft`
          : `${Math.round(activity.elevationGainMeters || 0)} m`;
      return `+${gain} gain`;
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
      setModalOpen(false);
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
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      data-testid="today-pending-checkin-card"
      className={compactTriggerOnly ? 'shrink-0' : 'mr-open-surface mr-mobile-flat-card overflow-hidden'}
    >
      {compactTriggerOnly ? (
        <button
          type="button"
          data-testid="today-pending-checkin-open-sheet"
          onClick={() => setModalOpen(true)}
          className={
            topPillLabel
              ? 'min-h-[44px] sm:min-h-[30px] px-3 rounded-full bg-[#B83A24]/10 border border-[#B83A24]/30 text-[11.5px] font-semibold text-[#9E2E1A] dark:text-[#F07A65] hover:bg-[#B83A24]/16 whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 justify-center transition-colors'
              : 'min-h-[44px] px-4 py-1.5 rounded-full bg-white dark:bg-[#1E2220] border border-[#DDD8CC] dark:border-[#2C312E] text-[12.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap cursor-pointer inline-flex items-center justify-center'
          }
        >
          {topPillLabel ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-[#B83A24] dark:bg-[#F07A65] shrink-0" aria-hidden="true" />
              <span>{topPillLabel}</span>
            </>
          ) : (
            'Check In →'
          )}
        </button>
      ) : (
        /* Unified Slim 1-Row Check-In Ribbon (Desktop — zero giant top form) */
        <div className="px-3.5 sm:px-4 py-2 flex items-center justify-between gap-2.5 min-h-[48px]">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="min-w-0 flex-1 flex items-center gap-2.5 text-left cursor-pointer"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: 'var(--ap-school-accent, #B83A24)' }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center sm:gap-2.5">
              <span className="text-[13px] sm:text-sm font-semibold text-ap-ink dark:text-ap-chalk truncate leading-tight">
                {activity.name}
              </span>
              {highlightBadge && (
                <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full bg-[#1E4D36]/10 dark:bg-[#86EFAC]/12 text-[#1E4D36] dark:text-[#86EFAC] text-[11px] font-semibold whitespace-nowrap shrink-0">
                  {highlightBadge}
                </span>
              )}
              <span className="text-[11.5px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark truncate leading-tight">
                {summaryMetrics}
                {activity.avgHr ? ` · ${Math.round(activity.avgHr)} bpm` : ''}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="today-pending-checkin-skip"
              onClick={() => onDismiss(activity.id)}
              className="mr-action-quiet !min-h-[36px] sm:!min-h-[30px] !px-2.5 text-xs"
            >
              Skip
            </button>
            <button
              type="button"
              data-testid="today-pending-checkin-open-sheet"
              onClick={() => setModalOpen(true)}
              className="ap-btn-primary !min-h-[36px] sm:!min-h-[32px] !px-3.5 !py-1 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Check In →
            </button>
          </div>
        </div>
      )}

      {/* Centered Modal (Desktop) / Bottom Sheet (Mobile) */}
      <MobileBottomSheet
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        testId="today-pending-checkin-sheet"
        title="Post-Session Check-In"
        subtitle={`${activity.name} · ${summaryMetrics}`}
        footer={
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  onDismiss(activity.id);
                }}
                className="mr-action-quiet !min-h-[44px] sm:!min-h-[36px] !px-3"
              >
                Skip
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  onOpenStudio(activity);
                }}
                className="mr-action-quiet !min-h-[44px] sm:!min-h-[36px] !px-3"
              >
                Inspect
              </button>
            </div>
            <button
              type="button"
              data-testid="today-checkin-save-btn"
              disabled={saving}
              onClick={() => void handleSave()}
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] px-5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Check-In'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {hasMapRoute && (
            <div className="relative h-44 rounded-xl overflow-hidden border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)]">
              <Suspense fallback={<div className="h-full w-full bg-[var(--mr-wb-inset)]" />}>
                <InteractiveRouteMap
                  mode="SINGLE"
                  activity={activity}
                  distanceUnit={distanceUnit}
                  compact
                  hideSatellite
                  minimalThumbnail
                  defaultTileStyle={mapBackdrop}
                />
              </Suspense>
              <div
                role="group"
                aria-label="Map backdrop style"
                className="absolute top-2 right-2 z-[25] inline-flex items-center gap-0.5 p-0.5 rounded-full bg-[#121413]/82 text-[#F6F3EC] shadow-md"
              >
                {BACKDROP_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`checkin-map-backdrop-${opt.id.toLowerCase()}`}
                    aria-pressed={mapBackdrop === opt.id}
                    onClick={() => setMapBackdrop(opt.id)}
                    className={`min-h-[32px] px-2.5 rounded-full font-mono text-[11px] font-bold cursor-pointer transition-colors ${
                      mapBackdrop === opt.id
                        ? 'bg-[#D8FF2A] text-[#121413]'
                        : 'text-[#F6F3EC]/85 hover:bg-white/15'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {highlightBadge && (
                <div className="absolute bottom-2 left-2 z-[25] px-2.5 py-0.5 rounded-full bg-[#1E4D36] text-white text-[11px] font-semibold shadow-sm">
                  {highlightBadge}
                </div>
              )}
            </div>
          )}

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
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                const selected = rpe === n;
                return (
                  <button
                    key={n}
                    type="button"
                    data-testid={`today-checkin-rpe-${n}`}
                    aria-pressed={selected}
                    onClick={() => setRpe(n)}
                    className={`min-h-[42px] sm:min-h-[36px] rounded-full inline-flex items-center justify-center font-mono text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)]'
                        : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk hover:opacity-85'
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
                className={`min-h-[40px] sm:min-h-[34px] px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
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
                    className={`min-h-[38px] sm:min-h-[32px] px-3.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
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

          {/* Gear, Notes & Forgiving Exclusion Toggle */}
          <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="today-checkin-gear-select"
                  className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                >
                  Gear Used
                </label>
                <select
                  id="today-checkin-gear-select"
                  data-testid="today-checkin-gear-select"
                  value={selectedGearId}
                  onChange={(e) => setSelectedGearId(e.target.value)}
                  className="mr-input w-full min-h-[42px] sm:min-h-[38px] px-3 py-1.5 text-xs cursor-pointer"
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
                  htmlFor="today-checkin-notes-input"
                  className="block text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                >
                  Notes
                </label>
                <input
                  id="today-checkin-notes-input"
                  type="text"
                  data-testid="today-checkin-notes-input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Pacing, weather, feel…"
                  className="mr-input w-full min-h-[42px] sm:min-h-[38px] px-3 py-1.5 text-xs placeholder:text-ap-muted focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-ap-muted dark:text-ap-muted-dark">
                Bad GPS, stroller, or glitch?
              </span>
              <button
                type="button"
                data-testid="today-checkin-exclude-metrics"
                aria-pressed={excludeFromMetrics}
                onClick={() => setExcludeFromMetrics((v) => !v)}
                className={`min-h-[36px] px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  excludeFromMetrics
                    ? 'bg-[#D97706]/18 text-[#92400E] dark:text-[#FBBF24]'
                    : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                }`}
              >
                {excludeFromMetrics ? 'Excluded from metrics' : 'Exclude from metrics'}
              </button>
            </div>
          </div>
        </div>
      </MobileBottomSheet>
    </section>
  );
};
