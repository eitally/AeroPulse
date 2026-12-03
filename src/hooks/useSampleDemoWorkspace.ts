import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnnualMileageGoal,
  AthleteGearItem,
  AthletePrivacySettings,
  AthleteProfile,
  ConnectedAthleteRecord,
  PlannedWorkoutEvent,
  TargetGoal,
  TeamSummaryWithRole,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import { INITIAL_ANNUAL_MILEAGE_GOALS } from '../data/mockTelemetry';
import { buildSampleDemoDataset } from '../data/sampleDemoData';
import {
  DEFAULT_SELF_PRIVACY_SETTINGS,
  buildInitialConnectedAthletes,
} from '../data/athleteRosterData';

const DEMO_STOPWATCH_BACKUP_KEY = 'thresh_trackside_stopwatch_backup_v1';

export function backupRealStopwatchForDemo(): void {
  try {
    if (typeof window === 'undefined') return;
    if (!window.localStorage.getItem(DEMO_STOPWATCH_BACKUP_KEY)) {
      const existingReal = window.localStorage.getItem('thresh_trackside_stopwatch_v1');
      if (existingReal !== null) {
        window.localStorage.setItem(DEMO_STOPWATCH_BACKUP_KEY, existingReal);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function restoreRealStopwatchAfterDemo(): void {
  try {
    if (typeof window === 'undefined') return;
    const backup = window.localStorage.getItem(DEMO_STOPWATCH_BACKUP_KEY);
    if (backup !== null) {
      window.localStorage.setItem('thresh_trackside_stopwatch_v1', backup);
      window.localStorage.removeItem(DEMO_STOPWATCH_BACKUP_KEY);
    }
    window.localStorage.removeItem('thresh_sample_demo_active');
    window.dispatchEvent(new CustomEvent('thresh:trackside-stopwatch-sync'));
  } catch {
    // ignore storage errors
  }
}

export type SampleDemoPersona = 'COACH' | 'SCHOOL_ATHLETE' | 'INDEPENDENT_ATHLETE';

interface UseSampleDemoWorkspaceParams {
  initialIsSampleQuery: boolean;
  initialSamplePersona?: SampleDemoPersona;
  setSelectedActivity: React.Dispatch<React.SetStateAction<UnifiedActivity | null>>;
  setActiveViewedAthleteId: React.Dispatch<React.SetStateAction<string>>;
  setInspectedFromCoach: React.Dispatch<React.SetStateAction<boolean>>;
}

/**
 * Isolates ephemeral Sample Demo workspace state and stopwatch localStorage backup/restore
 * so entering or resetting sample mode never mutates real athlete telemetry.
 */
export function useSampleDemoWorkspace({
  initialIsSampleQuery,
  initialSamplePersona = 'INDEPENDENT_ATHLETE',
  setSelectedActivity,
  setActiveViewedAthleteId,
  setInspectedFromCoach,
}: UseSampleDemoWorkspaceParams) {
  const [sampleDemoPersona, setSampleDemoPersona] = useState<SampleDemoPersona>(
    initialSamplePersona
  );
  const [isSampleDemoMode, setIsSampleDemoMode] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined') {
        if (initialIsSampleQuery) {
          backupRealStopwatchForDemo();
          return true;
        }
        if (localStorage.getItem('thresh_sample_demo_active') === 'true') {
          backupRealStopwatchForDemo();
          return true;
        }
      }
    } catch {
      // ignore
    }
    return false;
  });

  const sampleDemoDataset = useMemo(() => buildSampleDemoDataset(), []);
  const [sampleDemoPlannedEvents, setSampleDemoPlannedEvents] = useState<PlannedWorkoutEvent[]>(
    () => sampleDemoDataset.plannedEvents
  );
  const [sampleDemoProfile, setSampleDemoProfile] = useState<AthleteProfile>(
    () => sampleDemoDataset.athleteProfile
  );
  const [sampleDemoActivities, setSampleDemoActivities] = useState<UnifiedActivity[]>(
    () => sampleDemoDataset.activities
  );
  const [sampleDemoWellnessDays, setSampleDemoWellnessDays] = useState<UnifiedWellnessDay[]>(
    () => sampleDemoDataset.wellnessDays
  );
  const [sampleDemoAnnualGoals, setSampleDemoAnnualGoals] = useState<AnnualMileageGoal[]>(
    () => INITIAL_ANNUAL_MILEAGE_GOALS
  );
  const [sampleDemoTargetGoals, setSampleDemoTargetGoals] = useState<TargetGoal[]>(
    () => sampleDemoDataset.targetGoals
  );
  const [sampleDemoGearItems, setSampleDemoGearItems] = useState<AthleteGearItem[]>(
    () => sampleDemoDataset.gearItems
  );
  const [sampleDemoPrivacySettings, setSampleDemoPrivacySettings] =
    useState<AthletePrivacySettings>(() => DEFAULT_SELF_PRIVACY_SETTINGS);
  const [sampleDemoConnectedAthletes, setSampleDemoConnectedAthletes] = useState<
    ConnectedAthleteRecord[]
  >(() => buildInitialConnectedAthletes());
  const [sampleDemoTeams, setSampleDemoTeams] = useState<TeamSummaryWithRole[]>(
    () => sampleDemoDataset.demoTeams || []
  );
  const [sampleDemoActiveTeamId, setSampleDemoActiveTeamId] = useState<string | null>(
    () =>
      initialSamplePersona === 'INDEPENDENT_ATHLETE'
        ? null
        : sampleDemoDataset.demoTeams?.[0]?.brand.teamId || null
  );
  const [sampleDemoExplicitPersonal, setSampleDemoExplicitPersonal] = useState(
    () => initialSamplePersona === 'INDEPENDENT_ATHLETE'
  );
  const [preferProAnalyticsView, setPreferProAnalyticsView] = useState<boolean>(false);

  const resetDemoCheckInsRef = useRef<(() => void) | null>(null);
  const appliedInitialPersonaRef = useRef<boolean>(false);

  const resetSampleDemoEphemeralState = useCallback(
    (options?: { clearDemoStopwatch?: boolean; persona?: SampleDemoPersona }) => {
      const fresh = buildSampleDemoDataset();
      const targetPersona = options?.persona || sampleDemoPersona;
      setSampleDemoPersona(targetPersona);

      const baseTeams = fresh.demoTeams || [];
      const isXcProgramQuery =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('program')?.toLowerCase() === 'xc';
      if (targetPersona === 'SCHOOL_ATHLETE' && baseTeams.length > 0) {
        const primaryTeam = baseTeams[0];
        const firstAthlete =
          primaryTeam.memberships.find((m) => m.role === 'ATHLETE') ||
          primaryTeam.memberships[0];
        const schoolTeamForAthlete: TeamSummaryWithRole = {
          ...primaryTeam,
          brand: isXcProgramQuery
            ? { ...primaryTeam.brand, programDiscipline: 'CROSS_COUNTRY' }
            : primaryTeam.brand,
          myRole: 'ATHLETE',
          myMembershipId: firstAthlete?.membershipId || 'demo-mem-ath-01',
          myMeetDaySchedule: isXcProgramQuery
            ? [
                {
                  packetId: 'demo-packet-school-xc',
                  eventCode: '5K XC',
                  seedMarkRaw: '18:12.4',
                  division: 'Varsity Girls',
                  officialLaneOrHip: 'Box 14',
                  meetTitle: 'BVAL Center Meet #2',
                  meetDate: fresh.plannedEvents[0]?.date || new Date().toISOString().slice(0, 10),
                },
              ]
            : primaryTeam.myMeetDaySchedule && primaryTeam.myMeetDaySchedule.length > 0
              ? primaryTeam.myMeetDaySchedule
              : [
                  {
                    packetId: 'demo-packet-school-ath',
                    eventCode: '800m',
                    seedMarkRaw: '2:18.4',
                    division: 'Varsity Girls',
                    officialHeat: 1,
                    officialLaneOrHip: 'Hip 4',
                    meetTitle: 'Metro League Dual Meet',
                    meetDate: fresh.plannedEvents[0]?.date || new Date().toISOString().slice(0, 10),
                  },
                  {
                    packetId: 'demo-packet-school-ath',
                    eventCode: '4x400m',
                    seedMarkRaw: '4:04.0',
                    division: 'Varsity Girls',
                    relayLegOrder: 2,
                    officialLaneOrHip: 'Lane 5',
                    meetTitle: 'Metro League Dual Meet',
                    meetDate: fresh.plannedEvents[0]?.date || new Date().toISOString().slice(0, 10),
                  },
                ],
        };
        setSampleDemoPlannedEvents(fresh.plannedEvents);
        setSampleDemoProfile({
          ...fresh.athleteProfile,
          name: firstAthlete?.invitedName || 'Maya Chen',
          primarySport: 'Running',
        });
        setSampleDemoActivities([]);
        setSampleDemoWellnessDays(fresh.wellnessDays);
        setSampleDemoAnnualGoals(INITIAL_ANNUAL_MILEAGE_GOALS);
        setSampleDemoTargetGoals(fresh.targetGoals);
        setSampleDemoGearItems(fresh.gearItems);
        setSampleDemoPrivacySettings(DEFAULT_SELF_PRIVACY_SETTINGS);
        setSampleDemoConnectedAthletes(buildInitialConnectedAthletes());
        setSampleDemoTeams([schoolTeamForAthlete]);
        setSampleDemoActiveTeamId(schoolTeamForAthlete.brand.teamId);
        setSampleDemoExplicitPersonal(false);
      } else if (targetPersona === 'INDEPENDENT_ATHLETE') {
        setSampleDemoPlannedEvents(fresh.plannedEvents);
        setSampleDemoProfile({
          ...fresh.athleteProfile,
          name: 'Jordan Rivera',
        });
        setSampleDemoActivities(fresh.activities);
        setSampleDemoWellnessDays(fresh.wellnessDays);
        setSampleDemoAnnualGoals(INITIAL_ANNUAL_MILEAGE_GOALS);
        setSampleDemoTargetGoals(fresh.targetGoals);
        setSampleDemoGearItems(fresh.gearItems);
        setSampleDemoPrivacySettings(DEFAULT_SELF_PRIVACY_SETTINGS);
        setSampleDemoConnectedAthletes(buildInitialConnectedAthletes());
        setSampleDemoTeams(baseTeams);
        setSampleDemoActiveTeamId(null);
        setSampleDemoExplicitPersonal(true);
      } else {
        setSampleDemoPlannedEvents(fresh.plannedEvents);
        setSampleDemoProfile(fresh.athleteProfile);
        setSampleDemoActivities(fresh.activities);
        setSampleDemoWellnessDays(fresh.wellnessDays);
        setSampleDemoAnnualGoals(INITIAL_ANNUAL_MILEAGE_GOALS);
        setSampleDemoTargetGoals(fresh.targetGoals);
        setSampleDemoGearItems(fresh.gearItems);
        setSampleDemoPrivacySettings(DEFAULT_SELF_PRIVACY_SETTINGS);
        setSampleDemoConnectedAthletes(buildInitialConnectedAthletes());
        setSampleDemoTeams(baseTeams);
        setSampleDemoActiveTeamId(baseTeams[0]?.brand.teamId || null);
        setSampleDemoExplicitPersonal(false);
      }
      setSelectedActivity(null);
      setActiveViewedAthleteId('SELF');
      setInspectedFromCoach(false);
      resetDemoCheckInsRef.current?.();
      if (options?.clearDemoStopwatch) {
        backupRealStopwatchForDemo();
        try {
          window.localStorage.removeItem('thresh_trackside_stopwatch_v1');
          window.dispatchEvent(new CustomEvent('thresh:trackside-stopwatch-sync'));
        } catch {
          // ignore storage errors
        }
      }
    },
    [sampleDemoPersona, setSelectedActivity, setActiveViewedAthleteId, setInspectedFromCoach]
  );

  useEffect(() => {
    if (appliedInitialPersonaRef.current || !initialIsSampleQuery) return;
    appliedInitialPersonaRef.current = true;
    if (initialSamplePersona === 'SCHOOL_ATHLETE' || initialSamplePersona === 'INDEPENDENT_ATHLETE') {
      resetSampleDemoEphemeralState({ persona: initialSamplePersona });
    }
  }, [initialIsSampleQuery, initialSamplePersona, resetSampleDemoEphemeralState]);

  const exitSampleDemoMode = useCallback(() => {
    restoreRealStopwatchAfterDemo();
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has('demo') || params.has('sample')) {
        params.delete('demo');
        params.delete('sample');
        const nextSearch = params.toString();
        const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', cleanUrl);
      }
    } catch {
      // ignore history errors
    }
    setIsSampleDemoMode(false);
    resetSampleDemoEphemeralState();
  }, [resetSampleDemoEphemeralState]);

  return {
    isSampleDemoMode,
    setIsSampleDemoMode,
    sampleDemoPersona,
    setSampleDemoPersona,
    preferProAnalyticsView,
    setPreferProAnalyticsView,
    sampleDemoPlannedEvents,
    setSampleDemoPlannedEvents,
    sampleDemoProfile,
    setSampleDemoProfile,
    sampleDemoActivities,
    setSampleDemoActivities,
    sampleDemoWellnessDays,
    setSampleDemoWellnessDays,
    sampleDemoAnnualGoals,
    setSampleDemoAnnualGoals,
    sampleDemoTargetGoals,
    setSampleDemoTargetGoals,
    sampleDemoGearItems,
    setSampleDemoGearItems,
    sampleDemoPrivacySettings,
    setSampleDemoPrivacySettings,
    sampleDemoConnectedAthletes,
    setSampleDemoConnectedAthletes,
    sampleDemoTeams,
    setSampleDemoTeams,
    sampleDemoActiveTeamId,
    setSampleDemoActiveTeamId,
    sampleDemoExplicitPersonal,
    setSampleDemoExplicitPersonal,
    resetDemoCheckInsRef,
    resetSampleDemoEphemeralState,
    exitSampleDemoMode,
  };
}
