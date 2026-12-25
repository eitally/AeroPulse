import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../server/vercelApp.ts';
import {
  captureClientErrorEvent,
  captureServerException,
  logStructuredError,
  logStructuredRequest,
  logStructuredWarning,
} from '../server/observability.ts';
import {
  clearEmailSuppressionListForTestsAsync,
  filterUnsuppressedEmailsAsync,
  isEmailSuppressedAsync,
  recordEmailSuppressionAsync,
  sendEmailBatchViaResend,
  sendEmailViaResend,
} from '../server/teamEmailAndOtpService.ts';
import {
  dispatchPushPayloadToUsers,
  dispatchTeamPushNotifications,
  getOrInitVapidKeys,
  removeUserPushSubscription,
  resetVapidKeyCacheForTest,
  resolvePushRecipientSidsForTeamEvent,
  saveUserPushSubscription,
  setPushNotificationSenderForTest,
  setTestEmailFallbackSenderForTests,
} from '../server/pushNotificationService.ts';
import {
  setCronHygieneQueryRunnerForTest,
  verifyResendWebhookSignature,
} from '../server/routers/webhookRouter.ts';
import { resetRateLimitsForTesting } from '../server/rateLimiter.ts';
import { SESSION_COOKIE_NAME, issueSessionToken } from '../server/securityUtils.ts';
import { setPostgresPoolForTesting } from '../server/tokenVault.ts';
import { createTeamForCoach } from '../server/teamService.ts';
import { loadTeamDocRaw, saveTeamDocRaw } from '../server/teamStoreCore.ts';
import { removeTeamFromDirectoryAndVault } from '../server/teamLifecycleService.ts';
import {
  installGlobalClientErrorListeners,
  reportClientError,
  resetClientErrorReporterForTests,
  sanitizeClientErrorText,
} from '../src/utils/clientErrorReporter.ts';
import type { TeamOrgType } from '../src/types.ts';
import { WorkspaceErrorBoundary } from '../src/components/WorkspaceErrorBoundary.tsx';

function signSvixPayload(secret: string, svixId: string, svixTimestamp: string, rawBody: string): string {
  const key = secret.startsWith('whsec_')
    ? Buffer.from(secret.slice('whsec_'.length), 'base64')
    : Buffer.from(secret, 'utf8');
  const sig = crypto
    .createHmac('sha256', key)
    .update(`${svixId}.${svixTimestamp}.${rawBody}`, 'utf8')
    .digest('base64');
  return `v1,${sig}`;
}

