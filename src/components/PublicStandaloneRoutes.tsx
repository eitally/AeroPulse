import React from 'react';
import { IconContext } from './icons/PhosphorIcons';
import { WorkspaceErrorBoundary } from './WorkspaceErrorBoundary';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import type {
  ActiveTab,
  AthleteProfile,
  ConnectionStatus,
  DistanceUnit,
  SportCategory,
  TeamSummaryWithRole,
  ThreshUser,
  UnifiedActivity,
} from '../types';
import type { SharedWorkoutPayload } from '../utils/shareWorkoutEngine';
import type {
  FirstRunCalibrationPayload,
  StravaOAuthJoinContext,
} from './StravaAuthGate';

const BrandGuidePage = lazyWithRetry(() => import('./BrandGuidePage'), {
  chunkKey: 'BrandGuidePage',
});
const MerchStorePage = lazyWithRetry(() => import('./MerchStorePage'), {
  chunkKey: 'MerchStorePage',
});
const ShareWorkoutPage = lazyWithRetry(() => import('./ShareWorkoutPage'), {
  chunkKey: 'ShareWorkoutPage',
});
const PublicTeamHubPage = lazyWithRetry(() => import('./PublicTeamHubPage'), {
  chunkKey: 'PublicTeamHubPage',
});
const PublicMeetCompanionPage = lazyWithRetry(
  () =>
    import('./meet/PublicMeetCompanionPage').then((m) => ({
      default: m.PublicMeetCompanionPage,
    })),
  { chunkKey: 'PublicMeetCompanionPage' }
);
const DelegatedFieldPassPage = lazyWithRetry(
  () =>
    import('./meet/DelegatedFieldPassPage').then((m) => ({
      default: m.DelegatedFieldPassPage,
    })),
  { chunkKey: 'DelegatedFieldPassPage' }
);
const DelegatedTimingPadPage = lazyWithRetry(
  () =>
    import('./stopwatch/DelegatedTimingPadPage').then((m) => ({
      default: m.DelegatedTimingPadPage,
    })),
  { chunkKey: 'DelegatedTimingPadPage' }
);
const FanMeetStopwatchPage = lazyWithRetry(
  () =>
    import('./fan/FanMeetStopwatchPage').then((m) => ({
      default: m.FanMeetStopwatchPage,
    })),
  { chunkKey: 'FanMeetStopwatchPage' }
);
const PublicAthleteMonographPage = lazyWithRetry(
  () =>
    import('./trends/PublicAthleteMonographPage').then((m) => ({
      default: m.PublicAthleteMonographPage,
    })),
  { chunkKey: 'PublicAthleteMonographPage' }
);
const StravaAuthGate = lazyWithRetry(() => import('./StravaAuthGate'), {
  chunkKey: 'StravaAuthGate',
});

export interface PublicStandaloneRoutesProps {
  publicAthleteHandle?: string | null;
  closePublicAthleteMonograph?: () => void;
  publicTeamSlug: string | null;
  publicMeetSlug: string | null;
  fieldOfficialPassCode: string | null;
  delegatedPassCode: string | null;
  isFanRoute: boolean;
  isBrandRoute: boolean;
  isMerchRoute: boolean;
  isShareRoute: boolean;
  showAuthGate: boolean;
  hasWorkspace: boolean;
  isDark: boolean;
  onToggleDark: () => void;
  activeTab: ActiveTab;
  effectiveTeams: TeamSummaryWithRole[];
  onTeamsUpdated: (teams: TeamSummaryWithRole[], activeId?: string) => void;
  closePublicTeamHub: (tab: ActiveTab) => void;
  onOpenFanStopwatchFromMeet: (meetSlug?: string) => void;
  onOpenMeetSlug: (slug: string) => void;
  closePublicMeetCompanion: () => void;
  onBackToMeetFromFieldPass: (meetSlug?: string) => void;
  closeFieldOfficialPass: () => void;
  isAuthenticatedCoach?: boolean;
  activeTeamId?: string | null;
  activeTeamName?: string | null;
  isSampleDemoMode: boolean;
  closeDelegatedPass: () => void;
  closeFanView: () => void;
  closeBrand: (tab?: ActiveTab) => void;
  closeMerch: (tab?: ActiveTab) => void;
  sharedWorkout: SharedWorkoutPayload | null;
  athleteProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  onImportSharedPlannedEvent: (eventInput: {
    date: string;
    name: string;
    sportCategory: SportCategory;
    environmentPreference: 'OUTDOOR' | 'INDOOR' | 'FLEXIBLE';
    plannedDurationSecs: number;
    plannedLoad: number;
    workoutSyntax: string;
    description: string;
    replaceExistingDate?: boolean;
  }) => Promise<void>;
  closeShareWorkout: () => void;
  setActiveTab: (tab: ActiveTab) => void;
  // Auth gate props
  connectionStatus: ConnectionStatus;
  currentUser: ThreshUser | null;
  onAuthenticatedUser: (user: ThreshUser) => void;
  onLaunchStravaOAuth: (
    mode?: 'cloud' | 'localhost',
    joinContext?: StravaOAuthJoinContext,
    forcePrompt?: boolean
  ) => Promise<void>;
  onSaveStravaCredentials?: (clientId: string, clientSecret: string) => Promise<void>;
  onSaveStravaDirectToken?: (refreshToken: string, accessToken?: string) => Promise<void>;
  onExchangeStravaCode: (codeOrUrl: string) => Promise<void>;
  onConnectIntervals: (athleteId: string, apiKey: string) => Promise<void>;
  onLaunchIntervalsOAuth: () => Promise<void>;
  onLaunchGarminOAuth: () => Promise<void>;
  onLaunchCorosOAuth: () => Promise<void>;
  onLaunchWahooOAuth: () => Promise<void>;
  onLaunchPolarOAuth: () => Promise<void>;
  onSyncNow: (fullHistory?: boolean) => Promise<void>;
  onCompleteCalibrationEntry?: (payload: FirstRunCalibrationPayload) => Promise<void>;
  onDisconnectCredentials: () => Promise<void>;
  isSyncing: boolean;
  syncError: string | null;
  onEnterSampleDemo: (preferredRole?: 'COACH' | 'ATHLETE' | 'SCHOOL_ATHLETE' | 'INDEPENDENT_ATHLETE') => void;
  onOpenFanView: () => void;
  onImportBatchActivities?: (acts: UnifiedActivity[]) => void;
  existingActivities: UnifiedActivity[];
  onOpenBrandStudio: () => void;
  onBypassToLocalSession?: () => Promise<void>;
}

