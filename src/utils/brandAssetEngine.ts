import { computeAccessibleTeamPalette, escapeTextForSafeAttr } from './teamPalette.ts';
import { getThreshThemePalette } from './themeTokens.ts';
import {
  buildBreakLaneMSymbolInnerSvg,
  buildMeetReadyWordmarkInnerSvg,
  buildS2SymbolInnerSvg,
  buildWAWordmarkInnerSvg,
} from './brandVectors.ts';
import {
  BANNER_HEADLINE_OUTLINE_PATH,
  BANNER_PILL_TEXT_OUTLINE_PATH,
  BANNER_QR_CAPTION_OUTLINE_PATH,
  BIB_FOOTER_DISCIPLINES_OUTLINE_PATH,
  BIB_FOOTER_URL_OUTLINE_PATH,
  BIB_HEADER_MEETREADY_OUTLINE_PATH,
  BIB_NUMERAL_ONE_OUTLINE_PATH,
  COMPACT_MARK_URL_OUTLINE_PATH,
  CREST_BOTTOM_SUBTITLE_OUTLINE_PATH,
  CREST_DOMAIN_LABEL_OUTLINE_PATH,
  CREST_TOP_MEETREADY_OUTLINE_PATH,
  DIECUT_DOMAIN_LABEL_OUTLINE_PATH,
  STOPWATCH_DISCIPLINES_OUTLINE_PATH,
  STOPWATCH_WORDMARK_OUTLINE_PATH,
  TEE_FOOTER_OUTLINE_PATH,
  TEE_HEADLINE_OUTLINE_PATH,
  TEE_SUBHEAD_OUTLINE_PATH,
  TRACK_OVAL_MEET_OUTLINE_PATH,
  TRACK_OVAL_READY_OUTLINE_PATH,
  XC_ARROW_BADGE_OUTLINE_PATH,
  XC_ARROW_TAGLINE_OUTLINE_PATH,
  XC_ARROW_WORDMARK_OUTLINE_PATH,
  XC_CREST_FOOTER_XC_OUTLINE_PATH,
  XC_CREST_MEET_OUTLINE_PATH,
  XC_CREST_READY_OUTLINE_PATH,
} from './brandPrintOutlines.ts';
import { generateQrCodeSvgMarkup, generateQrMatrix } from './qrCodeSvg.ts';

export type BrandAssetCategory = 'LOCKUPS' | 'STENCILS' | 'ICONS' | 'WORDMARK_AND_SOCIAL';

export type BrandSurfaceId =
  | 'auto'
  | 'obsidian'
  | 'chalk'
  | 'paper'
  | 'volt'
  | 'photo-sunlit'
  | 'photo-night'
  | 'bw-copier';

export type SurfaceLegalityStatus = 'RECOMMENDED' | 'CAUTION' | 'AVOID';

export interface BrandSurfaceLegality {
  status: SurfaceLegalityStatus;
  badgeLabel: string;
  rationale: string;
}

export interface BrandPngSizeSpec {
  key: '1x' | '2x' | '4x';
  label: string;
  width: number;
  height: number;
}

export interface BrandAssetDefinition {
  id: string;
  title: string;
  subtitle: string;
  category: BrandAssetCategory;
  width: number;
  height: number;
  viewBox: string;
  svgPath: string;
  staticPngPath?: string;
  isOneInkKnockout?: boolean;
  pngSizes: BrandPngSizeSpec[];
  recommendedFor: string;
  minPhysicalSpec: string;
  svgMarkup: string;
}

// =============================================================================
// Shared 1B-Pro Break-Lane M × Outlined MeetReady SVG Builders (Zero Gradients, Zero <text>)
// =============================================================================

export function buildMultiToneLockupSvg(opts: {
  pineColor: string;
  accentColor: string;
  inkColor: string;
  backgroundRect?: { fill: string; rx?: number };
}): string {
  const bg = opts.backgroundRect
    ? `<rect x="0" y="0" width="472" height="124"${opts.backgroundRect.rx ? ` rx="${opts.backgroundRect.rx}"` : ''} fill="${opts.backgroundRect.fill}"/>`
    : '';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 472 124" fill="none">`,
    bg,
    buildBreakLaneMSymbolInnerSvg(opts.pineColor, opts.accentColor, 'translate(6, 5) scale(0.94)'),
    buildMeetReadyWordmarkInnerSvg(opts.inkColor, opts.accentColor, 'translate(135, 54)'),
    `</svg>`,
  ].join('');
}

export function buildStackedLockupSvg(opts: {
  pineColor: string;
  accentColor: string;
  inkColor: string;
}): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" fill="none">`,
    buildBreakLaneMSymbolInnerSvg(opts.pineColor, opts.accentColor, 'translate(92, 16) scale(1.06)'),
    buildMeetReadyWordmarkInnerSvg(opts.inkColor, opts.accentColor, 'translate(28, 166) scale(0.815)'),
    `</svg>`,
  ].join('');
}

/**
 * Pure monochrome single-ink SVG lockup with zero painted casing strokes, zero `<mask>`,
 * zero `<text>`, and zero gradients — 100% safe for screen-printing, vinyl plotters & embroidery.
 */
export function buildOneInkKnockoutLockupSvg(inkColor: string): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 472 124" fill="none">`,
    buildBreakLaneMSymbolInnerSvg(inkColor, inkColor, 'translate(6, 5) scale(0.94)'),
    buildMeetReadyWordmarkInnerSvg(inkColor, inkColor, 'translate(135, 54)'),
    `</svg>`,
  ].join('');
}

export function buildGaugeIconSvg(opts: {
  tile?: { fill: string; stroke?: string; rx?: number };
  pineColor: string;
  accentColor: string;
}): string {
  const tileEl = opts.tile
    ? `<rect x="${opts.tile.stroke ? 2 : 0}" y="${opts.tile.stroke ? 2 : 0}" width="${opts.tile.stroke ? 124 : 128}" height="${opts.tile.stroke ? 124 : 128}"${opts.tile.rx ? ` rx="${opts.tile.rx}"` : ''} fill="${opts.tile.fill}"${opts.tile.stroke ? ` stroke="${opts.tile.stroke}" stroke-width="3.5"` : ''}/>`
    : '';
  // Full-bleed tiles keep the mark comfortably inside the 64% iOS/Android safe zone; standalone symbols maximize frame fill.
  const scaleTransform = opts.tile
    ? 'translate(64 64) scale(0.68) translate(-64 -64)'
    : 'translate(64 64) scale(0.96) translate(-64 -64)';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">`,
    tileEl,
    buildBreakLaneMSymbolInnerSvg(opts.pineColor, opts.accentColor, scaleTransform),
    `</svg>`,
  ].join('');
}

export function buildOneInkKnockoutGaugeSvg(inkColor: string): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">`,
    buildBreakLaneMSymbolInnerSvg(
      inkColor,
      inkColor,
      'translate(64 64) scale(0.96) translate(-64 -64)'
    ),
    `</svg>`,
  ].join('');
}

export function buildStandaloneWordmarkSvg(opts: {
  inkColor: string;
  accentColor?: string;
}): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 344 80" fill="none">`,
    buildMeetReadyWordmarkInnerSvg(opts.inkColor, opts.inkColor, 'translate(10, 8)'),
    `</svg>`,
  ].join('');
}

export function buildWatermarkTurnSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 220" fill="none">`,
    `<path d="M 260 190 H 120 A 70 70 0 0 1 120 50 H 260" stroke="#B83A24" stroke-width="6"/>`,
    `<path d="M 260 204 H 120 A 84 84 0 0 1 120 36 H 260" stroke="#121413" stroke-width="6"/>`,
    `<path d="M 260 218 H 120 A 98 98 0 0 1 120 22 H 260" stroke="#121413" stroke-width="6"/>`,
    `<path d="M 260 232 H 120 A 112 112 0 0 1 120 8 H 260" stroke="#121413" stroke-width="6"/>`,
    `</svg>`,
  ].join('');
}

export function buildDiecutStickerSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 472 124" fill="none">`,
    `<rect x="0" y="0" width="472" height="124" rx="24" fill="#121413"/>`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(6, 5) scale(0.94)'),
    buildMeetReadyWordmarkInnerSvg('#F6F3EC', '#D8FF2A', 'translate(135, 29) scale(0.88)'),
    `<path d="${DIECUT_DOMAIN_LABEL_OUTLINE_PATH}" fill="#D8FF2A" fill-rule="nonzero"/>`,
    `</svg>`,
  ].join('');
}

export function buildCircularCrestStickerSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360" fill="none">`,
    `<circle cx="180" cy="180" r="168" fill="#121413" stroke="#B83A24" stroke-width="8"/>`,
    `<circle cx="180" cy="180" r="154" stroke="#F6F3EC" stroke-opacity="0.22" stroke-width="2"/>`,
    `<circle cx="180" cy="180" r="94" stroke="#D8FF2A" stroke-width="2.5"/>`,
    `<circle cx="56" cy="180" r="4" fill="#B83A24"/>`,
    `<circle cx="304" cy="180" r="4" fill="#B83A24"/>`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(180 164) scale(0.84) translate(-64 -64)'),
    `<path d="${CREST_DOMAIN_LABEL_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `<path d="${CREST_TOP_MEETREADY_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `<path d="${CREST_BOTTOM_SUBTITLE_OUTLINE_PATH}" fill="#D8FF2A" fill-rule="nonzero"/>`,
    `</svg>`,
  ].join('');
}

