import { useCallback, useEffect, useState } from 'react';
import type { DistanceUnit, UnifiedActivity } from '../types';
import type { PodPulseMember } from '../physiology/todayStickyLoopsEngine';

export interface LiveOnTheLineState {
  committed: boolean;
  completedCount: number;
  totalCount: number;
}

export interface LiveWeatherWindow {
  headline: string;
  detail: string;
}

interface UseTodayStickyLiveSyncInput {
  todayIso: string;
  distanceUnit: DistanceUnit;
  activities: UnifiedActivity[];
  isSampleDemoMode: boolean;
}

function findCoarsenedAnchor(
  activities: UnifiedActivity[]
): { lat: number; lon: number } | null {
  for (const act of activities) {
    const pt = act.routeLatLngs?.[0];
    if (pt && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
      // Coarsen to 2 decimals (~1.1 km) before storage or network request
      return {
        lat: Math.round(pt[0] * 100) / 100,
        lon: Math.round(pt[1] * 100) / 100,
      };
    }
  }
  return null;
}

/**
 * Lightweight live backend sync hook for Today's sticky loops.
 * - Zero network requests in `?demo=1` sample mode.
 * - Silently falls back to local state when unauthenticated (401) or offline.
 * - Coarsens GPS coordinates client-side to ~1.1 km before calling `/api/weather/smart-window`.
 */
export function useTodayStickyLiveSync({
  todayIso,
  distanceUnit,
  activities,
  isSampleDemoMode,
}: UseTodayStickyLiveSyncInput) {
  const [podId, setPodId] = useState<string | null>(null);
  const [livePodMembers, setLivePodMembers] = useState<PodPulseMember[] | undefined>(undefined);
  const [liveReactions, setLiveReactions] = useState<Record<string, string>>({});
  const [onTheLineState, setOnTheLineState] = useState<LiveOnTheLineState | null>(null);
  const [liveWeather, setLiveWeather] = useState<LiveWeatherWindow | null>(null);
  const [committedLocal, setCommittedLocal] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`thresh_im_in_${todayIso}`) === '1';
    } catch {
      return false;
    }
  });

  // 1. Hydrate live Social Pulse & On-the-Line from encrypted Postgres vault
  useEffect(() => {
    if (isSampleDemoMode) return;
    const controller = new AbortController();
    fetch(`/api/today/social-pulse?date=${encodeURIComponent(todayIso)}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) return;
        const data = (await r.json()) as {
          ok?: boolean;
          podId?: string | null;
          pulseMembers?: PodPulseMember[];
          myReactions?: Record<string, string>;
          onTheLine?: LiveOnTheLineState;
        };
        if (!data?.ok) return;
        if (data.podId) setPodId(data.podId);
        if (Array.isArray(data.pulseMembers) && data.pulseMembers.length > 0) {
          setLivePodMembers(data.pulseMembers);
        }
        if (data.myReactions && typeof data.myReactions === 'object') {
          setLiveReactions(data.myReactions);
        }
        if (data.onTheLine) {
          setOnTheLineState(data.onTheLine);
          setCommittedLocal(Boolean(data.onTheLine.committed));
        }
      })
      .catch(() => {
        // Offline / aborted / unauthenticated — stay on local state gracefully
      });
    return () => controller.abort();
  }, [todayIso, isSampleDemoMode]);

  // 2. Fetch privacy-coarsened live local running window (15-min sessionStorage cache)
  useEffect(() => {
    if (isSampleDemoMode) return;
    const anchor = findCoarsenedAnchor(activities);
    if (!anchor) return;
    const cacheKey = `thresh_weather_window_${anchor.lat.toFixed(2)}_${anchor.lon.toFixed(2)}_${distanceUnit}_${todayIso}`;
    try {
      const raw = sessionStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { expiresAt: number; window: LiveWeatherWindow };
        if (parsed.expiresAt > Date.now() && parsed.window?.headline) {
          setLiveWeather(parsed.window);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }

    const controller = new AbortController();
    fetch(
      `/api/weather/smart-window?lat=${anchor.lat.toFixed(2)}&lon=${anchor.lon.toFixed(2)}&unit=${distanceUnit}`,
      { signal: controller.signal }
    )
      .then(async (r) => {
        if (!r.ok) return;
        const data = (await r.json()) as {
          ok?: boolean;
          live?: boolean;
          window?: LiveWeatherWindow;
        };
        if (data?.ok && data?.live && data.window?.headline) {
          setLiveWeather(data.window);
          try {
            sessionStorage.setItem(
              cacheKey,
              JSON.stringify({ expiresAt: Date.now() + 15 * 60 * 1000, window: data.window })
            );
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        // Keep local circadian heuristic gracefully
      });
    return () => controller.abort();
  }, [todayIso, distanceUnit, activities, isSampleDemoMode]);

  const toggleCommittedToday = useCallback(() => {
    setCommittedLocal((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(`thresh_im_in_${todayIso}`, next ? '1' : '0');
      } catch {
        // ignore
      }
      if (!isSampleDemoMode) {
        void fetch('/api/today/on-the-line', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ date: todayIso, committed: next }),
        })
          .then(async (r) => {
            if (!r.ok) return;
            const data = (await r.json()) as {
              ok?: boolean;
              committed?: boolean;
              completedCount?: number;
              totalCount?: number;
            };
            if (data?.ok && typeof data.completedCount === 'number' && typeof data.totalCount === 'number') {
              setOnTheLineState({
                committed: Boolean(data.committed),
                completedCount: data.completedCount,
                totalCount: data.totalCount,
              });
            }
          })
          .catch(() => undefined);
      }
      return next;
    });
  }, [todayIso, isSampleDemoMode]);

  const persistPodReaction = useCallback(
    (targetMemberId: string, reaction: string) => {
      setLiveReactions((prev) => {
        const next = { ...prev };
        if (!reaction) delete next[targetMemberId];
        else next[targetMemberId] = reaction;
        return next;
      });
      if (!isSampleDemoMode && podId) {
        void fetch(`/api/pods/${encodeURIComponent(podId)}/pulse-reaction`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetMemberId, reaction }),
        }).catch(() => undefined);
      }
    },
    [podId, isSampleDemoMode]
  );

  return {
    podId,
    livePodMembers,
    liveReactions,
    onTheLineState,
    liveWeather,
    committedToday: committedLocal,
    toggleCommittedToday,
    persistPodReaction,
  };
}
