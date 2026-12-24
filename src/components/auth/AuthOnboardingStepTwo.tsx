import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldCheck,
  Users,
} from '../icons/PhosphorIcons';
import type {
  CoachDataSharingTier,
  ConnectionStatus,
  DistanceUnit,
  StravaSyncWindow,
  TeamInvitePreviewPayload,
  TeamSummaryWithRole,
  ThreshUser,
} from '../../types';
import type { calibrateThresholdsFromSeedMark } from '../../physiology/teamOnboardingEngine';
import { SyncScopeTimelineBar } from '../charts/MicroGraphics';
import type { FirstRunCalibrationPayload } from '../StravaAuthGate';
import { SEED_EVENT_PILLS, StravaChevronMark } from './authGateShared';
import { OnboardingAthleticNetCard } from './OnboardingAthleticNetCard';

export interface AuthOnboardingStepTwoProps {
  formId: string;
  status: ConnectionStatus;
  localUser: ThreshUser | null;
  activeBrand?: NonNullable<TeamInvitePreviewPayload['brand']> | null;
  autoMatchedTeams?: TeamSummaryWithRole[];
  onEnterAutoMatchedTeam?: (team: TeamSummaryWithRole) => Promise<void>;
  onboardingRole: 'ATHLETE' | 'COACH';
  selectOnboardingRole: (nextRole: 'ATHLETE' | 'COACH') => void;
  setStep: React.Dispatch<React.SetStateAction<1 | 2 | 3>>;
  syncWindow: StravaSyncWindow;
  setSyncWindow: React.Dispatch<React.SetStateAction<StravaSyncWindow>>;
  importProfileAndGear: boolean;
  setImportProfileAndGear: React.Dispatch<React.SetStateAction<boolean>>;
  athleteName: string;
  setAthleteName: React.Dispatch<React.SetStateAction<string>>;
  teamJoinRole?: 'ATHLETE' | 'PARENT_FOLLOWER';
  setTeamJoinRole?: React.Dispatch<React.SetStateAction<'ATHLETE' | 'PARENT_FOLLOWER'>>;
  parentStudentNames?: string[];
  setParentStudentNames?: React.Dispatch<React.SetStateAction<string[]>>;
  joinGradYear?: string;
  setJoinGradYear?: React.Dispatch<React.SetStateAction<string>>;
  joinEventGroup?: string;
  setJoinEventGroup?: React.Dispatch<React.SetStateAction<string>>;
  birthYear: string;
  setBirthYear: React.Dispatch<React.SetStateAction<string>>;
  birthMonth: string;
  setBirthMonth: React.Dispatch<React.SetStateAction<string>>;
  parentGuardianEmail: string;
  setParentGuardianEmail: React.Dispatch<React.SetStateAction<string>>;
  deferParentEmail: boolean;
  onToggleDeferParentEmail: (val: boolean) => void;
  primarySport: 'Cycling' | 'Running' | 'Swimming' | 'Triathlon' | 'Hybrid';
  setPrimarySport: React.Dispatch<
    React.SetStateAction<'Cycling' | 'Running' | 'Swimming' | 'Triathlon' | 'Hybrid'>
  >;
  distanceUnit: DistanceUnit;
  setDistanceUnit: React.Dispatch<React.SetStateAction<DistanceUnit>>;
  setHasEditedUnits: React.Dispatch<React.SetStateAction<boolean>>;
  selectedSeedEventId: string;
  setSelectedSeedEventId: React.Dispatch<React.SetStateAction<string>>;
  rawSeedValue: string;
  setRawSeedValue: React.Dispatch<React.SetStateAction<string>>;
  safeSportHideWeight: boolean;
  setSafeSportHideWeight: React.Dispatch<React.SetStateAction<boolean>>;
  sharingTier: CoachDataSharingTier;
  setSharingTier: React.Dispatch<React.SetStateAction<CoachDataSharingTier>>;
  isSavingStep2: boolean;
  showTeamCodeDrawer: boolean;
  setShowTeamCodeDrawer: React.Dispatch<React.SetStateAction<boolean>>;
  joinCodeInput: string;
  setJoinCodeInput: React.Dispatch<React.SetStateAction<string>>;
  setJoinSlug: React.Dispatch<React.SetStateAction<string | undefined>>;
  inviteToken: string;
  setInviteToken: React.Dispatch<React.SetStateAction<string>>;
  isLoadingPreview: boolean;
  currentYear: number;
  isUnder13: boolean;
  isMinorAthlete: boolean;
  lacksActivityScope: boolean;
  selectedSeedPill: (typeof SEED_EVENT_PILLS)[number];
  composedSeedMark: string;
  liveSeedCalibration: ReturnType<typeof calibrateThresholdsFromSeedMark>;
  lookupTeamPreview: (
    codeOrSlug: string,
    token?: string,
    explicitSlug?: string,
    overrideEmail?: string
  ) => Promise<void>;
  handleStravaLaunchClick: (
    oauthMode?: 'cloud' | 'localhost',
    forcePrompt?: boolean
  ) => Promise<void>;
  handleSwitchStravaAccount: () => Promise<void>;
  handleConfirmStep2: () => Promise<void>;
  handleFinalizeOnboarding: (
    entryTarget?: FirstRunCalibrationPayload['entryTarget']
  ) => Promise<void>;
  busy: boolean;
}

