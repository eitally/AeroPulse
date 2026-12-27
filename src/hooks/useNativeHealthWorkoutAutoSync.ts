import { useEffect, useRef } from 'react';
import type { AthleteProfile, UnifiedActivity } from '../types';
import {
  getNativePlatform,
  isNativeCapacitorApp,
  registerNativeAppStateListener,
} from '../utils/nativeMobileBridge';

const NATIVE_HEALTH_ENABLED_KEY = 'meetready_native_health_enabled';
const AUTO_SYNC_THROTTLE_MS = 5 * 60 * 1000;

interface UseNativeHealthWorkoutAutoSyncParams {
  hasEnteredWorkspace: boolean;
  isSampleDemoMode: boolean;
  isSessionLoggedOut: boolean;
  athleteProfile: AthleteProfile;
  onImportActivities: (activities: UnifiedActivity[]) => void;
}

/**
 * Opt-in background workout sync for Apple HealthKit (`HKObserverQuery`) and
 * Android Health Connect (`appStateChange` resume). Never prompts OS health
 * permissions on cold start — only activates after the user explicitly enables
 * sync in NativeHealthConnectCard (App Store Review 5.1.1 compliant).
 */
export function useNativeHealthWorkoutAutoSync({
  hasEnteredWorkspace,
  isSampleDemoMode,
  isSessionLoggedOut,
  athleteProfile,
  onImportActivities,
}: UseNativeHealthWorkoutAutoSyncParams): void {
  const lastSyncRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const profileRef = useRef(athleteProfile);
  const onImportRef = useRef(onImportActivities);

  useEffect(() => {
    profileRef.current = athleteProfile;
  }, [athleteProfile]);

  useEffect(() => {
    onImportRef.current = onImportActivities;
  }, [onImportActivities]);

  useEffect(() => {
    if (
      !isNativeCapacitorApp() ||
      !hasEnteredWorkspace ||
      isSampleDemoMode ||
      isSessionLoggedOut
    ) {
      return;
    }

    let isEnabled = false;
    try {
      isEnabled = window.localStorage.getItem(NATIVE_HEALTH_ENABLED_KEY) === '1';
    } catch {
      return;
    }
    if (!isEnabled) return;

    let cancelled = false;
    let unsubHealth: (() => void) | undefined;

    const runSilentWorkoutSync = async (force = false) => {
      if (cancelled || inFlightRef.current) return;
      const now = Date.now();
      if (!force && now - lastSyncRef.current < AUTO_SYNC_THROTTLE_MS) return;
      inFlightRef.current = true;
      lastSyncRef.current = now;
      try {
        const [{ queryNativeHealthWorkouts }, { normalizeNativeHealthWorkoutsToActivities }] =
          await Promise.all([
            import('../utils/nativeHardwarePlugins'),
            import('../utils/nativeHealthSync'),
          ]);
        if (cancelled) return;
        const source = getNativePlatform() === 'android' ? 'HEALTH_CONNECT' : 'APPLE_HEALTHKIT';
        const rawWorkouts = await queryNativeHealthWorkouts(14);
        if (cancelled || rawWorkouts.length === 0) return;
        const normalized = normalizeNativeHealthWorkoutsToActivities(rawWorkouts, {
          source,
          athleteProfile: profileRef.current,
        });
        if (!cancelled && normalized.activities.length > 0) {
          onImportRef.current(normalized.activities);
        }
      } catch {
        // Keep auto-sync strictly silent on background errors
      } finally {
        inFlightRef.current = false;
      }
    };

    void (async () => {
      try {
        const { enableNativeHealthBackgroundSync, registerNativeHealthUpdateListener } =
          await import('../utils/nativeHardwarePlugins');
        if (cancelled) return;
        void enableNativeHealthBackgroundSync();
        unsubHealth = registerNativeHealthUpdateListener((ev) => {
          const sampleType = String(ev?.sampleType || '').toLowerCase();
          if (!sampleType || sampleType.includes('workout')) {
            void runSilentWorkoutSync(true);
          }
        });
        void runSilentWorkoutSync(true);
      } catch {
        // ignore dynamic import errors
      }
    })();

    const unsubAppState = registerNativeAppStateListener((isActive) => {
      if (isActive) {
        void runSilentWorkoutSync(false);
      }
    });

    return () => {
      cancelled = true;
      unsubHealth?.();
      unsubAppState();
    };
  }, [hasEnteredWorkspace, isSampleDemoMode, isSessionLoggedOut]);
}
