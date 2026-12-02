import {
  ALL_MEET_DAY_EVENTS,
  inferDivisionFromSquadGroup,
  validateNfhsFourEventLimits,
  type ExternalHeatSheetParseResult,
  type MeetEntryRecord,
} from '../physiology/meetDayOpsEngine';
import type {
  CoachEventGroup,
  MeetAreaSignOffRecord,
  TeamMembershipRecord,
  TeamSummaryWithRole,
} from '../types';
import {
  MEET_READINESS_AREAS,
  classifyEventCodeToArea,
  type ScheduledMeetItem,
} from './meetDayScheduleHelpers';

export type MeetSportMode = 'TRACK_FIELD' | 'CROSS_COUNTRY';

export const XC_PRIMARY_EVENT_CODE = '5000m';

export const XC_RACE_DIVISIONS = ['Varsity', 'Junior Varsity', 'Frosh/Soph'] as const;
export type XcRaceDivision = (typeof XC_RACE_DIVISIONS)[number];

export const DEFAULT_ELIGIBLE_EVENTS_BY_GROUP: Record<CoachEventGroup, readonly string[]> = {
  DISTANCE: ['800m', '1600m', '3200m', '4x800m', 'DMR'],
  MID_DISTANCE: ['400m', '800m', '1600m', '4x400m', '4x800m'],
  SPRINTS: ['100m', '200m', '400m', '4x100m', '4x400m'],
  HURDLES: ['110mH', '300mH', '100m', '4x400m'],
  JUMPS: ['LJ', 'TJ', 'HJ'],
  POLE_VAULT: ['PV'],
  THROWS: ['SP', 'DISCUS', 'JAVELIN'],
  MULTI: ['100m', '110mH', 'LJ', 'HJ', 'SP', '400m'],
};

export const PROFILE_ELIGIBLE_EVENT_GROUPS: ReadonlyArray<{
  groupLabel: string;
  codes: readonly string[];
}> = [
  { groupLabel: 'Sprints & Hurdles', codes: ['100m', '200m', '400m', '100mH', '110mH', '300mH'] },
  { groupLabel: 'Distance & Mid', codes: ['800m', '1600m', '3200m', '5000m'] },
  { groupLabel: 'Relays', codes: ['4x100m', '4x400m', '4x800m', 'DMR'] },
  { groupLabel: 'Jumps & Vault', codes: ['HJ', 'LJ', 'TJ', 'PV'] },
  { groupLabel: 'Throws', codes: ['SP', 'DISCUS', 'JAVELIN'] },
];

export function resolveAthleteEligibleEvents(member: Pick<
  TeamMembershipRecord,
  'eligibleEventCodes' | 'eventGroup' | 'genderDivision' | 'squadGroup' | 'seedMarkOrFtp'
>): string[] {
  if (Array.isArray(member.eligibleEventCodes) && member.eligibleEventCodes.length > 0) {
    return Array.from(new Set(member.eligibleEventCodes.map((c) => c.trim()).filter(Boolean)));
  }

  let group: CoachEventGroup | undefined = member.eventGroup;
  if (!group) {
    const hint = `${member.squadGroup || ''} ${member.seedMarkOrFtp || ''}`.toLowerCase();
    if (/\b(?:throw|shot|disc|jav)\b/.test(hint)) group = 'THROWS';
    else if (/\b(?:vault|pv)\b/.test(hint)) group = 'POLE_VAULT';
    else if (/\b(?:jump|lj|tj|hj)\b/.test(hint)) group = 'JUMPS';
    else if (/\b(?:hurdle|110h|100h|300h)\b/.test(hint)) group = 'HURDLES';
    else if (/\b(?:sprint|100m|200m|400m)\b/.test(hint)) group = 'SPRINTS';
    else if (/\b(?:mid)\b/.test(hint)) group = 'MID_DISTANCE';
    else group = 'DISTANCE';
  }

  const base = [...(DEFAULT_ELIGIBLE_EVENTS_BY_GROUP[group] || DEFAULT_ELIGIBLE_EVENTS_BY_GROUP.DISTANCE)];
  if (group === 'HURDLES' && member.genderDivision === 'F') {
    return base.map((c) => (c === '110mH' ? '100mH' : c));
  }
  return base;
}

