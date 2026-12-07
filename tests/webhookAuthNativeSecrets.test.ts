import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import app from '../server/vercelApp.ts';

describe('Native partner webhook secret verification (Intervals.icu, Garmin, COROS)', () => {
  let server: Server;
  let baseUrl = '';
  const prevIntervals = process.env.INTERVALS_WEBHOOK_SECRET;
  const prevGarmin = process.env.GARMIN_WEBHOOK_SECRET;
  const prevCoros = process.env.COROS_WEBHOOK_SECRET;
  const prevPolar = process.env.POLAR_WEBHOOK_SECRET;

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  afterEach(() => {
    if (prevIntervals === undefined) delete process.env.INTERVALS_WEBHOOK_SECRET;
    else process.env.INTERVALS_WEBHOOK_SECRET = prevIntervals;
    if (prevGarmin === undefined) delete process.env.GARMIN_WEBHOOK_SECRET;
    else process.env.GARMIN_WEBHOOK_SECRET = prevGarmin;
    if (prevCoros === undefined) delete process.env.COROS_WEBHOOK_SECRET;
    else process.env.COROS_WEBHOOK_SECRET = prevCoros;
    if (prevPolar === undefined) delete process.env.POLAR_WEBHOOK_SECRET;
    else process.env.POLAR_WEBHOOK_SECRET = prevPolar;
  });

  it('verifies Intervals.icu native req.body.secret and rejects bad secrets with 401', async () => {
    process.env.INTERVALS_WEBHOOK_SECRET = 'icu_test_secret_12345';

    const bad = await fetch(`${baseUrl}/api/webhooks/intervals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: 'wrong_secret', events: [{ type: 'ACTIVITY_UPLOADED' }] }),
    });
    expect(bad.status).toBe(401);

    const good = await fetch(`${baseUrl}/api/webhooks/intervals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: 'icu_test_secret_12345', events: [{ type: 'ACTIVITY_UPLOADED' }] }),
    });
    expect(good.status).toBe(200);
    const json = (await good.json()) as { ok?: boolean; source?: string };
    expect(json.ok).toBe(true);
    expect(json.source).toBe('intervals-webhook');
  });

  it('verifies Garmin ?secret= query param and COROS native secret header', async () => {
    process.env.GARMIN_WEBHOOK_SECRET = 'garmin_push_secret_987';
    process.env.COROS_WEBHOOK_SECRET = 'coros_push_secret_654';

    const garminBad = await fetch(`${baseUrl}/api/webhooks/garmin?secret=nope`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activities: [] }),
    });
    expect(garminBad.status).toBe(401);

    const garminGood = await fetch(`${baseUrl}/api/webhooks/garmin?secret=garmin_push_secret_987`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activities: [] }),
    });
    expect(garminGood.status).toBe(200);

    const corosBad = await fetch(`${baseUrl}/api/webhooks/coros`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', secret: 'nope' },
      body: JSON.stringify({ data: [] }),
    });
    expect(corosBad.status).toBe(401);

    const corosGood = await fetch(`${baseUrl}/api/webhooks/coros`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', secret: 'coros_push_secret_654' },
      body: JSON.stringify({ data: [] }),
    });
    expect(corosGood.status).toBe(200);
  });

  it('allows Polar initial PING handshake before POLAR_WEBHOOK_SECRET is configured, then requires HMAC once set', async () => {
    delete process.env.POLAR_WEBHOOK_SECRET;

    const pingBefore = await fetch(`${baseUrl}/api/webhooks/polar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Polar-Webhook-Event': 'PING' },
      body: JSON.stringify({ event: 'PING', timestamp: '2026-12-07T19:00:00Z' }),
    });
    expect(pingBefore.status).toBe(200);

    process.env.POLAR_WEBHOOK_SECRET = 'polar_hmac_key_abc';
    const unsignedAfter = await fetch(`${baseUrl}/api/webhooks/polar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Polar-Webhook-Event': 'PING' },
      body: JSON.stringify({ event: 'PING', timestamp: '2026-12-07T19:00:00Z' }),
    });
    expect(unsignedAfter.status).toBe(401);
  });
});
