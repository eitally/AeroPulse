import React, { Suspense, useMemo, useState } from 'react';
import type {
  ActiveTab,
  TeamMembershipRecord,
  TeamMessageChannelScope,
  TeamSummaryWithRole,
} from '../../types';
import { getLocalDateIso } from '../../physiology/trainingProductivityEngine';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import {
  AlertTriangle,
  MessageSquare,
  ShieldCheck,
  Timer,
  Trophy,
} from '../icons/PhosphorIcons';

const FamilyMeetHubCard = lazyWithRetry(
  () => import('../today/FamilyMeetHubCard').then((m) => ({ default: m.FamilyMeetHubCard })),
  { chunkKey: 'ParentFamilyMeetHubCard', restoreTab: 'fitness' }
);

export interface ParentFamilyWorkspaceProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  activeTeam: TeamSummaryWithRole;
  isSampleDemoMode?: boolean;
  selfName: string;
  onOpenTeamMessages?: (scope?: TeamMessageChannelScope, targetMembershipId?: string) => void;
}

interface SbPbRow {
  eventLabel: string;
  sbDisplay: string;
  pbDisplay: string;
  meetDate?: string;
}

function buildChildSbPbRows(child: TeamMembershipRecord | null, currentYear: string): SbPbRow[] {
  if (!child) return [];
  const byEvent = new Map<
    string,
    {
      pbSecs: number;
      pbDisplay: string;
      sbSecs: number;
      sbDisplay: string;
      latestDate?: string;
    }
  >();

  for (const act of child.coachRecordedActivities || []) {
    const meta = act.officialRaceData;
    if (!meta?.eventLabel || !meta.displayFatTime) continue;
    const secs =
      typeof meta.fatTimeSecs === 'number' && meta.fatTimeSecs > 0
        ? meta.fatTimeSecs
        : act.movingTimeSecs > 0
          ? act.movingTimeSecs
          : Number.POSITIVE_INFINITY;
    const actDate = String(act.startDateLocal || '').slice(0, 10);
    const isCurrentYear = actDate.startsWith(currentYear);
    const prev = byEvent.get(meta.eventLabel);
    if (!prev) {
      byEvent.set(meta.eventLabel, {
        pbSecs: secs,
        pbDisplay: meta.displayFatTime,
        sbSecs: isCurrentYear ? secs : Number.POSITIVE_INFINITY,
        sbDisplay: isCurrentYear ? meta.displayFatTime : '—',
        latestDate: actDate || undefined,
      });
    } else {
      if (secs < prev.pbSecs) {
        prev.pbSecs = secs;
        prev.pbDisplay = meta.displayFatTime;
      }
      if (isCurrentYear && secs < prev.sbSecs) {
        prev.sbSecs = secs;
        prev.sbDisplay = meta.displayFatTime;
      }
      if (actDate && (!prev.latestDate || actDate > prev.latestDate)) {
        prev.latestDate = actDate;
      }
    }
  }

  const rows: SbPbRow[] = Array.from(byEvent.entries()).map(([eventLabel, v]) => ({
    eventLabel,
    sbDisplay: v.sbDisplay === '—' ? v.pbDisplay : v.sbDisplay,
    pbDisplay: v.pbDisplay,
    meetDate: v.latestDate,
  }));

  if (rows.length === 0 && child.seedMarkOrFtp) {
    const parts = child.seedMarkOrFtp.trim().split(/\s+/);
    const eventLabel = parts.length >= 2 ? parts[0] : 'Primary Event';
    const mark = parts.length >= 2 ? parts.slice(1).join(' ') : child.seedMarkOrFtp.trim();
    rows.push({
      eventLabel,
      sbDisplay: mark,
      pbDisplay: mark,
    });
  }

  return rows.slice(0, 6);
}

