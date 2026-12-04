import express, { type Request, type Response } from 'express';
import type {
  FieldOfficialAthleteMarks,
  PublicMeetScoringFormat,
} from '../../src/types.ts';
import {
  sanitizeFieldPassCode,
  sanitizePublicMeetSlug,
} from '../../src/utils/publicMeetRoute.ts';
import {
  applyPublicMeetTimerPulse,
  createPublicFieldOfficialPass,
  exportPublicFieldOfficialLff,
  getPublicFieldOfficialPass,
  getPublicMeetCompanionBySlug,
  publishPublicMeetCompanion,
  submitPublicFieldOfficialMarks,
  submitPublicMeetCoachSplits,
  updatePublicMeetLiveStatus,
} from '../publicMeetService.ts';
import {
  checkDistributedRateLimitAsync,
  getClientRateLimitIp,
  resetRateLimitsForTesting,
} from '../rateLimiter.ts';
import {
  getVerifiedSessionClaims,
  isCanonicalAuthenticatedClaims,
} from '../securityUtils.ts';
import {
  dispatchMeetSafetyPushAsync,
  subscribeNativeTokenToMeetTopic,
} from '../nativePushService.ts';

const MAX_PUBLISH_PAYLOAD_BYTES = 512 * 1024; // 512 KB
const FIELD_PASS_PIN_WINDOW_MS = 10 * 60_000; // 10 minutes
const FIELD_PASS_PIN_INVALID_LIMIT = 8;
const MAX_FIELD_PIN_LOCKOUT_KEYS = 2000;

// Tracks IP+passCode pairs that exhausted their invalid-PIN failure budget
// so valid PIN submissions from shared stadium Wi-Fi NATs never trigger lockout.
const fieldPassPinLockouts = new Map<string, number>();

function getFieldPinLockoutRetryAfterSecs(failKey: string): number {
  const lockedUntil = fieldPassPinLockouts.get(failKey);
  if (!lockedUntil) return 0;
  const remainingMs = lockedUntil - Date.now();
  if (remainingMs <= 0) {
    fieldPassPinLockouts.delete(failKey);
    return 0;
  }
  return Math.max(1, Math.ceil(remainingMs / 1000));
}

function markFieldPinLockedOut(failKey: string, durationMs: number): void {
  const now = Date.now();
  if (fieldPassPinLockouts.size >= MAX_FIELD_PIN_LOCKOUT_KEYS) {
    for (const [k, expiresAt] of fieldPassPinLockouts.entries()) {
      if (expiresAt <= now) fieldPassPinLockouts.delete(k);
    }
    while (fieldPassPinLockouts.size >= MAX_FIELD_PIN_LOCKOUT_KEYS) {
      const oldest = fieldPassPinLockouts.keys().next().value;
      if (oldest === undefined) break;
      fieldPassPinLockouts.delete(oldest);
    }
  }
  fieldPassPinLockouts.set(failKey, now + Math.max(1000, durationMs));
}

async function recordInvalidFieldPassPinAttempt(failKey: string): Promise<{
  lockedOut: boolean;
  retryAfterSecs: number;
}> {
  const failLimit = await checkDistributedRateLimitAsync(
    failKey,
    FIELD_PASS_PIN_INVALID_LIMIT,
    FIELD_PASS_PIN_WINDOW_MS
  );
  if (!failLimit.allowed || failLimit.remaining <= 0) {
    const retrySecs = failLimit.retryAfterSecs || Math.ceil(FIELD_PASS_PIN_WINDOW_MS / 1000);
    markFieldPinLockedOut(failKey, retrySecs * 1000);
    return { lockedOut: !failLimit.allowed, retryAfterSecs: retrySecs };
  }
  return { lockedOut: false, retryAfterSecs: 0 };
}

export function resetPublicMeetFieldPassRateLimitsForTesting(): void {
  fieldPassPinLockouts.clear();
  resetRateLimitsForTesting('pub_fpass_');
  resetRateLimitsForTesting('pub_meet_');
}

function extractTimerTokenHeader(req: Request): string | undefined {
  const raw = req.headers['x-meetready-timer-token'];
  if (Array.isArray(raw)) {
    const v = String(raw[0] || '').trim();
    return v || undefined;
  }
  if (typeof raw === 'string') {
    const v = raw.trim();
    return v || undefined;
  }
  return undefined;
}

