#!/usr/bin/env node
/**
 * Deterministic MeetReady Q1 2027 GTM Marketing & OG Asset Generator.
 * Renders crisp editorial HTML/SVG templates via Playwright into exact-dimension PNGs,
 * using real MeetReady brand photography, Haute Horlogerie 5-tier SVG heraldic medals,
 * and scannable stadium-sun QR matrices (#121413 on #FFFFFF quiet zone).
 *
 * Usage: node scripts/generateGtmMarketingAssets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { generateQrMatrix } from '../src/utils/qrCodeSvg.ts';

const ROOT = process.cwd();
const OUT_GTM = path.join(ROOT, 'docs', 'gtm', 'assets');
const OUT_PUBLIC_GTM = path.join(ROOT, 'public', 'media', 'gtm');
const OUT_BRAND = path.join(ROOT, 'public', 'brand');

fs.mkdirSync(OUT_GTM, { recursive: true });
fs.mkdirSync(OUT_PUBLIC_GTM, { recursive: true });
fs.mkdirSync(OUT_BRAND, { recursive: true });

function readAsDataUrl(relPath, mime = 'image/webp') {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return '';
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
}

const PHOTO_TRACK_DARK = readAsDataUrl('public/media/p2/ad-night-scene-1920.webp');
const PHOTO_TRACK_DAY = readAsDataUrl('public/media/p2/home-track-scene-1920.webp');
const PHOTO_CHAMPS = readAsDataUrl('public/media/p2/home-championship-scene-1920.webp');

function qrSvg(url, size = 160, quiet = 3) {
  const mat = generateQrMatrix(url);
  const n = mat.length;
  const total = n + quiet * 2;
  let rects = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) {
        rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#121413"/>`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#FFFFFF"/>${rects}</svg>`;
}

const BRAND_MARK_SVG = (rightHex = '#B83A24', leftHex = '#F6F3EC', size = 34) => `
<svg width="${size}" height="${size}" viewBox="0 0 128 128" fill="none" aria-hidden="true">
  <path d="M 6 106 L 34 22 L 52 22 L 60.5 47.5 L 51 76 L 43 52 L 25 106 Z" fill="${leftHex}" fill-rule="evenodd" clip-rule="evenodd"/>
  <path d="M 48 106 L 76 22 L 94 22 L 122 106 L 103 106 L 85 52 L 67 106 Z" fill="${rightHex}" fill-rule="evenodd" clip-rule="evenodd"/>
</svg>`;

const LOCKUP = (rightHex = '#B83A24', textHex = '#F6F3EC', size = 30) => `
<div style="display:inline-flex;align-items:center;gap:${Math.round(size * 0.28)}px;">
  ${BRAND_MARK_SVG(rightHex, textHex, size)}
  <span style="font-family:'Archivo',sans-serif;font-weight:800;font-size:${Math.round(size * 0.86)}px;letter-spacing:-0.03em;color:${textHex};line-height:1;">MeetReady</span>
</div>`;

const TRACK_ARCS_SVG = (stroke = 'rgba(246,243,236,0.16)') => `
<svg viewBox="0 0 600 420" fill="none" style="position:absolute;right:-90px;top:110px;width:580px;height:400px;pointer-events:none;">
  ${[0, 1, 2, 3, 4, 5]
    .map(
      (i) =>
        `<path d="M 0 ${70 + i * 24} H 360 A ${140 - i * 24} ${140 - i * 24} 0 0 1 360 ${350 - i * 24} H 0" stroke="${stroke}" stroke-width="${i === 0 ? 3 : 1.5}"/>`
    )
    .join('')}
  <line x1="250" y1="68" x2="250" y2="190" stroke="rgba(216,255,42,0.7)" stroke-width="5"/>
</svg>`;

/**
 * High-craft Haute Horlogerie 5-Tier Heraldic Crest SVG for marketing cards.
 * Tiers: 1 Satin Steel, 2 Rhodium Silver, 3 18K Gold, 4 Bi-Metal Platinum, 5 Black PVD Obsidian Volt
 */
