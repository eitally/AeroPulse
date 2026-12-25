import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { apiRouter } from '../server/apiRouter.ts';
import {
  buildApnsPayload,
  buildFcmV1Message,
  createApnsProviderJwt,
} from '../server/nativePushService.ts';
import { getVerifiedSessionClaims, issueSessionToken } from '../server/securityUtils.ts';
import {
  createNativePkceChallenge,
  exchangeNativeAuthCode,
  installNativeApiTransport,
  resetNativeApiTransportForTest,
  resolveNativeFetchUrl,
} from '../src/utils/nativeApiTransport.ts';
import {
  connectNativeBleDevice,
  isCustomNativeHealthAvailable,
  isNativeAppleSignInAvailable,
  queryNativeHealthWorkouts,
  registerNativeBleTelemetryListener,
  registerNativeTracksideActionListener,
  signInWithAppleNative,
  startNativeBleScan,
  startNativeTracksideSession,
} from '../src/utils/nativeHardwarePlugins.ts';
import {
  CapacitorSqliteDriver,
  DexieFallbackDriver,
  getActivePersistenceDriver,
} from '../src/utils/telemetryStorage/persistenceDriver.ts';

const ROOT = process.cwd();
const originalWindow = (globalThis as { window?: unknown }).window;
const originalSessionStorage = (globalThis as { sessionStorage?: unknown }).sessionStorage;

function startTestServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(apiRouter);
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

afterEach(() => {
  resetNativeApiTransportForTest();
  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    (globalThis as { window?: unknown }).window = originalWindow;
  }
  if (originalSessionStorage === undefined) {
    delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
  } else {
    (globalThis as { sessionStorage?: unknown }).sessionStorage = originalSessionStorage;
  }
});

describe('Native Auth (Bearer, PKCE Exchange, Rolling Refresh)', () => {
  it('verifies Authorization: Bearer tokens synchronously in getVerifiedSessionClaims', () => {
    const token = issueSessionToken('usr_bearer_test_01', 'a1b2c3d4e5f60718293a4b5c6d7e8f90', 'verified');
    const mockReq = {
      headers: {
        authorization: `Bearer ${token}`,
      },
    } as unknown as express.Request;
    const claims = getVerifiedSessionClaims(mockReq);
    expect(claims).not.toBeNull();
    expect(claims?.sub).toBe('usr_bearer_test_01');
    expect(claims?.sid).toBe('a1b2c3d4e5f60718293a4b5c6d7e8f90');
    expect(claims?.authLevel).toBe('verified');
  });

  it('completes Google native PKCE URL -> callback -> single-use code exchange and rolling refresh', async () => {
    const prevGoogleId = process.env.GOOGLE_CLIENT_ID;
    const prevGoogleSecret = process.env.GOOGLE_CLIENT_SECRET;
    const prevFetch = globalThis.fetch;

    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';

    const { server, baseUrl } = await startTestServer();
    try {
      const codeVerifier = 'pkce_verifier_secret_value_0123456789abcdef';
      const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

      const urlResp = await prevFetch(
        `${baseUrl}/api/auth/google/url?native=1&codeChallenge=${encodeURIComponent(codeChallenge)}&birthYear=2002`
      );
      expect(urlResp.status).toBe(200);
      const urlData = (await urlResp.json()) as { configured: boolean; url: string };
      expect(urlData.configured).toBe(true);
      const googleAuthUrl = new URL(urlData.url);
      const stateToken = googleAuthUrl.searchParams.get('state')!;
      expect(stateToken.length).toBeGreaterThan(20);

      // Stub outbound Google token & userinfo calls during callback
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const target = typeof input === 'string' ? input : input.toString();
        if (target === 'https://oauth2.googleapis.com/token') {
          return new Response(JSON.stringify({ access_token: 'g_tok_123', id_token: 'g_id_123' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (target === 'https://www.googleapis.com/oauth2/v3/userinfo') {
          return new Response(
            JSON.stringify({
              sub: 'google_native_sub_001',
              email: 'coach.native@meetready.app',
              email_verified: true,
              name: 'Coach Native',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return prevFetch(input, init);
      }) as typeof fetch;

      // Simulate native system browser callback WITHOUT passing OAuth state cookie
      const cbResp = await prevFetch(
        `${baseUrl}/api/auth/google/callback?code=google_auth_code_xyz&state=${encodeURIComponent(stateToken)}`,
        { redirect: 'manual' }
      );
      expect(cbResp.status).toBe(302);
      const location = cbResp.headers.get('location') || '';
      expect(location.startsWith('meetready://auth-callback?')).toBe(true);
      expect(location).not.toContain('sessionToken=');

      const cbParsed = new URL(location);
      const nativeCode = cbParsed.searchParams.get('code')!;
      expect(nativeCode.length).toBeGreaterThan(20);

      // Wrong codeVerifier fails and consumes the single-use code
      const badEx = await prevFetch(`${baseUrl}/api/auth/native/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: nativeCode, codeVerifier: 'wrong_verifier' }),
      });
      expect(badEx.status).toBe(401);

      // Replay fails
      const replayAfterBad = await prevFetch(`${baseUrl}/api/auth/native/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: nativeCode, codeVerifier }),
      });
      expect(replayAfterBad.status).toBe(401);

      // Fresh PKCE flow succeeds once, then rejects replay
      const urlResp2 = await prevFetch(
        `${baseUrl}/api/auth/google/url?native=1&codeChallenge=${encodeURIComponent(codeChallenge)}&birthYear=2002`
      );
      const stateToken2 = new URL(((await urlResp2.json()) as { url: string }).url).searchParams.get('state')!;
      const cbResp2 = await prevFetch(
        `${baseUrl}/api/auth/google/callback?code=google_auth_code_xyz2&state=${encodeURIComponent(stateToken2)}`,
        { redirect: 'manual' }
      );
      const nativeCode2 = new URL(cbResp2.headers.get('location')!).searchParams.get('code')!;

      const okEx = await prevFetch(`${baseUrl}/api/auth/native/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: nativeCode2, codeVerifier }),
      });
      expect(okEx.status).toBe(200);
      const okJson = (await okEx.json()) as { ok: boolean; sessionToken: string };
      expect(okJson.ok).toBe(true);
      expect(okJson.sessionToken.length).toBeGreaterThan(20);

      // Replay after success is rejected
      const replayAfterOk = await prevFetch(`${baseUrl}/api/auth/native/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: nativeCode2, codeVerifier }),
      });
      expect(replayAfterOk.status).toBe(401);

      // Rolling Bearer refresh works when authenticated and rejects unauthenticated
      const unauthRefresh = await prevFetch(`${baseUrl}/api/auth/native/refresh`, { method: 'POST' });
      expect(unauthRefresh.status).toBe(401);

      const refreshResp = await prevFetch(`${baseUrl}/api/auth/native/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${okJson.sessionToken}` },
      });
      expect(refreshResp.status).toBe(200);
      const refreshJson = (await refreshResp.json()) as { ok: boolean; sessionToken: string };
      expect(refreshJson.ok).toBe(true);
      expect(refreshJson.sessionToken.length).toBeGreaterThan(20);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevGoogleId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleId;
      if (prevGoogleSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
      else process.env.GOOGLE_CLIENT_SECRET = prevGoogleSecret;
      server.close();
    }
  });
});

