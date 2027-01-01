import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { getUserById } from '../authService.ts';
import { sanitizeTelemetryForCleanRoom } from '../cleanRoomFirewall.ts';
import { checkDistributedRateLimitAsync } from '../rateLimiter.ts';
import { isCanonicalAuthenticatedClaims } from '../securityUtils.ts';
import {
  getVerifiedSessionClaims,
  loadTenantVaultAsync,
  resolveSessionScopeKey,
  saveTenantVaultAsync,
} from '../sessionContext.ts';
import { resolveAthleteAgeTier } from '../../src/physiology/ageAndComplianceEngine.ts';
import { loadAthleteCloudState } from './athleteStateRouter.ts';
import type {
  TrainingPodMemberSnapshot,
  TrainingPodProp,
  TrainingPodRace,
  TrainingPodRecord,
} from '../../src/types.ts';

export const trainingPodsRouter = express.Router();

const MAX_PODS_PER_USER = 10;
const MAX_MEMBERS_PER_POD = 20;
const MAX_RACES_PER_POD = 24;
const MAX_PROPS_PER_POD = 80;
const ALLOWED_PROP_LABELS: ReadonlySet<TrainingPodProp['label']> = new Set([
  'Negative split',
  'Strong split',
  'Track PR',
  'Solid build',
]);

function sha256Short(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 28);
}

function podVaultKey(podId: string): string {
  return `pod_${sha256Short(podId)}`;
}

function inviteVaultKey(code: string): string {
  return `podinv_${sha256Short(code.toUpperCase())}`;
}

function userPodsVaultKey(ownerKey: string): string {
  return `podusr_${sha256Short(ownerKey)}`;
}

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function clampStr(raw: unknown, maxLen: number): string {
  return String(raw ?? '').trim().slice(0, maxLen);
}

function clampNum(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function validateHttpsUrlStrict(raw: unknown): { ok: true; url?: string } | { ok: false; error: string } {
  const str = String(raw ?? '').trim();
  if (!str) return { ok: true, url: undefined };
  if (str.length > 300) return { ok: false, error: 'URL must be 300 characters or fewer.' };
  if (!/^https:\/\//i.test(str)) {
    return { ok: false, error: 'External links must start with https://.' };
  }
  try {
    const parsed = new URL(str);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'External links must use https://.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Invalid external URL.' };
  }
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'AT'
  );
}

function resolveAuthenticatedPodOwner(req: Request): string | null {
  const claims = getVerifiedSessionClaims(req);
  if (!claims || !isCanonicalAuthenticatedClaims(claims)) return null;
  if (claims.sub && claims.sub.startsWith('usr_')) return claims.sub;
  const scope = resolveSessionScopeKey(req);
  return scope || null;
}

async function resolvePodAdultEligibility(
  req: Request
): Promise<{ allowed: true; userName: string } | { allowed: false; status: number; error: string }> {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    return { allowed: false, status: 401, error: 'Authentication required.' };
  }
  const claims = getVerifiedSessionClaims(req);
  const existingUser = claims?.sub?.startsWith('usr_')
    ? await getUserById(claims.sub).catch(() => null)
    : null;
  const cloudState = await loadAthleteCloudState(req).catch(() => null);
  const dob = existingUser?.birthMonthYear || cloudState?.athleteProfile?.birthMonthYear;
  if (!dob) {
    return {
      allowed: false,
      status: 403,
      error: 'Verify your birth month and year in Settings (18+) before joining Training Pods.',
    };
  }
  const tier = resolveAthleteAgeTier({ birthMonthYear: dob });
  if (tier.isMinorU18) {
    return {
      allowed: false,
      status: 403,
      error: 'Private Training Pods are restricted to adult 18+ accounts under MeetReady SafeSport policy.',
    };
  }
  const userName = clampStr(
    existingUser?.name || cloudState?.athleteProfile?.name || 'Athlete',
    60
  );
  return { allowed: true, userName };
}