export function buildContourMarkStickerSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" fill="none">`,
    `<rect x="12.5" y="12.5" width="275" height="275" rx="65" fill="#F6F3EC" stroke="#121413" stroke-width="1.85"/>`,
    `<rect x="17.5" y="17.5" width="265" height="265" rx="60" fill="#B83A24" stroke="#F6F3EC" stroke-width="1"/>`,
    `<rect x="24.17" y="24.17" width="251.67" height="251.67" rx="53.33" stroke="#F6F3EC" stroke-opacity="0.9" stroke-width="1.17" fill="none"/>`,
    `<rect x="30.83" y="30.83" width="238.33" height="238.33" rx="46.67" stroke="#F6F3EC" stroke-opacity="0.9" stroke-width="1.17" fill="none"/>`,
    `<rect x="37.5" y="37.5" width="225" height="225" rx="40" stroke="#F6F3EC" stroke-opacity="0.9" stroke-width="1.17" fill="none"/>`,
    `<rect x="44.17" y="44.17" width="211.67" height="211.67" rx="36.67" fill="#121413" stroke="#F6F3EC" stroke-width="1.33"/>`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(150 126.67) scale(1.35) translate(-64 -64)'),
    `<path d="${COMPACT_MARK_URL_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `</svg>`,
  ].join('');
}

export function buildMeetBibStickerSvg(): string {
  const bibQrUrl = 'https://meetready.app';
  const qrMatrix = generateQrMatrix(bibQrUrl);
  const qrTotal = qrMatrix.length + 8;
  const bibQrInner = generateQrCodeSvgMarkup(bibQrUrl, '#121413', 100).replace(
    /^<svg[^>]*>|<\/svg>$/g,
    ''
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 450 300" fill="none">`,
    `<defs><clipPath id="tyvekClip"><rect x="18" y="18" width="414" height="264" rx="12"/></clipPath></defs>`,
    `<rect x="12" y="12" width="426" height="276" rx="16" fill="#FFFFFF" stroke="#121413" stroke-width="2"/>`,
    `<rect x="18" y="18" width="414" height="264" rx="12" fill="#F8F6F1" stroke="#D8D4CA" stroke-width="1"/>`,
    `<g clip-path="url(#tyvekClip)">`,
    `<rect x="18" y="18" width="414" height="62" fill="#121413"/>`,
    `<rect x="18" y="80" width="414" height="6" fill="#B83A24"/>`,
    `<rect x="18" y="236" width="414" height="46" fill="#B83A24"/>`,
    `<line x1="18" y1="234" x2="432" y2="234" stroke="#121413" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="6 5"/>`,
    `</g>`,
    `<circle cx="42" cy="40" r="5" fill="#D8D4CA" stroke="#525856" stroke-width="1.2"/>`,
    `<circle cx="408" cy="40" r="5" fill="#D8D4CA" stroke="#525856" stroke-width="1.2"/>`,
    `<circle cx="42" cy="216" r="5" fill="#E3DFD6" stroke="#8A8E8C" stroke-width="1.2"/>`,
    `<circle cx="408" cy="216" r="5" fill="#E3DFD6" stroke="#8A8E8C" stroke-width="1.2"/>`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(138 49) scale(0.36) translate(-64 -64)'),
    `<path d="${BIB_HEADER_MEETREADY_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `<path d="${BIB_NUMERAL_ONE_OUTLINE_PATH}" fill="#121413" fill-rule="nonzero"/>`,
    `<line x1="258" y1="106" x2="258" y2="212" stroke="#121413" stroke-opacity="0.16" stroke-width="1.6"/>`,
    `<g transform="translate(284 106)">`,
    `<rect x="0" y="0" width="108" height="108" rx="8" fill="#FFFFFF" stroke="#D8D4CA" stroke-width="1.5"/>`,
    `<g transform="translate(4 4)"><svg viewBox="0 0 ${qrTotal} ${qrTotal}" width="100" height="100" shape-rendering="crispEdges">${bibQrInner}</svg></g>`,
    `</g>`,
    `<path d="${BIB_FOOTER_DISCIPLINES_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `<path d="${BIB_FOOTER_URL_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `</svg>`,
  ].join('');
}

export function buildStopwatchSealStickerSvg(): string {
  const cx = 190;
  const cy = 242;
  const ticks: string[] = [];
  for (let i = 0; i < 60; i += 1) {
    const angle = (i * 6 - 90) * (Math.PI / 180);
    const isMajor = i % 5 === 0;
    const isTwelve = i === 0;
    const rOut = 132;
    const rIn = isMajor ? 117 : 124;
    const x1 = (cx + Math.cos(angle) * rIn).toFixed(2);
    const y1 = (cy + Math.sin(angle) * rIn).toFixed(2);
    const x2 = (cx + Math.cos(angle) * rOut).toFixed(2);
    const y2 = (cy + Math.sin(angle) * rOut).toFixed(2);
    const stroke = isTwelve ? '#B83A24' : '#121413';
    const opacity = isTwelve ? '1' : isMajor ? '0.88' : '0.32';
    const width = isMajor ? '3' : '1.4';
    ticks.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="${width}" stroke-linecap="round"/>`
    );
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 440" fill="none">`,
    `<g fill="#F6F3EC" stroke="#121413" stroke-width="2.2">`,
    `<circle cx="190" cy="242" r="167"/>`,
    `<rect x="167" y="34" width="46" height="52" rx="11"/>`,
    `<rect x="152" y="18" width="76" height="28" rx="10"/>`,
    `<g transform="translate(302 121) rotate(42)"><rect x="-21" y="-19" width="42" height="38" rx="10"/></g>`,
    `</g>`,
    `<g fill="#F6F3EC">`,
    `<circle cx="190" cy="242" r="164.5"/>`,
    `<rect x="169" y="36" width="42" height="52" rx="9"/>`,
    `<rect x="154" y="20" width="72" height="24" rx="8"/>`,
    `<g transform="translate(302 121) rotate(42)"><rect x="-19" y="-17" width="38" height="34" rx="8"/></g>`,
    `</g>`,
    `<rect x="176" y="42" width="28" height="38" rx="4" fill="#121413"/>`,
    `<rect x="160" y="24" width="60" height="20" rx="8" fill="#B83A24"/>`,
    `<g transform="translate(301 122) rotate(42)">`,
    `<rect x="-14" y="-8" width="28" height="22" rx="4" fill="#121413"/>`,
    `<rect x="-16" y="-14" width="32" height="10" rx="4" fill="#525856"/>`,
    `</g>`,
    `<circle cx="190" cy="242" r="158" fill="#121413"/>`,
    `<circle cx="190" cy="242" r="144" fill="#F6F3EC" stroke="#B83A24" stroke-width="4"/>`,
    ticks.join(''),
    `<polygon points="190,104 182,118 198,118" fill="#B83A24"/>`,
    buildBreakLaneMSymbolInnerSvg('#121413', '#B83A24', 'translate(190 194) scale(0.98) translate(-64 -64)'),
    `<path d="${STOPWATCH_WORDMARK_OUTLINE_PATH}" fill="#B83A24" fill-rule="nonzero"/>`,
    `<line x1="118" y1="290" x2="262" y2="290" stroke="#121413" stroke-width="2"/>`,
    `<path d="${STOPWATCH_DISCIPLINES_OUTLINE_PATH}" fill="#525856" fill-rule="nonzero"/>`,
    `</svg>`,
  ].join('');
}

export function buildXcTrailheadArrowStickerSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 430 250" fill="none">`,
    `<path d="M 28 24 L 330 24 L 414 125 L 330 226 L 28 226 C 18 226 12 218 12 208 L 12 42 C 12 32 18 24 28 24 Z" fill="#F6F3EC" stroke="#121413" stroke-width="2.2"/>`,
    `<path d="M 32 32 L 326 32 L 403 125 L 326 218 L 32 218 C 24 218 20 213 20 205 L 20 45 C 20 37 24 32 32 32 Z" fill="#121413"/>`,
    `<polyline points="296,62 348,125 296,188" stroke="#D8FF2A" stroke-width="14" stroke-linecap="square" stroke-linejoin="miter" fill="none"/>`,
    `<polyline points="334,62 386,125 334,188" stroke="#D8FF2A" stroke-width="10" stroke-linecap="square" stroke-linejoin="miter" fill="none" stroke-opacity="0.78"/>`,
    `<rect x="98" y="54" width="108" height="21" rx="4.5" fill="#D8FF2A"/>`,
    `<path d="${XC_ARROW_BADGE_OUTLINE_PATH}" fill="#121413" fill-rule="nonzero"/>`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(71 128) scale(0.64) translate(-64 -64)'),
    `<path d="${XC_ARROW_WORDMARK_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `<line x1="40" y1="176" x2="264" y2="176" stroke="#F6F3EC" stroke-opacity="0.28" stroke-width="1.6"/>`,
    `<path d="${XC_ARROW_TAGLINE_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `</svg>`,
  ].join('');
}

