import {
  computeAccessibleTeamPalette,
  escapeTextForSafeAttr,
} from './teamPalette';
import { applyTeamSchoolTheme } from './teamThemeEngine';
import {
  FAV_M_SINGLE_INK_PATH,
} from './brandVectors';
import type { TeamBrandConfig } from '../types';

const LEGACY_STYLE_ELEMENT_ID = 'thresh-team-brand-vars';

export function getTeamMonogramInitials(shortName?: string, fullName?: string): string {
  const source = (shortName || fullName || 'TM').trim();
  const words = source.split(/[\s-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return source.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'TM';
}

export function buildTeamFaviconDataUri(
  tileFill: string,
  inkFill: string,
  borderStroke = '#080A09'
): string {
  const safeTile = escapeTextForSafeAttr(tileFill);
  const safeInk = escapeTextForSafeAttr(inkFill);
  const safeBorder = escapeTextForSafeAttr(borderStroke);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none"><rect x="0.75" y="0.75" width="30.5" height="30.5" rx="6.5" fill="${safeTile}" stroke="${safeBorder}" stroke-width="1.5"/><path d="${FAV_M_SINGLE_INK_PATH}" fill="${safeInk}" fill-rule="evenodd" clip-rule="evenodd"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Unified School / Club Document Branding Helper:
 * - Delegates all CSS accent custom properties exclusively to `applyTeamSchoolTheme`
 *   in `teamThemeEngine.ts` (zero colliding injected `<style>` overrides on `.ap-btn-primary`,
 *   `.ap-nav-volt-active`, `.ap-header-bar`, or `.ap-brand-hairline`).
 * - Dynamically re-themes the browser tab's 32x32 MeetReady Velocity Chevron M SVG favicon
 *   to the school's contrast-clamped primary color while strictly preserving physiological
 *   effort zones (`Z1–Z6`) and Readiness signals.
 */
export function applyTeamBrandToDocument(brand: TeamBrandConfig | null | undefined): void {
  if (typeof document === 'undefined') return;

  // Clean up any legacy injected override tag so only the unified CSS token engine applies
  const legacyStyle = document.getElementById(LEGACY_STYLE_ELEMENT_ID);
  if (legacyStyle) {
    legacyStyle.remove();
  }

  const faviconEl = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;

  if (!brand) {
    applyTeamSchoolTheme(null);
    if (faviconEl && faviconEl.getAttribute('href') !== '/icon.svg?v=7') {
      faviconEl.setAttribute('href', '/icon.svg?v=7');
    }
    return;
  }

  applyTeamSchoolTheme(brand.primaryHex);

  if (faviconEl) {
    const palette = computeAccessibleTeamPalette(brand.primaryHex, brand.secondaryHex);
    faviconEl.setAttribute(
      'href',
      buildTeamFaviconDataUri(
        palette.primaryOnLight,
        palette.textOnPrimaryLight,
        palette.secondaryOnLight
      )
    );
  }
}

export { escapeTextForSafeAttr };
