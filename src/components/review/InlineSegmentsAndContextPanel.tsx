import React, { useEffect, useMemo, useRef, useState } from 'react';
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

  const ctxScrollRef = useRef<HTMLDivElement | null>(null);
  const dotElRefs = useRef<Record<string, SVGCircleElement | null>>({});

  useEffect(() => {
    setSelectedDotId(null);
    setSelectedSegmentId(activity.segmentEfforts?.[0]?.segmentId ?? null);
    setSelectedSegEffortActId(null);
  }, [activity.id]);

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

  // Dynamically sized scrollable 90-day SVG dot series with Y-axis ticks & polyline
  const dotSeries = useMemo(() => {
    const pts = context90d.points90d;
    const W = Math.max(320, pts.length * 30);
    const H = 90;
    const pX = 14;
    const pT = 10;
    const pB = 20;
    const plotH = H - pT - pB;

    if (pts.length === 0) {
      return { W, H, pX, pT, plotH, items: [], meanY: pT + plotH / 2, path: '', maxTick: '', minTick: '' };
    }

    const rawVals = pts.map((p) => {
      if (ctxMetric === 'PACE') return p.paceSecsPerKm && p.paceSecsPerKm > 0 ? p.paceSecsPerKm : null;
      if (ctxMetric === 'DIST') return p.distanceMeters;
      if (ctxMetric === 'HR') return p.avgHr > 0 ? p.avgHr : null;
      return p.trainingLoad;
    });

    const validPlotVals = rawVals
      .map((v) => (v == null ? null : ctxMetric === 'PACE' ? -v : v))
      .filter((v): v is number => v != null && Number.isFinite(v));

    const minV = validPlotVals.length ? Math.min(...validPlotVals) : 0;
    const maxV = validPlotVals.length ? Math.max(...validPlotVals) : 100;
    const span = Math.max(1, maxV - minV);
    const avg = validPlotVals.length
      ? validPlotVals.reduce((a, b) => a + b, 0) / validPlotVals.length
      : (minV + maxV) / 2;
    const meanY = pT + (1 - (avg - minV) / span) * plotH;

    const items = pts.map((pt, idx) => {
      const rv = rawVals[idx];
      const pv = rv == null ? avg : ctxMetric === 'PACE' ? -rv : rv;
      const x =
        pts.length === 1
          ? W / 2
          : pX + (idx / Math.max(1, pts.length - 1)) * (W - pX * 2);
      const y = pT + (1 - (pv - minV) / span) * plotH;
      return { pt, x, y };
    });

    const path = items
      .map((it, idx) => `${idx === 0 ? 'M' : 'L'}${it.x.toFixed(1)},${it.y.toFixed(1)}`)
      .join(' ');

    const formatTick = (pv: number): string => {
      if (ctxMetric === 'PACE') return formatPace(Math.round(-pv), distanceUnit).replace(/\/(mi|km)/, '');
      if (ctxMetric === 'DIST') return formatDistance(pv, distanceUnit, 1).replace(/\s*(mi|km)/, '');
      if (ctxMetric === 'HR') return `${Math.round(pv)}`;
      return `${Math.round(pv)}`;
    };

    return {
      W,
      H,
      pX,
      pT,
      plotH,
      items,
      meanY,
      path,
      maxTick: formatTick(maxV),
      minTick: formatTick(minV),
    };
  }, [context90d.points90d, ctxMetric, distanceUnit]);

  // Auto-scroll horizontal 90d track so current run is framed comfortably on initial load
  useEffect(() => {
    const el = ctxScrollRef.current;
    if (!el || dotSeries.items.length === 0) return;
    const curItem = dotSeries.items.find((it) => it.pt.isCurrent) || dotSeries.items[dotSeries.items.length - 1];
    if (curItem && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = Math.max(0, curItem.x - el.clientWidth * 0.65);
    }
  }, [activity.id, dotSeries.items.length]);

  const handleStepContextDot = (dir: -1 | 1) => {
    const pts = context90d.points90d;
    if (pts.length === 0) return;
    const curIdx = selectedDotId
      ? pts.findIndex((p) => p.activityId === selectedDotId)
      : pts.findIndex((p) => p.isCurrent);
    const start = curIdx >= 0 ? curIdx : pts.length - 1;
    const nextIdx = Math.max(0, Math.min(pts.length - 1, start + dir));
    setSelectedDotId(pts[nextIdx].activityId);
  };

  useEffect(() => {
    if (!selectedDotId) return;
    dotElRefs.current[selectedDotId]?.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
    });
  }, [selectedDotId]);

  return (
    <div className="space-y-3">
      {/* 1. Scrollable Trailing 90-Day Context + Clickable Similar-Distance History */}
      <div
        data-testid="prior-90d-context-panel"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            handleStepContextDot(-1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            handleStepContextDot(1);
          }
        }}
        className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-3 space-y-2 focus:outline-none focus:border-[#B83A24]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-[var(--ap-card-border)]">
          <div className="text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk">
            {context90d.similarRank && context90d.similarTotal >= 2
              ? `#${context90d.similarRank} fastest of ${context90d.similarTotal} similar`
              : `Trailing 90d (${context90d.points90d.length} sessions)`}
          </div>
          <div className="mr-detent-bank text-[11px] font-mono">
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
                aria-pressed={ctxMetric === k}
                data-testid={`ctx90-metric-${k.toLowerCase()}`}
                onClick={() => setCtxMetric(k)}
                className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2.5 cursor-pointer"
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Pinned Y-Axis Rail + Horizontally Scrollable 90d Track */}
        {dotSeries.items.length > 0 && (
          <div className="flex items-stretch gap-1">
            <div className="w-10 shrink-0 flex flex-col justify-between py-1 pb-4 text-right text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark select-none">
              <span>{dotSeries.maxTick}</span>
              <span>{dotSeries.minTick}</span>
            </div>

            <div
              ref={ctxScrollRef}
              className="mr-scroll-track flex-1 overflow-x-auto border-l border-[var(--ap-card-border)]"
            >
              <svg
                width={dotSeries.W}
                height={dotSeries.H}
                viewBox={`0 0 ${dotSeries.W} ${dotSeries.H}`}
                className="block"
                aria-label="Trailing 90-day sessions"
              >
                <line
                  x1={dotSeries.pX}
                  y1={dotSeries.meanY}
                  x2={dotSeries.W - dotSeries.pX}
                  y2={dotSeries.meanY}
                  stroke="currentColor"
                  strokeOpacity="0.22"
                  strokeDasharray="3 3"
                />
                {dotSeries.path && (
                  <path
                    d={dotSeries.path}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity="0.25"
                    strokeWidth="1.5"
                  />
                )}
                {dotSeries.items.map(({ pt, x, y }, idx) => {
                  const isSelected = selectedDotId === pt.activityId;
                  const showTick =
                    idx === 0 ||
                    idx === dotSeries.items.length - 1 ||
                    idx % Math.max(2, Math.floor(dotSeries.items.length / 4)) === 0;
                  return (
                    <g key={pt.activityId}>
                      {(pt.isCurrent || isSelected) && (
                        <circle
                          cx={x}
                          cy={y}
                          r={8}
                          fill="none"
                          stroke={pt.isCurrent ? '#B83A24' : '#1E4D36'}
                          strokeWidth={1.3}
                          strokeOpacity={0.55}
                          className="pointer-events-none"
                        />
                      )}
                      <circle
                        ref={(el) => {
                          dotElRefs.current[pt.activityId] = el;
                        }}
                        cx={x}
                        cy={y}
                        r="14"
                        fill="transparent"
                        tabIndex={0}
                        role="button"
                        aria-label={`${pt.name} (${pt.date}) · ${Math.round(pt.trainingLoad)} TSS`}
                        className="cursor-pointer focus:outline-none"
                        data-testid={`ctx90-dot-${pt.activityId}`}
                        onClick={() => setSelectedDotId(isSelected ? null : pt.activityId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedDotId(isSelected ? null : pt.activityId);
                          }
                        }}
                      >
                        <title>{`${pt.name} (${pt.date}) · ${Math.round(pt.trainingLoad)} TSS`}</title>
                      </circle>
                      <circle
                        cx={x}
                        cy={y}
                        r={pt.isCurrent ? 5.5 : isSelected ? 5.2 : 3.5}
                        fill={pt.isCurrent ? '#B83A24' : isSelected ? '#1E4D36' : '#57544D'}
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                        className="pointer-events-none"
                      />
                      {showTick && (
                        <text
                          x={x}
                          y={dotSeries.H - 4}
                          fontSize="11"
                          textAnchor={
                            idx === 0
                              ? 'start'
                              : idx === dotSeries.items.length - 1
                                ? 'end'
                                : 'middle'
                          }
                          className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums pointer-events-none"
                        >
                          {pt.date.slice(5)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
          <span>
            90d Avg: {context90d.avgLoad90d} TSS
            {context90d.avgPaceSecsPerKm90d
              ? ` · ${formatPace(context90d.avgPaceSecsPerKm90d, distanceUnit)}`
              : ''}
            {context90d.avgHr90d ? ` · ${context90d.avgHr90d} bpm` : ''}
          </span>
          <span>Tap dot or ←/→ keys to compare</span>
        </div>

        {/* Selected Dot Action Bar */}
        {selectedDot && (
          <div
            data-testid="ctx90-selected-dot-bar"
            className="border-t border-[var(--ap-card-border)] pt-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="min-w-0">
              <div className="font-bold text-ap-ink dark:text-ap-chalk truncate">
                {selectedDot.name}
              </div>
              <div className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark tabular-nums">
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
                  className="min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded border border-[var(--ap-card-border)] font-semibold text-xs text-ap-ink dark:text-ap-chalk hover:border-ap-ink/40 cursor-pointer"
                >
                  Open Run
                </button>
              )}
              {onCompareWithActivityId && !selectedDot.isCurrent && (
                <button
                  type="button"
                  data-testid="ctx90-dot-compare-btn"
                  onClick={() => onCompareWithActivityId(selectedDot.activityId)}
                  className="min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded bg-[#B83A24] text-white font-bold text-xs cursor-pointer"
                >
                  Compare
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2. Inline Segments & Scrollable Historical Segment Effort Progression */}
      {sortedSegments.length > 0 && (
        <div
          data-testid="post-session-segments"
          className="mr-telemetry-sheet border border-[var(--ap-card-border)] overflow-hidden"
        >
          <div className="px-3 py-2 border-b border-[var(--ap-card-border)] flex items-center justify-between gap-2 text-[11px] font-mono font-bold text-ap-muted dark:text-ap-muted-dark">
            <span>SEGMENTS ({sortedSegments.length})</span>
            <span>Tap for history</span>
          </div>

          <div className="max-h-[180px] overflow-y-auto divide-y divide-[var(--ap-card-border)]">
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
                  className={`w-full min-h-[44px] sm:min-h-[34px] px-3 py-1.5 flex items-center justify-between gap-2 text-left text-xs cursor-pointer ${
                    isSelected
                      ? 'bg-[#B83A24]/[0.08] border-l-2 border-l-[#B83A24]'
                      : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[11px] font-extrabold shrink-0 ${
                        seg.prRank === 1
                          ? 'border border-[#1E4D36]/45 text-[#1E4D36] dark:border-[#86EFAC]/45 dark:text-[#86EFAC]'
                          : 'border border-[var(--ap-card-border)] text-ap-ink dark:text-ap-chalk'
                      }`}
                    >
                      {badge}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                        {seg.name}
                      </div>
                      <div className="font-mono text-[11px] text-ap-muted dark:text-ap-muted-dark tabular-nums">
                        {formatDistance(seg.distanceMeters, distanceUnit, 2)} ·{' '}
                        {seg.averageGradePct >= 0
                          ? `+${seg.averageGradePct}%`
                          : `${seg.averageGradePct}%`}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-right shrink-0">
                    <div className="font-bold text-ap-ink dark:text-ap-chalk">
                      {formatStopwatch(seg.elapsedTimeSecs)}
                    </div>
                    <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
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

          {/* Scrollable Historical Segment Progression */}
          {selectedSegmentSummary && selectedSegmentSummary.efforts.length >= 2 && (
            <div
              data-testid="segment-historical-trend-box"
              className="p-2.5 border-t border-[var(--ap-card-border)] space-y-1.5"
            >
              <div className="flex items-center justify-between text-[11px] font-mono">
                <strong className="text-ap-ink dark:text-ap-chalk truncate">
                  {selectedSegmentSummary.name} · {selectedSegmentSummary.efforts.length} attempts
                </strong>
                <span className="ap-ink-emerald font-bold">
                  PR {formatStopwatch(selectedSegmentSummary.prElapsedTimeSecs)}
                </span>
              </div>

              {(() => {
                const effs = selectedSegmentSummary.efforts;
                const times = effs.map((e) => e.elapsedTimeSecs);
                const minT = Math.min(...times) - 2;
                const maxT = Math.max(...times) + 2;
                const span = Math.max(1, maxT - minT);
                const W = Math.max(320, effs.length * 42);
                const H = 68;
                const pX = 14;
                const pT = 8;
                const pB = 18;
                const plotH = H - pT - pB;

                return (
                  <div className="flex items-stretch gap-1">
                    <div className="w-10 shrink-0 flex flex-col justify-between py-1 pb-4 text-right text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark select-none">
                      <span>{formatStopwatch(minT + 2)}</span>
                      <span>{formatStopwatch(maxT - 2)}</span>
                    </div>
                    <div className="mr-scroll-track flex-1 overflow-x-auto border-l border-[var(--ap-card-border)]">
                      <svg
                        width={W}
                        height={H}
                        viewBox={`0 0 ${W} ${H}`}
                        className="block"
                      >
                        <path
                          d={effs
                            .map((e, idx) => {
                              const x =
                                effs.length === 1
                                  ? W / 2
                                  : pX + (idx / Math.max(1, effs.length - 1)) * (W - pX * 2);
                              const y = pT + ((e.elapsedTimeSecs - minT) / span) * plotH;
                              return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                            })
                            .join(' ')}
                          fill="none"
                          className="stroke-[#1E4D36] dark:stroke-[#86EFAC]"
                          strokeWidth="1.8"
                        />
                        {effs.map((e, idx) => {
                          const x =
                            effs.length === 1
                              ? W / 2
                              : pX + (idx / Math.max(1, effs.length - 1)) * (W - pX * 2);
                          const y = pT + ((e.elapsedTimeSecs - minT) / span) * plotH;
                          const isCur = e.activityId === activity.id;
                          return (
                            <g key={e.effortId}>
                              <circle
                                cx={x}
                                cy={y}
                                r="13"
                                fill="transparent"
                                tabIndex={0}
                                role="button"
                                aria-label={`${e.activityName} (${e.date}) · ${formatStopwatch(e.elapsedTimeSecs)}`}
                                className="cursor-pointer focus:outline-none"
                                onClick={() => setSelectedSegEffortActId(e.activityId)}
                                onKeyDown={(evt) => {
                                  if (evt.key === 'Enter' || evt.key === ' ') {
                                    evt.preventDefault();
                                    setSelectedSegEffortActId(e.activityId);
                                  }
                                }}
                              />
                              <circle
                                cx={x}
                                cy={y}
                                r={isCur || e.prRank === 1 ? 4.8 : 3.5}
                                fill={e.prRank === 1 ? '#1E4D36' : isCur ? '#B83A24' : '#57544D'}
                                stroke="#FFFFFF"
                                strokeWidth="1.5"
                                className="pointer-events-none"
                              />
                              <text
                                x={x}
                                y={H - 4}
                                fontSize="11"
                                textAnchor="middle"
                                className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums pointer-events-none"
                              >
                                {e.date.slice(5)}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                );
              })()}

              {(() => {
                const picked =
                  selectedSegmentSummary.efforts.find(
                    (e) => e.activityId === selectedSegEffortActId
                  ) ||
                  [...selectedSegmentSummary.efforts]
                    .filter((e) => e.activityId !== activity.id)
                    .sort((a, b) => a.elapsedTimeSecs - b.elapsedTimeSecs)[0] ||
                  null;
                if (!picked) return null;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono pt-1">
                    <span className="text-ap-muted dark:text-ap-muted-dark truncate">
                      {picked.date} · {formatStopwatch(picked.elapsedTimeSecs)} ({picked.activityName})
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenActivityById && picked.activityId !== activity.id && (
                        <button
                          type="button"
                          onClick={() => onOpenActivityById(picked.activityId)}
                          className="min-h-[44px] sm:min-h-[28px] px-2.5 py-1 rounded border border-[var(--ap-card-border)] font-bold text-ap-ink dark:text-ap-chalk cursor-pointer"
                        >
                          Open
                        </button>
                      )}
                      {onCompareWithActivityId && picked.activityId !== activity.id && (
                        <button
                          type="button"
                          onClick={() => onCompareWithActivityId(picked.activityId)}
                          className="min-h-[44px] sm:min-h-[28px] px-2.5 py-1 rounded bg-[#B83A24] text-white font-bold cursor-pointer"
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
