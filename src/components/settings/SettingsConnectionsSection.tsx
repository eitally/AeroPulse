import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  RefreshCw,
  Shield,
  Upload,
} from '../icons/PhosphorIcons';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useTelemetryWorkspace } from '../../contexts/TelemetryWorkspaceContext';
import { NativeHealthConnectCard } from '../NativeHealthConnectCard';
import type { MapTileProvider, StravaSyncWindow } from '../../types';

const STRAVA_WINDOW_OPTIONS: ReadonlyArray<{ id: StravaSyncWindow; label: string }> = [
  { id: '90d', label: '90 Days' },
  { id: '180d', label: '6 Months' },
  { id: 'all', label: 'All-Time' },
  { id: 'none', label: 'Pause Sync' },
];

export interface SettingsConnectionsSectionProps {
  onOpenSignInMethods?: () => void;
}

export const SettingsConnectionsSection: React.FC<SettingsConnectionsSectionProps> = ({
  onOpenSignInMethods,
}) => {
  const {
    currentUser,
    hasStandaloneAccount,
    connectionStatus,
    intervalsConnected,
    isSyncing,
    syncError,
    idbSavedAt,
    persistedWorkoutCount,
    isSampleDemoMode,
    onLaunchStravaOAuth,
    onDisconnectStrava,
    onUpdateStravaSyncPolicy,
    onLaunchIntervalsOAuth,
    onConnectIntervals,
    onDisconnectIntervals,
    onLaunchGarminOAuth,
    onDisconnectGarmin,
    onLaunchCorosOAuth,
    onDisconnectCoros,
    onLaunchWahooOAuth,
    onDisconnectWahoo,
    onLaunchPolarOAuth,
    onDisconnectPolar,
    onSyncNow,
    onRebuildPersistedArchive,
    onImportBatchActivities,
    onSaveMapTileConfig,
  } = useSessionAuth();

  const {
    effectiveActivities,
    handleOpenDataSources,
    handleOpenDataSourcesModal,
  } = useTelemetryWorkspace();

  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Strava inline sync policy state
  const [stravaWindow, setStravaWindow] = useState<StravaSyncWindow>(
    connectionStatus.stravaSyncPolicy?.window || '90d'
  );
  const [includeProfileAndGear, setIncludeProfileAndGear] = useState<boolean>(
    connectionStatus.stravaSyncPolicy?.importProfileAndGear !== false
  );
  const [isSavingPolicy, setIsSavingPolicy] = useState(false);

  // Intervals.icu optional API key inline toggle
  const [showIntervalsApiKey, setShowIntervalsApiKey] = useState(false);
  const [intervalsAthleteIdInput, setIntervalsAthleteIdInput] = useState(
    connectionStatus.intervalsAthleteId || '0'
  );
  const [intervalsApiKeyInput, setIntervalsApiKeyInput] = useState('');

  // File upload (.FIT / .GPX / .TCX / .ZIP)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isImportingFiles, setIsImportingFiles] = useState(false);
  const [importProgressText, setImportProgressText] = useState<string | null>(null);

  // Advanced options (collapsed by default)
  const [showOtherWatches, setShowOtherWatches] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [mapProvider, setMapProvider] = useState<MapTileProvider>(
    connectionStatus.mapTileProvider || 'OSM_KEYLESS'
  );
  const [mapApiKey, setMapApiKey] = useState(connectionStatus.mapTileApiKey || '');
  const [isSavingMap, setIsSavingMap] = useState(false);

  useEffect(() => {
    if (connectionStatus.stravaSyncPolicy?.window) {
      setStravaWindow(connectionStatus.stravaSyncPolicy.window);
    }
    if (typeof connectionStatus.stravaSyncPolicy?.importProfileAndGear === 'boolean') {
      setIncludeProfileAndGear(connectionStatus.stravaSyncPolicy.importProfileAndGear);
    }
  }, [
    connectionStatus.stravaSyncPolicy?.window,
    connectionStatus.stravaSyncPolicy?.importProfileAndGear,
  ]);

  const showNotice = (tone: 'ok' | 'err', text: string) => {
    setFeedback({ tone, text });
    if (tone === 'ok') {
      window.setTimeout(() => {
        setFeedback((prev) => (prev?.text === text ? null : prev));
      }, 4500);
    }
  };

  const runAction = async (
    key: string,
    fn: () => Promise<void> | void,
    successText?: string
  ) => {
    setBusyProvider(key);
    setFeedback(null);
    try {
      await fn();
      if (successText) showNotice('ok', successText);
    } catch (err) {
      showNotice(
        'err',
        err instanceof Error ? err.message : 'Unable to update connection right now.'
      );
    } finally {
      setBusyProvider(null);
    }
  };

  const handleChangeStravaWindow = async (
    nextWindow: StravaSyncWindow,
    nextIncludeGear = includeProfileAndGear
  ) => {
    setStravaWindow(nextWindow);
    setIncludeProfileAndGear(nextIncludeGear);
    if (!onUpdateStravaSyncPolicy) return;
    setIsSavingPolicy(true);
    setFeedback(null);
    try {
      const updated = await onUpdateStravaSyncPolicy(nextWindow, nextIncludeGear);
      if (updated) {
        if (nextWindow !== 'none') {
          await onSyncNow(nextWindow === 'all', nextWindow);
          showNotice('ok', `Strava sync window updated to ${STRAVA_WINDOW_OPTIONS.find((o) => o.id === nextWindow)?.label || nextWindow}.`);
        } else {
          showNotice('ok', 'Strava workout sync paused (sign-in identity kept active).');
        }
      }
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not update Strava sync window.');
    } finally {
      setIsSavingPolicy(false);
    }
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsImportingFiles(true);
    setImportProgressText('Reading workout files…');
    setFeedback(null);
    try {
      const { importWorkoutFilesOrArchive } = await import('../../utils/archiveImporter');
      const result = await importWorkoutFilesOrArchive({
        files: Array.from(files),
        existingActivities: effectiveActivities,
        onProgress: (progress) => {
          setImportProgressText(
            `Parsing ${progress.processed}/${progress.total} (${progress.importedCount} new)…`
          );
        },
      });
      if (result.importedActivities.length > 0) {
        onImportBatchActivities(result.importedActivities);
        showNotice(
          'ok',
          `Imported ${result.importedActivities.length} workout${result.importedActivities.length === 1 ? '' : 's'} into your archive.`
        );
      } else {
        showNotice(
          'ok',
          result.skippedFiles.length > 0
            ? `All ${result.skippedFiles.length} workout(s) were already in your archive.`
            : 'No new .FIT, .GPX, or .TCX workouts found in those files.'
        );
      }
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Failed to parse workout file.');
    } finally {
      setIsImportingFiles(false);
      setImportProgressText(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const authMethodLabels = (() => {
    const providers = currentUser?.authProviders?.map((p) => p.provider) || [];
    const labels: string[] = [];
    if (providers.includes('google')) labels.push('Google');
    if (providers.includes('apple')) labels.push('Apple');
    if (providers.includes('passkey')) labels.push('Passkey');
    if (providers.includes('magic_link')) labels.push('Email');
    if (providers.includes('strava') || connectionStatus.stravaConnected) {
      labels.push('Strava');
    }
    return labels.length > 0 ? labels.join(' + ') : 'Local Session';
  })();

  const isCloudPostgres = connectionStatus.vaultStorageBackend === 'POSTGRES';
  const totalSessions = Math.max(persistedWorkoutCount, effectiveActivities.length);

  const watchProviders: Array<{
    id: string;
    name: string;
    desc: string;
    connected: boolean;
    connectedLabel?: string;
    configured: boolean;
    onConnect?: () => Promise<void>;
    onDisconnect?: () => Promise<void> | void;
    disconnectLabel?: string;
    unconfiguredHint?: string;
  }> = [
    {
      id: 'strava',
      name: 'Strava',
      desc: 'Activities, HR/pace/power streams & private clean-room sync',
      connected: Boolean(connectionStatus.stravaConnected),
      connectedLabel: connectionStatus.stravaAthleteName
        ? `Connected · ${connectionStatus.stravaAthleteName}`
        : 'Connected',
      configured: connectionStatus.stravaConfigured !== false,
      onConnect: () => onLaunchStravaOAuth('cloud'),
      onDisconnect: onDisconnectStrava,
      disconnectLabel: hasStandaloneAccount ? 'Disconnect' : 'Disconnect & Sign Out',
    },
    {
      id: 'intervals',
      name: 'Intervals.icu',
      desc: 'Cross-platform wellness, eFTP & structured workout push to Garmin, COROS, Suunto & Wahoo',
      connected: Boolean(intervalsConnected),
      connectedLabel: connectionStatus.intervalsAthleteName
        ? `Connected · ${connectionStatus.intervalsAthleteName}`
        : connectionStatus.intervalsAthleteId && connectionStatus.intervalsAthleteId !== '0'
          ? `Connected · ${connectionStatus.intervalsAthleteId}`
          : 'Connected',
      configured: Boolean(connectionStatus.intervalsConfigured),
      onConnect: onLaunchIntervalsOAuth,
      onDisconnect: onDisconnectIntervals,
    },
    {
      id: 'garmin',
      name: 'Garmin Connect',
      desc: 'Direct watch sync, HRV, sleep & Training Status',
      connected: Boolean(connectionStatus.garminConnected),
      connectedLabel: connectionStatus.garminAthleteName
        ? `Connected · ${connectionStatus.garminAthleteName}`
        : 'Connected',
      configured: Boolean(connectionStatus.garminConfigured),
      onConnect: onLaunchGarminOAuth,
      onDisconnect: onDisconnectGarmin,
      unconfiguredHint: 'Sync Garmin via Intervals.icu or .FIT upload',
    },
    {
      id: 'coros',
      name: 'COROS',
      desc: 'Direct COROS Training Hub watch activities & pace streams',
      connected: Boolean(connectionStatus.corosConnected),
      connectedLabel: connectionStatus.corosAthleteName
        ? `Connected · ${connectionStatus.corosAthleteName}`
        : 'Connected',
      configured: Boolean(connectionStatus.corosConfigured),
      onConnect: onLaunchCorosOAuth,
      onDisconnect: onDisconnectCoros,
      unconfiguredHint: 'Sync COROS via Intervals.icu or .FIT upload',
    },
    {
      id: 'wahoo',
      name: 'Wahoo Fitness',
      desc: 'ELEMNT bike computers, KICKR trainers & workouts',
      connected: Boolean(connectionStatus.wahooConnected),
      connectedLabel: connectionStatus.wahooAthleteName
        ? `Connected · ${connectionStatus.wahooAthleteName}`
        : 'Connected',
      configured: Boolean(connectionStatus.wahooConfigured),
      onConnect: onLaunchWahooOAuth,
      onDisconnect: onDisconnectWahoo,
      unconfiguredHint: 'Sync Wahoo via Intervals.icu or .FIT upload',
    },
    {
      id: 'polar',
      name: 'Polar Flow',
      desc: 'Polar Vantage/Pacer workouts & nightly recovery',
      connected: Boolean(connectionStatus.polarConnected),
      connectedLabel: connectionStatus.polarAthleteName
        ? `Connected · ${connectionStatus.polarAthleteName}`
        : 'Connected',
      configured: Boolean(connectionStatus.polarConfigured),
      onConnect: onLaunchPolarOAuth,
      onDisconnect: onDisconnectPolar,
      unconfiguredHint: 'Sync Polar via Intervals.icu or .FIT upload',
    },
  ];

  return (
    <div data-testid="settings-connections-panel" className="space-y-6 max-w-3xl">
      {/* Header + Primary Sync Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2">
            <Database className="w-4 h-4 text-[#1E4D36] dark:text-[#86efac]" />
            <span>Watches &amp; Sync</span>
          </h2>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
            Connect platforms directly, control sync history, or drop .FIT / .GPX workout files.
          </p>
        </div>

        <button
          type="button"
          data-testid="settings-sync-now-btn"
          disabled={isSyncing}
          onClick={() => void runAction('sync-now', () => onSyncNow(true), 'Telemetry sync complete.')}
          className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] !px-4 !py-1.5 text-xs cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
        </button>
      </div>

      {/* Compact 1-Line Cloud Status Pill */}
      <div
        data-testid="settings-cloud-persistence-strip"
        className="rounded-2xl bg-[var(--mr-wb-inset)]/55 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="inline-flex items-center gap-2 font-medium text-ap-ink dark:text-ap-chalk min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isSampleDemoMode ? 'bg-amber-500' : 'bg-[#1E4D36] dark:bg-[#4ade80]'
            }`}
            aria-hidden="true"
          />
          <span className="truncate font-mono text-[11px] tabular-nums">
            {isSampleDemoMode
              ? `Demo mode · ${totalSessions.toLocaleString()} sessions`
              : `${isCloudPostgres ? 'Cloud synced' : 'Synced'} · ${totalSessions.toLocaleString()} sessions · ${authMethodLabels}`}
          </span>
        </div>
        {!isSampleDemoMode && onOpenSignInMethods && (
          <button
            type="button"
            data-testid="settings-add-backup-signin-btn"
            onClick={onOpenSignInMethods}
            className="text-[11px] font-semibold ap-text-brand whitespace-nowrap cursor-pointer"
          >
            Manage sign-in →
          </button>
        )}
      </div>

      {/* Live Feedback or Sync Error */}
      {(feedback || syncError) && (
        <div
          role={feedback?.tone === 'err' || syncError ? 'alert' : 'status'}
          className={`rounded-2xl px-4 py-2.5 text-xs font-medium ${
            feedback?.tone === 'err' || (!feedback && syncError)
              ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-500/10 text-[#1E4D36] dark:text-[#86efac]'
          }`}
        >
          {feedback?.text || syncError}
        </div>
      )}

      {/* Direct 1-Click Connected Services List */}
      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] text-xs">
        {watchProviders
          .filter((p) => p.connected || p.configured || p.id === 'strava' || p.id === 'intervals')
          .map((provider) => {
          const isBusy = busyProvider === provider.id;
          return (
            <div key={provider.id} className="py-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-ap-ink dark:text-ap-chalk">
                      {provider.name}
                    </span>
                    {provider.connected ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 text-[#1E4D36] dark:text-[#86efac] font-mono text-[10px] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-current" />
                        <span>{provider.connectedLabel || 'Connected'}</span>
                      </span>
                    ) : !provider.configured && provider.id !== 'intervals' ? (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--mr-wb-inset)] font-mono text-[10px] font-medium text-ap-muted dark:text-ap-muted-dark">
                        Via Intervals.icu / .FIT
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark mt-0.5">
                    {!provider.connected && !provider.configured && provider.unconfiguredHint
                      ? provider.unconfiguredHint
                      : provider.desc}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {provider.connected ? (
                    <button
                      type="button"
                      data-testid={`settings-disconnect-${provider.id}-btn`}
                      disabled={isBusy}
                      onClick={() => {
                        if (!provider.onDisconnect) return;
                        void runAction(
                          provider.id,
                          provider.onDisconnect,
                          `${provider.name} disconnected.`
                        );
                      }}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 !py-1.5 text-xs hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? 'Working…' : provider.disconnectLabel || 'Disconnect'}
                    </button>
                  ) : provider.configured && provider.onConnect ? (
                    <button
                      type="button"
                      data-testid={`settings-connect-${provider.id}-btn`}
                      disabled={isBusy}
                      onClick={() => void runAction(provider.id, provider.onConnect!)}
                      className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-4 !py-1.5 text-xs cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? 'Connecting…' : `Connect ${provider.name}`}
                    </button>
                  ) : provider.id === 'intervals' ? (
                    <button
                      type="button"
                      data-testid="settings-intervals-apikey-toggle"
                      onClick={() => setShowIntervalsApiKey((prev) => !prev)}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 !py-1.5 text-xs cursor-pointer"
                    >
                      {showIntervalsApiKey ? 'Hide API Key' : 'Connect via API Key'}
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Inline Strava Sync Window & Profile/Gear Toggle (When Connected) */}
              {provider.id === 'strava' && provider.connected && onUpdateStravaSyncPolicy && (
                <div className="rounded-2xl bg-[var(--mr-wb-inset)]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-ap-ink dark:text-ap-chalk">
                      Strava Sync Window
                    </div>
                    <label className="inline-flex items-center gap-2 text-[11px] text-ap-muted dark:text-ap-muted-dark cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeProfileAndGear}
                        disabled={isSavingPolicy}
                        onChange={(e) =>
                          void handleChangeStravaWindow(stravaWindow, e.target.checked)
                        }
                        className="w-3.5 h-3.5 accent-[#B83A24] cursor-pointer"
                      />
                      <span>Import Strava shoes, bikes &amp; athlete thresholds</span>
                    </label>
                  </div>

                  <div
                    role="group"
                    aria-label="Strava history sync window"
                    className="mr-pill-group flex-wrap"
                  >
                    {STRAVA_WINDOW_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`settings-strava-window-${opt.id}`}
                        disabled={isSavingPolicy || isSyncing}
                        aria-pressed={stravaWindow === opt.id}
                        onClick={() => void handleChangeStravaWindow(opt.id)}
                        className="mr-pill-btn min-h-[44px] sm:min-h-[30px] disabled:opacity-50"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Optional Inline Intervals.icu API Key Fallback */}
              {provider.id === 'intervals' && !provider.connected && (
                <div className="space-y-2">
                  {provider.configured && (
                    <button
                      type="button"
                      onClick={() => setShowIntervalsApiKey((prev) => !prev)}
                      className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2.5 text-[11px] -ml-2.5"
                    >
                      {showIntervalsApiKey ? 'Hide manual API key option' : 'Or connect with a personal Intervals.icu API key'}
                    </button>
                  )}
                  {showIntervalsApiKey && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!intervalsApiKeyInput.trim()) return;
                        void runAction(
                          'intervals-key',
                          async () => {
                            await onConnectIntervals(
                              intervalsAthleteIdInput.trim() || '0',
                              intervalsApiKeyInput.trim()
                            );
                            setIntervalsApiKeyInput('');
                            setShowIntervalsApiKey(false);
                          },
                          'Intervals.icu connected via personal API key.'
                        );
                      }}
                      className="rounded-2xl bg-[var(--mr-wb-inset)]/55 p-3.5 flex flex-wrap items-end gap-2.5"
                    >
                      <label className="space-y-1 flex-1 min-w-[120px]">
                        <span className="text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark block">
                          Athlete ID
                        </span>
                        <input
                          type="text"
                          value={intervalsAthleteIdInput}
                          onChange={(e) => setIntervalsAthleteIdInput(e.target.value)}
                          placeholder="0 (auto)"
                          className="w-full min-h-[44px] sm:min-h-[36px] px-3 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-xs text-ap-ink dark:text-ap-chalk"
                        />
                      </label>
                      <label className="space-y-1 flex-[2] min-w-[180px]">
                        <span className="text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark block">
                          Personal API Key
                        </span>
                        <input
                          type="password"
                          value={intervalsApiKeyInput}
                          onChange={(e) => setIntervalsApiKeyInput(e.target.value)}
                          placeholder="Paste from Intervals.icu Developer Settings"
                          className="w-full min-h-[44px] sm:min-h-[36px] px-3 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-xs text-ap-ink dark:text-ap-chalk"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={busyProvider === 'intervals-key' || !intervalsApiKeyInput.trim()}
                        className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-4 text-xs cursor-pointer disabled:opacity-50"
                      >
                        {busyProvider === 'intervals-key' ? 'Saving…' : 'Connect'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {(() => {
          const otherProviders = watchProviders.filter(
            (p) => !p.connected && !p.configured && p.id !== 'strava' && p.id !== 'intervals'
          );
          if (otherProviders.length === 0) return null;
          return (
            <div className="py-3">
              <button
                type="button"
                data-testid="settings-other-watches-toggle"
                aria-expanded={showOtherWatches}
                onClick={() => setShowOtherWatches((p) => !p)}
                className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                    Other watches ({otherProviders.map((p) => p.name.split(' ')[0]).join(', ')})
                  </div>
                  <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                    Sync via Intervals.icu or .FIT / .GPX upload
                  </div>
                </div>
                {showOtherWatches ? (
                  <ChevronUp className="w-4 h-4 shrink-0 text-ap-muted" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0 text-ap-muted" />
                )}
              </button>
              {showOtherWatches && (
                <div className="mt-2 pt-2 border-t border-black/[0.05] dark:border-white/[0.06] space-y-2 text-[11px] text-ap-muted dark:text-ap-muted-dark">
                  {otherProviders.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ap-ink dark:text-ap-chalk">{p.name}</span>
                      <span>Via Intervals.icu / .FIT</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Apple HealthKit & Android Health Connect (Direct In-Page Biometrics Sync) */}
      <NativeHealthConnectCard isSampleDemoMode={isSampleDemoMode} />

      {/* Direct Workout File Upload (.FIT / .GPX / .TCX / .ZIP) */}
      <div className="rounded-2xl bg-[var(--mr-wb-inset)]/45 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5 ap-text-brand" />
            <span>Upload Watch Files (.FIT, .GPX, .TCX or Bulk .ZIP)</span>
          </div>
          <p className="text-[11px] text-ap-muted dark:text-ap-muted-dark mt-0.5">
            {importProgressText ||
              'Import individual workouts or a full Garmin/Strava export archive directly from your device.'}
          </p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".fit,.gpx,.tcx,.zip,.gz"
          aria-label="Upload workout files"
          onChange={(e) => void handleFileUpload(e.target.files)}
          className="hidden"
        />
        <button
          type="button"
          data-testid="settings-upload-workout-files-btn"
          disabled={isImportingFiles}
          onClick={() => fileInputRef.current?.click()}
          className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] !px-4 !py-1.5 !bg-[var(--mr-wb-surface)] text-xs cursor-pointer disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{isImportingFiles ? 'Importing…' : 'Choose Files'}</span>
        </button>
      </div>

      {/* Collapsible Advanced & Maintenance Options (Out of Sight by Default) */}
      <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06]">
        <button
          type="button"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((p) => !p)}
          className="w-full min-h-[44px] sm:min-h-[34px] py-2 flex items-center justify-between gap-2 text-xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            <span>Advanced Sync, Map Tiles &amp; Cache Tools</span>
          </span>
          {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showAdvanced && (
          <div className="mt-3 space-y-4 rounded-2xl bg-[var(--mr-wb-inset)]/40 p-4 text-xs">
            {/* Map Tile Provider */}
            <div className="space-y-2">
              <div className="font-semibold text-ap-ink dark:text-ap-chalk">Route Map Tiles</div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Map tile provider"
                  value={mapProvider}
                  onChange={(e) => setMapProvider(e.target.value as MapTileProvider)}
                  className="min-h-[44px] sm:min-h-[36px] px-3 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                >
                  <option value="OSM_KEYLESS">OpenStreetMap / Carto (Free Default)</option>
                  <option value="MAPBOX">Mapbox Outdoor</option>
                  <option value="THUNDERFOREST">Thunderforest Outdoors</option>
                </select>
                {mapProvider !== 'OSM_KEYLESS' && (
                  <input
                    type="password"
                    value={mapApiKey}
                    onChange={(e) => setMapApiKey(e.target.value)}
                    placeholder="Provider API Key"
                    className="flex-1 min-w-[160px] min-h-[44px] sm:min-h-[36px] px-3 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] font-mono text-xs text-ap-ink dark:text-ap-chalk"
                  />
                )}
                <button
                  type="button"
                  disabled={isSavingMap}
                  onClick={() => {
                    setIsSavingMap(true);
                    void runAction(
                      'map-tiles',
                      () => onSaveMapTileConfig(mapProvider, mapApiKey.trim()),
                      'Route map tile settings saved.'
                    ).finally(() => setIsSavingMap(false));
                  }}
                  className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 !bg-[var(--mr-wb-surface)] text-xs cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingMap ? 'Saving…' : 'Save'}</span>
                </button>
              </div>
            </div>

            {/* Maintenance & Legacy Modal Escape Hatch */}
            <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={busyProvider === 'rebuild'}
                onClick={() =>
                  void runAction(
                    'rebuild',
                    onRebuildPersistedArchive,
                    'Local browser workout cache rebuilt cleanly.'
                  )
                }
                className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3.5 !bg-[var(--mr-wb-surface)] text-xs cursor-pointer"
              >
                {busyProvider === 'rebuild' ? 'Rebuilding…' : 'Rebuild Local Workout Cache'}
              </button>

              <button
                type="button"
                data-testid="settings-open-data-sources-btn"
                onClick={handleOpenDataSourcesModal || handleOpenDataSources}
                className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px] !px-3 text-[11px]"
              >
                Open Developer &amp; Backup Bundle Tools
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
