import React, { Suspense, useMemo } from 'react';
import type { ActiveTab, TeamMembershipRecord, TeamSummaryWithRole } from '../../types';
import { getLocalDateIso } from '../../physiology/trainingProductivityEngine';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import {
  Bell,
  Calendar,
  ShieldCheck,
  Timer,
  Users,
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
}

export const ParentFamilyWorkspace: React.FC<ParentFamilyWorkspaceProps> = ({
  setActiveTab,
  activeTeam,
  isSampleDemoMode = false,
  selfName,
}) => {
  const todayIso = useMemo(() => getLocalDateIso(), []);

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

  const fanStopwatchHref = useMemo(() => {
    const teamParam = activeTeam.brand.slug || activeTeam.brand.joinCode || '';
    return teamParam ? `/fan?team=${encodeURIComponent(teamParam)}` : '/fan';
  }, [activeTeam.brand.slug, activeTeam.brand.joinCode]);

  const recentAnnouncements = useMemo(
    () => (activeTeam.announcements || []).slice(0, 3),
    [activeTeam.announcements]
  );

  const greetingName = (myMembership?.invitedName || selfName || 'Family').split(' ')[0];

  return (
    <div
      data-testid="parent-family-workspace"
      className="space-y-4 max-w-[1280px] mx-auto w-full mr-broadsheet-canvas"
    >
      {/* Clean Parent & Guardian Header */}
      <section className="rounded-2xl liquid-glass mr-masthead p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded-md ap-status-info font-mono text-2xs font-bold uppercase">
              {activeTeam.brand.shortName || activeTeam.brand.name}
            </span>
            <span className="px-2 py-0.5 rounded-md ap-card-inset font-mono text-2xs font-semibold text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1">
              <Users className="w-3 h-3 ap-text-brand" />
              <span>Parent &amp; Family View</span>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ap-ink dark:text-ap-chalk tracking-tight">
            Hi {greetingName} — {activeTeam.brand.shortName || activeTeam.brand.name} Family Hub
          </h1>
          <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
            Track upcoming meets, confirm bus &amp; pickup RSVPs, view linked athlete heat sheets, and time races live from the stands.
          </p>
          {linkedChildren.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-2xs font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
                Linked:
              </span>
              {linkedChildren.map((child) => (
                <span
                  key={child.membershipId}
                  data-testid={`parent-linked-child-${child.membershipId}`}
                  className="px-2 py-0.5 rounded-full ap-status-prime font-mono text-2xs font-bold"
                >
                  {child.invitedName}
                  {child.squadGroup ? ` · ${child.squadGroup}` : ''}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={fanStopwatchHref}
            data-testid="parent-workspace-fan-stopwatch-link"
            className="ap-btn-primary min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Timer className="w-3.5 h-3.5 shrink-0" />
            <span>Open Live Fan Stopwatch →</span>
          </a>
          <button
            type="button"
            data-testid="parent-workspace-calendar-btn"
            onClick={() => setActiveTab('calendar')}
            className="ap-btn-secondary min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5 ap-text-brand shrink-0" />
            <span>Team Calendar</span>
          </button>
        </div>
      </section>

      <div className={recentAnnouncements.length > 0 ? 'lg:grid lg:grid-cols-12 lg:gap-5 items-start space-y-4 lg:space-y-0' : 'space-y-4'}>
        {recentAnnouncements.length > 0 && (
          <section
            data-testid="parent-family-announcements"
            className="lg:col-span-4 rounded-2xl liquid-glass mr-section-rule border border-amber-500/35 p-4 space-y-2"
          >
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider font-mono text-ap-ink dark:text-ap-chalk">
              <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Team Alerts &amp; Meet Logistics</span>
            </div>
            <div className="space-y-2">
              {recentAnnouncements.map((ann) => (
                <div
                  key={ann.id}
                  className="rounded-xl ap-card-inset px-3 py-2 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-2xs">
                    <span className="font-bold ap-text-brand truncate">{ann.title}</span>
                    <span className="text-ap-muted dark:text-ap-muted-dark shrink-0">
                      {ann.createdAt.slice(0, 10)}
                    </span>
                  </div>
                  <p className="text-ap-ink dark:text-ap-chalk leading-snug">{ann.body}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className={recentAnnouncements.length > 0 ? 'lg:col-span-8 space-y-4 min-w-0' : 'space-y-4'}>
          {/* Helpful notice when parent account is not yet linked to a student-athlete */}
          {linkedChildren.length === 0 && !isSampleDemoMode && (
            <section
              data-testid="parent-unlinked-athlete-notice"
              className="rounded-2xl liquid-glass px-4 py-3 flex items-start gap-2.5 text-xs border border-ap-frame/20 dark:border-white/15"
            >
              <ShieldCheck className="w-4 h-4 ap-text-brand shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold text-ap-ink dark:text-ap-chalk">
                  No student-athlete linked to this parent account yet
                </div>
                <p className="text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                  You can view the public team meet schedule, bus times, and coaching staff directory below. Ask your coach or student-athlete to add your email under <strong>Parents / Guardians</strong> to unlock personalized heat sheets, bus RSVPs, and timed splits.
                </p>
              </div>
            </section>
          )}

          {/* FamilyMeetHubCard Front-and-Center */}
          <Suspense
            fallback={
              <div className="h-44 rounded-2xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
                Loading Family Meet Hub…
              </div>
            }
          >
            <FamilyMeetHubCard
              activeTeam={activeTeam}
              todayIso={todayIso}
              isSampleDemoMode={isSampleDemoMode}
            />
          </Suspense>
        </div>
      </div>
    </div>
  );
};

export default ParentFamilyWorkspace;
