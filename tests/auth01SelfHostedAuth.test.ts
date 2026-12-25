import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';
import http from 'http';
import express from 'express';
import { apiRouter } from '../server/apiRouter.ts';
import {
  findOrCreateUser,
  getUserById,
  getUserByEmail,
  getUserByProvider,
  linkProviderToUser,
  unlinkProviderFromUser,
  createMagicLinkToken,
  verifyMagicLinkToken,
  sendMagicLinkEmail,
  issuePasskeyChallengeToken,
  verifyPasskeyChallengeToken,
} from '../server/authService.ts';
import {
  SESSION_COOKIE_NAME,
  deriveStravaSessionSid,
  deriveUserSessionSid,
  issueSessionToken,
} from '../server/securityUtils.ts';
import { loadTenantVaultAsync, saveTenantVaultAsync } from '../server/tokenVault.ts';

describe('AUTH-01 · Self-Hosted Zero-Cost Auth Engine', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use(apiRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (typeof addr === 'object' && addr) {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      if (server) server.close(() => resolve());
      else resolve();
    });
  });

  describe('1. User Identity & Account Linking (authService)', () => {
    const runId = Math.random().toString(36).slice(2, 7);
    const primaryEmail = `marathoner_${runId}@thresh.local`;
    const googleSub = `google_sub_${runId}`;
    const passkeyCredId = `passkey_cred_${runId}`;

    it('creates a fresh THRESH user account from Google OAuth identity', async () => {
      const user = await findOrCreateUser('google', googleSub, {
        email: primaryEmail,
        name: 'Elena Rostova',
        picture: 'https://example.com/elena.jpg',
      });

      expect(user.id).toMatch(/^usr_[a-f0-9]{16}$/);
      expect(user.email).toBe(primaryEmail);
      expect(user.name).toBe('Elena Rostova');
      expect(user.authProviders).toHaveLength(1);
      expect(user.authProviders[0].provider).toBe('google');
      expect(user.authProviders[0].providerId).toBe(googleSub);

      // Verify retrieval by ID, email, and provider
      const byId = await getUserById(user.id);
      expect(byId?.id).toBe(user.id);

      const byEmail = await getUserByEmail(primaryEmail);
      expect(byEmail?.id).toBe(user.id);

      const byProvider = await getUserByProvider('google', googleSub);
      expect(byProvider?.id).toBe(user.id);
    });

    it('links a secondary verified provider (magic_link) when email matches, and blocks unverified passkey auto-merge', async () => {
      // Unverified passkey registration must NEVER auto-merge into an existing user by email
      const unverifiedPasskeyUser = await findOrCreateUser('passkey', `unverified_${passkeyCredId}`, {
        email: primaryEmail,
        name: 'Elena Rostova',
      });
      expect(unverifiedPasskeyUser.email).toBe('');
      expect(unverifiedPasskeyUser.emailVerified).toBe(false);

      // Verified provider (magic_link) DOES link to the existing verified Google user
      const user = await findOrCreateUser('magic_link', primaryEmail, {
        email: primaryEmail,
        emailVerified: true,
        name: 'Elena Rostova',
      });

      expect(user.email).toBe(primaryEmail);
      expect(user.authProviders).toHaveLength(2);
      expect(user.authProviders.some((p) => p.provider === 'google')).toBe(true);
      expect(user.authProviders.some((p) => p.provider === 'magic_link')).toBe(true);
    });

    it('prevents unlinking when only one provider remains, and allows when multiple exist', async () => {
      const user = await getUserByEmail(primaryEmail);
      expect(user).not.toBeNull();
      if (!user) return;

      // Currently has 2 providers (google, magic_link); unlinking one should succeed
      const unlinkRes = await unlinkProviderFromUser(user.id, 'magic_link');
      expect(unlinkRes.ok).toBe(true);

      const updated = await getUserById(user.id);
      expect(updated?.authProviders).toHaveLength(1);

      // Unlinking the last provider must be blocked
      const lastUnlink = await unlinkProviderFromUser(user.id, 'google');
      expect(lastUnlink.ok).toBe(false);
      expect(lastUnlink.error).toContain('Cannot remove your last remaining login method');
    });
  });

  describe('2. Passwordless Email Magic Links (100% Free)', () => {
    it('generates a cryptographically random single-use token and consumes it on verification', async () => {
      const email = 'xc_coach@school.edu';
      const { token, expiresAt } = await createMagicLinkToken(email);

      expect(token).toHaveLength(64);
      expect(expiresAt).toBeGreaterThan(Date.now());

      // First verification succeeds
      const verifiedEmail = await verifyMagicLinkToken(token);
      expect(verifiedEmail).toBe(email);

      // Second verification fails (single-use consumed)
      const secondVerify = await verifyMagicLinkToken(token);
      expect(secondVerify).toBeNull();
    });

    it('provides devMode fallback preview URL when RESEND_API_KEY is not configured', async () => {
      const result = await sendMagicLinkEmail('athlete@thresh.local', 'http://localhost:3000/api/auth/magic-link/verify?token=abc');
      expect(result.sent).toBe(true);
      expect(result.devMode).toBe(true);
      expect(result.previewUrl).toContain('/api/auth/magic-link/verify?token=abc');
    });
  });

  describe('3. Passkey (WebAuthn) Challenge Signing', () => {
    it('issues an HMAC-signed challenge token with TTL and verifies validity', () => {
      const challengeToken = issuePasskeyChallengeToken({
        challenge: 'random_challenge_bytes_123',
        purpose: 'register',
        userId: 'usr_mock_123',
      });

      const claims = verifyPasskeyChallengeToken(challengeToken);
      expect(claims).not.toBeNull();
      expect(claims?.challenge).toBe('random_challenge_bytes_123');
      expect(claims?.purpose).toBe('register');
      expect(claims?.userId).toBe('usr_mock_123');

      // Tampered token fails
      const tampered = challengeToken.replace(/^[^.]+\./, 'tampered.');
      expect(verifyPasskeyChallengeToken(tampered)).toBeNull();
    });
  });

  describe('4. HTTP Auth Endpoints Integration', () => {
    it('GET /api/auth/me returns authenticated: false when no cookie is present', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.authenticated).toBe(false);
      expect(data.user).toBeNull();
    });

    it('GET /api/auth/google/url returns dev mock details when GOOGLE_CLIENT_ID is not set', async () => {
      const res = await fetch(`${baseUrl}/api/auth/google/url`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.devMode).toBe(true);
      expect(data.devMockUrl).toBeDefined();
    });

    it('POST /api/auth/magic-link/send dispatches link and allows verify round-trip', async () => {
      const sendRes = await fetch(`${baseUrl}/api/auth/magic-link/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'sprinter@thresh.run' }),
      });

      expect(sendRes.status).toBe(200);
      const sendData = await sendRes.json();
      expect(sendData.ok).toBe(true);
      expect(sendData.devMode).toBe(true);
      expect(sendData.previewUrl).toBeDefined();

      // Extract token from previewUrl
      const url = new URL(sendData.previewUrl);
      const token = url.searchParams.get('token');
      expect(token).toBeTruthy();

      // Step 1: GET /verify renders HTML confirm page WITHOUT consuming token or minting session
      const previewRes = await fetch(`${baseUrl}/api/auth/magic-link/verify?token=${token}`, {
        redirect: 'manual',
      });
      expect(previewRes.status).toBe(200);
      expect(previewRes.headers.get('set-cookie')).toBeNull();
      const previewHtml = await previewRes.text();
      expect(previewHtml).toContain('Complete Sign-In to MeetReady');

      // Step 2: POST /verify atomically consumes token and issues session cookie
      const verifyRes = await fetch(`${baseUrl}/api/auth/magic-link/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        redirect: 'manual',
      });

      expect([302, 303, 307]).toContain(verifyRes.status);
      const setCookie = verifyRes.headers.get('set-cookie');
      expect(setCookie).toContain(SESSION_COOKIE_NAME);

      // Replay must fail (token already consumed)
      const replayRes = await fetch(`${baseUrl}/api/auth/magic-link/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        redirect: 'manual',
      });
      expect(replayRes.headers.get('location')).toContain('expired_or_invalid_magic_token');

      // Verify session via /api/auth/me
      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: setCookie! },
      });
      const meData = await meRes.json();
      expect(meData.authenticated).toBe(true);
      expect(meData.user?.email).toBe('sprinter@thresh.run');
      expect(meData.user?.authProviders[0].provider).toBe('magic_link');
    });

    it('POST /api/auth/passkey/register-options and register-verify creates account with real ES256 WebAuthn', async () => {
      const passkeyEmail = `touchid_${Math.random().toString(36).slice(2, 7)}@thresh.run`;
      const credIdBuf = crypto.randomBytes(16);
      const uniqueCredId = credIdBuf.toString('base64url');
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
        namedCurve: 'P-256',
      });
      const jwk = publicKey.export({ format: 'jwk' });
      const xBuf = Buffer.from(jwk.x!, 'base64url');
      const yBuf = Buffer.from(jwk.y!, 'base64url');
      const rpIdHash = crypto.createHash('sha256').update('127.0.0.1').digest();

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
        Buffer.from([0x45]), // UP + UV + AT
        regSignCount,
        Buffer.alloc(16, 0), // aaguid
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

      const optRes = await fetch(`${baseUrl}/api/auth/passkey/register-options`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: passkeyEmail, name: 'Biometric Runner' }),
      });

      expect(optRes.status).toBe(200);
      const optData = await optRes.json();
      expect(optData.challengeToken).toBeDefined();
      expect(optData.options?.challenge).toBeDefined();

      const regClientDataJson = Buffer.from(
        JSON.stringify({
          type: 'webauthn.create',
          challenge: optData.options.challenge,
          origin: baseUrl,
        })
      ).toString('base64url');

      // Simulate browser WebAuthn credential creation response
      const verifyRes = await fetch(`${baseUrl}/api/auth/passkey/register-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken: optData.challengeToken,
          email: passkeyEmail,
          name: 'Biometric Runner',
          credential: {
            id: uniqueCredId,
            rawId: uniqueCredId,
            response: {
              clientDataJSON: regClientDataJson,
              attestationObject,
            },
          },
        }),
      });

      expect(verifyRes.status).toBe(200);
      const verifyData = await verifyRes.json();
      expect(verifyData.ok).toBe(true);
      expect(verifyData.user?.passkeys).toHaveLength(1);
      expect(verifyData.user?.passkeys[0].id).toBe(uniqueCredId);

      // Now authenticate via real ES256 WebAuthn assertion
      const authOptRes = await fetch(`${baseUrl}/api/auth/passkey/auth-options`, {
        method: 'POST',
      });
      const authOptData = await authOptRes.json();
      const assertClientDataJson = Buffer.from(
        JSON.stringify({
          type: 'webauthn.get',
          challenge: authOptData.options.challenge,
          origin: baseUrl,
        })
      ).toString('base64url');
      const assertSignCount = Buffer.alloc(4);
      assertSignCount.writeUInt32BE(2, 0);
      const assertAuthData = Buffer.concat([rpIdHash, Buffer.from([0x05]), assertSignCount]);
      const clientHash = crypto
        .createHash('sha256')
        .update(Buffer.from(assertClientDataJson, 'base64url'))
        .digest();
      const assertSig = crypto
        .sign('sha256', Buffer.concat([assertAuthData, clientHash]), privateKey)
        .toString('base64url');

      const authVerifyRes = await fetch(`${baseUrl}/api/auth/passkey/auth-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken: authOptData.challengeToken,
          credential: {
            id: uniqueCredId,
            rawId: uniqueCredId,
            response: {
              clientDataJSON: assertClientDataJson,
              authenticatorData: assertAuthData.toString('base64url'),
              signature: assertSig,
            },
          },
        }),
      });

      expect(authVerifyRes.status).toBe(200);
      const authVerifyData = await authVerifyRes.json();
      expect(authVerifyData.ok).toBe(true);
      // Unauthenticated passkey signup must NOT persist or index unverified email from req.body
      expect(authVerifyData.user?.email).toBe('');
      expect(authVerifyData.user?.emailVerified).toBe(false);
      expect(authVerifyData.user?.passkeys?.[0]?.id).toBe(uniqueCredId);
    });

    it('POST /api/auth/mock-login enables instantaneous test authentication', async () => {
      const res = await fetch(`${baseUrl}/api/auth/mock-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'trail_runner@thresh.run', name: 'Marcus Vance' }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.ok).toBe(true);
      expect(data.user?.email).toBe('trail_runner@thresh.run');
      expect(data.user?.name).toBe('Marcus Vance');
    });

    it('upgrades a legacy Strava-only session to a unified account when linking Email Magic Link', async () => {
      const uniqueNum = Math.floor(100000 + Math.random() * 899999);
      const stravaAthleteId = String(uniqueNum);
      const legacySid = deriveStravaSessionSid(stravaAthleteId);
      const upgradeEmail = `strava_upgrade_${uniqueNum}@meetready.local`;

      // Seed legacy Strava-only vault tokens (Strava + Intervals.icu) and cloud athlete state
      await saveTenantVaultAsync(`session_${legacySid.slice(0, 24)}`, {
        stravaAccessToken: 'strava_access_legacy',
        stravaRefreshToken: 'strava_refresh_legacy',
        stravaExpiresAt: Math.floor(Date.now() / 1000) + 3600,
        stravaAthleteId,
        stravaAthleteName: 'Jordan Miles',
        intervalsAccessToken: 'intervals_oauth_legacy',
        intervalsAthleteId: 'i99999',
      });
      await saveTenantVaultAsync(`athlete_state_strava_${stravaAthleteId}`, {
        state: {
          version: 1,
          updatedAt: new Date().toISOString(),
          profile: { name: 'Jordan Miles', thresholdPace: '6:30' },
          shoes: [{ id: 'shoe-1', name: 'Pegasus' }],
        },
      });

      const legacyCookieToken = issueSessionToken(
        `strava:${stravaAthleteId}`,
        legacySid,
        'verified'
      );

      const { token: magicToken } = await createMagicLinkToken(upgradeEmail);
      const verifyRes = await fetch(`${baseUrl}/api/auth/magic-link/verify`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${SESSION_COOKIE_NAME}=${legacyCookieToken}`,
        },
        body: JSON.stringify({ token: magicToken }),
      });

      expect([302, 303, 307]).toContain(verifyRes.status);

      // Unified user now exists and has BOTH magic_link + strava linked
      const upgradedUser = await getUserByEmail(upgradeEmail);
      expect(upgradedUser).not.toBeNull();
      expect(upgradedUser!.id).toMatch(/^usr_/);
      expect(upgradedUser!.authProviders.some((p) => p.provider === 'magic_link')).toBe(true);
      expect(
        upgradedUser!.authProviders.some(
          (p) => p.provider === 'strava' && p.providerId === stravaAthleteId
        )
      ).toBe(true);

      const resolvedByStrava = await getUserByProvider('strava', stravaAthleteId);
      expect(resolvedByStrava?.id).toBe(upgradedUser!.id);

      // Both Strava and Intervals.icu tokens migrated to the unified account scope
      const unifiedScopeKey = deriveUserSessionSid(upgradedUser!.id).slice(0, 24);
      const migratedTokens = await loadTenantVaultAsync<Record<string, unknown> | null>(
        `session_${unifiedScopeKey}`,
        null
      );
      expect(migratedTokens?.stravaAccessToken).toBe('strava_access_legacy');
      expect(migratedTokens?.intervalsAccessToken).toBe('intervals_oauth_legacy');

      // Cloud athlete state migrated into athlete_state_user_<usrId>
      const migratedState = await loadTenantVaultAsync<{
        state?: { profile?: { name?: string }; shoes?: unknown[] };
      } | null>(`athlete_state_user_${upgradedUser!.id}`, null);
      expect(migratedState?.state?.profile?.name).toBe('Jordan Miles');
      expect(migratedState?.state?.shoes).toHaveLength(1);
    });
  });
});
