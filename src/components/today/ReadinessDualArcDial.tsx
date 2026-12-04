import React from 'react';

interface ReadinessDualArcDialProps {
  readinessScore: number;
  isCalibrating?: boolean;
  impactAcwr?: number | null;
  size?: 'sm' | 'md';
}

/**
 * MeetReady signature "Engine vs. Chassis" Dual-Arc Readiness Dial.
 * Outer arc = Autonomic / Cardio Readiness (0–100, Infield Pine / Starter Volt).
 * Inner arc = Eccentric Leg Impact ACWR (0–2.2x, Teal -> Amber -> Mondo Clay redline).
 */
export const ReadinessDualArcDial: React.FC<ReadinessDualArcDialProps> = ({
  readinessScore,
  isCalibrating = false,
  impactAcwr = null,
  size = 'md',
}) => {
  const dim = size === 'sm' ? 56 : 112;
  const cx = dim / 2;
  const cy = dim / 2;
  const outerR = size === 'sm' ? 23 : 46;
  const innerR = size === 'sm' ? 16 : 35;
  const strokeOuter = size === 'sm' ? 4.5 : 7.5;
  const strokeInner = size === 'sm' ? 3.5 : 5.5;

  const outerCirc = 2 * Math.PI * outerR;
  const innerCirc = 2 * Math.PI * innerR;

  const cardioFrac = isCalibrating ? 0 : Math.max(0.05, Math.min(1, readinessScore / 100));
  const hasImpact = typeof impactAcwr === 'number' && Number.isFinite(impactAcwr) && impactAcwr > 0;
  const impactFrac = hasImpact ? Math.max(0.08, Math.min(1, impactAcwr / 2.2)) : 0;

  const impactColor = !hasImpact
    ? '#0D9488'
    : impactAcwr >= 1.35
      ? '#B83A24'
      : impactAcwr >= 1.18
        ? '#D97706'
        : '#0D9488';

  return (
    <div
      data-testid={size === 'md' ? 'readiness-dual-arc-dial' : 'readiness-dual-arc-dial-sm'}
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: dim, height: dim }}
      role="img"
      aria-label={
        isCalibrating
          ? 'Morning readiness calibrating'
          : `Engine readiness ${readinessScore} out of 100${hasImpact ? `, leg impact ${impactAcwr!.toFixed(2)}x normal` : ''}`
      }
    >
      <svg width={dim} height={dim} viewBox={`0 0 ${dim} ${dim}`} className="-rotate-90">
        {/* Outer Track (Cardio Engine) */}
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
            className="text-[#1E4D36] dark:text-[#D8FF2A] transition-all duration-500"
          />
        )}

        {/* Inner Track (Chassis / Leg Impact ACWR) */}
        {hasImpact && (
          <>
            <circle
              cx={cx}
              cy={cy}
              r={innerR}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeInner}
              className="text-stone-300/55 dark:text-white/8"
            />
            <circle
              cx={cx}
              cy={cy}
              r={innerR}
              fill="none"
              stroke={impactColor}
              strokeWidth={strokeInner}
              strokeLinecap="round"
              strokeDasharray={`${(innerCirc * impactFrac).toFixed(1)} ${innerCirc.toFixed(1)}`}
              className="transition-all duration-500"
            />
          </>
        )}
      </svg>

      {/* Centered Condensed Race-Bib Numeral */}
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className={`font-display font-extrabold tabular-nums text-ap-ink dark:text-ap-chalk ${
            size === 'sm' ? 'text-lg' : 'text-4xl'
          }`}
        >
          {isCalibrating || readinessScore === 0 ? '—' : readinessScore}
        </span>
        {size === 'md' && !isCalibrating && readinessScore > 0 && (
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-ap-muted dark:text-ap-muted-dark mt-0.5">
            {hasImpact ? `${impactAcwr!.toFixed(2)}x leg` : '/ 100'}
          </span>
        )}
      </div>
    </div>
  );
};
