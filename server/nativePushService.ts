import crypto from 'crypto';
import http2 from 'node:http2';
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

interface FcmServiceAccountJson {
  project_id?: string;
  client_email?: string;
  private_key?: string;
}

let cachedApnsJwt: { jwt: string; expiresAtMs: number; keyFingerprint: string } | null = null;
let cachedFcmAccessToken: { token: string; expiresAtMs: number; clientEmail: string } | null = null;

function normalizePem(raw: string): string {
  return raw.replace(/\\n/g, '\n').trim();
}

export function buildApnsPayload(payload: PushDispatchPayload) {
  return {
    aps: {
      alert: {
        title: payload.title,
        body: payload.body,
      },
      sound: 'default',
      'interruption-level': payload.isEmergency ? 'time-sensitive' : 'active',
    },
    url: payload.url || '/',
    tag: payload.tag || 'meetready',
    isEmergency: payload.isEmergency ? '1' : '0',
  };
}

export function buildFcmV1Message(deviceToken: string, payload: PushDispatchPayload) {
  return {
    message: {
      token: deviceToken,
      notification: {
        title: payload.title,
        body: payload.body,
      },
      data: {
        url: payload.url || '/',
        tag: payload.tag || 'meetready',
        isEmergency: payload.isEmergency ? '1' : '0',
      },
      android: {
        priority: payload.isEmergency ? 'HIGH' : 'NORMAL',
        notification: {
          channel_id: payload.isEmergency
            ? 'meetready_emergency_safety'
            : 'meetready_team_updates',
          sound: 'default',
        },
      },
    },
  };
}

export function createApnsProviderJwt(opts: {
  keyId: string;
  teamId: string;
  privateKeyPem: string;
  nowEpochSec?: number;
}): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'ES256', kid: opts.keyId.trim() }),
    'utf8'
  ).toString('base64url');
  const iat = Math.floor(opts.nowEpochSec ?? Date.now() / 1000);
  const claims = Buffer.from(
    JSON.stringify({ iss: opts.teamId.trim(), iat }),
    'utf8'
  ).toString('base64url');
  const signingInput = `${header}.${claims}`;
  const sig = crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: normalizePem(opts.privateKeyPem),
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${sig.toString('base64url')}`;
}

function getCachedApnsProviderJwt(keyId: string, teamId: string, privateKeyPem: string): string {
  const fingerprint = `${keyId}:${teamId}:${privateKeyPem.slice(0, 32)}`;
  const now = Date.now();
  if (
    cachedApnsJwt &&
    cachedApnsJwt.keyFingerprint === fingerprint &&
    now < cachedApnsJwt.expiresAtMs
  ) {
    return cachedApnsJwt.jwt;
  }
  const jwt = createApnsProviderJwt({ keyId, teamId, privateKeyPem });
  cachedApnsJwt = {
    jwt,
    expiresAtMs: now + 50 * 60 * 1000,
    keyFingerprint: fingerprint,
  };
  return jwt;
}

async function sendViaApnsHttp2(
  device: StoredNativePushDevice,
  payload: PushDispatchPayload
): Promise<{ ok: boolean; invalidToken?: boolean }> {
  const keyId = process.env.APNS_KEY_ID?.trim();
  const teamId = process.env.APNS_TEAM_ID?.trim();
  const privateKey = process.env.APNS_PRIVATE_KEY?.trim();
  if (!keyId || !teamId || !privateKey) {
    return { ok: false };
  }
  const topic = process.env.APNS_BUNDLE_ID?.trim() || 'app.meetready.mobile';
  const authority =
    process.env.APNS_USE_SANDBOX === 'true'
      ? 'https://api.sandbox.push.apple.com'
      : 'https://api.push.apple.com';

  const providerJwt = getCachedApnsProviderJwt(keyId, teamId, privateKey);
  const bodyStr = JSON.stringify(buildApnsPayload(payload));

  return await new Promise<{ ok: boolean; invalidToken?: boolean }>((resolve) => {
    let settled = false;
    const finish = (res: { ok: boolean; invalidToken?: boolean }) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    const client = http2.connect(authority);
    client.on('error', () => {
      client.close();
      finish({ ok: false });
    });

    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${encodeURIComponent(device.token)}`,
      authorization: `bearer ${providerJwt}`,
      'apns-topic': topic,
      'apns-push-type': 'alert',
      'apns-priority': payload.isEmergency ? '10' : '5',
      'content-type': 'application/json',
    });

    let statusCode = 0;
    const chunks: Buffer[] = [];
    req.setTimeout(10_000, () => {
      req.close();
      client.close();
      finish({ ok: false });
    });
    req.on('response', (headers) => {
      statusCode = Number(headers[':status'] || 0);
    });
    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    req.on('end', () => {
      client.close();
      if (statusCode === 200) {
        finish({ ok: true });
        return;
      }
      let reason = '';
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { reason?: string };
        reason = String(parsed.reason || '');
      } catch {
        // ignore parse failure
      }
      const invalidToken =
        statusCode === 410 ||
        (statusCode === 400 && (reason === 'BadDeviceToken' || reason === 'Unregistered'));
      finish({ ok: false, invalidToken });
    });
    req.on('error', () => {
      client.close();
      finish({ ok: false });
    });
    req.end(bodyStr);
  });
}