describe('APNs HTTP/2 & FCM HTTP v1 Payloads', () => {
  it('builds time-sensitive APNs payloads, ES256 provider JWTs, and FCM v1 emergency channel messages', () => {
    const emergencyPayload = {
      title: 'LIGHTNING HOLD — CLEAR TRACK & PITS',
      body: 'Shelter immediately.',
      url: '/meet/valley-classic',
      tag: 'meet-lightning-valley-classic',
      isEmergency: true,
    };

    const apns = buildApnsPayload(emergencyPayload);
    expect(apns.aps['interruption-level']).toBe('time-sensitive');
    expect(apns.aps.alert.title).toContain('LIGHTNING HOLD');
    expect(apns.isEmergency).toBe('1');

    const fcm = buildFcmV1Message('fcm_tok_123', emergencyPayload);
    expect(fcm.message.token).toBe('fcm_tok_123');
    expect(fcm.message.android.priority).toBe('HIGH');
    expect(fcm.message.android.notification.channel_id).toBe('meetready_emergency_safety');

    const { privateKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    const jwt = createApnsProviderJwt({
      keyId: 'KEY1234567',
      teamId: 'TEAM123456',
      privateKeyPem: privateKey,
      nowEpochSec: 1_765_000_000,
    });
    const parts = jwt.split('.');
    expect(parts).toHaveLength(3);
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg: string;
      kid: string;
    };
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      iss: string;
      iat: number;
    };
    expect(header).toEqual({ alg: 'ES256', kid: 'KEY1234567' });
    expect(claims).toEqual({ iss: 'TEAM123456', iat: 1_765_000_000 });
  });
});

