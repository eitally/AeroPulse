import crypto from 'crypto';
import dns from 'dns';
import net from 'net';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import type {
  CoachEventGroup,
  PushDispatchPayload,
  StoredWebPushSubscription,
  TeamAnnouncementCategory,
  TeamMessageChannelScope,
  WebPushSubscriptionKeys,
} from '../src/types.ts';
import { doesCoachOwnAthlete } from '../src/physiology/teamOnboardingEngine.ts';
import {
  isResendConfigured,
  sendEmailBatchViaResend,
  sendEmailViaResend,
  withBoundedTimeout,
} from './teamEmailAndOtpService.ts';
import {
  escapeHtml,
  isPrivateOrReservedIp,
  isProductionDeployment,
  isSafeExternalUrl,
} from './securityUtils.ts';
import { isYouthSafeguardedOrgType } from './safeguardingHelpers.ts';
import { logStructuredInfo, logStructuredWarning } from './observability.ts';
import {
  canManageTeamGovernanceRole,
  canViewSafeguardingMedicalRole,
  getMemberGuardianEmails,
  loadTeamDocRaw,
  type StoredMembershipInternal,
  type StoredTeamDocument,
} from './teamStoreCore.ts';
import {
  loadTenantVaultAsync,
  loadTenantVaultsBatchAsync,
  sanitizeTenantId,
  saveTenantVaultAsync,
  withVaultLock,
} from './tokenVault.ts';
import {
  dispatchNativePushToDevices,
  removeUserNativePushDevice,
  type StoredNativePushDevice,
} from './nativePushService.ts';

interface StoredVapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
  createdAt: string;
}

export type PushSenderFn = (
  subscription: { endpoint: string; keys: WebPushSubscriptionKeys },
  payloadJson: string
) => Promise<{ statusCode: number }>;

export type EmailFallbackSenderFn = (params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}) => Promise<{ delivered: boolean }>;

const VAPID_VAULT_KEY = 'thresh_vapid_keys_v1';
let cachedVapidKeys: StoredVapidKeys | null = null;
let testSenderOverride: PushSenderFn | null = null;
let testEmailFallbackSenderOverride: EmailFallbackSenderFn | null = null;

export function setPushNotificationSenderForTest(fn: PushSenderFn | null): void {
  testSenderOverride = fn;
}

export function setTestEmailFallbackSenderForTests(fn: EmailFallbackSenderFn | null): void {
  testEmailFallbackSenderOverride = fn;
}

export function resetVapidKeyCacheForTest(): void {
  cachedVapidKeys = null;
}

const PUSH_DISPATCH_CONCURRENCY = 15;
const PUSH_PER_DELIVERY_TIMEOUT_MS = 4000;

function pushSubsVaultKey(userSid: string): string {
  return `push_subs_${sanitizeTenantId(userSid)}`;
}

function nativePushSubsVaultKey(userSid: string): string {
  return `native_push_${sanitizeTenantId(userSid)}`;
}

async function runWithBoundedConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) return;
  const maxWorkers = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;
  const workers = Array.from({ length: maxWorkers }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      await worker(items[idx]);
    }
  });
  await Promise.all(workers);
}

export async function getOrInitVapidKeys(): Promise<StoredVapidKeys> {
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@meetready.app';
  if (envPublic && envPrivate) {
    return {
      publicKey: envPublic,
      privateKey: envPrivate,
      subject,
      createdAt: 'env',
    };
  }
  if (isProductionDeployment()) {
    logStructuredWarning(
      'push:vapid-unconfigured',
      'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not configured in production; failing closed without generating ephemeral VAPID keys.'
    );
    throw new Error('Web Push VAPID keys are not configured in production.');
  }
  if (cachedVapidKeys) return cachedVapidKeys;

  return withVaultLock(VAPID_VAULT_KEY, async () => {
    if (cachedVapidKeys) return cachedVapidKeys;
    const existing = await loadTenantVaultAsync<StoredVapidKeys | null>(VAPID_VAULT_KEY, null);
    if (existing?.publicKey && existing?.privateKey) {
      cachedVapidKeys = existing;
      return existing;
    }
    const generated = generateVAPIDKeys();
    const record: StoredVapidKeys = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
      createdAt: new Date().toISOString(),
    };
    await saveTenantVaultAsync(VAPID_VAULT_KEY, record);
    cachedVapidKeys = record;
    return record;
  });
}

