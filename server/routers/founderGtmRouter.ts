import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type Router } from 'express';
import { getUserById } from '../authService.ts';
import {
  checkDistributedRateLimitAsync,
  getClientRateLimitIp,
} from '../rateLimiter.ts';
import {
  appendSetCookieHeader,
  escapeHtml,
  getVerifiedSessionClaims,
  isCanonicalAuthenticatedClaims,
  isProductionDeployment,
  parseCookies,
  timingSafeStringEqual,
} from '../securityUtils.ts';
import { loadTenantVaultAsync, saveTenantVaultAsync } from '../tokenVault.ts';

const FOUNDER_COOKIE_NAME = 'mr_founder_gtm_session';
const FOUNDER_STATE_VAULT_KEY = 'founder_gtm_state_v1';
const FOUNDER_SESSION_TTL_SECS = 60 * 60 * 24 * 30; // 30 days
const MAX_STATE_BYTES = 256 * 1024;
const SAFE_ASSET_RE = /^[a-z0-9._-]+\.png$/i;

function getSigningSecret(): string | null {
  const configured = (
    process.env.FOUNDER_GTM_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.TOKEN_VAULT_KEY ||
    process.env.OAUTH_ENCRYPTION_KEY ||
    process.env.FOUNDER_GTM_KEY ||
    process.env.CRON_SECRET ||
    ''
  ).trim();
  if (configured) return configured;
  if (isProductionDeployment()) {
    return null;
  }
  return 'dev-founder-gtm-fallback-secret';
}

function getConfiguredFounderKeys(): string[] {
  const dedicated = (process.env.FOUNDER_GTM_KEY || '').trim();
  if (dedicated.length >= 8) {
    return [dedicated];
  }
  // Silent fallback only when dedicated key is not yet configured
  const cronFallback = (process.env.CRON_SECRET || '').trim();
  if (cronFallback.length >= 8) {
    return [cronFallback];
  }
  return [];
}

function getConfiguredFounderEmails(): string[] {
  return String(process.env.FOUNDER_GTM_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@'));
}

function signFounderCookieValue(expUnixSecs: number): string | null {
  const secret = getSigningSecret();
  if (!secret) return null;
  const payload = `v1.${expUnixSecs}`;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`founder-gtm:${payload}`)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyFounderCookieValue(rawValue: string | undefined): boolean {
  if (!rawValue) return false;
  const parts = rawValue.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) return false;
  const expected = signFounderCookieValue(exp);
  if (!expected) return false;
  return timingSafeStringEqual(rawValue, expected);
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || proto === 'https';
}

function setPrivateNoIndexHeaders(res: Response, cacheControl = 'no-store, private'): void {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('Cache-Control', cacheControl);
}

function resolveGtmDirectory(): string | null {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'docs', 'gtm'),
    path.resolve(__dirname, '..', '..', 'docs', 'gtm'),
    path.resolve(__dirname, '..', 'docs', 'gtm'),
    '/var/task/docs/gtm',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'gtm-command-center.html'))) {
      return dir;
    }
  }
  return null;
}

async function isAuthorizedFounderRequest(req: Request): Promise<boolean> {
  const cookies = parseCookies(req.headers.cookie);
  if (verifyFounderCookieValue(cookies[FOUNDER_COOKIE_NAME])) {
    return true;
  }

  const claims = getVerifiedSessionClaims(req);
  if (claims?.sub?.startsWith('usr_') && isCanonicalAuthenticatedClaims(claims)) {
    try {
      const user = await getUserById(claims.sub);
      if (user) {
        if (user.role === 'admin') return true;
        const allowlist = getConfiguredFounderEmails();
        if (user.email && allowlist.includes(user.email.trim().toLowerCase())) {
          return true;
        }
      }
    } catch {
      // Fall through to unauthorized
    }
  }

  return false;
}

