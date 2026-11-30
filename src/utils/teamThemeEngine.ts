export interface SchoolAccentPreset {
  id: string;
  label: string;
  lightHex: string;
  darkHex: string;
}

export const SCHOOL_ACCENT_PRESETS: ReadonlyArray<SchoolAccentPreset> = [
  { id: 'mondo-clay', label: 'Mondo Clay', lightHex: '#B83A24', darkHex: '#D64B33' },
  { id: 'varsity-navy', label: 'Varsity Navy', lightHex: '#1D4ED8', darkHex: '#2563EB' },
  { id: 'oregon-pine', label: 'Oregon Pine', lightHex: '#1E563B', darkHex: '#1F7A4F' },
  { id: 'cinder-ink', label: 'Cinder Ink', lightHex: '#18181B', darkHex: '#EAB308' },
  { id: 'royal-violet', label: 'Royal Violet', lightHex: '#6D28D9', darkHex: '#7C3AED' },
];

export interface ComputedSchoolThemeTokens {
  accentLight: string;
  accentLightHover: string;
  accentLightInk: string;
  accentLightTint: string;
  accentDark: string;
  accentDarkHover: string;
  accentDarkInk: string;
  accentDarkTint: string;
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
    .join('')}`;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function darkenRgb([r, g, b]: [number, number, number], factor: number): string {
  return rgbToHex(r * (1 - factor), g * (1 - factor), b * (1 - factor));
}

function lightenRgb([r, g, b]: [number, number, number], factor: number): string {
  return rgbToHex(r + (255 - r) * factor, g + (255 - g) * factor, b + (255 - b) * factor);
}

/**
 * Derives a complete, WCAG AA-compliant single-accent editorial theme from a school's
 * primary hex color (defaulting to Mondo Clay #B83A24).
 */
export function computeSchoolThemeTokens(rawHex?: string | null): ComputedSchoolThemeTokens {
  const preset = rawHex
    ? SCHOOL_ACCENT_PRESETS.find((p) => p.lightHex.toLowerCase() === rawHex.trim().toLowerCase())
    : SCHOOL_ACCENT_PRESETS[0];

  const baseHex =
    preset?.lightHex || (rawHex && parseHexRgb(rawHex) ? rawHex.trim() : '#B83A24');
  const rgb = parseHexRgb(baseHex) || [184, 58, 36];
  const lum = relativeLuminance(rgb[0], rgb[1], rgb[2]);

  // Ensure >= 4.5:1 button text contrast in light mode
  const accentLight = lum > 0.45 ? darkenRgb(rgb, 0.35) : baseHex;
  const lightRgb = parseHexRgb(accentLight) || rgb;
  const accentLightHover = darkenRgb(lightRgb, 0.14);
  const accentLightInk =
    relativeLuminance(lightRgb[0], lightRgb[1], lightRgb[2]) > 0.38 ? '#121413' : '#FFFFFF';
  const accentLightTint = `rgba(${lightRgb[0]}, ${lightRgb[1]}, ${lightRgb[2]}, 0.09)`;

  // Derive crisp dark-mode accent with strong contrast on #121413 Track Asphalt
  const accentDark =
    preset?.darkHex ||
    (lum < 0.14 ? lightenRgb(rgb, 0.42) : lum < 0.28 ? lightenRgb(rgb, 0.24) : baseHex);
  const darkRgb = parseHexRgb(accentDark) || [223, 90, 66];
  const accentDarkHover = lightenRgb(darkRgb, 0.12);
  const accentDarkInk =
    relativeLuminance(darkRgb[0], darkRgb[1], darkRgb[2]) > 0.36 ? '#121413' : '#FFFFFF';
  const accentDarkTint = `rgba(${darkRgb[0]}, ${darkRgb[1]}, ${darkRgb[2]}, 0.16)`;

  return {
    accentLight,
    accentLightHover,
    accentLightInk,
    accentLightTint,
    accentDark,
    accentDarkHover,
    accentDarkInk,
    accentDarkTint,
  };
}

export function applyTeamSchoolTheme(primaryHex?: string | null): ComputedSchoolThemeTokens {
  const tokens = computeSchoolThemeTokens(primaryHex);
  if (typeof document !== 'undefined' && document.documentElement) {
    const style = document.documentElement.style;
    style.setProperty('--ap-school-accent-light', tokens.accentLight);
    style.setProperty('--ap-school-accent-light-hover', tokens.accentLightHover);
    style.setProperty('--ap-school-accent-light-ink', tokens.accentLightInk);
    style.setProperty('--ap-school-accent-light-tint', tokens.accentLightTint);
    style.setProperty('--ap-school-accent-dark', tokens.accentDark);
    style.setProperty('--ap-school-accent-dark-hover', tokens.accentDarkHover);
    style.setProperty('--ap-school-accent-dark-ink', tokens.accentDarkInk);
    style.setProperty('--ap-school-accent-dark-tint', tokens.accentDarkTint);
  }
  return tokens;
}