export async function listUserPushSubscriptions(
  userSid: string
): Promise<StoredWebPushSubscription[]> {
  if (!userSid) return [];
  const subs = await loadTenantVaultAsync<StoredWebPushSubscription[]>(
    pushSubsVaultKey(userSid),
    []
  );
  return Array.isArray(subs) ? subs.filter((s) => s.enabled !== false) : [];
}

async function isAllowedPublicPushEndpointAsync(rawEndpoint: string): Promise<boolean> {
  if (!isSafeExternalUrl(rawEndpoint)) return false;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawEndpoint);
  } catch {
    return false;
  }
  if (parsedUrl.protocol !== 'https:') return false;
  const hostname = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(hostname) !== 0) {
    return !isPrivateOrReservedIp(hostname);
  }
  try {
    const records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
    if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
      return false;
    }
    return true;
  } catch {
    // Allow synthetic *.example.com endpoints only inside unit test runners without external DNS
    if (process.env.VITEST && hostname.endsWith('.example.com')) {
      return true;
    }
    return false;
  }
}

export async function saveUserPushSubscription(params: {
  userSid: string;
  endpoint: string;
  keys: WebPushSubscriptionKeys;
  userAgent?: string;
  muteQuietHours?: boolean;
}): Promise<{ ok: boolean; subscription?: StoredWebPushSubscription; error?: string }> {
  const cleanEndpoint = String(params.endpoint || '').trim();
  const p256dh = String(params.keys?.p256dh || '').trim();
  const auth = String(params.keys?.auth || '').trim();
  if (!cleanEndpoint) {
    return { ok: false, error: 'Valid push subscription endpoint URL is required.' };
  }
  const endpointSafe = await isAllowedPublicPushEndpointAsync(cleanEndpoint);
  if (!endpointSafe) {
    return { ok: false, error: 'Push subscription endpoint must be a public HTTPS URL.' };
  }
  if (!p256dh || !auth) {
    return { ok: false, error: 'Valid Web Push encryption keys (p256dh, auth) are required.' };
  }

  const key = pushSubsVaultKey(params.userSid);
  const nowIso = new Date().toISOString();
  return withVaultLock(key, async () => {
    const existing = await loadTenantVaultAsync<StoredWebPushSubscription[]>(key, []);
    const prior = existing.find((s) => s.endpoint === cleanEndpoint);
    const entry: StoredWebPushSubscription = {
      id: prior?.id || `psub_${crypto.randomBytes(6).toString('hex')}`,
      userSid: params.userSid,
      endpoint: cleanEndpoint,
      keys: { p256dh, auth },
      ...(params.userAgent ? { userAgent: String(params.userAgent).slice(0, 140) } : {}),
      createdAt: prior?.createdAt || nowIso,
      updatedAt: nowIso,
      enabled: true,
      muteQuietHours:
        typeof params.muteQuietHours === 'boolean'
          ? params.muteQuietHours
          : prior?.muteQuietHours ?? true,
    };
    const filtered = existing.filter((s) => s.endpoint !== cleanEndpoint);
    const next = [entry, ...filtered].slice(0, 8);
    await saveTenantVaultAsync(key, next);
    return { ok: true, subscription: entry };
  });
}

export async function removeUserPushSubscription(params: {
  userSid: string;
  endpoint?: string;
}): Promise<{ ok: boolean; remainingCount: number }> {
  const key = pushSubsVaultKey(params.userSid);
  return withVaultLock(key, async () => {
    const existing = await loadTenantVaultAsync<StoredWebPushSubscription[]>(key, []);
    const next = params.endpoint
      ? existing.filter((s) => s.endpoint !== params.endpoint)
      : [];
    await saveTenantVaultAsync(key, next);
    return { ok: true, remainingCount: next.length };
  });
}

export function isWithinQuietHours(hour: number | undefined, startHour: number, endHour: number): boolean {
  if (typeof hour !== 'number' || !Number.isFinite(hour) || hour < 0 || hour > 23) return false;
  if (startHour === endHour) return false;
  if (startHour > endHour) {
    return hour >= startHour || hour < endHour;
  }
  return hour >= startHour && hour < endHour;
}

