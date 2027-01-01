import React from 'react';
import type { CraftBadgeEmblemKind } from '../../types';

export interface CraftBadgeEmblemProps {
  kind: CraftBadgeEmblemKind;
  accentHex: string;
  unlocked: boolean;
  hiddenLocked?: boolean;
  size?: number;
}

/**
 * Flat Swiss / Olympic enamel-plate geometric emblem (ZERO 3D cartoon trophies!).
 * Unearned badges render as calm muted outline silhouettes.
 */
export const CraftBadgeEmblem: React.FC<CraftBadgeEmblemProps> = ({
  kind,
  accentHex,
  unlocked,
  hiddenLocked = false,
  size = 64,
}) => {
  const stroke = unlocked ? '#121413' : '#9E998E';
  const fillBg = unlocked ? accentHex : 'transparent';
  const ink = unlocked ? '#F6F3EC' : '#9E998E';

  if (hiddenLocked) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle
          cx="32"
          cy="32"
          r="26"
          fill="none"
          stroke="#9E998E"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <text
          x="32"
          y="38"
          textAnchor="middle"
          fontFamily="JetBrains Mono, monospace"
          fontSize="18"
          fontWeight="700"
          fill="#9E998E"
        >
          ?
        </text>
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="shrink-0"
    >
      {kind === 'SUN_RISE' && (
        <>
          <circle cx="32" cy="32" r="25" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <path d="M18 35 A14 14 0 0 1 46 35" fill="none" stroke={ink} strokeWidth="2.5" />
          <line x1="12" y1="36" x2="52" y2="36" stroke={ink} strokeWidth="2.5" />
          <line x1="14" y1="42" x2="50" y2="42" stroke={ink} strokeWidth="2" />
          <line x1="19" y1="48" x2="45" y2="48" stroke={ink} strokeWidth="1.5" />
        </>
      )}
      {kind === 'CHEVRON_DOWN' && (
        <>
          <polygon
            points="32,5 56,19 56,45 32,59 8,45 8,19"
            fill={fillBg}
            stroke={stroke}
            strokeWidth="2"
          />
          <polyline points="19,22 32,33 45,22" fill="none" stroke={ink} strokeWidth="3.5" />
          <polyline points="19,33 32,44 45,33" fill="none" stroke={ink} strokeWidth="3.5" />
        </>
      )}
      {kind === 'BARS_ASCEND' && (
        <>
          <rect x="8" y="8" width="48" height="48" rx="4" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <rect x="17" y="34" width="7" height="14" fill={ink} />
          <rect x="28.5" y="26" width="7" height="22" fill={ink} />
          <rect x="40" y="16" width="7" height="32" fill={ink} />
        </>
      )}
      {kind === 'RAIN_HATCH' && (
        <>
          <circle cx="32" cy="32" r="25" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <line x1="16" y1="34" x2="34" y2="16" stroke={ink} strokeWidth="2.2" />
          <line x1="20" y1="44" x2="44" y2="20" stroke={ink} strokeWidth="2.2" />
          <line x1="30" y1="48" x2="48" y2="30" stroke={ink} strokeWidth="2.2" />
        </>
      )}
      {kind === 'OVAL_RING' && (
        <>
          <rect x="6" y="14" width="52" height="36" rx="18" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <rect x="13" y="20" width="38" height="24" rx="12" fill="none" stroke={ink} strokeWidth="2" />
          <rect x="20" y="26" width="24" height="12" rx="6" fill="none" stroke={ink} strokeWidth="1.5" />
        </>
      )}
      {kind === 'COMEBACK_LINE' && (
        <>
          <rect x="8" y="8" width="48" height="48" rx="4" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <line x1="14" y1="40" x2="28" y2="40" stroke={ink} strokeWidth="2.5" strokeDasharray="4 3" />
          <polyline points="28,40 36,40 50,20" fill="none" stroke={ink} strokeWidth="3" />
        </>
      )}
      {kind === 'FOUR_QUAD' && (
        <>
          <circle cx="32" cy="32" r="25" fill="none" stroke={stroke} strokeWidth="2" />
          {unlocked && (
            <>
              <path d="M32 32 L32 7 A25 25 0 0 1 57 32 Z" fill="#D97706" />
              <path d="M32 32 L57 32 A25 25 0 0 1 32 57 Z" fill="#475569" />
              <path d="M32 32 L32 57 A25 25 0 0 1 7 32 Z" fill="#B83A24" />
              <path d="M32 32 L7 32 A25 25 0 0 1 32 7 Z" fill="#1E4D36" />
            </>
          )}
          <line x1="32" y1="7" x2="32" y2="57" stroke={unlocked ? '#F6F3EC' : stroke} strokeWidth="2" />
          <line x1="7" y1="32" x2="57" y2="32" stroke={unlocked ? '#F6F3EC' : stroke} strokeWidth="2" />
        </>
      )}
      {kind === 'COMPASS_GRID' && (
        <>
          <circle cx="32" cy="32" r="25" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <circle cx="32" cy="32" r="14" fill="none" stroke={ink} strokeWidth="1.6" />
          <polygon points="32,14 36,32 32,50 28,32" fill="none" stroke={ink} strokeWidth="1.8" />
          <line x1="14" y1="32" x2="50" y2="32" stroke={ink} strokeWidth="1.5" />
        </>
      )}
      {kind === 'SPLIT_DOTS' && (
        <>
          <rect x="8" y="8" width="48" height="48" rx="4" fill={fillBg} stroke={stroke} strokeWidth="2" />
          {[0, 1, 2].map((r) =>
            [0, 1, 2].map((c) => (
              <circle
                key={`${r}-${c}`}
                cx={21 + c * 11}
                cy={21 + r * 11}
                r="3"
                fill={ink}
              />
            ))
          )}
        </>
      )}
      {kind === 'MOUNTAIN_PEAK' && (
        <>
          <circle cx="32" cy="32" r="25" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <polyline points="14,44 26,24 35,36 42,27 50,44" fill="none" stroke={ink} strokeWidth="2.5" />
        </>
      )}
      {kind === 'CLOCK_DIAL' && (
        <>
          <circle cx="32" cy="32" r="25" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <circle cx="32" cy="32" r="16" fill="none" stroke={ink} strokeWidth="1.8" />
          <polyline points="32,20 32,32 41,36" fill="none" stroke={ink} strokeWidth="2.5" />
        </>
      )}
      {kind === 'STAR_MARK' && (
        <>
          <circle cx="32" cy="32" r="25" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <polygon
            points="32,14 37,26 50,27 40,36 43,49 32,42 21,49 24,36 14,27 27,26"
            fill="none"
            stroke={ink}
            strokeWidth="2.2"
          />
        </>
      )}
      {kind === 'SHOES_STEP' && (
        <>
          <rect x="8" y="8" width="48" height="48" rx="4" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <path d="M16 38 L22 26 L30 30 L42 30 L48 38 Z" fill="none" stroke={ink} strokeWidth="2.4" />
        </>
      )}
      {kind === 'WAVE_POOL' && (
        <>
          <circle cx="32" cy="32" r="25" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <path d="M14 27 Q23 20 32 27 T50 27" fill="none" stroke={ink} strokeWidth="2.4" />
          <path d="M14 37 Q23 30 32 37 T50 37" fill="none" stroke={ink} strokeWidth="2.4" />
        </>
      )}
      {kind === 'IRON_BAR' && (
        <>
          <rect x="8" y="8" width="48" height="48" rx="4" fill={fillBg} stroke={stroke} strokeWidth="2" />
          <line x1="15" y1="32" x2="49" y2="32" stroke={ink} strokeWidth="3" />
          <rect x="15" y="21" width="5" height="22" fill={ink} />
          <rect x="44" y="21" width="5" height="22" fill={ink} />
        </>
      )}
    </svg>
  );
};
