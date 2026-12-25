import crypto from 'crypto';
import http from 'http';
import express from 'express';
import type pg from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRouter } from '../server/apiRouter.ts';
import {
  MAX_PUBLIC_PARENT_FOLLOWERS_PER_TEAM,
  confirmParentEmailSubscription,
  fetchExternalMeetPageBestEffort,
  followTeamAsParentOrFan,
  subscribeParentEmailToPublicHub,
  updateTeamExternalSyncConfig,
} from '../server/athleticSyncService.ts';
import { resetRateLimitsForTesting } from '../server/rateLimiter.ts';
import { SESSION_COOKIE_NAME, issueSessionToken } from '../server/securityUtils.ts';
import {
  clearEmailSuppressionListForTestsAsync,
  recordEmailSuppressionAsync,
} from '../server/teamEmailAndOtpService.ts';
import { inviteTeamCoachingStaff, recordTeamAttendanceBatch } from '../server/teamFieldAndDailyOpsService.ts';
import { removeTeamFromDirectoryAndVault } from '../server/teamLifecycleService.ts';
import {
  bulkCreateAndSendInvites,
  claimTeamJoinInvite,
  computeTeamRelationalSyncFingerprint,
  createTeamForCoach,
  loadTeamDocRaw,
  projectTeamSummaryForCaller,
  resendPendingTeamInvites,
  saveTeamDocRaw,
} from '../server/teamService.ts';
import {
  deleteTenantVault,
  setPostgresPoolForTesting,
} from '../server/tokenVault.ts';
import type { TeamOrgType, UnifiedActivity } from '../src/types.ts';

function makeHeavyActivity(id: string): UnifiedActivity {
  return {
    id,
    name: 'Threshold Tempo',
    sportCategory: 'Running',
    environment: 'OUTDOOR',
    subType: 'Road',
    startDateLocal: '2026-10-12T06:42:15',
    movingTimeSecs: 2400,
    distanceMeters: 10000,
    elevationGainMeters: 45,
    trainingLoad: 78,
    avgHr: 164,
    maxHr: 179,
    avgPaceSecsPerKm: 240,
    aerobicDecouplingPct: 1.8,
    efficiencyFactor: 1.51,
    firstHalfEf: 1.52,
    secondHalfEf: 1.5,
    zoneSecs: { hr: [120, 600, 900, 720, 60, 0, 0] },
    sourceBadges: ['Garmin'],
    stravaPrCount: 0,
    segmentEfforts: [],
    routeLatLngs: Array.from({ length: 200 }, (_, i) => [37.3 + i * 0.0002, -121.9] as [number, number]),
    streams: {
      time: Array.from({ length: 300 }, (_, i) => i),
      heartrate: Array.from({ length: 300 }, () => 162),
      latlng: Array.from({ length: 300 }, (_, i) => [37.3 + i * 0.0002, -121.9] as [number, number]),
    },
  };
}

