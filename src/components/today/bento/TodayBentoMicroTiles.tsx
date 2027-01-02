import React, { useState } from 'react';
import type { TodayBentoSnapshot } from '../../../physiology/todayBentoEngine';
import type { WeekCorridorLoopData } from '../../../physiology/todayStickyLoopsEngine';

const TONE_DOT_CLASS = {
  none: 'bg-[#D8D2C5] dark:bg-[#2F3532]',
  easy: 'bg-[#1E4D36] dark:bg-[#34D399]',
  tempo: 'bg-[#D97706] dark:bg-[#FBBF24]',
  hard: 'bg-[#B83A24] dark:bg-[#F07A65]',
  bike: 'bg-[#0284C7] dark:bg-[#38BDF8]',
} as const;

/* -------------------------------------------------------------------------- */
/* Training Log 2-Week Proportional Bubble Matrix                               */
/* -------------------------------------------------------------------------- */
export const TodayBentoTrainingLogTile: React.FC<{
  trainingLog: TodayBentoSnapshot['trainingLog'];
  compact?: boolean;
  onSelectActivityById?: (id: string) => void;
  onOpenCalendar?: () => void;
}> = ({ trainingLog, compact = false, onSelectActivityById, onOpenCalendar }) => {
  const [hoverText, setHoverText] = useState<string | null>(null);

  const renderBubbleRow = (
    days: TodayBentoSnapshot['trainingLog']['thisWeekDays'],
    isCurrent: boolean
  ) => (
    <div className="grid grid-cols-7 gap-0.5 items-center justify-items-center">
      {days.map((d) => {
        const size = d.radiusPx > 0 ? Math.round(d.radiusPx * 2) : 6;
        const canTap = Boolean(d.topActivityId && onSelectActivityById);
        const label = d.topActivityName
          ? `${d.dateIso.slice(5)} · ${d.topActivityName} (${Math.round(d.totalDurationSecs / 60)}m)`
          : `${d.dateIso.slice(5)} · Rest`;
        const dotEl = (
          <span
            className={`inline-block rounded-full transition-transform ${TONE_DOT_CLASS[d.tone]} ${
              d.isToday ? 'ring-2 ring-[#B83A24]/45 dark:ring-[#F07A65]/55 ring-offset-1 ring-offset-[#FDFCF9] dark:ring-offset-[#1A1D1B]' : ''
            } ${canTap ? 'hover:scale-125' : ''}`}
            style={{
              width: `${Math.min(compact ? 16 : 20, Math.max(5, size))}px`,
              height: `${Math.min(compact ? 16 : 20, Math.max(5, size))}px`,
              opacity: d.isFuture && d.sessionCount === 0 ? 0.35 : isCurrent ? 1 : 0.82,
            }}
          />
        );
        return canTap ? (
          <button
            key={d.dateIso}
            type="button"
            title={label}
            aria-label={`Open ${label}`}
            onMouseEnter={() => setHoverText(label)}
            onMouseLeave={() => setHoverText(null)}
            onFocus={() => setHoverText(label)}
            onBlur={() => setHoverText(null)}
            onClick={() => d.topActivityId && onSelectActivityById?.(d.topActivityId)}
            className="w-6 h-6 rounded-full inline-flex items-center justify-center cursor-pointer"
          >
            {dotEl}
          </button>
        ) : (
          <span
            key={d.dateIso}
            title={label}
            onMouseEnter={() => setHoverText(label)}
            onMouseLeave={() => setHoverText(null)}
            className="w-6 h-6 inline-flex items-center justify-center"
          >
            {dotEl}
          </span>
        );
      })}
    </div>
  );

  return (
    <article
      data-testid="today-bento-training-log"
      className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5 flex flex-col justify-between gap-2 min-w-0"
    >
      <div className="flex items-center justify-between gap-1.5">
        <h3 className="font-sans text-[13px] font-semibold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC] truncate">
          Training Log
        </h3>
        {onOpenCalendar && (
          <button
            type="button"
            onClick={onOpenCalendar}
            aria-label="Open Calendar"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer text-sm leading-none shrink-0"
          >
            ›
          </button>
        )}
      </div>

      {hoverText ? (
        <div className="text-[10.5px] font-mono tabular-nums text-[#B83A24] dark:text-[#F07A65] truncate">
          {hoverText}
        </div>
      ) : (
        <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93] tabular-nums truncate">
          This week · <strong className="text-[#121413] dark:text-[#F6F3EC]">{trainingLog.thisWeekDurationLabel}</strong>
        </div>
      )}

      {compact ? (
        <div className="space-y-1.5">
          <div className="grid grid-cols-7 gap-0.5 text-center text-[9.5px] font-mono font-semibold text-[#57544D] dark:text-[#A39E93]">
            {trainingLog.thisWeekDays.map((d) => (
              <span key={d.dateIso} className={d.isToday ? 'text-[#B83A24] dark:text-[#F07A65]' : ''}>
                {d.displayLetter}
              </span>
            ))}
          </div>
          {renderBubbleRow(trainingLog.thisWeekDays, true)}
          <div className="text-[10px] text-[#57544D] dark:text-[#A39E93] tabular-nums pt-0.5 truncate">
            Last week · {trainingLog.lastWeekDurationLabel}
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="grid grid-cols-[96px_1fr] items-center gap-2">
            <span />
            <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-mono font-semibold text-[#57544D] dark:text-[#A39E93]">
              {trainingLog.thisWeekDays.map((d) => (
                <span key={d.dateIso} className={d.isToday ? 'text-[#B83A24] dark:text-[#F07A65]' : ''}>
                  {d.displayLetter}
                </span>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-[96px_1fr] items-center gap-2">
            <span className="text-[11px] font-medium text-[#121413] dark:text-[#F6F3EC] tabular-nums truncate">
              This · {trainingLog.thisWeekDurationLabel}
            </span>
            {renderBubbleRow(trainingLog.thisWeekDays, true)}
          </div>
          <div className="grid grid-cols-[96px_1fr] items-center gap-2">
            <span className="text-[11px] text-[#57544D] dark:text-[#A39E93] tabular-nums truncate">
              Last · {trainingLog.lastWeekDurationLabel}
            </span>
            {renderBubbleRow(trainingLog.lastWeekDays, false)}
          </div>
        </div>
      )}
    </article>
  );
};

/* -------------------------------------------------------------------------- */
/* Weekly Effort Corridor (Cumulative M–S TSS vs Sweet-Spot Band)             */
/* -------------------------------------------------------------------------- */
export const TodayBentoWeeklyEffortTile: React.FC<{
  weeklyEffort: TodayBentoSnapshot['weeklyEffort'];
  compact?: boolean;
  weekCorridorLoop?: WeekCorridorLoopData;
  onOpenWeekCard?: () => void;
  onOpenProgress?: () => void;
}> = ({ weeklyEffort, compact = false, weekCorridorLoop, onOpenWeekCard, onOpenProgress }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const maxY = Math.max(
    120,
    weeklyEffort.corridorHigh * 1.18,
    weeklyEffort.thisWeekTotal * 1.15,
    weeklyEffort.lastWeekTotal * 1.1
  );

  const W = compact ? 220 : 210;
  const H = compact ? 74 : 62;
  const pL = 6;
  const pR = 8;
  const pT = 8;
  const pB = 16;
  const plotW = W - pL - pR;
  const plotH = H - pT - pB;

  const xAt = (i: number) => pL + (i / 6) * plotW;
  const yAt = (v: number) => pT + plotH - (Math.max(0, v) / Math.max(1, maxY)) * plotH;

  const corridorTop = weeklyEffort.dailySeries.map((d, i) => `${xAt(i).toFixed(1)},${yAt(d.bandHigh).toFixed(1)}`);
  const corridorBot = [...weeklyEffort.dailySeries]
    .reverse()
    .map((d, idx) => {
      const i = 6 - idx;
      return `${xAt(i).toFixed(1)},${yAt(d.bandLow).toFixed(1)}`;
    });
  const corridorPoly = [...corridorTop, ...corridorBot].join(' ');

  const lastWkPath = weeklyEffort.dailySeries
    .map((d, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(d.lastWeekCumLoad).toFixed(1)}`)
    .join(' ');

  const activePts = weeklyEffort.dailySeries
    .map((d, i) => ({ d, i }))
    .filter((x) => x.d.cumLoad !== null);
  const curPath = activePts
    .map((x, k) => `${k === 0 ? 'M' : 'L'}${xAt(x.i).toFixed(1)},${yAt(x.d.cumLoad || 0).toFixed(1)}`)
    .join(' ');
  const endPt = activePts[activePts.length - 1];

  const statusTone =
    weeklyEffort.status === 'HIGH'
      ? 'bg-[#B83A24]/12 text-[#B83A24] dark:text-[#F07A65]'
      : weeklyEffort.status === 'IN_RANGE'
        ? 'bg-[#1E4D36]/12 dark:bg-[#4ADE80]/15 text-[#1E4D36] dark:text-[#86EFAC]'
        : 'bg-[#EDE9DF] dark:bg-[#262B28] text-[#524E46] dark:text-[#C8C2B6]';

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const frac = Math.max(0, Math.min(1, (px - pL) / Math.max(1, plotW)));
    setHoverIdx(Math.round(frac * 6));
  };

  const hovered = hoverIdx !== null ? weeklyEffort.dailySeries[hoverIdx] : null;

  return (
    <article
      data-testid="today-bento-weekly-effort"
      className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5 flex flex-col justify-between gap-2 min-w-0"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-sans text-[13px] font-semibold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
          {compact ? 'Weekly Effort Corridor' : 'Weekly Effort'}
        </h3>
        <div className="flex items-center gap-1 shrink-0">
          {weekCorridorLoop && onOpenWeekCard && (
            <button
              type="button"
              data-testid="bento-open-week-card-btn"
              onClick={onOpenWeekCard}
              className={`min-h-[24px] px-2 rounded-full text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                weekCorridorLoop.isWeekClosed
                  ? 'bg-[#1E4D36]/14 dark:bg-[#34D399]/18 text-[#1E4D36] dark:text-[#86EFAC]'
                  : 'bg-[#EDE9DF] dark:bg-[#262B28] text-[#524E46] dark:text-[#C8C2B6]'
              }`}
            >
              {weekCorridorLoop.closedCount}/3 · Card ›
            </button>
          )}
          {onOpenProgress && (
            <button
              type="button"
              onClick={onOpenProgress}
              aria-label="Open effort details"
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer text-sm leading-none shrink-0"
            >
              ›
            </button>
          )}
        </div>
      </div>

      <div className={compact ? 'space-y-1.5' : 'grid grid-cols-[100px_1fr] items-center gap-2'}>
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-display text-[22px] font-extrabold leading-none tabular-nums text-[#121413] dark:text-[#F6F3EC]">
              {hovered && hovered.cumLoad !== null ? hovered.cumLoad : weeklyEffort.thisWeekTotal}
            </span>
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${statusTone}`}>
              {weeklyEffort.statusLabel}
            </span>
          </div>
          <div className="text-[10.5px] font-mono tabular-nums text-[#57544D] dark:text-[#A39E93]">
            {hovered
              ? `${hovered.dateIso.slice(5)} · Last wk ${hovered.lastWeekCumLoad}`
              : `Last wk: ${weeklyEffort.lastWeekTotal} · ${weeklyEffort.corridorLow}–${weeklyEffort.corridorHigh}`}
          </div>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Weekly cumulative effort corridor"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoverIdx(null)}
        >
          <polygon points={corridorPoly} fill="#22C55E" opacity="0.14" />
          <path
            d={lastWkPath}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
          {curPath && (
            <path
              d={curPath}
              fill="none"
              stroke="#22C55E"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {endPt && (
            <>
              <circle cx={xAt(endPt.i)} cy={yAt(endPt.d.cumLoad || 0)} r="6.5" fill="#22C55E" opacity="0.25" />
              <circle cx={xAt(endPt.i)} cy={yAt(endPt.d.cumLoad || 0)} r="3" fill="#4ADE80" stroke="#1A1D1B" strokeWidth="1" />
            </>
          )}
          {hoverIdx !== null && (
            <line
              x1={xAt(hoverIdx)}
              y1={pT}
              x2={xAt(hoverIdx)}
              y2={pT + plotH}
              stroke="#22C55E"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
          )}
          {weeklyEffort.dailySeries.map((d, i) => (
            <text
              key={d.dateIso}
              x={xAt(i)}
              y={H - 3}
              textAnchor="middle"
              fill="currentColor"
              opacity={d.isToday ? 0.92 : 0.48}
              fontSize="8.5"
              fontFamily="ui-monospace, monospace"
            >
              {d.dayLetter}
            </text>
          ))}
        </svg>
      </div>
    </article>
  );
};

/* -------------------------------------------------------------------------- */
/* Consistency Streak Tile                                                    */
/* -------------------------------------------------------------------------- */
export const TodayBentoConsistencyTile: React.FC<{
  consistency: TodayBentoSnapshot['consistency'];
  onOpenProgress?: () => void;
}> = ({ consistency, onOpenProgress }) => (
  <article
    data-testid="today-bento-consistency"
    className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5 flex flex-col justify-between gap-2 min-w-0"
  >
    <div className="flex items-center justify-between gap-1">
      <h3 className="font-sans text-[12.5px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
        Consistency
      </h3>
      {onOpenProgress && (
        <button
          type="button"
          onClick={onOpenProgress}
          aria-label="Open consistency details"
          className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer text-sm leading-none"
        >
          ›
        </button>
      )}
    </div>

    <div className="flex items-center gap-2.5">
      <div className="w-9 h-9 rounded-full bg-[#B83A24]/12 dark:bg-[#F07A65]/15 inline-flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 text-[#B83A24] dark:text-[#F07A65]" fill="currentColor" aria-hidden="true">
          <path d="M12.5 2c.6 3.2-1 5.4-2.5 7-.9 1-1.5 2.1-1.5 3.3A3.5 3.5 0 0 0 12 15.8c.2-1.4 1.1-2.5 2.1-3.4.5 1.1.9 2.2.9 3.1A3 3 0 0 1 12 18.5a5 5 0 0 1-5-5c0-2.6 1.5-4.7 3.1-6.5.9-1 1.9-2.2 2.4-5Zm4.1 6.7c1.6 1.6 2.4 3.5 2.4 5.6A7 7 0 0 1 12 21.3a7 7 0 0 1-7-7c0-2.3.9-4.5 2.5-6.2-.2 1.2 0 2.3.6 3.2-.1-.9.3-1.9 1-2.9-.1 2.4 1.1 3.7 2.4 4.8.7-.9 1.6-2 2.1-3.3.5 1.3 1.4 2.1 2 3 .3-1.3.7-2.7 1-4.2Z" />
        </svg>
      </div>
      <div className="min-w-0">
        <div className="font-display text-[19px] font-extrabold leading-tight tabular-nums text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
          {consistency.streakWeeks} {consistency.streakWeeks === 1 ? 'Week' : 'Weeks'}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
          {consistency.sessionsPerWeek4w.toFixed(1)} runs/wk
        </div>
      </div>
    </div>
  </article>
);

/* -------------------------------------------------------------------------- */
/* Weekly Distance Goal Ring Tile                                             */
/* -------------------------------------------------------------------------- */
export const TodayBentoWeeklyGoalTile: React.FC<{
  weeklyGoal: TodayBentoSnapshot['weeklyGoal'];
  onOpenGoals?: () => void;
}> = ({ weeklyGoal, onOpenGoals }) => {
  const r = 17;
  const circ = 2 * Math.PI * r;
  const pctClamped = Math.max(0, Math.min(100, weeklyGoal.pct));
  const dash = (pctClamped / 100) * circ;

  return (
    <article
      data-testid="today-bento-weekly-goal"
      className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5 flex flex-col justify-between gap-2 min-w-0"
    >
      <div className="flex items-center justify-between gap-1">
        <h3 className="font-sans text-[12.5px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
          Weekly Goal
        </h3>
        {onOpenGoals && (
          <button
            type="button"
            onClick={onOpenGoals}
            aria-label="Open weekly goal"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer text-sm leading-none"
          >
            ›
          </button>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        <svg viewBox="0 0 42 42" className="w-10 h-10 shrink-0 -rotate-90" aria-hidden="true">
          <circle cx="21" cy="21" r={r} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="4.2" />
          <circle
            cx="21"
            cy="21"
            r={r}
            fill="none"
            stroke="#B83A24"
            className="dark:stroke-[#F07A65]"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeDasharray={`${dash.toFixed(1)} ${circ.toFixed(1)}`}
          />
        </svg>
        <div className="min-w-0 tabular-nums">
          <div className="font-display text-[14px] font-extrabold leading-tight text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
            {weeklyGoal.currentLabel} / {weeklyGoal.targetLabel}
          </div>
          <div className="text-[11px] font-mono text-[#57544D] dark:text-[#A39E93]">
            {weeklyGoal.pct}%
          </div>
        </div>
      </div>
    </article>
  );
};

/* -------------------------------------------------------------------------- */
/* Race Outlook & Performance Predictions Sparkline Tile                      */
/* -------------------------------------------------------------------------- */
export const TodayBentoRaceOutlookTile: React.FC<{
  raceOutlook: TodayBentoSnapshot['raceOutlook'];
  compact?: boolean;
  onOpenProgress?: () => void;
}> = ({ raceOutlook, compact = false, onOpenProgress }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const pts = raceOutlook.sparklinePoints;

  const W = 120;
  const H = 40;
  const minS = pts.length > 0 ? Math.min(...pts.map((p) => p.secs)) : 0;
  const maxS = pts.length > 0 ? Math.max(...pts.map((p) => p.secs)) : 1;
  const span = Math.max(5, maxS - minS);
  const xAt = (i: number) => 4 + (i / Math.max(1, pts.length - 1)) * (W - 10);
  // Lower time is faster = HIGHER on the curve
  const yAt = (s: number) => 6 + ((s - minS) / span) * (H - 12);
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.secs).toFixed(1)}`).join(' ');
  const hovered = hoverIdx !== null ? pts[hoverIdx] : null;

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (pts.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    setHoverIdx(Math.round(frac * (pts.length - 1)));
  };

  const formatSecs = (secs: number) => {
    const r = Math.round(secs);
    const h = Math.floor(r / 3600);
    const m = Math.floor((r % 3600) / 60);
    const s = r % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <article
      data-testid="today-bento-race-outlook"
      className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5 flex flex-col justify-between gap-2 min-w-0"
    >
      <div className="flex items-center justify-between gap-1.5">
        <h3 className="font-sans text-[12.5px] font-semibold text-[#121413] dark:text-[#F6F3EC] truncate">
          {compact ? 'Race Outlook' : 'Performance Predictions'}
        </h3>
        <div className="flex items-center gap-1 shrink-0">
          {!compact && (
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#57544D] dark:text-[#A39E93]">
              VDOT {raceOutlook.vdot.toFixed(1)}
            </span>
          )}
          {onOpenProgress && (
            <button
              type="button"
              onClick={onOpenProgress}
              aria-label="Open race predictions"
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer text-sm leading-none"
            >
              ›
            </button>
          )}
        </div>
      </div>

      {compact ? (
        <div className="space-y-1">
          <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93]">
            {hovered ? hovered.label : raceOutlook.primaryLabel}
          </div>
          <div className="flex items-end justify-between gap-1.5">
            <div className="min-w-0">
              <div className="font-display text-[17px] font-extrabold leading-none tabular-nums text-[#121413] dark:text-[#F6F3EC]">
                {hovered ? formatSecs(hovered.secs) : raceOutlook.primaryTime}
              </div>
              <div className="text-[10.5px] font-semibold tabular-nums text-[#1E4D36] dark:text-[#4ADE80] mt-1">
                {raceOutlook.deltaLabel}
              </div>
            </div>
            {pts.length >= 2 && (
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-16 h-9 shrink-0 select-none"
                role="img"
                aria-label="90-day race prediction trend"
                onPointerMove={handlePointer}
                onPointerLeave={() => setHoverIdx(null)}
              >
                <path d={path} fill="none" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx={xAt(pts.length - 1)} cy={yAt(pts[pts.length - 1].secs)} r="3.2" fill="#38BDF8" />
              </svg>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-[1fr_104px] items-center gap-3">
          <div className="grid grid-cols-3 gap-2 tabular-nums">
            <div>
              <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93]">5K</div>
              <div className="font-display text-[15px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight">
                {raceOutlook.fiveK}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93]">10K</div>
              <div className="font-display text-[15px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight">
                {raceOutlook.tenK}
              </div>
            </div>
            <div>
              <div className="text-[10.5px] text-[#57544D] dark:text-[#A39E93]">Half</div>
              <div className="font-display text-[15px] font-extrabold text-[#121413] dark:text-[#F6F3EC] leading-tight">
                {raceOutlook.half}
              </div>
            </div>
          </div>
          {pts.length >= 2 && (
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-9 select-none"
              role="img"
              aria-label="90-day race prediction trend"
              onPointerMove={handlePointer}
              onPointerLeave={() => setHoverIdx(null)}
            >
              <path d={path} fill="none" stroke="#0284C7" className="dark:stroke-[#38BDF8]" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={xAt(pts.length - 1)} cy={yAt(pts[pts.length - 1].secs)} r="3.4" fill="#38BDF8" />
            </svg>
          )}
        </div>
      )}
    </article>
  );
};

const ZONE_BAR_CLASS: Record<'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5', string> = {
  Z1: 'bg-[#8A8477] dark:bg-[#9CA3AF]',
  Z2: 'bg-[#1E4D36] dark:bg-[#34D399]',
  Z3: 'bg-[#D97706] dark:bg-[#FBBF24]',
  Z4: 'bg-[#B83A24] dark:bg-[#F07A65]',
  Z5: 'bg-[#7F1D1D] dark:bg-[#FB7185]',
};

/* -------------------------------------------------------------------------- */
/* Training Zones 5-Bar Stack Tile                                            */
/* -------------------------------------------------------------------------- */
export const TodayBentoZonesTile: React.FC<{
  trainingZones: TodayBentoSnapshot['trainingZones'];
  horizontalBars?: boolean;
  onOpenProgress?: () => void;
}> = ({ trainingZones, horizontalBars = false, onOpenProgress }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const hovered = hoverIdx !== null ? trainingZones.bars[hoverIdx] : null;
  const maxPct = Math.max(12, ...trainingZones.bars.map((b) => b.pct));

  return (
    <div className="space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h3 className="font-sans text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC] whitespace-nowrap">
            Training Zones
          </h3>
          <span className="text-[11px] font-mono tabular-nums text-[#1E4D36] dark:text-[#4ADE80] truncate">
            {hovered
              ? `${hovered.code} ${hovered.label} · ${hovered.pct}% (${hovered.mins}m)`
              : `${trainingZones.dominantPct}% ${trainingZones.dominantLabel}${
                  trainingZones.deltaVsPrior30dPct !== 0
                    ? ` ${trainingZones.deltaVsPrior30dPct > 0 ? '▲' : '▼'} ${Math.abs(trainingZones.deltaVsPrior30dPct)}%`
                    : ''
                }`}
          </span>
        </div>
        {onOpenProgress && (
          <button
            type="button"
            onClick={onOpenProgress}
            aria-label="Open zone distribution"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer text-sm leading-none shrink-0"
          >
            ›
          </button>
        )}
      </div>

      {horizontalBars ? (
        <div className="space-y-1.5">
          {trainingZones.bars.map((b, i) => (
            <div
              key={b.code}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="grid grid-cols-[26px_1fr_32px] items-center gap-2 text-[10.5px] font-mono tabular-nums"
            >
              <span className="text-[#57544D] dark:text-[#A39E93] font-semibold">{b.code}</span>
              <div className="h-2 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${ZONE_BAR_CLASS[b.code]}`}
                  style={{
                    width: `${Math.max(b.pct > 0 ? 4 : 0, (b.pct / maxPct) * 100)}%`,
                  }}
                />
              </div>
              <span className="text-right text-[#121413] dark:text-[#F6F3EC]">{b.pct}%</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-5 gap-1.5 items-end pt-1">
          {trainingZones.bars.map((b, i) => {
            const barH = Math.max(4, Math.round((b.pct / maxPct) * 32));
            return (
              <div
                key={b.code}
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
                className="flex flex-col items-center gap-1 cursor-default"
              >
                <div className="w-full h-9 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[34px] rounded-t-md transition-all ${ZONE_BAR_CLASS[b.code]}`}
                    style={{ height: `${barH}px` }}
                  />
                </div>
                <span className="text-[10px] font-mono font-semibold text-[#57544D] dark:text-[#A39E93]">
                  {b.code}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Best Efforts PR Trio + Shoe Health Bar                                     */
/* -------------------------------------------------------------------------- */
export const TodayBentoBestEffortsShoeTile: React.FC<{
  bestEfforts: TodayBentoSnapshot['bestEfforts'];
  primaryShoe: TodayBentoSnapshot['primaryShoe'];
  onSelectActivityById?: (id: string) => void;
  onOpenProgress?: () => void;
}> = ({ bestEfforts, primaryShoe, onSelectActivityById, onOpenProgress }) => (
  <article
    data-testid="today-bento-best-efforts"
    className="rounded-2xl bg-[#FDFCF9] dark:bg-[#1A1D1B] border border-[#E2DDD1] dark:border-[#2A2F2D] p-3.5 space-y-2.5 min-w-0"
  >
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-sans text-[13px] font-semibold text-[#121413] dark:text-[#F6F3EC]">
        Best Efforts &amp; Shoes
      </h3>
      {onOpenProgress && (
        <button
          type="button"
          onClick={onOpenProgress}
          aria-label="Open best efforts and shoes"
          className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#57544D] dark:text-[#A39E93] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer text-sm leading-none shrink-0"
        >
          ›
        </button>
      )}
    </div>

    <div className="grid grid-cols-3 gap-1.5">
      {bestEfforts.slice(0, 3).map((m) => {
        const inner = (
          <div className="min-w-0 flex flex-col items-start gap-0.5 text-left">
            <div className="flex items-center gap-1 min-w-0">
              <span
                className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold tracking-wide shrink-0 ${
                  m.isOfficial
                    ? 'bg-[#D8FF2A] text-[#121413]'
                    : 'bg-[#EDE9DF] dark:bg-[#262B28] text-[#524E46] dark:text-[#D4CFC4]'
                }`}
              >
                {m.rankLabel}
              </span>
              <span className="text-[11px] font-semibold text-[#121413] dark:text-[#F6F3EC] truncate">
                {m.label}
              </span>
            </div>
            <div className="font-mono text-[12.5px] font-bold tabular-nums text-[#121413] dark:text-[#F6F3EC]">
              {m.time}
            </div>
            <div className="text-[10px] text-[#57544D] dark:text-[#A39E93] truncate">
              {m.subtitle}
            </div>
          </div>
        );

        return m.activityId && onSelectActivityById ? (
          <div
            key={m.id}
            role="button"
            tabIndex={0}
            aria-label={`Open ${m.label} ${m.time} ${m.subtitle}`}
            onClick={() => m.activityId && onSelectActivityById(m.activityId)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && m.activityId) {
                e.preventDefault();
                onSelectActivityById(m.activityId);
              }
            }}
            className="min-h-[44px] px-2 py-1.5 rounded-xl bg-[#F6F3EC] dark:bg-[#141715] border border-[#E6E1D6] dark:border-[#262B28] cursor-pointer hover:border-[#B83A24]/40 focus:outline-none focus:ring-2 focus:ring-[#B83A24]/40 transition-colors min-w-0"
          >
            {inner}
          </div>
        ) : (
          <div
            key={m.id}
            className="min-h-[44px] px-2 py-1.5 rounded-xl bg-[#F6F3EC] dark:bg-[#141715] border border-[#E6E1D6] dark:border-[#262B28] min-w-0"
          >
            {inner}
          </div>
        );
      })}
    </div>

    {primaryShoe && (
      <div className="pt-2 border-t border-[#E6E1D6] dark:border-[#262B28] space-y-1">
        <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
          <span className="font-semibold text-[#121413] dark:text-[#F6F3EC] truncate">
            {primaryShoe.name}
          </span>
          <span className="font-mono text-[#57544D] dark:text-[#A39E93] whitespace-nowrap">
            {primaryShoe.usedLabel} / {primaryShoe.maxLabel}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-[#EDE9DF] dark:bg-[#262B28] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              primaryShoe.isWarning
                ? 'bg-[#B83A24] dark:bg-[#F07A65]'
                : 'bg-[#1E4D36] dark:bg-[#4ADE80]'
            }`}
            style={{ width: `${Math.max(4, primaryShoe.pct)}%` }}
          />
        </div>
      </div>
    )}
  </article>
);
