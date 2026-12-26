import React, { useState } from 'react';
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
          {activeTeam.brand.shortName || activeTeam.brand.name} Messages
        </h2>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {canManagePolicy && (
          <>
            <button
              type="button"
              data-testid="messaging-policy-replies-toggle"
              onClick={onToggleAthleteReplies}
              className="ap-btn-secondary !min-h-[44px] sm:!min-h-[34px] px-3 text-2xs font-mono font-semibold whitespace-nowrap cursor-pointer"
            >
              {policy.athleteRepliesEnabled ? 'Replies: ON' : 'Broadcast Only'}
            </button>
            <button
              type="button"
              data-testid="messaging-export-csv-btn"
              aria-label="Export Messaging Audit CSV"
              title="Export Audit CSV"
              onClick={onExportAuditCsv}
              className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] bg-[var(--mr-wb-inset)] text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] inline-flex items-center justify-center cursor-pointer"
            >
              <Download className="w-4 h-4" />
            </button>
          </>
        )}
        <button
          type="button"
          aria-label="Close Team Messaging"
          onClick={onClose}
          className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC] inline-flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" weight="bold" />
        </button>
      </div>
    </div>

    <div className="shrink-0 px-4 py-1.5 bg-[#FAF8F4] dark:bg-[#161917] border-b border-[var(--mr-wb-hairline)] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
      <div
        role="tablist"
        aria-label="Team Message Sections"
        className="flex items-center justify-between gap-2 w-full"
      >
        <div className="mr-pill-group">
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
                className="mr-pill-btn min-h-[44px] min-w-[44px] sm:min-h-[34px] px-3.5"
              >
                <span>{tab.label}</span>
                <span className="text-2xs font-mono tabular-nums opacity-65">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          role="tab"
          data-testid="comms-tab-workout-notes"
          aria-label="Workout Notes"
          aria-selected={commsTab === 'WORKOUT_NOTES'}
          onClick={() => onSelectTab('WORKOUT_NOTES')}
          className={`shrink-0 rounded-full min-h-[44px] sm:min-h-[32px] px-3 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
            commsTab === 'WORKOUT_NOTES'
              ? 'bg-[var(--mr-wb-inset)] text-[#121413] dark:text-[#F6F3EC]'
              : 'text-[#57544D] dark:text-[#A39E93] hover:text-[#121413] dark:hover:text-[#F6F3EC]'
          }`}
        >
          <span>Notes</span>
          {(activeTeam.workoutComments || []).length > 0 && (
            <span className="text-2xs font-mono tabular-nums opacity-65">
              {(activeTeam.workoutComments || []).length}
            </span>
          )}
        </button>
      </div>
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
  const [dismissed, setDismissed] = useState(false);
  const [toggledInSession, setToggledInSession] = useState(false);
  const isNative = isNativeCapacitorApp();
  const nativeChannelLabel = getNativePlatform() === 'android' ? 'FCM' : 'APNs';
  const showIosWebHint = !isNative && iosStandaloneNeeded;

  // Hide persistent push bar once push is already enabled on open, or once dismissed
  if (dismissed) return null;
  if (pushEnabled && !toggledInSession && !pushNotice) return null;

  const summaryText = pushNotice
    ? pushNotice
    : isNative
      ? `Native Push Alerts (${nativeChannelLabel})`
      : pushEnabled
        ? 'Device push active'
        : showIosWebHint
          ? 'Add to Home Screen for push alerts'
          : 'Turn on device push alerts';

  return (
    <div className="shrink-0 min-h-[40px] px-4 py-1 bg-[#EDE9DF]/55 dark:bg-[#151816] border-b border-[var(--mr-wb-hairline)] flex items-center justify-between gap-2">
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
          className="text-xs font-medium text-[#57544D] dark:text-[#A39E93] truncate"
        >
          {summaryText}
        </span>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {pushEnabled && !isSampleDemo && (
          <button
            type="button"
            disabled={pushLoading}
            data-testid="send-test-push-btn"
            title="Send test push notification"
            onClick={onSendTestPush}
            className="mr-action-quiet rounded-full min-h-[44px] sm:min-h-[32px] px-2.5 text-2xs font-semibold text-ap-ink dark:text-ap-chalk whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            Test
          </button>
        )}
        <button
          type="button"
          disabled={pushLoading}
          data-testid="toggle-device-push-btn"
          aria-pressed={pushEnabled}
          onClick={() => {
            setToggledInSession(true);
            onToggleDevicePush();
          }}
          className={`min-h-[44px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 transition-colors ${
            pushEnabled
              ? 'ap-status-prime'
              : 'mr-action-quiet ap-text-brand'
          }`}
        >
          <span>
            {pushLoading
              ? 'Updating…'
              : pushEnabled
                ? `Push ON${pushCount > 1 ? ` (${pushCount})` : ''}`
                : 'Enable push'}
          </span>
        </button>
        <button
          type="button"
          aria-label="Dismiss push alert notice"
          onClick={() => setDismissed(true)}
          className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] text-[#57544D] dark:text-[#A39E93] inline-flex items-center justify-center cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
