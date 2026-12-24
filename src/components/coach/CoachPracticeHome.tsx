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
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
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
  onOpenCreateTeamStudio,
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
      if (tsb < -20 || hrv < 48 || hasHighFatigueCheckIn) {
        map.set(ath.id, 'AMBER');
      } else {
        map.set(ath.id, 'GREEN');
      }
    }
    return map;
  }, [activeTeam?.injuryCases, scopedConnectedAthletes, todayIso]);

  const flaggedAthletes = useMemo(() => {
    return scopedConnectedAthletes
      .map((ath) => ({ ath, status: athleteStatusById.get(ath.id) || 'GREEN' }))
      .filter((item) => item.status !== 'GREEN')
      .sort((a, b) => (a.status === 'RED' ? 0 : 1) - (b.status === 'RED' ? 0 : 1));
  }, [scopedConnectedAthletes, athleteStatusById]);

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
    <div className="lg:grid lg:grid-cols-12 lg:gap-5 items-start space-y-4 lg:space-y-0 pb-24 lg:pb-0">
      <div className="lg:col-span-8 space-y-4 min-w-0">
      {/* 1. PRIMARY PRACTICE & MEET ACTIONS */}
      <section
        data-testid="coach-quick-ops-strip"
        aria-label="Practice and meet actions"
        className="mr-open-surface overflow-hidden"
      >
        {/* Today's Practice Brief (1-tap Time Practice or Edit Plan) */}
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
          return (
            <div
              data-testid="coach-today-practice-strip"
              className="px-4 py-4 md:px-5 border-b border-[var(--mr-wb-hairline)] flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                  <span className="font-semibold ap-text-brand">
                    {todayEvent?.date === todayIso ? "Today's Session" : 'Practice Plan'}
                  </span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">{todayEvent?.date || todayIso}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">{scopedConnectedAthletes.length} active</span>
                  {rsvpCounts.present > 0 && (
                    <>
                      <span>·</span>
                      <span className="text-ap-pine dark:text-emerald-300 font-medium">
                        {rsvpCounts.present} checked in
                      </span>
                    </>
                  )}
                </div>
                <div className="text-base font-bold tracking-tight text-ap-ink dark:text-ap-chalk truncate">
                  {todayEvent?.title || 'Assign or time today’s track & tempo workout'}
                </div>
                {todayEvent?.locationName ? (
                  <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
                    {todayEvent.locationName}
                  </div>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {coachScopeControl}
                <button
                  type="button"
                  data-testid="coach-today-time-practice-btn"
                  onClick={() => onOpenStopwatch('STOPWATCH')}
                  className="ap-btn-primary rounded-full w-full md:w-auto !min-h-[44px] md:!min-h-[38px] px-5 text-sm md:text-xs font-bold cursor-pointer"
                >
                  Time Practice
                </button>
                <button
                  type="button"
                  data-testid="quick-ops-roll-call-btn"
                  onClick={() => setHomePane('ROLL_CALL')}
                  className="ap-btn-secondary rounded-full !min-h-[44px] md:!min-h-[38px] px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ClipboardText className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                  <span>Take Roll Call</span>
                </button>
                <button
                  type="button"
                  data-testid="coach-today-edit-plan-btn"
                  onClick={onOpenBuildWorkoutTab || onOpenWorkoutsTab}
                  className="ap-btn-secondary rounded-full !min-h-[44px] md:!min-h-[38px] px-4 text-xs font-semibold cursor-pointer"
                >
                  Build / Edit
                </button>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Mobile (<768px): Needs Attention / Flagged Athletes ONLY + View full squad link */}
      {scopedConnectedAthletes.length > 0 && (
        <section
          data-testid="mobile-flagged-athletes-section"
          aria-label="Athletes needing attention"
          className="md:hidden mr-open-surface mr-mobile-flat-card px-4 py-3.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
              Needs Attention
            </h2>
            <span className="font-mono text-xs font-semibold text-ap-muted dark:text-ap-muted-dark tabular-nums">
              {flaggedAthletes.length > 0 ? `${flaggedAthletes.length} flagged` : 'All clear'}
            </span>
          </div>

          <div className="mr-mobile-divider-list">
            {flaggedAthletes.length > 0 ? (
              <>
                {flaggedAthletes.slice(0, 5).map(({ ath, status }) => (
                  <button
                    key={ath.id}
                    type="button"
                    data-testid={`mobile-flagged-athlete-${ath.id}`}
                    onClick={() =>
                      onInspectAthlete ? onInspectAthlete(ath.id) : onOpenHealthAttention()
                    }
                    className="mr-mobile-divider-row w-full text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          status === 'RED'
                            ? 'bg-[#B83A24] dark:bg-[#F07A65]'
                            : 'bg-amber-500 dark:bg-amber-400'
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ap-ink dark:text-ap-chalk truncate">
                          {ath.name}
                        </span>
                        <span className="block text-xs text-ap-muted dark:text-ap-muted-dark truncate">
                          {status === 'RED' ? 'Pain / Modified' : 'Tired / Sore'}
                          {ath.eventGroup ? ` · ${ath.eventGroup.replace(/_/g, ' ')}` : ''}
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                  </button>
                ))}
                {flaggedAthletes.length > 5 && (
                  <button
                    type="button"
                    onClick={onOpenHealthAttention}
                    className="mr-mobile-divider-row w-full text-left cursor-pointer text-xs font-semibold text-ap-muted dark:text-ap-muted-dark"
                  >
                    <span>View all {flaggedAthletes.length} flagged in Squad Triage</span>
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  </button>
                )}
              </>
            ) : (
              <div className="mr-mobile-divider-row text-xs text-ap-muted dark:text-ap-muted-dark">
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#1E4D36] dark:bg-[#4ade80] shrink-0"
                  />
                  <span>All {scopedConnectedAthletes.length} athletes cleared</span>
                </span>
              </div>
            )}

            <button
              type="button"
              data-testid="mobile-view-full-squad-btn"
              onClick={onOpenRosterTab}
              className="mr-mobile-divider-row w-full text-left cursor-pointer text-sm font-semibold ap-text-brand"
            >
              <span>View full squad ({scopedConnectedAthletes.length} athletes)</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </section>
      )}

      {/* Desktop (md+): Calm Needs Attention List (top 5 flagged rows + View full squad link) */}
      {scopedConnectedAthletes.length > 0 && (
        <section
          data-testid="desktop-squad-hover-strip"
          aria-label="Athletes needing attention"
          className="hidden md:block mr-open-surface p-5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                Needs Attention
              </h2>
              <span className="font-mono text-xs font-semibold text-ap-muted dark:text-ap-muted-dark tabular-nums">
                {flaggedAthletes.length > 0
                  ? `${flaggedAthletes.length} flagged · ${scopedConnectedAthletes.length} total`
                  : `All ${scopedConnectedAthletes.length} good to go`}
              </span>
            </div>
            <button
              type="button"
              data-testid="desktop-view-full-squad-btn"
              onClick={onOpenRosterTab}
              className="mr-action-quiet rounded-full min-h-[34px] px-3 text-xs font-semibold ap-text-brand cursor-pointer"
            >
              View full squad ({scopedConnectedAthletes.length}) →
            </button>
          </div>

          <div className="mr-mobile-divider-list">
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
                      if (typeof window !== 'undefined' && window.innerWidth < 1024 && onInspectAthlete) {
                        onInspectAthlete(ath.id);
                      } else {
                        handleTogglePin(ath.id);
                      }
                    }}
                    className={`mr-mobile-divider-row w-full px-2 text-left transition-colors cursor-pointer ${
                      isPinned
                        ? 'bg-[var(--ap-school-accent-tint)]'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          status === 'RED'
                            ? 'bg-[#B83A24] dark:bg-[#F07A65]'
                            : 'bg-amber-500 dark:bg-amber-400'
                        }`}
                      />
                      <span className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-ap-ink dark:text-ap-chalk truncate">
                          {ath.name}
                        </span>
                        <span className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
                          {status === 'RED' ? 'Pain / Modified' : 'Tired / Sore'}
                          {ath.eventGroup ? ` · ${ath.eventGroup.replace(/_/g, ' ')}` : ''}
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                  </button>
                );
              })
            ) : (
              <div className="mr-mobile-divider-row px-2 text-xs text-ap-muted dark:text-ap-muted-dark">
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#1E4D36] dark:bg-[#4ade80] shrink-0"
                  />
                  <span>All {scopedConnectedAthletes.length} athletes are good to go today.</span>
                </span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 2. ALERTS (HEALTH FLAGS, PENDING SPLITS, RSVP CONFLICTS, WEATHER/SCHEDULE) */}
      <section
        data-testid="coach-home-alerts"
        className="mr-open-surface mr-mobile-flat-card px-4 py-3.5 md:p-5 space-y-2.5 md:space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 ap-text-brand shrink-0" />
            <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
              Team Alerts &amp; Attention
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {effectivePendingTimingCount === 0 && (
              <button
                type="button"
                data-testid="quick-ops-pending-splits-btn"
                onClick={() => onOpenDelegateModal('REVIEW')}
                className="hidden md:inline-flex mr-action-quiet rounded-full text-xs text-ap-muted dark:text-ap-muted-dark cursor-pointer min-h-[34px] px-3"
              >
                Splits Queue (0)
              </button>
            )}
            <button
              type="button"
              onClick={() => setHomePane('ROLL_CALL')}
              className="mr-action-quiet rounded-full text-xs ap-text-brand cursor-pointer min-h-[44px] md:min-h-[34px] px-3"
            >
              + Roll Call / Alert
            </button>
          </div>
        </div>

        <div className="mr-mobile-divider-list">
          {flaggedTriageCount > 0 ? (
            <button
              type="button"
              data-testid="clipboard-flagged-triage-btn"
              onClick={onOpenHealthAttention}
              className="mr-mobile-divider-row w-full md:px-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-ap-ink dark:text-ap-chalk leading-snug">
                  {flaggedTriageCount} {flaggedTriageCount === 1 ? 'Athlete' : 'Athletes'} Flagged (Pain / Tired)
                </span>
              </span>
              <span className="text-xs font-semibold ap-text-brand shrink-0 ml-auto inline-flex items-center gap-1">
                <span>Squad Triage</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>
          ) : (
            scopedConnectedAthletes.length > 0 && (
              <button
                type="button"
                onClick={onOpenRosterTab}
                className="mr-mobile-divider-row w-full md:px-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] text-left cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold text-ap-ink dark:text-ap-chalk leading-snug">
                    All {scopedConnectedAthletes.length} athletes cleared for training
                  </span>
                </span>
                <span className="text-xs font-semibold ap-text-brand shrink-0 ml-auto inline-flex items-center gap-1">
                  <span>Roster</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </button>
            )
          )}

          {effectivePendingTimingCount > 0 && (
            <button
              type="button"
              data-testid="quick-ops-pending-splits-btn"
              onClick={() => onOpenDelegateModal('REVIEW')}
              className="mr-mobile-divider-row w-full md:px-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold leading-snug">
                  Pending Splits ({effectivePendingTimingCount}) awaiting approval
                </span>
              </span>
              <span className="text-xs font-semibold ap-text-brand shrink-0 ml-auto inline-flex items-center gap-1">
                <span>Review</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>
          )}

          {upcomingConflictCount > 0 && (
            <button
              type="button"
              data-testid="coach-home-rsvp-alert"
              onClick={onOpenMeetDayTab}
              className="mr-mobile-divider-row w-full md:px-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#B83A24] shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-ap-ink dark:text-ap-chalk leading-snug">
                  {upcomingConflictCount} upcoming RSVP{' '}
                  {upcomingConflictCount === 1 ? 'conflict / absence' : 'conflicts / absences'}
                </span>
              </span>
              <span className="text-xs font-semibold ap-text-brand shrink-0 ml-auto inline-flex items-center gap-1">
                <span>{isXcOnlyTeam ? 'XC Meets & Lineups' : 'Meet & Relays'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </button>
          )}

          {meetSyncNudges.map((nudge) => (
            <div
              key={nudge.id}
              data-testid={`coach-meet-sync-nudge-${nudge.kind.toLowerCase()}`}
              className="px-2 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <span className="w-2 h-2 rounded-full bg-[#B83A24] shrink-0 mt-1.5" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk truncate">
                    {nudge.title}
                  </div>
                  <div className="text-2xs text-ap-muted dark:text-ap-muted-dark leading-snug">
                    {nudge.subtitle}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {nudge.externalTeamUrl && (
                  <a
                    href={nudge.externalTeamUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] inline-flex items-center text-xs ap-text-brand px-3 py-1"
                  >
                    Open Athletic.net
                  </a>
                )}
                {nudge.kind === 'MISSING_LIVE_TIMING_URL' ? (
                  <button
                    type="button"
                    onClick={onOpenMeetDayTab}
                    className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] inline-flex items-center text-xs ap-text-brand px-3 py-1 cursor-pointer"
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
                    className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] inline-flex items-center text-xs ap-text-brand px-3 py-1 cursor-pointer"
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
                  className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] inline-flex items-center text-2xs text-ap-muted dark:text-ap-muted-dark px-2.5 py-1 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ))}

          {recentAnnouncements.map((ann) => (
            <div
              key={ann.id}
              className="px-2 py-2.5 flex flex-wrap sm:flex-nowrap items-start justify-between gap-2"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <span className="w-2 h-2 rounded-full bg-ap-muted/50 dark:bg-ap-muted-dark/50 shrink-0 mt-1.5" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk leading-snug">
                    {ann.title}
                  </div>
                  <p className="text-2xs text-ap-muted dark:text-ap-muted-dark line-clamp-2">
                    {ann.body}
                  </p>
                </div>
              </div>
              <span className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark shrink-0 capitalize">
                {ann.category.replace(/_/g, ' ').toLowerCase()}
              </span>
            </div>
          ))}

          {myTeams.length === 0 && connectedAthletesOnly.length === 0 && (
            <div className="rounded-2xl bg-[var(--mr-wb-inset)]/60 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                No team roster connected yet
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="coach-empty-wizard-btn"
                  onClick={onOpenSetupWizard}
                  className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[36px] px-3.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  60s Setup Wizard
                </button>
                <button
                  type="button"
                  onClick={onOpenCreateTeamStudio}
                  className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[36px] px-3.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  Invite / Create Team
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
      </div>

      {/* RIGHT STICKY DESKTOP RAIL: LIVE DOSSIER (only after click) + COMPACT MESSAGING */}
      <div className="lg:col-span-4 space-y-4 mt-4 lg:mt-0 mr-sticky-rail min-w-0">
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

      {/* 3. COMPACT MESSAGING PREVIEW */}
      <section
        data-testid="coach-home-messaging"
        className="mr-open-surface mr-mobile-flat-card px-4 py-3 md:px-4 md:py-3.5 space-y-1.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk tracking-tight inline-flex items-center gap-2 min-w-0">
            <MessageSquare className="w-4 h-4 ap-text-brand shrink-0" />
            <span className="truncate">Team Messaging</span>
          </h2>
          {onOpenTeamMessages && (
            <button
              type="button"
              data-testid="coach-home-open-messaging-btn"
              aria-label="Open Team Messaging"
              onClick={() => onOpenTeamMessages('ALL_TEAM')}
              className="mr-action-quiet rounded-full min-h-[44px] md:min-h-[32px] px-3 text-xs font-semibold ap-text-brand cursor-pointer shrink-0"
            >
              Open Chat
            </button>
          )}
        </div>

        {recentMessages.length === 0 ? (
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
            No team messages yet.
          </p>
        ) : (
          <div className="text-xs text-ap-ink dark:text-ap-chalk flex items-baseline justify-between gap-2 min-w-0">
            <p className="min-w-0 truncate">
              <span className="font-semibold">{recentMessages[0].senderName}</span>
              <span className="text-ap-muted dark:text-ap-muted-dark">
                {' '}· {formatMessageScopeLabel(recentMessages[0].channelScope)}:{' '}
              </span>
              <span>{recentMessages[0].body}</span>
            </p>
            <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark shrink-0">
              {formatHomeTimestamp(recentMessages[0].createdAt)}
            </span>
          </div>
        )}
      </section>
      </div>
    </div>
  );
};
