import crypto from 'crypto';
import type { PublicMeetWeatherStatus, PushDispatchPayload } from '../src/types.ts';
import {
  loadTenantVaultAsync,
  sanitizeTenantId,
  saveTenantVaultAsync,
  withVaultLock,
} from './tokenVault.ts';

export type NativePushPlatform = 'ios' | 'android';

export interface StoredNativePushDevice {
  id: string;
  platform: NativePushPlatform;
  token: string;
  appVersion?: string;
  muteQuietHours?: boolean;
  meetTopics?: string[];
  updatedAt: string;
}

export type NativePushSenderFn = (
  device: StoredNativePushDevice,
  payload: PushDispatchPayload
) => Promise<{ ok: boolean; invalidToken?: boolean }>;

let testNativePushSenderOverride: NativePushSenderFn | null = null;

export function setNativePushSenderForTest(fn: NativePushSenderFn | null): void {
  testNativePushSenderOverride = fn;
}

function nativePushUserVaultKey(userSid: string): string {
  return `native_push_${sanitizeTenantId(userSid)}`;
}

function nativePushMeetTopicVaultKey(meetSlug: string): string {
  const clean = String(meetSlug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 64);
  return `native_push_meet_${clean || 'unknown'}`;
}

function hashTokenId(token: string): string {
  return `np_${crypto.createHash('sha256').update(token).digest('hex').slice(0, 16)}`;
}

function isValidDeviceToken(token: string): boolean {
  const clean = token.trim();
  return clean.length >= 16 && clean.length <= 512 && !/\s/.test(clean);
}

export async function listUserNativePushDevices(
  userSid: string
): Promise<StoredNativePushDevice[]> {
  if (!userSid) return [];
  const list = await loadTenantVaultAsync<StoredNativePushDevice[]>(
    nativePushUserVaultKey(userSid),
    []
  );
  return Array.isArray(list) ? list : [];
}

export async function saveUserNativePushDevice(params: {
  userSid: string;
  platform: NativePushPlatform;
  token: string;
  appVersion?: string;
  muteQuietHours?: boolean;
  meetTopics?: string[];
}): Promise<{ ok: boolean; deviceCount: number; error?: string }> {
  const cleanToken = String(params.token || '').trim();
  if (!isValidDeviceToken(cleanToken)) {
    return { ok: false, deviceCount: 0, error: 'Invalid APNs/FCM device push token.' };
  }
  const platform: NativePushPlatform = params.platform === 'android' ? 'android' : 'ios';
  const vaultKey = nativePushUserVaultKey(params.userSid);

  return withVaultLock(vaultKey, async () => {
    const existing = await listUserNativePushDevices(params.userSid);
    const id = hashTokenId(cleanToken);
    const nextRecord: StoredNativePushDevice = {
      id,
      platform,
      token: cleanToken,
      ...(params.appVersion ? { appVersion: String(params.appVersion).slice(0, 32) } : {}),
      muteQuietHours: params.muteQuietHours === true,
      ...(Array.isArray(params.meetTopics)
        ? {
            meetTopics: params.meetTopics
              .map((t) => String(t).trim().slice(0, 64))
              .filter(Boolean)
              .slice(0, 10),
          }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    const filtered = existing.filter((d) => d.id !== id && d.token !== cleanToken);
    const merged = [nextRecord, ...filtered].slice(0, 8);
    await saveTenantVaultAsync(vaultKey, merged);
    return { ok: true, deviceCount: merged.length };
  });
}

export async function removeUserNativePushDevice(params: {
  userSid: string;
  token?: string;
}): Promise<{ remainingCount: number }> {
  const vaultKey = nativePushUserVaultKey(params.userSid);
  return withVaultLock(vaultKey, async () => {
    if (!params.token) {
      await saveTenantVaultAsync(vaultKey, []);
      return { remainingCount: 0 };
    }
    const cleanToken = params.token.trim();
    const existing = await listUserNativePushDevices(params.userSid);
    const remaining = existing.filter((d) => d.token !== cleanToken);
    await saveTenantVaultAsync(vaultKey, remaining);
    return { remainingCount: remaining.length };
  });
}

export async function subscribeNativeTokenToMeetTopic(params: {
  meetSlug: string;
  platform: NativePushPlatform;
  token: string;
}): Promise<{ ok: boolean; subscriberCount: number; error?: string }> {
  const cleanToken = String(params.token || '').trim();
  if (!isValidDeviceToken(cleanToken)) {
    return { ok: false, subscriberCount: 0, error: 'Invalid native device token.' };
  }
  const vaultKey = nativePushMeetTopicVaultKey(params.meetSlug);
  return withVaultLock(vaultKey, async () => {
    const existing = await loadTenantVaultAsync<StoredNativePushDevice[]>(vaultKey, []);
    const safeList = Array.isArray(existing) ? existing : [];
    const id = hashTokenId(cleanToken);
    const record: StoredNativePushDevice = {
      id,
      platform: params.platform === 'android' ? 'android' : 'ios',
      token: cleanToken,
      meetTopics: [params.meetSlug],
      updatedAt: new Date().toISOString(),
    };
    const next = [record, ...safeList.filter((d) => d.id !== id && d.token !== cleanToken)].slice(
      0,
      500
    );
    await saveTenantVaultAsync(vaultKey, next);
    return { ok: true, subscriberCount: next.length };
  });
}

async function sendViaFcmLegacyOrV1(
  device: StoredNativePushDevice,
  payload: PushDispatchPayload
): Promise<{ ok: boolean; invalidToken?: boolean }> {
  const fcmKey = process.env.FCM_SERVER_KEY?.trim();
  if (!fcmKey) {
    return { ok: false };
  }
  const resp = await fetch('https://fcm.googleapis.com/fcm/send', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `key=${fcmKey}`,
    },
    body: JSON.stringify({
      to: device.token,
      priority: payload.isEmergency ? 'high' : 'normal',
      notification: {
        title: payload.title,
        body: payload.body,
        sound: 'default',
      },
      data: {
        url: payload.url || '/',
        tag: payload.tag || 'meetready',
        isEmergency: payload.isEmergency ? '1' : '0',
      },
    }),
  });
  if (!resp.ok) {
    return { ok: false, invalidToken: resp.status === 404 || resp.status === 410 };
  }
  const body = (await resp.json().catch(() => ({}))) as {
    failure?: number;
    results?: Array<{ error?: string }>;
  };
  const firstErr = body.results?.[0]?.error;
  if (firstErr === 'NotRegistered' || firstErr === 'InvalidRegistration') {
    return { ok: false, invalidToken: true };
  }
  return { ok: !body.failure };
}

