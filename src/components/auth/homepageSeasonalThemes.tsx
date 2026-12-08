import React from 'react';
import {
  readSeasonalColorSchemePreference,
  resolveActiveSeasonEdition,
  resolveAutoSeasonEdition,
  type SeasonEditionId,
} from '../../utils/seasonalThemeEngine';

export type HomepageSeasonEditionId = SeasonEditionId;
export { resolveAutoSeasonEdition };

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
  ctaBgDark: string;
  ctaTextDark: string;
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
    ctaBgDark: '#245D41',
    ctaTextDark: '#F6F3EC',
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
    ctaBgDark: '#233B55',
    ctaTextDark: '#F6F3EC',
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
    ctaBgDark: '#C23F28',
    ctaTextDark: '#FFFFFF',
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
    ctaBgDark: '#D8FF2A',
    ctaTextDark: '#121413',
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

export function resolveInitialHomepageEdition(now: Date = new Date()): HomepageSeasonEditionId {
  return resolveActiveSeasonEdition(readSeasonalColorSchemePreference(), now);
}

export function getHomepageSeasonEdition(id: HomepageSeasonEditionId): HomepageSeasonEdition {
  return HOMEPAGE_SEASON_EDITIONS.find((e) => e.id === id) || HOMEPAGE_SEASON_EDITIONS[2];
}

const HERO_PHOTO_MEDIA: Record<
  HomepageSeasonEditionId,
  {
    src: string;
    srcSet?: string;
    fallbackImageSrc?: string;
    midSrc?: string;
    midSrcSet?: string;
    midYShift: string;
    midScale: number;
    scrim: string;
    objectPosition: string;
  }
> = {
  track: {
    src: '/media/p2/home-track-scene-1920.webp',
    srcSet: '/media/p2/home-track-scene-1920.webp 1920w, /media/p2/home-track-scene-3840.webp 3840w',
    fallbackImageSrc: '/media/hero-track.webp',
    midSrc: '/media/p2/home-track-mid-1920.webp',
    midSrcSet: '/media/p2/home-track-mid-1920.webp 1920w, /media/p2/home-track-mid-3840.webp 3840w',
    midYShift: '-4%',
    midScale: 1.03,
    scrim:
      'linear-gradient(180deg, rgba(12, 16, 22, 0.78) 0%, rgba(12, 16, 22, 0.36) 24%, rgba(12, 16, 22, 0.56) 72%, rgba(12, 16, 22, 0.74) 100%), linear-gradient(95deg, rgba(12, 16, 22, 0.82) 0%, rgba(12, 16, 22, 0.64) 42%, rgba(12, 16, 22, 0.14) 74%, transparent 100%)',
    objectPosition: 'center 56%',
  },
  xc: {
    src: '/media/p2/home-xc-scene-1920.webp',
    srcSet: '/media/p2/home-xc-scene-1920.webp 1920w, /media/p2/home-xc-scene-3840.webp 3840w',
    fallbackImageSrc: '/media/hero-xc.webp',
    midSrc: '/media/p2/home-xc-mid-1920.webp',
    midSrcSet: '/media/p2/home-xc-mid-1920.webp 1920w, /media/p2/home-xc-mid-3840.webp 3840w',
    midYShift: '3%',
    midScale: 1.04,
    scrim:
      'linear-gradient(180deg, rgba(10, 22, 15, 0.76) 0%, rgba(10, 22, 15, 0.28) 24%, rgba(10, 22, 15, 0.44) 76%, rgba(10, 22, 15, 0.64) 100%), linear-gradient(95deg, rgba(10, 24, 16, 0.78) 0%, rgba(10, 24, 16, 0.58) 42%, rgba(10, 24, 16, 0.12) 74%, transparent 100%)',
    objectPosition: 'center center',
  },
  indoor: {
    src: '/media/p2/home-indoor-scene-1920.webp',
    srcSet: '/media/p2/home-indoor-scene-1920.webp 1920w, /media/p2/home-indoor-scene-3840.webp 3840w',
    fallbackImageSrc: '/media/hero-indoor.webp',
    midSrc: '/media/p2/home-indoor-mid-1920.webp',
    midSrcSet: '/media/p2/home-indoor-mid-1920.webp 1920w, /media/p2/home-indoor-mid-3840.webp 3840w',
    midYShift: '0%',
    midScale: 1.04,
    scrim:
      'linear-gradient(180deg, rgba(10, 16, 24, 0.76) 0%, rgba(10, 16, 24, 0.28) 24%, rgba(10, 16, 24, 0.46) 76%, rgba(10, 16, 24, 0.66) 100%), linear-gradient(95deg, rgba(12, 21, 32, 0.78) 0%, rgba(12, 21, 32, 0.58) 42%, rgba(12, 21, 32, 0.12) 74%, transparent 100%)',
    objectPosition: 'center center',
  },
  championship: {
    src: '/media/p2/home-championship-scene-1920.webp',
    srcSet:
      '/media/p2/home-championship-scene-1920.webp 1920w, /media/p2/home-championship-scene-3840.webp 3840w',
    fallbackImageSrc: '/media/hero-championship.webp',
    midSrc: '/media/p2/home-championship-mid-1920.webp',
    midSrcSet:
      '/media/p2/home-championship-mid-1920.webp 1920w, /media/p2/home-championship-mid-3840.webp 3840w',
    midYShift: '-1%',
    midScale: 1.04,
    scrim:
      'linear-gradient(180deg, rgba(10, 11, 10, 0.76) 0%, rgba(10, 11, 10, 0.28) 24%, rgba(10, 11, 10, 0.46) 76%, rgba(10, 11, 10, 0.66) 100%), linear-gradient(95deg, rgba(12, 13, 12, 0.76) 0%, rgba(12, 13, 12, 0.54) 42%, rgba(12, 13, 12, 0.12) 74%, transparent 100%)',
    objectPosition: 'center center',
  },
};

export const HeroSeasonArtwork: React.FC<{
  edition: HomepageSeasonEditionId;
  formId: string;
}> = ({ edition }) => {
  const media = HERO_PHOTO_MEDIA[edition] || HERO_PHOTO_MEDIA.track;

  return (
    <div
      data-testid="hero-track-svg"
      data-edition={edition}
      data-fallback-src={media.fallbackImageSrc || undefined}
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 overflow-hidden"
    >
      <img
        src={media.src}
        srcSet={media.srcSet}
        sizes="100vw"
        alt=""
        fetchPriority="high"
        style={{
          objectPosition: media.objectPosition,
          transform: 'translate3d(calc(var(--px-x, 0px) * -0.45), calc(var(--px-y, 0px) * -0.45), 0) scale(1.04)',
        }}
        className="w-full h-full object-cover opacity-95 transition-opacity duration-300"
      />
      <div
        className="absolute inset-0 z-[2]"
        style={{ background: media.scrim }}
      />
      {media.midSrc && (
        <img
          src={media.midSrc}
          srcSet={media.midSrcSet}
          sizes="(min-width: 768px) 100vw, 1px"
          alt=""
          fetchPriority="high"
          style={{
            transform: `translate3d(calc(var(--px-x, 0px) * 0.9), calc(${media.midYShift} + var(--px-y, 0px) * 0.9), 0) scale(${media.midScale})`,
          }}
          className="hidden md:block absolute inset-0 w-full h-full object-cover object-bottom z-[4] drop-shadow-[0_18px_24px_rgba(10,8,6,0.55)]"
        />
      )}
    </div>
  );
};
