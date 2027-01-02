import React, { Suspense, useEffect, useRef, useState } from 'react';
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
const ProfileSettingsPage = lazyWithRetry(
  () =>
    import('./ProfileSettingsPage').then((m) => ({
      default: m.ProfileSettingsPage,
    })),
  { chunkKey: 'ProfileSettingsPage', restoreTab: 'settings' }
);
const StreetExplorerView = lazyWithRetry(
  () =>
    import('./explorer/StreetExplorerView').then((m) => ({
      default: m.StreetExplorerView,
    })),
  { chunkKey: 'StreetExplorerView', restoreTab: 'explorer' }
);
const TrainingPodsView = lazyWithRetry(
  () =>
    import('./pods/TrainingPodsView').then((m) => ({
      default: m.TrainingPodsView,
    })),
  { chunkKey: 'TrainingPodsView', restoreTab: 'pods' }
);
const CraftBadgesView = lazyWithRetry(
  () =>
    import('./badges/CraftBadgesView').then((m) => ({
      default: m.CraftBadgesView,
    })),
  { chunkKey: 'CraftBadgesView', restoreTab: 'badges' }
);
const BadgeUnlockFireworksOverlay = lazyWithRetry(
  () =>
    import('./badges/BadgeUnlockFireworksOverlay').then((m) => ({
      default: m.BadgeUnlockFireworksOverlay,
    })),
  { chunkKey: 'BadgeUnlockFireworksOverlay', restoreTab: 'badges' }
);

export const ViewLoadingSkeleton: React.FC = () => (
  <div className="rounded-2xl liquid-glass p-8 text-center text-xs font-mono text-slate-500 dark:text-slate-400 animate-pulse">
    Loading workspace view...
  </div>
);

