import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  Activity,
  ArrowsLeftRight,
  Bike,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Dumbbell,
  FileText,
  Flame,
  Footprints,
  Heart,
  MapPin,
  Moon,
  Plus,
  ShareNetwork,
  Sliders,
  Sparkles,
  Timer,
  Trash2,
  Trophy,
  Waves,
  X,
} from "./icons/PhosphorIcons";
import {
  AthleteProfile,
  DistanceUnit,
  EnvironmentFilter,
  PlannedWorkoutEvent,
  PracticeVenueCategory,
  SportCategory,
  TargetGoal,
  TeamSummaryWithRole,
  TrackWorkoutSpec,
  UnifiedActivity,
  UnifiedWellnessDay,
  WorkoutSessionSlot,
} from '../types';
import { useOptionalTeamCoach } from '../contexts/TeamCoachContext';
import { formatDistance, formatPace } from '../utils/formatters';
import { getLocalDateIso } from '../utils/dateIso';
import {
  formatSessionLogisticsLine,
  sortPlannedEventsChronologically,
} from '../utils/workoutScheduleUtils';
import { ChartInfoTooltip } from './ChartInfoTooltip';
import { CalendarWatchPushItems } from './calendar/CalendarWatchPushItems';
import { PageGuideTrigger } from './ui/PageGuideTrigger';
import { VisualWorkoutBuilder } from './VisualWorkoutBuilder';
import {
  inferTrackWorkoutSpecFromPlannedEvent,
  stageWorkoutInTracksideStopwatch,
} from '../hooks/useTracksideStopwatch';
import { INTERVALS_EFFORT_ZONES } from '../utils/workoutParser';
import {
  WEEKDAYS,
  SHORT_WEEKDAYS,
  MONTH_NAMES,
  buildDayPlannedEffortStripe,
  getIsoWeekNumber,
  formatIntervalsDayHeader,
  formatCompactDuration,
  formatSleepHm,
  formatPaceWithUnit,
  buildActivityEffortPresentation,
  getSportHeaderColor,
  type DayPlannedEffortStripe,
  type EffortSlice,
  type ActivityEffortPresentation,
  type HoveredPrescriptionTooltipData,
} from './calendar/calendarEffortUtils';
import { CalendarMobileAgenda } from './calendar/CalendarMobileAgenda';
import { CalendarPlannedTooltip } from './calendar/CalendarPlannedTooltip';
import { CalendarCopyWeekPopover } from './calendar/CalendarCopyWeekPopover';
import { MobileBottomSheet } from './MobileBottomSheet';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import {
  buildCopiedWeekBatchItems,
  buildReschedulePlannedEventPatch,
  getCalendarDragPayload,
  setCalendarDragPayload,
} from './calendar/calendarDragAndWeekCopyUtils';
import type { PlannedEventBatchItem } from './GoalsView';

const TeamCalendarSubscribeButton = lazyWithRetry(
  () =>
    import('./calendar/TeamCalendarSubscribeButton').then((m) => ({
      default: m.TeamCalendarSubscribeButton,
    })),
  { chunkKey: 'TeamCalendarSubscribeButton', restoreTab: 'calendar' }
);

export { INTERVALS_EFFORT_ZONES };
export type { DayPlannedEffortStripe, EffortSlice, ActivityEffortPresentation };

interface CalendarViewProps {
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents: PlannedWorkoutEvent[];
  targetGoals?: TargetGoal[];
  envFilter: EnvironmentFilter;
  selectedSport: SportCategory | 'ALL';
  onSelectSport?: (sport: SportCategory | 'ALL') => void;
  distanceUnit: DistanceUnit;
  athleteFtp: number;
  athleteProfile?: AthleteProfile;
  onSelectActivity: (activity: UnifiedActivity) => void;
  onCreatePlannedEvent: (event: {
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
    replaceExistingDate?: boolean;
  }) => Promise<void>;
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
  onDeletePlannedEvent: (id: string) => Promise<void>;
  onDeletePlanBlock?: (planBlockId: string) => Promise<void>;
  onBatchCreatePlannedEvents?: (
    events: PlannedEventBatchItem[],
    clearFutureEvents?: boolean
  ) => Promise<void>;
  onOpenTodayWorkout?: () => void;
  onOpenAthleteProfileModal?: () => void;
  onOpenGoalsArchitect?: () => void;
  onOpenOfficialRaceModal?: () => void;
  onOpenCoachWithPrompt: (prompt: string) => void;
  onOpenTracksideStopwatch?: () => void;
  activeTeam?: TeamSummaryWithRole | null;
  isSampleDemoMode?: boolean;
}


