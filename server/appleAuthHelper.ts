import crypto from 'crypto';

/**
 * Sign in with Apple cryptographic utilities (Node 22 native crypto — zero external JWT deps).
 * - Generates ES256 `client_secret` JWT signed with APPLE_PRIVATE_KEY (.p8).
 * - Verifies Apple `id_token` RS256 signatures against Apple's JWKS (`https://appleid.apple.com/auth/keys`).
 */

export interface VerifiedAppleIdentity {
  sub: string;
  email?: string;
  emailVerified?: boolean;
  isPrivateEmail?: boolean;
}

interface AppleJwk {
  kty: string;
  kid: string;
  use?: string;
  alg?: string;
  n: string;
  e: string;
}

let cachedAppleJwks: { keys: AppleJwk[]; fetchedAt: number } | null = null;
const JWKS_TTL_MS = 6 * 60 * 60 * 1000;

let testAppleTokenVerifierOverride:
  | ((idToken: string, expectedAudiences: string[]) => Promise<VerifiedAppleIdentity | null>)
  | null = null;

export function setAppleIdTokenVerifierForTest(
  fn: ((idToken: string, expectedAudiences: string[]) => Promise<VerifiedAppleIdentity | null>) | null
): void {
  testAppleTokenVerifierOverride = fn;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecodeToBuffer(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

export function isAppleSignInConfigured(): boolean {
  return Boolean(
    process.env.APPLE_CLIENT_ID?.trim() &&
      process.env.APPLE_TEAM_ID?.trim() &&
      process.env.APPLE_KEY_ID?.trim() &&
      process.env.APPLE_PRIVATE_KEY?.trim()
  );
}

/**
 * Generates an Apple Sign-In ES256 client_secret JWT (valid 5 minutes).
 */
export function buildAppleClientSecretJwt(params: {
  clientId: string;
  teamId: string;
  keyId: string;
  privateKeyPem: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(
    JSON.stringify({
      alg: 'ES256',
      kid: params.keyId,
      typ: 'JWT',
    })
  );
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: params.teamId,
      iat: nowSec,
      exp: nowSec + 300,
      aud: 'https://appleid.apple.com',
      sub: params.clientId,
    })
  );
  const signingInput = `${header}.${payload}`;
  const normalizedPem = params.privateKeyPem.replace(/\\n/g, '\n');
  const signer = crypto.createSign('SHA256');
  signer.update(signingInput);
  signer.end();
  const sig = signer.sign({
    key: normalizedPem,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

async function fetchAppleJwks(): Promise<AppleJwk[]> {
  if (cachedAppleJwks && Date.now() - cachedAppleJwks.fetchedAt < JWKS_TTL_MS) {
    return cachedAppleJwks.keys;
  }
  const resp = await fetch('https://appleid.apple.com/auth/keys');
  if (!resp.ok) {
    throw new Error(`Failed loading Apple JWKS (${resp.status}).`);
  }
  const json = (await resp.json()) as { keys?: AppleJwk[] };
  const keys = Array.isArray(json.keys) ? json.keys : [];
  if (keys.length > 0) {
    cachedAppleJwks = { keys, fetchedAt: Date.now() };
  }
  return keys;
}

/**
 * Verifies an Apple `id_token` JWT (signature via Apple JWKS RS256, `iss`, `aud`, and `exp`).
 */
export async function verifyAppleIdTokenAsync(
  idToken: string,
  expectedAudiences: string[]
): Promise<VerifiedAppleIdentity | null> {
  if (testAppleTokenVerifierOverride) {
    return testAppleTokenVerifierOverride(idToken, expectedAudiences);
  }
  const parts = String(idToken || '').trim().split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlDecodeToBuffer(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(base64UrlDecodeToBuffer(parts[1]).toString('utf8')) as {
      iss?: string;
      aud?: string;
      exp?: number;
      sub?: string;
      email?: string;
      email_verified?: boolean | string;
      is_private_email?: boolean | string;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.iss !== 'https://appleid.apple.com') return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp < nowSec - 60) return null;
    if (expectedAudiences.length > 0 && (!payload.aud || !expectedAudiences.includes(payload.aud))) {
      return null;
    }

    const keys = await fetchAppleJwks();
    const matchingKey = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
    if (!matchingKey) return null;

    const publicKey = crypto.createPublicKey({
      key: {
        kty: 'RSA',
        n: matchingKey.n,
        e: matchingKey.e,
      },
      format: 'jwk',
    });

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigBuf = base64UrlDecodeToBuffer(parts[2]);
    if (!verifier.verify(publicKey, sigBuf)) {
      return null;
    }

    return {
      sub: payload.sub,
      email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : undefined,
      emailVerified: payload.email_verified === true || payload.email_verified === 'true',
      isPrivateEmail: payload.is_private_email === true || payload.is_private_email === 'true',
    };
  } catch {
    return null;
  }
}