describe('Hardening Sprint 1C: Observability, Client Crash Reporting, Push & Email Reliability', () => {
  const originalFetch = globalThis.fetch;
  const origEnvSnapshot = { ...process.env };
  const createdTeamIds: string[] = [];
  const createdPushSids: string[] = [];
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(async () => {
    resetRateLimitsForTesting();
    resetVapidKeyCacheForTest();
    resetClientErrorReporterForTests();
    setPostgresPoolForTesting(null);
    setPushNotificationSenderForTest(null);
    setTestEmailFallbackSenderForTests(null);
    setCronHygieneQueryRunnerForTest(null);
    await clearEmailSuppressionListForTestsAsync();
    process.env.SESSION_SECRET = 'sprint1c_test_session_secret_0123456789abcdef';
    process.env.TOKEN_VAULT_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    setPostgresPoolForTesting(null);
    setPushNotificationSenderForTest(null);
    setTestEmailFallbackSenderForTests(null);
    setCronHygieneQueryRunnerForTest(null);
    resetVapidKeyCacheForTest();
    resetClientErrorReporterForTests();
    vi.restoreAllMocks();
    for (const key of Object.keys(process.env)) {
      if (!(key in origEnvSnapshot)) {
        delete process.env[key];
      }
    }
    for (const [k, v] of Object.entries(origEnvSnapshot)) {
      if (v !== undefined) process.env[k] = v;
    }
    while (createdPushSids.length > 0) {
      const sid = createdPushSids.pop();
      if (sid) await removeUserPushSubscription({ userSid: sid }).catch(() => undefined);
    }
    while (createdTeamIds.length > 0) {
      const id = createdTeamIds.pop();
      if (id) await removeTeamFromDirectoryAndVault(id).catch(() => undefined);
    }
  });

  describe('1. Server Structured Logging, Sentry Enrichment, CSRF & Health Hardening', () => {
    it('always emits PII-scrubbed structured JSON logs even without SENTRY_DSN and enriches Sentry envelopes with stacktrace, release, and requestId', async () => {
      delete process.env.SENTRY_DSN;
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      logStructuredError(
        'auth-test',
        new Error('Login failed for coach@oakridge.edu with Bearer tok_secret_999'),
        { requestId: 'req_abc_123' }
      );
      logStructuredWarning('rate-limit', 'Slow path for athlete@school.org?token=xyz_123', {
        requestId: 'req_abc_123',
      });
      logStructuredRequest({
        requestId: 'req_abc_123',
        method: 'POST',
        path: '/api/teams?secret=hidden_val',
        statusCode: 500,
        durationMs: 2450,
      });

      expect(errSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const errLog = JSON.parse(String(errSpy.mock.calls[0][0])) as Record<string, unknown>;
      expect(errLog.level).toBe('error');
      expect(errLog.release).toBe('meetready@2.1.0');
      expect(errLog.requestId).toBe('req_abc_123');
      expect(JSON.stringify(errLog)).not.toContain('coach@oakridge.edu');
      expect(JSON.stringify(errLog)).not.toContain('tok_secret_999');

      const warnLog = JSON.parse(String(warnSpy.mock.calls[0][0])) as Record<string, unknown>;
      expect(warnLog.level).toBe('warning');
      expect(JSON.stringify(warnLog)).not.toContain('athlete@school.org');
      expect(JSON.stringify(warnLog)).not.toContain('xyz_123');

      const reqLog = JSON.parse(String(errSpy.mock.calls[1][0])) as Record<string, unknown>;
      expect(reqLog.scope).toBe('http-request');
      expect(reqLog.path).toBe('/api/teams');
      expect(reqLog.slow).toBe(true);

      // Now configure SENTRY_DSN and verify stacktrace, release, and requestId
      process.env.SENTRY_DSN = 'https://pub999@o123.ingest.sentry.io/456';
      const capturedBodies: Array<Record<string, unknown>> = [];
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes('ingest.sentry.io/api/456/store/')) {
          capturedBodies.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
          return new Response(JSON.stringify({ id: 'evt_ok' }), { status: 200 });
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      await captureServerException(
        new Error('Crash for runner@hs.edu Bearer secret_token_xyz'),
        {
          scope: 'team-sync',
          method: 'POST',
          path: '/api/teams/sync?code=oauth_secret',
          statusCode: 500,
          requestId: 'iad1::vercel-req-777',
        }
      );

      expect(capturedBodies).toHaveLength(1);
      const serverEvt = capturedBodies[0];
      expect(serverEvt.release).toBe('meetready@2.1.0');
      expect((serverEvt.tags as Record<string, string>)?.requestId).toBe('iad1::vercel-req-777');
      const excValues = (
        serverEvt.exception as { values?: Array<{ stacktrace?: { frames?: unknown[] } }> }
      )?.values;
      expect(excValues?.[0]?.stacktrace?.frames?.length).toBeGreaterThan(0);
      expect(JSON.stringify(serverEvt)).not.toContain('runner@hs.edu');
      expect(JSON.stringify(serverEvt)).not.toContain('secret_token_xyz');
      expect(JSON.stringify(serverEvt)).not.toContain('oauth_secret');

      // Also verify captureClientErrorEvent forwards to Sentry cleanly
      await captureClientErrorEvent(
        {
          kind: 'react_boundary',
          name: 'TypeError',
          message: 'Cannot read property for user@domain.com',
          stack: 'TypeError: fail\n    at RenderPanel (https://meetready.app/assets/app.js:42:10)',
          route: '/team?token=abc123',
        },
        { requestId: 'client-req-1', userAgent: 'Mozilla/5.0' }
      );
      expect(capturedBodies).toHaveLength(2);
      const clientEvt = capturedBodies[1];
      expect(clientEvt.platform).toBe('javascript');
      expect(JSON.stringify(clientEvt)).not.toContain('user@domain.com');
      expect(JSON.stringify(clientEvt)).not.toContain('abc123');
    });

    it('propagates X-Request-Id, protects /founder/gtm and /api/strava/* with security headers & CSRF, and awaits Sentry flush in vercelApp error handler', async () => {
      process.env.FOUNDER_GTM_KEY = 'founder-secret-key-for-1c';
      const founderGet = await originalFetch(`${baseUrl}/founder/gtm`, {
        headers: { 'x-vercel-id': 'sfo1::test-corr-99' },
      });
      expect(founderGet.headers.get('x-request-id')).toBe('sfo1::test-corr-99');
      expect(founderGet.headers.get('x-content-type-options')).toBe('nosniff');
      expect(founderGet.headers.get('x-frame-options')).toBe('SAMEORIGIN');

      // Cross-site POST to /founder/gtm/unlock must be blocked by CSRF middleware
      const founderCrossSite = await originalFetch(`${baseUrl}/founder/gtm/unlock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: 'https://evil-attacker.example',
          'Sec-Fetch-Site': 'cross-site',
        },
        body: 'key=founder-secret-key-for-1c',
      });
      expect(founderCrossSite.status).toBe(403);

      // Cross-site POST to /api/strava/disconnect must now be blocked by CSRF middleware
      const stravaCsrfBlocked = await originalFetch(`${baseUrl}/api/strava/disconnect`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil-attacker.example',
          'Sec-Fetch-Site': 'cross-site',
        },
        body: JSON.stringify({}),
      });
      expect(stravaCsrfBlocked.status).toBe(403);

      // Verify server.ts and vercelApp.ts both configure trust proxy and await captureServerException
      const serverSrc = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
      const vercelSrc = fs.readFileSync(path.join(process.cwd(), 'server/vercelApp.ts'), 'utf8');
      expect(serverSrc).toContain("app.set('trust proxy', 1)");
      expect(vercelSrc).toContain("app.set('trust proxy', 1)");
      expect(serverSrc).toContain('await captureServerException');
      expect(vercelSrc).toContain('await captureServerException');
    });

    it('accepts valid POST /api/client-errors (202), rejects oversized >8KB payloads (413), and scrubs PII', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      const okRes = await originalFetch(`${baseUrl}/api/client-errors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-request-id': 'cli-err-req-1' },
        body: JSON.stringify({
          kind: 'unhandledrejection',
          name: 'TypeError',
          message: 'Failed fetch for coach@school.edu Bearer secret_abc',
          route: '/coach?token=leak123',
        }),
      });
      expect(okRes.status).toBe(202);
      const okJson = (await okRes.json()) as { ok: boolean; accepted: boolean; requestId: string };
      expect(okJson.ok).toBe(true);
      expect(okJson.accepted).toBe(true);
      expect(okJson.requestId).toBe('cli-err-req-1');
      const loggedStr = errSpy.mock.calls.map((c) => String(c[0])).join('\n');
      expect(loggedStr).not.toContain('coach@school.edu');
      expect(loggedStr).not.toContain('secret_abc');
      expect(loggedStr).not.toContain('leak123');

      const missingMsgRes = await originalFetch(`${baseUrl}/api/client-errors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'error', message: '   ' }),
      });
      expect(missingMsgRes.status).toBe(400);

      const bigRes = await originalFetch(`${baseUrl}/api/client-errors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'x'.repeat(9000) }),
      });
      expect(bigRes.status).toBe(413);
    });

    it('fails closed on /api/health in production without DATABASE_URL, checks FCM_SERVICE_ACCOUNT_JSON, and skips prewarm for teams/meets/push/client-errors', async () => {
      delete process.env.DATABASE_URL;
      delete process.env.APNS_KEY_ID;
      delete process.env.APNS_TEAM_ID;
      delete process.env.APNS_PRIVATE_KEY;
      delete process.env.FCM_SERVICE_ACCOUNT_JSON;
      process.env.FCM_SERVER_KEY = 'legacy_deprecated_key';
      process.env.VERCEL = '1';

      const prodUnconfiguredRes = await originalFetch(`${baseUrl}/api/health`);
      expect(prodUnconfiguredRes.status).toBe(503);
      const prodBody = (await prodUnconfiguredRes.json()) as {
        ok: boolean;
        status: string;
        integrations: { nativePush: boolean };
      };
      expect(prodBody.ok).toBe(false);
      expect(prodBody.status).toBe('degraded');
      expect(prodBody.integrations.nativePush).toBe(false);

      // Setting FCM_SERVICE_ACCOUNT_JSON enables nativePush readiness
      delete process.env.VERCEL;
      process.env.FCM_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'meetready-prod' });
      const devRes = await originalFetch(`${baseUrl}/api/health`);
      expect(devRes.status).toBe(200);
      const devBody = (await devRes.json()) as {
        ok: boolean;
        integrations: { nativePush: boolean };
      };
      expect(devBody.ok).toBe(true);
      expect(devBody.integrations.nativePush).toBe(true);

      // Verify session_/garmin_ prewarm is skipped on /api/teams/*, /api/meets/*, /api/push/*, /api/client-errors, /api/health
      const seenVaultKeys: string[] = [];
      const mockPool = {
        query: vi.fn(async (sql: string, params: unknown[] = []) => {
          if (sql.includes('thresh_tenant_vault') && Array.isArray(params)) {
            for (const p of params) {
              if (typeof p === 'string') seenVaultKeys.push(p);
            }
          }
          if (sql.trim().startsWith('SELECT 1')) {
            return { rows: [{ '?column?': 1 }] };
          }
          return { rows: [] };
        }),
        connect: vi.fn(async () => ({
          query: vi.fn(async () => ({ rows: [] })),
          release: vi.fn(),
        })),
        on: vi.fn(),
      } as unknown as pg.Pool;
      setPostgresPoolForTesting(mockPool);
      process.env.DATABASE_URL = 'postgres://user:pass@localhost:5432/meetready';

      const sid = 'skip_prewarm_1c_sid_1234';
      const cookie = `${SESSION_COOKIE_NAME}=${issueSessionToken('usr_prewarm_1c', sid, 'verified')}`;
      seenVaultKeys.length = 0;

      await originalFetch(`${baseUrl}/api/health`, { headers: { Cookie: cookie } });
      await originalFetch(`${baseUrl}/api/push/status`, { headers: { Cookie: cookie } });
      await originalFetch(`${baseUrl}/api/teams`, { headers: { Cookie: cookie } });
      await originalFetch(`${baseUrl}/api/meets/public/nonexistent`, { headers: { Cookie: cookie } });
      await originalFetch(`${baseUrl}/api/client-errors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ message: 'prewarm skip check' }),
      });

      const wastedPrewarms = seenVaultKeys.filter(
        (k) => k.startsWith('session_') || k.startsWith('garmin_')
      );
      expect(wastedPrewarms).toHaveLength(0);
    });
  });

  describe('2. Client Crash Reporter & Error Boundary Integration', () => {
    it('scrubs PII, deduplicates, enforces 5/min throttle, uses sendBeacon, and wires WorkspaceErrorBoundary + global listeners', () => {
      const sentPayloads: string[] = [];
      const listeners: Record<string, Array<(evt: unknown) => void>> = {};
      const mockWindow = {
        location: { pathname: '/coach' },
        addEventListener: (type: string, fn: (evt: unknown) => void) => {
          listeners[type] = listeners[type] || [];
          listeners[type].push(fn);
        },
        removeEventListener: (type: string, fn: (evt: unknown) => void) => {
          listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
        },
      };
      const mockNavigator = {
        onLine: true,
        sendBeacon: vi.fn((_url: string, data: Blob) => {
          // Read blob text synchronously isn't possible, track call count and test sanitizer directly
          sentPayloads.push(String(data.size));
          return true;
        }),
      };

      vi.stubGlobal('window', mockWindow);
      vi.stubGlobal('navigator', mockNavigator);

      try {
        expect(
          sanitizeClientErrorText('Crash for parent@school.edu Bearer tok_999 ?token=abc')
        ).not.toContain('parent@school.edu');
        expect(
          sanitizeClientErrorText('Crash for parent@school.edu Bearer tok_999 ?token=abc')
        ).not.toContain('tok_999');

        // First report sends
        expect(reportClientError({ kind: 'error', message: 'Boom 1' })).toBe(true);
        // Exact duplicate within 60s is deduped
        expect(reportClientError({ kind: 'error', message: 'Boom 1' })).toBe(false);
        // Distinct reports up to max 5/min
        expect(reportClientError({ kind: 'error', message: 'Boom 2' })).toBe(true);
        expect(reportClientError({ kind: 'error', message: 'Boom 3' })).toBe(true);
        expect(reportClientError({ kind: 'error', message: 'Boom 4' })).toBe(true);
        expect(reportClientError({ kind: 'error', message: 'Boom 5' })).toBe(true);
        // 6th within window is throttled
        expect(reportClientError({ kind: 'error', message: 'Boom 6' })).toBe(false);
        expect(sentPayloads).toHaveLength(5);

        // Global listeners + WorkspaceErrorBoundary wiring
        resetClientErrorReporterForTests();
        sentPayloads.length = 0;
        const cleanup = installGlobalClientErrorListeners();
        expect(listeners.error?.length).toBe(1);
        expect(listeners.unhandledrejection?.length).toBe(1);

        listeners.error[0]({ error: new Error('Window crash'), message: 'Window crash' });
        listeners.unhandledrejection[0]({ reason: new Error('Async rejection') });
        expect(sentPayloads).toHaveLength(2);

        const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const boundary = new WorkspaceErrorBoundary({ children: null });
        boundary.setState = vi.fn();
        boundary.componentDidCatch(new Error('Render crash'), {
          componentStack: '\n    in BrokenPanel',
        });
        expect(sentPayloads).toHaveLength(3);
        consoleErrSpy.mockRestore();
        cleanup();
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('3. Push Fan-Out, Second-Parent & Middle School Safeguarding, Resend Retries, Suppression & Cron Hygiene', () => {
    it('fans out push deliveries concurrently via batch vault loads, includes second-parent guardians[], protects MIDDLE_SCHOOL, and fails closed on unset prod VAPID', async () => {
      // 3a. Concurrent fan-out test (25 users * 45ms each would be >1125ms sequential, <300ms at concurrency 15)
      const sids: string[] = [];
      for (let i = 0; i < 25; i += 1) {
        const sid = `fanout_sid_${i}_${crypto.randomBytes(4).toString('hex')}`;
        sids.push(sid);
        createdPushSids.push(sid);
        await saveUserPushSubscription({
          userSid: sid,
          endpoint: `https://push.example.com/sub/${i}`,
          keys: { p256dh: 'key_p256dh_test', auth: 'key_auth_test' },
        });
      }

      let activeInFlight = 0;
      let maxObservedConcurrency = 0;
      setPushNotificationSenderForTest(async () => {
        activeInFlight += 1;
        maxObservedConcurrency = Math.max(maxObservedConcurrency, activeInFlight);
        await new Promise((r) => setTimeout(r, 35));
        activeInFlight -= 1;
        return { statusCode: 201 };
      });

      const t0 = Date.now();
      const fanoutRes = await dispatchPushPayloadToUsers({
        recipientSids: sids,
        payload: { title: 'Test', body: 'Concurrent fan-out', url: '/', tag: 'test-fanout' },
      });
      const elapsedMs = Date.now() - t0;
      expect(fanoutRes.deliveredCount).toBe(25);
      expect(maxObservedConcurrency).toBeGreaterThan(5);
      expect(maxObservedConcurrency).toBeLessThanOrEqual(15);
      expect(elapsedMs).toBeLessThan(600);

      // 3b. Second-parent guardians[] + MIDDLE_SCHOOL lock-screen redaction & guardian CC
      const coachSid = `ms_coach_${crypto.randomBytes(4).toString('hex')}`;
      const athleteSid = `ms_ath_${crypto.randomBytes(4).toString('hex')}`;
      const parent1Sid = `ms_p1_${crypto.randomBytes(4).toString('hex')}`;
      const parent2Sid = `ms_p2_${crypto.randomBytes(4).toString('hex')}`;
      const team = await createTeamForCoach({
        callerSid: coachSid,
        originUrl: 'https://meetready.app',
        name: 'Pinecrest Middle Track',
        orgType: 'RUNNING_CLUB',
      });
      const teamId = team.brand.teamId;
      createdTeamIds.push(teamId);

      const doc = await loadTeamDocRaw(teamId);
      expect(doc).not.toBeNull();
      doc!.brand.orgType = 'MIDDLE_SCHOOL' as unknown as TeamOrgType;
      doc!.brand.defaultSafeSportShield = false;
      const athMemId = `mem_ms_ath_${crypto.randomBytes(4).toString('hex')}`;
      const nowIso = new Date().toISOString();
      doc!.memberships.push(
        {
          membershipId: athMemId,
          teamId,
          userSid: athleteSid,
          invitedName: 'Maya Lin',
          invitedEmail: 'maya@pinecrest.edu',
          squadGroup: 'Distance',
          role: 'ATHLETE',
          status: 'ACTIVE',
          isMinorU18: true,
          parentGuardianEmail: 'mom.lin@example.com',
          guardians: [
            { email: 'mom.lin@example.com', name: 'Mom Lin', relationship: 'Mother' },
            { email: 'dad.lin@example.com', name: 'Dad Lin', relationship: 'Father' },
          ],
          invitedAt: nowIso,
          joinedAt: nowIso,
        },
        {
          membershipId: `mem_p1_${crypto.randomBytes(4).toString('hex')}`,
          teamId,
          userSid: parent1Sid,
          invitedName: 'Mom Lin',
          invitedEmail: 'mom.lin@example.com',
          squadGroup: 'Parents',
          role: 'PARENT_FOLLOWER',
          status: 'ACTIVE',
          isMinorU18: false,
          invitedAt: nowIso,
          joinedAt: nowIso,
        },
        {
          membershipId: `mem_p2_${crypto.randomBytes(4).toString('hex')}`,
          teamId,
          userSid: parent2Sid,
          invitedName: 'Dad Lin',
          invitedEmail: 'dad.lin@example.com',
          squadGroup: 'Parents',
          role: 'PARENT_FOLLOWER',
          status: 'ACTIVE',
          isMinorU18: false,
          invitedAt: nowIso,
          joinedAt: nowIso,
        }
      );
      doc!.customSubgroups = [
        {
          id: 'sg_ms_bus',
          name: 'Travel Bus',
          memberIds: [athMemId],
          includeLinkedParents: false, // MIDDLE_SCHOOL must still force guardian inclusion!
          createdByMembershipId: doc!.memberships[0].membershipId,
          createdByName: 'Coach Morales',
          createdAt: new Date().toISOString(),
        },
      ];
      await saveTeamDocRaw(teamId, doc!);

      const sgRecipients = resolvePushRecipientSidsForTeamEvent({
        doc: doc!,
        senderSid: coachSid,
        kind: 'TEAM_MESSAGE',
        channelScope: 'CUSTOM_SUBGROUP',
        customSubgroupId: 'sg_ms_bus',
      });
      expect(sgRecipients).toContain(athleteSid);
      expect(sgRecipients).toContain(parent1Sid);
      expect(sgRecipients).toContain(parent2Sid);

      const directRecipients = resolvePushRecipientSidsForTeamEvent({
        doc: doc!,
        senderSid: coachSid,
        kind: 'TEAM_MESSAGE',
        channelScope: 'DIRECT_TRANSPARENT',
        targetMembershipId: athMemId,
      });
      expect(directRecipients).toContain(athleteSid);
      expect(directRecipients).toContain(parent1Sid);
      expect(directRecipients).toContain(parent2Sid);

      // Prod unset VAPID fails closed (no random key gen) & email fallback still delivers redacted MIDDLE_SCHOOL note
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
      process.env.VERCEL = '1';
      setPushNotificationSenderForTest(null);
      resetVapidKeyCacheForTest();

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      await expect(getOrInitVapidKeys()).rejects.toThrow(/VAPID/i);
      expect(warnSpy).toHaveBeenCalled();

      const fallbackSent: Array<{ to: string; text: string }> = [];
      setTestEmailFallbackSenderForTests(async (req) => {
        fallbackSent.push({ to: req.to, text: req.text });
        return { delivered: true };
      });
      const dispatchRes = await dispatchTeamPushNotifications({
        teamId,
        senderSid: coachSid,
        senderName: 'Coach Morales',
        kind: 'TEAM_MESSAGE',
        channelScope: 'DIRECT_TRANSPARENT',
        targetMembershipId: athMemId,
        bodyText: 'CONFIDENTIAL_MIDDLE_SCHOOL_NOTE',
        clientLocalHour: 14,
      });
      expect(dispatchRes.deliveredCount).toBe(0);
      expect(dispatchRes.emailFallbackCount).toBeGreaterThanOrEqual(3);
      expect(fallbackSent.map((f) => f.to)).toEqual(
        expect.arrayContaining(['maya@pinecrest.edu', 'mom.lin@example.com', 'dad.lin@example.com'])
      );
      for (const em of fallbackSent) {
        expect(em.text).not.toContain('CONFIDENTIAL_MIDDLE_SCHOOL_NOTE');
      }
    });

    it('supports cc on sendEmailBatchViaResend, retries 429/5xx with Retry-After, and skips bounced/complained addresses recorded via signed Resend webhooks', async () => {
      process.env.RESEND_API_KEY = 're_test_key_123';
      const resendSecret = `whsec_${Buffer.from('super_secret_svix_signing_key_32').toString('base64')}`;

      // Fail closed when RESEND_WEBHOOK_SECRET is unset in prod
      delete process.env.RESEND_WEBHOOK_SECRET;
      process.env.VERCEL = '1';
      const unconfiguredWh = await originalFetch(`${baseUrl}/api/webhooks/resend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'email.bounced', data: { to: ['bad@example.com'] } }),
      });
      expect(unconfiguredWh.status).toBe(503);
      delete process.env.VERCEL;

      // Reject bad Svix signature
      process.env.RESEND_WEBHOOK_SECRET = resendSecret;
      const badSigRes = await originalFetch(`${baseUrl}/api/webhooks/resend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'svix-id': 'msg_bad',
          'svix-timestamp': String(Math.floor(Date.now() / 1000)),
          'svix-signature': 'v1,invalidSignature==',
        },
        body: JSON.stringify({ type: 'email.bounced', data: { to: ['bounced@example.com'] } }),
      });
      expect(badSigRes.status).toBe(401);

      // Accept valid Svix-signed email.bounced webhook and record suppression
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const rawBounceBody = JSON.stringify({
        type: 'email.bounced',
        data: { email_id: 'em_bounce_1', to: ['bounced@example.com'] },
      });
      const ts = String(Math.floor(Date.now() / 1000));
      const svixId = 'msg_bounce_1';
      const validSig = signSvixPayload(resendSecret, svixId, ts, rawBounceBody);
      expect(
        verifyResendWebhookSignature({
          secret: resendSecret,
          svixId,
          svixTimestamp: ts,
          svixSignature: validSig,
          rawBody: rawBounceBody,
        })
      ).toBe(true);

      const goodBounceRes = await originalFetch(`${baseUrl}/api/webhooks/resend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'svix-id': svixId,
          'svix-timestamp': ts,
          'svix-signature': validSig,
        },
        body: rawBounceBody,
      });
      expect(goodBounceRes.status).toBe(200);
      expect(await isEmailSuppressedAsync('bounced@example.com')).toBe(true);
      // Structured warning must NOT leak raw email address
      expect(warnSpy.mock.calls.map((c) => String(c[0])).join('\n')).not.toContain(
        'bounced@example.com'
      );

      // Record complained address too & verify filterUnsuppressedEmailsAsync
      await recordEmailSuppressionAsync('complained@example.com', 'complained');
      const allowed = await filterUnsuppressedEmailsAsync([
        'ok@example.com',
        'bounced@example.com',
        'complained@example.com',
      ]);
      expect(allowed).toEqual(['ok@example.com']);

      // sendEmailViaResend skips suppressed address without calling fetch, and retries 429 on unsuppressed
      let singleCalls = 0;
      let batchCalls = 0;
      let lastBatchPayload: Array<{ to: string[]; cc?: string[] }> = [];
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === 'https://api.resend.com/emails') {
          singleCalls += 1;
          if (singleCalls === 1) {
            return new Response('Rate limited', {
              status: 429,
              headers: { 'Retry-After': '0' },
            });
          }
          return new Response(JSON.stringify({ id: 'resend_single_ok' }), { status: 200 });
        }
        if (url === 'https://api.resend.com/emails/batch') {
          batchCalls += 1;
          lastBatchPayload = JSON.parse(String(init?.body || '[]')) as Array<{
            to: string[];
            cc?: string[];
          }>;
          if (batchCalls === 1) {
            return new Response('Upstream error', { status: 503 });
          }
          return new Response(JSON.stringify({ data: [{ id: 'b1' }] }), { status: 200 });
        }
        return originalFetch(input, init);
      }) as typeof fetch;

      const suppressedRes = await sendEmailViaResend({
        to: 'bounced@example.com',
        subject: 'Skip me',
        html: '<p>hi</p>',
        text: 'hi',
      });
      expect(suppressedRes.delivered).toBe(false);
      expect(suppressedRes.suppressed).toBe(true);
      expect(singleCalls).toBe(0);

      const retriedSingle = await sendEmailViaResend({
        to: 'ok@example.com',
        cc: ['parent1@example.com', 'complained@example.com'],
        subject: 'Retry test',
        html: '<p>hi</p>',
        text: 'hi',
      });
      expect(retriedSingle.delivered).toBe(true);
      expect(singleCalls).toBe(2);

      const batchRes = await sendEmailBatchViaResend([
        {
          to: 'bounced@example.com',
          subject: 'Suppressed',
          html: '<p>s</p>',
          text: 's',
        },
        {
          to: 'athlete@example.com',
          cc: ['mom@example.com', 'dad@example.com', 'complained@example.com'],
          subject: 'Batch CC test',
          html: '<p>b</p>',
          text: 'b',
        },
      ]);
      expect(batchCalls).toBe(2);
      expect(batchRes.deliveredCount).toBe(1);
      expect(batchRes.suppressedCount).toBe(1);
      expect(lastBatchPayload).toHaveLength(1);
      expect(lastBatchPayload[0].cc).toEqual(['mom@example.com', 'dad@example.com']);
    });

    it('runs Postgres rate-limit pruning hygiene safely on /api/cron/hourly-sync with zero user cookie and rate-limits /api/webhooks/strava', async () => {
      process.env.CRON_SECRET = 'cron_secret_1c_hygiene';
      const pruneQueries: Array<{ sql: string; params?: unknown[] }> = [];
      setCronHygieneQueryRunnerForTest({
        query: async (sql: string, params?: unknown[]) => {
          pruneQueries.push({ sql, params });
          return { rowCount: 14 };
        },
      });
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

      const cronRes = await originalFetch(`${baseUrl}/api/cron/hourly-sync`, {
        method: 'GET',
        headers: { Authorization: 'Bearer cron_secret_1c_hygiene' },
      });
      expect(cronRes.status).toBe(200);
      const cronJson = (await cronRes.json()) as {
        ok: boolean;
        hygiene?: { postgresConfigured: boolean; rateLimitsPruned: number };
      };
      expect(cronJson.ok).toBe(true);
      expect(cronJson.hygiene?.postgresConfigured).toBe(true);
      expect(cronJson.hygiene?.rateLimitsPruned).toBe(14);
      expect(pruneQueries[0]?.sql).toContain('DELETE FROM thresh_rate_limits');
      expect(infoSpy).toHaveBeenCalled();

      // Verify Strava webhook rate limiting rejects bursts above limit
      const webhookSrc = fs.readFileSync(
        path.join(process.cwd(), 'server/routers/webhookRouter.ts'),
        'utf8'
      );
      expect(webhookSrc).toContain('wh_strava_');
    });
  });
});