describe('Hardening Sprint 2B: School-Scale Onboarding, NAT Rate Limits, Batched Invites & Team Store Performance', () => {
  const originalFetch = globalThis.fetch;
  const origEnv = { ...process.env };
  const createdTeamIds: string[] = [];
  let server: http.Server;
  let baseUrl = '';

  beforeEach(async () => {
    process.env.SESSION_SECRET = 'test_sprint_2b_secret_key_for_school_scale_998877';
    process.env.VERCEL = '1';
    delete process.env.RESEND_API_KEY;
    setPostgresPoolForTesting(null);
    resetRateLimitsForTesting();
    await clearEmailSuppressionListForTestsAsync();

    const app = express();
    app.use(express.json({ limit: '2mb' }));
    app.use(apiRouter);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    setPostgresPoolForTesting(null);
    process.env = { ...origEnv };
    resetRateLimitsForTesting();
    await clearEmailSuppressionListForTestsAsync();
    for (const id of createdTeamIds.splice(0)) {
      await removeTeamFromDirectoryAndVault(id).catch(() => undefined);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Allows high-school Wi-Fi NAT bursts on OTP and join routes while preserving per-email and per-user rate limits', async () => {
    const tag = crypto.randomBytes(4).toString('hex');
    const sharedNatIp = `203.0.113.${10 + (crypto.randomBytes(1)[0] % 200)}`;
    const dobYear = new Date().getFullYear() - 16;

    // Mock Resend API so production Vercel mode (VERCEL=1) succeeds cleanly for OTP dispatches
    process.env.RESEND_API_KEY = 're_nat_otp_test_key';
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.resend.com/emails') {
        return new Response(JSON.stringify({ id: 're_otp_ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    // 1a. 25 distinct students behind one school Wi-Fi NAT IP can request OTPs (old limit was 10!)
    for (let i = 0; i < 25; i += 1) {
      const resp = await originalFetch(`${baseUrl}/api/auth/email/send-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vercel-forwarded-for': sharedNatIp,
        },
        body: JSON.stringify({
          email: `student_${i}_${tag}@highschool.edu`,
          birthMonthYear: `${dobYear}-05`,
        }),
      });
      expect(resp.status).toBe(200);
    }

    // Per-email limit (5/10m) remains strict!
    const repeatEmail = `repeat_${tag}@highschool.edu`;
    let hitEmail429 = false;
    for (let i = 0; i < 7; i += 1) {
      const resp = await originalFetch(`${baseUrl}/api/auth/email/send-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vercel-forwarded-for': sharedNatIp,
        },
        body: JSON.stringify({
          email: repeatEmail,
          birthMonthYear: `${dobYear}-05`,
        }),
      });
      if (resp.status === 429) {
        hitEmail429 = true;
        break;
      }
    }
    expect(hitEmail429).toBe(true);

    // 1b. 30 distinct students from same school IP pass /verify-otp IP rate limit (old limit was 20!)
    for (let i = 0; i < 30; i += 1) {
      const resp = await originalFetch(`${baseUrl}/api/auth/email/verify-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vercel-forwarded-for': sharedNatIp,
        },
        body: JSON.stringify({
          email: `verify_stu_${i}_${tag}@highschool.edu`,
          code: '000000',
        }),
      });
      // 400 (expired/missing code), NOT 429!
      expect(resp.status).toBe(400);
    }

    // 1c. 70 join-preview lookups + 45 distinct student join-claims from one school NAT IP succeed (old limits were 60 & 40!)
    const coachSid = `coach_nat_${tag}`;
    const team = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `NAT School Track ${tag}`,
      orgType: 'HIGH_SCHOOL',
    });
    createdTeamIds.push(team.brand.teamId);

    for (let i = 0; i < 70; i += 1) {
      const prevRes = await originalFetch(
        `${baseUrl}/api/teams/join-preview?codeOrSlug=${encodeURIComponent(team.brand.joinCode)}`,
        { headers: { 'x-vercel-forwarded-for': sharedNatIp } }
      );
      expect(prevRes.status).toBe(200);
    }

    for (let i = 0; i < 45; i += 1) {
      const athSid = crypto.randomBytes(16).toString('hex');
      const tok = issueSessionToken(`usr_nat_${i}_${tag}`, athSid, 'verified');
      const claimRes = await originalFetch(`${baseUrl}/api/teams/join-claim`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vercel-forwarded-for': sharedNatIp,
          Cookie: `${SESSION_COOKIE_NAME}=${tok}`,
        },
        body: JSON.stringify({
          codeOrSlug: team.brand.joinCode,
          athleteName: `Runner ${i}`,
          birthYear: dobYear,
          deferParentEmail: true,
        }),
      });
      expect(claimRes.status).toBe(200);
    }
  });

  it('2. Enforces distributed rate limits on /follow, /billing/po-invoice, /billing/checkout, and /workouts/export plus 500 follower cap', async () => {
    const tag = crypto.randomBytes(4).toString('hex');
    const coachSid = crypto.randomBytes(16).toString('hex');
    const coachTok = issueSessionToken(`usr_coach_rl_${tag}`, coachSid, 'verified');
    const team = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `Billing & Follow ${tag}`,
      orgType: 'HIGH_SCHOOL',
      externalSync: { enablePublicParentHub: true },
    });
    createdTeamIds.push(team.brand.teamId);

    // 2a. /billing/po-invoice rate limit (10/15m per user -> 11th returns 429 with Retry-After)
    const billingIp = '198.51.100.81';
    let po429: Response | null = null;
    for (let i = 0; i < 12; i += 1) {
      const resp = await originalFetch(
        `${baseUrl}/api/teams/${encodeURIComponent(team.brand.teamId)}/billing/po-invoice`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-vercel-forwarded-for': billingIp,
            Cookie: `${SESSION_COOKIE_NAME}=${coachTok}`,
          },
          body: JSON.stringify({
            planCode: 'SINGLE_PROGRAM_ANNUAL',
            schoolOrDistrictName: 'Test Unified District',
            billingContactEmail: `ap_${tag}@district.edu`,
          }),
        }
      );
      if (resp.status === 429) {
        po429 = resp;
        break;
      }
    }
    expect(po429?.status).toBe(429);
    expect(Number(po429?.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    // 2b. /billing/checkout rate limit (15/15m per user -> 16th returns 429)
    let checkout429: Response | null = null;
    for (let i = 0; i < 17; i += 1) {
      const resp = await originalFetch(
        `${baseUrl}/api/teams/${encodeURIComponent(team.brand.teamId)}/billing/checkout`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-vercel-forwarded-for': billingIp,
            Cookie: `${SESSION_COOKIE_NAME}=${coachTok}`,
          },
          body: JSON.stringify({ planCode: 'SINGLE_PROGRAM_ANNUAL' }),
        }
      );
      if (resp.status === 429) {
        checkout429 = resp;
        break;
      }
    }
    expect(checkout429?.status).toBe(429);
    expect(Number(checkout429?.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    // 2c. /api/teams/follow distributed rate limit (60/10m per IP -> 61st returns 429)
    const followIp = '198.51.100.82';
    let follow429: Response | null = null;
    for (let i = 0; i < 65; i += 1) {
      const resp = await originalFetch(`${baseUrl}/api/teams/follow`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vercel-forwarded-for': followIp,
        },
        body: JSON.stringify({
          codeOrSlug: team.brand.slug,
          followerName: `Fan ${i}`,
        }),
      });
      if (resp.status === 429) {
        follow429 = resp;
        break;
      }
    }
    expect(follow429?.status).toBe(429);
    expect(Number(follow429?.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);

    // 2d. 500 public PARENT_FOLLOWER cap in followTeamAsParentOrFan
    const doc = (await loadTeamDocRaw(team.brand.teamId))!;
    const existingFollowerCount = doc.memberships.filter(
      (m) => m.role === 'PARENT_FOLLOWER' && m.status !== 'REVOKED'
    ).length;
    const needed = MAX_PUBLIC_PARENT_FOLLOWERS_PER_TEAM - existingFollowerCount;
    for (let i = 0; i < needed; i += 1) {
      doc.memberships.push({
        membershipId: `mem_pf_cap_${i}`,
        teamId: team.brand.teamId,
        userSid: `pf_cap_sid_${i}`,
        role: 'PARENT_FOLLOWER',
        squadGroup: 'Parents & Supporters',
        invitedName: `Follower ${i}`,
        isMinorU18: false,
        status: 'ACTIVE',
        invitedAt: new Date().toISOString(),
      });
    }
    await saveTeamDocRaw(team.brand.teamId, doc);

    const cappedFollow = await followTeamAsParentOrFan({
      callerSid: `pf_overflow_${tag}`,
      codeOrSlug: team.brand.slug,
      followerName: 'Overflow Bot',
      originUrl: baseUrl,
    });
    expect(cappedFollow.ok).toBe(false);
    expect(cappedFollow.statusCode).toBe(429);
    expect(cappedFollow.error).toMatch(/maximum number of public followers/i);

    // 2e. /api/workouts/export uses distributed rate limiter (hits Postgres thresh_rate_limits!)
    let pgRateLimitHits = 0;
    const mockPool = {
      on: vi.fn(),
      query: vi.fn(async (sql: string) => {
        if (sql.includes('CREATE TABLE IF NOT EXISTS')) return { rows: [] };
        if (sql.includes('INSERT INTO thresh_rate_limits')) {
          pgRateLimitHits += 1;
          return {
            rows: [{ request_count: pgRateLimitHits, expires_at: Date.now() + 60_000 }],
          };
        }
        return { rows: [] };
      }),
    } as unknown as pg.Pool;
    setPostgresPoolForTesting(mockPool);

    const exportRes = await originalFetch(`${baseUrl}/api/workouts/export`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-vercel-forwarded-for': '198.51.100.83',
      },
      body: JSON.stringify({
        name: '8x400m Track',
        sportCategory: 'Running',
        workoutSyntax: '- 8x 400m 105% Pace',
      }),
    });
    expect(exportRes.status).toBe(200);
    expect(pgRateLimitHits).toBe(1);
  });

  it('3. Batches bulkCreateAndSendInvites and resendPendingTeamInvites via Resend /emails/batch (100/chunk with CC) and defaults photo attestation on all youth orgs', async () => {
    const tag = crypto.randomBytes(4).toString('hex');
    const coachSid = `coach_batch_${tag}`;

    // 3a. requirePhotoOptOutAlbumAttestation defaults ON for HIGH_SCHOOL, MIDDLE_SCHOOL, YOUTH_CLUB; OFF for COLLEGIATE
    const hsTeam = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `Batch HS ${tag}`,
      orgType: 'HIGH_SCHOOL',
    });
    const msTeam = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `Batch MS ${tag}`,
      orgType: 'MIDDLE_SCHOOL' as TeamOrgType,
    });
    const youthClubTeam = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `Batch Youth Club ${tag}`,
      orgType: 'YOUTH_CLUB' as TeamOrgType,
    });
    const collegeTeam = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `Batch College ${tag}`,
      orgType: 'COLLEGIATE',
    });
    createdTeamIds.push(
      hsTeam.brand.teamId,
      msTeam.brand.teamId,
      youthClubTeam.brand.teamId,
      collegeTeam.brand.teamId
    );
    expect(hsTeam.brand.requirePhotoOptOutAlbumAttestation).toBe(true);
    expect(msTeam.brand.requirePhotoOptOutAlbumAttestation).toBe(true);
    expect(youthClubTeam.brand.requirePhotoOptOutAlbumAttestation).toBe(true);
    expect(collegeTeam.brand.requirePhotoOptOutAlbumAttestation).toBe(false);

    // 3b. Suppress one email, then bulk invite 121 athletes (120 deliverable -> 2 batch calls: 100 + 20)
    const suppressedAddr = `bounced_${tag}@school.edu`;
    await recordEmailSuppressionAsync(suppressedAddr, 'bounced');

    process.env.RESEND_API_KEY = 're_batch_test_key';
    const batchPayloads: Array<Array<{ to: string[]; cc?: string[] }>> = [];
    let singleEmailCalls = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://api.resend.com/emails/batch') {
        const parsed = JSON.parse(String(init?.body || '[]')) as Array<{
          to: string[];
          cc?: string[];
        }>;
        batchPayloads.push(parsed);
        return new Response(
          JSON.stringify({ data: parsed.map((_, idx) => ({ id: `re_b_${idx}` })) }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://api.resend.com/emails') {
        singleEmailCalls += 1;
        return new Response(JSON.stringify({ id: 're_single' }), { status: 200 });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const rows = [
      {
        invitedName: 'Bounced Athlete',
        invitedEmail: suppressedAddr,
        parentGuardianEmail: `p_bounced_${tag}@family.org`,
        squadGroup: 'Varsity',
        isMinorU18: true,
      },
      ...Array.from({ length: 120 }, (_, i) => ({
        invitedName: `Athlete ${i + 1}`,
        invitedEmail: `ath_${i + 1}_${tag}@school.edu`,
        parentGuardianEmail: `parent_${i + 1}_${tag}@family.org`,
        squadGroup: 'Varsity',
        isMinorU18: true,
      })),
    ];

    const bulkRes = await bulkCreateAndSendInvites({
      callerSid: coachSid,
      teamId: hsTeam.brand.teamId,
      originUrl: baseUrl,
      rows,
      sendEmailsNow: true,
    });

    expect(bulkRes.addedCount).toBe(121);
    expect(bulkRes.emailedCount).toBe(120);
    expect(singleEmailCalls).toBe(0);
    expect(batchPayloads).toHaveLength(2);
    expect(batchPayloads[0]).toHaveLength(100);
    expect(batchPayloads[1]).toHaveLength(20);
    expect(batchPayloads[0][0].cc).toEqual([`parent_1_${tag}@family.org`]);

    const bouncedMem = bulkRes.summary!.memberships.find((m) => m.invitedEmail === suppressedAddr);
    expect(bouncedMem?.emailDeliveryStatus).toBe('FAILED');
    const okMem = bulkRes.summary!.memberships.find(
      (m) => m.invitedEmail === `ath_1_${tag}@school.edu`
    );
    expect(okMem?.emailDeliveryStatus).toBe('SENT_RESEND');

    // 3c. resendPendingTeamInvites also uses /emails/batch in 100-item chunks
    batchPayloads.length = 0;
    const resendRes = await resendPendingTeamInvites({
      callerSid: coachSid,
      teamId: hsTeam.brand.teamId,
      originUrl: baseUrl,
      membershipId: 'ALL_PENDING',
    });
    expect(resendRes.emailedCount).toBe(120);
    expect(singleEmailCalls).toBe(0);
    expect(batchPayloads).toHaveLength(2);
    expect(batchPayloads[0]).toHaveLength(100);
    expect(batchPayloads[1]).toHaveLength(20);
    expect(batchPayloads[0][0].cc).toEqual([`parent_1_${tag}@family.org`]);
  });

  it('4. Blocks name-only ghost roster slot hijacking on youth teams while permitting inviteToken and verified email claims', async () => {
    const tag = crypto.randomBytes(4).toString('hex');
    const coachSid = `coach_ghost_${tag}`;
    const attackerSid = `attacker_ghost_${tag}`;
    const legitSid = `legit_ghost_${tag}`;

    const hsTeam = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `Ghost Guard MS ${tag}`,
      orgType: 'MIDDLE_SCHOOL' as TeamOrgType,
    });
    createdTeamIds.push(hsTeam.brand.teamId);

    // Coach creates an email-less ghost athlete slot with pre-seeded coach-recorded marks
    const bulk = await bulkCreateAndSendInvites({
      callerSid: coachSid,
      teamId: hsTeam.brand.teamId,
      originUrl: baseUrl,
      sendEmailsNow: false,
      rows: [
        {
          invitedName: 'Jordan Reyes',
          squadGroup: 'Distance',
          graduationYear: 2030,
          seedMarkOrFtp: '5:12 1600m',
          isMinorU18: true,
        },
      ],
    });
    const ghostMem = bulk.summary!.memberships.find((m) => m.invitedName === 'Jordan Reyes')!;
    const ghostToken = new URL(ghostMem.magicJoinUrl!).searchParams.get('t')!;

    // Attacker tries to hijack ghost slot by athleteName + graduationYear alone (NO token, NO email match)
    const hijackRes = await claimTeamJoinInvite({
      callerSid: attackerSid,
      originUrl: baseUrl,
      codeOrSlug: hsTeam.brand.joinCode,
      athleteName: 'Jordan Reyes',
      graduationYear: 2030,
      birthYear: new Date().getFullYear() - 14,
      deferParentEmail: true,
    });
    expect(hijackRes.ok).toBe(true);
    expect(hijackRes.summary!.myMembershipId).not.toBe(ghostMem.membershipId);

    // Verify original ghost slot was NOT hijacked
    const midDoc = (await loadTeamDocRaw(hsTeam.brand.teamId))!;
    const untouchedGhost = midDoc.memberships.find((m) => m.membershipId === ghostMem.membershipId)!;
    expect(untouchedGhost.userSid).toBeUndefined();
    expect(untouchedGhost.status).toBe('INVITED');

    // Legitimate athlete with the coach's magic inviteToken claims the ghost slot cleanly
    const legitClaim = await claimTeamJoinInvite({
      callerSid: legitSid,
      originUrl: baseUrl,
      codeOrSlug: hsTeam.brand.slug,
      inviteToken: ghostToken,
      athleteName: 'Jordan Reyes',
      birthYear: new Date().getFullYear() - 14,
      parentGuardianEmail: `parent_jordan_${tag}@family.org`,
    });
    expect(legitClaim.ok).toBe(true);
    expect(legitClaim.summary!.myMembershipId).toBe(ghostMem.membershipId);
    const afterDoc = (await loadTeamDocRaw(hsTeam.brand.teamId))!;
    expect(
      afterDoc.memberships.find((m) => m.membershipId === ghostMem.membershipId)?.userSid
    ).toBe(legitSid);
  });

  it('5. Skips Postgres relational rewrites when memberships/guardians are unchanged, enforces MIDDLE_SCHOOL parity, and strips heavy streams/routeLatLngs from team summaries', async () => {
    const tag = crypto.randomBytes(4).toString('hex');
    const coachSid = `coach_perf_${tag}`;
    const athSid = `ath_perf_${tag}`;

    const vaultRows = new Map<string, string>();
    let memberDeleteCount = 0;
    let guardianDeleteCount = 0;

    const handleQuery = async (sql: string, params?: unknown[]) => {
      const trimmed = sql.trim();
      if (
        trimmed === 'BEGIN' ||
        trimmed === 'COMMIT' ||
        trimmed === 'ROLLBACK' ||
        trimmed.startsWith('SET LOCAL') ||
        trimmed.startsWith('SAVEPOINT') ||
        trimmed.startsWith('RELEASE SAVEPOINT') ||
        trimmed.startsWith('ROLLBACK TO SAVEPOINT') ||
        trimmed.includes('CREATE TABLE IF NOT EXISTS') ||
        trimmed.startsWith('SELECT pg_advisory_xact_lock')
      ) {
        return { rows: [] };
      }
      if (trimmed.startsWith('SELECT encrypted_envelope FROM thresh_tenant_vault')) {
        const env = vaultRows.get(String(params?.[0] || ''));
        return { rows: env ? [{ encrypted_envelope: env }] : [] };
      }
      if (trimmed.startsWith('INSERT INTO thresh_tenant_vault')) {
        vaultRows.set(String(params?.[0] || ''), String(params?.[1] || ''));
        return { rows: [] };
      }
      if (trimmed.startsWith('DELETE FROM thresh_tenant_vault')) {
        vaultRows.delete(String(params?.[0] || ''));
        return { rows: [] };
      }
      if (trimmed.startsWith('DELETE FROM thresh_team_members')) {
        memberDeleteCount += 1;
        return { rows: [] };
      }
      if (trimmed.startsWith('DELETE FROM thresh_team_guardian_emails')) {
        guardianDeleteCount += 1;
        return { rows: [] };
      }
      return { rows: [] };
    };

    const mockPool = {
      on: vi.fn(),
      connect: vi.fn(async () => ({
        query: vi.fn(handleQuery),
        release: vi.fn(),
      })),
      query: vi.fn(handleQuery),
    } as unknown as pg.Pool;

    setPostgresPoolForTesting(mockPool);

    // Initial team creation MUST write relational rows (1x)
    const team = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `Middle School Perf ${tag}`,
      orgType: 'MIDDLE_SCHOOL' as TeamOrgType,
    });
    const teamId = team.brand.teamId;
    createdTeamIds.push(teamId);
    expect(memberDeleteCount).toBe(1);
    expect(guardianDeleteCount).toBe(1);

    // Non-roster update (attendance tick) MUST skip relational DELETE+INSERT!
    const coachMemId = team.myMembershipId;
    await recordTeamAttendanceBatch({
      callerSid: coachSid,
      teamId,
      date: '2026-10-12',
      entries: [{ membershipId: coachMemId, status: 'PRESENT' }],
      originUrl: baseUrl,
    });
    expect(memberDeleteCount).toBe(1);
    expect(guardianDeleteCount).toBe(1);

    // Roster mutation (new athlete + guardian email) MUST re-sync relational rows!
    const doc = (await loadTeamDocRaw(teamId))!;
    const fpBefore = computeTeamRelationalSyncFingerprint(doc);
    doc.brand.defaultSafeSportShield = false; // Even if toggled off, MIDDLE_SCHOOL must enforce U18 weight & GPS shielding!
    doc.memberships.push({
      membershipId: `mem_ms_ath_${tag}`,
      teamId,
      userSid: athSid,
      role: 'ATHLETE',
      squadGroup: 'Distance',
      invitedName: 'Sam Patel',
      invitedEmail: `sam_${tag}@ms.edu`,
      parentGuardianEmail: `mom_${tag}@family.org`,
      isMinorU18: true,
      status: 'ACTIVE',
      invitedAt: new Date().toISOString(),
      liveSnapshot: {
        updatedAt: new Date().toISOString(),
        hasConnectedWatch: true,
        verdictLabel: 'Ready',
        readinessScore: 82,
        ctl: 30,
        atl: 28,
        tsb: 2,
        acuteLoad7d: 180,
        lowAerobicPct: 80,
        highAerobicPct: 15,
        neuromuscularPct: 5,
        caraHours7d: 5.5,
        ftpWatts: 220,
        safeSportHideWeight: false,
        activities: [
          {
            ...makeHeavyActivity('heavy-live-1'),
            weightKg: 54,
          } as UnifiedActivity,
        ],
        wellnessDays: [
          {
            date: '2026-10-12',
            ctl: 30,
            atl: 28,
            tsb: 2,
            rampRate: 1.5,
            hrvRMSSD: 72,
            hrvBaseline7d: 70,
            restingHR: 52,
            sleepSecs: 28800,
            sleepScore: 86,
            weightKg: 54,
            readinessStatus: 'Optimal',
            dailyLoad: 65,
          },
        ],
      },
      coachRecordedActivities: [
        {
          ...makeHeavyActivity('heavy-coach-1'),
          weightKg: 54,
        } as UnifiedActivity,
      ],
    });
    const fpAfter = computeTeamRelationalSyncFingerprint(doc);
    expect(fpAfter).not.toBe(fpBefore);
    await saveTeamDocRaw(teamId, doc);
    expect(memberDeleteCount).toBe(2);
    expect(guardianDeleteCount).toBe(2);

    // Project summary for coach AND self:
    // - MIDDLE_SCHOOL enforces U18 weight masking + timestamp coarsening + requireGuardianCcForMinors
    // - Heavy raw streams & dense routeLatLngs are stripped from both liveSnapshot.activities and coachRecordedActivities
    const loadedDoc = (await loadTeamDocRaw(teamId))!;
    const coachProj = projectTeamSummaryForCaller(loadedDoc, coachSid, baseUrl)!;
    const selfProj = projectTeamSummaryForCaller(loadedDoc, athSid, baseUrl)!;

    expect(coachProj.messagingPolicy?.requireGuardianCcForMinors).toBe(true);
    const coachAth = coachProj.memberships.find((m) => m.userSid === athSid)!;
    const coachActRecord = coachAth.liveSnapshot?.activities?.[0] as
      | (UnifiedActivity & { weightKg?: number })
      | undefined;
    const coachRecordedRecord = coachAth.coachRecordedActivities?.[0] as
      | (UnifiedActivity & { weightKg?: number })
      | undefined;
    expect(coachAth.liveSnapshot?.wellnessDays?.[0]?.weightKg).toBe(0);
    expect(coachActRecord?.weightKg).toBeUndefined();
    expect(coachActRecord?.startDateLocal).toBe('2026-10-12T09:00:00');
    expect(coachActRecord?.streams).toBeUndefined();
    expect(coachActRecord?.routeLatLngs).toBeUndefined();
    expect(coachRecordedRecord?.streams).toBeUndefined();
    expect(coachRecordedRecord?.routeLatLngs).toBeUndefined();
    expect(coachRecordedRecord?.weightKg).toBeUndefined();

    const selfAth = selfProj.memberships.find((m) => m.userSid === athSid)!;
    expect(selfAth.liveSnapshot?.activities?.[0]?.streams).toBeUndefined();
    expect(selfAth.liveSnapshot?.activities?.[0]?.routeLatLngs).toBeUndefined();

    // Clean up vault key cleanly
    setPostgresPoolForTesting(null);
    await deleteTenantVault(`team_doc_${teamId}`);
  });

  it('6. Promotes existing PARENT_FOLLOWER to ASSISTANT_COACH, slims router responses, blocks SSRF redirects (maxRedirects=0), and prevents subscriber email enumeration', async () => {
    const tag = crypto.randomBytes(4).toString('hex');
    const coachSid = crypto.randomBytes(16).toString('hex');
    const parentSid = crypto.randomBytes(16).toString('hex');
    const coachTok = issueSessionToken(`usr_coach_ops_${tag}`, coachSid, 'verified');

    const team = await createTeamForCoach({
      callerSid: coachSid,
      originUrl: baseUrl,
      name: `Volunteer Coach HS ${tag}`,
      orgType: 'HIGH_SCHOOL',
      externalSync: { enablePublicParentHub: true },
    });
    const teamId = team.brand.teamId;
    createdTeamIds.push(teamId);

    // 6a. Parent joins as PARENT_FOLLOWER, then coach invites them as ASSISTANT_COACH -> promoted in place!
    const parentEmail = `parent.coach.${tag}@family.org`;
    const parentJoin = await claimTeamJoinInvite({
      callerSid: parentSid,
      originUrl: baseUrl,
      codeOrSlug: team.brand.joinCode,
      joinRole: 'PARENT_FOLLOWER',
      athleteName: 'Coach Mom',
      athleteEmail: parentEmail,
    });
    expect(parentJoin.ok).toBe(true);
    const parentMemId = parentJoin.summary!.myMembershipId;

    const promoteRes = await inviteTeamCoachingStaff({
      callerSid: coachSid,
      teamId,
      staffName: 'Sarah Volunteer',
      staffEmail: parentEmail,
      role: 'ASSISTANT_COACH',
      coachSpecialtyTitle: 'Volunteer Distance Coach',
      coachEventGroups: ['DISTANCE'],
      originUrl: baseUrl,
    });
    expect(promoteRes.ok).toBe(true);
    expect(promoteRes.member?.membershipId).toBe(parentMemId);
    expect(promoteRes.member?.role).toBe('ASSISTANT_COACH');
    expect(promoteRes.member?.status).toBe('ACTIVE');
    expect(promoteRes.member?.coachEventGroups).toEqual(['DISTANCE']);
    expect(promoteRes.member?.coachSpecialtyTitle).toBe('Volunteer Distance Coach');

    // Existing ASSISTANT_COACH email is still blocked from duplicate staff invite
    const dupStaffRes = await inviteTeamCoachingStaff({
      callerSid: coachSid,
      teamId,
      staffName: 'Duplicate Coach',
      staffEmail: parentEmail,
      role: 'ASSISTANT_COACH',
      originUrl: baseUrl,
    });
    expect(dupStaffRes.ok).toBe(false);

    // 6b. Slimmed router mutation responses omit redundant `teams` array while returning `team`
    const attResp = await originalFetch(
      `${baseUrl}/api/teams/${encodeURIComponent(teamId)}/attendance`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${coachTok}`,
        },
        body: JSON.stringify({
          date: '2026-10-14',
          entries: [{ membershipId: team.myMembershipId, status: 'PRESENT' }],
        }),
      }
    );
    expect(attResp.status).toBe(200);
    const attJson = (await attResp.json()) as { ok: boolean; team?: unknown; teams?: unknown };
    expect(attJson.ok).toBe(true);
    expect(attJson.team).toBeDefined();
    expect(attJson.teams).toBeUndefined();

    const seasonResp = await originalFetch(
      `${baseUrl}/api/teams/${encodeURIComponent(teamId)}/seasons`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${coachTok}`,
        },
        body: JSON.stringify({
          label: 'Spring 2027 Track',
          seasonCode: 'SPRING_TRACK',
        }),
      }
    );
    expect(seasonResp.status).toBe(201);
    const seasonJson = (await seasonResp.json()) as { ok: boolean; team?: unknown; teams?: unknown };
    expect(seasonJson.ok).toBe(true);
    expect(seasonJson.team).toBeDefined();
    expect(seasonJson.teams).toBeUndefined();

    // 6c. fetchExternalMeetPageBestEffort passes maxRedirects: 0 so allowlisted domain cannot 302 to untrusted host
    const fetchedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const u = String(input);
      fetchedUrls.push(u);
      return new Response(null, {
        status: 302,
        headers: { location: 'https://untrusted-attacker.example.com/secret' },
      });
    }) as typeof fetch;

    const redirectAttempt = await fetchExternalMeetPageBestEffort({
      callerSid: coachSid,
      teamId,
      targetUrl: 'https://www.athletic.net/TrackAndField/meet/123456/results',
    });
    expect(redirectAttempt.ok).toBe(false);
    expect(fetchedUrls.every((u) => !u.includes('untrusted-attacker.example.com'))).toBe(true);

    // 6d. POST /api/teams/public/:slug/subscribe returns generic confirmation message (never ALREADY_CONFIRMED)
    process.env.RESEND_API_KEY = 're_sub_enum_test';
    await updateTeamExternalSyncConfig({
      callerSid: coachSid,
      teamId,
      originUrl: baseUrl,
      config: { enablePublicParentHub: true },
    });

    const sentConfirmTexts: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.resend.com/emails') {
        const body = JSON.parse(String(init?.body || '{}')) as { text?: string };
        sentConfirmTexts.push(body.text || '');
        return new Response(JSON.stringify({ id: `em_${sentConfirmTexts.length}` }), { status: 200 });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const subEmail = `parent_enum_${tag}@family.org`;
    const firstSub = await subscribeParentEmailToPublicHub({
      slugOrCode: team.brand.slug,
      email: subEmail,
      originUrl: baseUrl,
    });
    expect(firstSub.ok).toBe(true);
    expect(firstSub.status).toBe('PENDING_CONFIRMATION');
    expect(sentConfirmTexts).toHaveLength(1);

    const tokenMatch = sentConfirmTexts[0].match(/subscribe\/confirm\?token=([^\s]+)/);
    expect(tokenMatch?.[1]).toBeTruthy();
    const confirmRes = await confirmParentEmailSubscription({
      slugOrCode: team.brand.slug,
      token: decodeURIComponent(tokenMatch![1]),
    });
    expect(confirmRes.ok).toBe(true);

    // Re-subscribing an ALREADY CONFIRMED email must return indistinguishable response & NOT send spam!
    const repeatSub = await subscribeParentEmailToPublicHub({
      slugOrCode: team.brand.slug,
      email: subEmail,
      originUrl: baseUrl,
    });
    expect(repeatSub.ok).toBe(true);
    expect(repeatSub.status).toBe('PENDING_CONFIRMATION');
    expect(repeatSub.status).not.toBe('ALREADY_CONFIRMED');
    expect(repeatSub.message).toBe(firstSub.message);
    expect(repeatSub.emailSent).toBe(firstSub.emailSent);
    expect(sentConfirmTexts).toHaveLength(1); // No duplicate email sent!
  });
});