export function buildTrackOvalStickerSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 280" fill="none">`,
    `<rect x="15" y="15" width="450" height="250" rx="125" fill="#F6F3EC" stroke="#121413" stroke-width="2"/>`,
    `<rect x="21" y="21" width="438" height="238" rx="119" fill="#B83A24" stroke="#F6F3EC" stroke-width="1.5"/>`,
    `<rect x="30" y="30" width="420" height="220" rx="110" stroke="#F6F3EC" stroke-opacity="0.92" stroke-width="1.35" fill="none"/>`,
    `<rect x="39" y="39" width="402" height="202" rx="101" stroke="#F6F3EC" stroke-opacity="0.92" stroke-width="1.35" fill="none"/>`,
    `<rect x="48" y="48" width="384" height="184" rx="92" stroke="#F6F3EC" stroke-opacity="0.92" stroke-width="1.35" fill="none"/>`,
    `<rect x="57" y="57" width="366" height="166" rx="83" stroke="#F6F3EC" stroke-opacity="0.92" stroke-width="1.35" fill="none"/>`,
    `<rect x="66" y="66" width="348" height="148" rx="74" stroke="#F6F3EC" stroke-opacity="0.92" stroke-width="1.35" fill="none"/>`,
    `<rect x="75" y="75" width="330" height="130" rx="65" fill="#1E4D36" stroke="#F6F3EC" stroke-width="1.8"/>`,
    `<rect x="336" y="205" width="8" height="54" fill="#F6F3EC"/>`,
    `<rect x="336" y="205" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="340" y="209.5" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="336" y="214" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="340" y="218.5" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="336" y="223" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="340" y="227.5" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="336" y="232" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="340" y="236.5" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="336" y="241" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="340" y="245.5" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="336" y="250" width="4" height="4.5" fill="#121413"/>`,
    `<rect x="340" y="254.5" width="4" height="4.5" fill="#121413"/>`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(142 140) scale(0.60) translate(-64 -64)'),
    `<path d="${TRACK_OVAL_MEET_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `<path d="${TRACK_OVAL_READY_OUTLINE_PATH}" fill="#D8FF2A" fill-rule="nonzero"/>`,
    `</svg>`,
  ].join('');
}

export function buildXcTrailCrestStickerSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 390" fill="none">`,
    `<defs><clipPath id="xcCrestClip"><path d="M 195 26 L 342 86 L 342 232 C 342 296 274 342 195 366 C 116 342 48 296 48 232 L 48 86 Z"/></clipPath></defs>`,
    `<path d="M 195 16 L 351 79 L 351 232 C 351 302 279 351 195 376 C 111 351 39 302 39 232 L 39 79 Z" fill="#F6F3EC" stroke="#121413" stroke-width="2.2"/>`,
    `<path d="M 195 26 L 342 86 L 342 232 C 342 296 274 342 195 366 C 116 342 48 296 48 232 L 48 86 Z" fill="#121C17"/>`,
    `<g clip-path="url(#xcCrestClip)">`,
    `<path d="M 38 228 L 78 192 L 106 206 L 148 176 L 194 202 L 242 168 L 284 198 L 320 182 L 356 218 L 356 380 L 38 380 Z" fill="#223D30"/>`,
    `<path d="M 38 248 Q 92 214 148 236 Q 214 208 274 234 Q 320 218 356 244 L 356 380 L 38 380 Z" fill="#1E4D36"/>`,
    `<path d="M 72 194 Q 75.4944 202.32 77.9904 205.44 L 74.9952 206.48 Q 78.9888 212.72 80.9856 215.84 L 76.992 217.4 Q 81.4848 224.16 83.4816 227.28 L 78.4896 228.32 Q 83.4816 234.56 84.9792 237.16 Q 78.24 239.76 73.56 237.68 L 73.56 246 L 70.44 246 L 70.44 237.68 Q 65.0112 239.24 59.519999999999996 236.12 Q 61.5168 233 65.76 227.8 L 61.0176 226.24 Q 63.0144 222.07999999999998 67.2576 216.88 L 63.5136 214.8 Q 65.76 210.64 69.2544 205.96 L 66.5088 204.4 Q 69.0048 200.24 72 194 Z" fill="#112B1E"/>`,
    `<path d="M 96 182 Q 100.1664 191.92000000000002 103.1424 195.64 L 99.5712 196.88 Q 104.3328 204.32 106.7136 208.04 L 101.952 209.9 Q 107.3088 217.96 109.6896 221.68 L 103.7376 222.92 Q 109.6896 230.36 111.4752 233.46 Q 103.44 236.56 97.86 234.08 L 97.86 244 L 94.14 244 L 94.14 234.08 Q 87.6672 235.94 81.12 232.22 Q 83.5008 228.5 88.56 222.3 L 82.9056 220.44 Q 85.2864 215.48 90.3456 209.28 L 85.8816 206.8 Q 88.56 201.84 92.7264 196.26 L 89.4528 194.4 Q 92.4288 189.44 96 182 Z" fill="#0E2419"/>`,
    `<path d="M 120 205 Q 122.9568 212.04 125.0688 214.68 L 122.5344 215.56 Q 125.9136 220.84 127.6032 223.48 L 124.224 224.8 Q 128.0256 230.52 129.7152 233.16 L 125.49119999999999 234.04 Q 129.7152 239.32 130.98239999999998 241.52 Q 125.28 243.72 121.32 241.96 L 121.32 249 L 118.68 249 L 118.68 241.96 Q 114.0864 243.28 109.44 240.64 Q 111.1296 238 114.72 233.6 L 110.7072 232.28 Q 112.3968 228.76 115.9872 224.36 L 112.8192 222.6 Q 114.72 219.07999999999998 117.6768 215.12 L 115.3536 213.8 Q 117.4656 210.28 120 205 Z" fill="#133122"/>`,
    `<path d="M 272 194 Q 275.2256 201.68 277.5296 204.56 L 274.7648 205.51999999999998 Q 278.4512 211.28 280.2944 214.16 L 276.608 215.6 Q 280.7552 221.84 282.5984 224.72 L 277.9904 225.68 Q 282.5984 231.44 283.9808 233.84 Q 277.76 236.24 273.44 234.32 L 273.44 242 L 270.56 242 L 270.56 234.32 Q 265.5488 235.76 260.48 232.88 Q 262.3232 230 266.24 225.2 L 261.8624 223.76 Q 263.7056 219.92 267.6224 215.12 L 264.1664 213.2 Q 266.24 209.36 269.4656 205.04 L 266.9312 203.6 Q 269.2352 199.76 272 194 Z" fill="#133122"/>`,
    `<path d="M 296 180 Q 300.4352 190.56 303.6032 194.51999999999998 L 299.8016 195.84 Q 304.8704 203.76 307.4048 207.72 L 302.336 209.7 Q 308.0384 218.28 310.57280000000003 222.24 L 304.2368 223.56 Q 310.57280000000003 231.48 312.4736 234.78 Q 303.92 238.08 297.98 235.44 L 297.98 246 L 294.02 246 L 294.02 235.44 Q 287.1296 237.42 280.16 233.46 Q 282.6944 229.5 288.08 222.9 L 282.0608 220.92 Q 284.5952 215.64 289.9808 209.04 L 285.2288 206.4 Q 288.08 201.12 292.5152 195.18 L 289.0304 193.2 Q 292.1984 187.92000000000002 296 180 Z" fill="#0E2419"/>`,
    `<path d="M 322 200 Q 325.36 208 327.76 211 L 324.88 212 Q 328.72 218 330.64 221 L 326.8 222.5 Q 331.12 229 333.04 232 L 328.24 233 Q 333.04 239 334.48 241.5 Q 328 244 323.5 242 L 323.5 250 L 320.5 250 L 320.5 242 Q 315.28 243.5 310 240.5 Q 311.92 237.5 316 232.5 L 311.44 231 Q 313.36 227 317.44 222 L 313.84 220 Q 316 216 319.36 211.5 L 316.72 210 Q 319.12 206 322 200 Z" fill="#112B1E"/>`,
    `<path d="M 38 282 Q 112 240 202 270 Q 282 246 356 276 L 356 380 L 38 380 Z" fill="#153526"/>`,
    `<path d="M 164 318 C 176 292 222 280 202 258 C 188 244 206 234 218 222 L 222 222 C 214 235 198 244 214 258 C 242 280 198 295 196 318 Z" fill="#D8FF2A" fill-opacity="0.92"/>`,
    `<line x1="220" y1="222" x2="220" y2="202" stroke="#F6F3EC" stroke-width="1.8"/>`,
    `<polygon points="220,202 234,207.5 220,213" fill="#D8FF2A"/>`,
    `<path d="M 56 236 Q 59.8976 245.28 62.6816 248.76 L 59.3408 249.92000000000002 Q 63.7952 256.88 66.0224 260.36 L 61.568 262.1 Q 66.5792 269.64 68.8064 273.12 L 63.2384 274.28 Q 68.8064 281.24 70.4768 284.14 Q 62.96 287.04 57.74 284.72 L 57.74 294 L 54.26 294 L 54.26 284.72 Q 48.2048 286.46 42.08 282.98 Q 44.3072 279.5 49.04 273.7 L 43.7504 271.96 Q 45.9776 267.32 50.7104 261.52 L 46.5344 259.2 Q 49.04 254.56 52.9376 249.34 L 49.8752 247.6 Q 52.6592 242.96 56 236 Z" fill="#0D1C15"/>`,
    `<path d="M 334 236 Q 338.032 245.6 340.912 249.2 L 337.456 250.4 Q 342.064 257.6 344.368 261.2 L 339.76 263 Q 344.944 270.8 347.248 274.4 L 341.488 275.6 Q 347.248 282.8 348.976 285.8 Q 341.2 288.8 335.8 286.4 L 335.8 296 L 332.2 296 L 332.2 286.4 Q 325.936 288.2 319.6 284.6 Q 321.904 281 326.8 275 L 321.328 273.2 Q 323.632 268.4 328.528 262.4 L 324.208 260 Q 326.8 255.2 330.832 249.8 L 327.664 248 Q 330.544 243.2 334 236 Z" fill="#0D1C15"/>`,
    `<rect x="40" y="302" width="310" height="72" fill="#121413"/>`,
    `</g>`,
    `<path d="M 195 34 L 334 91 L 334 231 C 334 290 270 334 195 357 C 120 334 56 290 56 231 L 56 91 Z" stroke="#D8FF2A" stroke-opacity="0.50" stroke-width="1.6" fill="none"/>`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(195 86) scale(0.64) translate(-64 -64)'),
    `<path d="${XC_CREST_MEET_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `<path d="${XC_CREST_READY_OUTLINE_PATH}" fill="#D8FF2A" fill-rule="nonzero"/>`,
    `<line x1="126" y1="324" x2="164" y2="324" stroke="#D8FF2A" stroke-opacity="0.55" stroke-width="1.6"/>`,
    `<path d="${XC_CREST_FOOTER_XC_OUTLINE_PATH}" fill="#D8FF2A" fill-rule="nonzero"/>`,
    `<line x1="226" y1="324" x2="264" y2="324" stroke="#D8FF2A" stroke-opacity="0.55" stroke-width="1.6"/>`,
    `</svg>`,
  ].join('');
}

export function buildMerchTeeBackSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 440" fill="none">`,
    `<rect width="600" height="440" rx="20" fill="#121413"/>`,
    `<path d="M 600 148 H 470 A 56 56 0 0 1 470 36 H 600" stroke="#D8FF2A" stroke-width="6"/>`,
    `<path d="M 600 132 H 470 A 40 40 0 0 1 470 52 H 600" stroke="#F6F3EC" stroke-width="5"/>`,
    `<path d="M 600 116 H 470 A 24 24 0 0 1 470 68 H 600" stroke="#F6F3EC" stroke-width="4"/>`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(54, 42) scale(0.72)'),
    `<path d="${TEE_HEADLINE_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `<path d="${TEE_SUBHEAD_OUTLINE_PATH}" fill="#D8FF2A" fill-rule="nonzero"/>`,
    `<line x1="56" y1="312" x2="360" y2="312" stroke="#D8FF2A" stroke-width="4"/>`,
    `<path d="${TEE_FOOTER_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `</svg>`,
  ].join('');
}

export function buildBanner10x3QrSvg(): string {
  const bannerQrUrl = 'https://meetready.app/meet';
  const qrMatrix = generateQrMatrix(bannerQrUrl);
  const qrTotal = qrMatrix.length + 8;
  const bannerQrInner = generateQrCodeSvgMarkup(bannerQrUrl, '#121413', 228).replace(
    /^<svg[^>]*>|<\/svg>$/g,
    ''
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 360" fill="none">`,
    `<rect width="1200" height="360" rx="16" fill="#121413"/>`,
    `<rect x="16" y="16" width="1168" height="328" rx="12" stroke="#B83A24" stroke-width="4"/>`,
    `<g transform="translate(52, 46) scale(0.95)">`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(6, 5) scale(0.94)'),
    buildMeetReadyWordmarkInnerSvg('#F6F3EC', '#F6F3EC', 'translate(135, 54)'),
    `</g>`,
    `<path d="${BANNER_HEADLINE_OUTLINE_PATH}" fill="#F6F3EC" fill-rule="nonzero"/>`,
    `<rect x="56" y="268" width="446" height="44" rx="22" fill="#D8FF2A"/>`,
    `<path d="${BANNER_PILL_TEXT_OUTLINE_PATH}" fill="#121413" fill-rule="nonzero"/>`,
    `<rect x="886" y="34" width="268" height="292" rx="20" fill="#F6F3EC"/>`,
    `<g transform="translate(906, 46)"><svg viewBox="0 0 ${qrTotal} ${qrTotal}" width="228" height="228">${bannerQrInner}</svg></g>`,
    `<path d="${BANNER_QR_CAPTION_OUTLINE_PATH}" fill="#121413" fill-rule="nonzero"/>`,
    `</svg>`,
  ].join('');
}

