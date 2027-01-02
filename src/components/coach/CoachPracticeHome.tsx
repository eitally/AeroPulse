import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  TeamAnnouncementRecord,
  TeamEventRecord,
  TeamEventRsvpRecord,
  TeamMessageChannelScope,
  TeamSummaryWithRole,
} from '../../types';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { computeCoachMeetSyncNudges } from '../../utils/meetSyncNudges';
import { WorkspaceErrorBoundary } from '../WorkspaceErrorBoundary';
import { CoachSquadReadinessMatrix } from './CoachSquadReadinessMatrix';
import { CoachWeeklyPrJoyStrip } from './CoachWeeklyPrJoyStrip';
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardText,
  MessageSquare,
} from '../icons/PhosphorIcons';

const CoachDailyOpsPanel = lazyWithRetry(
  () => import('./CoachDailyOpsPanel').then((m) => ({ default: m.CoachDailyOpsPanel })),
  { chunkKey: 'CoachDailyOpsPanel', restoreTab: 'coach' }
);
const DesktopLiveDossierRail = lazyWithRetry(
  () =>
    import('./DesktopLiveDossierRail').then((m) => ({
      default: m.DesktopLiveDossierRail,
    })),
  { chunkKey: 'DesktopLiveDossierRail', restoreTab: 'coach' }
);

export interface CoachPracticeHomeProps {
  todayIso: string;
  coachScopeControl?: React.ReactNode;
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  connectedAthletesOnly: ConnectedAthleteRecord[];
  scopedConnectedAthletes: ConnectedAthleteRecord[];
  complexityTier: CoachComplexityTier;
  effectiveAllowedEventGroups?: CoachEventGroup[];
  flaggedTriageCount: number;
  flaggedAthleteIds?: ReadonlySet<string>;
  effectivePendingTimingCount: number;
  upcomingConflictCount?: number;
  teamEvents?: TeamEventRecord[];
  todayRsvpsByMemberId?: Record<string, TeamEventRsvpRecord>;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onOpenStopwatch: (mode: 'STOPWATCH' | 'FIELD') => void;
  onOpenWorkoutsTab: () => void;
  onOpenBuildWorkoutTab?: () => void;
  onOpenMeetDayTab: () => void;
  onOpenDelegateModal: (tab: 'CREATE' | 'REVIEW') => void;
  onOpenHealthAttention: () => void;
  onOpenRosterTab: () => void;
  onOpenSetupWizard: () => void;
  onOpenCreateTeamStudio: () => void;
  onOpenTeamMessages?: (scope?: TeamMessageChannelScope, targetMembershipId?: string) => void;
  onInspectAthlete?: (athleteId: string) => void;
  openRollCallSignal?: number;
  onConsumedRollCallSignal?: () => void;
  onOpenExternalSyncWithContext?: (ctx?: {
    initialTab?: 'PASTE_IMPORT' | 'CONNECT_ICS' | 'BOOKMARKLET';
    initialPasteMode?: 'ROSTER' | 'SCHEDULE' | 'MEET_RESULTS';
    meetTitle?: string;
    meetDate?: string;
    resultsUrl?: string;
  }) => void;
}

function formatMessageScopeLabel(scope: TeamMessageChannelScope): string {
  if (scope === 'COACHES_STAFF') return 'Staff';
  if (scope === 'PARENTS_ONLY') return 'Parents';
  if (scope === 'CUSTOM_SUBGROUP') return 'Sub-Group';
  if (scope === 'EVENT_GROUP') return 'Group';
  if (scope === 'DIRECT_TRANSPARENT') return 'Direct';
  return 'Team';
}

function formatHomeTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return iso.slice(11, 16);
  }
}

