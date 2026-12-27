import React from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Database,
  CalendarPlus,
  Eye,
  Lock,
  Shield,
} from './icons/PhosphorIcons';
import type {
  AthleteProfile,
  ConnectedAthleteRecord,
  ConnectionStatus,
  DistanceUnit,
} from '../types';

interface CockpitStageBannersProps {
  pendingUrlJoinOffer: {
    token?: string;
    teamName: string;
    shortName: string;
    codeOrSlug: string;
  } | null;
  onAcceptJoinOffer: () => Promise<void>;
  onDismissJoinOffer: () => void;

  isSyncing: boolean;
  activitiesCount: number;
  onOpenDataSources: () => void;

  activeConnectedAthlete: ConnectedAthleteRecord | null;
  shieldedConnectedTelemetry: {
    redactedWellness: boolean;
    redactedGpsRoutes: boolean;
  } | null;
  onOpenRosterModal: () => void;
  onReturnToMyProfile: () => void;

  readOnlyNotice: string | null;
  onDismissReadOnlyNotice: () => void;

  redactedStravaCount: number;
  connectionStatus: ConnectionStatus;
  dismissedStravaBanner: boolean;
  onLaunchStravaOAuth: (mode: 'cloud' | 'localhost') => void;
  onDismissStravaBanner: () => void;

  isSampleDemoMode: boolean;
  onExitSampleDemo: (connectStrava?: boolean) => void;

  dismissedQuickConnectBanner: boolean;
  onDismissQuickConnectBanner: () => void;

  myTeamsCount?: number;
  isCoachMode?: boolean;
  isStopwatchMode?: boolean;
  athleteProfile?: AthleteProfile;
  distanceUnit?: DistanceUnit;
  onOpenProfileModal?: () => void;
  onOpenPlanBuilder?: () => void;
  onExploreFitness?: () => void;
  onReturnToCoachWorkspace?: () => void;
  onOpenCoachWorkspace?: () => void;
}