function renderFounderAccessGateHtml(errorMsg?: string): string {
  const errHtml = errorMsg
    ? `<div role="alert" style="background:rgba(184,58,36,0.2);border:1px solid rgba(240,122,101,0.5);color:#FCA5A5;border-radius:10px;padding:10px 14px;font-size:13px;font-weight:600;margin-bottom:14px;">${escapeHtml(errorMsg)}</div>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>MeetReady Founder GTM Access</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      padding: 20px; background: #121413; color: #F6F3EC;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }
    .box {
      width: 100%; max-width: 420px; background: #1A1D1B;
      border: 1px solid rgba(246,243,236,0.16); border-top: 4px solid #B83A24;
      border-radius: 16px; padding: 28px;
    }
    h1 { margin: 0 0 8px; font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
    p { margin: 0 0 20px; font-size: 13.5px; color: #A39E93; line-height: 1.5; }
    label { display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px; color: #F6F3EC; }
    input {
      width: 100%; min-height: 44px; padding: 10px 14px; border-radius: 10px;
      border: 1px solid rgba(246,243,236,0.22); background: #121413; color: #F6F3EC;
      font-size: 14px; margin-bottom: 14px;
    }
    button {
      width: 100%; min-height: 46px; border: none; border-radius: 10px;
      background: #D8FF2A; color: #121413; font-weight: 800; font-size: 14px; cursor: pointer;
    }
    button:hover { filter: brightness(0.95); }
    .foot { margin-top: 16px; padding-top: 14px; border-top: 1px solid rgba(246,243,236,0.12); font-size: 12px; color: #A39E93; text-align: center; }
    a { color: #F07A65; text-decoration: none; font-weight: 700; }
  </style>
</head>
<body>
  <main class="box">
    <div style="font-family:monospace;font-size:11px;font-weight:700;color:#D8FF2A;letter-spacing:0.08em;margin-bottom:8px;">PRIVATE FOUNDER WORKSPACE</div>
    <h1>MeetReady GTM Command Center</h1>
    <p>Enter your founder access key to unlock the private MeetReady GTM workspace for 30 days on this device.</p>
    ${errHtml}
    <form method="POST" action="/founder/gtm/unlock">
      <label for="gtm-key">Founder Access Key</label>
      <input id="gtm-key" name="key" type="password" required autocomplete="current-password" placeholder="Paste founder access key" />
      <button type="submit">Unlock Command Center</button>
    </form>
    <div class="foot">
      Or sign in with an allowlisted founder email at <a href="/">meetready.app</a>
    </div>
  </main>
</body>
</html>`;
}

