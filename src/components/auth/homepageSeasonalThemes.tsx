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
  proofMetricPrimary: { value: string; label: string };
  proofMetricSecondary: { value: string; label: string };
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
    chapterCue: 'Park courses, muddy finishes & pack splits.',
    heroSubhead:
      'Muddy 5K courses, zero cell bars, and 40 finishers in 30 seconds. Time the chute offline, run tighter packs, and spot tired legs before league finals.',
    proofMetricPrimary: { value: '16:12.4', label: 'CHUTE CLOCK' },
    proofMetricSecondary: { value: '42', label: 'TIMED OFFLINE' },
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
        title: 'Chute Timing With Zero Signal',
        desc: 'Tap finishers as fast as they cross the mud, then match bib order once the dust settles.',
      },
      {
        tag: 'TEAM GROUPS',
        title: 'Packs Built for Every Speed',
        desc: 'Set Varsity, JV, and Frosh targets for any park loop. No GPS watch required.',
      },
      {
        tag: 'WORKLOAD',
        title: 'Catch Shin Splints Early',
        desc: 'Spot sudden mileage spikes and sore calves weeks before championship season.',
      },
    ],
  },
  {
    id: 'indoor',
    label: 'Winter Indoor',
    shortLabel: 'Indoor',
    seasonWindow: 'Dec - Feb',
    seasonTag: 'INDOOR 200M TRACK',
    chapterCue: '200m ovals, fast heats & snow-day swaps.',
    heroSubhead:
      'Tight 200m turns, loud fieldhouses, and snowed-out Mondays. Convert flat-track marks, pick relay legs fast, and pivot workouts indoors in one tap.',
    proofMetricPrimary: { value: '4:18.2', label: 'BANKED CONV.' },
    proofMetricSecondary: { value: '4x800', label: 'RELAY READY' },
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
        tag: 'CONVERSIONS',
        title: 'Flat, Banked & Outdoor Conversions',
        desc: 'Compare flat 200m marks against banked tracks, outdoor 400m times, and altitude.',
      },
      {
        tag: 'RELAYS',
        title: 'Instant DMR & 4x800 Lineups',
        desc: 'Build relays from recent splits and clock every handoff lap by lap.',
      },
      {
        tag: 'WEATHER',
        title: 'Snow-Day Workout Swaps',
        desc: 'Trade iced-over track sessions for indoor bike or treadmill efforts without losing fitness.',
      },
    ],
  },
  {
    id: 'track',
    label: 'Track & Field',
    shortLabel: 'Track',
    seasonWindow: 'Mar - May',
    seasonTag: '400M MONDO CLAY',
    chapterCue: 'Track splits, field flights & Saturday meets.',
    heroSubhead:
      'Ditch the soggy clipboard and 40-person group chats. Time heats offline, score jumps and throws live, and spot every new PR the second it happens.',
    proofMetricPrimary: { value: '01:08.42', label: 'OFFLINE CLOCK' },
    proofMetricSecondary: { value: '14', label: 'PRS DETECTED' },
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
        title: 'Jumps, Vault & Throws Live',
        desc: 'Score O/XO/X bar progressions and throwing rings from your phone alongside track splits.',
      },
      {
        tag: 'PACE GROUPS',
        title: "One Workout, Every Group's Splits",
        desc: 'Type a session once and send each athlete their exact 200m, 400m, and mile targets.',
      },
      {
        tag: 'AUTO PRS',
        title: 'PRs Detected the Second Results Drop',
        desc: 'Auto-spot personal bests, unlock milestone medals, and hand families live results in one tap.',
      },
    ],
  },
  {
    id: 'championship',
    label: 'Playoffs',
    shortLabel: 'Playoffs',
    seasonWindow: 'May - Jun',
    seasonTag: 'CHAMPIONSHIP FINALS',
    chapterCue: 'Qualifying marks, finals & peak taper.',
    heroSubhead:
      'League finals, evening lights, and state cutoffs. Track every qualifying standard, import photo-finish times, and catch tight double-event conflicts before check-in.',
    proofMetricPrimary: { value: '4:14.80', label: 'STATE CUT' },
    proofMetricSecondary: { value: '3', label: 'QUALIFIERS' },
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
        title: 'State & College Qualifying Cutoffs',
        desc: 'See who is already qualified and who is one good race away from State or Nationals.',
      },
      {
        tag: 'RESULTS',
        title: 'Official FAT Results in Seconds',
        desc: 'Pull FinishLynx marks straight into athlete PR histories and live family scoreboards.',
      },
      {
        tag: 'RACE PREP',
        title: 'Double-Event Checks & Smart Taper',
        desc: 'Catch tight back-to-back calls early and dial back mileage cleanly for peak race day.',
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
      'linear-gradient(180deg, rgba(12, 16, 22, 0.72) 0%, rgba(12, 16, 22, 0.25) 30%, rgba(12, 16, 22, 0.45) 100%), linear-gradient(95deg, rgba(12, 16, 22, 0.80) 0%, rgba(12, 16, 22, 0.50) 48%, rgba(12, 16, 22, 0.20) 100%)',
    objectPosition: 'center 68%',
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