function extractFieldPassPin(req: Request, bodyPin?: unknown): string | undefined {
  const headerPin =
    req.headers['x-field-pass-pin'] ??
    req.headers['x-meetready-field-pin'] ??
    req.headers['x-timing-pin'];
  if (typeof headerPin === 'string' && headerPin.trim()) {
    return headerPin.trim();
  }
  if (Array.isArray(headerPin) && typeof headerPin[0] === 'string' && headerPin[0].trim()) {
    return headerPin[0].trim();
  }
  if (typeof req.query.pin === 'string' && req.query.pin.trim()) {
    return req.query.pin.trim();
  }
  if (typeof bodyPin === 'string' && bodyPin.trim()) {
    return bodyPin.trim();
  }
  return undefined;
}

function isPayloadTooLarge(req: Request, limitBytes = MAX_PUBLISH_PAYLOAD_BYTES): boolean {
  const declaredContentLength = Number(req.headers['content-length'] || 0);
  const rawBodyBytes = (req as { rawBody?: Buffer }).rawBody?.byteLength ?? 0;
  const serializedBytes =
    rawBodyBytes > 0
      ? rawBodyBytes
      : Buffer.byteLength(JSON.stringify(req.body || {}), 'utf8');

  return (
    (Number.isFinite(declaredContentLength) && declaredContentLength > limitBytes) ||
    serializedBytes > limitBytes
  );
}

export const publicMeetRouter = express.Router();

// ---------------------------------------------------------------------------
// Zero-Login Volunteer Field-Official Pass Routes (/api/meets/public/field-pass/*)
// ---------------------------------------------------------------------------

publicMeetRouter.get(
  '/api/meets/public/field-pass/:passCode',
  async (req: Request, res: Response) => {
    try {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'private, no-store');

      const clientIp = getClientRateLimitIp(req);
      const readLimit = await checkDistributedRateLimitAsync(
        `pub_fpass_read:${clientIp}`,
        180,
        60_000
      );
      if (!readLimit.allowed) {
        res.setHeader('Retry-After', String(readLimit.retryAfterSecs));
        res.status(429).json({
          ok: false,
          error: 'Too many requests. Please try again shortly.',
          retryAfterSecs: readLimit.retryAfterSecs,
        });
        return;
      }

      const passCode = sanitizeFieldPassCode(String(req.params.passCode || ''));
      const pin = extractFieldPassPin(req);
      const failKey = `pub_fpass_pin_fail:${clientIp}:${passCode}`;

      if (pin) {
        const lockedRetrySecs = getFieldPinLockoutRetryAfterSecs(failKey);
        if (lockedRetrySecs > 0) {
          res.setHeader('Retry-After', String(lockedRetrySecs));
          res.status(429).json({
            ok: false,
            requiresPin: true,
            error: 'Too many invalid PIN attempts. Please wait before retrying.',
            retryAfterSecs: lockedRetrySecs,
          });
          return;
        }
      }

      const result = await getPublicFieldOfficialPass({ passCode, pin });
      if (!result.ok) {
        if (result.invalidPin) {
          const lockState = await recordInvalidFieldPassPinAttempt(failKey);
          if (lockState.lockedOut) {
            res.setHeader('Retry-After', String(lockState.retryAfterSecs));
            res.status(429).json({
              ok: false,
              requiresPin: true,
              error: 'Too many invalid PIN attempts. Please wait before retrying.',
              retryAfterSecs: lockState.retryAfterSecs,
            });
            return;
          }
        }
        res.status(result.status || 400).json({
          ok: false,
          ...(result.requiresPin ? { requiresPin: true } : {}),
          error: result.error || 'Unable to load field official pass.',
        });
        return;
      }

      res.json({
        ok: true,
        requiresPin: false,
        pass: result.pass,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to load field official pass.',
      });
    }
  }
);

