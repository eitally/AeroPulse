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
  computeSessionPacingAndPeaks,
  computeWorkoutNotables,
  findBestCompareCandidates,
  type ComputedActivitySplit,
} from '../../physiology/workoutReviewAndProgressEngine';
import { computeCareerNotablesAndEchoes } from '../../physiology/retrospectiveEngine';
import { formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { ActivityStreamCanvas } from './ActivityStreamCanvas';
import { DivergingSplitsPanel } from './DivergingSplitsPanel';
import { InlineSegmentsAndContextPanel } from './InlineSegmentsAndContextPanel';
import { ScrollableComparisonTimeline } from './ScrollableComparisonTimeline';

const ExpandedSplitMapDrawer = lazyWithRetry(
  () => import('./ExpandedSplitMapDrawer').then((m) => ({ default: m.ExpandedSplitMapDrawer })),
  { chunkKey: 'ExpandedSplitMapDrawer', restoreTab: 'fitness' }
);
const NinetyDayPeakBlueprintDrawer = lazyWithRetry(
  () =>
    import('../trends/NinetyDayPeakBlueprintDrawer').then((m) => ({
      default: m.NinetyDayPeakBlueprintDrawer,
    })),
  { chunkKey: 'NinetyDayPeakBlueprintDrawer', restoreTab: 'fitness' }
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

const ZONE_COLORS = ['#8E99A8', '#2563EB', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6'];

function buildZoneDistRows(
  activity: UnifiedActivity,
  tab: 'HR' | 'PACE' | 'POWER'
): Array<{ z: string; mins: string; pct: number; color: string }> {
  const raw =
    tab === 'POWER'
      ? Array.isArray(activity.zoneSecs?.power)
        ? activity.zoneSecs.power.slice(0, 6)
        : []
      : tab === 'PACE'
        ? Array.isArray(activity.zoneSecs?.pace)
          ? activity.zoneSecs.pace.slice(0, 5)
          : []
        : Array.isArray(activity.zoneSecs?.hr)
          ? activity.zoneSecs.hr.slice(0, 5)
          : [];
  if (!raw.some((s) => s > 0)) return [];
  const total = Math.max(1, raw.reduce((a, b) => a + b, 0));
  return raw.map((secs, i) => ({
    z: `Z${i + 1}`,
    mins: formatStopwatch(Math.round(secs)),
    pct: Math.round((secs / total) * 100),
    color: ZONE_COLORS[i] || '#0D9488',
  }));
}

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
  autoOpenCompare?: boolean;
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
  athleteProfile = null,
  gearItems = [],
  distanceUnit,
  sessionCheckIns = [],
  schoolMode = false,
  safeSportHideWeight = false,
  collapsibleSpotlight = false,
  initialCompareActivityId = null,
  autoOpenCompare = false,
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

  // Lazy stream hydration for Run A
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

  // Prev/Next chronological archive navigation
  const { prevActivity, nextActivity } = useMemo(() => {
    const sorted = [...allActivities].sort((a, b) =>
      (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
    );
    const idx = sorted.findIndex((a) => a.id === activity.id);
    return {
      nextActivity: idx > 0 ? sorted[idx - 1] : null,
      prevActivity: idx >= 0 && idx < sorted.length - 1 ? sorted[idx + 1] : null,
    };
  }, [allActivities, activity.id]);

  // Title & subjective check-in state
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
  const [gearId, setGearId] = useState<string>(
    () => activity.quickLog?.gearId || activity.gearId || ''
  );

  // Interactive Analysis States
  const [selectedSplitIdx, setSelectedSplitIdx] = useState<number | null>(null);
  const [hoverWindowFrac, setHoverWindowFrac] = useState<[number, number] | null>(null);
  const [zoomFracRange, setZoomFracRange] = useState<[number, number] | null>(null);
  const [scrubFrac, setScrubFrac] = useState<number | null>(null);
  const [pinnedFrac, setPinnedFrac] = useState<number | null>(null);
  const [mapExpanded, setMapExpanded] = useState<boolean>(false);
  const [mobilePanel, setMobilePanel] = useState<'SPLITS' | 'CONTEXT' | 'MAP'>('SPLITS');
  const [zoneTab, setZoneTab] = useState<'HR' | 'PACE' | 'POWER'>('HR');
  const [activePeakSecs, setActivePeakSecs] = useState<number | null>(null);

  useEffect(() => {
    setTitleDraft(activity.quickLog?.customTitle || activity.name);
    setRpe(activity.quickLog?.rpe || existingDayCheckIn?.rpe || 6);
    const nextLegs = activity.quickLog?.legFeel || existingDayCheckIn?.legFeel;
    setLegFeel(nextLegs === 'FRESH' || nextLegs === 'HEAVY' ? nextLegs : 'NORMAL');
    setPainOpen(Boolean(activity.quickLog?.painFlag || existingDayCheckIn?.painFlag));
    setPainArea(activity.quickLog?.painArea || existingDayCheckIn?.painArea || 'SHIN');
    setNoteText(activity.quickLog?.notes || existingDayCheckIn?.sorenessNote || '');
    setGearId(activity.quickLog?.gearId || activity.gearId || '');
    // Reset visual zoom/scrub states cleanly when switching sessions
    setSelectedSplitIdx(null);
    setHoverWindowFrac(null);
    setZoomFracRange(null);
    setScrubFrac(null);
    setPinnedFrac(null);
    setActivePeakSecs(null);
  }, [activity.id]);

  // Optional Plan Linking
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

  // Inline Overlay Head-to-Head Compare State
  const compareCandidates = useMemo(
    () => findBestCompareCandidates(activity, allActivities),
    [activity, allActivities]
  );

  const [comparePickerOpen, setComparePickerOpen] = useState<boolean>(
    () => Boolean(initialCompareActivityId || autoOpenCompare)
  );
  const [compareTargetId, setCompareTargetId] = useState<string | null>(
    () => initialCompareActivityId || (autoOpenCompare ? compareCandidates[0]?.activity.id ?? null : null)
  );

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('thresh_pending_compare_pair');
      if (raw) {
        const parsed = JSON.parse(raw) as { primaryId?: string; compareId?: string };
        if (parsed.primaryId === activity.id) {
          sessionStorage.removeItem('thresh_pending_compare_pair');
          setComparePickerOpen(true);
          if (parsed.compareId && parsed.compareId !== activity.id) {
            setCompareTargetId(parsed.compareId);
          } else if (compareCandidates.length > 0) {
            setCompareTargetId(compareCandidates[0].activity.id);
          }
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    if (initialCompareActivityId && initialCompareActivityId !== activity.id) {
      setCompareTargetId(initialCompareActivityId);
      setComparePickerOpen(true);
    } else if (autoOpenCompare && compareCandidates.length > 0) {
      setComparePickerOpen(true);
      setCompareTargetId((prev) =>
        prev && prev !== activity.id ? prev : compareCandidates[0].activity.id
      );
    } else if (comparePickerOpen && compareTargetId === activity.id) {
      setCompareTargetId(compareCandidates[0]?.activity.id ?? null);
    }
  }, [initialCompareActivityId, autoOpenCompare, activity.id, comparePickerOpen, compareTargetId, compareCandidates]);

  const compareTargetActivity = useMemo(
    () =>
      compareTargetId && compareTargetId !== activity.id
        ? allActivities.find((a) => a.id === compareTargetId) || null
        : null,
    [compareTargetId, activity.id, allActivities]
  );

  // Lazy stream hydration for Baseline Run B when selected for comparison
  useEffect(() => {
    if (!compareTargetActivity || !onLoadActivityStreams) return;
    const hasBStreams = Boolean(
      compareTargetActivity.streams?.time && compareTargetActivity.streams.time.length >= 6
    );
    if (!hasBStreams) {
      Promise.resolve(onLoadActivityStreams(compareTargetActivity)).catch(() => undefined);
    }
  }, [compareTargetActivity?.id]);

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedSummaryMsg, setSavedSummaryMsg] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [blueprintOpen, setBlueprintOpen] = useState<boolean>(false);

  // Derived Analytics
  const splits = useMemo(
    () => computeActivitySplits(activity, distanceUnit),
    [activity, distanceUnit]
  );

  const pacingSummary = useMemo(
    () => computeSessionPacingAndPeaks(activity, distanceUnit, athleteProfile || undefined),
    [activity, distanceUnit, athleteProfile]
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

  const careerNotables = useMemo(
    () =>
      computeCareerNotablesAndEchoes(allActivities, {
        distanceUnit,
        targetActivityId: activity.id,
      }).notables,
    [allActivities, distanceUnit, activity.id]
  );

  const context90d = useMemo(
    () => computePrior90DayContext(activity, allActivities),
    [activity, allActivities]
  );

  const comparison = useMemo(() => {
    if (!compareTargetActivity) return null;
    return computeHeadToHeadComparison(activity, compareTargetActivity, distanceUnit);
  }, [activity, compareTargetActivity, distanceUnit]);

  const availableZoneTabs = useMemo<Array<'HR' | 'PACE' | 'POWER'>>(() => {
    const out: Array<'HR' | 'PACE' | 'POWER'> = [];
    if (Array.isArray(activity.zoneSecs?.hr) && activity.zoneSecs.hr.some((s) => s > 0)) {
      out.push('HR');
    }
    if (Array.isArray(activity.zoneSecs?.pace) && activity.zoneSecs.pace.some((s) => s > 0)) {
      out.push('PACE');
    }
    if (
      !safeSportHideWeight &&
      Array.isArray(activity.zoneSecs?.power) &&
      activity.zoneSecs.power.some((s) => s > 0)
    ) {
      out.push('POWER');
    }
    return out;
  }, [activity.zoneSecs, safeSportHideWeight]);

  const effectiveZoneTab = availableZoneTabs.includes(zoneTab)
    ? zoneTab
    : availableZoneTabs[0] || 'HR';

  const zoneRows = useMemo(
    () => buildZoneDistRows(activity, effectiveZoneTab),
    [activity, effectiveZoneTab]
  );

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

  const handleSelectSplit = (sp: ComputedActivitySplit | null) => {
    setSelectedSplitIdx(sp ? sp.index : null);
    setActivePeakSecs(null);
    if (sp) {
      setHoverWindowFrac([sp.startFrac, sp.endFrac]);
      setZoomFracRange([Math.max(0, sp.startFrac - 0.015), Math.min(1, sp.endFrac + 0.015)]);
    } else {
      setHoverWindowFrac(null);
      setZoomFracRange(null);
    }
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

  if (collapsibleSpotlight && collapsed) {
    return (
      <div
        data-testid="today-post-session-card"
        className="mr-telemetry-sheet border border-[#1E4D36]/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="min-w-0 flex flex-wrap items-center gap-2">
          <span className="font-extrabold ap-ink-emerald">Reviewed ✓</span>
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
            className="min-h-[36px] px-2.5 py-1 rounded border border-[var(--ap-card-border)] font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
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
              className="min-h-[36px] px-2.5 py-1 rounded bg-[#B83A24] text-white font-bold cursor-pointer"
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

  return (
    <div
      data-testid="today-post-session-card"
      className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-3 sm:p-4 space-y-3"
    >
      {/* 1. ANALYTICS HEADER: Editable Title, Timestamp, Prev/Next Session Switcher, Actions */}
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[var(--ap-card-border)]">
        <div className="min-w-0 flex-1 space-y-1">
          <input
            type="text"
            value={titleDraft}
            aria-label="Workout title"
            onChange={(e) => setTitleDraft(e.target.value)}
            className="w-full bg-transparent border-b border-transparent focus:border-[#B83A24] outline-none font-sans font-bold text-xl sm:text-2xl text-ap-ink dark:text-ap-chalk tracking-[-0.02em] leading-tight"
          />
          <div className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark flex flex-wrap items-center gap-x-2">
            <span className="whitespace-nowrap">
              {(activity.startDateLocal || '').slice(0, 16).replace('T', ' · ')}
            </span>
            {(activity.deviceName || activity.subType) && (
              <span className="whitespace-nowrap">
                {[activity.deviceName, activity.subType].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
        </div>

        <div className="w-full sm:w-auto min-w-0 flex flex-wrap items-center gap-1.5">
          {onSelectActivity && (prevActivity || nextActivity) && (
            <div className="mr-detent-bank text-xs font-mono">
              <button
                type="button"
                disabled={!prevActivity}
                aria-label="Previous workout"
                onClick={() => prevActivity && onSelectActivity(prevActivity)}
                className={`mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 ${
                  prevActivity ? 'cursor-pointer' : 'opacity-35 cursor-not-allowed'
                }`}
              >
                ‹ Prev
              </button>
              <button
                type="button"
                disabled={!nextActivity}
                aria-label="Next workout"
                onClick={() => nextActivity && onSelectActivity(nextActivity)}
                className={`mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 ${
                  nextActivity ? 'cursor-pointer' : 'opacity-35 cursor-not-allowed'
                }`}
              >
                Next ›
              </button>
            </div>
          )}

          {(compareCandidates.length > 0 || onOpenFullTelemetryLab) && (
            <div className="mr-detent-bank inline-flex text-xs font-mono">
              {compareCandidates.length > 0 && (
                <button
                  type="button"
                  data-testid="review-compare-toggle-btn"
                  aria-pressed={comparePickerOpen}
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
                  className={`mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 inline-flex items-center gap-1.5 cursor-pointer ${
                    comparePickerOpen ? '!bg-[#B83A24] !text-white' : ''
                  }`}
                >
                  <ArrowsLeftRight className="w-3.5 h-3.5" />
                  <span>{comparePickerOpen ? 'Exit Compare' : 'Compare'}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="review-studio-tag-race-btn"
                onClick={() => {
                  const prev = activity.quickLog || {
                    rpe,
                    feelRating: legFeel === 'FRESH' ? ('STRONG' as const) : ('NORMAL' as const),
                    loggedAt: new Date().toISOString(),
                  };
                  onUpdateActivityQuickLog?.(activity.id, {
                    ...prev,
                    isRace: !prev.isRace,
                    raceEventName: prev.raceEventName || activity.name,
                    loggedAt: new Date().toISOString(),
                  });
                }}
                className={`mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 inline-flex items-center gap-1 cursor-pointer ${
                  activity.quickLog?.isRace ? '!bg-[#1E4D36] !text-white' : ''
                }`}
              >
                <span>{activity.quickLog?.isRace ? 'Race ✓' : 'Tag Race'}</span>
              </button>

              <button
                type="button"
                data-testid="post-session-share-card-btn"
                onClick={() => onOpenShareModal?.(activity, rpe)}
                className="mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 inline-flex items-center gap-1 cursor-pointer"
              >
                <ShareNetwork className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>

              {onOpenFullTelemetryLab && (
                <button
                  type="button"
                  onClick={() => onOpenFullTelemetryLab(activity)}
                  className="mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 cursor-pointer"
                >
                  1Hz Lab →
                </button>
              )}
              {allActivities.length >= 5 && (
                <button
                  type="button"
                  data-testid="review-90d-blueprint-btn"
                  onClick={() => setBlueprintOpen(true)}
                  className="mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 cursor-pointer"
                >
                  90d Blueprint
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2. HAIRLINE-RULED KPI STRIP (Top Fold High-Density Telemetry) */}
      <div className="mr-hairline-kpi-strip grid grid-cols-3 sm:grid-cols-6 font-mono tabular-nums text-xs">
        <div className="mr-hairline-kpi-cell px-2.5 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            {activity.distanceMeters > 50 ? 'Distance' : 'Type'}
          </div>
          <div className="font-sans font-extrabold text-xl sm:text-2xl leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {activity.distanceMeters > 50
              ? formatDistance(activity.distanceMeters, distanceUnit, 2)
              : activity.subType || activity.sportCategory}
          </div>
        </div>
        <div className="mr-hairline-kpi-cell px-2.5 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">Time</div>
          <div className="font-sans font-extrabold text-xl sm:text-2xl leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {formatStopwatch(activity.movingTimeSecs)}
          </div>
        </div>
        <div className="mr-hairline-kpi-cell px-2.5 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            {avgPaceOrSpeed ? (activity.sportCategory === 'Cycling' ? 'Speed' : 'Pace / GAP') : 'Calories'}
          </div>
          <div className="font-sans font-extrabold text-xl sm:text-2xl leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {avgPaceOrSpeed || (activity.calories ? `${Math.round(activity.calories)} kcal` : '—')}
          </div>
          {activity.gapPaceSecsPerKm && (
            <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark whitespace-nowrap">
              GAP {formatPace(activity.gapPaceSecsPerKm, distanceUnit)}
            </div>
          )}
        </div>
        <div className="mr-hairline-kpi-cell px-2.5 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            {elevStr ? 'Elev / Cad' : 'Avg Cadence'}
          </div>
          <div className="font-sans font-extrabold text-xl sm:text-2xl leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {elevStr || '—'}
          </div>
          {activity.avgCadence && activity.avgCadence > 0 && (
            <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark whitespace-nowrap">
              {Math.round(activity.avgCadence)}{' '}
              {activity.sportCategory === 'Cycling' ? 'rpm' : 'spm'}
            </div>
          )}
        </div>
        <div className="mr-hairline-kpi-cell px-2.5 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            HR / Power
          </div>
          <div className="font-sans font-extrabold text-xl sm:text-2xl leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {activity.avgHr > 0
              ? `${Math.round(activity.avgHr)}/${activity.maxHr > 0 ? Math.round(activity.maxHr) : '—'}`
              : '—'}
          </div>
          {!safeSportHideWeight && activity.avgPower && (
            <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark whitespace-nowrap">
              {Math.round(activity.avgPower)}W
              {activity.normalizedPower ? ` (${Math.round(activity.normalizedPower)} NP)` : ''}
            </div>
          )}
        </div>
        <div className="mr-hairline-kpi-cell px-2.5 py-2 space-y-0.5">
          <div className="font-sans text-[11px] uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Load / EF
          </div>
          <div className="font-sans font-extrabold text-xl sm:text-2xl leading-none tracking-tight text-ap-ink dark:text-ap-chalk">
            {Math.round(activity.trainingLoad || 0)} TSS
          </div>
          <div className="text-[11px] ap-ink-emerald whitespace-nowrap">
            EF {activity.efficiencyFactor ? activity.efficiencyFactor.toFixed(2) : '—'}
            {typeof activity.aerobicDecouplingPct === 'number'
              ? ` · ${activity.aerobicDecouplingPct.toFixed(1)}%`
              : ''}
          </div>
        </div>
      </div>

      {/* 3. PHYSIOLOGICAL DIAGNOSTICS, CLICKABLE PEAKS & NOTABLES (Flat Hairline Strip) */}
      {(pacingSummary.peakEfforts.length > 0 ||
        notables.length > 0 ||
        pacingSummary.pacingVerdict ||
        (pacingSummary.wPrimeMinPct != null && pacingSummary.wPrimeMinPct < 95) ||
        pacingSummary.hrr60Bpm != null) && (
        <div
          data-testid="review-notables-row"
          className="border-y border-[var(--ap-card-border)] py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums"
        >
          {pacingSummary.pacingVerdict && (
            <span className="font-bold text-ap-ink dark:text-ap-chalk">
              {pacingSummary.pacingVerdict}
              {pacingSummary.paceCvPct != null ? ` · CV ${pacingSummary.paceCvPct}%` : ''}
            </span>
          )}
          {pacingSummary.wPrimeMinPct != null && pacingSummary.wPrimeMinPct < 95 && (
            <span className="text-ap-secondary dark:text-ap-chalk/90">
              W′ min <strong>{Math.round(pacingSummary.wPrimeMinPct)}%</strong>
            </span>
          )}
          {pacingSummary.hrr60Bpm != null && (
            <span className="ap-ink-emerald font-bold">
              HRR60 -{Math.round(pacingSummary.hrr60Bpm)} bpm
            </span>
          )}

          {pacingSummary.peakEfforts.map((pk) => {
            const isSel = activePeakSecs === pk.durationSecs;
            return (
              <button
                key={pk.durationSecs}
                type="button"
                aria-pressed={isSel}
                onClick={() => {
                  if (isSel) {
                    setActivePeakSecs(null);
                    setZoomFracRange(null);
                    setHoverWindowFrac(null);
                  } else {
                    setActivePeakSecs(pk.durationSecs);
                    setSelectedSplitIdx(null);
                    setHoverWindowFrac([pk.startFrac, pk.endFrac]);
                    setZoomFracRange([
                      Math.max(0, pk.startFrac - 0.02),
                      Math.min(1, pk.endFrac + 0.02),
                    ]);
                  }
                }}
                className={`min-h-[44px] sm:min-h-[28px] px-2.5 rounded-full font-semibold cursor-pointer transition-colors ${
                  isSel
                    ? 'bg-[#B83A24] text-white'
                    : 'text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] hover:text-[#B83A24] dark:hover:text-[#F07A65]'
                }`}
              >
                {pk.label}: {pk.valueDisplay}
              </button>
            );
          })}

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
              className={`min-h-[44px] sm:min-h-[28px] px-2.5 rounded-full font-semibold ${
                n.prime
                  ? 'ap-ink-emerald'
                  : 'text-ap-ink dark:text-ap-chalk'
              } ${n.targetActivityId ? 'cursor-pointer hover:bg-[var(--mr-wb-inset)]' : 'cursor-default'}`}
            >
              {n.prime ? '★ ' : ''}
              {n.label}
            </button>
          ))}
          {careerNotables
            .filter((cn) => !notables.some((n) => n.label.toLowerCase().includes(cn.headline.toLowerCase())))
            .slice(0, 3)
            .map((cn) => (
              <span
                key={cn.id}
                title={cn.detail}
                className={`px-2.5 py-0.5 rounded-full font-semibold ${
                  cn.prime
                    ? 'bg-[#1E4D36]/12 text-[#1E4D36] dark:text-[#D8FF2A]'
                    : 'text-[#57544D] dark:text-[#A39E93]'
                }`}
              >
                {cn.prime ? '★ ' : ''}
                {cn.headline}
              </span>
            ))}
          {blueprintOpen && (
            <Suspense fallback={null}>
              <NinetyDayPeakBlueprintDrawer
                targetActivityId={activity.id}
                activities={allActivities}
                distanceUnit={distanceUnit}
                onClose={() => setBlueprintOpen(false)}
                onSelectActivity={onSelectActivity}
              />
            </Suspense>
          )}
        </div>
      )}

      {/* Optional Plan Linking Bar */}
      {candidatePlannedEvent && !planPromptDismissed && (
        <div
          data-testid="optional-plan-link-bar"
          className={`px-3 py-1.5 border flex flex-wrap items-center justify-between gap-2 text-[11px] ${
            linkedEventId === candidatePlannedEvent.id
              ? 'ap-status-prime'
              : 'border-[var(--ap-card-border)] text-ap-secondary dark:text-ap-chalk/90'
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
                className="min-h-[44px] sm:min-h-[28px] px-2.5 py-0.5 border border-[var(--ap-card-border)] font-bold cursor-pointer"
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
                  className="min-h-[44px] sm:min-h-[28px] px-2.5 py-0.5 bg-[#1E4D36] text-white font-bold cursor-pointer"
                >
                  Link workout
                </button>
                <button
                  type="button"
                  onClick={() => setPlanPromptDismissed(true)}
                  className="min-h-[44px] sm:min-h-[28px] px-2.5 py-0.5 border border-[var(--ap-card-border)] font-semibold cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* School Clean-Room Strava Notice */}
      {schoolMode && (
        <div className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
          {isStravaOrigin
            ? 'Strava telemetry stays private to you · Your RPE, feel & notes sync cleanly to Coach.'
            : 'Watch splits, RPE & pain flags sync to Coach · Weight/W-kg hidden (U18 SafeSport).'}
        </div>
      )}

      {/* 4. SCROLLABLE HEAD-TO-HEAD COMPARISON TIMELINE + SUMMARY DELTAS */}
      {comparePickerOpen && compareCandidates.length > 0 && (
        <div className="space-y-2">
          <ScrollableComparisonTimeline
            activity={activity}
            candidates={compareCandidates}
            selectedCompareId={compareTargetId || ''}
            onSelectCompareId={(id) => setCompareTargetId(id || null)}
            onSelectActivity={onSelectActivity}
            distanceUnit={distanceUnit}
          />
          {comparison && (
            <div className="px-3 py-1.5 border border-[var(--ap-card-border)] font-mono tabular-nums text-[11px] font-bold flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-ap-muted dark:text-ap-muted-dark uppercase">A vs B Delta:</span>
              {comparison.summary.paceDeltaSecsPerKm != null && (() => {
                const paceDeltaUnit = Math.round(
                  comparison.summary.paceDeltaSecsPerKm * (distanceUnit === 'mi' ? 1.609344 : 1)
                );
                return (
                  <span className={paceDeltaUnit <= 0 ? 'ap-ink-emerald' : 'ap-text-brand'}>
                    Pace {paceDeltaUnit <= 0 ? '' : '+'}
                    {paceDeltaUnit}s/{distanceUnit}
                  </span>
                );
              })()}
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
              {comparison.summary.efDelta != null && (
                <span className={comparison.summary.efDelta >= 0 ? 'ap-ink-emerald' : 'ap-text-brand'}>
                  EF {comparison.summary.efDelta >= 0 ? '+' : ''}
                  {comparison.summary.efDelta.toFixed(2)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5. HIGH-DENSITY TELEMETRY BODY (Desktop 7/5 Grid, Mobile Stream-First + Subtabs) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        <div className="lg:col-span-7 space-y-3 min-w-0">
          <ActivityStreamCanvas
            activity={activity}
            distanceUnit={distanceUnit}
            athleteProfile={athleteProfile}
            dualTrack={!isCompactLayout}
            comparison={comparison}
            selectedSplit={selectedSplit}
            highlightWindowFrac={hoverWindowFrac}
            zoomFracRange={zoomFracRange}
            onZoomFracRangeChange={setZoomFracRange}
            scrubFrac={scrubFrac}
            onScrubFracChange={setScrubFrac}
            pinnedFrac={pinnedFrac}
            onPinnedFracChange={setPinnedFrac}
            safeSportHideWeight={safeSportHideWeight}
            isLoadingStreams={isLoadingStreams}
          />

          {/* Multi-Channel Zone Bar (HR | Pace | Power) */}
          {availableZoneTabs.length > 0 && zoneRows.length > 0 && (
            <div className="border-t border-b border-[var(--ap-card-border)] py-2 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="mr-tab-rail">
                  {availableZoneTabs.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setZoneTab(t)}
                      className={`mr-tab-item text-[11px] font-mono cursor-pointer ${
                        effectiveZoneTab === t
                          ? 'mr-tab-item-active'
                          : 'text-ap-muted dark:text-ap-muted-dark'
                      }`}
                    >
                      {t === 'HR' ? 'HR Zones' : t === 'PACE' ? 'Pace Zones' : 'Power Zones'}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark tabular-nums">
                  EF {activity.efficiencyFactor ? activity.efficiencyFactor.toFixed(2) : '—'} · Drift{' '}
                  {typeof activity.aerobicDecouplingPct === 'number'
                    ? `${activity.aerobicDecouplingPct.toFixed(1)}%`
                    : '—'}
                </span>
              </div>

              <div className="h-2 rounded-full overflow-hidden flex gap-0.5 bg-[var(--mr-wb-inset)]">
                {zoneRows.map((z) => (
                  <div
                    key={z.z}
                    style={{ width: `${Math.max(2, z.pct)}%`, backgroundColor: z.color }}
                    title={`${z.z}: ${z.mins} (${z.pct}%)`}
                  />
                ))}
              </div>

              <div className="flex flex-wrap gap-3 font-mono text-[11px] text-ap-secondary dark:text-ap-chalk/85 tabular-nums">
                {zoneRows.map((z) => (
                  <span key={z.z} className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: z.color }} />
                    {z.z} {z.mins} ({z.pct}%)
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Expandable Split Map Drawer */}
          {mapExpanded && hasGpsRoute && (
            <Suspense fallback={null}>
              <ExpandedSplitMapDrawer
                activity={activity}
                splits={splits}
                distanceUnit={distanceUnit}
                comparison={comparison}
                scrubFrac={scrubFrac}
                onScrubFracChange={setScrubFrac}
                pinnedFrac={pinnedFrac}
                onPinnedFracChange={setPinnedFrac}
                selectedSplitIdx={selectedSplitIdx}
                onSelectSplit={handleSelectSplit}
                onClose={() => setMapExpanded(false)}
              />
            </Suspense>
          )}
        </div>

        {/* Right Stage (Splits + Map + 90d Context & Segments) */}
        <div className="lg:col-span-5 space-y-3 min-w-0">
          {isCompactLayout && (
            <div className="mr-tab-rail grid grid-cols-3 text-xs font-bold border-b border-[var(--ap-card-border)]">
              <button
                type="button"
                data-testid="review-mobile-tab-splits"
                onClick={() => setMobilePanel('SPLITS')}
                className={`mr-tab-item min-h-[44px] cursor-pointer ${
                  mobilePanel === 'SPLITS'
                    ? 'mr-tab-item-active'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                Splits ({splits.length})
              </button>
              <button
                type="button"
                data-testid="review-mobile-tab-context"
                onClick={() => setMobilePanel('CONTEXT')}
                className={`mr-tab-item min-h-[44px] cursor-pointer ${
                  mobilePanel === 'CONTEXT'
                    ? 'mr-tab-item-active'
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
                className={`mr-tab-item min-h-[44px] cursor-pointer disabled:opacity-45 ${
                  mobilePanel === 'MAP'
                    ? 'mr-tab-item-active'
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
              onSelectSplit={handleSelectSplit}
              onHoverSplit={(sp) => {
                if (sp) {
                  setHoverWindowFrac([sp.startFrac, sp.endFrac]);
                } else if (selectedSplit) {
                  setHoverWindowFrac([selectedSplit.startFrac, selectedSplit.endFrac]);
                } else if (activePeakSecs != null) {
                  const pk = pacingSummary.peakEfforts.find((p) => p.durationSecs === activePeakSecs);
                  setHoverWindowFrac(pk ? [pk.startFrac, pk.endFrac] : null);
                } else {
                  setHoverWindowFrac(null);
                }
              }}
              scrubFrac={scrubFrac}
              pacingSummary={pacingSummary}
              comparison={comparison}
            />
          )}

          {!isCompactLayout && hasGpsRoute && !mapExpanded && (
            <button
              type="button"
              data-testid="expand-split-map-btn"
              onClick={() => setMapExpanded(true)}
              className="mr-telemetry-sheet flex w-full min-h-[44px] px-3 py-2 border border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk items-center justify-between font-mono text-xs font-bold cursor-pointer hover:border-[#B83A24] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <MapPin className="w-3.5 h-3.5 text-[#B83A24] dark:text-[#F07A65] shrink-0" />
                Split Map · Pace / HR / Grade
              </span>
              <span className="ap-text-brand shrink-0 whitespace-nowrap">Expand Map ↗</span>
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
                const win: [number, number] = [
                  Math.max(0, Math.min(1, sSec / dur)),
                  Math.max(0, Math.min(1, eSec / dur)),
                ];
                setHoverWindowFrac(win);
                setZoomFracRange(win);
              }}
            />
          )}
        </div>
      </div>

      {/* 6. SLIM BOTTOM LINEAR RPE CHECK-IN DOCK (Mounted ONCE so Analytics lead above) */}
      <div
        data-testid="athlete-session-checkin-card"
        className="pt-2.5 border-t border-[var(--ap-card-border)] space-y-2 text-xs"
      >
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {/* Linear 1-10 RPE Rail */}
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                Session RPE &amp; Check-In
              </span>
              <span
                data-testid="post-session-rpe-readout"
                className="font-mono font-bold ap-text-brand"
              >
                RPE {rpe}/10 · {RPE_WORDS[rpe]}
              </span>
            </div>

            <div className="relative flex items-center h-[44px] sm:h-[34px]">
              <div className="absolute left-[5%] right-[5%] top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-[var(--mr-wb-hairline-strong)]" />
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
                      className="flex items-center justify-center min-h-[44px] sm:min-h-[34px] rounded-full cursor-pointer group"
                    >
                      <span
                        className={`rounded-full transition-all flex items-center justify-center font-mono font-extrabold ${
                          active
                            ? 'w-6 h-6 text-xs bg-[#B83A24] text-white dark:bg-[#D8FF2A] dark:text-[#121413]'
                            : filled
                              ? 'w-3 h-3 bg-[#B83A24] group-hover:scale-125'
                              : 'w-3 h-3 bg-ap-paper dark:bg-ap-asphalt border-2 border-[var(--mr-wb-hairline-strong)] group-hover:scale-125'
                        }`}
                      >
                        {active ? v : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Action Cluster */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className="mr-pill-group">
              {(['FRESH', 'NORMAL', 'HEAVY'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={legFeel === opt}
                  onClick={() => setLegFeel(opt)}
                  className="mr-pill-btn !min-h-[44px] sm:!min-h-[30px] capitalize"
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
              className={`!min-h-[44px] sm:!min-h-[32px] px-3 py-1 rounded-full font-bold cursor-pointer ${
                painOpen ? 'ap-status-strained' : 'ap-btn-secondary'
              }`}
            >
              {painOpen ? `Pain: ${painArea}` : '+ Pain'}
            </button>

            <button
              type="button"
              onClick={() => setNoteOpen((p) => !p)}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1 font-semibold cursor-pointer"
            >
              {noteOpen ? 'Note ▴' : '+ Note'}
            </button>

            <div className="w-full md:w-auto grid grid-cols-[1fr_auto] md:flex items-center gap-1.5">
              {!schoolMode && activeGearList.length > 0 && (
                <select
                  data-testid="inspector-quicklog-gear-select"
                  value={gearId}
                  aria-label="Shoes or Bike Gear"
                  onChange={(e) => setGearId(e.target.value)}
                  className="mr-input min-h-[44px] sm:min-h-[32px] w-full md:w-auto md:max-w-[140px] px-2.5 py-0.5 text-xs font-semibold"
                >
                  <option value="">Gear…</option>
                  {activeGearList.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                data-testid={painOpen ? 'checkin-submit-pain-swap' : 'checkin-submit-clear'}
                disabled={isSaving}
                onClick={() => void handleSaveReview()}
                className="ap-btn-primary !min-h-[44px] sm:!min-h-[34px] px-4 py-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {isSaving ? 'Saving…' : schoolMode ? 'Save & Share' : 'Save'}
              </button>
            </div>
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
                className={`min-h-[44px] sm:min-h-[30px] px-3 py-1 rounded-full font-semibold cursor-pointer transition-colors ${
                  painArea === area.id
                    ? 'bg-[#B83A24] text-white'
                    : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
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
            className="mr-input w-full min-h-[44px] sm:min-h-[34px] px-2.5 py-1.5 text-xs"
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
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
            {schoolMode && ' · Guardian CC'}
          </span>

          {savedSummaryMsg && (
            <span
              data-testid="checkin-logged-summary"
              className="font-mono font-bold ap-ink-emerald"
            >
              {savedSummaryMsg}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
