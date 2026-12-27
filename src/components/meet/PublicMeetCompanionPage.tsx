import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Flag,
  MapPin,
  Moon,
  Search,
  ShareNetwork,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  Trophy,
  Upload,
  Users,
  X,
  Zap,
} from '../icons/PhosphorIcons';
import { AeroPulseLogo } from '../AeroPulseLogo';
import type {
  PublicFieldOfficialPassPayload,
  PublicFieldOfficialPassSummary,
  PublicMeetHeatGroup,
  PublicMeetParticipantEntry,
  PublicMeetProgramPayload,
  PublicMeetScoringFormat,
} from '../../types';
import {
  buildFieldOfficialPassUrl,
  buildPublicMeetCompanionUrl,
  sanitizePublicMeetSlug,
  saveFanStopwatchHeatPreset,
} from '../../utils/publicMeetRoute';
import { applyDelayToMeetTimeString } from '../../physiology/meetDayOpsEngine';
import {
  computeMeetTeamScoreboard,
  evaluateStadiumThermalAndWind,
  formatOrdinalPlace,
  formatWindMps,
  mergeFinishLynxLifIntoMeet,
  parseFinishLynxLif,
} from '../../physiology/lynxAndMeetScoringEngine';
import { generateQrCodeSvgMarkup, generateQrMatrix } from '../../utils/qrCodeSvg';
import { isSafePublicHttpsUrl } from '../../utils/liveTimingUrl';
import { getSavedIntervalsHeaders } from '../../utils/telemetryStorage';
import {
  MeetCompanionSpotlightAndPoster,
  type MeetSpotlightData,
} from './MeetCompanionSpotlightAndPoster';
import { escapeHtml } from '../../utils/htmlEscape';
import {
  listLocalUniversalMeets,
  loadLocalUniversalMeet,
  saveLocalUniversalMeet,
} from '../../utils/localUniversalMeetStore';
import {
  buildSampleUniversalMeetProgram,
  parseUniversalMeetProgram,
} from '../../physiology/universalMeetParser';

export interface PublicMeetCompanionPageProps {
  slug: string;
  isDark: boolean;
  onToggleDark: () => void;
  onOpenFanStopwatch: (meetSlug?: string) => void;
  onExitCompanion: () => void;
  onOpenMeetSlug: (slug: string) => void;
  isAuthenticatedCoach?: boolean;
  activeTeamId?: string | null;
  activeTeamName?: string | null;
}

type CompanionTab = 'HEATS' | 'SCOREBOARD' | 'WATCHLIST' | 'LOGISTICS';

const WATCHLIST_STORAGE_KEY = 'meetready_meet_watchlist_v1';
const DELAY_PRESETS_MINUTES = [0, 10, 15, 20, 30] as const;
const SCORING_FORMAT_OPTIONS: ReadonlyArray<{ id: PublicMeetScoringFormat; label: string }> = [
  { id: 'NFHS_DUAL_5_3_1', label: 'NFHS Dual 5-3-1' },
  { id: 'INVITATIONAL_6_PLACE', label: 'Invite 6-Place' },
  { id: 'INVITATIONAL_8_PLACE', label: 'Invite 8-Place' },
];

function formatCountdownMmSs(remainingMs: number): string {
  const totalSecs = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatCoachLapSplit(sec: number): string {
  return Number.isFinite(sec) && sec >= 0 ? sec.toFixed(1) : '0.0';
}

async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

function buildWatchlistAthleteKey(
  meetSlug: string,
  participant: Pick<PublicMeetParticipantEntry, 'athleteName' | 'schoolName'>
): string {
  const cleanSlug = sanitizePublicMeetSlug(meetSlug) || 'meet';
  const name = participant.athleteName.trim().toLowerCase();
  const school = participant.schoolName.trim().toLowerCase();
  return `${cleanSlug}::${name}::${school}`;
}

function readStoredWatchlist(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

function writeStoredWatchlist(keys: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // ignore localStorage quota errors
  }
}

function parseSortableTimeMinutes(rawTime?: string): number {
  const clean = String(rawTime || '').trim();
  if (!clean) return Number.MAX_SAFE_INTEGER;
  const match = clean.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (!match) return Number.MAX_SAFE_INTEGER;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toLowerCase();
  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function buildVenueMapsUrl(venueName?: string, venueAddress?: string): string | null {
  const query = [venueName, venueAddress]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(', ');
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function extractRemoteMeetProgram(data: unknown): PublicMeetProgramPayload | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const candidate =
    obj.program && typeof obj.program === 'object'
      ? (obj.program as Partial<PublicMeetProgramPayload>)
      : obj.meet && typeof obj.meet === 'object'
        ? (obj.meet as Partial<PublicMeetProgramPayload>)
        : (obj as Partial<PublicMeetProgramPayload>);
  if (
    candidate &&
    typeof candidate.slug === 'string' &&
    typeof candidate.meetTitle === 'string' &&
    Array.isArray(candidate.heats)
  ) {
    return candidate as PublicMeetProgramPayload;
  }
  return null;
}

const MeetQrSvg: React.FC<{ url: string; size?: number; label: string }> = ({
  url,
  size = 196,
  label,
}) => {
  const matrix = useMemo(() => generateQrMatrix(url), [url]);
  const quiet = 4;
  const total = matrix.length + quiet * 2;
  const pathData = useMemo(() => {
    const parts: string[] = [];
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix.length; c++) {
        if (matrix[r][c]) {
          parts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
        }
      }
    }
    return parts.join('');
  }, [matrix]);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${total} ${total}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
      className="block rounded-xl bg-white p-1"
    >
      <rect width={total} height={total} fill="#FFFFFF" />
      <path d={pathData} fill="#121413" />
    </svg>
  );
};

