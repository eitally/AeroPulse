import crypto from 'node:crypto';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import app from '../server/vercelApp.ts';
import {
  isStravaOriginRecord,
  sanitizeTelemetryForCleanRoom,
} from '../server/cleanRoomFirewall.ts';
import {
  createPublicFieldOfficialPass,
  getPublicMeetCompanionBySlug,
  publishPublicMeetCompanion,
  submitPublicMeetCoachSplits,
} from '../server/publicMeetService.ts';
import { resetPublicMeetFieldPassRateLimitsForTesting } from '../server/routers/publicMeetRouter.ts';
import { findOrCreateUser, updateUserBirthMonthYear } from '../server/authService.ts';
import {
  claimTeamJoinInvite,
  createTeamForCoach,
} from '../server/teamService.ts';
import {
  removeTeamFromDirectoryAndVault,
  updateMemberRole,
} from '../server/teamLifecycleService.ts';
import { followTeamAsParentOrFan } from '../server/athleticSyncService.ts';
import { postTeamMessage } from '../server/teamMessagingService.ts';
import {
  listTeamWorkoutLibrary,
  postTeamWorkoutComment,
  recordGuardianSafetyAlert,
  saveTeamWorkoutLibraryTemplate,
  syncAthleteSnapshotAcrossTeams,
} from '../server/teamWorkoutAndGovernanceService.ts';
import { loadTeamDocRaw, saveTeamDocRaw } from '../server/teamStoreCore.ts';
import {
  deleteTenantVault,
  loadTenantVaultAsync,
  saveTenantVaultAsync,
} from '../server/tokenVault.ts';
import {
  deriveUserSessionSid,
  issueSessionToken,
  SESSION_COOKIE_NAME,
} from '../server/securityUtils.ts';
import type { TeamOrgType, UnifiedActivity } from '../src/types.ts';

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

function makeRunActivity(
  id: string,
  dateIso: string,
  avgHr: number,
  extra?: Partial<UnifiedActivity>
): UnifiedActivity {
  return {
    id,
    startDateLocal: `${dateIso}T07:30:00Z`,
    name: 'Aerobic Run',
    sportCategory: 'Running',
    environment: 'OUTDOOR',
    subType: 'Road',
    movingTimeSecs: 2400,
    distanceMeters: 8000,
    elevationGainMeters: 20,
    trainingLoad: 48,
    avgHr,
    maxHr: avgHr + 15,
    aerobicDecouplingPct: 2.0,
    efficiencyFactor: Number((200 / avgHr).toFixed(3)),
    firstHalfEf: 1.4,
    secondHalfEf: 1.38,
    zoneSecs: { hr: [200, 1800, 400, 0, 0, 0, 0] },
    stravaPrCount: 0,
    segmentEfforts: [],
    sourceBadges: ['Garmin'],
    ...extra,
  };
}

