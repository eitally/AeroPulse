import React, { useState } from 'react';
import type { DistanceUnit } from '../../types';

export interface SculpturalTrackOvalGraphicProps {
  ytdLaps400m: number;
  lifetimeLaps400m: number;
  unit: DistanceUnit;
  peakMonthLabel: string | null;
  peakMonthLaps: number;
}

export const SculpturalTrackOvalGraphic: React.FC<SculpturalTrackOvalGraphicProps> = ({
  ytdLaps400m,
  lifetimeLaps400m,
  unit,
  peakMonthLabel,
  peakMonthLaps,
}) => {
  const displayLaps = ytdLaps400m > 0 ? ytdLaps400m : lifetimeLaps400m;
  const distFactor = unit === 'km' ? 1000 : 1609.344;
  const distVal = ((displayLaps * 400) / distFactor).toFixed(1);
  const progress = Math.min(0.95, Math.max(0.22, ((displayLaps % 400) || 320) / 400));

  const W = 320;
  const H = 166;
  const cx = W / 2;
  const cy = H / 2;

  return (
    <div className="flex flex-col items-center justify-between h-full gap-3">
      <div className="w-full flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
        <span>Track Oval</span>
        {peakMonthLabel && peakMonthLaps > 0 && (
          <span className="tabular-nums">
            Peak {peakMonthLabel}: {peakMonthLaps}
          </span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full max-w-[290px] h-auto"
        role="img"
        aria-label={`${displayLaps} laps on a 400m track`}
      >
        {/* Outer Mondo Clay Track Apron */}
        <rect
          x="16"
          y="16"
          width={W - 32}
          height={H - 32}
          rx="67"
          fill="#B83A24"
        />
        {/* Inner Infield Pine Grass */}
        <rect
          x="52"
          y="52"
          width={W - 104}
          height={H - 104}
          rx="31"
          fill="#1E4D36"
        />
        {/* 4 White Lane Markings */}
        {[24, 32, 40, 48].map((pad) => (
          <rect
            key={pad}
            x={pad}
            y={pad}
            width={W - pad * 2}
            height={H - pad * 2}
            rx={H / 2 - pad}
            fill="none"
            stroke="#F6F3EC"
            strokeOpacity="0.65"
            strokeWidth="1.25"
          />
        ))}
        {/* Starter Volt Progress Arc */}
        <rect
          x="20"
          y="20"
          width={W - 40}
          height={H - 40}
          rx="63"
          fill="none"
          stroke="#D8FF2A"
          strokeWidth="3.5"
          pathLength={100}
          strokeDasharray={`${Math.round(progress * 100)} 100`}
        />
        {/* Finish Line */}
        <line x1={cx + 58} y1="16" x2={cx + 58} y2="52" stroke="#FFFFFF" strokeWidth="2.5" />
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          fontSize="14"
          fontWeight="800"
          fontFamily="JetBrains Mono, monospace"
          fill="#F6F3EC"
        >
          400M EQ
        </text>
      </svg>
      <div className="text-center font-mono text-xs font-bold tracking-[0.04em] tabular-nums text-[#121413] dark:text-[#F6F3EC]">
        {displayLaps.toLocaleString()} {displayLaps === 1 ? 'LAP' : 'LAPS'} · {distVal}{' '}
        {unit.toUpperCase()} ON TRACK
      </div>
    </div>
  );
};

// Geographic 11×8 tile-grid cartogram of all 50 US states + DC (zero duplicate coordinates, zero GPS)
const US_TILE_COORDS: ReadonlyArray<[string, number, number]> = [
  ['AK', 0, 0], ['ME', 10, 0],
  ['WI', 5, 1], ['VT', 9, 1], ['NH', 10, 1],
  ['WA', 0, 2], ['ID', 1, 2], ['MT', 2, 2], ['ND', 3, 2], ['MN', 4, 2], ['IL', 5, 2], ['MI', 6, 2], ['NY', 8, 2], ['MA', 9, 2], ['RI', 10, 2],
  ['OR', 0, 3], ['NV', 1, 3], ['WY', 2, 3], ['SD', 3, 3], ['IA', 4, 3], ['IN', 5, 3], ['OH', 6, 3], ['PA', 7, 3], ['NJ', 8, 3], ['CT', 9, 3],
  ['CA', 0, 4], ['UT', 1, 4], ['CO', 2, 4], ['NE', 3, 4], ['MO', 4, 4], ['KY', 5, 4], ['WV', 6, 4], ['VA', 7, 4], ['MD', 8, 4], ['DE', 9, 4],
  ['AZ', 1, 5], ['NM', 2, 5], ['KS', 3, 5], ['AR', 4, 5], ['TN', 5, 5], ['NC', 6, 5], ['SC', 7, 5], ['DC', 8, 5],
  ['OK', 3, 6], ['LA', 4, 6], ['MS', 5, 6], ['AL', 6, 6], ['GA', 7, 6],
  ['HI', 0, 7], ['TX', 3, 7], ['FL', 8, 7],
];

export interface TerritoryTileMapGraphicProps {
  statesVisited: string[];
  countriesVisited: string[];
}

export const TerritoryTileMapGraphic: React.FC<TerritoryTileMapGraphicProps> = ({
  statesVisited,
  countriesVisited,
}) => {
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const visitedSet = new Set(statesVisited.map((s) => s.toUpperCase()));

  const tile = 22;
  const gap = 3;
  const W = 11 * (tile + gap);
  const H = 8 * (tile + gap);

  const stLen = statesVisited.length;
  const ctLen = countriesVisited.length;
  const summaryParts: string[] = [];
  if (stLen > 0) summaryParts.push(`${stLen} ${stLen === 1 ? 'STATE' : 'STATES'}`);
  if (ctLen > 0) summaryParts.push(`${ctLen} ${ctLen === 1 ? 'COUNTRY' : 'COUNTRIES'}`);

  return (
    <div className="flex flex-col items-center justify-between h-full gap-3">
      <div className="w-full flex items-center justify-between font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#57544D] dark:text-[#A39E93]">
        <span>Territory Map</span>
        <span>{hoveredCode ? hoveredCode : 'No GPS Shown'}</span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full max-w-[260px] h-auto"
        role="img"
        aria-label={`Visited ${summaryParts.join(' and ')}`}
      >
        {US_TILE_COORDS.map(([code, gx, gy]) => {
          const hit = visitedSet.has(code);
          const x = gx * (tile + gap);
          const y = gy * (tile + gap);
          return (
            <g
              key={code}
              onMouseEnter={() => setHoveredCode(hit ? `${code} · Logged` : code)}
              onMouseLeave={() => setHoveredCode(null)}
            >
              <rect
                x={x}
                y={y}
                width={tile}
                height={tile}
                rx="3"
                className={
                  hit
                    ? code === 'WA' || code === 'OR' || code === 'CA'
                      ? 'fill-[#B83A24]'
                      : 'fill-[#1E4D36] dark:fill-[#34D399]'
                    : 'fill-[#DFDACF] dark:fill-[#262B28]'
                }
              />
              {hit && (
                <text
                  x={x + tile / 2}
                  y={y + tile / 2 + 3}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                  className={
                    code === 'WA' || code === 'OR' || code === 'CA'
                      ? 'fill-white'
                      : 'fill-[#F6F3EC] dark:fill-[#121413]'
                  }
                >
                  {code}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <span className="font-mono text-xs font-bold tracking-[0.04em] tabular-nums text-[#121413] dark:text-[#F6F3EC]">
          {summaryParts.join(' · ') || 'TERRITORY LOG'}
        </span>
        {countriesVisited.slice(0, 5).map((ct) => (
          <span
            key={ct}
            className="px-1.5 py-0.5 rounded bg-[#121413] dark:bg-[#F6F3EC] text-[#F6F3EC] dark:text-[#121413] font-mono text-[10px] font-bold"
          >
            {ct}
          </span>
        ))}
      </div>
    </div>
  );
};
