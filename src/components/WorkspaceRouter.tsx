import React, { Suspense, useEffect, useState } from 'react';
import { Activity, Calendar, Timer } from './icons/PhosphorIcons';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { buildWatchlessSelfLoggedActivity } from '../utils/delegatedTimingRoute';
import type { DelegatedTimingSessionRecord } from '../types';
import { WorkspaceErrorBoundary } from './WorkspaceErrorBoundary';
import { useSessionAuth } from '../contexts/SessionAuthContext';
import { useTelemetryWorkspace } from '../contexts/TelemetryWorkspaceContext';
import { useTeamCoach } from '../contexts/TeamCoachContext';

const CalendarView = lazyWithRetry(
  () => import('./CalendarView').then((m) => ({ default: m.CalendarView })),
  { chunkKey: 'CalendarView', restoreTab: 'calendar' }
);
const FitnessHealthView = lazyWithRetry(
  () => import('./FitnessHealthView').then((m) => ({ default: m.FitnessHealthView })),
  { chunkKey: 'FitnessHealthView', restoreTab: 'fitness' }
);
const TodayPhysiologyDeepDive = lazyWithRetry(
  () => import('./TodayPhysiologyDeepDive').then((m) => ({ default: m.TodayPhysiologyDeepDive })),
  { chunkKey: 'TodayPhysiologyDeepDive', restoreTab: 'fitness' }
);
const ActivitiesView = lazyWithRetry(
  () => import('./ActivitiesView').then((m) => ({ default: m.ActivitiesView })),
  { chunkKey: 'ActivitiesView', restoreTab: 'activities' }
);
const GoalsView = lazyWithRetry(
  () => import('./GoalsView').then((m) => ({ default: m.GoalsView })),
  { chunkKey: 'GoalsView', restoreTab: 'totals' }
);
const TracksideStopwatchView = lazyWithRetry(
  () => import('./TracksideStopwatchView').then((m) => ({ default: m.TracksideStopwatchView })),
  { chunkKey: 'TracksideStopwatchView', restoreTab: 'stopwatch' }
);
const CoachWorkspaceView = lazyWithRetry(
  () => import('./CoachWorkspaceView').then((m) => ({ default: m.CoachWorkspaceView })),
  { chunkKey: 'CoachWorkspaceView', restoreTab: 'coach' }
);
const DelegatedTimingPadPage = lazyWithRetry(
  () =>
    import('./stopwatch/DelegatedTimingPadPage').then((m) => ({
      default: m.DelegatedTimingPadPage,
    })),
  { chunkKey: 'DelegatedTimingPadPage', restoreTab: 'fitness' }
);
const SchoolAthleteWorkspace = lazyWithRetry(
  () =>
    import('./athlete/SchoolAthleteWorkspace').then((m) => ({
      default: m.SchoolAthleteWorkspace,
    })),
  { chunkKey: 'SchoolAthleteWorkspace', restoreTab: 'fitness' }
);
const ParentFamilyWorkspace = lazyWithRetry(
  () =>
    import('./athlete/ParentFamilyWorkspace').then((m) => ({
      default: m.ParentFamilyWorkspace,
    })),
  { chunkKey: 'ParentFamilyWorkspace', restoreTab: 'fitness' }
);

export const ViewLoadingSkeleton: React.FC = () => (
  <div className="rounded-2xl liquid-glass p-8 text-center text-xs font-mono text-slate-500 dark:text-slate-400 animate-pulse">
    Loading workspace view...
  </div>
);

