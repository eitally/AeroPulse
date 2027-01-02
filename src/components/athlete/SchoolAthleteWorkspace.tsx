import React, { Suspense, useMemo, useState } from 'react';
import type {
  ActiveTab,
  AthleteProfile,
  DelegatedTimingSessionRecord,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  TeamSummaryWithRole,
  UnifiedActivity,
} from '../../types';
import type { SafetySwapEventInput } from '../../physiology/sessionCheckInAndDigestEngine';
import { getLocalDateIso } from '../../physiology/trainingProductivityEngine';
import { useTeamEvents } from '../../hooks/useTeamEvents';
import { useOptionalTelemetryWorkspace } from '../../contexts/TelemetryWorkspaceContext';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { findPendingUnreviewedActivities } from '../../physiology/workoutReviewAndProgressEngine';
import {
  AthleteSessionCheckInCard,
  type WatchlessCompletionInput,
} from '../AthleteSessionCheckInCard';
import { UnifiedWorkoutReviewStudio } from '../review/UnifiedWorkoutReviewStudio';
import { AthleteTeamStatusAndNotesCard } from '../today/AthleteTeamStatusAndNotesCard';
import { PracticeAttendanceCheckInCard } from '../today/PracticeAttendanceCheckInCard';
import { plainEnglishRunningCopy } from '../calendar/calendarRoleMode';
import { SchoolCareerProgressionCard } from './SchoolCareerProgressionCard';
import {
  AlertTriangle,
  MapPin,
  Target,
  Timer,
  Trophy,
} from '../icons/PhosphorIcons';

const FamilyMeetHubCard = lazyWithRetry(
  () => import('../today/FamilyMeetHubCard').then((m) => ({ default: m.FamilyMeetHubCard })),
  { chunkKey: 'SchoolAthleteFamilyMeetHubCard', restoreTab: 'fitness' }
);
const BoardingRibbon = lazyWithRetry(
  () => import('../ui/BoardingRibbon').then((m) => ({ default: m.BoardingRibbon })),
  { chunkKey: 'BoardingRibbon', restoreTab: 'fitness' }
);
const SchoolAthleteMedalCaseCard = lazyWithRetry(
  () =>
    import('./SchoolAthleteMedalCaseCard').then((m) => ({
      default: m.SchoolAthleteMedalCaseCard,
    })),
  { chunkKey: 'SchoolAthleteMedalCaseCard', restoreTab: 'fitness' }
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
  onLaunchDelegatedTiming?: (assignment: DelegatedTimingSessionRecord) => void;
  onSwitchToAnalyticsView: () => void;
}

