import React from 'react';

interface ReadinessDualArcDialProps {
  readinessScore: number;
  isCalibrating?: boolean;
  impactAcwr?: number | null;
  size?: 'sm' | 'md';
}

/**
 * MeetReady "Recovery vs. Run Impact" Dual-Arc Readiness Dial.
 * Outer arc = Morning Recovery (0–100, Infield Pine / Starter Volt).
 * Inner arc = 7-Day Running Impact Ratio (0–2.0x; Teal normal, Starter Volt elevated).
 */
export const ReadinessDualArcDial: React.FC<ReadinessDualArcDialProps> = ({
  readinessScore,
  isCalibrating = false,
  impactAcwr = null,
  size = 'md',
}) => {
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
  const hasImpact = typeof impactAcwr === 'number' && Number.isFinite(impactAcwr) && impactAcwr > 0;
  const impactFrac = hasImpact ? Math.max(0.08, Math.min(1, impactAcwr / 2.0)) : 0;
  const isElevated = hasImpact && impactAcwr >= 1.25;

  return (
    <div
      data-testid={size === 'md' ? 'readiness-dual-arc-dial' : 'readiness-dual-arc-dial-sm'}
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: dim, height: dim }}
      role="img"
      aria-label={
        isCalibrating
          ? 'Morning readiness calibrating'
          : `Morning recovery ${readinessScore} out of 100${hasImpact ? `, 7-day run impact ${impactAcwr!.toFixed(2)}x` : ''}`
      }
    >
      <svg width={dim} height={dim} viewBox={`0 0 ${dim} ${dim}`} className="-rotate-90">
        {/* Outer Track (Morning Recovery) */}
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

        {/* Inner Track (7-Day Run Impact) */}
        {hasImpact && (
          <>
            <circle
              cx={cx}
              cy={cy}
              r={innerR}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeInner}
              className="text-stone-300/60 dark:text-white/10"
            />
            <circle
              cx={cx}
              cy={cy}
              r={innerR}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeInner}
              strokeLinecap="round"
              strokeDasharray={`${(innerCirc * impactFrac).toFixed(1)} ${innerCirc.toFixed(1)}`}
              className={
                isElevated
                  ? 'text-[#B83A24] dark:text-[#F07A65] transition-all duration-500'
                  : 'text-[#0D9488] dark:text-[#2DD4BF] transition-all duration-500'
              }
            />
          </>
        )}
      </svg>

      {/* Clean Center Score (/100) */}
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className={`font-display font-extrabold tabular-nums text-ap-ink dark:text-ap-chalk ${
            size === 'sm' ? 'text-lg' : 'text-[28px]'
          }`}
        >
          {isCalibrating || readinessScore === 0 ? '—' : readinessScore}
        </span>
        {size === 'md' && !isCalibrating && readinessScore > 0 && (
          <span className="text-[11px] font-mono font-semibold text-ap-muted dark:text-ap-muted-dark mt-0.5">
            /100
          </span>
        )}
      </div>
    </div>
  );
};
