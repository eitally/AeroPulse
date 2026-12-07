import React, { useState } from 'react';

interface ReadinessDualArcDialProps {
  readinessScore: number;
  isCalibrating?: boolean;
  impactAcwr?: number | null;
  hrvLatestMs?: number;
  hrv7dAvgMs?: number;
  sleepHours?: number;
  sleepScore?: number;
  rhrLatestBpm?: number;
  size?: 'sm' | 'md';
}

/**
 * Converts 7d/28d mechanical impact ratio (ACWR) onto a SAME-POLARITY 0–100% Leg Freshness scale
 * so BOTH concentric rings read identically: Full = Ready to push, Short = Protect/Recover.
 * Safe corridor (0.8–1.2x) maps to 80–100% green; 1.4x maps to ~60% amber; 2.0x maps to ~26% red.
 */
export function computeLegFreshnessPct(impactAcwr: number | null | undefined): number | null {
  if (typeof impactAcwr !== 'number' || !Number.isFinite(impactAcwr) || impactAcwr <= 0) {
    return null;
  }
  if (impactAcwr <= 1.05) return 96;
  if (impactAcwr <= 1.25) {
    return Math.round(96 - ((impactAcwr - 1.05) / 0.2) * 18);
  }
  return Math.max(14, Math.min(78, Math.round(78 - ((impactAcwr - 1.25) / 0.85) * 58)));
}

/**
 * MeetReady Same-Polarity Dual-Arc Readiness Dial.
 * Outer arc = Engine Readiness (0–100%, Full = Ready).
 * Inner arc = Leg Freshness (0–100%, Full = Fresh, Short = Elevated mechanical impact).
 * Includes an interactive non-occluding hover/focus explanation popover beside the dial.
 */
