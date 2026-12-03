import express, { type Request, type Response } from 'express';
import {
  getVerifiedSessionClaims,
  isCanonicalAuthenticatedClaims,
  resolveTrustedRequestOrigin,
} from '../../securityUtils.ts';
import {
  checkDistributedRateLimitAsync,
  getClientRateLimitIp,
} from '../../rateLimiter.ts';
import {
  approveParentChildLink,
  expandXcTeamToTrackAndField,
  listTeamsForUser,
  requestAdditionalParentChildLink,
} from '../../teamService.ts';
import { loadTeamDocRaw } from '../../teamStoreCore.ts';

export const programAndFamilyRouter = express.Router();

programAndFamilyRouter.post(
  '/api/teams/:teamId/expand-to-track',
  async (req: Request, res: Response) => {
    try {
      const claims = getVerifiedSessionClaims(req);
      if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      const rl = await checkDistributedRateLimitAsync(
        `team_expand:${claims.sid}:${getClientRateLimitIp(req)}`,
        10,
        15 * 60_000
      );
      if (!rl.allowed) {
        res.status(429).json({ ok: false, error: 'Too many requests. Please try again shortly.' });
        return;
      }
      const originUrl = resolveTrustedRequestOrigin(req);
      const body = (req.body || {}) as {
        offSeasonMembershipIds?: unknown;
        xcCoachTitle?: unknown;
        scopeXcCoachToDistance?: unknown;
        trackHeadCoachName?: unknown;
        trackHeadCoachEmail?: unknown;
        trackHeadCoachTitle?: unknown;
      };
      const result = await expandXcTeamToTrackAndField({
        callerSid: claims.sid,
        teamId: String(req.params.teamId || ''),
        originUrl,
        offSeasonMembershipIds: Array.isArray(body.offSeasonMembershipIds)
          ? body.offSeasonMembershipIds.map((id) => String(id))
          : undefined,
        xcCoachTitle: typeof body.xcCoachTitle === 'string' ? body.xcCoachTitle : undefined,
        scopeXcCoachToDistance: Boolean(body.scopeXcCoachToDistance),
        trackHeadCoachName:
          typeof body.trackHeadCoachName === 'string' ? body.trackHeadCoachName : undefined,
        trackHeadCoachEmail:
          typeof body.trackHeadCoachEmail === 'string' ? body.trackHeadCoachEmail : undefined,
        trackHeadCoachTitle:
          typeof body.trackHeadCoachTitle === 'string' ? body.trackHeadCoachTitle : undefined,
      });
      if (!result.ok || !result.team) {
        res.status(result.statusCode || 400).json({
          ok: false,
          error: result.error || 'Could not expand team to Track & Field.',
        });
        return;
      }
      const teams = await listTeamsForUser(claims.sid, originUrl);
      res.json({
        ok: true,
        team: result.team,
        teams,
        rolledOverCount: result.rolledOverCount,
        offSeasonCount: result.offSeasonCount,
        ...(result.trackCoachInviteUrl ? { trackCoachInviteUrl: result.trackCoachInviteUrl } : {}),
        ...(result.trackCoachEmailStatus
          ? { trackCoachEmailStatus: result.trackCoachEmailStatus }
          : {}),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed expanding team to Track & Field.',
      });
    }
  }
);

programAndFamilyRouter.post(
  '/api/teams/:teamId/members/:membershipId/approve-parent-link',
  async (req: Request, res: Response) => {
    try {
      const claims = getVerifiedSessionClaims(req);
      if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      const rl = await checkDistributedRateLimitAsync(
        `parent_link_approve:${claims.sid}:${getClientRateLimitIp(req)}`,
        30,
        15 * 60_000
      );
      if (!rl.allowed) {
        res.status(429).json({ ok: false, error: 'Too many requests. Please try again shortly.' });
        return;
      }
      const originUrl = resolveTrustedRequestOrigin(req);
      const action = req.body?.action === 'REJECT' ? 'REJECT' : 'APPROVE';
      const athleteMembershipId = String(req.body?.athleteMembershipId || '').trim();
      const requestedChildName = req.body?.requestedChildName
        ? String(req.body.requestedChildName).trim().slice(0, 80)
        : undefined;
      if (action === 'APPROVE' && !athleteMembershipId) {
        res.status(400).json({ ok: false, error: 'Select a student-athlete to link.' });
        return;
      }
      const result = await approveParentChildLink({
        callerSid: claims.sid,
        teamId: String(req.params.teamId || ''),
        parentMembershipId: String(req.params.membershipId || ''),
        athleteMembershipId: athleteMembershipId || undefined,
        requestedChildName,
        action,
        originUrl,
      });
      if (!result.ok || !result.team) {
        res.status(result.statusCode || 400).json({
          ok: false,
          error: result.error || 'Could not update parent-student link.',
        });
        return;
      }
      const teams = await listTeamsForUser(claims.sid, originUrl);
      res.json({
        ok: true,
        team: result.team,
        teams,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update parent-student link.',
      });
    }
  }
);

programAndFamilyRouter.post(
  '/api/teams/:teamId/parent-link-requests',
  async (req: Request, res: Response) => {
    try {
      const claims = getVerifiedSessionClaims(req);
      if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      const rl = await checkDistributedRateLimitAsync(
        `parent_link_request:${claims.sid}:${getClientRateLimitIp(req)}`,
        15,
        15 * 60_000
      );
      if (!rl.allowed) {
        res.status(429).json({ ok: false, error: 'Too many requests. Please try again shortly.' });
        return;
      }
      const originUrl = resolveTrustedRequestOrigin(req);
      const studentName = String(req.body?.studentName || '').trim();
      const result = await requestAdditionalParentChildLink({
        callerSid: claims.sid,
        teamId: String(req.params.teamId || ''),
        studentName,
        originUrl,
      });
      if (!result.ok || !result.team) {
        res.status(result.statusCode || 400).json({
          ok: false,
          error: result.error || 'Could not submit sibling link request.',
        });
        return;
      }
      const teams = await listTeamsForUser(claims.sid, originUrl);
      res.json({
        ok: true,
        team: result.team,
        teams,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to submit sibling link request.',
      });
    }
  }
);

const ALLOWED_LOGO_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

programAndFamilyRouter.get(
  '/api/teams/:teamId/logo',
  async (req: Request, res: Response) => {
    try {
      const rl = await checkDistributedRateLimitAsync(
        `team_logo_get:${getClientRateLimitIp(req)}`,
        120,
        15 * 60_000
      );
      if (!rl.allowed) {
        res.status(429).end();
        return;
      }
      const teamId = String(req.params.teamId || '').trim();
      if (!teamId) {
        res.status(404).end();
        return;
      }
      const doc = await loadTeamDocRaw(teamId);
      const dataUrl = doc?.brand?.logoDataUrl?.trim();
      if (!dataUrl) {
        res.status(404).end();
        return;
      }
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!match || !ALLOWED_LOGO_MIMES.has(match[1].toLowerCase())) {
        res.status(404).end();
        return;
      }
      const rawMime = match[1].toLowerCase();
      const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const buf = Buffer.from(match[2], 'base64');
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(buf);
    } catch {
      res.status(404).end();
    }
  }
);
