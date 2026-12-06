import React, { Suspense, useMemo, useState } from 'react';
import { InteractiveRouteMap } from '../activities/activityLazyViews';
import { buildActivityZoneRows } from './TodayPostSessionCard';
import { computeSessionPacingAndPeaks } from '../../physiology/workoutReviewAndProgressEngine';
import { formatDistance, formatDuration, formatPace, formatStopwatch } from '../../utils/formatters';
import type { AthleteProfile, DistanceUnit, UnifiedActivity } from '../../types';

interface TodayLatestActivityCardProps {
  activity: UnifiedActivity;
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  onOpenPostSession: () => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onOpenCompare?: () => void;
}

export const TodayLatestActivityCard: React.FC<TodayLatestActivityCardProps> = ({
  activity,
  athleteProfile,
  distanceUnit,
  onOpenPostSession,
  onSelectActivity,
  onOpenCompare,
}) => {
  const [zoneTab, setZoneTab] = useState<'HR' | 'PACE' | 'POWER'>('HR');
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);

  const hasMapRoute =
    (Array.isArray(activity.routeLatLngs) && activity.routeLatLngs.length >= 2) ||
    Boolean(activity.summaryPolyline);
  const hasDistance = (activity.distanceMeters || 0) > 10;
  const hasPowerZones =
    Array.isArray(activity.zoneSecs?.power) && activity.zoneSecs.power.some((s) => s > 0);
  const availableZoneTabs: Array<'HR' | 'PACE' | 'POWER'> = hasDistance
    ? ['HR', 'PACE', 'POWER']
    : hasPowerZones
      ? ['HR', 'POWER']
      : ['HR'];
  const activeZoneTab = availableZoneTabs.includes(zoneTab) ? zoneTab : 'HR';
  const activityTypeLabel = activity.subType || activity.sportCategory;

  const zoneRows = useMemo(
    () => buildActivityZoneRows(activity, activeZoneTab, athleteProfile, distanceUnit),
    [activity, activeZoneTab, athleteProfile, distanceUnit]
  );

  const pacingPeek = useMemo(
    () => computeSessionPacingAndPeaks(activity, distanceUnit, athleteProfile || undefined),
    [activity, distanceUnit, athleteProfile]
  );

  const topSegments = useMemo(() => {
    const segs = activity.segmentEfforts || [];
    return [...segs].sort((a, b) => (a.prRank || 99) - (b.prRank || 99)).slice(0, 3);
  }, [activity]);

  const elevDisplay =
    distanceUnit === 'mi'
      ? `+${Math.round((activity.elevationGainMeters || 0) * 3.28084)} ft`
      : `+${Math.round(activity.elevationGainMeters || 0)} m`;

  const paceOrSpeed =
    activity.sportCategory === 'Running' && activity.avgPaceSecsPerKm
      ? formatPace(activity.avgPaceSecsPerKm, distanceUnit)
      : activity.movingTimeSecs > 0 && activity.distanceMeters > 0
        ? distanceUnit === 'mi'
          ? `${((activity.distanceMeters / 1609.344) / (activity.movingTimeSecs / 3600)).toFixed(1)} mph`
          : `${((activity.distanceMeters / 1000) / (activity.movingTimeSecs / 3600)).toFixed(1)} km/h`
        : '—';

  const gapDisplay =
    activity.sportCategory === 'Running' && activity.gapPaceSecsPerKm
      ? formatPace(activity.gapPaceSecsPerKm, distanceUnit)
      : null;

  const hasCalories = typeof activity.calories === 'number' && activity.calories > 0;

  return (
    <section
      data-testid="today-last-run-strip"
      className="mr-telemetry-sheet border border-[var(--ap-card-border)] p-4 sm:p-5 flex flex-col justify-between gap-3.5 h-full"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--ap-card-border)]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="font-display font-bold uppercase tracking-[-0.015em] text-xl sm:text-2xl text-ap-ink dark:text-ap-chalk truncate">
              {activity.name}
            </h2>
            <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark tabular-nums">
              {(activity.startDateLocal || '').slice(0, 10)}
              {(!hasMapRoute || activity.sportCategory !== 'Running') &&
                ` · ${activityTypeLabel}${activity.environment === 'INDOOR' ? ' · Indoor' : ''}`}
              {activity.quickLog?.rpe ? ` · RPE ${activity.quickLog.rpe}/10` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenPostSession}
            className="min-h-[44px] sm:min-h-[30px] text-xs font-mono font-bold ap-text-brand hover:underline underline-offset-4 cursor-pointer"
          >
            Session Studio →
          </button>
          {(onOpenCompare || onSelectActivity) && (
            <div className="mr-detent-bank inline-flex text-xs font-mono shrink-0">
              {onOpenCompare && (
                <button
                  type="button"
                  onClick={onOpenCompare}
                  className="mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 cursor-pointer"
                >
                  Compare
                </button>
              )}
              {onSelectActivity && (
                <button
                  type="button"
                  data-testid="today-last-run-inspect-btn"
                  onClick={() => onSelectActivity(activity)}
                  className="mr-detent-btn min-h-[44px] sm:min-h-[30px] px-2.5 cursor-pointer"
                >
                  Inspect
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Hairline Ruled KPI Broadsheet */}
      {hasDistance ? (
        <div className="mr-hairline-kpi-strip grid grid-cols-3 sm:grid-cols-6 font-mono tabular-nums text-xs">
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Distance</div>
            <div className="font-display font-extrabold text-2xl sm:text-[26px] leading-none tracking-tight text-ap-ink dark:text-ap-chalk mt-1">
              {formatDistance(activity.distanceMeters || 0, distanceUnit, 2)}
            </div>
          </div>
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Time</div>
            <div className="font-display font-extrabold text-2xl sm:text-[26px] leading-none tracking-tight text-ap-ink dark:text-ap-chalk mt-1">
              {formatDuration(activity.movingTimeSecs || 0)}
            </div>
          </div>
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">
              {activity.sportCategory === 'Cycling' ? 'Speed' : 'Pace'}
            </div>
            <div className="font-display font-extrabold text-2xl sm:text-[26px] leading-none tracking-tight text-ap-ink dark:text-ap-chalk mt-1">
              {paceOrSpeed}
            </div>
            {gapDisplay && (
              <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark mt-0.5">
                GAP {gapDisplay}
              </div>
            )}
          </div>
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Elev</div>
            <div className="font-display font-extrabold text-2xl sm:text-[26px] leading-none tracking-tight text-ap-ink dark:text-ap-chalk mt-1">
              {elevDisplay}
            </div>
          </div>
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">HR / Max</div>
            <div className="font-display font-extrabold text-2xl sm:text-[26px] leading-none tracking-tight text-ap-ink dark:text-ap-chalk mt-1">
              {activity.avgHr || '—'}/{activity.maxHr || '—'}
            </div>
          </div>
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Load / Drift</div>
            <div className="font-display font-extrabold text-2xl sm:text-[26px] leading-none tracking-tight text-ap-ink dark:text-ap-chalk mt-1">
              {Math.round(activity.trainingLoad || 0)} TSS
            </div>
            <div className="text-[11px] ap-ink-emerald mt-0.5">
              {typeof activity.aerobicDecouplingPct === 'number'
                ? `${activity.aerobicDecouplingPct.toFixed(1)}%`
                : 'Coupled'}
            </div>
          </div>
        </div>
      ) : (
        <div className="mr-hairline-kpi-strip grid grid-cols-2 sm:grid-cols-4 font-mono tabular-nums text-xs">
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Time</div>
            <div className="font-extrabold text-lg sm:text-xl leading-none text-ap-ink dark:text-ap-chalk mt-1">
              {formatDuration(activity.movingTimeSecs || 0)}
            </div>
          </div>
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Load</div>
            <div className="font-extrabold text-lg sm:text-xl leading-none text-ap-ink dark:text-ap-chalk mt-1">
              {Math.round(activity.trainingLoad || 0)} TSS
            </div>
          </div>
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">Avg HR</div>
            <div className="font-extrabold text-lg sm:text-xl leading-none text-ap-ink dark:text-ap-chalk mt-1">
              {activity.avgHr ? `${Math.round(activity.avgHr)} bpm` : '—'}
            </div>
          </div>
          <div className="mr-hairline-kpi-cell px-2.5 py-2">
            <div className="font-sans text-[11px] text-ap-muted dark:text-ap-muted-dark">
              {hasCalories ? 'Calories' : 'Max HR'}
            </div>
            <div className="font-extrabold text-lg sm:text-xl leading-none text-ap-ink dark:text-ap-chalk mt-1">
              {hasCalories
                ? `${Math.round(activity.calories!)} kcal`
                : activity.maxHr
                  ? `${Math.round(activity.maxHr)} bpm`
                  : '—'}
            </div>
          </div>
        </div>
      )}

      {/* Telemetry Body: Left = Balanced Map + Segments; Right = Intensity Zones + Pacing Diagnostics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start flex-1">
        {hasMapRoute && (
          <div className="lg:col-span-5 flex flex-col gap-3">
            <div className="aspect-[4/3] w-full overflow-hidden border border-[var(--ap-card-border)]">
              <Suspense
                fallback={
                  <div className="w-full h-full flex items-center justify-center text-xs font-mono text-ap-muted">
                    Loading route…
                  </div>
                }
              >
                <InteractiveRouteMap
                  mode="SINGLE"
                  compact
                  activity={activity}
                  distanceUnit={distanceUnit}
                  selectedSegmentId={selectedSegId}
                  onSelectSegmentId={setSelectedSegId}
                  heightClass="h-full"
                />
              </Suspense>
            </div>

            {topSegments.length > 0 && (
              <div className="pt-2 border-t border-[var(--ap-card-border)] space-y-1 text-xs">
                <div className="flex items-center justify-between font-mono">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                    Top Segments
                  </span>
                  {(activity.segmentEfforts?.length || 0) > 3 && (
                    <button
                      type="button"
                      onClick={onOpenPostSession}
                      className="min-h-[44px] sm:min-h-[24px] px-1 underline ap-text-brand cursor-pointer"
                    >
                      All {activity.segmentEfforts?.length}
                    </button>
                  )}
                </div>
                <div className="divide-y divide-[var(--ap-card-border)]">
                  {topSegments.map((seg) => {
                    const isPr = seg.prRank === 1;
                    return (
                      <button
                        key={seg.id || `${seg.segmentId}-${seg.elapsedTimeSecs}`}
                        type="button"
                        onClick={() =>
                          setSelectedSegId(selectedSegId === seg.segmentId ? null : seg.segmentId)
                        }
                        className="w-full min-h-[44px] sm:min-h-[28px] py-1 flex items-center justify-between gap-2 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <span
                            className={`w-6 text-left font-mono text-[11px] font-extrabold shrink-0 ${
                              isPr ? 'ap-text-brand' : 'text-ap-muted dark:text-ap-muted-dark'
                            }`}
                          >
                            {isPr ? 'PR' : seg.prRank ? `#${seg.prRank}` : '—'}
                          </span>
                          <span className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                            {seg.name}
                          </span>
                        </span>
                        <span className="font-mono font-bold tabular-nums text-ap-ink dark:text-ap-chalk shrink-0">
                          {formatStopwatch(seg.elapsedTimeSecs)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div
          className={`${hasMapRoute ? 'lg:col-span-7' : 'lg:col-span-12'} flex flex-col gap-3`}
        >
          {/* Zones Panel */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--ap-card-border)] pb-1">
              <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk">
                {availableZoneTabs.length > 1 ? 'Intensity Zones' : 'HR Zones'}
              </span>
              {availableZoneTabs.length > 1 && (
                <div className="mr-tab-rail">
                  {availableZoneTabs.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setZoneTab(t)}
                      className={`mr-tab-item text-xs font-mono cursor-pointer ${
                        activeZoneTab === t
                          ? 'mr-tab-item-active'
                          : 'text-ap-muted dark:text-ap-muted-dark'
                      }`}
                    >
                      {t === 'HR' ? 'HR' : t === 'PACE' ? 'Pace' : 'Power'}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1.5 text-xs">
              {zoneRows.length === 0 ? (
                <div className="py-3 text-center text-xs text-ap-muted dark:text-ap-muted-dark">
                  No {activeZoneTab === 'HR' ? 'heart-rate' : activeZoneTab === 'PACE' ? 'pace' : 'power'} zone stream recorded.
                </div>
              ) : (
                zoneRows.map((r) => (
                  <div key={r.z} className="space-y-1">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="text-ap-ink dark:text-ap-chalk">
                        <strong>{r.z}</strong>{' '}
                        <span className="text-ap-muted dark:text-ap-muted-dark">{r.range}</span>
                      </span>
                      <span className="font-bold text-ap-ink dark:text-ap-chalk">
                        {r.mins}{' '}
                        <span className="font-normal text-ap-muted dark:text-ap-muted-dark">
                          {r.pct}%
                        </span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full overflow-hidden bg-stone-200/70 dark:bg-white/10">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(r.pct > 0 ? 3 : 0, Math.min(100, r.pct))}%`,
                          backgroundColor: r.color,
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Pacing & Peaks Compact Diagnostic Line (Balances column density cleanly) */}
          {(pacingPeek.pacingVerdict || pacingPeek.peakEfforts.length > 0) && (
            <div className="pt-2 border-t border-[var(--ap-card-border)] text-[11px] font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {pacingPeek.pacingVerdict && (
                <strong className="text-ap-ink dark:text-ap-chalk">
                  {pacingPeek.pacingVerdict}
                  {pacingPeek.firstHalfPaceSecsKm && pacingPeek.secondHalfPaceSecsKm
                    ? ` (${formatPace(pacingPeek.firstHalfPaceSecsKm, distanceUnit).replace(/\/(mi|km)/, '')} → ${formatPace(pacingPeek.secondHalfPaceSecsKm, distanceUnit).replace(/\/(mi|km)/, '')})`
                    : ''}
                </strong>
              )}
              {pacingPeek.peakEfforts.slice(0, 2).map((pk) => (
                <span key={pk.durationSecs}>
                  · {pk.label.replace(' Peak', '')}: <strong className="text-ap-ink dark:text-ap-chalk">{pk.valueDisplay}</strong>
                </span>
              ))}
            </div>
          )}

          {/* Hairline Segments Fallback when Activity Has No Map */}
          {!hasMapRoute && topSegments.length > 0 && (
            <div className="pt-2 border-t border-[var(--ap-card-border)] space-y-1 text-xs">
              <div className="flex items-center justify-between font-mono">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
                  Top Segments
                </span>
                {(activity.segmentEfforts?.length || 0) > 3 && (
                  <button
                    type="button"
                    onClick={onOpenPostSession}
                    className="min-h-[44px] sm:min-h-[24px] px-1 underline ap-text-brand cursor-pointer"
                  >
                    All {activity.segmentEfforts?.length}
                  </button>
                )}
              </div>
              <div className="divide-y divide-[var(--ap-card-border)]">
                {topSegments.map((seg) => {
                  const isPr = seg.prRank === 1;
                  return (
                    <button
                      key={seg.id || `${seg.segmentId}-${seg.elapsedTimeSecs}`}
                      type="button"
                      onClick={() =>
                        setSelectedSegId(selectedSegId === seg.segmentId ? null : seg.segmentId)
                      }
                      className="w-full min-h-[44px] sm:min-h-[28px] py-1 flex items-center justify-between gap-2 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 text-left font-mono text-[11px] font-extrabold shrink-0 ${
                            isPr ? 'ap-text-brand' : 'text-ap-muted dark:text-ap-muted-dark'
                          }`}
                        >
                          {isPr ? 'PR' : seg.prRank ? `#${seg.prRank}` : '—'}
                        </span>
                        <span className="font-semibold text-ap-ink dark:text-ap-chalk truncate">
                          {seg.name}
                        </span>
                      </span>
                      <span className="font-mono font-bold tabular-nums text-ap-ink dark:text-ap-chalk shrink-0">
                        {formatStopwatch(seg.elapsedTimeSecs)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
