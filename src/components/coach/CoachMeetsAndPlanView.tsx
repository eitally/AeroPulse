import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AthleteProfile,
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  DistanceUnit,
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
import { WorkspaceErrorBoundary } from '../WorkspaceErrorBoundary';
import { ExternalLink, Trophy } from '../icons/PhosphorIcons';
import { getLocalDateIso } from '../../physiology/trainingProductivityEngine';
import {
  deserializePacketEntriesToMeetEntries,
  type MeetEntryRecord,
} from '../../physiology/meetDayOpsEngine';
import { loadLocalMeetDayPackets } from '../../utils/meetDayOpsApi';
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
import type { CoachDelegateTimingPreset } from '../stopwatch/CoachDelegateTimingModal';
import type {
  SavedStopwatchEntry,
  TracksideStopwatchLaunchPreset,
} from '../TracksideStopwatchView';
import type { StopwatchSaveResult } from '../../utils/stopwatchTeamSync';

const CoachMeetOnlyCalendarRail = lazyWithRetry(
  () =>
    import('./CoachMeetOnlyCalendarRail').then((m) => ({
      default: m.CoachMeetOnlyCalendarRail,
    })),
  { chunkKey: 'CoachMeetOnlyCalendarRail', restoreTab: 'coach' }
);

const CoachMeetLogisticsPanel = lazyWithRetry(
  () =>
    import('./CoachMeetLogisticsPanel').then((m) => ({
      default: m.CoachMeetLogisticsPanel,
    })),
  { chunkKey: 'CoachMeetLogisticsPanel', restoreTab: 'coach' }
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

const MeetDayHeatAndFlightModal = lazyWithRetry(
  () =>
    import('./MeetDayHeatAndFlightModal').then((m) => ({
      default: m.MeetDayHeatAndFlightModal,
    })),
  { chunkKey: 'MeetDayHeatAndFlightModal', restoreTab: 'coach' }
);

const MeetLineupMatrixPanel = lazyWithRetry(
  () =>
    import('./MeetLineupMatrixPanel').then((m) => ({
      default: m.MeetLineupMatrixPanel,
    })),
  { chunkKey: 'MeetLineupMatrixPanel', restoreTab: 'coach' }
);

const ScholasticRelayAndTopTimesPanel = lazyWithRetry(
  () =>
    import('../track/ScholasticRelayAndTopTimesPanel').then((m) => ({
      default: m.ScholasticRelayAndTopTimesPanel,
    })),
  { chunkKey: 'ScholasticRelayAndTopTimesPanel', restoreTab: 'coach' }
);

export type MeetsPlanSubView = 'CALENDAR' | 'MEET_DAY' | 'RELAYS' | 'LIVE_MEET_DAY' | 'REPORT';
type PlanningDetailTab = 'MATRIX' | 'ENTRIES' | 'RELAYS' | 'LOGISTICS';

const DOMAIN_FILTER_OPTIONS: ReadonlyArray<{ id: 'MY_SCOPE' | 'ALL' | CoachEventGroup; label: string }> = [
  { id: 'ALL', label: 'All Event Groups' },
  { id: 'DISTANCE', label: 'Distance' },
  { id: 'SPRINTS', label: 'Sprints' },
  { id: 'HURDLES', label: 'Hurdles' },
  { id: 'JUMPS', label: 'Jumps' },
  { id: 'POLE_VAULT', label: 'Pole Vault' },
  { id: 'THROWS', label: 'Throws' },
];

export interface CoachMeetsAndPlanViewProps {
  subView: MeetsPlanSubView;
  onSelectSubView: (view: MeetsPlanSubView) => void;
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
}

export const CoachMeetsAndPlanView: React.FC<CoachMeetsAndPlanViewProps> = ({
  subView,
  onSelectSubView,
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
}) => {
  const todayIso = getLocalDateIso();
  const teamScopeKey = activeTeam?.brand.teamId || 'local';

  const isMeetDayScreen = subView === 'LIVE_MEET_DAY';
  const isReportScreen = subView === 'REPORT';
  const [planningDetailTab, setPlanningDetailTab] = useState<PlanningDetailTab>(() =>
    subView === 'RELAYS' ? 'RELAYS' : 'ENTRIES'
  );

  // Coach Domain Scoping: defaults to coach's own assigned group(s) when scoped, hiding other groups behind dropdown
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
      setPlanningDetailTab('RELAYS');
    } else if (subView === 'MEET_DAY' || subView === 'CALENDAR') {
      setPlanningDetailTab('ENTRIES');
    }
  }, [subView]);

  const savedPackets = useMemo(() => {
    const serverPkts = activeTeam?.meetDayPackets || [];
    if (serverPkts.length > 0) return serverPkts;
    return loadLocalMeetDayPackets(teamScopeKey);
  }, [activeTeam?.meetDayPackets, teamScopeKey]);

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

  const selectedMeet = useMemo(
    () => seasonMeets.find((m) => m.id === selectedMeetId) || seasonMeets[0] || null,
    [seasonMeets, selectedMeetId]
  );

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

  const handleEntriesSnapshotChange = useCallback(
    (snapshot: {
      meetKey: string;
      entries: MeetEntryRecord[];
      partitionByDivision: boolean;
      meetDelayMinutes: number;
      seedingAuthority: MeetSeedingAuthority;
    }) => {
      setEntriesSnapshotsByMeet((prev) => ({
        ...prev,
        [snapshot.meetKey]: {
          entries: snapshot.entries,
          partitionByDivision: snapshot.partitionByDivision,
          meetDelayMinutes: snapshot.meetDelayMinutes,
          seedingAuthority: snapshot.seedingAuthority,
        },
      }));
    },
    []
  );

  const [headCoachOverrideByMeet, setHeadCoachOverrideByMeet] = useState<Record<string, boolean>>({});
  const [publishedNoticeByMeet, setPublishedNoticeByMeet] = useState<Record<string, string>>({});

  const previousMeet = useMemo(() => {
    if (!selectedMeet || seasonMeets.length < 2) return null;
    const sorted = [...seasonMeets].sort((a, b) => a.date.localeCompare(b.date));
    const idx = sorted.findIndex((m) => m.id === selectedMeet.id);
    if (idx > 0) return sorted[idx - 1];
    return sorted.find((m) => m.id !== selectedMeet.id) || null;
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
    // Auto-carryover eligible non-injured entries from previous meet when starting a new meet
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
    for (const r of selectedMeetRsvps) {
      map[r.membershipId] = r;
    }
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
        coachName: activeTeam?.brand.coachDisplayName || 'Coach',
        signedOffAt: new Date().toISOString(),
      };
    }
    await onSaveTeamEvent({
      ...(selectedMeet.eventId ? { eventId: selectedMeet.eventId } : {}),
      eventType: 'MEET',
      title: selectedMeet.title,
      date: selectedMeet.date,
      ...(selectedMeet.startTime ? { startTime: selectedMeet.startTime } : {}),
      ...(selectedMeet.locationName ? { locationName: selectedMeet.locationName } : {}),
      ...(selectedMeet.busMode ? { busMode: selectedMeet.busMode } : {}),
      ...(selectedMeet.busDepartureTime ? { busDepartureTime: selectedMeet.busDepartureTime } : {}),
      ...(selectedMeet.busReturnTime ? { busReturnTime: selectedMeet.busReturnTime } : {}),
      ...(selectedMeet.meetHostingMode ? { meetHostingMode: selectedMeet.meetHostingMode } : {}),
      ...(selectedMeet.liveResultsUrl ? { liveResultsUrl: selectedMeet.liveResultsUrl } : {}),
      ...(selectedMeet.liveResultsLabel ? { liveResultsLabel: selectedMeet.liveResultsLabel } : {}),
      ...(selectedMeet.curatedAlbumLinks?.length
        ? { curatedAlbumLinks: selectedMeet.curatedAlbumLinks }
        : {}),
      meetDelayMinutes: selectedMeet.meetDelayMinutes || 0,
      visibilityScope: selectedMeet.visibilityScope || 'PUBLIC_HUB',
      coachAreaSignOffs: current,
    });
  };

  const selectedMeetCounts = selectedMeet?.eventId
    ? teamEventRsvpCounts[selectedMeet.eventId]
    : undefined;

  const signOffCount = selectedMeet
    ? MEET_READINESS_AREAS.filter((a) => Boolean(selectedMeet.coachAreaSignOffs?.[a.id])).length
    : 0;
  const missingSignOffAreas = selectedMeet
    ? MEET_READINESS_AREAS.filter((a) => !selectedMeet.coachAreaSignOffs?.[a.id])
    : [];
  const allAreasSignedOff =
    Boolean(selectedMeet) && signOffCount === MEET_READINESS_AREAS.length;
  const hasHeadCoachOverride = Boolean(
    selectedMeet && headCoachOverrideByMeet[selectedMeet.id]
  );
  const canPublishMeetPlan = allAreasSignedOff || (isHeadCoachOrAdmin && hasHeadCoachOverride);

  return (
    <div data-testid="coach-meets-workspace" className="space-y-4">
      {/* Clean Editorial Underline Navigation Bar (Meet Planning | Meet Day | Meet Report) + Coach Domain Dropdown */}
      <div className="border-b border-ap-frame/15 dark:border-ap-edge-dark flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Meet Screens" className="flex flex-wrap items-center gap-6">
          <button
            type="button"
            role="tab"
            data-testid="meets-mode-planning"
            aria-selected={!isMeetDayScreen && !isReportScreen}
            onClick={() => onSelectSubView('CALENDAR')}
            className={`min-h-[42px] pb-2.5 pt-1 text-sm font-semibold border-b-2 -mb-px cursor-pointer transition-colors ${
              !isMeetDayScreen && !isReportScreen
                ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk font-bold'
                : 'border-transparent text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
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
            className={`min-h-[42px] pb-2.5 pt-1 text-sm font-semibold border-b-2 -mb-px cursor-pointer transition-colors ${
              isMeetDayScreen
                ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk font-bold'
                : 'border-transparent text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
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
            className={`min-h-[42px] pb-2.5 pt-1 text-sm font-semibold border-b-2 -mb-px cursor-pointer transition-colors ${
              isReportScreen
                ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk font-bold'
                : 'border-transparent text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
            }`}
          >
            Meet Report
          </button>
        </div>

        {/* Event Group Scope Dropdown (defaults to coach's own group; others stay tucked away) */}
        <div className="flex items-center gap-2 pb-1.5 text-xs">
          <label
            htmlFor="meets-event-group-scope"
            className="font-semibold text-ap-muted dark:text-ap-muted-dark"
          >
            Event Group:
          </label>
          <select
            id="meets-event-group-scope"
            data-testid="meets-event-group-scope-select"
            value={domainFilter}
            onChange={(e) =>
              setDomainFilter(e.target.value as 'MY_SCOPE' | 'ALL' | CoachEventGroup)
            }
            className="min-h-[34px] rounded-lg border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
          >
            {hasAssignedScope && (
              <option value="MY_SCOPE">
                My Area ({allowedEventGroups!.join(', ')})
              </option>
            )}
            {DOMAIN_FILTER_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SCREEN 3: PER-MEET RESULTS REPORT */}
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
        /* SCREEN 2: MEET DAY (Calendar removed — Ambient Pulse + Blend 1 Queue + Bespoke Track/Field Instruments) */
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
              onTeamsUpdated={onTeamsUpdated}
              onSaveStopwatchActivities={onSaveStopwatchActivities}
              onLaunchStopwatchPreset={onLaunchStopwatchPreset}
              onDelegateEventTimer={onDelegateEventTimer}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      ) : (
        /* SCREEN 1: MEET SCHEDULE & PLANNING (Blend 1 Left Calendar Rail + Right Meet Detail) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4">
            <WorkspaceErrorBoundary fallbackTitle="Meet Calendar" restoreTab="coach">
              <Suspense
                fallback={
                  <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                    Loading Meet Calendar…
                  </div>
                }
              >
                <CoachMeetOnlyCalendarRail
                  teamId={activeTeam?.brand.teamId}
                  isDemoMode={isDemoTeam}
                  todayIso={todayIso}
                  meets={seasonMeets}
                  selectedMeetId={selectedMeet?.id || null}
                  rsvpCountsByEventId={teamEventRsvpCounts}
                  photoOptOutAthleteNames={photoOptOutAthleteNames}
                  isSaving={isSavingTeamEvent}
                  onSelectMeet={setSelectedMeetId}
                  onSaveMeetEvent={onSaveTeamEvent || (async () => undefined)}
                />
              </Suspense>
            </WorkspaceErrorBoundary>
          </div>

          <section className="lg:col-span-8 space-y-4 min-w-0">
            {!selectedMeet ? (
              <div
                data-testid="meet-planning-empty-state"
                className="rounded-2xl liquid-glass p-6 text-center space-y-2.5"
              >
                <Trophy className="w-8 h-8 ap-text-brand mx-auto" />
                <h2 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                  No Meets Scheduled Yet
                </h2>
                <p className="text-sm text-ap-muted dark:text-ap-muted-dark max-w-md mx-auto">
                  Use <strong>Schedule Meet</strong> on the left to add your next dual meet or
                  invitational.
                </p>
              </div>
            ) : (
              <>
                {/* Editorial Selected-Meet Header (No duplicate Open Meet Day button!) */}
                <div
                  data-testid="selected-meet-planning-header"
                  className="rounded-2xl liquid-glass p-4 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk leading-snug">
                      {selectedMeet.title}
                    </h2>
                    <span className="px-2.5 py-0.5 rounded font-mono text-xs font-bold ap-card-inset text-ap-ink dark:text-ap-chalk">
                      {formatMeetShortDate(selectedMeet.date)}
                    </span>
                    {selectedMeet.locationName && (
                      <span className="text-xs text-ap-muted dark:text-ap-muted-dark">
                        · {selectedMeet.locationName}
                      </span>
                    )}
                    {selectedMeetCounts && (
                      <span className="text-xs font-mono font-semibold text-ap-muted dark:text-ap-muted-dark">
                        · {selectedMeetCounts.going} Going
                      </span>
                    )}
                    {selectedMeet.liveResultsUrl &&
                      /^https:\/\//i.test(selectedMeet.liveResultsUrl.trim()) && (
                        <a
                          href={selectedMeet.liveResultsUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold ap-text-brand hover:underline"
                        >
                          <span>{selectedMeet.liveResultsLabel || 'Live Timing'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                  </div>

                  {/* Strict Multi-Coach Area Readiness Sign-Off Gate + Head Coach Override */}
                  <div
                    data-testid="meet-coach-readiness-strip"
                    className="pt-2.5 border-t border-ap-frame/10 dark:border-ap-edge-dark space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold uppercase tracking-wider text-[11px] text-ap-muted dark:text-ap-muted-dark">
                          Required Coach Sign-Off:
                        </span>
                        <span
                          data-testid="meet-readiness-summary"
                          className={`font-bold ${
                            canPublishMeetPlan
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-ap-ink dark:text-ap-chalk'
                          }`}
                        >
                          {allAreasSignedOff
                            ? 'Meet Ready ✓ (All areas signed off)'
                            : hasHeadCoachOverride
                              ? `Head Coach Override Active (${signOffCount}/${MEET_READINESS_AREAS.length} signed)`
                              : `${signOffCount} of ${MEET_READINESS_AREAS.length} areas complete · Waiting on ${missingSignOffAreas
                                  .slice(0, 3)
                                  .map((a) => a.label)
                                  .join(', ')}${missingSignOffAreas.length > 3 ? ` +${missingSignOffAreas.length - 3}` : ''}`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!allAreasSignedOff && isHeadCoachOrAdmin && (
                          <button
                            type="button"
                            data-testid="meet-head-coach-override-btn"
                            aria-pressed={hasHeadCoachOverride}
                            onClick={() =>
                              setHeadCoachOverrideByMeet((prev) => ({
                                ...prev,
                                [selectedMeet.id]: !prev[selectedMeet.id],
                              }))
                            }
                            className={`min-h-[30px] px-2.5 rounded-lg text-2xs font-bold cursor-pointer ${
                              hasHeadCoachOverride
                                ? 'ap-status-caution border border-amber-500/40'
                                : 'ap-btn-secondary !min-h-[30px]'
                            }`}
                          >
                            {hasHeadCoachOverride
                              ? 'Override Active (Click to Lock)'
                              : 'Head Coach Override'}
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="meet-publish-plan-btn"
                          disabled={!canPublishMeetPlan}
                          title={
                            canPublishMeetPlan
                              ? 'Publish final meet lineup to athletes, families & Meet Day console'
                              : 'All event coaches (or Head Coach Override) must sign off before publishing'
                          }
                          onClick={() => {
                            if (!canPublishMeetPlan) return;
                            setPublishedNoticeByMeet((prev) => ({
                              ...prev,
                              [selectedMeet.id]: allAreasSignedOff
                                ? 'Meet plan published — all event areas signed off ✓'
                                : 'Meet plan published via Head Coach Override ✓',
                            }));
                          }}
                          className={`min-h-[30px] px-3 rounded-lg text-2xs font-bold transition-colors ${
                            canPublishMeetPlan
                              ? 'ap-btn-primary !min-h-[30px] cursor-pointer'
                              : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark opacity-60 cursor-not-allowed'
                          }`}
                        >
                          {canPublishMeetPlan ? 'Publish Meet Plan ✓' : 'Publish Locked'}
                        </button>
                      </div>
                    </div>

                    {publishedNoticeByMeet[selectedMeet.id] && (
                      <div
                        role="status"
                        data-testid="meet-publish-feedback"
                        className="rounded-lg ap-status-prime px-2.5 py-1 text-2xs font-semibold"
                      >
                        {publishedNoticeByMeet[selectedMeet.id]}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {MEET_READINESS_AREAS.map((area) => {
                        const signOffInfo = selectedMeet.coachAreaSignOffs?.[area.id];
                        const signed = Boolean(signOffInfo);
                        const canToggle = canCoachSignOffArea({
                          areaId: area.id,
                          myRole: activeTeam?.myRole || 'HEAD_COACH',
                          myEventGroups: allowedEventGroups,
                        });
                        return (
                          <button
                            key={area.id}
                            type="button"
                            disabled={!canToggle}
                            data-testid={`meet-readiness-area-${area.id.toLowerCase()}`}
                            aria-pressed={signed}
                            title={
                              !canToggle
                                ? `Only the ${area.label} coach or Head Coach can sign off ${area.label}`
                                : signed
                                  ? `Signed off by ${signOffInfo?.coachName || 'Coach'} — click to revoke`
                                  : `Mark ${area.label} entries & seeds complete`
                            }
                            onClick={() => void handleToggleAreaSignOff(area.id)}
                            className={`min-h-[32px] inline-flex items-center gap-1.5 text-xs font-semibold ${
                              !canToggle
                                ? 'opacity-55 cursor-not-allowed text-ap-muted dark:text-ap-muted-dark'
                                : signed
                                  ? 'text-ap-ink dark:text-ap-chalk cursor-pointer'
                                  : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded-[4px] inline-flex items-center justify-center text-[10px] font-black border ${
                                signed
                                  ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink border-transparent'
                                  : 'border-ap-frame/35 dark:border-white/30'
                              }`}
                            >
                              {signed ? '✓' : canToggle ? '' : '🔒'}
                            </span>
                            <span>{area.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Clean Underline Sub-Tabs (`Entries & Heats | Lineup Matrix | Relays | Transport & Live Link`) */}
                  <div
                    role="tablist"
                    aria-label="Selected Meet Planning Sections"
                    className="flex flex-wrap items-center gap-5 border-t border-ap-frame/10 dark:border-ap-edge-dark pt-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      data-testid="meets-subview-meetday"
                      aria-selected={planningDetailTab === 'ENTRIES'}
                      onClick={() => setPlanningDetailTab('ENTRIES')}
                      className={`min-h-[38px] pb-1.5 pt-1 text-xs font-semibold border-b-2 cursor-pointer transition-colors ${
                        planningDetailTab === 'ENTRIES'
                          ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk font-bold'
                          : 'border-transparent text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                      }`}
                    >
                      Entries &amp; Heats
                    </button>

                    <button
                      type="button"
                      role="tab"
                      data-testid="meets-subview-matrix"
                      aria-selected={planningDetailTab === 'MATRIX'}
                      onClick={() => setPlanningDetailTab('MATRIX')}
                      className={`min-h-[38px] pb-1.5 pt-1 text-xs font-semibold border-b-2 cursor-pointer transition-colors ${
                        planningDetailTab === 'MATRIX'
                          ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk font-bold'
                          : 'border-transparent text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                      }`}
                    >
                      Roster × Event Matrix
                    </button>

                    {showRelayOptimizer && (
                      <button
                        type="button"
                        role="tab"
                        data-testid="meets-subview-relays"
                        aria-selected={planningDetailTab === 'RELAYS'}
                        onClick={() => setPlanningDetailTab('RELAYS')}
                        className={`min-h-[38px] pb-1.5 pt-1 text-xs font-semibold border-b-2 cursor-pointer transition-colors ${
                          planningDetailTab === 'RELAYS'
                            ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk font-bold'
                            : 'border-transparent text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                        }`}
                      >
                        Relays
                      </button>
                    )}

                    <button
                      type="button"
                      role="tab"
                      data-testid="meets-subview-logistics"
                      aria-selected={planningDetailTab === 'LOGISTICS'}
                      onClick={() => setPlanningDetailTab('LOGISTICS')}
                      className={`min-h-[38px] pb-1.5 pt-1 text-xs font-semibold border-b-2 cursor-pointer transition-colors ${
                        planningDetailTab === 'LOGISTICS'
                          ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk font-bold'
                          : 'border-transparent text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                      }`}
                    >
                      Transport &amp; Live Link
                    </button>
                  </div>
                </div>

                {planningDetailTab === 'MATRIX' && (
                  <WorkspaceErrorBoundary fallbackTitle="Roster × Event Matrix" restoreTab="coach">
                    <Suspense
                      fallback={
                        <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                          Loading Roster × Event Matrix…
                        </div>
                      }
                    >
                      <MeetLineupMatrixPanel
                        meetTitle={selectedMeet.title}
                        activeTeam={activeTeam}
                        connectedAthletes={connectedAthletesOnly}
                        entries={activeMeetSnapshot.entries}
                        previousMeetTitle={previousMeet?.title}
                        previousMeetEntries={previousMeetEntries}
                        allowedEventGroups={effectiveMeetGroups}
                        meetRsvpsByMemberId={selectedMeetRsvpsByMemberId}
                        onEntriesChange={(nextEntries) => {
                          handleEntriesSnapshotChange({
                            meetKey: selectedMeet.id,
                            entries: nextEntries,
                            partitionByDivision: activeMeetSnapshot.partitionByDivision,
                            meetDelayMinutes: activeMeetSnapshot.meetDelayMinutes,
                            seedingAuthority: activeMeetSnapshot.seedingAuthority,
                          });
                        }}
                      />
                    </Suspense>
                  </WorkspaceErrorBoundary>
                )}

                {planningDetailTab === 'ENTRIES' && (
                  <WorkspaceErrorBoundary fallbackTitle="Meet Entries & Heats" restoreTab="coach">
                    <Suspense
                      fallback={
                        <div className="h-80 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                          Loading Meet Entries &amp; Heats…
                        </div>
                      }
                    >
                      <MeetDayHeatAndFlightModal
                        isOpen={true}
                        inline={true}
                        hideBackButton={true}
                        allowedEventGroups={effectiveMeetGroups}
                        anchoredMeet={{
                          id: selectedMeet.id,
                          meetTitle: selectedMeet.title,
                          meetDate: selectedMeet.date,
                          packetId: selectedMeet.packetId,
                          liveResultsUrl: selectedMeet.liveResultsUrl,
                          meetDelayMinutes: selectedMeet.meetDelayMinutes,
                          meetHostingMode: selectedMeet.meetHostingMode,
                        }}
                        onEntriesSnapshotChange={handleEntriesSnapshotChange}
                        onClose={() => onSelectSubView('CALENDAR')}
                        activeTeam={activeTeam}
                        myTeams={myTeams}
                        meetRsvpsByMemberId={selectedMeetRsvpsByMemberId}
                        connectedAthletes={connectedAthletesOnly}
                        onTeamsUpdated={onTeamsUpdated}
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
                      />
                    </Suspense>
                  </WorkspaceErrorBoundary>
                )}

                {planningDetailTab === 'RELAYS' && showRelayOptimizer && (
                  <WorkspaceErrorBoundary fallbackTitle="Relay & Top Times" restoreTab="coach">
                    <Suspense
                      fallback={
                        <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                          Loading Relay Optimizer &amp; Top Times…
                        </div>
                      }
                    >
                      <ScholasticRelayAndTopTimesPanel
                        candidates={relayCandidates.length > 0 ? relayCandidates : podRoster}
                        roster={connectedAthletesOnly.filter(
                          (a) => a.status === 'CONNECTED' && a.teamMemberStatus !== 'REVOKED'
                        )}
                        meetRsvpsByMemberId={selectedMeetRsvpsByMemberId}
                      />
                    </Suspense>
                  </WorkspaceErrorBoundary>
                )}

                {planningDetailTab === 'LOGISTICS' && (
                  <WorkspaceErrorBoundary fallbackTitle="Meet Transport & Logistics" restoreTab="coach">
                    <Suspense
                      fallback={
                        <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                          Loading Transport &amp; Live Link…
                        </div>
                      }
                    >
                      <CoachMeetLogisticsPanel
                        meet={selectedMeet}
                        todayIso={todayIso}
                        rsvps={selectedMeetRsvps}
                        memberships={activeTeam?.memberships || []}
                        photoOptOutAthleteNames={photoOptOutAthleteNames}
                        isSaving={isSavingTeamEvent}
                        onSaveMeetEvent={onSaveTeamEvent || (async () => undefined)}
                        onSubmitAthleteRsvp={onSubmitAthleteRsvp}
                        onDeleteMeetEvent={onDeleteScheduleEvent}
                      />
                    </Suspense>
                  </WorkspaceErrorBoundary>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
