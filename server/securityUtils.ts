import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import net from 'net';
import type { NextFunction, Request, Response } from 'express';
import { isSafePublicHttpsUrl } from '../src/utils/liveTimingUrl.ts';

const SESSION_SECRET_FILE = '/tmp/thresh-session-secret.key';
export const SESSION_COOKIE_NAME = 'thresh_session';
export const LEGACY_SESSION_COOKIE_NAME = 'aeropulse_session';
export const OAUTH_STATE_COOKIE_NAME = 'thresh_oauth_state';
const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 365 days (sliding across deploys)
const OAUTH_STATE_TTL_MS = 15 * 60 * 1000; // 15 minutes

export type SessionAuthLevel = 'verified' | 'anon';

export interface VerifiedSessionClaims {
  sid: string;
  sub: string;
  exp: number;
  authLevel?: SessionAuthLevel;
}

export function isProductionDeployment(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
}

export function timingSafeStringEqual(a?: string | null, b?: string | null): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function isAnonSessionSubject(subject?: string | null): boolean {
  const sub = String(subject || '').trim();
  return (
    !sub ||
    sub.startsWith('anon_') ||
    sub === 'thresh-athlete' ||
    sub === 'thresh-supporter'
  );
}

export function isCanonicalAuthenticatedClaims(claims?: VerifiedSessionClaims | null): boolean {
  if (!claims || !claims.sub || !claims.sid) return false;
  if (claims.authLevel === 'anon') return false;
  if (isAnonSessionSubject(claims.sub)) return false;
  return true;
}

export interface OAuthStateClaims {
  nonce: string;
  sid?: string;
  flow?: 'popup' | 'redirect';
  mode?: string;
  origin?: string;
  joinCode?: string;
  slug?: string;
  inviteToken?: string;
  userId?: string;
  codeVerifier?: string;
  codeChallenge?: string;
  exp: number;
}

let cachedEnvSecret: { raw: string; derived: string } | null = null;
let cachedDevSecret: string | null = null;
let warnedSessionSecretFallbackSource: string | null = null;

export type SessionSecretSourceName =
  | 'SESSION_SECRET'
  | 'TOKEN_VAULT_KEY'
  | 'OAUTH_ENCRYPTION_KEY'
  | 'STRAVA_CLIENT_SECRET'
  | 'CRON_SECRET'
  | 'LOCAL_FALLBACK'
  | 'MISSING';

function resolveSessionSecretCandidate(): {
  source: SessionSecretSourceName;
  secret: string;
  isDedicated: boolean;
} {
  const dedicated = (process.env.SESSION_SECRET || '').trim();
  if (dedicated.length >= 16) {
    return { source: 'SESSION_SECRET', secret: dedicated, isDedicated: true };
  }
  const fallbacks: Array<
    readonly [
      Exclude<SessionSecretSourceName, 'SESSION_SECRET' | 'LOCAL_FALLBACK' | 'MISSING'>,
      string | undefined,
    ]
  > = [
    ['TOKEN_VAULT_KEY', process.env.TOKEN_VAULT_KEY],
    ['OAUTH_ENCRYPTION_KEY', process.env.OAUTH_ENCRYPTION_KEY],
    ['STRAVA_CLIENT_SECRET', process.env.STRAVA_CLIENT_SECRET],
    ['CRON_SECRET', process.env.CRON_SECRET],
  ];
  for (const [name, raw] of fallbacks) {
    const trimmed = (raw || '').trim();
    if (trimmed.length >= 16) {
      return { source: name, secret: trimmed, isDedicated: false };
    }
  }
  return {
    source: isProductionDeployment() && !process.env.VITEST ? 'MISSING' : 'LOCAL_FALLBACK',
    secret: '',
    isDedicated: false,
  };
}

export function getSessionSecretSourceStatus(): {
  source: SessionSecretSourceName;
  isDedicated: boolean;
} {
  const { source, isDedicated } = resolveSessionSecretCandidate();
  return { source, isDedicated };
}

export function resetSessionSecretWarningForTesting(): void {
  warnedSessionSecretFallbackSource = null;
  cachedEnvSecret = null;
}

