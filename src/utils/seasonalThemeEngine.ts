import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ComputedSchoolThemeTokens } from './teamThemeEngine';

export type SeasonEditionId = 'xc' | 'indoor' | 'track' | 'championship';
export type SeasonalColorSchemePreference = 'auto' | SeasonEditionId;

export interface SeasonalPaletteSpec {
  id: SeasonEditionId;
  label: string;
  shortLabel: string;
  seasonWindow: string;
  swatchHex: string;
  swatchDarkHex: string;
  tokens: ComputedSchoolThemeTokens;
}

export const SEASONAL_THEME_STORAGE_KEY = 'thresh_seasonal_color_scheme';
export const LEGACY_HOMEPAGE_EDITION_SESSION_KEY = 'thresh_homepage_edition';
export const SEASONAL_THEME_CHANGE_EVENT = 'thresh:seasonal-theme-change';

export const SEASONAL_PALETTES: Readonly<Record<SeasonEditionId, SeasonalPaletteSpec>> = {
  xc: {
    id: 'xc',
    label: 'Cross Country',
    shortLabel: 'XC',
    seasonWindow: 'Aug – Nov',
    swatchHex: '#1E4D36',
    swatchDarkHex: '#4ADE80',
    tokens: {
      accentLight: '#1E4D36',
      accentLightHover: '#163A28',
      accentLightInk: '#FFFFFF',
      accentLightTint: 'rgba(30, 77, 54, 0.10)',
      accentTextLight: '#1E4D36',
      accentDark: '#245D41',
      accentDarkHover: '#1B4731',
      accentDarkInk: '#FFFFFF',
      accentDarkTint: 'rgba(134, 239, 172, 0.14)',
      accentTextDark: '#86EFAC',
      accentDarkInstrument: '#86EFAC',
    },
  },
  indoor: {
    id: 'indoor',
    label: 'Winter Indoor',
    shortLabel: 'Indoor',
    seasonWindow: 'Dec – Feb',
    swatchHex: '#1D3557',
    swatchDarkHex: '#38BDF8',
    tokens: {
      accentLight: '#1D3557',
      accentLightHover: '#152740',
      accentLightInk: '#FFFFFF',
      accentLightTint: 'rgba(29, 53, 87, 0.10)',
      accentTextLight: '#1D3557',
      accentDark: '#255585',
      accentDarkHover: '#1D446B',
      accentDarkInk: '#FFFFFF',
      accentDarkTint: 'rgba(125, 211, 252, 0.15)',
      accentTextDark: '#7DD3FC',
      accentDarkInstrument: '#38BDF8',
    },
  },
  track: {
    id: 'track',
    label: 'Track & Field',
    shortLabel: 'Track',
    seasonWindow: 'Mar – May',
    swatchHex: '#B83A24',
    swatchDarkHex: '#F07A65',
    tokens: {
      accentLight: '#B83A24',
      accentLightHover: '#9E2E1A',
      accentLightInk: '#FFFFFF',
      accentLightTint: 'rgba(184, 58, 36, 0.09)',
      accentTextLight: '#9E2E1A',
      accentDark: '#C23F28',
      accentDarkHover: '#A8321E',
      accentDarkInk: '#FFFFFF',
      accentDarkTint: 'rgba(240, 122, 101, 0.16)',
      accentTextDark: '#F07A65',
      accentDarkInstrument: '#F07A65',
    },
  },
  championship: {
    id: 'championship',
    label: 'Playoffs',
    shortLabel: 'Playoffs',
    seasonWindow: 'May – Jun',
    swatchHex: '#D4AF37',
    swatchDarkHex: '#D8FF2A',
    tokens: {
      accentLight: '#121413',
      accentLightHover: '#272A28',
      accentLightInk: '#D8FF2A',
      accentLightTint: 'rgba(184, 134, 11, 0.12)',
      accentTextLight: '#121413',
      accentDark: '#D8FF2A',
      accentDarkHover: '#C4EB1F',
      accentDarkInk: '#121413',
      accentDarkTint: 'rgba(216, 255, 42, 0.14)',
      accentTextDark: '#F5D061',
      accentDarkInstrument: '#D8FF2A',
    },
  },
};

export const SEASONAL_PALETTE_LIST: ReadonlyArray<SeasonalPaletteSpec> = [
  SEASONAL_PALETTES.xc,
  SEASONAL_PALETTES.indoor,
  SEASONAL_PALETTES.track,
  SEASONAL_PALETTES.championship,
];

export function isSeasonEditionId(value: unknown): value is SeasonEditionId {
  return value === 'xc' || value === 'indoor' || value === 'track' || value === 'championship';
}

