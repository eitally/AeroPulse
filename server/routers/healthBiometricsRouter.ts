import express, { type Request, type Response } from 'express';
import { getVerifiedSessionClaims, isCanonicalAuthenticatedClaims } from '../securityUtils.ts';
import {
  deleteTenantVault,
  loadTenantVaultAsync,
  sanitizeTenantId,
  saveTenantVaultAsync,
} from '../tokenVault.ts';
import {
  normalizeNativeHealthSamples,
  type NativeHealthSyncSummary,
  type NormalizedHealthBiometricRecord,
} from '../../src/utils/nativeHealthSync.ts';
import type { NativeHealthRecoverySample } from '../../src/utils/nativeMobileBridge.ts';

export const healthBiometricsRouter = express.Router();

interface StoredHealthBiometricsEnvelope {
  source: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT';
  lastSyncedAt: string;
  sdnnBaselineMs: number | null;
  rmssdBaselineMs: number | null;
  records: NormalizedHealthBiometricRecord[];
}

function resolveHealthVaultKey(req: Request): string | null {
  const claims = getVerifiedSessionClaims(req);
  if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) return null;
  const sub = String(claims.sub || '').trim();
  const anchor = sub.startsWith('usr_') ? sub : claims.sid;
  return `native_health_biometrics_${sanitizeTenantId(anchor)}`;
}

/**
 * GET /api/health/biometrics/status
 * Returns Apple HealthKit / Android Health Connect nocturnal recovery sync summary
 * (first-party non-Strava biometrics — Clean-Room AI Firewall compliant).
 */
healthBiometricsRouter.get('/api/health/biometrics/status', async (req: Request, res: Response) => {
  const vaultKey = resolveHealthVaultKey(req);
  if (!vaultKey) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }
  const stored = await loadTenantVaultAsync<StoredHealthBiometricsEnvelope | null>(vaultKey, null);
  if (!stored || !Array.isArray(stored.records) || stored.records.length === 0) {
    const empty: NativeHealthSyncSummary = {
      connected: false,
      source: null,
      lastSyncedAt: null,
      daysSynced: 0,
      latestDay: null,
      sdnnBaselineMs: null,
      rmssdBaselineMs: null,
    };
    res.json({ ok: true, summary: empty, records: [] });
    return;
  }
  const summary: NativeHealthSyncSummary = {
    connected: true,
    source: stored.source,
    lastSyncedAt: stored.lastSyncedAt,
    daysSynced: stored.records.length,
    latestDay: stored.records[stored.records.length - 1] || null,
    sdnnBaselineMs: stored.sdnnBaselineMs,
    rmssdBaselineMs: stored.rmssdBaselineMs,
  };
  res.json({ ok: true, summary, records: stored.records });
});

/**
 * POST /api/health/biometrics/sync
 * Ingests Apple HealthKit (SDNN) or Android Health Connect (RMSSD) nocturnal sleep & HRV records,
 * normalizes SDNN separately from RMSSD against 14-day baselines, and persists to encrypted vault.
 */
healthBiometricsRouter.post('/api/health/biometrics/sync', async (req: Request, res: Response) => {
  const vaultKey = resolveHealthVaultKey(req);
  if (!vaultKey) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }
  const body = (req.body || {}) as {
    source?: unknown;
    samples?: unknown;
  };
  const source: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT' =
    body.source === 'HEALTH_CONNECT' ? 'HEALTH_CONNECT' : 'APPLE_HEALTHKIT';
  const rawSamples = Array.isArray(body.samples) ? body.samples : [];
  if (rawSamples.length === 0) {
    res.status(400).json({ ok: false, error: 'At least one daily sleep/HRV recovery sample is required.' });
    return;
  }

  const sanitizedInputs: NativeHealthRecoverySample[] = rawSamples.slice(0, 45).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      date: String(obj.date || '').slice(0, 10),
      source,
      ...(typeof obj.sleepSecs === 'number' ? { sleepSecs: obj.sleepSecs } : {}),
      ...(typeof obj.deepSleepSecs === 'number' ? { deepSleepSecs: obj.deepSleepSecs } : {}),
      ...(typeof obj.remSleepSecs === 'number' ? { remSleepSecs: obj.remSleepSecs } : {}),
      ...(typeof obj.sleepScore === 'number' ? { sleepScore: obj.sleepScore } : {}),
      ...(typeof obj.restingHR === 'number' ? { restingHR: obj.restingHR } : {}),
      ...(typeof obj.hrvSdnnMs === 'number' ? { hrvSdnnMs: obj.hrvSdnnMs } : {}),
      ...(typeof obj.hrvRmssdMs === 'number' ? { hrvRmssdMs: obj.hrvRmssdMs } : {}),
    };
  });

  const existing = await loadTenantVaultAsync<StoredHealthBiometricsEnvelope | null>(vaultKey, null);
  const combinedRaw: NativeHealthRecoverySample[] = [
    ...(existing?.records || []).map((r) => ({
      date: r.date,
      source: r.source,
      sleepSecs: r.sleepSecs,
      deepSleepSecs: r.deepSleepSecs,
      remSleepSecs: r.remSleepSecs,
      sleepScore: r.sleepScore,
      restingHR: r.restingHR,
      hrvSdnnMs: r.hrvSdnnMs,
      hrvRmssdMs: r.hrvRmssdMs,
    })),
    ...sanitizedInputs,
  ];

  const nowIso = new Date().toISOString();
  const normalized = normalizeNativeHealthSamples(combinedRaw, nowIso);
  if (normalized.records.length === 0) {
    res.status(400).json({ ok: false, error: 'No valid YYYY-MM-DD biometric samples provided.' });
    return;
  }

  const trimmedRecords = normalized.records.slice(-60);
  const envelope: StoredHealthBiometricsEnvelope = {
    source,
    lastSyncedAt: nowIso,
    sdnnBaselineMs: normalized.sdnnBaselineMs,
    rmssdBaselineMs: normalized.rmssdBaselineMs,
    records: trimmedRecords,
  };
  await saveTenantVaultAsync(vaultKey, envelope);

  const summary: NativeHealthSyncSummary = {
    connected: true,
    source,
    lastSyncedAt: nowIso,
    daysSynced: trimmedRecords.length,
    latestDay: trimmedRecords[trimmedRecords.length - 1] || null,
    sdnnBaselineMs: normalized.sdnnBaselineMs,
    rmssdBaselineMs: normalized.rmssdBaselineMs,
  };

  res.json({ ok: true, summary, records: trimmedRecords });
});

/**
 * DELETE /api/health/biometrics/disconnect
 * Purges stored Apple HealthKit / Health Connect biometric recovery records for the signed-in user.
 */
healthBiometricsRouter.delete(
  '/api/health/biometrics/disconnect',
  async (req: Request, res: Response) => {
    const vaultKey = resolveHealthVaultKey(req);
    if (!vaultKey) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }
    await deleteTenantVault(vaultKey).catch(() => undefined);
    res.json({ ok: true });
  }
);
