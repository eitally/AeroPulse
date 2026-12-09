import express, { type Request, type Response, type NextFunction } from 'express';
import {
  getVerifiedSessionClaims,
  resolveSafeOrigin,
  resolveTrustedCorsOrigin,
  securityHeadersMiddleware,
} from './securityUtils.ts';
import {
  requestContext,
  responseByReq,
  resolveSessionScopeKey,
  loadTenantVaultAsync,
} from './sessionContext.ts';
import { checkPostgresHealthAsync, getVaultStorageBackend } from './tokenVault.ts';
import {
  checkDistributedRateLimitAsync,
  getClientRateLimitIp,
  getConfiguredRateLimitBackend,
} from './rateLimiter.ts';
import { parseSentryDsn } from './observability.ts';

declare const __MEETREADY_BUILD_TIMESTAMP__: string | undefined;
const SERVER_BOOT_ISO = new Date().toISOString();

// Domain routers
import { vaultAndPhysiologyRouter } from './routers/vaultAndPhysiologyRouter.ts';
import { athleteStateRouter } from './routers/athleteStateRouter.ts';
import { webhooksAndExportRouter } from './routers/webhooksAndExportRouter.ts';
import { teamRouter } from './routers/teamRouter.ts';
import { teamEventsRouter } from './routers/teamEventsRouter.ts';
import { teamMeetDayRouter } from './routers/teamMeetDayRouter.ts';
import { teamInjuryRouter } from './routers/teamInjuryRouter.ts';
import { teamBillingRouter } from './routers/teamBillingRouter.ts';
import { teamSyncRouter } from './routers/teamSyncRouter.ts';
import { authRouter } from './routers/authRouter.ts';
import { configRouter } from './routers/configRouter.ts';
import { garminRouter } from './routers/garminRouter.ts';
import { corosRouter } from './routers/corosRouter.ts';
import { wahooRouter } from './routers/wahooRouter.ts';
import { polarRouter } from './routers/polarRouter.ts';
import { intervalsRouter } from './routers/intervalsRouter.ts';
import { stravaRouter } from './routers/stravaRouter.ts';
import { activitiesRouter } from './routers/activitiesRouter.ts';
import { coachRouter } from './routers/coachRouter.ts';
import { webhookRouter } from './routers/webhookRouter.ts';
import { analyticsRouter } from './routers/analyticsRouter.ts';
import { publicMeetRouter } from './routers/publicMeetRouter.ts';
import { healthBiometricsRouter } from './routers/healthBiometricsRouter.ts';
import { merchRouter } from './routers/merchRouter.ts';

export const apiRouter = express.Router();

