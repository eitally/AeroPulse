import { describe, it, expect, afterAll } from 'vitest';
import {
  generateHyTekHy3File,
  computeHyTekHy3Checksum,
} from '../src/physiology/meetDayOpsEngine.ts';
import {
  isHyTekHy3Text,
  parseHyTekHy3File,
  parseIcsCalendarToMeets,
} from '../src/utils/athleticNetAndTfrrsEngine.ts';
import { buildTimedTeamCalendarIcs } from '../server/teamCalendarIcs.ts';
import { getRaceEventSplitConfig } from '../src/utils/splitTimeFormat.ts';
import {
  SCHOOL_ACCENT_PRESETS,
  computeSchoolThemeTokens,
} from '../src/utils/teamThemeEngine.ts';
import {
  createTeamForCoach,
  claimTeamJoinInvite,
  listTeamsForUser,
} from '../server/teamService.ts';
import { removeTeamFromDirectoryAndVault } from '../server/teamLifecycleService.ts';
import {
  listTeamInjuryCases,
  upsertTeamInjuryCase,
} from '../server/teamInjuryService.ts';
import { upsertTeamEvent } from '../server/teamEventsService.ts';
import { findOrCreateUser } from '../server/authService.ts';

function hexContrastRatio(hex1: string, hex2: string): number {
  const lum = (hex: string): number => {
    const clean = hex.trim().replace(/^#/, '');
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const f = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const l1 = lum(hex1);
  const l2 = lum(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('MEE-33 Pre-Launch Expert Panel P0 Remediations', () => {
  const createdTeamIds: string[] = [];

  afterAll(async () => {
    for (const tid of createdTeamIds) {
      await removeTeamFromDirectoryAndVault(tid).catch(() => undefined);
    }
  });

  it('round-trips Hy-Tek .hy3 Track & Field export through parseHyTekHy3File with valid 1-indexed checksums', () => {
    const hy3 = generateHyTekHy3File({
      meetTitle: 'Metro League Championship',
      meetDate: '2026-05-09',
      teamCode: 'LINC',
      teamName: 'Lincoln High School',
      entries: [
        {
          id: 'e1',
          athleteId: 'a1',
          athleteName: 'Maya Patel',
          genderDivision: 'F',
          division: 'Varsity',
          graduationYear: 2027,
          eventCode: '1600m',
          seedMark: '5:08.42',
        },
        {
          id: 'e2',
          athleteId: 'a2',
          athleteName: 'Devon Carter',
          genderDivision: 'M',
          division: 'Varsity',
          graduationYear: 2026,
          eventCode: 'LJ',
          seedMark: '21-04.50',
        },
        {
          id: 'r1',
          athleteId: 'a1',
          athleteName: 'Maya Patel',
          genderDivision: 'F',
          division: 'Varsity',
          graduationYear: 2027,
          eventCode: '4x400m',
          seedMark: '4:02.10',
          relayTeamCode: 'A',
          relayLegOrder: 1,
        },
        {
          id: 'r2',
          athleteId: 'a3',
          athleteName: 'Elena Vance',
          genderDivision: 'F',
          division: 'Varsity',
          graduationYear: 2028,
          eventCode: '4x400m',
          seedMark: '4:02.10',
          relayTeamCode: 'A',
          relayLegOrder: 2,
        },
      ],
    });

    expect(isHyTekHy3Text(hy3)).toBe(true);
    const lines = hy3.split('\r\n').filter(Boolean);
    expect(lines.every((l) => l.length === 130)).toBe(true);
    for (const line of lines) {
      expect(line.slice(128, 130)).toBe(computeHyTekHy3Checksum(line.slice(0, 128)));
    }
    expect(lines.some((l) => l.startsWith('E1'))).toBe(true);
    expect(lines.some((l) => l.startsWith('F1'))).toBe(true);
    expect(lines.some((l) => l.startsWith('F3'))).toBe(true);
    expect(lines.some((l) => l.startsWith('E2') || l.startsWith('F2'))).toBe(false);

    const parsed = parseHyTekHy3File(hy3);
    expect(parsed.athletes.length).toBeGreaterThanOrEqual(3);
    expect(parsed.athletes.some((a) => a.name.includes('Patel'))).toBe(true);
    expect(parsed.entries.some((e) => e.eventCode === '1600m')).toBe(true);
    expect(parsed.entries.some((e) => e.eventCode === 'LJ')).toBe(true);
    expect(parsed.entries.some((e) => e.eventCode === '4x400m')).toBe(true);
  });

  it('emits RFC 5545 VTIMEZONE blocks in team ICS feeds and parses UTC Z timestamps cleanly', () => {
    const ics = buildTimedTeamCalendarIcs({
      teamName: 'Oak Grove Track',
      shortName: 'OGHS',
      timezone: 'America/New_York',
      events: [
        {
          uid: 'evt-1@meetready.app',
          title: 'Metro League Dual',
          date: '2026-04-18',
          startTime: '15:30',
          endTime: '18:30',
          locationName: 'Oak Grove Stadium',
        },
      ],
    });
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain('TZID:America/New_York');
    expect(ics).toContain('END:VTIMEZONE');

    const utcIcs = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'X-WR-TIMEZONE:America/New_York',
      'BEGIN:VEVENT',
      'SUMMARY:Twilight Invitational',
      'DTSTART:20260418T193000Z',
      'DTEND:20260418T220000Z',
      'LOCATION:Lincoln Stadium',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const parsedEvents = parseIcsCalendarToMeets(utcIcs);
    expect(parsedEvents).toHaveLength(1);
    expect(parsedEvents[0]?.date).toBe('2026-04-18');
    expect(parsedEvents[0]?.scheduledTime).toBe('15:30');
  });

  it('provides exact Mile (1609m) and 4-leg Relay (4x200m, DMR, 4x400m) split configurations', () => {
    const mile = getRaceEventSplitConfig('Mile');
    expect(mile.distanceMeters).toBe(1609);
    expect(mile.maxSplits).toBe(4);
    expect(mile.firstLapMeters).toBe(409);

    const r4x2 = getRaceEventSplitConfig('4x200m');
    expect(r4x2.isRelay).toBe(true);
    expect(r4x2.distanceMeters).toBe(800);
    expect(r4x2.legDistancesMeters).toEqual([200, 200, 200, 200]);

    const dmr = getRaceEventSplitConfig('DMR');
    expect(dmr.isRelay).toBe(true);
    expect(dmr.legDistancesMeters).toEqual([1200, 400, 800, 1600]);
  });

  it('guarantees WCAG 2.1 AA >= 4.5:1 contrast across all 12 school theme presets plus bright gold custom hex', () => {
    const candidates = [
      ...SCHOOL_ACCENT_PRESETS.map((p) => p.lightHex),
      '#FFD700',
      '#00FFCC',
      '#111111',
    ];
    for (const hex of candidates) {
      const tokens = computeSchoolThemeTokens(hex);
      expect(
        hexContrastRatio(tokens.accentLight, tokens.accentLightInk),
        `light fill/ink for ${hex}`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentDark, tokens.accentDarkInk),
        `dark fill/ink for ${hex}`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentTextLight, '#EDE9DF'),
        `light surface text for ${hex}`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentTextDark, '#1A1D1B'),
        `dark surface text for ${hex}`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentDarkInstrument, '#141514'),
        `dark instrument stroke for ${hex}`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('enforces cross-athlete injury isolation, non-staff clearance lock, and server-side meet publish RBAC + auto-announce', async () => {
    const nonce = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const coachUser = await findOrCreateUser('magic_link', `coach.${nonce}@meetready.test`, {
      email: `coach.${nonce}@meetready.test`,
      name: 'Coach Morales',
    });
    const athAUser = await findOrCreateUser('magic_link', `atha.${nonce}@meetready.test`, {
      email: `atha.${nonce}@meetready.test`,
      name: 'Athlete Alpha',
    });
    const athBUser = await findOrCreateUser('magic_link', `athb.${nonce}@meetready.test`, {
      email: `athb.${nonce}@meetready.test`,
      name: 'Athlete Beta',
    });
    const coachSid = coachUser.id;
    const athASid = athAUser.id;
    const athBSid = athBUser.id;

    const created = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: 'https://meetready.app',
      name: `MEE33 Test High ${nonce}`,
      orgType: 'HIGH_SCHOOL',
      coachDisplayName: 'Coach Morales',
    });
    const teamId = created.brand.teamId;
    createdTeamIds.push(teamId);

    const joinA = await claimTeamJoinInvite({
      callerSid: athASid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      athleteName: 'Athlete Alpha',
      athleteEmail: `atha.${nonce}@meetready.test`,
      birthMonthYear: '2007-04',
    });
    const joinB = await claimTeamJoinInvite({
      callerSid: athBSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      athleteName: 'Athlete Beta',
      athleteEmail: `athb.${nonce}@meetready.test`,
      birthMonthYear: '2007-05',
    });

    const memA = joinA.summary?.memberships.find((m) => m.userSid === athASid)?.membershipId || '';
    const memB = joinB.summary?.memberships.find((m) => m.userSid === athBSid)?.membershipId || '';
    expect(memA).toBeTruthy();
    expect(memB).toBeTruthy();

    // Coach marks Athlete A OUT / REST
    const staffInjury = await upsertTeamInjuryCase({
      callerSid: coachSid,
      teamId,
      originUrl: 'https://meetready.app',
      input: {
        membershipId: memA,
        bodyRegion: 'HAMSTRING',
        severity: 'HIGH',
        rtpStage: 'OUT',
        restrictions: 'No track spikes or speed work for 7 days',
        coachGuidance: 'Left hamstring strain — rest 7 days',
        reportedBySource: 'COACH',
      },
    });
    expect(staffInjury.ok).toBe(true);
    const caseId = staffInjury.injuryCase?.id || '';
    expect(caseId).toBeTruthy();

    // Direct staff list endpoint rejects athletes with 403
    const athBStaffList = await listTeamInjuryCases({ callerSid: athBSid, teamId });
    expect(athBStaffList.ok).toBe(false);
    expect(athBStaffList.status).toBe(403);

    // Athlete B MUST NOT see Athlete A's injury case in projected team summary or upsert response
    const athBTeams = await listTeamsForUser(athBSid, 'https://meetready.app');
    const athBTeam = athBTeams.find((t) => t.brand.teamId === teamId);
    expect((athBTeam?.injuryCases || []).some((c) => c.id === caseId)).toBe(false);

    // Athlete A sees their own case in projected team summary
    const athATeams = await listTeamsForUser(athASid, 'https://meetready.app');
    const athATeam = athATeams.find((t) => t.brand.teamId === teamId);
    expect((athATeam?.injuryCases || []).some((c) => c.id === caseId)).toBe(true);

    // Athlete A cannot self-clear a staff REST case; instead records pendingClearanceNote
    const selfClearAttempt = await upsertTeamInjuryCase({
      callerSid: athASid,
      teamId,
      originUrl: 'https://meetready.app',
      input: {
        id: caseId,
        membershipId: memA,
        bodyRegion: 'HAMSTRING',
        severity: 'LOW',
        rtpStage: 'CLEARED',
        restrictions: 'Feels totally fine now!',
        coachGuidance: 'Feels totally fine now!',
        reportedBySource: 'ATHLETE',
      },
    });
    expect(selfClearAttempt.ok).toBe(true);
    expect(selfClearAttempt.injuryCase?.severity).toBe('HIGH');
    expect(selfClearAttempt.injuryCase?.rtpStage).toBe('OUT');
    expect(selfClearAttempt.injuryCase?.pendingClearanceNote).toContain('Feels totally fine');

    // Head coach publishes a meet with publishAndAnnounce: true -> stamps publishedAt & dispatches MEET_LOGISTICS announcement
    const publishedMeet = await upsertTeamEvent({
      callerSid: coachSid,
      teamId,
      originUrl: 'https://meetready.app',
      input: {
        title: 'League Championship Meet',
        eventType: 'MEET',
        date: '2026-05-15',
        startTime: '15:00',
        locationName: 'Metro Stadium',
        headCoachOverride: true,
        publishAndAnnounce: true,
      },
    });
    expect(publishedMeet.ok).toBe(true);
    expect(publishedMeet.event?.publishedAt).toBeTruthy();
    expect(publishedMeet.event?.publishedByName).toBe('Coach Morales');
    expect(publishedMeet.event?.headCoachOverride).toBe(true);

    const coachTeams = await listTeamsForUser(coachSid, 'https://meetready.app');
    const updatedTeam = coachTeams.find((t) => t.brand.teamId === teamId);
    expect(
      (updatedTeam?.announcements || []).some(
        (a) => a.category === 'MEET_LOGISTICS' && a.title.includes('League Championship Meet')
      )
    ).toBe(true);
  });
});