export const WorkspaceRouter: React.FC = () => {
  const [activeDelegatedAssignment, setActiveDelegatedAssignment] =
    useState<DelegatedTimingSessionRecord | null>(null);
  const {
    distanceUnit,
    resendConfigured,
    isSampleDemoMode,
    isSchoolAthleteMode = false,
    onSwitchToAnalyticsView,
    plainLanguageMode,
    stravaSyncWindow,
  } = useSessionAuth();
  const {
    activeTab,
    setActiveTab,
    effectiveActivities,
    effectiveWellnessDays,
    effectivePlannedEvents,
    effectiveTargetGoals,
    effectiveAnnualMileageGoals,
    effectiveGearItems,
    effectiveSessionCheckIns,
    onRecordSessionCheckIn,
    envFilter,
    setEnvFilter,
    selectedSport,
    setSelectedSport,
    athleteFtp,
    latestWeightKg,
    latestCtl,
    effectiveAthleteProfile,
    selectedActivity,
    benchmarkSegments,
    isScanningSegments,
    isHydratingRoutes,
    handleSelectActivityAndOpenTab,
    handleCalendarCreatePlannedEvent,
    handleUpdatePlannedEvent,
    handleDeletePlannedEvent,
    handleDeletePlanBlock,
    handleBatchCreatePlannedEvents,
    handleOpenTodayTab,
    handleOpenProfileModal,
    handleOpenGoalsTab,
    handleOpenOfficialRaceModal,
    handleOpenCoachWithPrompt,
    handleOpenRosterModal,
    handleOpenDataSources: onOpenDataSources,
    handleCreatePlannedEvent,
    handleSelectActivity,
    loadStreamsForActivity,
    handleScanMoreSegments,
    handleHydrateMoreRoutes,
    handleToggleActivityKudos,
    handleAddActivityComment,
    handleImportSingleParsedActivity,
    handleImportMultipleParsedActivities,
    handleOpenActivitiesTab,
    handleUpdateAnnualMileageGoal,
    handleAddTargetGoal,
    handleDeleteTargetGoal,
    handleSaveGearItems,
    handleSaveProfileOverride,
    handleSwitchToCalendarTab,
  } = useTelemetryWorkspace();
  const {
    primaryAthleteDisplayName,
    combinedRoster,
    myTeams,
    activeTeamId,
    coachSubTab,
    setCoachSubTab,
    activeTeam,
    activeViewedAthleteId,
    onSelectAthleteViewportFromWorkspace: onSelectAthleteViewport,
    onSelectActiveTeam,
    onTeamsUpdated,
    onOpenPublicTeamHub,
    onOpenCoachGuide,
    onOpenTeamMessages,
    handleSaveStopwatchActivities,
    handleFlushStopwatchOutbox,
  } = useTeamCoach();
  // Warm lazy workspace chunks on idle so trackside Airplane Mode navigation never hits network
  const isStaffRole = Boolean(
    activeTeam &&
      (activeTeam.myRole === 'HEAD_COACH' ||
        activeTeam.myRole === 'ASSISTANT_COACH' ||
        activeTeam.myRole === 'ORG_ADMIN' ||
        activeTeam.myRole === 'ATHLETIC_TRAINER')
  );
  const isParentRole = activeTeam?.myRole === 'PARENT_FOLLOWER';
  const canAccessCoachWorkspace = Boolean(isSampleDemoMode || isStaffRole || !activeTeam);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('./CalendarView');
      void import('./TracksideStopwatchView');
      void import('./ActivitiesView');
      if (isStaffRole) {
        void import('./CoachWorkspaceView');
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [isStaffRole]);

  return (
    <WorkspaceErrorBoundary
      resetKey={activeTab}
      restoreTab={activeTab}
      fallbackTitle="Workspace View Needs Recovery"
    >
      <Suspense fallback={<ViewLoadingSkeleton />}>
      {/* Contextual Sub-Switcher inside Training Calendar (Calendar | Activity Log + quick Stopwatch / Plan Builder) */}
      {!isParentRole && (activeTab === 'calendar' || activeTab === 'activities') && (
        <div className="rounded-2xl liquid-glass px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Training Calendar views"
            className="flex items-center gap-1 p-1 bg-white/80 dark:bg-[#121B15]/90 border border-emerald-900/15 dark:border-ap-edge rounded-xl shadow-xs"
          >
            <button
              type="button"
              role="tab"
              data-testid="calendar-subview-grid"
              aria-selected={activeTab === 'calendar'}
              onClick={() => setActiveTab('calendar')}
              className={`min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold tracking-tight transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'calendar'
                  ? 'ap-nav-volt-active shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="calendar-subview-log"
              aria-selected={activeTab === 'activities'}
              onClick={() => setActiveTab('activities')}
              className={`min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold tracking-tight transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'activities'
                  ? 'ap-nav-volt-active shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Activity Log ({effectiveActivities.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="calendar-bar-stopwatch-btn"
              onClick={() => setActiveTab('stopwatch')}
              className="min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-xl liquid-glass-subtle hover:border-ap-frame text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Timer className="w-3.5 h-3.5 ap-text-brand" />
              <span>
                {activeTeam?.brand?.programDiscipline === 'CROSS_COUNTRY'
                  ? 'Practice Timer'
                  : 'Time on Track'}
              </span>
            </button>
          </div>
        </div>
      )}

      {activeTab === 'calendar' && (
        <CalendarView
          activities={effectiveActivities}
          wellnessDays={effectiveWellnessDays}
          plannedEvents={effectivePlannedEvents}
          targetGoals={effectiveTargetGoals}
          envFilter={envFilter}
          selectedSport={selectedSport}
          onSelectSport={setSelectedSport}
          distanceUnit={distanceUnit}
          athleteFtp={athleteFtp}
          athleteProfile={effectiveAthleteProfile}
          activeTeam={activeTeam}
          isSampleDemoMode={isSampleDemoMode}
          onSelectActivity={handleSelectActivityAndOpenTab}
          onCreatePlannedEvent={handleCalendarCreatePlannedEvent}
          onUpdatePlannedEvent={handleUpdatePlannedEvent}
          onDeletePlannedEvent={handleDeletePlannedEvent}
          onDeletePlanBlock={handleDeletePlanBlock}
          onBatchCreatePlannedEvents={handleBatchCreatePlannedEvents}
          onOpenTodayWorkout={handleOpenTodayTab}
          onOpenAthleteProfileModal={handleOpenProfileModal}
          onOpenGoalsArchitect={handleOpenGoalsTab}
          onOpenOfficialRaceModal={handleOpenOfficialRaceModal}
          onOpenCoachWithPrompt={handleOpenCoachWithPrompt}
          onOpenTracksideStopwatch={() => setActiveTab('stopwatch')}
        />
      )}

      {isParentRole && activeTab !== 'calendar' && (
          <ParentFamilyWorkspace
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            activeTeam={activeTeam}
            myTeams={myTeams}
            isSampleDemoMode={isSampleDemoMode}
            selfName={primaryAthleteDisplayName}
            onTeamsUpdated={onTeamsUpdated}
            onOpenTeamMessages={onOpenTeamMessages}
          />
        )}

      {activeTeam?.myRole !== 'PARENT_FOLLOWER' &&
        isSchoolAthleteMode &&
        activeTeam &&
        (activeTab === 'fitness' ||
          activeTab === 'school_workouts' ||
          activeTab === 'school_meets') && (
          <SchoolAthleteWorkspace
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            activeTeam={activeTeam}
            myTeams={myTeams}
            isSampleDemoMode={isSampleDemoMode}
            selfName={primaryAthleteDisplayName}
            athleteProfile={effectiveAthleteProfile}
            plannedEvents={effectivePlannedEvents}
            activities={effectiveActivities}
            sessionCheckIns={effectiveSessionCheckIns}
            onTeamsUpdated={onTeamsUpdated}
            onRecordSessionCheckIn={(input, swap) => onRecordSessionCheckIn?.(input, swap)}
            onLogWatchlessCompletion={(input) => {
              handleImportSingleParsedActivity(buildWatchlessSelfLoggedActivity(input));
            }}
            onLaunchDelegatedTiming={(assignment) => setActiveDelegatedAssignment(assignment)}
            onSwitchToAnalyticsView={() => onSwitchToAnalyticsView?.()}
          />
        )}

      {!isParentRole &&
        !(
          activeTeam &&
          isSchoolAthleteMode &&
          (activeTab === 'fitness' ||
            activeTab === 'school_workouts' ||
            activeTab === 'school_meets')
        ) &&
        activeTab === 'fitness' && (
        <div className="space-y-3.5">
          <FitnessHealthView
            wellnessDays={effectiveWellnessDays}
            plannedEvents={effectivePlannedEvents}
            activities={effectiveActivities}
            athleteProfile={effectiveAthleteProfile}
            activeTeam={activeTeam}
            myTeams={myTeams}
            isSampleDemoMode={isSampleDemoMode}
            onTeamsUpdated={onTeamsUpdated}
            distanceUnit={distanceUnit}
            plainLanguageMode={plainLanguageMode}
            sessionCheckIns={effectiveSessionCheckIns}
            onRecordSessionCheckIn={(input, swap) => onRecordSessionCheckIn?.(input, swap)}
            selfName={primaryAthleteDisplayName}
            selfProfile={effectiveAthleteProfile}
            selfWellnessDays={effectiveWellnessDays}
            connectedAthletes={combinedRoster}
            onOpenRosterModal={handleOpenRosterModal}
            onSelectActivity={handleSelectActivityAndOpenTab}
            onSyncMorphedToCalendar={handleCreatePlannedEvent}
            onOpenAthleteProfileModal={handleOpenProfileModal}
            onOpenDataSources={onOpenDataSources}
            onOpenCoachWithPrompt={handleOpenCoachWithPrompt}
            onQuickLogRun={handleImportSingleParsedActivity}
            onOpenTracksideStopwatch={() => setActiveTab('stopwatch')}
            onLaunchDelegatedTiming={(assignment) => setActiveDelegatedAssignment(assignment)}
            onLogWatchlessCompletion={(input) => {
              handleImportSingleParsedActivity(buildWatchlessSelfLoggedActivity(input));
            }}
          />

          <TodayPhysiologyDeepDive
            activities={effectiveActivities}
            wellnessDays={effectiveWellnessDays}
            annualMileageGoals={effectiveAnnualMileageGoals}
            targetGoals={effectiveTargetGoals}
            benchmarkSegments={benchmarkSegments}
            envFilter={envFilter}
            onSelectEnvFilter={setEnvFilter}
            distanceUnit={distanceUnit}
            athleteWeightKg={latestWeightKg}
            currentCtl={latestCtl}
            athleteProfile={effectiveAthleteProfile}
            isScanningSegments={isScanningSegments}
            stravaSyncWindow={stravaSyncWindow}
            standalone={false}
            initialOpen={false}
            initialSection="CURVES"
            onScanMoreSegments={handleScanMoreSegments}
            onSelectActivity={handleSelectActivityAndOpenTab}
            onOpenActivitiesSegments={handleOpenActivitiesTab}
            onOpenCoachWithPrompt={handleOpenCoachWithPrompt}
            onUpdateAnnualMileageGoal={handleUpdateAnnualMileageGoal}
            onSaveProfileOverride={handleSaveProfileOverride}
            onOpenOfficialRaceModal={handleOpenOfficialRaceModal}
            onOpenDataSources={onOpenDataSources}
          />
        </div>
      )}

      {activeTeam?.myRole !== 'PARENT_FOLLOWER' &&
        (activeTab === 'curves' || activeTab === 'trends' || activeTab === 'charts') && (
        <TodayPhysiologyDeepDive
          activities={effectiveActivities}
          wellnessDays={effectiveWellnessDays}
          annualMileageGoals={effectiveAnnualMileageGoals}
          targetGoals={effectiveTargetGoals}
          benchmarkSegments={benchmarkSegments}
          envFilter={envFilter}
          onSelectEnvFilter={setEnvFilter}
          distanceUnit={distanceUnit}
          athleteWeightKg={latestWeightKg}
          currentCtl={latestCtl}
          athleteProfile={effectiveAthleteProfile}
          isScanningSegments={isScanningSegments}
          stravaSyncWindow={stravaSyncWindow}
          standalone={true}
          initialOpen={true}
          initialSection={activeTab === 'curves' ? 'CURVES' : 'TRENDS'}
          initialTrendsSubView={activeTab === 'charts' ? 'CUSTOM_LAB' : 'TRENDS'}
          onScanMoreSegments={handleScanMoreSegments}
          onSelectActivity={handleSelectActivityAndOpenTab}
          onOpenActivitiesSegments={handleOpenActivitiesTab}
          onOpenCoachWithPrompt={handleOpenCoachWithPrompt}
          onUpdateAnnualMileageGoal={handleUpdateAnnualMileageGoal}
          onSaveProfileOverride={handleSaveProfileOverride}
          onOpenOfficialRaceModal={handleOpenOfficialRaceModal}
          onOpenDataSources={onOpenDataSources}
        />
      )}

      {activeTeam?.myRole !== 'PARENT_FOLLOWER' && activeTab === 'activities' && (
        <ActivitiesView
          activities={effectiveActivities}
          plannedEvents={effectivePlannedEvents}
          selectedSport={selectedSport}
          onSelectSport={setSelectedSport}
          envFilter={envFilter}
          onSelectEnvFilter={setEnvFilter}
          distanceUnit={distanceUnit}
          selectedActivity={selectedActivity}
          onSelectActivity={handleSelectActivity}
          onLoadActivityStreams={loadStreamsForActivity}
          onScanMoreSegments={handleScanMoreSegments}
          isScanningSegments={isScanningSegments}
          onHydrateMoreRoutes={handleHydrateMoreRoutes}
          isHydratingRoutes={isHydratingRoutes}
          onToggleKudos={handleToggleActivityKudos}
          onAddComment={handleAddActivityComment}
          onOpenOfficialRaceModal={handleOpenOfficialRaceModal}
          onImportParsedActivity={handleImportSingleParsedActivity}
          onImportParsedActivities={handleImportMultipleParsedActivities}
          onOpenTracksideStopwatch={() => setActiveTab('stopwatch')}
          athleteWeightKg={latestWeightKg}
          athleteProfile={effectiveAthleteProfile}
        />
      )}

      {activeTeam?.myRole !== 'PARENT_FOLLOWER' && activeTab === 'totals' && (
        <GoalsView
          annualMileageGoals={effectiveAnnualMileageGoals}
          onUpdateAnnualMileageGoal={handleUpdateAnnualMileageGoal}
          targetGoals={effectiveTargetGoals}
          onAddTargetGoal={handleAddTargetGoal}
          onDeleteTargetGoal={handleDeleteTargetGoal}
          activities={effectiveActivities}
          wellnessDays={effectiveWellnessDays}
          plannedEvents={effectivePlannedEvents}
          gearItems={effectiveGearItems}
          onSaveGearItems={handleSaveGearItems}
          envFilter={envFilter}
          onSelectEnvFilter={setEnvFilter}
          distanceUnit={distanceUnit}
          currentCtl={latestCtl}
          athleteProfile={effectiveAthleteProfile}
          activeTeam={activeTeam}
          connectedRoster={combinedRoster}
          onTeamsUpdated={onTeamsUpdated}
          onBatchCreatePlannedEvents={handleBatchCreatePlannedEvents}
          onCreatePlannedEvent={handleCalendarCreatePlannedEvent}
          onDeletePlanBlock={handleDeletePlanBlock}
          onSaveProfileOverride={handleSaveProfileOverride}
          onSelectActivity={handleSelectActivityAndOpenTab}
          onSwitchToCalendar={handleSwitchToCalendarTab}
          onBackToCoachWorkspace={() => {
            setActiveTab('coach');
            setCoachSubTab('TEAM_PLAN');
          }}
          onOpenOfficialRaceModal={handleOpenOfficialRaceModal}
          onOpenCoachWithPrompt={handleOpenCoachWithPrompt}
          onOpenTracksideStopwatch={() => setActiveTab('stopwatch')}
        />
      )}

      {activeTeam?.myRole !== 'PARENT_FOLLOWER' && activeTab === 'stopwatch' && (
        <TracksideStopwatchView
          selfName={primaryAthleteDisplayName}
          selfProfile={effectiveAthleteProfile}
          roster={combinedRoster}
          myTeams={myTeams}
          activeTeamId={activeTeamId}
          onSaveStopwatchActivities={handleSaveStopwatchActivities}
          onFlushStopwatchOutbox={handleFlushStopwatchOutbox}
          onOpenActivitiesTab={handleOpenActivitiesTab}
          onOpenRosterModal={handleOpenRosterModal}
        />
      )}

      {activeTab === 'coach' && canAccessCoachWorkspace && (
        <CoachWorkspaceView
          subTab={coachSubTab}
          setSubTab={setCoachSubTab}
          activeTeam={activeTeam}
          myTeams={myTeams}
          activeTeamId={activeTeamId}
          onSelectActiveTeam={onSelectActiveTeam}
          combinedRoster={combinedRoster}
          activeViewedAthleteId={activeViewedAthleteId}
          onSelectAthleteViewport={onSelectAthleteViewport}
          primaryAthleteDisplayName={primaryAthleteDisplayName}
          selfProfile={effectiveAthleteProfile}
          athleteFtp={athleteFtp}
          selfSessionCheckIns={effectiveSessionCheckIns}
          effectivePlannedEvents={effectivePlannedEvents}
          effectiveActivities={effectiveActivities}
          effectiveWellnessDays={effectiveWellnessDays}
          effectiveTargetGoals={effectiveTargetGoals}
          envFilter={envFilter}
          selectedSport={selectedSport}
          onSelectSport={setSelectedSport}
          distanceUnit={distanceUnit}
          resendConfigured={resendConfigured}
          onTeamsUpdated={onTeamsUpdated}
          onSelectActivityAndOpenTab={handleSelectActivityAndOpenTab}
          onCreatePlannedEvent={handleCalendarCreatePlannedEvent}
          onUpdatePlannedEvent={handleUpdatePlannedEvent}
          onDeletePlannedEvent={handleDeletePlannedEvent}
          onDeletePlanBlock={handleDeletePlanBlock}
          onBatchCreatePlannedEvents={handleBatchCreatePlannedEvents}
          onOpenProfileModal={handleOpenProfileModal}
          onOpenGoalsTab={handleOpenGoalsTab}
          onOpenOfficialRaceModal={handleOpenOfficialRaceModal}
          onOpenCoachWithPrompt={handleOpenCoachWithPrompt}
          onSaveStopwatchActivities={handleSaveStopwatchActivities}
          onFlushStopwatchOutbox={handleFlushStopwatchOutbox}
          onOpenAthleteToday={handleOpenTodayTab}
          onOpenRosterModal={handleOpenRosterModal}
          onOpenPublicTeamHub={onOpenPublicTeamHub}
          onOpenCoachGuide={onOpenCoachGuide}
          onOpenTeamMessages={onOpenTeamMessages}
          isSampleDemoMode={isSampleDemoMode}
        />
      )}

      {/* Global In-Place 3-Tab Activity Inspector Modal (no activeTab hijack) */}
      {selectedActivity !== null && activeTab !== 'activities' && (
        <ActivitiesView
          inspectorOnly
          onOpenCompareView={() => setActiveTab('activities')}
          activities={effectiveActivities}
          plannedEvents={effectivePlannedEvents}
          selectedSport={selectedSport}
          onSelectSport={setSelectedSport}
          envFilter={envFilter}
          onSelectEnvFilter={setEnvFilter}
          distanceUnit={distanceUnit}
          selectedActivity={selectedActivity}
          onSelectActivity={handleSelectActivity}
          onLoadActivityStreams={loadStreamsForActivity}
          onScanMoreSegments={handleScanMoreSegments}
          isScanningSegments={isScanningSegments}
          onHydrateMoreRoutes={handleHydrateMoreRoutes}
          isHydratingRoutes={isHydratingRoutes}
          onToggleKudos={handleToggleActivityKudos}
          onAddComment={handleAddActivityComment}
          onOpenOfficialRaceModal={handleOpenOfficialRaceModal}
          onImportParsedActivity={handleImportSingleParsedActivity}
          onImportParsedActivities={handleImportMultipleParsedActivities}
          onOpenTracksideStopwatch={() => setActiveTab('stopwatch')}
          athleteWeightKg={latestWeightKg}
          athleteProfile={effectiveAthleteProfile}
        />
      )}
      {activeDelegatedAssignment && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-ap-chalk dark:bg-ap-obsidian">
          <DelegatedTimingPadPage
            assignmentSession={activeDelegatedAssignment}
            defaultTimerName={primaryAthleteDisplayName}
            isSampleDemoMode={isSampleDemoMode}
            onExit={() => setActiveDelegatedAssignment(null)}
          />
        </div>
      )}
      </Suspense>
    </WorkspaceErrorBoundary>
  );
};