publicMeetRouter.post(
  '/api/meets/public/field-pass/:passCode/marks',
  async (req: Request, res: Response) => {
    try {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'private, no-store');

      if (isPayloadTooLarge(req)) {
        res.status(413).json({
          ok: false,
          error: 'Field marks payload exceeds 512 KB limit.',
        });
        return;
      }

      const passCode = sanitizeFieldPassCode(String(req.params.passCode || ''));
      const rl = await checkDistributedRateLimitAsync(
        `pub_fpass_marks:${passCode || 'unknown'}`,
        60,
        60_000
      );
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSecs));
        res.status(429).json({
          ok: false,
          error: 'Too many mark submissions for this flight pass. Please wait a moment.',
          retryAfterSecs: rl.retryAfterSecs,
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const clientIp = getClientRateLimitIp(req);
      const pin = extractFieldPassPin(req, body.pin);
      const failKey = `pub_fpass_pin_fail:${clientIp}:${passCode}`;

      if (pin) {
        const lockedRetrySecs = getFieldPinLockoutRetryAfterSecs(failKey);
        if (lockedRetrySecs > 0) {
          res.setHeader('Retry-After', String(lockedRetrySecs));
          res.status(429).json({
            ok: false,
            requiresPin: true,
            error: 'Too many invalid PIN attempts. Please wait before retrying.',
            retryAfterSecs: lockedRetrySecs,
          });
          return;
        }
      }

      const athletes = Array.isArray(body.athletes)
        ? (body.athletes as FieldOfficialAthleteMarks[])
        : [];

      const result = await submitPublicFieldOfficialMarks({
        passCode,
        pin,
        athletes,
      });

      if (!result.ok) {
        if (result.invalidPin) {
          const lockState = await recordInvalidFieldPassPinAttempt(failKey);
          if (lockState.lockedOut) {
            res.setHeader('Retry-After', String(lockState.retryAfterSecs));
            res.status(429).json({
              ok: false,
              requiresPin: true,
              error: 'Too many invalid PIN attempts. Please wait before retrying.',
              retryAfterSecs: lockState.retryAfterSecs,
            });
            return;
          }
        }
        res.status(result.status || 400).json({
          ok: false,
          ...(result.requiresPin ? { requiresPin: true } : {}),
          error: result.error || 'Unable to save field marks.',
        });
        return;
      }

      res.json({
        ok: true,
        pass: result.pass,
        ...(result.meet ? { meet: result.meet } : {}),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to submit field marks.',
      });
    }
  }
);

publicMeetRouter.get(
  '/api/meets/public/field-pass/:passCode/lff',
  async (req: Request, res: Response) => {
    try {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'private, no-store');

      const clientIp = getClientRateLimitIp(req);
      const readLimit = await checkDistributedRateLimitAsync(
        `pub_fpass_read:${clientIp}`,
        180,
        60_000
      );
      if (!readLimit.allowed) {
        res.setHeader('Retry-After', String(readLimit.retryAfterSecs));
        res.status(429).json({
          ok: false,
          error: 'Too many requests. Please try again shortly.',
          retryAfterSecs: readLimit.retryAfterSecs,
        });
        return;
      }

      const passCode = sanitizeFieldPassCode(String(req.params.passCode || ''));
      const pin = extractFieldPassPin(req);
      const failKey = `pub_fpass_pin_fail:${clientIp}:${passCode}`;

      if (pin) {
        const lockedRetrySecs = getFieldPinLockoutRetryAfterSecs(failKey);
        if (lockedRetrySecs > 0) {
          res.setHeader('Retry-After', String(lockedRetrySecs));
          res.status(429).json({
            ok: false,
            requiresPin: true,
            error: 'Too many invalid PIN attempts. Please wait before retrying.',
            retryAfterSecs: lockedRetrySecs,
          });
          return;
        }
      }

      const result = await exportPublicFieldOfficialLff({ passCode, pin });
      if (!result.ok || !result.lffText) {
        if (result.invalidPin) {
          const lockState = await recordInvalidFieldPassPinAttempt(failKey);
          if (lockState.lockedOut) {
            res.setHeader('Retry-After', String(lockState.retryAfterSecs));
            res.status(429).json({
              ok: false,
              requiresPin: true,
              error: 'Too many invalid PIN attempts. Please wait before retrying.',
              retryAfterSecs: lockState.retryAfterSecs,
            });
            return;
          }
        }
        res.status(result.status || 400).json({
          ok: false,
          ...(result.requiresPin ? { requiresPin: true } : {}),
          error: result.error || 'Unable to export FieldLynx .lff file.',
        });
        return;
      }

      const safeFilename = (result.filename || 'field-results.lff').replace(/[^a-zA-Z0-9._-]/g, '');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.status(200).send(result.lffText);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to export FieldLynx .lff results.',
      });
    }
  }
);

// ---------------------------------------------------------------------------
// Universal Public Meet Companion Routes (/api/meets/public/*)
// ---------------------------------------------------------------------------

