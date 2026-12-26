import React, { Suspense, useMemo, useRef, useState } from 'react';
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
  ChevronDown,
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
}) => {
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const flushLogisticsSaveRef = useRef<(() => Promise<boolean>) | null>(null);

  const isHomeMeet = seedingAuthority === 'HOST_DUAL_MEET' || meet.meetHostingMode === 'HOME';

  const handlePublishWithLogisticsSave = async () => {
    if (flushLogisticsSaveRef.current) {
      const ok = await flushLogisticsSaveRef.current();
      if (!ok) return;
    }
    onPublishMeetPlan();
  };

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
      setExportNotice('Pop-up blocked. Allow pop-ups or export .HY3 / CSV.');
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
      <div className="rounded-xl liquid-glass p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-ap-ink dark:text-ap-chalk">
                Review &amp; Publish
              </h3>
              {effectivePublishedAt && (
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
              )}
            </div>
            <p className="text-xs text-ap-muted dark:text-ap-muted-dark">
              {activeEntries.length} active entr{activeEntries.length === 1 ? 'y' : 'ies'} for{' '}
              <strong>{meet.title}</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="step3-back-heats-btn"
              onClick={onBackToStepTwo}
              className="md:hidden ap-btn-secondary rounded-full !min-h-[44px] px-3 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Heats</span>
            </button>

            <div className="relative">
              <button
                type="button"
                data-testid="step3-export-menu-btn"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((v) => !v)}
                className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[38px] px-3.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {exportMenuOpen && (
                <div className="absolute right-0 mt-1.5 z-30 min-w-[190px] rounded-xl bg-[var(--mr-wb-surface,#FFFFFF)] dark:bg-[#1A1C1B] border border-[var(--mr-wb-hairline-strong)] shadow-lg p-1.5 space-y-1">
                  <button
                    type="button"
                    data-testid="meet-print-packet-btn"
                    onClick={() => {
                      setExportMenuOpen(false);
                      handlePrintHeatSheet();
                    }}
                    className="w-full text-left ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ClipboardText className="w-3.5 h-3.5 shrink-0" />
                    <span>Print Heat Sheet</span>
                  </button>
                  <button
                    type="button"
                    data-testid="step3-export-hy3-btn"
                    onClick={() => {
                      setExportMenuOpen(false);
                      handleExportHy3();
                    }}
                    className="w-full text-left ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>Hy-Tek .HY3</span>
                  </button>
                  <button
                    type="button"
                    data-testid="step3-export-anet-btn"
                    onClick={() => {
                      setExportMenuOpen(false);
                      handleExportAthleticNet();
                    }}
                    className="w-full text-left ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[36px] px-3 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>Athletic.net CSV</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="meet-publish-plan-btn"
              disabled={!canPublishNow || isPublishingMeet || isSavingTeamEvent}
              onClick={() => void handlePublishWithLogisticsSave()}
              className="ap-btn-primary mr-ink-stamp rounded-full !min-h-[44px] sm:!min-h-[38px] px-5 text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              {isPublishingMeet
                ? 'Publishing…'
                : effectivePublishedAt && !hasUnpublishedChanges
                  ? 'Re-Publish Meet ✓'
                  : 'Publish Meet'}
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

        {/* Compact Coach Area Handoffs Strip */}
        <div
          data-testid="meet-coach-readiness-strip"
          className="rounded-xl overflow-hidden bg-[var(--mr-wb-surface)] border border-[var(--mr-wb-hairline)]"
        >
          <div className="bg-[var(--mr-wb-inset)] px-3 py-1.5 border-b border-[var(--mr-wb-hairline)] flex items-center justify-between gap-2">
            <span className="font-mono text-2xs font-bold uppercase tracking-wider text-ap-ink dark:text-ap-chalk">
              Coach Area Handoffs
            </span>
            <span
              data-testid="meet-readiness-summary"
              className="font-mono text-2xs font-bold text-ap-muted dark:text-ap-muted-dark"
            >
              {readinessRows.filter((r) => r.signedOff).length}/{readinessRows.length} ready
            </span>
          </div>

          {readinessRows.length === 0 ? (
            <div className="p-3 text-xs text-ap-muted dark:text-ap-muted-dark">
              Add entries in Step 1 to track area sign-offs.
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
                    className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                      <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                        {row.label}
                      </span>
                      <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                        · {row.assignedCoaches.join(', ')}
                      </span>
                      <span className="px-1.5 py-0.5 rounded ap-card-inset font-mono text-2xs font-bold tabular-nums">
                        {row.entryCount}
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

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onReviewAreaInStepOne(row.areaId)}
                        className="ap-btn-secondary rounded-full !min-h-[44px] sm:!min-h-[30px] px-2.5 text-2xs font-bold cursor-pointer"
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        disabled={!canToggle}
                        data-testid={`meet-readiness-area-${row.areaId.toLowerCase()}`}
                        aria-pressed={row.signedOff}
                        onClick={() => onToggleAreaSignOff(row.areaId)}
                        className={`rounded-full min-h-[44px] sm:min-h-[30px] px-3 text-2xs font-bold inline-flex items-center gap-1 transition-colors ${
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
                          {row.signedOff ? 'Ready ✓' : 'Mark Ready'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Integrated Meet Details, Bus & Collapsed Attendance Roster */}
      <WorkspaceErrorBoundary fallbackTitle="Meet Transport & Logistics" restoreTab="coach">
        <Suspense
          fallback={
            <div className="h-56 rounded-xl liquid-glass-subtle flex items-center justify-center text-xs font-mono text-ap-muted">
              Loading Meet Details &amp; Bus…
            </div>
          }
        >
          <CoachMeetLogisticsPanel
            mode="PLANNING"
            isHomeMeet={isHomeMeet}
            meet={meet}
            teamName={activeTeam?.brand.name}
            todayIso={todayIso}
            rsvps={rsvps}
            memberships={activeTeam?.memberships || []}
            injuryCases={activeTeam?.injuryCases || []}
            photoOptOutAthleteNames={photoOptOutAthleteNames}
            isSaving={isSavingTeamEvent}
            registerFlushSave={(fn) => {
              flushLogisticsSaveRef.current = fn;
            }}
            onSaveMeetEvent={onSaveTeamEvent || (async () => undefined)}
            onSubmitAthleteRsvp={onSubmitAthleteRsvp}
            onDeleteMeetEvent={onDeleteMeetEvent}
          />
        </Suspense>
      </WorkspaceErrorBoundary>
    </div>
  );
};
