import React from 'react';
import {
  Check,
  ExternalLink,
  Lightning,
  RefreshCw,
} from '../icons/PhosphorIcons';
import type {
  ConnectionStatus,
  StravaSyncWindow,
  TeamSummaryWithRole,
  ThreshUser,
} from '../../types';
import type { FirstRunCalibrationPayload } from '../StravaAuthGate';

export interface AuthOptionalAddonsStepProps {
  formId: string;
  status: ConnectionStatus;
  localUser: ThreshUser | null;
  syncWindow: StravaSyncWindow;
  isSyncing?: boolean;
  isEntering: boolean;
  isGarminConnected: boolean;
  secondaryConnected: boolean;
  busy: boolean;
  claimedTeamsState: {
    teams: TeamSummaryWithRole[];
    activeTeamId?: string;
    sessionToken?: string;
    calibratedFtp?: number;
    calibratedPace?: string;
    safeSportEnforced?: boolean;
  } | null;
  expandGarmin: boolean;
  setExpandGarmin: React.Dispatch<React.SetStateAction<boolean>>;
  garminPersonalKey: string;
  setGarminPersonalKey: React.Dispatch<React.SetStateAction<string>>;
  isConnectingGarmin: boolean;
  expandIntervals: boolean;
  setExpandIntervals: React.Dispatch<React.SetStateAction<boolean>>;
  intervalsAthleteId: string;
  setIntervalsAthleteId: React.Dispatch<React.SetStateAction<string>>;
  intervalsApiKey: string;
  setIntervalsApiKey: React.Dispatch<React.SetStateAction<string>>;
  isConnectingIntervals: boolean;
  setStep: React.Dispatch<React.SetStateAction<1 | 2 | 3>>;
  onOpenArchiveWizard: () => void;
  onLaunchIntervalsOAuth?: () => Promise<void>;
  onLaunchGarminOAuth?: () => Promise<void>;
  onLaunchCorosOAuth?: () => Promise<void>;
  onLaunchWahooOAuth?: () => Promise<void>;
  onLaunchPolarOAuth?: () => Promise<void>;
  handleConnectGarminInline: (e: React.FormEvent) => Promise<void>;
  handleConnectIntervalsInline: (e: React.FormEvent) => Promise<void>;
  handleFinalizeOnboarding: (
    entryTarget?: FirstRunCalibrationPayload['entryTarget']
  ) => Promise<void>;
}