export function createFounderGtmRouter(): Router {
  const router = express.Router();
  router.use('/founder/gtm/unlock', express.urlencoded({ extended: false, limit: '16kb' }));

  router.post('/founder/gtm/unlock', async (req: Request, res: Response) => {
    setPrivateNoIndexHeaders(res);
    const clientIp = getClientRateLimitIp(req);
    const rl = await checkDistributedRateLimitAsync(
      `founder_gtm_unlock:${clientIp}`,
      10,
      15 * 60 * 1000
    );
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSecs || 60));
      res
        .status(429)
        .type('text/html; charset=utf-8')
        .send(renderFounderAccessGateHtml('Too many unlock attempts. Please wait 15 minutes.'));
      return;
    }

    const configuredKeys = getConfiguredFounderKeys();
    const submitted = String(req.body?.key || '').trim();
    const matched =
      submitted.length >= 8 &&
      configuredKeys.some((candidate) => timingSafeStringEqual(submitted, candidate));

    if (!matched) {
      res
        .status(401)
        .type('text/html; charset=utf-8')
        .send(
          renderFounderAccessGateHtml(
            configuredKeys.length === 0
              ? 'Founder access key is not configured on this server.'
              : 'Invalid founder access key. Please try again.'
          )
        );
      return;
    }

    const expUnix = Math.floor(Date.now() / 1000) + FOUNDER_SESSION_TTL_SECS;
    const cookieVal = signFounderCookieValue(expUnix);
    if (!cookieVal) {
      res
        .status(503)
        .type('text/html; charset=utf-8')
        .send(renderFounderAccessGateHtml('Founder workspace signing secret is not configured.'));
      return;
    }
    const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
    appendSetCookieHeader(
      res,
      `${FOUNDER_COOKIE_NAME}=${cookieVal}; HttpOnly; SameSite=Lax; Path=/founder/gtm; Max-Age=${FOUNDER_SESSION_TTL_SECS}${secureFlag}`
    );
    res.redirect(303, '/founder/gtm');
  });

  router.post('/founder/gtm/logout', (req: Request, res: Response) => {
    setPrivateNoIndexHeaders(res);
    const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
    appendSetCookieHeader(
      res,
      `${FOUNDER_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/founder/gtm; Max-Age=0${secureFlag}`
    );
    res.redirect(303, '/founder/gtm');
  });

  router.get(['/founder/gtm', '/founder/gtm/'], async (req: Request, res: Response) => {
    setPrivateNoIndexHeaders(res);
    if (!(await isAuthorizedFounderRequest(req))) {
      res.status(401).type('text/html; charset=utf-8').send(renderFounderAccessGateHtml());
      return;
    }

    const gtmDir = resolveGtmDirectory();
    if (!gtmDir) {
      res.status(503).json({ ok: false, error: 'GTM Command Center bundle not found on server.' });
      return;
    }

    try {
      const rawHtml = fs.readFileSync(path.join(gtmDir, 'gtm-command-center.html'), 'utf8');
      const hostedHtml = rawHtml.replace(
        '"assetBasePath":"./assets"',
        '"assetBasePath":"/founder/gtm/assets"'
      );
      res.status(200).type('text/html; charset=utf-8').send(hostedHtml);
    } catch {
      res.status(500).json({ ok: false, error: 'Failed reading GTM Command Center.' });
    }
  });

  router.get('/founder/gtm/assets/:filename', async (req: Request, res: Response) => {
    setPrivateNoIndexHeaders(res, 'private, max-age=3600');
    if (!(await isAuthorizedFounderRequest(req))) {
      res.status(401).json({ ok: false, error: 'Founder authentication required.' });
      return;
    }

    const filename = String(req.params.filename || '').trim();
    if (!SAFE_ASSET_RE.test(filename) || filename.includes('..') || filename.includes('/')) {
      res.status(400).json({ ok: false, error: 'Invalid asset filename.' });
      return;
    }

    const gtmDir = resolveGtmDirectory();
    if (!gtmDir) {
      res.status(503).json({ ok: false, error: 'GTM assets directory unavailable.' });
      return;
    }

    const fullPath = path.join(gtmDir, 'assets', filename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ ok: false, error: 'Asset not found.' });
      return;
    }

    res.status(200).type('image/png').sendFile(fullPath);
  });

  router.get('/founder/gtm/state', async (req: Request, res: Response) => {
    setPrivateNoIndexHeaders(res);
    if (!(await isAuthorizedFounderRequest(req))) {
      res.status(401).json({ ok: false, error: 'Founder authentication required.' });
      return;
    }
    try {
      const saved = await loadTenantVaultAsync<Record<string, unknown> | null>(
        FOUNDER_STATE_VAULT_KEY,
        null
      );
      res.status(200).json({ ok: true, state: saved || null });
    } catch {
      res.status(200).json({ ok: true, state: null });
    }
  });

  router.put('/founder/gtm/state', async (req: Request, res: Response) => {
    setPrivateNoIndexHeaders(res);
    if (!(await isAuthorizedFounderRequest(req))) {
      res.status(401).json({ ok: false, error: 'Founder authentication required.' });
      return;
    }
    const payload = req.body?.state;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      res.status(400).json({ ok: false, error: 'Invalid state object.' });
      return;
    }
    const serialized = JSON.stringify(payload);
    if (serialized.length > MAX_STATE_BYTES) {
      res.status(413).json({ ok: false, error: 'State payload exceeds 256 KB limit.' });
      return;
    }
    try {
      await saveTenantVaultAsync(FOUNDER_STATE_VAULT_KEY, {
        ...(payload as Record<string, unknown>),
        updatedAt: new Date().toISOString(),
      });
      res.status(200).json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Failed saving founder GTM state.' });
    }
  });

  return router;
}

export const founderGtmRouter = createFounderGtmRouter();