export function inferMeetSportMode(
  meet: Pick<ScheduledMeetItem, 'meetSportMode' | 'title' | 'date'> | null | undefined,
  team?: Pick<TeamSummaryWithRole, 'brand'> | null
): MeetSportMode {
  if (meet?.meetSportMode === 'CROSS_COUNTRY' || meet?.meetSportMode === 'TRACK_FIELD') {
    return meet.meetSportMode;
  }
  if (team?.brand?.programDiscipline === 'CROSS_COUNTRY') {
    return 'CROSS_COUNTRY';
  }
  if (team?.brand?.programDiscipline === 'TRACK_FIELD') {
    return 'TRACK_FIELD';
  }
  const title = (meet?.title || '').toLowerCase();
  if (
    /\b(?:xc|cross\s*country|5k\s*invit|crystal\s*springs|woodward\s*park|mt\.?\s*sac\s*xc|league\s*xc)\b/i.test(
      title
    )
  ) {
    return 'CROSS_COUNTRY';
  }
  if (
    /\b(?:track|oval|relays?|classic|invitational|dual|field|indoor)\b/i.test(title) &&
    !/\bxc\b/i.test(title)
  ) {
    return 'TRACK_FIELD';
  }
  const teamName = (team?.brand?.name || '').toLowerCase();
  if (/\b(?:xc|cross\s*country)\b/i.test(teamName) && !/\btrack\b/i.test(teamName)) {
    return 'CROSS_COUNTRY';
  }
  return 'TRACK_FIELD';
}

export function normalizeXcDivision(raw?: string): XcRaceDivision {
  const s = (raw || '').toLowerCase();
  if (/\b(?:frosh|fresh|soph|f\/s|fs|novice)\b/.test(s)) return 'Frosh/Soph';
  if (/\b(?:jv|junior\s*varsity|dev|open)\b/.test(s)) return 'Junior Varsity';
  return 'Varsity';
}

export interface StaffAreaReadinessRow {
  areaId: string;
  label: string;
  assignedCoaches: string[];
  hasDedicatedAssistant: boolean;
  entryCount: number;
  nfhsViolationCount: number;
  injuredEntryCount: number;
  signedOff: boolean;
  signedByName?: string;
  signedOffAt?: string;
}

export function buildStaffAreaReadiness(params: {
  meet: Pick<ScheduledMeetItem, 'coachAreaSignOffs' | 'meetSportMode' | 'title' | 'date'>;
  entries: MeetEntryRecord[];
  memberships: TeamMembershipRecord[];
  injuredMemberIds: Set<string>;
  sportMode: MeetSportMode;
}): StaffAreaReadinessRow[] {
  const { meet, entries, memberships, injuredMemberIds, sportMode } = params;
  const activeEntries = entries.filter((e) => !e.scratched);
  const nfhsRows = validateNfhsFourEventLimits(activeEntries);
  const violationAthleteIds = new Set(nfhsRows.filter((v) => v.overLimit).map((v) => v.athleteId));

  const signOffs: Record<string, MeetAreaSignOffRecord> = meet.coachAreaSignOffs || {};

  const staffAssistants = memberships.filter(
    (m) =>
      m.role === 'ASSISTANT_COACH' &&
      m.status !== 'REVOKED' &&
      m.status !== 'ALUMNI'
  );
  const headCoachName =
    memberships.find((m) => m.role === 'HEAD_COACH' && m.status !== 'REVOKED')?.invitedName ||
    'Head Coach';

  if (sportMode === 'CROSS_COUNTRY') {
    const distanceCoaches = staffAssistants
      .filter((c) => c.coachEventGroups?.includes('DISTANCE') || c.coachEventGroups?.includes('MID_DISTANCE'))
      .map((c) => c.invitedName);
    const signInfo = signOffs.DISTANCE;
    const injuredCount = activeEntries.filter((e) => injuredMemberIds.has(e.athleteId)).length;
    return [
      {
        areaId: 'DISTANCE',
        label: 'Cross Country Lineup',
        assignedCoaches: distanceCoaches.length > 0 ? distanceCoaches : [headCoachName],
        hasDedicatedAssistant: distanceCoaches.length > 0,
        entryCount: activeEntries.length,
        nfhsViolationCount: 0,
        injuredEntryCount: injuredCount,
        signedOff: Boolean(signInfo),
        signedByName: signInfo?.coachName,
        signedOffAt: signInfo?.signedOffAt,
      },
    ];
  }

  const rows: StaffAreaReadinessRow[] = [];
  for (const area of MEET_READINESS_AREAS) {
    const areaEntries = activeEntries.filter(
      (e) => classifyEventCodeToArea(e.eventCode) === area.id
    );
    const assigned = staffAssistants
      .filter((c) => {
        const g = c.coachEventGroups || [];
        if (area.id === 'RELAYS') {
          return g.includes('SPRINTS') || g.includes('DISTANCE') || g.includes('MID_DISTANCE');
        }
        if (area.id === 'DISTANCE') {
          return g.includes('DISTANCE') || g.includes('MID_DISTANCE');
        }
        return g.includes(area.id as CoachEventGroup);
      })
      .map((c) => c.invitedName);

    const signInfo = signOffs[area.id];
    const hasEntries = areaEntries.length > 0;
    const hasDedicatedAssistant = assigned.length > 0;

    // Only surface areas that actually have entries, an assigned assistant coach (non-relay), or an existing sign-off
    const hasDedicatedNonRelayAssistant = area.id !== 'RELAYS' && hasDedicatedAssistant;
    if (!hasEntries && !hasDedicatedNonRelayAssistant && !signInfo) {
      continue;
    }

    const areaViolationAthletes = new Set(
      areaEntries.filter((e) => violationAthleteIds.has(e.athleteId)).map((e) => e.athleteId)
    );
    const injuredEntryCount = areaEntries.filter((e) => injuredMemberIds.has(e.athleteId)).length;

    rows.push({
      areaId: area.id,
      label: area.label,
      assignedCoaches: hasDedicatedAssistant ? assigned : [headCoachName],
      hasDedicatedAssistant,
      entryCount: areaEntries.length,
      nfhsViolationCount: areaViolationAthletes.size,
      injuredEntryCount,
      signedOff: Boolean(signInfo),
      signedByName: signInfo?.coachName,
      signedOffAt: signInfo?.signedOffAt,
    });
  }

  return rows;
}