export function resolvePushRecipientSidsForTeamEvent(params: {
  doc: StoredTeamDocument;
  senderSid: string;
  kind: 'TEAM_MESSAGE' | 'WORKOUT_COMMENT' | 'ANNOUNCEMENT';
  channelScope?: TeamMessageChannelScope;
  eventGroup?: CoachEventGroup;
  customSubgroupId?: string;
  targetMembershipId?: string;
}): string[] {
  const activeMembers = params.doc.memberships.filter(
    (m) =>
      m.status !== 'REVOKED' &&
      m.status !== 'ALUMNI' &&
      Boolean(m.userSid) &&
      m.userSid !== params.senderSid
  );

  const sids = new Set<string>();

  if (params.kind === 'ANNOUNCEMENT') {
    for (const m of activeMembers) {
      if (canViewSafeguardingMedicalRole(m.role)) {
        sids.add(m.userSid!);
      } else if (!params.eventGroup || !m.eventGroup || m.eventGroup === params.eventGroup) {
        sids.add(m.userSid!);
      }
    }
    return Array.from(sids);
  }

  if (params.kind === 'TEAM_MESSAGE') {
    if (params.channelScope === 'COACHES_STAFF') {
      for (const m of activeMembers) {
        if (canViewSafeguardingMedicalRole(m.role)) sids.add(m.userSid!);
      }
      return Array.from(sids);
    }

    if (params.channelScope === 'PARENTS_ONLY') {
      for (const m of activeMembers) {
        if (canViewSafeguardingMedicalRole(m.role) || m.role === 'PARENT_FOLLOWER') {
          sids.add(m.userSid!);
        }
      }
      return Array.from(sids);
    }

    if (params.channelScope === 'CUSTOM_SUBGROUP') {
      const sg = (params.doc.customSubgroups || []).find(
        (g) => g.id === params.customSubgroupId
      );
      if (!sg) return [];
      const memberSet = new Set(sg.memberIds || []);
      const effectiveIncludeLinkedParents =
        sg.includeLinkedParents !== false ||
        isYouthSafeguardedOrgType(params.doc.brand.orgType) ||
        params.doc.memberships.some(
          (member) => memberSet.has(member.membershipId) && Boolean(member.isMinorU18)
        );
      for (const m of activeMembers) {
        if (canViewSafeguardingMedicalRole(m.role) || memberSet.has(m.membershipId)) {
          sids.add(m.userSid!);
        } else if (
          m.role === 'PARENT_FOLLOWER' &&
          effectiveIncludeLinkedParents &&
          m.invitedEmail
        ) {
          const parentEmail = m.invitedEmail.trim().toLowerCase();
          const hasChild = params.doc.memberships.some(
            (child) =>
              memberSet.has(child.membershipId) &&
              getMemberGuardianEmails(child).includes(parentEmail)
          );
          if (hasChild) sids.add(m.userSid!);
        }
      }
      return Array.from(sids);
    }

    if (params.channelScope === 'ALL_TEAM') {
      for (const m of activeMembers) {
        sids.add(m.userSid!);
      }
      return Array.from(sids);
    }

    if (params.channelScope === 'EVENT_GROUP') {
      for (const m of activeMembers) {
        if (canViewSafeguardingMedicalRole(m.role)) {
          if (
            canManageTeamGovernanceRole(m.role) ||
            !params.eventGroup ||
            !m.coachEventGroups?.length ||
            m.coachEventGroups.includes(params.eventGroup)
          ) {
            sids.add(m.userSid!);
          }
        } else if (m.role === 'ATHLETE') {
          if (!params.eventGroup || !m.eventGroup || m.eventGroup === params.eventGroup) {
            sids.add(m.userSid!);
          }
        }
      }
      return Array.from(sids);
    }
  }

  // DIRECT_TRANSPARENT or WORKOUT_COMMENT
  const targetAthlete: StoredMembershipInternal | undefined = params.targetMembershipId
    ? params.doc.memberships.find((m) => m.membershipId === params.targetMembershipId)
    : undefined;

  if (targetAthlete?.userSid && targetAthlete.userSid !== params.senderSid) {
    sids.add(targetAthlete.userSid);
  }

  // Two-adult transparency + assigned specialty coach responsibility
  const targetGuardianEmails = targetAthlete ? getMemberGuardianEmails(targetAthlete) : [];
  for (const m of activeMembers) {
    if (canViewSafeguardingMedicalRole(m.role)) {
      const ownsAthlete = doesCoachOwnAthlete({
        coachEventGroups: m.coachEventGroups,
        assignedAthleteMembershipIds: m.assignedAthleteMembershipIds,
        athleteEventGroup: targetAthlete?.eventGroup,
        athleteMembershipId: targetAthlete?.membershipId,
      });
      if (canManageTeamGovernanceRole(m.role) || ownsAthlete) {
        sids.add(m.userSid!);
      }
    } else if (
      m.role === 'PARENT_FOLLOWER' &&
      targetGuardianEmails.length > 0 &&
      m.invitedEmail &&
      targetGuardianEmails.includes(m.invitedEmail.trim().toLowerCase())
    ) {
      sids.add(m.userSid!);
    }
  }

  return Array.from(sids);
}

