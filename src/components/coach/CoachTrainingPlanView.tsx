import React, { Suspense, useMemo, useState } from 'react';
import type {
  AthleteProfile,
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
import { Calendar, Plus } from '../icons/PhosphorIcons';

const CalendarView = lazyWithRetry(
  () => import('../CalendarView').then((m) => ({ default: m.CalendarView })),
  { chunkKey: 'CoachCalendarView', restoreTab: 'coach' }
);

const TeamCalendarSubscribeButton = lazyWithRetry(
  () =>
    import('../calendar/TeamCalendarSubscribeButton').then((m) => ({
      default: m.TeamCalendarSubscribeButton,
    })),
  { chunkKey: 'TeamCalendarSubscribeButton', restoreTab: 'coach' }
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
  onOpenWorkoutsTab,
}) => {
  const [calendarGroupFilter, setCalendarGroupFilter] = useState<CoachEventGroup | 'ALL'>('ALL');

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
      {/* Clustered Desktop Header — Actions sit tight beside title, never stretched across wide monitors */}
      <div className="px-0.5 py-1 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-ap-clay dark:text-ap-volt shrink-0" />
          <h2 className="text-sm sm:text-base font-extrabold text-ap-ink dark:text-ap-chalk">
            Training Plan
          </h2>
          <span className="text-xs text-ap-muted dark:text-ap-muted-dark font-medium">
            Workouts &amp; Weekly Schedule
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="training-plan-new-workout-btn"
            onClick={onOpenWorkoutsTab}
            className="ap-btn-primary rounded-full !min-h-[38px] px-3.5 py-1 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Workout</span>
          </button>
          {activeTeam && (
            <Suspense fallback={null}>
              <TeamCalendarSubscribeButton
                teamId={activeTeam.brand.teamId}
                isDemoMode={isDemoTeam}
                canRotate
                compact
                label="Calendar Feed"
                testId="training-plan-calendar-subscribe-btn"
              />
            </Suspense>
          )}
        </div>
      </div>

      {teamPlanError && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50/90 dark:bg-red-950/50 px-3.5 py-2 text-xs font-semibold text-red-700 dark:text-red-300"
        >
          {teamPlanError}
        </div>
      )}

      {activeTeam && activeTeam.brand.programDiscipline !== 'CROSS_COUNTRY' && (
        <div
          role="group"
          aria-label="Filter training plan by event group"
          className="flex flex-wrap items-center gap-1.5 px-0.5"
        >
          <span className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark font-bold mr-1">
            Event Group:
          </span>
          {VALID_EVENT_GROUP_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              data-testid={`calendar-group-filter-${chip.id.toLowerCase()}`}
              aria-pressed={calendarGroupFilter === chip.id}
              onClick={() => setCalendarGroupFilter(chip.id)}
              className={`min-h-[36px] px-3 py-1 rounded-full text-2xs font-mono font-semibold transition-colors cursor-pointer ${
                calendarGroupFilter === chip.id
                  ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)]'
                  : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk hover:bg-black/[0.08] dark:hover:bg-white/[0.12]'
              }`}
            >
              {chip.label}
            </button>
          ))}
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
          />
        </Suspense>
      </WorkspaceErrorBoundary>
    </div>
  );
};
