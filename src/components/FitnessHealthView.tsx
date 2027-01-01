import React, { Suspense, useEffect, useId, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
} from "./icons/PhosphorIcons";
import {
  AthleteGearItem,
  AthleteProfile,
  ConnectedAthleteRecord,
  CrossTrainingModality,
  DelegatedTimingSessionRecord,
  DistanceUnit,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  SportCategory,
  StudentAthleteCheckIn,
  TeamSummaryWithRole,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import {
  AcwrThreeChannelBullets,
  SpikeBudgetSegmentedMeter,
} from './charts/MicroGraphics';
import { ReadinessMorphingCard } from './ReadinessMorphingCard';
import { CircadianFirstTouchHero } from './CircadianFirstTouchHero';
import {
  AthleteSessionCheckInCard,
  type WatchlessCompletionInput,
} from './AthleteSessionCheckInCard';
import { PracticeAttendanceCheckInCard } from './today/PracticeAttendanceCheckInCard';
import {
  AthleteTeamStatusAndNotesCard,
  isDelegatedTimingAssignmentActive,
} from './today/AthleteTeamStatusAndNotesCard';
import { FitnessCheckInAndCrossTrainingDrawer } from './fitness/FitnessCheckInAndCrossTrainingDrawer';
import { resolveAthleteAgeTier } from '../physiology/ageAndComplianceEngine';
import type { SafetySwapEventInput } from '../physiology/sessionCheckInAndDigestEngine';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const FamilyMeetHubCard = lazyWithRetry(
  () =>
    import('./today/FamilyMeetHubCard').then((m) => ({
      default: m.FamilyMeetHubCard,
    })),
  { chunkKey: 'FamilyMeetHubCard', restoreTab: 'fitness' }
);

import {
  computeCrossTrainingEquivalence,
  computeDualSportPmcSeries,
  evaluateOrthopedicInterference,
  evaluatePlannedVsCompletedCompliance,
  evaluateStudentAthleteGuardrail,
  generateWeeklyTrainingGitDiff,
} from '../physiology';
import { evaluateSafeSportPatternWatch } from '../physiology/safeSportPatternWatchEngine';
import { getLocalDateIso } from '../physiology/trainingProductivityEngine';
import { shiftIsoDate } from '../physiology/stravaLoadCalibration';
import {
  formatMorphRunLabel,
  formatOrthoChannelLabel,
} from '../utils/plainLanguage';
import { resolveWorkspaceSportAndRoleScope } from '../utils/workspaceScope';

interface FitnessHealthViewProps {
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents: PlannedWorkoutEvent[];
  activities?: UnifiedActivity[];
  athleteProfile?: AthleteProfile;
  gearItems?: AthleteGearItem[];
  activeTeam?: TeamSummaryWithRole | null;
  myTeams?: TeamSummaryWithRole[];
  isSampleDemoMode?: boolean;
  onTeamsUpdated?: (teams: TeamSummaryWithRole[], activeId?: string) => void;
  distanceUnit?: DistanceUnit;
  plainLanguageMode?: boolean;
  onTogglePlainLanguage?: () => void;
  selfName?: string;
  selfProfile?: AthleteProfile;
  selfWellnessDays?: UnifiedWellnessDay[];
  connectedAthletes?: ConnectedAthleteRecord[];
  onOpenRosterModal?: () => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onSyncMorphedToCalendar?: (eventInput: {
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
  onOpenAthleteProfileModal?: () => void;
  onOpenDataSources?: () => void;
  onOpenCoachWithPrompt: (prompt: string) => void;
  onQuickLogRun?: (activity: UnifiedActivity) => void;
  onOpenTracksideStopwatch?: () => void;
  onLaunchDelegatedTiming?: (assignment: DelegatedTimingSessionRecord) => void;
  onLogWatchlessCompletion?: (input: WatchlessCompletionInput) => Promise<void> | void;
  sessionCheckIns?: SessionCheckInRecord[];
  onRecordSessionCheckIn?: (
    input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>,
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
}

export function hasUrgentAthleteTeamSignal(
  activeTeam: TeamSummaryWithRole | null | undefined,
  todayIso: string
): boolean {
  if (!activeTeam || activeTeam.myRole === 'PARENT_FOLLOWER') return false;

  const hasActiveRtp = (activeTeam.injuryCases || []).some(
    (c) => c.membershipId === activeTeam.myMembershipId && c.rtpStage !== 'CLEARED'
  );
  if (hasActiveRtp) return true;

  const recentCutoffIso = shiftIsoDate(todayIso, -7);
  const allComments = activeTeam.workoutComments || [];
  const scopedComments = activeTeam.myMembershipId
    ? allComments.filter((c) => c.targetMembershipId === activeTeam.myMembershipId)
    : allComments;
  const hasRecentCoachNote = scopedComments.some((c) => {
    const noteDate = (c.workoutDate || String(c.createdAt || '').slice(0, 10)).slice(0, 10);
    return !noteDate || noteDate >= recentCutoffIso;
  });
  if (hasRecentCoachNote) return true;

  const hasDelegatedTiming = (activeTeam.myDelegatedTimingAssignments || []).some((s) =>
    isDelegatedTimingAssignmentActive(s, todayIso)
  );
  if (hasDelegatedTiming) return true;

  return (activeTeam.myMeetDaySchedule || []).some(
    (item) => !item.meetDate || item.meetDate.slice(0, 10) >= todayIso
  );
}

const FitnessHealthViewInner: React.FC<FitnessHealthViewProps> = ({
  wellnessDays,
  plannedEvents,
  activities = [],
  athleteProfile,
  gearItems = [],
  activeTeam = null,
  myTeams = [],
  isSampleDemoMode = false,
  onTeamsUpdated,
  distanceUnit = 'mi',
  plainLanguageMode = false,
  onTogglePlainLanguage,
  onSelectActivity,
  onSyncMorphedToCalendar,
  onOpenAthleteProfileModal,
  onOpenDataSources,
  onOpenCoachWithPrompt,
  onQuickLogRun,
  onOpenTracksideStopwatch,
  onLaunchDelegatedTiming,
  onLogWatchlessCompletion,
  sessionCheckIns = [],
  onRecordSessionCheckIn,
}) => {
  const todayIso = useMemo(() => getLocalDateIso(), []);
  const [isDuskMode, setIsDuskMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('thresh_dusk_mode') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('ap-dusk', isDuskMode);
    try {
      window.localStorage.setItem('thresh_dusk_mode', isDuskMode ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }, [isDuskMode]);
  const [orthoSwappedToast, setOrthoSwappedToast] = useState<string | null>(null);

  // Student-Athlete Check-In (Academic/Exam Stress, Shin/Metatarsal BSI, PHV Growth Plates) & Cross-Training
  const initialDailySoreness = useMemo(() => {
    try {
      const raw = window.localStorage.getItem(`thresh_daily_soreness_v1:${todayIso}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }, [todayIso]);
  const [isStudentCheckInOpen, setIsStudentCheckInOpen] = useState<boolean>(false);
  const [academicStress, setAcademicStress] = useState<1 | 2 | 3 | 4 | 5>(
    () => (initialDailySoreness.academicStress as 1 | 2 | 3 | 4 | 5) || 2
  );
  const [shinBoneSoreness, setShinBoneSoreness] = useState<0 | 1 | 2 | 3>(
    () => (initialDailySoreness.shinBoneSoreness as 0 | 1 | 2 | 3) || 0
  );
  const [achillesSoreness, setAchillesSoreness] = useState<0 | 1 | 2 | 3>(
    () => (initialDailySoreness.achillesSoreness as 0 | 1 | 2 | 3) || 0
  );
  const [kneeGrowthPlateSoreness, setKneeGrowthPlateSoreness] = useState<0 | 1 | 2 | 3>(
    () => (initialDailySoreness.kneeGrowthPlateSoreness as 0 | 1 | 2 | 3) || 0
  );
  const [heelApophysisSoreness, setHeelApophysisSoreness] = useState<0 | 1 | 2 | 3>(
    () => (initialDailySoreness.heelApophysisSoreness as 0 | 1 | 2 | 3) || 0
  );
  useEffect(() => {
    try {
      window.localStorage.setItem(
        `thresh_daily_soreness_v1:${todayIso}`,
        JSON.stringify({
          academicStress,
          shinBoneSoreness,
          achillesSoreness,
          kneeGrowthPlateSoreness,
          heelApophysisSoreness,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [
    todayIso,
    academicStress,
    shinBoneSoreness,
    achillesSoreness,
    kneeGrowthPlateSoreness,
    heelApophysisSoreness,
  ]);
  const [crossTrainModality, setCrossTrainModality] =
    useState<CrossTrainingModality>('AQUA_JOGGING');
  const [crossTrainMins, setCrossTrainMins] = useState<number>(45);
  const [crossTrainRpe, setCrossTrainRpe] = useState<number>(6);
  const [crossTrainToast, setCrossTrainToast] = useState<string | null>(null);

  const dualSportLatest = useMemo(() => {
    if (!athleteProfile || (activities.length === 0 && wellnessDays.length === 0)) return null;
    const series = computeDualSportPmcSeries(activities, athleteProfile, 14, {
      seedWellnessDays: wellnessDays,
    });
    return series.length > 0 ? series[series.length - 1] : null;
  }, [activities, athleteProfile, wellnessDays]);

  const isMinorAthleteContext = useMemo(() => {
    if (!athleteProfile) return false;
    if (athleteProfile.birthMonthYear) {
      return resolveAthleteAgeTier({
        birthMonthYear: athleteProfile.birthMonthYear,
      }).isMinorU18;
    }
    return athleteProfile.academicDivision === 'HS_VARSITY';
  }, [athleteProfile]);

  const orthopedicSummary = useMemo(() => {
    if (!athleteProfile) return null;
    const todayPlanned = plannedEvents.filter((p) => (p.date || '').slice(0, 10) === todayIso);
    return evaluateOrthopedicInterference(activities, athleteProfile, todayPlanned, todayIso, {
      isMinorU18: isMinorAthleteContext,
      lowerLegSoreness: Math.max(shinBoneSoreness, achillesSoreness),
    });
  }, [activities, athleteProfile, plannedEvents, todayIso, shinBoneSoreness, achillesSoreness, isMinorAthleteContext]);

  const complianceRecords = useMemo(
    () => evaluatePlannedVsCompletedCompliance(plannedEvents, activities, todayIso),
    [plannedEvents, activities, todayIso]
  );

  const todayCompliance = useMemo(
    () => complianceRecords.find((c) => c.date === todayIso) || null,
    [complianceRecords, todayIso]
  );

  const [isGitDiffOpen, setIsGitDiffOpen] = useState<boolean>(false);
  const [gitDiffAppliedToast, setGitDiffAppliedToast] = useState<string | null>(null);

  const weeklyGitDiffProposal = useMemo(() => {
    if (!orthopedicSummary) return null;
    const latestW = wellnessDays.length > 0 ? wellnessDays[wellnessDays.length - 1] : null;
    return generateWeeklyTrainingGitDiff({
      plannedEvents,
      latestWellness: latestW,
      orthopedicSummary,
      todayIso,
    });
  }, [plannedEvents, wellnessDays, orthopedicSummary, todayIso]);

  const latestDay = wellnessDays[wellnessDays.length - 1] || {
    date: todayIso,
    ctl: 0,
    atl: 0,
    tsb: 0,
    loadRatio: 0,
    rampRate: 0,
    hrvRMSSD: 0,
    hrvBaseline7d: 0,
    hrvNormalBandLow: 0,
    hrvNormalBandHigh: 0,
    hrvStatus: 'Balanced' as const,
    restingHR: 0,
    sleepSecs: 0,
    sleepScore: 0,
    sleepQuality: 0,
    sleepDebt7dSecs: 0,
    weightKg: athleteProfile?.weightKg || 70,
    vo2MaxCycling: athleteProfile?.vo2MaxCycling || 0,
    vo2MaxRunning: athleteProfile?.vo2MaxRunning || 0,
    rideEftp: athleteProfile?.eFtp || 0,
    rideWPrime: athleteProfile?.wPrime || 0,
    ridePMax: athleteProfile?.pMax || 0,
    runEftp: athleteProfile?.runEFtp || 0,
    garminTrainingStatus: activities.length > 0 ? ('Productive' as const) : undefined,
    trainingStatusReason:
      'Sync recent workouts from Strava (or optionally connect Garmin Connect / Intervals.icu) to calibrate your Banister load curve.',
    readinessStatus: 'Optimal' as const,
    dailyLoad: 0,
  };

  const formId = useId();
  const activitiesByDate = useMemo(() => {
    const map = new Map<string, UnifiedActivity[]>();
    for (const act of activities) {
      const d = (act.startDateLocal || '').slice(0, 10);
      if (!d) continue;
      const existing = map.get(d);
      if (existing) {
        existing.push(act);
      } else {
        map.set(d, [act]);
      }
    }
    return map;
  }, [activities]);

  // Find the most recent day with non-zero sleep
  const latestWithSleep = useMemo(() => {
    for (let i = wellnessDays.length - 1; i >= 0; i--) {
      if (wellnessDays[i].sleepSecs > 0 || wellnessDays[i].sleepScore > 0) {
        return wellnessDays[i];
      }
    }
    return latestDay;
  }, [wellnessDays, latestDay]);

  const todayCompletedActivities = useMemo(
    () => activitiesByDate.get(todayIso) || [],
    [activitiesByDate, todayIso]
  );

  const [isPrescriptionExpanded, setIsPrescriptionExpanded] = useState<boolean>(false);
  const inferredRxSport = useMemo<'Cycling' | 'Running'>(() => {
    const todayPlanned = plannedEvents.find(
      (ev) =>
        (ev.date || '').slice(0, 10) === todayIso &&
        (ev.sportCategory === 'Running' || ev.sportCategory === 'Cycling')
    );
    if (todayPlanned?.sportCategory === 'Running' || todayPlanned?.sportCategory === 'Cycling') {
      return todayPlanned.sportCategory;
    }
    if (athleteProfile?.primarySport === 'Running') return 'Running';
    if (athleteProfile?.primarySport === 'Cycling') return 'Cycling';
    const runCount = activities.filter((a) => a.sportCategory === 'Running').length;
    const bikeCount = activities.filter((a) => a.sportCategory === 'Cycling').length;
    return runCount > bikeCount ? 'Running' : 'Cycling';
  }, [plannedEvents, todayIso, athleteProfile?.primarySport, activities]);

  const [sharedRxSport, setSharedRxSport] = useState<'Cycling' | 'Running'>(inferredRxSport);
  const [hasManualRxSport, setHasManualRxSport] = useState<boolean>(false);

  useEffect(() => {
    if (!hasManualRxSport) {
      setSharedRxSport(inferredRxSport);
    }
  }, [inferredRxSport, hasManualRxSport]);

  const handleSharedRxSportChange = (nextSport: 'Cycling' | 'Running') => {
    setHasManualRxSport(true);
    setSharedRxSport(nextSport);
  };
  const [guardrailsBarOverride, setGuardrailsBarOverride] = useState<boolean | null>(null);
  const [orthoDrawerOverride, setOrthoDrawerOverride] = useState<boolean | null>(null);

  const isStudentContext = Boolean(
    athleteProfile?.academicDivision && athleteProfile.academicDivision !== 'CLUB_OPEN' ||
      isMinorAthleteContext
  );
  const workspaceScope = useMemo(
    () =>
      resolveWorkspaceSportAndRoleScope({
        athleteProfile,
        activeTeam,
        isMinorU18: isMinorAthleteContext,
      }),
    [athleteProfile, activeTeam, isMinorAthleteContext]
  );

  const studentCheckIn = useMemo<StudentAthleteCheckIn>(
    () => ({
      date: todayIso,
      academicStress,
      shinMetatarsalSoreness: shinBoneSoreness,
      achillesTendonSoreness: achillesSoreness,
      kneeGrowthPlateSoreness,
      heelApophysisSoreness,
      sleepHours:
        latestWithSleep.sleepSecs > 0 ? Number((latestWithSleep.sleepSecs / 3600).toFixed(1)) : 7.4,
      ferritinNgMl: athleteProfile?.ferritinNgMl,
      energyFeel: latestDay.readinessStatus === 'Strain' ? 'FLAT' : 'NORMAL',
    }),
    [
      todayIso,
      academicStress,
      shinBoneSoreness,
      achillesSoreness,
      kneeGrowthPlateSoreness,
      heelApophysisSoreness,
      latestWithSleep.sleepSecs,
      athleteProfile?.ferritinNgMl,
      latestDay.readinessStatus,
    ]
  );

  const studentGuardrail = useMemo(
    () => evaluateStudentAthleteGuardrail(studentCheckIn),
    [studentCheckIn]
  );

  const safeSportWatchReport = useMemo(
    () =>
      evaluateSafeSportPatternWatch({
        activities,
        wellnessDays,
        checkIn: studentCheckIn,
        isMinorU18: isMinorAthleteContext,
        hasParentGuardianCc: isMinorAthleteContext,
        hasAthleticTrainer: Boolean(athleteProfile?.academicDivision),
        referenceDateIso: todayIso,
      }),
    [activities, wellnessDays, studentCheckIn, athleteProfile, isMinorAthleteContext, todayIso]
  );

  const crossTrainEquiv = useMemo(
    () =>
      computeCrossTrainingEquivalence({
        modality: crossTrainModality,
        durationMins: crossTrainMins,
        rpe: crossTrainRpe,
      }),
    [crossTrainModality, crossTrainMins, crossTrainRpe]
  );

  // Keep lower guardrails tools bar collapsed by default (Today Readiness + Plan already surface the clean alert)
  const isGuardrailsBarOpen =
    guardrailsBarOverride !== null
      ? guardrailsBarOverride
      : isGitDiffOpen || isStudentCheckInOpen;
  const isOrthoDrawerVisible =
    isGuardrailsBarOpen &&
    (orthoDrawerOverride !== null ? orthoDrawerOverride : false);

  const hasTodayOrthoBikeSwap = useMemo(
    () =>
      plannedEvents.some(
        (p) =>
          (p.date || '').slice(0, 10) === todayIso &&
          p.sportCategory === 'Cycling' &&
          p.name.toLowerCase().includes('orthopedic swap')
      ),
    [plannedEvents, todayIso]
  );

  const [isMobileTeamCardOpen, setIsMobileTeamCardOpen] = useState<boolean>(false);
  const [isMobileAttendanceOpen, setIsMobileAttendanceOpen] = useState<boolean>(false);

  const promoteTeamCardAboveHero = useMemo(
    () =>
      activeTeam?.myRole === 'PARENT_FOLLOWER' ||
      hasUrgentAthleteTeamSignal(activeTeam, todayIso),
    [activeTeam, todayIso]
  );

  const enabledPracticeVenues = useMemo(
    () => (activeTeam?.brand.practiceVenues || []).filter((v) => v.enabled),
    [activeTeam?.brand.practiceVenues]
  );

  const teamStatusCard = activeTeam ? (
    activeTeam.myRole === 'PARENT_FOLLOWER' ? (
      <Suspense fallback={null}>
        <FamilyMeetHubCard
          activeTeam={activeTeam}
          todayIso={todayIso}
          isSampleDemoMode={isSampleDemoMode}
        />
      </Suspense>
    ) : (
      <div className="space-y-2">
        <button
          type="button"
          data-testid="mobile-team-status-toggle"
          aria-expanded={isMobileTeamCardOpen}
          onClick={() => setIsMobileTeamCardOpen((prev) => !prev)}
          className="md:hidden w-full min-h-[44px] mr-open-surface mr-mobile-flat-card px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              className={`font-mono text-[11px] font-extrabold uppercase tracking-wider shrink-0 ${
                promoteTeamCardAboveHero ? 'ap-text-brand' : 'ap-ink-emerald'
              }`}
            >
              {promoteTeamCardAboveHero ? 'Team Update' : 'Team Hub'}
            </span>
            <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk truncate">
              {activeTeam.brand.shortName || activeTeam.brand.name} · Schedule, RSVP &amp; Notes
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-ap-muted dark:text-ap-muted-dark whitespace-nowrap shrink-0">
            <span>{isMobileTeamCardOpen ? 'Hide' : 'Expand'}</span>
            {isMobileTeamCardOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </span>
        </button>
        <div className={isMobileTeamCardOpen ? 'block' : 'hidden md:block'}>
          <AthleteTeamStatusAndNotesCard
            activeTeam={activeTeam}
            myTeams={myTeams}
            todayIso={todayIso}
            isSampleDemoMode={isSampleDemoMode}
            activities={activities}
            onTeamsUpdated={onTeamsUpdated}
            onLaunchDelegatedTiming={onLaunchDelegatedTiming}
          />
        </div>
      </div>
    )
  ) : null;

  return (
    <div className="space-y-3 sm:space-y-4 lg:[&_p]:max-w-[68ch]">
      {promoteTeamCardAboveHero && teamStatusCard}

      {/* ==========================================================================
          0A. BI-MODAL CIRCADIAN FIRST-TOUCH HERO (Morning Wake-Up <-> Post-Session Receipt)
         ========================================================================== */}
      <CircadianFirstTouchHero
        wellnessDays={wellnessDays}
        activities={activities}
        plannedEvents={plannedEvents}
        athleteProfile={athleteProfile}
        gearItems={gearItems}
        distanceUnit={distanceUnit}
        plainLanguageMode={plainLanguageMode}
        onTogglePlainLanguage={onTogglePlainLanguage}
        todayCompliance={todayCompliance}
        orthopedicSummary={orthopedicSummary}
        studentGuardrail={studentGuardrail}
        isWorkbenchExpanded={isPrescriptionExpanded}
        onToggleWorkbench={() => setIsPrescriptionExpanded((prev) => !prev)}
        rxSport={sharedRxSport}
        onRxSportChange={handleSharedRxSportChange}
        sessionCheckIns={sessionCheckIns}
        onRecordSessionCheckIn={onRecordSessionCheckIn}
        onLogWatchlessCompletion={onLogWatchlessCompletion}
        isDuskMode={isDuskMode}
        onToggleDuskMode={() => setIsDuskMode((prev) => !prev)}
        onSelectActivity={onSelectActivity}
        onSyncMorphedToCalendar={onSyncMorphedToCalendar}
        onOpenAthleteProfileModal={onOpenAthleteProfileModal}
        onOpenDataSources={onOpenDataSources}
        onOpenCoachWithPrompt={onOpenCoachWithPrompt}
        onQuickLogRun={onQuickLogRun}
        onOpenTracksideStopwatch={onOpenTracksideStopwatch}
        isSampleDemoMode={isSampleDemoMode}
      />

      {!promoteTeamCardAboveHero && teamStatusCard}

      {activeTeam &&
        activeTeam.myRole !== 'PARENT_FOLLOWER' &&
        enabledPracticeVenues.length > 0 && (
          <div className="space-y-2">
            <button
              type="button"
              data-testid="mobile-practice-attendance-toggle"
              aria-expanded={isMobileAttendanceOpen}
              onClick={() => setIsMobileAttendanceOpen((prev) => !prev)}
              className="md:hidden w-full min-h-[44px] mr-open-surface mr-mobile-flat-card px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk truncate">
                Practice Attendance · {enabledPracticeVenues[0].name}
              </span>
              <span className="inline-flex items-center gap-1 text-2xs font-mono font-semibold text-ap-muted dark:text-ap-muted-dark shrink-0">
                <span>{isMobileAttendanceOpen ? 'Hide' : 'Check In'}</span>
                {isMobileAttendanceOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </button>
            <div className={isMobileAttendanceOpen ? 'block' : 'hidden md:block'}>
              <PracticeAttendanceCheckInCard
                activeTeam={activeTeam}
                myTeams={myTeams}
                todayIso={todayIso}
                isSampleDemoMode={isSampleDemoMode}
                onTeamsUpdated={onTeamsUpdated}
              />
            </div>
          </div>
        )}

      {/* Check-in is unified inside TodayPostSessionCard — no duplicate card below hero */}

      {/* ==========================================================================
          0B. ON-DEMAND SKYLINE INTERVAL WORKBENCH & GARMIN/.FIT EXPORT DRAWER
         ========================================================================== */}
      {isPrescriptionExpanded &&
        athleteProfile &&
        onSyncMorphedToCalendar &&
        onOpenAthleteProfileModal && (
          <ReadinessMorphingCard
            wellnessDays={wellnessDays}
            activities={activities}
            plannedEvents={plannedEvents}
            athleteProfile={athleteProfile}
            distanceUnit={distanceUnit}
            studentCheckIn={studentCheckIn}
            orthopedicSummary={orthopedicSummary ?? undefined}
            isExpanded={isPrescriptionExpanded}
            onToggleExpand={() => setIsPrescriptionExpanded((prev) => !prev)}
            sportMode={sharedRxSport}
            onSportModeChange={handleSharedRxSportChange}
            placementLabel={
              todayCompletedActivities.length > 0
                ? 'Skyline Workbench · Session Completed'
                : 'Skyline Workbench · Customize & Export'
            }
            onSyncMorphedToCalendar={onSyncMorphedToCalendar}
            onOpenAthleteProfileModal={onOpenAthleteProfileModal}
            onOpenCoachWithPrompt={onOpenCoachWithPrompt}
          />
        )}

      {/* ==========================================================================
          0C. PROGRESSIVE DISCLOSURE GUARDRAIL & SCHEDULE TOOLS (Quiet Open-Canvas Row)
         ========================================================================== */}
      {orthopedicSummary && (
        <section className="mr-open-surface mr-mobile-flat-card px-3.5 sm:px-4 py-3 space-y-3 max-md:border-t max-md:border-[var(--mr-wb-hairline)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                  orthopedicSummary.riskTier === 'HIGH_IMPACT_GUARDRAIL' ||
                  studentGuardrail.status === 'BONE_STRESS_STOP'
                    ? 'ap-text-brand'
                    : orthopedicSummary.riskTier === 'ELEVATED_IMPACT' ||
                        studentGuardrail.status !== 'CLEARED_FULL_WORKOUT'
                      ? 'text-[#D97706] dark:text-[#FBBF24]'
                      : 'ap-ink-emerald'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      orthopedicSummary.riskTier === 'HIGH_IMPACT_GUARDRAIL' ||
                      studentGuardrail.status === 'BONE_STRESS_STOP'
                        ? '#B83A24'
                        : orthopedicSummary.riskTier === 'ELEVATED_IMPACT' ||
                            studentGuardrail.status !== 'CLEARED_FULL_WORKOUT'
                          ? '#D97706'
                          : '#1E4D36',
                  }}
                />
                <span>
                  {orthopedicSummary.riskTier === 'HIGH_IMPACT_GUARDRAIL' ||
                  studentGuardrail.status === 'BONE_STRESS_STOP'
                    ? 'Guardrail Active'
                    : orthopedicSummary.riskTier === 'ELEVATED_IMPACT' ||
                        studentGuardrail.status !== 'CLEARED_FULL_WORKOUT'
                      ? 'Elevated Load'
                      : 'Load & Soreness Tools'}
                </span>
              </span>
              <span className="hidden sm:inline text-xs text-ap-muted dark:text-ap-muted-dark">
                Soreness check-in, cross-training &amp; weekly schedule adjustments
              </span>
              {dualSportLatest && dualSportLatest.cyclingCtl > 1 && (
                <span className="hidden lg:inline text-xs tabular-nums text-ap-muted dark:text-ap-muted-dark">
                  · Run {dualSportLatest.runningCtl.toFixed(0)} / Bike {dualSportLatest.cyclingCtl.toFixed(0)} CTL
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {weeklyGitDiffProposal && weeklyGitDiffProposal.dayChanges.length > 0 && (
                <button
                  type="button"
                  data-testid="today-rebalance-week-shortcut-btn"
                  onClick={() => {
                    setGuardrailsBarOverride(true);
                    setIsGitDiffOpen(true);
                  }}
                  className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5 ap-text-brand" />
                  <span>Auto-Rebalance Week ({weeklyGitDiffProposal.dayChanges.length})</span>
                </button>
              )}
              <button
                type="button"
                data-testid="toggle-guardrails-tools"
                aria-expanded={isGuardrailsBarOpen}
                onClick={() => {
                  const nextOpen = !isGuardrailsBarOpen;
                  setGuardrailsBarOverride(nextOpen);
                  if (!nextOpen) {
                    setOrthoDrawerOverride(false);
                    setIsGitDiffOpen(false);
                    setIsStudentCheckInOpen(false);
                  }
                }}
                className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:opacity-90 cursor-pointer"
              >
                <span>{isGuardrailsBarOpen ? 'Hide Tools' : 'Open Tools'}</span>
                {isGuardrailsBarOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {isGuardrailsBarOpen && (
            <div className="space-y-3 pt-1">
              {onRecordSessionCheckIn && (
                <AthleteSessionCheckInCard
                  todayIso={todayIso}
                  activities={activities}
                  plannedEvents={plannedEvents}
                  sessionCheckIns={sessionCheckIns}
                  activeTeam={activeTeam}
                  myTeams={myTeams}
                  isDemoTeam={isSampleDemoMode}
                  onTeamsUpdated={onTeamsUpdated}
                  onRecordCheckIn={onRecordSessionCheckIn}
                  onLogWatchlessCompletion={onLogWatchlessCompletion}
                />
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-0 md:gap-2 max-md:divide-y max-md:divide-[var(--mr-wb-hairline)]">
                {/* Pill 1: Dual-Sport CTL & Impact Balance */}
              <button
                type="button"
                onClick={() => setOrthoDrawerOverride(!isOrthoDrawerVisible)}
                className={`min-h-[44px] md:rounded-xl px-1 md:px-3 py-2.5 md:py-2 text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                  isOrthoDrawerVisible
                    ? 'bg-ap-clay/12 dark:bg-ap-clay/20'
                    : 'md:bg-[var(--mr-wb-inset)]/60 md:hover:bg-[var(--mr-wb-inset)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-2xs font-mono font-bold uppercase ${
                        orthopedicSummary.riskTier === 'HIGH_IMPACT_GUARDRAIL'
                          ? 'ap-status-strained'
                          : orthopedicSummary.riskTier === 'ELEVATED_IMPACT'
                            ? 'ap-status-caution'
                            : 'ap-status-prime'
                      }`}
                    >
                      {orthopedicSummary.riskTier === 'HIGH_IMPACT_GUARDRAIL'
                        ? 'High Impact'
                        : orthopedicSummary.riskTier === 'ELEVATED_IMPACT'
                          ? 'Elevated'
                          : 'Balanced'}
                    </span>
                    <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk truncate">
                      Impact &amp; Run/Bike Load
                    </span>
                  </div>
                  <div className="mt-0.5 text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark truncate">
                    {dualSportLatest
                      ? `Bike ${dualSportLatest.cyclingCtl.toFixed(0)} · Run ${dualSportLatest.runningCtl.toFixed(0)} CTL · Impact ${orthopedicSummary.impactAcwr.toFixed(2)}x`
                      : `Impact Ratio ${orthopedicSummary.impactAcwr.toFixed(2)}x · Torque ${orthopedicSummary.torqueAcwr.toFixed(2)}x`}
                  </div>
                </div>
                {isOrthoDrawerVisible ? (
                  <ChevronUp className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                )}
              </button>

              {/* Pill 2: Plan vs. Actual Ledger */}
              {weeklyGitDiffProposal && (
                <button
                  type="button"
                  onClick={() => setIsGitDiffOpen((prev) => !prev)}
                  className={`min-h-[44px] md:rounded-xl px-1 md:px-3 py-2.5 md:py-2 text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    isGitDiffOpen
                      ? 'bg-ap-clay/12 dark:bg-ap-clay/20'
                      : 'md:bg-[var(--mr-wb-inset)]/60 md:hover:bg-[var(--mr-wb-inset)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="ap-status-info px-2 py-0.5 rounded-full text-2xs font-mono font-bold uppercase">
                        7-Day Plan
                      </span>
                      <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk truncate">
                        Plan vs. Actual Ledger
                      </span>
                    </div>
                    <div className="mt-0.5 text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark truncate">
                      Load{' '}
                      {weeklyGitDiffProposal.netTssDelta >= 0
                        ? `+${weeklyGitDiffProposal.netTssDelta}`
                        : weeklyGitDiffProposal.netTssDelta}{' '}
                      TSS · Form{' '}
                      {weeklyGitDiffProposal.netTsbDelta >= 0
                        ? `+${weeklyGitDiffProposal.netTsbDelta}`
                        : weeklyGitDiffProposal.netTsbDelta}
                    </div>
                  </div>
                  {isGitDiffOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                  )}
                </button>
              )}

              {/* Pill 3: Soreness Check-In & Cross-Training */}
              <button
                type="button"
                onClick={() => setIsStudentCheckInOpen((prev) => !prev)}
                className={`min-h-[44px] md:rounded-xl px-1 md:px-3 py-2.5 md:py-2 text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                  isStudentCheckInOpen ||
                  studentGuardrail.status !== 'CLEARED_FULL_WORKOUT'
                    ? 'bg-ap-clay/12 dark:bg-ap-clay/20'
                    : 'md:bg-[var(--mr-wb-inset)]/60 md:hover:bg-[var(--mr-wb-inset)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-2xs font-mono font-bold uppercase ${
                        studentGuardrail.status === 'BONE_STRESS_STOP'
                          ? 'ap-status-strained'
                          : studentGuardrail.status === 'CLEARED_FULL_WORKOUT'
                            ? 'ap-status-prime'
                            : 'ap-status-caution'
                      }`}
                    >
                      {studentGuardrail.status === 'BONE_STRESS_STOP'
                        ? 'Rest Run'
                        : studentGuardrail.status === 'CLEARED_FULL_WORKOUT'
                          ? 'Cleared'
                          : 'Adjusted'}
                    </span>
                    <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk truncate">
                      Soreness &amp; Cross-Training
                    </span>
                  </div>
                  <div className="mt-0.5 text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark truncate">
                    {studentGuardrail.headline}
                  </div>
                </div>
                {isStudentCheckInOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                )}
              </button>
              </div>
            </div>
          )}

          {/* Expandable Drawer 1: 3-Channel Orthopedic Interference & Run->Bike Swap */}
          {isOrthoDrawerVisible && (
            <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-bold text-ap-ink dark:text-ap-chalk">
                  {orthopedicSummary.guardrailHeadline}
                </h3>
                {dualSportLatest && (
                  <div className="flex flex-wrap items-center gap-1.5 text-2xs font-mono tabular-nums">
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk font-semibold">
                      Systemic CTL {dualSportLatest.systemicCtl.toFixed(1)}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--mr-wb-inset)] ap-ink-sky font-semibold">
                      Bike CTL {dualSportLatest.cyclingCtl.toFixed(1)}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--mr-wb-inset)] ap-ink-teal font-semibold">
                      Run CTL {dualSportLatest.runningCtl.toFixed(1)}
                    </span>
                  </div>
                )}
              </div>

              <div
                className={`grid grid-cols-2 ${
                  workspaceScope.showSpikedMeter &&
                  (orthopedicSummary.spikedMeters7d > 0 || Boolean(activeTeam))
                    ? 'lg:grid-cols-4'
                    : 'lg:grid-cols-3'
                } gap-2 sm:gap-2.5`}
              >
                <div className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
                  <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                    {formatOrthoChannelLabel(1, plainLanguageMode)}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1 font-mono tabular-nums">
                    <span className="text-sm sm:text-base font-bold text-ap-ink dark:text-ap-chalk">
                      {orthopedicSummary.centralAutonomicLoad7d} TSS
                    </span>
                    <span className="text-xs font-semibold ap-ink-sky">
                      {orthopedicSummary.centralAcwr.toFixed(2)}x ACWR
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
                  <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                    {formatOrthoChannelLabel(2, plainLanguageMode)}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1 font-mono tabular-nums">
                    <span className="text-sm sm:text-base font-bold text-ap-ink dark:text-ap-chalk">
                      {orthopedicSummary.eccentricImpactLoad7d} pts
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        orthopedicSummary.impactAcwr >= 1.32
                          ? 'ap-ink-vermilion'
                          : orthopedicSummary.impactAcwr >= 1.18
                            ? 'ap-ink-amber'
                            : 'ap-ink-teal'
                      }`}
                    >
                      {orthopedicSummary.impactAcwr.toFixed(2)}x ACWR
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-2.5 py-2 sm:px-3.5 sm:py-2.5">
                  <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                    {formatOrthoChannelLabel(3, plainLanguageMode)}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1 font-mono tabular-nums">
                    <span className="text-sm sm:text-base font-bold text-ap-ink dark:text-ap-chalk">
                      {orthopedicSummary.concentricTorqueLoad7d} pts
                    </span>
                    <span className="text-xs text-ap-muted dark:text-ap-muted-dark">
                      {orthopedicSummary.torqueAcwr.toFixed(2)}x ACWR
                    </span>
                  </div>
                </div>

                {workspaceScope.showSpikedMeter &&
                  (orthopedicSummary.spikedMeters7d > 0 || Boolean(activeTeam)) && (
                <div
                  data-testid="ortho-spike-budget-tile"
                  className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-2.5 py-2 sm:px-3.5 sm:py-2.5"
                >
                  <div className="text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                    4. Spiked-Meter &amp; Curve Budget
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-1 font-mono tabular-nums">
                    <span className="text-sm sm:text-base font-bold text-ap-ink dark:text-ap-chalk">
                      {orthopedicSummary.spikedMeters7d}/{orthopedicSummary.spikedMetersWeeklyCap}m
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        orthopedicSummary.trainerOnly48hLockActive
                          ? 'ap-ink-rose'
                          : orthopedicSummary.spikeGuardrailStatus === 'SPIKE_CAP_WARNING'
                            ? 'ap-ink-amber'
                            : 'ap-ink-teal'
                      }`}
                    >
                      {orthopedicSummary.trainerOnly48hLockActive
                        ? '48h Lock'
                        : `${orthopedicSummary.spikeAcwr.toFixed(2)}x Spike`}
                    </span>
                  </div>
                  <SpikeBudgetSegmentedMeter
                    usedMeters={orthopedicSummary.spikedMeters7d}
                    capMeters={orthopedicSummary.spikedMetersWeeklyCap}
                  />
                </div>
                )}
              </div>

              <AcwrThreeChannelBullets
                cardioAcwr={orthopedicSummary.centralAcwr}
                impactAcwr={orthopedicSummary.impactAcwr}
                torqueAcwr={orthopedicSummary.torqueAcwr}
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark flex-1 min-w-[240px] max-w-[68ch]">
                  {orthopedicSummary.guardrailRecommendation}
                </p>

                {onSyncMorphedToCalendar &&
                  !hasTodayOrthoBikeSwap &&
                  (orthopedicSummary.canMorphTodayRunToBike ||
                    plannedEvents.some(
                      (p) =>
                        (p.date || '').slice(0, 10) === todayIso &&
                        p.sportCategory === 'Running'
                    )) && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onSyncMorphedToCalendar({
                          date: todayIso,
                          name: `Orthopedic Swap: ${orthopedicSummary.suggestedBikeDurationMins}m High-Cadence Z2 Ride`,
                          sportCategory: 'Cycling',
                          environmentPreference: 'FLEXIBLE',
                          plannedDurationSecs:
                            orthopedicSummary.suggestedBikeDurationMins * 60,
                          plannedLoad: orthopedicSummary.suggestedBikeTss,
                          workoutSyntax:
                            orthopedicSummary.suggestedBikeWorkoutSyntax,
                          description:
                            'Cross-modal aerobic-equivalent ride generated by MeetReady Orthopedic Interference Engine (zero tibial/Achilles impact).',
                          replaceExistingDate: true,
                        });
                        setOrthoSwappedToast(
                          `Swapped today to ${orthopedicSummary.suggestedBikeDurationMins}m Zero-Impact Z2 Ride (${orthopedicSummary.suggestedBikeTss} TSS).`
                        );
                        window.setTimeout(() => setOrthoSwappedToast(null), 4500);
                      }}
                      className="ap-btn-primary px-3.5 text-xs whitespace-nowrap"
                    >
                      {formatMorphRunLabel(
                        orthopedicSummary.suggestedBikeDurationMins,
                        plainLanguageMode
                      )}
                    </button>
                  )}
              </div>

              {orthoSwappedToast && (
                <div className="rounded-xl ap-status-prime px-3 py-2 text-xs font-medium">
                  {orthoSwappedToast}
                </div>
              )}
            </div>
          )}

          {/* Expandable Drawer 2: Plan vs. Actual Ledger */}
          {isGuardrailsBarOpen && weeklyGitDiffProposal && isGitDiffOpen && (
            <div className="pt-3 border-t border-[var(--mr-wb-hairline)] space-y-2.5">
              <div className="rounded-xl bg-[var(--mr-wb-inset)]/50 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                  <span className="font-semibold text-ap-ink dark:text-ap-chalk">
                    {weeklyGitDiffProposal.triggerReason}
                  </span>
                </div>
                <div className="divide-y divide-[var(--mr-wb-hairline)] font-mono">
                  {weeklyGitDiffProposal.dayChanges.map((dayChange) => {
                    const isChanged = dayChange.changeType !== 'UNCHANGED';
                    return (
                      <div
                        key={dayChange.date}
                        className={`py-2 ${
                          isChanged
                            ? 'bg-ap-clay/[0.06] -mx-2 px-2 rounded-xl'
                            : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-ap-ink dark:text-ap-chalk">
                            {dayChange.dayLabel}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-2xs font-bold uppercase ${
                              dayChange.changeType === 'MODIFIED'
                                ? 'ap-status-caution'
                                : dayChange.changeType === 'SWAPPED'
                                  ? 'ap-status-info'
                                  : 'ap-status-prime'
                            }`}
                          >
                            {dayChange.changeType}
                          </span>
                        </div>
                        {isChanged ? (
                          <div className="mt-1 space-y-0.5 text-2xs">
                            <div className="text-rose-600 dark:text-rose-400 line-through">
                              - {dayChange.originalTitle} ({dayChange.originalSport} ·{' '}
                              {dayChange.originalDurationMins}m · {dayChange.originalTss} TSS)
                            </div>
                            <div className="text-emerald-700 dark:text-emerald-300 font-semibold">
                              + {dayChange.proposedTitle} ({dayChange.proposedSport} ·{' '}
                              {dayChange.proposedDurationMins}m · {dayChange.proposedTss} TSS)
                            </div>
                            <div className="font-sans text-ap-muted dark:text-ap-muted-dark pt-0.5">
                              {dayChange.reason}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-0.5 text-2xs text-ap-muted dark:text-ap-muted-dark">
                            = {dayChange.proposedTitle} ({dayChange.proposedSport} ·{' '}
                            {dayChange.proposedDurationMins}m · {dayChange.proposedTss} TSS)
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {onSyncMorphedToCalendar && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                      Commits modified/swapped sessions directly to your Training Plan calendar.
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        const changed = weeklyGitDiffProposal.dayChanges.filter(
                          (d) => d.changeType !== 'UNCHANGED'
                        );
                        const targets =
                          changed.length > 0 ? changed : [weeklyGitDiffProposal.dayChanges[0]];
                        for (const item of targets) {
                          await onSyncMorphedToCalendar({
                            date: item.date,
                            name: item.proposedTitle,
                            sportCategory: item.proposedSport,
                            environmentPreference: 'FLEXIBLE',
                            plannedDurationSecs: item.proposedDurationMins * 60,
                            plannedLoad: item.proposedTss,
                            workoutSyntax:
                              item.proposedWorkoutSyntax ||
                              `Warmup\n- 10m 55%-68%\n\nMain Set\n- ${Math.max(
                                15,
                                item.proposedDurationMins - 20
                              )}m 72%-82%\n\nCooldown\n- 10m 50%-60%`,
                            description: item.reason,
                            replaceExistingDate: true,
                          });
                        }
                        setGitDiffAppliedToast(
                          `Committed ${targets.length} weekly schedule adjustment${
                            targets.length === 1 ? '' : 's'
                          } to your Training Plan.`
                        );
                        window.setTimeout(() => setGitDiffAppliedToast(null), 4500);
                      }}
                      className="ap-btn-primary px-3.5 text-xs cursor-pointer"
                    >
                      Apply Adjustments to Plan
                    </button>
                  </div>
                )}

                {gitDiffAppliedToast && (
                  <div className="rounded-full ap-status-prime px-3 py-1.5 text-xs font-medium">
                    {gitDiffAppliedToast}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Expandable Drawer 3: Scholastic / Collegiate Student-Athlete Check-In & Cross-Training Equivalence */}
          {isGuardrailsBarOpen &&
            (isStudentCheckInOpen || studentGuardrail.status !== 'CLEARED_FULL_WORKOUT') && (
            <FitnessCheckInAndCrossTrainingDrawer
              formId={formId}
              todayIso={todayIso}
              distanceUnit={distanceUnit}
              latestDay={latestDay}
              isStudentContext={isStudentContext}
              showNcaaCara={workspaceScope.showNcaaCara}
              showGrowthPlatePhv={workspaceScope.showGrowthPlatePhv}
              studentGuardrail={studentGuardrail}
              safeSportWatchReport={safeSportWatchReport}
              crossTrainEquiv={crossTrainEquiv}
              academicStress={academicStress}
              setAcademicStress={setAcademicStress}
              shinBoneSoreness={shinBoneSoreness}
              setShinBoneSoreness={setShinBoneSoreness}
              achillesSoreness={achillesSoreness}
              setAchillesSoreness={setAchillesSoreness}
              kneeGrowthPlateSoreness={kneeGrowthPlateSoreness}
              setKneeGrowthPlateSoreness={setKneeGrowthPlateSoreness}
              heelApophysisSoreness={heelApophysisSoreness}
              setHeelApophysisSoreness={setHeelApophysisSoreness}
              crossTrainModality={crossTrainModality}
              setCrossTrainModality={setCrossTrainModality}
              crossTrainMins={crossTrainMins}
              setCrossTrainMins={setCrossTrainMins}
              crossTrainRpe={crossTrainRpe}
              setCrossTrainRpe={setCrossTrainRpe}
              crossTrainToast={crossTrainToast}
              setCrossTrainToast={setCrossTrainToast}
              onSyncMorphedToCalendar={onSyncMorphedToCalendar}
            />
          )}
        </section>
      )}
    </div>
  );
};

export const FitnessHealthView = React.memo(FitnessHealthViewInner);
