import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buildCanonicalSeasonMeets,
  buildMeetDayOrderOfEvents,
  buildMeetMonthGrid,
  pickDefaultScheduledMeet,
} from '../src/utils/meetDayScheduleHelpers';
import { CoachMeetDayConsole } from '../src/components/coach/CoachMeetDayConsole';
import { CoachMeetOnlyCalendarRail } from '../src/components/coach/CoachMeetOnlyCalendarRail';
import { buildCompleteAthleteProfile } from '../src/utils/telemetryStorage';
import type { MeetDayPacketRecord, TeamEventRecord } from '../src/types';
import type { MeetEntryRecord } from '../src/physiology/meetDayOpsEngine';

const ROOT = process.cwd();

describe('MEE-29: Separate Training Plan, Blend 1 Meet Planning & Blend 1/2 Meet Day Console', () => {
  const sampleEvents: TeamEventRecord[] = [
    {
      eventId: 'prac-today',
      teamId: 'team-1',
      eventType: 'PRACTICE',
      title: 'Afternoon Practice',
      date: '2026-11-29',
      visibilityScope: 'TEAM_AND_FAMILIES_ONLY',
      createdAt: '2026-11-29T08:00:00Z',
      updatedAt: '2026-11-29T08:00:00Z',
    },
    {
      eventId: 'meet-1',
      teamId: 'team-1',
      eventType: 'MEET',
      title: 'Saturday Valley Classic Invitational',
      date: '2026-12-04',
      startTime: '09:00',
      locationName: 'Westmont Track Stadium',
      liveResultsUrl: 'https://live.athletic.net/meets/demo-invite',
      visibilityScope: 'PUBLIC_HUB',
      createdAt: '2026-11-29T08:00:00Z',
      updatedAt: '2026-11-29T08:00:00Z',
    },
    {
      eventId: 'meet-2',
      teamId: 'team-1',
      eventType: 'MEET',
      title: 'Central League Dual @ Lincoln',
      date: '2026-12-11',
      startTime: '15:30',
      locationName: 'Lincoln High Track',
      visibilityScope: 'PUBLIC_HUB',
      createdAt: '2026-11-29T08:00:00Z',
      updatedAt: '2026-11-29T08:00:00Z',
    },
  ];

  const samplePackets: MeetDayPacketRecord[] = [
    {
      packetId: 'pkt-valley',
      meetTitle: 'Saturday Valley Classic Invitational',
      meetDate: '2026-12-04',
      laneCount: 8,
      flightSize: 9,
      partitionByDivision: true,
      seedingAuthority: 'EXTERNAL_MEET',
      entries: [],
      updatedAt: '2026-11-29T08:00:00Z',
    },
  ];

  it('anchors season meets strictly to real scheduled MEET events without fabricating phantom today meets', () => {
    const meets = buildCanonicalSeasonMeets(sampleEvents, samplePackets);
    // Excludes PRACTICE on 2026-11-29 and deduplicates packet matching meet-1
    expect(meets).toHaveLength(2);
    expect(meets.map((m) => m.date)).toEqual(['2026-12-04', '2026-12-11']);
    expect(meets[0].packetId).toBe('pkt-valley');

    // Default selected meet on 2026-11-29 is the next scheduled meet (2026-12-04), never phantom 11/29
    const defaultMeet = pickDefaultScheduledMeet(meets, '2026-11-29');
    expect(defaultMeet?.date).toBe('2026-12-04');
    expect(defaultMeet?.title).toBe('Saturday Valley Classic Invitational');

    // Empty schedule returns null instead of inventing a meet
    expect(pickDefaultScheduledMeet([], '2026-11-29')).toBeNull();
  });

  it('renders Meet-Only Calendar highlighting real meet dates and clearly indicating today has no meet', () => {
    const meets = buildCanonicalSeasonMeets(sampleEvents, samplePackets);
    const countMap = new Map<string, number>();
    for (const m of meets) countMap.set(m.date, (countMap.get(m.date) || 0) + 1);

    const grid = buildMeetMonthGrid(2026, 11, countMap, '2026-11-29'); // Dec 2026
    const dec4 = grid.find((c) => c.iso === '2026-12-04');
    const nov29 = grid.find((c) => c.iso === '2026-11-29');
    expect(dec4?.meetCount).toBe(1);
    expect(nov29?.isToday).toBe(true);
    expect(nov29?.meetCount).toBe(0);

    const railHtml = renderToStaticMarkup(
      React.createElement(CoachMeetOnlyCalendarRail, {
        teamId: 'team-1',
        isDemoMode: true,
        todayIso: '2026-11-29',
        meets,
        selectedMeetId: 'meet-1',
        rsvpCountsByEventId: {},
        onSelectMeet: () => {},
        onSaveMeetEvent: async () => undefined,
      })
    );
    expect(railHtml).toContain('Meet Calendar');
    expect(railHtml).toContain('No meet scheduled');
    expect(railHtml).toContain('Saturday Valley Classic Invitational');
    expect(railHtml).toContain('Central League Dual @ Lincoln');
  });

  it('builds Blend 1 Order of Events with athlete names per event and renders Blend 2 Live Timer + Splits Table', () => {
    const entries: MeetEntryRecord[] = [
      {
        id: 'e1',
        athleteId: 'm1',
        athleteName: 'Lucas Alvarez',
        genderDivision: 'M',
        division: 'Varsity',
        eventCode: '1600m',
        seedMark: '4:24.10',
        officialHeat: 1,
        officialLaneOrHip: 'Hip 3',
        eventStartTime: '10:15 AM',
      },
      {
        id: 'e2',
        athleteId: 'm2',
        athleteName: 'Nolan Brooks',
        genderDivision: 'M',
        division: 'Varsity',
        eventCode: '1600m',
        seedMark: '4:28.50',
        officialHeat: 1,
        officialLaneOrHip: 'Hip 7',
        eventStartTime: '10:15 AM',
      },
      {
        id: 'e3',
        athleteId: 'm3',
        athleteName: 'Devon Carter',
        genderDivision: 'M',
        division: 'Varsity',
        eventCode: 'LJ',
        seedMark: "21' 6\"",
        officialFlight: 1,
        eventStartTime: '10:30 AM',
      },
      {
        id: 'e4',
        athleteId: 'm4',
        athleteName: 'Scratched Runner',
        genderDivision: 'M',
        division: 'Varsity',
        eventCode: '1600m',
        seedMark: '4:40.00',
        scratched: true,
      },
    ];

    const queue = buildMeetDayOrderOfEvents({
      entries,
      partitionByDivision: true,
      meetDelayMinutes: 15,
      seedingAuthority: 'EXTERNAL_MEET',
    });

    expect(queue).toHaveLength(2);
    expect(queue[0].kind).toBe('TRACK');
    expect(queue[0].eventCode).toBe('1600m');
    expect(queue[0].scheduledTimeLabel).toBe('10:30 AM'); // +15m delay applied
    expect(queue[0].athletes.map((a) => a.name)).toEqual(['Lucas Alvarez', 'Nolan Brooks']);
    expect(queue[1].kind).toBe('FIELD');
    expect(queue[1].eventCode).toBe('LJ');
    expect(queue[1].athletes.map((a) => a.name)).toEqual(['Devon Carter']);

    const meets = buildCanonicalSeasonMeets(sampleEvents, samplePackets);
    const consoleHtml = renderToStaticMarkup(
      React.createElement(CoachMeetDayConsole, {
        meets,
        selectedMeet: meets[0],
        onSelectMeet: () => {},
        onBackToPlanning: () => {},
        entries,
        partitionByDivision: true,
        meetDelayMinutes: 15,
        seedingAuthority: 'EXTERNAL_MEET',
        activeTeam: null,
        myTeams: [],
        connectedAthletes: [],
        selfProfile: buildCompleteAthleteProfile({}),
        distanceUnit: 'mi',
        complexityTier: 'ESSENTIALS',
        onTeamsUpdated: () => {},
        onSaveStopwatchActivities: () => 0,
        onLaunchStopwatchPreset: () => {},
        onDelegateEventTimer: () => {},
      })
    );

    // Calendar must NOT appear on Meet Day
    expect(consoleHtml).not.toContain('Meet Calendar');
    // Blend 1 Order of Events detail with athlete names (count lives on All (2) filter pill)
    expect(consoleHtml).toContain('Order of Events');
    expect(consoleHtml).toContain('All (2)');
    expect(consoleHtml).toContain('Lucas Alvarez');
    expect(consoleHtml).toContain('Nolan Brooks');
    expect(consoleHtml).toContain('Devon Carter');
    // Blend 2 Live Timer + Save & Next (no empty "No splits yet" rows before splits are recorded)
    expect(consoleHtml).toContain('data-testid="meet-day-live-clock"');
    expect(consoleHtml).toContain('Start Gun');
    expect(consoleHtml).not.toContain('No splits yet');
    expect(consoleHtml).toContain('data-testid="meet-day-save-next-btn"');
  });

  it('keeps Training Plan completely isolated from Meet Entries/Heats and constrains Coach desktop width', () => {
    const trainingPlanSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/CoachTrainingPlanView.tsx'),
      'utf8'
    );
    expect(trainingPlanSrc).toContain('data-testid="coach-training-plan-view"');
    expect(trainingPlanSrc).not.toContain('MeetDayHeatAndFlightModal');
    expect(trainingPlanSrc).not.toContain('ScholasticRelayAndTopTimesPanel');

    const coachWsSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/CoachWorkspaceView.tsx'),
      'utf8'
    );
    expect(coachWsSrc).toContain('max-w-[1200px] mx-auto');
    expect(coachWsSrc).toContain("subTab === 'TRAINING_PLAN'");
  });
});
