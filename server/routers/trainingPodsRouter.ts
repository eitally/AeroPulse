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
import { isSafePublicHttpsUrl } from '../../src/utils/liveTimingUrl.ts';
import { loadAthleteCloudState } from './athleteStateRouter.ts';
import type {
  CraftBadgeEmblemKind,
  CraftBadgeTier,
  TrainingPodCelebration,
  TrainingPodCelebrationComment,
  TrainingPodCelebrationKind,
  TrainingPodChatMessage,
  TrainingPodCheerKind,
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
const MAX_CELEBRATIONS_PER_POD = 60;
const MAX_COMMENTS_PER_CELEBRATION = 50;
const MAX_CHAT_MESSAGES_PER_POD = 120;
const ALLOWED_PROP_LABELS: ReadonlySet<TrainingPodProp['label']> = new Set([
  'Negative split',
  'Strong split',
  'Track PR',
  'Solid build',
]);
const ALLOWED_CELEBRATION_KINDS: ReadonlySet<TrainingPodCelebrationKind> = new Set([
  'BADGE_UNLOCK',
  'BADGE_TIER_UP',
  'PR_MARK',
  'MILESTONE',
]);
const ALLOWED_CHEER_KINDS: ReadonlySet<TrainingPodCheerKind> = new Set([
  'KUDOS',
  'FIRE',
  'CLAP',
  'TROPHY',
]);
const ALLOWED_EMBLEM_KINDS: ReadonlySet<CraftBadgeEmblemKind> = new Set([
  'SUN_RISE',
  'CHEVRON_DOWN',
  'BARS_ASCEND',
  'RAIN_HATCH',
  'OVAL_RING',
  'COMEBACK_LINE',
  'FOUR_QUAD',
  'COMPASS_GRID',
  'SPLIT_DOTS',
  'MOUNTAIN_PEAK',
  'CLOCK_DIAL',
  'STAR_MARK',
  'SHOES_STEP',
  'WAVE_POOL',
  'IRON_BAR',
  'TROPHY_PR',
  'BOLT_PEAK',
]);

function sanitizeSocialText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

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

const ALLOWED_PULSE_REACTIONS: ReadonlySet<string> = new Set([
  'Smooth splits',
  'Tough grind',
  'Big PR',
  '',
]);
const MAX_PULSE_REACTIONS_PER_POD = 200;
const MAX_OTL_ENTRIES_PER_DAY = 120;

function onTheLineVaultKey(scope: string, dateIso: string): string {
  return `otl_day_${sha256Short(scope)}_${dateIso}`;
}

function sanitizeDateIso(raw: unknown): string {
  const s = String(raw ?? '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return new Date().toISOString().slice(0, 10);
}

export function validateHttpsUrlStrict(raw: unknown): { ok: true; url?: string } | { ok: false; error: string } {
  const str = String(raw ?? '').trim();
  if (!str) return { ok: true, url: undefined };
  if (str.length > 300) return { ok: false, error: 'URL must be 300 characters or fewer.' };
  if (!/^https:\/\//i.test(str)) {
    return { ok: false, error: 'External links must start with https://.' };
  }
  if (!isSafePublicHttpsUrl(str)) {
    return { ok: false, error: 'External links must be public https:// URLs without private hosts or credentials.' };
  }
  try {
    return { ok: true, url: new URL(str).toString() };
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
  const loaded = await Promise.all(
    ids.slice(0, MAX_PODS_PER_USER).map((id) =>
      loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(id), null)
    )
  );
  const pods = loaded.filter(
    (rec): rec is TrainingPodRecord => Boolean(rec && rec.members.some((m) => m.memberId === ownerKey))
  );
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
    celebrations: [],
    messages: [],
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
  const rl = await checkDistributedRateLimitAsync(`pods_join:${ownerKey}`, 10, 600_000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSecs));
    res.status(429).json({ error: 'Too many join attempts. Please wait a few minutes.' });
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
  const rl = await checkDistributedRateLimitAsync(`pods_races:${ownerKey}`, 30, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many race updates.' });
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
  const rl = await checkDistributedRateLimitAsync(`pods_props:${ownerKey}`, 30, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many reactions sent.' });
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
  const rl = await checkDistributedRateLimitAsync(`pods_sync:${ownerKey}`, 30, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many sync updates.' });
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
  const rl = await checkDistributedRateLimitAsync(`pods_leave:${ownerKey}`, 20, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many requests.' });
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

/**
 * Live Today Social Pulse & On-the-Line read endpoint.
 * Strictly SafeSport-safe: U18 / unverified accounts never receive adult pod member lists,
 * and zero Strava telemetry or GPS coords are returned.
 */
trainingPodsRouter.get('/api/today/social-pulse', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }
  const rl = await checkDistributedRateLimitAsync(`today_pulse_read:${ownerKey}`, 60, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ ok: false, error: 'Too many requests.' });
    return;
  }
  const dateIso = sanitizeDateIso(req.query.date);
  const ownerHash = sha256Short(ownerKey);
  const elig = await resolvePodAdultEligibility(req);

  let primaryPod: TrainingPodRecord | null = null;
  if (elig.allowed) {
    const ids = (await loadTenantVaultAsync<string[]>(userPodsVaultKey(ownerKey), [])) || [];
    const loaded = await Promise.all(
      ids.slice(0, MAX_PODS_PER_USER).map((id) =>
        loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(id), null)
      )
    );
    primaryPod =
      loaded.find((p) => p && p.members.some((m) => m.memberId === ownerKey)) || null;
  }

  const otlScope = primaryPod ? `pod:${primaryPod.podId}` : `user:${ownerKey}`;
  const otlHashes =
    (await loadTenantVaultAsync<string[]>(onTheLineVaultKey(otlScope, dateIso), [])) || [];
  const committed = otlHashes.includes(ownerHash);
  const totalCount = primaryPod ? Math.max(primaryPod.members.length, otlHashes.length) : 1;

  if (!primaryPod) {
    res.json({
      ok: true,
      isAdultPodEligible: elig.allowed,
      podId: null,
      pulseMembers: [],
      myReactions: {},
      onTheLine: { committed, completedCount: otlHashes.length, totalCount },
    });
    return;
  }

  const myReactions: Record<string, string> = {};
  const prefix = `${ownerKey}:`;
  for (const [k, v] of Object.entries(primaryPod.pulseReactions || {})) {
    if (k.startsWith(prefix) && typeof v === 'string' && v) {
      myReactions[k.slice(prefix.length)] = v;
    }
  }

  const pulseMembers = primaryPod.members
    .filter((m) => m.memberId !== ownerKey)
    .slice(0, 12)
    .map((m) => {
      const tone: 'easy' | 'hard' | 'bike' | 'race' =
        m.latestStamp === 'Track PR'
          ? 'race'
          : m.latestStamp === 'Negative split' || m.latestStamp === 'Strong split'
            ? 'hard'
            : 'easy';
      return {
        memberId: m.memberId,
        displayName: m.displayName,
        initials: m.initials,
        tone,
        stamp: m.latestStamp || 'Active this week',
        summaryLine: `${m.weeklyMiles.toFixed(1)} mi this week · ${m.zoneLowPct}% easy`,
        workoutTitle: primaryPod?.sharedWorkoutTitle || 'Easy Aerobic Loop + Strides',
        workoutSyntax:
          'Warmup\n- 10m 70% pace\n\nMain Set\n- 30m 78% pace\n- 4x 20s 118% pace\n- 4x 40s 65% pace\n\nCooldown\n- 8m 68% pace',
        splitsSummary:
          Array.isArray(m.sharedWorkoutSplitsSecs) && m.sharedWorkoutSplitsSecs.length > 0
            ? m.sharedWorkoutSplitsSecs.map((s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`).join(' · ')
            : `${m.zoneLowPct}% Z1–Z2 · ${m.zoneHighPct}% hard`,
        timeAgo: 'Today',
        hasUnread: Boolean(m.latestStamp),
      };
    });

  res.json({
    ok: true,
    isAdultPodEligible: true,
    podId: primaryPod.podId,
    pulseMembers,
    myReactions,
    onTheLine: { committed, completedCount: otlHashes.length, totalCount },
  });
});

trainingPodsRouter.post('/api/pods/:podId/pulse-reaction', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }
  const rl = await checkDistributedRateLimitAsync(`pods_pulse_rx:${ownerKey}`, 30, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ ok: false, error: 'Too many reactions.' });
    return;
  }
  const elig = await resolvePodAdultEligibility(req);
  if (!elig.allowed) {
    res.status(elig.status).json({ ok: false, error: elig.error });
    return;
  }
  const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(req.params.podId), null);
  if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
    res.status(404).json({ ok: false, error: 'Training Pod not found.' });
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const targetMemberId = clampStr(body.targetMemberId, 64);
  const reaction = String(body.reaction ?? '').trim();
  if (!ALLOWED_PULSE_REACTIONS.has(reaction)) {
    res.status(400).json({ ok: false, error: 'Unsupported trackside reaction.' });
    return;
  }
  const target = pod.members.find((m) => m.memberId === targetMemberId);
  if (!target) {
    res.status(404).json({ ok: false, error: 'Recipient not in this pod.' });
    return;
  }

  const nextMap: Record<string, string> = { ...(pod.pulseReactions || {}) };
  const mapKey = `${ownerKey}:${targetMemberId}`;
  if (!reaction) {
    delete nextMap[mapKey];
  } else {
    nextMap[mapKey] = reaction;
    target.latestStamp = reaction;
  }
  const keys = Object.keys(nextMap);
  if (keys.length > MAX_PULSE_REACTIONS_PER_POD) {
    for (const drop of keys.slice(0, keys.length - MAX_PULSE_REACTIONS_PER_POD)) {
      delete nextMap[drop];
    }
  }
  pod.pulseReactions = nextMap;
  await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
  res.json({ ok: true, targetMemberId, reaction });
});

trainingPodsRouter.post('/api/today/on-the-line', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }
  const rl = await checkDistributedRateLimitAsync(`today_otl:${ownerKey}`, 30, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ ok: false, error: 'Too many check-in toggles.' });
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const dateIso = sanitizeDateIso(body.date);
  const committed = Boolean(body.committed);
  const ownerHash = sha256Short(ownerKey);

  // Scope to adult primary pod if eligible & member; otherwise private personal check-in
  const elig = await resolvePodAdultEligibility(req);
  let primaryPod: TrainingPodRecord | null = null;
  if (elig.allowed) {
    const ids = (await loadTenantVaultAsync<string[]>(userPodsVaultKey(ownerKey), [])) || [];
    const loaded = await Promise.all(
      ids.slice(0, MAX_PODS_PER_USER).map((id) =>
        loadTenantVaultAsync<TrainingPodRecord | null>(podVaultKey(id), null)
      )
    );
    primaryPod =
      loaded.find((p) => p && p.members.some((m) => m.memberId === ownerKey)) || null;
  }

  const scope = primaryPod ? `pod:${primaryPod.podId}` : `user:${ownerKey}`;
  const key = onTheLineVaultKey(scope, dateIso);
  const current = (await loadTenantVaultAsync<string[]>(key, [])) || [];
  const nextSet = new Set(current.filter((h) => typeof h === 'string' && h.length > 0));
  if (committed) nextSet.add(ownerHash);
  else nextSet.delete(ownerHash);
  const nextList = [...nextSet].slice(-MAX_OTL_ENTRIES_PER_DAY);
  await saveTenantVaultAsync(key, nextList);

  const totalCount = primaryPod ? Math.max(primaryPod.members.length, nextList.length) : 1;
  res.json({
    ok: true,
    date: dateIso,
    committed,
    completedCount: nextList.length,
    totalCount,
  });
});

// ── Badge & PR Celebrations + Pod Crew Chat (Adult 18+ Clean-Room) ───────────

trainingPodsRouter.post('/api/pods/:podId/celebrations', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const rl = await checkDistributedRateLimitAsync(`pods_celebrate:${ownerKey}`, 30, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many celebrations posted.' });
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
  const member = pod.members.find((m) => m.memberId === ownerKey)!;
  const body = (req.body || {}) as Record<string, unknown>;
  const kindRaw = String(body.kind || 'BADGE_UNLOCK') as TrainingPodCelebrationKind;
  if (!ALLOWED_CELEBRATION_KINDS.has(kindRaw)) {
    res.status(400).json({ error: 'Unsupported celebration kind.' });
    return;
  }
  const badgeName = sanitizeSocialText(body.badgeName, 80);
  if (badgeName.length < 2) {
    res.status(400).json({ error: 'Badge or milestone name must be at least 2 characters.' });
    return;
  }
  const badgeId = sanitizeSocialText(body.badgeId, 64) || undefined;
  const emblemRaw = typeof body.emblemKind === 'string' ? body.emblemKind.trim() : '';
  const emblemKind =
    emblemRaw && ALLOWED_EMBLEM_KINDS.has(emblemRaw as CraftBadgeEmblemKind)
      ? (emblemRaw as CraftBadgeEmblemKind)
      : undefined;
  const accentRaw = typeof body.accentHex === 'string' ? body.accentHex.trim() : '';
  const accentHex = /^#[0-9a-fA-F]{6}$/.test(accentRaw) ? accentRaw : undefined;
  const tier =
    typeof body.tier === 'number' && Number.isFinite(body.tier)
      ? (Math.max(0, Math.min(5, Math.round(body.tier))) as CraftBadgeTier)
      : undefined;
  const tierLabel = sanitizeSocialText(body.tierLabel, 32) || undefined;
  const metricHighlight = sanitizeSocialText(body.metricHighlight, 64) || undefined;
  const note = sanitizeSocialText(body.note, 240) || undefined;

  const currentList: TrainingPodCelebration[] = Array.isArray(pod.celebrations)
    ? pod.celebrations
    : [];

  // Idempotent update if same member shares same badgeId + tier
  const existingIdx = badgeId
    ? currentList.findIndex(
        (c) => c.memberId === ownerKey && c.badgeId === badgeId && c.tier === tier
      )
    : -1;

  const nowIso = new Date().toISOString();
  let celebration: TrainingPodCelebration;
  let statusCode = 201;

  if (existingIdx >= 0) {
    celebration = {
      ...currentList[existingIdx],
      ...(note !== undefined ? { note } : {}),
      ...(metricHighlight !== undefined ? { metricHighlight } : {}),
      ...(tierLabel !== undefined ? { tierLabel } : {}),
    };
    currentList[existingIdx] = celebration;
    pod.celebrations = currentList;
    statusCode = 200;
  } else {
    celebration = {
      id: `cel_${crypto.randomBytes(6).toString('hex')}`,
      memberId: ownerKey,
      memberName: member.displayName || elig.userName,
      memberInitials: member.initials || initialsOf(elig.userName),
      ...(member.publicHandle ? { memberHandle: member.publicHandle } : {}),
      kind: kindRaw,
      ...(badgeId ? { badgeId } : {}),
      badgeName,
      ...(emblemKind ? { emblemKind } : {}),
      ...(accentHex ? { accentHex } : {}),
      ...(tier !== undefined ? { tier } : {}),
      ...(tierLabel ? { tierLabel } : {}),
      ...(metricHighlight ? { metricHighlight } : {}),
      ...(note ? { note } : {}),
      createdAt: nowIso,
      cheers: [],
      comments: [],
    };
    pod.celebrations = [celebration, ...currentList].slice(0, MAX_CELEBRATIONS_PER_POD);
  }

  if (emblemKind && accentHex) {
    member.recentBadgeHighlight = {
      badgeId: badgeId || celebration.id,
      badgeName,
      emblemKind,
      accentHex,
      ...(tier !== undefined ? { tier } : {}),
      ...(tierLabel ? { tierLabel } : {}),
      ...(metricHighlight ? { metricHighlight } : {}),
      unlockedAtIso: nowIso,
    };
  }
  member.latestStamp = kindRaw === 'PR_MARK' ? 'Track PR' : badgeName.slice(0, 24);
  member.updatedAt = nowIso;

  await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
  res.status(statusCode).json({ ok: true, celebration, pod });
});

trainingPodsRouter.post(
  '/api/pods/:podId/celebrations/:celebrationId/cheer',
  async (req: Request, res: Response) => {
    const ownerKey = resolveAuthenticatedPodOwner(req);
    if (!ownerKey) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rl = await checkDistributedRateLimitAsync(`pods_cheer:${ownerKey}`, 60, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many reactions sent.' });
      return;
    }
    const elig = await resolvePodAdultEligibility(req);
    if (!elig.allowed) {
      res.status(elig.status).json({ error: elig.error });
      return;
    }
    const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(
      podVaultKey(req.params.podId),
      null
    );
    if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
      res.status(404).json({ error: 'Training Pod not found.' });
      return;
    }
    const member = pod.members.find((m) => m.memberId === ownerKey)!;
    const celebrations = Array.isArray(pod.celebrations) ? pod.celebrations : [];
    const celebration = celebrations.find((c) => c.id === req.params.celebrationId);
    if (!celebration) {
      res.status(404).json({ error: 'Celebration not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const kind = String(body.kind || 'KUDOS').toUpperCase() as TrainingPodCheerKind;
    if (!ALLOWED_CHEER_KINDS.has(kind)) {
      res.status(400).json({ error: 'Unsupported cheer kind.' });
      return;
    }
    const cheers = Array.isArray(celebration.cheers) ? [...celebration.cheers] : [];
    const existingIdx = cheers.findIndex((ch) => ch.memberId === ownerKey);
    if (existingIdx >= 0 && cheers[existingIdx].kind === kind) {
      cheers.splice(existingIdx, 1);
    } else if (existingIdx >= 0) {
      cheers[existingIdx] = {
        memberId: ownerKey,
        displayName: member.displayName || elig.userName,
        kind,
        createdAt: new Date().toISOString(),
      };
    } else {
      cheers.push({
        memberId: ownerKey,
        displayName: member.displayName || elig.userName,
        kind,
        createdAt: new Date().toISOString(),
      });
    }
    celebration.cheers = cheers;
    pod.celebrations = celebrations;
    await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
    res.json({ ok: true, celebration, pod });
  }
);

trainingPodsRouter.post(
  '/api/pods/:podId/celebrations/:celebrationId/comments',
  async (req: Request, res: Response) => {
    const ownerKey = resolveAuthenticatedPodOwner(req);
    if (!ownerKey) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rl = await checkDistributedRateLimitAsync(`pods_cel_comment:${ownerKey}`, 40, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many comments sent.' });
      return;
    }
    const elig = await resolvePodAdultEligibility(req);
    if (!elig.allowed) {
      res.status(elig.status).json({ error: elig.error });
      return;
    }
    const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(
      podVaultKey(req.params.podId),
      null
    );
    if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
      res.status(404).json({ error: 'Training Pod not found.' });
      return;
    }
    const member = pod.members.find((m) => m.memberId === ownerKey)!;
    const celebrations = Array.isArray(pod.celebrations) ? pod.celebrations : [];
    const celebration = celebrations.find((c) => c.id === req.params.celebrationId);
    if (!celebration) {
      res.status(404).json({ error: 'Celebration not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const text = sanitizeSocialText(body.text, 300);
    if (text.length < 1) {
      res.status(400).json({ error: 'Comment cannot be empty.' });
      return;
    }
    const comment: TrainingPodCelebrationComment = {
      id: `cmt_${crypto.randomBytes(6).toString('hex')}`,
      authorMemberId: ownerKey,
      authorName: member.displayName || elig.userName,
      authorInitials: member.initials || initialsOf(elig.userName),
      ...(member.publicHandle ? { authorHandle: member.publicHandle } : {}),
      text,
      createdAt: new Date().toISOString(),
    };
    const nextComments = [...(celebration.comments || []), comment].slice(
      -MAX_COMMENTS_PER_CELEBRATION
    );
    celebration.comments = nextComments;
    pod.celebrations = celebrations;
    await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
    res.status(201).json({ ok: true, comment, pod });
  }
);

trainingPodsRouter.delete(
  '/api/pods/:podId/celebrations/:celebrationId/comments/:commentId',
  async (req: Request, res: Response) => {
    const ownerKey = resolveAuthenticatedPodOwner(req);
    if (!ownerKey) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rl = await checkDistributedRateLimitAsync(`pods_cel_cmt_del:${ownerKey}`, 30, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const elig = await resolvePodAdultEligibility(req);
    if (!elig.allowed) {
      res.status(elig.status).json({ error: elig.error });
      return;
    }
    const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(
      podVaultKey(req.params.podId),
      null
    );
    if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
      res.status(404).json({ error: 'Training Pod not found.' });
      return;
    }
    const celebrations = Array.isArray(pod.celebrations) ? pod.celebrations : [];
    const celebration = celebrations.find((c) => c.id === req.params.celebrationId);
    if (!celebration) {
      res.status(404).json({ error: 'Celebration not found.' });
      return;
    }
    const comments = Array.isArray(celebration.comments) ? celebration.comments : [];
    const target = comments.find((c) => c.id === req.params.commentId);
    if (!target) {
      res.status(404).json({ error: 'Comment not found.' });
      return;
    }
    if (target.authorMemberId !== ownerKey && pod.createdByUserId !== ownerKey) {
      res.status(403).json({ error: 'Only the comment author or pod creator can delete this comment.' });
      return;
    }
    celebration.comments = comments.filter((c) => c.id !== req.params.commentId);
    pod.celebrations = celebrations;
    await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
    res.json({ ok: true, pod });
  }
);

trainingPodsRouter.get('/api/pods/:podId/chat', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const rl = await checkDistributedRateLimitAsync(`pods_chat_read:${ownerKey}`, 90, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many requests.' });
    return;
  }
  const elig = await resolvePodAdultEligibility(req);
  if (!elig.allowed) {
    res.status(elig.status).json({ error: elig.error });
    return;
  }
  const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(
    podVaultKey(req.params.podId),
    null
  );
  if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
    res.status(404).json({ error: 'Training Pod not found.' });
    return;
  }
  res.json({
    ok: true,
    messages: Array.isArray(pod.messages) ? pod.messages : [],
    celebrations: Array.isArray(pod.celebrations) ? pod.celebrations : [],
  });
});

trainingPodsRouter.post('/api/pods/:podId/chat', async (req: Request, res: Response) => {
  const ownerKey = resolveAuthenticatedPodOwner(req);
  if (!ownerKey) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const rl = await checkDistributedRateLimitAsync(`pods_chat_send:${ownerKey}`, 45, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many messages sent.' });
    return;
  }
  const elig = await resolvePodAdultEligibility(req);
  if (!elig.allowed) {
    res.status(elig.status).json({ error: elig.error });
    return;
  }
  const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(
    podVaultKey(req.params.podId),
    null
  );
  if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
    res.status(404).json({ error: 'Training Pod not found.' });
    return;
  }
  const member = pod.members.find((m) => m.memberId === ownerKey)!;
  const body = (req.body || {}) as Record<string, unknown>;
  const text = sanitizeSocialText(body.text, 500);
  if (text.length < 1) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const currentMessages: TrainingPodChatMessage[] = Array.isArray(pod.messages) ? pod.messages : [];
  const currentCelebrations: TrainingPodCelebration[] = Array.isArray(pod.celebrations)
    ? pod.celebrations
    : [];

  let replyToId: string | undefined;
  let replyToAuthor: string | undefined;
  let replyToExcerpt: string | undefined;
  const rawReplyId = sanitizeSocialText(body.replyToId, 48);
  if (rawReplyId) {
    const parent = currentMessages.find((m) => m.id === rawReplyId);
    if (parent) {
      replyToId = parent.id;
      replyToAuthor = parent.authorName;
      replyToExcerpt = parent.text.slice(0, 80);
    }
  }

  let celebrationRefId: string | undefined;
  const rawCelId = sanitizeSocialText(body.celebrationRefId, 48);
  if (rawCelId && currentCelebrations.some((c) => c.id === rawCelId)) {
    celebrationRefId = rawCelId;
  }

  const message: TrainingPodChatMessage = {
    id: `msg_${crypto.randomBytes(6).toString('hex')}`,
    authorMemberId: ownerKey,
    authorName: member.displayName || elig.userName,
    authorInitials: member.initials || initialsOf(elig.userName),
    ...(member.publicHandle ? { authorHandle: member.publicHandle } : {}),
    text,
    ...(replyToId ? { replyToId, replyToAuthor, replyToExcerpt } : {}),
    ...(celebrationRefId ? { celebrationRefId } : {}),
    reactions: {},
    createdAt: new Date().toISOString(),
  };

  pod.messages = [...currentMessages, message].slice(-MAX_CHAT_MESSAGES_PER_POD);
  await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
  res.status(201).json({ ok: true, message, pod });
});

trainingPodsRouter.post(
  '/api/pods/:podId/chat/:messageId/react',
  async (req: Request, res: Response) => {
    const ownerKey = resolveAuthenticatedPodOwner(req);
    if (!ownerKey) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rl = await checkDistributedRateLimitAsync(`pods_chat_rx:${ownerKey}`, 60, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many reactions.' });
      return;
    }
    const elig = await resolvePodAdultEligibility(req);
    if (!elig.allowed) {
      res.status(elig.status).json({ error: elig.error });
      return;
    }
    const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(
      podVaultKey(req.params.podId),
      null
    );
    if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
      res.status(404).json({ error: 'Training Pod not found.' });
      return;
    }
    const messages = Array.isArray(pod.messages) ? pod.messages : [];
    const message = messages.find((m) => m.id === req.params.messageId);
    if (!message) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const kind = String(body.kind || 'KUDOS').toUpperCase() as TrainingPodCheerKind;
    if (!ALLOWED_CHEER_KINDS.has(kind)) {
      res.status(400).json({ error: 'Unsupported reaction kind.' });
      return;
    }
    const reactions: Record<string, string[]> = { ...(message.reactions || {}) };
    const existing = new Set(Array.isArray(reactions[kind]) ? reactions[kind] : []);
    if (existing.has(ownerKey)) existing.delete(ownerKey);
    else existing.add(ownerKey);
    if (existing.size > 0) reactions[kind] = [...existing];
    else delete reactions[kind];
    message.reactions = reactions;
    pod.messages = messages;
    await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
    res.json({ ok: true, message, pod });
  }
);

trainingPodsRouter.delete(
  '/api/pods/:podId/chat/:messageId',
  async (req: Request, res: Response) => {
    const ownerKey = resolveAuthenticatedPodOwner(req);
    if (!ownerKey) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rl = await checkDistributedRateLimitAsync(`pods_chat_del:${ownerKey}`, 30, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const elig = await resolvePodAdultEligibility(req);
    if (!elig.allowed) {
      res.status(elig.status).json({ error: elig.error });
      return;
    }
    const pod = await loadTenantVaultAsync<TrainingPodRecord | null>(
      podVaultKey(req.params.podId),
      null
    );
    if (!pod || !pod.members.some((m) => m.memberId === ownerKey)) {
      res.status(404).json({ error: 'Training Pod not found.' });
      return;
    }
    const messages = Array.isArray(pod.messages) ? pod.messages : [];
    const target = messages.find((m) => m.id === req.params.messageId);
    if (!target) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    if (target.authorMemberId !== ownerKey && pod.createdByUserId !== ownerKey) {
      res.status(403).json({ error: 'Only the message author or pod creator can delete this message.' });
      return;
    }
    pod.messages = messages.filter((m) => m.id !== req.params.messageId);
    await saveTenantVaultAsync(podVaultKey(pod.podId), pod);
    res.json({ ok: true, pod });
  }
);