function sanitizeRaceInput(raw: unknown): { ok: true; race: TrainingPodRace } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Invalid race payload.' };
  const obj = raw as Record<string, unknown>;
  const title = clampStr(obj.title, 80);
  if (title.length < 2) return { ok: false, error: 'Race title is required.' };
  const dateIso = clampStr(obj.dateIso, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return { ok: false, error: 'Race date must use YYYY-MM-DD format.' };
  }
  const regCheck = validateHttpsUrlStrict(obj.registrationUrl);
  if (!regCheck.ok) return regCheck;
  const resCheck = validateHttpsUrlStrict(obj.resultsUrl);
  if (!resCheck.ok) return resCheck;
  const racerHandles = Array.isArray(obj.racerHandles)
    ? obj.racerHandles
        .map((h) => clampStr(h, 32).replace(/[^a-zA-Z0-9_-]/g, ''))
        .filter(Boolean)
        .slice(0, MAX_MEMBERS_PER_POD)
    : [];
  return {
    ok: true,
    race: {
      id: clampStr(obj.id, 40) || `race_${crypto.randomBytes(6).toString('hex')}`,
      title,
      dateIso,
      distanceLabel: clampStr(obj.distanceLabel || '5K', 24),
      ...(regCheck.url ? { registrationUrl: regCheck.url } : {}),
      ...(resCheck.url ? { resultsUrl: resCheck.url } : {}),
      racerHandles,
    },
  };
}

trainingPodsRouter.get('/api/pods', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const rl = await checkDistributedRateLimitAsync(`pods_read:${ownerKey}`, 60, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many requests.' });
    return;
  }
  const elig = await resolvePodAdultEligibility(req);
  if (!elig.allowed) {
    res.status(elig.status).json({ error: elig.error, isMinorU18: elig.status === 403 && elig.error.includes('U18') });
    return;
  }
  const ids = (await loadTenantVaultAsync<string[]>(userPodsVaultKey(ownerKey), [])) || [];
  const pods: TrainingPodRecord[] = [];
  for (const id of ids.slice(0, MAX_PODS_PER_USER)) {
    const rec = await loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(id), null);
    if (rec && rec.members.some((m) => m.memberId === ownerKey)) {
      pods.push(rec);
    }
  }
  res.json({ ok: true, pods });
});

trainingPodsRouter.post('/api/pods', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const rl = await checkDistributedRateLimitAsync(`pods_write:${ownerKey}`, 20, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many pod updates.' });
    return;
  }
  const elig = await resolvePodAdultEligibility(req);
  if (!elig.allowed) {
    res.status(elig.status).json({ error: elig.error });
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const name = clampStr(body.name, 72);
  if (name.length < 3) {
    res.status(400).json({ error: 'Pod name must be at least 3 characters.' });
    return;
  }
  const ids = (await loadTenantVaultAsync<string[]>(userPodsVaultKey(ownerKey), [])) || [];
  if (ids.length >= MAX_PODS_PER_USER) {
    res.status(400).json({ error: `Maximum of ${MAX_PODS_PER_USER} Training Pods reached.` });
    return;
  }

  const targetRaces: TrainingPodRace[] = [];
  if (Array.isArray(body.targetRaces)) {
    for (const r of body.targetRaces.slice(0, MAX_RACES_PER_POD)) {
      const checked = sanitizeRaceInput(r);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      targetRaces.push(checked.race);
    }
  }

  const podId = `pod_${crypto.randomBytes(8).toString('hex')}`;
  const inviteCode = generateInviteCode();
  const nowIso = new Date().toISOString();
  const creatorMember: TrainingPodMemberSnapshot = {
    memberId: ownerKey,
    displayName: elig.userName,
    initials: initialsOf(elig.userName),
    weeklyMiles: 0,
    zoneLowPct: 75,
    zoneModPct: 15,
    zoneHighPct: 10,
    updatedAt: nowIso,
  };
  const record: TrainingPodRecord = {
    podId,
    name,
    description: clampStr(body.description, 160) || undefined,
    inviteCode,
    createdByUserId: ownerKey,
    createdAt: nowIso,
    targetRaces,
    members: [creatorMember],
    props: [],
  };

  await saveTenantVaultAsync(podVaultKey(podId), record);
  await saveTenantVaultAsync(inviteVaultKey(inviteCode), { podId });
  await saveTenantVaultAsync(userPodsVaultKey(ownerKey), [...ids, podId]);
  res.status(201).json({ ok: true, pod: record });
});

