import React, { Suspense, useEffect, useRef, useState } from 'react';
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
const CalendarSplitStudioShell = lazyWithRetry(
  () => import('./calendar/CalendarSplitStudioShell').then((m) => ({ default: m.CalendarSplitStudioShell })),
  { chunkKey: 'CalendarSplitStudioShell', restoreTab: 'calendar' }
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
const ProfileSettingsPage = lazyWithRetry(
  () =>
    import('./ProfileSettingsPage').then((m) => ({
      default: m.ProfileSettingsPage,
    })),
  { chunkKey: 'ProfileSettingsPage', restoreTab: 'settings' }
);

export const ViewLoadingSkeleton: React.FC = () => (
  <div className="rounded-2xl liquid-glass p-8 text-center text-xs font-mono text-slate-500 dark:text-slate-400 animate-pulse">
    Loading workspace view...
  </div>
);

export const WorkspaceRouter: React.FC = () => {
  const [activeDelegatedAssignment, setActiveDelegatedAssignment] =
    useState<DelegatedTimingSessionRecord | null>(null);
  const [calendarLayoutMode, setCalendarLayoutMode] = useState<'SPLIT' | 'GRID'>(() =>
    typeof window !== 'undefined' && window.innerWidth >= 1280 ? 'SPLIT' : 'GRID'
  );
  const [isXlDesktop, setIsXlDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  useEffect(() => {
    const onResize = () => setIsXlDesktop(window.innerWidth >= 1280);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const {
    distanceUnit,
    resendConfigured,
    isSampleDemoMode,
    isSchoolAthleteMode = false,
    onSwitchToAnalyticsView,
    plainLanguageMode,
    onTogglePlainLanguage,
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
    handleUpdateActivityQuickLog,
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
  const lastNonSettingsTabRef = useRef<typeof activeTab>(isStaffRole ? 'coach' : 'fitness');
  useEffect(() => {
    if (activeTab !== 'settings') {
      lastNonSettingsTabRef.current = activeTab;
    }
  }, [activeTab]);
  const settingsReturnTab =
    lastNonSettingsTabRef.current === 'coach' && !canAccessCoachWorkspace
      ? 'fitness'
      : lastNonSettingsTabRef.current || (isStaffRole ? 'coach' : 'fitness');
  const settingsBackLabel =
    settingsReturnTab === 'coach'
      ? 'Back to Coach Workspace'
      : isParentRole
        ? 'Back to Family Hub'
        : isSchoolAthleteMode
          ? 'Back to Home'
          : 'Back to Today';
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('./calendar/CalendarSplitStudioShell');
      void import('./CalendarView');
      void import('./TracksideStopwatchView');
      void import('./ActivitiesView');
      void import('./activities/studio/TelemetryStudioWorkbench');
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
      {/* Unified Single-Bar Switcher for Calendar & Studio (Outside Suspense for instant offline availability) */}
      {!isParentRole && (activeTab === 'calendar' || activeTab === 'activities') && (
        <div className="mb-2 border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] px-2.5 py-1 flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Training Calendar views"
            className="inline-flex items-center gap-0.5 p-0.5 bg-[var(--mr-wb-inset)] border border-[var(--mr-wb-hairline)] rounded"
          >
            {isXlDesktop && !isSchoolAthleteMode && (
              <button
                type="button"
                role="tab"
                data-testid="calendar-subview-split"
                aria-selected={activeTab === 'calendar' && calendarLayoutMode === 'SPLIT'}
                onClick={() => {
                  setCalendarLayoutMode('SPLIT');
                  setActiveTab('calendar');
                }}
                className={`min-h-[30px] px-2.5 py-1 rounded font-mono text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  activeTab === 'calendar' && calendarLayoutMode === 'SPLIT'
                    ? 'bg-[#B83A24] text-white'
                    : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                }`}
              >
                <span>Split View</span>
              </button>
            )}

            <button
              type="button"
              role="tab"
              data-testid="calendar-subview-grid"
              aria-selected={activeTab === 'calendar' && (!isXlDesktop || isSchoolAthleteMode || calendarLayoutMode === 'GRID')}
              onClick={() => {
                setCalendarLayoutMode('GRID');
                setActiveTab('calendar');
              }}
              className={`min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded font-mono text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'calendar' && (!isXlDesktop || isSchoolAthleteMode || calendarLayoutMode === 'GRID')
                  ? 'bg-[#B83A24] text-white'
                  : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{isXlDesktop && !isSchoolAthleteMode ? 'Full Calendar' : 'Calendar'}</span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="calendar-subview-log"
              aria-selected={activeTab === 'activities'}
              onClick={() => setActiveTab('activities')}
              className={`min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded font-mono text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'activities'
                  ? 'bg-[#B83A24] text-white'
                  : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Full Studio ({effectiveActivities.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="calendar-bar-stopwatch-btn"
              onClick={() => setActiveTab('stopwatch')}
              className="min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] hover:border-[#B83A24] font-mono text-[11px] font-bold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Timer className="w-3.5 h-3.5 ap-text-brand" />
              <span>
                {activeTeam?.brand?.programDiscipline === 'CROSS_COUNTRY'
                  ? 'Practice Timer'
                  : 'Stopwatch'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleOpenOfficialRaceModal}
              className="min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] hover:border-[#1E4D36] font-mono text-[11px] font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              Log Race
            </button>
          </div>
        </div>
      )}

      <Suspense fallback={<ViewLoadingSkeleton />}>
      {activeTab === 'calendar' && isXlDesktop && !isParentRole && !isSchoolAthleteMode && calendarLayoutMode === 'SPLIT' && (
        <CalendarSplitStudioShell
          activities={effectiveActivities}
          wellnessDays={effectiveWellnessDays}
          plannedEvents={effectivePlannedEvents}
          selectedActivity={selectedActivity}
          onSelectActivity={handleSelectActivity}
          onExpandFullStudio={() => setActiveTab('activities')}
          onOpenCompare={() => setActiveTab('activities')}
          onOpenTracksideStopwatch={() => setActiveTab('stopwatch')}
          onOpenTodayWorkout={handleOpenTodayTab}
          onOpenScheduleBuilder={() => setCalendarLayoutMode('GRID')}
          onLoadActivityStreams={loadStreamsForActivity}
          onRecordSessionCheckIn={onRecordSessionCheckIn}
          onAddCoachComment={handleAddActivityComment}
          onUpdateActivityGear={(activityId, gearId) => {
            if (!handleUpdateActivityQuickLog) return;
            const act = effectiveActivities.find((a) => a.id === activityId);
            const gear = effectiveGearItems.find((g) => g.id === gearId);
            handleUpdateActivityQuickLog(
              activityId,
              {
                rpe: act?.quickLog?.rpe ?? 5,
                feelRating: act?.quickLog?.feelRating ?? 'NORMAL',
                ...(act?.quickLog || {}),
                gearId: gearId || undefined,
                gearName: gear?.name || undefined,
                loggedAt: act?.quickLog?.loggedAt || new Date().toISOString(),
              },
              { syncGear: true }
            );
          }}
          sessionCheckIns={effectiveSessionCheckIns}
          gearItems={effectiveGearItems}
          athleteProfile={effectiveAthleteProfile}
          distanceUnit={distanceUnit}
          plainLanguageMode={plainLanguageMode}
          onTogglePlainLanguage={onTogglePlainLanguage}
          activeTeam={activeTeam}
          combinedRoster={combinedRoster}
          activeViewedAthleteId={activeViewedAthleteId}
          onSelectAthleteViewport={onSelectAthleteViewport}
          latestCtl={latestCtl}
          latestHrvMs={effectiveWellnessDays?.[effectiveWellnessDays.length - 1]?.hrvRMSSD ?? null}
        />
      )}

      {activeTab === 'calendar' && (!isXlDesktop || isParentRole || isSchoolAthleteMode || calendarLayoutMode === 'GRID') && (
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

      {isParentRole && activeTab !== 'calendar' && activeTab !== 'settings' && (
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
            gearItems={effectiveGearItems}
            activeTeam={activeTeam}
            myTeams={myTeams}
            isSampleDemoMode={isSampleDemoMode}
            onTeamsUpdated={onTeamsUpdated}
            distanceUnit={distanceUnit}
            plainLanguageMode={plainLanguageMode}
            onTogglePlainLanguage={onTogglePlainLanguage}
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

      {activeTab === 'settings' && (
        <ProfileSettingsPage
          onBack={() => setActiveTab(settingsReturnTab)}
          backLabel={settingsBackLabel}
          onOpenCoachDesk={
            isStaffRole && canAccessCoachWorkspace
              ? () => {
                  setActiveTab('coach');
                  setCoachSubTab('DESK');
                }
              : undefined
          }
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

      {/* Legacy in-place ActivityInspectorModal retired — all activity selections route directly to Full-Width Session Studio */}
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
