import React, { useEffect, useRef, useState } from 'react';
import { COACH_EVENT_GROUP_OPTIONS } from '../../../physiology/teamOnboardingEngine';
import type {
  CoachEventGroup,
  TeamMembershipRecord,
  TeamMessageChannelScope,
  TeamMessagingPolicy,
  TeamSummaryWithRole,
} from '../../../types';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Lock,
  Plus,
  Trash2,
  Users,
} from '../../icons/PhosphorIcons';
import { CommsSubgroupManager } from '../CommsHubSecondaryTabs';
import type { DirectThreadSummary } from './teamMessagingHelpers';

interface TeamMessagingChannelRailProps {
  activeTeam: TeamSummaryWithRole;
  isStaff: boolean;
  isSampleDemo: boolean;
  activeScope: TeamMessageChannelScope;
  setActiveScope: (scope: TeamMessageChannelScope) => void;
  setStatusError: (msg: string | null) => void;
  setStatusInfo: (msg: string | null) => void;
  setOpenReceiptMsgId: (id: string | null) => void;
  selectedGroup: CoachEventGroup;
  setSelectedGroup: (group: CoachEventGroup) => void;
  resolvedSubgroupId: string;
  setSelectedSubgroupId: (id: string) => void;
  subgroupComposerOpen: boolean;
  setSubgroupComposerOpen: (open: boolean) => void;
  onApplyTeam: (updated: TeamSummaryWithRole) => void;
  onTeamsUpdated: (teams: TeamSummaryWithRole[], activeTeamId?: string) => void;
  onDeleteSubgroup: (subgroupId: string) => void;
  athleteMembers: TeamMembershipRecord[];
  resolvedDirectAthlete: TeamMembershipRecord | null;
  setSelectedAthleteMembershipId: (id: string) => void;
  directThreads: DirectThreadSummary[];
  isQuietHours: boolean;
  policy: TeamMessagingPolicy;
  emergencyOverride: boolean;
  setEmergencyOverride: (val: boolean) => void;
}

