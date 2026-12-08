import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AthleteProfile,
  CoachComplexityTier,
  CoachEventGroup,
  CoachWorkspaceSubTab,
  ConnectedAthleteRecord,
  DistanceUnit,
  EnvironmentFilter,
  PlannedWorkoutEvent,
  PracticeVenueCategory,
  SessionCheckInRecord,
  SportCategory,
  TargetGoal,
  TeamMessageChannelScope,
  TeamSummaryWithRole,
  TrackWorkoutSpec,
  UnifiedActivity,
  UnifiedWellnessDay,
  WorkoutSessionSlot,
} from '../types';
import type { PlannedEventBatchItem } from './GoalsView';
import type { VdotPodRosterInput } from '../physiology/scholasticEngine';
import { evaluateSafeSportPatternWatch } from '../physiology/safeSportPatternWatchEngine';
import { resolveAthleteAgeTier } from '../physiology/ageAndComplianceEngine';
import { doesCoachOwnAthlete } from '../physiology/teamOnboardingEngine';
import { buildCoachSquadExecutionDigest } from '../physiology/sessionCheckInAndDigestEngine';
import { resolveWorkspaceSportAndRoleScope } from '../utils/workspaceScope';
import { useCoachTeamPlanActions } from '../hooks/useCoachTeamPlanActions';
import { useTeamEvents } from '../hooks/useTeamEvents';
import { hasSessionActiveHint } from '../utils/sessionHint';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { WorkspaceErrorBoundary } from './WorkspaceErrorBoundary';
import type {
  SavedStopwatchEntry,
  TracksideStopwatchLaunchPreset,
} from './TracksideStopwatchView';
import type { CoachDelegateTimingPreset } from './stopwatch/CoachDelegateTimingModal';
import type {
  StopwatchOutboxFlushResult,
  StopwatchSaveResult,
} from '../utils/stopwatchTeamSync';
import { getLocalDateIso } from '../physiology/trainingProductivityEngine';
import type { MeetsPlanSubView } from './coach/CoachMeetsAndPlanView';
import type { TeamHubSubView } from './coach/CoachTeamHubView';
import type { CoachCommandAction } from './coach/CoachStarterCommandPalette';
import type { ScheduledMeetItem } from '../utils/meetDayScheduleHelpers';
import {
  Search,
  Trophy,
} from './icons/PhosphorIcons';

const CoachPracticeHome = lazyWithRetry(
  () => import('./coach/CoachPracticeHome').then((m) => ({ default: m.CoachPracticeHome })),
  { chunkKey: 'CoachPracticeHome', restoreTab: 'coach' }
);
const CoachClipboardWorkoutBuilder = lazyWithRetry(
  () =>
    import('./CoachClipboardWorkoutBuilder').then((m) => ({
      default: m.CoachClipboardWorkoutBuilder,
    })),
  { chunkKey: 'CoachClipboardWorkoutBuilder', restoreTab: 'coach' }
);
const CoachMeetsAndPlanView = lazyWithRetry(
  () =>
    import('./coach/CoachMeetsAndPlanView').then((m) => ({
      default: m.CoachMeetsAndPlanView,
    })),
  { chunkKey: 'CoachMeetsAndPlanView', restoreTab: 'coach' }
);
const CoachTrainingPlanView = lazyWithRetry(
  () =>
    import('./coach/CoachTrainingPlanView').then((m) => ({
      default: m.CoachTrainingPlanView,
    })),
  { chunkKey: 'CoachTrainingPlanView', restoreTab: 'coach' }
);
const CoachPracticeLivePanel = lazyWithRetry(
  () =>
    import('./coach/CoachPracticeLivePanel').then((m) => ({
      default: m.CoachPracticeLivePanel,
    })),
  { chunkKey: 'CoachPracticeLivePanel', restoreTab: 'coach' }
);
const CoachTeamHubView = lazyWithRetry(
  () => import('./coach/CoachTeamHubView').then((m) => ({ default: m.CoachTeamHubView })),
  { chunkKey: 'CoachTeamHubView', restoreTab: 'coach' }
);
const CoachDeskDrawer = lazyWithRetry(
  () => import('./coach/CoachDeskDrawer').then((m) => ({ default: m.CoachDeskDrawer })),
  { chunkKey: 'CoachDeskDrawer', restoreTab: 'coach' }
);
const AthleticNetTfrrsSyncModal = lazyWithRetry(
  () =>
    import('./AthleticNetTfrrsSyncModal').then((m) => ({
      default: m.AthleticNetTfrrsSyncModal,
    })),
  { chunkKey: 'AthleticNetTfrrsSyncModal', restoreTab: 'coach' }
);
const CoachAthleteSummaryDrawer = lazyWithRetry(
  () =>
    import('./coach/CoachDailyOpsPanel').then((m) => ({
      default: m.CoachAthleteSummaryDrawer,
    })),
  { chunkKey: 'CoachAthleteSummaryDrawer', restoreTab: 'coach' }
);
const CoachOnboardingWizard = lazyWithRetry(
  () =>
    import('./coach/CoachOnboardingWizard').then((m) => ({
      default: m.CoachOnboardingWizard,
    })),
  { chunkKey: 'CoachOnboardingWizard', restoreTab: 'coach' }
);
const DistrictAdOverviewModal = lazyWithRetry(
  () =>
    import('./coach/DistrictAdOverviewModal').then((m) => ({
      default: m.DistrictAdOverviewModal,
    })),
  { chunkKey: 'DistrictAdOverviewModal', restoreTab: 'coach' }
);
const ExpandToTrackWizardModal = lazyWithRetry(
  () =>
    import('./coach/ExpandToTrackWizardModal').then((m) => ({
      default: m.ExpandToTrackWizardModal,
    })),
  { chunkKey: 'ExpandToTrackWizardModal', restoreTab: 'coach' }
);
const CoachDelegateTimingModal = lazyWithRetry(
  () =>
    import('./stopwatch/CoachDelegateTimingModal').then((m) => ({
      default: m.CoachDelegateTimingModal,
    })),
  { chunkKey: 'CoachDelegateTimingModal', restoreTab: 'coach' }
);
const CoachStarterCommandPalette = lazyWithRetry(
  () =>
    import('./coach/CoachStarterCommandPalette').then((m) => ({
      default: m.CoachStarterCommandPalette,
    })),
  { chunkKey: 'CoachStarterCommandPalette', restoreTab: 'coach' }
);