function getSessionSecret(): string {
  const candidate = resolveSessionSecretCandidate();
  if (candidate.secret.length >= 16) {
    if (
      !candidate.isDedicated &&
      isProductionDeployment() &&
      warnedSessionSecretFallbackSource !== candidate.source
    ) {
      warnedSessionSecretFallbackSource = candidate.source;
      console.error(
        JSON.stringify({
          level: 'CRITICAL',
          scope: 'MeetReady Security',
          code: 'SESSION_SECRET_FALLBACK',
          fallbackEnvVar: candidate.source,
          message:
            'Dedicated SESSION_SECRET is not set in production; falling back to secondary secret. Configure a dedicated SESSION_SECRET in Vercel immediately.',
        })
      );
    }
    if (cachedEnvSecret && cachedEnvSecret.raw === candidate.secret) {
      return cachedEnvSecret.derived;
    }
    const derived = crypto.createHash('sha256').update(`thresh:${candidate.secret}`).digest('hex');
    cachedEnvSecret = { raw: candidate.secret, derived };
    return derived;
  }
  if (isProductionDeployment() && !process.env.VITEST) {
    throw new Error(
      '[MeetReady Security] SESSION_SECRET or TOKEN_VAULT_KEY must be configured in production.'
    );
  }
  if (cachedDevSecret) return cachedDevSecret;
  try {
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const existing = fs.readFileSync(SESSION_SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) {
        cachedDevSecret = existing;
        return cachedDevSecret;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
    cachedDevSecret = generated;
    return cachedDevSecret;
  } catch {
    cachedDevSecret = crypto.randomBytes(32).toString('hex');
    return cachedDevSecret;
  }
}

export function getPasskeyChallengeSecret(): Buffer {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update('thresh-passkey-challenge-v2')
    .digest();
}

export function isSafeHttpsUrl(rawUrl?: unknown): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  return isSafePublicHttpsUrl(rawUrl);
}

/**
 * Derives a deterministic, non-reversible 32-char hex session ID from a verified Strava Athlete ID.
 * Guarantees that signing in with Strava on any device (laptop, phone, PWA) restores the exact same
 * MeetReady server vault and team memberships without requiring a secondary email OTP login.
 */
