import React, { useState } from 'react';
import { computeLegFreshnessPct } from '../ReadinessDualArcDial';
import { DomusReadinessDial } from '../DomusReadinessDial';
import { MobileBottomSheet } from '../../MobileBottomSheet';
import { formatDistance } from '../../../utils/formatters';
import { formatPacePerUnit, type EditableWorkoutBlock, type WorkoutBlockTypeId } from '../TodayWorkoutBlockEditor';
import { TodayBentoThisWeekTile } from './TodayBentoThisWeekTile';
import { TodayBentoFitnessTile } from './TodayBentoFitnessTile';
import { TodayBentoSessionTile } from './TodayBentoSessionTile';
import {
  TodayBentoBestEffortsShoeTile,
  TodayBentoConsistencyTile,
  TodayBentoRaceOutlookTile,
  TodayBentoTrainingLogTile,
  TodayBentoWeeklyEffortTile,
  TodayBentoZonesTile,
} from './TodayBentoMicroTiles';
import {
  TodayPodPulseStrip,
  TodaySessionScorecardTile,
} from './TodayStickyPulseAndScorecard';
import {
  TodayDailyMissionsTile,
  TodayRaceMissionControlTile,
  TodayWeekReviewModal,
} from './TodayStickyMissionsAndRace';
import type {
  BentoSportFilter,
  TodayBentoSnapshot,
} from '../../../physiology/todayBentoEngine';
import type { TodayStickyLoopsSnapshot } from '../../../physiology/todayStickyLoopsEngine';
import type {
  DistanceUnit,
  OrthopedicLoadSummary,
  PlannedWorkoutEvent,
  StudentAthleteGuardrailResult,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../../types';
import type { TrainingProductivitySummary } from '../../../physiology/trainingProductivityEngine';

export interface TodayMobileBentoViewProps {
  todayIso: string;
  nextRaceCountdown: { title: string; dateIso: string; days: number } | null;
  topCheckInControl: React.ReactNode;
  bentoSnapshot: TodayBentoSnapshot;
  sportFilter: BentoSportFilter;
  onChangeSportFilter: (sport: BentoSportFilter) => void;
  productivity: TrainingProductivitySummary;
  orthopedicSummary: OrthopedicLoadSummary | null;
  studentGuardrail: StudentAthleteGuardrailResult | null;
  wellnessDays: UnifiedWellnessDay[];
  activities: UnifiedActivity[];
  plannedEvents: PlannedWorkoutEvent[];
  latestActivity: UnifiedActivity | null;
  distanceUnit: DistanceUnit;
  plainLanguageMode?: boolean;
  butlerLine?: string | null;
  // Session props
  baseTitle: string;
  baseSyntax: string;
  totalMins: number;
  activeSport: 'Running' | 'Cycling';
  primaryWorkZone: WorkoutBlockTypeId;
  primaryWorkPaceKm: number;
  easyPaceKm: number;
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
  // Navigation callbacks
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onSelectActivityById?: (id: string) => void;
  onOpenDataSources?: () => void;
  onOpenProfile?: () => void;
  onOpenProgress?: () => void;
  onOpenCalendar?: () => void;
  stickySnapshot?: TodayStickyLoopsSnapshot | null;
  liveReadinessDelta?: number;
  committedToday?: boolean;
  onToggleCommittedToday?: () => void;
  liveReactions?: Record<string, string>;
  onPersistReaction?: (memberId: string, reaction: string) => void;
  onLoadPodWorkout?: (title: string, syntax: string) => void;
  onOpenExplorer?: () => void;
  onOpenBadges?: () => void;
  onOpenPods?: () => void;
  onOpenDebrief?: () => void;
}

export const TodayMobileBentoView: React.FC<TodayMobileBentoViewProps> = ({
  todayIso,
  nextRaceCountdown,
  topCheckInControl,
  bentoSnapshot,
  sportFilter,
  onChangeSportFilter,
  productivity,
  orthopedicSummary,
  studentGuardrail,
  wellnessDays,
  activities,
  plannedEvents,
  latestActivity,
  distanceUnit,
  plainLanguageMode = true,
  butlerLine = null,
  baseTitle,
  baseSyntax,
  totalMins,
  activeSport,
  primaryWorkZone,
  primaryWorkPaceKm,
  easyPaceKm,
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
  onSelectActivity,
  onSelectActivityById,
  onOpenDataSources,
  onOpenProfile,
  onOpenProgress,
  onOpenCalendar,
  stickySnapshot = null,
  liveReadinessDelta = 0,
  committedToday = false,
  onToggleCommittedToday,
  liveReactions,
  onPersistReaction,
  onLoadPodWorkout,
  onOpenExplorer,
  onOpenBadges,
  onOpenPods,
  onOpenDebrief,
}) => {
  const [readinessSheetOpen, setReadinessSheetOpen] = useState(false);
  const [weekCardOpen, setWeekCardOpen] = useState(false);

  const isCalibrating = productivity.verdict === 'CALIBRATING' || productivity.readinessScore === 0;
  const effectiveReadiness = isCalibrating
    ? 0
    : Math.max(1, Math.min(100, Math.round(productivity.readinessScore + liveReadinessDelta)));
  const isBoneStressStop = studentGuardrail?.status === 'BONE_STRESS_STOP';
  const impactAcwr = orthopedicSummary?.impactAcwr ?? 0;
  const legFreshnessPct = computeLegFreshnessPct(impactAcwr);
  const isHighImpact =
    orthopedicSummary?.riskTier === 'HIGH_IMPACT_GUARDRAIL' || isBoneStressStop;

  const hasWearableBiometrics =
    productivity.hrvLatestMs > 0 ||
    productivity.sleepScoreLatest > 0 ||
    productivity.sleepHoursLatest > 0 ||
    productivity.rhrLatestBpm > 0;

  const todayKicker = new Date()
    .toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    })
    .toUpperCase();

  const latestWellness = wellnessDays[wellnessDays.length - 1] || null;
  const latestCtl = latestWellness?.ctl ?? productivity.ctl;
  const latestAtl = latestWellness?.atl ?? productivity.ctl;

  const shortVerdict = isCalibrating
    ? 'Learning baseline — keep light.'
    : isHighImpact
      ? 'Strong engine, heavy legs.'
      : butlerLine || 'Rested & aligned.';

  const latestDateIso = (latestActivity?.startDateLocal || '').slice(0, 10);
  const latestWhen = !latestDateIso ? '' : latestDateIso === todayIso ? 'TODAY' : 'YESTERDAY';

  return (
    <div className="px-3 pt-2 pb-24 space-y-2.5 bg-transparent">
      {/* Slim Masthead + Compact Top Check-In Pill */}
      <div className="px-0.5 flex items-center justify-between gap-2 text-[11px] font-medium tracking-[0.05em] text-[#57544D] dark:text-[#A39E93]">
        <span className="truncate font-mono">
          {todayKicker}
          {nextRaceCountdown
            ? ` · ${nextRaceCountdown.title.split(/\s+/).slice(0, 2).join(' ')} ${nextRaceCountdown.days}D`
            : ''}
        </span>
        {topCheckInControl}
      </div>

      {/* #2 Pod Pulse Quiet Crew Strip */}
      {stickySnapshot && stickySnapshot.podPulse.length > 0 && (
        <TodayPodPulseStrip
          members={stickySnapshot.podPulse}
          initialReactions={liveReactions}
          onPersistReaction={onPersistReaction}
          onLoadPodWorkout={onLoadPodWorkout}
          onOpenPods={onOpenPods}
        />
      )}

      {/* #1 Dismissible Post-Run Session Scorecard */}
      {stickySnapshot?.sessionScorecard && (
        <TodaySessionScorecardTile
          scorecard={stickySnapshot.sessionScorecard}
          onOpenActivityById={onSelectActivityById}
          onOpenDebrief={onOpenDebrief}
        />
      )}

      {/* Tile 1: Full-Width Hero — This Week + Past 12 Weeks */}
      <TodayBentoThisWeekTile
        thisWeek={bentoSnapshot.thisWeek}
        distanceUnit={distanceUnit}
        sportFilter={sportFilter}
        availableSports={bentoSnapshot.availableSports}
        onChangeSportFilter={onChangeSportFilter}
        showSportSelector
        onOpenProgress={onOpenProgress}
      />

      {/* Tile 2: 2-up 50/50 — Readiness + Training Log */}
      <div className="grid grid-cols-2 gap-2.5">
        <article
          data-testid="today-readiness-panel"
          className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3 flex flex-col justify-between gap-1.5 min-w-0"
        >
          <div className="flex items-center justify-between gap-1">
            <h3 className="font-sans text-[13px] font-semibold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC] truncate">
              Readiness
            </h3>
            <button
              type="button"
              onClick={() => setReadinessSheetOpen(true)}
              aria-label="Open readiness details"
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer text-sm leading-none shrink-0"
            >
              ›
            </button>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <DomusReadinessDial
              compact
              readinessScore={effectiveReadiness}
              legFreshnessPct={legFreshnessPct}
              impactAcwr={impactAcwr > 0 ? impactAcwr : null}
              isCalibrating={isCalibrating}
              isHighImpact={isHighImpact}
              hrvLatestMs={productivity.hrvLatestMs}
              hrv7dAvgMs={productivity.hrv7dAvgMs}
              sleepHours={productivity.sleepHoursLatest}
              sleepScore={productivity.sleepScoreLatest}
              rhrLatestBpm={productivity.rhrLatestBpm}
              sizePx={46}
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div
                data-testid="morning-readiness-state-badge"
                className={`text-[10.5px] font-bold tracking-[0.02em] leading-tight ${
                  isCalibrating
                    ? 'text-[#57544D] dark:text-[#A39E93]'
                    : isHighImpact
                      ? 'text-[#9E2E1A] dark:text-[#F07A65]'
                      : 'text-[#1E4D36] dark:text-[#86EFAC]'
                }`}
              >
                {isCalibrating
                  ? 'CALIBRATING'
                  : isHighImpact
                    ? 'HIGH IMPACT'
                    : 'READY'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#57544D] dark:text-[#A39E93] leading-tight">
                {legFreshnessPct !== null ? `Legs ${legFreshnessPct}%` : `Score ${productivity.readinessScore}`}
                {hasWearableBiometrics && productivity.hrvLatestMs > 0
                  ? ` · ${productivity.hrvLatestMs}ms`
                  : ''}
              </div>
            </div>
          </div>

          <p
            data-testid="readiness-guardrail-reconciliation"
            className="text-[10.5px] leading-snug text-[#57544D] dark:text-[#A39E93] line-clamp-2"
          >
            {shortVerdict}
          </p>

          {!hasWearableBiometrics && (
            <div
              data-testid="strava-only-readiness-summary"
              className="flex items-center justify-between gap-1 pt-0.5"
            >
              {(onOpenDataSources || onOpenProfile) && (
                <button
                  type="button"
                  data-testid="circadian-link-wearable-btn"
                  onClick={onOpenDataSources || onOpenProfile}
                  className="rounded-full px-2 py-0.5 bg-[#B83A24]/10 text-[10px] font-semibold text-[#9E2E1A] dark:text-[#F07A65] cursor-pointer whitespace-nowrap"
                >
                  + Sleep &amp; HR
                </button>
              )}
            </div>
          )}
        </article>

        <TodayBentoTrainingLogTile
          trainingLog={bentoSnapshot.trainingLog}
          compact
          onSelectActivityById={onSelectActivityById}
          onOpenCalendar={onOpenCalendar}
        />
      </div>

      {/* Tile 3: Full-Width Compact Actionable Today's Session */}
      <TodayBentoSessionTile
        baseTitle={baseTitle}
        baseSyntax={baseSyntax}
        totalMins={totalMins}
        activeSport={activeSport}
        distanceUnit={distanceUnit}
        primaryWorkZone={primaryWorkZone}
        primaryWorkPaceKm={primaryWorkPaceKm}
        easyPaceKm={easyPaceKm}
        isHighImpact={isHighImpact}
        isExportingFit={isExportingFit}
        timeBudget={timeBudget}
        blocks={blocks}
        onChangeBlocks={onChangeBlocks}
        thresholdPaceKm={thresholdPaceKm}
        athleteFtp={athleteFtp}
        conditionsMultiplier={conditionsMultiplier}
        zonePaceOverridesKm={zonePaceOverridesKm}
        onChangeZonePaceOverridesKm={onChangeZonePaceOverridesKm}
        zoneWattOverrides={zoneWattOverrides}
        onChangeZoneWattOverrides={onChangeZoneWattOverrides}
        isCustomizing={isCustomizing}
        onSendToWatch={onSendToWatch}
        onSwitchSport={onSwitchSport}
        onOpenOptions={onOpenOptions}
        onResetTimeBudget={onResetTimeBudget}
        rxToast={rxToast}
        onTheLine={stickySnapshot?.onTheLine}
        smartWindow={stickySnapshot?.smartWindow}
        committedToday={committedToday}
        onToggleCommittedToday={onToggleCommittedToday}
      />

      {/* #8 Race-Week Mission Control Strip (<= 21 days) */}
      {stickySnapshot?.raceMissionControl && (
        <TodayRaceMissionControlTile data={stickySnapshot.raceMissionControl} />
      )}

      {/* Tile 4: Luminous Fitness & Freshness Glance Card (Tap -> Full Intervals.icu Sheet) */}
      <TodayBentoFitnessTile
        wellnessDays={wellnessDays}
        activities={activities}
        plannedEvents={plannedEvents}
        nextRaceCountdown={nextRaceCountdown}
        ctl={latestCtl}
        atl={latestAtl}
        ctlRamp7d={productivity.ctlRamp7d}
        plainLanguageMode={plainLanguageMode}
      />

      {/* Tile 5: Weekly Effort Corridor + #7 Week Card Trigger */}
      <TodayBentoWeeklyEffortTile
        weeklyEffort={bentoSnapshot.weeklyEffort}
        weekCorridorLoop={stickySnapshot?.weekCorridorLoop}
        onOpenWeekCard={() => setWeekCardOpen(true)}
        onOpenProgress={onOpenProgress}
      />

      {/* #3 Ripe PR Radar + #4 Street Conquest + #5 One Run Away Craft Badge */}
      {stickySnapshot && (
        <TodayDailyMissionsTile
          ripePrRadar={stickySnapshot.ripePrRadar}
          streetConquest={stickySnapshot.streetConquest}
          oneRunAwayBadge={stickySnapshot.oneRunAwayBadge}
          onPlanTuneUp={onLoadPodWorkout}
          onOpenExplorer={onOpenExplorer}
          onOpenBadges={onOpenBadges}
        />
      )}

      {/* Tile 6: 2-up 50/50 — Race Outlook + Consistency */}
      <div className="grid grid-cols-2 gap-2.5">
        <TodayBentoRaceOutlookTile
          raceOutlook={bentoSnapshot.raceOutlook}
          compact
          onOpenProgress={onOpenProgress}
        />
        <TodayBentoConsistencyTile
          consistency={bentoSnapshot.consistency}
          onOpenProgress={onOpenProgress}
        />
      </div>

      {/* Tile 7: Training Zones 5-Bar Stack */}
      <article className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5">
        <TodayBentoZonesTile
          trainingZones={bentoSnapshot.trainingZones}
          onOpenProgress={onOpenProgress}
        />
      </article>

      {/* Tile 8: Best Efforts & Shoe Health */}
      <TodayBentoBestEffortsShoeTile
        bestEfforts={bentoSnapshot.bestEfforts}
        primaryShoe={bentoSnapshot.primaryShoe}
        onSelectActivityById={onSelectActivityById}
        onOpenProgress={onOpenProgress}
      />

      {/* Compact Latest Run Row (preserves today-recent-sessions-ledger contract) */}
      {latestActivity && (
        <article
          data-testid="today-recent-sessions-ledger"
          className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5 space-y-2"
        >
          <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#57544D] dark:text-[#A39E93]">
            Latest Run{latestWhen ? ` · ${latestWhen}` : ''}
          </div>
          <div className="flex items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] truncate">
                {latestActivity.name}
              </div>
              <div className="text-[11.5px] font-mono text-[#57544D] dark:text-[#A39E93] tabular-nums mt-0.5 flex flex-wrap gap-x-1.5">
                <span>{formatDistance(latestActivity.distanceMeters || 0, distanceUnit, 2)}</span>
                {latestActivity.avgPaceSecsPerKm && (
                  <span>
                    ·{' '}
                    {formatPacePerUnit(
                      distanceUnit === 'mi'
                        ? latestActivity.avgPaceSecsPerKm * 1.609344
                        : latestActivity.avgPaceSecsPerKm,
                      distanceUnit
                    )}
                  </span>
                )}
                {latestActivity.avgHr && <span>· {Math.round(latestActivity.avgHr)} bpm</span>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectActivity?.(latestActivity)}
              className="min-h-[44px] px-4 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] text-[12px] font-semibold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap cursor-pointer shrink-0 inline-flex items-center"
            >
              Open →
            </button>
          </div>
        </article>
      )}

      {/* Readiness Detail Bottom Sheet */}
      <MobileBottomSheet
        isOpen={readinessSheetOpen}
        onClose={() => setReadinessSheetOpen(false)}
        testId="today-readiness-detail-sheet"
        title="Morning Readiness"
        subtitle={
          isHighImpact
            ? `High impact (${impactAcwr.toFixed(2)}×) · Protect lower legs`
            : 'Recovery & training load aligned'
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <DomusReadinessDial
              compact
              readinessScore={productivity.readinessScore}
              legFreshnessPct={legFreshnessPct}
              impactAcwr={impactAcwr > 0 ? impactAcwr : null}
              isCalibrating={isCalibrating}
              isHighImpact={isHighImpact}
              hrvLatestMs={productivity.hrvLatestMs}
              hrv7dAvgMs={productivity.hrv7dAvgMs}
              sleepHours={productivity.sleepHoursLatest}
              sleepScore={productivity.sleepScoreLatest}
              rhrLatestBpm={productivity.rhrLatestBpm}
              sizePx={72}
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[13px] font-bold text-[#121413] dark:text-[#F6F3EC]">
                {isHighImpact ? 'Strong engine, heavy legs' : 'Ready to train'}
              </div>
              <p className="text-[12px] leading-snug text-[#524E46] dark:text-[#C8C2B6]">
                {productivity.headlineWhy || shortVerdict}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 tabular-nums">
            <div className="rounded-xl bg-[#EDE9DF]/70 dark:bg-[#1E2220] p-2.5">
              <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93]">HRV</div>
              <div className="font-mono text-[15px] font-bold text-[#121413] dark:text-[#F6F3EC]">
                {productivity.hrvLatestMs > 0 ? `${productivity.hrvLatestMs} ms` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-[#EDE9DF]/70 dark:bg-[#1E2220] p-2.5">
              <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93]">RHR</div>
              <div className="font-mono text-[15px] font-bold text-[#121413] dark:text-[#F6F3EC]">
                {productivity.rhrLatestBpm > 0 ? `${productivity.rhrLatestBpm} bpm` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-[#EDE9DF]/70 dark:bg-[#1E2220] p-2.5">
              <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93]">Sleep</div>
              <div className="font-mono text-[15px] font-bold text-[#121413] dark:text-[#F6F3EC]">
                {productivity.sleepHoursLatest > 0 ? `${productivity.sleepHoursLatest.toFixed(1)}h` : '—'}
              </div>
            </div>
          </div>
        </div>
      </MobileBottomSheet>

      {stickySnapshot && (
        <TodayWeekReviewModal
          isOpen={weekCardOpen}
          onClose={() => setWeekCardOpen(false)}
          loop={stickySnapshot.weekCorridorLoop}
          distanceLabel={bentoSnapshot.thisWeek.distanceLabel}
          timeLabel={bentoSnapshot.thisWeek.timeLabel}
          loadTss={bentoSnapshot.thisWeek.loadTss}
          streakWeeks={bentoSnapshot.consistency.streakWeeks}
        />
      )}
    </div>
  );
};
