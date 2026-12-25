import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AnnualMileageGoal,
  AthleteCloudStateEnvelope,
  AthleteGearItem,
  AthletePrivacySettings,
  AthleteProfile,
  DistanceUnit,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  SportCategory,
  TargetGoal,
  TeamSummaryWithRole,
  ThreshUser,
  TrackWorkoutSpec,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types.ts';
import type { SafetySwapEventInput } from '../physiology/sessionCheckInAndDigestEngine.ts';
import { consumePendingSharedWorkout } from '../utils/shareWorkoutRoute.ts';
import {
  getSavedIntervalsHeaders,
  mergeActivitiesNonDestructive,
} from '../utils/telemetryStorage.ts';
import { STORAGE_KEYS } from '../utils/storageKeys.ts';

function buildCloudSessionHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...getSavedIntervalsHeaders(),
  };
}

const CLOUD_UPDATED_AT_KEY = 'thresh_cloud_state_updated_at';
const CHECKINS_STORAGE_KEY = 'thresh_session_checkins_v1';

export const VISIBILITY_REHYDRATE_IDLE_MS = 30_000;

export type TrackedCloudField =
  | 'plannedEvents'
  | 'targetGoals'
  | 'annualMileageGoals'
  | 'athleteProfile'
  | 'distanceUnit'
  | 'gearItems'
  | 'sessionCheckIns';

export interface CloudSyncTrackedSnapshot {
  plannedEvents: PlannedWorkoutEvent[];
  targetGoals: TargetGoal[];
  annualMileageGoals: AnnualMileageGoal[];
  athleteProfile: AthleteProfile;
  distanceUnit: DistanceUnit;
  gearItems: AthleteGearItem[] | undefined;
  sessionCheckIns: SessionCheckInRecord[];
}

export function buildCleanCloudProfile(athleteProfile: AthleteProfile): Partial<AthleteProfile> {
  return {
    name: athleteProfile.name,
    primarySport: athleteProfile.primarySport,
    weightKg: athleteProfile.weightKg,
    restingHr: athleteProfile.restingHr,
    ftp: athleteProfile.ftp,
    indoorFtp: athleteProfile.indoorFtp,
    runFtp: athleteProfile.runFtp,
    lthr: athleteProfile.lthr,
    maxHr: athleteProfile.maxHr,
    runLthr: athleteProfile.runLthr,
    runMaxHr: athleteProfile.runMaxHr,
    thresholdPaceSecsPerKm: athleteProfile.thresholdPaceSecsPerKm,
    thresholdHistory: athleteProfile.thresholdHistory,
    safeSportHideWeight: athleteProfile.safeSportHideWeight,
    birthMonthYear: athleteProfile.birthMonthYear,
    academicDivision: athleteProfile.academicDivision,
    competitionGender: athleteProfile.competitionGender,
  };
}

export function buildAthleteCloudStatePutPayload(
  snap: CloudSyncTrackedSnapshot,
  expectedUpdatedAt?: string
): Record<string, unknown> {
  const cleanExpected = typeof expectedUpdatedAt === 'string' ? expectedUpdatedAt.trim() : '';
  return {
    plannedEvents: snap.plannedEvents,
    targetGoals: snap.targetGoals,
    annualMileageGoals: snap.annualMileageGoals,
    athleteProfile: buildCleanCloudProfile(snap.athleteProfile),
    distanceUnit: snap.distanceUnit,
    ...(snap.gearItems !== undefined ? { gearItems: snap.gearItems } : {}),
    sessionCheckIns: snap.sessionCheckIns,
    ...(cleanExpected ? { expectedUpdatedAt: cleanExpected } : {}),
  };
}

function mergeItemsByKey<T>(
  serverItems: T[],
  localItems: T[],
  getKey: (item: T) => string
): T[] {
  const merged = new Map<string, T>();
  for (const item of serverItems) {
    merged.set(getKey(item), item);
  }
  for (const item of localItems) {
    merged.set(getKey(item), item);
  }
  return Array.from(merged.values());
}

/**
 * Resolves a 409 Conflict between a stale tab and fresher server state.
 * Untouched fields adopt the fresher server values so edits from another device are never clobbered;
 * locally edited list fields merge non-destructively by stable record key.
 */
export function mergeAthleteCloudStateOnConflict(
  localSnap: CloudSyncTrackedSnapshot,
  serverState: AthleteCloudStateEnvelope,
  sessionEditedFields: ReadonlySet<TrackedCloudField>
): CloudSyncTrackedSnapshot {
  const plannedEvents = Array.isArray(serverState.plannedEvents)
    ? sessionEditedFields.has('plannedEvents')
      ? mergeItemsByKey(serverState.plannedEvents, localSnap.plannedEvents, (e) => e.id)
      : serverState.plannedEvents
    : localSnap.plannedEvents;

  const targetGoals = Array.isArray(serverState.targetGoals)
    ? sessionEditedFields.has('targetGoals')
      ? mergeItemsByKey(serverState.targetGoals, localSnap.targetGoals, (g) => g.id)
      : serverState.targetGoals
    : localSnap.targetGoals;

  const annualMileageGoals = Array.isArray(serverState.annualMileageGoals)
    ? sessionEditedFields.has('annualMileageGoals')
      ? mergeItemsByKey(
          serverState.annualMileageGoals,
          localSnap.annualMileageGoals,
          (g) => `${g.sportCategory}:${g.year}`
        )
      : serverState.annualMileageGoals
    : localSnap.annualMileageGoals;

  const gearItems = Array.isArray(serverState.gearItems)
    ? sessionEditedFields.has('gearItems')
      ? mergeItemsByKey(serverState.gearItems, localSnap.gearItems || [], (g) => g.id)
      : serverState.gearItems
    : localSnap.gearItems;

  const sessionCheckIns = Array.isArray(serverState.sessionCheckIns)
    ? sessionEditedFields.has('sessionCheckIns')
      ? mergeItemsByKey(serverState.sessionCheckIns, localSnap.sessionCheckIns, (c) => c.id)
      : serverState.sessionCheckIns
    : localSnap.sessionCheckIns;

  const distanceUnit =
    !sessionEditedFields.has('distanceUnit') && serverState.distanceUnit
      ? serverState.distanceUnit
      : localSnap.distanceUnit;

  const athleteProfile = serverState.athleteProfile
    ? sessionEditedFields.has('athleteProfile')
      ? { ...serverState.athleteProfile, ...localSnap.athleteProfile }
      : { ...localSnap.athleteProfile, ...serverState.athleteProfile }
    : localSnap.athleteProfile;

  return {
    plannedEvents,
    targetGoals,
    annualMileageGoals,
    athleteProfile,
    distanceUnit,
    gearItems,
    sessionCheckIns,
  };
}

