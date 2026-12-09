import React, { useMemo, useState } from 'react';
import {
  Copy,
  Lock,
  Plus,
  Send,
  Trash2,
  Users,
  X,
} from '../icons/PhosphorIcons';
import {
  deleteTeamAnnouncementApi,
  postTeamAnnouncementApi,
  postTeamWorkoutCommentApi,
  TeamLifecycleApiError,
  upsertTeamCustomSubgroupApi,
} from '../../utils/teamLifecycleApi';
import {
  copyTextToClipboardSafe,
  formatMessageForRemindOrParentSquare,
} from '../../utils/remindFormatter';
import {
  formatAnnouncementCategoryLabel,
  formatTeamRoleLabel,
} from './messaging/teamMessagingHelpers';
import type {
  TeamAnnouncementCategory,
  TeamAnnouncementRecord,
  TeamCustomSubgroup,
  TeamMembershipRecord,
  TeamMessageRecord,
  TeamSummaryWithRole,
  TeamWorkoutComment,
} from '../../types';

function isStaffRole(role: TeamMembershipRecord['role']): boolean {
  return (
    role === 'HEAD_COACH' ||
    role === 'ASSISTANT_COACH' ||
    role === 'ATHLETIC_TRAINER' ||
    role === 'ORG_ADMIN'
  );
}

function resolveExpectedMessageAudience(
  message: TeamMessageRecord,
  activeTeam: TeamSummaryWithRole
): TeamMembershipRecord[] {
  const activeMembers = (activeTeam.memberships || []).filter(
    (m) => m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );
  if (message.channelScope === 'COACHES_STAFF') {
    return activeMembers.filter((m) => isStaffRole(m.role));
  }
  if (message.channelScope === 'PARENTS_ONLY') {
    return activeMembers.filter((m) => isStaffRole(m.role) || m.role === 'PARENT_FOLLOWER');
  }
  if (message.channelScope === 'EVENT_GROUP') {
    return activeMembers.filter((m) => {
      if (isStaffRole(m.role)) return true;
      if (m.role !== 'ATHLETE') return false;
      return !message.eventGroup || !m.eventGroup || m.eventGroup === message.eventGroup;
    });
  }
  if (message.channelScope === 'CUSTOM_SUBGROUP') {
    const sg = (activeTeam.customSubgroups || []).find((g) => g.id === message.customSubgroupId);
    const idSet = new Set(sg?.memberIds || []);
    return activeMembers.filter((m) => isStaffRole(m.role) || idSet.has(m.membershipId));
  }
  if (message.channelScope === 'DIRECT_TRANSPARENT') {
    return activeMembers.filter(
      (m) => isStaffRole(m.role) || m.membershipId === message.targetMembershipId
    );
  }
  return activeMembers;
}

