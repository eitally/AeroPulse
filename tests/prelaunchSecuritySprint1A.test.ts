import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRouter } from '../server/apiRouter.ts';
import {
  findOrCreateUser,
  getUserByEmail,
  getUserById,
  isUserEmailVerified,
  saveUser,
} from '../server/authService.ts';
import { isAgeGatePending } from '../server/coppaGuard.ts';
import { resetRateLimitsForTesting } from '../server/rateLimiter.ts';
import { createFounderGtmRouter } from '../server/routers/founderGtmRouter.ts';
import { merchRouter, resetMerchCheckoutStateForTesting } from '../server/routers/merchRouter.ts';
import {
  SESSION_COOKIE_NAME,
  deriveUserSessionSid,
  issueSessionToken,
} from '../server/securityUtils.ts';
import {
  bulkCreateAndSendInvites,
  createTeamForCoach,
  listTeamsForUser,
} from '../server/teamService.ts';
import {
  deleteTenantVault,
  markDeletedUserTombstoneAsync,
  setPostgresPoolForTesting,
} from '../server/tokenVault.ts';

function buildEs256PasskeyFixture(origin: string, challenge: string) {
  const credIdBuf = crypto.randomBytes(16);
  const credId = credIdBuf.toString('base64url');
  const { publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const xBuf = Buffer.from(jwk.x!, 'base64url');
  const yBuf = Buffer.from(jwk.y!, 'base64url');
  const rpId = new URL(origin).hostname;
  const rpIdHash = crypto.createHash('sha256').update(rpId).digest();

  const coseEc2Key = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]),
    xBuf,
    Buffer.from([0x22, 0x58, 0x20]),
    yBuf,
  ]);
  const credIdLenBuf = Buffer.alloc(2);
  credIdLenBuf.writeUInt16BE(credIdBuf.length, 0);
  const regSignCount = Buffer.alloc(4);
  regSignCount.writeUInt32BE(1, 0);
  const regAuthData = Buffer.concat([
    rpIdHash,
    Buffer.from([0x45]),
    regSignCount,
    Buffer.alloc(16, 0),
    credIdLenBuf,
    credIdBuf,
    coseEc2Key,
  ]);
  const attestationObject = Buffer.concat([
    Buffer.from([0xa3, 0x63]),
    Buffer.from('fmt'),
    Buffer.from([0x64]),
    Buffer.from('none'),
    Buffer.from([0x67]),
    Buffer.from('attStmt'),
    Buffer.from([0xa0, 0x68]),
    Buffer.from('authData'),
    Buffer.from([0x58, regAuthData.length]),
    regAuthData,
  ]).toString('base64url');

  const regClientDataJSON = Buffer.from(
    JSON.stringify({
      type: 'webauthn.create',
      challenge,
      origin,
    })
  ).toString('base64url');

  return { credId, attestationObject, regClientDataJSON };
}

