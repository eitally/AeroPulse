import { describe, expect, it } from 'vitest';
import {
  buildHeatSheetReconciliation,
  buildStaffAreaReadiness,
  inferMeetSportMode,
  resolveAthleteEligibleEvents,
} from '../src/utils/meetPlannerHelpers';
import { parseExternalHeatSheetForRoster, type MeetEntryRecord } from '../src/physiology/meetDayOpsEngine';
import type { TeamMembershipRecord } from '../src/types';

function makeAthlete(overrides: Partial<TeamMembershipRecord>): TeamMembershipRecord {
  return {
    membershipId: 'mem_1',
    teamId: 'team_1',
    role: 'ATHLETE',
    squadGroup: 'Boys Varsity',
    invitedName: 'Lucas Alvarez',
    isMinorU18: true,
    status: 'ACTIVE',
    invitedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('Meet Planner Simplification Helpers', () => {
  it('resolves athlete eligible events from explicit profile list or eventGroup defaults', () => {
    const explicit = makeAthlete({
      eventGroup: 'DISTANCE',
      eligibleEventCodes: ['800m', '1600m', '3200m', '4x800m'],
    });
    expect(resolveAthleteEligibleEvents(explicit)).toEqual(['800m', '1600m', '3200m', '4x800m']);

    const defaultDistance = makeAthlete({ eventGroup: 'DISTANCE' });
    expect(resolveAthleteEligibleEvents(defaultDistance)).toContain('1600m');
    expect(resolveAthleteEligibleEvents(defaultDistance)).toContain('DMR');

    const femaleHurdler = makeAthlete({ eventGroup: 'HURDLES', genderDivision: 'F' });
    expect(resolveAthleteEligibleEvents(femaleHurdler)).toContain('100mH');
    expect(resolveAthleteEligibleEvents(femaleHurdler)).not.toContain('110mH');
  });

  it('infers Cross Country vs Track & Field meet sport mode accurately', () => {
    expect(
      inferMeetSportMode({ meetSportMode: 'CROSS_COUNTRY', title: 'Saturday Dual', date: '2026-04-12' })
    ).toBe('CROSS_COUNTRY');
    expect(
      inferMeetSportMode({ title: 'Crystal Springs XC Invitational', date: '2026-10-17' })
    ).toBe('CROSS_COUNTRY');
    expect(
      inferMeetSportMode({ title: 'Valley Classic Track Invitational', date: '2026-04-18' })
    ).toBe('TRACK_FIELD');
  });

  it('builds staff-driven readiness rows showing only areas with assigned coaches or active entries', () => {
    const memberships: TeamMembershipRecord[] = [
      makeAthlete({
        membershipId: 'hc',
        role: 'HEAD_COACH',
        invitedName: 'Coach Morales',
      }),
      makeAthlete({
        membershipId: 'ac_dist',
        role: 'ASSISTANT_COACH',
        invitedName: 'Coach Rivera',
        coachEventGroups: ['DISTANCE'],
      }),
      makeAthlete({ membershipId: 'a1', invitedName: 'Maya Chen', eventGroup: 'DISTANCE' }),
    ];

    const entries: MeetEntryRecord[] = [
      {
        id: 'e1',
        athleteId: 'a1',
        athleteName: 'Maya Chen',
        genderDivision: 'F',
        division: 'Varsity',
        eventCode: '1600m',
        seedMark: '5:02.1',
      },
    ];

    const rows = buildStaffAreaReadiness({
      meet: { title: 'Dual #1', date: '2026-04-12', coachAreaSignOffs: {} },
      entries,
      memberships,
      injuredMemberIds: new Set(),
      sportMode: 'TRACK_FIELD',
    });

    // Only DISTANCE should show (not 7 empty hardcoded areas like Vault/Throws/Jumps!)
    expect(rows.map((r) => r.areaId)).toEqual(['DISTANCE']);
    expect(rows[0].assignedCoaches).toEqual(['Coach Rivera']);
    expect(rows[0].hasDedicatedAssistant).toBe(true);
    expect(rows[0].entryCount).toBe(1);
    expect(rows[0].signedOff).toBe(false);
  });

  it('reconciles pasted heat sheets by flagging JV<->Varsity division moves, spelling typos, and missing entered athletes', () => {
    const memberships: TeamMembershipRecord[] = [
      makeAthlete({ membershipId: 'm1', invitedName: 'Maya Chen', squadGroup: 'Girls JV' }),
      makeAthlete({ membershipId: 'm2', invitedName: 'Lucas Alvarez', squadGroup: 'Boys Varsity' }),
      makeAthlete({ membershipId: 'm3', invitedName: 'Devon Carter', squadGroup: 'Boys Varsity' }),
    ];

    const existingEntries: MeetEntryRecord[] = [
      {
        id: 'e_maya',
        athleteId: 'm1',
        athleteName: 'Maya Chen',
        genderDivision: 'F',
        division: 'Junior Varsity',
        eventCode: '1600m',
        seedMark: '5:18.0',
      },
      {
        id: 'e_devon',
        athleteId: 'm3',
        athleteName: 'Devon Carter',
        genderDivision: 'M',
        division: 'Varsity',
        eventCode: '400m',
        seedMark: '51.2',
      },
    ];

    const rawSheet = [
      'Girls 1600 Meter Run Varsity',
      'Heat 1',
      '1 Maya Chen  Willow Glen  5:14.20',
      'Boys 1600 Meter Run Varsity',
      'Heat 1',
      '2 Luke Alverez  Willow Glen  4:32.10',
    ].join('\n');

    const parseResult = parseExternalHeatSheetForRoster(rawSheet, [], memberships, {
      teamName: 'Willow Glen',
    });

    const recon = buildHeatSheetReconciliation({
      parseResult,
      existingEntries,
      memberships,
    });

    // Maya moved JV -> Varsity
    expect(recon.divisionMoves.length).toBe(1);
    expect(recon.divisionMoves[0].athleteName).toBe('Maya Chen');
    expect(recon.divisionMoves[0].importedDivision).toContain('Varsity');

    // Lucas Alverez flagged as likely typo for Lucas Alvarez
    const typo = recon.unmatchedItems.find((u) => u.confidence === 'LIKELY_TYPO');
    expect(typo).toBeDefined();
    expect(typo?.suggestedMember?.name).toBe('Lucas Alvarez');

    // Devon Carter entered in Step 1 but missing from pasted sheet
    expect(recon.missingEnteredEntries.some((m) => m.athleteName === 'Devon Carter')).toBe(true);
  });
});
