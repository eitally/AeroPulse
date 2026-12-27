import React, { useEffect, useState } from 'react';
import type { UnifiedActivity } from '../types';
import { Heart, RefreshCw, ShieldCheck } from './icons/PhosphorIcons';
import { useOptionalTelemetryWorkspace } from '../contexts/TelemetryWorkspaceContext';
import {
  enableNativeHealthBackgroundSync,
  queryNativeHealthWorkouts,
} from '../utils/nativeHardwarePlugins';
import {
  getNativePlatform,
  isNativeCapacitorApp,
  readNativeHealthRecoveryDays,
  type NativeHealthRecoverySample,
} from '../utils/nativeMobileBridge';
import {
  NATIVE_HEALTH_ENABLED_STORAGE_KEY,
  normalizeNativeHealthSamples,
  normalizeNativeHealthWorkoutsToActivities,
  type NativeHealthSyncSummary,
} from '../utils/nativeHealthSync';
import { buildThreshSessionHeaders } from '../utils/teamLifecycleApi';

export interface NativeHealthConnectCardProps {
  isSampleDemoMode?: boolean;
  onBiometricsSynced?: (summary: NativeHealthSyncSummary) => void;
  onWorkoutsSynced?: (activities: UnifiedActivity[]) => void;
}

export const NativeHealthConnectCard: React.FC<NativeHealthConnectCardProps> = ({
  isSampleDemoMode = false,
  onBiometricsSynced,
  onWorkoutsSynced,
}) => {
  const workspace = useOptionalTelemetryWorkspace();
  const platform = getNativePlatform();
  const isNative = isNativeCapacitorApp();
  const defaultSource: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT' =
    platform === 'android' ? 'HEALTH_CONNECT' : 'APPLE_HEALTHKIT';

  const [summary, setSummary] = useState<NativeHealthSyncSummary | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncedWorkoutCount, setSyncedWorkoutCount] = useState<number | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [manualSleepHours, setManualSleepHours] = useState('8.1');
  const [manualRhr, setManualRhr] = useState('48');
  const [manualHrv, setManualHrv] = useState('64');
  const [manualMetric, setManualMetric] = useState<'SDNN' | 'RMSSD'>(
    defaultSource === 'APPLE_HEALTHKIT' ? 'SDNN' : 'RMSSD'
  );

  useEffect(() => {
    if (isSampleDemoMode) return;
    let cancelled = false;
    fetch('/api/health/biometrics/status', {
      headers: buildThreshSessionHeaders(),
      credentials: 'include',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; summary?: NativeHealthSyncSummary } | null) => {
        if (!cancelled && data?.ok && data.summary) {
          setSummary(data.summary);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isSampleDemoMode]);

  const submitSamples = async (
    source: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT',
    samples: NativeHealthRecoverySample[]
  ) => {
    setSyncing(true);
    setStatusNote(null);
    try {
      if (isSampleDemoMode) {
        const norm = normalizeNativeHealthSamples(samples);
        const next: NativeHealthSyncSummary = {
          connected: true,
          source,
          lastSyncedAt: new Date().toISOString(),
          daysSynced: norm.records.length,
          latestDay: norm.records[norm.records.length - 1] || null,
          sdnnBaselineMs: norm.sdnnBaselineMs,
          rmssdBaselineMs: norm.rmssdBaselineMs,
        };
        setSummary(next);
        onBiometricsSynced?.(next);
        setStatusNote(
          `Synced ${norm.records.length} recovery day${norm.records.length === 1 ? '' : 's'} (Demo preview — normalized ${manualMetric} baseline).`
        );
        return;
      }

      const resp = await fetch('/api/health/biometrics/sync', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildThreshSessionHeaders(),
        },
        body: JSON.stringify({ source, samples }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        summary?: NativeHealthSyncSummary;
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.summary) {
        setStatusNote(json.error || 'Could not sync native biometric recovery.');
        return;
      }
      setSummary(json.summary);
      onBiometricsSynced?.(json.summary);
      setStatusNote(
        `Synced ${json.summary.daysSynced} day${json.summary.daysSynced === 1 ? '' : 's'} from ${
          source === 'APPLE_HEALTHKIT' ? 'Apple HealthKit' : 'Android Health Connect'
        }.`
      );
    } catch {
      setStatusNote('Network error syncing nocturnal sleep & HRV recovery.');
    } finally {
      setSyncing(false);
    }
  };

  const handleNativeSync = async () => {
    setSyncing(true);
    setStatusNote(null);
    try {
      const recoveryRes = await readNativeHealthRecoveryDays(14);
      const rawWorkouts = recoveryRes.ok ? await queryNativeHealthWorkouts(30) : [];
      const normalizedWorkouts = normalizeNativeHealthWorkoutsToActivities(rawWorkouts, {
        source: defaultSource,
        athleteProfile: workspace?.effectiveAthleteProfile,
      });

      const importedCount = normalizedWorkouts.activities.length;
      if (importedCount > 0) {
        workspace?.handleImportMultipleParsedActivities(normalizedWorkouts.activities);
        onWorkoutsSynced?.(normalizedWorkouts.activities);
        setSyncedWorkoutCount(importedCount);
      }

      if (recoveryRes.ok) {
        try {
          window.localStorage.setItem(NATIVE_HEALTH_ENABLED_STORAGE_KEY, '1');
        } catch {
          // ignore storage failures
        }
        void enableNativeHealthBackgroundSync();
      }

      const recoveryCount = recoveryRes.ok ? recoveryRes.samples.length : 0;
      if (recoveryCount > 0) {
        await submitSamples(recoveryRes.source, recoveryRes.samples);
      }

      if (importedCount === 0 && recoveryCount === 0) {
        setStatusNote(
          recoveryRes.error ||
            (normalizedWorkouts.skippedStravaCount > 0
              ? `Skipped ${normalizedWorkouts.skippedStravaCount} Strava-authored HealthKit workout${normalizedWorkouts.skippedStravaCount === 1 ? '' : 's'} (use Strava connect instead).`
              : 'No recent workouts, sleep, or HRV samples returned by the device health bridge.')
        );
        return;
      }

      const parts: string[] = [];
      if (importedCount > 0) {
        parts.push(`${importedCount} workout${importedCount === 1 ? '' : 's'}`);
      }
      if (recoveryCount > 0) {
        parts.push(`${recoveryCount} recovery day${recoveryCount === 1 ? '' : 's'}`);
      }
      const skipSuffix =
        normalizedWorkouts.skippedStravaCount > 0
          ? ` (skipped ${normalizedWorkouts.skippedStravaCount} Strava duplicate${normalizedWorkouts.skippedStravaCount === 1 ? '' : 's'})`
          : '';
      const sourceLabel =
        defaultSource === 'APPLE_HEALTHKIT' ? 'Apple HealthKit' : 'Android Health Connect';
      setStatusNote(`Synced ${parts.join(' and ')} from ${sourceLabel}${skipSuffix}.`);
    } finally {
      setSyncing(false);
    }
  };

  const handleManualRecoverySync = async (e: React.FormEvent) => {
    e.preventDefault();
    const hours = Number(manualSleepHours);
    const rhr = Number(manualRhr);
    const hrv = Number(manualHrv);
    const todayIso = new Date().toISOString().slice(0, 10);
    const source: 'APPLE_HEALTHKIT' | 'HEALTH_CONNECT' =
      manualMetric === 'SDNN' ? 'APPLE_HEALTHKIT' : 'HEALTH_CONNECT';
    await submitSamples(source, [
      {
        date: todayIso,
        source,
        ...(Number.isFinite(hours) && hours > 0 ? { sleepSecs: Math.round(hours * 3600) } : {}),
        ...(Number.isFinite(rhr) && rhr > 0 ? { restingHR: Math.round(rhr) } : {}),
        ...(manualMetric === 'SDNN' && Number.isFinite(hrv) && hrv > 0
          ? { hrvSdnnMs: hrv }
          : manualMetric === 'RMSSD' && Number.isFinite(hrv) && hrv > 0
            ? { hrvRmssdMs: hrv }
            : {}),
      },
    ]);
  };

  const handleDisconnect = async () => {
    try {
      window.localStorage.removeItem(NATIVE_HEALTH_ENABLED_STORAGE_KEY);
    } catch {
      // ignore storage failures
    }
    if (!isSampleDemoMode) {
      await fetch('/api/health/biometrics/disconnect', {
        method: 'DELETE',
        credentials: 'include',
        headers: buildThreshSessionHeaders(),
      }).catch(() => undefined);
    }
    setSummary(null);
    setSyncedWorkoutCount(null);
    setStatusNote('Disconnected Apple Health / Health Connect sync.');
  };

  const isConnected = Boolean(summary?.connected);

  return (
    <details
      open={isConnected || isNative}
      data-testid="datasource-native-health-card"
      className="liquid-glass rounded-2xl p-4 sm:p-5 group"
    >
      <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-3 select-none">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Heart className="w-4 h-4 ap-text-brand shrink-0" weight="fill" />
            <h3 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
              Apple HealthKit &amp; Android Health Connect
            </h3>
            {isConnected ? (
              <span className="ap-status-prime px-2.5 py-0.5 text-2xs font-mono font-semibold">
                Synced · {summary?.daysSynced || 0}d
              </span>
            ) : (
              <span className="ap-status-info px-2.5 py-0.5 text-2xs font-mono">
                {isNative ? 'Native Bridge Ready' : 'iOS & Android Recovery'}
              </span>
            )}
          </div>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-1">
            Syncs Apple Watch workouts, nocturnal sleep stages, resting HR, and overnight HRV (SDNN normalized separately from RMSSD).
          </p>
        </div>
        <span className="text-xs font-semibold ap-text-brand">
          {isConnected ? 'Manage' : '+ Connect'}
        </span>
      </summary>

      <div className="mt-4 pt-3 border-t border-[var(--mr-wb-hairline)] space-y-3">
        <div className="rounded-xl ap-card-inset px-3 py-2 flex items-start gap-2 text-2xs text-ap-ink dark:text-ap-chalk">
          <ShieldCheck className="w-3.5 h-3.5 ap-text-brand shrink-0 mt-0.5" />
          <span>
            <strong>First-Party Biometric Recovery:</strong> Apple Health &amp; Health Connect sleep/HRV bypass Strava clean-room blind spots and normalize Apple Watch <code>SDNN</code> separately from optical <code>RMSSD</code> baselines.
          </span>
        </div>

        {isNative && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="native-health-sync-btn"
              disabled={syncing}
              onClick={() => void handleNativeSync()}
              className="flex-1 min-w-[200px] ap-btn-primary min-h-[44px] flex items-center justify-center gap-2 font-semibold text-xs cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>
                {syncing
                  ? 'Syncing Health…'
                  : defaultSource === 'APPLE_HEALTHKIT'
                    ? 'Sync Apple Health (Workouts, Sleep & HRV)'
                    : 'Sync Health Connect (Workouts, Sleep & HRV)'}
              </span>
            </button>
            {isConnected && (
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="ap-btn-secondary !min-h-[44px] px-3 text-xs cursor-pointer"
              >
                Disconnect
              </button>
            )}
          </div>
        )}

        <form onSubmit={(e) => void handleManualRecoverySync(e)} className="space-y-2.5">
          <div className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            {isNative ? 'Manual Recovery Override (Today)' : 'Quick Sleep & HRV Sync (Apple Watch SDNN / Health Connect RMSSD)'}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <label className="text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark space-y-1">
              <span>Sleep (hrs)</span>
              <input
                type="number"
                step="0.1"
                min="2"
                max="16"
                value={manualSleepHours}
                onChange={(e) => setManualSleepHours(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
              />
            </label>
            <label className="text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark space-y-1">
              <span>Resting HR</span>
              <input
                type="number"
                min="30"
                max="120"
                value={manualRhr}
                onChange={(e) => setManualRhr(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
              />
            </label>
            <label className="text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark space-y-1">
              <span>HRV (ms)</span>
              <input
                type="number"
                min="10"
                max="220"
                value={manualHrv}
                onChange={(e) => setManualHrv(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
              />
            </label>
            <label className="text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark space-y-1">
              <span>HRV Metric</span>
              <select
                value={manualMetric}
                onChange={(e) => setManualMetric(e.target.value === 'RMSSD' ? 'RMSSD' : 'SDNN')}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 text-xs font-mono text-ap-ink dark:text-ap-chalk"
              >
                <option value="SDNN">Apple SDNN</option>
                <option value="RMSSD">Health Connect RMSSD</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="submit"
              data-testid="native-health-manual-sync-btn"
              disabled={syncing}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {syncing ? 'Saving…' : 'Sync Recovery Snapshot'}
            </button>
            {isConnected && !isNative && (
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="mr-action-quiet !min-h-[44px] sm:!min-h-[32px] !px-2.5 text-2xs hover:text-rose-600 cursor-pointer"
              >
                Disconnect
              </button>
            )}
          </div>
        </form>

        {(summary?.latestDay || (syncedWorkoutCount !== null && syncedWorkoutCount > 0)) && (
          <div
            data-testid="native-health-summary-pill"
            className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark flex flex-wrap gap-2"
          >
            {syncedWorkoutCount !== null && syncedWorkoutCount > 0 && (
              <span>{syncedWorkoutCount} workout{syncedWorkoutCount === 1 ? '' : 's'} imported</span>
            )}
            {summary?.latestDay && (
              <span>
                {syncedWorkoutCount ? '· ' : ''}Latest: {summary.latestDay.date}
              </span>
            )}
            {summary?.latestDay?.sleepScore !== undefined && (
              <span>· Sleep {summary.latestDay.sleepScore}/100</span>
            )}
            {summary?.latestDay?.hrvMetricType && summary?.latestDay?.hrvBaselineMs !== undefined && (
              <span>
                · {summary.latestDay.hrvMetricType} baseline {summary.latestDay.hrvBaselineMs}ms
              </span>
            )}
          </div>
        )}

        {statusNote && (
          <p role="status" className="text-2xs font-semibold ap-text-brand">
            {statusNote}
          </p>
        )}
      </div>
    </details>
  );
};
