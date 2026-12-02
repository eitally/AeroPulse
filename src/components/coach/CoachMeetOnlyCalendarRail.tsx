import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  X,
} from '../icons/PhosphorIcons';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import {
  buildMeetMonthGrid,
  formatMeetMonthLabel,
  formatMeetShortDate,
  type ScheduledMeetItem,
} from '../../utils/meetDayScheduleHelpers';
import type { SaveTeamEventInput } from '../../utils/teamEventsApi';
import type {
  TeamBusMode,
  TeamEventRsvpCounts,
  TeamEventVisibilityScope,
} from '../../types';

const TeamCalendarSubscribeButton = lazyWithRetry(
  () =>
    import('../calendar/TeamCalendarSubscribeButton').then((m) => ({
      default: m.TeamCalendarSubscribeButton,
    })),
  { chunkKey: 'TeamCalendarSubscribeButton', restoreTab: 'coach' }
);

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export interface CoachMeetOnlyCalendarRailProps {
  teamId?: string | null;
  isDemoMode?: boolean;
  isXcOnlyTeam?: boolean;
  todayIso: string;
  meets: ScheduledMeetItem[];
  selectedMeetId: string | null;
  rsvpCountsByEventId: Record<string, TeamEventRsvpCounts>;
  photoOptOutAthleteNames?: string[];
  isSaving?: boolean;
  openComposerSignal?: number;
  onSelectMeet: (meetId: string) => void;
  onSaveMeetEvent: (
    input: SaveTeamEventInput
  ) => Promise<{ photoReleaseOptOutNames?: string[]; event?: { eventId: string } } | void>;
}

