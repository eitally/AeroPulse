import React from 'react';
import type { ConnectedAthleteRecord } from '../../types';
import {
  RACE_STOPWATCH_PRESETS,
  type RunnerSplitTelemetry,
} from '../../hooks/useTracksideStopwatch';
import type { VdotPodRosterInput } from '../../physiology/scholasticEngine';
import type { StopwatchOutboxFlushResult } from '../../utils/stopwatchTeamSync';
import { TracksideMeetPassportPanel } from '../track/TracksideMeetPassportPanel';
import {
  ArrowCounterClockwise,
  Check,
  CheckCircle2,
  Copy,
  DownloadSimple,
  Plus,
  ShareNetwork,
  Trophy,
  Users,
  WifiSlash,
} from '../icons/PhosphorIcons';

export interface TracksideWalkOnAndSaveBarProps {
  sessionType: 'WORKOUT' | 'RACE';
  sessionTitle: string;
  activeRacePreset: (typeof RACE_STOPWATCH_PRESETS)[number];
  runnerTelemetries: RunnerSplitTelemetry[];
  connectedRoster: ConnectedAthleteRecord[];
  extraPodAthletes: VdotPodRosterInput[];
  includeSelfRunner: boolean;
  setIncludeSelfRunner: React.Dispatch<React.SetStateAction<boolean>>;
  walkOnName: string;
  setWalkOnName: React.Dispatch<React.SetStateAction<string>>;
  walkOnVdot?: string;
  setWalkOnVdot?: React.Dispatch<React.SetStateAction<string>>;
  copiedCsv: boolean;
  totalSplitCount: number;
  includeWarmupCooldown: boolean;
  setIncludeWarmupCooldown: React.Dispatch<React.SetStateAction<boolean>>;
  saveFeedbackMsg: string | null;
  saveFeedbackTone: 'prime' | 'caution';
  isSavingToThresh: boolean;
  pendingOutboxCount: number;
  isOnline: boolean;
  isFlushingOutbox: boolean;
  postSaveActionLabel: string;
  stopwatchRunning: boolean;
  stopwatchElapsedMs: number;
  isHoldingPause: boolean;
  setIsHoldingPause: React.Dispatch<React.SetStateAction<boolean>>;
  holdPauseTimerRef: React.MutableRefObject<number | null>;
  holdPauseSucceededRef: React.MutableRefObject<boolean>;
  showChuteBar: boolean;
  setShowChuteBar: (open: boolean) => void;
  chuteQueueSecs: number[];
  tapHistoryLength: number;
  onFlushStopwatchOutbox?: () => Promise<StopwatchOutboxFlushResult>;
  onManualFlushOutbox: () => Promise<void>;
  onAddWalkOn: (e: React.FormEvent) => void;
  onRemoveWalkOn: (id: string) => void;
  onCopyCsv: () => void;
  onDownloadCsv: () => void;
  onShareStopwatchCard: () => void;
  onSaveToThresh: () => Promise<void>;
  onOpenActivitiesTab: () => void;
  onOpenRosterModal: () => void;
  onGunToggle: () => void;
  onChuteTap: () => void;
  onUndo: () => void;
  setLiveAnnouncement: React.Dispatch<React.SetStateAction<string>>;
}

