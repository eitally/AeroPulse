import React from 'react';
import {
  Bell,
  BellRinging,
  Download,
  ShieldCheck,
  X,
} from '../../icons/PhosphorIcons';
import type { TeamMessagingPolicy, TeamSummaryWithRole } from '../../../types';
import { getNativePlatform, isNativeCapacitorApp } from '../../../utils/nativeMobileBridge';

interface TeamMessagingHeaderAndTabsProps {
  headingId: string;
  activeTeam: TeamSummaryWithRole;
  canManagePolicy: boolean;
  policy: TeamMessagingPolicy;
  onToggleAthleteReplies: () => void;
  onExportAuditCsv: () => void;
  onClose: () => void;
  commsTab: 'CHAT' | 'ANNOUNCEMENTS' | 'WORKOUT_NOTES';
  onSelectTab: (tab: 'CHAT' | 'ANNOUNCEMENTS' | 'WORKOUT_NOTES') => void;
}

export const TeamMessagingHeaderAndTabs: React.FC<TeamMessagingHeaderAndTabsProps> = ({
  headingId,
  activeTeam,
  canManagePolicy,
  policy,
  onToggleAthleteReplies,
  onExportAuditCsv,
  onClose,
  commsTab,
  onSelectTab,
}) => (
  <>
    <div className="shrink-0 px-4 py-2.5 bg-[#FAF8F4] dark:bg-[#161917] border-b border-[var(--mr-wb-hairline)] flex items-center justify-between gap-2">
      <div className="min-w-0 flex items-center gap-2 flex-1">
        <span
          title="SafeSport: Parent & Coach CC active"
          aria-label="SafeSport Parent and Coach CC active"
          className="inline-flex items-center justify-center text-[#1E4D36] dark:text-[#86EFAC] shrink-0"
        >
          <ShieldCheck className="w-4 h-4" weight="fill" />
        </span>
        <h2
          id={headingId}
          className="text-sm sm:text-base font-bold tracking-tight text-[#121413] dark:text-[#F6F3EC] truncate"
        >
          {activeTeam.brand.shortName || activeTeam.brand.name} · Comms Hub
        </h2>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {canManagePolicy && (
          <>
            <button
              type="button"
              data-testid="messaging-policy-replies-toggle"
              onClick={onToggleAthleteReplies}
              className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg border border-[var(--mr-wb-hairline-strong)] bg-white dark:bg-[#1A1D1B] hover:bg-[#EDE9DF] dark:hover:bg-[#242826] text-[11px] font-mono font-semibold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap transition-colors cursor-pointer"
            >
              {policy.athleteRepliesEnabled ? 'Replies: ON' : 'Broadcast Only'}
            </button>
            <button
              type="button"
              data-testid="messaging-export-csv-btn"
              aria-label="Export Messaging Audit CSV"
              title="Export Audit CSV"
              onClick={onExportAuditCsv}
              className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] rounded-lg border border-[var(--mr-wb-hairline)] bg-white dark:bg-[#1A1D1B] hover:bg-[#EDE9DF] dark:hover:bg-[#242826] text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
          </>
        )}
        <button
          type="button"
          aria-label="Close Team Messaging"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] rounded-lg text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" weight="bold" />
        </button>
      </div>
    </div>

    <div
      role="tablist"
      aria-label="Comms Hub Sections"
      className="shrink-0 px-4 bg-[#FAF8F4] dark:bg-[#161917] border-b border-[var(--mr-wb-hairline)] flex items-center gap-5 overflow-x-auto no-scrollbar"
    >
      {(
        [
          {
            id: 'CHAT' as const,
            label: 'Chat',
            count: (activeTeam.teamMessages || []).length,
            testId: 'comms-tab-chat',
          },
          {
            id: 'ANNOUNCEMENTS' as const,
            label: 'Announcements',
            count: (activeTeam.announcements || []).length,
            testId: 'comms-tab-announcements',
          },
          {
            id: 'WORKOUT_NOTES' as const,
            label: 'Workout Notes',
            count: (activeTeam.workoutComments || []).length,
            testId: 'comms-tab-workout-notes',
          },
        ] as const
      ).map((tab) => {
        const active = commsTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-testid={tab.testId}
            aria-selected={active}
            onClick={() => onSelectTab(tab.id)}
            className={`min-h-[44px] sm:min-h-[40px] py-2 border-b-2 -mb-px text-xs whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              active
                ? 'border-[#B83A24] dark:border-[#E05238] text-[#121413] dark:text-[#F6F3EC] font-bold'
                : 'border-transparent text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] font-medium'
            }`}
          >
            <span>{tab.label}</span>
            <span className="text-[11px] font-mono tabular-nums opacity-65">
              {tab.count}
            </span>
          </button>
        );
      })}
    </div>
  </>
);

