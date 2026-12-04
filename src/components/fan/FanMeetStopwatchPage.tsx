import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AeroPulseLogo } from '../AeroPulseLogo';
import { MeetDayTrackInstrument } from '../coach/MeetDayTrackInstrument';
import { ActionTooltip } from '../ui/ActionTooltip';
import type { MeetDayQueueItem } from '../../utils/meetDayScheduleHelpers';
import type { FanStopwatchHeatPreset, PublicTeamHubPayload } from '../../types';
import type { SharedStopwatchSplitRow, SharedWorkoutPayload } from '../../utils/shareWorkoutCodec';
import { formatLiveTimingDisplayLabel } from '../../utils/liveTimingUrl';
import { navigateSpaPath } from '../../utils/nativeMobileBridge';
import {
  consumeFanStopwatchHeatPreset,
  sanitizePublicMeetSlug,
} from '../../utils/publicMeetRoute';
import {
  formatTrackSplitTime,
  getRaceEventSplitConfig,
  STANDARD_TRACK_EVENT_CONFIGS,
} from '../../utils/splitTimeFormat';
import {
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  Flag,
  MapPin,
  Moon,
  Plus,
  Sun,
  Timer,
  Trash,
  Trophy,
} from '../icons/PhosphorIcons';

interface FanRunner {
  id: string;
  name: string;
  lane: string;
  schoolName?: string;
  bibNumber?: string;
}

interface FanChuteEntry {
  id: string;
  place: number;
  timeSecs: number;
  assignedRunnerId?: string;
}

export interface FanSavedUnofficialHeat {
  id: string;
  savedAtIso: string;
  eventCode: string;
  eventLabel: string;
  meetTitle?: string;
  heatLabel?: string;
  runners: Array<{
    name: string;
    splitsSecs: number[];
    splitLabels: string[];
  }>;
}

function formatFanRunnerDisplayName(r: { name: string; schoolName?: string }): string {
  const name = r.name.trim();
  const school = r.schoolName?.trim();
  if (!school) return name;
  if (name.toLowerCase().includes(school.toLowerCase())) return name;
  return `${name} (${school})`;
}

const FAN_UNOFFICIAL_SPLITS_STORAGE_KEY = 'meetready_fan_unofficial_splits_v1';
const FAN_LIVE_CLOCK_STORAGE_KEY = 'meetready_fan_live_clock_v1';
const FAN_MAX_RUNNERS = 24;

interface PersistedFanLiveClockState {
  running: boolean;
  startedAtEpochMs: number;
  accumulatedMs: number;
  splitsByRunner: Record<string, number[]>;
  chuteQueue: FanChuteEntry[];
  selectedEventCode: string;
  runners: FanRunner[];
}

function readPersistedFanLiveClock(): PersistedFanLiveClockState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FAN_LIVE_CLOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedFanLiveClockState>;
    const validRunners = Array.isArray(parsed.runners)
      ? parsed.runners
          .filter(
            (r): r is FanRunner =>
              Boolean(
                r &&
                  typeof r.id === 'string' &&
                  typeof r.name === 'string' &&
                  typeof r.lane === 'string'
              )
          )
          .slice(0, FAN_MAX_RUNNERS)
      : [];
    const validChute = Array.isArray(parsed.chuteQueue)
      ? parsed.chuteQueue.filter(
          (c): c is FanChuteEntry =>
            Boolean(
              c &&
                typeof c.id === 'string' &&
                typeof c.place === 'number' &&
                typeof c.timeSecs === 'number'
            )
        )
      : [];
    return {
      running: Boolean(parsed.running),
      startedAtEpochMs: typeof parsed.startedAtEpochMs === 'number' ? parsed.startedAtEpochMs : 0,
      accumulatedMs: typeof parsed.accumulatedMs === 'number' ? parsed.accumulatedMs : 0,
      splitsByRunner:
        parsed.splitsByRunner && typeof parsed.splitsByRunner === 'object'
          ? parsed.splitsByRunner
          : {},
      chuteQueue: validChute,
      selectedEventCode:
        typeof parsed.selectedEventCode === 'string' && parsed.selectedEventCode.trim()
          ? parsed.selectedEventCode.trim()
          : '800m',
      runners: validRunners,
    };
  } catch {
    return null;
  }
}

