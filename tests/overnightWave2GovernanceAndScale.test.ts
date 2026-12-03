import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildEmergencyIceBinderHtml,
  memberHasEmergencyIce,
} from '../src/utils/emergencyIceBinderHelper';
import { formatRaceTimingBadgeLabel } from '../src/utils/raceTimingBadge';
import {
  extractTeamIdFromConsentToken,
  mintScopedParentConsentToken,
} from '../server/teamStoreCore.ts';
import {
  acknowledgeParentConsent,
  claimTeamJoinInvite,
  createTeamForCoach,
  updateTeamBranding,
} from '../server/teamService.ts';
import { upsertTeamEvent } from '../server/teamEventsService.ts';
import { buildSampleDemoCoachSquad } from '../src/data/sampleDemoData';
import { buildDemoTeamEventsState } from '../src/hooks/useTeamEvents';

const ROOT = process.cwd();

describe('Overnight Wave 2: AD Governance/ICE/FERPA, Coach Meets/Roster De-Clutter & Backend Scale', () => {
  it('generates an escaped full-team Emergency ICE Binder and detects missing ICE contacts', () => {
    const squad = buildSampleDemoCoachSquad('2026-04-12');
    const html = buildEmergencyIceBinderHtml(squad);
    expect(html).toContain('Emergency ICE &amp; Safeguarding Binder');
    expect(html).toContain('FERPA CONFIDENTIAL');
    expect(html).toContain('Maya Chen');
    expect(html).toContain('MISSING ICE CONTACT');

    const withIce = {
      ...squad.memberships[0],
      emergencyContact: { name: 'Pat Chen', phone: '408-555-0199', relationship: 'Mother' },
    };
    expect(memberHasEmergencyIce(withIce)).toBe(true);
    const withoutIce = {
      ...squad.memberships[0],
      emergencyContact: undefined,
      guardians: [{ name: 'Pat Chen', email: 'pat@example.com' }],
    };
    expect(memberHasEmergencyIce(withoutIce)).toBe(false);
  });

  it('enforces FERPA Photo Opt-Out Album Attestation when team policy requires it', async () => {
    const suffix = Date.now();
    const coachSid = `coach_ferpa_${suffix}`;
    const athSid = `ath_ferpa_${suffix}`;

    const team = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: 'https://meetready.app',
      name: 'Lincoln High Track',
      orgType: 'HIGH_SCHOOL',
      primarySport: 'Running',
      coachDisplayName: 'Coach Morales',
    });

    await claimTeamJoinInvite({
      callerSid: athSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: team.brand.joinCode,
      athleteName: 'Sam Rivera',
      athleteEmail: `sam_${suffix}@school.edu`,
      birthYear: 2010,
      parentGuardianEmail: `parent_${suffix}@example.com`,
    });

    // Enable AD FERPA photo attestation policy
    const updatedBrand = await updateTeamBranding({
      callerSid: coachSid,
      teamId: team.brand.teamId,
      originUrl: 'https://meetready.app',
      updates: { requirePhotoOptOutAlbumAttestation: true },
    });
    expect(updatedBrand?.brand.requirePhotoOptOutAlbumAttestation).toBe(true);

    // Mark athlete photoReleaseOptOut via updateTeamMemberPhotoRelease
    const { updateTeamMemberPhotoRelease } = await import(
      '../server/teamWorkoutAndGovernanceService.ts'
    );
    const samMem = updatedBrand!.memberships.find((m) => m.invitedName === 'Sam Rivera')!;
    await updateTeamMemberPhotoRelease({
      callerSid: coachSid,
      teamId: team.brand.teamId,
      membershipId: samMem.membershipId,
      photoReleaseOptOut: true,
      originUrl: 'https://meetready.app',
    });

    // Attempting to attach a PUBLIC_HUB album without attestation is blocked with 400
    const blocked = await upsertTeamEvent({
      callerSid: coachSid,
      teamId: team.brand.teamId,
      input: {
        title: 'League Dual Meet',
        eventType: 'MEET',
        date: '2026-04-18',
        visibilityScope: 'PUBLIC_HUB',
        curatedAlbumLinks: [
          {
            id: 'alb_1',
            label: 'Meet Photos',
            url: 'https://photos.app.goo.gl/example123',
            visibility: 'PUBLIC_HUB',
          },
        ],
      },
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(400);
    expect(blocked.error).toContain('FERPA Photo Attestation required');
    expect(blocked.error).toContain('Sam Rivera');

    // With explicit attestation, save succeeds!
    const attested = await upsertTeamEvent({
      callerSid: coachSid,
      teamId: team.brand.teamId,
      input: {
        title: 'League Dual Meet',
        eventType: 'MEET',
        date: '2026-04-18',
        visibilityScope: 'PUBLIC_HUB',
        photoOptOutAttested: true,
        curatedAlbumLinks: [
          {
            id: 'alb_1',
            label: 'Meet Photos',
            url: 'https://photos.app.goo.gl/example123',
            visibility: 'PUBLIC_HUB',
          },
        ],
      },
    });
    expect(attested.ok).toBe(true);
    expect(attested.photoReleaseOptOutNames).toContain('Sam Rivera');
  });

  it('mints team-scoped O(1) parent consent tokens and resolves them directly', async () => {
    const token = mintScopedParentConsentToken('tm_abc123def456');
    expect(token.startsWith('tm_abc123def456__')).toBe(true);
    expect(extractTeamIdFromConsentToken(token)).toBe('tm_abc123def456');
    expect(extractTeamIdFromConsentToken('legacyUnscopedToken123')).toBeNull();

    // Verify end-to-end consent ack works with scoped token
    const suffix = Date.now();
    const coachSid = `coach_tok_${suffix}`;
    const athSid = `ath_tok_${suffix}`;
    const team = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: 'https://meetready.app',
      name: 'Westmont High XC',
      orgType: 'HIGH_SCHOOL',
      primarySport: 'Running',
      coachDisplayName: 'Coach Lee',
    });
    const joinRes = await claimTeamJoinInvite({
      callerSid: athSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: team.brand.joinCode,
      athleteName: 'Alex Kim',
      athleteEmail: `alex_${suffix}@school.edu`,
      birthYear: 2010,
      parentGuardianEmail: `mom_${suffix}@example.com`,
    });
    const alexMem = joinRes.summary?.memberships.find((m) => m.invitedName === 'Alex Kim')!;
    const { issueOrResendParentConsentLink } = await import('../server/teamLifecycleService.ts');
    const linkRes = await issueOrResendParentConsentLink({
      callerSid: coachSid,
      teamId: team.brand.teamId,
      membershipId: alexMem.membershipId,
      originUrl: 'https://meetready.app',
    });
    expect(linkRes.ok).toBe(true);
    const parsedToken = new URL(linkRes.consentUrl!).searchParams.get('token')!;
    expect(extractTeamIdFromConsentToken(parsedToken)).toBe(team.brand.teamId);

    const ack = await acknowledgeParentConsent(parsedToken);
    expect(ack.ok).toBe(true);
    expect(ack.athleteName).toBe('Alex Kim');
  });

  it('delivers realistic event-appropriate demo seeds, after-school timestamps, actual Saturday Valley Classic date, and lazy sample data', () => {
    const squad = buildSampleDemoCoachSquad('2026-04-12');
    const findAth = (name: string) => squad.memberships.find((m) => m.invitedName === name);
    expect(findAth('Mateo Flores')?.seedMarkOrFtp).toContain('110mH');
    expect(findAth('Hannah Kim')?.seedMarkOrFtp).toContain('LJ');
    expect(findAth('Devon Carter')?.seedMarkOrFtp).toContain('200m');
    expect(findAth('Chloe Okafor')?.seedMarkOrFtp).toContain('PV');
    expect(findAth('Liam Gallagher')?.seedMarkOrFtp).toContain('SP');

    // Demo coach messages must be realistic local daytime (14:00-17:00), never 1:00 AM
    for (const msg of squad.teamMessages || []) {
      const hr = new Date(msg.createdAt).getHours();
      expect(hr).toBeGreaterThanOrEqual(13);
      expect(hr).toBeLessThanOrEqual(17);
    }

    // Saturday Valley Classic Invitational must land on an actual Saturday (day === 6)
    const demoEvents = buildDemoTeamEventsState(squad, '2026-12-02');
    const valleyMeet = demoEvents.events.find((e) => /Valley Classic/i.test(e.title));
    expect(valleyMeet).toBeTruthy();
    const [y, m, d] = valleyMeet!.date.split('-').map(Number);
    expect(new Date(y, m - 1, d).getDay()).toBe(6);

    // Sample Demo dataset must be dynamically imported, never statically bundled in initial load
    const hookSrc = fs.readFileSync(
      path.join(ROOT, 'src/hooks/useSampleDemoWorkspace.ts'),
      'utf8'
    );
    expect(hookSrc).not.toContain("from '../data/sampleDemoData'");
    expect(hookSrc).toContain("import('../data/sampleDemoData')");

    // Audit log table + ICE Binder + Step 1 cap contracts
    const rosterSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/team/TeamRosterAndAuditSection.tsx'),
      'utf8'
    );
    expect(rosterSrc).toContain('data-testid="roster-print-ice-binder-btn"');
    expect(rosterSrc).toContain('data-testid="audit-log-export-csv-btn"');
    expect(rosterSrc).toContain('data-testid="roster-missing-ice-pill"');
    expect(rosterSrc).toContain('data-testid="roster-photo-optout-pill"');

    const step1Src = fs.readFileSync(
      path.join(ROOT, 'src/components/coach/planner/MeetPlannerStepOneRoster.tsx'),
      'utf8'
    );
    expect(step1Src).toContain('data-testid="step1-show-all-athletes-btn"');
    expect(step1Src).toContain('disabled={injured && !isEntered}');
  });

  it('closes Post-Re-Audit P0s: unlinked parent broadcast/GPS fence, clean race badges without undefined, guardian ICE fallback, and realistic demo ICE/FERPA counts', async () => {
    // 1. formatRaceTimingBadgeLabel never prints "undefined" when platform is omitted
    const badge = formatRaceTimingBadgeLabel({
      eventLabel: '2.95 mi XC',
      fatTimeSecs: 1122.4,
      displayFatTime: '18:42.4',
    } as never);
    expect(badge).not.toContain('undefined');
    expect(badge).toBe('18:42.4 FAT · Official');

    // 2. ICE Binder uses guardian phone fallback when emergencyContact is absent (matching memberHasEmergencyIce)
    const squad = buildSampleDemoCoachSquad('2026-04-12');
    const missingIce = squad.memberships.filter(
      (m) => m.role === 'ATHLETE' && !memberHasEmergencyIce(m)
    );
    const photoOptOut = squad.memberships.filter(
      (m) => m.role === 'ATHLETE' && Boolean(m.photoReleaseOptOut)
    );
    expect(missingIce.length).toBe(4);
    expect(photoOptOut.length).toBe(3);

    const guardianPhoneOnlyTeam = {
      ...squad,
      memberships: [
        {
          ...squad.memberships.find((m) => m.role === 'ATHLETE')!,
          emergencyContact: undefined,
          guardians: [{ name: 'Pat Chen', phone: '408-555-9999', email: 'pat@example.com' }],
        },
      ],
    };
    const guardianHtml = buildEmergencyIceBinderHtml(guardianPhoneOnlyTeam);
    expect(guardianHtml).toContain('Parent/Guardian ICE');
    expect(guardianHtml).toContain('408-555-9999');
    expect(guardianHtml).not.toContain('MISSING ICE CONTACT');

    // 3. Unlinked PARENT_FOLLOWER cannot see broadcastWorkouts or practiceVenues GPS coordinates
    const suffix = Date.now();
    const coachSid = `coach_fence_${suffix}`;
    const unlinkedParentSid = `par_fence_${suffix}`;
    const team = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: 'https://meetready.app',
      name: 'Oak Creek XC',
      orgType: 'HIGH_SCHOOL',
      primarySport: 'Running',
      coachDisplayName: 'Coach Rivera',
    });
    await updateTeamBranding({
      callerSid: coachSid,
      teamId: team.brand.teamId,
      originUrl: 'https://meetready.app',
      updates: {
        practiceVenues: [
          {
            id: 'v1',
            name: 'Secret Trailhead',
            category: 'XC_COURSE',
            latitude: 37.3382,
            longitude: -121.8863,
            radiusMeters: 250,
            enabled: true,
          },
        ],
      },
    });
    const unlinkedJoin = await claimTeamJoinInvite({
      callerSid: unlinkedParentSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: team.brand.joinCode,
      joinRole: 'PARENT_FOLLOWER',
      athleteName: 'Stranger Parent',
      athleteEmail: `stranger_${suffix}@example.com`,
      studentName: 'Unknown Student',
    });
    expect(unlinkedJoin.ok).toBe(true);
    expect(unlinkedJoin.summary?.broadcastWorkouts).toEqual([]);
    expect(unlinkedJoin.summary?.brand.practiceVenues).toBeUndefined();
  });
});
