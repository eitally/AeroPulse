import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  ClipboardPaste,
  Clock,
  Copy,
  ExternalLink,
  Flag,
  MapPin,
  Moon,
  Search,
  ShareNetwork,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  Upload,
  Users,
  X,
} from '../icons/PhosphorIcons';
import { AeroPulseLogo } from '../AeroPulseLogo';
import type {
  PublicMeetHeatGroup,
  PublicMeetParticipantEntry,
  PublicMeetProgramPayload,
} from '../../types';
import {
  buildPublicMeetCompanionUrl,
  sanitizePublicMeetSlug,
  saveFanStopwatchHeatPreset,
} from '../../utils/publicMeetRoute';
import { applyDelayToMeetTimeString } from '../../physiology/meetDayOpsEngine';
import { generateQrCodeSvgMarkup, generateQrMatrix } from '../../utils/qrCodeSvg';
import { isSafePublicHttpsUrl } from '../../utils/liveTimingUrl';
import { getSavedIntervalsHeaders } from '../../utils/telemetryStorage';
import {
  buildSampleUniversalMeetProgram,
  listLocalUniversalMeets,
  loadLocalUniversalMeet,
  parseUniversalMeetProgram,
  saveLocalUniversalMeet,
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

type CompanionTab = 'HEATS' | 'WATCHLIST' | 'LOGISTICS';

const WATCHLIST_STORAGE_KEY = 'meetready_meet_watchlist_v1';
const DELAY_PRESETS_MINUTES = [0, 10, 15, 20, 30] as const;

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

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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
      className="block rounded-lg border border-[#CFC9BC] bg-white"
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

  // Logistics / Share / Publish state
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [publishNotice, setPublishNotice] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);

  // Load meet program when slug changes
  useEffect(() => {
    setRecentMeets(listLocalUniversalMeets());
    setSelectedSchool('ALL');
    setSearchQuery('');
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
      setDelayMinutes(localHit.meetDelayMinutes || 0);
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
            setDelayMinutes(remoteProgram.meetDelayMinutes || 0);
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
        setDelayMinutes(sample.meetDelayMinutes || 0);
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
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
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

  const venueMapsUrl = program
    ? buildVenueMapsUrl(program.venueName, program.venueAddress)
    : null;
  const hasSafeLiveResultsUrl = Boolean(
    program?.liveResultsUrl && isSafePublicHttpsUrl(program.liveResultsUrl)
  );

  // Canonical surface classes (Stadium Chalk / Track Asphalt — zero backdrop-blur)
  const pageBg = isDark ? 'bg-[#121413] text-[#F6F3EC]' : 'bg-[#F6F3EC] text-[#121413]';
  const headerBg = isDark
    ? 'bg-[#161917] border-[#2C312E]'
    : 'bg-[#FAF8F4] border-[#CFC9BC]';
  const cardBg = isDark
    ? 'bg-[#1A1D1B] border-[#2C312E]'
    : 'bg-[#FFFFFF] border-[#CFC9BC]';
  const insetBg = isDark
    ? 'bg-[#151816] border-[#2C312E]'
    : 'bg-[#F6F3EC] border-[#CFC9BC]';
  const mutedText = isDark ? 'text-[#A39E93]' : 'text-[#57544D]';
  const secondaryText = isDark ? 'text-[#D6D1C7]' : 'text-[#2C2A26]';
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
        <div className="max-w-5xl mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <AeroPulseLogo size="sm" surface={isDark ? 'on-dark' : 'on-light'} />
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-semibold uppercase tracking-wider border ${
                isDark
                  ? 'bg-[#1A1D1B] border-[#2C312E] text-[#D6D1C7]'
                  : 'bg-[#EDE9DF] border-[#CFC9BC] text-[#2C2A26]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full bg-[#D8FF2A] border border-[#121413]"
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
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                showPasteStudio
                  ? 'bg-[#B83A24] border-[#B83A24] text-white'
                  : isDark
                    ? 'bg-[#1A1D1B] border-[#2C312E] text-[#F6F3EC] hover:bg-[#242826]'
                    : 'bg-[#FFFFFF] border-[#CFC9BC] text-[#121413] hover:bg-[#EDE9DF]'
              }`}
            >
              <ClipboardPaste className="w-4 h-4 shrink-0" />
              <span>Paste Heat Sheet</span>
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className={`min-w-[44px] min-h-[44px] p-2 rounded-lg inline-flex items-center justify-center border transition-colors cursor-pointer ${
                isDark
                  ? 'bg-[#1A1D1B] border-[#2C312E] text-[#F6F3EC] hover:bg-[#242826]'
                  : 'bg-[#FFFFFF] border-[#CFC9BC] text-[#121413] hover:bg-[#EDE9DF]'
              }`}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onExitCompanion}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                isDark
                  ? 'bg-[#1A1D1B] border-[#2C312E] text-[#F6F3EC] hover:bg-[#242826]'
                  : 'bg-[#FFFFFF] border-[#CFC9BC] text-[#121413] hover:bg-[#EDE9DF]'
              }`}
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Home</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-3 sm:px-5 py-5 space-y-5">
        {/* 30-Second Paste Studio */}
        {showPasteStudio && (
          <section
            data-testid="meet-paste-studio"
            className={`rounded-xl border p-4 sm:p-6 space-y-4 ${cardBg}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#B83A24] dark:text-[#F07A65]">
                  30-Second Zero-Login Setup
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  Paste Any Heat Sheet &rarr; Live Meet Companion
                </h1>
                <p className={`text-sm ${mutedText}`}>
                  Drop FinishLynx <code className="font-mono">lynx.evt</code>, Hy-Tek, or AthleticLIVE text to get instant school filters, rolling delay times, personal watchlists, and 1-tap heat timing.
                </p>
              </div>
              {program && (
                <button
                  type="button"
                  onClick={() => setShowPasteStudio(false)}
                  className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                    isDark
                      ? 'bg-[#151816] border-[#2C312E] text-[#F6F3EC]'
                      : 'bg-[#F6F3EC] border-[#CFC9BC] text-[#121413]'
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
                className="min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-bold inline-flex items-center gap-2 bg-[#1E4D36] hover:bg-[#163A28] text-white transition-colors cursor-pointer"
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
                <label className="block space-y-1">
                  <span className={`text-xs font-mono font-semibold uppercase tracking-wider ${secondaryText}`}>
                    Meet Title
                  </span>
                  <input
                    type="text"
                    value={pasteMeetTitle}
                    onChange={(e) => setPasteMeetTitle(e.target.value)}
                    placeholder="e.g. Valley Classic Invitational"
                    className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-sm outline-none ${inputClasses}`}
                  />
                </label>

                <label className="block space-y-1">
                  <span className={`text-xs font-mono font-semibold uppercase tracking-wider ${secondaryText}`}>
                    Venue Name
                  </span>
                  <input
                    type="text"
                    value={pasteVenueName}
                    onChange={(e) => setPasteVenueName(e.target.value)}
                    placeholder="e.g. Valley Stadium Track"
                    className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-sm outline-none ${inputClasses}`}
                  />
                </label>

                <label className="block space-y-1">
                  <span className={`text-xs font-mono font-semibold uppercase tracking-wider ${secondaryText}`}>
                    Live Timing URL (Optional)
                  </span>
                  <input
                    type="url"
                    value={pasteLiveUrl}
                    onChange={(e) => setPasteLiveUrl(e.target.value)}
                    placeholder="https://live.athletic.net/meets/..."
                    className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-sm outline-none ${inputClasses}`}
                  />
                </label>

                <label className="block space-y-1">
                  <span className={`text-xs font-mono font-semibold uppercase tracking-wider ${secondaryText}`}>
                    Timing Company Name (Optional)
                  </span>
                  <input
                    type="text"
                    value={pasteTimingCompany}
                    onChange={(e) => setPasteTimingCompany(e.target.value)}
                    placeholder="e.g. Finished Results, AthleticLIVE"
                    className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-sm outline-none ${inputClasses}`}
                  />
                </label>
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
                  className={`w-full p-3 rounded-lg border text-sm font-mono outline-none ${inputClasses}`}
                />
              </label>

              {pasteError && (
                <div
                  role="alert"
                  className="rounded-lg px-3.5 py-2.5 text-sm font-semibold border bg-[#FDF0ED] border-[#E8B4AA] text-[#8F2A18]"
                >
                  {pasteError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  data-testid="meet-build-btn"
                  className="min-h-[44px] px-5 py-2.5 rounded-lg text-sm font-bold inline-flex items-center gap-2 bg-[#B83A24] hover:bg-[#9E2E1A] text-white transition-colors cursor-pointer"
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
                      className={`min-h-[44px] text-left p-3 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${insetBg} hover:border-[#B83A24]`}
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
          <section className={`rounded-xl border p-8 text-center space-y-2 ${cardBg}`}>
            <p className="text-sm font-mono font-semibold">Loading MeetReady Meet Companion…</p>
            <p className={`text-xs ${mutedText}`}>Checking local offline cache &amp; live meet program.</p>
          </section>
        )}

        {/* Not Found Empty State */}
        {!showPasteStudio && !loading && notFoundForSlug && !program && (
          <section className={`rounded-xl border p-6 sm:p-8 space-y-4 ${cardBg}`}>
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
                className="min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-bold inline-flex items-center gap-2 bg-[#B83A24] hover:bg-[#9E2E1A] text-white cursor-pointer"
              >
                <ClipboardPaste className="w-4 h-4" />
                <span>Paste Heat Sheet (30s)</span>
              </button>
              <button
                type="button"
                data-testid="meet-load-sample-btn"
                onClick={handleLoadSampleMeet}
                className="min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-bold inline-flex items-center gap-2 bg-[#1E4D36] hover:bg-[#163A28] text-white cursor-pointer"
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
            <section className={`rounded-xl border p-4 sm:p-6 space-y-4 ${cardBg}`}>
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-mono font-semibold tabular-nums border ${
                        isDark
                          ? 'bg-[#151816] border-[#2C312E] text-[#D6D1C7]'
                          : 'bg-[#EDE9DF] border-[#CFC9BC] text-[#2C2A26]'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      {program.meetDate}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-mono font-semibold tabular-nums ${mutedText}`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      {program.schools.length} schools · {program.participantCount} entries
                    </span>
                  </div>

                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                    {program.meetTitle}
                  </h1>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
                    {venueMapsUrl && (
                      <a
                        href={venueMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-medium underline underline-offset-2 text-[#B83A24] dark:text-[#F07A65] hover:opacity-85 min-h-[44px] sm:min-h-0"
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
                    className="min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 bg-[#1E4D36] hover:bg-[#163A28] text-white transition-colors"
                  >
                    <span>
                      Official Live Results
                      {program.timingCompanyName ? ` by ${program.timingCompanyName}` : ''} ↗
                    </span>
                    <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </a>
                )}
              </div>

              {/* Live Status Ticker: Now on Track & First Call */}
              {(program.nowOnTrackLabel || program.firstCallLabel) && (
                <div className="flex flex-wrap items-center gap-2">
                  {program.nowOnTrackLabel && (
                    <div
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono font-bold border ${
                        isDark
                          ? 'bg-[#151816] border-[#2C312E] text-[#F6F3EC]'
                          : 'bg-[#F6F3EC] border-[#CFC9BC] text-[#121413]'
                      }`}
                    >
                      <span className="px-1.5 py-0.5 rounded bg-[#D8FF2A] text-[#121413] text-[11px] font-extrabold uppercase tracking-wider">
                        Now on Track
                      </span>
                      <span>{program.nowOnTrackLabel}</span>
                    </div>
                  )}
                  {program.firstCallLabel && (
                    <div
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border ${
                        isDark
                          ? 'bg-[#151816] border-[#2C312E] text-[#D6D1C7]'
                          : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                      }`}
                    >
                      <span className="uppercase font-extrabold tracking-wider">First Call:</span>
                      <span>{program.firstCallLabel}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Interactive Rolling Delay Shift Bar */}
              <div
                data-testid="meet-delay-selector"
                className={`rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2.5 ${insetBg}`}
              >
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0 text-[#B83A24] dark:text-[#F07A65]" />
                  <span className="text-xs font-mono font-bold uppercase tracking-wider">
                    Rolling Schedule Shift
                  </span>
                  {delayMinutes > 0 && (
                    <span className="text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded bg-[#B83A24] text-white">
                      +{delayMinutes}m applied
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Meet delay adjustment">
                  {DELAY_PRESETS_MINUTES.map((mins) => {
                    const active = delayMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDelayMinutes(mins)}
                        className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-mono font-bold tabular-nums border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#B83A24] border-[#B83A24] text-white'
                            : isDark
                              ? 'bg-[#1A1D1B] border-[#2C312E] text-[#D6D1C7] hover:bg-[#242826]'
                              : 'bg-[#FFFFFF] border-[#CFC9BC] text-[#2C2A26] hover:bg-[#EDE9DF]'
                        }`}
                      >
                        {mins === 0 ? 'On Time (0m)' : `+${mins}m`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 3 Clean Section Tabs */}
            <nav
              aria-label="Meet companion sections"
              className="grid grid-cols-3 gap-2"
              role="tablist"
            >
              <button
                type="button"
                role="tab"
                data-testid="meet-tab-heats"
                aria-selected={activeTab === 'HEATS'}
                onClick={() => setActiveTab('HEATS')}
                className={`min-h-[44px] px-3 py-2.5 rounded-lg text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                  activeTab === 'HEATS'
                    ? 'bg-[#B83A24] border-[#B83A24] text-white'
                    : isDark
                      ? 'bg-[#1A1D1B] border-[#2C312E] text-[#D6D1C7] hover:bg-[#242826]'
                      : 'bg-[#FFFFFF] border-[#CFC9BC] text-[#2C2A26] hover:bg-[#EDE9DF]'
                }`}
              >
                Heats &amp; Flights
              </button>

              <button
                type="button"
                role="tab"
                data-testid="meet-tab-watchlist"
                aria-selected={activeTab === 'WATCHLIST'}
                onClick={() => setActiveTab('WATCHLIST')}
                className={`min-h-[44px] px-3 py-2.5 rounded-lg text-xs sm:text-sm font-bold border transition-colors cursor-pointer font-mono tabular-nums ${
                  activeTab === 'WATCHLIST'
                    ? 'bg-[#B83A24] border-[#B83A24] text-white'
                    : isDark
                      ? 'bg-[#1A1D1B] border-[#2C312E] text-[#D6D1C7] hover:bg-[#242826]'
                      : 'bg-[#FFFFFF] border-[#CFC9BC] text-[#2C2A26] hover:bg-[#EDE9DF]'
                }`}
              >
                My Watchlist ({followedCount})
              </button>

              <button
                type="button"
                role="tab"
                data-testid="meet-tab-logistics"
                aria-selected={activeTab === 'LOGISTICS'}
                onClick={() => setActiveTab('LOGISTICS')}
                className={`min-h-[44px] px-3 py-2.5 rounded-lg text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                  activeTab === 'LOGISTICS'
                    ? 'bg-[#B83A24] border-[#B83A24] text-white'
                    : isDark
                      ? 'bg-[#1A1D1B] border-[#2C312E] text-[#D6D1C7] hover:bg-[#242826]'
                      : 'bg-[#FFFFFF] border-[#CFC9BC] text-[#2C2A26] hover:bg-[#EDE9DF]'
                }`}
              >
                Logistics &amp; Gate QR
              </button>
            </nav>

            {/* TAB 1: Heats & Flights */}
            {activeTab === 'HEATS' && (
              <section className="space-y-4">
                {/* School Filter Strip + Search Input */}
                <div className={`rounded-xl border p-3.5 sm:p-4 space-y-3 ${cardBg}`}>
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by attending school">
                    <button
                      type="button"
                      aria-pressed={selectedSchool === 'ALL'}
                      onClick={() => setSelectedSchool('ALL')}
                      className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        selectedSchool === 'ALL'
                          ? 'bg-[#121413] border-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:border-[#F6F3EC] dark:text-[#121413]'
                          : isDark
                            ? 'bg-[#151816] border-[#2C312E] text-[#D6D1C7] hover:bg-[#242826]'
                            : 'bg-[#F6F3EC] border-[#CFC9BC] text-[#2C2A26] hover:bg-[#EDE9DF]'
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
                          className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1E4D36] border-[#1E4D36] text-white'
                              : isDark
                                ? 'bg-[#151816] border-[#2C312E] text-[#D6D1C7] hover:bg-[#242826]'
                                : 'bg-[#F6F3EC] border-[#CFC9BC] text-[#2C2A26] hover:bg-[#EDE9DF]'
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
                      placeholder="Search athlete, event, school, or bib #…"
                      aria-label="Search athlete, event, school, or bib number"
                      className={`w-full min-h-[44px] pl-10 pr-10 py-2 rounded-lg border text-sm outline-none ${inputClasses}`}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className={`min-w-[44px] min-h-[44px] absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center cursor-pointer ${mutedText}`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Heat & Flight Cards */}
                {filteredHeats.length === 0 ? (
                  <div className={`rounded-xl border p-8 text-center space-y-2 ${cardBg}`}>
                    <p className="text-sm font-bold">No matching heats or athletes found.</p>
                    <p className={`text-xs ${mutedText}`}>
                      Try clearing your search query or switching back to All Schools.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {filteredHeats.map(({ heat, participants, adjustedCallTime, adjustedStartTime }, idx) => {
                      const timeButtonLabel =
                        selectedSchool !== 'ALL'
                          ? `Time ${selectedSchool} (${participants.length}) →`
                          : 'Time This Heat →';

                      return (
                        <article
                          key={heat.heatKey}
                          className={`rounded-xl border overflow-hidden ${cardBg}`}
                        >
                          {/* Heat Header */}
                          <div
                            className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-3 ${
                              isDark
                                ? 'bg-[#151816] border-[#2C312E]'
                                : 'bg-[#FAF8F4] border-[#CFC9BC]'
                            }`}
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-base font-extrabold tracking-tight">
                                  {heat.eventLabel}
                                </h2>
                                <span
                                  className={`px-2 py-0.5 rounded text-xs font-mono font-semibold ${
                                    isDark
                                      ? 'bg-[#242826] text-[#D6D1C7]'
                                      : 'bg-[#EDE9DF] text-[#2C2A26]'
                                  }`}
                                >
                                  {heat.division}
                                </span>
                                <span className="px-2 py-0.5 rounded text-xs font-mono font-bold tabular-nums bg-[#B83A24] text-white">
                                  {heat.isField ? 'Flight' : 'Heat'} {heat.heatOrFlightNumber}
                                </span>
                              </div>

                              <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums ${mutedText}`}>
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
                                <span>{participants.length} {participants.length === 1 ? 'entry' : 'entries'}</span>
                              </div>
                            </div>

                            <button
                              type="button"
                              data-testid={`meet-time-heat-btn-${idx}`}
                              onClick={() => handleTimeHeat(heat, participants, selectedSchool)}
                              className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 bg-[#B83A24] hover:bg-[#9E2E1A] text-white transition-colors cursor-pointer shrink-0"
                            >
                              <Timer className="w-4 h-4 shrink-0" />
                              <span>{timeButtonLabel}</span>
                            </button>
                          </div>

                          {/* Participant Rows */}
                          <ul className={`divide-y ${isDark ? 'divide-[#2C312E]' : 'divide-[#EDE9DF]'}`}>
                            {participants.map((p) => {
                              const watchKey = buildWatchlistAthleteKey(program.slug, p);
                              const isFollowed = watchlistSet.has(watchKey);
                              const slotText =
                                p.laneOrHip ||
                                (p.order !== undefined ? `#${p.order}` : '—');

                              return (
                                <li
                                  key={p.id}
                                  className="px-4 py-2.5 flex items-center justify-between gap-3"
                                >
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <span
                                      className={`w-16 shrink-0 text-xs font-mono font-bold tabular-nums px-2 py-1 rounded text-center border ${
                                        isDark
                                          ? 'bg-[#151816] border-[#2C312E] text-[#D6D1C7]'
                                          : 'bg-[#F6F3EC] border-[#CFC9BC] text-[#2C2A26]'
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

                                  <div className="flex items-center gap-2.5 shrink-0">
                                    <div className="text-right font-mono tabular-nums">
                                      <div className="text-xs font-bold">
                                        {p.officialResult || p.seedMark || 'NT'}
                                      </div>
                                      <div className={`text-[11px] ${mutedText}`}>
                                        {p.officialResult
                                          ? p.place
                                            ? `FAT · ${p.place}`
                                            : 'Official FAT'
                                          : 'Seed'}
                                      </div>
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
                                      className={`min-w-[44px] min-h-[44px] rounded-lg border inline-flex items-center justify-center text-lg transition-colors cursor-pointer ${
                                        isFollowed
                                          ? 'bg-[#1E4D36] border-[#1E4D36] text-[#D8FF2A]'
                                          : isDark
                                            ? 'bg-[#151816] border-[#2C312E] text-[#A39E93] hover:text-[#F6F3EC]'
                                            : 'bg-[#F6F3EC] border-[#CFC9BC] text-[#57544D] hover:text-[#121413]'
                                      }`}
                                    >
                                      <span aria-hidden="true">{isFollowed ? '★' : '☆'}</span>
                                    </button>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* TAB 2: My Watchlist */}
            {activeTab === 'WATCHLIST' && (
              <section className="space-y-3.5">
                {watchlistItinerary.length === 0 ? (
                  <div className={`rounded-xl border p-8 text-center space-y-2.5 ${cardBg}`}>
                    <h2 className="text-base font-extrabold">Your Personal Meet Itinerary Is Empty</h2>
                    <p className={`text-sm max-w-md mx-auto ${mutedText}`}>
                      Tap <span className="font-mono font-bold">☆</span> next to any athlete from any school in Heats &amp; Flights to build your chronological race schedule. Zero login, zero host-roster enrollment.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('HEATS')}
                      className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#B83A24] hover:bg-[#9E2E1A] text-white cursor-pointer"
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
                          className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${cardBg}`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-extrabold">
                                {participant.athleteName}
                              </span>
                              <span
                                className={`text-xs font-semibold px-2 py-0.5 rounded ${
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
                              className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 bg-[#B83A24] hover:bg-[#9E2E1A] text-white cursor-pointer"
                            >
                              <Timer className="w-4 h-4 shrink-0" />
                              <span>Time This Heat →</span>
                            </button>

                            <button
                              type="button"
                              aria-pressed={true}
                              aria-label={`Remove ${participant.athleteName} from My Watchlist`}
                              onClick={() => toggleFollowParticipant(participant)}
                              className="min-w-[44px] min-h-[44px] rounded-lg border bg-[#1E4D36] border-[#1E4D36] text-[#D8FF2A] inline-flex items-center justify-center text-lg cursor-pointer"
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

            {/* TAB 3: Logistics & Gate QR */}
            {activeTab === 'LOGISTICS' && (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Visiting Coach & Spectator Logistics */}
                <div className={`rounded-xl border p-5 space-y-4 ${cardBg}`}>
                  <div className="space-y-1">
                    <h2 className="text-base font-extrabold">Visiting Coach &amp; Spectator Logistics</h2>
                    <p className={`text-sm leading-relaxed ${secondaryText}`}>
                      {program.visitingLogisticsNote ||
                        'Team buses and visiting spectators should check in at the main stadium gate. Athletes report to the clerk of the course on First Call.'}
                    </p>
                  </div>

                  {venueMapsUrl && (
                    <a
                      href={venueMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`min-h-[44px] px-4 py-2.5 rounded-lg border text-sm font-bold inline-flex items-center gap-2 transition-colors ${insetBg} hover:border-[#B83A24]`}
                    >
                      <MapPin className="w-4 h-4 text-[#B83A24] dark:text-[#F07A65]" />
                      <span>Open Venue in Google Maps ↗</span>
                    </a>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleCopyMeetLink}
                      className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413] cursor-pointer"
                    >
                      {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{copiedLink ? 'Copied!' : 'Copy Meet Link'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleShareMeet}
                      className={`min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                        isDark
                          ? 'bg-[#151816] border-[#2C312E] text-[#F6F3EC]'
                          : 'bg-[#F6F3EC] border-[#CFC9BC] text-[#121413]'
                      }`}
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
                    <div className={`rounded-lg border p-3.5 space-y-2.5 ${insetBg}`}>
                      <p className="text-xs font-bold">
                        Coach Action: Make this pasted meet scannable by every visiting school
                      </p>
                      <button
                        type="button"
                        disabled={isPublishing}
                        onClick={handlePublishLiveMeet}
                        className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 bg-[#1E4D36] hover:bg-[#163A28] disabled:opacity-60 text-white cursor-pointer"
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
                <div className={`rounded-xl border p-5 flex flex-col items-center text-center space-y-3.5 ${cardBg}`}>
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
                    className="min-h-[44px] px-4 py-2.5 rounded-lg text-xs font-bold bg-[#B83A24] hover:bg-[#9E2E1A] text-white cursor-pointer"
                  >
                    Print Stadium Gate Poster
                  </button>
                </div>
              </section>
            )}

            {/* Calm Non-Intrusive Visiting-Coach Conversion Card (only when filtered to a school) */}
            {selectedSchool !== 'ALL' && (
              <aside
                className={`rounded-xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${cardBg}`}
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
                  className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold shrink-0 bg-[#1E4D36] hover:bg-[#163A28] text-white cursor-pointer"
                >
                  Explore MeetReady &rarr;
                </button>
              </aside>
            )}
          </>
        )}
      </main>

      {/* Provenance & Trust Footer */}
      <footer className={`border-t mt-8 ${headerBg}`}>
        <div className="max-w-5xl mx-auto px-3 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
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