function levenshteinDistance(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const dp: number[] = Array.from({ length: t.length + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const temp = dp[j];
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[t.length];
}

export interface HeatSheetDivisionMoveAlert {
  athleteName: string;
  eventCode: string;
  previousDivision: string;
  importedDivision: string;
  matchedEntryId?: string;
}

export interface HeatSheetUnmatchedReviewItem {
  index: number;
  rawLine: string;
  extractedName: string;
  suggestedMember?: {
    membershipId: string;
    name: string;
    squadGroup: string;
  };
  confidence: 'LIKELY_TYPO' | 'WALK_ON_OR_OPPONENT';
}

export interface HeatSheetReconciliationSummary {
  divisionMoves: HeatSheetDivisionMoveAlert[];
  unmatchedItems: HeatSheetUnmatchedReviewItem[];
  missingEnteredEntries: Array<{
    entryId: string;
    athleteName: string;
    eventCode: string;
    division?: string;
  }>;
}

function extractLikelyNameFromRawLine(rawLine: string): string {
  const cleaned = rawLine
    .replace(/\b(?:lane|heat|flight|box|hip|seed|nt|nm|varsity|jv|junior\s*varsity|frosh|soph|boys?|girls?|men'?s?|women'?s?)\b/gi, ' ')
    .replace(/\b\d+(?::\d{2}(?:\.\d+)?)?\b/g, ' ')
    .replace(/[^A-Za-z,' .-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return rawLine.trim().slice(0, 40);
  // Handle "Last, First"
  if (cleaned.includes(',')) {
    const [last, first] = cleaned.split(',').map((p) => p.trim());
    if (first && last) return `${first.split(/\s+/)[0]} ${last.split(/\s+/)[0]}`;
  }
  const tokens = cleaned.split(/\s+/).filter((tok) => tok.length >= 2);
  return tokens.slice(0, 2).join(' ') || cleaned.slice(0, 40);
}

export function buildHeatSheetReconciliation(params: {
  parseResult: ExternalHeatSheetParseResult;
  existingEntries: MeetEntryRecord[];
  memberships: TeamMembershipRecord[];
}): HeatSheetReconciliationSummary {
  const { parseResult, existingEntries, memberships } = params;
  const entryById = new Map(existingEntries.map((e) => [e.id, e]));
  const rosterAthletes = memberships.filter(
    (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );
  const memberByName = new Map(
    rosterAthletes.map((m) => [m.invitedName.trim().toLowerCase(), m])
  );

  // 1. Detect Division / Race Moves (e.g. XC 5th-7th runner moved JV <-> Varsity)
  const divisionMoves: HeatSheetDivisionMoveAlert[] = [];
  const matchedEntryIds = new Set<string>();
  const matchedAthleteEventKeys = new Set<string>();

  for (const m of parseResult.matchedAssignments) {
    if (m.matchedEntryId) matchedEntryIds.add(m.matchedEntryId);
    matchedAthleteEventKeys.add(`${m.athleteName.trim().toLowerCase()}::${m.eventCode.toLowerCase()}`);

    const existing = m.matchedEntryId ? entryById.get(m.matchedEntryId) : undefined;
    const rosterMem = memberByName.get(m.athleteName.trim().toLowerCase());
    const prevDiv =
      existing?.division ||
      (rosterMem ? inferDivisionFromSquadGroup(rosterMem.squadGroup) : undefined);
    const importedDiv = m.division;
    if (
      prevDiv &&
      importedDiv &&
      normalizeXcDivision(prevDiv) !== normalizeXcDivision(importedDiv)
    ) {
      divisionMoves.push({
        athleteName: m.athleteName,
        eventCode: m.eventCode,
        previousDivision: prevDiv,
        importedDivision: importedDiv,
        matchedEntryId: m.matchedEntryId,
      });
    }
  }

  // 2. Analyze unmatched lines for close spelling typos vs. walk-on / opponent
  const unmatchedItems: HeatSheetUnmatchedReviewItem[] = parseResult.unmatchedLines.map(
    (rawLine, index) => {
      const extractedName = extractLikelyNameFromRawLine(rawLine);
      const extLower = extractedName.toLowerCase();
      const extParts = extLower.split(/\s+/).filter(Boolean);
      const extLast = extParts[extParts.length - 1] || '';

      let bestMatch: { member: TeamMembershipRecord; score: number } | null = null;
      for (const mem of rosterAthletes) {
        const memLower = mem.invitedName.trim().toLowerCase();
        const memParts = memLower.split(/\s+/).filter(Boolean);
        const memLast = memParts[memParts.length - 1] || '';
        const fullDist = levenshteinDistance(extLower, memLower);
        const lastDist = extLast && memLast ? levenshteinDistance(extLast, memLast) : 99;
        const firstMatches = Boolean(extParts[0] && memParts[0] && extParts[0][0] === memParts[0][0]);

        const score =
          fullDist <= 2
            ? fullDist
            : lastDist <= 2 && firstMatches && extLast.length >= 4
              ? lastDist + 0.5
              : lastDist === 0 && extLast.length >= 4
                ? 2.2
                : 99;
        if (score <= 2.5 && (!bestMatch || score < bestMatch.score)) {
          bestMatch = { member: mem, score };
        }
      }

      return {
        index,
        rawLine,
        extractedName,
        ...(bestMatch
          ? {
              suggestedMember: {
                membershipId: bestMatch.member.membershipId,
                name: bestMatch.member.invitedName,
                squadGroup: bestMatch.member.squadGroup,
              },
              confidence: 'LIKELY_TYPO' as const,
            }
          : {
              confidence: 'WALK_ON_OR_OPPONENT' as const,
            }),
      };
    }
  );

  // 3. Identify Step-1 entered athletes who are missing from the pasted canonical heat sheet
  const missingEnteredEntries =
    parseResult.matchedAssignments.length > 0
      ? existingEntries
          .filter((e) => !e.scratched)
          .filter((e) => {
            if (matchedEntryIds.has(e.id)) return false;
            const key = `${e.athleteName.trim().toLowerCase()}::${e.eventCode.toLowerCase()}`;
            return !matchedAthleteEventKeys.has(key);
          })
          .map((e) => ({
            entryId: e.id,
            athleteName: e.athleteName,
            eventCode: e.eventCode,
            division: e.division,
          }))
      : [];

  return {
    divisionMoves,
    unmatchedItems,
    missingEnteredEntries,
  };
}

export function getEventLabel(eventCode: string): string {
  return ALL_MEET_DAY_EVENTS.find((e) => e.code === eventCode)?.label || eventCode;
}
