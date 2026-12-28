import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { merchRouter, resetMerchCheckoutStateForTesting } from '../server/routers/merchRouter.ts';
import { resetRateLimitsForTesting } from '../server/rateLimiter.ts';
import { deriveUserSessionSid, issueSessionToken } from '../server/securityUtils.ts';
import { computeMerchShippingUsd, MERCH_CATALOG_PRODUCTS } from '../src/data/merchCatalog.ts';

function buildVerifiedMerchAuthHeaders(): Record<string, string> {
  const userId = 'usr_merch_test_coach01';
  const token = issueSessionToken(userId, deriveUserSessionSid(userId), 'verified');
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

const ROOT = process.cwd();

async function withMerchServer<T>(
  run: (baseUrl: string) => Promise<T>
): Promise<T> {
  const app = express();
  app.use(express.json());
  app.use(merchRouter);

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral test port');
    }
    return await run(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

describe('White-Label Merch Fulfillment & USPTO Class 25 Lockup', () => {
  const savedEnv = { ...process.env };
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitsForTesting();
    resetMerchCheckoutStateForTesting();
    delete process.env.PRINTFUL_API_KEY;
    delete process.env.PRINTFUL_STORE_ID;
    delete process.env.PRINTFUL_VARIANT_MAP_JSON;
    delete process.env.PRINTFUL_AUTO_CONFIRM;
    delete process.env.APLIIQ_API_KEY;
    delete process.env.APLIIQ_API_URL;
    delete process.env.RESEND_API_KEY;
    delete process.env.MERCH_OPS_EMAIL;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.STRIPE_MERCH_WEBHOOK_SECRET;
    delete process.env.STRIPE_AUTOMATIC_TAX;
    delete process.env.SHOPIFY_STOREFRONT_DOMAIN;
    delete process.env.SHOPIFY_STOREFRONT_URL;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    process.env = { ...savedEnv };
    vi.restoreAllMocks();
  });

  it('enforces M · MeetReady composite wordmark lockup on all headwear SKUs', () => {
    const headwear = MERCH_CATALOG_PRODUCTS.filter((p) => p.category === 'HEADWEAR');
    expect(headwear.map((p) => p.sku)).toEqual(['MR-CAP-03', 'MR-VIS-04']);
    for (const item of headwear) {
      expect(item.requiresWordmarkLockup).toBe(true);
    }

    const clearanceDoc = fs.readFileSync(
      path.join(ROOT, 'docs/specs/trademark-class25-clearance-brief.md'),
      'utf8'
    );
    expect(clearanceDoc).toContain('Melin');
    expect(clearanceDoc).toContain('Alohat, LLC');
    expect(clearanceDoc).toContain('TravisMathew');
    expect(clearanceDoc).toContain('M · MeetReady');
    expect(clearanceDoc).toContain('27.03.05');
  });

  it('ships photorealistic studio WebP photography on disk for every SKU with zero SVG garment illustrations', () => {
    const storeSource = fs.readFileSync(
      path.join(ROOT, 'src/components/MerchStorePage.tsx'),
      'utf8'
    );
    expect(storeSource).not.toContain('MerchProductIllustration');
    expect(storeSource).toContain('merch-stripe-checkout-btn');
    expect(storeSource).toContain('merch-lightbox-modal');

    for (const product of MERCH_CATALOG_PRODUCTS) {
      expect(product.imageSrc.startsWith('/media/merch/')).toBe(true);
      const absPrimary = path.join(ROOT, 'public', product.imageSrc.replace(/^\//, ''));
      expect(fs.existsSync(absPrimary)).toBe(true);
      expect(fs.statSync(absPrimary).size).toBeGreaterThan(10_000);
      if (product.secondaryImageSrc) {
        const absSecondary = path.join(ROOT, 'public', product.secondaryImageSrc.replace(/^\//, ''));
        expect(fs.existsSync(absSecondary)).toBe(true);
        expect(fs.statSync(absSecondary).size).toBeGreaterThan(10_000);
      }
    }
    expect(computeMerchShippingUsd(34)).toBe(8);
    expect(computeMerchShippingUsd(125)).toBe(0);
  });

  it('reports configured provider status on GET /api/merch/status', async () => {
    await withMerchServer(async (baseUrl) => {
      const resp1 = await realFetch(`${baseUrl}/api/merch/status`);
      expect(resp1.status).toBe(200);
      const body1 = (await resp1.json()) as Record<string, unknown>;
      expect(body1).toEqual({
        ok: true,
        printfulConfigured: false,
        apliiqConfigured: false,
        resendConfigured: false,
        stripeCheckoutConfigured: false,
        stripeWebhookConfigured: false,
        shopifyStorefrontUrl: null,
        storeMode: 'ORDER_REQUEST',
        freeShippingThresholdUsd: 125,
        flatShippingUsd: 8,
        whiteLabelGuarantee: true,
      });

      process.env.PRINTFUL_API_KEY = 'pf-test-key';
      process.env.APLIIQ_API_KEY = 'aq-test-key';
      process.env.APLIIQ_API_URL = 'https://partners.apliiq.example/v1/orders';
      process.env.STRIPE_SECRET_KEY = 'sk_test_merch_123';
      process.env.STRIPE_MERCH_WEBHOOK_SECRET = 'whsec_test_merch_123';

      const resp2 = await realFetch(`${baseUrl}/api/merch/status`);
      const body2 = (await resp2.json()) as Record<string, unknown>;
      expect(body2.printfulConfigured).toBe(true);
      expect(body2.apliiqConfigured).toBe(true);
      expect(body2.stripeCheckoutConfigured).toBe(true);
      expect(body2.stripeWebhookConfigured).toBe(true);
      expect(body2.storeMode).toBe('STRIPE_CHECKOUT');
      expect(body2.whiteLabelGuarantee).toBe(true);
    });
  });

  it('creates native Stripe Checkout sessions with server-authoritative totals and free shipping >= $125', async () => {
    await withMerchServer(async (baseUrl) => {
      // Unconfigured returns 503 cleanly
      const resp503 = await realFetch(`${baseUrl}/api/merch/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 1 }],
        }),
      });
      expect(resp503.status).toBe(503);

      // Shopify Storefront fallback when Shopify configured without Stripe
      process.env.SHOPIFY_STOREFRONT_DOMAIN = 'shop.meetready.app';
      const respShopify = await realFetch(`${baseUrl}/api/merch/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 1 }],
        }),
      });
      expect(respShopify.status).toBe(200);
      const shopifyBody = (await respShopify.json()) as { mode?: string; checkoutUrl?: string; totalUsd?: number };
      expect(shopifyBody.mode).toBe('SHOPIFY_STOREFRONT');
      expect(shopifyBody.checkoutUrl).toBe('https://shop.meetready.app');
      expect(shopifyBody.totalUsd).toBe(42); // $34 + $8 flat shipping

      // Native Stripe Checkout with >= $125 free shipping
      process.env.STRIPE_SECRET_KEY = 'sk_test_merch_live';
      const stripeForms: URLSearchParams[] = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === 'https://api.stripe.com/v1/checkout/sessions') {
          stripeForms.push(new URLSearchParams(String(init?.body || '')));
          return new Response(
            JSON.stringify({ id: 'cs_test_merch_999', url: 'https://checkout.stripe.com/pay/cs_test_merch_999' }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }) as typeof fetch;

      const respStripe = await realFetch(`${baseUrl}/api/merch/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            { sku: 'MR-QZ-02', color: 'Infield Pine', size: 'L', quantity: 2 }, // $136 >= $125 -> free shipping
          ],
          customerEmail: 'coach@trackclub.org',
          teamName: 'Oakridge High Track',
        }),
      });
      expect(respStripe.status).toBe(200);
      const stripeJson = (await respStripe.json()) as {
        mode?: string;
        sessionId?: string;
        checkoutUrl?: string;
        subtotalUsd?: number;
        shippingUsd?: number;
        totalUsd?: number;
      };
      expect(stripeJson.mode).toBe('STRIPE_CHECKOUT');
      expect(stripeJson.sessionId).toBe('cs_test_merch_999');
      expect(stripeJson.subtotalUsd).toBe(136);
      expect(stripeJson.shippingUsd).toBe(0);
      expect(stripeJson.totalUsd).toBe(136);

      const sentForm = stripeForms[0];
      expect(sentForm.get('mode')).toBe('payment');
      expect(sentForm.get('managed_payments[enabled]')).toBe('false');
      expect(sentForm.get('shipping_address_collection[allowed_countries][0]')).toBe('US');
      expect(sentForm.get('line_items[0][price_data][unit_amount]')).toBe('6800');
      expect(sentForm.get('line_items[0][quantity]')).toBe('2');
      expect(sentForm.get('shipping_options[0][shipping_rate_data][fixed_amount][amount]')).toBe('0');
      expect(sentForm.get('metadata[kind]')).toBe('MERCH_ORDER');
      expect(sentForm.get('metadata[team_name]')).toBe('Oakridge High Track');
    });
  });

  it('verifies Stripe merch webhooks and auto-confirms Printful white-label orders idempotently', async () => {
    const whSecret = 'whsec_test_merch_secret_42';
    process.env.STRIPE_MERCH_WEBHOOK_SECRET = whSecret;
    process.env.PRINTFUL_API_KEY = 'pf-paid-token';
    process.env.PRINTFUL_VARIANT_MAP_JSON = JSON.stringify({ 'MR-TEE-01|L': 51109 });
    process.env.APLIIQ_API_KEY = 'aq-paid-token';
    process.env.APLIIQ_API_URL = 'https://partners.apliiq.example/orders';

    const dispatchUrls: string[] = [];

    await withMerchServer(async (baseUrl) => {
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        dispatchUrls.push(url);
        if (url.startsWith('https://api.printful.com/orders')) {
          return new Response(JSON.stringify({ result: { id: 909100 } }), { status: 200 });
        }
        return new Response(JSON.stringify({ id: 'AQ-PAID-7' }), { status: 200 });
      }) as typeof fetch;

      const badResp = await realFetch(`${baseUrl}/api/merch/stripe/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Stripe-Signature': 't=1700000000,v1=' + '0'.repeat(64),
        },
        body: JSON.stringify({ id: 'evt_bad', type: 'checkout.session.completed' }),
      });
      expect(badResp.status).toBe(400);

      const eventPayload = JSON.stringify({
        id: 'evt_merch_paid_1',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_live_merch_paid_1',
            payment_status: 'paid',
            amount_total: 10200,
            client_reference_id: 'MR-ORD-20261209-AABBCC',
            customer_details: { name: 'Coach Lin', email: 'lin@school.edu' },
            shipping_details: {
              name: 'Coach Lin',
              address: {
                line1: '500 Stadium Way',
                city: 'Berkeley',
                state: 'CA',
                postal_code: '94720',
                country: 'US',
              },
            },
            metadata: {
              kind: 'MERCH_ORDER',
              order_ref: 'MR-ORD-20261209-AABBCC',
              items_json: JSON.stringify([
                { sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 1 },
                { sku: 'MR-QZ-02', color: 'Infield Pine', size: 'L', quantity: 1 },
              ]),
            },
          },
        },
      });
      const ts = Math.floor(Date.now() / 1000);
      const sig = crypto
        .createHmac('sha256', whSecret)
        .update(`${ts}.${eventPayload}`)
        .digest('hex');

      const okResp1 = await realFetch(`${baseUrl}/api/merch/stripe/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Stripe-Signature': `t=${ts},v1=${sig}`,
        },
        body: eventPayload,
      });
      expect(okResp1.status).toBe(200);
      const body1 = (await okResp1.json()) as {
        ok: boolean;
        fulfilled: boolean;
        orderRef: string;
        routing: Array<{ channel: string; externalOrderId?: string }>;
      };
      expect(body1.ok).toBe(true);
      expect(body1.fulfilled).toBe(true);
      expect(body1.orderRef).toBe('MR-ORD-20261209-AABBCC');
      expect(dispatchUrls).toEqual([
        'https://api.printful.com/orders?confirm=true',
        'https://partners.apliiq.example/orders',
      ]);

      // Replay must be idempotent (no duplicate Printful/Apliiq API charges)
      const okResp2 = await realFetch(`${baseUrl}/api/merch/stripe/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Stripe-Signature': `t=${ts},v1=${sig}`,
        },
        body: eventPayload,
      });
      expect(okResp2.status).toBe(200);
      expect(dispatchUrls.length).toBe(2);
    });
  });

  it('sends sync_variant_id (not variant_id) and MERCH_OPS_EMAIL packing_slip email for Printful sync: mappings', async () => {
    const whSecret = 'whsec_test_printful_sync_88';
    const prevOps = process.env.MERCH_OPS_EMAIL;
    process.env.STRIPE_MERCH_WEBHOOK_SECRET = whSecret;
    process.env.PRINTFUL_API_KEY = 'pf-sync-token';
    process.env.MERCH_OPS_EMAIL = 'hello@meetready.app';
    process.env.PRINTFUL_VARIANT_MAP_JSON = JSON.stringify({
      'MR-TEE-01|Track Asphalt|M': 'sync:5123456789',
    });

    let capturedBody: {
      items?: Array<{ sync_variant_id?: number; variant_id?: number }>;
      packing_slip?: { email?: string };
    } | null = null;

    try {
      await withMerchServer(async (baseUrl) => {
        globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
          if (String(input).startsWith('https://api.printful.com/orders')) {
            capturedBody = JSON.parse(String(init?.body || '{}'));
            return new Response(JSON.stringify({ result: { id: 909555 } }), { status: 200 });
          }
          return new Response(JSON.stringify({}), { status: 404 });
        }) as typeof fetch;

        const payload = JSON.stringify({
          id: 'evt_merch_sync_1',
          type: 'checkout.session.completed',
          data: {
            object: {
              id: 'cs_live_merch_sync_1',
              payment_status: 'paid',
              amount_total: 4200,
              client_reference_id: 'MR-ORD-20261227-SYNC01',
              customer_details: { name: 'Coach Rivera', email: 'rivera@school.edu' },
              shipping_details: {
                name: 'Coach Rivera',
                address: {
                  line1: '100 Track Lane',
                  city: 'San Jose',
                  state: 'CA',
                  postal_code: '95125',
                  country: 'US',
                },
              },
              metadata: {
                kind: 'MERCH_ORDER',
                order_ref: 'MR-ORD-20261227-SYNC01',
                items_json: JSON.stringify([
                  { sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'M', quantity: 1 },
                ]),
              },
            },
          },
        });
        const ts = Math.floor(Date.now() / 1000);
        const sig = crypto.createHmac('sha256', whSecret).update(`${ts}.${payload}`).digest('hex');

        const resp = await realFetch(`${baseUrl}/api/merch/stripe/webhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${ts},v1=${sig}` },
          body: payload,
        });
        expect(resp.status).toBe(200);
        const json = (await resp.json()) as {
          ok: boolean;
          fulfilled: boolean;
          routing: Array<{ channel: string; status: string; externalOrderId?: string }>;
        };
        expect(json.ok).toBe(true);
        expect(json.fulfilled).toBe(true);
        expect(json.routing[0]).toMatchObject({
          channel: 'PRINTFUL',
          status: 'SUBMITTED_API',
          externalOrderId: '909555',
        });
      });

      expect(capturedBody).not.toBeNull();
      expect(capturedBody!.items?.[0]?.sync_variant_id).toBe(5123456789);
      expect(capturedBody!.items?.[0]?.variant_id).toBeUndefined();
      expect(capturedBody!.packing_slip?.email).toBe('hello@meetready.app');
    } finally {
      if (prevOps === undefined) delete process.env.MERCH_OPS_EMAIL;
      else process.env.MERCH_OPS_EMAIL = prevOps;
    }
  });

  it('rejects unauthenticated requests, empty items, unknown SKUs, and incomplete shipping fields on POST /api/merch/orders', async () => {
    await withMerchServer(async (baseUrl) => {
      const unauthResp = await realFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [], recipient: {} }),
      });
      expect(unauthResp.status).toBe(401);

      const authHeaders = buildVerifiedMerchAuthHeaders();
      const badItems = await realFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ items: [], recipient: {} }),
      });
      expect(badItems.status).toBe(400);

      const badSku = await realFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          items: [{ sku: 'MR-DOES-NOT-EXIST', color: 'Black', size: 'L', quantity: 1 }],
          recipient: {
            name: 'Coach Rivera',
            email: 'coach@school.edu',
            address1: '100 Track Way',
            city: 'Austin',
            stateCode: 'TX',
            zip: '78701',
          },
        }),
      });
      expect(badSku.status).toBe(400);

      const badRecipient = await realFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          items: [{ sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 2 }],
          recipient: { name: 'A', email: 'not-an-email', address1: '12', city: 'A', stateCode: 'T', zip: '1' },
        }),
      });
      expect(badRecipient.status).toBe(400);
    });
  });

  it('computes server totals, generates white-label CSV batch, and routes multi-channel kits', async () => {
    await withMerchServer(async (baseUrl) => {
      const resp = await realFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: buildVerifiedMerchAuthHeaders(),
        body: JSON.stringify({
          items: [
            { sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 2 },
            { sku: 'MR-QZ-02', color: 'Infield Pine', size: 'M', quantity: 1 },
            { sku: 'MR-BNR-05', color: 'Track Asphalt / Mondo Clay', size: '10ft × 3ft', quantity: 1 },
          ],
          recipient: {
            name: 'Elliot Brooks',
            email: 'coach@lincolnhigh.edu',
            teamName: 'Lincoln High T&F',
            address1: '400 Stadium Blvd',
            city: 'Eugene',
            stateCode: 'OR',
            zip: '97401',
          },
        }),
      });

      expect(resp.status).toBe(201);
      const body = (await resp.json()) as {
        ok: boolean;
        orderRef: string;
        estimatedTotalUsd: number;
        routing: Array<{ channel: string; status: string; itemCount: number }>;
        apliiqBatchCsv: string;
        emailDispatched: boolean;
      };

      expect(body.ok).toBe(true);
      expect(body.orderRef).toMatch(/^MR-ORD-\d{8}-[0-9A-F]{6}$/);
      // MR-TEE-01 ($34 * 2 = 68) + MR-QZ-02 ($68 * 1 = 68) + MR-BNR-05 ($95 * 1 = 95) = 231
      expect(body.estimatedTotalUsd).toBe(231);
      expect(body.routing).toEqual([
        { channel: 'PRINTFUL', status: 'QUEUED_CSV_BATCH', itemCount: 2 },
        { channel: 'APLIIQ', status: 'QUEUED_CSV_BATCH', itemCount: 1 },
        { channel: 'LOCAL_PRINT_OPS', status: 'QUEUED_CSV_BATCH', itemCount: 1 },
      ]);
      expect(body.apliiqBatchCsv).toContain(
        'OrderRef,FulfillmentChannel,SKU,ProductName,Color,Size,Quantity,UnitPriceUSD,LineTotalUSD,PrivateLabelSpec'
      );
      expect(body.apliiqBatchCsv).toContain('MR-QZ-02');
      expect(body.apliiqBatchCsv).toContain('Apliiq Brands private-label woven neck label');
      expect(body.emailDispatched).toBe(false);
    });
  });

  it('dispatches white-label packing_slip to Printful and private-label JSON to Apliiq when configured', async () => {
    process.env.PRINTFUL_API_KEY = 'pf-live-token';
    process.env.PRINTFUL_STORE_ID = '987654';
    process.env.PRINTFUL_VARIANT_MAP_JSON = JSON.stringify({ 'MR-CAP-03|One Size': 44102 });
    process.env.APLIIQ_API_KEY = 'aq-live-token';
    process.env.APLIIQ_API_URL = 'https://partners.apliiq.example/orders';

    const capturedCalls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];

    await withMerchServer(async (baseUrl) => {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const rawHeaders = (init?.headers || {}) as Record<string, string>;
        const parsedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        capturedCalls.push({ url, headers: rawHeaders, body: parsedBody });

        if (url.startsWith('https://api.printful.com/orders')) {
          return new Response(JSON.stringify({ result: { id: 778899 } }), { status: 200 });
        }
        return new Response(JSON.stringify({ id: 'AQ-4455' }), { status: 200 });
      }) as typeof fetch;

      const resp = await realFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: buildVerifiedMerchAuthHeaders(),
        body: JSON.stringify({
          items: [
            { sku: 'MR-CAP-03', color: 'Track Asphalt', size: 'One Size', quantity: 2 },
            { sku: 'MR-QZ-02', color: 'Infield Pine', size: 'L', quantity: 1 },
          ],
          recipient: {
            name: 'Coach Davis',
            email: 'davis@westside.org',
            address1: '1200 Fieldhouse Ln',
            city: 'Palo Alto',
            stateCode: 'CA',
            zip: '94301',
          },
        }),
      });

      expect(resp.status).toBe(201);
      const body = (await resp.json()) as {
        printfulDraftId?: string;
        apliiqOrderId?: string;
        routing: Array<{ channel: string; status: string; externalOrderId?: string }>;
      };

      expect(body.printfulDraftId).toBe('778899');
      expect(body.apliiqOrderId).toBe('AQ-4455');
      expect(body.routing).toEqual([
        { channel: 'PRINTFUL', status: 'SUBMITTED_API', externalOrderId: '778899', itemCount: 2 },
        { channel: 'APLIIQ', status: 'SUBMITTED_API', externalOrderId: 'AQ-4455', itemCount: 1 },
      ]);

      const pfCall = capturedCalls.find((c) => c.url === 'https://api.printful.com/orders');
      expect(pfCall?.headers['X-PF-Store-Id']).toBe('987654');
      expect(pfCall?.body.packing_slip).toMatchObject({
        store_name: 'MeetReady',
        email: 'merch@meetready.app',
      });

      const aqCall = capturedCalls.find((c) => c.url === 'https://partners.apliiq.example/orders');
      expect(aqCall?.body.whiteLabel).toBe(true);
      expect(aqCall?.body.brandLabel).toBe('MeetReady Private-Label Woven Neck Tag');
    });
  });
});

