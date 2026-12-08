import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Moon,
  RefreshCw,
  Sun,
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
} from '../../utils/nativeMobileBridge';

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
  const heroStageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      setIsHeaderScrolled(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleHeroPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = heroStageRef.current;
    if (!el || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia?.('(pointer: fine)').matches) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 14;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 8;
    el.style.setProperty('--px-x', `${nx.toFixed(1)}px`);
    el.style.setProperty('--px-y', `${ny.toFixed(1)}px`);
  };

  const handleJumpToSignIn = () => {
    const emailEl = document.getElementById(`${formId}-splash-email`);
    const dockEl = document.getElementById('homepage-auth-dock');
    dockEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => emailEl?.focus(), 180);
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
      if (isNativeCapacitorApp()) qs.set('native', '1');
      const query = qs.toString();
      const res = await fetch(`/api/auth/google/url${query ? `?${query}` : ''}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      const targetUrl = data.url || data.authUrl;
      const devMockTarget = data.devMockUrl || data.devMockLoginUrl;
      if (res.ok && data.configured && targetUrl) {
        if (await openNativeOAuthUrl(targetUrl)) return;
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
      const qs = new URLSearchParams();
      if (currentJoinContext?.joinCode) qs.set('joinCode', currentJoinContext.joinCode);
      if (currentJoinContext?.slug) qs.set('slug', currentJoinContext.slug);
      if (currentJoinContext?.inviteToken) qs.set('inviteToken', currentJoinContext.inviteToken);
      if (isNativeCapacitorApp()) qs.set('native', '1');
      const query = qs.toString();
      const res = await fetch(`/api/auth/apple/url${query ? `?${query}` : ''}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      const targetUrl = data.url || data.authUrl;
      const devMockTarget = data.devMockUrl || data.devMockLoginUrl;
      if (res.ok && data.configured && targetUrl) {
        if (await openNativeOAuthUrl(targetUrl)) return;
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
        <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 py-3 flex items-center justify-between gap-3">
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

          <nav className="flex items-center gap-1.5 sm:gap-4 shrink-0" aria-label="Primary actions">
            <div className="hidden lg:flex items-center gap-2 text-xs font-semibold tracking-tight">
              <a
                href="#for-coaches"
                className={`px-2.5 py-2 whitespace-nowrap transition-colors ${
                  isHeaderScrolled
                    ? 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-[#D8FF2A]'
                    : 'text-[#F6F3EC] hover:text-[#D8FF2A]'
                }`}
              >
                Coaches
              </a>
              <a
                href="#for-individual-athletes"
                className={`px-2.5 py-2 whitespace-nowrap transition-colors ${
                  isHeaderScrolled
                    ? 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-[#D8FF2A]'
                    : 'text-[#F6F3EC] hover:text-[#D8FF2A]'
                }`}
              >
                Individual Athletes
              </a>
              <a
                href="#for-school-athletes"
                className={`px-2.5 py-2 whitespace-nowrap transition-colors ${
                  isHeaderScrolled
                    ? 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-[#D8FF2A]'
                    : 'text-[#F6F3EC] hover:text-[#D8FF2A]'
                }`}
              >
                School Athletes
              </a>
              <a
                href="#for-parents-and-fans"
                className={`px-2.5 py-2 whitespace-nowrap transition-colors ${
                  isHeaderScrolled
                    ? 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-[#D8FF2A]'
                    : 'text-[#F6F3EC] hover:text-[#D8FF2A]'
                }`}
              >
                Parents &amp; Fans
              </a>
            </div>

            <a
              href="/for-athletic-directors"
              className={`hidden sm:inline-flex min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 items-center text-xs sm:text-sm font-bold whitespace-nowrap transition-colors ${
                isHeaderScrolled
                  ? 'text-ap-ink dark:text-ap-chalk hover:text-ap-clay dark:hover:text-[#D8FF2A]'
                  : 'text-[#F6F3EC] hover:text-[#D8FF2A]'
              }`}
            >
              Schools &amp; ADs
            </a>

            <button
              type="button"
              onClick={handleJumpToSignIn}
              className={`min-h-[44px] sm:min-h-[36px] px-3.5 rounded-md border text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer transition-colors ${
                isHeaderScrolled
                  ? 'border-ap-ink dark:border-[#F6F3EC] bg-ap-ink text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'border-[#F6F3EC]/45 bg-[#121413]/55 text-[#F6F3EC] hover:bg-[#121413]/80'
              }`}
            >
              Sign in
            </button>

            {onToggleDark && (
              <button
                type="button"
                onClick={onToggleDark}
                aria-label="Toggle color theme"
                className={`min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] px-2 rounded-md border inline-flex items-center justify-center cursor-pointer transition-colors ${
                  isHeaderScrolled
                    ? 'border-ap-frame/25 dark:border-white/20 hover:bg-ap-inset dark:hover:bg-ap-carbon text-ap-ink dark:text-ap-chalk'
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
                  <Sun className="w-4 h-4 text-[#D8FF2A]" weight="fill" />
                ) : (
                  <Moon
                    className={`w-4 h-4 ${isHeaderScrolled ? 'text-ap-ink dark:text-ap-chalk' : 'text-[#F6F3EC]'}`}
                    weight="fill"
                  />
                )}
              </button>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="relative z-10 flex-1 flex flex-col focus:outline-none">
        {/* STAGE 1: FULL-BLEED y=0 MONUMENTAL 2.5D HERO STAGE + ANCHORED QUICK-ENTRY DOCK */}
        <div
          id="top"
          ref={heroStageRef}
          onPointerMove={handleHeroPointerMove}
          className="relative w-full min-h-[min(94svh,850px)] flex flex-col justify-between bg-[#121413] text-[#F6F3EC] overflow-hidden"
        >
          <HeroSeasonArtwork edition={activeEdition.id} formId={formId} />

          {/* Status / Alert Stack above fold (below fixed header) */}
          {(errorMessage || joinError || stepNotice || pendingSharedWorkout || isEmbeddedWebView) && (
            <div className="relative z-20 max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 pt-20 sm:pt-24 space-y-2.5">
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

              {isEmbeddedWebView && (
                <div className="ap-status-caution rounded-md p-3 text-xs leading-relaxed">
                  <strong>Tip for iMessage / Band / Instagram links:</strong> External Google &amp;
                  Strava sign-in is often blocked inside in-app browsers. Tap{' '}
                  <strong>⋯</strong> or <strong>Share → Open in Safari / Chrome</strong>, or sign in
                  with an instant Email Link below.
                </div>
              )}
            </div>
          )}

          {/* Editorial Left Copy Stack over Open Track Sky Pocket (Strict max-2 buttons inside section) */}
          <div
            className={`relative z-[5] max-w-[1400px] w-full mx-auto px-5 sm:px-8 xl:px-10 ${
              errorMessage || joinError || stepNotice || pendingSharedWorkout || isEmbeddedWebView
                ? 'pt-6 sm:pt-8'
                : 'pt-24 sm:pt-28 lg:pt-32'
            } pb-8 sm:pb-10 flex-1 flex flex-col justify-center`}
          >
            <section
              aria-label="MeetReady Track, Field and Cross Country Overview"
              data-season-edition={activeEdition.id}
              className="max-w-[680px] space-y-4 sm:space-y-5"
            >
              <h1 className="font-display font-extrabold uppercase tracking-[-0.025em] leading-[0.89] text-[44px] sm:text-[66px] xl:text-[82px] text-[#F6F3EC] max-w-[12.5ch]">
                {activeBrand ? (
                  `Join ${activeBrand.name} on MeetReady`
                ) : (
                  <>
                    Every event. Every mark.
                    <br />
                    One team platform.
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

              <p className="font-sans text-sm sm:text-base leading-relaxed text-[#F6F3EC]/94 max-w-[44ch]">
                {activeBrand
                  ? `Sign in to confirm your spot on Coach ${activeBrand.coachDisplayName}'s roster. You'll finish setup on the next screen.`
                  : activeEdition.heroSubhead}
              </p>

              {!activeBrand && (
                <div
                  data-testid="hero-trust-strip"
                  className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-sm sm:text-lg font-extrabold tracking-tight"
                >
                  <span className="text-[#D8FF2A]">
                    Always free for individual athletes &amp; parents.
                  </span>
                  <span className="text-[#F6F3EC]">
                    Free founding season for coaches.
                  </span>
                </div>
              )}

              {onEnterSampleDemo && (
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <button
                    type="button"
                    data-testid="explore-coach-sample-btn"
                    onClick={() => onEnterSampleDemo('COACH')}
                    className="min-h-[48px] px-6 py-2.5 rounded-md bg-[#D8FF2A] hover:bg-[#C8EF1E] text-[#121413] font-extrabold text-sm tracking-tight inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    Explore Coach Sample
                  </button>
                  <button
                    type="button"
                    data-testid="try-athlete-sample-btn"
                    onClick={() => onEnterSampleDemo('INDEPENDENT_ATHLETE')}
                    className="min-h-[48px] px-5 py-2.5 rounded-md border border-[#F6F3EC]/65 bg-[#121413]/55 hover:bg-[#121413]/80 text-[#F6F3EC] font-bold text-sm tracking-tight inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Preview full endurance training load and physiology analytics"
                  >
                    Explore Analytics
                  </button>
                </div>
              )}
            </section>
          </div>

          {/* BOTTOM QUICK-ENTRY AUTH DOCK (#121413 Solid Architectural Horizon Strip) */}
          <aside
            id="homepage-auth-dock"
            aria-label="Sign in or get started"
            data-testid="homepage-auth-card"
            className="relative z-[10] w-full bg-[#121413] text-[#F6F3EC] border-t-[3px] border-t-[#B83A24]"
          >
            <div className="max-w-[1400px] w-full mx-auto px-5 sm:px-8 xl:px-10 py-4 sm:py-5 space-y-3">
              {/* Row 1: Title + Role Helper + Coach/Athlete/Parent Toggle */}
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
                <div className="min-w-0">
                  <h2 className="font-sans text-base sm:text-lg font-extrabold tracking-tight text-[#F6F3EC]">
                    {activeBrand ? `Join ${activeBrand.name}` : 'Sign In or Get Started'}
                  </h2>
                  {!activeBrand && (
                    <p
                      data-testid="homepage-role-helper"
                      className="text-xs leading-snug text-[#D6D1C7]"
                    >
                      {effectiveAuthTab === 'COACH'
                        ? 'Sign in below to create your account and start Team Setup.'
                        : effectiveAuthTab === 'PARENT'
                          ? 'Sign in with the email on your team roster for Family Hub, bus RSVPs, and alerts.'
                          : 'Invited by your coach? Sign in with your school email to auto-join, or train solo.'}
                    </p>
                  )}
                </div>

                {!activeBrand && (
                  <div
                    role="group"
                    aria-label="Choose your MeetReady role"
                    className="inline-grid grid-cols-3 border border-white/25 rounded-md overflow-hidden shrink-0 w-full md:w-auto"
                  >
                    <button
                      type="button"
                      data-testid="onboarding-role-coach"
                      aria-pressed={effectiveAuthTab === 'COACH'}
                      onClick={() => handleSelectAuthTab('COACH')}
                      className={`min-h-[44px] md:min-h-[36px] px-4 text-xs sm:text-sm font-bold border-r border-white/15 cursor-pointer transition-colors ${
                        effectiveAuthTab === 'COACH'
                          ? 'bg-[#D8FF2A] text-[#121413]'
                          : 'bg-transparent text-[#D6D1C7] hover:text-[#F6F3EC]'
                      }`}
                    >
                      Coach
                    </button>
                    <button
                      type="button"
                      data-testid="onboarding-role-athlete"
                      aria-pressed={effectiveAuthTab === 'ATHLETE'}
                      onClick={() => handleSelectAuthTab('ATHLETE')}
                      className={`min-h-[44px] md:min-h-[36px] px-4 text-xs sm:text-sm font-bold border-r border-white/15 cursor-pointer transition-colors ${
                        effectiveAuthTab === 'ATHLETE'
                          ? 'bg-[#D8FF2A] text-[#121413]'
                          : 'bg-transparent text-[#D6D1C7] hover:text-[#F6F3EC]'
                      }`}
                    >
                      Athlete
                    </button>
                    <button
                      type="button"
                      data-testid="onboarding-role-parent"
                      aria-pressed={effectiveAuthTab === 'PARENT'}
                      onClick={() => handleSelectAuthTab('PARENT')}
                      className={`min-h-[44px] md:min-h-[36px] px-4 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                        effectiveAuthTab === 'PARENT'
                          ? 'bg-[#D8FF2A] text-[#121413]'
                          : 'bg-transparent text-[#D6D1C7] hover:text-[#F6F3EC]'
                      }`}
                    >
                      Parent
                    </button>
                  </div>
                )}
              </div>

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
                        <span>Coach {activeBrand.coachDisplayName}</span>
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

              {/* Row 2: Compact Quick-Entry Email Form + Google / Apple / Strava OAuth Strip */}
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_auto] gap-2.5 items-stretch">
                <form onSubmit={handleSendMagicLink} className="flex flex-col sm:flex-row gap-2.5">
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
                    className="flex-1 min-w-0 min-h-[48px] rounded-md bg-[#1B1E1C] border border-white/25 px-3.5 text-sm font-medium text-[#F6F3EC] placeholder:text-[#A39E93] focus:outline-none focus:ring-2 focus:ring-[#D8FF2A]"
                  />
                  <button
                    type="submit"
                    data-testid="continue-with-email-btn"
                    disabled={step1Busy}
                    style={{
                      backgroundColor:
                        activeEdition.id === 'championship'
                          ? activeEdition.ctaBgDark
                          : isDark ? activeEdition.ctaBgDark : activeEdition.ctaBg,
                      color:
                        activeEdition.id === 'championship'
                          ? activeEdition.ctaTextDark
                          : isDark ? activeEdition.ctaTextDark : activeEdition.ctaText,
                    }}
                    className="min-h-[48px] px-5 rounded-md border border-white/15 font-extrabold text-sm flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-60 transition-opacity hover:opacity-90"
                  >
                    {isSendingMagicLink && <RefreshCw className="w-4 h-4 animate-spin" />}
                    <span>{isSendingMagicLink ? 'Sending Link…' : 'Continue with Email'}</span>
                  </button>
                </form>

                <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignIn()}
                    disabled={step1Busy}
                    className="min-h-[48px] px-3.5 rounded-md bg-[#1B1E1C] border border-white/25 text-[#F6F3EC] font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 hover:bg-[#232724] cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {isGoogleRedirecting ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <GoogleGIcon className="w-[17px] h-[17px] shrink-0" />
                    )}
                    <span>
                      {isGoogleRedirecting ? 'Connecting…' : 'Continue with Google'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="continue-with-apple-btn"
                    onClick={() => void handleAppleSignIn()}
                    disabled={step1Busy}
                    className="min-h-[48px] px-3.5 rounded-md bg-[#F6F3EC] border border-[#F6F3EC] text-[#121413] font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 hover:bg-white cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {isAppleRedirecting ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <AppleLogoIcon className="w-[17px] h-[17px] shrink-0" />
                    )}
                    <span>
                      {isAppleRedirecting ? 'Connecting…' : 'Continue with Apple'}
                    </span>
                  </button>

                  {effectiveAuthTab !== 'PARENT' && activeBrand?.orgType !== 'HIGH_SCHOOL' && (
                    <button
                      type="button"
                      onClick={() => void handleStravaLaunchClick('cloud', false)}
                      disabled={step1Busy}
                      className="min-h-[48px] px-3.5 rounded-md bg-[#1B1E1C] border border-white/25 text-[#F6F3EC] font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 hover:bg-[#232724] cursor-pointer transition-colors whitespace-nowrap"
                    >
                      {isRedirecting ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <StravaChevronMark className="w-[17px] h-[17px] text-[#FC4C02] shrink-0" />
                      )}
                      <span>
                        {isRedirecting
                          ? 'Opening Strava…'
                          : activeBrand
                            ? `Connect with Strava to Join ${activeBrand.shortName}`
                            : 'Connect with Strava'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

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

              {/* Dock Footer Compliance Line */}
              <div
                data-testid="no-ads-guarantee-card"
                className="pt-2 border-t border-white/12 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-[#D6D1C7]"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-bold text-[#F6F3EC]">
                    No Advertising. Ever.
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>SafeSport, FERPA &amp;</span>
                  <button
                    type="button"
                    data-testid="coppa-explainer-trigger"
                    onClick={onOpenCoppaModal}
                    className="min-h-[44px] sm:min-h-[28px] px-0.5 inline-flex items-center font-semibold underline underline-offset-2 text-[#D8FF2A] hover:opacity-85 cursor-pointer transition-opacity"
                  >
                    <span>COPPA 13+</span>
                  </button>
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#A39E93] hidden sm:inline">
                  HY-TEK · ATHLETIC.NET · FINISHLYNX
                </span>
              </div>
            </div>
          </aside>
        </div>

        {/* FULL-BLEED SEASON EDITION SWITCHER & SEASON-SPECIFIC FEATURE SPOTLIGHT */}
        <div className="w-full border-y border-ap-frame/20 dark:border-white/15 bg-[#EDE9DF] dark:bg-[#151816]">
          <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 py-3 flex flex-wrap xl:flex-nowrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-2xs font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
              <span className="text-ap-ink dark:text-ap-chalk whitespace-nowrap">
                {activeBrand
                  ? '0.01s OFFLINE TIMING'
                  : activeEdition.id === autoSeasonId
                    ? `IN SEASON · ${activeEdition.label.toUpperCase()}`
                    : activeEdition.label.toUpperCase()}
              </span>
              <span aria-hidden="true" className="opacity-40">/</span>
              <span className="whitespace-nowrap">HY-TEK · ATHLETIC.NET · FINISHLYNX</span>
            </div>

            {!activeBrand && (
              <div
                data-testid="homepage-season-switcher"
                role="group"
                aria-label="Seasonal theme editions"
                className="inline-grid grid-cols-4 border border-ap-frame/25 dark:border-white/20 rounded-md bg-white dark:bg-[#1E2220] overflow-hidden max-w-full shrink-0"
              >
                {HOMEPAGE_SEASON_EDITIONS.map((ed, idx) => {
                  const active = activeEdition.id === ed.id;
                  return (
                    <button
                      key={ed.id}
                      type="button"
                      data-testid={`season-edition-${ed.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectSeasonEdition(ed.id)}
                      className={`min-h-[44px] sm:min-h-[34px] px-2.5 sm:px-3.5 py-1 text-2xs font-mono font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                        idx > 0 ? 'border-l border-ap-frame/15 dark:border-white/15' : ''
                      } ${
                        active
                          ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                          : 'bg-transparent text-ap-ink/85 dark:text-ap-chalk/85 hover:bg-ap-chalk dark:hover:bg-[#262B28]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full shrink-0 border border-white/40"
                        style={{ backgroundColor: ed.accentSwatchHex }}
                      />
                      <span className="hidden sm:inline">{ed.label}</span>
                      <span className="sm:hidden">{ed.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!activeBrand && (
            <div
              data-testid="homepage-season-spotlight"
              data-season-edition={activeEdition.id}
              className="border-t border-ap-frame/15 dark:border-white/10 bg-[#F6F3EC]/70 dark:bg-[#121413]/75"
            >
              <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-ap-frame/15 dark:divide-white/10">
                {activeEdition.features.map((feat, idx) => (
                  <div
                    key={feat.tag}
                    className={`py-4 ${
                      idx === 0
                        ? 'md:pr-6'
                        : idx === 1
                          ? 'md:px-6'
                          : 'md:pl-6'
                    } space-y-1`}
                  >
                    <div
                      style={{
                        color: isDark ? activeEdition.accentTextDark : activeEdition.accentTextLight,
                      }}
                      className="font-mono text-2xs font-bold uppercase tracking-wider"
                    >
                      {feat.tag}
                    </div>
                    <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk leading-snug">
                      {feat.title}
                    </div>
                    <p className="text-xs text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                      {feat.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* FULL-BLEED VARIED-CADENCE SHOWCASE BANDS */}
        <HomepagePillarShowcase
          edition={activeEdition}
          isDark={isDark}
          onEnterSampleDemo={onEnterSampleDemo}
          onOpenFanView={onOpenFanView}
          onOpenMeetCompanion={onOpenMeetCompanion}
        />
      </main>

      {/* Full-Bleed Architectural Colophon Footer */}
      <footer className="relative z-10 w-full border-t border-ap-frame/20 dark:border-white/15 bg-[#FAF8F4] dark:bg-[#161917]">
        <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-8 xl:px-10 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-ap-muted dark:text-ap-muted-dark">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-ap-ink dark:text-ap-chalk tracking-tight">
              MeetReady
            </span>
            <span>· Track, Field &amp; Cross Country Platform</span>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-x-5 gap-y-0 font-semibold -my-1.5 sm:my-0">
            <a
              href="/docs/"
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline"
            >
              Guide &amp; Docs
            </a>
            <a
              href="/docs/coach.html"
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline"
            >
              Coach Guide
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
              Brand &amp; Style Guide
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
            <a
              href="/procurement"
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline"
            >
              Compliance
            </a>
            <a
              href="/docs/#sec-safesport"
              className="min-h-[44px] sm:min-h-[32px] inline-flex items-center text-ap-ink/85 dark:text-ap-chalk/85 hover:underline"
            >
              Safe-Sport Shield
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
