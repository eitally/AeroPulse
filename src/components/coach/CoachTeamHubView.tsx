import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CoachComplexityTier,
  CoachEventGroup,
  ConnectedAthleteRecord,
  NcaaCaraSeasonSegment,
  PlannedWorkoutEvent,
  SessionCheckInRecord,
  TeamAuditLogEntry,
  TeamMessageChannelScope,
  TeamSummaryWithRole,
  UnifiedActivity,
} from '../../types';
import {
  buildNcaaCaraComplianceCsv,
  summarizeNcaaCaraWeeklyHours,
  type NcaaCaraCsvRow,
} from '../../physiology/scholasticEngine';
import {
  COACH_EVENT_GROUP_OPTIONS,
  doesCoachOwnAthlete,
} from '../../physiology/teamOnboardingEngine';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import {
  memberHasEmergencyIce,
  openEmergencyIceBinderPrintWindow,
} from '../../utils/emergencyIceBinderHelper';
import {
  approveParentChildLinkApi,
  fetchTeamAuditLogApi,
} from '../../utils/teamLifecycleApi';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { WorkspaceErrorBoundary } from '../WorkspaceErrorBoundary';
import { MobileBottomSheet } from '../MobileBottomSheet';
import { CoachExecutionDigestPanel } from '../CoachExecutionDigestPanel';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  Globe,
  HeartPulse,
  Lock,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
} from '../icons/PhosphorIcons';

const TeamManagementPanel = lazyWithRetry(
  () => import('../TeamManagementPanel').then((m) => ({ default: m.TeamManagementPanel })),
  { chunkKey: 'TeamManagementPanel', restoreTab: 'coach' }
);
const TeamSeasonManagerPanel = lazyWithRetry(
  () => import('../team/TeamSeasonManagerPanel').then((m) => ({ default: m.TeamSeasonManagerPanel })),
  { chunkKey: 'TeamSeasonManagerPanel', restoreTab: 'coach' }
);
const AthleticTrainerInjuryHub = lazyWithRetry(
  () =>
    import('./AthleticTrainerInjuryHub').then((m) => ({
      default: m.AthleticTrainerInjuryHub,
    })),
  { chunkKey: 'AthleticTrainerInjuryHub', restoreTab: 'coach' }
);
const DesktopLiveDossierRail = lazyWithRetry(
  () =>
    import('./DesktopLiveDossierRail').then((m) => ({
      default: m.DesktopLiveDossierRail,
    })),
  { chunkKey: 'DesktopLiveDossierRail', restoreTab: 'coach' }
);

export type TeamHubSubView = 'ROSTER' | 'HEALTH';
type InternalTeamHubTab = 'ROSTER' | 'READINESS' | 'HEALTH' | 'SETTINGS';

export interface CoachTeamHubViewProps {
  subView: TeamHubSubView;
  onSelectSubView: (view: TeamHubSubView) => void;
  coachScopeControl?: React.ReactNode;
  activeInjuryBadgeCount: number;
  flaggedTriageCount?: number;
  todayIso: string;
  activeTeam: TeamSummaryWithRole | null;
  myTeams: TeamSummaryWithRole[];
  activeTeamId: string | null;
  resendConfigured: boolean;
  isSampleDemoMode: boolean;
  primaryAthleteDisplayName: string;
  complexityTier: CoachComplexityTier;
  effectiveAllowedEventGroups?: CoachEventGroup[];
  connectedAthletesOnly: ConnectedAthleteRecord[];
  scopedConnectedAthletes: ConnectedAthleteRecord[];
  effectivePlannedEvents: PlannedWorkoutEvent[];
  effectiveActivities: UnifiedActivity[];
  selfSessionCheckIns: SessionCheckInRecord[];
  showNcaaCara: boolean;
  openCreateTeamOnSwitch: boolean;
  openBillingPlanOnRoster: 'DISTRICT_2000' | null;
  onConsumedInitialBilling: () => void;
  onSelectActiveTeam: (teamId: string | null) => void;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], nextActiveTeamId?: string | null) => void;
  onQuickInspectDrawer: (athleteId: string) => void;
  onInspectAthlete: (athleteId: string) => void;
  onOpenTeamPlan: () => void;
  onOpenClipboard: () => void;
  onOpenExternalSync: () => void;
  onOpenPublicTeamHub?: (slugOrCode: string) => void;
  onOpenTeamMessages?: (scope?: TeamMessageChannelScope, targetMembershipId?: string) => void;
  onOpenExpandToTrack?: () => void;
}

function stripTeamMemPrefix(id: string): string {
  return id.startsWith('team-mem-') ? id.slice('team-mem-'.length) : id;
}

