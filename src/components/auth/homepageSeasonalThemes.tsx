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
  chapterCue: string;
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
    chapterCue: 'Offline finish-line timing, park courses & soreness alerts.',
    heroSubhead:
      'Built for muddy 5K courses, park loops, and varsity pack running. Time every runner offline with no cell signal, adjust workouts for each group, and catch soreness early before championship season.',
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
        tag: 'RACE TIMING',
        title: 'Offline Finish-Line Timing',
        desc: 'Tap once as every runner crosses the line even with zero cell service, then match names in order.',
      },
      {
        tag: 'TEAM GROUPS',
        title: 'Park Loops & Pace Groups',
        desc: 'Schedule trail runs and scale Varsity, JV, and Frosh targets with no GPS watch required.',
      },
      {
        tag: 'WORKLOAD ALERTS',
        title: 'Early Soreness & Load Checks',
        desc: 'Spot sudden jumps in weekly mileage before shin splints or fatigue derail the season.',
      },
    ],
  },
  {
    id: 'indoor',
    label: 'Winter Indoor',
    shortLabel: 'Indoor',
    seasonWindow: 'Dec - Feb',
    seasonTag: 'INDOOR 200M TRACK',
    chapterCue: 'Indoor time conversions, relay lineups & weather swaps.',
    heroSubhead:
      'Built for 200m indoor tracks, fast 60m heats, and winter relays. Convert indoor times automatically, build relay lineups in seconds, and swap frozen track workouts indoors when weather hits.',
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
        tag: 'TIME CONVERSIONS',
        title: 'Indoor & Outdoor Time Equivalents',
        desc: 'Convert flat indoor 200m marks to banked indoor, outdoor 400m, and altitude equivalents.',
      },
      {
        tag: 'RELAYS',
        title: 'Relay Lineups & Live Splits',
        desc: 'Build distance medley and 4x800m squads from recent times with easy lap-by-lap timing.',
      },
      {
        tag: 'WEATHER SWAPS',
        title: 'Indoor Alternatives for Bad Weather',
        desc: 'Swap frozen outdoor workouts for indoor bike or cross-training days while protecting recovery.',
      },
    ],
  },
  {
    id: 'track',
    label: 'Track & Field',
    shortLabel: 'Track',
    seasonWindow: 'Mar - May',
    seasonTag: '400M MONDO CLAY',
    chapterCue: 'Live stopwatch, field scorecards & easy meet entries.',
    heroSubhead:
      'Every hundredth of a second, every personal best, and every athlete on your roster deserves better than soggy clipboards and scattered group chats. Time practices offline, score field events live, and run meet day from one home.',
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
        title: 'Live Stopwatch & Field Event Sheets',
        desc: 'Time running intervals alongside live jumps, vault (O/XO/X), and throws flights on any phone.',
      },
      {
        tag: 'PACE GROUPS',
        title: 'Shared Workouts & Auto-Scaled Paces',
        desc: 'Write one workout and automatically set target splits for every event group on your team.',
      },
      {
        tag: 'MEET ENTRIES',
        title: 'Easy Entries & Official Results Sync',
        desc: 'Export clean meet entry sheets with injury checks and import official results afterward.',
      },
    ],
  },
  {
    id: 'championship',
    label: 'Playoffs',
    shortLabel: 'Playoffs',
    seasonWindow: 'May - Jun',
    seasonTag: 'CHAMPIONSHIP FINALS',
    chapterCue: 'Official results, event limit checks & championship taper.',
    heroSubhead:
      'Built for league finals, state qualifying meets, and evening races. Compare athletes against qualifying standards, import official photo-finish results, and spot tight back-to-back event schedules before check-in.',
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
        tag: 'QUALIFYING',
        title: 'State, Nationals & College Standards',
        desc: 'See how every athlete stacks up against State, Nationals, and college qualifying marks.',
      },
      {
        tag: 'OFFICIAL RESULTS',
        title: 'Photo-Finish Results & Live Scoreboard',
        desc: 'Match official timing files with practice splits and share a simple results page with families.',
      },
      {
        tag: 'RACE-DAY PREP',
        title: 'Schedule Conflict Checks & Taper',
        desc: 'Spot tight back-to-back races early and ease training volume smoothly before finals.',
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
    scrim: string;
    objectPosition: string;
  }
> = {
  track: {
    src: '/media/p2/home-track-scene-1920.webp',
    srcSet: '/media/p2/home-track-scene-1920.webp 1920w, /media/p2/home-track-scene-3840.webp 3840w',
    fallbackImageSrc: '/media/hero-track.webp',
    scrim:
      'linear-gradient(180deg, rgba(12, 16, 22, 0.72) 0%, rgba(12, 16, 22, 0.25) 30%, rgba(12, 16, 22, 0.45) 100%), linear-gradient(95deg, rgba(12, 16, 22, 0.78) 0%, rgba(12, 16, 22, 0.48) 46%, rgba(12, 16, 22, 0.16) 100%)',
    objectPosition: 'center 56%',
  },
  xc: {
    src: '/media/p2/home-xc-scene-1920.webp',
    srcSet: '/media/p2/home-xc-scene-1920.webp 1920w, /media/p2/home-xc-scene-3840.webp 3840w',
    fallbackImageSrc: '/media/hero-xc.webp',
    scrim:
      'linear-gradient(180deg, rgba(10, 22, 15, 0.70) 0%, rgba(10, 22, 15, 0.20) 30%, rgba(10, 22, 15, 0.42) 100%), linear-gradient(95deg, rgba(10, 24, 16, 0.76) 0%, rgba(10, 24, 16, 0.45) 46%, rgba(10, 24, 16, 0.16) 100%)',
    objectPosition: 'center center',
  },
  indoor: {
    src: '/media/p2/home-indoor-scene-1920.webp',
    srcSet: '/media/p2/home-indoor-scene-1920.webp 1920w, /media/p2/home-indoor-scene-3840.webp 3840w',
    fallbackImageSrc: '/media/hero-indoor.webp',
    scrim:
      'linear-gradient(180deg, rgba(10, 16, 24, 0.70) 0%, rgba(10, 16, 24, 0.22) 30%, rgba(10, 16, 24, 0.42) 100%), linear-gradient(95deg, rgba(12, 21, 32, 0.78) 0%, rgba(12, 21, 32, 0.48) 46%, rgba(12, 21, 32, 0.16) 100%)',
    objectPosition: 'center center',
  },
  championship: {
    src: '/media/p2/home-championship-scene-1920.webp',
    srcSet:
      '/media/p2/home-championship-scene-1920.webp 1920w, /media/p2/home-championship-scene-3840.webp 3840w',
    fallbackImageSrc: '/media/hero-championship.webp',
    scrim:
      'linear-gradient(180deg, rgba(10, 11, 10, 0.68) 0%, rgba(10, 11, 10, 0.20) 30%, rgba(10, 11, 10, 0.40) 100%), linear-gradient(95deg, rgba(12, 13, 12, 0.76) 0%, rgba(12, 13, 12, 0.44) 46%, rgba(12, 13, 12, 0.12) 100%)',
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
        }}
        className="w-full h-full object-cover opacity-95 transition-opacity duration-300"
      />
      <div
        className="absolute inset-0 z-[2]"
        style={{ background: media.scrim }}
      />
    </div>
  );
};
