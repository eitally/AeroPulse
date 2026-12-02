import { describe, expect, it } from 'vitest';
import { resolveWorkspaceSportAndRoleScope } from '../src/utils/workspaceScope';
import { inferMeetSportMode } from '../src/utils/meetPlannerHelpers';
import { getTeamMonogramInitials } from '../src/utils/teamBrandDom';
import {
  claimTeamJoinInvite,
  createTeamForCoach,
  expandXcTeamToTrackAndField,
} from '../server/teamService';
import { inviteTeamCoachingStaff } from '../server/teamFieldAndDailyOpsService';
import type { TeamSummaryWithRole } from '../src/types';

function makeStubTeam(
  programDiscipline?: 'CROSS_COUNTRY' | 'TRACK_FIELD' | 'XC_AND_TRACK'
): TeamSummaryWithRole {
  return {
    brand: {
      teamId: 'tm_xc_test',
      slug: 'oakridge-xc',
      joinCode: 'OAKXC-26',
      name: 'Oakridge High',
      shortName: 'OAK',
      orgType: 'HIGH_SCHOOL',
      primarySport: 'Running',
      ...(programDiscipline ? { programDiscipline } : {}),
      primaryHex: '#1E4D36',
      secondaryHex: '#D97706',
      defaultSafeSportShield: true,
      enableParentGuardianCc: true,
      coachDisplayName: 'Coach Rivera',
      createdAt: '2026-08-15T12:00:00Z',
    },
    myMembershipId: 'mem_hc',
    myRole: 'HEAD_COACH',
    mySquadGroup: 'Varsity',
    totalInvited: 1,
    openedCount: 1,
    activeCount: 1,
    watchConnectedCount: 0,
    broadcastWorkouts: [],
    memberships: [],
  };
}

