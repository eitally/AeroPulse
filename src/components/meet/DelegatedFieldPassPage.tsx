import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowCounterClockwise,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Flag,
  Lock,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trophy,
  Users,
  WifiOff,
  X,
} from '../icons/PhosphorIcons';
import { AeroPulseLogo } from '../AeroPulseLogo';
import type {
  FieldOfficialAthleteMarks,
  FieldOfficialAttemptRecord,
  PublicFieldOfficialPassPayload,
} from '../../types';
import { sanitizeFieldPassCode } from '../../utils/publicMeetRoute';
import {
  generateFieldLynxLffExport,
  rankFieldOfficialMarks,
} from '../../physiology/lynxAndMeetScoringEngine';

export interface DelegatedFieldPassPageProps {
  passCode: string;
  isDark: boolean;
  onToggleDark: () => void;
  onBackToMeet: (meetSlug?: string) => void;
  onExit: () => void;
}

interface FieldPassOutboxEnvelope {
  version: 1;
  passCode: string;
  pass: PublicFieldOfficialPassPayload;
  dirty: boolean;
  savedAtIso: string;
  lastSyncedAtIso?: string;
}

const MAX_HORIZONTAL_ATTEMPTS = 6;
const BAR_MATCH_TOLERANCE_M = 0.0025;

function getOutboxStorageKey(passCode: string): string {
  return `meetready_field_pass_outbox_v1_${passCode}`;
}

