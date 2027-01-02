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
  1: '',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
};

/**
 * Haute Horlogerie 5-Tier Heraldic Crest Emblem System (Option B refined — JLC / Chopard watchmaking finish).
 * All 5 tiers are metallic; ZERO octagons, ZERO puffy 3D pillow shapes, ZERO pip/label on Base (Tier 1).
 *
 * - Tier 1 (Base):     Brushed satin-steel circular medallion, recessed cloisonné enamel dial.
 * - Tier 2 (Silver):   Engraved rhodium-silver Swiss heraldic shield with chamfered inner filet.
 * - Tier 3 (Gold):     18K satin champagne-gold shield with 3 flat-faceted architectural pinion blades per flank.
 * - Tier 4 (Platinum): Bi-metal brushed platinum + 18K gold inner filet, 4 dual-tier pinions, diamond-cut 4-pt star.
 * - Tier 5 (Obsidian): Black PVD obsidian shield, 18K gold outer bezel + razor Volt inner filet, Volt-cut motif & apex star.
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
  const effTier: CraftBadgeTier = !unlocked ? 0 : tier && tier >= 1 ? (tier > 5 ? 5 : tier) : 1;

  if (hiddenLocked) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 84 84"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle
          cx="42"
          cy="42"
          r="29"
          fill="none"
          stroke="#9E998E"
          strokeWidth="1.25"
          strokeDasharray="3.5 3.5"
        />
        <text
          x="42"
          y="49"
          textAnchor="middle"
          fontFamily="JetBrains Mono, monospace"
          fontSize="20"
          fontWeight="600"
          fill="#9E998E"
        >
          ?
        </text>
      </svg>
    );
  }

  const steelGrad = `st-${uid}`;
  const rhodiumGrad = `rh-${uid}`;
  const goldGrad = `gd-${uid}`;
  const goldDarkGrad = `gdk-${uid}`;
  const platGrad = `pl-${uid}`;
  const obsGrad = `ob-${uid}`;
  const dialGrad = `dl-${uid}`;
  const glassSheenGrad = `gs-${uid}`;

  // Clean Swiss heraldic shield geometry (outer & recessed inner enamel)
  const shieldOuter = 'M42 13 L63 19.5 L61.8 43.5 C60.8 56.2 51.8 65.2 42 71 C32.2 65.2 23.2 56.2 22.2 43.5 L21 19.5 Z';
  const shieldFilet = 'M42 16.2 L60.2 21.8 L59.1 43 C58.3 54 50.4 62 42 67.2 C33.6 62 25.7 54 24.9 43 L23.8 21.8 Z';
  const shieldDial = 'M42 18.4 L58.4 23.4 L57.4 42.6 C56.7 52.6 49.6 59.8 42 64.6 C34.4 59.8 27.3 52.6 26.6 42.6 L25.6 23.4 Z';

  // Motif colors (razor-crisp monochrome engraved contrast per metal tier)
  const isObsidian = effTier === 5;
  const ink = !unlocked
    ? '#8B877E'
    : isObsidian
      ? '#D8FF2A'
      : effTier === 3
        ? '#FFF9E8'
        : '#F6F3EC';
  const subInk = !unlocked
    ? '#A8A399'
    : isObsidian
      ? '#E5C675'
      : effTier === 3
        ? '#F2D896'
        : effTier === 4
          ? '#E6ECF2'
          : 'rgba(246,243,236,0.72)';

  const dialCenterY = effTier >= 2 ? 40 : 42;
  const motifScale = effTier >= 2 ? 0.78 : 0.84;

  const renderMotif = () => (
    <g
      transform={`translate(42 ${dialCenterY}) scale(${motifScale}) translate(-32 -32)`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'SUN_RISE' && (
        <>
          <path d="M16 40 A16 16 0 0 1 48 40" fill="none" stroke={ink} strokeWidth="2.4" />
          <line x1="12" y1="40" x2="52" y2="40" stroke={ink} strokeWidth="2.2" />
          <line x1="32" y1="15" x2="32" y2="21" stroke={subInk} strokeWidth="1.9" />
          <line x1="18" y1="21" x2="22" y2="25" stroke={subInk} strokeWidth="1.8" />
          <line x1="46" y1="21" x2="42" y2="25" stroke={subInk} strokeWidth="1.8" />
          <line x1="20" y1="46" x2="44" y2="46" stroke={subInk} strokeWidth="1.6" />
        </>
      )}
      {kind === 'CHEVRON_DOWN' && (
        <>
          <polyline points="17,22 32,33 47,22" fill="none" stroke={ink} strokeWidth="2.6" />
          <polyline points="17,33 32,44 47,33" fill="none" stroke={subInk} strokeWidth="2.2" />
        </>
      )}
      {kind === 'BARS_ASCEND' && (
        <>
          <rect x="16" y="34" width="6.5" height="14" rx="0.8" fill={subInk} />
          <rect x="28.75" y="25" width="6.5" height="23" rx="0.8" fill={ink} />
          <rect x="41.5" y="16" width="6.5" height="32" rx="0.8" fill={ink} />
        </>
      )}
      {kind === 'RAIN_HATCH' && (
        <>
          {[18, 27, 36, 45].map((x) => (
            <line key={x} x1={x + 4} y1="18" x2={x - 4} y2="46" stroke={x === 27 || x === 36 ? ink : subInk} strokeWidth="2.2" />
          ))}
        </>
      )}
      {kind === 'OVAL_RING' && (
        <>
          <ellipse cx="32" cy="32" rx="19" ry="12" fill="none" stroke={ink} strokeWidth="2.3" />
          <ellipse cx="32" cy="32" rx="13" ry="7.4" fill="none" stroke={subInk} strokeWidth="1.4" />
        </>
      )}
      {kind === 'COMEBACK_LINE' && (
        <>
          <polyline points="14,39 25,39 31,45 40,21 50,21" fill="none" stroke={ink} strokeWidth="2.6" />
          <circle cx="50" cy="21" r="2.6" fill={ink} />
        </>
      )}
      {kind === 'FOUR_QUAD' && (
        <>
          <circle cx="32" cy="32" r="16" fill="none" stroke={ink} strokeWidth="1.9" />
          <line x1="32" y1="16" x2="32" y2="48" stroke={subInk} strokeWidth="1.5" />
          <line x1="16" y1="32" x2="48" y2="32" stroke={subInk} strokeWidth="1.5" />
          <circle cx="32" cy="32" r="3.4" fill={ink} />
        </>
      )}
      {kind === 'COMPASS_GRID' && (
        <>
          <circle cx="32" cy="32" r="15" fill="none" stroke={subInk} strokeWidth="1.5" />
          <polygon points="32,14 36.2,32 32,50 27.8,32" fill="none" stroke={ink} strokeWidth="1.8" />
          <line x1="14" y1="32" x2="50" y2="32" stroke={subInk} strokeWidth="1.3" />
          {effTier >= 4 && <polygon points="32,17 34.5,32 32,32" fill={ink} fillOpacity="0.8" />}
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
                r={effTier >= 4 && r === 1 && c === 1 ? 3.5 : 2.6}
                fill={(r + c) % 2 === 0 ? ink : subInk}
              />
            ))
          )}
        </>
      )}
      {kind === 'MOUNTAIN_PEAK' && (
        <>
          <polyline points="13,44 25,22 34,36 42,26 51,44" fill="none" stroke={ink} strokeWidth="2.4" />
          {effTier >= 3 && <polygon points="25,22 28.5,28.5 21.5,28.5" fill={subInk} />}
        </>
      )}
      {kind === 'CLOCK_DIAL' && (
        <>
          <circle cx="32" cy="32" r="16" fill="none" stroke={subInk} strokeWidth="1.7" />
          <polyline points="32,19 32,32 42,36" fill="none" stroke={ink} strokeWidth="2.4" />
          <circle cx="32" cy="32" r="2.2" fill={ink} />
        </>
      )}
      {kind === 'STAR_MARK' && (
        <polygon
          points="32,13 37,25.8 50.5,27 40.3,35.8 43.2,49 32,42 20.8,49 23.7,35.8 13.5,27 27,25.8"
          fill={effTier >= 3 ? ink : 'none'}
          fillOpacity={effTier === 5 ? 0.92 : effTier >= 3 ? 0.25 : 0}
          stroke={ink}
          strokeWidth="2.1"
        />
      )}
      {kind === 'SHOES_STEP' && (
        <>
          <path d="M14 39 L21 25 L31 30 L45 30 L50 39 Z" fill="none" stroke={ink} strokeWidth="2.3" />
          <line x1="14" y1="43.5" x2="50" y2="43.5" stroke={subInk} strokeWidth="1.8" />
        </>
      )}
      {kind === 'WAVE_POOL' && (
        <>
          <path d="M13 26 Q22.5 19.5 32 26 T51 26" fill="none" stroke={ink} strokeWidth="2.3" />
          <path d="M13 36 Q22.5 29.5 32 36 T51 36" fill="none" stroke={subInk} strokeWidth="2.2" />
        </>
      )}
      {kind === 'IRON_BAR' && (
        <>
          <line x1="14" y1="32" x2="50" y2="32" stroke={ink} strokeWidth="3" />
          <rect x="14" y="20" width="5.2" height="24" rx="0.8" fill={ink} />
          <rect x="44.8" y="20" width="5.2" height="24" rx="0.8" fill={ink} />
          <rect x="20.8" y="24" width="3.2" height="16" rx="0.5" fill={subInk} />
          <rect x="40" y="24" width="3.2" height="16" rx="0.5" fill={subInk} />
        </>
      )}
      {kind === 'TROPHY_PR' && (
        <>
          <path
            d="M21 17 H43 V27.5 C43 34 38 38.5 32 38.5 C26 38.5 21 34 21 27.5 Z"
            fill={effTier >= 3 ? ink : 'none'}
            fillOpacity={effTier === 5 ? 0.92 : effTier >= 3 ? 0.22 : 0}
            stroke={ink}
            strokeWidth="2.2"
          />
          <path d="M21 21 H15.5 C15.5 27.5 17.5 30.8 21 30.8" fill="none" stroke={subInk} strokeWidth="1.8" />
          <path d="M43 21 H48.5 C48.5 27.5 46.5 30.8 43 30.8" fill="none" stroke={subInk} strokeWidth="1.8" />
          <line x1="32" y1="38.5" x2="32" y2="46.5" stroke={ink} strokeWidth="2.2" />
          <rect x="22" y="46.5" width="20" height="4" rx="1" fill={ink} />
        </>
      )}
      {kind === 'BOLT_PEAK' && (
        <polygon
          points="35.5,11 18,34.5 31.2,34.5 28.2,53 46,28.5 32.8,28.5"
          fill={effTier >= 3 ? ink : 'none'}
          fillOpacity={effTier === 5 ? 0.95 : effTier >= 3 ? 0.24 : 0}
          stroke={ink}
          strokeWidth="2.2"
        />
      )}
    </g>
  );

  // Sleek architectural horological pinion blades (left side; mirrored for right)
  const renderArchitecturalPinions = (tierLevel: 3 | 4 | 5) => {
    const fillOuter = tierLevel === 3 ? `url(#${goldGrad})` : tierLevel === 4 ? `url(#${platGrad})` : `url(#${obsGrad})`;
    const fillInner = tierLevel === 3 ? `url(#${goldDarkGrad})` : tierLevel === 4 ? `url(#${goldGrad})` : `url(#${goldGrad})`;
    const edgeStroke = tierLevel === 3 ? '#7D5E1E' : tierLevel === 4 ? '#5E6872' : '#C89B3C';

    const leftBlades = (
      <g stroke={edgeStroke} strokeWidth="0.65" strokeLinejoin="miter">
        {/* Primary upper swept blade */}
        <polygon points="22.5,22 4,15 8.5,21.5 22.8,27.5" fill={fillOuter} />
        {/* Secondary mid blade */}
        <polygon points="23.2,29 8,25.5 11.5,31 23.4,34" fill={fillInner} />
        {/* Tertiary lower blade */}
        <polygon points="23.6,36 12,35 15,39.5 23.7,40.5" fill={fillOuter} />
        {/* Tier 4/5 fourth fine lower blade + edge highlight */}
        {tierLevel >= 4 && (
          <polygon points="24,42 15.8,43 18.2,46.8 24.4,45.8" fill={fillInner} />
        )}
        {tierLevel === 5 && (
          <>
            <line x1="5.2" y1="15.8" x2="22.4" y2="22.5" stroke="#D8FF2A" strokeWidth="0.85" />
            <line x1="12.5" y1="35.3" x2="23.4" y2="36.2" stroke="#D8FF2A" strokeWidth="0.55" strokeOpacity="0.8" />
          </>
        )}
      </g>
    );

    return (
      <g>
        {leftBlades}
        <g transform="translate(84 0) scale(-1 1)">{leftBlades}</g>
      </g>
    );
  };

  // Faceted diamond-cut 4-point star at the top crest peak (Tier 4 & 5)
  const renderApexStar = (isVolt: boolean) => (
    <g transform="translate(42 8.5)">
      <polygon
        points="0,-6.5 1.8,-1.8 6.5,0 1.8,1.8 0,6.5 -1.8,1.8 -6.5,0 -1.8,-1.8"
        fill={isVolt ? '#D8FF2A' : '#F6F8FA'}
        stroke={isVolt ? '#121413' : '#6B747E'}
        strokeWidth="0.7"
      />
      <polygon points="0,-6.5 1.8,-1.8 0,0" fill={isVolt ? '#FFFFFF' : '#FFFFFF'} fillOpacity="0.65" />
      <polygon points="0,6.5 -1.8,1.8 0,0" fill={isVolt ? '#9AC210' : '#9AA4B0'} fillOpacity="0.65" />
    </g>
  );

  // Subtle guilloché hairlines inside the recessed enamel dial (Tier 3+)
  const renderGuilloche = (color: string, opacity: number) => (
    <g stroke={color} strokeWidth="0.5" strokeOpacity={opacity}>
      {Array.from({ length: 12 }).map((_, i) => {
        const ang = (i * Math.PI) / 6;
        const x1 = 42 + Math.cos(ang) * 7;
        const y1 = 40 + Math.sin(ang) * 7;
        const x2 = 42 + Math.cos(ang) * 20;
        const y2 = 40 + Math.sin(ang) * 20;
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
      })}
    </g>
  );

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 84 84"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        {/* Tier 1 Satin Brushed Steel */}
        <linearGradient id={steelGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#DDE1E5" />
          <stop offset="32%" stopColor="#A9B0B7" />
          <stop offset="68%" stopColor="#7A828A" />
          <stop offset="100%" stopColor="#565D64" />
        </linearGradient>
        {/* Tier 2 Rhodium-Silver */}
        <linearGradient id={rhodiumGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F4F6F8" />
          <stop offset="30%" stopColor="#C8CFD6" />
          <stop offset="72%" stopColor="#8F98A2" />
          <stop offset="100%" stopColor="#636C75" />
        </linearGradient>
        {/* Tier 3/4/5 18K Satin Champagne Gold */}
        <linearGradient id={goldGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F8EBC2" />
          <stop offset="34%" stopColor="#D7B15D" />
          <stop offset="70%" stopColor="#AC8230" />
          <stop offset="100%" stopColor="#6E5116" />
        </linearGradient>
        <linearGradient id={goldDarkGrad} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#6B4E14" />
          <stop offset="52%" stopColor="#C49A42" />
          <stop offset="100%" stopColor="#F2DFAA" />
        </linearGradient>
        {/* Tier 4 Brushed Platinum */}
        <linearGradient id={platGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FAFBFD" />
          <stop offset="38%" stopColor="#D0D7DF" />
          <stop offset="72%" stopColor="#8D97A2" />
          <stop offset="100%" stopColor="#5A636D" />
        </linearGradient>
        {/* Tier 5 Black PVD Obsidian */}
        <linearGradient id={obsGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#323734" />
          <stop offset="48%" stopColor="#121413" />
          <stop offset="100%" stopColor="#070808" />
        </linearGradient>
        {/* Enamel Dial Depth */}
        <linearGradient id={dialGrad} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={unlocked ? accentHex : '#D9D4C9'} stopOpacity={unlocked ? 1 : 0.7} />
          <stop offset="100%" stopColor={unlocked ? accentHex : '#B9B3A7'} stopOpacity={unlocked ? 0.82 : 0.65} />
        </linearGradient>
        {/* Sapphire Crystal Diagonal Reflection */}
        <linearGradient id={glassSheenGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.18" />
          <stop offset="46%" stopColor="#FFFFFF" stopOpacity="0.03" />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.12" />
        </linearGradient>
      </defs>

      {/* Architectural Pinion Wings for Tier 3, 4, 5 */}
      {effTier >= 3 && renderArchitecturalPinions(effTier as 3 | 4 | 5)}

      {/* LOCKED / TIER 1 (Base): Circular Brushed Satin-Steel Medallion (no level pip, ever!) */}
      {effTier <= 1 && (
        <g>
          <circle
            cx="42"
            cy="42"
            r="30.5"
            fill={unlocked ? `url(#${steelGrad})` : '#C9C4B8'}
            stroke={unlocked ? '#3C4248' : '#9E998E'}
            strokeWidth="0.9"
          />
          <circle
            cx="42"
            cy="42"
            r="26.4"
            fill={unlocked ? `url(#${dialGrad})` : '#E8E3D8'}
            stroke={unlocked ? '#F2F5F7' : '#B8B2A6'}
            strokeOpacity={unlocked ? 0.55 : 0.8}
            strokeWidth="0.7"
          />
          {unlocked && (
            <circle cx="42" cy="42" r="26.4" fill={`url(#${glassSheenGrad})`} />
          )}
        </g>
      )}

      {/* TIER 2 (Silver): Engraved Rhodium-Silver Heraldic Shield */}
      {effTier === 2 && (
        <g>
          <path d={shieldOuter} fill={`url(#${rhodiumGrad})`} stroke="#4C545C" strokeWidth="0.85" />
          <path d={shieldFilet} fill="none" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="0.6" />
          <path d={shieldDial} fill={`url(#${dialGrad})`} stroke="#58616A" strokeWidth="0.7" />
          <path d={shieldDial} fill={`url(#${glassSheenGrad})`} />
        </g>
      )}

      {/* TIER 3 (Gold): 18K Satin Champagne Gold Shield */}
      {effTier === 3 && (
        <g>
          <path d={shieldOuter} fill={`url(#${goldGrad})`} stroke="#6B4E14" strokeWidth="0.85" />
          <path d={shieldFilet} fill="none" stroke="#FFF4D1" strokeOpacity="0.65" strokeWidth="0.65" />
          <path d={shieldDial} fill={`url(#${dialGrad})`} stroke="#6E5116" strokeWidth="0.7" />
          {renderGuilloche('#FFF3CC', 0.16)}
          <path d={shieldDial} fill={`url(#${glassSheenGrad})`} />
        </g>
      )}

      {/* TIER 4 (Platinum): Bi-Metal Platinum & 18K Gold Inner Filet */}
      {effTier === 4 && (
        <g>
          <path d={shieldOuter} fill={`url(#${platGrad})`} stroke="#4F5862" strokeWidth="0.85" />
          <path d={shieldFilet} fill="none" stroke={`url(#${goldGrad})`} strokeWidth="1.45" />
          <path d={shieldDial} fill={`url(#${dialGrad})`} stroke="#6E5116" strokeWidth="0.55" />
          {renderGuilloche('#FFFFFF', 0.16)}
          <path d={shieldDial} fill={`url(#${glassSheenGrad})`} />
          {renderApexStar(false)}
        </g>
      )}

      {/* TIER 5 (Obsidian Apex): Black PVD Obsidian + 18K Gold Outer Bezel + Volt Inner Filet */}
      {effTier === 5 && (
        <g>
          <path d={shieldOuter} fill={`url(#${goldGrad})`} stroke="#121413" strokeWidth="0.9" />
          <path d={shieldFilet} fill={`url(#${obsGrad})`} stroke="#D8FF2A" strokeWidth="0.95" />
          <path d={shieldDial} fill={`url(#${obsGrad})`} />
          {renderGuilloche('#D8FF2A', 0.14)}
          {renderApexStar(true)}
        </g>
      )}

      {/* Inner Engraved Motif */}
      {renderMotif()}

      {/* Optional Current-Year Season Jewel (top-right corner, clear of pinions) */}
      {earnedCurrentYear && unlocked && (
        <circle
          cx="69"
          cy="13"
          r="3.8"
          fill="#D8FF2A"
          stroke="#121413"
          strokeWidth="1.2"
        />
      )}

      {/* Optional Tier Roman Numeral Pip — NEVER shown on Tier 1 (Base)! */}
      {showTierPip && unlocked && effTier >= 2 && (
        <g>
          <rect
            x="53"
            y="60"
            width="20"
            height="13.5"
            rx="6.75"
            fill={effTier === 5 ? '#D8FF2A' : effTier === 4 ? '#F4F6F8' : effTier === 3 ? '#F5E7B8' : '#121413'}
            stroke={effTier === 3 ? '#7D5E1E' : effTier === 4 ? '#5A636D' : effTier === 5 ? '#121413' : '#F6F3EC'}
            strokeWidth="0.9"
          />
          <text
            x="63"
            y="69.8"
            textAnchor="middle"
            fontFamily="JetBrains Mono, monospace"
            fontSize="8.8"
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