describe('XC-First Program Mode & Fall XC -> Track Handoff (MEE-38)', () => {
  it('hides Track & Field chrome in resolveWorkspaceSportAndRoleScope when programDiscipline is CROSS_COUNTRY', () => {
    const xcScope = resolveWorkspaceSportAndRoleScope({
      activeTeam: makeStubTeam('CROSS_COUNTRY'),
    });
    expect(xcScope.isXcOnlyTeam).toBe(true);
    expect(xcScope.showFieldEventsSheet).toBe(false);
    expect(xcScope.showRelayOptimizer).toBe(false);
    expect(xcScope.showTrackEventGroupControls).toBe(false);
    expect(xcScope.showTrackEventGroupChips('Running')).toBe(false);

    const combinedScope = resolveWorkspaceSportAndRoleScope({
      activeTeam: makeStubTeam('XC_AND_TRACK'),
    });
    expect(combinedScope.isXcOnlyTeam).toBe(false);
    expect(combinedScope.showFieldEventsSheet).toBe(true);
    expect(combinedScope.showRelayOptimizer).toBe(true);
    expect(combinedScope.showTrackEventGroupControls).toBe(true);
    expect(combinedScope.showTrackEventGroupChips('Running')).toBe(true);
  });

  it('derives school monograms from words prior to High School (Willow Glen High School XC -> WG)', () => {
    expect(getTeamMonogramInitials('WGHS XC', 'Willow Glen High School XC')).toBe('WG');
    expect(getTeamMonogramInitials('PALY XC', 'Palo Alto High School')).toBe('PA');
    expect(getTeamMonogramInitials(undefined, 'Oakridge High Cross Country')).toBe('OA');
    expect(getTeamMonogramInitials('WGHS XC')).toBe('WG');
  });

  it('infers CROSS_COUNTRY meet sport mode for XC-only teams regardless of generic meet title', () => {
    const xcTeam = makeStubTeam('CROSS_COUNTRY');
    expect(
      inferMeetSportMode({ title: 'League Dual #1', date: '2026-09-20' }, xcTeam)
    ).toBe('CROSS_COUNTRY');
  });

  it('creates an XC-only team, auto-tags joining athletes as DISTANCE, enforces Co-Head Coach RBAC, and executes atomic XC -> Track handoff', async () => {
    const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const headSid = `sid_xc_hc_${unique}`;
    const orgAdminSid = `sid_xc_ad_${unique}`;
    const ath1Sid = `sid_xc_a1_${unique}`;
    const ath2Sid = `sid_xc_a2_${unique}`;

    const created = await createTeamForCoach({
      callerSid: headSid,
      originUrl: 'https://meetready.app',
      name: `Oakridge XC ${unique}`,
      shortName: 'OAKXC',
      orgType: 'HIGH_SCHOOL',
      primarySport: 'Running',
      programDiscipline: 'CROSS_COUNTRY',
      coachDisplayName: 'Coach Rivera',
    });

    expect(created.brand.programDiscipline).toBe('CROSS_COUNTRY');
    const creatorMem = created.memberships.find((m) => m.role === 'HEAD_COACH');
    expect(creatorMem?.coachSpecialtyTitle).toBe('Head Cross Country Coach');
    expect(creatorMem?.coachEventGroups).toEqual(['DISTANCE']);

    // Join 2 XC athletes — both auto-tagged DISTANCE without needing track event group selection
    const join1 = await claimTeamJoinInvite({
      callerSid: ath1Sid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      athleteName: 'Maya Chen',
      birthMonthYear: '2009-05',
      parentGuardianEmail: `maya.parent.${unique}@example.org`,
    });
    expect(join1.ok).toBe(true);
    const join2 = await claimTeamJoinInvite({
      callerSid: ath2Sid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.joinCode,
      athleteName: 'Devon Carter',
      birthMonthYear: '2009-08',
      parentGuardianEmail: `devon.parent.${unique}@example.org`,
    });
    expect(join2.ok).toBe(true);

    const mayaMem = join2.summary?.memberships.find((m) => m.invitedName === 'Maya Chen');
    const devonMem = join2.summary?.memberships.find((m) => m.invitedName === 'Devon Carter');
    expect(mayaMem?.eventGroup).toBe('DISTANCE');
    expect(devonMem?.eventGroup).toBe('DISTANCE');

    // Invite an ORG_ADMIN and verify ORG_ADMIN CANNOT escalate someone to HEAD_COACH
    const adInvite = await inviteTeamCoachingStaff({
      callerSid: headSid,
      teamId: created.brand.teamId,
      staffName: 'AD Morgan',
      role: 'ORG_ADMIN',
      originUrl: 'https://meetready.app',
    });
    expect(adInvite.ok).toBe(true);
    const adToken = new URL(adInvite.inviteUrl!).searchParams.get('t') || undefined;
    const adClaim = await claimTeamJoinInvite({
      callerSid: orgAdminSid,
      originUrl: 'https://meetready.app',
      codeOrSlug: created.brand.slug,
      inviteToken: adToken,
      athleteName: 'AD Morgan',
    });
    expect(adClaim.ok).toBe(true);

    const blockedEscalation = await expandXcTeamToTrackAndField({
      callerSid: orgAdminSid,
      teamId: created.brand.teamId,
      originUrl: 'https://meetready.app',
      trackHeadCoachName: 'Unauthorized CoHead',
    });
    expect(blockedEscalation.ok).toBe(false);
    expect(blockedEscalation.error).toMatch(/Head Coach/i);

    // Execute real XC -> Track handoff as HEAD_COACH: Devon -> OFF_SEASON, invite Track Head Coach
    const expanded = await expandXcTeamToTrackAndField({
      callerSid: headSid,
      teamId: created.brand.teamId,
      originUrl: 'https://meetready.app',
      offSeasonMembershipIds: [devonMem!.membershipId],
      xcCoachTitle: 'Head XC / Distance Coach',
      scopeXcCoachToDistance: true,
      trackHeadCoachName: 'Coach Marcus Davis',
      trackHeadCoachEmail: `mdavis.${unique}@example.org`,
      trackHeadCoachTitle: 'Head Track & Field Coach',
    });

    expect(expanded.ok).toBe(true);
    expect(expanded.team?.brand.programDiscipline).toBe('XC_AND_TRACK');
    expect(expanded.rolledOverCount).toBe(1);
    expect(expanded.offSeasonCount).toBe(1);
    expect(expanded.trackCoachInviteUrl).toContain(`/join/${created.brand.slug}?t=`);

    const updatedMaya = expanded.team?.memberships.find((m) => m.membershipId === mayaMem?.membershipId);
    const updatedDevon = expanded.team?.memberships.find((m) => m.membershipId === devonMem?.membershipId);
    const coHead = expanded.team?.memberships.find((m) => m.invitedName === 'Coach Marcus Davis');
    expect(updatedMaya?.status).toBe('ACTIVE');
    expect(updatedMaya?.eventGroup).toBe('DISTANCE');
    expect(updatedDevon?.status).toBe('OFF_SEASON');
    expect(coHead?.role).toBe('HEAD_COACH');
    expect(coHead?.coachSpecialtyTitle).toBe('Head Track & Field Coach');
  });
});
