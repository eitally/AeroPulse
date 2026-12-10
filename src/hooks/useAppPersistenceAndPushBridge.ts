import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type {
  AnnualMileageGoal,
  AthleteGearItem,
  AthletePrivacySettings,
  AthleteProfile,
  ConnectedAthleteRecord,
  DistanceUnit,
  PlannedWorkoutEvent,
  TargetGoal,
  TeamSummaryWithRole,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../types';
import type { TeamMessagesOpenRequest } from '../components/CockpitModals';
import { writeBootSnapshotSync } from '../utils/bootSnapshotCache';
import { savePersistedTelemetrySnapshot } from '../utils/telemetryStorage';
import {
  clearNativeSessionToken,
  closeNativeOAuthBrowser,
  hydrateNativeSessionToken,
  isNativeCapacitorApp,
  navigateSpaPath,
  persistNativeSessionToken,
  registerNativeUrlOpenListener,
  syncNativeStatusBar,
} from '../utils/nativeMobileBridge';
import {
  clearNativeTransportToken,
  exchangeNativeAuthCode,
  setNativeTransportToken,
} from '../utils/nativeApiTransport';

interface UseAppPersistenceAndPushBridgeParams {
  isSampleDemoMode: boolean;
  hasEnteredWorkspace: boolean;
  isSessionLoggedOut: boolean;
  idbHydratedRef: MutableRefObject<boolean>;
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  plannedEvents: PlannedWorkoutEvent[];
  gearItems: AthleteGearItem[];
  athleteProfile: AthleteProfile;
  redactedStravaCount: number;
  setIdbSavedAt: Dispatch<SetStateAction<string | null>>;
  annualMileageGoals: AnnualMileageGoal[];
  targetGoals: TargetGoal[];
  selfPrivacySettings: AthletePrivacySettings;
  connectedAthletes: ConnectedAthleteRecord[];
  distanceUnit: DistanceUnit;
  effectiveTeams: TeamSummaryWithRole[];
  effectiveOnSelectActiveTeam: (nextId: string | null) => void;
  setTeamMessagesScope: Dispatch<SetStateAction<TeamMessagesOpenRequest | null>>;
}

/**
 * Manages client-side IndexedDB snapshot flushing, localStorage preference persistence,
 * session heartbeat renewal, and Web Push / Service Worker deep-link triggers.
 */
export function useAppPersistenceAndPushBridge({
  isSampleDemoMode,
  hasEnteredWorkspace,
  isSessionLoggedOut,
  idbHydratedRef,
  activities,
  wellnessDays,
  plannedEvents,
  gearItems,
  athleteProfile,
  redactedStravaCount,
  setIdbSavedAt,
  annualMileageGoals,
  targetGoals,
  selfPrivacySettings,
  connectedAthletes,
  distanceUnit,
  effectiveTeams,
  effectiveOnSelectActiveTeam,
  setTeamMessagesScope,
}: UseAppPersistenceAndPushBridgeParams): void {
  // Persist telemetry snapshot to Browser IndexedDB (debounced + guaranteed flush on pagehide)
  useEffect(() => {
    if (isSampleDemoMode || !idbHydratedRef.current) return;
    if (
      !hasEnteredWorkspace &&
      activities.length === 0 &&
      wellnessDays.length === 0 &&
      plannedEvents.length === 0
    ) {
      return;
    }
    let flushed = false;
    const flushSnapshotToIdb = () => {
      if (flushed) return;
      flushed = true;
      const earliestActivityDate =
        activities.length > 0
          ? activities[activities.length - 1].startDateLocal.slice(0, 10)
          : undefined;
      savePersistedTelemetrySnapshot({
        activities,
        wellnessDays,
        plannedEvents,
        gearItems,
        athleteProfile,
        redactedStravaCount,
        earliestActivityDate,
      })
        .then((savedTimestamp) => {
          if (savedTimestamp) {
            setIdbSavedAt(savedTimestamp);
            writeBootSnapshotSync({
              activities,
              wellnessDays,
              plannedEvents,
              athleteProfile,
              savedAt: savedTimestamp,
            });
          }
        })
        .catch(() => undefined);
    };
    const timer = window.setTimeout(flushSnapshotToIdb, 120);
    window.addEventListener('pagehide', flushSnapshotToIdb);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flushSnapshotToIdb);
    };
  }, [
    isSampleDemoMode,
    hasEnteredWorkspace,
    idbHydratedRef,
    activities,
    wellnessDays,
    plannedEvents,
    gearItems,
    athleteProfile,
    redactedStravaCount,
    setIdbSavedAt,
  ]);

  // Save goals & privacy/roster preferences to localStorage (never during Sample Demo or logged-out transitions)
  useEffect(() => {
    if (isSampleDemoMode || isSessionLoggedOut || !hasEnteredWorkspace) return;
    try {
      localStorage.setItem('aeropulse_annual_mileage_goals', JSON.stringify(annualMileageGoals));
    } catch {
      // ignore storage quota errors
    }
  }, [annualMileageGoals, isSampleDemoMode, isSessionLoggedOut, hasEnteredWorkspace]);

  useEffect(() => {
    if (isSampleDemoMode || isSessionLoggedOut || !hasEnteredWorkspace) return;
    try {
      localStorage.setItem('aeropulse_target_goals', JSON.stringify(targetGoals));
    } catch {
      // ignore
    }
  }, [targetGoals, isSampleDemoMode, isSessionLoggedOut, hasEnteredWorkspace]);

  useEffect(() => {
    if (isSampleDemoMode || isSessionLoggedOut || !hasEnteredWorkspace) return;
    try {
      localStorage.setItem('aeropulse_self_privacy_settings', JSON.stringify(selfPrivacySettings));
    } catch {
      // ignore
    }
  }, [selfPrivacySettings, isSampleDemoMode, isSessionLoggedOut, hasEnteredWorkspace]);

  useEffect(() => {
    if (isSampleDemoMode || isSessionLoggedOut || !hasEnteredWorkspace) return;
    try {
      localStorage.setItem('aeropulse_connected_athletes_v1', JSON.stringify(connectedAthletes));
    } catch {
      // ignore
    }
  }, [connectedAthletes, isSampleDemoMode, isSessionLoggedOut, hasEnteredWorkspace]);

  useEffect(() => {
    if (isSampleDemoMode) return;
    try {
      localStorage.setItem('thresh_distance_unit', distanceUnit);
    } catch {
      // ignore
    }
  }, [distanceUnit, isSampleDemoMode]);

  useEffect(() => {
    if (isSampleDemoMode || !hasEnteredWorkspace || isSessionLoggedOut) return;
    fetch('/api/auth/session', { method: 'POST', credentials: 'include' }).catch(() => null);
  }, [isSampleDemoMode, hasEnteredWorkspace, isSessionLoggedOut]);

  // Open Team Messaging Drawer when launched from a device push notification (?openMessages=1 or SW postMessage)
  useEffect(() => {
    if (typeof window === 'undefined' || (!hasEnteredWorkspace && !isSampleDemoMode)) return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('openMessages') === '1') {
        const targetTeamId = params.get('teamId');
        if (targetTeamId && effectiveTeams.some((t) => t.brand.teamId === targetTeamId)) {
          effectiveOnSelectActiveTeam(targetTeamId);
        }
        setTeamMessagesScope('ALL_TEAM');
        params.delete('openMessages');
        params.delete('teamId');
        const nextSearch = params.toString();
        const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', cleanUrl);
      }
    } catch {
      // ignore URL parsing failures
    }
  }, [
    hasEnteredWorkspace,
    isSampleDemoMode,
    effectiveTeams,
    effectiveOnSelectActiveTeam,
    setTeamMessagesScope,
  ]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type !== 'THRESH_OPEN_URL' || !data.url) return;
      try {
        const parsed = new URL(data.url, window.location.origin);
        const targetTeamId = parsed.searchParams.get('teamId');
        if (targetTeamId && effectiveTeams.some((t) => t.brand.teamId === targetTeamId)) {
          effectiveOnSelectActiveTeam(targetTeamId);
        }
        if (parsed.searchParams.get('openMessages') === '1') {
          setTeamMessagesScope('ALL_TEAM');
        }
      } catch {
        setTeamMessagesScope('ALL_TEAM');
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, [effectiveTeams, effectiveOnSelectActiveTeam, setTeamMessagesScope]);

  // Sync native Capacitor StatusBar + <meta name="theme-color"> whenever Dark/Light mode toggles
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => syncNativeStatusBar(document.documentElement.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Native Keychain/Preferences session mirror + Universal Link / OAuth deep-link handler
  useEffect(() => {
    if (!isNativeCapacitorApp()) return;
    void hydrateNativeSessionToken().then((token) => {
      if (token) setNativeTransportToken(token);
    });
    const unsubscribeUrl = registerNativeUrlOpenListener((rawUrl) => {
      void (async () => {
        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol === 'meetready:' && parsed.hostname === 'auth-callback') {
            const authCode = parsed.searchParams.get('code')?.trim();
            if (authCode) {
              await exchangeNativeAuthCode(authCode);
            } else {
              const token = parsed.searchParams.get('sessionToken')?.trim();
              if (token) {
                setNativeTransportToken(token);
                void persistNativeSessionToken(token);
              }
            }
            void closeNativeOAuthBrowser();
            const slug = parsed.searchParams.get('slug');
            const nextParams = new URLSearchParams();
            nextParams.set('auth_just_signed_in', '1');
            const joinCode = parsed.searchParams.get('join');
            const invTok = parsed.searchParams.get('t');
            if (joinCode && !slug) nextParams.set('join', joinCode);
            if (invTok) nextParams.set('t', invTok);
            const nextPath = slug
              ? `/join/${encodeURIComponent(slug)}?${nextParams.toString()}`
              : `/?${nextParams.toString()}`;
            navigateSpaPath(nextPath);
            return;
          }
          if (parsed.pathname && parsed.pathname !== '/') {
            navigateSpaPath(`${parsed.pathname}${parsed.search}${parsed.hash}`);
          }
        } catch {
          // ignore malformed deep link
        }
      })();
    });
    return () => unsubscribeUrl();
  }, []);

  useEffect(() => {
    if (!isNativeCapacitorApp() || isSampleDemoMode) return;
    if (isSessionLoggedOut) {
      clearNativeTransportToken();
      void clearNativeSessionToken();
      return;
    }
    if (hasEnteredWorkspace && typeof window !== 'undefined') {
      try {
        const token = window.localStorage.getItem('aeropulse_session_token')?.trim();
        if (token) {
          setNativeTransportToken(token);
          void persistNativeSessionToken(token);
        }
      } catch {
        // ignore
      }
    }
  }, [hasEnteredWorkspace, isSessionLoggedOut, isSampleDemoMode]);
}