export const TeamMessagingChannelRail: React.FC<TeamMessagingChannelRailProps> = ({
  activeTeam,
  isStaff,
  isSampleDemo,
  activeScope,
  setActiveScope,
  setStatusError,
  setStatusInfo,
  setOpenReceiptMsgId,
  selectedGroup,
  setSelectedGroup,
  resolvedSubgroupId,
  setSelectedSubgroupId,
  subgroupComposerOpen,
  setSubgroupComposerOpen,
  onApplyTeam,
  onTeamsUpdated,
  onDeleteSubgroup,
  athleteMembers,
  resolvedDirectAthlete,
  setSelectedAthleteMembershipId,
  directThreads,
  isQuietHours,
  policy,
  emergencyOverride,
  setEmergencyOverride,
}) => {
  const [audienceOpen, setAudienceOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!audienceOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setAudienceOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setAudienceOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape, true);
    };
  }, [audienceOpen]);

  const audienceOptions = (
    [
      {
        id: 'ALL_TEAM',
        label: 'Whole Team',
        hint: 'Athletes, parents & coaching staff',
        testId: 'msg-channel-all',
        show: true,
      },
      {
        id: 'EVENT_GROUP',
        label: 'Event Group',
        hint: 'Filter to a single training group',
        testId: 'msg-channel-group',
        show: activeTeam.brand.programDiscipline !== 'CROSS_COUNTRY',
      },
      {
        id: 'PARENTS_ONLY',
        label: 'Parents Only',
        hint: 'Guardians & staff (hidden from athletes)',
        testId: 'messaging-scope-parents_only',
        show: isStaff || activeTeam.myRole === 'PARENT_FOLLOWER',
      },
      {
        id: 'CUSTOM_SUBGROUP',
        label: 'Sub-Groups',
        hint: 'Buses, carpools & relay pools',
        testId: 'messaging-scope-custom_subgroup',
        show:
          isStaff ||
          activeTeam.myRole === 'PARENT_FOLLOWER' ||
          (activeTeam.customSubgroups?.length || 0) > 0,
      },
      {
        id: 'COACHES_STAFF',
        label: 'Coaches & Staff',
        hint: 'Private coaching staff channel',
        testId: 'msg-channel-staff',
        show: isStaff,
      },
      {
        id: 'DIRECT_TRANSPARENT',
        label: 'Direct 1:1',
        hint: '1:1 with automatic Parent & Coach CC',
        testId: 'msg-channel-direct',
        show: true,
      },
    ] as const
  ).filter((c) => c.show);

  const activeOption =
    audienceOptions.find((o) => o.id === activeScope) || audienceOptions[0];
  const subgroups = activeTeam.customSubgroups || [];
  const activeSubgroup = subgroups.find((g) => g.id === resolvedSubgroupId) || null;
  const canDeleteActiveSubgroup = Boolean(
    activeSubgroup &&
      (isStaff ||
        (activeTeam.myRole === 'PARENT_FOLLOWER' &&
          activeSubgroup.parentOnly &&
          activeSubgroup.createdByMembershipId === activeTeam.myMembershipId))
  );
  const showDirectAthleteSelect =
    (isStaff ||
      (activeTeam.myRole === 'PARENT_FOLLOWER' &&
        (activeTeam.myLinkedChildMembershipIds?.length || 0) > 1)) &&
    athleteMembers.length > 0;

  return (
    <div className="shrink-0">
      {/* Single To: Audience Picker Bar */}
      <div
        ref={pickerRef}
        className="relative px-4 py-1.5 bg-white dark:bg-[#1A1D1B] border-b border-[var(--mr-wb-hairline)] flex flex-wrap items-center gap-2 min-w-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-2xs font-mono font-semibold uppercase tracking-wider text-[#57544D] dark:text-[#A39E93] shrink-0">
            To:
          </span>
          <button
            type="button"
            data-testid="comms-audience-picker-btn"
            aria-expanded={audienceOpen}
            aria-haspopup="listbox"
            onClick={() => setAudienceOpen((prev) => !prev)}
            className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] px-3.5 py-1 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer min-w-0 max-w-full"
          >
            <span className="truncate">{activeOption.label}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#57544D] dark:text-[#A39E93] shrink-0 transition-transform ${
                audienceOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        {/* Inline secondary scope selector */}
        {activeScope === 'EVENT_GROUP' && (
          <select
            aria-label="Select Event Group Channel"
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value as CoachEventGroup)}
            className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-semibold text-[#121413] dark:text-[#F6F3EC] max-w-full"
          >
            {COACH_EVENT_GROUP_OPTIONS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.shortLabel}
              </option>
            ))}
          </select>
        )}

        {activeScope === 'CUSTOM_SUBGROUP' && (
          <div className="flex items-center gap-1.5 min-w-0 flex-1 justify-end">
            {subgroups.length > 0 && (
              <select
                aria-label="Select Custom Sub-Group"
                value={resolvedSubgroupId}
                onChange={(e) => setSelectedSubgroupId(e.target.value)}
                className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-semibold text-[#121413] dark:text-[#F6F3EC] min-w-0 max-w-[190px] truncate"
              >
                {subgroups.map((sg) => (
                  <option key={sg.id} value={sg.id}>
                    {sg.name} ({sg.memberIds.length})
                  </option>
                ))}
              </select>
            )}
            {canDeleteActiveSubgroup && activeSubgroup && (
              <button
                type="button"
                aria-label={`Delete sub-group ${activeSubgroup.name}`}
                onClick={() => onDeleteSubgroup(activeSubgroup.id)}
                className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] text-[#B83A24] dark:text-[#F07A65] hover:bg-[#FDF0ED] dark:hover:bg-[#B83A24]/15 inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            {(isStaff || activeTeam.myRole === 'PARENT_FOLLOWER') && !subgroupComposerOpen && (
              <button
                type="button"
                data-testid="comms-subgroup-create-btn"
                onClick={() => setSubgroupComposerOpen(true)}
                className="ap-btn-secondary !min-h-[44px] sm:!min-h-[36px] px-3 py-1 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {activeTeam.myRole === 'PARENT_FOLLOWER' ? 'New Parent Group' : 'New'}
                </span>
              </button>
            )}
          </div>
        )}

        {activeScope === 'PARENTS_ONLY' && (
          <span
            data-testid="msg-parents-only-banner"
            title="Parents and staff only; hidden from athletes"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F6F3EC] dark:bg-[#242826] text-2xs font-semibold text-[#57544D] dark:text-[#A39E93] shrink-0"
          >
            <Users className="w-3 h-3 text-[#B83A24] dark:text-[#F07A65] shrink-0" />
            <span>Parents &amp; Staff only</span>
          </span>
        )}

        {activeScope === 'DIRECT_TRANSPARENT' && showDirectAthleteSelect && (() => {
          const selectableAthletes = isStaff
            ? athleteMembers
            : athleteMembers.filter((m) =>
                (activeTeam.myLinkedChildMembershipIds || []).includes(m.membershipId)
              );
          const recentThreadIds = new Set(directThreads.map((t) => t.membershipId));
          const otherAthletes = selectableAthletes.filter(
            (m) => !recentThreadIds.has(m.membershipId)
          );
          return (
            <select
              aria-label="Select Athlete for SafeSport Thread"
              data-testid="msg-direct-athlete-select"
              value={resolvedDirectAthlete?.membershipId || ''}
              onChange={(e) => setSelectedAthleteMembershipId(e.target.value)}
              className="min-h-[44px] sm:min-h-[36px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-semibold text-[#121413] dark:text-[#F6F3EC] min-w-0 max-w-full flex-1 sm:flex-initial"
            >
              {isStaff && directThreads.length > 0 ? (
                <>
                  <optgroup label="Recent Threads">
                    {directThreads.map((thr) => (
                      <option key={`recent-${thr.membershipId}`} value={thr.membershipId}>
                        {thr.athleteName} ({thr.count})
                      </option>
                    ))}
                  </optgroup>
                  {otherAthletes.length > 0 && (
                    <optgroup label="All Athletes">
                      {otherAthletes.map((m) => (
                        <option key={m.membershipId} value={m.membershipId}>
                          {m.invitedName}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </>
              ) : (
                selectableAthletes.map((m) => (
                  <option key={m.membershipId} value={m.membershipId}>
                    {m.invitedName}
                  </option>
                ))
              )}
            </select>
          );
        })()}

        {activeScope === 'DIRECT_TRANSPARENT' && (
          <span
            data-testid="msg-safesport-cc-banner"
            title="SafeSport CC: Coach & Parent/Guardian included"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E7F3EC] dark:bg-[#1E4D36]/30 text-[#1E4D36] dark:text-[#86EFAC] text-2xs font-semibold shrink-0"
          >
            <Lock className="w-3 h-3 shrink-0" />
            <span>Parent CC</span>
          </span>
        )}

        {/* Structured Audience Dropdown Popover (kept in DOM with hidden when closed for SSR checks) */}
        <div
          role="listbox"
          aria-label="Select message audience"
          aria-hidden={!audienceOpen}
          className={
            audienceOpen
              ? 'absolute left-4 right-4 sm:right-auto sm:w-80 top-full mt-1 z-30 rounded-2xl border border-[var(--mr-wb-hairline-strong)] bg-white dark:bg-[#1A1D1B] shadow-xl py-1 divide-y divide-[var(--mr-wb-hairline)]'
              : 'hidden'
          }
        >
          {audienceOptions.map((ch) => {
            const active = activeScope === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                role="option"
                data-testid={ch.testId}
                aria-selected={active}
                onClick={() => {
                  setActiveScope(ch.id);
                  setStatusError(null);
                  setOpenReceiptMsgId(null);
                  setAudienceOpen(false);
                }}
                className={`w-full min-h-[44px] px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F6F3EC] dark:bg-[#242826]'
                    : 'hover:bg-[#F6F3EC]/70 dark:hover:bg-[#242826]/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#121413] dark:text-[#F6F3EC]">
                    {ch.label}
                  </div>
                  <div className="text-2xs text-[#57544D] dark:text-[#A39E93] truncate">
                    {ch.hint}
                  </div>
                </div>
                {active && (
                  <Check
                    className="w-4 h-4 text-[#B83A24] dark:text-[#E05238] shrink-0"
                    weight="bold"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-group composer */}
      {activeScope === 'CUSTOM_SUBGROUP' && (subgroups.length === 0 || subgroupComposerOpen) && (
        <div className="px-4 py-2 bg-[#F6F3EC] dark:bg-[#151816] border-b border-[var(--mr-wb-hairline)] text-xs space-y-2">
          {subgroups.length === 0 && !subgroupComposerOpen && (
            <p className="text-2xs text-[#57544D] dark:text-[#A39E93]">
              No sub-groups yet. Tap New to create one (e.g. Travel Bus #1, Carpool).
            </p>
          )}
          {subgroupComposerOpen && (
            <CommsSubgroupManager
              activeTeam={activeTeam}
              isSampleDemo={isSampleDemo}
              onApplyTeam={onApplyTeam}
              onTeamsUpdated={onTeamsUpdated}
              onCreated={(sgId) => {
                setSelectedSubgroupId(sgId);
                setSubgroupComposerOpen(false);
                setStatusInfo('Custom sub-group created ✓');
              }}
              onCancel={() => setSubgroupComposerOpen(false)}
              onError={(msg) => setStatusError(msg)}
            />
          )}
        </div>
      )}

      {isQuietHours && (
        <div className="px-4 py-1.5 bg-[#FFFBEB] dark:bg-[#D97706]/15 border-b border-[var(--mr-wb-hairline)] flex flex-wrap items-center justify-between gap-2 text-2xs text-[#92400E] dark:text-[#FCD34D]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Quiet Hours ({policy.quietHoursStartHour}:00–{policy.quietHoursEndHour}:00)
            </span>
          </span>
          <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
            <input
              type="checkbox"
              data-testid="msg-emergency-override"
              checked={emergencyOverride}
              onChange={(e) => setEmergencyOverride(e.target.checked)}
            />
            <span>Emergency Override</span>
          </label>
        </div>
      )}
    </div>
  );
};
