import React, { Suspense, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ExternalLink,
  Plus,
  Trash2,
  X,
} from '../icons/PhosphorIcons';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { formatPracticeTime12h } from '../../utils/workoutScheduleUtils';
import type { SaveTeamEventInput } from '../../utils/teamEventsApi';
import type {
  CuratedMeetAlbumLink,
  TeamEventRecord,
  TeamEventRsvpCounts,
  TeamEventRsvpRecord,
  TeamEventType,
  TeamEventVisibilityScope,
  TeamMembershipRecord,
} from '../../types';

const TeamCalendarSubscribeButton = lazyWithRetry(
  () =>
    import('../calendar/TeamCalendarSubscribeButton').then((m) => ({
      default: m.TeamCalendarSubscribeButton,
    })),
  { chunkKey: 'TeamCalendarSubscribeButton', restoreTab: 'coach' }
);

export interface CoachTeamEventsBarProps {
  teamId?: string | null;
  isDemoMode?: boolean;
  events: TeamEventRecord[];
  rsvpCountsByEventId: Record<string, TeamEventRsvpCounts>;
  rsvpsByEventId?: Record<string, TeamEventRsvpRecord[]>;
  memberships?: TeamMembershipRecord[];
  photoOptOutAthleteNames?: string[];
  isSaving?: boolean;
  onSaveEvent: (input: SaveTeamEventInput) => Promise<{ photoReleaseOptOutNames?: string[] } | void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
}

