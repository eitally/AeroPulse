import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AthleteProfile,
  CoachComplexityTier,
  ConnectedAthleteRecord,
  DistanceUnit,
  MeetSeedingAuthority,
  TeamEventRecord,
  TeamEventRsvpCounts,
  TeamEventRsvpRecord,
  TeamSummaryWithRole,
} from '../../types';
import type { VdotPodRosterInput } from '../../physiology/scholasticEngine';
import type { SaveTeamEventInput } from '../../utils/teamEventsApi';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { WorkspaceErrorBoundary } from '../WorkspaceErrorBoundary';
import { Calendar, ExternalLink, Timer, Trophy, Users } from '../icons/PhosphorIcons';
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
  pickDefaultScheduledMeet,
} from '../../utils/meetDayScheduleHelpers';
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

const MeetDayHeatAndFlightModal = lazyWithRetry(
  () =>
    import('./MeetDayHeatAndFlightModal').then((m) => ({
      default: m.MeetDayHeatAndFlightModal,
    })),
  { chunkKey: 'MeetDayHeatAndFlightModal', restoreTab: 'coach' }
);

const ScholasticRelayAndTopTimesPanel = lazyWithRetry(
  () =>
    import('../track/ScholasticRelayAndTopTimesPanel').then((m) => ({
      default: m.ScholasticRelayAndTopTimesPanel,
    })),
  { chunkKey: 'ScholasticRelayAndTopTimesPanel', restoreTab: 'coach' }
);

export type MeetsPlanSubView = 'CALENDAR' | 'MEET_DAY' | 'RELAYS' | 'LIVE_MEET_DAY';
type PlanningDetailTab = 'ENTRIES' | 'RELAYS' | 'LOGISTICS';

export interface CoachMeetsAndPlanViewProps {
  subView: MeetsPlanSubView;
  onSelectSubView: (view: MeetsPlanSubView) => void;
  showRelayOptimizer: boolean;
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
  teamEvents?: TeamEventRecord[];
  teamEventRsvpCounts?: Record<string, TeamEventRsvpCounts>;
  teamEventRsvpsByEventId?: Record<string, TeamEventRsvpRecord[]>;
  nextMeetRsvpsByMemberId?: Record<string, TeamEventRsvpRecord>;
  isSavingTeamEvent?: boolean;
  onSaveTeamEvent?: (
    input: SaveTeamEventInput
  ) => Promise<{ photoReleaseOptOutNames?: string[]; event?: TeamEventRecord } | void>;
  onDeleteScheduleEvent?: (eventId: string) => Promise<void>;
}

