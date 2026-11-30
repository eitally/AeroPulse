import { describe, expect, it, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  autoLinkPendingTeamInvitesByEmail,
  createTeamForCoach,
  bulkCreateAndSendInvites,
  listTeamsForUser,
  updateTeamMemberContacts,
} from '../server/teamService.ts';
import {
  postTeamMessage,
  upsertTeamCustomSubgroup,
  deleteTeamCustomSubgroup,
} from '../server/teamMessagingService.ts';
import {
  dispatchTeamPushNotifications,
  setTestEmailFallbackSenderForTests,
} from '../server/pushNotificationService.ts';
import { FamilyMeetHubCard } from '../src/components/today/FamilyMeetHubCard.tsx';
import { CoachTeamEventsBar } from '../src/components/coach/CoachTeamEventsBar.tsx';
import type { TeamSummaryWithRole } from '../src/types.ts';

describe('Sprint A (MEE-24): TeamSnap Comms, Parent Auto-Link, Multi-Guardian & Bus Manifest', () => {
  afterEach(() => {
    setTestEmailFallbackSenderForTests(null);
  });

  it('auto-links parent by primary or 2nd guardian email, projects staffDirectory, and supports multi-guardian/ICE contact edits', async () => {
    const coachSid = `coach_sa_${Date.now()}`;
    const parent1Sid = `parent1_sa_${Date.now()}`;
    const parent2Sid = `parent2_sa_${Date.now()}`;
    const origin = 'https://meetready.app';

    const created = await createTeamForCoach({
      callerSid: coachSid,
      coachDisplayName: 'Coach Rivera',
      name: 'Sprint A High Track',
      primarySport: 'Running',
      orgType: 'HIGH_SCHOOL',
      originUrl: origin,
    });
    const teamId = created.brand.teamId;
    const coachMemId = created.myMembershipId;

    // Coach sets public email for parent directory
    const coachContactRes = await updateTeamMemberContacts({
      callerSid: coachSid,
      teamId,
      membershipId: coachMemId,
      originUrl: origin,
      coachPublicEmail: 'coach.rivera@school.edu',
    });
    expect(coachContactRes.ok).toBe(true);

    // Add minor athlete with primary parent email
    await bulkCreateAndSendInvites({
      callerSid: coachSid,
      teamId,
      originUrl: origin,
      rows: [
        {
          invitedName: 'Maya Chen',
          invitedEmail: 'maya.chen@student.edu',
          squadGroup: 'Varsity',
          eventGroup: 'DISTANCE',
          parentGuardianEmail: 'mom.chen@family.test',
          isMinorU18: true,
        },
      ],
    });

    const coachTeams = await listTeamsForUser(coachSid, origin);
    const athleteMem = coachTeams[0].memberships.find((m) => m.invitedName === 'Maya Chen')!;
    expect(athleteMem).toBeTruthy();

    // Update athlete with 2 guardians + emergency contact + affiliate flag
    const updRes = await updateTeamMemberContacts({
      callerSid: coachSid,
      teamId,
      membershipId: athleteMem.membershipId,
      originUrl: origin,
      invitedPhone: '408-555-0199',
      guardians: [
        { name: 'Linda Chen', email: 'mom.chen@family.test', phone: '408-555-0101', relationship: 'Mother' },
        { name: 'David Chen', email: 'dad.chen@family.test', phone: '408-555-0102', relationship: 'Father' },
      ],
      emergencyContact: { name: 'Aunt Grace', phone: '408-555-0103', relationship: 'Aunt' },
      canManageMeetLinks: true,
    });
    expect(updRes.ok).toBe(true);
    expect(updRes.summary?.memberships.find((m) => m.membershipId === athleteMem.membershipId)?.guardians).toHaveLength(2);
    expect(updRes.summary?.memberships.find((m) => m.membershipId === athleteMem.membershipId)?.emergencyContact?.name).toBe('Aunt Grace');

    // Auto-link BOTH Mom (parentGuardianEmail) and Dad (2nd guardian email) without manual follow!
    const linked1 = await autoLinkPendingTeamInvitesByEmail({
      email: 'mom.chen@family.test',
      userSid: parent1Sid,
      athleteName: 'Linda Chen',
    });
    const linked2 = await autoLinkPendingTeamInvitesByEmail({
      email: 'dad.chen@family.test',
      userSid: parent2Sid,
      athleteName: 'David Chen',
    });
    expect(linked1).toContain(teamId);
    expect(linked2).toContain(teamId);

    const parent2Teams = await listTeamsForUser(parent2Sid, origin);
    const parentTeam = parent2Teams.find((t) => t.brand.teamId === teamId)!;
    expect(parentTeam.myRole).toBe('PARENT_FOLLOWER');
    expect(parentTeam.myLinkedChildMembershipIds).toContain(athleteMem.membershipId);
    expect(parentTeam.staffDirectory?.[0]?.publicEmail).toBe('coach.rivera@school.edu');

    // SafeSport Parent-Only Subgroup: Dad creates a carpool group; athlete memberIds are stripped!
    const sgRes = await upsertTeamCustomSubgroup({
      callerSid: parent2Sid,
      teamId,
      name: 'Saturday Carpool Parents',
      memberIds: [athleteMem.membershipId],
      originUrl: origin,
    });
    expect(sgRes.ok).toBe(true);
    expect(sgRes.subgroup?.parentOnly).toBe(true);
    expect(sgRes.subgroup?.memberIds).not.toContain(athleteMem.membershipId);
    expect(sgRes.subgroup?.memberIds).toContain(parentTeam.myMembershipId);

    // Dad can post in the parent-only subgroup and delete it
    const msgRes = await postTeamMessage({
      callerSid: parent2Sid,
      teamId,
      channelScope: 'CUSTOM_SUBGROUP',
      customSubgroupId: sgRes.subgroup!.id,
      body: 'I can drive 3 runners to Stanford Invite!',
      originUrl: origin,
    });
    expect(msgRes.ok).toBe(true);

    const delRes = await deleteTeamCustomSubgroup({
      callerSid: parent2Sid,
      teamId,
      subgroupId: sgRes.subgroup!.id,
      originUrl: origin,
    });
    expect(delRes.ok).toBe(true);

    // FamilyMeetHubCard renders Coaching Staff Directory
    const familyHtml = renderToStaticMarkup(
      React.createElement(FamilyMeetHubCard, {
        activeTeam: parentTeam as TeamSummaryWithRole,
        todayIso: '2027-03-14',
        isSampleDemoMode: true,
      })
    );
    expect(familyHtml).toContain('Coaching Staff Directory');
    expect(familyHtml).toContain('coach.rivera@school.edu');
  });

  it('lifts the 50-recipient cap on Push->Email fallback up to 400 recipients', async () => {
    const coachSid = `coach_batch_${Date.now()}`;
    const origin = 'https://meetready.app';
    const created = await createTeamForCoach({
      callerSid: coachSid,
      coachDisplayName: 'Coach Morales',
      name: 'Big Squad HS Track',
      primarySport: 'Running',
      orgType: 'HIGH_SCHOOL',
      originUrl: origin,
    });
    const teamId = created.brand.teamId;

    // Add 65 athletes with unique parent emails (exceeds old 50-recipient cap)
    const rows = Array.from({ length: 65 }, (_, i) => ({
      invitedName: `Runner ${i + 1}`,
      invitedEmail: `runner${i + 1}@bigsquad.test`,
      squadGroup: 'Varsity',
      parentGuardianEmail: `parent${i + 1}@bigsquad.test`,
      isMinorU18: true,
    }));
    await bulkCreateAndSendInvites({
      callerSid: coachSid,
      teamId,
      originUrl: origin,
      rows,
    });

    const sentTo: string[] = [];
    setTestEmailFallbackSenderForTests(async (req) => {
      sentTo.push(req.to);
      return { delivered: true };
    });

    const res = await dispatchTeamPushNotifications({
      teamId,
      senderSid: coachSid,
      senderName: 'Coach Morales',
      kind: 'ANNOUNCEMENT',
      channelScope: 'ALL_TEAM',
      announcementCategory: 'WEATHER',
      bodyText: 'Lightning Delay: Practice moved indoors.',
      isEmergency: true,
      enableEmailFallback: true,
      originUrl: origin,
    });
    expect(res.emailFallbackCount).toBeGreaterThanOrEqual(65);
    expect(sentTo.length).toBeGreaterThanOrEqual(65);
  });

  it('renders CoachTeamEventsBar with clickable RSVP toggle button', () => {
    const html = renderToStaticMarkup(
      React.createElement(CoachTeamEventsBar, {
        teamId: 'team-1',
        events: [
          {
            eventId: 'ev-1',
            teamId: 'team-1',
            eventType: 'MEET',
            title: 'League Dual #1',
            date: '2027-03-14',
            locationName: 'Oak Stadium',
            locationAddress: '100 Stadium Way',
            visibilityScope: 'PUBLIC_HUB',
            createdAt: '2027-03-01T00:00:00Z',
            updatedAt: '2027-03-01T00:00:00Z',
          },
        ],
        rsvpCountsByEventId: {
          'ev-1': { going: 4, out: 1, late: 0, conflict: 0, undecided: 2 },
        },
        rsvpsByEventId: {
          'ev-1': [
            {
              eventId: 'ev-1',
              membershipId: 'm1',
              status: 'GOING',
              travelMode: 'TEAM_BUS',
              updatedByRole: 'ATHLETE',
              updatedAt: '2027-03-10T00:00:00Z',
            },
          ],
        },
        onSaveEvent: async () => undefined,
        onDeleteEvent: async () => undefined,
      })
    );
    expect(html).toContain('coach-event-rsvp-toggle-ev-1');
    expect(html).toContain('4 Going');
  });
});
