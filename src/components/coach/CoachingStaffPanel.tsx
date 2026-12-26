import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Plus,
  RefreshCw,
  Sliders,
  UserPlus,
  Users,
  X,
} from '../icons/PhosphorIcons';
import {
  COACH_EVENT_GROUP_OPTIONS,
  COACH_SPECIALTY_PRESETS,
  doesCoachOwnAthlete,
} from '../../physiology/teamOnboardingEngine';
import {
  inviteTeamCoachingStaffApi,
  transferHeadCoachApi,
  updateAssistantCoachEventGroupsApi,
  updateMemberStatusApi,
} from '../../utils/teamLifecycleApi';
import type {
  CoachEventGroup,
  TeamMemberRole,
  TeamMembershipRecord,
  TeamSummaryWithRole,
} from '../../types';

export interface CoachingStaffPanelProps {
  activeTeam: TeamSummaryWithRole;
  myTeams: TeamSummaryWithRole[];
  isSampleDemoMode?: boolean;
  embedded?: boolean;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onOpenExpandToTrack?: () => void;
}

const SEVEN_STAFF_LANES: Array<{
  id: string;
  label: string;
  matchGroups?: CoachEventGroup[];
  matchHead?: boolean;
}> = [
  { id: 'head', label: 'Head Coach', matchHead: true },
  { id: 'distance', label: 'Distance', matchGroups: ['DISTANCE', 'MID_DISTANCE'] },
  { id: 'sprints', label: 'Sprints', matchGroups: ['SPRINTS'] },
  { id: 'hurdles', label: 'Hurdles', matchGroups: ['HURDLES'] },
  { id: 'jumps', label: 'Jumps', matchGroups: ['JUMPS'] },
  { id: 'pole_vault', label: 'Pole Vault', matchGroups: ['POLE_VAULT'] },
  { id: 'throws', label: 'Throws', matchGroups: ['THROWS'] },
];