publicMeetRouter.get(
  '/api/meets/public/:slug',
  async (req: Request, res: Response) => {
    try {
      const clientIp = getClientRateLimitIp(req);
      const rl = await checkDistributedRateLimitAsync(
        `pub_meet_read:${clientIp}`,
        180,
        60_000
      );
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSecs));
        res.status(429).json({
          ok: false,
          error: 'Too many requests. Please try again shortly.',
          retryAfterSecs: rl.retryAfterSecs,
        });
        return;
      }

      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.removeHeader('Pragma');
      res.setHeader(
        'Cache-Control',
        'public, s-maxage=15, stale-while-revalidate=30'
      );

      const slug = String(req.params.slug || '').trim();
      const meet = await getPublicMeetCompanionBySlug(slug);
      if (!meet) {
        res.status(404).json({ ok: false, error: 'Public meet not found.' });
        return;
      }

      res.json({ ok: true, meet });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load public meet.',
      });
    }
  }
);

publicMeetRouter.post(
  '/api/meets/public/publish',
  async (req: Request, res: Response) => {
    try {
      const claims = getVerifiedSessionClaims(req);
      if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }

      if (isPayloadTooLarge(req)) {
        res.status(413).json({
          ok: false,
          error: 'Meet program payload exceeds 512 KB limit.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const teamId = String(body.teamId || '').trim();
      if (!teamId) {
        res.status(400).json({ ok: false, error: 'teamId is required.' });
        return;
      }

      const rl = await checkDistributedRateLimitAsync(
        `pub_meet_pub:${teamId}`,
        10,
        60_000
      );
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSecs));
        res.status(429).json({
          ok: false,
          error: 'Too many publish requests for this team. Please wait a minute.',
          retryAfterSecs: rl.retryAfterSecs,
        });
        return;
      }

      const result = await publishPublicMeetCompanion({
        callerSid: claims.sid,
        teamId,
        input: body,
      });

      if (!result.ok) {
        res.status(result.status || 400).json({
          ok: false,
          error: result.error || 'Unable to publish public meet companion.',
        });
        return;
      }

      res.json({
        ok: true,
        slug: result.slug,
        meet: result.meet,
        ...(result.timerPulseToken ? { timerPulseToken: result.timerPulseToken } : {}),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to publish public meet companion.',
      });
    }
  }
);

publicMeetRouter.patch(
  '/api/meets/public/:slug/status',
  async (req: Request, res: Response) => {
    try {
      const claims = getVerifiedSessionClaims(req);
      if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }

      const rl = await checkDistributedRateLimitAsync(
        `pub_meet_status:${claims.sid}`,
        30,
        60_000
      );
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSecs));
        res.status(429).json({
          ok: false,
          error: 'Too many live meet status updates. Please try again shortly.',
          retryAfterSecs: rl.retryAfterSecs,
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const rawDelay =
        body.meetDelayMinutes !== undefined && body.meetDelayMinutes !== null
          ? Number(body.meetDelayMinutes)
          : undefined;
      const meetDelayMinutes =
        rawDelay !== undefined && Number.isFinite(rawDelay) ? rawDelay : undefined;

      const result = await updatePublicMeetLiveStatus({
        callerSid: claims.sid,
        slug: String(req.params.slug || ''),
        ...(meetDelayMinutes !== undefined ? { meetDelayMinutes } : {}),
        ...(typeof body.nowOnTrackLabel === 'string'
          ? { nowOnTrackLabel: body.nowOnTrackLabel }
          : {}),
        ...(typeof body.firstCallLabel === 'string'
          ? { firstCallLabel: body.firstCallLabel }
          : {}),
      });

      if (!result.ok) {
        res.status(result.status || 400).json({
          ok: false,
          error: result.error || 'Unable to update public meet status.',
        });
        return;
      }

      res.json({ ok: true, meet: result.meet });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to update public meet status.',
      });
    }
  }
);

