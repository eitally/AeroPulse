import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Footprints,
  Sliders,
  Sparkles,
  Zap,
} from "./icons/PhosphorIcons";
import {
  AthleteProfile,
  DistanceUnit,
  OrthopedicLoadSummary,
  PlannedWorkoutEvent,
  SportCategory,
  StudentAthleteCheckIn,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import { ChartInfoTooltip } from './ChartInfoTooltip';
import { GhostDiffSkyline } from './charts/MicroGraphics';
import {
  type WearablePushTarget,
  exportWorkoutAsFit,
  pushWorkoutToWearable,
} from '../utils/workoutExportActions';
import {
  EffortZoneCode,
  ZONE_META,
  classifyZoneFromPct,
  parseWorkoutSteps,
} from '../utils/workoutParser';
import {
  evaluateRollingTrainingProductivity,
  getLocalDateIso,
} from '../physiology/trainingProductivityEngine';
import { evaluateOrthopedicInterference } from '../physiology/orthopedicEngine';
import { evaluateStudentAthleteGuardrail } from '../physiology/scholasticEngine';
import {
  buildTrackReadinessMorphedPrescription,
  computeLnRmssdReadiness,
} from '../physiology/trackReadinessMorphEngine';

export type MorphReadinessMode =
  | 'AUTO'
  | 'SUPERCOMPENSATION'
  | 'BALANCED'
  | 'CAUTION_PIVOT'
  | 'RECOVERY_FLUSH'
  | 'BONE_STRESS_STOP';

interface ReadinessMorphingCardProps {
  wellnessDays: UnifiedWellnessDay[];
  activities: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
  athleteProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  studentCheckIn?: StudentAthleteCheckIn;
  orthopedicSummary?: OrthopedicLoadSummary;
  defaultExpanded?: boolean;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  sportMode?: 'Cycling' | 'Running';
  onSportModeChange?: (sport: 'Cycling' | 'Running') => void;
  placementLabel?: string;
  onSyncMorphedToCalendar: (eventInput: {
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
  onOpenAthleteProfileModal: () => void;
  onOpenCoachWithPrompt: (prompt: string) => void;
}

interface SkylineStep {
  label: string;
  durationMins: number;
  pctFtp: number;
  targetWatts: number;
  targetPaceDisplay: string;
  targetWkg: string;
  hrCeilingBpm: number;
  zoneCode: EffortZoneCode;
  zoneName: string;
  zoneColor: string;
  diffBadge?: string;
}

function parseStepsToSkyline(
  syntax: string,
  activeFtp: number,
  profile: AthleteProfile,
  distanceUnit: DistanceUnit = 'mi'
): SkylineStep[] {
  const threshPace = profile.thresholdPaceSecsPerKm || 250;
  return parseWorkoutSteps(syntax, threshPace).map((parsed) => {
    const pctFtp = parsed.intensityPct;
    const targetWatts = Math.round((pctFtp / 100) * activeFtp);
    const derivedPaceSecsKm =
      parsed.targetPaceSecsPerKm ?? Math.round(threshPace / Math.max(0.55, pctFtp / 100));
    const targetPaceDisplay = formatThresholdPaceDisplay(derivedPaceSecsKm, distanceUnit);
    const targetWkg = (targetWatts / Math.max(35, profile.weightKg)).toFixed(2);
    const zInfo = classifyZoneFromPct(pctFtp, profile);
    return {
      label: parsed.label,
      durationMins: parsed.durationMins,
      pctFtp,
      targetWatts,
      targetPaceDisplay,
      targetWkg,
      hrCeilingBpm: zInfo.hrCeilingBpm,
      zoneCode: zInfo.code,
      zoneName: zInfo.name,
      zoneColor: zInfo.color,
    };
  });
}

function computeSummaryFromSkyline(steps: SkylineStep[]) {
  const totalMins = steps.reduce((acc, s) => acc + s.durationMins, 0);
  const weightedIfSquared =
    steps.reduce((acc, s) => acc + s.durationMins * Math.pow(s.pctFtp / 100, 2), 0) /
    Math.max(1, totalMins);
  const tss = Math.max(12, Math.round((totalMins / 60) * weightedIfSquared * 100));
  const ifVal = Number(Math.sqrt(weightedIfSquared).toFixed(2));
  return { totalMins, tss, ifVal };
}

function formatThresholdPaceDisplay(
  secsPerKm: number,
  distanceUnit: DistanceUnit
): string {
  const safeSecs = Math.max(150, secsPerKm || 255);
  const perUnit = distanceUnit === 'mi' ? Math.round(safeSecs * 1.609344) : Math.round(safeSecs);
  const mins = Math.floor(perUnit / 60);
  const secs = perUnit % 60;
  return `${mins}:${String(secs).padStart(2, '0')}/${distanceUnit}`;
}

export const ReadinessMorphingCard: React.FC<ReadinessMorphingCardProps> = ({
  wellnessDays,
  activities,
  plannedEvents,
  athleteProfile,
  distanceUnit,
  studentCheckIn,
  orthopedicSummary: providedOrthoSummary,
  defaultExpanded = true,
  isExpanded: controlledExpanded,
  onToggleExpand,
  sportMode: controlledSportMode,
  onSportModeChange,
  placementLabel = 'Morning Brief · Daily Prescription',
  onSyncMorphedToCalendar,
  onOpenAthleteProfileModal,
  onOpenCoachWithPrompt,
}) => {
  const [internalExpanded, setInternalExpanded] = useState<boolean>(defaultExpanded);
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;
  const handleToggleExpand = () => {
    if (onToggleExpand) {
      onToggleExpand();
    } else {
      setInternalExpanded((prev) => !prev);
    }
  };
  const todayIso = useMemo(() => getLocalDateIso(), []);

  const inferredSport = useMemo<'Cycling' | 'Running'>(() => {
    const todayPlanned = plannedEvents.find(
      (ev) =>
        (ev.date || '').slice(0, 10) === todayIso &&
        (ev.sportCategory === 'Running' || ev.sportCategory === 'Cycling')
    );
    if (todayPlanned?.sportCategory === 'Running' || todayPlanned?.sportCategory === 'Cycling') {
      return todayPlanned.sportCategory;
    }
    if (athleteProfile.primarySport === 'Running') return 'Running';
    if (athleteProfile.primarySport === 'Cycling') return 'Cycling';
    const runCount = activities.filter((a) => a.sportCategory === 'Running').length;
    const bikeCount = activities.filter((a) => a.sportCategory === 'Cycling').length;
    return runCount > bikeCount ? 'Running' : 'Cycling';
  }, [plannedEvents, todayIso, athleteProfile.primarySport, activities]);

  const [selectedMode, setSelectedMode] = useState<MorphReadinessMode>('AUTO');
  const [internalSportMode, setInternalSportMode] = useState<'Cycling' | 'Running'>(inferredSport);
  const [hasManualSport, setHasManualSport] = useState<boolean>(false);

  useEffect(() => {
    if (!hasManualSport && controlledSportMode === undefined) {
      setInternalSportMode(inferredSport);
    }
  }, [inferredSport, hasManualSport, controlledSportMode]);

  const sportMode = controlledSportMode ?? internalSportMode;
  useEffect(() => {
    if (sportMode === 'Cycling' && selectedMode === 'BONE_STRESS_STOP') {
      setSelectedMode('AUTO');
    }
  }, [sportMode, selectedMode]);

  const handleSelectSportMode = (nextSport: 'Cycling' | 'Running') => {
    setHasManualSport(true);
    if (onSportModeChange) {
      onSportModeChange(nextSport);
    } else {
      setInternalSportMode(nextSport);
    }
  };

  const inferredEnvMode = useMemo<'INDOOR' | 'OUTDOOR'>(() => {
    const todayPlanned = plannedEvents.find(
      (ev) => (ev.date || '').slice(0, 10) === todayIso && ev.sportCategory === sportMode
    );
    if (todayPlanned?.environmentPreference === 'INDOOR') return 'INDOOR';
    if (todayPlanned?.environmentPreference === 'OUTDOOR') return 'OUTDOOR';
    const recentMatching = activities.find((a) => a.sportCategory === sportMode);
    if (recentMatching?.environment === 'INDOOR') return 'INDOOR';
    return 'OUTDOOR';
  }, [plannedEvents, todayIso, sportMode, activities]);

  const [envMode, setEnvMode] = useState<'INDOOR' | 'OUTDOOR'>(inferredEnvMode);
  const [hasManualEnv, setHasManualEnv] = useState<boolean>(false);

  useEffect(() => {
    if (!hasManualEnv) {
      setEnvMode(inferredEnvMode);
    }
  }, [inferredEnvMode, hasManualEnv]);

  const [isSyncingCalendar, setIsSyncingCalendar] = useState<boolean>(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
  const exportMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const [syncedBanner, setSyncedBanner] = useState<{
    text: string;
    tone: 'ok' | 'warn';
  } | null>(null);

  useEffect(() => {
    if (!isExportMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsExportMenuOpen(false);
      }
    };
    const handleOutsidePointer = (event: MouseEvent) => {
      if (
        exportMenuContainerRef.current &&
        event.target instanceof Node &&
        !exportMenuContainerRef.current.contains(event.target)
      ) {
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleOutsidePointer);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleOutsidePointer);
    };
  }, [isExportMenuOpen]);

  // Latest morning wellness (honest zeros when uncalibrated — never invent fake readiness metrics)
  const latestWellness = useMemo(() => {
    if (wellnessDays.length === 0) {
      return {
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
        restingHR: athleteProfile.restingHr || 0,
        sleepSecs: 0,
        sleepScore: 0,
        weightKg: athleteProfile.weightKg || 70.0,
        readinessStatus: 'Optimal' as const,
        dailyLoad: 0,
      };
    }
    return wellnessDays[wellnessDays.length - 1];
  }, [wellnessDays, todayIso, athleteProfile]);

  // Most recent non-zero HRV & Sleep
  const recentHrvDay = useMemo(() => {
    for (let i = wellnessDays.length - 1; i >= 0; i--) {
      if (wellnessDays[i].hrvRMSSD > 0) return wellnessDays[i];
    }
    return latestWellness;
  }, [wellnessDays, latestWellness]);

  const recentSleepDay = useMemo(() => {
    for (let i = wellnessDays.length - 1; i >= 0; i--) {
      if (wellnessDays[i].sleepSecs > 0 || wellnessDays[i].sleepScore > 0) {
        return wellnessDays[i];
      }
    }
    return latestWellness;
  }, [wellnessDays, latestWellness]);

  // Most recent endurance workout (>20 mins) for Cardiac Decoupling trigger
  const lastEnduranceWorkout = useMemo(() => {
    return (
      activities.find(
        (a) =>
          a.movingTimeSecs >= 1200 &&
          (a.sportCategory === 'Cycling' || a.sportCategory === 'Running')
      ) || activities[0]
    );
  }, [activities]);

  const lastDecouplingPct = useMemo<number | null>(() => {
    if (
      lastEnduranceWorkout &&
      typeof lastEnduranceWorkout.aerobicDecouplingPct === 'number' &&
      lastEnduranceWorkout.aerobicDecouplingPct !== 0
    ) {
      return Number(lastEnduranceWorkout.aerobicDecouplingPct.toFixed(1));
    }
    return null;
  }, [lastEnduranceWorkout]);

  const todayPlannedEvent = useMemo(
    () =>
      plannedEvents.find(
        (ev) => (ev.date || '').slice(0, 10) === todayIso && ev.sportCategory === sportMode
      ),
    [plannedEvents, todayIso, sportMode]
  );

  const lnReadiness = useMemo(
    () =>
      computeLnRmssdReadiness(
        wellnessDays,
        athleteProfile.restingHr || 48,
        studentCheckIn
      ),
    [wellnessDays, athleteProfile.restingHr, studentCheckIn]
  );

  const studentGuardrail = useMemo(
    () => (studentCheckIn ? evaluateStudentAthleteGuardrail(studentCheckIn) : undefined),
    [studentCheckIn]
  );

  const orthoSummary = useMemo(
    () =>
      providedOrthoSummary ??
      evaluateOrthopedicInterference(activities, athleteProfile, plannedEvents, todayIso, {
        lowerLegSoreness: studentCheckIn
          ? Math.max(
              studentCheckIn.shinMetatarsalSoreness,
              studentCheckIn.achillesTendonSoreness
            )
          : undefined,
      }),
    [providedOrthoSummary, activities, athleteProfile, plannedEvents, todayIso, studentCheckIn]
  );

  // Evaluate Explainable Physiological & Track Spike Triggers
  const triggers = useMemo(() => {
    const hasHrv = recentHrvDay.hrvRMSSD > 0 || lnReadiness.hrv > 0;
    const hrvState: 'optimal' | 'caution' | 'strained' = !hasHrv
      ? 'optimal'
      : lnReadiness.hrvState === 'missing'
        ? 'optimal'
        : lnReadiness.hrvState;

    const hasSleep = recentSleepDay.sleepScore > 0 || recentSleepDay.sleepSecs > 0;
    const sleepScore = recentSleepDay.sleepScore || 0;
    const sleepHrs = (recentSleepDay.sleepSecs || 0) / 3600;
    const sleepState: 'optimal' | 'caution' | 'strained' = !hasSleep
      ? 'optimal'
      : (sleepScore > 0 && sleepScore < 62) || (sleepHrs > 0 && sleepHrs < 5.8)
        ? 'strained'
        : (sleepScore > 0 && sleepScore < 74) || (sleepHrs > 0 && sleepHrs < 6.6)
          ? 'caution'
          : 'optimal';

    const hasRhr = recentHrvDay.restingHR > 0;
    const baseRhr = athleteProfile.restingHr || recentHrvDay.restingHR;
    const rhrDelta = hasRhr ? recentHrvDay.restingHR - baseRhr : 0;
    const rhrState: 'optimal' | 'caution' | 'strained' = !hasRhr
      ? 'optimal'
      : rhrDelta >= 5
        ? 'strained'
        : rhrDelta >= 3
          ? 'caution'
          : 'optimal';

    const hasLoadHistory = wellnessDays.length > 0 || activities.length > 0;
    const tsb = latestWellness.tsb;
    const tsbState: 'optimal' | 'caution' | 'strained' = !hasLoadHistory
      ? 'optimal'
      : tsb < -28
        ? 'strained'
        : tsb < -18
          ? 'caution'
          : 'optimal';

    const decoupleState: 'optimal' | 'caution' | 'strained' =
      lastDecouplingPct === null
        ? 'optimal'
        : lastDecouplingPct > 6.5
          ? 'strained'
          : lastDecouplingPct > 4.8
            ? 'caution'
            : 'optimal';

    const spikeState: 'optimal' | 'caution' | 'strained' =
      orthoSummary.spikeGuardrailStatus === 'TRAINER_ONLY_48H_LOCK'
        ? 'strained'
        : orthoSummary.spikeGuardrailStatus === 'SPIKE_CAP_WARNING' ||
            orthoSummary.spikeRatio72h >= 0.85
          ? 'caution'
          : 'optimal';

    const strainedCount = [
      hrvState,
      sleepState,
      rhrState,
      tsbState,
      decoupleState,
      ...(sportMode === 'Running' ? [spikeState] : []),
    ].filter((s) => s === 'strained').length;
    const cautionCount = [
      hrvState,
      sleepState,
      rhrState,
      tsbState,
      decoupleState,
      ...(sportMode === 'Running' ? [spikeState] : []),
    ].filter((s) => s === 'caution').length;

    let autoMode: Exclude<MorphReadinessMode, 'AUTO'> = 'BALANCED';
    if (sportMode === 'Running' && studentGuardrail?.status === 'BONE_STRESS_STOP') {
      autoMode = 'BONE_STRESS_STOP';
    } else if (
      strainedCount >= 2 ||
      (hrvState === 'strained' && sleepState !== 'optimal')
    ) {
      autoMode = 'RECOVERY_FLUSH';
    } else if (
      strainedCount === 1 ||
      cautionCount >= 2 ||
      lnReadiness.parasympatheticSaturation ||
      (sportMode === 'Running' && orthoSummary.trainerOnly48hLockActive)
    ) {
      autoMode = 'CAUTION_PIVOT';
    } else if (
      hasHrv &&
      hasSleep &&
      !lnReadiness.parasympatheticSaturation &&
      lnReadiness.zScore30d >= 0.2 &&
      sleepScore >= 78 &&
      tsb >= -12 &&
      (lastDecouplingPct === null || lastDecouplingPct <= 4.0) &&
      (sportMode !== 'Running' || !orthoSummary.trainerOnly48hLockActive)
    ) {
      autoMode = 'SUPERCOMPENSATION';
    }

    const baseItems = [
      {
        id: 'hrv',
        label: 'HRV Trend',
        value:
          hasHrv && lnReadiness.lnRmssd !== null
            ? `${Math.round(recentHrvDay.hrvRMSSD || lnReadiness.hrv)}ms (${lnReadiness.zScore30d >= 0 ? '+' : ''}${lnReadiness.zScore30d.toFixed(1)} SD Ln rMSSD)`
            : 'Sync HRV (Ln rMSSD)',
        detail: hasHrv ? lnReadiness.hrvDetail : 'Awaiting Garmin / Intervals sync',
        state: hrvState,
      },
      {
        id: 'sleep',
        label: 'Sleep Score',
        value: hasSleep ? (sleepScore > 0 ? `Score ${sleepScore}` : `${sleepHrs.toFixed(1)}h`) : '—',
        detail: hasSleep ? `${sleepHrs.toFixed(1)}h duration` : 'No overnight sleep synced',
        state: sleepState,
      },
      {
        id: 'rhr',
        label: 'Resting HR vs Profile',
        value: hasRhr ? `${recentHrvDay.restingHR} bpm` : '— bpm',
        detail: hasRhr
          ? `${rhrDelta >= 0 ? `+${rhrDelta}` : rhrDelta} bpm vs ${baseRhr} bpm base`
          : 'Using profile baseline',
        state: rhrState,
      },
      {
        id: 'tsb',
        label: 'Form (TSB) & Load Ratio',
        value: hasLoadHistory ? `TSB ${tsb > 0 ? `+${tsb.toFixed(0)}` : tsb.toFixed(0)}` : 'TSB —',
        detail: hasLoadHistory
          ? `CTL ${latestWellness.ctl.toFixed(0)} · ATL ${latestWellness.atl.toFixed(0)}`
          : 'Sync workouts to build PMC',
        state: tsbState,
      },
      {
        id: 'decouple',
        label: 'Heart Rate Drift',
        value: lastDecouplingPct !== null ? `${lastDecouplingPct}% drift` : '—',
        detail:
          lastDecouplingPct !== null
            ? lastDecouplingPct <= 5
              ? '<5% Steady'
              : '>5% Drift Warning'
            : 'No 20m+ stream analyzed yet',
        state: decoupleState,
      },
    ];

    if (sportMode === 'Running') {
      baseItems.push({
        id: 'spike',
        label: orthoSummary.trainerOnly48hLockActive ? '48h Trainer Lock' : '72h Spike Load',
        value: orthoSummary.trainerOnly48hLockActive
          ? `${orthoSummary.spikedMeters72h}m (Trainers)`
          : `${orthoSummary.spikedMeters72h}/${orthoSummary.spikedMetersWeeklyCap}m`,
        detail:
          orthoSummary.trainerOnlyLockReason ||
          `72h SpikeRatio ${Math.round(orthoSummary.spikeRatio72h * 100)}% · 7d ${orthoSummary.spikedMeters7d}m`,
        state: spikeState,
      });
    }

    return {
      autoMode,
      items: baseItems,
    };
  }, [
    recentHrvDay,
    recentSleepDay,
    latestWellness,
    lastDecouplingPct,
    athleteProfile,
    wellnessDays.length,
    activities.length,
    lnReadiness,
    orthoSummary,
    sportMode,
    studentGuardrail,
  ]);

  const effectiveMode: Exclude<MorphReadinessMode, 'AUTO'> =
    selectedMode === 'AUTO' ? triggers.autoMode : selectedMode;

  // Active FTP from synced AthleteProfile (Indoor FTP for Virtual/Trainer, Outdoor FTP for Outdoor, Run FTP for Running)
  const activeFtp = useMemo(() => {
    if (sportMode === 'Running') {
      return athleteProfile.runFtp || 340;
    }
    return envMode === 'INDOOR'
      ? athleteProfile.indoorFtp || athleteProfile.ftp || 300
      : athleteProfile.ftp || 300;
  }, [sportMode, envMode, athleteProfile]);

  // Baseline / Scheduled Workout (uses today's plannedEvent if present, else 7-day Load Focus Gap-Filler)
  const rollingProductivity = useMemo(
    () =>
      evaluateRollingTrainingProductivity({
        activities,
        wellnessDays,
        athleteProfile,
        asOfDateIso: todayIso,
      }),
    [activities, wellnessDays, athleteProfile, todayIso]
  );

  const baselineWorkout = useMemo(() => {
    const todayPlanned = plannedEvents.find(
      (ev) => ev.date.slice(0, 10) === todayIso && ev.sportCategory === sportMode
    );
    if (todayPlanned && todayPlanned.workoutSyntax) {
      const steps = parseStepsToSkyline(
        todayPlanned.workoutSyntax,
        activeFtp,
        athleteProfile,
        distanceUnit
      );
      const summary = computeSummaryFromSkyline(steps);
      return {
        title: todayPlanned.name,
        sourceLabel: 'Scheduled on Calendar Today',
        syntax: todayPlanned.workoutSyntax,
        steps,
        ...summary,
      };
    }

    // Use 7-Day Rolling Load Focus Gap-Filling Prescription so workbench & hero match
    const gapRx = rollingProductivity.gapPrescription;
    const defaultSyntax =
      sportMode === 'Cycling'
        ? gapRx.workoutSyntaxCycling
        : gapRx.workoutSyntaxRunning;

    const steps = parseStepsToSkyline(
      defaultSyntax,
      activeFtp,
      athleteProfile,
      distanceUnit
    );
    const summary = computeSummaryFromSkyline(steps);
    return {
      title:
        sportMode === 'Cycling'
          ? gapRx.recommendedTitleCycling
          : gapRx.recommendedTitleRunning,
      sourceLabel: `7d Focus · ${gapRx.focusBadge}`,
      syntax: defaultSyntax,
      steps,
      ...summary,
    };
  }, [
    plannedEvents,
    todayIso,
    sportMode,
    activeFtp,
    athleteProfile,
    distanceUnit,
    rollingProductivity,
  ]);

  // Morphed Workout Prescription based on effectiveMode + synced AthleteProfile zones
  const morphedWorkout = useMemo(() => {
    if (sportMode === 'Running') {
      const trackRx = buildTrackReadinessMorphedPrescription({
        mode: effectiveMode,
        baselineTitle: baselineWorkout.title,
        baselineSyntax: baselineWorkout.syntax,
        plannedEvent: todayPlannedEvent,
        athleteProfile,
        distanceUnit,
        orthopedicSummary: orthoSummary,
        studentGuardrail,
        seasonPhase: todayPlannedEvent?.trackSpec?.phase,
      });
      const parsedSteps = parseStepsToSkyline(
        trackRx.workoutSyntax,
        activeFtp,
        athleteProfile,
        distanceUnit
      ).map((step) => ({
        ...step,
        diffBadge: trackRx.preservesFixedLapDistance
          ? `${trackRx.repDistanceMeters}m Mark`
          : undefined,
      }));
      const summary = computeSummaryFromSkyline(parsedSteps);
      const badgeTone =
        effectiveMode === 'BONE_STRESS_STOP' || effectiveMode === 'RECOVERY_FLUSH'
          ? 'ap-status-strained'
          : effectiveMode === 'CAUTION_PIVOT'
            ? 'ap-status-caution'
            : effectiveMode === 'SUPERCOMPENSATION'
              ? 'ap-status-prime'
              : 'ap-status-info';

      const projTomorrowTsbBaseline = Number(
        (
          latestWellness.ctl +
          (baselineWorkout.tss - latestWellness.ctl) / 42 -
          (latestWellness.atl + (baselineWorkout.tss - latestWellness.atl) / 7)
        ).toFixed(1)
      );
      const projTomorrowTsbMorphed = Number(
        (
          latestWellness.ctl +
          (summary.tss - latestWellness.ctl) / 42 -
          (latestWellness.atl + (summary.tss - latestWellness.atl) / 7)
        ).toFixed(1)
      );

      return {
        title: trackRx.title,
        badgeLabel: trackRx.badge,
        badgeTone,
        rationale: `${trackRx.rationale} Footwear: ${trackRx.footwearRecommendation}.`,
        syntax: trackRx.workoutSyntax,
        steps: parsedSteps,
        ...summary,
        tssDelta: summary.tss - baselineWorkout.tss,
        minsDelta: summary.totalMins - baselineWorkout.totalMins,
        projTomorrowTsbBaseline,
        projTomorrowTsbMorphed,
      };
    }

    let morphedTitle = baselineWorkout.title;
    let rationale = '';
    let badgeLabel = '';
    let badgeTone = '';
    let morphedLines: { line: string; diffBadge?: string }[] = [];

    if (effectiveMode === 'SUPERCOMPENSATION') {
      morphedTitle = `${baselineWorkout.title} (+Supercompensation Surge)`;
      badgeLabel = 'Optimal Readiness · +5% Progressive Overload';
      badgeTone = 'ap-status-prime';
      const decouplingNote =
        lastDecouplingPct !== null
          ? `and last workout decoupling was ${lastDecouplingPct}% (<5%)`
          : 'and aerobic drift is well controlled';
      rationale = `Your overnight HRV (${recentHrvDay.hrvRMSSD} ms) is above baseline, Sleep Score is ${recentSleepDay.sleepScore}, ${decouplingNote}. Work intervals are nudged +3% FTP (${Math.round(activeFtp * 1.03)}W ceiling) to capitalize on supercompensation.`;

      const hasHighWorkStep = baselineWorkout.steps.some((s) => s.pctFtp >= 88);
      morphedLines = baselineWorkout.steps.map((s) => {
        if (s.pctFtp >= 88 || (!hasHighWorkStep && s.pctFtp >= 65)) {
          const boostedPct = Math.min(122, s.pctFtp + 3);
          const cleanLabel = s.label
            .replace(/\d{2,3}\s*%/, `${boostedPct}%`)
            .replace(/^\d+\s*(m|min|mins)\s*/i, '');
          return {
            line: `- ${s.durationMins + (hasHighWorkStep ? 1 : 3)}m ${boostedPct}% FTP ${cleanLabel.replace(/^\d+%\s*FTP\s*/i, '')}`,
            diffBadge: `+3% FTP · +${hasHighWorkStep ? 1 : 3}m`,
          };
        }
        return { line: `- ${s.label}` };
      });
    } else if (effectiveMode === 'BALANCED') {
      morphedTitle = `${baselineWorkout.title} (Zone-Calibrated)`;
      badgeLabel = 'Balanced Readiness · 100% Target Prescription';
      badgeTone = 'ap-status-info';
      rationale = `Autonomic markers are stable within your 7-day corridor (HRV ${recentHrvDay.hrvRMSSD} ms, RHR ${recentHrvDay.restingHR} bpm) and Form is ${latestWellness.tsb.toFixed(0)}. Execute the full baseline interval progression calibrated to your ${envMode === 'INDOOR' ? 'Indoor/Virtual' : 'Outdoor'} FTP (${activeFtp}W) and LTHR (${athleteProfile.lthr} bpm).`;

      morphedLines = baselineWorkout.steps.map((s) => ({
        line: `- ${s.label}`,
        diffBadge: 'On Target',
      }));
    } else if (effectiveMode === 'CAUTION_PIVOT') {
      const ssMidPct = Math.round(
        ((athleteProfile.sweetSpotMinPct || 84) + (athleteProfile.sweetSpotMaxPct || 94)) / 2
      );
      morphedTitle =
        sportMode === 'Cycling'
          ? `3x10m Sweet Spot Pivot (${ssMidPct}% FTP)`
          : `3x8m Sub-Threshold Tempo Cruise`;
      badgeLabel = 'Autonomic Caution · Morphed Z5/Z4 → Z3 Sweet Spot';
      badgeTone = 'ap-status-caution';
      rationale = `Physiological caution detected (Sleep Score ${recentSleepDay.sleepScore} / HRV ${recentHrvDay.hrvRMSSD} ms). High-strain Z5 VO2max & suprathreshold blocks have been morphed into controlled Z3 Sweet Spot intervals (${Math.round((ssMidPct / 100) * activeFtp)}W, HR capped ≤${athleteProfile.hrZones[2]?.maxBpm || athleteProfile.lthr - 6} bpm) to stimulate aerobic enzyme density without sympathetic overreaching.`;

      morphedLines = [
        { line: `- 12m 56% FTP Smooth Warmup`, diffBadge: 'Z1 Warmup' },
        {
          line: `- 10m ${ssMidPct}% FTP Sweet Spot Block 1`,
          diffBadge: 'Morphed Z4 → Z3',
        },
        { line: `- 4m 54% FTP Active Recovery`, diffBadge: '+1m Recovery' },
        {
          line: `- 10m ${ssMidPct}% FTP Sweet Spot Block 2`,
          diffBadge: 'Morphed Z5 → Z3',
        },
        { line: `- 4m 54% FTP Active Recovery`, diffBadge: '+1m Recovery' },
        {
          line: `- 10m ${ssMidPct - 2}% FTP Sweet Spot Block 3`,
          diffBadge: 'HR Cap Z3',
        },
        { line: `- 10m 52% FTP Easy Cooldown`, diffBadge: 'Z1 Flush' },
      ];
    } else {
      // RECOVERY_FLUSH
      morphedTitle =
        sportMode === 'Cycling'
          ? '45m Z1/Z2 Autonomic Parasympathetic Flush'
          : '35m Z1/Z2 Easy Parasympathetic Recovery Jog';
      badgeLabel = 'Autonomic Strain · Morphed to Z1/Z2 Recovery Flush';
      badgeTone = 'ap-status-strained';
      rationale = `Autonomic strain protection triggered: high-intensity intervals are replaced with a strictly capped Z1/Z2 parasympathetic flush (≤65% FTP / ${Math.round(activeFtp * 0.65)}W, HR ≤${athleteProfile.hrZones[1]?.maxBpm || Math.round(athleteProfile.lthr * 0.84)} bpm) to accelerate vagal rebound while preserving aerobic volume.`;

      morphedLines = [
        { line: `- 10m 50% FTP Easy Spin Warmup`, diffBadge: 'Z1 Recovery' },
        {
          line: `- 25m 64% FTP Z2 Aerobic Capillary Flush`,
          diffBadge: 'Morphed Z4/Z5 → Z2',
        },
        { line: `- 10m 48% FTP Parasympathetic Cooldown`, diffBadge: 'Z1 Flush' },
      ];
    }

    const syntax = morphedLines.map((m) => m.line).join('\n');
    const parsedSteps = parseStepsToSkyline(
      syntax,
      activeFtp,
      athleteProfile,
      distanceUnit
    ).map(
      (step, idx) => ({
        ...step,
        diffBadge: morphedLines[idx]?.diffBadge,
      })
    );
    const summary = computeSummaryFromSkyline(parsedSteps);

    // Projected tomorrow TSB for Baseline vs Morphed
    const projTomorrowTsbBaseline = Number(
      (
        latestWellness.ctl +
        (baselineWorkout.tss - latestWellness.ctl) / 42 -
        (latestWellness.atl + (baselineWorkout.tss - latestWellness.atl) / 7)
      ).toFixed(1)
    );
    const projTomorrowTsbMorphed = Number(
      (
        latestWellness.ctl +
        (summary.tss - latestWellness.ctl) / 42 -
        (latestWellness.atl + (summary.tss - latestWellness.atl) / 7)
      ).toFixed(1)
    );

    return {
      title: morphedTitle,
      badgeLabel,
      badgeTone,
      rationale,
      syntax,
      steps: parsedSteps,
      ...summary,
      tssDelta: summary.tss - baselineWorkout.tss,
      minsDelta: summary.totalMins - baselineWorkout.totalMins,
      projTomorrowTsbBaseline,
      projTomorrowTsbMorphed,
    };
  }, [
    effectiveMode,
    baselineWorkout,
    todayPlannedEvent,
    recentHrvDay,
    recentSleepDay,
    lastDecouplingPct,
    activeFtp,
    athleteProfile,
    sportMode,
    envMode,
    distanceUnit,
    orthoSummary,
    studentGuardrail,
    latestWellness,
  ]);

  const sportCalibrationLabel =
    sportMode === 'Running'
      ? `LT2 ${formatThresholdPaceDisplay(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)} · LTHR ${athleteProfile.runLthr || athleteProfile.lthr}bpm`
      : `${envMode === 'INDOOR' ? 'Indoor' : 'Outdoor'} FTP ${activeFtp}W · LTHR ${athleteProfile.lthr}bpm`;

  const handleSyncToIntervalsCalendar = async () => {
    setIsSyncingCalendar(true);
    setSyncedBanner(null);
    try {
      await onSyncMorphedToCalendar({
        date: todayIso,
        name: morphedWorkout.title,
        sportCategory: sportMode,
        environmentPreference: envMode,
        plannedDurationSecs: morphedWorkout.totalMins * 60,
        plannedLoad: morphedWorkout.tss,
        workoutSyntax: morphedWorkout.syntax,
        description: `${morphedWorkout.rationale} [Calibrated to ${sportCalibrationLabel}]`,
        replaceExistingDate: true,
      });
      setSyncedBanner({
        text: `Saved "${morphedWorkout.title}" (${morphedWorkout.tss} TSS) to your Plan for ${todayIso}.`,
        tone: 'ok',
      });
      window.setTimeout(() => setSyncedBanner(null), 6500);
    } finally {
      setIsSyncingCalendar(false);
    }
  };

  const handleDownloadZwo = () => {
    const xmlSteps = morphedWorkout.steps
      .map((s) => {
        const durSecs = s.durationMins * 60;
        const powerDec = (s.pctFtp / 100).toFixed(2);
        return `    <SteadyState Duration="${durSecs}" Power="${powerDec}" />`;
      })
      .join('\n');

    const zwoContent = `<?xml version="1.0" encoding="UTF-8"?>
<workout_file>
  <author>MeetReady Readiness Engine</author>
  <name>${morphedWorkout.title.replace(/[<>&"]/g, '')}</name>
  <description>${morphedWorkout.rationale.replace(/[<>&"]/g, '')} (${sportCalibrationLabel})</description>
  <sportType>${sportMode === 'Cycling' ? 'bike' : 'run'}</sportType>
  <workout>
${xmlSteps}
  </workout>
</workout_file>`;

    const blob = new Blob([zwoContent], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${todayIso}-${morphedWorkout.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.zwo`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadErg = () => {
    let elapsedMins = 0;
    const dataLines: string[] = [];
    for (const s of morphedWorkout.steps) {
      dataLines.push(`${elapsedMins.toFixed(2)}\t${s.targetWatts}`);
      elapsedMins += s.durationMins;
      dataLines.push(`${elapsedMins.toFixed(2)}\t${s.targetWatts}`);
    }

    const ergContent = `[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = ${morphedWorkout.title} (Calibrated to ${activeFtp}W FTP)
FILE NAME = ${todayIso}-thresh.erg
FTP = ${activeFtp}
MINUTES WATTS
[END COURSE HEADER]
[COURSE DATA]
${dataLines.join('\n')}
[END COURSE DATA]`;

    const blob = new Blob([ergContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${todayIso}-${morphedWorkout.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.erg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadFit = () => {
    exportWorkoutAsFit({
      name: morphedWorkout.title,
      sport: sportMode,
      workoutSyntax: morphedWorkout.syntax,
      ftpWatts: activeFtp,
      lthrBpm: sportMode === 'Running' ? athleteProfile.runLthr || athleteProfile.lthr : athleteProfile.lthr,
      thresholdPaceSecsPerKm: athleteProfile.thresholdPaceSecsPerKm,
      dateIso: todayIso,
    });
  };

  const handlePushToWatch = async (target: WearablePushTarget) => {
    setIsSyncingCalendar(true);
    setSyncedBanner(null);
    try {
      const res = await pushWorkoutToWearable(target, {
        name: morphedWorkout.title,
        sport: sportMode,
        workoutSyntax: morphedWorkout.syntax,
        description: `${morphedWorkout.rationale} [Calibrated to ${sportCalibrationLabel}]`,
        ftpWatts: sportMode === 'Cycling' ? activeFtp : undefined,
        lthrBpm:
          sportMode === 'Running'
            ? athleteProfile.runLthr || athleteProfile.lthr
            : athleteProfile.lthr,
        thresholdPaceSecsPerKm: athleteProfile.thresholdPaceSecsPerKm,
        dateIso: todayIso,
      });
      setSyncedBanner({
        text: res.message,
        tone: res.pushed ? 'ok' : 'warn',
      });
      window.setTimeout(() => setSyncedBanner(null), 7000);
    } finally {
      setIsSyncingCalendar(false);
    }
  };

  return (
    <section className="relative rounded-xl liquid-glass overflow-hidden">
      {/* Signature 3px MeetReady Top Rail */}
      <div className="absolute top-0 left-0 right-0 h-[3px] ap-brand-hairline pointer-events-none" />

      {/* Top Bar: Collapsible Summary Header */}
      <div
        className={`relative px-4 sm:px-5 py-3 bg-[#FAF8F4] dark:bg-ap-carbon ${
          isExpanded ? 'border-b border-[var(--ap-card-border)]' : ''
        } flex flex-wrap items-center justify-between gap-3`}
      >
        <div className="flex flex-wrap items-center gap-2 select-none">
          <button
            type="button"
            data-testid="collapse-today-workout-btn"
            aria-expanded={isExpanded}
            onClick={handleToggleExpand}
            className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-3.5 !py-1 text-2xs font-bold tracking-wide uppercase cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isExpanded ? `${placementLabel} · Compact` : placementLabel}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 ml-0.5 opacity-85" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 ml-0.5 opacity-85" />
            )}
          </button>

          {!isExpanded && (
            <button
              type="button"
              onClick={handleToggleExpand}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[32px] text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk"
            >
              <span>{morphedWorkout.title}</span>
              <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                · {morphedWorkout.totalMins}m · {morphedWorkout.tss} TSS
              </span>
            </button>
          )}

          <div onClick={(e) => e.stopPropagation()}>
            <ChartInfoTooltip
              title="Adaptive Daily Workout Prescription"
              subtitle={
                sportMode === 'Running'
                  ? '30d Ln rMSSD, Spike Exposure & Fixed-Oval Track Prescription'
                  : 'Closed-Loop Autonomic & Zone-Calibrated Prescription'
              }
              whatItMeasures={
                sportMode === 'Running'
                  ? 'Evaluates 30-day natural-log rMSSD z-score (with vagal saturation guard), Sleep Score, RHR delta, Form/TSB, last workout Decoupling %, and 72h spiked-meter exposure against your track Speed Reserve zones.'
                  : 'Evaluates daily physiological signals (30d Ln rMSSD, Sleep Score, Resting HR delta, Form/TSB, and last workout Cardiac Decoupling %) against your synced Power and HR zones to dynamically adapt today’s scheduled workout.'
              }
              benchmarks={
                sportMode === 'Running'
                  ? 'Optimal: positive Ln rMSSD z-score & clear 48h spike gate (Closing Cutdown). Caution: saturated vagal state or active 48h spike lock (CV + 60s Float or Peak Volume Trim). Strain / Bone Watch: Grass Fartlek or 0% axial Aqua Jog.'
                  : 'Optimal Supercompensation: HRV >= +2ms vs baseline & Sleep >= 78 (+3% FTP progression). Caution Pivot: Z3 Sweet Spot interval pivot. Strain Recovery: Z1/Z2 parasympathetic flush (<= 65% FTP).'
              }
              liveStatus={{
                label: `${morphedWorkout.title} · ${morphedWorkout.tss} TSS (${morphedWorkout.tssDelta >= 0 ? `+${morphedWorkout.tssDelta}` : morphedWorkout.tssDelta} vs baseline)`,
                state:
                  effectiveMode === 'BONE_STRESS_STOP' ||
                  effectiveMode === 'RECOVERY_FLUSH' ||
                  effectiveMode === 'CAUTION_PIVOT'
                    ? 'warning'
                    : 'optimal',
                interpretation: morphedWorkout.rationale,
              }}
              coachingAction="Expand the card to compare the scheduled vs. adapted Effort Zone Skylines, save to calendar, or export Garmin .FIT / .ZWO workouts."
            />
          </div>
        </div>

        {isExpanded && (
          <div className="flex flex-wrap items-center gap-2">
            {/* Live Synced Athlete Profile & Zones Trigger Button */}
            <button
              type="button"
              onClick={onOpenAthleteProfileModal}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1 text-2xs font-mono cursor-pointer"
              title="Inspect or edit Athlete Profile, Thresholds & 7-Zone Tables"
            >
              <Sliders className="w-3 h-3 ap-text-brand" />
              {sportMode === 'Running' ? (
                <>
                  <span>
                    LT2{' '}
                    <strong className="ap-text-brand">
                      {formatThresholdPaceDisplay(
                        athleteProfile.thresholdPaceSecsPerKm,
                        distanceUnit
                      )}
                    </strong>
                  </span>
                  <span className="opacity-40">·</span>
                  <span>LTHR {athleteProfile.runLthr || athleteProfile.lthr}bpm</span>
                </>
              ) : (
                <>
                  <span>
                    {envMode === 'INDOOR' ? 'Indoor' : 'Outdoor'} FTP{' '}
                    <strong className="ap-text-brand">{activeFtp}W</strong>
                  </span>
                  <span className="opacity-40">·</span>
                  <span>LTHR {athleteProfile.lthr}bpm</span>
                </>
              )}
              {!athleteProfile.safeSportHideWeight && (
                <>
                  <span className="opacity-40">·</span>
                  <span>
                    {distanceUnit === 'mi'
                      ? `${(athleteProfile.weightKg * 2.20462).toFixed(1)} lbs`
                      : `${athleteProfile.weightKg.toFixed(1)} kg`}
                  </span>
                </>
              )}
            </button>

            {/* Sport & Modality Toggle */}
            <div className="mr-pill-group">
              <button
                type="button"
                aria-pressed={sportMode === 'Cycling' && envMode === 'INDOOR'}
                onClick={() => {
                  handleSelectSportMode('Cycling');
                  setHasManualEnv(true);
                  setEnvMode('INDOOR');
                }}
                className="mr-pill-btn !min-h-[44px] sm:!min-h-[30px]"
              >
                <Bike className="w-3 h-3" />
                <span>Virtual Bike</span>
              </button>
              <button
                type="button"
                aria-pressed={sportMode === 'Cycling' && envMode === 'OUTDOOR'}
                onClick={() => {
                  handleSelectSportMode('Cycling');
                  setHasManualEnv(true);
                  setEnvMode('OUTDOOR');
                }}
                className="mr-pill-btn !min-h-[44px] sm:!min-h-[30px]"
              >
                <Bike className="w-3 h-3" />
                <span>Outdoor Bike</span>
              </button>
              <button
                type="button"
                aria-pressed={sportMode === 'Running'}
                onClick={() => {
                  handleSelectSportMode('Running');
                  setHasManualEnv(true);
                  setEnvMode('OUTDOOR');
                }}
                className="mr-pill-btn !min-h-[44px] sm:!min-h-[30px]"
              >
                <Footprints className="w-3 h-3" />
                <span>Run</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Expandable Body: Triggers Strip + Side-by-Side Original vs Morphed Effort Zone Skylines + Action Bar */}
      {isExpanded && (
        <div className="space-y-4 pb-5">
          {/* Explainable Physiological Triggers Strip */}
          <div className="px-4 sm:px-5 py-2.5 bg-[var(--mr-wb-inset)]/40 border-b border-[var(--mr-wb-hairline)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xs font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Why It Adapted:
              </span>
              {triggers.items.map((t) => {
                const pillClass =
                  t.state === 'optimal'
                    ? 'ap-status-prime'
                    : t.state === 'caution'
                      ? 'ap-status-caution'
                      : 'ap-status-strained';
                return (
                  <div
                    key={t.id}
                    data-testid={t.id === 'spike' ? 'readiness-spike-trigger' : undefined}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-2xs ${pillClass}`}
                    title={`${t.label}: ${t.value} (${t.detail})`}
                  >
                    <span className="font-semibold">{t.label.split(' ')[0]}:</span>
                    <span className="font-mono font-bold tabular-nums">{t.value}</span>
                    <span className="opacity-75 text-2xs hidden sm:inline">({t.detail})</span>
                  </div>
                );
              })}
            </div>

            {/* Readiness State Simulator Switcher */}
            <div className="flex flex-wrap items-center gap-1.5 text-2xs">
              <span className="text-2xs text-ap-muted dark:text-ap-muted-dark font-medium hidden xl:inline">
                Mode:
              </span>
              <div className="mr-pill-group flex-wrap">
                {(sportMode === 'Running'
                  ? ([
                      { id: 'AUTO', label: 'Auto' },
                      { id: 'SUPERCOMPENSATION', label: 'Cutdown' },
                      { id: 'BALANCED', label: '100%' },
                      { id: 'CAUTION_PIVOT', label: 'CV Pivot' },
                      { id: 'RECOVERY_FLUSH', label: 'Grass Flush' },
                      { id: 'BONE_STRESS_STOP', label: 'Bone Stop' },
                    ] as const)
                  : ([
                      { id: 'AUTO', label: 'Auto' },
                      { id: 'SUPERCOMPENSATION', label: 'Push (+5%)' },
                      { id: 'BALANCED', label: '100%' },
                      { id: 'CAUTION_PIVOT', label: 'Sweet Spot Pivot' },
                      { id: 'RECOVERY_FLUSH', label: 'Z1/Z2 Flush' },
                    ] as const)
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={selectedMode === m.id}
                    data-testid={`readiness-mode-${m.id.toLowerCase()}`}
                    onClick={() => setSelectedMode(m.id)}
                    className="mr-pill-btn !min-h-[44px] sm:!min-h-[30px]"
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-5 space-y-4">
          {/* Side-by-Side Comparison Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* LEFT PANEL: ORIGINAL / SCHEDULED WORKOUT SKYLINE */}
            <div className="hidden lg:flex rounded-2xl bg-[var(--mr-wb-inset)]/70 p-4 flex-col justify-between space-y-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                      {baselineWorkout.title}
                    </h3>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--mr-wb-surface)] text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      {baselineWorkout.sourceLabel}
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums text-xs shrink-0">
                    <div className="font-bold text-ap-ink dark:text-ap-chalk">
                      {baselineWorkout.totalMins}m · {baselineWorkout.tss} TSS
                    </div>
                    <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                      IF {baselineWorkout.ifVal} · Next TSB{' '}
                      {morphedWorkout.projTomorrowTsbBaseline > 0
                        ? `+${morphedWorkout.projTomorrowTsbBaseline}`
                        : morphedWorkout.projTomorrowTsbBaseline}
                    </div>
                  </div>
                </div>

                {/* Original Effort Zone Skyline */}
                <div className="rounded-xl bg-[var(--mr-wb-surface)] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                    <span>Baseline Effort Zone Skyline</span>
                    <span>
                      {sportMode === 'Running'
                        ? `LT2 ${formatThresholdPaceDisplay(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)}`
                        : `FTP ${activeFtp}W`}
                    </span>
                  </div>
                  <div className="relative h-16 w-full flex items-end gap-0.5 pt-1">
                    {baselineWorkout.steps.map((s, idx) => (
                      <div
                        key={idx}
                        style={{
                          flex: s.durationMins,
                          height: `${ZONE_META[s.zoneCode].heightPct}%`,
                          backgroundColor: s.zoneColor,
                        }}
                        className="rounded-t-[2px] opacity-85 hover:opacity-100 transition-opacity"
                        title={
                          sportMode === 'Running'
                            ? `${s.label} — ${s.durationMins}m @ ${s.targetPaceDisplay} (${s.pctFtp}% Pace, ${s.zoneCode})`
                            : `${s.label} — ${s.durationMins}m @ ${s.targetWatts}W (${s.pctFtp}% threshold, ${s.zoneCode})`
                        }
                      />
                    ))}
                    <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0D9488]/75" />
                  </div>
                </div>

                {/* Compact Step List */}
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {baselineWorkout.steps.map((s, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 text-2xs px-2.5 py-1.5 rounded-xl bg-[var(--mr-wb-surface)]/80"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: s.zoneColor }}
                        />
                        <span className="font-mono font-bold text-ap-ink dark:text-ap-chalk">
                          {s.zoneCode}
                        </span>
                        <span className="truncate text-ap-muted dark:text-ap-muted-dark">
                          {s.label}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark shrink-0">
                        {sportMode === 'Running' ? s.targetPaceDisplay : `${s.targetWatts}W`} · ≤
                        {s.hrCeilingBpm}bpm
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* RIGHT PANEL: READINESS-MORPHED WORKOUT SKYLINE */}
            <div className="rounded-2xl bg-emerald-500/[0.06] dark:bg-emerald-500/[0.09] p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                      {morphedWorkout.title}
                    </h3>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full ap-status-prime text-2xs font-mono font-semibold">
                      <Zap className="w-3 h-3" />
                      <span>Adapted Prescription</span>
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums text-xs shrink-0">
                    <div className="font-bold ap-ink-emerald">
                      {morphedWorkout.totalMins}m · {morphedWorkout.tss} TSS{' '}
                      <span className="text-2xs px-2 py-0.5 rounded-full ap-status-prime">
                        {morphedWorkout.tssDelta >= 0
                          ? `+${morphedWorkout.tssDelta}`
                          : morphedWorkout.tssDelta}{' '}
                        TSS
                      </span>
                    </div>
                    <div className="text-2xs text-emerald-900/75 dark:text-emerald-200/80">
                      IF {morphedWorkout.ifVal} · Next TSB{' '}
                      <strong className="ap-ink-emerald">
                        {morphedWorkout.projTomorrowTsbMorphed > 0
                          ? `+${morphedWorkout.projTomorrowTsbMorphed}`
                          : morphedWorkout.projTomorrowTsbMorphed}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Mobile/Tablet Unified Ghost-Overlay Diff Skyline (dashed scheduled vs adapted fill) */}
                <div className="lg:hidden rounded-xl bg-[var(--mr-wb-surface)] p-2.5 space-y-1">
                  <div className="flex items-center justify-between text-2xs font-mono ap-ink-emerald">
                    <span>Baseline (Dashed) vs Adapted (Z1–Z6+)</span>
                    <span>
                      {baselineWorkout.tss} → {morphedWorkout.tss} TSS
                    </span>
                  </div>
                  <GhostDiffSkyline
                    baselineHeightsPct={baselineWorkout.steps.map(
                      (s) => ZONE_META[s.zoneCode].heightPct
                    )}
                    morphedBars={morphedWorkout.steps.map((s) => ({
                      heightPct: ZONE_META[s.zoneCode].heightPct,
                      zoneCode: s.zoneCode,
                      label: s.label,
                    }))}
                  />
                </div>

                {/* Morphed Effort Zone Skyline */}
                <div className="rounded-xl bg-[var(--mr-wb-surface)] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-2xs font-mono ap-ink-emerald">
                    <span>Adapted Effort Zone Skyline (Z1–Z6+)</span>
                    <span>
                      {sportMode === 'Running'
                        ? `LT2 ${formatThresholdPaceDisplay(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)}`
                        : `${envMode === 'INDOOR' ? 'Virtual' : 'Outdoor'} FTP ${activeFtp}W${
                            !athleteProfile.safeSportHideWeight
                              ? ` · ${(activeFtp / Math.max(35, athleteProfile.weightKg)).toFixed(2)} W/kg`
                              : ''
                          }`}
                    </span>
                  </div>
                  <div className="relative h-16 w-full flex items-end gap-0.5 pt-1">
                    {morphedWorkout.steps.map((s, idx) => (
                      <div
                        key={idx}
                        style={{
                          flex: s.durationMins,
                          height: `${ZONE_META[s.zoneCode].heightPct}%`,
                          backgroundColor: s.zoneColor,
                        }}
                        className="rounded-t-[2px] transition-all"
                        title={
                          sportMode === 'Running'
                            ? `${s.label} — ${s.durationMins}m @ ${s.targetPaceDisplay} (${s.pctFtp}% Pace, ≤${s.hrCeilingBpm} bpm)`
                            : `${s.label} — ${s.durationMins}m @ ${s.targetWatts}W (${s.pctFtp}% threshold, ≤${s.hrCeilingBpm} bpm)`
                        }
                      />
                    ))}
                    <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0D9488]" />
                  </div>
                </div>

                {/* Morphed Step List with Diff Badges */}
                <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {morphedWorkout.steps.map((s, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 text-2xs px-2.5 py-1.5 rounded-xl bg-[var(--mr-wb-surface)]/90"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: s.zoneColor }}
                        />
                        <span className="font-mono font-bold text-ap-ink dark:text-ap-chalk">
                          {s.zoneCode}
                        </span>
                        <span className="truncate text-ap-ink dark:text-ap-chalk font-medium">
                          {s.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                        {s.diffBadge && (
                          <span className="text-2xs px-2 py-0.5 rounded-full ap-status-info font-semibold">
                            {s.diffBadge}
                          </span>
                        )}
                        <span className="font-bold ap-ink-emerald">
                          {sportMode === 'Running' ? s.targetPaceDisplay : `${s.targetWatts}W`}
                        </span>
                        <span className="ap-ink-rose text-2xs">
                          ≤{s.hrCeilingBpm}bpm
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Action & Export Bar (1 Primary 44px CTA + Secondary Export Menu) */}
          {syncedBanner && (
            <div
              role="status"
              data-testid="readiness-synced-banner"
              className={`rounded-full px-3.5 py-2 text-xs font-medium flex items-center gap-2 ${
                syncedBanner.tone === 'warn' ? 'ap-status-caution' : 'ap-status-prime'
              }`}
            >
              {syncedBanner.tone === 'warn' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <Check className="w-4 h-4 shrink-0" />
              )}
              <span>{syncedBanner.text}</span>
            </div>
          )}
          <div className="pt-3 border-t border-[var(--mr-wb-hairline)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleSyncToIntervalsCalendar}
                disabled={isSyncingCalendar}
                className="ap-btn-primary disabled:opacity-60 px-5 text-xs sm:text-sm cursor-pointer"
              >
                <CalendarCheck className="w-4 h-4" />
                <span>
                  {isSyncingCalendar
                    ? 'Saving & Syncing...'
                    : 'Save & Sync to Calendar'}
                </span>
              </button>

              <div ref={exportMenuContainerRef} className="relative">
                <button
                  type="button"
                  onClick={() => setIsExportMenuOpen((prev) => !prev)}
                  aria-expanded={isExportMenuOpen}
                  aria-haspopup="menu"
                  className="ap-btn-secondary px-3.5 text-xs sm:text-sm cursor-pointer"
                >
                  <Download className="w-4 h-4 ap-text-brand" />
                  <span>Export &amp; Device Push</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-75" />
                </button>

                {isExportMenuOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 bottom-full mb-2 w-64 rounded-2xl liquid-glass border border-[var(--mr-wb-hairline)] p-1.5 shadow-xl z-40 space-y-0.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        void handlePushToWatch('garmin');
                      }}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-full text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Zap className="w-3.5 h-3.5 ap-text-brand" />
                        Push to Garmin (Partner OAuth)
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="readiness-wahoo-push"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        void handlePushToWatch('wahoo');
                      }}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-full text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Zap className="w-3.5 h-3.5 ap-ink-sky" />
                        Push to Wahoo ELEMNT
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        void handlePushToWatch('coros');
                      }}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-full text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Zap className="w-3.5 h-3.5 ap-ink-vermilion" />
                        Push to COROS Watch
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        void handlePushToWatch('intervals');
                      }}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-full text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Zap className="w-3.5 h-3.5 ap-ink-emerald" />
                        Push via Intervals.icu Bridge
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        handleDownloadFit();
                      }}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-full text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Download className="w-3.5 h-3.5 text-[#0D9488]" />
                        Download Garmin .FIT Binary
                      </span>
                      <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">.FIT</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        handleDownloadZwo();
                      }}
                      className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-full text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Download className="w-3.5 h-3.5 text-[#EA580C]" />
                        Download Structured Workout
                      </span>
                      <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">.ZWO</span>
                    </button>
                    {sportMode === 'Cycling' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          handleDownloadErg();
                        }}
                        className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-full text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Download className="w-3.5 h-3.5 text-[#7C3AED]" />
                          Download Smart Trainer ERG
                        </span>
                        <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">{activeFtp}W</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onOpenCoachWithPrompt(
                  sportMode === 'Running'
                    ? `Explain today's adapted track workout ("${morphedWorkout.title}", ${morphedWorkout.tss} TSS) given my 30d Ln rMSSD (${lnReadiness.hrvDetail}), 72h spiked exposure (${orthoSummary.spikedMeters72h}m / cap ${orthoSummary.spikedMetersWeeklyCap}m), Form (TSB ${latestWellness.tsb.toFixed(1)}), LT2 (${formatThresholdPaceDisplay(athleteProfile.thresholdPaceSecsPerKm, distanceUnit)}), and LTHR (${athleteProfile.runLthr || athleteProfile.lthr} bpm).`
                    : `Explain today's readiness-morphed workout ("${morphedWorkout.title}", ${morphedWorkout.tss} TSS) given my 30d Ln rMSSD (${lnReadiness.hrvDetail}), Sleep Score (${recentSleepDay.sleepScore || 'uncalibrated'}), Form (TSB ${latestWellness.tsb.toFixed(1)}), and synced FTP (${activeFtp}W) / LTHR (${athleteProfile.lthr} bpm).`
                )
              }
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[34px] ap-text-brand font-semibold"
            >
              <span>Ask MeetReady Coach</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
