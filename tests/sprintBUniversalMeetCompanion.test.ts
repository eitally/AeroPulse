import { describe, it, expect, afterAll } from 'vitest';
import express from 'express';
import {
  parseUniversalMeetProgram,
  buildSampleUniversalMeetProgram,
} from '../src/physiology/universalMeetParser.ts';
import {
  projectPublicMeetCompanionPayload,
  publishPublicMeetCompanion,
  getPublicMeetCompanionBySlug,
  updatePublicMeetLiveStatus,
} from '../server/publicMeetService.ts';
import { createOgPreviewRouter } from '../server/routers/ogPreviewRouter.ts';
import { findOrCreateUser } from '../server/authService.ts';
import { createTeamForCoach, claimTeamJoinInvite } from '../server/teamService.ts';
import { removeTeamFromDirectoryAndVault } from '../server/teamLifecycleService.ts';
import type { PublicMeetProgramPayload } from '../src/types.ts';

describe('Sprint B — Universal Meet Companion (/meet/:slug)', () => {
  const createdTeamIds: string[] = [];

  afterAll(async () => {
    for (const tid of createdTeamIds) {
      await removeTeamFromDirectoryAndVault(tid).catch(() => undefined);
    }
  });

  it('parses ALL attending schools from multi-school FinishLynx lynx.evt, Hy-Tek, and AthleticLIVE pipe heat sheets', () => {
    const evtText = [
      '12,1,1,Girls 1600m Run Varsity,10:00 AM',
      ',401,1,Lin,Maya,Willow Glen HS',
      ',402,2,Reyes,Sofia,Northview HS',
      ',403,3,Kim,Hannah,Lincoln HS',
      '24,1,1,Boys 4x400m Relay Varsity,2:15 PM',
      ",801,4,Northview HS 'A',,Northview HS",
      ",802,5,Oak Grove HS 'A',,Oak Grove HS",
    ].join('\n');

    const program = parseUniversalMeetProgram(evtText, {
      meetTitle: 'Metro 4-School Invitational',
      meetDate: '2026-04-25',
      venueName: 'Northview Stadium',
      timingCompanyName: 'Bay Area FAT Timing',
    });

    expect(program.schools).toEqual(['Lincoln HS', 'Northview HS', 'Oak Grove HS', 'Willow Glen HS']);
    expect(program.participantCount).toBe(5);
    expect(program.heats.length).toBe(2);
    const mileHeat = program.heats.find((h) => h.eventCode === '1600m');
    expect(mileHeat?.participants.find((p) => p.athleteName.includes('Reyes'))?.bibNumber).toBe('402');
    expect(mileHeat?.participants.find((p) => p.athleteName.includes('Reyes'))?.schoolName).toBe('Northview HS');

    const pipeText = [
      'Boys 800m Varsity',
      'Devon Carter | Willow Glen HS | 1:58.40 | H1 | L4',
      'Liam Gallagher | Northview HS | 1:59.10 | H1 | L5',
    ].join('\n');
    const pipeProg = parseUniversalMeetProgram(pipeText, { meetTitle: 'Pipe Test Invite' });
    expect(pipeProg.schools).toEqual(['Northview HS', 'Willow Glen HS']);
    expect(pipeProg.participantCount).toBe(2);
  });

  it('strictly enforces FERPA/COPPA/SafeSport directory allowlist and strips bus times, emails, phones, ICE, injury, weight, and unsafe URLs', () => {
    const sample = buildSampleUniversalMeetProgram();
    const poisoned = {
      ...sample,
      liveResultsUrl: 'javascript:alert(1)',
      busDepartureTime: '14:15',
      joinCode: 'SECRET-JOIN',
      ownerTeamId: 'team_secret_123',
      heats: sample.heats.map((h) => ({
        ...h,
        participants: h.participants.map((p) => ({
          ...p,
          email: 'minor@school.edu',
          phone: '555-0199',
          birthMonthYear: '2011-05',
          parentGuardianEmail: 'mom@example.com',
          emergencyContact: { name: 'Dad', phone: '555-0100' },
          privateClinicalNotes: 'Hamstring tear',
          weightKg: 54,
          membershipId: 'mem_secret_99',
          stravaActivityId: '999999',
        })),
      })),
    } as unknown as PublicMeetProgramPayload;

    const clean = projectPublicMeetCompanionPayload(poisoned);
    const serialized = JSON.stringify(clean);
    expect(clean.liveResultsUrl).toBeUndefined();
    expect(serialized).not.toContain('javascript:');
    expect(serialized).not.toContain('14:15');
    expect(serialized).not.toContain('SECRET-JOIN');
    expect(serialized).not.toContain('minor@school.edu');
    expect(serialized).not.toContain('555-0199');
    expect(serialized).not.toContain('2011-05');
    expect(serialized).not.toContain('mom@example.com');
    expect(serialized).not.toContain('Hamstring tear');
    expect(serialized).not.toContain('weightKg');
    expect(serialized).not.toContain('mem_secret_99');
    expect(serialized).not.toContain('stravaActivityId');
  });

  it('enforces coach RBAC on publishPublicMeetCompanion, live status updates, and cross-team slug protection, and serves noindex OG metadata on /meet/:slug', async () => {
    const nonce = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const coachA = await findOrCreateUser('magic_link', `coacha.${nonce}@meetready.test`, {
      email: `coacha.${nonce}@meetready.test`,
      name: 'Coach Alvarez',
    });
    const coachB = await findOrCreateUser('magic_link', `coachb.${nonce}@meetready.test`, {
      email: `coachb.${nonce}@meetready.test`,
      name: 'Coach Rivera',
    });
    const athlete = await findOrCreateUser('magic_link', `ath.${nonce}@meetready.test`, {
      email: `ath.${nonce}@meetready.test`,
      name: 'Maya Lin',
    });

    const teamA = await createTeamForCoach({
      callerSid: coachA.id,
      originUrl: 'https://meetready.app',
      name: `Willow Glen ${nonce}`,
      orgType: 'HIGH_SCHOOL',
      coachDisplayName: 'Coach Alvarez',
    });
    const teamB = await createTeamForCoach({
      callerSid: coachB.id,
      originUrl: 'https://meetready.app',
      name: `Northview ${nonce}`,
      orgType: 'HIGH_SCHOOL',
      coachDisplayName: 'Coach Rivera',
    });
    createdTeamIds.push(teamA.brand.teamId, teamB.brand.teamId);

    await claimTeamJoinInvite({
      callerSid: athlete.id,
      originUrl: 'https://meetready.app',
      codeOrSlug: teamA.brand.joinCode,
      athleteName: 'Maya Lin',
      athleteEmail: athlete.email,
      birthMonthYear: '2007-04',
    });

    const meetSlug = `spring-invite-${nonce}`;

    // Athlete cannot publish public meet
    const athAttempt = await publishPublicMeetCompanion({
      callerSid: athlete.id,
      teamId: teamA.brand.teamId,
      input: {
        slug: meetSlug,
        meetTitle: 'Spring Invite',
        meetDate: '2026-04-25',
        rawHeatSheetText: '12,1,1,Girls 1600m,10:00 AM\n,401,1,Lin,Maya,Willow Glen HS',
      },
    });
    expect(athAttempt.ok).toBe(false);
    expect(athAttempt.status).toBe(403);

    // Coach A publishes successfully
    const pub = await publishPublicMeetCompanion({
      callerSid: coachA.id,
      teamId: teamA.brand.teamId,
      input: {
        slug: meetSlug,
        meetTitle: 'Spring Classic Invitational',
        meetDate: '2026-04-25',
        venueName: 'Westmont Track',
        timingCompanyName: 'Bay Area FAT',
        liveResultsUrl: 'https://live.athletic.net/meets/spring-classic',
        rawHeatSheetText:
          '12,1,1,Girls 1600m,10:00 AM\n,401,1,Lin,Maya,Willow Glen HS\n,402,2,Reyes,Sofia,Northview HS',
      },
    });
    expect(pub.ok).toBe(true);
    expect(pub.meet?.schools).toEqual(['Northview HS', 'Willow Glen HS']);

    // Coach B cannot hijack Coach A's slug
    const hijack = await publishPublicMeetCompanion({
      callerSid: coachB.id,
      teamId: teamB.brand.teamId,
      input: {
        slug: meetSlug,
        meetTitle: 'Hijacked Meet',
        meetDate: '2026-04-25',
        rawHeatSheetText: '12,1,1,Girls 1600m,10:00 AM\n,402,2,Reyes,Sofia,Northview HS',
      },
    });
    expect(hijack.ok).toBe(false);
    expect(hijack.status).toBe(409);

    // Coach A updates live rolling status
    const statusUpd = await updatePublicMeetLiveStatus({
      callerSid: coachA.id,
      slug: meetSlug,
      meetDelayMinutes: 15,
      nowOnTrackLabel: 'Girls 1600m · Heat 1',
      firstCallLabel: 'Boys 400m · Heat 1',
    });
    expect(statusUpd.ok).toBe(true);
    expect(statusUpd.meet?.meetDelayMinutes).toBe(15);
    expect(statusUpd.meet?.nowOnTrackLabel).toBe('Girls 1600m · Heat 1');

    // Public read resolves cleanly
    const fetched = await getPublicMeetCompanionBySlug(meetSlug);
    expect(fetched?.meetTitle).toBe('Spring Classic Invitational');
    expect(fetched?.meetDelayMinutes).toBe(15);

    // OG preview route serves X-Robots-Tag: noindex, nofollow and escaped meet metadata
    const app = express();
    app.use(
      createOgPreviewRouter({
        loadPublicMeet: async () => fetched,
        htmlShell:
          '<!doctype html><html><head><title>MeetReady</title><meta property="og:title" content="MeetReady" /><meta name="description" content="desc" /></head><body></body></html>',
      })
    );
    const server = await new Promise<import('http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = server.address() as import('net').AddressInfo;
      const resp = await fetch(`http://127.0.0.1:${addr.port}/meet/${meetSlug}`);
      expect(resp.status).toBe(200);
      expect(resp.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      const html = await resp.text();
      expect(html).toContain('Spring Classic Invitational');
      expect(html).not.toContain('coacha.');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
