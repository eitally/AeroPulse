import { useMemo } from 'react';
import type {
  AnnualMileageGoal,
  AthleteGearItem,
  AthletePrivacySettings,
  AthleteProfile,
  ConnectedAthleteRecord,
  ConnectionStatus,
  PlannedWorkoutEvent,
  TargetGoal,
  TeamSummaryWithRole,
  ThreshUser,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import { applyAthletePrivacyShield } from '../data/athleteRosterData';
import {
  inferPrimarySportFromActivities,
  isGenericAthleteName,
  mergeActivitiesNonDestructive,
} from '../utils/telemetryStorage';
import { sortPlannedEventsChronologically } from '../utils/workoutScheduleUtils';
import { buildMergedTeamBroadcastEvents } from './useTeamRoster';
import { resolveAthleteAgeTier } from '../physiology/ageAndComplianceEngine';

interface UseEffectiveWorkspaceTelemetryParams {
  activeConnectedAthlete: ConnectedAthleteRecord | null;
  isSampleDemoMode: boolean;
  sampleDemoWellnessDays: UnifiedWellnessDay[];
  wellnessDays: UnifiedWellnessDay[];
  sampleDemoActivities: UnifiedActivity[];
  activities: UnifiedActivity[];
  myTeamRecordedActivities: UnifiedActivity[];
  sampleDemoPlannedEvents: PlannedWorkoutEvent[];
  plannedEvents: PlannedWorkoutEvent[];
  effectiveTeams: TeamSummaryWithRole[];
  effectiveActiveTeam: TeamSummaryWithRole | null;
  effectiveExplicitPersonalMode: boolean;
  sampleDemoProfile: AthleteProfile;
  athleteProfile: AthleteProfile;
  currentUser: ThreshUser | null;
  sampleDemoTargetGoals: TargetGoal[];
  targetGoals: TargetGoal[];
  sampleDemoAnnualGoals: AnnualMileageGoal[];
  annualMileageGoals: AnnualMileageGoal[];
  sampleDemoGearItems: AthleteGearItem[];
  gearItems: AthleteGearItem[];
  sampleDemoPrivacySettings: AthletePrivacySettings;
  selfPrivacySettings: AthletePrivacySettings;
  connectionStatus: ConnectionStatus;
}

/**
 * Resolves effective workspace telemetry (privacy-shielded connected athlete, ephemeral demo,
 * or local authenticated athlete) plus SafeSport profile guardrails and athlete display identity.
 */
export function useEffectiveWorkspaceTelemetry({
  activeConnectedAthlete,
  isSampleDemoMode,
  sampleDemoWellnessDays,
  wellnessDays,
  sampleDemoActivities,
  activities,
  myTeamRecordedActivities,
  sampleDemoPlannedEvents,
  plannedEvents,
  effectiveTeams,
  effectiveActiveTeam,
  effectiveExplicitPersonalMode,
  sampleDemoProfile,
  athleteProfile,
  currentUser,
  sampleDemoTargetGoals,
  targetGoals,
  sampleDemoAnnualGoals,
  annualMileageGoals,
  sampleDemoGearItems,
  gearItems,
  sampleDemoPrivacySettings,
  selfPrivacySettings,
  connectionStatus,
}: UseEffectiveWorkspaceTelemetryParams) {
  const shieldedConnectedTelemetry = useMemo(
    () => (activeConnectedAthlete ? applyAthletePrivacyShield(activeConnectedAthlete) : null),
    [activeConnectedAthlete]
  );

  const effectiveWellnessDays = useMemo(() => {
    if (shieldedConnectedTelemetry) return shieldedConnectedTelemetry.wellnessDays;
    if (isSampleDemoMode) return sampleDemoWellnessDays;
    return wellnessDays;
  }, [shieldedConnectedTelemetry, isSampleDemoMode, sampleDemoWellnessDays, wellnessDays]);

  const effectiveActivities = useMemo(() => {
    if (shieldedConnectedTelemetry) return shieldedConnectedTelemetry.activities;
    if (isSampleDemoMode) return sampleDemoActivities;
    return myTeamRecordedActivities.length > 0
      ? mergeActivitiesNonDestructive(activities, myTeamRecordedActivities)
      : activities;
  }, [
    shieldedConnectedTelemetry,
    isSampleDemoMode,
    sampleDemoActivities,
    activities,
    myTeamRecordedActivities,
  ]);

  const effectivePlannedEvents = useMemo(() => {
    if (activeConnectedAthlete) return activeConnectedAthlete.plannedEvents;
    const baseEvents = isSampleDemoMode ? sampleDemoPlannedEvents : plannedEvents;
    const teamEvents = buildMergedTeamBroadcastEvents(
      effectiveTeams,
      effectiveActiveTeam,
      effectiveExplicitPersonalMode
    );
    if (teamEvents.length === 0) return baseEvents;
    const existingIds = new Set(baseEvents.map((e) => e.id));
    return sortPlannedEventsChronologically([
      ...baseEvents,
      ...teamEvents.filter((te) => !existingIds.has(te.id)),
    ]);
  }, [
    activeConnectedAthlete,
    isSampleDemoMode,
    sampleDemoPlannedEvents,
    plannedEvents,
    effectiveTeams,
    effectiveActiveTeam,
    effectiveExplicitPersonalMode,
  ]);

  const effectiveAthleteProfile = useMemo(() => {
    if (activeConnectedAthlete) return activeConnectedAthlete.athleteProfile;
    if (isSampleDemoMode) return sampleDemoProfile;
    const inferredSport = !athleteProfile.primarySport
      ? inferPrimarySportFromActivities(effectiveActivities)
      : undefined;
    const effectiveBirthMonthYear =
      athleteProfile.birthMonthYear || currentUser?.birthMonthYear;
    const ageTier = resolveAthleteAgeTier({
      birthMonthYear: effectiveBirthMonthYear,
      orgType: effectiveActiveTeam?.brand.orgType,
    });
    const enforceSafeSportWeightLock =
      ageTier.ageTier === 'U13_COPPA' ||
      ageTier.ageTier === 'YOUTH_13_17' ||
      Boolean(effectiveActiveTeam?.brand.defaultSafeSportShield);
    const withSafeSport: AthleteProfile = {
      ...athleteProfile,
      ...(effectiveBirthMonthYear && !athleteProfile.birthMonthYear
        ? { birthMonthYear: effectiveBirthMonthYear }
        : {}),
      ...(enforceSafeSportWeightLock ? { safeSportHideWeight: true } : {}),
    };
    return inferredSport ? { ...withSafeSport, primarySport: inferredSport } : withSafeSport;
  }, [
    activeConnectedAthlete,
    isSampleDemoMode,
    sampleDemoProfile,
    athleteProfile,
    currentUser?.birthMonthYear,
    effectiveActiveTeam,
    effectiveActivities,
  ]);

  const effectiveTargetGoals = useMemo(() => {
    if (activeConnectedAthlete) return activeConnectedAthlete.targetGoals;
    if (isSampleDemoMode) return sampleDemoTargetGoals;
    return targetGoals;
  }, [activeConnectedAthlete, isSampleDemoMode, sampleDemoTargetGoals, targetGoals]);

  const effectiveAnnualMileageGoals = isSampleDemoMode
    ? sampleDemoAnnualGoals
    : annualMileageGoals;

  const effectiveGearItems = useMemo(
    () => (isSampleDemoMode ? sampleDemoGearItems : gearItems),
    [isSampleDemoMode, sampleDemoGearItems, gearItems]
  );

  const effectiveSelfPrivacySettings = isSampleDemoMode
    ? sampleDemoPrivacySettings
    : selfPrivacySettings;

  const selfLatestWellness = isSampleDemoMode
    ? sampleDemoWellnessDays[sampleDemoWellnessDays.length - 1] || undefined
    : wellnessDays[wellnessDays.length - 1] || undefined;

  const latestWellness = effectiveWellnessDays[effectiveWellnessDays.length - 1] || undefined;

  const primaryAthleteDisplayName = useMemo(() => {
    if (isSampleDemoMode) return 'Sample Athlete (Demo)';
    const storedStravaName =
      typeof window !== 'undefined'
        ? window.localStorage.getItem('aeropulse_strava_athlete_name')?.trim()
        : undefined;
    const storedGarminName =
      typeof window !== 'undefined'
        ? window.localStorage.getItem('aeropulse_garmin_athlete_name')?.trim()
        : undefined;
    const storedIntervalsName =
      typeof window !== 'undefined'
        ? window.localStorage.getItem('aeropulse_intervals_athlete_name')?.trim()
        : undefined;
    const candidates = [
      athleteProfile.name,
      connectionStatus.stravaAthleteName,
      storedStravaName,
      connectionStatus.garminAthleteName,
      storedGarminName,
      connectionStatus.intervalsAthleteName,
      storedIntervalsName,
    ];
    for (const candidate of candidates) {
      if (candidate && !isGenericAthleteName(candidate)) {
        return candidate.trim();
      }
    }
    return 'Athlete';
  }, [
    isSampleDemoMode,
    athleteProfile.name,
    connectionStatus.stravaAthleteName,
    connectionStatus.garminAthleteName,
    connectionStatus.intervalsAthleteName,
  ]);

  const primaryAthleteInitials = useMemo(() => {
    const cleaned = primaryAthleteDisplayName.replace(/\([^)]*\)/g, '').trim();
    const parts = cleaned
      .split(/\s+/)
      .map((p) => p.replace(/[^A-Za-z0-9]/g, ''))
      .filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase() || 'AT';
    }
    return 'AT';
  }, [primaryAthleteDisplayName]);

  const selfInviteCode = useMemo(() => {
    const cleanTag =
      primaryAthleteDisplayName
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 6) || 'RUNNER';
    let hash = 0;
    for (let i = 0; i < cleanTag.length; i++) {
      hash = (hash * 31 + cleanTag.charCodeAt(i)) % 9000;
    }
    const codeDigits = String(1000 + Math.abs(hash));
    return `TH-${codeDigits}-${cleanTag}`;
  }, [primaryAthleteDisplayName]);

  return {
    shieldedConnectedTelemetry,
    effectiveWellnessDays,
    effectiveActivities,
    effectivePlannedEvents,
    effectiveAthleteProfile,
    effectiveTargetGoals,
    effectiveAnnualMileageGoals,
    effectiveGearItems,
    effectiveSelfPrivacySettings,
    selfLatestWellness,
    latestWellness,
    primaryAthleteDisplayName,
    primaryAthleteInitials,
    selfInviteCode,
  };
}