export const CoachPracticeHome: React.FC<CoachPracticeHomeProps> = ({
  todayIso,
  coachScopeControl,
  activeTeam,
  myTeams,
  connectedAthletesOnly,
  scopedConnectedAthletes,
  complexityTier,
  effectiveAllowedEventGroups,
  flaggedTriageCount,
  flaggedAthleteIds,
  effectivePendingTimingCount,
  upcomingConflictCount = 0,
  teamEvents = [],
  todayRsvpsByMemberId,
  onTeamsUpdated,
  onOpenStopwatch,
  onOpenWorkoutsTab,
  onOpenBuildWorkoutTab,
  onOpenMeetDayTab,
  onOpenDelegateModal,
  onOpenHealthAttention,
  onOpenRosterTab,
  onOpenSetupWizard,
  onOpenCreateTeamStudio: _onOpenCreateTeamStudio,
  onOpenTeamMessages,
  onInspectAthlete,
  openRollCallSignal = 0,
  onConsumedRollCallSignal,
  onOpenExternalSyncWithContext,
}) => {
  const isXcOnlyTeam = activeTeam?.brand?.programDiscipline === 'CROSS_COUNTRY';
  const [homePane, setHomePane] = useState<'OVERVIEW' | 'ROLL_CALL'>('OVERVIEW');
  const [dismissedNudgeIds, setDismissedNudgeIds] = useState<string[]>([]);
  const [pinnedAthleteId, setPinnedAthleteId] = useState<string | null>(null);

  const athleteStatusById = useMemo(() => {
    const map = new Map<string, 'RED' | 'AMBER' | 'GREEN'>();
    const injuredIds = new Set<string>();
    for (const c of activeTeam?.injuryCases || []) {
      if (c.rtpStage === 'OUT' || c.rtpStage === 'MODIFIED') {
        injuredIds.add(c.membershipId);
        injuredIds.add(`team-mem-${c.membershipId}`);
      }
    }
    const cutoffMs = Date.parse(`${todayIso}T00:00:00Z`) - 6 * 86_400_000;
    for (const ath of scopedConnectedAthletes) {
      const memId = ath.id.startsWith('team-mem-')
        ? ath.id.slice('team-mem-'.length)
        : ath.id;
      const hasRecentPain = (ath.sessionCheckIns || []).some(
        (chk) =>
          chk.painFlag &&
          Date.parse(`${String(chk.date || '').slice(0, 10)}T12:00:00Z`) >= cutoffMs
      );
      if (
        ath.teamMemberStatus === 'INJURED' ||
        injuredIds.has(memId) ||
        injuredIds.has(ath.id) ||
        hasRecentPain
      ) {
        map.set(ath.id, 'RED');
        continue;
      }
      const latestW =
        ath.wellnessDays && ath.wellnessDays.length > 0
          ? ath.wellnessDays[ath.wellnessDays.length - 1]
          : null;
      const tsb = latestW?.tsb ?? 0;
      const hrv = latestW?.hrvRMSSD ?? 60;
      const hasHighFatigueCheckIn = (ath.sessionCheckIns || []).some(
        (chk) =>
          Date.parse(`${String(chk.date || '').slice(0, 10)}T12:00:00Z`) >= cutoffMs &&
          (chk.rpe >= 9 || (typeof chk.sleepQuality === 'number' && chk.sleepQuality <= 2))
      );
      if (
        tsb < -20 ||
        hrv < 48 ||
        hasHighFatigueCheckIn ||
        Boolean(flaggedAthleteIds?.has(ath.id))
      ) {
        map.set(ath.id, 'AMBER');
      } else {
        map.set(ath.id, 'GREEN');
      }
    }
    return map;
  }, [activeTeam?.injuryCases, scopedConnectedAthletes, todayIso, flaggedAthleteIds]);

  const flaggedStatusById = useMemo(() => {
    const map = new Map<string, 'RED' | 'AMBER'>();
    athleteStatusById.forEach((status, id) => {
      if (status === 'RED' || status === 'AMBER') map.set(id, status);
    });
    return map;
  }, [athleteStatusById]);

  const flaggedAthletes = useMemo(() => {
    return scopedConnectedAthletes
      .map((ath) => ({ ath, status: athleteStatusById.get(ath.id) || 'GREEN' }))
      .filter((item) => item.status !== 'GREEN')
      .sort((a, b) => (a.status === 'RED' ? 0 : 1) - (b.status === 'RED' ? 0 : 1));
  }, [scopedConnectedAthletes, athleteStatusById]);

  const effectiveFlaggedCount = flaggedAthleteIds
    ? flaggedAthletes.length
    : flaggedAthletes.length > 0
      ? Math.max(flaggedAthletes.length, flaggedTriageCount)
      : flaggedTriageCount;

  const handleTogglePin = useCallback((athleteId: string) => {
    setPinnedAthleteId((prev) => (prev === athleteId ? null : athleteId));
  }, []);

  useEffect(() => {
    if (openRollCallSignal > 0) {
      setHomePane('ROLL_CALL');
      onConsumedRollCallSignal?.();
    }
  }, [openRollCallSignal, onConsumedRollCallSignal]);
  const meetSyncNudges = computeCoachMeetSyncNudges({
    activeTeam,
    teamEvents,
    todayIso,
    dismissedIds: dismissedNudgeIds,
  });

  const isDemoTeam = Boolean(
    activeTeam?.brand.teamId.startsWith('demo_') || activeTeam?.brand.teamId.startsWith('demo-')
  );
  const recentAnnouncements: TeamAnnouncementRecord[] = (activeTeam?.announcements || [])
    .filter((ann) => {
      if (!isXcOnlyTeam || !isDemoTeam) return true;
      return !/\b(?:jumps|vault\s+pit|pole\s+vault|shot\s+put|discus)\b/i.test(ann.title);
    })
    .slice(0, 2);
  const recentMessages = [...(activeTeam?.teamMessages || [])]
    .filter((msg) => {
      if (!isXcOnlyTeam || !isDemoTeam) return true;
      if (msg.channelScope === 'EVENT_GROUP' && msg.eventGroup && msg.eventGroup !== 'DISTANCE') {
        return false;
      }
      return !/\b(?:sprints|4x100|hurdles|vault|throws)\b/i.test(msg.body);
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 3);

  const needsTeamSetup = myTeams.length === 0 && connectedAthletesOnly.length === 0;
  const hasActionItems =
    effectivePendingTimingCount > 0 ||
    upcomingConflictCount > 0 ||
    meetSyncNudges.length > 0 ||
    recentAnnouncements.length > 0 ||
    needsTeamSetup;

  if (homePane === 'ROLL_CALL') {
    return (
      <div className="space-y-4" data-testid="coach-roll-call-pane">
        <div className="px-1 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            data-testid="coach-back-to-home-btn"
            onClick={() => setHomePane('OVERVIEW')}
            className="min-h-[44px] sm:!min-h-[36px] px-3.5 py-1.5 rounded-full bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Coach Home</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {coachScopeControl}
            <span className="text-xs font-medium text-ap-muted dark:text-ap-muted-dark">
              Daily Roll Call &amp; Weather Alerts
            </span>
          </div>
        </div>

        <WorkspaceErrorBoundary fallbackTitle="Daily Practice Ops" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-32 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                Loading Practice Roll Call…
              </div>
            }
          >
            <CoachDailyOpsPanel
              activeTeam={activeTeam}
              myTeams={myTeams}
              complexityTier={complexityTier}
              allowedEventGroups={effectiveAllowedEventGroups}
              todayRsvpsByMemberId={todayRsvpsByMemberId}
              hideDuplicateLaunchers={true}
              onLaunchStopwatch={() => onOpenStopwatch('STOPWATCH')}
              onLaunchFieldSheet={() => onOpenStopwatch('FIELD')}
              onTeamsUpdated={onTeamsUpdated}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6 pb-24 lg:pb-0">
      {/* 1. TRACKSIDE BROADSHEET MASTHEAD (Compressed on Mobile, Editorial on Desktop) */}
      <section
        data-testid="coach-quick-ops-strip"
        aria-label="Practice and meet actions"
        className="border-b-2 border-[#121413] dark:border-[#F6F3EC] pb-3.5 sm:pb-5"
      >
        {(() => {
          const todayEvent =
            teamEvents.find((ev) => ev.date === todayIso) ||
            teamEvents.find((ev) => ev.date >= todayIso && ev.eventType === 'PRACTICE') ||
            teamEvents.find((ev) => ev.date >= todayIso) ||
            null;
          const rsvpCounts = Object.values(todayRsvpsByMemberId || {}).reduce(
            (acc, r) => {
              if (r.status === 'GOING') acc.present += 1;
              else if (r.status === 'OUT') acc.out += 1;
              return acc;
            },
            { present: 0, out: 0 }
          );
          // Deduplicate repeated school prefix (e.g. "Willow Glen High School XC" + "Willow Glen High School Track")
          const teamName = activeTeam?.brand?.name?.trim() || '';
          const locName = todayEvent?.locationName?.trim() || '';
          const teamWords = teamName.toLowerCase().split(/\s+/).slice(0, 2).join(' ');
          const venueIsSameSchool = Boolean(teamName && locName && teamWords && locName.toLowerCase().includes(teamWords));
          const venueDisplay = locName || teamName;
          const hasPrHighlights = (activeTeam?.memberships || []).some(
            (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && Boolean(m.seedMarkOrFtp)
          );
          return (
            <div
              data-testid="coach-today-practice-strip"
              className="flex flex-col md:flex-row md:items-end md:justify-between gap-2.5 sm:gap-4"
            >
              <div className="min-w-0 space-y-1">
                <h1 className="font-display font-extrabold text-[clamp(1.75rem,4.6vw,3.45rem)] leading-[0.98] sm:leading-[0.9] tracking-[-0.02em] text-[#121413] dark:text-[#F6F3EC]">
                  {todayEvent?.title || 'No practice scheduled'}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs sm:text-[13px] text-[#524E46] dark:text-[#A39E93] tabular-nums">
                  <strong className="font-semibold text-[#121413] dark:text-[#F6F3EC]">
                    {todayEvent?.date === todayIso ? "Today's Session" : 'Practice Plan'}
                  </strong>
                  {todayEvent?.date !== todayIso && (
                    <span>
                      {(todayEvent?.date || todayIso) === todayIso ? 'Today' : todayEvent!.date}
                    </span>
                  )}
                  {!venueIsSameSchool && teamName && locName && <span>{teamName}</span>}
                  {venueDisplay && <span>{venueDisplay}</span>}
                  <span>{scopedConnectedAthletes.length} active</span>
                  {rsvpCounts.present > 0 && (
                    <span className="font-semibold text-[#1E4D36] dark:text-[#86EFAC]">
                      {rsvpCounts.present} checked in
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto">
                {coachScopeControl && (
                  <div className="order-last basis-full sm:order-first sm:basis-auto">
                    {coachScopeControl}
                  </div>
                )}
                <button
                  type="button"
                  data-testid="coach-today-time-practice-btn"
                  onClick={() => onOpenStopwatch('STOPWATCH')}
                  className="ap-btn-primary rounded-full flex-1 sm:flex-none !min-h-[44px] px-4 sm:px-6 text-sm sm:text-[15px] font-bold cursor-pointer whitespace-nowrap"
                >
                  Time Practice
                </button>
                <button
                  type="button"
                  data-testid="quick-ops-roll-call-btn"
                  onClick={() => setHomePane('ROLL_CALL')}
                  className="ap-btn-secondary rounded-full !min-h-[44px] px-3.5 sm:px-4 text-xs sm:text-[14px] font-semibold text-[#121413] dark:text-[#F6F3EC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ClipboardText className="w-4 h-4 ap-text-brand shrink-0" />
                  <span>Roll Call</span>
                </button>
                <button
                  type="button"
                  data-testid="coach-today-edit-plan-btn"
                  onClick={onOpenBuildWorkoutTab || onOpenWorkoutsTab}
                  className="ap-btn-secondary rounded-full !min-h-[44px] px-3.5 sm:px-4 text-xs sm:text-[14px] font-semibold text-[#121413] dark:text-[#F6F3EC] cursor-pointer whitespace-nowrap"
                >
                  <span className="sm:hidden">Workout</span>
                  <span className="hidden sm:inline">Edit Workout</span>
                </button>
                {hasPrHighlights && (
                  <button
                    type="button"
                    onClick={() => {
                      document
                        .querySelector('[data-testid="coach-weekly-pr-joy-strip"]')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="hidden md:inline-flex items-center rounded-full !min-h-[44px] px-3.5 border border-[#1E4D36]/40 dark:border-[#D8FF2A]/40 text-xs font-bold text-[#1E4D36] dark:text-[#D8FF2A] cursor-pointer whitespace-nowrap hover:bg-[#E4EFE9]/60 dark:hover:bg-[#1E4D36]/25 transition-colors"
                  >
                    PR Share Card ↓
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </section>

      {/* MOBILE HOISTED NEEDS ATTENTION (puts injured/pain athletes immediately above the fold on 390px!) */}
      {effectiveFlaggedCount > 0 && (
        <section
          data-testid="mobile-hoisted-needs-attention"
          className="lg:hidden rounded-xl border border-[#B83A24]/40 bg-[#FBECE8]/70 dark:bg-[#2A1916] p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#9E2E1A] dark:text-[#FCA5A5]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{effectiveFlaggedCount} Flagged · Needs Attention</span>
            </div>
            <button
              type="button"
              onClick={onOpenHealthAttention}
              className="rounded-full px-2.5 py-1 text-xs font-bold text-[#9E2E1A] dark:text-[#FCA5A5] cursor-pointer whitespace-nowrap hover:bg-[#B83A24]/10"
            >
              Triage →
            </button>
          </div>
          {flaggedAthletes.length > 0 && (
            <div className="space-y-1">
              {flaggedAthletes.slice(0, 2).map(({ ath, status }) => (
                <button
                  key={`mob-flag-${ath.id}`}
                  type="button"
                  onClick={() => (onInspectAthlete ? onInspectAthlete(ath.id) : onOpenHealthAttention())}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-[#171A18] flex items-center justify-between gap-2 text-left text-xs cursor-pointer"
                >
                  <span className="font-bold text-[#121413] dark:text-[#F6F3EC] truncate">
                    {ath.name}
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold shrink-0 ${
                      status === 'RED' ? 'text-[#B83A24] dark:text-[#FCA5A5]' : 'text-[#92400E] dark:text-[#FCD34D]'
                    }`}
                  >
                    {status === 'RED' ? 'Modified / Pain' : 'Watch'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="lg:grid lg:grid-cols-12 lg:gap-0 items-start space-y-6 lg:space-y-0">
      <div className="lg:col-span-8 lg:pr-8 lg:border-r border-[#CFC9BC] dark:border-[#2C312E] space-y-6 min-w-0">

      {/* 2. 80-DOT SQUAD READINESS MATRIX (Concept 01) */}
      <CoachSquadReadinessMatrix
        athletes={scopedConnectedAthletes}
        flaggedStatusById={flaggedStatusById}
        todayRsvpsByMemberId={todayRsvpsByMemberId}
        isXcOnlyTeam={isXcOnlyTeam}
        onSelectAthlete={(athleteId) => {
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            if (onInspectAthlete) onInspectAthlete(athleteId);
            else onOpenHealthAttention();
          } else {
            handleTogglePin(athleteId);
          }
        }}
      />

      {/* 3. NEEDS ATTENTION (Typographic Ledger with 3px Severity Ticks) */}
      {(scopedConnectedAthletes.length > 0 || effectiveFlaggedCount > 0) && (
        <section
          data-testid="desktop-squad-hover-strip"
          aria-label="Athletes needing attention"
          className="space-y-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h2 className="text-[16px] font-bold text-[#121413] dark:text-[#F6F3EC]">
                Needs Attention
              </h2>
              <span className="text-[13px] font-medium text-[#524E46] dark:text-[#A39E93] tabular-nums">
                {effectiveFlaggedCount > 0 ? `${effectiveFlaggedCount} flagged` : 'All clear'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {effectiveFlaggedCount > 0 && (
                <button
                  type="button"
                  data-testid="clipboard-flagged-triage-btn"
                  onClick={onOpenHealthAttention}
                  className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] px-3 text-[13px] font-semibold text-[#B83A24] dark:text-[#F07A65] cursor-pointer"
                >
                  Squad Triage →
                </button>
              )}
              <button
                type="button"
                data-testid="desktop-view-full-squad-btn"
                onClick={onOpenRosterTab}
                className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] px-3 text-[13px] font-semibold text-[#524E46] dark:text-[#D4CFC4] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer"
              >
                Roster →
              </button>
            </div>
          </div>

          <div className="border-t border-[#CFC9BC] dark:border-[#2C312E]">
            {flaggedAthletes.length > 0 ? (
              flaggedAthletes.slice(0, 5).map(({ ath, status }) => {
                const isPinned = pinnedAthleteId === ath.id;
                return (
                  <button
                    key={ath.id}
                    type="button"
                    data-testid={`squad-hover-chip-${ath.id}`}
                    aria-pressed={isPinned}
                    onClick={() => {
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        if (onInspectAthlete) onInspectAthlete(ath.id);
                        else onOpenHealthAttention();
                      } else {
                        handleTogglePin(ath.id);
                      }
                    }}
                    className={`w-full grid grid-cols-[3px_minmax(0,1fr)_auto] gap-x-3.5 items-center py-3 border-b border-[#CFC9BC] dark:border-[#2C312E] text-left transition-colors cursor-pointer ${
                      isPinned
                        ? 'bg-[var(--ap-school-accent-tint)]'
                        : 'hover:bg-[#EDE9DF]/60 dark:hover:bg-[#1A1D1B]'
                    }`}
                  >
                    <i
                      aria-hidden="true"
                      className={`self-stretch min-h-[24px] ${
                        status === 'RED' ? 'bg-[#B83A24]' : 'bg-[#9A6414]'
                      }`}
                    />
                    <span className="min-w-0 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-x-3 gap-y-0.5">
                      <span className="text-[15px] font-bold text-[#121413] dark:text-[#F6F3EC] truncate">
                        {ath.name}
                      </span>
                      <span className="text-[13px] text-[#524E46] dark:text-[#A39E93] truncate">
                        {ath.eventGroup ? ath.eventGroup.replace(/_/g, ' ') : 'Track'} ·{' '}
                        {status === 'RED' ? 'Pain / Modified' : 'Sore / Fatigued'}
                      </span>
                    </span>
                    <span
                      className={`text-[13px] font-bold whitespace-nowrap tabular-nums ${
                        status === 'RED'
                          ? 'text-[#B83A24] dark:text-[#F07A65]'
                          : 'text-[#9A6414] dark:text-[#FBBF24]'
                      }`}
                    >
                      {status === 'RED' ? 'Modified' : 'Watch'}
                    </span>
                  </button>
                );
              })
            ) : effectiveFlaggedCount === 0 ? (
              <div className="py-3.5 border-b border-[#CFC9BC] dark:border-[#2C312E] text-[13px] text-[#524E46] dark:text-[#A39E93]">
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#1E4D36] dark:bg-[#86EFAC] shrink-0"
                  />
                  <span>All {scopedConnectedAthletes.length} athletes cleared</span>
                </span>
              </div>
            ) : null}
          </div>
        </section>
      )}
      </div>

      {/* RIGHT COLUMN: Editorial Message Pull-Quote + Action Needed + Live Dossier */}
      <div className="lg:col-span-4 lg:pl-8 space-y-6 mr-sticky-rail min-w-0">
        {pinnedAthleteId && (
          <div className="hidden lg:block">
            <WorkspaceErrorBoundary fallbackTitle="Live Athlete Dossier" restoreTab="coach">
              <Suspense fallback={null}>
                <DesktopLiveDossierRail
                  athletes={scopedConnectedAthletes}
                  activeTeam={activeTeam}
                  hoveredAthleteId={null}
                  pinnedAthleteId={pinnedAthleteId}
                  complexityTier={complexityTier}
                  requireSelection={true}
                  onClose={() => setPinnedAthleteId(null)}
                  onTogglePin={handleTogglePin}
                  onInspectAthlete={onInspectAthlete}
                  onOpenMessaging={
                    onOpenTeamMessages
                      ? (memId) => onOpenTeamMessages('DIRECT_TRANSPARENT', memId)
                      : undefined
                  }
                />
              </Suspense>
            </WorkspaceErrorBoundary>
          </div>
        )}

      {/* Editorial Pull-Quote Message Preview */}
      <section
        data-testid="coach-home-messaging"
        className="pb-5 border-b border-[#CFC9BC] dark:border-[#2C312E]"
      >
        {onOpenTeamMessages ? (
          <button
            type="button"
            data-testid="coach-home-open-messaging-btn"
            aria-label="Open Team Messaging"
            onClick={() => onOpenTeamMessages('ALL_TEAM')}
            className="w-full text-left space-y-2.5 group cursor-pointer"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[16px] font-bold text-[#121413] dark:text-[#F6F3EC] inline-flex items-center gap-2 min-w-0">
                <MessageSquare className="w-4 h-4 ap-text-brand shrink-0" />
                <span className="truncate">Latest Team Message</span>
              </span>
              <span className="text-[13px] font-semibold text-[#B83A24] dark:text-[#F07A65] shrink-0">
                Reply →
              </span>
            </div>

            {recentMessages.length === 0 ? (
              <p className="text-[13px] text-[#524E46] dark:text-[#A39E93]">
                No team messages yet.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-[17px] font-medium leading-[1.35] tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
                  &ldquo;{recentMessages[0].body}&rdquo;
                </p>
                <div className="flex items-baseline justify-between gap-2 text-[13px] text-[#524E46] dark:text-[#A39E93]">
                  <span className="truncate">
                    {recentMessages[0].senderName} · {formatMessageScopeLabel(recentMessages[0].channelScope)}
                  </span>
                  <span className="tabular-nums shrink-0">
                    {formatHomeTimestamp(recentMessages[0].createdAt)}
                  </span>
                </div>
              </div>
            )}
          </button>
        ) : (
          <div className="space-y-2.5">
            <h2 className="text-[16px] font-bold text-[#121413] dark:text-[#F6F3EC] inline-flex items-center gap-2 min-w-0">
              <MessageSquare className="w-4 h-4 ap-text-brand shrink-0" />
              <span className="truncate">Latest Team Message</span>
            </h2>
            {recentMessages.length === 0 ? (
              <p className="text-[13px] text-[#524E46] dark:text-[#A39E93]">
                No team messages yet.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-[17px] font-medium leading-[1.35] tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC]">
                  &ldquo;{recentMessages[0].body}&rdquo;
                </p>
                <div className="flex items-baseline justify-between gap-2 text-[13px] text-[#524E46] dark:text-[#A39E93]">
                  <span className="truncate">
                    {recentMessages[0].senderName} · {formatMessageScopeLabel(recentMessages[0].channelScope)}
                  </span>
                  <span className="tabular-nums shrink-0">
                    {formatHomeTimestamp(recentMessages[0].createdAt)}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Action Needed Hairline Notes */}
      {hasActionItems && (
      <section
        data-testid="coach-home-alerts"
        className="space-y-2.5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 ap-text-brand shrink-0" />
            <h2 className="text-[16px] font-bold text-[#121413] dark:text-[#F6F3EC]">
              Action Needed
            </h2>
          </div>
        </div>

        <div className="divide-y divide-[#CFC9BC] dark:divide-[#2C312E] border-t border-b border-[#CFC9BC] dark:border-[#2C312E]">
          {effectivePendingTimingCount > 0 && (
            <button
              type="button"
              data-testid="quick-ops-pending-splits-btn"
              onClick={() => onOpenDelegateModal('REVIEW')}
              className="w-full py-3 flex items-baseline justify-between gap-2 text-left hover:bg-[#EDE9DF]/50 dark:hover:bg-[#1A1D1B] cursor-pointer"
            >
              <span className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] leading-snug">
                Pending Splits ({effectivePendingTimingCount}) awaiting approval
              </span>
              <span className="text-[13px] font-semibold text-[#B83A24] dark:text-[#F07A65] shrink-0">
                Review
              </span>
            </button>
          )}

          {upcomingConflictCount > 0 && (
            <button
              type="button"
              data-testid="coach-home-rsvp-alert"
              onClick={onOpenMeetDayTab}
              className="w-full py-3 flex items-baseline justify-between gap-2 text-left hover:bg-[#EDE9DF]/50 dark:hover:bg-[#1A1D1B] cursor-pointer"
            >
              <span className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] leading-snug">
                {upcomingConflictCount} upcoming RSVP{' '}
                {upcomingConflictCount === 1 ? 'conflict' : 'conflicts'}
              </span>
              <span className="text-[13px] font-semibold text-[#B83A24] dark:text-[#F07A65] shrink-0">
                {isXcOnlyTeam ? 'Meets' : 'Resolve'}
              </span>
            </button>
          )}

          {meetSyncNudges.map((nudge) => (
            <div
              key={nudge.id}
              data-testid={`coach-meet-sync-nudge-${nudge.kind.toLowerCase()}`}
              className="py-3 space-y-1.5"
            >
              <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC]">
                {nudge.title}
              </div>
              <div className="text-[13px] text-[#524E46] dark:text-[#A39E93] leading-snug">
                {nudge.subtitle}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {nudge.externalTeamUrl && (
                  <a
                    href={nudge.externalTeamUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] px-3 inline-flex items-center text-[13px] font-semibold text-[#B83A24] dark:text-[#F07A65]"
                  >
                    Open Athletic.net
                  </a>
                )}
                {nudge.kind === 'MISSING_LIVE_TIMING_URL' ? (
                  <button
                    type="button"
                    onClick={onOpenMeetDayTab}
                    className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] px-3 text-[13px] font-semibold text-[#B83A24] dark:text-[#F07A65] cursor-pointer"
                  >
                    Attach Timing Link
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenExternalSyncWithContext?.({
                        initialTab:
                          nudge.kind === 'CONNECT_ATHLETIC_NET' ? 'CONNECT_ICS' : 'PASTE_IMPORT',
                        initialPasteMode:
                          nudge.kind === 'SYNC_OFFICIAL_RESULTS' ? 'MEET_RESULTS' : undefined,
                        meetTitle: nudge.meetTitle,
                        meetDate: nudge.meetDate,
                        resultsUrl: nudge.resultsUrl,
                      })
                    }
                    className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] px-3 text-[13px] font-semibold text-[#B83A24] dark:text-[#F07A65] cursor-pointer"
                  >
                    {nudge.kind === 'CONNECT_ATHLETIC_NET'
                      ? 'Connect Page'
                      : 'Import Official Results'}
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Dismiss nudge"
                  onClick={() => setDismissedNudgeIds((prev) => [...prev, nudge.id])}
                  className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] px-3 text-[13px] text-[#524E46] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}

          {recentAnnouncements.map((ann) => (
            <div key={ann.id} className="py-3 flex items-baseline justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC] leading-snug">
                  {ann.title}
                </div>
                <p className="text-[13px] text-[#524E46] dark:text-[#A39E93] line-clamp-2">
                  {ann.body}
                </p>
              </div>
              <span className="text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC] shrink-0 capitalize">
                {ann.category.replace(/_/g, ' ').toLowerCase()}
              </span>
            </div>
          ))}

          {needsTeamSetup && (
            <div className="py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[14px] font-bold text-[#121413] dark:text-[#F6F3EC]">
                No team roster connected yet
              </span>
              <button
                type="button"
                data-testid="coach-empty-wizard-btn"
                onClick={onOpenSetupWizard}
                className="ap-btn-primary rounded-full !min-h-[44px] px-4 text-[13px] font-bold cursor-pointer"
              >
                Set Up Team
              </button>
            </div>
          )}
        </div>
      </section>
      )}
      </div>
      </div>

      {/* 4. BOTTOM JOY LEDGER: NEW PERSONAL BESTS THIS WEEK */}
      <CoachWeeklyPrJoyStrip activeTeam={activeTeam} />
    </div>
  );
};