export const CoachTeamEventsBar: React.FC<CoachTeamEventsBarProps> = ({
  teamId,
  isDemoMode = false,
  events,
  rsvpCountsByEventId,
  rsvpsByEventId = {},
  memberships = [],
  photoOptOutAthleteNames = [],
  isSaving = false,
  onSaveEvent,
  onDeleteEvent,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<TeamEventType>('MEET');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('15:30');
  const [endTime, setEndTime] = useState('18:30');
  const [locationName, setLocationName] = useState('');
  const [locationAddress, setLocationAddress] = useState('');
  const [busDepartureTime, setBusDepartureTime] = useState('');
  const [busReturnTime, setBusReturnTime] = useState('');
  const [meetDelayMinutes, setMeetDelayMinutes] = useState('0');
  const [liveResultsUrl, setLiveResultsUrl] = useState('');
  const [liveResultsLabel, setLiveResultsLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [visibilityScope, setVisibilityScope] =
    useState<TeamEventVisibilityScope>('PUBLIC_HUB');
  const [albumLabel, setAlbumLabel] = useState('');
  const [albumUrl, setAlbumUrl] = useState('');
  const [albumVisibility, setAlbumVisibility] = useState<
    'TEAM_AND_FAMILIES_ONLY' | 'PUBLIC_HUB'
  >('TEAM_AND_FAMILIES_ONLY');
  const [preservedExtraAlbums, setPreservedExtraAlbums] = useState<CuratedMeetAlbumLink[]>([]);
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [expandedRsvpEventId, setExpandedRsvpEventId] = useState<string | null>(null);
  const [showMoreEventFields, setShowMoreEventFields] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [savedFerpaOptOutNames, setSavedFerpaOptOutNames] = useState<string[]>([]);

  const visibleEvents = useMemo(() => {
    const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date));
    return showAllEvents ? sorted : sorted.slice(0, 6);
  }, [events, showAllEvents]);

  const activeAthletes = useMemo(
    () => memberships.filter((m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'),
    [memberships]
  );

  const openNewComposer = () => {
    setEditingId(undefined);
    setTitle('');
    setEventType('MEET');
    setDate(new Date().toISOString().slice(0, 10));
    setStartTime('15:30');
    setEndTime('18:30');
    setLocationName('');
    setLocationAddress('');
    setBusDepartureTime('');
    setBusReturnTime('');
    setMeetDelayMinutes('0');
    setLiveResultsUrl('');
    setLiveResultsLabel('');
    setNotes('');
    setVisibilityScope('PUBLIC_HUB');
    setAlbumLabel('');
    setAlbumUrl('');
    setAlbumVisibility('TEAM_AND_FAMILIES_ONLY');
    setPreservedExtraAlbums([]);
    setErrorText(null);
    setShowMoreEventFields(false);
    setComposerOpen(true);
  };

  const openEditComposer = (ev: TeamEventRecord) => {
    setEditingId(ev.eventId);
    setTitle(ev.title);
    setEventType(ev.eventType);
    setDate(ev.date);
    setStartTime(ev.startTime || '');
    setEndTime(ev.endTime || '');
    setLocationName(ev.locationName || '');
    setLocationAddress(ev.locationAddress || '');
    setBusDepartureTime(ev.busDepartureTime || '');
    setBusReturnTime(ev.busReturnTime || '');
    setMeetDelayMinutes(String(ev.meetDelayMinutes || 0));
    setLiveResultsUrl(ev.liveResultsUrl || '');
    setLiveResultsLabel(ev.liveResultsLabel || '');
    setNotes(ev.notes || '');
    setVisibilityScope(ev.visibilityScope);
    const firstAlbum = ev.curatedAlbumLinks?.[0];
    setAlbumLabel(firstAlbum?.label || '');
    setAlbumUrl(firstAlbum?.url || '');
    setAlbumVisibility(firstAlbum?.visibility || 'TEAM_AND_FAMILIES_ONLY');
    setPreservedExtraAlbums((ev.curatedAlbumLinks || []).slice(1));
    setErrorText(null);
    setShowMoreEventFields(
      Boolean(
        ev.busDepartureTime ||
          ev.busReturnTime ||
          ev.liveResultsUrl ||
          ev.curatedAlbumLinks?.length ||
          ev.notes ||
          ev.locationAddress
      )
    );
    setComposerOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setErrorText('Event title and YYYY-MM-DD date are required.');
      return;
    }
    const primaryAlbum: CuratedMeetAlbumLink[] =
      albumUrl.trim() && /^https:\/\//i.test(albumUrl.trim())
        ? [
            {
              id: `alb_${Date.now().toString(36)}`,
              label: albumLabel.trim() || 'Meet Photos',
              url: albumUrl.trim(),
              visibility: albumVisibility,
              addedAt: new Date().toISOString(),
            },
          ]
        : [];
    const combinedAlbums = [...primaryAlbum, ...preservedExtraAlbums].slice(0, 5);
    const curatedAlbumLinks: CuratedMeetAlbumLink[] | undefined =
      combinedAlbums.length > 0 ? combinedAlbums : undefined;

    try {
      setErrorText(null);
      const saveResult = await onSaveEvent({
        ...(editingId ? { eventId: editingId } : {}),
        title: title.trim(),
        eventType,
        date,
        ...(startTime.trim() ? { startTime: startTime.trim() } : {}),
        ...(endTime.trim() ? { endTime: endTime.trim() } : {}),
        ...(locationName.trim() ? { locationName: locationName.trim() } : {}),
        ...(locationAddress.trim() ? { locationAddress: locationAddress.trim() } : {}),
        ...(busDepartureTime.trim() ? { busDepartureTime: busDepartureTime.trim() } : {}),
        ...(busReturnTime.trim() ? { busReturnTime: busReturnTime.trim() } : {}),
        meetDelayMinutes: Math.max(0, Number(meetDelayMinutes) || 0),
        ...(liveResultsUrl.trim() ? { liveResultsUrl: liveResultsUrl.trim() } : {}),
        ...(liveResultsLabel.trim() ? { liveResultsLabel: liveResultsLabel.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        visibilityScope,
        ...(curatedAlbumLinks ? { curatedAlbumLinks } : {}),
      });
      const resultNames =
        saveResult && Array.isArray(saveResult.photoReleaseOptOutNames)
          ? saveResult.photoReleaseOptOutNames
          : albumVisibility === 'PUBLIC_HUB' && curatedAlbumLinks?.length
            ? photoOptOutAthleteNames
            : [];
      setSavedFerpaOptOutNames(resultNames);
      setComposerOpen(false);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to save event.');
    }
  };

  return (
    <section
      data-testid="coach-team-events-bar"
      className="rounded-2xl liquid-glass px-3.5 py-3 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
          <Calendar className="w-4 h-4 text-ap-cobalt dark:text-ap-volt shrink-0" />
          <span>Team Events &amp; RSVP Logistics ({events.length})</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {events.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllEvents((v) => !v)}
              className="ap-btn-secondary !min-h-[36px] px-2.5 py-1 text-2xs font-semibold cursor-pointer"
            >
              {showAllEvents ? 'Show Next 6' : `Show All (${events.length})`}
            </button>
          )}
          <Suspense fallback={null}>
            <TeamCalendarSubscribeButton
              teamId={teamId}
              isDemoMode={isDemoMode}
              canRotate
              compact
              label="Feed"
              testId="coach-events-calendar-subscribe-btn"
            />
          </Suspense>
          <button
            type="button"
            data-testid="coach-add-team-event-btn"
            onClick={openNewComposer}
            className="ap-btn-primary !min-h-[36px] px-3 py-1 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Event</span>
          </button>
        </div>
      </div>

      {visibleEvents.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
          {visibleEvents.map((ev) => {
            const counts = rsvpCountsByEventId[ev.eventId] || {
              going: 0,
              out: 0,
              late: 0,
              conflict: 0,
              undecided: 0,
            };
            const safeLiveUrl =
              ev.liveResultsUrl && /^https:\/\//i.test(ev.liveResultsUrl.trim())
                ? ev.liveResultsUrl.trim()
                : null;
            return (
              <div
                key={ev.eventId}
                data-testid={`coach-event-chip-${ev.eventId}`}
                className="rounded-xl ap-card-inset p-2.5 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditComposer(ev)}
                    className="mr-action-quiet rounded-2xl text-left min-w-0 flex-1 px-2 py-1 cursor-pointer"
                  >
                    <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                      {ev.title}
                    </div>
                    <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark truncate">
                      {ev.date}
                      {ev.startTime
                        ? ` · ${formatPracticeTime12h(ev.startTime) || ev.startTime}`
                        : ''}
                      {ev.busDepartureTime
                        ? ` · Bus ${formatPracticeTime12h(ev.busDepartureTime) || ev.busDepartureTime}`
                        : ''}
                    </div>
                  </button>
                  {safeLiveUrl && (
                    <a
                      href={safeLiveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open live results for ${ev.title}`}
                      className="text-ap-cobalt dark:text-ap-volt shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 font-mono text-2xs">
                  <button
                    type="button"
                    data-testid={`coach-event-rsvp-toggle-${ev.eventId}`}
                    onClick={() =>
                      setExpandedRsvpEventId((prev) => (prev === ev.eventId ? null : ev.eventId))
                    }
                    className="min-h-[44px] sm:min-h-[28px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 font-bold cursor-pointer"
                  >
                    {counts.going} Going ▾
                  </button>
                  {counts.late > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold">
                      {counts.late} Late
                    </span>
                  )}
                  {(counts.out > 0 || counts.conflict > 0) && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-800 dark:text-rose-300 font-bold">
                      {counts.out + counts.conflict} Out/Conflict
                    </span>
                  )}
                  {typeof ev.meetDelayMinutes === 'number' && ev.meetDelayMinutes > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 font-bold">
                      +{ev.meetDelayMinutes}m Delay
                    </span>
                  )}
                </div>

                {expandedRsvpEventId === ev.eventId && (() => {
                  const evRsvps = rsvpsByEventId[ev.eventId] || [];
                  const rsvpByMem = new Map(evRsvps.map((r) => [r.membershipId, r]));
                  const nameById = new Map(memberships.map((m) => [m.membershipId, m.invitedName]));
                  const goingList = evRsvps.filter((r) => r.status === 'GOING' || r.status === 'LATE');
                  const outList = evRsvps.filter((r) => r.status === 'OUT' || r.status === 'MEET_CONFLICT');
                  const unresponded = activeAthletes.filter((a) => !rsvpByMem.has(a.membershipId));
                  const busCount = goingList.filter((r) => r.travelMode === 'TEAM_BUS').length;
                  const parentPickupCount = goingList.filter((r) => r.travelMode === 'PARENT_PICKUP').length;
                  const selfCount = goingList.filter((r) => r.travelMode === 'SELF_TRAVEL').length;
                  return (
                    <div
                      data-testid={`coach-event-rsvp-manifest-${ev.eventId}`}
                      className="rounded-xl bg-[var(--mr-wb-surface)] p-2.5 space-y-1.5 text-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 font-mono font-bold text-ap-ink dark:text-ap-chalk">
                        <span>Bus Manifest &amp; RSVP Roster</span>
                        <span className="text-ap-muted dark:text-ap-muted-dark">
                          Bus {busCount} · Parent {parentPickupCount} · Self {selfCount}
                        </span>
                      </div>
                      {goingList.length > 0 && (
                        <div className="text-emerald-800 dark:text-emerald-300">
                          <strong>Going/Late ({goingList.length}):</strong>{' '}
                          {goingList
                            .map((r) => {
                              const nm = nameById.get(r.membershipId) || r.membershipId;
                              const tag =
                                r.travelMode === 'PARENT_PICKUP'
                                  ? ' (Parent)'
                                  : r.travelMode === 'SELF_TRAVEL'
                                    ? ' (Self)'
                                    : r.travelMode === 'TEAM_BUS'
                                      ? ' (Bus)'
                                      : '';
                              return `${nm}${tag}${r.note ? ` — "${r.note}"` : ''}`;
                            })
                            .join(', ')}
                        </div>
                      )}
                      {outList.length > 0 && (
                        <div className="text-rose-700 dark:text-rose-300">
                          <strong>Out/Conflict ({outList.length}):</strong>{' '}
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
                            .slice(0, 12)
                            .map((a) => a.invitedName)
                            .join(', ')}
                          {unresponded.length > 12 ? ` +${unresponded.length - 12} more` : ''}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {Array.isArray(ev.curatedAlbumLinks) &&
                  ev.curatedAlbumLinks.some((a) => /^https:\/\//i.test(a.url.trim())) && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {ev.curatedAlbumLinks
                        .filter((a) => /^https:\/\//i.test(a.url.trim()))
                        .map((album) => (
                          <a
                            key={album.id}
                            data-testid={`coach-event-album-link-${ev.eventId}`}
                            href={album.url.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mr-action-quiet rounded-full inline-flex items-center gap-1 px-2.5 py-0.5 bg-[var(--ap-school-accent-tint)] ap-text-brand font-mono text-2xs font-bold"
                          >
                            <span>{album.label || 'Meet Photos'}</span>
                            <span className="opacity-70">
                              ({album.visibility === 'PUBLIC_HUB' ? 'Public' : 'Team'})
                            </span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ))}
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      )}

      {savedFerpaOptOutNames.length > 0 && (
        <div
          role="status"
          data-testid="saved-event-photo-optout-warning"
          className="rounded-xl px-3 py-2 text-2xs font-semibold ap-status-caution flex items-center justify-between gap-2"
        >
          <span>
            FERPA Reminder: Ensure {savedFerpaOptOutNames.join(', ')} are excluded from any public
            photo album link.
          </span>
          <button
            type="button"
            onClick={() => setSavedFerpaOptOutNames([])}
            className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[28px] px-2.5 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {composerOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          data-testid="coach-team-event-composer"
          className="rounded-2xl mr-open-surface p-3.5 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-ap-ink dark:text-ap-chalk">
              {editingId ? 'Edit Team Event' : 'Create Team Event'}
            </span>
            <div className="flex items-center gap-1.5">
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    void onDeleteEvent(editingId);
                    setComposerOpen(false);
                  }}
                  className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[32px] px-2.5 text-rose-600 dark:text-rose-400 inline-flex items-center gap-1 text-2xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}
              <button
                type="button"
                aria-label="Close event form"
                onClick={() => setComposerOpen(false)}
                className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {errorText && (
            <div role="alert" className="rounded-xl px-2.5 py-1.5 text-2xs font-semibold ap-status-caution">
              {errorText}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              required
              data-testid="coach-event-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Event title (e.g. League Finals #2)"
              className="sm:col-span-2 min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
            />
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as TeamEventType)}
              className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono"
            >
              <option value="MEET">Meet</option>
              <option value="PRACTICE">Practice</option>
              <option value="BUS_TRAVEL">Bus Travel</option>
              <option value="TEAM_MEETING">Team Meeting</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="date"
              required
              data-testid="coach-event-date-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 font-mono"
            />
            <input
              type="text"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              placeholder="Start time (e.g. 15:30)"
              className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 font-mono"
            />
            <input
              type="text"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="Venue / Stadium"
              className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
            />
          </div>

          <div>
            <button
              type="button"
              data-testid="coach-event-more-options-btn"
              aria-expanded={showMoreEventFields}
              onClick={() => setShowMoreEventFields((prev) => !prev)}
              className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[36px] px-3 text-xs ap-text-brand cursor-pointer"
            >
              {showMoreEventFields
                ? 'Hide bus, live timing & photo options'
                : '+ Bus times, live timing link, photos & notes'}
            </button>
          </div>

          {showMoreEventFields && (
            <div className="space-y-2 pt-2 border-t border-[var(--mr-wb-hairline)]">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  placeholder="End time (18:30)"
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono"
                />
                <input
                  type="text"
                  value={busDepartureTime}
                  onChange={(e) => setBusDepartureTime(e.target.value)}
                  placeholder="Bus departure (14:00)"
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono"
                />
                <input
                  type="text"
                  value={busReturnTime}
                  onChange={(e) => setBusReturnTime(e.target.value)}
                  placeholder="Bus return (20:30)"
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono"
                />
                <input
                  type="text"
                  value={locationAddress}
                  onChange={(e) => setLocationAddress(e.target.value)}
                  placeholder="Street address (for Maps)"
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="url"
                  data-testid="coach-event-live-url-input"
                  value={liveResultsUrl}
                  onChange={(e) => setLiveResultsUrl(e.target.value)}
                  placeholder="Live timing URL (AthleticLIVE, MileSplit…)"
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 font-mono"
                />
                <input
                  type="text"
                  data-testid="coach-event-live-label-input"
                  value={liveResultsLabel}
                  onChange={(e) => setLiveResultsLabel(e.target.value)}
                  placeholder="Timing label (auto-detected if blank)"
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
                />
                <select
                  value={visibilityScope}
                  onChange={(e) => setVisibilityScope(e.target.value as TeamEventVisibilityScope)}
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-sans"
                >
                  <option value="PUBLIC_HUB">Public Hub + Team</option>
                  <option value="TEAM_AND_FAMILIES_ONLY">Team &amp; Families Only</option>
                  <option value="STAFF_ONLY">Staff Only</option>
                </select>
              </div>

              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes (e.g. Bring warmups, spike check at gate B)"
                className="w-full min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5"
              />

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={meetDelayMinutes}
                  onChange={(e) => setMeetDelayMinutes(e.target.value)}
                  placeholder="Delay mins"
                  aria-label="Meet delay minutes"
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono"
                />
                <input
                  type="text"
                  value={albumLabel}
                  onChange={(e) => setAlbumLabel(e.target.value)}
                  placeholder="Photo album label"
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2"
                />
                <input
                  type="url"
                  value={albumUrl}
                  onChange={(e) => setAlbumUrl(e.target.value)}
                  placeholder="https://photos.app.goo.gl/..."
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-mono"
                />
                <select
                  value={albumVisibility}
                  onChange={(e) =>
                    setAlbumVisibility(e.target.value as 'TEAM_AND_FAMILIES_ONLY' | 'PUBLIC_HUB')
                  }
                  className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 font-sans"
                >
                  <option value="TEAM_AND_FAMILIES_ONLY">Album: Team &amp; Families</option>
                  <option value="PUBLIC_HUB">Album: Public Hub</option>
                </select>
              </div>
            </div>
          )}

          {albumVisibility === 'PUBLIC_HUB' && photoOptOutAthleteNames.length > 0 && (
            <div
              role="alert"
              data-testid="event-photo-optout-warning"
              className="rounded-lg px-3 py-2 text-2xs font-semibold ap-status-caution flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                FERPA Photo Opt-Out Active for {photoOptOutAthleteNames.join(', ')}. Switch album
                visibility to Team &amp; Families or ensure those athletes do not appear in this
                public album.
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={isSaving}
              data-testid="coach-save-team-event-btn"
              className="ap-btn-primary !min-h-[36px] px-4 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Saving…' : 'Save Team Event'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};

export default CoachTeamEventsBar;
