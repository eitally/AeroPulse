import type {
  CoachEventGroup,
  ConnectedAthleteRecord,
  TeamInjuryCaseRecord,
  TeamMemberRole,
  TeamMembershipRecord,
  TeamSummaryWithRole,
} from '../types';
import type { MeetEntryRecord } from '../physiology/meetDayOpsEngine';
import { inferDivisionFromSquadGroup } from '../physiology/meetDayOpsEngine';

export interface AthleteMeetEligibility {
  injured: boolean;
  reason?: string;
}

/**
 * Determines whether an athlete is injured / not yet cleared for meet competition.
 * Injured athletes are automatically excluded from week-to-week carry-over and locked
 * in the Meet Lineup Matrix until cleared (rtpStage === 'CLEARED' & status !== 'INJURED').
 */
export function isAthleteInjuredForMeet(
  membership: TeamMembershipRecord | undefined,
  injuryCases: TeamInjuryCaseRecord[] = []
): AthleteMeetEligibility {
  if (membership?.status === 'INJURED') {
    return { injured: true, reason: 'Roster status: Injured' };
  }
  if (membership) {
    const activeCase = injuryCases.find(
      (c) => c.membershipId === membership.membershipId && c.rtpStage !== 'CLEARED'
    );
    if (activeCase) {
      return {
        injured: true,
        reason: `${activeCase.bodyRegion} (${activeCase.rtpStage}) — Cleared RTP required`,
      };
    }
  }
  return { injured: false };
}

/**
 * Strict permission check for Multi-Coach Meet Readiness Sign-Off.
 * - HEAD_COACH & ORG_ADMIN may sign off any area (and may activate Head Coach Override).
 * - ASSISTANT_COACH may ONLY sign off areas matching their assigned coachEventGroups
 *   (and RELAYS if they coach Sprints, Hurdles, or Distance).
 * - All other roles see read-only locked checkboxes.
 */
export function canCoachSignOffArea(params: {
  areaId: string;
  myRole?: TeamMemberRole | null;
  myEventGroups?: CoachEventGroup[] | null;
}): boolean {
  const { areaId, myRole, myEventGroups } = params;
  if (!myRole) return false;
  if (myRole === 'HEAD_COACH' || myRole === 'ORG_ADMIN') return true;
  if (myRole !== 'ASSISTANT_COACH') return false;

  const groups = myEventGroups || [];
  if (groups.length === 0) return false;
  const upperArea = areaId.toUpperCase();
  if (upperArea === 'RELAYS') {
    return groups.some((g) => g === 'SPRINTS' || g === 'HURDLES' || g === 'DISTANCE');
  }
  return groups.some((g) => g.toUpperCase() === upperArea);
}

/**
 * Carries over non-scratched meet entries from a previous meet week-to-week while
 * automatically excluding any athlete who is currently injured or removed from the roster.
 */
export function buildCarryOverMeetEntries(params: {
  previousEntries: MeetEntryRecord[];
  activeTeam: TeamSummaryWithRole | null;
  connectedAthletes?: ConnectedAthleteRecord[];
}): { entries: MeetEntryRecord[]; excludedInjuredNames: string[] } {
  const { previousEntries, activeTeam } = params;
  const memberships = activeTeam?.memberships || [];
  const injuryCases = activeTeam?.injuryCases || [];

  const memById = new Map<string, TeamMembershipRecord>();
  const memByName = new Map<string, TeamMembershipRecord>();
  for (const m of memberships) {
    if (m.role !== 'ATHLETE' || m.status === 'REVOKED' || m.status === 'ALUMNI') continue;
    memById.set(m.membershipId, m);
    memByName.set(m.invitedName.trim().toLowerCase(), m);
  }

  const excludedSet = new Set<string>();
  const carried: MeetEntryRecord[] = [];
  const seenKey = new Set<string>();

  for (const prev of previousEntries) {
    if (prev.scratched) continue;
    const rawMemId = prev.athleteId?.replace(/^team-mem-/, '');
    const mem =
      (rawMemId ? memById.get(rawMemId) : undefined) ||
      memByName.get(prev.athleteName.trim().toLowerCase());

    const elig = isAthleteInjuredForMeet(mem, injuryCases);
    if (elig.injured) {
      excludedSet.add(prev.athleteName);
      continue;
    }

    const dedupe = `${(mem?.membershipId || prev.athleteName).toLowerCase()}::${prev.eventCode.toLowerCase()}`;
    if (seenKey.has(dedupe)) continue;
    seenKey.add(dedupe);

    carried.push({
      ...prev,
      id: `carry-${Date.now().toString(36)}-${carried.length}`,
      athleteId: mem?.membershipId || prev.athleteId,
      division: prev.division || inferDivisionFromSquadGroup(mem?.squadGroup) || 'Varsity',
      officialHeat: undefined,
      officialLaneOrHip: undefined,
      scratched: false,
    });
  }

  return {
    entries: carried,
    excludedInjuredNames: Array.from(excludedSet),
  };
}

/**
 * Curated matrix columns grouped by Coach Event Area so a distance coach never
 * scrolls through pole vault / shot put columns unless they explicitly change scope.
 */
export const MATRIX_EVENTS_BY_GROUP: Record<CoachEventGroup, string[]> = {
  DISTANCE: ['800m', '1600m', '3200m', '4x800m'],
  MID_DISTANCE: ['400m', '800m', '1600m', '4x400m', '4x800m'],
  SPRINTS: ['100m', '200m', '400m', '4x100m', '4x200m', '4x400m'],
  HURDLES: ['100mH', '110mH', '300mH'],
  JUMPS: ['LJ', 'TJ', 'HJ'],
  POLE_VAULT: ['PV'],
  THROWS: ['SP', 'DISCUS', 'JAVELIN'],
  MULTI: ['100m', '110mH', '400m', 'LJ', 'HJ', 'SP', '1600m'],
};

export function resolveMatrixEventColumns(allowedGroups?: CoachEventGroup[] | null): string[] {
  if (!allowedGroups || allowedGroups.length === 0) {
    return [
      '100m',
      '200m',
      '400m',
      '800m',
      '1600m',
      '3200m',
      '100mH',
      '110mH',
      '300mH',
      '4x100m',
      '4x200m',
      '4x400m',
      '4x800m',
      'LJ',
      'TJ',
      'HJ',
      'PV',
      'SP',
      'DISCUS',
      'JAVELIN',
    ];
  }
  const cols: string[] = [];
  for (const g of allowedGroups) {
    for (const code of MATRIX_EVENTS_BY_GROUP[g] || []) {
      if (!cols.includes(code)) cols.push(code);
    }
  }
  return cols;
}
