import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Moon,
  RefreshCw,
  Sun,
  X,
} from '../icons/PhosphorIcons';
import {
  BREAK_LANE_M_ARROW_PATH,
  BREAK_LANE_M_LANES_PATH,
} from '../../utils/brandVectors';
import type { TeamInvitePreviewPayload } from '../../types';
import { computeAccessibleTeamPalette } from '../../physiology/teamOnboardingEngine';
import { applyTeamBrandToDocument } from '../../utils/teamBrandDom';
import {
  clearPendingSharedWorkout,
  peekPendingSharedWorkout,
} from '../../utils/shareWorkoutEngine';
import { AeroPulseLogo } from '../AeroPulseLogo';
import type { StravaOAuthJoinContext } from '../StravaAuthGate';
import { AuthByoStravaKeysSection } from './AuthByoStravaKeysSection';
import { HomepagePillarShowcase } from './HomepagePillarShowcase';
import {
  HOMEPAGE_SEASON_EDITIONS,
  HeroSeasonArtwork,
  type HomepageSeasonEditionId,
  getHomepageSeasonEdition,
} from './homepageSeasonalThemes';
import { useSeasonalTheme } from '../../utils/seasonalThemeEngine';
import {
  AppleLogoIcon,
  GoogleGIcon,
  PENDING_TEAM_JOIN_STORAGE_KEY,
  StravaChevronMark,
  detectEmbeddedWebView,
} from './authGateShared';
import {
  isNativeCapacitorApp,
  openNativeOAuthUrl,
  persistNativeSessionToken,
} from '../../utils/nativeMobileBridge';
import {
  createNativePkceChallenge,
  exchangeNativeAuthCode,
  setNativeTransportToken,
} from '../../utils/nativeApiTransport';
import {
  isNativeAppleSignInAvailable,
  openNativeSystemAuthSession,
  signInWithAppleNative,
} from '../../utils/nativeHardwarePlugins';

export interface AuthLandingStepOneProps {
  formId: string;
  initialEmail?: string;
  activeBrand?: NonNullable<TeamInvitePreviewPayload['brand']> | null;
  invitePreview: TeamInvitePreviewPayload | null;
  onboardingRole: 'ATHLETE' | 'COACH';
  selectOnboardingRole: (nextRole: 'ATHLETE' | 'COACH') => void;
  currentJoinContext?: StravaOAuthJoinContext;
  showTeamCodeDrawer: boolean;
  setShowTeamCodeDrawer: React.Dispatch<React.SetStateAction<boolean>>;
  joinCodeInput: string;
  setJoinCodeInput: React.Dispatch<React.SetStateAction<string>>;
  joinSlug?: string;
  setJoinSlug: React.Dispatch<React.SetStateAction<string | undefined>>;
  inviteToken: string;
  setInviteToken: React.Dispatch<React.SetStateAction<string>>;
  setInvitePreview: React.Dispatch<React.SetStateAction<TeamInvitePreviewPayload | null>>;
  isLoadingPreview: boolean;
  lookupTeamPreview: (
    codeOrSlug: string,
    token?: string,
    explicitSlug?: string,
    overrideEmail?: string
  ) => Promise<void>;
  errorMessage: string | null;
  joinError: string | null;
  setJoinError: React.Dispatch<React.SetStateAction<string | null>>;
  stepNotice: string | null;
  setStepNotice: React.Dispatch<React.SetStateAction<string | null>>;
  isDark: boolean;
  onToggleDark?: () => void;
  onEnterSampleDemo?: (preferredRole?: 'ATHLETE' | 'COACH' | 'SCHOOL_ATHLETE' | 'INDEPENDENT_ATHLETE') => void;
  onOpenFanView?: () => void;
  onOpenMeetCompanion?: (slug?: string) => void;
  onOpenBrandStudio?: () => void;
  onOpenCoppaModal: () => void;
  busy: boolean;
  isRedirecting: boolean;
  setIsExchanging: (val: boolean) => void;
  handleStravaLaunchClick: (
    oauthMode?: 'cloud' | 'localhost',
    forcePrompt?: boolean
  ) => Promise<void>;
  showByoStravaSection: boolean;
  showCustomStravaKeys: boolean;
  setShowCustomStravaKeys: React.Dispatch<React.SetStateAction<boolean>>;
  currentHostname: string;
  stravaClientId: string;
  setStravaClientId: (val: string) => void;
  stravaClientSecret: string;
  setStravaClientSecret: (val: string) => void;
  savedStravaClientId?: string;
  handleSaveKeysAndLaunchStrava: (e: React.FormEvent) => Promise<void>;
  onExchangeStravaCode?: (codeOrUrl: string) => Promise<void>;
  onSaveStravaDirectToken?: (refreshToken: string, accessToken?: string) => Promise<void>;
}