export function computeTeamSnapshotLoadAndCara(
  activities: UnifiedActivity[],
  referenceDateIso?: string
): {
  acuteLoad7d: number;
  lowAerobicPct: number;
  highAerobicPct: number;
  neuromuscularPct: number;
  caraHours7d: number;
} {
  const refIso = referenceDateIso
    ? referenceDateIso.slice(0, 10)
    : (() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      })();
  const refDateObj = new Date(`${refIso}T12:00:00Z`);
  const startDateObj = new Date(refDateObj.getTime() - 6 * 86_400_000);
  const startIso = Number.isNaN(startDateObj.getTime())
    ? refIso
    : startDateObj.toISOString().slice(0, 10);

  const recent7dActs = activities.filter((a) => {
    const dayKey = String(a?.startDateLocal || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(dayKey) && dayKey >= startIso && dayKey <= refIso;
  });

  const acuteLoad7d = Math.round(
    recent7dActs.reduce((acc, a) => acc + (a.trainingLoad || 0), 0)
  );

  // Energy system breakdown from 7d zone seconds (falls back cleanly when zoneSecs is absent)
  let lowSecs = 0;
  let highSecs = 0;
  let neuroSecs = 0;
  for (const a of recent7dActs) {
    const z = a.zoneSecs?.pace || a.zoneSecs?.hr || a.zoneSecs?.power;
    if (Array.isArray(z) && z.length >= 5) {
      lowSecs += (z[0] || 0) + (z[1] || 0);
      highSecs += (z[2] || 0) + (z[3] || 0);
      neuroSecs += (z[4] || 0) + (z[5] || 0) + (z[6] || 0);
    } else if ((a.movingTimeSecs || 0) > 0) {
      const secs = a.movingTimeSecs;
      const intensity = a.intensityFactor || 0.72;
      if (intensity >= 0.96 || Boolean(a.officialRaceData)) {
        lowSecs += secs * 0.3;
        highSecs += secs * 0.45;
        neuroSecs += secs * 0.25;
      } else if (intensity >= 0.82) {
        lowSecs += secs * 0.55;
        highSecs += secs * 0.35;
        neuroSecs += secs * 0.1;
      } else {
        lowSecs += secs * 0.85;
        highSecs += secs * 0.13;
        neuroSecs += secs * 0.02;
      }
    }
  }
  const totalZoneSecs = lowSecs + highSecs + neuroSecs;
  let lowAerobicPct = 0;
  let highAerobicPct = 0;
  let neuromuscularPct = 0;
  if (totalZoneSecs > 0) {
    lowAerobicPct = Math.round((lowSecs / totalZoneSecs) * 100);
    highAerobicPct = Math.round((highSecs / totalZoneSecs) * 100);
    neuromuscularPct = Math.max(0, 100 - lowAerobicPct - highAerobicPct);
  }

  // NCAA Bylaw 17.1.7.1: any competition day counts flat 3.0h (do NOT double-count warmup/shakeout on that same day)
  const hoursByDay = new Map<string, number>();
  const competitionDays = new Set<string>();
  for (const a of recent7dActs) {
    const dayKey = String(a.startDateLocal || '').slice(0, 10);
    if (Boolean(a.officialRaceData) || Boolean(a.isCompetitionDay)) {
      competitionDays.add(dayKey);
    }
    hoursByDay.set(dayKey, (hoursByDay.get(dayKey) || 0) + Math.max(0, a.movingTimeSecs || 0) / 3600);
  }
  for (const compDay of competitionDays) {
    hoursByDay.set(compDay, 3.0);
  }
  let totalCaraHours = 0;
  for (const dayHrs of hoursByDay.values()) {
    totalCaraHours += dayHrs;
  }

  return {
    acuteLoad7d,
    lowAerobicPct,
    highAerobicPct,
    neuromuscularPct,
    caraHours7d: Number(totalCaraHours.toFixed(1)),
  };
}

function isCloudStateDirty(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(STORAGE_KEYS.CLOUD_STATE_DIRTY) === '1';
  } catch {
    return false;
  }
}

function setCloudStateDirty(dirty: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (dirty) {
      localStorage.setItem(STORAGE_KEYS.CLOUD_STATE_DIRTY, '1');
    } else {
      localStorage.removeItem(STORAGE_KEYS.CLOUD_STATE_DIRTY);
    }
  } catch {
    // ignore storage errors
  }
}