export const PublicStandaloneRoutes: React.FC<PublicStandaloneRoutesProps> = (props) => {
  if (props.publicAthleteHandle) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <WorkspaceErrorBoundary
          resetKey={`public-athlete-${props.publicAthleteHandle}`}
          fallbackTitle="Athlete Monograph Needs Recovery"
        >
          <React.Suspense
            fallback={
              <div className="min-h-screen bg-[#F6F3EC] text-[#121413] flex items-center justify-center text-xs font-mono">
                Loading MeetReady Athlete Monograph…
              </div>
            }
          >
            <PublicAthleteMonographPage
              handle={props.publicAthleteHandle}
              onExit={() => props.closePublicAthleteMonograph?.()}
            />
          </React.Suspense>
        </WorkspaceErrorBoundary>
      </IconContext.Provider>
    );
  }

  if (props.publicTeamSlug) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <WorkspaceErrorBoundary
          resetKey={`public-team-hub-${props.publicTeamSlug}`}
          fallbackTitle="Team Hub Needs Recovery"
        >
          <React.Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                Loading MeetReady Team Hub…
              </div>
            }
          >
            <PublicTeamHubPage
              slugOrCode={props.publicTeamSlug}
              isDark={props.isDark}
              onToggleDark={props.onToggleDark}
              localTeamsFallback={props.effectiveTeams}
              onFollowedTeam={props.onTeamsUpdated}
              onExitHub={() => props.closePublicTeamHub(props.activeTab)}
            />
          </React.Suspense>
        </WorkspaceErrorBoundary>
      </IconContext.Provider>
    );
  }

  if (props.publicMeetSlug && !props.isFanRoute) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <WorkspaceErrorBoundary
          resetKey={`public-meet-companion-${props.publicMeetSlug}`}
          fallbackTitle="Universal Meet Companion Needs Recovery"
        >
          <React.Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                Loading MeetReady Meet Companion…
              </div>
            }
          >
            <PublicMeetCompanionPage
              slug={props.publicMeetSlug}
              isDark={props.isDark}
              onToggleDark={props.onToggleDark}
              onOpenFanStopwatch={props.onOpenFanStopwatchFromMeet}
              onExitCompanion={props.closePublicMeetCompanion}
              onOpenMeetSlug={props.onOpenMeetSlug}
              isAuthenticatedCoach={props.isAuthenticatedCoach}
              activeTeamId={props.activeTeamId}
              activeTeamName={props.activeTeamName}
            />
          </React.Suspense>
        </WorkspaceErrorBoundary>
      </IconContext.Provider>
    );
  }

  if (props.fieldOfficialPassCode) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <WorkspaceErrorBoundary
          resetKey={`field-official-pass-${props.fieldOfficialPassCode}`}
          fallbackTitle="Field Official Pad Needs Recovery"
        >
          <React.Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center text-xs font-mono text-slate-600 dark:text-slate-300">
                Loading MeetReady Field Official Pad…
              </div>
            }
          >
            <DelegatedFieldPassPage
              passCode={props.fieldOfficialPassCode}
              isDark={props.isDark}
              onToggleDark={props.onToggleDark}
              onBackToMeet={props.onBackToMeetFromFieldPass}
              onExit={props.closeFieldOfficialPass}
            />
          </React.Suspense>
        </WorkspaceErrorBoundary>
      </IconContext.Provider>
    );
  }

  if (props.delegatedPassCode) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <WorkspaceErrorBoundary
          resetKey={`delegated-pass-${props.delegatedPassCode}`}
          fallbackTitle="Pocket Timing Pad Needs Recovery"
        >
          <React.Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center text-xs font-mono">
                Loading Pocket Timing Pad…
              </div>
            }
          >
            <DelegatedTimingPadPage
              passCode={props.delegatedPassCode}
              isSampleDemoMode={props.isSampleDemoMode}
              onExit={() => props.closeDelegatedPass()}
            />
          </React.Suspense>
        </WorkspaceErrorBoundary>
      </IconContext.Provider>
    );
  }

  if (props.isFanRoute) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <WorkspaceErrorBoundary fallbackTitle="MeetReady Fan Stopwatch">
          <React.Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center text-xs font-mono">
                Loading Fan Stopwatch…
              </div>
            }
          >
            <FanMeetStopwatchPage
              isDark={props.isDark}
              onToggleDark={props.onToggleDark}
              onBackToSignIn={props.closeFanView}
            />
          </React.Suspense>
        </WorkspaceErrorBoundary>
      </IconContext.Provider>
    );
  }

  if (props.isBrandRoute) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <React.Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center text-xs font-mono text-white">
              Loading MeetReady Brand Studio…
            </div>
          }
        >
          <BrandGuidePage
            isDark={props.isDark}
            onToggleDark={props.onToggleDark}
            hasActiveWorkspace={props.hasWorkspace}
            onExitBrand={() => props.closeBrand(props.hasWorkspace ? props.activeTab : undefined)}
          />
        </React.Suspense>
      </IconContext.Provider>
    );
  }

  if (props.isMerchRoute) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <React.Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center text-xs font-mono">
              Loading MeetReady Merch…
            </div>
          }
        >
          <MerchStorePage
            isDark={props.isDark}
            onToggleDark={props.onToggleDark}
            hasActiveWorkspace={props.hasWorkspace}
            onExitMerch={() => props.closeMerch(props.hasWorkspace ? props.activeTab : undefined)}
          />
        </React.Suspense>
      </IconContext.Provider>
    );
  }

  if (props.isShareRoute) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <React.Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center text-xs font-mono">
              Loading MeetReady Share…
            </div>
          }
        >
          <ShareWorkoutPage
            sharedWorkout={props.sharedWorkout}
            isDark={props.isDark}
            onToggleDark={props.onToggleDark}
            hasActiveWorkspace={props.hasWorkspace}
            initialFtpWatts={props.athleteProfile.ftp}
            initialThresholdPaceSecsPerKm={props.athleteProfile.thresholdPaceSecsPerKm}
            initialUnit={props.distanceUnit}
            onImportToWorkspace={async (p, f, pace, u) => {
              const { sharedWorkoutToPlannedEventInput } = await import(
                '../utils/shareWorkoutEngine'
              );
              await props.onImportSharedPlannedEvent(
                sharedWorkoutToPlannedEventInput(p, {
                  ftpWatts: f,
                  thresholdPaceSecsPerKm: pace,
                  unit: u,
                })
              );
              props.closeShareWorkout();
              props.setActiveTab('calendar');
            }}
            onExitToSignIn={props.closeShareWorkout}
            onExitToWorkspace={props.closeShareWorkout}
          />
        </React.Suspense>
      </IconContext.Provider>
    );
  }

  if (props.showAuthGate) {
    return (
      <IconContext.Provider value={{ weight: 'duotone' }}>
        <WorkspaceErrorBoundary fallbackTitle="MeetReady Sign In">
          <React.Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center text-xs font-mono text-white">
                Loading MeetReady…
              </div>
            }
          >
            <StravaAuthGate
              status={props.connectionStatus}
              currentUser={props.currentUser}
              onAuthenticatedUser={props.onAuthenticatedUser}
              onLaunchStravaOAuth={props.onLaunchStravaOAuth}
              onSaveStravaCredentials={props.onSaveStravaCredentials}
              onSaveStravaDirectToken={props.onSaveStravaDirectToken}
              onExchangeStravaCode={props.onExchangeStravaCode}
              onConnectIntervals={props.onConnectIntervals}
              onLaunchIntervalsOAuth={props.onLaunchIntervalsOAuth}
              onLaunchGarminOAuth={props.onLaunchGarminOAuth}
              onLaunchCorosOAuth={props.onLaunchCorosOAuth}
              onLaunchWahooOAuth={props.onLaunchWahooOAuth}
              onLaunchPolarOAuth={props.onLaunchPolarOAuth}
              onSyncNow={props.onSyncNow}
              onCompleteCalibrationEntry={props.onCompleteCalibrationEntry}
              onDisconnectCredentials={props.onDisconnectCredentials}
              isSyncing={props.isSyncing}
              errorMessage={props.syncError}
              isDark={props.isDark}
              onToggleDark={props.onToggleDark}
              onEnterSampleDemo={props.onEnterSampleDemo}
              onOpenFanView={props.onOpenFanView}
              onImportBatchActivities={props.onImportBatchActivities}
              existingActivities={props.existingActivities}
              distanceUnit={props.distanceUnit}
              onOpenBrandStudio={props.onOpenBrandStudio}
              onBypassToLocalSession={props.onBypassToLocalSession}
            />
          </React.Suspense>
        </WorkspaceErrorBoundary>
      </IconContext.Provider>
    );
  }

  return null;
};
