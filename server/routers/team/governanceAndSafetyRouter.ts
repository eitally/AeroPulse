import express, { type Request, type Response } from 'express';
import {
  getVerifiedSessionClaims,
  isCanonicalAuthenticatedClaims,
  resolveTrustedRequestOrigin,
} from '../../securityUtils.ts';
import { checkDistributedRateLimitAsync } from '../../rateLimiter.ts';
import {
  getTeamGovernanceAuditLog,
  listTeamsForUser,
  recordGuardianSafetyAlert,
  updateTeamMemberContacts,
} from '../../teamService.ts';

export const governanceAndSafetyRouter = express.Router();

governanceAndSafetyRouter.get('/api/teams/:teamId/audit-log', async (req: Request, res: Response) => {
  try {
    const claims = getVerifiedSessionClaims(req);
    if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const limit = Number(req.query?.limit || 100);
    const result = await getTeamGovernanceAuditLog({
      callerSid: claims.sid,
      teamId: String(req.params.teamId || ''),
      limit: Number.isFinite(limit) ? limit : 100,
    });
    if (!result.ok) {
      res.status(result.status || 403).json({
        ok: false,
        error: result.error || 'Audit log permission required.',
      });
      return;
    }
    res.json({ ok: true, entries: result.entries || [] });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed loading audit log.',
    });
  }
});

governanceAndSafetyRouter.patch(
  '/api/teams/:teamId/members/:membershipId/contacts',
  async (req: Request, res: Response) => {
    try {
      const claims = getVerifiedSessionClaims(req);
      if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      const originUrl = resolveTrustedRequestOrigin(req);
      const result = await updateTeamMemberContacts({
        callerSid: claims.sid,
        teamId: String(req.params.teamId || ''),
        membershipId: String(req.params.membershipId || ''),
        originUrl,
        invitedEmail: req.body?.invitedEmail,
        invitedPhone: req.body?.invitedPhone,
        parentGuardianEmail: req.body?.parentGuardianEmail,
        guardians: req.body?.guardians,
        emergencyContact: req.body?.emergencyContact,
        coachPublicEmail: req.body?.coachPublicEmail,
        canManageMeetLinks:
          typeof req.body?.canManageMeetLinks === 'boolean'
            ? req.body.canManageMeetLinks
            : undefined,
      });
      if (!result.ok) {
        res.status(result.status || 400).json({
          ok: false,
          error: result.error || 'Unable to update contact details.',
        });
        return;
      }
      const teams = await listTeamsForUser(claims.sid, originUrl);
      res.json({ ok: true, team: result.summary, teams });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed updating contact details.',
      });
    }
  }
);

governanceAndSafetyRouter.post('/api/teams/:teamId/safety-alerts', async (req: Request, res: Response) => {
  try {
    const claims = getVerifiedSessionClaims(req);
    if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    const safetyRl = await checkDistributedRateLimitAsync(
      `safety_alert_u:${claims.sid}`,
      30,
      10 * 60 * 1000
    );
    if (!safetyRl.allowed) {
      res.setHeader('Retry-After', String(safetyRl.retryAfterSecs));
      res.status(429).json({
        ok: false,
        error: 'Too many safety alert submissions. Please try again shortly.',
        retryAfterSecs: safetyRl.retryAfterSecs,
      });
      return;
    }
    const originUrl = resolveTrustedRequestOrigin(req);
    const result = await recordGuardianSafetyAlert({
      callerSid: claims.sid,
      teamId: String(req.params.teamId || ''),
      targetMembershipId: String(req.body?.targetMembershipId || ''),
      category: req.body?.category || 'PAIN_FLAG',
      severity: req.body?.severity || 'CAUTION',
      summary: String(req.body?.summary || ''),
      painLocation: req.body?.painLocation ? String(req.body.painLocation) : undefined,
      originUrl,
    });
    if (!result.ok) {
      res.status(403).json({ ok: false, error: result.error || 'Unable to record safety alert.' });
      return;
    }
    const teams = await listTeamsForUser(claims.sid, originUrl);
    res.json({ ok: true, alert: result.alert, team: result.summary, teams });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed recording safety alert.',
    });
  }
});