function extractCookiesFromHeaders(headers: Headers): string {
  const getSetCookieFn = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const rawList =
    typeof getSetCookieFn === 'function'
      ? getSetCookieFn.call(headers)
      : [headers.get('set-cookie') || ''].filter(Boolean);
  return rawList
    .map((entry) => entry.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

describe('Pre-Launch Hardening Sprint 1A: Auth, Passkey, COPPA, Founder GTM & Merch Security', () => {
  let server: http.Server;
  let baseUrl = '';
  const origFetch = globalThis.fetch;
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use(createFounderGtmRouter());
    app.use(merchRouter);
    app.use(apiRouter);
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
    resetRateLimitsForTesting();
    resetMerchCheckoutStateForTesting();
    setPostgresPoolForTesting(null);
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    setPostgresPoolForTesting(null);
    vi.restoreAllMocks();
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);
  });

  describe('1. Pre-Account Hijacking & Invite Takeover Prevention', () => {
    it('blocks unauthenticated passkey registration from persisting unverified email or hijacking pending team invites', async () => {
      const nonce = crypto.randomBytes(4).toString('hex');
      const coachSid = `coach_${nonce}`;
      const victimEmail = `victim.star.${nonce}@varsity.edu`;

      const team = await createTeamForCoach({
        callerSid: coachSid,
        originUrl: 'https://meetready.app',
        name: 'Bayview Track Club',
        orgType: 'HIGH_SCHOOL',
        primarySport: 'Running',
      });
      await bulkCreateAndSendInvites({
        callerSid: coachSid,
        teamId: team.brand.teamId,
        originUrl: 'https://meetready.app',
        rawCsvOrText: `${victimEmail}, Star Sprinter, Varsity Sprints, 10.95 100m`,
        sendEmailsNow: false,
      });

      // Attacker submits victimEmail during unauthenticated passkey registration
      const optRes = await origFetch(`${baseUrl}/api/auth/passkey/register-options`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: victimEmail, name: 'Attacker' }),
      });
      const optData = (await optRes.json()) as {
        challengeToken: string;
        options: { challenge: string };
      };
      const fix = buildEs256PasskeyFixture(baseUrl, optData.options.challenge);

      const regRes = await origFetch(`${baseUrl}/api/auth/passkey/register-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken: optData.challengeToken,
          email: victimEmail,
          name: 'Attacker',
          credential: {
            id: fix.credId,
            rawId: fix.credId,
            response: {
              clientDataJSON: fix.regClientDataJSON,
              attestationObject: fix.attestationObject,
            },
          },
        }),
      });
      expect(regRes.status).toBe(200);
      const regJson = (await regRes.json()) as {
        ok: boolean;
        user: { id: string; email: string; emailVerified?: boolean };
      };
      expect(regJson.user.email).toBe('');
      expect(regJson.user.emailVerified).toBe(false);

      // Email index must NOT point to attacker
      expect(await getUserByEmail(victimEmail)).toBeNull();

      // Attacker must NOT have auto-claimed the victim's team invite
      const attackerSid = deriveUserSessionSid(regJson.user.id);
      const attackerTeams = await listTeamsForUser(attackerSid, 'https://meetready.app');
      expect(attackerTeams).toHaveLength(0);

      // Real victim later signs in via verified Magic Link and claims their team cleanly
      const mlSend = await origFetch(`${baseUrl}/api/auth/magic-link/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: victimEmail }),
      });
      const mlSendJson = (await mlSend.json()) as { previewUrl: string };
      const token = new URL(mlSendJson.previewUrl).searchParams.get('token')!;
      const mlVerify = await origFetch(`${baseUrl}/api/auth/magic-link/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        redirect: 'manual',
      });
      expect(mlVerify.status).toBe(303);

      const victimUser = await getUserByEmail(victimEmail);
      expect(victimUser).not.toBeNull();
      expect(victimUser?.id).not.toBe(regJson.user.id);
      expect(victimUser?.emailVerified).toBe(true);
      const victimTeams = await listTeamsForUser(
        deriveUserSessionSid(victimUser!.id),
        'https://meetready.app'
      );
      expect(victimTeams.map((t) => t.brand.teamId)).toContain(team.brand.teamId);
    });

    it('enforces dual-verified email matching in findOrCreateUser while preserving legacy verified users', async () => {
      const nonce = crypto.randomBytes(4).toString('hex');
      const sharedEmail = `merge.check.${nonce}@meetready.test`;

      // 1. Unverified incoming provider cannot merge into an existing verified account
      const verifiedGoogle = await findOrCreateUser('google', `goog_${nonce}`, {
        email: sharedEmail,
        emailVerified: true,
        name: 'Verified User',
      });
      expect(verifiedGoogle.emailVerified).toBe(true);
      expect(isUserEmailVerified(verifiedGoogle)).toBe(true);

      const unverifiedGoogle = await findOrCreateUser('google', `goog_unv_${nonce}`, {
        email: sharedEmail,
        emailVerified: false,
        name: 'Unverified Attacker',
      });
      expect(unverifiedGoogle.id).not.toBe(verifiedGoogle.id);
      expect(unverifiedGoogle.email).toBe('');
      expect(unverifiedGoogle.emailVerified).toBe(false);

      // 2. Legacy user record without emailVerified boolean on a non-passkey provider is treated as verified
      const legacyEmail = `legacy.${nonce}@meetready.test`;
      const legacyUser = await findOrCreateUser('magic_link', legacyEmail, {
        email: legacyEmail,
        name: 'Legacy Coach',
      });
      delete legacyUser.emailVerified;
      await saveUser(legacyUser);
      expect(isUserEmailVerified(legacyUser)).toBe(true);

      const linkedVerifiedGoogle = await findOrCreateUser('google', `goog_leg_${nonce}`, {
        email: legacyEmail,
        emailVerified: true,
        name: 'Legacy Coach',
      });
      expect(linkedVerifiedGoogle.id).toBe(legacyUser.id);
    });

    it('rejects unverified Google email_verified !== true from linking email or claiming pending team invites', async () => {
      const nonce = crypto.randomBytes(4).toString('hex');
      const unverifiedEmail = `unverified.google.${nonce}@example.com`;
      const coachSid = `coach_g_${nonce}`;

      const team = await createTeamForCoach({
        callerSid: coachSid,
        originUrl: 'https://meetready.app',
        name: 'Hillcrest XC',
        orgType: 'HIGH_SCHOOL',
        primarySport: 'Running',
      });
      await bulkCreateAndSendInvites({
        callerSid: coachSid,
        teamId: team.brand.teamId,
        originUrl: 'https://meetready.app',
        rawCsvOrText: `${unverifiedEmail}, Invited Runner, Varsity, 17:10 5K`,
        sendEmailsNow: false,
      });

      process.env.GOOGLE_CLIENT_ID = 'google-client-unverified-check';
      process.env.GOOGLE_CLIENT_SECRET = 'google-secret-unverified-check';

      const initRes = await origFetch(`${baseUrl}/api/auth/google/url`);
      const initJson = (await initRes.json()) as { url: string };
      const state = new URL(initJson.url).searchParams.get('state')!;
      const oauthCookie = extractCookiesFromHeaders(initRes.headers);

      globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const target = String(input);
        if (target === 'https://oauth2.googleapis.com/token') {
          return new Response(JSON.stringify({ access_token: 'g_acc', id_token: 'g_id' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (target === 'https://www.googleapis.com/oauth2/v3/userinfo') {
          return new Response(
            JSON.stringify({
              sub: `google_unverified_${nonce}`,
              email: unverifiedEmail,
              email_verified: false,
              name: 'Unverified Google Account',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return origFetch(input, init);
      }) as typeof fetch;

      const cbRes = await origFetch(
        `${baseUrl}/api/auth/google/callback?code=fake_code&state=${encodeURIComponent(state)}`,
        {
          redirect: 'manual',
          headers: { Cookie: oauthCookie },
        }
      );
      expect(cbRes.status).toBe(302);
      const sessionCookies = extractCookiesFromHeaders(cbRes.headers);
      const meRes = await origFetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: sessionCookies },
      });
      const meJson = (await meRes.json()) as {
        authenticated: boolean;
        user: { id: string; email: string; emailVerified?: boolean };
      };
      expect(meJson.authenticated).toBe(true);
      expect(meJson.user.email).toBe('');
      expect(meJson.user.emailVerified).toBe(false);
      expect(await getUserByEmail(unverifiedEmail)).toBeNull();

      const teams = await listTeamsForUser(
        deriveUserSessionSid(meJson.user.id),
        'https://meetready.app'
      );
      expect(teams).toHaveLength(0);
    });
  });

  describe('2. COPPA Under-13, Age Gate Pending, Tombstone Refresh & School NAT Rate Limit', () => {
    it('blocks /api/auth/native/refresh with 401 for deleted tombstone or missing accounts', async () => {
      const nonce = crypto.randomBytes(4).toString('hex');
      const user = await findOrCreateUser('magic_link', `refresh.${nonce}@meetready.test`, {
        email: `refresh.${nonce}@meetready.test`,
        emailVerified: true,
        name: 'Refresh Athlete',
      });
      const token = issueSessionToken(user.id, deriveUserSessionSid(user.id), 'verified');

      // Active user succeeds
      const okRes = await origFetch(`${baseUrl}/api/auth/native/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(okRes.status).toBe(200);

      // Tombstoned user is rejected with 401
      await markDeletedUserTombstoneAsync(user.id);
      const tombRes = await origFetch(`${baseUrl}/api/auth/native/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(tombRes.status).toBe(401);

      // Non-existent user (no vault record) is also rejected with 401
      const ghostUserId = `usr_${crypto.randomBytes(8).toString('hex')}`;
      const ghostToken = issueSessionToken(
        ghostUserId,
        deriveUserSessionSid(ghostUserId),
        'verified'
      );
      const ghostRes = await origFetch(`${baseUrl}/api/auth/native/refresh`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${ghostToken}` },
      });
      expect(ghostRes.status).toBe(401);
    });

    it('flags DOB-omitted new users with ageGatePending, clears it on birth-month update, and blocks under-13 DOB on register-verify', async () => {
      const nonce = crypto.randomBytes(4).toString('hex');
      const user = await findOrCreateUser('magic_link', `agegate.${nonce}@meetready.test`, {
        email: `agegate.${nonce}@meetready.test`,
        emailVerified: true,
        name: 'Age Gate Athlete',
      });
      expect(user.ageGatePending).toBe(true);
      expect(isAgeGatePending(user)).toBe(true);

      const cookie = `${SESSION_COOKIE_NAME}=${issueSessionToken(user.id, deriveUserSessionSid(user.id), 'verified')}`;
      const dobRes = await origFetch(`${baseUrl}/api/auth/birth-month`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ birthMonthYear: '2004-06' }),
      });
      expect(dobRes.status).toBe(200);
      const updated = await getUserById(user.id);
      expect(updated?.birthMonthYear).toBe('2004-06');
      expect(updated?.ageGatePending).toBe(false);
      expect(isAgeGatePending(updated)).toBe(false);

      // Reject under-13 DOB directly on POST /api/auth/passkey/register-verify
      const under13Year = new Date().getUTCFullYear() - 10;
      const pkU13Res = await origFetch(`${baseUrl}/api/auth/passkey/register-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          birthMonthYear: `${under13Year}-05`,
          credential: { id: 'dummy' },
          challengeToken: 'dummy',
        }),
      });
      expect(pkU13Res.status).toBe(400);
    });

    it('allows 15+ distinct athletes behind one school NAT IP on magic-link/send while keeping strict 5/10m per-email limit', async () => {
      const schoolIp = '198.51.100.42';
      for (let i = 0; i < 15; i++) {
        const res = await origFetch(`${baseUrl}/api/auth/magic-link/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': schoolIp,
          },
          body: JSON.stringify({ email: `athlete.${i}.${Date.now()}@highschool.edu` }),
        });
        expect(res.status).toBe(200);
      }

      // Per-email limit stays strictly capped at 5 per 10 minutes
      const singleEmail = `spam.target.${Date.now()}@highschool.edu`;
      const statuses: number[] = [];
      for (let i = 0; i < 6; i++) {
        const res = await origFetch(`${baseUrl}/api/auth/magic-link/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': schoolIp,
          },
          body: JSON.stringify({ email: singleEmail }),
        });
        statuses.push(res.status);
      }
      expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
      expect(statuses[5]).toBe(429);
    });
  });

  describe('3. Founder GTM Router Hardening', () => {
    it('strips raw env var names from unauthenticated login HTML and fails closed in production without signing secrets', async () => {
      delete process.env.FOUNDER_GTM_SESSION_SECRET;
      delete process.env.SESSION_SECRET;
      delete process.env.TOKEN_VAULT_KEY;
      delete process.env.OAUTH_ENCRYPTION_KEY;
      delete process.env.FOUNDER_GTM_KEY;
      delete process.env.CRON_SECRET;

      const gateRes = await origFetch(`${baseUrl}/founder/gtm`);
      const gateHtml = await gateRes.text();
      expect(gateRes.status).toBe(401);
      expect(gateHtml).not.toContain('FOUNDER_GTM_KEY');
      expect(gateHtml).not.toContain('CRON_SECRET');
      expect(gateHtml).not.toContain('FOUNDER_GTM_EMAILS');

      // In production with no signing secret, a cookie forged with the dev fallback secret MUST be rejected
      process.env.NODE_ENV = 'production';
      process.env.VERCEL = '1';
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const payload = `v1.${exp}`;
      const forgedSig = crypto
        .createHmac('sha256', 'dev-founder-gtm-fallback-secret')
        .update(`founder-gtm:${payload}`)
        .digest('base64url');
      const forgedCookie = `mr_founder_gtm_session=${payload}.${forgedSig}`;

      const prodRes = await origFetch(`${baseUrl}/founder/gtm`, {
        headers: { Cookie: forgedCookie },
      });
      expect(prodRes.status).toBe(401);
    });

    it('uses FOUNDER_GTM_KEY exclusively when set, allows silent CRON_SECRET fallback only when unset, and enforces distributed non-spoofable rate limits', async () => {
      process.env.FOUNDER_GTM_KEY = 'primary-founder-key-2027';
      process.env.CRON_SECRET = 'separate-cron-secret-2027';

      // CRON_SECRET must NOT unlock when FOUNDER_GTM_KEY is configured
      const cronAttempt = await origFetch(`${baseUrl}/founder/gtm/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'key=separate-cron-secret-2027',
        redirect: 'manual',
      });
      expect(cronAttempt.status).toBe(401);

      // Primary FOUNDER_GTM_KEY unlocks cleanly
      const primaryAttempt = await origFetch(`${baseUrl}/founder/gtm/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'key=primary-founder-key-2027',
        redirect: 'manual',
      });
      expect(primaryAttempt.status).toBe(303);

      // When FOUNDER_GTM_KEY is unset, CRON_SECRET still works as silent fallback
      delete process.env.FOUNDER_GTM_KEY;
      const fallbackAttempt = await origFetch(`${baseUrl}/founder/gtm/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'key=separate-cron-secret-2027',
        redirect: 'manual',
      });
      expect(fallbackAttempt.status).toBe(303);

      // Rotating spoofed leftmost X-Forwarded-For cannot bypass the 10-attempt rate limit
      resetRateLimitsForTesting();
      process.env.FOUNDER_GTM_KEY = 'primary-founder-key-2027';
      let saw429 = false;
      for (let i = 0; i < 12; i++) {
        const res = await origFetch(`${baseUrl}/founder/gtm/unlock`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'x-forwarded-for': `198.51.100.${i}, 203.0.113.99`,
          },
          body: 'key=wrong-attempt-passphrase',
          redirect: 'manual',
        });
        if (res.status === 429) {
          saw429 = true;
          break;
        }
      }
      expect(saw429).toBe(true);
    });
  });

  describe('4. Merch Router Hardening', () => {
    it('enforces durable cross-Lambda idempotency across webhook + checkout/session and strips PII from unauthenticated checkout/session', async () => {
      const whSecret = 'whsec_sprint1a_durable_test';
      process.env.STRIPE_MERCH_WEBHOOK_SECRET = whSecret;
      process.env.STRIPE_SECRET_KEY = 'sk_test_sprint1a_durable';
      process.env.PRINTFUL_API_KEY = 'pf_sprint1a_key';
      process.env.PRINTFUL_VARIANT_MAP_JSON = JSON.stringify({ 'MR-TEE-01|L': 51109 });

      const sessionId = `cs_live_sprint1a_${crypto.randomBytes(4).toString('hex')}`;
      const stripeSessionObj = {
        id: sessionId,
        payment_status: 'paid',
        amount_total: 4200,
        client_reference_id: 'MR-ORD-20261225-S1A001',
        customer_email: 'private.buyer@example.com',
        customer_details: { name: 'Private Buyer', email: 'private.buyer@example.com' },
        shipping_details: {
          name: 'Private Buyer',
          address: {
            line1: '123 Secret St',
            city: 'Palo Alto',
            state: 'CA',
            postal_code: '94301',
            country: 'US',
          },
        },
        metadata: {
          kind: 'MERCH_ORDER',
          order_ref: 'MR-ORD-20261225-S1A001',
          items_json: JSON.stringify([
            { sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 1 },
          ]),
        },
      };

      let printfulDispatchCount = 0;
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('https://api.printful.com/orders')) {
          printfulDispatchCount += 1;
          return new Response(JSON.stringify({ result: { id: 888777 } }), { status: 200 });
        }
        if (url === `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`) {
          return new Response(JSON.stringify(stripeSessionObj), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }) as typeof fetch;

      // 1. Webhook fulfills order once
      const eventPayload = JSON.stringify({
        id: `evt_s1a_${crypto.randomBytes(4).toString('hex')}`,
        type: 'checkout.session.completed',
        data: { object: stripeSessionObj },
      });
      const ts = Math.floor(Date.now() / 1000);
      const sig = crypto
        .createHmac('sha256', whSecret)
        .update(`${ts}.${eventPayload}`)
        .digest('hex');

      const whRes = await origFetch(`${baseUrl}/api/merch/stripe/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Stripe-Signature': `t=${ts},v1=${sig}`,
        },
        body: eventPayload,
      });
      expect(whRes.status).toBe(200);
      expect(printfulDispatchCount).toBe(1);

      // 2. Subsequent browser redirect GET /api/merch/checkout/session does NOT re-dispatch Printful
      //    AND strips customer PII (customerEmail, shippingName, apliiqBatchCsv)
      const sessionRes = await origFetch(
        `${baseUrl}/api/merch/checkout/session?session_id=${encodeURIComponent(sessionId)}`
      );
      expect(sessionRes.status).toBe(200);
      const sessionJson = (await sessionRes.json()) as Record<string, unknown>;
      expect(sessionJson.ok).toBe(true);
      expect(sessionJson.orderRef).toBe('MR-ORD-20261225-S1A001');
      expect(sessionJson.paymentStatus).toBe('paid');
      expect(sessionJson.estimatedTotalUsd).toBe(42);
      expect(sessionJson.customerEmail).toBeUndefined();
      expect(sessionJson.shippingName).toBeUndefined();
      expect(sessionJson.apliiqBatchCsv).toBeUndefined();
      expect(printfulDispatchCount).toBe(1);

      // 3. Even if local vault file is wiped (simulating a second cold Vercel Lambda),
      //    Postgres thresh_stripe_events ON CONFLICT DO NOTHING blocks duplicate dispatch
      const sessionDigest = crypto.createHash('sha256').update(sessionId).digest('hex').slice(0, 32);
      await deleteTenantVault(`merch_stripe_session_${sessionDigest}`);
      const mockPool = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('INSERT INTO thresh_stripe_events')) {
            return { rows: [] }; // Conflict: already claimed by another Lambda
          }
          return { rows: [] };
        }),
      };
      setPostgresPoolForTesting(mockPool as unknown as Parameters<typeof setPostgresPoolForTesting>[0]);

      const crossLambdaRes = await origFetch(
        `${baseUrl}/api/merch/checkout/session?session_id=${encodeURIComponent(sessionId)}`
      );
      expect(crossLambdaRes.status).toBe(200);
      expect(printfulDispatchCount).toBe(1);
    });

    it('requires canonical auth on POST /api/merch/orders and rejects Host/X-Forwarded-Host poisoning on POST /api/merch/checkout', async () => {
      // Unauthenticated POST /api/merch/orders -> 401
      const unauthRes = await origFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 1 }],
          recipient: {
            name: 'Coach Spam',
            email: 'spam@example.com',
            address1: '100 Track Way',
            city: 'Austin',
            stateCode: 'TX',
            zip: '78701',
          },
        }),
      });
      expect(unauthRes.status).toBe(401);

      // Anonymous session token -> 401
      const anonToken = issueSessionToken('anon_guest_12345', undefined, 'anon');
      const anonRes = await origFetch(`${baseUrl}/api/merch/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${anonToken}`,
        },
        body: JSON.stringify({
          items: [{ sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 1 }],
          recipient: {
            name: 'Guest',
            email: 'guest@example.com',
            address1: '100 Track Way',
            city: 'Austin',
            stateCode: 'TX',
            zip: '78701',
          },
        }),
      });
      expect(anonRes.status).toBe(401);

      // Host / X-Forwarded-Host poisoning on POST /api/merch/checkout
      process.env.STRIPE_SECRET_KEY = 'sk_test_origin_poison';
      delete process.env.PUBLIC_APP_URL;
      delete process.env.APP_URL;
      delete process.env.APP_BASE_URL;

      const sentForms: URLSearchParams[] = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === 'https://api.stripe.com/v1/checkout/sessions') {
          sentForms.push(new URLSearchParams(String(init?.body || '')));
          return new Response(
            JSON.stringify({ id: 'cs_test_safe_origin', url: 'https://checkout.stripe.com/pay/cs_test_safe_origin' }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }) as typeof fetch;

      const poisonedRes = await origFetch(`${baseUrl}/api/merch/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-host': 'evil.phishing-attacker.com',
          'x-forwarded-proto': 'https',
        },
        body: JSON.stringify({
          items: [{ sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 1 }],
        }),
      });
      expect(poisonedRes.status).toBe(200);
      expect(sentForms[0].get('success_url')).toBe(
        'https://meetready.app/merch?checkout=success&session_id={CHECKOUT_SESSION_ID}'
      );
      expect(sentForms[0].get('cancel_url')).toBe('https://meetready.app/merch?checkout=cancelled');

      // Explicitly configured APP_URL is honored over request headers
      process.env.APP_URL = 'https://staging.meetready.app/some-path';
      const envRes = await origFetch(`${baseUrl}/api/merch/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-host': 'evil.phishing-attacker.com',
          'x-forwarded-proto': 'https',
        },
        body: JSON.stringify({
          items: [{ sku: 'MR-TEE-01', color: 'Track Asphalt', size: 'L', quantity: 1 }],
        }),
      });
      expect(envRes.status).toBe(200);
      expect(sentForms[1].get('success_url')).toBe(
        'https://staging.meetready.app/merch?checkout=success&session_id={CHECKOUT_SESSION_ID}'
      );
    });
  });
});