export function buildSocialOgBannerSvg(): string {
  const heroLockupInner = [
    `<g transform="translate(64, 86) scale(1.25)">`,
    buildBreakLaneMSymbolInnerSvg('#F6F3EC', '#D8FF2A', 'translate(6, 5) scale(0.94)'),
    buildMeetReadyWordmarkInnerSvg('#F6F3EC', '#F6F3EC', 'translate(135, 54)'),
    `</g>`,
  ].join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" fill="none">`,
    `<rect width="1200" height="630" fill="#121413"/>`,
    `<rect x="28" y="28" width="1144" height="574" rx="24" fill="#B83A24"/>`,
    `<path d="M 1172 520 H 780 A 210 210 0 0 1 780 100 H 1172" stroke="#F6F3EC" stroke-opacity="0.22" stroke-width="2.5"/>`,
    `<path d="M 1172 552 H 780 A 242 242 0 0 1 780 68 H 1172" stroke="#F6F3EC" stroke-opacity="0.22" stroke-width="2.5"/>`,
    heroLockupInner,
    `<text x="72" y="318" fill="#F6F3EC" font-family="'Barlow Condensed', 'Archivo', sans-serif" font-size="56" font-weight="800" letter-spacing="-0.6">EVERY EVENT. EVERY MARK.</text>`,
    `<text x="72" y="376" fill="#D8FF2A" font-family="'Barlow Condensed', 'Archivo', sans-serif" font-size="56" font-weight="800" letter-spacing="-0.6">ONE TEAM PLATFORM.</text>`,
    `<text x="72" y="432" fill="#F6F3EC" font-family="'JetBrains Mono', ui-monospace, monospace" font-size="17" font-weight="600" letter-spacing="1.2">OFFLINE SPLITS · FIELD MARKS · PACE PODS</text>`,
    `<rect x="72" y="476" width="444" height="54" rx="27" fill="#D8FF2A"/>`,
    `<text x="294" y="510" text-anchor="middle" fill="#121413" font-family="'Archivo', -apple-system, sans-serif" font-size="20" font-weight="800">Free Founding Season · meetready.app</text>`,
    `<rect x="706" y="74" width="424" height="482" rx="22" fill="#121413" stroke="#F6F3EC" stroke-opacity="0.28" stroke-width="2"/>`,
    `<text x="740" y="122" fill="#A39E93" font-family="'JetBrains Mono', ui-monospace, monospace" font-size="14" font-weight="700" letter-spacing="1.4">TRACKSIDE STOPWATCH &amp; FIELD</text>`,
    `<text x="740" y="202" fill="#D8FF2A" font-family="'JetBrains Mono', ui-monospace, monospace" font-size="68" font-weight="700" letter-spacing="-2">01:08.42</text>`,
    `<rect x="740" y="236" width="356" height="74" rx="12" fill="#1A1D1B" stroke="#F6F3EC" stroke-opacity="0.16" stroke-width="1.5"/>`,
    `<text x="762" y="268" fill="#F6F3EC" font-family="'Archivo', sans-serif" font-size="20" font-weight="800">Pod A · Lucas Alvarez</text>`,
    `<text x="762" y="294" fill="#D8FF2A" font-family="'JetBrains Mono', monospace" font-size="16" font-weight="600">400m Split: 1:08.42  (-0.6s)</text>`,
    `<rect x="740" y="326" width="356" height="74" rx="12" fill="#1A1D1B" stroke="#F6F3EC" stroke-opacity="0.16" stroke-width="1.5"/>`,
    `<text x="762" y="358" fill="#F6F3EC" font-family="'Archivo', sans-serif" font-size="20" font-weight="800">Field Sheet · Jumps &amp; Throws</text>`,
    `<text x="762" y="384" fill="#A39E93" font-family="'JetBrains Mono', monospace" font-size="15" font-weight="600">HJ 6&apos;4&quot; PR · SP 48&apos;6&quot; · PV 14&apos;6&quot;</text>`,
    `<rect x="740" y="422" width="356" height="96" rx="12" fill="#1A1D1B" stroke="#F6F3EC" stroke-opacity="0.16" stroke-width="1.5"/>`,
    `<text x="762" y="458" fill="#F6F3EC" font-family="'Archivo', sans-serif" font-size="18" font-weight="700">FERPA / SafeSport Shield Active</text>`,
    `<text x="762" y="488" fill="#A39E93" font-family="'Archivo', sans-serif" font-size="15" font-weight="600">Zero ads · Free for students ($0)</text>`,
    `</svg>`,
  ].join('');
}

export function buildAdOgBannerSvg(): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" fill="none">`,
    `<rect width="1200" height="630" fill="#121413"/>`,
    `<rect x="28" y="28" width="1144" height="574" rx="24" fill="#F6F3EC" stroke="#121413" stroke-width="3"/>`,
    `<g transform="translate(64, 72) scale(1.05)">`,
    buildBreakLaneMSymbolInnerSvg('#121413', '#B83A24', 'translate(6, 5) scale(0.94)'),
    buildMeetReadyWordmarkInnerSvg('#121413', '#121413', 'translate(135, 54)'),
    `</g>`,
    `<text x="72" y="266" fill="#121413" font-family="'Archivo', -apple-system, sans-serif" font-size="46" font-weight="800" letter-spacing="-1">School &amp; Athletic Director Brief</text>`,
    `<text x="72" y="324" fill="#B83A24" font-family="'Archivo', -apple-system, sans-serif" font-size="28" font-weight="700">FERPA · COPPA · CA NDPA · SafeSport Weight Shield</text>`,
    `<rect x="72" y="370" width="504" height="162" rx="16" fill="#FFFFFF" stroke="#121413" stroke-width="2"/>`,
    `<text x="98" y="418" fill="#1E4D36" font-family="'JetBrains Mono', monospace" font-size="16" font-weight="700">FOUNDING SEASON PILOT</text>`,
    `<text x="98" y="468" fill="#121413" font-family="'Archivo', sans-serif" font-size="40" font-weight="800">$0 First Season</text>`,
    `<text x="98" y="504" fill="#57544D" font-family="'Archivo', sans-serif" font-size="20" font-weight="600">Then $250/yr flat school PO · Zero ads ever</text>`,
    `<rect x="612" y="370" width="516" height="162" rx="16" fill="#121413"/>`,
    `<text x="642" y="424" fill="#D8FF2A" font-family="'JetBrains Mono', monospace" font-size="18" font-weight="700">ZERO STUDENT TRACKING</text>`,
    `<text x="642" y="468" fill="#F6F3EC" font-family="'Archivo', sans-serif" font-size="24" font-weight="700">W-9 &amp; NDPA DPA Packet Included</text>`,
    `<text x="642" y="506" fill="#A39E93" font-family="'JetBrains Mono', monospace" font-size="18" font-weight="600">meetready.app/for-athletic-directors</text>`,
    `</svg>`,
  ].join('');
}