interface TeamMessagingPushBarProps {
  pushEnabled: boolean;
  pushPanelExpanded: boolean;
  setPushPanelExpanded: (expanded: boolean) => void;
  pushCount: number;
  pushNotice: string | null;
  iosStandaloneNeeded: boolean;
  isSampleDemo: boolean;
  pushLoading: boolean;
  onSendTestPush: () => void;
  onToggleDevicePush: () => void;
}

export const TeamMessagingPushBar: React.FC<TeamMessagingPushBarProps> = ({
  pushEnabled,
  pushCount,
  pushNotice,
  iosStandaloneNeeded,
  isSampleDemo,
  pushLoading,
  onSendTestPush,
  onToggleDevicePush,
}) => {
  const isNative = isNativeCapacitorApp();
  const nativeChannelLabel = getNativePlatform() === 'android' ? 'FCM' : 'APNs';
  const showIosWebHint = !isNative && iosStandaloneNeeded;

  const summaryText = pushNotice
    ? pushNotice
    : isNative
      ? `Native Push Alerts (${nativeChannelLabel})`
      : pushEnabled
        ? 'Device push active'
        : showIosWebHint
          ? 'Email fallback · Add to Home Screen for push'
          : 'Email fallback active';

  return (
    <div className="shrink-0 min-h-[48px] px-4 py-1 bg-[#EDE9DF]/65 dark:bg-[#151816] border-b border-[var(--mr-wb-hairline)] flex items-center justify-between gap-2">
      <div className="min-w-0 flex items-center gap-2 flex-1">
        {pushEnabled ? (
          <BellRinging
            className="w-3.5 h-3.5 text-[#1E4D36] dark:text-[#86EFAC] shrink-0"
            weight="fill"
          />
        ) : (
          <Bell className="w-3.5 h-3.5 text-[#57544D] dark:text-[#A39E93] shrink-0" />
        )}
        <span
          title={summaryText}
          className="text-xs font-medium text-[#121413] dark:text-[#F6F3EC] truncate"
        >
          {summaryText}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {pushEnabled && !isSampleDemo && (
          <button
            type="button"
            disabled={pushLoading}
            data-testid="send-test-push-btn"
            onClick={onSendTestPush}
            className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg border border-[var(--mr-wb-hairline-strong)] bg-white dark:bg-[#1A1D1B] hover:bg-[#F6F3EC] dark:hover:bg-[#242826] text-[11px] font-semibold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            Test Alert
          </button>
        )}
        <button
          type="button"
          disabled={pushLoading}
          data-testid="toggle-device-push-btn"
          aria-pressed={pushEnabled}
          onClick={onToggleDevicePush}
          className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 transition-colors ${
            pushEnabled
              ? 'ap-status-prime'
              : 'bg-[#B83A24] hover:bg-[#9E2E1A] dark:bg-[#C23F28] dark:hover:bg-[#A8321E] text-white'
          }`}
        >
          {pushEnabled ? (
            <BellRinging className="w-3.5 h-3.5 shrink-0" weight="bold" />
          ) : (
            <Bell className="w-3.5 h-3.5 shrink-0" weight="bold" />
          )}
          <span>
            {pushLoading
              ? 'Updating…'
              : pushEnabled
                ? `Push Alerts ON${pushCount > 1 ? ` (${pushCount})` : ''}`
                : 'Enable Device Push'}
          </span>
        </button>
      </div>
    </div>
  );
};
