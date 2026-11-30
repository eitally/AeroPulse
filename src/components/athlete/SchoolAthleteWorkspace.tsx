import React, { Suspense, useMemo, useState } from 'react';
import type {
  ActiveTab,
  AthleteProfile,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  TeamSummaryWithRole,
  UnifiedActivity,
} from '../../types';
import type { SafetySwapEventInput } from '../../physiology/sessionCheckInAndDigestEngine';
import { getLocalDateIso } from '../../physiology/trainingProductivityEngine';
import { useTeamEvents } from '../../hooks/useTeamEvents';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { updateMemberContactsApi } from '../../utils/teamLifecycleApi';
import {
  AthleteSessionCheckInCard,
  type WatchlessCompletionInput,
} from '../AthleteSessionCheckInCard';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
  Plus,
  Target,
  Trash,
  TrendingUp,
  Trophy,
  Users,
} from '../icons/PhosphorIcons';

const FamilyMeetHubCard = lazyWithRetry(
  () => import('../today/FamilyMeetHubCard').then((m) => ({ default: m.FamilyMeetHubCard })),
  { chunkKey: 'SchoolAthleteFamilyMeetHubCard', restoreTab: 'fitness' }
);

export interface SchoolAthleteWorkspaceProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  activeTeam: TeamSummaryWithRole;
  myTeams: TeamSummaryWithRole[];
  isSampleDemoMode?: boolean;
  selfName: string;
  athleteProfile: AthleteProfile;
  plannedEvents: PlannedWorkoutEvent[];
  activities: UnifiedActivity[];
  sessionCheckIns: SessionCheckInRecord[];
  onTeamsUpdated: (teams: TeamSummaryWithRole[], activeId?: string | null) => void;
  onRecordSessionCheckIn: (
    input: Omit<SessionCheckInRecord, 'id' | 'createdAt'>,
    safetySwapEvent?: SafetySwapEventInput | null
  ) => Promise<void> | void;
  onLogWatchlessCompletion: (input: WatchlessCompletionInput) => Promise<void> | void;
  onSwitchToAnalyticsView: () => void;
}