// =============================================================================
// Canonical 28-Asset Print, Apparel, Social & Digital Catalog
// =============================================================================
export const BRAND_ASSET_CATALOG: BrandAssetDefinition[] = [
  {
    id: 'meetready-lockup-dark',
    title: 'Primary Lockup — Dark Stage',
    subtitle: 'Velocity Chevron M (#F6F3EC / #D8FF2A) + Outlined MeetReady (#F6F3EC)',
    category: 'LOCKUPS',
    width: 472,
    height: 124,
    viewBox: '0 0 472 124',
    svgPath: '/brand/meetready-lockup-dark.svg',
    staticPngPath: '/brand/meetready-lockup-dark-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (472×124)', width: 472, height: 124 },
      { key: '2x', label: '2x (944×248)', width: 944, height: 248 },
      { key: '4x', label: '4x Print (1888×496)', width: 1888, height: 496 },
    ],
    recommendedFor: 'Track Asphalt (#121413) surfaces, dark footers, apparel chest/banners',
    minPhysicalSpec: 'Flat 2-ink fills (no gradients) · Min 0.5 in tall · 0 font dependency',
    svgMarkup: buildMultiToneLockupSvg({
      pineColor: '#F6F3EC',
      accentColor: '#D8FF2A',
      inkColor: '#F6F3EC',
    }),
  },
  {
    id: 'meetready-lockup-light',
    title: 'Primary Lockup — Light Stage',
    subtitle: 'Track Asphalt & Mondo Clay Velocity Chevron M (#121413 / #B83A24) + Outlined MeetReady',
    category: 'LOCKUPS',
    width: 472,
    height: 124,
    viewBox: '0 0 472 124',
    svgPath: '/brand/meetready-lockup-light.svg',
    staticPngPath: '/brand/meetready-lockup-light-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (472×124)', width: 472, height: 124 },
      { key: '2x', label: '2x (944×248)', width: 944, height: 248 },
      { key: '4x', label: '4x Print (1888×496)', width: 1888, height: 496 },
    ],
    recommendedFor: 'Stadium Chalk slides, CMYK meet programs, locker-room QR headers',
    minPhysicalSpec: 'CMYK-safe PMS Black 6 C + PMS 7621 C · 0 font dependency',
    svgMarkup: buildMultiToneLockupSvg({
      pineColor: '#121413',
      accentColor: '#B83A24',
      inkColor: '#121413',
    }),
  },
  {
    id: 'meetready-stacked-dark',
    title: 'Stacked Lockup — Dark Stage',
    subtitle: 'Centered Velocity Chevron M over monolithic MeetReady (4:3 badge proportion)',
    category: 'LOCKUPS',
    width: 320,
    height: 240,
    viewBox: '0 0 320 240',
    svgPath: '/brand/meetready-stacked-dark.svg',
    staticPngPath: '/brand/meetready-stacked-dark-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (320×240)', width: 320, height: 240 },
      { key: '2x', label: '2x (640×480)', width: 640, height: 480 },
      { key: '4x', label: '4x Print (1280×960)', width: 1280, height: 960 },
    ],
    recommendedFor: 'Square/4:5 social ads, clinic booth podiums, center-chest hoodies',
    minPhysicalSpec: '2-ink flat embroidery/plastisol ready · 0 font dependency',
    svgMarkup: buildStackedLockupSvg({
      pineColor: '#F6F3EC',
      accentColor: '#D8FF2A',
      inkColor: '#F6F3EC',
    }),
  },
  {
    id: 'meetready-stacked-light',
    title: 'Stacked Lockup — Light Stage',
    subtitle: 'Centered Velocity Chevron M (#121413 / #B83A24) over monolithic MeetReady',
    category: 'LOCKUPS',
    width: 320,
    height: 240,
    viewBox: '0 0 320 240',
    svgPath: '/brand/meetready-stacked-light.svg',
    staticPngPath: '/brand/meetready-stacked-light-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (320×240)', width: 320, height: 240 },
      { key: '2x', label: '2x (640×480)', width: 640, height: 480 },
      { key: '4x', label: '4x Print (1280×960)', width: 1280, height: 960 },
    ],
    recommendedFor: 'Coach clinic half-sheet flyers, AD briefs, chalk cotton tees',
    minPhysicalSpec: 'CMYK-safe Track Asphalt + Mondo Clay · 0 font dependency',
    svgMarkup: buildStackedLockupSvg({
      pineColor: '#121413',
      accentColor: '#B83A24',
      inkColor: '#121413',
    }),
  },
  {
    id: 'meetready-sticker-diecut',
    title: 'Clipboard & Bumper Sticker Pill',
    subtitle: 'Balanced #121413 container with outlined MeetReady + meetready.app (>15:1 contrast)',
    category: 'LOCKUPS',
    width: 472,
    height: 124,
    viewBox: '0 0 472 124',
    svgPath: '/brand/meetready-sticker-diecut.svg',
    staticPngPath: '/brand/meetready-sticker-diecut-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (472×124)', width: 472, height: 124 },
      { key: '2x', label: '2x (944×248)', width: 944, height: 248 },
      { key: '4x', label: '4x Print (1888×496)', width: 1888, height: 496 },
    ],
    recommendedFor: 'Coach clipboards, sunlit race photos, laptop lids, scoreboard bugs',
    minPhysicalSpec: '4.0" × 1.05" print cutout · add 0.125" bleed for plotter CutContour',
    svgMarkup: buildDiecutStickerSvg(),
  },
  {
    id: 'meetready-sticker-crest',
    title: 'Circular Varsity Crest Sticker (3" × 3")',
    subtitle: 'Varsity circular badge enclosing Velocity Chevron M (TRACK · FIELD · XC)',
    category: 'LOCKUPS',
    width: 360,
    height: 360,
    viewBox: '0 0 360 360',
    svgPath: '/brand/meetready-sticker-crest.svg',
    staticPngPath: '/brand/meetready-sticker-crest-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (360×360)', width: 360, height: 360 },
      { key: '2x', label: '2x (720×720)', width: 720, height: 720 },
      { key: '4x', label: '4x Print (1440×1440)', width: 1440, height: 1440 },
    ],
    recommendedFor: 'Hydro Flask / water bottle stickers, lifestyle tee backs, tote bags',
    minPhysicalSpec: '3.0" × 3.0" matte UV vinyl · min 2.25" diameter for arched typography',
    svgMarkup: buildCircularCrestStickerSvg(),
  },
  {
    id: 'meetready-sticker-bib',
    title: 'Tyvek Race Bib Sticker — #1 + QR (4" × 2.67")',
    subtitle: 'Authentic meet bib with numeral 1, pin holes, pull-tag & scannable QR code',
    category: 'LOCKUPS',
    width: 450,
    height: 300,
    viewBox: '0 0 450 300',
    svgPath: '/brand/meetready-sticker-bib.svg',
    staticPngPath: '/brand/meetready-sticker-bib-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (450×300)', width: 450, height: 300 },
      { key: '2x', label: '2x (900×600)', width: 900, height: 600 },
      { key: '4x', label: '4x Print (2700×1800)', width: 2700, height: 1800 },
    ],
    recommendedFor: 'Coach clipboards, invitational swag bags, race check-in tables, water bottles',
    minPhysicalSpec: '3.75" × 2.5" matte UV vinyl · EC-M QR links directly to https://meetready.app',
    svgMarkup: buildMeetBibStickerSvg(),
  },
  {
    id: 'meetready-sticker-stopwatch',
    title: 'Chrono Stopwatch Seal Sticker (2.6" × 3.0")',
    subtitle: 'Die-cut trackside stopwatch with Slate Steel split button & Mondo Clay wordmark',
    category: 'LOCKUPS',
    width: 380,
    height: 440,
    viewBox: '0 0 380 440',
    svgPath: '/brand/meetready-sticker-stopwatch.svg',
    staticPngPath: '/brand/meetready-sticker-stopwatch-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (380×440)', width: 380, height: 440 },
      { key: '2x', label: '2x (760×880)', width: 760, height: 880 },
      { key: '4x', label: '4x Print (2280×2640)', width: 2280, height: 2640 },
    ],
    recommendedFor: 'Stopwatches cases, coach laptops, meet binders, starting-block carts',
    minPhysicalSpec: '2.6" × 3.0" contour die-cut vinyl · zero gradients · 0 font dependency',
    svgMarkup: buildStopwatchSealStickerSvg(),
  },
  {
    id: 'meetready-sticker-xc-arrow',
    title: 'XC Trailhead Course Arrow Sticker (4.3" × 2.5")',
    subtitle: 'Track Asphalt directional arrow with Starter Volt chevrons (FOLLOW THE COURSE)',
    category: 'LOCKUPS',
    width: 430,
    height: 250,
    viewBox: '0 0 430 250',
    svgPath: '/brand/meetready-sticker-xc-arrow.svg',
    staticPngPath: '/brand/meetready-sticker-xc-arrow-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (430×250)', width: 430, height: 250 },
      { key: '2x', label: '2x (860×500)', width: 860, height: 500 },
      { key: '4x', label: '4x Print (2580×1500)', width: 2580, height: 1500 },
    ],
    recommendedFor: 'Cross-country course stakes, team tent coolers, spikes bags, travel trunks',
    minPhysicalSpec: '4.3" × 2.5" weatherproof matte vinyl · flat solid inks · 0 font dependency',
    svgMarkup: buildXcTrailheadArrowStickerSvg(),
  },
  {
    id: 'meetready-sticker-track-oval',
    title: '6-Lane Track Oval Sticker (4.8" × 2.8")',
    subtitle: 'Mondo Clay 6-lane oval with CCW Start/Finish line & two-tone MeetReady lockup',
    category: 'LOCKUPS',
    width: 480,
    height: 280,
    viewBox: '0 0 480 280',
    svgPath: '/brand/meetready-sticker-track-oval.svg',
    staticPngPath: '/brand/meetready-sticker-track-oval-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (480×280)', width: 480, height: 280 },
      { key: '2x', label: '2x (960×560)', width: 960, height: 560 },
      { key: '4x', label: '4x Print (2880×1680)', width: 2880, height: 1680 },
    ],
    recommendedFor: 'Coach clipboards, water bottles, equipment carts, car bumpers, laptop lids',
    minPhysicalSpec: '4.8" × 2.8" matte UV die-cut vinyl · flat solid inks · 0 font dependency',
    svgMarkup: buildTrackOvalStickerSvg(),
  },
  {
    id: 'meetready-sticker-xc-crest',
    title: 'XC Trail Crest Sticker (3.25" × 3.25")',
    subtitle: 'Shield crest with mountain pines, winding Volt trail, two-tone MeetReady & XC footer',
    category: 'LOCKUPS',
    width: 390,
    height: 390,
    viewBox: '0 0 390 390',
    svgPath: '/brand/meetready-sticker-xc-crest.svg',
    staticPngPath: '/brand/meetready-sticker-xc-crest-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (390×390)', width: 390, height: 390 },
      { key: '2x', label: '2x (780×780)', width: 780, height: 780 },
      { key: '4x', label: '4x Print (2340×2340)', width: 2340, height: 2340 },
    ],
    recommendedFor: 'Cross-country water bottles, backpacks, team tents, spike bags, jackets',
    minPhysicalSpec: '3.25" × 3.25" weatherproof die-cut vinyl · flat solid inks · 0 font dependency',
    svgMarkup: buildXcTrailCrestStickerSvg(),
  },
  {
    id: 'meetready-1ink-stencil',
    title: '1-Ink Asphalt Stencil (Knockout)',
    subtitle: 'True boolean outlined <path> stencil — zero strokes, zero <text> nodes',
    category: 'STENCILS',
    width: 472,
    height: 124,
    viewBox: '0 0 472 124',
    svgPath: '/brand/meetready-1ink-stencil.svg',
    staticPngPath: '/brand/meetready-1ink-stencil-2x.png',
    isOneInkKnockout: true,
    pngSizes: [
      { key: '1x', label: '1x (472×124)', width: 472, height: 124 },
      { key: '2x', label: '2x (944×248)', width: 944, height: 248 },
      { key: '4x', label: '4x Print (1888×496)', width: 1888, height: 496 },
    ],
    recommendedFor: '600-DPI B&W laser heat sheets, white/volt gear, vinyl plotters',
    minPhysicalSpec: 'True 1-ink filled paths · 0 font dependency · plotter & silk-screen verified',
    svgMarkup: buildOneInkKnockoutLockupSvg('#121413'),
  },
  {
    id: 'meetready-1ink-stencil-white',
    title: '1-Ink Reversed White Stencil (Knockout)',
    subtitle: 'Pure #FFFFFF outlined <path> stencil for dark gear & night banners',
    category: 'STENCILS',
    width: 472,
    height: 124,
    viewBox: '0 0 472 124',
    svgPath: '/brand/meetready-1ink-stencil-white.svg',
    staticPngPath: '/brand/meetready-1ink-stencil-white-2x.png',
    isOneInkKnockout: true,
    pngSizes: [
      { key: '1x', label: '1x (472×124)', width: 472, height: 124 },
      { key: '2x', label: '2x (944×248)', width: 944, height: 248 },
      { key: '4x', label: '4x Print (1888×496)', width: 1888, height: 496 },
    ],
    recommendedFor: 'Dark team singlets, 10×10 EZ-Up tent valances, broadcast watermarks',
    minPhysicalSpec: 'Single-screen low-bleed poly white plastisol / HTV ready · 0 fonts',
    svgMarkup: buildOneInkKnockoutLockupSvg('#FFFFFF'),
  },
  {
    id: 'meetready-1ink-stencil-volt',
    title: '1-Ink Starter Volt Stencil (Knockout)',
    subtitle: 'High-vis #D8FF2A single-ink outlined cutout for dark Track Asphalt textiles',
    category: 'STENCILS',
    width: 472,
    height: 124,
    viewBox: '0 0 472 124',
    svgPath: '/brand/meetready-1ink-stencil-volt.svg',
    isOneInkKnockout: true,
    pngSizes: [
      { key: '1x', label: '1x (472×124)', width: 472, height: 124 },
      { key: '2x', label: '2x (944×248)', width: 944, height: 248 },
      { key: '4x', label: '4x Print (1888×496)', width: 1888, height: 496 },
    ],
    recommendedFor: 'Dark stadium scrims, PMS 809 C fluorescent plastisol over white underbase',
    minPhysicalSpec: 'Pantone 809 C / Siser Fluo Yellow HTV · 0 font dependency',
    svgMarkup: buildOneInkKnockoutLockupSvg('#D8FF2A'),
  },
  {
    id: 'meetready-gauge-symbol-dark',
    title: 'Velocity Chevron M Emblem — Transparent (Dark)',
    subtitle: 'Standalone flat 2-ink mark (#F6F3EC + #D8FF2A) for dark apparel & avatars',
    category: 'ICONS',
    width: 128,
    height: 128,
    viewBox: '0 0 128 128',
    svgPath: '/brand/meetready-gauge-symbol-dark.svg',
    pngSizes: [
      { key: '1x', label: '1x (256×256)', width: 256, height: 256 },
      { key: '2x', label: '2x (512×512)', width: 512, height: 512 },
      { key: '4x', label: '4x (1024×1024)', width: 1024, height: 1024 },
    ],
    recommendedFor: 'Hat crowns, left-chest polos (1.65" W), dark club avatars, overlays',
    minPhysicalSpec: 'Flat 2-thread embroidery (zero gradients) · min 0.75" satin width',
    svgMarkup: buildGaugeIconSvg({
      pineColor: '#F6F3EC',
      accentColor: '#D8FF2A',
    }),
  },
  {
    id: 'meetready-gauge-symbol-light',
    title: 'Velocity Chevron M Emblem — Transparent (Light)',
    subtitle: 'Standalone Track Asphalt & Mondo Clay mark (#121413 + #B83A24) for light media',
    category: 'ICONS',
    width: 128,
    height: 128,
    viewBox: '0 0 128 128',
    svgPath: '/brand/meetready-gauge-symbol-light.svg',
    pngSizes: [
      { key: '1x', label: '1x (256×256)', width: 256, height: 256 },
      { key: '2x', label: '2x (512×512)', width: 512, height: 512 },
      { key: '4x', label: '4x (1024×1024)', width: 1024, height: 1024 },
    ],
    recommendedFor: 'Light circular avatars, clipboards, stationery corner marks',
    minPhysicalSpec: 'PMS Black 6 C + PMS 7621 C · WCAG AAA light contrast',
    svgMarkup: buildGaugeIconSvg({
      pineColor: '#121413',
      accentColor: '#B83A24',
    }),
  },
  {
    id: 'meetready-gauge-symbol-1ink-black',
    title: 'Velocity Chevron M — 1-Ink Black Knockout',
    subtitle: 'Unframed monochrome knockout symbol for embroidery & laser etch',
    category: 'ICONS',
    width: 128,
    height: 128,
    viewBox: '0 0 128 128',
    svgPath: '/brand/meetready-gauge-symbol-1ink-black.svg',
    isOneInkKnockout: true,
    pngSizes: [
      { key: '1x', label: '1x (256×256)', width: 256, height: 256 },
      { key: '2x', label: '2x (512×512)', width: 512, height: 512 },
      { key: '4x', label: '4x (1024×1024)', width: 1024, height: 1024 },
    ],
    recommendedFor: 'Relay batons, B&W heat-sheet footers, left-chest singlets & shorts',
    minPhysicalSpec: 'True boolean cutout · <= 2.25 sq in NCAA/NFHS uniform compliant',
    svgMarkup: buildOneInkKnockoutGaugeSvg('#121413'),
  },
  {
    id: 'meetready-gauge-symbol-1ink-white',
    title: 'Velocity Chevron M — 1-Ink White Knockout',
    subtitle: 'Unframed reversed #FFFFFF knockout symbol for dark kits & bottles',
    category: 'ICONS',
    width: 128,
    height: 128,
    viewBox: '0 0 128 128',
    svgPath: '/brand/meetready-gauge-symbol-1ink-white.svg',
    isOneInkKnockout: true,
    pngSizes: [
      { key: '1x', label: '1x (256×256)', width: 256, height: 256 },
      { key: '2x', label: '2x (512×512)', width: 512, height: 512 },
      { key: '4x', label: '4x (1024×1024)', width: 1024, height: 1024 },
    ],
    recommendedFor: 'Dark hat embroidery, carbon gear decals, photo corner bugs',
    minPhysicalSpec: 'True boolean cutout · Madeira Polyneon #1801 single-thread safe',
    svgMarkup: buildOneInkKnockoutGaugeSvg('#FFFFFF'),
  },
  {
    id: 'meetready-icon-tile-dark',
    title: 'App Tile Icon — Asphalt Rounded',
    subtitle: 'Canonical rx=28 #121413 rounded-square tile with flat 2-ink Velocity Chevron M',
    category: 'ICONS',
    width: 128,
    height: 128,
    viewBox: '0 0 128 128',
    svgPath: '/brand/meetready-icon-tile-dark.svg',
    pngSizes: [
      { key: '1x', label: '1x (256×256)', width: 256, height: 256 },
      { key: '2x', label: '2x (512×512)', width: 512, height: 512 },
      { key: '4x', label: '4x (1024×1024)', width: 1024, height: 1024 },
    ],
    recommendedFor: 'App launcher showcases, web docs cards (browser tabs use /icon.svg)',
    minPhysicalSpec: 'Matches /icon.svg Velocity Chevron M silhouette 1:1',
    svgMarkup: buildGaugeIconSvg({
      tile: { fill: '#121413', stroke: '#B83A24', rx: 28 },
      pineColor: '#F6F3EC',
      accentColor: '#D8FF2A',
    }),
  },
  {
    id: 'meetready-icon-tile-light',
    title: 'App Tile Icon — Stadium Chalk Rounded',
    subtitle: 'Chalk #F6F3EC rounded tile with #121413 architectural border',
    category: 'ICONS',
    width: 128,
    height: 128,
    viewBox: '0 0 128 128',
    svgPath: '/brand/meetready-icon-tile-light.svg',
    pngSizes: [
      { key: '1x', label: '1x (256×256)', width: 256, height: 256 },
      { key: '2x', label: '2x (512×512)', width: 512, height: 512 },
      { key: '4x', label: '4x (1024×1024)', width: 1024, height: 1024 },
    ],
    recommendedFor: 'Light-mode documentation cards & editorial callout tiles',
    minPhysicalSpec: 'rx=28 Chalk frame · matches Light Stage canvas',
    svgMarkup: buildGaugeIconSvg({
      tile: { fill: '#F6F3EC', stroke: '#121413', rx: 28 },
      pineColor: '#121413',
      accentColor: '#B83A24',
    }),
  },
  {
    id: 'meetready-icon-square-fullbleed',
    title: 'Full-Bleed App Icon (iOS / Android / Strava)',
    subtitle: 'Opaque edge-to-edge #121413 square with 64% safe-zone Velocity Chevron M',
    category: 'ICONS',
    width: 128,
    height: 128,
    viewBox: '0 0 128 128',
    svgPath: '/brand/meetready-icon-square-fullbleed.svg',
    staticPngPath: '/brand/meetready-icon-square-512.png',
    pngSizes: [
      { key: '1x', label: '1x (256×256)', width: 256, height: 256 },
      { key: '2x', label: '2x (512×512)', width: 512, height: 512 },
      { key: '4x', label: '4x (1024×1024)', width: 1024, height: 1024 },
    ],
    recommendedFor: 'iOS apple-touch-icon, Android maskable PWA, App Store & Strava portals',
    minPhysicalSpec: 'Zero transparent corners · zero iOS corner artifacts',
    svgMarkup: buildGaugeIconSvg({
      tile: { fill: '#121413' },
      pineColor: '#F6F3EC',
      accentColor: '#D8FF2A',
    }),
  },
  {
    id: 'meetready-sticker-mark-diecut',
    title: 'Hydro Flask Contour Mark Sticker (2.5" × 2.5")',
    subtitle: '4-lane Mondo Clay rim, thin chalk border, Velocity Chevron M & meetready.app',
    category: 'ICONS',
    width: 300,
    height: 300,
    viewBox: '0 0 300 300',
    svgPath: '/brand/meetready-sticker-mark-diecut.svg',
    staticPngPath: '/brand/meetready-sticker-mark-diecut-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (300×300)', width: 300, height: 300 },
      { key: '2x', label: '2x (600×600)', width: 600, height: 600 },
      { key: '4x', label: '4x Print (1800×1800)', width: 1800, height: 1800 },
    ],
    recommendedFor: 'Water bottles, laptops, pole tubes, throwing-implement bags',
    minPhysicalSpec: '2.5" × 2.5" contour die-cut with thin chalk vinyl frame',
    svgMarkup: buildContourMarkStickerSvg(),
  },
  {
    id: 'meetready-wordmark-dark',
    title: 'Standalone Wordmark — Dark Stage',
    subtitle: 'Monolithic outlined CamelCase MeetReady wordmark (#F6F3EC, zero <text>)',
    category: 'WORDMARK_AND_SOCIAL',
    width: 344,
    height: 80,
    viewBox: '0 0 344 80',
    svgPath: '/brand/meetready-wordmark-dark.svg',
    pngSizes: [
      { key: '1x', label: '1x (344×80)', width: 344, height: 80 },
      { key: '2x', label: '2x (688×160)', width: 688, height: 160 },
      { key: '4x', label: '4x (1376×320)', width: 1376, height: 320 },
    ],
    recommendedFor: 'Back cap arch embroidery (2.5" W), jacket nape hit, dark footers',
    minPhysicalSpec: 'Single-ink outlined <path> · 0 font dependency',
    svgMarkup: buildStandaloneWordmarkSvg({ inkColor: '#F6F3EC' }),
  },
  {
    id: 'meetready-wordmark-light',
    title: 'Standalone Wordmark — Light Stage',
    subtitle: 'Monolithic outlined CamelCase MeetReady wordmark (#121413, zero <text>)',
    category: 'WORDMARK_AND_SOCIAL',
    width: 344,
    height: 80,
    viewBox: '0 0 344 80',
    svgPath: '/brand/meetready-wordmark-light.svg',
    pngSizes: [
      { key: '1x', label: '1x (344×80)', width: 344, height: 80 },
      { key: '2x', label: '2x (688×160)', width: 688, height: 160 },
      { key: '4x', label: '4x (1376×320)', width: 1376, height: 320 },
    ],
    recommendedFor: 'Compact white headers, heat sheets & light apparel',
    minPhysicalSpec: 'Single-ink PMS Black 6 C outlined <path> · 0 font dependency',
    svgMarkup: buildStandaloneWordmarkSvg({ inkColor: '#121413' }),
  },
  {
    id: 'meetready-watermark-4lane',
    title: '4-Lane Banking Turn Watermark',
    subtitle: 'Signature architectural stadium-oval graphic motif (260×220)',
    category: 'WORDMARK_AND_SOCIAL',
    width: 260,
    height: 220,
    viewBox: '0 0 260 220',
    svgPath: '/brand/meetready-watermark-4lane.svg',
    pngSizes: [
      { key: '1x', label: '1x (520×440)', width: 520, height: 440 },
      { key: '2x', label: '2x (1040×880)', width: 1040, height: 880 },
      { key: '4x', label: '4x (2080×1760)', width: 2080, height: 1760 },
    ],
    recommendedFor: 'Slide deck corners, meet program endpapers, tee back textures',
    minPhysicalSpec: 'Use at 4%–14% opacity behind primary content',
    svgMarkup: buildWatermarkTurnSvg(),
  },
  {
    id: 'meetready-merch-tee-back',
    title: 'Apparel Back Print Master (2-Ink Tee)',
    subtitle: 'BUILT FOR MEET DAY. + RUN. JUMP. THROW. MEET READY. (10.5" W Back Hit)',
    category: 'WORDMARK_AND_SOCIAL',
    width: 600,
    height: 440,
    viewBox: '0 0 600 440',
    svgPath: '/brand/meetready-merch-tee-back.svg',
    staticPngPath: '/brand/meetready-merch-tee-back-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (600×440)', width: 600, height: 440 },
      { key: '2x', label: '2x (1200×880)', width: 1200, height: 880 },
      { key: '4x', label: '4x Print (2400×1760)', width: 2400, height: 1760 },
    ],
    recommendedFor: 'Bella+Canvas 3001 / Next Level 6210 Track Asphalt black coach & team tees',
    minPhysicalSpec: '2-ink Stadium Chalk + PMS 809 C Starter Volt over underbase · pair with 1.65" left-chest M',
    svgMarkup: buildMerchTeeBackSvg(),
  },
  {
    id: 'meetready-banner-10x3-qr',
    title: '10ft × 3ft Trackside Fence Banner + QR',
    subtitle: '30-ft legible lockup, BUILT FOR MEET DAY., & solid white EC-M QR card',
    category: 'WORDMARK_AND_SOCIAL',
    width: 1200,
    height: 360,
    viewBox: '0 0 1200 360',
    svgPath: '/brand/meetready-banner-10x3-qr.svg',
    staticPngPath: '/brand/meetready-banner-10x3-qr-2x.png',
    pngSizes: [
      { key: '1x', label: '1x (1200×360)', width: 1200, height: 360 },
      { key: '2x', label: '2x Print (2400×720)', width: 2400, height: 720 },
      { key: '4x', label: '4x Mega (4800×1440)', width: 4800, height: 1440 },
    ],
    recommendedFor: 'Invitational fences, clinic backdrop, 10x10 canopy valances',
    minPhysicalSpec: '13oz 70/30 matte wind-slit mesh vinyl · #2 brass grommets every 24"',
    svgMarkup: buildBanner10x3QrSvg(),
  },
  {
    id: 'meetready-og-1200x630',
    title: 'Social & OpenGraph Banner (1200×630)',
    subtitle: 'Break-Lane M + Every mark. Every mile. + live Stopwatch & Field UI proof',
    category: 'WORDMARK_AND_SOCIAL',
    width: 1200,
    height: 630,
    viewBox: '0 0 1200 630',
    svgPath: '/brand/meetready-og-1200x630.svg',
    staticPngPath: '/brand/meetready-og-1200x630.png',
    pngSizes: [
      { key: '1x', label: '1x (1200×630)', width: 1200, height: 630 },
      { key: '2x', label: '2x (2400×1260)', width: 2400, height: 1260 },
      { key: '4x', label: '4x (3600×1890)', width: 3600, height: 1890 },
    ],
    recommendedFor: 'OpenGraph link previews, paid social cards, coaching clinic title slides',
    minPhysicalSpec: '1.91:1 social aspect · powers meetready.app meta og:image',
    svgMarkup: buildSocialOgBannerSvg(),
  },
];

