import React, { useMemo, useState } from 'react';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import {
  buildRepeatedSegmentsFromActivities,
  type RepeatedSegmentSummary,
} from '../SegmentEffortOverTimeChart';
import type {
  Context90dPoint,
  Prior90DayContextResult,
} from '../../physiology/workoutReviewAndProgressEngine';
import { formatDistance, formatPace, formatStopwatch } from '../../utils/formatters';

export interface InlineSegmentsAndContextPanelProps {
  activity: UnifiedActivity;
  allActivities: UnifiedActivity[];
  context90d: Prior90DayContextResult;
  distanceUnit: DistanceUnit;
  onOpenActivityById?: (activityId: string) => void;
  onCompareWithActivityId?: (activityId: string) => void;
  onSelectSegmentWindow?: (startTimeSecs: number, endTimeSecs: number) => void;
}

export const InlineSegmentsAndContextPanel: React.FC<InlineSegmentsAndContextPanelProps> = ({
  activity,
  allActivities,
  context90d,
  distanceUnit,
  onOpenActivityById,
  onCompareWithActivityId,
  onSelectSegmentWindow,
}) => {
  const [ctxMetric, setCtxMetric] = useState<'LOAD' | 'PACE' | 'DIST' | 'HR'>('LOAD');
  const [selectedDotId, setSelectedDotId] = useState<string | null>(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(
    () => activity.segmentEfforts?.[0]?.segmentId ?? null
  );
  const [selectedSegEffortActId, setSelectedSegEffortActId] = useState<string | null>(null);

  const repeatedBySegId = useMemo(() => {
    const map = new Map<string, RepeatedSegmentSummary>();
    for (const seg of buildRepeatedSegmentsFromActivities(allActivities)) {
      map.set(seg.segmentId, seg);
    }
    return map;
  }, [allActivities]);

  const sortedSegments = useMemo(() => {
    return [...(activity.segmentEfforts || [])].sort((a, b) => {
      const ra = a.prRank || 99;
      const rb = b.prRank || 99;
      if (ra !== rb) return ra - rb;
      return (b.distanceMeters || 0) - (a.distanceMeters || 0);
    });
  }, [activity.segmentEfforts]);

  const selectedSegmentSummary = selectedSegmentId
    ? repeatedBySegId.get(String(selectedSegmentId)) || null
    : null;

  const selectedDot: Context90dPoint | null = useMemo(
    () => context90d.points90d.find((p) => p.activityId === selectedDotId) || null,
    [context90d.points90d, selectedDotId]
  );

  // Build 90-day SVG dot coordinates (every dot interactive!)
  const dotSeries = useMemo(() => {
    const pts = context90d.points90d;
    if (pts.length === 0) return { items: [], meanY: 32 };
    const vals = pts.map((p) => {
      if (ctxMetric === 'PACE') return p.paceSecsPerKm ? -p.paceSecsPerKm : -400; // faster higher
      if (ctxMetric === 'DIST') return p.distanceMeters;
      if (ctxMetric === 'HR') return p.avgHr;
      return p.trainingLoad;
    });
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(1, maxV - minV);
    const W = 280;
    const H = 64;
    const pX = 10;
    const pY = 10;
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const meanY = pY + (1 - (avg - minV) / span) * (H - pY * 2);

    const items = pts.map((pt, idx) => {
      const val = vals[idx];
      const x = pX + (idx / Math.max(1, pts.length - 1)) * (W - pX * 2);
      const y = pY + (1 - (val - minV) / span) * (H - pY * 2);
      return { pt, x, y };
    });

    return { items, meanY };
  }, [context90d.points90d, ctxMetric]);

  return (
    <div className="space-y-2.5">
      {/* 1. Trailing 90-Day Context + Clickable Similar-Distance History */}
      <div
        data-testid="prior-90d-context-panel"
        className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] p-3 space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-mono font-bold text-ap-ink dark:text-ap-chalk">
            {context90d.similarRank && context90d.similarTotal >= 2
              ? `#${context90d.similarRank} fastest of ${context90d.similarTotal} similar`
              : `Trailing 90d (${context90d.points90d.length} sessions)`}
          </div>
          <div className="inline-flex rounded-md p-0.5 ap-card-inset text-[10px] font-mono font-bold">
            {(
              [
                ['LOAD', 'Load'],
                ['PACE', 'Pace'],
                ['DIST', 'Dist'],
                ['HR', 'HR'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                data-testid={`ctx90-metric-${k.toLowerCase()}`}
                onClick={() => setCtxMetric(k)}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  ctxMetric === k
                    ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {dotSeries.items.length > 0 && (
          <svg
            viewBox="0 0 280 64"
            className="w-full h-[64px] block rounded-lg ap-card-inset"
            aria-label="Trailing 90-day sessions"
          >
            <line
              x1="10"
              y1={dotSeries.meanY}
              x2="270"
              y2={dotSeries.meanY}
              stroke="currentColor"
              strokeOpacity="0.2"
              strokeDasharray="3 3"
            />
            {dotSeries.items.map(({ pt, x, y }) => {
              const isSelected = selectedDotId === pt.activityId;
              return (
                <g key={pt.activityId}>
                  {/* Enlarged invisible hit circle for easy mobile tapping */}
                  <circle
                    cx={x}
                    cy={y}
                    r="10"
                    fill="transparent"
                    className="cursor-pointer"
                    data-testid={`ctx90-dot-${pt.activityId}`}
                    onClick={() => setSelectedDotId(isSelected ? null : pt.activityId)}
                  >
                    <title>{`${pt.name} (${pt.date}) · ${Math.round(pt.trainingLoad)} TSS`}</title>
                  </circle>
                  <circle
                    cx={x}
                    cy={y}
                    r={pt.isCurrent ? 5.5 : isSelected ? 5 : 3.2}
                    fill={pt.isCurrent ? '#B83A24' : isSelected ? '#1E4D36' : '#57544D'}
                    stroke={pt.isCurrent ? '#D8FF2A' : isSelected ? '#D8FF2A' : 'none'}
                    strokeWidth={pt.isCurrent || isSelected ? 2 : 0}
                    className="pointer-events-none"
                  />
                </g>
              );
            })}
          </svg>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-ap-muted dark:text-ap-muted-dark">
          <span>
            90d Avg: {context90d.avgLoad90d} TSS
            {context90d.avgPaceSecsPerKm90d
              ? ` · ${formatPace(context90d.avgPaceSecsPerKm90d, distanceUnit)}`
              : ''}
            {context90d.avgHr90d ? ` · ${context90d.avgHr90d} bpm` : ''}
          </span>
          <span>Tap any dot to open or compare</span>
        </div>

        {/* Selected Dot Action Bar */}
        {selectedDot && (
          <div
            data-testid="ctx90-selected-dot-bar"
            className="rounded-lg border border-[var(--ap-card-border)] bg-[#FAF8F4] dark:bg-[#1A1D1B] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="min-w-0">
              <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                {selectedDot.name}
              </div>
              <div className="font-mono text-[10.5px] text-ap-muted dark:text-ap-muted-dark">
                {selectedDot.date} · {formatDistance(selectedDot.distanceMeters, distanceUnit, 1)} ·{' '}
                {selectedDot.paceSecsPerKm
                  ? formatPace(selectedDot.paceSecsPerKm, distanceUnit)
                  : formatStopwatch(selectedDot.movingTimeSecs)}{' '}
                · {selectedDot.trainingLoad} TSS
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onOpenActivityById && !selectedDot.isCurrent && (
                <button
                  type="button"
                  data-testid="ctx90-dot-open-btn"
                  onClick={() => onOpenActivityById(selectedDot.activityId)}
                  className="min-h-[34px] px-2.5 py-1 rounded-md border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-semibold text-xs text-ap-ink dark:text-ap-chalk cursor-pointer"
                >
                  Open Run
                </button>
              )}
              {onCompareWithActivityId && !selectedDot.isCurrent && (
                <button
                  type="button"
                  data-testid="ctx90-dot-compare-btn"
                  onClick={() => onCompareWithActivityId(selectedDot.activityId)}
                  className="min-h-[34px] px-2.5 py-1 rounded-md bg-[#B83A24] text-white font-bold text-xs cursor-pointer"
                >
                  Compare
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2. Inline Segments & Historical Segment Effort Comparison */}
      {sortedSegments.length > 0 && (
        <div
          data-testid="post-session-segments"
          className="rounded-xl border border-[var(--ap-card-border)] bg-white dark:bg-[#141715] overflow-hidden"
        >
          <div className="px-3 py-1.5 bg-[#EDE9DF] dark:bg-[#1C201E] border-b border-[var(--ap-card-border)] flex items-center justify-between gap-2 text-[10.5px] font-mono font-bold text-ap-muted dark:text-ap-muted-dark">
            <span>SEGMENTS ({sortedSegments.length})</span>
            <span>TAP FOR HISTORICAL EFFORTS</span>
          </div>

          <div className="max-h-[168px] overflow-y-auto divide-y divide-[var(--ap-card-border)]">
            {sortedSegments.map((seg) => {
              const sid = String(seg.segmentId);
              const history = repeatedBySegId.get(sid);
              const isSelected = String(selectedSegmentId) === sid;
              const badge =
                seg.prRank === 1
                  ? 'PR'
                  : seg.prRank === 2
                    ? '2nd'
                    : seg.prRank === 3
                      ? '3rd'
                      : history
                        ? `${history.efforts.length}×`
                        : '—';

              return (
                <button
                  key={seg.id || `${sid}-${seg.elapsedTimeSecs}`}
                  type="button"
                  data-testid={`review-segment-row-${sid}`}
                  onClick={() => {
                    setSelectedSegmentId(isSelected ? null : sid);
                    setSelectedSegEffortActId(null);
                    if (!isSelected && seg.startTimeSecs != null && seg.endTimeSecs != null) {
                      onSelectSegmentWindow?.(seg.startTimeSecs, seg.endTimeSecs);
                    }
                  }}
                  className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-xs cursor-pointer ${
                    isSelected
                      ? 'bg-[#FDF0ED] dark:bg-[#B83A24]/15'
                      : 'hover:bg-[#FAF8F4] dark:hover:bg-[#1F2421]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-extrabold shrink-0 ${
                        seg.prRank === 1 ? 'bg-[#D8FF2A] text-[#121413]' : 'ap-card-inset text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      {badge}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                        {seg.name}
                      </div>
                      <div className="font-mono text-[10px] text-ap-muted dark:text-ap-muted-dark">
                        {formatDistance(seg.distanceMeters, distanceUnit, 2)} ·{' '}
                        {seg.averageGradePct >= 0 ? `+${seg.averageGradePct}%` : `${seg.averageGradePct}%`}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-right shrink-0">
                    <div className="font-bold text-ap-ink dark:text-ap-chalk">
                      {formatStopwatch(seg.elapsedTimeSecs)}
                    </div>
                    <div className="text-[10px] text-ap-muted dark:text-ap-muted-dark">
                      {seg.avgWatts
                        ? `${Math.round(seg.avgWatts)} W`
                        : seg.avgPaceSecsPerKm
                          ? formatPace(seg.avgPaceSecsPerKm, distanceUnit)
                          : seg.avgHr
                            ? `${Math.round(seg.avgHr)} bpm`
                            : ''}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Historical Segment Progression Dots + Click-to-Compare */}
          {selectedSegmentSummary && selectedSegmentSummary.efforts.length >= 2 && (
            <div
              data-testid="segment-historical-trend-box"
              className="p-2.5 border-t border-[var(--ap-card-border)] bg-[#FAF8F4] dark:bg-[#1A1D1B] space-y-1.5"
            >
              <div className="flex items-center justify-between text-[10.5px] font-mono">
                <strong className="text-ap-ink dark:text-ap-chalk truncate">
                  {selectedSegmentSummary.name} · {selectedSegmentSummary.efforts.length} attempts
                </strong>
                <span className="text-[#1E4D36] dark:text-[#86EFAC] font-bold">
                  PR {formatStopwatch(selectedSegmentSummary.prElapsedTimeSecs)}
                </span>
              </div>

              {(() => {
                const effs = selectedSegmentSummary.efforts;
                const times = effs.map((e) => e.elapsedTimeSecs);
                const minT = Math.min(...times) - 2;
                const maxT = Math.max(...times) + 2;
                const span = Math.max(1, maxT - minT);
                const W = 280;
                const H = 48;
                const pX = 10;
                const pY = 8;

                return (
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[48px] block rounded-md ap-card-inset">
                    <path
                      d={effs
                        .map((e, idx) => {
                          const x = pX + (idx / Math.max(1, effs.length - 1)) * (W - pX * 2);
                          // Faster time plotted HIGHER
                          const y = pY + ((e.elapsedTimeSecs - minT) / span) * (H - pY * 2);
                          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(' ')}
                      fill="none"
                      stroke="#1E4D36"
                      strokeWidth="1.6"
                    />
                    {effs.map((e, idx) => {
                      const x = pX + (idx / Math.max(1, effs.length - 1)) * (W - pX * 2);
                      const y = pY + ((e.elapsedTimeSecs - minT) / span) * (H - pY * 2);
                      const isCur = e.activityId === activity.id;
                      return (
                        <g key={e.effortId}>
                          <circle
                            cx={x}
                            cy={y}
                            r="9"
                            fill="transparent"
                            className="cursor-pointer"
                            onClick={() => setSelectedSegEffortActId(e.activityId)}
                          />
                          <circle
                            cx={x}
                            cy={y}
                            r={isCur || e.prRank === 1 ? 4.5 : 3.2}
                            fill={e.prRank === 1 ? '#D8FF2A' : isCur ? '#B83A24' : '#1E4D36'}
                            stroke="#121413"
                            strokeWidth="1.2"
                            className="pointer-events-none"
                          />
                        </g>
                      );
                    })}
                  </svg>
                );
              })()}

              {(() => {
                const picked =
                  selectedSegmentSummary.efforts.find(
                    (e) => e.activityId === selectedSegEffortActId
                  ) ||
                  selectedSegmentSummary.efforts.find((e) => e.activityId !== activity.id) ||
                  null;
                if (!picked) return null;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono">
                    <span className="text-ap-muted dark:text-ap-muted-dark truncate">
                      {picked.date} · {formatStopwatch(picked.elapsedTimeSecs)} ({picked.activityName})
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenActivityById && picked.activityId !== activity.id && (
                        <button
                          type="button"
                          onClick={() => onOpenActivityById(picked.activityId)}
                          className="px-2 py-0.5 rounded border border-[var(--ap-card-border)] bg-white dark:bg-ap-carbon font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
                        >
                          Open
                        </button>
                      )}
                      {onCompareWithActivityId && picked.activityId !== activity.id && (
                        <button
                          type="button"
                          onClick={() => onCompareWithActivityId(picked.activityId)}
                          className="px-2 py-0.5 rounded bg-[#B83A24] text-white font-bold cursor-pointer"
                        >
                          Compare
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
