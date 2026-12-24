import React, { Suspense, useMemo, useState } from 'react';
import {
  ALL_MEET_DAY_EVENTS,
  inferDivisionFromSquadGroup,
  validateNfhsFourEventLimits,
  type MeetEntryRecord,
  type MeetGenderDivision,
} from '../../../physiology/meetDayOpsEngine';
import type { VdotPodRosterInput } from '../../../physiology/scholasticEngine';
import type {
  CoachEventGroup,
  ConnectedAthleteRecord,
  TeamEventRsvpRecord,
  TeamMembershipRecord,
  TeamSummaryWithRole,
} from '../../../types';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
import {
  classifyEventCodeToArea,
  eventMatchesCoachGroups,
  type ScheduledMeetItem,
} from '../../../utils/meetDayScheduleHelpers';
import {
  XC_PRIMARY_EVENT_CODE,
  XC_RACE_DIVISIONS,
  getEventLabel,
  normalizeXcDivision,
  resolveAthleteEligibleEvents,
  type MeetSportMode,
  type XcRaceDivision,
} from '../../../utils/meetPlannerHelpers';
import { WorkspaceErrorBoundary } from '../../WorkspaceErrorBoundary';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Lock,
  Plus,
  Search,
  Users,
} from '../../icons/PhosphorIcons';

const ScholasticRelayAndTopTimesPanel = lazyWithRetry(
  () =>
    import('../../track/ScholasticRelayAndTopTimesPanel').then((m) => ({
      default: m.ScholasticRelayAndTopTimesPanel,
    })),
  { chunkKey: 'ScholasticRelayAndTopTimesPanel', restoreTab: 'coach' }
);

export type StepOneSubMode = 'BY_ATHLETE' | 'BY_EVENT' | 'RELAYS';

export interface MeetPlannerStepOneRosterProps {
  meet: ScheduledMeetItem;
  sportMode: MeetSportMode;
  entries: MeetEntryRecord[];
  onChangeEntries: (nextEntries: MeetEntryRecord[]) => void;
  activeTeam: TeamSummaryWithRole | null;
  connectedAthletes: ConnectedAthleteRecord[];
  podRoster: VdotPodRosterInput[];
  rsvpsByMemberId: Record<string, TeamEventRsvpRecord>;
  injuredMemberIds: Set<string>;
  allowedEventGroups?: CoachEventGroup[] | null;
  myAssignedCoachGroups?: CoachEventGroup[];
  canSubmitAreaIds: string[];
  onToggleAreaSignOff: (areaId: string) => void;
  previousMeetTitle?: string | null;
  previousMeetEntryCount: number;
  onCopyFromPreviousMeet: () => void;
  showRelayOptimizer: boolean;
  initialSubMode?: StepOneSubMode;
  onGoToStepTwo: () => void;
}