export interface CoachWorkspaceViewProps {
  subTab: CoachWorkspaceSubTab;
  setSubTab: (tab: CoachWorkspaceSubTab) => void;
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  activeTeamId: string | null;
  onSelectActiveTeam: (teamId: string | null) => void;
  combinedRoster: ConnectedAthleteRecord[];
  activeViewedAthleteId: string;
  onSelectAthleteViewport: (athleteId: string) => void;
  primaryAthleteDisplayName: string;
  selfProfile: AthleteProfile;
  athleteFtp: number;
  selfSessionCheckIns?: SessionCheckInRecord[];
  effectivePlannedEvents: PlannedWorkoutEvent[];
  effectiveActivities: UnifiedActivity[];
  effectiveWellnessDays: UnifiedWellnessDay[];
  effectiveTargetGoals: TargetGoal[];
  envFilter: EnvironmentFilter;
  selectedSport: SportCategory | 'ALL';
  onSelectSport: (sport: SportCategory | 'ALL') => void;
  distanceUnit: DistanceUnit;
  resendConfigured: boolean;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onSelectActivityAndOpenTab: (act: UnifiedActivity) => void;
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
  onBatchCreatePlannedEvents: (
    events: PlannedEventBatchItem[],
    clearFutureEvents?: boolean
  ) => Promise<void>;
  onOpenProfileModal: () => void;
  onOpenGoalsTab: () => void;
  onOpenOfficialRaceModal: () => void;
  onOpenCoachWithPrompt: (prompt: string) => void;
  onSaveStopwatchActivities: (
    entries: SavedStopwatchEntry[]
  ) => Promise<StopwatchSaveResult> | StopwatchSaveResult | number;
  onFlushStopwatchOutbox?: () => Promise<StopwatchOutboxFlushResult>;
  onOpenAthleteToday: () => void;
  onOpenRosterModal: () => void;
  onOpenPublicTeamHub?: (slugOrCode: string) => void;
  onOpenCoachGuide?: () => void;
  onOpenTeamMessages?: (scope?: TeamMessageChannelScope, targetMembershipId?: string) => void;
  onOpenDelegateTimingModal?: (preset?: {
    meetTitle?: string;
    meetDate?: string;
    eventCode?: string;
    heatLabel?: string;
    runners?: Array<{ membershipId?: string; athleteName: string; hipOrLane?: string }>;
  }) => void;
  pendingTimingSubmissionsCount?: number;
  isSampleDemoMode?: boolean;
}