export async function dispatchNativePushToDevices(params: {
  devices: StoredNativePushDevice[];
  payload: PushDispatchPayload;
  isQuietHours?: boolean;
}): Promise<{ deliveredCount: number; invalidTokens: string[] }> {
  const sender: NativePushSenderFn = testNativePushSenderOverride || sendViaFcmLegacyOrV1;
  let deliveredCount = 0;
  const invalidTokens: string[] = [];

  for (const device of params.devices) {
    if (params.isQuietHours && !params.payload.isEmergency && device.muteQuietHours !== false) {
      continue;
    }
    try {
      const res = await sender(device, params.payload);
      if (res.ok) {
        deliveredCount += 1;
      } else if (res.invalidToken) {
        invalidTokens.push(device.token);
      }
    } catch {
      // keep dispatching to remaining devices
    }
  }

  return { deliveredCount, invalidTokens };
}

/**
 * Dispatches lock-screen high-priority emergency push notifications to all native devices
 * subscribed to a live meet when a Lightning Hold or Heat Abort is triggered.
 */
export async function dispatchMeetSafetyPushAsync(
  meetSlug: string,
  weatherStatus?: PublicMeetWeatherStatus | null
): Promise<{ deliveredCount: number; prunedCount: number }> {
  if (!meetSlug || !weatherStatus) return { deliveredCount: 0, prunedCount: 0 };
  const isLightning = Boolean(weatherStatus.lightningActive);
  const isHeatAbort = weatherStatus.thermalAdvisory === 'HEAT_ABORT';
  if (!isLightning && !isHeatAbort) return { deliveredCount: 0, prunedCount: 0 };

  const vaultKey = nativePushMeetTopicVaultKey(meetSlug);
  const subscribers = await loadTenantVaultAsync<StoredNativePushDevice[]>(vaultKey, []);
  if (!Array.isArray(subscribers) || subscribers.length === 0) {
    return { deliveredCount: 0, prunedCount: 0 };
  }

  const payload: PushDispatchPayload = isLightning
    ? {
        title: 'LIGHTNING HOLD — CLEAR TRACK & PITS',
        body: weatherStatus.lightningHoldUntilIso
          ? `NFHS 30-minute lightning delay active. Shelter immediately (earliest clear: ${weatherStatus.lightningHoldUntilIso.slice(11, 16)} UTC).`
          : 'NFHS 30-minute lightning delay active. Clear track, pits, and bleachers immediately.',
        tag: `meet-lightning-${meetSlug}`,
        url: `/meet/${encodeURIComponent(meetSlug)}`,
        isEmergency: true,
      }
    : {
        title: 'HEAT ABORT — COMPETITION SUSPENDED',
        body:
          typeof weatherStatus.thermalSum === 'number'
            ? `Heat safety threshold exceeded (Thermal sum ${Math.round(weatherStatus.thermalSum)}°F). Hold all events until cleared.`
            : 'Heat safety threshold exceeded. Hold all events until Meet Director clears play.',
        tag: `meet-heat-${meetSlug}`,
        url: `/meet/${encodeURIComponent(meetSlug)}`,
        isEmergency: true,
      };

  const result = await dispatchNativePushToDevices({
    devices: subscribers,
    payload,
    isQuietHours: false,
  });

  if (result.invalidTokens.length > 0) {
    const badSet = new Set(result.invalidTokens);
    await withVaultLock(vaultKey, async () => {
      const latest = await loadTenantVaultAsync<StoredNativePushDevice[]>(vaultKey, []);
      const cleaned = (Array.isArray(latest) ? latest : []).filter((d) => !badSet.has(d.token));
      await saveTenantVaultAsync(vaultKey, cleaned);
    });
  }

  return { deliveredCount: result.deliveredCount, prunedCount: result.invalidTokens.length };
}