describe('Client Native Transport, 4 Hardware Plugin Bridges & Persistence Driver', () => {
  it('rewrites relative /api/* fetches and injects Bearer token under Capacitor while remaining a no-op on Web', async () => {
    // Web mode: no-op
    expect(resolveNativeFetchUrl('/api/auth/me')).toBe('/api/auth/me');

    const storageMap = new Map<string, string>();
    const sessionMap = new Map<string, string>();
    const capturedCalls: Array<{ url: string; auth: string | null; xSession: string | null }> = [];

    (globalThis as { sessionStorage?: unknown }).sessionStorage = {
      getItem: (k: string) => sessionMap.get(k) ?? null,
      setItem: (k: string, v: string) => sessionMap.set(k, v),
      removeItem: (k: string) => sessionMap.delete(k),
    };

    const mockFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);
      capturedCalls.push({
        url,
        auth: headers.get('Authorization'),
        xSession: headers.get('x-session-token'),
      });
      if (url.endsWith('/api/auth/native/exchange')) {
        return new Response(JSON.stringify({ ok: true, sessionToken: 'tok_exchanged_1234567890' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    (globalThis as { window?: unknown }).window = {
      fetch: mockFetch,
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => storageMap.set(k, v),
        removeItem: (k: string) => storageMap.delete(k),
      },
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
        Plugins: {
          MeetReadySecureAuth: {
            get: async () => ({ value: 'tok_hydrated_keychain_abc' }),
            set: async ({ key, value }: { key: string; value: string }) => {
              storageMap.set(`kv:${key}`, value);
            },
          },
        },
      },
    };

    expect(resolveNativeFetchUrl('/api/auth/me')).toBe('https://meetready.app/api/auth/me');
    await installNativeApiTransport();

    await (globalThis as { window: { fetch: typeof fetch } }).window.fetch('/api/teams');
    expect(capturedCalls[0]).toEqual({
      url: 'https://meetready.app/api/teams',
      auth: 'Bearer tok_hydrated_keychain_abc',
      xSession: 'tok_hydrated_keychain_abc',
    });

    const pkce = await createNativePkceChallenge();
    expect(pkce.codeChallenge.length).toBeGreaterThan(20);
    const exchanged = await exchangeNativeAuthCode('auth_code_123');
    expect(exchanged).toBe('tok_exchanged_1234567890');
    expect(storageMap.get('kv:meetready_native_session_token_v1')).toBe('tok_exchanged_1234567890');
  });

  it('delegates to MeetReadySecureAuth, MeetReadyTrackside, MeetReadyHealth, MeetReadyBle and PersistenceDriver', async () => {
    const listeners: {
      trackside: ((ev: { action: string; source?: string }) => void) | null;
      ble: ((ev: { deviceId: string; heartRateBpm?: number }) => void) | null;
    } = { trackside: null, ble: null };
    const sqliteCalls: string[] = [];

    (globalThis as { window?: unknown }).window = {
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
        Plugins: {
          MeetReadySecureAuth: {
            isAppleSignInAvailable: async () => ({ available: true }),
            signInWithApple: async () => ({ identityToken: 'apple_id_jwt', fullName: 'Coach Test' }),
          },
          MeetReadyTrackside: {
            startSession: async () => ({ active: true }),
            addListener: (_name: string, cb: (ev: { action: string; source?: string }) => void) => {
              listeners.trackside = cb;
              return { remove: () => {} };
            },
          },
          MeetReadyHealth: {
            isAvailable: async () => ({ available: true }),
            queryWorkouts: async () => ({
              workouts: [
                {
                  id: 'hk-1',
                  startDateIso: '2026-12-09T10:00:00Z',
                  endDateIso: '2026-12-09T10:45:00Z',
                  durationSecs: 2700,
                },
              ],
            }),
          },
          MeetReadyBle: {
            startScan: async () => ({ scanning: true }),
            connect: async () => ({ connected: true }),
            addListener: (_name: string, cb: (ev: { deviceId: string; heartRateBpm?: number }) => void) => {
              listeners.ble = cb;
              return { remove: () => {} };
            },
          },
          CapacitorSQLite: {
            createConnection: async () => {
              sqliteCalls.push('createConnection');
            },
            open: async () => {
              sqliteCalls.push('open');
            },
            execute: async ({ statements }: { statements: string }) => {
              sqliteCalls.push(`execute:${statements.slice(0, 20)}`);
            },
            run: async ({ statement }: { statement: string }) => {
              sqliteCalls.push(`run:${statement.trim().slice(0, 20)}`);
            },
            query: async () => ({
              values: [{ payload_json: JSON.stringify({ splitMs: 62140 }) }],
            }),
          },
        },
      },
    };

    expect(await isNativeAppleSignInAvailable()).toBe(true);
    const apple = await signInWithAppleNative();
    expect(apple?.identityToken).toBe('apple_id_jwt');

    expect(
      await startNativeTracksideSession({
        sessionId: 'sess_1',
        title: '8x400m',
        sessionType: 'WORKOUT',
        startedAtEpochMs: Date.now(),
        runnerCount: 6,
        isPaused: false,
      })
    ).toBe(true);

    const trackActions: string[] = [];
    const unsubTrack = registerNativeTracksideActionListener((ev) => trackActions.push(ev.action));
    listeners.trackside?.({ action: 'CHUTE_TAP', source: 'VOLUME_UP' });
    expect(trackActions).toEqual(['CHUTE_TAP']);
    unsubTrack();

    expect(await isCustomNativeHealthAvailable()).toBe(true);
    const workouts = await queryNativeHealthWorkouts(7);
    expect(workouts).toHaveLength(1);
    expect(workouts[0].id).toBe('hk-1');

    expect(await startNativeBleScan()).toBe(true);
    expect(await connectNativeBleDevice('polar-h10')).toBe(true);
    const hrValues: number[] = [];
    const unsubBle = registerNativeBleTelemetryListener((ev) => {
      if (typeof ev.heartRateBpm === 'number') hrValues.push(ev.heartRateBpm);
    });
    listeners.ble?.({ deviceId: 'polar-h10', heartRateBpm: 164 });
    expect(hrValues).toEqual([164]);
    unsubBle();

    const driver = await getActivePersistenceDriver();
    expect(driver).toBeInstanceOf(CapacitorSqliteDriver);
    await driver.saveJsonRecord('stopwatch', 'current', { splitMs: 62140 });
    const loaded = await driver.loadJsonRecord<{ splitMs: number }>('stopwatch', 'current');
    expect(loaded?.splitMs).toBe(62140);
    expect(sqliteCalls.length).toBeGreaterThanOrEqual(4);

    const dexieFallback = new DexieFallbackDriver();
    await dexieFallback.enqueueSyncOutbox({
      id: 'out_1',
      kind: 'stopwatch_split',
      clientKey: 'ck_1',
      payloadJson: '{"ms":62140}',
      createdAt: '2026-12-09T12:00:00Z',
    });
    expect(await dexieFallback.listPendingSyncOutbox()).toHaveLength(1);
    await dexieFallback.markSyncOutboxFlushed('out_1');
    expect(await dexieFallback.listPendingSyncOutbox()).toHaveLength(0);
  });
});

