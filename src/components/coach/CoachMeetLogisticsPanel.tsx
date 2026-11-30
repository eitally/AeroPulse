import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Trash2,
} from '../icons/PhosphorIcons';
import { formatMeetShortDate, type ScheduledMeetItem } from '../../utils/meetDayScheduleHelpers';
import { resolveLiveTimingProvider } from '../../utils/liveTimingUrl';
import type { SaveTeamEventInput } from '../../utils/teamEventsApi';
import type {
  CuratedMeetAlbumLink,
  TeamEventRsvpRecord,
  TeamMembershipRecord,
} from '../../types';

export interface CoachMeetLogisticsPanelProps {
  meet: ScheduledMeetItem;
  rsvps: TeamEventRsvpRecord[];
  memberships: TeamMembershipRecord[];
  photoOptOutAthleteNames: string[];
  isSaving?: boolean;
  onSaveMeetEvent: (
    input: SaveTeamEventInput
  ) => Promise<{ photoReleaseOptOutNames?: string[] } | void>;
  onDeleteMeetEvent?: (eventId: string) => Promise<void>;
}

export const CoachMeetLogisticsPanel: React.FC<CoachMeetLogisticsPanelProps> = ({
  meet,
  rsvps,
  memberships,
  photoOptOutAthleteNames,
  isSaving = false,
  onSaveMeetEvent,
  onDeleteMeetEvent,
}) => {
  const [title, setTitle] = useState(meet.title);
  const [date, setDate] = useState(meet.date);
  const [startTime, setStartTime] = useState(meet.startTime || '');
  const [endTime, setEndTime] = useState(meet.endTime || '');
  const [locationName, setLocationName] = useState(meet.locationName || '');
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

  useEffect(() => {
    setTitle(meet.title);
    setDate(meet.date);
    setStartTime(meet.startTime || '');
    setEndTime(meet.endTime || '');
    setLocationName(meet.locationName || '');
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
  }, [meet]);

  const activeAthletes = memberships.filter(
    (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );
  const nameById = new Map(memberships.map((m) => [m.membershipId, m.invitedName]));
  const rsvpByMem = new Map(rsvps.map((r) => [r.membershipId, r]));
  const goingList = rsvps.filter((r) => r.status === 'GOING' || r.status === 'LATE');
  const outList = rsvps.filter((r) => r.status === 'OUT' || r.status === 'MEET_CONFLICT');
  const unresponded = activeAthletes.filter((a) => !rsvpByMem.has(a.membershipId));
  const busCount = goingList.filter((r) => r.travelMode === 'TEAM_BUS').length;
  const parentCount = goingList.filter((r) => r.travelMode === 'PARENT_PICKUP').length;
  const selfCount = goingList.filter((r) => r.travelMode === 'SELF_TRAVEL').length;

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
      albumUrl.trim() && /^https:\/\//i.test(albumUrl.trim())
        ? [
            {
              id: meet.curatedAlbumLinks?.[0]?.id || `alb_${Date.now().toString(36)}`,
              label: albumLabel.trim() || 'Meet Photos',
              url: albumUrl.trim(),
              visibility: albumVisibility,
              addedAt: new Date().toISOString(),
            },
          ]
        : undefined;

    try {
      setErrorText(null);
      await onSaveMeetEvent({
        ...(meet.eventId ? { eventId: meet.eventId } : {}),
        title: title.trim(),
        eventType: 'MEET',
        date,
        ...(startTime.trim() ? { startTime: startTime.trim() } : {}),
        ...(endTime.trim() ? { endTime: endTime.trim() } : {}),
        ...(locationName.trim() ? { locationName: locationName.trim() } : {}),
        ...(busDepartureTime.trim() ? { busDepartureTime: busDepartureTime.trim() } : {}),
        ...(busReturnTime.trim() ? { busReturnTime: busReturnTime.trim() } : {}),
        meetDelayMinutes: Math.max(0, Number(meetDelayMinutes) || 0),
        ...(liveResultsUrl.trim() ? { liveResultsUrl: liveResultsUrl.trim() } : {}),
        ...(liveResultsLabel.trim()
          ? { liveResultsLabel: liveResultsLabel.trim() }
          : detectedProvider
            ? { liveResultsLabel: detectedProvider }
            : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        visibilityScope: meet.visibilityScope || 'PUBLIC_HUB',
        ...(curatedAlbumLinks ? { curatedAlbumLinks } : {}),
      });
      setSavedNotice(`Saved logistics for ${title.trim()} (${formatMeetShortDate(date)}).`);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to save meet details.');
    }
  };

  return (
    <div data-testid="coach-meet-logistics-panel" className="space-y-4">
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-2xl liquid-glass p-4 space-y-3.5 text-sm"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            Bus, Venue &amp; Live Timing Link
          </h3>
          {liveResultsUrl.trim() && /^https:\/\//i.test(liveResultsUrl.trim()) && (
            <a
              href={liveResultsUrl.trim()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-ap-pine/15 text-ap-pine dark:text-emerald-300 text-xs font-bold hover:underline"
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
            className="rounded-xl px-3 py-2 text-xs font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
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
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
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
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Bus Depart</span>
            <input
              type="text"
              value={busDepartureTime}
              onChange={(e) => setBusDepartureTime(e.target.value)}
              placeholder="07:15 AM"
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Bus Return</span>
            <input
              type="text"
              value={busReturnTime}
              onChange={(e) => setBusReturnTime(e.target.value)}
              placeholder="03:00 PM"
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
            />
          </label>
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
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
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
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Photo Album Label</span>
            <input
              type="text"
              value={albumLabel}
              onChange={(e) => setAlbumLabel(e.target.value)}
              placeholder="Meet Photos"
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Photo Album URL</span>
            <input
              type="url"
              value={albumUrl}
              onChange={(e) => setAlbumUrl(e.target.value)}
              placeholder="https://photos.app.goo.gl/..."
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3 font-mono text-sm"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-bold text-ap-muted dark:text-ap-muted-dark">Album Visibility</span>
            <select
              value={albumVisibility}
              onChange={(e) =>
                setAlbumVisibility(e.target.value as 'TEAM_AND_FAMILIES_ONLY' | 'PUBLIC_HUB')
              }
              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5 text-sm"
            >
              <option value="TEAM_AND_FAMILIES_ONLY">Team &amp; Families Only</option>
              <option value="PUBLIC_HUB">Public Hub</option>
            </select>
          </label>
        </div>

        {albumVisibility === 'PUBLIC_HUB' && photoOptOutAthleteNames.length > 0 && (
          <div
            role="alert"
            className="rounded-xl px-3 py-2 text-xs font-semibold ap-status-caution flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              FERPA Photo Opt-Out Active for {photoOptOutAthleteNames.join(', ')}. Keep albums on
              Team &amp; Families or exclude those athletes from public galleries.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="submit"
            disabled={isSaving}
            data-testid="meet-logistics-save-btn"
            className="ap-btn-primary !min-h-[40px] px-4 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {isSaving ? 'Saving…' : 'Save Logistics'}
          </button>
          {meet.eventId && onDeleteMeetEvent && (
            <button
              type="button"
              onClick={() => void onDeleteMeetEvent(meet.eventId!)}
              className="min-h-[40px] px-3 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Meet</span>
            </button>
          )}
        </div>
      </form>

      {/* Bus Manifest & RSVP Roster */}
      <section className="rounded-2xl liquid-glass p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            Bus Manifest &amp; Family RSVPs
          </h3>
          <span className="font-mono font-bold text-ap-muted dark:text-ap-muted-dark">
            Bus {busCount} · Parent {parentCount} · Self {selfCount}
          </span>
        </div>

        {goingList.length > 0 && (
          <div className="text-emerald-800 dark:text-emerald-300">
            <strong>Going/Late ({goingList.length}):</strong>{' '}
            {goingList
              .map((r) => {
                const nm = nameById.get(r.membershipId) || r.membershipId;
                const mode =
                  r.travelMode === 'PARENT_PICKUP'
                    ? ' (Parent)'
                    : r.travelMode === 'SELF_TRAVEL'
                      ? ' (Self)'
                      : r.travelMode === 'TEAM_BUS'
                        ? ' (Bus)'
                        : '';
                return `${nm}${mode}${r.note ? ` — "${r.note}"` : ''}`;
              })
              .join(', ')}
          </div>
        )}

        {outList.length > 0 && (
          <div className="text-rose-700 dark:text-rose-300">
            <strong>Out / Conflict ({outList.length}):</strong>{' '}
            {outList
              .map(
                (r) =>
                  `${nameById.get(r.membershipId) || r.membershipId}${r.note ? ` ("${r.note}")` : ''}`
              )
              .join(', ')}
          </div>
        )}

        {unresponded.length > 0 && (
          <div className="text-ap-muted dark:text-ap-muted-dark">
            <strong>No Reply Yet ({unresponded.length}):</strong>{' '}
            {unresponded
              .slice(0, 14)
              .map((a) => a.invitedName)
              .join(', ')}
            {unresponded.length > 14 ? ` +${unresponded.length - 14} more` : ''}
          </div>
        )}
      </section>
    </div>
  );
};
