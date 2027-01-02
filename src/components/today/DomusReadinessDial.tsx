import React, { useMemo, useState } from 'react';

export type ReadinessTone = 'prime' | 'caution' | 'strained';

export interface DomusReadinessDialProps {
  readinessScore: number;
  legFreshnessPct: number | null;
  impactAcwr?: number | null;
  isCalibrating?: boolean;
  isHighImpact?: boolean;
  hrvLatestMs?: number;
  hrv7dAvgMs?: number;
  sleepHours?: number;
  sleepScore?: number;
  rhrLatestBpm?: number;
  sizePx?: number;
  /** Compact miniature horological dial (62–68px): shows bold centered score + two-tone rings only. */
  compact?: boolean;
}

const CX = 140;
const CY = 140;
const START_DEG = -135;
const SWEEP_DEG = 270;
const TICK_COUNT = 55;

const TONE_CLASS: Record<ReadinessTone, string> = {
  prime: 'text-[#1E4D36] dark:text-[#34D399]',
  caution: 'text-[#9A6414] dark:text-[#FBBF24]',
  strained: 'text-[#B83A24] dark:text-[#F07A65]',
};

const TONE_STROKE_CLASS: Record<ReadinessTone, string> = {
  prime: 'stroke-[#1E4D36] dark:stroke-[#34D399]',
  caution: 'stroke-[#9A6414] dark:stroke-[#FBBF24]',
  strained: 'stroke-[#B83A24] dark:stroke-[#F07A65]',
};

function polarToCartesian(r: number, degFromTop: number): { x: number; y: number } {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return {
    x: CX + r * Math.cos(rad),
    y: CY + r * Math.sin(rad),
  };
}