function formatDurationShort(secs?: number): string {
  if (!secs || !Number.isFinite(secs) || secs <= 0) return '';
  const total = Math.round(secs);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function humanizeWorkoutStep(rawStep: string): string {
  const converted = rawStep
    .replace(/\b(\d+(?:\.\d+)?)m\b/g, (_m, val: string) =>
      Number(val) <= 60 ? `${val} min` : `${val}m`
    )
    .replace(/\b(\d+)%\s*Pace\b/gi, (_m, pctStr: string) => {
      const pct = Number(pctStr);
      if (pct <= 72) return 'Easy Jog';
      if (pct <= 82) return 'Steady Effort';
      if (pct <= 92) return 'Tempo';
      if (pct <= 102) return 'Tempo';
      if (pct <= 112) return 'Fast 5K Effort';
      return 'Fast / Race Effort';
    });
  return plainEnglishRunningCopy(converted);
}

function parseStructuredWorkoutSections(
  rawSyntax: string
): Array<{ heading: string; steps: string[] }> {
  const lines = rawSyntax
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const sections: Array<{ heading: string; steps: string[] }> = [];
  let current: { heading: string; steps: string[] } | null = null;
  for (const line of lines) {
    if (line.startsWith('-') || line.startsWith('•') || line.startsWith('*')) {
      const step = humanizeWorkoutStep(line.replace(/^[-•*]\s*/, '').trim());
      if (!step) continue;
      if (!current) {
        current = { heading: 'Workout', steps: [] };
        sections.push(current);
      }
      current.steps.push(step);
    } else {
      current = { heading: line.replace(/:$/, ''), steps: [] };
      sections.push(current);
    }
  }
  return sections;
}

export const SchoolAthleteWorkspace: React.FC<SchoolAthleteWorkspaceProps> = ({
  activeTab,
  setActiveTab,
  activeTeam,
  myTeams,
  isSampleDemoMode = false,
  athleteProfile,
  plannedEvents,
  activities,
  sessionCheckIns,
  onTeamsUpdated,
  onRecordSessionCheckIn,
  onLogWatchlessCompletion,
  onLaunchDelegatedTiming,
}) => {
  const todayIso = useMemo(() => getLocalDateIso(), []);
  const isXcOnlyTeam = activeTeam.brand.programDiscipline === 'CROSS_COUNTRY';
  const isDemoTeam = Boolean(
    isSampleDemoMode ||
      activeTeam.brand.teamId.startsWith('demo_team_') ||
      activeTeam.brand.teamId.startsWith('demo-team-')
  );

  const wsCtx = useOptionalTelemetryWorkspace();

  // Watch-synced activities within 24h (excluding watchless manual check-in logs) get immediate Review Studio
  const watchSyncedRecent = useMemo(() => {
    const watchOnly = activities.filter(
      (a) =>
        !a.sourceBadges?.includes('Self-Logged') &&
        ((a.startDateLocal || '').slice(0, 10) === todayIso ||
          findPendingUnreviewedActivities([a], sessionCheckIns, Date.now(), 24).length > 0)
    );
    return watchOnly.sort((a, b) =>
      String(b.startDateLocal || '').localeCompare(String(a.startDateLocal || ''))
    );
  }, [activities, sessionCheckIns, todayIso]);
  const primaryWatchActivity = watchSyncedRecent[0] || null;

  const teamEventsState = useTeamEvents(activeTeam, isDemoTeam);

  const myMembership = useMemo(
    () =>
      activeTeam.memberships.find((m) => m.membershipId === activeTeam.myMembershipId) ||
      activeTeam.memberships.find((m) => m.role === 'ATHLETE') ||
      null,
    [activeTeam.memberships, activeTeam.myMembershipId]
  );

  const [rsvpErrorActive, setRsvpErrorActive] = useState(false);

  const todayWorkout = useMemo(() => {
    const plannedToday = plannedEvents.find((ev) => (ev.date || '').slice(0, 10) === todayIso);
    if (plannedToday) return plannedToday;
    const broadcastToday = (activeTeam.broadcastWorkouts || []).find(
      (b) => (b.date || '').slice(0, 10) === todayIso
    );
    if (broadcastToday) {
      return {
        id: broadcastToday.broadcastId,
        date: broadcastToday.date || todayIso,
        name: broadcastToday.name,
        sportCategory: broadcastToday.sportCategory || ('Running' as const),
        environmentPreference: 'OUTDOOR' as const,
        plannedDurationSecs: broadcastToday.plannedDurationSecs || 2700,
        plannedLoad: broadcastToday.plannedLoad || 55,
        workoutSyntax: broadcastToday.workoutSyntax || '',
        description: broadcastToday.description || '',
        locationName: broadcastToday.locationName,
      };
    }
    return null;
  }, [plannedEvents, activeTeam.broadcastWorkouts, todayIso]);

  const upcomingScheduleEvents = useMemo(
    () =>
      [...plannedEvents]
        .filter((ev) => (ev.date || '').slice(0, 10) >= todayIso)
        .sort((a, b) => (a.date || '').localeCompare(b.date || '')),
    [plannedEvents, todayIso]
  );

  const nextScheduledWorkout = useMemo(
    () => upcomingScheduleEvents.find((ev) => (ev.date || '').slice(0, 10) > todayIso) || null,
    [upcomingScheduleEvents, todayIso]
  );

  const upcomingMeets = useMemo(
    () =>
      teamEventsState.events
        .filter((ev) => ev.eventType === 'MEET' && ev.date >= todayIso)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [teamEventsState.events, todayIso]
  );

  const nextMeet = upcomingMeets[0] || null;
  const nextMeetRsvp = useMemo(() => {
    if (!nextMeet) return undefined;
    const targetMembershipId = myMembership?.membershipId || activeTeam.myMembershipId;
    if (!targetMembershipId) return undefined;
    const merged = [
      ...(teamEventsState.rsvpsByEventId[nextMeet.eventId] || []),
      ...teamEventsState.myRsvps,
    ];
    let resolved: (typeof merged)[number] | undefined;
    for (const r of merged) {
      if (r.eventId === nextMeet.eventId && r.membershipId === targetMembershipId) {
        resolved = r;
      }
    }
    return resolved;
  }, [
    nextMeet,
    myMembership?.membershipId,
    activeTeam.myMembershipId,
    teamEventsState.rsvpsByEventId,
    teamEventsState.myRsvps,
  ]);

  const upcomingAssignments = useMemo(
    () =>
      (activeTeam.myMeetDaySchedule || [])
        .filter((item) => !item.scratched && (!item.meetDate || item.meetDate.slice(0, 10) >= todayIso))
        .slice(0, 3),
    [activeTeam.myMeetDaySchedule, todayIso]
  );

  const recentTimedSplitsAndLogs = useMemo(() => {
    const coachRecorded = myMembership?.coachRecordedActivities || [];
    const merged = [...coachRecorded, ...activities]
      .filter((a) => Boolean(a?.name || a?.officialRaceData?.eventLabel))
      .sort((a, b) =>
        String(b.startDateLocal || '').localeCompare(String(a.startDateLocal || ''))
      );
    const seen = new Set<string>();
    const deduped: UnifiedActivity[] = [];
    for (const item of merged) {
      const key = item.id || `${item.startDateLocal}-${item.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
      if (deduped.length >= 6) break;
    }
    return deduped;
  }, [myMembership?.coachRecordedActivities, activities]);

  const formatFriendlyDay = (iso?: string): string => {
    if (!iso) return '';
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return iso;
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(dt);
  };

  const formatShortTime = (raw?: string): string => {
    if (!raw) return '';
    return raw.replace(/^0(\d:)/, '$1');
  };

  // ==================== VIEW 2: TRAINING TAB (WEEKLY PLAN + TIMED SPLITS & PRS — ZERO DUPLICATION WITH HOME) ====================
  if (activeTab === 'school_workouts') {
    return (
      <div
        data-testid="school-athlete-workouts-page"
        className="space-y-3.5 max-w-[1100px] mx-auto w-full pb-24 md:pb-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h1 className="text-lg sm:text-xl font-extrabold text-ap-ink dark:text-ap-chalk">
            {isXcOnlyTeam ? 'Cross Country Training & Splits' : 'Training Schedule & Splits'}
          </h1>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <section className="lg:col-span-7 mr-open-surface p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 ap-text-brand shrink-0" />
                <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                  Upcoming Team Schedule
                </h2>
              </div>
              {todayWorkout?.locationName && (
                <span
                  data-testid="school-workout-location-badge"
                  className="px-2.5 py-0.5 rounded-full ap-status-info font-mono text-2xs font-semibold inline-flex items-center gap-1"
                >
                  <MapPin className="w-3 h-3" />
                  <span>{todayWorkout.locationName}</span>
                </span>
              )}
            </div>
            {upcomingScheduleEvents.length === 0 ? (
              <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                No upcoming team workouts scheduled yet.
              </p>
            ) : (
              <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {upcomingScheduleEvents.slice(0, 7).map((ev) => {
                  const isToday = (ev.date || '').slice(0, 10) === todayIso;
                  return (
                    <div
                      key={ev.id}
                      className="px-2 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isToday ? 'bg-[#B83A24]' : 'bg-black/25 dark:bg-white/30'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                            {plainEnglishRunningCopy(ev.name)}
                          </span>
                        </div>
                        {ev.description && (
                          <div className="text-2xs text-ap-muted dark:text-ap-muted-dark truncate pl-4 mt-0.5">
                            {plainEnglishRunningCopy(ev.description)}
                          </div>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark shrink-0">
                        {isToday ? 'Today' : formatFriendlyDay(ev.date)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section
            data-testid="school-training-splits-card"
            className="lg:col-span-5 mr-open-surface p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 ap-text-brand shrink-0" />
                <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                  Timed Splits &amp; PRs
                </h2>
              </div>
              {myMembership?.seedMarkOrFtp && (
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--mr-wb-inset)] font-mono text-2xs font-semibold text-ap-ink dark:text-ap-chalk">
                  PR {myMembership.seedMarkOrFtp}
                </span>
              )}
            </div>

            {recentTimedSplitsAndLogs.length === 0 ? (
              <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                No timed splits or logged sessions yet.
              </p>
            ) : (
              <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {recentTimedSplitsAndLogs.map((act) => {
                  const markDisplay =
                    act.officialRaceData?.displayFatTime ||
                    formatDurationShort(act.movingTimeSecs);
                  const eventLabel = act.officialRaceData?.eventLabel;
                  const titleDisplay =
                    eventLabel && !act.name.toLowerCase().includes(eventLabel.toLowerCase())
                      ? `${eventLabel} · ${act.name}`
                      : act.name;
                  return (
                    <button
                      key={act.id || `${act.startDateLocal}-${act.name}`}
                      type="button"
                      onClick={() => wsCtx?.handleSelectActivityAndOpenTab?.(act)}
                      className="w-full text-left px-2 py-2.5 rounded-xl hover:bg-black/[0.03] dark:hover:bg-white/[0.04] flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                          {titleDisplay}
                        </div>
                        <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                          {formatFriendlyDay(String(act.startDateLocal || ''))}
                        </div>
                      </div>
                      {markDisplay && (
                        <span className="font-mono tabular-nums font-bold ap-text-brand shrink-0">
                          {markDisplay}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <SchoolCareerProgressionCard
          activities={(() => {
            const seen = new Set<string>();
            const merged: UnifiedActivity[] = [];
            for (const act of [...(myMembership?.coachRecordedActivities || []), ...activities]) {
              const key = act.id || `${act.startDateLocal}-${act.name}`;
              if (seen.has(key)) continue;
              seen.add(key);
              merged.push(act);
            }
            return merged;
          })()}
          athleteProfile={athleteProfile}
          activeTeam={activeTeam}
          distanceUnit="mi"
          seedMarkLabel={myMembership?.seedMarkOrFtp || null}
          onSelectActivity={(act) => wsCtx?.handleSelectActivityAndOpenTab?.(act)}
        />

        {Array.isArray(activeTeam.seasons) && activeTeam.seasons.length > 0 && (
          <details
            data-testid="athlete-season-history"
            className="mr-open-surface p-4 space-y-2 text-xs"
          >
            <summary className="cursor-pointer select-none flex flex-wrap items-center justify-between gap-2 font-bold text-ap-ink dark:text-ap-chalk">
              <span>Team Season History ({activeTeam.seasons.length})</span>
              <span className="font-mono text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                Current &amp; archived rosters
              </span>
            </summary>
            <div className="pt-2 space-y-2 divide-y divide-[var(--mr-wb-hairline)]">
              {activeTeam.seasons.map((season) => (
                <div key={season.seasonId} className="pt-2 first:pt-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-ap-ink dark:text-ap-chalk">
                      {season.label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono text-2xs font-bold ${
                        season.isActive
                          ? 'ap-status-prime'
                          : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'
                      }`}
                    >
                      {season.isActive ? 'ACTIVE' : 'HISTORICAL'} · {season.totalAthletes} athletes
                    </span>
                  </div>
                  {season.rosterSnapshot.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {season.rosterSnapshot
                        .filter((r) => r.role === 'ATHLETE')
                        .slice(0, 12)
                        .map((r) => (
                          <span
                            key={`${season.seasonId}-ath-${r.membershipId}`}
                            className="rounded-full bg-[var(--mr-wb-inset)] px-2 py-0.5 text-2xs text-ap-muted dark:text-ap-muted-dark"
                          >
                            {r.invitedName}
                            {r.eventGroup ? ` (${r.eventGroup})` : ''}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    );
  }

  // ==================== VIEW 3: MEETS TAB (XC-AWARE) ====================
  if (activeTab === 'school_meets') {
    return (
      <div
        data-testid="school-athlete-meets-page"
        className="space-y-3 max-w-[1200px] mx-auto w-full pb-24 md:pb-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h1 className="text-lg sm:text-xl font-extrabold text-ap-ink dark:text-ap-chalk">
            {isXcOnlyTeam
              ? 'Cross Country Races & Bus RSVPs'
              : 'Meets, Assignments & Bus RSVPs'}
          </h1>
          <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
            {upcomingMeets.length} upcoming {isXcOnlyTeam ? 'race' : 'meet'}
            {upcomingMeets.length === 1 ? '' : 's'}
          </span>
        </div>

        <Suspense
          fallback={
            <div className="h-40 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
              Loading Meet Hub…
            </div>
          }
        >
          <FamilyMeetHubCard
            activeTeam={activeTeam}
            todayIso={todayIso}
            isSampleDemoMode={isSampleDemoMode}
            hideHeader={true}
          />
        </Suspense>
      </div>
    );
  }

  // ==================== VIEW 1: ULTRA-CLEAN 3-CARD SCHOOL ATHLETE HOME ====================
  const hasEnabledVenue = (activeTeam.brand.practiceVenues || []).some((v) => v.enabled);

  return (
    <div
      data-testid="school-athlete-home"
      className="max-w-[1200px] mx-auto w-full space-y-3.5 pb-24 md:pb-6"
    >
      {/* Full-Width Watch Post-Workout Review Spotlight when a school athlete's GPS/HR watch synced */}
      {primaryWatchActivity && (
        <div data-testid="school-watch-post-workout-spotlight">
          <UnifiedWorkoutReviewStudio
            activity={primaryWatchActivity}
            allActivities={wsCtx?.effectiveActivities ?? activities}
            todayIso={todayIso}
            plannedEvents={plannedEvents}
            athleteProfile={athleteProfile}
            distanceUnit="mi"
            sessionCheckIns={sessionCheckIns}
            schoolMode={true}
            safeSportHideWeight={true}
            collapsibleSpotlight={true}
            onLoadActivityStreams={wsCtx?.loadStreamsForActivity}
            onRecordSessionCheckIn={onRecordSessionCheckIn}
            onUpdateActivityQuickLog={wsCtx?.handleUpdateActivityQuickLog}
            onSelectActivity={wsCtx?.handleSelectActivityAndOpenTab}
            onOpenFullTelemetryLab={wsCtx?.handleSelectActivityAndOpenTab}
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* LEFT COLUMN (7 cols): #1 Today's Workout (+ compact 1-line Practice Check-In) & Streamlined Check-In */}
      <div className="lg:col-span-7 space-y-4 min-w-0">
        <section
          data-testid="school-home-today-workout"
          className="mr-open-surface p-5 space-y-3.5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold ap-text-brand">
                  Today&apos;s Workout · {formatFriendlyDay(todayIso)}
                </span>
                {nextMeet && (() => {
                  const daysAway = Math.max(
                    0,
                    Math.round(
                      (Date.parse(`${nextMeet.date.slice(0, 10)}T12:00:00Z`) -
                        Date.parse(`${todayIso}T12:00:00Z`)) /
                        86_400_000
                    )
                  );
                  return (
                    <span
                      data-testid="school-athlete-meet-countdown"
                      title={nextMeet.title}
                      className="px-2.5 py-0.5 rounded-full bg-[var(--mr-wb-inset)] font-mono text-2xs font-semibold text-ap-ink dark:text-ap-volt"
                    >
                      {daysAway === 0
                        ? `Race Day · ${nextMeet.title}`
                        : daysAway === 1
                          ? 'Meet tomorrow'
                          : `Meet in ${daysAway} days`}
                    </span>
                  );
                })()}
              </div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-ap-ink dark:text-ap-chalk leading-tight">
                {todayWorkout?.name
                  ? plainEnglishRunningCopy(todayWorkout.name)
                  : 'Rest / Recovery Day'}
              </h1>
            </div>
            {todayWorkout?.locationName && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="px-2.5 py-0.5 rounded-full ap-status-info font-mono text-2xs font-semibold inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{todayWorkout.locationName}</span>
                </span>
              </div>
            )}
          </div>

          {todayWorkout ? (
            <div className="space-y-2.5">
              {todayWorkout.description && (
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                  {plainEnglishRunningCopy(todayWorkout.description)}
                </p>
              )}
              {todayWorkout.workoutSyntax && (() => {
                const parsedSections = parseStructuredWorkoutSections(todayWorkout.workoutSyntax);
                if (parsedSections.length === 0) return null;
                return (
                  <div
                    data-testid="school-home-structured-workout"
                    className="rounded-2xl bg-[var(--mr-wb-inset)]/60 p-4 divide-y divide-black/[0.05] dark:divide-white/[0.06] space-y-2.5"
                  >
                    {parsedSections.map((sec, idx) => {
                      const hLower = sec.heading.toLowerCase();
                      const zoneHex =
                        hLower.includes('warm') || hLower.includes('cool')
                          ? '#3B82F6'
                          : hLower.includes('sprint') || hLower.includes('stride') || hLower.includes('speed')
                            ? '#DC2626'
                            : '#F59E0B';
                      return (
                        <div key={`${sec.heading}-${idx}`} className={idx > 0 ? 'pt-2.5' : ''}>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: zoneHex }}
                            />
                            <span className="text-[11px] font-semibold tracking-wide text-ap-ink dark:text-ap-chalk">
                              {sec.heading}
                            </span>
                          </div>
                          {sec.steps.length > 0 && (
                            <ul
                              className="mt-1.5 space-y-1 pl-3 border-l-2"
                              style={{ borderLeftColor: `${zoneHex}66` }}
                            >
                              {sec.steps.map((step, sIdx) => (
                                <li
                                  key={`${idx}-${sIdx}`}
                                  className="text-xs font-sans tabular-nums text-ap-ink dark:text-ap-chalk leading-snug"
                                >
                                  {step}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--mr-wb-inset)]/60 p-3.5 text-xs text-ap-muted dark:text-ap-muted-dark">
              No team workout posted today
              {nextScheduledWorkout
                ? ` · Next (${formatFriendlyDay(nextScheduledWorkout.date)}): ${nextScheduledWorkout.name}`
                : '.'}
            </div>
          )}

          {hasEnabledVenue && (
            <PracticeAttendanceCheckInCard
              activeTeam={activeTeam}
              myTeams={myTeams}
              todayIso={todayIso}
              isSampleDemoMode={isSampleDemoMode}
              compact={true}
              onTeamsUpdated={onTeamsUpdated}
            />
          )}
        </section>

        {/* Streamlined Watchless Check-In when no watch activity synced today */}
        {!primaryWatchActivity && (
          <AthleteSessionCheckInCard
            todayIso={todayIso}
            activities={activities}
            plannedEvents={plannedEvents}
            todayWorkoutFallback={
              todayWorkout
                ? {
                    id: `broadcast-${todayIso}`,
                    date: todayIso,
                    name: todayWorkout.name,
                    sportCategory: 'Running',
                    description: todayWorkout.description || '',
                    workoutSyntax: todayWorkout.workoutSyntax || '',
                    plannedDurationSecs: 2700,
                    plannedLoad: 55,
                    environmentPreference: 'OUTDOOR',
                    targetZoneSummary: 'Team Practice',
                    ...(todayWorkout.locationName ? { locationName: todayWorkout.locationName } : {}),
                  }
                : null
            }
            sessionCheckIns={sessionCheckIns}
            activeTeam={activeTeam}
            myTeams={myTeams}
            isDemoTeam={isDemoTeam}
            onTeamsUpdated={onTeamsUpdated}
            onRecordCheckIn={onRecordSessionCheckIn}
            onLogWatchlessCompletion={onLogWatchlessCompletion}
          />
        )}

        {/* Watchless SafeSport Medal Case + Tiered Fireworks */}
        <Suspense fallback={null}>
          <SchoolAthleteMedalCaseCard
            activities={activities}
            sessionCheckIns={sessionCheckIns}
            athleteProfile={athleteProfile}
            activeTeam={activeTeam}
            seedMarkLabel={myMembership?.seedMarkOrFtp || null}
          />
        </Suspense>
      </div>

      {/* RIGHT COLUMN (5 cols): #2 ONE Merged Next Race / Meet + Assignment + Rounded RSVP + #3 Coach Notes */}
      <div className="lg:col-span-5 space-y-4 min-w-0">
        <section
          data-testid="school-home-logistics-card"
          className="mr-open-surface p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Trophy className="w-4 h-4 ap-text-brand shrink-0" />
              <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk truncate">
                {isXcOnlyTeam ? 'Next Race & Bus RSVP' : 'Next Meet & Bus RSVP'}
              </h2>
            </div>
          </div>

          {nextMeet ? (
            <div className="space-y-3 text-xs">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-sm text-ap-ink dark:text-ap-chalk">{nextMeet.title}</span>
                  {nextMeet.courseDistanceLabel && (
                    <span className="px-2 py-0.5 rounded-full bg-[#1E4D36] text-[#F6F3EC] font-mono text-xs font-bold">
                      {nextMeet.courseDistanceLabel}
                    </span>
                  )}
                </div>
                <div className="text-xs text-ap-muted dark:text-ap-muted-dark font-mono tabular-nums">
                  {formatFriendlyDay(nextMeet.date)}
                  {nextMeet.locationName ? ` · ${nextMeet.locationName}` : ''}
                  {nextMeet.busDepartureTime ? ` · Bus ${formatShortTime(nextMeet.busDepartureTime)}` : ''}
                </div>
              </div>

              {/* Merged Official Race / Heat Assignment Strip (Clean Borderless Tonal Rows) */}
              {upcomingAssignments.length > 0 && (
                <div className="space-y-1.5">
                  {upcomingAssignments.map((item) => (
                    <div
                      key={`${item.packetId}-${item.eventCode}`}
                      className="rounded-xl bg-[var(--mr-wb-inset)]/55 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-ap-ink dark:text-ap-chalk">
                          {item.eventCode}
                        </span>
                        {item.division && (
                          <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                            {' '}· {item.division}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                        {[
                          item.officialHeat ? `Heat ${item.officialHeat}` : '',
                          item.officialLaneOrHip
                            ? /^box\b/i.test(item.officialLaneOrHip)
                              ? item.officialLaneOrHip
                              : isXcOnlyTeam
                                ? `Box ${item.officialLaneOrHip}`
                                : item.officialLaneOrHip
                            : '',
                          item.seedMarkRaw ? `Seed ${item.seedMarkRaw}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <Suspense fallback={null}>
                <BoardingRibbon
                  variant="athlete-home"
                  eventId={nextMeet.eventId}
                  status={nextMeetRsvp?.status}
                  travelMode={nextMeetRsvp?.travelMode}
                  hasBus={nextMeet.busMode !== 'NONE'}
                  disabled={teamEventsState.loading}
                  onSelect={(status, travelMode) => {
                    setRsvpErrorActive(false);
                    void (async () => {
                      const ok = await teamEventsState.submitRsvp({
                        eventId: nextMeet.eventId,
                        membershipId: myMembership?.membershipId || activeTeam.myMembershipId,
                        status,
                        travelMode: travelMode ?? nextMeetRsvp?.travelMode,
                      });
                      if (!ok) {
                        setRsvpErrorActive(true);
                      }
                    })();
                  }}
                />
              </Suspense>
              {rsvpErrorActive && (
                <div
                  role="alert"
                  data-testid="school-home-rsvp-error"
                  className="rounded-xl ap-status-strained px-3 py-2 text-2xs font-semibold flex items-center gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {teamEventsState.error || 'Unable to save RSVP. Please try again.'}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
              No upcoming {isXcOnlyTeam ? 'races' : 'meets'} scheduled yet.
            </p>
          )}
        </section>

        {/* Coach Notes Only (AT Return-to-Play Elevated When Active; Splits on Training Tab; Zero Duplicate Meet/RSVP Cards) */}
        <AthleteTeamStatusAndNotesCard
          activeTeam={activeTeam}
          myTeams={myTeams}
          todayIso={todayIso}
          isSampleDemoMode={isSampleDemoMode}
          activities={activities}
          hideUpcomingRsvp={true}
          hideMeetDayCard={true}
          hideLatestSplits={true}
          onTeamsUpdated={onTeamsUpdated}
          onLaunchDelegatedTiming={onLaunchDelegatedTiming}
        />
      </div>
      </div>
    </div>
  );
};
