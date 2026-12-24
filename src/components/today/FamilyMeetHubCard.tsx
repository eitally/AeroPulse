import React, { Suspense, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Timer,
  Trophy,
  Users,
} from '../icons/PhosphorIcons';
import { useTeamEvents } from '../../hooks/useTeamEvents';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { formatRaceTimingBadgeLabel, isHandTimedRaceData } from '../../utils/raceTimingBadge';
import { formatPracticeTime12h } from '../../utils/workoutScheduleUtils';
import { formatLiveTimingDisplayLabel } from '../../utils/liveTimingUrl';
import { updateTeamEventLiveTimingApi } from '../../utils/teamEventsApi';
import type {
  TeamEventRecord,
  TeamEventRsvpRecord,
  TeamEventRsvpStatus,
  TeamEventTravelMode,
  TeamMembershipRecord,
  TeamSummaryWithRole,
} from '../../types';

const TeamCalendarSubscribeButton = lazyWithRetry(
  () =>
    import('../calendar/TeamCalendarSubscribeButton').then((m) => ({
      default: m.TeamCalendarSubscribeButton,
    })),
  { chunkKey: 'TeamCalendarSubscribeButton', restoreTab: 'fitness' }
);
const BoardingRibbon = lazyWithRetry(
  () => import('../ui/BoardingRibbon').then((m) => ({ default: m.BoardingRibbon })),
  { chunkKey: 'BoardingRibbon', restoreTab: 'fitness' }
);

export interface FamilyMeetHubCardProps {
  activeTeam: TeamSummaryWithRole;
  todayIso: string;
  isSampleDemoMode?: boolean;
  selectedChildId?: string;
  onSelectChildId?: (membershipId: string) => void;
  hideUnlinkedNotice?: boolean;
  hideStopwatchButton?: boolean;
  hideHeader?: boolean;
  hideLatestSplits?: boolean;
}

function formatFamilyTimingBadge(
  meta: NonNullable<TeamMembershipRecord['coachRecordedActivities']>[number]['officialRaceData'],
  act: NonNullable<TeamMembershipRecord['coachRecordedActivities']>[number]
): string {
  if (!meta) return '';
  if (isHandTimedRaceData(meta, act)) {
    return formatRaceTimingBadgeLabel(meta, act);
  }
  const platform = meta.platform?.trim();
  return [platform, meta.displayFatTime, meta.placeFinish || 'Official']
    .filter(Boolean)
    .join(' · ');
}

function formatFamilyEventDate(iso?: string): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dt);
}