trainingPodsRouter.post('/api/pods/join', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const elig = await resolvePodAdultEligibility(req);
  if (!elig.allowed) {
    res.status(elig.status).json({ error: elig.error });
    return;
  }
  const code = clampStr((req.body as Record<string, unknown>)?.inviteCode, 16).toUpperCase();
  if (code.length < 6) {
    res.status(400).json({ error: 'Valid invite code is required.' });
    return;
  }
  const lookup = await loadTenantVaultAsync<{ podId: string } | null>(inviteVaultKey(code), null);
  if (!lookup?.podId) {
    res.status(404).json({ error: 'Training Pod invite code not found.' });
    return;
  }
  const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(lookup.podId), null);
  if (!pod) {
    res.status(404).json({ error: 'Training Pod no longer exists.' });
    return;
  }
  if (!pod.members.some((m) => m.memberId === ownerKey)) {
    if (pod.members.length >= MAX_MEMBERS_PER_POD) {
      res.status(400).json({ error: `Training Pod is full (max ${MAX_MEMBERS_PER_POD} athletes).` });
      return;
    }
    pod.members.push({
      memberId: ownerKey,
      displayName: elig.userName,
      initials: initialsOf(elig.userName),
      weeklyMiles: 0,
      zoneLowPct: 75,
      zoneModPct: 15,
      zoneHighPct: 10,
      updatedAt: new Date().toISOString(),
    });
    await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
  }
  const ids = (await loadTenantVaultAsync<string[]>(userPodsVaultKey(ownerKey), [])) || [];
  if (!ids.includes(pod.podId)) {
    await saveTenantVaultAsync(userPodsVaultKey(ownerKey), [...ids.slice(0, MAX_PODS_PER_USER - 1), pod.podId]);
  }
  res.json({ ok: true, pod });
});

trainingPodsRouter.post('/api/pods/:podId/races', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const elig = await resolvePodAdultEligibility(req);
  if (!elig.allowed) {
    res.status(elig.status).json({ error: elig.error });
    return;
  }
  const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(req.params.podId), null);
  if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
    res.status(404).json({ error: 'Training Pod not found.' });
    return;
  }
  const checked = sanitizeRaceInput(req.body);
  if (!checked.ok) {
    res.status(400).json({ error: checked.error });
    return;
  }
  const idx = pod.targetRaces.findIndex((r) => r.id === checked.race.id);
  if (idx >= 0) pod.targetRaces[idx] = checked.race;
  else pod.targetRaces = [...pod.targetRaces.slice(-(MAX_RACES_PER_POD - 1)), checked.race];
  await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
  res.json({ ok: true, pod });
});

trainingPodsRouter.post('/api/pods/:podId/props', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const elig = await resolvePodAdultEligibility(req);
  if (!elig.allowed) {
    res.status(elig.status).json({ error: elig.error });
    return;
  }
  const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(req.params.podId), null);
  if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
    res.status(404).json({ error: 'Training Pod not found.' });
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const label = String(body.label || '') as TrainingPodProp['label'];
  if (!ALLOWED_PROP_LABELS.has(label)) {
    res.status(400).json({ error: 'Unsupported stamp label.' });
    return;
  }
  const toMemberId = clampStr(body.toMemberId, 64);
  const targetMember = pod.members.find((m) => m.memberId === toMemberId);
  if (!targetMember) {
    res.status(404).json({ error: 'Recipient not in this pod.' });
    return;
  }
  const prop: TrainingPodProp = {
    id: `prp_${crypto.randomBytes(5).toString('hex')}`,
    fromName: elig.userName,
    toMemberId,
    label,
    createdAt: new Date().toISOString(),
  };
  pod.props = [...pod.props.slice(-(MAX_PROPS_PER_POD - 1)), prop];
  targetMember.latestStamp = label;
  await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
  res.json({ ok: true, pod });
});

