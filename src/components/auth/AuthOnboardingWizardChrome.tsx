import React from 'react';
import {
  Check,
  CheckCircle2,
  ExternalLink,
  Lock,
  LogOut,
  Moon,
  Sun,
  Users,
} from '../icons/PhosphorIcons';
import type { TeamBrandConfig } from '../../types';
import { AeroPulseLogo, ThreshBrandWatermark } from '../AeroPulseLogo';

interface AuthOnboardingWizardChromeProps {
  step: 2 | 3;
  setStep: (step: 1 | 2 | 3) => void;
  activeBrand: TeamBrandConfig | null | undefined;
  onboardingRole: 'ATHLETE' | 'COACH';
  isUserAuthenticated: boolean;
  isMinorAthlete: boolean;
  showTeamCodeDrawer: boolean;
  onToggleTeamCodeDrawer: () => void;
  isDark: boolean;
  onToggleDark?: () => void;
  errorMessage: string | null;
  joinError: string | null;
  stepNotice: string | null;
  canDisconnect: boolean;
  onDisconnect: () => void;
  onOpenBrandStudio?: () => void;
  children: React.ReactNode;
}

/**
 * Shared header, onboarding progress stepper, alert banners, and footer shell
 * wrapping Steps 2 & 3 of the onboarding wizard.
 */
