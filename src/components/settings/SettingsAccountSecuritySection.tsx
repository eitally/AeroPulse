import React, { useEffect, useState } from 'react';
import { Check, Download, Shield } from '../icons/PhosphorIcons';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { isPasskeySupported, registerPasskey } from '../../utils/passkeyAuth';
import { exportUserAccountDataApi } from '../../utils/teamLifecycleApi';

interface ServerAuthCapabilities {
  googleAuth: boolean;
  appleAuth: boolean;
  resendEmail: boolean;
}

export interface SettingsAccountSecuritySectionProps {
  onOpenWatchesTab?: () => void;
}

export const SettingsAccountSecuritySection: React.FC<SettingsAccountSecuritySectionProps> = ({
  onOpenWatchesTab,
}) => {
  const {
    currentUser,
    onUserUpdated,
    connectionStatus,
    isSampleDemoMode,
  } = useSessionAuth();

  const [caps, setCaps] = useState<ServerAuthCapabilities>({
    googleAuth: true,
    appleAuth: false,
    resendEmail: true,
  });
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [busyMethod, setBusyMethod] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Inline Email Magic Link state
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailInput, setEmailInput] = useState(currentUser?.email || '');
  const [devMagicLinkUrl, setDevMagicLinkUrl] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser?.email) {
      setEmailInput((prev) => prev || currentUser.email || '');
    }
  }, [currentUser?.email]);

  useEffect(() => {
    let cancelled = false;
    void isPasskeySupported().then((ok) => {
      if (!cancelled) setPasskeySupported(ok);
    });
    fetch('/api/health', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            integrations?: {
              googleAuth?: boolean;
              appleAuth?: boolean;
              resendEmail?: boolean;
            };
          } | null
        ) => {
          if (cancelled || !data?.integrations) return;
          setCaps({
            googleAuth: Boolean(data.integrations.googleAuth),
            appleAuth: Boolean(data.integrations.appleAuth),
            resendEmail: Boolean(data.integrations.resendEmail),
          });
        }
      )
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const linkedProviders = new Set((currentUser?.authProviders || []).map((p) => p.provider));
  const hasGoogle = linkedProviders.has('google');
  const hasApple = linkedProviders.has('apple');
  const hasEmail = Boolean(currentUser?.email || linkedProviders.has('magic_link'));
  const passkeyCount = currentUser?.passkeys?.length || 0;
  const hasStrava = Boolean(connectionStatus.stravaConnected || linkedProviders.has('strava'));

  const handleLinkOAuth = async (provider: 'google' | 'apple') => {
    setBusyMethod(provider);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/auth/${provider}/url`, { credentials: 'include' });
      const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || `Could not start ${provider} sign-in.`);
      }
      window.location.href = data.url;
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : `Unable to link ${provider} right now.`,
      });
      setBusyMethod(null);
    }
  };

  const handleSendMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setFeedback({ tone: 'err', text: 'Please enter a valid email address.' });
      return;
    }
    setBusyMethod('email');
    setFeedback(null);
    setDevMagicLinkUrl(null);
    try {
      const resp = await fetch('/api/auth/magic-link/send', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        devVerifyUrl?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || 'Could not send sign-in link.');
      }
      if (data.devVerifyUrl) {
        setDevMagicLinkUrl(data.devVerifyUrl);
      }
      setFeedback({
        tone: 'ok',
        text: `Verification link sent to ${cleanEmail}. Open it to link email sign-in to your account.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to send email link.',
      });
    } finally {
      setBusyMethod(null);
    }
  };

  const handleAddPasskey = async () => {
    setBusyMethod('passkey');
    setFeedback(null);
    try {
      const result = await registerPasskey(
        currentUser?.email || emailInput.trim(),
        currentUser?.name || connectionStatus.stravaAthleteName || 'MeetReady Athlete'
      );
      if (!result.ok || !result.user) {
        throw new Error(result.error || 'Passkey registration cancelled.');
      }
      onUserUpdated(result.user);
      setFeedback({
        tone: 'ok',
        text: 'Passkey added! You can now sign in with Face ID, Touch ID, or your device key.',
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to register passkey.',
      });
    } finally {
      setBusyMethod(null);
    }
  };

  const handleExportJson = async () => {
    setBusyMethod('export');
    setFeedback(null);
    try {
      const { blob, filename } = await exportUserAccountDataApi('json');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || `meetready-account-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({ tone: 'ok', text: 'Downloaded your personal MeetReady account export.' });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not export account data.',
      });
    } finally {
      setBusyMethod(null);
    }
  };

  return (
    <div
      id="settings-signin-methods"
      data-testid="settings-signin-methods"
      className="space-y-3 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-[#1E4D36] dark:text-[#86efac]" />
            <span>Sign-In Methods &amp; Account</span>
          </h3>
          <p className="text-[11px] text-ap-muted dark:text-ap-muted-dark mt-0.5">
            Link Google, Apple, Email, or a Passkey so your MeetReady account stays independent of Strava. Existing Strava, Intervals.icu, plans, gear &amp; team memberships migrate automatically.
          </p>
        </div>
        {!isSampleDemoMode && (
          <button
            type="button"
            disabled={busyMethod === 'export'}
            onClick={() => void handleExportJson()}
            className="min-h-[34px] px-3 py-1 rounded-xl bg-[var(--mr-wb-inset)] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{busyMethod === 'export' ? 'Exporting…' : 'Export Data'}</span>
          </button>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.tone === 'err' ? 'alert' : 'status'}
          className={`rounded-2xl px-4 py-2.5 text-xs font-medium ${
            feedback.tone === 'err'
              ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-500/10 text-[#1E4D36] dark:text-[#86efac]'
          }`}
        >
          <span>{feedback.text}</span>
          {devMagicLinkUrl && (
            <a href={devMagicLinkUrl} className="ml-2 underline font-semibold">
              Open dev link →
            </a>
          )}
        </div>
      )}

      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] text-xs">
        {/* Google */}
        <div className="py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-ap-ink dark:text-ap-chalk">Google</div>
            <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
              {hasGoogle
                ? currentUser?.email || 'Linked to your MeetReady account'
                : 'Recommended primary sign-in with verified email'}
            </div>
          </div>
          {hasGoogle ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/12 text-[#1E4D36] dark:text-[#86efac] font-mono text-[11px] font-semibold">
              <Check className="w-3 h-3" />
              <span>Linked</span>
            </span>
          ) : caps.googleAuth ? (
            <button
              type="button"
              data-testid="settings-link-google-btn"
              disabled={isSampleDemoMode || busyMethod === 'google'}
              onClick={() => void handleLinkOAuth('google')}
              className="min-h-[34px] px-3.5 py-1 rounded-xl bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413] hover:opacity-90 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {busyMethod === 'google' ? 'Redirecting…' : 'Link Google'}
            </button>
          ) : (
            <span className="text-[11px] text-ap-muted dark:text-ap-muted-dark">Not configured</span>
          )}
        </div>

        {/* Apple (shown when configured or already linked) */}
        {(caps.appleAuth || hasApple) && (
          <div className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-ap-ink dark:text-ap-chalk">Apple</div>
              <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                Sign in with Apple (supports Hide My Email &amp; iOS Face ID)
              </div>
            </div>
            {hasApple ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/12 text-[#1E4D36] dark:text-[#86efac] font-mono text-[11px] font-semibold">
                <Check className="w-3 h-3" />
                <span>Linked</span>
              </span>
            ) : (
              <button
                type="button"
                data-testid="settings-link-apple-btn"
                disabled={isSampleDemoMode || busyMethod === 'apple'}
                onClick={() => void handleLinkOAuth('apple')}
                className="min-h-[34px] px-3.5 py-1 rounded-xl bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413] hover:opacity-90 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyMethod === 'apple' ? 'Redirecting…' : 'Link Apple'}
              </button>
            )}
          </div>
        )}

        {/* Email Magic Link */}
        <div className="py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-ap-ink dark:text-ap-chalk">Email Sign-In Link</div>
              <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                {hasEmail && currentUser?.email
                  ? `Verified email: ${currentUser.email}`
                  : 'Passwordless 1-click sign-in link sent to your inbox'}
              </div>
            </div>
            {hasEmail && currentUser?.email ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/12 text-[#1E4D36] dark:text-[#86efac] font-mono text-[11px] font-semibold">
                <Check className="w-3 h-3" />
                <span>Linked</span>
              </span>
            ) : (
              <button
                type="button"
                data-testid="settings-link-email-toggle"
                disabled={isSampleDemoMode}
                onClick={() => setShowEmailForm((prev) => !prev)}
                className="min-h-[34px] px-3.5 py-1 rounded-xl bg-[var(--mr-wb-inset)] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer disabled:opacity-50"
              >
                {showEmailForm ? 'Cancel' : 'Add Email Sign-In'}
              </button>
            )}
          </div>

          {showEmailForm && !isSampleDemoMode && (
            <form
              onSubmit={(e) => void handleSendMagicLink(e)}
              className="rounded-2xl bg-[var(--mr-wb-inset)]/55 p-3 flex flex-wrap items-center gap-2"
            >
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="you@example.com"
                aria-label="Email address for magic link sign-in"
                className="flex-1 min-w-[200px] min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#1a1d1b] text-xs text-ap-ink dark:text-ap-chalk"
              />
              <button
                type="submit"
                disabled={busyMethod === 'email'}
                className="ap-btn-primary min-h-[36px] px-4 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {busyMethod === 'email' ? 'Sending…' : 'Send Sign-In Link'}
              </button>
            </form>
          )}
        </div>

        {/* Passkey */}
        {passkeySupported && (
          <div className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                Passkey (Face ID / Touch ID)
              </div>
              <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                {passkeyCount > 0
                  ? `${passkeyCount} passkey${passkeyCount === 1 ? '' : 's'} registered on this account`
                  : 'Instant biometric sign-in without passwords'}
              </div>
            </div>
            <button
              type="button"
              data-testid="settings-add-passkey-btn"
              disabled={isSampleDemoMode || busyMethod === 'passkey'}
              onClick={() => void handleAddPasskey()}
              className="min-h-[34px] px-3.5 py-1 rounded-xl bg-[var(--mr-wb-inset)] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer disabled:opacity-50"
            >
              {busyMethod === 'passkey'
                ? 'Waiting…'
                : passkeyCount > 0
                  ? 'Add Another Passkey'
                  : 'Add Passkey'}
            </button>
          </div>
        )}

        {/* Strava Identity Row */}
        <div className="py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-ap-ink dark:text-ap-chalk">Strava</div>
            <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
              {hasStrava
                ? `Connected${connectionStatus.stravaAthleteName ? ` as ${connectionStatus.stravaAthleteName}` : ''} · Manages workout sync`
                : 'Connect Strava for workout sync in Watches & Sync'}
            </div>
          </div>
          {hasStrava ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/12 text-[#1E4D36] dark:text-[#86efac] font-mono text-[11px] font-semibold">
              <Check className="w-3 h-3" />
              <span>Linked</span>
            </span>
          ) : onOpenWatchesTab ? (
            <button
              type="button"
              onClick={onOpenWatchesTab}
              className="min-h-[34px] px-3 py-1 rounded-xl bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              Connect in Watches &amp; Sync →
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