export const AuthOptionalAddonsStep: React.FC<AuthOptionalAddonsStepProps> = ({
  formId,
  status,
  localUser,
  syncWindow,
  isSyncing,
  isEntering,
  isGarminConnected,
  secondaryConnected,
  busy,
  claimedTeamsState,
  expandGarmin,
  setExpandGarmin,
  garminPersonalKey,
  setGarminPersonalKey,
  isConnectingGarmin,
  expandIntervals,
  setExpandIntervals,
  intervalsAthleteId,
  setIntervalsAthleteId,
  intervalsApiKey,
  setIntervalsApiKey,
  isConnectingIntervals,
  setStep,
  onOpenArchiveWizard,
  onLaunchIntervalsOAuth,
  onLaunchGarminOAuth,
  onLaunchCorosOAuth,
  onLaunchWahooOAuth,
  onLaunchPolarOAuth,
  handleConnectGarminInline,
  handleConnectIntervalsInline,
  handleFinalizeOnboarding,
}) => {
  const [addonNotice, setAddonNotice] = React.useState<string | null>(null);

  const launchFallbackOAuth = async (urlPath: string, label: string) => {
    setAddonNotice(null);
    const popup = window.open(
      'about:blank',
      'aeropulse_oauth_popup',
      'width=600,height=720,scrollbars=yes,resizable=yes'
    );
    try {
      const resp = await fetch(`${urlPath}?flow=popup`, { credentials: 'include' });
      const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        if (popup && !popup.closed) popup.close();
        setAddonNotice(data.error || `${label} OAuth is not configured on this server yet.`);
        return;
      }
      if (popup && !popup.closed) {
        popup.location.href = data.url;
      } else {
        window.location.href = data.url;
      }
    } catch {
      if (popup && !popup.closed) popup.close();
      setAddonNotice(`Unable to start ${label} OAuth.`);
    }
  };

  return (
            <div className="space-y-5 relative z-10">
              <div className="space-y-1.5">
                {isSyncing && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-2xs font-mono ap-text-strava inline-flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      <span>Syncing Strava in background…</span>
                    </span>
                  </div>
                )}
                <h1 className="text-2xl font-bold tracking-tight text-ap-ink dark:text-ap-chalk">
                  Add Overnight Sleep &amp; HRV (Optional)
                </h1>
                <p className="text-sm text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                  {status.stravaConnected ? (
                    <>
                      Strava is already handling your sign-in{syncWindow !== 'none' ? ' and workout sync' : ''}. Optionally link <strong>Garmin Connect</strong> or <strong>Intervals.icu</strong> for overnight HRV, Sleep Score, and Resting HR—or enter MeetReady right now.
                    </>
                  ) : (
                    <>
                      Your MeetReady account is active. Optionally link <strong>Garmin Connect</strong>, <strong>COROS</strong>, <strong>Intervals.icu</strong>, <strong>Wahoo</strong>, or <strong>Polar</strong> for automatic workout &amp; overnight HRV sync—or enter MeetReady right now.
                    </>
                  )}
                </p>
                {addonNotice && (
                  <p role="status" className="text-xs rounded-xl ap-status-caution px-3 py-2">
                    {addonNotice}
                  </p>
                )}
              </div>

              <div className="space-y-3">
                {/* Optional Card 1: Garmin Connect */}
                <div className="bg-[var(--mr-wb-inset)] liquid-glass rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                          Garmin Connect
                        </h2>
                        {isGarminConnected ? (
                          <span className="ap-status-prime px-2.5 py-0.5 rounded-full text-2xs font-mono font-semibold">
                            Connected ✓
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-2xs font-mono uppercase bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark">
                            Optional
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                        Adds overnight HRV (rMSSD), Sleep Score, Resting HR, and 1-click watch workout pushes.
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-expanded={expandGarmin}
                      onClick={() => setExpandGarmin((prev) => !prev)}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] text-xs shrink-0 cursor-pointer"
                    >
                      {isGarminConnected ? 'Update' : expandGarmin ? 'Hide' : 'Connect'}
                    </button>
                  </div>

                  {expandGarmin && (
                    <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-3">
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchGarminOAuth
                            ? void onLaunchGarminOAuth()
                            : void launchFallbackOAuth('/api/garmin/auth/url', 'Garmin Connect')
                        }
                        disabled={busy}
                        className="w-full ap-btn-primary !min-h-[44px] flex items-center justify-center gap-2 font-semibold text-xs cursor-pointer shadow-sm"
                      >
                        <Lightning className="w-4 h-4 shrink-0" />
                        <span>1-Click Connect with Garmin Partner (OAuth 2.0 PKCE)</span>
                      </button>

                      <form
                        onSubmit={handleConnectGarminInline}
                        className="space-y-2.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-ap-muted dark:text-ap-muted-dark">
                            Or paste a read-only Garmin Personal API Key (<code className="font-mono">GCDC_...</code>):
                          </span>
                          <a
                            href="https://connect.garmin.com/app/settings/personalApiToken"
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold ap-text-brand hover:opacity-80 inline-flex items-center gap-1"
                          >
                            <span>Get Key from Garmin</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="password"
                            required
                            aria-label="Garmin Personal API Key"
                            value={garminPersonalKey}
                            onChange={(e) => setGarminPersonalKey(e.target.value)}
                            placeholder="GCDC_00000000-0000-..."
                            className="flex-1 min-h-[44px] sm:min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
                          />
                          <button
                            type="submit"
                            disabled={busy || !garminPersonalKey.trim()}
                            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[42px] text-xs shrink-0 cursor-pointer"
                          >
                            {isConnectingGarmin ? 'Linking…' : 'Link Garmin Key'}
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>

                {/* Optional Card 2: Intervals.icu */}
                <div className="bg-[var(--mr-wb-inset)] liquid-glass rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                          Intervals.icu
                        </h2>
                        {status.intervalsConnected ? (
                          <span className="ap-status-prime px-2.5 py-0.5 rounded-full text-2xs font-mono font-semibold">
                            Connected ✓
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-2xs font-mono uppercase bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark">
                            Optional
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                        Syncs Intervals.icu connected devices (Garmin, COROS, Suunto, Polar, Wahoo), eFTP curves, and planned calendar workouts.
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-expanded={expandIntervals}
                      onClick={() => setExpandIntervals((prev) => !prev)}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] text-xs shrink-0 cursor-pointer"
                    >
                      {status.intervalsConnected ? 'Update' : expandIntervals ? 'Hide' : 'Connect'}
                    </button>
                  </div>

                  {expandIntervals && (
                    <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-3">
                      {onLaunchIntervalsOAuth && (
                        <button
                          type="button"
                          onClick={() => onLaunchIntervalsOAuth?.()}
                          className="w-full ap-btn-primary !min-h-[44px] flex items-center justify-center gap-2 font-semibold text-xs cursor-pointer shadow-sm"
                        >
                          <Lightning className="w-4 h-4 shrink-0" />
                          <span>1-Click Connect with Intervals.icu (OAuth 2.0)</span>
                        </button>
                      )}

                      <details className="text-2xs text-ap-muted dark:text-ap-muted-dark group/api">
                        <summary className="cursor-pointer hover:text-ap-ink dark:hover:text-ap-chalk select-none py-1">
                          Power-User Option: Connect via Personal API Key
                        </summary>
                        <form
                          onSubmit={handleConnectIntervalsInline}
                          className="pt-2 space-y-2.5"
                        >
                          <div className="flex items-center justify-between text-2xs">
                            <span className="text-ap-muted dark:text-ap-muted-dark">
                              Enter Athlete ID (<code className="font-mono">0</code> for self) &amp; API Key:
                            </span>
                            <a
                              href="https://intervals.icu/settings"
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold ap-text-brand hover:opacity-80 inline-flex items-center gap-1"
                            >
                              <span>Intervals.icu Settings</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <input
                              type="text"
                              aria-label="Intervals.icu Athlete ID"
                              value={intervalsAthleteId}
                              onChange={(e) => setIntervalsAthleteId(e.target.value)}
                              placeholder="0 or i12345"
                              className="sm:col-span-3 min-h-[44px] sm:min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
                            />
                            <input
                              type="password"
                              required
                              aria-label="Intervals.icu API Key"
                              value={intervalsApiKey}
                              onChange={(e) => setIntervalsApiKey(e.target.value)}
                              placeholder="Intervals.icu API Key"
                              className="sm:col-span-6 min-h-[44px] sm:min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
                            />
                            <button
                              type="submit"
                              disabled={busy || !intervalsApiKey.trim()}
                              className="sm:col-span-3 ap-btn-primary !min-h-[44px] sm:!min-h-[42px] text-xs cursor-pointer"
                            >
                              {isConnectingIntervals ? 'Linking…' : 'Connect'}
                            </button>
                          </div>
                        </form>
                      </details>
                    </div>
                  )}
                </div>
                {/* Optional Card 3: Wahoo Cloud API */}
                <div className="bg-[var(--mr-wb-inset)] liquid-glass rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                          Wahoo Cloud API
                        </h2>
                        {status.wahooConnected ? (
                          <span className="ap-status-prime px-2.5 py-0.5 rounded-full text-2xs font-mono font-semibold">
                            Connected ({status.wahooAthleteName || 'Wahoo'}) ✓
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-2xs font-mono uppercase bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark">
                            Optional
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                        ELEMNT bike computer rides, KICKR sessions &amp; FIT files.
                      </p>
                    </div>
                    {!status.wahooConnected && onLaunchWahooOAuth && (
                      <button
                        type="button"
                        onClick={() => onLaunchWahooOAuth?.()}
                        disabled={busy}
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] text-xs shrink-0 cursor-pointer"
                      >
                        Connect
                      </button>
                    )}
                  </div>
                </div>

                {/* Optional Card 4: Polar AccessLink */}
                <div className="bg-[var(--mr-wb-inset)] liquid-glass rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                          Polar AccessLink
                        </h2>
                        {status.polarConnected ? (
                          <span className="ap-status-prime px-2.5 py-0.5 rounded-full text-2xs font-mono font-semibold">
                            Connected ({status.polarAthleteName || 'Polar'}) ✓
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-2xs font-mono uppercase bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark">
                            Optional
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                        Grit X, Vantage, Pacer, H10 &amp; running load telemetry.
                      </p>
                    </div>
                    {!status.polarConnected && onLaunchPolarOAuth && (
                      <button
                        type="button"
                        onClick={() => onLaunchPolarOAuth?.()}
                        disabled={busy}
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] text-xs shrink-0 cursor-pointer"
                      >
                        Connect
                      </button>
                    )}
                  </div>
                </div>

                {/* Optional Card 5: COROS Open API */}
                <div className="bg-[var(--mr-wb-inset)] liquid-glass rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                          COROS Open API
                        </h2>
                        {status.corosConnected ? (
                          <span className="ap-status-prime px-2.5 py-0.5 rounded-full text-2xs font-mono font-semibold">
                            Connected ({status.corosAthleteName || 'COROS'}) ✓
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-2xs font-mono uppercase bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark">
                            Optional
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                        PACE, APEX, VERTIX, DURA 2-way workout sync &amp; track push.
                      </p>
                    </div>
                    {!status.corosConnected && (
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchCorosOAuth
                            ? void onLaunchCorosOAuth()
                            : void launchFallbackOAuth('/api/coros/auth/url', 'COROS')
                        }
                        disabled={busy}
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] text-xs shrink-0 cursor-pointer"
                      >
                        Connect
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-[var(--mr-wb-inset)] liquid-glass px-3.5 py-2.5 text-2xs text-ap-muted dark:text-ap-muted-dark flex items-center justify-between flex-wrap gap-2">
                <span>
                  <strong>Smart Deduplication:</strong> Connecting Garmin, COROS, Intervals.icu, Wahoo, or Polar alongside Strava merges matching workouts automatically—never duplicates.
                </span>
                {!claimedTeamsState && (
                  <button
                    type="button"
                    onClick={() => void handleFinalizeOnboarding('CREATE_TEAM')}
                    disabled={busy}
                    className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px] !px-2.5 font-semibold ap-text-brand cursor-pointer shrink-0"
                  >
                    Coach? Set up a Team Workspace →
                  </button>
                )}
              </div>

              <div className="pt-1 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="ap-btn-secondary text-xs cursor-pointer"
                >
                  ← Back to Sync Choice
                </button>

                <button
                  type="button"
                  onClick={() => void handleFinalizeOnboarding('WORKSPACE')}
                  disabled={busy}
                  className="ap-btn-primary text-sm px-6 cursor-pointer"
                >
                  {isEntering ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>
                    {secondaryConnected
                      ? 'Continue to MeetReady →'
                      : 'Skip for Now — Enter MeetReady →'}
                  </span>
                </button>
              </div>
            </div>
  );
};