// =============================================================================
// Surface Stress-Tester Matrix
// =============================================================================
export const BRAND_SURFACES: Array<{
  id: BrandSurfaceId;
  label: string;
  shortLabel: string;
  swatchHex: string;
  description: string;
}> = [
  {
    id: 'auto',
    label: 'Optimal Surface (Auto)',
    shortLabel: 'Auto (Optimal)',
    swatchHex: '#B83A24',
    description: 'Pairs each mark with its intended Stadium Chalk or Track Asphalt background',
  },
  {
    id: 'obsidian',
    label: 'Track Asphalt Stage',
    shortLabel: 'Asphalt',
    swatchHex: '#121413',
    description: 'Night trackside / dark cockpit (#121413)',
  },
  {
    id: 'chalk',
    label: 'Stadium Chalk Stage',
    shortLabel: 'Chalk',
    swatchHex: '#F6F3EC',
    description: 'Daylight workspace stage (#F6F3EC)',
  },
  {
    id: 'paper',
    label: 'Matte White Card',
    shortLabel: 'Paper',
    swatchHex: '#FFFFFF',
    description: 'White banner, slide deck, or print sheet (#FFFFFF)',
  },
  {
    id: 'volt',
    label: 'Starter Volt Flood',
    shortLabel: 'Volt',
    swatchHex: '#D8FF2A',
    description: 'High-visibility #D8FF2A trigger & flood accent',
  },
  {
    id: 'photo-sunlit',
    label: 'Sunlit Track Photo',
    shortLabel: 'Sun Photo',
    swatchHex: '#E2D4C0',
    description: 'Midday glare & red/tan track surface simulation',
  },
  {
    id: 'photo-night',
    label: 'Floodlit Night Photo',
    shortLabel: 'Night Photo',
    swatchHex: '#121413',
    description: 'Stadium floodlights under dusk/night photography',
  },
  {
    id: 'bw-copier',
    label: '600-DPI B&W Copier',
    shortLabel: 'B&W Copier',
    swatchHex: '#EAEAEA',
    description: 'Office monochrome laser heat sheets & QR posters',
  },
];

