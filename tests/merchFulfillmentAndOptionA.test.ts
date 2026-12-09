import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { merchRouter } from '../server/routers/merchRouter.ts';
import { resetRateLimitsForTesting } from '../server/rateLimiter.ts';
import { MERCH_CATALOG_PRODUCTS } from '../src/data/merchCatalog.ts';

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
    delete process.env.PRINTFUL_API_KEY;
    delete process.env.PRINTFUL_STORE_ID;
    delete process.env.PRINTFUL_VARIANT_MAP_JSON;
    delete process.env.PRINTFUL_AUTO_CONFIRM;
    delete process.env.APLIIQ_API_KEY;
    delete process.env.APLIIQ_API_URL;
    delete process.env.RESEND_API_KEY;
    delete process.env.MERCH_OPS_EMAIL;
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
        whiteLabelGuarantee: true,
      });

      process.env.PRINTFUL_API_KEY = 'pf-test-key';
      process.env.APLIIQ_API_KEY = 'aq-test-key';
      process.env.APLIIQ_API_URL = 'https://partners.apliiq.example/v1/orders';

      const resp2 = await realFetch(`${baseUrl}/api/merch/status`);
      const body2 = (await resp2.json()) as Record<string, unknown>;
      expect(body2.printfulConfigured).toBe(true);
      expect(body2.apliiqConfigured).toBe(true);
      expect(body2.whiteLabelGuarantee).toBe(true);
    });
  });

  it('rejects empty items, unknown SKUs, and incomplete shipping fields on POST /api/merch/orders', async () => {
    await withMerchServer(async (baseUrl) => {
      const badItems = await realFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [], recipient: {} }),
      });
      expect(badItems.status).toBe(400);

      const badSku = await realFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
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