publicMeetRouter.post(
  '/api/meets/public/:slug/timer-pulse',
  async (req: Request, res: Response) => {
    try {
      if (isPayloadTooLarge(req)) {
        res.status(413).json({
          ok: false,
          error: 'Timer pulse payload exceeds 512 KB limit.',
        });
        return;
      }

      const cleanSlug = sanitizePublicMeetSlug(String(req.params.slug || ''));
      if (!cleanSlug) {
        res.status(400).json({ ok: false, error: 'Valid meet slug is required.' });
        return;
      }

      const rl = await checkDistributedRateLimitAsync(
        `pub_meet_pulse:${cleanSlug}`,
        60,
        60_000
      );
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSecs));
        res.status(429).json({
          ok: false,
          error: 'Too many timer pulse updates for this meet. Please slow down slightly.',
          retryAfterSecs: rl.retryAfterSecs,
        });
        return;
      }

      const timerToken = extractTimerTokenHeader(req);
      const claims = getVerifiedSessionClaims(req);
      const callerSid =
        claims?.sid && isCanonicalAuthenticatedClaims(claims) ? claims.sid : undefined;

      if (!timerToken && !callerSid) {
        res.status(401).json({
          ok: false,
          error: 'Authentication or X-MeetReady-Timer-Token header is required.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const rawDelay =
        body.meetDelayMinutes !== undefined && body.meetDelayMinutes !== null
          ? Number(body.meetDelayMinutes)
          : undefined;
      const meetDelayMinutes =
        rawDelay !== undefined && Number.isFinite(rawDelay) ? rawDelay : undefined;

      const rawWeather =
        body.weatherStatus && typeof body.weatherStatus === 'object' && !Array.isArray(body.weatherStatus)
          ? (body.weatherStatus as Record<string, unknown>)
          : undefined;

      const weatherStatus = rawWeather
        ? {
            ...(rawWeather.tempF !== undefined ? { tempF: Number(rawWeather.tempF) } : {}),
            ...(rawWeather.dewPointF !== undefined ? { dewPointF: Number(rawWeather.dewPointF) } : {}),
            ...(rawWeather.windMps !== undefined ? { windMps: Number(rawWeather.windMps) } : {}),
            ...(typeof rawWeather.lightningActive === 'boolean'
              ? { lightningActive: rawWeather.lightningActive }
              : {}),
            ...(typeof rawWeather.lightningHoldUntilIso === 'string'
              ? { lightningHoldUntilIso: rawWeather.lightningHoldUntilIso }
              : {}),
          }
        : undefined;

      const result = await applyPublicMeetTimerPulse({
        ...(callerSid ? { callerSid } : {}),
        ...(timerToken ? { timerToken } : {}),
        slug: cleanSlug,
        ...(typeof body.rawLifText === 'string' ? { rawLifText: body.rawLifText } : {}),
        ...(typeof body.rawEvtText === 'string' ? { rawEvtText: body.rawEvtText } : {}),
        ...(meetDelayMinutes !== undefined ? { meetDelayMinutes } : {}),
        ...(typeof body.nowOnTrackLabel === 'string'
          ? { nowOnTrackLabel: body.nowOnTrackLabel }
          : {}),
        ...(typeof body.firstCallLabel === 'string'
          ? { firstCallLabel: body.firstCallLabel }
          : {}),
        ...(typeof body.scoringFormat === 'string'
          ? { scoringFormat: body.scoringFormat as PublicMeetScoringFormat }
          : {}),
        ...(weatherStatus ? { weatherStatus } : {}),
      });

      if (!result.ok) {
        res.status(result.status || 400).json({
          ok: false,
          error: result.error || 'Unable to apply timer pulse update.',
        });
        return;
      }

      if (
        result.meet?.weatherStatus &&
        (result.meet.weatherStatus.lightningActive ||
          result.meet.weatherStatus.thermalAdvisory === 'HEAT_ABORT')
      ) {
        void dispatchMeetSafetyPushAsync(cleanSlug, result.meet.weatherStatus).catch(() => undefined);
      }

      res.json({
        ok: true,
        meet: result.meet,
        mergedRowsCount: result.mergedRowsCount ?? 0,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to apply timer pulse update.',
      });
    }
  }
);

/**
 * POST /api/meets/public/:slug/push-topic
 * Subscribes a native iOS/Android APNs/FCM token to lock-screen Lightning Hold & Heat Abort alerts
 * for a live meet (supports zero-login spectators & volunteer field officials).
 */
publicMeetRouter.post(
  '/api/meets/public/:slug/push-topic',
  async (req: Request, res: Response) => {
    try {
      const cleanSlug = sanitizePublicMeetSlug(String(req.params.slug || ''));
      if (!cleanSlug) {
        res.status(400).json({ ok: false, error: 'Invalid meet slug.' });
        return;
      }
      const ip = getClientRateLimitIp(req);
      const rl = await checkDistributedRateLimitAsync(`meet_push_topic:${ip}`, 30, 10 * 60_000);
      if (!rl.allowed) {
        res.status(429).json({
          ok: false,
          error: 'Too many safety alert registrations. Please retry shortly.',
        });
        return;
      }
      const body = (req.body || {}) as { platform?: unknown; token?: unknown };
      const platform = body.platform === 'android' ? 'android' : 'ios';
      const sub = await subscribeNativeTokenToMeetTopic({
        meetSlug: cleanSlug,
        platform,
        token: String(body.token || ''),
      });
      if (!sub.ok) {
        res.status(400).json({ ok: false, error: sub.error || 'Invalid native push token.' });
        return;
      }
      res.json({ ok: true, meetSlug: cleanSlug, subscriberCount: sub.subscriberCount });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed subscribing device to meet safety alerts.',
      });
    }
  }
);

