import { afterEach, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'http';
import { apiRouter } from '../server/apiRouter.ts';
import {
  resolveSafeOrigin,
  resolveTrustedCorsOrigin,
  setSessionCookie,
} from '../server/securityUtils.ts';
import { setAppleIdTokenVerifierForTest } from '../server/appleAuthHelper.ts';
import {
  dispatchMeetSafetyPushAsync,
  setNativePushSenderForTest,
  subscribeNativeTokenToMeetTopic,
  type StoredNativePushDevice,
} from '../server/nativePushService.ts';
import { dispatchPushPayloadToUsers } from '../server/pushNotificationService.ts';
import {
  mergeNativeBiometricsIntoWellnessDays,
  normalizeNativeHealthSamples,
} from '../src/utils/nativeHealthSync.ts';
import type { PushDispatchPayload, UnifiedWellnessDay } from '../src/types.ts';

function startTestServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  // Test-only helper to mint a verified session cookie
  app.post('/__test__/mint-session', (req, res) => {
    const sub = String(req.body?.sub || 'usr_native_test_01');
    const sid = String(req.body?.sid || 'sid_native_test_01');
    const token = setSessionCookie(req, res, sub, sid, 'verified');
    res.json({ ok: true, sessionToken: token });
  });
  app.use(apiRouter);
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

afterEach(() => {
  setAppleIdTokenVerifierForTest(null);
  setNativePushSenderForTest(null);
});

describe('Native Mobile Readiness (Items 1–3)', () => {
  it('allows exact Capacitor/Ionic localhost origins in CORS and blocks arbitrary capacitor hosts', () => {
    expect(resolveSafeOrigin('capacitor://localhost')).toBe('capacitor://localhost');
    expect(resolveSafeOrigin('ionic://localhost')).toBe('ionic://localhost');
    expect(resolveTrustedCorsOrigin('capacitor://localhost')).toBe('capacitor://localhost');
    expect(resolveTrustedCorsOrigin('ionic://localhost')).toBe('ionic://localhost');
    expect(resolveTrustedCorsOrigin('https://localhost')).toBe('https://localhost');

    expect(resolveSafeOrigin('capacitor://evil.example.com')).toBeNull();
    expect(resolveTrustedCorsOrigin('capacitor://evil.example.com')).toBeNull();
    expect(resolveTrustedCorsOrigin('ionic://attacker.io')).toBeNull();
    expect(resolveTrustedCorsOrigin('capacitor://localhost:9999')).toBeNull();
  });

  it('supports Sign in with Apple native token verification and hard-blocks COPPA <13', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      setAppleIdTokenVerifierForTest(async (token) => {
        if (token === 'valid-apple-jwt') {
          return {
            sub: 'apple_sub_991234',
            email: 'maya.runner@privaterelay.appleid.com',
            emailVerified: true,
            isPrivateEmail: true,
          };
        }
        return null;
      });

      // Invalid token rejected 401
      const badRes = await fetch(`${baseUrl}/api/auth/apple/native`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identityToken: 'forged-token' }),
      });
      expect(badRes.status).toBe(401);

      // Under-13 COPPA hard-blocked (400 COPPA error)
      const under13Year = new Date().getFullYear() - 10;
      const coppaRes = await fetch(`${baseUrl}/api/auth/apple/native`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identityToken: 'valid-apple-jwt',
          birthYear: under13Year,
        }),
      });
      expect(coppaRes.status).toBe(400);
      const coppaJson = (await coppaRes.json()) as { error?: string };
      expect(coppaJson.error).toMatch(/13 or older|COPPA/i);

      // Valid adult/teen Apple Sign-In succeeds & issues sessionToken
      const okRes = await fetch(`${baseUrl}/api/auth/apple/native`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identityToken: 'valid-apple-jwt',
          fullName: 'Maya Chen',
          birthMonthYear: '2009-05',
        }),
      });
      expect(okRes.status).toBe(200);
      const okJson = (await okRes.json()) as {
        ok: boolean;
        sessionToken: string;
        user: { id: string; name: string; email: string };
      };
      expect(okJson.ok).toBe(true);
      expect(okJson.sessionToken.length).toBeGreaterThan(20);
      expect(okJson.user.id.startsWith('usr_')).toBe(true);
      expect(okJson.user.name).toBe('Maya Chen');
    } finally {
      server.close();
    }
  });

  it('registers APNs/FCM tokens, dispatches user & emergency Lightning Hold push, and prunes stale tokens', async () => {
    const { server, baseUrl } = await startTestServer();
    try {
      const testSid = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
      const mint = await fetch(`${baseUrl}/__test__/mint-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sub: 'usr_push_test_01', sid: testSid }),
      });
      const { sessionToken } = (await mint.json()) as { sessionToken: string };

      const regRes = await fetch(`${baseUrl}/api/push/native/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-session-token': sessionToken,
        },
        body: JSON.stringify({
          platform: 'ios',
          token: 'apns_device_token_0123456789abcdef',
          appVersion: '2.1.0',
        }),
      });
      expect(regRes.status).toBe(200);
      const regJson = (await regRes.json()) as { ok: boolean; nativeDeviceCount: number };
      expect(regJson.ok).toBe(true);
      expect(regJson.nativeDeviceCount).toBe(1);

      const statusRes = await fetch(`${baseUrl}/api/push/status`, {
        headers: { 'x-session-token': sessionToken },
      });
      const statusJson = (await statusRes.json()) as {
        ok: boolean;
        nativeDeviceCount: number;
        subscriptionCount: number;
      };
      expect(statusJson.ok).toBe(true);
      expect(statusJson.nativeDeviceCount).toBe(1);
      expect(statusJson.subscriptionCount).toBeGreaterThanOrEqual(1);

      const delivered: Array<{ device: StoredNativePushDevice; payload: PushDispatchPayload }> = [];
      setNativePushSenderForTest(async (device, payload) => {
        delivered.push({ device, payload });
        return { ok: true };
      });

      const userPushRes = await dispatchPushPayloadToUsers({
        recipientSids: [testSid],
        payload: {
          title: 'Coach Note',
          body: 'Practice moved to 3:30 PM.',
          url: '/?openMessages=1',
          tag: 'coach-note-test',
          isEmergency: false,
        },
      });
      expect(userPushRes.deliveredCount).toBe(1);
      expect(delivered[0].device.platform).toBe('ios');

      // Meet Lightning Hold topic push (zero-login spectator/official subscription)
      const topicSub = await subscribeNativeTokenToMeetTopic({
        meetSlug: 'valley-classic-2026',
        platform: 'android',
        token: 'fcm_spectator_token_9876543210fedcba',
      });
      expect(topicSub.ok).toBe(true);

      const safetyPush = await dispatchMeetSafetyPushAsync('valley-classic-2026', {
        lightningActive: true,
        lightningHoldUntilIso: '2026-12-04T20:30:00Z',
        thermalAdvisory: 'NORMAL',
        updatedAt: new Date().toISOString(),
      });
      expect(safetyPush.deliveredCount).toBe(1);
      expect(delivered[1].payload.title).toContain('LIGHTNING HOLD');
      expect(delivered[1].payload.isEmergency).toBe(true);

      // Unregister native device cleanly
      const delRes = await fetch(`${baseUrl}/api/push/native/register`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-session-token': sessionToken,
        },
        body: JSON.stringify({ token: 'apns_device_token_0123456789abcdef' }),
      });
      expect(delRes.status).toBe(200);
      const delJson = (await delRes.json()) as { remainingNativeCount: number };
      expect(delJson.remainingNativeCount).toBe(0);
    } finally {
      server.close();
    }
  });

  it('normalizes Apple HealthKit SDNN separately from Health Connect RMSSD and persists via API', async () => {
    const norm = normalizeNativeHealthSamples([
      { date: '2026-12-01', source: 'APPLE_HEALTHKIT', sleepSecs: 28800, restingHR: 48, hrvSdnnMs: 42 },
      { date: '2026-12-02', source: 'APPLE_HEALTHKIT', sleepSecs: 27000, restingHR: 50, hrvSdnnMs: 38 },
      { date: '2026-12-03', source: 'APPLE_HEALTHKIT', sleepSecs: 30600, restingHR: 46, hrvSdnnMs: 52 },
    ]);
    expect(norm.sdnnBaselineMs).toBeCloseTo(44, 0);
    expect(norm.rmssdBaselineMs).toBeNull();
    expect(norm.records[2].hrvMetricType).toBe('SDNN');
    expect((norm.records[2].hrvBaselineZScore ?? 0) > 0.5).toBe(true);

    const existing: UnifiedWellnessDay[] = [
      {
        date: '2026-12-03',
        ctl: 54,
        atl: 49,
        tsb: 5,
        rampRate: 2.1,
        dailyLoad: 60,
        hrvRMSSD: 58,
        hrvBaseline7d: 60,
        restingHR: 50,
        sleepSecs: 25200,
        sleepScore: 74,
        weightKg: 64,
        readinessStatus: 'Optimal',
      },
    ];
    const merged = mergeNativeBiometricsIntoWellnessDays(existing, norm.records);
    const dec3 = merged.find((d) => d.date === '2026-12-03')!;
    // Preserves training loads while updating sleep, resting HR & normalized HRV
    expect(dec3.ctl).toBe(54);
    expect(dec3.sleepSecs).toBe(30600);
    expect(dec3.restingHR).toBe(46);
    expect(dec3.sleepScore).toBeGreaterThan(80);
    expect(dec3.hrvRMSSD).toBeGreaterThan(62);

    // End-to-end API route check
    const { server, baseUrl } = await startTestServer();
    try {
      const unauth = await fetch(`${baseUrl}/api/health/biometrics/status`);
      expect(unauth.status).toBe(401);

      const mint = await fetch(`${baseUrl}/__test__/mint-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sub: 'usr_health_test_01', sid: 'sid_health_test_01' }),
      });
      const { sessionToken } = (await mint.json()) as { sessionToken: string };

      const syncRes = await fetch(`${baseUrl}/api/health/biometrics/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-session-token': sessionToken,
        },
        body: JSON.stringify({
          source: 'HEALTH_CONNECT',
          samples: [
            { date: '2026-12-03', sleepSecs: 29400, restingHR: 47, hrvRmssdMs: 74 },
            { date: '2026-12-04', sleepSecs: 30000, restingHR: 46, hrvRmssdMs: 78 },
          ],
        }),
      });
      expect(syncRes.status).toBe(200);
      const syncJson = (await syncRes.json()) as {
        ok: boolean;
        summary: { connected: boolean; daysSynced: number; rmssdBaselineMs: number | null };
      };
      expect(syncJson.ok).toBe(true);
      expect(syncJson.summary.connected).toBe(true);
      expect(syncJson.summary.daysSynced).toBe(2);
      expect(syncJson.summary.rmssdBaselineMs).toBe(76);

      const discRes = await fetch(`${baseUrl}/api/health/biometrics/disconnect`, {
        method: 'DELETE',
        headers: { 'x-session-token': sessionToken },
      });
      expect(discRes.status).toBe(200);
    } finally {
      server.close();
    }
  });
});