export const CoachMeetsAndPlanView: React.FC<CoachMeetsAndPlanViewProps> = ({
  subView,
  onSelectSubView,
  showRelayOptimizer,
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
  teamEvents = [],
  teamEventRsvpCounts = {},
  teamEventRsvpsByEventId = {},
  nextMeetRsvpsByMemberId = {},
  isSavingTeamEvent = false,
  onSaveTeamEvent,
  onDeleteScheduleEvent,
}) => {
  const todayIso = getLocalDateIso();
  const teamScopeKey = activeTeam?.brand.teamId || 'local';

  // Top-level Meet screen mode: Planning (Blend 1) vs Meet Day (Blend 1 Queue + Blend 2 Timer)
  const isMeetDayScreen = subView === 'LIVE_MEET_DAY';
  const [planningDetailTab, setPlanningDetailTab] = useState<PlanningDetailTab>(() =>
    subView === 'RELAYS' ? 'RELAYS' : 'ENTRIES'
  );

  // Sync incoming external subView requests (e.g., from header "Meet Day" or Relays link)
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

  // Keep selectedMeetId anchored to a real scheduled meet whenever seasonMeets updates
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

  // Live entries snapshot shared between Meet Planning (Entries editor) and Meet Day (Order of Events + Timer)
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
    return {
      entries: buildDemoInitialMeetEntries(activeTeam, connectedAthletesOnly),
      partitionByDivision: true,
      meetDelayMinutes: selectedMeet.meetDelayMinutes || 0,
      seedingAuthority: 'EXTERNAL_MEET' as MeetSeedingAuthority,
    };
  }, [selectedMeet, entriesSnapshotsByMeet, activeTeam, connectedAthletesOnly]);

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

  const selectedMeetCounts = selectedMeet?.eventId
    ? teamEventRsvpCounts[selectedMeet.eventId]
    : undefined;

  return (
    <div data-testid="coach-meets-workspace" className="space-y-3.5">
      {/* Top 2-Screen Mode Switcher: Meet Planning (Blend 1) vs Meet Day (Blend 1 Queue + Blend 2 Timer) */}
      <div className="rounded-2xl liquid-glass px-3.5 py-2 flex flex-wrap items-center gap-3">
        <div
          role="tablist"
          aria-label="Meet Screens"
          className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-xl liquid-capsule-track text-xs font-bold"
        >
          <button
            type="button"
            role="tab"
            data-testid="meets-mode-planning"
            aria-selected={!isMeetDayScreen}
            onClick={() => onSelectSubView('CALENDAR')}
            className={`min-h-[42px] sm:min-h-[36px] px-3.5 py-1 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              !isMeetDayScreen ? 'ap-nav-volt-active' : 'text-ap-ink dark:text-ap-chalk'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Meet Planning</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="meets-mode-meetday"
            aria-selected={isMeetDayScreen}
            onClick={() => onSelectSubView('LIVE_MEET_DAY')}
            className={`min-h-[42px] sm:min-h-[36px] px-3.5 py-1 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              isMeetDayScreen ? 'ap-nav-volt-active' : 'text-ap-ink dark:text-ap-chalk'
            }`}
          >
            <Timer className="w-4 h-4" />
            <span>Meet Day</span>
          </button>
        </div>

        <span className="text-xs text-ap-muted dark:text-ap-muted-dark font-medium">
          {isMeetDayScreen
            ? 'Order of Events + Live Race Timer & Field Marks'
            : 'Meet-Only Calendar, Entries, Relays & Bus Logistics'}
        </span>
      </div>

      {/* SCREEN 2: MEET DAY (Calendar completely removed — Blend 1 Order of Events + Blend 2 Timer) */}
      {isMeetDayScreen ? (
        <WorkspaceErrorBoundary fallbackTitle="Meet Day Console" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-80 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4">
            <WorkspaceErrorBoundary fallbackTitle="Meet Calendar" restoreTab="coach">
              <Suspense
                fallback={
                  <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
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
                  onSaveMeetEvent={
                    onSaveTeamEvent ||
                    (async () => undefined)
                  }
                />
              </Suspense>
            </WorkspaceErrorBoundary>
          </div>

          <section className="lg:col-span-8 space-y-3 min-w-0">
            {!selectedMeet ? (
              <div
                data-testid="meet-planning-empty-state"
                className="rounded-2xl liquid-glass p-6 text-center space-y-2.5"
              >
                <Trophy className="w-8 h-8 text-ap-clay dark:text-ap-volt mx-auto" />
                <h2 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                  No Meets Scheduled Yet
                </h2>
                <p className="text-sm text-ap-muted dark:text-ap-muted-dark max-w-md mx-auto">
                  Use <strong>Schedule Meet</strong> on the left to add your next dual meet or
                  invitational. Once scheduled, you can manage entries, relays, bus times, and run
                  Meet Day timing here.
                </p>
              </div>
            ) : (
              <>
                {/* Blend 1 Compact Selected-Meet Header (Clustered — zero wide-monitor chasm) */}
                <div
                  data-testid="selected-meet-planning-header"
                  className="rounded-2xl liquid-glass p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk leading-snug">
                      {selectedMeet.title}
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-md font-mono text-xs font-extrabold bg-ap-clay/15 text-ap-clay dark:bg-ap-volt/20 dark:text-ap-volt">
                      {formatMeetShortDate(selectedMeet.date)}
                    </span>
                    {selectedMeet.locationName && (
                      <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                        · {selectedMeet.locationName}
                      </span>
                    )}
                    {selectedMeetCounts && (
                      <span className="px-2 py-0.5 rounded-md font-mono text-xs font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
                        {selectedMeetCounts.going} Going
                      </span>
                    )}
                    {selectedMeet.liveResultsUrl &&
                      /^https:\/\//i.test(selectedMeet.liveResultsUrl.trim()) && (
                        <a
                          href={selectedMeet.liveResultsUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-ap-pine/15 text-ap-pine dark:text-emerald-300 text-xs font-bold hover:underline"
                        >
                          <span>{selectedMeet.liveResultsLabel || 'Live Timing'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                  </div>

                  {/* Blend 1 Sub-Tabs (`Entries | Relays | Bus & Live Link`) + `Open Meet Day →` */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      role="tablist"
                      aria-label="Selected Meet Planning Sections"
                      className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-xl liquid-capsule-track text-xs font-bold"
                    >
                      <button
                        type="button"
                        role="tab"
                        data-testid="meets-subview-meetday"
                        aria-selected={planningDetailTab === 'ENTRIES'}
                        onClick={() => setPlanningDetailTab('ENTRIES')}
                        className={`min-h-[40px] sm:min-h-[34px] px-3 py-1 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          planningDetailTab === 'ENTRIES'
                            ? 'ap-nav-volt-active'
                            : 'text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        <Trophy className="w-3.5 h-3.5" />
                        <span>Entries &amp; Heats</span>
                      </button>

                      {showRelayOptimizer && (
                        <button
                          type="button"
                          role="tab"
                          data-testid="meets-subview-relays"
                          aria-selected={planningDetailTab === 'RELAYS'}
                          onClick={() => setPlanningDetailTab('RELAYS')}
                          className={`min-h-[40px] sm:min-h-[34px] px-3 py-1 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            planningDetailTab === 'RELAYS'
                              ? 'ap-nav-volt-active'
                              : 'text-ap-ink dark:text-ap-chalk'
                          }`}
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Relays</span>
                        </button>
                      )}

                      <button
                        type="button"
                        role="tab"
                        data-testid="meets-subview-logistics"
                        aria-selected={planningDetailTab === 'LOGISTICS'}
                        onClick={() => setPlanningDetailTab('LOGISTICS')}
                        className={`min-h-[40px] sm:min-h-[34px] px-3 py-1 rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          planningDetailTab === 'LOGISTICS'
                            ? 'ap-nav-volt-active'
                            : 'text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        <span>Bus &amp; Live Link</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      data-testid="open-meet-day-cta-btn"
                      onClick={() => onSelectSubView('LIVE_MEET_DAY')}
                      className="min-h-[40px] sm:min-h-[36px] px-3.5 py-1 rounded-xl bg-ap-pine text-white hover:brightness-110 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Timer className="w-3.5 h-3.5" />
                      <span>Open Meet Day →</span>
                    </button>
                  </div>
                </div>

                {planningDetailTab === 'ENTRIES' && (
                  <WorkspaceErrorBoundary fallbackTitle="Meet Entries & Heats" restoreTab="coach">
                    <Suspense
                      fallback={
                        <div className="h-80 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                          Loading Meet Entries &amp; Heats…
                        </div>
                      }
                    >
                      <MeetDayHeatAndFlightModal
                        isOpen={true}
                        inline={true}
                        hideBackButton={true}
                        anchoredMeet={{
                          id: selectedMeet.id,
                          meetTitle: selectedMeet.title,
                          meetDate: selectedMeet.date,
                          packetId: selectedMeet.packetId,
                          liveResultsUrl: selectedMeet.liveResultsUrl,
                          meetDelayMinutes: selectedMeet.meetDelayMinutes,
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
                        <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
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
                  <WorkspaceErrorBoundary fallbackTitle="Meet Logistics" restoreTab="coach">
                    <Suspense
                      fallback={
                        <div className="h-64 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                          Loading Bus &amp; Live Link…
                        </div>
                      }
                    >
                      <CoachMeetLogisticsPanel
                        meet={selectedMeet}
                        rsvps={selectedMeetRsvps}
                        memberships={activeTeam?.memberships || []}
                        photoOptOutAthleteNames={photoOptOutAthleteNames}
                        isSaving={isSavingTeamEvent}
                        onSaveMeetEvent={
                          onSaveTeamEvent ||
                          (async () => undefined)
                        }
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
