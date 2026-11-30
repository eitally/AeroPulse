import React from 'react';
import { RotateCcw, Timer } from '../icons/PhosphorIcons';
import type { MeetDayQueueItem } from '../../utils/meetDayScheduleHelpers';

export interface MeetDayTrackInstrumentProps {
  item: MeetDayQueueItem;
  schoolMonogram: string;
  running: boolean;
  elapsedMs: number;
  splitsByRunner: Record<string, number[]>;
  totalRecordedRunners: number;
  isSavingHeat: boolean;
  onToggleGun: () => void;
  onReset: () => void;
  onDelegateQr: () => void;
  onOpenFullStopwatch: () => void;
  onTapRunnerSplit: (entryId: string) => void;
  onUndoRunnerSplit: (entryId: string, e: React.MouseEvent) => void;
  onSaveAndNext: () => void;
}

export function formatClockTenths(elapsedMs: number): string {
  const safeMs = Math.max(0, Math.floor(elapsedMs));
  const totalTenths = Math.floor(safeMs / 100);
  const tenths = totalTenths % 10;
  const totalSecs = Math.floor(totalTenths / 10);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function pointOn400mOval(u: number): { x: number; y: number } {
  const cx1 = 105;
  const cx2 = 255;
  const cy = 70;
  const rx = 50;
  const ry = 50;
  const straight = cx2 - cx1;
  const curve = Math.PI * rx;
  const perim = 2 * straight + 2 * curve;
  let d = (((u % 1) + 1) % 1) * perim;
  if (d < straight) return { x: cx2 - d, y: cy - ry };
  d -= straight;
  if (d < curve) {
    const a = -Math.PI / 2 - (d / curve) * Math.PI;
    return { x: cx1 + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
  }
  d -= curve;
  if (d < straight) return { x: cx1 + d, y: cy + ry };
  d -= straight;
  const a = Math.PI / 2 - (d / curve) * Math.PI;
  return { x: cx2 + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
}

export const MeetDayTrackInstrument: React.FC<MeetDayTrackInstrumentProps> = ({
  item,
  schoolMonogram,
  running,
  elapsedMs,
  splitsByRunner,
  totalRecordedRunners,
  isSavingHeat,
  onToggleGun,
  onReset,
  onDelegateQr,
  onOpenFullStopwatch,
  onTapRunnerSplit,
  onUndoRunnerSplit,
  onSaveAndNext,
}) => {
  const radius = 74;
  const circumference = 2 * Math.PI * radius;
  const secsFraction = (elapsedMs % 60_000) / 60_000;
  const dashOffset = circumference * (1 - secsFraction);

  const tapePins = item.athletes
    .map((ath) => {
      const list = splitsByRunner[ath.entryId] || [];
      const last = list[list.length - 1];
      return last !== undefined
        ? {
            id: ath.entryId,
            firstName: ath.name.split(' ')[0],
            secs: last,
          }
        : null;
    })
    .filter((p): p is { id: string; firstName: string; secs: number } => Boolean(p))
    .sort((a, b) => a.secs - b.secs);

  const minSecs = tapePins.length > 0 ? tapePins[0].secs : 0;
  const maxSecs =
    tapePins.length > 1 ? Math.max(minSecs + 4, tapePins[tapePins.length - 1].secs + 1.5) : minSecs + 8;

  return (
    <div className="space-y-4">
      {/* Dark Trackside Instrument Stage: Radial Chronometer + Live 400m Oval + Finish Tape */}
      <div
        data-testid="meet-day-track-instrument"
        className="rounded-2xl bg-[#141514] text-[#F7F5F0] p-4 sm:p-5 space-y-4 shadow-sm"
      >
        <div className="grid grid-cols-1 md:grid-cols-[168px_1fr] gap-5 items-center">
          {/* Tactile 60s Radial-Sweep Chronometer */}
          <div className="relative w-[168px] h-[168px] mx-auto md:mx-0 flex items-center justify-center shrink-0">
            <svg
              width="168"
              height="168"
              viewBox="0 0 168 168"
              aria-hidden="true"
              className="absolute inset-0 -rotate-90"
            >
              <circle
                cx="84"
                cy="84"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="4"
              />
              <circle
                cx="84"
                cy="84"
                r={radius}
                fill="none"
                stroke="var(--ap-school-accent, #DF5A42)"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={circumference.toFixed(1)}
                strokeDashoffset={dashOffset.toFixed(1)}
              />
            </svg>
            <div className="relative z-10 text-center">
              <div
                data-testid="meet-day-live-clock"
                className="font-mono tabular-nums text-3xl sm:text-[34px] font-extrabold tracking-tight leading-none text-[#F7F5F0]"
              >
                {formatClockTenths(elapsedMs)}
              </div>
              <div className="mt-1.5 text-[11px] font-semibold uppercase tracking-widest text-stone-400">
                {running ? 'Clock Live' : elapsedMs > 0 ? 'Paused' : 'Ready'}
              </div>
            </div>
          </div>

          {/* Right Side of Instrument: Heading + Live 400m Oval + Single-Accent Controls */}
          <div className="space-y-3 min-w-0">
            <div>
              <div className="text-lg font-extrabold leading-tight text-[#F7F5F0]">
                {item.eventCode} · {item.divisionLabel}
              </div>
              <div className="text-xs text-stone-400">
                {item.heatOrFlightLabel} · {item.scheduledTimeLabel} · {item.athletes.length}{' '}
                runner{item.athletes.length === 1 ? '' : 's'}
              </div>
            </div>

            {/* Custom 400m Oval Track SVG */}
            <svg
              data-testid="meet-day-oval-svg"
              viewBox="0 0 360 140"
              role="img"
              aria-label={`Live 400m oval track view for ${item.eventCode}`}
              className="w-full max-w-[380px] h-auto block"
            >
              <rect
                x="44"
                y="10"
                width="272"
                height="120"
                rx="60"
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="18"
              />
              <rect
                x="55"
                y="20"
                width="250"
                height="100"
                rx="50"
                fill="none"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
              <line x1="255" y1="110" x2="255" y2="132" stroke="#FFFFFF" strokeWidth="2.5" />
              <text
                x="255"
                y="138"
                textAnchor="middle"
                fill="rgba(255,255,255,0.55)"
                fontSize="8"
                fontWeight="700"
                fontFamily="monospace"
              >
                FINISH
              </text>
              <text
                x="180"
                y="68"
                textAnchor="middle"
                fill="rgba(255,255,255,0.22)"
                fontSize="11"
                fontWeight="800"
                letterSpacing="3"
              >
                {schoolMonogram} · 400M
              </text>
              <text
                x="180"
                y="82"
                textAnchor="middle"
                fill="rgba(255,255,255,0.45)"
                fontSize="9"
                fontFamily="monospace"
              >
                {running ? 'LIVE LAP TRACKING' : 'READY ON MARKS'}
              </text>
              {item.athletes.slice(0, 8).map((ath, idx) => {
                const splits = splitsByRunner[ath.entryId] || [];
                const u =
                  elapsedMs > 0
                    ? ((elapsedMs / 66_000) * (1 - idx * 0.03) + splits.length * 0.02) % 1
                    : 0.72 + idx * 0.015;
                const pos = pointOn400mOval(u);
                return (
                  <circle
                    key={ath.entryId}
                    cx={pos.x.toFixed(1)}
                    cy={pos.y.toFixed(1)}
                    r={idx === 0 ? 6 : 4.5}
                    fill={idx === 0 ? 'var(--ap-school-accent, #DF5A42)' : '#F7F5F0'}
                    stroke="#141514"
                    strokeWidth="2"
                  />
                );
              })}
            </svg>

            {/* Primary Control Row: Strict 1 Primary Color + Quiet Neutral Secondary */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="meet-day-gun-btn"
                onClick={onToggleGun}
                className="ap-btn-primary !min-h-[44px] px-5 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Timer className="w-4 h-4" />
                <span>{running ? 'Pause Clock' : elapsedMs > 0 ? 'Resume' : 'Start Gun'}</span>
              </button>
              <button
                type="button"
                data-testid="meet-day-reset-btn"
                onClick={onReset}
                className="min-h-[44px] px-3.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#F7F5F0] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                data-testid="meet-day-delegate-qr-btn"
                onClick={onDelegateQr}
                className="min-h-[44px] px-3.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#F7F5F0] cursor-pointer"
              >
                Delegate (QR)
              </button>
              <button
                type="button"
                data-testid="meet-day-full-stopwatch-btn"
                onClick={onOpenFullStopwatch}
                className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-stone-300 hover:text-white hover:underline cursor-pointer"
              >
                Full Stopwatch ↗
              </button>
            </div>
          </div>
        </div>

        {/* Rolling FinishLynx Finish-Tape Strip */}
        <div
          data-testid="meet-day-finish-tape"
          className="pt-3 border-t border-white/10 space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-mono text-stone-400">
            <span className="uppercase tracking-wider font-bold">Finish Tape · Split Spacing</span>
            <span>
              {tapePins.length > 0
                ? `${tapePins.length} runner${tapePins.length === 1 ? '' : 's'} pinned`
                : 'Tap any lane below to drop a split pin'}
            </span>
          </div>
          <div
            className="relative h-12 border-y border-white/15 overflow-hidden"
            style={{
              backgroundImage:
                'repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 28px)',
            }}
          >
            {tapePins.map((p) => {
              const leftPct = 6 + ((p.secs - minSecs) / Math.max(0.5, maxSecs - minSecs)) * 78;
              return (
                <div
                  key={p.id}
                  style={{ left: `${leftPct.toFixed(1)}%` }}
                  className="absolute top-0 bottom-0 w-[2px] bg-[var(--ap-school-accent)]"
                >
                  <span className="absolute top-1 left-1.5 whitespace-nowrap text-[11px] font-bold text-[#F7F5F0]">
                    {p.firstName}
                  </span>
                  <span className="absolute bottom-1 left-1.5 whitespace-nowrap font-mono text-[10px] text-stone-300">
                    {formatClockTenths(p.secs * 1000)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Editorial Full-Bleed Lane Tap Strips (Zero Box-Inside-Box Clutter) */}
      <div className="rounded-2xl liquid-glass overflow-hidden">
        <div className="px-4 py-2.5 border-b-2 border-ap-ink dark:border-ap-chalk/40 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark">
            Tap Athlete Lane to Split ({totalRecordedRunners}/{item.athletes.length})
          </span>
          <button
            type="button"
            data-testid="meet-day-save-next-btn"
            disabled={isSavingHeat}
            onClick={onSaveAndNext}
            className="ap-btn-primary !min-h-[36px] px-3.5 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {isSavingHeat
              ? 'Saving…'
              : totalRecordedRunners > 0
                ? `Save ${totalRecordedRunners} & Next Event →`
                : 'Next Event →'}
          </button>
        </div>

        <div className="divide-y divide-ap-frame/15 dark:divide-ap-edge-dark">
          {item.athletes.map((ath, idx) => {
            const splits = splitsByRunner[ath.entryId] || [];
            const lastSplit = splits[splits.length - 1];
            return (
              <div
                key={ath.entryId}
                role="button"
                tabIndex={0}
                data-testid={`meet-day-runner-card-${idx}`}
                onClick={() => onTapRunnerSplit(ath.entryId)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onTapRunnerSplit(ath.entryId);
                  }
                }}
                className={`px-4 py-3 min-h-[72px] flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                  lastSplit !== undefined
                    ? 'bg-[var(--ap-school-accent-tint)] border-l-4 border-l-[var(--ap-school-accent)]'
                    : 'hover:bg-ap-inset/60 dark:hover:bg-ap-turf'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-full shrink-0 inline-flex items-center justify-center font-mono text-xs font-extrabold border ${
                      lastSplit !== undefined
                        ? 'bg-[var(--ap-school-accent)] text-[var(--ap-school-accent-ink)] border-transparent'
                        : 'border-ap-frame/25 dark:border-ap-edge-dark text-ap-ink dark:text-ap-chalk'
                    }`}
                  >
                    {ath.laneOrHip || `#${idx + 1}`}
                  </span>
                  <div className="min-w-0">
                    <div className="text-base font-extrabold text-ap-ink dark:text-ap-chalk truncate">
                      {ath.name}
                    </div>
                    <div className="text-xs font-mono text-ap-muted dark:text-ap-muted-dark truncate">
                      {ath.seedMark ? `Seed ${ath.seedMark}` : 'No seed'}
                      {splits.length > 0
                        ? ` · ${splits.map((s, i) => `L${i + 1} ${formatClockTenths(s * 1000)}`).join(' · ')}`
                        : ''}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                  {lastSplit !== undefined ? (
                    <>
                      <div className="font-mono tabular-nums text-2xl font-black text-ap-ink dark:text-ap-chalk leading-none">
                        {formatClockTenths(lastSplit * 1000)}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-2xs font-bold ap-text-brand">
                          Lap {splits.length}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => onUndoRunnerSplit(ath.entryId, e)}
                          className="text-2xs font-semibold text-ap-muted hover:text-rose-600 underline cursor-pointer"
                        >
                          Undo
                        </button>
                      </div>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-ap-muted dark:text-ap-muted-dark">
                      Tap to split
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Always-Visible Recorded Splits Summary Footer */}
        <div
          data-testid="meet-day-recorded-splits-table"
          className="px-4 py-2.5 bg-ap-inset/60 dark:bg-ap-turf/70 border-t border-ap-frame/15 dark:border-ap-edge-dark space-y-1 text-xs"
        >
          {item.athletes.map((ath) => {
            const list = splitsByRunner[ath.entryId] || [];
            return (
              <div key={`split-row-${ath.entryId}`} className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-ap-ink dark:text-ap-chalk min-w-[130px]">
                  {ath.name}
                </span>
                <span className="font-mono tabular-nums text-ap-muted dark:text-ap-muted-dark">
                  {list.length > 0
                    ? list.map((s, i) => `L${i + 1}: ${formatClockTenths(s * 1000)}`).join('  ·  ')
                    : 'No splits yet'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
