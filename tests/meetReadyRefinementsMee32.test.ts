import { describe, expect, it } from 'vitest';
import {
  computeOvalRunnerProgressU,
  getRaceEventSplitConfig,
  OVAL_START_FINISH_U,
  parseLaneIndex,
  pointForTrackEvent,
  pointOn400mOval,
  STANDARD_TRACK_EVENT_CONFIGS,
} from '../src/utils/splitTimeFormat';
import {
  buildCarryOverMeetEntries,
  canCoachSignOffArea,
  isAthleteInjuredForMeet,
  resolveMatrixEventColumns,
} from '../src/utils/meetLineupMatrixHelpers';
import {
  mergeOfficialAndHandTimedRows,
  type MeetReportRow,
} from '../src/components/coach/CoachMeetReportView';
import { SLEEP_HOURS_CHOICES } from '../src/components/AthleteSessionCheckInCard';
import type { TeamSummaryWithRole } from '../src/types';

describe('MEE-32 Track Relays, Mile/1500m First-Lap Modes & Accurate Oval Geometry', () => {
  it('supports SMR, DMR, 4x400, 4x800, 4x1600, 4xMile, true Mile (409m), and 1500m (300m)', () => {
    const smr = getRaceEventSplitConfig('SMR');
    expect(smr.isRelay).toBe(true);
    expect(smr.maxSplits).toBe(4);
    expect(smr.splitLabels).toEqual([
      'Leg 1 (200m)',
      'Leg 2 (200m)',
      'Leg 3 (400m)',
      'Anchor (800m)',
    ]);

    const dmr = getRaceEventSplitConfig('DMR');
    expect(dmr.isRelay).toBe(true);
    expect(dmr.splitLabels[0]).toContain('1200m');
    expect(dmr.splitLabels[3]).toContain('1600m');

    const fourBy1600 = getRaceEventSplitConfig('4x1600m');
    expect(fourBy1600.isRelay).toBe(true);
    expect(fourBy1600.maxSplits).toBe(4);

    const fourByMile = getRaceEventSplitConfig('4xMile');
    expect(fourByMile.isRelay).toBe(true);
    expect(fourByMile.firstLapMeters).toBe(409);
    expect(fourByMile.startOffsetMeters).toBe(-9);

    const mile = getRaceEventSplitConfig('Mile');
    expect(mile.firstLapMeters).toBe(409);
    expect(mile.startOffsetMeters).toBe(-9);
    expect(mile.splitLabels[0]).toBe('409m');

    const m1500 = getRaceEventSplitConfig('1500m');
    expect(m1500.firstLapMeters).toBe(300);
    expect(m1500.startOffsetMeters).toBe(100);
    expect(m1500.splitLabels).toEqual(['300m', '700m', '1100m', '1500m']);

    expect(STANDARD_TRACK_EVENT_CONFIGS.some((c) => c.eventCode === 'SMR')).toBe(true);
    expect(STANDARD_TRACK_EVENT_CONFIGS.some((c) => c.eventCode === 'DMR')).toBe(true);
    expect(STANDARD_TRACK_EVENT_CONFIGS.some((c) => c.eventCode === '4x1600m')).toBe(true);
    expect(STANDARD_TRACK_EVENT_CONFIGS.some((c) => c.eventCode === '4xMile')).toBe(true);
  });

  it('starts 110mH at the far start of the finishing straightaway chute (not the finish line)', () => {
    const startPos = pointForTrackEvent({
      eventCode: '110mH',
      elapsedMs: 0,
      runnerIndex: 0,
      laneIndex: 0,
      splitsRecorded: 0,
      maxSplits: 1,
    });
    expect(startPos.x).toBeLessThan(100); // chute starts at x=84, far left of finish line (255)
    expect(startPos.y).toBeGreaterThan(110);

    const midPos = pointForTrackEvent({
      eventCode: '110mH',
      elapsedMs: 7500,
      runnerIndex: 0,
      laneIndex: 0,
      splitsRecorded: 0,
      maxSplits: 1,
    });
    expect(midPos.x).toBeGreaterThan(startPos.x);
    expect(midPos.x).toBeLessThan(255);
  });

  it('places Mile runners 9m behind finish line and spreads runners across concentric lanes', () => {
    const mileStartU = computeOvalRunnerProgressU({
      elapsedMs: 0,
      runnerIndex: 0,
      splitsRecorded: 0,
      maxSplits: 4,
      eventCode: 'Mile',
    });
    expect(mileStartU).toBeCloseTo(OVAL_START_FINISH_U - 9 / 400, 3);

    const lane1 = pointOn400mOval(OVAL_START_FINISH_U, 0);
    const lane5 = pointOn400mOval(OVAL_START_FINISH_U, 4);
    expect(lane5.y).toBeGreaterThan(lane1.y);
    expect(parseLaneIndex('L4', 0)).toBe(3);
    expect(parseLaneIndex('Lane 6', 0)).toBe(5);
  });
});

