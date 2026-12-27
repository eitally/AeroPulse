import http from 'node:http';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { merchRouter } from '../server/routers/merchRouter.ts';
import { createStripeCheckoutSession } from '../server/teamBillingService.ts';
import { createTeamForCoach } from '../server/teamService.ts';

const realFetch = globalThis.fetch;
const origStripeKey = process.env.STRIPE_SECRET_KEY;
const origManagedPayments = process.env.STRIPE_MANAGED_PAYMENTS;

afterEach(() => {
  globalThis.fetch = realFetch;
  if (origStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
  else process.env.STRIPE_SECRET_KEY = origStripeKey;
  if (origManagedPayments === undefined) delete process.env.STRIPE_MANAGED_PAYMENTS;
  else process.env.STRIPE_MANAGED_PAYMENTS = origManagedPayments;
});

async function withMerchApp(fn: (baseUrl: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use(merchRouter);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  try {
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('Stripe Managed Payments Compatibility', () => {
  it('sends managed_payments[enabled]=false on /api/merch/checkout and retries cleanly if unsupported', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_managed_compat';
    const capturedBodies: URLSearchParams[] = [];
    let attempt = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.stripe.com/v1/checkout/sessions') {
        attempt += 1;
        capturedBodies.push(new URLSearchParams(String(init?.body || '')));
        if (attempt === 1) {
          return new Response(
            JSON.stringify({ error: { message: 'Received unknown parameter: managed_payments' } }),
            { status: 400 }
          );
        }
        return new Response(
          JSON.stringify({ id: 'cs_test_merch_retry_ok', url: 'https://checkout.stripe.com/c/pay/cs_test_merch_retry_ok' }),
          { status: 200 }
        );
      }
      return realFetch(input, init);
    }) as typeof fetch;

    await withMerchApp(async (baseUrl) => {
      const resp = await realFetch(`${baseUrl}/api/merch/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'M', quantity: 1 }],
          customerEmail: 'coach@meetready.app',
        }),
      });
      expect(resp.status).toBe(200);
      const body = (await resp.json()) as { ok?: boolean; sessionId?: string };
      expect(body.ok).toBe(true);
      expect(body.sessionId).toBe('cs_test_merch_retry_ok');
    });

    expect(capturedBodies).toHaveLength(2);
    expect(capturedBodies[0].get('managed_payments[enabled]')).toBe('false');
    expect(capturedBodies[0].get('shipping_address_collection[allowed_countries][0]')).toBe('US');
    expect(capturedBodies[1].has('managed_payments[enabled]')).toBe(false);
    expect(capturedBodies[1].get('shipping_address_collection[allowed_countries][0]')).toBe('US');
  });

  it('sends managed_payments[enabled]=false on team subscription checkout and retries cleanly if unsupported', async () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_managed_team';
    delete process.env.STRIPE_MANAGED_PAYMENTS;

    const callerSid = `coach_mp_${Date.now()}`;
    const created = await createTeamForCoach({
      callerSid,
      originUrl: 'https://meetready.app',
      name: 'Managed Payments Test HS',
      orgType: 'HIGH_SCHOOL',
      coachDisplayName: 'Coach Test',
    });
    const teamId = created.brand.teamId;

    const capturedBodies: URLSearchParams[] = [];
    let attempt = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://api.stripe.com/v1/checkout/sessions') {
        attempt += 1;
        capturedBodies.push(new URLSearchParams(String(init?.body || '')));
        if (attempt === 1) {
          return new Response(
            JSON.stringify({ error: { message: 'Received unknown parameter: managed_payments' } }),
            { status: 400 }
          );
        }
        return new Response(
          JSON.stringify({ id: 'cs_test_team_retry_ok', url: 'https://checkout.stripe.com/c/pay/cs_test_team_retry_ok' }),
          { status: 200 }
        );
      }
      return realFetch(input, init);
    }) as typeof fetch;

    const res = await createStripeCheckoutSession({
      teamId,
      callerSid,
      planCode: 'HS_250',
      originUrl: 'https://meetready.app',
      billingContactEmail: 'ad@school.edu',
    });

    expect(res.ok).toBe(true);
    expect(res.sessionId).toBe('cs_test_team_retry_ok');
    expect(capturedBodies).toHaveLength(2);
    expect(capturedBodies[0].get('mode')).toBe('subscription');
    expect(capturedBodies[0].get('managed_payments[enabled]')).toBe('false');
    expect(capturedBodies[1].has('managed_payments[enabled]')).toBe(false);
  });
});