interface UseAthleteCloudSyncParams {
  isSampleDemoMode: boolean;
  hasEnteredWorkspace: boolean;
  isSessionLoggedOut: boolean;
  currentUser: ThreshUser | null;
  stravaAthleteId?: string;
  plannedEvents: PlannedWorkoutEvent[];
  setPlannedEvents: React.Dispatch<React.SetStateAction<PlannedWorkoutEvent[]>>;
  targetGoals: TargetGoal[];
  setTargetGoals: React.Dispatch<React.SetStateAction<TargetGoal[]>>;
  annualMileageGoals: AnnualMileageGoal[];
  setAnnualMileageGoals: React.Dispatch<React.SetStateAction<AnnualMileageGoal[]>>;
  athleteProfile: AthleteProfile;
  setAthleteProfile: React.Dispatch<React.SetStateAction<AthleteProfile>>;
  distanceUnit: DistanceUnit;
  setDistanceUnit: React.Dispatch<React.SetStateAction<DistanceUnit>>;
  gearItems?: AthleteGearItem[];
  setGearItems?: React.Dispatch<React.SetStateAction<AthleteGearItem[]>>;
  activities: UnifiedActivity[];
  setActivities?: React.Dispatch<React.SetStateAction<UnifiedActivity[]>>;
  wellnessDays: UnifiedWellnessDay[];
  selfLatestWellness?: UnifiedWellnessDay;
  selfPrivacySettings: AthletePrivacySettings;
  garminConnected: boolean;
  intervalsConnected: boolean;
  myTeamsCount: number;
  setMyTeams: React.Dispatch<React.SetStateAction<TeamSummaryWithRole[]>>;
  handleCreatePlannedEvent: (eventInput: {
    date: string;
    name: string;
    sportCategory: SportCategory;
    environmentPreference: 'OUTDOOR' | 'INDOOR' | 'FLEXIBLE';
    plannedDurationSecs: number;
    plannedLoad: number;
    workoutSyntax: string;
    description: string;
    trackSpec?: TrackWorkoutSpec;
    replaceExistingDate?: boolean;
  }) => Promise<void>;
  onPendingWorkoutImported?: () => void;
}

/**
 * Synchronizes first-party plans, goals, gear, threshold settings, unit preferences, and
 * RPE/pain session check-ins via AES-256-GCM /api/athlete-state and /api/teams/sync-snapshot,
 * and auto-imports any pending shared workout across OAuth login.
 */