const DARK_FIRST_IDS = new Set([
  'meetready-lockup-dark',
  'meetready-stacked-dark',
  'meetready-1ink-stencil-white',
  'meetready-1ink-stencil-volt',
  'meetready-gauge-symbol-dark',
  'meetready-gauge-symbol-1ink-white',
  'meetready-wordmark-dark',
]);

const LIGHT_FIRST_IDS = new Set([
  'meetready-lockup-light',
  'meetready-stacked-light',
  'meetready-1ink-stencil',
  'meetready-gauge-symbol-light',
  'meetready-gauge-symbol-1ink-black',
  'meetready-wordmark-light',
]);

const SELF_FRAMED_IDS = new Set([
  'meetready-sticker-diecut',
  'meetready-sticker-crest',
  'meetready-sticker-bib',
  'meetready-sticker-stopwatch',
  'meetready-sticker-xc-arrow',
  'meetready-sticker-track-oval',
  'meetready-sticker-xc-crest',
  'meetready-sticker-mark-diecut',
  'meetready-icon-tile-dark',
  'meetready-icon-tile-light',
  'meetready-icon-square-fullbleed',
  'meetready-merch-tee-back',
  'meetready-banner-10x3-qr',
  'meetready-og-1200x630',
]);

export function resolveEffectiveSurfaceForAsset(
  assetId: string,
  surface: BrandSurfaceId,
  isDarkTheme: boolean
): Exclude<BrandSurfaceId, 'auto'> {
  if (surface !== 'auto') return surface;
  if (DARK_FIRST_IDS.has(assetId)) return 'obsidian';
  if (LIGHT_FIRST_IDS.has(assetId)) return 'chalk';
  if (assetId === 'meetready-icon-tile-dark' || assetId === 'meetready-icon-square-fullbleed') {
    return isDarkTheme ? 'obsidian' : 'chalk';
  }
  return isDarkTheme ? 'obsidian' : 'chalk';
}

export function evaluateAssetOnBackdrop(
  asset: BrandAssetDefinition,
  surface: BrandSurfaceId
): BrandSurfaceLegality {
  const id = asset.id;

  if (surface === 'auto') {
    return {
      status: 'RECOMMENDED',
      badgeLabel: asset.isOneInkKnockout ? 'Knockout Ready' : 'Native Pairing',
      rationale: asset.recommendedFor,
    };
  }

  if (SELF_FRAMED_IDS.has(id)) {
    if (
      surface === 'obsidian' &&
      (id === 'meetready-icon-tile-dark' ||
        id === 'meetready-icon-square-fullbleed' ||
        id === 'meetready-sticker-diecut')
    ) {
      return {
        status: 'RECOMMENDED',
        badgeLabel: 'Recommended',
        rationale: 'Self-cased Mondo Clay & Asphalt framing keeps sharp definition over dark backdrops.',
      };
    }
    if (surface === 'bw-copier' && id !== 'meetready-icon-tile-light') {
      return {
        status: 'CAUTION',
        badgeLabel: 'B&W Toner',
        rationale: 'Dark self-cased fill prints solid black; prefer 1-Ink Asphalt for toner efficiency.',
      };
    }
    if (surface === 'photo-sunlit' || surface === 'photo-night') {
      return {
        status: 'RECOMMENDED',
        badgeLabel: 'Recommended',
        rationale: 'Built-in container preserves >15:1 legibility across complex photography.',
      };
    }
    return {
      status: 'RECOMMENDED',
      badgeLabel: 'Self-Framed',
      rationale: 'Carries its own container background so contrast never collapses.',
    };
  }

  if (id === 'meetready-watermark-4lane') {
    if (surface === 'bw-copier') {
      return {
        status: 'CAUTION',
        badgeLabel: 'Monochrome',
        rationale: 'Convert Mondo Clay lane to 40% black halftone on monochrome laser printers.',
      };
    }
    return {
      status: 'RECOMMENDED',
      badgeLabel: 'Recommended',
      rationale: 'Keep at 4%–14% opacity behind telemetry or slide headers.',
    };
  }

  if (DARK_FIRST_IDS.has(id)) {
    if (surface === 'obsidian' || surface === 'photo-night') {
      return {
        status: 'RECOMMENDED',
        badgeLabel: 'Recommended',
        rationale:
          id === 'meetready-1ink-stencil-white' || id === 'meetready-gauge-symbol-1ink-white'
            ? 'Crisp reversed white silhouette pops cleanly on dark textiles & floodlit stills.'
            : 'Tuned for Track Asphalt & dark floodlit tracks with zero halation.',
      };
    }
    if (surface === 'chalk' || surface === 'paper' || surface === 'volt') {
      return {
        status: 'AVOID',
        badgeLabel: 'Avoid Here',
        rationale: 'White/Volt strokes vanish on bright grounds — switch to Light Stage or 1-Ink Asphalt.',
      };
    }
    if (surface === 'bw-copier') {
      return {
        status: 'AVOID',
        badgeLabel: 'Avoid on Copier',
        rationale: 'White or electric Volt washes out to invisible pale grey on B&W toner.',
      };
    }
    return {
      status: 'CAUTION',
      badgeLabel: 'Glare Check',
      rationale: 'For sunlit concrete photos, use the self-cased Die-Cut Badge Pill instead.',
    };
  }

  if (LIGHT_FIRST_IDS.has(id)) {
    if (surface === 'chalk' || surface === 'paper' || surface === 'volt') {
      if (
        surface === 'volt' &&
        id !== 'meetready-1ink-stencil' &&
        id !== 'meetready-gauge-symbol-1ink-black'
      ) {
        return {
          status: 'CAUTION',
          badgeLabel: 'Use 1-Ink Black',
          rationale: 'Mondo Clay accents lose separation on Starter Volt; 1-Ink Asphalt hits >15:1 contrast.',
        };
      }
      return {
        status: 'RECOMMENDED',
        badgeLabel: 'Recommended',
        rationale:
          asset.isOneInkKnockout
            ? 'True boolean-knockout black stays razor-sharp at 600 DPI and on bright fabrics.'
            : 'High-contrast Track Asphalt & Mondo Clay pass WCAG AA on chalk and paper.',
      };
    }
    if (surface === 'bw-copier') {
      if (asset.isOneInkKnockout) {
        return {
          status: 'RECOMMENDED',
          badgeLabel: 'Copier Gold Standard',
          rationale: 'Zero halftone gradients or grey drop-out — built for B&W heat sheets.',
        };
      }
      return {
        status: 'CAUTION',
        badgeLabel: 'Toner Check',
        rationale: 'Mondo Clay dithers lightly in grayscale; 1-Ink Asphalt yields sharpest copy.',
      };
    }
    if (surface === 'obsidian' || surface === 'photo-night') {
      return {
        status: 'AVOID',
        badgeLabel: 'Avoid Here',
        rationale: 'Dark Track Asphalt inks sink into dark backgrounds — switch to Dark Stage or White.',
      };
    }
    return {
      status: 'CAUTION',
      badgeLabel: 'Check Shadows',
      rationale: 'Use only over bright highlights; Die-Cut Pill guarantees photo contrast.',
    };
  }

  return {
    status: 'RECOMMENDED',
    badgeLabel: 'Recommended',
    rationale: 'Ready for digital and print production.',
  };
}