function resolveMemberGender(m: TeamMembershipRecord): MeetGenderDivision {
  if (m.genderDivision === 'F' || m.genderDivision === 'M' || m.genderDivision === 'NONBINARY') {
    return m.genderDivision;
  }
  if (/\b(?:girls?|women'?s?)\b/i.test(m.squadGroup || '')) return 'F';
  return 'M';
}

function buildEntryForAthleteEvent(params: {
  member: TeamMembershipRecord;
  eventCode: string;
  divisionOverride?: string;
}): MeetEntryRecord {
  const { member, eventCode, divisionOverride } = params;
  const spec = ALL_MEET_DAY_EVENTS.find((e) => e.code === eventCode);
  return {
    id: `me_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    athleteId: member.membershipId,
    athleteName: member.invitedName,
    genderDivision: resolveMemberGender(member),
    division: divisionOverride || inferDivisionFromSquadGroup(member.squadGroup),
    eventCode,
    seedMark: member.seedMarkOrFtp || 'NT',
    ...(spec?.category === 'RELAY' ? { relayTeamCode: 'A' } : {}),
  };
}

export const MeetPlannerStepOneRoster: React.FC<MeetPlannerStepOneRosterProps> = ({
  meet,
  sportMode,
  entries,
  onChangeEntries,
  activeTeam,
  connectedAthletes,
  podRoster,
  rsvpsByMemberId,
  injuredMemberIds,
  allowedEventGroups,
  myAssignedCoachGroups,
  canSubmitAreaIds,
  onToggleAreaSignOff,
  previousMeetTitle,
  previousMeetEntryCount,
  onCopyFromPreviousMeet,
  showRelayOptimizer,
  initialSubMode = 'BY_ATHLETE',
  onGoToStepTwo,
}) => {
  const [subMode, setSubMode] = useState<StepOneSubMode>(initialSubMode);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyRsvpGoing, setOnlyRsvpGoing] = useState(false);
  const [showAllStep1Athletes, setShowAllStep1Athletes] = useState(false);
  const [selectedEventCode, setSelectedEventCode] = useState<string>('1600m');
  const [exceptionPickerAthleteId, setExceptionPickerAthleteId] = useState<string | null>(null);
  const [exceptionEventSelect, setExceptionEventSelect] = useState<string>('400m');
  const [exceptionAthleteSelect, setExceptionAthleteSelect] = useState<string>('');

  const activeEntries = useMemo(() => entries.filter((e) => !e.scratched), [entries]);
  const enteredAthleteIds = useMemo(() => {
    const ids = new Set<string>();
    for (const e of activeEntries) ids.add(e.athleteId);
    return ids;
  }, [activeEntries]);

  const rosterAthletes = useMemo(() => {
    const raw = (activeTeam?.memberships || []).filter(
      (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
    );
    const filtered = raw.filter((m) => {
      if (allowedEventGroups && allowedEventGroups.length > 0) {
        const eligible = resolveAthleteEligibleEvents(m);
        const matchesGroup =
          (m.eventGroup && allowedEventGroups.includes(m.eventGroup)) ||
          eligible.some((code) => eventMatchesCoachGroups(code, allowedEventGroups));
        if (!matchesGroup) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (
          !m.invitedName.toLowerCase().includes(q) &&
          !(m.squadGroup || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (onlyRsvpGoing) {
        const rsvp = rsvpsByMemberId[m.membershipId];
        if (rsvp && rsvp.status !== 'GOING') return false;
      }
      return true;
    });

    // Sort: RSVP-conflicted entered athletes pinned #1, then Entered athletes, then RSVP Going, then healthy, then injured/Out at bottom
    return [...filtered].sort((a, b) => {
      const aEntered = enteredAthleteIds.has(a.membershipId);
      const bEntered = enteredAthleteIds.has(b.membershipId);
      const aRsvp = rsvpsByMemberId[a.membershipId]?.status;
      const bRsvp = rsvpsByMemberId[b.membershipId]?.status;
      const aConflict = aEntered && (aRsvp === 'OUT' || aRsvp === 'MEET_CONFLICT') ? 0 : 1;
      const bConflict = bEntered && (bRsvp === 'OUT' || bRsvp === 'MEET_CONFLICT') ? 0 : 1;
      if (aConflict !== bConflict) return aConflict - bConflict;
      const aEntRank = aEntered ? 0 : 1;
      const bEntRank = bEntered ? 0 : 1;
      if (aEntRank !== bEntRank) return aEntRank - bEntRank;
      const aInj = injuredMemberIds.has(a.membershipId) ? 1 : 0;
      const bInj = injuredMemberIds.has(b.membershipId) ? 1 : 0;
      if (aInj !== bInj) return aInj - bInj;
      const aOut = aRsvp === 'OUT' ? 1 : 0;
      const bOut = bRsvp === 'OUT' ? 1 : 0;
      if (aOut !== bOut) return aOut - bOut;
      const aGo = aRsvp === 'GOING' ? 0 : 1;
      const bGo = bRsvp === 'GOING' ? 0 : 1;
      if (aGo !== bGo) return aGo - bGo;
      return a.invitedName.localeCompare(b.invitedName);
    });
  }, [
    activeTeam?.memberships,
    allowedEventGroups,
    searchQuery,
    onlyRsvpGoing,
    rsvpsByMemberId,
    injuredMemberIds,
    enteredAthleteIds,
  ]);

  const STEP1_INITIAL_VISIBLE = 20;
  const visibleStep1Athletes = useMemo(() => {
    if (showAllStep1Athletes || searchQuery.trim().length > 0) return rosterAthletes;
    return rosterAthletes.slice(0, STEP1_INITIAL_VISIBLE);
  }, [rosterAthletes, showAllStep1Athletes, searchQuery]);

  const rsvpConflictEntries = useMemo(
    () =>
      activeEntries.filter((e) => {
        const st = rsvpsByMemberId[e.athleteId]?.status;
        return st === 'OUT' || st === 'MEET_CONFLICT';
      }),
    [activeEntries, rsvpsByMemberId]
  );
  const nfhsRows = useMemo(
    () => validateNfhsFourEventLimits(activeEntries),
    [activeEntries]
  );
  const violations = useMemo(() => nfhsRows.filter((r) => r.overLimit), [nfhsRows]);
  const alternateAdvisories = useMemo(
    () => nfhsRows.filter((r) => r.hasAlternateAdvisory),
    [nfhsRows]
  );

  const entriesByAthlete = useMemo(() => {
    const map = new Map<string, MeetEntryRecord[]>();
    for (const e of activeEntries) {
      const list = map.get(e.athleteId) || [];
      list.push(e);
      map.set(e.athleteId, list);
    }
    return map;
  }, [activeEntries]);

  const visibleEventsList = useMemo(() => {
    return ALL_MEET_DAY_EVENTS.filter((ev) =>
      eventMatchesCoachGroups(ev.code, allowedEventGroups)
    );
  }, [allowedEventGroups]);

  const entryCountByEvent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of activeEntries) {
      counts.set(e.eventCode, (counts.get(e.eventCode) || 0) + 1);
    }
    return counts;
  }, [activeEntries]);

  const toggleAthleteEvent = (member: TeamMembershipRecord, eventCode: string) => {
    const existing = entries.find(
      (e) => e.athleteId === member.membershipId && e.eventCode === eventCode && !e.scratched
    );
    if (existing) {
      // Always allow scratching an already-entered event even if the athlete was later marked injured
      onChangeEntries(entries.filter((e) => e.id !== existing.id));
      return;
    }
    if (injuredMemberIds.has(member.membershipId)) return;
    onChangeEntries([...entries, buildEntryForAthleteEvent({ member, eventCode })]);
  };

  const updateEntrySeed = (entryId: string, nextSeed: string) => {
    onChangeEntries(
      entries.map((e) => (e.id === entryId ? { ...e, seedMark: nextSeed } : e))
    );
  };

  // Cross Country: assign or move an athlete to Varsity / Junior Varsity / Frosh/Soph
  const assignXcDivision = (member: TeamMembershipRecord, targetDivision: XcRaceDivision | null) => {
    if (injuredMemberIds.has(member.membershipId) && targetDivision !== null) return;
    const withoutMember = entries.filter((e) => e.athleteId !== member.membershipId);
    if (!targetDivision) {
      onChangeEntries(withoutMember);
      return;
    }
    const existing = entries.find((e) => e.athleteId === member.membershipId);
    const nextEntry: MeetEntryRecord = existing
      ? {
          ...existing,
          eventCode: XC_PRIMARY_EVENT_CODE,
          division: targetDivision,
          scratched: false,
        }
      : buildEntryForAthleteEvent({
          member,
          eventCode: XC_PRIMARY_EVENT_CODE,
          divisionOverride: targetDivision,
        });
    onChangeEntries([...withoutMember, nextEntry]);
  };

  // Primary area for assistant coach submission button (shown when coach owns 1+ scoped areas)
  const submitAreaTarget = useMemo(() => {
    if (sportMode === 'CROSS_COUNTRY') {
      return canSubmitAreaIds.includes('DISTANCE') ? { id: 'DISTANCE', label: 'Cross Country' } : null;
    }
    if (myAssignedCoachGroups && myAssignedCoachGroups.length > 0) {
      const firstId = myAssignedCoachGroups[0];
      if (canSubmitAreaIds.includes(firstId)) {
        return { id: firstId, label: firstId.replace(/_/g, ' ') };
      }
    }
    return null;
  }, [sportMode, myAssignedCoachGroups, canSubmitAreaIds]);

  const isSubmitAreaSigned = submitAreaTarget
    ? Boolean(meet.coachAreaSignOffs?.[submitAreaTarget.id])
    : false;

  const relayCandidates = useMemo(() => {
    const out: VdotPodRosterInput[] = [];
    for (const p of podRoster) {
      if (injuredMemberIds.has(p.id)) continue;
      out.push(p);
    }
    return out;
  }, [podRoster, injuredMemberIds]);

  return (
    <div data-testid="meet-planner-step1" className="space-y-1.5 md:space-y-4 pb-20 md:pb-0">
      {/* Step 1 Action & Compliance Bar (Directly on Open Canvas — Zero Extra Wrapper Box) */}
      <div className="px-0.5 md:px-1 flex flex-wrap items-center justify-between gap-1.5 md:gap-3">
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {sportMode === 'TRACK_FIELD' ? (
            <div
              role="tablist"
              aria-label="Step 1 Assignment Mode"
              className="mr-segmented-control w-full sm:w-auto"
            >
              <button
                type="button"
                role="tab"
                data-testid="step1-view-athlete"
                aria-selected={subMode === 'BY_ATHLETE'}
                onClick={() => setSubMode('BY_ATHLETE')}
                className="mr-segmented-btn min-h-[44px] sm:min-h-[34px] px-3 sm:px-3.5 cursor-pointer"
              >
                By Athlete
              </button>
              <button
                type="button"
                role="tab"
                data-testid="step1-view-event"
                aria-selected={subMode === 'BY_EVENT'}
                onClick={() => setSubMode('BY_EVENT')}
                className="mr-segmented-btn min-h-[44px] sm:min-h-[34px] px-3 sm:px-3.5 cursor-pointer"
              >
                By Event
              </button>
              {showRelayOptimizer && (
                <button
                  type="button"
                  role="tab"
                  data-testid="meets-subview-relays"
                  aria-selected={subMode === 'RELAYS'}
                  onClick={() => setSubMode('RELAYS')}
                  className="mr-segmented-btn min-h-[44px] sm:min-h-[34px] px-3 sm:px-3.5 cursor-pointer"
                >
                  Relays
                </button>
              )}
            </div>
          ) : (
            <span className="px-3 py-1 rounded-full bg-[#1E4D36] text-[#F6F3EC] font-mono text-2xs font-bold uppercase tracking-wider">
              Cross Country · Varsity Top 7 / JV / Frosh
            </span>
          )}

          {previousMeetEntryCount > 0 && (
            <button
              type="button"
              data-testid="step1-copy-last-meet-btn"
              onClick={onCopyFromPreviousMeet}
              className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3 sm:px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              title={`Copy active healthy entries from ${previousMeetTitle || 'previous meet'}`}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy from Last Meet</span>
            </button>
          )}
        </div>

        <div className="contents md:flex md:flex-wrap md:items-center md:gap-2">
          {submitAreaTarget && (
            <button
              type="button"
              data-testid="step1-submit-area-btn"
              aria-pressed={isSubmitAreaSigned}
              onClick={() => onToggleAreaSignOff(submitAreaTarget.id)}
              className={`rounded-full min-h-[44px] sm:min-h-[36px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                isSubmitAreaSigned ? 'ap-status-prime' : 'ap-btn-secondary'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {isSubmitAreaSigned
                  ? `${submitAreaTarget.label} Submitted ✓`
                  : `Submit ${submitAreaTarget.label} to Head Coach`}
              </span>
            </button>
          )}

          <button
            type="button"
            data-testid="step1-next-heats-btn"
            onClick={onGoToStepTwo}
            className="ap-btn-primary fixed bottom-[64px] inset-x-3 z-30 shadow-lg md:static md:inset-x-auto md:bottom-auto md:z-auto md:shadow-none min-h-[44px] sm:min-h-[36px] px-4 rounded-full text-sm md:text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span>{sportMode === 'CROSS_COUNTRY' ? 'Next: Race Sheets' : 'Next: Heats & Lanes'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* RSVP Conflict Auto-Scratch Banner (compact 1-line inline strip on mobile) */}
      {rsvpConflictEntries.length > 0 && (
        <div
          data-testid="meet-rsvp-conflict-banner"
          className="border-t border-b border-[var(--mr-wb-hairline)] md:border-0 md:rounded-xl md:ap-status-caution px-1 py-0 md:py-2.5 md:px-3.5 flex items-center justify-between gap-2 text-xs"
        >
          <span className="min-w-0 truncate font-semibold text-[#9E2E1A] dark:text-[#FCA5A5] md:text-inherit">
            <span className="md:hidden">
              {rsvpConflictEntries.length} conflict ·{' '}
              {Array.from(new Set(rsvpConflictEntries.map((e) => e.athleteName))).join(', ')}
            </span>
            <span className="hidden md:inline">
              RSVP Conflict ({rsvpConflictEntries.length} entr{rsvpConflictEntries.length === 1 ? 'y' : 'ies'}):{' '}
              {Array.from(new Set(rsvpConflictEntries.map((e) => e.athleteName))).join(', ')} marked Out/Conflict.
            </span>
          </span>
          <button
            type="button"
            data-testid="meet-scratch-conflict-btn"
            onClick={() => {
              const conflictIds = new Set(rsvpConflictEntries.map((e) => e.id));
              onChangeEntries(
                entries.map((e) => (conflictIds.has(e.id) ? { ...e, scratched: true } : e))
              );
            }}
            className="shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[36px] px-3 sm:px-3.5 py-1 rounded-full border border-[var(--mr-wb-hairline-strong)] bg-transparent text-[#9E2E1A] dark:text-[#FCA5A5] hover:bg-[var(--mr-wb-inset)] md:border-transparent md:bg-[#121413] md:hover:bg-[#232725] md:text-[#F6F3EC] md:dark:bg-[#D8FF2A] md:dark:hover:bg-[#c5ec1f] md:dark:text-[#121413] font-mono text-2xs font-bold cursor-pointer transition-colors"
          >
            <span className="md:hidden">Scratch</span>
            <span className="hidden md:inline">Scratch Conflicted</span>
          </button>
        </div>
      )}

      {/* NFHS 4-Event Live Check (Track & Field) */}
      {sportMode === 'TRACK_FIELD' && (violations.length > 0 || alternateAdvisories.length > 0) && (
        <div data-testid="nfhs-event-limit-panel" className="space-y-1.5 text-xs">
          {violations.length > 0 && (
            <div
              data-testid="nfhs-over-limit-alert"
              className="rounded-xl ap-status-strained px-3.5 py-2.5 flex items-center gap-2 font-bold"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                NFHS 4-Event Limit Exceeded:{' '}
                {violations.map((v) => `${v.athleteName} (${v.eventCount}: ${v.events.join(', ')})`).join(' · ')}
              </span>
            </div>
          )}
          {alternateAdvisories.length > 0 && (
            <div className="rounded-xl ap-status-caution px-3.5 py-2 flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Alternate Advisory:{' '}
                {alternateAdvisories.map((a) => `${a.athleteName} (${a.eventCount} active + ${a.alternateCount} alt)`).join(' · ')}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Search & RSVP Filter Strip (compact single row on mobile, hidden on Relays optimizer tab) */}
      {subMode !== 'RELAYS' && (
        <div className="flex items-center justify-between gap-2 sm:flex-wrap sm:gap-2.5">
          <div className="relative flex-1 min-w-0 sm:max-w-md">
            <Search className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="meet-entries-search-input"
              aria-label="Filter athletes"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search athlete or squad..."
              className="w-full min-h-[44px] sm:min-h-[40px] rounded-xl bg-[var(--mr-surface-elevated)] shadow-xs pl-8.5 pr-3 text-xs text-ap-ink dark:text-ap-chalk focus:outline-none focus:ring-2 focus:ring-[var(--ap-school-accent)]/30"
            />
          </div>
          <div className="flex items-center gap-2 sm:gap-3 text-xs shrink-0">
            <label className="min-h-[44px] sm:min-h-0 px-1 inline-flex items-center gap-1.5 font-semibold text-ap-ink dark:text-ap-chalk whitespace-nowrap cursor-pointer">
              <input
                type="checkbox"
                checked={onlyRsvpGoing}
                onChange={(e) => setOnlyRsvpGoing(e.target.checked)}
                className="accent-[#B83A24]"
              />
              <span className="md:hidden">Going only</span>
              <span className="hidden md:inline">RSVP Going only</span>
            </label>
            <span className="hidden sm:inline font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark tabular-nums">
              {activeEntries.length} active entr{activeEntries.length === 1 ? 'y' : 'ies'}
            </span>
          </div>
        </div>
      )}

      {/* CROSS COUNTRY MODE: Varsity Top 7 | Junior Varsity | Frosh/Soph */}
      {sportMode === 'CROSS_COUNTRY' ? (
        <div data-testid="xc-race-buckets-board" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            {XC_RACE_DIVISIONS.map((division) => {
              const divEntries = activeEntries.filter(
                (e) => normalizeXcDivision(e.division) === division
              );
              const isVarsityOver7 = division === 'Varsity' && divEntries.length > 7;
              return (
                <div
                  key={division}
                  data-testid={`xc-bucket-${division.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  className="rounded-xl liquid-glass p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-ap-frame/15 dark:border-white/10">
                    <div>
                      <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                        {division === 'Varsity' ? 'Varsity (Top 7)' : division}
                      </h3>
                      <p className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        {divEntries.length} runner{divEntries.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    {isVarsityOver7 && (
                      <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-caution">
                        {divEntries.length}/7 MAX
                      </span>
                    )}
                  </div>

                  {divEntries.length === 0 ? (
                    <div className="rounded-lg ap-card-inset p-4 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
                      No runners assigned to {division} yet. Pick from available roster below.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {divEntries.map((entry, idx) => {
                        const member = rosterAthletes.find((m) => m.membershipId === entry.athleteId);
                        const isInjured = injuredMemberIds.has(entry.athleteId);
                        return (
                          <div
                            key={entry.id}
                            className="rounded-xl bg-[var(--mr-wb-surface)] p-2.5 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark w-5">
                                  #{idx + 1}
                                </span>
                                <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                                  {entry.athleteName}
                                </span>
                              </div>
                              <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark tabular-nums shrink-0">
                                {entry.seedMark || 'NT'}
                              </span>
                            </div>
                            {isInjured && (
                              <div className="text-2xs font-bold text-rose-700 dark:text-rose-300">
                                Medical Lock — Scratch before meet
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-1">
                              {member &&
                                XC_RACE_DIVISIONS.filter((d) => d !== division).map((otherDiv) => (
                                  <button
                                    key={otherDiv}
                                    type="button"
                                    onClick={() => assignXcDivision(member, otherDiv)}
                                    className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[30px] px-3 text-2xs font-semibold cursor-pointer"
                                  >
                                    {otherDiv === 'Junior Varsity' ? 'Move to JV' : `Move to ${otherDiv}`}
                                  </button>
                                ))}
                              {member && (
                                <button
                                  type="button"
                                  onClick={() => assignXcDivision(member, null)}
                                  className="mr-action-quiet rounded-full ml-auto min-h-[44px] sm:min-h-[30px] text-2xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Unassigned Roster Pool for XC */}
          <div className="rounded-xl liquid-glass p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 ap-text-brand" />
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-ap-ink dark:text-ap-chalk">
                  Unassigned Roster ({rosterAthletes.filter((m) => !entriesByAthlete.has(m.membershipId)).length})
                </h3>
              </div>
              <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                1-tap to place into Varsity, JV, or Frosh/Soph
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
              {rosterAthletes
                .filter((m) => !entriesByAthlete.has(m.membershipId))
                .map((member) => {
                  const injured = injuredMemberIds.has(member.membershipId);
                  const rsvp = rsvpsByMemberId[member.membershipId];
                  return (
                    <div
                      key={member.membershipId}
                      className={`rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs ${
                        injured
                          ? 'ap-status-strained opacity-75'
                          : 'bg-[var(--mr-wb-surface)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                          {member.invitedName}
                        </div>
                        <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                          {member.squadGroup}
                          {rsvp ? ` · ${rsvp.status}` : ''}
                        </div>
                      </div>
                      {injured ? (
                        <span className="px-2.5 py-0.5 rounded-full font-mono text-2xs font-bold ap-status-strained inline-flex items-center gap-1 shrink-0">
                          <Lock className="w-3 h-3" /> Injured
                        </span>
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => assignXcDivision(member, 'Varsity')}
                            className="min-h-[44px] sm:min-h-[32px] px-3 rounded-full bg-[#1E4D36] text-[#F6F3EC] font-mono text-2xs font-bold cursor-pointer"
                          >
                            + Var
                          </button>
                          <button
                            type="button"
                            onClick={() => assignXcDivision(member, 'Junior Varsity')}
                            className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[32px] px-3 font-mono text-2xs font-bold cursor-pointer"
                          >
                            + JV
                          </button>
                          <button
                            type="button"
                            onClick={() => assignXcDivision(member, 'Frosh/Soph')}
                            className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[32px] px-3 font-mono text-2xs font-bold cursor-pointer"
                          >
                            + F/S
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      ) : subMode === 'RELAYS' && showRelayOptimizer ? (
        /* TRACK & FIELD RELAY OPTIMIZER SUB-MODE */
        <WorkspaceErrorBoundary fallbackTitle="Relay & Top Times" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-64 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                Loading Relay Optimizer &amp; Top Times…
              </div>
            }
          >
            <ScholasticRelayAndTopTimesPanel
              candidates={relayCandidates.length > 0 ? relayCandidates : podRoster}
              roster={connectedAthletes.filter(
                (a) => a.status === 'CONNECTED' && a.teamMemberStatus !== 'REVOKED'
              )}
              meetRsvpsByMemberId={rsvpsByMemberId}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      ) : subMode === 'BY_ATHLETE' ? (
        /* TRACK & FIELD: BY ATHLETE QUICK-ASSIGN GRID */
        <div
          data-testid="step1-by-athlete-grid"
          className="mr-open-surface divide-y divide-black/[0.05] dark:divide-white/[0.06]"
        >
          {visibleStep1Athletes.length === 0 ? (
            <div className="p-8 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
              No athletes match your current filter. Clear search or switch Event Group to All.
            </div>
          ) : (
            visibleStep1Athletes.map((member) => {
              const injured = injuredMemberIds.has(member.membershipId);
              const rsvp = rsvpsByMemberId[member.membershipId];
              const athleteEntries = entriesByAthlete.get(member.membershipId) || [];
              const enteredCodes = new Set(athleteEntries.map((e) => e.eventCode));
              const profileEvents = resolveAthleteEligibleEvents(member);
              // Always show profile events + any exception events already entered
              const displayEvents = Array.from(
                new Set([...profileEvents, ...athleteEntries.map((e) => e.eventCode)])
              ).filter((code) => eventMatchesCoachGroups(code, allowedEventGroups));
              const count = athleteEntries.length;
              const isOverLimit = count > 4;

              return (
                <div
                  key={member.membershipId}
                  data-testid={`step1-athlete-row-${member.membershipId}`}
                  className={`px-1 py-1.5 md:p-3.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-2 gap-y-1 md:gap-3 ${
                    injured ? 'bg-rose-50/45 dark:bg-rose-950/15' : ''
                  }`}
                >
                  <div className="order-1 min-w-0 flex-1 lg:flex-none lg:w-64 shrink-0 space-y-0 leading-tight">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                        {member.invitedName}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-2xs font-bold tabular-nums ${
                          isOverLimit
                            ? 'ap-status-strained'
                            : count > 0
                              ? 'ap-status-prime'
                              : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        {count}/4
                      </span>
                      {injured && (
                        <span className="px-1.5 py-0.5 rounded font-mono text-2xs font-bold ap-status-strained inline-flex items-center gap-1">
                          <Lock className="w-3 h-3" /> Injured
                        </span>
                      )}
                      {!injured && rsvp?.status === 'OUT' && (
                        <span className="px-1.5 py-0.5 rounded font-mono text-2xs font-bold ap-status-caution">
                          RSVP Out
                        </span>
                      )}
                      {!injured && rsvp?.status === 'GOING' && (
                        <span className="px-1.5 py-0.5 rounded font-mono text-2xs font-bold text-[#1E4D36] dark:text-[#86EFAC]">
                          Going
                        </span>
                      )}
                    </div>
                    <div className="text-2xs text-ap-muted dark:text-ap-muted-dark truncate">
                      {member.squadGroup}
                      {member.seedMarkOrFtp ? ` · ${member.seedMarkOrFtp}` : ''}
                    </div>
                  </div>

                  {/* + Exception inline beside athlete name on mobile (order-2), trailing on md+ (order-3) */}
                  {!injured && (
                    <div className="order-2 md:order-3 shrink-0 flex items-center">
                      {exceptionPickerAthleteId === member.membershipId ? (
                        <div className="inline-flex items-center gap-1">
                          <select
                            aria-label={`Add exception event for ${member.invitedName}`}
                            value={exceptionEventSelect}
                            onChange={(e) => setExceptionEventSelect(e.target.value)}
                            className="min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-2xs font-bold"
                          >
                            {visibleEventsList
                              .filter((ev) => !enteredCodes.has(ev.code))
                              .map((ev) => (
                                <option key={ev.code} value={ev.code}>
                                  {ev.label}
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              toggleAthleteEvent(member, exceptionEventSelect);
                              setExceptionPickerAthleteId(null);
                            }}
                            className="ap-btn-primary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3 text-2xs font-bold cursor-pointer"
                          >
                            Add
                          </button>
                          <button
                            type="button"
                            onClick={() => setExceptionPickerAthleteId(null)}
                            className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[34px] text-2xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          data-testid={`step1-add-exception-${member.membershipId}`}
                          onClick={() => {
                            const firstUnused = visibleEventsList.find(
                              (ev) => !enteredCodes.has(ev.code)
                            );
                            if (firstUnused) setExceptionEventSelect(firstUnused.code);
                            setExceptionPickerAthleteId(member.membershipId);
                          }}
                          className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-0 px-2.5 sm:px-3 py-1 text-2xs font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Plus className="w-3 h-3 shrink-0" />
                          <span className="md:hidden">Event</span>
                          <span className="hidden md:inline">Exception</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* 1-Click Eligible Event Chips */}
                  <div className="order-3 md:order-2 w-full md:w-auto md:flex-1 flex flex-wrap items-center gap-1 md:gap-1.5">
                    {displayEvents.map((code) => {
                      const isEntered = enteredCodes.has(code);
                      const isException = !profileEvents.includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          disabled={injured && !isEntered}
                          data-testid={`step1-chip-${member.membershipId}-${code.toLowerCase()}`}
                          aria-pressed={isEntered}
                          title={
                            injured && isEntered
                              ? `Click to scratch injured athlete from ${code}`
                              : undefined
                          }
                          onClick={() => toggleAthleteEvent(member, code)}
                          className={`min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-0 px-2.5 sm:px-3 py-1 rounded-full font-mono text-2xs font-bold transition-colors ${
                            injured && !isEntered
                              ? 'opacity-45 cursor-not-allowed bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                              : injured && isEntered
                                ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413] cursor-pointer'
                                : isEntered
                                  ? 'bg-[#B83A24] text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413] cursor-pointer'
                                  : 'ap-btn-secondary cursor-pointer'
                          }`}
                        >
                          {injured && isEntered ? '✕ ' : isEntered ? '✓ ' : ''}
                          {code}
                          {isException ? ' *' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
          {!searchQuery.trim() && rosterAthletes.length > STEP1_INITIAL_VISIBLE && (
            <div className="p-3 flex items-center justify-between gap-2 bg-[#F6F3EC]/60 dark:bg-ap-carbon/60">
              <span className="font-mono text-2xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
                Showing {visibleStep1Athletes.length} of {rosterAthletes.length} athletes (conflicts &amp; entered pinned first)
              </span>
              <button
                type="button"
                data-testid="step1-show-all-athletes-btn"
                onClick={() => setShowAllStep1Athletes((prev) => !prev)}
                className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[36px] px-3.5 py-1 text-xs font-semibold cursor-pointer"
              >
                {showAllStep1Athletes
                  ? `Show first ${STEP1_INITIAL_VISIBLE}`
                  : `Show all ${rosterAthletes.length} athletes`}
              </button>
            </div>
          )}
        </div>
      ) : (
        /* TRACK & FIELD: BY EVENT VIEW (Profile-Eligible Auto-List + Exception Picker) */
        <div
          data-testid="step1-by-event-board"
          className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
        >
          {/* Left Event List */}
          <div className="lg:col-span-4 rounded-xl liquid-glass p-2.5 max-h-[540px] overflow-y-auto space-y-1">
            {visibleEventsList.map((ev) => {
              const count = entryCountByEvent.get(ev.code) || 0;
              const active = selectedEventCode === ev.code;
              return (
                <button
                  key={ev.code}
                  type="button"
                  data-testid={`step1-event-pill-${ev.code.toLowerCase()}`}
                  onClick={() => setSelectedEventCode(ev.code)}
                  className={`w-full min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-full flex items-center justify-between gap-2 text-xs font-bold cursor-pointer transition-colors ${
                    active
                      ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413]'
                      : 'hover:bg-ap-inset/70 dark:hover:bg-white/[0.04] text-ap-ink dark:text-ap-chalk'
                  }`}
                >
                  <span>{ev.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-mono text-2xs tabular-nums ${
                      active
                        ? 'bg-white/15 dark:bg-black/15'
                        : count > 0
                          ? 'ap-status-prime'
                          : 'text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Eligible Athletes for Selected Event */}
          <div className="lg:col-span-8 rounded-xl liquid-glass p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-ap-frame/15 dark:border-white/10">
              <div>
                <h3 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                  {getEventLabel(selectedEventCode)}
                </h3>
                <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                  Showing athletes mapped to {selectedEventCode} in their profile ({classifyEventCodeToArea(selectedEventCode)}).
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-md font-mono text-2xs font-bold ap-status-info">
                {entryCountByEvent.get(selectedEventCode) || 0} Entered
              </span>
            </div>

            {(() => {
              const eligibleForEvent = rosterAthletes.filter(
                (m) =>
                  resolveAthleteEligibleEvents(m).includes(selectedEventCode) ||
                  activeEntries.some(
                    (e) => e.athleteId === m.membershipId && e.eventCode === selectedEventCode
                  )
              );
              const otherAthletes = rosterAthletes.filter(
                (m) =>
                  !injuredMemberIds.has(m.membershipId) &&
                  !eligibleForEvent.some((em) => em.membershipId === m.membershipId)
              );

              return (
                <>
                  <div className="divide-y divide-ap-frame/10 dark:divide-white/10">
                    {eligibleForEvent.length === 0 ? (
                      <div className="py-4 text-xs text-ap-muted dark:text-ap-muted-dark">
                        No athletes have {selectedEventCode} mapped on their profile yet. Add an exception below or assign it in their Roster profile.
                      </div>
                    ) : (
                      eligibleForEvent.map((member) => {
                        const injured = injuredMemberIds.has(member.membershipId);
                        const existingEntry = activeEntries.find(
                          (e) =>
                            e.athleteId === member.membershipId &&
                            e.eventCode === selectedEventCode
                        );
                        const isEntered = Boolean(existingEntry);
                        const totalCount = (entriesByAthlete.get(member.membershipId) || []).length;

                        return (
                          <div
                            key={member.membershipId}
                            className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <label className="inline-flex items-center gap-2.5 cursor-pointer min-w-0 flex-1">
                              <input
                                type="checkbox"
                                disabled={injured && !isEntered}
                                checked={isEntered}
                                onChange={() => toggleAthleteEvent(member, selectedEventCode)}
                                className="w-4 h-4 accent-[#B83A24]"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                                  {member.invitedName}{' '}
                                  <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                                    ({totalCount}/4)
                                  </span>
                                </div>
                                <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                                  {member.squadGroup}
                                  {injured ? ' · Injured (Locked)' : ''}
                                </div>
                              </div>
                            </label>

                            {isEntered && existingEntry && (
                              <input
                                type="text"
                                aria-label={`Seed mark for ${member.invitedName} ${selectedEventCode}`}
                                value={existingEntry.seedMark || ''}
                                onChange={(e) => updateEntrySeed(existingEntry.id, e.target.value)}
                                placeholder="Seed (e.g. 4:32.1)"
                                className="w-28 min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-2xs"
                              />
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {otherAthletes.length > 0 && (
                    <div className="pt-3 border-t border-[var(--mr-wb-hairline)] flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-2xs font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                        Add Exception Athlete:
                      </span>
                      <select
                        aria-label={`Add exception athlete to ${selectedEventCode}`}
                        value={exceptionAthleteSelect}
                        onChange={(e) => setExceptionAthleteSelect(e.target.value)}
                        className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-semibold"
                      >
                        <option value="">Choose athlete from another group…</option>
                        {otherAthletes.map((m) => (
                          <option key={m.membershipId} value={m.membershipId}>
                            {m.invitedName} ({m.squadGroup})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!exceptionAthleteSelect}
                        onClick={() => {
                          const target = otherAthletes.find(
                            (m) => m.membershipId === exceptionAthleteSelect
                          );
                          if (target) {
                            toggleAthleteEvent(target, selectedEventCode);
                            setExceptionAthleteSelect('');
                          }
                        }}
                        className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold disabled:opacity-45 cursor-pointer"
                      >
                        + Enter Exception
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