export const ParentFamilyWorkspace: React.FC<ParentFamilyWorkspaceProps> = ({
  activeTeam,
  isSampleDemoMode = false,
  selfName,
  onOpenTeamMessages,
}) => {
  const todayIso = useMemo(() => getLocalDateIso(), []);
  const currentYear = todayIso.slice(0, 4);
  const isXcOnlyTeam = activeTeam.brand.programDiscipline === 'CROSS_COUNTRY';
  const isDemoTeam = Boolean(
    isSampleDemoMode ||
      activeTeam.brand.teamId.startsWith('demo_') ||
      activeTeam.brand.teamId.startsWith('demo-')
  );

  // Strictly resolve the signed-in parent's own membership — NEVER fall back to an arbitrary roster athlete.
  const myMembership = useMemo<TeamMembershipRecord | null>(
    () =>
      (activeTeam.memberships || []).find(
        (m) => m.membershipId === activeTeam.myMembershipId
      ) || null,
    [activeTeam.memberships, activeTeam.myMembershipId]
  );

  // Strictly resolve linked children from explicit parent-child links.
  const linkedChildren = useMemo<TeamMembershipRecord[]>(() => {
    const linkedIds = new Set(activeTeam.myLinkedChildMembershipIds || []);
    if (linkedIds.size === 0) return [];
    return (activeTeam.memberships || []).filter(
      (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && linkedIds.has(m.membershipId)
    );
  }, [activeTeam.memberships, activeTeam.myLinkedChildMembershipIds]);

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

  const sbPbRows = useMemo(
    () => buildChildSbPbRows(activeChild, currentYear),
    [activeChild, currentYear]
  );

  const fanStopwatchHref = useMemo(() => {
    const teamParam = activeTeam.brand.slug || activeTeam.brand.joinCode || '';
    return teamParam ? `/fan?team=${encodeURIComponent(teamParam)}` : '/fan';
  }, [activeTeam.brand.slug, activeTeam.brand.joinCode]);

  const recentAnnouncements = useMemo(
    () =>
      (activeTeam.announcements || [])
        .filter((ann) => {
          if (!isXcOnlyTeam || !isDemoTeam) return true;
          return !/\b(?:jumps|vault\s+pit|pole\s+vault|shot\s+put|discus)\b/i.test(ann.title);
        })
        .slice(0, 3),
    [activeTeam.announcements, isXcOnlyTeam, isDemoTeam]
  );

  const greetingName = (myMembership?.invitedName || selfName || 'Family').split(' ')[0];
  const formatFriendlyDate = (isoOrDate?: string): string => {
    if (!isoOrDate) return '';
    const match = isoOrDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return isoOrDate;
    const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(dt);
  };
  const fanStopwatchFromHubHref = `${fanStopwatchHref}${fanStopwatchHref.includes('?') ? '&' : '?'}from=hub`;

  return (
    <div
      data-testid="parent-family-workspace"
      className="space-y-3.5 max-w-[1200px] mx-auto w-full pb-24 md:pb-6"
    >
      {/* Clean Borderless Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-ap-ink dark:text-ap-chalk tracking-tight">
            Hi {greetingName}
          </h1>
          {linkedChildren.length === 1 && (
            <span
              data-testid={`parent-linked-child-${linkedChildren[0].membershipId}`}
              className="px-2.5 py-0.5 rounded-full ap-status-prime font-mono text-2xs font-bold"
            >
              {linkedChildren[0].invitedName}
              {linkedChildren[0].squadGroup ? ` · ${linkedChildren[0].squadGroup}` : ''}
            </span>
          )}
          {linkedChildren.length > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              {linkedChildren.map((child) => (
                <button
                  key={child.membershipId}
                  type="button"
                  data-testid={`parent-linked-child-${child.membershipId}`}
                  onClick={() => setSelectedChildId(child.membershipId)}
                  className={`min-h-8 px-2.5 rounded-lg font-mono text-2xs font-bold cursor-pointer ${
                    activeChild?.membershipId === child.membershipId
                      ? 'ap-status-prime'
                      : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
                  }`}
                >
                  {child.invitedName}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {onOpenTeamMessages && (
            <button
              type="button"
              data-testid="parent-workspace-message-coach-btn"
              onClick={() =>
                onOpenTeamMessages(
                  activeChild ? 'DIRECT_TRANSPARENT' : 'PARENTS_ONLY',
                  activeChild?.membershipId
                )
              }
              className="ap-btn-primary min-h-[44px] sm:!min-h-[36px] px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>Message Coach</span>
            </button>
          )}
          <a
            href={fanStopwatchFromHubHref}
            data-testid="parent-workspace-fan-stopwatch-link"
            className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Timer className="w-3.5 h-3.5 ap-text-brand shrink-0" />
            <span>Fan Stopwatch</span>
          </a>
        </div>
      </div>

      {/* Clean 2-Column Editorial Layout: Left = Races/Meets & Bus RSVP; Right = Season/Personal Bests + Team Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 space-y-3.5 min-w-0">
          {linkedChildren.length === 0 && !isSampleDemoMode && (
            <section
              data-testid="parent-unlinked-athlete-notice"
              className="rounded-xl liquid-glass px-4 py-3 flex items-start gap-2.5 text-xs border border-ap-frame/15 dark:border-white/10"
            >
              <ShieldCheck className="w-4 h-4 ap-text-brand shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold text-ap-ink dark:text-ap-chalk">
                  {myMembership?.pendingChildName
                    ? `Waiting on coach approval to link ${myMembership.pendingChildName}`
                    : 'Waiting on coach approval to link your student'}
                </div>
                <p className="text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                  Once your coach approves the link (or your student adds your email in their Profile), you&apos;ll see {isXcOnlyTeam ? 'race assignments, Personal Bests,' : 'heat sheets, Personal Bests,'} bus RSVPs, and team alerts here.
                </p>
              </div>
            </section>
          )}

          <Suspense
            fallback={
              <div className="h-44 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                Loading Meet Schedule…
              </div>
            }
          >
            <FamilyMeetHubCard
              activeTeam={activeTeam}
              todayIso={todayIso}
              isSampleDemoMode={isSampleDemoMode}
              selectedChildId={activeChild?.membershipId}
              hideUnlinkedNotice={true}
              hideStopwatchButton={true}
              hideHeader={true}
            />
          </Suspense>
        </div>

        <div className="lg:col-span-5 space-y-3.5 min-w-0">
          {/* Season Bests & Personal Bests */}
          {activeChild && (
            <section
              data-testid="parent-sb-pb-card"
              className="rounded-xl liquid-glass p-4 space-y-2.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="w-4 h-4 ap-text-brand shrink-0" />
                <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                  Season &amp; Personal Bests
                </h2>
              </div>

              {sbPbRows.length === 0 ? (
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Season Bests and Personal Bests (PRs) will appear here after the first timed race.
                </p>
              ) : (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-12 px-2.5 text-2xs font-mono font-bold uppercase text-ap-muted dark:text-ap-muted-dark">
                    <span className="col-span-6">Event</span>
                    <span className="col-span-3 text-right">Season Best</span>
                    <span className="col-span-3 text-right">Personal Best</span>
                  </div>
                  {sbPbRows.map((row) => (
                    <div
                      key={row.eventLabel}
                      className="rounded-lg border border-ap-frame/15 dark:border-white/10 bg-white dark:bg-[#141715] px-3 py-2 grid grid-cols-12 items-center gap-2 text-xs"
                    >
                      <div className="col-span-6 min-w-0">
                        <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                          {row.eventLabel}
                        </div>
                        {row.meetDate && (
                          <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                            {formatFriendlyDate(row.meetDate)}
                          </div>
                        )}
                      </div>
                      <span className="col-span-3 text-right font-mono tabular-nums font-bold text-ap-ink dark:text-ap-chalk">
                        {row.sbDisplay}
                      </span>
                      <span className="col-span-3 text-right font-mono tabular-nums font-extrabold ap-text-brand">
                        {row.pbDisplay}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Unified Team Alerts & Logistics */}
          {recentAnnouncements.length > 0 && (
            <section
              data-testid="parent-family-announcements"
              className="rounded-xl liquid-glass p-4 space-y-2.5"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 ap-text-brand shrink-0" />
                <h2 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk">
                  Team Alerts &amp; Logistics
                </h2>
              </div>
              <div className="space-y-1.5">
                {recentAnnouncements.map((ann) => (
                  <div
                    key={ann.id}
                    className="rounded-lg border border-ap-frame/15 dark:border-white/10 bg-white dark:bg-[#141715] px-3 py-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span
                        className="w-2 h-2 rounded-full bg-[#B83A24] shrink-0 mt-1.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-bold text-ap-ink dark:text-ap-chalk">
                          {ann.title}
                        </div>
                        <p className="text-2xs text-ap-muted dark:text-ap-muted-dark leading-snug">
                          {ann.body}
                        </p>
                      </div>
                    </div>
                    <span className="text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark shrink-0">
                      {formatFriendlyDate(ann.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
