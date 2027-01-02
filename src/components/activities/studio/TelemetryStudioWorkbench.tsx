import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  Timer,
  X,
} from '../../icons/PhosphorIcons';
import type {
  AthleteGearItem,
  AthleteProfile,
  ConnectedAthleteRecord,
  CraftBadgeEvaluation,
  DistanceUnit,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  TeamSummaryWithRole,
  UnifiedActivity,
} from '../../../types';
import { CraftBadgeEmblem } from '../../trends/CraftBadgeEmblem';
import type { SafetySwapEventInput } from '../../../physiology/sessionCheckInAndDigestEngine';
import { formatCyclingSpeed, formatDistance, formatDuration, formatPace, formatStopwatch } from '../../../utils/formatters';
import { getLocalDateIso } from '../../../physiology/stravaLoadCalibration';
import { ChartInfoTooltip } from '../../ChartInfoTooltip';
import {
  buildStudioZoneRows,
  computeStudioIntervals,
  computeStudioPhysiology,
  detectTimingProvenance,
  formatSplitPaceForUnit,
  formatTrackExactDistance,
  type IntervalSourceMode,
  type SplitDisplayUnit,
} from './studioTelemetryMath';
import { StudioTelemetryChart } from './StudioTelemetryChart';
import { StudioModeAwareRightPane } from './StudioModeAwareRightPane';
import { evaluateActivityExecution } from '../../../physiology/workoutExecutionEngine';
import { useOptionalTelemetryWorkspace } from '../../../contexts/TelemetryWorkspaceContext';

