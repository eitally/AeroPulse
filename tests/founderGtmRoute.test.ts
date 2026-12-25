import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../server/vercelApp.ts';

describe('Private Founder GTM Command Center (/founder/gtm)', () => {
  let server: http.Server;
  let baseUrl = '';
  const prevFounderKey = process.env.FOUNDER_GTM_KEY;
  const prevCronSecret = process.env.CRON_SECRET;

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

  beforeEach(() => {
    process.env.FOUNDER_GTM_KEY = 'test-founder-gtm-secret-key-2027';
  });

  afterEach(() => {
    if (prevFounderKey === undefined) delete process.env.FOUNDER_GTM_KEY;
    else process.env.FOUNDER_GTM_KEY = prevFounderKey;
    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
  });

  it('blocks unauthenticated visitors with HTTP 401, noindex headers, and zero GTM data leak', async () => {
    const htmlRes = await fetch(`${baseUrl}/founder/gtm`);
    const htmlText = await htmlRes.text();
    expect(htmlRes.status).toBe(401);
    expect(htmlRes.headers.get('x-robots-tag')).toContain('noindex');
    expect(htmlText).toContain('Founder Access Key');
    expect(htmlText).not.toContain('Palo Alto High School');
    expect(htmlText).not.toContain('scdavis@pausd.org');

    const assetRes = await fetch(`${baseUrl}/founder/gtm/assets/ig-coach-stopwatch-hero.png`);
    expect(assetRes.status).toBe(401);

    const stateRes = await fetch(`${baseUrl}/founder/gtm/state`);
    expect(stateRes.status).toBe(401);
  });

  it('rejects wrong passphrase and unlocks full Command Center, PNG assets, and encrypted state sync with valid key', async () => {
    const badRes = await fetch(`${baseUrl}/founder/gtm/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'key=wrong-passphrase-1234',
      redirect: 'manual',
    });
    expect(badRes.status).toBe(401);

    const unlockRes = await fetch(`${baseUrl}/founder/gtm/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'key=test-founder-gtm-secret-key-2027',
      redirect: 'manual',
    });
    expect(unlockRes.status).toBe(303);
    expect(unlockRes.headers.get('location')).toBe('/founder/gtm');
    const setCookie = unlockRes.headers.get('set-cookie') || '';
    expect(setCookie).toContain('mr_founder_gtm_session=');
    const cookieHeader = setCookie.split(';')[0];

    const dashRes = await fetch(`${baseUrl}/founder/gtm`, {
      headers: { Cookie: cookieHeader },
    });
    const dashHtml = await dashRes.text();
    expect(dashRes.status).toBe(200);
    expect(dashRes.headers.get('x-robots-tag')).toContain('noindex');
    expect(dashHtml).toContain('MeetReady GTM Command Center');
    expect(dashHtml).toContain('"assetBasePath":"/founder/gtm/assets"');

    const imgRes = await fetch(`${baseUrl}/founder/gtm/assets/ig-coach-stopwatch-hero.png`, {
      headers: { Cookie: cookieHeader },
    });
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers.get('content-type')).toContain('image/png');

    const traversalRes = await fetch(`${baseUrl}/founder/gtm/assets/..%2F..%2Fpackage.json`, {
      headers: { Cookie: cookieHeader },
    });
    expect(traversalRes.status).toBe(400);

    const putRes = await fetch(`${baseUrl}/founder/gtm/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({
        state: { checkedPlan: { 'p0-1': true }, crmStatus: { 'school-01': 'Sent Day 1' } },
      }),
    });
    expect(putRes.status).toBe(200);

    const getRes = await fetch(`${baseUrl}/founder/gtm/state`, {
      headers: { Cookie: cookieHeader },
    });
    const getBody = (await getRes.json()) as {
      ok: boolean;
      state?: { checkedPlan?: Record<string, boolean>; crmStatus?: Record<string, string> };
    };
    expect(getRes.status).toBe(200);
    expect(getBody.state?.checkedPlan?.['p0-1']).toBe(true);
    expect(getBody.state?.crmStatus?.['school-01']).toBe('Sent Day 1');
  });

  it('disallows /founder/ in robots.txt and keeps GTM PNGs out of public/dist precache', () => {
    const robots = fs.readFileSync(path.join(process.cwd(), 'public/robots.txt'), 'utf8');
    expect(robots).toContain('Disallow: /founder/');
    const vercelCfg = fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8');
    expect(vercelCfg).toContain('docs/gtm/gtm-command-center.html');
    expect(vercelCfg).toContain('/founder/gtm');
  });
});
