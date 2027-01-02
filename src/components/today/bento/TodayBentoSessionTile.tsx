import React from 'react';
import type { DistanceUnit } from '../../../types';
import {
  formatPacePerUnit,
  formatTrackSplitFromPacePerKm,
  TodayWorkoutBlockEditor,
  type EditableWorkoutBlock,
  type WorkoutBlockTypeId,
  WORKOUT_BLOCK_TYPES,
  parseSyntaxToEditableBlocks,
} from '../TodayWorkoutBlockEditor';
import type {
  OnTheLineAccountability,
  SmartWindowConcierge,
} from '../../../physiology/todayStickyLoopsEngine';

export interface TodayBentoSessionTileProps {
  baseTitle: string;
  baseSyntax: string;
  totalMins: number;
  activeSport: 'Running' | 'Cycling';
  distanceUnit: DistanceUnit;
  primaryWorkZone: WorkoutBlockTypeId;
  primaryWorkPaceKm: number;
  easyPaceKm: number;
  isHighImpact: boolean;
  isExportingFit: boolean;
  timeBudget: 'PLAN' | 30 | 45 | 60;
  blocks: EditableWorkoutBlock[];
  onChangeBlocks: (blocks: EditableWorkoutBlock[]) => void;
  thresholdPaceKm: number;
  athleteFtp?: number;
  conditionsMultiplier: number;
  zonePaceOverridesKm: Partial<Record<WorkoutBlockTypeId, number>>;
  onChangeZonePaceOverridesKm: (next: Partial<Record<WorkoutBlockTypeId, number>>) => void;
  zoneWattOverrides: Partial<Record<WorkoutBlockTypeId, number>>;
  onChangeZoneWattOverrides: (next: Partial<Record<WorkoutBlockTypeId, number>>) => void;
  isCustomizing: boolean;
  onSendToWatch: () => void;
  onSwitchSport: () => void;
  onOpenOptions: () => void;
  onResetTimeBudget: () => void;
  rxToast: string | null;
  onTheLine?: OnTheLineAccountability;
  smartWindow?: SmartWindowConcierge;
  committedToday?: boolean;
  onToggleCommittedToday?: () => void;
}