trainingPodsRouter.post('/api/pods/:podId/sync-snapshot', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const elig = await resolvePodAdultEligibility(req);
  if (!elig.allowed) {
    res.status(elig.status).json({ error: elig.error });
    return;
  }
  const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(req.params.podId), null);
  if (!pod) {
    res.status(404).json({ error: 'Training Pod not found.' });
    return;
  }
  const member = pod.members.find((m) => m.memberId === ownerKey);
  if (!member) {
    res.status(403).json({ error: 'Join this pod before syncing telemetry.' });
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  // Enforce Strava §5.3 clean-room stripping: 0 Strava records & 0 GPS coords ever persisted
  const cleanCheck = sanitizeTelemetryForCleanRoom(
    { activities: Array.isArray(body.activities) ? body.activities : [] },
    { requireFirstPartyProvenance: true, forceZeroWeight: true }
  );
  const stravaExcluded = cleanCheck.stravaRecordsFiltered || 0;

  member.weeklyMiles = Math.round(clampNum(body.weeklyMiles, 0, 400, 0) * 10) / 10;
  member.zoneLowPct = Math.round(clampNum(body.zoneLowPct, 0, 100, 75));
  member.zoneModPct = Math.round(clampNum(body.zoneModPct, 0, 100, 15));
  member.zoneHighPct = Math.max(0, 100 - member.zoneLowPct - member.zoneModPct);
  if (typeof body.publicHandle === 'string' && /^[a-z0-9-]{3,32}$/i.test(body.publicHandle.trim())) {
    member.publicHandle = body.publicHandle.trim().toLowerCase();
  }
  if (typeof body.wmaBestPct === 'number' && Number.isFinite(body.wmaBestPct)) {
    member.wmaBestPct = Math.round(clampNum(body.wmaBestPct, 20, 110) * 10) / 10;
  }
  if (typeof body.consistencyWeeks === 'number' && Number.isFinite(body.consistencyWeeks)) {
    member.consistencyWeeks = Math.round(clampNum(body.consistencyWeeks, 0, 1000));
  }
  if (typeof body.durabilityDriftPct === 'number' && Number.isFinite(body.durabilityDriftPct)) {
    member.durabilityDriftPct = Math.round(clampNum(body.durabilityDriftPct, -10, 40) * 10) / 10;
  }
  if (Array.isArray(body.sharedWorkoutSplitsSecs)) {
    member.sharedWorkoutSplitsSecs = body.sharedWorkoutSplitsSecs
      .map((s) => clampNum(s, 30, 1800, 0))
      .filter((s) => s > 0)
      .slice(0, 12);
  }
  if (Array.isArray(body.recentRaces)) {
    member.recentRaces = body.recentRaces.slice(0, 10).map((r) => {
      const ro = (r || {}) as Record<string, unknown>;
      return {
        eventKey: clampStr(ro.eventKey, 40),
        eventName: clampStr(ro.eventName, 80),
        dateIso: clampStr(ro.dateIso, 10),
        distanceMeters: clampNum(ro.distanceMeters, 100, 200_000),
        timeSecs: clampNum(ro.timeSecs, 10, 86_400),
        displayTime: clampStr(ro.displayTime, 16),
        isOfficialFat: Boolean(ro.isOfficialFat),
      };
    });
  }
  member.updatedAt = new Date().toISOString();
  await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
  res.json({ ok: true, pod, stravaRecordsExcluded: stravaExcluded });
});

trainingPodsRouter.delete('/api/pods/:podId/leave', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(req.params.podId), null);
  if (pod) {
    pod.members = pod.members.filter((m) => m.memberId !== ownerKey);
    await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
  }
  const ids = (await loadTenantVaultAsync<string[]>(userPodsVaultKey(ownerKey), [])) || [];
  await saveTenantVaultAsync(
    userPodsVaultKey(ownerKey),
    ids.filter((id) => id !== req.params.podId)
  );
  res.json({ ok: true });
});
