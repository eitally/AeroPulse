import React, { Suspense, useMemo, useState } from 'react';
import { InteractiveRouteMap } from '../activities/activityLazyViews';
import { buildActivityZoneRows } from './TodayPostSessionCard';
import { formatDistance, formatDuration, formatPace, formatStopwatch } from '../../utils/formatters';
import type { AthleteProfile, DistanceUnit, UnifiedActivity } from '../../types';

interface TodayLatestActivityCardProps {
  activity: UnifiedActivity;
  athleteProfile?: AthleteProfile | null;
  distanceUnit: DistanceUnit;
  onOpenPostSession: () => void;
  onSelectActivity?: (activity: UnifiedActivity) => void;
}

export const TodayLatestActivityCard: React.FC<TodayLatestActivityCardProps> = ({
  activity,
  athleteProfile,
  distanceUnit,
  onOpenPostSession,
  onSelectActivity,
}) => {
  const [zoneTab, setZoneTab] = useState<'HR' | 'PACE' | 'POWER'>('HR');
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);

  const hasMapRoute =
    (Array.isArray(activity.routeLatLngs) && activity.routeLatLngs.length >= 2) ||
    Boolean(activity.summaryPolyline);

  const zoneRows = useMemo(
    () => buildActivityZoneRows(activity, zoneTab, athleteProfile, distanceUnit),
    [activity, zoneTab, athleteProfile, distanceUnit]
  );

  const topSegments = useMemo(() => {
    const segs = activity.segmentEfforts || [];
    return [...segs]
      .sort((a, b) => (a.prRank || 99) - (b.prRank || 99))
      .slice(0, 3);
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

  return (
    <section
      data-testid="today-last-run-strip"
      className="rounded-xl liquid-glass p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h3 className="text-sm font-extrabold text-ap-ink dark:text-ap-chalk truncate">
            {activity.name}
          </h3>
          <span className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark">
            · {(activity.startDateLocal || '').slice(0, 10)}
            {activity.quickLog?.rpe ? ` · RPE ${activity.quickLog.rpe}/10` : ''}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenPostSession}
            className="text-xs font-bold ap-text-brand hover:underline cursor-pointer"
          >
            Post-Session →
          </button>
          {onSelectActivity && (
            <button
              type="button"
              data-testid="today-last-run-inspect-btn"
              onClick={() => onSelectActivity(activity)}
              className="ap-btn-secondary min-h-[44px] sm:min-h-[34px] px-3 py-1 text-xs font-semibold cursor-pointer"
            >
              Inspect
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Square Map (4 cols) */}
        <div className="lg:col-span-4">
          {hasMapRoute ? (
            <div className="aspect-square w-full rounded-xl overflow-hidden border border-[var(--ap-card-border)]">
              <Suspense
                fallback={
                  <div className="w-full h-full ap-card-inset flex items-center justify-center text-xs font-mono text-ap-muted">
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
          ) : (
            <div className="relative aspect-square w-full rounded-xl overflow-hidden border border-[var(--ap-card-border)]">
              <img
                src={
                  activity.subType === 'Trail'
                    ? '/media/hero-xc.webp'
                    : activity.environment === 'INDOOR'
                      ? '/media/hero-indoor.webp'
                      : '/media/hero-track.webp'
                }
                alt="Session surface"
                loading="lazy"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#121413]/75 via-transparent to-transparent flex items-end p-3">
                <span className="text-xs font-mono text-[#F6F3EC]">
                  {formatDistance(activity.distanceMeters || 0, distanceUnit, 2)} ·{' '}
                  {formatDuration(activity.movingTimeSecs || 0)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Workout Zones (4 cols) */}
        <div className="lg:col-span-4 rounded-xl ap-card-inset p-3 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-ap-ink dark:text-ap-chalk">Zones</span>
              <div className="inline-flex rounded-md p-0.5 text-xs font-mono font-semibold bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)]">
                {(['HR', 'PACE', 'POWER'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setZoneTab(t)}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      zoneTab === t
                        ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink font-bold'
                        : 'text-ap-muted dark:text-ap-muted-dark'
                    }`}
                  >
                    {t === 'HR' ? 'HR' : t === 'PACE' ? 'Pace' : 'Power'}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2 text-xs">
              {zoneRows.map((r) => (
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
                  <div className="h-2 rounded-full overflow-hidden bg-white dark:bg-ap-carbon">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(r.pct > 0 ? 5 : 0, Math.min(100, r.pct * 2))}%`,
                        backgroundColor: r.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--ap-card-border)] text-xs font-mono tabular-nums">
            <div>
              <span className="font-sans block text-ap-muted dark:text-ap-muted-dark">
                Avg / Max HR
              </span>
              <strong className="text-ap-ink dark:text-ap-chalk">
                {activity.avgHr || '—'} / {activity.maxHr || '—'}
              </strong>
            </div>
            <div>
              <span className="font-sans block text-ap-muted dark:text-ap-muted-dark">Drift</span>
              <strong className="ap-ink-emerald">
                {typeof activity.aerobicDecouplingPct === 'number'
                  ? `${activity.aerobicDecouplingPct.toFixed(1)}%`
                  : 'Coupled'}
              </strong>
            </div>
          </div>
        </div>

        {/* Stats + Top Segments (4 cols) */}
        <div className="lg:col-span-4 flex flex-col justify-between gap-3">
          <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-xs">
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">Distance</div>
              <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                {formatDistance(activity.distanceMeters || 0, distanceUnit, 2)}
              </div>
            </div>
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">Time</div>
              <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                {formatDuration(activity.movingTimeSecs || 0)}
              </div>
            </div>
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">
                {activity.sportCategory === 'Cycling' ? 'Speed' : 'Pace'}
              </div>
              <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                {paceOrSpeed}
              </div>
            </div>
            <div className="rounded-lg ap-card-inset p-2.5">
              <div className="font-sans text-ap-muted dark:text-ap-muted-dark">Elev</div>
              <div className="font-extrabold text-sm text-ap-ink dark:text-ap-chalk mt-0.5">
                {elevDisplay}
              </div>
            </div>
          </div>

          {topSegments.length > 0 ? (
            <div className="space-y-1.5 text-xs flex-1">
              <div className="flex items-center justify-between font-mono">
                <span className="font-bold text-ap-ink dark:text-ap-chalk">Top Segments</span>
                {(activity.segmentEfforts?.length || 0) > 3 && (
                  <button
                    type="button"
                    onClick={onOpenPostSession}
                    className="underline ap-text-brand cursor-pointer"
                  >
                    All {activity.segmentEfforts?.length}
                  </button>
                )}
              </div>
              {topSegments.map((seg) => {
                const isPr = seg.prRank === 1;
                return (
                  <button
                    key={seg.id || `${seg.segmentId}-${seg.elapsedTimeSecs}`}
                    type="button"
                    onClick={() =>
                      setSelectedSegId(selectedSegId === seg.segmentId ? null : seg.segmentId)
                    }
                    className="w-full rounded-lg ap-card-inset px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono font-extrabold ${
                          isPr ? 'bg-[#D8FF2A] text-[#121413]' : 'ap-status-info'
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
          ) : (
            <div className="rounded-lg ap-card-inset p-3 text-xs text-ap-muted dark:text-ap-muted-dark flex-1 flex items-center justify-between">
              <span>Training Load</span>
              <strong className="font-mono text-ap-ink dark:text-ap-chalk">
                {Math.round(activity.trainingLoad || 0)} TSS
              </strong>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
