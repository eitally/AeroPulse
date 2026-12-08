import { useCallback, useEffect, useState } from 'react';

export type MeetReadyDesignThemeId =
  | 'sunlit'
  | 'nordic'
  | 'botanical'
  | 'sunrise'
  | 'studio';

export interface DesignThemeSpec {
  id: MeetReadyDesignThemeId;
  name: string;
  tagline: string;
  canvasLight: string;
  surfaceLight: string;
  accentLight: string;
  canvasDark: string;
  surfaceDark: string;
  accentDark: string;
  previewSwatches: [string, string, string];
}

export const DESIGN_THEME_STORAGE_KEY = 'meetready_design_theme_v1';
export const DESIGN_THEME_CHANGE_EVENT = 'meetready:design-theme-change';

export const DESIGN_THEME_LIST: ReadonlyArray<DesignThemeSpec> = [
  {
    id: 'sunlit',
    name: 'Sunlit Editorial',
    tagline: 'Warm alabaster canvas, airy white surfaces & clay warmth',
    canvasLight: '#F9F7F3',
    surfaceLight: '#FFFFFF',
    accentLight: '#B83A24',
    canvasDark: '#101211',
    surfaceDark: '#181B19',
    accentDark: '#E05A40',
    previewSwatches: ['#F9F7F3', '#FFFFFF', '#B83A24'],
  },
  {
    id: 'nordic',
    name: 'Nordic Air',
    tagline: 'Crisp glacier canvas, serene mist depth & cobalt accents',
    canvasLight: '#F2F6FA',
    surfaceLight: '#FFFFFF',
    accentLight: '#2563EB',
    canvasDark: '#0C1118',
    surfaceDark: '#141B26',
    accentDark: '#60A5FA',
    previewSwatches: ['#F2F6FA', '#FFFFFF', '#2563EB'],
  },
  {
    id: 'botanical',
    name: 'Pacific Pine',
    tagline: 'Soft sage daylight, linen surfaces & deep trail pine',
    canvasLight: '#F3F7F4',
    surfaceLight: '#FFFFFF',
    accentLight: '#1E4D36',
    canvasDark: '#0D1310',
    surfaceDark: '#151E19',
    accentDark: '#34D399',
    previewSwatches: ['#F3F7F4', '#FFFFFF', '#1E4D36'],
  },
  {
    id: 'sunrise',
    name: 'Golden Hour',
    tagline: 'Luminous morning sand, sunlit surfaces & terracotta glow',
    canvasLight: '#FCF6EE',
    surfaceLight: '#FFFFFF',
    accentLight: '#C2410C',
    canvasDark: '#14100E',
    surfaceDark: '#1E1815',
    accentDark: '#FB923C',
    previewSwatches: ['#FCF6EE', '#FFFFFF', '#C2410C'],
  },
  {
    id: 'studio',
    name: 'Modern Studio',
    tagline: 'Ultra-clean cool neutral canvas, crisp ink & minimal calm',
    canvasLight: '#F4F4F6',
    surfaceLight: '#FFFFFF',
    accentLight: '#18181B',
    canvasDark: '#0B0C0E',
    surfaceDark: '#14161A',
    accentDark: '#E4E4E7',
    previewSwatches: ['#F4F4F6', '#FFFFFF', '#18181B'],
  },
];

export function isDesignThemeId(value: unknown): value is MeetReadyDesignThemeId {
  return (
    value === 'sunlit' ||
    value === 'nordic' ||
    value === 'botanical' ||
    value === 'sunrise' ||
    value === 'studio'
  );
}

export function readDesignThemePreference(): MeetReadyDesignThemeId {
  if (typeof window === 'undefined') return 'sunlit';
  try {
    const saved = window.localStorage?.getItem(DESIGN_THEME_STORAGE_KEY)?.trim().toLowerCase();
    if (isDesignThemeId(saved)) return saved;
  } catch {
    // ignore storage access errors
  }
  return 'sunlit';
}

export function applyDesignThemeToDocument(themeId: MeetReadyDesignThemeId): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.mrTheme = themeId;
}

export function persistDesignThemePreference(themeId: MeetReadyDesignThemeId): void {
  applyDesignThemeToDocument(themeId);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(DESIGN_THEME_STORAGE_KEY, themeId);
    window.dispatchEvent(new CustomEvent(DESIGN_THEME_CHANGE_EVENT, { detail: themeId }));
  } catch {
    // ignore storage access errors
  }
}

export function useDesignTheme(): {
  designTheme: MeetReadyDesignThemeId;
  setDesignTheme: (themeId: MeetReadyDesignThemeId) => void;
} {
  const [designTheme, setDesignThemeState] = useState<MeetReadyDesignThemeId>(() =>
    readDesignThemePreference()
  );

  useEffect(() => {
    applyDesignThemeToDocument(designTheme);
  }, [designTheme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onThemeEvent = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (isDesignThemeId(detail)) {
        setDesignThemeState(detail);
      }
    };
    window.addEventListener(DESIGN_THEME_CHANGE_EVENT, onThemeEvent);
    return () => window.removeEventListener(DESIGN_THEME_CHANGE_EVENT, onThemeEvent);
  }, []);

  const setDesignTheme = useCallback((next: MeetReadyDesignThemeId) => {
    setDesignThemeState(next);
    persistDesignThemePreference(next);
  }, []);

  return { designTheme, setDesignTheme };
}