// =============================================================================
// Live Team × MeetReady Co-Branding Lockup SVG Builder
// =============================================================================
export interface TeamCobrandSvgOptions {
  shortName: string;
  monogram: string;
  primaryHex: string;
  secondaryHex: string;
  variant: 'light' | 'dark' | '1ink-black' | '1ink-white';
}

export function buildTeamCobrandLockupSvg(opts: TeamCobrandSvgOptions): string {
  const palette = computeAccessibleTeamPalette(opts.primaryHex, opts.secondaryHex);
  const rawName = (opts.shortName || 'VARSITY XC').trim().slice(0, 22) || 'VARSITY XC';
  const rawMono = (opts.monogram || 'VX').trim().toUpperCase().slice(0, 3) || 'VX';
  const cleanName = escapeTextForSafeAttr(rawName);
  const cleanMono = escapeTextForSafeAttr(rawMono);

  // Measure approximate name block width cleanly in Helvetica/Plus Jakarta Sans caps (bold 30px)
  const nameWidth = Math.max(96, Math.round(rawName.length * 18.5 + 16));
  const crestX = 8;
  const crestSize = 72;
  const nameX = crestX + crestSize + 20;
  const xMarkX = nameX + nameWidth + 14;
  const lockupX = xMarkX + 34;
  const totalWidth = lockupX + 472 + 12;

  const isOneInk = opts.variant === '1ink-black' || opts.variant === '1ink-white';
  const monoInk = opts.variant === '1ink-white' ? '#FFFFFF' : '#121413';

  const gradId = `meetready-grad-cobrand-${opts.variant}`;

  let crestMarkup = '';
  let nameColor = monoInk;
  let crossColor = monoInk;
  let threshMarkup = '';

  if (isOneInk) {
    crestMarkup = [
      `<rect x="${crestX + 2}" y="26" width="${crestSize - 4}" height="${crestSize - 4}" rx="18" fill="none" stroke="${monoInk}" stroke-width="5"/>`,
      `<text x="${crestX + crestSize / 2}" y="71" text-anchor="middle" fill="${monoInk}" font-family="'Archivo', -apple-system, sans-serif" font-size="26" font-weight="800" letter-spacing="-0.5">${cleanMono}</text>`,
    ].join('');
    threshMarkup = [
      `<g transform="translate(${lockupX}, 0)">`,
      buildBreakLaneMSymbolInnerSvg(monoInk, monoInk, 'translate(6, 5) scale(0.94)'),
      buildMeetReadyWordmarkInnerSvg(monoInk, monoInk, 'translate(135, 54)'),
      `</g>`,
    ].join('');
  } else {
    const isDark = opts.variant === 'dark';
    const accent = isDark ? palette.primaryOnDark : palette.primaryOnLight;
    const secondary = isDark ? palette.secondaryOnDark : palette.secondaryOnLight;
    const onPrimary = isDark ? palette.textOnPrimaryDark : palette.textOnPrimaryLight;
    const slatePine = isDark ? '#F6F3EC' : '#121413';
    const inkColor = isDark ? '#F6F3EC' : '#121413';
    nameColor = inkColor;
    crossColor = isDark ? '#A39E93' : '#57544D';

    crestMarkup = [
      `<defs><linearGradient id="${gradId}-crest" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${accent}"/><stop offset="100%" stop-color="${secondary}"/></linearGradient></defs>`,
      `<rect x="${crestX}" y="24" width="${crestSize}" height="${crestSize}" rx="18" fill="url(#${gradId}-crest)" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>`,
      `<text x="${crestX + crestSize / 2}" y="70" text-anchor="middle" fill="${onPrimary}" font-family="'Archivo', -apple-system, sans-serif" font-size="27" font-weight="800" letter-spacing="-0.5">${cleanMono}</text>`,
    ].join('');

    threshMarkup = [
      `<g transform="translate(${lockupX}, 0)">`,
      buildBreakLaneMSymbolInnerSvg(slatePine, accent, 'translate(6, 5) scale(0.94)'),
      buildMeetReadyWordmarkInnerSvg(inkColor, accent, 'translate(135, 54)'),
      `</g>`,
    ].join('');
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} 124" width="${totalWidth}" height="124" fill="none">`,
    crestMarkup,
    `<text x="${nameX}" y="72" fill="${nameColor}" font-family="'Archivo', -apple-system, sans-serif" font-size="30" font-weight="800" letter-spacing="-0.7">${cleanName}</text>`,
    `<text x="${xMarkX}" y="71" fill="${crossColor}" font-family="'Archivo', -apple-system, sans-serif" font-size="26" font-weight="500">×</text>`,
    threshMarkup,
    `</svg>`,
  ].join('');
}

// =============================================================================
// Client-Side PNG Rasterizer & fflate Brand Kit ZIP Exporter
// =============================================================================
export async function rasterizeSvgToPngBlob(
  svgMarkup: string,
  widthPx: number,
  heightPx: number
): Promise<Blob> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Canvas PNG rasterization requires a browser DOM environment.');
  }
  const sizedSvg = svgMarkup.replace(
    '<svg ',
    `<svg width="${widthPx}" height="${heightPx}" `
  );
  const svgBlob = new Blob([sizedSvg], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode SVG vector for PNG export.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to acquire 2D canvas context.');
    }
    ctx.clearRect(0, 0, widthPx, heightPx);
    ctx.drawImage(img, 0, 0, widthPx, heightPx);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas PNG encoding returned null.'));
      }, 'image/png');
    });
    return pngBlob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildDesignTokensExportJson(): string {
  const light = getThreshThemePalette(false);
  const dark = getThreshThemePalette(true);
  return JSON.stringify(
    {
      name: 'MeetReady',
      direction: 'Mondo Clay & Stadium Chalk (Concept A · Velocity Chevron M)',
      budgetRule: { neutralPercent: 80, structuralAccentPercent: 15, starterVoltMaxPercent: 5 },
      architecture: {
        light: {
          stageCanvas: light.canvasBg,
          cardSurface: light.cardBg,
          recessedWell: light.insetBg,
          mondoClay: '#B83A24',
          infieldPine: '#1E4D36',
          starterVolt: '#D8FF2A',
          trackAsphalt: '#121413',
          textPrimary: light.textPrimary,
          textSecondary: light.textSecondary,
          textMuted: light.textMuted,
        },
        dark: {
          stageCanvas: dark.canvasBg,
          cardSurface: dark.cardBg,
          recessedWell: dark.insetBg,
          mondoClay: '#E05238',
          infieldPine: '#2F7A55',
          starterVolt: '#D8FF2A',
          stadiumChalk: '#F6F3EC',
          textPrimary: dark.textPrimary,
          textSecondary: dark.textSecondary,
          textMuted: dark.textMuted,
        },
      },
      sacredPhysiology: {
        lockedAgainstCoBranding: true,
        zones: {
          Z1_CoolMist: light.zones[0],
          Z2_AerobicTeal: light.zones[1],
          Z3_Ochre: light.zones[2],
          Z4_ThreshVermilion: light.zones[3],
          Z5_Crimson: light.zones[4],
          Z6_DeepViolet: light.zones[5],
        },
        banisterPmc: {
          light: {
            ctl: light.ctlCyan,
            atl: light.atlRose,
            tsbOptimal: light.tsbOptimalEmerald,
            tsbFresh: light.tsbFreshSky,
            tsbGrey: light.tsbGreyAmber,
            tsbOverreach: light.tsbOverreachRed,
          },
          dark: {
            ctl: dark.ctlCyan,
            atl: dark.atlRose,
            tsbOptimal: dark.tsbOptimalEmerald,
            tsbFresh: dark.tsbFreshSky,
            tsbGrey: dark.tsbGreyAmber,
            tsbOverreach: dark.tsbOverreachRed,
          },
        },
      },
      partnerIsolation: {
        stravaCtaBg: '#C23800',
        stravaCtaHover: '#A83000',
        stravaTextOnCta: '#FFFFFF',
      },
      typography: {
        display: 'Barlow Condensed',
        body: 'Archivo',
        telemetryMono: 'JetBrains Mono',
        minFontRem: 0.6875,
        minFontPx: 11,
      },
    },
    null,
    2
  );
}

export const BRAND_KIT_README_MD = `# MeetReady Official Brand Kit & Permissions

- **Canonical Name:** MeetReady (CamelCase \`MeetReady\` in running copy; domain \`https://meetready.app\`).
- **Canonical Positioning:** MeetReady — Every mark. Every mile. Meet ready. (Track, Field & Cross Country Team Platform).
- **Production Ink System (Flat 2-Ink, Zero Gradients):**
  - Mondo Clay \`#B83A24\` (Light Accent / Hero Field): PMS 7621 C · Madeira #1839.
  - Starter Volt \`#D8FF2A\` (Dark Right Peak & Primary CTAs): PMS 809 C fluorescent plastisol over flash-cured white underbase · Madeira #1902.
  - Track Asphalt \`#121413\`: PMS Black 6 C · Madeira #1800.
  - Stadium Chalk \`#F6F3EC\`: Warm Off-White · Madeira #1801.
- **Included Vectors (\`/svg/\`):** Primary & Stacked Dark/Light Velocity Chevron M lockups (outlined <path> zero <text>), True Compound-Path 1-Ink Stencils, Velocity Chevron M Emblems, Circular Varsity Crest Sticker, Tyvek Meet Bib #1 + QR Sticker, Chrono Stopwatch Seal Sticker, XC Trailhead Course Arrow Sticker, 6-Lane Track Oval Sticker, XC Trail Crest Sticker, 2.5" 4-Lane Compact Mark Sticker, 2-Ink Tee Back (BUILT FOR MEET DAY. / RUN. JUMP. THROW. MEET READY.), 10ft × 3ft QR Trackside Banner, Full-Bleed App Icons, and 1200×630 OpenGraph Card.
- **Usage & Print Policy:**
  - **Permitted:** Unmodified editorial coverage, podcasts, race meet heat sheets & programs, API partner directories, and active team tent banners, warm-ups, & roster posters using \`Team × MeetReady\` co-branding (following NFHS/NCAA competition uniform area limits <= 2.25 sq in on race singlets without implied institutional sponsorship).
  - **Prohibited:** Commercial merchandise resale, altering mark/wordmark proportions, using retired legacy brand names in public copy, adding gradients to embroidery files, or recoding Z1–Z6 / Banister CTL-ATL-TSB physiology colors.
`;

export async function buildBrandKitZipUint8Array(
  extraPngEntries: Record<string, Uint8Array> = {}
): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import('fflate');
  const files: Record<string, Uint8Array> = {
    'BRAND_USAGE_AND_PERMISSIONS.md': strToU8(BRAND_KIT_README_MD),
    'tokens/meetready-design-tokens.json': strToU8(buildDesignTokensExportJson()),
  };

  for (const asset of BRAND_ASSET_CATALOG) {
    files[`svg/${asset.id}.svg`] = strToU8(asset.svgMarkup);
  }

  for (const [entryName, bytes] of Object.entries(extraPngEntries)) {
    files[`png/${entryName}`] = bytes;
  }

  return zipSync(files, { level: 6 });
}
