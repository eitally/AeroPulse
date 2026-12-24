import React, { Suspense, useMemo, useState } from 'react';
import type {
  ActiveTab,
  TeamMembershipRecord,
  TeamMessageChannelScope,
  TeamSummaryWithRole,
} from '../../types';
import { getLocalDateIso } from '../../physiology/trainingProductivityEngine';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { navigateSpaPath } from '../../utils/nativeMobileBridge';
import { requestAdditionalParentChildLinkApi } from '../../utils/teamLifecycleApi';
import {
  AlertTriangle,
  MessageSquare,
  Plus,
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
  myTeams?: TeamSummaryWithRole[];
  isSampleDemoMode?: boolean;
  selfName: string;
  onTeamsUpdated?: (teams: TeamSummaryWithRole[], activeTeamId?: string | null) => void;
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
  myTeams,
  isSampleDemoMode = false,
  selfName,
  onTeamsUpdated,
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
  const [showAddChildForm, setShowAddChildForm] = useState(false);
  const [addChildInput, setAddChildInput] = useState('');
  const [isSubmittingChildLink, setIsSubmittingChildLink] = useState(false);
  const [addChildFeedback, setAddChildFeedback] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [localDemoPendingSiblings, setLocalDemoPendingSiblings] = useState<string[]>([]);

  const pendingChildList = useMemo(() => {
    const raw: string[] = [];
    if (Array.isArray(myMembership?.pendingChildNames)) {
      raw.push(...myMembership.pendingChildNames);
    } else if (myMembership?.pendingChildName) {
      raw.push(myMembership.pendingChildName);
    }
    raw.push(...localDemoPendingSiblings);
    const seen = new Set<string>();
    return raw
      .map((s) => s.trim())
      .filter((s) => {
        if (!s) return false;
        const k = s.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
  }, [myMembership?.pendingChildNames, myMembership?.pendingChildName, localDemoPendingSiblings]);

  const handleRequestAdditionalChild = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = addChildInput.trim();
    if (cleanName.length < 2) {
      setAddChildFeedback({ kind: 'err', text: 'Enter your student-athlete’s full name.' });
      return;
    }
    setIsSubmittingChildLink(true);
    setAddChildFeedback(null);
    try {
      if (isSampleDemoMode || activeTeam.brand.teamId.startsWith('demo_')) {
        setLocalDemoPendingSiblings((prev) => [...prev, cleanName]);
        setAddChildInput('');
        setShowAddChildForm(false);
        setAddChildFeedback({
          kind: 'ok',
          text: `Requested coach approval to link ${cleanName}.`,
        });
      } else {
        const res = await requestAdditionalParentChildLinkApi(
          activeTeam.brand.teamId,
          cleanName
        );
        if (res.teams && res.teams.length > 0 && onTeamsUpdated) {
          onTeamsUpdated(res.teams, res.team?.brand.teamId || activeTeam.brand.teamId);
        } else if (res.team && onTeamsUpdated) {
          const baseTeams = myTeams && myTeams.length > 0 ? myTeams : [activeTeam];
          onTeamsUpdated(
            baseTeams.map((t) => (t.brand.teamId === res.team!.brand.teamId ? res.team! : t)),
            res.team.brand.teamId
          );
        }
        setAddChildInput('');
        setShowAddChildForm(false);
        setAddChildFeedback({
          kind: 'ok',
          text: `Sent link request for ${cleanName} to the coaching staff.`,
        });
      }
    } catch (err) {
      setAddChildFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to send link request.',
      });
    } finally {
      setIsSubmittingChildLink(false);
    }
  };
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
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <span
                data-testid={`parent-linked-child-${linkedChildren[0].membershipId}`}
                className="px-2.5 py-0.5 rounded-full ap-status-prime font-mono text-2xs font-bold"
              >
                {linkedChildren[0].invitedName}
                {linkedChildren[0].squadGroup ? ` · ${linkedChildren[0].squadGroup}` : ''}
              </span>
              <button
                type="button"
                data-testid="parent-link-another-child-btn"
                onClick={() => {
                  setShowAddChildForm((prev) => !prev);
                  setAddChildFeedback(null);
                }}
                className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark cursor-pointer"
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span>Add child</span>
              </button>
            </div>
          )}
          {linkedChildren.length > 1 && (
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <div className="mr-pill-group">
                {linkedChildren.map((child) => (
                  <button
                    key={child.membershipId}
                    type="button"
                    data-testid={`parent-linked-child-${child.membershipId}`}
                    aria-pressed={activeChild?.membershipId === child.membershipId}
                    onClick={() => setSelectedChildId(child.membershipId)}
                    className="mr-pill-btn !min-h-[44px] sm:!min-h-[32px]"
                  >
                    {child.invitedName}
                  </button>
                ))}
              </div>
              <button
                type="button"
                data-testid="parent-link-another-child-btn"
                onClick={() => {
                  setShowAddChildForm((prev) => !prev);
                  setAddChildFeedback(null);
                }}
                className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark cursor-pointer"
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span>Add child</span>
              </button>
            </div>
          )}
          {linkedChildren.length === 0 && (
            <button
              type="button"
              data-testid="parent-link-another-child-btn"
              onClick={() => {
                setShowAddChildForm((prev) => !prev);
                setAddChildFeedback(null);
              }}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-[28px] !px-2 text-xs font-medium text-ap-muted dark:text-ap-muted-dark cursor-pointer"
            >
              <Plus className="w-3 h-3 shrink-0" />
              <span>Add child</span>
            </button>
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
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] px-4 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span>Message Coach</span>
            </button>
          )}
          <a
            href={fanStopwatchFromHubHref}
            data-testid="parent-workspace-fan-stopwatch-link"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                navigateSpaPath(fanStopwatchFromHubHref);
              }
            }}
            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] px-3.5 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Timer className="w-3.5 h-3.5 ap-text-brand shrink-0" />
            <span>Live Timer</span>
          </a>
        </div>
      </div>

      {/* Inline Sibling Link Request Drawer */}
      {showAddChildForm && (
        <form
          data-testid="parent-link-child-form"
          onSubmit={(e) => void handleRequestAdditionalChild(e)}
          className="rounded-2xl mr-open-surface px-4 py-3 flex flex-wrap items-end gap-2.5"
        >
          <div className="flex-1 min-w-[200px]">
            <label
              htmlFor="parent-add-sibling-name"
              className="block text-2xs font-bold text-ap-ink dark:text-ap-chalk mb-1"
            >
              Add another student-athlete on {activeTeam.brand.name}
            </label>
            <input
              id="parent-add-sibling-name"
              data-testid="parent-link-child-input"
              type="text"
              value={addChildInput}
              onChange={(e) => setAddChildInput(e.target.value)}
              placeholder="e.g. Noah Chen"
              className="mr-input w-full min-h-[44px] sm:min-h-9 px-3 py-1.5 text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              data-testid="parent-link-child-submit"
              disabled={isSubmittingChildLink}
              className="ap-btn-primary !min-h-[44px] sm:!min-h-9 px-4 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isSubmittingChildLink ? 'Sending…' : 'Request Link'}
            </button>
            <button
              type="button"
              onClick={() => setShowAddChildForm(false)}
              className="mr-action-quiet !min-h-[44px] sm:!min-h-9 text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {addChildFeedback && (
        <div
          role={addChildFeedback.kind === 'err' ? 'alert' : 'status'}
          data-testid="parent-link-child-feedback"
          className={`rounded-full px-4 py-2 text-xs font-semibold ${
            addChildFeedback.kind === 'err' ? 'ap-status-strained' : 'ap-status-prime'
          }`}
        >
          {addChildFeedback.text}
        </div>
      )}

      {/* Clean 2-Column Editorial Layout: Left = Races/Meets & Bus RSVP; Right = Season/Personal Bests + Team Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 space-y-3.5 min-w-0">
          {linkedChildren.length === 0 && !isSampleDemoMode && (
            <section
              data-testid="parent-unlinked-athlete-notice"
              className="mr-open-surface px-5 py-4 flex items-start gap-2.5 text-xs"
            >
              <ShieldCheck className="w-4 h-4 ap-text-brand shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold text-ap-ink dark:text-ap-chalk">
                  {pendingChildList.length > 0
                    ? `Waiting on coach approval to link ${pendingChildList.join(', ')}`
                    : 'Waiting on coach approval to link your student'}
                </div>
                <p className="text-ap-muted dark:text-ap-muted-dark leading-relaxed">
                  Once your coach approves the link (or your student adds your email in their Profile), you&apos;ll see {isXcOnlyTeam ? 'race assignments, Personal Bests,' : 'heat sheets, Personal Bests,'} bus RSVPs, and team alerts here.
                </p>
              </div>
            </section>
          )}

          {linkedChildren.length > 0 && pendingChildList.length > 0 && (
            <section
              data-testid="parent-pending-siblings-notice"
              className="mr-open-surface px-5 py-3 flex items-center gap-2.5 text-xs"
            >
              <ShieldCheck className="w-4 h-4 ap-text-brand shrink-0" />
              <span className="text-ap-ink dark:text-ap-chalk">
                <strong>Sibling link pending coach approval:</strong> {pendingChildList.join(', ')}
              </span>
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
              onSelectChildId={setSelectedChildId}
              hideUnlinkedNotice={true}
              hideStopwatchButton={true}
              hideHeader={true}
              hideLatestSplits={true}
            />
          </Suspense>
        </div>

        <div className="lg:col-span-5 space-y-3.5 min-w-0">
          {/* Season Bests & Personal Bests */}
          {activeChild && (
            <section
              data-testid="parent-sb-pb-card"
              className="mr-open-surface p-5 space-y-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="w-4 h-4 ap-text-brand shrink-0" />
                <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk truncate">
                  {linkedChildren.length > 1 ? `${activeChild.invitedName} · ` : ''}Season &amp; Personal Bests
                </h2>
              </div>

              {sbPbRows.length === 0 ? (
                <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                  Season Bests and Personal Bests (PRs) will appear here after the first timed race.
                </p>
              ) : (
                <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  <div className="grid grid-cols-12 pb-1.5 text-[11px] font-medium text-ap-muted dark:text-ap-muted-dark">
                    <span className="col-span-6">Event</span>
                    <span className="col-span-3 text-right">Season Best</span>
                    <span className="col-span-3 text-right">Personal Best</span>
                  </div>
                  {sbPbRows.map((row) => (
                    <div
                      key={row.eventLabel}
                      className="py-2.5 grid grid-cols-12 items-center gap-2 text-xs"
                    >
                      <div className="col-span-6 min-w-0">
                        <div className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                          {row.eventLabel}
                        </div>
                        {row.meetDate && (
                          <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                            {formatFriendlyDate(row.meetDate)}
                          </div>
                        )}
                      </div>
                      <span className="col-span-3 text-right font-mono tabular-nums font-semibold text-ap-ink dark:text-ap-chalk">
                        {row.sbDisplay}
                      </span>
                      <span className="col-span-3 text-right font-mono tabular-nums font-bold ap-text-brand">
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
              className="mr-open-surface p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 ap-text-brand shrink-0" />
                <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                  Team Alerts &amp; Logistics
                </h2>
              </div>
              <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {recentAnnouncements.map((ann) => (
                  <div
                    key={ann.id}
                    className="py-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span
                        className="w-2 h-2 rounded-full bg-[#B83A24] shrink-0 mt-1.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                          {ann.title}
                        </div>
                        <p className="text-2xs text-ap-muted dark:text-ap-muted-dark leading-relaxed">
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