describe('Option A Unified Editorial Shell, Light Mode Polarity & Universal Sun/Moon Toggle', () => {
  const staticPages = [
    'public/for-athletic-directors.html',
    'public/legal/procurement.html',
    'public/legal/privacy.html',
    'public/legal/terms.html',
    'public/legal/subprocessors.html',
    'public/legal/support.html',
    'public/docs/index.html',
    'public/docs/coach.html',
  ];

  it.each(staticPages)('%s uses unified 3-link top bar, 5-link footer, and circular Sun/Moon toggle', (relPath) => {
    const html = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    expect(html).not.toContain('data-theme-choice');
    const expectedBtnId = relPath.startsWith('public/docs/') ? 'id="themeBtn"' : 'id="legalThemeBtn"';
    expect(html).toContain(expectedBtnId);
    expect(html).toContain('class="icon-sun"');
    expect(html).toContain('class="icon-moon"');
    expect(html).toContain('Schools &amp; ADs');
    expect(html).toContain('Individual Athletes');
    expect(html).toContain('href="/docs/"');
    expect(html).toContain('href="/brand"');
    expect(html).toContain('href="/merch"');
    expect(html).toContain('Trust &amp; Safety');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });

  it('includes sunlit morning hero on /for-athletic-directors Light Mode and persistent 3 tabs in /docs/', () => {
    const adHtml = fs.readFileSync(path.join(ROOT, 'public/for-athletic-directors.html'), 'utf8');
    expect(adHtml).toContain('/media/p2/ad-daylight-scene-1920.webp');
    expect(adHtml).toContain('layer-scene-light');
    expect(adHtml).toContain('layer-scene-dark');
    expect(adHtml).toContain('Trust &amp; PO Pack (NDPA · HECVAT · PDF)');

    for (const docFile of ['public/docs/index.html', 'public/docs/coach.html']) {
      const docHtml = fs.readFileSync(path.join(ROOT, docFile), 'utf8');
      expect(docHtml).toContain('Coach Guide');
      expect(docHtml).toContain('Physiology &amp; API');
      expect(docHtml).toContain('Schools &amp; ADs');
    }
  });

  it('enforces true Stadium Chalk Light cover and soft Pine band in public/legal/ad-story.css', () => {
    const adCss = fs.readFileSync(path.join(ROOT, 'public/legal/ad-story.css'), 'utf8');
    const legalCss = fs.readFileSync(path.join(ROOT, 'public/legal/legal.css'), 'utf8');

    expect(adCss).toContain('.ad-theme-icon-btn');
    expect(legalCss).toContain('.legal-theme-icon-btn');
    expect(adCss).toContain('background: #f6f3ec;');
    expect(adCss).toContain('background: #0f1110;');
    expect(adCss).toContain('background: #e9f0ec;');
    expect(adCss).toContain('background: #183828;');
    expect(adCss).not.toContain('.ad-theme-switch');
    expect(legalCss).not.toContain('.legal-theme-switch');
  });
});
