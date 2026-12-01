import React, { useMemo, useRef, useState } from 'react';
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
  GoogleGIcon,
  PENDING_TEAM_JOIN_STORAGE_KEY,
  StravaChevronMark,
  detectEmbeddedWebView,
} from './authGateShared';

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
  showTeamCodeDrawer,
  setShowTeamCodeDrawer,
  joinCodeInput,
  setJoinCodeInput,
  joinSlug,
  setJoinSlug,
  inviteToken,
  setInviteToken,
  setInvitePreview,
  isLoadingPreview,
  lookupTeamPreview,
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
  const teamCodeInputRef = useRef<HTMLInputElement | null>(null);
  const [magicLinkEmail, setMagicLinkEmail] = useState(initialEmail);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [magicLinkDevUrl, setMagicLinkDevUrl] = useState<string | null>(null);
  const [isSendingMagicLink, setIsSendingMagicLink] = useState(false);
  const [isGoogleRedirecting, setIsGoogleRedirecting] = useState(false);
  const [authTab, setAuthTab] = useState<'COACH' | 'ATHLETE' | 'PARENT'>(onboardingRole);
  const [pendingSharedWorkout, setPendingSharedWorkout] = useState(() =>
    peekPendingSharedWorkout()
  );

  const effectiveAuthTab: 'COACH' | 'ATHLETE' | 'PARENT' =
    onboardingRole === 'COACH' ? 'COACH' : authTab === 'PARENT' ? 'PARENT' : 'ATHLETE';

  const handleSelectAuthTab = (tab: 'COACH' | 'ATHLETE' | 'PARENT') => {
    setAuthTab(tab);
    selectOnboardingRole(tab === 'COACH' ? 'COACH' : 'ATHLETE');
  };

  const isTeamCodeDrawerOpen = Boolean(showTeamCodeDrawer || activeBrand);
  const step1Busy = busy || isSendingMagicLink || isGoogleRedirecting;
  const isSlateVariant =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('ap-midnight-slate');

  const handleOpenTeamCodeDrawer = (alwaysOpen = false, shouldFocus = false) => {
    setShowTeamCodeDrawer((prev) => (alwaysOpen ? true : !prev));
    if (shouldFocus && typeof window !== 'undefined') {
      window.setTimeout(() => {
        teamCodeInputRef.current?.focus();
      }, 30);
    }
  };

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
      const query = qs.toString();
      const res = await fetch(`/api/auth/google/url${query ? `?${query}` : ''}`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      const targetUrl = data.url || data.authUrl;
      const devMockTarget = data.devMockUrl || data.devMockLoginUrl;
      if (res.ok && data.configured && targetUrl) {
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
    <div className="relative overflow-x-clip w-full flex-1 flex flex-col">
      {/* Huge Whole-Page Subtle Stylized MeetReady M Geometric Underlay */}
      <svg
        data-testid="homepage-m-underlay"
        viewBox="0 0 128 128"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-x-0 top-10 sm:top-6 mx-auto w-[680px] sm:w-[980px] xl:w-[1160px] max-w-none h-auto text-[#B83A24] dark:text-[#D8FF2A] opacity-[0.035] dark:opacity-[0.045] z-0"
      >
        <path
          d={`${BREAK_LANE_M_LANES_PATH} ${BREAK_LANE_M_ARROW_PATH}`}
          fill="currentColor"
          fillRule="evenodd"
          clipRule="evenodd"
        />
      </svg>

      <div className="relative z-10 max-w-[1220px] w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-6 flex-1 flex flex-col">
        {/* Clean Header: Canonical MeetReady Logo + Quiet Section Links + Schools & ADs + Theme Toggle */}
        <header className="flex items-center justify-between gap-2 pb-2.5 sm:pb-3 mb-3.5 sm:mb-6 border-b border-ap-frame/25 dark:border-white/20">
          <a
            href="#top"
            onClick={(e) => e.preventDefault()}
            className="inline-flex items-center shrink-0 min-w-0 min-h-[44px] sm:min-h-[36px]"
            aria-label="MeetReady Home"
          >
            <span className="sm:hidden">
              <AeroPulseLogo size="sm" teamBrand={activeBrand} />
            </span>
            <span className="hidden sm:inline-flex">
              <AeroPulseLogo size="md" teamBrand={activeBrand} />
            </span>
          </a>

          <nav className="flex items-center gap-1.5 sm:gap-4 shrink-0" aria-label="Primary actions">
            <div className="hidden lg:flex items-center gap-4 text-xs font-semibold text-ap-muted dark:text-ap-muted-dark mr-1">
              <a
                href="#for-coaches"
                className="hover:text-ap-clay dark:hover:text-ap-volt transition-colors whitespace-nowrap"
              >
                Coaches
              </a>
              <a
                href="#for-individual-athletes"
                className="hover:text-ap-ink dark:hover:text-ap-volt transition-colors whitespace-nowrap"
              >
                Individual Athletes
              </a>
              <a
                href="#for-school-athletes"
                className="hover:text-ap-clay dark:hover:text-ap-volt transition-colors whitespace-nowrap"
              >
                School Athletes
              </a>
              <a
                href="#for-parents-and-fans"
                className="hover:text-ap-clay dark:hover:text-ap-volt transition-colors whitespace-nowrap"
              >
                Parents &amp; Fans
              </a>
            </div>

            <a
              href="/for-athletic-directors"
              className="hidden sm:inline-flex min-h-[44px] sm:min-h-[36px] px-2 items-center text-xs sm:text-sm font-semibold whitespace-nowrap text-ap-ink dark:text-ap-chalk hover:text-ap-clay dark:hover:text-ap-volt transition-colors"
            >
              Schools &amp; ADs
            </a>

            {onToggleDark && (
              <button
                type="button"
                onClick={onToggleDark}
                aria-label="Toggle color theme"
                className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] px-2 rounded-lg border border-ap-frame/25 dark:border-white/25 hover:bg-ap-inset dark:hover:bg-ap-carbon text-ap-ink dark:text-ap-chalk inline-flex items-center justify-center cursor-pointer transition-colors"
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
                  <Moon className="w-4 h-4 text-ap-ink dark:text-ap-chalk" weight="fill" />
                )}
              </button>
            )}
          </nav>
        </header>

      <main id="main-content" tabIndex={-1} className="flex-1 space-y-3.5 sm:space-y-4 focus:outline-none">
        {(errorMessage || joinError) && (
          <div
            role="alert"
            className="ap-status-strained rounded-xl p-3.5 text-xs leading-relaxed break-words"
          >
            {joinError || errorMessage}
          </div>
        )}

        {stepNotice && (
          <div
            role="status"
            aria-live="polite"
            className="ap-status-prime rounded-xl p-3 text-xs font-medium flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{stepNotice}</span>
          </div>
        )}

        {pendingSharedWorkout && (
          <div
            data-testid="pending-shared-workout-banner"
            className="rounded-xl ap-status-prime px-4 py-3 flex items-center justify-between gap-3 text-xs"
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
              className="min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg ap-btn-secondary text-xs font-semibold shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {isEmbeddedWebView && (
          <div className="ap-status-caution rounded-xl p-3 text-xs leading-relaxed">
            <strong>Tip for iMessage / Band / Instagram links:</strong> External Google &amp;
            Strava sign-in is often blocked inside in-app browsers. Tap{' '}
            <strong>⋯</strong> or <strong>Share → Open in Safari / Chrome</strong>, or sign in
            with an instant Email Link below.
          </div>
        )}

        {/* Row 1: Mondo Heritage Hero (Overlapping Realistic 2:1 Track + Short 110mH Chute + In-Hero CTAs) + Crisp Sign-In */}
        <div className="space-y-3.5 sm:space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5 items-stretch">
            {/* Row 1 Left: Committed Mondo Clay Track Hero with Inline Right-to-Left Fading Track Underlay */}
            <section
              aria-label="MeetReady Track, Field and Cross Country Overview"
              className="lg:col-span-7 xl:col-span-8 w-full rounded-xl bg-gradient-to-br from-[#B83A24] to-[#9A2C19] dark:from-[#9F2E1A] dark:to-[#7D2212] text-[#F6F3EC] relative overflow-hidden px-5 py-6 sm:px-8 sm:py-8 flex flex-col justify-between gap-5 sm:gap-6"
            >
              {/* Monumental 2:1 Olympic 400m Oval + Short Authentic Tangential 110mH Chute: Solid on Right, Smooth Gradient Fade to Invisible on Left */}
              <svg
                data-testid="hero-track-svg"
                viewBox="0 0 640 284"
                fill="none"
                aria-hidden="true"
                className="pointer-events-none select-none absolute -right-10 sm:-right-8 top-1/2 -translate-y-1/2 w-[500px] sm:w-[660px] xl:w-[760px] h-auto"
              >
                <defs>
                  <linearGradient
                    id={`${formId}-track-fade-grad`}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="0%"
                  >
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                    <stop offset="26%" stopColor="#FFFFFF" stopOpacity="0.03" />
                    <stop offset="54%" stopColor="#FFFFFF" stopOpacity="0.42" />
                    <stop offset="80%" stopColor="#FFFFFF" stopOpacity="0.86" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
                  </linearGradient>
                  <mask id={`${formId}-track-fade-mask`}>
                    <rect
                      x="0"
                      y="0"
                      width="640"
                      height="284"
                      fill={`url(#${formId}-track-fade-grad)`}
                    />
                  </mask>
                </defs>

                <g mask={`url(#${formId}-track-fade-mask)`} opacity="0.58">
                  {/* Subtle infield fill */}
                  <rect x="164" y="68" width="408" height="152" rx="76" fill="#121413" fillOpacity="0.14" />
                  {/* 6 Concentric Full Oval Lane Lines (Outer 480x224 = 2.14:1, Inner 408x152, rx=76..112) */}
                  {[0, 1, 2, 3, 4, 5, 6].map((k) => {
                    const r = 76 + k * 6;
                    const x = 240 - r;
                    const y = 144 - r;
                    const w = 256 + 2 * r;
                    const h = 2 * r;
                    const isEdge = k === 0 || k === 6;
                    return (
                      <rect
                        key={`hero-oval-${k}`}
                        x={x}
                        y={y}
                        width={w}
                        height={h}
                        rx={r}
                        stroke="#F6F3EC"
                        strokeOpacity={isEdge ? 0.96 : 0.62}
                        strokeWidth={isEdge ? 2.2 : 1.2}
                      />
                    );
                  })}
                  {/* Short Authentic Tangential 110mH Straightaway Chute */}
                  {[0, 1, 2, 3, 4, 5, 6].map((k) => {
                    const y = 220 + k * 6;
                    const isEdge = k === 0 || k === 6;
                    return (
                      <line
                        key={`hero-chute-${k}`}
                        x1="92"
                        y1={y}
                        x2={k === 0 ? 240 : 496}
                        y2={y}
                        stroke="#F6F3EC"
                        strokeOpacity={isEdge ? 0.96 : 0.62}
                        strokeWidth={isEdge ? 2.2 : 1.2}
                      />
                    );
                  })}
                  {/* Chute Left End Cap */}
                  <line x1="92" y1="220" x2="92" y2="256" stroke="#F6F3EC" strokeWidth="2.2" />
                  {/* 110mH Start Line */}
                  <line
                    x1="106"
                    y1="220"
                    x2="106"
                    y2="256"
                    stroke="#F6F3EC"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                  {/* 100m Start Line */}
                  <line x1="142" y1="220" x2="142" y2="256" stroke="#F6F3EC" strokeWidth="1.6" strokeOpacity="0.88" />
                  {/* 200m Curve Start Mark */}
                  <line x1="240" y1="32" x2="240" y2="68" stroke="#F6F3EC" strokeWidth="1.8" strokeDasharray="3 3" strokeOpacity="0.88" />
                  {/* Start / Finish Line */}
                  <line x1="496" y1="220" x2="496" y2="256" stroke="#D8FF2A" strokeWidth="3.8" />
                </g>
              </svg>

              <div className="relative z-10 space-y-3 sm:space-y-4 max-w-[54ch]">
                <h1 className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.94] text-4xl sm:text-5xl xl:text-[56px] text-[#F6F3EC]">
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
                    <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-[#121413]/30 border border-[#F6F3EC]/30 font-mono text-xs font-bold uppercase tracking-wider text-[#F6F3EC]">
                      {`Team Roster Invite · ${activeBrand.joinCode}`}
                    </span>
                  </div>
                )}

                <p className="font-sans text-sm sm:text-base leading-relaxed text-[#F6F3EC]/95 max-w-[52ch]">
                  {activeBrand
                    ? `Sign in to confirm your spot on Coach ${activeBrand.coachDisplayName}'s roster. You'll finish setup on the next screen.`
                    : 'Every hundredth of a second, every personal best, and every athlete on your roster deserves better than soggy clipboards and scattered group chats. Time practices offline, score field pits live, and run meet day from one home.'}
                </p>

                {!activeBrand && (
                  <p
                    data-testid="hero-trust-strip"
                    className="text-sm sm:text-base lg:text-[17px] font-bold leading-snug text-[#F6F3EC]"
                  >
                    <span className="text-[#D8FF2A] font-extrabold">
                      Always free for individual athletes &amp; parents
                    </span>
                    <span aria-hidden="true" className="mx-2 opacity-60">·</span>
                    <span className="font-extrabold">Free founding season for coaches</span>
                  </p>
                )}
              </div>

              {onEnterSampleDemo && (
                <div className="relative z-10 flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    data-testid="explore-coach-sample-btn"
                    onClick={() => onEnterSampleDemo('COACH')}
                    className="min-h-[46px] px-5 py-2 rounded-lg bg-[#D8FF2A] hover:brightness-95 text-[#121413] font-extrabold text-xs sm:text-sm inline-flex items-center justify-center cursor-pointer shadow-sm transition-all"
                  >
                    Explore Coach Sample
                  </button>
                  <button
                    type="button"
                    data-testid="try-school-athlete-sample-btn"
                    onClick={() => onEnterSampleDemo('SCHOOL_ATHLETE')}
                    className="min-h-[46px] px-4 py-2 rounded-lg border border-[#F6F3EC]/55 bg-[#121413]/35 hover:bg-[#121413]/55 text-[#F6F3EC] font-bold text-xs sm:text-sm inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Preview the no-watch team view for school athletes"
                  >
                    School Athlete Sample
                  </button>
                  <button
                    type="button"
                    data-testid="try-athlete-sample-btn"
                    onClick={() => onEnterSampleDemo('INDEPENDENT_ATHLETE')}
                    className="min-h-[46px] px-4 py-2 rounded-lg border border-[#F6F3EC]/55 bg-[#121413]/35 hover:bg-[#121413]/55 text-[#F6F3EC] font-bold text-xs sm:text-sm inline-flex items-center justify-center cursor-pointer transition-colors"
                    title="Preview full endurance training load and physiology analytics"
                  >
                    Independent Athlete Sample
                  </button>
                </div>
              )}
            </section>

            {/* Row 1 Right: Simplified 3-Role Sign-In Card */}
            <aside
              aria-label="Sign in or get started"
              data-testid="homepage-auth-card"
              className="lg:col-span-5 xl:col-span-4 flex flex-col justify-between w-full bg-white/95 dark:bg-ap-carbon border border-ap-frame/25 dark:border-white/25 rounded-xl p-4 sm:p-5 space-y-2.5 sm:space-y-3 shadow-sm"
            >
              <h2 className="font-sans text-xl font-extrabold tracking-tight text-center text-ap-ink dark:text-ap-chalk">
                {activeBrand ? `Join ${activeBrand.name}` : 'Sign In or Get Started'}
              </h2>

              {!activeBrand && (
                <div className="space-y-1.5">
                  <div
                    role="group"
                    aria-label="Choose your MeetReady role"
                    className="grid grid-cols-3 gap-1 p-1 rounded-full border border-ap-frame dark:border-white/25 bg-ap-chalk dark:bg-ap-obsidian"
                  >
                    <button
                      type="button"
                      data-testid="onboarding-role-coach"
                      aria-pressed={effectiveAuthTab === 'COACH'}
                      onClick={() => handleSelectAuthTab('COACH')}
                      className={`min-h-[44px] lg:min-h-[36px] px-2 rounded-full text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                        effectiveAuthTab === 'COACH'
                          ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-obsidian'
                          : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
                      }`}
                    >
                      Coach
                    </button>
                    <button
                      type="button"
                      data-testid="onboarding-role-athlete"
                      aria-pressed={effectiveAuthTab === 'ATHLETE'}
                      onClick={() => handleSelectAuthTab('ATHLETE')}
                      className={`min-h-[44px] lg:min-h-[36px] px-2 rounded-full text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                        effectiveAuthTab === 'ATHLETE'
                          ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-obsidian'
                          : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
                      }`}
                    >
                      Athlete
                    </button>
                    <button
                      type="button"
                      data-testid="onboarding-role-parent"
                      aria-pressed={effectiveAuthTab === 'PARENT'}
                      onClick={() => handleSelectAuthTab('PARENT')}
                      className={`min-h-[44px] lg:min-h-[36px] px-2 rounded-full text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                        effectiveAuthTab === 'PARENT'
                          ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-obsidian'
                          : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-white'
                      }`}
                    >
                      Parent
                    </button>
                  </div>
                  <p
                    data-testid="homepage-role-helper"
                    className="text-2xs sm:text-xs leading-snug text-center text-ap-muted dark:text-ap-muted-dark"
                  >
                    {effectiveAuthTab === 'COACH'
                      ? 'Sign in below to create your account and start Team Setup.'
                      : effectiveAuthTab === 'PARENT'
                        ? 'Sign in with email or Google for Family Hub, bus RSVPs, and schedule alerts.'
                        : 'Sign in below to sync workouts or join your team.'}
                  </p>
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
                      className="rounded-xl p-3 space-y-1"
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

              {isTeamCodeDrawerOpen && (
                <div
                  data-testid="homepage-drawer-teamcode"
                  className="rounded-xl ap-card-inset p-3 space-y-1.5"
                >
                  <div className="flex gap-2">
                    <input
                      ref={teamCodeInputRef}
                      type="text"
                      value={joinCodeInput}
                      aria-label="Enter 6-character Team Join Code"
                      onChange={(e) => {
                        setJoinCodeInput(e.target.value.toUpperCase());
                        setJoinSlug(undefined);
                        setInviteToken('');
                      }}
                      placeholder="e.g. WGXC-26"
                      className="flex-1 min-w-0 min-h-[44px] rounded-lg bg-white dark:bg-ap-obsidian border border-ap-frame dark:border-white/25 px-3 text-sm font-mono font-bold uppercase placeholder:normal-case tracking-wider text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted/70 dark:placeholder:text-ap-muted-dark/70 focus:outline-none focus:ring-2 focus:ring-ap-clay dark:focus:ring-ap-volt"
                    />
                    <button
                      type="button"
                      disabled={isLoadingPreview}
                      onClick={() => {
                        if (!joinCodeInput.trim()) {
                          setJoinError(
                            'Enter a 6-character Team Join Code from your coach (e.g. WGXC-26).'
                          );
                          teamCodeInputRef.current?.focus();
                          return;
                        }
                        void lookupTeamPreview(joinCodeInput, inviteToken);
                      }}
                      className="min-h-[44px] px-3.5 rounded-lg bg-ap-volt hover:brightness-95 text-ap-volt-ink font-extrabold text-xs shrink-0 cursor-pointer transition-all"
                    >
                      {isLoadingPreview ? 'Checking…' : 'Join Squad'}
                    </button>
                  </div>
                </div>
              )}

              {/* Unified Email Entry */}
              <form onSubmit={handleSendMagicLink} className="space-y-2">
                <label
                  htmlFor={`${formId}-splash-email`}
                  className="block text-xs font-bold text-ap-ink dark:text-ap-chalk"
                >
                  Email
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
                  className="w-full min-h-[44px] lg:min-h-[38px] rounded-lg bg-white dark:bg-ap-obsidian border border-ap-frame dark:border-white/30 px-3.5 text-sm font-medium text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted/70 dark:placeholder:text-ap-muted-dark/70 focus:outline-none focus:ring-2 focus:ring-ap-clay dark:focus:ring-ap-volt"
                />
                <button
                  type="submit"
                  data-testid="continue-with-email-btn"
                  disabled={step1Busy}
                  className="w-full min-h-[44px] lg:min-h-[38px] px-4 rounded-full bg-ap-volt hover:bg-ap-clay-dark text-ap-volt-ink font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {isSendingMagicLink && <RefreshCw className="w-4 h-4 animate-spin" />}
                  <span>{isSendingMagicLink ? 'Sending Link…' : 'Continue with Email'}</span>
                </button>

                {magicLinkSent && (
                  <div className="rounded-xl ap-status-prime p-3 text-xs space-y-1.5">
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
              </form>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-ap-frame/20 dark:border-white/15" />
                <span className="px-3 text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
                  or
                </span>
                <div className="flex-grow border-t border-ap-frame/20 dark:border-white/15" />
              </div>

              {/* Google & Strava OAuth Buttons */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={step1Busy}
                  className="w-full min-h-[44px] lg:min-h-[38px] py-1.5 px-4 rounded-full bg-ap-chalk dark:bg-ap-obsidian border border-ap-frame dark:border-white/30 text-ap-ink dark:text-ap-chalk font-bold text-sm flex items-center justify-center gap-2.5 disabled:opacity-60 hover:bg-ap-inset dark:hover:bg-ap-turf cursor-pointer transition-colors"
                >
                  {isGoogleRedirecting ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <GoogleGIcon className="w-[18px] h-[18px]" />
                  )}
                  <span>
                    {isGoogleRedirecting ? 'Connecting…' : 'Continue with Google'}
                  </span>
                </button>

                {effectiveAuthTab !== 'PARENT' && (
                  <button
                    type="button"
                    onClick={() => void handleStravaLaunchClick('cloud', false)}
                    disabled={step1Busy}
                    className="w-full min-h-[48px] lg:min-h-[40px] py-1.5 px-4 rounded-full bg-ap-chalk dark:bg-ap-obsidian border border-ap-frame dark:border-white/30 text-ap-ink dark:text-ap-chalk font-bold text-sm flex items-center justify-center gap-2.5 disabled:opacity-60 hover:bg-ap-inset dark:hover:bg-ap-turf cursor-pointer transition-colors"
                  >
                    {isRedirecting ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <StravaChevronMark className="w-[18px] h-[18px] text-[#FC4C02] shrink-0" />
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

              {/* Quiet One-Time School Team Code Trigger (Only for first-time team joiners) */}
              {!activeBrand && (
                <div className="text-center">
                  <button
                    type="button"
                    data-testid="header-team-code-btn"
                    onClick={() => handleOpenTeamCodeDrawer(false, true)}
                    aria-expanded={isTeamCodeDrawerOpen}
                    className="min-h-[44px] sm:min-h-[28px] px-2 inline-flex items-center justify-center text-xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-ap-clay dark:hover:text-ap-volt underline underline-offset-2 cursor-pointer transition-colors"
                  >
                    {isTeamCodeDrawerOpen
                      ? 'Hide team code field'
                      : 'Joining a school team? Enter a team code'}
                  </button>
                </div>
              )}

              {/* Self-Hosted BYO Strava Keys */}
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

              {/* Single Consolidated Privacy, SafeSport, FERPA & COPPA 13+ Line */}
              <div
                data-testid="no-ads-guarantee-card"
                className="pt-2 border-t border-ap-frame/15 dark:border-white/15 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-xs text-ap-muted dark:text-ap-muted-dark"
              >
                <span className="font-bold text-ap-ink dark:text-ap-chalk">
                  No Advertising. Ever.
                </span>
                <span aria-hidden="true">·</span>
                <span>SafeSport, FERPA &amp;</span>
                <button
                  type="button"
                  data-testid="coppa-explainer-trigger"
                  onClick={onOpenCoppaModal}
                  className="min-h-[44px] sm:min-h-[28px] px-0.5 inline-flex items-center font-semibold underline underline-offset-2 text-ap-ink dark:text-ap-chalk hover:opacity-80 cursor-pointer transition-opacity"
                >
                  <span>COPPA 13+</span>
                </button>
              </div>
            </aside>
          </div>

          {/* 4-Pillar Vertical-Rail Showcase: Coaches (Clay), Individual Athletes (Asphalt), School Athletes (Clay), Parents & Fans (Clay) */}
          <HomepagePillarShowcase
            onEnterSampleDemo={onEnterSampleDemo}
            onOpenFanView={onOpenFanView}
            onOpenMeetCompanion={onOpenMeetCompanion}
          />
        </div>
      </main>

      {/* Clean Deduplicated Editorial Footer */}
      <footer className="mt-4 sm:mt-6 pt-3.5 sm:pt-4 border-t border-ap-frame/25 dark:border-white/20 flex flex-wrap items-center justify-between gap-3 text-xs text-ap-muted dark:text-ap-muted-dark">
        <div className="flex items-center gap-2">
          <span className="font-extrabold text-ap-ink dark:text-ap-chalk tracking-tight">
            MeetReady
          </span>
          <span>· Track, Field &amp; Cross Country Platform</span>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-x-4 gap-y-0 font-semibold -my-1.5 sm:my-0">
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
      </footer>
      </div>
    </div>
  );
};
