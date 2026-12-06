import React, { useEffect, useMemo, useState } from 'react';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import type {
  CompareSplitDeltaRow,
  ComputedActivitySplit,
  HeadToHeadComparisonResult,
  SessionPacingAndPeaksSummary,
} from '../../physiology/workoutReviewAndProgressEngine';
import { formatPace, formatStopwatch } from '../../utils/formatters';

export interface DivergingSplitsPanelProps {
  activity: UnifiedActivity;
  splits: ComputedActivitySplit[];
  distanceUnit: DistanceUnit;
  selectedSplitIdx: number | null;
  onSelectSplit: (split: ComputedActivitySplit | null) => void;
  onHoverSplit?: (split: ComputedActivitySplit | null) => void;
  scrubFrac?: number | null;
  pacingSummary?: SessionPacingAndPeaksSummary | null;
  comparison?: HeadToHeadComparisonResult | null;
}

function splitFromCompareRow(
  row: CompareSplitDeltaRow,
  commonDistMeters: number,
  totalCount: number,
  unitMeters: number
): ComputedActivitySplit {
  const splitDist =
    commonDistMeters > 0 ? commonDistMeters / Math.max(1, totalCount) : unitMeters;
  const paceDeltaSecsPerUnit =
    row.paceASecsKm != null && row.paceBSecsKm != null
      ? Math.round(((row.paceASecsKm - row.paceBSecsKm) * unitMeters) / 1000)
      : row.deltaSecs;
  return {
    index: row.index,
    label: row.label,
    distanceMeters: splitDist,
    durationSecs: row.durationASecs,
    paceSecsPerKm: row.paceASecsKm,
    gapSecsPerKm: null,
    elevGainMeters: row.elevDeltaMeters != null && row.elevDeltaMeters > 0 ? row.elevDeltaMeters : 0,
    elevLossMeters:
      row.elevDeltaMeters != null && row.elevDeltaMeters < 0 ? Math.abs(row.elevDeltaMeters) : 0,
    netElevMeters: row.elevDeltaMeters ?? 0,
    avgGradePct: 0,
    avgPower: null,
    avgHr: null,
    avgCadence: null,
    splitEf: null,
    strideLengthMeters: null,
    paceDeltaPct: 0,
    paceDeltaSecsPerUnit,
    powerDeltaPct: 0,
    tone: row.deltaSecs < -1 ? 'FASTER' : row.deltaSecs > 1 ? 'SLOWER' : 'EVEN',
    startTimeSecs: 0,
    endTimeSecs: row.durationASecs,
    startFrac: row.startFrac,
    endFrac: row.endFrac,
  };
}