export const CockpitStageBanners: React.FC<CockpitStageBannersProps> = ({
  pendingUrlJoinOffer,
  onAcceptJoinOffer,
  onDismissJoinOffer,
  isSyncing,
  activitiesCount,
  onOpenDataSources,
  activeConnectedAthlete,
  shieldedConnectedTelemetry,
  onOpenRosterModal,
  onReturnToMyProfile,
  readOnlyNotice,
  onDismissReadOnlyNotice,
  redactedStravaCount,
  connectionStatus,
  dismissedStravaBanner,
  onLaunchStravaOAuth,
  onDismissStravaBanner,
  isSampleDemoMode,
  onExitSampleDemo,
  dismissedQuickConnectBanner,
  onDismissQuickConnectBanner,
  myTeamsCount = 0,
  isCoachMode = false,
  isStopwatchMode = false,
  onReturnToCoachWorkspace,
}) => {
  const activeBannerSlot = readOnlyNotice
    ? 'READ_ONLY'
    : activeConnectedAthlete && !isCoachMode
      ? 'CONNECTED_ATHLETE'
      : pendingUrlJoinOffer
        ? 'JOIN_OFFER'
        : isSampleDemoMode && !isStopwatchMode
          ? 'SAMPLE_DEMO'
          : isSyncing && activitiesCount === 0 && !isStopwatchMode
            ? 'SYNCING'
            : redactedStravaCount > 0 &&
                !connectionStatus.stravaConnected &&
                !dismissedStravaBanner &&
                !isStopwatchMode
              ? 'STRAVA_UNLOCK'
              : !isSampleDemoMode &&
                  !connectionStatus.stravaConnected &&
                  !connectionStatus.garminConnected &&
                  !connectionStatus.intervalsConnected &&
                  activitiesCount === 0 &&
                  !isSyncing &&
                  !dismissedQuickConnectBanner &&
                  myTeamsCount === 0 &&
                  !isCoachMode &&
                  !isStopwatchMode
                ? 'QUICK_CONNECT'
                : null;

  return (
    <>
      {/* Multi-Team Magic Join Offer Banner */}
      {activeBannerSlot === 'JOIN_OFFER' && pendingUrlJoinOffer && (
        <div className="rounded-2xl liquid-glass px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-0.5 rounded-full font-mono uppercase text-2xs font-bold ap-badge-volt">
              Team Invite
            </span>
            <span className="font-bold text-ap-ink dark:text-ap-chalk text-sm">
              Join {pendingUrlJoinOffer.teamName} and add it to your Team Switcher?
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAcceptJoinOffer}
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[34px] !px-3.5 text-xs cursor-pointer"
            >
              Accept &amp; Join {pendingUrlJoinOffer.shortName}
            </button>
            <button
              type="button"
              onClick={onDismissJoinOffer}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[34px] !px-2.5 text-xs"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking Background Strava History Sync Progress Bar */}
      {activeBannerSlot === 'SYNCING' && isSyncing && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl liquid-glass px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#FC4C02]/12 flex items-center justify-center text-[#FC4C02] shrink-0">
              <RefreshCw className="w-4 h-4 animate-spin" />
            </div>
            <div className="text-xs min-w-0">
              <div className="font-bold text-ap-ink dark:text-ap-chalk">
                Syncing your selected training window in the background…
              </div>
              <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
                {activitiesCount > 0
                  ? `${activitiesCount.toLocaleString()} workouts loaded so far. You can explore MeetReady while this finishes.`
                  : 'Importing workouts, routes, and gear mileage. You can explore MeetReady while this finishes.'}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenDataSources}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1.5 text-xs whitespace-nowrap cursor-pointer"
            >
              <Database className="w-3.5 h-3.5 ap-ink-emerald" />
              <span>Watches &amp; Sync Settings</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Friend / Coached Athlete Context Banner */}
      {activeBannerSlot === 'CONNECTED_ATHLETE' && activeConnectedAthlete && (
        <div className="rounded-2xl liquid-glass p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[var(--mr-wb-inset)] flex items-center justify-center font-mono font-bold text-sm text-ap-ink dark:text-ap-chalk">
              {activeConnectedAthlete.avatarInitials}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                  Viewing {activeConnectedAthlete.name}
                </span>
                {activeConnectedAthlete.role === 'COACH_EDIT' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-2xs font-mono uppercase ap-status-caution">
                    <CalendarPlus className="w-3 h-3" />
                    Coach Access (Calendar Edit Enabled)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-2xs font-mono uppercase ap-status-info">
                    <Eye className="w-3 h-3" />
                    Friend Access (Read-Only View)
                  </span>
                )}
                {(shieldedConnectedTelemetry?.redactedWellness ||
                  shieldedConnectedTelemetry?.redactedGpsRoutes) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-2xs font-mono uppercase ap-status-caution">
                    <Lock className="w-3 h-3" />
                    Privacy Shield Active (HRV/GPS Masked for Friends)
                  </span>
                )}
              </div>
              <div className="text-xs text-ap-muted dark:text-ap-muted-dark mt-0.5 font-mono">
                {activeConnectedAthlete.location} • Strava #{activeConnectedAthlete.stravaAthleteId} • Goal:{' '}
                <span className="ap-ink-sky font-semibold">
                  {activeConnectedAthlete.primaryGoalSummary}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onReturnToCoachWorkspace && (
              <button
                type="button"
                data-testid="banner-back-to-coach-roster"
                onClick={onReturnToCoachWorkspace}
                className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-3.5 !py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Coach Roster</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenRosterModal}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1.5 text-xs cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5 ap-ink-sky" />
              <span>Connections &amp; Privacy</span>
            </button>
            <button
              type="button"
              onClick={onReturnToMyProfile}
              className={`${onReturnToCoachWorkspace ? 'ap-btn-secondary' : 'ap-btn-primary'} !min-h-[44px] sm:!min-h-[36px] !px-3.5 !py-1.5 text-xs cursor-pointer`}
            >
              Return to My Profile
            </button>
          </div>
        </div>
      )}

      {activeBannerSlot === 'READ_ONLY' && readOnlyNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ap-ink-amber font-medium"
        >
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 ap-ink-amber shrink-0" />
            <span>{readOnlyNotice}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenRosterModal}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1 text-xs cursor-pointer"
            >
              Open Roster Roles
            </button>
            <button
              type="button"
              onClick={onDismissReadOnlyNotice}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[32px] !px-2.5 !py-1 text-xs"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {activeBannerSlot === 'STRAVA_UNLOCK' &&
        redactedStravaCount > 0 &&
        !connectionStatus.stravaConnected &&
        !dismissedStravaBanner && (
          <div className="rounded-2xl liquid-glass px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-ap-ink dark:text-ap-chalk">
              <span className="font-bold ap-ink-amber">
                Unlock {redactedStravaCount.toLocaleString()} Strava workouts:
              </span>{' '}
              Connect Strava directly to load full GPS route maps, splits, and segment PRs.
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onLaunchStravaOAuth('cloud')}
                className="ap-btn-strava !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Connect with Strava
              </button>
              <button
                type="button"
                onClick={onOpenDataSources}
                className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1.5 text-xs whitespace-nowrap cursor-pointer"
              >
                Data Sources
              </button>
              <button
                type="button"
                aria-label="Dismiss Strava unlock notice"
                onClick={onDismissStravaBanner}
                className="mr-action-quiet !min-h-[44px] !min-w-[44px] sm:!min-h-[32px] sm:!min-w-[32px] !px-2 !py-1 text-xs"
                title="Dismiss notice"
              >
                ✕
              </button>
            </div>
          </div>
        )}

      {activeBannerSlot === 'SAMPLE_DEMO' && isSampleDemoMode && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-full bg-[var(--mr-wb-inset)] pl-4 pr-1.5 py-1 flex items-center justify-between gap-2 min-h-[44px] sm:min-h-[38px]"
        >
          <div className="flex items-center gap-2 text-xs text-ap-muted dark:text-ap-muted-dark min-w-0">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ap-ink dark:text-ap-chalk shrink-0">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: 'var(--ap-school-accent, #B83A24)' }}
                aria-hidden="true"
              />
              <span>Sample Preview</span>
            </span>
            <span className="hidden sm:inline truncate">
              · Demo data only, nothing saved.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onExitSampleDemo(!isCoachMode)}
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[30px] !px-3.5 !py-1 !text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              {isCoachMode ? 'Start Free Team' : 'Connect Strava'}
            </button>
            <button
              type="button"
              aria-label="Exit Demo"
              onClick={() => onExitSampleDemo(false)}
              className="mr-action-quiet !min-h-[44px] !min-w-[44px] sm:!min-h-[30px] sm:!min-w-0 !px-3 !py-1 !text-xs whitespace-nowrap"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      {activeBannerSlot === 'QUICK_CONNECT' && (
          <div className="rounded-2xl liquid-glass px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-ap-ink dark:text-ap-chalk max-w-xl">
              <span className="font-bold ap-text-brand">Connect your training data:</span>{' '}
              Sign in with Strava for automatic workout &amp; activity sync, or connect Garmin Connect / Intervals.icu for daily HRV &amp; sleep readiness.
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onLaunchStravaOAuth('cloud')}
                className="ap-btn-strava !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Connect with Strava
              </button>
              <button
                type="button"
                onClick={onOpenDataSources}
                className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] !px-3.5 !py-1.5 text-xs whitespace-nowrap cursor-pointer"
              >
                Garmin / Intervals.icu
              </button>
              <button
                type="button"
                aria-label="Dismiss connect training data notice"
                onClick={onDismissQuickConnectBanner}
                className="mr-action-quiet !min-h-[44px] !min-w-[44px] sm:!min-h-[32px] sm:!min-w-[32px] !px-2 !py-1 text-xs"
                title="Dismiss"
              >
                ✕
              </button>
            </div>
          </div>
        )}
    </>
  );
};
