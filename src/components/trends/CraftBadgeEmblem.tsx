import React, { useId } from 'react';
import type { CraftBadgeEmblemKind, CraftBadgeTier } from '../../types';

export interface CraftBadgeEmblemProps {
  kind: CraftBadgeEmblemKind;
  accentHex: string;
  unlocked: boolean;
  hiddenLocked?: boolean;
  size?: number;
  tier?: CraftBadgeTier;
  earnedCurrentYear?: boolean;
  showTierPip?: boolean;
}

const ROMAN_TIER: Record<CraftBadgeTier, string> = {
  0: '',
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
};

/**
 * Visually evolving Swiss / Olympic enamel emblem with 4 distinct forms (Pokemon-style evolution):
 * - Tier 1 (Mark): Flat matte plate, crisp single border, base motif.
 * - Tier 2 (Craft): Notched octagon bezel, inner pinstripe, cardinal ticks, evolved motif sheen.
 * - Tier 3 (Mastery): Brushed Gold metallic bezel, flanking laurel arcs, crown pips, rich motif.
 * - Tier 4 (Apex): Obsidian + Starter Volt 8-point starburst crest, outer halo, Volt-core motif.
 */
export const CraftBadgeEmblem: React.FC<CraftBadgeEmblemProps> = ({
  kind,
  accentHex,
  unlocked,
  hiddenLocked = false,
  size = 64,
  tier,
  earnedCurrentYear = false,
  showTierPip = false,
}) => {
  const uid = useId().replace(/:/g, '');
  const effTier: CraftBadgeTier = !unlocked ? 0 : tier && tier >= 1 ? tier : 1;

  if (hiddenLocked) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 72 72"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle
          cx="36"
          cy="36"
          r="26"
          fill="none"
          stroke="#9E998E"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <text
          x="36"
          y="42"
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

  const goldGradId = `mr-gold-${uid}`;
  const apexGradId = `mr-apex-${uid}`;
  const craftGradId = `mr-craft-${uid}`;

  const stroke =
    effTier === 0
      ? '#9E998E'
      : effTier === 4
        ? '#D8FF2A'
        : effTier === 3
          ? '#8F6A14'
          : '#121413';

  const fillBg =
    effTier === 0
      ? 'transparent'
      : effTier === 4
        ? `url(#${apexGradId})`
        : effTier === 3
          ? accentHex
          : effTier === 2
            ? `url(#${craftGradId})`
            : accentHex;

  const ink =
    effTier === 0
      ? '#9E998E'
      : effTier === 4
        ? '#D8FF2A'
        : '#F6F3EC';

  const subInk =
    effTier === 4
      ? '#F6F3EC'
      : effTier === 3
        ? '#F7E7B4'
        : ink;

  // Base + evolved inner motif scaled neatly inside (36, 36)
  const renderMotif = () => {
    const evolved = effTier >= 2;
    const mastery = effTier >= 3;
    const apex = effTier === 4;

    return (
      <g transform="translate(4,4)">
        {kind === 'SUN_RISE' && (
          <>
            <path d="M18 35 A14 14 0 0 1 46 35" fill={mastery ? subInk : 'none'} fillOpacity={mastery ? 0.25 : 0} stroke={ink} strokeWidth={evolved ? 2.6 : 2.3} />
            <line x1="12" y1="36" x2="52" y2="36" stroke={ink} strokeWidth="2.4" />
            <line x1="15" y1="42" x2="49" y2="42" stroke={subInk} strokeWidth="1.9" />
            <line x1="20" y1="47.5" x2="44" y2="47.5" stroke={subInk} strokeWidth="1.5" />
            {evolved && (
              <>
                <line x1="32" y1="13" x2="32" y2="18" stroke={ink} strokeWidth="2" strokeLinecap="round" />
                <line x1="19" y1="18" x2="22.5" y2="21.5" stroke={ink} strokeWidth="2" strokeLinecap="round" />
                <line x1="45" y1="18" x2="41.5" y2="21.5" stroke={ink} strokeWidth="2" strokeLinecap="round" />
              </>
            )}
            {apex && <circle cx="32" cy="30" r="3" fill="#D8FF2A" />}
          </>
        )}
        {kind === 'CHEVRON_DOWN' && (
          <>
            <polyline points="19,20 32,31 45,20" fill="none" stroke={ink} strokeWidth={evolved ? 3.5 : 3} strokeLinecap="round" />
            <polyline points="19,31 32,42 45,31" fill="none" stroke={subInk} strokeWidth={evolved ? 3.5 : 3} strokeLinecap="round" />
            {mastery && <polyline points="22,42 32,50 42,42" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />}
          </>
        )}
        {kind === 'BARS_ASCEND' && (
          <>
            <rect x="16" y="34" width="7" height="14" rx="1" fill={subInk} opacity={evolved ? 0.85 : 1} />
            <rect x="28.5" y="25" width="7" height="23" rx="1" fill={ink} />
            <rect x="41" y="16" width="7" height="32" rx="1" fill={apex ? '#D8FF2A' : ink} />
            {evolved && <polyline points="16,30 32,20 45,11" fill="none" stroke={subInk} strokeWidth="1.8" strokeLinecap="round" />}
          </>
        )}
        {kind === 'RAIN_HATCH' && (
          <>
            <line x1="16" y1="33" x2="33" y2="16" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="20" y1="43" x2="43" y2="20" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
            <line x1="30" y1="47" x2="47" y2="30" stroke={subInk} strokeWidth="2.2" strokeLinecap="round" />
            {mastery && <polygon points="32,12 34,17 39,17 35,20 36.5,25 32,22 27.5,25 29,20 25,17 30,17" fill={ink} opacity="0.85" />}
          </>
        )}
        {kind === 'OVAL_RING' && (
          <>
            <rect x="11" y="19" width="42" height="26" rx="13" fill="none" stroke={ink} strokeWidth="2.2" />
            <rect x="18" y="25" width="28" height="14" rx="7" fill="none" stroke={subInk} strokeWidth="1.6" />
            {evolved && <line x1="32" y1="14" x2="32" y2="19" stroke={ink} strokeWidth="2" />}
            {mastery && <circle cx="32" cy="32" r="3" fill={apex ? '#D8FF2A' : ink} />}
          </>
        )}
        {kind === 'COMEBACK_LINE' && (
          <>
            <line x1="13" y1="40" x2="27" y2="40" stroke={subInk} strokeWidth="2.3" strokeDasharray="4 3" />
            <polyline points="27,40 35,40 49,19" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
            {evolved && <polygon points="49,16 53,22 45,22" fill={ink} />}
          </>
        )}
        {kind === 'FOUR_QUAD' && (
          <>
            {unlocked && (
              <g opacity={effTier === 1 ? 0.92 : 1}>
                <path d="M32 32 L32 13 A19 19 0 0 1 51 32 Z" fill="#D97706" />
                <path d="M32 32 L51 32 A19 19 0 0 1 32 51 Z" fill="#475569" />
                <path d="M32 32 L32 51 A19 19 0 0 1 13 32 Z" fill="#B83A24" />
                <path d="M32 32 L13 32 A19 19 0 0 1 32 13 Z" fill="#1E4D36" />
              </g>
            )}
            <circle cx="32" cy="32" r="19" fill="none" stroke={ink} strokeWidth="1.8" />
            <line x1="32" y1="13" x2="32" y2="51" stroke={unlocked ? '#F6F3EC' : stroke} strokeWidth="1.8" />
            <line x1="13" y1="32" x2="51" y2="32" stroke={unlocked ? '#F6F3EC' : stroke} strokeWidth="1.8" />
            {apex && <circle cx="32" cy="32" r="5" fill="#121413" stroke="#D8FF2A" strokeWidth="2" />}
          </>
        )}
        {kind === 'COMPASS_GRID' && (
          <>
            <circle cx="32" cy="32" r="15" fill="none" stroke={subInk} strokeWidth="1.6" />
            <polygon points="32,13 37,32 32,51 27,32" fill={evolved ? ink : 'none'} fillOpacity={evolved ? 0.35 : 0} stroke={ink} strokeWidth="1.8" />
            <line x1="13" y1="32" x2="51" y2="32" stroke={subInk} strokeWidth="1.4" />
            {mastery && <polygon points="15,32 32,27 49,32 32,37" fill="none" stroke={ink} strokeWidth="1.3" />}
          </>
        )}
        {kind === 'SPLIT_DOTS' && (
          <>
            {[0, 1, 2].map((r) =>
              [0, 1, 2].map((c) => (
                <circle
                  key={`${r}-${c}`}
                  cx={21 + c * 11}
                  cy={21 + r * 11}
                  r={apex && r === 1 && c === 1 ? 4.2 : evolved ? 3.3 : 2.8}
                  fill={mastery && (r + c) % 2 === 0 ? subInk : ink}
                />
              ))
            )}
          </>
        )}
        {kind === 'MOUNTAIN_PEAK' && (
          <>
            <polyline points="12,44 25,22 35,36 42,26 52,44" fill={evolved ? ink : 'none'} fillOpacity={evolved ? 0.2 : 0} stroke={ink} strokeWidth="2.5" strokeLinejoin="round" />
            {mastery && <polygon points="25,22 29,29 21,29" fill={apex ? '#D8FF2A' : '#F6F3EC'} />}
          </>
        )}
        {kind === 'CLOCK_DIAL' && (
          <>
            <circle cx="32" cy="32" r="16" fill="none" stroke={subInk} strokeWidth="1.8" />
            <polyline points="32,19 32,32 42,36" fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
            {evolved && <circle cx="32" cy="32" r="2.5" fill={ink} />}
          </>
        )}
        {kind === 'STAR_MARK' && (
          <polygon
            points="32,13 37.5,25.5 51,27 40.8,36 43.5,49 32,42 20.5,49 23.2,36 13,27 26.5,25.5"
            fill={mastery ? ink : 'none'}
            fillOpacity={apex ? 0.92 : mastery ? 0.28 : 0}
            stroke={ink}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        )}
        {kind === 'SHOES_STEP' && (
          <>
            <path d="M14 39 L21 25 L31 30 L45 30 L50 39 Z" fill={evolved ? ink : 'none'} fillOpacity={evolved ? 0.22 : 0} stroke={ink} strokeWidth="2.4" strokeLinejoin="round" />
            <line x1="14" y1="43" x2="50" y2="43" stroke={subInk} strokeWidth="2" />
          </>
        )}
        {kind === 'WAVE_POOL' && (
          <>
            <path d="M13 26 Q22.5 19 32 26 T51 26" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M13 36 Q22.5 29 32 36 T51 36" fill="none" stroke={subInk} strokeWidth="2.4" strokeLinecap="round" />
            {mastery && <path d="M18 45 Q25 40 32 45 T46 45" fill="none" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />}
          </>
        )}
        {kind === 'IRON_BAR' && (
          <>
            <line x1="14" y1="32" x2="50" y2="32" stroke={ink} strokeWidth="3.2" />
            <rect x="14" y="20" width="5.5" height="24" rx="1" fill={ink} />
            <rect x="44.5" y="20" width="5.5" height="24" rx="1" fill={ink} />
            {evolved && (
              <>
                <rect x="21" y="24" width="3.5" height="16" rx="0.5" fill={subInk} />
                <rect x="39.5" y="24" width="3.5" height="16" rx="0.5" fill={subInk} />
              </>
            )}
          </>
        )}
        {kind === 'TROPHY_PR' && (
          <>
            <path d="M21 17 H43 V27 C43 34 38 38 32 38 C26 38 21 34 21 27 Z" fill={mastery ? ink : 'none'} fillOpacity={apex ? 0.3 : mastery ? 0.2 : 0} stroke={ink} strokeWidth="2.3" strokeLinejoin="round" />
            <path d="M21 21 H15 C15 28 17 31 21 31" fill="none" stroke={subInk} strokeWidth="1.8" />
            <path d="M43 21 H49 C49 28 47 31 43 31" fill="none" stroke={subInk} strokeWidth="1.8" />
            <line x1="32" y1="38" x2="32" y2="46" stroke={ink} strokeWidth="2.4" />
            <rect x="22" y="46" width="20" height="4.5" rx="1.5" fill={ink} />
            {evolved && <polygon points="32,21 34,25.5 38.5,26 35,29 36,33.5 32,31 28,33.5 29,29 25.5,26 30,25.5" fill={apex ? '#D8FF2A' : subInk} />}
          </>
        )}
        {kind === 'BOLT_PEAK' && (
          <>
            <polygon
              points="35,11 17,34 31,34 28,53 47,28 33,28"
              fill={evolved ? ink : 'none'}
              fillOpacity={apex ? 0.92 : evolved ? 0.25 : 0}
              stroke={ink}
              strokeWidth="2.3"
              strokeLinejoin="round"
            />
            {mastery && (
              <>
                <line x1="12" y1="22" x2="18" y2="25" stroke={subInk} strokeWidth="1.8" strokeLinecap="round" />
                <line x1="46" y1="40" x2="52" y2="43" stroke={subInk} strokeWidth="1.8" strokeLinecap="round" />
              </>
            )}
          </>
        )}
      </g>
    );
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 72 72"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F7E7B4" />
          <stop offset="48%" stopColor="#D4AF37" />
          <stop offset="100%" stopColor="#8F6A14" />
        </linearGradient>
        <linearGradient id={apexGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1A1D1B" />
          <stop offset="55%" stopColor="#121413" />
          <stop offset="100%" stopColor={accentHex} />
        </linearGradient>
        <linearGradient id={craftGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={accentHex} />
          <stop offset="100%" stopColor="#121413" stopOpacity="0.88" />
        </linearGradient>
      </defs>

      {/* Tier 4 (Apex): Radiant 8-point starburst outer halo */}
      {effTier === 4 && (
        <polygon
          points="36,1 43,14 58,9 54,24 69,28 58,39 67,53 52,53 51,68 36,61 21,68 20,53 5,53 14,39 3,28 18,24 14,9 29,14"
          fill="#121413"
          stroke="#D8FF2A"
          strokeWidth="1.6"
        />
      )}

      {/* Tier 3 (Mastery): Brushed gold flanking laurel arcs & crown pips */}
      {effTier === 3 && (
        <g>
          <path d="M12 52 A27 27 0 0 1 12 20" fill="none" stroke={`url(#${goldGradId})`} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M60 52 A27 27 0 0 0 60 20" fill="none" stroke={`url(#${goldGradId})`} strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="30" cy="6" r="2.2" fill="#D4AF37" />
          <circle cx="36" cy="4.5" r="2.8" fill="#F7E7B4" stroke="#8F6A14" strokeWidth="0.9" />
          <circle cx="42" cy="6" r="2.2" fill="#D4AF37" />
        </g>
      )}

      {/* Primary Badge Vessel — evolves geometrically from Circle -> Octagon -> Gold Medallion -> Apex Shield */}
      {effTier <= 1 && (
        <circle cx="36" cy="36" r="26" fill={fillBg} stroke={stroke} strokeWidth="2" />
      )}
      {effTier === 2 && (
        <>
          <polygon
            points="25,8 47,8 64,25 64,47 47,64 25,64 8,47 8,25"
            fill={fillBg}
            stroke={stroke}
            strokeWidth="2.2"
          />
          <polygon
            points="27,12 45,12 60,27 60,45 45,60 27,60 12,45 12,27"
            fill="none"
            stroke="#F6F3EC"
            strokeOpacity="0.45"
            strokeWidth="1.1"
          />
          <line x1="36" y1="6" x2="36" y2="11" stroke={stroke} strokeWidth="2" />
          <line x1="36" y1="61" x2="36" y2="66" stroke={stroke} strokeWidth="2" />
          <line x1="6" y1="36" x2="11" y2="36" stroke={stroke} strokeWidth="2" />
          <line x1="61" y1="36" x2="66" y2="36" stroke={stroke} strokeWidth="2" />
        </>
      )}
      {effTier === 3 && (
        <>
          <circle cx="36" cy="36" r="27" fill={`url(#${goldGradId})`} stroke="#8F6A14" strokeWidth="1.5" />
          <circle cx="36" cy="36" r="23" fill={fillBg} stroke="#F7E7B4" strokeWidth="1.3" />
        </>
      )}
      {effTier === 4 && (
        <>
          <circle cx="36" cy="36" r="25" fill={fillBg} stroke="#D8FF2A" strokeWidth="2" />
          <circle cx="36" cy="36" r="21.5" fill="none" stroke="#F6F3EC" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 3" />
        </>
      )}

      {/* Evolved Inner Motif */}
      {renderMotif()}

      {/* Optional Current-Year Season Seal Dot */}
      {earnedCurrentYear && unlocked && effTier < 4 && (
        <circle cx="57" cy="14" r="4.5" fill="#D8FF2A" stroke="#121413" strokeWidth="1.5" />
      )}

      {/* Optional Corner Tier Roman Numeral Pip */}
      {showTierPip && unlocked && effTier >= 1 && (
        <g>
          <rect
            x="45"
            y="50"
            width="22"
            height="16"
            rx="8"
            fill={effTier === 4 ? '#D8FF2A' : effTier === 3 ? '#F7E7B4' : '#121413'}
            stroke={effTier === 3 ? '#8F6A14' : '#F6F3EC'}
            strokeWidth="1.2"
          />
          <text
            x="56"
            y="61.5"
            textAnchor="middle"
            fontFamily="JetBrains Mono, monospace"
            fontSize="9.5"
            fontWeight="800"
            fill={effTier >= 3 ? '#121413' : '#F6F3EC'}
          >
            {ROMAN_TIER[effTier]}
          </text>
        </g>
      )}
    </svg>
  );
};