describe('MEE-32 Meet Report FAT + Coach Hand-Timed Split Merging', () => {
  it('merges Coach hand-timed splits onto Official FAT finish rows for the same athlete and event', () => {
    const rows: MeetReportRow[] = [
      {
        id: 'fat-1',
        eventLabel: '1600m',
        kind: 'TRACK',
        athleteName: 'Maya Chen',
        markDisplay: '5:04.22',
        sortValue: 304.22,
        isOfficialFat: true,
        timingLabel: 'Official (Athletic.net)',
        detailText: 'Place: 1st',
      },
      {
        id: 'hand-1',
        eventLabel: '1600m',
        kind: 'TRACK',
        athleteName: 'Maya Chen',
        markDisplay: '5:04.4',
        sortValue: 304.4,
        isOfficialFat: false,
        timingLabel: 'Unofficial (Hand-Timed)',
        detailText: 'Splits: :75.2 · 2:31.8 · 3:49.0 · 5:04.4',
      },
    ];

    const merged = mergeOfficialAndHandTimedRows(rows);
    expect(merged).toHaveLength(1);
    expect(merged[0].isOfficialFat).toBe(true);
    expect(merged[0].markDisplay).toBe('5:04.22');
    expect(merged[0].augmentedHandSplitsText).toContain(':75.2');
    expect(merged[0].augmentedHandSplitsText).toContain('5:04.4');
  });
});

describe('MEE-32 Scalable Meet Matrix Carry-Over, Injury Lock & Strict Coach Sign-Off', () => {
  const mockTeam = {
    brand: { teamId: 'team-1', name: 'Westgate HS', joinCode: 'WGHS', orgType: 'HIGH_SCHOOL' },
    myRole: 'HEAD_COACH',
    memberships: [
      {
        membershipId: 'm1',
        invitedName: 'Maya Chen',
        role: 'ATHLETE',
        status: 'ACTIVE',
        squadGroup: 'Varsity Distance',
      },
      {
        membershipId: 'm2',
        invitedName: 'Jordan Vance',
        role: 'ATHLETE',
        status: 'INJURED',
        squadGroup: 'Varsity Sprints',
      },
      {
        membershipId: 'm3',
        invitedName: 'Liam Patel',
        role: 'ATHLETE',
        status: 'ACTIVE',
        squadGroup: 'Varsity Throws',
      },
    ],
    injuryCases: [
      {
        id: 'c1',
        teamId: 'team-1',
        membershipId: 'm3',
        athleteName: 'Liam Patel',
        bodyRegion: 'SHOULDER',
        severity: 'MODERATE',
        rtpStage: 'MODIFIED',
        restrictions: 'No throws',
        updatedAt: '2026-04-01T00:00:00Z',
        createdAt: '2026-04-01T00:00:00Z',
      },
    ],
  } as unknown as TeamSummaryWithRole;

  it('auto-excludes injured roster members and active un-cleared RTP cases on week-to-week carry-over', () => {
    expect(isAthleteInjuredForMeet(mockTeam.memberships[0], mockTeam.injuryCases).injured).toBe(false);
    expect(isAthleteInjuredForMeet(mockTeam.memberships[1], mockTeam.injuryCases).injured).toBe(true);
    expect(isAthleteInjuredForMeet(mockTeam.memberships[2], mockTeam.injuryCases).injured).toBe(true);

    const carried = buildCarryOverMeetEntries({
      previousEntries: [
        {
          id: 'e1',
          athleteId: 'm1',
          athleteName: 'Maya Chen',
          eventCode: '1600m',
          seedMark: '5:04.2',
          division: 'Varsity',
        },
        {
          id: 'e2',
          athleteId: 'm2',
          athleteName: 'Jordan Vance',
          eventCode: '100m',
          seedMark: '11.40',
          division: 'Varsity',
        },
        {
          id: 'e3',
          athleteId: 'm3',
          athleteName: 'Liam Patel',
          eventCode: 'SP',
          seedMark: '48-06',
          division: 'Varsity',
        },
      ],
      activeTeam: mockTeam,
    });

    expect(carried.entries).toHaveLength(1);
    expect(carried.entries[0].athleteName).toBe('Maya Chen');
    expect(carried.excludedInjuredNames).toEqual(['Jordan Vance', 'Liam Patel']);
  });

  it('enforces strict area ownership on coach readiness sign-off while allowing Head Coach override', () => {
    expect(canCoachSignOffArea({ areaId: 'THROWS', myRole: 'HEAD_COACH', myEventGroups: [] })).toBe(true);
    expect(canCoachSignOffArea({ areaId: 'THROWS', myRole: 'ASSISTANT_COACH', myEventGroups: ['THROWS'] })).toBe(true);
    expect(canCoachSignOffArea({ areaId: 'DISTANCE', myRole: 'ASSISTANT_COACH', myEventGroups: ['THROWS'] })).toBe(false);
    expect(canCoachSignOffArea({ areaId: 'RELAYS', myRole: 'ASSISTANT_COACH', myEventGroups: ['SPRINTS'] })).toBe(true);
    expect(canCoachSignOffArea({ areaId: 'SPRINTS', myRole: 'ATHLETIC_TRAINER', myEventGroups: [] })).toBe(false);
    expect(resolveMatrixEventColumns(['THROWS'])).toEqual(['SP', 'DISCUS', 'JAVELIN']);
  });

  it('includes <6h option in athlete daily check-in sleep choices', () => {
    expect(SLEEP_HOURS_CHOICES.some((c) => c.label === '<6h' && c.value === 5)).toBe(true);
  });
});
