import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  acknowledgeTeamMessageApi,
  deleteTeamCustomSubgroupApi,
  flagTeamMessageApi,
  postTeamMessageApi,
  TeamLifecycleApiError,
  updateTeamMessagingPolicyApi,
} from '../../utils/teamLifecycleApi';
import {
  enqueueChatOutboxMessage,
  flushChatOutbox,
  hydrateChatOutboxFromDexie,
  loadChatOutbox,
  removeChatOutboxMessage,
  type QueuedChatOutboxMessage,
} from '../../utils/chatOutbox';
import {
  copyTextToClipboardSafe,
  formatMessageForRemindOrParentSquare,
} from '../../utils/remindFormatter';
import {
  isIosStandaloneHintNeeded,
} from '../../utils/pushNotificationsClient';
import { useTeamMessagingPush } from './messaging/useTeamMessagingPush';
import {
  CommsAnnouncementsTab,
  CommsWorkoutNotesTab,
} from './CommsHubSecondaryTabs';
import {
  buildDirectThreadsSummary,
  buildLocalDemoTeamMessage,
  downloadMessagingAuditCsv,
  filterVisibleQueuedOutboxMessages,
  filterVisibleTeamMessages,
  getChannelReplyPolicyError,
  isLocalHourInQuietHours,
  resolveDirectThreadAthlete,
  type TeamMessagingDrawerProps as BaseTeamMessagingDrawerProps,
} from './messaging/teamMessagingHelpers';
import {
  TeamMessagingHeaderAndTabs,
  TeamMessagingPushBar,
} from './messaging/TeamMessagingPushBar';
import { TeamMessagingChannelRail } from './messaging/TeamMessagingChannelRail';
import { TeamMessagingFeedAndComposer } from './messaging/TeamMessagingFeedAndComposer';
import type {
  CoachEventGroup,
  TeamMessageChannelScope,
  TeamMessageRecord,
  TeamMessagingPolicy,
  TeamSummaryWithRole,
} from '../../types';

export interface TeamMessagingDrawerProps extends BaseTeamMessagingDrawerProps {
  initialTargetMembershipId?: string | null;
}

const QUEUED_OFFLINE_BADGE_LABEL = 'Queued offline — not delivered yet';