async function getFcmOAuth2AccessToken(sa: FcmServiceAccountJson): Promise<string | null> {
  const clientEmail = String(sa.client_email || '').trim();
  const privateKey = normalizePem(String(sa.private_key || ''));
  if (!clientEmail || !privateKey) return null;

  const now = Date.now();
  if (
    cachedFcmAccessToken &&
    cachedFcmAccessToken.clientEmail === clientEmail &&
    now < cachedFcmAccessToken.expiresAtMs
  ) {
    return cachedFcmAccessToken.token;
  }

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' }), 'utf8').toString(
    'base64url'
  );
  const claimSet = Buffer.from(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      exp,
      iat,
    }),
    'utf8'
  ).toString('base64url');
  const signingInput = `${header}.${claimSet}`;
  const sig = crypto
    .sign('RSA-SHA256', Buffer.from(signingInput, 'utf8'), privateKey)
    .toString('base64url');
  const assertion = `${signingInput}.${sig}`;

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!tokenResp.ok) return null;
  const tokenJson = (await tokenResp.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!tokenJson.access_token) return null;
  const ttlMs = Math.max(60, (tokenJson.expires_in || 3600) - 300) * 1000;
  cachedFcmAccessToken = {
    token: tokenJson.access_token,
    expiresAtMs: now + ttlMs,
    clientEmail,
  };
  return tokenJson.access_token;
}

async function sendViaFcmHttpV1(
  device: StoredNativePushDevice,
  payload: PushDispatchPayload
): Promise<{ ok: boolean; invalidToken?: boolean }> {
  const rawSa = process.env.FCM_SERVICE_ACCOUNT_JSON?.trim();
  if (!rawSa) {
    return { ok: false };
  }
  let sa: FcmServiceAccountJson;
  try {
    sa = JSON.parse(rawSa) as FcmServiceAccountJson;
  } catch {
    return { ok: false };
  }
  const projectId = String(sa.project_id || '').trim();
  if (!projectId) return { ok: false };

  const accessToken = await getFcmOAuth2AccessToken(sa);
  if (!accessToken) return { ok: false };

  const resp = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(buildFcmV1Message(device.token, payload)),
    }
  );
  if (resp.ok) {
    return { ok: true };
  }
  const errBody = (await resp.json().catch(() => ({}))) as {
    error?: {
      status?: string;
      details?: Array<{ errorCode?: string }>;
    };
  };
  const fcmCode = errBody.error?.details?.find((d) => d.errorCode)?.errorCode;
  const invalidToken =
    resp.status === 404 ||
    fcmCode === 'UNREGISTERED' ||
    (resp.status === 400 && fcmCode === 'INVALID_ARGUMENT');
  return { ok: false, invalidToken };
}

export async function dispatchNativePushToDevices(params: {
  devices: StoredNativePushDevice[];
  payload: PushDispatchPayload;
  isQuietHours?: boolean;
}): Promise<{ deliveredCount: number; invalidTokens: string[] }> {
  const defaultSender: NativePushSenderFn = (device, payload) =>
    device.platform === 'ios'
      ? sendViaApnsHttp2(device, payload)
      : sendViaFcmHttpV1(device, payload);
  const sender: NativePushSenderFn = testNativePushSenderOverride || defaultSender;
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