export function useAthleteCloudSync({
  isSampleDemoMode,
  hasEnteredWorkspace,
  isSessionLoggedOut,
  currentUser,
  stravaAthleteId,
  plannedEvents,
  setPlannedEvents,
  targetGoals,
  setTargetGoals,
  annualMileageGoals,
  setAnnualMileageGoals,
  athleteProfile,
  setAthleteProfile,
  distanceUnit,
  setDistanceUnit,
  gearItems,
  setGearItems,
  activities,
  setActivities,
  wellnessDays,
  selfLatestWellness,
  selfPrivacySettings,
  garminConnected,
  intervalsConnected,
  myTeamsCount,
  setMyTeams,
  handleCreatePlannedEvent,
  onPendingWorkoutImported,
}: UseAthleteCloudSyncParams) {
  const hydratedIdentityRef = useRef<string | null>(null);
  const skipNextSaveRef = useRef<boolean>(false);
  const applyingCloudHydrationRef = useRef<boolean>(false);
  const localMutationRevRef = useRef<number>(0);
  const syncedRevRef = useRef<number>(0);
  const sessionEditedFieldsRef = useRef<Set<TrackedCloudField>>(new Set());
  const prevTeamsCountRef = useRef<number>(myTeamsCount);
  const inFlightSaveRef = useRef<Promise<void> | null>(null);
  const pendingSaveNeededRef = useRef<boolean>(false);
  const hasPendingDebouncedSaveRef = useRef<boolean>(false);
  const pendingDebounceTimerRef = useRef<number | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const lastServerUpdatedAtRef = useRef<string>(
    (() => {
      if (typeof localStorage === 'undefined') return '';
      try {
        return localStorage.getItem(CLOUD_UPDATED_AT_KEY) || '';
      } catch {
        return '';
      }
    })()
  );

  const recordServerUpdatedAt = useCallback((updatedAt?: string | null) => {
    const clean = typeof updatedAt === 'string' ? updatedAt.trim() : '';
    if (!clean) return;
    lastServerUpdatedAtRef.current = clean;
    try {
      localStorage.setItem(CLOUD_UPDATED_AT_KEY, clean);
    } catch {
      // ignore storage errors
    }
  }, []);

  const [sessionCheckIns, setSessionCheckIns] = useState<SessionCheckInRecord[]>(() => {
    try {
      const raw = localStorage.getItem(CHECKINS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [sampleDemoCheckIns, setSampleDemoCheckIns] = useState<SessionCheckInRecord[]>([]);
  const [archivedCoachActivities, setArchivedCoachActivities] = useState<UnifiedActivity[]>([]);
  const [hydrateRetryNonce, setHydrateRetryNonce] = useState(0);

  const effectiveSessionCheckIns = isSampleDemoMode ? sampleDemoCheckIns : sessionCheckIns;

  const hasLiveWorkspace = !isSampleDemoMode && hasEnteredWorkspace && !isSessionLoggedOut;
  const hasAnyWorkspace = isSampleDemoMode || hasLiveWorkspace;
  const identityKey = hasLiveWorkspace
    ? `live:${stravaAthleteId || currentUser?.id || 'session'}`
    : isSampleDemoMode
      ? 'demo'
      : 'logged_out';

  const hasLiveWorkspaceRef = useRef<boolean>(hasLiveWorkspace);
  hasLiveWorkspaceRef.current = hasLiveWorkspace;

  const latestSyncStateRef = useRef({
    plannedEvents,
    targetGoals,
    annualMileageGoals,
    athleteProfile,
    distanceUnit,
    gearItems,
    sessionCheckIns,
  });
  latestSyncStateRef.current = {
    plannedEvents,
    targetGoals,
    annualMileageGoals,
    athleteProfile,
    distanceUnit,
    gearItems,
    sessionCheckIns,
  };

  const prevLiveTrackedRef = useRef<{
    hasLive: boolean;
    plannedEvents: PlannedWorkoutEvent[];
    targetGoals: TargetGoal[];
    annualMileageGoals: AnnualMileageGoal[];
    athleteProfile: AthleteProfile;
    distanceUnit: DistanceUnit;
    gearItems: AthleteGearItem[] | undefined;
    sessionCheckIns: SessionCheckInRecord[];
  }>({
    hasLive: hasLiveWorkspace,
    plannedEvents,
    targetGoals,
    annualMileageGoals,
    athleteProfile,
    distanceUnit,
    gearItems,
    sessionCheckIns,
  });

  // Track monotonic local mutation revisions whenever user state changes in live mode
  useEffect(() => {
    const prev = prevLiveTrackedRef.current;
    const editedFields: TrackedCloudField[] = [];
    if (prev.plannedEvents !== plannedEvents) editedFields.push('plannedEvents');
    if (prev.targetGoals !== targetGoals) editedFields.push('targetGoals');
    if (prev.annualMileageGoals !== annualMileageGoals) editedFields.push('annualMileageGoals');
    if (prev.athleteProfile !== athleteProfile) editedFields.push('athleteProfile');
    if (prev.distanceUnit !== distanceUnit) editedFields.push('distanceUnit');
    if (prev.gearItems !== gearItems) editedFields.push('gearItems');
    if (prev.sessionCheckIns !== sessionCheckIns) editedFields.push('sessionCheckIns');
    const changed = editedFields.length > 0;

    prevLiveTrackedRef.current = {
      hasLive: hasLiveWorkspace,
      plannedEvents,
      targetGoals,
      annualMileageGoals,
      athleteProfile,
      distanceUnit,
      gearItems,
      sessionCheckIns,
    };

    if (applyingCloudHydrationRef.current) {
      applyingCloudHydrationRef.current = false;
      return;
    }

    if (prev.hasLive && hasLiveWorkspace && changed) {
      for (const field of editedFields) {
        sessionEditedFieldsRef.current.add(field);
      }
      localMutationRevRef.current += 1;
      setCloudStateDirty(true);
    }
  }, [
    hasLiveWorkspace,
    plannedEvents,
    targetGoals,
    annualMileageGoals,
    athleteProfile,
    distanceUnit,
    gearItems,
    sessionCheckIns,
  ]);

  const applySyncedSnapshotToState = useCallback(
    (snapshot: CloudSyncTrackedSnapshot) => {
      latestSyncStateRef.current = snapshot;
      skipNextSaveRef.current = true;
      applyingCloudHydrationRef.current = true;
      setPlannedEvents(snapshot.plannedEvents);
      setTargetGoals(snapshot.targetGoals);
      setAnnualMileageGoals(snapshot.annualMileageGoals);
      if (setGearItems && snapshot.gearItems !== undefined) {
        setGearItems(snapshot.gearItems);
      }
      setDistanceUnit(snapshot.distanceUnit);
      setAthleteProfile(snapshot.athleteProfile);
      setSessionCheckIns(snapshot.sessionCheckIns);
      try {
        localStorage.setItem(CHECKINS_STORAGE_KEY, JSON.stringify(snapshot.sessionCheckIns));
      } catch {
        // ignore storage errors
      }
    },
    [
      setPlannedEvents,
      setTargetGoals,
      setAnnualMileageGoals,
      setGearItems,
      setDistanceUnit,
      setAthleteProfile,
    ]
  );

  const flushCloudStateSave = useCallback(async () => {
    if (inFlightSaveRef.current) {
      pendingSaveNeededRef.current = true;
      return inFlightSaveRef.current;
    }

    const runSaveLoop = async () => {
      let conflictRetries = 0;
      do {
        pendingSaveNeededRef.current = false;
        hasPendingDebouncedSaveRef.current = false;
        if (!hasLiveWorkspaceRef.current) break;

        const targetRev = localMutationRevRef.current;
        const snap = latestSyncStateRef.current;
        try {
          const payload = buildAthleteCloudStatePutPayload(
            snap,
            lastServerUpdatedAtRef.current || undefined
          );

          const res = await fetch('/api/athlete-state', {
            method: 'PUT',
            credentials: 'include',
            headers: buildCloudSessionHeaders(),
            body: JSON.stringify(payload),
          });
          if (res.ok) {
            const data = (await res.json()) as { state?: { updatedAt?: string } };
            if (data.state?.updatedAt) {
              recordServerUpdatedAt(data.state.updatedAt);
            }
            syncedRevRef.current = targetRev;
            if (localMutationRevRef.current === targetRev && !pendingSaveNeededRef.current) {
              sessionEditedFieldsRef.current.clear();
              setCloudStateDirty(false);
            } else {
              pendingSaveNeededRef.current = true;
            }
          } else if (res.status === 409) {
            let conflictState: AthleteCloudStateEnvelope | null = null;
            try {
              const conflictBody = (await res.json()) as {
                conflict?: boolean;
                state?: AthleteCloudStateEnvelope | null;
              };
              conflictState = conflictBody?.state || null;
            } catch {
              conflictState = null;
            }

            if (conflictState) {
              if (
                Array.isArray(conflictState.coachArchivedActivities) &&
                conflictState.coachArchivedActivities.length > 0
              ) {
                setArchivedCoachActivities(conflictState.coachArchivedActivities);
                setActivities?.((prev) =>
                  mergeActivitiesNonDestructive(prev, conflictState!.coachArchivedActivities!)
                );
              }

              const hadLocalEdits = sessionEditedFieldsRef.current.size > 0;
              const mergedSnap = mergeAthleteCloudStateOnConflict(
                latestSyncStateRef.current,
                conflictState,
                sessionEditedFieldsRef.current
              );
              applySyncedSnapshotToState(mergedSnap);
              if (conflictState.updatedAt) {
                recordServerUpdatedAt(conflictState.updatedAt);
              }

              if (hadLocalEdits && conflictRetries < 1) {
                conflictRetries += 1;
                pendingSaveNeededRef.current = true;
                continue;
              }

              if (!hadLocalEdits) {
                syncedRevRef.current = localMutationRevRef.current;
                setCloudStateDirty(false);
              } else {
                setCloudStateDirty(true);
              }
            } else {
              setCloudStateDirty(true);
              setHydrateRetryNonce((n) => n + 1);
            }
            break;
          } else {
            setCloudStateDirty(true);
          }
        } catch {
          setCloudStateDirty(true);
        }
      } while (pendingSaveNeededRef.current && hasLiveWorkspaceRef.current);
    };

    const activePromise = runSaveLoop().finally(() => {
      inFlightSaveRef.current = null;
    });
    inFlightSaveRef.current = activePromise;
    return activePromise;
  }, [applySyncedSnapshotToState, recordServerUpdatedAt, setActivities]);

  const resetDemoSessionCheckIns = useCallback(() => {
    setSampleDemoCheckIns([]);
  }, []);

  const resetUserCloudSyncState = useCallback(() => {
    hydratedIdentityRef.current = null;
    skipNextSaveRef.current = false;
    applyingCloudHydrationRef.current = false;
    localMutationRevRef.current = 0;
    syncedRevRef.current = 0;
    sessionEditedFieldsRef.current.clear();
    pendingSaveNeededRef.current = false;
    hasPendingDebouncedSaveRef.current = false;
    lastServerUpdatedAtRef.current = '';
    hiddenAtRef.current = null;
    if (pendingDebounceTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(pendingDebounceTimerRef.current);
      pendingDebounceTimerRef.current = null;
    }
    setSessionCheckIns([]);
    setArchivedCoachActivities([]);
    try {
      localStorage.removeItem(CHECKINS_STORAGE_KEY);
      localStorage.removeItem(CLOUD_UPDATED_AT_KEY);
      localStorage.removeItem(STORAGE_KEYS.CLOUD_STATE_DIRTY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleRecordSessionCheckIn = useCallback(
    async (
      input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>,
      safetySwapEvent?: SafetySwapEventInput | null
    ) => {
      const record: SessionCheckInRecord = {
        ...input,
        id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date: input.date.slice(0, 10),
        rpe: Math.max(0, Math.min(10, Math.round(Number.isFinite(input.rpe) ? input.rpe : 0))),
        autoSwappedToRecovery: Boolean(safetySwapEvent || input.autoSwappedToRecovery),
        createdAt: new Date().toISOString(),
      };

      const upsert = (prev: SessionCheckInRecord[]) => {
        const targetKey = `${record.date}:${record.plannedEventId || 'daily'}`;
        const filtered = prev.filter(
          (c) => `${(c.date || '').slice(0, 10)}:${c.plannedEventId || 'daily'}` !== targetKey
        );
        return [record, ...filtered].slice(0, 120);
      };

      if (isSampleDemoMode) {
        setSampleDemoCheckIns(upsert);
      } else {
        setSessionCheckIns((prev) => {
          const next = upsert(prev);
          try {
            localStorage.setItem(CHECKINS_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // ignore storage errors
          }
          return next;
        });
      }

      if (safetySwapEvent) {
        await handleCreatePlannedEvent({
          ...safetySwapEvent,
          replaceExistingDate: true,
        });
      }
    },
    [isSampleDemoMode, handleCreatePlannedEvent]
  );

  // Reset hydration tracking on logout
  useEffect(() => {
    if (!hasLiveWorkspace && !isSampleDemoMode) {
      hydratedIdentityRef.current = null;
      sessionEditedFieldsRef.current.clear();
      lastServerUpdatedAtRef.current = '';
      hasPendingDebouncedSaveRef.current = false;
      hiddenAtRef.current = null;
    }
  }, [hasLiveWorkspace, isSampleDemoMode]);

  // Auto-import any shared workout stashed prior to OAuth sign-in or demo launch
  useEffect(() => {
    if (!hasAnyWorkspace) return;
    const pending = consumePendingSharedWorkout();
    if (!pending) return;

    void import('../utils/shareWorkoutEngine.ts')
      .then(({ sharedWorkoutToPlannedEventInput }) => {
        const eventInput = sharedWorkoutToPlannedEventInput(pending, {
          ftpWatts: athleteProfile.ftp || 260,
          thresholdPaceSecsPerKm: athleteProfile.thresholdPaceSecsPerKm || 245,
          unit: distanceUnit,
        });
        return handleCreatePlannedEvent(eventInput).then(() => {
          onPendingWorkoutImported?.();
        });
      })
      .catch(() => undefined);
  }, [
    hasAnyWorkspace,
    athleteProfile.ftp,
    athleteProfile.thresholdPaceSecsPerKm,
    distanceUnit,
    handleCreatePlannedEvent,
    onPendingWorkoutImported,
  ]);

  // 1. Hydrate cross-device state from GET /api/athlete-state when live workspace starts
  useEffect(() => {
    if (!hasLiveWorkspace) return;
    if (hydratedIdentityRef.current === identityKey) return;

    let cancelled = false;
    const revAtStart = localMutationRevRef.current;
    const dirtyAtStart = isCloudStateDirty();

    const hydrate = async () => {
      let hydrationSucceeded = false;
      try {
        const res = await fetch('/api/athlete-state', {
          credentials: 'include',
          headers: buildCloudSessionHeaders(),
        });
        if (!res.ok || cancelled) {
          return;
        }
        const data = (await res.json()) as {
          ok?: boolean;
          authenticated?: boolean;
          state?: AthleteCloudStateEnvelope | null;
        };
        if (cancelled) return;
        hydrationSucceeded = true;

        const cloudState = data?.authenticated ? data.state : null;
        if (cloudState) {
          if (
            Array.isArray(cloudState.coachArchivedActivities) &&
            cloudState.coachArchivedActivities.length > 0
          ) {
            setArchivedCoachActivities(cloudState.coachArchivedActivities);
            setActivities?.((prev) =>
              mergeActivitiesNonDestructive(prev, cloudState.coachArchivedActivities!)
            );
          } else {
            setArchivedCoachActivities([]);
          }

          const hasUnsavedLocalMutations =
            dirtyAtStart ||
            isCloudStateDirty() ||
            localMutationRevRef.current > revAtStart;

          const latest = latestSyncStateRef.current;
          let localUpdatedAt = '';
          try {
            localUpdatedAt = localStorage.getItem(CLOUD_UPDATED_AT_KEY) || '';
          } catch {
            // ignore storage errors
          }
          const serverIsNewer =
            Boolean(cloudState.updatedAt) &&
            (!localUpdatedAt || cloudState.updatedAt >= localUpdatedAt);

          let didUpdateState = false;
          const hydratedSnapshot = { ...latest };

          const canReplaceList = <T,>(
            field: TrackedCloudField,
            cloudArr: T[],
            localArr: T[]
          ): boolean => {
            if (sessionEditedFieldsRef.current.has(field)) return false;
            if (!hasUnsavedLocalMutations) {
              return serverIsNewer || (cloudArr.length > 0 && localArr.length === 0);
            }
            return cloudArr.length > 0 && localArr.length === 0;
          };

          if (
            Array.isArray(cloudState.plannedEvents) &&
            canReplaceList('plannedEvents', cloudState.plannedEvents, latest.plannedEvents)
          ) {
            setPlannedEvents(cloudState.plannedEvents);
            hydratedSnapshot.plannedEvents = cloudState.plannedEvents;
            didUpdateState = true;
          }

          if (
            Array.isArray(cloudState.targetGoals) &&
            canReplaceList('targetGoals', cloudState.targetGoals, latest.targetGoals)
          ) {
            setTargetGoals(cloudState.targetGoals);
            hydratedSnapshot.targetGoals = cloudState.targetGoals;
            didUpdateState = true;
          }

          if (
            Array.isArray(cloudState.annualMileageGoals) &&
            canReplaceList(
              'annualMileageGoals',
              cloudState.annualMileageGoals,
              latest.annualMileageGoals
            )
          ) {
            setAnnualMileageGoals(cloudState.annualMileageGoals);
            hydratedSnapshot.annualMileageGoals = cloudState.annualMileageGoals;
            didUpdateState = true;
          }

          if (
            setGearItems &&
            Array.isArray(cloudState.gearItems) &&
            canReplaceList('gearItems', cloudState.gearItems, latest.gearItems || [])
          ) {
            setGearItems(cloudState.gearItems);
            hydratedSnapshot.gearItems = cloudState.gearItems;
            didUpdateState = true;
          }

          if (
            !hasUnsavedLocalMutations &&
            !sessionEditedFieldsRef.current.has('distanceUnit') &&
            cloudState.distanceUnit &&
            serverIsNewer
          ) {
            setDistanceUnit(cloudState.distanceUnit);
            hydratedSnapshot.distanceUnit = cloudState.distanceUnit;
            didUpdateState = true;
          }

          if (
            !hasUnsavedLocalMutations &&
            !sessionEditedFieldsRef.current.has('athleteProfile') &&
            cloudState.athleteProfile &&
            serverIsNewer
          ) {
            setAthleteProfile((prev) => ({
              ...prev,
              ...cloudState.athleteProfile,
            }));
            hydratedSnapshot.athleteProfile = {
              ...latest.athleteProfile,
              ...cloudState.athleteProfile,
            };
            didUpdateState = true;
          }

          if (
            Array.isArray(cloudState.sessionCheckIns) &&
            canReplaceList(
              'sessionCheckIns',
              cloudState.sessionCheckIns,
              latest.sessionCheckIns
            )
          ) {
            setSessionCheckIns(cloudState.sessionCheckIns);
            hydratedSnapshot.sessionCheckIns = cloudState.sessionCheckIns;
            didUpdateState = true;
            try {
              localStorage.setItem(
                CHECKINS_STORAGE_KEY,
                JSON.stringify(cloudState.sessionCheckIns)
              );
            } catch {
              // ignore storage errors
            }
          }

          if (didUpdateState) {
            latestSyncStateRef.current = hydratedSnapshot;
            skipNextSaveRef.current = true;
            applyingCloudHydrationRef.current = true;
            if (
              hasUnsavedLocalMutations &&
              sessionEditedFieldsRef.current.size === 0 &&
              serverIsNewer &&
              latest.plannedEvents.length === 0 &&
              latest.targetGoals.length === 0 &&
              latest.annualMileageGoals.length === 0 &&
              (latest.gearItems?.length ?? 0) === 0 &&
              latest.sessionCheckIns.length === 0
            ) {
              setCloudStateDirty(false);
            }
          }

          if (cloudState.updatedAt) {
            lastServerUpdatedAtRef.current = cloudState.updatedAt;
            if (serverIsNewer || didUpdateState) {
              recordServerUpdatedAt(cloudState.updatedAt);
            }
          }
        }
      } catch {
        // Non-fatal offline fallback to local IndexedDB/localStorage; retry on reconnect
      } finally {
        if (!cancelled && hydrationSucceeded) {
          hydratedIdentityRef.current = identityKey;
          if (isCloudStateDirty() || localMutationRevRef.current > syncedRevRef.current) {
            void flushCloudStateSave();
          }
        }
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [
    hasLiveWorkspace,
    identityKey,
    hydrateRetryNonce,
    setPlannedEvents,
    setTargetGoals,
    setAnnualMileageGoals,
    setDistanceUnit,
    setAthleteProfile,
    setGearItems,
    setActivities,
    flushCloudStateSave,
    recordServerUpdatedAt,
  ]);

  // 1b. When leaving/graduating from a team in-session, re-pull coachArchivedActivities immediately
  useEffect(() => {
    const prevCount = prevTeamsCountRef.current;
    prevTeamsCountRef.current = myTeamsCount;
    if (!hasLiveWorkspace || myTeamsCount >= prevCount) return;
    let cancelled = false;
    fetch('/api/athlete-state', {
      credentials: 'include',
      headers: buildCloudSessionHeaders(),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        const archived = data?.state?.coachArchivedActivities;
        if (Array.isArray(archived) && archived.length > 0) {
          setArchivedCoachActivities(archived);
          setActivities?.((prev) => mergeActivitiesNonDestructive(prev, archived));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hasLiveWorkspace, myTeamsCount, setActivities]);

  // 2. Debounced (600ms) Clean-Room PUT /api/athlete-state on state changes
  useEffect(() => {
    if (!hasLiveWorkspace) return;
    if (hydratedIdentityRef.current !== identityKey) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      if (!isCloudStateDirty() && localMutationRevRef.current <= syncedRevRef.current) {
        return;
      }
    }

    hasPendingDebouncedSaveRef.current = true;
    const timer = window.setTimeout(() => {
      pendingDebounceTimerRef.current = null;
      hasPendingDebouncedSaveRef.current = false;
      void flushCloudStateSave();
    }, 600);
    pendingDebounceTimerRef.current = timer;

    return () => {
      window.clearTimeout(timer);
      if (pendingDebounceTimerRef.current === timer) {
        pendingDebounceTimerRef.current = null;
      }
    };
  }, [
    hasLiveWorkspace,
    identityKey,
    plannedEvents,
    targetGoals,
    annualMileageGoals,
    athleteProfile,
    distanceUnit,
    gearItems,
    sessionCheckIns,
    flushCloudStateSave,
  ]);

  // 2b. Retry failed hydration or dirty state automatically when network connectivity returns
  useEffect(() => {
    if (!hasLiveWorkspace || typeof window === 'undefined') return;
    const handleOnline = () => {
      if (hydratedIdentityRef.current !== identityKey) {
        setHydrateRetryNonce((n) => n + 1);
        return;
      }
      if (isCloudStateDirty() || localMutationRevRef.current > syncedRevRef.current) {
        void flushCloudStateSave();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [hasLiveWorkspace, identityKey, flushCloudStateSave]);

  // 2c. Re-hydrate from /api/athlete-state when returning to a tab idle >30s,
  // and flush unsaved debounced edits with keepalive on pagehide
  useEffect(() => {
    if (!hasLiveWorkspace || typeof window === 'undefined') return;

    const rehydrateOnResume = async () => {
      if (!hasLiveWorkspaceRef.current) return;
      try {
        const res = await fetch('/api/athlete-state', {
          credentials: 'include',
          headers: buildCloudSessionHeaders(),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          authenticated?: boolean;
          state?: AthleteCloudStateEnvelope | null;
        };
        const cloudState = data?.authenticated ? data.state : null;
        if (!cloudState) return;

        if (
          Array.isArray(cloudState.coachArchivedActivities) &&
          cloudState.coachArchivedActivities.length > 0
        ) {
          setArchivedCoachActivities(cloudState.coachArchivedActivities);
          setActivities?.((prev) =>
            mergeActivitiesNonDestructive(prev, cloudState.coachArchivedActivities!)
          );
        }

        const currentKnown = lastServerUpdatedAtRef.current;
        const serverAdvanced = Boolean(
          cloudState.updatedAt && (!currentKnown || cloudState.updatedAt > currentKnown)
        );
        if (serverAdvanced) {
          const merged = mergeAthleteCloudStateOnConflict(
            latestSyncStateRef.current,
            cloudState,
            sessionEditedFieldsRef.current
          );
          applySyncedSnapshotToState(merged);
          recordServerUpdatedAt(cloudState.updatedAt);
          if (isCloudStateDirty() || localMutationRevRef.current > syncedRevRef.current) {
            void flushCloudStateSave();
          }
        }
      } catch {
        // non-fatal offline resume
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const hiddenSince = hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (hiddenSince !== null && Date.now() - hiddenSince > VISIBILITY_REHYDRATE_IDLE_MS) {
          void rehydrateOnResume();
        }
      }
    };

    const handlePageHide = () => {
      if (!hasLiveWorkspaceRef.current) return;
      if (hydratedIdentityRef.current !== identityKey) return;
      const hasUnsavedChanges =
        hasPendingDebouncedSaveRef.current ||
        isCloudStateDirty() ||
        localMutationRevRef.current > syncedRevRef.current;
      if (!hasUnsavedChanges) return;

      if (pendingDebounceTimerRef.current !== null) {
        window.clearTimeout(pendingDebounceTimerRef.current);
        pendingDebounceTimerRef.current = null;
      }
      hasPendingDebouncedSaveRef.current = false;

      const payload = buildAthleteCloudStatePutPayload(
        latestSyncStateRef.current,
        lastServerUpdatedAtRef.current || undefined
      );
      void fetch('/api/athlete-state', {
        method: 'PUT',
        credentials: 'include',
        keepalive: true,
        headers: buildCloudSessionHeaders(),
        body: JSON.stringify(payload),
      }).catch(() => {});
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [
    hasLiveWorkspace,
    identityKey,
    applySyncedSnapshotToState,
    recordServerUpdatedAt,
    flushCloudStateSave,
    setActivities,
  ]);

  // 3. Debounced Clean-Room readiness, check-ins & 7d productivity sync across joined teams
  useEffect(() => {
    if (isSampleDemoMode || !hasEnteredWorkspace || isSessionLoggedOut || myTeamsCount === 0) {
      return;
    }
    if (activities.length === 0 && wellnessDays.length === 0 && sessionCheckIns.length === 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      const snapshotMetrics = computeTeamSnapshotLoadAndCara(activities);
      const { acuteLoad7d, lowAerobicPct, highAerobicPct, neuromuscularPct, caraHours7d } =
        snapshotMetrics;
      const ctlVal = selfLatestWellness?.ctl ?? 0;
      const atlVal = selfLatestWellness?.atl ?? Math.round(acuteLoad7d / 7);
      const tsbVal = selfLatestWellness?.tsb ?? Number((ctlVal - atlVal).toFixed(1));
      const verdictLabel =
        selfLatestWellness?.garminTrainingStatus ||
        (tsbVal < -20
          ? 'Strained · Recover'
          : acuteLoad7d > 0 && acuteLoad7d >= Math.max(120, ctlVal * 5.2)
            ? 'Productive · Building'
            : 'Maintaining');
      const readinessScore =
        selfLatestWellness?.readinessStatus === 'Strain'
          ? 52
          : selfLatestWellness?.readinessStatus === 'Caution'
            ? 70
            : 86;
      const hasWatch = Boolean(garminConnected || intervalsConnected || activities.length > 0);
      fetch('/api/teams/sync-snapshot', {
        method: 'POST',
        credentials: 'include',
        headers: buildCloudSessionHeaders(),
        body: JSON.stringify({
          origin: window.location.origin,
          athleteName: athleteProfile.name,
          privacySettings: selfPrivacySettings,
          snapshot: {
            hasConnectedWatch: hasWatch,
            verdictLabel,
            readinessScore,
            ctl: ctlVal,
            atl: atlVal,
            tsb: tsbVal,
            acuteLoad7d,
            lowAerobicPct,
            highAerobicPct,
            neuromuscularPct,
            caraHours7d,
            ftpWatts: athleteProfile.ftp,
            thresholdPaceSecsPerKm: athleteProfile.thresholdPaceSecsPerKm,
            safeSportHideWeight: Boolean(athleteProfile.safeSportHideWeight),
            birthMonthYear: athleteProfile.birthMonthYear,
            wellnessDays: wellnessDays.slice(-14),
            activities: activities.slice(0, 14),
            sessionCheckIns: sessionCheckIns.slice(0, 14),
            privacySettings: selfPrivacySettings,
          },
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.teams && Array.isArray(data.teams)) {
            setMyTeams(data.teams);
          }
        })
        .catch(() => {});
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [
    isSampleDemoMode,
    hasEnteredWorkspace,
    isSessionLoggedOut,
    myTeamsCount,
    activities,
    wellnessDays,
    selfLatestWellness,
    athleteProfile.name,
    athleteProfile.ftp,
    athleteProfile.thresholdPaceSecsPerKm,
    athleteProfile.safeSportHideWeight,
    athleteProfile.birthMonthYear,
    selfPrivacySettings,
    garminConnected,
    intervalsConnected,
    sessionCheckIns,
    setMyTeams,
  ]);

  return {
    effectiveSessionCheckIns,
    archivedCoachActivities,
    handleRecordSessionCheckIn,
    resetDemoSessionCheckIns,
    resetUserCloudSyncState,
  };
}