describe('Pre-Launch Hardening Sprint 1B: Youth Safeguarding, Clean-Room Firewall & Public Meet Security', () => {
  let server: http.Server;
  let baseUrl = '';
  const createdTeamIds: string[] = [];
  const createdVaultKeys: string[] = [];
  const originalFetch = globalThis.fetch;

  beforeAll(async () => {
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    for (const tid of createdTeamIds) {
      await removeTeamFromDirectoryAndVault(tid).catch(() => undefined);
    }
    for (const key of createdVaultKeys) {
      await deleteTenantVault(key).catch(() => undefined);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Clean-Room Firewall unconditionally strips Strava-origin records even with spoofed Garmin badges and strips wellness load fields whenever any Strava record is removed', () => {
    const spoofedDual = {
      id: 'garmin-spoof-1',
      stravaId: '9876543210',
      name: 'Spoofed Dual Record',
      sourceBadges: ['Strava', 'Garmin'],
    };
    const spoofedBadgeOnly = {
      id: 'garmin-spoof-2',
      name: 'Spoofed Badge Only',
      sourceBadges: ['Garmin', 'Strava'],
    };
    const pureGarmin = {
      id: 'garmin-pure-1',
      name: 'Pure Garmin FIT Run',
      sourceBadges: ['Garmin'],
    };

    expect(isStravaOriginRecord(spoofedDual)).toBe(true);
    expect(isStravaOriginRecord(spoofedBadgeOnly)).toBe(true);
    expect(isStravaOriginRecord(pureGarmin)).toBe(false);

    // Mixed payload: 1 pure Garmin remains + 2 Strava-origin stripped -> latestWellness load MUST be stripped
    const cleanedMixed = sanitizeTelemetryForCleanRoom({
      activities: [pureGarmin, spoofedDual, spoofedBadgeOnly],
      latestWellness: {
        hrvRMSSD: 66,
        sleepScore: 89,
        ctl: 62.5,
        atl: 71.2,
        tsb: -8.7,
        rampRate: 4.1,
        acuteLoad: 420,
        chronicLoad: 390,
        acwr: 1.08,
      },
    });
    expect(cleanedMixed.activities).toHaveLength(1);
    expect((cleanedMixed.activities[0] as { id: string }).id).toBe('garmin-pure-1');
    expect(cleanedMixed.stravaRecordsFiltered).toBe(2);
    const lw = cleanedMixed.latestWellness as Record<string, unknown>;
    expect(lw.hrvRMSSD).toBe(66);
    expect(lw.sleepScore).toBe(89);
    expect(lw.ctl).toBeUndefined();
    expect(lw.atl).toBeUndefined();
    expect(lw.tsb).toBeUndefined();
    expect(lw.rampRate).toBeUndefined();
    expect(lw.acuteLoad).toBeUndefined();
    expect(lw.chronicLoad).toBeUndefined();
    expect(lw.acwr).toBeUndefined();

    // Pure first-party payload (0 Strava stripped) preserves latestWellness load fields
    const cleanedPure = sanitizeTelemetryForCleanRoom({
      activities: [pureGarmin],
      latestWellness: { hrvRMSSD: 66, ctl: 62.5, atl: 60.0, tsb: 2.5, acwr: 1.01 },
    });
    expect(cleanedPure.stravaRecordsFiltered).toBe(0);
    expect((cleanedPure.latestWellness as Record<string, unknown>).ctl).toBe(62.5);
    expect((cleanedPure.latestWellness as Record<string, unknown>).acwr).toBe(1.01);
  });

  it('2. Public Field-Official Pass redacts passCode from public GET, upgrades passCode to >=96-bit entropy, rejects ?pin= with 400, enforces distributed pre-verification PIN rate limit, restricts coach-splits to host/participating teams, and validates meet slug on push-topic', async () => {
    const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const hostUser = await findOrCreateUser('magic_link', `host1b.${nonce}@meetready.test`, {
      email: `host1b.${nonce}@meetready.test`,
      name: 'Host Coach',
    });
    const hostSid = deriveUserSessionSid(hostUser.id);
    const hostCookie = issueSessionToken(hostUser.id, hostSid, 'verified');

    const awayUser = await findOrCreateUser('magic_link', `away1b.${nonce}@meetready.test`, {
      email: `away1b.${nonce}@meetready.test`,
      name: 'Away Coach',
    });
    const awaySid = deriveUserSessionSid(awayUser.id);

    const rogueUser = await findOrCreateUser('magic_link', `rogue1b.${nonce}@meetready.test`, {
      email: `rogue1b.${nonce}@meetready.test`,
      name: 'Rogue Coach',
    });
    const rogueSid = deriveUserSessionSid(rogueUser.id);

    const hostTeam = await createTeamForCoach({
      callerSid: hostSid,
      originUrl: baseUrl,
      name: `Westmont High ${nonce}`,
      shortName: 'WHS',
      orgType: 'HIGH_SCHOOL',
      coachDisplayName: 'Host Coach',
    });
    const awayTeam = await createTeamForCoach({
      callerSid: awaySid,
      originUrl: baseUrl,
      name: `Northview High ${nonce}`,
      shortName: 'NHS',
      orgType: 'HIGH_SCHOOL',
      coachDisplayName: 'Away Coach',
    });
    const rogueTeam = await createTeamForCoach({
      callerSid: rogueSid,
      originUrl: baseUrl,
      name: `Throwaway Random Club ${nonce}`,
      shortName: 'TRC',
      orgType: 'RUNNING_CLUB',
      coachDisplayName: 'Rogue Coach',
    });
    createdTeamIds.push(
      hostTeam.brand.teamId,
      awayTeam.brand.teamId,
      rogueTeam.brand.teamId
    );

    const slug = `sec1b-invite-${nonce}`;
    createdVaultKeys.push(`public_meet:${slug}`);

    const rawEvt = [
      '12,1,1,Girls 1600m Run Varsity,10:00 AM',
      ',401,1,Lin,Maya,Westmont High',
      ',402,2,Reyes,Sofia,Northview High',
      '15,1,1,Girls Long Jump Varsity,11:00 AM',
      ',601,1,Okafor,Chloe,Westmont High',
    ].join('\n');

    const pub = await publishPublicMeetCompanion({
      callerSid: hostSid,
      teamId: hostTeam.brand.teamId,
      input: {
        slug,
        meetTitle: 'Sprint 1B Security Invite',
        meetDate: '2026-05-05',
        rawHeatSheetText: rawEvt,
      },
    });
    expect(pub.ok).toBe(true);

    const ljHeat = pub.meet!.heats.find((h) => h.eventCode === 'LJ')!;
    const minted = await createPublicFieldOfficialPass({
      callerSid: hostSid,
      slug,
      heatKey: ljHeat.heatKey,
      pin: '7391',
      officialName: 'Official Morales',
    });
    expect(minted.ok).toBe(true);
    const passCode = minted.passCode!;
    createdVaultKeys.push(`public_field_pass:${passCode}`);

    // Pass code MUST have at least 96 bits (24 hex chars) of entropy
    const randomSegment = passCode.split('-').pop() || '';
    expect(randomSegment).toMatch(/^[0-9A-F]{24}$/);

    // Unauthenticated GET /api/meets/public/:slug MUST NOT leak raw passCode
    const pubGetResp = await originalFetch(`${baseUrl}/api/meets/public/${slug}`);
    expect(pubGetResp.status).toBe(200);
    const pubGetJson = (await pubGetResp.json()) as {
      ok: boolean;
      meet: { activeFieldPasses?: Array<Record<string, unknown>> };
    };
    expect(JSON.stringify(pubGetJson)).not.toContain(passCode);
    expect(pubGetJson.meet.activeFieldPasses).toHaveLength(1);
    expect(pubGetJson.meet.activeFieldPasses?.[0]?.passCode).toBeUndefined();
    expect(pubGetJson.meet.activeFieldPasses?.[0]?.passId).toMatch(/^fp_/);
    expect(pubGetJson.meet.activeFieldPasses?.[0]?.eventLabel).toBeTruthy();
    expect(pubGetJson.meet.activeFieldPasses?.[0]?.officialName).toBe('Official Morales');
    expect(pubGetJson.meet.activeFieldPasses?.[0]?.status).toBe('ACTIVE');

    // Authenticated host GET /api/meets/public/:slug/field-passes DOES return passCode
    const unauthList = await originalFetch(`${baseUrl}/api/meets/public/${slug}/field-passes`);
    expect(unauthList.status).toBe(401);
    const authList = await originalFetch(`${baseUrl}/api/meets/public/${slug}/field-passes`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${hostCookie}` },
    });
    expect(authList.status).toBe(200);
    const authListJson = (await authList.json()) as {
      ok: boolean;
      passes: Array<{ passCode?: string }>;
    };
    expect(authListJson.passes[0]?.passCode).toBe(passCode);

    // Query-string ?pin= MUST be rejected with 400 on field-pass GET, marks POST, and LFF GET
    const qGet = await originalFetch(`${baseUrl}/api/meets/public/field-pass/${passCode}?pin=7391`);
    expect(qGet.status).toBe(400);
    const qLff = await originalFetch(
      `${baseUrl}/api/meets/public/field-pass/${passCode}/lff?pin=7391`
    );
    expect(qLff.status).toBe(400);
    const qMarks = await originalFetch(
      `${baseUrl}/api/meets/public/field-pass/${passCode}/marks?pin=7391`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ athletes: [] }),
      }
    );
    expect(qMarks.status).toBe(400);

    // Valid x-field-pass-pin header unlocks the pass
    resetPublicMeetFieldPassRateLimitsForTesting();
    const okHeaderGet = await originalFetch(`${baseUrl}/api/meets/public/field-pass/${passCode}`, {
      headers: { 'x-field-pass-pin': '7391' },
    });
    expect(okHeaderGet.status).toBe(200);

    // Distributed pre-verification PIN rate limit locks out on 9th attempt (429)
    resetPublicMeetFieldPassRateLimitsForTesting();
    for (let i = 0; i < 8; i += 1) {
      const bad = await originalFetch(`${baseUrl}/api/meets/public/field-pass/${passCode}`, {
        headers: { 'x-field-pass-pin': '0000' },
      });
      expect(bad.status).toBe(403);
    }
    // Even a valid PIN on attempt 9 is blocked BEFORE verification with 429
    const locked = await originalFetch(`${baseUrl}/api/meets/public/field-pass/${passCode}`, {
      headers: { 'x-field-pass-pin': '7391' },
    });
    expect(locked.status).toBe(429);
    resetPublicMeetFieldPassRateLimitsForTesting();

    // Coach splits: unrelated throwaway team coach is REJECTED with 403
    const g1600 = pub.meet!.heats.find((h) => h.eventCode === '1600m')!;
    const sofia = g1600.participants.find((p) => p.athleteName.includes('Reyes'))!;

    const rogueSplits = await submitPublicMeetCoachSplits({
      callerSid: rogueSid,
      slug,
      eventCode: '1600m',
      heatOrFlightNumber: 1,
      splits: [{ participantId: sofia.id, lapSplitsSecs: [75, 76], totalSecs: 302 }],
    });
    expect(rogueSplits.ok).toBe(false);
    expect(rogueSplits.status).toBe(403);

    // Participating away school coach IS allowed to submit splits
    const awaySplits = await submitPublicMeetCoachSplits({
      callerSid: awaySid,
      slug,
      eventCode: '1600m',
      heatOrFlightNumber: 1,
      splits: [{ participantId: sofia.id, lapSplitsSecs: [75, 76], totalSecs: 302 }],
    });
    expect(awaySplits.ok).toBe(true);
    expect(JSON.stringify(awaySplits.meet)).not.toContain(passCode);

    // push-topic rejects nonexistent meet slug with 404 without creating a vault row
    const fakeSlug = `nonexistent-meet-${nonce}`;
    const fakePushResp = await originalFetch(
      `${baseUrl}/api/meets/public/${fakeSlug}/push-topic`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform: 'ios', token: 'apns_device_token_1234567890abcdef' }),
      }
    );
    expect(fakePushResp.status).toBe(404);
    const leakedRow = await loadTenantVaultAsync(`native_push_meet_${fakeSlug}`, null);
    expect(leakedRow).toBeNull();

    // push-topic succeeds for an existing meet slug
    createdVaultKeys.push(`native_push_meet_${slug}`);
    const validPushResp = await originalFetch(`${baseUrl}/api/meets/public/${slug}/push-topic`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: 'ios', token: 'apns_device_token_1234567890abcdef' }),
    });
    expect(validPushResp.status).toBe(200);
    expect(await getPublicMeetCompanionBySlug(slug)).not.toBeNull();
  });

  it('3. SafeSport MAAPP enforces 2-adult/guardian CC on MIDDLE_SCHOOL & YOUTH_CLUB, caps teamMessages at 200, runs pattern watch post-Clean-Room, strips raw streams/routeLatLngs, sends safety emails outside lock, and blocks PARENT_FOLLOWER from workout-library', async () => {
    const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const coachSid = `hc_ms_${nonce}`;
    const asstSid = `ac_ms_${nonce}`;
    const minorSid = `ath_ms_${nonce}`;
    const parentSid = `par_ms_${nonce}`;
    const currentYear = new Date().getFullYear();

    const msTeam = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `Oak Creek Middle ${nonce}`,
      shortName: 'OCM',
      orgType: 'MIDDLE_SCHOOL' as TeamOrgType,
      coachDisplayName: 'Coach Solo',
    });
    createdTeamIds.push(msTeam.brand.teamId);

    // Minor joins with NO guardian email (deferParentEmail) and NO second coach on team
    const joined = await claimTeamJoinInvite({
      callerSid: minorSid,
      originUrl: baseUrl,
      codeOrSlug: msTeam.brand.joinCode,
      athleteName: 'Jamie Youth',
      athleteEmail: `jamie.${nonce}@ocm.edu`,
      birthYear: currentYear - 14,
      deferParentEmail: true,
    });
    expect(joined.ok).toBe(true);
    const minorMemId = joined.summary!.myMembershipId;

    // Solo coach CANNOT send DIRECT_TRANSPARENT DM or 1:1 workout comment without guardian email OR 2nd adult staff
    const blockedDm = await postTeamMessage({
      callerSid: coachSid,
      teamId: msTeam.brand.teamId,
      channelScope: 'DIRECT_TRANSPARENT',
      targetMembershipId: minorMemId,
      body: 'Solo coach DM attempt',
      originUrl: baseUrl,
    });
    expect(blockedDm.ok).toBe(false);
    expect(blockedDm.status).toBe(403);
    expect(blockedDm.error).toMatch(/SafeSport MAAPP/i);

    const blockedComment = await postTeamWorkoutComment({
      callerSid: coachSid,
      teamId: msTeam.brand.teamId,
      targetMembershipId: minorMemId,
      body: 'Solo coach comment attempt',
      originUrl: baseUrl,
    });
    expect(blockedComment.ok).toBe(false);
    expect(blockedComment.status).toBe(403);
    expect(blockedComment.error).toMatch(/SafeSport MAAPP/i);

    // Adding a second active adult staff member (ASSISTANT_COACH) satisfies SafeSport MAAPP 2-adult rule
    const jAsst = await claimTeamJoinInvite({
      callerSid: asstSid,
      originUrl: baseUrl,
      codeOrSlug: msTeam.brand.joinCode,
      athleteName: 'Coach Second',
      athleteEmail: `second.${nonce}@ocm.edu`,
      birthYear: currentYear - 32,
    });
    const asstMemId = jAsst.summary!.myMembershipId;
    await updateMemberRole({
      callerSid: coachSid,
      teamId: msTeam.brand.teamId,
      membershipId: asstMemId,
      role: 'ASSISTANT_COACH',
      originUrl: baseUrl,
    });

    const allowedDm = await postTeamMessage({
      callerSid: coachSid,
      teamId: msTeam.brand.teamId,
      channelScope: 'DIRECT_TRANSPARENT',
      targetMembershipId: minorMemId,
      body: 'Transparent DM with 2nd coach on roster',
      originUrl: baseUrl,
    });
    expect(allowedDm.ok).toBe(true);

    const allowedComment = await postTeamWorkoutComment({
      callerSid: coachSid,
      teamId: msTeam.brand.teamId,
      targetMembershipId: minorMemId,
      body: 'Workout comment with 2nd coach on roster',
      originUrl: baseUrl,
    });
    expect(allowedComment.ok).toBe(true);

    // teamMessages capped at 200 entries in StoredTeamDocument
    const preCapDoc = (await loadTeamDocRaw(msTeam.brand.teamId))!;
    const seededMessages = Array.from({ length: 205 }, (_, idx) => ({
      ...allowedDm.message!,
      id: `msg_seed_${idx}`,
      body: `Seed message ${idx}`,
    }));
    preCapDoc.teamMessages = seededMessages;
    await saveTeamDocRaw(msTeam.brand.teamId, preCapDoc);

    const capCheckMsg = await postTeamMessage({
      callerSid: coachSid,
      teamId: msTeam.brand.teamId,
      channelScope: 'ALL_TEAM',
      body: 'Message #206 triggers 200 cap',
      originUrl: baseUrl,
    });
    expect(capCheckMsg.ok).toBe(true);
    const postCapDoc = (await loadTeamDocRaw(msTeam.brand.teamId))!;
    expect(postCapDoc.teamMessages?.length).toBe(200);
    expect(postCapDoc.teamMessages?.[0]?.id).toBe(capCheckMsg.message?.id);

    // Approve minor consent + attach guardian email so snapshot sync runs full pipeline
    const docForSync = (await loadTeamDocRaw(msTeam.brand.teamId))!;
    const minorRow = docForSync.memberships.find((m) => m.membershipId === minorMemId)!;
    minorRow.parentConsentStatus = 'ACKNOWLEDGED';
    minorRow.parentGuardianEmail = `guardian.${nonce}@family.test`;
    await saveTeamDocRaw(msTeam.brand.teamId, docForSync);

    // Mock Resend to verify guardian safety alert email sends cleanly OUTSIDE lock and updates deliveryStatus to SENT
    const prevResend = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = 're_test_sprint1b';
    let resendCalls = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('api.resend.com/emails')) {
        resendCalls += 1;
        return new Response(JSON.stringify({ id: `re_1b_${resendCalls}` }), { status: 200 });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    try {
      // Sync snapshot with:
      // - 1 clean Garmin run carrying heavy 1Hz streams + dense routeLatLngs
      // - Strava-only severe HR-drift runs that WOULD trigger pattern watch if not stripped first!
      // - A pain check-in to trigger guardian safety alert email on MIDDLE_SCHOOL team
      await syncAthleteSnapshotAcrossTeams({
        callerSid: minorSid,
        originUrl: baseUrl,
        athleteName: 'Jamie Youth',
        snapshot: {
          hasConnectedWatch: true,
          sharingTier: 'FULL_STREAMS',
          privacySettings: {
            shareWellnessAndHrv: 'COACHES_ONLY',
            sharePmcAndZones: 'COACHES_ONLY',
            shareGpsRoutes: 'COACHES_ONLY',
            stravaComplianceShield: false,
            allowCoachCalendarEdits: true,
          },
          sessionCheckIns: [
            {
              id: `chk_pain_${nonce}`,
              date: daysAgoIso(0),
              rpe: 6,
              painFlag: true,
              painArea: 'SHIN',
              createdAt: new Date().toISOString(),
            },
          ],
          activities: [
            makeRunActivity('garmin-heavy-1', daysAgoIso(1), 145, {
              routeLatLngs: [
                [37.42, -122.08],
                [37.43, -122.09],
              ],
              streams: {
                time: [0, 1, 2, 3],
                heartrate: [140, 145, 148, 150],
                latlng: [
                  [37.42, -122.08],
                  [37.43, -122.09],
                ],
              },
            }),
            // Strava-origin baseline + severe drift runs — MUST NOT feed evaluateSafeSportPatternWatch
            makeRunActivity('strava-drift-base', daysAgoIso(35), 132, {
              stravaId: '555001',
              sourceBadges: ['Strava', 'Garmin'],
            }),
            makeRunActivity('strava-drift-recent', daysAgoIso(2), 166, {
              stravaId: '555002',
              sourceBadges: ['Strava'],
            }),
          ],
        },
      });

      const docAfterSync = (await loadTeamDocRaw(msTeam.brand.teamId))!;
      const syncedMinor = docAfterSync.memberships.find((m) => m.membershipId === minorMemId)!;
      expect(syncedMinor.liveSnapshot?.activities).toHaveLength(1);
      expect(syncedMinor.liveSnapshot?.activities?.[0]?.id).toBe('garmin-heavy-1');
      // Heavy raw 1Hz streams and dense routeLatLngs MUST be stripped from StoredTeamDocument
      expect(syncedMinor.liveSnapshot?.activities?.[0]?.streams).toBeUndefined();
      expect(syncedMinor.liveSnapshot?.activities?.[0]?.routeLatLngs).toBeUndefined();
      // Pattern watch ran ONLY on post-Clean-Room activities -> Strava drift did NOT trigger AMBER/RED
      expect(syncedMinor.liveSnapshot?.safeSportWatch?.trafficLight).toBe('GREEN_CLEAR');
      // MIDDLE_SCHOOL pain alert recorded & delivered via Resend outside lock
      expect(docAfterSync.guardianSafetyAlerts?.[0]?.deliveryStatus).toBe('SENT');
      expect(resendCalls).toBeGreaterThanOrEqual(1);

      // Direct recordGuardianSafetyAlert also delivers outside lock and returns deliveryStatus: 'SENT'
      const manualAlert = await recordGuardianSafetyAlert({
        callerSid: coachSid,
        teamId: msTeam.brand.teamId,
        targetMembershipId: minorMemId,
        category: 'PAIN_FLAG',
        severity: 'CAUTION',
        summary: 'Mild ankle stiffness after strides.',
        painLocation: 'ANKLE',
        originUrl: baseUrl,
      });
      expect(manualAlert.ok).toBe(true);
      expect(manualAlert.alert?.deliveryStatus).toBe('SENT');
    } finally {
      globalThis.fetch = originalFetch;
      if (prevResend === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevResend;
    }

    // Workout Library RBAC: save template as coach, allow athlete, BLOCK PARENT_FOLLOWER
    await saveTeamWorkoutLibraryTemplate({
      callerSid: coachSid,
      teamId: msTeam.brand.teamId,
      originUrl: baseUrl,
      template: {
        name: '6x200m Strides',
        category: 'TRACK',
        sportCategory: 'Running',
        workoutSyntax: '- 6x200m fast/relaxed',
        description: 'Form strides',
        plannedDurationSecs: 1800,
        plannedLoad: 35,
      },
    });
    await followTeamAsParentOrFan({
      callerSid: parentSid,
      codeOrSlug: msTeam.brand.slug,
      followerName: 'Guardian Parent',
      verifiedEmail: `guardian.${nonce}@family.test`,
      originUrl: baseUrl,
    });

    const coachLib = await listTeamWorkoutLibrary({
      callerSid: coachSid,
      teamId: msTeam.brand.teamId,
    });
    expect(coachLib.ok).toBe(true);
    expect(coachLib.templates?.length).toBe(1);

    const athleteLib = await listTeamWorkoutLibrary({
      callerSid: minorSid,
      teamId: msTeam.brand.teamId,
    });
    expect(athleteLib.ok).toBe(true);

    const parentLib = await listTeamWorkoutLibrary({
      callerSid: parentSid,
      teamId: msTeam.brand.teamId,
    });
    expect(parentLib.ok).toBe(false);
  });

  it('4. U18 Weight Shielding in configRouter (/api/config/status & /api/athlete/profile) and athleteStateRouter (/api/athlete-state) + optimistic concurrency 409 Conflict', async () => {
    const nonce = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const currentYear = new Date().getFullYear();

    const minorUser = await findOrCreateUser('magic_link', `minor_wt_${nonce}@hs.edu`, {
      email: `minor_wt_${nonce}@hs.edu`,
      name: 'Minor Runner',
    });
    const minorDob = `${currentYear - 16}-05`;
    await updateUserBirthMonthYear(minorUser.id, minorDob);
    const minorSid = deriveUserSessionSid(minorUser.id);
    const minorCookie = issueSessionToken(minorUser.id, minorSid, 'verified');

    const adultUser = await findOrCreateUser('magic_link', `adult_wt_${nonce}@club.org`, {
      email: `adult_wt_${nonce}@club.org`,
      name: 'Adult Runner',
    });
    await updateUserBirthMonthYear(adultUser.id, `${currentYear - 26}-05`);
    const adultSid = deriveUserSessionSid(adultUser.id);
    const adultCookie = issueSessionToken(adultUser.id, adultSid, 'verified');

    createdVaultKeys.push(
      `athlete_state_user_${minorUser.id}`,
      `athlete_state_user_${adultUser.id}`,
      `session_${minorSid.slice(0, 24)}`,
      `session_${adultSid.slice(0, 24)}`
    );

    // Seed Strava access token in session vault and mock Strava /athlete returning weight: 53.5
    await saveTenantVaultAsync(`session_${minorSid.slice(0, 24)}`, {
      stravaAccessToken: 'tok_minor_strava_1b',
      stravaRefreshToken: 'ref_minor_strava_1b',
      stravaExpiresAt: Math.floor(Date.now() / 1000) + 3600,
    });
    await saveTenantVaultAsync(`session_${adultSid.slice(0, 24)}`, {
      stravaAccessToken: 'tok_adult_strava_1b',
      stravaRefreshToken: 'ref_adult_strava_1b',
      stravaExpiresAt: Math.floor(Date.now() / 1000) + 3600,
    });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('strava.com/api/v3/athlete')) {
        return new Response(
          JSON.stringify({
            id: 424242,
            firstname: 'Track',
            lastname: 'Athlete',
            weight: 53.5,
            ftp: 230,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    try {
      // Minor GET /api/config/status MUST mask stravaAthleteWeightKg
      const minorStatusResp = await originalFetch(`${baseUrl}/api/config/status`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${minorCookie}` },
      });
      expect(minorStatusResp.status).toBe(200);
      const minorStatusJson = (await minorStatusResp.json()) as {
        stravaAthleteWeightKg?: number;
      };
      expect(minorStatusJson.stravaAthleteWeightKg).toBeUndefined();

      // Adult GET /api/config/status preserves stravaAthleteWeightKg
      const adultStatusResp = await originalFetch(`${baseUrl}/api/config/status`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${adultCookie}` },
      });
      expect(adultStatusResp.status).toBe(200);
      const adultStatusJson = (await adultStatusResp.json()) as {
        stravaAthleteWeightKg?: number;
      };
      expect(adultStatusJson.stravaAthleteWeightKg).toBe(53.5);
    } finally {
      globalThis.fetch = originalFetch;
    }

    // Minor POST /api/athlete/profile strips weightKg and enforces safeSportHideWeight
    const profilePost = await originalFetch(`${baseUrl}/api/athlete/profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `${SESSION_COOKIE_NAME}=${minorCookie}`,
      },
      body: JSON.stringify({
        athleteProfile: {
          name: 'Minor Runner',
          weightKg: 52,
          ftp: 220,
        },
      }),
    });
    expect(profilePost.status).toBe(200);
    const profilePostJson = (await profilePost.json()) as {
      ok: boolean;
      athleteProfile: { weightKg?: number; safeSportHideWeight?: boolean };
    };
    expect(profilePostJson.athleteProfile.weightKg).toBeUndefined();
    expect(profilePostJson.athleteProfile.safeSportHideWeight).toBe(true);

    // Minor PUT /api/athlete-state strips weightKg from persisted vault & response
    const minorPut1 = await originalFetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `${SESSION_COOKIE_NAME}=${minorCookie}`,
      },
      body: JSON.stringify({
        athleteProfile: {
          name: 'Minor Runner',
          weightKg: 51.2,
          ftp: 225,
          birthMonthYear: minorDob,
        },
      }),
    });
    expect(minorPut1.status).toBe(200);
    const minorPut1Json = (await minorPut1.json()) as {
      ok: boolean;
      state: { updatedAt: string; athleteProfile?: { weightKg?: number; safeSportHideWeight?: boolean } };
    };
    expect(minorPut1Json.state.athleteProfile?.weightKg).toBeUndefined();
    expect(minorPut1Json.state.athleteProfile?.safeSportHideWeight).toBe(true);
    const v1UpdatedAt = minorPut1Json.state.updatedAt;
    expect(v1UpdatedAt).toBeTruthy();

    // Optimistic concurrency: stale expectedUpdatedAt returns 409 Conflict with latest server state
    const conflictPut = await originalFetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `${SESSION_COOKIE_NAME}=${minorCookie}`,
      },
      body: JSON.stringify({
        expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
        distanceUnit: 'km',
      }),
    });
    expect(conflictPut.status).toBe(409);
    const conflictJson = (await conflictPut.json()) as {
      ok: boolean;
      conflict: boolean;
      state: { updatedAt: string; athleteProfile?: { weightKg?: number } };
    };
    expect(conflictJson.conflict).toBe(true);
    expect(conflictJson.state.updatedAt).toBe(v1UpdatedAt);
    expect(conflictJson.state.athleteProfile?.weightKg).toBeUndefined();

    // Matching expectedUpdatedAt succeeds with 200
    const matchingPut = await originalFetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `${SESSION_COOKIE_NAME}=${minorCookie}`,
      },
      body: JSON.stringify({
        expectedUpdatedAt: v1UpdatedAt,
        distanceUnit: 'km',
      }),
    });
    expect(matchingPut.status).toBe(200);
    const matchingJson = (await matchingPut.json()) as {
      ok: boolean;
      state: { distanceUnit?: string; athleteProfile?: { weightKg?: number } };
    };
    expect(matchingJson.state.distanceUnit).toBe('km');
    expect(matchingJson.state.athleteProfile?.weightKg).toBeUndefined();
  });
});