export const AuthOnboardingStepTwo: React.FC<AuthOnboardingStepTwoProps> = ({
  formId,
  status,
  localUser,
  activeBrand,
  autoMatchedTeams = [],
  onEnterAutoMatchedTeam,
  onboardingRole,
  selectOnboardingRole,
  setStep,
  syncWindow,
  setSyncWindow,
  importProfileAndGear,
  setImportProfileAndGear,
  athleteName,
  setAthleteName,
  teamJoinRole = 'ATHLETE',
  setTeamJoinRole,
  parentStudentNames = [''],
  setParentStudentNames,
  joinGradYear = '',
  setJoinGradYear,
  joinEventGroup = '',
  setJoinEventGroup,
  birthYear,
  setBirthYear,
  birthMonth,
  setBirthMonth,
  parentGuardianEmail,
  setParentGuardianEmail,
  deferParentEmail,
  onToggleDeferParentEmail,
  primarySport,
  setPrimarySport,
  distanceUnit,
  setDistanceUnit,
  setHasEditedUnits,
  selectedSeedEventId,
  setSelectedSeedEventId,
  rawSeedValue,
  setRawSeedValue,
  safeSportHideWeight,
  setSafeSportHideWeight,
  sharingTier,
  setSharingTier,
  isSavingStep2,
  showTeamCodeDrawer,
  setShowTeamCodeDrawer,
  joinCodeInput,
  setJoinCodeInput,
  setJoinSlug,
  inviteToken,
  setInviteToken,
  isLoadingPreview,
  currentYear,
  isUnder13,
  isMinorAthlete,
  lacksActivityScope,
  selectedSeedPill,
  composedSeedMark,
  liveSeedCalibration,
  lookupTeamPreview,
  handleStravaLaunchClick,
  handleSwitchStravaAccount,
  handleConfirmStep2,
  handleFinalizeOnboarding,
  busy,
}) => {
  const isSchoolTeamJoin = Boolean(
    activeBrand &&
      ['HIGH_SCHOOL', 'COLLEGIATE', 'MIDDLE_SCHOOL'].includes(activeBrand.orgType)
  );
  const isParentTeamJoin = Boolean(activeBrand && teamJoinRole === 'PARENT_FOLLOWER');
  const isWalkOnParent = Boolean(!activeBrand && teamJoinRole === 'PARENT_FOLLOWER');
  const isXcOnlyBrand = activeBrand?.programDiscipline === 'CROSS_COUNTRY';

  const stravaSyncSection = !status.stravaConnected ? (
    <div className="bg-[var(--mr-wb-inset)] rounded-2xl p-4 sm:p-5 space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <StravaChevronMark className="w-4 h-4 text-[#FC4C02]" />
            <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
              Link Strava Workouts (Optional)
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-2xs font-mono uppercase bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark">
              Optional
            </span>
          </div>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
            Automatically pull your workouts, GPS routes, and gear mileage into MeetReady.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleStravaLaunchClick('cloud', false)}
            disabled={busy}
            className="ap-btn-strava min-h-[48px] px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <StravaChevronMark className="w-3.5 h-3.5" />
            <span>Connect with Strava</span>
          </button>
        </div>
      </div>
      <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
        Not using Strava? No problem. You can link Garmin Connect, Wahoo, Polar, or Intervals.icu anytime from Data Sources.
      </p>
    </div>
  ) : (
    <>
      {lacksActivityScope && (
        <div className="ap-status-caution rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5 flex-1 min-w-[220px]">
            <div className="font-bold">Activity permission was unchecked on Strava</div>
            <div className="opacity-90">
              MeetReady is set to Identity Only. Re-authorize with activity read access if you want automatic workout sync.
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleStravaLaunchClick('cloud', true)}
            className="ap-btn-strava !min-h-[44px] sm:!min-h-[36px] px-3.5 py-1.5 rounded-full font-bold text-xs cursor-pointer shrink-0"
          >
            Re-Authorize Activities
          </button>
        </div>
      )}

      <div className="space-y-2">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-ap-ink dark:text-ap-chalk">
          Choose What Syncs From Strava
        </h1>
        <SyncScopeTimelineBar days={syncWindow === 'all' || syncWindow === '180d' ? 365 : 90} />
      </div>

      {/* 1. Sync Window Radio Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {(
          [
            {
              id: '90d' as const,
              title: 'Last 90 Days',
              badge: 'Recommended · Fast',
              desc: 'Loads your 42-day Fitness (CTL), Fatigue (ATL), and recent PRs in ~2 seconds.',
              disabled: lacksActivityScope,
            },
            {
              id: '180d' as const,
              title: 'Last 6 Months',
              badge: 'Season Block',
              desc: 'Includes your full prior training block, base mileage, and threshold trends.',
              disabled: lacksActivityScope,
            },
            {
              id: 'all' as const,
              title: 'Complete Strava Archive',
              badge: 'All-Time',
              desc: 'Paginates your multi-year run & ride history in the background.',
              disabled: lacksActivityScope,
            },
            {
              id: 'none' as const,
              title: 'Identity Only (No Sync Yet)',
              badge: 'Zero Import',
              desc: 'Use Strava strictly for sign-in; enable sync or upload .FIT files anytime later.',
              disabled: false,
            },
          ] as const
        ).map((opt) => {
          const selected = syncWindow === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={opt.disabled}
              aria-pressed={selected}
              onClick={() => setSyncWindow(opt.id)}
              className={`text-left rounded-xl p-3.5 transition-all ${
                opt.disabled
                  ? 'opacity-45 cursor-not-allowed bg-[var(--mr-wb-inset)]/60'
                  : selected
                    ? 'ring-2 ring-ap-clay dark:ring-ap-volt bg-ap-clay/8 dark:bg-ap-volt/10 cursor-pointer'
                    : 'bg-[var(--mr-wb-inset)] hover:bg-[var(--mr-wb-surface)] cursor-pointer'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-ap-ink dark:text-ap-chalk">
                  {opt.title}
                </span>
                <span
                  className={`text-2xs font-mono px-2.5 py-0.5 rounded-full font-bold ${
                    selected
                      ? 'ap-badge-volt'
                      : 'bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark'
                  }`}
                >
                  {opt.badge}
                </span>
              </div>
              <p className="text-2xs text-ap-muted dark:text-ap-muted-dark mt-1 leading-relaxed">
                {opt.desc}
              </p>
            </button>
          );
        })}
      </div>

      <label className="flex items-center gap-2.5 text-xs text-ap-ink/85 dark:text-ap-chalk/85 cursor-pointer select-none px-1">
        <input
          type="checkbox"
          checked={importProfileAndGear}
          onChange={(e) => setImportProfileAndGear(e.target.checked)}
          className="w-4 h-4 rounded accent-[#FC4C02]"
        />
        <span>
          Import Strava athlete baseline (FTP / weight if set) &amp; shoe/bike gear mileage
        </span>
      </label>
    </>
  );

  const sportAndZonesSection = (
    <div className="bg-[var(--mr-wb-inset)] rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div
            id={`${formId}-primary-sport`}
            className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark"
          >
            Primary Focus
          </div>
          <div
            role="group"
            aria-labelledby={`${formId}-primary-sport`}
            className="mr-pill-group flex-wrap text-xs"
          >
            {(['Running', 'Cycling', 'Swimming', 'Triathlon', 'Hybrid'] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                aria-pressed={primarySport === sp}
                onClick={() => {
                  setPrimarySport(sp);
                  if (sp === 'Cycling') setSelectedSeedEventId('ftp');
                  else if (selectedSeedEventId === 'ftp' || selectedSeedEventId === '20m') {
                    setSelectedSeedEventId('5k');
                  }
                }}
                className="mr-pill-btn !min-h-[44px] sm:!min-h-[34px]"
              >
                {sp}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <div
            id={`${formId}-display-units`}
            className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark"
          >
            Display Units
          </div>
          <div
            role="group"
            aria-labelledby={`${formId}-display-units`}
            className="mr-pill-group text-xs font-mono"
          >
            {(['mi', 'km'] as const).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={distanceUnit === u}
                onClick={() => {
                  setDistanceUnit(u);
                  setHasEditedUnits(true);
                }}
                className="mr-pill-btn !min-h-[44px] sm:!min-h-[34px]"
              >
                {u === 'mi' ? 'mi / lbs' : 'km / kg'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Optional Seed Mark Calibrator — Progressive Disclosure (Auto-open for Identity Only) */}
      <details
        open={(!isSchoolTeamJoin && syncWindow === 'none') || Boolean(rawSeedValue.trim())}
        className="pt-3 border-t border-[var(--mr-wb-hairline)] group"
      >
        <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-2 py-1 select-none">
          <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5">
            <span>Optional: Seed Zones From a Recent Race Time or FTP</span>
            <ChevronDown className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark transition-transform group-open:rotate-180" />
          </span>
          <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
            {syncWindow === 'none'
              ? 'Recommended when importing 0 workouts'
              : 'Skip to auto-calibrate from Strava'}
          </span>
        </summary>

        <div className="pt-2.5 space-y-2.5">
          <label
            htmlFor={`${formId}-seed-mark`}
            className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark"
          >
            Recent Race Mark or Threshold Power
          </label>

          <div
            role="group"
            aria-label="Seed mark event type"
            className="flex flex-wrap gap-1.5"
          >
            {SEED_EVENT_PILLS.filter((p) =>
              primarySport === 'Hybrid' ? true : p.sport === primarySport
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                aria-pressed={selectedSeedEventId === pill.id}
                onClick={() => setSelectedSeedEventId(pill.id)}
                className={`${
                  selectedSeedEventId === pill.id ? 'ap-btn-primary' : 'ap-btn-secondary'
                } !min-h-[44px] sm:!min-h-[32px] !px-3 text-2xs font-mono font-semibold cursor-pointer`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <input
            id={`${formId}-seed-mark`}
            type="text"
            value={rawSeedValue}
            onChange={(e) => setRawSeedValue(e.target.value)}
            placeholder={selectedSeedPill.placeholder}
            className="w-full min-h-[44px] sm:min-h-[42px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-2 text-xs sm:text-sm font-mono text-ap-ink dark:text-ap-chalk"
          />

          {composedSeedMark.trim() && (
            <div className="rounded-xl ap-status-prime px-3 py-2 text-xs font-mono flex flex-wrap items-center justify-between gap-2">
              {selectedSeedPill.sport === 'Cycling' || /\d+\s*w\b/i.test(composedSeedMark) ? (
                <>
                  <span>Calibrated Cycling FTP: {liveSeedCalibration.cyclingFtpWatts}W</span>
                  <span>
                    Z2 Base: {Math.round(liveSeedCalibration.cyclingFtpWatts * 0.56)}–
                    {Math.round(liveSeedCalibration.cyclingFtpWatts * 0.75)}W
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {liveSeedCalibration.vdotEstimate
                      ? `VDOT ${liveSeedCalibration.vdotEstimate} · `
                      : ''}
                    LT2 {liveSeedCalibration.thresholdPaceInputDisplay}/{distanceUnit}
                  </span>
                  <span>
                    Easy {liveSeedCalibration.easyPaceInputDisplay}/{distanceUnit} · VO2{' '}
                    {liveSeedCalibration.intervalPaceInputDisplay}/{distanceUnit}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </details>
    </div>
  );

  const sharingTierControl = activeBrand ? (
    <div>
      <label
        htmlFor={`${formId}-sharing-tier`}
        className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark mb-1"
      >
        Coach Data Sharing Level
      </label>
      <select
        id={`${formId}-sharing-tier`}
        value={sharingTier}
        onChange={(e) => setSharingTier(e.target.value as CoachDataSharingTier)}
        className="w-full min-h-[44px] sm:min-h-[40px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
      >
        <option value="SUMMARY_ONLY">
          Workout Summaries &amp; Readiness (Recommended)
        </option>
        <option value="FULL_STREAMS">
          Full Coaching Splits &amp; Pace/Power Curves
        </option>
        <option value="LOAD_ONLY">
          Readiness &amp; Weekly Load Totals Only
        </option>
      </select>
    </div>
  ) : null;

  return (
    <div className="space-y-2.5 sm:space-y-3 relative z-10">
              {/* Verified Identity Badge */}
              <div className="rounded-2xl ap-status-prime px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold truncate">
                      {status.stravaConnected
                        ? `Signed in with Strava${status.stravaAthleteName ? ` · ${status.stravaAthleteName}` : ''}`
                        : `Signed in as ${localUser?.name || localUser?.email || 'Athlete'}${localUser?.email && localUser?.name ? ` (${localUser.email})` : ''}`}
                    </div>
                    <div className="text-2xs opacity-90">
                      {isParentTeamJoin
                        ? `Joining ${activeBrand?.name} as a Parent / Guardian. Enter your name and student's name below.`
                        : isSchoolTeamJoin
                          ? `Joining ${activeBrand?.name}. Confirm your name and age below (no GPS watch required).`
                          : status.stravaConnected
                            ? 'Identity verified. Choose what Strava data you want to sync to MeetReady.'
                            : 'MeetReady account active. Configure your telemetry sync and sport calibration below.'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSwitchStravaAccount()}
                  className="text-xs font-sans font-medium text-ap-ink/80 dark:text-ap-chalk/80 hover:text-ap-ink dark:hover:text-ap-chalk min-h-[44px] sm:min-h-[30px] inline-flex items-center px-2 rounded-full cursor-pointer shrink-0 transition-colors"
                >
                  Switch account
                </button>
              </div>

              {/* Zero-Code Auto-Matched Team Card (Roster or Guardian Email Match) */}
              {!activeBrand && autoMatchedTeams.length > 0 && (
                <div
                  data-testid="step2-automatch-team-card"
                  className="rounded-2xl ring-2 ring-[#B83A24]/60 dark:ring-[#E05238]/60 bg-[#B83A24]/8 dark:bg-[#B83A24]/15 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <h2 className="text-sm sm:text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                        We found your spot on {autoMatchedTeams[0].brand.name}
                      </h2>
                      <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                        Matched automatically from your verified email. No team code needed.
                      </p>
                    </div>
                    {onEnterAutoMatchedTeam && (
                      <button
                        type="button"
                        data-testid="step2-enter-automatched-team-btn"
                        disabled={busy}
                        onClick={() => void onEnterAutoMatchedTeam(autoMatchedTeams[0])}
                        className="ap-btn-primary !min-h-[44px] !px-4 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>
                          Enter {autoMatchedTeams[0].brand.shortName || autoMatchedTeams[0].brand.name}
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Optional Walk-On Team Code Card (Expanded by default for walk-on Parents without QR link) */}
              {!activeBrand && autoMatchedTeams.length === 0 && onboardingRole !== 'COACH' && !isMinorAthlete && (
                <div
                  data-testid="step2-team-choice-card"
                  className="bg-[var(--mr-wb-inset)] rounded-2xl p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <h2 className="text-xs sm:text-sm font-bold text-ap-ink dark:text-ap-chalk">
                        {isWalkOnParent
                          ? 'Enter Your School or Club Team Code'
                          : 'Joining a school or club team?'}
                      </h2>
                      <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                        {isWalkOnParent
                          ? 'Ask your coach for the 6-character Team Join Code (e.g. WGXC-26) to connect to meet schedules, bus times, weather alerts, and parent-copied updates — no student DOB or watch required.'
                          : 'Invited athletes and parents match automatically by email or coach QR link. Have a walk-on team code? Enter it here, or continue solo below.'}
                      </p>
                    </div>
                    {!isWalkOnParent && (
                      <button
                        type="button"
                        data-testid="step2-toggle-team-code-btn"
                        onClick={() => setShowTeamCodeDrawer((prev) => !prev)}
                        aria-expanded={showTeamCodeDrawer}
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>{showTeamCodeDrawer ? 'Hide team code' : 'Enter team code'}</span>
                      </button>
                    )}
                  </div>

                  {(showTeamCodeDrawer || isWalkOnParent) && (
                    <div
                      data-testid="step2-inline-teamcode-box"
                      className="flex flex-col sm:flex-row gap-2 pt-1"
                    >
                      <input
                        type="text"
                        value={joinCodeInput}
                        aria-label="Enter 6-character Team Join Code"
                        onChange={(e) => {
                          setJoinCodeInput(e.target.value.toUpperCase());
                          setJoinSlug(undefined);
                          setInviteToken('');
                        }}
                        placeholder="e.g. WGXC-26"
                        className="flex-1 min-h-[44px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-2 text-xs font-mono font-bold uppercase tracking-wider text-ap-ink dark:text-ap-chalk"
                      />
                      <button
                        type="button"
                        disabled={isLoadingPreview || !joinCodeInput.trim()}
                        onClick={() => void lookupTeamPreview(joinCodeInput, inviteToken)}
                        className="ap-btn-primary !min-h-[44px] !px-4 text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        {isLoadingPreview ? 'Checking…' : 'Apply Code'}
                      </button>
                    </div>
                  )}

                  {isWalkOnParent && setTeamJoinRole && (
                    <div className="pt-1">
                      <button
                        type="button"
                        data-testid="step2-parent-switch-athlete-btn"
                        onClick={() => setTeamJoinRole('ATHLETE')}
                        className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px] !px-2.5 text-2xs cursor-pointer"
                      >
                        Continue as an individual athlete instead
                      </button>
                    </div>
                  )}
                </div>
              )}

              {onboardingRole === 'COACH' && !activeBrand && (
                <div
                  data-testid="coach-quickstart-card"
                  className="bg-[var(--mr-wb-inset)] rounded-2xl p-4 sm:p-5 space-y-3.5"
                >
                  <div className="space-y-1">
                    <h2 className="text-base sm:text-lg font-bold text-ap-ink dark:text-ap-chalk">
                      Coach Workspace Quick-Start
                    </h2>
                    <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                      Skip personal wearable calibration and go straight to creating your team, importing a CSV roster, or timing track workouts.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      aria-label="Coach Name"
                      value={athleteName}
                      onChange={(e) => setAthleteName(e.target.value)}
                      placeholder="Coach Name (e.g. Coach Vega)"
                      className="flex-1 min-h-[44px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-2 text-xs text-ap-ink dark:text-ap-chalk"
                    />
                    <button
                      type="button"
                      data-testid="enter-coach-mode-btn"
                      disabled={busy}
                      onClick={() => void handleFinalizeOnboarding('COACH_MODE')}
                      className="ap-btn-primary !min-h-[44px] !px-4 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Enter Coach Workspace</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectOnboardingRole('ATHLETE')}
                    className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px] !px-2.5 text-2xs cursor-pointer"
                  >
                    Switch to personal Athlete setup instead
                  </button>
                </div>
              )}

              {(onboardingRole !== 'COACH' || Boolean(activeBrand)) && (
                <>
                  {activeBrand && setTeamJoinRole && (
                    <div
                      data-testid="step2-team-join-role-switcher"
                      className="rounded-2xl bg-[var(--mr-wb-inset)] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                          Joining {activeBrand.name} as:
                        </span>
                        <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                          {activeBrand.joinCode}
                        </span>
                      </div>
                      <div
                        role="group"
                        aria-label="Team join role"
                        className="mr-pill-group grid grid-cols-2 w-full text-xs font-bold"
                      >
                        <button
                          type="button"
                          data-testid="step2-join-role-athlete"
                          aria-pressed={teamJoinRole === 'ATHLETE'}
                          onClick={() => setTeamJoinRole('ATHLETE')}
                          className="mr-pill-btn !min-h-[44px] sm:!min-h-[36px] justify-center"
                        >
                          I&apos;m a Student-Athlete
                        </button>
                        <button
                          type="button"
                          data-testid="step2-join-role-parent"
                          aria-pressed={teamJoinRole === 'PARENT_FOLLOWER'}
                          onClick={() => setTeamJoinRole('PARENT_FOLLOWER')}
                          className="mr-pill-btn !min-h-[44px] sm:!min-h-[36px] justify-center"
                        >
                          I&apos;m a Parent / Guardian
                        </button>
                      </div>
                    </div>
                  )}

                  {isWalkOnParent ? null : isParentTeamJoin ? (
                    <div
                      data-testid="step2-parent-join-card"
                      className="bg-[var(--mr-wb-inset)] rounded-2xl p-4 sm:p-5 space-y-3.5"
                    >
                      <div className="space-y-0.5">
                        <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                          Parent &amp; Family Hub Setup
                        </h2>
                        <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                          Get meet schedules, bus times, weather alerts, and Live Fan Stopwatch access immediately — no student DOB or watch required.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor={`${formId}-parent-display-name`}
                            className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark mb-1"
                          >
                            Your Name (Parent / Guardian)
                          </label>
                          <input
                            id={`${formId}-parent-display-name`}
                            type="text"
                            value={athleteName}
                            onChange={(e) => setAthleteName(e.target.value)}
                            placeholder="e.g. Sarah Chen"
                            className="w-full min-h-[44px] sm:min-h-10 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1.5 text-xs text-ap-ink dark:text-ap-chalk"
                          />
                        </div>
                        <div className="space-y-2">
                          <label
                            htmlFor={`${formId}-parent-student-name`}
                            className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark"
                          >
                            {parentStudentNames.length > 1
                              ? "Your Student-Athletes' Names"
                              : "Your Student-Athlete's Name"}
                          </label>
                          {parentStudentNames.map((nameVal, idx) => (
                            <div key={idx} className="flex items-center gap-1.5">
                              <input
                                id={idx === 0 ? `${formId}-parent-student-name` : `${formId}-parent-student-name-${idx}`}
                                data-testid={idx === 0 ? 'step2-parent-student-name' : `step2-parent-student-name-${idx}`}
                                type="text"
                                value={nameVal}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setParentStudentNames?.((prev) =>
                                    prev.map((item, i) => (i === idx ? nextVal : item))
                                  );
                                }}
                                placeholder={idx === 0 ? 'e.g. Maya Chen' : `Sibling ${idx + 1} name`}
                                className="w-full min-h-[44px] sm:min-h-10 rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1.5 text-xs text-ap-ink dark:text-ap-chalk"
                              />
                              {idx > 0 && (
                                <button
                                  type="button"
                                  aria-label={`Remove sibling ${idx + 1}`}
                                  onClick={() =>
                                    setParentStudentNames?.((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="mr-action-quiet !min-h-[44px] sm:!min-h-[34px] !px-2.5 text-2xs font-semibold hover:!text-rose-600 cursor-pointer shrink-0"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          ))}
                          {parentStudentNames.length < 5 && (
                            <button
                              type="button"
                              data-testid="step2-add-sibling-btn"
                              onClick={() =>
                                setParentStudentNames?.((prev) =>
                                  prev.length < 5 ? [...prev, ''] : prev
                                )
                              }
                              className="mr-action-quiet !min-h-[44px] sm:!min-h-[30px] !px-2.5 text-2xs font-bold ap-text-brand cursor-pointer"
                            >
                              + Add another student (siblings)
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="rounded-xl bg-[var(--mr-wb-surface)] p-3 flex items-start gap-2 text-2xs text-ap-muted dark:text-ap-muted-dark">
                        <ShieldCheck className="w-4 h-4 ap-text-brand shrink-0 mt-0.5" />
                        <span>
                          <strong>Family Privacy:</strong> If your sign-in email already matches the parent email on your student&apos;s profile, you&apos;ll link automatically. Otherwise, your coach can confirm the link in 1 click to unlock {isXcOnlyBrand ? 'race sheets' : 'heat sheets'} and parent-copied notes.
                        </span>
                      </div>
                    </div>
                  ) : (
                  <>
                  {!isSchoolTeamJoin && stravaSyncSection}

              {/* Athlete Profile & Youth Protection */}
              <div className="bg-[var(--mr-wb-inset)] rounded-2xl px-3 py-2.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs sm:text-sm font-bold text-ap-ink dark:text-ap-chalk">
                    Athlete Profile &amp; Eligibility
                  </h2>
                  {isMinorAthlete && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-2xs font-sans font-semibold ap-status-prime">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Parent Copy Protected</span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor={`${formId}-profile-name`}
                      className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark mb-1"
                    >
                      Athlete Display Name
                    </label>
                    <input
                      id={`${formId}-profile-name`}
                      type="text"
                      value={athleteName}
                      onChange={(e) => setAthleteName(e.target.value)}
                      placeholder="e.g. Maya Lin"
                      className="w-full min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1 text-xs text-ap-ink dark:text-ap-chalk"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`${formId}-birth-year`}
                      className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark mb-1"
                    >
                      Birth Month &amp; Year <span className="font-normal opacity-80">(Age verification)</span>
                    </label>
                    <div className="flex gap-2">
                      <select
                        aria-label="Birth month (optional)"
                        value={birthMonth}
                        onChange={(e) => setBirthMonth(e.target.value)}
                        className="w-28 min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 py-1 text-xs text-ap-ink dark:text-ap-chalk"
                      >
                        <option value="">Month</option>
                        <option value="01">Jan</option>
                        <option value="02">Feb</option>
                        <option value="03">Mar</option>
                        <option value="04">Apr</option>
                        <option value="05">May</option>
                        <option value="06">Jun</option>
                        <option value="07">Jul</option>
                        <option value="08">Aug</option>
                        <option value="09">Sep</option>
                        <option value="10">Oct</option>
                        <option value="11">Nov</option>
                        <option value="12">Dec</option>
                      </select>
                      <input
                        id={`${formId}-birth-year`}
                        type="number"
                        min={1920}
                        max={currentYear}
                        value={birthYear}
                        onChange={(e) => setBirthYear(e.target.value)}
                        placeholder={`e.g. ${currentYear - 17}`}
                        className="flex-1 min-w-0 min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1 text-xs font-mono text-ap-ink dark:text-ap-chalk"
                      />
                    </div>
                    {birthYear && !birthMonth && (
                      <p className="mt-1 text-2xs text-ap-muted dark:text-ap-muted-dark">
                        Year-only age verification defaults conservatively to December ({birthYear}-12) for COPPA &amp; U18 safety.
                      </p>
                    )}
                  </div>
                </div>

                {isSchoolTeamJoin && setJoinGradYear && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor={`${formId}-grad-year`}
                        className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark mb-1"
                      >
                        Class Year <span className="font-normal opacity-75">(optional)</span>
                      </label>
                      <select
                        id={`${formId}-grad-year`}
                        data-testid="step2-athlete-grad-year"
                        value={joinGradYear}
                        onChange={(e) => setJoinGradYear(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1 text-xs text-ap-ink dark:text-ap-chalk"
                      >
                        <option value="">Select grad year…</option>
                        {[0, 1, 2, 3, 4].map((offset) => {
                          const yr = currentYear + offset;
                          return (
                            <option key={yr} value={String(yr)}>
                              Class of {yr}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    {!isXcOnlyBrand && setJoinEventGroup && (
                      <div>
                        <label
                          htmlFor={`${formId}-event-group`}
                          className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark mb-1"
                        >
                          Primary Event Group <span className="font-normal opacity-75">(optional)</span>
                        </label>
                        <select
                          id={`${formId}-event-group`}
                          data-testid="step2-athlete-event-group"
                          value={joinEventGroup}
                          onChange={(e) => setJoinEventGroup(e.target.value)}
                          className="w-full min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1 text-xs text-ap-ink dark:text-ap-chalk"
                        >
                          <option value="">Not sure yet</option>
                          <option value="SPRINTS">Sprints</option>
                          <option value="HURDLES">Hurdles</option>
                          <option value="MID_DISTANCE">Mid-Distance (400/800)</option>
                          <option value="DISTANCE">Distance / XC</option>
                          <option value="JUMPS">Jumps</option>
                          <option value="POLE_VAULT">Pole Vault</option>
                          <option value="THROWS">Throws</option>
                          <option value="MULTI">Multi-Events</option>
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {/* Under-13 COPPA Hard Block */}
                {isUnder13 && (
                  <div
                    data-testid="join-coppa-u13-notice"
                    className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 space-y-1.5 text-xs"
                  >
                    <div className="font-bold flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>13+ Minimum Age Required (COPPA)</span>
                    </div>
                    <p className="text-ap-muted dark:text-ap-muted-dark text-2xs leading-relaxed">
                      MeetReady self-serve accounts require athletes to be 13 or older (COPPA). Coaches can still time under-13 athletes watchlessly using Trackside Stopwatch without an athlete login.
                    </p>
                  </div>
                )}

                {/* Minor Youth Protection Gate: If under 18 and not yet attached to a team */}
                {!isUnder13 && isMinorAthlete && !activeBrand && (
                  <div className="ap-status-caution rounded-xl p-3.5 space-y-2.5 text-xs">
                    <div className="font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>Youth Team Requirement</span>
                    </div>
                    <p className="text-ap-ink/85 dark:text-ap-chalk/85 text-2xs leading-relaxed">
                      Athletes aged 13–17 join through an approved school or club team with parent/guardian permission. Accounts under 13 are blocked under COPPA.
                    </p>
                    {!showTeamCodeDrawer ? (
                      <div className="pt-1">
                        <button
                          type="button"
                          data-testid="youth-open-join-code-btn"
                          onClick={() => setShowTeamCodeDrawer(true)}
                          className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] !px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Enter Coach / Team Join Code</span>
                        </button>
                      </div>
                    ) : (
                      <div
                        data-testid="youth-inline-join-code-box"
                        className="flex flex-col sm:flex-row gap-2 pt-1"
                      >
                        <input
                          type="text"
                          value={joinCodeInput}
                          aria-label="Enter 6-character Team Join Code"
                          onChange={(e) => {
                            setJoinCodeInput(e.target.value.toUpperCase());
                            setJoinSlug(undefined);
                            setInviteToken('');
                          }}
                          placeholder="Enter 6-char Team Code (e.g. PAXC-26)"
                          className="flex-1 min-h-[44px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-2 text-xs font-mono font-bold uppercase tracking-wider text-ap-ink dark:text-ap-chalk"
                        />
                        <button
                          type="button"
                          disabled={isLoadingPreview || !joinCodeInput.trim()}
                          onClick={() => void lookupTeamPreview(joinCodeInput, inviteToken)}
                          className="ap-btn-secondary !min-h-[44px] !px-3.5 text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          {isLoadingPreview ? 'Checking…' : 'Apply Code'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Parent / Guardian Email Requirement for Minor Athletes (13-17) */}
                {!isUnder13 && isMinorAthlete && (
                  <div className="space-y-1 pt-1.5 border-t border-[var(--mr-wb-hairline)]">
                    <label
                      htmlFor={`${formId}-parent-email`}
                      className="block text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark"
                    >
                      Parent or Guardian Email{' '}
                      <span className="text-amber-700 dark:text-amber-400 font-bold">
                        *For Athletes Under 18
                      </span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                      <input
                        id={`${formId}-parent-email`}
                        type="email"
                        disabled={deferParentEmail}
                        value={parentGuardianEmail}
                        onChange={(e) => setParentGuardianEmail(e.target.value)}
                        placeholder="parent.guardian@example.com"
                        className="w-full min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 py-1 text-xs text-ap-ink dark:text-ap-chalk disabled:opacity-50"
                      />
                      <label className="flex items-center gap-2 text-xs text-ap-ink/85 dark:text-ap-chalk/85 cursor-pointer select-none min-h-[44px] sm:min-h-[30px]">
                        <input
                          type="checkbox"
                          data-testid="step2-defer-parent-email-checkbox"
                          checked={deferParentEmail}
                          onChange={(e) => onToggleDeferParentEmail(e.target.checked)}
                          className="w-4 h-4 rounded accent-[#B83A24] dark:accent-[#D8FF2A] shrink-0"
                        />
                        <span className="leading-tight">
                          Add parent&apos;s email later
                        </span>
                      </label>
                    </div>
                    <p className="text-2xs text-ap-muted dark:text-ap-muted-dark leading-snug">
                      {deferParentEmail
                        ? 'Weight stays hidden and detailed data stays paused until a parent or guardian approves via your coach link.'
                        : 'We will email your parent or guardian with clear privacy details and a 1-click approval link.'}
                    </p>
                  </div>
                )}
              </div>

              {/* 2. Optional Race Import & Watch Settings (side-by-side when collapsed on desktop for above-fold Join CTA) */}
              {(!isUnder13 || isSchoolTeamJoin) && (
                <div className={isSchoolTeamJoin && !isUnder13 ? 'grid grid-cols-1 md:grid-cols-2 gap-2 items-start' : 'space-y-2'}>
                  {!isUnder13 && (
                    <OnboardingAthleticNetCard
                      onApplyBestSeedMark={(seedEventId, timeClock) => {
                        setPrimarySport('Running');
                        setSelectedSeedEventId(seedEventId);
                        setRawSeedValue(timeClock);
                      }}
                    />
                  )}
                  {isSchoolTeamJoin && (
                    <details
                      data-testid="step2-optional-watch-accordion"
                      className="bg-[var(--mr-wb-inset)] rounded-2xl px-3 py-1.5 sm:px-3.5 sm:py-1.5 group"
                    >
                      <summary className="cursor-pointer list-none flex items-center justify-between gap-2 min-h-[44px] sm:min-h-[34px] select-none">
                        <span className="text-xs sm:text-sm font-bold text-ap-ink dark:text-ap-chalk truncate">
                          GPS watch &amp; zones <span className="font-normal text-ap-muted dark:text-ap-muted-dark">(optional)</span>
                        </span>
                        <ChevronDown className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark transition-transform group-open:rotate-180 shrink-0" />
                      </summary>
                      <div className="pt-3.5 space-y-4">
                        {!status.stravaConnected && stravaSyncSection}
                        {sportAndZonesSection}
                        {sharingTierControl && (
                          <div className="bg-[var(--mr-wb-surface)] rounded-2xl p-4">{sharingTierControl}</div>
                        )}
                      </div>
                    </details>
                  )}
                </div>
              )}

              {/* 3. Primary Sport & Units + Optional Day-1 Seed Mark (non-school athletes) */}
              {!isSchoolTeamJoin && sportAndZonesSection}

              {/* 3. Team Roster Consent & Privacy (Only when joining a team) */}
              {activeBrand && (
                <div className="bg-[var(--mr-wb-inset)] rounded-2xl px-3 py-2 space-y-1 ring-2 ring-ap-clay/45 dark:ring-ap-volt/45">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-xs sm:text-sm font-bold text-ap-ink dark:text-ap-chalk">
                        Joining {activeBrand.name} ({activeBrand.joinCode})
                      </h2>
                    </div>
                    <span className="text-2xs font-mono ap-text-brand font-bold">
                      {/^coach\b/i.test(activeBrand.coachDisplayName.trim())
                        ? activeBrand.coachDisplayName.trim()
                        : `Coach ${activeBrand.coachDisplayName.trim()}`}
                    </span>
                  </div>

                  {!isSchoolTeamJoin && sharingTierControl}

                  <label
                    className={`flex items-start gap-2.5 text-xs select-none ${
                      isMinorAthlete ? 'cursor-not-allowed opacity-90' : 'cursor-pointer'
                    } text-ap-ink/85 dark:text-ap-chalk/85`}
                  >
                    <input
                      type="checkbox"
                      checked={isMinorAthlete ? true : safeSportHideWeight}
                      disabled={isMinorAthlete}
                      onChange={(e) => !isMinorAthlete && setSafeSportHideWeight(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded accent-[#B83A24] dark:accent-[#D8FF2A]"
                    />
                    <div>
                      <span>
                        <strong>Hide Body Weight:</strong> Keep weight &amp; W/kg hidden on team views
                      </span>
                      {isMinorAthlete && (
                        <span className="block text-2xs ap-ink-emerald font-medium mt-0.5">
                          Locked ON for athletes under 18 to protect student health and safety.
                        </span>
                      )}
                    </div>
                  </label>
                </div>
              )}

              {/* If the athlete explicitly authenticated with Strava, keep Strava Sync Policy immediately visible */}
              {isSchoolTeamJoin && status.stravaConnected && stravaSyncSection}
                  </>
                  )}

              <div className="text-center text-2xs text-ap-muted dark:text-ap-muted-dark flex flex-wrap items-center justify-center gap-3">
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-ap-clay dark:hover:text-ap-volt inline-flex items-center gap-1"
                >
                  <ShieldCheck className="w-3.5 h-3.5 inline" />
                  <span>Privacy &amp; Youth Safety</span>
                </a>
                <a
                  href="/procurement"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-ap-clay dark:hover:text-ap-volt"
                >
                  School Privacy &amp; Terms
                </a>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="ap-btn-secondary text-xs cursor-pointer"
                >
                  ← Back
                </button>

                <button
                  type="button"
                  data-testid="step2-confirm-join-btn"
                  onClick={() => void handleConfirmStep2()}
                  disabled={
                    busy ||
                    isWalkOnParent ||
                    (!isParentTeamJoin &&
                      (onboardingRole !== 'COACH' && !birthYear.trim()) ||
                      (!isParentTeamJoin &&
                        (isUnder13 ||
                          (Boolean(activeBrand) &&
                            isMinorAthlete &&
                            !deferParentEmail &&
                            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentGuardianEmail.trim())))))
                  }
                  className="ap-btn-primary text-sm px-6 cursor-pointer disabled:opacity-50"
                >
                  {isSavingStep2 ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                  <span>
                    {activeBrand
                      ? isParentTeamJoin
                        ? `Join ${activeBrand.shortName} as Parent`
                        : `Join ${activeBrand.shortName} & Continue`
                      : status.stravaConnected
                        ? 'Confirm Strava Sync & Continue'
                        : 'Confirm & Continue'}
                  </span>
                </button>
              </div>
                </>
              )}
            </div>
  );
};
