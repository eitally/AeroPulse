import React, { useMemo, useState } from 'react';
import type { DistanceUnit, UnifiedActivity } from '../../types';
import { getLocalDateIso, shiftIsoDate } from '../../physiology/stravaLoadCalibration';

interface TodayVolumeSplineChartProps {
  activities: UnifiedActivity[];
  distanceUnit: DistanceUnit;
  primarySport?: 'Running' | 'Cycling';
  weeklyGoalDistance?: number;
}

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

function buildSmoothSplinePath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length < 2) return '';
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const dx = (p1.x - p0.x) * 0.4;
    d += ` C ${(p0.x + dx).toFixed(1)} ${p0.y.toFixed(1)}, ${(p1.x - dx).toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export const TodayVolumeSplineChart: React.FC<TodayVolumeSplineChartProps> = ({
  activities,
  distanceUnit,
  primarySport = 'Running',
  weeklyGoalDistance,
}) => {
  const [range, setRange] = useState<'7D' | '30D'>('7D');
  const [offsetPeriods, setOffsetPeriods] = useState<number>(0); // 0 = current, negative = earlier
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const todayIso = useMemo(() => getLocalDateIso(), []);
  const unitFactor = distanceUnit === 'mi' ? 1609.344 : 1000;

  const sportActivities = useMemo(() => {
    const matching = activities.filter((a) => a.sportCategory === primarySport);
    return matching.length > 0 ? matching : activities;
  }, [activities, primarySport]);

  const seriesData = useMemo(() => {
    const byDate = new Map<string, { dist: number; count: number }>();
    for (const act of sportActivities) {
      const iso = (act.startDateLocal || '').slice(0, 10);
      if (!iso) continue;
      const prev = byDate.get(iso) || { dist: 0, count: 0 };
      prev.dist += (act.distanceMeters || 0) / unitFactor;
      prev.count += 1;
      byDate.set(iso, prev);
    }

    if (range === '7D') {
      const endIso = shiftIsoDate(todayIso, offsetPeriods * 7);
      const startIso = shiftIsoDate(endIso, -6);
      let cumulative = 0;
      let totalSessions = 0;
      const points: Array<{ label: string; val: number; add: number; count: number }> = [];
      for (let i = 0; i < 7; i++) {
        const iso = shiftIsoDate(startIso, i);
        const dt = new Date(`${iso}T12:00:00`);
        const entry = byDate.get(iso) || { dist: 0, count: 0 };
        cumulative = Number((cumulative + entry.dist).toFixed(1));
        totalSessions += entry.count;
        points.push({
          label: SHORT_DAYS[dt.getDay()] || iso.slice(8),
          val: cumulative,
          add: Number(entry.dist.toFixed(1)),
          count: entry.count,
        });
      }
      const inferredGoal =
        weeklyGoalDistance && weeklyGoalDistance > 0 ? weeklyGoalDistance : null;
      return {
        points,
        totalDist: cumulative,
        sessionsCount: totalSessions,
        periodLabel: formatShortRange(startIso, endIso),
        goalVal: inferredGoal,
      };
    }

    // 30D (4 weekly totals ending at endIso)
    const endIso = shiftIsoDate(todayIso, offsetPeriods * 28);
    const startIso = shiftIsoDate(endIso, -27);
    const points: Array<{ label: string; val: number; add: number; count: number }> = [];
    let totalDist = 0;
    let totalSessions = 0;
    for (let w = 0; w < 4; w++) {
      const wStart = shiftIsoDate(startIso, w * 7);
      const dt = new Date(`${wStart}T12:00:00`);
      let wDist = 0;
      let wCount = 0;
      for (let d = 0; d < 7; d++) {
        const entry = byDate.get(shiftIsoDate(wStart, d));
        if (entry) {
          wDist += entry.dist;
          wCount += entry.count;
        }
      }
      const rounded = Number(wDist.toFixed(1));
      totalDist = Number((totalDist + rounded).toFixed(1));
      totalSessions += wCount;
      points.push({
        label: `${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}`,
        val: rounded,
        add: rounded,
        count: wCount,
      });
    }
    return {
      points,
      totalDist,
      sessionsCount: totalSessions,
      periodLabel: formatShortRange(startIso, endIso),
      goalVal: null,
    };
  }, [sportActivities, unitFactor, range, offsetPeriods, todayIso, weeklyGoalDistance]);

  const activeIdx =
    hoveredIdx !== null && hoveredIdx < seriesData.points.length
      ? hoveredIdx
      : seriesData.points.length - 1;
  const activePt = seriesData.points[activeIdx] || { label: '', val: 0, add: 0, count: 0 };

  const W = 320;
  const H = 84;
  const padL = 12;
  const padR = 12;
  const padT = 10;
  const padB = 8;
  const plotH = H - padT - padB;
  const maxVal = Math.max(
    seriesData.goalVal || 0,
    ...seriesData.points.map((p) => p.val),
    5
  ) * 1.12;

  const coords = seriesData.points.map((p, i) => ({
    ...p,
    x: padL + (i / Math.max(1, seriesData.points.length - 1)) * (W - padL - padR),
    y: padT + (1 - p.val / maxVal) * plotH,
  }));

  const linePath = buildSmoothSplinePath(coords);
  const areaPath =
    coords.length >= 2
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${H - padB} L ${coords[0].x.toFixed(1)} ${H - padB} Z`
      : '';
  const goalY =
    seriesData.goalVal !== null ? padT + (1 - seriesData.goalVal / maxVal) * plotH : null;

  const sessionWord = primarySport === 'Cycling' ? 'rides' : 'runs';

  return (
    <div
      data-testid="today-volume-line-chart"
      className="rounded-xl ap-card-inset p-3.5 space-y-2"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-lg font-extrabold font-mono tabular-nums text-ap-ink dark:text-ap-chalk">
              {range === '7D'
                ? activePt.val.toFixed(1)
                : hoveredIdx !== null
                  ? activePt.val.toFixed(1)
                  : seriesData.totalDist.toFixed(1)}{' '}
              {distanceUnit}
            </span>
            <span className="text-xs font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
              {hoveredIdx !== null
                ? range === '7D'
                  ? `${activePt.label} (${activePt.add > 0 ? `+${activePt.add}` : 'Rest'})`
                  : `${activePt.label} · ${activePt.count} ${sessionWord}`
                : range === '7D' && seriesData.goalVal
                  ? `/ ${seriesData.goalVal} ${distanceUnit} · ${seriesData.sessionsCount} ${sessionWord}`
                  : `· ${seriesData.sessionsCount} ${sessionWord}`}
            </span>
          </div>
          <div className="text-xs text-ap-muted dark:text-ap-muted-dark">
            {seriesData.periodLabel}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="inline-flex rounded-md p-0.5 text-xs font-mono font-semibold bg-white dark:bg-ap-carbon border border-[var(--ap-card-border)]">
            <button
              type="button"
              data-testid="volume-range-7d"
              onClick={() => {
                setRange('7D');
                setOffsetPeriods(0);
                setHoveredIdx(null);
              }}
              className={`min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2 py-0.5 rounded cursor-pointer ${
                range === '7D'
                  ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink font-bold'
                  : 'text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              7D
            </button>
            <button
              type="button"
              data-testid="volume-range-30d"
              onClick={() => {
                setRange('30D');
                setOffsetPeriods(0);
                setHoveredIdx(null);
              }}
              className={`min-h-[44px] sm:min-h-[28px] px-2.5 sm:px-2 py-0.5 rounded cursor-pointer ${
                range === '30D'
                  ? 'bg-ap-ink text-ap-chalk dark:bg-ap-chalk dark:text-ap-ink font-bold'
                  : 'text-ap-muted dark:text-ap-muted-dark'
              }`}
            >
              28D
            </button>
          </div>
          <button
            type="button"
            data-testid="volume-prev-btn"
            aria-label="Previous period"
            onClick={() => {
              setOffsetPeriods((p) => Math.max(-12, p - 1));
              setHoveredIdx(null);
            }}
            className="ap-btn-secondary min-h-[44px] min-w-[44px] sm:!min-h-[28px] sm:min-w-[28px] sm:w-7 sm:h-7 flex items-center justify-center text-xs cursor-pointer"
          >
            ‹
          </button>
          <button
            type="button"
            data-testid="volume-next-btn"
            aria-label="Next period"
            disabled={offsetPeriods >= 0}
            onClick={() => {
              setOffsetPeriods((p) => Math.min(0, p + 1));
              setHoveredIdx(null);
            }}
            className={`ap-btn-secondary min-h-[44px] min-w-[44px] sm:!min-h-[28px] sm:min-w-[28px] sm:w-7 sm:h-7 flex items-center justify-center text-xs ${
              offsetPeriods >= 0 ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer'
            }`}
          >
            ›
          </button>
        </div>
      </div>

      {/* Smooth Spline Area + Visible Day Dots */}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-24 overflow-visible select-none">
        <defs>
          <linearGradient id="mr-today-vol-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B83A24" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#B83A24" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        {goalY !== null && (
          <line
            x1={padL}
            y1={goalY}
            x2={W - padR}
            y2={goalY}
            stroke="currentColor"
            strokeDasharray="3 4"
            strokeWidth={1}
            className="text-stone-400/70 dark:text-white/25"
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
        {areaPath && <path d={areaPath} fill="url(#mr-today-vol-fill)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#B83A24"
            strokeWidth={2.4}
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
              onClick={() => setHoveredIdx(idx)}
            >
              <rect x={c.x - colW / 2} y={0} width={colW} height={H} fill="transparent" />
              {isAct && <circle cx={c.x} cy={c.y} r={7.5} fill="#B83A24" fillOpacity={0.2} />}
              <circle
                cx={c.x}
                cy={c.y}
                r={isAct ? 4.2 : isRest ? 2.6 : 3.4}
                fill={isAct ? '#B83A24' : 'var(--ap-card-bg, #FFFFFF)'}
                stroke={isRest ? '#94A3B8' : '#B83A24'}
                strokeWidth={isAct ? 2 : 2.2}
              />
            </g>
          );
        })}
      </svg>

      {/* Crisp 12px HTML X-Axis Labels */}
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
            onClick={() => setHoveredIdx(idx)}
            className={`py-0.5 rounded cursor-pointer ${
              idx === activeIdx
                ? 'font-extrabold text-ap-ink dark:text-ap-chalk'
                : 'font-medium text-ap-muted dark:text-ap-muted-dark'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
};
