import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  SEASONAL_PALETTES,
  SEASONAL_PALETTE_LIST,
  getSeasonalThemeTokens,
  isSeasonEditionId,
  isSeasonalColorSchemePreference,
  resolveActiveSeasonEdition,
  resolveAutoSeasonEdition,
} from '../src/utils/seasonalThemeEngine.ts';
import {
  applyTeamSchoolTheme,
  computeSchoolThemeTokens,
} from '../src/utils/teamThemeEngine.ts';

const ROOT = path.resolve(__dirname, '..');

function hexContrastRatio(hex1: string, hex2: string): number {
  const lum = (hex: string): number => {
    const clean = hex.trim().replace(/^#/, '');
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const f = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const l1 = lum(hex1);
  const l2 = lum(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('Sitewide Seasonal Color Schemes (Options 1 + 2)', () => {
  it('guarantees WCAG 2.1 AA (>= 4.5:1) contrast across all 4 seasonal palettes on light, dark, stone, carbon, and instrument surfaces', () => {
    expect(SEASONAL_PALETTE_LIST).toHaveLength(4);
    for (const palette of SEASONAL_PALETTE_LIST) {
      const tokens = getSeasonalThemeTokens(palette.id);
      expect(tokens).toEqual(SEASONAL_PALETTES[palette.id].tokens);
      expect(
        hexContrastRatio(tokens.accentLight, tokens.accentLightInk),
        `${palette.id} light fill vs ink`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentLightHover, tokens.accentLightInk),
        `${palette.id} light hover vs ink`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentTextLight, '#EDE9DF'),
        `${palette.id} light text on Warm Stone #EDE9DF`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentTextLight, '#FFFFFF'),
        `${palette.id} light text on Matte White #FFFFFF`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentDark, tokens.accentDarkInk),
        `${palette.id} dark fill vs ink`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentDarkHover, tokens.accentDarkInk),
        `${palette.id} dark hover vs ink`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentTextDark, '#1A1D1B'),
        `${palette.id} dark text on Matte Carbon #1A1D1B`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        hexContrastRatio(tokens.accentDarkInstrument, '#141514'),
        `${palette.id} dark instrument on #141514`
      ).toBeGreaterThanOrEqual(5.0);
      expect(
        hexContrastRatio(palette.swatchDarkHex, '#1A1D1B'),
        `${palette.id} dark swatch dot on Matte Carbon #1A1D1B`
      ).toBeGreaterThanOrEqual(4.5);
    }
    // Championship light text must stay distinct from caution amber (#92400E)
    expect(SEASONAL_PALETTES.championship.tokens.accentTextLight).toBe('#121413');
  });

  it('resolves Auto season across calendar windows and respects explicit preference overrides', () => {
    expect(isSeasonEditionId('xc')).toBe(true);
    expect(isSeasonEditionId('auto')).toBe(false);
    expect(isSeasonalColorSchemePreference('auto')).toBe(true);
    expect(isSeasonalColorSchemePreference('championship')).toBe(true);
    expect(isSeasonalColorSchemePreference('unknown')).toBe(false);

    const aug = new Date(2026, 7, 15); // Aug 15 -> xc
    const nov = new Date(2026, 10, 20); // Nov 20 -> xc
    const dec = new Date(2026, 11, 3); // Dec 3 -> indoor
    const feb = new Date(2026, 1, 10); // Feb 10 -> indoor
    const apr = new Date(2026, 3, 15); // Apr 15 -> track
    const mayLate = new Date(2026, 4, 20); // May 20 -> championship
    const jun = new Date(2026, 5, 18); // Jun 18 -> championship

    expect(resolveAutoSeasonEdition(aug)).toBe('xc');
    expect(resolveAutoSeasonEdition(nov)).toBe('xc');
    expect(resolveAutoSeasonEdition(dec)).toBe('indoor');
    expect(resolveAutoSeasonEdition(feb)).toBe('indoor');
    expect(resolveAutoSeasonEdition(apr)).toBe('track');
    expect(resolveAutoSeasonEdition(mayLate)).toBe('championship');
    expect(resolveAutoSeasonEdition(jun)).toBe('championship');

    expect(resolveActiveSeasonEdition('auto', dec)).toBe('indoor');
    expect(resolveActiveSeasonEdition('xc', dec)).toBe('xc');
    expect(resolveActiveSeasonEdition('championship', dec)).toBe('championship');
    expect(resolveActiveSeasonEdition('track', dec)).toBe('track');
  });

  it('uses seasonal fallback when unbranded while keeping school colors authoritative and computeSchoolThemeTokens(null) canonical', () => {
    const canonicalNull = computeSchoolThemeTokens(null);
    expect(canonicalNull.accentLight).toBe('#B83A24');

    const unbrandedXc = applyTeamSchoolTheme(null, { seasonalFallback: 'xc' });
    expect(unbrandedXc.accentLight).toBe('#1E4D36');
    expect(unbrandedXc.accentTextDark).toBe('#86EFAC');

    const unbrandedIndoor = applyTeamSchoolTheme('', { seasonalFallback: 'indoor' });
    expect(unbrandedIndoor.accentLight).toBe('#1D3557');
    expect(unbrandedIndoor.accentTextDark).toBe('#7DD3FC');

    const unbrandedFinals = applyTeamSchoolTheme(undefined, { seasonalFallback: 'championship' });
    expect(unbrandedFinals.accentLight).toBe('#121413');
    expect(unbrandedFinals.accentLightInk).toBe('#D8FF2A');
    expect(unbrandedFinals.accentDark).toBe('#D8FF2A');
    expect(unbrandedFinals.accentDarkInk).toBe('#121413');

    // Branded team overrides seasonal fallback
    const branded = applyTeamSchoolTheme('#1D4ED8', { seasonalFallback: 'xc' });
    expect(branded.accentLight).toBe('#1D4ED8');
    expect(branded.accentTextDark).toBe('#60A5FA');

    // Explicit opt-out keeps canonical Mondo Clay
    const optOut = applyTeamSchoolTheme(null, {
      seasonalFallback: 'xc',
      useSeasonalFallbackWhenUnbranded: false,
    });
    expect(optOut.accentLight).toBe('#B83A24');
  });

  it('removes hardcoded Mondo Clay accent shadowing from .ap-surface-individual in src/index.css', () => {
    const cssSrc = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const individualBlockMatch = cssSrc.match(
      /\.ap-surface-individual\s*\{[\s\S]*?\.ap-card-inset/
    );
    expect(individualBlockMatch).not.toBeNull();
    const block = individualBlockMatch![0];
    expect(block).not.toContain('--ap-school-accent: #b83a24');
    expect(block).not.toContain('--ap-school-accent: #c9442b');
    expect(block).not.toContain('--ap-school-accent-dark: #d8ff2a');
    expect(block).toContain('border-top: 3px solid var(--ap-school-accent);');
  });

  it('wires seasonal CSS editions and early DOM hydration across static public, legal, AD, and docs pages', () => {
    const legalCss = fs.readFileSync(path.join(ROOT, 'public/legal/legal.css'), 'utf8');
    for (const edition of ['xc', 'indoor', 'championship']) {
      expect(legalCss).toContain(`html[data-season-edition='${edition}']`);
      expect(legalCss).toContain(`html.dark[data-season-edition='${edition}']`);
    }
    expect(legalCss).toContain('var(--header-accent)');
    expect(legalCss).toContain('var(--btn-primary-bg)');

    const htmlPages = [
      'public/for-athletic-directors.html',
      'public/legal/procurement.html',
      'public/legal/privacy.html',
      'public/legal/terms.html',
      'public/legal/subprocessors.html',
      'public/docs/index.html',
      'public/docs/coach.html',
    ];
    for (const relPath of htmlPages) {
      const html = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
      expect(html, `${relPath} reads thresh_seasonal_color_scheme`).toContain(
        'thresh_seasonal_color_scheme'
      );
      expect(html, `${relPath} sets dataset.seasonEdition`).toContain('dataset.seasonEdition');
    }

    for (const docPath of ['public/docs/index.html', 'public/docs/coach.html']) {
      const docHtml = fs.readFileSync(path.join(ROOT, docPath), 'utf8');
      for (const edition of ['xc', 'indoor', 'championship']) {
        expect(docHtml, `${docPath} light ${edition}`).toContain(
          `html[data-season-edition='${edition}']`
        );
        expect(docHtml, `${docPath} dark ${edition}`).toContain(
          `html.dark[data-season-edition='${edition}']`
        );
      }
    }
  });
});
