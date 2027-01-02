import React, { useMemo, useState } from 'react';
import type {
  AthleteProfile,
  UnifiedActivity,
  UnifiedWellnessDay,
} from '../../types';
import {
  computeTrackProgressionLevels,
  runBayesianTrackCalibrator,
  type TrackProgressionAxisId,
} from '../../physiology/trackProgressionAndKalmanEngine';
import { formatPace } from '../../utils/formatters';
import { ChartInfoTooltip } from '../ChartInfoTooltip';
import {
  CaretDown,
  CaretUp,
  CheckCircle2,
  Gauge,
  Pulse,
  ShieldCheck,
  Warning,
} from '../icons/PhosphorIcons';

export interface TrackProgressionAndCalibrationPanelProps {
  activities: UnifiedActivity[];
  wellnessDays: UnifiedWellnessDay[];
  athleteProfile?: AthleteProfile;
  distanceUnit: 'mi' | 'km';
  onApplyPosteriorCalibration?: (updatedThresholdPaceSecsPerKm: number, vdotAer: number) => void;
}

const AXIS_BAR_CLASSES: Record<TrackProgressionAxisId, string> = {
  SUB_THRESHOLD_CV: 'bg-teal-600 dark:bg-teal-400',
  VO2MAX_AEROBIC_POWER: 'bg-orange-600 dark:bg-orange-400',
  RACE_PACE_STAMINA: 'bg-amber-600 dark:bg-amber-400',
  GLYCOLYTIC_SPEED_ENDURANCE: 'bg-rose-600 dark:bg-rose-400',
  MAX_VELOCITY_NEUROMUSCULAR: 'bg-indigo-600 dark:bg-indigo-400',
};

const AXIS_SHORT_LABELS: Record<TrackProgressionAxisId, { label: string; tip: string }> = {
  SUB_THRESHOLD_CV: {
    label: 'Threshold & CV',
    tip: 'Sustained sub-threshold and critical velocity aerobic capacity (tempo / cruise reps).',
  },
  VO2MAX_AEROBIC_POWER: {
    label: 'VO2max Power',
    tip: 'High aerobic power from 3–5 minute hard intervals (e.g., 1000m–1600m repeats).',
  },
  RACE_PACE_STAMINA: {
    label: 'Race Stamina',
    tip: 'Specific event-pace endurance bridging aerobic threshold and speed.',
  },
  GLYCOLYTIC_SPEED_ENDURANCE: {
    label: 'Speed Endurance',
    tip: 'Lactate tolerance and anaerobic D′ reserve from fast 200m–600m repeats.',
  },
  MAX_VELOCITY_NEUROMUSCULAR: {
    label: 'Top-End Speed',
    tip: 'Neuromuscular turnover, sprint mechanics, and stride elasticity (strides / flys).',
  },
};

export const TrackProgressionAndCalibrationPanel: React.FC<
  TrackProgressionAndCalibrationPanelProps
