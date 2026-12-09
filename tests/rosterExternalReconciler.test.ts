import { describe, expect, it } from 'vitest';
import {
  parseExternalSchoolRosterInput,
  reconcileRosterWithExternalAthletes,
} from '../src/physiology/rosterExternalReconciler';
import type { TeamMembershipRecord } from '../src/types';

function makeLocalAthlete(
  id: string,
  name: string,
  gradYear?: number,
  eventGroup?: TeamMembershipRecord['eventGroup']
): TeamMembershipRecord {
  return {
    membershipId: id,
    teamId: 'tm_test',
    role: 'ATHLETE',
    squadGroup: 'Varsity',
    invitedName: name,
    graduationYear: gradYear,
    eventGroup,
    isMinorU18: true,
    status: 'ACTIVE',
    sharingTier: 'FULL_STREAMS',
    invitedAt: '2026-09-01T00:00:00Z',
  };
}

describe('rosterExternalReconciler', () => {
  it('parses CSV & Last,First formats from Athletic.net / MileSplit / TFRRS and auto-matches exact & nickname athletes without duplicating', () => {
    const externalText = [
      'Name,Grad Year,Event,URL',
      'Maya Chen, 2027, 1600m 5:14.2, https://www.athletic.net/athlete/101',
      'Alvarez, Lucas, 2026, 800m 1:58.4',
      'Matt Johnson, 2026, 400m 49.8',
      'Chloe Okafur, 2028, Long Jump 17-4',
      'Devon Carter, 2027, 110H 14.9',
    ].join('\n');

    const parsed = parseExternalSchoolRosterInput(externalText, 'ATHLETIC_NET');
    expect(parsed).toHaveLength(5);
    expect(parsed[1].fullName).toBe('Lucas Alvarez');
    expect(parsed[3].eventGroup).toBe('JUMPS');
    expect(parsed[4].eventGroup).toBe('HURDLES');

    const existing: TeamMembershipRecord[] = [
      makeLocalAthlete('m1', 'Maya Chen', 2027, 'MID_DISTANCE'),
      makeLocalAthlete('m2', 'Lucas Alvarez', 2026, 'MID_DISTANCE'),
      makeLocalAthlete('m3', 'Matthew Johnson', 2026, 'SPRINTS'),
      makeLocalAthlete('m4', 'Chloe Okafor', 2028, 'JUMPS'),
      makeLocalAthlete('m5', 'Samira Patel', 2027, 'DISTANCE'),
    ];

    const report = reconcileRosterWithExternalAthletes(existing, parsed, 'ATHLETIC_NET');
    expect(report.autoMatched.map((x) => x.externalAthlete?.fullName)).toEqual([
      'Maya Chen',
      'Lucas Alvarez',
      'Matt Johnson',
      'Chloe Okafur',
    ]);
    expect(report.needsReview).toHaveLength(0);
    expect(report.unmatchedExternal.map((x) => x.externalAthlete?.fullName)).toEqual([
      'Devon Carter',
    ]);
    expect(report.localOnly.map((x) => x.localMember?.invitedName)).toEqual(['Samira Patel']);
  });
});
