import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import type { CompareCandidateEntry } from '../../physiology/workoutReviewAndProgressEngine';
import { formatDistance, formatPace } from '../../utils/formatters';

export interface ScrollableComparisonTimelineProps {
  activity: UnifiedActivity;
  candidates: CompareCandidateEntry[];
  selectedCompareId: string;
  onSelectCompareId: (id: string) => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  distanceUnit: DistanceUnit;
}

type TimelineFilter = 'ALL' | 'SIMILAR' | 'SEGMENT';

export const ScrollableComparisonTimeline: React.FC<ScrollableComparisonTimelineProps> = ({
  activity,
  candidates,
  selectedCompareId,
  onSelectCompareId,
  onSelectActivity,
  distanceUnit,
}) => {
  const [filter, setFilter] = useState<TimelineFilter>('ALL');
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPanLeft, setCanPanLeft] = useState(false);
  const [canPanRight, setCanPanRight] = useState(false);

  const actSegIds = useMemo(
    () => new Set((activity.segmentEfforts || []).map((s) => String(s.segmentId))),
    [activity.segmentEfforts]
  );

  const filteredCandidates = useMemo(() => {
    if (filter === 'SIMILAR') {
      const dist = activity.distanceMeters || 0;
      return candidates.filter((c) => {
        if (c.badge === 'PR Similar' || c.badge === 'Recent Similar') return true;
        if (dist <= 300) return false;
        const d = c.activity.distanceMeters || 0;
        return d >= dist * 0.78 && d <= dist * 1.22;
      });
    }
    if (filter === 'SEGMENT') {
      return candidates.filter(
        (c) =>
          c.badge === 'Shared Segment' ||
          (c.activity.segmentEfforts || []).some((s) => actSegIds.has(String(s.segmentId)))
      );
    }
    return candidates;
  }, [candidates, filter, activity.distanceMeters, actSegIds]);

  const syncScrollBounds = useCallback(() => {
    const el = trackRef.current;
    if (!el) {
      setCanPanLeft(false);
      setCanPanRight(false);
      return;
    }
    setCanPanLeft(el.scrollLeft > 4);
    setCanPanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    syncScrollBounds();
    const el = trackRef.current;
    if (!el) return;
    el.addEventListener('scroll', syncScrollBounds, { passive: true });
    window.addEventListener('resize', syncScrollBounds);
    return () => {
      el.removeEventListener('scroll', syncScrollBounds);
      window.removeEventListener('resize', syncScrollBounds);
    };
  }, [syncScrollBounds, filteredCandidates.length]);

  const paceA =
    activity.avgPaceSecsPerKm ||
    (activity.distanceMeters > 50 && activity.movingTimeSecs > 0
      ? Math.round(activity.movingTimeSecs / (activity.distanceMeters / 1000))
      : null);

  const unitMult = distanceUnit === 'mi' ? 1.609344 : 1;

  const panTrack = (dir: -1 | 1) => {
    trackRef.current?.scrollBy({ left: dir * 260, behavior: 'smooth' });
  };

  return (
    <div
      data-testid="inline-compare-selector-bar"
      className="mr-telemetry-sheet border border-[var(--ap-card-border)]"
    >
      {/* Header Toolbar */}
      <div className="px-3 py-2 border-b border-[var(--ap-card-border)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-ap-ink dark:text-ap-chalk">
            Baseline Timeline
          </span>
          <div role="tablist" aria-label="Filter baseline workouts" className="mr-tab-rail">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'ALL'}
              onClick={() => setFilter('ALL')}
              className={`mr-tab-item min-h-[44px] sm:min-h-[30px] text-xs font-mono cursor-pointer ${
                filter === 'ALL' ? 'mr-tab-item-active' : 'text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              All ({candidates.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'SIMILAR'}
              onClick={() => setFilter('SIMILAR')}
              className={`mr-tab-item min-h-[44px] sm:min-h-[30px] text-xs font-mono cursor-pointer ${
                filter === 'SIMILAR'
                  ? 'mr-tab-item-active'
                  : 'text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              Similar Dist
            </button>
            {actSegIds.size > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'SEGMENT'}
                onClick={() => setFilter('SEGMENT')}
                className={`mr-tab-item min-h-[44px] sm:min-h-[30px] text-xs font-mono cursor-pointer ${
                  filter === 'SEGMENT'
                    ? 'mr-tab-item-active'
                    : 'text-ap-muted dark:text-ap-muted-dark'
                }`}
              >
                Shared Seg
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <select
            aria-label="Choose comparison activity"
            value={selectedCompareId}
            onChange={(e) => onSelectCompareId(e.target.value)}
            className="min-h-[44px] sm:min-h-[30px] max-w-[190px] sm:max-w-[230px] rounded border border-[var(--ap-card-border)] bg-ap-paper dark:bg-ap-asphalt px-2 py-1 text-xs font-mono text-ap-ink dark:text-ap-chalk cursor-pointer"
          >
            {candidates.map((c) => (
              <option key={c.activity.id} value={c.activity.id}>
                [{c.badge}] {(c.activity.startDateLocal || '').slice(0, 10)} · {c.activity.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!canPanLeft}
            aria-label="Scroll baseline workouts left"
            onClick={() => panTrack(-1)}
            className="min-h-[44px] min-w-[44px] sm:min-h-[30px] sm:min-w-[30px] rounded border border-[var(--ap-card-border)] bg-ap-paper dark:bg-ap-asphalt text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk hover:border-ap-ink/40 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            ‹
          </button>
          <button
            type="button"
            disabled={!canPanRight}
            aria-label="Scroll baseline workouts right"
            onClick={() => panTrack(1)}
            className="min-h-[44px] min-w-[44px] sm:min-h-[30px] sm:min-w-[30px] rounded border border-[var(--ap-card-border)] bg-ap-paper dark:bg-ap-asphalt text-xs font-mono font-bold text-ap-ink dark:text-ap-chalk hover:border-ap-ink/40 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            ›
          </button>
        </div>
      </div>

      {/* Horizontal Scrollable Clean Selection Surfaces */}
      <div
        ref={trackRef}
        data-testid="compare-timeline-track"
        className="mr-scroll-track flex items-stretch gap-2.5 overflow-x-auto snap-x snap-mandatory px-3 py-2.5"
      >
        {filteredCandidates.length === 0 ? (
          <div className="py-3 px-2 text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
            No baseline sessions match this filter. Switch to All ({candidates.length}).
          </div>
        ) : (
          filteredCandidates.map((c) => {
            const b = c.activity;
            const active = b.id === selectedCompareId;
            const has1Hz = Boolean(b.streams?.time && b.streams.time.length >= 10);
            const paceB =
              b.avgPaceSecsPerKm ||
              (b.distanceMeters > 50 && b.movingTimeSecs > 0
                ? Math.round(b.movingTimeSecs / (b.distanceMeters / 1000))
                : null);
            const paceDeltaUnit =
              paceA != null && paceB != null ? Math.round((paceA - paceB) * unitMult) : null;
            const tssDelta = Math.round((activity.trainingLoad || 0) - (b.trainingLoad || 0));

            return (
              <div
                key={b.id}
                data-testid={`compare-card-${b.id}`}
                className={`snap-start shrink-0 w-[236px] sm:w-[248px] border border-t-2 transition-colors flex flex-col justify-between ${
                  active
                    ? 'border-[var(--ap-card-border)] border-t-[#B83A24] bg-[#B83A24]/[0.05] dark:border-t-[#F07A65] dark:bg-[#B83A24]/[0.14]'
                    : 'border-[var(--ap-card-border)] border-t-transparent bg-ap-paper/75 dark:bg-ap-asphalt/60 hover:border-ap-ink/35'
                }`}
              >
                {/* Quiet Un-truncated Date Meta + Open Link */}
                <div className="px-2.5 pt-2 flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="text-ap-muted dark:text-ap-muted-dark tabular-nums whitespace-nowrap">
                    {(b.startDateLocal || '').slice(0, 10)}
                    {has1Hz ? ' · 1Hz' : ''}
                  </span>
                  {onSelectActivity && (
                    <button
                      type="button"
                      onClick={() => onSelectActivity(b)}
                      className="min-h-[44px] sm:min-h-[28px] px-1 text-[11px] font-mono font-semibold text-ap-muted dark:text-ap-muted-dark hover:text-ap-clay dark:hover:text-[#F07A65] hover:underline shrink-0 cursor-pointer"
                    >
                      Open ↗
                    </button>
                  )}
                </div>

                {/* Single Clean Interactive Selection Surface */}
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectCompareId(b.id)}
                  className="w-full min-h-[44px] px-2.5 pt-0.5 pb-2.5 text-left space-y-1.5 cursor-pointer"
                >
                  <div>
                    <div className="font-bold text-xs text-ap-ink dark:text-ap-chalk truncate">
                      {b.name}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-bold uppercase tracking-wider mt-0.5">
                      <span
                        className={
                          c.badge === 'PR Similar'
                            ? 'ap-ink-emerald'
                            : c.badge === 'Shared Segment'
                              ? 'ap-text-brand'
                              : 'text-ap-muted dark:text-ap-muted-dark'
                        }
                      >
                        {c.badge === 'Shared Segment' ? 'SHARED SEG' : c.badge}
                      </span>
                      {active && <span className="ap-text-brand">ACTIVE</span>}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1 font-mono tabular-nums text-[11px]">
                    <div>
                      <span className="block text-ap-muted dark:text-ap-muted-dark">Dist</span>
                      <span className="font-bold text-ap-ink dark:text-ap-chalk">
                        {formatDistance(b.distanceMeters || 0, distanceUnit, 1)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-ap-muted dark:text-ap-muted-dark">Pace</span>
                      <span className="font-bold text-ap-ink dark:text-ap-chalk">
                        {paceB
                          ? formatPace(paceB, distanceUnit).replace(/\/(mi|km)/, '')
                          : `${Math.round(b.avgPower || 0)}W`}
                      </span>
                    </div>
                    <div>
                      <span className="block text-ap-muted dark:text-ap-muted-dark">Δ vs A</span>
                      <span
                        className={`font-bold ${
                          paceDeltaUnit == null
                            ? 'text-ap-muted dark:text-ap-muted-dark'
                            : paceDeltaUnit <= 0
                              ? 'ap-ink-emerald'
                              : 'ap-text-brand'
                        }`}
                      >
                        {paceDeltaUnit == null
                          ? `${tssDelta >= 0 ? '+' : ''}${tssDelta} TSS`
                          : `${paceDeltaUnit <= 0 ? '' : '+'}${paceDeltaUnit}s/${distanceUnit}`}
                      </span>
                    </div>
                  </div>
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
