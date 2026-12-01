import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardText,
  Copy,
  ExternalLink,
  Globe,
  Trash2,
} from '../icons/PhosphorIcons';
import { formatMeetShortDate, type ScheduledMeetItem } from '../../utils/meetDayScheduleHelpers';
import { resolveLiveTimingProvider } from '../../utils/liveTimingUrl';
import {
  buildPublicMeetCompanionUrl,
  sanitizePublicMeetSlug,
} from '../../utils/publicMeetRoute';
import type { SaveTeamEventInput } from '../../utils/teamEventsApi';
import type {
  CuratedMeetAlbumLink,
  TeamBusMode,
  TeamEventRsvpRecord,
  TeamEventRsvpStatus,
  TeamEventTravelMode,
  TeamInjuryCaseRecord,
  TeamMembershipRecord,
} from '../../types';

function escapeEmergencySheetHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface CoachMeetLogisticsPanelProps {
  meet: ScheduledMeetItem;
  todayIso: string;
  rsvps: TeamEventRsvpRecord[];
  memberships: TeamMembershipRecord[];
  injuryCases?: TeamInjuryCaseRecord[];
  photoOptOutAthleteNames: string[];
  isSaving?: boolean;
  onSaveMeetEvent: (
    input: SaveTeamEventInput
  ) => Promise<{ photoReleaseOptOutNames?: string[] } | void>;
  onSubmitAthleteRsvp?: (params: {
    eventId: string;
    membershipId: string;
    status: TeamEventRsvpStatus;
    travelMode?: TeamEventTravelMode;
  }) => Promise<boolean>;
  onDeleteMeetEvent?: (eventId: string) => Promise<void>;
}

const BUS_MODE_OPTIONS: ReadonlyArray<{ id: TeamBusMode; label: string }> = [
  { id: 'NONE', label: 'No Bus' },
  { id: 'TO_MEET_ONLY', label: 'To Meet Only' },
  { id: 'ROUND_TRIP', label: 'Round-Trip' },
  { id: 'RETURN_ONLY', label: 'Return Only' },
];