function readLocalOutbox(passCode: string): FieldPassOutboxEnvelope | null {
  if (typeof window === 'undefined' || !passCode) return null;
  try {
    const raw = window.localStorage.getItem(getOutboxStorageKey(passCode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FieldPassOutboxEnvelope> &
      Partial<PublicFieldOfficialPassPayload>;
    if (parsed && typeof parsed === 'object') {
      if (parsed.pass && Array.isArray(parsed.pass.athletes)) {
        return {
          version: 1,
          passCode: parsed.passCode || passCode,
          pass: parsed.pass,
          dirty: Boolean(parsed.dirty),
          savedAtIso: parsed.savedAtIso || new Date().toISOString(),
          lastSyncedAtIso: parsed.lastSyncedAtIso,
        };
      }
      if (Array.isArray(parsed.athletes) && typeof parsed.passCode === 'string') {
        return {
          version: 1,
          passCode: parsed.passCode,
          pass: parsed as PublicFieldOfficialPassPayload,
          dirty: true,
          savedAtIso: parsed.updatedAt || new Date().toISOString(),
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function writeLocalOutbox(passCode: string, envelope: FieldPassOutboxEnvelope): void {
  if (typeof window === 'undefined' || !passCode) return;
  try {
    window.localStorage.setItem(getOutboxStorageKey(passCode), JSON.stringify(envelope));
  } catch {
    // ignore storage quota errors
  }
}

interface ParsedFieldMark {
  meters: number;
  enteredImperial: boolean;
  displayMark: string;
}

function formatImperialMark(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  const totalInches = meters / 0.0254;
  let feet = Math.floor(totalInches / 12);
  let inches = Math.round((totalInches - feet * 12) * 4) / 4;
  if (inches >= 12) {
    feet += 1;
    inches = 0;
  }
  const inchStr = Number.isInteger(inches)
    ? String(inches)
    : inches.toFixed(2).replace(/0$/, '');
  return `${feet}' ${inchStr}"`;
}

function formatMetricMark(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  return `${meters.toFixed(2)}m`;
}

function formatBarHeightLabel(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  return `${meters.toFixed(2)}m (${formatImperialMark(meters)})`;
}

/**
 * Parses flexible field mark strings in metric (`6.52`, `6.52m`) or imperial
 * (`21-04.5`, `21' 4.5"`, `6-02`, `14'6"`, `52ft 3.25in`) into meters.
 */
function parseFlexibleFieldMark(raw: string): ParsedFieldMark | null {
  const s = String(raw || '').trim();
  if (!s) return null;

  // Imperial feet + inches with optional fraction (e.g. "21-04.5", "21' 4.5\"", "6' 2 1/2\"")
  const ftInFraction = s.match(
    /^(\d{1,3})\s*(?:'|ft|-)\s*(\d{1,2})\s+(\d)\/(\d)\s*(?:"|in)?$/i
  );
  if (ftInFraction) {
    const feet = Number(ftInFraction[1]);
    const wholeInches = Number(ftInFraction[2]);
    const num = Number(ftInFraction[3]);
    const den = Number(ftInFraction[4]);
    if (!Number.isFinite(feet) || !Number.isFinite(wholeInches) || !den || wholeInches >= 12) {
      return null;
    }
    const inches = wholeInches + num / den;
    if (inches >= 12) return null;
    const meters = Number(((feet * 12 + inches) * 0.0254).toFixed(4));
    if (meters < 0.3 || meters > 110) return null;
    return {
      meters,
      enteredImperial: true,
      displayMark: formatImperialMark(meters),
    };
  }

  const ftIn = s.match(/^(\d{1,3})\s*(?:'|ft|-)\s*(\d{1,2}(?:\.\d{1,2})?)\s*(?:"|in)?$/i);
  if (ftIn) {
    const feet = Number(ftIn[1]);
    const inches = Number(ftIn[2]);
    if (!Number.isFinite(feet) || !Number.isFinite(inches) || inches >= 12) return null;
    const meters = Number(((feet * 12 + inches) * 0.0254).toFixed(4));
    if (meters < 0.3 || meters > 110) return null;
    return {
      meters,
      enteredImperial: true,
      displayMark: formatImperialMark(meters),
    };
  }

  const ftOnly = s.match(/^(\d{1,3}(?:\.\d{1,2})?)\s*(?:'|ft)$/i);
  if (ftOnly) {
    const meters = Number((Number(ftOnly[1]) * 0.3048).toFixed(4));
    if (meters < 0.3 || meters > 110) return null;
    return {
      meters,
      enteredImperial: true,
      displayMark: formatImperialMark(meters),
    };
  }

  const metric = s.match(/^(\d{1,3}(?:\.\d{1,3})?)\s*m?$/i);
  if (metric) {
    const meters = Number(Number(metric[1]).toFixed(3));
    if (!Number.isFinite(meters) || meters < 0.3 || meters > 110) return null;
    return {
      meters,
      enteredImperial: false,
      displayMark: `${meters.toFixed(2)}m`,
    };
  }

  return null;
}

function parseOptionalWindMps(raw: string): number | undefined {
  const s = String(raw || '').trim().replace(/m\/s$/i, '').trim();
  if (!s) return undefined;
  const val = Number(s);
  if (!Number.isFinite(val) || val < -20 || val > 20) return undefined;
  return Number(val.toFixed(1));
}

function formatWindMps(windMps?: number): string | null {
  if (typeof windMps !== 'number' || !Number.isFinite(windMps)) return null;
  const sign = windMps > 0 ? '+' : '';
  return `${sign}${windMps.toFixed(1)} m/s`;
}

function isWindEvent(eventCode: string, eventLabel: string): boolean {
  return (
    /^(LJ|TJ|LONG|TRIPLE)/i.test(eventCode.trim()) ||
    /long\s*jump|triple\s*jump/i.test(eventLabel)
  );
}

function isPoleVaultEvent(eventCode: string, eventLabel: string): boolean {
  return /^PV\b/i.test(eventCode.trim()) || /pole\s*vault/i.test(eventLabel);
}

interface VerticalAthleteRuleState {
  consecutiveMisses: number;
  isEliminated: boolean;
  hasClearedCurrentBar: boolean;
  currentBarAttempts: FieldOfficialAttemptRecord[];
  currentBarSequence: string;
}

/**
 * Enforces NFHS/NCAA vertical jump rules:
 * - 3 consecutive misses (even across heights; PASS does not reset consecutive misses) => Eliminated.
 * - Cannot record duplicate CLEAR (or further attempts) at a height already cleared.
 */
function evaluateVerticalRules(
  attempts: FieldOfficialAttemptRecord[],
  currentBarMeters: number
): VerticalAthleteRuleState {
  let consecutiveMisses = 0;
  let isEliminated = false;

  for (const att of attempts) {
    if (att.outcome === 'CLEAR') {
      consecutiveMisses = 0;
    } else if (att.outcome === 'MISS') {
      consecutiveMisses += 1;
      if (consecutiveMisses >= 3) {
        isEliminated = true;
      }
    }
    // PASS keeps consecutiveMisses unchanged per NFHS/NCAA rules
  }

  const currentBarAttempts = attempts.filter(
    (a) =>
      typeof a.barHeightMeters === 'number' &&
      Math.abs(a.barHeightMeters - currentBarMeters) <= BAR_MATCH_TOLERANCE_M
  );
  const hasClearedCurrentBar = currentBarAttempts.some((a) => a.outcome === 'CLEAR');
  const currentBarSequence = currentBarAttempts
    .map((a) => (a.outcome === 'CLEAR' ? 'O' : a.outcome === 'MISS' ? 'X' : 'P'))
    .join('');

  return {
    consecutiveMisses,
    isEliminated,
    hasClearedCurrentBar,
    currentBarAttempts,
    currentBarSequence,
  };
}

function buildDefaultBarProgression(pass: PublicFieldOfficialPassPayload): number[] {
  const existing = (pass.barProgressionMeters || [])
    .filter((h) => typeof h === 'number' && Number.isFinite(h) && h > 0.3)
    .map((h) => Number(h.toFixed(4)));
  const fromAttempts = pass.athletes.flatMap((a) =>
    a.attempts
      .map((att) => att.barHeightMeters)
      .filter((h): h is number => typeof h === 'number' && Number.isFinite(h) && h > 0.3)
      .map((h) => Number(h.toFixed(4)))
  );
  const combined = [...existing, ...fromAttempts].sort((a, b) => a - b);
  const deduped: number[] = [];
  for (const h of combined) {
    if (deduped.length === 0 || Math.abs(h - deduped[deduped.length - 1]) > BAR_MATCH_TOLERANCE_M) {
      deduped.push(h);
    }
  }
  if (deduped.length > 0) return deduped;
  if (isPoleVaultEvent(pass.eventCode, pass.eventLabel)) {
    return [3.05, 3.2, 3.35, 3.5, 3.66];
  }
  return [1.52, 1.57, 1.63, 1.68, 1.73];
}

function applyLiveStandings(
  pass: PublicFieldOfficialPassPayload
): PublicFieldOfficialPassPayload {
  const ranked = rankFieldOfficialMarks(pass.athletes, pass.isVertical);
  // Restore official competition order for the pit clipboard while preserving computed place/best/eliminated
  const normalizedAthletes = ranked
    .map((a) => {
      if (!pass.isVertical) return a;
      const vState = evaluateVerticalRules(a.attempts, 0);
      return {
        ...a,
        eliminated: Boolean(a.eliminated || vState.isEliminated),
      };
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  return {
    ...pass,
    athletes: normalizedAthletes,
  };
}

function mergeLocalOutboxIntoRemote(
  remotePass: PublicFieldOfficialPassPayload,
  localOutbox: FieldPassOutboxEnvelope | null
): PublicFieldOfficialPassPayload {
  if (!localOutbox || !localOutbox.dirty) {
    return applyLiveStandings(remotePass);
  }
  const localById = new Map(
    localOutbox.pass.athletes.map((a) => [a.participantId, a] as const)
  );
  const mergedAthletes: FieldOfficialAthleteMarks[] = remotePass.athletes.map((remoteAth) => {
    const localAth = localById.get(remoteAth.participantId);
    if (!localAth) return remoteAth;
    return {
      ...remoteAth,
      attempts: localAth.attempts,
      checkedOutForTrack: localAth.checkedOutForTrack,
      checkedOutAtIso: localAth.checkedOutAtIso,
      eliminated: localAth.eliminated,
    };
  });

  const mergedBars = Array.from(
    new Set([
      ...(remotePass.barProgressionMeters || []),
      ...(localOutbox.pass.barProgressionMeters || []),
    ])
  ).sort((a, b) => a - b);

  return applyLiveStandings({
    ...remotePass,
    ...(mergedBars.length > 0 ? { barProgressionMeters: mergedBars } : {}),
    athletes: mergedAthletes,
    updatedAt: localOutbox.savedAtIso || remotePass.updatedAt,
  });
}

function extractPassFromApiPayload(data: unknown): PublicFieldOfficialPassPayload | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const candidate =
    obj.pass && typeof obj.pass === 'object'
      ? (obj.pass as Partial<PublicFieldOfficialPassPayload>)
      : obj.fieldPass && typeof obj.fieldPass === 'object'
        ? (obj.fieldPass as Partial<PublicFieldOfficialPassPayload>)
        : (obj as Partial<PublicFieldOfficialPassPayload>);
  if (
    candidate &&
    typeof candidate.passCode === 'string' &&
    Array.isArray(candidate.athletes)
  ) {
    return candidate as PublicFieldOfficialPassPayload;
  }
  return null;
}

export const DelegatedFieldPassPage: React.FC<DelegatedFieldPassPageProps> = ({
  passCode,
  isDark,
  onToggleDark,
  onBackToMeet,
  onExit,
}) => {
  const cleanPassCode = useMemo(
    () => sanitizeFieldPassCode(passCode) || passCode.trim().toUpperCase(),
    [passCode]
  );

  const [pass, setPass] = useState<PublicFieldOfficialPassPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [requiresPin, setRequiresPin] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [verifiedPin, setVerifiedPin] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSubmitting, setPinSubmitting] = useState<boolean>(false);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncedAtIso, setLastSyncedAtIso] = useState<string | undefined>(undefined);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeAthleteId, setActiveAthleteId] = useState<string>('');
  const [markInput, setMarkInput] = useState<string>('');
  const [windInput, setWindInput] = useState<string>('');
  const [entryError, setEntryError] = useState<string | null>(null);

  const [currentBarMeters, setCurrentBarMeters] = useState<number>(1.52);
  const [customBarInput, setCustomBarInput] = useState<string>('');
  const [schoolFilter, setSchoolFilter] = useState<string>('ALL');
  const [hideCheckedOut, setHideCheckedOut] = useState<boolean>(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [meetSafetyAlert, setMeetSafetyAlert] = useState<{
    type: 'LIGHTNING' | 'HEAT_ABORT';
    headline: string;
    detail: string;
  } | null>(null);

  const pinStorageKey = `meetready_field_pin_${cleanPassCode}`;
  const mutationSeqRef = useRef<number>(0);
  const passRef = useRef<PublicFieldOfficialPassPayload | null>(null);
  const pinRef = useRef<string>('');
  const autoFlushTimerRef = useRef<number | null>(null);

  useEffect(() => {
    passRef.current = pass;
  }, [pass]);

  useEffect(() => {
    pinRef.current = verifiedPin;
  }, [verifiedPin]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  // Sync official flight to server
  const syncOfficialFlight = useCallback(
    async (overridePass?: PublicFieldOfficialPassPayload, overridePin?: string) => {
      const targetPass = overridePass || passRef.current;
      if (!targetPass || !cleanPassCode) return false;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncError('Offline — marks are safely queued on this device.');
        return false;
      }

      const seqAtStart = mutationSeqRef.current;
      const pinToSend = overridePin !== undefined ? overridePin : pinRef.current;
      setIsSyncing(true);
      setSyncError(null);

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (pinToSend) {
          headers['X-Field-Pass-Pin'] = pinToSend;
          headers['X-MeetReady-Field-Pin'] = pinToSend;
        }

        const res = await fetch(
          `/api/meets/public/field-pass/${encodeURIComponent(cleanPassCode)}/marks`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              athletes: targetPass.athletes,
              ...(pinToSend ? { pin: pinToSend } : {}),
              ...(targetPass.barProgressionMeters
                ? { barProgressionMeters: targetPass.barProgressionMeters }
                : {}),
            }),
          }
        );

        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (data?.requiresPin === true || res.status === 401 || res.status === 403) {
          setRequiresPin(true);
          setVerifiedPin('');
          pinRef.current = '';
          try {
            sessionStorage.removeItem(pinStorageKey);
          } catch {
            // ignore storage errors
          }
          setPinError(
            typeof data?.error === 'string'
              ? data.error
              : '4-digit official PIN required to sync marks.'
          );
          setIsSyncing(false);
          return false;
        }

        if (!res.ok) {
          setSyncError(
            typeof data?.error === 'string'
              ? data.error
              : 'Unable to sync marks right now. Saved locally.'
          );
          setIsSyncing(false);
          return false;
        }

        const syncedAt = new Date().toISOString();
        const serverPass = extractPassFromApiPayload(data);
        const stillClean = mutationSeqRef.current === seqAtStart;

        if (stillClean) {
          const finalPass = serverPass ? applyLiveStandings(serverPass) : targetPass;
          setPass(finalPass);
          setHasUnsyncedChanges(false);
          setLastSyncedAtIso(syncedAt);
          writeLocalOutbox(cleanPassCode, {
            version: 1,
            passCode: cleanPassCode,
            pass: finalPass,
            dirty: false,
            savedAtIso: syncedAt,
            lastSyncedAtIso: syncedAt,
          });
        } else {
          // Another tap happened mid-flight; keep dirty so next flush sends it
          setLastSyncedAtIso(syncedAt);
        }

        setIsSyncing(false);
        return true;
      } catch {
        setSyncError('Network unreachable — marks remain queued locally.');
        setIsSyncing(false);
        return false;
      }
    },
    [cleanPassCode]
  );

  // Track online/offline connectivity and auto-flush when coming back online
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOnline(true);
      const local = readLocalOutbox(cleanPassCode);
      if (local?.dirty && passRef.current) {
        void syncOfficialFlight(passRef.current, pinRef.current).then((ok) => {
          if (ok) showToast('Back online — queued field marks synced.');
        });
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [cleanPassCode, syncOfficialFlight, showToast]);

  // Fetch pass from API (and hydrate/merge any queued offline outbox)
  const loadFieldPass = useCallback(
    async (pinAttempt?: string) => {
      const localOutbox = readLocalOutbox(cleanPassCode);
      if (localOutbox && !pinAttempt) {
        const hydrated = applyLiveStandings(localOutbox.pass);
        setPass(hydrated);
        setHasUnsyncedChanges(localOutbox.dirty);
        setLastSyncedAtIso(localOutbox.lastSyncedAtIso);
        if (hydrated.isVertical) {
          const bars = buildDefaultBarProgression(hydrated);
          setCurrentBarMeters(bars[0]);
        }
        if (hydrated.athletes.length > 0) {
          setActiveAthleteId((prev) => prev || hydrated.athletes[0].participantId);
        }
      }

      if (pinAttempt) {
        setPinSubmitting(true);
        setPinError(null);
      } else {
        setLoading(true);
        setLoadError(null);
      }

      try {
        const headers: Record<string, string> = {};
        if (pinAttempt) {
          headers['X-Field-Pass-Pin'] = pinAttempt;
          headers['X-MeetReady-Field-Pin'] = pinAttempt;
        }
        const res = await fetch(
          `/api/meets/public/field-pass/${encodeURIComponent(cleanPassCode)}`,
          { headers }
        );
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

        if (data?.requiresPin === true || res.status === 401 || res.status === 403) {
          setRequiresPin(true);
          if (pinAttempt) {
            try {
              sessionStorage.removeItem(pinStorageKey);
            } catch {
              // ignore storage errors
            }
            setPinError(
              typeof data?.error === 'string'
                ? data.error
                : 'Invalid 4-digit PIN. Please check with the Meet Director.'
            );
          }
          setLoading(false);
          setPinSubmitting(false);
          return;
        }

        if (!res.ok) {
          if (!localOutbox) {
            setLoadError(
              typeof data?.error === 'string'
                ? data.error
                : `Field pass "${cleanPassCode}" was not found or has expired.`
            );
          }
          setLoading(false);
          setPinSubmitting(false);
          return;
        }

        const remotePass = extractPassFromApiPayload(data);
        if (!remotePass) {
          if (!localOutbox) {
            setLoadError('Unexpected field pass response format.');
          }
          setLoading(false);
          setPinSubmitting(false);
          return;
        }

        setRequiresPin(false);
        setPinError(null);
        if (pinAttempt) {
          setVerifiedPin(pinAttempt);
          pinRef.current = pinAttempt;
          try {
            sessionStorage.setItem(pinStorageKey, pinAttempt);
          } catch {
            // ignore storage errors
          }
        }

        const merged = mergeLocalOutboxIntoRemote(remotePass, localOutbox);
        const bars = merged.isVertical ? buildDefaultBarProgression(merged) : undefined;
        const readyPass: PublicFieldOfficialPassPayload = bars
          ? { ...merged, barProgressionMeters: bars }
          : merged;

        setPass(readyPass);
        if (bars && bars.length > 0) {
          setCurrentBarMeters((prev) =>
            bars.some((b) => Math.abs(b - prev) <= BAR_MATCH_TOLERANCE_M) ? prev : bars[0]
          );
        }
        if (readyPass.athletes.length > 0) {
          setActiveAthleteId((prev) =>
            readyPass.athletes.some((a) => a.participantId === prev)
              ? prev
              : readyPass.athletes[0].participantId
          );
        }

        const isDirty = Boolean(localOutbox?.dirty);
        setHasUnsyncedChanges(isDirty);
        writeLocalOutbox(cleanPassCode, {
          version: 1,
          passCode: cleanPassCode,
          pass: readyPass,
          dirty: isDirty,
          savedAtIso: new Date().toISOString(),
          lastSyncedAtIso: localOutbox?.lastSyncedAtIso,
        });

        setLoading(false);
        setPinSubmitting(false);

        if (isDirty && (typeof navigator === 'undefined' || navigator.onLine)) {
          void syncOfficialFlight(readyPass, pinAttempt || pinRef.current).then((ok) => {
            if (ok) showToast('Synced previously queued offline marks.');
          });
        }
      } catch {
        if (!localOutbox) {
          setLoadError(
            'Unable to reach MeetReady right now. Check your connection and try again.'
          );
        } else {
          setSyncError('Working offline from cached field flight.');
        }
        setLoading(false);
        setPinSubmitting(false);
      }
    },
    [cleanPassCode, pinStorageKey, syncOfficialFlight, showToast]
  );

  useEffect(() => {
    let savedPin: string | undefined;
    try {
      const raw = sessionStorage.getItem(pinStorageKey);
      if (raw && raw.trim().length >= 4) savedPin = raw.trim();
    } catch {
      // ignore storage errors
    }
    void loadFieldPass(savedPin);
    return () => {
      if (autoFlushTimerRef.current !== null) {
        window.clearTimeout(autoFlushTimerRef.current);
      }
    };
  }, [loadFieldPass, pinStorageKey]);

  // Keep pit tablet / phone screen awake during live field flights
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel: { release?: () => Promise<void> } | null = null;
    let cancelled = false;
    const acquireWakeLock = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        const wl = (navigator as unknown as {
          wakeLock?: { request?: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
        }).wakeLock;
        if (wl?.request) {
          sentinel = await wl.request('screen');
        }
      } catch {
        // WakeLock denied or unsupported on current browser
      }
    };
    void acquireWakeLock();
    const onVisChange = () => {
      if (document.visibilityState === 'visible') void acquireWakeLock();
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisChange);
      if (sentinel?.release) {
        void sentinel.release().catch(() => {});
      }
    };
  }, []);

  // Poll parent meet every 20s for Lightning Hold / Heat Abort safety interrupts
  const parentMeetSlug = pass?.meetSlug || '';
  useEffect(() => {
    if (!parentMeetSlug) return;
    let active = true;
    const pollSafety = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const resp = await fetch(`/api/meets/public/${encodeURIComponent(parentMeetSlug)}`);
        if (!active || !resp.ok) return;
        const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        const prog =
          json?.meet && typeof json.meet === 'object'
            ? (json.meet as Record<string, unknown>)
            : json?.program && typeof json.program === 'object'
              ? (json.program as Record<string, unknown>)
              : json;
        const wx =
          prog?.weatherStatus && typeof prog.weatherStatus === 'object'
            ? (prog.weatherStatus as Record<string, unknown>)
            : null;
        if (wx?.lightningActive) {
          const untilIso =
            typeof wx.lightningHoldUntilIso === 'string' ? wx.lightningHoldUntilIso : '';
          const untilText = untilIso
            ? ` Clear no earlier than ${new Date(untilIso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
            : '';
          setMeetSafetyAlert({
            type: 'LIGHTNING',
            headline: 'LIGHTNING HOLD — CLEAR PIT & SHELTER IMMEDIATELY',
            detail: `NFHS 30-minute lightning delay active for this meet.${untilText}`,
          });
        } else if (wx?.thermalAdvisory === 'HEAT_ABORT') {
          const thermalNote =
            typeof wx.thermalSum === 'number'
              ? ` (Thermal sum ${Math.round(wx.thermalSum)}°F).`
              : '.';
          setMeetSafetyAlert({
            type: 'HEAT_ABORT',
            headline: 'HEAT ABORT — SUSPEND FIELD COMPETITION',
            detail: `Heat abort threshold exceeded${thermalNote} Hold all attempts until Meet Director clears play.`,
          });
        } else {
          setMeetSafetyAlert(null);
        }
      } catch {
        // stay resilient offline
      }
    };
    void pollSafety();
    const timer = window.setInterval(() => void pollSafety(), 20_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void pollSafety();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [parentMeetSlug]);

  // Persist every local mutation immediately to localStorage + schedule online auto-flush
  const commitPassMutation = useCallback(
    (updater: (prev: PublicFieldOfficialPassPayload) => PublicFieldOfficialPassPayload) => {
      setPass((prev) => {
        if (!prev) return prev;
        const nowIso = new Date().toISOString();
        const updated = applyLiveStandings({
          ...updater(prev),
          updatedAt: nowIso,
        });
        mutationSeqRef.current += 1;
        passRef.current = updated;
        setHasUnsyncedChanges(true);
        writeLocalOutbox(cleanPassCode, {
          version: 1,
          passCode: cleanPassCode,
          pass: updated,
          dirty: true,
          savedAtIso: nowIso,
          lastSyncedAtIso,
        });

        if (autoFlushTimerRef.current !== null) {
          window.clearTimeout(autoFlushTimerRef.current);
        }
        if (typeof navigator === 'undefined' || navigator.onLine) {
          autoFlushTimerRef.current = window.setTimeout(() => {
            void syncOfficialFlight(updated, pinRef.current);
          }, 700);
        }

        return updated;
      });
    },
    [cleanPassCode, lastSyncedAtIso, syncOfficialFlight]
  );

  const uniqueSchools = useMemo(() => {
    if (!pass) return [];
    const set = new Set<string>();
    for (const ath of pass.athletes) {
      if (ath.schoolName?.trim()) set.add(ath.schoolName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [pass]);

  const orderedAthletes = useMemo(() => {
    if (!pass) return [];
    return [...pass.athletes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [pass]);

  const visibleAthletes = useMemo(() => {
    return orderedAthletes.filter((ath) => {
      if (schoolFilter !== 'ALL' && ath.schoolName !== schoolFilter) return false;
      if (hideCheckedOut && ath.checkedOutForTrack) return false;
      return true;
    });
  }, [orderedAthletes, schoolFilter, hideCheckedOut]);

  const activeAthlete = useMemo(() => {
    if (!orderedAthletes.length) return null;
    return (
      orderedAthletes.find((a) => a.participantId === activeAthleteId) || orderedAthletes[0]
    );
  }, [orderedAthletes, activeAthleteId]);

  const activeIndex = useMemo(() => {
    if (!activeAthlete) return -1;
    return orderedAthletes.findIndex((a) => a.participantId === activeAthlete.participantId);
  }, [orderedAthletes, activeAthlete]);

  const advanceToNextAthlete = useCallback(
    (athletesList: FieldOfficialAthleteMarks[], currentId: string, isVertical: boolean, barM: number) => {
      const idx = athletesList.findIndex((a) => a.participantId === currentId);
      if (idx < 0 || athletesList.length <= 1) return;
      for (let step = 1; step < athletesList.length; step++) {
        const candidate = athletesList[(idx + step) % athletesList.length];
        if (candidate.checkedOutForTrack) continue;
        if (isVertical) {
          const rules = evaluateVerticalRules(candidate.attempts, barM);
          if (rules.isEliminated || rules.hasClearedCurrentBar) continue;
        } else if (candidate.attempts.length >= MAX_HORIZONTAL_ATTEMPTS) {
          continue;
        }
        setActiveAthleteId(candidate.participantId);
        return;
      }
    },
    []
  );

  const parsedMarkPreview = useMemo(() => parseFlexibleFieldMark(markInput), [markInput]);
  const showWindInput = useMemo(
    () => Boolean(pass && !pass.isVertical && isWindEvent(pass.eventCode, pass.eventLabel)),
    [pass]
  );

  const activeVerticalState = useMemo(() => {
    if (!pass?.isVertical || !activeAthlete) return null;
    return evaluateVerticalRules(activeAthlete.attempts, currentBarMeters);
  }, [pass?.isVertical, activeAthlete, currentBarMeters]);

  const barProgression = useMemo(() => {
    if (!pass?.isVertical) return [];
    return buildDefaultBarProgression(pass);
  }, [pass]);

  // Horizontal attempt recording
  const handleRecordHorizontalAttempt = useCallback(
    (kind: 'MARK' | 'FOUL' | 'PASS') => {
      if (!pass || pass.isVertical || !activeAthlete) return;
      setEntryError(null);

      if (activeAthlete.attempts.length >= MAX_HORIZONTAL_ATTEMPTS) {
        setEntryError(`All ${MAX_HORIZONTAL_ATTEMPTS} trials are complete for ${activeAthlete.athleteName}.`);
        return;
      }

      const attemptNumber = activeAthlete.attempts.length + 1;
      let nextAttempt: FieldOfficialAttemptRecord;

      if (kind === 'MARK') {
        const parsed = parseFlexibleFieldMark(markInput);
        if (!parsed) {
          setEntryError('Enter a valid metric (e.g. 6.52 or 6.52m) or imperial mark (e.g. 21-04.5 or 21\' 4.5").');
          return;
        }
        const windMps = showWindInput ? parseOptionalWindMps(windInput) : undefined;
        if (showWindInput && windInput.trim() && windMps === undefined) {
          setEntryError('Wind must be a number in m/s between -20.0 and +20.0 (e.g. +1.4).');
          return;
        }
        nextAttempt = {
          attemptNumber,
          markMeters: parsed.meters,
          displayMark: parsed.displayMark,
          ...(windMps !== undefined ? { windMps } : {}),
          isFoul: false,
          isPass: false,
        };
      } else if (kind === 'FOUL') {
        nextAttempt = {
          attemptNumber,
          isFoul: true,
          displayMark: 'FOUL',
        };
      } else {
        nextAttempt = {
          attemptNumber,
          isPass: true,
          displayMark: 'PASS',
        };
      }

      const targetId = activeAthlete.participantId;
      commitPassMutation((prev) => ({
        ...prev,
        athletes: prev.athletes.map((ath) =>
          ath.participantId === targetId
            ? { ...ath, attempts: [...ath.attempts, nextAttempt] }
            : ath
        ),
      }));

      setMarkInput('');
      setWindInput('');
      advanceToNextAthlete(orderedAthletes, targetId, false, 0);
    },
    [
      pass,
      activeAthlete,
      markInput,
      windInput,
      showWindInput,
      commitPassMutation,
      advanceToNextAthlete,
      orderedAthletes,
    ]
  );

  // Vertical attempt recording (NFHS/NCAA rules)
  const handleRecordVerticalAttempt = useCallback(
    (outcome: 'CLEAR' | 'MISS' | 'PASS') => {
      if (!pass || !pass.isVertical || !activeAthlete) return;
      setEntryError(null);

      const state = evaluateVerticalRules(activeAthlete.attempts, currentBarMeters);
      if (state.isEliminated) {
        setEntryError(`${activeAthlete.athleteName} is eliminated (3 consecutive misses). Use Undo to correct.`);
        return;
      }
      if (state.hasClearedCurrentBar) {
        setEntryError(
          `${activeAthlete.athleteName} already cleared ${formatMetricMark(currentBarMeters)}. Raise the bar or select the next athlete.`
        );
        return;
      }

      const attemptNumber = activeAthlete.attempts.length + 1;
      const nextAttempt: FieldOfficialAttemptRecord = {
        attemptNumber,
        barHeightMeters: currentBarMeters,
        ...(outcome === 'CLEAR'
          ? {
              markMeters: currentBarMeters,
              displayMark: formatMetricMark(currentBarMeters),
            }
          : {
              displayMark: outcome === 'MISS' ? 'X' : 'P',
            }),
        outcome,
      };

      const targetId = activeAthlete.participantId;
      commitPassMutation((prev) => {
        const existingBars = prev.barProgressionMeters || [];
        const hasBar = existingBars.some(
          (b) => Math.abs(b - currentBarMeters) <= BAR_MATCH_TOLERANCE_M
        );
        const nextBars = hasBar
          ? existingBars
          : [...existingBars, currentBarMeters].sort((a, b) => a - b);

        return {
          ...prev,
          barProgressionMeters: nextBars,
          athletes: prev.athletes.map((ath) => {
            if (ath.participantId !== targetId) return ath;
            const nextAttempts = [...ath.attempts, nextAttempt];
            const afterRules = evaluateVerticalRules(nextAttempts, currentBarMeters);
            return {
              ...ath,
              attempts: nextAttempts,
              eliminated: afterRules.isEliminated,
            };
          }),
        };
      });

      advanceToNextAthlete(orderedAthletes, targetId, true, currentBarMeters);
    },
    [
      pass,
      activeAthlete,
      currentBarMeters,
      commitPassMutation,
      advanceToNextAthlete,
      orderedAthletes,
    ]
  );

  // Undo last attempt for active athlete
  const handleUndoLastAttempt = useCallback(() => {
    if (!pass || !activeAthlete || activeAthlete.attempts.length === 0) return;
    setEntryError(null);
    const targetId = activeAthlete.participantId;
    commitPassMutation((prev) => ({
      ...prev,
      athletes: prev.athletes.map((ath) => {
        if (ath.participantId !== targetId) return ath;
        const nextAttempts = ath.attempts.slice(0, -1);
        const vState = prev.isVertical
          ? evaluateVerticalRules(nextAttempts, currentBarMeters)
          : null;
        return {
          ...ath,
          attempts: nextAttempts,
          ...(vState ? { eliminated: vState.isEliminated } : {}),
        };
      }),
    }));
  }, [pass, activeAthlete, commitPassMutation, currentBarMeters]);

  // Toggle Check-Out (Track) for any athlete
  const handleToggleCheckOut = useCallback(
    (participantId: string) => {
      commitPassMutation((prev) => ({
        ...prev,
        athletes: prev.athletes.map((ath) => {
          if (ath.participantId !== participantId) return ath;
          const nextCheckedOut = !ath.checkedOutForTrack;
          return {
            ...ath,
            checkedOutForTrack: nextCheckedOut,
            checkedOutAtIso: nextCheckedOut ? new Date().toISOString() : undefined,
          };
        }),
      }));
    },
    [commitPassMutation]
  );

  // Raise bar helpers (+2", +5cm, +6", custom)
  const addBarHeight = useCallback(
    (nextMeters: number) => {
      const clamped = Number(Math.max(0.5, Math.min(7.0, nextMeters)).toFixed(4));
      setCurrentBarMeters(clamped);
      commitPassMutation((prev) => {
        const existing = prev.barProgressionMeters || [];
        if (existing.some((b) => Math.abs(b - clamped) <= BAR_MATCH_TOLERANCE_M)) {
          return prev;
        }
        return {
          ...prev,
          barProgressionMeters: [...existing, clamped].sort((a, b) => a - b),
        };
      });
    },
    [commitPassMutation]
  );

  const handleStepBarInches = useCallback(
    (stepInches: number) => {
      const currentInches = Math.round(currentBarMeters / 0.0254);
      const nextInches = currentInches + stepInches;
      addBarHeight(Number((nextInches * 0.0254).toFixed(4)));
    },
    [currentBarMeters, addBarHeight]
  );

  const handleStepBarCm = useCallback(
    (stepCm: number) => {
      const currentCm = Math.round(currentBarMeters * 100);
      addBarHeight(Number(((currentCm + stepCm) / 100).toFixed(2)));
    },
    [currentBarMeters, addBarHeight]
  );

  const handleApplyCustomBar = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const parsed = parseFlexibleFieldMark(customBarInput);
      if (!parsed) {
        setEntryError('Enter a valid bar height (e.g. 1.85m or 6-02).');
        return;
      }
      setEntryError(null);
      addBarHeight(parsed.meters);
      setCustomBarInput('');
    },
    [customBarInput, addBarHeight]
  );

  // 1-Tap Offline FieldLynx .LFF Export
  const handleDownloadLff = useCallback(() => {
    if (!pass) return;
    try {
      const rankedPass = applyLiveStandings(pass);
      const lffContent = generateFieldLynxLffExport(rankedPass);
      const safeEventCode = (pass.eventCode || 'FIELD').replace(/[^A-Za-z0-9_-]/g, '');
      const filename = `${safeEventCode}-F${pass.flightNumber || 1}.lff`;

      const blob = new Blob([lffContent], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast(`Downloaded FieldLynx file ${filename} (ready for timing tent import).`);
    } catch {
      showToast('Could not generate FieldLynx .LFF export.');
    }
  }, [pass, showToast]);

  const handlePinSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const cleanedPin = pinInput.trim();
      if (!cleanedPin) {
        setPinError('Enter the 4-digit official PIN provided by the Meet Director.');
        return;
      }
      void loadFieldPass(cleanedPin);
    },
    [pinInput, loadFieldPass]
  );

  const handleManualSync = useCallback(async () => {
    const ok = await syncOfficialFlight();
    if (ok) {
      showToast('Official flight synced to MeetReady Live Results.');
    }
  }, [syncOfficialFlight, showToast]);

  // High-contrast sunlight-safe design tokens
  const pageBg = isDark ? 'bg-[#121413] text-[#F6F3EC]' : 'bg-[#F6F3EC] text-[#121413]';
  const headerBg = isDark
    ? 'bg-[#161917] border-[#2C312E]'
    : 'bg-[#FAF8F4] border-[#CFC9BC]';
  const cardBg = isDark
    ? 'bg-[#1A1D1B] border-[#2C312E]'
    : 'bg-white border-[#CFC9BC]';
  const insetBg = isDark
    ? 'bg-[#151816] border-[#2C312E]'
    : 'bg-[#EDE9DF] border-[#CFC9BC]';
  const mutedText = isDark ? 'text-[#A39E93]' : 'text-[#57544D]';
  const secondaryText = isDark ? 'text-[#D6D1C7]' : 'text-[#2C2A26]';
  const inputClasses = isDark
    ? 'bg-[#121413] border-[#2C312E] text-[#F6F3EC] placeholder-[#A39E93] focus:border-[#D8FF2A] focus:outline-none focus:ring-2 focus:ring-[#D8FF2A]/40'
    : 'bg-white border-[#CFC9BC] text-[#121413] placeholder-[#57544D] focus:border-[#B83A24] focus:outline-none focus:ring-2 focus:ring-[#B83A24]/30';
  const neutralBtn = isDark
    ? 'bg-[#242826] hover:bg-[#2C312E] text-[#F6F3EC] border border-[#2C312E]'
    : 'bg-[#EDE9DF] hover:bg-[#E3DFD3] text-[#121413] border border-[#CFC9BC]';

  // Loading state
  if (loading && !pass && !requiresPin) {
    return (
      <div
        data-testid="delegated-field-pass-page"
        className={`min-h-screen flex flex-col items-center justify-center px-4 ${pageBg}`}
      >
        <AeroPulseLogo size="md" surface={isDark ? 'on-dark' : 'on-light'} />
        <p className={`mt-4 text-sm font-mono tabular-nums ${mutedText}`}>
          Loading Field Official Pad ({cleanPassCode})…
        </p>
      </div>
    );
  }

  // PIN gate state
  if (requiresPin) {
    return (
      <div
        data-testid="delegated-field-pass-page"
        className={`min-h-screen flex flex-col ${pageBg}`}
      >
        <header className={`border-b px-4 py-3 ${headerBg}`}>
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
            <AeroPulseLogo size="sm" surface={isDark ? 'on-dark' : 'on-light'} />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleDark}
                aria-label={isDark ? 'Switch to daylight mode' : 'Switch to dark mode'}
                className={`min-h-[44px] min-w-[44px] rounded-lg inline-flex items-center justify-center cursor-pointer ${neutralBtn}`}
              >
                {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={() => onBackToMeet(pass?.meetSlug)}
                className={`min-h-[44px] px-3 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer ${neutralBtn}`}
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Meet
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className={`w-full max-w-md rounded-2xl border p-6 shadow-sm ${cardBg}`}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-[#B83A24] text-white flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#B83A24] dark:text-[#F07A65]">
                  Volunteer Field Pass · {cleanPassCode}
                </p>
                <h1 className="text-xl font-bold leading-tight">Enter 4-Digit Official PIN</h1>
              </div>
            </div>

            <p className={`text-sm mb-5 ${secondaryText}`}>
              Zero login required. Enter the 4-digit pit PIN shared by the host Meet Director to
              record official marks and export FieldLynx <span className="font-mono">.LFF</span>{' '}
              results.
            </p>

            <form
              data-testid="field-pass-pin-form"
              onSubmit={handlePinSubmit}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="field-pass-pin-input"
                  className="block text-xs font-mono font-semibold uppercase tracking-wider mb-1.5"
                >
                  4-Digit Official PIN
                </label>
                <input
                  id="field-pass-pin-input"
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={8}
                  autoComplete="one-time-code"
                  autoFocus
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value.replace(/[^0-9]/g, ''));
                    if (pinError) setPinError(null);
                  }}
                  placeholder="••••"
                  className={`w-full min-h-[48px] rounded-xl border px-4 text-center text-2xl font-mono font-bold tracking-[0.4em] tabular-nums ${inputClasses}`}
                />
              </div>

              {pinError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#E8B4AA] bg-[#FDF0ED] text-[#8F2A18] dark:border-[#B83A24] dark:bg-[#2A1410] dark:text-[#F07A65] px-3.5 py-2.5 text-sm font-medium flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{pinError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={pinSubmitting || pinInput.trim().length < 4}
                className="w-full min-h-[48px] rounded-xl bg-[#B83A24] hover:bg-[#9E2E1A] disabled:opacity-50 text-white font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <ShieldCheck className="w-5 h-5" />
                {pinSubmitting ? 'Verifying PIN…' : 'Unlock Field Official Pad'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  // Error / not found state
  if (loadError || !pass) {
    return (
      <div
        data-testid="delegated-field-pass-page"
        className={`min-h-screen flex flex-col items-center justify-center px-4 py-10 ${pageBg}`}
      >
        <div className={`w-full max-w-md rounded-2xl border p-6 text-center space-y-4 ${cardBg}`}>
          <div className="w-12 h-12 rounded-xl bg-[#FDF0ED] text-[#B83A24] mx-auto flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold">Field Official Pass Unavailable</h1>
          <p className={`text-sm ${secondaryText}`}>
            {loadError || `Pass code ${cleanPassCode} could not be loaded.`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => void loadFieldPass(verifiedPin || undefined)}
              className="min-h-[44px] px-4 rounded-xl bg-[#B83A24] hover:bg-[#9E2E1A] text-white font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Retry
            </button>
            <button
              type="button"
              onClick={onExit}
              className={`min-h-[44px] px-4 rounded-xl font-semibold text-sm inline-flex items-center gap-2 cursor-pointer ${neutralBtn}`}
            >
              <ArrowLeft className="w-4 h-4" />
              Exit
            </button>
          </div>
        </div>
      </div>
    );
  }

  const markedCount = orderedAthletes.filter((a) => a.attempts.length > 0).length;
  const checkedOutCount = orderedAthletes.filter((a) => a.checkedOutForTrack).length;

  return (
    <div
      data-testid="delegated-field-pass-page"
      className={`min-h-screen flex flex-col ${pageBg}`}
    >
      {/* Top Official Header */}
      <header className={`sticky top-0 z-20 border-b ${headerBg}`}>
        <div className="max-w-6xl mx-auto px-3 sm:px-5 py-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => onBackToMeet(pass.meetSlug)}
                className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${neutralBtn}`}
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Meet</span>
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#B83A24] text-white">
                    {pass.eventLabel}
                  </span>
                  <span
                    className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${insetBg}`}
                  >
                    {pass.division} · Flight {pass.flightNumber}
                  </span>
                  <span
                    className={`text-xs font-mono tabular-nums px-2 py-0.5 rounded border ${
                      !isOnline
                        ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E] dark:bg-[#2C2208] dark:border-[#92400E] dark:text-[#FBBF24]'
                        : hasUnsyncedChanges
                          ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E] dark:bg-[#2C2208] dark:border-[#92400E] dark:text-[#FBBF24]'
                          : 'bg-[#E7F3EC] border-[#B6D9C4] text-[#1E4D36] dark:bg-[#13291E] dark:border-[#1E4D36] dark:text-[#86EFAC]'
                    }`}
                  >
                    {!isOnline ? (
                      <span className="inline-flex items-center gap-1">
                        <WifiOff className="w-3.5 h-3.5" />
                        Offline · Queued Locally
                      </span>
                    ) : hasUnsyncedChanges ? (
                      'Online · Unsynced Edits'
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Online · Synced
                      </span>
                    )}
                  </span>
                </div>
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight truncate mt-0.5">
                  {pass.meetTitle}
                  <span className={`ml-2 text-xs font-mono font-normal ${mutedText}`}>
                    {pass.meetDate} · Pass {pass.passCode}
                  </span>
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="field-pass-download-lff-btn"
                onClick={handleDownloadLff}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#1E4D36] hover:bg-[#163A28] text-white font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download FieldLynx .LFF</span>
              </button>

              <button
                type="button"
                data-testid="field-pass-sync-btn"
                onClick={() => void handleManualSync()}
                disabled={isSyncing}
                className="min-h-[44px] px-3.5 rounded-xl bg-[#B83A24] hover:bg-[#9E2E1A] disabled:opacity-60 text-white font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Syncing…' : 'Sync Official Flight'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleDark}
                aria-label={isDark ? 'Switch to daylight high-contrast mode' : 'Switch to dark mode'}
                className={`min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center cursor-pointer ${neutralBtn}`}
              >
                {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {meetSafetyAlert && (
            <div
              role="alert"
              data-testid="field-pass-safety-alert"
              className="rounded-xl border-2 border-[#B83A24] bg-[#B83A24] text-white px-4 py-3 flex items-start gap-2.5 shadow-sm"
            >
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#D8FF2A]" />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-extrabold uppercase tracking-wider">
                  {meetSafetyAlert.headline}
                </div>
                <div className="text-xs text-white/95 mt-0.5">{meetSafetyAlert.detail}</div>
              </div>
            </div>
          )}

          {syncError && (
            <div
              role="status"
              className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-[#92400E] dark:bg-[#2C2208] dark:text-[#FBBF24] px-3 py-1.5 text-xs font-medium flex items-center justify-between gap-2"
            >
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => setSyncError(null)}
                className="font-mono underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Toast Confirmation */}
      {toastMessage && (
        <div
          role="status"
          data-testid="field-pass-toast"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-50 rounded-xl border border-[#1E4D36] bg-[#1E4D36] text-white px-4 py-3 shadow-lg flex items-center justify-between gap-3 text-sm font-semibold"
        >
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {toastMessage}
          </span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="min-h-[44px] min-w-[44px] -my-2 -mr-2 inline-flex items-center justify-center rounded-lg hover:bg-black/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Active Athlete Quick Trial Entry Console */}
        {activeAthlete && (
          <section
            aria-label="Active Athlete Trial Entry"
            className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#F07A65]">
                    Up Now · Order #{activeAthlete.order || activeIndex + 1}
                  </span>
                  {activeAthlete.bibNumber && (
                    <span
                      className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded border ${insetBg}`}
                    >
                      Bib #{activeAthlete.bibNumber}
                    </span>
                  )}
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded border ${insetBg}`}
                  >
                    {activeAthlete.schoolName}
                  </span>
                  {activeAthlete.checkedOutForTrack && (
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] dark:bg-[#2C2208] dark:border-[#92400E] dark:text-[#FBBF24]">
                      Checked Out (Track)
                    </span>
                  )}
                  {activeAthlete.place && (
                    <span className="text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded bg-[#D8FF2A] text-[#121413]">
                      Place #{activeAthlete.place}
                    </span>
                  )}
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-1">
                  {activeAthlete.athleteName}
                </h2>
                <p className={`text-xs font-mono tabular-nums ${mutedText}`}>
                  Seed: {activeAthlete.seedMark || 'NT'} · Best:{' '}
                  <strong className={isDark ? 'text-[#F6F3EC]' : 'text-[#121413]'}>
                    {activeAthlete.bestDisplayMark ||
                      (activeAthlete.bestMarkMeters
                        ? `${formatMetricMark(activeAthlete.bestMarkMeters)} (${formatImperialMark(
                            activeAthlete.bestMarkMeters
                          )})`
                        : '—')}
                  </strong>
                  {!pass.isVertical && (
                    <span>
                      {' '}
                      · Trials: {activeAthlete.attempts.length} / {MAX_HORIZONTAL_ATTEMPTS}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (orderedAthletes.length <= 1) return;
                    const prevIdx =
                      (activeIndex - 1 + orderedAthletes.length) % orderedAthletes.length;
                    setActiveAthleteId(orderedAthletes[prevIdx].participantId);
                    setEntryError(null);
                  }}
                  className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold cursor-pointer ${neutralBtn}`}
                >
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (orderedAthletes.length <= 1) return;
                    const nextIdx = (activeIndex + 1) % orderedAthletes.length;
                    setActiveAthleteId(orderedAthletes[nextIdx].participantId);
                    setEntryError(null);
                  }}
                  className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold cursor-pointer ${neutralBtn}`}
                >
                  Next
                </button>
                <button
                  type="button"
                  data-testid="field-pass-undo-btn"
                  onClick={handleUndoLastAttempt}
                  disabled={activeAthlete.attempts.length === 0}
                  className={`min-h-[44px] px-3 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer ${neutralBtn}`}
                >
                  <ArrowCounterClockwise className="w-4 h-4" />
                  Undo Last
                </button>
              </div>
            </div>

            {/* HORIZONTAL EVENT ENTRY BAR */}
            {!pass.isVertical ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRecordHorizontalAttempt('MARK');
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className={showWindInput ? 'sm:col-span-5' : 'sm:col-span-7'}>
                    <label
                      htmlFor="field-pass-mark-input"
                      className="block text-xs font-mono font-semibold uppercase tracking-wider mb-1"
                    >
                      Attempt #{Math.min(activeAthlete.attempts.length + 1, MAX_HORIZONTAL_ATTEMPTS)}{' '}
                      Mark (Metric or Imperial)
                    </label>
                    <input
                      id="field-pass-mark-input"
                      data-testid="field-pass-mark-input"
                      type="text"
                      inputMode="text"
                      value={markInput}
                      onChange={(e) => {
                        setMarkInput(e.target.value);
                        if (entryError) setEntryError(null);
                      }}
                      placeholder={`6.52m or 21-04.5 or 21' 4.5"`}
                      disabled={activeAthlete.attempts.length >= MAX_HORIZONTAL_ATTEMPTS}
                      className={`w-full min-h-[48px] rounded-xl border px-3.5 text-lg font-mono font-bold tabular-nums ${inputClasses}`}
                    />
                  </div>

                  {showWindInput && (
                    <div className="sm:col-span-3">
                      <label
                        htmlFor="field-pass-wind-input"
                        className="block text-xs font-mono font-semibold uppercase tracking-wider mb-1"
                      >
                        Wind (m/s, Optional)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Toggle headwind or tailwind sign"
                          onClick={() => {
                            const trimmed = windInput.trim();
                            if (!trimmed) {
                              setWindInput('-');
                            } else if (trimmed.startsWith('-')) {
                              setWindInput(`+${trimmed.slice(1)}`);
                            } else if (trimmed.startsWith('+')) {
                              setWindInput(`-${trimmed.slice(1)}`);
                            } else {
                              setWindInput(`-${trimmed}`);
                            }
                          }}
                          className={`min-h-[48px] min-w-[44px] rounded-xl border px-2.5 text-sm font-mono font-extrabold cursor-pointer ${inputClasses}`}
                        >
                          +/−
                        </button>
                        <input
                          id="field-pass-wind-input"
                          data-testid="field-pass-wind-input"
                          type="text"
                          inputMode="decimal"
                          value={windInput}
                          onChange={(e) => {
                            setWindInput(e.target.value);
                            if (entryError) setEntryError(null);
                          }}
                          placeholder="+1.4"
                          disabled={activeAthlete.attempts.length >= MAX_HORIZONTAL_ATTEMPTS}
                          className={`w-full min-h-[48px] rounded-xl border px-3 text-base font-mono font-bold tabular-nums ${inputClasses}`}
                        />
                      </div>
                    </div>
                  )}

                  <div
                    className={`${
                      showWindInput ? 'sm:col-span-4' : 'sm:col-span-5'
                    } grid grid-cols-3 gap-2`}
                  >
                    <button
                      type="submit"
                      data-testid="field-pass-record-btn"
                      disabled={
                        activeAthlete.attempts.length >= MAX_HORIZONTAL_ATTEMPTS ||
                        !markInput.trim()
                      }
                      className="min-h-[48px] rounded-xl bg-[#B83A24] hover:bg-[#9E2E1A] disabled:opacity-45 text-white font-bold text-sm px-2 cursor-pointer transition-colors"
                    >
                      Record Mark
                    </button>
                    <button
                      type="button"
                      data-testid="field-pass-foul-btn"
                      onClick={() => handleRecordHorizontalAttempt('FOUL')}
                      disabled={activeAthlete.attempts.length >= MAX_HORIZONTAL_ATTEMPTS}
                      className="min-h-[48px] rounded-xl border-2 border-[#B83A24] text-[#B83A24] dark:text-[#F07A65] dark:border-[#F07A65] hover:bg-[#FDF0ED] dark:hover:bg-[#2A1410] disabled:opacity-45 font-mono font-extrabold text-sm cursor-pointer transition-colors"
                    >
                      FOUL
                    </button>
                    <button
                      type="button"
                      data-testid="field-pass-pass-btn"
                      onClick={() => handleRecordHorizontalAttempt('PASS')}
                      disabled={activeAthlete.attempts.length >= MAX_HORIZONTAL_ATTEMPTS}
                      className={`min-h-[48px] rounded-xl font-mono font-extrabold text-sm disabled:opacity-45 cursor-pointer ${neutralBtn}`}
                    >
                      PASS
                    </button>
                  </div>
                </div>

                {/* Live conversion preview */}
                {markInput.trim() && (
                  <p className={`text-xs font-mono tabular-nums ${secondaryText}`}>
                    {parsedMarkPreview ? (
                      <>
                        Parsed:{' '}
                        <strong>{formatMetricMark(parsedMarkPreview.meters)}</strong> ·{' '}
                        <strong>{formatImperialMark(parsedMarkPreview.meters)}</strong>
                      </>
                    ) : (
                      <span className="text-[#B83A24] dark:text-[#F07A65]">
                        Format examples: 6.52, 6.52m, 21-04.5, 21&apos; 4.5&quot;
                      </span>
                    )}
                  </p>
                )}

                {/* Active athlete's 6-trial strip */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                  {Array.from({ length: MAX_HORIZONTAL_ATTEMPTS }).map((_, slotIdx) => {
                    const att = activeAthlete.attempts[slotIdx];
                    const windLabel = formatWindMps(att?.windMps);
                    return (
                      <div
                        key={slotIdx}
                        className={`rounded-xl border px-2.5 py-2 text-center font-mono tabular-nums ${
                          att?.isFoul
                            ? 'border-[#E8B4AA] bg-[#FDF0ED] text-[#8F2A18] dark:border-[#B83A24] dark:bg-[#2A1410] dark:text-[#F07A65]'
                            : att?.isPass
                              ? insetBg
                              : att?.markMeters
                                ? 'border-[#B6D9C4] bg-[#E7F3EC] text-[#1E4D36] dark:border-[#1E4D36] dark:bg-[#13291E] dark:text-[#86EFAC]'
                                : `${insetBg} opacity-75`
                        }`}
                      >
                        <div className="text-[11px] uppercase opacity-80">Trial {slotIdx + 1}</div>
                        <div className="text-sm font-bold mt-0.5">
                          {att
                            ? att.isFoul
                              ? 'FOUL'
                              : att.isPass
                                ? 'PASS'
                                : att.displayMark ||
                                  (att.markMeters ? formatMetricMark(att.markMeters) : '—')
                            : '—'}
                        </div>
                        {windLabel && (
                          <div className="text-[10px] opacity-85">
                            {windLabel}
                            {typeof att?.windMps === 'number' && att.windMps > 2.0 ? ' (w)' : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </form>
            ) : (
              /* VERTICAL EVENT BAR-HEIGHT & O/X/P ENTRY BAR */
              <div className="space-y-4">
                <div className={`rounded-xl border p-3.5 space-y-3 ${insetBg}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#B83A24] dark:text-[#F07A65]">
                        Active Bar Height
                      </p>
                      <p className="text-lg sm:text-xl font-mono font-extrabold tabular-nums">
                        {formatBarHeightLabel(currentBarMeters)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="field-pass-raise-2in-btn"
                        onClick={() => handleStepBarInches(2)}
                        className={`min-h-[44px] px-3 rounded-xl font-mono font-bold text-sm cursor-pointer ${neutralBtn}`}
                      >
                        +2&quot;
                      </button>
                      <button
                        type="button"
                        data-testid="field-pass-raise-5cm-btn"
                        onClick={() => handleStepBarCm(5)}
                        className={`min-h-[44px] px-3 rounded-xl font-mono font-bold text-sm cursor-pointer ${neutralBtn}`}
                      >
                        +5cm
                      </button>
                      {isPoleVaultEvent(pass.eventCode, pass.eventLabel) && (
                        <button
                          type="button"
                          onClick={() => handleStepBarInches(6)}
                          className={`min-h-[44px] px-3 rounded-xl font-mono font-bold text-sm cursor-pointer ${neutralBtn}`}
                        >
                          +6&quot;
                        </button>
                      )}
                      <form onSubmit={handleApplyCustomBar} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          aria-label="Custom bar height"
                          value={customBarInput}
                          onChange={(e) => setCustomBarInput(e.target.value)}
                          placeholder="1.90m / 6-03"
                          className={`w-28 min-h-[44px] rounded-xl border px-2.5 text-sm font-mono font-semibold tabular-nums ${inputClasses}`}
                        />
                        <button
                          type="submit"
                          className={`min-h-[44px] px-3 rounded-xl font-semibold text-sm inline-flex items-center gap-1 cursor-pointer ${neutralBtn}`}
                        >
                          <Plus className="w-4 h-4" />
                          Set
                        </button>
                      </form>
                    </div>
                  </div>

                  {/* Bar Progression Selector Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {barProgression.map((barM) => {
                      const isSelected = Math.abs(barM - currentBarMeters) <= BAR_MATCH_TOLERANCE_M;
                      return (
                        <button
                          key={barM}
                          type="button"
                          onClick={() => {
                            setCurrentBarMeters(barM);
                            setEntryError(null);
                          }}
                          className={`min-h-[44px] px-3 rounded-lg font-mono text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#B83A24] text-white'
                              : isDark
                                ? 'bg-[#1A1D1B] border border-[#2C312E] text-[#F6F3EC] hover:bg-[#242826]'
                                : 'bg-white border border-[#CFC9BC] text-[#121413] hover:bg-[#FAF8F4]'
                          }`}
                        >
                          {barM.toFixed(2)}m · {formatImperialMark(barM)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Vertical Rule Status Banner (NFHS/NCAA) */}
                {activeVerticalState?.isEliminated && (
                  <div
                    role="status"
                    data-testid="field-pass-eliminated-banner"
                    className="rounded-xl border border-[#E8B4AA] bg-[#FDF0ED] text-[#8F2A18] dark:border-[#B83A24] dark:bg-[#2A1410] dark:text-[#F07A65] px-4 py-3 text-sm font-bold flex items-center gap-2"
                  >
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span>
                      Eliminated (3 consecutive misses) — {activeAthlete.athleteName} is locked
                      out of further attempts. Use Undo Last if recorded in error.
                    </span>
                  </div>
                )}

                {!activeVerticalState?.isEliminated &&
                  activeVerticalState?.hasClearedCurrentBar && (
                    <div
                      role="status"
                      className="rounded-xl border border-[#B6D9C4] bg-[#E7F3EC] text-[#1E4D36] dark:border-[#1E4D36] dark:bg-[#13291E] dark:text-[#86EFAC] px-4 py-3 text-sm font-bold flex items-center gap-2"
                    >
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span>
                        Cleared {formatMetricMark(currentBarMeters)} — duplicate CLEAR blocked.
                        Raise the bar or select the next athlete.
                      </span>
                    </div>
                  )}

                {/* Big O / X / P Buttons */}
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    data-testid="field-pass-clear-btn"
                    onClick={() => handleRecordVerticalAttempt('CLEAR')}
                    disabled={
                      Boolean(activeVerticalState?.isEliminated) ||
                      Boolean(activeVerticalState?.hasClearedCurrentBar)
                    }
                    className="min-h-[56px] rounded-xl bg-[#1E4D36] hover:bg-[#163A28] disabled:opacity-40 text-white font-mono font-extrabold text-lg inline-flex flex-col items-center justify-center cursor-pointer transition-colors"
                  >
                    <span>O</span>
                    <span className="text-xs font-sans font-semibold opacity-90">Clear</span>
                  </button>

                  <button
                    type="button"
                    data-testid="field-pass-miss-btn"
                    onClick={() => handleRecordVerticalAttempt('MISS')}
                    disabled={
                      Boolean(activeVerticalState?.isEliminated) ||
                      Boolean(activeVerticalState?.hasClearedCurrentBar)
                    }
                    className="min-h-[56px] rounded-xl bg-[#B83A24] hover:bg-[#9E2E1A] disabled:opacity-40 text-white font-mono font-extrabold text-lg inline-flex flex-col items-center justify-center cursor-pointer transition-colors"
                  >
                    <span>X</span>
                    <span className="text-xs font-sans font-semibold opacity-90">
                      Miss ({activeVerticalState?.consecutiveMisses || 0}/3)
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="field-pass-pass-btn"
                    onClick={() => handleRecordVerticalAttempt('PASS')}
                    disabled={
                      Boolean(activeVerticalState?.isEliminated) ||
                      Boolean(activeVerticalState?.hasClearedCurrentBar)
                    }
                    className={`min-h-[56px] rounded-xl font-mono font-extrabold text-lg inline-flex flex-col items-center justify-center disabled:opacity-40 cursor-pointer ${neutralBtn}`}
                  >
                    <span>P</span>
                    <span className="text-xs font-sans font-semibold opacity-90">Pass</span>
                  </button>
                </div>

                {activeVerticalState && activeVerticalState.currentBarSequence && (
                  <p className={`text-xs font-mono tabular-nums ${secondaryText}`}>
                    At {formatMetricMark(currentBarMeters)}:{' '}
                    <strong className="tracking-widest">
                      {activeVerticalState.currentBarSequence}
                    </strong>
                  </p>
                )}
              </div>
            )}

            {entryError && (
              <div
                role="alert"
                className="rounded-xl border border-[#E8B4AA] bg-[#FDF0ED] text-[#8F2A18] dark:border-[#B83A24] dark:bg-[#2A1410] dark:text-[#F07A65] px-3.5 py-2.5 text-sm font-semibold flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{entryError}</span>
              </div>
            )}
          </section>
        )}

        {/* Multi-School Flight Roster (No 16-Athlete Cap — supports 24+ athletes across all schools) */}
        <section
          aria-label="Official Flight Roster"
          className={`rounded-2xl border overflow-hidden ${cardBg}`}
        >
          <div className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${insetBg}`}>
            <div className="flex flex-wrap items-center gap-2">
              <Users className="w-4 h-4 text-[#B83A24] dark:text-[#F07A65]" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider">
                Official Competition Order
              </h2>
              <span className="text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded bg-[#B83A24]/15 text-[#B83A24] dark:text-[#F07A65]">
                {orderedAthletes.length} Athletes · {uniqueSchools.length} Schools
              </span>
              <span className={`text-xs font-mono tabular-nums ${mutedText}`}>
                {markedCount} marked{checkedOutCount > 0 ? ` · ${checkedOutCount} checked out` : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {uniqueSchools.length > 1 && (
                <select
                  aria-label="Filter flight by school"
                  value={schoolFilter}
                  onChange={(e) => setSchoolFilter(e.target.value)}
                  className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${inputClasses}`}
                >
                  <option value="ALL">All Schools ({uniqueSchools.length})</option>
                  {uniqueSchools.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => setHideCheckedOut((prev) => !prev)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                  hideCheckedOut
                    ? 'bg-[#1E4D36] text-white'
                    : neutralBtn
                }`}
              >
                {hideCheckedOut ? 'Showing Active Only' : 'Hide Checked-Out'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E]">
            {visibleAthletes.map((ath) => {
              const globalIdx = orderedAthletes.findIndex(
                (item) => item.participantId === ath.participantId
              );
              const isSelected = activeAthlete?.participantId === ath.participantId;
              const vStatus = pass.isVertical
                ? evaluateVerticalRules(ath.attempts, currentBarMeters)
                : null;
              const isElim = Boolean(ath.eliminated || vStatus?.isEliminated);

              return (
                <div
                  key={ath.participantId}
                  onClick={() => {
                    setActiveAthleteId(ath.participantId);
                    setEntryError(null);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveAthleteId(ath.participantId);
                      setEntryError(null);
                    }
                  }}
                  className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors ${
                    isSelected
                      ? isDark
                        ? 'bg-[#242826] border-l-4 border-l-[#D8FF2A]'
                        : 'bg-[#FAF8F4] border-l-4 border-l-[#B83A24]'
                      : isDark
                        ? 'hover:bg-[#1E2220]'
                        : 'hover:bg-[#FAF8F4]/70'
                  } ${ath.checkedOutForTrack ? 'opacity-80' : ''}`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center font-mono text-sm font-extrabold tabular-nums shrink-0 ${
                        ath.place === 1
                          ? 'bg-[#D8FF2A] text-[#121413]'
                          : ath.place && ath.place <= 3
                            ? 'bg-[#1E4D36] text-white'
                            : insetBg
                      }`}
                    >
                      {ath.place ? `#${ath.place}` : ath.order || globalIdx + 1}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-base truncate">{ath.athleteName}</span>
                        {ath.bibNumber && (
                          <span
                            className={`text-xs font-mono font-bold tabular-nums px-1.5 py-0.5 rounded border ${insetBg}`}
                          >
                            #{ath.bibNumber}
                          </span>
                        )}
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded border ${insetBg}`}
                        >
                          {ath.schoolName}
                        </span>
                        {isElim && (
                          <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#FDF0ED] border border-[#E8B4AA] text-[#8F2A18] dark:bg-[#2A1410] dark:border-[#B83A24] dark:text-[#F07A65]">
                            Eliminated (3× X)
                          </span>
                        )}
                        {ath.checkedOutForTrack && (
                          <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] dark:bg-[#2C2208] dark:border-[#92400E] dark:text-[#FBBF24]">
                            Checked Out (Track)
                          </span>
                        )}
                      </div>

                      <div className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums ${mutedText}`}>
                        <span>Order {ath.order || globalIdx + 1}</span>
                        <span>Seed: {ath.seedMark || 'NT'}</span>
                        <span className={isDark ? 'text-[#F6F3EC]' : 'text-[#121413]'}>
                          Best:{' '}
                          <strong>
                            {ath.bestDisplayMark ||
                              (ath.bestMarkMeters ? formatMetricMark(ath.bestMarkMeters) : '—')}
                          </strong>
                          {typeof ath.bestWindMps === 'number' && (
                            <span className={`ml-1 ${mutedText}`}>
                              ({formatWindMps(ath.bestWindMps)})
                            </span>
                          )}
                        </span>
                      </div>

                      {/* Compact Attempts Summary */}
                      {ath.attempts.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {pass.isVertical
                            ? Array.from(
                                ath.attempts.reduce((acc, att) => {
                                  const key = (att.barHeightMeters ?? 0).toFixed(2);
                                  const ch =
                                    att.outcome === 'CLEAR'
                                      ? 'O'
                                      : att.outcome === 'MISS'
                                        ? 'X'
                                        : 'P';
                                  acc.set(key, (acc.get(key) || '') + ch);
                                  return acc;
                                }, new Map<string, string>())
                              ).map(([barKey, seq]) => (
                                <span
                                  key={barKey}
                                  className={`text-[11px] font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded border ${
                                    seq.includes('O')
                                      ? 'border-[#B6D9C4] bg-[#E7F3EC] text-[#1E4D36] dark:border-[#1E4D36] dark:bg-[#13291E] dark:text-[#86EFAC]'
                                      : insetBg
                                  }`}
                                >
                                  {barKey}m: {seq}
                                </span>
                              ))
                            : ath.attempts.map((att) => (
                                <span
                                  key={att.attemptNumber}
                                  className={`text-[11px] font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded border ${
                                    att.isFoul
                                      ? 'border-[#E8B4AA] bg-[#FDF0ED] text-[#8F2A18] dark:border-[#B83A24] dark:bg-[#2A1410] dark:text-[#F07A65]'
                                      : att.markMeters
                                        ? 'border-[#B6D9C4] bg-[#E7F3EC] text-[#1E4D36] dark:border-[#1E4D36] dark:bg-[#13291E] dark:text-[#86EFAC]'
                                        : insetBg
                                  }`}
                                >
                                  {att.attemptNumber}:{' '}
                                  {att.isFoul
                                    ? 'X'
                                    : att.isPass
                                      ? 'P'
                                      : att.displayMark ||
                                        (att.markMeters ? formatMetricMark(att.markMeters) : '—')}
                                </span>
                              ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Live Place + Check-Out (Track) Toggle */}
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    {ath.place && (
                      <span className="inline-flex items-center gap-1 text-xs font-mono font-bold tabular-nums px-2.5 py-1 rounded-lg bg-[#E7F3EC] text-[#1E4D36] dark:bg-[#13291E] dark:text-[#86EFAC]">
                        <Trophy className="w-3.5 h-3.5" />#{ath.place}
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid={`field-pass-checkout-btn-${globalIdx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleCheckOut(ath.participantId);
                      }}
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        ath.checkedOutForTrack
                          ? 'bg-[#1E4D36] hover:bg-[#163A28] text-white'
                          : neutralBtn
                      }`}
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>
                        {ath.checkedOutForTrack ? 'Check Back In' : 'Check-Out (Track)'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}

            {visibleAthletes.length === 0 && (
              <div className={`px-4 py-8 text-center text-sm ${mutedText}`}>
                No athletes match the current filter.
              </div>
            )}
          </div>
        </section>

        {/* Footer Metadata */}
        <footer className={`pb-6 text-xs font-mono flex flex-wrap items-center justify-between gap-2 ${mutedText}`}>
          <span>MeetReady Zero-Login Volunteer Field Official Pad · Offline-First Outbox</span>
          <span>
            {lastSyncedAtIso
              ? `Last synced ${new Date(lastSyncedAtIso).toLocaleTimeString([], {
                  hour: 'numeric',
                  minute: '2-digit',
                })}`
              : 'Local outbox active'}
          </span>
        </footer>
      </main>
    </div>
  );
};
