import React from 'react';

export type HomepageSeasonEditionId = 'xc' | 'indoor' | 'track' | 'championship';

export interface SeasonalSpotlightFeature {
  tag: string;
  title: string;
  desc: string;
}

export interface HomepageSeasonEdition {
  id: HomepageSeasonEditionId;
  label: string;
  shortLabel: string;
  seasonWindow: string;
  seasonTag: string;
  heroSubhead: string;
  heroBackground: string;
  heroBorderColor: string;
  accentSwatchHex: string;
  ctaBg: string;
  ctaText: string;
  activeBorderColor: string;
  activeBgTint: string;
  accentTextLight: string;
  accentTextDark: string;
  underlayColor: string;
  features: ReadonlyArray<SeasonalSpotlightFeature>;
}

export const HOMEPAGE_SEASON_EDITIONS: ReadonlyArray<HomepageSeasonEdition> = [
  {
    id: 'xc',
    label: 'Cross Country',
    shortLabel: 'XC',
    seasonWindow: 'Aug - Nov',
    seasonTag: '5K TRAIL CONTOUR',
    heroSubhead:
      'Built for muddy 5K finish chutes, off-track park loops, and varsity pack spreads. Queue rapid chute finishes completely offline, scale mileage pods across your roster, and catch early-season shin overload spikes before conference.',
    heroBackground: 'linear-gradient(135deg, #1E4D36 0%, #19422E 52%, #112E20 100%)',
    heroBorderColor: 'rgba(17, 46, 32, 0.55)',
    accentSwatchHex: '#1E4D36',
    ctaBg: '#1E4D36',
    ctaText: '#F6F3EC',
    activeBorderColor: '#1E4D36',
    activeBgTint: 'rgba(30, 77, 54, 0.11)',
    accentTextLight: '#1E4D36',
    accentTextDark: '#86EFAC',
    underlayColor: '#1E4D36',
    features: [
      {
        tag: 'XC CHUTE TIMING',
        title: 'Offline Rapid Finish-Chute Queue',
        desc: 'Tap once as every runner crosses the 5K chute in zero-signal parks, then match bibs in order.',
      },
      {
        tag: 'OFF-TRACK VENUES',
        title: 'Park Loops, Course Splits & Pack Pods',
        desc: 'Schedule trail progressions and auto-scale Varsity, JV, and Frosh targets with no GPS watch required.',
      },
      {
        tag: 'BONE IMPACT GUARD',
        title: 'Early-Season Shin & Tendon Ramp Alerts',
        desc: 'Dual-engine orthopedic tracking flags 7-day impact spikes before stress injuries derail October.',
      },
    ],
  },
  {
    id: 'indoor',
    label: 'Indoor 200m',
    shortLabel: 'Indoor',
    seasonWindow: 'Dec - Feb',
    seasonTag: 'BANKED 200M OVAL',
    heroSubhead:
      'Engineered for tight 200m banked turns, rapid infield 60m heats, and winter championship relays. Convert flat-to-banked NCAA marks automatically, build DMR lineups in seconds, and morph workouts indoors when weather hits.',
    heroBackground: 'linear-gradient(135deg, #182636 0%, #131F2D 52%, #0C1520 100%)',
    heroBorderColor: 'rgba(46, 70, 96, 0.55)',
    accentSwatchHex: '#1D3557',
    ctaBg: '#182636',
    ctaText: '#F6F3EC',
    activeBorderColor: '#182636',
    activeBgTint: 'rgba(24, 38, 54, 0.1)',
    accentTextLight: '#0369A1',
    accentTextDark: '#38BDF8',
    underlayColor: '#182636',
    features: [
      {
        tag: 'NCAA TRACK MATH',
        title: 'Flat, Banked 200m & Altitude Conversions',
        desc: 'Convert indoor flat 200m splits to banked 200m, outdoor 400m, and 3,000ft+ altitude equivalents.',
      },
      {
        tag: 'RELAY OPTIMIZER',
        title: 'DMR & 4x800m Leg Split Staging',
        desc: 'Assemble Distance Medley and 4x800m squads from verified seeds with live lap-split tracking.',
      },
      {
        tag: 'WINTER MORPH',
        title: 'Indoor Spin & Readiness Substitutions',
        desc: 'Swap frozen track sessions for aerobic bike equivalents while protecting tibial load and HRV.',
      },
    ],
  },
  {
    id: 'track',
    label: 'Spring Track',
    shortLabel: 'Track',
    seasonWindow: 'Mar - May',
    seasonTag: '400M MONDO CLAY',
    heroSubhead:
      'Every hundredth of a second, every personal best, and every athlete on your roster deserves better than soggy clipboards and scattered group chats. Time practices offline, score field pits live, and run meet day from one home.',
    heroBackground: 'linear-gradient(135deg, #B83A24 0%, #A9311C 52%, #8D2513 100%)',
    heroBorderColor: 'rgba(138, 38, 20, 0.45)',
    accentSwatchHex: '#B83A24',
    ctaBg: '#B83A24',
    ctaText: '#F6F3EC',
    activeBorderColor: '#B83A24',
    activeBgTint: 'rgba(184, 58, 36, 0.1)',
    accentTextLight: '#9E2E1A',
    accentTextDark: '#F07A65',
    underlayColor: '#B83A24',
    features: [
      {
        tag: 'TRACK + FIELD',
        title: '0.01s Oval Splits & Live Field Pit Sheets',
        desc: 'Time multi-pod intervals alongside live Jumps, Vault (O/XO/X), and Throws flights with volunteer passes.',
      },
      {
        tag: 'OVAL GPS FUSION',
        title: 'Auto-Scaled Pace Pods & Lane-Snapped GPS',
        desc: 'Write shorthand once to split every pod and snap noisy watch tracks back to exact 400m lanes.',
      },
      {
        tag: '2-WAY INTEROP',
        title: 'Hy-Tek, Athletic.net & NFHS 4-Event Checks',
        desc: 'Export clean .HY3 entries with injury lockouts and pull verified meet results back automatically.',
      },
    ],
  },
  {
    id: 'championship',
    label: 'State Finals',
    shortLabel: 'Finals',
    seasonWindow: 'May - Jun',
    seasonTag: 'NIGHT FINALS · FAT',
    heroSubhead:
      'Built for conference championships, state qualifying windows, and night-session finals. Track HS State and NCAA benchmarks, reconcile FinishLynx photo-finish marks, and spot event turnaround conflicts before clerk check-in.',
    heroBackground: 'linear-gradient(135deg, #1A1B19 0%, #131413 55%, #090A09 100%)',
    heroBorderColor: 'rgba(212, 175, 55, 0.48)',
    accentSwatchHex: '#D4AF37',
    ctaBg: '#121413',
    ctaText: '#D8FF2A',
    activeBorderColor: '#B8860B',
    activeBgTint: 'rgba(212, 175, 55, 0.12)',
    accentTextLight: '#92400E',
    accentTextDark: '#F5D061',
    underlayColor: '#121413',
    features: [
      {
        tag: 'QUALIFYING CUTS',
        title: 'HS State, Nationals & NCAA Benchmarks',
        desc: 'Compare every athlete against State Championship, Nationals, and NCAA D1/D2/D3 qualifying standards.',
      },
      {
        tag: 'PHOTO-FINISH FAT',
        title: 'FinishLynx .LIF / .LFF & Live Scoreboard',
        desc: 'Reconcile official 0.001s FAT results with hand splits and publish zero-login meet pages for fans.',
      },
      {
        tag: 'PEAK & STAGING',
        title: 'Turnaround Conflict Arcs & Taper Readiness',
        desc: 'Catch tight back-to-back double-event turnarounds on the staging oval and dial in Banister TSB peaks.',
      },
    ],
  },
];