export function isSeasonalColorSchemePreference(
  value: unknown
): value is SeasonalColorSchemePreference {
  return value === 'auto' || isSeasonEditionId(value);
}

/**
 * Resolves the canonical US scholastic & collegiate athletic season from a calendar date:
 * - Aug 1 - Nov 30: Fall Cross Country (`xc`)
 * - Dec 1 - Feb 29: Winter Indoor 200m (`indoor`)
 * - Mar 1 - May 14 (and Jul summer meets): Spring Track (`track`)
 * - May 15 - Jun 30: Championship / State Finals (`championship`)
 */
export function resolveAutoSeasonEdition(now: Date = new Date()): SeasonEditionId {
  const month = now.getMonth(); // 0 = Jan ... 11 = Dec
  const day = now.getDate();
  if (month >= 7 && month <= 10) return 'xc';
  if (month === 11 || month <= 1) return 'indoor';
  if ((month === 4 && day >= 15) || month === 5) return 'championship';
  return 'track';
}

export function readSeasonalColorSchemePreference(): SeasonalColorSchemePreference {
  if (typeof window === 'undefined') return 'track';
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get('edition')?.trim().toLowerCase();
    if (isSeasonalColorSchemePreference(param)) {
      return param;
    }
    const persisted = window.localStorage?.getItem(SEASONAL_THEME_STORAGE_KEY)?.trim().toLowerCase();
    if (isSeasonalColorSchemePreference(persisted)) {
      return persisted;
    }
    const legacySession = window.sessionStorage
      ?.getItem(LEGACY_HOMEPAGE_EDITION_SESSION_KEY)
      ?.trim()
      .toLowerCase();
    if (isSeasonEditionId(legacySession)) {
      return legacySession;
    }
  } catch {
    // ignore storage access errors
  }
  return 'track';
}

export function resolveActiveSeasonEdition(
  preference: SeasonalColorSchemePreference = readSeasonalColorSchemePreference(),
  now: Date = new Date()
): SeasonEditionId {
  return preference === 'auto' ? resolveAutoSeasonEdition(now) : preference;
}

export function saveSeasonalColorSchemePreference(pref: SeasonalColorSchemePreference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(SEASONAL_THEME_STORAGE_KEY, pref);
    if (pref === 'auto') {
      window.sessionStorage?.removeItem(LEGACY_HOMEPAGE_EDITION_SESSION_KEY);
    } else {
      window.sessionStorage?.setItem(LEGACY_HOMEPAGE_EDITION_SESSION_KEY, pref);
    }
  } catch {
    // ignore storage access errors
  }
  try {
    window.dispatchEvent(
      new CustomEvent(SEASONAL_THEME_CHANGE_EVENT, { detail: { preference: pref } })
    );
  } catch {
    // ignore CustomEvent errors in non-DOM test environments
  }
}

export function getSeasonalThemeTokens(edition: SeasonEditionId): ComputedSchoolThemeTokens {
  return (SEASONAL_PALETTES[edition] || SEASONAL_PALETTES.track).tokens;
}

export function useSeasonalTheme() {
  const [seasonalPreference, setSeasonalPreferenceState] =
    useState<SeasonalColorSchemePreference>(readSeasonalColorSchemePreference);

  const autoSeasonEdition = useMemo(() => resolveAutoSeasonEdition(), []);
  const activeSeasonEdition = useMemo(
    () => resolveActiveSeasonEdition(seasonalPreference),
    [seasonalPreference]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromStorageOrEvent = (event?: Event) => {
      if (event instanceof CustomEvent && isSeasonalColorSchemePreference(event.detail?.preference)) {
        setSeasonalPreferenceState(event.detail.preference);
        return;
      }
      setSeasonalPreferenceState(readSeasonalColorSchemePreference());
    };
    window.addEventListener(SEASONAL_THEME_CHANGE_EVENT, syncFromStorageOrEvent);
    window.addEventListener('storage', syncFromStorageOrEvent);
    return () => {
      window.removeEventListener(SEASONAL_THEME_CHANGE_EVENT, syncFromStorageOrEvent);
      window.removeEventListener('storage', syncFromStorageOrEvent);
    };
  }, []);

  const setSeasonalPreference = useCallback((next: SeasonalColorSchemePreference) => {
    setSeasonalPreferenceState(next);
    saveSeasonalColorSchemePreference(next);
  }, []);

  return {
    seasonalPreference,
    autoSeasonEdition,
    activeSeasonEdition,
    setSeasonalPreference,
  };
}
