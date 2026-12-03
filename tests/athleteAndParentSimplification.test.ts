import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  approveParentChildLink,
  claimTeamJoinInvite,
  createTeamForCoach,
  listTeamsForUser,
} from '../server/teamService.ts';

describe('MEE-39: Athlete & Parent Experience Simplification + FERPA-Safe Parent QR Join', () => {
  it('auto-links a parent immediately via /join when verified email matches student guardian email, and queues coach approval when unverified (zero minor PII leakage)', async () => {
    const coachSid = `coach_mee39_${Date.now()}`;
    const athleteSid = `ath_mee39_${Date.now()}`;
    const verifiedParentSid = `par_verified_${Date.now()}`;
    const unverifiedParentSid = `par_pending_${Date.now()}`;
    const otherAthleteSid = `ath_other_${Date.now()}`;

    const created = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: 'https://meetready.app',
      name: 'Oakridge High School Cross Country',
      orgType: 'HIGH_SCHOOL',
      primarySport: 'Running',
      programDiscipline: 'CROSS_COUNTRY',
      coachDisplayName: 'Coach Rivera',
    });

    // 1. Minor student-athlete joins with parent email mom@oakridge.test
    const athJoin = await claimTeamJoinInvite({
      callerSid: athleteSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      joinRole: 'ATHLETE',
      athleteName: 'Maya Chen',
      athleteEmail: 'maya@oakridge.test',
      birthMonthYear: '2010-05',
      graduationYear: 2028,
      parentGuardianEmail: 'mom@oakridge.test',
    });
    expect(athJoin.ok).toBe(true);
    const mayaMemId = athJoin.summary!.myMembershipId;

    // 2. Verified parent (mom@oakridge.test) joins via QR code as PARENT_FOLLOWER -> INSTANT auto-link
    const verifiedParentJoin = await claimTeamJoinInvite({
      callerSid: verifiedParentSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      joinRole: 'PARENT_FOLLOWER',
      athleteName: 'Lisa Chen',
      athleteEmail: 'mom@oakridge.test',
      studentName: 'Maya Chen',
    });
    expect(verifiedParentJoin.ok).toBe(true);
    expect(verifiedParentJoin.summary?.myRole).toBe('PARENT_FOLLOWER');
    expect(verifiedParentJoin.summary?.myLinkedChildMembershipIds).toEqual([mayaMemId]);
    const verifiedParentMem = verifiedParentJoin.summary?.memberships.find(
      (m) => m.membershipId === verifiedParentJoin.summary?.myMembershipId
    );
    expect(verifiedParentMem?.pendingChildName).toBeUndefined();

    // 3. Dad joins with a different work email not yet on file -> FERPA-safe pending link (0 linked children!)
    const dadJoin = await claimTeamJoinInvite({
      callerSid: unverifiedParentSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      joinRole: 'PARENT_FOLLOWER',
      athleteName: 'David Chen',
      athleteEmail: 'david.work@corp.test',
      studentName: 'Maya Chen',
    });
    expect(dadJoin.ok).toBe(true);
    expect(dadJoin.summary?.myRole).toBe('PARENT_FOLLOWER');
    expect(dadJoin.summary?.myLinkedChildMembershipIds || []).toHaveLength(0);
    const dadMemId = dadJoin.summary!.myMembershipId;
    const dadSelfMem = dadJoin.summary?.memberships.find((m) => m.membershipId === dadMemId);
    expect(dadSelfMem?.pendingChildName).toBe('Maya Chen');

    // Another athlete joining must NEVER see pendingChildName
    const otherJoin = await claimTeamJoinInvite({
      callerSid: otherAthleteSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      joinRole: 'ATHLETE',
      athleteName: 'Sam Patel',
      birthMonthYear: '2010-03',
      parentGuardianEmail: 'patel@oakridge.test',
    });
    expect(otherJoin.ok).toBe(true);
    const leakedPending = otherJoin.summary?.memberships.find(
      (m) => m.membershipId === dadMemId
    )?.pendingChildName;
    expect(leakedPending).toBeUndefined();

    // 4. Non-staff (athlete or parent) attempting to approve link gets 403 Forbidden
    const unauthorizedApprove = await approveParentChildLink({
      callerSid: unverifiedParentSid,
      teamId: created.brand.teamId,
      parentMembershipId: dadMemId,
      athleteMembershipId: mayaMemId,
      originUrl: 'https://meetready.app',
    });
    expect(unauthorizedApprove.ok).toBe(false);
    expect(unauthorizedApprove.statusCode).toBe(403);

    // 5. Coach approves link -> Dad's verified email is added to Maya's guardians[], pendingChildName clears, Dad auto-links!
    const coachApprove = await approveParentChildLink({
      callerSid: coachSid,
      teamId: created.brand.teamId,
      parentMembershipId: dadMemId,
      athleteMembershipId: mayaMemId,
      originUrl: 'https://meetready.app',
    });
    expect(coachApprove.ok).toBe(true);
    const dadAfterCoach = coachApprove.team?.memberships.find((m) => m.membershipId === dadMemId);
    expect(dadAfterCoach?.pendingChildName).toBeUndefined();

    const dadTeamsAfter = await listTeamsForUser(unverifiedParentSid, 'https://meetready.app');
    expect(dadTeamsAfter[0]?.myLinkedChildMembershipIds).toEqual([mayaMemId]);

    // 6. Existing HEAD_COACH testing joinRole='PARENT_FOLLOWER' is NEVER downgraded
    const coachSelfTest = await claimTeamJoinInvite({
      callerSid: coachSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      joinRole: 'PARENT_FOLLOWER',
      athleteName: 'Coach Rivera',
      studentName: 'Maya Chen',
    });
    expect(coachSelfTest.ok).toBe(true);
    expect(coachSelfTest.summary?.myRole).toBe('HEAD_COACH');
  });

  it('enforces Practice-First School Athlete Home, Training tab, editorial Parent Hub, and role-aware /join contracts', () => {
    const schoolHome = fs.readFileSync(
      path.resolve('src/components/athlete/SchoolAthleteWorkspace.tsx'),
      'utf8'
    );
    expect(schoolHome).toContain('data-testid="school-home-today-workout"');
    expect(schoolHome).toContain('data-testid="school-training-splits-card"');
    expect(schoolHome).toContain('hideUpcomingRsvp={true}');
    expect(schoolHome).not.toContain('school-home-goto-workouts');

    const parentHub = fs.readFileSync(
      path.resolve('src/components/athlete/ParentFamilyWorkspace.tsx'),
      'utf8'
    );
    expect(parentHub).toContain('data-testid="parent-workspace-message-coach-btn"');
    expect(parentHub).toContain('data-testid="parent-sb-pb-card"');
    expect(parentHub).toContain('hideUnlinkedNotice={true}');
    expect(parentHub).toContain('hideStopwatchButton={true}');
    expect(parentHub).toContain('hideHeader={true}');
    expect(parentHub).not.toContain('border-amber-500/35');
    expect(parentHub).not.toContain('parent-workspace-calendar-btn');

    const stepTwo = fs.readFileSync(
      path.resolve('src/components/auth/AuthOnboardingStepTwo.tsx'),
      'utf8'
    );
    expect(stepTwo).toContain('data-testid="step2-join-role-athlete"');
    expect(stepTwo).toContain('data-testid="step2-join-role-parent"');
    expect(stepTwo).toContain('data-testid="step2-parent-student-name"');
  });
});