const SAFE_CSRF_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isOriginAllowedForCsrf(req: Request, rawOrigin: string): boolean {
  const safeOrigin = resolveSafeOrigin(rawOrigin);
  if (!safeOrigin) return false;
  if (resolveTrustedCorsOrigin(safeOrigin)) return true;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!host) return false;
  try {
    return new URL(safeOrigin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function csrfOriginCheckMiddleware(req: Request, res: Response, next: NextFunction): void {
  const method = String(req.method || 'GET').toUpperCase();
  if (SAFE_CSRF_METHODS.has(method)) {
    next();
    return;
  }
  const rawPath = (req.path || req.url || '').split('?')[0];
  if (!rawPath.startsWith('/api/')) {
    next();
    return;
  }
  // Exempt OAuth/magic-link/consent/webhook routes that receive cross-site form posts or provider callbacks
  if (
    rawPath === '/api/auth/magic-link/verify' ||
    rawPath === '/api/auth/apple/callback' ||
    rawPath === '/api/teams/parent-consent' ||
    rawPath.startsWith('/api/strava/') ||
    rawPath.startsWith('/api/webhooks/') ||
    rawPath === '/api/billing/webhook' ||
    rawPath === '/api/billing/stripe/webhook' ||
    rawPath === '/api/merch/stripe/webhook'
  ) {
    next();
    return;
  }

  const originHeader =
    typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const secFetchSite =
    typeof req.headers['sec-fetch-site'] === 'string'
      ? req.headers['sec-fetch-site'].trim().toLowerCase()
      : '';

  // Allow non-browser clients and supertest/unit test requests without browser fetch metadata headers
  if (!originHeader && !secFetchSite) {
    next();
    return;
  }

  if (originHeader && !isOriginAllowedForCsrf(req, originHeader)) {
    res.status(403).json({
      ok: false,
      error: 'Cross-site request blocked (untrusted Origin).',
    });
    return;
  }

  if (
    secFetchSite &&
    secFetchSite !== 'same-origin' &&
    secFetchSite !== 'same-site' &&
    secFetchSite !== 'none'
  ) {
    const allowedCrossOrigin = Boolean(originHeader && resolveTrustedCorsOrigin(originHeader));
    if (!allowedCrossOrigin) {
      res.status(403).json({
        ok: false,
        error: 'Cross-site request blocked (Sec-Fetch-Site policy).',
      });
      return;
    }
  }

  next();
}

// Security headers, CSRF Origin/Sec-Fetch-Site guard, URL-encoded form parsing, & scoped session context middleware
apiRouter.use(securityHeadersMiddleware);
apiRouter.use(csrfOriginCheckMiddleware);
apiRouter.use(express.urlencoded({ extended: false }));
apiRouter.use((req: Request, res: Response, next: NextFunction) => {
  responseByReq.set(req, res);
  requestContext.run(req, () => {
    const reqPath = (req.path || req.url || '').split('?')[0];
    const skipPrewarm =
      reqPath === '/api/health' ||
      reqPath === '/api/analytics/event' ||
      reqPath.startsWith('/api/teams/public/') ||
      (req.method === 'GET' && /^\/api\/teams\/[^/]+\/logo$/.test(reqPath)) ||
      (req.method === 'GET' && reqPath.startsWith('/api/meets/public/'));
    const scopeKey = skipPrewarm ? '' : resolveSessionScopeKey(req);
    if (scopeKey && process.env.DATABASE_URL?.trim()) {
      Promise.all([
        loadTenantVaultAsync(`session_${scopeKey}`, {}),
        loadTenantVaultAsync(`garmin_${scopeKey}`, null),
      ])
        .then(() => next())
        .catch(() => next());
      return;
    }
    next();
  });
});

// Health probe (bounded Postgres check + boolean-only integration readiness)
apiRouter.get('/api/health', async (_req: Request, res: Response) => {
  const pgHealth = await checkPostgresHealthAsync(2000);
  const ok = pgHealth.configured ? pgHealth.healthy === true : true;
  const env = process.env;
  const buildTimestamp =
    typeof __MEETREADY_BUILD_TIMESTAMP__ !== 'undefined' && __MEETREADY_BUILD_TIMESTAMP__
      ? __MEETREADY_BUILD_TIMESTAMP__
      : SERVER_BOOT_ISO;
  res.status(ok ? 200 : 503).json({
    ok,
    status: ok ? 'ok' : 'degraded',
    storageBackend: getVaultStorageBackend(),
    databaseConfigured: pgHealth.configured,
    databaseHealthy: pgHealth.healthy,
    dbPingLatencyMs: pgHealth.latencyMs,
    rateLimitBackend: getConfiguredRateLimitBackend(),
    uptimeSeconds: Math.floor(process.uptime()),
    appVersion: '2.1.0',
    buildTimestamp,
    integrations: {
      googleAuth: Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim()),
      appleAuth: Boolean(
        env.APPLE_CLIENT_ID?.trim() &&
          env.APPLE_TEAM_ID?.trim() &&
          env.APPLE_KEY_ID?.trim() &&
          env.APPLE_PRIVATE_KEY?.trim()
      ),
      strava: Boolean(env.STRAVA_CLIENT_ID?.trim() && env.STRAVA_CLIENT_SECRET?.trim()),
      garmin: Boolean(env.GARMIN_CLIENT_ID?.trim() && env.GARMIN_CLIENT_SECRET?.trim()),
      coros: Boolean(env.COROS_CLIENT_ID?.trim() && env.COROS_CLIENT_SECRET?.trim()),
      intervals: Boolean(env.INTERVALS_CLIENT_ID?.trim() && env.INTERVALS_CLIENT_SECRET?.trim()),
      wahoo: Boolean(env.WAHOO_CLIENT_ID?.trim() && env.WAHOO_CLIENT_SECRET?.trim()),
      polar: Boolean(env.POLAR_CLIENT_ID?.trim() && env.POLAR_CLIENT_SECRET?.trim()),
      resendEmail: Boolean(env.RESEND_API_KEY?.trim()),
      stripeBilling: Boolean(env.STRIPE_SECRET_KEY?.trim()),
      stripeWebhook: Boolean(env.STRIPE_WEBHOOK_SECRET?.trim()),
      geminiAi: Boolean(
        (env.GEMINI_API_KEY || env.GOOGLE_API_KEY || env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim()
      ),
      webPushVapid: Boolean(env.VAPID_PUBLIC_KEY?.trim() && env.VAPID_PRIVATE_KEY?.trim()),
      nativePush: Boolean(
        env.FCM_SERVER_KEY?.trim() ||
          (env.APNS_KEY_ID?.trim() && env.APNS_TEAM_ID?.trim() && env.APNS_PRIVATE_KEY?.trim())
      ),
      sentryObservability: Boolean(parseSentryDsn(env.SENTRY_DSN)),
      cronAuth: Boolean(env.CRON_SECRET?.trim()),
    },
    timestamp: new Date().toISOString(),
  });
});

// Distributed rate limit guard on team workout comments (mounted in teamRouter)
apiRouter.post('/api/teams/:teamId/comments', async (req: Request, res: Response, next: NextFunction) => {
  const claims = getVerifiedSessionClaims(req);
  const scope = claims?.sid ? `u:${claims.sid}` : `ip:${getClientRateLimitIp(req)}`;
  const rl = await checkDistributedRateLimitAsync(`team_cmt_${scope}`, 60, 5 * 60 * 1000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSecs));
    res.status(429).json({
      ok: false,
      error: 'Too many workout comments sent. Please try again shortly.',
      retryAfterSecs: rl.retryAfterSecs,
    });
    return;
  }
  next();
});

