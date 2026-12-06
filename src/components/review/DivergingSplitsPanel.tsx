import React, { useMemo } from 'react';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import type {
  ComputedActivitySplit,
  HeadToHeadComparisonResult,
} from '../../physiology/workoutReviewAndProgressEngine';
import { formatPace, formatStopwatch } from '../../utils/formatters';

export interface DivergingSplitsPanelProps {
  activity: UnifiedActivity;
  splits: ComputedActivitySplit[];
  distanceUnit: DistanceUnit;
  selectedSplitIdx: number | null;
  onSelectSplit: (split: ComputedActivitySplit | null) => void;
  comparison?: HeadToHeadComparisonResult | null;
}

export const DivergingSplitsPanel: React.FC<DivergingSplitsPanelProps> = ({
  activity,
  splits,
  distanceUnit,
  selectedSplitIdx,
  onSelectSplit,
  comparison = null,
}) => {
  const hrSparkPoints = useMemo(() => {
    const hrs = splits.map((s) => s.avgHr).filter((v): v is number => v != null && v > 40);
    if (hrs.length < 2) return null;
    const min = Math.min(...hrs) - 3;
    const max = Math.max(...hrs) + 3;
    const span = Math.max(1, max - min);
    const W = 84;
    const H = 18;
    const coords = splits.map((s, idx) => {
      const hr = s.avgHr ?? hrs[0];
      const x = 3 + (idx / Math.max(1, splits.length - 1)) * (W - 6);
      const y = 3 + (1 - (hr - min) / span) * (H - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return {
      path: `M${coords.join(' L')}`,
      minHr: Math.min(...hrs),
      maxHr: Math.max(...hrs),
    };
  }, [splits]);

  // Head-to-head Compare Split Table Mode
  if (comparison) {
    return (
      <div
        data-testid="diverging-splits-compare-table"
        className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] overflow-hidden"
      >
        <div className="px-3 py-1.5 bg-[#EDE9DF] dark:bg-[#1C201E] border-b border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono font-bold text-ap-muted dark:text-ap-muted-dark">
          <span>
            {comparison.splitDeltas.length > 0
              ? `SPLIT COMPARISON (${comparison.splitDeltas.length})`
              : 'SESSION COMPARISON'}
          </span>
          <span>A vs B · Δ Split · Cum Gap · Elev · HR</span>
        </div>
        {comparison.splitDeltas.length === 0 ? (
          <div className="p-3 text-xs font-mono tabular-nums text-ap-secondary dark:text-ap-chalk/90 flex flex-wrap gap-3">
            <span>
              Duration {formatStopwatch(comparison.actA.movingTimeSecs)} vs{' '}
              {formatStopwatch(comparison.actB.movingTimeSecs)}
            </span>
            <span>
              Load {Math.round(comparison.actA.trainingLoad || 0)} vs{' '}
              {Math.round(comparison.actB.trainingLoad || 0)} TSS
            </span>
          </div>
        ) : (
        <div className="max-h-[260px] overflow-y-auto divide-y divide-[var(--ap-card-border)]">
          {comparison.splitDeltas.map((row) => {
            const ahead = row.deltaSecs <= 0;
            const cumAhead = row.cumDeltaSecs <= 0;
            const elevDiff =
              distanceUnit === 'mi'
                ? Math.round(row.elevDeltaMeters * 3.28084)
                : Math.round(row.elevDeltaMeters);
            return (
              <div
                key={row.index}
                className="px-3 py-1.5 grid grid-cols-[34px_1fr_54px_54px_48px_42px] items-center gap-1.5 text-[11px] font-mono tabular-nums"
              >
                <span className="font-bold text-ap-ink dark:text-ap-chalk">{row.label}</span>
                <span className="text-ap-ink dark:text-ap-chalk truncate">
                  {row.paceASecsKm ? formatPace(row.paceASecsKm, distanceUnit).replace(/\/(mi|km)/, '') : formatStopwatch(row.durationASecs)}
                  <span className="text-ap-muted dark:text-ap-muted-dark">
                    {' '}
                    / {row.paceBSecsKm ? formatPace(row.paceBSecsKm, distanceUnit).replace(/\/(mi|km)/, '') : formatStopwatch(row.durationBSecs)}
                  </span>
                </span>
                <span
                  className={`text-right font-bold ${
                    ahead
                      ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                      : 'text-[#B83A24] dark:text-[#F07A65]'
                  }`}
                >
                  {row.deltaSecs <= 0 ? `${row.deltaSecs}s` : `+${row.deltaSecs}s`}
                </span>
                <span
                  className={`text-right font-bold ${
                    cumAhead
                      ? 'text-[#1E4D36] dark:text-[#86EFAC]'
                      : 'text-[#B83A24] dark:text-[#F07A65]'
                  }`}
                >
                  {row.cumDeltaSecs <= 0 ? `${row.cumDeltaSecs}s` : `+${row.cumDeltaSecs}s`}
                </span>
                <span className="text-right text-ap-muted dark:text-ap-muted-dark">
                  {elevDiff === 0 ? '—' : `${elevDiff > 0 ? '▲' : '▼'}${Math.abs(elevDiff)}`}
                </span>
                <span className="text-right text-ap-muted dark:text-ap-muted-dark">
                  {row.hrDeltaBpm == null ? '—' : `${row.hrDeltaBpm > 0 ? '+' : ''}${row.hrDeltaBpm}`}
                </span>
              </div>
            );
          })}
        </div>
        )}
      </div>
    );
  }

  if (splits.length === 0) {
    return (
      <div
        data-testid="diverging-splits-empty"
        className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-3 text-xs text-ap-muted dark:text-ap-muted-dark"
      >
        Per-split breakdown populates once second-by-second GPS or interval laps load.
      </div>
    );
  }

  const hasPace = splits.some((s) => s.paceSecsPerKm != null);
  const hasPower = splits.some((s) => s.avgPower != null);
  const hasElev = splits.some((s) => s.elevGainMeters > 0 || s.elevLossMeters > 0);
  const maxAbsPct = Math.max(
    8,
    ...splits.map((s) => Math.abs(hasPace ? s.paceDeltaPct : s.powerDeltaPct))
  );

  const avgPaceStr =
    activity.avgPaceSecsPerKm && activity.avgPaceSecsPerKm > 0
      ? formatPace(activity.avgPaceSecsPerKm, distanceUnit)
      : activity.avgPower
        ? `${Math.round(activity.avgPower)} W`
        : activity.avgHr > 0
          ? `${Math.round(activity.avgHr)} bpm`
          : '';

  return (
    <div
      data-testid="diverging-splits-panel"
      className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] overflow-hidden"
    >
      {/* Splits Header + HR Sparkline across Splits */}
      <div className="px-3 py-1.5 bg-[#EDE9DF] dark:bg-[#1C201E] border-b border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono font-bold text-ap-muted dark:text-ap-muted-dark">
        <div className="flex items-center gap-2">
          <span>SPLITS ({splits.length})</span>
          {avgPaceStr && <span className="text-ap-ink dark:text-ap-chalk">AVG {avgPaceStr}</span>}
        </div>
        {hrSparkPoints && (
          <div className="inline-flex items-center gap-1.5">
            <span>
              HR {hrSparkPoints.minHr}→{hrSparkPoints.maxHr}
            </span>
            <svg width="84" height="18" viewBox="0 0 84 18" aria-label="Split HR Trend">
              <path d={hrSparkPoints.path} fill="none" stroke="#DC2626" strokeWidth="1.7" />
            </svg>
          </div>
        )}
      </div>

      {/* Column Subheader */}
      <div className="px-2.5 py-1 bg-[#FAF8F4] dark:bg-[#161917] border-b border-[var(--ap-card-border)] grid grid-cols-[26px_42px_minmax(48px,1fr)_42px_40px_28px] items-center gap-1 text-[10px] font-mono text-ap-muted dark:text-ap-muted-dark">
        <span>#</span>
        <span>{hasPace ? 'PACE' : 'TIME'}</span>
        <span className="text-center">SLOWER ← AVG → FASTER</span>
        <span className="text-right">{hasElev ? 'ELEV' : hasPower ? 'PWR' : 'GAP'}</span>
        <span className="text-right">{hasPower && hasElev ? 'PWR' : 'GAP'}</span>
        <span className="text-right">HR</span>
      </div>

      {/* Diverging Split Rows */}
      <div className="max-h-[270px] overflow-y-auto divide-y divide-[var(--ap-card-border)]">
        {splits.map((sp) => {
          const isSelected = selectedSplitIdx === sp.index;
          const pct = hasPace ? sp.paceDeltaPct : -sp.powerDeltaPct;
          // Faster than average (negative paceDeltaPct) extends RIGHT in Infield Pine; Slower extends LEFT in Mondo Clay
          const magPct = Math.min(48, Math.max(4, (Math.abs(pct) / maxAbsPct) * 48));
          const isFaster = sp.tone === 'FASTER' || pct < -0.5;
          const netElevDisplay =
            distanceUnit === 'mi'
              ? Math.round(sp.netElevMeters * 3.28084)
              : Math.round(sp.netElevMeters);

          return (
            <button
              key={`${sp.index}-${sp.label}`}
              type="button"
              data-testid={`split-row-${sp.index}`}
              aria-pressed={isSelected}
              onClick={() => onSelectSplit(isSelected ? null : sp)}
              className={`w-full px-2.5 py-1.5 grid grid-cols-[26px_42px_minmax(48px,1fr)_42px_40px_28px] items-center gap-1 text-left text-[11px] font-mono tabular-nums cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#FDF0ED] dark:bg-[#B83A24]/15'
                  : 'hover:bg-[#FAF8F4] dark:hover:bg-[#1F2421]'
              }`}
            >
              <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">{sp.label}</span>

              <span className="font-bold text-ap-ink dark:text-ap-chalk">
                {sp.paceSecsPerKm
                  ? formatPace(sp.paceSecsPerKm, distanceUnit).replace(/\/(mi|km)/, '')
                  : formatStopwatch(sp.durationSecs)}
              </span>

              {/* Center-Zero Diverging Bar */}
              <div className="relative h-4 flex items-center">
                <div className="absolute left-1/2 top-0.5 bottom-0.5 w-px bg-stone-400/70 dark:bg-white/25" />
                {isFaster ? (
                  <div
                    className="h-2.5 rounded-r-sm bg-[#1E4D36] dark:bg-[#2F7A55]"
                    style={{ marginLeft: '50%', width: `${magPct}%` }}
                    title={`${sp.paceDeltaSecsPerUnit}s/unit vs avg`}
                  />
                ) : (
                  <div
                    className="h-2.5 rounded-l-sm bg-[#B83A24] dark:bg-[#E05238]"
                    style={{ marginLeft: `${50 - magPct}%`, width: `${magPct}%` }}
                    title={`+${sp.paceDeltaSecsPerUnit}s/unit vs avg`}
                  />
                )}
              </div>

              <span className="text-right text-ap-secondary dark:text-ap-chalk/85">
                {hasElev ? (
                  netElevDisplay === 0 ? (
                    '0'
                  ) : (
                    <span
                      className={
                        netElevDisplay > 0
                          ? 'text-[#B83A24] dark:text-[#F07A65]'
                          : 'text-[#1E4D36] dark:text-[#86EFAC]'
                      }
                    >
                      {netElevDisplay > 0 ? '▲' : '▼'}
                      {Math.abs(netElevDisplay)}
                      {distanceUnit === 'mi' ? 'ft' : 'm'}
                    </span>
                  )
                ) : hasPower && sp.avgPower != null ? (
                  `${sp.avgPower}W`
                ) : sp.gapSecsPerKm ? (
                  formatPace(sp.gapSecsPerKm, distanceUnit).replace(/\/(mi|km)/, '')
                ) : (
                  '—'
                )}
              </span>

              <span className="text-right text-ap-muted dark:text-ap-muted-dark">
                {hasPower && hasElev && sp.avgPower != null
                  ? `${sp.avgPower}W`
                  : sp.gapSecsPerKm && hasPace
                    ? formatPace(sp.gapSecsPerKm, distanceUnit).replace(/\/(mi|km)/, '')
                    : sp.avgCadence ?? '—'}
              </span>

              <span className="text-right font-semibold text-ap-ink dark:text-ap-chalk">
                {sp.avgHr ?? '—'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