export const PublicMeetCompanionPage: React.FC<PublicMeetCompanionPageProps> = ({
  slug,
  isDark,
  onToggleDark,
  onOpenFanStopwatch,
  onExitCompanion,
  onOpenMeetSlug,
  isAuthenticatedCoach = false,
  activeTeamId = null,
  activeTeamName = null,
}) => {
  const cleanSlug = sanitizePublicMeetSlug(slug) || 'new';
  const isNewMode = cleanSlug === 'new';

  const [program, setProgram] = useState<PublicMeetProgramPayload | null>(() => {
    if (isNewMode) return null;
    return loadLocalUniversalMeet(cleanSlug);
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (isNewMode) return false;
    return !loadLocalUniversalMeet(cleanSlug);
  });
  const [notFoundForSlug, setNotFoundForSlug] = useState<boolean>(false);
  const [showPasteStudio, setShowPasteStudio] = useState<boolean>(isNewMode);
  const [activeTab, setActiveTab] = useState<CompanionTab>('HEATS');
  const [selectedSchool, setSelectedSchool] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [delayMinutes, setDelayMinutes] = useState<number>(0);
  const manualDelayOverrideRef = useRef<boolean>(false);
  const lastRemoteDelayRef = useRef<number>(0);
  const [showMobileDelayControls, setShowMobileDelayControls] = useState<boolean>(false);
  const [expandedHeatKeys, setExpandedHeatKeys] = useState<Record<string, boolean>>({});
  const [expandAllHeatsOverride, setExpandAllHeatsOverride] = useState<boolean | null>(null);
  const [watchlistKeys, setWatchlistKeys] = useState<string[]>(() => readStoredWatchlist());
  const [recentMeets, setRecentMeets] = useState<PublicMeetProgramPayload[]>(() =>
    listLocalUniversalMeets()
  );

  // Paste Studio form state
  const [pasteMeetTitle, setPasteMeetTitle] = useState<string>('');
  const [pasteVenueName, setPasteVenueName] = useState<string>('');
  const [pasteLiveUrl, setPasteLiveUrl] = useState<string>('');
  const [pasteTimingCompany, setPasteTimingCompany] = useState<string>('');
  const [pasteRawText, setPasteRawText] = useState<string>('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  // Logistics / Share / Publish / Scoreboard / Weather / LIF / Field Pass state
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [publishNotice, setPublishNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [scoringFormat, setScoringFormat] = useState<PublicMeetScoringFormat>(
    () => program?.scoringFormat || 'INVITATIONAL_6_PLACE'
  );
  const [lightningNowMs, setLightningNowMs] = useState<number>(() => Date.now());
  const [lifRawText, setLifRawText] = useState<string>('');
  const [isPushingLif, setIsPushingLif] = useState<boolean>(false);
  const [lifNotice, setLifNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [copiedFieldPassCode, setCopiedFieldPassCode] = useState<string | null>(null);
  const [mintFieldHeatKey, setMintFieldHeatKey] = useState<string>('');
  const [isMintingFieldPass, setIsMintingFieldPass] = useState<boolean>(false);
  const [fieldPassNotice, setFieldPassNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  // Sync scoring format when a new meet loads with an explicit format
  useEffect(() => {
    if (program?.scoringFormat) {
      setScoringFormat(program.scoringFormat);
    }
  }, [program?.slug, program?.scoringFormat]);

  // 1-second live NFHS lightning shelter countdown ticker
  const lightningHoldIso =
    program?.weatherStatus?.lightningActive && program?.weatherStatus?.lightningHoldUntilIso
      ? program.weatherStatus.lightningHoldUntilIso
      : null;

  useEffect(() => {
    if (!lightningHoldIso) return;
    setLightningNowMs(Date.now());
    const id = window.setInterval(() => {
      setLightningNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [lightningHoldIso]);

  // Load meet program when slug changes
  useEffect(() => {
    setRecentMeets(listLocalUniversalMeets());
    setSelectedSchool('ALL');
    setSearchQuery('');
    setExpandedHeatKeys({});
    setExpandAllHeatsOverride(null);
    setShowMobileDelayControls(false);
    setPublishNotice(null);
    setPasteError(null);

    if (cleanSlug === 'new') {
      setProgram(null);
      setLoading(false);
      setNotFoundForSlug(false);
      setShowPasteStudio(true);
      setDelayMinutes(0);
      return;
    }

    let cancelled = false;
    const localHit = loadLocalUniversalMeet(cleanSlug);
    if (localHit) {
      setProgram(localHit);
      const initialDelay = localHit.meetDelayMinutes || 0;
      lastRemoteDelayRef.current = initialDelay;
      setDelayMinutes(initialDelay);
      setLoading(false);
      setNotFoundForSlug(false);
      setShowPasteStudio(false);
    } else {
      setProgram(null);
      setLoading(true);
      setNotFoundForSlug(false);
      setShowPasteStudio(false);
    }

    (async () => {
      try {
        const resp = await fetch(`/api/meets/public/${encodeURIComponent(cleanSlug)}`, {
          credentials: 'include',
        });
        if (!cancelled && resp.ok) {
          const data = await resp.json();
          const remoteProgram = extractRemoteMeetProgram(data);
          if (remoteProgram) {
            setProgram(remoteProgram);
            const initialDelay = remoteProgram.meetDelayMinutes || 0;
            lastRemoteDelayRef.current = initialDelay;
            setDelayMinutes(initialDelay);
            setLoading(false);
            setNotFoundForSlug(false);
            setShowPasteStudio(false);
            return;
          }
        }
      } catch {
        // Offline or network error — rely on local/sample fallback below
      }

      if (cancelled) return;
      if (localHit) {
        setLoading(false);
        return;
      }

      if (cleanSlug === 'valley-classic-2026') {
        const sample = buildSampleUniversalMeetProgram();
        setProgram(sample);
        const initialDelay = sample.meetDelayMinutes || 0;
        lastRemoteDelayRef.current = initialDelay;
        setDelayMinutes(initialDelay);
        setLoading(false);
        setNotFoundForSlug(false);
        setShowPasteStudio(false);
        return;
      }

      setProgram(null);
      setLoading(false);
      setNotFoundForSlug(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [cleanSlug]);

  // Visibility-aware 15s live polling for Lightning Holds, Delay Shifts & FinishLynx FAT updates
  useEffect(() => {
    manualDelayOverrideRef.current = false;
    lastRemoteDelayRef.current = 0;
    if (!cleanSlug || cleanSlug === 'new' || cleanSlug === 'valley-classic-2026') return;
    let active = true;
    const poll = async () => {
      if (!active || document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const resp = await fetch(`/api/meets/public/${encodeURIComponent(cleanSlug)}`, {
          credentials: 'include',
        });
        if (!active || !resp.ok) return;
        const data = await resp.json();
        const remoteProgram = extractRemoteMeetProgram(data);
        if (remoteProgram) {
          setProgram(remoteProgram);
          const nextRemoteDelay = remoteProgram.meetDelayMinutes || 0;
          if (!manualDelayOverrideRef.current || nextRemoteDelay !== lastRemoteDelayRef.current) {
            lastRemoteDelayRef.current = nextRemoteDelay;
            manualDelayOverrideRef.current = false;
            setDelayMinutes(nextRemoteDelay);
          }
        }
      } catch {
        // stay resilient offline
      }
    };
    const intervalId = window.setInterval(() => void poll(), 15_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [cleanSlug]);

  const watchlistSet = useMemo(() => new Set(watchlistKeys), [watchlistKeys]);

  const toggleFollowParticipant = useCallback(
    (participant: PublicMeetParticipantEntry) => {
      const targetSlug = program?.slug || cleanSlug;
      const key = buildWatchlistAthleteKey(targetSlug, participant);
      setWatchlistKeys((prev) => {
        const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
        writeStoredWatchlist(next);
        return next;
      });
    },
    [program?.slug, cleanSlug]
  );

  // Count unique followed athletes present in the current meet
  const followedAthleteKeysInMeet = useMemo(() => {
    if (!program) return new Set<string>();
    const present = new Set<string>();
    for (const heat of program.heats) {
      for (const p of heat.participants) {
        const key = buildWatchlistAthleteKey(program.slug, p);
        if (watchlistSet.has(key)) {
          present.add(key);
        }
      }
    }
    return present;
  }, [program, watchlistSet]);

  const followedCount = followedAthleteKeysInMeet.size;

  const filteredHeats = useMemo(() => {
    if (!program) return [];
    const q = searchQuery.trim().toLowerCase();
    const out: Array<{
      heat: PublicMeetHeatGroup;
      participants: PublicMeetParticipantEntry[];
      adjustedCallTime: string;
      adjustedStartTime: string;
    }> = [];

    for (const heat of program.heats) {
      const heatHeaderMatches =
        !q ||
        heat.eventLabel.toLowerCase().includes(q) ||
        heat.eventCode.toLowerCase().includes(q) ||
        heat.division.toLowerCase().includes(q);

      const visibleParticipants = heat.participants.filter((p) => {
        if (selectedSchool !== 'ALL' && p.schoolName !== selectedSchool) {
          return false;
        }
        if (!q) return true;
        if (heatHeaderMatches) return true;
        return (
          p.athleteName.toLowerCase().includes(q) ||
          p.schoolName.toLowerCase().includes(q) ||
          String(p.bibNumber || '').toLowerCase().includes(q) ||
          String(p.laneOrHip || '').toLowerCase().includes(q) ||
          String(p.seedMark || '').toLowerCase().includes(q)
        );
      });

      if (visibleParticipants.length > 0) {
        out.push({
          heat,
          participants: visibleParticipants,
          adjustedCallTime: applyDelayToMeetTimeString(heat.checkInCallTime, delayMinutes),
          adjustedStartTime: applyDelayToMeetTimeString(heat.eventStartTime, delayMinutes),
        });
      }
    }
    return out;
  }, [program, selectedSchool, searchQuery, delayMinutes]);

  const watchlistItinerary = useMemo(() => {
    if (!program || followedCount === 0) return [];
    const rows: Array<{
      participant: PublicMeetParticipantEntry;
      heat: PublicMeetHeatGroup;
      adjustedCallTime: string;
      adjustedStartTime: string;
      sortMinutes: number;
      heatIndex: number;
    }> = [];

    program.heats.forEach((heat, heatIndex) => {
      const adjustedCallTime = applyDelayToMeetTimeString(heat.checkInCallTime, delayMinutes);
      const adjustedStartTime = applyDelayToMeetTimeString(heat.eventStartTime, delayMinutes);
      const sortMinutes = parseSortableTimeMinutes(adjustedStartTime || heat.eventStartTime);
      for (const participant of heat.participants) {
        const key = buildWatchlistAthleteKey(program.slug, participant);
        if (watchlistSet.has(key)) {
          rows.push({
            participant,
            heat,
            adjustedCallTime,
            adjustedStartTime,
            sortMinutes,
            heatIndex,
          });
        }
      }
    });

    return rows.sort((a, b) => {
      if (a.sortMinutes !== b.sortMinutes) return a.sortMinutes - b.sortMinutes;
      if (a.heatIndex !== b.heatIndex) return a.heatIndex - b.heatIndex;
      return a.participant.athleteName.localeCompare(b.participant.athleteName);
    });
  }, [program, followedCount, watchlistSet, delayMinutes]);

  const handleTimeHeat = useCallback(
    (heat: PublicMeetHeatGroup, runners: PublicMeetParticipantEntry[], schoolFilter?: string) => {
      if (!program || runners.length === 0) return;
      const heatLabel = `${heat.isField ? 'Flight' : 'Heat'} ${heat.heatOrFlightNumber}`;
      saveFanStopwatchHeatPreset({
        meetSlug: program.slug,
        meetTitle: program.meetTitle,
        eventCode: heat.eventCode,
        eventLabel: heat.eventLabel,
        heatLabel,
        ...(schoolFilter && schoolFilter !== 'ALL' ? { schoolFilter } : {}),
        runners: runners.map((r) => ({
          name: r.athleteName,
          schoolName: r.schoolName,
          ...(r.laneOrHip ? { laneOrHip: r.laneOrHip } : {}),
          ...(r.bibNumber ? { bibNumber: r.bibNumber } : {}),
          ...(r.seedMark ? { seedMark: r.seedMark } : {}),
        })),
      });
      onOpenFanStopwatch(program.slug);
    },
    [program, onOpenFanStopwatch]
  );

  const handleBuildFromPaste = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const raw = pasteRawText.trim();
      if (!raw) {
        setPasteError('Paste a FinishLynx lynx.evt, Hy-Tek, or AthleticLIVE heat sheet to build your live companion.');
        return;
      }
      const trimmedLive = pasteLiveUrl.trim();
      if (trimmedLive && !isSafePublicHttpsUrl(trimmedLive)) {
        setPasteError('Live timing URL must be a valid public https:// link.');
        return;
      }
      try {
        const built = parseUniversalMeetProgram(raw, {
          ...(pasteMeetTitle.trim() ? { meetTitle: pasteMeetTitle.trim() } : {}),
          ...(pasteVenueName.trim() ? { venueName: pasteVenueName.trim() } : {}),
          ...(trimmedLive ? { liveResultsUrl: trimmedLive } : {}),
          ...(pasteTimingCompany.trim() ? { timingCompanyName: pasteTimingCompany.trim() } : {}),
        });
        if (!built.heats.length) {
          setPasteError('Could not detect heats or athletes from that text. Try pasting lines with event headers and athlete/school rows, or load the 4-School Sample Invite.');
          return;
        }
        saveLocalUniversalMeet(built);
        setRecentMeets(listLocalUniversalMeets());
        setProgram(built);
        setDelayMinutes(built.meetDelayMinutes || 0);
        setSelectedSchool('ALL');
        setSearchQuery('');
        setActiveTab('HEATS');
        setShowPasteStudio(false);
        setNotFoundForSlug(false);
        setPasteError(null);
        onOpenMeetSlug(built.slug);
      } catch {
        setPasteError('Unable to parse heat sheet text. Please check the format or try the sample invite.');
      }
    },
    [pasteRawText, pasteMeetTitle, pasteVenueName, pasteLiveUrl, pasteTimingCompany, onOpenMeetSlug]
  );

  const handleLoadSampleMeet = useCallback(() => {
    const sample = buildSampleUniversalMeetProgram();
    saveLocalUniversalMeet(sample);
    setRecentMeets(listLocalUniversalMeets());
    setProgram(sample);
    setDelayMinutes(sample.meetDelayMinutes || 0);
    setSelectedSchool('ALL');
    setSearchQuery('');
    setActiveTab('HEATS');
    setShowPasteStudio(false);
    setNotFoundForSlug(false);
    setPasteError(null);
    onOpenMeetSlug(sample.slug);
  }, [onOpenMeetSlug]);

  const shareUrl = useMemo(
    () => buildPublicMeetCompanionUrl(program?.slug || cleanSlug),
    [program?.slug, cleanSlug]
  );

  const handleCopyMeetLink = useCallback(async () => {
    await copyTextToClipboard(shareUrl);
    setCopiedLink(true);
    setShareFeedback('Meet link copied to clipboard.');
    window.setTimeout(() => {
      setCopiedLink(false);
      setShareFeedback(null);
    }, 2400);
  }, [shareUrl]);

  const handleShareMeet = useCallback(async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && program) {
      try {
        await navigator.share({
          title: `${program.meetTitle} — MeetReady Meet Companion`,
          text: `Live heat sheets, rolling delay clock, and personal watchlist for ${program.meetTitle}. Zero login required.`,
          url: shareUrl,
        });
        return;
      } catch {
        // User canceled or Web Share unavailable — fall back to copy
      }
    }
    await handleCopyMeetLink();
  }, [program, shareUrl, handleCopyMeetLink]);

  const handlePrintGatePoster = useCallback(() => {
    if (!program || typeof window === 'undefined') return;
    const qrMarkup = generateQrCodeSvgMarkup(shareUrl, '#121413', 280);
    const html = `<!doctype html><html><head><title>${escapeHtml(program.meetTitle)} — Stadium Gate QR Poster</title><style>body{font-family:system-ui,-apple-system,sans-serif;background:#F6F3EC;color:#121413;margin:0;padding:32px;display:flex;justify-content:center}main{max-width:640px;width:100%;background:#FFFFFF;border:3px solid #121413;border-radius:16px;padding:36px;text-align:center}.kicker{font-family:ui-monospace,SFMono-Regular,monospace;font-size:13px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#B83A24;margin-bottom:8px}h1{font-size:34px;line-height:1.1;margin:0 0 10px}.meta{font-family:ui-monospace,SFMono-Regular,monospace;font-size:15px;color:#57544D;margin-bottom:24px}.qr{display:inline-block;padding:18px;background:#FFFFFF;border:2px solid #CFC9BC;border-radius:14px;margin-bottom:18px}.url{font-family:ui-monospace,SFMono-Regular,monospace;font-size:14px;font-weight:700;color:#121413;word-break:break-all;margin-bottom:20px}.bullets{text-align:left;background:#F6F3EC;border-radius:10px;padding:16px 20px;font-size:14px;line-height:1.6}.foot{margin-top:20px;font-size:12px;color:#57544D}.no-print{margin-bottom:16px}@media print{.no-print{display:none!important}body{background:#FFFFFF;padding:0}}</style></head><body><main><div class="no-print"><button type="button" onclick="window.print()" style="padding:10px 18px;font-weight:700;border-radius:8px;border:none;background:#B83A24;color:#FFFFFF;cursor:pointer;">Print Stadium Gate Poster</button></div><div class="kicker">MeetReady · Universal Meet Companion</div><h1>${escapeHtml(program.meetTitle)}</h1><div class="meta">${escapeHtml(program.meetDate)}${program.venueName ? ` · ${escapeHtml(program.venueName)}` : ''}</div><div class="qr">${qrMarkup}</div><div class="url">${escapeHtml(shareUrl)}</div><div class="bullets"><strong>Scan for Instant Meet Day Access (Zero Login):</strong><br/>• Filter heats &amp; flights by any attending school<br/>• Star athletes to build your personal itinerary<br/>• Live rolling delay call-time calculator &amp; unofficial lap stopwatch</div><div class="foot">Powered by MeetReady · Unofficial hand-timed splits never overwrite Official FAT results</div></main></body></html>`;
    const win = window.open('', '_blank', 'width=760,height=900');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      try {
        win.opener = null;
        win.focus();
        win.print();
      } catch {
        // ignore focus/print errors in headless browsers
      }
    } else {
      window.print();
    }
  }, [program, shareUrl]);

  const handlePublishLiveMeet = useCallback(async () => {
    if (!program || !isAuthenticatedCoach || !activeTeamId) return;
    setIsPublishing(true);
    setPublishNotice(null);
    try {
      const resp = await fetch('/api/meets/public/publish', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getSavedIntervalsHeaders(),
        },
        body: JSON.stringify({
          ...program,
          meetDelayMinutes: delayMinutes,
          teamId: activeTeamId,
          ...(activeTeamName && !program.hostTeamName ? { hostTeamName: activeTeamName } : {}),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setPublishNotice({
          tone: 'error',
          text:
            typeof data?.error === 'string'
              ? data.error
              : 'Could not publish this meet link right now. Your local link still works on this device.',
        });
        return;
      }
      const publishedProgram = extractRemoteMeetProgram(data) || {
        ...program,
        slug:
          typeof data?.slug === 'string' && data.slug.trim()
            ? sanitizePublicMeetSlug(data.slug) || program.slug
            : program.slug,
        sourceKind: 'HOST_PUBLISHED' as const,
      };
      saveLocalUniversalMeet(publishedProgram);
      setProgram(publishedProgram);
      setRecentMeets(listLocalUniversalMeets());
      setPublishNotice({
        tone: 'ok',
        text: `Published live at /meet/${publishedProgram.slug} — ready for Stadium Gate QR & visiting coaches.`,
      });
      if (publishedProgram.slug !== cleanSlug) {
        onOpenMeetSlug(publishedProgram.slug);
      }
    } catch {
      setPublishNotice({
        tone: 'error',
        text: 'Network error while publishing. Please try again when back online.',
      });
    } finally {
      setIsPublishing(false);
    }
  }, [program, isAuthenticatedCoach, activeTeamId, activeTeamName, delayMinutes, cleanSlug, onOpenMeetSlug]);

  const scoreboard = useMemo(
    () => (program ? computeMeetTeamScoreboard(program, scoringFormat) : null),
    [program, scoringFormat]
  );

  const weatherEval = useMemo(() => {
    if (!program?.weatherStatus) return null;
    return evaluateStadiumThermalAndWind({
      tempF: program.weatherStatus.tempF,
      dewPointF: program.weatherStatus.dewPointF,
      windMps: program.weatherStatus.windMps,
    });
  }, [program?.weatherStatus]);

  const lightningRemainingMs = useMemo(() => {
    if (!lightningHoldIso) return 0;
    const untilMs = Date.parse(lightningHoldIso);
    if (!Number.isFinite(untilMs)) return 0;
    return Math.max(0, untilMs - lightningNowMs);
  }, [lightningHoldIso, lightningNowMs]);

  const fieldHeats = useMemo(
    () => (program?.heats || []).filter((h) => h.isField),
    [program?.heats]
  );

  useEffect(() => {
    if (fieldHeats.length > 0 && !fieldHeats.some((h) => h.heatKey === mintFieldHeatKey)) {
      setMintFieldHeatKey(fieldHeats[0].heatKey);
    }
  }, [fieldHeats, mintFieldHeatKey]);

  const handleMergeLifText = useCallback(
    async (rawLif: string, fileName?: string) => {
      if (!program) return;
      const trimmed = rawLif.trim();
      if (!trimmed) {
        setLifNotice({ tone: 'error', text: 'Paste FinishLynx .lif text or drop a .lif file first.' });
        return;
      }
      const parsed = parseFinishLynxLif(trimmed);
      if (parsed.rows.length === 0) {
        setLifNotice({ tone: 'error', text: 'No FinishLynx result rows detected. Include an event header line and result rows.' });
        return;
      }

      const merged = mergeFinishLynxLifIntoMeet(program, parsed);
      saveLocalUniversalMeet(merged);
      setProgram(merged);
      setRecentMeets(listLocalUniversalMeets());

      if (isAuthenticatedCoach && program.sourceKind === 'HOST_PUBLISHED') {
        setIsPushingLif(true);
        try {
          const resp = await fetch(`/api/meets/public/${encodeURIComponent(program.slug)}/timer-pulse`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', ...getSavedIntervalsHeaders() },
            body: JSON.stringify({ rawLifText: trimmed, ...(fileName ? { fileName } : {}) }),
          });
          const data = await resp.json().catch(() => ({}));
          if (resp.ok) {
            const remote = extractRemoteMeetProgram(data);
            if (remote) {
              saveLocalUniversalMeet(remote);
              setProgram(remote);
            }
            setLifNotice({
              tone: 'ok',
              text: `Official FAT pushed live (${parsed.eventLabel} Heat ${parsed.heatNumber} · ${parsed.rows.length} marks) — Scoreboard updated ✓`,
            });
            setLifRawText('');
            return;
          }
        } catch {
          // Local merge already succeeded
        } finally {
          setIsPushingLif(false);
        }
      }

      setLifNotice({
        tone: 'ok',
        text: `Merged ${parsed.rows.length} Official FAT marks (${parsed.eventLabel} Heat ${parsed.heatNumber}) — Heats & Scoreboard updated locally ✓`,
      });
      setLifRawText('');
    },
    [program, isAuthenticatedCoach]
  );

  const handleLifFileUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        setLifRawText(text);
        await handleMergeLifText(text, file.name);
      } catch {
        setLifNotice({ tone: 'error', text: 'Could not read that .lif file.' });
      }
    },
    [handleMergeLifText]
  );

  const handleCopyFieldPassLink = useCallback(async (passCode: string) => {
    await copyTextToClipboard(buildFieldOfficialPassUrl(passCode));
    setCopiedFieldPassCode(passCode);
    window.setTimeout(() => setCopiedFieldPassCode(null), 2000);
  }, []);

  const handleMintFieldPassFromCompanion = useCallback(async () => {
    if (!program || !isAuthenticatedCoach || !activeTeamId) return;
    const heat = fieldHeats.find((h) => h.heatKey === mintFieldHeatKey) || fieldHeats[0];
    if (!heat) return;

    setIsMintingFieldPass(true);
    setFieldPassNotice(null);
    const isVertical = /^(?:hj|pv)$/i.test(heat.eventCode);
    try {
      const resp = await fetch(`/api/meets/public/${encodeURIComponent(program.slug)}/field-passes`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getSavedIntervalsHeaders() },
        body: JSON.stringify({ heatKey: heat.heatKey }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        passCode?: string;
        pass?: PublicFieldOfficialPassPayload;
        error?: string;
      };
      if (!resp.ok) {
        setFieldPassNotice({ tone: 'error', text: data.error || 'Could not mint volunteer field pass (publish meet first).' });
        return;
      }
      const code = data.pass?.passCode || data.passCode;
      if (code) {
        const minted: PublicFieldOfficialPassSummary = {
          passCode: code,
          eventCode: data.pass?.eventCode || heat.eventCode,
          eventLabel: data.pass?.eventLabel || heat.eventLabel,
          division: data.pass?.division || heat.division,
          flightNumber: data.pass?.flightNumber || heat.heatOrFlightNumber,
          isVertical: data.pass?.isVertical ?? isVertical,
          requirePin: data.pass?.requirePin ?? false,
          athleteCount: data.pass?.athletes?.length || heat.participants.length,
          markedCount: data.pass?.athletes?.filter((a) => (a.attempts || []).length > 0).length || 0,
          updatedAt: data.pass?.updatedAt || new Date().toISOString(),
        };
        const nextPasses = [minted, ...(program.activeFieldPasses || []).filter((fp) => fp.passCode !== code)];
        const updated = { ...program, activeFieldPasses: nextPasses };
        saveLocalUniversalMeet(updated);
        setProgram(updated);
      }
      setFieldPassNotice({ tone: 'ok', text: `Minted volunteer field pass for ${heat.eventLabel} Flight ${heat.heatOrFlightNumber} ✓` });
    } catch {
      setFieldPassNotice({ tone: 'error', text: 'Network error while minting field pass.' });
    } finally {
      setIsMintingFieldPass(false);
    }
  }, [program, isAuthenticatedCoach, activeTeamId, fieldHeats, mintFieldHeatKey]);

  const venueMapsUrl = program ? buildVenueMapsUrl(program.venueName, program.venueAddress) : null;
  const hasSafeLiveResultsUrl = Boolean(program?.liveResultsUrl && isSafePublicHttpsUrl(program.liveResultsUrl));

  // Canonical surface classes (Stadium Chalk / Track Asphalt — zero backdrop-blur)
  const pageBg = isDark ? 'bg-[#121413] text-[#F6F3EC]' : 'bg-[#F6F3EC] text-[#121413]';
  const headerBg = isDark ? 'bg-[#161917] border-[#2C312E]' : 'bg-[#FAF8F4] border-[#CFC9BC]';
  const cardBg = isDark ? 'bg-[#1A1D1B]' : 'bg-[#FFFFFF]';
  const insetBg = isDark ? 'bg-[#151816]' : 'bg-[#EDE9DF]';
  const mutedText = isDark ? 'text-[#A39E93]' : 'text-[#57544D]';
  const secondaryText = isDark ? 'text-[#D6D1C7]' : 'text-[#2C2A26]';
  const btnSurface = isDark
    ? 'bg-[#1A1D1B] text-[#D6D1C7] hover:bg-[#242826]'
    : 'bg-[#FFFFFF] text-[#2C2A26] hover:bg-[#EDE9DF]';
  const inputClasses = isDark
    ? 'bg-[#121413] border-[#2C312E] text-[#F6F3EC] placeholder:text-[#A39E93] focus:border-[#D8FF2A]'
    : 'bg-[#FFFFFF] border-[#CFC9BC] text-[#121413] placeholder:text-[#57544D] focus:border-[#B83A24]';

  return (
    <div
      data-testid="public-meet-companion-page"
      className={`min-h-screen flex flex-col ${pageBg}`}
    >
      {/* Top Bar */}
      <header className={`sticky top-0 z-30 border-b ${headerBg}`}>
        <div className="max-w-[1140px] mx-auto px-3 sm:px-5 py-2 sm:py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <AeroPulseLogo size="sm" surface={isDark ? 'on-dark' : 'on-light'} />
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold uppercase tracking-wider ${
                isDark
                  ? 'bg-[#1A1D1B] text-[#D6D1C7]'
                  : 'bg-[#EDE9DF] text-[#2C2A26]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full bg-[#D8FF2A]"
                aria-hidden="true"
              />
              Universal Meet Companion
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPasteStudio((prev) => !prev)}
              aria-pressed={showPasteStudio}
              className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                showPasteStudio ? 'bg-[#B83A24] text-white' : btnSurface
              }`}
            >
              <ClipboardPaste className="w-4 h-4 shrink-0" />
              <span>Paste Heat Sheet</span>
            </button>

            <button
              type="button"
              data-testid="meet-companion-sun-mode-toggle"
              aria-pressed={!isDark}
              onClick={onToggleDark}
              aria-label={isDark ? 'Switch to light theme (Sun mode)' : 'Switch to dark theme (Night mode)'}
              className={`min-h-[44px] px-3.5 py-2 border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isDark
                  ? 'border-[#2C312E] bg-[#1A1D1B] text-[#F6F3EC] hover:border-[#D8FF2A]'
                  : 'border-[#121413] bg-[#121413] text-[#F6F3EC]'
              }`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{isDark ? 'Sun mode' : 'Night mode'}</span>
            </button>

            <button
              type="button"
              onClick={onExitCompanion}
              className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${btnSurface}`}
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Home</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1140px] mx-auto px-3 sm:px-5 py-3 sm:py-5 space-y-3 sm:space-y-4">
        {/* 30-Second Paste Studio */}
        {showPasteStudio && (
          <section
            data-testid="meet-paste-studio"
            className={`rounded-2xl p-4 sm:p-6 space-y-4 ${cardBg}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#B83A24] dark:text-[#F07A65]">
                  30-Second Zero-Login Setup
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  Paste Any Heat Sheet to Launch Meet Companion
                </h1>
                <p className={`text-sm ${mutedText}`}>
                  Drop FinishLynx <code className="font-mono">lynx.evt</code>, Hy-Tek, or AthleticLIVE text to get instant school filters, rolling delay times, personal watchlists, and 1-tap heat timing.
                </p>
              </div>
              {program && (
                <button
                  type="button"
                  onClick={() => setShowPasteStudio(false)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    isDark
                      ? 'bg-[#151816] text-[#F6F3EC]'
                      : 'bg-[#EDE9DF] text-[#121413]'
                  }`}
                >
                  <X className="w-4 h-4" />
                  <span>Back to Meet</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="meet-load-sample-btn"
                onClick={handleLoadSampleMeet}
                className="min-h-[44px] px-4 py-2.5 rounded-full text-sm font-bold inline-flex items-center gap-2 bg-[#1E4D36] hover:bg-[#163A28] text-white transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Load Sample 4-School Invite</span>
              </button>
              <span className={`text-xs font-mono ${mutedText}`}>
                Works 100% offline · Saved locally on this device
              </span>
            </div>

            <form onSubmit={handleBuildFromPaste} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {([
                  ['Meet Title', 'text', pasteMeetTitle, setPasteMeetTitle, 'e.g. Valley Classic Invitational'],
                  ['Venue Name', 'text', pasteVenueName, setPasteVenueName, 'e.g. Valley Stadium Track'],
                  ['Live Timing URL (Optional)', 'url', pasteLiveUrl, setPasteLiveUrl, 'https://live.athletic.net/meets/...'],
                  ['Timing Company Name (Optional)', 'text', pasteTimingCompany, setPasteTimingCompany, 'e.g. Finished Results, AthleticLIVE'],
                ] as const).map(([label, type, val, setter, ph]) => (
                  <label key={label} className="block space-y-1">
                    <span className={`text-xs font-mono font-semibold uppercase tracking-wider ${secondaryText}`}>{label}</span>
                    <input
                      type={type}
                      value={val}
                      onChange={(e) => setter(e.target.value)}
                      placeholder={ph}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-[10px] border text-sm outline-none ${inputClasses}`}
                    />
                  </label>
                ))}
              </div>

              <label className="block space-y-1">
                <span className={`text-xs font-mono font-semibold uppercase tracking-wider ${secondaryText}`}>
                  Heat Sheet / Start List (FinishLynx lynx.evt, Hy-Tek, or AthleticLIVE)
                </span>
                <textarea
                  data-testid="meet-paste-textarea"
                  rows={8}
                  value={pasteRawText}
                  onChange={(e) => setPasteRawText(e.target.value)}
                  placeholder={`Paste heat sheet text here, for example:\nEvent 1 Girls 1600 Meter Run Varsity\nHeat 1 (10:15 AM)\n1  104  Maya Chen  Willow Glen HS  5:12.40\n2  211  Elena Torres  Northview HS  5:14.10`}
                  className={`w-full p-3 rounded-[10px] border text-sm font-mono outline-none ${inputClasses}`}
                />
              </label>

              {pasteError && (
                <div
                  role="alert"
                  className="rounded-2xl px-3.5 py-2.5 text-sm font-semibold bg-[#FDF0ED] text-[#8F2A18]"
                >
                  {pasteError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  data-testid="meet-build-btn"
                  className="min-h-[44px] px-5 py-2.5 rounded-full text-sm font-bold inline-flex items-center gap-2 bg-[#B83A24] hover:bg-[#9E2E1A] text-white transition-colors cursor-pointer"
                >
                  <Flag className="w-4 h-4 shrink-0" />
                  <span>Build Live Meet Companion</span>
                </button>
              </div>
            </form>

            {recentMeets.length > 0 && (
              <div className={`pt-4 border-t ${isDark ? 'border-[#2C312E]' : 'border-[#CFC9BC]'} space-y-2.5`}>
                <h2 className={`text-xs font-mono font-semibold uppercase tracking-wider ${mutedText}`}>
                  Recent Local Meets on This Device
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {recentMeets.map((item) => (
                    <button
                      key={item.slug}
                      type="button"
                      onClick={() => {
                        setShowPasteStudio(false);
                        onOpenMeetSlug(item.slug);
                      }}
                      className={`min-h-[44px] text-left p-3.5 rounded-2xl transition-colors cursor-pointer flex items-center justify-between gap-2 ${insetBg} hover:opacity-90`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{item.meetTitle}</div>
                        <div className={`text-xs font-mono tabular-nums ${mutedText}`}>
                          {item.meetDate} · {item.schools.length} schools · {item.heats.length} heats
                        </div>
                      </div>
                      <ArrowUpRight className="w-4 h-4 shrink-0 text-[#B83A24] dark:text-[#F07A65]" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Loading State */}
        {!showPasteStudio && loading && (
          <section className={`rounded-2xl p-8 text-center space-y-2 ${cardBg}`}>
            <p className="text-sm font-mono font-semibold">Loading MeetReady Meet Companion…</p>
            <p className={`text-xs ${mutedText}`}>Checking local offline cache &amp; live meet program.</p>
          </section>
        )}

        {/* Not Found Empty State */}
        {!showPasteStudio && !loading && notFoundForSlug && !program && (
          <section className={`rounded-2xl p-6 sm:p-8 space-y-4 ${cardBg}`}>
            <div className="space-y-1.5">
              <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#B83A24] dark:text-[#F07A65]">
                Meet Not Published Yet
              </p>
              <h1 className="text-2xl font-extrabold tracking-tight">
                No program found for <span className="font-mono">/meet/{cleanSlug}</span>
              </h1>
              <p className={`text-sm ${secondaryText}`}>
                Paste this meet&rsquo;s heat sheet right now in 30 seconds — zero login required — or explore the sample 4-school invitational.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setShowPasteStudio(true)}
                className="min-h-[44px] px-4 py-2.5 rounded-full text-sm font-bold inline-flex items-center gap-2 bg-[#B83A24] hover:bg-[#9E2E1A] text-white cursor-pointer"
              >
                <ClipboardPaste className="w-4 h-4" />
                <span>Paste Heat Sheet (30s)</span>
              </button>
              <button
                type="button"
                data-testid="meet-load-sample-btn"
                onClick={handleLoadSampleMeet}
                className="min-h-[44px] px-4 py-2.5 rounded-full text-sm font-bold inline-flex items-center gap-2 bg-[#1E4D36] hover:bg-[#163A28] text-white cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Load Sample 4-School Invite</span>
              </button>
            </div>
          </section>
        )}

        {/* Main Meet Program Experience */}
        {!showPasteStudio && program && (
          <>
            {/* Meet Masthead & Live Ticker */}
            <section className={`rounded-2xl p-3.5 sm:p-5 space-y-2.5 sm:space-y-3.5 ${cardBg}`}>
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-2xs sm:text-xs font-mono font-semibold tabular-nums ${
                        isDark
                          ? 'bg-[#151816] text-[#D6D1C7]'
                          : 'bg-[#EDE9DF] text-[#2C2A26]'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      {program.meetDate}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-2xs sm:text-xs font-mono font-semibold tabular-nums ${mutedText}`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      {program.schools.length} schools · {program.participantCount} entries
                    </span>
                  </div>

                  <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                    {program.meetTitle}
                  </h1>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs sm:text-sm">
                    {venueMapsUrl && (
                      <a
                        href={venueMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mr-action-quiet rounded-full inline-flex items-center gap-1.5 font-medium text-[#B83A24] dark:text-[#F07A65] min-h-[44px] sm:min-h-[36px] px-3 py-1"
                      >
                        <MapPin className="w-4 h-4 shrink-0" />
                        <span>
                          {program.venueName || program.venueAddress}
                          {program.venueName && program.venueAddress
                            ? ` · ${program.venueAddress}`
                            : ''}
                        </span>
                      </a>
                    )}
                    {program.hostTeamName && (
                      <span className={`text-xs font-mono ${mutedText}`}>
                        Hosted by {program.hostTeamName}
                      </span>
                    )}
                  </div>
                </div>

                {hasSafeLiveResultsUrl && program.liveResultsUrl && (
                  <a
                    href={program.liveResultsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 bg-[#1E4D36] hover:bg-[#163A28] text-white transition-colors"
                  >
                    <span>
                      Official Live Results
                      {program.timingCompanyName ? ` by ${program.timingCompanyName}` : ''}
                    </span>
                    <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </a>
                )}
              </div>

              {/* Live 30:00 NFHS Lightning Countdown / Heat Abort Banners + Single 4-Column Scoreboard Strip */}
              <div data-testid="meet-weather-banner" className="space-y-1.5">
                {program.weatherStatus && weatherEval && (
                  <>
                    {program.weatherStatus.lightningActive && (
                      <div
                        role="alert"
                        data-testid="meet-lightning-countdown"
                        className="px-3.5 py-2 bg-[#B83A24] text-white flex flex-wrap items-center justify-between gap-2 tabular-nums"
                      >
                        <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold tracking-wide">
                          <Zap className="w-4 h-4 shrink-0 text-[#D8FF2A]" aria-hidden="true" />
                          <span>
                            {lightningRemainingMs > 0
                              ? `LIGHTNING SHELTER · ${formatCountdownMmSs(lightningRemainingMs)} TO ALL-CLEAR`
                              : 'LIGHTNING HOLD · AWAITING DIRECTOR ALL-CLEAR'}
                          </span>
                        </div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#F6F3EC]">
                          NFHS 30:00 Rule
                        </span>
                      </div>
                    )}

                    {weatherEval.thermalAdvisory === 'HEAT_ABORT' && (
                      <div
                        role="alert"
                        data-testid="meet-heat-abort-banner"
                        className="px-3.5 py-2 bg-[#8F2414] text-white flex flex-wrap items-center justify-between gap-2 text-xs font-bold"
                      >
                        <span>
                          HEAT ABORT ADVISORY (T+Dew {weatherEval.thermalSum}) · Pause distance heats &amp; enforce mandatory cooling / hydration breaks.
                        </span>
                      </div>
                    )}
                  </>
                )}

              {/* Single 4-Column Scoreboard Hairline Strip (Concept 03) */}
              <div
                data-testid="meet-scoreboard-strip"
                className={`grid grid-cols-2 lg:grid-cols-4 border-t-2 border-b ${
                  isDark
                    ? 'border-t-[#F6F3EC] border-b-[#2C312E]'
                    : 'border-t-[#121413] border-b-[#CFC9BC]'
                }`}
              >
                <div
                  className={`py-3 pr-3 border-r border-b lg:border-b-0 ${
                    isDark ? 'border-[#2C312E]' : 'border-[#CFC9BC]'
                  }`}
                >
                  <div className={`text-[12px] flex items-center gap-1.5 ${mutedText}`}>
                    <i className={`w-2 h-2 inline-block ${isDark ? 'bg-[#D8FF2A]' : 'bg-[#B83A24]'}`} aria-hidden="true" />
                    Now on track
                  </div>
                  <div className="text-[15px] font-bold mt-0.5 truncate">
                    {program.nowOnTrackLabel || 'See schedule below'}
                  </div>
                </div>

                <div
                  className={`py-3 pl-3 lg:px-3.5 lg:border-r border-b lg:border-b-0 ${
                    isDark ? 'border-[#2C312E]' : 'border-[#CFC9BC]'
                  }`}
                >
                  <div className={`text-[12px] ${mutedText}`}>First call</div>
                  <div className="text-[15px] font-bold mt-0.5 truncate">
                    {program.firstCallLabel || 'Check paddock board'}
                  </div>
                </div>

                <div
                  className={`py-3 pr-3 lg:px-3.5 border-r tabular-nums ${
                    isDark ? 'border-[#2C312E]' : 'border-[#CFC9BC]'
                  }`}
                >
                  <div className={`text-[12px] ${mutedText}`}>Conditions</div>
                  <div className="text-[15px] font-bold mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    {weatherEval?.tempF !== undefined ? (
                      <span>{weatherEval.tempF}°F</span>
                    ) : (
                      <span>Clear</span>
                    )}
                    {weatherEval?.windMps !== undefined && (
                      <span>
                        {formatWindMps(weatherEval.windMps)} m/s{' '}
                        <span
                          className={`text-[11px] font-extrabold uppercase ${
                            weatherEval.isWindLegal
                              ? isDark
                                ? 'text-[#86EFAC]'
                                : 'text-[#1E4D36]'
                              : isDark
                                ? 'text-[#F07A65]'
                                : 'text-[#B83A24]'
                          }`}
                        >
                          {weatherEval.isWindLegal ? 'LEGAL' : 'Wind-Aided'}
                        </span>
                      </span>
                    )}
                    {weatherEval?.thermalSum !== undefined && (
                      <span className={`text-[12px] font-semibold whitespace-nowrap ${mutedText}`}>
                        T+Dew {weatherEval.thermalSum}
                      </span>
                    )}
                  </div>
                </div>

                <div className="py-3 pl-3 lg:pl-3.5 tabular-nums">
                  <div className={`text-[12px] ${mutedText}`}>Schedule</div>
                  <div className="text-[15px] font-bold mt-0.5">
                    {delayMinutes > 0 ? `+${delayMinutes} min Adjusted` : 'On time'}
                  </div>
                </div>
              </div>
              </div>

              {/* Interactive Rolling Delay Shift Bar (1-tap collapsible on mobile, always open on sm:+) */}
              <div
                data-testid="meet-delay-selector"
                className={`rounded-2xl p-2.5 sm:p-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 ${insetBg}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="hidden sm:flex items-center gap-2">
                    <Clock className="w-4 h-4 shrink-0 text-[#B83A24] dark:text-[#F07A65]" />
                    <span className="text-xs font-mono font-bold uppercase tracking-wider">
                      Rolling Schedule Shift
                    </span>
                    {delayMinutes > 0 && (
                      <span className="text-xs font-mono font-bold tabular-nums px-2.5 py-0.5 rounded-full bg-[#B83A24] text-white">
                        +{delayMinutes}m applied
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    data-testid="meet-mobile-delay-toggle"
                    aria-expanded={showMobileDelayControls}
                    onClick={() => setShowMobileDelayControls((prev) => !prev)}
                    className={`sm:hidden w-full min-h-[44px] px-3.5 py-2 rounded-full text-xs font-mono font-bold tabular-nums inline-flex items-center justify-between gap-2 cursor-pointer ${btnSurface}`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 shrink-0 text-[#B83A24] dark:text-[#F07A65]" />
                      <span>
                        Delay: {delayMinutes > 0 ? `+${delayMinutes}m` : 'On Time'} ·{' '}
                        {showMobileDelayControls ? 'Done' : 'Adjust'}
                      </span>
                    </span>
                    {showMobileDelayControls ? (
                      <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div
                  className={`${
                    showMobileDelayControls ? 'flex' : 'hidden sm:flex'
                  } mr-pill-group flex-wrap items-center gap-1`}
                  role="group"
                  aria-label="Meet delay adjustment"
                >
                  {DELAY_PRESETS_MINUTES.map((mins) => {
                    const active = delayMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          manualDelayOverrideRef.current = true;
                          setDelayMinutes(mins);
                        }}
                        className={`mr-pill-btn min-h-[44px] sm:min-h-[34px] px-3 text-xs font-mono font-bold tabular-nums transition-colors cursor-pointer ${
                          active ? 'is-active' : 'text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        {mins === 0 ? 'On Time (0m)' : `+${mins}m`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 4 Clean Section Tabs */}
            <nav aria-label="Meet companion sections" className="mr-pill-group w-full flex overflow-x-auto sm:grid sm:grid-cols-4 gap-1" role="tablist">
              {([
                { id: 'HEATS', testId: 'meet-tab-heats', label: 'Heats & Flights' },
                { id: 'SCOREBOARD', testId: 'meet-tab-scoreboard', label: 'Scoreboard', icon: true },
                { id: 'WATCHLIST', testId: 'meet-tab-watchlist', label: `My Watchlist (${followedCount})`, mono: true },
                { id: 'LOGISTICS', testId: 'meet-tab-logistics', label: 'Logistics & Gate QR' },
              ] as const).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    data-testid={tab.testId}
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`mr-pill-btn shrink-0 whitespace-nowrap min-h-[44px] px-3 py-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                      'mono' in tab && tab.mono ? 'font-mono tabular-nums ' : ''
                    }${active ? 'is-active' : 'text-ap-ink dark:text-ap-chalk'}`}
                  >
                    {'icon' in tab && tab.icon && <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* TAB 1: Heats & Flights */}
            {activeTab === 'HEATS' && (
              <section className="space-y-4">
                {/* Concept 03 Spotlight + Mondo Clay Shareable Split Poster Card */}
                {(() => {
                  const firstHeatObj = filteredHeats[0];
                  const topAth = firstHeatObj?.participants?.[0];
                  const rawMark = topAth?.officialResult || topAth?.seedMark;
                  if (!firstHeatObj || !topAth || !rawMark) return null;
                  const latestCoachSplit =
                    topAth.coachSplits && topAth.coachSplits.length > 0
                      ? topAth.coachSplits[topAth.coachSplits.length - 1]
                      : null;
                  const realCoachSplits =
                    latestCoachSplit && latestCoachSplit.lapSplitsSecs.length >= 2
                      ? latestCoachSplit.lapSplitsSecs.filter(
                          (s) => typeof s === 'number' && Number.isFinite(s) && s > 0
                        )
                      : undefined;
                  const spotlight: MeetSpotlightData = {
                    meetTitle: program.meetTitle,
                    venueLabel: program.venueName || program.hostTeamName,
                    eventTitle: firstHeatObj.heat.eventLabel,
                    athleteName: topAth.athleteName,
                    schoolName: topAth.schoolName,
                    laneOrBib: topAth.laneOrHip
                      ? /^(?:lane|box|hip|alley)/i.test(topAth.laneOrHip)
                        ? topAth.laneOrHip
                        : `Lane ${topAth.laneOrHip}`
                      : undefined,
                    finishMark: rawMark,
                    placeLabel: topAth.placeNumeric
                      ? `${formatOrdinalPlace(topAth.placeNumeric)} place`
                      : topAth.place || undefined,
                    isOfficialFat: Boolean(topAth.officialResult),
                    windMps: weatherEval?.windMps,
                    isWindLegal: weatherEval?.isWindLegal,
                    lapSplitsSecs:
                      realCoachSplits && realCoachSplits.length >= 2 ? realCoachSplits : undefined,
                    deltaNote: topAth.officialResult
                      ? topAth.placeNumeric === 1
                        ? 'Heat leader · Official FAT'
                        : 'Official FAT result'
                      : `Seed mark · ${firstHeatObj.adjustedStartTime || 'Scheduled'}`,
                  };
                  return (
                    <MeetCompanionSpotlightAndPoster
                      spotlight={spotlight}
                      isDark={isDark}
                      onOpenBleacherStopwatch={() => handleTimeHeat(firstHeatObj.heat, firstHeatObj.participants)}
                    />
                  );
                })()}

                {/* School Filter Strip + Search Input */}
                <div className={`rounded-2xl p-3.5 sm:p-4 space-y-3 ${cardBg}`}>
                  <div className="flex flex-nowrap overflow-x-auto sm:flex-wrap items-center gap-2 pb-1 sm:pb-0" role="group" aria-label="Filter by attending school">
                    <button
                      type="button"
                      aria-pressed={selectedSchool === 'ALL'}
                      onClick={() => setSelectedSchool('ALL')}
                      className={`shrink-0 whitespace-nowrap min-h-[44px] px-3.5 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                        selectedSchool === 'ALL'
                          ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                          : isDark
                            ? 'bg-[#151816] text-[#D6D1C7] hover:bg-[#242826]'
                            : 'bg-[#EDE9DF] text-[#2C2A26] hover:bg-[#E3DFD3]'
                      }`}
                    >
                      All Schools ({program.schools.length})
                    </button>

                    {program.schools.map((school) => {
                      const active = selectedSchool === school;
                      return (
                        <button
                          key={school}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedSchool(active ? 'ALL' : school)}
                          className={`shrink-0 whitespace-nowrap min-h-[44px] px-3.5 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1E4D36] text-white'
                              : isDark
                                ? 'bg-[#151816] text-[#D6D1C7] hover:bg-[#242826]'
                                : 'bg-[#EDE9DF] text-[#2C2A26] hover:bg-[#E3DFD3]'
                          }`}
                        >
                          {school}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative">
                    <Search
                      className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${mutedText}`}
                    />
                    <input
                      type="search"
                      data-testid="meet-search-input"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search athlete, event, or bib…"
                      aria-label="Search athlete, event, school, or bib number"
                      className={`w-full min-h-[44px] pl-10 pr-10 py-2 rounded-[10px] border text-sm outline-none ${inputClasses}`}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className={`min-w-[44px] min-h-[44px] rounded-full absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center cursor-pointer ${mutedText}`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Heat & Flight Cards */}
                {filteredHeats.length === 0 ? (
                  <div className={`rounded-2xl p-8 text-center space-y-2 ${cardBg}`}>
                    <p className="text-sm font-bold">No matching heats or athletes found.</p>
                    <p className={`text-xs ${mutedText}`}>
                      Try clearing your search query or switching back to All Schools.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {(() => {
                      const hasActiveFilter =
                        selectedSchool !== 'ALL' || searchQuery.trim().length > 0;
                      const nowTrackNorm = (program.nowOnTrackLabel || '').trim().toLowerCase();
                      const allExpanded = expandAllHeatsOverride === true;

                      return (
                        <>
                          {filteredHeats.length > 2 && !hasActiveFilter && (
                            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                              <span className={`text-xs font-mono tabular-nums ${mutedText}`}>
                                {filteredHeats.length} heats &amp; flights · tap any event to expand
                              </span>
                              <button
                                type="button"
                                data-testid="meet-expand-all-heats-btn"
                                onClick={() => {
                                  setExpandedHeatKeys({});
                                  setExpandAllHeatsOverride(allExpanded ? false : true);
                                }}
                                className={`min-h-[44px] sm:min-h-[34px] px-3.5 py-1 rounded-full text-xs font-mono font-bold transition-colors cursor-pointer ${btnSurface}`}
                              >
                                {allExpanded
                                  ? 'Collapse to top 2'
                                  : `Expand all (${filteredHeats.length})`}
                              </button>
                            </div>
                          )}

                          {filteredHeats.map(({ heat, participants, adjustedCallTime, adjustedStartTime }, idx) => {
                            const isNowOnTrack = Boolean(
                              nowTrackNorm &&
                                nowTrackNorm.includes(heat.eventLabel.trim().toLowerCase())
                            );
                            const defaultExpanded = hasActiveFilter || idx < 2 || isNowOnTrack;
                            const isExpanded =
                              hasActiveFilter
                                ? true
                                : expandedHeatKeys[heat.heatKey] ??
                                  (expandAllHeatsOverride !== null
                                    ? expandAllHeatsOverride || idx < 2 || isNowOnTrack
                                    : defaultExpanded);

                            const timeButtonLabel =
                              selectedSchool !== 'ALL'
                                ? `Time ${selectedSchool} (${participants.length})`
                                : 'Time This Heat';

                            return (
                              <article
                                key={heat.heatKey}
                                className={`rounded-2xl overflow-hidden ${cardBg}`}
                              >
                                {/* Heat Header (1-tap accordion toggle + Time This Heat action) */}
                                <div
                                  className={`px-3.5 sm:px-4 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2.5 ${
                                    isExpanded ? 'border-b ' : ''
                                  }${
                                    isDark
                                      ? 'bg-[#151816] border-[#2C312E]'
                                      : 'bg-[#FAF8F4] border-[#CFC9BC]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    aria-expanded={isExpanded}
                                    data-testid={`meet-heat-toggle-${idx}`}
                                    onClick={() =>
                                      setExpandedHeatKeys((prev) => ({
                                        ...prev,
                                        [heat.heatKey]: !isExpanded,
                                      }))
                                    }
                                    className="flex-1 min-w-[200px] min-h-[44px] text-left flex items-center justify-between gap-2 cursor-pointer"
                                  >
                                    <div className="space-y-1 min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                        <h2 className="text-sm sm:text-base font-extrabold tracking-tight">
                                          {heat.eventLabel}
                                        </h2>
                                        <span
                                          className={`px-2.5 py-0.5 rounded-full text-2xs sm:text-xs font-mono font-semibold ${
                                            isDark
                                              ? 'bg-[#242826] text-[#D6D1C7]'
                                              : 'bg-[#EDE9DF] text-[#2C2A26]'
                                          }`}
                                        >
                                          {heat.division}
                                        </span>
                                        <span className="px-2.5 py-0.5 rounded-full text-2xs sm:text-xs font-mono font-bold tabular-nums bg-[#B83A24] text-white">
                                          {heat.isField ? 'Flight' : 'Heat'} {heat.heatOrFlightNumber}
                                        </span>
                                        {heat.isScoredOfficial && (
                                          <span className="px-2.5 py-0.5 rounded-full text-2xs font-mono font-extrabold uppercase tracking-wider bg-[#1E4D36] text-white">
                                            OFFICIAL FAT
                                          </span>
                                        )}
                                      </div>

                                      <div className={`flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-0.5 text-2xs sm:text-xs font-mono tabular-nums ${mutedText}`}>
                                        {adjustedCallTime && (
                                          <span>
                                            Call: <strong className={isDark ? 'text-[#F6F3EC]' : 'text-[#121413]'}>{adjustedCallTime}</strong>
                                          </span>
                                        )}
                                        {adjustedStartTime && (
                                          <span>
                                            Start: <strong className={isDark ? 'text-[#F6F3EC]' : 'text-[#121413]'}>{adjustedStartTime}</strong>
                                          </span>
                                        )}
                                        {heat.windMps !== undefined && (
                                          <span>
                                            Wind: <strong className={isDark ? 'text-[#F6F3EC]' : 'text-[#121413]'}>{formatWindMps(heat.windMps)} m/s</strong>
                                            {heat.windMps > 2.0 ? ' (Wind-Aided)' : ''}
                                          </span>
                                        )}
                                        <span>{participants.length} {participants.length === 1 ? 'entry' : 'entries'}</span>
                                      </div>
                                    </div>

                                    <span
                                      className={`inline-flex items-center gap-1 text-xs font-mono font-semibold shrink-0 ${mutedText}`}
                                    >
                                      <span className="hidden sm:inline">
                                        {isExpanded ? 'Hide' : 'Show'}
                                      </span>
                                      {isExpanded ? (
                                        <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                                      ) : (
                                        <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                      )}
                                    </span>
                                  </button>

                                  {isExpanded && (
                                    <button
                                      type="button"
                                      data-testid={`meet-time-heat-btn-${idx}`}
                                      onClick={() => handleTimeHeat(heat, participants, selectedSchool)}
                                      className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 bg-[#B83A24] hover:bg-[#9E2E1A] text-white transition-colors cursor-pointer shrink-0"
                                    >
                                      <Timer className="w-4 h-4 shrink-0" />
                                      <span>{timeButtonLabel}</span>
                                    </button>
                                  )}
                                </div>

                                {/* Participant Rows */}
                                {isExpanded && (
                                  <ul className={`divide-y ${isDark ? 'divide-[#2C312E]' : 'divide-[#EDE9DF]'}`}>
                                    {participants.map((p) => {
                                      const watchKey = buildWatchlistAthleteKey(program.slug, p);
                                      const isFollowed = watchlistSet.has(watchKey);
                                      const slotText =
                                        p.laneOrHip ||
                                        (p.order !== undefined ? `#${p.order}` : '—');
                                      const placeLabel =
                                        p.place ||
                                        (p.placeNumeric !== undefined ? formatOrdinalPlace(p.placeNumeric) : '');
                                      const coachSplitRecords = (p.coachSplits || []).filter(
                                        (s) => s.timingProvenance === 'COACH_HAND_TIMED'
                                      );

                                      return (
                                        <li key={p.id} className="px-3.5 sm:px-4 py-2.5 space-y-2">
                                          <div className="flex items-center justify-between gap-2.5 sm:gap-3">
                                            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                                              <span
                                                className={`w-14 sm:w-16 shrink-0 text-xs font-mono font-bold tabular-nums px-2 py-1 rounded-full text-center ${
                                                  isDark
                                                    ? 'bg-[#151816] text-[#D6D1C7]'
                                                    : 'bg-[#EDE9DF] text-[#2C2A26]'
                                                }`}
                                              >
                                                {slotText}
                                              </span>

                                              <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                  <span className="text-sm font-bold truncate">
                                                    {p.athleteName}
                                                  </span>
                                                  {p.bibNumber && (
                                                    <span className={`text-xs font-mono tabular-nums ${mutedText}`}>
                                                      Bib #{p.bibNumber}
                                                    </span>
                                                  )}
                                                </div>
                                                <div className={`text-xs truncate ${mutedText}`}>
                                                  {p.schoolName}
                                                </div>
                                              </div>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                              <div className="text-right font-mono tabular-nums">
                                                {p.officialResult ? (
                                                  <>
                                                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                                      <span className="px-2 py-0.5 rounded-full bg-[#1E4D36] text-white text-2xs font-extrabold uppercase tracking-wider">
                                                        OFFICIAL FAT
                                                      </span>
                                                      <span className="text-xs font-extrabold">
                                                        {p.officialResult}
                                                      </span>
                                                    </div>
                                                    <div className={`text-2xs ${mutedText}`}>
                                                      {[placeLabel, p.wind ? `Wind ${p.wind}` : '']
                                                        .filter(Boolean)
                                                        .join(' · ') || 'Official FAT'}
                                                    </div>
                                                  </>
                                                ) : (
                                                  <>
                                                    <div className="text-xs font-bold">
                                                      {p.seedMark || 'NT'}
                                                    </div>
                                                    <div className={`text-2xs ${mutedText}`}>Seed</div>
                                                  </>
                                                )}
                                              </div>

                                              <button
                                                type="button"
                                                data-testid="meet-follow-athlete-btn"
                                                aria-pressed={isFollowed}
                                                aria-label={
                                                  isFollowed
                                                    ? `Remove ${p.athleteName} from My Watchlist`
                                                    : `Follow ${p.athleteName} in My Watchlist`
                                                }
                                                onClick={() => toggleFollowParticipant(p)}
                                                className={`min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center text-lg transition-colors cursor-pointer ${
                                                  isFollowed
                                                    ? 'bg-[#1E4D36] text-[#D8FF2A]'
                                                    : isDark
                                                      ? 'bg-[#151816] text-[#A39E93] hover:text-[#F6F3EC]'
                                                      : 'bg-[#EDE9DF] text-[#57544D] hover:text-[#121413]'
                                                }`}
                                              >
                                                <span aria-hidden="true">{isFollowed ? '★' : '☆'}</span>
                                              </button>
                                            </div>
                                          </div>

                                          {/* Coach-Timed Splits (Unofficial) — never overwrites Official FAT */}
                                          {coachSplitRecords.length > 0 && (
                                            <div className="pl-0 sm:pl-[76px] space-y-1">
                                              {coachSplitRecords.map((split, sIdx) => (
                                                <div
                                                  key={`${p.id}-csplit-${sIdx}`}
                                                  className={`rounded-2xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums ${insetBg}`}
                                                >
                                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                    <span className="font-bold text-[#B83A24] dark:text-[#F07A65]">
                                                      Coach-Timed Splits (Unofficial):
                                                    </span>
                                                    <span>
                                                      {split.lapSplitsSecs.map(formatCoachLapSplit).join(' · ')}
                                                    </span>
                                                    {split.displayTotal && (
                                                      <span className="font-bold">({split.displayTotal})</span>
                                                    )}
                                                  </div>
                                                  <span className={`text-2xs ${mutedText}`}>
                                                    {split.capturedByLabel}
                                                  </span>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </article>
                            );
                          })}
                        </>
                      );
                    })()}
                  </div>
                )}
              </section>
            )}

            {/* TAB 2: Live Team Scoreboard */}
            {activeTab === 'SCOREBOARD' && scoreboard && (
              <section className="space-y-4">
                <div className={`rounded-2xl p-4 sm:p-5 space-y-4 ${cardBg}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <h2 className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2">
                        <Trophy className="w-5 h-5 text-[#B83A24] dark:text-[#F07A65]" aria-hidden="true" />
                        <span>Live Team Scoreboard &amp; Clinch Tracker</span>
                      </h2>
                      <p className={`text-xs font-mono tabular-nums ${mutedText}`}>
                        {scoreboard.scoredEventsCount} of {scoreboard.totalEventsCount} events scored official · {scoreboard.remainingEventsCount} remaining
                      </p>
                    </div>

                    <div role="group" aria-label="Meet scoring format" className="mr-pill-group flex flex-wrap items-center gap-1">
                      {SCORING_FORMAT_OPTIONS.map((opt) => {
                        const active = scoringFormat === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setScoringFormat(opt.id)}
                            className={`mr-pill-btn min-h-[44px] sm:min-h-[34px] px-3 text-xs font-bold transition-colors cursor-pointer ${
                              active
                                ? 'is-active'
                                : 'text-ap-ink dark:text-ap-chalk'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Clinch Scenario Banner */}
                  {scoreboard.clinchHeadline && (
                    <div
                      data-testid="meet-scoreboard-clinch"
                      className={`rounded-2xl px-4 py-3 text-sm font-bold flex flex-wrap items-center gap-2 ${
                        scoreboard.teams[0]?.clinched ? 'bg-[#1E4D36] text-white' : insetBg
                      }`}
                    >
                      {scoreboard.teams[0]?.clinched && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#D8FF2A] text-[#121413] text-xs font-mono font-extrabold uppercase tracking-wider">
                          CLINCHED
                        </span>
                      )}
                      <span className="font-mono tabular-nums">{scoreboard.clinchHeadline}</span>
                    </div>
                  )}

                  {/* Standings Table */}
                  {scoreboard.teams.length === 0 ? (
                    <p className={`text-sm ${mutedText}`}>No teams found in this meet program yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr
                            className={`border-b text-xs font-mono uppercase tracking-wider ${
                              isDark
                                ? 'border-[#2C312E] text-[#A39E93]'
                                : 'border-[#CFC9BC] text-[#57544D]'
                            }`}
                          >
                            <th className="py-2.5 pr-3">Rank</th>
                            <th className="py-2.5 pr-3">School</th>
                            <th className="py-2.5 px-3 text-right">Official Pts</th>
                            <th className="py-2.5 px-3 text-right">Virtual Seed Proj</th>
                            <th className="py-2.5 px-3 text-right">Scored</th>
                            <th className="py-2.5 pl-3 text-right">1st Places</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y font-mono tabular-nums ${isDark ? 'divide-[#2C312E]' : 'divide-[#EDE9DF]'}`}>
                          {scoreboard.teams.map((row, rIdx) => (
                            <tr key={row.schoolName}>
                              <td className="py-3 pr-3 font-bold">{rIdx + 1}</td>
                              <td className="py-3 pr-3 font-sans font-bold">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span>{row.schoolName}</span>
                                  {row.clinched && (
                                    <span className="px-2.5 py-0.5 rounded-full bg-[#1E4D36] text-white text-2xs font-mono font-extrabold uppercase tracking-wider">
                                      CLINCHED
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right font-extrabold text-base">
                                {row.officialPoints}
                              </td>
                              <td className={`py-3 px-3 text-right font-semibold ${secondaryText}`}>
                                {row.virtualProjectedPoints}
                              </td>
                              <td className={`py-3 px-3 text-right ${mutedText}`}>
                                {row.scoredEventsCount}
                              </td>
                              <td className={`py-3 pl-3 text-right ${mutedText}`}>
                                {row.firstPlaces}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* TAB 2: My Watchlist */}
            {activeTab === 'WATCHLIST' && (
              <section className="space-y-3.5">
                {watchlistItinerary.length === 0 ? (
                  <div className={`rounded-2xl p-8 text-center space-y-2.5 ${cardBg}`}>
                    <h2 className="text-base font-extrabold">Your Personal Meet Itinerary Is Empty</h2>
                    <p className={`text-sm max-w-md mx-auto ${mutedText}`}>
                      Tap <span className="font-mono font-bold">☆</span> next to any athlete from any school in Heats &amp; Flights to build your chronological race schedule. Zero login, zero host-roster enrollment.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('HEATS')}
                      className="min-h-[44px] px-4 py-2 rounded-full text-xs font-bold bg-[#B83A24] hover:bg-[#9E2E1A] text-white cursor-pointer"
                    >
                      Browse Heats &amp; Flights
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {watchlistItinerary.map(
                      ({ participant, heat, adjustedCallTime, adjustedStartTime }) => (
                        <article
                          key={`${heat.heatKey}-${participant.id}`}
                          className={`rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${cardBg}`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-extrabold">
                                {participant.athleteName}
                              </span>
                              <span
                                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                                  isDark
                                    ? 'bg-[#242826] text-[#D6D1C7]'
                                    : 'bg-[#EDE9DF] text-[#2C2A26]'
                                }`}
                              >
                                {participant.schoolName}
                              </span>
                            </div>

                            <div className="text-sm font-bold text-[#B83A24] dark:text-[#F07A65]">
                              {heat.eventLabel} · {heat.division} ·{' '}
                              {heat.isField ? 'Flight' : 'Heat'} {heat.heatOrFlightNumber}
                            </div>

                            <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums ${mutedText}`}>
                              {participant.laneOrHip && <span>{participant.laneOrHip}</span>}
                              {participant.bibNumber && <span>Bib #{participant.bibNumber}</span>}
                              {adjustedCallTime && <span>Call: {adjustedCallTime}</span>}
                              {adjustedStartTime && <span>Start: {adjustedStartTime}</span>}
                              {participant.seedMark && <span>Seed: {participant.seedMark}</span>}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTimeHeat(heat, heat.participants)}
                              className="min-h-[44px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 bg-[#B83A24] hover:bg-[#9E2E1A] text-white cursor-pointer"
                            >
                              <Timer className="w-4 h-4 shrink-0" />
                              <span>Time This Heat</span>
                            </button>

                            <button
                              type="button"
                              aria-pressed={true}
                              aria-label={`Remove ${participant.athleteName} from My Watchlist`}
                              onClick={() => toggleFollowParticipant(participant)}
                              className="min-w-[44px] min-h-[44px] rounded-full bg-[#1E4D36] text-[#D8FF2A] inline-flex items-center justify-center text-lg cursor-pointer"
                            >
                              <span aria-hidden="true">★</span>
                            </button>
                          </div>
                        </article>
                      )
                    )}
                  </div>
                )}
              </section>
            )}

            {/* TAB 4: Logistics & Gate QR */}
            {activeTab === 'LOGISTICS' && (
              <section className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Visiting Coach & Spectator Logistics */}
                  <div className={`rounded-2xl p-5 space-y-4 ${cardBg}`}>
                    <div className="space-y-1">
                      <h2 className="text-base font-extrabold">Visiting Coach &amp; Spectator Logistics</h2>
                      <p className={`text-sm leading-relaxed ${secondaryText}`}>
                        {program.visitingLogisticsNote ||
                          'Team buses and visiting spectators should check in at the main stadium gate. Athletes report to the clerk of the course on First Call.'}
                      </p>
                    </div>

                    {program.visitingLogistics && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {([
                          ['Visiting Bus Drop-Off', program.visitingLogistics.visitingBusDropOff],
                          ['Spectator Parking', program.visitingLogistics.spectatorParking],
                          ['Gate Fee / Admission', program.visitingLogistics.gateFeeNote],
                          ["Coaches' Meeting", program.visitingLogistics.coachesMeetingNote],
                          ['Team Tent Map', program.visitingLogistics.tentMapNote],
                        ] as const)
                          .filter(([, val]) => Boolean(val && val.trim()))
                          .map(([label, val]) => (
                            <div key={label} className={`rounded-2xl p-3 space-y-0.5 ${insetBg}`}>
                              <div className="text-2xs font-mono font-bold uppercase tracking-wider text-[#B83A24] dark:text-[#F07A65]">
                                {label}
                              </div>
                              <div className={`text-xs font-medium leading-snug ${secondaryText}`}>{val}</div>
                            </div>
                          ))}
                      </div>
                    )}

                    {venueMapsUrl && (
                      <a
                        href={venueMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`min-h-[44px] px-4 py-2.5 rounded-full text-sm font-bold inline-flex items-center gap-2 transition-colors ${insetBg} hover:opacity-90`}
                      >
                        <MapPin className="w-4 h-4 text-[#B83A24] dark:text-[#F07A65]" />
                        <span>Open Venue in Google Maps</span>
                      </a>
                    )}

                    <div className="flex flex-wrap items-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={handleCopyMeetLink}
                        className="min-h-[44px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413] cursor-pointer"
                      >
                        {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        <span>{copiedLink ? 'Copied!' : 'Copy Meet Link'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleShareMeet}
                        className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${insetBg}`}
                      >
                        <ShareNetwork className="w-4 h-4" />
                        <span>Share Meet</span>
                      </button>
                    </div>

                    {shareFeedback && (
                      <p role="status" className="text-xs font-mono font-semibold text-[#1E4D36] dark:text-[#86EFAC]">
                        {shareFeedback}
                      </p>
                    )}

                    {/* Authenticated Coach 1-Click Publish */}
                    {isAuthenticatedCoach &&
                      Boolean(activeTeamId) &&
                      program.sourceKind !== 'HOST_PUBLISHED' &&
                      program.slug !== 'valley-classic-2026' && (
                      <div className={`rounded-2xl p-3.5 space-y-2.5 ${insetBg}`}>
                        <p className="text-xs font-bold">
                          Coach Action: Make this pasted meet scannable by every visiting school
                        </p>
                        <button
                          type="button"
                          disabled={isPublishing}
                          onClick={handlePublishLiveMeet}
                          className="min-h-[44px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-2 bg-[#1E4D36] hover:bg-[#163A28] disabled:opacity-60 text-white cursor-pointer"
                        >
                          <Upload className="w-4 h-4" />
                          <span>
                            {isPublishing
                              ? 'Publishing Live Link…'
                              : `Publish Live /meet/${program.slug} Link`}
                          </span>
                        </button>
                        {publishNotice && (
                          <p
                            role="status"
                            className={`text-xs font-semibold ${
                              publishNotice.tone === 'ok'
                                ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                                : 'text-[#8F2A18] dark:text-[#F07A65]'
                            }`}
                          >
                            {publishNotice.text}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Printable Stadium Gate QR Poster */}
                  <div className={`rounded-2xl p-5 flex flex-col items-center text-center space-y-3.5 ${cardBg}`}>
                    <div className="space-y-1">
                      <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#B83A24] dark:text-[#F07A65]">
                        Printable Stadium Gate QR Poster
                      </p>
                      <h2 className="text-base font-extrabold">{program.meetTitle}</h2>
                    </div>

                    <MeetQrSvg
                      url={shareUrl}
                      size={196}
                      label={`QR code for ${program.meetTitle} MeetReady companion`}
                    />

                    <p className={`text-xs font-mono break-all ${mutedText}`}>{shareUrl}</p>

                    <button
                      type="button"
                      onClick={handlePrintGatePoster}
                      className="min-h-[44px] px-4 py-2.5 rounded-full text-xs font-bold bg-[#B83A24] hover:bg-[#9E2E1A] text-white cursor-pointer"
                    >
                      Print Stadium Gate Poster
                    </button>
                  </div>
                </div>

                {/* Active Volunteer Field-Official Pads */}
                <div
                  data-testid="meet-active-field-passes"
                  className={`rounded-2xl p-5 space-y-3.5 ${cardBg}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <h2 className="text-base font-extrabold">Active Volunteer Field-Official Pads</h2>
                      <p className={`text-xs ${mutedText}`}>
                        Zero-login mobile scoring pads for field judges — marks flow straight to Live Scoreboard &amp; FieldLynx <code className="font-mono">.lff</code>.
                      </p>
                    </div>
                  </div>

                  {program.activeFieldPasses && program.activeFieldPasses.length > 0 ? (
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {program.activeFieldPasses.map((fp) => (
                        <li
                          key={fp.passCode}
                          className={`rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 ${insetBg}`}
                        >
                          <div className="space-y-0.5">
                            <div className="text-sm font-extrabold">
                              {fp.eventLabel} · {fp.division} · Flight {fp.flightNumber}
                            </div>
                            <div className={`text-xs font-mono tabular-nums ${mutedText}`}>
                              /field-pass/{fp.passCode} · {fp.markedCount}/{fp.athleteCount} marked
                              {fp.requirePin ? ' · PIN' : ''}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={`/field-pass/${encodeURIComponent(fp.passCode)}`}
                              className="min-h-[44px] px-3.5 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 bg-[#1E4D36] hover:bg-[#163A28] text-white"
                            >
                              <span>Launch Field Pad</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleCopyFieldPassLink(fp.passCode)}
                              className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${cardBg}`}
                            >
                              {copiedFieldPassCode === fp.passCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copiedFieldPassCode === fp.passCode ? 'Copied' : 'Copy Pad Link'}</span>
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={`text-xs ${mutedText}`}>
                      No volunteer field-official pads active yet for this meet.
                    </p>
                  )}

                  {isAuthenticatedCoach && Boolean(activeTeamId) && fieldHeats.length > 0 && (
                    <div className={`pt-3 border-t flex flex-wrap items-center gap-2 ${isDark ? 'border-[#2C312E]' : 'border-[#CFC9BC]'}`}>
                      <select
                        aria-label="Select field flight to mint pass"
                        value={mintFieldHeatKey}
                        onChange={(e) => setMintFieldHeatKey(e.target.value)}
                        className={`min-h-[44px] flex-1 min-w-[200px] px-3 rounded-[10px] border text-xs font-semibold outline-none ${inputClasses}`}
                      >
                        {fieldHeats.map((h) => (
                          <option key={h.heatKey} value={h.heatKey}>
                            {h.eventLabel} · {h.division} · Flight {h.heatOrFlightNumber} ({h.participants.length})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={isMintingFieldPass}
                        onClick={() => void handleMintFieldPassFromCompanion()}
                        className="min-h-[44px] px-4 py-2 rounded-full text-xs font-bold bg-[#B83A24] hover:bg-[#9E2E1A] disabled:opacity-60 text-white cursor-pointer"
                      >
                        {isMintingFieldPass ? 'Minting…' : 'Mint Field Pass'}
                      </button>
                      {fieldPassNotice && (
                        <p
                          role="status"
                          className={`w-full text-xs font-semibold ${
                            fieldPassNotice.tone === 'ok'
                              ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                              : 'text-[#8F2A18] dark:text-[#F07A65]'
                          }`}
                        >
                          {fieldPassNotice.text}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Press-Box FinishLynx .lif Drop-In */}
                <div
                  data-testid="meet-lif-dropin-card"
                  className={`rounded-2xl p-5 space-y-3 ${cardBg}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <h2 className="text-base font-extrabold inline-flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#B83A24] dark:text-[#F07A65]" aria-hidden="true" />
                        <span>Press-Box FinishLynx <code className="font-mono">.lif</code> Drop-In</span>
                      </h2>
                      <p className={`text-xs ${mutedText}`}>
                        Paste or upload a FinishLynx <code className="font-mono">.lif</code> result file to merge Official FAT marks and update the Live Scoreboard immediately — preserving all Coach-Timed Splits.
                      </p>
                    </div>
                    <label className="min-h-[44px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 bg-[#1E4D36] hover:bg-[#163A28] text-white cursor-pointer shrink-0">
                      <Upload className="w-4 h-4 shrink-0" />
                      <span>Upload .LIF File</span>
                      <input
                        type="file"
                        accept=".lif,.txt,.csv"
                        data-testid="meet-lif-file-input"
                        disabled={isPushingLif}
                        onChange={(e) => void handleLifFileUpload(e)}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <textarea
                    rows={4}
                    data-testid="meet-lif-textarea"
                    value={lifRawText}
                    onChange={(e) => setLifRawText(e.target.value)}
                    placeholder={`1,1,1,Girls 1600m Run Varsity,+0.8\n1,104,1,Lin,Maya,Willow Glen HS,4:56.82\n2,211,2,Reyes,Sofia,Northview HS,5:01.14`}
                    aria-label="Paste FinishLynx .lif result text"
                    className={`w-full p-3 rounded-[10px] border text-xs font-mono outline-none ${inputClasses}`}
                  />

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isPushingLif}
                      data-testid="meet-lif-merge-btn"
                      onClick={() => void handleMergeLifText(lifRawText)}
                      className="min-h-[44px] px-4 py-2 rounded-full text-xs font-bold bg-[#B83A24] hover:bg-[#9E2E1A] disabled:opacity-60 text-white cursor-pointer"
                    >
                      {isPushingLif ? 'Merging Official FAT…' : 'Merge Official .LIF Results'}
                    </button>
                    {lifNotice && (
                      <p
                        role="status"
                        className={`text-xs font-mono font-semibold ${
                          lifNotice.tone === 'ok'
                            ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                            : 'text-[#8F2A18] dark:text-[#F07A65]'
                        }`}
                      >
                        {lifNotice.text}
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Calm Non-Intrusive Visiting-Coach Conversion Card (only when filtered to a school) */}
            {selectedSchool !== 'ALL' && (
              <aside
                className={`rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${cardBg}`}
              >
                <div className="space-y-1">
                  <p className="text-sm font-bold">
                    Coaching <span className="text-[#B83A24] dark:text-[#F07A65]">{selectedSchool}</span>? Keep season splits, auto-scaled pace pods &amp; SafeSport parent hubs free — $0 Founding Season Pilot
                  </p>
                  <p className={`text-xs ${mutedText}`}>
                    Zero paywalls for meet companions. Start a team workspace whenever your staff is ready.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onExitCompanion}
                  className="min-h-[44px] px-4 py-2 rounded-full text-xs font-bold shrink-0 bg-[#1E4D36] hover:bg-[#163A28] text-white cursor-pointer"
                >
                  Explore MeetReady
                </button>
              </aside>
            )}
          </>
        )}
      </main>

      {/* Provenance & Trust Footer */}
      <footer className={`border-t mt-8 ${headerBg}`}>
        <div className="max-w-[1140px] mx-auto px-3 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <div className={`inline-flex items-center gap-2 font-mono ${secondaryText}`}>
            <ShieldCheck className="w-4 h-4 shrink-0 text-[#1E4D36] dark:text-[#86EFAC]" />
            <span>
              Unofficial hand-timed splits never overwrite Official FAT results · Zero login · Zero ad trackers
            </span>
          </div>
          {program?.timingProvenanceNotice && (
            <span className={`font-mono ${mutedText}`}>{program.timingProvenanceNotice}</span>
          )}
        </div>
      </footer>
    </div>
  );
};

export default PublicMeetCompanionPage;
