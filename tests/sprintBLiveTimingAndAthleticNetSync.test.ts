import { describe, expect, it } from 'vitest';
import {
  formatLiveTimingDisplayLabel,
  isSafePublicHttpsUrl,
  resolveLiveTimingProvider,
} from '../src/utils/liveTimingUrl.ts';
import {
  buildAthleticNetSeasonUrls,
  computeCoachMeetSyncNudges,
} from '../src/utils/meetSyncNudges.ts';
import {
  bulkCreateAndSendInvites,
  createTeamForCoach,
  listTeamsForUser,
  updateTeamMemberContacts,
} from '../server/teamService.ts';
import {
  updateTeamEventLiveTimingUrl,
  upsertTeamEvent,
} from '../server/teamEventsService.ts';
import { saveMeetDayPacket } from '../server/teamMeetDayOpsService.ts';
import { getPublicTeamHubBySlugOrCode } from '../server/athleticSyncService.ts';
import { buildThreshExternalSyncBookmarklet } from '../src/utils/athleticNetAndTfrrsEngine.ts';
import type { TeamEventRecord, TeamSummaryWithRole } from '../src/types.ts';

describe('Sprint B (MEE-25): Live Meet Timing URLs, Affiliates & Proactive Athletic.net Nudges', () => {
  it('validates strict public HTTPS URLs and detects recognized live timing providers', () => {
    expect(isSafePublicHttpsUrl('https://live.athletic.net/meets/44210')).toBe(true);
    expect(isSafePublicHttpsUrl('https://finishedresults.com/meets/901')).toBe(true);
    expect(isSafePublicHttpsUrl('http://live.athletic.net/meets/1')).toBe(false);
    expect(isSafePublicHttpsUrl('https://localhost:3000/meets/1')).toBe(false);
    expect(isSafePublicHttpsUrl('https://127.0.0.1/meets/1')).toBe(false);
    expect(isSafePublicHttpsUrl('https://192.168.1.5/meets/1')).toBe(false);
    expect(isSafePublicHttpsUrl('https://user:pass@live.athletic.net/meets/1')).toBe(false);

    expect(resolveLiveTimingProvider('https://live.athletic.net/meets/44210')).toEqual({
      provider: 'ATHLETIC_LIVE',
      label: 'AthleticLIVE',
      isRecognized: true,
    });
    expect(resolveLiveTimingProvider('https://milesplit.live/meets/551')).toEqual({
      provider: 'MILESPLIT_LIVE',
      label: 'MileSplit Live',
      isRecognized: true,
    });
    expect(resolveLiveTimingProvider('https://www.flashresults.com/2027_Meets/')).toEqual({
      provider: 'FLASH_RESULTS',
      label: 'Flash Results',
      isRecognized: true,
    });
    expect(formatLiveTimingDisplayLabel('https://finishedresults.com/meets/7', '')).toBe(
      'Finished Results'
    );
    expect(formatLiveTimingDisplayLabel('https://finishedresults.com/meets/7', 'CIF Finals Live')).toBe(
      'CIF Finals Live'
    );
  });

  it('allows designated Team Affiliates (canManageMeetLinks) to attach live timing URLs while blocking non-affiliates, and syncs packet links to Public Hub', async () => {
    const coachSid = `coach_sb_${Date.now()}`;
    const affiliateSid = `aff_sb_${Date.now()}`;
    const regularSid = `reg_sb_${Date.now()}`;
    const origin = 'https://meetready.app';

    const created = await createTeamForCoach({
      callerSid: coachSid,
      coachDisplayName: 'Coach Lin',
      name: 'Sprint B Track',
      primarySport: 'Running',
      orgType: 'HIGH_SCHOOL',
      originUrl: origin,
    });
    const teamId = created.brand.teamId;

    await bulkCreateAndSendInvites({
      callerSid: coachSid,
      teamId,
      originUrl: origin,
      rows: [
        { invitedName: 'Team Manager Sam', invitedEmail: 'sam@sb.test', squadGroup: 'Varsity', isMinorU18: false },
        { invitedName: 'Runner Alex', invitedEmail: 'alex@sb.test', squadGroup: 'Varsity', isMinorU18: false },
      ],
    });
    const { autoLinkPendingTeamInvitesByEmail } = await import('../server/teamService.ts');
    await autoLinkPendingTeamInvitesByEmail({ email: 'sam@sb.test', userSid: affiliateSid });
    await autoLinkPendingTeamInvitesByEmail({ email: 'alex@sb.test', userSid: regularSid });

    const team = (await listTeamsForUser(coachSid, origin))[0];
    const sam = team.memberships.find((m) => m.invitedName === 'Team Manager Sam')!;

    // Grant affiliate meet-link permission to Sam
    await updateTeamMemberContacts({
      callerSid: coachSid,
      teamId,
      membershipId: sam.membershipId,
      originUrl: origin,
      canManageMeetLinks: true,
    });

    const evRes = await upsertTeamEvent({
      callerSid: coachSid,
      teamId,
      originUrl: origin,
      input: {
        title: 'Stanford Invitational',
        eventType: 'MEET',
        date: '2027-04-03',
        visibilityScope: 'PUBLIC_HUB',
      },
    });
    expect(evRes.ok).toBe(true);
    const eventId = evRes.event!.eventId;

    // Regular athlete cannot attach live timing URL (403)
    const blocked = await updateTeamEventLiveTimingUrl({
      callerSid: regularSid,
      teamId,
      eventId,
      liveResultsUrl: 'https://live.athletic.net/meets/999',
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(403);

    // Affiliate cannot attach localhost SSRF URL (400)
    const badUrl = await updateTeamEventLiveTimingUrl({
      callerSid: affiliateSid,
      teamId,
      eventId,
      liveResultsUrl: 'https://localhost:3000/bad',
    });
    expect(badUrl.ok).toBe(false);
    expect(badUrl.status).toBe(400);

    // Affiliate CAN attach valid public live timing URL -> auto-detects Finished Results label!
    const ok = await updateTeamEventLiveTimingUrl({
      callerSid: affiliateSid,
      teamId,
      eventId,
      liveResultsUrl: 'https://finishedresults.com/meets/4242',
    });
    expect(ok.ok).toBe(true);
    expect(ok.event?.liveResultsLabel).toBe('Finished Results');
    expect(ok.event?.liveResultsUpdatedByName).toBe('Team Manager Sam');

    // Saving a MeetDayPacket with liveResultsUrl also projects to Public Team Hub
    const pktRes = await saveMeetDayPacket({
      callerSid: coachSid,
      teamId,
      originUrl: origin,
      packet: {
        meetTitle: 'Stanford Invitational',
        meetDate: '2027-04-03',
        liveResultsUrl: 'https://finishedresults.com/meets/4242',
        liveResultsLabel: 'Finished Results',
        entries: [],
      },
    });
    expect(pktRes.ok).toBe(true);

    // Enable public hub and verify liveResultsUrl surfaces
    const { updateTeamExternalSyncConfig } = await import('../server/athleticSyncService.ts');
    await updateTeamExternalSyncConfig({
      callerSid: coachSid,
      teamId,
      originUrl: origin,
      config: { enablePublicParentHub: true },
    });
    const hub = await getPublicTeamHubBySlugOrCode(created.brand.slug);
    expect(hub.found).toBe(true);
    const meet = [...(hub.upcomingMeets || []), ...(hub.recentSchedule || [])].find(
      (m) => m.name === 'Stanford Invitational'
    );
    expect(meet?.liveResultsUrl).toBe('https://finishedresults.com/meets/4242');
    expect(meet?.liveResultsLabel).toBe('Finished Results');
  });

  it('computes proactive Athletic.net connect, pre-meet live timing, and post-meet FAT sync nudges + upgraded bookmarklet', () => {
    const seasonUrls = buildAthleticNetSeasonUrls('1073');
    expect(seasonUrls?.outdoor).toBe('https://www.athletic.net/team/1073/track-and-field-outdoor');

    const mockTeam = {
      brand: {
        teamId: 't-1',
        name: 'Willow Glen Track',
        orgType: 'HIGH_SCHOOL',
      },
      memberships: [
        {
          membershipId: 'm-1',
          role: 'ATHLETE',
          invitedName: 'Runner One',
          coachRecordedActivities: [
            {
              id: 'sw-1',
              startDateLocal: '2027-03-20T15:00:00',
              sourceBadges: ['MeetReady Stopwatch'],
              officialRaceData: { timingMethod: 'HAND' },
            },
          ],
        },
      ],
    } as unknown as TeamSummaryWithRole;

    const events: TeamEventRecord[] = [
      {
        eventId: 'ev-past',
        teamId: 't-1',
        eventType: 'MEET',
        title: 'Saturday Dual Meet',
        date: '2027-03-20',
        visibilityScope: 'PUBLIC_HUB',
        createdAt: '2027-03-01T00:00:00Z',
        updatedAt: '2027-03-01T00:00:00Z',
      },
      {
        eventId: 'ev-next',
        teamId: 't-1',
        eventType: 'MEET',
        title: 'League Relays',
        date: '2027-03-23',
        visibilityScope: 'PUBLIC_HUB',
        createdAt: '2027-03-01T00:00:00Z',
        updatedAt: '2027-03-01T00:00:00Z',
      },
    ];

    const nudges = computeCoachMeetSyncNudges({
      activeTeam: mockTeam,
      teamEvents: events,
      todayIso: '2027-03-22',
    });

    expect(nudges.map((n) => n.kind)).toEqual([
      'CONNECT_ATHLETIC_NET',
      'MISSING_LIVE_TIMING_URL',
      'SYNC_OFFICIAL_RESULTS',
    ]);
    const syncNudge = nudges.find((n) => n.kind === 'SYNC_OFFICIAL_RESULTS')!;
    expect(syncNudge.unreconciledHandSplitCount).toBe(1);
    expect(syncNudge.subtitle).toContain('Reconcile 1 hand-timed split with FAT.');
    for (const nudge of nudges) {
      expect(nudge.subtitle).not.toContain('—');
      const wordCount = nudge.subtitle.replace(/·/g, ' ').trim().split(/\s+/).length;
      expect(wordCount).toBeLessThanOrEqual(8);
    }

    const bm = decodeURIComponent(buildThreshExternalSyncBookmarklet('https://meetready.app'));
    expect(bm).toContain('liveTimingLinks');
    expect(bm).toContain('live.athletic.net');
  });
});