export const DivergingSplitsPanel: React.FC<DivergingSplitsPanelProps> = ({
  activity,
  splits,
  distanceUnit,
  selectedSplitIdx,
  onSelectSplit,
  onHoverSplit,
  scrubFrac = null,
  pacingSummary = null,
  comparison = null,
}) => {
  const [splitsViewMode, setSplitsViewMode] = useState<'ALL' | 'LAPS' | 'HALVES'>('ALL');
  const [selectedModeKey, setSelectedModeKey] = useState<string | null>(null);

  useEffect(() => {
    setSplitsViewMode('ALL');
    setSelectedModeKey(null);
  }, [activity.id]);

  useEffect(() => {
    if (selectedSplitIdx == null) setSelectedModeKey(null);
  }, [selectedSplitIdx]);

  const rawIntervals = useMemo(
    () => (Array.isArray(activity.intervals) ? activity.intervals : []),
    [activity.intervals]
  );

  const lapSplits = useMemo<ComputedActivitySplit[]>(() => {
    if (rawIntervals.length === 0) return [];
    const totalMov = Math.max(
      1,
      rawIntervals.reduce((acc, iv) => acc + Math.max(1, iv.durationSecs || 0), 0),
      activity.movingTimeSecs || 0
    );
    const basePace =
      activity.avgPaceSecsPerKm ||
      (activity.distanceMeters > 50 && activity.movingTimeSecs > 0
        ? Math.round(activity.movingTimeSecs / (activity.distanceMeters / 1000))
        : 0);
    const unitMeters = distanceUnit === 'mi' ? 1609.344 : 1000;
    let cumTime = 0;

    return rawIntervals.map((iv, idx) => {
      const dur = Math.max(1, Math.round(iv.durationSecs || 1));
      const startTime =
        typeof iv.startTimeSecs === 'number' && Number.isFinite(iv.startTimeSecs)
          ? Math.max(0, Math.round(iv.startTimeSecs))
          : cumTime;
      const endTime = startTime + dur;
      cumTime = Math.max(cumTime + dur, endTime);
      const dist =
        iv.distanceMeters && iv.distanceMeters > 0
          ? iv.distanceMeters
          : basePace > 0
            ? Math.round((dur / basePace) * 1000)
            : 0;
      const pace =
        iv.avgPaceSecsPerKm && iv.avgPaceSecsPerKm > 0
          ? Math.round(iv.avgPaceSecsPerKm)
          : dist > 20
            ? Math.round(dur / (dist / 1000))
            : null;
      const gapPace =
        iv.gapPaceSecsPerKm && iv.gapPaceSecsPerKm > 0 ? Math.round(iv.gapPaceSecsPerKm) : pace;
      const avgHr = iv.avgHr && iv.avgHr > 35 ? Math.round(iv.avgHr) : null;
      const avgPower = iv.avgWatts && iv.avgWatts > 0 ? Math.round(iv.avgWatts) : null;
      const avgCadence = iv.avgCadence && iv.avgCadence > 20 ? Math.round(iv.avgCadence) : null;
      const paceDeltaPct =
        pace && basePace > 0 ? Number((((pace - basePace) / basePace) * 100).toFixed(1)) : 0;
      const efBasePace = gapPace || pace;
      const splitEf =
        efBasePace && avgHr && avgHr > 45
          ? Number((((1000 / Math.max(110, efBasePace)) * 60) / avgHr).toFixed(2))
          : null;
      return {
        index: idx,
        label: iv.label ? iv.label.slice(0, 7) : `L${idx + 1}`,
        distanceMeters: dist,
        durationSecs: dur,
        paceSecsPerKm: pace,
        gapSecsPerKm: gapPace,
        elevGainMeters: 0,
        elevLossMeters: 0,
        netElevMeters: 0,
        avgGradePct: 0,
        avgPower,
        avgHr,
        avgCadence,
        splitEf,
        strideLengthMeters: iv.strideLengthMeters ?? null,
        paceDeltaPct,
        paceDeltaSecsPerUnit:
          pace && basePace > 0 ? Math.round(((pace - basePace) * unitMeters) / 1000) : 0,
        powerDeltaPct: 0,
        tone: paceDeltaPct <= -1 ? 'FASTER' : paceDeltaPct >= 1 ? 'SLOWER' : 'EVEN',
        startTimeSecs: startTime,
        endTimeSecs: endTime,
        startFrac: Math.max(0, Math.min(0.99, startTime / totalMov)),
        endFrac: Math.max(0.01, Math.min(1, endTime / totalMov)),
      };
    });
  }, [rawIntervals, activity.movingTimeSecs, activity.avgPaceSecsPerKm, activity.distanceMeters, distanceUnit]);

  const hasPaceOnMainSplits = splits.some((s) => s.paceSecsPerKm != null);
  const showLapsTab = lapSplits.length > 0 && hasPaceOnMainSplits;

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

  const halvedSplits = useMemo<ComputedActivitySplit[]>(() => {
    if (splits.length < 2) return splits;
    const mid = Math.floor(splits.length / 2);
    const groups = [
      { label: '1st Half', rows: splits.slice(0, mid) },
      { label: '2nd Half', rows: splits.slice(mid) },
    ];
    const basePace =
      activity.avgPaceSecsPerKm ||
      (activity.distanceMeters > 50 && activity.movingTimeSecs > 0
        ? Math.round(activity.movingTimeSecs / (activity.distanceMeters / 1000))
        : 0);
    const unitMeters = distanceUnit === 'mi' ? 1609.344 : 1000;

    return groups.map((g, idx) => {
      const dist = g.rows.reduce((a, r) => a + r.distanceMeters, 0);
      const dur = g.rows.reduce((a, r) => a + r.durationSecs, 0);
      const pace = dist > 50 ? Math.round(dur / (dist / 1000)) : null;
      const gapRows = g.rows.filter((r) => r.gapSecsPerKm != null);
      const gap = gapRows.length
        ? Math.round(gapRows.reduce((a, r) => a + (r.gapSecsPerKm || 0), 0) / gapRows.length)
        : pace;
      const gain = g.rows.reduce((a, r) => a + r.elevGainMeters, 0);
      const loss = g.rows.reduce((a, r) => a + r.elevLossMeters, 0);
      const net = g.rows.reduce((a, r) => a + r.netElevMeters, 0);
      const hrRows = g.rows.filter((r) => r.avgHr != null);
      const avgHr = hrRows.length
        ? Math.round(hrRows.reduce((a, r) => a + (r.avgHr || 0), 0) / hrRows.length)
        : null;
      const powRows = g.rows.filter((r) => r.avgPower != null);
      const avgPower = powRows.length
        ? Math.round(powRows.reduce((a, r) => a + (r.avgPower || 0), 0) / powRows.length)
        : null;
      const efRows = g.rows.filter((r) => r.splitEf != null);
      const splitEf = efRows.length
        ? Number((efRows.reduce((a, r) => a + (r.splitEf || 0), 0) / efRows.length).toFixed(2))
        : null;
      const paceDeltaPct =
        pace && basePace > 0 ? Number((((pace - basePace) / basePace) * 100).toFixed(1)) : 0;
      return {
        index: idx,
        label: g.label,
        distanceMeters: dist,
        durationSecs: dur,
        paceSecsPerKm: pace,
        gapSecsPerKm: gap,
        elevGainMeters: gain,
        elevLossMeters: loss,
        netElevMeters: net,
        avgGradePct: dist > 10 ? Number(((net / dist) * 100).toFixed(1)) : 0,
        avgPower,
        avgHr,
        avgCadence: null,
        splitEf,
        strideLengthMeters: null,
        paceDeltaPct,
        paceDeltaSecsPerUnit: pace && basePace ? Math.round(((pace - basePace) * unitMeters) / 1000) : 0,
        powerDeltaPct: 0,
        tone: paceDeltaPct <= -1 ? 'FASTER' : paceDeltaPct >= 1 ? 'SLOWER' : 'EVEN',
        startTimeSecs: g.rows[0].startTimeSecs,
        endTimeSecs: g.rows[g.rows.length - 1].endTimeSecs,
        startFrac: g.rows[0].startFrac,
        endFrac: g.rows[g.rows.length - 1].endFrac,
      };
    });
  }, [splits, activity, distanceUnit]);

  const displayedSplits =
    splitsViewMode === 'HALVES'
      ? halvedSplits
      : splitsViewMode === 'LAPS' && showLapsTab
        ? lapSplits
        : splits;

  const activeSplitIdxAtScrub = useMemo(() => {
    if (scrubFrac == null) return null;
    if (comparison) {
      const m = comparison.splitDeltas.find(
        (r) => scrubFrac >= r.startFrac && scrubFrac <= r.endFrac
      );
      return m ? m.index : null;
    }
    const m = displayedSplits.find((s) => scrubFrac >= s.startFrac && scrubFrac <= s.endFrac);
    return m ? m.index : null;
  }, [scrubFrac, comparison, displayedSplits]);

  // Head-to-head Compare Split Table Mode (Responsive on 390px + Full Hover/Scrub Parity)
  if (comparison) {
    const unitMeters = distanceUnit === 'mi' ? 1609.344 : 1000;
    return (
      <div
        data-testid="diverging-splits-compare-table"
        className="mr-telemetry-sheet border border-[var(--ap-card-border)] overflow-hidden"
      >
        <div className="px-3 py-2 border-b border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono font-bold text-ap-muted dark:text-ap-muted-dark">
          <span>
            {comparison.splitDeltas.length > 0
              ? `SPLIT COMPARISON (${comparison.splitDeltas.length})`
              : 'SESSION COMPARISON'}
          </span>
          <span>Tap row to zoom stream</span>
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
          <div className="mr-scroll-track max-h-[320px] overflow-y-auto overflow-x-hidden">
            <div className="w-full divide-y divide-[var(--ap-card-border)]">
              <div className="sticky top-0 z-10 px-2.5 sm:px-3 py-1.5 bg-ap-paper dark:bg-ap-asphalt border-b border-[var(--ap-card-border)] grid grid-cols-[32px_minmax(86px,1.4fr)_44px_46px_32px] sm:grid-cols-[44px_minmax(108px,1.4fr)_50px_54px_46px_38px] items-center gap-1 sm:gap-1.5 text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
                <span>#</span>
                <span>A / B</span>
                <span className="text-right">Δ Split</span>
                <span className="text-right">Cum Gap</span>
                <span className="hidden sm:block text-right">Elev</span>
                <span className="text-right">HR</span>
              </div>
              {comparison.splitDeltas.map((row) => {
                const isSelected = selectedSplitIdx === row.index;
                const isScrubHighlighted = activeSplitIdxAtScrub === row.index;
                const ahead = row.deltaSecs <= 0;
                const cumAhead = row.cumDeltaSecs <= 0;
                const elevDiff =
                  row.elevDeltaMeters != null
                    ? distanceUnit === 'mi'
                      ? Math.round(row.elevDeltaMeters * 3.28084)
                      : Math.round(row.elevDeltaMeters)
                    : null;
                const baseSplit =
                  splits[row.index] ||
                  splitFromCompareRow(
                    row,
                    comparison.commonDistanceMeters,
                    comparison.splitDeltas.length,
                    unitMeters
                  );
                const splitObj: ComputedActivitySplit = {
                  ...baseSplit,
                  startFrac: row.startFrac,
                  endFrac: row.endFrac,
                };
                return (
                  <button
                    key={row.index}
                    type="button"
                    data-testid={`compare-split-row-${row.index}`}
                    aria-pressed={isSelected}
                    onMouseEnter={() => onHoverSplit?.(splitObj)}
                    onMouseLeave={() => onHoverSplit?.(null)}
                    onClick={() => onSelectSplit(isSelected ? null : splitObj)}
                    className={`w-full min-h-[44px] sm:min-h-[32px] px-2.5 sm:px-3 py-1.5 grid grid-cols-[32px_minmax(86px,1.4fr)_44px_46px_32px] sm:grid-cols-[44px_minmax(108px,1.4fr)_50px_54px_46px_38px] items-center gap-1 sm:gap-1.5 text-left text-[11px] font-mono tabular-nums cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#B83A24]/[0.08] border-l-2 border-l-[#B83A24]'
                        : isScrubHighlighted
                          ? 'bg-black/[0.04] dark:bg-white/[0.06] border-l-2 border-l-[#D97706]'
                          : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                      {row.label}
                    </span>
                    <span className="text-ap-ink dark:text-ap-chalk whitespace-nowrap">
                      {!row.label.includes('.') && row.paceASecsKm
                        ? formatStopwatch(row.durationASecs)
                        : row.paceASecsKm
                          ? formatPace(row.paceASecsKm, distanceUnit).replace(/\/(mi|km)/, '')
                          : formatStopwatch(row.durationASecs)}
                      <span className="text-ap-muted dark:text-ap-muted-dark">
                        {' '}
                        /{' '}
                        {!row.label.includes('.') && row.paceBSecsKm
                          ? formatStopwatch(row.durationBSecs)
                          : row.paceBSecsKm
                            ? formatPace(row.paceBSecsKm, distanceUnit).replace(/\/(mi|km)/, '')
                            : formatStopwatch(row.durationBSecs)}
                      </span>
                    </span>
                    <span className={`text-right font-bold ${ahead ? 'ap-ink-emerald' : 'ap-text-brand'}`}>
                      {row.deltaSecs <= 0 ? `${row.deltaSecs}s` : `+${row.deltaSecs}s`}
                    </span>
                    <span
                      className={`text-right font-bold ${
                        cumAhead ? 'ap-ink-emerald' : 'ap-text-brand'
                      }`}
                    >
                      {row.cumDeltaSecs <= 0 ? `${row.cumDeltaSecs}s` : `+${row.cumDeltaSecs}s`}
                    </span>
                    <span className="hidden sm:block text-right text-ap-muted dark:text-ap-muted-dark">
                      {elevDiff == null || elevDiff === 0
                        ? '—'
                        : `${elevDiff > 0 ? '▲' : '▼'}${Math.abs(elevDiff)}`}
                    </span>
                    <span className="text-right text-ap-muted dark:text-ap-muted-dark">
                      {row.hrDeltaBpm == null
                        ? '—'
                        : `${row.hrDeltaBpm > 0 ? '+' : ''}${row.hrDeltaBpm}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (splits.length === 0) {
    return (
      <div
        data-testid="diverging-splits-empty"
        className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-3 text-xs text-ap-muted dark:text-ap-muted-dark"
      >
        Per-split breakdown populates once second-by-second GPS or interval laps load.
      </div>
    );
  }

  const hasPace = displayedSplits.some((s) => s.paceSecsPerKm != null);
  const hasPower = displayedSplits.some((s) => s.avgPower != null);
  const hasElev = displayedSplits.some(
    (s) => s.elevGainMeters > 0 || s.elevLossMeters > 0 || s.netElevMeters !== 0
  );
  const hasEf = displayedSplits.some((s) => s.splitEf != null);
  const maxAbsPct = Math.max(
    8,
    ...displayedSplits.map((s) => Math.abs(hasPace ? s.paceDeltaPct : s.powerDeltaPct))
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
      className="mr-telemetry-sheet border border-[var(--ap-card-border)] overflow-hidden"
    >
      {/* Header Toolbar + Mode Underline Tabs (Mile/Km, Laps, Halves) + Pacing Summary */}
      <div className="px-3 pt-2 pb-1.5 border-b border-[var(--ap-card-border)] space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-ap-ink dark:text-ap-chalk">
              SPLITS ({displayedSplits.length})
            </span>
            {(splits.length >= 2 || showLapsTab) && (
              <div role="tablist" aria-label="Splits granularity" className="mr-tab-rail">
                <button
                  type="button"
                  role="tab"
                  aria-selected={splitsViewMode === 'ALL'}
                  onClick={() => setSplitsViewMode('ALL')}
                  className={`mr-tab-item text-[11px] font-mono cursor-pointer ${
                    splitsViewMode === 'ALL'
                      ? 'mr-tab-item-active'
                      : 'text-ap-muted dark:text-ap-muted-dark'
                  }`}
                >
                  {hasPaceOnMainSplits ? (distanceUnit === 'mi' ? 'Mile' : 'Km') : 'Laps'}
                </button>
                {showLapsTab && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={splitsViewMode === 'LAPS'}
                    data-testid="splits-tab-laps"
                    onClick={() => setSplitsViewMode('LAPS')}
                    className={`mr-tab-item text-[11px] font-mono cursor-pointer ${
                      splitsViewMode === 'LAPS'
                        ? 'mr-tab-item-active'
                        : 'text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    Laps ({lapSplits.length})
                  </button>
                )}
                {splits.length >= 2 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={splitsViewMode === 'HALVES'}
                    onClick={() => setSplitsViewMode('HALVES')}
                    className={`mr-tab-item text-[11px] font-mono cursor-pointer ${
                      splitsViewMode === 'HALVES'
                        ? 'mr-tab-item-active'
                        : 'text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    Halves
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-ap-muted dark:text-ap-muted-dark">
            {avgPaceStr && <strong className="text-ap-ink dark:text-ap-chalk">{avgPaceStr}</strong>}
            {hrSparkPoints && (
              <svg width="72" height="16" viewBox="0 0 84 18" aria-label="Split HR Trend">
                <path d={hrSparkPoints.path} fill="none" stroke="#DC2626" strokeWidth="1.7" />
              </svg>
            )}
          </div>
        </div>

        {pacingSummary?.firstHalfPaceSecsKm && pacingSummary.secondHalfPaceSecsKm && (
          <div className="text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark flex flex-wrap gap-x-2">
            <strong
              className={
                pacingSummary.pacingVerdict === 'Negative Split'
                  ? 'ap-ink-emerald'
                  : pacingSummary.pacingVerdict === 'Positive Fade'
                    ? 'ap-text-brand'
                    : 'text-ap-ink dark:text-ap-chalk'
              }
            >
              {pacingSummary.pacingVerdict} (
              {pacingSummary.pacingDeltaPct != null
                ? `${pacingSummary.pacingDeltaPct > 0 ? '+' : ''}${pacingSummary.pacingDeltaPct}%`
                : '0%'}
              )
            </strong>
            <span>
              · 1st{' '}
              {formatPace(pacingSummary.firstHalfPaceSecsKm, distanceUnit).replace(/\/(mi|km)/, '')}{' '}
              → 2nd{' '}
              {formatPace(pacingSummary.secondHalfPaceSecsKm, distanceUnit).replace(/\/(mi|km)/, '')}
            </span>
            {pacingSummary.paceCvPct != null && <span>· CV {pacingSummary.paceCvPct}%</span>}
          </div>
        )}
      </div>

      {/* Zero-Clipping Responsive Aligned Table Container */}
      <div className="mr-scroll-track max-h-[320px] overflow-y-auto overflow-x-hidden">
        <div className="w-full divide-y divide-[var(--ap-card-border)]">
          {/* Sticky Aligned Column Headers */}
          <div className="sticky top-0 z-10 px-2.5 py-1.5 bg-ap-paper dark:bg-ap-asphalt border-b border-[var(--ap-card-border)] grid grid-cols-[36px_46px_minmax(56px,1fr)_44px_30px] sm:grid-cols-[44px_46px_minmax(52px,1fr)_52px_46px_34px_30px] items-center gap-1 text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
            <span>#</span>
            <span>{hasPace ? 'PACE' : 'TIME'}</span>
            <span className="text-center">SLOWER ← → FAST</span>
            <span className="text-right">{hasElev ? 'ELEV' : hasPower ? 'PWR' : 'GAP'}</span>
            <span className="hidden sm:block text-right">{hasPace ? 'GAP' : 'PWR'}</span>
            <span className="hidden sm:block text-right">{hasEf ? 'EF' : 'CAD'}</span>
            <span className="text-right">HR</span>
          </div>

          {displayedSplits.map((sp) => {
            const rowModeKey = `${splitsViewMode}-${sp.index}`;
            const isSelected =
              splitsViewMode === 'ALL'
                ? selectedSplitIdx === sp.index
                : selectedModeKey === rowModeKey;
            const isScrubHighlighted = activeSplitIdxAtScrub === sp.index;
            const pct = hasPace ? sp.paceDeltaPct : -sp.powerDeltaPct;
            const magPct = Math.min(48, Math.max(4, (Math.abs(pct) / maxAbsPct) * 48));
            const isFaster = sp.tone === 'FASTER' || pct < -0.5;
            const netElevDisplay =
              distanceUnit === 'mi'
                ? Math.round(sp.netElevMeters * 3.28084)
                : Math.round(sp.netElevMeters);

            return (
              <button
                key={`${splitsViewMode}-${sp.index}-${sp.label}`}
                type="button"
                data-testid={splitsViewMode === 'ALL' ? `split-row-${sp.index}` : undefined}
                aria-pressed={isSelected}
                onMouseEnter={() => onHoverSplit?.(sp)}
                onMouseLeave={() => onHoverSplit?.(null)}
                onClick={() => {
                  const nextSel = !isSelected;
                  setSelectedModeKey(nextSel ? rowModeKey : null);
                  onSelectSplit(nextSel ? sp : null);
                }}
                className={`w-full min-h-[44px] sm:min-h-[32px] px-2.5 py-1.5 grid grid-cols-[36px_46px_minmax(56px,1fr)_44px_30px] sm:grid-cols-[44px_46px_minmax(52px,1fr)_52px_46px_34px_30px] items-center gap-1 text-left text-[11px] font-mono tabular-nums cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#B83A24]/[0.1] border-l-2 border-l-[#B83A24]'
                    : isScrubHighlighted
                      ? 'bg-black/[0.04] dark:bg-white/[0.06] border-l-2 border-l-[#D97706]'
                      : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                }`}
              >
                <span className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                  {sp.label}
                </span>

                <span className="font-bold text-ap-ink dark:text-ap-chalk leading-tight">
                  {sp.paceSecsPerKm
                    ? formatPace(sp.paceSecsPerKm, distanceUnit).replace(/\/(mi|km)/, '')
                    : formatStopwatch(sp.durationSecs)}
                  {hasPace && sp.gapSecsPerKm && sp.paceSecsPerKm && Math.abs(sp.gapSecsPerKm - sp.paceSecsPerKm) >= 3 && (
                    <span className="block sm:hidden text-[10px] font-normal text-ap-muted dark:text-ap-muted-dark">
                      G {formatPace(sp.gapSecsPerKm, distanceUnit).replace(/\/(mi|km)/, '')}
                    </span>
                  )}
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

                <span className="text-right text-ap-secondary dark:text-ap-chalk/85 whitespace-nowrap">
                  {hasElev ? (
                    netElevDisplay === 0 ? (
                      '0'
                    ) : (
                      <span className={netElevDisplay > 0 ? 'ap-text-brand' : 'ap-ink-emerald'}>
                        {netElevDisplay > 0 ? '▲' : '▼'}
                        {Math.abs(netElevDisplay)}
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

                <span className="hidden sm:block text-right text-ap-muted dark:text-ap-muted-dark">
                  {hasPace && sp.gapSecsPerKm
                    ? formatPace(sp.gapSecsPerKm, distanceUnit).replace(/\/(mi|km)/, '')
                    : sp.avgPower != null
                      ? `${sp.avgPower}W`
                      : '—'}
                </span>

                <span className="hidden sm:block text-right text-ap-muted dark:text-ap-muted-dark">
                  {hasEf && sp.splitEf != null ? sp.splitEf.toFixed(2) : sp.avgCadence ?? '—'}
                </span>

                <span className="text-right font-semibold text-ap-ink dark:text-ap-chalk">
                  {sp.avgHr ?? '—'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
