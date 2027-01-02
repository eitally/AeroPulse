import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AthleteProfile,
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  DistanceUnit,
  MeetDayPacketRecord,
  MeetSeedingAuthority,
  TeamEventRecord,
  TeamEventRsvpCounts,
  TeamEventRsvpRecord,
  TeamEventRsvpStatus,
  TeamEventTravelMode,
  TeamSummaryWithRole,
} from '../../types';
import type { VdotPodRosterInput } from '../../physiology/scholasticEngine';
import type { SaveTeamEventInput } from '../../utils/teamEventsApi';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { WorkspaceErrorBoundary } from '../WorkspaceErrorBoundary';
import { MobileBottomSheet } from '../MobileBottomSheet';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plus,
  Trophy,
  X,
} from '../icons/PhosphorIcons';
import { getLocalDateIso } from '../../physiology/trainingProductivityEngine';
import {
  deserializePacketEntriesToMeetEntries,
  serializeMeetEntriesToPacketEntries,
  type MeetEntryRecord,
} from '../../physiology/meetDayOpsEngine';
import {
  loadLocalMeetDayPackets,
  saveLocalMeetDayPacket,
  saveMeetDayPacketApi,
} from '../../utils/meetDayOpsApi';
import {
  buildCanonicalSeasonMeets,
  buildDemoInitialMeetEntries,
  formatMeetShortDate,
  MEET_READINESS_AREAS,
  pickDefaultScheduledMeet,
  type ScheduledMeetItem,
} from '../../utils/meetDayScheduleHelpers';
import {
  buildCarryOverMeetEntries,
  canCoachSignOffArea,
} from '../../utils/meetLineupMatrixHelpers';
import {
  inferMeetSportMode,
  type MeetSportMode,
} from '../../utils/meetPlannerHelpers';
import type { CoachDelegateTimingPreset } from '../stopwatch/CoachDelegateTimingModal';
import type {
  SavedStopwatchEntry,
  TracksideStopwatchLaunchPreset,
} from '../TracksideStopwatchView';
import type { StopwatchSaveResult } from '../../utils/stopwatchTeamSync';
import type { StepOneSubMode } from './planner/MeetPlannerStepOneRoster';

const CoachMeetOnlyCalendarRail = lazyWithRetry(
  () =>
    import('./CoachMeetOnlyCalendarRail').then((m) => ({
      default: m.CoachMeetOnlyCalendarRail,
    })),
  { chunkKey: 'CoachMeetOnlyCalendarRail', restoreTab: 'coach' }
);

const CoachMeetDayConsole = lazyWithRetry(
  () =>
    import('./CoachMeetDayConsole').then((m) => ({
      default: m.CoachMeetDayConsole,
    })),
  { chunkKey: 'CoachMeetDayConsole', restoreTab: 'coach' }
);

const CoachMeetReportView = lazyWithRetry(
  () =>
    import('./CoachMeetReportView').then((m) => ({
      default: m.CoachMeetReportView,
    })),
  { chunkKey: 'CoachMeetReportView', restoreTab: 'coach' }
);

const MeetPlannerStepOneRoster = lazyWithRetry(
  () =>
    import('./planner/MeetPlannerStepOneRoster').then((m) => ({
      default: m.MeetPlannerStepOneRoster,
    })),
  { chunkKey: 'MeetPlannerStepOneRoster', restoreTab: 'coach' }
);

const MeetPlannerStepTwoHeats = lazyWithRetry(
  () =>
    import('./planner/MeetPlannerStepTwoHeats').then((m) => ({
      default: m.MeetPlannerStepTwoHeats,
    })),
  { chunkKey: 'MeetPlannerStepTwoHeats', restoreTab: 'coach' }
);

const MeetPlannerStepThreePublish = lazyWithRetry(
  () =>
    import('./planner/MeetPlannerStepThreePublish').then((m) => ({
      default: m.MeetPlannerStepThreePublish,
    })),
  { chunkKey: 'MeetPlannerStepThreePublish', restoreTab: 'coach' }
);

export type MeetsPlanSubView = 'CALENDAR' | 'MEET_DAY' | 'RELAYS' | 'LIVE_MEET_DAY' | 'REPORT';
type PlanningDetailTab = 'ENTRIES' | 'STADIUM' | 'RELAYS' | 'LOGISTICS';
type PlannerStepNumber = 1 | 2 | 3;

export interface CoachMeetsAndPlanViewProps {
  subView: MeetsPlanSubView;
  onSelectSubView: (view: MeetsPlanSubView) => void;
  coachScopeControl?: React.ReactNode;
  showRelayOptimizer: boolean;
  allowedEventGroups?: CoachEventGroup[];
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  connectedAthletesOnly: ConnectedAthleteRecord[];
  scopedConnectedAthletes: ConnectedAthleteRecord[];
  podRoster: VdotPodRosterInput[];
  selfProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  complexityTier: CoachComplexityTier;
  isDemoTeam: boolean;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onSaveStopwatchActivities: (
    entries: SavedStopwatchEntry[]
  ) => Promise<StopwatchSaveResult> | StopwatchSaveResult | number;
  onLaunchStopwatchPreset: (preset: TracksideStopwatchLaunchPreset) => void;
  onDelegateEventTimer: (preset: CoachDelegateTimingPreset) => void;
  onOpenImportOfficialResults?: (meet: ScheduledMeetItem) => void;
  teamEvents?: TeamEventRecord[];
  teamEventRsvpCounts?: Record<string, TeamEventRsvpCounts>;
  teamEventRsvpsByEventId?: Record<string, TeamEventRsvpRecord[]>;
  nextMeetRsvpsByMemberId?: Record<string, TeamEventRsvpRecord>;
  isSavingTeamEvent?: boolean;
  onSaveTeamEvent?: (
    input: SaveTeamEventInput
  ) => Promise<{ photoReleaseOptOutNames?: string[]; event?: TeamEventRecord } | void>;
  onSubmitAthleteRsvp?: (params: {
    eventId: string;
    membershipId: string;
    status: TeamEventRsvpStatus;
    travelMode?: TeamEventTravelMode;
  }) => Promise<boolean>;
  onDeleteScheduleEvent?: (eventId: string) => Promise<void>;
  externalSelectMeetId?: string | null;
  externalPlanningDetailTab?: PlanningDetailTab | null;
  onConsumedExternalNavigation?: () => void;
}

