import React, { Suspense, useMemo, useState } from 'react';
import type {
  AthleteProfile,
  CoachComplexityTier,
  CoachEventGroup,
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
} from '../../types';
import type { PlannedEventBatchItem } from '../GoalsView';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { WorkspaceErrorBoundary } from '../WorkspaceErrorBoundary';
import { Calendar } from '../icons/PhosphorIcons';

const CalendarView = lazyWithRetry(
  () => import('../CalendarView').then((m) => ({ default: m.CalendarView })),
  { chunkKey: 'CoachCalendarView', restoreTab: 'coach' }
);

const VALID_EVENT_GROUP_CHIPS: ReadonlyArray<{ id: CoachEventGroup | 'ALL'; label: string }> = [
  { id: 'ALL', label: 'All Groups' },
  { id: 'DISTANCE', label: 'Distance' },
  { id: 'MID_DISTANCE', label: 'Mid-Dist' },
  { id: 'SPRINTS', label: 'Sprints' },
  { id: 'HURDLES', label: 'Hurdles' },
  { id: 'JUMPS', label: 'Jumps' },
  { id: 'POLE_VAULT', label: 'Pole Vault' },
  { id: 'THROWS', label: 'Throws' },
  { id: 'MULTI', label: 'Multi' },
];

export interface CoachTrainingPlanViewProps {
  teamPlanError: string | null;
  activeTeam: TeamSummaryWithRole | null;
  selfProfile: AthleteProfile;
  athleteFtp: number;
  teamPlanEvents: PlannedWorkoutEvent[];
  effectiveActivities: UnifiedActivity[];
  effectiveWellnessDays: UnifiedWellnessDay[];
  effectiveTargetGoals: TargetGoal[];
  envFilter: EnvironmentFilter;
  selectedSport: SportCategory | 'ALL';
  onSelectSport: (sport: SportCategory | 'ALL') => void;
  distanceUnit: DistanceUnit;
  isDemoTeam: boolean;
  complexityTier?: CoachComplexityTier;
  onSelectActivityAndOpenTab: (act: UnifiedActivity) => void;
  onCreateTeamEvent: (eventInput: {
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
  onUpdateTeamEvent: (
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
  onDeleteTeamEvent: (id: string) => Promise<void>;
  onDeleteTeamPlanBlock?: (planBlockId: string) => Promise<void>;
  onBatchCreateTeamEvents: (items: PlannedEventBatchItem[]) => Promise<void>;
  onOpenAthleteToday: () => void;
  onOpenProfileModal: () => void;
  onOpenGoalsTab: () => void;
  onOpenOfficialRaceModal: () => void;
  onOpenCoachWithPrompt: (prompt: string) => void;
  onOpenStopwatchDirect: () => void;
  onOpenWorkoutsTab: () => void;
}

export const CoachTrainingPlanView: React.FC<CoachTrainingPlanViewProps> = ({
  teamPlanError,
  activeTeam,
  selfProfile,
  athleteFtp,
  teamPlanEvents,
  effectiveActivities,
  effectiveWellnessDays,
  effectiveTargetGoals,
  envFilter,
  selectedSport,
  onSelectSport,
  distanceUnit,
  isDemoTeam,
  complexityTier,
  onSelectActivityAndOpenTab,
  onCreateTeamEvent,
  onUpdateTeamEvent,
  onDeleteTeamEvent,
  onDeleteTeamPlanBlock,
  onBatchCreateTeamEvents,
  onOpenAthleteToday,
  onOpenProfileModal,
  onOpenGoalsTab,
  onOpenOfficialRaceModal,
  onOpenCoachWithPrompt,
  onOpenStopwatchDirect,
}) => {
  const [calendarGroupFilter, setCalendarGroupFilter] = useState<CoachEventGroup | 'ALL'>('ALL');

  const effectiveComplexityTier: CoachComplexityTier = useMemo(() => {
    if (complexityTier) return complexityTier;
    try {
      const saved =
        typeof window !== 'undefined'
          ? window.localStorage.getItem('thresh_coach_complexity_tier')
          : null;
      if (saved === 'PRO' || saved === 'ESSENTIALS') return saved;
    } catch {
      // ignore storage failures
    }
    return activeTeam?.brand?.orgType === 'COLLEGIATE' ? 'PRO' : 'ESSENTIALS';
  }, [complexityTier, activeTeam?.brand?.orgType]);

  const filteredCalendarEvents = useMemo(() => {
    if (calendarGroupFilter === 'ALL' || !activeTeam) return teamPlanEvents;
    const broadcastMap = new Map(
      (activeTeam.broadcastWorkouts || []).map((bw) => [bw.broadcastId, bw])
    );
    return teamPlanEvents.filter((ev) => {
      const bc = broadcastMap.get(ev.id);
      if (!bc || !bc.targetEventGroups || bc.targetEventGroups.length === 0) {
        return true;
      }
      return bc.targetEventGroups.includes(calendarGroupFilter);
    });
  }, [calendarGroupFilter, activeTeam, teamPlanEvents]);

  return (
    <div data-testid="coach-training-plan-view" className="space-y-3">
      {/* Compact Header Row: Title + Group Dropdown (Feed & + Schedule live in CalendarView toolbar below — zero duplicates) */}
      <div className="px-0.5 py-1 flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-ap-clay dark:text-ap-volt shrink-0" />
          <h2 className="text-sm sm:text-base font-extrabold text-ap-ink dark:text-ap-chalk">
            Training Plan
          </h2>
        </div>

        {activeTeam && activeTeam.brand.programDiscipline !== 'CROSS_COUNTRY' && (
          <select
            data-testid="calendar-group-filter-select"
            aria-label="Filter training plan by event group"
            value={calendarGroupFilter}
            onChange={(e) => setCalendarGroupFilter(e.target.value as CoachEventGroup | 'ALL')}
            className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
          >
            {VALID_EVENT_GROUP_CHIPS.map((chip) => (
              <option key={chip.id} value={chip.id}>
                {chip.label}
              </option>
            ))}
          </select>
        )}
      </div>

      {teamPlanError && (
        <div
          role="alert"
          className="rounded-xl ap-status-strained px-3.5 py-2 text-xs font-semibold"
        >
          {teamPlanError}
        </div>
      )}

      <WorkspaceErrorBoundary fallbackTitle="Team Training Plan" restoreTab="coach">
        <Suspense
          fallback={
            <div className="h-80 rounded-2xl mr-open-surface flex items-center justify-center text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
              Loading Training Plan…
            </div>
          }
        >
          <CalendarView
            activities={effectiveActivities}
            wellnessDays={effectiveWellnessDays}
            plannedEvents={filteredCalendarEvents}
            targetGoals={effectiveTargetGoals}
            envFilter={envFilter}
            selectedSport={selectedSport}
            onSelectSport={onSelectSport}
            distanceUnit={distanceUnit}
            athleteFtp={athleteFtp}
            athleteProfile={selfProfile}
            onSelectActivity={onSelectActivityAndOpenTab}
            onCreatePlannedEvent={onCreateTeamEvent}
            onUpdatePlannedEvent={onUpdateTeamEvent}
            onDeletePlannedEvent={onDeleteTeamEvent}
            onDeletePlanBlock={onDeleteTeamPlanBlock}
            onBatchCreatePlannedEvents={onBatchCreateTeamEvents}
            onOpenTodayWorkout={onOpenAthleteToday}
            onOpenAthleteProfileModal={onOpenProfileModal}
            onOpenGoalsArchitect={onOpenGoalsTab}
            onOpenOfficialRaceModal={onOpenOfficialRaceModal}
            onOpenCoachWithPrompt={onOpenCoachWithPrompt}
            onOpenTracksideStopwatch={onOpenStopwatchDirect}
            activeTeam={activeTeam}
            isSampleDemoMode={isDemoTeam}
            hideProMetrics={effectiveComplexityTier === 'ESSENTIALS'}
          />
        </Suspense>
      </WorkspaceErrorBoundary>
    </div>
  );
};
