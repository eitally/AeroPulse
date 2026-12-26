import React, { useEffect, useMemo, useState } from 'react';
import type {
  AthleteProfile,
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  PracticeVenueCategory,
  SportCategory,
  TeamBroadcastWorkout,
  TeamSummaryWithRole,
  TeamWorkoutLibraryCategory,
  TeamWorkoutLibraryTemplate,
  TrackRepDistanceMeters,
  TrackSetSpec,
  TrackWorkoutSpec,
  VdotPodIntensity,
  WorkoutSessionSlot,
} from '../types';
import {
  DEFAULT_PRACTICE_VENUE_PRESETS,
  formatPracticeTime12h,
  formatSessionLogisticsLine,
  loadSavedTeamLocations,
  removeSavedTeamLocation,
  saveTeamLocation,
  sanitizeScheduledTime,
  type SavedPracticeVenue,
} from '../utils/workoutScheduleUtils';
import {
  computeMultiSetPodSplits,
  formatMultiSetPrintableSplitSheet,
  type MultiSetPodSetInput,
  type VdotPodRosterInput,
} from '../physiology/scholasticEngine';
import { inferWorkoutLibraryCategory, parseStructuredTrackWorkout } from '../utils/workoutParser';
import { emitFunnelEvent, resolveFunnelTierFromOrgType } from '../utils/funnelTelemetry';
import { getLocalDateIso } from '../utils/dateIso';
import {
  exportWorkoutAsErg,
  exportWorkoutAsFit,
  exportWorkoutAsZwo,
} from '../utils/workoutExportActions';
import { CalendarWatchPushItems } from './calendar/CalendarWatchPushItems';
import { openShareWorkoutRoute } from '../utils/shareWorkoutEngine';
import { stageWorkoutInTracksideStopwatch } from '../hooks/useTracksideStopwatch';
import { openPrintablePodClipboardWindow } from '../utils/teamQrHelper';
import {
  buildThreshSessionHeaders,
  deleteWorkoutLibraryTemplateApi,
  saveWorkoutLibraryTemplateApi,
} from '../utils/teamLifecycleApi';
import {
  DEFAULT_SWIM_CSS_SECS_PER_100M,
  buildSwimClipboardWorkout,
  buildTriBrickClipboardWorkout,
} from '../physiology/swimZones';
import {
  BUILTIN_WORKOUT_LIBRARY,
  CLIPBOARD_RUNNING_QUICK_PRESETS,
  INTENSITY_SHORT_LABEL,
  INTENSITY_TO_ZONE,
  LIBRARY_CATEGORY_CHIPS,
  SWIM_REP_DISTS,
  VALID_REP_DISTS,
  WARMUP_COOLDOWN_PRESETS,
  mapStepToPodIntensity,
  parseRestLabelSecs,
  snapRepDist,
  snapWuCdMeters,
} from './coach/clipboardWorkoutPresets';
import {
  COACH_EVENT_GROUP_OPTIONS,
  normalizeCoachEventGroup,
} from '../physiology/teamOnboardingEngine';
import {
  EVENT_GROUP_QUICK_PRESETS,
  buildTechnicalBlocksSummary,
  buildTechnicalWorkoutSyntax,
  estimateTechnicalDurationAndLoad,
  getEventGroupPrescriptionMode,
  type TechnicalWorkoutBlock,
} from '../physiology/eventGroupWorkoutPresets';
import { EventGroupWorkoutBlockEditor } from './coach/EventGroupWorkoutBlockEditor';
import { WorkoutDailyCoveragePanel } from './coach/WorkoutDailyCoveragePanel';
import { MobileBottomSheet } from './MobileBottomSheet';
import { resolveWorkspaceSportAndRoleScope } from '../utils/workspaceScope';
import { ActionTooltip } from './ui/ActionTooltip';
import {
  Bike,
  Check,
  ChevronDown,
  ClipboardText,
  Clock,
  Copy,
  Download,
  Dumbbell,
  Footprints,
  Layers,
  MapPin,
  Plus,
  Send,
  ShareNetwork,
  Timer,
  Trash,
  Waves,
} from './icons/PhosphorIcons';

export function shouldDefaultExpandWorkoutLibrary(_viewportWidth?: number): boolean {
  return false;
}

export function isScholasticTrackOrXcTeam(
  activeTeam?: TeamSummaryWithRole | null
): boolean {
  if (!activeTeam) return false;
  const isScholasticOrg =
    activeTeam.brand.orgType === 'HIGH_SCHOOL' ||
    activeTeam.brand.orgType === 'COLLEGIATE';
  if (!isScholasticOrg) return false;
  const primary = activeTeam.brand.primarySport;
  return primary !== 'Cycling' && primary !== 'Swimming' && primary !== 'Triathlon';
}

export interface CoachClipboardWorkoutBuilderProps {
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  connectedAthletes: ConnectedAthleteRecord[];
  primaryAthleteDisplayName: string;
  selfProfile: AthleteProfile;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string) => void;
  onCreatePlannedEvent: (event: {
    date: string;
    name: string;
    sportCategory: SportCategory;
    environmentPreference: 'OUTDOOR' | 'INDOOR' | 'FLEXIBLE';
    plannedDurationSecs: number;
    plannedLoad: number;
    workoutSyntax: string;
    description: string;
    scheduledTime?: string;
    sessionSlot?: WorkoutSessionSlot;
    locationName?: string;
    locationCategory?: PracticeVenueCategory;
    meetingNotes?: string;
    trackSpec?: TrackWorkoutSpec;
    replaceExistingDate?: boolean;
  }) => Promise<void>;
  onOpenStopwatchSubTab: () => void;
  complexityTier?: CoachComplexityTier;
  defaultEventGroup?: CoachEventGroup;
}

type AudienceMode = 'ALL' | CoachEventGroup | 'INDIVIDUAL';

interface BuilderSetRow {
  id: string;
  repCount: number;
  repDistanceMeters: number;
  measureMode?: 'DISTANCE_M' | 'TIME_MINS';
  durationMins?: number;
  targetPctFtp?: number;
  intensity: VdotPodIntensity;
  restLabel: string;
  setRestAfterSecs: number;
}

