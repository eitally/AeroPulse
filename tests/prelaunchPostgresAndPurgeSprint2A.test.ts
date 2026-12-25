import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { Request, Response } from 'express';
import type pg from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  POSTGRES_POOL_CONFIG_DEFAULTS,
  REQUIRED_POSTGRES_TABLES,
  appendAuditLogAsync,
  consumeRateLimitPostgresAsync,
  deleteMemberPostgresRowsAsync,
  deleteTeamPostgresRowsAsync,
  deleteTenantVault,
  encryptJsonForVault,
  findTeamIdsForUserPostgresAsync,
  getVaultKeySourceStatus,
  loadTenantVaultAsync,
  pruneExpiredPostgresRateLimitsAsync,
  resetVaultKeyWarningForTesting,
  sanitizeTenantId,
  saveTenantVaultAsync,
  setPostgresPoolForTesting,
  withDistributedVaultLock,
  withTeamRowLock,
  withVaultLock,
} from '../server/tokenVault.ts';
import {
  SESSION_COOKIE_NAME,
  deriveUserSessionSid,
  getSessionSecretSourceStatus,
  issueSessionToken,
  resetSessionSecretWarningForTesting,
} from '../server/securityUtils.ts';
import {
  checkDistributedRateLimitAsync,
  resetRateLimitsForTesting,
} from '../server/rateLimiter.ts';
import {
  buildUserDataExportPayload,
  deleteThreshAccountPermanently,
  formatUserDataExportCsv,
} from '../server/accountLifecycleService.ts';
import { removeTeamFromDirectoryAndVault } from '../server/teamLifecycleService.ts';
import { createTeamForCoach, claimTeamJoinInvite } from '../server/teamService.ts';
import { findOrCreateUser, updateUserBirthMonthYear } from '../server/authService.ts';
import { loadTeamDocRaw } from '../server/teamStoreCore.ts';
import {
  executePurgeTeamCli,
  parsePurgeTeamCliArgs,
} from '../scripts/purgeTeamData.mjs';

const ENV_KEYS = [
  'NODE_ENV',
  'VERCEL',
  'VITEST',
  'TOKEN_VAULT_KEY',
  'OAUTH_ENCRYPTION_KEY',
  'SESSION_SECRET',
  'STRAVA_CLIENT_SECRET',
  'CRON_SECRET',
  'DATABASE_URL',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
] as const;

