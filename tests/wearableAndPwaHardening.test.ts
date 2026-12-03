import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import vercelApp from '../server/vercelApp.ts';
import { renderThreshOAuthHtml } from '../server/oauthHelpers.ts';
import { playTracksideFeedbackAudio } from '../src/components/stopwatch/tracksideStopwatchHelpers.ts';

describe('MEE-19 & PWA Hardening Regression Suite', () => {
  let server: http.Server;
  let baseUrl = '';
  const envBackup: Record<string, string | undefined> = {};
  const ENV_KEYS = [
    'WAHOO_WEBHOOK_TOKEN',
    'POLAR_WEBHOOK_SECRET',
    'GARMIN_WEBHOOK_SECRET',
    'COROS_WEBHOOK_SECRET',
    'NODE_ENV',
    'VERCEL_ENV',
  ];

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = vercelApp.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (typeof addr === 'object' && addr) {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  beforeEach(() => {
    for (const k of ENV_KEYS) {
      envBackup[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (envBackup[k] === undefined) delete process.env[k];
      else process.env[k] = envBackup[k];
    }
    vi.unstubAllGlobals();
  });

  it('verifies Wahoo, Polar HMAC-SHA256, and Garmin webhook authentication and sanitizes GET challenges', async () => {
    // 1. GET challenge strips CR/LF and caps length at 256 chars
    const dirtyChallenge = `abc\r\nX-Injected: 1_${'z'.repeat(300)}`;
    const challengeRes = await fetch(
      `${baseUrl}/api/webhooks/wahoo?hub.challenge=${encodeURIComponent(dirtyChallenge)}`
    );
    expect(challengeRes.status).toBe(200);
    const challengeText = await challengeRes.text();
    expect(challengeText).not.toContain('\r');
    expect(challengeText).not.toContain('\n');
    expect(challengeText.length).toBeLessThanOrEqual(256);

    // 2. Wahoo token check
    process.env.WAHOO_WEBHOOK_TOKEN = 'wahoo_secret_token_42';
    const wahooInvalid = await fetch(`${baseUrl}/api/webhooks/wahoo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://api.wahooligan.com' },
      body: JSON.stringify({ webhook_token: 'wrong', workout: { id: 1 } }),
    });
    expect(wahooInvalid.status).toBe(401);

    const wahooValid = await fetch(`${baseUrl}/api/webhooks/wahoo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://api.wahooligan.com' },
      body: JSON.stringify({ webhook_token: 'wahoo_secret_token_42', workout: { id: 99 } }),
    });
    expect(wahooValid.status).toBe(200);
    const wahooJson = (await wahooValid.json()) as { verifiedSignature?: boolean };
    expect(wahooJson.verifiedSignature).toBe(true);

    // 3. Polar HMAC-SHA256 signature verification against rawBody
    process.env.POLAR_WEBHOOK_SECRET = 'polar_hmac_secret_99';
    const polarRawBody = JSON.stringify({ event: 'EXERCISE', entity_id: 'ex_55' });
    const validPolarSig = crypto
      .createHmac('sha256', 'polar_hmac_secret_99')
      .update(polarRawBody)
      .digest('hex');

    const polarInvalid = await fetch(`${baseUrl}/api/webhooks/polar`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Polar-Webhook-Signature': '0000deadbeef',
      },
      body: polarRawBody,
    });
    expect(polarInvalid.status).toBe(401);

    const polarValid = await fetch(`${baseUrl}/api/webhooks/polar`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Polar-Webhook-Signature': validPolarSig,
      },
      body: polarRawBody,
    });
    expect(polarValid.status).toBe(200);
    const polarJson = (await polarValid.json()) as { verifiedSignature?: boolean };
    expect(polarJson.verifiedSignature).toBe(true);

    // 4. Garmin shared secret header check + fail-closed in production when unconfigured
    process.env.GARMIN_WEBHOOK_SECRET = 'garmin_secret_abc';
    const garminInvalid = await fetch(`${baseUrl}/api/webhooks/garmin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-garmin-webhook-secret': 'bad' },
      body: JSON.stringify({ activities: [{ summaryId: 'g1' }] }),
    });
    expect(garminInvalid.status).toBe(401);

    const garminValid = await fetch(`${baseUrl}/api/webhooks/garmin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-garmin-webhook-secret': 'garmin_secret_abc' },
      body: JSON.stringify({ activities: [{ summaryId: 'g1' }] }),
    });
    expect(garminValid.status).toBe(200);

    delete process.env.GARMIN_WEBHOOK_SECRET;
    process.env.NODE_ENV = 'production';
    process.env.VERCEL_ENV = 'production';
    const garminUnconfiguredProd = await fetch(`${baseUrl}/api/webhooks/garmin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activities: [{ summaryId: 'g1' }] }),
    });
    expect(garminUnconfiguredProd.status).toBe(503);
  });

  it('renders canonical Track Asphalt & Starter Volt colors on OAuth callback pages', () => {
    const html = renderThreshOAuthHtml({
      title: 'Intervals Connected · MeetReady',
      heading: 'Connected',
      body: 'Ready to sync.',
      ctaLabel: 'Return',
      ctaHref: '/',
    });
    expect(html).toContain('#121413');
    expect(html).toContain('#D8FF2A');
    expect(html).not.toContain('#0C1D14');
    expect(html).not.toContain('#C8FF00');
  });

  it('recovers from iOS interrupted and closed AudioContext states and disconnects nodes on end', async () => {
    const createdContexts: Array<{
      state: string;
      resumed: boolean;
      oscDisconnected: boolean;
      gainDisconnected: boolean;
      started: number;
    }> = [];

    class FakeAudioContext {
      state: string;
      currentTime = 1.0;
      destination = {};
      resumed = false;
      oscDisconnected = false;
      gainDisconnected = false;
      started = 0;

      constructor(initialState = 'interrupted') {
        this.state = initialState;
        createdContexts.push(this);
      }

      resume = () => {
        this.resumed = true;
        this.state = 'running';
        return Promise.resolve();
      };

      createOscillator = () => {
        const ctx = this;
        const osc = {
          type: 'sine',
          onended: null as null | (() => void),
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          disconnect: vi.fn(() => {
            ctx.oscDisconnected = true;
          }),
          start: vi.fn(() => {
            ctx.started += 1;
          }),
          stop: vi.fn(() => {
            osc.onended?.();
          }),
        };
        return osc;
      };

      createGain = () => {
        const ctx = this;
        return {
          gain: {
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: vi.fn(() => {
            ctx.gainDisconnected = true;
          }),
        };
      };
    }

    vi.stubGlobal('window', {
      AudioContext: function () {
        return new FakeAudioContext('interrupted');
      },
    });
    vi.stubGlobal('navigator', {});

    const audioRef = { current: null as unknown as AudioContext | null };
    playTracksideFeedbackAudio('SPLIT', true, audioRef);
    await Promise.resolve();
    await Promise.resolve();

    expect(createdContexts).toHaveLength(1);
    expect(createdContexts[0].resumed).toBe(true);
    expect(createdContexts[0].started).toBe(1);
    expect(createdContexts[0].oscDisconnected).toBe(true);
    expect(createdContexts[0].gainDisconnected).toBe(true);

    // Simulate iOS closing backgrounded AudioContext -> must discard & recreate fresh context
    (audioRef.current as unknown as { state: string }).state = 'closed';
    playTracksideFeedbackAudio('BELL', true, audioRef);
    await Promise.resolve();
    await Promise.resolve();

    expect(createdContexts).toHaveLength(2);
    expect(createdContexts[1].started).toBe(2);
  });

  it('enforces same-origin push URL sanitization, structural line headroom & MEE-19 runbook completeness', () => {
    const ROOT = process.cwd();

    const swPush = fs.readFileSync(path.join(ROOT, 'public/sw-push.js'), 'utf8');
    expect(swPush).toContain('function sanitizeTargetUrl');
    expect(swPush).toContain("startsWith('//')");
    expect(swPush).toContain('requireInteraction');
    expect(swPush).toContain('self.location.origin');

    const pushClient = fs.readFileSync(path.join(ROOT, 'src/utils/pushNotificationsClient.ts'), 'utf8');
    expect(pushClient).toContain('maxTouchPoints');
    expect(pushClient).toContain('6_000');

    const pwaInstall = fs.readFileSync(path.join(ROOT, 'src/hooks/usePWAInstall.ts'), 'utf8');
    expect(pwaInstall).toContain('maxTouchPoints');
    expect(pwaInstall).toContain('setDeferredPrompt(null)');

    const appLines = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8').split('\n').length;
    const authGateLines = fs
      .readFileSync(path.join(ROOT, 'src/components/StravaAuthGate.tsx'), 'utf8')
      .split('\n').length;
    expect(appLines).toBeLessThanOrEqual(1850);
    expect(authGateLines).toBeLessThanOrEqual(1300);

    const runbook = fs.readFileSync(
      path.join(ROOT, 'docs/runbooks/wearable-partner-activation.md'),
      'utf8'
    );
    for (const provider of ['intervals', 'wahoo', 'polar', 'garmin', 'coros']) {
      expect(runbook).toContain(`https://meetready.app/auth/${provider}/callback`);
      expect(runbook).toContain(`https://meetready.app/api/webhooks/${provider}`);
    }
  });
});