export const CoachTeamHubView: React.FC<CoachTeamHubViewProps> = ({
  subView,
  onSelectSubView,
  coachScopeControl,
  activeInjuryBadgeCount,
  flaggedTriageCount,
  todayIso,
  activeTeam,
  myTeams,
  activeTeamId,
  resendConfigured,
  isSampleDemoMode,
  primaryAthleteDisplayName,
  complexityTier,
  effectiveAllowedEventGroups,
  connectedAthletesOnly,
  scopedConnectedAthletes,
  effectivePlannedEvents,
  effectiveActivities,
  selfSessionCheckIns,
  showNcaaCara,
  openCreateTeamOnSwitch,
  openBillingPlanOnRoster,
  onConsumedInitialBilling,
  onSelectActiveTeam,
  onTeamsUpdated,
  onQuickInspectDrawer,
  onInspectAthlete,
  onOpenTeamPlan,
  onOpenClipboard,
  onOpenExternalSync,
  onOpenPublicTeamHub,
  onOpenTeamMessages,
  onOpenExpandToTrack,
}) => {
  const [activeTab, setActiveTab] = useState<InternalTeamHubTab>(
    openCreateTeamOnSwitch || openBillingPlanOnRoster ? 'SETTINGS' : subView
  );
  const prevParentSubViewRef = useRef<TeamHubSubView>(subView);

  const [caraSegment, setCaraSegment] = useState<NcaaCaraSeasonSegment>('IN_SEASON');
  const [caraStrengthHours, setCaraStrengthHours] = useState<number>(0);
  const [caraMeetingHours, setCaraMeetingHours] = useState<number>(0);
  const [caraVaraHours, setCaraVaraHours] = useState<number>(0);
  const [showCaraPanel, setShowCaraPanel] = useState<boolean>(false);
  const isCompactViewport = useIsMobileViewport(1024);
  const [hoveredAthleteId, setHoveredAthleteId] = useState<string | null>(null);
  const [pinnedAthleteId, setPinnedAthleteId] = useState<string | null>(null);
  const [desktopDossierOpen, setDesktopDossierOpen] = useState<boolean>(true);
  const hoverTimerRef = useRef<number | null>(null);

  // Mobile (<768px) clean search, segmented pod filter, and tools sheet state
  const [mobileSearchQuery, setMobileSearchQuery] = useState<string>('');
  const [mobilePodFilter, setMobilePodFilter] = useState<
    'ALL' | 'FLAGGED' | 'DIST' | 'SPRINTS' | 'FIELD'
  >('ALL');
  const [mobileToolsSheetOpen, setMobileToolsSheetOpen] = useState<boolean>(false);
  const [mobileAuditSheetOpen, setMobileAuditSheetOpen] = useState<boolean>(false);
  const [mobileAuditEntries, setMobileAuditEntries] = useState<TeamAuditLogEntry[]>([]);
  const [mobileAuditLoading, setMobileAuditLoading] = useState<boolean>(false);
  const [mobileAuditError, setMobileAuditError] = useState<string | null>(null);
  const [mobileNotice, setMobileNotice] = useState<string | null>(null);

  useEffect(() => {
    if (prevParentSubViewRef.current !== subView) {
      prevParentSubViewRef.current = subView;
      setActiveTab(subView);
    }
  }, [subView]);

  useEffect(() => {
    if (openCreateTeamOnSwitch || openBillingPlanOnRoster) {
      setActiveTab('SETTINGS');
    }
  }, [openCreateTeamOnSwitch, openBillingPlanOnRoster]);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  const selectTab = useCallback(
    (next: InternalTeamHubTab) => {
      setActiveTab(next);
      if (next === 'HEALTH') {
        prevParentSubViewRef.current = 'HEALTH';
        if (subView !== 'HEALTH') onSelectSubView('HEALTH');
      } else {
        prevParentSubViewRef.current = 'ROSTER';
        if (subView !== 'ROSTER') onSelectSubView('ROSTER');
      }
    },
    [onSelectSubView, subView]
  );

  const scheduleHoverAthlete = useCallback((athleteId: string) => {
    if (hoverTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(hoverTimerRef.current);
    }
    if (typeof window === 'undefined') {
      setHoveredAthleteId(athleteId);
      return;
    }
    hoverTimerRef.current = window.setTimeout(() => {
      setHoveredAthleteId(athleteId);
      hoverTimerRef.current = null;
    }, 120);
  }, []);

  const handleTogglePin = useCallback((athleteId: string) => {
    setPinnedAthleteId((prev) => (prev === athleteId ? null : athleteId));
  }, []);

  const membershipToAthleteId = useMemo(() => {
    const map = new Map<string, string>();
    for (const ath of scopedConnectedAthletes) {
      map.set(ath.id, ath.id);
      map.set(stripTeamMemPrefix(ath.id), ath.id);
    }
    return map;
  }, [scopedConnectedAthletes]);

  const handleHoverRosterMember = useCallback(
    (membershipId: string) => {
      const athId = membershipToAthleteId.get(membershipId);
      if (athId) scheduleHoverAthlete(athId);
    },
    [membershipToAthleteId, scheduleHoverAthlete]
  );

  const handleSelectRosterMember = useCallback(
    (membershipId: string) => {
      const athId = membershipToAthleteId.get(membershipId);
      if (athId) {
        setHoveredAthleteId(athId);
        setPinnedAthleteId(athId);
        setDesktopDossierOpen(true);
      }
    },
    [membershipToAthleteId]
  );

  const activeRosterMemberId = useMemo(() => {
    const id = pinnedAthleteId || hoveredAthleteId;
    return id ? stripTeamMemPrefix(id) : null;
  }, [pinnedAthleteId, hoveredAthleteId]);

  const readinessAttentionCount = useMemo(
    () =>
      typeof flaggedTriageCount === 'number'
        ? flaggedTriageCount
        : scopedConnectedAthletes.filter(
            (ath) =>
              ath.teamMemberStatus === 'INJURED' ||
              (ath.sessionCheckIns || []).some(
                (c) => c.painFlag && String(c.date || '').slice(0, 10) === todayIso
              )
          ).length,
    [flaggedTriageCount, scopedConnectedAthletes, todayIso]
  );

  const activeAthleteCount = useMemo(
    () =>
      activeTeam
        ? activeTeam.memberships.filter(
            (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED'
          ).length
        : scopedConnectedAthletes.length,
    [activeTeam, scopedConnectedAthletes.length]
  );

  const [approvingParentId, setApprovingParentId] = useState<string | null>(null);
  const [selectedAthleteByParent, setSelectedAthleteByParent] = useState<Record<string, string>>({});
  const [parentLinkError, setParentLinkError] = useState<string | null>(null);

  const canApproveParentLinks = Boolean(
    activeTeam &&
      (activeTeam.myRole === 'HEAD_COACH' ||
        activeTeam.myRole === 'ASSISTANT_COACH' ||
        activeTeam.myRole === 'ORG_ADMIN')
  );

  const rosterAthleteMembers = useMemo(
    () =>
      (activeTeam?.memberships || []).filter(
        (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED'
      ),
    [activeTeam?.memberships]
  );

  const pendingParentLinks = useMemo(() => {
    if (!canApproveParentLinks) return [];
    const rows: Array<{
      parent: (typeof rosterAthleteMembers)[number];
      requestedChildName: string;
      requestKey: string;
      requestIndex: number;
    }> = [];
    for (const m of activeTeam?.memberships || []) {
      if (m.role !== 'PARENT_FOLLOWER' || m.status === 'REVOKED') continue;
      const names =
        Array.isArray(m.pendingChildNames) && m.pendingChildNames.length > 0
          ? m.pendingChildNames
          : m.pendingChildName
            ? [m.pendingChildName]
            : [];
      names.forEach((childName, idx) => {
        const clean = childName.trim();
        if (!clean) return;
        rows.push({
          parent: m,
          requestedChildName: clean,
          requestKey: idx === 0 ? m.membershipId : `${m.membershipId}::${idx}`,
          requestIndex: idx,
        });
      });
    }
    return rows;
  }, [canApproveParentLinks, activeTeam?.memberships]);

  const resolveSuggestedAthleteId = useCallback(
    (requestKey: string, pendingName?: string): string => {
      if (selectedAthleteByParent[requestKey]) {
        return selectedAthleteByParent[requestKey];
      }
      const clean = String(pendingName || '').trim().toLowerCase();
      if (clean) {
        const exact = rosterAthleteMembers.find(
          (a) => a.invitedName.trim().toLowerCase() === clean
        );
        if (exact) return exact.membershipId;
        const partial = rosterAthleteMembers.find((a) =>
          a.invitedName.trim().toLowerCase().includes(clean)
        );
        if (partial) return partial.membershipId;
      }
      return '';
    },
    [selectedAthleteByParent, rosterAthleteMembers]
  );

  const handleRejectParentLink = async (
    parentMembershipId: string,
    requestedChildName: string,
    requestKey: string
  ) => {
    if (!activeTeam) return;
    setApprovingParentId(requestKey);
    setParentLinkError(null);
    try {
      if (isSampleDemoMode || activeTeam.brand.teamId.startsWith('demo_')) {
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          memberships: activeTeam.memberships.map((m) => {
            if (m.membershipId !== parentMembershipId) return m;
            const prevNames =
              Array.isArray(m.pendingChildNames) && m.pendingChildNames.length > 0
                ? m.pendingChildNames
                : m.pendingChildName
                  ? [m.pendingChildName]
                  : [];
            const remaining = prevNames.filter(
              (n) => n.trim().toLowerCase() !== requestedChildName.trim().toLowerCase()
            );
            return {
              ...m,
              pendingChildNames: remaining.length > 0 ? remaining : undefined,
              pendingChildName: remaining[0],
              ...(remaining.length === 0 ? { status: 'REVOKED' as const } : {}),
            };
          }),
        };
        onTeamsUpdated(
          myTeams.map((t) => (t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t)),
          updatedTeam.brand.teamId
        );
      } else {
        const res = await approveParentChildLinkApi(
          activeTeam.brand.teamId,
          parentMembershipId,
          '',
          'REJECT',
          requestedChildName
        );
        if (res.teams && res.teams.length > 0) {
          onTeamsUpdated(res.teams, res.team?.brand.teamId || activeTeam.brand.teamId);
        } else if (res.team) {
          onTeamsUpdated(
            myTeams.map((t) => (t.brand.teamId === res.team!.brand.teamId ? res.team! : t)),
            res.team.brand.teamId
          );
        }
      }
    } catch (err) {
      setParentLinkError(
        err instanceof Error ? err.message : 'Unable to reject parent-student link request.'
      );
    } finally {
      setApprovingParentId(null);
    }
  };

  const handleApproveParentLink = async (
    parentMembershipId: string,
    athleteMembershipId: string,
    requestedChildName: string,
    requestKey: string
  ) => {
    if (!activeTeam || !athleteMembershipId) return;
    setApprovingParentId(requestKey);
    setParentLinkError(null);
    try {
      if (isSampleDemoMode || activeTeam.brand.teamId.startsWith('demo_')) {
        const parentMem = activeTeam.memberships.find((m) => m.membershipId === parentMembershipId);
        const updatedTeam: TeamSummaryWithRole = {
          ...activeTeam,
          memberships: activeTeam.memberships.map((m) => {
            if (m.membershipId === parentMembershipId) {
              const prevNames =
                Array.isArray(m.pendingChildNames) && m.pendingChildNames.length > 0
                  ? m.pendingChildNames
                  : m.pendingChildName
                    ? [m.pendingChildName]
                    : [];
              const remaining = prevNames.filter(
                (n) => n.trim().toLowerCase() !== requestedChildName.trim().toLowerCase()
              );
              return {
                ...m,
                pendingChildNames: remaining.length > 0 ? remaining : undefined,
                pendingChildName: remaining[0],
              };
            }
            if (m.membershipId === athleteMembershipId && parentMem?.invitedEmail) {
              const prevGuardians = Array.isArray(m.guardians) ? m.guardians : [];
              const exists = prevGuardians.some(
                (g) => g.email?.toLowerCase() === parentMem.invitedEmail?.toLowerCase()
              );
              return {
                ...m,
                parentGuardianEmail: m.parentGuardianEmail || parentMem.invitedEmail,
                guardians: exists
                  ? prevGuardians
                  : [
                      ...prevGuardians,
                      {
                        name: parentMem.invitedName,
                        email: parentMem.invitedEmail,
                        relationship: 'Parent / Guardian',
                      },
                    ],
              };
            }
            return m;
          }),
        };
        onTeamsUpdated(
          myTeams.map((t) => (t.brand.teamId === updatedTeam.brand.teamId ? updatedTeam : t)),
          updatedTeam.brand.teamId
        );
      } else {
        const res = await approveParentChildLinkApi(
          activeTeam.brand.teamId,
          parentMembershipId,
          athleteMembershipId,
          'APPROVE',
          requestedChildName
        );
        if (res.teams && res.teams.length > 0) {
          onTeamsUpdated(res.teams, activeTeam.brand.teamId);
        } else if (res.team) {
          onTeamsUpdated(
            myTeams.map((t) => (t.brand.teamId === res.team!.brand.teamId ? res.team! : t)),
            res.team.brand.teamId
          );
        }
      }
    } catch (err) {
      setParentLinkError(
        err instanceof Error ? err.message : 'Unable to approve parent-student link.'
      );
    } finally {
      setApprovingParentId(null);
    }
  };

  const connectedByMemberId = useMemo(() => {
    const map = new Map<string, ConnectedAthleteRecord>();
    for (const ath of connectedAthletesOnly) {
      map.set(ath.id, ath);
      map.set(stripTeamMemPrefix(ath.id), ath);
    }
    return map;
  }, [connectedAthletesOnly]);

  const mobileRosterRows = useMemo(() => {
    const injuryIds = new Set<string>();
    for (const c of activeTeam?.injuryCases || []) {
      if (c.rtpStage !== 'CLEARED') injuryIds.add(c.membershipId);
    }
    const cutoffMs = Date.parse(`${todayIso}T00:00:00Z`) - 6 * 86_400_000;
    const isDemoTeamFlag = Boolean(
      isSampleDemoMode ||
        activeTeam?.brand.teamId.startsWith('demo_') ||
        activeTeam?.brand.teamId.startsWith('demo-')
    );

    if (activeTeam) {
      const athletes = activeTeam.memberships.filter(
        (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
      );
      return athletes
        .filter((m) =>
          effectiveAllowedEventGroups && effectiveAllowedEventGroups.length > 0
            ? doesCoachOwnAthlete({
                coachEventGroups: effectiveAllowedEventGroups,
                athleteEventGroup: m.eventGroup,
                athleteMembershipId: m.membershipId,
              })
            : true
        )
        .map((m) => {
          const connected = connectedByMemberId.get(m.membershipId);
          const hasPain =
            (m.liveSnapshot?.sessionCheckIns || []).some(
              (chk) =>
                chk.painFlag &&
                Date.parse(`${String(chk.date || '').slice(0, 10)}T12:00:00Z`) >= cutoffMs
            ) ||
            (connected?.sessionCheckIns || []).some(
              (chk) =>
                chk.painFlag &&
                Date.parse(`${String(chk.date || '').slice(0, 10)}T12:00:00Z`) >= cutoffMs
            );
          const missingIce = !memberHasEmergencyIce(m);
          const awaitingParent = Boolean(
            m.isMinorU18 && m.parentConsentStatus !== 'ACKNOWLEDGED'
          );
          const injured = m.status === 'INJURED' || injuryIds.has(m.membershipId);
          const isFlagged = Boolean(injured || hasPain || missingIce || awaitingParent);
          const eventGroup = m.eventGroup || connected?.eventGroup;
          const podBucket: 'DIST' | 'SPRINTS' | 'FIELD' | 'OTHER' =
            eventGroup === 'DISTANCE' || eventGroup === 'MID_DISTANCE'
              ? 'DIST'
              : eventGroup === 'SPRINTS' || eventGroup === 'HURDLES'
                ? 'SPRINTS'
                : eventGroup === 'JUMPS' || eventGroup === 'POLE_VAULT' || eventGroup === 'THROWS'
                  ? 'FIELD'
                  : 'OTHER';
          const eventLabel =
            COACH_EVENT_GROUP_OPTIONS.find((o) => o.id === eventGroup)?.shortLabel || 'All Events';
          const statusTag = injured
            ? 'Injured'
            : hasPain
              ? 'Pain Flag'
              : awaitingParent
                ? 'Awaiting Parent'
                : missingIce
                  ? 'Missing ICE'
                  : m.status === 'INVITED' || m.status === 'OPENED'
                    ? m.status === 'OPENED'
                      ? 'Opened'
                      : 'Invited'
                    : null;
          const rightSummary =
            m.liveSnapshot?.verdictLabel ||
            (m.seedMarkOrFtp ? m.seedMarkOrFtp : statusTag ? '' : 'Ready');
          const joinUrl =
            m.magicJoinUrl ||
            (typeof window !== 'undefined'
              ? `${window.location.origin}/join?code=${encodeURIComponent(activeTeam.brand.joinCode)}`
              : '');

          return {
            id: m.membershipId,
            connectedAthleteId: connected?.id || null,
            name: m.invitedName,
            subtitle: `${eventLabel}${m.squadGroup ? ` · ${m.squadGroup}` : ''}`,
            statusTag,
            rightSummary,
            isFlagged,
            podBucket,
            joinUrl,
            searchText: `${m.invitedName} ${m.squadGroup || ''} ${eventLabel}`.toLowerCase(),
            isDemoTeamFlag,
          };
        });
    }

    return scopedConnectedAthletes.map((ath) => {
      const eventGroup = ath.eventGroup;
      const podBucket: 'DIST' | 'SPRINTS' | 'FIELD' | 'OTHER' =
        eventGroup === 'DISTANCE' || eventGroup === 'MID_DISTANCE'
          ? 'DIST'
          : eventGroup === 'SPRINTS' || eventGroup === 'HURDLES'
            ? 'SPRINTS'
            : eventGroup === 'JUMPS' || eventGroup === 'POLE_VAULT' || eventGroup === 'THROWS'
              ? 'FIELD'
              : 'OTHER';
      const eventLabel =
        COACH_EVENT_GROUP_OPTIONS.find((o) => o.id === eventGroup)?.shortLabel || 'All Events';
      const hasPain = (ath.sessionCheckIns || []).some(
        (chk) =>
          chk.painFlag &&
          Date.parse(`${String(chk.date || '').slice(0, 10)}T12:00:00Z`) >= cutoffMs
      );
      const injured = ath.teamMemberStatus === 'INJURED';
      return {
        id: ath.id,
        connectedAthleteId: ath.id,
        name: ath.name,
        subtitle: eventLabel,
        statusTag: injured ? 'Injured' : hasPain ? 'Pain Flag' : null,
        rightSummary: injured ? 'Out' : hasPain ? 'Review' : 'Ready',
        isFlagged: Boolean(injured || hasPain),
        podBucket,
        joinUrl: '',
        searchText: `${ath.name} ${eventLabel}`.toLowerCase(),
        isDemoTeamFlag,
      };
    });
  }, [
    activeTeam,
    connectedByMemberId,
    effectiveAllowedEventGroups,
    isSampleDemoMode,
    scopedConnectedAthletes,
    todayIso,
  ]);

  const filteredMobileRosterRows = useMemo(() => {
    const q = mobileSearchQuery.trim().toLowerCase();
    return mobileRosterRows.filter((row) => {
      if (mobilePodFilter === 'FLAGGED' && !row.isFlagged) return false;
      if (mobilePodFilter === 'DIST' && row.podBucket !== 'DIST') return false;
      if (mobilePodFilter === 'SPRINTS' && row.podBucket !== 'SPRINTS') return false;
      if (mobilePodFilter === 'FIELD' && row.podBucket !== 'FIELD') return false;
      if (q && !row.searchText.includes(q)) return false;
      return true;
    });
  }, [mobileRosterRows, mobilePodFilter, mobileSearchQuery]);

  const mobileFlaggedCount = useMemo(
    () => mobileRosterRows.filter((r) => r.isFlagged).length,
    [mobileRosterRows]
  );

  const handleOpenMobileAuditLog = useCallback(async () => {
    setMobileToolsSheetOpen(false);
    setMobileAuditSheetOpen(true);
    if (!activeTeam) return;
    const isDemo =
      isSampleDemoMode ||
      activeTeam.brand.teamId.startsWith('demo_') ||
      activeTeam.brand.teamId.startsWith('demo-');
    if (isDemo) {
      setMobileAuditEntries([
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
      setMobileAuditError(null);
      return;
    }
    setMobileAuditLoading(true);
    setMobileAuditError(null);
    try {
      const res = await fetchTeamAuditLogApi(activeTeam.brand.teamId, 50);
      setMobileAuditEntries(res.entries || []);
    } catch (err) {
      setMobileAuditError(err instanceof Error ? err.message : 'Unable to load audit log.');
    } finally {
      setMobileAuditLoading(false);
    }
  }, [activeTeam, isSampleDemoMode]);

  const handleCopyMobileInviteLink = useCallback(async () => {
    if (!activeTeam) return;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://meetready.app';
    const joinUrl = `${origin}/join?code=${encodeURIComponent(activeTeam.brand.joinCode)}`;
    try {
      await navigator.clipboard?.writeText(joinUrl);
      setMobileNotice(`Copied join link (Code: ${activeTeam.brand.joinCode})`);
    } catch {
      setMobileNotice(`Team Join Code: ${activeTeam.brand.joinCode}`);
    }
    setMobileToolsSheetOpen(false);
  }, [activeTeam]);

  const activeSeason = activeTeam?.seasons?.find((s) => s.isActive) || activeTeam?.seasons?.[0] || null;
  const activePhotoOptOutCount = useMemo(
    () =>
      (activeTeam?.memberships || []).filter(
        (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && Boolean(m.photoReleaseOptOut)
      ).length,
    [activeTeam?.memberships]
  );
  const showDesktopRosterDossier =
    !isCompactViewport && activeTab === 'ROSTER' && desktopDossierOpen && scopedConnectedAthletes.length > 0;

  return (
    <div
      className={
        !isCompactViewport
          ? 'lg:grid lg:grid-cols-[204px_minmax(0,1fr)] lg:gap-5 items-start min-w-0'
          : 'space-y-3 min-w-0'
      }
    >
      {/* Desktop Left Sticky Vertical Museum Rail */}
      {!isCompactViewport ? (
        <aside className="sticky top-[68px] max-h-[calc(100vh-84px)] overflow-y-auto pr-3.5 border-r border-[#DDD8CC] dark:border-[#2A2F2D] space-y-3.5">
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <h1 className="font-sans font-extrabold tracking-[-0.025em] text-xl leading-none text-[#121413] dark:text-[#F6F3EC]">
                Team
              </h1>
              <span className="font-mono text-xs text-[#57544D] dark:text-[#A39E93] tabular-nums">
                {activeAthleteCount} active
              </span>
            </div>
            {activeSeason && (
              <div
                data-testid="roster-active-season-bar"
                className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-[#57544D] dark:text-[#A39E93]"
              >
                <span className="font-semibold text-[#121413] dark:text-[#F6F3EC] truncate">
                  {activeSeason.label}
                </span>
                <span className="px-1.5 py-0 rounded-full bg-[#E4EFE9] dark:bg-[#1E4D36]/40 text-[#1E4D36] dark:text-[#86EFAC] font-bold">
                  Active
                </span>
              </div>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Team Hub Sections"
            className="space-y-1"
          >
            <button
              type="button"
              role="tab"
              data-testid="team-subview-roster"
              aria-selected={activeTab === 'ROSTER'}
              onClick={() => selectTab('ROSTER')}
              className={`w-full min-h-[36px] px-2.5 rounded-lg flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'ROSTER'
                  ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'text-[#3A3832] dark:text-[#D5D0C5] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Users className="w-3.5 h-3.5" />
                <span>Roster</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums opacity-85">
                {activeAthleteCount}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              data-testid="team-subview-readiness"
              aria-selected={activeTab === 'READINESS'}
              aria-label={`Readiness — ${readinessAttentionCount} Check-in Flags`}
              onClick={() => selectTab('READINESS')}
              className={`w-full min-h-[36px] px-2.5 rounded-lg flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'READINESS'
                  ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'text-[#3A3832] dark:text-[#D5D0C5] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Activity className="w-3.5 h-3.5" />
                <span>Readiness</span>
              </span>
              {readinessAttentionCount > 0 && (
                <span
                  data-testid="team-readiness-badge-count"
                  className={`font-mono text-[11px] font-bold tabular-nums ${
                    activeTab === 'READINESS'
                      ? 'text-[#D8FF2A] dark:text-[#9E2E1A]'
                      : 'text-[#9E2E1A] dark:text-[#FCA5A5]'
                  }`}
                >
                  {readinessAttentionCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              data-testid="team-subview-health"
              aria-selected={activeTab === 'HEALTH'}
              aria-label={`Injuries — ${activeInjuryBadgeCount} active`}
              onClick={() => selectTab('HEALTH')}
              className={`w-full min-h-[36px] px-2.5 rounded-lg flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'HEALTH'
                  ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'text-[#3A3832] dark:text-[#D5D0C5] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <HeartPulse className="w-3.5 h-3.5" />
                <span>Injuries</span>
              </span>
              {activeInjuryBadgeCount > 0 && (
                <span
                  data-testid="team-injuries-badge-count"
                  className={`font-mono text-[11px] font-bold tabular-nums ${
                    activeTab === 'HEALTH'
                      ? 'text-[#D8FF2A] dark:text-[#9E2E1A]'
                      : 'text-[#9E2E1A] dark:text-[#FCA5A5]'
                  }`}
                >
                  {activeInjuryBadgeCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              data-testid="team-subview-settings"
              aria-selected={activeTab === 'SETTINGS'}
              onClick={() => selectTab('SETTINGS')}
              className={`w-full min-h-[36px] px-2.5 rounded-lg flex items-center justify-between text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'SETTINGS'
                  ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'text-[#3A3832] dark:text-[#D5D0C5] hover:bg-[#EDE9DF] dark:hover:bg-[#1E2220]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Settings className="w-3.5 h-3.5" />
                <span>Settings &amp; Staff</span>
              </span>
            </button>
          </div>

          {coachScopeControl && (
            <div className="pt-2.5 border-t border-[#DDD8CC] dark:border-[#2A2F2D] [&_select]:w-full [&_select]:max-w-full">
              {coachScopeControl}
            </div>
          )}

          <div className="pt-2.5 border-t border-[#DDD8CC] dark:border-[#2A2F2D]">
            <div className="rounded-lg border border-[#CFC9BC] dark:border-[#2C312E] bg-[#FDFCF9] dark:bg-[#171A18] px-2.5 py-2 flex items-start gap-2 text-[11px] text-[#57544D] dark:text-[#A39E93]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1E4D36] dark:text-[#86EFAC] shrink-0 mt-0.5" />
              <div className="leading-snug">
                <div className="font-bold text-[#121413] dark:text-[#F6F3EC]">U18 SafeSport</div>
                <div>{activePhotoOptOutCount > 0 ? `${activePhotoOptOutCount} photo opt-out` : 'All photo-cleared'}</div>
              </div>
            </div>
          </div>
        </aside>
      ) : (
        /* Mobile Segmented Section Rail */
        <div className="px-0.5 flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Team Hub Sections"
            className="mr-segmented-control w-full"
          >
            <button
              type="button"
              role="tab"
              data-testid="team-subview-roster"
              aria-selected={activeTab === 'ROSTER'}
              onClick={() => selectTab('ROSTER')}
              className="mr-segmented-btn min-h-[44px] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Roster</span>
              {activeAthleteCount > 0 && (
                <span className="font-mono text-[11px] font-semibold tabular-nums opacity-75">
                  ({activeAthleteCount})
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              data-testid="team-subview-readiness"
              aria-selected={activeTab === 'READINESS'}
              aria-label={`Readiness — ${readinessAttentionCount} Check-in Flags`}
              onClick={() => selectTab('READINESS')}
              className="mr-segmented-btn min-h-[44px] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Readiness</span>
              {readinessAttentionCount > 0 && (
                <span
                  data-testid="team-readiness-badge-count"
                  className="font-mono text-[11px] font-bold tabular-nums text-[#9E2E1A] dark:text-[#FCA5A5]"
                >
                  ({readinessAttentionCount})
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              data-testid="team-subview-health"
              aria-selected={activeTab === 'HEALTH'}
              aria-label={`Injuries — ${activeInjuryBadgeCount} active`}
              onClick={() => selectTab('HEALTH')}
              className="mr-segmented-btn min-h-[44px] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Injuries</span>
              {activeInjuryBadgeCount > 0 && (
                <span
                  data-testid="team-injuries-badge-count"
                  className="font-mono text-[11px] font-bold tabular-nums text-[#9E2E1A] dark:text-[#FCA5A5]"
                >
                  ({activeInjuryBadgeCount})
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              data-testid="team-subview-settings"
              aria-selected={activeTab === 'SETTINGS'}
              onClick={() => selectTab('SETTINGS')}
              className="mr-segmented-btn min-h-[44px] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Settings</span>
            </button>
          </div>
        </div>
      )}

      <div className="space-y-3 md:space-y-4 min-w-0">

      {activeTab === 'HEALTH' && (
        <WorkspaceErrorBoundary fallbackTitle="Athletic Trainer Injury Hub" restoreTab="coach">
          <Suspense
            fallback={
              <div className="h-64 mr-open-surface flex items-center justify-center text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                Loading Injury &amp; RTP Hub…
              </div>
            }
          >
            <AthleticTrainerInjuryHub
              isOpen={true}
              inline={true}
              onClose={() => selectTab('ROSTER')}
              activeTeam={activeTeam}
              myTeams={myTeams}
              isSampleDemoMode={isSampleDemoMode}
              onTeamsUpdated={onTeamsUpdated}
            />
          </Suspense>
        </WorkspaceErrorBoundary>
      )}

      {activeTab === 'READINESS' && (
        <CoachExecutionDigestPanel
          roster={scopedConnectedAthletes}
          selfFallback={{
            id: 'SELF',
            name: primaryAthleteDisplayName || 'Coach / Demo Athlete',
            plannedEvents: effectivePlannedEvents,
            activities: effectiveActivities,
            sessionCheckIns: selfSessionCheckIns,
          }}
          todayIso={todayIso}
          activeTeam={activeTeam}
          myTeams={myTeams}
          isSampleDemoMode={isSampleDemoMode}
          onTeamsUpdated={onTeamsUpdated}
          primaryAthleteDisplayName={primaryAthleteDisplayName}
          complexityTier={complexityTier}
          eventGroupFilter={effectiveAllowedEventGroups}
          onQuickInspectDrawer={onQuickInspectDrawer}
          onInspectAthlete={onInspectAthlete}
          onOpenTeamPlan={onOpenTeamPlan}
        />
      )}

      {activeTab === 'ROSTER' && (
        <div
          className={
            showDesktopRosterDossier
              ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_336px] lg:gap-4 items-start space-y-2.5 lg:space-y-0'
              : 'space-y-2.5 lg:space-y-0'
          }
        >
          <div className="space-y-2.5 md:space-y-3 min-w-0">
            {pendingParentLinks.length > 0 && rosterAthleteMembers.length > 0 && (
              <section
                data-testid="coach-pending-parent-links-card"
                className="mr-mobile-flat-card md:mr-open-surface px-0.5 py-2 md:p-5 space-y-3 border-b border-[var(--mr-wb-hairline)] md:border-b-0"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold text-ap-ink dark:text-ap-chalk">
                  <ShieldCheck className="w-4 h-4 ap-text-brand shrink-0" />
                  <span>
                    Pending Parent-Student Link Requests ({pendingParentLinks.length})
                  </span>
                </div>
                {parentLinkError && (
                  <p role="alert" className="text-2xs font-semibold text-rose-600 dark:text-rose-400">
                    {parentLinkError}
                  </p>
                )}
                <div className="divide-y divide-[var(--mr-wb-hairline)]">
                  {pendingParentLinks.map(({ parent, requestedChildName, requestKey, requestIndex }) => {
                    const targetAthId = resolveSuggestedAthleteId(
                      requestKey,
                      requestedChildName
                    );
                    const testIdSuffix =
                      requestIndex === 0
                        ? parent.membershipId
                        : `${parent.membershipId}-${requestIndex}`;
                    return (
                      <div
                        key={requestKey}
                        data-testid={`pending-parent-row-${testIdSuffix}`}
                        className="py-3 first:pt-1 last:pb-1 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                            {parent.invitedName}{' '}
                            {parent.invitedEmail ? (
                              <span className="font-mono text-2xs font-normal text-ap-muted dark:text-ap-muted-dark">
                                ({parent.invitedEmail})
                              </span>
                            ) : null}
                          </div>
                          <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                            Requested link to student: <strong>{requestedChildName}</strong>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            aria-label={`Select student for ${parent.invitedName} (${requestedChildName})`}
                            value={targetAthId}
                            onChange={(e) =>
                              setSelectedAthleteByParent((prev) => ({
                                ...prev,
                                [requestKey]: e.target.value,
                              }))
                            }
                            className="min-h-9 rounded-full border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs font-semibold text-ap-ink dark:text-ap-chalk"
                          >
                            <option value="">Select student…</option>
                            {rosterAthleteMembers.map((ath) => (
                              <option key={ath.membershipId} value={ath.membershipId}>
                                {ath.invitedName}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            data-testid={`approve-parent-link-${testIdSuffix}`}
                            disabled={!targetAthId || approvingParentId === requestKey}
                            onClick={() =>
                              void handleApproveParentLink(
                                parent.membershipId,
                                targetAthId,
                                requestedChildName,
                                requestKey
                              )
                            }
                            className="ap-btn-primary rounded-full !min-h-9 px-3.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {approvingParentId === requestKey
                              ? 'Linking…'
                              : 'Approve Link'}
                          </button>
                          <button
                            type="button"
                            data-testid={`reject-parent-link-${testIdSuffix}`}
                            disabled={approvingParentId === requestKey}
                            onClick={() =>
                              void handleRejectParentLink(
                                parent.membershipId,
                                requestedChildName,
                                requestKey
                              )
                            }
                            className="ap-btn-secondary rounded-full !min-h-9 px-3 text-xs font-semibold hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Mobile (<768px) Focused Roster: 1-line Search + More Team Tools + Segmented Pod Filter + Hairline List */}
            <div data-testid="mobile-team-roster-view" className="md:hidden space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  data-testid="mobile-roster-search-input"
                  aria-label="Search athletes"
                  value={mobileSearchQuery}
                  onChange={(e) => setMobileSearchQuery(e.target.value)}
                  placeholder="Search athletes..."
                  className="flex-1 min-w-0 min-h-[44px] rounded-full border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3.5 text-xs text-ap-ink dark:text-ap-chalk"
                />
                <button
                  type="button"
                  data-testid="mobile-team-tools-btn"
                  onClick={() => setMobileToolsSheetOpen(true)}
                  className="ap-btn-secondary rounded-full !min-h-[44px] px-3 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 ap-text-brand" />
                  <span>More Team Tools</span>
                </button>
              </div>

              <div
                role="group"
                aria-label="Filter roster by pod"
                className="mr-segmented-control w-full"
              >
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    {
                      id: 'FLAGGED',
                      label: mobileFlaggedCount > 0 ? `Flagged (${mobileFlaggedCount})` : 'Flagged',
                    },
                    { id: 'DIST', label: 'Dist' },
                    { id: 'SPRINTS', label: 'Sprints' },
                    { id: 'FIELD', label: 'Field' },
                  ] as const
                ).map((pod) => (
                  <button
                    key={pod.id}
                    type="button"
                    data-testid={`mobile-roster-pod-${pod.id.toLowerCase()}`}
                    aria-pressed={mobilePodFilter === pod.id}
                    onClick={() => setMobilePodFilter(pod.id)}
                    className="mr-segmented-btn min-h-[44px] px-2.5 text-xs"
                  >
                    {pod.label}
                  </button>
                ))}
              </div>

              {mobileNotice && (
                <div
                  role="status"
                  className="px-2 py-2 border-b border-[var(--mr-wb-hairline)] flex items-center justify-between gap-2 text-xs font-semibold ap-text-brand"
                >
                  <span className="truncate">{mobileNotice}</span>
                  <button
                    type="button"
                    onClick={() => setMobileNotice(null)}
                    className="min-h-[44px] px-2.5 rounded-full text-xs text-ap-muted dark:text-ap-muted-dark shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {filteredMobileRosterRows.length === 0 ? (
                <div className="py-8 px-2 text-center text-xs text-ap-muted dark:text-ap-muted-dark border-t border-[var(--mr-wb-hairline)]">
                  No matching athletes. Try clearing your search or pod filter.
                </div>
              ) : (
                <div className="mr-mobile-divider-list border-t border-b border-[var(--mr-wb-hairline)]">
                  {filteredMobileRosterRows.map((row) => (
                    <button
                      key={row.id}
                      type="button"
                      data-testid={`mobile-roster-row-${row.id}`}
                      onClick={() => {
                        if (row.connectedAthleteId) {
                          onQuickInspectDrawer(row.connectedAthleteId);
                        } else if (row.joinUrl) {
                          void navigator.clipboard?.writeText(row.joinUrl).catch(() => undefined);
                          setMobileNotice(`Copied join link for ${row.name}`);
                        }
                      }}
                      className="w-full min-h-[52px] px-1 py-2.5 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[var(--mr-wb-inset)]/40 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold text-ap-ink dark:text-ap-chalk truncate">
                            {row.name}
                          </span>
                          {row.statusTag && (
                            <span
                              className={`shrink-0 text-2xs font-mono font-bold ${
                                row.statusTag === 'Injured' || row.statusTag === 'Pain Flag'
                                  ? 'text-[#B83A24] dark:text-[#FCA5A5]'
                                  : 'text-ap-muted dark:text-ap-muted-dark'
                              }`}
                            >
                              · {row.statusTag}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-ap-muted dark:text-ap-muted-dark truncate">
                          {row.subtitle}
                        </div>
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5">
                        {row.rightSummary && (
                          <span className="font-mono tabular-nums text-xs text-ap-muted dark:text-ap-muted-dark">
                            {row.rightSummary}
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Desktop (md+) Full Team Management & Roster Table */}
            <div className="hidden md:block">
              <WorkspaceErrorBoundary fallbackTitle="Team Roster" restoreTab="coach">
                <Suspense
                  fallback={
                    <div className="h-64 mr-open-surface flex items-center justify-center text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                      Loading Team Roster…
                    </div>
                  }
                >
                  <TeamManagementPanel
                    selfName={primaryAthleteDisplayName}
                    myTeams={myTeams}
                    activeTeamId={activeTeamId}
                    resendConfigured={resendConfigured}
                    isSampleDemoMode={isSampleDemoMode}
                    complexityTier={complexityTier}
                    sectionMode="ROSTER_ONLY"
                    initialShowCreateStudio={openCreateTeamOnSwitch}
                    initialOpenBillingPlan={openBillingPlanOnRoster}
                    onConsumedInitialBilling={onConsumedInitialBilling}
                    onSelectActiveTeam={onSelectActiveTeam}
                    onTeamsUpdated={onTeamsUpdated}
                    onOpenClipboard={onOpenClipboard}
                    onOpenExternalSync={onOpenExternalSync}
                    onOpenPublicTeamHub={onOpenPublicTeamHub}
                    onOpenExpandToTrack={onOpenExpandToTrack}
                    onManageSeasons={() => selectTab('SETTINGS')}
                    onHoverRosterMember={handleHoverRosterMember}
                    onSelectRosterMember={handleSelectRosterMember}
                    activeRosterMemberId={activeRosterMemberId}
                  />
                </Suspense>
              </WorkspaceErrorBoundary>
            </div>
          </div>

          {showDesktopRosterDossier && (
            <div className="hidden lg:block sticky top-[68px] max-h-[calc(100vh-84px)] overflow-y-auto min-w-0">
              <WorkspaceErrorBoundary fallbackTitle="Roster Athlete Dossier" restoreTab="coach">
                <Suspense fallback={null}>
                  <DesktopLiveDossierRail
                    athletes={scopedConnectedAthletes}
                    activeTeam={activeTeam}
                    hoveredAthleteId={hoveredAthleteId}
                    pinnedAthleteId={pinnedAthleteId}
                    complexityTier={complexityTier}
                    requireSelection={false}
                    onClose={() => {
                      setDesktopDossierOpen(false);
                      setPinnedAthleteId(null);
                      setHoveredAthleteId(null);
                    }}
                    onTogglePin={handleTogglePin}
                    onInspectAthlete={onQuickInspectDrawer}
                    onOpenMessaging={
                      onOpenTeamMessages
                        ? (memId) => onOpenTeamMessages('DIRECT_TRANSPARENT', memId)
                        : undefined
                    }
                    title="Athlete Dossier"
                  />
                </Suspense>
              </WorkspaceErrorBoundary>
            </div>
          )}
        </div>
      )}

      {activeTab === 'SETTINGS' && (
        <div className="space-y-4">
          {activeTeam && (() => {
            const activeRoster = (activeTeam.memberships || []).filter(
              (m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
            );
            const totalAthletes = activeRoster.length;
            const iceCovered = activeRoster.filter((m) => memberHasEmergencyIce(m)).length;
            const icePct =
              totalAthletes > 0 ? Math.round((iceCovered / totalAthletes) * 100) : 100;
            const minorAthletes = activeRoster.filter((m) => m.isMinorU18);
            const consentedMinors = minorAthletes.filter(
              (m) => m.parentConsentStatus === 'ACKNOWLEDGED'
            ).length;
            const consentPct =
              minorAthletes.length > 0
                ? Math.round((consentedMinors / minorAthletes.length) * 100)
                : 100;
            const photoOptOutCount = activeRoster.filter((m) => Boolean(m.photoReleaseOptOut)).length;
            const ferpaAttestOn = Boolean(activeTeam.brand.requirePhotoOptOutAlbumAttestation);
            const safeSportOn = Boolean(activeTeam.brand.defaultSafeSportShield);
            const guardianCcOn = Boolean(activeTeam.brand.enableParentGuardianCc);

            return (
              <section
                data-testid="team-compliance-snapshot"
                className="mr-mobile-flat-card md:mr-open-surface px-0.5 py-2.5 md:p-5 space-y-3.5 border-b border-[var(--mr-wb-hairline)] md:border-b-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 ap-text-brand shrink-0" />
                    <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                      Safety &amp; Compliance
                    </h2>
                  </div>
                  <button
                    type="button"
                    data-testid="compliance-snapshot-print-ice-btn"
                    onClick={() => openEmergencyIceBinderPrintWindow(activeTeam)}
                    className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3.5 py-1 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 ap-text-brand" />
                    <span>Print ICE Binder</span>
                  </button>
                </div>

                <div className="pt-3 border-t border-[var(--mr-wb-hairline)] grid grid-cols-2 sm:grid-cols-4 gap-y-3 sm:divide-x divide-[var(--mr-wb-hairline)] text-xs">
                  <div className="pr-3 sm:px-3.5 sm:first:pl-0">
                    <div className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                      ICE Coverage
                    </div>
                    <div className="mt-0.5 font-mono font-bold tabular-nums text-sm text-ap-ink dark:text-ap-chalk">
                      {icePct}%
                      <span className="ml-1.5 text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                        ({iceCovered}/{totalAthletes})
                      </span>
                    </div>
                  </div>
                  <div className="pl-3 sm:px-3.5">
                    <div className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                      U18 Parent Consent
                    </div>
                    <div className="mt-0.5 font-mono font-bold tabular-nums text-sm text-ap-ink dark:text-ap-chalk">
                      {minorAthletes.length > 0 ? `${consentPct}%` : 'N/A'}
                      {minorAthletes.length > 0 && (
                        <span className="ml-1.5 text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                          ({consentedMinors}/{minorAthletes.length})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="pr-3 sm:px-3.5">
                    <div className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                      Photo permission
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-2xs font-bold ${
                          ferpaAttestOn ? 'ap-status-prime' : 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
                        }`}
                      >
                        {ferpaAttestOn ? 'Required' : 'OFF'}
                      </span>
                      {photoOptOutCount > 0 && (
                        <span className="font-mono text-2xs font-semibold text-ap-muted dark:text-ap-muted-dark tabular-nums">
                          {photoOptOutCount} opt-out
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="pl-3 sm:px-3.5 sm:last:pr-0">
                    <div className="text-2xs font-medium text-ap-muted dark:text-ap-muted-dark">
                      Minor Protection
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-2xs font-bold">
                      <span className={`px-2 py-0.5 rounded-full ${safeSportOn ? 'ap-status-prime' : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'}`}>
                        Shield {safeSportOn ? 'ON' : 'OFF'}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full ${guardianCcOn ? 'ap-status-prime' : 'bg-[var(--mr-wb-inset)] text-ap-muted dark:text-ap-muted-dark'}`}>
                        CC {guardianCcOn ? 'ON' : 'OFF'}
                      </span>
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

          <WorkspaceErrorBoundary fallbackTitle="Seasons & Roster History" restoreTab="coach">
            <Suspense fallback={null}>
              {activeTeam && (
                <TeamSeasonManagerPanel
                  activeTeam={activeTeam}
                  myTeams={myTeams}
                  isDemoTeam={isSampleDemoMode || activeTeam.brand.teamId.startsWith('demo_') || activeTeam.brand.teamId.startsWith('demo-')}
                  onTeamsUpdated={onTeamsUpdated}
                />
              )}
            </Suspense>
          </WorkspaceErrorBoundary>

          <WorkspaceErrorBoundary fallbackTitle="Team Settings & Staff" restoreTab="coach">
            <Suspense
              fallback={
                <div className="h-64 mr-open-surface flex items-center justify-center text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
                  Loading Team Settings…
                </div>
              }
            >
              <TeamManagementPanel
                selfName={primaryAthleteDisplayName}
                myTeams={myTeams}
                activeTeamId={activeTeamId}
                resendConfigured={resendConfigured}
                isSampleDemoMode={isSampleDemoMode}
                complexityTier={complexityTier}
                sectionMode="SETTINGS_ONLY"
                initialShowCreateStudio={openCreateTeamOnSwitch}
                initialOpenBillingPlan={openBillingPlanOnRoster}
                onConsumedInitialBilling={onConsumedInitialBilling}
                onSelectActiveTeam={onSelectActiveTeam}
                onTeamsUpdated={onTeamsUpdated}
                onOpenClipboard={onOpenClipboard}
                onOpenExternalSync={onOpenExternalSync}
                onOpenPublicTeamHub={onOpenPublicTeamHub}
                onOpenExpandToTrack={onOpenExpandToTrack}
              />
            </Suspense>
          </WorkspaceErrorBoundary>

          {activeTeam?.brand?.orgType === 'COLLEGIATE' && showNcaaCara && (
            <section
              data-testid="coach-cara-audit"
              className="mr-mobile-flat-card md:mr-open-surface overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={showCaraPanel}
                onClick={() => setShowCaraPanel((prev) => !prev)}
                className="w-full min-h-[48px] px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-ap-ink dark:text-ap-chalk">
                    NCAA Weekly Practice Hours ({caraSegment === 'OUT_OF_SEASON' ? '8h Out-of-Season' : '20h In-Season'} Cap)
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full font-mono text-2xs font-bold ap-status-info">
                    3.0h Comp Day
                  </span>
                </div>
                {showCaraPanel ? (
                  <ChevronUp className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
                )}
              </button>

              {showCaraPanel && (
                <div className="p-4 sm:p-5 border-t border-[var(--mr-wb-hairline)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      role="group"
                      aria-label="NCAA CARA Season Segment"
                      className="mr-pill-group"
                    >
                      <button
                        type="button"
                        data-testid="cara-segment-in-season"
                        aria-pressed={caraSegment === 'IN_SEASON'}
                        onClick={() => setCaraSegment('IN_SEASON')}
                        className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                      >
                        In-Season (20h)
                      </button>
                      <button
                        type="button"
                        data-testid="cara-segment-out-of-season"
                        aria-pressed={caraSegment === 'OUT_OF_SEASON'}
                        onClick={() => setCaraSegment('OUT_OF_SEASON')}
                        className="mr-pill-btn min-h-[44px] sm:min-h-[32px]"
                      >
                        Out-of-Season (8h)
                      </button>
                    </div>

                    {connectedAthletesOnly.length > 0 && (
                      <button
                        type="button"
                        data-testid="cara-export-csv-btn"
                        onClick={() => {
                          const csvRows: NcaaCaraCsvRow[] = connectedAthletesOnly.map((ath) => {
                            const audit = summarizeNcaaCaraWeeklyHours(
                              ath.activities,
                              todayIso,
                              0,
                              [],
                              {
                                seasonSegment: caraSegment,
                                strengthHours: caraStrengthHours,
                                meetingFilmHours: caraMeetingHours,
                                varaHours: caraVaraHours,
                              }
                            );
                            return {
                              athleteName: ath.name,
                              seasonSegment: caraSegment,
                              weekEndingIso: todayIso,
                              audit,
                              varaHours: caraVaraHours,
                            };
                          });
                          const csvContent = buildNcaaCaraComplianceCsv(csvRows);
                          const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const anchor = document.createElement('a');
                          anchor.href = url;
                          anchor.download = `meetready-ncaa-cara-${todayIso}.csv`;
                          document.body.appendChild(anchor);
                          anchor.click();
                          document.body.removeChild(anchor);
                          URL.revokeObjectURL(url);
                        }}
                        className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3.5 py-1 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 ap-text-brand" />
                        <span>Export ARMS / Teamworks CSV</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <label className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        Weights / S&amp;C (h)
                      </span>
                      <input
                        data-testid="cara-weights-input"
                        type="number"
                        min={0}
                        max={10}
                        step={0.5}
                        value={caraStrengthHours}
                        onChange={(e) =>
                          setCaraStrengthHours(
                            Math.max(0, Math.min(10, Number(e.target.value) || 0))
                          )
                        }
                        className="w-20 min-h-[40px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 py-1 text-right font-mono tabular-nums text-xs text-ap-ink dark:text-ap-chalk focus:outline-none focus:border-[var(--ap-school-accent,#B83A24)]"
                      />
                    </label>
                    <label className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        Meetings / Film (h)
                      </span>
                      <input
                        data-testid="cara-meetings-input"
                        type="number"
                        min={0}
                        max={10}
                        step={0.5}
                        value={caraMeetingHours}
                        onChange={(e) =>
                          setCaraMeetingHours(
                            Math.max(0, Math.min(10, Number(e.target.value) || 0))
                          )
                        }
                        className="w-20 min-h-[40px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 py-1 text-right font-mono tabular-nums text-xs text-ap-ink dark:text-ap-chalk focus:outline-none focus:border-[var(--ap-school-accent,#B83A24)]"
                      />
                    </label>
                    <label className="rounded-xl bg-[var(--mr-wb-inset)]/60 px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark">
                        VARA Excluded (h)
                      </span>
                      <input
                        data-testid="cara-vara-input"
                        type="number"
                        min={0}
                        max={15}
                        step={0.5}
                        value={caraVaraHours}
                        onChange={(e) =>
                          setCaraVaraHours(Math.max(0, Math.min(15, Number(e.target.value) || 0)))
                        }
                        className="w-20 min-h-[40px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 py-1 text-right font-mono tabular-nums text-xs text-ap-ink dark:text-ap-chalk focus:outline-none focus:border-[var(--ap-school-accent,#B83A24)]"
                      />
                    </label>
                  </div>

                  {connectedAthletesOnly.length === 0 ? (
                    <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
                      Connect roster athletes to monitor rolling 7-day{' '}
                      {caraSegment === 'OUT_OF_SEASON' ? '8h out-of-season' : '20h in-season'}{' '}
                      practice hour caps, mandatory days off, and 3.0h competition day limits.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {connectedAthletesOnly.map((ath) => {
                        const baseAudit = summarizeNcaaCaraWeeklyHours(
                          ath.activities,
                          todayIso,
                          0,
                          [],
                          {
                            seasonSegment: caraSegment,
                            strengthHours: caraStrengthHours,
                            meetingFilmHours: caraMeetingHours,
                            varaHours: caraVaraHours,
                          }
                        );
                        const hours =
                          ath.activities.length === 0 && typeof ath.caraHours7d === 'number'
                            ? Number(
                                (ath.caraHours7d + caraStrengthHours + caraMeetingHours).toFixed(1)
                              )
                            : baseAudit.rolling7dCountableHours;
                        const compliant =
                          hours <= baseAudit.weeklyCapHours &&
                          baseAudit.maxSingleDayHours <= baseAudit.dailyCapHours &&
                          (ath.activities.length === 0 || baseAudit.daysOffCompliant !== false) &&
                          baseAudit.outOfSeasonSkillCompliant !== false;
                        return (
                          <div
                            key={`cara-${ath.id}`}
                            className="rounded-2xl bg-[var(--mr-wb-inset)]/55 p-3.5 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-ap-ink dark:text-ap-chalk">
                                {ath.name}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-2xs font-mono font-bold tabular-nums ${
                                  compliant ? 'ap-status-prime' : 'ap-status-strained'
                                }`}
                              >
                                {hours}h / {baseAudit.weeklyCapHours}h
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1 text-2xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                              <span>
                                Days Off: {baseAudit.daysOffCount ?? 7}/
                                {baseAudit.requiredDaysOff ?? 1}
                              </span>
                              {caraVaraHours > 0 && (
                                <span>VARA Excl: {caraVaraHours.toFixed(1)}h</span>
                              )}
                            </div>
                            {!compliant && (
                              <div className="text-2xs font-semibold text-rose-700 dark:text-rose-300">
                                {baseAudit.statusLabel}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Mobile (<768px) Secondary Admin Tools Sheet */}
      <MobileBottomSheet
        isOpen={mobileToolsSheetOpen}
        onClose={() => setMobileToolsSheetOpen(false)}
        testId="mobile-team-tools-sheet"
        title="More Team Tools"
        subtitle={
          activeTeam
            ? `${activeTeam.brand.name} · Code ${activeTeam.brand.joinCode}`
            : 'Roster & Admin'
        }
      >
        <div className="space-y-4">
          {coachScopeControl && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-ap-ink dark:text-ap-chalk">
                Coach Scope Filter
              </div>
              <div className="w-full">{coachScopeControl}</div>
            </div>
          )}

          <div className="mr-mobile-divider-list border-t border-b border-[var(--mr-wb-hairline)]">
            <button
              type="button"
              onClick={() => {
                setMobileToolsSheetOpen(false);
                onOpenExternalSync();
              }}
              className="w-full min-h-[48px] px-1 py-2.5 flex items-center justify-between gap-3 text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Globe className="w-4 h-4 ap-text-brand shrink-0" weight="duotone" />
                <span className="truncate">Sync Athletic.net / TFRRS</span>
              </span>
              <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileToolsSheetOpen(false);
                selectTab('SETTINGS');
              }}
              className="w-full min-h-[48px] px-1 py-2.5 flex items-center justify-between gap-3 text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Settings className="w-4 h-4 ap-text-brand shrink-0" />
                <span className="truncate">Team Settings &amp; Staff</span>
              </span>
              <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
            </button>

            {activeTeam && (
              <button
                type="button"
                onClick={() => void handleCopyMobileInviteLink()}
                className="w-full min-h-[48px] px-1 py-2.5 flex items-center justify-between gap-3 text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <UserPlus className="w-4 h-4 ap-text-brand shrink-0" />
                  <span className="truncate">
                    Invite Athlete / Parent ({activeTeam.brand.joinCode})
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleOpenMobileAuditLog()}
              className="w-full min-h-[48px] px-1 py-2.5 flex items-center justify-between gap-3 text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Lock className="w-4 h-4 ap-text-brand shrink-0" />
                <span className="truncate">Audit Log</span>
              </span>
              <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
            </button>

            {activeTeam && (
              <button
                type="button"
                onClick={() => {
                  setMobileToolsSheetOpen(false);
                  openEmergencyIceBinderPrintWindow(activeTeam);
                }}
                className="w-full min-h-[48px] px-1 py-2.5 flex items-center justify-between gap-3 text-left text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <ShieldCheck className="w-4 h-4 ap-text-brand shrink-0" />
                  <span className="truncate">Print Emergency ICE Binder</span>
                </span>
                <ChevronRight className="w-4 h-4 text-ap-muted dark:text-ap-muted-dark shrink-0" />
              </button>
            )}
          </div>
        </div>
      </MobileBottomSheet>

      {/* Mobile (<768px) Compliance Audit Log Sheet */}
      <MobileBottomSheet
        isOpen={mobileAuditSheetOpen}
        onClose={() => setMobileAuditSheetOpen(false)}
        testId="mobile-team-audit-sheet"
        title="Governance & Audit Log"
        subtitle={activeTeam?.brand.name || 'Team Compliance Trail'}
      >
        <div className="space-y-3 text-xs">
          {mobileAuditLoading && (
            <p className="font-mono text-ap-muted dark:text-ap-muted-dark py-4">
              Loading audit trail…
            </p>
          )}
          {mobileAuditError && (
            <p role="alert" className="font-mono text-rose-600 dark:text-rose-400 py-2">
              {mobileAuditError}
            </p>
          )}
          {!mobileAuditLoading && !mobileAuditError && mobileAuditEntries.length === 0 && (
            <p className="font-mono text-ap-muted dark:text-ap-muted-dark py-4">
              No governance events recorded for this team yet.
            </p>
          )}
          {mobileAuditEntries.length > 0 && (
            <div className="mr-mobile-divider-list border-t border-b border-[var(--mr-wb-hairline)]">
              {mobileAuditEntries.map((ev) => (
                <div key={ev.eventId} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                      {ev.action === 'TEAM_CREATED'
                        ? 'Team Created'
                        : ev.action === 'GUARDIAN_SAFETY_ALERT_SENT'
                          ? 'Safety Alert Sent (Guardian CC)'
                          : ev.action
                              .replace(/_/g, ' ')
                              .toLowerCase()
                              .replace(/\b\w/g, (c) => c.toUpperCase())}
                    </span>
                    <span className="font-mono text-2xs tabular-nums text-ap-muted dark:text-ap-muted-dark shrink-0">
                      {ev.createdAt.slice(0, 10)}
                    </span>
                  </div>
                  <div className="text-2xs font-mono text-ap-muted dark:text-ap-muted-dark truncate">
                    {ev.action} · Actor: {ev.actorSid || 'System'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </MobileBottomSheet>
      </div>
    </div>
  );
};
