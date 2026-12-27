import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Lock,
  Send,
  ShieldCheck,
  UserPlus,
} from '../icons/PhosphorIcons';
import {
  memberHasEmergencyIce,
  openEmergencyIceBinderPrintWindow,
} from '../../utils/emergencyIceBinderHelper';
import { TeamRosterMemberModal } from './TeamRosterMemberModal';
import { ActionTooltip } from '../ui/ActionTooltip';
import type {
  CoachComplexityTier,
  TeamAuditLogEntry,
  TeamSummaryWithRole,
} from '../../types';
import {
  COACH_EVENT_GROUP_OPTIONS,
} from '../../physiology/teamOnboardingEngine';
import {
  buildThreshSessionHeaders,
  fetchTeamAuditLogApi,
  graduateClassApi,
  requestParentConsentLinkApi,
  updateAssistantCoachEventGroupsApi,
  updateMemberContactsApi,
  updateMemberRoleApi,
  updateMemberStatusApi,
  updateTeamMemberPhotoReleaseApi,
} from '../../utils/teamLifecycleApi';

function sanitizeCsvCell(raw: unknown): string {
  const text = String(raw ?? '').replace(/[\r\n]+/g, ' ').trim();
  const guarded = /^[=+\-@\t]/.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  TEAM_CREATED: 'Team Created',
  TEAM_BRANDING_UPDATED: 'School Settings Updated',
  GUARDIAN_SAFETY_ALERT_SENT: 'Safety Alert Sent (Guardian CC)',
  PARENT_CHILD_LINK_APPROVED: 'Parent-Student Link Approved',
  PARENT_CHILD_LINK_REJECTED: 'Parent-Student Link Rejected',
  PARENT_CHILD_LINK_REQUESTED: 'Sibling Link Requested',
  PARENT_JOINED_VIA_CODE: 'Parent Joined via Team Code',
  PARENT_CONSENT_ACKNOWLEDGED: 'Parent Consent Verified',
  MEMBER_ROLE_UPDATED: 'Staff / Member Role Updated',
  MEMBER_STATUS_UPDATED: 'Roster Status Updated',
  MEMBER_REMOVED: 'Member Removed',
  ORG_ADMIN_TEAM_ACTION: 'AD / Org Admin Break-Glass Action',
  MESSAGE_FLAGGED: 'Message Flagged for Review',
  MESSAGE_BLOCKED_UNCCD: 'Minor Message Blocked (Missing Guardian CC)',
  CLASS_GRADUATED: 'Graduating Class Moved to Alumni',
  PHOTO_RELEASE_UPDATED: 'FERPA Photo Release Updated',
};

function formatAuditActionLabel(action: string): string {
  if (AUDIT_ACTION_LABELS[action]) return AUDIT_ACTION_LABELS[action];
  return action
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function summarizeAuditMetadata(meta?: Record<string, unknown>): string {
  if (!meta || Object.keys(meta).length === 0) return 'Recorded';
  const parts: string[] = [];
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined || v === null || v === '') continue;
    const rawLabel = k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').trim();
    const label = rawLabel.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bCc\b/g, 'CC');
    const formattedVal =
      typeof v === 'boolean'
        ? v
          ? 'Yes'
          : 'No'
        : typeof v === 'string' && /^[A-Z0-9_]+$/.test(v)
          ? v
              .replace(/_/g, ' ')
              .toLowerCase()
              .replace(/\b\w/g, (c) => c.toUpperCase())
          : String(v);
    parts.push(`${label}: ${formattedVal}`);
    if (parts.length >= 4) break;
  }
  return parts.length > 0 ? parts.join(' · ') : 'Recorded';
}

const ROSTER_PAGE_SIZE = 20;

export interface TeamRosterAndAuditSectionProps {
  activeTeam: TeamSummaryWithRole;
  myTeams: TeamSummaryWithRole[];
  activeJoinUrl: string;
  originUrl: string;
  resendConfigured: boolean;
  isSampleDemoMode: boolean;
  complexityTier?: CoachComplexityTier;
  isActiveTeamCoach: boolean;
  canManageGovernance: boolean;
  isDemoTeam: boolean;
  isSendingBulk: boolean;
  setIsSendingBulk: React.Dispatch<React.SetStateAction<boolean>>;
  copiedId: string | null;
  onCopyText: (key: string, value: string) => void;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onBannerMessage: (msg: { tone: 'success' | 'info' | 'error'; text: string } | null) => void;
  onHoverMember?: (membershipId: string) => void;
  onSelectMember?: (membershipId: string) => void;
  onManageSeasons?: () => void;
  activeMemberId?: string | null;
  showQuickImporter?: boolean;
  onToggleQuickImporter?: () => void;
}

