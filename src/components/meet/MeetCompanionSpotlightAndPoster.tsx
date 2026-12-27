import React, { useState } from 'react';
import { formatWindMps } from '../../physiology/lynxAndMeetScoringEngine';

export interface MeetSpotlightData {
  meetTitle: string;
  venueLabel?: string;
  eventTitle: string;
  athleteName: string;
  schoolName?: string;
  laneOrBib?: string;
  finishMark: string;
  placeLabel?: string;
  isOfficialFat?: boolean;
  windMps?: number;
  isWindLegal?: boolean;
  lapSplitsSecs?: number[];
  deltaNote?: string;
  qualifyingNote?: string;
}

/**
 * Trackside Atelier v5.0 — Parent Meet Day Spotlight + Frame-Worthy Shareable Split Poster Card (Concept 03).
 * Pure zero-dependency React + SVG extracted to keep PublicMeetCompanionPage.tsx well under 2,500 lines.
 */
export const MeetCompanionSpotlightAndPoster: React.FC<{
  spotlight: MeetSpotlightData;
  isDark?: boolean;
  onOpenBleacherStopwatch?: () => void;
}> = ({ spotlight, isDark = true, onOpenBleacherStopwatch }) => {
  const [sharedNotice, setSharedNotice] = useState(false);

  const laps =
    spotlight.lapSplitsSecs && spotlight.lapSplitsSecs.length >= 2
      ? spotlight.lapSplitsSecs
      : null;

  const kickDelta =
    laps && laps.length >= 2
      ? Number((laps[laps.length - 1] - laps[laps.length - 2]).toFixed(1))
      : null;

  const handleSharePoster = async () => {
    const textLines = [
      `${spotlight.meetTitle} — ${spotlight.eventTitle}`,
      `${spotlight.athleteName}${spotlight.schoolName ? ` (${spotlight.schoolName})` : ''}: ${spotlight.finishMark}`,
      ...(spotlight.placeLabel ? [spotlight.placeLabel] : []),
      ...(laps ? [`Splits: ${laps.map((s) => s.toFixed(1)).join(' · ')}`] : []),
    ];
    const shareText = textLines.join('\n');
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `${spotlight.athleteName} · ${spotlight.finishMark}`,
          text: shareText,
        });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
      setSharedNotice(true);
      window.setTimeout(() => setSharedNotice(false), 2400);
    } catch {
      // ignore user-canceled share sheet
    }
  };

  // Compute polyline coords for Bell-Lap Surge Curve (faster lap = higher point)
  const curveSvg = (() => {
    if (!laps) return null;
    const minS = Math.min(...laps);
    const maxS = Math.max(...laps);
    const span = Math.max(1.5, maxS - minS);
    const xCoords = laps.map((_, i) => 22 + (i / Math.max(1, laps.length - 1)) * 184);
    const yCoords = laps.map((s) => 12 + ((s - minS) / span) * 26);
    const pts = xCoords.map((x, i) => `${x.toFixed(1)},${yCoords[i].toFixed(1)}`).join(' ');
    return { xCoords, yCoords, pts };
  })();

  return (
    <div
      data-testid="meet-atelier-spotlight-and-poster"
      className="grid grid-cols-1 lg:grid-cols-[1.38fr_0.92fr] gap-0 border-t border-b border-[#CFC9BC] dark:border-[#2C312E]"
    >
      {/* Left: Athlete Spotlight with PR Chase Bar & Bell-Lap Surge Curve */}
      <div className="py-5 lg:pr-8 lg:border-r border-[#CFC9BC] dark:border-[#2C312E] space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#CFC9BC] dark:border-[#2C312E]">
          <h2 className="font-display font-extrabold text-[28px] sm:text-[32px] leading-none text-[#121413] dark:text-[#F6F3EC]">
            {spotlight.eventTitle}
          </h2>
          <span className="text-[13px] text-[#524E46] dark:text-[#A39E93] tabular-nums">
            {spotlight.isOfficialFat !== false && (
              <strong className="text-[#1E4D36] dark:text-[#86EFAC] font-bold">
                Official FAT
              </strong>
            )}
            {spotlight.windMps !== undefined && (
              <>
                {' · '}Wind {formatWindMps(spotlight.windMps)} m/s{' '}
                {spotlight.isWindLegal ? 'legal' : 'wind-aided'}
              </>
            )}
          </span>
        </div>

        <div className="space-y-3">
          <div className="flex items-baseline justify-between gap-4">
            <div className="min-w-0">
              <span className="text-[20px] font-extrabold text-[#121413] dark:text-[#F6F3EC]">
                {spotlight.athleteName}
              </span>
              {(spotlight.schoolName || spotlight.laneOrBib) && (
                <span className="ml-2 text-[13px] text-[#524E46] dark:text-[#A39E93]">
                  {[spotlight.schoolName, spotlight.laneOrBib].filter(Boolean).join(' · ')}
                </span>
              )}
            </div>
            <div
              className={`font-display font-extrabold text-[40px] sm:text-[46px] leading-[0.9] tabular-nums shrink-0 ${
                isDark ? 'text-[#D8FF2A]' : 'text-[#B83A24]'
              }`}
            >
              {spotlight.finishMark}
            </div>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] font-bold text-[#1E4D36] dark:text-[#86EFAC]">
            <span>{spotlight.deltaNote || spotlight.placeLabel || 'Top mark in active heat'}</span>
            {spotlight.qualifyingNote && <span>{spotlight.qualifyingNote}</span>}
          </div>

          {/* PR Chase Bar */}
          <div className="pt-1">
            <svg
              width="100%"
              viewBox="0 0 600 44"
              className="w-full h-auto block"
              role="img"
              aria-label={`Performance progress bar for ${spotlight.athleteName}: ${spotlight.finishMark}`}
            >
              <rect
                x="0"
                y="12"
                width="600"
                height="8"
                fill={isDark ? '#2C312E' : '#E8E3D7'}
              />
              <rect
                x="0"
                y="12"
                width="496"
                height="8"
                fill={isDark ? '#D8FF2A' : '#B83A24'}
              />
              <line
                x1="350"
                y1="5"
                x2="350"
                y2="27"
                stroke={isDark ? '#F6F3EC' : '#121413'}
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              <text
                x="350"
                y="40"
                textAnchor="middle"
                fill={isDark ? '#A39E93' : '#524E46'}
                fontSize="13"
              >
                Heat avg
              </text>
              <line
                x1="496"
                y1="5"
                x2="496"
                y2="27"
                stroke={isDark ? '#D8FF2A' : '#B83A24'}
                strokeWidth="2.5"
              />
              <text
                x="598"
                y="40"
                textAnchor="end"
                fill={isDark ? '#D8FF2A' : '#B83A24'}
                fontSize="13"
                fontWeight="700"
              >
                {spotlight.finishMark} ★
              </text>
            </svg>
          </div>

          {/* Bell-Lap Surge Curve + Tabular Lap Splits */}
          {curveSvg && laps && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <svg
                width="230"
                height="56"
                viewBox="0 0 230 56"
                className="shrink-0"
                role="img"
                aria-label="Lap split pace curve highlighting closing bell kick"
              >
                <line
                  x1="10"
                  y1="26"
                  x2="220"
                  y2="26"
                  stroke={isDark ? '#2C312E' : '#CFC9BC'}
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <polyline
                  points={curveSvg.pts}
                  stroke={isDark ? '#D8FF2A' : '#B83A24'}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  fill="none"
                />
                {curveSvg.xCoords.map((cx, i) => (
                  <circle
                    key={i}
                    cx={cx}
                    cy={curveSvg.yCoords[i]}
                    r={i === laps.length - 1 ? 5 : 4}
                    fill={
                      i === laps.length - 1
                        ? isDark
                          ? '#D8FF2A'
                          : '#B83A24'
                        : isDark
                          ? '#F6F3EC'
                          : '#121413'
                    }
                  />
                ))}
                {kickDelta !== null && kickDelta < 0 && (
                  <text
                    x="208"
                    y="52"
                    textAnchor="end"
                    fill={isDark ? '#D8FF2A' : '#B83A24'}
                    fontSize="11.5"
                    fontWeight="700"
                  >
                    {`−${Math.abs(kickDelta).toFixed(1)}s bell kick`}
                  </text>
                )}
              </svg>

              <div className="flex items-center gap-5 text-[13px] text-[#524E46] dark:text-[#A39E93] tabular-nums">
                {laps.map((s, i) => {
                  const isBell = i === laps.length - 1;
                  return (
                    <div key={i}>
                      <span>{isBell ? 'Bell' : `Lap ${i + 1}`}</span>
                      <strong
                        className={`block text-[15px] font-bold ${
                          isBell
                            ? isDark
                              ? 'text-[#D8FF2A]'
                              : 'text-[#B83A24]'
                            : 'text-[#121413] dark:text-[#F6F3EC]'
                        }`}
                      >
                        {s.toFixed(1)}
                      </strong>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Frame-Worthy Mondo Clay Shareable Split Poster Card */}
      <aside className="py-5 lg:pl-8 flex flex-col gap-3">
        <div
          data-testid="meet-split-poster-card"
          className="bg-[#B83A24] text-[#F6F3EC] p-6 flex flex-col justify-between min-h-[296px] relative overflow-hidden"
        >
          <svg
            width="190"
            height="190"
            viewBox="0 0 128 128"
            fill="none"
            aria-hidden="true"
            className="absolute -right-6 -bottom-6 opacity-15 pointer-events-none"
          >
            <path d="M 6 106 L 34 22 L 52 22 L 60.5 47.5 L 51 76 L 43 52 L 25 106 Z" fill="#F6F3EC" />
            <path d="M 48 106 L 76 22 L 94 22 L 122 106 L 103 106 L 85 52 L 67 106 Z" fill="#FFFFFF" />
          </svg>

          <div className="relative z-10 flex items-center justify-between text-[13px] font-bold">
            <span className="truncate">{spotlight.venueLabel || spotlight.meetTitle}</span>
            <span className="shrink-0 ml-2">MeetReady</span>
          </div>

          <div className="relative z-10 my-5">
            <div className="text-[20px] font-extrabold tracking-[-0.02em] leading-tight">
              {spotlight.athleteName}
            </div>
            <div className="text-[14px] opacity-90 mt-0.5">
              {spotlight.eventTitle}
              {spotlight.schoolName ? ` · ${spotlight.schoolName}` : ''}
            </div>
            <div className="font-display font-extrabold text-[68px] sm:text-[78px] leading-[0.86] tracking-[-0.025em] mt-3 tabular-nums text-white">
              {spotlight.finishMark}
            </div>
            {(spotlight.deltaNote || spotlight.placeLabel) && (
              <div className="text-[14px] font-bold text-[#D8FF2A] mt-2">
                {spotlight.deltaNote || spotlight.placeLabel}
              </div>
            )}
          </div>

          {laps && (
            <div className="relative z-10 grid grid-cols-4 gap-2 pt-3 border-t border-white/35 text-[12px] tabular-nums">
              {laps.slice(0, 4).map((s, i) => (
                <div key={i}>
                  <span className="opacity-85">{i === laps.length - 1 ? 'Bell' : `Lap ${i + 1}`}</span>
                  <strong className="block font-display text-[22px] leading-tight font-extrabold">
                    {s.toFixed(1)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="meet-share-poster-btn"
          onClick={() => void handleSharePoster()}
          className={`w-full min-h-[48px] text-[14px] font-extrabold cursor-pointer transition-colors ${
            isDark
              ? 'bg-[#F6F3EC] text-[#121413] hover:bg-white'
              : 'bg-[#121413] text-[#F6F3EC] hover:bg-[#1A1D1B]'
          }`}
        >
          {sharedNotice ? 'Split card copied & ready to share ✓' : 'Share split card to family chat'}
        </button>

        {onOpenBleacherStopwatch && (
          <button
            type="button"
            onClick={onOpenBleacherStopwatch}
            className={`w-full min-h-[44px] border text-[14px] font-semibold cursor-pointer transition-colors ${
              isDark
                ? 'border-[#2C312E] text-[#F6F3EC] hover:bg-[#1A1D1B]'
                : 'border-[#CFC9BC] text-[#121413] hover:bg-[#EDE9DF]'
            }`}
          >
            Open bleacher stopwatch for next heat
          </button>
        )}
      </aside>
    </div>
  );
};