// Mount domain routers
apiRouter.use(vaultAndPhysiologyRouter);
apiRouter.use(athleteStateRouter);
apiRouter.use(webhooksAndExportRouter);
apiRouter.use(teamRouter);
apiRouter.use(teamEventsRouter);
apiRouter.use(teamMeetDayRouter);
apiRouter.use(teamInjuryRouter);
apiRouter.use(teamBillingRouter);
apiRouter.use(teamSyncRouter);
apiRouter.use(authRouter);
apiRouter.use(configRouter);
apiRouter.use(garminRouter);
apiRouter.use(corosRouter);
apiRouter.use(wahooRouter);
apiRouter.use(polarRouter);
apiRouter.use(intervalsRouter);
apiRouter.use(stravaRouter);
apiRouter.use(activitiesRouter);
apiRouter.use(coachRouter);
apiRouter.use(webhookRouter);
apiRouter.use(analyticsRouter);
apiRouter.use(publicMeetRouter);
apiRouter.use(healthBiometricsRouter);
apiRouter.use(merchRouter);

// ----------------------------------------------------------------------------
// Backward-Compatibility Re-Exports (Test Suites & External Consumers)
// ----------------------------------------------------------------------------

export type { StoredStravaSyncPolicy } from './routers/stravaRouter.ts';

export {
  isServerOwnedSecret,
  hasClientByoGeminiKey,
  isAuthorizedForServerAi,
  isAuthorizedForAi,
  checkAiRateLimit,
  checkAiRateLimitAsync,
  getClientAiRateLimitKey,
  resetAiRateLimitsForTesting,
} from './secretManager.ts';
export {
  resetRateLimitsForTesting,
  resetRateLimitsForTesting as resetAllRateLimitsForTesting,
} from './rateLimiter.ts';

export {
  getEffectiveIntervalsConfig,
  getIntervalsAuthHeader,
  getEffectiveIntervalsClientConfig,
  intervalsCallbackHandler,
} from './routers/intervalsRouter.ts';

export {
  resolveIntervalsCallbackUrl,
  resolveWahooCallbackUrl,
  resolvePolarCallbackUrl,
} from './oauthHelpers.ts';

export {
  getEffectiveWahooClientConfig,
  getEffectiveWahooTokens,
  ensureValidWahooAccessToken,
  wahooCallbackHandler,
} from './routers/wahooRouter.ts';

export {
  getEffectivePolarClientConfig,
  getEffectivePolarTokens,
  parsePolarDurationSecs,
  normalizePolarExercise,
  polarCallbackHandler,
} from './routers/polarRouter.ts';

export { parseWorkoutSyntaxToSteps } from './physiologyEngine.ts';

export { executeHourlyBackgroundPoll } from './routers/webhookRouter.ts';
