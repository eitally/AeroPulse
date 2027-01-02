import React, { useState } from 'react';
import {
  computeRaceProjectionWhiskerSecs,
  formatWhiskerDelta,
} from '../../utils/atelierMetricsHelpers';

/**
 * Twin Horizontal Balance Beam replacing the scale-distorting concentric donut.
 * Both Aerobic engine and Legs & bone share identical horizontal scale and a dashed 70% baseline plumb line.
 */
export const TwinReadinessBalanceBeam: React.FC<{
  readinessScore: number;
  legFreshnessPct: number | null;
  impactAcwr?: number | null;
  isCalibrating?: boolean;
  hrvLatestMs?: number;
  hrv7dAvgMs?: number;
  sleepHours?: number;
  sleepScore?: number;
  rhrLatestBpm?: number;
  plainLanguageMode?: boolean;
  compact?: boolean;
}> = ({
  readinessScore,
  legFreshnessPct,
  impactAcwr = null,
  isCalibrating = false,
  hrvLatestMs,
  hrv7dAvgMs,
  sleepHours,
  sleepScore,
  rhrLatestBpm,
  plainLanguageMode = false,
  compact = false,
}) => {
  const [showInfo, setShowInfo] = useState(false);
  const enginePct = isCalibrating ? 0 : Math.max(0, Math.min(100, Math.round(readinessScore)));
  const legsPct =
    legFreshnessPct !== null ? Math.max(0, Math.min(100, Math.round(legFreshnessPct))) : null;
  const divergence = legsPct !== null ? legsPct - enginePct : 0;
  const isLimiting = legsPct !== null && legsPct < 45 && enginePct - legsPct >= 25;

  const legBarGradient =
    legsPct === null
      ? 'linear-gradient(90deg, #1E4D36 0%, #2E7D57 100%)'
      : legsPct < 45
        ? 'linear-gradient(90deg, #B83A24 0%, #DC5B3E 100%)'
        : legsPct < 70
          ? 'linear-gradient(90deg, #B45309 0%, #D97706 100%)'
          : 'linear-gradient(90deg, #1E4D36 0%, #2E7D57 100%)';

  return (
    <div
      data-testid="readiness-dual-arc-dial"
      className={`relative flex flex-col w-full focus:outline-none ${compact ? 'gap-1.5' : 'gap-3'}`}
      role="img"
      tabIndex={0}
      onMouseEnter={() => setShowInfo(true)}
      onMouseLeave={() => setShowInfo(false)}
      onFocus={() => setShowInfo(true)}
      onBlur={() => setShowInfo(false)}
      onClick={() => setShowInfo((prev) => !prev)}
      aria-label={
        isCalibrating
          ? 'Morning readiness calibrating'
          : `Engine readiness ${enginePct} out of 100${
              legsPct !== null
                ? `, leg freshness ${legsPct}%${
                    typeof impactAcwr === 'number' && impactAcwr > 0
                      ? ` (${impactAcwr.toFixed(2)}x 7-day impact)`
                      : ''
                  }`
                : ''
            }`
      }
    >
      <div className="grid grid-cols-[100px_minmax(0,1fr)_52px] sm:grid-cols-[124px_minmax(0,1fr)_64px] gap-2.5 sm:gap-3 items-center">
        <span className={`${compact ? 'text-[12px]' : 'text-[13px] sm:text-[15px]'} font-bold text-[#121413] dark:text-[#F6F3EC] truncate`}>
          {plainLanguageMode ? 'Energy engine' : 'Aerobic engine'}
        </span>
        <div className={`${compact ? 'h-2.5' : 'h-3'} rounded-full bg-[#EAE5DA] dark:bg-[#242826] relative overflow-hidden`}>
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${enginePct}%`,
              backgroundImage: 'linear-gradient(90deg, #1E4D36 0%, #2E7D57 100%)',
            }}
          />
          <i
            aria-hidden="true"
            className="absolute top-0 bottom-0 w-0.5 rounded-full bg-[#121413]/45 dark:bg-[#F6F3EC]/50"
            style={{ left: '70%' }}
          />
        </div>
        <span className={`font-display ${compact ? 'text-[20px]' : 'text-[22px] sm:text-[28px]'} font-extrabold leading-none text-right tabular-nums whitespace-nowrap text-[#1E4D36] dark:text-[#86EFAC]`}>
          {isCalibrating ? '—' : `${enginePct}%`}
        </span>
      </div>

      {legsPct !== null && (
        <div className="grid grid-cols-[100px_minmax(0,1fr)_52px] sm:grid-cols-[124px_minmax(0,1fr)_64px] gap-2.5 sm:gap-3 items-center">
          <span className={`${compact ? 'text-[12px]' : 'text-[13px] sm:text-[15px]'} font-bold text-[#121413] dark:text-[#F6F3EC] truncate`}>
            Legs &amp; bone
          </span>
          <div className={`${compact ? 'h-2.5' : 'h-3'} rounded-full bg-[#EAE5DA] dark:bg-[#242826] relative overflow-hidden`}>
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${legsPct}%`, backgroundImage: legBarGradient }}
            />
            <i
              aria-hidden="true"
              className="absolute top-0 bottom-0 w-0.5 rounded-full bg-[#121413]/45 dark:bg-[#F6F3EC]/50"
              style={{ left: '70%' }}
            />
          </div>
          <span
            className={`font-display ${compact ? 'text-[20px]' : 'text-[22px] sm:text-[28px]'} font-extrabold leading-none text-right tabular-nums whitespace-nowrap ${
              legsPct < 45
                ? 'text-[#B83A24] dark:text-[#F07A65]'
                : legsPct < 70
                  ? 'text-[#9A6414] dark:text-[#FBBF24]'
                  : 'text-[#1E4D36] dark:text-[#86EFAC]'
            }`}
          >
            {`${legsPct}%`}
          </span>
        </div>
      )}

      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#E6E1D6] dark:border-[#2C312E] text-[12px] text-[#524E46] dark:text-[#A39E93] tabular-nums">
          <span>70% marker = baseline clearance</span>
          {legsPct !== null && !isCalibrating && (
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                isLimiting
                  ? 'bg-[#B83A24]/10 dark:bg-[#F07A65]/15 text-[#9E2E1A] dark:text-[#F07A65]'
                  : 'bg-[#1E4D36]/10 dark:bg-[#86EFAC]/12 text-[#1E4D36] dark:text-[#86EFAC]'
              }`}
            >
              {divergence > 0 ? `+${divergence}` : `−${Math.abs(divergence)}`} pt divergence
              {isLimiting ? ' · limiting factor active' : ''}
            </span>
          )}
        </div>
      )}

      {showInfo && !isCalibrating && (
        <div
          role="tooltip"
          data-testid="readiness-ring-hover-tooltip"
          className="absolute right-0 top-full mt-2 z-40 w-[280px] max-w-full bg-[#121413] text-[#F6F3EC] border border-[#D8FF2A]/45 p-3 text-xs leading-snug pointer-events-none"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#D8FF2A] pb-1 mb-1.5 border-b border-white/15">
            Equal-scale balance beam (0-100%)
          </div>
          <div className="space-y-1">
            <div>
              <strong className="text-[#86EFAC]">Engine ({enginePct}%):</strong>{' '}
              {hrvLatestMs
                ? `HRV ${hrvLatestMs}ms${hrv7dAvgMs ? ` (avg ${hrv7dAvgMs})` : ''}`
                : 'Training balance'}
              {sleepHours ? `, Sleep ${sleepHours}h${sleepScore ? ` (${sleepScore})` : ''}` : ''}
              {rhrLatestBpm ? `, RHR ${rhrLatestBpm} bpm` : ''}.
            </div>
            {legsPct !== null && typeof impactAcwr === 'number' && impactAcwr > 0 && (
              <div>
                <strong className="text-[#F07A65]">Legs ({legsPct}%):</strong> 7d running impact is{' '}
                <strong className="tabular-nums">{impactAcwr.toFixed(2)}×</strong> your 28d baseline
                (0.8-1.3× sweet spot).
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export interface PmcPointItem {
  date: string;
  ctl: number;
  atl: number;
  tsb: number;
  tss: number;
  dominantFocus?: 'LOW_AEROBIC' | 'HIGH_AEROBIC' | 'ANAEROBIC' | null;
}

/**
 * Stacked dual-panel 42-day Load (CTL/ATL) & Form (TSB vs zero baseline) chart.
 * Dedicated bottom axis row prevents any label collision with Overreach bounds.
 */
export const StackedPmcLoadFormChart: React.FC<{
  series: PmcPointItem[];
  hoveredIdx: number | null;
  onHoverIdx: (idx: number | null) => void;
  plainLanguageMode?: boolean;
  mobileCompact?: boolean;
}> = ({ series, hoveredIdx, onHoverIdx, plainLanguageMode = false, mobileCompact = false }) => {
  if (series.length < 2) return null;

  const w = mobileCompact ? 358 : 700;
  const maxLoad = Math.max(40, Math.ceil(Math.max(...series.map((p) => Math.max(p.ctl, p.atl))) / 10) * 10);
  const minLoad = Math.max(0, Math.floor(Math.min(...series.map((p) => Math.min(p.ctl, p.atl))) / 10) * 10 - 5);
  const loadSpan = Math.max(10, maxLoad - minLoad);

  const xAt = (i: number) => (i / Math.max(1, series.length - 1)) * w;
  const yLoad = (v: number) => 88 - ((v - minLoad) / loadSpan) * 62;

  const maxAbsTsb = Math.max(15, Math.ceil(Math.max(...series.map((p) => Math.abs(p.tsb))) / 5) * 5);
  const yTsbZero = 140;
  const yTsb = (v: number) => yTsbZero - (Math.max(-maxAbsTsb, Math.min(maxAbsTsb, v)) / maxAbsTsb) * 28;

  const ctlPts = series.map((p, i) => `${xAt(i).toFixed(1)},${yLoad(p.ctl).toFixed(1)}`).join(' ');
  const atlPts = series.map((p, i) => `${xAt(i).toFixed(1)},${yLoad(p.atl).toFixed(1)}`).join(' ');
  const tsbPts = series.map((p, i) => `${xAt(i).toFixed(1)},${yTsb(p.tsb).toFixed(1)}`).join(' ');
  const tsbArea = `0,${yTsbZero} ${tsbPts} ${w},${yTsbZero}`;

  const bandTop = series
    .map((p, i) => `${xAt(i).toFixed(1)},${yLoad(p.ctl * 1.15).toFixed(1)}`)
    .join(' ');
  const bandBot = [...series]
    .reverse()
    .map((p, i) => `${xAt(series.length - 1 - i).toFixed(1)},${yLoad(p.ctl * 0.85).toFixed(1)}`)
    .join(' ');

  const formatShortDate = (iso: string) => {
    if (!iso || iso.length < 10) return iso;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const m = Number(iso.slice(5, 7)) - 1;
    const d = Number(iso.slice(8, 10));
    return `${months[m] || ''} ${d}`;
  };

  const activeIdx = hoveredIdx ?? series.length - 1;
  const activeX = xAt(activeIdx);
  const activePt = series[activeIdx];
  const tick1 = Math.floor(series.length / 3);
  const tick2 = Math.floor((series.length * 2) / 3);
  const usePlain = plainLanguageMode || mobileCompact;
  const fsMain = mobileCompact ? 11.5 : 12;
  const fsSub = 11.5;

  return (
    <div className="space-y-2">
      <svg
        data-testid="today-pmc-scrub-chart"
        viewBox={`0 0 ${w} 202`}
        className="w-full h-auto block cursor-crosshair select-none"
        role="img"
        aria-label="Two stacked charts showing fitness and fatigue above freshness centered on zero"
        onMouseLeave={() => onHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          onHoverIdx(Math.round(frac * (series.length - 1)));
        }}
      >
        <text x="0" y="14" fill="#524E46" className="dark:fill-[#A39E93]" fontSize={fsMain} fontWeight="700">
          {usePlain ? 'Fitness & fatigue' : 'Load (CTL / ATL)'}
        </text>
        <text x={w} y="14" textAnchor="end" fill="#524E46" className="dark:fill-[#A39E93]" fontSize={fsSub}>
          {maxLoad}
        </text>
        <line x1="0" y1="22" x2={w} y2="22" stroke="#E2DDD1" className="dark:stroke-[#2C312E]" strokeWidth="1" />
        <line x1="0" y1="90" x2={w} y2="90" stroke="#CFC9BC" className="dark:stroke-[#2C312E]" strokeWidth="1" />
        <text x={w} y="86" textAnchor="end" fill="#524E46" className="dark:fill-[#A39E93]" fontSize={fsSub}>
          {minLoad}
        </text>

        <polygon points={`${bandTop} ${bandBot}`} fill="rgba(30,77,54,0.09)" />
        <polyline points={ctlPts} stroke="#1E4D36" className="dark:stroke-[#86EFAC]" strokeWidth="2.5" fill="none" />
        <polyline
          points={atlPts}
          stroke="#B83A24"
          className="dark:stroke-[#F07A65]"
          strokeWidth="1.8"
          strokeDasharray="4 3"
          fill="none"
        />

        <text x="0" y="114" fill="#524E46" className="dark:fill-[#A39E93]" fontSize={fsMain} fontWeight="700">
          {usePlain ? 'Freshness vs baseline' : 'Form (TSB) vs zero baseline'}
        </text>
        <text x={w} y="114" textAnchor="end" fill="#1E4D36" className="dark:fill-[#86EFAC]" fontSize={fsSub} fontWeight="600">
          +{maxAbsTsb} Fresh
        </text>
        <line x1="0" y1={yTsbZero} x2={w} y2={yTsbZero} stroke="#121413" className="dark:stroke-[#F6F3EC]" strokeWidth="1" />
        <polygon points={tsbArea} fill="rgba(30,77,54,0.16)" />
        <polyline points={tsbPts} stroke="#121413" className="dark:stroke-[#F6F3EC]" strokeWidth="2" fill="none" />
        <line x1="0" y1="176" x2={w} y2="176" stroke="#E2DDD1" className="dark:stroke-[#2C312E]" strokeWidth="1" />
        <text x={w} y="170" textAnchor="end" fill="#B83A24" className="dark:fill-[#F07A65]" fontSize={fsSub} fontWeight="600">
          −{maxAbsTsb} {mobileCompact ? 'Tired' : 'Overreach'}
        </text>

        {hoveredIdx !== null && (
          <line
            x1={activeX}
            y1="22"
            x2={activeX}
            y2="176"
            stroke="#121413"
            className="dark:stroke-[#F6F3EC]"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.45"
          />
        )}
        <circle cx={activeX} cy={yLoad(activePt.ctl)} r="4" fill="#1E4D36" className="dark:fill-[#86EFAC]" />
        <circle cx={activeX} cy={yLoad(activePt.atl)} r="3.5" fill="#B83A24" className="dark:fill-[#F07A65]" />

        <text x="0" y="195" fill="#524E46" className="dark:fill-[#A39E93]" fontSize={fsSub}>
          {formatShortDate(series[0].date)}
        </text>
        <text x={xAt(tick1)} y="195" textAnchor="middle" fill="#524E46" className="dark:fill-[#A39E93]" fontSize={fsSub}>
          {formatShortDate(series[tick1].date)}
        </text>
        <text x={xAt(tick2)} y="195" textAnchor="middle" fill="#524E46" className="dark:fill-[#A39E93]" fontSize={fsSub}>
          {formatShortDate(series[tick2].date)}
        </text>
        <text x={w} y="195" textAnchor="end" fill="#121413" className="dark:fill-[#F6F3EC]" fontSize={fsSub} fontWeight="700">
          Today
        </text>
      </svg>

      <div
        data-testid="today-pmc-load-focus-legend"
        className={`flex flex-wrap items-center gap-y-1 text-[#524E46] dark:text-[#A39E93] tabular-nums ${
          mobileCompact ? 'gap-x-3 text-[12px]' : 'gap-x-4 text-[13px]'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <i className="w-3 h-0.5 bg-[#1E4D36] dark:bg-[#86EFAC] inline-block" aria-hidden="true" />
          {mobileCompact ? 'Fitness' : 'CTL'} {activePt.ctl.toFixed(1)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-3 border-t-2 border-dashed border-[#B83A24] dark:border-[#F07A65] inline-block" aria-hidden="true" />
          {mobileCompact ? 'Fatigue' : 'ATL'} {activePt.atl.toFixed(1)}
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#121413] dark:text-[#F6F3EC]">
          {mobileCompact ? 'Freshness' : 'TSB'} {activePt.ctl - activePt.atl >= 0 ? `+${(activePt.ctl - activePt.atl).toFixed(1)}` : (activePt.ctl - activePt.atl).toFixed(1)}
        </span>
      </div>
    </div>
  );
};

/**
 * Linear 0.5x to 2.5x ACWR strain corridor with shaded 0.8-1.3x sweet spot.
 */
export const LinearAcwrStrainCorridor: React.FC<{
  channels: ReadonlyArray<{ label: string; val: number }>;
  mobileCompact?: boolean;
}> = ({ channels, mobileCompact = false }) => {
  if (channels.length === 0) return null;

  const vbW = mobileCompact ? 358 : 460;
  const xMin = mobileCompact ? 92 : 112;
  const xMax = mobileCompact ? 342 : 440;
  const mapX = (v: number) => {
    const clamped = Math.max(0.5, Math.min(2.5, v));
    return xMin + ((clamped - 0.5) / 2.0) * (xMax - xMin);
  };
  const sweetLeft = mapX(0.8);
  const sweetWidth = mapX(1.3) - sweetLeft;
  const rowStart = 42;
  const rowStep = mobileCompact ? 28 : 24;
  const baseLineY = rowStart + channels.length * rowStep + 2;
  const svgH = baseLineY + 24;

  return (
    <div data-testid="today-pro-strain-channels" className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[16px] font-bold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]">
          {mobileCompact ? 'This week’s impact' : '7-day strain corridor'}
        </h3>
        <span className="text-[13px] text-[#524E46] dark:text-[#A39E93] tabular-nums">
          {mobileCompact ? 'vs. your month' : 'Linear 0.5× to 2.5×'}
        </span>
      </div>
      <svg
        width="100%"
        viewBox={`0 0 ${vbW} ${svgH}`}
        className="w-full h-auto block"
        role="img"
        aria-label="Acute to chronic strain ratio corridor with shaded 0.8x to 1.3x safe zone"
      >
        <rect
          x={sweetLeft}
          y="22"
          width={sweetWidth}
          height={baseLineY - 22}
          fill="rgba(30,77,54,0.12)"
        />
        <text
          x={sweetLeft + sweetWidth / 2}
          y="14"
          textAnchor="middle"
          fill="#1E4D36"
          className="dark:fill-[#86EFAC]"
          fontSize="11.5"
          fontWeight="700"
        >
          {mobileCompact ? 'Safe (0.8–1.3×)' : 'Sweet spot (0.8-1.3×)'}
        </text>

        <line x1={xMin} y1={baseLineY} x2={xMax} y2={baseLineY} stroke="#CFC9BC" className="dark:stroke-[#2C312E]" strokeWidth="1" />
        {[0.5, 1.0, 1.5, 2.0, 2.5].map((tick) => (
          <text
            key={tick}
            x={mapX(tick)}
            y={baseLineY + 17}
            textAnchor="middle"
            fill="#524E46"
            className="dark:fill-[#A39E93]"
            fontSize="11.5"
          >
            {tick.toFixed(1)}×
          </text>
        ))}

        {channels.map((ch, idx) => {
          const cy = rowStart + idx * rowStep;
          const cx = mapX(ch.val);
          const color =
            ch.val >= 1.8
              ? '#8F2414'
              : ch.val >= 1.5
                ? '#B83A24'
                : ch.val >= 1.3
                  ? '#9A6414'
                  : '#1E4D36';
          const isHigh = ch.val >= 1.8;
          const flipLimit = mobileCompact ? 275 : 375;
          const textX = cx > flipLimit ? cx - 12 : cx + 12;
          const anchor = cx > flipLimit ? 'end' : 'start';

          return (
            <g key={ch.label}>
              <text
                x="0"
                y={cy + 4}
                fill="#121413"
                className="dark:fill-[#F6F3EC]"
                fontSize={mobileCompact ? '12' : '13'}
                fontWeight={isHigh ? '700' : '600'}
              >
                {ch.label}
              </text>
              <line x1={xMin} y1={cy} x2={xMax} y2={cy} stroke="#E5E0D5" className="dark:stroke-[#2C312E]" strokeWidth="1" />
              <circle cx={cx} cy={cy} r={isHigh ? 7 : 6} fill={color} />
              <text x={textX} y={cy + 4} textAnchor={anchor} fill={color} fontSize="11.5" fontWeight="700">
                {ch.val.toFixed(2)}×{isHigh ? ' ↑' : ''}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/**
 * Single proportional track-material zone ribbon backed by largest-remainder rounding (always 100%).
 */
const ATELIER_ZONE_SWATCHES = [
  '#8E887B', // Z1 Recovery
  '#1E4D36', // Z2 Aerobic
  '#9A6414', // Z3 Tempo
  '#B83A24', // Z4 Threshold
  '#121413', // Z5 VO2max
  '#CFC9BC', // Z6 Sprint
] as const;

export const TrackMaterialZoneRibbon: React.FC<{
  zones: ReadonlyArray<{ code: string; name: string; mins: number; pct: number }>;
  easyPct: number;
  modPct: number;
  hardPct: number;
  totalMins: number;
  plainLanguageMode?: boolean;
}> = ({ zones, easyPct, modPct, hardPct, totalMins, plainLanguageMode = false }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const totalPctSum = easyPct + modPct + hardPct;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[16px] font-bold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]">
          {plainLanguageMode ? 'This week’s intensity' : '7-day zone mix'}
        </h3>
        <span className="text-[13px] text-[#524E46] dark:text-[#A39E93] tabular-nums">
          {plainLanguageMode ? (
            <>
              <strong className="text-[#121413] dark:text-[#F6F3EC]">{easyPct}% easy</strong> · {totalMins} min
            </>
          ) : (
            <>
              <strong className="text-[#121413] dark:text-[#F6F3EC]">
                {easyPct} / {modPct} / {hardPct}
              </strong>{' '}
              ({totalPctSum}%) · {totalMins} min total
            </>
          )}
        </span>
      </div>

      <div
        className="flex h-[18px] w-full overflow-hidden gap-[1px] bg-[#F6F3EC] dark:bg-[#121413]"
        role="img"
        aria-label={`Intensity distribution ribbon: ${easyPct} percent easy, ${modPct} percent quality, ${hardPct} percent peak`}
      >
        {zones.map((z, idx) =>
          z.pct > 0 ? (
            <i
              key={z.code}
              className="block h-full transition-opacity duration-150"
              style={{
                width: `${z.pct}%`,
                backgroundColor: ATELIER_ZONE_SWATCHES[idx] || '#8E887B',
                opacity: hoveredIdx === null || hoveredIdx === idx ? 1 : 0.45,
              }}
              title={`${z.code} ${z.name}: ${z.mins}m (${z.pct}%)`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            />
          ) : null
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-2 text-[13px] tabular-nums">
        {zones.map((z, idx) => (
          <div
            key={z.code}
            className="flex items-baseline justify-between pb-1.5 border-b border-[#CFC9BC] dark:border-[#2C312E]"
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <span className="inline-flex items-center gap-1.5 text-[#524E46] dark:text-[#A39E93] truncate">
              <i
                className="w-2 h-2 shrink-0 inline-block"
                style={{ backgroundColor: ATELIER_ZONE_SWATCHES[idx] || '#8E887B' }}
                aria-hidden="true"
              />
              <span className="truncate">
                {plainLanguageMode ? z.name : `${z.code} ${z.name}`}
              </span>
            </span>
            <strong className="font-bold text-[#121413] dark:text-[#F6F3EC] ml-2">
              {hoveredIdx === idx ? `${z.pct}%` : `${z.mins}m`}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Horizontal Speed Reserve & Race Projections ruler with honest ± uncertainty whiskers.
 */
export const SpeedReservePaceRuler: React.FC<{
  halfLabel: string;
  tenKLabel: string;
  fiveKLabel: string;
  lt2Label: string;
  vdot: number;
  weeklyMiles: number;
  weeklyVolumeText: string;
  plainLanguageMode?: boolean;
  mobileCompact?: boolean;
}> = ({
  halfLabel,
  tenKLabel,
  fiveKLabel,
  lt2Label,
  vdot,
  weeklyMiles,
  weeklyVolumeText,
  plainLanguageMode = false,
  mobileCompact = false,
}) => {
  const halfW = formatWhiskerDelta(computeRaceProjectionWhiskerSecs('half', weeklyMiles));
  const tenKW = formatWhiskerDelta(computeRaceProjectionWhiskerSecs('10k', weeklyMiles));
  const fiveKW = formatWhiskerDelta(computeRaceProjectionWhiskerSecs('5k', weeklyMiles));

  if (mobileCompact) {
    const items = [
      { label: '5K', value: fiveKLabel, delta: fiveKW, color: '#121413', darkClass: 'dark:bg-[#F6F3EC]' },
      { label: '10K', value: tenKLabel, delta: tenKW, color: '#B83A24', darkClass: 'dark:bg-[#F07A65]' },
      { label: 'Half', value: halfLabel, delta: halfW, color: '#9A6414', darkClass: 'dark:bg-[#FBBF24]' },
    ];
    return (
      <div data-testid="today-race-predictors" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[16px] font-bold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]">
            Race time outlook
          </h3>
          <span className="text-[12px] text-[#524E46] dark:text-[#A39E93] tabular-nums">
            Threshold {lt2Label} · {weeklyVolumeText}/wk
          </span>
        </div>

        {/* Pure HTML/CSS Pace Spectrum Ruler (>=11px crisp typography) */}
        <div className="space-y-2 pt-1">
          <div className="relative h-2 rounded-full bg-[#E6E1D6] dark:bg-[#242826]">
            <span
              className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#9A6414]"
              style={{ left: '28%' }}
              aria-hidden="true"
            />
            <span
              className="absolute top-0 bottom-0 w-0.5 bg-[#1E4D36] dark:bg-[#86EFAC]"
              style={{ left: '46%' }}
              aria-hidden="true"
            />
            <span
              className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#B83A24]"
              style={{ left: '61%' }}
              aria-hidden="true"
            />
            <span
              className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[#121413] dark:bg-[#F6F3EC]"
              style={{ left: '78%' }}
              aria-hidden="true"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#524E46] dark:text-[#A39E93]">
            <span>Easy aerobic</span>
            <span className="font-semibold text-[#1E4D36] dark:text-[#86EFAC]">Threshold {lt2Label}</span>
            <span>Speed reserve</span>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-[#DDD8CC] dark:divide-[#2A2F2D] pt-2 tabular-nums">
          {items.map((item) => (
            <div key={item.label} className="px-2 first:pl-0 last:pr-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#524E46] dark:text-[#A39E93]">
                <i
                  className={`w-2 h-2 rounded-full inline-block ${item.darkClass}`}
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                {item.label}
              </div>
              <div className="font-display text-[22px] font-extrabold leading-tight text-[#121413] dark:text-[#F6F3EC] mt-0.5">
                {item.value}
              </div>
              <div className="text-[11px] text-[#524E46] dark:text-[#A39E93]">{item.delta}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div data-testid="today-race-predictors" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[16px] font-bold tracking-[-0.01em] text-[#121413] dark:text-[#F6F3EC]">
          Speed reserve &amp; race projections
        </h3>
        <span className="text-[13px] text-[#524E46] dark:text-[#A39E93] tabular-nums">
          {plainLanguageMode ? `Score ${vdot.toFixed(1)}` : `VDOT ${vdot.toFixed(1)}`} · Uncertainty widens at longer distances ({weeklyVolumeText})
        </span>
      </div>

      <svg
        width="100%"
        viewBox="0 0 1200 92"
        className="w-full h-auto block"
        role="img"
        aria-label={`Horizontal pace spectrum ruler showing Half ${halfLabel}, 10K ${tenKLabel}, and 5K ${fiveKLabel} projections with uncertainty whiskers`}
      >
        <line x1="20" y1="44" x2="1180" y2="44" stroke="#121413" className="dark:stroke-[#F6F3EC]" strokeWidth="2.5" />

        <line x1="340" y1="44" x2="450" y2="44" stroke="#9A6414" strokeWidth="10" opacity="0.35" />
        <circle cx="395" cy="44" r="7" fill="#9A6414" />
        <text x="395" y="24" textAnchor="middle" fill="#121413" className="dark:fill-[#F6F3EC]" fontSize="17" fontWeight="700">
          Half {halfLabel}
        </text>
        <text x="395" y="74" textAnchor="middle" fill="#524E46" className="dark:fill-[#A39E93]" fontSize="15">
          {halfW}
        </text>

        <line x1="560" y1="30" x2="560" y2="58" stroke="#1E4D36" className="dark:stroke-[#86EFAC]" strokeWidth="2.5" />
        <text x="560" y="74" textAnchor="middle" fill="#1E4D36" className="dark:fill-[#86EFAC]" fontSize="15" fontWeight="700">
          LT2 {lt2Label}
        </text>

        <line x1="680" y1="44" x2="740" y2="44" stroke="#B83A24" strokeWidth="10" opacity="0.35" />
        <circle cx="710" cy="44" r="7" fill="#B83A24" />
        <text x="710" y="24" textAnchor="middle" fill="#121413" className="dark:fill-[#F6F3EC]" fontSize="17" fontWeight="700">
          10K {tenKLabel}
        </text>
        <text x="710" y="74" textAnchor="middle" fill="#524E46" className="dark:fill-[#A39E93]" fontSize="15">
          {tenKW}
        </text>

        <line x1="885" y1="44" x2="915" y2="44" stroke="#121413" className="dark:stroke-[#F6F3EC]" strokeWidth="10" opacity="0.3" />
        <circle cx="900" cy="44" r="7" fill="#121413" className="dark:fill-[#F6F3EC]" />
        <text x="900" y="24" textAnchor="middle" fill="#121413" className="dark:fill-[#F6F3EC]" fontSize="17" fontWeight="700">
          5K {fiveKLabel}
        </text>
        <text x="900" y="74" textAnchor="middle" fill="#524E46" className="dark:fill-[#A39E93]" fontSize="15">
          {fiveKW}
        </text>

        <text x="20" y="74" fill="#524E46" className="dark:fill-[#A39E93]" fontSize="15">
          Easy aerobic
        </text>
        <text x="1180" y="74" textAnchor="end" fill="#524E46" className="dark:fill-[#A39E93]" fontSize="15">
          Sprint reserve
        </text>
      </svg>
    </div>
  );
};