const CalendarViewInner: React.FC<CalendarViewProps> = ({
  activities,
  wellnessDays,
  plannedEvents,
  targetGoals = [],
  envFilter,
  selectedSport,
  onSelectSport,
  distanceUnit,
  athleteFtp,
  athleteProfile,
  onSelectActivity,
  onCreatePlannedEvent,
  onUpdatePlannedEvent,
  onDeletePlannedEvent,
  onDeletePlanBlock,
  onBatchCreatePlannedEvents,
  onOpenTodayWorkout,
  onOpenAthleteProfileModal,
  onOpenGoalsArchitect,
  onOpenOfficialRaceModal,
  onOpenCoachWithPrompt,
  onOpenTracksideStopwatch,
  activeTeam: activeTeamProp,
  isSampleDemoMode = false,
}) => {
  const teamCtx = useOptionalTeamCoach();
  const effectiveActiveTeam = activeTeamProp ?? teamCtx?.activeTeam ?? null;

  const athleteOpenRtpCase = useMemo(() => {
    const cases = effectiveActiveTeam?.injuryCases || [];
    if (cases.length === 0) return null;
    return (
      cases.find(
        (c) =>
          c.membershipId === effectiveActiveTeam?.myMembershipId &&
          (c.rtpStage === 'OUT' || c.rtpStage === 'MODIFIED')
      ) || null
    );
  }, [effectiveActiveTeam?.injuryCases, effectiveActiveTeam?.myMembershipId]);
  const [sportFilter, setSportFilter] = useState<SportCategory | 'ALL'>(selectedSport);
  const [calendarSearchQuery, setCalendarSearchQuery] = useState<string>('');
  useEffect(() => {
    setSportFilter(selectedSport);
  }, [selectedSport]);

  const [cardDensity, setCardDensity] = useState<'intervals' | 'compact'>('intervals');
  const [mobileLayout, setMobileLayout] = useState<'agenda' | 'grid'>('agenda');
  const [showDayEffortStripe, setShowDayEffortStripe] = useState<boolean>(true);
  const [showCellWellness, setShowCellWellness] = useState<boolean>(false);
  const [hoveredPrescription, setHoveredPrescription] = useState<HoveredPrescriptionTooltipData | null>(null);

  const todayIso = useMemo(() => getLocalDateIso(), []);

  // Default to the month of the most recent activity, or the upcoming planBlock month if activities lie in an earlier month
  const initialDate = useMemo(() => {
    const firstUpcomingBlock = plannedEvents
      .filter((e) => Boolean(e.planBlockId) && e.date.slice(0, 10) >= todayIso)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (activities.length > 0) {
      const latestStr = activities[0].startDateLocal.slice(0, 10);
      const [y, m] = latestStr.split('-').map(Number);
      if (y && m) {
        const latestYm = `${y}-${String(m).padStart(2, '0')}`;
        const hasPlannedInLatestMonth = plannedEvents.some(
          (e) => Boolean(e.planBlockId) && e.date.slice(0, 7) === latestYm
        );
        if (firstUpcomingBlock && !hasPlannedInLatestMonth) {
          const [by, bm] = firstUpcomingBlock.date.slice(0, 10).split('-').map(Number);
          if (by && bm) return { year: by, month: bm - 1 };
        }
        return { year: y, month: m - 1 };
      }
    }
    if (firstUpcomingBlock) {
      const [by, bm] = firstUpcomingBlock.date.slice(0, 10).split('-').map(Number);
      if (by && bm) return { year: by, month: bm - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [activities, plannedEvents, todayIso]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  // Workout Builder Modal State
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [editingPlannedEvent, setEditingPlannedEvent] = useState<PlannedWorkoutEvent | null>(null);
  const [pendingClearBlockConfirm, setPendingClearBlockConfirm] = useState(false);
  const [isClearingBlock, setIsClearingBlock] = useState(false);
  const [isViewOptionsOpen, setIsViewOptionsOpen] = useState(false);
  const viewOptionsRef = useRef<HTMLDivElement>(null);
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isMobileToolsOpen, setIsMobileToolsOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [pendingDeletePlannedId, setPendingDeletePlannedId] = useState<string | null>(null);
  const [draggingEventId, setDraggingEventId] = useState<string | null>(null);
  const [dragOverDateStr, setDragOverDateStr] = useState<string | null>(null);
  const [copyWeekIndex, setCopyWeekIndex] = useState<number | null>(null);
  const [movingEventId, setMovingEventId] = useState<string | null>(null);
  const [moveTargetDate, setMoveTargetDate] = useState<string>('');
  const [watchPushBanner, setWatchPushBanner] = useState<{
    text: string;
    tone: 'ok' | 'warn';
  } | null>(null);
  const builderDialogRef = useRef<HTMLDivElement>(null);

  const activePlanBlock = useMemo(() => {
    const found = plannedEvents.find((e) => Boolean(e.planBlockId));
    if (!found?.planBlockId) return null;
    const count = plannedEvents.filter((e) => e.planBlockId === found.planBlockId).length;
    return {
      id: found.planBlockId,
      name: found.planBlockName || 'Training Plan Block',
      count,
    };
  }, [plannedEvents]);

  const handleLaunchPlannedInStopwatch = (ev: PlannedWorkoutEvent) => {
    const spec = inferTrackWorkoutSpecFromPlannedEvent(ev);
    if (!spec) return;
    stageWorkoutInTracksideStopwatch({ title: ev.name, spec });
    onOpenTracksideStopwatch?.();
  };

  const handleExportPlannedFit = (ev: PlannedWorkoutEvent) => {
    if (!ev.workoutSyntax) return;
    const opts = {
      name: ev.name,
      sport: ev.sportCategory,
      workoutSyntax: ev.workoutSyntax,
      ftpWatts: athleteProfile?.ftp || athleteFtp || 280,
      lthrBpm: athleteProfile?.lthr || 170,
      thresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm || 250,
      dateIso: ev.date,
    };
    void import('../utils/workoutExportActions').then(({ exportWorkoutAsFit }) => {
      exportWorkoutAsFit(opts);
    });
  };

  const handleExportPlannedZwo = (ev: PlannedWorkoutEvent) => {
    if (!ev.workoutSyntax) return;
    const opts = {
      name: ev.name,
      sport: ev.sportCategory,
      workoutSyntax: ev.workoutSyntax,
      description: ev.description,
      ftpWatts: athleteProfile?.ftp || athleteFtp || 280,
      thresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm || 250,
      dateIso: ev.date,
    };
    void import('../utils/workoutExportActions').then(({ exportWorkoutAsZwo }) => {
      exportWorkoutAsZwo(opts);
    });
  };

  const handleExportPlannedErg = (ev: PlannedWorkoutEvent) => {
    if (!ev.workoutSyntax) return;
    const opts = {
      name: ev.name,
      sport: ev.sportCategory,
      workoutSyntax: ev.workoutSyntax,
      ftpWatts: athleteProfile?.ftp || athleteFtp || 280,
      dateIso: ev.date,
    };
    void import('../utils/workoutExportActions').then(({ exportWorkoutAsErg }) => {
      exportWorkoutAsErg(opts);
    });
  };

  const handleSharePlannedWorkout = (ev: PlannedWorkoutEvent) => {
    const payload = {
      kind: 'WORKOUT' as const,
      version: 1 as const,
      title: ev.name,
      sport: ev.sportCategory,
      date: ev.date.slice(0, 10),
      workoutSyntax: ev.workoutSyntax,
      plannedDurationSecs: ev.plannedDurationSecs,
      plannedLoad: ev.plannedLoad,
      description: ev.description,
      defaultUnit: distanceUnit,
      referenceFtpWatts: athleteProfile?.ftp || athleteFtp || 260,
      referenceThresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm || 245,
    };
    void import('../utils/shareWorkoutEngine').then(({ openShareWorkoutRoute }) => {
      openShareWorkoutRoute(payload);
    });
  };

  useModalDialog({
    isOpen: isBuilderOpen,
    onClose: () => {
      setIsBuilderOpen(false);
      setEditingPlannedEvent(null);
    },
    dialogRef: builderDialogRef,
  });

  useEffect(() => {
    if (!isViewOptionsOpen && !isActionsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (isViewOptionsOpen && viewOptionsRef.current && !viewOptionsRef.current.contains(e.target as Node)) {
        setIsViewOptionsOpen(false);
      }
      if (isActionsOpen && actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setIsActionsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsViewOptionsOpen(false);
        setIsActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isViewOptionsOpen, isActionsOpen]);

  const [builderDate, setBuilderDate] = useState<string>(() => todayIso);

  // Index wellness by date
  const wellnessByDate = useMemo(() => {
    const map = new Map<string, UnifiedWellnessDay>();
    for (const w of wellnessDays) {
      map.set(w.date, w);
    }
    return map;
  }, [wellnessDays]);

  const activeSportFilter = sportFilter;

  const normalizedCalSearch = calendarSearchQuery.trim().toLowerCase();

  // Index filtered activities by YYYY-MM-DD (sorted chronologically within each day)
  const activitiesByDate = useMemo(() => {
    const map = new Map<string, UnifiedActivity[]>();
    for (const act of activities) {
      if (envFilter !== 'COMBINED' && act.environment !== envFilter) continue;
      if (activeSportFilter !== 'ALL' && act.sportCategory !== activeSportFilter) continue;
      if (normalizedCalSearch) {
        const hay = `${act.name} ${act.quickLog?.notes || ''} ${act.sportCategory} ${act.subType || ''}`.toLowerCase();
        if (!hay.includes(normalizedCalSearch)) continue;
      }
      const dateStr = act.startDateLocal.slice(0, 10);
      const list = map.get(dateStr) || [];
      list.push(act);
      map.set(dateStr, list);
    }
    for (const [k, list] of map.entries()) {
      list.sort(
        (a, b) =>
          new Date(a.startDateLocal).getTime() - new Date(b.startDateLocal).getTime()
      );
      map.set(k, list);
    }
    return map;
  }, [activities, envFilter, activeSportFilter, normalizedCalSearch]);

  // Index planned workouts by YYYY-MM-DD in chronological AM -> PM order
  const plannedByDate = useMemo(() => {
    const map = new Map<string, PlannedWorkoutEvent[]>();
    for (const ev of sortPlannedEventsChronologically(plannedEvents)) {
      if (activeSportFilter !== 'ALL' && ev.sportCategory !== activeSportFilter) continue;
      if (normalizedCalSearch) {
        const hay = `${ev.name} ${ev.description || ''} ${ev.sportCategory}`.toLowerCase();
        if (!hay.includes(normalizedCalSearch)) continue;
      }
      const dateStr = ev.date.slice(0, 10);
      const list = map.get(dateStr) || [];
      list.push(ev);
      map.set(dateStr, list);
    }
    return map;
  }, [plannedEvents, activeSportFilter, normalizedCalSearch]);

  // Build Monday-aligned weeks for the active month
  const calendarWeeks = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const lastDayOfMonth = new Date(viewYear, viewMonth + 1, 0);

    // Day of week: Monday = 0 ... Sunday = 6
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const endOffset = (7 - ((lastDayOfMonth.getDay() + 6) % 7) - 1 + 7) % 7;

    const gridStart = new Date(viewYear, viewMonth, 1 - startOffset);
    const gridEnd = new Date(viewYear, viewMonth + 1, endOffset);

    const weeks: {
      weekIndex: number;
      isoWeekNum: number;
      days: {
        dateStr: string;
        dayNumber: number;
        isCurrentMonth: boolean;
        wellness?: UnifiedWellnessDay;
        dayActivities: UnifiedActivity[];
        dayPlanned: PlannedWorkoutEvent[];
      }[];
      totalDurationSecs: number;
      totalDistanceMeters: number;
      totalElevationMeters: number;
      totalLoad: number;
      totalKcal: number;
      plannedRemainingDurationSecs: number;
      plannedRemainingLoad: number;
      targetWeekDurationSecs: number;
      targetWeekLoad: number;
      projectedRamp7d: number;
      endOfWeekWellness?: UnifiedWellnessDay;
      ramp7d: number;
      bySport: {
        sport: SportCategory;
        timeSecs: number;
        distanceMeters: number;
        load: number;
      }[];
      weekZoneSharesPct: [number, number, number, number, number, number];
      weekZoneLabel: string;
      weekZoneRatio: string;
    }[] = [];

    const cursor = new Date(gridStart);
    let weekIdx = 0;

    while (cursor <= gridEnd) {
      const days = [];
      let totalDurationSecs = 0;
      let totalDistanceMeters = 0;
      let totalElevationMeters = 0;
      let totalLoad = 0;
      let totalKcal = 0;
      let plannedRemainingDurationSecs = 0;
      let plannedRemainingLoad = 0;
      let endOfWeekWellness: UnifiedWellnessDay | undefined;
      let startOfWeekWellness: UnifiedWellnessDay | undefined;

      const sportTotals = new Map<
        SportCategory,
        { timeSecs: number; distanceMeters: number; load: number }
      >();
      const weekZoneSecs = [0, 0, 0, 0, 0, 0];

      for (let d = 0; d < 7; d++) {
        const yyyy = cursor.getFullYear();
        const mm = String(cursor.getMonth() + 1).padStart(2, '0');
        const dd = String(cursor.getDate()).padStart(2, '0');
        const dateStr = `${yyyy}-${mm}-${dd}`;
        const isCurrentMonth = cursor.getMonth() === viewMonth;

        const wellness = wellnessByDate.get(dateStr);
        if (wellness) {
          if (!startOfWeekWellness) startOfWeekWellness = wellness;
          endOfWeekWellness = wellness;
        }
        const dayActivities = activitiesByDate.get(dateStr) || [];
        const dayPlanned = plannedByDate.get(dateStr) || [];

        if (dateStr >= todayIso && dayActivities.length === 0 && dayPlanned.length > 0) {
          for (const ev of dayPlanned) {
            plannedRemainingDurationSecs += ev.plannedDurationSecs || 0;
            plannedRemainingLoad += ev.plannedLoad || 0;
          }
        }

        for (const a of dayActivities) {
          totalDurationSecs += a.movingTimeSecs || 0;
          totalDistanceMeters += a.distanceMeters || 0;
          totalElevationMeters += a.elevationGainMeters || 0;
          totalLoad += a.trainingLoad || 0;

          // Estimate kcal from mechanical work or duration/HR
          const pwr = a.avgPower || a.normalizedPower || 0;
          const actKcal =
            pwr > 0
              ? Math.round((pwr * a.movingTimeSecs) / 1000)
              : Math.round((a.movingTimeSecs / 60) * 9.5);
          totalKcal += actKcal;

          const curSport = sportTotals.get(a.sportCategory) || {
            timeSecs: 0,
            distanceMeters: 0,
            load: 0,
          };
          curSport.timeSecs += a.movingTimeSecs || 0;
          curSport.distanceMeters += a.distanceMeters || 0;
          curSport.load += a.trainingLoad || 0;
          sportTotals.set(a.sportCategory, curSport);

          const pres = buildActivityEffortPresentation(a, athleteFtp, athleteProfile);
          for (let z = 0; z < 6; z++) {
            weekZoneSecs[z] += (pres.zoneSharesPct[z] / 100) * (a.movingTimeSecs || 0);
          }
        }

        days.push({
          dateStr,
          dayNumber: cursor.getDate(),
          isCurrentMonth,
          wellness,
          dayActivities,
          dayPlanned,
        });

        cursor.setDate(cursor.getDate() + 1);
      }

      const isoWeekNum = getIsoWeekNumber(days[0].dateStr);
      const rawRamp7d =
        endOfWeekWellness && startOfWeekWellness
          ? Number((endOfWeekWellness.ctl - startOfWeekWellness.ctl).toFixed(1))
          : endOfWeekWellness?.rampRate || 0;

      // Project end-of-week CTL ramp when future planned workouts remain in this week
      let projectedRamp7d = rawRamp7d;
      if (plannedRemainingLoad > 0 && endOfWeekWellness && startOfWeekWellness) {
        let projCtl = endOfWeekWellness.ctl;
        for (const dayCell of days) {
          if (dayCell.dateStr >= todayIso && dayCell.dayActivities.length === 0) {
            const pLoad = dayCell.dayPlanned.reduce((s, e) => s + (e.plannedLoad || 0), 0);
            projCtl = projCtl + (pLoad - projCtl) / 42;
          }
        }
        projectedRamp7d = Number((projCtl - startOfWeekWellness.ctl).toFixed(1));
      }
      const ramp7d = plannedRemainingLoad > 0 ? projectedRamp7d : rawRamp7d;

      const bySportOrder: SportCategory[] = ['Cycling', 'Running', 'Swimming', 'Strength', 'Multisport'];
      const bySport = bySportOrder
        .filter((s) => sportTotals.has(s))
        .map((s) => ({
          sport: s,
          ...sportTotals.get(s)!,
        }));

      const totalWeekZoneSecs = Math.max(
        1,
        weekZoneSecs.reduce((acc, v) => acc + v, 0)
      );
      const weekZoneSharesPct = weekZoneSecs.map((v) =>
        Math.round((v / totalWeekZoneSecs) * 100)
      ) as [number, number, number, number, number, number];

      const baseShare = weekZoneSharesPct[0] + weekZoneSharesPct[1];
      const tempoThreshShare = weekZoneSharesPct[2] + weekZoneSharesPct[3];
      const vo2AnaerobicShare = weekZoneSharesPct[4] + weekZoneSharesPct[5];

      let weekZoneLabel = 'Base';
      if (vo2AnaerobicShare >= 15 && baseShare >= 68) {
        weekZoneLabel = 'Polarized';
      } else if (tempoThreshShare >= 22) {
        weekZoneLabel = 'Threshold';
      } else if (baseShare >= 85) {
        weekZoneLabel = 'Base';
      } else if (totalLoad > 0) {
        weekZoneLabel = 'Pyramidal';
      }

      const ratioNum =
        tempoThreshShare + vo2AnaerobicShare > 0
          ? (baseShare / Math.max(12, tempoThreshShare + vo2AnaerobicShare)).toFixed(2)
          : '1.80';

      weeks.push({
        weekIndex: weekIdx++,
        isoWeekNum,
        days,
        totalDurationSecs,
        totalDistanceMeters,
        totalElevationMeters,
        totalLoad,
        totalKcal,
        plannedRemainingDurationSecs,
        plannedRemainingLoad,
        targetWeekDurationSecs: totalDurationSecs + plannedRemainingDurationSecs,
        targetWeekLoad: totalLoad + plannedRemainingLoad,
        projectedRamp7d,
        endOfWeekWellness,
        ramp7d,
        bySport,
        weekZoneSharesPct,
        weekZoneLabel,
        weekZoneRatio: ratioNum,
      });
    }

    return weeks;
  }, [
    viewYear,
    viewMonth,
    wellnessByDate,
    activitiesByDate,
    plannedByDate,
    athleteFtp,
    athleteProfile,
  ]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  };

  const handleOpenBuilderForDate = (
    dateStr: string,
    existingEvent?: PlannedWorkoutEvent | null
  ) => {
    setBuilderDate(dateStr);
    setEditingPlannedEvent(existingEvent ?? null);
    setIsBuilderOpen(true);
  };

  const handleSaveVisualBuilderWorkout = async (payload: {
    id?: string;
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
    replaceExistingDate?: boolean;
    trackSpec?: TrackWorkoutSpec;
  }) => {
    if (payload.id && onUpdatePlannedEvent) {
      await onUpdatePlannedEvent(payload.id, payload);
    } else {
      await onCreatePlannedEvent(payload);
    }
    setIsBuilderOpen(false);
    setEditingPlannedEvent(null);
  };


  const getSportIcon = (sport: SportCategory, className = 'w-3.5 h-3.5') => {
    if (sport === 'Cycling') return <Bike className={className} />;
    if (sport === 'Running') return <Footprints className={className} />;
    if (sport === 'Swimming') return <Waves className={className} />;
    if (sport === 'Strength') return <Dumbbell className={className} />;
    return <Activity className={className} />;
  };

  const primaryObjective = useMemo(() => {
    const aRace = targetGoals.find((g) => g.priority === 'A-Race') || targetGoals[0];
    if (aRace) {
      const daysOut = Math.max(
        7,
        Math.round(
          (new Date(`${aRace.targetDate}T00:00:00Z`).getTime() - Date.now()) / 86400000
        )
      );
      const weeksOut = Math.max(1, Math.round(daysOut / 7));
      const phase =
        weeksOut <= 2
          ? 'Peak & Taper'
          : weeksOut % 4 === 0
            ? 'Deload Week (-30%)'
            : weeksOut <= 6
              ? 'Specific Build'
              : 'Aerobic Base';
      const isPaceGoal =
        /pace|sec\/km|s\/km|min\/mi|min\/km/i.test(aRace.unit || '') ||
        /pace/i.test(aRace.title || '');
      const rawProgressRatio = isPaceGoal
        ? aRace.targetValue / Math.max(1, aRace.currentValue)
        : aRace.currentValue / Math.max(1, aRace.targetValue);
      const pct = Math.min(98, Math.max(20, Math.round(rawProgressRatio * 100)));
      const currentStr = isPaceGoal
        ? formatPaceWithUnit(aRace.currentValue, distanceUnit)
        : `${aRace.currentValue} ${aRace.unit}`;
      const targetStr = isPaceGoal
        ? formatPaceWithUnit(aRace.targetValue, distanceUnit)
        : `${aRace.targetValue} ${aRace.unit}`;
      return {
        hasGoal: true,
        title: aRace.title,
        sport: aRace.sportCategory,
        targetDate: aRace.targetDate,
        weeksOut,
        daysOut,
        phase,
        currentStr,
        targetStr,
        pct,
      };
    }
    const curFtp = athleteProfile?.ftp || athleteFtp || 0;
    const nextFtp = curFtp > 0 ? Math.round(curFtp * 1.05) : 0;
    return {
      hasGoal: false,
      title: 'No Primary Race or Block Goal Set',
      sport: (selectedSport === 'Running' ? 'Running' : 'Cycling') as SportCategory,
      targetDate: '',
      weeksOut: 0,
      daysOut: 0,
      phase: 'Unscheduled Block',
      currentStr: curFtp > 0 ? `${curFtp}W FTP` : 'Uncalibrated',
      targetStr: nextFtp > 0 ? `${nextFtp}W (+5%)` : 'Set Target in Progress',
      pct: 0,
    };
  }, [targetGoals, athleteProfile, athleteFtp, distanceUnit, selectedSport]);

  const renderSearchInput = (fullWidth = false) => (
    <input
      type="search"
      data-testid="calendar-search-input"
      value={calendarSearchQuery}
      onChange={(e) => setCalendarSearchQuery(e.target.value)}
      placeholder="Search sessions..."
      aria-label="Search calendar activities"
      className={`${
        fullWidth ? 'w-full min-h-[44px] px-3 py-1.5' : 'min-h-[44px] sm:min-h-[36px] w-40 sm:w-48 px-2.5 py-1'
      } rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted dark:placeholder:text-ap-muted-dark focus:outline-none focus:border-[#B83A24]`}
    />
  );

  const renderSportSelect = (fullWidth = false) => (
    <select
      value={activeSportFilter}
      aria-label="Filter calendar by sport"
      onChange={(e) => {
        const sp = e.target.value as SportCategory | 'ALL';
        setSportFilter(sp);
        onSelectSport?.(sp);
      }}
      className={`${
        fullWidth ? 'w-full min-h-[44px] py-1.5' : 'min-h-[44px] sm:min-h-[36px] py-1'
      } rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer`}
    >
      <option value="ALL">All Sports</option>
      <option value="Cycling">Cycling</option>
      <option value="Running">Running</option>
      <option value="Swimming">Swimming</option>
      <option value="Strength">Strength</option>
      <option value="Multisport">Cross-Train / Multisport</option>
    </select>
  );

  const renderMonthSwitcher = (mobile = false) => (
    <div className={mobile ? 'mr-segmented-control' : 'mr-pill-group'}>
      <button
        type="button"
        onClick={handlePrevMonth}
        aria-label="Previous Month"
        title="Previous Month"
        className={mobile ? 'mr-segmented-btn !px-3' : 'mr-pill-btn !min-h-[44px] !min-w-[44px] sm:!min-h-[34px] sm:!min-w-[34px] !px-2 hover:bg-[var(--mr-wb-surface)]'}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => {
          handleJumpToday();
          if (mobile) setIsMobileToolsOpen(false);
        }}
        className={mobile ? 'mr-segmented-btn !px-3 font-mono' : 'mr-pill-btn !min-h-[44px] sm:!min-h-[34px] !px-3 font-mono hover:bg-[var(--mr-wb-surface)]'}
      >
        Today
      </button>
      <button
        type="button"
        onClick={handleNextMonth}
        aria-label="Next Month"
        title="Next Month"
        className={mobile ? 'mr-segmented-btn !px-3' : 'mr-pill-btn !min-h-[44px] !min-w-[44px] sm:!min-h-[34px] sm:!min-w-[34px] !px-2 hover:bg-[var(--mr-wb-surface)]'}
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );

  const renderActionItems = (mobile = false) => {
    const close = () => {
      if (mobile) setIsMobileToolsOpen(false);
      else setIsActionsOpen(false);
    };
    const rowCls = mobile
      ? 'mr-mobile-divider-row w-full text-left font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer'
      : 'w-full min-h-[44px] sm:min-h-[36px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-full text-left hover:bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer';
    return (
      <>
        <button
          type="button"
          role={mobile ? undefined : 'menuitem'}
          onClick={() => {
            close();
            onOpenCoachWithPrompt(
              `Review my ${MONTH_NAMES[viewMonth]} ${viewYear} training calendar, weekly load progression, and effort zone distribution. Propose 2 structured workouts for this week.`
            );
          }}
          className={rowCls}
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <Sparkles className="w-4 h-4 ap-text-brand shrink-0" />
            <span>AI Calendar Review</span>
          </span>
          {mobile ? (
            <ChevronRight className="w-4 h-4 text-ap-muted" />
          ) : (
            <span className="text-2xs font-mono px-2 py-0.5 rounded-full ap-status-prime">Coach</span>
          )}
        </button>
        {onOpenGoalsArchitect && (
          <button
            type="button"
            role={mobile ? undefined : 'menuitem'}
            data-testid="calendar-open-block-builder"
            onClick={() => {
              close();
              onOpenGoalsArchitect();
            }}
            className={rowCls}
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <Flame className="w-4 h-4 ap-text-brand shrink-0" />
              <span>Build Training Block</span>
            </span>
            {mobile ? (
              <ChevronRight className="w-4 h-4 text-ap-muted" />
            ) : (
              <span className="text-2xs font-mono px-2 py-0.5 rounded-full ap-status-info">Plan</span>
            )}
          </button>
        )}
        {onOpenOfficialRaceModal && (
          <button
            type="button"
            role={mobile ? undefined : 'menuitem'}
            onClick={() => {
              close();
              onOpenOfficialRaceModal();
            }}
            className={rowCls}
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <Trophy className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>Log Official Race</span>
            </span>
            {mobile ? (
              <ChevronRight className="w-4 h-4 text-ap-muted" />
            ) : (
              <span className="text-2xs font-mono px-2 py-0.5 rounded-full ap-status-caution">Results</span>
            )}
          </button>
        )}
      </>
    );
  };

  const renderViewOptionsBody = (mobile = false) => (
    <>
      <div className="space-y-1.5">
        {!mobile && (
          <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark font-semibold">
            Card Density
          </div>
        )}
        <div className={mobile ? 'mr-segmented-control w-full' : 'mr-pill-group !grid grid-cols-2 w-full'}>
          {(['intervals', 'compact'] as const).map((density) => (
            <button
              key={density}
              type="button"
              aria-pressed={cardDensity === density}
              onClick={() => setCardDensity(density)}
              className={mobile ? 'mr-segmented-btn' : 'mr-pill-btn min-h-[40px] sm:min-h-[34px]'}
            >
              {density === 'intervals' ? 'Detailed' : 'Compact'}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--mr-wb-hairline)]">
        <span className="font-semibold text-ap-ink dark:text-ap-chalk">Daily Effort Stripes</span>
        <button
          type="button"
          aria-pressed={showDayEffortStripe}
          onClick={() => setShowDayEffortStripe((v) => !v)}
          className={`min-h-[44px] sm:min-h-[32px] px-3.5 py-1 rounded-full text-2xs font-mono font-bold transition-all cursor-pointer ${
            showDayEffortStripe ? 'ap-status-prime' : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
          }`}
        >
          {showDayEffortStripe ? 'On' : 'Off'}
        </button>
      </div>
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--mr-wb-hairline)]">
        <span className="font-semibold text-ap-ink dark:text-ap-chalk">Daily Wellness (HRV / Sleep)</span>
        <button
          type="button"
          aria-pressed={showCellWellness}
          onClick={() => setShowCellWellness((v) => !v)}
          className={`min-h-[44px] sm:min-h-[32px] px-3.5 py-1 rounded-full text-2xs font-mono font-bold transition-all cursor-pointer ${
            showCellWellness ? 'ap-status-prime' : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
          }`}
        >
          {showCellWellness ? 'On' : 'Off'}
        </button>
      </div>
    </>
  );

  const renderClearBlockControl = (mobile = false) =>
    activePlanBlock && onDeletePlanBlock ? (
      pendingClearBlockConfirm ? (
        <div className={`inline-flex items-center gap-1.5 ${mobile ? 'w-full' : ''}`}>
          <button
            type="button"
            data-testid="calendar-confirm-clear-block"
            disabled={isClearingBlock}
            onClick={async () => {
              setIsClearingBlock(true);
              try {
                await onDeletePlanBlock(activePlanBlock.id);
                setPendingClearBlockConfirm(false);
                if (mobile) setIsMobileToolsOpen(false);
              } finally {
                setIsClearingBlock(false);
              }
            }}
            className={`${mobile ? 'flex-1' : ''} min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer`}
          >
            {isClearingBlock ? 'Clearing...' : `Clear (${activePlanBlock.count})`}
          </button>
          <button
            type="button"
            onClick={() => setPendingClearBlockConfirm(false)}
            className="min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-full bg-[var(--mr-wb-inset)] hover:opacity-90 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
          >
            Keep
          </button>
        </div>
      ) : (
        <button
          type="button"
          data-testid="calendar-clear-plan-block"
          onClick={() => setPendingClearBlockConfirm(true)}
          className="min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 rounded-full ap-status-strained hover:opacity-90 text-xs font-semibold whitespace-nowrap cursor-pointer"
          title={`Remove all ${activePlanBlock.count} workouts from ${activePlanBlock.name}`}
        >
          Clear Block ({activePlanBlock.count})
        </button>
      )
    ) : null;

  const renderTeamFeedControl = () =>
    effectiveActiveTeam ? (
      <React.Suspense fallback={null}>
        <TeamCalendarSubscribeButton
          teamId={effectiveActiveTeam.brand.teamId}
          isDemoMode={isSampleDemoMode}
          canRotate={
            effectiveActiveTeam.myRole === 'HEAD_COACH' ||
            effectiveActiveTeam.myRole === 'ASSISTANT_COACH'
          }
          compact
          label="Feed"
          testId="calendar-team-subscribe-btn"
        />
      </React.Suspense>
    ) : null;

  return (
    <div className="space-y-4">
      {isMobileViewport ? (
        <section className="space-y-2">
          {/* Single Crisp Mobile Top Bar (<768px) */}
          <div data-tour-anchor="calendar-toolbar-actions" className="px-1 pt-1 flex items-center justify-between gap-2">
            <div data-tour-anchor="calendar-header-horizon" className="flex items-center gap-1.5 min-w-0">
              <h1 className="font-sans font-bold tracking-[-0.025em] text-lg leading-none text-ap-ink dark:text-ap-chalk truncate">
                {MONTH_NAMES[viewMonth].slice(0, 3)} {viewYear}
              </h1>
              {athleteOpenRtpCase && (
                <span
                  data-testid="calendar-at-rtp-badge"
                  title={athleteOpenRtpCase.restrictions}
                  className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold shrink-0 ${
                    athleteOpenRtpCase.rtpStage === 'OUT' ? 'ap-status-strained' : 'ap-status-caution'
                  }`}
                >
                  RTP {athleteOpenRtpCase.rtpStage}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="mr-segmented-control" role="group" aria-label="Calendar mode">
                <button
                  type="button"
                  aria-pressed={mobileLayout === 'agenda'}
                  onClick={() => {
                    handleJumpToday();
                    setMobileLayout('agenda');
                  }}
                  className="mr-segmented-btn whitespace-nowrap !px-2.5"
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-pressed={mobileLayout === 'grid'}
                  onClick={() => setMobileLayout('grid')}
                  className="mr-segmented-btn whitespace-nowrap !px-2.5"
                >
                  Month
                </button>
              </div>

              {effectiveActiveTeam && onOpenTracksideStopwatch && (
                <button
                  type="button"
                  data-testid="calendar-bar-stopwatch-btn"
                  onClick={onOpenTracksideStopwatch}
                  aria-label={effectiveActiveTeam?.brand?.programDiscipline === 'CROSS_COUNTRY' ? 'Practice Timer' : 'Stopwatch'}
                  className="ap-btn-secondary !min-h-[44px] !min-w-[44px] !p-0 shrink-0"
                >
                  <Timer className="w-4 h-4 ap-text-brand" />
                  <span className="sr-only">
                    {effectiveActiveTeam?.brand?.programDiscipline === 'CROSS_COUNTRY' ? 'Practice Timer' : 'Stopwatch'}
                  </span>
                </button>
              )}

              <button
                type="button"
                data-testid="calendar-mobile-tools-trigger"
                aria-label="Filter and calendar options"
                onClick={() => setIsMobileToolsOpen(true)}
                className="ap-btn-secondary !min-h-[44px] !min-w-[44px] !p-0 shrink-0 relative"
              >
                <Sliders className="w-4 h-4" />
                {(activeSportFilter !== 'ALL' || calendarSearchQuery.trim() !== '') && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#B83A24]" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                data-testid="calendar-mobile-add-btn"
                aria-label="Schedule workout"
                onClick={() => handleOpenBuilderForDate(todayIso)}
                className="ap-btn-primary !min-h-[44px] !min-w-[44px] !p-0 shrink-0"
              >
                <Plus className="w-4 h-4" weight="bold" />
              </button>
            </div>
          </div>

          <MobileBottomSheet
            isOpen={isMobileToolsOpen}
            onClose={() => setIsMobileToolsOpen(false)}
            testId="calendar-mobile-tools-sheet"
            title={`${MONTH_NAMES[viewMonth]} ${viewYear}`}
            subtitle={
              primaryObjective.hasGoal
                ? `${primaryObjective.title} · ${primaryObjective.weeksOut}w out (${primaryObjective.phase})`
                : 'Filters, Month Navigation & Tools'
            }
          >
            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--mr-wb-hairline)]">
                <span className="font-semibold text-ap-ink dark:text-ap-chalk">Jump Month</span>
                {renderMonthSwitcher(true)}
              </div>
              <div className="space-y-2.5 pb-3 border-b border-[var(--mr-wb-hairline)]">
                <div className="font-semibold text-ap-ink dark:text-ap-chalk">Search &amp; Filter</div>
                {renderSearchInput(true)}
                {renderSportSelect(true)}
              </div>
              <div className="space-y-1 pb-3 border-b border-[var(--mr-wb-hairline)]">
                <div className="font-semibold text-ap-ink dark:text-ap-chalk pb-1">Actions</div>
                <div className="mr-mobile-divider-list">{renderActionItems(true)}</div>
              </div>
              <div className="space-y-2.5 pb-3 border-b border-[var(--mr-wb-hairline)]">
                <div className="font-semibold text-ap-ink dark:text-ap-chalk">Display Options</div>
                {renderViewOptionsBody(true)}
              </div>
              {(activePlanBlock && onDeletePlanBlock) || effectiveActiveTeam ? (
                <div className="flex flex-wrap items-center gap-2">
                  {renderClearBlockControl(true)}
                  {renderTeamFeedControl()}
                </div>
              ) : null}
            </div>
          </MobileBottomSheet>
        </section>
      ) : (
        <section className="space-y-2.5">
        {/* Open-Canvas Calendar Header & Controls */}
        <div className="px-1 pt-1 flex flex-wrap items-center justify-between gap-3">
        <div data-tour-anchor="calendar-header-horizon" className="flex flex-wrap items-baseline gap-2.5">
          <h1 className="font-sans font-bold tracking-[-0.025em] text-2xl sm:text-[28px] leading-none text-ap-ink dark:text-ap-chalk">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </h1>
          <ChartInfoTooltip
            title="Training Calendar & Activity Effort Zones"
            subtitle="Weekly Load, Morning Readiness & Effort Skyline"
            whatItMeasures="Combines weekly load totals with daily morning vitals and intra-workout effort zones (Z1–Z6+)."
            benchmarks="Polarized weeks: 75–85% in Z1–Z2; 15–20% in Z4–Z6."
            coachingAction="Keep easy days in Z1/Z2 green so key sessions hit Z4–Z6 targets."
          />
          {primaryObjective.hasGoal && (
            <span className="text-xs font-medium tabular-nums text-ap-muted dark:text-ap-muted-dark">
              {primaryObjective.title} · {primaryObjective.weeksOut}w out ({primaryObjective.phase})
            </span>
          )}
          {athleteOpenRtpCase && (
            <span
              data-testid="calendar-at-rtp-badge"
              title={athleteOpenRtpCase.restrictions}
              className={`px-2.5 py-0.5 rounded-full font-mono text-2xs font-bold inline-flex items-center gap-1 ${
                athleteOpenRtpCase.rtpStage === 'OUT' ? 'ap-status-strained' : 'ap-status-caution'
              }`}
            >
              AT RTP: {athleteOpenRtpCase.rtpStage} · {athleteOpenRtpCase.bodyRegion}
            </span>
          )}
        </div>

        <div data-tour-anchor="calendar-toolbar-actions" className="flex flex-wrap items-center gap-2 max-w-full">
          <PageGuideTrigger pageId="calendar" className="!rounded-full sm:!min-h-[36px]" />
          {effectiveActiveTeam && onOpenTracksideStopwatch && (
            <button
              type="button"
              data-testid="calendar-bar-stopwatch-btn"
              onClick={onOpenTracksideStopwatch}
              className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-full bg-[var(--mr-wb-inset)] hover:opacity-90 text-xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5 cursor-pointer transition-opacity"
            >
              <Timer className="w-3.5 h-3.5 ap-text-brand" />
              <span>
                {effectiveActiveTeam?.brand?.programDiscipline === 'CROSS_COUNTRY' ? 'Practice Timer' : 'Stopwatch'}
              </span>
            </button>
          )}
          {renderSearchInput(false)}
          {renderSportSelect(false)}
          {renderMonthSwitcher(false)}

          {/* Group 3: Secondary Tools & Views (Actions & View Popover) */}
          <div className="mr-pill-group">
            <div ref={actionsRef} className="relative">
              <button
                type="button"
                aria-expanded={isActionsOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setIsActionsOpen((v) => !v);
                  setIsViewOptionsOpen(false);
                }}
                className={`mr-pill-btn !min-h-[44px] sm:!min-h-[34px] !px-3 whitespace-nowrap ${
                  isActionsOpen ? 'liquid-capsule-active !text-ap-ink dark:!text-ap-chalk font-semibold' : ''
                }`}
                title="Secondary calendar actions (AI Review, Log Race)"
              >
                <Sparkles className="w-3.5 h-3.5 ap-text-brand" />
                <span>Actions</span>
                {isActionsOpen ? <ChevronUp className="w-3.5 h-3.5 opacity-75" /> : <ChevronDown className="w-3.5 h-3.5 opacity-75" />}
              </button>
              {isActionsOpen && (
                <div
                  role="menu"
                  className="absolute right-0 sm:left-0 sm:right-auto mt-2 z-30 w-[min(14rem,calc(100vw-2rem))] rounded-2xl liquid-glass p-1.5 space-y-0.5 text-xs shadow-2xl border border-[var(--mr-wb-hairline-strong)]"
                >
                  {renderActionItems(false)}
                </div>
              )}
            </div>

            <div className="w-px h-4 bg-[var(--mr-wb-hairline-strong)] my-auto" aria-hidden="true" />

            <div ref={viewOptionsRef} className="relative">
              <button
                type="button"
                aria-expanded={isViewOptionsOpen}
                onClick={() => {
                  setIsViewOptionsOpen((v) => !v);
                  setIsActionsOpen(false);
                }}
                className={`mr-pill-btn !min-h-[44px] sm:!min-h-[34px] !px-3 whitespace-nowrap ${
                  isViewOptionsOpen ? 'liquid-capsule-active !text-ap-ink dark:!text-ap-chalk font-semibold' : ''
                }`}
                title="Calendar display options"
              >
                <Sliders className="w-3.5 h-3.5 ap-text-brand" />
                <span>View</span>
                {isViewOptionsOpen ? <ChevronUp className="w-3.5 h-3.5 opacity-75" /> : <ChevronDown className="w-3.5 h-3.5 opacity-75" />}
              </button>

              {isViewOptionsOpen && (
                <div className="absolute right-0 mt-2 z-30 w-[min(19rem,calc(100vw-2rem))] rounded-2xl liquid-glass p-4 space-y-3.5 text-xs shadow-2xl border border-[var(--mr-wb-hairline-strong)]">
                  {renderViewOptionsBody(false)}
                  <div className="space-y-1.5 pt-2 border-t border-[var(--mr-wb-hairline)]">
                    <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark font-semibold">
                      Effort Zone Key
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {INTERVALS_EFFORT_ZONES.map((z) => (
                        <span key={z.code} className="inline-flex items-center gap-1.5 text-ap-muted dark:text-ap-muted-dark font-mono text-2xs">
                          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: z.color }} />
                          <strong className="text-ap-ink dark:text-ap-chalk">{z.code}</strong>
                          <span className="truncate font-sans">{z.name}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {renderClearBlockControl(false)}
          {renderTeamFeedControl()}
          <button
            type="button"
            onClick={() => handleOpenBuilderForDate(todayIso)}
            className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] px-3.5 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" weight="bold" />
            <span>Schedule</span>
          </button>
        </div>
      </div>

        {/* Tablet Layout Switcher (768px..1279px) */}
        <div className="hidden md:flex xl:hidden px-1 pt-1 items-center justify-between gap-2 text-xs">
          <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">Calendar View</span>
          <div className="mr-pill-group">
            <button
              type="button"
              aria-pressed={mobileLayout === 'agenda'}
              onClick={() => setMobileLayout('agenda')}
              className="mr-pill-btn min-h-[44px] sm:min-h-[34px]"
            >
              Agenda
            </button>
            <button
              type="button"
              aria-pressed={mobileLayout === 'grid'}
              onClick={() => setMobileLayout('grid')}
              className="mr-pill-btn min-h-[44px] sm:min-h-[34px]"
            >
              Full Grid
            </button>
          </div>
        </div>
      </section>
      )}

      {watchPushBanner && (
        <div
          role="status"
          data-testid="calendar-watch-push-banner"
          className={`!rounded-2xl px-4 py-2 text-xs font-medium flex items-center justify-between gap-2 ${
            watchPushBanner.tone === 'warn' ? 'ap-status-caution' : 'ap-status-prime'
          }`}
        >
          <span>{watchPushBanner.text}</span>
          <button
            type="button"
            onClick={() => setWatchPushBanner(null)}
            className="mr-action-quiet !min-h-[44px] sm:!min-h-[34px] !px-2.5 font-mono text-2xs"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Mobile & Tablet Week & Day Agenda View (< xl when mobileLayout === 'agenda') */}
      {mobileLayout === 'agenda' && (
        <CalendarMobileAgenda
          calendarWeeks={calendarWeeks}
          showDayEffortStripe={showDayEffortStripe}
          showCellWellness={showCellWellness}
          todayIso={todayIso}
          distanceUnit={distanceUnit}
          athleteFtp={athleteFtp}
          athleteProfile={athleteProfile}
          pendingDeletePlannedId={pendingDeletePlannedId}
          setPendingDeletePlannedId={setPendingDeletePlannedId}
          onSelectActivity={onSelectActivity}
          onOpenTodayWorkout={onOpenTodayWorkout}
          onUpdatePlannedEvent={onUpdatePlannedEvent}
          onDeletePlannedEvent={onDeletePlannedEvent}
          onBatchCreatePlannedEvents={onBatchCreatePlannedEvents}
          onWatchPushResult={(msg, pushed) =>
            setWatchPushBanner({ text: msg, tone: pushed ? 'ok' : 'warn' })
          }
          onOpenCoachWithPrompt={onOpenCoachWithPrompt}
          onOpenTracksideStopwatch={onOpenTracksideStopwatch}
          onOpenBuilderForDate={handleOpenBuilderForDate}
          handleLaunchPlannedInStopwatch={handleLaunchPlannedInStopwatch}
          handleExportPlannedFit={handleExportPlannedFit}
          handleExportPlannedZwo={handleExportPlannedZwo}
          handleExportPlannedErg={handleExportPlannedErg}
          handleSharePlannedWorkout={handleSharePlannedWorkout}
          getSportIcon={getSportIcon}
        />
      )}

      {/* Intervals.icu 8-Column Calendar Grid (Left Week Summary Column + 7 Day Columns) */}
      <section
        data-testid="calendar-desktop-grid"
        className={`${
          mobileLayout === 'agenda' ? 'hidden xl:block' : 'block'
        } mr-open-surface overflow-visible`}
      >
        <div className="overflow-x-auto xl:overflow-visible">
          <div className="min-w-[940px]">
            {/* Sticky 8-Column Day Header Row */}
            <div className="grid grid-cols-8 border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)]/75 rounded-t-2xl text-[11.5px] font-sans font-semibold text-ap-muted dark:text-ap-muted-dark">
              <div className="px-3 py-2 border-r border-[var(--mr-wb-hairline)] flex items-center justify-between gap-1">
                <span>Week</span>
                <span className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark hidden 2xl:inline">CTL · Form</span>
              </div>
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  className="px-2.5 py-2 border-r last:border-r-0 border-[var(--mr-wb-hairline)] text-center capitalize"
                >
                  {day.slice(0, 1) + day.slice(1, 3).toLowerCase()}
                </div>
              ))}
            </div>

            {/* Week Rows */}
            <div className="divide-y divide-[var(--mr-wb-hairline)]">
              {calendarWeeks.map((week) => {
                const eow = week.endOfWeekWellness;
                const tsbVal = eow ? Math.round(eow.tsb) : null;
                const weekContainsToday = week.days.some((d) => d.dateStr === todayIso);
                const hasWeekPlannedRemaining = week.plannedRemainingLoad > 0;
                const weekLoadPct =
                  week.targetWeekLoad > 0
                    ? Math.min(100, Math.round((week.totalLoad / week.targetWeekLoad) * 100))
                    : 0;
                const tsbColorClass =
                  tsbVal === null
                    ? 'text-ap-muted'
                    : tsbVal >= 5
                      ? 'text-[#0284C7] dark:text-sky-400'
                      : tsbVal >= -10
                        ? 'text-ap-ink dark:text-ap-chalk'
                        : tsbVal >= -30
                          ? 'text-[#1E4D36] dark:text-[#34D399]'
                          : 'text-rose-600 dark:text-rose-400';

                return (
                  <div
                    key={week.weekIndex}
                    className="grid grid-cols-8 min-h-[164px] bg-[var(--mr-wb-surface)] last:rounded-b-2xl"
                  >
                    {/* COLUMN 1 (LEFT): STREAMLINED WEEKLY SUMMARY COLUMN */}
                    <div
                      data-tour-anchor={
                        weekContainsToday || week.weekIndex === 0
                          ? 'calendar-weekly-summary'
                          : undefined
                      }
                      className="relative p-2.5 border-r border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)]/55 flex flex-col justify-between space-y-2 text-[11px]"
                    >
                      <div className="space-y-2">
                        {/* Week Number Title + Weekly Ramp (+/-) */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold tracking-tight text-ap-ink dark:text-ap-chalk">
                              W{week.isoWeekNum}
                            </span>
                            {Number.isFinite(week.ramp7d) && (
                              <span
                                data-testid={`calendar-wk-ramp-${week.weekIndex}`}
                                title={
                                  hasWeekPlannedRemaining
                                    ? 'Projected End-of-Week CTL Ramp (including scheduled sessions)'
                                    : 'Weekly CTL Ramp Rate'
                                }
                                className={`font-mono text-[11px] font-semibold tabular-nums ${
                                  week.ramp7d > 4.5
                                    ? 'text-[#EF4444]'
                                    : week.ramp7d >= 0.5
                                      ? 'text-[#1E4D36] dark:text-[#34D399]'
                                      : week.ramp7d < 0
                                        ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                        : 'text-ap-muted'
                                }`}
                              >
                                {week.ramp7d > 0 ? `+${week.ramp7d.toFixed(1)}` : week.ramp7d.toFixed(1)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px]">
                            {onBatchCreatePlannedEvents && (
                              <button
                                type="button"
                                data-testid={`calendar-copy-week-btn-w${week.isoWeekNum}`}
                                onClick={() =>
                                  setCopyWeekIndex((prev) =>
                                    prev === week.weekIndex ? null : week.weekIndex
                                  )
                                }
                                className="mr-action-quiet !min-h-[44px] sm:!min-h-[26px] !px-2 text-[11px]"
                                title={`Copy Week ${week.isoWeekNum} planned workouts`}
                              >
                                <Copy className="w-3 h-3" />
                                <span className="whitespace-nowrap">Copy</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onOpenCoachWithPrompt(
                                  `Analyze Week ${week.isoWeekNum} (${week.days[0].dateStr} to ${week.days[6].dateStr}): Total time ${formatCompactDuration(week.totalDurationSecs)}, Load ${week.totalLoad}, Fitness ${eow ? Math.round(eow.ctl) : '-'}, Fatigue ${eow ? Math.round(eow.atl) : '-'}, Form ${tsbVal ?? '-'}, Zone focus ${week.weekZoneLabel}.`
                                )
                              }
                              className="mr-action-quiet !min-h-[44px] sm:!min-h-[26px] !px-2 text-[11px] ap-text-brand"
                              title="Ask AI Coach about this week"
                            >
                              Coach
                            </button>
                          </div>
                        </div>

                        {copyWeekIndex === week.weekIndex && onBatchCreatePlannedEvents && (
                          <div
                            className={`absolute left-2 z-40 w-[248px] ${
                              week.weekIndex === calendarWeeks.length - 1
                                ? 'bottom-2'
                                : 'top-9'
                            }`}
                          >
                            <CalendarCopyWeekPopover
                              isoWeekNum={week.isoWeekNum}
                              sourceMondayIso={week.days[0].dateStr}
                              plannedCount={week.days.reduce(
                                (sum, d) => sum + d.dayPlanned.length,
                                0
                              )}
                              onConfirmCopy={async (targetMondayIso) => {
                                const batch = buildCopiedWeekBatchItems(
                                  week.days,
                                  targetMondayIso
                                );
                                if (batch.length > 0) {
                                  await onBatchCreatePlannedEvents(batch);
                                }
                              }}
                              onClose={() => setCopyWeekIndex(null)}
                            />
                          </div>
                        )}

                        {/* 4 Core Weekly Metrics: Time (Done/Target), Load (Done/Target), CTL, Form */}
                        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-2xs leading-tight">
                          <div className="flex flex-col min-w-0">
                            <span className="text-ap-muted dark:text-ap-muted-dark">Time</span>
                            <span className="font-mono font-semibold tabular-nums text-ap-ink dark:text-ap-chalk truncate">
                              {formatCompactDuration(week.totalDurationSecs)}
                              {hasWeekPlannedRemaining ? (
                                <span className="text-ap-muted dark:text-ap-muted-dark font-normal">
                                  /{formatCompactDuration(week.targetWeekDurationSecs)}
                                </span>
                              ) : null}
                            </span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="text-ap-muted dark:text-ap-muted-dark">Load</span>
                            <span
                              data-testid={`calendar-wk-load-${week.weekIndex}`}
                              className="font-mono font-semibold tabular-nums text-ap-ink dark:text-ap-chalk truncate"
                            >
                              {week.totalLoad}
                              {hasWeekPlannedRemaining ? (
                                <span className="text-ap-muted dark:text-ap-muted-dark font-normal">
                                  /{week.targetWeekLoad}
                                </span>
                              ) : null}
                            </span>
                          </div>

                          {eow && (
                            <>
                              <div className="flex flex-col min-w-0">
                                <span className="text-ap-muted dark:text-ap-muted-dark">CTL</span>
                                <span className="font-mono font-semibold tabular-nums text-ap-ink dark:text-ap-chalk truncate">
                                  {Math.round(eow.ctl)}
                                </span>
                              </div>
                              <div className="flex flex-col min-w-0">
                                <span className="text-ap-muted dark:text-ap-muted-dark">Form</span>
                                <span
                                  className={`font-mono font-semibold tabular-nums truncate ${tsbColorClass}`}
                                >
                                  {tsbVal !== null && tsbVal > 0 ? `+${tsbVal}` : tsbVal}
                                </span>
                              </div>
                            </>
                          )}
                        </div>

                        {hasWeekPlannedRemaining && (
                          <div
                            className="h-1 w-full rounded-full bg-black/[0.07] dark:bg-white/10 overflow-hidden"
                            title={`Weekly load pacing: ${week.totalLoad} / ${week.targetWeekLoad} TSS (${weekLoadPct}%)`}
                          >
                            <div
                              className="h-full rounded-full bg-[#1E4D36] dark:bg-[#34D399]"
                              style={{ width: `${Math.max(6, weekLoadPct)}%` }}
                            />
                          </div>
                        )}

                        {/* Per-Sport Time / Dist / Load Table */}
                        {week.bySport.length > 0 && (
                          <div className="pt-2 border-t border-[var(--mr-wb-hairline)]">
                            <div className="grid grid-cols-[14px_1fr_auto_auto] gap-x-1.5 text-[10px] text-ap-muted dark:text-ap-muted-dark pb-1 font-medium">
                              <span />
                              <span className="text-right">Time</span>
                              <span className="text-right">Dist</span>
                              <span className="text-right">Load</span>
                            </div>
                            <div className="space-y-1 font-mono tabular-nums text-[11px]">
                              {week.bySport.map((row) => (
                                <div
                                  key={row.sport}
                                  className="grid grid-cols-[14px_1fr_auto_auto] gap-x-1.5 items-center text-ap-ink dark:text-ap-chalk whitespace-nowrap"
                                >
                                  <span className="text-[#0284C7] dark:text-sky-400 flex items-center">
                                    {getSportIcon(row.sport, 'w-3 h-3')}
                                  </span>
                                  <span className="text-right font-medium">
                                    {formatCompactDuration(row.timeSecs)}
                                  </span>
                                  <span className="text-right text-ap-muted dark:text-ap-muted-dark">
                                    {row.distanceMeters > 100
                                      ? formatDistance(row.distanceMeters, distanceUnit, 0)
                                      : '-'}
                                  </span>
                                  <span className="text-right font-semibold">
                                    {row.load}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Weekly Zone Classification & Mini Effort Distribution Bar */}
                      {week.totalDurationSecs > 0 && (
                        <div className="pt-2 border-t border-[var(--mr-wb-hairline)] space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 text-2xs">
                            <span className="text-ap-muted dark:text-ap-muted-dark">Zones</span>
                            <span className="font-bold text-ap-ink dark:text-ap-chalk font-mono">
                              {week.weekZoneLabel} {week.weekZoneRatio}
                            </span>
                          </div>
                          <div
                            className="h-1.5 w-full rounded-full overflow-hidden flex bg-[var(--mr-wb-inset)]"
                            title={`Weekly Effort Zone Mix: Z1 ${week.weekZoneSharesPct[0]}% · Z2 ${week.weekZoneSharesPct[1]}% · Z3 ${week.weekZoneSharesPct[2]}% · Z4 ${week.weekZoneSharesPct[3]}% · Z5+ ${week.weekZoneSharesPct[4] + week.weekZoneSharesPct[5]}%`}
                          >
                            {week.weekZoneSharesPct.map((pct, zIdx) =>
                              pct > 0 ? (
                                <div
                                  key={zIdx}
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor: INTERVALS_EFFORT_ZONES[zIdx].color,
                                  }}
                                  className="h-full"
                                />
                              ) : null
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* COLUMNS 2–8: MONDAY THROUGH SUNDAY CELLS */}
                    {week.days.map((cell) => {
                      const isToday = cell.dateStr === todayIso;
                      const w = cell.wellness;
                      const dayLoadSum = cell.dayActivities.reduce(
                        (acc, a) => acc + (a.trainingLoad || 0),
                        0
                      );
                      const sleepHm = w && w.sleepSecs > 0 ? formatSleepHm(w.sleepSecs) : '';
                      const plannedStripe = buildDayPlannedEffortStripe(
                        cell.dateStr,
                        cell.dayPlanned,
                        w,
                        cell.dayActivities
                      );
                      const plannedZoneBreakdownTooltip = plannedStripe
                        ? INTERVALS_EFFORT_ZONES.map((z, idx) =>
                            plannedStripe.zoneSharesPct[idx] > 0
                              ? `${z.code} (${z.name}): ${plannedStripe.zoneSharesPct[idx]}%`
                              : null
                          )
                            .filter(Boolean)
                            .join(' · ')
                        : '';

                      return (
                        <div
                          key={cell.dateStr}
                          data-testid={`calendar-day-cell-${cell.dateStr}`}
                          data-tour-anchor={
                            isToday
                              ? 'calendar-today-cell'
                              : cell.dayActivities.length > 0 || cell.dayPlanned.length > 0
                                ? 'calendar-workout-cards'
                                : undefined
                          }
                          onDragOver={(e) => {
                            if (!onUpdatePlannedEvent) return;
                            if (draggingEventId || (e.dataTransfer && e.dataTransfer.types.length > 0)) {
                              e.preventDefault();
                              if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                              if (dragOverDateStr !== cell.dateStr) {
                                setDragOverDateStr(cell.dateStr);
                              }
                            }
                          }}
                          onDragLeave={(e) => {
                            if (
                              dragOverDateStr === cell.dateStr &&
                              !e.currentTarget.contains(e.relatedTarget as Node | null)
                            ) {
                              setDragOverDateStr(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const draggedId =
                              draggingEventId || getCalendarDragPayload(e.dataTransfer);
                            setDraggingEventId(null);
                            setDragOverDateStr(null);
                            if (!draggedId || !onUpdatePlannedEvent) return;
                            const draggedEv = plannedEvents.find((p) => p.id === draggedId);
                            if (!draggedEv || draggedEv.date.slice(0, 10) === cell.dateStr) return;
                            void onUpdatePlannedEvent(
                              draggedEv.id,
                              buildReschedulePlannedEventPatch(draggedEv, cell.dateStr)
                            );
                          }}
                          className={`p-2 min-w-0 overflow-hidden border-r last:border-r-0 border-[var(--mr-wb-hairline)] flex flex-col justify-between transition-colors group ${
                            dragOverDateStr === cell.dateStr
                              ? 'ring-2 ring-inset ring-ap-clay dark:ring-ap-volt bg-ap-clay/10 dark:bg-ap-volt/10'
                              : !cell.isCurrentMonth
                                ? 'bg-[var(--mr-wb-inset)]/45'
                                : isToday
                                  ? 'bg-[var(--ap-school-accent)]/[0.04]'
                                  : 'hover:bg-[var(--mr-wb-inset)]/30'
                          }`}
                        >
                          <div className="space-y-2">
                            {/* Day Header + Compact Morning Wellness Strip + Planned Workout Effort Stripe */}
                            <div className="space-y-1 text-center border-b border-[var(--mr-wb-hairline)] pb-1.5">
                              <div className="flex items-center justify-between gap-1">
                                {plannedStripe && cell.dayActivities.length > 0 ? (
                                  <span
                                    className={`text-2xs font-mono font-bold px-1.5 py-0.5 rounded-full leading-tight bg-[var(--mr-wb-inset)] ${plannedStripe.dominantZone.inkClass}`}
                                    title={`Planned Target Zone: ${plannedStripe.dominantZone.code} ${plannedStripe.dominantZone.name}`}
                                  >
                                    {plannedStripe.dominantZone.code}
                                  </span>
                                ) : (
                                  <span className="w-4" aria-hidden="true" />
                                )}
                                <span
                                  className={`text-2xs font-mono ${
                                    isToday
                                      ? 'font-extrabold text-ap-clay dark:text-ap-volt'
                                      : 'font-medium text-ap-muted dark:text-ap-muted-dark'
                                  }`}
                                >
                                  {formatIntervalsDayHeader(cell.dateStr)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenBuilderForDate(
                                      cell.dateStr,
                                      plannedStripe ? plannedStripe.primaryEvent : null
                                    )
                                  }
                                  aria-label={`Schedule or edit planned workout on ${cell.dateStr}`}
                                  className="opacity-0 [@media(hover:none)]:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 min-h-[44px] min-w-[44px] xl:min-h-0 xl:min-w-0 p-1 inline-flex items-center justify-center rounded-full hover:bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark hover:text-ap-clay dark:hover:text-ap-volt transition-opacity cursor-pointer"
                                  title={`Schedule or edit planned workout on ${cell.dateStr}`}
                                >
                                  <Plus className="w-3.5 h-3.5 xl:w-3 xl:h-3" />
                                </button>
                              </div>

                              {/* SMALL DIMENSIONAL DAILY PLANNED WORKOUT EFFORT SKYLINE (Compact stripe only when day also has completed sessions; avoids double-render with planned card below) */}
                              {showDayEffortStripe &&
                                plannedStripe &&
                                cell.dayActivities.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenBuilderForDate(
                                      cell.dateStr,
                                      plannedStripe.primaryEvent
                                    )
                                  }
                                  onMouseEnter={(e) => {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
                                    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
                                    const cardW = 310;
                                    let left = rect.left + rect.width / 2 - cardW / 2;
                                    if (left + cardW > vw - 12) left = vw - cardW - 12;
                                    if (left < 12) left = 12;
                                    let top = rect.bottom + 6;
                                    if (top + 230 > vh - 12 && rect.top > 240) {
                                      top = rect.top - 225;
                                    }
                                    setHoveredPrescription({
                                      dateStr: cell.dateStr,
                                      stripe: plannedStripe,
                                      top,
                                      left,
                                      width: cardW,
                                    });
                                  }}
                                  onMouseLeave={() =>
                                    setHoveredPrescription((prev) =>
                                      prev?.dateStr === cell.dateStr ? null : prev
                                    )
                                  }
                                  className="w-full text-left group/stripe rounded-lg overflow-hidden bg-[var(--mr-wb-inset)] transition-colors focus-visible:ring-2 focus-visible:ring-ap-cobalt dark:focus-visible:ring-ap-volt cursor-pointer"
                                  title={`${plannedStripe.sportCategory} (Scheduled Workout): ${plannedStripe.workoutName} (${plannedStripe.totalDurationMins}m · ~${plannedStripe.plannedLoad} TSS)\n${plannedStripe.description}\nZones: ${plannedZoneBreakdownTooltip}`}
                                >
                                  {/* Dimensional Mini Effort Skyline with Threshold Reference */}
                                  <div className="relative h-[18px] w-full flex items-stretch bg-[var(--mr-wb-surface)]/80">
                                    {/* Proportional Effort Amplitude Bars */}
                                    <div className="relative flex-1 flex items-end px-[1px] pt-[2px]">
                                      {/* 100% FTP / Threshold Reference Dashed Line */}
                                      <div
                                        className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-[var(--mr-wb-hairline-strong)]"
                                        style={{ bottom: '74%' }}
                                      />
                                      {plannedStripe.steps.map((st, sIdx) => (
                                        <div
                                          key={sIdx}
                                          style={{
                                            width: `${st.widthPct}%`,
                                            height: `${st.heightPct}%`,
                                            backgroundColor: st.color,
                                          }}
                                          className="border-r last:border-r-0 border-[var(--mr-wb-surface)]/40 rounded-t-[1px] transition-all"
                                        />
                                      ))}
                                    </div>
                                  </div>
                                  {/* Compact Micro Label with Cycling / Running Modality Icon */}
                                  <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 bg-[var(--mr-wb-inset)]/80 group-hover/stripe:bg-[var(--mr-wb-inset)] border-t border-[var(--mr-wb-hairline)] transition-colors">
                                    <span className="inline-flex items-center gap-1 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark truncate min-w-0">
                                      {plannedStripe.sportCategory === 'Running' ? (
                                        <Footprints className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                      ) : (
                                        <Bike className="w-2.5 h-2.5 text-blue-600 dark:text-sky-400 shrink-0" />
                                      )}
                                      <span className="truncate">
                                        {plannedStripe.workoutName}
                                      </span>
                                    </span>
                                    <span className="text-2xs font-mono font-semibold text-ap-muted dark:text-ap-muted-dark shrink-0">
                                      {plannedStripe.totalDurationMins}m
                                    </span>
                                  </div>
                                </button>
                              )}

                              {/* Line 1 of Morning Wellness: Sleep duration + score + weight (shielded under Safe-Sport) */}
                              {showCellWellness &&
                                w &&
                                (sleepHm ||
                                  w.sleepScore > 0 ||
                                  (!athleteProfile?.safeSportHideWeight && w.weightKg > 0)) && (
                                <div className="flex flex-wrap items-center justify-center gap-x-1 text-2xs font-mono tabular-nums leading-tight pt-0.5">
                                  {sleepHm && (
                                    <span className="inline-flex items-center gap-0.5 text-ap-ink dark:text-ap-chalk font-semibold">
                                      <Moon className="w-2.5 h-2.5 text-ap-ink dark:text-ap-chalk fill-current" />
                                      <span>{sleepHm}</span>
                                    </span>
                                  )}
                                  {w.sleepScore > 0 && (
                                    <span
                                      className={`font-bold ${
                                        w.sleepScore >= 80
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : w.sleepScore >= 65
                                            ? 'text-amber-600 dark:text-amber-400'
                                            : 'text-rose-600 dark:text-rose-400'
                                      }`}
                                    >
                                      {w.sleepScore}
                                    </span>
                                  )}
                                  {w.sleepQuality && (
                                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                      Q{w.sleepQuality}
                                    </span>
                                  )}
                                  {!athleteProfile?.safeSportHideWeight && w.weightKg > 0 && (
                                    <span className="text-ap-muted dark:text-ap-muted-dark">
                                      {distanceUnit === 'mi'
                                        ? `${Math.round(w.weightKg * 2.20462)}lbs`
                                        : `${w.weightKg.toFixed(1)}kg`}
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Line 2 of Morning Wellness: Resting HR + HRV + Day Load */}
                              {showCellWellness &&
                                w &&
                                (w.restingHR > 0 || w.hrvRMSSD > 0 || dayLoadSum > 0) && (
                                <div className="flex flex-wrap items-center justify-center gap-x-1 text-2xs font-mono tabular-nums leading-tight">
                                  {w.restingHR > 0 && (
                                    <span className="inline-flex items-center gap-0.5 text-rose-700 dark:text-rose-400 font-semibold">
                                      <Heart className="w-2.5 h-2.5 fill-current" />
                                      <span>{w.restingHR}bpm</span>
                                    </span>
                                  )}
                                  {w.restingHR > 0 && w.hrvRMSSD > 0 && (
                                    <span className="text-ap-muted dark:text-ap-muted-dark" aria-hidden="true">·</span>
                                  )}
                                  {w.hrvRMSSD > 0 && (
                                    <span className="text-emerald-800 dark:text-emerald-300 font-semibold">
                                      {w.hrvRMSSD}ms
                                    </span>
                                  )}
                                  {dayLoadSum > 0 && (
                                    <span className="text-ap-muted dark:text-ap-muted-dark font-semibold">
                                      Load {dayLoadSum}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Completed Activity Cards with Effort Zones Through Each Activity */}
                            <div className="space-y-2">
                              {cell.dayActivities.map((act) => {
                                const effort = buildActivityEffortPresentation(
                                  act,
                                  athleteFtp,
                                  athleteProfile
                                );
                                const isVirtualRide =
                                  act.sportCategory === 'Cycling' &&
                                  (act.environment === 'INDOOR' ||
                                    act.subType === 'Virtual Cycling' ||
                                    act.subType === 'Smart Trainer' ||
                                    /zwift|trainer|virtual|watopia|makuri/i.test(act.name));

                                const powerVal = act.avgPower || act.normalizedPower || 0;
                                const paceLabel =
                                  act.sportCategory === 'Running' && act.avgPaceSecsPerKm
                                    ? formatPaceWithUnit(act.avgPaceSecsPerKm, distanceUnit)
                                    : '';
                                const gapLabel =
                                  act.sportCategory === 'Running' &&
                                  act.gapPaceSecsPerKm &&
                                  Math.abs(act.gapPaceSecsPerKm - (act.avgPaceSecsPerKm || 0)) >= 3
                                    ? formatPaceWithUnit(act.gapPaceSecsPerKm, distanceUnit)
                                    : '';

                                const zoneTooltip = INTERVALS_EFFORT_ZONES.map(
                                  (z, idx) => `${z.code}: ${effort.zoneSharesPct[idx]}%`
                                ).join(' · ');

                                const sportAccentHex = act.officialRaceData
                                  ? '#D97706'
                                  : act.sportCategory === 'Cycling'
                                    ? '#0284C7'
                                    : act.sportCategory === 'Running'
                                      ? '#1E4D36'
                                      : act.sportCategory === 'Swimming'
                                        ? '#0D9488'
                                        : '#6D28D9';

                                return (
                                  <button
                                    key={act.id}
                                    type="button"
                                    onClick={() => onSelectActivity(act)}
                                    style={{ borderLeftColor: sportAccentHex }}
                                    className="w-full text-left rounded-xl bg-[var(--mr-wb-inset)]/70 hover:bg-[var(--mr-wb-inset)] border-l-[3px] transition-colors overflow-hidden flex flex-col p-2 space-y-1.5 cursor-pointer"
                                  >
                                    {/* 1. Left-Aligned Editorial Title & Sport Icon */}
                                    <div className="flex items-start justify-between gap-1.5">
                                      <span className="text-[11.5px] font-semibold text-ap-ink dark:text-ap-chalk leading-snug line-clamp-2">
                                        {act.name}
                                      </span>
                                      <span className="text-ap-muted dark:text-ap-muted-dark shrink-0 mt-0.5">
                                        {act.officialRaceData || act.stravaPrCount > 0 ? (
                                          <Trophy className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                        ) : (
                                          getSportIcon(act.sportCategory, 'w-3 h-3')
                                        )}
                                      </span>
                                    </div>

                                    {/* 2. Monochrome Tabular Metric Summary */}
                                    <div className="font-mono text-[11px] tabular-nums text-ap-ink dark:text-ap-chalk flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 leading-tight">
                                      <span className="font-semibold">
                                        {act.officialRaceData
                                          ? act.officialRaceData.displayFatTime
                                          : act.distanceMeters > 100
                                            ? formatDistance(act.distanceMeters, distanceUnit, 1)
                                            : formatCompactDuration(act.movingTimeSecs)}
                                      </span>
                                      <span className="text-ap-muted dark:text-ap-muted-dark">
                                        {paceLabel || (powerVal > 0 ? `${powerVal}W` : isVirtualRide ? 'Virtual' : formatCompactDuration(act.movingTimeSecs))}
                                      </span>
                                    </div>

                                    {cardDensity === 'intervals' && (
                                      <div className="font-mono text-[10.5px] tabular-nums text-ap-muted dark:text-ap-muted-dark flex flex-wrap items-center justify-between gap-1 leading-tight">
                                        <span>
                                          {act.trainingLoad} TSS
                                          {act.avgHr > 0 ? ` · ${act.avgHr} bpm` : ''}
                                          {gapLabel ? ` · GAP ${gapLabel}` : ''}
                                        </span>
                                        {plannedStripe && (() => {
                                          const targetMins = Math.max(1, plannedStripe.totalDurationMins);
                                          const actualMins = Math.max(1, Math.round(act.movingTimeSecs / 60));
                                          const compliancePct = Math.round((actualMins / targetMins) * 100);
                                          const inRange = compliancePct >= 85 && compliancePct <= 115;
                                          return (
                                            <span
                                              className={`px-1.5 py-0.5 rounded-full text-[10px] font-sans font-semibold ${
                                                inRange
                                                  ? 'bg-[#1E4D36]/10 text-[#1E4D36] dark:text-[#34D399]'
                                                  : 'bg-[#D97706]/12 text-[#92400E] dark:text-[#FBBF24]'
                                              }`}
                                              title={`Scheduled vs. Actual Duration Adherence: ${compliancePct}% of scheduled ${plannedStripe.workoutName} (${targetMins}m)`}
                                            >
                                              {compliancePct}% Plan
                                            </span>
                                          );
                                        })()}
                                      </div>
                                    )}

                                    {/* 3. Sleek Effort Zones Skyline */}
                                    <div
                                      className="w-full pt-0.5"
                                      title={`Completed Effort Zones (${act.sportCategory}) — ${zoneTooltip}`}
                                    >
                                      <div className="relative h-[16px] w-full flex items-end bg-[var(--mr-wb-inset)] rounded-xs overflow-hidden px-[1px] pt-[2px]">
                                        {effort.slices.map((s, idx) => (
                                          <div
                                            key={idx}
                                            style={{
                                              width: `${s.widthPct}%`,
                                              height: `${s.heightPct}%`,
                                              backgroundColor: s.color,
                                            }}
                                            className="border-r last:border-r-0 border-white/15 dark:border-black/25 first:rounded-tl-[1px] last:rounded-tr-[1px]"
                                          />
                                        ))}
                                        <div className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#0D9488]/80" />
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}

                              {/* Planned Workout Cards with Effort Stripe & Skyline */}
                              {cell.dayPlanned.map((ev) => {
                                const evStripe = buildDayPlannedEffortStripe(
                                  cell.dateStr,
                                  [ev],
                                  w,
                                  cell.dayActivities
                                );
                                if (!evStripe) return null;
                                return (
                                  <div
                                    key={ev.id}
                                    data-testid={`calendar-planned-card-${ev.id}`}
                                    draggable={Boolean(onUpdatePlannedEvent)}
                                    onDragStart={(e) => {
                                      setDraggingEventId(ev.id);
                                      setCalendarDragPayload(e.dataTransfer, ev.id);
                                    }}
                                    onDragEnd={() => {
                                      setDraggingEventId(null);
                                      setDragOverDateStr(null);
                                    }}
                                    className={`rounded-xl bg-[var(--mr-wb-inset)]/85 overflow-hidden flex flex-col transition-opacity ${
                                      onUpdatePlannedEvent ? 'cursor-grab active:cursor-grabbing' : ''
                                    } ${draggingEventId === ev.id ? 'opacity-50' : ''}`}
                                  >
                                    {/* Top Effort Stripe along Planned Card Header */}
                                    <div className="h-[3px] w-full flex">
                                      {evStripe.steps.map((s, i) => (
                                        <div
                                          key={i}
                                          style={{
                                            width: `${s.widthPct}%`,
                                            backgroundColor: s.color,
                                          }}
                                          className="h-full"
                                        />
                                      ))}
                                    </div>

                                    <div className="p-2 space-y-1.5">
                                      <div className="flex items-start justify-between gap-1">
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-ap-muted dark:text-ap-muted-dark">
                                            <span>{ev.sportCategory}</span>
                                            <span>·</span>
                                            <span className={`font-semibold ${evStripe.dominantZone.inkClass}`}>
                                              {evStripe.dominantZone.code}
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => handleOpenBuilderForDate(ev.date.slice(0, 10), ev)}
                                            className="block w-full text-left text-[11.5px] font-semibold text-ap-ink dark:text-ap-chalk hover:opacity-80 line-clamp-2 leading-snug cursor-pointer mt-0.5"
                                            title="Click to edit workout in place"
                                          >
                                            {ev.name}
                                          </button>
                                          {formatSessionLogisticsLine(ev) && (
                                            <div className="mt-0.5 flex items-center gap-1 text-[10.5px] font-mono text-ap-muted dark:text-ap-muted-dark truncate">
                                              <MapPin className="w-3 h-3 shrink-0" />
                                              <span className="truncate">{formatSessionLogisticsLine(ev)}</span>
                                            </div>
                                          )}
                                        </div>
                                        {pendingDeletePlannedId === ev.id ? (
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                onDeletePlannedEvent(ev.id);
                                                setPendingDeletePlannedId(null);
                                              }}
                                              className="min-h-[44px] xl:min-h-0 px-2.5 xl:px-2 py-1 xl:py-0.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-2xs font-bold cursor-pointer"
                                            >
                                              Del
                                            </button>
                                            <button
                                              type="button"
                                              aria-label="Cancel planned workout deletion"
                                              onClick={() => setPendingDeletePlannedId(null)}
                                              className="min-h-[44px] min-w-[44px] xl:min-h-0 xl:min-w-0 px-2.5 xl:px-2 py-1 xl:py-0.5 rounded-full bg-[var(--mr-wb-surface)] text-ap-ink dark:text-ap-chalk text-2xs cursor-pointer"
                                            >
                                              ×
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setPendingDeletePlannedId(ev.id)}
                                            aria-label={`Delete planned workout ${ev.name}`}
                                            className="min-h-[44px] min-w-[44px] xl:min-h-0 xl:min-w-0 p-1 rounded-full inline-flex items-center justify-center text-ap-muted dark:text-ap-muted-dark hover:text-rose-500 transition-colors cursor-pointer"
                                            title="Delete planned workout"
                                          >
                                            <Trash2 className="w-3.5 h-3.5 xl:w-3 xl:h-3" />
                                          </button>
                                        )}
                                      </div>

                                      {evStripe.steps.length > 0 && (
                                        <div className="relative h-5 w-full flex items-end gap-[1px] pt-0.5 bg-[var(--mr-wb-surface)]/75 px-0.5 rounded-xs overflow-hidden">
                                          {evStripe.steps.map((s, i) => (
                                            <div
                                              key={i}
                                              style={{
                                                width: `${s.widthPct}%`,
                                                height: `${s.heightPct}%`,
                                                backgroundColor: s.color,
                                              }}
                                              className="rounded-t-[1px]"
                                              title={`${s.label} (${s.durationMins}m · ${s.zoneCode})`}
                                            />
                                          ))}
                                          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0D9488]/80" />
                                        </div>
                                      )}

                                      <div className="flex items-center justify-between text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                                        <span>{formatCompactDuration(ev.plannedDurationSecs)}</span>
                                        <span>Load ~{ev.plannedLoad}</span>
                                      </div>

                                      {(ev.sportCategory === 'Running' &&
                                        Boolean(inferTrackWorkoutSpecFromPlannedEvent(ev))) ||
                                      Boolean(ev.workoutSyntax) ||
                                      Boolean(onUpdatePlannedEvent) ? (
                                        <div className="space-y-1.5 pt-1 border-t border-[var(--mr-wb-hairline)]">
                                          <div className="flex flex-wrap items-center gap-1">
                                            {ev.sportCategory === 'Running' &&
                                              inferTrackWorkoutSpecFromPlannedEvent(ev) && (
                                                <button
                                                  type="button"
                                                  data-testid="calendar-launch-stopwatch"
                                                  onClick={() => handleLaunchPlannedInStopwatch(ev)}
                                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-ap-clay hover:bg-ap-clay-dark dark:bg-ap-volt dark:hover:bg-ap-clay-dark text-white dark:text-ap-volt-ink text-2xs font-mono font-bold transition-colors cursor-pointer whitespace-nowrap"
                                                  title="Stage this track session in Trackside Stopwatch"
                                                >
                                                  <Timer className="w-3 h-3" weight="bold" />
                                                  <span>Track</span>
                                                </button>
                                              )}
                                            <button
                                              type="button"
                                              data-testid="calendar-edit-planned-workout"
                                              onClick={() => handleOpenBuilderForDate(ev.date.slice(0, 10), ev)}
                                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--mr-wb-surface)] text-ap-ink dark:text-ap-chalk text-2xs font-mono font-semibold hover:opacity-85 transition-opacity cursor-pointer"
                                              title="Edit workout in place"
                                            >
                                              <span>Edit</span>
                                            </button>
                                            {onUpdatePlannedEvent && (
                                              <button
                                                type="button"
                                                data-testid={`calendar-move-planned-btn-${ev.id}`}
                                                aria-label={`Move ${ev.name} to another date`}
                                                onClick={() => {
                                                  setMovingEventId((prev) =>
                                                    prev === ev.id ? null : ev.id
                                                  );
                                                  setMoveTargetDate(ev.date.slice(0, 10));
                                                }}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--mr-wb-surface)] text-ap-ink dark:text-ap-chalk text-2xs font-mono font-semibold hover:opacity-85 transition-opacity cursor-pointer"
                                                title="Move workout to another date"
                                              >
                                                <ArrowsLeftRight className="w-3 h-3" />
                                                <span>Move</span>
                                              </button>
                                            )}
                                            {ev.workoutSyntax && (
                                              <details className="relative inline-block">
                                                <summary className="list-none inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--mr-wb-surface)] text-ap-ink dark:text-ap-chalk text-2xs font-mono font-semibold hover:opacity-85 transition-opacity cursor-pointer select-none">
                                                  <Download className="w-3 h-3" weight="bold" />
                                                  <span>Export ▾</span>
                                                </summary>
                                                <div className="absolute right-0 bottom-full mb-1 z-30 w-44 rounded-xl liquid-glass p-1 space-y-0.5 shadow-xl border border-[var(--mr-wb-hairline-strong)]">
                                                  <CalendarWatchPushItems
                                                    options={{
                                                      name: ev.name,
                                                      sport: ev.sportCategory,
                                                      workoutSyntax: ev.workoutSyntax,
                                                      description: ev.description,
                                                      ftpWatts: athleteProfile?.ftp || athleteFtp || 280,
                                                      lthrBpm: athleteProfile?.lthr || 170,
                                                      thresholdPaceSecsPerKm: athleteProfile?.thresholdPaceSecsPerKm || 250,
                                                      dateIso: ev.date.slice(0, 10),
                                                    }}
                                                    onPushResult={(msg, pushed) =>
                                                      setWatchPushBanner({
                                                        text: msg,
                                                        tone: pushed ? 'ok' : 'warn',
                                                      })
                                                    }
                                                  />
                                                  <button
                                                    type="button"
                                                    data-testid="calendar-export-fit"
                                                    onClick={() => handleExportPlannedFit(ev)}
                                                    className="w-full min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 rounded-full text-left text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] cursor-pointer"
                                                    title="Download Garmin .FIT workout file"
                                                  >
                                                    <Download className="w-3 h-3" weight="bold" />
                                                    <span>.FIT</span>
                                                  </button>
                                                  <button
                                                    type="button"
                                                    data-testid="calendar-export-zwo"
                                                    onClick={() => handleExportPlannedZwo(ev)}
                                                    className="w-full min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 rounded-full text-left text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] cursor-pointer"
                                                    title="Download Zwift .ZWO workout file"
                                                  >
                                                    <Download className="w-3 h-3" weight="bold" />
                                                    <span>.ZWO</span>
                                                  </button>
                                                  {ev.sportCategory === 'Cycling' && (
                                                    <button
                                                      type="button"
                                                      data-testid="calendar-export-erg"
                                                      onClick={() => handleExportPlannedErg(ev)}
                                                      className="w-full min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 rounded-full text-left text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] cursor-pointer"
                                                      title="Download TrainerRoad .ERG workout file"
                                                    >
                                                      <Download className="w-3 h-3" weight="bold" />
                                                      <span>.ERG</span>
                                                    </button>
                                                  )}
                                                  <button
                                                    type="button"
                                                    data-testid="calendar-share-workout"
                                                    onClick={() => handleSharePlannedWorkout(ev)}
                                                    className="w-full min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 rounded-full text-left text-2xs font-mono font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] cursor-pointer"
                                                    title="Share interactive preview or PNG card"
                                                  >
                                                    <ShareNetwork className="w-3 h-3" weight="bold" />
                                                    <span>Share</span>
                                                  </button>
                                                </div>
                                              </details>
                                            )}
                                          </div>
                                          {movingEventId === ev.id && onUpdatePlannedEvent && (
                                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                              <input
                                                type="date"
                                                aria-label={`New date for ${ev.name}`}
                                                data-testid={`calendar-move-date-input-${ev.id}`}
                                                value={moveTargetDate}
                                                onChange={(e) => setMoveTargetDate(e.target.value)}
                                                className="min-w-0 flex-1 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-1.5 py-0.5 text-2xs font-mono text-ap-ink dark:text-ap-chalk"
                                              />
                                              <button
                                                type="button"
                                                data-testid={`calendar-move-confirm-${ev.id}`}
                                                onClick={() => {
                                                  if (
                                                    moveTargetDate &&
                                                    moveTargetDate !== ev.date.slice(0, 10)
                                                  ) {
                                                    void onUpdatePlannedEvent(
                                                      ev.id,
                                                      buildReschedulePlannedEventPatch(
                                                        ev,
                                                        moveTargetDate
                                                      )
                                                    );
                                                  }
                                                  setMovingEventId(null);
                                                }}
                                                className="px-2.5 py-0.5 rounded-full bg-ap-clay text-white dark:bg-ap-volt dark:text-ap-volt-ink text-2xs font-bold cursor-pointer"
                                              >
                                                Apply
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      ) : null}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          <div className="pt-1" />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Structured Visual Workout Builder Modal */}
      {isBuilderOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => {
            setIsBuilderOpen(false);
            setEditingPlannedEvent(null);
          }}
        >
          <div
            ref={builderDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="thresh-workout-builder-title"
            tabIndex={-1}
            className="w-full max-w-2xl rounded-2xl liquid-glass border border-[var(--mr-wb-hairline-strong)] p-5 sm:p-6 space-y-4 shadow-2xl focus:outline-none my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--mr-wb-hairline)] pb-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="thresh-workout-builder-title"
                  className="text-lg font-bold text-ap-ink dark:text-ap-chalk"
                >
                  {editingPlannedEvent
                    ? `Edit Session · ${editingPlannedEvent.name}`
                    : `Schedule Session for ${builderDate}`}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full ap-status-info text-2xs font-mono uppercase font-semibold">
                  Visual Builder
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsBuilderOpen(false);
                  setEditingPlannedEvent(null);
                }}
                aria-label="Close workout builder"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-ap-muted dark:text-ap-muted-dark hover:bg-[var(--mr-wb-inset)] hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <VisualWorkoutBuilder
              dateIso={builderDate}
              defaultSport={
                selectedSport !== 'ALL'
                  ? selectedSport
                  : effectiveActiveTeam?.brand?.primarySport === 'Running' ||
                      athleteProfile?.primarySport === 'Running'
                    ? 'Running'
                    : 'Cycling'
              }
              athleteProfile={athleteProfile}
              athleteFtp={athleteFtp}
              distanceUnit={distanceUnit}
              initialEvent={editingPlannedEvent}
              activeTeam={effectiveActiveTeam}
              submitLabel={editingPlannedEvent ? 'Save Changes' : 'Save to Calendar'}
              onSave={handleSaveVisualBuilderWorkout}
              onCancel={() => {
                setIsBuilderOpen(false);
                setEditingPlannedEvent(null);
              }}
              onOpenTracksideStopwatch={() => {
                setIsBuilderOpen(false);
                setEditingPlannedEvent(null);
                onOpenTracksideStopwatch?.();
              }}
            />
          </div>
        </div>
      )}

      <CalendarPlannedTooltip
        hoveredPrescription={hoveredPrescription}
        getSportIcon={getSportIcon}
      />
    </div>
  );
};

export const CalendarView = React.memo(CalendarViewInner);