export const CoachingStaffPanel: React.FC<CoachingStaffPanelProps> = ({
  activeTeam,
  myTeams,
  isSampleDemoMode = false,
  embedded = false,
  onTeamsUpdated,
}) => {
  const isXcOnlyTeam = activeTeam.brand.programDiscipline === 'CROSS_COUNTRY';
  const isDemoTeam = Boolean(
    isSampleDemoMode ||
      activeTeam.brand.teamId.startsWith('demo_team_') ||
      activeTeam.brand.teamId.startsWith('demo-team-')
  );
  const canManageStaff =
    activeTeam.myRole === 'HEAD_COACH' || activeTeam.myRole === 'ORG_ADMIN';

  const staffMembers = useMemo(
    () =>
      activeTeam.memberships.filter(
        (m) =>
          m.status !== 'REVOKED' &&
          m.role !== 'ATHLETE' &&
          m.role !== 'PARENT_FOLLOWER'
      ),
    [activeTeam.memberships]
  );

  const athleteMembers = useMemo(
    () =>
      activeTeam.memberships.filter(
        (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED'
      ),
    [activeTeam.memberships]
  );

  const [showInviteForm, setShowInviteForm] = useState<boolean>(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(() =>
    isXcOnlyTeam ? 'distance' : 'pole_vault'
  );
  const [inviteName, setInviteName] = useState<string>('');
  const [inviteEmail, setInviteEmail] = useState<string>('');
  const [inviteRole, setInviteRole] = useState<TeamMemberRole>('ASSISTANT_COACH');
  const [inviteSpecialty, setInviteSpecialty] = useState<string>(() =>
    isXcOnlyTeam ? 'Assistant Cross Country Coach' : 'Pole Vault Coach'
  );
  const [inviteGroups, setInviteGroups] = useState<CoachEventGroup[]>(() =>
    isXcOnlyTeam ? ['DISTANCE'] : ['POLE_VAULT']
  );
  const [inviteAthleteIds, setInviteAthleteIds] = useState<string[]>([]);
  const [showInviteAthletePin, setShowInviteAthletePin] = useState<boolean>(false);
  const [inviteAthleteQuery, setInviteAthleteQuery] = useState<string>('');
  const [savingInvite, setSavingInvite] = useState<boolean>(false);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [staffStatus, setStaffStatus] = useState<string | null>(null);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string>('');
  const [editingGroups, setEditingGroups] = useState<CoachEventGroup[]>([]);
  const [editingAthleteIds, setEditingAthleteIds] = useState<string[]>([]);
  const [showEditAthletePin, setShowEditAthletePin] = useState<boolean>(false);
  const [editAthleteQuery, setEditAthleteQuery] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [governanceBusyId, setGovernanceBusyId] = useState<string | null>(null);

  const handleTransferHeadCoach = async (member: TeamMembershipRecord) => {
    setGovernanceBusyId(member.membershipId);
    setStaffError(null);
    setStaffStatus(null);
    try {
      if (isDemoTeam) {
        applyTeamUpdate({
          ...activeTeam,
          brand: { ...activeTeam.brand, coachDisplayName: member.invitedName },
          memberships: activeTeam.memberships.map((m) =>
            m.membershipId === member.membershipId
              ? { ...m, role: 'HEAD_COACH' as const }
              : m.role === 'HEAD_COACH' && activeTeam.myRole === 'ORG_ADMIN'
                ? { ...m, role: 'ASSISTANT_COACH' as const }
                : m
          ),
        });
      } else {
        const res = await transferHeadCoachApi(activeTeam.brand.teamId, member.membershipId);
        if (res.team) applyTeamUpdate(res.team);
      }
      setStaffStatus(`Transferred Head Coach ownership to ${member.invitedName}.`);
      setEditingMemberId(null);
    } catch (err) {
      setStaffError(
        err instanceof Error ? err.message : 'Unable to transfer Head Coach ownership.'
      );
    } finally {
      setGovernanceBusyId(null);
    }
  };

  const handleRevokeStaffMember = async (member: TeamMembershipRecord) => {
    setGovernanceBusyId(member.membershipId);
    setStaffError(null);
    setStaffStatus(null);
    try {
      if (isDemoTeam) {
        applyTeamUpdate({
          ...activeTeam,
          memberships: activeTeam.memberships.map((m) =>
            m.membershipId === member.membershipId ? { ...m, status: 'REVOKED' as const } : m
          ),
        });
      } else {
        const res = await updateMemberStatusApi(
          activeTeam.brand.teamId,
          member.membershipId,
          'REVOKED'
        );
        if (res.team) applyTeamUpdate(res.team);
      }
      setStaffStatus(`Revoked team access for ${member.invitedName}.`);
      setConfirmRevokeId(null);
      setEditingMemberId(null);
    } catch (err) {
      setStaffError(
        err instanceof Error ? err.message : 'Unable to revoke staff access.'
      );
    } finally {
      setGovernanceBusyId(null);
    }
  };

  const applyTeamUpdate = (nextTeam: TeamSummaryWithRole) => {
    const nextList = myTeams.map((t) =>
      t.brand.teamId === nextTeam.brand.teamId ? nextTeam : t
    );
    onTeamsUpdated(nextList, nextTeam.brand.teamId);
  };

  const handlePresetChange = (presetId: string) => {
    setSelectedPresetId(presetId);
    if (presetId === 'custom') return;
    const preset = COACH_SPECIALTY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setInviteSpecialty(preset.title);
    setInviteRole(preset.defaultRole);
    setInviteGroups([...preset.defaultEventGroups]);
  };

  const toggleGroupInList = (
    list: CoachEventGroup[],
    group: CoachEventGroup
  ): CoachEventGroup[] =>
    list.includes(group) ? list.filter((g) => g !== group) : [...list, group];

  const toggleAthleteIdInList = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleCopyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors in sandboxed browsers
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = inviteName.trim();
    if (!cleanName) {
      setStaffError('Coach or staff name is required.');
      return;
    }
    setStaffError(null);
    setStaffStatus(null);
    setLatestInviteUrl(null);
    setSavingInvite(true);

    const localFallbackAdd = () => {
      const demoId = `demo-mem-coach-${Date.now()}`;
      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'https://meetready.app';
      const inviteUrl = `${origin}/join/${activeTeam.brand.slug}?t=demo-staff-${Date.now()}`;
      const newCoach: TeamMembershipRecord = {
        membershipId: demoId,
        teamId: activeTeam.brand.teamId,
        role: inviteRole,
        squadGroup: 'Coaching Staff',
        ...(inviteSpecialty.trim() ? { coachSpecialtyTitle: inviteSpecialty.trim() } : {}),
        ...(inviteGroups.length > 0 ? { coachEventGroups: inviteGroups } : {}),
        ...(inviteAthleteIds.length > 0
          ? { assignedAthleteMembershipIds: inviteAthleteIds }
          : {}),
        sharingTier: 'FULL_STREAMS',
        invitedName: cleanName,
        ...(inviteEmail.trim() ? { invitedEmail: inviteEmail.trim().toLowerCase() } : {}),
        isMinorU18: false,
        parentConsentStatus: 'NOT_REQUIRED',
        status: 'INVITED',
        emailDeliveryStatus: 'READY_MANUAL_LINK',
        magicJoinUrl: inviteUrl,
        invitedAt: new Date().toISOString(),
      };
      applyTeamUpdate({
        ...activeTeam,
        memberships: [...activeTeam.memberships, newCoach],
      });
      setLatestInviteUrl(inviteUrl);
      setStaffStatus(`Added ${cleanName} (${inviteSpecialty || inviteRole}) in demo mode.`);
      setInviteName('');
      setInviteEmail('');
      setInviteAthleteIds([]);
      setInviteAthleteQuery('');
      setShowInviteAthletePin(false);
    };

    try {
      if (isDemoTeam) {
        localFallbackAdd();
        return;
      }
      const res = await inviteTeamCoachingStaffApi({
        teamId: activeTeam.brand.teamId,
        staffName: cleanName,
        staffEmail: inviteEmail.trim() || undefined,
        role: inviteRole,
        coachSpecialtyTitle: inviteSpecialty.trim() || undefined,
        coachEventGroups: inviteGroups,
        assignedAthleteMembershipIds: inviteAthleteIds,
      });
      if (res.teams && res.teams.length > 0) {
        onTeamsUpdated(res.teams, activeTeam.brand.teamId);
      } else if (res.team) {
        applyTeamUpdate(res.team);
      }
      if (res.inviteUrl) {
        setLatestInviteUrl(res.inviteUrl);
      }
      setStaffStatus(
        res.emailStatus === 'SENT_RESEND'
          ? `Emailed coaching invite to ${cleanName}.`
          : `Created staff invite link for ${cleanName}.`
      );
      setInviteName('');
      setInviteEmail('');
      setInviteAthleteIds([]);
      setInviteAthleteQuery('');
      setShowInviteAthletePin(false);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Unable to invite coaching staff.');
    } finally {
      setSavingInvite(false);
    }
  };

  const openEditor = (member: TeamMembershipRecord) => {
    if (editingMemberId === member.membershipId) {
      setEditingMemberId(null);
      return;
    }
    setEditingMemberId(member.membershipId);
    setEditingTitle(member.coachSpecialtyTitle || '');
    setEditingGroups(member.coachEventGroups || []);
    setEditingAthleteIds(member.assignedAthleteMembershipIds || []);
    setEditAthleteQuery('');
    setShowEditAthletePin(false);
    setStaffError(null);
  };

  const handleSaveMemberOwnership = async (member: TeamMembershipRecord) => {
    setSavingEdit(true);
    setStaffError(null);
    setStaffStatus(null);

    const applyLocalSave = () => {
      applyTeamUpdate({
        ...activeTeam,
        memberships: activeTeam.memberships.map((m) =>
          m.membershipId === member.membershipId
            ? {
                ...m,
                coachSpecialtyTitle: editingTitle.trim() || undefined,
                coachEventGroups: editingGroups.length > 0 ? editingGroups : undefined,
                assignedAthleteMembershipIds:
                  editingAthleteIds.length > 0 ? editingAthleteIds : undefined,
              }
            : m
        ),
      });
      setStaffStatus(`Updated ownership for ${member.invitedName}.`);
      setEditingMemberId(null);
    };

    try {
      if (isDemoTeam) {
        applyLocalSave();
        return;
      }
      const res = await updateAssistantCoachEventGroupsApi({
        teamId: activeTeam.brand.teamId,
        membershipId: member.membershipId,
        coachEventGroups: editingGroups,
        coachSpecialtyTitle: editingTitle.trim(),
        assignedAthleteMembershipIds: editingAthleteIds,
      });
      if (res.teams && res.teams.length > 0) {
        onTeamsUpdated(res.teams, activeTeam.brand.teamId);
      } else if (res.team) {
        applyTeamUpdate(res.team);
      }
      setStaffStatus(`Updated ownership for ${member.invitedName}.`);
      setEditingMemberId(null);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Could not update staff ownership.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <section
      data-testid="coaching-staff-panel"
      className={embedded ? 'space-y-4' : 'rounded-2xl mr-open-surface p-4 sm:p-5 space-y-4'}
    >
      {!embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Users className="w-4 h-4 ap-text-brand shrink-0" weight="duotone" />
            <h4 className="text-sm sm:text-base font-extrabold text-ap-ink dark:text-ap-chalk">
              {isXcOnlyTeam
                ? `Cross Country Coaching Staff (${staffMembers.length})`
                : `Coaching Staff (${staffMembers.length})`}
            </h4>
          </div>

          {canManageStaff && (
            <button
              type="button"
              data-testid="invite-coach-toggle-btn"
              onClick={() => setShowInviteForm((prev) => !prev)}
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] px-4 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>
                {showInviteForm
                  ? 'Close Staff Invite'
                  : isXcOnlyTeam
                    ? 'Add XC Coach / Trainer'
                    : 'Add Specialty Coach'}
              </span>
            </button>
          )}
        </div>
      ) : (
        canManageStaff && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="invite-coach-toggle-btn"
              onClick={() => setShowInviteForm((prev) => !prev)}
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[36px] px-4 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>
                {showInviteForm
                  ? 'Close Staff Invite'
                  : isXcOnlyTeam
                    ? 'Add XC Coach / Trainer'
                    : 'Add Specialty Coach'}
              </span>
            </button>
          </div>
        )
      )}

      {/* Staff Coverage Strip (XC Staff summary vs 7-Role Track & Field Matrix) */}
      {isXcOnlyTeam ? (
        <div
          data-testid="xc-staff-coverage-summary"
          className="flex flex-wrap items-center gap-1.5"
        >
          {[
            {
              label: 'Head XC Coach',
              names: staffMembers
                .filter((m) => m.role === 'HEAD_COACH')
                .map((m) => m.invitedName.split(' ').pop()),
            },
            {
              label: 'XC Assistants',
              names: staffMembers
                .filter((m) => m.role === 'ASSISTANT_COACH')
                .map((m) => m.invitedName.split(' ').pop()),
            },
            {
              label: 'Athletic Trainer',
              names: staffMembers
                .filter((m) => m.role === 'ATHLETIC_TRAINER')
                .map((m) => m.invitedName.split(' ').pop()),
            },
          ].map((row) => (
            <span
              key={row.label}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-2xs font-mono font-semibold ${
                row.names.length > 0
                  ? 'ap-status-prime'
                  : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              <span>{row.label}:</span>
              <strong>{row.names.length > 0 ? row.names.join(', ') : 'Optional'}</strong>
            </span>
          ))}
        </div>
      ) : (
        <div
          data-testid="staff-coverage-matrix"
          className="flex flex-wrap items-center gap-1.5"
        >
          {SEVEN_STAFF_LANES.map((lane) => {
            const matched = staffMembers.filter((m) => {
              if (lane.matchHead) return m.role === 'HEAD_COACH';
              const groups = m.coachEventGroups || [];
              return lane.matchGroups?.some((g) => groups.includes(g));
            });
            const covered = matched.length > 0;
            return (
              <span
                key={lane.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-2xs font-mono font-semibold ${
                  covered
                    ? 'ap-status-prime'
                    : 'ap-card-inset text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                <span>{lane.label}:</span>
                <strong>
                  {covered ? matched.map((c) => c.invitedName.split(' ').pop()).join(', ') : 'Open'}
                </strong>
              </span>
            );
          })}
        </div>
      )}

      {staffError && (
        <div className="rounded-xl ap-status-strained px-3.5 py-2 text-xs font-semibold">
          {staffError}
        </div>
      )}
      {staffStatus && (
        <div className="rounded-xl ap-status-prime px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <span>{staffStatus}</span>
          {latestInviteUrl && (
            <button
              type="button"
              onClick={() => void handleCopyText(latestInviteUrl, 'latest-staff-link')}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-2xs font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === 'latest-staff-link' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'latest-staff-link' ? 'Copied Join Link' : 'Copy Magic Join Link'}</span>
            </button>
          )}
        </div>
      )}

      {/* Invite New Specialty Coach Form */}
      {canManageStaff && showInviteForm && (
        <form
          data-testid="invite-coach-staff-form"
          onSubmit={(e) => void handleInviteSubmit(e)}
          className="rounded-2xl ap-card-inset p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1">
              <span className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Specialty Role Preset
              </span>
              <select
                data-testid="invite-coach-specialty-select"
                value={selectedPresetId}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
              >
                {COACH_SPECIALTY_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
                <option value="custom">Custom Coach / Volunteer Role</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Coach Full Name
              </span>
              <input
                type="text"
                required
                data-testid="invite-coach-name-input"
                placeholder="e.g. Coach Rivera"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Coach Email (Optional)
              </span>
              <input
                type="email"
                data-testid="invite-coach-email-input"
                placeholder="rivera@school.edu"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Display Title
              </span>
              <input
                type="text"
                data-testid="invite-coach-title-input"
                placeholder="Pole Vault Coach"
                value={inviteSpecialty}
                onChange={(e) => setInviteSpecialty(e.target.value)}
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk"
              />
            </label>
          </div>

          {!isXcOnlyTeam && (
            <div className="space-y-1.5">
              <span className="text-2xs font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                Assigned Event Groups (Leave empty for Whole Team visibility)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {COACH_EVENT_GROUP_OPTIONS.map((opt) => {
                  const active = inviteGroups.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setInviteGroups((prev) => toggleGroupInList(prev, opt.id))}
                      className={`min-h-[44px] sm:min-h-[34px] px-3.5 py-1 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                        active
                          ? 'ap-nav-volt-active'
                          : 'bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {athleteMembers.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                aria-expanded={showInviteAthletePin}
                onClick={() => setShowInviteAthletePin((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer min-h-[36px]"
              >
                {showInviteAthletePin ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
                <span>
                  Pin specific athletes (optional)
                  {inviteAthleteIds.length > 0 ? ` · ${inviteAthleteIds.length} pinned` : ''}
                </span>
              </button>
              {showInviteAthletePin && (() => {
                const q = inviteAthleteQuery.trim().toLowerCase();
                const pinnedList = athleteMembers.filter((a) =>
                  inviteAthleteIds.includes(a.membershipId)
                );
                const matching = athleteMembers.filter(
                  (a) =>
                    !inviteAthleteIds.includes(a.membershipId) &&
                    (!q ||
                      a.invitedName.toLowerCase().includes(q) ||
                      (a.eventGroup || '').toLowerCase().includes(q))
                );
                const visibleMatches = matching.slice(0, 12);
                return (
                  <div className="space-y-2 rounded-xl bg-[var(--mr-wb-surface)] p-2.5 border border-[var(--mr-wb-hairline)]">
                    <input
                      type="search"
                      aria-label="Filter athletes to pin"
                      value={inviteAthleteQuery}
                      onChange={(e) => setInviteAthleteQuery(e.target.value)}
                      placeholder={`Search ${athleteMembers.length} athletes by name or group...`}
                      className="w-full min-h-[40px] sm:min-h-[34px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-inset)]/50 px-2.5 text-xs text-ap-ink dark:text-ap-chalk"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {[...pinnedList, ...visibleMatches].map((ath) => {
                        const selected = inviteAthleteIds.includes(ath.membershipId);
                        return (
                          <button
                            key={ath.membershipId}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              setInviteAthleteIds((prev) =>
                                toggleAthleteIdInList(prev, ath.membershipId)
                              )
                            }
                            className={`min-h-[36px] sm:min-h-[30px] px-2.5 py-0.5 rounded-full text-2xs font-semibold cursor-pointer ${
                              selected
                                ? 'ap-nav-volt-active'
                                : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                            }`}
                          >
                            {ath.invitedName}
                            {selected ? ' ×' : ''}
                          </button>
                        );
                      })}
                    </div>
                    {matching.length > 12 && (
                      <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        Showing 12 of {matching.length} athletes. Type a name to narrow.
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-ap-ink dark:text-ap-chalk">
              <span className="font-mono text-2xs uppercase">Permission Tier:</span>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as TeamMemberRole)}
                className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2 text-xs font-semibold"
              >
                <option value="ASSISTANT_COACH">Assistant / Event Coach</option>
                <option value="HEAD_COACH">Co-Head Coach (Full Admin)</option>
                <option value="ATHLETIC_TRAINER">Athletic Trainer (Medical / Rehab)</option>
                <option value="ORG_ADMIN">Athletic Director / Admin</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={savingInvite}
              data-testid="invite-coach-submit-btn"
              className="ap-btn-primary !min-h-[44px] px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {savingInvite ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>Create Coach Invite</span>
            </button>
          </div>
        </form>
      )}

      {/* Active & Invited Coaching Staff Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {staffMembers.map((member) => {
          const ownedCount = athleteMembers.filter((ath) =>
            doesCoachOwnAthlete({
              coachEventGroups: member.coachEventGroups,
              assignedAthleteMembershipIds: member.assignedAthleteMembershipIds,
              athleteEventGroup: ath.eventGroup,
              athleteMembershipId: ath.membershipId,
            })
          ).length;
          const isEditing = editingMemberId === member.membershipId;

          return (
            <div
              key={member.membershipId}
              data-testid={`staff-member-card-${member.membershipId}`}
              className="rounded-2xl ap-card-inset p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                      {member.invitedName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-2xs font-mono font-bold ap-nav-volt-active">
                      {member.coachSpecialtyTitle || member.role.replace(/_/g, ' ')}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-2xs font-mono bg-[var(--mr-wb-surface)] text-ap-muted dark:text-ap-muted-dark">
                      {member.status}
                    </span>
                  </div>
                  <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark mt-0.5">
                    Owns {ownedCount} of {athleteMembers.length} athletes
                    {member.assignedAthleteMembershipIds?.length
                      ? ` (${member.assignedAthleteMembershipIds.length} pinned)`
                      : ''}
                    {member.coachEventGroups && member.coachEventGroups.length > 0
                      ? ` · ${member.coachEventGroups.join(', ')}`
                      : ' · Full Team Access'}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {member.magicJoinUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(member.magicJoinUrl || '', `copy-${member.membershipId}`)
                      }
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-2xs font-mono font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === `copy-${member.membershipId}` ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedKey === `copy-${member.membershipId}` ? 'Copied' : 'Invite Link'}</span>
                    </button>
                  )}
                  {canManageStaff && (
                    <button
                      type="button"
                      data-testid={`edit-staff-ownership-${member.membershipId}`}
                      onClick={() => openEditor(member)}
                      className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 py-1 text-2xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {isEditing ? <X className="w-3 h-3" /> : <Sliders className="w-3 h-3" />}
                      <span>{isEditing ? 'Close' : 'Scope'}</span>
                    </button>
                  )}
                </div>
              </div>

              {canManageStaff && isEditing && (
                <div className="pt-2 border-t border-[var(--mr-wb-hairline)] space-y-2.5">
                  <label className="block space-y-1">
                    <span className="text-2xs font-mono font-bold text-ap-muted dark:text-ap-muted-dark">
                      Specialty Coach Title
                    </span>
                    <input
                      type="text"
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      placeholder="e.g. Throws & Multi Coach"
                      className="w-full min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs"
                    />
                  </label>

                  <div className="space-y-1">
                    <span className="text-2xs font-mono font-bold text-ap-muted dark:text-ap-muted-dark">
                      Event Groups
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {COACH_EVENT_GROUP_OPTIONS.map((opt) => {
                        const active = editingGroups.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setEditingGroups((prev) => toggleGroupInList(prev, opt.id))
                            }
                            className={`min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-full text-2xs font-bold cursor-pointer ${
                              active
                                ? 'ap-nav-volt-active'
                                : 'bg-[var(--mr-wb-surface)] text-ap-ink dark:text-ap-chalk'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {athleteMembers.length > 0 && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        aria-expanded={showEditAthletePin}
                        onClick={() => setShowEditAthletePin((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer min-h-[34px]"
                      >
                        {showEditAthletePin ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        <span>
                          Pin specific athletes (optional)
                          {editingAthleteIds.length > 0 ? ` · ${editingAthleteIds.length} pinned` : ''}
                        </span>
                      </button>
                      {showEditAthletePin && (() => {
                        const q = editAthleteQuery.trim().toLowerCase();
                        const pinnedList = athleteMembers.filter((a) =>
                          editingAthleteIds.includes(a.membershipId)
                        );
                        const matching = athleteMembers.filter(
                          (a) =>
                            !editingAthleteIds.includes(a.membershipId) &&
                            (!q ||
                              a.invitedName.toLowerCase().includes(q) ||
                              (a.eventGroup || '').toLowerCase().includes(q))
                        );
                        const visibleMatches = matching.slice(0, 12);
                        return (
                          <div className="space-y-1.5 rounded-xl bg-[var(--mr-wb-surface)] p-2 border border-[var(--mr-wb-hairline)]">
                            <input
                              type="search"
                              aria-label="Filter athletes to pin for staff scope"
                              value={editAthleteQuery}
                              onChange={(e) => setEditAthleteQuery(e.target.value)}
                              placeholder={`Search ${athleteMembers.length} athletes...`}
                              className="w-full min-h-[38px] sm:min-h-[32px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-inset)]/50 px-2.5 text-xs text-ap-ink dark:text-ap-chalk"
                            />
                            <div className="flex flex-wrap gap-1.5">
                              {[...pinnedList, ...visibleMatches].map((ath) => {
                                const selected = editingAthleteIds.includes(ath.membershipId);
                                return (
                                  <button
                                    key={ath.membershipId}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() =>
                                      setEditingAthleteIds((prev) =>
                                        toggleAthleteIdInList(prev, ath.membershipId)
                                      )
                                    }
                                    className={`min-h-[36px] sm:min-h-[30px] px-2.5 py-0.5 rounded-full text-2xs font-semibold cursor-pointer ${
                                      selected
                                        ? 'ap-nav-volt-active'
                                        : 'bg-[var(--mr-wb-inset)] text-ap-ink dark:text-ap-chalk'
                                    }`}
                                  >
                                    {ath.invitedName}
                                    {selected ? ' ×' : ''}
                                  </button>
                                );
                              })}
                            </div>
                            {matching.length > 12 && (
                              <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                                Showing 12 of {matching.length} athletes. Type a name to narrow.
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {member.membershipId !== activeTeam.myMembershipId ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {member.role !== 'HEAD_COACH' && member.status === 'ACTIVE' && (
                          <button
                            type="button"
                            disabled={governanceBusyId === member.membershipId}
                            data-testid={`transfer-head-coach-${member.membershipId}`}
                            onClick={() => void handleTransferHeadCoach(member)}
                            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] px-3 py-1 text-2xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Make Head Coach
                          </button>
                        )}
                        {confirmRevokeId === member.membershipId ? (
                          <button
                            type="button"
                            disabled={governanceBusyId === member.membershipId}
                            data-testid={`confirm-revoke-staff-${member.membershipId}`}
                            onClick={() => void handleRevokeStaffMember(member)}
                            className="min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-full bg-rose-600 text-white text-2xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Confirm Revoke
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={governanceBusyId === member.membershipId}
                            data-testid={`revoke-staff-${member.membershipId}`}
                            onClick={() => setConfirmRevokeId(member.membershipId)}
                            className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[36px] px-3 py-1 ap-status-strained text-2xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Revoke Access
                          </button>
                        )}
                      </div>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      disabled={savingEdit}
                      data-testid={`save-staff-ownership-${member.membershipId}`}
                      onClick={() => void handleSaveMemberOwnership(member)}
                      className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] px-4 py-1.5 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      {savingEdit ? 'Saving…' : 'Save Coach Ownership'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