export interface TelemetryStudioWorkbenchProps {
  activities: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
  selectedActivity: UnifiedActivity | null;
  onSelectActivity: (activity: UnifiedActivity | null) => void;
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  plainLanguageMode?: boolean;
  onTogglePlainLanguage?: () => void;
  sessionCheckIns?: SessionCheckInRecord[];
  onRecordSessionCheckIn?: (
    input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>,
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
  onLoadActivityStreams?: (activity: UnifiedActivity) => Promise<void>;
  onOpenCompare?: () => void;
  onOpenTracksideStopwatch?: () => void;
  onOpenTodayPlanEditor?: () => void;
  onAddCoachComment?: (activity: UnifiedActivity, commentText: string) => Promise<void> | void;
  /** Optional coach squad triage props */
  isCoachMode?: boolean;
  isNonOwnerView?: boolean;
  isMinorSafeguarded?: boolean;
  safeSportHideWeight?: boolean;
  hideWellnessForPrivacy?: boolean;
  hideGpsForPrivacy?: boolean;
  isPendingConsentQuarantine?: boolean;
  hasConnectedWatch?: boolean;
  activeTeam?: TeamSummaryWithRole | null;
  combinedRoster?: ConnectedAthleteRecord[];
  activeViewedAthleteId?: string;
  onSelectAthleteViewport?: (athleteId: string) => void;
  sevenDayImpactRatio?: number | null;
  latestCtl?: number | null;
  latestAtl?: number | null;
  latestHrvMs?: number | null;
  /** Hide internal left sidebar when mounted inside 46/54 Calendar+Studio Split View */
  hideSidebar?: boolean;
  /** Compact 6-col KPI strip and 2-pane lower layout for Split View */
  compactSplit?: boolean;
  /** Optional corner icon callback to expand from Split View into Full Studio */
  onExpandFullStudio?: () => void;
  /** Gear Locker items for inline Gear Used selector inside debrief */
  gearItems?: AthleteGearItem[];
  onUpdateActivityGear?: (activityId: string, gearId: string | null) => void;
}

const PAIN_CHIPS: Array<{ id: NonNullable<SessionCheckInRecord['painArea']>; label: string }> = [
  { id: 'SHIN', label: 'Shin' },
  { id: 'ACHILLES', label: 'Achilles' },
  { id: 'KNEE', label: 'Knee' },
  { id: 'HAMSTRING', label: 'Hamstring' },
  { id: 'HIP', label: 'Hip' },
  { id: 'FOOT', label: 'Foot' },
];

const COACH_QUICK_CHIPS = [
  'Great negative split',
  'Ease Rep 1 by 5s',
  'Hold Z2 tomorrow',
  'Check in with AT',
];

export const TelemetryStudioWorkbench: React.FC<TelemetryStudioWorkbenchProps> = ({
  activities,
  plannedEvents,
  selectedActivity,
  onSelectActivity,
  athleteProfile,
  distanceUnit,
  plainLanguageMode = false,
  onTogglePlainLanguage,
  sessionCheckIns = [],
  onRecordSessionCheckIn,
  onLoadActivityStreams,
  onOpenCompare,
  onOpenTracksideStopwatch,
  onOpenTodayPlanEditor,
  onAddCoachComment,
  isCoachMode = false,
  isNonOwnerView = false,
  isMinorSafeguarded = false,
  safeSportHideWeight = false,
  hideWellnessForPrivacy = false,
  hideGpsForPrivacy = false,
  isPendingConsentQuarantine = false,
  hasConnectedWatch = true,
  activeTeam = null,
  combinedRoster = [],
  activeViewedAthleteId = 'SELF',
  onSelectAthleteViewport,
  sevenDayImpactRatio = null,
  latestCtl = null,
  latestAtl = null,
  latestHrvMs = null,
  hideSidebar = false,
  compactSplit = false,
  onExpandFullStudio,
  gearItems = [],
  onUpdateActivityGear,
}) => {
  const todayIso = useMemo(() => getLocalDateIso(), []);
  const wsCtx = useOptionalTelemetryWorkspace();

  // Sidebar state (collapsible via `[` on >=1280px; slide-over drawer at 768-1279px)
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState<boolean>(false);
  const [sidebarTab, setSidebarTab] = useState<'SESSIONS' | 'SQUAD'>('SESSIONS');
  const [feedFilter, setFeedFilter] = useState<'ALL' | 'RACES' | 'TRACK' | 'ROAD' | 'EXCLUDED'>('ALL');
  const [sidebarSearch, setSidebarSearch] = useState<string>('');
  const [visibleCount, setVisibleCount] = useState<number>(50);
  const [reviewedIds, setReviewedIds] = useState<Set<string>>(() => new Set());
  const [showingTodayPlan, setShowingTodayPlan] = useState<boolean>(false);

  // Studio controls
  const [intervalSource, setIntervalSource] = useState<IntervalSourceMode>('AUTO');
  const [selectedIntervalId, setSelectedIntervalId] = useState<string | null>(null);
  const [zoneTab, setZoneTab] = useState<'HR' | 'PACE' | 'POWER'>('HR');
  const [activeStreamIndex, setActiveStreamIndex] = useState<number | null>(null);

  // Quick RPE / Legs / Pain check-in & Coach Note state
  const [rpeValue, setRpeValue] = useState<number>(6);
  const [legFeel, setLegFeel] = useState<'FRESH' | 'NORMAL' | 'HEAVY'>('NORMAL');
  const [painOpen, setPainOpen] = useState<boolean>(false);
  const [painArea, setPainArea] = useState<SessionCheckInRecord['painArea']>(undefined);
  const [checkInSavedMsg, setCheckInSavedMsg] = useState<string | null>(null);
  const [coachNoteDraft, setCoachNoteDraft] = useState<string>('');
  const [coachNoteSentMsg, setCoachNoteSentMsg] = useState<string | null>(null);

  // Sorted & filtered activity archive
  const sortedActivities = useMemo(
    () =>
      [...activities].sort((a, b) =>
        (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
      ),
    [activities]
  );

  const excludedCount = useMemo(
    () => sortedActivities.filter((a) => Boolean(a.quickLog?.excludeFromMetrics)).length,
    [sortedActivities]
  );

  const filteredActivities = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    return sortedActivities.filter((a) => {
      if (feedFilter === 'EXCLUDED' && !Boolean(a.quickLog?.excludeFromMetrics)) return false;
      if (feedFilter === 'RACES' && !Boolean(a.officialRaceData || a.isCompetitionDay)) return false;
      if (feedFilter === 'TRACK' && a.subType !== 'Track') return false;
      if (feedFilter === 'ROAD' && (a.subType === 'Track' || Boolean(a.officialRaceData))) return false;
      if (q) {
        const hay = `${a.quickLog?.customTitle || a.name} ${a.subType} ${a.gearName || ''} ${(a.startDateLocal || '').slice(0, 10)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sortedActivities, feedFilter, sidebarSearch]);

  const activeActivity = useMemo(
    () => selectedActivity || filteredActivities[0] || sortedActivities[0] || null,
    [selectedActivity, filteredActivities, sortedActivities]
  );

  // Today's planned workout pinned at top of sidebar
  const todayPlanned = useMemo(
    () =>
      plannedEvents.find((ev) => (ev.date || '').slice(0, 10) === todayIso) ||
      plannedEvents[0] ||
      null,
    [plannedEvents, todayIso]
  );

  const matchedPlanForActive = useMemo(() => {
    if (!activeActivity) return null;
    const actDay = (activeActivity.startDateLocal || '').slice(0, 10);
    return plannedEvents.find((ev) => (ev.date || '').slice(0, 10) === actDay) || null;
  }, [activeActivity, plannedEvents]);

  // Lazy-hydrate 1Hz streams when selecting an activity without streams loaded
  useEffect(() => {
    if (!activeActivity || !onLoadActivityStreams) return;
    if (!activeActivity.streams?.time || activeActivity.streams.time.length < 4) {
      void Promise.resolve(onLoadActivityStreams(activeActivity)).catch(() => undefined);
    }
  }, [activeActivity?.id, onLoadActivityStreams]);

  // Reset interval lock & check-in state when switching sessions
  useEffect(() => {
    setSelectedIntervalId(null);
    setCheckInSavedMsg(null);
    setCoachNoteSentMsg(null);
    if (!activeActivity) return;
    const existing = sessionCheckIns.find(
      (c) =>
        c.activityId === activeActivity.id ||
        (c.date || '').slice(0, 10) === (activeActivity.startDateLocal || '').slice(0, 10)
    );
    setRpeValue(activeActivity.quickLog?.rpe || existing?.rpe || 6);
    const lf = activeActivity.quickLog?.legFeel || existing?.legFeel;
    setLegFeel(lf === 'FRESH' || lf === 'HEAVY' ? lf : 'NORMAL');
    setPainArea(existing?.painArea);
    setPainOpen(Boolean(existing?.painArea));
  }, [activeActivity?.id, sessionCheckIns]);

  const provenance = useMemo(
    () => (activeActivity ? detectTimingProvenance(activeActivity) : null),
    [activeActivity]
  );

  // Auto-default split unit: /400m for Track & Races, otherwise athlete distanceUnit
  const [splitUnit, setSplitUnit] = useState<SplitDisplayUnit>(() =>
    distanceUnit === 'mi' ? 'mi' : 'km'
  );
  useEffect(() => {
    if (provenance?.isTrackOrRace) {
      setSplitUnit('400m');
    } else {
      setSplitUnit(distanceUnit === 'mi' ? 'mi' : 'km');
    }
  }, [activeActivity?.id, provenance?.isTrackOrRace, distanceUnit]);

  const intervalSummary = useMemo(
    () =>
      activeActivity
        ? computeStudioIntervals(activeActivity, matchedPlanForActive, intervalSource, athleteProfile)
        : null,
    [activeActivity, matchedPlanForActive, intervalSource, athleteProfile]
  );

  const physiology = useMemo(
    () =>
      activeActivity && intervalSummary
        ? computeStudioPhysiology(activeActivity, intervalSummary, athleteProfile, {
            hideGps: hideGpsForPrivacy,
          })
        : null,
    [activeActivity, intervalSummary, athleteProfile, hideGpsForPrivacy]
  );

  // Auto-fallback Zone tab to Pace if HR is absent
  useEffect(() => {
    if (!physiology) return;
    if (zoneTab === 'HR' && !physiology.hasRealHr) setZoneTab('PACE');
    if (zoneTab === 'POWER' && !physiology.hasRealPower) setZoneTab(physiology.hasRealHr ? 'HR' : 'PACE');
  }, [physiology, zoneTab]);

  const zoneRows = useMemo(
    () =>
      activeActivity
        ? buildStudioZoneRows(activeActivity, zoneTab, athleteProfile, distanceUnit)
        : [],
    [activeActivity, zoneTab, athleteProfile, distanceUnit]
  );

  // Coach Squad Queue (sorted Pain/Flagged -> Unreviewed -> Reviewed)
  const squadQueue = useMemo(() => {
    const connected = combinedRoster.filter((a) => a.status === 'CONNECTED');
    return [...connected].sort((a, b) => {
      const score = (rec: ConnectedAthleteRecord) => {
        if (reviewedIds.has(rec.id)) return 3;
        if ((rec.wellnessDays?.[0]?.soreness || 0) >= 4) return 0;
        return 1;
      };
      return score(a) - score(b);
    });
  }, [combinedRoster, reviewedIds]);

  // Keyboard ergonomics: `[` collapse sidebar, `j`/`k` session flip, `Esc` clear interval, `r` mark reviewed
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '[') {
        setSidebarOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSelectedIntervalId(null);
      } else if (e.key === 'j' || e.key === 'k') {
        if (!activeActivity || filteredActivities.length < 2) return;
        const idx = filteredActivities.findIndex((a) => a.id === activeActivity.id);
        if (idx < 0) return;
        const nextIdx =
          e.key === 'j'
            ? Math.min(filteredActivities.length - 1, idx + 1)
            : Math.max(0, idx - 1);
        setShowingTodayPlan(false);
        onSelectActivity(filteredActivities[nextIdx]);
      } else if (e.key === 'r' && isCoachMode && activeViewedAthleteId !== 'SELF') {
        setReviewedIds((prev) => new Set(prev).add(activeViewedAthleteId));
        if (squadQueue.length > 0 && onSelectAthleteViewport) {
          const curIdx = squadQueue.findIndex((a) => a.id === activeViewedAthleteId);
          const next = squadQueue[(curIdx + 1) % squadQueue.length];
          if (next) onSelectAthleteViewport(next.id);
        }
      }
    },
    [
      activeActivity,
      filteredActivities,
      onSelectActivity,
      isCoachMode,
      activeViewedAthleteId,
      squadQueue,
      onSelectAthleteViewport,
    ]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const [activityEarnedBadges, setActivityEarnedBadges] = useState<CraftBadgeEvaluation[]>([]);
  useEffect(() => {
    if (!activeActivity?.id || isNonOwnerView || activities.length === 0) {
      setActivityEarnedBadges([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void import('../../../physiology/craftBadgesEngine').then(
        ({ evaluateAllCraftBadges, getBadgesEarnedOnActivity }) => {
          if (cancelled) return;
          const evals = evaluateAllCraftBadges({
            activities,
            plannedEvents,
            gearItems,
            sessionCheckIns,
            athleteProfile: athleteProfile ?? undefined,
            distanceUnit,
          });
          setActivityEarnedBadges(getBadgesEarnedOnActivity(activeActivity.id, evals).slice(0, 6));
        }
      );
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeActivity?.id, isNonOwnerView, activities, plannedEvents, gearItems, sessionCheckIns, athleteProfile, distanceUnit]);

  const handleSaveQuickCheckIn = async (triggerSwap = false) => {
    if (!activeActivity || !onRecordSessionCheckIn) return;
    const actDay = (activeActivity.startDateLocal || todayIso).slice(0, 10);
    const safetySwap: SafetySwapEventInput | null = triggerSwap
      ? {
          date: todayIso,
          name: 'Low-Impact Aerobic Bike Swap (Z2)',
          sportCategory: 'Cycling',
          environmentPreference: 'INDOOR',
          plannedDurationSecs: 3600,
          plannedLoad: 55,
          workoutSyntax: 'Warmup\n- 10m 55%\n\nMain Set\n- 40m 70%\n\nCooldown\n- 10m 50%',
          description: 'Auto-swapped from Telemetry Studio due to high leg load / soreness.',
          replaceExistingDate: true,
        }
      : null;

    await onRecordSessionCheckIn(
      {
        date: actDay,
        activityId: activeActivity.id,
        rpe: rpeValue,
        legFeel,
        painArea: painOpen ? painArea : undefined,
      },
      safetySwap
    );
    setCheckInSavedMsg(
      triggerSwap
        ? 'Saved check-in & swapped tomorrow to low-impact Z2 bike'
        : `Saved RPE ${rpeValue}/10 · ${legFeel}`
    );
  };

  const handleSendCoachNote = async () => {
    if (!activeActivity || !onAddCoachComment || !coachNoteDraft.trim()) return;
    await onAddCoachComment(activeActivity, coachNoteDraft.trim());
    setCoachNoteDraft('');
    setCoachNoteSentMsg(isMinorSafeguarded ? 'Sent · Guardian CC logged' : 'Note posted');
  };

  // Pending parent consent quarantine for U18 minors
  if (isPendingConsentQuarantine && isNonOwnerView) {
    return (
      <section
        data-testid="studio-consent-quarantine"
        className="mr-wb-frame p-6 flex flex-col items-center justify-center text-center gap-2 min-h-[280px]"
      >
        <span className="px-2 py-0.5 rounded bg-[#D8FF2A] text-[#121413] font-mono text-[11px] font-bold uppercase">
          Awaiting Parent Consent · Load-Only Quarantine
        </span>
        <h2 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
          Detailed telemetry streams, splits, and GPS maps are locked until guardian consent is verified.
        </h2>
        <p className="text-xs text-ap-muted dark:text-ap-muted-dark max-w-md">
          Only aggregate training load indicators are visible while COPPA / SafeSport parent approval is pending.
        </p>
      </section>
    );
  }

  // Build Sidebar Content (shared between desktop pinned column & tablet slide-over drawer)
  const sidebarBody = (
    <div className="flex flex-col h-full min-h-0 bg-[var(--mr-wb-inset)]">
      {/* Sidebar Header: Coach Squad toggle or Sessions title */}
      <div className="mr-wb-pane-hdr shrink-0">
        {isCoachMode && squadQueue.length > 0 ? (
          <div className="mr-pill-group min-w-0">
            <button
              type="button"
              aria-pressed={sidebarTab === 'SESSIONS'}
              onClick={() => setSidebarTab('SESSIONS')}
              className="mr-pill-btn !min-h-[44px] sm:!min-h-[26px] !px-2 !py-0.5 !text-[11px] font-mono font-bold"
            >
              Runs
            </button>
            <button
              type="button"
              data-testid="studio-coach-squad-tab"
              aria-pressed={sidebarTab === 'SQUAD'}
              onClick={() => setSidebarTab('SQUAD')}
              className="mr-pill-btn !min-h-[44px] sm:!min-h-[26px] !px-2 !py-0.5 !text-[11px] font-mono font-bold"
            >
              Squad ({squadQueue.length})
            </button>
          </div>
        ) : (
          <span className="mr-wb-pane-title">Sessions &amp; Plan</span>
        )}
        <span className="font-mono text-[11px] text-[#B83A24] dark:text-[#E05238] font-bold shrink-0 whitespace-nowrap">
          {filteredActivities.length}
        </span>
      </div>

      {/* 1-Row Session Filter & Search Bar */}
      {sidebarTab === 'SESSIONS' && (
        <div className="px-2 py-1.5 space-y-1.5 border-b border-[var(--mr-wb-hairline)] shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="studio-sidebar-search"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Search workouts..."
              aria-label="Search workouts in sidebar"
              className="mr-input w-full !pl-7 !pr-2.5 !py-1 !text-xs"
            />
          </div>
          <div className="mr-pill-group w-full">
            {(['ALL', 'RACES', 'TRACK', 'ROAD'] as const).map((f) => (
              <button
                key={f}
                type="button"
                data-testid={`studio-feed-filter-${f.toLowerCase()}`}
                aria-pressed={feedFilter === f}
                onClick={() => setFeedFilter(f)}
                className="mr-pill-btn flex-1 !py-1 !px-1.5 !text-[11.5px] justify-center"
              >
                {f === 'ALL' ? 'All' : f === 'RACES' ? 'Races' : f === 'TRACK' ? 'Track' : 'Road'}
              </button>
            ))}
          </div>
          {(excludedCount > 0 || feedFilter === 'EXCLUDED') && (
            <button
              type="button"
              data-testid="studio-feed-filter-excluded"
              aria-pressed={feedFilter === 'EXCLUDED'}
              onClick={() => setFeedFilter((prev) => (prev === 'EXCLUDED' ? 'ALL' : 'EXCLUDED'))}
              className={`w-full min-h-[30px] px-2.5 rounded-full text-[11px] font-bold flex items-center justify-between cursor-pointer transition-colors ${
                feedFilter === 'EXCLUDED'
                  ? 'bg-[#D97706] text-white'
                  : 'bg-[#D97706]/15 text-[#92400E] dark:text-[#FBBF24] hover:bg-[#D97706]/24'
              }`}
            >
              <span>Excluded from metrics</span>
              <span className="font-mono tabular-nums">{excludedCount}</span>
            </button>
          )}
        </div>
      )}

      {/* Scrollable Feed / Squad Queue */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-3 divide-y divide-[var(--mr-wb-hairline)]">
        {sidebarTab === 'SQUAD' ? (
          squadQueue.map((ath) => {
            const isSelected = activeViewedAthleteId === ath.id;
            const isReviewed = reviewedIds.has(ath.id);
            const flaggedPain = (ath.wellnessDays?.[0]?.soreness || 0) >= 4;
            return (
              <button
                key={ath.id}
                type="button"
                onClick={() => {
                  onSelectAthleteViewport?.(ath.id);
                  setSidebarTab('SESSIONS');
                }}
                className={`w-full text-left px-2.5 py-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--mr-wb-surface)] border-l-[3px] border-l-[#B83A24]'
                    : 'hover:bg-[var(--mr-wb-surface)]/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold truncate text-ap-ink dark:text-ap-chalk">
                    {ath.name}
                  </span>
                  {flaggedPain ? (
                    <span className="px-1.5 py-0.5 rounded bg-[#B83A24] text-white font-mono text-[10px] font-bold">
                      PAIN
                    </span>
                  ) : isReviewed ? (
                    <span className="font-mono text-[11px] text-[#1E4D36] dark:text-[#34D399] font-bold">
                      ✓
                    </span>
                  ) : (
                    <span className="font-mono text-[11px] text-ap-muted">New</span>
                  )}
                </div>
                <div className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark truncate">
                  {ath.activities?.length || 0} synced · {ath.role === 'COACH_EDIT' ? 'Roster' : 'Peer'}
                </div>
              </button>
            );
          })
        ) : (
          <>
            {/* Pinned Today's Prescribed Plan Row */}
            {todayPlanned && (
              <button
                type="button"
                data-testid="studio-sidebar-today-plan"
                onClick={() => {
                  setShowingTodayPlan(true);
                  setDrawerOpen(false);
                }}
                className={`w-full text-left px-2.5 py-2 border-l-[3px] border-l-[#1E4D36] transition-colors cursor-pointer ${
                  showingTodayPlan
                    ? 'bg-[#1E4D36]/15 dark:bg-[#34D399]/15'
                    : 'bg-[#1E4D36]/7 dark:bg-[#34D399]/8 hover:bg-[#1E4D36]/12'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold truncate text-ap-ink dark:text-ap-chalk">
                    Today · {todayPlanned.name}
                  </span>
                  <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#1E4D36] text-white font-mono text-[11px] font-bold">
                    PLAN
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark mt-0.5">
                  <span>{formatDuration(todayPlanned.plannedDurationSecs)}</span>
                  <span>~{Math.round(todayPlanned.plannedLoad || 0)} Load</span>
                </div>
              </button>
            )}

            {/* Windowed Completed Sessions List */}
            {filteredActivities.slice(0, visibleCount).map((act) => {
              const isSelected = !showingTodayPlan && activeActivity?.id === act.id;
              const isRace = Boolean(act.officialRaceData || act.isCompetitionDay);
              const dateShort = (act.startDateLocal || '').slice(5, 10);
              return (
                <button
                  key={act.id}
                  type="button"
                  data-testid={`studio-feed-item-${act.id}`}
                  onClick={() => {
                    setShowingTodayPlan(false);
                    onSelectActivity(act);
                    setDrawerOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--mr-wb-surface)] border-l-[3px] border-l-[#B83A24]'
                      : 'hover:bg-[var(--mr-wb-surface)]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`text-xs font-bold truncate ${
                        act.quickLog?.excludeFromMetrics
                          ? 'text-ap-muted dark:text-ap-muted-dark line-through decoration-[#D97706]/70'
                          : 'text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      {act.quickLog?.customTitle || act.name}
                    </span>
                    <span className="shrink-0 inline-flex items-center gap-1">
                      {act.quickLog?.excludeFromMetrics && (
                        <span
                          data-testid="studio-feed-excluded-badge"
                          className="px-1.5 py-0.5 rounded bg-[#D97706]/18 text-[#92400E] dark:text-[#FBBF24] font-mono text-[10px] font-bold"
                        >
                          EXCL
                        </span>
                      )}
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-bold ${
                          isRace
                            ? 'bg-[#1E4D36] text-white'
                            : (act.trainingLoad || 0) >= 75
                              ? 'bg-[#B83A24]/15 text-[#B83A24] dark:text-[#E05238]'
                              : 'bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {isRace && act.officialRaceData?.displayFatTime
                          ? act.officialRaceData.displayFatTime
                          : isRace && act.officialRaceData?.fatTimeSecs
                            ? formatStopwatch(act.officialRaceData.fatTimeSecs)
                            : `${Math.round(act.trainingLoad || 0)} TSS`}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark mt-0.5 tabular-nums">
                    <span>{dateShort}</span>
                    <span>{formatDistance(act.distanceMeters || 0, distanceUnit)}</span>
                    <span>
                      {act.avgPaceSecsPerKm
                        ? act.sportCategory === 'Cycling'
                          ? formatCyclingSpeed(act.avgPaceSecsPerKm, distanceUnit)
                          : formatPace(act.avgPaceSecsPerKm, distanceUnit)
                        : formatDuration(act.movingTimeSecs || 0)}
                    </span>
                  </div>
                </button>
              );
            })}

            {filteredActivities.length > visibleCount && (
              <div className="p-2 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + 50)}
                  className="ap-btn-secondary w-full !min-h-[44px] sm:!min-h-[32px] !py-1 !text-xs font-mono font-bold"
                >
                  Load 50 more ({filteredActivities.length - visibleCount} left)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Pinned shrink-0 Athlete Baselines Footer (Zero Clipping, Zero Weight/W/kg for U18) */}
      <div
        data-testid="studio-athlete-baselines"
        className="shrink-0 px-2.5 py-2 border-t border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-[11px] space-y-0.5 tabular-nums"
      >
        <div className="text-[11px] font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark mb-1 flex items-center justify-between">
          <span>{hasConnectedWatch ? 'Athlete Baselines' : 'Season Seeds'}</span>
          {activeTeam?.brand?.shortName && (
            <span className="text-[#1E4D36] dark:text-[#34D399]">{activeTeam.brand.shortName}</span>
          )}
        </div>
        {athleteProfile?.thresholdPaceSecsPerKm && (
          <div className="flex justify-between">
            <span className="text-ap-muted dark:text-ap-muted-dark">LT2 Threshold</span>
            <strong>{formatPace(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)}</strong>
          </div>
        )}
        {(athleteProfile?.runLthr || athleteProfile?.lthr) && hasConnectedWatch && (
          <div className="flex justify-between">
            <span className="text-ap-muted dark:text-ap-muted-dark">LTHR</span>
            <strong>{athleteProfile.runLthr || athleteProfile.lthr} bpm</strong>
          </div>
        )}
        {latestCtl != null && latestAtl != null && !plainLanguageMode && (
          <div className="flex justify-between">
            <span className="text-ap-muted dark:text-ap-muted-dark">CTL / ATL</span>
            <strong>{Math.round(latestCtl)} / {Math.round(latestAtl)}</strong>
          </div>
        )}
        {latestHrvMs != null && latestHrvMs > 0 && !hideWellnessForPrivacy && (
          <div className="flex justify-between">
            <span className="text-ap-muted dark:text-ap-muted-dark">Morning HRV</span>
            <strong className="text-[#1E4D36] dark:text-[#34D399]">{Math.round(latestHrvMs)} ms</strong>
          </div>
        )}
        {athleteProfile?.thresholdPaceSecsPerKm && athleteProfile.thresholdPaceSecsPerKm > 0 && (
          <div className="flex justify-between">
            <span className="text-ap-muted dark:text-ap-muted-dark">Critical Speed</span>
            <strong>{formatPace(Math.round(athleteProfile.thresholdPaceSecsPerKm * 0.96), distanceUnit)}</strong>
          </div>
        )}
      </div>
    </div>
  );

  // Build KPI Ribbon Cells (Simple = 6 clean cells; Pro = 9 sport-adaptive cells; zero weight/W/kg)
  const kpiCells = useMemo(() => {
    if (!activeActivity || !physiology || !intervalSummary || !provenance) return [];
    const isTrackOrRace = provenance.isTrackOrRace;
    const elevDisplay =
      distanceUnit === 'mi'
        ? `+${Math.round((activeActivity.elevationGainMeters || 0) * 3.28084)} ft`
        : `+${Math.round(activeActivity.elevationGainMeters || 0)} m`;

    if (plainLanguageMode) {
      return [
        {
          k: 'Distance',
          v: formatTrackExactDistance(activeActivity.distanceMeters || 0, distanceUnit, isTrackOrRace),
          tip: 'Total distance recorded for this session.',
        },
        {
          k: 'Time',
          v: formatStopwatch(activeActivity.movingTimeSecs || 0),
          tip: 'Moving time excluding paused stops.',
        },
        {
          k: activeActivity.sportCategory === 'Cycling' ? 'Avg Speed' : isTrackOrRace ? 'Avg 400m' : 'Avg Pace',
          v:
            activeActivity.sportCategory === 'Cycling'
              ? formatCyclingSpeed(activeActivity.avgPaceSecsPerKm, distanceUnit)
              : formatSplitPaceForUnit(activeActivity.avgPaceSecsPerKm, isTrackOrRace ? '400m' : distanceUnit === 'mi' ? 'mi' : 'km'),
          tip: activeActivity.sportCategory === 'Cycling' ? 'Average speed across the full ride.' : 'Average pace across the full session.',
        },
        ...(physiology.hasRealHr
          ? [
              {
                k: 'Avg / Max HR',
                v: `${Math.round(activeActivity.avgHr)} / ${Math.round(activeActivity.maxHr || activeActivity.avgHr)}`,
                tip: 'Average and peak heart rate in beats per minute.',
              },
            ]
          : []),
        {
          k: 'Effort Load',
          v: `${Math.round(activeActivity.trainingLoad || 0)}`,
          tone: 'clay' as const,
          tip: 'Overall cardio workload score for this session (higher = harder).',
        },
        ...(!isTrackOrRace && physiology.hasRealElev
          ? [{ k: 'Elev Gain', v: elevDisplay, tip: 'Total vertical climb.' }]
          : []),
      ];
    }

    // Pro Mode: 9 Sport-Adaptive Cells (zero fabricated power, zero weight/W/kg, Pa:Hr gated strictly to steady-state)
    const cells: Array<{ k: string; v: string; tone?: 'clay' | 'pine'; tip: string }> = [
      {
        k: 'Distance',
        v: formatTrackExactDistance(activeActivity.distanceMeters || 0, distanceUnit, isTrackOrRace),
        tip: 'Exact distance (snaps to official metric oval distances on Track/Race sessions).',
      },
      {
        k: isTrackOrRace && activeActivity.officialRaceData?.fatTimeSecs ? 'Official Time' : 'Moving',
        v:
          isTrackOrRace && activeActivity.officialRaceData?.displayFatTime
            ? activeActivity.officialRaceData.displayFatTime
            : formatStopwatch(activeActivity.officialRaceData?.fatTimeSecs || activeActivity.movingTimeSecs || 0),
        tip: 'Official FAT/hand race time or moving duration.',
      },
      {
        k: activeActivity.sportCategory === 'Cycling' ? 'Avg Speed' : isTrackOrRace ? `Avg /${splitUnit}` : 'Pace / GAP',
        v:
          activeActivity.sportCategory === 'Cycling'
            ? formatCyclingSpeed(activeActivity.avgPaceSecsPerKm, distanceUnit)
            : formatSplitPaceForUnit(activeActivity.avgPaceSecsPerKm, splitUnit),
        tip:
          activeActivity.sportCategory === 'Cycling'
            ? 'Average ride speed in mph or km/h.'
            : 'Average pace (use the Splits unit toggle to switch /400m, /200m, /km, or /mi).',
      },
    ];

    if (physiology.hasRealHr) {
      cells.push({
        k: 'HR (Avg/Max)',
        v: `${Math.round(activeActivity.avgHr)} / ${Math.round(activeActivity.maxHr || activeActivity.avgHr)}`,
        tip: 'Average and peak heart rate (bpm).',
      });
    }

    if (physiology.hasRealPower) {
      cells.push({
        k: activeActivity.sportCategory === 'Running' ? 'Run Power' : 'Power / NP',
        v: `${Math.round(activeActivity.normalizedPower || activeActivity.avgPower || 0)} W`,
        tip: 'Absolute power in watts (weight and W/kg are strictly omitted under SafeSport shielding).',
      });
    }

    cells.push({
      k: 'Load / IF',
      v: `${Math.round(activeActivity.trainingLoad || 0)} · ${(activeActivity.intensityFactor || 0.78).toFixed(2)}`,
      tone: 'clay',
      tip: 'Training Stress Score (TSS) and Intensity Factor relative to threshold.',
    });

    if (physiology.paHrValid && physiology.paHrPct !== undefined) {
      cells.push({
        k: 'Pa:Hr Drift',
        v: `${physiology.paHrPct.toFixed(1)}%`,
        tone: physiology.paHrPct <= 5 ? 'pine' : 'clay',
        tip: 'Aerobic decoupling on steady-state runs (VI < 1.05). Under 5% indicates strong aerobic durability.',
      });
    } else if (intervalSummary.repDriftLabel) {
      cells.push({
        k: 'Rep HR Drift',
        v: intervalSummary.repDriftLabel,
        tone: (intervalSummary.repDriftBpm || 0) <= 5 ? 'pine' : 'clay',
        tip: 'Heart rate rise from Work Rep 1 to final Work Rep (replaces invalid whole-session Pa:Hr on interval workouts).',
      });
    }

    if (physiology.efValue != null) {
      cells.push({
        k: `EF (${physiology.efUnitLabel})`,
        v: `${physiology.efValue.toFixed(2)}`,
        tip: `Efficiency Factor (${physiology.efUnitLabel}). Higher values over time prove aerobic fitness gains.`,
      });
    }

    if (physiology.impactLoad != null) {
      cells.push({
        k: 'Impact Load',
        v: `${physiology.impactLoad} imp`,
        tip: 'Single-session mechanical foot-strike load (separate from 7D IMPACT ACWR ratio).',
      });
    } else if (!isTrackOrRace && physiology.hasRealElev) {
      cells.push({
        k: 'Elev Gain',
        v: elevDisplay,
        tip: 'Cumulative vertical climb.',
      });
    }

    return cells.slice(0, plainLanguageMode ? 4 : compactSplit ? 6 : 9);
  }, [activeActivity, physiology, intervalSummary, provenance, plainLanguageMode, distanceUnit, splitUnit, compactSplit]);

  const activeGearChoices = useMemo(
    () => (gearItems || []).filter((g) => !g.retired),
    [gearItems]
  );

  return (
    <section
      data-testid="telemetry-studio-workbench"
      className={
        compactSplit
          ? 'overflow-hidden flex flex-col h-full min-h-0 bg-[var(--mr-wb-surface)]'
          : 'mr-open-surface overflow-hidden flex flex-col xl:h-[calc(100dvh-185px)] xl:min-h-[580px] xl:max-h-[920px]'
      }
    >
      {/* Tablet Slide-Over Sessions Drawer (<1280px) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 xl:hidden flex">
          <div className="w-[272px] max-w-[85vw] h-full shadow-2xl border-r border-[var(--mr-wb-hairline-strong)] relative flex flex-col">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close sessions drawer"
              className="absolute top-1.5 right-2 z-10 p-1 rounded hover:bg-[var(--mr-wb-surface)] text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarBody}
          </div>
          <button
            type="button"
            aria-label="Dismiss drawer backdrop"
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-black/45 cursor-pointer"
          />
        </div>
      )}

      {/* Main 2-Column Edge-to-Edge Studio Grid (NO cryptic 44px 2-letter rail!) */}
      <div className="flex-1 min-h-0 flex">
        {/* Desktop Collapsible 248px Sidebar (>=1280px, hidden when Calendar is left split pane) */}
        {!hideSidebar && sidebarOpen && (
          <aside
            data-testid="studio-desktop-sidebar"
            className="hidden xl:flex flex-col w-[248px] shrink-0 min-h-0 border-r border-[var(--mr-wb-hairline)]"
          >
            {sidebarBody}
          </aside>
        )}

        {/* Right Main Edge-to-Edge Analytical Canvas */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--mr-wb-surface)]">
          {/* Unified Today's Plan Inline Canvas (when clicking Today PLAN row in sidebar) */}
          {showingTodayPlan && todayPlanned ? (
            <div
              data-testid="studio-inline-today-plan"
              className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mr-wb-hairline)] pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#1E4D36] text-white font-mono text-[11px] font-bold">
                    TODAY&apos;S PLAN
                  </span>
                  <h2 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                    {todayPlanned.name}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  {onOpenTodayPlanEditor && (
                    <button
                      type="button"
                      onClick={onOpenTodayPlanEditor}
                      className="ap-btn-primary !min-h-[44px] sm:!min-h-[32px] !px-3.5 !py-1 !text-xs font-semibold"
                    >
                      Customize / Send to Watch
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowingTodayPlan(false)}
                    className="mr-action-quiet !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1 !text-xs font-semibold"
                  >
                    Back to Telemetry
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-xs">
                <div className="p-3 rounded-xl bg-[var(--mr-wb-inset)]">
                  <div className="text-xs text-ap-muted">DURATION</div>
                  <div className="text-base font-bold">{formatDuration(todayPlanned.plannedDurationSecs)}</div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--mr-wb-inset)]">
                  <div className="text-xs text-ap-muted">PLANNED LOAD</div>
                  <div className="text-base font-bold text-[#B83A24] dark:text-[#E05238]">
                    ~{Math.round(todayPlanned.plannedLoad || 0)} TSS
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--mr-wb-inset)]">
                  <div className="text-xs text-ap-muted">TARGET ZONE</div>
                  <div className="text-base font-bold">{todayPlanned.targetZoneSummary || 'Structured'}</div>
                </div>
              </div>
              {todayPlanned.description && (
                <p className="text-sm text-ap-ink dark:text-ap-chalk leading-relaxed">
                  {todayPlanned.description}
                </p>
              )}
              {todayPlanned.workoutSyntax && (
                <pre className="p-3 rounded-xl bg-[var(--mr-wb-inset)] font-mono text-xs whitespace-pre-wrap text-ap-ink dark:text-ap-chalk">
                  {todayPlanned.workoutSyntax}
                </pre>
              )}
            </div>
          ) : !activeActivity || !intervalSummary || !physiology || !provenance ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2">
              <p className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                No sessions match this filter yet.
              </p>
              <button
                type="button"
                onClick={() => setFeedFilter('ALL')}
                className="ap-btn-secondary !min-h-[44px] sm:!min-h-[32px] !px-3.5 !py-1 !text-xs font-semibold"
              >
                Show all sessions
              </button>
            </div>
          ) : (
            <>
              {/* Activity Header Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] shrink-0">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  {/* Desktop Collapse Toggle & Tablet Drawer Trigger */}
                  <button
                    type="button"
                    data-testid="studio-toggle-sidebar-btn"
                    onClick={() => setSidebarOpen((v) => !v)}
                    title="Toggle sessions sidebar ([)"
                    aria-label="Toggle sessions sidebar"
                    className="hidden xl:inline-flex mr-action-quiet !w-7 !h-7 !min-h-[28px] !min-w-[28px] !p-0"
                  >
                    {sidebarOpen ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    data-testid="studio-open-drawer-btn"
                    onClick={() => setDrawerOpen(true)}
                    className="hidden md:inline-flex xl:hidden ap-btn-secondary !min-h-[44px] sm:!min-h-[28px] !px-2.5 !py-0.5 font-mono !text-xs font-bold items-center gap-1"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Sessions</span>
                  </button>

                  {/* Timing / Source Provenance Badge (desktop/tablet; tucked on <768px) */}
                  <span
                    data-testid="studio-provenance-badge"
                    className={`hidden md:inline-flex px-2 py-0.5 rounded-full font-mono text-xs font-bold uppercase ${
                      provenance.tone === 'pine'
                        ? 'bg-[#1E4D36] text-white'
                        : provenance.tone === 'clay'
                          ? 'bg-[#B83A24] text-white'
                          : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                    }`}
                  >
                    {provenance.label}
                  </span>

                  <h1 className="text-[15px] md:text-sm font-bold tracking-tight text-ap-ink dark:text-ap-chalk line-clamp-2 md:truncate md:max-w-[340px] 2xl:max-w-[520px] leading-snug">
                    {activeActivity.quickLog?.customTitle || activeActivity.name}
                  </h1>

                  {(() => {
                    const exec = evaluateActivityExecution(activeActivity, matchedPlanForActive);
                    return (
                      <span
                        data-testid="studio-execution-score-pill"
                        title={exec.tooltip}
                        className={`hidden sm:inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                          exec.tone === 'PRIME'
                            ? 'bg-[#1E4D36]/12 text-[#1E4D36] dark:text-[#34D399]'
                            : exec.tone === 'CAUTION'
                              ? 'bg-[#D97706]/14 text-[#92400E] dark:text-[#FBBF24]'
                              : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {exec.badgeLabel}
                      </span>
                    );
                  })()}

                  {/* SafeSport Viewer & Privacy Context Cue */}
                  {isMinorSafeguarded && (
                    <span
                      data-testid="studio-safesport-shield-pill"
                      className="hidden md:inline-flex px-1.5 py-0.5 rounded bg-[#1E4D36]/12 text-[#1E4D36] dark:text-[#34D399] font-mono text-[11px] font-bold"
                    >
                      {isNonOwnerView ? 'SafeSport · Guardian CC' : 'SafeSport Shield'}
                    </span>
                  )}
                </div>

                {/* Right Action Cluster */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-expanded={mobileMoreOpen}
                    aria-label="More session actions"
                    onClick={() => setMobileMoreOpen((v) => !v)}
                    className="md:hidden min-h-[44px] min-w-[44px] px-3 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer whitespace-nowrap"
                  >
                    More
                  </button>

                  {sevenDayImpactRatio != null && sevenDayImpactRatio >= 1.35 && (
                    <span
                      data-testid="studio-7d-impact-pill"
                      className="hidden md:inline-flex px-2 py-0.5 rounded bg-[#D8FF2A] text-[#121413] font-mono text-[11px] font-extrabold"
                      title="7-day mechanical running impact vs 28-day rolling baseline (ACWR)"
                    >
                      7D IMPACT {sevenDayImpactRatio.toFixed(2)}×
                    </span>
                  )}

                  {!isNonOwnerView && provenance.isStrava && (
                    <span className="hidden md:inline font-mono text-[11px] text-[#FC4C02] font-bold">
                      Powered by Strava
                    </span>
                  )}

                  {/* Compare strictly scoped to self-vs-self (or non-Strava coach comparison) */}
                  {onOpenCompare && !(isNonOwnerView && provenance.isStrava) && (
                    <button
                      type="button"
                      data-testid="studio-compare-btn"
                      onClick={onOpenCompare}
                      className="hidden md:inline-flex ap-btn-secondary !min-h-[44px] sm:!min-h-[28px] !px-2.5 !py-0.5 font-mono !text-xs font-bold"
                      title="Compare against a prior session from the same athlete"
                    >
                      Compare
                    </button>
                  )}

                  {!isNonOwnerView && wsCtx?.handleUpdateActivityQuickLog && (
                    <button
                      type="button"
                      data-testid="studio-exclude-metrics-btn"
                      aria-pressed={Boolean(activeActivity.quickLog?.excludeFromMetrics)}
                      onClick={() => {
                        const prev = activeActivity.quickLog;
                        const nextExcluded = !Boolean(prev?.excludeFromMetrics);
                        wsCtx.handleUpdateActivityQuickLog?.(activeActivity.id, {
                          rpe: prev?.rpe ?? 5,
                          feelRating: prev?.feelRating ?? 'NORMAL',
                          ...(prev || {}),
                          loggedAt: prev?.loggedAt || new Date().toISOString(),
                          excludeFromMetrics: nextExcluded,
                          excludeReason: nextExcluded ? 'Flagged in Studio' : undefined,
                        });
                      }}
                      title="Keep workout visible while excluding bad GPS, stroller, or glitch runs from PRs and totals"
                      className={`hidden md:inline-flex min-h-[44px] sm:min-h-[28px] px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        activeActivity.quickLog?.excludeFromMetrics
                          ? 'bg-[#D97706]/18 text-[#92400E] dark:text-[#FBBF24]'
                          : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                      }`}
                    >
                      {activeActivity.quickLog?.excludeFromMetrics ? 'Excluded · Restore' : 'Exclude'}
                    </button>
                  )}

                  {compactSplit && onExpandFullStudio && (
                    <button
                      type="button"
                      data-testid="studio-expand-full-btn"
                      onClick={onExpandFullStudio}
                      aria-label="Expand to Full Session Studio"
                      title="Expand to Full Session Studio"
                      className="mr-action-quiet !min-h-[44px] !min-w-[44px] sm:!min-h-[28px] sm:!min-w-[28px] !px-2 !py-0.5 font-mono !text-xs font-bold"
                    >
                      ⤢
                    </button>
                  )}

                  {/* Coach-only Today Plan adjustment CTA when inspecting a roster athlete */}
                  {!compactSplit && isCoachMode && isNonOwnerView && (
                    <button
                      type="button"
                      data-testid="studio-primary-cta"
                      onClick={() => {
                        if (onOpenTodayPlanEditor) {
                          onOpenTodayPlanEditor();
                        } else {
                          setShowingTodayPlan(true);
                        }
                      }}
                      className="ap-btn-primary !min-h-[44px] sm:!min-h-[28px] !px-3 !py-0.5 !text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <span>Adjust Today&apos;s Plan</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Activity Earned Badge Stamps strip (shows PRs & badges unlocked on this workout) */}
              {!isNonOwnerView && activityEarnedBadges.length > 0 && (
                <div
                  data-testid="activity-earned-badges-strip"
                  className="flex flex-wrap items-center gap-1.5 px-3.5 py-1.5 border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)]/60 shrink-0"
                >
                  <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93] mr-1">
                    Earned here
                  </span>
                  {activityEarnedBadges.map((ev) => (
                    <span
                      key={ev.def.id}
                      title={`${ev.def.name} · ${ev.tierLabel || 'Mark'}${ev.metricHighlight ? ` (${ev.metricHighlight})` : ''}`}
                      className="inline-flex items-center gap-1 pr-2 pl-0.5 py-0.5 rounded-full bg-white/90 dark:bg-[#1E2220] border border-[#DDD8CC] dark:border-[#2C312E] text-[10.5px] font-semibold text-[#121413] dark:text-[#F6F3EC]"
                    >
                      <CraftBadgeEmblem
                        kind={ev.def.emblemKind}
                        accentHex={ev.def.accentHex}
                        unlocked={true}
                        tier={ev.tier}
                        earnedCurrentYear={ev.earnedCurrentYear}
                        size={20}
                      />
                      <span className="truncate max-w-[130px]">{ev.def.name}</span>
                      {ev.metricHighlight && (
                        <span className="font-mono text-[9.5px] text-[#B83A24] dark:text-[#D8FF2A] tabular-nums">
                          {ev.metricHighlight}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {/* Mobile More Sheet Strip (<768px): keeps Sessions, Compare, Exclude tucked calmly */}
              {mobileMoreOpen && (
                <div className="md:hidden flex flex-wrap items-center gap-2 px-3 py-2 border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      setDrawerOpen(true);
                    }}
                    className="ap-btn-secondary !min-h-[44px] !px-3.5 text-xs font-semibold"
                  >
                    Sessions
                  </button>
                  {onOpenCompare && !(isNonOwnerView && provenance.isStrava) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMoreOpen(false);
                        onOpenCompare();
                      }}
                      className="ap-btn-secondary !min-h-[44px] !px-3.5 text-xs font-semibold"
                    >
                      Compare
                    </button>
                  )}
                  {!isNonOwnerView && wsCtx?.handleUpdateActivityQuickLog && (
                    <button
                      type="button"
                      aria-pressed={Boolean(activeActivity.quickLog?.excludeFromMetrics)}
                      onClick={() => {
                        const prev = activeActivity.quickLog;
                        const nextExcluded = !Boolean(prev?.excludeFromMetrics);
                        wsCtx.handleUpdateActivityQuickLog?.(activeActivity.id, {
                          rpe: prev?.rpe ?? 5,
                          feelRating: prev?.feelRating ?? 'NORMAL',
                          ...(prev || {}),
                          loggedAt: prev?.loggedAt || new Date().toISOString(),
                          excludeFromMetrics: nextExcluded,
                          excludeReason: nextExcluded ? 'Flagged in Studio' : undefined,
                        });
                        setMobileMoreOpen(false);
                      }}
                      className="ap-btn-secondary !min-h-[44px] !px-3.5 text-xs font-semibold"
                    >
                      {activeActivity.quickLog?.excludeFromMetrics ? 'Restore run' : 'Exclude run'}
                    </button>
                  )}
                </div>
              )}

              {/* Single-Row Dense KPI Ribbon (Desktop 6/9 cells; Mobile 4 serene full-label Domus stats + Pro disclosure) */}
              <div
                data-testid="studio-kpi-ribbon"
                data-tour-anchor="activities-kpi-ribbon"
                className="shrink-0"
              >
                {/* Mobile (<768px): 4 serene full-label Domus stats + 1 calm takeaway + collapsed Pro metrics */}
                <div className="md:hidden px-3.5 py-3.5 border-b border-[var(--mr-wb-hairline)] space-y-3 bg-[var(--mr-wb-surface)]">
                  {(() => {
                    const isTrackOrRace = provenance.isTrackOrRace;
                    const primaryStats = [
                      {
                        label: 'Distance',
                        value: formatTrackExactDistance(
                          activeActivity.distanceMeters || 0,
                          distanceUnit,
                          isTrackOrRace
                        ),
                      },
                      {
                        label: 'Time',
                        value: formatStopwatch(activeActivity.movingTimeSecs || 0),
                      },
                      {
                        label: activeActivity.sportCategory === 'Cycling' ? 'Avg Speed' : 'Pace',
                        value:
                          activeActivity.sportCategory === 'Cycling'
                            ? formatCyclingSpeed(activeActivity.avgPaceSecsPerKm, distanceUnit)
                            : formatSplitPaceForUnit(
                                activeActivity.avgPaceSecsPerKm,
                                isTrackOrRace ? '400m' : distanceUnit === 'mi' ? 'mi' : 'km'
                              ),
                      },
                      physiology.hasRealHr
                        ? {
                            label: 'Avg HR',
                            value: `${Math.round(activeActivity.avgHr)} bpm`,
                          }
                        : {
                            label: 'Effort',
                            value:
                              (activeActivity.trainingLoad || 0) >= 85
                                ? 'Hard'
                                : (activeActivity.trainingLoad || 0) >= 50
                                  ? 'Steady'
                                  : 'Easy',
                          },
                    ];
                    const calmTakeaway =
                      physiology.paHrValid && physiology.paHrPct !== undefined
                        ? physiology.paHrPct <= 5
                          ? 'Steady heart rate from start to finish.'
                          : 'Heart rate rose slightly in the second half.'
                        : intervalSummary.repDriftLabel
                          ? 'Even pacing across your hard efforts today.'
                          : activeActivity.trainingLoad >= 85
                            ? 'A strong, demanding session—prioritize recovery.'
                            : 'Smooth, controlled effort logged.';
                    const elevText =
                      !isTrackOrRace && physiology.hasRealElev
                        ? `+${Math.round(
                            distanceUnit === 'mi'
                              ? (activeActivity.elevationGainMeters || 0) * 3.28084
                              : activeActivity.elevationGainMeters || 0
                          )} ${distanceUnit === 'mi' ? 'ft' : 'm'} climb`
                        : null;
                    const proCells = kpiCells.filter(
                      (c) =>
                        c.k !== 'Distance' &&
                        c.k !== 'Moving' &&
                        c.k !== 'Time' &&
                        c.k !== 'Official Time'
                    );
                    return (
                      <>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-3.5 tabular-nums">
                          {primaryStats.map((st) => (
                            <div key={st.label} className="min-w-0">
                              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-ap-muted dark:text-ap-muted-dark">
                                {st.label}
                              </div>
                              <div className="font-display font-bold text-[22px] leading-tight text-ap-ink dark:text-ap-chalk mt-0.5">
                                {st.value}
                              </div>
                            </div>
                          ))}
                        </div>
                        <p className="text-[12.5px] text-ap-muted dark:text-ap-muted-dark leading-snug pt-2 border-t border-[var(--mr-wb-hairline)]">
                          {calmTakeaway}
                          {elevText ? ` · ${elevText}` : ''}
                          {physiology.hasRealCadence
                            ? ` · ${Math.round(activeActivity.avgCadence || 0)} steps/min`
                            : ''}
                        </p>
                        {proCells.length > 0 && (
                          <details className="group pt-1">
                            <summary className="min-h-[44px] flex items-center justify-between text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer list-none select-none">
                              <span>Pro metrics</span>
                              <span className="font-mono text-[11px] text-ap-muted group-open:hidden">Show</span>
                              <span className="font-mono text-[11px] text-ap-muted hidden group-open:inline">Hide</span>
                            </summary>
                            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pb-1 pt-2 border-t border-[var(--mr-wb-hairline)] tabular-nums">
                              {proCells.map((cell) => (
                                <div key={`pro-${cell.k}`} className="min-w-0">
                                  <div className="text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark">
                                    {cell.k}
                                  </div>
                                  <div className="font-mono text-[13px] font-bold text-ap-ink dark:text-ap-chalk">
                                    {cell.v}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </>
                    );
                  })()}
                </div>

                {/* Desktop (>=768px): Full granular KPI ribbon preserved (outer wrapper avoids .mr-wb-kpi-ribbon display:grid override) */}
                <div className="hidden md:block">
                  <div className="mr-wb-kpi-ribbon">
                    {kpiCells.map((cell) => (
                      <div key={cell.k} className="mr-wb-kpi-cell">
                        <span className="mr-wb-kpi-k inline-flex items-center gap-1">
                          <span className="truncate">{cell.k}</span>
                          <ChartInfoTooltip
                            title={cell.k}
                            whatItMeasures={cell.tip}
                            benchmarks="Grounded directly in your synced workout telemetry."
                            coachingAction="Click any interval row below to inspect split-level values."
                          />
                        </span>
                        <span
                          className={`mr-wb-kpi-v ${
                            cell.tone === 'clay'
                              ? 'text-[#B83A24] dark:text-[#E05238]'
                              : cell.tone === 'pine'
                                ? 'text-[#1E4D36] dark:text-[#34D399]'
                                : 'text-ap-ink dark:text-ap-chalk'
                          }`}
                        >
                          {cell.v}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Synchronized Multi-Stream Telemetry Chart (or Discrete Lap Step-Timeline) */}
              <div data-tour-anchor="activities-stream-chart" className="shrink-0">
                <StudioTelemetryChart
                  activity={activeActivity}
                  intervals={intervalSummary.rows}
                  physiology={physiology}
                  athleteProfile={athleteProfile}
                  distanceUnit={distanceUnit}
                  splitUnit={splitUnit}
                  selectedIntervalId={selectedIntervalId}
                  onSelectInterval={setSelectedIntervalId}
                  targetPaceSecsPerKm={intervalSummary.targetPaceSecsPerKm}
                  onHoverStreamIndex={setActiveStreamIndex}
                />
              </div>

              {/* Unclipped 3-Pane Lower Hairline Split (2-col on tablet, 3-col on >=1280px) */}
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1fr] divide-y lg:divide-y-0 lg:divide-x divide-[var(--mr-wb-hairline)]">
                {/* Pane 1: Interactive Detected Intervals & Split-Unit Toggle */}
                <div
                  data-tour-anchor="activities-intervals-table"
                  className="flex flex-col min-w-0 min-h-[220px] xl:min-h-0"
                >
                  <div className="mr-wb-pane-hdr shrink-0">
                    <span className="mr-wb-pane-title truncate">
                      Intervals ({intervalSummary.workRows.length} Work)
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {/* Source Toggle */}
                      <select
                        aria-label="Interval detection source"
                        value={intervalSource}
                        onChange={(e) => setIntervalSource(e.target.value as IntervalSourceMode)}
                        className="mr-input !w-auto min-h-[44px] sm:min-h-[26px] !px-2 !py-0.5 !text-xs font-medium cursor-pointer"
                      >
                        <option value="AUTO">Auto</option>
                        <option value="LAPS">Laps</option>
                        <option value="PLANNED">Plan</option>
                      </select>

                      {/* Metric/Imperial Split Unit Switcher (/400m | /200m | /km | /mi) */}
                      <div
                        role="group"
                        aria-label="Split pace unit"
                        className="mr-pill-group !p-0.5"
                      >
                        {(['400m', '200m', 'km', 'mi'] as const).map((u) => (
                          <button
                            key={u}
                            type="button"
                            data-testid={`studio-split-unit-${u}`}
                            aria-pressed={splitUnit === u}
                            onClick={() => setSplitUnit(u)}
                            className="mr-pill-btn !min-h-[44px] sm:!min-h-[24px] !px-2 !py-0.5 !text-xs font-mono"
                          >
                            /{u}
                          </button>
                        ))}
                      </div>

                      {selectedIntervalId && (
                        <button
                          type="button"
                          onClick={() => setSelectedIntervalId(null)}
                          className="mr-action-quiet !min-h-[44px] sm:!min-h-[24px] !px-2 !py-0.5 font-mono !text-xs font-bold"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-auto overscroll-contain">
                    <table className="mr-wb-dense-table" data-testid="studio-intervals-table">
                      <thead>
                        <tr>
                          <th>Interval</th>
                          <th>Dist</th>
                          <th>Time</th>
                          <th>/{splitUnit}</th>
                          {intervalSummary.targetPaceSecsPerKm && <th>Δ Tgt</th>}
                          {physiology.hasRealHr && <th>HR</th>}
                          {physiology.hasRealPower && <th>Pwr</th>}
                          <th>Z</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const validPaces = intervalSummary.rows
                            .map((r) => r.paceSecsPerKm)
                            .filter((p): p is number => typeof p === 'number' && p > 0);
                          const minP = validPaces.length ? Math.min(...validPaces) : 200;
                          const maxP = validPaces.length ? Math.max(...validPaces) : 340;
                          const spanP = Math.max(10, maxP - minP);
                          return intervalSummary.rows.map((iv) => {
                            const isSel = selectedIntervalId === iv.id;
                            const barPct =
                              iv.paceSecsPerKm && iv.paceSecsPerKm > 0
                                ? Math.max(
                                    18,
                                    Math.min(100, Math.round(((maxP - iv.paceSecsPerKm) / spanP) * 82 + 18))
                                  )
                                : 0;
                            return (
                              <tr
                                key={iv.id}
                                data-work={iv.isWork ? 'true' : 'false'}
                                data-selected={isSel ? 'true' : 'false'}
                                data-testid={`studio-interval-row-${iv.id}`}
                                onClick={() => setSelectedIntervalId(isSel ? null : iv.id)}
                              >
                                <td className="font-semibold text-ap-ink dark:text-ap-chalk max-w-[110px] truncate">
                                  {iv.label}
                                </td>
                                <td>
                                  {formatTrackExactDistance(
                                    iv.distanceMeters,
                                    distanceUnit,
                                    provenance.isTrackOrRace
                                  )}
                                </td>
                                <td>{formatStopwatch(iv.durationSecs)}</td>
                                <td className={iv.isWork ? 'font-bold text-[#B83A24] dark:text-[#E05238]' : ''}>
                                  <div className="flex flex-col items-end gap-0.5">
                                    <span>
                                      {activeActivity.sportCategory === 'Cycling'
                                        ? formatCyclingSpeed(iv.paceSecsPerKm, distanceUnit)
                                        : formatSplitPaceForUnit(iv.paceSecsPerKm, splitUnit)}
                                    </span>
                                    {barPct > 0 && (
                                      <span className="w-12 h-1 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden block">
                                        <span
                                          className="block h-full rounded-full"
                                          style={{
                                            width: `${barPct}%`,
                                            backgroundColor: iv.isWork ? '#B83A24' : '#0D9488',
                                          }}
                                        />
                                      </span>
                                    )}
                                  </div>
                                </td>
                              {intervalSummary.targetPaceSecsPerKm && (
                                <td
                                  className={
                                    iv.targetDeltaSecs == null
                                      ? 'text-ap-muted'
                                      : Math.abs(iv.targetDeltaSecs) <= 4
                                        ? 'text-[#1E4D36] dark:text-[#34D399] font-bold'
                                        : 'text-[#B83A24] dark:text-[#E05238] font-bold'
                                  }
                                >
                                  {iv.targetDeltaSecs == null
                                    ? '—'
                                    : `${iv.targetDeltaSecs > 0 ? '+' : ''}${iv.targetDeltaSecs}s`}
                                </td>
                              )}
                              {physiology.hasRealHr && <td>{iv.avgHr ?? '—'}</td>}
                              {physiology.hasRealPower && <td>{iv.avgWatts ?? '—'}</td>}
                              <td>
                                <span
                                  className={`px-1 py-0.5 rounded font-bold text-[11px] ${
                                    iv.zoneLabel === 'Z4' || iv.zoneLabel === 'Z5'
                                      ? 'bg-[#B83A24]/15 text-[#B83A24] dark:text-[#E05238]'
                                      : 'bg-[#1E4D36]/12 text-[#1E4D36] dark:text-[#34D399]'
                                  }`}
                                >
                                  {iv.zoneLabel}
                                </span>
                              </td>
                            </tr>
                            );
                          });
                        })()}
                      </tbody>
                    </table>
                  </div>

                  {/* Pinned Work Avg / Recovery Avg Footer */}
                  {intervalSummary.workRows.length > 0 && (
                    <div className="shrink-0 px-2.5 py-1 border-t border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] font-mono text-[11px] flex items-center justify-between gap-2 tabular-nums">
                      <span className="font-bold text-[#B83A24] dark:text-[#E05238]">
                        Work Avg: {formatSplitPaceForUnit(intervalSummary.workAvgPaceSecsPerKm, splitUnit)}
                        {intervalSummary.workAvgHr ? ` · ${Math.round(intervalSummary.workAvgHr)} bpm` : ''}
                      </span>
                      {intervalSummary.recoveryAvgPaceSecsPerKm && (
                        <span className="text-ap-muted dark:text-ap-muted-dark">
                          Rec: {formatSplitPaceForUnit(intervalSummary.recoveryAvgPaceSecsPerKm, splitUnit)}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Pane 2: Unclipped Top-Pinned Check-In + Zones + Physiology / Coach Notes */}
                <div
                  data-tour-anchor="activities-checkin-zones"
                  className="flex flex-col min-w-0 min-h-[220px] xl:min-h-0"
                >
                  <div className="mr-wb-pane-hdr shrink-0">
                    <span className="mr-wb-pane-title">Check-In &amp; Zones</span>
                    <div className="mr-pill-group !p-0.5">
                      {physiology.hasRealHr && (
                        <button
                          type="button"
                          aria-pressed={zoneTab === 'HR'}
                          onClick={() => setZoneTab('HR')}
                          className="mr-pill-btn !px-2 !py-0.5 !text-[11px]"
                        >
                          HR
                        </button>
                      )}
                      <button
                        type="button"
                        aria-pressed={zoneTab === 'PACE'}
                        onClick={() => setZoneTab('PACE')}
                        className="mr-pill-btn !px-2 !py-0.5 !text-[11px]"
                      >
                        Pace
                      </button>
                      {physiology.hasRealPower && (
                        <button
                          type="button"
                          aria-pressed={zoneTab === 'POWER'}
                          onClick={() => setZoneTab('POWER')}
                          className="mr-pill-btn !px-2 !py-0.5 !text-[11px]"
                        >
                          Power
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 space-y-2.5">
                    {/* TOP-PINNED Unclipped 1-10 RPE + Legs + Pain Check-In Strip */}
                    {!hideWellnessForPrivacy && !isNonOwnerView && (
                      <div
                        data-testid="studio-rpe-checkin-strip"
                        className="pb-2 border-b border-[var(--mr-wb-hairline)] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-ap-muted dark:text-ap-muted-dark">
                            Session RPE
                          </span>
                          <span className="font-mono font-semibold tabular-nums ap-text-brand">
                            {rpeValue}/10 · {legFeel === 'FRESH' ? 'Fresh' : legFeel === 'HEAVY' ? 'Weak' : 'Normal'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                            <button
                              key={n}
                              type="button"
                              data-testid={`studio-rpe-dot-${n}`}
                              onClick={() => setRpeValue(n)}
                              className={`flex-1 min-h-[44px] sm:min-h-[28px] rounded-full font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                                rpeValue === n
                                  ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)]'
                                  : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-surface)]'
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1">
                            <div className="mr-pill-group !p-0.5">
                              {(['FRESH', 'NORMAL', 'HEAVY'] as const).map((lf) => (
                                <button
                                  key={lf}
                                  type="button"
                                  aria-pressed={legFeel === lf}
                                  onClick={() => setLegFeel(lf)}
                                  className="mr-pill-btn !min-h-[44px] sm:!min-h-[26px] !px-2.5 !py-0.5 !text-xs"
                                >
                                  {lf === 'FRESH' ? 'Fresh' : lf === 'HEAVY' ? 'Weak' : 'Normal'}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={() => setPainOpen((p) => !p)}
                              className={`min-h-[44px] sm:min-h-[26px] px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                                painOpen
                                  ? 'bg-[var(--ap-school-accent,#B83A24)] text-[var(--ap-school-accent-ink,#FFFFFF)]'
                                  : 'bg-[var(--mr-wb-inset)] text-ap-muted hover:text-ap-ink dark:hover:text-ap-chalk'
                              }`}
                            >
                              + Pain
                            </button>
                          </div>
                          {onRecordSessionCheckIn && (
                            <button
                              type="button"
                              data-testid="studio-save-checkin-btn"
                              onClick={() => void handleSaveQuickCheckIn(false)}
                              className="ap-btn-primary !min-h-[44px] sm:!min-h-[26px] !px-3 !py-0.5 !text-xs font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                          )}
                        </div>
                        {painOpen && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {PAIN_CHIPS.map((chip) => (
                              <button
                                key={chip.id}
                                type="button"
                                onClick={() => setPainArea(chip.id)}
                                className={`min-h-[44px] sm:min-h-[26px] px-2.5 py-0.5 rounded-full font-mono text-xs cursor-pointer transition-colors ${
                                  painArea === chip.id
                                    ? 'bg-[#B83A24] text-white'
                                    : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-surface)]'
                                }`}
                              >
                                {chip.label}
                              </button>
                            ))}
                            {onRecordSessionCheckIn && (
                              <button
                                type="button"
                                onClick={() => void handleSaveQuickCheckIn(true)}
                                className="ml-auto ap-btn-secondary !min-h-[44px] sm:!min-h-[26px] !px-3 !py-0.5 font-mono !text-xs font-bold !bg-[#D8FF2A] !text-[#121413]"
                              >
                                Swap Tomorrow → Z2 Bike
                              </button>
                            )}
                          </div>
                        )}
                        {activeGearChoices.length > 0 && onUpdateActivityGear && (
                          <div className="flex items-center gap-2 pt-1">
                            <label
                              htmlFor="studio-gear-used-select"
                              className="font-mono text-xs font-bold uppercase tracking-wider text-ap-muted shrink-0"
                            >
                              Gear Used
                            </label>
                            <select
                              id="studio-gear-used-select"
                              data-testid="studio-gear-used-select"
                              value={activeActivity.quickLog?.gearId || activeActivity.gearId || ''}
                              onChange={(e) =>
                                onUpdateActivityGear(
                                  activeActivity.id,
                                  e.target.value ? e.target.value : null
                                )
                              }
                              className="mr-input flex-1 min-w-0 !px-2 !py-1 font-mono !text-xs cursor-pointer"
                            >
                              <option value="">No gear selected</option>
                              {activeGearChoices.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.name} ({g.type === 'BIKE' ? 'Bike' : 'Shoe'})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        {checkInSavedMsg && (
                          <div className="font-mono text-[11px] text-[#1E4D36] dark:text-[#34D399] font-bold">
                            {checkInSavedMsg}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Canonical DESIGN.md Zone Distribution Bars */}
                    <div>
                      <div className="font-mono text-[11px] font-bold uppercase text-ap-muted dark:text-ap-muted-dark mb-1">
                        {zoneTab === 'HR'
                          ? 'Heart Rate Zones'
                          : zoneTab === 'PACE'
                            ? 'Pace Zones'
                            : 'Power Zones'}
                      </div>
                      {zoneRows.length > 0 ? (
                        zoneRows.map((zr) => (
                          <div key={zr.z} className="mr-wb-zone-row">
                            <span className="font-bold">{zr.z}</span>
                            <span className="text-ap-muted dark:text-ap-muted-dark truncate">{zr.range}</span>
                            <div className="h-2 rounded-sm bg-[var(--mr-wb-inset)] overflow-hidden">
                              <div
                                className="h-full rounded-sm"
                                style={{ width: `${Math.max(2, zr.pct)}%`, backgroundColor: zr.color }}
                              />
                            </div>
                            <span className="text-right font-semibold">{zr.mins}</span>
                            <span className="text-right text-ap-muted dark:text-ap-muted-dark">{zr.pct}%</span>
                          </div>
                        ))
                      ) : (
                        <div className="font-mono text-[11px] text-ap-muted">
                          Zone breakdown populates when time-in-zone streams are synced.
                        </div>
                      )}
                    </div>

                    {/* Physiology & Durability Diagnostics (Simple vs Pro) */}
                    <div className="border-t border-[var(--mr-wb-hairline)] pt-2">
                      {plainLanguageMode ? (
                        <p className="text-xs text-ap-ink dark:text-ap-chalk leading-snug">
                          {physiology.simpleSummaryLine}
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
                          {intervalSummary.repDriftLabel && (
                            <div className="flex justify-between">
                              <span className="text-ap-muted">Rep 1→N Drift</span>
                              <strong className="text-[#1E4D36] dark:text-[#34D399]">
                                {intervalSummary.repDriftLabel}
                              </strong>
                            </div>
                          )}
                          {physiology.reserveDepletionPct != null && (
                            <div className="flex justify-between">
                              <span className="text-ap-muted">{physiology.reserveLabel}</span>
                              <strong>-{physiology.reserveDepletionPct}%</strong>
                            </div>
                          )}
                          {physiology.hasRealCadence && (
                            <div className="flex justify-between">
                              <span className="text-ap-muted">Avg Cadence</span>
                              <strong>
                                {Math.round(activeActivity.avgCadence || 0)}{' '}
                                <span className="md:hidden">steps/min</span>
                                <span className="hidden md:inline">spm</span>
                              </strong>
                            </div>
                          )}
                          {intervalSummary.workAvgPaceSecsPerKm && (
                            <div className="flex justify-between">
                              <span className="text-ap-muted">Work Avg</span>
                              <strong>{formatSplitPaceForUnit(intervalSummary.workAvgPaceSecsPerKm, splitUnit)}</strong>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Inline Coach Feedback Composer with SafeSport Guardian CC Lock */}
                    {isCoachMode && onAddCoachComment && (
                      <div className="border-t border-[var(--mr-wb-hairline)] pt-2 space-y-1.5">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-bold uppercase text-ap-muted">Coach Note</span>
                          {isMinorSafeguarded && (
                            <span className="px-1.5 py-0.5 rounded bg-[#1E4D36]/12 text-[#1E4D36] dark:text-[#34D399] font-bold">
                              Guardian CC Active
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {COACH_QUICK_CHIPS.map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => setCoachNoteDraft(chip)}
                              className="mr-action-quiet !min-h-[44px] sm:!min-h-[26px] !px-2.5 !py-0.5 bg-[var(--mr-wb-inset)] font-mono !text-xs"
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={coachNoteDraft}
                            onChange={(e) => setCoachNoteDraft(e.target.value)}
                            placeholder="Leave split feedback..."
                            className="mr-input flex-1 min-w-0 !px-2.5 !py-1 !text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSendCoachNote()}
                            className="ap-btn-primary !min-h-[44px] sm:!min-h-[30px] !px-3.5 !py-1 font-mono !text-xs font-bold"
                          >
                            Send
                          </button>
                        </div>
                        {coachNoteSentMsg && (
                          <div className="font-mono text-[11px] text-[#1E4D36] dark:text-[#34D399] font-bold">
                            {coachNoteSentMsg}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Pane 3: Mode-Aware [ Splits | Oval | Map ] */}
                <div className="min-w-0 min-h-[220px] xl:min-h-0 lg:col-span-2 xl:col-span-1">
                  <StudioModeAwareRightPane
                    activity={activeActivity}
                    intervalSummary={intervalSummary}
                    physiology={physiology}
                    provenance={provenance}
                    athleteProfile={athleteProfile}
                    distanceUnit={distanceUnit}
                    splitUnit={splitUnit}
                    selectedIntervalId={selectedIntervalId}
                    onSelectInterval={setSelectedIntervalId}
                    activeStreamIndex={activeStreamIndex}
                    isNonOwnerView={isNonOwnerView}
                    isMinorSafeguarded={isMinorSafeguarded}
                    hideGpsForPrivacy={hideGpsForPrivacy}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