export const CommsReadReceiptPopover: React.FC<{
  message: TeamMessageRecord;
  activeTeam: TeamSummaryWithRole;
  onClose: () => void;
}> = ({ message, activeTeam, onClose }) => {
  const { acked, unread } = useMemo(() => {
    const ackSet = new Set(message.acknowledgedByMembershipIds || []);
    const audience = resolveExpectedMessageAudience(message, activeTeam);
    const seenIds = new Set<string>();
    const ackedList: TeamMembershipRecord[] = [];
    const unreadList: TeamMembershipRecord[] = [];
    for (const member of audience) {
      if (seenIds.has(member.membershipId)) continue;
      seenIds.add(member.membershipId);
      if (ackSet.has(member.membershipId)) {
        ackedList.push(member);
      } else {
        unreadList.push(member);
      }
    }
    return { acked: ackedList, unread: unreadList };
  }, [activeTeam, message]);

  return (
    <div
      data-testid="msg-read-receipts-popover"
      className="mt-2 rounded-xl border border-ap-frame/14 dark:border-ap-edge-dark bg-stone-50/90 dark:bg-ap-deep-asphalt p-3 space-y-2.5 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono font-semibold tabular-nums text-2xs text-ap-ink dark:text-ap-chalk uppercase tracking-wide">
          Read Receipts · {acked.length}/{acked.length + unread.length}
        </span>
        <button
          type="button"
          aria-label="Close read receipts"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] sm:min-h-[30px] sm:min-w-[30px] -my-1.5 -mr-1 rounded-lg text-ap-muted hover:text-ap-ink dark:hover:text-ap-chalk hover:bg-stone-200/70 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/12 dark:border-ap-edge-dark p-2.5 space-y-1.5">
          <div className="font-mono text-2xs font-semibold ap-ink-emerald">
            Acknowledged ({acked.length})
          </div>
          {acked.length === 0 ? (
            <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">None yet</p>
          ) : (
            <ul className="space-y-1 text-xs text-ap-ink dark:text-ap-chalk max-h-24 overflow-y-auto">
              {acked.map((m) => (
                <li key={m.membershipId} className="truncate">
                  ✓ {m.invitedName}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-lg bg-white dark:bg-ap-carbon border border-ap-frame/12 dark:border-ap-edge-dark p-2.5 space-y-1.5">
          <div className="font-mono text-2xs font-semibold ap-ink-amber">
            Not Yet Read ({unread.length})
          </div>
          {unread.length === 0 ? (
            <p className="text-2xs text-ap-muted dark:text-ap-muted-dark">Everyone read this ✓</p>
          ) : (
            <ul className="space-y-1 text-xs text-ap-ink dark:text-ap-chalk max-h-24 overflow-y-auto">
              {unread.map((m) => (
                <li key={m.membershipId} className="truncate">
                  · {m.invitedName}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export const CommsSubgroupManager: React.FC<{
  activeTeam: TeamSummaryWithRole;
  isSampleDemo: boolean;
  onApplyTeam: (t: TeamSummaryWithRole) => void;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], activeTeamId?: string) => void;
  onCreated: (subgroupId: string) => void;
  onCancel: () => void;
  onError: (msg: string) => void;
}> = ({
  activeTeam,
  isSampleDemo,
  onApplyTeam,
  onTeamsUpdated,
  onCreated,
  onCancel,
  onError,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([activeTeam.myMembershipId]);
  const [includeLinkedParents, setIncludeLinkedParents] = useState(true);
  const [saving, setSaving] = useState(false);

  const isParentOnlyCreator = activeTeam.myRole === 'PARENT_FOLLOWER';
  const eligibleMembers = useMemo(
    () =>
      (activeTeam.memberships || []).filter(
        (m) =>
          m.status !== 'REVOKED' &&
          m.status !== 'ALUMNI' &&
          (!isParentOnlyCreator || m.role !== 'ATHLETE')
      ),
    [activeTeam.memberships, isParentOnlyCreator]
  );

  const toggleMember = (membershipId: string) => {
    setSelectedIds((prev) =>
      prev.includes(membershipId)
        ? prev.filter((id) => id !== membershipId)
        : [...prev, membershipId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      onError('Sub-group name must be at least 2 characters.');
      return;
    }
    if (isSampleDemo) {
      const created: TeamCustomSubgroup = {
        id: `sgrp-local-${Date.now().toString(36)}`,
        name: cleanName,
        ...(description.trim() ? { description: description.trim() } : {}),
        memberIds: selectedIds,
        includeLinkedParents,
        createdByMembershipId: activeTeam.myMembershipId,
        createdByName: activeTeam.brand.coachDisplayName || 'Coach',
        createdAt: new Date().toISOString(),
      };
      onApplyTeam({
        ...activeTeam,
        customSubgroups: [created, ...(activeTeam.customSubgroups || [])],
      });
      onCreated(created.id);
      return;
    }

    setSaving(true);
    try {
      const resp = await upsertTeamCustomSubgroupApi({
        teamId: activeTeam.brand.teamId,
        name: cleanName,
        description: description.trim() || undefined,
        memberIds: selectedIds,
        includeLinkedParents,
      });
      if (resp.teams && resp.teams.length > 0) {
        onTeamsUpdated(resp.teams, activeTeam.brand.teamId);
      } else if (resp.team) {
        onApplyTeam(resp.team);
      } else if (resp.subgroup) {
        onApplyTeam({
          ...activeTeam,
          customSubgroups: [resp.subgroup, ...(activeTeam.customSubgroups || [])],
        });
      }
      if (resp.subgroup?.id) {
        onCreated(resp.subgroup.id);
      } else {
        onCancel();
      }
    } catch (err) {
      onError(
        err instanceof TeamLifecycleApiError
          ? err.message
          : 'Could not save custom sub-group right now.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSave(e)}
      data-testid="comms-subgroup-manager"
      className="rounded-xl border border-ap-frame/16 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon p-3.5 space-y-3 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-[13px] text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5">
          <Users className="w-4 h-4 ap-text-brand" />
          New Sub-Group
        </span>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel sub-group creation"
          className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg text-2xs font-medium text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk hover:bg-stone-100 dark:hover:bg-white/5 cursor-pointer"
        >
          Cancel
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          required
          data-testid="comms-subgroup-name-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Sub-group name (e.g. Travel Bus)"
          className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-ap-frame/20 dark:border-ap-edge-dark bg-stone-50/70 dark:bg-ap-deep-asphalt px-3 text-xs text-ap-ink dark:text-ap-chalk"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional note"
          className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-ap-frame/20 dark:border-ap-edge-dark bg-stone-50/70 dark:bg-ap-deep-asphalt px-3 text-xs text-ap-ink dark:text-ap-chalk"
        />
      </div>
      <div className="max-h-32 overflow-y-auto rounded-lg ap-card-inset border border-ap-frame/12 dark:border-ap-edge-dark p-1.5 grid grid-cols-1 sm:grid-cols-2 gap-1">
        {eligibleMembers.map((m) => (
          <label
            key={m.membershipId}
            className="min-h-[36px] flex items-center gap-2 px-2 py-1 rounded-md text-xs cursor-pointer truncate hover:bg-white/60 dark:hover:bg-white/5"
          >
            <input
              type="checkbox"
              checked={selectedIds.includes(m.membershipId)}
              onChange={() => toggleMember(m.membershipId)}
            />
            <span className="truncate font-medium text-ap-ink dark:text-ap-chalk">
              {m.invitedName}
            </span>
            <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark shrink-0">
              {m.role === 'ATHLETE' ? m.squadGroup : formatTeamRoleLabel(m.role)}
            </span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <label className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-2 text-xs text-ap-muted dark:text-ap-muted-dark cursor-pointer">
          <input
            type="checkbox"
            checked={includeLinkedParents}
            onChange={(e) => setIncludeLinkedParents(e.target.checked)}
          />
          <span>Include linked parents (SafeSport)</span>
        </label>
        <button
          type="submit"
          disabled={saving || name.trim().length < 2}
          data-testid="comms-subgroup-save-btn"
          className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] px-4 text-xs font-bold cursor-pointer disabled:opacity-45"
        >
          {saving ? 'Saving…' : 'Create Sub-Group'}
        </button>
      </div>
    </form>
  );
};

export const CommsAnnouncementsTab: React.FC<{
  activeTeam: TeamSummaryWithRole;
  isStaff: boolean;
  isSampleDemo: boolean;
  onApplyTeam: (t: TeamSummaryWithRole) => void;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], activeTeamId?: string) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({
  activeTeam,
  isStaff,
  isSampleDemo,
  onApplyTeam,
  onTeamsUpdated,
  onNotify,
  onError,
}) => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<TeamAnnouncementCategory>('MEET_LOGISTICS');
  const [publishToParentHub, setPublishToParentHub] = useState(true);
  const [posting, setPosting] = useState(false);

  const announcements = activeTeam.announcements || [];

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    if (isSampleDemo) {
      const created: TeamAnnouncementRecord = {
        id: `ann-local-${Date.now().toString(36)}`,
        teamId: activeTeam.brand.teamId,
        title: title.trim(),
        body: body.trim(),
        category,
        publishToParentHub,
        authorName: activeTeam.brand.coachDisplayName || 'Coach',
        createdAt: new Date().toISOString(),
      };
      onApplyTeam({
        ...activeTeam,
        announcements: [created, ...announcements].slice(0, 30),
      });
      setTitle('');
      setBody('');
      onNotify('Announcement posted ✓');
      return;
    }
    setPosting(true);
    try {
      const resp = await postTeamAnnouncementApi({
        teamId: activeTeam.brand.teamId,
        title: title.trim(),
        body: body.trim(),
        category,
        publishToParentHub,
      });
      if (resp.teams && resp.teams.length > 0) {
        onTeamsUpdated(resp.teams, activeTeam.brand.teamId);
      } else if (resp.team) {
        onApplyTeam(resp.team);
      }
      setTitle('');
      setBody('');
      onNotify('Announcement posted ✓');
    } catch (err) {
      onError(err instanceof TeamLifecycleApiError ? err.message : 'Unable to post announcement.');
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async (announcementId: string) => {
    if (isSampleDemo) {
      onApplyTeam({
        ...activeTeam,
        announcements: announcements.filter((a) => a.id !== announcementId),
      });
      onNotify('Announcement deleted.');
      return;
    }
    try {
      const resp = await deleteTeamAnnouncementApi({
        teamId: activeTeam.brand.teamId,
        announcementId,
      });
      if (resp.teams && resp.teams.length > 0) {
        onTeamsUpdated(resp.teams, activeTeam.brand.teamId);
      } else if (resp.team) {
        onApplyTeam(resp.team);
      }
    } catch (err) {
      onError(err instanceof TeamLifecycleApiError ? err.message : 'Could not delete announcement.');
    }
  };

  const handleCopyRemind = async (ann: TeamAnnouncementRecord) => {
    const formatted = formatMessageForRemindOrParentSquare({
      teamShortName: activeTeam.brand.shortName || activeTeam.brand.name,
      teamSlug: activeTeam.brand.slug,
      title: ann.title,
      body: ann.body,
      categoryLabel: formatAnnouncementCategoryLabel(ann.category),
    });
    const copied = await copyTextToClipboardSafe(formatted);
    onNotify(copied ? 'Copied for Remind / ParentSquare ✓' : formatted);
  };

  return (
    <div
      data-testid="comms-announcements-panel"
      className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-3.5 bg-stone-50/40 dark:bg-ap-deep-asphalt/30"
    >
      {isStaff && (
        <form
          onSubmit={(e) => void handlePost(e)}
          className="rounded-xl border border-ap-frame/16 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon p-3.5 space-y-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[13px] text-ap-ink dark:text-ap-chalk inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4 ap-text-brand" />
              New Announcement
            </span>
            <select
              aria-label="Announcement category"
              value={category}
              onChange={(e) => setCategory(e.target.value as TeamAnnouncementCategory)}
              className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-ap-frame/20 dark:border-ap-edge-dark bg-stone-50/70 dark:bg-ap-deep-asphalt px-2.5 font-mono text-2xs text-ap-ink dark:text-ap-chalk"
            >
              <option value="WEATHER">Weather</option>
              <option value="SCHEDULE_CHANGE">Schedule Change</option>
              <option value="MEET_LOGISTICS">Meet Logistics</option>
              <option value="GENERAL">General</option>
            </select>
          </div>
          <input
            type="text"
            required
            data-testid="comms-announcement-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (e.g. Bus departs 2:15 PM)"
            className="w-full min-h-[44px] sm:min-h-[40px] rounded-lg border border-ap-frame/20 dark:border-ap-edge-dark bg-stone-50/70 dark:bg-ap-deep-asphalt px-3 text-[13px] text-ap-ink dark:text-ap-chalk"
          />
          <textarea
            rows={2}
            required
            data-testid="comms-announcement-body-input"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Details for athletes, families & staff..."
            className="w-full min-h-[68px] rounded-lg border border-ap-frame/20 dark:border-ap-edge-dark bg-stone-50/70 dark:bg-ap-deep-asphalt px-3 py-2.5 text-[13px] text-ap-ink dark:text-ap-chalk resize-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <label className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-2 text-xs text-ap-muted dark:text-ap-muted-dark cursor-pointer">
              <input
                type="checkbox"
                checked={publishToParentHub}
                onChange={(e) => setPublishToParentHub(e.target.checked)}
              />
              <span>Publish to Parent Hub &amp; Email</span>
            </label>
            <button
              type="submit"
              disabled={posting || !title.trim() || !body.trim()}
              data-testid="comms-announcement-post-btn"
              className="ap-btn-primary !min-h-[44px] sm:!min-h-[38px] px-4 text-xs font-bold cursor-pointer disabled:opacity-45"
            >
              {posting ? 'Posting…' : 'Post Announcement'}
            </button>
          </div>
        </form>
      )}

      {announcements.length === 0 ? (
        <div className="rounded-xl border border-ap-frame/14 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon p-4 text-[13px] text-ap-muted dark:text-ap-muted-dark">
          No team announcements posted yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {announcements.map((ann) => (
            <article
              key={ann.id}
              data-testid={`comms-announcement-item-${ann.id}`}
              className="rounded-xl border border-ap-frame/14 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3.5 py-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`px-2 py-0.5 rounded-md font-mono text-2xs font-semibold ${
                    ann.category === 'WEATHER' ? 'ap-status-caution' : 'ap-status-info'
                  }`}
                >
                  {formatAnnouncementCategoryLabel(ann.category)}
                </span>
                <time className="text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                  {ann.createdAt.slice(0, 10)}
                </time>
              </div>
              <h4 className="text-[14px] font-semibold text-ap-ink dark:text-ap-chalk leading-snug">
                {ann.title}
              </h4>
              <p className="text-[13.5px] text-ap-ink/90 dark:text-ap-chalk/90 leading-relaxed break-words">
                {ann.body}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-ap-frame/10 dark:border-ap-edge-dark/60">
                <button
                  type="button"
                  data-testid={`announcement-copy-remind-btn-${ann.id}`}
                  onClick={() => void handleCopyRemind(ann)}
                  className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg text-2xs font-mono font-medium text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-chalk hover:bg-stone-100 dark:hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy for Remind</span>
                </button>
                {isStaff && (
                  <button
                    type="button"
                    data-testid={`announcement-delete-btn-${ann.id}`}
                    onClick={() => void handleDelete(ann.id)}
                    className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg text-2xs font-mono text-ap-muted dark:text-ap-muted-dark hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

export const CommsWorkoutNotesTab: React.FC<{
  activeTeam: TeamSummaryWithRole;
  isStaff: boolean;
  isSampleDemo: boolean;
  onApplyTeam: (t: TeamSummaryWithRole) => void;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], activeTeamId?: string) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({
  activeTeam,
  isStaff,
  isSampleDemo,
  onApplyTeam,
  onTeamsUpdated,
  onNotify,
  onError,
}) => {
  const athletes = useMemo(
    () =>
      (activeTeam.memberships || []).filter(
        (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED'
      ),
    [activeTeam.memberships]
  );
  const [targetMembershipId, setTargetMembershipId] = useState(
    () => athletes[0]?.membershipId || activeTeam.myMembershipId
  );
  const [noteBody, setNoteBody] = useState('');
  const [sending, setSending] = useState(false);

  const comments = useMemo(
    () =>
      [...(activeTeam.workoutComments || [])].sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt))
      ),
    [activeTeam.workoutComments]
  );

  const resolvedTargetId = isStaff
    ? athletes.find((a) => a.membershipId === targetMembershipId)?.membershipId ||
      athletes[0]?.membershipId ||
      activeTeam.myMembershipId
    : activeTeam.myMembershipId;

  const handlePostNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = noteBody.trim();
    if (!clean) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    const guardianCc = Boolean(activeTeam.brand.enableParentGuardianCc);

    if (isSampleDemo) {
      const targetMem = athletes.find((a) => a.membershipId === resolvedTargetId);
      const localNote: TeamWorkoutComment = {
        id: `wcmt-local-${Date.now().toString(36)}`,
        teamId: activeTeam.brand.teamId,
        targetMembershipId: resolvedTargetId,
        targetAthleteName: targetMem?.invitedName || 'Athlete',
        workoutDate: todayIso,
        authorSid: 'local-user',
        authorName: isStaff ? activeTeam.brand.coachDisplayName || 'Coach' : 'Athlete',
        authorRole: activeTeam.myRole,
        body: clean,
        guardianCcApplied: guardianCc,
        guardianVisible: guardianCc,
        createdAt: new Date().toISOString(),
      };
      onApplyTeam({
        ...activeTeam,
        workoutComments: [localNote, ...(activeTeam.workoutComments || [])],
      });
      setNoteBody('');
      onNotify('Workout note saved ✓');
      return;
    }

    setSending(true);
    try {
      const resp = await postTeamWorkoutCommentApi(activeTeam.brand.teamId, {
        targetMembershipId: resolvedTargetId,
        workoutDate: todayIso,
        body: clean,
        guardianCc,
      });
      if (resp.teams && resp.teams.length > 0) {
        onTeamsUpdated(resp.teams, activeTeam.brand.teamId);
      } else if (resp.team) {
        onApplyTeam(resp.team);
      }
      setNoteBody('');
      onNotify('Workout note saved ✓');
    } catch (err) {
      onError(err instanceof TeamLifecycleApiError ? err.message : 'Unable to save workout note.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div data-testid="comms-workout-notes-panel" className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-2.5 bg-stone-50/40 dark:bg-ap-deep-asphalt/30">
        {comments.length === 0 ? (
          <div className="rounded-xl border border-ap-frame/14 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon p-4 text-[13px] text-ap-muted dark:text-ap-muted-dark">
            No workout notes yet. Post a SafeSport-logged session note below.
          </div>
        ) : (
          comments.map((cmt) => (
            <article
              key={cmt.id}
              data-testid={`comms-workout-note-${cmt.id}`}
              className="rounded-xl border border-ap-frame/14 dark:border-ap-edge-dark bg-white dark:bg-ap-carbon px-3.5 py-3 space-y-1.5"
            >
              <header className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-[13px] text-ap-ink dark:text-ap-chalk truncate">
                  {cmt.authorName} → {cmt.targetAthleteName || 'Athlete'}
                </span>
                <time className="shrink-0 font-mono tabular-nums text-2xs text-ap-muted dark:text-ap-muted-dark">
                  {cmt.workoutDate}
                </time>
              </header>
              <p className="text-[13.5px] text-ap-ink/90 dark:text-ap-chalk/90 leading-relaxed break-words">
                {cmt.body}
              </p>
              {cmt.guardianCcApplied && (
                <div className="text-2xs font-mono ap-ink-emerald font-medium inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>Guardian CC</span>
                </div>
              )}
            </article>
          ))
        )}
      </div>

      {activeTeam.myRole !== 'PARENT_FOLLOWER' && (
        <form
          onSubmit={(e) => void handlePostNote(e)}
          className="shrink-0 px-4 py-3 border-t border-ap-frame/14 dark:border-ap-edge-dark bg-white dark:bg-ap-obsidian space-y-2"
        >
          {isStaff && athletes.length > 0 && (
            <select
              aria-label="Select athlete for workout note"
              value={resolvedTargetId}
              onChange={(e) => setTargetMembershipId(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-xl border border-ap-frame/20 dark:border-ap-edge-dark bg-stone-50/70 dark:bg-ap-carbon px-3 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
            >
              {athletes.map((a) => (
                <option key={a.membershipId} value={a.membershipId}>
                  {a.invitedName}
                </option>
              ))}
            </select>
          )}
          <div className="flex items-center gap-2">
            <input
              type="text"
              data-testid="comms-workout-note-input"
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Add workout note (SafeSport CC)..."
              className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-ap-frame/20 dark:border-ap-edge-dark bg-stone-50/70 dark:bg-ap-carbon px-3 text-[13px] text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted/80 dark:placeholder:text-ap-muted-dark/80"
            />
            <button
              type="submit"
              disabled={sending || !noteBody.trim()}
              data-testid="comms-workout-note-send-btn"
              className="ap-btn-primary !min-h-[44px] px-3.5 sm:px-4 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-45"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Post Note</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