function writePersistedFanLiveClock(state: PersistedFanLiveClockState | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!state) {
      window.localStorage.removeItem(FAN_LIVE_CLOCK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(FAN_LIVE_CLOCK_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore storage quota errors
  }
}

function loadSavedFanHeats(): FanSavedUnofficialHeat[] {
  try {
    const raw = window.localStorage.getItem(FAN_UNOFFICIAL_SPLITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 25) : [];
  } catch {
    return [];
  }
}

function saveFanHeatsToDevice(heats: FanSavedUnofficialHeat[]): void {
  try {
    window.localStorage.setItem(
      FAN_UNOFFICIAL_SPLITS_STORAGE_KEY,
      JSON.stringify(heats.slice(0, 25))
    );
  } catch {
    // ignore storage quota errors
  }
}

function buildDefaultFanRunners(isRelay: boolean): FanRunner[] {
  if (isRelay) {
    return [
      { id: 'fan-r1', name: 'Leg 1', lane: 'L1' },
      { id: 'fan-r2', name: 'Leg 2', lane: 'L2' },
      { id: 'fan-r3', name: 'Leg 3', lane: 'L3' },
      { id: 'fan-r4', name: 'Anchor', lane: 'L4' },
    ];
  }
  return [
    { id: 'fan-r1', name: 'Runner 1', lane: 'L1' },
    { id: 'fan-r2', name: 'Runner 2', lane: 'L2' },
    { id: 'fan-r3', name: 'Runner 3', lane: 'L3' },
  ];
}

const STANDARD_ORDER_OF_EVENTS = [
  { eventCode: '4x800m', label: 'Varsity 4×800m Relay' },
  { eventCode: '100mH', label: 'Girls 100m Hurdles' },
  { eventCode: '110mH', label: 'Boys 110m Hurdles' },
  { eventCode: '100m', label: 'Varsity 100m Dash' },
  { eventCode: '1600m', label: 'Varsity 1600m Run' },
  { eventCode: 'Mile', label: 'Varsity 1 Mile Run' },
  { eventCode: '4x100m', label: 'Varsity 4×100m Relay' },
  { eventCode: '400m', label: 'Varsity 400m Dash' },
  { eventCode: '800m', label: 'Varsity 800m Run' },
  { eventCode: '200m', label: 'Varsity 200m Dash' },
  { eventCode: '3200m', label: 'Varsity 3200m Run' },
  { eventCode: 'SMR', label: 'Sprint Medley Relay (SMR)' },
  { eventCode: 'DMR', label: 'Distance Medley Relay (DMR)' },
  { eventCode: '4x400m', label: 'Varsity 4×400m Relay' },
] as const;

export interface FanMeetStopwatchPageProps {
  isDark?: boolean;
  onToggleDark?: () => void;
  onBackToSignIn: () => void;
}

export const FanMeetStopwatchPage: React.FC<FanMeetStopwatchPageProps> = ({
  isDark = false,
  onToggleDark,
  onBackToSignIn,
}) => {
  const initialClockRef = useRef<PersistedFanLiveClockState | null | undefined>(undefined);
  if (initialClockRef.current === undefined) {
    initialClockRef.current = readPersistedFanLiveClock();
  }
  const initialClock = initialClockRef.current;

  const teamSlug = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('team')?.trim() || null;
  }, []);

  const meetSlugFromQuery = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('meet')?.trim();
    return raw ? sanitizePublicMeetSlug(raw) || null : null;
  }, []);

  const [fanTab, setFanTab] = useState<'STOPWATCH' | 'SCHEDULE'>('STOPWATCH');
  const [selectedEventCode, setSelectedEventCode] = useState<string>(
    () => initialClock?.selectedEventCode || '800m'
  );
  const [runners, setRunners] = useState<FanRunner[]>(() => {
    if (initialClock?.runners && initialClock.runners.length > 0) {
      return initialClock.runners;
    }
    return buildDefaultFanRunners(
      Boolean(getRaceEventSplitConfig(initialClock?.selectedEventCode || '800m').isRelay)
    );
  });
  const [loadedMeetPreset, setLoadedMeetPreset] = useState<FanStopwatchHeatPreset | null>(null);
  const [newRunnerName, setNewRunnerName] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [downloadingCardKey, setDownloadingCardKey] = useState<string | null>(null);
  const [hasSharedOrSavedSplits, setHasSharedOrSavedSplits] = useState(false);
  const [savedHeats, setSavedHeats] = useState<FanSavedUnofficialHeat[]>(() =>
    loadSavedFanHeats()
  );
  const [linkedTeamHub, setLinkedTeamHub] = useState<PublicTeamHubPayload | null>(null);

  const backMeetSlug = useMemo(() => {
    const candidate = loadedMeetPreset?.meetSlug || meetSlugFromQuery || '';
    return candidate ? sanitizePublicMeetSlug(candidate) || null : null;
  }, [loadedMeetPreset?.meetSlug, meetSlugFromQuery]);

  useEffect(() => {
    if (!teamSlug) return;
    let cancelled = false;
    fetch(`/api/teams/public/${encodeURIComponent(teamSlug)}`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicTeamHubPayload | null) => {
        if (!cancelled && data?.found && data.brand) {
          setLinkedTeamHub(data);
        }
      })
      .catch(() => {
        // Non-blocking fallback when offline
      });
    return () => {
      cancelled = true;
    };
  }, [teamSlug]);

  // Live stopwatch + Finish Chute state (recovered from localStorage across screen locks / refreshes)
  const [running, setRunning] = useState<boolean>(() => Boolean(initialClock?.running));
  const [elapsedMs, setElapsedMs] = useState<number>(() => {
    if (!initialClock) return 0;
    return initialClock.running && initialClock.startedAtEpochMs > 0
      ? initialClock.accumulatedMs + Math.max(0, Date.now() - initialClock.startedAtEpochMs)
      : initialClock.accumulatedMs;
  });
  const startedAtRef = useRef<number>(
    initialClock?.running && initialClock.startedAtEpochMs > 0 && typeof performance !== 'undefined'
      ? performance.now() - Math.max(0, Date.now() - initialClock.startedAtEpochMs)
      : 0
  );
  const startedAtEpochRef = useRef<number>(initialClock?.startedAtEpochMs || 0);
  const accumulatedRef = useRef<number>(initialClock?.accumulatedMs || 0);
  const [splitsByRunner, setSplitsByRunner] = useState<Record<string, number[]>>(
    () => initialClock?.splitsByRunner || {}
  );
  const [chuteQueue, setChuteQueue] = useState<FanChuteEntry[]>(
    () => initialClock?.chuteQueue || []
  );

  const eventConfig = useMemo(
    () => getRaceEventSplitConfig(selectedEventCode),
    [selectedEventCode]
  );

  // Consume optional pre-loaded heat handoff from /meet/:slug on mount
  useEffect(() => {
    const preset = consumeFanStopwatchHeatPreset();
    if (!preset || !Array.isArray(preset.runners) || preset.runners.length === 0) return;
    const matchedConfig = getRaceEventSplitConfig(preset.eventCode);
    const presetRunners: FanRunner[] = preset.runners.slice(0, FAN_MAX_RUNNERS).map((r, idx) => {
      const cleanLane =
        r.laneOrHip?.trim() || (r.bibNumber?.trim() ? `#${r.bibNumber.trim()}` : `L${idx + 1}`);
      return {
        id: `fan-preset-${idx + 1}`,
        name: r.name.trim() || `Runner ${idx + 1}`,
        lane: cleanLane,
        ...(r.schoolName?.trim() ? { schoolName: r.schoolName.trim() } : {}),
        ...(r.bibNumber?.trim() ? { bibNumber: r.bibNumber.trim() } : {}),
      };
    });
    setLoadedMeetPreset(preset);
    setSelectedEventCode(matchedConfig.eventCode);
    setRunners(presetRunners);
    setRunning(false);
    accumulatedRef.current = 0;
    startedAtRef.current = 0;
    startedAtEpochRef.current = 0;
    setElapsedMs(0);
    setSplitsByRunner({});
    setChuteQueue([]);
    setCopiedSummary(false);
    setSavedNotice(null);
    writePersistedFanLiveClock(null);
  }, []);

  // Persist live clock, splits, chute, event, and custom runners to localStorage
  useEffect(() => {
    const hasSplits = Object.values(splitsByRunner).some((list) => list.length > 0);
    const hasChute = chuteQueue.length > 0;
    if (!running && accumulatedRef.current === 0 && !hasSplits && !hasChute) {
      writePersistedFanLiveClock(null);
      return;
    }
    writePersistedFanLiveClock({
      running,
      startedAtEpochMs: startedAtEpochRef.current,
      accumulatedMs: accumulatedRef.current,
      splitsByRunner,
      chuteQueue,
      selectedEventCode,
      runners,
    });
  }, [running, splitsByRunner, chuteQueue, selectedEventCode, runners]);

  // Keep mobile screen awake while live clock is running and resync wall clock on resume
  useEffect(() => {
    if (!running || typeof document === 'undefined') return;
    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & {
            wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
          })
        : null;
    let active = true;
    let sentinel: { release: () => Promise<void> } | null = null;
    const acquire = () => {
      nav?.wakeLock
        ?.request('screen')
        .then((s) => {
          if (!active) {
            void s.release().catch(() => {});
          } else {
            sentinel = s;
          }
        })
        .catch(() => {});
    };
    acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible' && active) {
        if (startedAtEpochRef.current > 0 && typeof performance !== 'undefined') {
          const wallDelta = Math.max(0, Date.now() - startedAtEpochRef.current);
          startedAtRef.current = performance.now() - wallDelta;
          setElapsedMs(accumulatedRef.current + wallDelta);
        }
        acquire();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release().catch(() => {});
    };
  }, [running]);

  useEffect(() => {
    if (!running) return;
    let rafId = 0;
    const tick = () => {
      setElapsedMs(accumulatedRef.current + (performance.now() - startedAtRef.current));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [running]);

  const handleReset = useCallback(() => {
    setRunning(false);
    accumulatedRef.current = 0;
    startedAtRef.current = 0;
    startedAtEpochRef.current = 0;
    setElapsedMs(0);
    setSplitsByRunner({});
    setChuteQueue([]);
    setCopiedSummary(false);
    setSavedNotice(null);
    writePersistedFanLiveClock(null);
  }, []);

  const handleSelectEvent = (code: string) => {
    setSelectedEventCode(code);
    const nextCfg = getRaceEventSplitConfig(code);
    // Always default to 4 athletes for relays (Leg 1..Anchor); keep user-added runners if > 4
    setRunners((prev) => {
      if (nextCfg.isRelay) {
        if (prev.length < 4) {
          return buildDefaultFanRunners(true);
        }
        return prev;
      }
      const isDefaultRelayNames =
        prev.length === 4 &&
        prev[0]?.name === 'Leg 1' &&
        prev[3]?.name === 'Anchor';
      return isDefaultRelayNames ? buildDefaultFanRunners(false) : prev;
    });
    handleReset();
  };

  const handleToggleGun = useCallback(() => {
    if (running) {
      accumulatedRef.current += performance.now() - startedAtRef.current;
      startedAtEpochRef.current = 0;
      setElapsedMs(accumulatedRef.current);
      setRunning(false);
    } else {
      startedAtRef.current = performance.now();
      startedAtEpochRef.current = Date.now();
      setRunning(true);
    }
  }, [running]);

  const handleTapRunnerSplit = useCallback(
    (entryId: string) => {
      const existing = splitsByRunner[entryId] || [];
      if (existing.length >= eventConfig.maxSplits) return;

      // Pre-gun tap starts the clock cleanly at 0ms WITHOUT logging a bogus :00.1 ghost split
      if (!running && elapsedMs === 0) {
        startedAtRef.current = performance.now();
        startedAtEpochRef.current = Date.now();
        setRunning(true);
        return;
      }

      const currentMs = running
        ? accumulatedRef.current + (performance.now() - startedAtRef.current)
        : elapsedMs;
      if (running) {
        setElapsedMs(currentMs);
      }
      const splitSecs = Math.max(0.1, Math.round((currentMs / 1000) * 100) / 100);
      setSplitsByRunner((prev) => {
        const list = prev[entryId] || [];
        if (list.length >= eventConfig.maxSplits) return prev;
        return { ...prev, [entryId]: [...list, splitSecs] };
      });
    },
    [elapsedMs, eventConfig.maxSplits, running, splitsByRunner]
  );

  const handleTapChute = useCallback(() => {
    // Pre-gun chute tap starts the clock cleanly at 0ms WITHOUT logging a bogus :00.1 ghost entry
    if (!running && elapsedMs === 0) {
      startedAtRef.current = performance.now();
      startedAtEpochRef.current = Date.now();
      setRunning(true);
      return;
    }

    const currentMs = running
      ? accumulatedRef.current + (performance.now() - startedAtRef.current)
      : elapsedMs;
    if (running) {
      setElapsedMs(currentMs);
    }
    const timeSecs = Math.max(0.1, Math.round((currentMs / 1000) * 100) / 100);
    setChuteQueue((prev) => [
      ...prev,
      {
        id: `chute-${Date.now()}-${prev.length + 1}`,
        place: prev.length + 1,
        timeSecs,
      },
    ]);
  }, [elapsedMs, running]);

  const handleAssignChuteToRunner = (chuteId: string, runnerId: string) => {
    const entry = chuteQueue.find((c) => c.id === chuteId);
    if (!entry) return;
    const previousRunnerId = entry.assignedRunnerId;
    const nextRunnerId = runnerId || undefined;
    if (previousRunnerId === nextRunnerId) return;

    setChuteQueue((prev) =>
      prev.map((c) => (c.id === chuteId ? { ...c, assignedRunnerId: nextRunnerId } : c))
    );
    setSplitsByRunner((prev) => {
      const next = { ...prev };
      if (previousRunnerId && next[previousRunnerId]) {
        const prevList = [...next[previousRunnerId]];
        const removeIdx = prevList.lastIndexOf(entry.timeSecs);
        if (removeIdx >= 0) {
          prevList.splice(removeIdx, 1);
          next[previousRunnerId] = prevList;
        }
      }
      if (nextRunnerId) {
        const targetList = next[nextRunnerId] || [];
        if (targetList.length < eventConfig.maxSplits) {
          next[nextRunnerId] = [...targetList, entry.timeSecs];
        }
      }
      return next;
    });
  };

  const handleUndoRunnerSplit = useCallback((entryId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSplitsByRunner((prev) => {
      const list = prev[entryId] || [];
      if (list.length === 0) return prev;
      return { ...prev, [entryId]: list.slice(0, -1) };
    });
  }, []);

  const handleAddRunner = (e: React.FormEvent) => {
    e.preventDefault();
    if (runners.length >= FAN_MAX_RUNNERS) return;
    const idx = runners.length + 1;
    const cleanName = newRunnerName.trim() || `Runner ${idx}`;
    setRunners((prev) => [
      ...prev,
      { id: `fan-r-${Date.now()}-${idx}`, name: cleanName, lane: `L${idx}` },
    ]);
    setNewRunnerName('');
  };

  const handleRemoveRunner = (id: string) => {
    if (runners.length <= 1) return;
    setRunners((prev) => prev.filter((r) => r.id !== id));
    setSplitsByRunner((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const queueItem = useMemo<MeetDayQueueItem>(
    () => ({
      id: `fan-heat-${eventConfig.eventCode}`,
      kind: 'TRACK',
      eventCode: eventConfig.eventCode,
      eventLabel: eventConfig.label,
      divisionLabel: loadedMeetPreset?.heatLabel || eventConfig.label,
      heatOrFlightLabel: loadedMeetPreset
        ? `${loadedMeetPreset.heatLabel} · Unofficial`
        : eventConfig.isRelay
          ? 'Relay Mode · Unofficial'
          : 'Fan Mode · Unofficial',
      scheduledTimeLabel: 'Hand-Timed',
      hasDelayApplied: false,
      sortMinutes: 0,
      catalogOrder: 0,
      athletes: runners.map((r) => ({
        entryId: r.id,
        name: formatFanRunnerDisplayName(r),
        laneOrHip: r.lane,
      })),
    }),
    [eventConfig, loadedMeetPreset, runners]
  );

  const totalRecordedRunners = useMemo(
    () => runners.filter((r) => (splitsByRunner[r.id] || []).length > 0).length,
    [runners, splitsByRunner]
  );

  const buildHeatSummaryText = (
    evLabel: string,
    heatRunners: Array<{ name: string; splitsSecs: number[]; splitLabels: string[] }>,
    meetTitleOverride?: string
  ) => {
    const titleSuffix = meetTitleOverride ? ` (${meetTitleOverride})` : '';
    const lines = [
      `MeetReady Unofficial Fan Splits — ${evLabel}${titleSuffix}`,
      ...heatRunners.map((r) => {
        const formatted = r.splitsSecs
          .map((s, i) => {
            const label = r.splitLabels[i] || `L${i + 1}`;
            const cumulative = formatTrackSplitTime(s);
            if (i === 0) return `${label} ${cumulative}`;
            const lapDelta = Math.max(0.01, s - r.splitsSecs[i - 1]);
            return `${label} ${cumulative} (${formatTrackSplitTime(lapDelta)} lap)`;
          })
          .join(' · ');
        return `${r.name}: ${formatted}`;
      }),
    ];
    return lines.join('\n');
  };

  const buildSplitCardPayload = (
    evLabel: string,
    heatRunners: Array<{ name: string; splitsSecs: number[]; splitLabels: string[] }>,
    meetTitleOverride?: string,
    heatLabelOverride?: string
  ): SharedWorkoutPayload => {
    const resolvedMeetTitle =
      meetTitleOverride ||
      loadedMeetPreset?.meetTitle ||
      linkedTeamHub?.brand?.name ||
      'MeetReady Stopwatch';

    const splitRows: SharedStopwatchSplitRow[] = [];
    if (heatRunners.length === 1 && heatRunners[0].splitsSecs.length > 1) {
      const solo = heatRunners[0];
      solo.splitsSecs.forEach((cumSecs, idx) => {
        const lapDelta =
          idx === 0 ? cumSecs : Math.max(0.01, cumSecs - solo.splitsSecs[idx - 1]);
        const splitLabel = solo.splitLabels[idx] || `Lap ${idx + 1}`;
        splitRows.push({
          label: `${solo.name} · ${splitLabel}`.slice(0, 40),
          lapTime: formatTrackSplitTime(lapDelta),
          paceOrPower: `Cum ${formatTrackSplitTime(cumSecs)}`,
          cumulativeTime: formatTrackSplitTime(cumSecs),
        });
      });
    } else {
      heatRunners.slice(0, 16).forEach((runner) => {
        const totalSecs = runner.splitsSecs[runner.splitsSecs.length - 1] ?? 0;
        const lapDeltas = runner.splitsSecs.map((s, idx) =>
          formatTrackSplitTime(idx === 0 ? s : Math.max(0.01, s - runner.splitsSecs[idx - 1]))
        );
        const detail =
          runner.splitsSecs.length > 1
            ? lapDeltas.join(' / ').slice(0, 28)
            : runner.splitLabels[0] || 'Finish';
        splitRows.push({
          label: runner.name.slice(0, 40),
          lapTime: formatTrackSplitTime(totalSecs),
          paceOrPower: detail,
          cumulativeTime: formatTrackSplitTime(totalSecs),
        });
      });
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    return {
      kind: 'STOPWATCH',
      version: 1,
      title: `${evLabel} · ${resolvedMeetTitle}`,
      sport: 'Running',
      date: todayIso,
      teamName: 'UNOFFICIAL · HAND-TIMED',
      authorLabel: heatLabelOverride || loadedMeetPreset?.heatLabel || 'Fan Stopwatch',
      description: `UNOFFICIAL · HAND-TIMED — ${evLabel}`,
      defaultUnit: 'mi',
      splits: splitRows,
    };
  };

  const handleDownloadSplitCard = async (
    cardKey: string,
    evLabel: string,
    heatRunners: Array<{ name: string; splitsSecs: number[]; splitLabels: string[] }>,
    meetTitleOverride?: string,
    heatLabelOverride?: string
  ) => {
    if (heatRunners.length === 0) return;
    setDownloadingCardKey(cardKey);
    try {
      const { downloadShareCardPng } = await import('../../utils/shareWorkoutEngine');
      const payload = buildSplitCardPayload(
        evLabel,
        heatRunners,
        meetTitleOverride,
        heatLabelOverride
      );
      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'https://meetready.app';
      const shareUrl = backMeetSlug
        ? `${origin}/meet/${encodeURIComponent(backMeetSlug)}`
        : `${origin}/?view=fan`;
      const downloaded = await downloadShareCardPng({
        payload,
        ftpWatts: 250,
        thresholdPaceSecsPerKm: 245,
        unit: 'mi',
        shareUrl,
      });
      if (downloaded) {
        setHasSharedOrSavedSplits(true);
        setSavedNotice('Downloaded 1080×1350 Split Card PNG ✓');
      } else {
        setSavedNotice('Unable to generate Split Card PNG in this browser.');
      }
    } catch {
      setSavedNotice('Unable to generate Split Card PNG right now.');
    } finally {
      setDownloadingCardKey(null);
    }
  };

  const handleCopySummary = async () => {
    const heatRunners = runners
      .filter((r) => (splitsByRunner[r.id] || []).length > 0)
      .map((r) => ({
        name: formatFanRunnerDisplayName(r),
        splitsSecs: splitsByRunner[r.id] || [],
        splitLabels: eventConfig.splitLabels,
      }));
    const text = buildHeatSummaryText(eventConfig.label, heatRunners, loadedMeetPreset?.meetTitle);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `MeetReady Unofficial Splits — ${eventConfig.label}`,
          text,
        });
        setCopiedSummary(true);
        setHasSharedOrSavedSplits(true);
        window.setTimeout(() => setCopiedSummary(false), 2000);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        // Fall through to clipboard copy when native share is unavailable
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setHasSharedOrSavedSplits(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveUnofficialToDevice = () => {
    const heatRunners = runners
      .filter((r) => (splitsByRunner[r.id] || []).length > 0)
      .map((r) => ({
        name: formatFanRunnerDisplayName(r),
        splitsSecs: splitsByRunner[r.id] || [],
        splitLabels: eventConfig.splitLabels,
      }));
    if (heatRunners.length === 0) return;
    const entry: FanSavedUnofficialHeat = {
      id: `fan-save-${Date.now()}`,
      savedAtIso: new Date().toISOString(),
      eventCode: eventConfig.eventCode,
      eventLabel: eventConfig.label,
      ...(loadedMeetPreset?.meetTitle ? { meetTitle: loadedMeetPreset.meetTitle } : {}),
      ...(loadedMeetPreset?.heatLabel ? { heatLabel: loadedMeetPreset.heatLabel } : {}),
      runners: heatRunners,
    };
    const next = [entry, ...savedHeats].slice(0, 25);
    setSavedHeats(next);
    saveFanHeatsToDevice(next);
    setHasSharedOrSavedSplits(true);
    setSavedNotice('Saved unofficial hand-timed splits privately on this device ✓');
  };

  const handleDeleteSavedHeat = (id: string) => {
    const next = savedHeats.filter((h) => h.id !== id);
    setSavedHeats(next);
    saveFanHeatsToDevice(next);
  };

  return (
    <div
      data-testid="fan-view-page"
      className="min-h-screen bg-[var(--ap-outer-bg)] text-ap-ink dark:text-ap-chalk flex flex-col"
    >
      {/* Clean Fan Header */}
      <header className="sticky top-0 z-30 liquid-glass-header border-b border-ap-frame/15 dark:border-white/15">
        <div className="max-w-[1040px] mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <AeroPulseLogo size="sm" mode="horizontal" teamBrand={null} />
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full ap-card-inset font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark">
              Public Fan View · No Login
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleDark && (
              <ActionTooltip tip={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}>
                <button
                  type="button"
                  onClick={onToggleDark}
                  aria-label="Toggle color theme"
                  className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg ap-card-inset inline-flex items-center justify-center cursor-pointer"
                >
                  {isDark ? (
                    <Sun className="w-4 h-4 ap-text-brand" weight="fill" />
                  ) : (
                    <Moon className="w-4 h-4 text-ap-ink" weight="fill" />
                  )}
                </button>
              </ActionTooltip>
            )}
            <button
              type="button"
              data-testid="fan-view-back-btn"
              onClick={() => {
                const fromHub =
                  typeof window !== 'undefined' &&
                  new URLSearchParams(window.location.search).get('from') === 'hub';
                if (fromHub && typeof window !== 'undefined') {
                  navigateSpaPath('/');
                  return;
                }
                const resolvedSlug = linkedTeamHub?.brand?.slug || teamSlug;
                if (resolvedSlug && typeof window !== 'undefined') {
                  navigateSpaPath(`/team/${encodeURIComponent(resolvedSlug)}`);
                  return;
                }
                onBackToSignIn();
              }}
              className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>
                {typeof window !== 'undefined' &&
                new URLSearchParams(window.location.search).get('from') === 'hub'
                  ? 'Back to Family Hub'
                  : teamSlug
                    ? `Back to ${linkedTeamHub?.brand?.shortName || 'Team Hub'}`
                    : 'Sign In / Team Hub'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1040px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4 flex-1">
        {/* Pre-loaded Heat Handoff Banner (from /meet/:slug) */}
        {loadedMeetPreset && (
          <section
            data-testid="fan-loaded-heat-banner"
            className="rounded-2xl bg-ap-chalk dark:bg-ap-carbon border border-ap-clay/35 dark:border-ap-volt/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-ap-clay/15 text-ap-clay dark:bg-ap-volt/15 dark:text-ap-volt font-mono text-2xs font-bold uppercase tracking-wider">
                  Heat Pre-Loaded
                </span>
                {loadedMeetPreset.schoolFilter && (
                  <span className="px-2 py-0.5 rounded-md ap-card-inset font-mono text-2xs font-semibold text-ap-ink dark:text-ap-chalk">
                    School: {loadedMeetPreset.schoolFilter}
                  </span>
                )}
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                Pre-loaded from {loadedMeetPreset.meetTitle} · {loadedMeetPreset.heatLabel}
              </div>
            </div>

            {backMeetSlug && (
              <a
                href={`/meet/${encodeURIComponent(backMeetSlug)}`}
                data-testid="fan-back-to-meet-btn"
                className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                <span>← Back to Meet</span>
              </a>
            )}
          </section>
        )}

        {!loadedMeetPreset && backMeetSlug && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-ap-chalk dark:bg-ap-carbon border border-ap-frame/20 dark:border-white/15 px-3.5 py-2 text-xs">
            <span className="font-semibold text-ap-muted dark:text-ap-muted-dark">
              Timing from Universal Meet Companion
            </span>
            <a
              href={`/meet/${encodeURIComponent(backMeetSlug)}`}
              data-testid="fan-back-to-meet-btn"
              className="ap-btn-secondary min-h-[44px] sm:!min-h-[34px] px-3 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <span>← Back to Meet</span>
            </a>
          </div>
        )}

        {/* Live Linked Team Banner (when launched via ?team=<slug>) */}
        {linkedTeamHub?.found && linkedTeamHub.brand && (() => {
          const nextTeamMeet = linkedTeamHub.upcomingMeets?.[0] || null;
          const safeLiveUrl =
            nextTeamMeet?.liveResultsUrl && /^https:\/\//i.test(nextTeamMeet.liveResultsUrl.trim())
              ? nextTeamMeet.liveResultsUrl.trim()
              : null;
          return (
            <section
              data-testid="fan-linked-team-banner"
              className="rounded-2xl liquid-glass border border-ap-cobalt/25 dark:border-ap-volt/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md ap-status-info font-mono text-2xs font-bold uppercase">
                    {linkedTeamHub.brand.shortName || linkedTeamHub.brand.name}
                  </span>
                  {typeof nextTeamMeet?.meetDelayMinutes === 'number' &&
                    nextTeamMeet.meetDelayMinutes > 0 && (
                      <span
                        data-testid="fan-team-meet-delay-badge"
                        className="px-2 py-0.5 rounded-md ap-status-caution font-mono text-2xs font-bold"
                      >
                        +{nextTeamMeet.meetDelayMinutes}m Meet Delay
                      </span>
                    )}
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                  {nextTeamMeet
                    ? `${nextTeamMeet.name} · ${nextTeamMeet.date}`
                    : linkedTeamHub.brand.name}
                </div>
                {nextTeamMeet?.locationName && (
                  <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>{nextTeamMeet.locationName}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {safeLiveUrl && (
                  <a
                    href={safeLiveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="fan-team-live-timing-link"
                    className="ap-btn-primary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <span>
                      {formatLiveTimingDisplayLabel(safeLiveUrl, nextTeamMeet?.liveResultsLabel)}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                )}
                <a
                  href={`/team/${encodeURIComponent(linkedTeamHub.brand.slug)}`}
                  className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <span>Team Hub</span>
                </a>
              </div>
            </section>
          );
        })()}

        {/* Clean Editorial Sub-Tabs + Privacy Notice */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ap-frame/15 dark:border-white/15 pb-0.5">
          <div role="tablist" aria-label="Fan View modes" className="flex items-center gap-5">
            <button
              type="button"
              role="tab"
              data-testid="fan-tab-stopwatch"
              aria-selected={fanTab === 'STOPWATCH'}
              onClick={() => setFanTab('STOPWATCH')}
              className={`min-h-[44px] sm:min-h-[40px] px-1 text-sm font-bold border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
                fanTab === 'STOPWATCH'
                  ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk'
                  : 'border-transparent text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <Timer className="w-4 h-4" />
              <span>Multi-Athlete Stopwatch</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="fan-tab-schedule"
              aria-selected={fanTab === 'SCHEDULE'}
              onClick={() => setFanTab('SCHEDULE')}
              className={`min-h-[44px] sm:min-h-[40px] px-1 text-sm font-bold border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
                fanTab === 'SCHEDULE'
                  ? 'border-[var(--ap-school-accent)] text-ap-ink dark:text-ap-chalk'
                  : 'border-transparent text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>Meet Schedule</span>
            </button>
          </div>

          <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
            Private to your device · Hand-timed splits stay unofficial &amp; shareable
          </span>
        </div>

        {fanTab === 'STOPWATCH' ? (
          <div className="space-y-4">
            {/* Event Selector & Custom Runner Setup */}
            <section className="rounded-2xl liquid-glass p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-2xs font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                    Select Event
                  </span>
                  <select
                    data-testid="fan-event-select"
                    value={selectedEventCode}
                    onChange={(e) => handleSelectEvent(e.target.value)}
                    className="min-h-[44px] sm:min-h-[38px] rounded-xl ap-card-inset px-3 text-sm font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
                  >
                    {STANDARD_TRACK_EVENT_CONFIGS.map((ev) => (
                      <option key={ev.eventCode} value={ev.eventCode}>
                        {ev.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Compact Docked Chute Tap Trigger — reachable without scrolling during a live finish */}
                  <button
                    type="button"
                    data-testid="fan-quick-chute-tap-btn"
                    onClick={handleTapChute}
                    className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    title="Quick-tap a runner crossing the finish line into the Finish Chute queue"
                  >
                    <Flag className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                    <span>Chute Tap ({chuteQueue.length})</span>
                  </button>

                  {totalRecordedRunners > 0 && (
                    <>
                      <ActionTooltip tip="Save these unofficial hand-timed splits privately on this device (visible only to you, even alongside official FAT times).">
                        <button
                          type="button"
                          data-testid="fan-save-unofficial-btn"
                          onClick={handleSaveUnofficialToDevice}
                          className="ap-btn-primary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Save Unofficial Splits (My Device)</span>
                        </button>
                      </ActionTooltip>
                      <ActionTooltip tip="Copy or share all recorded times and lap-by-lap splits from this heat via text message.">
                        <button
                          type="button"
                          data-testid="fan-copy-results-btn"
                          onClick={() => void handleCopySummary()}
                          className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedSummary ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copied / Shared!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy / Share Splits</span>
                            </>
                          )}
                        </button>
                      </ActionTooltip>
                      <ActionTooltip tip="Download a clean 1080×1350 MeetReady Split Card PNG for texting or social sharing.">
                        <button
                          type="button"
                          data-testid="fan-download-split-card-btn"
                          disabled={downloadingCardKey === 'live'}
                          onClick={() => {
                            const heatRunners = runners
                              .filter((r) => (splitsByRunner[r.id] || []).length > 0)
                              .map((r) => ({
                                name: formatFanRunnerDisplayName(r),
                                splitsSecs: splitsByRunner[r.id] || [],
                                splitLabels: eventConfig.splitLabels,
                              }));
                            void handleDownloadSplitCard(
                              'live',
                              eventConfig.label,
                              heatRunners,
                              loadedMeetPreset?.meetTitle,
                              loadedMeetPreset?.heatLabel
                            );
                          }}
                          className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            {downloadingCardKey === 'live' ? 'Rendering…' : 'Split Card PNG'}
                          </span>
                        </button>
                      </ActionTooltip>
                    </>
                  )}
                </div>
              </div>

              {savedNotice && (
                <div
                  role="status"
                  data-testid="fan-save-unofficial-notice"
                  className="rounded-xl ap-status-prime px-3 py-1.5 text-2xs font-semibold"
                >
                  {savedNotice}
                </div>
              )}
            </section>

            {/* Bespoke Oval + Radial Chronometer + Finish Tape + Lane Tap Strips (Primary Above-the-Fold Instrument) */}
            <MeetDayTrackInstrument
              item={queueItem}
              schoolMonogram={linkedTeamHub?.brand?.shortName?.slice(0, 4) || 'FAN'}
              running={running}
              elapsedMs={elapsedMs}
              splitsByRunner={splitsByRunner}
              totalRecordedRunners={totalRecordedRunners}
              isSavingHeat={false}
              onToggleGun={handleToggleGun}
              onReset={handleReset}
              onTapRunnerSplit={handleTapRunnerSplit}
              onUndoRunnerSplit={handleUndoRunnerSplit}
            />

            {/* Quick Add / Rename Athletes in Heat (Positioned Below Start Gun for Mobile Above-the-Fold Timing) */}
            <section
              aria-label="Heat runners"
              className="rounded-2xl liquid-glass p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                  Runners in This Heat ({runners.length}/{FAN_MAX_RUNNERS})
                </span>
                <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                  Tap names to rename or add lanes
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {runners.map((r, idx) => (
                  <div
                    key={r.id}
                    data-testid={`fan-runner-chip-${idx}`}
                    className="inline-flex items-center gap-1 rounded-lg ap-card-inset px-2 py-1 text-xs"
                  >
                    <span className="font-mono text-2xs font-bold ap-text-brand">{r.lane}</span>
                    <input
                      type="text"
                      aria-label={`Rename runner ${idx + 1}`}
                      value={r.name}
                      onChange={(e) =>
                        setRunners((prev) =>
                          prev.map((item) =>
                            item.id === r.id ? { ...item, name: e.target.value } : item
                          )
                        )
                      }
                      className="w-24 min-h-[44px] sm:min-h-0 bg-transparent text-xs font-semibold text-ap-ink dark:text-ap-chalk focus:outline-none"
                    />
                    {r.schoolName && (
                      <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark px-1 rounded bg-white/70 dark:bg-ap-obsidian/70">
                        {r.schoolName}
                      </span>
                    )}
                    {runners.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${r.name}`}
                        onClick={() => handleRemoveRunner(r.id)}
                        className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-ap-muted hover:text-rose-600 cursor-pointer p-0.5"
                      >
                        <Trash className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}

                {runners.length < FAN_MAX_RUNNERS && (
                  <form onSubmit={handleAddRunner} className="inline-flex items-center gap-1.5">
                    <input
                      type="text"
                      data-testid="fan-add-runner-input"
                      value={newRunnerName}
                      onChange={(e) => setNewRunnerName(e.target.value)}
                      placeholder="Add athlete name…"
                      className="min-h-[44px] sm:min-h-[36px] w-36 rounded-lg border border-stone-300 dark:border-ap-edge bg-white dark:bg-ap-turf px-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      data-testid="fan-add-runner-btn"
                      className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-2.5 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </form>
                )}
              </div>
            </section>

            {/* Finish Chute Capture Panel (mirrors Coach Stopwatch Chute + clear explanation) */}
            <section
              data-testid="fan-chute-panel"
              className="rounded-2xl liquid-glass p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                    <Flag className="w-4 h-4 ap-text-brand" />
                    <span>Finish Chute Mode</span>
                  </div>
                  <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                    How to use Chute: during a crowded finish, tap <strong>Record Chute Finish</strong> each time any runner crosses the line to capture exact times in order, then assign each runner below once the race settles.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="fan-chute-tap-btn"
                  onClick={handleTapChute}
                  className="ap-btn-primary min-h-[44px] sm:!min-h-[40px] px-4 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Record Chute Finish ({chuteQueue.length})</span>
                </button>
              </div>

              {chuteQueue.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2 border-t border-ap-frame/10 dark:border-white/10">
                  {chuteQueue.map((entry) => (
                    <div
                      key={entry.id}
                      data-testid={`fan-chute-entry-${entry.place}`}
                      className="rounded-xl ap-card-inset p-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-mono text-2xs font-bold ap-text-brand mr-1.5">
                          #{entry.place}
                        </span>
                        <span className="font-mono tabular-nums font-extrabold text-ap-ink dark:text-ap-chalk">
                          {formatTrackSplitTime(entry.timeSecs)}
                        </span>
                      </div>
                      <select
                        aria-label={`Assign chute place #${entry.place}`}
                        value={entry.assignedRunnerId || ''}
                        onChange={(e) => {
                          handleAssignChuteToRunner(entry.id, e.target.value);
                        }}
                        className="min-h-[44px] sm:!min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge bg-white dark:bg-ap-carbon px-2 text-2xs font-semibold"
                      >
                        <option value="">Assign runner…</option>
                        {runners.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Saved Unofficial Hand-Timed Splits (Private to This Device Only) */}
            {savedHeats.length > 0 && (
              <section
                data-testid="fan-saved-unofficial-list"
                className="rounded-2xl liquid-glass p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                      Your Saved Unofficial Splits (This Device Only)
                    </h2>
                    <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                      Visible only in your browser — keep your hand-timed splits to text runners even when official FAT finish times post without lap splits.
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {savedHeats.map((heat) => (
                    <div
                      key={heat.id}
                      className="rounded-xl ap-card-inset p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                            {heat.eventLabel}
                          </span>
                          <span className="px-1.5 py-0.5 rounded font-mono text-2xs font-bold ap-status-info">
                            Unofficial · Private
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setHasSharedOrSavedSplits(true);
                              void navigator.clipboard?.writeText(
                                buildHeatSummaryText(heat.eventLabel, heat.runners, heat.meetTitle)
                              );
                            }}
                            className="min-h-[44px] sm:!min-h-[36px] px-2 text-2xs font-bold ap-text-brand hover:underline cursor-pointer"
                          >
                            Copy
                          </button>
                          <button
                            type="button"
                            data-testid={`fan-saved-split-card-btn-${heat.id}`}
                            disabled={downloadingCardKey === heat.id}
                            onClick={() =>
                              void handleDownloadSplitCard(
                                heat.id,
                                heat.eventLabel,
                                heat.runners,
                                heat.meetTitle,
                                heat.heatLabel
                              )
                            }
                            className="min-h-[44px] sm:!min-h-[36px] px-2 text-2xs font-bold ap-text-brand hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            <Download className="w-3 h-3 shrink-0" />
                            <span>
                              {downloadingCardKey === heat.id ? 'Rendering…' : 'Split Card PNG'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSavedHeat(heat.id)}
                            className="min-h-[44px] sm:!min-h-[36px] px-2 text-2xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      <div className="space-y-0.5 font-mono tabular-nums text-2xs text-ap-muted dark:text-ap-muted-dark">
                        {heat.runners.map((r, i) => (
                          <div key={`${heat.id}-${i}`}>
                            <strong className="text-ap-ink dark:text-ap-chalk">{r.name}:</strong>{' '}
                            {r.splitsSecs
                              .map((s, si) => {
                                const label = r.splitLabels[si] || `L${si + 1}`;
                                if (si === 0) return `${label} ${formatTrackSplitTime(s)}`;
                                const delta = Math.max(0.01, s - r.splitsSecs[si - 1]);
                                return `${label} ${formatTrackSplitTime(s)} (${formatTrackSplitTime(delta)} lap)`;
                              })
                              .join(' · ')}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Calm Visiting-Coach Conversion Card (Hidden when launched from signed-in Family Hub) */}
            {!(
              typeof window !== 'undefined' &&
              new URLSearchParams(window.location.search).get('from') === 'hub'
            ) &&
              (savedHeats.length > 0 ||
                hasSharedOrSavedSplits ||
                Boolean(loadedMeetPreset?.schoolFilter)) && (
              <section
                data-testid="fan-visiting-coach-cta"
                className="rounded-2xl bg-ap-chalk dark:bg-ap-carbon border border-ap-frame/25 dark:border-white/20 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <p className="text-xs sm:text-sm font-semibold text-ap-ink dark:text-ap-chalk leading-relaxed min-w-0 flex-1">
                  Coaching{' '}
                  <strong className="font-extrabold">
                    {loadedMeetPreset?.schoolFilter || 'a Track & XC team'}
                  </strong>
                  ? Turn Saturday splits into Monday&apos;s pace pods, clipboards &amp; SafeSport
                  parent hubs — <span className="font-mono font-bold">$0</span> Founding Season
                  Pilot →
                </p>
                <button
                  type="button"
                  data-testid="fan-visiting-coach-cta-btn"
                  onClick={onBackToSignIn}
                  className="ap-btn-primary min-h-[44px] sm:!min-h-[38px] px-4 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <span>Start Free Pilot →</span>
                </button>
              </section>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Real Team Upcoming Meets (when launched via ?team=<slug>) */}
            {linkedTeamHub?.found && linkedTeamHub.brand && (
              <section
                data-testid="fan-team-upcoming-meets"
                className="rounded-2xl liquid-glass overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-ap-frame/15 dark:border-white/15 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 ap-text-brand shrink-0" />
                    <div>
                      <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                        {linkedTeamHub.brand.name} · Upcoming Meets
                      </h2>
                      <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                        Live meet schedule, delay alerts, and official timing links from the team hub.
                      </p>
                    </div>
                  </div>
                </div>
                {(linkedTeamHub.upcomingMeets || []).length === 0 ? (
                  <p className="px-4 py-3 text-xs text-ap-muted dark:text-ap-muted-dark">
                    No upcoming meets published on this team hub yet.
                  </p>
                ) : (
                  <div className="divide-y divide-ap-frame/10 dark:divide-white/10">
                    {linkedTeamHub.upcomingMeets.map((meet) => {
                      const liveUrl =
                        meet.liveResultsUrl && /^https:\/\//i.test(meet.liveResultsUrl.trim())
                          ? meet.liveResultsUrl.trim()
                          : null;
                      return (
                        <div
                          key={meet.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                                {meet.name}
                              </span>
                              {typeof meet.meetDelayMinutes === 'number' &&
                                meet.meetDelayMinutes > 0 && (
                                  <span className="px-1.5 py-0.5 rounded ap-status-caution font-mono text-2xs font-bold">
                                    +{meet.meetDelayMinutes}m Delay
                                  </span>
                                )}
                            </div>
                            <div className="text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                              {meet.date}
                              {meet.locationName ? ` · ${meet.locationName}` : ''}
                            </div>
                          </div>
                          {liveUrl && (
                            <a
                              href={liveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ap-btn-primary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                            >
                              <span>
                                {formatLiveTimingDisplayLabel(liveUrl, meet.liveResultsLabel)}
                              </span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            <section
              data-testid="fan-meet-schedule"
              className="rounded-2xl liquid-glass overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-ap-frame/15 dark:border-white/15 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                    Standard Track Order of Events — Tap to Load Splits
                  </h2>
                  <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                    Tap any event to load its exact lap split preset into the multi-athlete stopwatch.
                  </p>
                </div>
              </div>
              <div className="divide-y divide-ap-frame/10 dark:divide-white/10">
                {STANDARD_ORDER_OF_EVENTS.map((row, idx) => (
                  <div
                    key={row.eventCode}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums text-2xs font-bold text-ap-muted dark:text-ap-muted-dark w-6">
                        #{idx + 1}
                      </span>
                      <div>
                        <div className="font-extrabold text-ap-ink dark:text-ap-chalk">
                          {row.label}
                        </div>
                        <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                          {getRaceEventSplitConfig(row.eventCode).splitLabels.join(' · ')}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectEvent(row.eventCode);
                        setFanTab('STOPWATCH');
                      }}
                      className="ap-btn-primary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold cursor-pointer"
                    >
                      Time Event →
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