export function shouldShowPrimarySetupWizardChip(
  activeTeam: TeamSummaryWithRole | null | undefined
): boolean {
  if (!activeTeam) return true;
  const activeAthleteCount = (activeTeam.memberships || []).filter(
    (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  ).length;
  const broadcastCount = (activeTeam.broadcastWorkouts || []).length;
  return activeAthleteCount <= 1 || broadcastCount === 0;
}

export const CoachWorkspaceView: React.FC<CoachWorkspaceViewProps> = ({
  subTab,
  setSubTab,
  activeTeam,
  myTeams,
  activeTeamId,
  onSelectActiveTeam,
  combinedRoster,
  onSelectAthleteViewport,
  primaryAthleteDisplayName,
  selfProfile,
  athleteFtp,
  selfSessionCheckIns = [],
  effectivePlannedEvents,
  effectiveActivities,
  effectiveWellnessDays,
  effectiveTargetGoals,
  envFilter,
  selectedSport,
  onSelectSport,
  distanceUnit,
  resendConfigured,
  onTeamsUpdated,
  onSelectActivityAndOpenTab,
  onCreatePlannedEvent,
  onUpdatePlannedEvent,
  onDeletePlannedEvent,
  onDeletePlanBlock,
  onBatchCreatePlannedEvents,
  onOpenProfileModal,
  onOpenGoalsTab,
  onOpenOfficialRaceModal,
  onOpenCoachWithPrompt,
  onSaveStopwatchActivities,
  onFlushStopwatchOutbox,
  onOpenAthleteToday,
  onOpenPublicTeamHub,
  onOpenCoachGuide,
  onOpenTeamMessages,
  onOpenDelegateTimingModal,
  pendingTimingSubmissionsCount,
  isSampleDemoMode = false,
}) => {
  const [openCreateTeamOnSwitch, setOpenCreateTeamOnSwitch] = useState<boolean>(false);
  const [openBillingPlanOnRoster, setOpenBillingPlanOnRoster] = useState<'DISTRICT_2000' | null>(
    null
  );
  const [meetsPlanSubView, setMeetsPlanSubView] = useState<MeetsPlanSubView>('CALENDAR');
  const [teamHubSubView, setTeamHubSubView] = useState<TeamHubSubView>('ROSTER');
  const [trainingSubView, setTrainingSubView] = useState<'LIVE' | 'PLAN' | 'BUILDER'>('LIVE');
  const [showDeskDrawer, setShowDeskDrawer] = useState<boolean>(false);

  // Coherently map legacy TRAINING_PLAN / STOPWATCH subTabs into the single Training workspace
  const isTrainingWorkspace =
    subTab === 'WORKOUTS' || subTab === 'TRAINING_PLAN' || subTab === 'STOPWATCH';
  const activeTrainingSubView: 'LIVE' | 'PLAN' | 'BUILDER' =
    subTab === 'TRAINING_PLAN'
      ? 'PLAN'
      : subTab === 'STOPWATCH'
        ? 'LIVE'
        : trainingSubView;

  const isDemoTeam = Boolean(
    isSampleDemoMode ||
      activeTeam?.brand.teamId.startsWith('demo_team_') ||
      activeTeam?.brand.teamId.startsWith('demo-team-')
  );
  const [isExternalSyncOpen, setIsExternalSyncOpen] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.location.hash === '#coach-sync';
    } catch {
      return false;
    }
  });
  const [externalSyncLaunchCtx, setExternalSyncLaunchCtx] = useState<{
    initialTab?: 'PASTE_IMPORT' | 'CONNECT_ICS' | 'BOOKMARKLET';
    initialPasteMode?: 'ROSTER' | 'SCHEDULE' | 'MEET_RESULTS';
    meetTitle?: string;
    meetDate?: string;
    resultsUrl?: string;
  } | null>(null);

  useEffect(() => {
    const handleHashSync = () => {
      try {
        if (window.location.hash === '#coach-sync') {
          setIsExternalSyncOpen(true);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('hashchange', handleHashSync);
    return () => window.removeEventListener('hashchange', handleHashSync);
  }, []);

  const handleCloseExternalSync = () => {
    setIsExternalSyncOpen(false);
    try {
      if (typeof window !== 'undefined' && window.location.hash === '#coach-sync') {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}#coach`
        );
      }
    } catch {
      // ignore
    }
  };

  const {
    teamPlanError,
    teamPlanEvents,
    handleTeamPlanCreate,
    handleTeamPlanUpdate,
    handleTeamPlanBatchCreate,
    handleTeamPlanDelete,
    handleTeamPlanBlockDelete,
  } = useCoachTeamPlanActions({
    activeTeam,
    myTeams,
    isDemoTeam,
    effectivePlannedEvents,
    onTeamsUpdated,
    onCreatePlannedEvent,
    onUpdatePlannedEvent,
    onDeletePlannedEvent,
    onDeletePlanBlock,
    onBatchCreatePlannedEvents,
  });

  const teamEventsState = useTeamEvents(activeTeam, isDemoTeam);

  const connectedAthletesOnly = useMemo(
    () =>
      combinedRoster.filter(
        (a) =>
          a.status === 'CONNECTED' &&
          a.teamMemberStatus !== 'ALUMNI' &&
          a.teamMemberStatus !== 'OFF_SEASON' &&
          a.teamMemberStatus !== 'REVOKED'
      ),
    [combinedRoster]
  );

  const staffMembers = useMemo(
    () =>
      (activeTeam?.memberships || []).filter(
        (m) =>
          m.status !== 'REVOKED' &&
          m.role !== 'ATHLETE' &&
          m.role !== 'PARENT_FOLLOWER'
      ),
    [activeTeam?.memberships]
  );

  const isScopedSelfCoach = Boolean(
    activeTeam?.myRole === 'ASSISTANT_COACH' &&
      ((activeTeam.myCoachEventGroups && activeTeam.myCoachEventGroups.length > 0) ||
        (activeTeam.myAssignedAthleteMembershipIds &&
          activeTeam.myAssignedAthleteMembershipIds.length > 0))
  );

  const [coachLensId, setCoachLensId] = useState<string>(() =>
    isScopedSelfCoach ? 'MY_SCOPE' : 'ALL_TEAM'
  );

  useEffect(() => {
    setCoachLensId(isScopedSelfCoach ? 'MY_SCOPE' : 'ALL_TEAM');
  }, [activeTeam?.brand.teamId, isScopedSelfCoach]);

  const activeLensScope = useMemo<{
    groups?: CoachEventGroup[];
    athleteIds?: string[];
  }>(() => {
    if (coachLensId === 'MY_SCOPE' && activeTeam) {
      return {
        groups: activeTeam.myCoachEventGroups,
        athleteIds: activeTeam.myAssignedAthleteMembershipIds,
      };
    }
    if (coachLensId !== 'ALL_TEAM') {
      const staff = staffMembers.find((s) => s.membershipId === coachLensId);
      if (staff) {
        return {
          groups: staff.coachEventGroups,
          athleteIds: staff.assignedAthleteMembershipIds,
        };
      }
    }
    return {};
  }, [coachLensId, activeTeam, staffMembers]);

  const effectiveAllowedEventGroups = useMemo<CoachEventGroup[] | undefined>(
    () =>
      activeLensScope.groups && activeLensScope.groups.length > 0
        ? activeLensScope.groups
        : undefined,
    [activeLensScope.groups]
  );
  const defaultCoachEventGroup = effectiveAllowedEventGroups?.[0];

  const scopedConnectedAthletes = useMemo(() => {
    if (
      (!activeLensScope.groups || activeLensScope.groups.length === 0) &&
      (!activeLensScope.athleteIds || activeLensScope.athleteIds.length === 0)
    ) {
      return connectedAthletesOnly;
    }
    return connectedAthletesOnly.filter((ath) => {
      const memId = ath.id.startsWith('team-mem-')
        ? ath.id.slice('team-mem-'.length)
        : ath.id;
      return doesCoachOwnAthlete({
        coachEventGroups: activeLensScope.groups,
        assignedAthleteMembershipIds: activeLensScope.athleteIds,
        athleteEventGroup: ath.eventGroup,
        athleteMembershipId: memId,
      });
    });
  }, [connectedAthletesOnly, activeLensScope]);

  const scopedStopwatchRoster = useMemo(() => {
    if (
      (!activeLensScope.groups || activeLensScope.groups.length === 0) &&
      (!activeLensScope.athleteIds || activeLensScope.athleteIds.length === 0)
    ) {
      return combinedRoster;
    }
    return combinedRoster.filter((ath) => {
      if (ath.id === 'SELF') return true;
      const memId = ath.id.startsWith('team-mem-')
        ? ath.id.slice('team-mem-'.length)
        : ath.id;
      return doesCoachOwnAthlete({
        coachEventGroups: activeLensScope.groups,
        assignedAthleteMembershipIds: activeLensScope.athleteIds,
        athleteEventGroup: ath.eventGroup,
        athleteMembershipId: memId,
      });
    });
  }, [combinedRoster, activeLensScope]);

  const podRoster = useMemo<VdotPodRosterInput[]>(() => {
    const activePodAthletes = scopedConnectedAthletes.filter(
      (a) => a.teamMemberStatus !== 'INJURED'
    );
    if (activePodAthletes.length === 0) {
      return [
        {
          id: 'SELF',
          name: primaryAthleteDisplayName || 'Lead Runner',
          thresholdPaceSecsPerKm: selfProfile.thresholdPaceSecsPerKm || 245,
        },
      ];
    }
    return activePodAthletes.map((a) => ({
      id: a.id,
      name: a.name,
      thresholdPaceSecsPerKm: a.athleteProfile.thresholdPaceSecsPerKm || 250,
    }));
  }, [scopedConnectedAthletes, primaryAthleteDisplayName, selfProfile.thresholdPaceSecsPerKm]);

  const [complexityTierState, setComplexityTierState] = useState<CoachComplexityTier | null>(() => {
    try {
      const saved = window.localStorage.getItem('thresh_coach_complexity_tier');
      return saved === 'PRO' || saved === 'ESSENTIALS' ? saved : null;
    } catch {
      return null;
    }
  });
  const complexityTier: CoachComplexityTier =
    complexityTierState ??
    (activeTeam?.brand?.orgType === 'COLLEGIATE' ? 'PRO' : 'ESSENTIALS');
  const setComplexityTier = (next: CoachComplexityTier) => {
    setComplexityTierState(next);
    try {
      window.localStorage.setItem('thresh_coach_complexity_tier', next);
    } catch {
      // ignore storage failures
    }
  };
  const [tracksideMode, setTracksideMode] = useState<'STOPWATCH' | 'FIELD'>('STOPWATCH');
  const [showOnboardingWizard, setShowOnboardingWizard] = useState<boolean>(false);

  useEffect(() => {
    if (
      isSampleDemoMode ||
      subTab !== 'CLIPBOARD' ||
      myTeams.length > 0 ||
      connectedAthletesOnly.length > 0 ||
      showOnboardingWizard
    ) {
      return;
    }
    try {
      if (
        typeof window === 'undefined' ||
        !hasSessionActiveHint() ||
        window.sessionStorage.getItem('meetready_coach_wizard_seen') === '1'
      ) {
        return;
      }
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem('meetready_coach_wizard_seen', '1');
      } catch {
        // ignore storage failures
      }
      setShowOnboardingWizard(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    isSampleDemoMode,
    subTab,
    myTeams.length,
    connectedAthletesOnly.length,
    showOnboardingWizard,
  ]);

  const [showDistrictAdModal, setShowDistrictAdModal] = useState<boolean>(false);
  const [showExpandToTrackModal, setShowExpandToTrackModal] = useState<boolean>(false);
  const appliedDemoProgramParamRef = useRef<boolean>(false);

  useEffect(() => {
    if (
      appliedDemoProgramParamRef.current ||
      !isDemoTeam ||
      !activeTeam ||
      typeof window === 'undefined'
    ) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('program')?.toLowerCase() === 'xc') {
      appliedDemoProgramParamRef.current = true;
      if (activeTeam.brand.programDiscipline !== 'CROSS_COUNTRY') {
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          brand: { ...activeTeam.brand, programDiscipline: 'CROSS_COUNTRY' },
        };
        onTeamsUpdated(
          (myTeams.length > 0 ? myTeams : [activeTeam]).map((t) =>
            t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
          ),
          updatedTeam.brand.teamId
        );
      }
    }
  }, [isDemoTeam, activeTeam, myTeams, onTeamsUpdated]);
  const [delegateModalOpen, setDelegateModalOpen] = useState<boolean>(false);
  const [delegateModalTab, setDelegateModalTab] = useState<'CREATE' | 'REVIEW'>('CREATE');
  const [delegatePreset, setDelegatePreset] = useState<CoachDelegateTimingPreset | null>(null);
  const [stopwatchLaunchPreset, setStopwatchLaunchPreset] =
    useState<TracksideStopwatchLaunchPreset | null>(null);
  const [drawerAthleteId, setDrawerAthleteId] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [openRollCallSignal, setOpenRollCallSignal] = useState<number>(0);
  const [requestedMeetId, setRequestedMeetId] = useState<string | null>(null);
  const [requestedPlanningTab, setRequestedPlanningTab] = useState<
    'ENTRIES' | 'STADIUM' | 'RELAYS' | 'LOGISTICS' | null
  >(null);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const broadsheetWatermarkClass = useMemo(() => {
    const groups = effectiveAllowedEventGroups;
    if (!groups || groups.length === 0) return '';
    if (groups.some((g) => g === 'SPRINTS' || g === 'HURDLES')) return 'mr-watermark-sprints';
    if (groups.some((g) => g === 'DISTANCE' || g === 'MID_DISTANCE')) return 'mr-watermark-distance';
    if (groups.some((g) => g === 'JUMPS' || g === 'POLE_VAULT' || g === 'THROWS')) {
      return 'mr-watermark-field';
    }
    return '';
  }, [effectiveAllowedEventGroups]);

  const commandPaletteMeets = useMemo<ScheduledMeetItem[]>(() => {
    const packetsById = new Map((activeTeam?.meetDayPackets || []).map((p) => [p.packetId, p]));
    return teamEventsState.events
      .filter((ev) => ev.eventType === 'MEET')
      .map((ev) => {
        const pkt = ev.packetId ? packetsById.get(ev.packetId) : undefined;
        return {
          id: ev.eventId,
          eventId: ev.eventId,
          packetId: pkt?.packetId || ev.packetId,
          title: ev.title,
          date: ev.date,
          startTime: ev.startTime,
          endTime: ev.endTime,
          locationName: ev.locationName,
          locationAddress: ev.locationAddress,
          busMode: ev.busMode,
          busDepartureTime: ev.busDepartureTime,
          busReturnTime: ev.busReturnTime,
          meetHostingMode: ev.meetHostingMode,
          coachAreaSignOffs: ev.coachAreaSignOffs,
          headCoachOverride: ev.headCoachOverride,
          publishedAt: ev.publishedAt,
          publishedByName: ev.publishedByName,
          meetDelayMinutes: pkt?.meetDelayMinutes ?? 0,
          liveResultsUrl: ev.liveResultsUrl,
          liveResultsLabel: ev.liveResultsLabel,
          notes: ev.notes,
          curatedAlbumLinks: ev.curatedAlbumLinks,
          visibilityScope: ev.visibilityScope,
          event: ev,
          packet: pkt,
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [teamEventsState.events, activeTeam?.meetDayPackets]);

  const handleCoachCommandAction = useCallback(
    (action: CoachCommandAction) => {
      if (action.type === 'SUBTAB') {
        if (action.subTab === 'ROSTER') setTeamHubSubView('ROSTER');
        if (action.subTab === 'WORKOUTS') setTrainingSubView('LIVE');
        if (action.subTab === 'TEAM_PLAN') setMeetsPlanSubView('CALENDAR');
        if (action.subTab === 'DESK') setShowDeskDrawer(false);
        setSubTab(action.subTab);
        return;
      }
      if (action.type === 'ROLL_CALL') {
        setOpenRollCallSignal((n) => n + 1);
        setSubTab('CLIPBOARD');
        return;
      }
      if (action.type === 'STADIUM_CANVAS') {
        setMeetsPlanSubView('CALENDAR');
        setRequestedPlanningTab('STADIUM');
        setSubTab('TEAM_PLAN');
        return;
      }
      if (action.type === 'MEET_DAY') {
        setMeetsPlanSubView('LIVE_MEET_DAY');
        setSubTab('TEAM_PLAN');
        return;
      }
      if (action.type === 'MESSAGING') {
        if (activeTeam) {
          onOpenTeamMessages?.('DIRECT_TRANSPARENT');
        }
        return;
      }
      if (action.type === 'SELECT_MEET') {
        setRequestedMeetId(action.meetId);
        setMeetsPlanSubView('CALENDAR');
        setSubTab('TEAM_PLAN');
        return;
      }
      if (action.type === 'INSPECT_ATHLETE') {
        setDrawerAthleteId(action.athleteId);
      }
    },
    [activeTeam, onOpenTeamMessages, setSubTab]
  );

  const workspaceScope = useMemo(
    () =>
      resolveWorkspaceSportAndRoleScope({
        athleteProfile: selfProfile,
        activeTeam,
      }),
    [selfProfile, activeTeam]
  );

  const drawerAthlete = useMemo(
    () =>
      drawerAthleteId
        ? connectedAthletesOnly.find((a) => a.id === drawerAthleteId) || null
        : null,
    [connectedAthletesOnly, drawerAthleteId]
  );

  const todayIso = getLocalDateIso();

  const flaggedTriageCount = useMemo(() => {
    const digest = buildCoachSquadExecutionDigest({
      roster: scopedConnectedAthletes,
      selfFallback: {
        id: 'SELF',
        name: primaryAthleteDisplayName || 'Coach / Demo Athlete',
        plannedEvents: effectivePlannedEvents,
        activities: effectiveActivities,
        sessionCheckIns: selfSessionCheckIns,
      },
      todayIso,
      windowDays: 7,
    });
    const flaggedIds = new Set<string>();
    for (const r of digest.rows) {
      if (!r.isSelfFallback && r.attentionReason !== 'ON_TRACK') flaggedIds.add(r.athleteId);
    }
    for (const ath of scopedConnectedAthletes) {
      const latestW =
        ath.wellnessDays && ath.wellnessDays.length > 0
          ? ath.wellnessDays[ath.wellnessDays.length - 1]
          : null;
      const tsb = latestW?.tsb ?? 0;
      const hrv = latestW?.hrvRMSSD ?? 60;
      const watchLight = evaluateSafeSportPatternWatch({
        activities: ath.activities || [],
        wellnessDays: ath.wellnessDays || [],
        isMinorU18:
          typeof ath.isMinorU18 === 'boolean'
            ? ath.isMinorU18
            : resolveAthleteAgeTier({
                birthMonthYear: ath.athleteProfile.birthMonthYear,
              }).isMinorU18,
      }).trafficLight;
      if (tsb < -20 || hrv < 48 || watchLight !== 'GREEN_CLEAR') {
        flaggedIds.add(ath.id);
      }
    }
    return flaggedIds.size;
  }, [
    scopedConnectedAthletes,
    primaryAthleteDisplayName,
    effectivePlannedEvents,
    effectiveActivities,
    selfSessionCheckIns,
    todayIso,
  ]);

  const activeInjuryBadgeCount = useMemo(() => {
    const ids = new Set<string>();
    for (const c of activeTeam?.injuryCases || []) {
      if (c.rtpStage !== 'CLEARED') ids.add(c.membershipId);
    }
    const cutoffMs = Date.parse(`${todayIso}T00:00:00Z`) - 6 * 86_400_000;
    for (const m of activeTeam?.memberships || []) {
      if (m.status === 'INJURED') ids.add(m.membershipId);
      const hasRecentPain = (m.liveSnapshot?.sessionCheckIns || []).some(
        (chk) => chk.painFlag && Date.parse(`${String(chk.date || '').slice(0, 10)}T12:00:00Z`) >= cutoffMs
      );
      if (hasRecentPain) ids.add(m.membershipId);
    }
    for (const ath of scopedConnectedAthletes) {
      const memId = ath.id.startsWith('team-mem-')
        ? ath.id.slice('team-mem-'.length)
        : ath.id;
      if (ath.teamMemberStatus === 'INJURED') ids.add(memId);
      const hasRecentPain = (ath.sessionCheckIns || []).some(
        (chk) => chk.painFlag && Date.parse(`${String(chk.date || '').slice(0, 10)}T12:00:00Z`) >= cutoffMs
      );
      if (hasRecentPain) ids.add(memId);
    }
    return ids.size;
  }, [activeTeam?.injuryCases, activeTeam?.memberships, scopedConnectedAthletes, todayIso]);

  const effectivePendingTimingCount =
    typeof pendingTimingSubmissionsCount === 'number'
      ? pendingTimingSubmissionsCount
      : (activeTeam?.pendingTimingSubmissions || []).filter(
          (s) => s.reviewStatus === 'PENDING_COACH_APPROVAL'
        ).length;

  return (
    <div
      className={`space-y-4 max-w-[1200px] mx-auto w-full lg:max-w-[1240px] ${broadsheetWatermarkClass}`}
      data-testid="coach-workspace-view"
    >
      {/* Sleek borderless Coach Utility Strip (Scope Lens · Quick Jump ⌘K · Meet Day); omitted on Stopwatch & Desk */}
      {subTab !== 'STOPWATCH' && subTab !== 'DESK' && (
        <div
          data-testid="coach-compact-header"
          className="px-1 py-0.5 flex flex-wrap items-center justify-end gap-2 max-w-full"
        >
          {activeTeam && !workspaceScope.isXcOnlyTeam && (staffMembers.length > 1 || isScopedSelfCoach) && (
            <select
              data-testid="coach-scope-lens-select"
              aria-label="Coach Scope Lens"
              value={coachLensId}
              onChange={(e) => setCoachLensId(e.target.value)}
              className="h-[44px] sm:h-[36px] py-1 leading-tight max-w-[210px] rounded-full bg-black/[0.045] dark:bg-white/[0.07] px-3.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              {isScopedSelfCoach && (
                <option value="MY_SCOPE">
                  My Group ({activeTeam.myCoachSpecialtyTitle || effectiveAllowedEventGroups?.join(', ') || 'Scoped'})
                </option>
              )}
              <option value="ALL_TEAM">All Coaches (Full Team)</option>
              {staffMembers
                .filter(
                  (s) =>
                    (s.coachEventGroups && s.coachEventGroups.length > 0) ||
                    (s.assignedAthleteMembershipIds && s.assignedAthleteMembershipIds.length > 0)
                )
                .map((s) => (
                  <option key={s.membershipId} value={s.membershipId}>
                    {s.invitedName} — {s.coachSpecialtyTitle || s.coachEventGroups?.join('/')}
                  </option>
                ))}
            </select>
          )}

          <button
            type="button"
            data-testid="open-command-palette-btn"
            onClick={() => setCommandPaletteOpen(true)}
            title="Quick Jump (⌘K): search any athlete, jump to a meet, Roll Call, Team Chat, or Roster"
            className="hidden lg:inline-flex items-center gap-2 min-h-[34px] px-3.5 py-1 rounded-full bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-xs font-semibold text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark shrink-0" />
            <span>Quick Jump</span>
            <kbd className="px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.1] font-mono text-[10px] font-bold text-ap-muted dark:text-ap-muted-dark leading-none">
              ⌘K
            </kbd>
          </button>

          {subTab !== 'TEAM_PLAN' && (
            <button
              type="button"
              data-testid="coach-open-meet-packet-btn"
              onClick={() => {
                setMeetsPlanSubView('LIVE_MEET_DAY');
                setSubTab('TEAM_PLAN');
              }}
              className="hidden sm:inline-flex min-h-[34px] px-3.5 py-1 rounded-full bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-xs font-semibold text-ap-ink dark:text-ap-chalk items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5 ap-text-brand" />
              <span>Meet Day</span>
            </button>
          )}
        </div>
      )}

      {/* 1. COACH HOME (PANEL LINKS, ALERTS, MESSAGING) */}
      {subTab === 'CLIPBOARD' && (
        <WorkspaceErrorBoundary fallbackTitle="Coach Home" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                Loading Coach Home…
              </div>
            }
          >
            <CoachPracticeHome
              todayIso={todayIso}
              activeTeam={activeTeam}
              myTeams={myTeams}
              connectedAthletesOnly={connectedAthletesOnly}
              scopedConnectedAthletes={scopedConnectedAthletes}
              complexityTier={complexityTier}
              effectiveAllowedEventGroups={effectiveAllowedEventGroups}
              flaggedTriageCount={flaggedTriageCount}
              effectivePendingTimingCount={effectivePendingTimingCount}
              upcomingConflictCount={teamEventsState.upcomingConflictCount}
              teamEvents={teamEventsState.events}
              todayRsvpsByMemberId={teamEventsState.todayRsvpsByMemberId}
              onTeamsUpdated={onTeamsUpdated}
              onOpenStopwatch={(mode) => {
                setTracksideMode(mode);
                setTrainingSubView('LIVE');
                setSubTab('WORKOUTS');
              }}
              onOpenWorkoutsTab={() => {
                setTrainingSubView('LIVE');
                setSubTab('WORKOUTS');
              }}
              onOpenBuildWorkoutTab={() => {
                setTrainingSubView('BUILDER');
                setSubTab('WORKOUTS');
              }}
              onOpenMeetDayTab={() => {
                setMeetsPlanSubView('LIVE_MEET_DAY');
                setSubTab('TEAM_PLAN');
              }}
              onOpenDelegateModal={(tab) => {
                setDelegatePreset(null);
                setDelegateModalTab(tab);
                setDelegateModalOpen(true);
                onOpenDelegateTimingModal?.();
              }}
              onOpenHealthAttention={() => {
                setTeamHubSubView('HEALTH');
                setSubTab('ROSTER');
              }}
              onOpenRosterTab={() => {
                setTeamHubSubView('ROSTER');
                setSubTab('ROSTER');
              }}
              onOpenSetupWizard={() => setShowOnboardingWizard(true)}
              onOpenCreateTeamStudio={() => {
                setOpenCreateTeamOnSwitch(true);
                setTeamHubSubView('ROSTER');
                setSubTab('ROSTER');
              }}
              onOpenTeamMessages={onOpenTeamMessages}
              onInspectAthlete={(athId) => setDrawerAthleteId(athId)}
              openRollCallSignal={openRollCallSignal}
              onConsumedRollCallSignal={() => setOpenRollCallSignal(0)}
              onOpenExternalSyncWithContext={(ctx) => {
                setExternalSyncLaunchCtx(ctx || null);
                setIsExternalSyncOpen(true);
              }}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {/* 2. UNIFIED TRAINING HUB (Today's Practice Timing/Field Marks | Training Calendar | Build Workout) */}
      {isTrainingWorkspace && (
        <div data-testid="coach-workouts-screen" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ap-frame/15 dark:border-white/15 pb-0.5">
            <div role="tablist" aria-label="Training workspace views" className="flex items-center gap-5">
              {(
                [
                  { id: 'LIVE', label: "Today's Practice" },
                  { id: 'PLAN', label: 'Training Calendar' },
                  { id: 'BUILDER', label: 'Build Workout' },
                ] as const
              ).map((tab) => {
                const isSelected = activeTrainingSubView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    data-testid={`training-subtab-${tab.id.toLowerCase()}`}
                    aria-selected={isSelected}
                    onClick={() => {
                      setTrainingSubView(tab.id);
                      setSubTab('WORKOUTS');
                    }}
                    className={`min-h-[44px] sm:min-h-[42px] px-1 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk'
                        : 'border-transparent text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {activeTrainingSubView === 'LIVE' && (
            <WorkspaceErrorBoundary fallbackTitle="Today's Practice" restoreTab="coach">
              <Suspense
                fallback={
                  <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                    Loading Today&apos;s Practice…
                  </div>
                }
              >
                <CoachPracticeLivePanel
                  todayIso={todayIso}
                  activeTeam={activeTeam}
                  myTeams={myTeams}
                  connectedAthletes={scopedConnectedAthletes}
                  stopwatchRoster={scopedStopwatchRoster}
                  teamPlanEvents={teamPlanEvents}
                  primaryAthleteDisplayName={primaryAthleteDisplayName}
                  selfProfile={selfProfile}
                  distanceUnit={distanceUnit}
                  complexityTier={complexityTier}
                  defaultEventGroup={defaultCoachEventGroup}
                  initialMode={
                    subTab === 'STOPWATCH'
                      ? tracksideMode === 'FIELD'
                        ? 'FIELD'
                        : 'ADVANCED_STOPWATCH'
                      : tracksideMode === 'FIELD'
                        ? 'FIELD'
                        : undefined
                  }
                  stopwatchLaunchPreset={stopwatchLaunchPreset}
                  pendingTimingCount={effectivePendingTimingCount}
                  onTeamsUpdated={onTeamsUpdated}
                  onSaveStopwatchActivities={onSaveStopwatchActivities}
                  onFlushStopwatchOutbox={onFlushStopwatchOutbox}
                  onOpenDelegateTiming={() => {
                    setDelegatePreset(null);
                    setDelegateModalTab(effectivePendingTimingCount > 0 ? 'REVIEW' : 'CREATE');
                    setDelegateModalOpen(true);
                  }}
                  onOpenBuildWorkout={() => {
                    setTrainingSubView('BUILDER');
                    setSubTab('WORKOUTS');
                  }}
                  onOpenRosterModal={() => setSubTab('ROSTER')}
                />
              </Suspense>
            </WorkspaceErrorBoundary>
          )}

          {activeTrainingSubView === 'PLAN' && (
            <WorkspaceErrorBoundary fallbackTitle="Training Calendar" restoreTab="coach">
              <Suspense
                fallback={
                  <div className="h-80 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                    Loading Training Calendar…
                  </div>
                }
              >
                <CoachTrainingPlanView
                  teamPlanError={teamPlanError}
                  activeTeam={activeTeam}
                  selfProfile={selfProfile}
                  athleteFtp={athleteFtp}
                  teamPlanEvents={teamPlanEvents}
                  effectiveActivities={effectiveActivities}
                  effectiveWellnessDays={effectiveWellnessDays}
                  effectiveTargetGoals={effectiveTargetGoals}
                  envFilter={envFilter}
                  selectedSport={selectedSport}
                  onSelectSport={onSelectSport}
                  distanceUnit={distanceUnit}
                  isDemoTeam={isDemoTeam}
                  onSelectActivityAndOpenTab={onSelectActivityAndOpenTab}
                  onCreateTeamEvent={handleTeamPlanCreate}
                  onUpdateTeamEvent={handleTeamPlanUpdate}
                  onDeleteTeamEvent={handleTeamPlanDelete}
                  onDeleteTeamPlanBlock={handleTeamPlanBlockDelete}
                  onBatchCreateTeamEvents={handleTeamPlanBatchCreate}
                  onOpenAthleteToday={onOpenAthleteToday}
                  onOpenProfileModal={onOpenProfileModal}
                  onOpenGoalsTab={onOpenGoalsTab}
                  onOpenOfficialRaceModal={onOpenOfficialRaceModal}
                  onOpenCoachWithPrompt={onOpenCoachWithPrompt}
                  onOpenStopwatchDirect={() => {
                    setTrainingSubView('LIVE');
                    setSubTab('WORKOUTS');
                  }}
                  onOpenWorkoutsTab={() => {
                    setTrainingSubView('BUILDER');
                    setSubTab('WORKOUTS');
                  }}
                />
              </Suspense>
            </WorkspaceErrorBoundary>
          )}

          {activeTrainingSubView === 'BUILDER' && (
            <WorkspaceErrorBoundary fallbackTitle="Workout Builder" restoreTab="coach">
              <Suspense
                fallback={
                  <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                    Loading Workout Builder…
                  </div>
                }
              >
                <CoachClipboardWorkoutBuilder
                  activeTeam={activeTeam}
                  myTeams={myTeams}
                  connectedAthletes={scopedConnectedAthletes}
                  primaryAthleteDisplayName={primaryAthleteDisplayName}
                  selfProfile={selfProfile}
                  complexityTier={complexityTier}
                  defaultEventGroup={defaultCoachEventGroup}
                  onTeamsUpdated={onTeamsUpdated}
                  onCreatePlannedEvent={onCreatePlannedEvent}
                  onOpenStopwatchSubTab={() => {
                    setTracksideMode('STOPWATCH');
                    setTrainingSubView('LIVE');
                    setSubTab('STOPWATCH');
                  }}
                />
              </Suspense>
            </WorkspaceErrorBoundary>
          )}
        </div>
      )}

      {/* 4. MEETS (Blend 1 Meet Planning + Blend 1 Queue / Blend 2 Timer Meet Day) */}
      {subTab === 'TEAM_PLAN' && (
        <WorkspaceErrorBoundary fallbackTitle="Meets" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-80 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                Loading Meets…
              </div>
            }
          >
            <CoachMeetsAndPlanView
              subView={meetsPlanSubView}
              onSelectSubView={setMeetsPlanSubView}
              showRelayOptimizer={workspaceScope.showRelayOptimizer}
              allowedEventGroups={effectiveAllowedEventGroups}
              activeTeam={activeTeam}
              myTeams={myTeams}
              connectedAthletesOnly={connectedAthletesOnly}
              scopedConnectedAthletes={scopedConnectedAthletes}
              podRoster={podRoster}
              selfProfile={selfProfile}
              distanceUnit={distanceUnit}
              complexityTier={complexityTier}
              isDemoTeam={isDemoTeam}
              onTeamsUpdated={onTeamsUpdated}
              onSaveStopwatchActivities={onSaveStopwatchActivities}
              onLaunchStopwatchPreset={(preset) => {
                setStopwatchLaunchPreset(preset);
                setTracksideMode('STOPWATCH');
                setSubTab('STOPWATCH');
              }}
              onDelegateEventTimer={(preset) => {
                setDelegatePreset(preset);
                setDelegateModalTab('CREATE');
                setDelegateModalOpen(true);
              }}
              onOpenImportOfficialResults={(meet) => {
                setExternalSyncLaunchCtx({
                  initialTab: 'PASTE_IMPORT',
                  initialPasteMode: 'MEET_RESULTS',
                  meetTitle: meet.title,
                  meetDate: meet.date,
                  resultsUrl: meet.liveResultsUrl,
                });
                setIsExternalSyncOpen(true);
              }}
              teamEvents={teamEventsState.events}
              teamEventRsvpCounts={teamEventsState.rsvpCountsByEventId}
              teamEventRsvpsByEventId={teamEventsState.rsvpsByEventId}
              nextMeetRsvpsByMemberId={teamEventsState.nextMeetRsvpsByMemberId}
              isSavingTeamEvent={teamEventsState.loading}
              onSaveTeamEvent={async (input) => {
                const res = await teamEventsState.saveEvent(input);
                return {
                  ...(res.photoReleaseOptOutNames?.length
                    ? { photoReleaseOptOutNames: res.photoReleaseOptOutNames }
                    : {}),
                  ...(res.event ? { event: res.event } : {}),
                };
              }}
              onSubmitAthleteRsvp={teamEventsState.submitRsvp}
              onDeleteScheduleEvent={async (eventId) => {
                await teamEventsState.deleteEvent(eventId);
              }}
              externalSelectMeetId={requestedMeetId}
              externalPlanningDetailTab={requestedPlanningTab}
              onConsumedExternalNavigation={() => {
                setRequestedMeetId(null);
                setRequestedPlanningTab(null);
              }}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {/* Legacy STOPWATCH block removed — unified under Training > Today's Practice */}

      {/* 4. TEAM HUB (ROSTER, HEALTH & INJURIES, STAFF) */}
      {subTab === 'ROSTER' && (
        <WorkspaceErrorBoundary fallbackTitle="Team Hub" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                Loading Team Hub…
              </div>
            }
          >
            <CoachTeamHubView
              subView={teamHubSubView}
              onSelectSubView={setTeamHubSubView}
              activeInjuryBadgeCount={activeInjuryBadgeCount}
              flaggedTriageCount={flaggedTriageCount}
              todayIso={todayIso}
              activeTeam={activeTeam}
              myTeams={myTeams}
              activeTeamId={activeTeamId}
              resendConfigured={resendConfigured}
              isSampleDemoMode={isSampleDemoMode}
              primaryAthleteDisplayName={primaryAthleteDisplayName}
              complexityTier={complexityTier}
              effectiveAllowedEventGroups={effectiveAllowedEventGroups}
              connectedAthletesOnly={connectedAthletesOnly}
              scopedConnectedAthletes={scopedConnectedAthletes}
              effectivePlannedEvents={effectivePlannedEvents}
              effectiveActivities={effectiveActivities}
              selfSessionCheckIns={selfSessionCheckIns}
              showNcaaCara={workspaceScope.showNcaaCara}
              openCreateTeamOnSwitch={openCreateTeamOnSwitch}
              openBillingPlanOnRoster={openBillingPlanOnRoster}
              onConsumedInitialBilling={() => setOpenBillingPlanOnRoster(null)}
              onSelectActiveTeam={onSelectActiveTeam}
              onTeamsUpdated={onTeamsUpdated}
              onQuickInspectDrawer={(athId) => setDrawerAthleteId(athId)}
              onInspectAthlete={(athId) => {
                onSelectAthleteViewport(athId);
                onOpenAthleteToday();
              }}
              onOpenTeamPlan={() => setSubTab('TRAINING_PLAN')}
              onOpenClipboard={() => setSubTab('CLIPBOARD')}
              onOpenExternalSync={() => setIsExternalSyncOpen(true)}
              onOpenPublicTeamHub={onOpenPublicTeamHub}
              onOpenTeamMessages={onOpenTeamMessages}
              onOpenExpandToTrack={() => setShowExpandToTrackModal(true)}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {(subTab === 'DESK' || showDeskDrawer) && (
        <WorkspaceErrorBoundary fallbackTitle="Coach Desk" restoreTab="coach">
          <Suspense fallback={null}>
            <CoachDeskDrawer
              isOpen={true}
              inline={subTab === 'DESK'}
              onClose={() => {
                setShowDeskDrawer(false);
                if (subTab === 'DESK') setSubTab('CLIPBOARD');
              }}
              activeTeam={activeTeam}
              myTeams={myTeams}
              activeTeamId={activeTeamId}
              isDemoTeam={isDemoTeam}
              onSelectActiveTeam={onSelectActiveTeam}
              onTeamsUpdated={onTeamsUpdated}
              onOpenExpandToTrack={() => {
                setShowDeskDrawer(false);
                setShowExpandToTrackModal(true);
              }}
              onSetDemoProgramDiscipline={(nextDiscipline) => {
                if (!activeTeam) return;
                if (nextDiscipline === 'CROSS_COUNTRY') setCoachLensId('ALL_TEAM');
                const updatedTeam: TeamSummaryWithRole = {
                  ...activeTeam,
                  brand: { ...activeTeam.brand, programDiscipline: nextDiscipline },
                };
                onTeamsUpdated(
                  (myTeams.length > 0 ? myTeams : [activeTeam]).map((t) =>
                    t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
                  ),
                  updatedTeam.brand.teamId
                );
              }}
              complexityTier={complexityTier}
              onSetComplexityTier={setComplexityTier}
              onOpenWizard={() => setShowOnboardingWizard(true)}
              onOpenCohortPlanBuilder={() => {
                try {
                  window.sessionStorage.setItem('thresh_open_plan_cohort', 'TEAM_ALL');
                } catch {
                  // ignore storage failures
                }
                onOpenGoalsTab();
              }}
              onOpenExternalSync={() => setIsExternalSyncOpen(true)}
              onOpenDistrictOverview={() => setShowDistrictAdModal(true)}
              onOpenCoachGuide={onOpenCoachGuide}
              onOpenTeamStaffTab={() => {
                setTeamHubSubView('ROSTER');
                setSubTab('ROSTER');
              }}
              onOpenProfileModal={onOpenProfileModal}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {isExternalSyncOpen && (
        <WorkspaceErrorBoundary fallbackTitle="External Roster & Meet Sync" restoreTab="coach">
          <Suspense fallback={null}>
            <AthleticNetTfrrsSyncModal
              isOpen={isExternalSyncOpen}
              onClose={() => {
                setExternalSyncLaunchCtx(null);
                handleCloseExternalSync();
              }}
              activeTeam={activeTeam}
              myTeams={myTeams}
              selfName={primaryAthleteDisplayName}
              onTeamsUpdated={onTeamsUpdated}
              onOpenPublicHub={onOpenPublicTeamHub}
              initialTab={externalSyncLaunchCtx?.initialTab}
              initialPasteMode={externalSyncLaunchCtx?.initialPasteMode}
              prefillMeetContext={
                externalSyncLaunchCtx
                  ? {
                      meetTitle: externalSyncLaunchCtx.meetTitle,
                      meetDate: externalSyncLaunchCtx.meetDate,
                      resultsUrl: externalSyncLaunchCtx.resultsUrl,
                    }
                  : null
              }
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {showOnboardingWizard && (
        <WorkspaceErrorBoundary fallbackTitle="Team Setup Wizard" restoreTab="coach">
          <Suspense fallback={null}>
            <CoachOnboardingWizard
              isOpen={showOnboardingWizard}
              myTeams={myTeams}
              selfName={primaryAthleteDisplayName}
              isSampleDemoMode={isSampleDemoMode}
              onClose={() => setShowOnboardingWizard(false)}
              onSetComplexityTier={(tier) => setComplexityTier(tier)}
              onTeamCreated={(teams, createdId) => {
                onTeamsUpdated(teams, createdId);
                setSubTab('CLIPBOARD');
              }}
              onOpenRosterStudio={() => {
                setOpenCreateTeamOnSwitch(false);
                setTeamHubSubView('ROSTER');
                setSubTab('ROSTER');
              }}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {drawerAthlete && (
        <WorkspaceErrorBoundary fallbackTitle="Athlete Coach Summary" restoreTab="coach">
          <Suspense fallback={null}>
            <CoachAthleteSummaryDrawer
              athlete={drawerAthlete}
              activeTeam={activeTeam}
              onClose={() => setDrawerAthleteId(null)}
              onSwitchToProTelemetry={(athId) => {
                setComplexityTier('PRO');
                setDrawerAthleteId(null);
                onSelectAthleteViewport(athId);
                onOpenAthleteToday();
              }}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {delegateModalOpen && (
        <WorkspaceErrorBoundary fallbackTitle="Delegated Race Timing" restoreTab="coach">
          <Suspense fallback={null}>
            <CoachDelegateTimingModal
              isOpen={delegateModalOpen}
              onClose={() => setDelegateModalOpen(false)}
              activeTeam={activeTeam}
              onTeamsUpdated={onTeamsUpdated}
              isSampleDemoMode={isSampleDemoMode}
              initialPreset={delegatePreset}
              initialTab={delegateModalTab}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {showDistrictAdModal && (
        <WorkspaceErrorBoundary fallbackTitle="District AD Overview" restoreTab="coach">
          <Suspense fallback={null}>
            <DistrictAdOverviewModal
              isOpen={showDistrictAdModal}
              onClose={() => setShowDistrictAdModal(false)}
              myTeams={myTeams}
              activeTeamId={activeTeamId}
              isSampleDemoMode={isSampleDemoMode}
              onSelectActiveTeam={(teamId) => onSelectActiveTeam(teamId)}
              onOpenDistrictBilling={() => {
                setOpenCreateTeamOnSwitch(false);
                if (!activeTeamId) {
                  const firstGoverned = myTeams.find(
                    (t) => t.myRole === 'HEAD_COACH' || t.myRole === 'ORG_ADMIN'
                  );
                  if (firstGoverned) onSelectActiveTeam(firstGoverned.brand.teamId);
                }
                setOpenBillingPlanOnRoster('DISTRICT_2000');
                setTeamHubSubView('ROSTER');
                setSubTab('ROSTER');
              }}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {showExpandToTrackModal && activeTeam && (
        <WorkspaceErrorBoundary fallbackTitle="Expand to Track & Field" restoreTab="coach">
          <Suspense fallback={null}>
            <ExpandToTrackWizardModal
              isOpen={showExpandToTrackModal}
              activeTeam={activeTeam}
              myTeams={myTeams}
              isDemoMode={isDemoTeam}
              onClose={() => setShowExpandToTrackModal(false)}
              onTeamsUpdated={onTeamsUpdated}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {commandPaletteOpen && (
        <WorkspaceErrorBoundary fallbackTitle="Quick Jump" restoreTab="coach">
          <Suspense fallback={null}>
            <CoachStarterCommandPalette
              isOpen={commandPaletteOpen}
              onClose={() => setCommandPaletteOpen(false)}
              meets={commandPaletteMeets}
              athletes={scopedConnectedAthletes}
              canOpenMessaging={Boolean(activeTeam && onOpenTeamMessages)}
              onNavigate={handleCoachCommandAction}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}
    </div>
  );
};