describe('Native iOS, Android & CI Artifact Integrity', () => {
  it('contains all 4 iOS Swift plugins, Entitlements, Privacy Manifest, 4 Android Kotlin plugins, and CI workflows', () => {
    const requiredFiles = [
      'capacitor.config.json',
      'ios/App/App/MeetReadyBridgeViewController.swift',
      'ios/App/App/Plugins/MeetReadySecureAuthPlugin.swift',
      'ios/App/App/Plugins/TracksideActivityAttributes.swift',
      'ios/App/App/Plugins/MeetReadyTracksidePlugin.swift',
      'ios/App/App/Plugins/MeetReadyHealthPlugin.swift',
      'ios/App/App/Plugins/MeetReadyBlePlugin.swift',
      'ios/App/App/App.entitlements',
      'ios/App/App/PrivacyInfo.xcprivacy',
      'android/app/src/main/java/app/meetready/mobile/MainActivity.java',
      'android/app/src/main/java/app/meetready/mobile/plugins/MeetReadySecureAuthPlugin.kt',
      'android/app/src/main/java/app/meetready/mobile/plugins/TracksideForegroundService.kt',
      'android/app/src/main/java/app/meetready/mobile/plugins/MeetReadyTracksidePlugin.kt',
      'android/app/src/main/java/app/meetready/mobile/plugins/HealthSyncWorker.kt',
      'android/app/src/main/java/app/meetready/mobile/plugins/MeetReadyHealthPlugin.kt',
      'android/app/src/main/java/app/meetready/mobile/plugins/MeetReadyBlePlugin.kt',
      '.github/workflows/mobile-android.yml',
      '.github/workflows/mobile-ios.yml',
    ];
    for (const rel of requiredFiles) {
      expect(fs.existsSync(path.join(ROOT, rel)), `Missing ${rel}`).toBe(true);
    }

    const vercelRaw = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8');
    expect(vercelRaw).toContain('/.well-known/apple-app-site-association');
    expect(vercelRaw).toContain('application/json');

    const manifestRaw = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'),
      'utf8'
    );
    expect(manifestRaw).toContain('android:allowBackup="false"');
    expect(manifestRaw).toContain('FOREGROUND_SERVICE_SPECIAL_USE');
    expect(manifestRaw).toContain('android.permission.health.READ_HEART_RATE_VARIABILITY');

    const privacyRaw = fs.readFileSync(path.join(ROOT, 'ios/App/App/PrivacyInfo.xcprivacy'), 'utf8');
    expect(privacyRaw).toContain('NSPrivacyTracking');
    expect(privacyRaw).toContain('<false/>');
  });
});
