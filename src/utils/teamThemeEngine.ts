import {
  getSeasonalThemeTokens,
  resolveActiveSeasonEdition,
  type SeasonEditionId,
} from './seasonalThemeEngine';

export interface SchoolAccentPreset {
  id: string;
  label: string;
  lightHex: string;
  lightHoverHex: string;
  darkHex: string;
  darkHoverHex: string;
  textLightHex: string;
  textDarkHex: string;
}

export const SCHOOL_ACCENT_PRESETS: ReadonlyArray<SchoolAccentPreset> = [
  {
    id: 'mondo-clay',
    label: 'Mondo Clay',
    lightHex: '#B83A24',
    lightHoverHex: '#9E2E1A',
    darkHex: '#C23F28',
    darkHoverHex: '#A8321E',
    textLightHex: '#9E2E1A',
    textDarkHex: '#F07A65',
  },
  {
    id: 'varsity-navy',
    label: 'Varsity Navy',
    lightHex: '#1D4ED8',
    lightHoverHex: '#1E40AF',
    darkHex: '#2563EB',
    darkHoverHex: '#1D4ED8',
    textLightHex: '#1D4ED8',
    textDarkHex: '#60A5FA',
  },
  {
    id: 'oregon-pine',
    label: 'Oregon Pine',
    lightHex: '#1E563B',
    lightHoverHex: '#16402B',
    darkHex: '#1E6B47',
    darkHoverHex: '#175538',
    textLightHex: '#1E563B',
    textDarkHex: '#4ADE80',
  },
  {
    id: 'cinder-ink',
    label: 'Cinder Ink',
    lightHex: '#18181B',
    lightHoverHex: '#27272A',
    darkHex: '#EAB308',
    darkHoverHex: '#CA8A04',
    textLightHex: '#18181B',
    textDarkHex: '#EAB308',
  },
  {
    id: 'royal-violet',
    label: 'Royal Violet',
    lightHex: '#6D28D9',
    lightHoverHex: '#5B21B6',
    darkHex: '#7C3AED',
    darkHoverHex: '#6D28D9',
    textLightHex: '#6D28D9',
    textDarkHex: '#C4B5FD',
  },
];