function medalSvg({ tier = 1, motif = 'trophy', size = 112, accent = '#D8FF2A', label = '' }) {
  const uid = `m_${tier}_${motif}_${size}_${Math.random().toString(36).slice(2, 6)}`;
  const palettes = {
    1: { rim1: '#D9DFE4', rim2: '#7F8A94', face1: '#23282D', face2: '#131618', filet: '#9CA6AF', glyph: '#F6F3EC', roman: '', wing: false },
    2: { rim1: '#F4F6F8', rim2: '#8F9AA4', face1: '#1E252B', face2: '#101417', filet: '#DCE3E9', glyph: '#FFFFFF', roman: 'II', wing: false },
    3: { rim1: '#F7DF9B', rim2: '#B8892E', face1: '#292213', face2: '#13100A', filet: '#F2D078', glyph: '#F8E3A3', roman: 'III', wing: true },
    4: { rim1: '#F4F6F8', rim2: '#9BA5B0', face1: '#1B222A', face2: '#0E1216', filet: '#E8C56E', glyph: '#F6F3EC', roman: 'IV', wing: true },
    5: { rim1: '#F4D27A', rim2: '#9E7321', face1: '#151817', face2: '#090B0A', filet: '#D8FF2A', glyph: '#D8FF2A', roman: 'V', wing: true },
  };
  const p = palettes[tier] || palettes[1];
  const glyphMap = {
    trophy: `<path d="M40 34H60V46C60 52 55.5 57 50 57C44.5 57 40 52 40 46V34Z" fill="none" stroke="${p.glyph}" stroke-width="3.2" stroke-linejoin="round"/><path d="M40 38H33C33 45 36.5 48 41 48M60 38H67C67 45 63.5 48 59 48" fill="none" stroke="${p.glyph}" stroke-width="2.6" stroke-linecap="round"/><path d="M50 57V66M42 66H58" stroke="${p.glyph}" stroke-width="3.2" stroke-linecap="round"/>`,
    oval: `<rect x="31" y="37" width="38" height="24" rx="12" fill="none" stroke="${p.glyph}" stroke-width="3.2"/><rect x="37" y="42.5" width="26" height="13" rx="6.5" fill="none" stroke="${accent}" stroke-width="1.8" opacity="0.9"/>`,
    sun: `<circle cx="50" cy="52" r="9" fill="none" stroke="${p.glyph}" stroke-width="3"/><path d="M32 60H68M50 32V38M37 38L41 42M63 38L59 42M31 50H36M64 50H69" stroke="${p.glyph}" stroke-width="2.6" stroke-linecap="round"/>`,
    peak: `<path d="M29 63L45 37L54 51L60 43L71 63H29Z" fill="none" stroke="${p.glyph}" stroke-width="3" stroke-linejoin="round"/><path d="M41 45L45 48L49 44" stroke="${accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    bolt: `<path d="M54 29L35 53H49L46 71L65 47H51L54 29Z" fill="${p.glyph}"/>`,
  };
  const wings = p.wing
    ? `<g fill="url(#${uid}_rim)" opacity="0.95">
        <polygon points="10,36 22,32 22,38 10,41"/>
        <polygon points="6,46 21,43 21,49 8,51"/>
        <polygon points="12,56 22,54 22,60 14,61"/>
        <polygon points="90,36 78,32 78,38 90,41"/>
        <polygon points="94,46 79,43 79,49 92,51"/>
        <polygon points="88,56 78,54 78,60 86,61"/>
      </g>`
    : '';
  const body =
    tier === 1
      ? `<circle cx="50" cy="50" r="32" fill="url(#${uid}_rim)"/><circle cx="50" cy="50" r="26.5" fill="url(#${uid}_face)" stroke="${p.filet}" stroke-width="1.2"/>`
      : `<path d="M50 12L80 23V51C80 70 67 82 50 89C33 82 20 70 20 51V23L50 12Z" fill="url(#${uid}_rim)"/><path d="M50 18L74 27V50C74 66 63.5 76.5 50 82.5C36.5 76.5 26 66 26 50V27L50 18Z" fill="url(#${uid}_face)" stroke="${p.filet}" stroke-width="${tier === 5 ? 1.9 : 1.3}"/>`;
  const romanBadge = p.roman
    ? `<rect x="37" y="75" width="26" height="15" rx="4" fill="#121413" stroke="${p.filet}" stroke-width="1.4"/><text x="50" y="86.2" text-anchor="middle" font-family="'JetBrains Mono',monospace" font-weight="800" font-size="9.5" fill="${tier === 5 ? '#D8FF2A' : p.filet}">${p.roman}</text>`
    : '';
  const star =
    tier >= 4
      ? `<path d="M50 4L52.2 10.5L58.8 12.6L52.2 14.7L50 21.2L47.8 14.7L41.2 12.6L47.8 10.5Z" fill="${tier === 5 ? '#D8FF2A' : '#FFFFFF'}"/>`
      : '';
  return `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
    <svg width="${size}" height="${size}" viewBox="0 0 100 100" fill="none">
      <defs>
        <linearGradient id="${uid}_rim" x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="${p.rim1}"/>
          <stop offset="50%" stop-color="${p.rim2}"/>
          <stop offset="100%" stop-color="${p.rim1}"/>
        </linearGradient>
        <radialGradient id="${uid}_face" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stop-color="${p.face1}"/>
          <stop offset="100%" stop-color="${p.face2}"/>
        </radialGradient>
      </defs>
      ${wings}
      ${body}
      ${glyphMap[motif] || glyphMap.trophy}
      ${star}
      ${romanBadge}
    </svg>
    ${label ? `<span style="font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#F6F3EC;">${label}</span>` : ''}
  </div>`;
}

function pageShell(w, h, bg, innerHtml, topBarColor = '#D8FF2A') {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;700;800&family=Barlow+Condensed:wght@700;800;900&family=JetBrains+Mono:wght@600;700;800&display=swap" rel="stylesheet"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${w}px; height: ${h}px; overflow: hidden; background: ${bg}; font-family: 'Archivo', sans-serif; color: #F6F3EC; -webkit-font-smoothing: antialiased; }
  .display { font-family: 'Barlow Condensed', 'Archivo', sans-serif; text-transform: uppercase; letter-spacing: -0.015em; line-height: 0.9; font-weight: 800; }
  .mono { font-family: 'JetBrains Mono', ui-monospace, monospace; font-variant-numeric: tabular-nums; }
  .topbar { position: absolute; top: 0; left: 0; right: 0; height: ${Math.max(8, Math.round(h * 0.008))}px; background: ${topBarColor}; z-index: 30; }
</style>
</head>
<body>
  <div class="topbar"></div>
  <div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;">
    ${innerHtml}
  </div>
</body>
</html>`;
}

const SLIDE_BADGE = (txt, color = '#D8FF2A', border = 'rgba(216,255,42,0.5)') =>
  `<div class="mono" style="display:inline-flex;align-items:center;padding:9px 16px;border-radius:8px;border:1.5px solid ${border};color:${color};font-size:15px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">${txt}</div>`;

const CTA_PILL = (txt, bg = '#D8FF2A', fg = '#121413') =>
  `<div class="mono" style="display:inline-flex;align-items:center;padding:12px 22px;border-radius:8px;background:${bg};color:${fg};font-size:16px;font-weight:800;letter-spacing:0.04em;text-transform:uppercase;">${txt}</div>`;

// Build all asset specs
function buildSpecs() {
  const specs = [];

  // ── 1. ig-carousel-solo-01.png (1080x1350) ─────────────────────────
  specs.push({
    file: 'ig-carousel-solo-01.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#121413',
      `
      <img src="${PHOTO_TRACK_DARK}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.28;filter:saturate(0.75);"/>
      <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(18,20,19,0.88) 0%,rgba(18,20,19,0.72) 45%,rgba(18,20,19,0.96) 100%);"></div>
      <div style="position:relative;z-index:2;height:100%;padding:68px 72px 64px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 34)}
          ${SLIDE_BADGE('01 / 05 · INDIVIDUAL')}
        </div>
        <div style="max-width:900px;">
          <div class="display" style="font-size:122px;color:#F6F3EC;">
            FREE FOREVER.<br/>
            <span style="color:#D8FF2A;">BETTER THAN PAID</span><br/>
            RUNNING APPS.
          </div>
          <p style="margin-top:34px;font-size:31px;line-height:1.38;color:#DDD7CB;max-width:780px;font-weight:500;">
            Fitness &amp; freshness trends, 112 evolving metallic medals, 9:16 PR share cards, hometown street explorer, and private training pods.
          </p>
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.18);padding-top:28px;display:flex;align-items:center;justify-content:space-between;">
          <div style="font-size:22px;font-weight:700;color:#F6F3EC;">
            <span style="color:#D8FF2A;">Always Free</span> · Zero Ads · Strava &amp; Watch Sync
          </div>
          ${CTA_PILL('SWIPE →')}
        </div>
      </div>`
    ),
  });

  // ── 2. ig-carousel-solo-02.png (1080x1350) ─────────────────────────
  specs.push({
    file: 'ig-carousel-solo-02.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#121413',
      `
      <div style="position:relative;height:100%;padding:68px 72px 64px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 34)}
          ${SLIDE_BADGE('02 / 05 · FITNESS & LOAD')}
        </div>
        <div>
          <div class="display" style="font-size:94px;color:#F6F3EC;">
            FITNESS, FRESHNESS<br/>
            <span style="color:#D8FF2A;">&amp; BONE IMPACT</span><br/>
            IN ONE COCKPIT.
          </div>
          <p style="margin-top:22px;font-size:27px;line-height:1.38;color:#C9C4B8;max-width:820px;">
            Track aerobic CTL, Form (TSB), ramp bars, and a 7-day orthopedic impact guardrail so you catch shin splints before they sideline you.
          </p>
        </div>
        <div style="background:#191C1A;border:1.5px solid rgba(246,243,236,0.14);border-radius:20px;padding:34px 36px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:22px;">
            <span class="mono" style="font-size:16px;font-weight:800;color:#D8FF2A;letter-spacing:0.06em;">CARDIO CTL / FORM + 7D IMPACT</span>
            <span class="mono" style="padding:7px 14px;border-radius:6px;background:rgba(184,58,36,0.34);color:#FCA5A5;font-size:15px;font-weight:800;">1.92x IMPACT SPIKE</span>
          </div>
          <svg viewBox="0 0 860 280" style="width:100%;height:auto;display:block;">
            <g stroke="rgba(246,243,236,0.1)" stroke-width="1">
              <line x1="0" y1="45" x2="860" y2="45"/><line x1="0" y1="115" x2="860" y2="115"/><line x1="0" y1="185" x2="860" y2="185"/><line x1="0" y1="245" x2="860" y2="245"/>
            </g>
            ${[36,68,52,84,42,96,112,78,128,90,64,138,154,116,88,162,130,104,174,148].map((h, i) => `<rect x="${20 + i * 42}" y="${245 - h}" width="22" height="${h}" rx="3" fill="${i > 15 ? 'rgba(240,122,101,0.45)' : 'rgba(52,211,153,0.22)'}"/>`).join('')}
            <rect x="540" y="18" width="320" height="62" rx="8" fill="rgba(184,58,36,0.22)"/>
            <text x="560" y="56" fill="#FCA5A5" font-family="'JetBrains Mono',monospace" font-size="18" font-weight="700">GUARDRAIL (&gt;1.6x)</text>
            <path d="M 10 210 C 190 198, 390 170, 560 148 C 680 132, 765 120, 850 112" stroke="#34D399" stroke-width="5" fill="none"/>
            <path d="M 10 172 C 180 156, 370 184, 560 158 C 680 144, 770 138, 850 148" stroke="#D8FF2A" stroke-width="3.5" stroke-dasharray="9 6" fill="none"/>
            <path d="M 10 226 C 210 218, 390 202, 535 170 C 610 140, 670 68, 745 50 C 795 38, 825 60, 850 56" stroke="#F07A65" stroke-width="6.5" fill="none"/>
            <circle cx="745" cy="50" r="10" fill="#B83A24" stroke="#F6F3EC" stroke-width="3.5"/>
          </svg>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:24px;">
            <div style="background:#111312;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:16px 20px;">
              <div class="mono" style="font-size:13px;color:#A39E93;">FITNESS CTL</div>
              <div class="mono" style="font-size:34px;font-weight:800;color:#34D399;margin-top:4px;">64</div>
            </div>
            <div style="background:#111312;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:16px 20px;">
              <div class="mono" style="font-size:13px;color:#A39E93;">FORM / TSB</div>
              <div class="mono" style="font-size:34px;font-weight:800;color:#D8FF2A;margin-top:4px;">+4</div>
            </div>
            <div style="background:#111312;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:16px 20px;">
              <div class="mono" style="font-size:13px;color:#A39E93;">7D IMPACT</div>
              <div class="mono" style="font-size:34px;font-weight:800;color:#FCA5A5;margin-top:4px;">1.92x</div>
            </div>
          </div>
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.18);padding-top:26px;display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:21px;color:#C9C4B8;">Plus All-Time vs. YTD age-graded PRs across 13+ distances</span>
          <span class="mono" style="font-size:17px;font-weight:800;color:#D8FF2A;">NEXT: 112 BADGES →</span>
        </div>
      </div>`
    ),
  });

  // ── 3. ig-carousel-solo-03.png (1080x1350) ─────────────────────────
  specs.push({
    file: 'ig-carousel-solo-03.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#121413',
      `
      <div style="position:absolute;right:-120px;top:360px;width:540px;height:540px;border-radius:50%;background:radial-gradient(circle,rgba(216,255,42,0.16) 0%,transparent 70%);pointer-events:none;"></div>
      <div style="position:relative;height:100%;padding:68px 72px 64px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 34)}
          ${SLIDE_BADGE('03 / 05 · BADGES 2.2')}
        </div>
        <div>
          <div class="display" style="font-size:98px;color:#F6F3EC;">
            112 CRAFT &amp; PR<br/>
            <span style="color:#D8FF2A;">BADGES. 5 METAL</span><br/>
            TIERS.
          </div>
          <p style="margin-top:22px;font-size:27px;line-height:1.38;color:#C9C4B8;max-width:820px;">
            Watchmaking-grade heraldic crests that evolve as you log streaks, tracks, trails, and PRs. Complete with 5-tier unlock fireworks and your Signature 4 Trophy Case.
          </p>
        </div>
        <div style="background:#181B19;border:1.5px solid rgba(246,243,236,0.14);border-radius:22px;padding:42px 24px;">
          <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;align-items:end;justify-items:center;">
            ${medalSvg({ tier: 1, motif: 'sun', size: 128, accent: '#F07A65', label: 'Base · Steel' })}
            ${medalSvg({ tier: 2, motif: 'oval', size: 136, accent: '#34D399', label: 'Silver II' })}
            ${medalSvg({ tier: 3, motif: 'peak', size: 146, accent: '#F2D078', label: 'Gold III' })}
            ${medalSvg({ tier: 4, motif: 'bolt', size: 152, accent: '#D8FF2A', label: 'Platinum IV' })}
            ${medalSvg({ tier: 5, motif: 'trophy', size: 162, accent: '#D8FF2A', label: 'Obsidian V' })}
          </div>
          <div style="margin-top:34px;padding-top:24px;border-top:1px solid rgba(255,255,255,0.1);display:flex;justify-content:space-between;align-items:center;">
            <span class="mono" style="font-size:16px;color:#A39E93;">15 HIDDEN SURPRISE MEDALS · 12 BREAKTHROUGHS &amp; PRS</span>
            <span class="mono" style="font-size:16px;font-weight:800;color:#D8FF2A;">ZERO PAY-TO-WIN</span>
          </div>
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.18);padding-top:26px;display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:21px;color:#C9C4B8;">Every badge links to the exact workout where you earned it</span>
          <span class="mono" style="font-size:17px;font-weight:800;color:#D8FF2A;">NEXT: SHARE STUDIO →</span>
        </div>
      </div>`
    ),
  });

  // ── 4. ig-carousel-solo-04.png (1080x1350) ─────────────────────────
  specs.push({
    file: 'ig-carousel-solo-04.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#121413',
      `
      <div style="position:relative;height:100%;padding:68px 72px 64px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 34)}
          ${SLIDE_BADGE('04 / 05 · EXPLORE & SHARE')}
        </div>
        <div>
          <div class="display" style="font-size:94px;color:#F6F3EC;">
            STREET EXPLORER<br/>
            <span style="color:#D8FF2A;">+ 9:16 SHARE</span><br/>
            STUDIO.
          </div>
          <p style="margin-top:20px;font-size:26px;line-height:1.38;color:#C9C4B8;max-width:820px;">
            Map every hometown street you cover, track your 52-week mosaic, and export customizable 9:16 PR cards straight to Instagram Stories.
          </p>
        </div>
        <div style="display:grid;grid-template-columns:1.25fr 0.85fr;gap:24px;align-items:stretch;">
          <div style="background:#181B19;border:1.5px solid rgba(246,243,236,0.14);border-radius:20px;padding:28px;display:flex;flex-direction:column;justify-content:space-between;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="mono" style="font-size:15px;font-weight:800;color:#34D399;">STREET LIGHT-TABLE</span>
              <span class="mono" style="font-size:14px;color:#D8FF2A;font-weight:700;">142.8 NEW MI</span>
            </div>
            <svg viewBox="0 0 480 280" style="width:100%;height:auto;margin:12px 0;">
              <g stroke="rgba(246,243,236,0.08)" stroke-width="1.2">
                <path d="M0 45H480M0 100H480M0 155H480M0 210H480M60 0V280M150 0V280M240 0V280M330 0V280M420 0V280"/>
              </g>
              <path d="M25 220 C85 200, 120 90, 210 105 C290 120, 315 215, 455 130" stroke="#34D399" stroke-width="6" fill="none" stroke-linecap="round"/>
              <path d="M40 70 H190 L240 165 H360 L410 70 H465" stroke="#D8FF2A" stroke-width="4.5" fill="none" stroke-linecap="round"/>
              <path d="M120 250 C180 150, 250 150, 310 40 C370 60, 410 215, 460 220" stroke="#F07A65" stroke-width="4" fill="none" stroke-linecap="round"/>
              <circle cx="210" cy="105" r="9" fill="#D8FF2A"/><circle cx="310" cy="40" r="8" fill="#F07A65"/>
            </svg>
            <div style="display:grid;grid-template-columns:repeat(13,1fr);gap:4px;">
              ${Array.from({ length: 26 }, (_, i) => [4, 2, 3, 1, 4, 3, 2, 4, 3, 2, 4, 3, 4][i % 13]).map((t) => `<span style="height:14px;border-radius:3px;background:${t === 4 ? '#34D399' : t === 3 ? '#10B981' : t === 2 ? '#059669' : '#064E3B'};"></span>`).join('')}
            </div>
          </div>
          <div style="background:linear-gradient(155deg,#B83A24 0%,#7E2414 58%,#121413 100%);border:2px solid rgba(246,243,236,0.22);border-radius:20px;padding:28px 24px;display:flex;flex-direction:column;justify-content:space-between;text-align:center;">
            <div class="mono" style="font-size:13px;font-weight:700;letter-spacing:0.1em;color:rgba(246,243,236,0.85);">SHARE STUDIO · 9:16</div>
            <div>
              <div class="display" style="font-size:108px;color:#D8FF2A;">17:58</div>
              <div class="mono" style="font-size:16px;font-weight:800;color:#FFFFFF;margin-top:6px;">5K · NEW PR</div>
              <div class="mono" style="font-size:13px;color:rgba(246,243,236,0.82);margin-top:6px;">Age-Graded 78.4% · QR Verified</div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:center;gap:8px;">
              <div style="padding:7px;background:#FFFFFF;border-radius:8px;display:inline-flex;">${qrSvg('https://meetready.app/athlete/demo', 74, 2)}</div>
              <span class="mono" style="font-size:12px;color:rgba(246,243,236,0.88);">@meetready.app</span>
            </div>
          </div>
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.18);padding-top:26px;display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:21px;color:#C9C4B8;">Public /athlete/you profile + optional map privacy blur</span>
          <span class="mono" style="font-size:17px;font-weight:800;color:#D8FF2A;">NEXT: PODS &amp; FREE →</span>
        </div>
      </div>`
    ),
  });

  // ── 5. ig-carousel-solo-05.png (1080x1350) ─────────────────────────
  specs.push({
    file: 'ig-carousel-solo-05.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#121413',
      `
      <div style="position:relative;height:100%;padding:68px 72px 64px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 34)}
          ${SLIDE_BADGE('05 / 05 · START FREE')}
        </div>
        <div style="text-align:center;">
          <div class="display" style="font-size:112px;color:#F6F3EC;">
            PRIVATE PODS.<br/>
            AUTO-SCALED<br/>
            <span style="color:#D8FF2A;">ALWAYS FREE.</span>
          </div>
          <p style="margin:24px auto 0;font-size:27px;line-height:1.4;color:#C9C4B8;max-width:780px;">
            Train with 4 to 20 friends, share <span class="mono" style="color:#D8FF2A;">/w/mona-fartlek</span> workout links, and sync Strava, Garmin, Wahoo, Polar, or COROS.
          </p>
        </div>
        <div style="background:#FFFFFF;color:#121413;border-radius:24px;padding:34px 42px;display:flex;align-items:center;gap:38px;margin:0 auto;max-width:820px;box-shadow:0 24px 60px rgba(0,0,0,0.45);">
          <div style="flex-shrink:0;">${qrSvg('https://meetready.app/?demo=1&sample=independent', 210, 3)}</div>
          <div>
            <div class="mono" style="display:inline-block;padding:6px 12px;border-radius:6px;background:#D8FF2A;color:#121413;font-size:14px;font-weight:800;letter-spacing:0.06em;">INTERACTIVE SAMPLE</div>
            <div style="font-size:38px;font-weight:800;letter-spacing:-0.02em;margin-top:12px;line-height:1.05;">Try Individual Cockpit</div>
            <div class="mono" style="font-size:20px;color:#57544D;margin-top:10px;font-weight:700;">meetready.app</div>
            <div style="font-size:18px;color:#57544D;margin-top:8px;">No login required · Zero ads, ever</div>
          </div>
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.18);padding-top:26px;text-align:center;font-size:20px;color:#A39E93;">
          Always Free for Individual Athletes · Tag <strong style="color:#D8FF2A;">@meetready.app</strong> on your PR card
        </div>
      </div>`
    ),
  });

  // ── 6. NEW: ig-solo-badges-share-studio.png (1080x1350) ────────────
  specs.push({
    file: 'ig-solo-badges-share-studio.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#121413',
      `
      <div style="position:absolute;left:-140px;bottom:-140px;width:620px;height:620px;border-radius:50%;background:radial-gradient(circle,rgba(184,58,36,0.28) 0%,transparent 70%);"></div>
      <div style="position:absolute;right:-100px;top:-80px;width:540px;height:540px;border-radius:50%;background:radial-gradient(circle,rgba(216,255,42,0.16) 0%,transparent 70%);"></div>
      <div style="position:relative;height:100%;padding:66px 68px 60px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 34)}
          ${SLIDE_BADGE('BADGES + SHARE STUDIO')}
        </div>
        <div>
          <div class="display" style="font-size:108px;color:#F6F3EC;">
            EARN THE MEDAL.<br/>
            <span style="color:#D8FF2A;">SHARE THE PR.</span>
          </div>
          <p style="margin-top:20px;font-size:27px;line-height:1.36;color:#C9C4B8;max-width:820px;">
            112 badges across 5 metallic watchmaking tiers. Pin your Signature 4 Trophy Case to your public profile and export 9:16 PR cards in one tap.
          </p>
        </div>
        <div style="display:grid;grid-template-columns:1.15fr 0.85fr;gap:28px;align-items:center;">
          <div style="background:#181B19;border:1.5px solid rgba(246,243,236,0.14);border-radius:22px;padding:34px 28px;display:grid;grid-template-columns:1fr 1fr;gap:24px;justify-items:center;">
            ${medalSvg({ tier: 5, motif: 'trophy', size: 170, accent: '#D8FF2A', label: '5K PR · Obsidian V' })}
            ${medalSvg({ tier: 4, motif: 'bolt', size: 170, accent: '#D8FF2A', label: 'Streak · Platinum IV' })}
            ${medalSvg({ tier: 3, motif: 'oval', size: 170, accent: '#F2D078', label: 'Track Oval · Gold III' })}
            ${medalSvg({ tier: 2, motif: 'peak', size: 170, accent: '#34D399', label: 'Vert · Silver II' })}
          </div>
          <div style="background:linear-gradient(155deg,#B83A24 0%,#7A2213 55%,#121413 100%);border:2px solid rgba(216,255,42,0.45);border-radius:24px;padding:34px 26px;height:520px;display:flex;flex-direction:column;justify-content:space-between;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.45);">
            <div class="mono" style="font-size:14px;font-weight:700;letter-spacing:0.1em;color:rgba(246,243,236,0.9);">2027 PR CARD</div>
            <div>
              <div class="display" style="font-size:128px;color:#D8FF2A;">17:58</div>
              <div class="mono" style="font-size:18px;font-weight:800;color:#FFFFFF;margin-top:8px;">5K BREAKTHROUGH</div>
              <div class="mono" style="font-size:14px;color:rgba(246,243,236,0.84);margin-top:8px;">Age-Graded 78.4% · Valley Classic</div>
            </div>
            <div style="display:flex;align-items:center;justify-content:center;gap:14px;">
              <div style="padding:7px;background:#FFFFFF;border-radius:8px;display:inline-flex;">${qrSvg('https://meetready.app/athlete/demo', 76, 2)}</div>
              <div style="text-align:left;">
                <div class="mono" style="font-size:13px;font-weight:800;color:#D8FF2A;">VERIFIED PR</div>
                <div class="mono" style="font-size:13px;color:#F6F3EC;margin-top:2px;">@meetready.app</div>
              </div>
            </div>
          </div>
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.18);padding-top:24px;display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:21px;font-weight:700;"><span style="color:#D8FF2A;">Always Free</span> · Zero Ads · Tag @meetready.app</span>
          ${CTA_PILL('TRY FREE →')}
        </div>
      </div>`
    ),
  });

  // ── 7. NEW: ig-solo-street-explorer-pods.png (1080x1350) ───────────
  specs.push({
    file: 'ig-solo-street-explorer-pods.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#121413',
      `
      <div style="position:relative;height:100%;padding:66px 68px 60px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 34)}
          ${SLIDE_BADGE('EXPLORER + PODS', '#34D399', 'rgba(52,211,153,0.45)')}
        </div>
        <div>
          <div class="display" style="font-size:102px;color:#F6F3EC;">
            MAP EVERY STREET.<br/>
            <span style="color:#34D399;">TRAIN WITH YOUR</span><br/>
            <span style="color:#D8FF2A;">CREW.</span>
          </div>
          <p style="margin-top:20px;font-size:27px;line-height:1.36;color:#C9C4B8;max-width:840px;">
            Interactive hometown street coverage, private 4 to 20 friend Training Pods, and shareable workout links that auto-scale splits for every runner.
          </p>
        </div>
        <div style="display:flex;flex-direction:column;gap:22px;">
          <div style="background:#181B19;border:1.5px solid rgba(52,211,153,0.28);border-radius:20px;padding:30px 32px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
              <span class="mono" style="font-size:15px;font-weight:800;color:#34D399;">HOMETOWN STREET EXPLORER · SEATTLE</span>
              <span class="mono" style="font-size:16px;font-weight:800;color:#D8FF2A;">64.2% COVERED · 142.8 NEW MI</span>
            </div>
            <svg viewBox="0 0 860 220" style="width:100%;height:auto;display:block;">
              <g stroke="rgba(246,243,236,0.08)" stroke-width="1.2">
                <path d="M0 36H860M0 90H860M0 144H860M0 198H860M86 0V220M215 0V220M344 0V220M473 0V220M602 0V220M731 0V220"/>
              </g>
              <path d="M20 185 C140 165, 220 62, 360 80 C490 98, 560 186, 835 100" stroke="#34D399" stroke-width="7" fill="none" stroke-linecap="round"/>
              <path d="M50 56 H280 L360 144 H580 L650 56 H820" stroke="#D8FF2A" stroke-width="5" fill="none" stroke-linecap="round"/>
              <path d="M160 205 C260 120, 420 112, 520 32 C640 48, 700 175, 810 182" stroke="#F07A65" stroke-width="4.5" fill="none" stroke-linecap="round"/>
              <circle cx="360" cy="80" r="10" fill="#D8FF2A"/><circle cx="520" cy="32" r="9" fill="#F07A65"/><circle cx="650" cy="144" r="9" fill="#34D399"/>
            </svg>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
            <div style="background:#181B19;border:1.5px solid rgba(246,243,236,0.14);border-radius:18px;padding:26px;">
              <div class="mono" style="font-size:14px;font-weight:800;color:#D8FF2A;">PRIVATE TRAINING PODS (18+)</div>
              <div style="margin-top:16px;display:flex;flex-direction:column;gap:12px;" class="mono">
                <div style="display:flex;justify-content:space-between;font-size:18px;"><span>Elliot T.</span><span style="color:#34D399;font-weight:700;">78.4% AG · 18w</span></div>
                <div style="display:flex;justify-content:space-between;font-size:18px;"><span>Claire M.</span><span style="color:#34D399;font-weight:700;">76.1% AG · 14w</span></div>
                <div style="display:flex;justify-content:space-between;font-size:18px;"><span>Devon R.</span><span style="color:#D8FF2A;font-weight:700;">74.8% AG · 11w</span></div>
              </div>
            </div>
            <div style="background:rgba(216,255,42,0.1);border:1.5px solid rgba(216,255,42,0.38);border-radius:18px;padding:26px;display:flex;flex-direction:column;justify-content:space-between;">
              <div>
                <div class="mono" style="font-size:14px;font-weight:800;color:#D8FF2A;">WORKOUT RECIPE LINK</div>
                <div style="font-size:28px;font-weight:800;color:#F6F3EC;margin-top:10px;">Mona Fartlek</div>
                <div style="font-size:18px;color:#DDD7CB;margin-top:6px;">2x90s, 4x60s, 4x30s, 4x15s equal float</div>
              </div>
              <div class="mono" style="font-size:16px;font-weight:700;color:#34D399;margin-top:16px;">meetready.app/w/mona-fartlek</div>
            </div>
          </div>
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.18);padding-top:24px;display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:21px;font-weight:700;">Click any route to open the full activity record</span>
          ${CTA_PILL('EXPLORE FREE →')}
        </div>
      </div>`
    ),
  });

  // ── 8. NEW: ig-story-badges-share-studio.png (1080x1920) ───────────
  specs.push({
    file: 'ig-story-badges-share-studio.png',
    w: 1080,
    h: 1920,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1920,
      '#121413',
      `
      <div style="position:absolute;top:240px;left:50%;transform:translateX(-50%);width:860px;height:860px;border-radius:50%;background:radial-gradient(circle,rgba(184,58,36,0.28) 0%,rgba(216,255,42,0.08) 45%,transparent 72%);"></div>
      <div style="position:relative;height:100%;padding:110px 72px 120px;display:flex;flex-direction:column;justify-content:space-between;text-align:center;">
        <div style="display:flex;flex-direction:column;align-items:center;gap:22px;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 42)}
          ${SLIDE_BADGE('NEW · BADGES 2.2 + SHARE STUDIO')}
        </div>
        <div>
          <div class="display" style="font-size:132px;color:#F6F3EC;">
            112 MEDALS.<br/>
            <span style="color:#D8FF2A;">5 METAL</span><br/>
            TIERS.
          </div>
          <p style="margin:28px auto 0;font-size:32px;line-height:1.38;color:#C9C4B8;max-width:820px;">
            Unlock evolving heraldic crests for PRs, streaks, track laps, and trails. Then share a custom 9:16 PR card in one tap.
          </p>
        </div>
        <div style="display:flex;justify-content:center;gap:26px;align-items:flex-end;">
          ${medalSvg({ tier: 2, motif: 'oval', size: 190, accent: '#34D399', label: 'Silver II' })}
          ${medalSvg({ tier: 5, motif: 'trophy', size: 250, accent: '#D8FF2A', label: 'Obsidian V' })}
          ${medalSvg({ tier: 3, motif: 'peak', size: 190, accent: '#F2D078', label: 'Gold III' })}
        </div>
        <div style="background:linear-gradient(155deg,#B83A24 0%,#7F2414 55%,#181B19 100%);border:2px solid rgba(216,255,42,0.5);border-radius:26px;padding:38px 42px;display:flex;align-items:center;justify-content:space-between;text-align:left;max-width:880px;margin:0 auto;width:100%;">
          <div>
            <div class="mono" style="font-size:16px;font-weight:800;color:#D8FF2A;">ALWAYS FREE · ZERO ADS</div>
            <div style="font-size:38px;font-weight:800;color:#FFFFFF;margin-top:8px;">Build your Trophy Case</div>
            <div class="mono" style="font-size:20px;color:rgba(246,243,236,0.88);margin-top:8px;">meetready.app · @meetready.app</div>
          </div>
          <div style="padding:10px;background:#FFFFFF;border-radius:12px;flex-shrink:0;">${qrSvg('https://meetready.app/?demo=1&sample=independent', 128, 2)}</div>
        </div>
        <div class="mono" style="font-size:20px;color:#A39E93;letter-spacing:0.06em;">
          STRAVA · GARMIN · WAHOO · POLAR · COROS
        </div>
      </div>`
    ),
  });

  // ── 9. NEW: ig-coach-team-recap-card.png (1080x1350) ───────────────
  specs.push({
    file: 'ig-coach-team-recap-card.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#B83A24',
      `
      ${TRACK_ARCS_SVG('rgba(246,243,236,0.16)')}
      <div style="position:relative;height:100%;padding:66px 68px 60px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 34)}
          ${SLIDE_BADGE('FOR COACHES & ADS', '#F6F3EC', 'rgba(246,243,236,0.45)')}
        </div>
        <div>
          <div class="display" style="font-size:100px;color:#F6F3EC;">
            ONE TAP TO A<br/>
            <span style="color:#D8FF2A;">FERPA-SAFE</span><br/>
            MEET RECAP CARD.
          </div>
          <p style="margin-top:20px;font-size:27px;line-height:1.36;color:rgba(246,243,236,0.92);max-width:820px;">
            Celebrate team PRs and meet highlights in school colors with automatic photo-release opt-out filtering built right into the export.
          </p>
        </div>
        <div style="display:grid;grid-template-columns:1.1fr 0.9fr;gap:24px;align-items:stretch;">
          <div style="background:#F6F3EC;color:#121413;border-radius:20px;padding:30px;display:flex;flex-direction:column;justify-content:space-between;">
            <div>
              <div class="mono" style="font-size:14px;font-weight:800;color:#B83A24;">3-ZONE TEAM DOSSIER</div>
              <div style="font-size:30px;font-weight:800;margin-top:6px;">Every runner at a glance</div>
              <div style="margin-top:20px;display:flex;flex-direction:column;gap:12px;">
                ${[
                  ['Maya Chen', '1600m · 4:58.6 PR', 'CLEARED', '#1E4D36'],
                  ['Lucas Alvarez', '800m · 1:59.2 SB', 'CLEARED', '#1E4D36'],
                  ['Jordan Patel', 'Long Jump · 21\'4"', 'OPT-OUT', '#92400E'],
                ].map(([n, m, s, c]) => `<div style="padding:14px 16px;border-radius:12px;background:#FFFFFF;border:1px solid rgba(18,20,19,0.12);display:flex;justify-content:space-between;align-items:center;"><div><div style="font-weight:800;font-size:19px;">${n}</div><div class="mono" style="font-size:14px;color:#57544D;margin-top:2px;">${m}</div></div><span class="mono" style="font-size:12px;font-weight:800;color:#FFFFFF;background:${c};padding:5px 10px;border-radius:99px;">${s}</span></div>`).join('')}
              </div>
            </div>
            <div style="margin-top:18px;padding:12px 14px;border-radius:10px;background:#E4EFE9;color:#1E4D36;font-size:15px;font-weight:700;">
              FERPA Guard: Opt-out athletes automatically omitted from public recap cards.
            </div>
          </div>
          <div style="background:#121413;color:#F6F3EC;border:2px solid #D8FF2A;border-radius:22px;padding:30px 26px;display:flex;flex-direction:column;justify-content:space-between;text-align:center;">
            <div class="mono" style="font-size:13px;font-weight:800;color:#D8FF2A;">9:16 TEAM RECAP EXPORT</div>
            <div>
              <div class="display" style="font-size:56px;color:#FFFFFF;">VALLEY CLASSIC</div>
              <div class="display" style="font-size:108px;color:#D8FF2A;margin-top:6px;">14 PRs</div>
              <div class="mono" style="font-size:15px;color:#D6D1C7;margin-top:8px;">3 School Records · 1st Overall</div>
            </div>
            <div style="display:flex;align-items:center;justify-content:center;gap:12px;">
              <div style="padding:6px;background:#FFFFFF;border-radius:8px;display:inline-flex;">${qrSvg('https://meetready.app/demo', 74, 2)}</div>
              <div style="text-align:left;" class="mono">
                <div style="font-size:12px;font-weight:800;color:#D8FF2A;">FERPA CHECKED</div>
                <div style="font-size:12px;color:#C9C4B8;">meetready.app/demo</div>
              </div>
            </div>
          </div>
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.28);padding-top:24px;display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:21px;font-weight:700;">$0 Founding Season · $250/yr Flat School PO</span>
          ${CTA_PILL('TRY DEMO →', '#121413', '#D8FF2A')}
        </div>
      </div>`
    ),
  });

  // ── 10. NEW: ig-school-athlete-medals.png (1080x1350) ──────────────
  specs.push({
    file: 'ig-school-athlete-medals.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#F6F3EC',
      `
      <div style="position:relative;height:100%;padding:66px 68px 60px;display:flex;flex-direction:column;justify-content:space-between;color:#121413;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#B83A24', '#121413', 34)}
          ${SLIDE_BADGE('SCHOOL ATHLETES · $0', '#B83A24', 'rgba(184,58,36,0.45)')}
        </div>
        <div>
          <div class="display" style="font-size:108px;color:#121413;">
            NO GPS WATCH?<br/>
            <span style="color:#B83A24;">STILL EARN</span><br/>
            EVERY MEDAL.
          </div>
          <p style="margin-top:20px;font-size:27px;line-height:1.36;color:#524F48;max-width:820px;">
            Built for high school Track &amp; XC student-athletes: daily pace pods, bus times, 1-tap RSVPs, official PR ledgers, and watchless Milestone Medals.
          </p>
        </div>
        <div style="background:#121413;color:#F6F3EC;border-radius:24px;padding:38px 34px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:26px;">
            <span class="mono" style="font-size:15px;font-weight:800;color:#D8FF2A;">MY MILESTONE MEDAL CASE</span>
            <span class="mono" style="font-size:14px;color:#86EFAC;font-weight:700;">SAFESPORT · NO ADS</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px;justify-items:center;">
            ${medalSvg({ tier: 3, motif: 'trophy', size: 158, accent: '#D8FF2A', label: 'Varsity Sub-4:35' })}
            ${medalSvg({ tier: 2, motif: 'oval', size: 158, accent: '#34D399', label: '4-Meet Streak' })}
            ${medalSvg({ tier: 1, motif: 'sun', size: 158, accent: '#F07A65', label: 'Full Week Check-In' })}
          </div>
          <div style="margin-top:28px;padding-top:20px;border-top:1px solid rgba(255,255,255,0.12);display:grid;grid-template-columns:repeat(3,1fr);gap:14px;text-align:center;" class="mono">
            <div style="background:rgba(255,255,255,0.05);border-radius:12px;padding:14px;"><div style="font-size:12px;color:#A39E93;">POD A</div><div style="font-size:24px;font-weight:800;color:#D8FF2A;margin-top:4px;">6:05/mi</div></div>
            <div style="background:rgba(255,255,255,0.05);border-radius:12px;padding:14px;"><div style="font-size:12px;color:#A39E93;">BUS OUT</div><div style="font-size:24px;font-weight:800;color:#F6F3EC;margin-top:4px;">1:30 PM</div></div>
            <div style="background:rgba(255,255,255,0.05);border-radius:12px;padding:14px;"><div style="font-size:12px;color:#A39E93;">RSVP</div><div style="font-size:24px;font-weight:800;color:#86EFAC;margin-top:4px;">GOING</div></div>
          </div>
        </div>
        <div style="border-top:1.5px solid rgba(18,20,19,0.14);padding-top:24px;display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:21px;font-weight:700;">COPPA 13+ · Parent/Guardian CC · $0 Forever</span>
          ${CTA_PILL('NO WATCH NEEDED', '#B83A24', '#FFFFFF')}
        </div>
      </div>`,
      '#B83A24'
    ),
  });

  // ── 11. Refreshed ig-carousel-coach-02.png (1080x1350) ─────────────
  specs.push({
    file: 'ig-carousel-coach-02.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#B83A24',
      `
      <div style="position:relative;height:100%;padding:68px 72px 64px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 34)}
          ${SLIDE_BADGE('02 / 05 · TIMING COCKPIT', '#F6F3EC', 'rgba(246,243,236,0.45)')}
        </div>
        <div>
          <div class="display" style="font-size:96px;color:#F6F3EC;">
            OFFLINE 0.01s<br/>
            <span style="color:#D8FF2A;">SPLIT-SCREEN</span><br/>
            PRACTICE TIMING.
          </div>
          <p style="margin-top:20px;font-size:27px;line-height:1.38;color:rgba(246,243,236,0.92);max-width:820px;">
            See today&apos;s workout plan beside your live multi-runner oval stopwatch and field sheets. Works cleanly in Airplane Mode when stadium towers drop.
          </p>
        </div>
        <div style="background:#121413;border-radius:22px;padding:36px;border:1.5px solid rgba(255,255,255,0.14);">
          <div style="display:flex;justify-content:space-between;align-items:baseline;padding-bottom:22px;border-bottom:1px solid rgba(255,255,255,0.12);">
            <div>
              <div class="mono" style="font-size:14px;color:#A39E93;">MASTER CLOCK · RUNNING</div>
              <div class="mono" style="font-size:84px;font-weight:800;color:#D8FF2A;line-height:1;margin-top:4px;">01:08.42</div>
            </div>
            <div style="text-align:right;" class="mono">
              <div style="font-size:16px;font-weight:800;color:#86EFAC;">OFFLINE READY</div>
              <div style="font-size:15px;color:#A39E93;margin-top:4px;">400m · Rep 4 of 6</div>
            </div>
          </div>
          <div style="margin-top:20px;display:flex;flex-direction:column;gap:14px;" class="mono">
            ${[
              ['Pod A · Varsity (6)', '01:05.33', '-0.67s', '#D8FF2A'],
              ['Pod B · JV (9)', '01:06.75', '+0.75s', '#FCD34D'],
              ['High Jump · Flight 1', '6\' 04.0" PR', 'O XO', '#86EFAC'],
              ['Shot Put · Ring B', '48\' 07.5"', 'Trial 3', '#F6F3EC'],
            ].map(([lbl, mark, delta, col]) => `<div style="display:grid;grid-template-columns:1.4fr 1fr 0.7fr;font-size:20px;padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.08);"><span style="font-family:'Archivo',sans-serif;font-weight:700;">${lbl}</span><span style="font-weight:800;color:${col};">${mark}</span><span style="text-align:right;color:#A39E93;">${delta}</span></div>`).join('')}
          </div>
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.28);padding-top:24px;display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:21px;font-weight:700;">52/48 Desktop Split-Screen + One-Handed Phone Mode</span>
          <span class="mono" style="font-size:17px;font-weight:800;color:#D8FF2A;">NEXT: PACE PODS →</span>
        </div>
      </div>`,
      '#D8FF2A'
    ),
  });

  // ── 12. Refreshed ig-carousel-coach-04.png (1080x1350) ─────────────
  specs.push({
    file: 'ig-carousel-coach-04.png',
    w: 1080,
    h: 1350,
    mirrorPublic: true,
    html: pageShell(
      1080,
      1350,
      '#121413',
      `
      <div style="position:relative;height:100%;padding:68px 72px 64px;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          ${LOCKUP('#B83A24', '#F6F3EC', 34)}
          ${SLIDE_BADGE('04 / 05 · OPS & SAFESPORT')}
        </div>
        <div>
          <div class="display" style="font-size:90px;color:#F6F3EC;">
            3-ZONE DOSSIERS.<br/>
            <span style="color:#D8FF2A;">FERPA RECAPS.</span><br/>
            HY-TEK SYNC.
          </div>
          <p style="margin-top:20px;font-size:26px;line-height:1.38;color:#C9C4B8;max-width:840px;">
            Manage full team rosters, export branded 9:16 meet recap cards (auto-filtering photo opt-outs), and sync Hy-Tek, Athletic.net, and FinishLynx.
          </p>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
          ${[
            ['01 · DOSSIERS', '3-Zone Athlete Dossiers', 'See readiness, events, PRs, earned team medals, and guardian CC in one clean side pane.'],
            ['02 · RECAP CARDS', 'FERPA-Safe 9:16 Cards', 'Branded team meet recap & PR share cards with automatic photoReleaseOptOut protection.'],
            ['03 · INTEROP', 'Hy-Tek & FinishLynx', 'Import heat sheets, export .HY3/.EV3 entries, and reconcile .LIF FAT marks cleanly.'],
            ['04 · COMPLIANCE', 'District Ready in Code', 'COPPA 13+ hard gate, U18 weight shield, Athletic Trainer RBAC, and CA SDPC NDPA.'],
          ].map(([tag, title, copy]) => `<div style="background:#181B19;border:1.5px solid rgba(246,243,236,0.14);border-top:4px solid #B83A24;border-radius:16px;padding:28px;"><div class="mono" style="font-size:14px;font-weight:800;color:#D8FF2A;">${tag}</div><div style="font-size:28px;font-weight:800;color:#F6F3EC;margin-top:10px;">${title}</div><div style="font-size:20px;color:#C9C4B8;margin-top:10px;line-height:1.38;">${copy}</div></div>`).join('')}
        </div>
        <div style="border-top:1px solid rgba(246,243,236,0.18);padding-top:26px;display:flex;align-items:center;justify-content:space-between;">
          <span style="font-size:21px;color:#C9C4B8;">Zero ad trackers on student routes. Ever.</span>
          <span class="mono" style="font-size:17px;font-weight:800;color:#D8FF2A;">NEXT: START FREE →</span>
        </div>
      </div>`,
      '#B83A24'
    ),
  });

  // ── 13. Refreshed li-banner-coach-platform.png (1200x628) ──────────
  specs.push({
    file: 'li-banner-coach-platform.png',
    w: 1200,
    h: 628,
    mirrorPublic: true,
    html: pageShell(
      1200,
      628,
      '#B83A24',
      `
      ${TRACK_ARCS_SVG('rgba(246,243,236,0.16)')}
      <div style="position:relative;height:100%;padding:48px 56px;display:grid;grid-template-columns:1.15fr 0.85fr;gap:36px;align-items:center;">
        <div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            ${LOCKUP('#D8FF2A', '#F6F3EC', 30)}
          </div>
          <div>
            <div class="display" style="font-size:70px;color:#F6F3EC;">
              EVERY EVENT.<br/>
              EVERY MARK.<br/>
              <span style="color:#D8FF2A;">ZERO WATCHES.</span>
            </div>
            <p style="margin-top:16px;font-size:20px;line-height:1.4;color:rgba(246,243,236,0.92);max-width:540px;">
              Offline 0.01s timing, 3-Zone Athlete Dossiers, FERPA-safe 9:16 Meet Recap Cards, and Hy-Tek / FinishLynx sync.
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:16px;">
            ${CTA_PILL('$0 FOUNDING SEASON', '#D8FF2A', '#121413')}
            <span class="mono" style="font-size:15px;font-weight:700;color:#F6F3EC;">meetready.app/demo</span>
          </div>
        </div>
        <div style="background:#121413;border-radius:16px;padding:24px;border:1.5px solid rgba(255,255,255,0.16);">
          <div class="mono" style="font-size:12px;color:#A39E93;">TRACKSIDE STOPWATCH · OFFLINE</div>
          <div class="mono" style="font-size:58px;font-weight:800;color:#D8FF2A;line-height:1;margin:8px 0 16px;">01:08.42</div>
          <div style="display:flex;flex-direction:column;gap:9px;font-size:15px;" class="mono">
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid rgba(255,255,255,0.1);"><span>Pod A · 400m</span><span style="color:#86EFAC;font-weight:700;">01:05.33</span></div>
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid rgba(255,255,255,0.1);"><span>3-Zone Dossier</span><span style="color:#D8FF2A;font-weight:700;">READY</span></div>
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid rgba(255,255,255,0.1);"><span>9:16 Recap Card</span><span style="color:#86EFAC;font-weight:700;">FERPA SAFE</span></div>
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid rgba(255,255,255,0.1);"><span>School PO</span><span style="color:#F6F3EC;font-weight:700;">$250 / YR FLAT</span></div>
          </div>
        </div>
      </div>`,
      '#D8FF2A'
    ),
  });

  // ── 14. Refreshed li-banner-solo-asphalt.png (1200x628) ────────────
  specs.push({
    file: 'li-banner-solo-asphalt.png',
    w: 1200,
    h: 628,
    mirrorPublic: true,
    html: pageShell(
      1200,
      628,
      '#121413',
      `
      <img src="${PHOTO_TRACK_DARK}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.22;"/>
      <div style="position:absolute;inset:0;background:linear-gradient(95deg,rgba(18,20,19,0.95) 0%,rgba(18,20,19,0.78) 65%,rgba(18,20,19,0.92) 100%);"></div>
      <div style="position:relative;z-index:2;height:100%;padding:48px 56px;display:grid;grid-template-columns:1.1fr 0.9fr;gap:34px;align-items:center;">
        <div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 30)}
          <div>
            <div class="display" style="font-size:66px;color:#F6F3EC;">
              FITNESS. BADGES.<br/>
              <span style="color:#D8FF2A;">STREET EXPLORER.</span><br/>
              ONE FREE APP.
            </div>
            <p style="margin-top:14px;font-size:19px;line-height:1.4;color:#D6D1C7;max-width:520px;">
              CTL/Form + bone impact guardrails, 112 5-tier metallic medals, 9:16 PR Share Studio, and Private Training Pods.
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:16px;">
            ${CTA_PILL('ALWAYS FREE · ZERO ADS')}
            <span class="mono" style="font-size:15px;font-weight:700;color:#F6F3EC;">meetready.app</span>
          </div>
        </div>
        <div style="background:rgba(24,27,25,0.94);border:1.5px solid rgba(216,255,42,0.32);border-radius:18px;padding:24px;display:grid;grid-template-columns:repeat(3,1fr);gap:12px;justify-items:center;">
          ${medalSvg({ tier: 5, motif: 'trophy', size: 112, accent: '#D8FF2A', label: 'Obsidian V' })}
          ${medalSvg({ tier: 4, motif: 'bolt', size: 112, accent: '#D8FF2A', label: 'Platinum IV' })}
          ${medalSvg({ tier: 3, motif: 'oval', size: 112, accent: '#F2D078', label: 'Gold III' })}
          <div style="grid-column:1 / -1;width:100%;margin-top:8px;padding-top:14px;border-top:1px solid rgba(255,255,255,0.1);display:grid;grid-template-columns:repeat(3,1fr);gap:10px;text-align:center;" class="mono">
            <div><div style="font-size:11px;color:#A39E93;">MEDALS</div><div style="font-size:20px;font-weight:800;color:#D8FF2A;">112</div></div>
            <div><div style="font-size:11px;color:#A39E93;">STREETS</div><div style="font-size:20px;font-weight:800;color:#34D399;">MAPPED</div></div>
            <div><div style="font-size:11px;color:#A39E93;">PRICE</div><div style="font-size:20px;font-weight:800;color:#F6F3EC;">$0</div></div>
          </div>
        </div>
      </div>`
    ),
  });

  // ── 15. Refreshed print-clinic-flyer-5.5x8.5.png (1650x2550, 300 DPI)
  specs.push({
    file: 'print-clinic-flyer-5.5x8.5.png',
    w: 1650,
    h: 2550,
    mirrorPublic: true,
    html: pageShell(
      1650,
      2550,
      '#F6F3EC',
      `
      <div style="background:#B83A24;color:#F6F3EC;padding:96px 104px 88px;position:relative;overflow:hidden;">
        ${TRACK_ARCS_SVG('rgba(246,243,236,0.16)')}
        <div style="position:relative;z-index:2;">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            ${LOCKUP('#D8FF2A', '#F6F3EC', 56)}
            <div class="mono" style="padding:14px 26px;border-radius:10px;border:2px solid rgba(246,243,236,0.45);font-size:22px;font-weight:800;letter-spacing:0.08em;">SPRING TRACK 2027</div>
          </div>
          <div class="display" style="font-size:172px;margin-top:68px;line-height:0.88;">
            EVERY EVENT.<br/>
            EVERY MARK.<br/>
            <span style="color:#D8FF2A;">ZERO WATCHES.</span>
          </div>
          <p style="margin-top:34px;font-size:38px;line-height:1.35;color:rgba(246,243,236,0.94);max-width:1280px;">
            The offline Track, Field &amp; Cross Country platform built for high school coaches, watchless student-athletes, parents, and Athletic Directors.
          </p>
        </div>
      </div>
      <div style="padding:72px 104px 0;color:#121413;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:36px;">
          ${[
            ['01 · TRACKSIDE TIMING', 'Offline 0.01s Splits & Practice Cockpit', '52/48 Split-Screen desktop practice view, multi-runner oval stopwatch, and live Jumps, Vault & Throws sheets in Airplane Mode.'],
            ['02 · TEAM & ATHLETES', '3-Zone Dossiers & Watchless Medals', 'Auto-scaled Varsity, JV & Frosh pace pods, 4-up clipboards, and student Milestone Medals with zero GPS watch required.'],
            ['03 · MEET DAY & SHARE', 'FERPA-Safe 9:16 Recaps & Hy-Tek Sync', 'Turn any lynx.evt into a zero-login Meet Companion, sync Athletic.net/Hy-Tek, and export branded 9:16 recap cards with opt-out filtering.'],
            ['04 · DISTRICT READY', 'SafeSport CC, FERPA & CA SDPC NDPA', 'Zero ads or student trackers, COPPA 13+ hard gate, U18 weight shield, Athletic Trainer RBAC, and automatic Guardian CC.'],
          ].map(([k, t, d]) => `<div style="background:#FFFFFF;border:2px solid rgba(18,20,19,0.12);border-top:7px solid #B83A24;border-radius:18px;padding:42px 38px;"><div class="mono" style="font-size:20px;font-weight:800;color:#B83A24;">${k}</div><div style="font-size:38px;font-weight:800;margin-top:14px;line-height:1.12;">${t}</div><p style="font-size:25px;color:#524F48;margin-top:16px;line-height:1.42;">${d}</p></div>`).join('')}
        </div>

        <div style="margin-top:46px;background:#EDE9DF;border:2px solid rgba(18,20,19,0.1);border-radius:18px;padding:38px 46px;display:grid;grid-template-columns:repeat(3,1fr);gap:24px;text-align:center;">
          <div><div class="mono" style="font-size:19px;font-weight:700;color:#57544D;">ATHLETES &amp; PARENTS</div><div class="display" style="font-size:74px;color:#121413;margin-top:6px;">$0 FOREVER</div><div style="font-size:21px;color:#57544D;">Zero ads · No watch required</div></div>
          <div style="border-left:2px solid rgba(18,20,19,0.12);border-right:2px solid rgba(18,20,19,0.12);"><div class="mono" style="font-size:19px;font-weight:700;color:#57544D;">FOUNDING SEASON</div><div class="display" style="font-size:74px;color:#B83A24;margin-top:6px;">$0 PILOT</div><div style="font-size:21px;color:#57544D;">Full Spring 2027 access</div></div>
          <div><div class="mono" style="font-size:19px;font-weight:700;color:#57544D;">SCHOOL / DISTRICT PO</div><div class="display" style="font-size:74px;color:#121413;margin-top:6px;">$250 / YR</div><div style="font-size:21px;color:#57544D;">Flat program ($2K district)</div></div>
        </div>

        <div style="margin-top:46px;background:#121413;color:#F6F3EC;border-radius:24px;padding:52px 58px;display:flex;align-items:center;justify-content:space-between;gap:48px;">
          <div>
            <div class="mono" style="font-size:21px;font-weight:800;color:#D8FF2A;letter-spacing:0.06em;">SCAN TO TRY LIVE COACH DEMO</div>
            <div style="font-size:60px;font-weight:800;margin-top:14px;letter-spacing:-0.02em;">No login. Ready in 10 seconds.</div>
            <div class="mono" style="font-size:34px;color:#FFFFFF;font-weight:700;margin-top:14px;">meetready.app/clinic</div>
            <div style="font-size:22px;color:#C9C4B8;margin-top:12px;">Procurement &amp; W-9 / NDPA Desk: procurement@meetready.app</div>
          </div>
          <div style="padding:20px;background:#FFFFFF;border-radius:18px;flex-shrink:0;">
            ${qrSvg('https://meetready.app/clinic', 270, 3)}
          </div>
        </div>
      </div>`,
      '#D8FF2A'
    ),
  });

  // ── 16. Refreshed public/brand/meetready-og-1200x630.png ───────────
  specs.push({
    file: 'meetready-og-1200x630.png',
    outPath: path.join(OUT_BRAND, 'meetready-og-1200x630.png'),
    w: 1200,
    h: 630,
    compressOg: true,
    html: pageShell(
      1200,
      630,
      '#121413',
      `
      <img src="${PHOTO_TRACK_DARK}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.42;"/>
      <div style="position:absolute;inset:0;background:linear-gradient(95deg,rgba(18,20,19,0.96) 0%,rgba(18,20,19,0.78) 58%,rgba(18,20,19,0.62) 100%);"></div>
      <div style="position:relative;z-index:2;height:100%;padding:54px 60px;display:grid;grid-template-columns:1.18fr 0.82fr;gap:36px;align-items:center;">
        <div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;">
          ${LOCKUP('#D8FF2A', '#F6F3EC', 42)}
          <div>
            <div class="display" style="font-size:80px;line-height:0.89;color:#FFFFFF;">
              EVERY EVENT.<br/>
              EVERY MARK.<br/>
              ONE PLATFORM.
            </div>
            <p style="margin-top:18px;font-size:21px;line-height:1.38;color:#E6E1D7;max-width:560px;">
              Offline 0.01s team splits, field sheets, FERPA-safe recaps, plus 112 metallic medals &amp; fitness trends for solo athletes.
            </p>
          </div>
          <div style="font-size:19px;font-weight:800;color:#D8FF2A;">
            Always free for athletes &amp; parents · $0 Founding Season
          </div>
        </div>
        <div style="background:rgba(18,20,19,0.92);border:1.5px solid rgba(255,255,255,0.2);border-top:4px solid #B83A24;border-radius:16px;padding:24px 26px;">
          <div class="mono" style="font-size:12px;color:#A39E93;letter-spacing:0.06em;">TRACKSIDE STOPWATCH · RUNNING</div>
          <div class="mono" style="font-size:62px;font-weight:800;color:#D8FF2A;line-height:1;margin:8px 0 18px;">01:08.42</div>
          <div class="mono" style="font-size:14px;display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;justify-content:space-between;padding-top:10px;border-top:1px solid rgba(255,255,255,0.12);"><span>Pod A · 400m</span><span style="color:#86EFAC;font-weight:700;">01:05.33 (-0.67s)</span></div>
            <div style="display:flex;justify-content:space-between;padding-top:10px;border-top:1px solid rgba(255,255,255,0.12);"><span>112 Craft &amp; PR Badges</span><span style="color:#D8FF2A;font-weight:700;">5 METAL TIERS</span></div>
            <div style="display:flex;justify-content:space-between;padding-top:10px;border-top:1px solid rgba(255,255,255,0.12);"><span>SafeSport Shield</span><span style="color:#86EFAC;font-weight:700;">FERPA + COPPA 13+</span></div>
          </div>
        </div>
      </div>`,
      '#B83A24'
    ),
  });

  // ── 17. Refreshed public/brand/meetready-og-ad-1200x630.png ────────
  specs.push({
    file: 'meetready-og-ad-1200x630.png',
    outPath: path.join(OUT_BRAND, 'meetready-og-ad-1200x630.png'),
    w: 1200,
    h: 630,
    compressOg: true,
    html: pageShell(
      1200,
      630,
      '#121413',
      `
      <img src="${PHOTO_CHAMPS || PHOTO_TRACK_DAY}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.32;"/>
      <div style="position:absolute;inset:0;background:linear-gradient(95deg,rgba(18,20,19,0.96) 0%,rgba(18,20,19,0.82) 60%,rgba(18,20,19,0.9) 100%);"></div>
      <div style="position:relative;z-index:2;height:100%;padding:54px 60px;display:grid;grid-template-columns:1.15fr 0.85fr;gap:36px;align-items:center;">
        <div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;">
          <div style="display:flex;align-items:center;gap:18px;">
            ${LOCKUP('#D8FF2A', '#F6F3EC', 40)}
            <span class="mono" style="padding:6px 12px;border-radius:6px;background:rgba(184,58,36,0.3);border:1px solid rgba(240,122,101,0.5);font-size:12px;font-weight:800;color:#FCA5A5;">SCHOOLS &amp; ADS</span>
          </div>
          <div>
            <div class="display" style="font-size:76px;line-height:0.89;color:#FFFFFF;">
              DISTRICT-READY.<br/>
              <span style="color:#D8FF2A;">ZERO AD TRACKERS.</span>
            </div>
            <p style="margin-top:16px;font-size:21px;line-height:1.38;color:#E6E1D7;max-width:540px;">
              Built for public Track &amp; XC programs: COPPA 13+, FERPA photo opt-out enforcement, SafeSport Guardian CC, and Net-30 PO billing.
            </p>
          </div>
          <div class="mono" style="font-size:17px;font-weight:800;color:#86EFAC;">
            $0 Founding Season · $250/yr Flat HS PO · $2,000/yr District
          </div>
        </div>
        <div style="background:rgba(18,20,19,0.94);border:1.5px solid rgba(134,239,172,0.3);border-top:4px solid #1E4D36;border-radius:16px;padding:24px 26px;display:flex;flex-direction:column;gap:12px;" class="mono">
          <div style="font-size:13px;color:#D8FF2A;font-weight:800;letter-spacing:0.06em;">PROCUREMENT CHECKLIST</div>
          ${[
            'CA SDPC NDPA / AB-1584 / SOPIPA',
            'IRS W-9 & Sole-Source Ready',
            'SafeSport MAAPP Guardian CC',
            'FERPA Photo Opt-Out Filter',
            'Athletic Trainer RBAC Isolation',
            'Zero Pixels on Student Routes',
          ].map((item) => `<div style="display:flex;align-items:center;gap:10px;font-size:15px;color:#F6F3EC;padding-top:8px;border-top:1px solid rgba(255,255,255,0.09);"><span style="color:#86EFAC;font-weight:800;">✓</span><span>${item}</span></div>`).join('')}
        </div>
      </div>`,
      '#1E4D36'
    ),
  });

  return specs;
}

