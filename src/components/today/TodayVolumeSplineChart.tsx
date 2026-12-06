import React, { useEffect, useMemo, useState } from 'react';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import { getLocalDateIso, shiftIsoDate } from '../../physiology/stravaLoadCalibration';
import { formatDistance, formatDuration, formatPace } from '../../utils/formatters';

interface TodayVolumeSplineChartProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  primarySport?: 'Running' | 'Cycling';
  weeklyGoalDistance?: number;
  onSelectActivity?: (activity: UnifiedActivity) => void;
  onCompareActivities?: (actA: UnifiedActivity, actB: UnifiedActivity) => void;
}

type VolumeMetric = 'DIST' | 'TSS' | 'TIME';

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortRange(startIso: string, endIso: string): string {
  const s = new Date(`${startIso}T12:00:00`);
  const e = new Date(`${endIso}T12:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return `${startIso}–${endIso}`;
  const sm = SHORT_MONTHS[s.getMonth()];
  const em = SHORT_MONTHS[e.getMonth()];
  return sm === em ? `${sm} ${s.getDate()}–${e.getDate()}` : `${sm} ${s.getDate()}–${em} ${e.getDate()}`;
}

/**
 * Fritsch-Carlson monotone cubic Hermite interpolation converted to cubic Bezier segments.
 * Guarantees monotonic segments without overshoot or dips below 0 on flat rest periods.
 */
function buildMonotoneSplinePath(coords: Array<{ x: number; y: number }>): string {
  const n = coords.length;
  if (n < 2) return '';
  if (n === 2) {
    return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)} L ${coords[1].x.toFixed(1)} ${coords[1].y.toFixed(1)}`;
  }

  const dx = new Array<number>(n - 1);
  const slopes = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(0.001, coords[i + 1].x - coords[i].x);
    slopes[i] = (coords[i + 1].y - coords[i].y) / dx[i];
  }

  const tangents = new Array<number>(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slopes[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const alpha = tangents[i] / slopes[i];
    const beta = tangents[i + 1] / slopes[i];
    const mag = alpha * alpha + beta * beta;
    if (mag > 9) {
      const scale = 3 / Math.sqrt(mag);
      tangents[i] = scale * alpha * slopes[i];
      tangents[i + 1] = scale * beta * slopes[i];
    }
  }

  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const c1x = p0.x + h;
    const c1y = p0.y + tangents[i] * h;
    const c2x = p1.x - h;
    const c2y = p1.y - tangents[i + 1] * h;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export const TodayVolumeSplineChart: React.FC<TodayVolumeSplineChartProps> = ({
  activities,
  distanceUnit,
  primarySport = 'Running',
  weeklyGoalDistance,
  onSelectActivity,
  onCompareActivities,
}) => {
  const [range, setRange] = useState<'7D' | '30D'>('7D');
  const [metric, setMetric] = useState<VolumeMetric>('DIST');
  const [offsetPeriods, setOffsetPeriods] = useState<number>(0);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const actResetKey = `${activities.length}-${activities[0]?.id || ''}`;
  useEffect(() => {
    setSelectedIdx(null);
    setHoveredIdx(null);
  }, [actResetKey]);

  const todayIso = useMemo(() => getLocalDateIso(), []);
  const unitFactor = distanceUnit === 'mi' ? 1609.344 : 1000;

  const sportActivities = useMemo(() => {
    const matching = activities.filter((a) => a.sportCategory === primarySport);
    return matching.length > 0 ? matching : activities;
  }, [activities, primarySport]);

  const latestSportActivity = useMemo(
    () =>
      [...sportActivities].sort((a, b) =>
        (b.startDateLocal || '').localeCompare(a.startDateLocal || '')
      )[0] || null,
    [sportActivities]
  );

  const activityById = useMemo(() => {
    const map = new Map<string, UnifiedActivity>();
    for (const a of activities) map.set(a.id, a);
    return map;
  }, [activities]);

  // Window-relative trailing 28d mean so panning backward compares against that historical 4-week norm
  const windowBaselineMean = useMemo(() => {
    const anchorEnd =
      range === '7D'
        ? shiftIsoDate(todayIso, offsetPeriods * 7)
        : shiftIsoDate(todayIso, offsetPeriods * 28);
    const start28 = shiftIsoDate(anchorEnd, -27);
    let dist = 0;
    let tss = 0;
    let hrs = 0;
    for (const act of sportActivities) {
      const iso = (act.startDateLocal || '').slice(0, 10);
      if (!iso || iso < start28 || iso > anchorEnd) continue;
      dist += (act.distanceMeters || 0) / unitFactor;
      tss += act.trainingLoad || 0;
      hrs += (act.movingTimeSecs || 0) / 3600;
    }
    return {
      DIST: Number((dist / 4).toFixed(1)),
      TSS: Math.round(tss / 4),
      TIME: Number((hrs / 4).toFixed(1)),
    };
  }, [sportActivities, todayIso, unitFactor, range, offsetPeriods]);

  const seriesData = useMemo(() => {
    const byDate = new Map<
      string,
      { dist: number; tss: number; mins: number; count: number; ids: string[] }
    >();
    for (const act of sportActivities) {
      const iso = (act.startDateLocal || '').slice(0, 10);
      if (!iso) continue;
      const prev = byDate.get(iso) || { dist: 0, tss: 0, mins: 0, count: 0, ids: [] };
      prev.dist += (act.distanceMeters || 0) / unitFactor;
      prev.tss += act.trainingLoad || 0;
      prev.mins += (act.movingTimeSecs || 0) / 60;
      prev.count += 1;
      prev.ids.push(act.id);
      byDate.set(iso, prev);
    }

    const extractDayVal = (entry: { dist: number; tss: number; mins: number }) =>
      metric === 'DIST' ? entry.dist : metric === 'TSS' ? entry.tss : entry.mins / 60;

    if (range === '7D') {
      const endIso = shiftIsoDate(todayIso, offsetPeriods * 7);
      const startIso = shiftIsoDate(endIso, -6);
      let cumulative = 0;
      let totalSessions = 0;
      const points: Array<{
        label: string;
        dateRange: string;
        val: number;
        add: number;
        count: number;
        activityIds: string[];
      }> = [];
      for (let i = 0; i < 7; i++) {
        const iso = shiftIsoDate(startIso, i);
        const dt = new Date(`${iso}T12:00:00`);
        const entry = byDate.get(iso) || { dist: 0, tss: 0, mins: 0, count: 0, ids: [] };
        const addRaw = extractDayVal(entry);
        cumulative = Number((cumulative + addRaw).toFixed(1));
        totalSessions += entry.count;
        points.push({
          label: SHORT_DAYS[dt.getDay()] || iso.slice(8),
          dateRange: iso,
          val: cumulative,
          add: metric === 'TSS' ? Math.round(addRaw) : Number(addRaw.toFixed(1)),
          count: entry.count,
          activityIds: entry.ids,
        });
      }
      const inferredGoal =
        metric === 'DIST' && weeklyGoalDistance && weeklyGoalDistance > 0
          ? weeklyGoalDistance
          : windowBaselineMean[metric] > 0
            ? windowBaselineMean[metric]
            : null;
      return {
        points,
        totalVal: metric === 'TSS' ? Math.round(cumulative) : cumulative,
        sessionsCount: totalSessions,
        periodLabel: formatShortRange(startIso, endIso),
        goalVal: inferredGoal,
        refIsGoal: Boolean(metric === 'DIST' && weeklyGoalDistance && weeklyGoalDistance > 0),
      };
    }

    // 28D (4 weekly totals ending at endIso)
    const endIso = shiftIsoDate(todayIso, offsetPeriods * 28);
    const startIso = shiftIsoDate(endIso, -27);
    const points: Array<{
      label: string;
      dateRange: string;
      val: number;
      add: number;
      count: number;
      activityIds: string[];
    }> = [];
    let totalVal = 0;
    let totalSessions = 0;
    for (let w = 0; w < 4; w++) {
      const wStart = shiftIsoDate(startIso, w * 7);
      const wEnd = shiftIsoDate(wStart, 6);
      const dt = new Date(`${wStart}T12:00:00`);
      let wMetric = 0;
      let wCount = 0;
      const wIds: string[] = [];
      for (let d = 0; d < 7; d++) {
        const entry = byDate.get(shiftIsoDate(wStart, d));
        if (entry) {
          wMetric += extractDayVal(entry);
          wCount += entry.count;
          wIds.push(...entry.ids);
        }
      }
      const rounded = metric === 'TSS' ? Math.round(wMetric) : Number(wMetric.toFixed(1));
      totalVal = Number((totalVal + rounded).toFixed(1));
      totalSessions += wCount;
      points.push({
        label: `${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}`,
        dateRange: formatShortRange(wStart, wEnd),
        val: rounded,
        add: rounded,
        count: wCount,
        activityIds: wIds,
      });
    }
    return {
      points,
      totalVal: metric === 'TSS' ? Math.round(totalVal) : totalVal,
      sessionsCount: totalSessions,
      periodLabel: formatShortRange(startIso, endIso),
      goalVal: windowBaselineMean[metric] > 0 ? windowBaselineMean[metric] : null,
      refIsGoal: false,
    };
  }, [
    sportActivities,
    unitFactor,
    range,
    metric,
    offsetPeriods,
    todayIso,
    weeklyGoalDistance,
    windowBaselineMean,
  ]);

  const activeIdx =
    hoveredIdx !== null && hoveredIdx < seriesData.points.length
      ? hoveredIdx
      : selectedIdx !== null && selectedIdx < seriesData.points.length
        ? selectedIdx
        : seriesData.points.length - 1;
  const activePt = seriesData.points[activeIdx] || {
    label: '',
    dateRange: '',
    val: 0,
    add: 0,
    count: 0,
    activityIds: [],
  };

  const selectedPoint =
    selectedIdx !== null && selectedIdx < seriesData.points.length
      ? seriesData.points[selectedIdx]
      : null;

  const drawerActivities = useMemo(() => {
    if (!selectedPoint) return [];
    return selectedPoint.activityIds
      .map((id) => activityById.get(id))
      .filter((a): a is UnifiedActivity => Boolean(a))
      .sort((a, b) => (b.startDateLocal || '').localeCompare(a.startDateLocal || ''));
  }, [selectedPoint, activityById]);

  const W = 320;
  const H = 88;
  const padL = 10;
  const padR = 38;
  const padT = 12;
  const padB = 8;
  const plotH = H - padT - padB;
  const baseFloor = metric === 'TSS' ? 50 : metric === 'TIME' ? 2 : 5;
  const maxVal =
    Math.max(seriesData.goalVal || 0, ...seriesData.points.map((p) => p.val), baseFloor) * 1.12;
  const maxDailyAdd = Math.max(1, ...seriesData.points.map((p) => p.add));

  const coords = seriesData.points.map((p, i) => ({
    ...p,
    x: padL + (i / Math.max(1, seriesData.points.length - 1)) * (W - padL - padR),
    y: padT + (1 - p.val / maxVal) * plotH,
  }));

  const linePath = buildMonotoneSplinePath(coords);
  const areaPath =
    coords.length >= 2
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${H - padB} L ${coords[0].x.toFixed(1)} ${H - padB} Z`
      : '';
  const goalY =
    seriesData.goalVal !== null ? padT + (1 - seriesData.goalVal / maxVal) * plotH : null;

  const unitSuffix = metric === 'DIST' ? distanceUnit : metric === 'TSS' ? 'TSS' : 'h';
  const formatVal = (v: number) =>
    metric === 'TSS' ? `${Math.round(v)}` : `${v.toFixed(1)}`;
  const sessionWord = primarySport === 'Cycling' ? 'rides' : 'runs';

  const handleSelectBucket = (idx: number) => {
    setSelectedIdx((prev) => (prev === idx ? null : idx));
  };

  const handleSvgScrub = (clientX: number, rect: DOMRect) => {
    const svgX = ((clientX - rect.left) / Math.max(1, rect.width)) * W;
    const f = Math.max(0, Math.min(1, (svgX - padL) / Math.max(1, W - padL - padR)));
    setHoveredIdx(Math.round(f * Math.max(0, seriesData.points.length - 1)));
  };

  return (
    <div
      data-testid="today-volume-line-chart"
      className="pt-3 border-t border-[var(--ap-card-border)] space-y-2"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      {/* Header Row with Flush Detent Banks */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-lg font-extrabold font-mono tabular-nums text-ap-ink dark:text-ap-chalk">
              {range === '7D'
                ? formatVal(activePt.val)
                : hoveredIdx !== null || selectedIdx !== null
                  ? formatVal(activePt.val)
                  : formatVal(seriesData.totalVal)}{' '}
              {unitSuffix}
            </span>
            <span className="text-xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
              {hoveredIdx !== null || selectedIdx !== null
                ? range === '7D'
                  ? `${activePt.label} (${activePt.add > 0 ? `+${formatVal(activePt.add)}` : 'Rest'})`
                  : `${activePt.label} · ${activePt.count} ${sessionWord}`
                : `${seriesData.sessionsCount} ${sessionWord} · ${seriesData.periodLabel}`}
            </span>
          </div>
          {seriesData.goalVal != null && (
            <div className="text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
              Dashed: {seriesData.refIsGoal ? 'Target' : '4w avg'} {formatVal(seriesData.goalVal)}{' '}
              {unitSuffix}/wk · Tap node for sessions
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <div className="mr-detent-bank inline-flex text-[11px] font-mono">
            {(
              [
                { id: 'DIST', label: 'Dist' },
                { id: 'TSS', label: 'TSS' },
                { id: 'TIME', label: 'Time' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={metric === m.id}
                onClick={() => setMetric(m.id)}
                className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2 text-[11px]"
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="mr-detent-bank inline-flex text-xs font-mono">
            <button
              type="button"
              data-testid="volume-prev-btn"
              aria-label="Previous period"
              disabled={offsetPeriods <= -12}
              onClick={() => {
                setOffsetPeriods((p) => Math.max(-12, p - 1));
                setHoveredIdx(null);
                setSelectedIdx(null);
              }}
              className="mr-detent-btn min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] px-2 flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed"
            >
              ‹
            </button>
            <button
              type="button"
              data-testid="volume-range-7d"
              aria-pressed={range === '7D'}
              onClick={() => {
                setRange('7D');
                setOffsetPeriods(0);
                setHoveredIdx(null);
                setSelectedIdx(null);
              }}
              className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2"
            >
              7D
            </button>
            <button
              type="button"
              data-testid="volume-range-30d"
              aria-pressed={range === '30D'}
              onClick={() => {
                setRange('30D');
                setOffsetPeriods(0);
                setHoveredIdx(null);
                setSelectedIdx(null);
              }}
              className="mr-detent-btn min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2"
            >
              28D
            </button>
            <button
              type="button"
              data-testid="volume-next-btn"
              aria-label="Next period"
              disabled={offsetPeriods >= 0}
              onClick={() => {
                setOffsetPeriods((p) => Math.min(0, p + 1));
                setHoveredIdx(null);
                setSelectedIdx(null);
              }}
              className="mr-detent-btn min-h-[44px] min-w-[44px] sm:min-h-[28px] sm:min-w-[28px] px-2 flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed"
            >
              ›
            </button>
          </div>
        </div>
      </div>

      {/* Monotone Spline + 7D Daily Impulse Bars + Touch Scrub */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-24 overflow-visible select-none touch-none"
        onPointerMove={(e) => handleSvgScrub(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => handleSvgScrub(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHoveredIdx(null)}
      >
        <defs>
          <linearGradient id="mr-today-vol-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B83A24" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#B83A24" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <line
          x1={padL}
          y1={padT + plotH * 0.5}
          x2={W - padR}
          y2={padT + plotH * 0.5}
          stroke="currentColor"
          strokeOpacity={0.08}
          strokeWidth={1}
        />
        <text
          x={W - padR + 4}
          y={padT + 4}
          fontSize="11"
          className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
        >
          {formatVal(maxVal / 1.12)}
          {unitSuffix === 'TSS' ? '' : unitSuffix}
        </text>
        <text
          x={W - padR + 4}
          y={H - padB}
          fontSize="11"
          className="fill-ap-muted dark:fill-ap-muted-dark font-mono tabular-nums"
        >
          0
        </text>
        {goalY !== null && (
          <line
            x1={padL}
            y1={goalY}
            x2={W - padR}
            y2={goalY}
            stroke="currentColor"
            strokeDasharray="3 4"
            strokeWidth={1}
            className="text-stone-400/75 dark:text-white/30"
          />
        )}
        <line
          x1={padL}
          y1={H - padB}
          x2={W - padR}
          y2={H - padB}
          stroke="currentColor"
          strokeWidth={1}
          className="text-stone-300/80 dark:text-white/15"
        />

        {/* Daily active bars under 7D cumulative spline so rest vs active days jump out */}
        {range === '7D' &&
          coords.map((c, idx) => {
            if (c.add <= 0) return null;
            const barH = Math.max(4, (c.add / maxDailyAdd) * (plotH * 0.42));
            return (
              <rect
                key={`daybar-${idx}`}
                x={c.x - 5}
                y={H - padB - barH}
                width={10}
                height={barH}
                rx="1.5"
                fill="#B83A24"
                fillOpacity={idx === activeIdx ? 0.38 : 0.2}
                className="pointer-events-none"
              />
            );
          })}

        {areaPath && <path d={areaPath} fill="url(#mr-today-vol-fill)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#B83A24"
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        )}
        {coords[activeIdx] && (
          <line
            x1={coords[activeIdx].x}
            y1={padT}
            x2={coords[activeIdx].x}
            y2={H - padB}
            stroke="currentColor"
            strokeDasharray="2 3"
            strokeWidth={1}
            className="text-stone-400/80 dark:text-white/25"
          />
        )}
        {coords.map((c, idx) => {
          const isAct = idx === activeIdx;
          const isRest = range === '7D' && c.add === 0;
          const colW = (W - padL - padR) / Math.max(1, coords.length);
          return (
            <g
              key={`${c.label}-${idx}`}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(idx)}
              onClick={() => handleSelectBucket(idx)}
            >
              <rect x={c.x - colW / 2} y={0} width={colW} height={H} fill="transparent" />
              {isAct && <circle cx={c.x} cy={c.y} r={7.5} fill="#B83A24" fillOpacity={0.2} />}
              <circle
                cx={c.x}
                cy={c.y}
                r={isAct ? 4.2 : isRest ? 2.5 : 3.4}
                fill={isAct ? '#B83A24' : 'var(--ap-card-bg, #FFFFFF)'}
                stroke={isRest ? '#94A3B8' : '#B83A24'}
                strokeWidth={isAct ? 2 : 2.1}
              />
            </g>
          );
        })}
      </svg>

      {/* X-Axis Interactive Day Chips (>= 44px on mobile) */}
      <div
        className="grid gap-1 text-center text-xs font-mono"
        style={{
          gridTemplateColumns: `repeat(${seriesData.points.length}, minmax(0, 1fr))`,
        }}
      >
        {seriesData.points.map((p, idx) => (
          <button
            key={`${p.label}-lbl-${idx}`}
            type="button"
            onMouseEnter={() => setHoveredIdx(idx)}
            onClick={() => handleSelectBucket(idx)}
            className={`min-h-[44px] sm:min-h-[26px] py-0.5 rounded cursor-pointer ${
              idx === activeIdx
                ? 'font-extrabold text-ap-ink dark:text-ap-chalk underline decoration-[#B83A24] underline-offset-4'
                : 'font-medium text-ap-muted dark:text-ap-muted-dark'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Inline Session Drilldown Tray */}
      {selectedPoint && (
        <div
          data-testid="volume-drilldown-tray"
          className="pt-2 border-t border-[var(--ap-card-border)] space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-ap-muted dark:text-ap-muted-dark">
            <span>
              {selectedPoint.label} ({selectedPoint.dateRange}) · {drawerActivities.length}{' '}
              {drawerActivities.length === 1 ? 'session' : 'sessions'}
            </span>
            <button
              type="button"
              onClick={() => setSelectedIdx(null)}
              className="min-h-[44px] sm:min-h-[24px] px-1.5 underline hover:text-ap-ink dark:hover:text-ap-chalk cursor-pointer"
            >
              Close
            </button>
          </div>
          {drawerActivities.length === 0 ? (
            <div className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark py-1">
              Rest day — no recorded {primarySport.toLowerCase()} workouts.
            </div>
          ) : (
            <div className="divide-y divide-[var(--ap-card-border)] max-h-[150px] overflow-y-auto">
              {drawerActivities.map((act) => {
                const paceStr = act.avgPaceSecsPerKm
                  ? formatPace(act.avgPaceSecsPerKm, distanceUnit)
                  : act.avgPower
                    ? `${Math.round(act.avgPower)}W`
                    : formatDuration(act.movingTimeSecs);
                const canCompare = Boolean(
                  onCompareActivities && latestSportActivity && latestSportActivity.id !== act.id
                );
                return (
                  <div
                    key={act.id}
                    className="py-1.5 flex items-center justify-between gap-2 text-xs font-mono tabular-nums"
                  >
                    <div className="min-w-0">
                      <div className="font-sans font-bold text-ap-ink dark:text-ap-chalk truncate">
                        {act.name}
                      </div>
                      <div className="text-[11px] text-ap-muted dark:text-ap-muted-dark">
                        {(act.startDateLocal || '').slice(0, 10)} ·{' '}
                        {act.distanceMeters > 50
                          ? formatDistance(act.distanceMeters, distanceUnit, 2)
                          : formatDuration(act.movingTimeSecs)}{' '}
                        · {paceStr} · {Math.round(act.trainingLoad || 0)} TSS
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onSelectActivity && (
                        <button
                          type="button"
                          onClick={() => onSelectActivity(act)}
                          className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-[var(--ap-card-border)] text-[11px] font-bold text-ap-ink dark:text-ap-chalk hover:border-ap-ink/40 cursor-pointer"
                        >
                          Review
                        </button>
                      )}
                      {canCompare && latestSportActivity && (
                        <button
                          type="button"
                          onClick={() => onCompareActivities?.(latestSportActivity, act)}
                          className="min-h-[44px] sm:min-h-[28px] px-2.5 rounded border border-[#B83A24]/45 text-[11px] font-bold ap-text-brand cursor-pointer"
                        >
                          Compare
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