describe('Pre-Launch Hardening Sprint 2A: Postgres DDL Safety, FERPA/COPPA Purge, Secret Hygiene & Atomic Rate Limiter', () => {
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};
  const origFetch = globalThis.fetch;
  const createdTeamIds: string[] = [];
  const tempVaultKeys: string[] = [];

  beforeEach(() => {
    for (const k of ENV_KEYS) {
      savedEnv[k] = process.env[k];
    }
    process.env.SESSION_SECRET = 'sprint2a_dedicated_session_secret_0123456789abcdef';
    process.env.TOKEN_VAULT_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    delete process.env.DATABASE_URL;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    setPostgresPoolForTesting(null);
    resetRateLimitsForTesting();
    resetVaultKeyWarningForTesting();
    resetSessionSecretWarningForTesting();
  });

  afterEach(async () => {
    globalThis.fetch = origFetch;
    setPostgresPoolForTesting(null);
    while (createdTeamIds.length > 0) {
      const tid = createdTeamIds.pop();
      if (tid) await removeTeamFromDirectoryAndVault(tid).catch(() => undefined);
    }
    while (tempVaultKeys.length > 0) {
      const key = tempVaultKeys.pop();
      if (key) await deleteTenantVault(key).catch(() => undefined);
    }
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    resetVaultKeyWarningForTesting();
    resetSessionSecretWarningForTesting();
    vi.restoreAllMocks();
  });

  describe('1. Cold-Start Postgres DDL Safety, Pool Guardrails & Index-Friendly Queries', () => {
    it('configures 15s statement/query timeout alongside 5s connection timeout defaults', () => {
      expect(POSTGRES_POOL_CONFIG_DEFAULTS.connectionTimeoutMillis).toBe(5_000);
      expect(POSTGRES_POOL_CONFIG_DEFAULTS.statement_timeout).toBe(15_000);
      expect(POSTGRES_POOL_CONFIG_DEFAULTS.query_timeout).toBe(15_000);
    });

    it('skips DDL completely on cold start when to_regclass confirms all required tables exist', async () => {
      const executedSql: string[] = [];
      const mockPool = {
        query: vi.fn(async (sql: string) => {
          executedSql.push(sql);
          if (sql.includes('to_regclass')) {
            return { rows: [{ existing_count: REQUIRED_POSTGRES_TABLES.length }] };
          }
          return { rows: [] };
        }),
        on: vi.fn(),
        end: vi.fn(async () => undefined),
      } as unknown as pg.Pool;

      setPostgresPoolForTesting(mockPool);
      await loadTenantVaultAsync(`cold_start_skip_${Date.now()}`, null);

      expect(executedSql.some((s) => s.includes('to_regclass'))).toBe(true);
      expect(executedSql.some((s) => s.includes('CREATE TABLE'))).toBe(false);
    });

    it('serializes first-time schema bootstrap with pg_advisory_xact_lock and deduplicates concurrent cold-start calls', async () => {
      const executedSql: string[] = [];
      const mockPool = {
        query: vi.fn(async (sql: string) => {
          executedSql.push(sql);
          if (sql.includes('to_regclass')) {
            return { rows: [{ existing_count: 0 }] };
          }
          if (sql.includes('CREATE TABLE IF NOT EXISTS')) {
            await new Promise((r) => setTimeout(r, 15));
            return { rows: [] };
          }
          return { rows: [] };
        }),
        on: vi.fn(),
        end: vi.fn(async () => undefined),
      } as unknown as pg.Pool;

      setPostgresPoolForTesting(mockPool);
      await Promise.all([
        loadTenantVaultAsync('concurrent_boot_a', null),
        loadTenantVaultAsync('concurrent_boot_b', null),
        loadTenantVaultAsync('concurrent_boot_c', null),
      ]);

      const ddlCalls = executedSql.filter((s) => s.includes('CREATE TABLE IF NOT EXISTS'));
      expect(ddlCalls).toHaveLength(1);
      expect(ddlCalls[0]).toContain(
        "pg_advisory_xact_lock(hashtext('meetready_schema_bootstrap_v1'))"
      );
      expect(ddlCalls[0]).toContain('DO $$');
    });

    it('uses index-friendly invited_email comparisons (no LOWER()) in findTeamIdsForUserPostgresAsync and deleteMemberPostgresRowsAsync', async () => {
      const executedSql: Array<{ sql: string; params: unknown[] }> = [];
      const mockPool = {
        query: vi.fn(async (sql: string, params: unknown[] = []) => {
          executedSql.push({ sql, params });
          if (sql.includes('to_regclass')) {
            return { rows: [{ existing_count: REQUIRED_POSTGRES_TABLES.length }] };
          }
          if (sql.includes('FROM thresh_team_members')) {
            return { rows: [{ team_id: 'tm_idx_1' }] };
          }
          return { rows: [] };
        }),
        on: vi.fn(),
        end: vi.fn(async () => undefined),
      } as unknown as pg.Pool;

      setPostgresPoolForTesting(mockPool);

      const byBoth = await findTeamIdsForUserPostgresAsync('sid_1', 'Coach.Upper@School.EDU');
      expect(byBoth).toEqual(['tm_idx_1']);
      const byEmailOnly = await findTeamIdsForUserPostgresAsync(null, 'Coach.Upper@School.EDU');
      expect(byEmailOnly).toEqual(['tm_idx_1']);

      await deleteMemberPostgresRowsAsync({
        teamId: 'tm_idx_1',
        emails: ['Coach.Upper@School.EDU'],
      });
      await deleteMemberPostgresRowsAsync({
        emails: ['Coach.Upper@School.EDU'],
      });

      const emailQueries = executedSql.filter((q) => q.sql.includes('invited_email'));
      expect(emailQueries.length).toBeGreaterThanOrEqual(4);
      for (const q of emailQueries) {
        expect(q.sql).not.toContain('LOWER(invited_email)');
      }
      expect(
        emailQueries.some((q) => JSON.stringify(q.params).includes('coach.upper@school.edu'))
      ).toBe(true);
    });

    it('acquires pg_advisory_xact_lock via withDistributedVaultLock & critical withVaultLock keys and reuses tx client when nested', async () => {
      const clientQueries: Array<{ sql: string; params: unknown[] }> = [];
      let connectCount = 0;

      const mockPool = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('to_regclass')) {
            return { rows: [{ existing_count: REQUIRED_POSTGRES_TABLES.length }] };
          }
          return { rows: [] };
        }),
        connect: vi.fn(async () => {
          connectCount += 1;
          return {
            query: vi.fn(async (sql: string, params: unknown[] = []) => {
              clientQueries.push({ sql: sql.trim(), params });
              return { rows: [] };
            }),
            release: vi.fn(),
          };
        }),
        on: vi.fn(),
        end: vi.fn(async () => undefined),
      } as unknown as pg.Pool;

      setPostgresPoolForTesting(mockPool);

      await withVaultLock('teams_index_v1', async () => {
        await withVaultLock('public_meet:spring-invitational', async () => {
          await withTeamRowLock('tm_nested_1', async () => {
            await withDistributedVaultLock('athlete_state_user_usr_1', async () => 'ok');
          });
        });
      });

      // Outer distributed lock opened 1 tx client; all nested locks reused it without deadlocking.
      expect(connectCount).toBe(1);
      const lockSeeds = clientQueries
        .filter((q) => q.sql.startsWith('SELECT pg_advisory_xact_lock'))
        .map((q) => String(q.params[0]));
      expect(lockSeeds).toContain('teams_index_v1');
      expect(lockSeeds).toContain(sanitizeTenantId('public_meet:spring-invitational'));
      expect(lockSeeds).toContain('tm_nested_1');
      expect(lockSeeds).toContain('athlete_state_user_usr_1');
      expect(clientQueries.some((q) => q.sql === 'BEGIN')).toBe(true);
      expect(clientQueries.some((q) => q.sql === 'COMMIT')).toBe(true);
    });

    it('skips redundant thresh_tenant_vault read-modify-write in appendAuditLogAsync when Postgres thresh_audit_log persists row', async () => {
      const executedSql: string[] = [];
      const mockPool = {
        query: vi.fn(async (sql: string, params: unknown[] = []) => {
          executedSql.push(sql);
          if (sql.includes('to_regclass')) {
            return { rows: [{ existing_count: REQUIRED_POSTGRES_TABLES.length }] };
          }
          if (sql.includes('INSERT INTO thresh_audit_log')) {
            return { rows: [{ event_id: String(params[0]) }] };
          }
          return { rows: [] };
        }),
        on: vi.fn(),
        end: vi.fn(async () => undefined),
      } as unknown as pg.Pool;

      setPostgresPoolForTesting(mockPool);
      const entry = await appendAuditLogAsync({
        teamId: 'tm_audit_no_double_write',
        actorSid: 'coach_1',
        action: 'AUDIT_SINGLE_WRITE_TEST',
      });
      expect(entry.eventId).toMatch(/^aud_/);
      expect(executedSql.some((s) => s.includes('INSERT INTO thresh_audit_log'))).toBe(true);
      expect(executedSql.some((s) => s.includes('thresh_tenant_vault'))).toBe(false);
    });

    it('does not run unawaited DELETE inside consumeRateLimitPostgresAsync and exports awaited pruneExpiredPostgresRateLimitsAsync', async () => {
      const executedSql: string[] = [];
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.0001);
      const mockPool = {
        query: vi.fn(async (sql: string) => {
          executedSql.push(sql);
          if (sql.includes('to_regclass')) {
            return { rows: [{ existing_count: REQUIRED_POSTGRES_TABLES.length }] };
          }
          if (sql.includes('INSERT INTO thresh_rate_limits')) {
            return { rows: [{ request_count: 1, expires_at: Date.now() + 60_000 }] };
          }
          if (sql.includes('DELETE FROM thresh_rate_limits')) {
            return { rows: [], rowCount: 42 };
          }
          return { rows: [] };
        }),
        on: vi.fn(),
        end: vi.fn(async () => undefined),
      } as unknown as pg.Pool;

      setPostgresPoolForTesting(mockPool);
      const rl = await consumeRateLimitPostgresAsync('rl_no_orphan', 10, 60_000);
      expect(rl?.allowed).toBe(true);
      expect(executedSql.some((s) => s.includes('DELETE FROM thresh_rate_limits'))).toBe(false);

      const pruned = await pruneExpiredPostgresRateLimitsAsync();
      expect(pruned).toEqual({ postgresConfigured: true, rateLimitsPruned: 42 });
      expect(executedSql.some((s) => s.includes('DELETE FROM thresh_rate_limits'))).toBe(true);
      randomSpy.mockRestore();
    });
  });

  describe('2. Complete FERPA / COPPA / GDPR Data Purge & Operator CLI', () => {
    it('deleteTeamPostgresRowsAsync purges ALL team-scoped Postgres tables and team vault keys', async () => {
      const executedSql: Array<{ sql: string; params: unknown[] }> = [];
      const mockPool = {
        query: vi.fn(async (sql: string, params: unknown[] = []) => {
          executedSql.push({ sql: sql.trim(), params });
          if (sql.includes('to_regclass')) {
            return { rows: [{ existing_count: REQUIRED_POSTGRES_TABLES.length }] };
          }
          return { rows: [] };
        }),
        on: vi.fn(),
        end: vi.fn(async () => undefined),
      } as unknown as pg.Pool;

      setPostgresPoolForTesting(mockPool);
      await deleteTeamPostgresRowsAsync('tm_lea_purge_2a');

      const requiredTables = [
        'thresh_team_guardian_emails',
        'thresh_team_event_rsvps',
        'thresh_team_events',
        'thresh_team_messages',
        'thresh_team_members',
        'thresh_stripe_events',
        'thresh_audit_log',
        'thresh_teams',
        'thresh_tenant_vault',
      ];
      for (const table of requiredTables) {
        expect(
          executedSql.some((q) => q.sql.includes(`DELETE FROM ${table}`)),
          `Expected DELETE FROM ${table}`
        ).toBe(true);
      }

      const vaultDelete = executedSql.find((q) =>
        q.sql.includes('DELETE FROM thresh_tenant_vault')
      );
      const deletedKeys = (vaultDelete?.params[0] as string[]) || [];
      expect(deletedKeys).toContain('team_doc_tm_lea_purge_2a');
      expect(deletedKeys).toContain('team_events_tm_lea_purge_2a');
      expect(deletedKeys).toContain('team_rsvps_tm_lea_purge_2a');
      expect(deletedKeys).toContain('audit_log_tm_lea_purge_2a');
    });

    it('deleteMemberPostgresRowsAsync deletes guardian emails and event RSVPs alongside team memberships', async () => {
      const executedSql: Array<{ sql: string; params: unknown[] }> = [];
      const mockPool = {
        query: vi.fn(async (sql: string, params: unknown[] = []) => {
          executedSql.push({ sql: sql.trim(), params });
          if (sql.includes('to_regclass')) {
            return { rows: [{ existing_count: REQUIRED_POSTGRES_TABLES.length }] };
          }
          return { rows: [] };
        }),
        on: vi.fn(),
        end: vi.fn(async () => undefined),
      } as unknown as pg.Pool;

      setPostgresPoolForTesting(mockPool);
      await deleteMemberPostgresRowsAsync({
        teamId: 'tm_mem_purge_1',
        membershipIds: ['mem_ath_1'],
        userSids: ['sid_ath_1'],
        emails: ['athlete@school.edu'],
      });

      expect(
        executedSql.some((q) => q.sql.includes('DELETE FROM thresh_team_guardian_emails'))
      ).toBe(true);
      expect(
        executedSql.some((q) => q.sql.includes('DELETE FROM thresh_team_event_rsvps'))
      ).toBe(true);
      expect(
        executedSql.some((q) => q.sql.includes('DELETE FROM thresh_team_members'))
      ).toBe(true);
    });

    it('exports nativeHealthBiometrics and caller-scoped eventRsvps, and permanently deletes all sidecar vaults on account erasure', async () => {
      const tag = crypto.randomBytes(4).toString('hex');
      const coachUser = await findOrCreateUser('magic_link', `coach_2a_${tag}@hs.edu`, {
        name: 'Coach 2A',
      });
      const coachSid = deriveUserSessionSid(coachUser.id);
      const team = await createTeamForCoach({
        callerSid: coachSid,
        originUrl: 'https://meetready.app',
        name: `Export Purge HS ${tag}`,
        orgType: 'HIGH_SCHOOL',
      });
      createdTeamIds.push(team.brand.teamId);

      const athleteEmail = `ath_2a_${tag}@hs.edu`;
      const athleteUser = await findOrCreateUser('magic_link', athleteEmail, {
        name: 'Athlete 2A',
      });
      const athleteSid = deriveUserSessionSid(athleteUser.id);
      await updateUserBirthMonthYear(athleteUser.id, `${new Date().getUTCFullYear() - 19}-05`);

      const claim = await claimTeamJoinInvite({
        callerSid: athleteSid,
        originUrl: 'https://meetready.app',
        codeOrSlug: team.brand.joinCode,
        athleteName: 'Athlete 2A',
        birthMonthYear: `${new Date().getUTCFullYear() - 19}-05`,
      });
      const myMem = claim.summary!.memberships.find((m) => m.userSid === athleteSid)!;

      // Seed RSVPs (caller + another athlete to confirm strict scoping)
      await saveTenantVaultAsync(`team_rsvps_${sanitizeTenantId(team.brand.teamId)}`, [
        {
          eventId: 'evt_invite_1',
          teamId: team.brand.teamId,
          membershipId: myMem.membershipId,
          status: 'GOING',
          travelMode: 'TEAM_BUS',
          note: 'Bringing spikes',
          updatedByRole: 'ATHLETE',
          updatedAt: '2026-04-10T15:00:00.000Z',
        },
        {
          eventId: 'evt_invite_1',
          teamId: team.brand.teamId,
          membershipId: 'mem_other_athlete_secret',
          status: 'OUT',
          note: 'Other athlete private note',
          updatedByRole: 'ATHLETE',
          updatedAt: '2026-04-10T15:05:00.000Z',
        },
      ]);

      // Seed all sidecar vaults that must be exported and/or purged on account delete
      const bioKey = `native_health_biometrics_${sanitizeTenantId(athleteUser.id)}`;
      const nativePushKey = `native_push_${sanitizeTenantId(athleteSid)}`;
      const otpHash = crypto
        .createHash('sha256')
        .update(athleteEmail.toLowerCase())
        .digest('hex')
        .slice(0, 24);
      const emailOtpKey = `email_otp_${otpHash}`;
      const emailChangeKey = `email_change_${athleteUser.id}`;
      const scopeKey = athleteSid.slice(0, 24);
      const garminSessionKey = `garmin_${scopeKey}`;
      const garminUserId = `garmin_uid_${tag}`;
      const garminPushKey = `garmin_push_${garminUserId}`;
      const garminScopePushKey = `garmin_push_${scopeKey}`;
      tempVaultKeys.push(
        bioKey,
        nativePushKey,
        emailOtpKey,
        emailChangeKey,
        garminSessionKey,
        garminPushKey,
        garminScopePushKey
      );

      await saveTenantVaultAsync(bioKey, {
        source: 'APPLE_HEALTHKIT',
        lastSyncedAt: '2026-04-10T07:00:00.000Z',
        sdnnBaselineMs: 68,
        rmssdBaselineMs: null,
        records: [
          {
            date: '2026-04-10',
            source: 'APPLE_HEALTHKIT',
            hrvMetricType: 'SDNN',
            hrvSdnnMs: 72,
            restingHR: 48,
            sleepSecs: 29400,
            sleepScore: 88,
            syncedAt: '2026-04-10T07:00:00.000Z',
          },
        ],
      });
      await saveTenantVaultAsync(nativePushKey, { tokens: [{ token: 'apns_tok_1' }] });
      await saveTenantVaultAsync(emailOtpKey, { codeHash: 'hash_123', expiresAt: Date.now() + 60000 });
      await saveTenantVaultAsync(emailChangeKey, { newEmail: 'next@hs.edu' });
      await saveTenantVaultAsync(garminSessionKey, { garminUserId });
      await saveTenantVaultAsync(garminPushKey, [{ id: 'g_act_1', name: 'Tempo' }]);
      await saveTenantVaultAsync(garminScopePushKey, [{ id: 'g_act_2', name: 'Easy' }]);

      const token = issueSessionToken(athleteUser.id, athleteSid, 'verified');
      const fakeReq = {
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
          origin: 'https://meetready.app',
        },
        query: {},
        body: { confirm: 'DELETE' },
      } as unknown as Request;

      // 1. Verify GDPR/FERPA export includes nativeHealthBiometrics and caller-only eventRsvps
      const exportPayload = await buildUserDataExportPayload(fakeReq);
      expect(exportPayload).not.toBeNull();
      expect(exportPayload!.nativeHealthBiometrics?.source).toBe('APPLE_HEALTHKIT');
      expect(exportPayload!.nativeHealthBiometrics?.records).toHaveLength(1);
      expect(exportPayload!.summary.nativeHealthBiometricsDaysCount).toBe(1);
      expect(exportPayload!.teams).toHaveLength(1);
      expect(exportPayload!.teams[0].eventRsvps).toHaveLength(1);
      expect(exportPayload!.teams[0].eventRsvps[0].eventId).toBe('evt_invite_1');
      expect(exportPayload!.summary.eventRsvpsCount).toBe(1);
      expect(JSON.stringify(exportPayload)).not.toContain('Other athlete private note');

      const csv = formatUserDataExportCsv(exportPayload!);
      expect(csv).toContain('NATIVE_HEALTH_BIOMETRIC');
      expect(csv).toContain('EVENT_RSVP');
      expect(csv).toContain('Bringing spikes');

      // 2. Permanent account deletion purges ALL sidecar vaults + removes caller's RSVP from team_rsvps
      let statusCode = 200;
      let jsonBody: unknown = null;
      const headers = new Map<string, string | string[]>();
      const fakeRes = {
        status: (code: number) => {
          statusCode = code;
          return fakeRes;
        },
        json: (body: unknown) => {
          jsonBody = body;
          return fakeRes;
        },
        getHeader: (name: string) => headers.get(name.toLowerCase()),
        setHeader: (name: string, val: string | string[]) => {
          headers.set(name.toLowerCase(), val);
        },
      } as unknown as Response;

      await deleteThreshAccountPermanently(fakeReq, fakeRes);
      expect(statusCode).toBe(200);
      expect((jsonBody as { deleted?: boolean })?.deleted).toBe(true);

      expect(await loadTenantVaultAsync(bioKey, null)).toBeNull();
      expect(await loadTenantVaultAsync(nativePushKey, null)).toBeNull();
      expect(await loadTenantVaultAsync(emailOtpKey, null)).toBeNull();
      expect(await loadTenantVaultAsync(emailChangeKey, null)).toBeNull();
      expect(await loadTenantVaultAsync(garminPushKey, null)).toBeNull();
      expect(await loadTenantVaultAsync(garminScopePushKey, null)).toBeNull();

      // Caller's RSVP scrubbed from team_rsvps sidecar while other athlete's RSVP remains intact
      const remainingRsvps = await loadTenantVaultAsync<Array<{ membershipId: string }>>(
        `team_rsvps_${sanitizeTenantId(team.brand.teamId)}`,
        []
      );
      expect(remainingRsvps.map((r) => r.membershipId)).toEqual(['mem_other_athlete_secret']);
    });

    it('removeTeamFromDirectoryAndVault purges team_events, team_rsvps, and team-owned public_meet & public_field_pass vaults without touching other teams', async () => {
      const tag = crypto.randomBytes(4).toString('hex');
      const coachSid = `coach_rm_${tag}`;
      const teamA = await createTeamForCoach({
        callerSid: coachSid,
        originUrl: 'https://meetready.app',
        name: `Purge Target HS ${tag}`,
        orgType: 'HIGH_SCHOOL',
      });
      const teamB = await createTeamForCoach({
        callerSid: `coach_other_${tag}`,
        originUrl: 'https://meetready.app',
        name: `Keep Intact HS ${tag}`,
        orgType: 'HIGH_SCHOOL',
      });
      createdTeamIds.push(teamA.brand.teamId, teamB.brand.teamId);

      const safeA = sanitizeTenantId(teamA.brand.teamId);
      const meetKeyA = `public_meet:purge-invite-${tag}`;
      const passKeyA = `public_field_pass:SP-F1-${tag.toUpperCase()}`;
      const meetKeyB = `public_meet:keep-invite-${tag}`;
      const passKeyB = `public_field_pass:LJ-F1-${tag.toUpperCase()}`;
      tempVaultKeys.push(meetKeyA, passKeyA, meetKeyB, passKeyB);

      await saveTenantVaultAsync(`team_events_${safeA}`, [{ id: 'ev_1', title: 'Dual Meet' }]);
      await saveTenantVaultAsync(`team_rsvps_${safeA}`, [{ eventId: 'ev_1', membershipId: 'm1' }]);
      await saveTenantVaultAsync(meetKeyA, {
        meetSlug: `purge-invite-${tag}`,
        ownerTeamId: teamA.brand.teamId,
        activeFieldPasses: [{ passCode: `SP-F1-${tag.toUpperCase()}` }],
      });
      await saveTenantVaultAsync(passKeyA, {
        passCode: `SP-F1-${tag.toUpperCase()}`,
        ownerTeamId: teamA.brand.teamId,
      });
      await saveTenantVaultAsync(meetKeyB, {
        meetSlug: `keep-invite-${tag}`,
        ownerTeamId: teamB.brand.teamId,
      });
      await saveTenantVaultAsync(passKeyB, {
        passCode: `LJ-F1-${tag.toUpperCase()}`,
        ownerTeamId: teamB.brand.teamId,
      });

      await removeTeamFromDirectoryAndVault(teamA.brand.teamId);

      expect(await loadTeamDocRaw(teamA.brand.teamId)).toBeNull();
      expect(await loadTenantVaultAsync(`team_events_${safeA}`, null)).toBeNull();
      expect(await loadTenantVaultAsync(`team_rsvps_${safeA}`, null)).toBeNull();
      expect(await loadTenantVaultAsync(meetKeyA, null)).toBeNull();
      expect(await loadTenantVaultAsync(passKeyA, null)).toBeNull();

      // Team B's public meet and field pass remain completely untouched
      expect(await loadTenantVaultAsync(meetKeyB, null)).not.toBeNull();
      expect(await loadTenantVaultAsync(passKeyB, null)).not.toBeNull();
    });

    it('scripts/purgeTeamData.mjs enforces --confirm safety and purges team via Node 22 ESM CLI', async () => {
      expect(parsePurgeTeamCliArgs(['--team-id=tm_123', '--confirm'])).toEqual({
        teamId: 'tm_123',
        confirm: true,
        dryRun: false,
        help: false,
      });

      const logs: string[] = [];
      const errs: string[] = [];
      const io = {
        log: (m: string) => logs.push(String(m)),
        error: (m: string) => errs.push(String(m)),
      };

      const missingRes = await executePurgeTeamCli([], io);
      expect(missingRes.exitCode).toBe(1);

      const tag = crypto.randomBytes(4).toString('hex');
      const team = await createTeamForCoach({
        callerSid: `coach_cli_${tag}`,
        originUrl: 'https://meetready.app',
        name: `CLI Purge Academy ${tag}`,
        orgType: 'HIGH_SCHOOL',
      });
      createdTeamIds.push(team.brand.teamId);

      // Without --confirm: aborts with exit code 2 and leaves team intact
      const noConfirmRes = await executePurgeTeamCli([`--team-id=${team.brand.teamId}`], io);
      expect(noConfirmRes.exitCode).toBe(2);
      expect(noConfirmRes.purged).toBe(false);
      expect(await loadTeamDocRaw(team.brand.teamId)).not.toBeNull();

      // With --confirm: purges team completely
      const confirmRes = await executePurgeTeamCli(
        [`--team-id=${team.brand.teamId}`, '--confirm'],
        io
      );
      expect(confirmRes.exitCode).toBe(0);
      expect(confirmRes.purged).toBe(true);
      expect(await loadTeamDocRaw(team.brand.teamId)).toBeNull();

      // Smoke-test real Node 22 invocation of scripts/purgeTeamData.mjs --help
      const scriptPath = path.resolve(process.cwd(), 'scripts/purgeTeamData.mjs');
      const helpOutput = execFileSync(process.execPath, [scriptPath, '--help'], {
        encoding: 'utf8',
      });
      expect(helpOutput).toContain('MeetReady Team Data Purge CLI');
      expect(helpOutput).toContain('--confirm');
    });
  });

  describe('3. Production Secret Hygiene (TOKEN_VAULT_KEY & SESSION_SECRET)', () => {
    it('emits loud CRITICAL structured console.error without leaking secret values when falling back in production', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.TOKEN_VAULT_KEY;
      delete process.env.OAUTH_ENCRYPTION_KEY;
      delete process.env.SESSION_SECRET;
      process.env.STRAVA_CLIENT_SECRET = 'super_secret_strava_value_never_log_me_12345';
      process.env.CRON_SECRET = 'super_secret_cron_value_never_log_me_67890';

      const errorLogs: string[] = [];
      const errSpy = vi.spyOn(console, 'error').mockImplementation((msg: unknown) => {
        errorLogs.push(String(msg));
      });

      resetVaultKeyWarningForTesting();
      resetSessionSecretWarningForTesting();

      expect(getVaultKeySourceStatus()).toEqual({
        source: 'STRAVA_CLIENT_SECRET',
        isDedicated: false,
      });
      expect(getSessionSecretSourceStatus()).toEqual({
        source: 'STRAVA_CLIENT_SECRET',
        isDedicated: false,
      });

      encryptJsonForVault({ check: true });
      issueSessionToken('usr_prod_hygiene_test');

      expect(errSpy).toHaveBeenCalledTimes(2);
      const joined = errorLogs.join('\n');
      expect(joined).toContain('CRITICAL');
      expect(joined).toContain('VAULT_KEY_FALLBACK');
      expect(joined).toContain('SESSION_SECRET_FALLBACK');
      expect(joined).toContain('STRAVA_CLIENT_SECRET');
      expect(joined).not.toContain('super_secret_strava_value_never_log_me_12345');
      expect(joined).not.toContain('super_secret_cron_value_never_log_me_67890');
    });

    it('emits zero CRITICAL fallback warnings when dedicated TOKEN_VAULT_KEY and SESSION_SECRET are configured', () => {
      process.env.NODE_ENV = 'production';
      process.env.TOKEN_VAULT_KEY =
        'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
      process.env.SESSION_SECRET = 'dedicated_prod_session_secret_9876543210abcdef';

      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      resetVaultKeyWarningForTesting();
      resetSessionSecretWarningForTesting();

      expect(getVaultKeySourceStatus()).toEqual({ source: 'TOKEN_VAULT_KEY', isDedicated: true });
      expect(getSessionSecretSourceStatus()).toEqual({
        source: 'SESSION_SECRET',
        isDedicated: true,
      });

      encryptJsonForVault({ ok: true });
      issueSessionToken('usr_prod_dedicated');
      expect(errSpy).not.toHaveBeenCalled();
    });
  });

  describe('4. Atomic Upstash Redis Rate-Limit TTL', () => {
    it('executes INCR + PEXPIRE NX + PTTL in a single atomic /pipeline request with zero follow-up HTTP calls', async () => {
      process.env.UPSTASH_REDIS_REST_URL = 'https://atomic-upstash.upstash.io';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'atomic_test_tok';

      const fetchCalls: Array<{ url: string; body: unknown }> = [];
      let count = 0;
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        fetchCalls.push({ url, body });
        if (url === 'https://atomic-upstash.upstash.io/pipeline') {
          count += 1;
          return new Response(
            JSON.stringify([{ result: count }, { result: count === 1 ? 1 : 0 }, { result: 59950 }]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        throw new Error(`Unexpected extra HTTP call: ${url}`);
      }) as typeof fetch;

      const r1 = await checkDistributedRateLimitAsync('atomic_ip_1', 2, 60_000);
      const r2 = await checkDistributedRateLimitAsync('atomic_ip_1', 2, 60_000);
      const r3 = await checkDistributedRateLimitAsync('atomic_ip_1', 2, 60_000);

      expect(fetchCalls).toHaveLength(3);
      expect(fetchCalls[0].url).toBe('https://atomic-upstash.upstash.io/pipeline');
      expect(fetchCalls[0].body).toEqual([
        ['INCR', 'mr:rl:atomic_ip_1'],
        ['PEXPIRE', 'mr:rl:atomic_ip_1', 60_000, 'NX'],
        ['PTTL', 'mr:rl:atomic_ip_1'],
      ]);
      expect(r1).toMatchObject({ allowed: true, backend: 'UPSTASH_REDIS', remaining: 1 });
      expect(r2).toMatchObject({ allowed: true, backend: 'UPSTASH_REDIS', remaining: 0 });
      expect(r3).toMatchObject({ allowed: false, backend: 'UPSTASH_REDIS', retryAfterSecs: 60 });
    });

    it('falls back safely when legacy Redis rejects PEXPIRE NX and repair PEXPIRE fails', async () => {
      process.env.UPSTASH_REDIS_REST_URL = 'https://legacy-upstash.upstash.io';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'legacy_test_tok';

      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/pipeline')) {
          return new Response(
            JSON.stringify([
              { result: 1 },
              { error: 'ERR syntax error' },
              { result: -1 },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('Service Unavailable', { status: 503 });
      }) as typeof fetch;

      const res = await checkDistributedRateLimitAsync('legacy_fail_key', 5, 30_000);
      expect(res.backend).toBe('MEMORY');
      expect(res.allowed).toBe(true);
    });
  });
});