export interface ComputedSchoolThemeTokens {
  /** Solid button / badge fill in Light Mode (guaranteed >= 4.6:1 vs accentLightInk) */
  accentLight: string;
  accentLightHover: string;
  accentLightInk: string;
  accentLightTint: string;
  /** Brand text / icon ink on Light Mode surfaces including Warm Stone #EDE9DF (>= 4.6:1) */
  accentTextLight: string;
  /** Solid button / badge fill in Dark Mode (guaranteed >= 4.6:1 vs accentDarkInk) */
  accentDark: string;
  accentDarkHover: string;
  accentDarkInk: string;
  accentDarkTint: string;
  /** Brand text / icon ink on Dark Mode surfaces including Matte Carbon #1A1D1B (>= 4.6:1) */
  accentTextDark: string;
  /** Always-dark instrument stroke/dot accent (>= 5.0:1 on #141514 even in Light Mode) */
  accentDarkInstrument: string;
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`.toUpperCase();
}

function relativeLuminance(r: number, g: number, b: number): number {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatioHex(hexA: string, hexB: string): number {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  if (!a || !b) return 1;
  const l1 = relativeLuminance(a[0], a[1], a[2]);
  const l2 = relativeLuminance(b[0], b[1], b[2]);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function mixRgb(
  rgb: [number, number, number],
  target: [number, number, number],
  factor: number
): [number, number, number] {
  return [
    rgb[0] + (target[0] - rgb[0]) * factor,
    rgb[1] + (target[1] - rgb[1]) * factor,
    rgb[2] + (target[2] - rgb[2]) * factor,
  ];
}

function darkenUntilContrast(hex: string, bgHex: string, minRatio: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#9E2E1A';
  if (contrastRatioHex(hex, bgHex) >= minRatio) return hex.toUpperCase();
  for (let step = 1; step <= 40; step++) {
    const mixed = mixRgb(rgb, [12, 14, 13], step / 40);
    const candidate = rgbToHex(mixed[0], mixed[1], mixed[2]);
    if (contrastRatioHex(candidate, bgHex) >= minRatio) {
      return candidate;
    }
  }
  return '#18181B';
}

function lightenUntilContrast(hex: string, bgHex: string, minRatio: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return '#F07A65';
  if (contrastRatioHex(hex, bgHex) >= minRatio) return hex.toUpperCase();
  for (let step = 1; step <= 40; step++) {
    const mixed = mixRgb(rgb, [248, 246, 240], step / 40);
    const candidate = rgbToHex(mixed[0], mixed[1], mixed[2]);
    if (contrastRatioHex(candidate, bgHex) >= minRatio) {
      return candidate;
    }
  }
  return '#F6F3EC';
}

/**
 * Derives a complete, mathematically verified WCAG 2.1 AA single-accent editorial theme
 * from a school's primary hex color (defaulting to Mondo Clay #B83A24).
 *
 * Splits button/badge fill tokens (`--ap-school-accent` / `--ap-school-accent-ink`) from
 * text-on-surface tokens (`--ap-school-accent-text-light` / `--ap-school-accent-text-dark`)
 * and always-dark instrument strokes (`--ap-school-accent-dark`) so every pairing exceeds
 * WCAG 2.1 AA (>= 4.6:1 for text/buttons, >= 5.0:1 for always-dark timing instruments).
 */
export function computeSchoolThemeTokens(rawHex?: string | null): ComputedSchoolThemeTokens {
  const preset = rawHex
    ? SCHOOL_ACCENT_PRESETS.find((p) => p.lightHex.toLowerCase() === rawHex.trim().toLowerCase())
    : SCHOOL_ACCENT_PRESETS[0];

  const baseHex =
    preset?.lightHex ||
    (rawHex && parseHexRgb(rawHex) ? rawHex.trim().toUpperCase() : '#B83A24');
  const rgb = parseHexRgb(baseHex) || [184, 58, 36];
  const lum = relativeLuminance(rgb[0], rgb[1], rgb[2]);

  // 1. Light Mode Fill + Ink (>= 4.6:1 for both rest and hover states)
  const accentLight = preset?.lightHex || darkenUntilContrast(baseHex, '#FFFFFF', 4.65);
  const lightRgb = parseHexRgb(accentLight) || rgb;
  const accentLightInk =
    contrastRatioHex(accentLight, '#FFFFFF') >= contrastRatioHex(accentLight, '#121413')
      ? '#FFFFFF'
      : '#121413';

  let accentLightHover =
    preset?.lightHoverHex || rgbToHex(...mixRgb(lightRgb, [0, 0, 0], 0.14));
  if (contrastRatioHex(accentLightHover, accentLightInk) < 4.6) {
    accentLightHover =
      accentLightInk === '#FFFFFF'
        ? darkenUntilContrast(accentLightHover, '#FFFFFF', 4.65)
        : lightenUntilContrast(accentLightHover, '#121413', 4.65);
  }
  const accentLightTint = `rgba(${lightRgb[0]}, ${lightRgb[1]}, ${lightRgb[2]}, 0.09)`;

  // 2. Light Mode Text-on-Surface (>= 4.6:1 on Warm Stone #EDE9DF, Stadium Chalk #F6F3EC, and #FFFFFF)
  const accentTextLight =
    preset?.textLightHex || darkenUntilContrast(baseHex, '#EDE9DF', 4.65);

  // 3. Dark Mode Fill + Ink (>= 4.6:1 for both rest and hover states)
  let accentDark: string;
  let accentDarkInk: string;
  if (preset) {
    accentDark = preset.darkHex;
    accentDarkInk =
      contrastRatioHex(accentDark, '#FFFFFF') >= contrastRatioHex(accentDark, '#121413')
        ? '#FFFFFF'
        : '#121413';
  } else {
    const crOnDarkInk = contrastRatioHex(baseHex, '#121413');
    if (lum > 0.36 && crOnDarkInk >= 4.65) {
      accentDark = baseHex;
      accentDarkInk = '#121413';
    } else {
      const lifted = lum < 0.04 ? rgbToHex(...mixRgb(rgb, [255, 255, 255], 0.25)) : baseHex;
      accentDark = darkenUntilContrast(lifted, '#FFFFFF', 4.65);
      accentDarkInk = '#FFFFFF';
    }
  }

  const darkRgb = parseHexRgb(accentDark) || [194, 63, 40];
  let accentDarkHover =
    preset?.darkHoverHex ||
    rgbToHex(...mixRgb(darkRgb, [0, 0, 0], accentDarkInk === '#FFFFFF' ? 0.14 : 0.12));
  if (contrastRatioHex(accentDarkHover, accentDarkInk) < 4.6) {
    accentDarkHover =
      accentDarkInk === '#FFFFFF'
        ? darkenUntilContrast(accentDarkHover, '#FFFFFF', 4.65)
        : lightenUntilContrast(accentDarkHover, '#121413', 4.65);
  }

  // 4. Dark Mode Text-on-Surface & Always-Dark Instrument Accent (>= 5.0:1 on #1A1D1B & #141514)
  const accentTextDark =
    preset?.textDarkHex || lightenUntilContrast(baseHex, '#1A1D1B', 5.2);
  const accentDarkInstrument = accentTextDark;
  const textDarkRgb = parseHexRgb(accentTextDark) || [240, 122, 101];
  const accentDarkTint = `rgba(${textDarkRgb[0]}, ${textDarkRgb[1]}, ${textDarkRgb[2]}, 0.16)`;

  return {
    accentLight,
    accentLightHover,
    accentLightInk,
    accentLightTint,
    accentTextLight,
    accentDark,
    accentDarkHover,
    accentDarkInk,
    accentDarkTint,
    accentTextDark,
    accentDarkInstrument,
  };
}

export interface ApplySchoolThemeOptions {
  seasonalFallback?: SeasonEditionId | null;
  useSeasonalFallbackWhenUnbranded?: boolean;
}

function writeThemeVariablesToDocument(tokens: ComputedSchoolThemeTokens): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const style = document.documentElement.style;
  style.setProperty('--ap-school-accent-light', tokens.accentLight);
  style.setProperty('--ap-school-accent-light-hover', tokens.accentLightHover);
  style.setProperty('--ap-school-accent-light-ink', tokens.accentLightInk);
  style.setProperty('--ap-school-accent-light-tint', tokens.accentLightTint);
  style.setProperty('--ap-school-accent-text-light', tokens.accentTextLight);
  style.setProperty('--ap-school-accent-dark-fill', tokens.accentDark);
  style.setProperty('--ap-school-accent-dark-hover', tokens.accentDarkHover);
  style.setProperty('--ap-school-accent-dark-ink', tokens.accentDarkInk);
  style.setProperty('--ap-school-accent-dark-tint', tokens.accentDarkTint);
  style.setProperty('--ap-school-accent-text-dark', tokens.accentTextDark);
  style.setProperty('--ap-school-accent-dark', tokens.accentDarkInstrument);
}

export function applyTeamSchoolTheme(
  primaryHex?: string | null,
  options?: ApplySchoolThemeOptions
): ComputedSchoolThemeTokens {
  const hasExplicitSchoolHex = Boolean(primaryHex && parseHexRgb(primaryHex));
  let tokens: ComputedSchoolThemeTokens;
  let themeSource: 'school' | 'seasonal' | 'canonical';
  let activeSeason: SeasonEditionId | null = null;

  if (hasExplicitSchoolHex) {
    tokens = computeSchoolThemeTokens(primaryHex);
    themeSource = 'school';
  } else if (options?.useSeasonalFallbackWhenUnbranded !== false) {
    activeSeason = options?.seasonalFallback ?? resolveActiveSeasonEdition();
    tokens = getSeasonalThemeTokens(activeSeason);
    themeSource = 'seasonal';
  } else {
    tokens = computeSchoolThemeTokens(null);
    themeSource = 'canonical';
  }

  writeThemeVariablesToDocument(tokens);
  if (typeof document !== 'undefined' && document.documentElement) {
    const dataset = document.documentElement.dataset;
    dataset.themeSource = themeSource;
    if (activeSeason) {
      dataset.seasonEdition = activeSeason;
    } else {
      delete dataset.seasonEdition;
    }
  }
  return tokens;
}
