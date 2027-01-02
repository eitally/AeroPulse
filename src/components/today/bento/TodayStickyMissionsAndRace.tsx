import React, { useEffect, useState } from 'react';
import { Check, Copy } from '../../icons/PhosphorIcons';
import { MobileBottomSheet } from '../../MobileBottomSheet';
import { readPinnedQuestBadgeIds } from '../../../utils/badgeShowcaseStorage';
import type {
  OneRunAwayBadgeData,
  RaceMissionControlData,
  RipePrRadarData,
  StreetConquestNudge,
  WeekCorridorLoopData,
} from '../../../physiology/todayStickyLoopsEngine';

const BADGE_BAR_CLASS: Record<OneRunAwayBadgeData['accentTone'], string> = {
  pine: 'bg-[#1E4D36] dark:bg-[#34D399]',
  clay: 'bg-[#B83A24] dark:bg-[#F07A65]',
  amber: 'bg-[#D97706] dark:bg-[#FBBF24]',
  sky: 'bg-[#0284C7] dark:bg-[#38BDF8]',
};

/* -------------------------------------------------------------------------- */
/* #3 Ripe PR Radar + #4 Street Conquest + #5 One Run Away Craft Badge        */
/* -------------------------------------------------------------------------- */
export const TodayDailyMissionsTile: React.FC<{
  ripePrRadar: RipePrRadarData | null;
  streetConquest: StreetConquestNudge;
  oneRunAwayBadge: OneRunAwayBadgeData;
  onPlanTuneUp?: (title: string, syntax: string) => void;
  onOpenExplorer?: () => void;
  onOpenBadges?: () => void;
}> = ({
  ripePrRadar,
  streetConquest,
  oneRunAwayBadge,
  onPlanTuneUp,
  onOpenExplorer,
  onOpenBadges,
}) => {
  const [pinnedQuestCount, setPinnedQuestCount] = useState(0);
  useEffect(() => {
    setPinnedQuestCount(readPinnedQuestBadgeIds().length);
  }, []);

  return (
  <article
    data-testid="today-daily-missions-tile"
    className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5 space-y-2.5 min-w-0"
  >
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-sans text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
        Daily Missions
      </h3>
      <span className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
        Next unlocks
      </span>
    </div>

    {/* #3 Ripe PR Radar */}
    {ripePrRadar && ripePrRadar.isRipe && (
      <div
        data-testid="today-ripe-pr-radar"
        className="rounded-xl bg-[#121413] dark:bg-[#232825] text-[#F6F3EC] px-3 py-2 flex items-center justify-between gap-2"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.07em]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D8FF2A] shrink-0" aria-hidden="true" />
            <span className="text-[#D8FF2A]">PR Ripe</span>
            <span className="opacity-70">· {ripePrRadar.peakWindowLabel}</span>
          </div>
          <div className="text-[11.5px] font-mono tabular-nums truncate">
            {ripePrRadar.headline}
          </div>
        </div>
        {onPlanTuneUp && (
          <button
            type="button"
            onClick={() => onPlanTuneUp(ripePrRadar.tuneUpTitle, ripePrRadar.tuneUpSyntax)}
            className="min-h-[28px] px-2.5 rounded-full bg-[#D8FF2A] text-[#121413] text-[10.5px] font-bold whitespace-nowrap cursor-pointer shrink-0"
          >
            Tune-Up
          </button>
        )}
      </div>
    )}

    {/* #4 Street Conquest */}
    <div className="flex items-center justify-between gap-2.5 pt-0.5">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-baseline justify-between gap-2 text-[11.5px]">
          <span className="font-semibold text-[#121413] dark:text-[#F6F3EC] truncate">
            {streetConquest.areaName}
          </span>
          <span className="font-mono text-[10.5px] tabular-nums text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            {streetConquest.hasGpsData ? `${streetConquest.coveragePct}%` : '—'}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#1E4D36] dark:bg-[#34D399]"
            style={{ width: `${Math.max(streetConquest.hasGpsData ? 8 : 0, streetConquest.coveragePct)}%` }}
          />
        </div>
        <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93] tabular-nums truncate">
          {streetConquest.remainingLabel} · {streetConquest.totalNewThisMonthLabel}
        </div>
      </div>
      {onOpenExplorer && (
        <button
          type="button"
          onClick={onOpenExplorer}
          className="min-h-[28px] px-2.5 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] text-[10.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap cursor-pointer shrink-0"
        >
          Explore ›
        </button>
      )}
    </div>

    {/* #5 One Run Away Craft Badge */}
    <div className="pt-2 border-t border-[#E6E1D6] dark:border-[#262B28] flex items-center justify-between gap-2.5">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-baseline justify-between gap-2 text-[11.5px]">
          <span className="font-semibold text-[#121413] dark:text-[#F6F3EC] truncate">
            {oneRunAwayBadge.name}
          </span>
          <span className="font-mono text-[10.5px] tabular-nums text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            {oneRunAwayBadge.remainingLabel}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] overflow-hidden">
          <div
            className={`h-full rounded-full ${BADGE_BAR_CLASS[oneRunAwayBadge.accentTone]}`}
            style={{ width: `${Math.max(10, oneRunAwayBadge.progressPct)}%` }}
          />
        </div>
        <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93] truncate">
          {pinnedQuestCount > 0
            ? `${pinnedQuestCount} active quest${pinnedQuestCount === 1 ? '' : 's'} pinned · ${oneRunAwayBadge.nudgeLine}`
            : oneRunAwayBadge.nudgeLine}
        </div>
      </div>
      {onOpenBadges && (
        <button
          type="button"
          onClick={onOpenBadges}
          className="min-h-[28px] px-2.5 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] text-[10.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap cursor-pointer shrink-0"
        >
          Badges ›
        </button>
      )}
    </div>
  </article>
  );
};