export const TeamRosterAndAuditSection: React.FC<TeamRosterAndAuditSectionProps> = ({
  activeTeam,
  myTeams,
  activeJoinUrl,
  originUrl,
  resendConfigured,
  isSampleDemoMode,
  complexityTier,
  isActiveTeamCoach,
  canManageGovernance,
  isDemoTeam,
  isSendingBulk,
  setIsSendingBulk,
  copiedId,
  onCopyText,
  onTeamsUpdated,
  onBannerMessage,
  onHoverMember,
  onSelectMember,
  onManageSeasons,
  activeMemberId,
  showQuickImporter,
  onToggleQuickImporter,
}) => {
  const [busyRosterMemberId, setBusyRosterMemberId] = useState<string | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [isGraduatingClass, setIsGraduatingClass] = useState(false);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [auditEntries, setAuditEntries] = useState<TeamAuditLogEntry[]>([]);
  const [isLoadingAuditLog, setIsLoadingAuditLog] = useState(false);
  const [auditLogError, setAuditLogError] = useState<string | null>(null);
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<
    'ALL' | 'SAFEGUARDING' | 'ALERTS' | 'GOVERNANCE'
  >('ALL');
  const [auditSearchQuery, setAuditSearchQuery] = useState('');
  const [copyingParentLinkId, setCopyingParentLinkId] = useState<string | null>(null);
  const [rosterSearchQuery, setRosterSearchQuery] = useState('');
  const [rosterEventFilter, setRosterEventFilter] = useState<string>('ALL');
  const [rosterPodFilter, setRosterPodFilter] = useState<string>('ALL');
  const [rosterAwaitingParentOnly, setRosterAwaitingParentOnly] = useState(false);
  const [rosterMissingIceOnly, setRosterMissingIceOnly] = useState(false);
  const [rosterPhotoOptOutOnly, setRosterPhotoOptOutOnly] = useState(false);
  const [includeStaffRows, setIncludeStaffRows] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [showAllMembers, setShowAllMembers] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const athleteCount = useMemo(
    () =>
      activeTeam.memberships.filter(
        (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED'
      ).length,
    [activeTeam.memberships]
  );
  const staffRowCount = useMemo(
    () =>
      activeTeam.memberships.filter(
        (m) => m.role !== 'ATHLETE' && m.status !== 'REVOKED'
      ).length,
    [activeTeam.memberships]
  );

  const existingPods = useMemo(
    () =>
      Array.from(
        new Set(
          activeTeam.memberships
            .filter(
              (m) =>
                m.status !== 'REVOKED' &&
                m.squadGroup?.trim() &&
                (athleteCount === 0 || includeStaffRows || m.role === 'ATHLETE')
            )
            .map((m) => m.squadGroup.trim())
        )
      ).sort(),
    [activeTeam.memberships, athleteCount, includeStaffRows]
  );

  const handleQuickPodChange = async (
    m: TeamSummaryWithRole['memberships'][number],
    nextPod: string
  ) => {
    if (!nextPod) return;
    if (isDemoTeam) {
      applyUpdatedTeamSummary({
        ...activeTeam,
        memberships: activeTeam.memberships.map((mem) =>
          mem.membershipId === m.membershipId ? { ...mem, squadGroup: nextPod } : mem
        ),
      });
      onBannerMessage({
        tone: 'success',
        text: `Assigned ${m.invitedName} to ${nextPod}.`,
      });
      return;
    }
    setBusyRosterMemberId(m.membershipId);
    try {
      const res = await fetch(
        `/api/teams/${encodeURIComponent(activeTeam.brand.teamId)}/members/${encodeURIComponent(m.membershipId)}/event-group`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: buildThreshSessionHeaders(),
          body: JSON.stringify({ squadGroup: nextPod, origin: originUrl }),
        }
      );
      const payload = await res.json();
      if (res.ok && payload.team) {
        applyUpdatedTeamSummary(payload.team as TeamSummaryWithRole);
        onBannerMessage({
          tone: 'success',
          text: `Assigned ${m.invitedName} to ${nextPod}.`,
        });
      }
    } finally {
      setBusyRosterMemberId(null);
    }
  };

  useEffect(() => {
    setShowAuditLog(false);
    setAuditEntries([]);
    setAuditLogError(null);
    setCurrentPage(1);
    setShowAllMembers(false);
  }, [activeTeam.brand.teamId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    rosterSearchQuery,
    rosterEventFilter,
    rosterPodFilter,
    rosterAwaitingParentOnly,
    rosterMissingIceOnly,
    rosterPhotoOptOutOnly,
    includeStaffRows,
  ]);

  const applyUpdatedTeamSummary = (updatedTeam: TeamSummaryWithRole) => {
    onTeamsUpdated(
      myTeams.map((t) =>
        t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
      ),
      updatedTeam.brand.teamId
    );
  };

  const handleCopyParentConsentLink = async (membershipId: string) => {
    if (!activeTeam) return;
    if (isDemoTeam) {
      onCopyText(
        `parent-${membershipId}`,
        `${originUrl}/api/teams/parent-consent?token=demo-${membershipId}`
      );
      onBannerMessage({ tone: 'info', text: 'Copied 1-click Parent Consent link.' });
      return;
    }
    setCopyingParentLinkId(membershipId);
    try {
      const data = await requestParentConsentLinkApi({
        teamId: activeTeam.brand.teamId,
        membershipId,
        originUrl,
      });
      if (data.consentUrl) {
        onCopyText(`parent-${membershipId}`, data.consentUrl);
      }
      if (data.team) {
        applyUpdatedTeamSummary(data.team);
      }
      onBannerMessage({
        tone: 'success',
        text:
          data.emailStatus === 'SENT_RESEND'
            ? 'Copied Parent Consent link & emailed guardian.'
            : 'Copied 1-click Parent Consent link — paste via text or email.',
      });
    } catch (err) {
      onBannerMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed generating parent consent link.',
      });
    } finally {
      setCopyingParentLinkId(null);
    }
  };

  const handleGraduateClass = async (graduationYear: number) => {
    if (!activeTeam) return;
    setIsGraduatingClass(true);
    onBannerMessage(null);
    try {
      const data = await graduateClassApi(activeTeam.brand.teamId, graduationYear, originUrl);
      if (data.team) applyUpdatedTeamSummary(data.team);
      onBannerMessage({
        tone: 'success',
        text: `Graduated Class of ${graduationYear} (${data.graduatedCount || 0} moved to Alumni).`,
      });
    } catch (err) {
      onBannerMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not graduate class.',
      });
    } finally {
      setIsGraduatingClass(false);
    }
  };

  const handleResendPending = async (membershipId = 'ALL_PENDING') => {
    if (!activeTeam) return;
    setIsSendingBulk(true);
    try {
      const resp = await fetch(
        `/api/teams/${encodeURIComponent(activeTeam.brand.teamId)}/invites/resend`,
        {
          method: 'POST',
          credentials: 'include',
          headers: buildThreshSessionHeaders(),
          body: JSON.stringify({ origin: originUrl, membershipId }),
        }
      );
      const data = await resp.json();
      if (resp.ok && data.team) {
        const updatedTeam = data.team as TeamSummaryWithRole;
        onTeamsUpdated(
          myTeams.map((t) =>
            t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t
          ),
          updatedTeam.brand.teamId
        );
        onBannerMessage({
          tone: 'info',
          text:
            data.emailedCount > 0
              ? `Sent ${data.emailedCount} invite reminder email(s).`
              : 'Refreshed magic invite links — share via Copy Link, Email, or Text.',
        });
      }
    } finally {
      setIsSendingBulk(false);
    }
  };

  const handleToggleAuditLog = async () => {
    if (!activeTeam) return;
    if (showAuditLog) {
      setShowAuditLog(false);
      return;
    }
    setShowAuditLog(true);
    setAuditLogError(null);
    if (isDemoTeam) {
      setAuditEntries([
        {
          eventId: 'demo-audit-1',
          createdAt: activeTeam.brand.createdAt,
          teamId: activeTeam.brand.teamId,
          actorSid: activeTeam.myMembershipId,
          action: 'TEAM_CREATED',
          metadata: { orgType: activeTeam.brand.orgType, safeSportShield: true },
        },
        {
          eventId: 'demo-audit-2',
          createdAt: new Date().toISOString(),
          teamId: activeTeam.brand.teamId,
          actorSid: activeTeam.myMembershipId,
          action: 'GUARDIAN_SAFETY_ALERT_SENT',
          targetId: 'demo-mem-ath-02',
          metadata: { category: 'PAIN_FLAG', painLocation: 'SHIN', ccGuardian: true },
        },
      ]);
      return;
    }
    setIsLoadingAuditLog(true);
    try {
      const res = await fetchTeamAuditLogApi(activeTeam.brand.teamId, 100);
      setAuditEntries(res.entries || []);
    } catch (err) {
      setAuditLogError(err instanceof Error ? err.message : 'Could not load audit log.');
    } finally {
      setIsLoadingAuditLog(false);
    }
  };

  const awaitingParentCount = activeTeam.memberships.filter(
    (m) =>
      m.role === 'ATHLETE' &&
      m.isMinorU18 &&
      m.parentConsentStatus !== 'ACKNOWLEDGED' &&
      m.status !== 'REVOKED'
  ).length;
  const missingIceCount = activeTeam.memberships.filter(
    (m) =>
      m.role === 'ATHLETE' &&
      m.status !== 'REVOKED' &&
      m.status !== 'ALUMNI' &&
      !memberHasEmergencyIce(m)
  ).length;
  const photoOptOutCount = activeTeam.memberships.filter(
    (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && Boolean(m.photoReleaseOptOut)
  ).length;

  const memberNameLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of activeTeam.memberships) {
      const roleSuffix = m.role === 'ATHLETE' ? '' : ` (${m.role.replace(/_/g, ' ')})`;
      map.set(m.membershipId, `${m.invitedName}${roleSuffix}`);
      if (m.userSid) {
        map.set(m.userSid, `${m.invitedName}${roleSuffix}`);
      }
    }
    return map;
  }, [activeTeam.memberships]);

  const filteredAuditEntries = useMemo(() => {
    const q = auditSearchQuery.trim().toLowerCase();
    return auditEntries.filter((ev) => {
      const actionUpper = ev.action.toUpperCase();
      if (auditCategoryFilter === 'SAFEGUARDING') {
        if (!/(PARENT|CONSENT|PHOTO|SAFE|MINOR|GUARDIAN|COPPA|FERPA)/.test(actionUpper)) {
          return false;
        }
      } else if (auditCategoryFilter === 'ALERTS') {
        if (!/(ALERT|FLAG|BLOCK|INJURY|MSG|MESSAGE)/.test(actionUpper)) {
          return false;
        }
      } else if (auditCategoryFilter === 'GOVERNANCE') {
        if (!/(ROLE|STATUS|TEAM|ADMIN|GRADUAT|REMOV|BRAND)/.test(actionUpper)) {
          return false;
        }
      }
      if (q) {
        const actorName = memberNameLookup.get(ev.actorSid) || ev.actorSid || '';
        const targetName = ev.targetId ? memberNameLookup.get(ev.targetId) || ev.targetId : '';
        const hay = `${formatAuditActionLabel(ev.action)} ${ev.action} ${actorName} ${targetName} ${summarizeAuditMetadata(ev.metadata)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditEntries, auditCategoryFilter, auditSearchQuery, memberNameLookup]);

  const handleExportAuditLogCsv = () => {
    const header = ['TimestampUTC', 'Action', 'ActionCode', 'Actor', 'Target', 'Details'].join(',');
    const rows = filteredAuditEntries.map((ev) =>
      [
        sanitizeCsvCell(ev.createdAt),
        sanitizeCsvCell(formatAuditActionLabel(ev.action)),
        sanitizeCsvCell(ev.action),
        sanitizeCsvCell(memberNameLookup.get(ev.actorSid) || ev.actorSid || 'System'),
        sanitizeCsvCell(
          ev.targetId ? memberNameLookup.get(ev.targetId) || ev.targetId : ''
        ),
        sanitizeCsvCell(summarizeAuditMetadata(ev.metadata)),
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTeam.brand.slug || 'team'}-audit-log.csv`;
    document.body?.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore revoke failures
      }
    }, 1000);
  };

  const cleanSearch = rosterSearchQuery.trim().toLowerCase();
  const baseMemberPool =
    athleteCount > 0 && !includeStaffRows
      ? activeTeam.memberships.filter((m) => m.role === 'ATHLETE')
      : activeTeam.memberships;

  const filteredMemberships = baseMemberPool.filter((m) => {
    if (
      rosterAwaitingParentOnly &&
      !(
        m.role === 'ATHLETE' &&
        m.isMinorU18 &&
        m.parentConsentStatus !== 'ACKNOWLEDGED' &&
        m.status !== 'REVOKED'
      )
    ) {
      return false;
    }
    if (
      rosterMissingIceOnly &&
      !(
        m.role === 'ATHLETE' &&
        m.status !== 'REVOKED' &&
        m.status !== 'ALUMNI' &&
        !memberHasEmergencyIce(m)
      )
    ) {
      return false;
    }
    if (
      rosterPhotoOptOutOnly &&
      !(m.role === 'ATHLETE' && m.status !== 'REVOKED' && Boolean(m.photoReleaseOptOut))
    ) {
      return false;
    }
    if (rosterEventFilter !== 'ALL' && m.eventGroup !== rosterEventFilter) {
      return false;
    }
    if (rosterPodFilter !== 'ALL' && m.squadGroup !== rosterPodFilter) {
      return false;
    }
    if (cleanSearch) {
      const hay = `${m.invitedName} ${m.invitedEmail || ''} ${m.squadGroup}`.toLowerCase();
      if (!hay.includes(cleanSearch)) return false;
    }
    return true;
  });

  const totalFiltered = filteredMemberships.length;
  const activeAthleteRows = activeTeam.memberships.filter(
    (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );
  const allActiveAthletesMinor =
    activeAthleteRows.length > 0 && activeAthleteRows.every((m) => Boolean(m.isMinorU18));
  const totalPages = Math.max(1, Math.ceil(totalFiltered / ROSTER_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = showAllMembers ? 0 : (safePage - 1) * ROSTER_PAGE_SIZE;
  const pageEndIdx = showAllMembers
    ? totalFiltered
    : Math.min(totalFiltered, pageStartIdx + ROSTER_PAGE_SIZE);
  const visibleMemberships = showAllMembers
    ? filteredMemberships
    : filteredMemberships.slice(pageStartIdx, pageEndIdx);
  const entityNoun = athleteCount > 0 && !includeStaffRows ? 'athletes' : 'members';

  const gradYears = activeTeam.memberships
    .filter(
      (m) =>
        typeof m.graduationYear === 'number' &&
        m.status !== 'ALUMNI' &&
        m.status !== 'REVOKED'
    )
    .map((m) => m.graduationYear as number);
  const targetGradYear = gradYears.length > 0 ? Math.min(...gradYears) : null;

  const handleExportRosterCsv = () => {
    const header = [
      'Name',
      'Role',
      'SquadGroup',
      'EventGroup',
      'Status',
      'Email',
      'GradYear',
      'SeedMark',
      'ParentConsent',
      'Verdict',
      'CTL',
      'TSB',
    ].join(',');
    const rows = filteredMemberships.map((m) =>
      [
        sanitizeCsvCell(m.invitedName),
        sanitizeCsvCell(m.role),
        sanitizeCsvCell(m.squadGroup),
        sanitizeCsvCell(m.eventGroup || ''),
        sanitizeCsvCell(m.status),
        sanitizeCsvCell(m.invitedEmail || ''),
        sanitizeCsvCell(m.graduationYear ?? ''),
        sanitizeCsvCell(m.seedMarkOrFtp || ''),
        sanitizeCsvCell(m.isMinorU18 ? m.parentConsentStatus || 'PENDING' : 'NOT_REQUIRED'),
        sanitizeCsvCell(m.liveSnapshot?.verdictLabel || ''),
        sanitizeCsvCell(
          typeof m.liveSnapshot?.ctl === 'number' ? Math.round(m.liveSnapshot.ctl) : ''
        ),
        sanitizeCsvCell(
          typeof m.liveSnapshot?.tsb === 'number' ? Math.round(m.liveSnapshot.tsb) : ''
        ),
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTeam.brand.slug || 'team'}-roster.csv`;
    document.body?.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore revoke failures
      }
    }, 1000);
  };

  return (
    <div className="mr-open-surface overflow-hidden">
      <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: activeTeam.brand.primaryHex }}
          />
          <h4 className="text-sm font-bold text-ap-ink dark:text-ap-chalk truncate">
            {activeTeam.brand.name}{' '}
            <span className="font-mono tabular-nums text-xs text-ap-muted dark:text-ap-muted-dark font-semibold">
              ({filteredMemberships.length}
              {filteredMemberships.length !== baseMemberPool.length
                ? ` / ${baseMemberPool.length}`
                : ''})
            </span>
          </h4>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--mr-wb-inset)] font-mono text-2xs font-semibold tabular-nums text-ap-muted dark:text-ap-muted-dark">
            Code {activeTeam.brand.joinCode}
          </span>
          {allActiveAthletesMinor && (
            <span
              data-testid="roster-all-u18-note"
              className="text-2xs font-medium text-[#1E4D36] dark:text-[#86EFAC]"
              title="Safe-Sport Weight Shield Active for every athlete on this roster"
            >
              All athletes U18 · SafeSport weight shield active
            </span>
          )}
          {awaitingParentCount > 0 && (
            <button
              type="button"
              data-testid="roster-awaiting-parent-pill"
              onClick={() => setRosterAwaitingParentOnly((prev) => !prev)}
              className={`min-h-[44px] sm:min-h-[28px] px-2.5 py-0.5 rounded-full text-2xs font-mono font-bold cursor-pointer ${
                rosterAwaitingParentOnly ? 'ap-nav-volt-active' : 'ap-status-caution'
              }`}
            >
              {awaitingParentCount} awaiting parent
            </button>
          )}
          {isActiveTeamCoach && missingIceCount > 0 && (
            <button
              type="button"
              data-testid="roster-missing-ice-pill"
              onClick={() => setRosterMissingIceOnly((prev) => !prev)}
              className={`min-h-[44px] sm:min-h-[28px] px-2.5 py-0.5 rounded-full text-2xs font-mono font-bold cursor-pointer ${
                rosterMissingIceOnly ? 'ap-nav-volt-active' : 'ap-status-strained'
              }`}
            >
              {missingIceCount} missing ICE
            </button>
          )}
          {isActiveTeamCoach && photoOptOutCount > 0 && (
            <button
              type="button"
              data-testid="roster-photo-optout-pill"
              onClick={() => setRosterPhotoOptOutOnly((prev) => !prev)}
              className={`min-h-[44px] sm:min-h-[28px] px-2.5 py-0.5 rounded-full text-2xs font-mono font-bold cursor-pointer ${
                rosterPhotoOptOutOnly ? 'ap-nav-volt-active' : 'ap-status-info'
              }`}
            >
              {photoOptOutCount} photo opt-out
            </button>
          )}
        </div>

        <div className="relative flex items-center gap-2">
          {onToggleQuickImporter && (
            <button
              type="button"
              data-testid="roster-quick-import-toggle"
              aria-expanded={Boolean(showQuickImporter)}
              onClick={onToggleQuickImporter}
              className="ap-btn-primary rounded-full min-h-[44px] sm:!min-h-[34px] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{showQuickImporter ? 'Hide Add / Import' : '+ Add / Import'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="roster-more-menu-btn"
            aria-expanded={moreMenuOpen}
            aria-haspopup="menu"
            onClick={() => setMoreMenuOpen((prev) => !prev)}
            className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>More</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {moreMenuOpen && (
            <div
              role="menu"
              data-testid="roster-more-menu"
              className="absolute right-0 top-full mt-1.5 z-30 min-w-[228px] rounded-2xl border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] shadow-xl p-1.5 space-y-0.5"
            >
              {isActiveTeamCoach && athleteCount > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="roster-print-ice-binder-btn"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    const opened = openEmergencyIceBinderPrintWindow(activeTeam);
                    if (!opened) {
                      onBannerMessage({
                        tone: 'error',
                        text: 'Allow pop-ups to print the Emergency ICE Binder.',
                      });
                    }
                  }}
                  className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-left text-xs font-medium text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                  <span>Print ICE Binder</span>
                </button>
              )}
              {isActiveTeamCoach && filteredMemberships.length > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="roster-export-csv-btn"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    handleExportRosterCsv();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-left text-xs font-medium text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                  <span>Export Roster CSV</span>
                </button>
              )}
              {canManageGovernance && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="team-audit-log-btn"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleToggleAuditLog();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-left text-xs font-medium text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                  <span>{showAuditLog ? 'Hide Audit Log' : 'Compliance & Audit Log'}</span>
                </button>
              )}
              {activeTeam.myRole === 'HEAD_COACH' && targetGradYear !== null && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="team-graduate-class-btn"
                  disabled={isGraduatingClass}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    void handleGraduateClass(targetGradYear);
                  }}
                  className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-left text-xs font-medium text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>
                    {isGraduatingClass
                      ? 'Graduating…'
                      : `Graduate Class of ${targetGradYear}`}
                  </span>
                </button>
              )}
              {onManageSeasons && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="roster-manage-seasons-link"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onManageSeasons();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-left text-xs font-medium text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>Manage Seasons &amp; History →</span>
                </button>
              )}
              {athleteCount > 0 && staffRowCount > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid="roster-include-staff-toggle"
                  aria-pressed={includeStaffRows}
                  onClick={() => {
                    setIncludeStaffRows((prev) => !prev);
                    setMoreMenuOpen(false);
                  }}
                  className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-left text-xs font-medium text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] inline-flex items-center gap-2 cursor-pointer"
                >
                  <span>
                    {includeStaffRows ? 'Hide Staff Rows' : `Show Staff (${staffRowCount})`}
                  </span>
                </button>
              )}
              {isActiveTeamCoach &&
                activeTeam.memberships.some(
                  (m) => m.status === 'INVITED' || m.status === 'OPENED'
                ) && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isSendingBulk}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      handleResendPending('ALL_PENDING');
                    }}
                    className="w-full min-h-[44px] sm:min-h-[34px] px-3 rounded-xl text-left text-xs font-medium text-ap-ink dark:text-ap-chalk hover:bg-[var(--mr-wb-inset)] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 ap-text-brand shrink-0" />
                    <span>Nudge All Pending</span>
                  </button>
                )}
            </div>
          )}
        </div>
    </div>

    {showAuditLog && canManageGovernance && (
      <div
        data-testid="team-audit-log-panel"
        className="px-4 sm:px-5 py-3.5 border-b border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)]/60 space-y-2.5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-ap-ink dark:text-ap-chalk flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 ap-text-brand" />
            <span>Governance &amp; Compliance Audit Log</span>
            <span className="text-2xs font-mono font-normal text-ap-muted dark:text-ap-muted-dark">
              ({filteredAuditEntries.length} of {auditEntries.length})
            </span>
          </span>
          {filteredAuditEntries.length > 0 && (
            <button
              type="button"
              data-testid="audit-log-export-csv-btn"
              onClick={handleExportAuditLogCsv}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-2xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 ap-text-brand" />
              <span>Export Audit CSV</span>
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            data-testid="audit-log-filter-input"
            aria-label="Filter audit log"
            value={auditSearchQuery}
            onChange={(e) => setAuditSearchQuery(e.target.value)}
            placeholder="Search actor, student, or action..."
            className="flex-1 min-w-[180px] min-h-[44px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs text-ap-ink dark:text-ap-chalk"
          />
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'SAFEGUARDING', label: 'Safeguarding & Links' },
              { id: 'ALERTS', label: 'Flagged & Alerts' },
              { id: 'GOVERNANCE', label: 'Governance & Roles' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              data-testid={`audit-filter-${cat.id.toLowerCase()}`}
              onClick={() => setAuditCategoryFilter(cat.id)}
              className={`min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-0 px-3 rounded-full text-2xs font-semibold cursor-pointer ${
                auditCategoryFilter === cat.id
                  ? 'ap-btn-primary'
                  : 'ap-btn-secondary'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
        {isLoadingAuditLog && (
          <p className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">Loading audit trail…</p>
        )}
        {auditLogError && (
          <p role="alert" className="text-2xs font-mono text-red-600 dark:text-red-400">
            {auditLogError}
          </p>
        )}
        {!isLoadingAuditLog && !auditLogError && filteredAuditEntries.length === 0 && (
          <p className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
            {auditEntries.length === 0
              ? 'No governance events recorded for this team yet.'
              : 'No audit entries matched your current filter.'}
          </p>
        )}
        {filteredAuditEntries.length > 0 && (
          <div className="max-h-60 overflow-y-auto rounded-xl border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)]">
            <table className="w-full text-left text-2xs border-collapse">
              <thead className="bg-[var(--mr-wb-inset)] font-mono uppercase text-ap-muted dark:text-ap-muted-dark sticky top-0">
                <tr>
                  <th className="py-1.5 px-2.5">Event</th>
                  <th className="py-1.5 px-2.5">Actor</th>
                  <th className="py-1.5 px-2.5">Subject &amp; Details</th>
                  <th className="py-1.5 px-2.5 text-right">Time (UTC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--mr-wb-hairline)]">
                {filteredAuditEntries.map((ev) => {
                  const actorLabel = memberNameLookup.get(ev.actorSid) || ev.actorSid || 'System';
                  const targetLabel = ev.targetId
                    ? memberNameLookup.get(ev.targetId) || ev.targetId
                    : '';
                  return (
                    <tr key={ev.eventId} className="hover:bg-[var(--mr-wb-inset)]/40">
                      <td className="py-1.5 px-2.5 whitespace-nowrap">
                        <div className="font-semibold text-ap-ink dark:text-ap-chalk">
                          {formatAuditActionLabel(ev.action)}
                        </div>
                        <div className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                          {ev.action}
                        </div>
                      </td>
                      <td className="py-1.5 px-2.5 text-ap-ink dark:text-ap-chalk whitespace-nowrap">
                        {actorLabel}
                      </td>
                      <td className="py-1.5 px-2.5 text-ap-muted dark:text-ap-muted-dark">
                        {targetLabel ? <strong className="mr-1.5">{targetLabel}</strong> : null}
                        <span>{summarizeAuditMetadata(ev.metadata)}</span>
                      </td>
                      <td className="py-1.5 px-2.5 font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark text-right whitespace-nowrap">
                        {ev.createdAt.slice(0, 19).replace('T', ' ')}Z
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    )}

    <div className="px-4 sm:px-5 py-3 border-b border-[var(--mr-wb-hairline)] flex flex-wrap items-center gap-2 bg-[var(--mr-wb-inset)]/40">
      <input
        type="search"
        aria-label="Search roster"
        data-testid="roster-search-input"
        value={rosterSearchQuery}
        onChange={(e) => setRosterSearchQuery(e.target.value)}
        placeholder="Search name or email..."
        className="flex-1 min-w-[170px] min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
      />
      <select
        aria-label="Filter roster by event group"
        data-testid="roster-event-filter"
        value={rosterEventFilter}
        onChange={(e) => setRosterEventFilter(e.target.value)}
        className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
      >
        <option value="ALL">All Events</option>
        {COACH_EVENT_GROUP_OPTIONS.map((opt) => (
          <option key={opt.id} value={opt.id}>
            {opt.shortLabel}
          </option>
        ))}
      </select>
      <select
        aria-label="Filter roster by training pod"
        data-testid="roster-pod-filter"
        value={rosterPodFilter}
        onChange={(e) => setRosterPodFilter(e.target.value)}
        className="min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-mono text-ap-ink dark:text-ap-chalk"
      >
        <option value="ALL">All Squads</option>
        {existingPods.map((pod) => (
          <option key={pod} value={pod}>
            {pod}
          </option>
        ))}
      </select>
    </div>


    {isMobileViewport ? (
      <div className="divide-y divide-[var(--mr-wb-hairline)]">
          {visibleMemberships.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
              No matching {entityNoun}. Try clearing your search or event filter.
            </div>
          ) : (
            visibleMemberships.map((m) => {
              const joinLink = m.magicJoinUrl || activeJoinUrl;
              const isRowBusy = busyRosterMemberId === m.membershipId;
              const isActiveRow = Boolean(activeMemberId && activeMemberId === m.membershipId);
              const eventGroupLabel =
                COACH_EVENT_GROUP_OPTIONS.find((o) => o.id === m.eventGroup)?.shortLabel ||
                (m.role === 'ATHLETE' ? 'All Events' : m.role.replace(/_/g, ' '));
              const podChoices = Array.from(
                new Set([
                  ...(m.squadGroup ? [m.squadGroup] : []),
                  ...existingPods,
                  'Pod A — Varsity',
                  'Pod B — JV / Dev',
                ])
              );

              return (
                <div
                  key={m.membershipId}
                  onClick={() => {
                    if (m.role === 'ATHLETE') onSelectMember?.(m.membershipId);
                  }}
                  className={`p-3 space-y-2 transition-colors ${
                    isActiveRow
                      ? 'bg-[#B83A24]/8 dark:bg-[#D8FF2A]/8'
                      : 'bg-white dark:bg-ap-carbon/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingMemberId(m.membershipId);
                          }}
                          className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-0 py-1.5 sm:py-0.5 inline-flex items-center font-bold text-sm text-ap-ink dark:text-ap-chalk cursor-pointer text-left"
                        >
                          {m.invitedName}
                        </button>
                        {m.status !== 'ACTIVE' && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-2xs font-mono font-bold uppercase ${
                              m.status === 'OPENED' || m.status === 'ALUMNI'
                                ? 'ap-status-info'
                                : m.status === 'INJURED'
                                  ? 'ap-status-strained'
                                  : 'ap-status-caution'
                            }`}
                          >
                            {m.status === 'OPENED'
                              ? 'Opened'
                              : m.status === 'INJURED'
                                ? 'Injured'
                                : m.status === 'OFF_SEASON'
                                  ? 'Off-Season'
                                  : m.status === 'ALUMNI'
                                    ? 'Alumni'
                                    : 'Invited'}
                          </span>
                        )}
                        {m.isMinorU18 && !allActiveAthletesMinor && (
                          <span
                            className="px-2 py-0.5 rounded-full text-2xs font-mono ap-status-prime"
                            title="Safe-Sport Weight Shield Active"
                          >
                            U18
                          </span>
                        )}
                        {m.role === 'ATHLETE' && m.isMinorU18 && m.parentConsentStatus !== 'ACKNOWLEDGED' && (
                          <span className="px-2 py-0.5 rounded-full text-2xs font-mono ap-status-caution">
                            Awaiting Parent
                          </span>
                        )}
                        {m.photoReleaseOptOut && (
                          <span className="px-2 py-0.5 rounded-full text-2xs font-mono ap-status-caution">
                            No Photos
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        <span className="px-2 py-0.5 rounded-full ap-card-inset font-semibold text-ap-ink dark:text-ap-chalk">
                          {eventGroupLabel}
                        </span>
                        {m.liveSnapshot ? (
                          <span className="font-semibold text-ap-ink dark:text-ap-chalk tabular-nums">
                            {m.liveSnapshot.verdictLabel}
                            {complexityTier === 'PRO' ? ` · CTL ${Math.round(m.liveSnapshot.ctl)}` : ''}
                          </span>
                        ) : (
                          <span>
                            {m.seedMarkOrFtp ? `Seed: ${m.seedMarkOrFtp}` : 'Pending'}
                          </span>
                        )}
                      </div>
                      {(m.invitedEmail || m.parentGuardianEmail) && (
                        <div className="text-2xs text-ap-muted dark:text-ap-muted-dark mt-0.5 space-y-0.5 break-all">
                          {m.invitedEmail && <div>{m.invitedEmail}</div>}
                          {m.parentGuardianEmail && (
                            <div className="font-medium text-[#524E46] dark:text-[#D4CFC4]">
                              Parent CC: {m.parentGuardianEmail}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {isActiveTeamCoach && (
                    <div
                      className="flex flex-wrap items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {m.role === 'ATHLETE' ? (
                        <select
                          aria-label={`Training pod for ${m.invitedName}`}
                          data-testid={`roster-pod-select-${m.membershipId}`}
                          disabled={isRowBusy}
                          value={m.squadGroup || ''}
                          onChange={(e) => {
                            if (e.target.value === '__EDIT__') {
                              setEditingMemberId(m.membershipId);
                              return;
                            }
                            void handleQuickPodChange(m, e.target.value);
                          }}
                          className="min-h-[44px] md:min-h-[34px] flex-1 min-w-[140px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 py-1 text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
                        >
                          {podChoices.map((pod) => (
                            <option key={pod} value={pod}>
                              {pod}
                            </option>
                          ))}
                          <option value="__EDIT__">+ Custom Pod…</option>
                        </select>
                      ) : (
                        <span className="text-2xs text-ap-muted dark:text-ap-muted-dark font-medium flex-1">
                          {m.squadGroup}
                        </span>
                      )}

                      <button
                        type="button"
                        data-testid={`roster-edit-contacts-btn-${m.membershipId}`}
                        onClick={() => setEditingMemberId(m.membershipId)}
                        className="ap-btn-secondary rounded-full min-h-[44px] md:!min-h-[34px] px-3.5 py-1 text-xs font-bold cursor-pointer shrink-0"
                      >
                        Edit
                      </button>

                      {m.role === 'ATHLETE' && (
                        <button
                          type="button"
                          onClick={() => onCopyText(m.membershipId, joinLink)}
                          aria-label={`Copy magic join link for ${m.invitedName}`}
                          className="ap-btn-secondary rounded-full min-h-[44px] min-w-[44px] md:!min-h-[34px] md:min-w-0 px-3 py-1 text-xs font-mono inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedId === m.membershipId ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === m.membershipId ? 'Copied' : 'Link'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs border-collapse">
          <thead className="bg-[var(--mr-wb-inset)] text-2xs font-mono uppercase text-ap-muted dark:text-ap-muted-dark">
            <tr>
              <th className="py-2.5 px-4">Member</th>
              <th className="py-2.5 px-3">Event Group &amp; Squad</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">
                {complexityTier === 'PRO' ? 'Readiness / Seed' : 'Seed / Mark'}
              </th>
              <th className="py-2.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--mr-wb-hairline)]">
            {visibleMemberships.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 px-4 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
                  No matching {entityNoun}. Try clearing your search or event filter.
                </td>
              </tr>
            ) : (
              visibleMemberships.map((m) => {
                const joinLink = m.magicJoinUrl || activeJoinUrl;
                const isRowBusy = busyRosterMemberId === m.membershipId;
                const isActiveRow = Boolean(activeMemberId && activeMemberId === m.membershipId);
                const eventGroupLabel =
                  COACH_EVENT_GROUP_OPTIONS.find((o) => o.id === m.eventGroup)?.shortLabel ||
                  (m.role === "ATHLETE" ? "All Events" : m.role.replace(/_/g, " "));
                const podChoices = Array.from(
                  new Set([
                    ...(m.squadGroup ? [m.squadGroup] : []),
                    ...existingPods,
                    "Pod A — Varsity",
                    "Pod B — JV / Dev",
                  ])
                );

                return (
                  <tr
                    key={m.membershipId}
                    onMouseEnter={() => {
                      if (m.role === 'ATHLETE') onHoverMember?.(m.membershipId);
                    }}
                    onClick={() => {
                      if (m.role === 'ATHLETE') onSelectMember?.(m.membershipId);
                    }}
                    className={`transition-colors ${
                      isActiveRow
                        ? 'bg-[#B83A24]/8 dark:bg-[#D8FF2A]/8'
                        : 'hover:bg-[var(--mr-wb-inset)]/50'
                    }`}
                  >
                  <td className="py-2 px-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingMemberId(m.membershipId)}
                        className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-0 py-1.5 sm:py-0.5 inline-flex items-center font-bold text-ap-ink dark:text-ap-chalk cursor-pointer text-left"
                      >
                        {m.invitedName}
                      </button>
                      {m.isMinorU18 && !allActiveAthletesMinor && (
                        <span
                          className="px-2 py-0.5 rounded-full text-2xs font-mono ap-status-prime"
                          title="Safe-Sport Weight Shield Active"
                        >
                          U18
                        </span>
                      )}
                      {m.role === "ATHLETE" && m.isMinorU18 && m.parentConsentStatus !== "ACKNOWLEDGED" && (
                        <span className="px-2 py-0.5 rounded-full text-2xs font-mono ap-status-caution">
                          Awaiting Parent
                        </span>
                      )}
                      {m.photoReleaseOptOut && (
                        <span className="px-2 py-0.5 rounded-full text-2xs font-mono ap-status-caution">
                          No Photos
                        </span>
                      )}
                    </div>
                    {(m.invitedEmail || m.parentGuardianEmail) && (
                      <div className="text-2xs text-ap-muted dark:text-ap-muted-dark mt-0.5 space-y-0.5 leading-snug">
                        {m.invitedEmail && <div className="break-all">{m.invitedEmail}</div>}
                        {m.parentGuardianEmail && (
                          <div className="text-[#524E46] dark:text-[#D4CFC4] break-all">
                            Parent CC: {m.parentGuardianEmail}
                          </div>
                        )}
                      </div>
                    )}
                  </td>

                  <td className="py-2 px-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-full ap-card-inset font-mono text-2xs font-semibold text-ap-ink dark:text-ap-chalk">
                        {eventGroupLabel}
                      </span>
                      {isActiveTeamCoach && m.role === "ATHLETE" ? (
                        <ActionTooltip tip="Assign this athlete to a Training Pod for workout pacing & trackside splits.">
                          <select
                            aria-label={`Training pod for ${m.invitedName}`}
                            data-testid={`roster-pod-select-${m.membershipId}`}
                            disabled={isRowBusy}
                            value={m.squadGroup || ""}
                            onChange={(e) => {
                              if (e.target.value === "__EDIT__") {
                                setEditingMemberId(m.membershipId);
                                return;
                              }
                              void handleQuickPodChange(m, e.target.value);
                            }}
                            className="min-h-[44px] md:min-h-[34px] max-w-[160px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 py-0.5 text-2xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
                          >
                            {podChoices.map((pod) => (
                              <option key={pod} value={pod}>
                                {pod}
                              </option>
                            ))}
                            <option value="__EDIT__">+ Custom Pod…</option>
                          </select>
                        </ActionTooltip>
                      ) : (
                        <span className="text-2xs text-ap-muted dark:text-ap-muted-dark font-medium">
                          {m.squadGroup}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="py-2 px-3">
                    {m.status === "ACTIVE" ? (
                      <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        Active
                      </span>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-full text-2xs font-mono font-bold uppercase ${
                          m.status === "OPENED" || m.status === "ALUMNI"
                            ? "ap-status-info"
                            : m.status === "INJURED"
                              ? "ap-status-strained"
                              : "ap-status-caution"
                        }`}
                      >
                        {m.status === "OPENED"
                          ? "Opened"
                          : m.status === "INJURED"
                            ? "Injured"
                            : m.status === "OFF_SEASON"
                              ? "Off-Season"
                              : m.status === "ALUMNI"
                                ? "Alumni"
                                : "Invited"}
                      </span>
                    )}
                  </td>

                  <td className="py-2 px-3 font-mono text-2xs">
                    {complexityTier === "PRO" && m.liveSnapshot ? (
                      <span className="font-semibold text-ap-ink dark:text-ap-chalk tabular-nums">
                        {m.liveSnapshot.verdictLabel}
                        {` · CTL ${Math.round(m.liveSnapshot.ctl)}`}
                      </span>
                    ) : m.seedMarkOrFtp ? (
                      <span className="font-semibold text-ap-ink dark:text-ap-chalk tabular-nums">
                        {m.seedMarkOrFtp}
                      </span>
                    ) : (
                      <span className="text-ap-muted dark:text-ap-muted-dark">
                        {m.liveSnapshot?.verdictLabel || "No seed"}
                      </span>
                    )}
                  </td>

                  <td className="py-2 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                    {isActiveTeamCoach && (
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <ActionTooltip tip="Edit event group, training pod, status, photo permission, and parent/emergency contacts.">
                          <button
                            type="button"
                            data-testid={`roster-edit-contacts-btn-${m.membershipId}`}
                            aria-label={`Edit ${m.invitedName}`}
                            onClick={() => setEditingMemberId(m.membershipId)}
                            className="ap-btn-secondary rounded-full min-h-[44px] md:!min-h-[34px] px-3 py-1 text-2xs font-bold cursor-pointer"
                          >
                            Edit
                          </button>
                        </ActionTooltip>
                        {m.role === "ATHLETE" && (
                          <ActionTooltip tip="Copy this athlete's personalized Magic Join Link.">
                            <button
                              type="button"
                              aria-label={`Copy invite link for ${m.invitedName}`}
                              onClick={() => onCopyText(m.membershipId, joinLink)}
                              className="ap-btn-secondary rounded-full min-h-[44px] md:!min-h-[34px] px-2.5 py-1 text-2xs font-mono inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedId === m.membershipId ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span className="hidden sm:inline">
                                {copiedId === m.membershipId ? "Copied" : "Invite"}
                              </span>
                            </button>
                          </ActionTooltip>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      )}

      {totalFiltered > ROSTER_PAGE_SIZE && (
        <div
          data-testid="roster-pagination-bar"
          className="px-4 sm:px-5 py-3 border-t border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)]/40 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span className="font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
            Showing {pageStartIdx + 1}–{pageEndIdx} of {totalFiltered} {entityNoun}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {!showAllMembers && (
              <>
                <button
                  type="button"
                  data-testid="roster-page-prev"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="px-2 font-mono tabular-nums text-2xs font-bold text-ap-ink dark:text-ap-chalk">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  data-testid="roster-page-next"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              data-testid="roster-show-all-toggle"
              onClick={() => setShowAllMembers((prev) => !prev)}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[34px] px-3.5 py-1 text-xs font-semibold cursor-pointer"
            >
              {showAllMembers ? `Paginate (${ROSTER_PAGE_SIZE})` : `Show All ${totalFiltered}`}
            </button>
          </div>
        </div>
      )}

      {editingMemberId &&
        (() => {
          const target = activeTeam.memberships.find(
            (mem) => mem.membershipId === editingMemberId
          );
          if (!target) return null;
          const isSelfRow = target.membershipId === activeTeam.myMembershipId;
          const joinLink = target.magicJoinUrl || activeJoinUrl;
          return (
            <TeamRosterMemberModal
              member={target}
              activeTeam={activeTeam}
              existingPods={existingPods}
              canManageGovernance={canManageGovernance}
              isSelfRow={isSelfRow}
              isBusy={busyRosterMemberId === target.membershipId}
              joinLink={joinLink}
              copiedId={copiedId}
              copyingParentLinkId={copyingParentLinkId}
              onClose={() => setEditingMemberId(null)}
              onCopyText={onCopyText}
              onCopyParentConsentLink={(id) => void handleCopyParentConsentLink(id)}
              onSaveMember={async (payload) => {
                if (isDemoTeam) {
                  applyUpdatedTeamSummary({
                    ...activeTeam,
                    memberships: activeTeam.memberships.map((mem) =>
                      mem.membershipId === target.membershipId
                        ? {
                            ...mem,
                            eventGroup: payload.eventGroup ?? undefined,
                            ...(payload.eligibleEventCodes !== undefined
                              ? {
                                  eligibleEventCodes:
                                    payload.eligibleEventCodes.length > 0
                                      ? payload.eligibleEventCodes
                                      : undefined,
                                }
                              : {}),
                            squadGroup: payload.squadGroup || mem.squadGroup,
                            ...(payload.status ? { status: payload.status } : {}),
                            ...(payload.role ? { role: payload.role } : {}),
                            ...(payload.coachEventGroups
                              ? { coachEventGroups: payload.coachEventGroups }
                              : {}),
                            photoReleaseOptOut: payload.photoReleaseOptOut,
                            invitedPhone: payload.invitedPhone || undefined,
                            parentGuardianEmail: payload.parentGuardianEmail || undefined,
                            guardians:
                              payload.guardians.length > 0 ? payload.guardians : undefined,
                            emergencyContact: payload.emergencyContact || undefined,
                            ...(payload.coachPublicEmail !== undefined
                              ? { coachPublicEmail: payload.coachPublicEmail || undefined }
                              : {}),
                            canManageMeetLinks: payload.canManageMeetLinks,
                          }
                        : mem
                    ),
                  });
                  setEditingMemberId(null);
                  onBannerMessage({
                    tone: "success",
                    text: `Saved profile, pod & contacts for ${target.invitedName}.`,
                  });
                  return;
                }

                setBusyRosterMemberId(target.membershipId);
                try {
                  let latestTeam: TeamSummaryWithRole | null = null;
                  const egRes = await fetch(
                    `/api/teams/${encodeURIComponent(activeTeam.brand.teamId)}/members/${encodeURIComponent(target.membershipId)}/event-group`,
                    {
                      method: "PATCH",
                      credentials: "include",
                      headers: buildThreshSessionHeaders(),
                      body: JSON.stringify({
                        eventGroup: payload.eventGroup,
                        ...(payload.eligibleEventCodes !== undefined
                          ? { eligibleEventCodes: payload.eligibleEventCodes }
                          : {}),
                        squadGroup: payload.squadGroup,
                        origin: originUrl,
                      }),
                    }
                  );
                  const egData = await egRes.json().catch(() => ({}));
                  if (egRes.ok && egData.team) latestTeam = egData.team as TeamSummaryWithRole;

                  if (payload.status && payload.status !== target.status) {
                    const st = await updateMemberStatusApi(
                      activeTeam.brand.teamId,
                      target.membershipId,
                      payload.status,
                      originUrl
                    );
                    if (st.team) latestTeam = st.team;
                  }
                  if (payload.role && payload.role !== target.role) {
                    const rl = await updateMemberRoleApi(
                      activeTeam.brand.teamId,
                      target.membershipId,
                      payload.role,
                      originUrl
                    );
                    if (rl.team) latestTeam = rl.team;
                  }
                  if (payload.coachEventGroups) {
                    const cg = await updateAssistantCoachEventGroupsApi({
                      teamId: activeTeam.brand.teamId,
                      membershipId: target.membershipId,
                      coachEventGroups: payload.coachEventGroups,
                    });
                    if (cg.team) latestTeam = cg.team;
                  }
                  if (Boolean(target.photoReleaseOptOut) !== payload.photoReleaseOptOut) {
                    const ph = await updateTeamMemberPhotoReleaseApi({
                      teamId: activeTeam.brand.teamId,
                      membershipId: target.membershipId,
                      photoReleaseOptOut: payload.photoReleaseOptOut,
                    });
                    if (ph.team) latestTeam = ph.team;
                  }
                  const ct = await updateMemberContactsApi(
                    activeTeam.brand.teamId,
                    target.membershipId,
                    {
                      invitedPhone: payload.invitedPhone,
                      parentGuardianEmail: payload.parentGuardianEmail,
                      guardians: payload.guardians,
                      emergencyContact: payload.emergencyContact,
                      ...(payload.coachPublicEmail !== undefined
                        ? { coachPublicEmail: payload.coachPublicEmail }
                        : {}),
                      canManageMeetLinks: payload.canManageMeetLinks,
                    }
                  );
                  if (ct.team) latestTeam = ct.team;
                  if (latestTeam) applyUpdatedTeamSummary(latestTeam);
                  onBannerMessage({
                    tone: "success",
                    text: `Saved profile, pod & contacts for ${target.invitedName}.`,
                  });
                  setEditingMemberId(null);
                } catch (err) {
                  onBannerMessage({
                    tone: "error",
                    text: err instanceof Error ? err.message : "Failed to save roster changes.",
                  });
                } finally {
                  setBusyRosterMemberId(null);
                }
              }}
            />
          );
        })()}
    </div>
  );
};