function describeArc(r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(r, startDeg);
  const end = polarToCartesian(r, endDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Domus-inspired sculptural recessed-stone horological Readiness Dial for mobile (<768px).
 * Zero blur filters, zero scaled SVG text — crisp HTML readout inside a carved plaster bezel.
 */
export const DomusReadinessDial: React.FC<DomusReadinessDialProps> = ({
  readinessScore,
  legFreshnessPct,
  impactAcwr = null,
  isCalibrating = false,
  isHighImpact = false,
  hrvLatestMs,
  hrv7dAvgMs,
  sleepHours,
  sleepScore,
  rhrLatestBpm,
  sizePx = 220,
  compact = false,
}) => {
  const [showInfo, setShowInfo] = useState(false);

  const clampedScore = isCalibrating
    ? 0
    : Math.max(0, Math.min(100, Math.round(readinessScore)));
  const clampedLegs =
    legFreshnessPct !== null
      ? Math.max(0, Math.min(100, Math.round(legFreshnessPct)))
      : null;

  const tone: ReadinessTone = isCalibrating
    ? 'caution'
    : isHighImpact || (clampedLegs !== null && clampedLegs < 45)
      ? 'strained'
      : clampedScore < 72 || (clampedLegs !== null && clampedLegs < 70)
        ? 'caution'
        : 'prime';

  // Two-tone Domus calm polarity: outer 55 energy ticks reflect the engine score (Infield Pine
  // when 91/strong!), while inner leg-freshness arc reflects orthopedic impact (Mondo Clay when strained).
  const engineTone: ReadinessTone = isCalibrating
    ? 'caution'
    : clampedScore >= 72
      ? 'prime'
      : clampedScore >= 55
        ? 'caution'
        : 'strained';

  const kickerLabel = isCalibrating
    ? 'WAIT'
    : isHighImpact || (clampedLegs !== null && clampedLegs < 45)
      ? 'EASY'
      : clampedScore < 55
        ? 'REST'
        : clampedScore < 72
          ? 'EASY'
          : 'READY';

  const subLabel = isCalibrating
    ? 'Calibrating'
    : clampedLegs !== null
      ? `Legs ${clampedLegs}% fresh`
      : 'Out of 100';

  const legTone: ReadinessTone =
    clampedLegs === null
      ? 'prime'
      : clampedLegs < 45
        ? 'strained'
        : clampedLegs < 70
          ? 'caution'
          : 'prime';

  const ticks = useMemo(() => {
    const activeMaxIdx = isCalibrating
      ? -1
      : Math.round((clampedScore / 100) * (TICK_COUNT - 1));
    return Array.from({ length: TICK_COUNT }, (_, idx) => {
      const deg = START_DEG + (idx / (TICK_COUNT - 1)) * SWEEP_DEG;
      const isMajor = idx % 6 === 0;
      const rInner = isMajor ? 100 : 103;
      const rOuter = 119;
      const p1 = polarToCartesian(rInner, deg);
      const p2 = polarToCartesian(rOuter, deg);
      return {
        idx,
        isMajor,
        active: idx <= activeMaxIdx,
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
      };
    });
  }, [clampedScore, isCalibrating]);

  const targetDeg = START_DEG + (clampedScore / 100) * SWEEP_DEG;
  const needleInner = polarToCartesian(98, targetDeg);
  const needleOuter = polarToCartesian(122, targetDeg);
  const jewelPos = polarToCartesian(121, targetDeg);

  const engineTrackPath = useMemo(
    () => describeArc(114, START_DEG, START_DEG + SWEEP_DEG),
    []
  );
  const engineValuePath = useMemo(() => {
    if (isCalibrating || clampedScore <= 0) return '';
    return describeArc(114, START_DEG, START_DEG + Math.max(4, (clampedScore / 100) * SWEEP_DEG));
  }, [isCalibrating, clampedScore]);

  const legTrackPath = useMemo(
    () => describeArc(compact ? 93 : 96, START_DEG, START_DEG + SWEEP_DEG),
    [compact]
  );
  const legValuePath = useMemo(() => {
    if (clampedLegs === null || clampedLegs <= 0) return '';
    const endDeg = START_DEG + Math.max(4, (clampedLegs / 100) * SWEEP_DEG);
    return describeArc(compact ? 93 : 96, START_DEG, endDeg);
  }, [clampedLegs, compact]);

  return (
    <div
      data-testid="readiness-dual-arc-dial"
      className="relative inline-flex items-center justify-center shrink-0 select-none cursor-pointer focus:outline-none"
      style={{ width: sizePx, height: sizePx }}
      role="img"
      tabIndex={0}
      onFocus={() => setShowInfo(true)}
      onBlur={() => setShowInfo(false)}
      onClick={() => setShowInfo((prev) => !prev)}
      aria-label={
        isCalibrating
          ? 'Morning readiness calibrating'
          : `Readiness ${clampedScore} out of 100${
              clampedLegs !== null
                ? `, leg freshness ${clampedLegs}%${
                    typeof impactAcwr === 'number' && impactAcwr > 0
                      ? ` (${impactAcwr.toFixed(2)}x recent impact)`
                      : ''
                  }`
                : ''
            }`
      }
    >
      <div className="mr-domus-dial-shell w-full h-full">
        <svg
          width={sizePx}
          height={sizePx}
          viewBox="0 0 280 280"
          className="w-full h-full block"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="mr-bezel" x1="15%" y1="5%" x2="85%" y2="95%">
              <stop offset="0%" style={{ stopColor: 'var(--mr-dial-bezel-a)' }} />
              <stop offset="52%" style={{ stopColor: 'var(--mr-dial-bezel-b)' }} />
              <stop offset="100%" style={{ stopColor: 'var(--mr-dial-bezel-c)' }} />
            </linearGradient>
            <radialGradient id="mr-track" cx="50%" cy="38%" r="65%">
              <stop offset="0%" style={{ stopColor: 'var(--mr-dial-track-a)' }} />
              <stop offset="100%" style={{ stopColor: 'var(--mr-dial-track-b)' }} />
            </radialGradient>
            <radialGradient id="mr-aperture" cx="50%" cy="30%" r="72%">
              <stop offset="0%" style={{ stopColor: 'var(--mr-dial-aperture-a)' }} />
              <stop offset="100%" style={{ stopColor: 'var(--mr-dial-aperture-b)' }} />
            </radialGradient>
          </defs>

          {/* 1. Outer Carved Bezel */}
          <circle
            cx={CX}
            cy={CY}
            r="134"
            fill="url(#mr-bezel)"
            style={{ stroke: 'var(--mr-dial-bezel-stroke)' }}
            strokeWidth="1.1"
          />

          {/* 2. Recessed Track Channel */}
          <circle
            cx={CX}
            cy={CY}
            r="122"
            fill="url(#mr-track)"
            style={{ stroke: 'var(--mr-dial-track-stroke)' }}
            strokeWidth="1"
          />

          {/* 3. Outer Energy Ring (bold arc when compact, 55 fine radial ticks when full-size) */}
          {compact ? (
            <g>
              <path
                d={engineTrackPath}
                fill="none"
                style={{ stroke: 'var(--mr-dial-track-stroke)' }}
                strokeWidth="12"
                strokeLinecap="round"
              />
              {engineValuePath && (
                <path
                  d={engineValuePath}
                  fill="none"
                  className={TONE_STROKE_CLASS[engineTone]}
                  strokeWidth="12"
                  strokeLinecap="round"
                />
              )}
              {ticks
                .filter((t) => t.isMajor)
                .map((t) => (
                  <line
                    key={t.idx}
                    x1={t.x1.toFixed(2)}
                    y1={t.y1.toFixed(2)}
                    x2={t.x2.toFixed(2)}
                    y2={t.y2.toFixed(2)}
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    className={t.active ? TONE_STROKE_CLASS[engineTone] : undefined}
                    style={t.active ? { opacity: 0.45 } : { stroke: 'var(--mr-dial-tick-idle)', opacity: 0.55 }}
                  />
                ))}
            </g>
          ) : (
            <g>
              {ticks.map((t) => (
                <line
                  key={t.idx}
                  x1={t.x1.toFixed(2)}
                  y1={t.y1.toFixed(2)}
                  x2={t.x2.toFixed(2)}
                  y2={t.y2.toFixed(2)}
                  strokeWidth={t.isMajor ? 1.8 : 1.15}
                  strokeLinecap="round"
                  className={t.active ? TONE_STROKE_CLASS[engineTone] : undefined}
                  style={t.active ? undefined : { stroke: 'var(--mr-dial-tick-idle)' }}
                />
              ))}
            </g>
          )}

          {/* 4. Same-Polarity Leg Freshness Inner Arc */}
          {clampedLegs !== null && (
            <g>
              <path
                d={legTrackPath}
                fill="none"
                style={{ stroke: 'var(--mr-dial-track-stroke)' }}
                strokeWidth={compact ? 11 : 3.5}
                strokeLinecap="round"
              />
              {legValuePath && (
                <path
                  d={legValuePath}
                  fill="none"
                  className={TONE_STROKE_CLASS[legTone]}
                  strokeWidth={compact ? 11 : 3.5}
                  strokeLinecap="round"
                />
              )}
            </g>
          )}

          {/* 5. Recessed Stone Aperture Disc */}
          <circle
            cx={CX}
            cy={CY}
            r="89"
            fill="url(#mr-aperture)"
            style={{ stroke: 'var(--mr-dial-track-stroke)' }}
            strokeWidth="0.9"
          />

          {/* 6. Pointer Needle & Jewel Bead */}
          {!isCalibrating && (
            <g>
              <line
                x1={needleInner.x.toFixed(2)}
                y1={needleInner.y.toFixed(2)}
                x2={needleOuter.x.toFixed(2)}
                y2={needleOuter.y.toFixed(2)}
                className={TONE_STROKE_CLASS[engineTone]}
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle
                cx={jewelPos.x.toFixed(2)}
                cy={jewelPos.y.toFixed(2)}
                r="3.2"
                className={TONE_STROKE_CLASS[tone]}
                strokeWidth="1.9"
                style={{ fill: 'var(--mr-dial-bead-fill)' }}
              />
            </g>
          )}
        </svg>
      </div>

      {/* 7. Crisp Centered HTML Readout (Zero Scaled SVG Text) */}
      <div className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center ${compact ? 'px-1' : 'px-6'}`}>
        {compact ? (
          <span
            className={`font-display ${sizePx <= 48 ? 'text-[17px]' : 'text-[20px]'} font-bold leading-none tabular-nums tracking-[-0.02em] text-[#121413] dark:text-[#F6F3EC]`}
          >
            {isCalibrating ? '—' : clampedScore}
          </span>
        ) : (
          <>
            <span
              className={`text-[11px] font-semibold tracking-[0.14em] uppercase leading-none ${TONE_CLASS[tone]}`}
            >
              {kickerLabel}
            </span>
            <span className="font-display text-[58px] font-semibold leading-none tabular-nums tracking-[-0.02em] text-[#121413] dark:text-[#F6F3EC] mt-1">
              {isCalibrating ? '—' : clampedScore}
            </span>
            <span className="text-[12.5px] font-medium tabular-nums text-[#524E46] dark:text-[#A39E93] mt-1.5 leading-none">
              {subLabel}
            </span>
          </>
        )}
      </div>

      {/* Optional Tap/Focus Explanation Popover (Centered Below Dial, Never Clips on 390px) */}
      {showInfo && !isCalibrating && (
        <div
          role="tooltip"
          data-testid="readiness-ring-hover-tooltip"
          className="absolute left-1/2 -translate-x-1/2 top-full mt-2 z-40 w-[268px] max-w-[calc(100vw-32px)] rounded-2xl bg-[#121413] text-[#F6F3EC] border border-[#D8FF2A]/45 p-3 text-xs leading-snug shadow-xl pointer-events-none text-left"
        >
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#D8FF2A] pb-1 mb-1.5 border-b border-white/15">
            Both scales: full = ready to push
          </div>
          <div className="space-y-1">
            <div>
              <strong>Outer dial ({clampedScore}%):</strong>{' '}
              {sleepHours ? `Sleep ${sleepHours.toFixed(1)}h${sleepScore ? ` (${sleepScore})` : ''}` : 'Recent balance'}
              {rhrLatestBpm ? `, resting HR ${rhrLatestBpm} bpm` : ''}
              {hrvLatestMs ? `, recovery ${hrvLatestMs} ms${hrv7dAvgMs ? ` (avg ${hrv7dAvgMs})` : ''}` : ''}.
            </div>
            {clampedLegs !== null && (
              <div>
                <strong>Inner arc ({clampedLegs}%):</strong> Leg freshness based on how hard this week&apos;s running impact compares to your usual month.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