export const CoachMeetsAndPlanView: React.FC<CoachMeetsAndPlanViewProps> = ({
  subView,
  onSelectSubView,
  coachScopeControl,
  showRelayOptimizer,
  allowedEventGroups,
  activeTeam,
  myTeams,
  connectedAthletesOnly,
  scopedConnectedAthletes,
  podRoster,
  selfProfile,
  distanceUnit,
  complexityTier,
  isDemoTeam,
  onTeamsUpdated,
  onSaveStopwatchActivities,
  onLaunchStopwatchPreset,
  onDelegateEventTimer,
  onOpenImportOfficialResults,
  teamEvents = [],
  teamEventRsvpCounts = {},
  teamEventRsvpsByEventId = {},
  nextMeetRsvpsByMemberId = {},
  isSavingTeamEvent = false,
  onSaveTeamEvent,
  onSubmitAthleteRsvp,
  onDeleteScheduleEvent,
  externalSelectMeetId = null,
  externalPlanningDetailTab = null,
  onConsumedExternalNavigation,
}) => {
  const todayIso = getLocalDateIso();
  const teamScopeKey = activeTeam?.brand.teamId || 'local';

  const isMeetDayScreen = subView === 'LIVE_MEET_DAY';
  const isReportScreen = subView === 'REPORT';
  const isXcOnlyTeam = activeTeam?.brand?.programDiscipline === 'CROSS_COUNTRY';

  const [activeStep, setActiveStep] = useState<PlannerStepNumber>(1);
  const [stepOneSubModeSignal, setStepOneSubModeSignal] = useState<StepOneSubMode>(() =>
    subView === 'RELAYS' ? 'RELAYS' : 'BY_ATHLETE'
  );
  const [stepOneKeyRev, setStepOneKeyRev] = useState(0);
  const [stepTwoVisualOvalSignal, setStepTwoVisualOvalSignal] = useState(false);
  const [stepTwoKeyRev, setStepTwoKeyRev] = useState(0);

  const [calendarDrawerOpen, setCalendarDrawerOpen] = useState<boolean>(false);
  const [openComposerSignal, setOpenComposerSignal] = useState<number>(0);
  const [mobileToolsSheetOpen, setMobileToolsSheetOpen] = useState<boolean>(false);
  const isCompactViewport = useIsMobileViewport(1024);

  useEffect(() => {
    if (!calendarDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCalendarDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [calendarDrawerOpen]);

  const injuredMemberIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of activeTeam?.injuryCases || []) {
      if (c.rtpStage === 'OUT' || c.rtpStage === 'MODIFIED') {
        ids.add(c.membershipId);
        ids.add(`team-mem-${c.membershipId}`);
      }
    }
    for (const m of activeTeam?.memberships || []) {
      if (m.status === 'INJURED') {
        ids.add(m.membershipId);
        ids.add(`team-mem-${m.membershipId}`);
      }
    }
    return ids;
  }, [activeTeam?.injuryCases, activeTeam?.memberships]);

  const hasAssignedScope = Boolean(allowedEventGroups && allowedEventGroups.length > 0);
  const [domainFilter, setDomainFilter] = useState<'MY_SCOPE' | 'ALL' | CoachEventGroup>(() =>
    hasAssignedScope ? 'MY_SCOPE' : 'ALL'
  );

  useEffect(() => {
    setDomainFilter(hasAssignedScope ? 'MY_SCOPE' : 'ALL');
  }, [hasAssignedScope]);

  const effectiveMeetGroups = useMemo<CoachEventGroup[] | null>(() => {
    if (domainFilter === 'ALL') return null;
    if (domainFilter === 'MY_SCOPE') {
      return allowedEventGroups && allowedEventGroups.length > 0 ? allowedEventGroups : null;
    }
    return [domainFilter];
  }, [domainFilter, allowedEventGroups]);

  useEffect(() => {
    if (subView === 'RELAYS') {
      setActiveStep(1);
      setStepOneSubModeSignal('RELAYS');
      setStepOneKeyRev((v) => v + 1);
    }
  }, [subView]);

  const [localPacketRev, setLocalPacketRev] = useState(0);

  const savedPackets = useMemo(() => {
    const localPkts = loadLocalMeetDayPackets(teamScopeKey);
    const serverPkts = activeTeam?.meetDayPackets || [];
    if (serverPkts.length === 0) return localPkts;
    if (localPkts.length === 0) return serverPkts;
    const byId = new Map<string, MeetDayPacketRecord>();
    for (const p of serverPkts) byId.set(p.packetId, p);
    for (const lp of localPkts) {
      const existing = byId.get(lp.packetId);
      if (!existing || (lp.updatedAt || '') > (existing.updatedAt || '')) {
        byId.set(lp.packetId, lp);
      }
    }
    return Array.from(byId.values());
  }, [activeTeam?.meetDayPackets, teamScopeKey, localPacketRev]);

  const seasonMeets = useMemo(
    () => buildCanonicalSeasonMeets(teamEvents, savedPackets),
    [teamEvents, savedPackets]
  );

  const [selectedMeetId, setSelectedMeetId] = useState<string | null>(() => {
    const def = pickDefaultScheduledMeet(seasonMeets, todayIso);
    return def?.id || null;
  });

  useEffect(() => {
    if (seasonMeets.length === 0) {
      setSelectedMeetId(null);
      return;
    }
    if (!selectedMeetId || !seasonMeets.some((m) => m.id === selectedMeetId)) {
      const def = pickDefaultScheduledMeet(seasonMeets, todayIso);
      setSelectedMeetId(def?.id || seasonMeets[0].id);
    }
  }, [seasonMeets, selectedMeetId, todayIso]);

  useEffect(() => {
    if (!externalSelectMeetId && !externalPlanningDetailTab) return;
    if (externalSelectMeetId) {
      setSelectedMeetId(externalSelectMeetId);
    }
    if (externalPlanningDetailTab === 'RELAYS') {
      setActiveStep(1);
      setStepOneSubModeSignal('RELAYS');
      setStepOneKeyRev((v) => v + 1);
    } else if (externalPlanningDetailTab === 'STADIUM') {
      setActiveStep(2);
      setStepTwoVisualOvalSignal(true);
      setStepTwoKeyRev((v) => v + 1);
    } else if (externalPlanningDetailTab === 'LOGISTICS') {
      setActiveStep(3);
    } else if (externalPlanningDetailTab === 'ENTRIES') {
      setActiveStep(1);
      setStepOneSubModeSignal('BY_ATHLETE');
      setStepOneKeyRev((v) => v + 1);
    }
    onConsumedExternalNavigation?.();
  }, [externalSelectMeetId, externalPlanningDetailTab, onConsumedExternalNavigation]);

  const selectedMeet = useMemo(
    () => seasonMeets.find((m) => m.id === selectedMeetId) || seasonMeets[0] || null,
    [seasonMeets, selectedMeetId]
  );

  const [sportModeOverrideByMeet, setSportModeOverrideByMeet] = useState<
    Record<string, MeetSportMode>
  >({});

  const activeSportMode: MeetSportMode = useMemo(() => {
    if (!selectedMeet) return isXcOnlyTeam ? 'CROSS_COUNTRY' : 'TRACK_FIELD';
    if (isXcOnlyTeam) return 'CROSS_COUNTRY';
    if (sportModeOverrideByMeet[selectedMeet.id]) {
      return sportModeOverrideByMeet[selectedMeet.id];
    }
    return inferMeetSportMode(selectedMeet, activeTeam);
  }, [selectedMeet, isXcOnlyTeam, sportModeOverrideByMeet, activeTeam]);

  const [entriesSnapshotsByMeet, setEntriesSnapshotsByMeet] = useState<
    Record<
      string,
      {
        entries: MeetEntryRecord[];
        partitionByDivision: boolean;
        meetDelayMinutes: number;
        seedingAuthority: MeetSeedingAuthority;
      }
    >
  >({});

  const [draftSaveState, setDraftSaveState] = useState<'IDLE' | 'SAVING' | 'SAVED'>('IDLE');
  const [unpublishedChangesByMeet, setUnpublishedChangesByMeet] = useState<Record<string, boolean>>({});
  const [publishedAtByMeet, setPublishedAtByMeet] = useState<Record<string, string>>({});
  const [publishedNoticeByMeet, setPublishedNoticeByMeet] = useState<Record<string, string>>({});
  const [isPublishingMeet, setIsPublishingMeet] = useState(false);

  const persistActiveMeetPacket = useCallback(
    async (
      targetMeet: ScheduledMeetItem,
      snapshot: {
        entries: MeetEntryRecord[];
        partitionByDivision: boolean;
        meetDelayMinutes: number;
        seedingAuthority: MeetSeedingAuthority;
      },
      opts?: { syncServer?: boolean }
    ): Promise<MeetDayPacketRecord> => {
      const packetId =
        targetMeet.packetId ||
        targetMeet.packet?.packetId ||
        `mdp_${targetMeet.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}`;
      const packetPayload: MeetDayPacketRecord = {
        packetId,
        meetTitle: targetMeet.title,
        meetDate: targetMeet.date,
        laneCount: 8,
        flightSize: 12,
        partitionByDivision: snapshot.partitionByDivision,
        seedingAuthority: snapshot.seedingAuthority,
        ...(targetMeet.liveResultsUrl ? { athleticLiveUrl: targetMeet.liveResultsUrl } : {}),
        meetDelayMinutes: snapshot.meetDelayMinutes || 0,
        entries: serializeMeetEntriesToPacketEntries(snapshot.entries),
        updatedAt: new Date().toISOString(),
      };

      const nextLocal = saveLocalMeetDayPacket(teamScopeKey, packetPayload);
      setLocalPacketRev((v) => v + 1);

      const isLiveTeam = Boolean(activeTeam && !isDemoTeam);
      if (opts?.syncServer !== false && isLiveTeam && activeTeam) {
        try {
          const res = await saveMeetDayPacketApi(activeTeam.brand.teamId, packetPayload);
          saveLocalMeetDayPacket(teamScopeKey, res.packet);
          setLocalPacketRev((v) => v + 1);
          if (Array.isArray(res.teams)) {
            onTeamsUpdated(res.teams, activeTeam.brand.teamId);
          } else {
            const updatedTeam: TeamSummaryWithRole = {
              ...activeTeam,
              meetDayPackets: res.packets,
            };
            onTeamsUpdated(
              (myTeams.length > 0 ? myTeams : [activeTeam]).map((t) =>
                t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
              ),
              updatedTeam.brand.teamId
            );
          }
          return res.packet;
        } catch {
          // Local persistence succeeded; keep offline-safe fallback
        }
      } else if (activeTeam) {
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          meetDayPackets: nextLocal,
        };
        onTeamsUpdated(
          (myTeams.length > 0 ? myTeams : [activeTeam]).map((t) =>
            t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
          ),
          updatedTeam.brand.teamId
        );
      }

      return packetPayload;
    },
    [activeTeam, isDemoTeam, myTeams, onTeamsUpdated, teamScopeKey]
  );

  const autoSaveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, []);

  const scheduleAutoSave = useCallback(
    (
      targetMeet: ScheduledMeetItem,
      nextSnapshot: {
        entries: MeetEntryRecord[];
        partitionByDivision: boolean;
        meetDelayMinutes: number;
        seedingAuthority: MeetSeedingAuthority;
      }
    ) => {
      setEntriesSnapshotsByMeet((prev) => ({
        ...prev,
        [targetMeet.id]: nextSnapshot,
      }));
      setUnpublishedChangesByMeet((prev) => ({ ...prev, [targetMeet.id]: true }));
      setDraftSaveState('SAVING');
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = window.setTimeout(() => {
        void persistActiveMeetPacket(targetMeet, nextSnapshot, { syncServer: true }).finally(() => {
          setDraftSaveState('SAVED');
        });
      }, 350);
    },
    [persistActiveMeetPacket]
  );

  const previousMeet = useMemo(() => {
    if (!selectedMeet || seasonMeets.length < 2) return null;
    const sorted = [...seasonMeets].sort((a, b) => a.date.localeCompare(b.date));
    const idx = sorted.findIndex((m) => m.id === selectedMeet.id);
    if (idx > 0) return sorted[idx - 1];
    return null;
  }, [seasonMeets, selectedMeet]);

  const previousMeetEntries = useMemo(() => {
    if (!previousMeet) return [] as MeetEntryRecord[];
    const cached = entriesSnapshotsByMeet[previousMeet.id];
    if (cached?.entries?.length) return cached.entries;
    if (previousMeet.packet) {
      return deserializePacketEntriesToMeetEntries(previousMeet.packet.entries);
    }
    return buildDemoInitialMeetEntries(activeTeam, connectedAthletesOnly);
  }, [previousMeet, entriesSnapshotsByMeet, activeTeam, connectedAthletesOnly]);

  const activeMeetSnapshot = useMemo(() => {
    if (!selectedMeet) {
      return {
        entries: [] as MeetEntryRecord[],
        partitionByDivision: true,
        meetDelayMinutes: 0,
        seedingAuthority: 'EXTERNAL_MEET' as MeetSeedingAuthority,
      };
    }
    const cached = entriesSnapshotsByMeet[selectedMeet.id];
    if (cached) return cached;
    if (selectedMeet.packet) {
      return {
        entries: deserializePacketEntriesToMeetEntries(selectedMeet.packet.entries),
        partitionByDivision: selectedMeet.packet.partitionByDivision !== false,
        meetDelayMinutes: selectedMeet.meetDelayMinutes || selectedMeet.packet.meetDelayMinutes || 0,
        seedingAuthority: selectedMeet.packet.seedingAuthority || 'EXTERNAL_MEET',
      };
    }
    const carried =
      previousMeetEntries.length > 0
        ? buildCarryOverMeetEntries({
            previousEntries: previousMeetEntries,
            activeTeam,
            connectedAthletes: connectedAthletesOnly,
          }).entries
        : buildDemoInitialMeetEntries(activeTeam, connectedAthletesOnly);
    return {
      entries: carried,
      partitionByDivision: true,
      meetDelayMinutes: selectedMeet.meetDelayMinutes || 0,
      seedingAuthority:
        selectedMeet.meetHostingMode === 'HOME'
          ? ('HOST_DUAL_MEET' as MeetSeedingAuthority)
          : ('EXTERNAL_MEET' as MeetSeedingAuthority),
    };
  }, [selectedMeet, entriesSnapshotsByMeet, activeTeam, connectedAthletesOnly, previousMeetEntries]);

  const selectedMeetRsvps = useMemo(() => {
    if (!selectedMeet?.eventId) return [];
    return teamEventRsvpsByEventId[selectedMeet.eventId] || [];
  }, [selectedMeet?.eventId, teamEventRsvpsByEventId]);

  const selectedMeetRsvpsByMemberId = useMemo(() => {
    if (selectedMeetRsvps.length === 0) return nextMeetRsvpsByMemberId;
    const map: Record<string, TeamEventRsvpRecord> = {};
    for (const r of selectedMeetRsvps) map[r.membershipId] = r;
    return map;
  }, [selectedMeetRsvps, nextMeetRsvpsByMemberId]);

  const photoOptOutAthleteNames = useMemo(
    () =>
      (activeTeam?.memberships || [])
        .filter((m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.photoReleaseOptOut)
        .map((m) => m.invitedName),
    [activeTeam?.memberships]
  );

  const relayCandidates = useMemo(
    () =>
      scopedConnectedAthletes
        .filter((a) => a.teamMemberStatus !== 'INJURED')
        .map((a) => ({
          id: a.id,
          name: a.name,
          thresholdPaceSecsPerKm: a.athleteProfile.thresholdPaceSecsPerKm || 250,
          genderDivision:
            a.genderDivision ||
            (a.athleteProfile.competitionGender === 'WOMEN'
              ? 'F'
              : a.athleteProfile.competitionGender === 'MEN'
                ? 'M'
                : undefined),
        })),
    [scopedConnectedAthletes]
  );

  const isHeadCoachOrAdmin =
    !activeTeam ||
    activeTeam.myRole === 'HEAD_COACH' ||
    activeTeam.myRole === 'ORG_ADMIN';

  const canSubmitAreaIds = useMemo(() => {
    return MEET_READINESS_AREAS.filter((a) =>
      canCoachSignOffArea({
        areaId: a.id,
        myRole: activeTeam?.myRole || 'HEAD_COACH',
        myEventGroups: allowedEventGroups,
      })
    ).map((a) => a.id);
  }, [activeTeam?.myRole, allowedEventGroups]);

  const buildEventBasePayload = (meet: ScheduledMeetItem) => ({
    ...(meet.eventId ? { eventId: meet.eventId } : {}),
    eventType: 'MEET' as const,
    title: meet.title,
    date: meet.date,
    ...(meet.startTime ? { startTime: meet.startTime } : {}),
    ...(meet.locationName ? { locationName: meet.locationName } : {}),
    ...(meet.busMode ? { busMode: meet.busMode } : {}),
    ...(meet.busDepartureTime ? { busDepartureTime: meet.busDepartureTime } : {}),
    ...(meet.busReturnTime ? { busReturnTime: meet.busReturnTime } : {}),
    ...(meet.meetHostingMode ? { meetHostingMode: meet.meetHostingMode } : {}),
    meetSportMode: sportModeOverrideByMeet[meet.id] || inferMeetSportMode(meet, activeTeam),
    ...(meet.liveResultsUrl ? { liveResultsUrl: meet.liveResultsUrl } : {}),
    ...(meet.liveResultsLabel ? { liveResultsLabel: meet.liveResultsLabel } : {}),
    ...(meet.curatedAlbumLinks?.length ? { curatedAlbumLinks: meet.curatedAlbumLinks } : {}),
    meetDelayMinutes: meet.meetDelayMinutes || 0,
    visibilityScope: meet.visibilityScope || ('PUBLIC_HUB' as const),
  });

  const handleToggleAreaSignOff = async (areaId: string) => {
    if (!selectedMeet || !onSaveTeamEvent) return;
    const allowed = canCoachSignOffArea({
      areaId,
      myRole: activeTeam?.myRole || 'HEAD_COACH',
      myEventGroups: allowedEventGroups,
    });
    if (!allowed) return;
    const current = { ...(selectedMeet.coachAreaSignOffs || {}) };
    if (current[areaId]) {
      delete current[areaId];
    } else {
      current[areaId] = {
        coachName: activeTeam?.brand.coachDisplayName || selfProfile.name || 'Coach',
        signedOffAt: new Date().toISOString(),
      };
    }
    await onSaveTeamEvent({
      ...buildEventBasePayload(selectedMeet),
      coachAreaSignOffs: current,
    });
  };

  const handleToggleSportMode = async (nextMode: MeetSportMode) => {
    if (!selectedMeet) return;
    setSportModeOverrideByMeet((prev) => ({ ...prev, [selectedMeet.id]: nextMode }));
    if (onSaveTeamEvent) {
      try {
        await onSaveTeamEvent({
          ...buildEventBasePayload(selectedMeet),
          meetSportMode: nextMode,
          coachAreaSignOffs: selectedMeet.coachAreaSignOffs || {},
        });
      } catch {
        // Keep local toggle active
      }
    }
  };

  const handleCopyFromPreviousMeet = () => {
    if (!selectedMeet || previousMeetEntries.length === 0) return;
    const carried = buildCarryOverMeetEntries({
      previousEntries: previousMeetEntries,
      activeTeam,
      connectedAthletes: connectedAthletesOnly,
    }).entries;
    scheduleAutoSave(selectedMeet, {
      ...activeMeetSnapshot,
      entries: carried,
    });
  };

  const selectedMeetCounts = selectedMeet?.eventId
    ? teamEventRsvpCounts[selectedMeet.eventId]
    : undefined;

  const effectivePublishedAt = selectedMeet
    ? publishedAtByMeet[selectedMeet.id] || selectedMeet.publishedAt
    : undefined;
  const hasUnpublishedChanges = Boolean(
    selectedMeet && unpublishedChangesByMeet[selectedMeet.id]
  );

  const handlePublishMeetPlan = async () => {
    if (!selectedMeet || isPublishingMeet) return;
    setIsPublishingMeet(true);
    const nowIso = new Date().toISOString();
    const publisherName = activeTeam?.brand.coachDisplayName || selfProfile.name || 'Head Coach';
    const allAreasSignedOff = MEET_READINESS_AREAS.every((a) =>
      Boolean(selectedMeet.coachAreaSignOffs?.[a.id])
    );

    try {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      const savedPkt = await persistActiveMeetPacket(selectedMeet, activeMeetSnapshot, {
        syncServer: true,
      });
      if (onSaveTeamEvent) {
        await onSaveTeamEvent({
          ...buildEventBasePayload(selectedMeet),
          packetId: savedPkt.packetId,
          meetDelayMinutes: activeMeetSnapshot.meetDelayMinutes || selectedMeet.meetDelayMinutes || 0,
          coachAreaSignOffs: selectedMeet.coachAreaSignOffs || {},
          headCoachOverride: isHeadCoachOrAdmin ? !allAreasSignedOff : false,
          publishedAt: nowIso,
          publishedByName: publisherName,
          publishAndAnnounce: true,
        });
      }
      setPublishedAtByMeet((prev) => ({ ...prev, [selectedMeet.id]: nowIso }));
      setUnpublishedChangesByMeet((prev) => ({ ...prev, [selectedMeet.id]: false }));
      setDraftSaveState('SAVED');
      setPublishedNoticeByMeet((prev) => ({
        ...prev,
        [selectedMeet.id]: `Published to athletes, families & Meet Day console (${
          activeMeetSnapshot.entries.filter((e) => !e.scratched).length
        } active entries) ✓`,
      }));
    } catch {
      setPublishedAtByMeet((prev) => ({ ...prev, [selectedMeet.id]: nowIso }));
      setUnpublishedChangesByMeet((prev) => ({ ...prev, [selectedMeet.id]: false }));
      setPublishedNoticeByMeet((prev) => ({
        ...prev,
        [selectedMeet.id]: 'Lineup saved locally. Reconnect to dispatch team announcement.',
      }));
    } finally {
      setIsPublishingMeet(false);
    }
  };

  const activeEntryCount = activeMeetSnapshot.entries.filter((e) => !e.scratched).length;

  return (
    <div data-testid="coach-meets-workspace" className="space-y-3 md:space-y-4 min-w-0">
      {/* Desktop Top Mode Bar only when on Meet Day or Meet Report (Meet Planning puts it in the Left Rail!) */}
      {(isMeetDayScreen || isReportScreen) && (
        <div className="hidden md:flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Meet Screens" className="mr-pill-group">
            <button
              type="button"
              role="tab"
              data-testid="meets-mode-planning"
              aria-selected={!isMeetDayScreen && !isReportScreen}
              onClick={() => onSelectSubView('CALENDAR')}
              className={`mr-pill-btn min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                !isMeetDayScreen && !isReportScreen ? 'is-active' : ''
              }`}
            >
              Meet Planning
            </button>
            <button
              type="button"
              role="tab"
              data-testid="meets-mode-meetday"
              aria-selected={isMeetDayScreen}
              onClick={() => onSelectSubView('LIVE_MEET_DAY')}
              className={`mr-pill-btn min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                isMeetDayScreen ? 'is-active' : ''
              }`}
            >
              Meet Day
            </button>
            <button
              type="button"
              role="tab"
              data-testid="meets-mode-report"
              aria-selected={isReportScreen}
              onClick={() => onSelectSubView('REPORT')}
              className={`mr-pill-btn min-h-[44px] sm:min-h-[36px] cursor-pointer ${
                isReportScreen ? 'is-active' : ''
              }`}
            >
              Meet Report
            </button>
          </div>
          {coachScopeControl}
        </div>
      )}

      {/* SCREEN 3: MEET REPORT */}
      {isReportScreen ? (
        <WorkspaceErrorBoundary fallbackTitle="Meet Report" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                Loading Meet Report…
              </div>
            }
          >
            <CoachMeetReportView
              meet={selectedMeet}
              meets={seasonMeets}
              onSelectMeet={setSelectedMeetId}
              onOpenMobileSwitch={() => setMobileToolsSheetOpen(true)}
              activeTeam={activeTeam}
              connectedAthletes={connectedAthletesOnly}
              photoOptOutAthleteNames={photoOptOutAthleteNames}
              isSaving={isSavingTeamEvent}
              onSaveMeetEvent={onSaveTeamEvent}
              onOpenImportOfficialResults={onOpenImportOfficialResults}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      ) : isMeetDayScreen ? (
        /* SCREEN 2: MEET DAY CONSOLE */
        <WorkspaceErrorBoundary fallbackTitle="Meet Day Console" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-80 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                Loading Meet Day Console…
              </div>
            }
          >
            <CoachMeetDayConsole
              meets={seasonMeets}
              selectedMeet={selectedMeet}
              onSelectMeet={setSelectedMeetId}
              onBackToPlanning={() => onSelectSubView('CALENDAR')}
              onOpenMobileSwitch={() => setMobileToolsSheetOpen(true)}
              entries={activeMeetSnapshot.entries}
              partitionByDivision={activeMeetSnapshot.partitionByDivision}
              meetDelayMinutes={activeMeetSnapshot.meetDelayMinutes}
              seedingAuthority={activeMeetSnapshot.seedingAuthority}
              allowedEventGroups={effectiveMeetGroups}
              activeTeam={activeTeam}
              myTeams={myTeams}
              connectedAthletes={connectedAthletesOnly}
              selfProfile={selfProfile}
              distanceUnit={distanceUnit}
              complexityTier={complexityTier}
              todayIso={todayIso}
              rsvps={selectedMeetRsvps}
              photoOptOutAthleteNames={photoOptOutAthleteNames}
              isSavingTeamEvent={isSavingTeamEvent}
              onSaveTeamEvent={onSaveTeamEvent}
              onSubmitAthleteRsvp={onSubmitAthleteRsvp}
              onDeleteMeetEvent={onDeleteScheduleEvent}
              onTeamsUpdated={onTeamsUpdated}
              onSaveStopwatchActivities={onSaveStopwatchActivities}
              onLaunchStopwatchPreset={onLaunchStopwatchPreset}
              onDelegateEventTimer={onDelegateEventTimer}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      ) : (
        /* SCREEN 1: 2-ZONE LEFT MEET RAIL (Desktop) + FULL-WIDTH STEP BODY starting at y=0! */
        <div
          className={
            !isCompactViewport
              ? 'lg:grid lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-5 items-start min-w-0'
              : 'space-y-1.5'
          }
        >
          {/* Desktop Left Sticky Meet Rail (collapses 6 stacked chrome rows -> athlete grid starts at y~135px!) */}
          {!isCompactViewport ? (
            <aside className="sticky top-[68px] max-h-[calc(100vh-84px)] overflow-y-auto pr-3.5 border-r border-[#DDD8CC] dark:border-[#2A2F2D] space-y-3.5">
              {/* Compact Mode Switcher */}
              <div role="tablist" aria-label="Meet Screens" className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#EDE9DF] dark:bg-[#1A1D1B]">
                <button
                  type="button"
                  role="tab"
                  data-testid="meets-mode-planning"
                  aria-selected={true}
                  onClick={() => onSelectSubView('CALENDAR')}
                  className="min-h-[32px] px-1.5 rounded-md text-[11px] font-bold bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413] cursor-pointer"
                >
                  Plan
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="meets-mode-meetday"
                  aria-selected={false}
                  onClick={() => onSelectSubView('LIVE_MEET_DAY')}
                  className="min-h-[32px] px-1.5 rounded-md text-[11px] font-semibold text-[#3A3832] dark:text-[#D5D0C5] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  Meet Day
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="meets-mode-report"
                  aria-selected={false}
                  onClick={() => onSelectSubView('REPORT')}
                  className="min-h-[32px] px-1.5 rounded-md text-[11px] font-semibold text-[#3A3832] dark:text-[#D5D0C5] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  Report
                </button>
              </div>

              {/* Meet Switcher + Venue + RSVP + Live Timing */}
              <div data-testid="selected-meet-planning-header" className="space-y-2">
                {seasonMeets.length > 0 && selectedMeet ? (
                  <select
                    aria-label="Select meet to plan"
                    data-testid="meet-planner-switcher"
                    value={selectedMeet.id}
                    onChange={(e) => setSelectedMeetId(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
                  >
                    {seasonMeets.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} · {formatMeetShortDate(m.date)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                    Season Meet Planner
                  </h2>
                )}

                {selectedMeet && (
                  <div className="space-y-1 text-xs text-ap-muted dark:text-ap-muted-dark px-0.5">
                    {isXcOnlyTeam && (
                      <span
                        data-testid="meet-xc-only-pill"
                        className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#E4EFE9] dark:bg-[#1E4D36]/40 text-[#1E4D36] dark:text-[#86EFAC] font-mono text-[11px] font-bold"
                      >
                        Cross Country
                        {selectedMeet.courseDistanceLabel ? ` · ${selectedMeet.courseDistanceLabel}` : ''}
                      </span>
                    )}
                    {selectedMeet.locationName && (
                      <div className="font-medium truncate">{selectedMeet.locationName}</div>
                    )}
                    {selectedMeetCounts && (
                      <div className="font-mono text-[11px] font-semibold tabular-nums">
                        {selectedMeetCounts.going} Going
                        {selectedMeetCounts.out + selectedMeetCounts.conflict > 0
                          ? ` · ${selectedMeetCounts.out + selectedMeetCounts.conflict} Out/Conflict`
                          : ''}
                      </div>
                    )}
                    {selectedMeet.liveResultsUrl &&
                      /^https:\/\//i.test(selectedMeet.liveResultsUrl.trim()) && (
                        <a
                          href={selectedMeet.liveResultsUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold ap-text-brand text-[11px]"
                        >
                          <span>{selectedMeet.liveResultsLabel || 'Live Timing'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="meet-schedule-new-btn"
                    onClick={() => {
                      setCalendarDrawerOpen(true);
                      setOpenComposerSignal((n) => n + 1);
                    }}
                    className="flex-1 ap-btn-secondary rounded-lg !min-h-[34px] px-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span data-testid="meet-calendar-drawer-toggle">+ Meet</span>
                  </button>
                  {selectedMeet && draftSaveState === 'SAVING' && (
                    <span
                      data-testid="meet-draft-status-pill"
                      className="text-[11px] font-mono text-ap-muted px-1"
                    >
                      Saving…
                    </span>
                  )}
                </div>
              </div>

              {/* Vertical 3-Step Planning Checklist */}
              {selectedMeet && (
                <div
                  role="tablist"
                  aria-label="Meet Planning Steps"
                  className="pt-2.5 border-t border-[#DDD8CC] dark:border-[#2A2F2D] space-y-1"
                >
                  <button
                    type="button"
                    role="tab"
                    data-testid="meets-subview-meetday"
                    aria-selected={activeStep === 1}
                    onClick={() => setActiveStep(1)}
                    className={`w-full min-h-[44px] px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      activeStep === 1
                        ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                        : 'text-ap-ink dark:text-ap-chalk hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] uppercase opacity-70">Step 1</div>
                      <div className="text-xs font-bold truncate">
                        {activeSportMode === 'CROSS_COUNTRY' ? 'Varsity / JV Roster' : 'Roster & Events'}
                      </div>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded-full font-mono text-[11px] font-bold tabular-nums shrink-0 ${activeStep === 1 ? 'bg-white/15 dark:bg-black/15' : 'bg-black/[0.06] dark:bg-white/[0.08]'}`}>
                      {activeEntryCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    data-testid="meet-step-2-btn"
                    aria-selected={activeStep === 2}
                    onClick={() => setActiveStep(2)}
                    className={`w-full min-h-[44px] px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      activeStep === 2
                        ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                        : 'text-ap-ink dark:text-ap-chalk hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] uppercase opacity-70">Step 2</div>
                      <div className="text-xs font-bold truncate">
                        {activeSportMode === 'CROSS_COUNTRY' ? 'Race Sheets & Boxes' : 'Heats & Lanes'}
                      </div>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded-full font-mono text-[11px] font-semibold shrink-0 ${activeStep === 2 ? 'bg-white/15 dark:bg-black/15' : 'bg-black/[0.06] dark:bg-white/[0.08]'}`}>
                      {activeMeetSnapshot.seedingAuthority === 'HOST_DUAL_MEET' ? 'Home' : 'Away'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    data-testid="meets-subview-logistics"
                    aria-selected={activeStep === 3}
                    onClick={() => setActiveStep(3)}
                    className={`w-full min-h-[44px] px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      activeStep === 3
                        ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                        : 'text-ap-ink dark:text-ap-chalk hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] uppercase opacity-70">Step 3</div>
                      <div className="text-xs font-bold truncate">Review &amp; Publish</div>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded-full font-mono text-[11px] font-semibold shrink-0 ${activeStep === 3 ? 'bg-white/15 dark:bg-black/15' : effectivePublishedAt ? 'ap-status-prime' : 'bg-black/[0.06] dark:bg-white/[0.08]'}`}>
                      {effectivePublishedAt ? 'Live ✓' : 'Draft'}
                    </span>
                  </button>
                </div>
              )}

              {coachScopeControl && (
                <div className="pt-2.5 border-t border-[#DDD8CC] dark:border-[#2A2F2D] [&_select]:w-full [&_select]:max-w-full">
                  {coachScopeControl}
                </div>
              )}
            </aside>
          ) : (
            /* Mobile (<1024px) Compact Meet Header + 1-Line Progress Bar */
            <div
              data-testid="selected-meet-planning-header"
              className="mr-mobile-flat-card px-0.5 py-0 space-y-1"
            >
              <div data-testid="mobile-next-meet-hero" className="space-y-0.5">
                <div className="flex items-center justify-between gap-1.5">
                  <h2
                    data-testid="mobile-next-meet-title"
                    className="text-base font-extrabold tracking-tight leading-tight text-ap-ink dark:text-ap-chalk truncate min-w-0 flex-1"
                  >
                    {selectedMeet ? selectedMeet.title : 'No Meets Scheduled Yet'}
                  </h2>
                  {selectedMeet && (
                    <button
                      type="button"
                      data-testid="mobile-open-meet-day-btn"
                      onClick={() => onSelectSubView('LIVE_MEET_DAY')}
                      className="mr-action-quiet rounded-full !min-h-[44px] px-1.5 text-xs font-semibold ap-text-brand inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap cursor-pointer"
                    >
                      <span>Meet Day</span>
                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="mobile-meets-tools-btn"
                    onClick={() => setMobileToolsSheetOpen(true)}
                    className="ap-btn-secondary rounded-full !min-h-[44px] px-2.5 text-xs font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <span>Switch</span>
                    <ChevronDown className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                  </button>
                </div>

                {selectedMeet ? (
                  <p className="min-w-0 truncate text-xs font-mono tabular-nums leading-tight text-ap-muted dark:text-ap-muted-dark">
                    {formatMeetShortDate(selectedMeet.date)}
                    {' · '}
                    {selectedMeetCounts
                      ? `${selectedMeetCounts.going} Going${
                          selectedMeetCounts.out + selectedMeetCounts.conflict > 0
                            ? ` · ${selectedMeetCounts.out + selectedMeetCounts.conflict} Conflict`
                            : ''
                        }`
                      : `${activeEntryCount} ${activeEntryCount === 1 ? 'Entry' : 'Entries'}`}
                  </p>
                ) : (
                  <div className="pt-1 space-y-2">
                    <p className="text-xs text-ap-muted dark:text-ap-muted-dark leading-snug">
                      Schedule a Track &amp; Field or Cross Country meet to start.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCalendarDrawerOpen(true);
                        setOpenComposerSignal((n) => n + 1);
                      }}
                      className="ap-btn-primary rounded-full w-full !min-h-[44px] px-4 text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Schedule First Meet</span>
                    </button>
                  </div>
                )}
              </div>

              {selectedMeet && (
                <div className="flex items-center justify-between gap-2 pt-1 pb-0.5 border-t border-[var(--mr-wb-hairline)] text-xs">
                  <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                    Step {activeStep} of 3 ·{' '}
                    {activeStep === 1
                      ? activeSportMode === 'CROSS_COUNTRY'
                        ? 'Varsity / JV Roster'
                        : 'Roster & Events'
                      : activeStep === 2
                        ? activeSportMode === 'CROSS_COUNTRY'
                          ? 'Race Sheets'
                          : 'Heats & Lanes'
                        : 'Review & Publish'}
                  </span>
                  <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Jump to step">
                    {([1, 2, 3] as const).map((step) => (
                      <button
                        key={step}
                        type="button"
                        aria-label={`Step ${step}`}
                        aria-current={activeStep === step ? 'step' : undefined}
                        onClick={() => setActiveStep(step)}
                        className={`min-h-[32px] min-w-[32px] rounded-full font-mono text-xs font-bold cursor-pointer ${
                          activeStep === step
                            ? 'bg-[var(--ap-school-accent,#B83A24)] text-[#F6F3EC]'
                            : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {step}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Right Active Step Body (starts flush at y=0 on Desktop!) */}
          <div className="min-w-0 space-y-3">

          {/* Empty State or Active Step Body (100% Full Width!) */}
          {!selectedMeet ? (
            <div
              data-testid="meet-planning-empty-state"
              className="hidden md:block mr-open-surface p-8 text-center space-y-3"
            >
              <Trophy className="w-8 h-8 ap-text-brand mx-auto" />
              <h2 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                No Meets Scheduled Yet
              </h2>
              <p className="text-sm text-ap-muted dark:text-ap-muted-dark max-w-md mx-auto">
                Click <strong>Add Meet</strong> above to open the Month Calendar and schedule your first Track &amp; Field or Cross Country meet.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCalendarDrawerOpen(true);
                  setOpenComposerSignal((n) => n + 1);
                }}
                className="ap-btn-primary rounded-full !min-h-[42px] px-5 text-xs font-bold cursor-pointer"
              >
                + Schedule First Meet
              </button>
            </div>
          ) : activeStep === 1 ? (
            <WorkspaceErrorBoundary fallbackTitle="Step 1: Roster & Events" restoreTab="coach">
              <Suspense
                fallback={
                  <div className="h-72 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                    Loading Roster &amp; Events…
                  </div>
                }
              >
                <MeetPlannerStepOneRoster
                  key={`${selectedMeet.id}-${stepOneKeyRev}`}
                  meet={selectedMeet}
                  sportMode={activeSportMode}
                  entries={activeMeetSnapshot.entries}
                  onChangeEntries={(nextEntries) =>
                    scheduleAutoSave(selectedMeet, {
                      ...activeMeetSnapshot,
                      entries: nextEntries,
                    })
                  }
                  activeTeam={activeTeam}
                  connectedAthletes={connectedAthletesOnly}
                  podRoster={relayCandidates.length > 0 ? relayCandidates : podRoster}
                  rsvpsByMemberId={selectedMeetRsvpsByMemberId}
                  injuredMemberIds={injuredMemberIds}
                  allowedEventGroups={effectiveMeetGroups}
                  myAssignedCoachGroups={allowedEventGroups}
                  canSubmitAreaIds={canSubmitAreaIds}
                  onToggleAreaSignOff={(areaId) => void handleToggleAreaSignOff(areaId)}
                  previousMeetTitle={previousMeet?.title}
                  previousMeetEntryCount={previousMeetEntries.length}
                  onCopyFromPreviousMeet={handleCopyFromPreviousMeet}
                  showRelayOptimizer={showRelayOptimizer}
                  initialSubMode={stepOneSubModeSignal}
                  onGoToStepTwo={() => setActiveStep(2)}
                />
              </Suspense>
            </WorkspaceErrorBoundary>
          ) : activeStep === 2 ? (
            <WorkspaceErrorBoundary fallbackTitle="Step 2: Heats & Lanes" restoreTab="coach">
              <Suspense
                fallback={
                  <div className="h-72 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                    Loading Heats &amp; Lanes…
                  </div>
                }
              >
                <MeetPlannerStepTwoHeats
                  key={`${selectedMeet.id}-${stepTwoKeyRev}`}
                  meet={selectedMeet}
                  sportMode={activeSportMode}
                  seedingAuthority={activeMeetSnapshot.seedingAuthority}
                  onChangeSeedingAuthority={(nextAuth) =>
                    scheduleAutoSave(selectedMeet, {
                      ...activeMeetSnapshot,
                      seedingAuthority: nextAuth,
                    })
                  }
                  entries={activeMeetSnapshot.entries}
                  onChangeEntries={(nextEntries) =>
                    scheduleAutoSave(selectedMeet, {
                      ...activeMeetSnapshot,
                      entries: nextEntries,
                    })
                  }
                  partitionByDivision={activeMeetSnapshot.partitionByDivision}
                  onChangePartitionByDivision={(nextPart) =>
                    scheduleAutoSave(selectedMeet, {
                      ...activeMeetSnapshot,
                      partitionByDivision: nextPart,
                    })
                  }
                  activeTeam={activeTeam}
                  allowedEventGroups={effectiveMeetGroups}
                  injuredMemberIds={injuredMemberIds}
                  initialShowVisualOval={stepTwoVisualOvalSignal}
                  onLaunchEventStopwatch={(preset) => {
                    onLaunchStopwatchPreset({
                      meetTitle: preset.meetTitle,
                      meetDate: preset.meetDate,
                      eventCode: preset.eventCode,
                      sessionType: 'RACE',
                      runners: preset.runners.map((r) => ({
                        membershipId: r.membershipId,
                        athleteName: r.athleteName,
                        hipOrLane: r.laneOrHip,
                      })),
                    });
                  }}
                  onDelegateEventTimer={onDelegateEventTimer}
                  onBackToStepOne={() => setActiveStep(1)}
                  onGoToStepThree={() => setActiveStep(3)}
                />
              </Suspense>
            </WorkspaceErrorBoundary>
          ) : (
            <WorkspaceErrorBoundary fallbackTitle="Step 3: Review & Publish" restoreTab="coach">
              <Suspense
                fallback={
                  <div className="h-72 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                    Loading Review &amp; Publish…
                  </div>
                }
              >
                <MeetPlannerStepThreePublish
                  key={selectedMeet.id}
                  meet={selectedMeet}
                  todayIso={todayIso}
                  sportMode={activeSportMode}
                  seedingAuthority={activeMeetSnapshot.seedingAuthority}
                  partitionByDivision={activeMeetSnapshot.partitionByDivision}
                  meetDelayMinutes={activeMeetSnapshot.meetDelayMinutes}
                  entries={activeMeetSnapshot.entries}
                  activeTeam={activeTeam}
                  allowedEventGroups={allowedEventGroups}
                  injuredMemberIds={injuredMemberIds}
                  rsvps={selectedMeetRsvps}
                  photoOptOutAthleteNames={photoOptOutAthleteNames}
                  isHeadCoachOrAdmin={isHeadCoachOrAdmin}
                  isPublishingMeet={isPublishingMeet}
                  isSavingTeamEvent={isSavingTeamEvent}
                  effectivePublishedAt={effectivePublishedAt}
                  hasUnpublishedChanges={hasUnpublishedChanges}
                  publishedNotice={publishedNoticeByMeet[selectedMeet.id]}
                  onToggleAreaSignOff={(areaId) => void handleToggleAreaSignOff(areaId)}
                  onReviewAreaInStepOne={(areaId) => {
                    if (
                      areaId === 'DISTANCE' ||
                      areaId === 'SPRINTS' ||
                      areaId === 'HURDLES' ||
                      areaId === 'JUMPS' ||
                      areaId === 'POLE_VAULT' ||
                      areaId === 'THROWS'
                    ) {
                      setDomainFilter(areaId);
                    }
                    setActiveStep(1);
                  }}
                  onPublishMeetPlan={() => void handlePublishMeetPlan()}
                  onSaveTeamEvent={onSaveTeamEvent}
                  onSubmitAthleteRsvp={onSubmitAthleteRsvp}
                  onDeleteMeetEvent={onDeleteScheduleEvent}
                  onBackToStepTwo={() => setActiveStep(2)}
                  onOpenMeetDayConsole={() => onSelectSubView('LIVE_MEET_DAY')}
                />
              </Suspense>
            </WorkspaceErrorBoundary>
          )}

          {/* Slide-Over Month Calendar & Simple "+ Add Meet" Drawer */}
          {calendarDrawerOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Season Meet Calendar and Scheduler"
              data-testid="meet-calendar-drawer"
              className="fixed inset-0 z-50 flex justify-end bg-[#121413]/70"
              onClick={(e) => {
                if (e.target === e.currentTarget) setCalendarDrawerOpen(false);
              }}
            >
              <div className="w-full max-w-md h-full overflow-y-auto bg-[var(--ap-canvas-bg)] border-l border-[var(--mr-wb-hairline)] p-4 sm:p-5 space-y-4 shadow-2xl">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--mr-wb-hairline)]">
                  <h2 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                    Meet Calendar &amp; Schedule
                  </h2>
                  <button
                    type="button"
                    aria-label="Close calendar drawer"
                    data-testid="meet-calendar-drawer-close"
                    onClick={() => setCalendarDrawerOpen(false)}
                    className="min-h-[40px] min-w-[40px] rounded-full bg-[var(--mr-wb-inset)] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] inline-flex items-center justify-center text-ap-ink dark:text-ap-chalk transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <WorkspaceErrorBoundary fallbackTitle="Meet Calendar" restoreTab="coach">
                  <Suspense
                    fallback={
                      <div className="h-64 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                        Loading Meet Calendar…
                      </div>
                    }
                  >
                    <CoachMeetOnlyCalendarRail
                      teamId={activeTeam?.brand.teamId}
                      isDemoMode={isDemoTeam}
                      isXcOnlyTeam={isXcOnlyTeam}
                      todayIso={todayIso}
                      meets={seasonMeets}
                      selectedMeetId={selectedMeet?.id || null}
                      rsvpCountsByEventId={teamEventRsvpCounts}
                      photoOptOutAthleteNames={photoOptOutAthleteNames}
                      isSaving={isSavingTeamEvent}
                      openComposerSignal={openComposerSignal}
                      onSelectMeet={(meetId) => {
                        setSelectedMeetId(meetId);
                        setCalendarDrawerOpen(false);
                      }}
                      onSaveMeetEvent={onSaveTeamEvent || (async () => undefined)}
                    />
                  </Suspense>
                </WorkspaceErrorBoundary>
              </div>
            </div>
          )}
          </div>
        </div>
      )}

      {/* Mobile Switch Meet & Tools Bottom Sheet */}
      <MobileBottomSheet
        isOpen={mobileToolsSheetOpen}
        onClose={() => setMobileToolsSheetOpen(false)}
        testId="mobile-meets-tools-sheet"
        title="Switch Meet & Tools"
        subtitle={
          selectedMeet
            ? `${selectedMeet.title} · ${formatMeetShortDate(selectedMeet.date)}`
            : 'Season Meets & Controls'
        }
      >
        <div className="space-y-4">
          {/* Meet View Switcher */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
              Meet Workspace
            </div>
            <div role="tablist" aria-label="Mobile Meet Screens" className="mr-segmented-control w-full">
              <button
                type="button"
                role="tab"
                data-testid="mobile-sheet-mode-planning"
                aria-selected={!isMeetDayScreen && !isReportScreen}
                onClick={() => {
                  onSelectSubView('CALENDAR');
                  setMobileToolsSheetOpen(false);
                }}
                className="mr-segmented-btn min-h-[44px]"
              >
                Meet Planning
              </button>
              <button
                type="button"
                role="tab"
                data-testid="mobile-sheet-mode-meetday"
                aria-selected={isMeetDayScreen}
                onClick={() => {
                  onSelectSubView('LIVE_MEET_DAY');
                  setMobileToolsSheetOpen(false);
                }}
                className="mr-segmented-btn min-h-[44px]"
              >
                Meet Day
              </button>
              <button
                type="button"
                role="tab"
                data-testid="mobile-sheet-mode-report"
                aria-selected={isReportScreen}
                onClick={() => {
                  onSelectSubView('REPORT');
                  setMobileToolsSheetOpen(false);
                }}
                className="mr-segmented-btn min-h-[44px]"
              >
                Meet Report
              </button>
            </div>
          </div>

          {/* Sport Mode Toggle */}
          {selectedMeet && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                Meet Discipline
              </div>
              {isXcOnlyTeam ? (
                <div className="min-h-[44px] px-3 rounded-xl bg-[var(--mr-wb-inset)]/60 flex items-center justify-between text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                  <span>Cross Country</span>
                  {selectedMeet.courseDistanceLabel && (
                    <span className="font-mono text-ap-muted dark:text-ap-muted-dark">
                      {selectedMeet.courseDistanceLabel}
                    </span>
                  )}
                </div>
              ) : (
                <div role="group" aria-label="Mobile meet sport mode" className="mr-segmented-control w-full">
                  <button
                    type="button"
                    aria-pressed={activeSportMode === 'TRACK_FIELD'}
                    onClick={() => void handleToggleSportMode('TRACK_FIELD')}
                    className="mr-segmented-btn min-h-[44px]"
                  >
                    Track &amp; Field
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeSportMode === 'CROSS_COUNTRY'}
                    onClick={() => void handleToggleSportMode('CROSS_COUNTRY')}
                    className="mr-segmented-btn min-h-[44px]"
                  >
                    Cross Country
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Coach Scope Control (unified under coachScopeControl) */}
          {coachScopeControl && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                Event Group Filter
              </div>
              <div className="w-full">{coachScopeControl}</div>
            </div>
          )}

          {/* Schedule & Add Meet Actions */}
          <div className="mr-mobile-divider-list border-t border-b border-[var(--mr-wb-hairline)]">
            <button
              type="button"
              onClick={() => {
                setMobileToolsSheetOpen(false);
                setOpenComposerSignal(0);
                setCalendarDrawerOpen(true);
              }}
              className="w-full min-h-[48px] px-1 py-2.5 flex items-center justify-between gap-3 text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Calendar className="w-4 h-4 ap-text-brand shrink-0" />
                <span>Calendar &amp; Schedule</span>
              </span>
              <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileToolsSheetOpen(false);
                setCalendarDrawerOpen(true);
                setOpenComposerSignal((n) => n + 1);
              }}
              className="w-full min-h-[48px] px-1 py-2.5 flex items-center justify-between gap-3 text-left text-xs font-semibold ap-text-brand cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Plus className="w-4 h-4 shrink-0" />
                <span>Add Meet</span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* Season Meets List */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
              Switch Meet ({seasonMeets.length})
            </div>
            {seasonMeets.length === 0 ? (
              <p className="text-xs text-ap-muted dark:text-ap-muted-dark py-2">
                No meets scheduled yet. Tap Add Meet above to create one.
              </p>
            ) : (
              <div className="mr-mobile-divider-list border-t border-b border-[var(--mr-wb-hairline)]">
                {seasonMeets.map((m) => {
                  const active = m.id === selectedMeet?.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedMeetId(m.id);
                        setMobileToolsSheetOpen(false);
                      }}
                      className={`w-full min-h-[48px] px-1.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        active ? 'bg-[var(--mr-wb-inset)]/55' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-ap-ink dark:text-ap-chalk truncate">
                          {m.title}
                        </div>
                        <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark truncate">
                          {formatMeetShortDate(m.date)}
                          {m.locationName ? ` · ${m.locationName}` : ''}
                        </div>
                      </div>
                      {active && <Check className="w-4 h-4 ap-text-brand shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </MobileBottomSheet>
    </div>
  );
};