export const ReadinessDualArcDial: React.FC<ReadinessDualArcDialProps> = ({
  readinessScore,
  isCalibrating = false,
  impactAcwr = null,
  hrvLatestMs,
  hrv7dAvgMs,
  sleepHours,
  sleepScore,
  rhrLatestBpm,
  size = 'md',
}) => {
  const [showInfo, setShowInfo] = useState(false);

  const dim = size === 'sm' ? 56 : 104;
  const cx = dim / 2;
  const cy = dim / 2;
  const outerR = size === 'sm' ? 23 : 44;
  const innerR = size === 'sm' ? 16 : 33;
  const strokeOuter = size === 'sm' ? 4.5 : 7.5;
  const strokeInner = size === 'sm' ? 3.5 : 5.5;

  const outerCirc = 2 * Math.PI * outerR;
  const innerCirc = 2 * Math.PI * innerR;

  const cardioFrac = isCalibrating ? 0 : Math.max(0.05, Math.min(1, readinessScore / 100));
  const legFreshnessPct = computeLegFreshnessPct(impactAcwr);
  const hasImpact = legFreshnessPct !== null && typeof impactAcwr === 'number';
  const innerFrac = hasImpact ? Math.max(0.1, Math.min(1, legFreshnessPct / 100)) : 0;

  const innerColor = !hasImpact
    ? '#10B981'
    : legFreshnessPct! < 45
      ? '#EF4444'
      : legFreshnessPct! < 72
        ? '#F59E0B'
        : '#10B981';

  return (
    <div
      data-testid={size === 'md' ? 'readiness-dual-arc-dial' : 'readiness-dual-arc-dial-sm'}
      className="relative inline-flex items-center justify-center shrink-0 select-none cursor-help focus:outline-none"
      style={{ width: dim, height: dim }}
      role="img"
      tabIndex={size === 'md' ? 0 : undefined}
      onMouseEnter={() => size === 'md' && setShowInfo(true)}
      onMouseLeave={() => setShowInfo(false)}
      onFocus={() => size === 'md' && setShowInfo(true)}
      onBlur={() => setShowInfo(false)}
      onClick={() => size === 'md' && setShowInfo((prev) => !prev)}
      aria-label={
        isCalibrating
          ? 'Morning readiness calibrating'
          : `Engine readiness ${readinessScore} out of 100${hasImpact ? `, leg freshness ${legFreshnessPct}% (${impactAcwr!.toFixed(2)}x 7-day impact)` : ''}`
      }
    >
      <svg width={dim} height={dim} viewBox={`0 0 ${dim} ${dim}`} className="-rotate-90">
        {/* Outer Track (Engine Readiness 0-100%) */}
        <circle
          cx={cx}
          cy={cy}
          r={outerR}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeOuter}
          className="text-stone-300/75 dark:text-white/10"
        />
        {cardioFrac > 0 && (
          <circle
            cx={cx}
            cy={cy}
            r={outerR}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeOuter}
            strokeLinecap="round"
            strokeDasharray={`${(outerCirc * cardioFrac).toFixed(1)} ${outerCirc.toFixed(1)}`}
            className="text-[#1E4D36] dark:text-[#34D399] transition-all duration-500"
          />
        )}

        {/* Inner Track (Same-Polarity Leg Freshness 0-100%) */}
        {hasImpact && (
          <>
            <circle
              cx={cx}
              cy={cy}
              r={innerR}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeInner}
              className="text-stone-300/55 dark:text-white/10"
            />
            <circle
              cx={cx}
              cy={cy}
              r={innerR}
              fill="none"
              stroke={innerColor}
              strokeWidth={strokeInner}
              strokeLinecap="round"
              strokeDasharray={`${(innerCirc * innerFrac).toFixed(1)} ${innerCirc.toFixed(1)}`}
              className="transition-all duration-500"
            />
          </>
        )}
      </svg>

      {/* Centered Condensed Race-Bib Numeral */}
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className={`font-display font-extrabold tabular-nums text-ap-ink dark:text-ap-chalk ${
            size === 'sm' ? 'text-lg' : 'text-[30px]'
          }`}
        >
          {isCalibrating || readinessScore === 0 ? '—' : readinessScore}
        </span>
        {size === 'md' && !isCalibrating && readinessScore > 0 && (
          <span
            className="text-[8.5px] font-mono font-bold uppercase tracking-wider mt-0.5"
            style={{ color: hasImpact && legFreshnessPct! < 45 ? '#DC2626' : undefined }}
          >
            {hasImpact ? `LEGS ${legFreshnessPct}%` : '/ 100'}
          </span>
        )}
      </div>

      {/* Non-Occluding Side Popover (Anchored to Right of Dial — Never Covers HRV/Sleep Below) */}
      {size === 'md' && showInfo && !isCalibrating && (
        <div
          role="tooltip"
          data-testid="readiness-ring-hover-tooltip"
          className="absolute left-full top-1/2 -translate-y-1/2 ml-2.5 z-40 w-[264px] rounded-md bg-[#121413] text-[#F6F3EC] border border-[#D8FF2A]/45 p-2.5 shadow-xl text-[10.5px] leading-snug pointer-events-none"
        >
          <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#D8FF2A] pb-1 mb-1.5 border-b border-white/15">
            Both Rings: Full = Ready (0–100%)
          </div>
          <div className="space-y-1.5">
            <div>
              <span className="font-bold text-[#4ADE80]">● Outer — Engine ({readinessScore}%):</span>{' '}
              Autonomic readiness from{' '}
              {hrvLatestMs ? `HRV ${hrvLatestMs}ms${hrv7dAvgMs ? ` (avg ${hrv7dAvgMs})` : ''}` : 'training balance'}
              {sleepHours ? `, Sleep ${sleepHours}h${sleepScore ? ` (${sleepScore})` : ''}` : ''}
              {rhrLatestBpm ? `, RHR ${rhrLatestBpm} bpm` : ''}.
            </div>
            {hasImpact && (
              <div>
                <span className="font-bold" style={{ color: innerColor }}>
                  ● Inner — Leg Freshness ({legFreshnessPct}%):
                </span>{' '}
                7-day running impact is <strong className="font-mono">{impactAcwr!.toFixed(2)}×</strong> your 28d baseline (safe corridor 0.8–1.2× = 80–100% fresh).
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