export const TodayBentoSessionTile: React.FC<TodayBentoSessionTileProps> = ({
  baseTitle,
  baseSyntax,
  totalMins,
  activeSport,
  distanceUnit,
  primaryWorkZone,
  primaryWorkPaceKm,
  easyPaceKm,
  isHighImpact,
  isExportingFit,
  timeBudget,
  blocks,
  onChangeBlocks,
  thresholdPaceKm,
  athleteFtp,
  conditionsMultiplier,
  zonePaceOverridesKm,
  onChangeZonePaceOverridesKm,
  zoneWattOverrides,
  onChangeZoneWattOverrides,
  isCustomizing,
  onSendToWatch,
  onSwitchSport,
  onOpenOptions,
  onResetTimeBudget,
  rxToast,
  onTheLine,
  smartWindow,
  committedToday = false,
  onToggleCommittedToday,
}) => {
  const primarySplitUnit = formatPacePerUnit(
    primaryWorkPaceKm * (distanceUnit === 'mi' ? 1.609344 : 1),
    distanceUnit
  );
  const easySplitUnit = formatPacePerUnit(
    easyPaceKm * (distanceUnit === 'mi' ? 1.609344 : 1),
    distanceUnit
  );

  // Tiny skyline bar heights derived from actual workout blocks
  const miniBars = blocks.slice(0, 12).map((b) => {
    const h =
      b.type === 'sprint' || b.type === 'z5'
        ? 92
        : b.type === 'z4'
          ? 76
          : b.type === 'z3'
            ? 58
            : b.type === 'z2'
              ? 40
              : 26;
    return { h, color: WORKOUT_BLOCK_TYPES[b.type]?.color || '#8A8477' };
  });

  return (
    <article
      data-testid="today-plan-card"
      data-tour-anchor="today-prescription"
      className="w-full rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3 space-y-2"
    >
      {/* Top Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#57544D] dark:text-[#A39E93]">
          Today&apos;s Session
        </div>
        <div className="flex items-center gap-1.5">
          {isHighImpact && (
            <button
              type="button"
              onClick={onSwitchSport}
              className="min-h-[28px] px-2.5 rounded-full bg-[#0284C7]/12 dark:bg-[#38BDF8]/15 text-[10.5px] font-semibold text-[#0369A1] dark:text-[#7DD3FC] whitespace-nowrap cursor-pointer"
            >
              Suggested: Bike ›
            </button>
          )}
          <button
            type="button"
            data-testid="today-more-options-btn"
            aria-label="Workout options and customization"
            onClick={onOpenOptions}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] font-bold text-base leading-none cursor-pointer shrink-0"
          >
            ⋯
          </button>
        </div>
      </div>

      {/* Compact Skyline Badge + Title + Splits */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-14 h-12 rounded-xl bg-[#EDE9DF] dark:bg-[#141715] border border-[#DDD8CC] dark:border-[#2A2F2D] px-1.5 pt-1.5 pb-1 flex flex-col justify-between shrink-0">
          <div className="h-5 flex items-end justify-center gap-[2px]" aria-hidden="true">
            {(miniBars.length > 0 ? miniBars : [{ h: 42, color: '#1E4D36' }]).map((bar, i) => (
              <span
                key={i}
                className="flex-1 max-w-[6px] rounded-t-[1.5px]"
                style={{ height: `${bar.h}%`, backgroundColor: bar.color }}
              />
            ))}
          </div>
          <span className="text-[9.5px] font-mono font-bold tabular-nums text-center text-[#121413] dark:text-[#F6F3EC] leading-none">
            ~{totalMins}m
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 className="font-display font-extrabold text-[15.5px] leading-tight tracking-[-0.015em] text-[#121413] dark:text-[#F6F3EC] line-clamp-2">
            {baseTitle}
          </h2>
          {activeSport === 'Running' ? (
            <div
              data-testid="today-target-splits"
              className="text-[11px] font-mono text-[#57544D] dark:text-[#A39E93] tabular-nums flex flex-wrap items-center gap-x-1.5"
            >
              <span>
                {WORKOUT_BLOCK_TYPES[primaryWorkZone].label.split(' ')[0]}{' '}
                <strong className="text-[#121413] dark:text-[#F6F3EC]">{primarySplitUnit}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                400m <strong className="text-[#121413] dark:text-[#F6F3EC]">{formatTrackSplitFromPacePerKm(primaryWorkPaceKm, 400)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Easy <strong className="text-[#121413] dark:text-[#F6F3EC]">{easySplitUnit}</strong>
              </span>
            </div>
          ) : (
            <div
              data-testid="today-target-splits"
              className="text-[11px] font-mono text-[#57544D] dark:text-[#A39E93] tabular-nums"
            >
              Easy cycling · low impact{timeBudget !== 'PLAN' ? ` · ${timeBudget}m fit` : ''}
            </div>
          )}
        </div>
      </div>

      {isHighImpact && (
        <div
          data-testid="today-mobile-impact-note"
          className="rounded-xl bg-[#B83A24]/[0.08] dark:bg-[#F07A65]/[0.12] px-3 py-1.5 text-[11.5px] text-[#8F2414] dark:text-[#F07A65]"
        >
          <strong>Heavy legs:</strong> swap to easy bike or send as planned.
        </div>
      )}

      {/* #10 Smart Window Concierge & #9 On the Line Today */}
      {(smartWindow || onTheLine) && (
        <div className="space-y-1.5 pt-0.5">
          {smartWindow && (
            <div
              data-testid="today-smart-window-line"
              className="flex items-center justify-between gap-2 text-[11px] text-[#57544D] dark:text-[#A39E93]"
            >
              <span className="truncate">
                <strong className="text-[#121413] dark:text-[#F6F3EC]">{smartWindow.headline}</strong>
              </span>
              <span className="font-mono text-[10px] shrink-0 whitespace-nowrap">
                {smartWindow.mode === 'RECOVERY_SWAP' ? 'Streak safe' : 'Optimal'}
              </span>
            </div>
          )}
          {onTheLine && (
            <div
              data-testid="today-on-the-line-strip"
              className="flex items-center justify-between gap-2 rounded-full bg-[#F6F3EC] dark:bg-[#141715] border border-[#E6E1D6] dark:border-[#262B28] pl-1.5 pr-1 py-1"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="flex -space-x-1.5 shrink-0" aria-hidden="true">
                  {onTheLine.memberInitials.slice(0, 3).map((ini) => (
                    <span
                      key={ini}
                      className="w-5.5 h-5.5 rounded-full bg-[#1E4D36] dark:bg-[#34D399] text-[#F6F3EC] dark:text-[#121413] text-[8px] font-bold inline-flex items-center justify-center ring-1 ring-[#F6F3EC] dark:ring-[#141715]"
                    >
                      {ini}
                    </span>
                  ))}
                </div>
                <span className="text-[10.5px] font-medium text-[#121413] dark:text-[#F6F3EC] truncate tabular-nums">
                  {onTheLine.completedCount + (committedToday ? 1 : 0)} of {onTheLine.totalCount} on the line
                </span>
              </div>
              {onToggleCommittedToday && (
                <button
                  type="button"
                  data-testid="today-im-in-btn"
                  aria-pressed={committedToday}
                  onClick={onToggleCommittedToday}
                  className={`min-h-[26px] px-2.5 rounded-full text-[10.5px] font-bold whitespace-nowrap cursor-pointer shrink-0 ${
                    committedToday
                      ? 'bg-[#1E4D36] text-[#F6F3EC] dark:bg-[#34D399] dark:text-[#121413]'
                      : 'bg-[#EDE9DF] dark:bg-[#262B28] text-[#121413] dark:text-[#F6F3EC]'
                  }`}
                >
                  {committedToday ? "✓ I'm In" : "I'm In"}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {isCustomizing && (
        <TodayWorkoutBlockEditor
          blocks={blocks}
          onChangeBlocks={onChangeBlocks}
          sport={activeSport}
          distanceUnit={distanceUnit}
          thresholdPaceSecsPerKm={thresholdPaceKm}
          ftp={athleteFtp ?? 250}
          conditionsMultiplier={conditionsMultiplier}
          zonePaceOverridesKm={zonePaceOverridesKm}
          onChangeZonePaceOverridesKm={onChangeZonePaceOverridesKm}
          zoneWattOverrides={zoneWattOverrides}
          onChangeZoneWattOverrides={onChangeZoneWattOverrides}
          isEditing
          compactMobileBroadsheet
          onReset={() => {
            onChangeBlocks(parseSyntaxToEditableBlocks(baseSyntax));
            onChangeZonePaceOverridesKm({});
            onChangeZoneWattOverrides({});
          }}
        />
      )}

      {/* Clean 2-Button Single-Line Action Row (>=44px touch targets) */}
      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <button
          type="button"
          data-testid="hero-quick-fit-export-btn"
          disabled={isExportingFit}
          onClick={onSendToWatch}
          className="ap-btn-primary !min-h-[44px] !text-[13px] font-bold whitespace-nowrap cursor-pointer"
        >
          {isExportingFit ? 'Building…' : 'Send to Watch'}
        </button>
        <button
          type="button"
          data-testid="hero-switch-sport-btn"
          onClick={onSwitchSport}
          className="min-h-[44px] px-4 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] text-[#121413] dark:text-[#F6F3EC] text-[13px] font-bold whitespace-nowrap cursor-pointer transition-colors"
        >
          {activeSport === 'Running' ? 'Switch to Bike' : 'Switch to Run'}
        </button>
      </div>

      {timeBudget !== 'PLAN' && (
        <div
          data-testid="today-adaptation-receipt"
          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-full bg-[#EDE9DF] dark:bg-[#222624] text-[11.5px] font-medium text-[#121413] dark:text-[#F6F3EC]"
        >
          <span className="truncate tabular-nums">
            Adapted to <strong>{timeBudget}m window</strong> ({totalMins}m)
          </span>
          <button
            type="button"
            data-testid="today-adaptation-reset-btn"
            onClick={onResetTimeBudget}
            className="min-h-[30px] rounded-full px-3 bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0 inline-flex items-center"
          >
            Reset
          </button>
        </div>
      )}

      {rxToast && (
        <div className="rounded-full ap-status-prime px-3 py-1.5 text-[11.5px] font-medium">
          {rxToast}
        </div>
      )}
    </article>
  );
};