publicMeetRouter.post(
  '/api/meets/public/:slug/coach-splits',
  async (req: Request, res: Response) => {
    try {
      const claims = getVerifiedSessionClaims(req);
      if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
        res.status(401).json({ ok: false, error: 'Coach authentication required.' });
        return;
      }

      const rl = await checkDistributedRateLimitAsync(
        `pub_meet_splits:${claims.sid}`,
        30,
        60_000
      );
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSecs));
        res.status(429).json({
          ok: false,
          error: 'Too many split submissions. Please try again shortly.',
          retryAfterSecs: rl.retryAfterSecs,
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const eventCode = String(body.eventCode || '').trim();
      const heatOrFlightNumber = Number(body.heatOrFlightNumber || 1);
      const rawSplits = Array.isArray(body.splits) ? body.splits : [];

      const splits: Array<{
        participantId: string;
        lapSplitsSecs: number[];
        totalSecs: number;
      }> = [];

      for (const item of rawSplits) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const sObj = item as Record<string, unknown>;
        const participantId = String(sObj.participantId || '').trim();
        const totalSecs = Number(sObj.totalSecs);
        const lapSplitsSecs = Array.isArray(sObj.lapSplitsSecs)
          ? sObj.lapSplitsSecs.map((v) => Number(v)).filter((v) => Number.isFinite(v))
          : [];
        if (participantId && Number.isFinite(totalSecs) && totalSecs > 0) {
          splits.push({ participantId, lapSplitsSecs, totalSecs });
        }
      }

      const result = await submitPublicMeetCoachSplits({
        callerSid: claims.sid,
        slug: String(req.params.slug || ''),
        eventCode,
        heatOrFlightNumber: Number.isFinite(heatOrFlightNumber) ? heatOrFlightNumber : 1,
        splits,
      });

      if (!result.ok) {
        res.status(result.status || 400).json({
          ok: false,
          error: result.error || 'Unable to attach coach splits.',
        });
        return;
      }

      res.json({
        ok: true,
        meet: result.meet,
        attachedCount: result.attachedCount ?? 0,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to attach coach splits.',
      });
    }
  }
);

publicMeetRouter.post(
  '/api/meets/public/:slug/field-passes',
  async (req: Request, res: Response) => {
    try {
      const cleanSlug = sanitizePublicMeetSlug(String(req.params.slug || ''));
      if (!cleanSlug) {
        res.status(400).json({ ok: false, error: 'Valid meet slug is required.' });
        return;
      }

      const rl = await checkDistributedRateLimitAsync(
        `pub_meet_fpass_create:${cleanSlug}`,
        20,
        60_000
      );
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSecs));
        res.status(429).json({
          ok: false,
          error: 'Too many field pass creation requests for this meet. Please try again shortly.',
          retryAfterSecs: rl.retryAfterSecs,
        });
        return;
      }

      const timerToken = extractTimerTokenHeader(req);
      const claims = getVerifiedSessionClaims(req);
      const callerSid =
        claims?.sid && isCanonicalAuthenticatedClaims(claims) ? claims.sid : undefined;

      if (!timerToken && !callerSid) {
        res.status(401).json({
          ok: false,
          error: 'Authentication or X-MeetReady-Timer-Token header is required.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const heatKey = String(body.heatKey || '').trim();
      const pin = typeof body.pin === 'string' ? body.pin.trim() : undefined;

      const result = await createPublicFieldOfficialPass({
        ...(callerSid ? { callerSid } : {}),
        ...(timerToken ? { timerToken } : {}),
        slug: cleanSlug,
        heatKey,
        ...(pin ? { pin } : {}),
      });

      if (!result.ok) {
        res.status(result.status || 400).json({
          ok: false,
          error: result.error || 'Unable to create field official pass.',
        });
        return;
      }

      res.json({
        ok: true,
        passCode: result.passCode,
        pass: result.pass,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to create field official pass.',
      });
    }
  }
);
