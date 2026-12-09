import React, { Suspense, useMemo, useState } from 'react';
import {
  generateAthleticNetEntryCsv,
  generateHyTekHy3File,
  type MeetEntryRecord,
} from '../../../physiology/meetDayOpsEngine';
import { openPrintableMeetDayPacketWindow } from '../../../utils/meetDayPacketExport';
import type {
  CoachEventGroup,
  MeetSeedingAuthority,
  TeamEventRecord,
  TeamEventRsvpRecord,
  TeamEventRsvpStatus,
  TeamEventTravelMode,
  TeamSummaryWithRole,
} from '../../../types';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
import { canCoachSignOffArea } from '../../../utils/meetLineupMatrixHelpers';
import type { ScheduledMeetItem } from '../../../utils/meetDayScheduleHelpers';
import {
  buildStaffAreaReadiness,
  type MeetSportMode,
} from '../../../utils/meetPlannerHelpers';
import type { SaveTeamEventInput } from '../../../utils/teamEventsApi';
import { WorkspaceErrorBoundary } from '../../WorkspaceErrorBoundary';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardText,
  Download,
  Lock,
} from '../../icons/PhosphorIcons';

const CoachMeetLogisticsPanel = lazyWithRetry(
  () =>
    import('../CoachMeetLogisticsPanel').then((m) => ({
      default: m.CoachMeetLogisticsPanel,
    })),
  { chunkKey: 'CoachMeetLogisticsPanel', restoreTab: 'coach' }
);

function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface MeetPlannerStepThreePublishProps {
  meet: ScheduledMeetItem;
  todayIso: string;
  sportMode: MeetSportMode;
  seedingAuthority: MeetSeedingAuthority;
  partitionByDivision: boolean;
  meetDelayMinutes: number;
  entries: MeetEntryRecord[];
  activeTeam: TeamSummaryWithRole | null;
  allowedEventGroups?: CoachEventGroup[];
  injuredMemberIds: Set<string>;
  rsvps: TeamEventRsvpRecord[];
  photoOptOutAthleteNames: string[];
  isHeadCoachOrAdmin: boolean;
  isPublishingMeet: boolean;
  isSavingTeamEvent: boolean;
  effectivePublishedAt?: string;
  hasUnpublishedChanges: boolean;
  publishedNotice?: string;
  onToggleAreaSignOff: (areaId: string) => void;
  onReviewAreaInStepOne: (areaId: string) => void;
  onPublishMeetPlan: () => void;
  onSaveTeamEvent?: (
    input: SaveTeamEventInput
  ) => Promise<{ photoReleaseOptOutNames?: string[]; event?: TeamEventRecord } | void>;
  onSubmitAthleteRsvp?: (params: {
    eventId: string;
    membershipId: string;
    status: TeamEventRsvpStatus;
    travelMode?: TeamEventTravelMode;
  }) => Promise<boolean>;
  onDeleteMeetEvent?: (eventId: string) => Promise<void>;
  onBackToStepTwo: () => void;
  onOpenMeetDayConsole: () => void;
}

