import React, { Suspense, useEffect, useMemo, useState } from 'react';
import type { AthleteProfile, DistanceUnit, UnifiedActivity } from '../../../types';
import { formatStopwatch } from '../../../utils/formatters';
import { InteractiveRouteMap } from '../activityLazyViews';
import {
  formatSplitPaceForUnit,
  shouldDefaultToSplitsPane,
  type SplitDisplayUnit,
  type StudioIntervalRow,
  type StudioIntervalSummary,
  type StudioPhysiologySummary,
  type TimingProvenanceBadge,
} from './studioTelemetryMath';

export interface StudioModeAwareRightPaneProps {
  activity: UnifiedActivity;
  intervalSummary: StudioIntervalSummary;
  physiology: StudioPhysiologySummary;
  provenance: TimingProvenanceBadge;
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  splitUnit: SplitDisplayUnit;
  selectedIntervalId: string | null;
  onSelectInterval: (id: string | null) => void;
  activeStreamIndex: number | null;
  isNonOwnerView?: boolean;
  isMinorSafeguarded?: boolean;
  hideGpsForPrivacy?: boolean;
}

export const StudioModeAwareRightPane: React.FC<StudioModeAwareRightPaneProps> = ({
  activity,
  intervalSummary,
  physiology,
  provenance,
  athleteProfile,
  distanceUnit,
  splitUnit,
  selectedIntervalId,
  onSelectInterval,
  activeStreamIndex,
  isNonOwnerView = false,
  isMinorSafeguarded = false,
  hideGpsForPrivacy = false,
}) => {
  const defaultToSplits = shouldDefaultToSplitsPane(
    activity,
    provenance,
    physiology.hasGpsRoute && !hideGpsForPrivacy
  );

  const [paneMode, setPaneMode] = useState<'SPLITS' | 'OVAL' | 'MAP'>(() =>
    defaultToSplits ? 'SPLITS' : 'MAP'
  );

  useEffect(() => {
    setPaneMode(defaultToSplits ? 'SPLITS' : 'MAP');
  }, [activity.id, defaultToSplits]);

  // Analyze splits for pacing progression bar chart & CV%
  const splitAnalytics = useMemo(() => {
    const source =
      intervalSummary.workRows.length >= 2
        ? intervalSummary.workRows
        : intervalSummary.rows.slice(0, 12);
    const valid = source.filter((r) => r.paceSecsPerKm && r.paceSecsPerKm > 0);
    if (valid.length === 0) {
      return {
        bars: [] as Array<{ row: StudioIntervalRow; pace: number; deltaPct: number; faster: boolean }>,
        targetPace: intervalSummary.targetPaceSecsPerKm || athleteProfile?.thresholdPaceSecsPerKm || 235,
        firstHalfLabel: '—',
        bestSlowLabel: '—',
        benchmarkLabel: '—',
      };
    }

    const paces = valid.map((r) => r.paceSecsPerKm!);
    const avgPace = paces.reduce((a, b) => a + b, 0) / paces.length;
    const targetPace = intervalSummary.targetPaceSecsPerKm || avgPace;
    const mid = Math.max(1, Math.floor(valid.length / 2));
    const firstHalfAvg = paces.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
    const secondHalfSlice = paces.slice(mid);
    const secondHalfAvg =
      secondHalfSlice.length > 0
        ? secondHalfSlice.reduce((a, b) => a + b, 0) / secondHalfSlice.length
        : firstHalfAvg;
    const halfDelta = secondHalfAvg - firstHalfAvg;

    const minP = Math.min(...paces);
    const maxP = Math.max(...paces);
    const variance = paces.reduce((s, p) => s + (p - avgPace) ** 2, 0) / paces.length;
    const cvPct = avgPace > 0 ? (Math.sqrt(variance) / avgPace) * 100 : 0;

    const bars = valid.map((row) => {
      const pace = row.paceSecsPerKm!;
      const deltaPct = targetPace > 0 ? ((targetPace - pace) / targetPace) * 100 : 0;
      return {
        row,
        pace,
        deltaPct,
        faster: pace <= targetPace + 1,
      };
    });

    const thPace = athleteProfile?.thresholdPaceSecsPerKm;
    const benchDelta = thPace ? Math.round(avgPace - thPace) : null;

    return {
      bars,
      targetPace,
      firstHalfLabel:
        valid.length >= 2
          ? `${formatSplitPaceForUnit(firstHalfAvg, splitUnit)} / ${formatSplitPaceForUnit(secondHalfAvg, splitUnit)} (${halfDelta <= -1 ? `${halfDelta.toFixed(1)}s Neg` : halfDelta >= 1 ? `+${halfDelta.toFixed(1)}s Pos` : 'Even'})`
          : 'Single split',
      bestSlowLabel: `${formatSplitPaceForUnit(minP, splitUnit)} / ${formatSplitPaceForUnit(maxP, splitUnit)} (CV ${cvPct.toFixed(1)}%)`,
      benchmarkLabel:
        benchDelta != null
          ? `${benchDelta <= 0 ? `${benchDelta}s faster` : `+${benchDelta}s slower`} vs LT2`
          : formatSplitPaceForUnit(avgPace, splitUnit),
    };
  }, [intervalSummary, athleteProfile?.thresholdPaceSecsPerKm, splitUnit]);

  const canShowMap = physiology.hasGpsRoute && !hideGpsForPrivacy;
  // Strava API Sec 5.3: never render Strava segment PRs to non-owners
  const visibleSegments = useMemo(() => {
    if (isNonOwnerView && provenance.isStrava) return [];
    return Array.isArray(activity.segmentEfforts) ? activity.segmentEfforts.slice(0, 3) : [];
  }, [activity.segmentEfforts, isNonOwnerView, provenance.isStrava]);

  return (
    <div
      data-testid="studio-pane-right"
      className="flex flex-col min-w-0 min-h-0 h-full bg-[var(--mr-wb-surface)]"
    >
      <div className="mr-wb-pane-hdr shrink-0">
        <span className="mr-wb-pane-title truncate">
          {paneMode === 'MAP'
            ? 'Route & Segments'
            : paneMode === 'OVAL'
              ? '400m Oval Visualizer'
              : 'Split Progression'}
        </span>
        <div
          role="tablist"
          aria-label="Right pane mode"
          className="inline-flex items-center rounded border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-surface)] p-0.5"
        >
          <button
            type="button"
            role="tab"
            data-testid="studio-right-mode-splits"
            aria-selected={paneMode === 'SPLITS'}
            onClick={() => setPaneMode('SPLITS')}
            className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-bold cursor-pointer ${
              paneMode === 'SPLITS'
                ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                : 'text-ap-muted hover:text-ap-ink dark:hover:text-ap-chalk'
            }`}
          >
            Splits
          </button>
          <button
            type="button"
            role="tab"
            data-testid="studio-right-mode-oval"
            aria-selected={paneMode === 'OVAL'}
            onClick={() => setPaneMode('OVAL')}
            className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-bold cursor-pointer ${
              paneMode === 'OVAL'
                ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                : 'text-ap-muted hover:text-ap-ink dark:hover:text-ap-chalk'
            }`}
          >
            Oval
          </button>
          {canShowMap && (
            <button
              type="button"
              role="tab"
              data-testid="studio-right-mode-map"
              aria-selected={paneMode === 'MAP'}
              onClick={() => setPaneMode('MAP')}
              className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-bold cursor-pointer ${
                paneMode === 'MAP'
                  ? 'bg-[#121413] text-[#F6F3EC] dark:bg-[#F6F3EC] dark:text-[#121413]'
                  : 'text-ap-muted hover:text-ap-ink dark:hover:text-ap-chalk'
              }`}
            >
              Map
            </button>
          )}
        </div>
      </div>

      {/* Mode 1: Split Progression & Pacing Comparator (Default for Track, FAT, Stopwatch, Indoor, Masked GPS) */}
      {paneMode === 'SPLITS' && (
        <div
          data-testid="studio-splits-progression-view"
          className="flex-1 min-h-0 flex flex-col overflow-y-auto overscroll-contain p-2.5 gap-2"
        >
          {hideGpsForPrivacy && (
            <div className="px-2 py-1 rounded border border-[#1E4D36]/30 bg-[#1E4D36]/8 text-[11px] font-mono text-[#1E4D36] dark:text-[#34D399]">
              SafeSport GPS Privacy Active · Showing split pacing profile
            </div>
          )}

          {provenance.isTrackOrRace && canShowMap && (
            <div className="px-2 py-1 rounded border border-[var(--mr-wb-hairline)] bg-[var(--mr-wb-inset)] text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
              Track GPS drift bypassed — splits locked to oval cadence
            </div>
          )}

          <div className="flex-1 min-h-[120px] flex flex-col justify-end">
            <div className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark flex items-center justify-between mb-1">
              <span>REP / LAP PACE VS TARGET</span>
              <span className="font-bold text-ap-ink dark:text-ap-chalk">
                Target {formatSplitPaceForUnit(splitAnalytics.targetPace, splitUnit)}
              </span>
            </div>

            {splitAnalytics.bars.length > 0 ? (
              <svg
                viewBox="0 0 320 128"
                className="w-full h-[126px] block"
                role="img"
                aria-label="Lap split progression against target pace"
              >
                {/* Dashed Even-Split / Target Pace Line */}
                <line
                  x1="6"
                  x2="314"
                  y1="62"
                  y2="62"
                  stroke="var(--mr-wb-pine)"
                  strokeWidth="1.2"
                  strokeDasharray="4,3"
                />
                {splitAnalytics.bars.map((b, i) => {
                  const slotW = 304 / Math.max(1, splitAnalytics.bars.length);
                  const bw = Math.max(10, Math.min(34, slotW - 6));
                  const x = 8 + i * slotW + (slotW - bw) / 2;
                  const barH = Math.max(18, Math.min(96, 62 + b.deltaPct * 3.5));
                  const y = 110 - barH;
                  const isSel = selectedIntervalId === b.row.id;
                  return (
                    <g
                      key={b.row.id}
                      onClick={() => onSelectInterval(isSel ? null : b.row.id)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={x}
                        y={y}
                        width={bw}
                        height={barH}
                        rx="2"
                        fill={
                          isSel
                            ? '#D8FF2A'
                            : b.faster
                              ? 'var(--mr-wb-pine)'
                              : 'var(--mr-wb-clay)'
                        }
                        opacity={isSel ? 1 : 0.88}
                      />
                      <text
                        x={x + bw / 2}
                        y={Math.max(11, y - 3)}
                        textAnchor="middle"
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="8.5"
                        fontWeight="700"
                        fill="currentColor"
                      >
                        {formatSplitPaceForUnit(b.pace, splitUnit)}
                      </text>
                      <text
                        x={x + bw / 2}
                        y="123"
                        textAnchor="middle"
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="8.5"
                        fill="currentColor"
                        opacity="0.65"
                      >
                        {i + 1}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : (
              <div className="text-[11px] font-mono text-ap-muted py-6 text-center border border-dashed border-[var(--mr-wb-hairline)] rounded">
                No discrete splits available for this activity
              </div>
            )}
          </div>

          {/* 3 Dense Monospace Pacing Summary Rows */}
          <div className="border-t border-[var(--mr-wb-hairline)] pt-2 space-y-1 font-mono text-[11px] tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ap-muted dark:text-ap-muted-dark">1st / 2nd Half</span>
              <strong className="text-right truncate">{splitAnalytics.firstHalfLabel}</strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ap-muted dark:text-ap-muted-dark">Best / Slow &amp; CV</span>
              <strong className="text-right truncate">{splitAnalytics.bestSlowLabel}</strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ap-muted dark:text-ap-muted-dark">Benchmark Δ</span>
              <strong className="text-right text-[#1E4D36] dark:text-[#34D399] truncate">
                {splitAnalytics.benchmarkLabel}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* Mode 2: 400m Oval Track Visualizer */}
      {paneMode === 'OVAL' && (
        <div
          data-testid="studio-oval-visualizer"
          className="flex-1 min-h-0 flex flex-col justify-between p-2.5 gap-2 overflow-y-auto overscroll-contain"
        >
          <svg
            viewBox="0 0 320 165"
            className="w-full h-[145px] block"
            role="img"
            aria-label="400 meter track oval pacing overview"
          >
            <rect width="320" height="165" rx="6" fill="#181B1A" />
            <rect
              x="24"
              y="22"
              width="272"
              height="121"
              rx="60"
              fill="#1E4D36"
              stroke="#B83A24"
              strokeWidth="16"
            />
            <rect
              x="24"
              y="22"
              width="272"
              height="121"
              rx="60"
              fill="none"
              stroke="rgba(246,243,236,0.45)"
              strokeWidth="1"
              strokeDasharray="4,4"
            />
            <line x1="215" y1="135" x2="215" y2="152" stroke="#D8FF2A" strokeWidth="2.5" />
            <text
              x="160"
              y="76"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
              fontSize="13"
              fontWeight="800"
              fill="#F6F3EC"
            >
              {formatSplitPaceForUnit(
                intervalSummary.workAvgPaceSecsPerKm || activity.avgPaceSecsPerKm,
                '400m'
              )}{' '}
              / 400m
            </text>
            <text
              x="160"
              y="96"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
              fontSize="10"
              fill="#D8FF2A"
            >
              {intervalSummary.workRows.length > 0
                ? `${intervalSummary.workRows.length} WORK REPS · ${Math.round(intervalSummary.workTotalDistanceMeters)}m`
                : `${Math.round(activity.distanceMeters || 0)}m TOTAL`}
            </text>
          </svg>
          <div className="border-t border-[var(--mr-wb-hairline)] pt-2 font-mono text-[11px] flex items-center justify-between">
            <span className="text-ap-muted dark:text-ap-muted-dark">Facility</span>
            <strong>{activity.subType === 'Track' ? '400m Outdoor Oval' : 'Standard Track Reference'}</strong>
          </div>
        </div>
      )}

      {/* Mode 3: Interactive GPS Route Map + Owner-Only Segment PRs */}
      {paneMode === 'MAP' && canShowMap && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-[155px] relative overflow-hidden bg-[#1A1D1C]">
            <Suspense
              fallback={
                <div className="w-full h-full flex items-center justify-center text-[11px] font-mono text-[#F6F3EC]/70">
                  Loading GPS route...
                </div>
              }
            >
              <InteractiveRouteMap
                mode="SINGLE"
                activity={activity}
                distanceUnit={distanceUnit}
                activeStreamIndex={activeStreamIndex}
                heightClass="h-full min-h-[155px]"
                compact
                hideSatellite={Boolean(isNonOwnerView && isMinorSafeguarded)}
              />
            </Suspense>
          </div>

          {visibleSegments.length > 0 && (
            <div className="shrink-0 px-2.5 py-1.5 border-t border-[var(--mr-wb-hairline)] font-mono text-[11px] space-y-0.5 bg-[var(--mr-wb-surface)]">
              {visibleSegments.map((seg) => (
                <div key={seg.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">★ {seg.name}</span>
                  <strong className="shrink-0 text-[#B83A24] dark:text-[#E05238]">
                    {formatStopwatch(seg.elapsedTimeSecs)}
                    {seg.prRank === 1 ? ' (PR)' : seg.prRank ? ` (#${seg.prRank})` : ''}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
