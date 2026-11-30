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
import { upsertTeamInjuryCaseApi } from '../../utils/injuryHubApi';
import type {
  TeamEventRecord,
  TeamEventRsvpRecord,
  TeamEventRsvpStatus,
  TeamEventTravelMode,
  TeamInjuryRtpStage,
  TeamInjurySourceRole,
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

export interface FamilyMeetHubCardProps {
  activeTeam: TeamSummaryWithRole;
  todayIso: string;
  isSampleDemoMode?: boolean;
}

const RSVP_BUTTONS: ReadonlyArray<{ status: TeamEventRsvpStatus; label: string }> = [
  { status: 'GOING', label: 'Going' },
  { status: 'LATE', label: 'Late' },
  { status: 'MEET_CONFLICT', label: 'Conflict' },
  { status: 'OUT', label: 'Out' },
];

const TRAVEL_MODES: ReadonlyArray<{ mode: TeamEventTravelMode; label: string }> = [
  { mode: 'TEAM_BUS', label: 'Team Bus' },
  { mode: 'PARENT_PICKUP', label: 'Parent Pickup' },
  { mode: 'SELF_TRAVEL', label: 'Self Travel' },
];

export const FamilyMeetHubCard: React.FC<FamilyMeetHubCardProps> = ({
  activeTeam,
  todayIso,
  isSampleDemoMode = false,
}) => {
  const isDemoTeam =
    isSampleDemoMode ||
    activeTeam.brand.teamId.startsWith('demo_team_') ||
    activeTeam.brand.teamId.startsWith('demo-team-');

  const { events, myRsvps, rsvpsByEventId, submitRsvp, loading } = useTeamEvents(
    activeTeam,
    isDemoTeam
  );

  const [savingRsvp, setSavingRsvp] = useState<boolean>(false);
  const [showInjuryReport, setShowInjuryReport] = useState<boolean>(false);
  const [injurySource, setInjurySource] = useState<TeamInjurySourceRole>('MD_DOCTOR');
  const [injuryRegion, setInjuryRegion] = useState<
    'SHIN' | 'KNEE' | 'HAMSTRING' | 'ANKLE' | 'ACHILLES' | 'FOOT' | 'HIP' | 'OTHER'
  >('SHIN');
  const [injuryStage, setInjuryStage] = useState<TeamInjuryRtpStage>('MODIFIED');
  const [injuryNote, setInjuryNote] = useState<string>('');
  const [savingInjury, setSavingInjury] = useState<boolean>(false);

  const rsvpByEventAndMember = useMemo(() => {
    const map = new Map<string, TeamEventRsvpRecord>();
    for (const r of [...Object.values(rsvpsByEventId).flat(), ...myRsvps]) {
      map.set(`${r.eventId}::${r.membershipId}`, r);
    }
    return map;
  }, [rsvpsByEventId, myRsvps]);

  const linkedChildren = useMemo<TeamMembershipRecord[]>(() => {
    const linkedIds = new Set(activeTeam.myLinkedChildMembershipIds || []);
    const allAthletes = (activeTeam.memberships || []).filter(
      (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED'
    );
    if (linkedIds.size > 0) {
      return allAthletes.filter((m) => linkedIds.has(m.membershipId));
    }
    return isDemoTeam ? allAthletes.slice(0, 1) : [];
  }, [activeTeam.memberships, activeTeam.myLinkedChildMembershipIds, isDemoTeam]);

  const [selectedChildId, setSelectedChildId] = useState<string>(
    () => linkedChildren[0]?.membershipId || ''
  );

  const activeChild = useMemo(
    () =>
      linkedChildren.find((c) => c.membershipId === selectedChildId) ||
      linkedChildren[0] ||
      null,
    [linkedChildren, selectedChildId]
  );

  const [noteDraftByEvent, setNoteDraftByEvent] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const upcomingEvents = useMemo<TeamEventRecord[]>(
    () =>
      events
        .filter((ev) => ev.date >= todayIso && ev.visibilityScope !== 'STAFF_ONLY')
        .slice(0, 4),
    [events, todayIso]
  );

  const upcomingMeetSchedule = useMemo(
    () =>
      (activeTeam.myMeetDaySchedule || [])
        .filter((item) => !item.meetDate || item.meetDate.slice(0, 10) >= todayIso)
        .filter(
          (item) =>
            !activeChild || !item.membershipId || item.membershipId === activeChild.membershipId
        )
        .slice(0, 5),
    [activeTeam.myMeetDaySchedule, activeChild, todayIso]
  );

  const childLatestSplits = useMemo(() => {
    const recorded = activeChild?.coachRecordedActivities || [];
    return recorded
      .filter((a) => Boolean(a.officialRaceData))
      .sort((a, b) => String(b.startDateLocal).localeCompare(String(a.startDateLocal)))
      .slice(0, 3);
  }, [activeChild]);

  const handleRsvp = async (
    eventId: string,
    status: TeamEventRsvpStatus,
    travelMode?: TeamEventTravelMode
  ) => {
    const membershipId = activeChild?.membershipId || activeTeam.myMembershipId;
    const note = noteDraftByEvent[eventId];
    setSavingRsvp(true);
    try {
      await submitRsvp({ eventId, membershipId, status, travelMode, note });
      setFeedback(`Saved RSVP (${status.replace('_', ' ')}) for ${activeChild?.invitedName || 'student-athlete'}.`);
    } finally {
      setSavingRsvp(false);
    }
  };

  return (
    <section
      data-testid="family-meet-hub-card"
      className="rounded-2xl liquid-glass p-4 sm:p-5 space-y-4 border border-ap-cobalt/20 dark:border-ap-volt/25"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wide text-ap-cobalt dark:text-ap-volt">
            <Users className="w-4 h-4 shrink-0" />
            <span>{activeTeam.brand.shortName || activeTeam.brand.name} · Family Hub</span>
          </div>
          <p className="text-xs font-sans text-ap-muted dark:text-ap-muted-dark mt-0.5">
            Guardian view · Meet schedule, 1-tap attendance RSVPs &amp; latest timed splits
          </p>
        </div>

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

      {linkedChildren.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
            Student-Athlete:
          </span>
          {linkedChildren.map((child) => (
            <button
              key={child.membershipId}
              type="button"
              onClick={() => setSelectedChildId(child.membershipId)}
              className={`min-h-[34px] px-2.5 py-1 rounded-full font-semibold cursor-pointer ${
                activeChild?.membershipId === child.membershipId
                  ? 'ap-nav-volt-active'
                  : 'ap-card-inset text-ap-ink dark:text-ap-chalk'
              }`}
            >
              {child.invitedName}
            </button>
          ))}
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

      {/* Personalized Student-Athlete Meet Itinerary (Why Families Use MeetReady Over Generic Live Timing) */}
      {activeChild && (() => {
        const activePacket = activeTeam.meetDayPackets?.[0];
        const childEntries = (activePacket?.entries || []).filter(
          (e) =>
            !e.scratched &&
            (e.membershipId === activeChild.membershipId ||
              e.athleteName.trim().toLowerCase() === activeChild.invitedName.trim().toLowerCase())
        );
        if (childEntries.length === 0) return null;
        return (
          <div
            data-testid="family-personal-meet-itinerary"
            className="rounded-xl ap-card-inset p-3.5 space-y-2 border border-ap-frame/15 dark:border-ap-edge-dark"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                {activeChild.invitedName}&apos;s Meet Schedule · {activePacket?.meetTitle}
              </span>
              {activePacket?.meetDelayMinutes ? (
                <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-status-caution">
                  +{activePacket.meetDelayMinutes}m Delay Applied
                </span>
              ) : (
                <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                  {activePacket?.meetDate}
                </span>
              )}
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
                      {isField ? 'Field pit / sector · Check in 20m prior' : 'Check in at clerk tent 15m prior'}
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
            className="rounded-xl border border-ap-cobalt/35 dark:border-ap-volt/45 bg-ap-cobalt/10 dark:bg-ap-volt/12 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1 text-2xs font-mono font-bold uppercase tracking-wider text-ap-cobalt dark:text-ap-volt">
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
              className="min-h-[44px] px-3.5 rounded-xl ap-btn-primary text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0"
            >
              <span>Open {label}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        );
      })()}

      {/* Upcoming Team Events & 1-Tap RSVP */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-ap-ink dark:text-ap-chalk">
          <Calendar className="w-3.5 h-3.5 text-ap-cobalt dark:text-ap-volt" />
          <span>Upcoming Events &amp; Availability RSVP</span>
        </div>

        {upcomingEvents.length === 0 ? (
          <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">
            No upcoming meets or bus events posted yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {upcomingEvents.map((ev) => {
              const memberKey = `${ev.eventId}::${activeChild?.membershipId || activeTeam.myMembershipId}`;
              const currentRsvp = rsvpByEventAndMember.get(memberKey);
              const safeLiveUrl =
                ev.liveResultsUrl && /^https:\/\//i.test(ev.liveResultsUrl.trim())
                  ? ev.liveResultsUrl.trim()
                  : null;
              return (
                <div
                  key={ev.eventId}
                  data-testid={`family-event-row-${ev.eventId}`}
                  className="rounded-xl ap-card-inset p-3 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-ap-ink dark:text-ap-chalk flex flex-wrap items-center gap-1.5">
                        <span>{ev.title}</span>
                        {typeof ev.meetDelayMinutes === 'number' && ev.meetDelayMinutes > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 font-mono text-2xs font-bold">
                            +{ev.meetDelayMinutes}m Delay
                          </span>
                        )}
                      </div>
                      <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark flex flex-wrap items-center gap-2 mt-0.5">
                        <span>
                          {ev.date}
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
                            className="inline-flex items-center gap-1 text-ap-cobalt dark:text-ap-volt hover:underline"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>{ev.locationName || ev.locationAddress}</span>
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-ap-clay text-ap-chalk dark:bg-ap-volt dark:text-ap-obsidian font-mono text-2xs font-bold hover:opacity-90"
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
                              setFeedback('Live timing link attached for families & athletes ✓');
                            })
                            .catch((err) => {
                              setFeedback(
                                err instanceof Error ? err.message : 'Invalid live timing URL.'
                              );
                            });
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg ap-btn-secondary font-mono text-2xs font-bold cursor-pointer"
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
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/80 dark:bg-ap-carbon border border-ap-frame/20 dark:border-ap-edge-dark text-ap-cobalt dark:text-ap-volt font-mono text-2xs font-bold hover:underline"
                            >
                              <span>{album.label || 'Meet Photos'}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ))}
                      </div>
                    )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {RSVP_BUTTONS.map((btn) => {
                      const active = currentRsvp?.status === btn.status;
                      return (
                        <button
                          key={btn.status}
                          type="button"
                          disabled={loading || savingRsvp}
                          data-testid={`family-rsvp-${ev.eventId}-${btn.status.toLowerCase()}`}
                          aria-pressed={active}
                          onClick={() =>
                            void handleRsvp(ev.eventId, btn.status, currentRsvp?.travelMode)
                          }
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg font-mono text-2xs font-bold cursor-pointer transition-colors ${
                            active
                              ? btn.status === 'GOING'
                                ? 'bg-emerald-600 text-white'
                                : btn.status === 'OUT' || btn.status === 'MEET_CONFLICT'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-amber-500 text-ap-obsidian'
                              : 'bg-white dark:bg-ap-carbon border border-stone-200 dark:border-ap-edge text-ap-ink dark:text-ap-chalk'
                          }`}
                        >
                          {btn.label}
                        </button>
                      );
                    })}

                    {(ev.eventType === 'MEET' || ev.eventType === 'BUS_TRAVEL') &&
                      ev.busMode !== 'NONE' && (
                        <select
                          aria-label={`Travel mode for ${ev.title}`}
                          data-testid={`family-travel-${ev.eventId}`}
                          value={currentRsvp?.travelMode || 'TEAM_BUS'}
                          onChange={(e) =>
                            void handleRsvp(
                              ev.eventId,
                              currentRsvp?.status || 'GOING',
                              e.target.value as TeamEventTravelMode
                            )
                          }
                          className="min-h-[34px] rounded-lg border border-stone-200 dark:border-ap-edge bg-white dark:bg-ap-carbon px-2 font-mono text-2xs"
                        >
                          {TRAVEL_MODES.map((m) => (
                            <option key={m.mode} value={m.mode}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      )}

                    {ev.eventType === 'MEET' && activeTeam.myRole === 'PARENT_FOLLOWER' && (
                      <button
                        type="button"
                        data-testid={`family-parent-signout-${ev.eventId}`}
                        onClick={() =>
                          void handleRsvp(ev.eventId, 'GOING', 'PARENT_PICKUP')
                        }
                        className="min-h-[34px] px-2.5 rounded-lg ap-btn-secondary text-2xs font-bold cursor-pointer"
                      >
                        {currentRsvp?.travelMode === 'PARENT_PICKUP'
                          ? '✓ Signed Out w/ Parent'
                          : '1-Tap Parent Pickup Sign-Out'}
                      </button>
                    )}

                    <input
                      type="text"
                      maxLength={100}
                      value={noteDraftByEvent[ev.eventId] ?? currentRsvp?.note ?? ''}
                      onChange={(e) =>
                        setNoteDraftByEvent((prev) => ({ ...prev, [ev.eventId]: e.target.value }))
                      }
                      placeholder="Travel / arrival note..."
                      aria-label={`Note for ${ev.title}`}
                      className="flex-1 min-w-[130px] min-h-[34px] rounded-lg border border-stone-200 dark:border-ap-edge bg-white dark:bg-ap-carbon px-2 text-2xs"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Family / Athlete MD & PT Injury Status Update */}
      <div className="pt-2 border-t border-ap-frame/15 dark:border-ap-edge-dark space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-2xs font-bold text-ap-muted dark:text-ap-muted-dark">
            Have an MD, PT, or injury status update for coaches?
          </span>
          <button
            type="button"
            data-testid="family-report-injury-toggle"
            onClick={() => setShowInjuryReport((v) => !v)}
            className="ap-btn-secondary !min-h-[34px] px-2.5 text-2xs font-bold cursor-pointer"
          >
            {showInjuryReport ? 'Close Update Form' : 'Report MD / PT / Injury Update'}
          </button>
        </div>

        {showInjuryReport && (
          <form
            data-testid="family-injury-report-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const targetMemId =
                selectedChildId || activeTeam.myLinkedChildMembershipIds?.[0] || activeTeam.myMembershipId;
              if (!targetMemId) return;
              setSavingInjury(true);
              try {
                if (!isDemoTeam) {
                  await upsertTeamInjuryCaseApi(activeTeam.brand.teamId, {
                    membershipId: targetMemId,
                    bodyRegion: injuryRegion,
                    severity: injuryStage === 'OUT' ? 'HIGH' : 'MODERATE',
                    rtpStage: injuryStage,
                    restrictions: injuryNote.trim() || 'See MD / PT consultation note.',
                    coachGuidance: `Reported via ${injurySource.replace(/_/g, ' ')}`,
                    reportedBySource: injurySource,
                  });
                }
                setFeedback('Shared MD / PT injury status update with coaching staff ✓');
                setInjuryNote('');
                setShowInjuryReport(false);
              } catch (err) {
                setFeedback(err instanceof Error ? err.message : 'Unable to send injury update.');
              } finally {
                setSavingInjury(false);
              }
            }}
            className="rounded-xl ap-card-inset p-3 space-y-2 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                aria-label="Injury update source"
                data-testid="family-injury-source-select"
                value={injurySource}
                onChange={(e) => setInjurySource(e.target.value as TeamInjurySourceRole)}
                className="min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2 font-semibold"
              >
                <option value="MD_DOCTOR">MD / Doctor Consult</option>
                <option value="PHYSICAL_THERAPIST">Physical Therapist (PT)</option>
                <option value="PARENT_GUARDIAN">Parent / Guardian</option>
                <option value="ATHLETE">Athlete Self-Report</option>
              </select>
              <select
                aria-label="Injury body area"
                value={injuryRegion}
                onChange={(e) =>
                  setInjuryRegion(
                    e.target.value as 'SHIN' | 'KNEE' | 'HAMSTRING' | 'ANKLE' | 'ACHILLES' | 'FOOT' | 'HIP' | 'OTHER'
                  )
                }
                className="min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2 font-semibold"
              >
                <option value="SHIN">Shin</option>
                <option value="KNEE">Knee</option>
                <option value="HAMSTRING">Hamstring</option>
                <option value="ANKLE">Ankle</option>
                <option value="ACHILLES">Achilles</option>
                <option value="FOOT">Foot</option>
                <option value="HIP">Hip</option>
                <option value="OTHER">Other</option>
              </select>
              <select
                aria-label="Activity status"
                value={injuryStage}
                onChange={(e) => setInjuryStage(e.target.value as TeamInjuryRtpStage)}
                className="min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2 font-semibold"
              >
                <option value="OUT">Out (No Practice / Meets)</option>
                <option value="MODIFIED">Modified / Cross-Training</option>
                <option value="LIMITED">Limited Return</option>
                <option value="CLEARED">Cleared by MD / PT</option>
              </select>
            </div>
            <input
              type="text"
              data-testid="family-injury-note-input"
              value={injuryNote}
              onChange={(e) => setInjuryNote(e.target.value)}
              placeholder="MD / PT instructions or clearance details (e.g. No hurdles until Friday)"
              className="w-full min-h-[36px] rounded-lg border border-stone-300 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-2.5"
            />
            <button
              type="submit"
              disabled={savingInjury}
              data-testid="family-injury-submit-btn"
              className="ap-btn-primary !min-h-[36px] px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {savingInjury ? 'Sending…' : 'Share Update with Coaches'}
            </button>
          </form>
        )}
      </div>

      {/* Coaching Staff Contact Directory */}
      {Array.isArray(activeTeam.staffDirectory) && activeTeam.staffDirectory.length > 0 && (
        <div
          data-testid="family-staff-directory"
          className="space-y-1.5 pt-2 border-t border-ap-frame/15 dark:border-ap-edge-dark"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-ap-ink dark:text-ap-chalk">
            <Users className="w-3.5 h-3.5 text-ap-cobalt dark:text-ap-volt" />
            <span>Coaching Staff Directory</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {activeTeam.staffDirectory.map((staff) => (
              <div
                key={staff.membershipId}
                className="rounded-xl bg-white/80 dark:bg-ap-carbon border border-ap-frame/15 dark:border-ap-edge px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-1.5"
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
                    className="text-2xs font-mono font-bold text-ap-cobalt dark:text-ap-volt hover:underline shrink-0"
                  >
                    {staff.publicEmail}
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Linked Child Meet-Day Schedule */}
      {upcomingMeetSchedule.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-ap-frame/15 dark:border-ap-edge-dark">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ap-ink dark:text-ap-chalk">
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            <span>{activeChild?.invitedName || 'Student-Athlete'} Meet-Day Assignments</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {upcomingMeetSchedule.map((item, idx) => (
              <div
                key={`${item.packetId}-${item.eventCode}-${idx}`}
                className="rounded-xl bg-white/80 dark:bg-ap-carbon border border-ap-frame/15 dark:border-ap-edge px-3 py-2 text-xs font-mono"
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

      {/* Latest Timed Splits & Marks */}
      {childLatestSplits.length > 0 && (
        <div
          data-testid="family-latest-splits-list"
          className="space-y-1.5 pt-2 border-t border-ap-frame/15 dark:border-ap-edge-dark"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-ap-ink dark:text-ap-chalk">
            <Timer className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>Latest Timed Splits &amp; Marks</span>
          </div>
          <div className="space-y-1.5">
            {childLatestSplits.map((act) => {
              const meta = act.officialRaceData!;
              const handTimed = isHandTimedRaceData(meta, act);
              return (
                <div
                  key={act.id}
                  className="rounded-xl bg-white/80 dark:bg-ap-carbon border border-ap-frame/15 dark:border-ap-edge px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">
                      {meta.eventLabel} · {meta.meetName}
                    </div>
                    <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      {act.startDateLocal.slice(0, 10)}
                      {meta.lapSplitsSecs.length > 0
                        ? ` · Splits: ${meta.lapSplitsSecs.map((s) => `${s.toFixed(1)}s`).join(', ')}`
                        : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-2xs font-bold shrink-0 ${
                      handTimed
                        ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300'
                        : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {formatRaceTimingBadgeLabel(meta, act)}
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
