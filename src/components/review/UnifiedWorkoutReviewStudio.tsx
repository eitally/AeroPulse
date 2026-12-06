import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { ArrowsLeftRight, MapPin, ShareNetwork } from '../icons/PhosphorIcons';
import type {
  AthleteGearItem,
  AthleteProfile,
  DistanceUnit,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  UnifiedActivity,
  WorkoutQuickLog,
} from '../../types';
import type { SafetySwapEventInput } from '../../physiology/sessionCheckInAndDigestEngine';
import { evaluateTomorrowLockIn } from '../../physiology/eveningHabitEngine';
import {
  computeActivitySplits,
  computeHeadToHeadComparison,
  computePrior90DayContext,
  computeWorkoutNotables,
  findBestCompareCandidates,
  type ComputedActivitySplit,
} from '../../physiology/workoutReviewAndProgressEngine';
import { formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { ActivityStreamCanvas } from './ActivityStreamCanvas';
import { DivergingSplitsPanel } from './DivergingSplitsPanel';
import { InlineSegmentsAndContextPanel } from './InlineSegmentsAndContextPanel';

const ExpandedSplitMapDrawer = lazyWithRetry(
  () => import('./ExpandedSplitMapDrawer').then((m) => ({ default: m.ExpandedSplitMapDrawer })),
  { chunkKey: 'ExpandedSplitMapDrawer', restoreTab: 'fitness' }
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

const ZONE_COLORS = ['#94A3B8', '#0D9488', '#D97706', '#EA580C', '#DC2626'];

export interface UnifiedWorkoutReviewStudioProps {
  activity: UnifiedActivity;
  allActivities: UnifiedActivity[];
  todayIso: string;
  plannedEvents?: PlannedWorkoutEvent[];
  athleteProfile?: AthleteProfile | null;
  gearItems?: AthleteGearItem[];
  distanceUnit: DistanceUnit;
  sessionCheckIns?: SessionCheckInRecord[];
  schoolMode?: boolean;
  safeSportHideWeight?: boolean;
  collapsibleSpotlight?: boolean;
  initialCompareActivityId?: string | null;
  onLoadActivityStreams?: (activity: UnifiedActivity) => Promise<void>;
  onRecordSessionCheckIn?: (
    input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>,
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
  onUpdateActivityQuickLog?: (
    activityId: string,
    quickLog: WorkoutQuickLog,
    opts?: { syncGear?: boolean }
  ) => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onOpenShareModal?: (activity: UnifiedActivity, rpe: number) => void;
  onOpenFullTelemetryLab?: (activity: UnifiedActivity) => void;
}

export const UnifiedWorkoutReviewStudio: React.FC<UnifiedWorkoutReviewStudioProps> = ({
  activity,
  allActivities,
  todayIso,
  plannedEvents = [],
  gearItems = [],
  distanceUnit,
  sessionCheckIns = [],
  schoolMode = false,
  safeSportHideWeight = false,
  collapsibleSpotlight = false,
  initialCompareActivityId = null,
  onLoadActivityStreams,
  onRecordSessionCheckIn,
  onUpdateActivityQuickLog,
  onSelectActivity,
  onOpenShareModal,
  onOpenFullTelemetryLab,
}) => {
  const isCompactLayout = useIsMobileViewport(1024);
  const activityDay = (activity.startDateLocal || todayIso).slice(0, 10);
  const hasGpsRoute = Boolean(
    (Array.isArray(activity.routeLatLngs) && activity.routeLatLngs.length >= 2) ||
      (Array.isArray(activity.streams?.latlng) && activity.streams.latlng.length >= 2) ||
      activity.summaryPolyline
  );

  const isStravaOrigin = Boolean(
    activity.stravaId || activity.sourceBadges?.includes('Strava')
  );

  // Lazy stream hydration for newly opened / recently synced sessions without blocking UI
  const [isLoadingStreams, setIsLoadingStreams] = useState(false);
  useEffect(() => {
    const hasStreamPoints = Boolean(activity.streams?.time && activity.streams.time.length >= 4);
    if (!hasStreamPoints && onLoadActivityStreams && !isLoadingStreams) {
      let active = true;
      setIsLoadingStreams(true);
      Promise.resolve(onLoadActivityStreams(activity))
        .catch(() => undefined)
        .finally(() => {
          if (active) setIsLoadingStreams(false);
        });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [activity.id]);

  // Title editing & subjective inputs synced cleanly to quickLog + existing SessionCheckInRecord
  const existingDayCheckIn = useMemo(
    () =>
      sessionCheckIns.find(
        (c) => c.activityId === activity.id || (c.date || '').slice(0, 10) === activityDay
      ) || null,
    [sessionCheckIns, activity.id, activityDay]
  );

  const [titleDraft, setTitleDraft] = useState<string>(
    () => activity.quickLog?.customTitle || activity.name
  );
  const [rpe, setRpe] = useState<number>(
    () => activity.quickLog?.rpe || existingDayCheckIn?.rpe || 6
  );
  const [legFeel, setLegFeel] = useState<'FRESH' | 'NORMAL' | 'HEAVY'>(() => {
    const src = activity.quickLog?.legFeel || existingDayCheckIn?.legFeel;
    return src === 'FRESH' || src === 'HEAVY' ? src : 'NORMAL';
  });
  const [painOpen, setPainOpen] = useState<boolean>(
    () => Boolean(activity.quickLog?.painFlag || existingDayCheckIn?.painFlag)
  );
  const [painArea, setPainArea] = useState<NonNullable<SessionCheckInRecord['painArea']>>(
    () => activity.quickLog?.painArea || existingDayCheckIn?.painArea || 'SHIN'
  );
  const [noteOpen, setNoteOpen] = useState<boolean>(false);
  const [noteText, setNoteText] = useState<string>(
    () => activity.quickLog?.notes || existingDayCheckIn?.sorenessNote || ''
  );
  const [gearId, setGearId] = useState<string>(() => activity.quickLog?.gearId || activity.gearId || '');

  useEffect(() => {
    setTitleDraft(activity.quickLog?.customTitle || activity.name);
    setRpe(activity.quickLog?.rpe || existingDayCheckIn?.rpe || 6);
    const nextLegs = activity.quickLog?.legFeel || existingDayCheckIn?.legFeel;
    setLegFeel(nextLegs === 'FRESH' || nextLegs === 'HEAVY' ? nextLegs : 'NORMAL');
    setPainOpen(Boolean(activity.quickLog?.painFlag || existingDayCheckIn?.painFlag));
    setPainArea(activity.quickLog?.painArea || existingDayCheckIn?.painArea || 'SHIN');
    setNoteText(activity.quickLog?.notes || existingDayCheckIn?.sorenessNote || '');
    setGearId(activity.quickLog?.gearId || activity.gearId || '');
  }, [activity.id]);

  // Optional Plan Linking (unprescribed by default!)
  const candidatePlannedEvent = useMemo(
    () => plannedEvents.find((ev) => (ev.date || '').slice(0, 10) === activityDay) || null,
    [plannedEvents, activityDay]
  );
  const [linkedEventId, setLinkedEventId] = useState<string | null>(
    () => activity.quickLog?.linkedPlannedEventId ?? null
  );
  const [planPromptDismissed, setPlanPromptDismissed] = useState<boolean>(false);
  useEffect(() => {
    setLinkedEventId(activity.quickLog?.linkedPlannedEventId ?? null);
    setPlanPromptDismissed(false);
  }, [activity.id]);

  // Interactive Analysis States
  const [selectedSplitIdx, setSelectedSplitIdx] = useState<number | null>(null);
  const [highlightWindowFrac, setHighlightWindowFrac] = useState<[number, number] | null>(null);
  const [scrubFrac, setScrubFrac] = useState<number | null>(null);
  const [mapExpanded, setMapExpanded] = useState<boolean>(false);
  const [mobilePanel, setMobilePanel] = useState<'SPLITS' | 'CONTEXT' | 'MAP'>('SPLITS');

  // Inline Overlay Head-to-Head Compare State
  const [comparePickerOpen, setComparePickerOpen] = useState<boolean>(
    () => Boolean(initialCompareActivityId)
  );
  const [compareTargetId, setCompareTargetId] = useState<string | null>(
    () => initialCompareActivityId || null
  );
  useEffect(() => {
    if (initialCompareActivityId && initialCompareActivityId !== activity.id) {
      setCompareTargetId(initialCompareActivityId);
      setComparePickerOpen(true);
    }
  }, [initialCompareActivityId, activity.id]);

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedSummaryMsg, setSavedSummaryMsg] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<boolean>(false);

  // Derived Analytics (Zero Smashrun Performance Index — pure Load/TSS, Splits, Notables, Context, Compare)
  const splits = useMemo(
    () => computeActivitySplits(activity, distanceUnit),
    [activity, distanceUnit]
  );

  const selectedSplit: ComputedActivitySplit | null = useMemo(
    () =>
      selectedSplitIdx != null ? splits.find((s) => s.index === selectedSplitIdx) || null : null,
    [splits, selectedSplitIdx]
  );

  const notables = useMemo(
    () => computeWorkoutNotables(activity, allActivities, distanceUnit),
    [activity, allActivities, distanceUnit]
  );

  const context90d = useMemo(
    () => computePrior90DayContext(activity, allActivities),
    [activity, allActivities]
  );

  const compareCandidates = useMemo(
    () => findBestCompareCandidates(activity, allActivities),
    [activity, allActivities]
  );

  const compareTargetActivity = useMemo(
    () =>
      compareTargetId && compareTargetId !== activity.id
        ? allActivities.find((a) => a.id === compareTargetId) || null
        : null,
    [compareTargetId, activity.id, allActivities]
  );

  const comparison = useMemo(() => {
    if (!compareTargetActivity) return null;
    return computeHeadToHeadComparison(activity, compareTargetActivity, distanceUnit);
  }, [activity, compareTargetActivity, distanceUnit]);

  const hrZoneRows = useMemo(() => {
    const raw = Array.isArray(activity.zoneSecs?.hr) ? activity.zoneSecs.hr.slice(0, 5) : [];
    if (!raw.some((s) => s > 0)) return [];
    const total = Math.max(1, raw.reduce((a, b) => a + b, 0));
    return raw.map((secs, i) => ({
      z: `Z${i + 1}`,
      mins: formatStopwatch(Math.round(secs)),
      pct: Math.round((secs / total) * 100),
      color: ZONE_COLORS[i] || '#0D9488',
    }));
  }, [activity.zoneSecs]);

  const lockIn = useMemo(
    () =>
      evaluateTomorrowLockIn({
        todayIso,
        plannedEvents,
        rpe,
        painFlag: painOpen,
        painArea,
        lifeStressFlag: false,
        legFeel,
      }),
    [todayIso, plannedEvents, rpe, painOpen, painArea, legFeel]
  );

  const activeGearList = useMemo(
    () =>
      gearItems.filter(
        (g) =>
          !g.retired &&
          (activity.sportCategory === 'Cycling' ? g.type === 'BIKE' : g.type === 'SHOE')
      ),
    [gearItems, activity.sportCategory]
  );

  const handleOpenActivityById = (actId: string) => {
    const found = allActivities.find((a) => a.id === actId);
    if (found && onSelectActivity) onSelectActivity(found);
  };

  const handleSaveReview = async () => {
    setIsSaving(true);
    const chosenGear = gearItems.find((g) => g.id === gearId);
    const linkedEv =
      linkedEventId && candidatePlannedEvent?.id === linkedEventId ? candidatePlannedEvent : null;
    try {
      onUpdateActivityQuickLog?.(
        activity.id,
        {
          rpe,
          feelRating: legFeel === 'FRESH' ? 'STRONG' : legFeel === 'HEAVY' ? 'HEAVY' : 'NORMAL',
          legFeel,
          painFlag: painOpen,
          ...(painOpen ? { painArea } : {}),
          ...(gearId ? { gearId, gearName: chosenGear?.name || activity.gearName } : {}),
          ...(linkedEv
            ? { linkedPlannedEventId: linkedEv.id, linkedPlannedEventName: linkedEv.name }
            : {}),
          ...(titleDraft.trim() && titleDraft.trim() !== activity.name
            ? { customTitle: titleDraft.trim() }
            : {}),
          ...(noteText.trim() ? { notes: noteText.trim() } : {}),
          reviewedAt: new Date().toISOString(),
          loggedAt: new Date().toISOString(),
        },
        { syncGear: Boolean(gearId) }
      );

      await onRecordSessionCheckIn?.(
        {
          date: activityDay,
          activityId: activity.id,
          workoutName: titleDraft.trim() || activity.name,
          rpe,
          painFlag: painOpen,
          ...(painOpen ? { painArea } : {}),
          ...(noteText.trim() ? { sorenessNote: noteText.trim() } : {}),
          legFeel,
          tomorrowLocked: true,
          ritualSlot: 'POST_SESSION',
        },
        lockIn.swapEvaluation.shouldSwap ? lockIn.swapEvaluation.replacementEventInput : null
      );

      const nextSummary = painOpen
        ? lockIn.swapEvaluation.shouldSwap && lockIn.swapEvaluation.replacementEventInput
          ? `Saved RPE ${rpe}/10 · ${painArea} flagged · Swapped tomorrow to low-impact recovery (${lockIn.swapEvaluation.replacementEventInput.name}).`
          : `Saved RPE ${rpe}/10 · ${painArea} flagged — tomorrow protected.`
        : `Saved RPE ${rpe}/10 (${legFeel.toLowerCase()} legs).`;
      setSavedSummaryMsg(nextSummary);
      if (collapsibleSpotlight) {
        setCollapsed(true);
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Collapsed 1-Line Spotlight Receipt (preserves data-testid="checkin-logged-summary" for E2E verification)
  if (collapsibleSpotlight && collapsed) {
    return (
      <div
        data-testid="today-post-session-card"
        className="rounded-xl border border-[#B6D9C4] dark:border-[#86EFAC]/30 bg-[#E7F3EC] dark:bg-[#1E4D36]/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="min-w-0 flex flex-wrap items-center gap-2">
          <span className="font-extrabold text-[#1E4D36] dark:text-[#86EFAC]">Reviewed ✓</span>
          <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">{titleDraft}</span>
          <span
            data-testid="checkin-logged-summary"
            className="font-mono text-ap-secondary dark:text-ap-chalk/90"
          >
            {savedSummaryMsg ||
              `RPE ${rpe}/10 · ${Math.round(activity.trainingLoad || 0)} TSS${painOpen ? ` · ${painArea}` : ''}`}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="review-studio-expand-btn"
            onClick={() => setCollapsed(false)}
            className="min-h-[36px] px-2.5 py-1 rounded-md border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
          >
            Deep Review
          </button>
          {compareCandidates.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setCollapsed(false);
                setComparePickerOpen(true);
                setCompareTargetId(compareCandidates[0].activity.id);
              }}
              className="min-h-[36px] px-2.5 py-1 rounded-md bg-[#B83A24] text-white font-bold cursor-pointer"
            >
              Compare
            </button>
          )}
        </div>
      </div>
    );
  }

  const elevStr =
    activity.elevationGainMeters > 0
      ? distanceUnit === 'mi'
        ? `+${Math.round(activity.elevationGainMeters * 3.28084)} ft`
        : `+${Math.round(activity.elevationGainMeters)} m`
      : null;

  const avgPaceOrSpeed =
    activity.sportCategory === 'Running' && activity.avgPaceSecsPerKm
      ? formatPace(activity.avgPaceSecsPerKm, distanceUnit)
      : activity.movingTimeSecs > 0 && activity.distanceMeters > 0
        ? distanceUnit === 'mi'
          ? `${((activity.distanceMeters / 1609.344) / (activity.movingTimeSecs / 3600)).toFixed(1)} mph`
          : `${((activity.distanceMeters / 1000) / (activity.movingTimeSecs / 3600)).toFixed(1)} km/h`
        : null;

  const renderLinearRpeCheckIn = () => (
    <div
      data-testid="athlete-session-checkin-card"
      className="rounded-xl ap-card-inset p-2.5 sm:p-3 space-y-2 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-extrabold text-ap-ink dark:text-ap-chalk">RPE</span>
        <span
          data-testid="post-session-rpe-readout"
          className="font-mono font-bold text-[#B83A24] dark:text-[#F07A65]"
        >
          RPE {rpe}/10 · {RPE_WORDS[rpe]}
        </span>
      </div>

      {/* Exact 1–10 Dot-on-a-Line Linear RPE Rail */}
      <div className="space-y-0.5">
        <div className="relative flex items-center h-[44px] sm:h-[36px]">
          <div className="absolute left-[5%] right-[5%] top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-stone-300/80 dark:bg-white/20" />
          <div
            className="absolute left-[5%] top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-[#B83A24] transition-all"
            style={{ width: `${((rpe - 1) / 9) * 90}%` }}
          />
          <div className="relative z-10 w-full grid grid-cols-10">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => {
              const active = v === rpe;
              const filled = v <= rpe;
              return (
                <button
                  key={v}
                  type="button"
                  data-testid={`checkin-rpe-${v}`}
                  aria-label={`RPE ${v} ${RPE_WORDS[v]}`}
                  aria-pressed={active}
                  onClick={() => setRpe(v)}
                  className="flex items-center justify-center min-h-[44px] sm:min-h-[36px] cursor-pointer group"
                >
                  <span
                    className={`rounded-full transition-all flex items-center justify-center font-mono font-extrabold ${
                      active
                        ? 'w-6 h-6 text-xs bg-[#D8FF2A] text-[#121413] border-2 border-[#121413]'
                        : filled
                          ? 'w-3 h-3 bg-[#B83A24] border-2 border-[#B83A24] group-hover:scale-125'
                          : 'w-3 h-3 bg-white dark:bg-ap-carbon border-2 border-stone-400/70 dark:border-white/30 group-hover:scale-125'
                    }`}
                  >
                    {active ? v : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex justify-between text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark px-[3%]">
          <span>1 Easy</span>
          <span>5 Mod</span>
          <span>10 Max</span>
        </div>
      </div>

      {/* Compact Secondary Row: Legs + +Pain (>=44px mobile) + +Note + Gear + Tomorrow Lock + Save */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg p-0.5 bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)]">
            {(['FRESH', 'NORMAL', 'HEAVY'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={legFeel === opt}
                onClick={() => setLegFeel(opt)}
                className={`min-h-[36px] sm:min-h-[30px] px-2.5 py-0.5 rounded-md font-semibold capitalize cursor-pointer ${
                  legFeel === opt
                    ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                {opt.toLowerCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="checkin-toggle-pain"
            aria-pressed={painOpen}
            onClick={() => setPainOpen((p) => !p)}
            className={`min-h-[44px] sm:min-h-[32px] px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
              painOpen
                ? 'bg-[#FDF0ED] dark:bg-[#B83A24]/20 border-[#E8B4AA] text-[#8F2A18] dark:text-[#F07A65]'
                : 'bg-white dark:bg-ap-carbon border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk'
            }`}
          >
            {painOpen ? `Pain: ${painArea}` : '+ Pain'}
          </button>

          <button
            type="button"
            onClick={() => setNoteOpen((p) => !p)}
            className="min-h-[36px] sm:min-h-[32px] px-2.5 py-1 rounded-lg border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
          >
            {noteOpen ? 'Note ▴' : '+ Note'}
          </button>

          {!schoolMode && activeGearList.length > 0 && (
            <select
              data-testid="inspector-quicklog-gear-select"
              value={gearId}
              aria-label="Shoes or Bike Gear"
              onChange={(e) => setGearId(e.target.value)}
              className="min-h-[36px] sm:min-h-[32px] max-w-[140px] px-2 py-0.5 rounded-lg border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon text-[11px] font-semibold text-ap-ink dark:text-ap-chalk"
            >
              <option value="">Gear…</option>
              {activeGearList.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {schoolMode && (
            <span className="font-mono text-[10px] text-ap-muted dark:text-ap-muted-dark">
              Guardian CC
            </span>
          )}
          <button
            type="button"
            data-testid={painOpen ? 'checkin-submit-pain-swap' : 'checkin-submit-clear'}
            disabled={isSaving}
            onClick={() => void handleSaveReview()}
            className="min-h-[44px] sm:min-h-[36px] px-4 py-1.5 rounded-lg bg-[#B83A24] hover:bg-[#9E2E1A] text-white font-extrabold cursor-pointer disabled:opacity-60"
          >
            {isSaving ? 'Saving…' : schoolMode ? 'Save & Share' : 'Save'}
          </button>
        </div>
      </div>

      {painOpen && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {PAIN_AREAS.map((area) => (
            <button
              key={area.id}
              type="button"
              data-testid={`checkin-pain-${area.id}`}
              onClick={() => setPainArea(area.id)}
              className={`min-h-[34px] px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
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

      {noteOpen && (
        <input
          type="text"
          value={noteText}
          maxLength={200}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder={schoolMode ? 'Note for coach (Guardian CC active)…' : 'Session note…'}
          aria-label="Session note"
          className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)] text-xs text-ap-ink dark:text-ap-chalk"
        />
      )}

      {/* Tomorrow Impact Preview & Saved Feedback */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--ap-card-border)] text-[11px]">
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

        {savedSummaryMsg && (
          <span
            data-testid="checkin-logged-summary"
            className="font-mono font-bold text-[#1E4D36] dark:text-[#86EFAC]"
          >
            {savedSummaryMsg}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div
      data-testid="today-post-session-card"
      className="rounded-xl liquid-glass-subtle p-3 sm:p-4 space-y-3"
    >
      {/* HEADER SPLIT: Title + Ticker + Notables (Left) | Compact Linear RPE Check-In (Right Desktop) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-7 space-y-2 min-w-0">
          <div className="space-y-1.5">
            <div className="min-w-0">
              <input
                type="text"
                value={titleDraft}
                aria-label="Workout title"
                onChange={(e) => setTitleDraft(e.target.value)}
                className="w-full bg-transparent border-b border-transparent focus:border-[#B83A24] outline-none font-extrabold text-lg sm:text-xl text-ap-ink dark:text-ap-chalk tracking-tight leading-tight"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                {(activity.startDateLocal || '').slice(0, 16).replace('T', ' · ')}
                {activity.deviceName ? ` · ${activity.deviceName}` : ''}
                {activity.subType ? ` · ${activity.subType}` : ''}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {compareCandidates.length > 0 && (
                <button
                  type="button"
                  data-testid="review-compare-toggle-btn"
                  onClick={() => {
                    if (comparePickerOpen) {
                      setComparePickerOpen(false);
                      setCompareTargetId(null);
                    } else {
                      setComparePickerOpen(true);
                      if (!compareTargetId) {
                        setCompareTargetId(compareCandidates[0].activity.id);
                      }
                    }
                  }}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    comparePickerOpen
                      ? 'bg-[#B83A24] border-[#B83A24] text-white'
                      : 'bg-white dark:bg-ap-carbon border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk'
                  }`}
                >
                  <ArrowsLeftRight className="w-3.5 h-3.5" />
                  <span>{comparePickerOpen ? 'Exit Compare' : 'Compare'}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="post-session-share-card-btn"
                onClick={() => onOpenShareModal?.(activity, rpe)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon text-xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1 cursor-pointer"
              >
                <ShareNetwork className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>

              {onOpenFullTelemetryLab && (
                <button
                  type="button"
                  onClick={() => onOpenFullTelemetryLab(activity)}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
                >
                  1Hz Lab →
                </button>
              )}
              </div>
            </div>
          </div>

          {/* 1-Line Dense Telemetry Ticker (Zero Boxed Summary Waste; TSS Load, No Performance Index) */}
          <div className="rounded-lg ap-card-inset px-2.5 py-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 font-mono tabular-nums text-xs text-ap-ink dark:text-ap-chalk">
            {activity.distanceMeters > 50 && (
              <strong>{formatDistance(activity.distanceMeters, distanceUnit, 2)}</strong>
            )}
            <strong>{formatStopwatch(activity.movingTimeSecs)}</strong>
            {avgPaceOrSpeed && <strong>{avgPaceOrSpeed}</strong>}
            {activity.gapPaceSecsPerKm && (
              <span className="text-ap-muted dark:text-ap-muted-dark">
                GAP {formatPace(activity.gapPaceSecsPerKm, distanceUnit)}
              </span>
            )}
            {elevStr && <strong>{elevStr}</strong>}
            {!safeSportHideWeight && activity.avgPower && (
              <strong>
                {Math.round(activity.avgPower)} W
                {activity.normalizedPower ? ` (${Math.round(activity.normalizedPower)} NP)` : ''}
              </strong>
            )}
            {activity.avgHr > 0 && (
              <strong>
                {Math.round(activity.avgHr)} bpm
                {activity.maxHr > 0 ? ` / ${Math.round(activity.maxHr)} max` : ''}
              </strong>
            )}
            {activity.trainingLoad > 0 && <strong>{Math.round(activity.trainingLoad)} TSS</strong>}
            {activity.calories && activity.calories > 0 && activity.distanceMeters < 100 && (
              <span>{Math.round(activity.calories)} kcal</span>
            )}
            {activity.avgCadence && activity.avgCadence > 0 && (
              <span className="text-ap-muted dark:text-ap-muted-dark">
                {Math.round(activity.avgCadence)} {activity.sportCategory === 'Cycling' ? 'rpm' : 'spm'}
              </span>
            )}
          </div>

          {/* Top 4 High-Signal Clickable Notables */}
          {notables.length > 0 && (
            <div className="flex flex-wrap gap-1.5" data-testid="review-notables-row">
              {notables.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (n.targetActivityId) {
                      setComparePickerOpen(true);
                      setCompareTargetId(n.targetActivityId);
                    }
                  }}
                  className={`px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-bold ${
                    n.prime
                      ? 'ap-status-prime'
                      : 'bg-white dark:bg-ap-carbon border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk'
                  } ${n.targetActivityId ? 'cursor-pointer hover:underline' : 'cursor-default'}`}
                >
                  {n.prime ? '★ ' : ''}
                  {n.label}
                </button>
              ))}
            </div>
          )}

          {/* Optional Plan Linking Bar (Only when a scheduled event exists on that date) */}
          {candidatePlannedEvent && !planPromptDismissed && (
            <div
              data-testid="optional-plan-link-bar"
              className={`rounded-lg px-2.5 py-1.5 border flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                linkedEventId === candidatePlannedEvent.id
                  ? 'ap-status-prime'
                  : 'ap-card-inset text-ap-secondary dark:text-ap-chalk/90'
              }`}
            >
              {linkedEventId === candidatePlannedEvent.id ? (
                <>
                  <span>
                    Linked: <strong>{candidatePlannedEvent.name}</strong> ·{' '}
                    <span className="font-mono tabular-nums">
                      {Math.round(activity.movingTimeSecs / 60)}m vs{' '}
                      {Math.round(candidatePlannedEvent.plannedDurationSecs / 60)}m ·{' '}
                      {Math.round(activity.trainingLoad)} vs {candidatePlannedEvent.plannedLoad} TSS
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setLinkedEventId(null)}
                    className="px-2 py-0.5 rounded border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-bold cursor-pointer"
                  >
                    Unlink
                  </button>
                </>
              ) : (
                <>
                  <span>
                    {schoolMode ? 'Team workout' : 'Calendar'}:{' '}
                    <strong>{candidatePlannedEvent.name}</strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="link-planned-workout-btn"
                      onClick={() => setLinkedEventId(candidatePlannedEvent.id)}
                      className="px-2 py-0.5 rounded bg-[#1E4D36] text-white font-bold cursor-pointer"
                    >
                      Link workout
                    </button>
                    <button
                      type="button"
                      onClick={() => setPlanPromptDismissed(true)}
                      className="px-2 py-0.5 rounded border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-semibold cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* School Clean-Room Strava Notice (Quiet & Transparent) */}
          {schoolMode && (
            <div className="text-[10.5px] font-mono text-ap-muted dark:text-ap-muted-dark">
              {isStravaOrigin
                ? 'Strava telemetry stays private to you · Your RPE, feel & notes sync cleanly to Coach.'
                : 'Watch splits, RPE & pain flags sync to Coach · Weight/W-kg hidden (U18 SafeSport).'}
            </div>
          )}
        </div>

        {/* Desktop Layout B Top-Right Subjective Check-In (mounted conditionally so testids never duplicate) */}
        {!isCompactLayout && <div className="lg:col-span-5">{renderLinearRpeCheckIn()}</div>}
      </div>

      {/* Inline Overlay Head-to-Head Compare Bar */}
      {comparePickerOpen && compareCandidates.length > 0 && (
        <div
          data-testid="inline-compare-selector-bar"
          className="rounded-xl border border-[#B83A24]/40 bg-[#FDF0ED]/60 dark:bg-[#B83A24]/10 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-extrabold text-ap-ink dark:text-ap-chalk">Compare vs:</span>
            {compareCandidates.slice(0, 3).map((cand) => {
              const active = compareTargetId === cand.activity.id;
              return (
                <button
                  key={cand.activity.id}
                  type="button"
                  onClick={() => setCompareTargetId(cand.activity.id)}
                  className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
                    active
                      ? 'bg-[#B83A24] border-[#B83A24] text-white'
                      : 'bg-white dark:bg-ap-carbon border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk'
                  }`}
                >
                  {cand.badge}: {cand.activity.name} ({cand.activity.startDateLocal.slice(0, 10)})
                </button>
              );
            })}
            <select
              value={compareTargetId || ''}
              aria-label="Choose comparison activity"
              onChange={(e) => setCompareTargetId(e.target.value || null)}
              className="px-2 py-1 rounded-md border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-mono text-xs text-ap-ink dark:text-ap-chalk max-w-[230px]"
            >
              <option value="">All same-sport activities…</option>
              {compareCandidates.map((c) => (
                <option key={c.activity.id} value={c.activity.id}>
                  {c.activity.startDateLocal.slice(0, 10)} · {c.activity.name} (
                  {formatDistance(c.activity.distanceMeters, distanceUnit, 1)})
                </option>
              ))}
            </select>
          </div>

          {comparison && (
            <div className="font-mono tabular-nums text-[11px] font-bold flex flex-wrap gap-2">
              {comparison.summary.paceDeltaSecsPerKm != null && (
                <span
                  className={
                    comparison.summary.paceDeltaSecsPerKm <= 0
                      ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                      : 'text-[#B83A24] dark:text-[#F07A65]'
                  }
                >
                  Pace {comparison.summary.paceDeltaSecsPerKm <= 0 ? '' : '+'}
                  {comparison.summary.paceDeltaSecsPerKm}s/km
                </span>
              )}
              {comparison.summary.elevDeltaMeters !== 0 && (
                <span className="text-ap-ink dark:text-ap-chalk">
                  Elev {comparison.summary.elevDeltaMeters > 0 ? '+' : ''}
                  {distanceUnit === 'mi'
                    ? `${Math.round(comparison.summary.elevDeltaMeters * 3.28084)} ft`
                    : `${comparison.summary.elevDeltaMeters} m`}
                </span>
              )}
              {comparison.summary.hrDeltaBpm != null && (
                <span className="text-ap-muted dark:text-ap-muted-dark">
                  HR {comparison.summary.hrDeltaBpm > 0 ? '+' : ''}
                  {comparison.summary.hrDeltaBpm} bpm
                </span>
              )}
              {comparison.summary.loadDeltaTss !== 0 && (
                <span className="text-ap-muted dark:text-ap-muted-dark">
                  Load {comparison.summary.loadDeltaTss > 0 ? '+' : ''}
                  {comparison.summary.loadDeltaTss} TSS
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* HIGH-DENSITY TELEMETRY BODY (Desktop 7/5 Grid, Mobile Stream-First + Subtabs) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-7 space-y-2.5 min-w-0">
          <ActivityStreamCanvas
            activity={activity}
            distanceUnit={distanceUnit}
            dualTrack={!isCompactLayout}
            comparison={comparison}
            selectedSplit={selectedSplit}
            highlightWindowFrac={highlightWindowFrac}
            scrubFrac={scrubFrac}
            onScrubFracChange={setScrubFrac}
            safeSportHideWeight={safeSportHideWeight}
            isLoadingStreams={isLoadingStreams}
          />

          {/* Compact 5-Zone HR Strip + Physiology Notes */}
          {hrZoneRows.length > 0 && (
            <div className="rounded-xl ap-card-inset px-3 py-2 space-y-1.5">
              <div className="h-2 rounded-full overflow-hidden flex gap-0.5 bg-stone-200 dark:bg-[#0D0F0E]">
                {hrZoneRows.map((z) => (
                  <div
                    key={z.z}
                    style={{ width: `${Math.max(2, z.pct)}%`, backgroundColor: z.color }}
                    title={`${z.z}: ${z.mins} (${z.pct}%)`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-ap-secondary dark:text-ap-chalk/85">
                <div className="flex flex-wrap gap-2.5">
                  {hrZoneRows.map((z) => (
                    <span key={z.z} className="inline-flex items-center gap-1">
                      <span
                        className="w-2 h-2 rounded-xs"
                        style={{ backgroundColor: z.color }}
                      />
                      {z.z} {z.mins} ({z.pct}%)
                    </span>
                  ))}
                </div>
                <span className="text-ap-muted dark:text-ap-muted-dark">
                  EF {activity.efficiencyFactor ? activity.efficiencyFactor.toFixed(2) : '—'} · Drift{' '}
                  {typeof activity.aerobicDecouplingPct === 'number'
                    ? `${activity.aerobicDecouplingPct.toFixed(1)}%`
                    : '—'}
                </span>
              </div>
            </div>
          )}

          {/* Expandable Split Map Drawer on Desktop/Mobile */}
          {mapExpanded && hasGpsRoute && (
            <Suspense fallback={null}>
              <ExpandedSplitMapDrawer
                activity={activity}
                splits={splits}
                distanceUnit={distanceUnit}
                comparison={comparison}
                scrubFrac={scrubFrac}
                onScrubFracChange={setScrubFrac}
                selectedSplitIdx={selectedSplitIdx}
                onSelectSplit={(sp) => {
                  setSelectedSplitIdx(sp ? sp.index : null);
                  setHighlightWindowFrac(sp ? [sp.startFrac, sp.endFrac] : null);
                }}
                onClose={() => setMapExpanded(false)}
              />
            </Suspense>
          )}
        </div>

        {/* Right Stage (Desktop) + Sub-Tab Controlled (Mobile Layout A) */}
        <div className="lg:col-span-5 space-y-2.5 min-w-0">
          {isCompactLayout && (
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg ap-card-inset text-xs font-bold">
              <button
                type="button"
                data-testid="review-mobile-tab-splits"
                onClick={() => setMobilePanel('SPLITS')}
                className={`min-h-[36px] rounded-md cursor-pointer ${
                  mobilePanel === 'SPLITS'
                    ? 'bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk shadow-xs'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                Splits ({splits.length})
              </button>
              <button
                type="button"
                data-testid="review-mobile-tab-context"
                onClick={() => setMobilePanel('CONTEXT')}
                className={`min-h-[36px] rounded-md cursor-pointer ${
                  mobilePanel === 'CONTEXT'
                    ? 'bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk shadow-xs'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                90d &amp; Segs
              </button>
              <button
                type="button"
                data-testid="review-mobile-tab-map"
                disabled={!hasGpsRoute}
                onClick={() => {
                  setMobilePanel('MAP');
                  if (hasGpsRoute) setMapExpanded(true);
                }}
                className={`min-h-[36px] rounded-md cursor-pointer disabled:opacity-45 ${
                  mobilePanel === 'MAP'
                    ? 'bg-white dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk shadow-xs'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                {hasGpsRoute ? 'Split Map' : 'No GPS'}
              </button>
            </div>
          )}

          {(!isCompactLayout || mobilePanel === 'SPLITS') && (
            <DivergingSplitsPanel
              activity={activity}
              splits={splits}
              distanceUnit={distanceUnit}
              selectedSplitIdx={selectedSplitIdx}
              onSelectSplit={(sp) => {
                setSelectedSplitIdx(sp ? sp.index : null);
                setHighlightWindowFrac(sp ? [sp.startFrac, sp.endFrac] : null);
              }}
              comparison={comparison}
            />
          )}

          {!isCompactLayout && hasGpsRoute && !mapExpanded && (
            <button
              type="button"
              data-testid="expand-split-map-btn"
              onClick={() => setMapExpanded(true)}
              className="flex w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#121413] text-[#D8FF2A] border border-white/15 items-center justify-between font-mono text-xs font-bold cursor-pointer hover:bg-[#1A1D1B]"
            >
              <span className="inline-flex items-center gap-1.5 text-[#F6F3EC]">
                <MapPin className="w-3.5 h-3.5 text-[#D8FF2A]" />
                Interactive Split Map (Pace / Power / HR / Grade)
              </span>
              <span>Expand Map ↗</span>
            </button>
          )}

          {(!isCompactLayout || mobilePanel === 'CONTEXT') && (
            <InlineSegmentsAndContextPanel
              activity={activity}
              allActivities={allActivities}
              context90d={context90d}
              distanceUnit={distanceUnit}
              onOpenActivityById={handleOpenActivityById}
              onCompareWithActivityId={(actId) => {
                setComparePickerOpen(true);
                setCompareTargetId(actId);
              }}
              onSelectSegmentWindow={(sSec, eSec) => {
                const dur = Math.max(1, activity.movingTimeSecs || 1);
                setHighlightWindowFrac([
                  Math.max(0, Math.min(1, sSec / dur)),
                  Math.max(0, Math.min(1, eSec / dur)),
                ]);
              }}
            />
          )}
        </div>
      </div>

      {/* Mobile Layout A Check-In Dock */}
      {isCompactLayout && <div>{renderLinearRpeCheckIn()}</div>}
    </div>
  );
};
