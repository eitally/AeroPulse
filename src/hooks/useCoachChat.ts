import { useCallback, useRef, useState } from 'react';
import type {
  AnnualMileageGoal,
  AthleteProfile,
  CoachChatMessage,
  DistanceUnit,
  EnvironmentFilter,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  TargetGoal,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import { INITIAL_CHAT_MESSAGES } from '../data/mockTelemetry';
import { getLocalDateIso, shiftIsoDate } from '../utils/dateIso';
import { computeAnnualMileageSummary, formatDistance } from '../utils/formatters';
import { getSavedIntervalsHeaders } from '../utils/telemetryStorage';
import { resolveAthleteAgeTier } from '../physiology/ageAndComplianceEngine';

interface UseCoachChatParams {
  latestWellness: UnifiedWellnessDay | null;
  effectiveActivities: UnifiedActivity[];
  effectiveAthleteProfile: AthleteProfile;
  effectiveWellnessDays: UnifiedWellnessDay[];
  effectiveAnnualMileageGoals: AnnualMileageGoal[];
  envFilter: EnvironmentFilter;
  distanceUnit: DistanceUnit;
  effectivePlannedEvents: PlannedWorkoutEvent[];
  effectiveTargetGoals: TargetGoal[];
  sessionCheckIns?: SessionCheckInRecord[];
}

export function useCoachChat({
  latestWellness,
  effectiveActivities,
  effectiveAthleteProfile,
  effectiveWellnessDays,
  effectiveAnnualMileageGoals,
  envFilter,
  distanceUnit,
  effectivePlannedEvents,
  effectiveTargetGoals,
  sessionCheckIns = [],
}: UseCoachChatParams) {
  const [isCoachDrawerOpen, setIsCoachDrawerOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<CoachChatMessage[]>(INITIAL_CHAT_MESSAGES);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [coachDraftPrompt, setCoachDraftPrompt] = useState('');
  const chatAbortRef = useRef<AbortController | null>(null);

  const buildTelemetrySummaryForGemini = useCallback(async () => {
    const today = effectiveWellnessDays[effectiveWellnessDays.length - 1];
    const runGoal =
      effectiveAnnualMileageGoals.find((g) => g.sportCategory === 'Running')
        ?.targetDistanceMeters || 2414016;
    const bikeGoal =
      effectiveAnnualMileageGoals.find((g) => g.sportCategory === 'Cycling')
        ?.targetDistanceMeters || 8046720;

    // Clean-Room Firewall (Strava API Agreement Sec 5.3): filter out Strava-only activities BEFORE computing any AI aggregates
    const firstPartyBadges = [
      'garmin',
      'fit',
      'wahoo',
      'coros',
      'suunto',
      'polar',
      'apple',
      'intervals',
      'stopwatch',
      'manual',
      'official fat',
      'sample',
    ];
    const firstPartyActivitiesOnly = effectiveActivities.filter((a) => {
      const badges = Array.isArray(a.sourceBadges)
        ? a.sourceBadges.map((b) => String(b).toLowerCase())
        : [];
      const hasHardware = badges.some((b) => firstPartyBadges.some((tok) => b.includes(tok)));
      const hasStrava =
        Boolean(a.stravaId) ||
        badges.includes('strava') ||
        String(a.id || '').toLowerCase().includes('strava');
      if (hasStrava && !hasHardware) return false;
      return hasHardware;
    });

    const runSummary = computeAnnualMileageSummary(
      'Running',
      runGoal,
      firstPartyActivitiesOnly,
      envFilter
    );
    const bikeSummary = computeAnnualMileageSummary(
      'Cycling',
      bikeGoal,
      firstPartyActivitiesOnly,
      envFilter
    );

    const ageCompliance = resolveAthleteAgeTier({
      birthMonthYear: effectiveAthleteProfile.birthMonthYear,
    });
    const effectiveHideWeight = Boolean(
      effectiveAthleteProfile.safeSportHideWeight || ageCompliance.isMinorU18
    );
    const sanitizedToday =
      today && effectiveHideWeight
        ? { ...today, weightKg: undefined, bmi: undefined, bodyFatPct: undefined }
        : today;

    const cleanRecentWorkouts = firstPartyActivitiesOnly
      .slice(0, 10)
      .map((a) => ({
        date: a.startDateLocal.slice(0, 10),
        name: a.name,
        sport: a.sportCategory,
        environment: a.environment,
        subType: a.subType,
        distance: formatDistance(a.distanceMeters, distanceUnit, 1),
        durationMins: Math.round(a.movingTimeSecs / 60),
        load: a.trainingLoad,
        decouplingPct: a.aerobicDecouplingPct,
        npWatts: a.normalizedPower,
        avgHr: a.avgHr,
        sourceBadges: Array.isArray(a.sourceBadges) ? a.sourceBadges : [],
      }));

    const isStravaOnlyAthlete =
      effectiveActivities.length > 0 && firstPartyActivitiesOnly.length === 0;
    const cleanTodayWellness =
      sanitizedToday && isStravaOnlyAthlete
        ? {
            ...sanitizedToday,
            ctl: 0,
            atl: 0,
            tsb: 0,
            rampRate: 0,
            loadRatio: 0,
            dailyLoad: 0,
          }
        : sanitizedToday;

    const athleteThresholds = {
      ftp: effectiveAthleteProfile.ftp,
      indoorFtp: effectiveAthleteProfile.indoorFtp,
      lthr: effectiveAthleteProfile.lthr,
      runLthr: effectiveAthleteProfile.runLthr || effectiveAthleteProfile.lthr,
      thresholdPaceSecsPerKm: effectiveAthleteProfile.thresholdPaceSecsPerKm,
      primarySport: effectiveAthleteProfile.primarySport,
    };

    let firstPartyOrtho: { impactAcwr: number; riskTier: string } | null = null;
    if (firstPartyActivitiesOnly.length > 0) {
      const { evaluateOrthopedicInterference } = await import('../physiology/orthopedicEngine');
      firstPartyOrtho = evaluateOrthopedicInterference(
        firstPartyActivitiesOnly,
        effectiveAthleteProfile,
        effectivePlannedEvents,
        getLocalDateIso()
      );
    }

    return {
      localDateIso: getLocalDateIso(),
      latestWellness: cleanTodayWellness,
      todayWellness: cleanTodayWellness,
      ...(firstPartyOrtho
        ? {
            orthopedicGuardrail: {
              impactAcwr: Number(firstPartyOrtho.impactAcwr.toFixed(2)),
              highImpact: firstPartyOrtho.riskTier === 'HIGH_IMPACT_GUARDRAIL',
              riskTier: firstPartyOrtho.riskTier,
            },
          }
        : {}),
      athleteThresholds,
      safeSportHideWeight: effectiveHideWeight,
      ...(ageCompliance.isMinorU18 ? { isMinorU18: true } : {}),
      garminHealthSummary: today
        ? {
            trainingStatus: today.garminTrainingStatus,
            trainingStatusReason: today.trainingStatusReason,
            sleepHours: (today.sleepSecs / 3600).toFixed(1),
            sleepScore: today.sleepScore,
            sleepDebtHours7d: ((today.sleepDebt7dSecs || 0) / 3600).toFixed(1),
            hrvRMSSD: today.hrvRMSSD,
            hrvStatus: today.hrvStatus,
            hrvNormalCorridor: `${today.hrvNormalBandLow || 44}-${today.hrvNormalBandHigh || 62} ms`,
            restingHR: today.restingHR,
            rideEftp: today.rideEftp,
            runEftp: today.runEftp,
            ...(isStravaOnlyAthlete
              ? {}
              : {
                  ctl: today.ctl,
                  atl: today.atl,
                  tsb: today.tsb,
                }),
          }
        : undefined,
      activeEnvironmentFilter: envFilter,
      runningAnnualMileage: {
        ytdCombined: formatDistance(runSummary.combinedTotalMeters, distanceUnit, 1),
        ytdOutdoor: formatDistance(runSummary.outdoorMeters, distanceUnit, 1),
        ytdIndoorTreadmill: formatDistance(runSummary.indoorMeters, distanceUnit, 1),
        annualTarget: formatDistance(runSummary.targetMeters, distanceUnit, 0),
        deltaVsSchedule: formatDistance(runSummary.deltaVsScheduleMeters, distanceUnit, 1),
      },
      cyclingAnnualMileage: {
        ytdCombined: formatDistance(bikeSummary.combinedTotalMeters, distanceUnit, 1),
        ytdOutdoor: formatDistance(bikeSummary.outdoorMeters, distanceUnit, 1),
        ytdIndoorSmartTrainer: formatDistance(bikeSummary.indoorMeters, distanceUnit, 1),
        annualTarget: formatDistance(bikeSummary.targetMeters, distanceUnit, 0),
        deltaVsSchedule: formatDistance(bikeSummary.deltaVsScheduleMeters, distanceUnit, 1),
      },
      recentWorkouts: cleanRecentWorkouts,
      recentCheckIns: sessionCheckIns.slice(0, 7).map((c) => ({
        date: c.date,
        rpe: c.rpe,
        legFeel: c.legFeel,
        painFlag: c.painFlag,
        painArea: c.painArea,
        note: c.sorenessNote,
      })),
      officialRacePrs: firstPartyActivitiesOnly
        .filter((a) => Boolean(a.officialRaceData))
        .slice(0, 10)
        .map((a) => ({
          event: a.officialRaceData?.eventLabel || a.name,
          timeSecs: a.officialRaceData?.fatTimeSecs || a.movingTimeSecs,
          date: (a.startDateLocal || '').slice(0, 10),
        })),
      upcomingPlannedWorkouts: effectivePlannedEvents.slice(0, 8),
      targetGoals: effectiveTargetGoals,
      athleteProfile: {
        ...(effectiveHideWeight ? {} : { weightKg: effectiveAthleteProfile.weightKg }),
        safeSportHideWeight: effectiveHideWeight,
        restingHr: effectiveAthleteProfile.restingHr,
        ftp: effectiveAthleteProfile.ftp,
        indoorFtp: effectiveAthleteProfile.indoorFtp,
        lthr: effectiveAthleteProfile.lthr,
        maxHr: effectiveAthleteProfile.maxHr,
        runFtp: effectiveAthleteProfile.runFtp,
        powerZones: effectiveAthleteProfile.powerZones,
        hrZones: effectiveAthleteProfile.hrZones,
      },
    };
  }, [
    effectiveWellnessDays,
    effectiveAnnualMileageGoals,
    effectiveActivities,
    envFilter,
    distanceUnit,
    effectivePlannedEvents,
    effectiveTargetGoals,
    effectiveAthleteProfile,
    sessionCheckIns,
  ]);

  const buildClientCoachFallback = useCallback(
    (
      userText: string,
      orthoSummary?: { impactAcwr?: number; highImpact?: boolean }
    ): Omit<CoachChatMessage, 'id' | 'role' | 'timestamp'> => {
      const hasAnyTelemetry = Boolean(latestWellness || effectiveActivities.length > 0);
      const ctl = latestWellness?.ctl ?? 0;
      const atl = latestWellness?.atl ?? 0;
      const tsb = latestWellness?.tsb ?? Number((ctl - atl).toFixed(1));
      const hrv = latestWellness?.hrvRMSSD ?? 0;
      const hrvStatus = latestWellness?.hrvStatus || 'Not synced';
      const sleepScore = latestWellness?.sleepScore ?? 0;
      const sleepHours = latestWellness?.sleepSecs
        ? Number((latestWellness.sleepSecs / 3600).toFixed(1))
        : 0;
      const ftp = effectiveAthleteProfile?.ftp || 250;
      const primarySport = String(effectiveAthleteProfile?.primarySport || '').toLowerCase();
      const thPaceKm = effectiveAthleteProfile?.thresholdPaceSecsPerKm || 0;
      const latestPain = sessionCheckIns.find((c) => c.painFlag);
      const impactAcwr = Number(orthoSummary?.impactAcwr || 0);
      const isHighImpact = Boolean(orthoSummary?.highImpact || impactAcwr >= 1.3);
      const isRecoveryNeeded =
        Boolean(latestPain) ||
        isHighImpact ||
        (hasAnyTelemetry &&
          (tsb < -15 ||
            (sleepScore > 0 && sleepScore < 65) ||
            /unbalanced|low|poor/i.test(hrvStatus)));
      const wantsBike = /cycl|bike|ride|trainer|spin|watts/i.test(userText);
      const isRunnerPrimary =
        primarySport.includes('run') ||
        primarySport.includes('track') ||
        primarySport.includes('xc') ||
        (thPaceKm > 150 && thPaceKm < 540 && !primarySport.includes('cycl'));
      const wantsRun =
        !latestPain &&
        !isHighImpact &&
        ((/run|track|pace|5k|10k|marathon|threshold run/i.test(userText) && !wantsBike) ||
          (isRunnerPrimary && !wantsBike));
      const todayIso = getLocalDateIso();
      const tomorrowIso = shiftIsoDate(todayIso, 1);

      const primaryWorkout: PlannedWorkoutEvent = isRecoveryNeeded
        ? {
            id: `ai-local-${Date.now()}-1`,
            date: todayIso,
            name: wantsRun
              ? 'Autonomic Recovery Aerobic Flush (Z1/Z2)'
              : 'Active Recovery Spin & Parasympathetic Reset',
            sportCategory: wantsRun ? 'Running' : 'Cycling',
            environmentPreference: 'FLEXIBLE',
            plannedDurationSecs: 2700,
            plannedLoad: 34,
            targetZoneSummary: 'Z1–Z2 Active Recovery',
            workoutSyntax: wantsRun
              ? 'Warmup\n- 10m Z1 Pace\n\nMain Set\n- 25m Z2 Easy Pace\n\nCooldown\n- 10m Z1 Jog'
              : 'Warmup\n- 10m 50% FTP\n\nMain Set\n- 25m 58% FTP 90rpm\n\nCooldown\n- 10m 48% FTP',
            description: hasAnyTelemetry
              ? `Adapted for TSB ${tsb >= 0 ? `+${tsb}` : tsb}${hrv > 0 ? ` and HRV ${hrv}ms (${hrvStatus})` : ''}.`
              : 'Baseline aerobic recovery session.',
          }
        : wantsRun
          ? {
              id: `ai-local-${Date.now()}-1`,
              date: todayIso,
              name: 'Cruise Threshold + Aerobic Economy',
              sportCategory: 'Running',
              environmentPreference: 'OUTDOOR',
              plannedDurationSecs: 3600,
              plannedLoad: 72,
              targetZoneSummary: 'Z4 Threshold Intervals',
              workoutSyntax:
                'Warmup\n- 15m Easy Z2\n- 4x20s Strides\n\nMain Set\n- 3x8m at Half Marathon Pace (Z4)\n- 2m Recovery Jog\n\nCooldown\n- 10m Z1 Jog',
              description:
                'Sub-lactate threshold intervals targeting mitochondrial density with manageable acute fatigue.',
            }
          : {
              id: `ai-local-${Date.now()}-1`,
              date: todayIso,
              name: 'Sweet Spot Sustained Aerobic Power',
              sportCategory: 'Cycling',
              environmentPreference: 'INDOOR',
              plannedDurationSecs: 3900,
              plannedLoad: 68,
              targetZoneSummary: '88%–94% FTP Sustained',
              workoutSyntax: `Warmup\n- 10m ramp to 65% FTP\n- 3x1m fast cadence 100rpm\n\nMain Set\n- 2x16m at ${Math.round(
                ftp * 0.9
              )}W (90% FTP)\n- 5m recovery at 50% FTP\n\nCooldown\n- 8m easy spin`,
              description: `Precision sweet-spot intervals adapted for your ${ftp}W threshold baseline.`,
            };

      const secondaryWorkout: PlannedWorkoutEvent = {
        id: `ai-local-${Date.now()}-2`,
        date: tomorrowIso,
        name: 'Aerobic Foundation + Neuromuscular Strides',
        sportCategory: wantsRun ? 'Running' : 'Cycling',
        environmentPreference: 'FLEXIBLE',
        plannedDurationSecs: 3000,
        plannedLoad: 42,
        targetZoneSummary: 'Zone 2 Aerobic Base',
        workoutSyntax: wantsRun
          ? 'Warmup\n- 10m Z1 Easy\n\nMain Set\n- 35m Steady Z2 Pace\n- 4x20s relaxed accelerations\n\nCooldown\n- 5m Walk/Jog'
          : 'Warmup\n- 10m 55% FTP\n\nMain Set\n- 35m 68% FTP Steady Spin (88-92 rpm)\n\nCooldown\n- 5m 50% FTP',
        description: 'Capillary bed development and mitochondrial enzyme recovery.',
      };

      const cited: string[] = [
        `Chronic Training Load (CTL): ${ctl} TSS/day`,
        `Training Stress Balance (TSB): ${tsb >= 0 ? `+${tsb}` : tsb} (${
          tsb < -20 ? 'High Fatigue' : tsb < -5 ? 'Productive Overload' : 'Fresh/Primed'
        })`,
      ];
      if (hrv > 0) {
        cited.push(`Overnight HRV: ${hrv} ms RMSSD (${hrvStatus})`);
      }
      if (sleepScore > 0) {
        cited.push(`Sleep Quality: ${sleepScore}/100 (${sleepHours} hrs)`);
      }
      if (impactAcwr > 0) {
        cited.push(`7d Run Impact: ${impactAcwr.toFixed(2)}×`);
      }
      if (latestPain) {
        cited.push(`Pain Flag: ${latestPain.painArea || 'Tightness'}`);
      }
      if (isRunnerPrimary && thPaceKm > 150 && thPaceKm < 540) {
        const unitSecs = distanceUnit === 'mi' ? Math.round(thPaceKm * 1.609344) : Math.round(thPaceKm);
        cited.push(
          `Threshold Pace (LT2): ${Math.floor(unitSecs / 60)}:${String(unitSecs % 60).padStart(2, '0')}/${distanceUnit}`
        );
      } else {
        cited.push(`Current Functional Threshold: ${ftp}W`);
      }

      return {
        content: isRecoveryNeeded
          ? `Based on your current autonomic readiness indicators (TSB ${tsb >= 0 ? `+${tsb}` : tsb}, ${
              sleepScore > 0 ? `Sleep Score ${sleepScore}/100` : ''
            }${hrv > 0 ? `, HRV ${hrv}ms` : ''}), your central nervous system requires an active recovery intervention today rather than high-intensity threshold load. I have staged a parasympathetic recovery session below.`
          : `Your physiological markers indicate a productive training window (CTL ${ctl}, TSB ${tsb >= 0 ? `+${tsb}` : tsb}${
              hrv > 0 ? `, HRV ${hrv}ms ${hrvStatus}` : ''
            }). Your neuromuscular and cardiovascular systems are well-adapted for today’s structured target stimulus:`,
        citedMetrics: cited,
        proposedWorkouts: [primaryWorkout, secondaryWorkout],
      };
    },
    [latestWellness, effectiveActivities.length, effectiveAthleteProfile, sessionCheckIns, distanceUnit]
  );

  const userCancelledChatRef = useRef<boolean>(false);

  const handleCancelSendChat = useCallback(() => {
    userCancelledChatRef.current = true;
    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
      chatAbortRef.current = null;
    }
    setIsSendingChat(false);
  }, []);

  const handleSendChatMessage = async (userText: string) => {
    const cleanText =
      userText.trim() ||
      'Analyze my Garmin Sleep, HRV, and CTL/TSB readiness and prescribe today’s optimal workout.';
    const userMsg: CoachChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: cleanText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setIsSendingChat(true);
    userCancelledChatRef.current = false;

    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
    }
    const controller = new AbortController();
    chatAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 10000);

    let telemetrySummaryForGemini: Awaited<ReturnType<typeof buildTelemetrySummaryForGemini>> | null = null;
    try {
      telemetrySummaryForGemini = await buildTelemetrySummaryForGemini();
      const resp = await fetch('/api/coach/chat', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getSavedIntervalsHeaders() },
        signal: controller.signal,
        body: JSON.stringify({
          message: cleanText,
          history: chatMessages.map((m) => ({ role: m.role, content: m.content })),
          telemetrySummary: telemetrySummaryForGemini,
        }),
      });
      window.clearTimeout(timeoutId);
      const data = await resp.json();
      const fallback = buildClientCoachFallback(
        cleanText,
        telemetrySummaryForGemini?.orthopedicGuardrail
      );
      const assistantMsg: CoachChatMessage = {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        content: resp.ok && data.reply ? data.reply : fallback.content,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        citedMetrics:
          Array.isArray(data.citedMetrics) && data.citedMetrics.length > 0
            ? data.citedMetrics
            : fallback.citedMetrics,
        proposedWorkouts:
          Array.isArray(data.proposedWorkouts) && data.proposedWorkouts.length > 0
            ? data.proposedWorkouts
            : fallback.proposedWorkouts,
      };
      setChatMessages((prev) => [...prev, assistantMsg]);
    } catch {
      window.clearTimeout(timeoutId);
      if (userCancelledChatRef.current) {
        return;
      }
      const fallback = buildClientCoachFallback(
        cleanText,
        telemetrySummaryForGemini?.orthopedicGuardrail
      );
      setChatMessages((prev) => [
        ...prev,
        {
          id: `ai-local-${Date.now()}`,
          role: 'assistant',
          content: fallback.content,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          citedMetrics: fallback.citedMetrics,
          proposedWorkouts: fallback.proposedWorkouts,
        },
      ]);
    } finally {
      chatAbortRef.current = null;
      setIsSendingChat(false);
    }
  };

  const handleOpenCoachWithPrompt = useCallback((prompt: string) => {
    if (prompt.trim()) {
      setCoachDraftPrompt(prompt.trim());
    }
    setIsCoachDrawerOpen(true);
  }, []);

  return {
    isCoachDrawerOpen,
    setIsCoachDrawerOpen,
    chatMessages,
    setChatMessages,
    isSendingChat,
    coachDraftPrompt,
    setCoachDraftPrompt,
    handleSendChatMessage,
    handleCancelSendChat,
    handleOpenCoachWithPrompt,
  };
}