function quantizePng(filePath, colors = 128) {
  execFileSync('python3', [
    '-c',
    `
from PIL import Image
p = ${JSON.stringify(filePath)}
im = Image.open(p).convert("RGB")
q = im.quantize(colors=${colors}, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
q.save(p, format="PNG", optimize=True)
`,
  ]);
}

async function main() {
  const specs = buildSpecs();
  const browser = await chromium.launch();
  try {
    for (const s of specs) {
      const ctx = await browser.newContext({
        viewport: { width: s.w, height: s.h },
        deviceScaleFactor: 1,
      });
      const page = await ctx.newPage();
      await page.setContent(s.html, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts?.ready);
      await page.waitForTimeout(120);

      const dest = s.outPath || path.join(OUT_GTM, s.file);
      await page.screenshot({ path: dest, type: 'png', fullPage: false });
      await ctx.close();

      if (s.compressOg) {
        quantizePng(dest, 192);
        let kb = Math.round(fs.statSync(dest).size / 1024);
        if (kb > 250) {
          quantizePng(dest, 96);
          kb = Math.round(fs.statSync(dest).size / 1024);
        }
        console.log(`OG   ${path.basename(dest)}: ${s.w}x${s.h} (${kb} KB)`);
      } else {
        if (s.mirrorPublic) {
          fs.copyFileSync(dest, path.join(OUT_PUBLIC_GTM, s.file));
        }
        const kb = Math.round(fs.statSync(dest).size / 1024);
        console.log(`GTM  ${s.file}: ${s.w}x${s.h} (${kb} KB)`);
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
