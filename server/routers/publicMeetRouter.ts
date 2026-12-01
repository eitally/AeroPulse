import express, { type Request, type Response } from 'express';
import {
  getPublicMeetCompanionBySlug,
  publishPublicMeetCompanion,
  updatePublicMeetLiveStatus,
} from '../publicMeetService.ts';
import {
  checkDistributedRateLimitAsync,
  getClientRateLimitIp,
} from '../rateLimiter.ts';
import {
  getVerifiedSessionClaims,
  isCanonicalAuthenticatedClaims,
} from '../securityUtils.ts';

const MAX_PUBLISH_PAYLOAD_BYTES = 512 * 1024; // 512 KB

export const publicMeetRouter = express.Router();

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

      const declaredContentLength = Number(req.headers['content-length'] || 0);
      const rawBodyBytes = (req as { rawBody?: Buffer }).rawBody?.byteLength ?? 0;
      const serializedBytes =
        rawBodyBytes > 0
          ? rawBodyBytes
          : Buffer.byteLength(JSON.stringify(req.body || {}), 'utf8');

      if (
        (Number.isFinite(declaredContentLength) &&
          declaredContentLength > MAX_PUBLISH_PAYLOAD_BYTES) ||
        serializedBytes > MAX_PUBLISH_PAYLOAD_BYTES
      ) {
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