export const TracksideWalkOnAndSaveBar: React.FC<TracksideWalkOnAndSaveBarProps> = ({
  sessionType,
  sessionTitle,
  activeRacePreset,
  runnerTelemetries,
  connectedRoster,
  extraPodAthletes,
  includeSelfRunner,
  setIncludeSelfRunner,
  walkOnName,
  setWalkOnName,
  walkOnVdot,
  setWalkOnVdot,
  copiedCsv,
  totalSplitCount,
  includeWarmupCooldown,
  setIncludeWarmupCooldown,
  saveFeedbackMsg,
  saveFeedbackTone,
  isSavingToThresh,
  pendingOutboxCount,
  isOnline,
  isFlushingOutbox,
  postSaveActionLabel,
  onFlushStopwatchOutbox,
  onManualFlushOutbox: handleManualFlushOutbox,
  onAddWalkOn: handleAddWalkOn,
  onRemoveWalkOn: handleRemoveWalkOn,
  onCopyCsv: handleCopyCsv,
  onDownloadCsv: handleDownloadCsv,
  onShareStopwatchCard: handleShareStopwatchCard,
  onSaveToThresh: handleSaveToThresh,
  onOpenActivitiesTab,
  onOpenRosterModal,
}) => {
  return (
    <>
      <section className="ap-card rounded-2xl p-4 sm:p-5 space-y-4 scroll-mb-28">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Quick Walk-On Runner Adder */}
          <form onSubmit={handleAddWalkOn} className="flex flex-wrap items-center gap-2 scroll-mb-28">
            <input
              type="text"
              value={walkOnName}
              onChange={(e) => setWalkOnName(e.target.value)}
              placeholder="Add walk-on runner name..."
              aria-label="Walk-On Runner Name"
              className="w-48 sm:w-56 min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-3 text-xs text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted dark:placeholder:text-ap-muted-dark focus:outline-none focus:ring-2 focus:ring-[var(--ap-school-accent,#B83A24)]"
            />
            {setWalkOnVdot && (
              <input
                type="number"
                min={25}
                max={85}
                value={walkOnVdot ?? ''}
                onChange={(e) => setWalkOnVdot(e.target.value)}
                placeholder="VDOT"
                aria-label="Walk-On Runner VDOT"
                title="Optional VDOT / fitness level for pod pace targets (25-85)"
                className="w-20 min-h-[44px] sm:min-h-[38px] rounded-[10px] border border-[var(--mr-wb-hairline-strong)] bg-[var(--mr-wb-surface)] px-2.5 text-xs font-mono tabular-nums text-ap-ink dark:text-ap-chalk placeholder:text-ap-muted dark:placeholder:text-ap-muted-dark focus:outline-none focus:ring-2 focus:ring-[var(--ap-school-accent,#B83A24)]"
              />
            )}
            <button
              type="submit"
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 ap-text-brand" weight="bold" />
              <span>Add Runner</span>
            </button>

            <button
              type="button"
              onClick={onOpenRosterModal}
              className="ap-btn-secondary rounded-full min-h-[44px] sm:!min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 ap-text-brand" weight="duotone" />
              <span>Manage Squad</span>
            </button>
          </form>

          {/* Include Self Toggle + Walk-on chips */}
          <div className="flex flex-wrap items-center gap-2">
            {(connectedRoster.length > 0 || extraPodAthletes.length > 0) && (
              <label className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-2 px-3 rounded-full bg-[var(--mr-wb-inset)] text-xs font-semibold text-ap-ink dark:text-ap-chalk cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSelfRunner}
                  onChange={(e) => setIncludeSelfRunner(e.target.checked)}
                  className="accent-[var(--ap-school-accent,#B83A24)]"
                />
                <span>Include Myself</span>
              </label>
            )}

            {extraPodAthletes.map((w) => (
              <span
                key={w.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ap-card-inset text-2xs font-mono text-ap-ink dark:text-ap-chalk"
              >
                <span>{w.name}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveWalkOn(w.id)}
                  aria-label={`Remove ${w.name}`}
                  className="mr-action-quiet rounded-full min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] !p-0 inline-flex items-center justify-center text-rose-700 dark:text-rose-400 font-bold cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>

        {/* Bottom Export & 1-Click Save Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--mr-wb-hairline)]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="stopwatch-copy-csv"
              onClick={handleCopyCsv}
              disabled={totalSplitCount === 0}
              className="ap-btn-secondary rounded-full min-h-[44px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              {copiedCsv ? (
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" weight="bold" />
              ) : (
                <Copy className="w-4 h-4" weight="duotone" />
              )}
              <span>{copiedCsv ? 'Copied CSV' : 'Copy CSV'}</span>
            </button>

            <button
              type="button"
              data-testid="stopwatch-export-csv"
              onClick={handleDownloadCsv}
              disabled={totalSplitCount === 0}
              className="ap-btn-secondary rounded-full min-h-[44px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              <DownloadSimple className="w-4 h-4 ap-text-brand" weight="bold" />
              <span>Export .CSV</span>
            </button>

            <button
              type="button"
              data-testid="stopwatch-share-card"
              onClick={handleShareStopwatchCard}
              disabled={totalSplitCount === 0}
              className="ap-btn-secondary rounded-full min-h-[44px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              <ShareNetwork className="w-4 h-4 ap-text-brand" weight="bold" />
              <span>Share PNG Card</span>
            </button>

            {sessionType === 'RACE' && (
              <label className="min-h-[44px] inline-flex items-center gap-2 px-3.5 rounded-full bg-[var(--mr-wb-inset)] text-xs font-medium text-ap-ink dark:text-ap-chalk cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeWarmupCooldown}
                  onChange={(e) => setIncludeWarmupCooldown(e.target.checked)}
                  className="accent-[var(--ap-school-accent,#B83A24)]"
                />
                <span>Include Warmup/Cooldown</span>
              </label>
            )}
          </div>

          <button
            type="button"
            data-testid="stopwatch-save-thresh"
            onClick={() => void handleSaveToThresh()}
            disabled={totalSplitCount === 0 || isSavingToThresh}
            className={`${
              totalSplitCount > 0 ? 'ap-btn-primary' : 'ap-btn-secondary'
            } rounded-full min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-xs font-bold disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed transition-colors`}
          >
            {sessionType === 'RACE' ? (
              <Trophy className="w-4 h-4 shrink-0" weight="duotone" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" weight="duotone" />
            )}
            <span>
              {isSavingToThresh
                ? 'Saving Splits…'
                : sessionType === 'RACE'
                  ? 'Save Official Race Marks to MeetReady'
                  : 'Save Workout Splits to MeetReady'}
            </span>
          </button>
        </div>

        {pendingOutboxCount > 0 && (
          <div
            role="status"
            data-testid="stopwatch-outbox-banner"
            className="rounded-xl ap-status-caution px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"
          >
            <span className="inline-flex items-center gap-2">
              <WifiSlash className="w-4 h-4 shrink-0" weight="bold" />
              <span>
                Pending Sync: {pendingOutboxCount} offline athlete stopwatch{' '}
                {pendingOutboxCount === 1 ? 'log' : 'logs'} saved safely on device.
              </span>
            </span>
            {onFlushStopwatchOutbox && (
              <button
                type="button"
                data-testid="stopwatch-outbox-sync-now"
                onClick={() => void handleManualFlushOutbox()}
                disabled={!isOnline || isFlushingOutbox}
                className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#0B120E] text-ap-volt font-mono text-2xs font-bold disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowCounterClockwise className="w-3.5 h-3.5" weight="bold" />
                <span>{isFlushingOutbox ? 'Syncing…' : 'Sync Now'}</span>
              </button>
            )}
          </div>
        )}

        {sessionType === 'RACE' && (
          <TracksideMeetPassportPanel
            sessionTitle={sessionTitle}
            eventLabel={activeRacePreset.label}
            eventDistanceMeters={activeRacePreset.distanceMeters}
            finishers={runnerTelemetries
              .filter((t) => t.lapCount > 0 && t.netTotalSecs !== null)
              .map((t) => ({
                runnerId: t.runnerId,
                runnerName: t.runnerName,
                netTotalSecs: t.netTotalSecs ?? 0,
                lapSplitsSecs: t.lapSplitsSecs,
              }))}
          />
        )}

        {saveFeedbackMsg && (
          <div
            role="status"
            data-testid="stopwatch-save-feedback"
            className={`rounded-xl ${
              saveFeedbackTone === 'caution' ? 'ap-status-caution' : 'ap-status-prime'
            } px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold`}
          >
            <span>{saveFeedbackMsg}</span>
            <button
              type="button"
              onClick={onOpenActivitiesTab}
              className="mr-action-quiet rounded-full font-bold cursor-pointer"
            >
              {postSaveActionLabel}
            </button>
          </div>
        )}
      </section>
    </>
  );
};
