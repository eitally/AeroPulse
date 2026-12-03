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
} from '../../teamService.ts';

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
      if (action === 'APPROVE' && !athleteMembershipId) {
        res.status(400).json({ ok: false, error: 'Select a student-athlete to link.' });
        return;
      }
      const result = await approveParentChildLink({
        callerSid: claims.sid,
        teamId: String(req.params.teamId || ''),
        parentMembershipId: String(req.params.membershipId || ''),
        athleteMembershipId: athleteMembershipId || undefined,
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