export function buildSafePushPayload(params: {
  teamId: string;
  teamShortName: string;
  senderName: string;
  kind: 'TEAM_MESSAGE' | 'WORKOUT_COMMENT' | 'ANNOUNCEMENT';
  channelScope?: TeamMessageChannelScope;
  announcementCategory?: TeamAnnouncementCategory;
  bodyText: string;
  isMinorTarget: boolean;
  isEmergency?: boolean;
}): PushDispatchPayload {
  const shortTeam = params.teamShortName || 'MeetReady';
  const cleanSnippet = String(params.bodyText || '').replace(/\s+/g, ' ').trim().slice(0, 110);
  const isStaffConfidential = params.channelScope === 'COACHES_STAFF';
  const redactForLockScreen =
    isStaffConfidential ||
    (params.isMinorTarget &&
      (params.channelScope === 'DIRECT_TRANSPARENT' || params.kind === 'WORKOUT_COMMENT'));

  const safeBody = isStaffConfidential
    ? `New coaching staff message from ${params.senderName} — tap to open in MeetReady.`
    : redactForLockScreen
      ? `New SafeSport CC note from ${params.senderName} — tap to open in MeetReady.`
      : `${params.senderName}: ${cleanSnippet}`;

  const title =
    params.isEmergency || params.announcementCategory === 'WEATHER'
      ? `MeetReady Alert · ${shortTeam}`
      : `MeetReady · ${shortTeam}`;

  return {
    title,
    body: safeBody,
    url: `/?openMessages=1&teamId=${encodeURIComponent(params.teamId)}`,
    tag:
      params.kind === 'ANNOUNCEMENT'
        ? `thresh-ann-${params.teamId}`
        : `thresh-msg-${params.teamId}`,
    isEmergency: Boolean(params.isEmergency || params.announcementCategory === 'WEATHER'),
  };
}

