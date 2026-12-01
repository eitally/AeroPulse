import { describe, it, expect } from 'vitest';
import {
  parseExternalHeatSheetForRoster,
  extractMeetEventCodeFromLine,
  type MeetEntryRecord,
} from '../src/physiology/meetDayOpsEngine.ts';
import {
  roundHandTimeUpToTenth,
  formatHandTimedTenths,
  synthesizeOfficialRaceActivity,
} from '../src/utils/officialRaceSynthesizer.ts';
import { buildStadiumAthleteStagingSummaries } from '../src/components/coach/StadiumStagingCanvas.tsx';
import type { MeetDayPacketEntryRecord } from '../src/types.ts';

describe('Sprint A — 10 Surgical P0 Remediations (MEE-35 + FAT Interop)', () => {
  it('parses standard FinishLynx lynx.evt (,Bib,Lane,Last,First,Affil), relay squads, and 1500m/5000m/Steeple without falling back to 100m', () => {
    expect(extractMeetEventCodeFromLine('Event 14 Boys 1500m Run Varsity')).toBe('1500m');
    expect(extractMeetEventCodeFromLine('Event 22 Girls 5000m Run')).toBe('5000m');
    expect(extractMeetEventCodeFromLine('Event 9 Boys 3000m Steeplechase')).toBe('3000mSC');
    expect(extractMeetEventCodeFromLine('Event 31 Girls Weight Throw')).toBe('WT');
    expect(extractMeetEventCodeFromLine('Event 40 Mystery Unknown Exhibition')).toBeNull();

    const evt = [
      '12,1,2,Boys 1500m Run Varsity,10:15 AM',
      ',412,3,Patel,Rohan,Willow Glen',
      '28,1,1,Girls 4x400m Relay Varsity,2:30 PM',
      ",901,5,Willow Glen 'A',,WGHS",
      '99,1,1,Mystery Unknown Exhibition,3:00 PM',
      ',555,1,Patel,Rohan,Willow Glen',
    ].join('\n');

    const packetEntries: MeetDayPacketEntryRecord[] = [
      {
        id: 'p1',
        membershipId: 'm1',
        athleteName: 'Rohan Patel',
        eventCode: '1500m',
        seedMarkRaw: '4:08.50',
      },
      {
        id: 'p2',
        membershipId: 'm2',
        athleteName: 'Maya Lin',
        eventCode: '4x400m',
        seedMarkRaw: '4:02.10',
        relayTeamCode: 'A',
        relayLegOrder: 1,
      },
    ];

    const parsed = parseExternalHeatSheetForRoster(evt, packetEntries, [], {
      teamName: 'Willow Glen',
      teamShortName: 'WGHS',
    });

    const rohan = parsed.matchedAssignments.find((a) => a.matchedEntryId === 'p1');
    expect(rohan).toBeDefined();
    expect(rohan?.bibNumber).toBe('412');
    expect(rohan?.officialLaneOrHip).toBe('Box/Hip 3');
    expect(rohan?.officialHeat).toBe(2);

    const relay = parsed.matchedAssignments.find((a) => a.matchedEntryId === 'p2');
    expect(relay).toBeDefined();
    expect(relay?.officialLaneOrHip).toBe('Lane 5');
    expect(relay?.bibNumber).toBe('901');

    // Unknown exhibition event must NOT have been mis-filed as 100m
    expect(parsed.matchedAssignments.some((a) => a.eventCode === '100m')).toBe(false);
  });

  it('rounds hand times UP to slower tenth (NFHS Rule 3-9-4) and labels Coach Stopwatch saves as Hand-Timed Unofficial (never Official Race / FAT)', () => {
    expect(roundHandTimeUpToTenth(11.21)).toBe(11.3);
    expect(roundHandTimeUpToTenth(11.2)).toBe(11.2);
    expect(formatHandTimedTenths(11.21)).toBe('11.3');
    expect(formatHandTimedTenths(125.01)).toBe('2:05.1');

    const handAct = synthesizeOfficialRaceActivity({
      id: 'hand-1',
      meetName: 'Valley Dual #3',
      date: '2026-04-18',
      eventLabel: '800m',
      eventDistanceMeters: 800,
      displayFatTime: '2:18.4',
      fatTimeSecs: 138.4,
      trackType: 'OUTDOOR_400M',
      lapSplitDistanceMeters: 400,
      lapSplitsSecs: [68.2, 70.2],
      includeWarmupCooldown: false,
      platform: 'MeetReady Stopwatch',
      timingMethod: 'HAND',
      handTimedTotalSecs: 138.4,
    });
    expect(handAct.name).toContain('Hand-Timed');
    expect(handAct.name).not.toContain('Official Race');
    expect(handAct.deviceName).toContain('Hand-Timed');
    expect(handAct.deviceName).not.toContain('FAT');
  });

  it('uses NFHS_MEET_ORDER so standard 100m/200m and 1600m/3200m doubles are NOT falsely flagged as back-to-back turnaround conflicts', () => {
    const entries: MeetEntryRecord[] = [
      { id: 's1', eventCode: '100m', athleteId: 'a1', athleteName: 'Devon Carter', seedMark: '10.94', division: 'Varsity' },
      { id: 's2', eventCode: '200m', athleteId: 'a1', athleteName: 'Devon Carter', seedMark: '22.18', division: 'Varsity' },
      { id: 'd1', eventCode: '1600m', athleteId: 'a2', athleteName: 'Maya Lin', seedMark: '4:58.20', division: 'Varsity' },
      { id: 'd2', eventCode: '3200m', athleteId: 'a2', athleteName: 'Maya Lin', seedMark: '10:54.10', division: 'Varsity' },
    ];
    const summaries = buildStadiumAthleteStagingSummaries(entries);
    expect(summaries.find((s) => s.athleteId === 'a1')?.tightConflictCount).toBe(0);
    expect(summaries.find((s) => s.athleteId === 'a2')?.tightConflictCount).toBe(0);
  });
});