export const SchoolAthleteWorkspace: React.FC<SchoolAthleteWorkspaceProps> = ({
  activeTab,
  setActiveTab,
  activeTeam,
  myTeams,
  isSampleDemoMode = false,
  selfName,
  plannedEvents,
  activities,
  sessionCheckIns,
  onTeamsUpdated,
  onRecordSessionCheckIn,
  onLogWatchlessCompletion,
  onSwitchToAnalyticsView,
}) => {
  const todayIso = useMemo(() => getLocalDateIso(), []);
  const isDemoTeam = Boolean(
    isSampleDemoMode ||
      activeTeam.brand.teamId.startsWith('demo_team_') ||
      activeTeam.brand.teamId.startsWith('demo-team-')
  );

  const teamEventsState = useTeamEvents(activeTeam, isDemoTeam);

  const myMembership = useMemo(
    () =>
      activeTeam.memberships.find((m) => m.membershipId === activeTeam.myMembershipId) ||
      activeTeam.memberships.find((m) => m.role === 'ATHLETE') ||
      null,
    [activeTeam.memberships, activeTeam.myMembershipId]
  );

  // Parent / Guardian Multi-Contact Editor State (supports >1 parent/guardian)
  const initialGuardians = useMemo(() => {
    const existing = (myMembership?.guardians || []).map((g) => ({
      name: g.name || '',
      email: g.email || '',
      phone: g.phone || '',
    }));
    if (existing.length > 0) return existing;
    if (myMembership?.parentGuardianEmail) {
      return [{ name: '', email: myMembership.parentGuardianEmail, phone: '' }];
    }
    return [{ name: '', email: '', phone: '' }];
  }, [myMembership]);

  const [editingGuardian, setEditingGuardian] = useState(false);
  const [guardianRows, setGuardianRows] = useState<Array<{ name: string; email: string; phone: string }>>(
    initialGuardians
  );
  const [guardianSavedMsg, setGuardianSavedMsg] = useState<string | null>(null);
  const [savingGuardian, setSavingGuardian] = useState(false);
  const [isTodayWorkoutExpanded, setIsTodayWorkoutExpanded] = useState(true);

  const todayWorkout = useMemo(() => {
    const plannedToday = plannedEvents.find((ev) => (ev.date || '').slice(0, 10) === todayIso);
    if (plannedToday) return plannedToday;
    const broadcast = activeTeam.broadcastWorkouts?.[0];
    if (broadcast) {
      return {
        id: broadcast.broadcastId,
        date: broadcast.date || todayIso,
        name: broadcast.name,
        sportCategory: broadcast.sportCategory || ('Running' as const),
        environmentPreference: 'OUTDOOR' as const,
        plannedDurationSecs: broadcast.plannedDurationSecs || 2700,
        plannedLoad: broadcast.plannedLoad || 55,
        workoutSyntax: broadcast.workoutSyntax || '',
        description: broadcast.description || '',
        locationName: broadcast.locationName,
      };
    }
    return plannedEvents[0] || null;
  }, [plannedEvents, activeTeam.broadcastWorkouts, todayIso]);

  const upcomingMeets = useMemo(
    () =>
      teamEventsState.events
        .filter((ev) => ev.eventType === 'MEET' && ev.date >= todayIso)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [teamEventsState.events, todayIso]
  );

  const nextMeet = upcomingMeets[0] || null;
  const nextMeetRsvp =
    nextMeet && myMembership
      ? (teamEventsState.rsvpsByEventId[nextMeet.eventId] || []).find(
          (r) => r.membershipId === myMembership.membershipId
        )
      : undefined;

  const myMeetAssignments = useMemo(
    () => (activeTeam.myMeetDaySchedule || []).slice(0, 6),
    [activeTeam.myMeetDaySchedule]
  );

  const handleSaveGuardianContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myMembership) return;
    setSavingGuardian(true);
    setGuardianSavedMsg(null);
    const guardians = guardianRows
      .map((row) => ({
        name: row.name.trim() || undefined,
        email: row.email.trim() || undefined,
        phone: row.phone.trim() || undefined,
      }))
      .filter((g) => Boolean(g.name || g.email || g.phone));
    const primaryEmail = guardians.find((g) => g.email)?.email;

    try {
      if (isDemoTeam) {
        const updated: TeamSummaryWithRole = {
          ...activeTeam,
          memberships: activeTeam.memberships.map((m) =>
            m.membershipId === myMembership.membershipId
              ? {
                  ...m,
                  parentGuardianEmail: primaryEmail,
                  guardians: guardians.length > 0 ? guardians : undefined,
                }
              : m
          ),
        };
        onTeamsUpdated(
          myTeams.map((t) => (t.brand.teamId === updated.brand.teamId ? updated : t)),
          updated.brand.teamId
        );
      } else {
        const res = await updateMemberContactsApi(
          activeTeam.brand.teamId,
          myMembership.membershipId,
          {
            parentGuardianEmail: primaryEmail || null,
            guardians,
          }
        );
        if (res.team) {
          onTeamsUpdated(
            myTeams.map((t) => (t.brand.teamId === res.team!.brand.teamId ? res.team! : t)),
            res.team.brand.teamId
          );
        }
      }
      setGuardianSavedMsg(
        `Saved ${guardians.length} parent / guardian contact${guardians.length === 1 ? '' : 's'}.`
      );
      setEditingGuardian(false);
    } finally {
      setSavingGuardian(false);
    }
  };

  // ==================== VIEW 2: SIMPLE SCHOOL ATHLETE WORKOUTS PAGE ====================
  if (activeTab === 'school_workouts') {
    return (
      <div
        data-testid="school-athlete-workouts-page"
        className="space-y-4 max-w-[980px] mx-auto w-full"
      >
        <div className="rounded-2xl liquid-glass p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-2xs font-mono font-bold uppercase tracking-wider ap-text-brand">
                Today&apos;s Coach-Prescribed Workout · {todayIso}
              </span>
              <h1 className="text-xl font-extrabold text-ap-ink dark:text-ap-chalk mt-0.5">
                {todayWorkout?.name || 'Team Practice Session'}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {todayWorkout?.locationName && (
                <span
                  data-testid="school-workout-location-badge"
                  className="px-2.5 py-1 rounded-full ap-status-info font-mono text-xs font-bold inline-flex items-center gap-1"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{todayWorkout.locationName}</span>
                </span>
              )}
              {myMembership?.squadGroup && (
                <span className="px-2.5 py-1 rounded-full ap-card-inset font-mono text-xs font-bold text-ap-ink dark:text-ap-chalk">
                  Pod: {myMembership.squadGroup}
                </span>
              )}
              <button
                type="button"
                data-testid="school-workout-expand-toggle"
                aria-expanded={isTodayWorkoutExpanded}
                onClick={() => setIsTodayWorkoutExpanded((v) => !v)}
                className="ap-btn-secondary !min-h-[34px] px-2.5 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{isTodayWorkoutExpanded ? 'Compact' : 'Expand Details'}</span>
                {isTodayWorkoutExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {isTodayWorkoutExpanded && (
            <>
              {todayWorkout?.description && (
                <p className="text-sm text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                  {todayWorkout.description}
                </p>
              )}

              {todayWorkout?.workoutSyntax && (
                <pre className="rounded-xl ap-card-inset p-3.5 text-xs font-mono text-ap-ink dark:text-ap-chalk whitespace-pre-wrap leading-relaxed">
                  {todayWorkout.workoutSyntax}
                </pre>
              )}
            </>
          )}
        </div>

        <AthleteSessionCheckInCard
          todayIso={todayIso}
          activities={activities}
          plannedEvents={plannedEvents}
          sessionCheckIns={sessionCheckIns}
          onRecordCheckIn={onRecordSessionCheckIn}
          onLogWatchlessCompletion={onLogWatchlessCompletion}
        />

        <section className="rounded-2xl liquid-glass p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              Upcoming Team Schedule
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className="text-xs font-bold ap-text-brand hover:underline cursor-pointer"
            >
              Open Full Calendar →
            </button>
          </div>
          <div className="divide-y divide-ap-frame/10 dark:divide-white/10">
            {plannedEvents.slice(0, 6).map((ev) => (
              <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">{ev.name}</div>
                  {ev.description && (
                    <div className="text-2xs text-ap-muted dark:text-ap-muted-dark truncate">
                      {ev.description}
                    </div>
                  )}
                </div>
                <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark shrink-0">
                  {ev.date.slice(0, 10)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // ==================== VIEW 3: SIMPLE SCHOOL ATHLETE MEETS PAGE ====================
  if (activeTab === 'school_meets') {
    return (
      <div
        data-testid="school-athlete-meets-page"
        className="space-y-4 max-w-[980px] mx-auto w-full"
      >
        <div className="rounded-2xl liquid-glass p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-2xs font-mono font-bold uppercase tracking-wider ap-text-brand">
              {activeTeam.brand.name}
            </span>
            <h1 className="text-xl font-extrabold text-ap-ink dark:text-ap-chalk">
              Meets, Assignments &amp; Bus RSVPs
            </h1>
          </div>
          <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
            {upcomingMeets.length} upcoming meet{upcomingMeets.length === 1 ? '' : 's'}
          </span>
        </div>

        <Suspense
          fallback={
            <div className="h-40 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
              Loading Meet Hub…
            </div>
          }
        >
          <FamilyMeetHubCard
            activeTeam={activeTeam}
            todayIso={todayIso}
            isSampleDemoMode={isSampleDemoMode}
          />
        </Suspense>

        {myMeetAssignments.length > 0 && (
          <section className="rounded-2xl liquid-glass p-4 space-y-2.5">
            <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              Your Assigned Events &amp; Heats
            </h2>
            <div className="divide-y divide-ap-frame/10 dark:divide-white/10">
              {myMeetAssignments.map((item, idx) => (
                <div
                  key={`${item.eventCode}-${idx}`}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                      {item.eventCode}
                    </span>
                    <span className="text-ap-muted dark:text-ap-muted-dark ml-2">
                      {item.division || 'Varsity'}
                      {item.officialHeat ? ` · Heat ${item.officialHeat}` : ''}
                      {item.officialLaneOrHip ? ` · ${item.officialLaneOrHip}` : ''}
                    </span>
                  </div>
                  <span className="font-mono text-2xs font-bold ap-text-brand">
                    {item.meetTitle || 'Scheduled Meet'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ==================== VIEW 1: SIMPLE SCHOOL ATHLETE HOME PAGE ====================
  return (
    <div
      data-testid="school-athlete-home"
      className="space-y-4 max-w-[980px] mx-auto w-full"
    >
      {/* Clean School Welcome Header (No watch required!) */}
      <section className="rounded-2xl liquid-glass p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded-md ap-status-info font-mono text-2xs font-bold uppercase">
              {activeTeam.brand.shortName || activeTeam.brand.name}
            </span>
            {myMembership?.squadGroup && (
              <span className="px-2 py-0.5 rounded-md ap-card-inset font-mono text-2xs font-semibold text-ap-ink dark:text-ap-chalk">
                {myMembership.squadGroup}
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ap-ink dark:text-ap-chalk tracking-tight">
            Hi {selfName.split(' ')[0]} — Ready for Practice
          </h1>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
            No GPS watch needed. Check in, view today&apos;s workout, RSVP for meets &amp; buses, and keep parent info up to date.
          </p>
        </div>

        <button
          type="button"
          data-testid="school-athlete-switch-analytics-btn"
          onClick={onSwitchToAnalyticsView}
          className="ap-btn-secondary !min-h-[36px] px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <TrendingUp className="w-3.5 h-3.5 ap-text-brand" />
          <span>Have a watch? Performance View</span>
        </button>
      </section>

      {/* Simple 3-Destination Quick Links */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          data-testid="school-home-goto-workouts"
          onClick={() => setActiveTab('school_workouts')}
          className="rounded-2xl liquid-glass p-4 text-left hover:border-[var(--ap-school-accent)] transition-colors cursor-pointer space-y-1"
        >
          <div className="flex items-center justify-between">
            <Target className="w-5 h-5 ap-text-brand" />
            <span className="text-2xs font-mono font-bold ap-text-brand">Open →</span>
          </div>
          <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            Today&apos;s Workout
          </div>
          <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
            {todayWorkout?.name || 'View coach workout & pod targets'}
          </div>
        </button>

        <button
          type="button"
          data-testid="school-home-goto-meets"
          onClick={() => setActiveTab('school_meets')}
          className="rounded-2xl liquid-glass p-4 text-left hover:border-[var(--ap-school-accent)] transition-colors cursor-pointer space-y-1"
        >
          <div className="flex items-center justify-between">
            <Trophy className="w-5 h-5 ap-text-brand" />
            <span className="text-2xs font-mono font-bold ap-text-brand">Open →</span>
          </div>
          <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            Meets &amp; Assignments
          </div>
          <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
            {nextMeet ? `${nextMeet.title} · ${nextMeet.date}` : 'Heats, lanes, bus & results'}
          </div>
        </button>

        <button
          type="button"
          data-testid="school-home-goto-calendar"
          onClick={() => setActiveTab('calendar')}
          className="rounded-2xl liquid-glass p-4 text-left hover:border-[var(--ap-school-accent)] transition-colors cursor-pointer space-y-1"
        >
          <div className="flex items-center justify-between">
            <Calendar className="w-5 h-5 ap-text-brand" />
            <span className="text-2xs font-mono font-bold ap-text-brand">Open →</span>
          </div>
          <div className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
            Training Calendar
          </div>
          <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
            Full season practices &amp; meet dates
          </div>
        </button>
      </div>

      {/* Front-and-Center Daily Check-In (Sleep, Workout RPE & Injury Status Update) */}
      <AthleteSessionCheckInCard
        todayIso={todayIso}
        activities={activities}
        plannedEvents={plannedEvents}
        sessionCheckIns={sessionCheckIns}
        activeTeam={activeTeam}
        myTeams={myTeams}
        isDemoTeam={isDemoTeam}
        onTeamsUpdated={onTeamsUpdated}
        onRecordCheckIn={onRecordSessionCheckIn}
        onLogWatchlessCompletion={onLogWatchlessCompletion}
      />

      {/* Logistics Card: Quick Next Meet Attendance RSVP + Bus Signup + Parent/Guardian Contact */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <section
          data-testid="school-home-logistics-card"
          className="rounded-2xl liquid-glass p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
              Next Meet RSVP &amp; Bus Signup
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('school_meets')}
              className="text-2xs font-bold ap-text-brand hover:underline cursor-pointer"
            >
              All Meets →
            </button>
          </div>

          {nextMeet ? (
            <div className="space-y-3 text-xs">
              <div>
                <div className="font-bold text-ap-ink dark:text-ap-chalk">{nextMeet.title}</div>
                <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                  {nextMeet.date}
                  {nextMeet.locationName ? ` · ${nextMeet.locationName}` : ''}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-2xs font-mono font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                  Attendance
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { status: 'GOING', label: 'Going ✓' },
                      { status: 'LATE', label: 'Arriving Late' },
                      { status: 'OUT', label: "Can't Make It" },
                    ] as const
                  ).map((opt) => {
                    const active = nextMeetRsvp?.status === opt.status;
                    return (
                      <button
                        key={opt.status}
                        type="button"
                        data-testid={`school-home-rsvp-${opt.status.toLowerCase()}`}
                        onClick={() =>
                          void teamEventsState.submitRsvp({
                            eventId: nextMeet.eventId,
                            status: opt.status,
                            travelMode: nextMeetRsvp?.travelMode,
                          })
                        }
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                          active
                            ? 'ap-btn-primary !min-h-[36px]'
                            : 'ap-btn-secondary !min-h-[36px]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {nextMeet.busMode !== 'NONE' && (
                <div className="space-y-1.5">
                  <div className="text-2xs font-mono font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                    Team Bus Signup
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      data-testid="school-home-bus-yes"
                      onClick={() =>
                        void teamEventsState.submitRsvp({
                          eventId: nextMeet.eventId,
                          status: nextMeetRsvp?.status || 'GOING',
                          travelMode: 'TEAM_BUS',
                        })
                      }
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                        nextMeetRsvp?.travelMode === 'TEAM_BUS'
                          ? 'ap-btn-primary !min-h-[36px]'
                          : 'ap-btn-secondary !min-h-[36px]'
                      }`}
                    >
                      Riding Team Bus
                    </button>
                    <button
                      type="button"
                      data-testid="school-home-bus-no"
                      onClick={() =>
                        void teamEventsState.submitRsvp({
                          eventId: nextMeet.eventId,
                          status: nextMeetRsvp?.status || 'GOING',
                          travelMode: 'PARENT_PICKUP',
                        })
                      }
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                        nextMeetRsvp?.travelMode === 'PARENT_PICKUP'
                          ? 'ap-btn-primary !min-h-[36px]'
                          : 'ap-btn-secondary !min-h-[36px]'
                      }`}
                    >
                      Parent / Own Ride
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
              No upcoming meets scheduled yet. Check the Team Calendar for practice dates.
            </p>
          )}
        </section>

        {/* Parent / Guardian Multi-Contact Card (Supports >1 Parent/Guardian) */}
        <section
          data-testid="school-home-guardian-card"
          className="rounded-2xl liquid-glass p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5">
              <Users className="w-4 h-4 ap-text-brand" />
              <span>Parents / Guardians</span>
            </h2>
            <button
              type="button"
              data-testid="school-home-edit-guardian-btn"
              onClick={() => {
                if (!editingGuardian) {
                  setGuardianRows(initialGuardians);
                }
                setEditingGuardian((v) => !v);
              }}
              className="text-2xs font-bold ap-text-brand hover:underline cursor-pointer"
            >
              {editingGuardian ? 'Cancel' : 'Edit / Add Parent'}
            </button>
          </div>

          {guardianSavedMsg && (
            <div className="text-2xs font-semibold ap-text-brand inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{guardianSavedMsg}</span>
            </div>
          )}

          {editingGuardian ? (
            <form onSubmit={(e) => void handleSaveGuardianContact(e)} className="space-y-3 text-xs">
              {guardianRows.map((row, idx) => (
                <div
                  key={idx}
                  data-testid={`school-home-guardian-row-${idx}`}
                  className="rounded-xl ap-card-inset p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-2xs font-mono font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                      Parent / Guardian #{idx + 1}
                    </span>
                    {guardianRows.length > 1 && (
                      <button
                        type="button"
                        data-testid={`school-home-remove-guardian-${idx}`}
                        onClick={() =>
                          setGuardianRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="inline-flex items-center gap-1 text-2xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        <Trash className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={row.name}
                    onChange={(e) =>
                      setGuardianRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                      )
                    }
                    placeholder="Parent / Guardian Full Name"
                    className="w-full min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge bg-white dark:bg-ap-turf px-2.5"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="email"
                      value={row.email}
                      onChange={(e) =>
                        setGuardianRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, email: e.target.value } : r))
                        )
                      }
                      placeholder="Parent Email (gets meet & coach CC)"
                      className="min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge bg-white dark:bg-ap-turf px-2.5"
                    />
                    <input
                      type="tel"
                      value={row.phone}
                      onChange={(e) =>
                        setGuardianRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, phone: e.target.value } : r))
                        )
                      }
                      placeholder="Parent Mobile Phone"
                      className="min-h-[38px] rounded-lg border border-stone-300 dark:border-ap-edge bg-white dark:bg-ap-turf px-2.5"
                    />
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="school-home-add-guardian-btn"
                  onClick={() =>
                    setGuardianRows((prev) => [...prev, { name: '', email: '', phone: '' }])
                  }
                  className="ap-btn-secondary !min-h-[36px] px-3 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Another Parent / Guardian</span>
                </button>
                <button
                  type="submit"
                  disabled={savingGuardian}
                  data-testid="school-home-save-guardian-btn"
                  className="ap-btn-primary !min-h-[38px] px-4 text-xs font-bold cursor-pointer"
                >
                  {savingGuardian ? 'Saving…' : 'Save Contacts'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-2">
              {myMembership?.guardians && myMembership.guardians.length > 0 ? (
                myMembership.guardians.map((g, idx) => (
                  <div
                    key={`${g.email || g.name || idx}-${idx}`}
                    data-testid={`school-home-guardian-display-${idx}`}
                    className="rounded-xl ap-card-inset p-3 text-xs space-y-0.5"
                  >
                    <div className="font-bold text-ap-ink dark:text-ap-chalk">
                      {g.name || `Parent / Guardian #${idx + 1}`}
                    </div>
                    {g.email && (
                      <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        {g.email}
                      </div>
                    )}
                    {g.phone && (
                      <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        {g.phone}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="rounded-xl ap-card-inset p-3 text-xs space-y-1">
                  <div className="font-bold text-ap-ink dark:text-ap-chalk">
                    Parent / Guardian on File
                  </div>
                  <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                    {myMembership?.parentGuardianEmail ||
                      'No parent/guardian added yet — tap Edit / Add Parent to link your family'}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