> = ({
  activities,
  wellnessDays,
  athleteProfile,
  distanceUnit,
  onApplyPosteriorCalibration,
}) => {
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [confirmedQuarantineIds, setConfirmedQuarantineIds] = useState<string[]>([]);
  const [appliedBannerMsg, setAppliedBannerMsg] = useState<string | null>(null);

  const priorPaceSecsKm = athleteProfile?.thresholdPaceSecsPerKm || 228;

  const progression = useMemo(
    () =>
      computeTrackProgressionLevels({
        activities,
        wellnessDays,
        athleteProfile,
      }),
    [activities, wellnessDays, athleteProfile]
  );

  const bayesian = useMemo(
    () =>
      runBayesianTrackCalibrator({
        activities,
        wellnessDays,
        priorThresholdPaceSecsPerKm: priorPaceSecsKm,
        confirmedQuarantineIds,
      }),
    [activities, wellnessDays, priorPaceSecsKm, confirmedQuarantineIds]
  );

  const toggleQuarantineConfirm = (activityId: string) => {
    setConfirmedQuarantineIds((prev) =>
      prev.includes(activityId)
        ? prev.filter((id) => id !== activityId)
        : [...prev, activityId]
    );
  };

  return (
    <section
      data-testid="track-5axis-progression-panel"
      className="mr-open-surface mr-mobile-flat-card rounded-xl border border-[#DDD8CC] dark:border-[#2A2F2D] bg-[#FDFCF9] dark:bg-[#171A18] p-3.5 sm:p-5 h-full space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--mr-wb-hairline)] pb-3.5">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h2 className="text-base font-bold text-ap-ink dark:text-ap-chalk flex items-center gap-1.5">
            <Gauge className="w-4 h-4 ap-text-brand shrink-0" weight="duotone" />
            <span className="md:hidden">Track readiness</span>
            <span className="hidden md:inline">5-Axis Track Progression &amp; Pace Calibration</span>
          </h2>
          <ChartInfoTooltip
            title="5-Axis Track Progression (1.0 – 10.0 Scale)"
            subtitle="Energy-System Readiness · 14d Decay Onset"
            whatItMeasures="Scores your recent training stimulus across 5 running energy systems from 1.0 (base) to 10.0 (elite peak): Threshold & CV (cruise/tempo), VO2max Power (3–5m hard intervals), Race Stamina (goal-pace endurance), Speed Endurance (fast glycolytic repeats), and Top-End Speed (strides/flys)."
            benchmarks="The vertical tick on each bar marks your target level for your current block. After 14 days without stimulating an energy system, that score begins decaying gently with its time constant (τ)."
            coachingAction="Target whichever bar lags farthest below its vertical tick mark in your next key workout."
          />
          <span className="hidden md:inline px-2.5 py-0.5 rounded-full ap-status-info font-mono text-2xs font-bold uppercase">
            14d Decay Onset
          </span>
          {progression.partialCreditCount > 0 && (
            <span className="px-2.5 py-0.5 rounded-full ap-status-prime font-mono text-2xs font-bold">
              {progression.partialCreditCount}x 85% Stimulus Preserved
            </span>
          )}
          {progression.flukeProtectedCount > 0 && (
            <span className="px-2.5 py-0.5 rounded-full ap-status-caution font-mono text-2xs font-bold">
              {progression.flukeProtectedCount} Fluke Guarded
            </span>
          )}
        </div>

        <button
          type="button"
          data-testid="toggle-bayesian-quarantine-btn"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen((prev) => !prev)}
          className="ap-btn-secondary rounded-full min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-2 px-3.5 text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4 ap-text-brand shrink-0" weight="duotone" />
          <span>
            Outlier Review ({bayesian.acceptedCount} Valid · {bayesian.quarantinedCount} Flagged)
          </span>
          {drawerOpen ? (
            <CaretUp className="w-3.5 h-3.5" weight="bold" />
          ) : (
            <CaretDown className="w-3.5 h-3.5" weight="bold" />
          )}
        </button>
      </div>

      {/* Execution Score Highlight + Calibration Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono tabular-nums">
        <div className="rounded-2xl ap-card-inset p-3.5 space-y-1 min-w-0">
          <div className="text-2xs uppercase text-ap-muted dark:text-ap-muted-dark">
            Interval Execution Score
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk whitespace-nowrap">
              {progression.latestExecutionScore
                ? `${progression.latestExecutionScore.totalScore.toFixed(1)} / 100`
                : 'Awaiting Interval Splits'}
            </span>
            {progression.latestExecutionScore && (
              <span
                className={`px-2 py-0.5 rounded-full text-2xs font-bold whitespace-nowrap ${
                  progression.latestExecutionScore.restCheatingFlag ||
                  progression.latestExecutionScore.workoutHeroFlag
                    ? 'ap-status-caution'
                    : 'ap-status-prime'
                }`}
              >
                {progression.latestExecutionScore.verdictLabel}
              </span>
            )}
          </div>
          {progression.latestExecutionScore && (
            <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
              Pace {progression.latestExecutionScore.paceAdherenceScore} · Split{' '}
              {progression.latestExecutionScore.splitDisciplineScore} · Rest{' '}
              {progression.latestExecutionScore.restFidelityScore} · Drift{' '}
              {progression.latestExecutionScore.driftRetentionScore}
            </div>
          )}
        </div>

        <div
          className="rounded-2xl ap-card-inset p-3.5 space-y-1 min-w-0"
          title="Robust Huber-Kalman Bayesian critical speed estimate filtering outliers"
        >
          <div className="text-2xs uppercase text-ap-muted dark:text-ap-muted-dark">
            Estimated Critical Speed
          </div>
          <div className="text-lg font-extrabold text-ap-ink dark:text-ap-chalk whitespace-nowrap">
            {bayesian.posteriorCsMps.toFixed(2)} m/s · VDOT {bayesian.posteriorVdotAer.toFixed(1)}
          </div>
          <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
            Baseline {bayesian.priorCsMps.toFixed(2)} m/s · Reserve {bayesian.posteriorDPrimeMeters}m
          </div>
        </div>

        <div className="sm:col-span-2 rounded-2xl ap-card-inset p-3.5 flex flex-wrap items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <div className="text-2xs uppercase text-ap-muted dark:text-ap-muted-dark">
              Recommended Threshold Pace
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="text-lg font-extrabold ap-text-brand whitespace-nowrap">
                {formatPace(bayesian.posteriorThresholdPaceSecsPerKm, distanceUnit)}
              </span>
              <span className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                Filters out &lt;3m sprints, high wind &amp; long rests
              </span>
            </div>
          </div>
          {onApplyPosteriorCalibration && (
            <button
              type="button"
              data-testid="apply-bayesian-posterior-btn"
              onClick={() => {
                onApplyPosteriorCalibration(
                  bayesian.posteriorThresholdPaceSecsPerKm,
                  bayesian.posteriorVdotAer
                );
                setAppliedBannerMsg(
                  `Updated threshold pace (${formatPace(bayesian.posteriorThresholdPaceSecsPerKm, distanceUnit)} · VDOT ${bayesian.posteriorVdotAer.toFixed(1)}).`
                );
              }}
              className="ap-btn-primary rounded-full min-h-[44px] sm:min-h-[38px] px-4 text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
            >
              Update Pace Zones
            </button>
          )}
        </div>
      </div>

      {appliedBannerMsg && (
        <div
          role="status"
          className="rounded-2xl ap-status-prime px-3.5 py-2 text-xs font-mono font-semibold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" weight="bold" />
          <span>{appliedBannerMsg}</span>
        </div>
      )}

      {/* 5 Track Progression Bars */}
      <div className="space-y-3">
        {progression.axes.map((axis) => {
          const widthPct = Math.min(100, (axis.level / 10) * 100);
          const targetPct = Math.min(100, (axis.targetLevel / 10) * 100);
          return (
            <div key={axis.axisId} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="font-sans font-bold text-ap-ink dark:text-ap-chalk truncate"
                    title={AXIS_SHORT_LABELS[axis.axisId]?.tip || axis.zoneFocus}
                  >
                    {AXIS_SHORT_LABELS[axis.axisId]?.label || axis.name}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {axis.decayedSincePeak > 0.1 && (
                    <span className="text-amber-700 dark:text-amber-400 text-2xs font-bold">
                      -{axis.decayedSincePeak.toFixed(1)} decay (τ={axis.tauDays}d)
                    </span>
                  )}
                  <span
                    className={
                      axis.delta28d >= 0
                        ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                        : 'text-amber-700 dark:text-amber-400 font-bold'
                    }
                  >
                    {axis.delta28d >= 0 ? '+' : ''}
                    {axis.delta28d.toFixed(1)} (28d)
                  </span>
                  <span className="font-extrabold text-ap-ink dark:text-ap-chalk">
                    Lvl {axis.level.toFixed(1)}
                  </span>
                  <span className="text-ap-muted dark:text-ap-muted-dark">
                    / {axis.targetLevel.toFixed(1)}
                  </span>
                </div>
              </div>
              <div className="relative h-3 w-full rounded-full bg-[var(--mr-wb-inset)] overflow-hidden">
                <div
                  style={{ width: `${widthPct}%` }}
                  className={`h-full rounded-full transition-all ${AXIS_BAR_CLASSES[axis.axisId]}`}
                />
                <div
                  style={{ left: `${targetPct}%` }}
                  className="absolute top-0 bottom-0 w-1 bg-ap-carbon dark:bg-ap-volt"
                  title={`Target Level: ${axis.targetLevel.toFixed(1)}`}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Collapsible Bayesian Quarantine Audit Drawer */}
      {drawerOpen && (
        <div
          data-testid="bayesian-quarantine-drawer"
          className="rounded-2xl ap-card-inset p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Pulse className="w-4 h-4 ap-text-brand" weight="bold" />
              <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk">
                Pace Calibration &amp; Flagged Workouts
              </span>
            </div>
            <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
              Approve a flagged effort to include it in your threshold pace.
            </span>
          </div>

          {bayesian.auditLog.length === 0 ? (
            <p className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
              Log a track workout or official race mark to populate this calibration ledger.
            </p>
          ) : (
            <div className="space-y-2">
              {bayesian.auditLog.slice(-6).reverse().map((row) => (
                <div
                  key={row.activityId}
                  className="rounded-2xl bg-[var(--mr-wb-surface)] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-2xs font-bold uppercase ${
                          row.status === 'QUARANTINED'
                            ? 'ap-status-caution'
                            : row.status === 'CONFIRMED_OVERRIDE'
                              ? 'ap-status-info'
                              : 'ap-status-prime'
                        }`}
                      >
                        {row.status === 'QUARANTINED' ? (
                          <span className="inline-flex items-center gap-1">
                            <Warning className="w-3 h-3" weight="bold" />
                            <span>{row.reasonCode}</span>
                          </span>
                        ) : (
                          row.status
                        )}
                      </span>
                      <span className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                        {row.activityName}
                      </span>
                      <span className="font-mono text-2xs text-ap-muted dark:text-ap-muted-dark">
                        {row.date}
                      </span>
                    </div>
                    <div className="text-2xs text-ap-muted dark:text-ap-muted-dark">
                      {row.reasonDetail}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 font-mono text-2xs tabular-nums shrink-0">
                    <span className="text-ap-ink dark:text-ap-chalk font-bold">
                      Implied VDOT {row.impliedVdotAer.toFixed(1)} · K={row.kalmanGainApplied.toFixed(2)}
                    </span>
                    {row.reasonCode !== 'ACCEPTED' && (
                      <button
                        type="button"
                        onClick={() => toggleQuarantineConfirm(row.activityId)}
                        className={`min-h-[44px] sm:min-h-[34px] px-3 rounded-full font-bold cursor-pointer ${
                          confirmedQuarantineIds.includes(row.activityId)
                            ? 'ap-status-caution'
                            : 'ap-btn-secondary text-ap-ink dark:text-ap-chalk'
                        }`}
                      >
                        {confirmedQuarantineIds.includes(row.activityId)
                          ? 'Re-Quarantine'
                          : 'Confirm Override'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
