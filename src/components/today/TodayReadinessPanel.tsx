import React, { useState } from 'react';
import { ReadinessDualArcDial } from './ReadinessDualArcDial';
import { TodayVolumeSplineChart } from './TodayVolumeSplineChart';
import type {
  DistanceUnit,
  OrthopedicLoadSummary,
  StudentAthleteGuardrailResult,
  UnifiedActivity,
} from '../../types';
import type { TrainingProductivitySummary } from '../../physiology/trainingProductivityEngine';

interface TodayReadinessPanelProps {
  productivity: TrainingProductivitySummary;
  orthopedicSummary: OrthopedicLoadSummary | null;
  studentGuardrail: StudentAthleteGuardrailResult | null;
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  primarySport: 'Running' | 'Cycling';
  onOpenDataSources?: () => void;
  onOpenAthleteProfileModal?: () => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onCompareActivities?: (actA: UnifiedActivity, actB: UnifiedActivity) => void;
}

export const TodayReadinessPanel: React.FC<TodayReadinessPanelProps> = ({
  productivity,
  orthopedicSummary,
  studentGuardrail,
  activities,
  distanceUnit,
  primarySport,
  onOpenDataSources,
  onOpenAthleteProfileModal,
  onSelectActivity,
  onCompareActivities,
}) => {
  // Default EXPANDED so desktop column balances cleanly and surfaces 7-day zone mix immediately
  const [detailsOpen, setDetailsOpen] = useState<boolean>(true);

  const isCalibrating = productivity.verdict === 'CALIBRATING' || productivity.readinessScore === 0;
  const isBoneStressStop = studentGuardrail?.status === 'BONE_STRESS_STOP';
  const isHighImpact =
    orthopedicSummary?.riskTier === 'HIGH_IMPACT_GUARDRAIL' || isBoneStressStop;
  const impactAcwr = orthopedicSummary?.impactAcwr ?? 0;

  const hasWearableBiometrics =
    productivity.hrvLatestMs > 0 ||
    productivity.sleepScoreLatest > 0 ||
    productivity.sleepHoursLatest > 0 ||
    productivity.rhrLatestBpm > 0;

  const statusPillLabel = isCalibrating
    ? 'Calibrating'
    : isBoneStressStop
      ? 'Bone-Stress Stop'
      : isHighImpact
        ? 'High Impact'
        : productivity.autonomicState === 'PRIME' || productivity.autonomicState === 'BALANCED'
          ? 'Ready'
          : productivity.autonomicState;

  const statusPillClass = isCalibrating
    ? 'ap-status-info'
    : isBoneStressStop
      ? 'ap-status-strained'
      : isHighImpact
        ? 'border border-[#B83A24]/45 bg-[#B83A24]/10 text-[#B83A24] dark:bg-[#B83A24]/20 dark:text-[#FCA5A5]'
        : productivity.autonomicState === 'PRIME' || productivity.autonomicState === 'BALANCED'
          ? 'ap-status-prime'
          : 'ap-status-strained';

  return (
    <div
      data-testid="today-readiness-panel"
      className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-4 sm:p-5 flex flex-col justify-between gap-4 h-full"
    >
      <div className="space-y-4">
        {/* Header Row */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--ap-card-border)]">
          <h2 className="font-display font-bold uppercase tracking-[-0.015em] text-xl text-ap-ink dark:text-ap-chalk">
            Morning Readiness
          </h2>
          <span
            data-testid="morning-readiness-state-badge"
            className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wider ${
              productivity.verdictTone === 'prime'
                ? 'ap-ink-emerald'
                : productivity.verdictTone === 'info'
                  ? 'text-[#0284C7] dark:text-[#38BDF8]'
                  : 'ap-text-brand'
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  productivity.verdictTone === 'prime'
                    ? '#1E4D36'
                    : productivity.verdictTone === 'info'
                      ? '#0284C7'
                      : '#B83A24',
              }}
            />
            <span>{statusPillLabel}</span>
          </span>
        </div>

        {/* Dual Ring + Explicit 2-Line Legend */}
        <div className="flex items-center gap-4">
          <ReadinessDualArcDial
            readinessScore={productivity.readinessScore}
            isCalibrating={isCalibrating}
            impactAcwr={impactAcwr > 0 ? impactAcwr : null}
            size="md"
          />
          <div className="space-y-2 text-xs min-w-0 flex-1">
            <div className="flex items-start gap-2">
              <span className="w-2.5 h-2.5 rounded-full mt-1 shrink-0 bg-[#1E4D36] dark:bg-[#34D399]" />
              <div className="min-w-0">
                <div className="font-bold text-ap-ink dark:text-ap-chalk font-mono tabular-nums">
                  {isCalibrating ? 'Recovery —' : `Recovery ${productivity.readinessScore}/100`}
                </div>
                <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                  Morning autonomic baseline
                </div>
              </div>
            </div>
            {impactAcwr > 0 && (
              <div
                data-testid="readiness-guardrail-reconciliation"
                className="flex items-start gap-2"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                  style={{ backgroundColor: impactAcwr >= 1.25 ? '#B83A24' : '#0D9488' }}
                />
                <div className="min-w-0">
                  <div className="font-bold text-ap-ink dark:text-ap-chalk font-mono tabular-nums">
                    Run Impact {impactAcwr.toFixed(2)}×
                  </div>
                  <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                    Safe corridor 0.8–1.2×
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Hairline KPI Strip (Zero Nested Inset Boxes) */}
        {hasWearableBiometrics ? (
          <div className="mr-hairline-kpi-strip grid grid-cols-3 font-mono tabular-nums text-xs">
            <div className="mr-hairline-kpi-cell px-2.5 py-2">
              <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Sleep</div>
              <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                {productivity.sleepHoursLatest > 0
                  ? `${productivity.sleepHoursLatest}h`
                  : productivity.sleepScoreLatest > 0
                    ? `${productivity.sleepScoreLatest}`
                    : '—'}
              </div>
            </div>
            <div className="mr-hairline-kpi-cell px-2.5 py-2">
              <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">HRV</div>
              <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                {productivity.hrvLatestMs > 0 ? `${productivity.hrvLatestMs} ms` : '—'}
              </div>
            </div>
            <div className="mr-hairline-kpi-cell px-2.5 py-2">
              <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Resting HR</div>
              <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                {productivity.rhrLatestBpm > 0 ? `${productivity.rhrLatestBpm} bpm` : '—'}
              </div>
            </div>
          </div>
        ) : (
          <div data-testid="strava-only-readiness-summary" className="space-y-2">
            <div className="mr-hairline-kpi-strip grid grid-cols-3 font-mono tabular-nums text-xs">
              <div className="mr-hairline-kpi-cell px-2.5 py-2">
                <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Form</div>
                <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                  {productivity.tsb > 0 ? `+${productivity.tsb.toFixed(0)}` : productivity.tsb.toFixed(0)}
                </div>
              </div>
              <div className="mr-hairline-kpi-cell px-2.5 py-2">
                <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Fitness</div>
                <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                  {productivity.ctl.toFixed(0)}
                </div>
              </div>
              <div className="mr-hairline-kpi-cell px-2.5 py-2">
                <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">7d Load</div>
                <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                  {productivity.acuteLoad7d}
                </div>
              </div>
            </div>
            {(onOpenDataSources || onOpenAthleteProfileModal) && (
              <button
                type="button"
                data-testid="circadian-link-wearable-btn"
                onClick={onOpenDataSources || onOpenAthleteProfileModal}
                className="text-left text-xs font-medium text-ap-muted dark:text-ap-muted-dark hover:text-ap-ink dark:hover:text-ap-volt underline underline-offset-2 cursor-pointer"
              >
                Link Garmin, Wahoo, Polar, or Intervals.icu for sleep &amp; HRV →
              </button>
            )}
          </div>
        )}

        {/* Drillable Volume & Load Pulse (7D / 28D + Dist/TSS/Time) */}
        <TodayVolumeSplineChart
          activities={activities}
          distanceUnit={distanceUnit}
          primarySport={primarySport}
          onSelectActivity={onSelectActivity}
          onCompareActivities={onCompareActivities}
        />
      </div>

      {/* 7-Day Load & Zones (Flat Hairline Section) */}
      <div className="pt-2.5 border-t border-[var(--ap-card-border)] space-y-2">
        <button
          type="button"
          data-testid="today-training-details-toggle"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((prev) => !prev)}
          className="w-full min-h-[36px] flex items-center justify-between text-xs font-bold text-ap-ink dark:text-ap-chalk py-0.5 cursor-pointer"
        >
          <span>7-Day Load &amp; Zones</span>
          <span className="font-mono text-ap-muted dark:text-ap-muted-dark">
            {detailsOpen ? 'Hide ▴' : 'Show ▾'}
          </span>
        </button>

        {detailsOpen && (
          <div className="pt-1.5 space-y-2 text-xs font-mono tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2 text-ap-ink dark:text-ap-chalk">
              <span>
                CTL <strong>{productivity.ctl.toFixed(0)}</strong>
                {typeof productivity.ctlRamp7d === 'number' && (
                  <span className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                    {' '}
                    ({productivity.ctlRamp7d >= 0 ? '+' : ''}
                    {productivity.ctlRamp7d.toFixed(1)}/wk)
                  </span>
                )}{' '}
                · Form{' '}
                <strong>
                  {productivity.tsb > 0
                    ? `+${productivity.tsb.toFixed(0)}`
                    : productivity.tsb.toFixed(0)}
                </strong>
              </span>
              <span className="text-ap-muted dark:text-ap-muted-dark">
                {productivity.acuteLoad7d} TSS ({productivity.acwr.toFixed(2)}×)
                {typeof productivity.efDeltaPct === 'number' && (
                  <strong className={productivity.efDeltaPct >= 0 ? ' ap-ink-emerald' : ' ap-text-brand'}>
                    {' '}
                    · EF {productivity.efDeltaPct >= 0 ? '+' : ''}
                    {productivity.efDeltaPct.toFixed(1)}%
                  </strong>
                )}
              </span>
            </div>
            <div className="space-y-1.5 pt-2 border-t border-[var(--ap-card-border)]">
              {productivity.buckets.map((b) => {
                const label =
                  b.key === 'LOW_AEROBIC'
                    ? 'Easy (Z1–Z2)'
                    : b.key === 'HIGH_AEROBIC'
                      ? 'Tempo (Z3–Z4)'
                      : 'Fast (Z5+)';
                return (
                  <div key={b.key} className="space-y-1">
                    <div className="flex justify-between text-ap-ink dark:text-ap-chalk">
                      <span>{label}</span>
                      <span>
                        {Math.round(b.loadPts)} TSS · {b.sharePct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden bg-stone-200/70 dark:bg-white/10">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(b.sharePct > 0 ? 4 : 0, Math.min(100, b.sharePct))}%`,
                          backgroundColor: b.colorHex,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