export const FamilyMeetHubCard: React.FC<FamilyMeetHubCardProps> = ({
  activeTeam,
  todayIso,
  isSampleDemoMode = false,
  selectedChildId: controlledSelectedChildId,
  onSelectChildId,
  hideUnlinkedNotice = false,
  hideStopwatchButton = false,
  hideHeader = false,
  hideLatestSplits = false,
}) => {
  const isXcOnlyTeam = activeTeam.brand.programDiscipline === 'CROSS_COUNTRY';
  const isDemoTeam =
    isSampleDemoMode ||
    activeTeam.brand.teamId.startsWith('demo_team_') ||
    activeTeam.brand.teamId.startsWith('demo-team-');

  const { events, myRsvps, rsvpsByEventId, error: eventsError, submitRsvp, loading } =
    useTeamEvents(activeTeam, isDemoTeam);

  const [savingRsvp, setSavingRsvp] = useState<boolean>(false);

  const rsvpByEventAndMember = useMemo(() => {
    const map = new Map<string, TeamEventRsvpRecord>();
    for (const r of [...Object.values(rsvpsByEventId).flat(), ...myRsvps]) {
      map.set(`${r.eventId}::${r.membershipId}`, r);
    }
    return map;
  }, [rsvpsByEventId, myRsvps]);

  const isAthleteView = activeTeam.myRole === 'ATHLETE';

  const myAthleteMembership = useMemo<TeamMembershipRecord | null>(
    () =>
      isAthleteView
        ? (activeTeam.memberships || []).find(
            (m) => m.membershipId === activeTeam.myMembershipId
          ) || null
        : null,
    [isAthleteView, activeTeam.memberships, activeTeam.myMembershipId]
  );

  const linkedChildren = useMemo<TeamMembershipRecord[]>(() => {
    if (isAthleteView) {
      return myAthleteMembership ? [myAthleteMembership] : [];
    }
    const linkedIds = new Set(activeTeam.myLinkedChildMembershipIds || []);
    const allAthletes = (activeTeam.memberships || []).filter(
      (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED'
    );
    if (linkedIds.size > 0) {
      return allAthletes.filter((m) => linkedIds.has(m.membershipId));
    }
    return isDemoTeam ? allAthletes.slice(0, 1) : [];
  }, [
    isAthleteView,
    myAthleteMembership,
    activeTeam.memberships,
    activeTeam.myLinkedChildMembershipIds,
    isDemoTeam,
  ]);

  const [internalSelectedChildId, setInternalSelectedChildId] = useState<string>(
    () => linkedChildren[0]?.membershipId || ''
  );
  const effectiveSelectedChildId = controlledSelectedChildId || internalSelectedChildId;

  const activeSubject = useMemo(
    () =>
      isAthleteView
        ? myAthleteMembership
        : linkedChildren.find((c) => c.membershipId === effectiveSelectedChildId) ||
          linkedChildren[0] ||
          null,
    [isAthleteView, myAthleteMembership, linkedChildren, effectiveSelectedChildId]
  );

  const [noteDraftByEvent, setNoteDraftByEvent] = useState<Record<string, string>>({});
  const [expandedNoteEventIds, setExpandedNoteEventIds] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [rsvpError, setRsvpError] = useState<string | null>(null);
  const isParentRole = activeTeam.myRole === 'PARENT_FOLLOWER';
  const canSubmitRsvp = isAthleteView || Boolean(activeSubject);
  const isUnlinkedParent = isParentRole && !activeSubject;

  const upcomingEvents = useMemo<TeamEventRecord[]>(
    () =>
      events
        .filter(
          (ev) =>
            ev.date >= todayIso &&
            ev.visibilityScope !== 'STAFF_ONLY' &&
            ev.eventType !== 'PRACTICE'
        )
        .slice(0, 4),
    [events, todayIso]
  );

  const upcomingMeetSchedule = useMemo(
    () =>
      (activeTeam.myMeetDaySchedule || [])
        .filter((item) => !item.meetDate || item.meetDate.slice(0, 10) >= todayIso)
        .filter(
          (item) =>
            !activeSubject ||
            !item.membershipId ||
            item.membershipId === activeSubject.membershipId
        )
        .slice(0, 5),
    [activeTeam.myMeetDaySchedule, activeSubject, todayIso]
  );

  const subjectLatestSplits = useMemo(() => {
    const recorded = activeSubject?.coachRecordedActivities || [];
    return recorded
      .filter((a) => Boolean(a.officialRaceData))
      .sort((a, b) => String(b.startDateLocal).localeCompare(String(a.startDateLocal)))
      .slice(0, 3);
  }, [activeSubject]);

  const fanStopwatchHref = useMemo(() => {
    const teamParam = activeTeam.brand.slug || activeTeam.brand.joinCode || '';
    return teamParam ? `/fan?team=${encodeURIComponent(teamParam)}` : '/fan';
  }, [activeTeam.brand.slug, activeTeam.brand.joinCode]);

  const handleRsvp = async (
    eventId: string,
    status: TeamEventRsvpStatus,
    travelMode?: TeamEventTravelMode
  ) => {
    if (!canSubmitRsvp) {
      setFeedback(null);
      setRsvpError(
        'Your coach needs to link your student-athlete on the roster before you can submit RSVPs or bus pickup sign-outs.'
      );
      return;
    }
    const membershipId = activeSubject?.membershipId || activeTeam.myMembershipId;
    const noteDraftKey = `${eventId}::${membershipId}`;
    const note = noteDraftByEvent[noteDraftKey];
    setSavingRsvp(true);
    setFeedback(null);
    setRsvpError(null);
    try {
      const ok = await submitRsvp({ eventId, membershipId, status, travelMode, note });
      if (ok) {
        setFeedback(
          `Saved RSVP (${status.replace('_', ' ')}) for ${
            activeSubject?.invitedName || (isAthleteView ? 'you' : 'student-athlete')
          }.`
        );
      } else {
        setRsvpError(
          'Could not save RSVP or bus sign-out. Check your connection or confirm your parent-athlete link with your coach before relying on bus pickup.'
        );
      }
    } finally {
      setSavingRsvp(false);
    }
  };

  return (
    <section
      data-testid="family-meet-hub-card"
      className="mr-open-surface p-5 space-y-4"
    >
      {!hideHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wide text-ap-cobalt dark:text-ap-volt">
              <Users className="w-4 h-4 shrink-0" />
              <span>
                {activeTeam.brand.shortName || activeTeam.brand.name} ·{' '}
                {isAthleteView ? 'Athlete Meet Hub' : 'Family Hub'}
              </span>
            </div>
            <p className="text-xs font-sans text-ap-muted dark:text-ap-muted-dark mt-0.5">
              {isAthleteView
                ? 'Athlete Meet Hub · Meet schedule, 1-tap attendance RSVPs & latest timed splits'
                : 'Guardian view · Meet schedule, 1-tap attendance RSVPs & latest timed splits'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!hideStopwatchButton && (
              <a
                href={fanStopwatchHref}
                data-testid="family-hub-fan-stopwatch-link"
                className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Timer className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                <span>Live Timer</span>
              </a>
            )}

            <Suspense fallback={null}>
              <TeamCalendarSubscribeButton
                teamId={activeTeam.brand.teamId}
                isDemoMode={isDemoTeam}
                canRotate={false}
                compact
                label="Subscribe Calendar"
                testId="family-calendar-subscribe-btn"
              />
            </Suspense>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 ap-text-brand shrink-0" />
            <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              {isXcOnlyTeam ? 'Upcoming Races & Bus RSVP' : 'Upcoming Meets & Bus RSVP'}
            </h2>
          </div>
          <Suspense fallback={null}>
            <TeamCalendarSubscribeButton
              teamId={activeTeam.brand.teamId}
              isDemoMode={isDemoTeam}
              canRotate={false}
              compact
              label="Add to Calendar"
              testId="family-calendar-subscribe-btn"
            />
          </Suspense>
        </div>
      )}

      {!isAthleteView && linkedChildren.length > 1 && (() => {
        const nextMeet =
          upcomingEvents.find((ev) => ev.eventType === 'MEET') || upcomingEvents[0] || null;
        const allUpcomingSchedule = (activeTeam.myMeetDaySchedule || []).filter(
          (item) => !item.meetDate || item.meetDate.slice(0, 10) >= todayIso
        );
        const selectSibling = (membershipId: string) => {
          setInternalSelectedChildId(membershipId);
          onSelectChildId?.(membershipId);
        };
        return (
          <div
            data-testid="parent-siblings-meet-glance"
            className="rounded-xl ap-card-inset p-3 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                All Kids at This Meet
                {nextMeet ? (
                  <span className="font-normal text-ap-muted dark:text-ap-muted-dark">
                    {' '}· {nextMeet.title}
                  </span>
                ) : null}
              </div>
              {nextMeet?.date ? (
                <span className="font-mono text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                  {formatFamilyEventDate(nextMeet.date)}
                </span>
              ) : null}
            </div>
            <div className="divide-y divide-ap-frame/10 dark:divide-white/10">
              {linkedChildren.map((child) => {
                const isSelected = activeSubject?.membershipId === child.membershipId;
                const childRsvp = nextMeet
                  ? rsvpByEventAndMember.get(`${nextMeet.eventId}::${child.membershipId}`)
                  : undefined;
                const childEvents = allUpcomingSchedule.filter(
                  (item) => item.membershipId === child.membershipId && !item.scratched
                );
                const assignmentSummary =
                  childEvents.length > 0
                    ? childEvents
                        .slice(0, 2)
                        .map((item) =>
                          [
                            item.eventCode,
                            item.officialLaneOrHip || (item.officialHeat ? `H${item.officialHeat}` : ''),
                            item.eventStartTime || item.checkInCallTime || '',
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        )
                        .join(' | ')
                    : child.seedMarkOrFtp || child.squadGroup || 'Rostered';

                const rsvpBadge =
                  childRsvp?.status === 'GOING'
                    ? childRsvp.travelMode === 'PARENT_PICKUP'
                      ? { label: 'Parent Pickup', cls: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200' }
                      : childRsvp.travelMode === 'SELF_TRAVEL'
                        ? { label: 'Self Travel', cls: 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200' }
                        : { label: 'Team Bus', cls: 'ap-status-prime' }
                    : childRsvp?.status === 'LATE'
                      ? { label: 'Arriving Late', cls: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200' }
                      : childRsvp?.status === 'OUT' || childRsvp?.status === 'MEET_CONFLICT'
                        ? { label: 'Not Going', cls: 'ap-status-strained' }
                        : { label: 'Needs RSVP', cls: 'ap-status-info' };

                return (
                  <button
                    key={child.membershipId}
                    type="button"
                    data-testid={`sibling-meet-glance-row-${child.membershipId}`}
                    onClick={() => selectSibling(child.membershipId)}
                    className={`w-full text-left py-2 px-2.5 first:pt-1.5 last:pb-1.5 rounded-xl flex flex-wrap items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#B83A24]/8 dark:bg-[#D8FF2A]/10'
                        : 'hover:bg-white/60 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isSelected
                            ? 'bg-[#B83A24] dark:bg-[#D8FF2A]'
                            : 'bg-black/20 dark:bg-white/25'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                          {child.invitedName}
                        </div>
                        <div className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark truncate">
                          {assignmentSummary}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-mono text-2xs font-bold shrink-0 ${rsvpBadge.cls}`}
                    >
                      {rsvpBadge.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {!isAthleteView && !controlledSelectedChildId && linkedChildren.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
            Student-Athlete:
          </span>
          <div className="mr-pill-group">
            {linkedChildren.map((child) => (
              <button
                key={child.membershipId}
                type="button"
                aria-pressed={activeSubject?.membershipId === child.membershipId}
                onClick={() => setInternalSelectedChildId(child.membershipId)}
                className="mr-pill-btn !min-h-[44px] sm:!min-h-[32px]"
              >
                {child.invitedName}
              </button>
            ))}
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          data-testid="family-rsvp-feedback"
          className="rounded-xl ap-status-prime px-3 py-1.5 text-2xs font-semibold flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(rsvpError || eventsError) && (
        <div
          role="alert"
          data-testid="family-rsvp-error"
          className="rounded-xl ap-status-strained px-3 py-1.5 text-2xs font-semibold flex items-center gap-1.5"
        >
          <span>{eventsError || rsvpError}</span>
        </div>
      )}

      {!canSubmitRsvp && !hideUnlinkedNotice && (
        <div
          role="status"
          data-testid="family-unlinked-rsvp-notice"
          className="rounded-xl ap-status-caution px-3 py-2 text-2xs font-semibold"
        >
          Student-athlete link pending: RSVPs and 1-Tap Parent Pickup Sign-Out unlock once your coach links your child on the team roster.
        </div>
      )}

      {/* Personalized Student-Athlete Meet Itinerary (Why Families Use MeetReady Over Generic Live Timing) */}
      {activeSubject && (() => {
        const activePacket = activeTeam.meetDayPackets?.[0];
        const childEntries = (activePacket?.entries || []).filter(
          (e) =>
            !e.scratched &&
            (e.membershipId === activeSubject.membershipId ||
              e.athleteName.trim().toLowerCase() === activeSubject.invitedName.trim().toLowerCase())
        );
        if (childEntries.length === 0) return null;
        return (
          <div
            data-testid="family-personal-meet-itinerary"
            className="rounded-2xl bg-[var(--mr-wb-inset)]/60 p-4 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                {activeSubject.invitedName}&apos;s Race Assignment
                {activePacket?.meetTitle ? ` · ${activePacket.meetTitle}` : ''}
              </span>
              {activePacket?.meetDelayMinutes ? (
                <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-caution">
                  +{activePacket.meetDelayMinutes}m Delay Applied
                </span>
              ) : activePacket?.meetDate ? (
                <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                  {formatFamilyEventDate(activePacket.meetDate)}
                </span>
              ) : null}
            </div>
            <div className="divide-y divide-ap-frame/10 dark:divide-ap-edge-dark text-xs">
              {childEntries.map((ent) => {
                const isField = ['LJ', 'TJ', 'HJ', 'PV', 'SP', 'DISCUS', 'JAVELIN', 'HAMMER'].includes(
                  ent.eventCode.toUpperCase()
                );
                return (
                  <div key={ent.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong className="text-ap-ink dark:text-ap-chalk">{ent.eventCode}</strong>
                      <span className="text-ap-muted dark:text-ap-muted-dark">
                        {ent.officialHeat ? ` · Heat ${ent.officialHeat}` : ''}
                        {ent.officialLaneOrHip ? ` · ${ent.officialLaneOrHip}` : ''}
                        {ent.eventStartTime ? ` · ${ent.eventStartTime}` : ''}
                      </span>
                    </div>
                    <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                      {isXcOnlyTeam
                        ? 'Starting box · Check in 15m prior'
                        : isField
                          ? 'Field pit / sector · Check in 20m prior'
                          : 'Check in at clerk tent 15m prior'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {(() => {
        const todayLiveEvent = upcomingEvents.find(
          (ev) =>
            ev.date === todayIso &&
            Boolean(ev.liveResultsUrl && /^https:\/\//i.test(ev.liveResultsUrl.trim()))
        );
        if (!todayLiveEvent || !todayLiveEvent.liveResultsUrl) return null;
        const liveUrl = todayLiveEvent.liveResultsUrl.trim();
        const label = formatLiveTimingDisplayLabel(liveUrl, todayLiveEvent.liveResultsLabel);
        return (
          <div
            data-testid="family-hub-today-live-banner"
            className="rounded-xl bg-[var(--mr-wb-inset)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1 text-2xs font-mono font-bold uppercase tracking-wider ap-text-brand">
                <Timer className="w-3.5 h-3.5 shrink-0" />
                <span>Live Today</span>
              </div>
              <div className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                {todayLiveEvent.title}
              </div>
            </div>
            <a
              href={liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="family-hub-today-live-link"
              className="ap-btn-secondary !min-h-[44px] px-4 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <span>Open {label}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        );
      })()}

      {/* Upcoming Team Events & 1-Tap RSVP */}
      <div className="space-y-2">
        {!hideHeader && (
          <div className="flex items-center gap-1.5 text-xs font-bold text-ap-ink dark:text-ap-chalk">
            <Calendar className="w-3.5 h-3.5 text-ap-cobalt dark:text-ap-volt" />
            <span>Upcoming Events &amp; Availability RSVP</span>
          </div>
        )}

        {upcomingEvents.length === 0 ? (
          <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
            No upcoming meets or bus events posted yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {upcomingEvents.map((ev) => {
              const memberKey = `${ev.eventId}::${activeSubject?.membershipId || activeTeam.myMembershipId}`;
              const currentRsvp = rsvpByEventAndMember.get(memberKey);
              const safeLiveUrl =
                ev.liveResultsUrl && /^https:\/\//i.test(ev.liveResultsUrl.trim())
                  ? ev.liveResultsUrl.trim()
                  : null;
              return (
                <div
                  key={ev.eventId}
                  data-testid={`family-event-row-${ev.eventId}`}
                  className="rounded-2xl bg-[var(--mr-wb-inset)]/50 p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-ap-ink dark:text-ap-chalk flex flex-wrap items-center gap-1.5">
                        <span>{ev.title}</span>
                        {ev.courseDistanceLabel && (
                          <span className="px-1.5 py-0.5 rounded bg-[#1E4D36] text-[#F6F3EC] font-mono text-2xs font-bold">
                            {ev.courseDistanceLabel}
                          </span>
                        )}
                        {typeof ev.meetDelayMinutes === 'number' && ev.meetDelayMinutes > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 font-mono text-2xs font-bold">
                            +{ev.meetDelayMinutes}m Delay
                          </span>
                        )}
                      </div>
                      <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark flex flex-wrap items-center gap-2 mt-0.5">
                        <span>
                          {formatFamilyEventDate(ev.date)}
                          {ev.startTime
                            ? ` · ${formatPracticeTime12h(ev.startTime) || ev.startTime}`
                            : ''}
                        </span>
                        {ev.busDepartureTime && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            Bus {formatPracticeTime12h(ev.busDepartureTime) || ev.busDepartureTime}
                          </span>
                        )}
                        {(ev.locationName || ev.locationAddress) && (
                          <a
                            href={`https://maps.google.com/?q=${encodeURIComponent(
                              ev.locationAddress || ev.locationName || ''
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`family-event-maps-${ev.eventId}`}
                            className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2 ap-text-brand font-semibold"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>{ev.locationName || ev.locationAddress} · Directions ↗</span>
                          </a>
                        )}
                        {ev.busReturnTime && (
                          <span className="inline-flex items-center gap-1">
                            Return {formatPracticeTime12h(ev.busReturnTime) || ev.busReturnTime}
                          </span>
                        )}
                      </div>
                    </div>

                    {safeLiveUrl && (
                      <a
                        href={safeLiveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`family-live-timing-${ev.eventId}`}
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1 font-mono text-2xs font-bold"
                      >
                        <span>
                          {formatLiveTimingDisplayLabel(safeLiveUrl, ev.liveResultsLabel)}
                        </span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {!safeLiveUrl && activeTeam.myCanManageMeetLinks && ev.eventType === 'MEET' && (
                      <button
                        type="button"
                        data-testid={`family-attach-live-url-${ev.eventId}`}
                        onClick={() => {
                          const pasted = window.prompt(
                            `Paste Live Timing URL for ${ev.title} (AthleticLIVE, MileSplit Live, Finished Results, etc.):`
                          );
                          if (!pasted || !pasted.trim()) return;
                          void updateTeamEventLiveTimingApi(activeTeam.brand.teamId, ev.eventId, {
                            liveResultsUrl: pasted.trim(),
                          })
                            .then(() => {
                              setRsvpError(null);
                              setFeedback('Live timing link attached for families & athletes ✓');
                            })
                            .catch((err) => {
                              setFeedback(null);
                              setRsvpError(
                                err instanceof Error ? err.message : 'Invalid live timing URL.'
                              );
                            });
                        }}
                        className="ap-btn-secondary !min-h-[44px] sm:!min-h-[32px] !px-3 !py-1 font-mono text-2xs font-bold cursor-pointer"
                      >
                        <span>+ Live Timing Link</span>
                      </button>
                    )}
                  </div>

                  {Array.isArray(ev.curatedAlbumLinks) &&
                    ev.curatedAlbumLinks.some((a) => /^https:\/\//i.test(a.url.trim())) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ev.curatedAlbumLinks
                          .filter((a) => /^https:\/\//i.test(a.url.trim()))
                          .map((album) => (
                            <a
                              key={album.id}
                              data-testid={`family-event-album-link-${ev.eventId}`}
                              href={album.url.trim()}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[28px] !px-3 !py-0.5 font-mono text-2xs font-bold"
                            >
                              <span>{album.label || 'Meet Photos'}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                      </div>
                    )}

                  {isUnlinkedParent ? (
                    <div
                      data-testid={`family-event-pending-link-${ev.eventId}`}
                      className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark pt-0.5"
                    >
                      Pending student link — RSVPs &amp; pickup notes unlock once approved.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Suspense fallback={null}>
                        <BoardingRibbon
                          variant="family-hub"
                          eventId={ev.eventId}
                          status={currentRsvp?.status}
                          travelMode={currentRsvp?.travelMode}
                          hasBus={ev.busMode !== 'NONE'}
                          isParentRole={isParentRole}
                          allowParentPickup={
                            canSubmitRsvp && ev.eventType === 'MEET' && isParentRole
                          }
                          disabled={loading || savingRsvp || !canSubmitRsvp}
                          onSelect={(status, travelMode) => {
                            setExpandedNoteEventIds((prev) => ({
                              ...prev,
                              [ev.eventId]: true,
                            }));
                            void handleRsvp(ev.eventId, status, travelMode ?? currentRsvp?.travelMode);
                          }}
                        />
                      </Suspense>

                      {(() => {
                        const activeMemId = activeSubject?.membershipId || activeTeam.myMembershipId;
                        const noteDraftKey = `${ev.eventId}::${activeMemId}`;
                        const existingNote = (currentRsvp?.note || '').trim();
                        const hasDraft = (noteDraftByEvent[noteDraftKey] || '').trim().length > 0;
                        const showNoteInput = Boolean(
                          expandedNoteEventIds[ev.eventId] || existingNote || hasDraft
                        );
                        if (!showNoteInput) {
                          return (
                            <button
                              type="button"
                              data-testid={`family-add-note-toggle-${ev.eventId}`}
                              onClick={() =>
                                setExpandedNoteEventIds((prev) => ({
                                  ...prev,
                                  [ev.eventId]: true,
                                }))
                              }
                              className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2 text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark cursor-pointer"
                            >
                              + Add note
                            </button>
                          );
                        }
                        return (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              maxLength={100}
                              disabled={loading || savingRsvp || !canSubmitRsvp}
                              value={noteDraftByEvent[noteDraftKey] ?? currentRsvp?.note ?? ''}
                              onChange={(e) =>
                                setNoteDraftByEvent((prev) => ({
                                  ...prev,
                                  [noteDraftKey]: e.target.value,
                                }))
                              }
                              onBlur={() => {
                                const draft = (noteDraftByEvent[noteDraftKey] ?? '').trim();
                                if (draft !== existingNote && canSubmitRsvp) {
                                  void handleRsvp(
                                    ev.eventId,
                                    currentRsvp?.status || 'GOING',
                                    currentRsvp?.travelMode
                                  );
                                }
                              }}
                              placeholder={
                                linkedChildren.length > 1 && activeSubject
                                  ? `Bus / pickup note for ${activeSubject.invitedName}...`
                                  : 'Bus / ride-home note (e.g. picking up after race)...'
                              }
                              aria-label={`Note for ${ev.title}${activeSubject ? ` (${activeSubject.invitedName})` : ''}`}
                              className="mr-input flex-1 min-w-[160px] min-h-[44px] sm:!min-h-[36px] px-2.5 text-xs disabled:opacity-50"
                            />
                            {canSubmitRsvp &&
                              noteDraftByEvent[noteDraftKey] !== undefined &&
                              noteDraftByEvent[noteDraftKey].trim() !== existingNote && (
                                <button
                                  type="button"
                                  disabled={loading || savingRsvp}
                                  data-testid={`family-save-note-${ev.eventId}`}
                                  onClick={() =>
                                    void handleRsvp(
                                      ev.eventId,
                                      currentRsvp?.status || 'GOING',
                                      currentRsvp?.travelMode
                                    )
                                  }
                                  className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                                >
                                  Save Note
                                </button>
                              )}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Coaching Staff Contact Directory */}
      {Array.isArray(activeTeam.staffDirectory) && activeTeam.staffDirectory.length > 0 && (
        <div
          data-testid="family-staff-directory"
          className="space-y-1.5 pt-2 border-t border-[var(--mr-wb-hairline)]"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-ap-ink dark:text-ap-chalk">
            <Users className="w-3.5 h-3.5 ap-text-brand" />
            <span>Coaching Staff Directory</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {activeTeam.staffDirectory.map((staff) => (
              <div
                key={staff.membershipId}
                className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-1.5"
              >
                <div className="min-w-0">
                  <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                    {staff.displayName}
                  </div>
                  <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark truncate">
                    {staff.specialtyTitle ||
                      staff.role.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
                    {staff.eventGroups?.length ? ` · ${staff.eventGroups.join(', ')}` : ''}
                  </div>
                </div>
                {staff.publicEmail && (
                  <a
                    href={`mailto:${staff.publicEmail}`}
                    className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2 font-mono text-2xs font-bold ap-text-brand shrink-0"
                  >
                    {staff.publicEmail}
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Linked Child / Athlete Meet-Day Schedule */}
      {upcomingMeetSchedule.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-[var(--mr-wb-hairline)]">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ap-ink dark:text-ap-chalk">
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            <span>
              {activeSubject?.invitedName
                ? `${activeSubject.invitedName} Meet-Day Assignments`
                : isAthleteView
                  ? 'Your Meet-Day Assignments'
                  : 'Student-Athlete Meet-Day Assignments'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {upcomingMeetSchedule.map((item, idx) => (
              <div
                key={`${item.packetId}-${item.eventCode}-${idx}`}
                className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-3 py-2 text-xs font-mono"
              >
                <div className="font-bold text-ap-ink dark:text-ap-chalk">
                  {item.eventCode} · {item.meetTitle}
                </div>
                <div className="text-2xs text-ap-muted dark:text-ap-muted-dark mt-0.5">
                  {item.meetDate}
                  {item.eventStartTime ? ` · ${item.eventStartTime}` : ''}
                  {typeof item.officialHeat === 'number' ? ` · Heat ${item.officialHeat}` : ''}
                  {item.officialLaneOrHip ? ` · Lane/Hip ${item.officialLaneOrHip}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Latest Timed Splits & Marks (hidden when ParentFamilyWorkspace renders Season & Personal Bests) */}
      {!hideLatestSplits && subjectLatestSplits.length > 0 && (
        <div
          data-testid="family-latest-splits-list"
          className="space-y-1.5 pt-2 border-t border-[var(--mr-wb-hairline)]"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-ap-ink dark:text-ap-chalk">
            <Timer className="w-3.5 h-3.5 ap-text-brand" />
            <span>Latest Timed Splits &amp; Marks</span>
          </div>
          <div className="space-y-1.5">
            {subjectLatestSplits.map((act) => {
              const meta = act.officialRaceData!;
              const handTimed = isHandTimedRaceData(meta, act);
              const dateIso = act.startDateLocal.slice(0, 10);
              const dm = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
              const friendlyDate = dm
                ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(
                    new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]))
                  )
                : dateIso;
              return (
                <div
                  key={act.id}
                  className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">
                      {meta.eventLabel}
                      {meta.meetName?.trim() ? ` · ${meta.meetName.trim()}` : ''}
                    </div>
                    <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      {friendlyDate}
                      {Array.isArray(meta.lapSplitsSecs) && meta.lapSplitsSecs.length > 0
                        ? ` · Splits: ${meta.lapSplitsSecs.map((s) => `${s.toFixed(1)}s`).join(', ')}`
                        : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-mono text-2xs font-bold shrink-0 ${
                      handTimed ? 'ap-status-info' : 'ap-status-caution'
                    }`}
                  >
                    {formatFamilyTimingBadge(meta, act)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};

export default FamilyMeetHubCard;