export async function dispatchPushPayloadToUsers(params: {
  recipientSids: string[];
  payload: PushDispatchPayload;
  isQuietHours?: boolean;
}): Promise<{
  deliveredCount: number;
  failedCount: number;
  prunedCount: number;
  deliveredSids: string[];
  undeliveredSids: string[];
}> {
  const uniqueSids = Array.from(new Set(params.recipientSids.filter(Boolean)));
  if (uniqueSids.length === 0) {
    return {
      deliveredCount: 0,
      failedCount: 0,
      prunedCount: 0,
      deliveredSids: [],
      undeliveredSids: [],
    };
  }

  let vapidKeys: StoredVapidKeys | null = null;
  if (!testSenderOverride) {
    try {
      vapidKeys = await getOrInitVapidKeys();
    } catch {
      vapidKeys = null;
    }
  }

  const webSender: PushSenderFn | null =
    testSenderOverride ||
    (vapidKeys
      ? async (sub, payloadJson) => {
          const endpointStillSafe = await isAllowedPublicPushEndpointAsync(sub.endpoint);
          if (!endpointStillSafe) {
            throw new Error('Blocked unsafe Web Push subscription endpoint.');
          }
          const res = await sendNotification(sub, payloadJson, {
            vapidDetails: {
              subject: vapidKeys!.subject,
              publicKey: vapidKeys!.publicKey,
              privateKey: vapidKeys!.privateKey,
            },
            TTL: 60 * 60,
          });
          return { statusCode: res.statusCode };
        }
      : null);

  // Batch-load all Web Push and Native Push device vaults in 2 parallel Postgres queries instead of 2N sequential queries
  const webKeyBySid = new Map<string, string>();
  const nativeKeyBySid = new Map<string, string>();
  const webKeys: string[] = [];
  const nativeKeys: string[] = [];
  for (const sid of uniqueSids) {
    try {
      const wk = pushSubsVaultKey(sid);
      const nk = nativePushSubsVaultKey(sid);
      webKeyBySid.set(sid, wk);
      nativeKeyBySid.set(sid, nk);
      webKeys.push(wk);
      nativeKeys.push(nk);
    } catch {
      // skip invalid sid
    }
  }

  const [webVaultMap, nativeVaultMap] = await Promise.all([
    loadTenantVaultsBatchAsync<StoredWebPushSubscription[]>(webKeys),
    loadTenantVaultsBatchAsync<StoredNativePushDevice[]>(nativeKeys),
  ]);

  const payloadJson = JSON.stringify(params.payload);
  let deliveredCount = 0;
  let failedCount = 0;
  let prunedCount = 0;
  const deliveredSids: string[] = [];
  const undeliveredSids: string[] = [];

  await runWithBoundedConcurrency(uniqueSids, PUSH_DISPATCH_CONCURRENCY, async (sid) => {
    const wk = webKeyBySid.get(sid);
    const nk = nativeKeyBySid.get(sid);
    const rawWeb = wk ? webVaultMap.get(wk) : undefined;
    const rawNative = nk ? nativeVaultMap.get(nk) : undefined;
    const subs = Array.isArray(rawWeb) ? rawWeb.filter((s) => s.enabled !== false) : [];
    const nativeDevices = Array.isArray(rawNative) ? rawNative : [];

    if (subs.length === 0 && nativeDevices.length === 0) {
      undeliveredSids.push(sid);
      return;
    }

    let sidDelivered = false;
    let skippedDueToQuietHours = false;

    if (subs.length > 0 && webSender) {
      for (const sub of subs) {
        if (params.isQuietHours && !params.payload.isEmergency && sub.muteQuietHours !== false) {
          skippedDueToQuietHours = true;
          continue;
        }
        try {
          await withBoundedTimeout(
            webSender({ endpoint: sub.endpoint, keys: sub.keys }, payloadJson),
            PUSH_PER_DELIVERY_TIMEOUT_MS,
            'web-push-delivery'
          );
          deliveredCount += 1;
          sidDelivered = true;
        } catch (err: unknown) {
          failedCount += 1;
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            await removeUserPushSubscription({ userSid: sid, endpoint: sub.endpoint });
            prunedCount += 1;
          }
        }
      }
    }

    if (nativeDevices.length > 0) {
      try {
        const nativeRes = await withBoundedTimeout(
          dispatchNativePushToDevices({
            devices: nativeDevices,
            payload: params.payload,
            isQuietHours: params.isQuietHours,
          }),
          PUSH_PER_DELIVERY_TIMEOUT_MS,
          'native-push-delivery'
        );
        if (nativeRes.deliveredCount > 0) {
          deliveredCount += nativeRes.deliveredCount;
          sidDelivered = true;
        }
        for (const badToken of nativeRes.invalidTokens) {
          await removeUserNativePushDevice({ userSid: sid, token: badToken });
          prunedCount += 1;
        }
      } catch {
        failedCount += 1;
      }
    }

    if (sidDelivered) {
      deliveredSids.push(sid);
    } else if (!skippedDueToQuietHours) {
      undeliveredSids.push(sid);
    }
  });

  return { deliveredCount, failedCount, prunedCount, deliveredSids, undeliveredSids };
}