export function deriveStravaSessionSid(stravaAthleteId: string | number): string {
  const cleanId = String(stravaAthleteId || '').trim().replace(/[^0-9a-zA-Z_-]/g, '');
  if (!cleanId) {
    return crypto.randomBytes(16).toString('hex');
  }
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`thresh_strava_sid_v1:${cleanId}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Derives a deterministic, non-reversible 32-char hex session ID from a verified MeetReady User ID (usr_...).
 * Guarantees that signing in via Google, Magic Link, or Passkey restores the exact same
 * MeetReady server vault and team memberships across browsers, devices, and PWAs.
 */
export function deriveUserSessionSid(userId: string): string {
  const cleanId = String(userId || '').trim().replace(/[^0-9a-zA-Z_-]/g, '');
  if (!cleanId) {
    return crypto.randomBytes(16).toString('hex');
  }
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`thresh_user_sid_v1:${cleanId}`)
    .digest('hex')
    .slice(0, 32);
}

export function appendSetCookieHeader(res: Response, cookieValue: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieValue]);
    return;
  }
  if (Array.isArray(existing)) {
    const cookieName = cookieValue.split('=')[0]?.trim();
    const filtered = cookieName
      ? existing.filter((c) => !String(c).startsWith(`${cookieName}=`))
      : existing;
    res.setHeader('Set-Cookie', [...filtered.map(String), cookieValue]);
    return;
  }
  const prevStr = String(existing);
  const cookieName = cookieValue.split('=')[0]?.trim();
  if (cookieName && prevStr.startsWith(`${cookieName}=`)) {
    res.setHeader('Set-Cookie', [cookieValue]);
  } else {
    res.setHeader('Set-Cookie', [prevStr, cookieValue]);
  }
}

export function issueOAuthStateToken(
  input: Omit<OAuthStateClaims, 'exp' | 'nonce'> & { nonce?: string }
): { stateToken: string; nonce: string } {
  const nonce =
    input.nonce && /^[a-f0-9_-]{12,64}$/i.test(input.nonce)
      ? input.nonce
      : crypto.randomBytes(16).toString('hex');
  const claims: OAuthStateClaims = {
    nonce,
    sid: input.sid,
    flow: input.flow || 'redirect',
    mode: input.mode,
    origin: input.origin,
    joinCode: input.joinCode,
    slug: input.slug,
    inviteToken: input.inviteToken,
    userId: input.userId,
    codeVerifier: input.codeVerifier,
    codeChallenge: input.codeChallenge,
    exp: Date.now() + OAUTH_STATE_TTL_MS,
  };
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`oauth_state:${payload}`)
    .digest('base64url');
  return { stateToken: `${payload}.${sig}`, nonce };
}

/**
 * Generates an RFC 7636 PKCE code_verifier and code_challenge (S256).
 */
export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function verifyOAuthStateToken(token?: string | null): OAuthStateClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`oauth_state:${payload}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as OAuthStateClaims;
    if (!decoded.exp || Date.now() > decoded.exp || !decoded.nonce) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function setOAuthStateCookie(req: Request, res: Response, nonce: string): void {
  const isSecure =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';
  const parts = [
    `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(nonce)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(OAUTH_STATE_TTL_MS / 1000)}`,
  ];
  if (isSecure) parts.push('Secure');
  appendSetCookieHeader(res, parts.join('; '));
}

export function getOAuthStateCookieNonce(req?: Request): string | null {
  if (!req) return null;
  const cookies = parseCookies(req.headers.cookie);
  return cookies[OAUTH_STATE_COOKIE_NAME] || null;
}

export function clearOAuthStateCookie(res: Response): void {
  appendSetCookieHeader(
    res,
    `${OAUTH_STATE_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function issueSessionToken(
  subject = 'authenticated',
  existingSid?: string,
  authLevel?: SessionAuthLevel
): string {
  const sid =
    existingSid && /^[a-f0-9]{24,64}$/i.test(existingSid)
      ? existingSid
      : crypto.randomBytes(16).toString('hex');
  const resolvedAuthLevel: SessionAuthLevel =
    authLevel === 'anon' || isAnonSessionSubject(subject)
      ? 'anon'
      : authLevel || 'verified';
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ sid, sub: subject, exp, authLevel: resolvedAuthLevel }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function decodeAndVerifyToken(token?: string | null): VerifiedSessionClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sid?: string;
      sub?: string;
      exp?: number;
      authLevel?: SessionAuthLevel;
    };
    if (!decoded.exp || Date.now() > decoded.exp) return null;
    const sub = String(decoded.sub || 'authenticated');
    const authLevel: SessionAuthLevel =
      decoded.authLevel === 'anon' || isAnonSessionSubject(sub)
        ? 'anon'
        : 'verified';
    // Derive deterministic fallback sid only for legacy pre-sid tokens signed with our secret
    const sid =
      decoded.sid && /^[a-f0-9]{16,64}$/i.test(decoded.sid)
        ? decoded.sid
        : crypto.createHash('sha256').update(`${sub}:${sig}`).digest('hex').slice(0, 32);
    return { sid, sub, exp: decoded.exp, authLevel };
  } catch {
    return null;
  }
}

export function verifySessionToken(token?: string | null): boolean {
  return decodeAndVerifyToken(token) !== null;
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function getVerifiedSessionClaims(req?: Request): VerifiedSessionClaims | null {
  if (!req) return null;
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || cookies[LEGACY_SESSION_COOKIE_NAME];
  if (cookieToken) {
    const verified = decodeAndVerifyToken(cookieToken);
    if (verified) return verified;
  }
  const authHeader = String(req.headers.authorization || '').trim();
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (bearerToken) {
    const verified = decodeAndVerifyToken(bearerToken);
    if (verified) return verified;
  }
  const headerToken = String(req.headers['x-session-token'] || '').trim();
  if (headerToken) {
    const verified = decodeAndVerifyToken(headerToken);
    if (verified) return verified;
  }
  return null;
}

export function setSessionCookie(
  req: Request,
  res: Response,
  subject = 'authenticated',
  explicitSid?: string,
  authLevel?: SessionAuthLevel
): string {
  const existing = getVerifiedSessionClaims(req);
  const targetSid = explicitSid || existing?.sid;
  const existingIsAnon = Boolean(
    existing && (existing.authLevel === 'anon' || isAnonSessionSubject(existing.sub))
  );
  const preserveCanonicalUserSub =
    Boolean(existing && isCanonicalAuthenticatedClaims(existing)) &&
    Boolean(existing?.sub?.startsWith('usr_')) &&
    !subject.startsWith('usr_') &&
    Boolean(targetSid && existing?.sid && targetSid === existing.sid);
  const resolvedSubject = preserveCanonicalUserSub ? existing!.sub : subject;
  let resolvedAuthLevel: SessionAuthLevel;
  if (authLevel === 'anon' || isAnonSessionSubject(resolvedSubject)) {
    resolvedAuthLevel = 'anon';
  } else if (authLevel === 'verified') {
    resolvedAuthLevel = 'verified';
  } else if (preserveCanonicalUserSub) {
    resolvedAuthLevel = 'verified';
  } else if (existingIsAnon) {
    resolvedAuthLevel = 'anon';
  } else {
    resolvedAuthLevel = 'verified';
  }
  const token = issueSessionToken(resolvedSubject, targetSid, resolvedAuthLevel);
  const isSecure =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';
  const maxAgeSecs = Math.floor(SESSION_TTL_MS / 1000);
  const cookieParts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSecs}`,
  ];
  if (isSecure) cookieParts.push('Secure');
  appendSetCookieHeader(res, cookieParts.join('; '));
  return token;
}

export function clearSessionCookie(res: Response): void {
  appendSetCookieHeader(
    res,
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
  appendSetCookieHeader(
    res,
    `${LEGACY_SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
  appendSetCookieHeader(
    res,
    'thresh_user=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'
  );
  clearOAuthStateCookie(res);
}

export function hasValidSessionToken(req?: Request): boolean {
  return getVerifiedSessionClaims(req) !== null;
}

export function hasValidCronAuthorization(req: Request): boolean {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (!cronSecret) {
    // Allow local manual dev trigger only when not running in production / Vercel
    return process.env.NODE_ENV !== 'production' && !process.env.VERCEL;
  }
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const candidate = bearer || String(req.headers['x-cron-secret'] || '').trim();
  if (!candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(cronSecret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Escapes untrusted strings before interpolation into HTML markup to prevent Reflected XSS.
 */
export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Safely serializes a value for embedding inside a <script> tag without allowing </script> breakout.
 */
export function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Validates an origin string (e.g. from req.query.origin) so only clean http/https origins are accepted.
 */
export function resolveSafeOrigin(rawOrigin?: string): string | null {
  if (!rawOrigin || typeof rawOrigin !== 'string') return null;
  try {
    const parsed = new URL(rawOrigin.trim());
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol === 'capacitor:' || parsed.protocol === 'ionic:') {
      if (parsed.hostname.toLowerCase() !== 'localhost' || parsed.port) return null;
      return `${parsed.protocol}//localhost`;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

const TRUSTED_PROD_CORS_ORIGINS = new Set<string>([
  'https://meetready.app',
  'https://www.meetready.app',
  'https://thresh-dev.vercel.app',
  'https://aeropulse-eta.vercel.app',
  'https://thresh.app',
  'https://thresh.fit',
  // Native Capacitor iOS / Android WebView shells (exact localhost origin only)
  'capacitor://localhost',
  'ionic://localhost',
  'https://localhost',
]);

function normalizeVercelHostToOrigin(host?: string): string | null {
  const clean = String(host || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!clean) return null;
  return resolveSafeOrigin(`https://${clean}`);
}

/**
 * Validates whether a request Origin is allowed for cross-origin credentialed requests
 * (explicit allowlisted domains, configured preview host env vars, or local dev servers).
 */
export function resolveTrustedCorsOrigin(rawOrigin?: string): string | null {
  const safeOrigin = resolveSafeOrigin(rawOrigin);
  if (!safeOrigin) return null;
  if (TRUSTED_PROD_CORS_ORIGINS.has(safeOrigin)) {
    return safeOrigin;
  }

  const allowedCandidates = [
    process.env.APP_URL,
    process.env.APP_BASE_URL,
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
  ];
  for (const cand of allowedCandidates) {
    const resolved = resolveSafeOrigin(cand);
    if (resolved && resolved === safeOrigin) {
      return safeOrigin;
    }
  }

  for (const vercelHost of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]) {
    const resolved = normalizeVercelHostToOrigin(vercelHost);
    if (resolved && resolved === safeOrigin) {
      return safeOrigin;
    }
  }

  if (process.env.NODE_ENV !== 'production') {
    try {
      const parsed = new URL(safeOrigin);
      if (
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      ) {
        return safeOrigin;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export const CANONICAL_PROD_ORIGIN = 'https://meetready.app';

/**
 * Resolves the effective request origin for generating invite / callback URLs.
 * In production deployments, explicit origin params and forwarded host headers must
 * match `resolveTrustedCorsOrigin(...)`; otherwise falls back to `APP_URL` / `CANONICAL_PROD_ORIGIN`.
 */
export function resolveTrustedRequestOrigin(req: Request): string {
  const explicitRaw = String(req.body?.origin || req.query?.origin || '').trim();
  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = forwardedProto === 'https' || req.secure ? 'https' : 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .replace(/[^a-zA-Z0-9.:-]/g, '');
  const hostOrigin = host ? `${proto}://${host}` : '';

  if (isProductionDeployment()) {
    if (explicitRaw) {
      const trustedExplicit = resolveTrustedCorsOrigin(explicitRaw);
      if (trustedExplicit) return trustedExplicit;
    }
    if (hostOrigin) {
      const trustedHost = resolveTrustedCorsOrigin(hostOrigin);
      if (trustedHost) return trustedHost;
    }
    for (const envCandidate of [process.env.APP_URL, process.env.APP_BASE_URL]) {
      const resolved = resolveSafeOrigin(envCandidate);
      if (resolved && !resolved.includes('MY_APP_URL')) {
        return resolved;
      }
    }
    return CANONICAL_PROD_ORIGIN;
  }

  const safeExplicit = resolveSafeOrigin(explicitRaw);
  if (safeExplicit) return safeExplicit;
  const safeHost = resolveSafeOrigin(hostOrigin);
  if (safeHost) return safeHost;
  return CANONICAL_PROD_ORIGIN;
}

function isPrivateIpv4Octets(octets: number[]): boolean {
  if (octets.length !== 4 || octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
    return true;
  }
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Cloud metadata / link-local
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateIpv4Octets(ip.split('.').map(Number));
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === '0:0:0:0:0:0:0:0') {
      return true;
    }
    if (
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe8') ||
      ip.startsWith('fe9') ||
      ip.startsWith('fea') ||
      ip.startsWith('feb') ||
      ip.startsWith('ff')
    ) {
      return true;
    }
    // Check IPv4-mapped IPv6 in dotted form (::ffff:169.254.169.254) or hex form (::ffff:a9fe:a9fe)
    const v4MappedDotted = ip.match(/^(?:::ffff:|0:0:0:0:0:ffff:)(\d+\.\d+\.\d+\.\d+)$/i);
    if (v4MappedDotted) {
      return isPrivateIpv4Octets(v4MappedDotted[1].split('.').map(Number));
    }
    const v4MappedHex = ip.match(/^(?:::ffff:|0:0:0:0:0:ffff:)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (v4MappedHex) {
      const hi = parseInt(v4MappedHex[1], 16);
      const lo = parseInt(v4MappedHex[2], 16);
      return isPrivateIpv4Octets([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
    }
    return false;
  }
  return true;
}

/**
 * Validates that a URL is an external public HTTP/HTTPS resource, blocking SSRF against
 * loopback, link-local cloud metadata (169.254.169.254), IPv4-mapped IPv6, and RFC1918 networks.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !hostname ||
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      /^\d+$/.test(hostname) || // Block decimal integer IP encoding (e.g. 2130706433)
      /^0x[0-9a-f]+$/i.test(hostname) // Block hex IP encoding
    ) {
      return false;
    }

    if (net.isIP(hostname) !== 0 || hostname.includes(':')) {
      return !isPrivateOrReservedIp(hostname);
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Performs post-DNS IP verification and manual redirect checking to prevent DNS-rebinding
 * and open-redirect SSRF attacks.
 */
export async function assertSafeExternalFetch(
  rawUrl: string,
  init: RequestInit = {},
  maxRedirects = 2
): Promise<globalThis.Response | null> {
  let currentUrl = rawUrl.trim();
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!isSafeExternalUrl(currentUrl)) return null;
    const parsed = new URL(currentUrl);
    const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
    try {
      const records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
      if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
        return null;
      }
    } catch {
      return null;
    }

    const resp = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
    });

    if ([301, 302, 303, 307, 308].includes(resp.status)) {
      const location = resp.headers.get('location');
      if (!location || hop === maxRedirects) return null;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return resp;
  }
  return null;
}

/**
 * Streams a remote fetch Response body up to `maxBytes` to prevent memory/OOM DoS
 * from hostile or unexpectedly huge remote payloads.
 */
export async function readBoundedResponseText(
  resp: globalThis.Response,
  maxBytes = 512_000
): Promise<string> {
  const safeMax = Math.max(1024, Math.floor(maxBytes));
  const contentLengthHeader = resp.headers?.get?.('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > safeMax * 4) {
      throw new Error(`Remote payload too large (${declared} bytes > limit).`);
    }
  }
  if (!resp.body || typeof resp.body.getReader !== 'function') {
    const text = await resp.text();
    return text.length > safeMax ? text.slice(0, safeMax) : text;
  }
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < safeMax) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = safeMax - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

/**
 * Express middleware that attaches standard security headers and prevents caching of API/auth endpoints.
 */
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(self)');

  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';
  if (isHttps || isProductionDeployment()) {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  }

  const rawPath = (req.path || req.url || '').split('?')[0];
  const isAuthOrConsentHtmlPath =
    /^\/auth\/[^/]+\/callback\/?$/i.test(rawPath) ||
    rawPath === '/api/auth/magic-link/verify' ||
    rawPath === '/api/teams/parent-consent';
  const isPublicTeamApiPath = rawPath.startsWith('/api/teams/public/');
  const strictApiCsp = "default-src 'none'; frame-ancestors 'none'";
  const publicHtmlCsp =
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'";

  if (isAuthOrConsentHtmlPath) {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'"
    );
  } else if (isPublicTeamApiPath) {
    const applyPublicCsp = () => {
      const contentType = String(res.getHeader('content-type') || '').toLowerCase();
      res.setHeader(
        'Content-Security-Policy',
        contentType.includes('text/html') ? publicHtmlCsp : strictApiCsp
      );
    };
    applyPublicCsp();
    if (typeof res.end === 'function') {
      const origEnd = res.end;
      res.end = function (this: Response, ...args: unknown[]) {
        if (!this.headersSent) {
          applyPublicCsp();
        }
        return (origEnd as (...fnArgs: unknown[]) => Response).apply(this, args);
      } as typeof res.end;
    }
  } else if (rawPath.startsWith('/api/')) {
    res.setHeader('Content-Security-Policy', strictApiCsp);
  }

  const allowedOrigin = resolveTrustedCorsOrigin(req.headers.origin as string | undefined);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, x-session-token, x-strava-client-id, x-strava-client-secret, x-strava-refresh-token, x-strava-access-token, x-strava-expires-at, x-strava-sync-window, x-strava-import-gear, x-intervals-api-key, x-intervals-athlete-id, x-intervals-access-token, x-wahoo-access-token, x-polar-access-token, x-coros-access-token, x-garmin-personal-api-key, x-garmin-bearer-token, x-garmin-oauth1-token, x-garmin-oauth1-secret, x-map-tile-api-key, x-map-tile-provider, x-gemini-api-key'
    );
    res.setHeader('Vary', 'Origin');
  }

  const reqPath = req.path || req.url || '';
  if (
    reqPath.startsWith('/api/') ||
    reqPath.startsWith('/auth/') ||
    reqPath.includes('/config') ||
    reqPath.includes('/auth')
  ) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }

  if (req.method === 'OPTIONS' && allowedOrigin) {
    res.status(204).end();
    return;
  }

  next();
}
