import type {
  AthleteProfile,
  PlannedWorkoutEvent,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import { STORAGE_KEYS } from './storageKeys';

export interface BootTelemetrySnapshot {
  v: 1;
  savedAt: string;
  athleteProfile: AthleteProfile;
  wellnessDays: UnifiedWellnessDay[];
  activities: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
}

function stripActivityForBoot(a: UnifiedActivity): UnifiedActivity {
  return {
    ...a,
    streams: undefined,
    intervals: undefined,
    routeLatLngs: undefined,
    summaryPolyline: undefined,
    segmentEfforts: [],
    kudoers: undefined,
    comments: undefined,
  };
}

export function readBootSnapshotSync(): BootTelemetrySnapshot | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    if (localStorage.getItem(STORAGE_KEYS.LOGGED_OUT) === '1') return null;
    const raw = localStorage.getItem(STORAGE_KEYS.BOOT_SNAPSHOT);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BootTelemetrySnapshot>;
    if (parsed?.v !== 1 || !Array.isArray(parsed.activities)) return null;
    return {
      v: 1,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      athleteProfile: parsed.athleteProfile as AthleteProfile,
      wellnessDays: Array.isArray(parsed.wellnessDays) ? parsed.wellnessDays : [],
      activities: parsed.activities,
      plannedEvents: Array.isArray(parsed.plannedEvents) ? parsed.plannedEvents : [],
    };
  } catch {
    return null;
  }
}

export function writeBootSnapshotSync(input: {
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents: PlannedWorkoutEvent[];
  athleteProfile: AthleteProfile;
  savedAt?: string;
}): void {
  if (typeof localStorage === 'undefined') return;
  if (input.activities.length === 0 && input.wellnessDays.length === 0 && input.plannedEvents.length === 0) {
    return;
  }
  try {
    if (localStorage.getItem(STORAGE_KEYS.LOGGED_OUT) === '1') return;
    const payload: BootTelemetrySnapshot = {
      v: 1,
      savedAt: input.savedAt || new Date().toISOString(),
      athleteProfile: input.athleteProfile,
      wellnessDays: input.wellnessDays.slice(-42),
      activities: input.activities.slice(0, 20).map(stripActivityForBoot),
      plannedEvents: input.plannedEvents.slice(-30),
    };
    localStorage.setItem(STORAGE_KEYS.BOOT_SNAPSHOT, JSON.stringify(payload));
  } catch {
    // Ignore storage quota failures
  }
}

export function clearBootSnapshotSync(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEYS.BOOT_SNAPSHOT);
  } catch {
    // Ignore storage failures
  }
}