export const AuthOnboardingWizardChrome: React.FC<AuthOnboardingWizardChromeProps> = ({
  step,
  setStep,
  activeBrand,
  onboardingRole,
  isUserAuthenticated,
  isMinorAthlete,
  showTeamCodeDrawer,
  onToggleTeamCodeDrawer,
  isDark,
  onToggleDark,
  errorMessage,
  joinError,
  stepNotice,
  canDisconnect,
  onDisconnect,
  onOpenBrandStudio,
  children,
}) => {
  const navSteps = [
    {
      id: 1 as const,
      label: '1. MeetReady Sign-In',
      mobileLabel: '1. Sign In',
      locked: false,
    },
    {
      id: 2 as const,
      label: activeBrand
        ? `2. Join ${activeBrand.shortName}`
        : onboardingRole === 'COACH'
          ? '2. Coach Quick-Start'
          : '2. Sync Choice',
      mobileLabel: activeBrand
        ? '2. Team Setup'
        : onboardingRole === 'COACH'
          ? '2. Quick-Start'
          : '2. Sync',
      locked: !isUserAuthenticated,
    },
    ...(onboardingRole === 'COACH' || Boolean(activeBrand)
      ? []
      : [
          {
            id: 3 as const,
            label: '3. Optional Add-Ons',
            mobileLabel: '3. Add-Ons',
            locked: !isUserAuthenticated,
          },
        ]),
  ] as const;

  return (
    <div className="max-w-2xl w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
      <header className="relative overflow-hidden rounded-xl liquid-glass-header border border-ap-frame/15 dark:border-white/15 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <AeroPulseLogo size="sm" teamBrand={activeBrand} />
          {!activeBrand && (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-2xs font-mono font-semibold uppercase tracking-wider bg-ap-inset text-ap-clay dark:bg-ap-turf dark:text-ap-volt">
              Track &amp; Field · Cross Country
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {step === 2 && isMinorAthlete && (
            <button
              type="button"
              onClick={onToggleTeamCodeDrawer}
              aria-expanded={showTeamCodeDrawer}
              className={`min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeBrand || showTeamCodeDrawer
                  ? 'ap-nav-volt-active'
                  : 'liquid-capsule-track text-ap-ink dark:text-ap-chalk hover:opacity-85'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{activeBrand ? activeBrand.shortName : 'Team Code'}</span>
            </button>
          )}

          <a
            href="/docs/"
            target="_blank"
            rel="noreferrer"
            className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl liquid-capsule-track text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:opacity-85 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Guide</span>
            <ExternalLink className="w-3 h-3 opacity-75" />
          </a>

          {onToggleDark && (
            <button
              type="button"
              onClick={onToggleDark}
              aria-label="Toggle color theme"
              className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] px-2 py-1 rounded-xl liquid-capsule-track text-ap-ink dark:text-ap-chalk flex items-center justify-center cursor-pointer"
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#D8FF2A]" weight="fill" />
              ) : (
                <Moon className="w-4 h-4 text-ap-ink dark:text-ap-chalk" weight="fill" />
              )}
            </button>
          )}
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="ap-card rounded-2xl relative overflow-hidden p-4 sm:p-8 space-y-6 focus:outline-none"
      >
        <ThreshBrandWatermark className="w-44 h-36 absolute right-3 bottom-3 pointer-events-none" />

        <nav
          aria-label="Onboarding steps"
          className={`grid ${
            onboardingRole === 'COACH' || Boolean(activeBrand) ? 'grid-cols-2' : 'grid-cols-3'
          } gap-1.5 sm:gap-2 px-0.5 py-0.5 text-xs relative z-10`}
        >
          {navSteps.map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={s.locked}
              aria-current={step === s.id ? 'step' : undefined}
              onClick={() => {
                if (!s.locked) setStep(s.id);
              }}
              title={s.locked ? 'Sign in with your MeetReady account in Step 1 first' : s.label}
              className={`min-h-[44px] sm:min-h-[38px] min-w-0 px-1.5 sm:px-2.5 py-1 transition-all ap-track-tab ${
                step === s.id
                  ? 'ap-nav-volt-active cursor-pointer'
                  : s.locked
                    ? 'ap-track-tab-idle opacity-50 cursor-not-allowed'
                    : 'ap-track-tab-idle cursor-pointer'
              }`}
            >
              <span className="ap-track-tab-inner justify-center w-full min-w-0 gap-1">
                {s.locked && <Lock className="w-3 h-3 shrink-0 opacity-70" />}
                {!s.locked && step > s.id && (
                  <Check className="w-3 h-3 shrink-0 ap-text-brand" />
                )}
                <span className="sm:hidden truncate text-2xs">{s.mobileLabel}</span>
                <span className="hidden sm:inline truncate">{s.label}</span>
              </span>
            </button>
          ))}
        </nav>

        {(errorMessage || joinError) && (
          <div
            role="alert"
            className="ap-status-strained rounded-xl p-3.5 text-xs leading-relaxed break-words relative z-10"
          >
            {joinError || errorMessage}
          </div>
        )}

        {stepNotice && (
          <div
            role="status"
            aria-live="polite"
            className="ap-status-prime rounded-xl p-3 text-xs font-medium flex items-center gap-2 relative z-10"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{stepNotice}</span>
          </div>
        )}

        {children}

        {canDisconnect && (
          <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex justify-end relative z-10">
            <button
              type="button"
              onClick={onDisconnect}
              className="text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Disconnect &amp; start over</span>
            </button>
          </div>
        )}
      </main>

      <footer className="ap-card-inset rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-slate-600 dark:text-slate-300 relative z-10">
        <span className="font-mono text-2xs font-semibold text-slate-600 dark:text-slate-400">
          MeetReady — Every mark. Every mile.
        </span>
        <div className="flex flex-wrap items-center gap-4 font-medium">
          <a
            href="/docs/"
            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center hover:text-slate-950 dark:hover:text-white transition-colors"
          >
            Guide &amp; Docs
          </a>
          <a
            href="/brand"
            onClick={(e) => {
              if (onOpenBrandStudio && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                onOpenBrandStudio();
              }
            }}
            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center font-semibold ap-text-brand hover:underline cursor-pointer"
          >
            Brand &amp; Style Guide
          </a>
          <a
            href="/docs/#sec-safesport"
            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center hover:text-slate-950 dark:hover:text-white transition-colors"
          >
            Safe-Sport &amp; Privacy
          </a>
        </div>
      </footer>
    </div>
  );
};