export const TeamMessagingDrawer: React.FC<TeamMessagingDrawerProps> = ({
  isOpen,
  onClose,
  activeTeam,
  myTeams,
  onTeamsUpdated,
  viewerMode = 'ATHLETE',
  initialScope = 'ALL_TEAM',
  initialTargetMembershipId = null,
}) => {
  const [commsTab, setCommsTab] = useState<'CHAT' | 'ANNOUNCEMENTS' | 'WORKOUT_NOTES'>('CHAT');
  const [activeScope, setActiveScope] = useState<TeamMessageChannelScope>(initialScope);
  const [selectedGroup, setSelectedGroup] = useState<CoachEventGroup>(() =>
    activeTeam?.brand?.programDiscipline === 'CROSS_COUNTRY' ? 'DISTANCE' : 'SPRINTS'
  );
  const [selectedSubgroupId, setSelectedSubgroupId] = useState<string>('');
  const [subgroupComposerOpen, setSubgroupComposerOpen] = useState<boolean>(false);
  const [openReceiptMsgId, setOpenReceiptMsgId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [selectedAthleteMembershipId, setSelectedAthleteMembershipId] = useState<string>(
    initialTargetMembershipId || ''
  );
  const [draftBody, setDraftBody] = useState<string>('');
  const [emergencyOverride, setEmergencyOverride] = useState<boolean>(false);
  const [sending, setSending] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<string | null>(null);
  const [queuedOfflineMessages, setQueuedOfflineMessages] = useState<QueuedChatOutboxMessage[]>(() =>
    loadChatOutbox(activeTeam?.brand.teamId)
  );
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [flushingOutbox, setFlushingOutbox] = useState<boolean>(false);
  const iosStandaloneNeeded = useMemo(() => isIosStandaloneHintNeeded(), []);
  const isSampleDemo = Boolean(
    activeTeam?.brand.teamId.startsWith('demo_team_') ||
      activeTeam?.brand.teamId.startsWith('demo-team-')
  );
  const {
    pushEnabled,
    pushCount,
    pushLoading,
    pushNotice,
    pushPanelExpanded,
    setPushPanelExpanded,
    handleToggleDevicePush,
    handleSendTestPush,
  } = useTeamMessagingPush({ isOpen, isSampleDemo, setStatusError });
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const headingId = useId();

  useModalDialog({
    isOpen: Boolean(isOpen && activeTeam),
    onClose,
    dialogRef,
  });

  useEffect(() => {
    if (isOpen) {
      setCommsTab('CHAT');
      setActiveScope(initialScope);
      if (initialTargetMembershipId) {
        setSelectedAthleteMembershipId(initialTargetMembershipId);
      }
      setOpenReceiptMsgId(null);
      setStatusError(null);
      setStatusInfo(null);
    }
  }, [isOpen, initialScope, initialTargetMembershipId]);

  const activeTeamId = activeTeam?.brand.teamId;
  const myTeamsRef = useRef(myTeams);
  myTeamsRef.current = myTeams;

  useEffect(() => {
    if (!isOpen || !activeTeamId) return;
    let cancelled = false;
    const runFlush = () => {
      if (isSampleDemo) return;
      void flushChatOutbox(async (q) => {
        const resp = await postTeamMessageApi({
          teamId: q.teamId,
          channelScope: q.channelScope,
          eventGroup: q.eventGroup,
          customSubgroupId: q.customSubgroupId,
          targetMembershipId: q.targetMembershipId,
          body: q.body,
          clientMessageId: q.localId,
          guardianCc: q.guardianCc ?? true,
          clientLocalHour: q.clientLocalHour,
          isEmergencyOverride: q.isEmergencyOverride,
        });
        if (resp.teams && resp.teams.length > 0) {
          onTeamsUpdated(resp.teams, q.teamId);
        } else if (resp.team) {
          onTeamsUpdated(
            myTeamsRef.current.map((t) =>
              t.brand.teamId === resp.team!.brand.teamId ? resp.team! : t
            ),
            resp.team.brand.teamId
          );
        }
      }, activeTeamId).then((res) => {
        if (cancelled) return;
        setQueuedOfflineMessages(loadChatOutbox(activeTeamId));
        if (res.sentCount > 0) {
          setStatusInfo(`Delivered ${res.sentCount} queued offline message(s) ✓`);
        }
      });
    };
    setQueuedOfflineMessages(loadChatOutbox(activeTeamId));
    void hydrateChatOutboxFromDexie(activeTeamId).then((items) => {
      if (cancelled) return;
      setQueuedOfflineMessages(items);
      if (items.length > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        runFlush();
      }
    });
    const onOutboxEvent = () => {
      if (!cancelled) setQueuedOfflineMessages(loadChatOutbox(activeTeamId));
    };
    window.addEventListener('thresh:chat-outbox-updated', onOutboxEvent);
    window.addEventListener('online', runFlush);
    return () => {
      cancelled = true;
      window.removeEventListener('thresh:chat-outbox-updated', onOutboxEvent);
      window.removeEventListener('online', runFlush);
    };
  }, [activeTeamId, isOpen, isSampleDemo, onTeamsUpdated]);

  const isStaff = Boolean(
    activeTeam &&
      viewerMode === 'COACH' &&
      (activeTeam.myRole === 'HEAD_COACH' ||
        activeTeam.myRole === 'ASSISTANT_COACH' ||
        activeTeam.myRole === 'ATHLETIC_TRAINER' ||
        activeTeam.myRole === 'ORG_ADMIN')
  );
  const canManagePolicy = Boolean(
    activeTeam &&
      viewerMode === 'COACH' &&
      (activeTeam.myRole === 'HEAD_COACH' || activeTeam.myRole === 'ORG_ADMIN')
  );

  const policy: TeamMessagingPolicy = useMemo(
    () =>
      activeTeam?.messagingPolicy || {
        athleteRepliesEnabled: true,
        quietHoursStartHour: 21,
        quietHoursEndHour: 6,
        requireGuardianCcForMinors: Boolean(
          activeTeam?.brand.orgType === 'HIGH_SCHOOL' || activeTeam?.brand.defaultSafeSportShield
        ),
      },
    [activeTeam]
  );

  const athleteMembers = useMemo(
    () => (activeTeam?.memberships || []).filter((m) => m.role === 'ATHLETE' && m.status !== 'REVOKED'),
    [activeTeam?.memberships]
  );

  const resolvedDirectAthlete = useMemo(
    () =>
      resolveDirectThreadAthlete({
        isStaff,
        activeTeam,
        athleteMembers,
        selectedAthleteMembershipId,
      }),
    [activeTeam, athleteMembers, isStaff, selectedAthleteMembershipId]
  );

  const directThreads = useMemo(
    () =>
      buildDirectThreadsSummary({
        isStaff,
        teamMessages: activeTeam?.teamMessages || [],
        athleteMembers,
      }),
    [activeTeam?.teamMessages, athleteMembers, isStaff]
  );

  const localHour = new Date().getHours();
  const isQuietHours = isLocalHourInQuietHours(policy, localHour);

  const resolvedSubgroupId = useMemo(() => {
    const groups = activeTeam?.customSubgroups || [];
    if (selectedSubgroupId && groups.some((g) => g.id === selectedSubgroupId)) {
      return selectedSubgroupId;
    }
    return groups[0]?.id || '';
  }, [activeTeam?.customSubgroups, selectedSubgroupId]);

  const visibleMessages = useMemo(
    () =>
      filterVisibleTeamMessages({
        teamMessages: activeTeam?.teamMessages || [],
        isStaff,
        myRole: activeTeam?.myRole,
        activeScope,
        selectedGroup,
        resolvedSubgroupId,
        resolvedDirectAthlete,
      }),
    [
      activeScope,
      activeTeam?.myRole,
      activeTeam?.teamMessages,
      isStaff,
      resolvedDirectAthlete,
      resolvedSubgroupId,
      selectedGroup,
    ]
  );

  const visibleQueuedMessages = useMemo(
    () =>
      filterVisibleQueuedOutboxMessages({
        queuedOfflineMessages,
        activeTeamId: activeTeam?.brand.teamId,
        activeScope,
        selectedGroup,
        resolvedSubgroupId,
        resolvedDirectAthlete,
      }),
    [
      activeScope,
      activeTeam?.brand.teamId,
      queuedOfflineMessages,
      resolvedDirectAthlete,
      resolvedSubgroupId,
      selectedGroup,
    ]
  );

  if (!isOpen || !activeTeam) return null;

  const applyUpdatedTeam = (updated: TeamSummaryWithRole) => {
    onTeamsUpdated(
      myTeams.map((t) => (t.brand.teamId === updated.brand.teamId ? updated : t)),
      updated.brand.teamId
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draftBody.trim();
    if (!clean) return;
    setStatusError(null);
    setStatusInfo(null);

    const replyPolicyError = getChannelReplyPolicyError({
      isStaff,
      myRole: activeTeam.myRole,
      activeScope,
      policy,
    });
    if (replyPolicyError) {
      setStatusError(replyPolicyError);
      return;
    }

    const activeSubgroup =
      activeScope === 'CUSTOM_SUBGROUP'
        ? (activeTeam.customSubgroups || []).find((g) => g.id === resolvedSubgroupId)
        : undefined;
    if (activeScope === 'CUSTOM_SUBGROUP' && !activeSubgroup) {
      setStatusError('Select or create a custom sub-group before posting.');
      return;
    }

    const fallbackLocalSend = () => {
      const newMsg = buildLocalDemoTeamMessage({
        activeTeam,
        activeScope,
        selectedGroup,
        activeSubgroup,
        resolvedDirectAthlete,
        isStaff,
        body: clean,
        policy,
        isQuietHours,
        emergencyOverride,
      });
      applyUpdatedTeam({
        ...activeTeam,
        teamMessages: [newMsg, ...(activeTeam.teamMessages || [])].slice(0, 500),
      });
      setDraftBody('');
      setStatusInfo(
        activeScope === 'DIRECT_TRANSPARENT'
          ? 'Sent with SafeSport Guardian & Staff CC ✓'
          : 'Message sent ✓'
      );
    };

    if (isSampleDemo) {
      fallbackLocalSend();
      return;
    }

    const queueOffline = () => {
      const queued = enqueueChatOutboxMessage({
        teamId: activeTeam.brand.teamId,
        channelScope: activeScope,
        eventGroup: activeScope === 'EVENT_GROUP' ? selectedGroup : undefined,
        customSubgroupId: activeSubgroup?.id,
        targetMembershipId:
          activeScope === 'DIRECT_TRANSPARENT'
            ? resolvedDirectAthlete?.membershipId
            : undefined,
        body: clean,
        guardianCc: true,
        clientLocalHour: localHour,
        isEmergencyOverride: emergencyOverride,
      });
      if (queued) {
        setQueuedOfflineMessages(loadChatOutbox(activeTeam.brand.teamId));
      }
      setDraftBody('');
      setStatusInfo('Saved offline — will auto-send when back online.');
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      queueOffline();
      return;
    }

    setSending(true);
    try {
      const resp = await postTeamMessageApi({
        teamId: activeTeam.brand.teamId,
        channelScope: activeScope,
        eventGroup: activeScope === 'EVENT_GROUP' ? selectedGroup : undefined,
        customSubgroupId: activeSubgroup?.id,
        targetMembershipId:
          activeScope === 'DIRECT_TRANSPARENT' ? resolvedDirectAthlete?.membershipId : undefined,
        body: clean,
        guardianCc: true,
        clientLocalHour: localHour,
        isEmergencyOverride: emergencyOverride,
      });
      if (resp.teams && resp.teams.length > 0) {
        onTeamsUpdated(resp.teams, activeTeam.brand.teamId);
      } else if (resp.team) {
        applyUpdatedTeam(resp.team);
      }
      setDraftBody('');
      setStatusInfo(
        (resp.emailFallbackCount || 0) > 0
          ? `Message delivered + ${resp.emailFallbackCount} email fallback(s) ✓`
          : 'Message delivered ✓'
      );
    } catch (err) {
      if (err instanceof TeamLifecycleApiError) {
        setStatusError(err.message);
      } else {
        queueOffline();
      }
    } finally {
      setSending(false);
    }
  };

  const handleRetryQueuedMessage = async (item: QueuedChatOutboxMessage) => {
    setStatusError(null);
    setStatusInfo(null);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatusError('Still offline — reconnect to deliver queued message.');
      return;
    }
    setRetryingId(item.localId);
    try {
      const resp = await postTeamMessageApi({
        teamId: item.teamId,
        channelScope: item.channelScope,
        eventGroup: item.eventGroup,
        customSubgroupId: item.customSubgroupId,
        targetMembershipId: item.targetMembershipId,
        body: item.body,
        guardianCc: item.guardianCc ?? true,
        clientLocalHour: item.clientLocalHour,
        isEmergencyOverride: item.isEmergencyOverride,
      });
      if (resp.teams && resp.teams.length > 0) {
        onTeamsUpdated(resp.teams, item.teamId);
      } else if (resp.team) {
        applyUpdatedTeam(resp.team);
      }
      removeChatOutboxMessage(item.localId);
      setQueuedOfflineMessages(loadChatOutbox(activeTeam.brand.teamId));
      setStatusInfo('Message delivered ✓');
    } catch (err) {
      if (err instanceof TeamLifecycleApiError) {
        setStatusError(err.message);
      } else {
        setStatusError('Network error — queued message could not be delivered yet.');
      }
    } finally {
      setRetryingId(null);
    }
  };

  const handleFlushAllOutbox = async () => {
    setStatusError(null);
    setFlushingOutbox(true);
    try {
      const res = await flushChatOutbox(async (q) => {
        const resp = await postTeamMessageApi({
          teamId: q.teamId,
          channelScope: q.channelScope,
          eventGroup: q.eventGroup,
          customSubgroupId: q.customSubgroupId,
          targetMembershipId: q.targetMembershipId,
          body: q.body,
          guardianCc: q.guardianCc ?? true,
          clientLocalHour: q.clientLocalHour,
          isEmergencyOverride: q.isEmergencyOverride,
        });
        if (resp.teams && resp.teams.length > 0) {
          onTeamsUpdated(resp.teams, q.teamId);
        } else if (resp.team) {
          applyUpdatedTeam(resp.team);
        }
      }, activeTeam.brand.teamId);
      setQueuedOfflineMessages(loadChatOutbox(activeTeam.brand.teamId));
      if (res.sentCount > 0) {
        setStatusInfo(`Delivered ${res.sentCount} queued offline message(s) ✓`);
      } else if (res.lastError) {
        setStatusError(res.lastError);
      }
    } finally {
      setFlushingOutbox(false);
    }
  };

  const handleCopyRemindMessage = async (msg: TeamMessageRecord) => {
    const scopeLabel =
      msg.channelScope === 'PARENTS_ONLY'
        ? 'Parents & Guardians Notice'
        : msg.channelScope === 'CUSTOM_SUBGROUP' && msg.customSubgroupName
          ? msg.customSubgroupName
          : undefined;
    const formatted = formatMessageForRemindOrParentSquare({
      teamShortName: activeTeam.brand.shortName || activeTeam.brand.name,
      teamSlug: activeTeam.brand.slug,
      senderName: msg.senderName,
      categoryLabel: scopeLabel,
      body: msg.body,
    });
    const ok = await copyTextToClipboardSafe(formatted);
    setCopiedMsgId(msg.id);
    setStatusInfo(ok ? 'Copied for Remind / ParentSquare ✓' : formatted);
    window.setTimeout(() => {
      setCopiedMsgId((prev) => (prev === msg.id ? null : prev));
    }, 2400);
  };

  const handleDeleteSubgroup = async (subgroupId: string) => {
    if (isSampleDemo) {
      applyUpdatedTeam({
        ...activeTeam,
        customSubgroups: (activeTeam.customSubgroups || []).filter((g) => g.id !== subgroupId),
      });
      setSelectedSubgroupId('');
      return;
    }
    try {
      const resp = await deleteTeamCustomSubgroupApi({
        teamId: activeTeam.brand.teamId,
        subgroupId,
      });
      if (resp.teams && resp.teams.length > 0) {
        onTeamsUpdated(resp.teams, activeTeam.brand.teamId);
      } else if (resp.team) {
        applyUpdatedTeam(resp.team);
      }
      setSelectedSubgroupId('');
    } catch (err) {
      setStatusError(
        err instanceof TeamLifecycleApiError ? err.message : 'Unable to delete sub-group.'
      );
    }
  };

  const handleAck = async (msgId: string) => {
    setStatusError(null);
    const localAck = () => {
      applyUpdatedTeam({
        ...activeTeam,
        teamMessages: (activeTeam.teamMessages || []).map((m) =>
          m.id === msgId
            ? {
                ...m,
                acknowledgedByMembershipIds: Array.from(
                  new Set([...(m.acknowledgedByMembershipIds || []), activeTeam.myMembershipId])
                ),
              }
            : m
        ),
      });
    };
    if (isSampleDemo) {
      localAck();
      return;
    }
    try {
      const resp = await acknowledgeTeamMessageApi({ teamId: activeTeam.brand.teamId, messageId: msgId });
      if (resp.teams && resp.teams.length > 0) onTeamsUpdated(resp.teams, activeTeam.brand.teamId);
      else if (resp.team) applyUpdatedTeam(resp.team);
    } catch (err) {
      setStatusError(
        err instanceof TeamLifecycleApiError
          ? err.message
          : 'Offline — acknowledgement not saved. Reconnect and try again.'
      );
    }
  };

  const handleFlag = async (msgId: string) => {
    setStatusError(null);
    const localFlag = () => {
      applyUpdatedTeam({
        ...activeTeam,
        teamMessages: (activeTeam.teamMessages || []).map((m) =>
          m.id === msgId ? { ...m, flaggedForAdminReview: true } : m
        ),
      });
      setStatusInfo('Flagged for Athletic Administrator review.');
    };
    if (isSampleDemo) {
      localFlag();
      return;
    }
    try {
      const resp = await flagTeamMessageApi({ teamId: activeTeam.brand.teamId, messageId: msgId });
      if (resp.teams && resp.teams.length > 0) onTeamsUpdated(resp.teams, activeTeam.brand.teamId);
      else if (resp.team) applyUpdatedTeam(resp.team);
      setStatusInfo('Flagged for Athletic Administrator review.');
    } catch (err) {
      setStatusError(
        err instanceof TeamLifecycleApiError
          ? err.message
          : 'Offline — message flag not saved. Reconnect and try again.'
      );
    }
  };

  const handleToggleAthleteReplies = async () => {
    setStatusError(null);
    const nextVal = !policy.athleteRepliesEnabled;
    const localUpdate = () => {
      applyUpdatedTeam({ ...activeTeam, messagingPolicy: { ...policy, athleteRepliesEnabled: nextVal } });
    };
    if (isSampleDemo) {
      localUpdate();
      return;
    }
    try {
      const resp = await updateTeamMessagingPolicyApi({
        teamId: activeTeam.brand.teamId,
        athleteRepliesEnabled: nextVal,
      });
      if (resp.teams && resp.teams.length > 0) onTeamsUpdated(resp.teams, activeTeam.brand.teamId);
      else if (resp.team) applyUpdatedTeam(resp.team);
    } catch (err) {
      setStatusError(
        err instanceof TeamLifecycleApiError
          ? err.message
          : 'Offline — messaging policy update failed. Reconnect and try again.'
      );
    }
  };

  const handleExportAuditCsv = () => {
    downloadMessagingAuditCsv(activeTeam);
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      tabIndex={-1}
      data-testid="team-messaging-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-stretch justify-end bg-black/55"
    >
      <div className="w-full max-w-xl h-[92dvh] max-h-[92dvh] sm:h-full sm:max-h-none overflow-hidden rounded-t-2xl sm:rounded-none bg-[#F6F3EC] dark:bg-[#121413] text-[#121413] dark:text-[#F6F3EC] border-t sm:border-t-0 sm:border-l border-[var(--mr-wb-hairline)] flex flex-col shadow-2xl min-w-0">
        <div
          aria-hidden="true"
          className="w-9 h-1 rounded-full bg-black/15 dark:bg-white/20 mx-auto mt-2 mb-0.5 shrink-0 sm:hidden"
        />
        <TeamMessagingHeaderAndTabs
          headingId={headingId}
          activeTeam={activeTeam}
          canManagePolicy={canManagePolicy}
          policy={policy}
          onToggleAthleteReplies={() => void handleToggleAthleteReplies()}
          onExportAuditCsv={handleExportAuditCsv}
          onClose={onClose}
          commsTab={commsTab}
          onSelectTab={(tab) => {
            setCommsTab(tab);
            setStatusError(null);
            setStatusInfo(null);
          }}
        />

        <TeamMessagingPushBar
          pushEnabled={pushEnabled}
          pushPanelExpanded={pushPanelExpanded}
          setPushPanelExpanded={setPushPanelExpanded}
          pushCount={pushCount}
          pushNotice={pushNotice}
          iosStandaloneNeeded={iosStandaloneNeeded}
          isSampleDemo={isSampleDemo}
          pushLoading={pushLoading}
          onSendTestPush={() => void handleSendTestPush()}
          onToggleDevicePush={() => void handleToggleDevicePush()}
        />

        {commsTab === 'ANNOUNCEMENTS' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <CommsAnnouncementsTab
              activeTeam={activeTeam}
              isStaff={isStaff}
              isSampleDemo={isSampleDemo}
              onApplyTeam={applyUpdatedTeam}
              onTeamsUpdated={onTeamsUpdated}
              onNotify={(msg) => {
                setStatusError(null);
                setStatusInfo(msg);
              }}
              onError={(msg) => setStatusError(msg)}
            />
          </div>
        )}

        {commsTab === 'WORKOUT_NOTES' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <CommsWorkoutNotesTab
              activeTeam={activeTeam}
              isStaff={isStaff}
              isSampleDemo={isSampleDemo}
              onApplyTeam={applyUpdatedTeam}
              onTeamsUpdated={onTeamsUpdated}
              onNotify={(msg) => {
                setStatusError(null);
                setStatusInfo(msg);
              }}
              onError={(msg) => setStatusError(msg)}
            />
          </div>
        )}

        {commsTab === 'CHAT' && (
          <>
            <TeamMessagingChannelRail
              activeTeam={activeTeam}
              isStaff={isStaff}
              isSampleDemo={isSampleDemo}
              activeScope={activeScope}
              setActiveScope={setActiveScope}
              setStatusError={setStatusError}
              setStatusInfo={setStatusInfo}
              setOpenReceiptMsgId={setOpenReceiptMsgId}
              selectedGroup={selectedGroup}
              setSelectedGroup={setSelectedGroup}
              resolvedSubgroupId={resolvedSubgroupId}
              setSelectedSubgroupId={setSelectedSubgroupId}
              subgroupComposerOpen={subgroupComposerOpen}
              setSubgroupComposerOpen={setSubgroupComposerOpen}
              onApplyTeam={applyUpdatedTeam}
              onTeamsUpdated={onTeamsUpdated}
              onDeleteSubgroup={(sgId) => void handleDeleteSubgroup(sgId)}
              athleteMembers={athleteMembers}
              resolvedDirectAthlete={resolvedDirectAthlete}
              setSelectedAthleteMembershipId={setSelectedAthleteMembershipId}
              directThreads={directThreads}
              isQuietHours={isQuietHours}
              policy={policy}
              emergencyOverride={emergencyOverride}
              setEmergencyOverride={setEmergencyOverride}
            />

            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <TeamMessagingFeedAndComposer
                activeTeam={activeTeam}
                isStaff={isStaff}
                activeScope={activeScope}
                queuedOfflineMessages={queuedOfflineMessages}
                visibleMessages={visibleMessages}
                visibleQueuedMessages={visibleQueuedMessages}
                flushingOutbox={flushingOutbox}
                onFlushAllOutbox={() => void handleFlushAllOutbox()}
                openReceiptMsgId={openReceiptMsgId}
                setOpenReceiptMsgId={setOpenReceiptMsgId}
                copiedMsgId={copiedMsgId}
                onAck={(id) => void handleAck(id)}
                onCopyRemindMessage={(msg) => void handleCopyRemindMessage(msg)}
                onFlag={(id) => void handleFlag(id)}
                retryingId={retryingId}
                onRetryQueuedMessage={(item) => void handleRetryQueuedMessage(item)}
                queuedOfflineBadgeLabel={QUEUED_OFFLINE_BADGE_LABEL}
                draftBody={draftBody}
                setDraftBody={setDraftBody}
                sending={sending}
                statusError={statusError}
                statusInfo={statusInfo}
                onSend={(e) => void handleSend(e)}
              />
            </div>
          </>
        )}

        {commsTab !== 'CHAT' && (statusError || statusInfo) && (
          <div className="shrink-0 px-4 py-2 border-t border-[var(--mr-wb-hairline)] bg-[#FAF8F4] dark:bg-[#161917]">
            {statusError && (
              <div role="alert" className="text-2xs font-mono text-[#B83A24] dark:text-[#F07A65]">
                {statusError}
              </div>
            )}
            {statusInfo && (
              <div className="text-2xs font-mono text-[#1E4D36] dark:text-[#86EFAC]">
                {statusInfo}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