export async function dispatchTeamPushNotifications(params: {
  teamId: string;
  senderSid: string;
  senderName: string;
  kind: 'TEAM_MESSAGE' | 'WORKOUT_COMMENT' | 'ANNOUNCEMENT';
  channelScope?: TeamMessageChannelScope;
  eventGroup?: CoachEventGroup;
  customSubgroupId?: string;
  targetMembershipId?: string;
  announcementCategory?: TeamAnnouncementCategory;
  bodyText: string;
  clientLocalHour?: number;
  isEmergency?: boolean;
  excludeFallbackEmails?: string[];
  enableEmailFallback?: boolean;
  originUrl?: string;
}): Promise<{ deliveredCount: number; prunedCount: number; emailFallbackCount: number }> {
  const startedAt = Date.now();
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) return { deliveredCount: 0, prunedCount: 0, emailFallbackCount: 0 };

  const targetMem = params.targetMembershipId
    ? doc.memberships.find((m) => m.membershipId === params.targetMembershipId)
    : undefined;
  const isMinorTarget = Boolean(
    targetMem?.isMinorU18 ||
      isYouthSafeguardedOrgType(doc.brand.orgType) ||
      doc.brand.defaultSafeSportShield
  );

  const policy = doc.messagingPolicy;
  const quietHours = isWithinQuietHours(
    params.clientLocalHour,
    policy?.quietHoursStartHour ?? 21,
    policy?.quietHoursEndHour ?? 6
  );

  const recipientSids = resolvePushRecipientSidsForTeamEvent({
    doc,
    senderSid: params.senderSid,
    kind: params.kind,
    channelScope: params.channelScope,
    eventGroup: params.eventGroup,
    customSubgroupId: params.customSubgroupId,
    targetMembershipId: params.targetMembershipId,
  });

  const payload = buildSafePushPayload({
    teamId: doc.brand.teamId,
    teamShortName: doc.brand.shortName || doc.brand.name,
    senderName: params.senderName,
    kind: params.kind,
    channelScope: params.channelScope,
    announcementCategory: params.announcementCategory,
    bodyText: params.bodyText,
    isMinorTarget,
    isEmergency: params.isEmergency,
  });

  const pushRes = await dispatchPushPayloadToUsers({
    recipientSids,
    payload,
    isQuietHours: quietHours,
  });

  let emailFallbackCount = 0;
  const emailFallbackEnabled =
    policy?.enablePushEmailFallback !== false &&
    params.enableEmailFallback !== false &&
    (!quietHours || Boolean(params.isEmergency)) &&
    Boolean(testEmailFallbackSenderOverride || isResendConfigured());

  if (emailFallbackEnabled) {
    const undeliveredSet = new Set(pushRes.undeliveredSids);
    const deliveredSet = new Set(pushRes.deliveredSids);
    const deliveredParentEmails = new Set<string>();
    for (const p of doc.memberships) {
      if (
        p.role === 'PARENT_FOLLOWER' &&
        p.userSid &&
        deliveredSet.has(p.userSid) &&
        p.invitedEmail
      ) {
        deliveredParentEmails.add(p.invitedEmail.trim().toLowerCase());
      }
    }

    const senderMem = doc.memberships.find((m) => m.userSid === params.senderSid);
    const excludedEmails = new Set<string>(
      [
        senderMem?.invitedEmail,
        ...(params.excludeFallbackEmails || []),
      ]
        .filter((e): e is string => typeof e === 'string' && e.includes('@'))
        .map((e) => e.trim().toLowerCase())
    );

    const candidateEmails = new Set<string>();
    const subgroup =
      params.channelScope === 'CUSTOM_SUBGROUP' && params.customSubgroupId
        ? (doc.customSubgroups || []).find((g) => g.id === params.customSubgroupId)
        : undefined;
    const subgroupMembers = new Set(subgroup?.memberIds || []);

    const subgroupEffectiveIncludeParents = Boolean(
      subgroup &&
        (subgroup.includeLinkedParents !== false ||
          isYouthSafeguardedOrgType(doc.brand.orgType) ||
          doc.memberships.some(
            (member) => subgroupMembers.has(member.membershipId) && Boolean(member.isMinorU18)
          ))
    );

    for (const m of doc.memberships) {
      if (m.status === 'REVOKED' || m.status === 'ALUMNI') continue;
      if (m.userSid && m.userSid === params.senderSid) continue;

      const hadUndeliveredSid = Boolean(m.userSid && undeliveredSet.has(m.userSid));
      const hadDeliveredSid = Boolean(m.userSid && deliveredSet.has(m.userSid));
      if (hadDeliveredSid) continue;

      const parentEmailLower = m.invitedEmail?.trim().toLowerCase();
      const hasLinkedChildInSubgroup =
        Boolean(parentEmailLower) &&
        doc.memberships.some(
          (child) =>
            subgroupMembers.has(child.membershipId) &&
            getMemberGuardianEmails(child).includes(parentEmailLower!)
        );

      const unlinkedParentInParentsScope =
        !m.userSid &&
        m.role === 'PARENT_FOLLOWER' &&
        (params.channelScope === 'PARENTS_ONLY' ||
          params.kind === 'ANNOUNCEMENT' ||
          (params.channelScope === 'CUSTOM_SUBGROUP' &&
            Boolean(subgroup) &&
            (subgroupMembers.has(m.membershipId) ||
              (subgroupEffectiveIncludeParents && hasLinkedChildInSubgroup))));

      const allGuardianEmails = getMemberGuardianEmails(m);
      const includeGuardianForChild =
        allGuardianEmails.length > 0 &&
        (params.channelScope === 'PARENTS_ONLY' ||
          params.kind === 'ANNOUNCEMENT' ||
          (params.channelScope === 'CUSTOM_SUBGROUP' &&
            subgroupEffectiveIncludeParents &&
            subgroupMembers.has(m.membershipId)));

      if (hadUndeliveredSid || unlinkedParentInParentsScope) {
        const email = m.invitedEmail?.trim().toLowerCase();
        if (email && email.includes('@') && !excludedEmails.has(email)) {
          candidateEmails.add(email);
        }
      }

      if (includeGuardianForChild) {
        for (const guardianEmail of allGuardianEmails) {
          if (!deliveredParentEmails.has(guardianEmail) && !excludedEmails.has(guardianEmail)) {
            candidateEmails.add(guardianEmail);
          }
        }
      }
    }

    const cleanOrigin = (params.originUrl || 'https://meetready.app').replace(/\/+$/, '');
    const deepLink = `${cleanOrigin}${payload.url.startsWith('/') ? payload.url : `/${payload.url}`}`;
    const safeTitle = escapeHtml(payload.title);
    const safeBody = escapeHtml(payload.body);
    const safeLink = escapeHtml(deepLink);
    const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;line-height:1.5;color:#141413"><h2 style="margin:0 0 8px">${safeTitle}</h2><p style="margin:0 0 16px">${safeBody}</p><p><a href="${safeLink}" style="display:inline-block;padding:10px 16px;background:#0F172A;color:#D6FF2A;text-decoration:none;border-radius:8px;font-weight:700">Open in MeetReady</a></p><p style="font-size:12px;color:#555">Automatic email fallback delivered because push notifications are not active on your device.</p></div>`;
    const text = `${payload.title}\n\n${payload.body}\n\nOpen in MeetReady: ${deepLink}`;

    const cappedRecipients = Array.from(candidateEmails).slice(0, 400);
    if (cappedRecipients.length > 0) {
      if (testEmailFallbackSenderOverride) {
        const results = await Promise.allSettled(
          cappedRecipients.map((to) =>
            testEmailFallbackSenderOverride!({
              to,
              subject: payload.title,
              html,
              text,
            })
          )
        );
        for (const item of results) {
          if (item.status === 'fulfilled' && item.value.delivered) {
            emailFallbackCount += 1;
          }
        }
      } else if (cappedRecipients.length > 1) {
        const batchRes = await withBoundedTimeout(
          sendEmailBatchViaResend(
            cappedRecipients.map((to) => ({
              to,
              subject: payload.title,
              html,
              text,
            }))
          ),
          15_000,
          'push-email-fallback-batch'
        ).catch(() => ({ deliveredCount: 0, failedCount: cappedRecipients.length, suppressedCount: 0 }));
        emailFallbackCount += batchRes.deliveredCount;
      } else {
        const res = await withBoundedTimeout(
          sendEmailViaResend({
            to: cappedRecipients[0],
            subject: payload.title,
            html,
            text,
          }),
          8000,
          'push-email-fallback'
        ).catch(() => ({ delivered: false }));
        if (res.delivered) emailFallbackCount += 1;
      }
    }
  }

  const metrics = {
    teamId: doc.brand.teamId,
    kind: params.kind,
    recipientCount: recipientSids.length,
    sent: pushRes.deliveredCount,
    failed: pushRes.failedCount,
    expiredPruned: pushRes.prunedCount,
    emailFallbackSent: emailFallbackCount,
    durationMs: Date.now() - startedAt,
  };
  if (pushRes.failedCount > 0) {
    logStructuredWarning('push-dispatch:summary', 'Team push dispatch completed with delivery failures', metrics);
  } else {
    logStructuredInfo('push-dispatch:summary', 'Team push dispatch completed', metrics);
  }

  return {
    deliveredCount: pushRes.deliveredCount,
    prunedCount: pushRes.prunedCount,
    emailFallbackCount,
  };
}