export const CoachMeetOnlyCalendarRail: React.FC<CoachMeetOnlyCalendarRailProps> = ({
  teamId,
  isDemoMode = false,
  isXcOnlyTeam = false,
  todayIso,
  meets,
  selectedMeetId,
  rsvpCountsByEventId,
  photoOptOutAthleteNames = [],
  isSaving = false,
  openComposerSignal = 0,
  onSelectMeet,
  onSaveMeetEvent,
}) => {
  const selectedMeet = meets.find((m) => m.id === selectedMeetId) || meets[0] || null;

  const initialAnchorIso = selectedMeet?.date || todayIso;
  const [viewYear, setViewYear] = useState<number>(() => Number(initialAnchorIso.slice(0, 4)) || 2026);
  const [viewMonth, setViewMonth] = useState<number>(
    () => Math.max(0, Math.min(11, (Number(initialAnchorIso.slice(5, 7)) || 1) - 1))
  );

  // Sync displayed calendar month when user picks a meet in another month
  useEffect(() => {
    if (!selectedMeet?.date || !/^\d{4}-\d{2}-\d{2}$/.test(selectedMeet.date)) return;
    const yr = Number(selectedMeet.date.slice(0, 4));
    const mo = Number(selectedMeet.date.slice(5, 7)) - 1;
    if (!Number.isNaN(yr) && !Number.isNaN(mo)) {
      setViewYear(yr);
      setViewMonth(mo);
    }
  }, [selectedMeet?.date]);

  const [composerOpen, setComposerOpen] = useState(false);

  useEffect(() => {
    if (openComposerSignal > 0) {
      setComposerOpen(true);
    }
  }, [openComposerSignal]);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => {
    // Default new meet date to next Saturday (or +7d), never accidentally implying today is a meet
    const base = new Date(`${todayIso}T12:00:00Z`);
    if (Number.isNaN(base.getTime())) return todayIso;
    const daysToSat = (6 - base.getUTCDay() + 7) % 7 || 7;
    base.setUTCDate(base.getUTCDate() + daysToSat);
    return base.toISOString().slice(0, 10);
  });
  const [startTime, setStartTime] = useState('09:00');
  const [locationName, setLocationName] = useState('');
  const [meetHostingMode, setMeetHostingMode] = useState<'AWAY' | 'HOME'>('AWAY');
  const [meetSportMode, setMeetSportMode] = useState<'TRACK_FIELD' | 'CROSS_COUNTRY'>(() => {
    if (isXcOnlyTeam) return 'CROSS_COUNTRY';
    const mo = Number(todayIso.slice(5, 7));
    return mo >= 8 && mo <= 11 ? 'CROSS_COUNTRY' : 'TRACK_FIELD';
  });
  const [courseDistanceLabel, setCourseDistanceLabel] = useState('5K');

  useEffect(() => {
    if (isXcOnlyTeam) {
      setMeetSportMode('CROSS_COUNTRY');
    }
  }, [isXcOnlyTeam]);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [busMode, setBusMode] = useState<TeamBusMode>('NONE');
  const [busDepartureTime, setBusDepartureTime] = useState('');
  const [busReturnTime, setBusReturnTime] = useState('');
  const [liveResultsUrl, setLiveResultsUrl] = useState('');
  const [liveResultsLabel, setLiveResultsLabel] = useState('');
  const [visibilityScope, setVisibilityScope] = useState<TeamEventVisibilityScope>('PUBLIC_HUB');
  const [notes, setNotes] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const meetCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of meets) {
      map.set(m.date, (map.get(m.date) || 0) + 1);
    }
    return map;
  }, [meets]);

  const monthCells = useMemo(
    () => buildMeetMonthGrid(viewYear, viewMonth, meetCountByDate, todayIso),
    [viewYear, viewMonth, meetCountByDate, todayIso]
  );

  const hasMeetToday = meetCountByDate.has(todayIso);

  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1, 12, 0, 0));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  };

  const handleOpenNewMeet = () => {
    setTitle('');
    setStartTime('09:00');
    setLocationName('');
    setMeetHostingMode('AWAY');
    setBusMode('NONE');
    setBusDepartureTime('');
    setBusReturnTime('');
    setLiveResultsUrl('');
    setLiveResultsLabel('');
    setVisibilityScope('PUBLIC_HUB');
    setNotes('');
    setShowMoreOptions(false);
    setErrorText(null);
    setComposerOpen(true);
  };

  const handleSubmitMeet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setErrorText('Meet name and date are required.');
      return;
    }

    try {
      setErrorText(null);
      const res = await onSaveMeetEvent({
        title: title.trim(),
        eventType: 'MEET',
        date,
        ...(startTime.trim() ? { startTime: startTime.trim() } : {}),
        ...(locationName.trim() ? { locationName: locationName.trim() } : {}),
        meetHostingMode,
        meetSportMode: isXcOnlyTeam ? 'CROSS_COUNTRY' : meetSportMode,
        ...((isXcOnlyTeam || meetSportMode === 'CROSS_COUNTRY') && courseDistanceLabel.trim()
          ? { courseDistanceLabel: courseDistanceLabel.trim() }
          : {}),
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
        ...(liveResultsUrl.trim() ? { liveResultsUrl: liveResultsUrl.trim() } : {}),
        ...(liveResultsLabel.trim() ? { liveResultsLabel: liveResultsLabel.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        visibilityScope,
      });
      if (res && res.event?.eventId) {
        onSelectMeet(res.event.eventId);
      }
      setComposerOpen(false);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to save meet.');
    }
  };

  return (
    <aside
      data-testid="coach-meet-calendar-rail"
      className="space-y-3"
      aria-label="Meet Calendar and Season Schedule"
    >
      {/* Meet-Only Mini Calendar Card */}
      <section className="rounded-2xl liquid-glass p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-ap-clay dark:text-ap-volt shrink-0" />
            <span className="text-xs font-extrabold uppercase tracking-wider text-ap-ink dark:text-ap-chalk">
              Meet Calendar
            </span>
          </div>
          <div className="flex items-center gap-1">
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
              onClick={handleOpenNewMeet}
              className="ap-btn-primary !min-h-[36px] px-2.5 py-1 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Schedule Meet</span>
            </button>
          </div>
        </div>

        {/* Month Switcher */}
        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => shiftMonth(-1)}
            className="min-h-[34px] min-w-[34px] rounded-lg ap-card-inset inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
            {formatMeetMonthLabel(viewYear, viewMonth)}
          </span>
          <button
            type="button"
            aria-label="Next month"
            onClick={() => shiftMonth(1)}
            className="min-h-[34px] min-w-[34px] rounded-lg ap-card-inset inline-flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Calendar Grid (Strictly Meets Only) */}
        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAY_LABELS.map((w, idx) => (
            <div
              key={`${w}-${idx}`}
              className="text-[11px] font-mono font-bold text-ap-muted dark:text-ap-muted-dark pb-0.5"
            >
              {w}
            </div>
          ))}
          {monthCells.map((cell) => {
            const isSelectedDate = selectedMeet?.date === cell.iso;
            const hasMeet = cell.meetCount > 0;
            const matchingMeet = hasMeet ? meets.find((m) => m.date === cell.iso) : undefined;
            return (
              <button
                key={cell.iso}
                type="button"
                disabled={!hasMeet}
                data-testid={hasMeet ? `meet-cal-day-${cell.iso}` : undefined}
                title={
                  matchingMeet
                    ? `${matchingMeet.title} (${formatMeetShortDate(cell.iso)})`
                    : cell.isToday
                      ? 'Today — No meet scheduled'
                      : undefined
                }
                onClick={() => {
                  if (matchingMeet) onSelectMeet(matchingMeet.id);
                }}
                className={`h-8 rounded-lg text-xs font-mono tabular-nums flex flex-col items-center justify-center transition-colors relative ${
                  !cell.inMonth ? 'opacity-30' : ''
                } ${
                  isSelectedDate && hasMeet
                    ? 'bg-ap-clay text-white font-black shadow-xs cursor-pointer'
                    : hasMeet
                      ? 'bg-ap-clay/15 dark:bg-ap-volt/20 text-ap-clay dark:text-ap-volt font-extrabold hover:bg-ap-clay/25 cursor-pointer'
                      : cell.isToday
                        ? 'ring-1 ring-ap-frame/40 dark:ring-white/30 text-ap-ink dark:text-ap-chalk font-bold cursor-default'
                        : 'text-ap-muted dark:text-ap-muted-dark cursor-default'
                }`}
              >
                <span>{cell.day}</span>
                {hasMeet && (
                  <span
                    aria-hidden="true"
                    className={`w-1 h-1 rounded-full ${
                      isSelectedDate ? 'bg-ap-volt' : 'bg-ap-clay dark:bg-ap-volt'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Clear Today Anchor Note — eliminates phantom today-meet confusion */}
        <div
          data-testid="meet-calendar-today-legend"
          className="flex items-center justify-between text-[11px] text-ap-muted dark:text-ap-muted-dark pt-1 border-t border-ap-frame/15 dark:border-ap-edge-dark"
        >
          <span>
            {hasMeetToday
              ? `Meet scheduled today (${formatMeetShortDate(todayIso)})`
              : `Today (${formatMeetShortDate(todayIso)}): No meet scheduled`}
          </span>
          <span className="font-mono font-semibold">{meets.length} meets</span>
        </div>
      </section>

      {/* Inline + Schedule Meet Composer */}
      {composerOpen && (
        <form
          onSubmit={(e) => void handleSubmitMeet(e)}
          data-testid="coach-team-event-composer"
          className="rounded-2xl border border-ap-clay/30 dark:border-ap-volt/30 bg-white dark:bg-ap-obsidian p-3.5 space-y-2.5 text-xs shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-ap-ink dark:text-ap-chalk">Schedule New Meet</span>
            <button
              type="button"
              aria-label="Close schedule meet form"
              onClick={() => setComposerOpen(false)}
              className="min-h-[32px] min-w-[32px] rounded-lg ap-card-inset inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {errorText && (
            <div role="alert" className="rounded-lg px-2.5 py-1.5 text-2xs font-semibold ap-status-caution">
              {errorText}
            </div>
          )}

          <input
            type="text"
            required
            data-testid="coach-event-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Meet name (e.g. League Finals #2)"
            className="w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2.5"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              required
              data-testid="coach-event-date-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2 font-mono"
            />
            <input
              type="text"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              placeholder="Start (09:00)"
              className="min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2 font-mono"
            />
          </div>

          <input
            type="text"
            value={locationName}
            onChange={(e) => setLocationName(e.target.value)}
            placeholder={
              isXcOnlyTeam || meetSportMode === 'CROSS_COUNTRY'
                ? 'Course / Park (e.g. Crystal Springs)'
                : 'Venue / Stadium'
            }
            className="w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2.5"
          />

          {!isXcOnlyTeam && (
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Meet sport type">
              <button
                type="button"
                data-testid="coach-event-sport-track"
                aria-pressed={meetSportMode === 'TRACK_FIELD'}
                onClick={() => setMeetSportMode('TRACK_FIELD')}
                className={`min-h-[38px] rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                  meetSportMode === 'TRACK_FIELD'
                    ? 'bg-ap-ink text-[#F6F3EC] dark:bg-[#D8FF2A] dark:text-[#121413] border-transparent'
                    : 'border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk'
                }`}
              >
                Track &amp; Field
              </button>
              <button
                type="button"
                data-testid="coach-event-sport-xc"
                aria-pressed={meetSportMode === 'CROSS_COUNTRY'}
                onClick={() => setMeetSportMode('CROSS_COUNTRY')}
                className={`min-h-[38px] rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                  meetSportMode === 'CROSS_COUNTRY'
                    ? 'bg-[#1E4D36] text-[#F6F3EC] border-transparent'
                    : 'border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon text-ap-ink dark:text-ap-chalk'
                }`}
              >
                Cross Country
              </button>
            </div>
          )}

          {(isXcOnlyTeam || meetSportMode === 'CROSS_COUNTRY') && (
            <div className="space-y-1">
              <span className="block text-2xs font-mono font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                Course Distance (Varies by Course)
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {['5K', '3 Mile', '2.95 mi', '2 Mile'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCourseDistanceLabel(preset)}
                    className={`min-h-[30px] px-2 rounded-md font-mono text-2xs font-bold cursor-pointer ${
                      courseDistanceLabel === preset
                        ? 'bg-[#1E4D36] text-[#F6F3EC]'
                        : 'ap-card-inset text-ap-ink dark:text-ap-chalk'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
                <input
                  type="text"
                  data-testid="coach-event-course-distance-input"
                  aria-label="Custom XC course distance"
                  maxLength={32}
                  value={courseDistanceLabel}
                  onChange={(e) => setCourseDistanceLabel(e.target.value)}
                  placeholder="Custom (e.g. 2.93 mi)"
                  className="flex-1 min-w-[96px] min-h-[30px] rounded-md border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2 font-mono text-2xs"
                />
              </div>
            </div>
          )}

          <select
            aria-label="Meet hosting type"
            value={meetHostingMode}
            onChange={(e) => setMeetHostingMode(e.target.value as 'AWAY' | 'HOME')}
            className="w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2 text-xs font-semibold"
          >
            <option value="AWAY">
              {isXcOnlyTeam || meetSportMode === 'CROSS_COUNTRY'
                ? 'Away / Invite (Host Seeds Boxes)'
                : 'Away / Invite (Host Seeds Lanes)'}
            </option>
            <option value="HOME">
              {isXcOnlyTeam || meetSportMode === 'CROSS_COUNTRY'
                ? 'Home / Dual XC Meet'
                : 'Home / Dual (Auto-Seed Lanes in MeetReady)'}
            </option>
          </select>

          <button
            type="button"
            data-testid="coach-event-more-options-btn"
            aria-expanded={showMoreOptions}
            onClick={() => setShowMoreOptions((v) => !v)}
            className="min-h-[32px] text-2xs font-semibold text-ap-clay dark:text-ap-volt hover:underline cursor-pointer"
          >
            {showMoreOptions
              ? 'Hide bus & live timing options ▴'
              : '+ Bus transport & live timing link ▾'}
          </button>

          {showMoreOptions && (
            <div className="space-y-2 pt-1.5 border-t border-stone-200 dark:border-ap-edge-dark">
              <select
                aria-label="Bus transport mode"
                data-testid="coach-event-bus-mode-select"
                value={busMode}
                onChange={(e) => setBusMode(e.target.value as TeamBusMode)}
                className="w-full min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2 text-xs font-semibold"
              >
                <option value="NONE">No Bus (Families Drive)</option>
                <option value="ROUND_TRIP">Round-Trip Team Bus</option>
                <option value="TO_MEET_ONLY">Bus To Meet Only (Parents Drive Home)</option>
                <option value="RETURN_ONLY">Bus Return Only (Drop-Off at Meet)</option>
              </select>
              {busMode !== 'NONE' && (
                <div className="grid grid-cols-2 gap-2">
                  {(busMode === 'ROUND_TRIP' || busMode === 'TO_MEET_ONLY') && (
                    <input
                      type="text"
                      value={busDepartureTime}
                      onChange={(e) => setBusDepartureTime(e.target.value)}
                      placeholder="Bus depart (07:15 AM)"
                      className="min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2 font-mono"
                    />
                  )}
                  {(busMode === 'ROUND_TRIP' || busMode === 'RETURN_ONLY') && (
                    <input
                      type="text"
                      value={busReturnTime}
                      onChange={(e) => setBusReturnTime(e.target.value)}
                      placeholder="Bus return (03:00 PM)"
                      className="min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2 font-mono"
                    />
                  )}
                </div>
              )}
              <input
                type="url"
                data-testid="coach-event-live-url-input"
                value={liveResultsUrl}
                onChange={(e) => setLiveResultsUrl(e.target.value)}
                placeholder="Live timing URL (AthleticLIVE, MileSplit…)"
                className="w-full min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2.5 font-mono"
              />
              <input
                type="text"
                data-testid="coach-event-live-label-input"
                value={liveResultsLabel}
                onChange={(e) => setLiveResultsLabel(e.target.value)}
                placeholder="Timing label (auto-detected if blank)"
                className="w-full min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-stone-50 dark:bg-ap-carbon px-2.5"
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={isSaving}
              data-testid="coach-save-team-event-btn"
              className="ap-btn-primary !min-h-[38px] px-4 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Saving…' : 'Save Meet'}
            </button>
          </div>
        </form>
      )}

      {/* Season Meets List */}
      <section
        data-testid="coach-team-events-bar"
        className="rounded-2xl liquid-glass p-3 space-y-2"
      >
        <div className="px-1 text-2xs font-extrabold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
          Season Meets ({meets.length})
        </div>

        {meets.length === 0 ? (
          <div className="rounded-xl ap-card-inset p-3 text-xs text-ap-muted dark:text-ap-muted-dark">
            No meets scheduled yet. Click <strong>Schedule Meet</strong> above to add your first
            meet.
          </div>
        ) : (
          <div className="space-y-1.5">
            {meets.map((m) => {
              const isSelected = selectedMeet?.id === m.id;
              const counts = m.eventId ? rsvpCountsByEventId[m.eventId] : undefined;
              const hasLiveLink = Boolean(
                m.liveResultsUrl && /^https:\/\//i.test(m.liveResultsUrl.trim())
              );
              return (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`season-meet-item-${m.id}`}
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => onSelectMeet(m.id)}
                  className={`w-full text-left rounded-xl p-3 border transition-colors cursor-pointer space-y-1 ${
                    isSelected
                      ? 'bg-ap-obsidian text-ap-chalk border-ap-obsidian dark:bg-ap-carbon dark:border-ap-volt'
                      : 'ap-card-inset border-transparent hover:border-ap-clay/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-extrabold text-sm leading-snug line-clamp-2">{m.title}</div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-md font-mono text-[11px] font-bold ${
                        isSelected
                          ? 'bg-ap-volt text-ap-volt-ink'
                          : 'bg-ap-clay/15 text-ap-clay dark:bg-ap-volt/15 dark:text-ap-volt'
                      }`}
                    >
                      {formatMeetShortDate(m.date)}
                    </span>
                  </div>
                  <div
                    className={`text-xs truncate ${
                      isSelected ? 'text-stone-300' : 'text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    {m.locationName || 'Venue TBD'}
                    {m.startTime ? ` · ${m.startTime}` : ''}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono text-[11px]">
                    {counts && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold ${
                          isSelected
                            ? 'bg-white/15 text-ap-chalk'
                            : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        {counts.going} Going
                      </span>
                    )}
                    {counts && counts.out + counts.conflict > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold ${
                          isSelected
                            ? 'bg-rose-400/25 text-rose-200'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {counts.out + counts.conflict} Out
                      </span>
                    )}
                    {hasLiveLink && (
                      <span
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-bold ${
                          isSelected
                            ? 'bg-ap-volt/20 text-ap-volt'
                            : 'bg-ap-pine/15 text-ap-pine dark:text-emerald-300'
                        }`}
                      >
                        <span>Live Link</span>
                        <ExternalLink className="w-3 h-3" />
                      </span>
                    )}
                    {m.curatedAlbumLinks && m.curatedAlbumLinks.length > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold ${
                          isSelected
                            ? 'bg-white/15 text-ap-chalk'
                            : 'bg-ap-cobalt/10 text-ap-cobalt dark:text-ap-volt'
                        }`}
                      >
                        {m.curatedAlbumLinks[0].label || 'Photos'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </aside>
  );
};