/**
 * Resolves the canonical US scholastic & collegiate athletic season from a calendar date:
 * - Aug 1 - Nov 30: Fall Cross Country (`xc`)
 * - Dec 1 - Feb 29: Winter Indoor 200m (`indoor`)
 * - Mar 1 - May 14 (and Jul summer meets): Spring Track (`track`)
 * - May 15 - Jun 30: Championship / State Finals (`championship`)
 */
export function resolveAutoSeasonEdition(now: Date = new Date()): HomepageSeasonEditionId {
  const month = now.getMonth(); // 0 = Jan ... 11 = Dec
  const day = now.getDate();
  if (month >= 7 && month <= 10) return 'xc';
  if (month === 11 || month <= 1) return 'indoor';
  if ((month === 4 && day >= 15) || month === 5) return 'championship';
  return 'track';
}

export function resolveInitialHomepageEdition(now: Date = new Date()): HomepageSeasonEditionId {
  if (typeof window === 'undefined') return resolveAutoSeasonEdition(now);
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get('edition')?.trim().toLowerCase();
    if (param === 'track' || param === 'xc' || param === 'indoor' || param === 'championship') {
      return param;
    }
    const stored = sessionStorage.getItem('thresh_homepage_edition');
    if (stored === 'track' || stored === 'xc' || stored === 'indoor' || stored === 'championship') {
      return stored;
    }
  } catch {
    // ignore storage errors
  }
  return resolveAutoSeasonEdition(now);
}

