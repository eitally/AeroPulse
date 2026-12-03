import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  approveParentChildLink,
  claimTeamJoinInvite,
  createTeamForCoach,
  listTeamsForUser,
  requestAdditionalParentChildLink,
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
    expect(stepTwo).toContain('step2-parent-student-name');
    expect(stepTwo).toContain('data-testid="step2-add-sibling-btn"');
    expect(parentHub).toContain('data-testid="parent-link-another-child-btn"');
    expect(parentHub).toContain('data-testid="parent-link-child-form"');
  });

  it('MEE-40: supports multi-sibling parent linking during /join and via + Link Another Child without revoking existing children on partial reject', async () => {
    const suffix = Date.now();
    const coachSid = `coach_sib_${suffix}`;
    const sib1Sid = `ath_sib1_${suffix}`;
    const sib2Sid = `ath_sib2_${suffix}`;
    const parentSid = `par_sib_${suffix}`;

    const created = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: 'https://meetready.app',
      name: 'Willow Glen High School XC',
      orgType: 'HIGH_SCHOOL',
      primarySport: 'Running',
      programDiscipline: 'CROSS_COUNTRY',
      coachDisplayName: 'Coach Morales',
    });

    const s1 = await claimTeamJoinInvite({
      callerSid: sib1Sid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      athleteName: 'Maya Chen',
      athleteEmail: `maya_${suffix}@school.edu`,
      birthYear: 2010,
      parentGuardianEmail: `family_${suffix}@example.com`,
    });
    const s2 = await claimTeamJoinInvite({
      callerSid: sib2Sid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      athleteName: 'Noah Chen',
      athleteEmail: `noah_${suffix}@school.edu`,
      birthYear: 2012,
      parentGuardianEmail: `other_${suffix}@example.com`,
    });
    const mayaId = s1.summary?.memberships.find((m) => m.invitedName === 'Maya Chen')?.membershipId || '';
    const noahId = s2.summary?.memberships.find((m) => m.invitedName === 'Noah Chen')?.membershipId || '';
    expect(mayaId).toBeTruthy();
    expect(noahId).toBeTruthy();

    // Parent joins with 2 sibling names: Maya auto-links via email, Noah stays queued!
    const parentJoin = await claimTeamJoinInvite({
      callerSid: parentSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      joinRole: 'PARENT_FOLLOWER',
      athleteName: 'Sarah Chen',
      athleteEmail: `family_${suffix}@example.com`,
      studentNames: ['Maya Chen', 'Noah Chen'],
    });
    expect(parentJoin.ok).toBe(true);
    expect(parentJoin.summary?.myLinkedChildMembershipIds).toEqual([mayaId]);
    const parentMem = parentJoin.summary?.memberships.find((m) => m.role === 'PARENT_FOLLOWER');
    expect(parentMem?.pendingChildNames).toEqual(['Noah Chen']);

    // Parent requests a 3rd sibling (typo) from Parent Hub
    const reqExtra = await requestAdditionalParentChildLink({
      callerSid: parentSid,
      teamId: created.brand.teamId,
      studentName: 'Typo Child',
      originUrl: 'https://meetready.app',
    });
    expect(reqExtra.ok).toBe(true);
    const parentAfterReq = reqExtra.team?.memberships.find((m) => m.role === 'PARENT_FOLLOWER');
    expect(parentAfterReq?.pendingChildNames).toEqual(['Noah Chen', 'Typo Child']);

    // Coach rejects ONLY "Typo Child" -> parent stays ACTIVE, Maya stays linked, Noah stays pending!
    const rejectTypo = await approveParentChildLink({
      callerSid: coachSid,
      teamId: created.brand.teamId,
      parentMembershipId: parentMem!.membershipId,
      requestedChildName: 'Typo Child',
      action: 'REJECT',
      originUrl: 'https://meetready.app',
    });
    expect(rejectTypo.ok).toBe(true);
    const parentAfterReject = rejectTypo.team?.memberships.find(
      (m) => m.membershipId === parentMem!.membershipId
    );
    expect(parentAfterReject?.status).toBe('ACTIVE');
    expect(parentAfterReject?.pendingChildNames).toEqual(['Noah Chen']);

    // Coach approves Noah Chen -> both Maya and Noah are linked!
    const approveNoah = await approveParentChildLink({
      callerSid: coachSid,
      teamId: created.brand.teamId,
      parentMembershipId: parentMem!.membershipId,
      athleteMembershipId: noahId,
      requestedChildName: 'Noah Chen',
      action: 'APPROVE',
      originUrl: 'https://meetready.app',
    });
    expect(approveNoah.ok).toBe(true);
    const parentTeams = await listTeamsForUser(parentSid, 'https://meetready.app');
    expect(parentTeams[0]?.myLinkedChildMembershipIds?.sort()).toEqual([mayaId, noahId].sort());
    const parentFinal = parentTeams[0]?.memberships.find(
      (m) => m.membershipId === parentMem!.membershipId
    );
    expect(parentFinal?.pendingChildNames).toBeUndefined();
    expect(parentFinal?.pendingChildName).toBeUndefined();
  });
});