export const CoachClipboardWorkoutBuilder: React.FC<CoachClipboardWorkoutBuilderProps> = ({
  activeTeam,
  myTeams,
  connectedAthletes,
  primaryAthleteDisplayName,
  selfProfile,
  onTeamsUpdated,
  onCreatePlannedEvent,
  onOpenStopwatchSubTab,
  complexityTier = 'ESSENTIALS',
  defaultEventGroup,
}) => {
  const [clipboardSport, setClipboardSport] = useState<SportCategory>('Running');
  const [audienceMode, setAudienceMode] = useState<AudienceMode>(defaultEventGroup || 'ALL');
  useEffect(() => {
    setAudienceMode(defaultEventGroup || 'ALL');
  }, [defaultEventGroup]);
  const [selectedAthleteIds, setSelectedAthleteIds] = useState<string[]>([]);
  const [workoutDate, setWorkoutDate] = useState(() => getLocalDateIso());
  const [sessionSlot, setSessionSlot] = useState<WorkoutSessionSlot>('SINGLE');
  const [scheduledTime, setScheduledTime] = useState<string>('15:45');
  const [locationCategory, setLocationCategory] = useState<PracticeVenueCategory>('TRACK');
  const [locationName, setLocationName] = useState<string>('School Track');
  const [savedVenues, setSavedVenues] = useState<SavedPracticeVenue[]>(() =>
    loadSavedTeamLocations(activeTeam?.brand.teamId)
  );
  const [workoutTitle, setWorkoutTitle] = useState('Track Multi-Set');
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);
  const [shorthandInput, setShorthandInput] = useState('');
  const [includeWarmup, setIncludeWarmup] = useState(true);
  const [warmupDistanceMeters, setWarmupDistanceMeters] = useState(3219);
  const [includeCooldown, setIncludeCooldown] = useState(true);
  const [cooldownDistanceMeters, setCooldownDistanceMeters] = useState(3219);
  const [sets, setSets] = useState<BuilderSetRow[]>([
    {
      id: 'set-1',
      repCount: 5,
      repDistanceMeters: 800,
      intensity: 'THRESHOLD_CV',
      restLabel: '90s jog',
      setRestAfterSecs: 0,
    },
  ]);
  const [overrideAthleteId, setOverrideAthleteId] = useState('');
  const [overrideSyntax, setOverrideSyntax] = useState('');
  const [athleteOverrides, setAthleteOverrides] = useState<
    NonNullable<TeamBroadcastWorkout['athleteOverrides']>
  >({});
  const [copiedSheet, setCopiedSheet] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showMobileActionsSheet, setShowMobileActionsSheet] = useState(false);
  const [activePresetLabel, setActivePresetLabel] = useState<string | null>(null);
  const [showShorthandBox, setShowShorthandBox] = useState<boolean>(false);
  const [showPodPreview, setShowPodPreview] = useState<boolean>(
    () => complexityTier === 'PRO'
  );
  const [showManualSetRows, setShowManualSetRows] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [stopwatchWaveMode, setStopwatchWaveMode] = useState<'MASS' | 'POD_10S' | 'PURSUIT'>('POD_10S');
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignFeedback, setAssignFeedback] = useState<string | null>(null);
  const [showWorkoutLibrary, setShowWorkoutLibrary] = useState<boolean>(() =>
    shouldDefaultExpandWorkoutLibrary()
  );
  const [showMultisportGroup] = useState<boolean>(false);
  const [individualSearch, setIndividualSearch] = useState<string>('');
  const [libraryFilter, setLibraryFilter] = useState<'ALL' | TeamWorkoutLibraryCategory>('ALL');
  const [isSavingLibrary, setIsSavingLibrary] = useState(false);
  const [deletingLibraryId, setDeletingLibraryId] = useState<string | null>(null);
  const [technicalBlocks, setTechnicalBlocks] = useState<TechnicalWorkoutBlock[]>([]);

  useEffect(() => {
    if (clipboardSport === 'Cycling') setLibraryFilter('CYCLING');
    else if (clipboardSport === 'Swimming') setLibraryFilter('SWIMMING');
    else if (clipboardSport === 'Multisport') setLibraryFilter('TRIATHLON');
    else setLibraryFilter('ALL');
  }, [clipboardSport]);

  const prescriptionMode = useMemo(
    () =>
      clipboardSport === 'Running'
        ? getEventGroupPrescriptionMode(audienceMode)
        : 'DISTANCE_PACE',
    [clipboardSport, audienceMode]
  );

  useEffect(() => {
    if (prescriptionMode === 'DISTANCE_PACE') return;
    const selectedGroup = normalizeCoachEventGroup(audienceMode);
    if (!selectedGroup) return;
    const firstPreset = EVENT_GROUP_QUICK_PRESETS.find((p) => p.group === selectedGroup);
    if (firstPreset) {
      setTechnicalBlocks(
        firstPreset.blocks.map((b, idx) => ({
          ...b,
          id: `tech-${firstPreset.id}-${idx}-${Date.now()}`,
        }))
      );
      if (!titleManuallyEdited) {
        setWorkoutTitle(firstPreset.title);
      }
      setLocationName(firstPreset.locationName);
      setLocationCategory(firstPreset.locationCategory);
    }
  }, [prescriptionMode, audienceMode, titleManuallyEdited]);

  const workspaceScope = useMemo(
    () =>
      resolveWorkspaceSportAndRoleScope({
        athleteProfile: selfProfile,
        activeTeam,
      }),
    [selfProfile, activeTeam]
  );
  const isScholasticTrack = useMemo(
    () => isScholasticTrackOrXcTeam(activeTeam),
    [activeTeam]
  );
  const showMultisportButtons =
    !isScholasticTrack ||
    showMultisportGroup ||
    clipboardSport === 'Cycling' ||
    clipboardSport === 'Swimming' ||
    clipboardSport === 'Multisport';

  const audienceChips: Array<{ id: AudienceMode; label: string }> = useMemo(() => {
    const base: Array<{ id: AudienceMode; label: string }> = [
      { id: 'ALL', label: 'Whole Team' },
      ...COACH_EVENT_GROUP_OPTIONS.map((opt) => ({
        id: opt.id as AudienceMode,
        label: opt.shortLabel,
      })),
      { id: 'INDIVIDUAL', label: 'Individuals' },
    ];
    return workspaceScope.showTrackEventGroupChips(clipboardSport)
      ? base
      : base.filter((c) => c.id === 'ALL' || c.id === 'INDIVIDUAL');
  }, [workspaceScope, clipboardSport]);

  const scopedAthletes = useMemo(() => {
    if (connectedAthletes.length === 0) return [];
    if (audienceMode === 'INDIVIDUAL') {
      return selectedAthleteIds.length > 0
        ? connectedAthletes.filter((a) => selectedAthleteIds.includes(a.id))
        : connectedAthletes;
    }
    const selectedGroup = normalizeCoachEventGroup(audienceMode);
    if (selectedGroup) {
      const matched = connectedAthletes.filter((a) => a.eventGroup === selectedGroup);
      return matched.length > 0 ? matched : connectedAthletes;
    }
    return connectedAthletes;
  }, [connectedAthletes, audienceMode, selectedAthleteIds]);

  const podRoster = useMemo<VdotPodRosterInput[]>(() => {
    if (scopedAthletes.length === 0) {
      return [
        {
          id: 'SELF',
          name: primaryAthleteDisplayName || 'Lead Runner',
          thresholdPaceSecsPerKm: selfProfile.thresholdPaceSecsPerKm || 245,
        },
      ];
    }
    return scopedAthletes.map((a) => ({
      id: a.id,
      name: a.name,
      thresholdPaceSecsPerKm: a.athleteProfile.thresholdPaceSecsPerKm || 250,
    }));
  }, [scopedAthletes, primaryAthleteDisplayName, selfProfile.thresholdPaceSecsPerKm]);

  const multiSetPreview = useMemo(() => {
    const inputs: MultiSetPodSetInput[] = sets.map((s) => ({
      repCount: s.repCount,
      repDistanceMeters: snapRepDist(s.repDistanceMeters),
      intensity: s.intensity,
      restLabel: s.restLabel,
      ...(s.setRestAfterSecs > 0 ? { setRestAfterSecs: s.setRestAfterSecs } : {}),
    }));
    return computeMultiSetPodSplits({ roster: podRoster, sets: inputs });
  }, [podRoster, sets]);

  const wuPreset =
    WARMUP_COOLDOWN_PRESETS.find((p) => p.meters === warmupDistanceMeters) ||
    WARMUP_COOLDOWN_PRESETS[2];
  const cdPreset =
    WARMUP_COOLDOWN_PRESETS.find((p) => p.meters === cooldownDistanceMeters) ||
    WARMUP_COOLDOWN_PRESETS[2];

  const builtWorkout = useMemo(() => {
    if (clipboardSport === 'Swimming') {
      const swimRes = buildSwimClipboardWorkout({
        sets,
        cssSecsPer100m: selfProfile.swimCssSecsPer100m || DEFAULT_SWIM_CSS_SECS_PER_100M,
        includeWarmup,
        includeCooldown,
      });
      const firstRep = sets[0];
      const swimTrackSpec: TrackWorkoutSpec = {
        repCount: firstRep?.repCount || 10,
        repDistanceMeters: snapRepDist(firstRep?.repDistanceMeters || 150),
        zoneCode: 'CV',
        podIntensity: 'THRESHOLD_CV',
        restDurationSecs: parseRestLabelSecs(firstRep?.restLabel || '15s'),
        waveMode: stopwatchWaveMode,
        sets: [],
      };
      return {
        workoutSyntax: swimRes.workoutSyntax,
        plannedDurationSecs: swimRes.plannedDurationSecs,
        plannedLoad: swimRes.plannedLoad,
        trackSpec: swimTrackSpec,
        setsSummary: swimRes.summaryLine,
      };
    }

    if (clipboardSport === 'Multisport') {
      const brickRes = buildTriBrickClipboardWorkout({
        bikeMins: sets[0]?.durationMins || 45,
        runMins: sets[1]?.durationMins || 20,
        ftpWatts: selfProfile.ftp,
        thresholdPaceSecsPerKm: selfProfile.thresholdPaceSecsPerKm,
        includeWarmup,
        includeCooldown,
      });
      const brickTrackSpec: TrackWorkoutSpec = {
        repCount: 1,
        repDistanceMeters: 800,
        zoneCode: 'SUB_T',
        podIntensity: 'SUB_THRESHOLD',
        restDurationSecs: 120,
        waveMode: stopwatchWaveMode,
        sets: [],
      };
      return {
        workoutSyntax: brickRes.workoutSyntax,
        plannedDurationSecs: brickRes.plannedDurationSecs,
        plannedLoad: brickRes.plannedLoad,
        trackSpec: brickTrackSpec,
        setsSummary: brickRes.summaryLine,
      };
    }

    if (prescriptionMode !== 'DISTANCE_PACE' && technicalBlocks.length > 0) {
      const techEst = estimateTechnicalDurationAndLoad(technicalBlocks, prescriptionMode);
      const setsSummary = buildTechnicalBlocksSummary(technicalBlocks, prescriptionMode);
      const techSyntax = buildTechnicalWorkoutSyntax(technicalBlocks);
      const fallbackTrackSpec: TrackWorkoutSpec = {
        repCount: Math.max(1, technicalBlocks[0]?.repsPerSet || 4),
        repDistanceMeters: 100,
        zoneCode: 'FR',
        podIntensity: 'RACE_400M',
        restDurationSecs: 180,
        waveMode: stopwatchWaveMode,
        sets: [],
      };
      return {
        workoutSyntax: techSyntax,
        plannedDurationSecs: techEst.plannedDurationSecs,
        plannedLoad: techEst.plannedLoad,
        trackSpec: fallbackTrackSpec,
        setsSummary,
      };
    }

    const isCycling = clipboardSport === 'Cycling';
    const isStrength = clipboardSport === 'Strength';
    const lines: string[] = [];
    if (includeWarmup) {
      lines.push(
        isCycling
          ? `Warmup\n- 15m 58% FTP Warmup`
          : isStrength
            ? `Warmup\n- 10m 55% Effort Dynamic Mobility & Band Activation`
            : `Warmup\n- ${wuPreset.syntax} Z1 Warmup`
      );
    }
    sets.forEach((s, idx) => {
      const isTime = isCycling || isStrength || s.measureMode === 'TIME_MINS';
      if (isTime) {
        const mins = Math.max(1, s.durationMins || (isStrength ? 10 : 6));
        const pct = s.targetPctFtp || (isCycling ? 90 : isStrength ? 78 : 98);
        const targetUnit = isCycling ? 'FTP' : isStrength ? 'Effort' : 'Pace';
        const restSecs = parseRestLabelSecs(s.restLabel);
        const restTok =
          restSecs >= 120 && restSecs % 60 === 0 ? `${restSecs / 60}m` : `${restSecs}s`;
        lines.push(
          `Main Set ${idx + 1}\n- ${s.repCount}x ${mins}m ${pct}% ${targetUnit} (${restTok} recovery)`
        );
      } else {
        const paceLabel = INTENSITY_SHORT_LABEL[s.intensity] || 'CV pace';
        lines.push(
          `Main Set ${idx + 1}\n- ${s.repCount}x${s.repDistanceMeters}m at ${paceLabel} (${s.restLabel})`
        );
      }
      if (s.setRestAfterSecs > 0 && idx < sets.length - 1) {
        lines.push(`- ${Math.round(s.setRestAfterSecs / 60)}m set rest`);
      }
    });
    if (includeCooldown) {
      lines.push(
        isCycling
          ? `Cooldown\n- 10m 54% FTP Cooldown`
          : isStrength
            ? `Cooldown\n- 8m 50% Effort Post-Lift Stretch & Core`
            : `Cooldown\n- ${cdPreset.syntax} Z1 Cooldown`
      );
    }
    const workoutSyntax = lines.join('\n\n');

    const totalWorkMeters = sets.reduce(
      (acc, s) => acc + s.repCount * s.repDistanceMeters,
      0
    );
    const wuSecs = isCycling
      ? includeWarmup
        ? 900
        : 0
      : isStrength
        ? includeWarmup
          ? 600
          : 0
        : includeWarmup
          ? Math.round((wuPreset.meters / 1000) * 305)
          : 0;
    const cdSecs = isCycling
      ? includeCooldown
        ? 600
        : 0
      : isStrength
        ? includeCooldown
          ? 480
          : 0
        : includeCooldown
          ? Math.round((cdPreset.meters / 1000) * 310)
          : 0;
    const workRestSecs = sets.reduce((acc, s) => {
      const restS = parseRestLabelSecs(s.restLabel);
      const isTime = isCycling || isStrength || s.measureMode === 'TIME_MINS';
      const repSecs = isTime
        ? Math.max(1, s.durationMins || (isStrength ? 10 : 6)) * 60
        : Math.round((s.repDistanceMeters / 1000) * 215);
      return acc + s.repCount * (repSecs + restS) + (s.setRestAfterSecs || 0);
    }, 0);
    const plannedDurationSecs = Math.max(900, wuSecs + workRestSecs + cdSecs);
    const hasOnlyDistance =
      !isCycling && !isStrength && sets.every((s) => s.measureMode !== 'TIME_MINS');
    const plannedLoad = hasOnlyDistance
      ? Math.max(
          20,
          Math.min(130, Math.round((totalWorkMeters / 1000) * 11 + (wuSecs + cdSecs) / 90))
        )
      : Math.max(
          20,
          Math.min(160, Math.round((plannedDurationSecs / 3600) * (isStrength ? 58 : 78)))
        );

    const trackSets: TrackSetSpec[] = sets.map((s, idx) => ({
      repCount: s.repCount,
      repDistanceMeters: snapRepDist(s.repDistanceMeters),
      zoneCode: INTENSITY_TO_ZONE[s.intensity],
      podIntensity: s.intensity,
      targetSplitSecs: multiSetPreview[0]?.setSplits[idx]?.targetSplitSecs,
      restDurationSecs: parseRestLabelSecs(s.restLabel),
      ...(s.setRestAfterSecs > 0 ? { setRestAfterSecs: s.setRestAfterSecs } : {}),
      recoveryCue: s.restLabel,
    }));

    const firstSet = trackSets[0];
    const trackSpec: TrackWorkoutSpec = {
      repCount: trackSets.reduce((acc, s) => acc + s.repCount, 0),
      repDistanceMeters: snapRepDist(firstSet?.repDistanceMeters || 800),
      zoneCode: firstSet?.zoneCode || 'CV',
      podIntensity: firstSet?.podIntensity || 'THRESHOLD_CV',
      targetSplitSecs: firstSet?.targetSplitSecs,
      restDurationSecs: firstSet?.restDurationSecs ?? 60,
      waveMode: stopwatchWaveMode,
      ...(includeWarmup ? { warmupDistanceMeters: wuPreset.meters } : {}),
      ...(includeCooldown ? { cooldownDistanceMeters: cdPreset.meters } : {}),
      sets: trackSets,
    };

    const setsSummary = sets
      .map((s) =>
        isCycling || isStrength || s.measureMode === 'TIME_MINS'
          ? `${s.repCount}×${s.durationMins || (isStrength ? 10 : 6)}m @ ${s.targetPctFtp || (isCycling ? 90 : isStrength ? 78 : 98)}% ${isCycling ? 'FTP' : isStrength ? 'Effort' : 'Pace'}`
          : `${s.repCount}×${s.repDistanceMeters}m @ ${INTENSITY_SHORT_LABEL[s.intensity]}`
      )
      .join(' + ');

    return { workoutSyntax, plannedDurationSecs, plannedLoad, trackSpec, setsSummary };
  }, [
    clipboardSport,
    includeWarmup,
    includeCooldown,
    wuPreset,
    cdPreset,
    sets,
    prescriptionMode,
    technicalBlocks,
    multiSetPreview,
    stopwatchWaveMode,
    selfProfile.swimCssSecsPer100m,
    selfProfile.ftp,
    selfProfile.thresholdPaceSecsPerKm,
  ]);

  const applyShorthandText = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const ast = parseStructuredTrackWorkout(
      clean,
      selfProfile.thresholdPaceSecsPerKm || 245
    );
    const parsedSets: BuilderSetRow[] = [];
    let foundWarmup: number | null = null;
    let foundCooldown: number | null = null;

    for (const node of ast) {
      if (node.type === 'step') {
        if (node.step.stepKind === 'warmup' && node.step.distanceMeters) {
          foundWarmup = snapWuCdMeters(node.step.distanceMeters);
        } else if (node.step.stepKind === 'cooldown' && node.step.distanceMeters) {
          foundCooldown = snapWuCdMeters(node.step.distanceMeters);
        } else if (
          node.step.stepKind === 'rest' &&
          parsedSets.length > 0 &&
          node.step.durationSecs >= 90
        ) {
          parsedSets[parsedSets.length - 1].setRestAfterSecs = Math.round(
            node.step.durationSecs / 60
          ) * 60;
        }
        continue;
      }

      const workStep = node.steps.find(
        (s) => s.stepKind !== 'rest' && (s.distanceMeters ?? 0) >= 10
      );
      if (workStep && workStep.distanceMeters) {
        const restStep = node.steps.find((s) => s.stepKind === 'rest');
        parsedSets.push({
          id: `set-${parsedSets.length + 1}-${Date.now()}`,
          repCount: Math.max(1, node.repeatCount),
          repDistanceMeters: snapRepDist(workStep.distanceMeters),
          intensity: mapStepToPodIntensity(workStep.label, workStep.intensityPct),
          restLabel: restStep
            ? restStep.label
            : '60s jog',
          setRestAfterSecs: 0,
        });
      }
    }

    if (foundWarmup !== null) {
      setIncludeWarmup(true);
      setWarmupDistanceMeters(foundWarmup);
    } else if (!/\b(?:warm\s*-?\s*up|wu)\b/i.test(clean)) {
      setIncludeWarmup(false);
    }

    if (foundCooldown !== null) {
      setIncludeCooldown(true);
      setCooldownDistanceMeters(foundCooldown);
    } else if (!/\b(?:cool\s*-?\s*down|cd)\b/i.test(clean)) {
      setIncludeCooldown(false);
    }

    if (parsedSets.length > 0) {
      setSets(parsedSets);
      setShowManualSetRows(true);
      setWorkoutTitle(
        parsedSets.map((s) => `${s.repCount}×${s.repDistanceMeters}m`).join(' + ')
      );
      setAssignFeedback(`Loaded ${parsedSets.length} set${parsedSets.length === 1 ? '' : 's'} into builder.`);
    }
  };

  const handleAddSet = () => {
    setShowManualSetRows(true);
    setSets((prev) => [
      ...prev,
      {
        id: `set-${Date.now()}-${prev.length + 1}`,
        repCount: 4,
        repDistanceMeters: 400,
        intensity: 'RACE_1600M',
        restLabel: '90s jog',
        setRestAfterSecs: 0,
      },
    ]);
  };

  const handleAssignWorkout = async () => {
    setIsAssigning(true);
    setAssignFeedback(null);
    const title = workoutTitle.trim() || builtWorkout.setsSummary || 'Track Session';
    const wuLabel = includeWarmup ? `${wuPreset.label} WU` : '';
    const cdLabel = includeCooldown ? `${cdPreset.label} CD` : '';
    const cleanTime = sanitizeScheduledTime(scheduledTime);
    const cleanLoc = locationName.trim().slice(0, 120) || undefined;
    const logisticsBadge = formatSessionLogisticsLine({
      sessionSlot,
      scheduledTime: cleanTime,
      locationName: cleanLoc,
    });
    const description = [wuLabel, builtWorkout.setsSummary, cdLabel, logisticsBadge]
      .filter(Boolean)
      .join(' · ');

    if (cleanLoc) {
      setSavedVenues(
        saveTeamLocation(activeTeam?.brand.teamId, {
          name: cleanLoc,
          category: locationCategory,
          defaultTime: cleanTime,
        })
      );
    }

    try {
      const audienceLabel =
        audienceChips.find((c) => c.id === audienceMode)?.label || 'Whole Team';
      if (activeTeam) {
        const selectedGroup = normalizeCoachEventGroup(audienceMode);
        const targetEventGroups: CoachEventGroup[] | undefined = selectedGroup
          ? [selectedGroup]
          : undefined;
        const targetMembershipIds =
          audienceMode === 'INDIVIDUAL' && selectedAthleteIds.length > 0
            ? selectedAthleteIds.map((id) => id.replace(/^team-mem-/, ''))
            : undefined;

        if (
          activeTeam.brand.teamId.startsWith('demo_team_') ||
          activeTeam.brand.teamId.startsWith('demo-team-')
        ) {
          const newBroadcast: TeamBroadcastWorkout = {
            broadcastId: `bw_demo_${Date.now()}`,
            teamId: activeTeam.brand.teamId,
            targetSquadGroup: 'ALL',
            ...(targetEventGroups ? { targetEventGroups } : {}),
            ...(targetMembershipIds ? { targetMembershipIds } : {}),
            date: workoutDate,
            name: title,
            sportCategory: clipboardSport,
            plannedDurationSecs: builtWorkout.plannedDurationSecs,
            plannedLoad: builtWorkout.plannedLoad,
            workoutSyntax: builtWorkout.workoutSyntax,
            description,
            ...(cleanTime ? { scheduledTime: cleanTime } : {}),
            sessionSlot,
            ...(cleanLoc ? { locationName: cleanLoc, locationCategory } : {}),
            ...(clipboardSport === 'Running' ? { trackSpec: builtWorkout.trackSpec } : {}),
            ...(Object.keys(athleteOverrides).length > 0 ? { athleteOverrides } : {}),
            pushedByCoachName: activeTeam.brand.coachDisplayName || 'Coach',
            createdAt: new Date().toISOString(),
          };
          const sameBroadcastTargetScope = (bw: TeamBroadcastWorkout): boolean => {
            const existingGroups = bw.targetEventGroups || [];
            const incomingGroups = targetEventGroups || [];
            const existingIds = bw.targetMembershipIds || [];
            const incomingIds = targetMembershipIds || [];
            const existingWholeTeam = existingGroups.length === 0 && existingIds.length === 0;
            const incomingWholeTeam = incomingGroups.length === 0 && incomingIds.length === 0;
            if (existingWholeTeam && incomingWholeTeam) return true;
            if (existingWholeTeam || incomingWholeTeam) return false;
            const groupOverlap = incomingGroups.some((g) => existingGroups.includes(g));
            const memberOverlap = incomingIds.some((id) => existingIds.includes(id));
            return groupOverlap || memberOverlap;
          };
          const updatedTeam: TeamSummaryWithRole = {
            ...activeTeam,
            broadcastWorkouts: [
              ...(activeTeam.broadcastWorkouts || []).filter(
                (bw) =>
                  !(
                    sessionSlot === 'SINGLE' &&
                    bw.date === workoutDate &&
                    !bw.isOfficialMeet &&
                    (bw.sessionSlot || 'SINGLE') === 'SINGLE' &&
                    sameBroadcastTargetScope(bw)
                  )
              ),
              newBroadcast,
            ],
          };
          onTeamsUpdated(
            myTeams.map((t) =>
              t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
            ),
            updatedTeam.brand.teamId
          );
          setAssignFeedback(
            `Assigned "${title}" to ${audienceLabel} for ${workoutDate}${logisticsBadge ? ` (${logisticsBadge})` : ''}.`
          );
          return;
        }

        const resp = await fetch(
          `/api/teams/${encodeURIComponent(activeTeam.brand.teamId)}/workouts/broadcast`,
          {
            method: 'POST',
            credentials: 'include',
            headers: buildThreshSessionHeaders(),
            body: JSON.stringify({
              origin: typeof window !== 'undefined' ? window.location.origin : '',
              targetSquadGroup: 'ALL',
              targetEventGroups,
              targetMembershipIds,
              date: workoutDate,
              name: title,
              sportCategory: clipboardSport,
              plannedDurationSecs: builtWorkout.plannedDurationSecs,
              plannedLoad: builtWorkout.plannedLoad,
              workoutSyntax: builtWorkout.workoutSyntax,
              description,
              ...(cleanTime ? { scheduledTime: cleanTime } : {}),
              sessionSlot,
              ...(cleanLoc ? { locationName: cleanLoc, locationCategory } : {}),
              trackSpec: clipboardSport === 'Running' ? builtWorkout.trackSpec : undefined,
              athleteOverrides:
                Object.keys(athleteOverrides).length > 0 ? athleteOverrides : undefined,
              replaceSameDateTarget: sessionSlot === 'SINGLE',
            }),
          }
        );
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.team) {
          const updatedTeam = data.team as TeamSummaryWithRole;
          onTeamsUpdated(
            myTeams.map((t) =>
              t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
            ),
            updatedTeam.brand.teamId
          );
          emitFunnelEvent('workout_published', {
            role: 'COACH',
            tier: resolveFunnelTierFromOrgType(activeTeam.brand.orgType),
          });
          setAssignFeedback(
            `Assigned "${title}" to ${audienceLabel} for ${workoutDate}${logisticsBadge ? ` (${logisticsBadge})` : ''}.`
          );
          return;
        }
        if (!resp.ok) {
          setAssignFeedback(
            data?.error || 'Could not publish workout to the team cloud roster. Please try again.'
          );
          return;
        }
      }

      await onCreatePlannedEvent({
        date: workoutDate,
        name: title,
        sportCategory: clipboardSport,
        environmentPreference:
          clipboardSport === 'Strength' || clipboardSport === 'Swimming'
            ? 'INDOOR'
            : clipboardSport === 'Cycling'
              ? 'FLEXIBLE'
              : 'OUTDOOR',
        plannedDurationSecs: builtWorkout.plannedDurationSecs,
        plannedLoad: builtWorkout.plannedLoad,
        workoutSyntax: builtWorkout.workoutSyntax,
        description: `${audienceLabel}: ${description}`,
        ...(cleanTime ? { scheduledTime: cleanTime } : {}),
        sessionSlot,
        ...(cleanLoc ? { locationName: cleanLoc, locationCategory } : {}),
        ...(clipboardSport === 'Running' ? { trackSpec: builtWorkout.trackSpec } : {}),
        replaceExistingDate: false,
      });

      setAssignFeedback(
        `Assigned "${title}" to ${audienceLabel} for ${workoutDate}${logisticsBadge ? ` (${logisticsBadge})` : ''}.`
      );
    } finally {
      setIsAssigning(false);
    }
  };

  const handleLaunchStopwatch = () => {
    stageWorkoutInTracksideStopwatch({
      title: workoutTitle.trim() || builtWorkout.setsSummary || 'Track Session',
      spec: builtWorkout.trackSpec,
      pods: multiSetPreview.map((p) => p.basePod),
    });
    onOpenStopwatchSubTab();
  };

  const handleExportFit = () => {
    exportWorkoutAsFit({
      name: workoutTitle.trim() || (clipboardSport === 'Cycling' ? 'Coach Cycling Workout' : 'Coach Track Workout'),
      sport: clipboardSport,
      workoutSyntax: builtWorkout.workoutSyntax,
      ftpWatts: selfProfile.ftp || 250,
      lthrBpm: selfProfile.runLthr || selfProfile.lthr || 172,
      thresholdPaceSecsPerKm: selfProfile.thresholdPaceSecsPerKm || 245,
      dateIso: workoutDate,
    });
  };

  const handleExportZwo = () => {
    exportWorkoutAsZwo({
      name: workoutTitle.trim() || 'Coach Workout',
      sport: clipboardSport,
      workoutSyntax: builtWorkout.workoutSyntax,
      description: builtWorkout.setsSummary,
      ftpWatts: selfProfile.ftp || 250,
      thresholdPaceSecsPerKm: selfProfile.thresholdPaceSecsPerKm || 245,
      dateIso: workoutDate,
    });
  };

  const handleExportErg = () => {
    exportWorkoutAsErg({
      name: workoutTitle.trim() || 'Coach Cycling Workout',
      sport: 'Cycling',
      workoutSyntax: builtWorkout.workoutSyntax,
      ftpWatts: selfProfile.ftp || 250,
      dateIso: workoutDate,
    });
  };

  const handleShareWorkout = () => {
    openShareWorkoutRoute({
      kind: 'WORKOUT',
      version: 1,
      title: workoutTitle.trim() || builtWorkout.setsSummary || 'Coach Session',
      sport: clipboardSport,
      date: workoutDate,
      workoutSyntax: builtWorkout.workoutSyntax,
      plannedDurationSecs: builtWorkout.plannedDurationSecs,
      plannedLoad: builtWorkout.plannedLoad,
      description: builtWorkout.setsSummary,
      teamName: activeTeam?.brand.name,
      authorLabel: activeTeam?.brand.coachDisplayName || 'Coach',
      referenceFtpWatts: selfProfile.ftp || 260,
      referenceThresholdPaceSecsPerKm: selfProfile.thresholdPaceSecsPerKm || 245,
    });
  };

  const handleCopySheet = () => {
    const sheet = formatMultiSetPrintableSplitSheet(
      workoutTitle.trim() || builtWorkout.setsSummary,
      workoutDate,
      includeWarmup ? `${wuPreset.label} easy warm-up` : null,
      builtWorkout.setsSummary,
      includeCooldown ? `${cdPreset.label} easy cooldown` : null,
      multiSetPreview
    );
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(sheet);
    }
    setCopiedSheet(true);
    window.setTimeout(() => setCopiedSheet(false), 2500);
  };

  const handlePrintPodSheet = () => {
    openPrintablePodClipboardWindow({
      workoutTitle:
        (titleManuallyEdited ? workoutTitle.trim() : '') ||
        builtWorkout.setsSummary ||
        workoutTitle,
      dateStr: workoutDate,
      repDistanceMeters: builtWorkout.trackSpec.repDistanceMeters,
      repCount: builtWorkout.trackSpec.repCount,
      recoveryLabel: sets[0]?.restLabel || '60s jog',
      pods: multiSetPreview.map((p) => p.basePod),
      teamName: activeTeam?.brand.name || 'MeetReady Squad',
    });
  };

  const libraryTemplates = useMemo<Array<TeamWorkoutLibraryTemplate & { isBuiltin?: boolean }>>(() => {
    const saved = (activeTeam?.workoutLibrary || []).map((t) => ({ ...t, isBuiltin: false }));
    const savedNames = new Set(saved.map((t) => t.name.toLowerCase()));
    const starters = BUILTIN_WORKOUT_LIBRARY.filter((b) => !savedNames.has(b.name.toLowerCase()));
    return [...saved, ...starters];
  }, [activeTeam?.workoutLibrary]);

  const filteredLibraryTemplates = useMemo(
    () =>
      libraryFilter === 'ALL'
        ? libraryTemplates
        : libraryTemplates.filter((t) => t.category === libraryFilter),
    [libraryTemplates, libraryFilter]
  );

  const handleLoadLibraryTemplate = (tpl: TeamWorkoutLibraryTemplate) => {
    const nextSport: SportCategory =
      tpl.sportCategory === 'Cycling' ||
      tpl.sportCategory === 'Strength' ||
      tpl.sportCategory === 'Swimming' ||
      tpl.sportCategory === 'Multisport'
        ? tpl.sportCategory
        : 'Running';
    setClipboardSport(nextSport);
    setWorkoutTitle(tpl.name);
    if (nextSport === 'Running') {
      applyShorthandText(tpl.workoutSyntax);
      setWorkoutTitle(tpl.name);
    } else if (nextSport === 'Swimming') {
      const swimMatch = tpl.workoutSyntax.match(/(\d+)\s*x\s*(\d+)\s*m/i);
      const reps = swimMatch ? Math.max(1, Number(swimMatch[1])) : 10;
      const dist = swimMatch ? Math.max(50, Number(swimMatch[2])) : 100;
      setLocationCategory('POOL_CROSS');
      setLocationName('Competition Pool');
      setSets([
        {
          id: `lib-set-${Date.now()}`,
          repCount: reps,
          repDistanceMeters: dist,
          measureMode: 'DISTANCE_M',
          intensity: 'THRESHOLD_CV',
          restLabel: '15s rest',
          setRestAfterSecs: 0,
        },
      ]);
      setShowManualSetRows(true);
    } else if (nextSport === 'Multisport') {
      setLocationCategory('ROAD_CAMPUS');
      setLocationName('Transition / Loop');
      setSets([
        {
          id: `lib-brick-bike-${Date.now()}`,
          repCount: 1,
          repDistanceMeters: 800,
          measureMode: 'TIME_MINS',
          durationMins: 45,
          targetPctFtp: 88,
          intensity: 'SUB_THRESHOLD',
          restLabel: '2m T2',
          setRestAfterSecs: 0,
        },
        {
          id: `lib-brick-run-${Date.now()}`,
          repCount: 1,
          repDistanceMeters: 800,
          measureMode: 'TIME_MINS',
          durationMins: 20,
          targetPctFtp: 90,
          intensity: 'THRESHOLD_CV',
          restLabel: 'cooldown',
          setRestAfterSecs: 0,
        },
      ]);
      setShowManualSetRows(true);
    } else {
      const durMatch = tpl.workoutSyntax.match(/(\d+)\s*x\s*(\d+)m\s*(\d+)%/i);
      const mins = durMatch ? Number(durMatch[2]) : Math.max(10, Math.round(tpl.plannedDurationSecs / 120));
      const pct = durMatch ? Number(durMatch[3]) : nextSport === 'Cycling' ? 88 : 78;
      const reps = durMatch ? Math.max(1, Number(durMatch[1])) : 3;
      setSets([
        {
          id: `lib-set-${Date.now()}`,
          repCount: reps,
          repDistanceMeters: 800,
          measureMode: 'TIME_MINS',
          durationMins: mins,
          targetPctFtp: pct,
          intensity: 'THRESHOLD_CV',
          restLabel: '3m easy',
          setRestAfterSecs: 0,
        },
      ]);
      setShowManualSetRows(true);
    }
    setAssignFeedback(`Loaded template "${tpl.name}" from Workout Library.`);
  };

  const handleSaveToLibrary = async () => {
    const name = (workoutTitle.trim() || builtWorkout.setsSummary || 'Custom Session').slice(0, 100);
    const category = inferWorkoutLibraryCategory({
      sportCategory: clipboardSport,
      name,
      description: builtWorkout.setsSummary,
      plannedLoad: builtWorkout.plannedLoad,
      isTrack: Boolean(builtWorkout.trackSpec),
    });
    const payload = {
      name,
      category,
      sportCategory: clipboardSport,
      workoutSyntax: builtWorkout.workoutSyntax,
      description: builtWorkout.setsSummary || name,
      plannedDurationSecs: builtWorkout.plannedDurationSecs,
      plannedLoad: builtWorkout.plannedLoad,
      ...(clipboardSport === 'Running' ? { trackSpec: builtWorkout.trackSpec } : {}),
    };

    if (!activeTeam || activeTeam.brand.teamId.startsWith('demo_team_')) {
      if (activeTeam) {
        const localTemplate: TeamWorkoutLibraryTemplate = {
          id: `lib_${Date.now()}`,
          ...payload,
          createdByName: activeTeam.brand.coachDisplayName || primaryAthleteDisplayName || 'Coach',
          createdAt: new Date().toISOString(),
        };
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          workoutLibrary: [localTemplate, ...(activeTeam.workoutLibrary || [])],
        };
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
          ),
          updatedTeam.brand.teamId
        );
      }
      setAssignFeedback(`Saved "${name}" to Team Workout Library.`);
      return;
    }

    setIsSavingLibrary(true);
    try {
      const res = await saveWorkoutLibraryTemplateApi(activeTeam.brand.teamId, payload);
      if (Array.isArray(res.teams)) {
        onTeamsUpdated(res.teams, activeTeam.brand.teamId);
      } else if (res.team) {
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === res.team!.brand.teamId ? res.team! : t
          ),
          res.team.brand.teamId
        );
      }
      setAssignFeedback(`Saved "${name}" to Team Workout Library.`);
    } catch (err) {
      setAssignFeedback(err instanceof Error ? err.message : 'Could not save template.');
    } finally {
      setIsSavingLibrary(false);
    }
  };

  const handleDeleteLibraryTemplate = async (tplId: string) => {
    if (!activeTeam) return;
    if (activeTeam.brand.teamId.startsWith('demo_team_')) {
      const updatedTeam: TeamSummaryWithRole = {
        ...activeTeam,
        workoutLibrary: (activeTeam.workoutLibrary || []).filter((t) => t.id !== tplId),
      };
      onTeamsUpdated(
        myTeams.map((t) =>
          t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
        ),
        updatedTeam.brand.teamId
      );
      return;
    }
    setDeletingLibraryId(tplId);
    try {
      const res = await deleteWorkoutLibraryTemplateApi(activeTeam.brand.teamId, tplId);
      if (Array.isArray(res.teams)) {
        onTeamsUpdated(res.teams, activeTeam.brand.teamId);
      } else if (res.team) {
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === res.team!.brand.teamId ? res.team! : t
          ),
          res.team.brand.teamId
        );
      }
    } catch (err) {
      setAssignFeedback(err instanceof Error ? err.message : 'Could not remove template.');
    } finally {
      setDeletingLibraryId(null);
    }
  };

  const sportOptions = useMemo(
    () => [
      { id: 'Running' as const, label: 'Track / Run' },
      { id: 'Strength' as const, label: 'Gym / Lift', testId: 'clipboard-sport-strength' },
      ...(isScholasticTrack || showMultisportButtons
        ? [
            { id: 'Cycling' as const, label: 'Cycling' },
            { id: 'Swimming' as const, label: 'Swim', testId: 'clipboard-sport-swimming' },
            { id: 'Multisport' as const, label: 'Tri Brick', testId: 'clipboard-sport-multisport' },
          ]
        : []),
    ],
    [isScholasticTrack, showMultisportButtons]
  );

  const handleSelectSport = (sp: SportCategory) => {
    setClipboardSport(sp);
    if (sp !== 'Running' && audienceMode !== 'ALL' && audienceMode !== 'INDIVIDUAL') {
      setAudienceMode('ALL');
    }
    if (sp === 'Strength') {
      setLocationCategory('GYM_WEIGHTS');
      setLocationName('Weight Room');
    } else if (sp === 'Swimming') {
      setLocationCategory('POOL_CROSS');
      setLocationName('Competition Pool');
    } else if (sp === 'Multisport') {
      setLocationCategory('ROAD_CAMPUS');
      setLocationName('Transition / Loop');
    }
  };

  const selectedEventGroup = normalizeCoachEventGroup(audienceMode);
  const groupTechnicalPresets = useMemo(
    () =>
      selectedEventGroup && prescriptionMode !== 'DISTANCE_PACE'
        ? EVENT_GROUP_QUICK_PRESETS.filter((p) => p.group === selectedEventGroup)
        : [],
    [selectedEventGroup, prescriptionMode]
  );

  const watchPushOptions = {
    name: workoutTitle.trim() || builtWorkout.setsSummary || 'Coach Workout',
    sport: clipboardSport,
    workoutSyntax: builtWorkout.workoutSyntax,
    description: builtWorkout.setsSummary,
    ftpWatts: selfProfile.ftp || 250,
    lthrBpm: selfProfile.runLthr || selfProfile.lthr || 172,
    thresholdPaceSecsPerKm: selfProfile.thresholdPaceSecsPerKm || 245,
    dateIso: workoutDate,
  };

  return (
    <section
      data-testid="coach-clipboard-builder"
      className="mr-open-surface mr-mobile-flat-card p-2.5 sm:p-5 space-y-2.5 sm:space-y-3.5"
    >
      <div data-testid="coach-workout-library" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-extrabold text-ap-ink dark:text-ap-chalk">
            New Workout
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="toggle-workout-library-btn"
              aria-expanded={showWorkoutLibrary}
              onClick={() => {
                setShowWorkoutLibrary((prev) => !prev);
                setShowExportMenu(false);
              }}
              className={`ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3 sm:px-3.5 py-1 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                showWorkoutLibrary ? 'bg-[var(--ap-school-accent-tint)] ap-text-brand' : ''
              }`}
            >
              <span>Templates</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${showWorkoutLibrary ? 'rotate-180' : ''}`}
              />
            </button>

            <button
              type="button"
              data-testid="clipboard-toggle-shorthand"
              aria-expanded={showShorthandBox}
              onClick={() => {
                setShowShorthandBox((prev) => !prev);
                setShowExportMenu(false);
              }}
              className={`ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3 sm:px-3.5 py-1 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                showShorthandBox ? 'bg-[var(--ap-school-accent-tint)] ap-text-brand' : ''
              }`}
            >
              <span className="sm:hidden">Paste</span>
              <span className="hidden sm:inline">Paste Text</span>
            </button>

            <div className="relative">
              <button
                type="button"
                data-testid="clipboard-export-more-btn"
                aria-expanded={showExportMenu || showMobileActionsSheet}
                onClick={() => {
                  if (typeof window !== 'undefined' && window.innerWidth < 768) {
                    setShowMobileActionsSheet(true);
                  } else {
                    setShowExportMenu((prev) => !prev);
                  }
                }}
                className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3 sm:px-3.5 py-1 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{copiedSheet ? 'Copied Sheet' : 'More'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showExportMenu ? 'rotate-180' : ''}`}
                />
              </button>

              {showExportMenu && (
                <div className="hidden md:block absolute right-0 mt-1.5 w-60 rounded-2xl bg-[var(--mr-wb-surface)] border border-[var(--mr-wb-hairline-strong)] shadow-xl p-1.5 z-30 space-y-1 text-xs">
                  <div className="space-y-1">
                    <div className="px-3 pt-1 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      Sport
                    </div>
                    {sportOptions.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        data-testid={sp.testId}
                        aria-pressed={clipboardSport === sp.id}
                        onClick={() => {
                          handleSelectSport(sp.id);
                          setShowExportMenu(false);
                        }}
                        className={`w-full min-h-[34px] px-3 rounded-full text-left font-semibold inline-flex items-center justify-between gap-2 cursor-pointer ${
                          clipboardSport === sp.id
                            ? 'bg-[var(--ap-school-accent-tint)] ap-text-brand'
                            : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        <span>{sp.label}</span>
                        {clipboardSport === sp.id && <Check className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </div>
                  <div className="pt-1 border-t border-[var(--mr-wb-hairline)] space-y-1">
                    <button
                      type="button"
                      data-testid="clipboard-save-library-btn"
                      disabled={isSavingLibrary}
                      onClick={() => {
                        void handleSaveToLibrary();
                        setShowExportMenu(false);
                      }}
                      className="w-full min-h-[34px] px-3 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-left font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isSavingLibrary ? 'Saving…' : 'Save to Library'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleCopySheet();
                        setShowExportMenu(false);
                      }}
                      className="w-full min-h-[34px] px-3 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-left font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2 cursor-pointer"
                    >
                      {copiedSheet ? (
                        <Check className="w-3.5 h-3.5 text-[#059669]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Copy Split Sheet</span>
                    </button>
                    <button
                      type="button"
                      data-testid="clipboard-print-split-sheet-btn"
                      onClick={() => {
                        handlePrintPodSheet();
                        setShowExportMenu(false);
                      }}
                      className="w-full min-h-[34px] px-3 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-left font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2 cursor-pointer"
                    >
                      <ClipboardText className="w-3.5 h-3.5" />
                      <span>Print Sheet</span>
                    </button>
                    <button
                      type="button"
                      data-testid="clipboard-share-btn"
                      onClick={() => {
                        handleShareWorkout();
                        setShowExportMenu(false);
                      }}
                      className="w-full min-h-[34px] px-3 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-left font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2 cursor-pointer"
                    >
                      <ShareNetwork className="w-3.5 h-3.5" />
                      <span>Share Link / PNG</span>
                    </button>
                  </div>
                  <details
                    data-testid="clipboard-watch-exports-details"
                    className="pt-1 border-t border-[var(--mr-wb-hairline)]"
                  >
                    <summary className="min-h-[34px] px-3 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.06] flex items-center justify-between text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer select-none">
                      <span>Send to Watch</span>
                    </summary>
                    <div className="space-y-1 pt-1">
                      <CalendarWatchPushItems
                        options={watchPushOptions}
                        testIdPrefix="clipboard-push"
                        itemClassName="w-full min-h-[34px] px-3 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-left font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2 cursor-pointer"
                        onAfterClick={() => setShowExportMenu(false)}
                        onPushResult={(msg) => setAssignFeedback(msg)}
                      />
                      {[
                        { id: 'fit', label: 'Download .FIT', onClick: handleExportFit },
                        { id: 'zwo', label: 'Download .ZWO', onClick: handleExportZwo },
                        ...(clipboardSport === 'Cycling'
                          ? [{ id: 'erg', label: 'Download .ERG', onClick: handleExportErg }]
                          : []),
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            item.onClick();
                            setShowExportMenu(false);
                          }}
                          className="w-full min-h-[34px] px-3 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-left font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </details>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Unified Templates Drawer (Quick Presets + Team Workout Library auto-filtered by Event Group / Sport) */}
        {showWorkoutLibrary && (
          <div
            data-testid="clipboard-presets-menu"
            className="pt-2.5 border-t border-[var(--mr-wb-hairline)] space-y-3"
          >
            {groupTechnicalPresets.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-2xs font-mono font-semibold text-ap-muted dark:text-ap-muted-dark">
                  Quick Presets · {audienceChips.find((c) => c.id === audienceMode)?.label || audienceMode}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                  {groupTechnicalPresets.map((preset) => {
                    const selected = activePresetLabel === preset.title;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setActivePresetLabel(preset.title);
                          setTechnicalBlocks(
                            preset.blocks.map((b, idx) => ({
                              ...b,
                              id: `tech-blk-${preset.id}-${idx}-${Date.now()}`,
                            }))
                          );
                          setWorkoutTitle(preset.title);
                          setLocationName(preset.locationName);
                          setLocationCategory(preset.locationCategory);
                          setShowWorkoutLibrary(false);
                        }}
                        className={`min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 rounded-full text-left text-xs font-semibold cursor-pointer flex items-center justify-between gap-2 ${
                          selected
                            ? 'ap-nav-volt-active'
                            : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        <span className="truncate">{preset.title}</span>
                        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : clipboardSport === 'Running' ? (
              <div className="space-y-1.5">
                <div className="text-2xs font-mono font-semibold text-ap-muted dark:text-ap-muted-dark">
                  Quick Presets
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                  {CLIPBOARD_RUNNING_QUICK_PRESETS.map((tpl) => {
                    const selected = activePresetLabel === tpl.label;
                    return (
                      <button
                        key={tpl.label}
                        type="button"
                        aria-pressed={selected}
                        data-testid={
                          tpl.label.includes('Off-Track')
                            ? 'clipboard-offtrack-preset-btn'
                            : undefined
                        }
                        onClick={() => {
                          setActivePresetLabel(tpl.label);
                          setShorthandInput(tpl.text);
                          applyShorthandText(tpl.text);
                          if (
                            'presetLocation' in tpl &&
                            tpl.presetLocation &&
                            tpl.presetCategory &&
                            tpl.presetTitle
                          ) {
                            setLocationName(tpl.presetLocation);
                            setLocationCategory(tpl.presetCategory);
                            setWorkoutTitle(tpl.presetTitle);
                            setTitleManuallyEdited(true);
                          }
                          setShowWorkoutLibrary(false);
                        }}
                        className={`min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 rounded-full text-left text-xs font-semibold cursor-pointer flex items-center justify-between gap-2 ${
                          selected
                            ? 'ap-nav-volt-active'
                            : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        <span className="truncate">{tpl.label}</span>
                        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="space-y-2 pt-2 border-t border-[var(--mr-wb-hairline)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk">
                  Team Workout Library ({filteredLibraryTemplates.length})
                </span>
                <button
                  type="button"
                  disabled={isSavingLibrary}
                  onClick={() => void handleSaveToLibrary()}
                  className="mr-action-quiet rounded-full min-h-[36px] sm:min-h-[30px] px-3 text-xs font-semibold ap-text-brand inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isSavingLibrary ? 'Saving…' : 'Save Current'}</span>
                </button>
              </div>

              <div className="mr-segmented-control" role="group" aria-label="Filter workout library">
                {LIBRARY_CATEGORY_CHIPS.filter(
                  (chip) =>
                    !isScholasticTrack ||
                    showMultisportButtons ||
                    (chip.id !== 'CYCLING' && chip.id !== 'SWIMMING' && chip.id !== 'TRIATHLON')
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={libraryFilter === chip.id}
                    onClick={() => setLibraryFilter(chip.id)}
                    className="mr-segmented-btn min-h-[44px] md:min-h-[32px]"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="mr-mobile-divider-list md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-2">
                {filteredLibraryTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="py-2.5 md:rounded-xl md:ap-card-inset md:p-3 flex flex-col justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-ap-ink dark:text-ap-chalk leading-snug">
                          {tpl.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--mr-wb-surface)] text-2xs font-mono uppercase text-ap-muted dark:text-ap-muted-dark shrink-0">
                          {tpl.category.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-2xs text-ap-muted dark:text-ap-muted-dark line-clamp-2">
                        {tpl.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--mr-wb-hairline)]">
                      <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        {Math.round(tpl.plannedDurationSecs / 60)}m
                        {complexityTier === 'PRO' ? ` · ~${Math.round(tpl.plannedLoad)} TSS` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {!tpl.isBuiltin && (
                          <button
                            type="button"
                            data-testid="library-delete-template-btn"
                            aria-label={`Delete ${tpl.name}`}
                            disabled={deletingLibraryId === tpl.id}
                            onClick={() => void handleDeleteLibraryTemplate(tpl.id)}
                            className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[30px] px-2.5 text-ap-muted hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="library-load-template-btn"
                          onClick={() => {
                            handleLoadLibraryTemplate(tpl);
                            setShowWorkoutLibrary(false);
                          }}
                          className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[30px] px-3 py-1 ap-text-brand text-2xs font-semibold cursor-pointer"
                        >
                          Load
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Single Compact Row: Event Group Dropdown + Date + Time + Venue Dropdown */}
      {(() => {
        const mergedPlaces = [
          ...DEFAULT_PRACTICE_VENUE_PRESETS.map((v) => ({ label: v.name, category: v.category, defaultTime: v.defaultTime })),
          ...savedVenues
            .filter((sv) => !DEFAULT_PRACTICE_VENUE_PRESETS.some((d) => d.name.trim().toLowerCase() === sv.name.trim().toLowerCase()))
            .map((sv) => ({ label: sv.name, category: sv.category, defaultTime: sv.defaultTime })),
        ];
        const currentPlaceInList = mergedPlaces.some((p) => p.label.toLowerCase() === locationName.trim().toLowerCase());
        return (
          <div className="pt-2 sm:pt-2.5 border-t border-[var(--mr-wb-hairline)] space-y-1.5 sm:space-y-2 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-12 gap-1.5 sm:gap-2">
              <label className="col-span-1 sm:col-span-3 sm:order-1 flex flex-col gap-0.5 text-2xs font-medium text-ap-muted dark:text-ap-muted-dark min-w-0">
                <span>Group</span>
                <select
                  data-testid="clipboard-group-select"
                  aria-label="Target event group"
                  value={audienceMode}
                  onChange={(e) => setAudienceMode(e.target.value as typeof audienceMode)}
                  className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 sm:px-2.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                >
                  {audienceChips.map((chip) => (
                    <option key={chip.id} value={chip.id}>{chip.label}</option>
                  ))}
                </select>
              </label>

              <label className="col-span-1 sm:col-span-4 sm:order-4 flex flex-col gap-0.5 text-2xs font-medium text-ap-muted dark:text-ap-muted-dark min-w-0">
                <span>Venue</span>
                <select
                  data-testid="clipboard-venue-select"
                  aria-label="Practice Venue"
                  value={currentPlaceInList ? locationName : '__custom__'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__custom__') return;
                    const found = mergedPlaces.find((p) => p.label === val);
                    if (found) {
                      setLocationName(found.label);
                      setLocationCategory(found.category);
                      if (!scheduledTime && found.defaultTime) setScheduledTime(found.defaultTime);
                    }
                  }}
                  className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 sm:px-2.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                >
                  {mergedPlaces.map((p) => (
                    <option key={p.label} value={p.label}>{p.label}</option>
                  ))}
                  {!currentPlaceInList && locationName.trim() && (
                    <option value="__custom__">{locationName}</option>
                  )}
                </select>
              </label>

              <label className="col-span-1 sm:col-span-3 sm:order-2 flex flex-col gap-0.5 text-2xs font-medium text-ap-muted dark:text-ap-muted-dark min-w-0">
                <span>Date</span>
                <input
                  type="date"
                  aria-label="Workout Date"
                  value={workoutDate}
                  onChange={(e) => setWorkoutDate(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 sm:px-2.5 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                />
              </label>

              <label className="col-span-1 sm:col-span-2 sm:order-3 flex flex-col gap-0.5 text-2xs font-medium text-ap-muted dark:text-ap-muted-dark min-w-0">
                <span>Time</span>
                <input
                  type="time"
                  data-testid="clipboard-time-input"
                  aria-label="Practice Time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                />
              </label>
            </div>

            {audienceMode === 'INDIVIDUAL' && connectedAthletes.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {connectedAthletes.length > 10 && (
                  <input
                    type="search"
                    data-testid="clipboard-individual-search"
                    aria-label="Filter individual athletes"
                    value={individualSearch}
                    onChange={(e) => setIndividualSearch(e.target.value)}
                    placeholder={`Filter ${connectedAthletes.length} athletes by name...`}
                    className="w-full sm:w-64 min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs text-ap-ink dark:text-ap-chalk"
                  />
                )}
                <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto">
                  {connectedAthletes
                    .filter((ath) => {
                      const q = individualSearch.trim().toLowerCase();
                      return !q || ath.name.toLowerCase().includes(q);
                    })
                    .map((ath) => {
                      const selected = selectedAthleteIds.includes(ath.id);
                      return (
                        <button
                          key={ath.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            setSelectedAthleteIds((prev) =>
                              prev.includes(ath.id) ? prev.filter((x) => x !== ath.id) : [...prev, ath.id]
                            )
                          }
                          className={`min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-full text-2xs font-semibold cursor-pointer transition-colors ${
                            selected
                              ? 'bg-[var(--ap-school-accent-tint)] ap-text-brand'
                              : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                          }`}
                        >
                          {ath.name}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {showShorthandBox && (
              <div className="pt-2 border-t border-[var(--mr-wb-hairline)] flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  data-testid="clipboard-shorthand-input"
                  aria-label="Workout shorthand input"
                  value={shorthandInput}
                  onChange={(e) => setShorthandInput(e.target.value)}
                  placeholder="e.g. 2mi WU, 5×800m @ tempo (90s jog), 2mi CD"
                  className="flex-1 min-h-[44px] sm:min-h-[38px] rounded-full border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-4 text-xs text-ap-ink dark:text-ap-chalk"
                />
                <button
                  type="button"
                  data-testid="clipboard-parse-shorthand-btn"
                  onClick={() => applyShorthandText(shorthandInput)}
                  className="ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] px-4 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Parse Sets
                </button>
              </div>
            )}

            <details className="text-2xs">
              <summary className="cursor-pointer font-semibold text-ap-muted dark:text-ap-muted-dark select-none py-0.5 sm:py-1">
                Warm-up, cooldown &amp; custom name
              </summary>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
                <label className="sm:col-span-5 flex flex-col gap-1 font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                  <span>Session Name</span>
                  <input
                    type="text"
                    value={titleManuallyEdited ? workoutTitle : builtWorkout.setsSummary || workoutTitle}
                    onChange={(e) => { setTitleManuallyEdited(true); setWorkoutTitle(e.target.value); }}
                    className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-sans font-semibold text-ap-ink dark:text-ap-chalk"
                  />
                </label>
                <label className="sm:col-span-3 flex flex-col gap-1 font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                  <span className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={includeWarmup} onChange={(e) => setIncludeWarmup(e.target.checked)} />
                    <span>Warm-up</span>
                  </span>
                  <select disabled={!includeWarmup} value={warmupDistanceMeters} onChange={(e) => setWarmupDistanceMeters(Number(e.target.value))} className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs disabled:opacity-50">
                    {WARMUP_COOLDOWN_PRESETS.map((p) => <option key={`wu-${p.meters}`} value={p.meters}>{p.label}</option>)}
                  </select>
                </label>
                <label className="sm:col-span-2 flex flex-col gap-1 font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                  <span className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={includeCooldown} onChange={(e) => setIncludeCooldown(e.target.checked)} />
                    <span>Cooldown</span>
                  </span>
                  <select disabled={!includeCooldown} value={cooldownDistanceMeters} onChange={(e) => setCooldownDistanceMeters(Number(e.target.value))} className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs disabled:opacity-50">
                    {WARMUP_COOLDOWN_PRESETS.map((p) => <option key={`cd-${p.meters}`} value={p.meters}>{p.label}</option>)}
                  </select>
                </label>
                <label className="sm:col-span-2 flex flex-col gap-1 font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                  <span>Slot</span>
                  <select value={sessionSlot} onChange={(e) => setSessionSlot(e.target.value as 'SINGLE' | 'AM' | 'PM')} className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 text-xs">
                    <option value="SINGLE">Single</option>
                    <option value="AM">AM Double</option>
                    <option value="PM">PM Double</option>
                  </select>
                </label>
              </div>
            </details>
          </div>
        );
      })()}

      {/* Event-Group-Adaptive Prescription vs Distance Running Sets */}
      {prescriptionMode !== 'DISTANCE_PACE' && selectedEventGroup ? (
        <EventGroupWorkoutBlockEditor
          group={selectedEventGroup}
          mode={prescriptionMode}
          blocks={technicalBlocks}
          complexityTier={complexityTier}
          onChangeBlocks={setTechnicalBlocks}
          onApplyPresetMeta={(meta) => {
            if (!titleManuallyEdited) setWorkoutTitle(meta.title);
            setLocationName(meta.locationName);
            setLocationCategory(meta.locationCategory);
          }}
        />
      ) : (
      <div className="pt-2 sm:pt-2.5 border-t border-[var(--mr-wb-hairline)] space-y-1.5 sm:space-y-2">
        <div className="flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden sm:inline text-2xs font-mono uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark font-semibold shrink-0">
              Working Sets ({sets.length})
            </span>
            <span className="text-xs font-mono font-semibold text-ap-ink dark:text-ap-chalk truncate">
              {builtWorkout.setsSummary}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-expanded={showManualSetRows}
              onClick={() => setShowManualSetRows((prev) => !prev)}
              className="inline-flex sm:hidden ap-btn-secondary rounded-full !min-h-[44px] px-2.5 py-1 text-xs font-semibold items-center gap-1 cursor-pointer"
            >
              <span>{showManualSetRows ? 'Hide Sets' : 'Edit Sets'}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${showManualSetRows ? 'rotate-180' : ''}`}
              />
            </button>
            <button
              type="button"
              data-testid="clipboard-add-set-btn"
              onClick={handleAddSet}
              className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-2.5 sm:px-3 py-1 ap-text-brand text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Set</span>
            </button>
          </div>
        </div>

        <div className={showManualSetRows ? 'space-y-2' : 'hidden sm:block space-y-2'}>
          {sets.map((row, idx) => (
            <div
              key={row.id}
              data-testid={`clipboard-set-row-${idx}`}
              className="py-3 border-t border-[var(--mr-wb-hairline)] md:border-t-0 md:rounded-xl md:ap-card-inset md:p-2.5 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center text-xs"
            >
              <label className="sm:col-span-2 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>Reps</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  aria-label={`Set ${idx + 1} Reps`}
                  value={row.repCount}
                  onChange={(e) => {
                    const v = Math.max(1, Number(e.target.value) || 1);
                    setSets((prev) => prev.map((s) => (s.id === row.id ? { ...s, repCount: v } : s)));
                  }}
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                />
              </label>

              <label className="sm:col-span-2 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <div className="flex items-center justify-between gap-1">
                  <span>
                    {clipboardSport === 'Multisport'
                      ? idx === 0
                        ? 'Bike Mins'
                        : 'Run Mins'
                      : clipboardSport === 'Cycling' ||
                          clipboardSport === 'Strength' ||
                          row.measureMode === 'TIME_MINS'
                        ? 'Minutes'
                        : 'Distance'}
                  </span>
                  {clipboardSport === 'Running' && (
                    <button
                      type="button"
                      onClick={() =>
                        setSets((prev) =>
                          prev.map((s) =>
                            s.id === row.id
                              ? {
                                  ...s,
                                  measureMode: s.measureMode === 'TIME_MINS' ? 'DISTANCE_M' : 'TIME_MINS',
                                  durationMins: s.durationMins || 6,
                                }
                              : s
                          )
                        )
                      }
                      className="mr-action-quiet rounded-full px-2 py-0.5 text-2xs ap-text-brand cursor-pointer"
                    >
                      {row.measureMode === 'TIME_MINS' ? 'Use m' : 'Use min'}
                    </button>
                  )}
                </div>
                {clipboardSport === 'Cycling' ||
                clipboardSport === 'Strength' ||
                clipboardSport === 'Multisport' ||
                row.measureMode === 'TIME_MINS' ? (
                  <input
                    type="number"
                    min={1}
                    max={180}
                    aria-label={`Set ${idx + 1} Minutes`}
                    value={row.durationMins || 6}
                    onChange={(e) => {
                      const v = Math.max(1, Number(e.target.value) || 1);
                      setSets((prev) =>
                        prev.map((s) => (s.id === row.id ? { ...s, durationMins: v } : s))
                      );
                    }}
                    className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                  />
                ) : (
                  <select
                    aria-label={`Set ${idx + 1} Distance`}
                    value={row.repDistanceMeters}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setSets((prev) =>
                        prev.map((s) => (s.id === row.id ? { ...s, repDistanceMeters: v } : s))
                      );
                    }}
                    className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                  >
                    {(clipboardSport === 'Swimming' ? SWIM_REP_DISTS : VALID_REP_DISTS).map((dist) => (
                      <option key={`set-${idx}-d-${dist}`} value={dist}>
                        {dist}m
                      </option>
                    ))}
                  </select>
                )}
              </label>

              <label className="col-span-2 sm:col-span-3 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>
                  {clipboardSport === 'Cycling'
                    ? 'Target % FTP'
                    : clipboardSport === 'Swimming'
                      ? 'Swim Effort'
                      : clipboardSport === 'Multisport'
                        ? 'Brick Leg'
                        : 'Target Pace'}
                </span>
                {clipboardSport === 'Swimming' ? (
                  <div className="min-h-[44px] sm:min-h-[36px] rounded-[10px] bg-[var(--mr-wb-surface)] px-2 flex items-center font-mono text-xs text-teal-700 dark:text-teal-400">
                    Z3 CSS Threshold
                  </div>
                ) : clipboardSport === 'Multisport' ? (
                  <div className="min-h-[44px] sm:min-h-[36px] rounded-[10px] bg-[var(--mr-wb-surface)] px-2 flex items-center font-mono text-xs text-ap-ink dark:text-ap-chalk">
                    {idx === 0 ? 'Aero Bike (88% FTP)' : 'T2 Run Off-Bike (90%)'}
                  </div>
                ) : clipboardSport === 'Cycling' ? (
                  <select
                    aria-label={`Set ${idx + 1} Cycling Intensity`}
                    value={row.targetPctFtp || 90}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setSets((prev) => prev.map((s) => (s.id === row.id ? { ...s, targetPctFtp: v } : s)));
                    }}
                    className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                  >
                    <option value={70}>Z2 Endurance (70% FTP)</option>
                    <option value={88}>Z3 Sweet Spot (88% FTP)</option>
                    <option value={98}>Z4 Threshold (98% FTP)</option>
                    <option value={112}>Z5 VO2max (112% FTP)</option>
                    <option value={125}>Z6 Anaerobic (125% FTP)</option>
                  </select>
                ) : (
                  <select
                    aria-label={`Set ${idx + 1} Pace`}
                    value={row.intensity}
                    onChange={(e) => {
                      const v = e.target.value as VdotPodIntensity;
                      setSets((prev) => prev.map((s) => (s.id === row.id ? { ...s, intensity: v } : s)));
                    }}
                    className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                  >
                    <option value="RACE_400M">400m Pace</option>
                    <option value="RACE_800M">800m Pace</option>
                    <option value="RACE_1600M">Mile / 1600m Pace</option>
                    <option value="RACE_3200M">3200m / 2-Mile Pace</option>
                    <option value="INTERVAL_VO2">
                      {complexityTier === 'PRO' ? '5K Pace (VO2)' : 'Hard Repeats (5K Pace)'}
                    </option>
                    <option value="THRESHOLD_CV">
                      {complexityTier === 'PRO' ? 'Threshold / CV' : 'Tempo / Cruise Pace'}
                    </option>
                    <option value="SUB_THRESHOLD">
                      {complexityTier === 'PRO' ? 'Sub-Threshold' : 'Steady Aerobic Tempo'}
                    </option>
                    <option value="EASY">Easy / Stride</option>
                  </select>
                )}
              </label>

              <label className="sm:col-span-2 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>Rep Rest</span>
                <select
                  aria-label={`Set ${idx + 1} Rep Rest`}
                  value={row.restLabel}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSets((prev) => prev.map((s) => (s.id === row.id ? { ...s, restLabel: v } : s)));
                  }}
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                >
                  <option value="60s jog">60s jog</option>
                  <option value="90s jog">90s jog</option>
                  <option value="2m jog">2:00 jog</option>
                  <option value="150s jog">2:30 jog</option>
                  <option value="3m walk">3:00 walk</option>
                </select>
              </label>

              {idx < sets.length - 1 && (
                <label className="sm:col-span-2 flex flex-col gap-0.5 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                  <span>Set Rest After</span>
                  <select
                    aria-label={`Set ${idx + 1} Rest After`}
                    value={row.setRestAfterSecs}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setSets((prev) =>
                        prev.map((s) => (s.id === row.id ? { ...s, setRestAfterSecs: v } : s))
                      );
                    }}
                    className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono text-xs text-ap-ink dark:text-ap-chalk"
                  >
                    <option value={0}>None</option>
                    <option value={120}>2:00 rest</option>
                    <option value={180}>3:00 rest</option>
                    <option value={240}>4:00 rest</option>
                  </select>
                </label>
              )}

              <div className="sm:col-span-1 flex items-end justify-end h-full">
                {sets.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove Set ${idx + 1}`}
                    onClick={() => setSets((prev) => prev.filter((s) => s.id !== row.id))}
                    className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center text-ap-muted hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      )}

      <WorkoutDailyCoveragePanel
        workoutDate={workoutDate}
        activeTeam={activeTeam}
        connectedAthletes={connectedAthletes}
        audienceMode={audienceMode}
        selectedAthleteIds={selectedAthleteIds}
        onSelectUnassignedAthlete={(athleteId) => {
          setAudienceMode('INDIVIDUAL');
          setSelectedAthleteIds((prev) =>
            prev.includes(athleteId) ? prev : [...prev, athleteId]
          );
        }}
        onSelectAllUnassigned={(athleteIds) => {
          setAudienceMode('INDIVIDUAL');
          setSelectedAthleteIds(athleteIds);
        }}
      />

      {/* Optional Athlete Tweak Disclosure */}
      {activeTeam && activeTeam.memberships.some((m) => m.role === 'ATHLETE') && (
        <details className="pt-1.5 sm:pt-2.5 border-t border-[var(--mr-wb-hairline)] md:border-t-0 md:rounded-xl md:ap-card-inset md:px-3 md:py-2 text-xs">
          <summary className="min-h-[44px] md:min-h-0 flex items-center cursor-pointer font-semibold text-ap-ink dark:text-ap-chalk select-none">
            Individual Tweaks ({Object.keys(athleteOverrides).length} customized)
          </summary>
          <div className="pt-2 grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              aria-label="Select athlete to customize"
              value={overrideAthleteId}
              onChange={(e) => setOverrideAthleteId(e.target.value)}
              className="sm:col-span-4 min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 text-xs"
            >
              <option value="">Choose athlete…</option>
              {activeTeam.memberships
                .filter((m) => m.role === 'ATHLETE')
                .map((m) => (
                  <option key={m.membershipId} value={m.membershipId}>
                    {m.invitedName}
                  </option>
                ))}
            </select>
            <input
              type="text"
              aria-label="Custom shorthand for selected athlete"
              value={overrideSyntax}
              onChange={(e) => setOverrideSyntax(e.target.value)}
              placeholder="e.g. 1mi warm-up, 3x800m at mile pace, 1mi cooldown"
              className="sm:col-span-6 min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                if (!overrideAthleteId || !overrideSyntax.trim()) return;
                setAthleteOverrides((prev) => ({
                  ...prev,
                  [overrideAthleteId]: { workoutSyntax: overrideSyntax.trim() },
                }));
                setOverrideSyntax('');
              }}
              className="sm:col-span-2 ap-btn-secondary !min-h-[44px] sm:!min-h-[38px] ap-text-brand font-semibold cursor-pointer"
            >
              Save Tweak
            </button>
          </div>
        </details>
      )}

      {/* Primary Action Bar (2 crisp buttons: Open in Timer & Assign Workout) */}
      <div className="pt-2 sm:pt-2.5 border-t border-[var(--mr-wb-hairline)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {clipboardSport === 'Running' && (
            <button
              type="button"
              data-testid="clipboard-launch-stopwatch-btn"
              onClick={handleLaunchStopwatch}
              className="ap-btn-secondary rounded-full flex-1 md:flex-none !min-h-[44px] sm:!min-h-[40px] px-4 py-2 text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Timer className="w-4 h-4 ap-text-brand" />
              <span>Open in Timer</span>
            </button>
          )}

          <button
            type="button"
            data-testid="clipboard-assign-workout-btn"
            disabled={isAssigning}
            onClick={() => void handleAssignWorkout()}
            className="ap-btn-primary rounded-full flex-1 md:flex-none !min-h-[44px] sm:!min-h-[40px] px-5 py-2 text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Send className="w-4 h-4" weight="bold" />
            <span>{isAssigning ? 'Assigning…' : 'Assign Workout'}</span>
          </button>
        </div>

        {assignFeedback && (
          <span className="text-xs font-sans font-semibold text-emerald-700 dark:text-emerald-300">
            {assignFeedback}
          </span>
        )}
      </div>

      {/* Collapsible Pace Groups & Stopwatch Wave Start (Track & XC Running) */}
      {clipboardSport === 'Running' && (
        <div className="pt-2 border-t border-[var(--mr-wb-hairline)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              data-testid="clipboard-toggle-pods"
              aria-expanded={showPodPreview}
              onClick={() => setShowPodPreview((prev) => !prev)}
              className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[34px] px-3 inline-flex items-center gap-1.5 text-xs font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span>Pace Groups &amp; Split Targets ({multiSetPreview.length})</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showPodPreview ? 'rotate-180' : ''}`}
              />
            </button>
            {showPodPreview && (
              <div
                role="group"
                aria-label="Stopwatch Wave Mode"
                className="mr-segmented-control text-xs font-semibold"
              >
                {(
                  [
                    {
                      id: 'MASS',
                      label: 'Mass Gun',
                      tip: 'Start every athlete simultaneously on one master gun.',
                    },
                    {
                      id: 'POD_10S',
                      label: 'Pod +10s',
                      tip: 'Stagger each pace pod 10 seconds apart so groups stay spaced on the track.',
                    },
                    {
                      id: 'PURSUIT',
                      label: 'Pursuit',
                      tip: 'Start slower pods first based on target pace so all pods finish each rep together.',
                    },
                  ] as const
                ).map((opt) => (
                  <ActionTooltip key={opt.id} tip={opt.tip}>
                    <button
                      type="button"
                      aria-pressed={stopwatchWaveMode === opt.id}
                      onClick={() => setStopwatchWaveMode(opt.id)}
                      className="mr-segmented-btn min-h-[44px] md:min-h-[32px]"
                    >
                      {opt.label}
                    </button>
                  </ActionTooltip>
                ))}
              </div>
            )}
          </div>

          {showPodPreview && (
            <div
              data-testid="clipboard-pod-preview"
              className="mr-mobile-divider-list md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-2"
            >
              {multiSetPreview.map((pod) => (
                <div
                  key={pod.podId}
                  className="py-2.5 md:rounded-xl md:ap-card-inset md:p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                      {pod.podName} · {pod.athletes.length} runners
                    </span>
                  </div>
                  <div className="text-2xs text-ap-muted dark:text-ap-muted-dark truncate">
                    {pod.athletes.map((a) => a.name).join(', ')}
                  </div>
                  <div className="pt-1 border-t border-[var(--mr-wb-hairline)] space-y-0.5 font-mono text-2xs">
                    {pod.setSplits.map((sp) => (
                      <div key={`${pod.podId}-s-${sp.setIndex}`} className="flex justify-between gap-2">
                        <span className="text-ap-muted dark:text-ap-muted-dark truncate">{sp.summaryLabel}</span>
                        <span className="font-bold ap-text-brand shrink-0">
                          {sp.formattedSplit}/rep
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <MobileBottomSheet
        isOpen={showMobileActionsSheet}
        onClose={() => setShowMobileActionsSheet(false)}
        testId="mobile-clipboard-actions-sheet"
        title="More Workout Tools"
        subtitle={workoutTitle.trim() || builtWorkout.setsSummary || 'Coach Workout'}
      >
        <div className="space-y-4 text-sm">
          <div className="space-y-1.5">
            <div className="text-2xs font-mono font-semibold text-ap-muted dark:text-ap-muted-dark">
              Sport
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sportOptions.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  aria-pressed={clipboardSport === sp.id}
                  onClick={() => {
                    handleSelectSport(sp.id);
                    setShowMobileActionsSheet(false);
                  }}
                  className={`min-h-[44px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    clipboardSport === sp.id
                      ? 'bg-[var(--ap-school-accent-tint)] ap-text-brand'
                      : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                  }`}
                >
                  <span>{sp.label}</span>
                  {clipboardSport === sp.id && <Check className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>
          </div>

          <div className="mr-mobile-divider-list border-t border-[var(--mr-wb-hairline)]">
            {[
              { id: 'library', label: isSavingLibrary ? 'Saving to Library…' : 'Save to Team Library', icon: <Plus className="w-4 h-4 ap-text-brand shrink-0" />, disabled: isSavingLibrary, onClick: () => void handleSaveToLibrary() },
              { id: 'copy', label: copiedSheet ? 'Copied Split Sheet' : 'Copy Split Sheet', icon: copiedSheet ? <Check className="w-4 h-4 text-[#059669] shrink-0" /> : <Copy className="w-4 h-4 ap-text-brand shrink-0" />, onClick: handleCopySheet },
              { id: 'print', label: 'Print Sheet', icon: <ClipboardText className="w-4 h-4 ap-text-brand shrink-0" />, onClick: handlePrintPodSheet },
              { id: 'share', label: 'Share Link / PNG', icon: <ShareNetwork className="w-4 h-4 ap-text-brand shrink-0" />, onClick: handleShareWorkout },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={'disabled' in item ? item.disabled : false}
                onClick={() => {
                  setShowMobileActionsSheet(false);
                  item.onClick();
                }}
                className="mr-mobile-divider-row w-full text-left font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
              </button>
            ))}

            <details className="py-1">
              <summary className="mr-mobile-divider-row w-full text-left font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer select-none">
                <span>Send to Watch</span>
              </summary>
              <div className="pl-2 space-y-0.5 pb-1">
                <CalendarWatchPushItems
                  options={watchPushOptions}
                  testIdPrefix="mobile-clipboard-push"
                  itemClassName="mr-mobile-divider-row w-full text-left text-sm font-medium text-ap-ink dark:text-ap-chalk inline-flex items-center gap-2.5 cursor-pointer"
                  onAfterClick={() => setShowMobileActionsSheet(false)}
                  onPushResult={(msg) => setAssignFeedback(msg)}
                />
                {[
                  { id: 'fit', label: 'Download .FIT', onClick: handleExportFit },
                  { id: 'zwo', label: 'Download .ZWO', onClick: handleExportZwo },
                  ...(clipboardSport === 'Cycling'
                    ? [{ id: 'erg', label: 'Download .ERG', onClick: handleExportErg }]
                    : []),
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setShowMobileActionsSheet(false);
                      item.onClick();
                    }}
                    className="mr-mobile-divider-row w-full text-left text-sm font-medium text-ap-ink dark:text-ap-chalk cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Download className="w-4 h-4 ap-text-brand shrink-0" />
                      <span>{item.label}</span>
                    </span>
                  </button>
                ))}
              </div>
            </details>
          </div>
        </div>
      </MobileBottomSheet>
    </section>
  );
};