export function getHomepageSeasonEdition(id: HomepageSeasonEditionId): HomepageSeasonEdition {
  return HOMEPAGE_SEASON_EDITIONS.find((e) => e.id === id) || HOMEPAGE_SEASON_EDITIONS[2];
}

export const HeroSeasonArtwork: React.FC<{
  edition: HomepageSeasonEditionId;
  formId: string;
}> = ({ edition, formId }) => {
  const gradId = `${formId}-track-fade-grad`;
  const maskId = `${formId}-track-fade-mask`;

  return (
    <svg
      data-testid="hero-track-svg"
      data-edition={edition}
      viewBox="0 0 600 280"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none select-none absolute -right-10 sm:-right-6 top-1/2 -translate-y-1/2 h-[94%] sm:h-[98%] w-auto max-w-none opacity-35 sm:opacity-100"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="28%" stopColor="#FFFFFF" stopOpacity="0.03" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.40" />
          <stop offset="80%" stopColor="#FFFFFF" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
        </linearGradient>
        <mask id={maskId}>
          <rect x="0" y="0" width="600" height="280" fill={`url(#${gradId})`} />
        </mask>
      </defs>

      {edition === 'track' && (
        <g mask={`url(#${maskId})`} opacity="0.62">
          <rect x="146" y="50" width="400" height="180" rx="90" fill="#121413" fillOpacity="0.14" />
          {[0, 1, 2, 3, 4, 5, 6].map((k) => {
            const r = 90 + k * 7;
            const x = 236 - r;
            const y = 140 - r;
            const w = 220 + 2 * r;
            const h = 2 * r;
            const isEdge = k === 0 || k === 6;
            return (
              <rect
                key={`hero-oval-${k}`}
                x={x}
                y={y}
                width={w}
                height={h}
                rx={r}
                stroke="#F6F3EC"
                strokeOpacity={isEdge ? 0.96 : 0.62}
                strokeWidth={isEdge ? 2.2 : 1.2}
              />
            );
          })}
          {[0, 1, 2, 3, 4, 5, 6].map((k) => {
            const y = 230 + k * 7;
            const isEdge = k === 0 || k === 6;
            return (
              <line
                key={`hero-chute-${k}`}
                x1="56"
                y1={y}
                x2={k === 0 ? 236 : 456}
                y2={y}
                stroke="#F6F3EC"
                strokeOpacity={isEdge ? 0.96 : 0.62}
                strokeWidth={isEdge ? 2.2 : 1.2}
              />
            );
          })}
          <line x1="56" y1="230" x2="56" y2="272" stroke="#F6F3EC" strokeWidth="2.2" />
          <line x1="74" y1="230" x2="74" y2="272" stroke="#F6F3EC" strokeWidth="2" strokeDasharray="4 3" />
          <line x1="114" y1="230" x2="114" y2="272" stroke="#F6F3EC" strokeWidth="1.6" strokeOpacity="0.88" />
          <line x1="236" y1="8" x2="236" y2="50" stroke="#F6F3EC" strokeWidth="1.8" strokeDasharray="3 3" strokeOpacity="0.88" />
          <line x1="456" y1="230" x2="456" y2="272" stroke="#D8FF2A" strokeWidth="4" />
        </g>
      )}

      {edition === 'xc' && (
        <g mask={`url(#${maskId})`} opacity="0.72">
          <path d="M 140 24 C 240 10, 340 44, 430 28 C 510 14, 560 40, 594 26" stroke="#F6F3EC" strokeOpacity="0.28" strokeWidth="1.2" />
          <path d="M 120 64 C 220 44, 330 88, 435 62 C 515 42, 562 72, 596 58" stroke="#F6F3EC" strokeOpacity="0.34" strokeWidth="1.2" />
          <path d="M 110 108 C 235 84, 325 138, 442 104 C 522 80, 564 114, 596 98" stroke="#F6F3EC" strokeOpacity="0.38" strokeWidth="1.3" />
          <path d="M 118 158 C 240 132, 336 184, 448 148 C 524 124, 566 164, 596 146" stroke="#F6F3EC" strokeOpacity="0.36" strokeWidth="1.3" />
          <path d="M 124 206 C 246 184, 342 232, 456 196 C 528 174, 568 212, 596 198" stroke="#F6F3EC" strokeOpacity="0.32" strokeWidth="1.2" />
          <path d="M 134 252 C 254 232, 356 268, 466 242 C 534 224, 570 256, 596 244" stroke="#F6F3EC" strokeOpacity="0.26" strokeWidth="1.2" />
          <ellipse cx="478" cy="116" rx="88" ry="52" stroke="#F6F3EC" strokeOpacity="0.44" strokeWidth="1.3" />
          <ellipse cx="478" cy="116" rx="58" ry="34" stroke="#F6F3EC" strokeOpacity="0.52" strokeWidth="1.3" />
          <ellipse cx="478" cy="116" rx="30" ry="18" stroke="#F6F3EC" strokeOpacity="0.6" strokeWidth="1.4" />
          <path
            d="M 150 226 C 218 220, 260 176, 314 148 C 362 122, 396 58, 466 54 C 536 50, 568 104, 558 156 C 548 206, 488 242, 424 236 C 368 230, 346 188, 294 196 C 246 204, 212 246, 152 244"
            stroke="#D8FF2A"
            strokeWidth="3.2"
            strokeDasharray="9 5"
            strokeLinecap="round"
          />
          <circle cx="314" cy="148" r="5" fill="#1E4D36" stroke="#D8FF2A" strokeWidth="2.5" />
          <circle cx="466" cy="54" r="5" fill="#1E4D36" stroke="#D8FF2A" strokeWidth="2.5" />
          <circle cx="558" cy="156" r="5" fill="#1E4D36" stroke="#D8FF2A" strokeWidth="2.5" />
          <rect x="412" y="220" width="24" height="32" rx="3" stroke="#D8FF2A" strokeWidth="2.5" fill="#121413" fillOpacity="0.45" />
          <line x1="424" y1="220" x2="424" y2="252" stroke="#D8FF2A" strokeWidth="3.5" />
          <g fill="#F6F3EC" fontFamily="monospace" fontSize="10" fontWeight="700" opacity="0.9">
            <text x="454" y="42">MILE 2 · +140FT</text>
            <text x="514" y="176">3K RIDGE</text>
            <text x="444" y="241" fill="#D8FF2A">5K CHUTE</text>
          </g>
        </g>
      )}

      {edition === 'indoor' && (
        <g mask={`url(#${maskId})`} opacity="0.7">
          <rect x="190" y="54" width="346" height="172" rx="86" fill="#0A111A" fillOpacity="0.34" />
          {[0, 1, 2, 3, 4, 5].map((k) => {
            const r = 86 + k * 8;
            const x = 276 - r;
            const y = 140 - r;
            const w = 174 + 2 * r;
            const h = 2 * r;
            const isEdge = k === 0 || k === 5;
            return (
              <rect
                key={`indoor-oval-${k}`}
                x={x}
                y={y}
                width={w}
                height={h}
                rx={r}
                stroke={isEdge ? '#E05238' : '#F6F3EC'}
                strokeOpacity={isEdge ? 0.95 : 0.56}
                strokeWidth={isEdge ? 2.4 : 1.2}
              />
            );
          })}
          {[-45, -22, 0, 22, 45].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const cx = 450;
            const cy = 140;
            return (
              <line
                key={`bank-rib-${deg}`}
                x1={cx + Math.cos(rad) * 86}
                y1={cy + Math.sin(rad) * 86}
                x2={cx + Math.cos(rad) * 126}
                y2={cy + Math.sin(rad) * 126}
                stroke="#38BDF8"
                strokeOpacity="0.55"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
            );
          })}
          {[0, 1, 2, 3, 4, 5, 6].map((k) => {
            const y = 104 + k * 12;
            const isEdge = k === 0 || k === 6;
            return (
              <line
                key={`infield-60m-${k}`}
                x1="242"
                y1={y}
                x2="484"
                y2={y}
                stroke="#F6F3EC"
                strokeOpacity={isEdge ? 0.85 : 0.45}
                strokeWidth={isEdge ? 1.8 : 1}
              />
            );
          })}
          <line x1="258" y1="104" x2="258" y2="176" stroke="#F6F3EC" strokeWidth="1.8" strokeDasharray="3 3" />
          <line x1="468" y1="104" x2="468" y2="176" stroke="#D8FF2A" strokeWidth="3.5" />
          <path d="M 450 226 L 450 266" stroke="#D8FF2A" strokeWidth="4" />
          <text x="392" y="191" fill="#D8FF2A" fontFamily="monospace" fontSize="9.5" fontWeight="700">
            60M STRAIGHT
          </text>
          <text x="486" y="144" fill="#38BDF8" fontFamily="monospace" fontSize="9.5" fontWeight="700">
            12° BANK
          </text>
        </g>
      )}

      {edition === 'championship' && (
        <g mask={`url(#${maskId})`} opacity="0.78">
          <rect x="146" y="50" width="400" height="180" rx="90" fill="#D4AF37" fillOpacity="0.06" />
          {[0, 1, 2, 3, 4, 5, 6].map((k) => {
            const r = 90 + k * 7;
            const x = 236 - r;
            const y = 140 - r;
            const w = 220 + 2 * r;
            const h = 2 * r;
            const isEdge = k === 0 || k === 6;
            return (
              <rect
                key={`champ-oval-${k}`}
                x={x}
                y={y}
                width={w}
                height={h}
                rx={r}
                stroke={isEdge ? '#F5D061' : '#D4AF37'}
                strokeOpacity={isEdge ? 0.95 : 0.48}
                strokeWidth={isEdge ? 2.2 : 1.15}
              />
            );
          })}
          {[0, 1, 2, 3, 4, 5, 6].map((k) => {
            const y = 230 + k * 7;
            const isEdge = k === 0 || k === 6;
            return (
              <line
                key={`champ-chute-${k}`}
                x1="56"
                y1={y}
                x2={k === 0 ? 236 : 456}
                y2={y}
                stroke={isEdge ? '#F5D061' : '#D4AF37'}
                strokeOpacity={isEdge ? 0.92 : 0.46}
                strokeWidth={isEdge ? 2.2 : 1.15}
              />
            );
          })}
          <line x1="456" y1="4" x2="456" y2="276" stroke="#D8FF2A" strokeWidth="1.5" strokeDasharray="4 4" strokeOpacity="0.55" />
          <line x1="456" y1="230" x2="456" y2="272" stroke="#D8FF2A" strokeWidth="4.5" />
          <rect x="466" y="18" width="112" height="24" rx="3" fill="#121413" stroke="#F5D061" strokeWidth="1.2" />
          <text x="476" y="34" fill="#F5D061" fontFamily="monospace" fontSize="10" fontWeight="700">
            FAT 0.001s BEAM
          </text>
          <circle cx="456" cy="251" r="6" fill="#D8FF2A" fillOpacity="0.28" />
        </g>
      )}
    </svg>
  );
};