/* -------------------------------------------------------------------------- */
/* #8 Race-Week Mission Control Strip (<= 21 days to gun) + Split Band Sheet  */
/* -------------------------------------------------------------------------- */
export const TodayRaceMissionControlTile: React.FC<{
  data: RaceMissionControlData | null;
}> = ({ data }) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!data) return null;

  const copySplits = () => {
    const lines = [
      `${data.title} (${data.distanceLabel}) · Target ${data.goalTimeLabel}`,
      ...data.splitBand.map((r) => `${r.marker}: ${r.cumulative} (${r.split})`),
    ];
    try {
      void navigator.clipboard?.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  return (
    <>
      <article
        data-testid="today-race-mission-control"
        className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] px-3.5 py-2.5 flex items-center justify-between gap-2"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.07em] text-[#B83A24] dark:text-[#F07A65]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#B83A24] dark:bg-[#F07A65]" aria-hidden="true" />
            <span>Race Week · {data.days === 0 ? 'Race Day' : `${data.days}d to gun`}</span>
          </div>
          <div className="text-[11.5px] font-mono tabular-nums text-[#121413] dark:text-[#F6F3EC] flex flex-wrap items-center gap-x-2">
            <span>
              TSB <strong>{data.projectedTsb >= 0 ? `+${data.projectedTsb}` : data.projectedTsb}</strong> {data.projectedFormLabel}
            </span>
            <span className="opacity-45">·</span>
            <span>Taper {data.taperCompliancePct}%</span>
            <span className="opacity-45">·</span>
            <span className="text-[#57544D] dark:text-[#A39E93]">{data.weatherPaceNote}</span>
          </div>
        </div>
        <button
          type="button"
          data-testid="race-open-split-band-btn"
          onClick={() => setSheetOpen(true)}
          className="min-h-[30px] px-3 rounded-full bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-[10.5px] font-bold whitespace-nowrap cursor-pointer shrink-0"
        >
          Split Band ›
        </button>
      </article>

      <MobileBottomSheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        testId="race-split-band-sheet"
        title={`${data.title} · Split Band`}
        subtitle={`${data.distanceLabel} · Target ${data.goalTimeLabel} · ${data.days}d to gun`}
      >
        <div className="space-y-3">
          <div className="rounded-xl bg-[#EDE9DF]/70 dark:bg-[#1E2220] divide-y divide-[#DDD8CC] dark:divide-[#2A2F2D]">
            <div className="px-3 py-2 grid grid-cols-3 text-[10px] font-bold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
              <span>Checkpoint</span>
              <span className="text-center">Split</span>
              <span className="text-right">Elapsed</span>
            </div>
            {data.splitBand.map((row) => (
              <div
                key={row.marker}
                className="px-3 py-2.5 grid grid-cols-3 text-[12.5px] font-mono tabular-nums text-[#121413] dark:text-[#F6F3EC]"
              >
                <span className="font-semibold">{row.marker}</span>
                <span className="text-center text-[#57544D] dark:text-[#A39E93]">{row.split}</span>
                <span className="text-right font-bold">{row.cumulative}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={copySplits}
            className="w-full min-h-[44px] rounded-full bg-[#B83A24] text-white text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied Split Band' : 'Copy Split Band'}</span>
          </button>
        </div>
      </MobileBottomSheet>
    </>
  );
};

/* -------------------------------------------------------------------------- */
/* #7 Close the Corridor — Week in Review Shareable Bento Card                */
/* -------------------------------------------------------------------------- */
export const TodayWeekReviewModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  loop: WeekCorridorLoopData;
  distanceLabel: string;
  timeLabel: string;
  loadTss: number;
  streakWeeks: number;
}> = ({ isOpen, onClose, loop, distanceLabel, timeLabel, loadTss, streakWeeks }) => {
  const [copied, setCopied] = useState(false);

  const copyCaption = () => {
    const text = `Week closed on @meetready.app · ${distanceLabel} · ${timeLabel} · ${loadTss} TSS · ${loop.shareHeadline} (${streakWeeks}w streak)`;
    try {
      void navigator.clipboard?.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  return (
    <MobileBottomSheet
      isOpen={isOpen}
      onClose={onClose}
      testId="today-week-review-modal"
      title="Week in Review"
      subtitle={loop.shareHeadline}
    >
      <div className="space-y-4">
        <div className="rounded-2xl bg-[#121413] text-[#F6F3EC] p-4 space-y-3 border border-[#2A2F2D]">
          <div className="flex items-center justify-between text-[10.5px] font-mono uppercase tracking-[0.08em]">
            <span className="text-[#D8FF2A] font-bold">MeetReady · Weekly Card</span>
            <span className="text-[#A39E93]">{streakWeeks}w streak</span>
          </div>

          <div className="grid grid-cols-3 gap-2 tabular-nums">
            <div>
              <div className="text-[10px] text-[#A39E93]">Distance</div>
              <div className="font-display text-[19px] font-extrabold">{distanceLabel}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#A39E93]">Time</div>
              <div className="font-display text-[19px] font-extrabold">{timeLabel}</div>
            </div>
            <div>
              <div className="text-[10px] text-[#A39E93]">Load</div>
              <div className="font-display text-[19px] font-extrabold">{loadTss}</div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#2A2F2D]">
            {[
              { label: 'Effort', val: loop.effortLabel, ok: loop.effortClosed },
              { label: 'Goal', val: loop.goalLabel, ok: loop.goalClosed },
              { label: 'Rhythm', val: loop.rhythmLabel, ok: loop.rhythmClosed },
            ].map((r) => (
              <div key={r.label} className="space-y-0.5">
                <div className="flex items-center gap-1 text-[10px] font-semibold">
                  <span
                    className={`w-2 h-2 rounded-full ${r.ok ? 'bg-[#34D399]' : 'bg-[#57544D]'}`}
                    aria-hidden="true"
                  />
                  <span>{r.label}</span>
                </div>
                <div className="text-[11px] font-mono text-[#D4CFC4]">{r.val}</div>
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={copyCaption}
          className="w-full min-h-[44px] rounded-full bg-[#B83A24] text-white text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copied ? 'Copied @meetready.app Caption' : 'Copy Share Caption (@meetready.app)'}</span>
        </button>
      </div>
    </MobileBottomSheet>
  );
};