export const WorkspaceRouter: React.FC = () => {
  const [activeDelegatedAssignment, setActiveDelegatedAssignment] =
    useState<DelegatedTimingSessionRecord | null>(null);
  const [pendingBadgeUnlocks, setPendingBadgeUnlocks] = useState<
    import('../utils/badgeShowcaseStorage').BadgeUnlockCelebrationItem[]
  >([]);
  const [latestBadgeEvals, setLatestBadgeEvals] = useState<
    import('../types').CraftBadgeEvaluation[] | null
  >(null);
  const badgeCheckRanRef = useRef(false);
  const {
    currentUser,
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
      void import('./CalendarView');
      void import('./ActivitiesView');
      void import('./activities/studio/TelemetryStudioWorkbench');
      if (isStaffRole) {
        void import('./TracksideStopwatchView');
        void import('./CoachWorkspaceView');
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [isStaffRole]);

  // Deferred check for genuine new badge unlocks / tier evolutions (never auto-fires in demo mode)
  useEffect(() => {
    if (isSampleDemoMode || isParentRole || badgeCheckRanRef.current) return;
    if (effectiveActivities.length === 0) return;
    const timer = window.setTimeout(() => {
      badgeCheckRanRef.current = true;
      void (async () => {
        try {
          const [{ evaluateAllCraftBadges }, { detectNewBadgeUnlocks }] = await Promise.all([
            import('../physiology/craftBadgesEngine'),
            import('../utils/badgeShowcaseStorage'),
          ]);
          const evals = evaluateAllCraftBadges({
            activities: effectiveActivities,
            plannedEvents: effectivePlannedEvents,
            gearItems: effectiveGearItems,
            sessionCheckIns: effectiveSessionCheckIns,
            athleteProfile: effectiveAthleteProfile,
            distanceUnit,
          });
          setLatestBadgeEvals(evals);
          const fresh = detectNewBadgeUnlocks(evals);
          if (fresh.length > 0) {
            setPendingBadgeUnlocks(fresh);
          }
        } catch {
          // Non-fatal; never disrupt workspace startup
        }
      })();
    }, 700);
    return () => window.clearTimeout(timer);
  }, [
    isSampleDemoMode,
    isParentRole,
    effectiveActivities,
    effectivePlannedEvents,
    effectiveGearItems,
    effectiveSessionCheckIns,
    effectiveAthleteProfile,
    distanceUnit,
  ]);

  return (
    <WorkspaceErrorBoundary
      resetKey={activeTab}
      restoreTab={activeTab}
      fallbackTitle="Workspace View Needs Recovery"
    >
      <Suspense fallback={<ViewLoadingSkeleton />}>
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
          onOpenTracksideStopwatch={
            activeTeam || isStaffRole ? () => setActiveTab('stopwatch') : undefined
          }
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
          plannedEvents={effectivePlannedEvents}
          annualMileageGoals={effectiveAnnualMileageGoals}
          targetGoals={effectiveTargetGoals}
          benchmarkSegments={benchmarkSegments}
          envFilter={envFilter}
          onSelectEnvFilter={setEnvFilter}
          distanceUnit={distanceUnit}
          athleteWeightKg={latestWeightKg}
          currentCtl={latestCtl}
          athleteProfile={effectiveAthleteProfile}
          gearItems={effectiveGearItems}
          isScanningSegments={isScanningSegments}
          stravaSyncWindow={stravaSyncWindow}
          standalone={true}
          initialOpen={true}
          initialSection={activeTab === 'curves' || activeTab === 'charts' ? 'CURVES' : 'SUMMARY'}
          onScanMoreSegments={handleScanMoreSegments}
          onSelectActivity={handleSelectActivityAndOpenTab}
          onCompareActivities={(primary, compareActivityId) => {
            try {
              sessionStorage.setItem(
                'thresh_pending_compare_pair',
                JSON.stringify({ primaryId: primary.id, compareId: compareActivityId })
              );
            } catch {
              // ignore storage failures
            }
            handleSelectActivityAndOpenTab(primary);
          }}
          onOpenActivitiesSegments={handleOpenActivitiesTab}
          onOpenCoachWithPrompt={handleOpenCoachWithPrompt}
          onUpdateAnnualMileageGoal={handleUpdateAnnualMileageGoal}
          onSaveProfileOverride={handleSaveProfileOverride}
          onSaveGearItems={handleSaveGearItems}
          onOpenOfficialRaceModal={handleOpenOfficialRaceModal}
          onOpenDataSources={onOpenDataSources}
          onOpenSettings={handleOpenProfileModal}
          onUpdateActivityQuickLog={handleUpdateActivityQuickLog}
          onOpenExplorer={() => setActiveTab('explorer')}
          onOpenBadges={() => setActiveTab('badges')}
        />
      )}

      {activeTeam?.myRole !== 'PARENT_FOLLOWER' && activeTab === 'badges' && (
        <CraftBadgesView
          activities={effectiveActivities}
          plannedEvents={effectivePlannedEvents}
          gearItems={effectiveGearItems}
          sessionCheckIns={effectiveSessionCheckIns}
          athleteProfile={effectiveAthleteProfile}
          distanceUnit={distanceUnit}
          onSelectActivity={handleSelectActivityAndOpenTab}
          onCelebrateInPod={(badge) => {
            try {
              window.sessionStorage.setItem('mr_pod_share_badge_id', badge.def.id);
            } catch {
              // ignore storage failures
            }
            setActiveTab('pods');
          }}
        />
      )}

      {activeTeam?.myRole !== 'PARENT_FOLLOWER' && activeTab === 'explorer' && (
        <StreetExplorerView
          activities={effectiveActivities}
          distanceUnit={distanceUnit}
          onSelectActivity={handleSelectActivityAndOpenTab}
          onOpenShareStudio={() => {
            try {
              window.sessionStorage.setItem('thresh_share_studio_initial_tab', 'ROUTE_WEB');
            } catch {
              // ignore
            }
            setActiveTab('trends');
          }}
        />
      )}

      {activeTeam?.myRole !== 'PARENT_FOLLOWER' && activeTab === 'pods' && (
        <TrainingPodsView
          activities={effectiveActivities}
          athleteProfile={effectiveAthleteProfile}
          distanceUnit={distanceUnit}
          isSampleDemoMode={isSampleDemoMode}
          verifiedBirthMonthYear={currentUser?.birthMonthYear}
          currentUserId={currentUser?.id}
          onOpenAthleteHandle={(handle) => {
            window.location.assign(`/athlete/${encodeURIComponent(handle)}`);
          }}
          onOpenAgeSettings={() => {
            try {
              window.sessionStorage.setItem('mr_settings_initial_section', 'account');
              window.sessionStorage.setItem('mr_settings_focus_anchor', 'age');
            } catch {
              // ignore
            }
            setActiveTab('settings');
          }}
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
          onOpenTracksideStopwatch={
            activeTeam || isStaffRole ? () => setActiveTab('stopwatch') : undefined
          }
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
      {pendingBadgeUnlocks.length > 0 && (
        <BadgeUnlockFireworksOverlay
          items={pendingBadgeUnlocks}
          activities={effectiveActivities}
          athleteName={primaryAthleteDisplayName}
          distanceUnit={distanceUnit}
          onViewBadges={() => {
            if (latestBadgeEvals) {
              void import('../utils/badgeShowcaseStorage').then(({ markBadgeTiersSeen }) => {
                markBadgeTiersSeen(latestBadgeEvals);
              });
            }
            setPendingBadgeUnlocks([]);
            setActiveTab('badges');
          }}
          onClose={() => {
            if (latestBadgeEvals) {
              void import('../utils/badgeShowcaseStorage').then(({ markBadgeTiersSeen }) => {
                markBadgeTiersSeen(latestBadgeEvals);
              });
            }
            setPendingBadgeUnlocks([]);
          }}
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