export const AuthLandingStepOne: React.FC<AuthLandingStepOneProps> = ({
  formId,
  initialEmail = '',
  activeBrand,
  invitePreview,
  onboardingRole,
  selectOnboardingRole,
  currentJoinContext,
  showTeamCodeDrawer: _showTeamCodeDrawer,
  setShowTeamCodeDrawer: _setShowTeamCodeDrawer,
  joinCodeInput,
  setJoinCodeInput,
  joinSlug,
  setJoinSlug,
  inviteToken,
  setInviteToken,
  setInvitePreview,
  isLoadingPreview: _isLoadingPreview,
  lookupTeamPreview: _lookupTeamPreview,
  errorMessage,
  joinError,
  setJoinError,
  stepNotice,
  setStepNotice,
  isDark,
  onToggleDark,
  onEnterSampleDemo,
  onOpenFanView,
  onOpenMeetCompanion,
  onOpenBrandStudio,
  onOpenCoppaModal,
  busy,
  isRedirecting,
  setIsExchanging,
  handleStravaLaunchClick,
  showByoStravaSection,
  showCustomStravaKeys,
  setShowCustomStravaKeys,
  currentHostname,
  stravaClientId,
  setStravaClientId,
  stravaClientSecret,
  setStravaClientSecret,
  savedStravaClientId,
  handleSaveKeysAndLaunchStrava,
  onExchangeStravaCode,
  onSaveStravaDirectToken,
}) => {
  const isEmbeddedWebView = useMemo(() => detectEmbeddedWebView(), []);
  const [appleAuthConfigured, setAppleAuthConfigured] = useState(false);
  const [magicLinkEmail, setMagicLinkEmail] = useState(initialEmail);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [magicLinkDevUrl, setMagicLinkDevUrl] = useState<string | null>(null);
  const [isSendingMagicLink, setIsSendingMagicLink] = useState(false);
  const [isGoogleRedirecting, setIsGoogleRedirecting] = useState(false);
  const [isAppleRedirecting, setIsAppleRedirecting] = useState(false);
  const [authTab, setAuthTab] = useState<'COACH' | 'ATHLETE' | 'PARENT'>(() => {
    try {
      if (
        typeof window !== 'undefined' &&
        (localStorage.getItem('thresh_onboarding_parent_intent') === '1' ||
          sessionStorage.getItem('thresh_onboarding_parent_intent') === '1')
      ) {
        return 'PARENT';
      }
    } catch {
      // ignore
    }
    return onboardingRole;
  });
  const {
    activeSeasonEdition,
    autoSeasonEdition: autoSeasonId,
    setSeasonalPreference,
  } = useSeasonalTheme();
  const [pendingSharedWorkout, setPendingSharedWorkout] = useState(() =>
    peekPendingSharedWorkout()
  );
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  const [isSignInModalOpen, setIsSignInModalOpen] = useState<boolean>(() => {
    const hasInviteOrAuthState = Boolean(
      activeBrand || invitePreview || errorMessage || joinError || stepNotice || initialEmail
    );
    if (hasInviteOrAuthState) return true;
    if (typeof window === 'undefined') return false;
    try {
      const qs = new URLSearchParams(window.location.search);
      return (
        qs.has('signin') ||
        qs.has('role') ||
        qs.has('join') ||
        window.location.pathname.startsWith('/join/')
      );
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    let cancelled = false;
    fetch('/api/health', { credentials: 'omit' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { integrations?: { appleAuth?: boolean } } | null) => {
        if (!cancelled && data?.integrations?.appleAuth === true) {
          setAppleAuthConfigured(true);
        }
      })
      .catch(() => {
        // Leave Apple Sign-In hidden when health status cannot be confirmed
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (activeBrand || invitePreview || errorMessage || joinError || stepNotice) {
      setIsSignInModalOpen(true);
    }
  }, [activeBrand, invitePreview, errorMessage, joinError, stepNotice]);

  useEffect(() => {
    if (!isSignInModalOpen || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSignInModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSignInModalOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      setIsHeaderScrolled(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleOpenSignInModal = () => {
    setIsSignInModalOpen(true);
    window.setTimeout(() => {
      document.getElementById(`${formId}-splash-email`)?.focus();
    }, 60);
  };

  const handleOpenSignInForRole = (role: 'COACH' | 'ATHLETE' | 'PARENT') => {
    handleSelectAuthTab(role);
    handleOpenSignInModal();
  };

  const activeEdition = useMemo(
    () => getHomepageSeasonEdition(activeBrand ? 'track' : activeSeasonEdition),
    [activeBrand, activeSeasonEdition]
  );

  const handleSelectSeasonEdition = (next: HomepageSeasonEditionId) => {
    setSeasonalPreference(next === autoSeasonId ? 'auto' : next);
  };

  const effectiveAuthTab: 'COACH' | 'ATHLETE' | 'PARENT' =
    onboardingRole === 'COACH' ? 'COACH' : authTab === 'PARENT' ? 'PARENT' : 'ATHLETE';

  const handleSelectAuthTab = (tab: 'COACH' | 'ATHLETE' | 'PARENT') => {
    setAuthTab(tab);
    try {
      if (tab === 'PARENT') {
        localStorage.setItem('thresh_onboarding_parent_intent', '1');
        sessionStorage.setItem('thresh_onboarding_parent_intent', '1');
      } else {
        localStorage.removeItem('thresh_onboarding_parent_intent');
        sessionStorage.removeItem('thresh_onboarding_parent_intent');
      }
    } catch {
      // ignore
    }
    selectOnboardingRole(tab === 'COACH' ? 'COACH' : 'ATHLETE');
  };

  const step1Busy = busy || isSendingMagicLink || isGoogleRedirecting || isAppleRedirecting;
  const isSlateVariant =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('ap-midnight-slate');

  const handleGoogleSignIn = async () => {
    selectOnboardingRole(onboardingRole);
    setIsGoogleRedirecting(true);
    setStepNotice(null);
    setJoinError(null);
    try {
      localStorage.removeItem('aeropulse_logged_out');
    } catch {
      // ignore
    }
    try {
      const qs = new URLSearchParams();
      if (currentJoinContext?.joinCode) qs.set('joinCode', currentJoinContext.joinCode);
      if (currentJoinContext?.slug) qs.set('slug', currentJoinContext.slug);
      if (currentJoinContext?.inviteToken) qs.set('inviteToken', currentJoinContext.inviteToken);
      if (isNativeCapacitorApp()) {
        qs.set('native', '1');
        const pkce = await createNativePkceChallenge();
        qs.set('codeChallenge', pkce.codeChallenge);
      }
      const query = qs.toString();
      const res = await fetch(`/api/auth/google/url${query ? `?${query}` : ''}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      const targetUrl = data.url || data.authUrl;
      const devMockTarget = data.devMockUrl || data.devMockLoginUrl;
      if (res.ok && data.configured && targetUrl) {
        if (isNativeCapacitorApp()) {
          const authSession = await openNativeSystemAuthSession(targetUrl, 'meetready');
          if (authSession.handled) {
            if (authSession.callbackUrl) {
              try {
                const cbUrl = new URL(authSession.callbackUrl);
                const code = cbUrl.searchParams.get('code')?.trim();
                if (code) {
                  await exchangeNativeAuthCode(code);
                }
                window.location.assign('/?auth_just_signed_in=1');
              } catch {
                // listener handles navigation if needed
              }
            }
            return;
          }
          if (await openNativeOAuthUrl(targetUrl)) return;
        }
        window.location.href = targetUrl;
        return;
      }
      if (res.ok && !data.configured && devMockTarget) {
        window.location.href = devMockTarget;
        return;
      }
      setJoinError(data.error || data.message || 'Google sign-in is not configured on this server.');
    } catch {
      setJoinError('Failed to initialize Google sign-in.');
    } finally {
      setIsGoogleRedirecting(false);
    }
  };

  const handleAppleSignIn = async () => {
    selectOnboardingRole(onboardingRole);
    setIsAppleRedirecting(true);
    setStepNotice(null);
    setJoinError(null);
    try {
      localStorage.removeItem('aeropulse_logged_out');
    } catch {
      // ignore
    }
    try {
      if (isNativeCapacitorApp() && (await isNativeAppleSignInAvailable())) {
        const appleResult = await signInWithAppleNative();
        if (appleResult?.identityToken) {
          const nativeRes = await fetch('/api/auth/apple/native', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identityToken: appleResult.identityToken,
              fullName: appleResult.fullName,
            }),
          });
          const nativeData = (await nativeRes.json().catch(() => ({}))) as {
            ok?: boolean;
            sessionToken?: string;
            error?: string;
          };
          if (nativeRes.ok && nativeData.ok && nativeData.sessionToken) {
            setNativeTransportToken(nativeData.sessionToken);
            await persistNativeSessionToken(nativeData.sessionToken);
            const nextPath = currentJoinContext?.slug
              ? `/join/${encodeURIComponent(currentJoinContext.slug)}?auth_just_signed_in=1`
              : '/?auth_just_signed_in=1';
            window.location.assign(nextPath);
            return;
          }
          setJoinError(nativeData.error || 'Unable to complete native Sign in with Apple.');
          return;
        }
      }
      const qs = new URLSearchParams();
      if (currentJoinContext?.joinCode) qs.set('joinCode', currentJoinContext.joinCode);
      if (currentJoinContext?.slug) qs.set('slug', currentJoinContext.slug);
      if (currentJoinContext?.inviteToken) qs.set('inviteToken', currentJoinContext.inviteToken);
      if (isNativeCapacitorApp()) {
        qs.set('native', '1');
        const pkce = await createNativePkceChallenge();
        qs.set('codeChallenge', pkce.codeChallenge);
      }
      const query = qs.toString();
      const res = await fetch(`/api/auth/apple/url${query ? `?${query}` : ''}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      const targetUrl = data.url || data.authUrl;
      const devMockTarget = data.devMockUrl || data.devMockLoginUrl;
      if (res.ok && data.configured && targetUrl) {
        if (isNativeCapacitorApp()) {
          const authSession = await openNativeSystemAuthSession(targetUrl, 'meetready');
          if (authSession.handled) {
            if (authSession.callbackUrl) {
              try {
                const cbUrl = new URL(authSession.callbackUrl);
                const code = cbUrl.searchParams.get('code')?.trim();
                if (code) await exchangeNativeAuthCode(code);
                window.location.assign('/?auth_just_signed_in=1');
              } catch {
                // listener handles fallback
              }
            }
            return;
          }
          if (await openNativeOAuthUrl(targetUrl)) return;
        }
        window.location.href = targetUrl;
        return;
      }
      if (res.ok && !data.configured && devMockTarget) {
        window.location.href = devMockTarget;
        return;
      }
      setJoinError(data.error || data.message || 'Sign in with Apple is not configured yet on this server.');
    } catch {
      setJoinError('Failed to initialize Sign in with Apple.');
    } finally {
      setIsAppleRedirecting(false);
    }
  };

  const handleSendMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    selectOnboardingRole(onboardingRole);
    const cleanEmail = magicLinkEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setJoinError('Please enter a valid email address.');
      return;
    }
    setIsSendingMagicLink(true);
    setJoinError(null);
    setMagicLinkDevUrl(null);
    try {
      const res = await fetch('/api/auth/magic-link/send', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          joinCode: joinCodeInput.trim() || undefined,
          slug: joinSlug || invitePreview?.brand?.slug || undefined,
          inviteToken: inviteToken || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setMagicLinkSent(true);
        if (data.devMode && data.previewUrl) {
          setMagicLinkDevUrl(data.previewUrl);
        }
      } else {
        setJoinError(data.error || 'Could not send sign-in link.');
      }
    } catch {
      setJoinError('Failed sending sign-in link. Please check your connection.');
    } finally {
      setIsSendingMagicLink(false);
    }
  };

  return (
    <div className="relative overflow-x-clip w-full flex-1 flex flex-col bg-ap-chalk dark:bg-ap-obsidian">
      {/* Whole-Page Subtle Stylized MeetReady M Architectural Underlay */}
      <svg
        data-testid="homepage-m-underlay"
        viewBox="0 0 128 128"
        fill="none"
        aria-hidden="true"
        style={{ color: isDark ? '#D8FF2A' : activeEdition.underlayColor }}
        className="pointer-events-none select-none fixed inset-x-0 top-10 sm:top-6 mx-auto w-[680px] sm:w-[980px] xl:w-[1220px] max-w-none h-auto opacity-[0.03] dark:opacity-[0.04] z-0"
      >
        <path
          d={`${BREAK_LANE_M_LANES_PATH} ${BREAK_LANE_M_ARROW_PATH}`}
          fill="currentColor"
          fillRule="evenodd"
          clipRule="evenodd"
        />
      </svg>

      {/* Full-Bleed Borderless Opening Header (Overlays y=0 hero sky cleanly; solid surface after scroll) */}
      <header
        className={`ap-header-safe fixed inset-x-0 top-0 z-30 w-full transition-colors duration-200 ${
          isHeaderScrolled
            ? 'border-b border-ap-frame/20 dark:border-white/15 bg-[#FAF8F4] dark:bg-[#161917] text-ap-ink dark:text-ap-chalk'
            : 'border-b border-transparent bg-transparent text-[#F6F3EC]'
        }`}
      >
        <div className="max-w-[1400px] w-full mx-auto px-3 sm:px-8 xl:px-10 py-3 flex items-center justify-between gap-2 sm:gap-3">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center shrink-0 min-w-0 min-h-[44px] sm:min-h-[36px] px-1"
            aria-label="MeetReady Home"
          >
            <span className="sm:hidden">
              <AeroPulseLogo
                size="sm"
                surface={isHeaderScrolled && !isDark ? 'on-light' : 'on-dark'}
                teamBrand={activeBrand}
              />
            </span>
            <span className="hidden sm:inline-flex">
              <AeroPulseLogo
                size="md"
                surface={isHeaderScrolled && !isDark ? 'on-light' : 'on-dark'}
                teamBrand={activeBrand}
              />
            </span>
          </a>

          <nav className="flex items-center gap-1 sm:gap-2 shrink-0" aria-label="Primary actions">
            <div className="hidden lg:flex items-center gap-0.5 mr-1">
              {[
                { href: '#for-coaches', label: 'Coaches' },
                { href: '#for-individual-athletes', label: 'Athletes' },
                { href: '#for-parents-and-fans', label: 'Parents & Meets' },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className={`inline-flex min-h-[36px] items-center px-2.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold tracking-tight whitespace-nowrap transition-colors ${
                    isHeaderScrolled
                      ? 'text-ap-ink dark:text-ap-chalk hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                      : 'text-[#F6F3EC]/92 hover:bg-white/[0.10] hover:text-[#D8FF2A]'
                  }`}
                >
                  {link.label}
                </a>
              ))}
            </div>

            <a
              href="/for-athletic-directors"
              className={`hidden sm:inline-flex min-h-[44px] sm:min-h-[36px] items-center px-2.5 lg:px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold tracking-tight whitespace-nowrap transition-colors ${
                isHeaderScrolled
                  ? 'text-ap-ink dark:text-ap-chalk hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                  : 'text-[#F6F3EC] hover:bg-white/[0.10] hover:text-[#D8FF2A]'
              }`}
            >
              Schools &amp; ADs
            </a>

            {onToggleDark && (
              <button
                type="button"
                onClick={onToggleDark}
                aria-label="Toggle color theme"
                className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] p-0 rounded-full border inline-flex items-center justify-center cursor-pointer transition-colors ${
                  isHeaderScrolled
                    ? 'border-ap-frame/25 dark:border-white/20 bg-ap-inset/70 dark:bg-white/[0.08] text-ap-ink dark:text-ap-chalk'
                    : 'border-[#F6F3EC]/35 bg-[#121413]/45 hover:bg-[#121413]/75 text-[#F6F3EC]'
                }`}
                title={
                  isDark
                    ? 'Switch to Stadium Chalk Light'
                    : isSlateVariant
                      ? 'Switch to Midnight Slate'
                      : 'Switch to Track Asphalt Dark'
                }
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-[#FBBF24]" weight="fill" />
                ) : (
                  <Moon
                    className={`w-4 h-4 ${isHeaderScrolled ? 'text-ap-ink dark:text-ap-chalk' : 'text-[#F6F3EC]'}`}
                    weight="fill"
                  />
                )}
              </button>
            )}

            <button
              type="button"
              data-testid="open-signin-modal-btn"
              onClick={handleOpenSignInModal}
              className={`min-h-[44px] sm:min-h-[38px] px-4 rounded-full border text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer transition-colors ${
                isHeaderScrolled
                  ? 'border-ap-ink dark:border-[#F6F3EC] bg-ap-ink text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'border-[#F6F3EC] bg-[#F6F3EC] text-[#121413] hover:bg-white'
              }`}
            >
              Sign in
            </button>
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="relative z-10 flex-1 flex flex-col focus:outline-none">
        {/* STAGE 1: OPTION A ASYMMETRIC EDITORIAL HERO (~640px DESKTOP) + SEASON PROOF CARD */}
        <div
          id="top"
          className="relative w-full min-h-[560px] lg:min-h-[640px] flex flex-col justify-between bg-[#121413] text-[#F6F3EC] overflow-hidden"
        >
          <HeroSeasonArtwork edition={activeEdition.id} formId={formId} />

          {/* Status / Alert Stack above fold (below fixed header) */}
          <div className="relative z-20 max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 pt-16 sm:pt-20 space-y-2">
            {(errorMessage || joinError || stepNotice || pendingSharedWorkout || isEmbeddedWebView) && (
              <>
                {(errorMessage || joinError) && (
                  <div
                    role="alert"
                    className="ap-status-strained rounded-md p-3.5 text-xs leading-relaxed break-words"
                  >
                    {joinError || errorMessage}
                  </div>
                )}

                {stepNotice && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="ap-status-prime rounded-md p-3 text-xs font-medium flex items-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{stepNotice}</span>
                  </div>
                )}

                {pendingSharedWorkout && (
                  <div
                    data-testid="pending-shared-workout-banner"
                    className="rounded-md ap-status-prime px-4 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-ap-ink dark:text-white truncate">
                        Saved for your calendar: {pendingSharedWorkout.title}
                      </div>
                      <div className="text-xs text-ap-ink/85 dark:text-ap-chalk/85">
                        Sign in (or explore the interactive sample) to add this{' '}
                        {pendingSharedWorkout.sport} workout straight to your MeetReady Calendar.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        clearPendingSharedWorkout();
                        setPendingSharedWorkout(null);
                      }}
                      className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-md ap-btn-secondary text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Option A Asymmetric 12-Col Hero Grid */}
          <div className="relative z-[5] max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 py-5 sm:py-7 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-center">
            <section
              aria-label="MeetReady Track, Field and Cross Country Overview"
              data-season-edition={activeEdition.id}
              className="lg:col-span-7 space-y-3.5 sm:space-y-4"
            >
              <h1 className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.91] text-[40px] sm:text-[58px] xl:text-[74px] text-[#F6F3EC] max-w-[18ch]">
                {activeBrand ? (
                  `Join ${activeBrand.name} on MeetReady`
                ) : (
                  <>
                    Time every lap.
                    <br />
                    Celebrate every PR.
                  </>
                )}
              </h1>

              {activeBrand && (
                <div>
                  <span className="inline-flex items-center px-2.5 py-1 rounded bg-[#121413]/65 border border-[#F6F3EC]/30 font-mono text-xs font-bold uppercase tracking-wider text-[#F6F3EC]">
                    {`Team Roster Invite · ${activeBrand.joinCode}`}
                  </span>
                </div>
              )}

              <p className="font-sans text-sm sm:text-base leading-relaxed text-[#F6F3EC]/94 max-w-[50ch]">
                {activeBrand
                  ? `Sign in to confirm your spot on ${/^coach\b/i.test(activeBrand.coachDisplayName.trim()) ? activeBrand.coachDisplayName.trim() : `Coach ${activeBrand.coachDisplayName.trim()}`}'s roster. You'll finish setup on the next screen.`
                  : activeEdition.heroSubhead}
              </p>

              {!activeBrand && (
                <div
                  data-testid="hero-trust-strip"
                  className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm font-extrabold tracking-tight"
                >
                  <span className="text-[#D8FF2A]">
                    Always free for individual athletes &amp; parents.
                  </span>
                  <span className="text-[#F6F3EC]">
                    $0 Founding Season for teams. Zero ads, ever.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3.5 pt-0.5">
                <button
                  type="button"
                  data-testid="hero-get-started-btn"
                  onClick={handleOpenSignInModal}
                  className="min-h-[46px] px-6 py-2.5 rounded-full bg-[#D8FF2A] hover:bg-[#C8EF1E] text-[#121413] font-extrabold text-sm tracking-tight inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  Start Free →
                </button>
                {onEnterSampleDemo && (
                  <button
                    type="button"
                    data-testid="explore-coach-sample-btn"
                    onClick={() => onEnterSampleDemo('COACH')}
                    className="min-h-[44px] px-2 py-2 rounded-full text-[#F6F3EC]/92 hover:text-[#D8FF2A] font-semibold text-sm tracking-tight inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    Try Live Coach Demo
                  </button>
                )}
              </div>
            </section>

            {/* Right 5 Cols: Season-Aware Live Proof Card (Merges Old Standalone Spotlight Strip) */}
            {!activeBrand && (
              <aside
                data-testid="homepage-season-spotlight"
                data-season-edition={activeEdition.id}
                aria-label={`${activeEdition.label} highlights`}
                style={{ borderTopColor: activeEdition.accentSwatchHex }}
                className="lg:col-span-5 rounded-2xl bg-[#121413]/84 backdrop-blur-md border border-[#F6F3EC]/16 border-t-[3px] overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.4)]"
              >
                <div className="px-4 py-2.5 sm:px-5 sm:py-3 border-b border-white/10 flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-bold uppercase tracking-[0.09em] text-[#D6D1C7]">
                    {activeEdition.label} · {activeEdition.seasonTag}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-2xs font-bold text-[#86EFAC]">
                    <span className="w-2 h-2 rounded-full bg-[#34D399]" aria-hidden="true" />
                    LIVE
                  </span>
                </div>

                {/* Desktop 3-Row Detail Stack */}
                <div className="hidden lg:block px-5 py-1.5 divide-y divide-white/10">
                  {activeEdition.features.map((feat) => (
                    <div key={feat.tag} className="py-3 space-y-0.5">
                      <div className="text-sm font-extrabold text-[#F6F3EC] leading-snug">
                        {feat.title}
                      </div>
                      <p className="text-xs text-[#C9C4B8] leading-relaxed">
                        {feat.desc}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Mobile Compact Check Summary (keeps hero unclipped on 390x844) */}
                <div className="lg:hidden px-4 py-2.5 space-y-1 text-xs font-semibold text-[#F6F3EC]">
                  {activeEdition.features.map((feat) => (
                    <div key={feat.tag} className="flex items-center gap-2 truncate">
                      <span className="text-[#D8FF2A] shrink-0" aria-hidden="true">✓</span>
                      <span className="truncate">{feat.title}</span>
                    </div>
                  ))}
                </div>

                {/* Live Telemetry Footer (Desktop) */}
                <div className="hidden lg:grid grid-cols-2 divide-x divide-white/10 border-t border-white/10 bg-[#0D0F0E]/60 px-5 py-3">
                  <div className="pr-4">
                    <div className="font-mono text-2xl font-extrabold tabular-nums text-[#D8FF2A] leading-none">
                      {activeEdition.proofMetricPrimary.value}
                    </div>
                    <div className="font-mono text-2xs uppercase tracking-wider text-[#A39E93] mt-1">
                      {activeEdition.proofMetricPrimary.label}
                    </div>
                  </div>
                  <div className="pl-4">
                    <div className="font-mono text-2xl font-extrabold tabular-nums text-[#86EFAC] leading-none">
                      {activeEdition.proofMetricSecondary.value}
                    </div>
                    <div className="font-mono text-2xs uppercase tracking-wider text-[#A39E93] mt-1">
                      {activeEdition.proofMetricSecondary.label}
                    </div>
                  </div>
                </div>
              </aside>
            )}
          </div>

          {/* Compact Single-Row 4-Season Pill Bar (Zero Mobile 2x2 Clipping) */}
          {!activeBrand && (
            <div className="relative z-10 max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 pb-4 sm:pb-5">
              <div
                data-testid="homepage-season-switcher"
                role="group"
                aria-label="Seasonal workflow previews"
                className="flex items-center overflow-x-auto no-scrollbar rounded-xl bg-[#121413]/92 border border-[#F6F3EC]/16 p-1 gap-1"
              >
                {HOMEPAGE_SEASON_EDITIONS.map((ed) => {
                  const active = activeEdition.id === ed.id;
                  return (
                    <button
                      key={ed.id}
                      type="button"
                      data-testid={`season-edition-${ed.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectSeasonEdition(ed.id)}
                      className={`min-h-[44px] flex-1 min-w-0 whitespace-nowrap px-2 sm:px-4 rounded-lg border-t-2 inline-flex items-center justify-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#F6F3EC]/14 border-t-[#D8FF2A] text-[#F6F3EC]'
                          : 'bg-transparent border-t-transparent text-[#D6D1C7] hover:bg-[#F6F3EC]/[0.07] hover:text-white'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full shrink-0 border border-white/40"
                        style={{ backgroundColor: ed.accentSwatchHex }}
                      />
                      <span className="sm:hidden">{ed.shortLabel}</span>
                      <span className="hidden sm:inline">{ed.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* MODAL SIGN-IN / GET STARTED DRAWER (Triggered from Top-Bar Sign in, Get Started Free, or Invite Link) */}
        {isSignInModalOpen && (
          <div
            data-testid="signin-modal-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setIsSignInModalOpen(false);
              }
            }}
            className="fixed inset-0 z-50 bg-[#121413]/78 flex items-center justify-center p-4 overflow-y-auto"
          >
            <aside
              id="homepage-auth-dock"
              role="dialog"
              aria-modal="true"
              aria-label="Sign in or get started"
              data-testid="homepage-auth-card"
              style={{ borderTopColor: activeEdition.ctaBg }}
              className="relative w-full max-w-[440px] rounded-[12px] overflow-hidden bg-[#FAF8F4] text-[#121413] border border-[#121413]/15 border-t-[4px] shadow-[0_28px_64px_rgba(10,12,11,0.55),0_4px_16px_rgba(10,12,11,0.22)] p-5 sm:p-6 space-y-4 my-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-sans text-xl font-extrabold tracking-tight text-[#121413]">
                    {activeBrand ? `Join ${activeBrand.name}` : 'Sign In or Get Started'}
                  </h2>
                  {!activeBrand && (
                    <p
                      data-testid="homepage-role-helper"
                      className="mt-1 text-xs sm:text-sm leading-snug text-[#524F48]"
                    >
                      {effectiveAuthTab === 'COACH'
                        ? 'Sign in to set up your roster in 2 minutes. Free founding season, no card needed.'
                        : effectiveAuthTab === 'PARENT'
                          ? 'Use the email on your team roster for live meet alerts, bus calls, and PR updates.'
                          : 'Joining a team? Use your school email to jump straight in, or sign up solo for free.'}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="close-signin-modal-btn"
                  aria-label="Close sign in dialog"
                  onClick={() => setIsSignInModalOpen(false)}
                  className="min-h-[44px] min-w-[44px] -mt-1.5 -mr-1.5 rounded-full inline-flex items-center justify-center text-[#524F48] hover:text-[#121413] hover:bg-[#121413]/[0.06] cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {!activeBrand && (
                <div
                  role="group"
                  aria-label="Choose your MeetReady role"
                  className="grid grid-cols-3 rounded-[7px] border border-[#121413]/20 bg-[#EDE9DF] p-[3px] gap-[3px]"
                >
                  <button
                    type="button"
                    data-testid="onboarding-role-coach"
                    aria-pressed={effectiveAuthTab === 'COACH'}
                    onClick={() => handleSelectAuthTab('COACH')}
                    className={`min-h-[44px] sm:min-h-[36px] rounded-[5px] text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                      effectiveAuthTab === 'COACH'
                        ? 'bg-[#121413] text-[#F6F3EC] shadow-xs'
                        : 'bg-transparent text-[#524F48] hover:text-[#121413]'
                    }`}
                  >
                    Coach
                  </button>
                  <button
                    type="button"
                    data-testid="onboarding-role-athlete"
                    aria-pressed={effectiveAuthTab === 'ATHLETE'}
                    onClick={() => handleSelectAuthTab('ATHLETE')}
                    className={`min-h-[44px] sm:min-h-[36px] rounded-[5px] text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                      effectiveAuthTab === 'ATHLETE'
                        ? 'bg-[#121413] text-[#F6F3EC] shadow-xs'
                        : 'bg-transparent text-[#524F48] hover:text-[#121413]'
                    }`}
                  >
                    Athlete
                  </button>
                  <button
                    type="button"
                    data-testid="onboarding-role-parent"
                    aria-pressed={effectiveAuthTab === 'PARENT'}
                    onClick={() => handleSelectAuthTab('PARENT')}
                    className={`min-h-[44px] sm:min-h-[36px] rounded-[5px] text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                      effectiveAuthTab === 'PARENT'
                        ? 'bg-[#121413] text-[#F6F3EC] shadow-xs'
                        : 'bg-transparent text-[#524F48] hover:text-[#121413]'
                    }`}
                  >
                    Parent
                  </button>
                </div>
              )}

              {activeBrand &&
                (() => {
                  const bannerPalette = computeAccessibleTeamPalette(
                    activeBrand.primaryHex,
                    activeBrand.secondaryHex
                  );
                  return (
                    <div
                      className="rounded-md p-3 space-y-1"
                      style={{
                        background: `linear-gradient(135deg, ${bannerPalette.primaryOnLight} 0%, ${bannerPalette.secondaryOnLight} 100%)`,
                        color: bannerPalette.textOnPrimaryLight,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-mono uppercase tracking-wider opacity-95">
                        <span>
                          {invitePreview?.membership?.squadGroup || 'Squad Roster'} ·{' '}
                          {activeBrand.joinCode}
                        </span>
                        <span>
                          {/^coach\b/i.test(activeBrand.coachDisplayName.trim())
                            ? activeBrand.coachDisplayName.trim()
                            : `Coach ${activeBrand.coachDisplayName.trim()}`}
                        </span>
                      </div>
                      <div className="text-sm font-bold flex items-center justify-between gap-2">
                        <span>
                          {invitePreview?.membership?.invitedName
                            ? `Spot reserved for ${invitePreview.membership.invitedName}`
                            : `Ready to join ${activeBrand.name}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setJoinCodeInput('');
                            setJoinSlug(undefined);
                            setInviteToken('');
                            setInvitePreview(null);
                            applyTeamBrandToDocument(null);
                            try {
                              sessionStorage.removeItem(PENDING_TEAM_JOIN_STORAGE_KEY);
                            } catch {
                              // ignore
                            }
                          }}
                          className="min-h-[44px] sm:min-h-[28px] inline-flex items-center px-1 text-xs font-mono underline opacity-90 hover:opacity-100 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  );
                })()}

              <form onSubmit={handleSendMagicLink} className="flex flex-col gap-2.5">
                <label htmlFor={`${formId}-splash-email`} className="sr-only">
                  Email address
                </label>
                <input
                  id={`${formId}-splash-email`}
                  type="email"
                  required
                  value={magicLinkEmail}
                  onChange={(e) => {
                    setMagicLinkEmail(e.target.value);
                    setMagicLinkSent(false);
                  }}
                  placeholder="Email address"
                  aria-label="Email address"
                  className="w-full min-w-0 min-h-[48px] rounded-[7px] bg-white border border-[#121413]/25 px-3.5 text-sm font-medium text-[#121413] placeholder:text-[#6B675E] focus:outline-none focus:ring-2 focus:ring-[#B83A24]"
                />
                <button
                  type="submit"
                  data-testid="continue-with-email-btn"
                  disabled={step1Busy}
                  style={{
                    backgroundColor: activeEdition.ctaBg,
                    color: activeEdition.ctaText,
                  }}
                  className="w-full min-h-[48px] px-4 rounded-[7px] font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-opacity hover:opacity-95"
                >
                  {isSendingMagicLink && <RefreshCw className="w-4 h-4 animate-spin" />}
                  <span>{isSendingMagicLink ? 'Sending Link…' : 'Continue with Email'}</span>
                </button>
              </form>

              {(() => {
                const showGoogleBtn = !isEmbeddedWebView;
                const showAppleBtn = appleAuthConfigured;
                const showStravaBtn =
                  !isEmbeddedWebView &&
                  effectiveAuthTab !== 'PARENT' &&
                  activeBrand?.orgType !== 'HIGH_SCHOOL';
                const visibleOAuthCount =
                  Number(showGoogleBtn) + Number(showAppleBtn) + Number(showStravaBtn);
                const gridColsClass =
                  visibleOAuthCount === 3
                    ? 'grid-cols-3'
                    : visibleOAuthCount === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-1';

                if (visibleOAuthCount === 0) {
                  return (
                    <p
                      data-testid="inapp-email-only-note"
                      className="text-xs leading-relaxed text-[#57544D] text-center"
                    >
                      Instant 1-tap email link. No password needed inside Instagram.
                    </p>
                  );
                }

                return (
                  <>
                    <div className="flex items-center gap-3 text-xs font-semibold text-[#6B675E]">
                      <span className="h-px flex-1 bg-[#121413]/15" />
                      <span>or continue with</span>
                      <span className="h-px flex-1 bg-[#121413]/15" />
                    </div>

                    <div className={`grid gap-2 ${gridColsClass}`}>
                      {showGoogleBtn && (
                        <button
                          type="button"
                          aria-label="Continue with Google"
                          onClick={() => void handleGoogleSignIn()}
                          disabled={step1Busy}
                          className="min-h-[48px] px-2.5 rounded-[7px] bg-white border border-[#121413]/20 text-[#121413] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60 hover:bg-[#F3EFE6] cursor-pointer transition-colors whitespace-nowrap"
                        >
                          {isGoogleRedirecting ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <GoogleGIcon className="w-4 h-4 shrink-0" />
                          )}
                          <span>{isGoogleRedirecting ? 'Connecting…' : 'Google'}</span>
                        </button>
                      )}

                      {showAppleBtn && (
                        <button
                          type="button"
                          data-testid="continue-with-apple-btn"
                          aria-label="Continue with Apple"
                          onClick={() => void handleAppleSignIn()}
                          disabled={step1Busy}
                          className="min-h-[48px] px-2.5 rounded-[7px] bg-[#121413] border border-[#121413] text-[#F6F3EC] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60 hover:bg-[#232624] cursor-pointer transition-colors whitespace-nowrap"
                        >
                          {isAppleRedirecting ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <AppleLogoIcon className="w-4 h-4 shrink-0" />
                          )}
                          <span>
                            <span className="sr-only">Continue with </span>
                            {isAppleRedirecting ? 'Connecting…' : 'Apple'}
                          </span>
                        </button>
                      )}

                      {showStravaBtn && (
                        <button
                          type="button"
                          aria-label={
                            activeBrand
                              ? `Connect with Strava to Join ${activeBrand.shortName}`
                              : 'Connect with Strava'
                          }
                          onClick={() => void handleStravaLaunchClick('cloud', false)}
                          disabled={step1Busy}
                          className="min-h-[48px] px-2.5 rounded-[7px] bg-white border border-[#121413]/20 text-[#121413] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60 hover:bg-[#F3EFE6] cursor-pointer transition-colors whitespace-nowrap"
                        >
                          {isRedirecting ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <StravaChevronMark className="w-4 h-4 text-[#FC4C02] shrink-0" />
                          )}
                          <span>{isRedirecting ? 'Opening…' : 'Strava'}</span>
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}

              {magicLinkSent && (
                <div className="rounded-md ap-status-prime p-3 text-xs space-y-1.5">
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Check your inbox for your sign-in link.</span>
                  </div>
                  <p className="text-xs opacity-90">
                    Sent a 15-minute link to <strong>{magicLinkEmail}</strong>.
                  </p>
                  {magicLinkDevUrl && (
                    <div className="pt-1">
                      <span className="font-mono text-xs uppercase tracking-wider opacity-80 mr-2">
                        Dev Link:
                      </span>
                      <a
                        href={magicLinkDevUrl}
                        className="text-xs font-bold underline hover:opacity-80"
                      >
                        Complete Sign-In Now →
                      </a>
                    </div>
                  )}
                </div>
              )}

              {showByoStravaSection && (
                <AuthByoStravaKeysSection
                  showCustomStravaKeys={showCustomStravaKeys}
                  setShowCustomStravaKeys={setShowCustomStravaKeys}
                  currentHostname={currentHostname}
                  stravaClientId={stravaClientId}
                  setStravaClientId={setStravaClientId}
                  stravaClientSecret={stravaClientSecret}
                  setStravaClientSecret={setStravaClientSecret}
                  savedStravaClientId={savedStravaClientId}
                  busy={step1Busy}
                  setIsExchanging={setIsExchanging}
                  onClearStepNotice={() => setStepNotice(null)}
                  onSaveKeysAndLaunchStrava={handleSaveKeysAndLaunchStrava}
                  onExchangeStravaCode={onExchangeStravaCode}
                  onSaveStravaDirectToken={onSaveStravaDirectToken}
                />
              )}

              <div
                data-testid="no-ads-guarantee-card"
                className="pt-3 border-t border-[#121413]/12 flex items-center justify-between gap-2 text-xs text-[#524F48]"
              >
                <span>
                  <strong className="text-[#121413]">Zero ads, ever.</strong> · Student-safe privacy
                </span>
                <button
                  type="button"
                  data-testid="coppa-explainer-trigger"
                  onClick={onOpenCoppaModal}
                  style={{ color: activeEdition.id === 'xc' ? '#1E4D36' : '#B83A24' }}
                  className="min-h-[44px] sm:min-h-[28px] px-0.5 inline-flex items-center font-bold underline underline-offset-2 hover:opacity-85 cursor-pointer transition-opacity whitespace-nowrap"
                >
                  <span>COPPA 13+</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* FULL-BLEED VARIED-CADENCE SHOWCASE BANDS */}
        <HomepagePillarShowcase
          edition={activeEdition}
          isDark={isDark}
          onEnterSampleDemo={onEnterSampleDemo}
          onOpenFanView={onOpenFanView}
          onOpenMeetCompanion={onOpenMeetCompanion}
          onOpenSignInForRole={handleOpenSignInForRole}
        />
      </main>

      {/* Full-Bleed Architectural Colophon Footer */}
      <footer className="relative z-10 w-full border-t border-ap-frame/20 dark:border-white/15 bg-[#FAF8F4] dark:bg-[#161917]">
        <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-ap-muted dark:text-ap-muted-dark">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-ap-ink dark:text-ap-chalk tracking-tight">
              MeetReady
            </span>
            <span>· Track, Field &amp; Cross Country</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-0 font-semibold -my-1.5 sm:my-0">
            <a
              href="/docs/"
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline"
            >
              Docs
            </a>
            <a
              href="/brand"
              onClick={(e) => {
                if (onOpenBrandStudio && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  onOpenBrandStudio();
                }
              }}
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline cursor-pointer"
            >
              Brand
            </a>
            <a
              href="/merch"
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline"
            >
              Merch
            </a>
            <a
              href="/procurement"
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline"
            >
              Trust &amp; Safety
            </a>
            <a
              href="/privacy"
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline"
            >
              Privacy
            </a>
            <a
              href="/terms"
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline"
            >
              Terms
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