export const MeetPlannerStepThreePublish: React.FC<MeetPlannerStepThreePublishProps> = ({
  meet,
  todayIso,
  sportMode,
  seedingAuthority,
  partitionByDivision,
  meetDelayMinutes,
  entries,
  activeTeam,
  allowedEventGroups,
  injuredMemberIds,
  rsvps,
  photoOptOutAthleteNames,
  isHeadCoachOrAdmin,
  isPublishingMeet,
  isSavingTeamEvent,
  effectivePublishedAt,
  hasUnpublishedChanges,
  publishedNotice,
  onToggleAreaSignOff,
  onReviewAreaInStepOne,
  onPublishMeetPlan,
  onSaveTeamEvent,
  onSubmitAthleteRsvp,
  onDeleteMeetEvent,
  onBackToStepTwo,
  onOpenMeetDayConsole,
}) => {
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const activeEntries = useMemo(() => entries.filter((e) => !e.scratched), [entries]);

  const readinessRows = useMemo(
    () =>
      buildStaffAreaReadiness({
        meet,
        entries: activeEntries,
        memberships: activeTeam?.memberships || [],
        injuredMemberIds,
        sportMode,
      }),
    [meet, activeEntries, activeTeam?.memberships, injuredMemberIds, sportMode]
  );

  const pendingAssistantAreas = useMemo(
    () => readinessRows.filter((r) => r.hasDedicatedAssistant && !r.signedOff),
    [readinessRows]
  );
  const allRowsSignedOff =
    readinessRows.length > 0 && readinessRows.every((r) => r.signedOff);
  const canPublishNow = isHeadCoachOrAdmin || allRowsSignedOff;

  const slugName = (meet.title || 'meet-entries')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const handlePrintHeatSheet = () => {
    const opened = openPrintableMeetDayPacketWindow({
      teamName: activeTeam?.brand.name || 'MeetReady Track & Field',
      meetTitle: meet.title,
      meetDate: meet.date,
      entries: activeEntries,
      partitionByDivision,
      seedingAuthority,
      athleticLiveUrl: meet.liveResultsUrl,
      meetDelayMinutes,
      showItinerary: true,
    });
    if (!opened) {
      setExportNotice('Pop-up blocked — allow pop-ups or export .HY3 / CSV below.');
    }
  };

  const handleExportHy3 = () => {
    const hy3 = generateHyTekHy3File({
      meetTitle: meet.title,
      meetDate: meet.date,
      teamName: activeTeam?.brand.name || 'MeetReady Team',
      teamCode: activeTeam?.brand.shortName || 'MRDY',
      entries: activeEntries,
    });
    triggerTextDownload(`${slugName || 'meet'}.hy3`, hy3);
    setExportNotice(`Exported Hy-Tek .HY3 (${activeEntries.length} entries).`);
  };

  const handleExportAthleticNet = () => {
    const csv = generateAthleticNetEntryCsv(activeEntries);
    triggerTextDownload(`${slugName || 'meet'}-athletic-net.csv`, csv, 'text/csv;charset=utf-8');
    setExportNotice(`Exported Athletic.net CSV (${activeEntries.length} entries).`);
  };

  return (
    <div data-testid="meet-planner-step3" className="space-y-4">
      {/* Publish & Export Masthead Card */}
      <div className="rounded-xl liquid-glass p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                Review, Staff Readiness &amp; Publish
              </h3>
              {effectivePublishedAt ? (
                <span
                  data-testid="meet-published-badge"
                  className={`px-2 py-0.5 rounded font-mono text-2xs font-bold ${
                    hasUnpublishedChanges ? 'ap-status-caution' : 'ap-status-prime'
                  }`}
                >
                  {hasUnpublishedChanges
                    ? 'Unpublished Changes'
                    : `Published ✓ ${new Date(effectivePublishedAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                      })}`}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded font-mono text-2xs font-bold ap-card-inset text-ap-muted dark:text-ap-muted-dark">
                  Draft (Auto-Saved)
                </span>
              )}
            </div>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
              {activeEntries.length} active entr{activeEntries.length === 1 ? 'y' : 'ies'} ready for{' '}
              <strong>{meet.title}</strong>. Publishing notifies athletes &amp; families and unlocks Meet Day timing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="step3-back-heats-btn"
              onClick={onBackToStepTwo}
              className="ap-btn-secondary !min-h-[42px] sm:!min-h-[38px] px-3 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back: Heats</span>
            </button>

            <button
              type="button"
              data-testid="meet-publish-plan-btn"
              disabled={!canPublishNow || isPublishingMeet}
              onClick={onPublishMeetPlan}
              className="ap-btn-primary mr-ink-stamp !min-h-[42px] sm:!min-h-[38px] px-5 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              {isPublishingMeet
                ? 'Publishing…'
                : effectivePublishedAt && !hasUnpublishedChanges
                  ? 'Re-Publish to Team ✓'
                  : 'Publish to Team'}
            </button>
          </div>
        </div>

        {/* Soft Warning (Never Hard-Blocks Head Coach!) */}
        {isHeadCoachOrAdmin && pendingAssistantAreas.length > 0 && (
          <div
            data-testid="meet-publish-soft-warning"
            className="rounded-lg ap-status-caution px-3.5 py-2.5 text-xs font-semibold flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Waiting on assistant coach sign-off for{' '}
                <strong>
                  {pendingAssistantAreas
                    .map((a) => `${a.label} (${a.assignedCoaches.join(', ')})`)
                    .join(', ')}
                </strong>
                . As Head Coach, you can still publish immediately.
              </span>
            </div>
          </div>
        )}

        {publishedNotice && (
          <div
            role="status"
            data-testid="meet-publish-feedback"
            className="rounded-lg ap-status-prime px-3.5 py-2 text-xs font-bold flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{publishedNotice}</span>
          </div>
        )}

        {exportNotice && (
          <div
            role="status"
            className="rounded-lg ap-status-info px-3.5 py-2 text-xs font-semibold"
          >
            {exportNotice}
          </div>
        )}

        {/* Staff Area Readiness Table (Only Assigned Coaches / Active Areas) */}
        <div
          data-testid="meet-coach-readiness-strip"
          className="rounded-2xl overflow-hidden bg-[var(--mr-wb-surface)]"
        >
          <div className="bg-[var(--mr-wb-inset)] px-3.5 py-2 border-b border-[var(--mr-wb-hairline)] flex items-center justify-between gap-2">
            <span className="font-mono text-2xs font-bold uppercase tracking-wider text-ap-ink dark:text-ap-chalk">
              Coach Area Handoffs
            </span>
            <span
              data-testid="meet-readiness-summary"
              className="font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark"
            >
              {readinessRows.filter((r) => r.signedOff).length} of {readinessRows.length} area
              {readinessRows.length === 1 ? '' : 's'} submitted
            </span>
          </div>

          {readinessRows.length === 0 ? (
            <div className="p-4 text-xs text-ap-muted dark:text-ap-muted-dark">
              Add entries in Step 1 to see area readiness and coach sign-offs here.
            </div>
          ) : (
            <div className="divide-y divide-ap-frame/10 dark:divide-white/10 bg-white dark:bg-ap-carbon">
              {readinessRows.map((row) => {
                const canToggle = canCoachSignOffArea({
                  areaId: row.areaId,
                  myRole: activeTeam?.myRole || 'HEAD_COACH',
                  myEventGroups: allowedEventGroups,
                });
                return (
                  <div
                    key={row.areaId}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                          {row.label}
                        </span>
                        <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                          · {row.assignedCoaches.join(', ')}
                        </span>
                        <span className="px-1.5 py-0.5 rounded ap-card-inset font-mono text-2xs font-bold tabular-nums">
                          {row.entryCount} entr{row.entryCount === 1 ? 'y' : 'ies'}
                        </span>
                        {row.nfhsViolationCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded ap-status-strained font-mono text-2xs font-bold">
                            {row.nfhsViolationCount} NFHS &gt;4
                          </span>
                        )}
                        {row.injuredEntryCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded ap-status-strained font-mono text-2xs font-bold">
                            {row.injuredEntryCount} Injured
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onReviewAreaInStepOne(row.areaId)}
                        className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[34px] px-3 text-2xs font-bold cursor-pointer"
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        disabled={!canToggle}
                        data-testid={`meet-readiness-area-${row.areaId.toLowerCase()}`}
                        aria-pressed={row.signedOff}
                        onClick={() => onToggleAreaSignOff(row.areaId)}
                        className={`rounded-full min-h-[44px] sm:min-h-[34px] px-3.5 text-2xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                          !canToggle
                            ? 'opacity-50 cursor-not-allowed bg-[var(--mr-wb-inset)] text-ap-muted'
                            : row.signedOff
                              ? 'ap-status-prime cursor-pointer'
                              : 'ap-btn-secondary cursor-pointer'
                        }`}
                      >
                        {!canToggle ? (
                          <Lock className="w-3 h-3" />
                        ) : row.signedOff ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : null}
                        <span>
                          {row.signedOff
                            ? `Submitted ✓ (${row.signedByName || 'Coach'})`
                            : 'Mark Ready'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Print & 3rd-Party Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--mr-wb-hairline)]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="meet-print-packet-btn"
              onClick={handlePrintHeatSheet}
              className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[38px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardText className="w-3.5 h-3.5" />
              <span>Print Heat Sheet</span>
            </button>
            <button
              type="button"
              data-testid="step3-export-hy3-btn"
              onClick={handleExportHy3}
              className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[38px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Hy-Tek .HY3 (Beta)</span>
            </button>
            <button
              type="button"
              data-testid="step3-export-anet-btn"
              onClick={handleExportAthleticNet}
              className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[38px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Athletic.net CSV</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenMeetDayConsole}
            className="mr-action-quiet rounded-full text-xs font-semibold ap-text-brand min-h-[44px] sm:min-h-[34px] cursor-pointer"
          >
            Open Meet Day Console
          </button>
        </div>
      </div>

      {/* Integrated Bus, Travel, Live Link & RSVPs */}
      <WorkspaceErrorBoundary fallbackTitle="Meet Transport & Logistics" restoreTab="coach">
        <Suspense
          fallback={
            <div className="h-56 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
              Loading Bus, Travel &amp; RSVPs…
            </div>
          }
        >
          <CoachMeetLogisticsPanel
            meet={meet}
            teamName={activeTeam?.brand.name}
            todayIso={todayIso}
            rsvps={rsvps}
            memberships={activeTeam?.memberships || []}
            injuryCases={activeTeam?.injuryCases || []}
            photoOptOutAthleteNames={photoOptOutAthleteNames}
            isSaving={isSavingTeamEvent}
            onSaveMeetEvent={onSaveTeamEvent || (async () => undefined)}
            onSubmitAthleteRsvp={onSubmitAthleteRsvp}
            onDeleteMeetEvent={onDeleteMeetEvent}
          />
        </Suspense>
      </WorkspaceErrorBoundary>
    </div>
  );
};