export const CoachMeetLogisticsPanel: React.FC<CoachMeetLogisticsPanelProps> = ({
  meet,
  todayIso,
  rsvps,
  memberships,
  injuryCases = [],
  photoOptOutAthleteNames,
  isSaving = false,
  onSaveMeetEvent,
  onSubmitAthleteRsvp,
  onDeleteMeetEvent,
}) => {
  const [title, setTitle] = useState(meet.title);
  const [date, setDate] = useState(meet.date);
  const [startTime, setStartTime] = useState(meet.startTime || '');
  const [locationName, setLocationName] = useState(meet.locationName || '');
  const [meetHostingMode, setMeetHostingMode] = useState<'AWAY' | 'HOME'>(
    meet.meetHostingMode || 'AWAY'
  );
  const [busMode, setBusMode] = useState<TeamBusMode>(meet.busMode || 'NONE');
  const [busDepartureTime, setBusDepartureTime] = useState(meet.busDepartureTime || '');
  const [busReturnTime, setBusReturnTime] = useState(meet.busReturnTime || '');
  const [meetDelayMinutes, setMeetDelayMinutes] = useState(String(meet.meetDelayMinutes || 0));
  const [liveResultsUrl, setLiveResultsUrl] = useState(meet.liveResultsUrl || '');
  const [liveResultsLabel, setLiveResultsLabel] = useState(meet.liveResultsLabel || '');
  const [notes, setNotes] = useState(meet.notes || '');
  const [albumLabel, setAlbumLabel] = useState(meet.curatedAlbumLinks?.[0]?.label || '');
  const [albumUrl, setAlbumUrl] = useState(meet.curatedAlbumLinks?.[0]?.url || '');
  const [albumVisibility, setAlbumVisibility] = useState<'TEAM_AND_FAMILIES_ONLY' | 'PUBLIC_HUB'>(
    meet.curatedAlbumLinks?.[0]?.visibility || 'TEAM_AND_FAMILIES_ONLY'
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Universal Meet Companion (/meet/:slug) host publish & live ticker state
  const [timingCompanyName, setTimingCompanyName] = useState('');
  const [visitingLogisticsNote, setVisitingLogisticsNote] = useState('');
  const [nowOnTrackLabel, setNowOnTrackLabel] = useState('');
  const [firstCallLabel, setFirstCallLabel] = useState('');
  const [publishedMeetSlug, setPublishedMeetSlug] = useState<string | null>(null);
  const [isUniversalDemoPreview, setIsUniversalDemoPreview] = useState(false);
  const [isPublishingUniversal, setIsPublishingUniversal] = useState(false);
  const [isUpdatingTicker, setIsUpdatingTicker] = useState(false);
  const [universalNotice, setUniversalNotice] = useState<string | null>(null);
  const [universalError, setUniversalError] = useState<string | null>(null);
  const [copiedUniversalLink, setCopiedUniversalLink] = useState(false);

  useEffect(() => {
    setTitle(meet.title);
    setDate(meet.date);
    setStartTime(meet.startTime || '');
    setLocationName(meet.locationName || '');
    setMeetHostingMode(meet.meetHostingMode || 'AWAY');
    setBusMode(meet.busMode || 'NONE');
    setBusDepartureTime(meet.busDepartureTime || '');
    setBusReturnTime(meet.busReturnTime || '');
    setMeetDelayMinutes(String(meet.meetDelayMinutes || 0));
    setLiveResultsUrl(meet.liveResultsUrl || '');
    setLiveResultsLabel(meet.liveResultsLabel || '');
    setNotes(meet.notes || '');
    setAlbumLabel(meet.curatedAlbumLinks?.[0]?.label || '');
    setAlbumUrl(meet.curatedAlbumLinks?.[0]?.url || '');
    setAlbumVisibility(meet.curatedAlbumLinks?.[0]?.visibility || 'TEAM_AND_FAMILIES_ONLY');
    setSavedNotice(null);
    setErrorText(null);
    setPublishedMeetSlug(null);
    setIsUniversalDemoPreview(false);
    setUniversalNotice(null);
    setUniversalError(null);
    setCopiedUniversalLink(false);
  }, [meet]);

  const buildDirectorySafePublicEntries = () => {
    const rawEntries = (meet.packet?.entries || []).filter((entry) => !entry.scratched);
    return rawEntries.map((entry) => ({
      eventCode: entry.eventCode,
      division: entry.division || 'Varsity',
      ...(entry.genderDivision ? { genderDivision: entry.genderDivision } : {}),
      ...(typeof entry.officialHeat === 'number' ? { heat: entry.officialHeat } : {}),
      ...(typeof entry.officialFlight === 'number' ? { flight: entry.officialFlight } : {}),
      ...(entry.officialLaneOrHip ? { laneOrHip: entry.officialLaneOrHip } : {}),
      ...(entry.bibNumber ? { bibNumber: entry.bibNumber } : {}),
      athleteName: entry.athleteName,
      schoolName: 'Host Team',
      ...(entry.seedMarkRaw ? { seedMark: entry.seedMarkRaw } : {}),
      ...(entry.eventStartTime ? { eventStartTime: entry.eventStartTime } : {}),
      ...(entry.checkInCallTime ? { checkInCallTime: entry.checkInCallTime } : {}),
    }));
  };

  const handlePublishUniversalMeet = async () => {
    const cleanTitle = title.trim() || meet.title.trim();
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : meet.date;
    if (!cleanTitle || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setUniversalError('Meet Name and YYYY-MM-DD Date are required before publishing.');
      return;
    }

    setIsPublishingUniversal(true);
    setUniversalError(null);
    setUniversalNotice(null);

    const safeLiveUrl =
      liveResultsUrl.trim() && /^https:\/\//i.test(liveResultsUrl.trim())
        ? liveResultsUrl.trim()
        : undefined;

    // Strictly FERPA-safe directory allowlist: ZERO bus departure/return times, phone, email, ICE, or injury data.
    const directoryPayload = {
      meetTitle: cleanTitle,
      meetDate: cleanDate,
      ...(locationName.trim() ? { venueName: locationName.trim() } : {}),
      ...(meet.locationAddress?.trim() ? { venueAddress: meet.locationAddress.trim() } : {}),
      ...(safeLiveUrl ? { liveResultsUrl: safeLiveUrl } : {}),
      ...(timingCompanyName.trim() ? { timingCompanyName: timingCompanyName.trim() } : {}),
      meetDelayMinutes: Math.max(0, Math.min(240, Number(meetDelayMinutes) || 0)),
      ...(nowOnTrackLabel.trim() ? { nowOnTrackLabel: nowOnTrackLabel.trim() } : {}),
      ...(firstCallLabel.trim() ? { firstCallLabel: firstCallLabel.trim() } : {}),
      ...(visitingLogisticsNote.trim()
        ? { visitingLogisticsNote: visitingLogisticsNote.trim() }
        : {}),
      entries: buildDirectorySafePublicEntries(),
    };

    try {
      const res = await fetch('/api/meets/public/publish', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(directoryPayload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        slug?: string;
        meet?: { slug?: string };
        program?: { slug?: string };
        error?: string;
      };
      if (res.ok) {
        const resolvedSlug = sanitizePublicMeetSlug(
          data.slug || data.meet?.slug || data.program?.slug || `${cleanTitle}-${cleanDate.slice(0, 4)}`
        );
        setPublishedMeetSlug(resolvedSlug || 'valley-classic-2026');
        setIsUniversalDemoPreview(false);
        setUniversalNotice(
          `Published Universal Meet Companion at /meet/${resolvedSlug || 'valley-classic-2026'} ✓`
        );
        return;
      }
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        // Sample Demo / unauthenticated fallback: preview the built-in Valley Classic sample invite
        setPublishedMeetSlug('valley-classic-2026');
        setIsUniversalDemoPreview(true);
        setUniversalNotice(
          'Demo preview ready — open /meet/valley-classic-2026 to inspect the Universal Meet Companion.'
        );
        return;
      }
      setUniversalError(data.error || 'Could not publish Universal Meet Companion right now.');
    } catch {
      setPublishedMeetSlug('valley-classic-2026');
      setIsUniversalDemoPreview(true);
      setUniversalNotice(
        'Offline / Demo preview ready — open /meet/valley-classic-2026 to inspect the Universal Meet Companion.'
      );
    } finally {
      setIsPublishingUniversal(false);
    }
  };

  const handleUpdateUniversalTicker = async () => {
    if (!publishedMeetSlug) return;
    setIsUpdatingTicker(true);
    setUniversalError(null);
    setUniversalNotice(null);

    if (isUniversalDemoPreview) {
      setIsUpdatingTicker(false);
      setUniversalNotice(
        'Live ticker preview updated locally (sign in as a host coach to broadcast to visiting teams).'
      );
      return;
    }

    try {
      const res = await fetch(
        `/api/meets/public/${encodeURIComponent(publishedMeetSlug)}/status`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            meetDelayMinutes: Math.max(0, Math.min(240, Number(meetDelayMinutes) || 0)),
            nowOnTrackLabel: nowOnTrackLabel.trim() || undefined,
            firstCallLabel: firstCallLabel.trim() || undefined,
            visitingLogisticsNote: visitingLogisticsNote.trim() || undefined,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok) {
        setUniversalNotice(`Live ticker updated on /meet/${publishedMeetSlug} ✓`);
      } else {
        setUniversalError(data.error || 'Unable to update live ticker right now.');
      }
    } catch {
      setUniversalError('Network error while updating live meet ticker.');
    } finally {
      setIsUpdatingTicker(false);
    }
  };

  const handleCopyUniversalLink = async () => {
    if (!publishedMeetSlug) return;
    const url = buildPublicMeetCompanionUrl(publishedMeetSlug);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedUniversalLink(true);
    window.setTimeout(() => setCopiedUniversalLink(false), 2000);
  };

  const activeAthletes = memberships.filter(
    (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );
  const rsvpByMem = new Map(rsvps.map((r) => [r.membershipId, r]));
  const goingList = rsvps.filter((r) => r.status === 'GOING' || r.status === 'LATE');
  const busCount = goingList.filter((r) => r.travelMode === 'TEAM_BUS').length;
  const parentCount = goingList.filter((r) => r.travelMode === 'PARENT_PICKUP').length;
  const selfCount = goingList.filter((r) => r.travelMode === 'SELF_TRAVEL').length;

  const handlePrintBusIceSheet = () => {
    if (typeof window === 'undefined') return;
    const injuryByMemberId = new Map<string, TeamInjuryCaseRecord[]>();
    for (const c of injuryCases) {
      if (c.rtpStage === 'CLEARED') continue;
      const list = injuryByMemberId.get(c.membershipId) || [];
      list.push(c);
      injuryByMemberId.set(c.membershipId, list);
    }

    const rosterForSheet = activeAthletes.filter((ath) => {
      const rsvp = rsvpByMem.get(ath.membershipId);
      return !rsvp || (rsvp.status !== 'OUT' && rsvp.status !== 'MEET_CONFLICT');
    });

    const rowsHtml = rosterForSheet
      .map((ath, idx) => {
        const rsvp = rsvpByMem.get(ath.membershipId);
        const travel =
          rsvp?.travelMode === 'TEAM_BUS'
            ? 'Team Bus'
            : rsvp?.travelMode === 'PARENT_PICKUP'
              ? 'Parent Drive'
              : rsvp?.travelMode === 'SELF_TRAVEL'
                ? 'Self / Carpool'
                : busMode !== 'NONE'
                  ? 'Team Bus (TBD)'
                  : 'Unconfirmed';
        const statusLabel = rsvp?.status || 'UNDECIDED';
        const guardianParts = (ath.guardians || [])
          .map((g) => [g.name, g.phone, g.email].filter(Boolean).join(' · '))
          .filter(Boolean);
        if (guardianParts.length === 0 && ath.parentGuardianEmail) {
          guardianParts.push(ath.parentGuardianEmail);
        }
        const iceText = ath.emergencyContact
          ? `${ath.emergencyContact.name}${ath.emergencyContact.relationship ? ` (${ath.emergencyContact.relationship})` : ''}: ${ath.emergencyContact.phone}`
          : '—';
        const activeCases = injuryByMemberId.get(ath.membershipId) || [];
        const restrictionParts = [
          ...(ath.status === 'INJURED' ? ['Roster Status: INJURED'] : []),
          ...activeCases.map(
            (c) =>
              `${c.bodyRegion} (${c.rtpStage})${c.restrictions ? ` — ${c.restrictions}` : ''}`
          ),
        ];

        return `<tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeEmergencySheetHtml(ath.invitedName)}</strong>${ath.invitedPhone ? `<div class="sub">${escapeEmergencySheetHtml(ath.invitedPhone)}</div>` : ''}</td>
          <td>${escapeEmergencySheetHtml(statusLabel)} · ${escapeEmergencySheetHtml(travel)}</td>
          <td>${guardianParts.length > 0 ? guardianParts.map((p) => `<div>${escapeEmergencySheetHtml(p)}</div>`).join('') : '—'}</td>
          <td>${escapeEmergencySheetHtml(iceText)}</td>
          <td class="${restrictionParts.length > 0 ? 'warn' : ''}">${restrictionParts.length > 0 ? escapeEmergencySheetHtml(restrictionParts.join('; ')) : 'Cleared'}</td>
        </tr>`;
      })
      .join('');

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>MeetReady Bus &amp; ICE Emergency Sheet — ${escapeEmergencySheetHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #121413; margin: 24px; font-size: 12px; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    .meta { font-family: ui-monospace, monospace; font-size: 11px; color: #444; margin-bottom: 14px; }
    .banner { border: 1.5px solid #B83A24; background: #FFF5F3; padding: 8px 12px; border-radius: 6px; margin-bottom: 14px; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #d4d4d0; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #F6F3EC; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    .sub { font-family: ui-monospace, monospace; font-size: 10px; color: #555; }
    .warn { color: #9F1239; font-weight: 700; }
    @media print { .no-print { display: none; } body { margin: 10px; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:12px;">
    <button onclick="window.print()" style="padding:8px 14px;font-weight:700;cursor:pointer;">Print / Save PDF</button>
  </div>
  <h1>MeetReady · Bus Manifest &amp; ICE Emergency Sheet</h1>
  <div class="meta">
    Meet: ${escapeEmergencySheetHtml(title)} · Date: ${escapeEmergencySheetHtml(formatMeetShortDate(date))}
    ${locationName ? ` · Venue: ${escapeEmergencySheetHtml(locationName)}` : ''}
    ${busMode !== 'NONE' ? ` · Bus Mode: ${escapeEmergencySheetHtml(busMode.replace(/_/g, ' '))}` : ''}
    ${busDepartureTime ? ` · Departs: ${escapeEmergencySheetHtml(busDepartureTime)}` : ''}
    ${busReturnTime ? ` · Returns: ${escapeEmergencySheetHtml(busReturnTime)}` : ''}
  </div>
  <div class="banner">COACH CONFIDENTIAL — Contains minor parent/guardian phone numbers, ICE contacts, and medical RTP restrictions. Do not post publicly.</div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Athlete</th>
        <th>RSVP &amp; Transport</th>
        <th>Parent / Guardian Contacts</th>
        <th>ICE Emergency Contact</th>
        <th>Injury / RTP Restrictions</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="6">No attending athletes listed yet.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=960,height=720');
    if (win) {
      win.document.open?.();
      win.document.write(html);
      win.document.close();
      try {
        win.opener = null;
      } catch {
        // ignore read-only opener implementations
      }
      try {
        win.focus?.();
        win.print?.();
      } catch {
        // ignore focus/print errors in headless contexts
      }
    } else if (
      typeof document !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      const slug = (title || 'meet')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug || 'meet'}-bus-ice-sheet.html`;
      if (a.style) a.style.display = 'none';
      document.body?.appendChild?.(a);
      a.click();
      document.body?.removeChild?.(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const isPostMeetOrHasAlbum =
    todayIso >= meet.date || Boolean(meet.curatedAlbumLinks && meet.curatedAlbumLinks.length > 0);
  const detectedProvider = liveResultsUrl.trim()
    ? resolveLiveTimingProvider(liveResultsUrl.trim()).label
    : null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setErrorText('Meet name and YYYY-MM-DD date are required.');
      return;
    }
    const curatedAlbumLinks: CuratedMeetAlbumLink[] | undefined =
      isPostMeetOrHasAlbum && albumUrl.trim() && /^https:\/\//i.test(albumUrl.trim())
        ? [
            {
              id: meet.curatedAlbumLinks?.[0]?.id || `alb_${Date.now().toString(36)}`,
              label: albumLabel.trim() || 'Meet Photos',
              url: albumUrl.trim(),
              visibility: albumVisibility,
              addedAt: new Date().toISOString(),
            },
          ]
        : meet.curatedAlbumLinks;

    try {
      setErrorText(null);
      await onSaveMeetEvent({
        ...(meet.eventId ? { eventId: meet.eventId } : {}),
        title: title.trim(),
        eventType: 'MEET',
        date,
        ...(startTime.trim() ? { startTime: startTime.trim() } : {}),
        ...(locationName.trim() ? { locationName: locationName.trim() } : {}),
        meetHostingMode,
        busMode,
        ...(busMode === 'ROUND_TRIP' || busMode === 'TO_MEET_ONLY'
          ? busDepartureTime.trim()
            ? { busDepartureTime: busDepartureTime.trim() }
            : {}
          : {}),
        ...(busMode === 'ROUND_TRIP' || busMode === 'RETURN_ONLY'
          ? busReturnTime.trim()
            ? { busReturnTime: busReturnTime.trim() }
            : {}
          : {}),
        meetDelayMinutes: Math.max(0, Number(meetDelayMinutes) || 0),
        ...(liveResultsUrl.trim() ? { liveResultsUrl: liveResultsUrl.trim() } : {}),
        ...(liveResultsLabel.trim()
          ? { liveResultsLabel: liveResultsLabel.trim() }
          : detectedProvider
            ? { liveResultsLabel: detectedProvider }
            : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(meet.coachAreaSignOffs ? { coachAreaSignOffs: meet.coachAreaSignOffs } : {}),
        visibilityScope: meet.visibilityScope || 'PUBLIC_HUB',
        ...(curatedAlbumLinks?.length ? { curatedAlbumLinks } : {}),
      });
      setSavedNotice(`Saved details for ${title.trim()} (${formatMeetShortDate(date)}).`);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to save meet details.');
    }
  };

  return (
    <div data-testid="coach-meet-logistics-panel" className="space-y-4">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-2xl liquid-glass p-4 space-y-4 text-sm"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            Transport, Hosting &amp; Live Timing Link
          </h3>
          {liveResultsUrl.trim() && /^https:\/\//i.test(liveResultsUrl.trim()) && (
            <a
              href={liveResultsUrl.trim()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md ap-card-inset text-xs font-bold hover:underline"
            >
              <span>{liveResultsLabel.trim() || detectedProvider || 'Open Live Timing'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        {errorText && (
          <div role="alert" className="rounded-xl px-3 py-2 text-xs font-semibold ap-status-caution">
            {errorText}
          </div>
        )}
        {savedNotice && (
          <div
            role="status"
            className="rounded-xl px-3 py-2 text-xs font-semibold ap-card-inset text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 ap-text-brand" />
            <span>{savedNotice}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="sm:col-span-2 space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Meet Name</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Venue / Stadium</span>
            <input
              type="text"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="Westmont Track Stadium"
              className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Start Time</span>
            <input
              type="text"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              placeholder="09:00"
              className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Meet Seeding</span>
            <select
              value={meetHostingMode}
              onChange={(e) => setMeetHostingMode(e.target.value as 'AWAY' | 'HOME')}
              className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 text-xs font-semibold"
            >
              <option value="AWAY">Away / Invite (Host Seeds)</option>
              <option value="HOME">Home / Dual (Auto-Seed)</option>
            </select>
          </label>
        </div>

        {/* Flexible Optional Bus Mode */}
        <div className="space-y-2 pt-1 border-t border-ap-frame/10 dark:border-ap-edge-dark">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ap-muted dark:text-ap-muted-dark">
              Team Bus (Optional):
            </span>
            <div
              role="group"
              aria-label="Bus transport mode"
              className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg liquid-capsule-track text-xs font-semibold"
            >
              {BUS_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`bus-mode-${opt.id.toLowerCase()}`}
                  aria-pressed={busMode === opt.id}
                  onClick={() => setBusMode(opt.id)}
                  className={`min-h-[34px] px-2.5 rounded-md cursor-pointer transition-colors ${
                    busMode === opt.id
                      ? 'ap-nav-volt-active'
                      : 'text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {busMode !== 'NONE' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(busMode === 'ROUND_TRIP' || busMode === 'TO_MEET_ONLY') && (
                <label className="space-y-1 text-xs">
                  <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
                    Bus Departure Time
                  </span>
                  <input
                    type="text"
                    value={busDepartureTime}
                    onChange={(e) => setBusDepartureTime(e.target.value)}
                    placeholder="07:15 AM"
                    className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
                  />
                </label>
              )}
              {(busMode === 'ROUND_TRIP' || busMode === 'RETURN_ONLY') && (
                <label className="space-y-1 text-xs">
                  <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
                    Bus Return Time
                  </span>
                  <input
                    type="text"
                    value={busReturnTime}
                    onChange={(e) => setBusReturnTime(e.target.value)}
                    placeholder="03:00 PM"
                    className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
                  />
                </label>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="sm:col-span-2 space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
              Live Timing URL (AthleticLIVE, MileSplit, FinishLynx…)
            </span>
            <input
              type="url"
              data-testid="meet-logistics-live-url-input"
              value={liveResultsUrl}
              onChange={(e) => setLiveResultsUrl(e.target.value)}
              placeholder="https://live.athletic.net/meets/..."
              className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Meet Delay (min)</span>
            <input
              type="number"
              min={0}
              max={240}
              value={meetDelayMinutes}
              onChange={(e) => setMeetDelayMinutes(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
            />
          </label>
        </div>

        {/* Post-Meet Photo Album — Only shown on/after meet day (or if already linked) */}
        {isPostMeetOrHasAlbum && (
          <div className="space-y-2 pt-2 border-t border-ap-frame/10 dark:border-ap-edge-dark">
            <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
              Post-Meet Photo Album
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={albumLabel}
                onChange={(e) => setAlbumLabel(e.target.value)}
                placeholder="Photo album label"
                className="min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 text-xs"
              />
              <input
                type="url"
                value={albumUrl}
                onChange={(e) => setAlbumUrl(e.target.value)}
                placeholder="https://photos.app.goo.gl/..."
                className="min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-xs"
              />
              <select
                value={albumVisibility}
                onChange={(e) =>
                  setAlbumVisibility(e.target.value as 'TEAM_AND_FAMILIES_ONLY' | 'PUBLIC_HUB')
                }
                className="min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 text-xs"
              >
                <option value="TEAM_AND_FAMILIES_ONLY">Album: Team &amp; Families</option>
                <option value="PUBLIC_HUB">Album: Public Hub</option>
              </select>
            </div>
            {albumVisibility === 'PUBLIC_HUB' && photoOptOutAthleteNames.length > 0 && (
              <div
                role="alert"
                data-testid="event-photo-optout-warning"
                className="rounded-lg px-3 py-2 text-xs font-semibold ap-status-caution flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  FERPA Photo Opt-Out Active for {photoOptOutAthleteNames.join(', ')}. Keep albums
                  on Team &amp; Families or exclude them from public galleries.
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={isSaving}
            data-testid="meet-logistics-save-btn"
            className="ap-btn-primary !min-h-[38px] px-4 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {isSaving ? 'Saving…' : 'Save Details'}
          </button>
          {meet.eventId && onDeleteMeetEvent && (
            <button
              type="button"
              onClick={() => void onDeleteMeetEvent(meet.eventId!)}
              className="min-h-[36px] px-2 text-xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-rose-700 dark:hover:text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Meet</span>
            </button>
          )}
        </div>
      </form>

      {/* Universal Meet Companion (/meet/:slug) — Team-Agnostic Public Meet Program & Live Ticker */}
      <section
        data-testid="coach-publish-universal-meet-section"
        className="rounded-2xl bg-ap-chalk dark:bg-ap-carbon border border-ap-frame/25 dark:border-ap-edge-dark p-4 space-y-3.5 text-sm"
      >
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Globe className="w-4 h-4 ap-text-brand shrink-0" />
              <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                Universal Meet Companion (<span className="font-mono">/meet/:slug</span>)
              </h3>
            </div>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark leading-relaxed">
              Publish a single team-agnostic meet page for opposing coaches, visiting athletes, and
              parents. Shares only FERPA-safe directory heat sheets, timing links, and live track
              calls — never team bus times, contacts, ICE, or injury info.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-md ap-card-inset font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark shrink-0">
            {(meet.packet?.entries || []).filter((e) => !e.scratched).length} directory entries
          </span>
        </div>

        {universalError && (
          <div role="alert" className="rounded-xl px-3 py-2 text-xs font-semibold ap-status-caution">
            {universalError}
          </div>
        )}
        {universalNotice && (
          <div
            role="status"
            data-testid="universal-meet-publish-status"
            className="rounded-xl px-3 py-2 text-xs font-semibold ap-card-inset text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 ap-text-brand" />
            <span>{universalNotice}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
              Timing Company Name (Optional)
            </span>
            <input
              type="text"
              data-testid="universal-meet-timing-company-input"
              value={timingCompanyName}
              onChange={(e) => setTimingCompanyName(e.target.value)}
              placeholder="Bay Area FAT Timing"
              className="w-full min-h-[44px] sm:min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-obsidian px-3 text-sm text-ap-ink dark:text-ap-chalk"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
              Visiting Coaches / Bus Drop-Off &amp; Parking Note
            </span>
            <input
              type="text"
              data-testid="universal-meet-visiting-note-input"
              value={visitingLogisticsNote}
              onChange={(e) => setVisitingLogisticsNote(e.target.value)}
              placeholder="Visiting buses unload at North Gate; team tents on East turf."
              className="w-full min-h-[44px] sm:min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-obsidian px-3 text-sm text-ap-ink dark:text-ap-chalk"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
              Now on Track (Live Ticker)
            </span>
            <input
              type="text"
              data-testid="universal-meet-now-on-track-input"
              value={nowOnTrackLabel}
              onChange={(e) => setNowOnTrackLabel(e.target.value)}
              placeholder="Girls 1600m · Heat 1"
              className="w-full min-h-[44px] sm:min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-obsidian px-3 text-sm text-ap-ink dark:text-ap-chalk"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">
              First Call (Live Ticker)
            </span>
            <input
              type="text"
              data-testid="universal-meet-first-call-input"
              value={firstCallLabel}
              onChange={(e) => setFirstCallLabel(e.target.value)}
              placeholder="Boys 400m · Heats 1–2"
              className="w-full min-h-[44px] sm:min-h-[40px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-obsidian px-3 text-sm text-ap-ink dark:text-ap-chalk"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={isPublishingUniversal}
            data-testid="coach-publish-universal-meet-btn"
            onClick={() => void handlePublishUniversalMeet()}
            className="ap-btn-primary min-h-[44px] sm:!min-h-[38px] px-4 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isPublishingUniversal
                ? 'Publishing…'
                : 'Publish Universal Meet Page (/meet/:slug)'}
            </span>
          </button>

          {!publishedMeetSlug && (
            <button
              type="button"
              data-testid="universal-meet-preview-sample-btn"
              onClick={() => {
                setPublishedMeetSlug('valley-classic-2026');
                setIsUniversalDemoPreview(true);
                setUniversalNotice(
                  'Previewing sample Universal Meet Companion at /meet/valley-classic-2026.'
                );
              }}
              className="ap-btn-secondary min-h-[44px] sm:!min-h-[38px] px-3 text-xs font-bold cursor-pointer"
            >
              Preview Sample (/meet/valley-classic-2026)
            </button>
          )}
        </div>

        {publishedMeetSlug && (
          <div
            data-testid="universal-meet-published-bar"
            className="rounded-xl border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-obsidian p-3 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-2xs font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                  {isUniversalDemoPreview ? 'Demo Preview Link' : 'Live Universal Meet Link'}
                </div>
                <div className="font-mono text-xs font-bold text-ap-ink dark:text-ap-chalk truncate">
                  {buildPublicMeetCompanionUrl(publishedMeetSlug)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="universal-meet-copy-link-btn"
                  onClick={() => void handleCopyUniversalLink()}
                  className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedUniversalLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
                <a
                  href={`/meet/${encodeURIComponent(publishedMeetSlug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="universal-meet-open-link"
                  className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <span>Open /meet/{publishedMeetSlug} ↗</span>
                </a>
                <button
                  type="button"
                  disabled={isUpdatingTicker}
                  data-testid="universal-meet-update-ticker-btn"
                  onClick={() => void handleUpdateUniversalTicker()}
                  className="ap-btn-primary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <span>{isUpdatingTicker ? 'Updating…' : 'Update Live Ticker'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Interactive Coach Attendance & Bus RSVP Roster */}
      <section
        data-testid="coach-bus-rsvp-roster"
        className="rounded-2xl liquid-glass p-4 space-y-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              {busMode === 'NONE' ? 'Attendance Roster' : 'Bus & Attendance Roster'}
            </h3>
            <span className="font-mono font-semibold text-ap-muted dark:text-ap-muted-dark">
              {goingList.length} Going
              {busMode !== 'NONE'
                ? ` · Bus ${busCount} · Parent ${parentCount} · Self ${selfCount}`
                : ''}
            </span>
          </div>
          <button
            type="button"
            data-testid="meet-logistics-print-ice-btn"
            onClick={handlePrintBusIceSheet}
            className="ap-btn-secondary min-h-[44px] sm:!min-h-[34px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ClipboardText className="w-3.5 h-3.5" />
            <span>Print Bus + ICE Emergency Sheet</span>
          </button>
        </div>

        {activeAthletes.length === 0 ? (
          <div className="text-ap-muted dark:text-ap-muted-dark">
            No active roster athletes yet.
          </div>
        ) : (
          <div className="divide-y divide-ap-frame/10 dark:divide-ap-edge-dark rounded-xl border border-ap-frame/15 dark:border-ap-edge-dark overflow-hidden bg-white dark:bg-ap-carbon">
            {activeAthletes.map((ath) => {
              const rsvp = rsvpByMem.get(ath.membershipId);
              const status = rsvp?.status || 'UNDECIDED';
              const travel = rsvp?.travelMode || (busMode !== 'NONE' ? 'TEAM_BUS' : 'PARENT_PICKUP');
              return (
                <div
                  key={ath.membershipId}
                  data-testid={`coach-rsvp-row-${ath.membershipId}`}
                  className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-sm text-ap-ink dark:text-ap-chalk">
                      {ath.invitedName}
                    </span>
                    {rsvp?.note && (
                      <span className="ml-2 text-2xs text-ap-muted dark:text-ap-muted-dark">
                        &ldquo;{rsvp.note}&rdquo;
                      </span>
                    )}
                  </div>

                  {meet.eventId && onSubmitAthleteRsvp ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`coach-rsvp-going-${ath.membershipId}`}
                        aria-pressed={status === 'GOING'}
                        onClick={() =>
                          void onSubmitAthleteRsvp({
                            eventId: meet.eventId!,
                            membershipId: ath.membershipId,
                            status: 'GOING',
                            travelMode: travel,
                          })
                        }
                        className={`min-h-[32px] px-2.5 rounded-md font-semibold cursor-pointer border ${
                          status === 'GOING'
                            ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink border-transparent'
                            : 'bg-transparent border-ap-frame/20 dark:border-ap-edge-dark text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        Going
                      </button>
                      <button
                        type="button"
                        data-testid={`coach-rsvp-out-${ath.membershipId}`}
                        aria-pressed={status === 'OUT' || status === 'MEET_CONFLICT'}
                        onClick={() =>
                          void onSubmitAthleteRsvp({
                            eventId: meet.eventId!,
                            membershipId: ath.membershipId,
                            status: 'OUT',
                          })
                        }
                        className={`min-h-[32px] px-2.5 rounded-md font-semibold cursor-pointer border ${
                          status === 'OUT' || status === 'MEET_CONFLICT'
                            ? 'bg-rose-600 text-white border-transparent'
                            : 'bg-transparent border-ap-frame/20 dark:border-ap-edge-dark text-ap-muted dark:text-ap-muted-dark'
                        }`}
                      >
                        Out
                      </button>

                      {busMode !== 'NONE' && status !== 'OUT' && status !== 'MEET_CONFLICT' && (
                        <select
                          aria-label={`Transport mode for ${ath.invitedName}`}
                          data-testid={`coach-rsvp-bus-${ath.membershipId}`}
                          value={travel}
                          onChange={(e) =>
                            void onSubmitAthleteRsvp({
                              eventId: meet.eventId!,
                              membershipId: ath.membershipId,
                              status: status === 'UNDECIDED' ? 'GOING' : status,
                              travelMode: e.target.value as TeamEventTravelMode,
                            })
                          }
                          className="min-h-[32px] rounded-md border border-ap-frame/25 dark:border-ap-edge-dark bg-white dark:bg-ap-obsidian px-2 text-2xs font-semibold text-ap-ink dark:text-ap-chalk"
                        >
                          <option value="TEAM_BUS">Riding Team Bus</option>
                          <option value="PARENT_PICKUP">Parent Drive</option>
                          <option value="SELF_TRAVEL">Self / Carpool</option>
                        </select>
                      )}
                    </div>
                  ) : (
                    <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                      {status}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
