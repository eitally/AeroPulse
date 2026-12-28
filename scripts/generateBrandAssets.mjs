import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { BRAND_ASSET_CATALOG, buildAdOgBannerSvg } from '../src/utils/brandAssetEngine.ts';

const outDir = path.resolve(process.cwd(), 'public', 'brand');
const kit4kDir = path.join(outDir, '4k');
const publicDir = path.resolve(process.cwd(), 'public');
const p2Dir = path.join(publicDir, 'media', 'p2');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(kit4kDir, { recursive: true });

function webpToDataUri(filePath) {
  const b64 = fs.readFileSync(filePath).toString('base64');
  return `data:image/webp;base64,${b64}`;
}

function pngToDataUri(filePath) {
  const b64 = fs.readFileSync(filePath).toString('base64');
  return `data:image/png;base64,${b64}`;
}

// 1. Write all canonical catalog SVGs + AD OpenGraph SVG verbatim (preserves BRD-01 contracts)
for (const asset of BRAND_ASSET_CATALOG) {
  const target = path.join(outDir, `${asset.id}.svg`);
  fs.writeFileSync(target, asset.svgMarkup, 'utf8');
  console.log(`[Brand Gen] SVG -> ${path.relative(process.cwd(), target)} (${asset.svgMarkup.length} bytes)`);
}

const adOgSvg = buildAdOgBannerSvg();
fs.writeFileSync(path.join(outDir, 'meetready-og-ad-1200x630.svg'), adOgSvg, 'utf8');
console.log(`[Brand Gen] SVG -> public/brand/meetready-og-ad-1200x630.svg (${adOgSvg.length} bytes)`);

// 2. Render crisp high-DPI vector PNG exports, PWA/iOS icons & True 4K Transparent Brand Kit
const pngTargets = [
  { id: 'meetready-lockup-dark', outPath: path.join(outDir, 'meetready-lockup-dark-2x.png'), width: 944, height: 248, omitBackground: true },
  { id: 'meetready-lockup-light', outPath: path.join(outDir, 'meetready-lockup-light-2x.png'), width: 944, height: 248, omitBackground: true },
  { id: 'meetready-stacked-dark', outPath: path.join(outDir, 'meetready-stacked-dark-2x.png'), width: 640, height: 480, omitBackground: true },
  { id: 'meetready-stacked-light', outPath: path.join(outDir, 'meetready-stacked-light-2x.png'), width: 640, height: 480, omitBackground: true },
  { id: 'meetready-sticker-diecut', outPath: path.join(outDir, 'meetready-sticker-diecut-2x.png'), width: 944, height: 248, omitBackground: true },
  { id: 'meetready-sticker-crest', outPath: path.join(outDir, 'meetready-sticker-crest-2x.png'), width: 720, height: 720, omitBackground: true },
  { id: 'meetready-sticker-bib', outPath: path.join(outDir, 'meetready-sticker-bib-2x.png'), width: 900, height: 600, omitBackground: true },
  { id: 'meetready-sticker-stopwatch', outPath: path.join(outDir, 'meetready-sticker-stopwatch-2x.png'), width: 760, height: 880, omitBackground: true },
  { id: 'meetready-sticker-xc-arrow', outPath: path.join(outDir, 'meetready-sticker-xc-arrow-2x.png'), width: 860, height: 500, omitBackground: true },
  { id: 'meetready-sticker-track-oval', outPath: path.join(outDir, 'meetready-sticker-track-oval-2x.png'), width: 960, height: 560, omitBackground: true },
  { id: 'meetready-sticker-xc-crest', outPath: path.join(outDir, 'meetready-sticker-xc-crest-2x.png'), width: 780, height: 780, omitBackground: true },
  { id: 'meetready-sticker-mark-diecut', outPath: path.join(outDir, 'meetready-sticker-mark-diecut-2x.png'), width: 600, height: 600, omitBackground: true },
  { id: 'meetready-1ink-stencil', outPath: path.join(outDir, 'meetready-1ink-stencil-2x.png'), width: 944, height: 248, omitBackground: true },
  { id: 'meetready-1ink-stencil-white', outPath: path.join(outDir, 'meetready-1ink-stencil-white-2x.png'), width: 944, height: 248, omitBackground: true },
  { id: 'meetready-merch-tee-back', outPath: path.join(outDir, 'meetready-merch-tee-back-2x.png'), width: 1200, height: 880, omitBackground: false },
  { id: 'meetready-banner-10x3-qr', outPath: path.join(outDir, 'meetready-banner-10x3-qr-2x.png'), width: 2400, height: 720, omitBackground: false },
  { id: 'meetready-icon-square-fullbleed', outPath: path.join(outDir, 'meetready-icon-square-512.png'), width: 512, height: 512, omitBackground: false },
  { id: 'meetready-icon-square-fullbleed', outPath: path.join(outDir, 'meetready-icon-square-1024.png'), width: 1024, height: 1024, omitBackground: false },
  { id: 'meetready-icon-square-fullbleed', outPath: path.join(publicDir, 'apple-touch-icon.png'), width: 180, height: 180, omitBackground: false },
  { id: 'meetready-icon-square-fullbleed', outPath: path.join(publicDir, 'pwa-192x192.png'), width: 192, height: 192, omitBackground: false },
  { id: 'meetready-icon-square-fullbleed', outPath: path.join(publicDir, 'pwa-512x512.png'), width: 512, height: 512, omitBackground: false },
  { id: 'meetready-icon-square-fullbleed', outPath: path.join(publicDir, 'pwa-maskable-512x512.png'), width: 512, height: 512, omitBackground: false },
  // 4K Transparent & Print-Grade PNG Master Kit (public/brand/4k/)
  { id: 'meetready-lockup-dark', outPath: path.join(kit4kDir, 'meetready-lockup-dark-4k.png'), width: 3840, height: 1008, omitBackground: true },
  { id: 'meetready-lockup-light', outPath: path.join(kit4kDir, 'meetready-lockup-light-4k.png'), width: 3840, height: 1008, omitBackground: true },
  { id: 'meetready-stacked-dark', outPath: path.join(kit4kDir, 'meetready-stacked-dark-4k.png'), width: 2560, height: 1920, omitBackground: true },
  { id: 'meetready-stacked-light', outPath: path.join(kit4kDir, 'meetready-stacked-light-4k.png'), width: 2560, height: 1920, omitBackground: true },
  { id: 'meetready-gauge-symbol-dark', outPath: path.join(kit4kDir, 'meetready-mark-dark-4k.png'), width: 2048, height: 2048, omitBackground: true },
  { id: 'meetready-gauge-symbol-light', outPath: path.join(kit4kDir, 'meetready-mark-light-4k.png'), width: 2048, height: 2048, omitBackground: true },
  { id: 'meetready-1ink-stencil', outPath: path.join(kit4kDir, 'meetready-1ink-stencil-4k.png'), width: 3840, height: 1008, omitBackground: true },
  { id: 'meetready-1ink-stencil-white', outPath: path.join(kit4kDir, 'meetready-1ink-stencil-white-4k.png'), width: 3840, height: 1008, omitBackground: true },
  { id: 'meetready-icon-square-fullbleed', outPath: path.join(kit4kDir, 'meetready-icon-app-4k.png'), width: 2048, height: 2048, omitBackground: false },
  { id: 'meetready-sticker-bib', outPath: path.join(kit4kDir, 'meetready-sticker-bib-4k.png'), width: 2700, height: 1800, omitBackground: true },
  { id: 'meetready-sticker-stopwatch', outPath: path.join(kit4kDir, 'meetready-sticker-stopwatch-4k.png'), width: 2280, height: 2640, omitBackground: true },
  { id: 'meetready-sticker-xc-arrow', outPath: path.join(kit4kDir, 'meetready-sticker-xc-arrow-4k.png'), width: 2580, height: 1500, omitBackground: true },
  { id: 'meetready-sticker-track-oval', outPath: path.join(kit4kDir, 'meetready-sticker-track-oval-4k.png'), width: 2880, height: 1680, omitBackground: true },
  { id: 'meetready-sticker-xc-crest', outPath: path.join(kit4kDir, 'meetready-sticker-xc-crest-4k.png'), width: 2340, height: 2340, omitBackground: true },
  { id: 'meetready-sticker-mark-diecut', outPath: path.join(kit4kDir, 'meetready-sticker-mark-diecut-4k.png'), width: 1800, height: 1800, omitBackground: true },
];

const lockupDarkSvg = BRAND_ASSET_CATALOG.find((a) => a.id === 'meetready-lockup-dark')?.svgMarkup || '';
const FONT_LINKS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;700;800&family=Barlow+Condensed:wght@700;800&family=JetBrains+Mono:wght@600;700&display=swap" rel="stylesheet">`;

function optionalWebpToDataUri(filePath) {
  return fs.existsSync(filePath) ? webpToDataUri(filePath) : '';
}

const homeSceneUri = optionalWebpToDataUri(path.join(p2Dir, 'home-track-scene-3840.webp'));
const homeMidUri = optionalWebpToDataUri(path.join(p2Dir, 'home-track-mid-3840.webp'));
const adSceneUri = optionalWebpToDataUri(path.join(p2Dir, 'ad-night-scene-3840.webp'));
const adNearUri = optionalWebpToDataUri(path.join(p2Dir, 'ad-night-near-3840.webp'));
const emblem3dPath = path.join(kit4kDir, 'meetready-emblem-3d-4k.png');
const emblem3dUri = fs.existsSync(emblem3dPath) ? pngToDataUri(emblem3dPath) : '';

function buildPhotorealHeroCardHtml({ width, height, sceneUri, midUri, variant }) {
  const s = width / 1200;
  const lockupHtml = lockupDarkSvg.replace(
    '<svg ',
    `<svg width="${Math.round(310 * s)}" height="${Math.round(81 * s)}" style="display:block;" `
  );
  if (variant === 'AD') {
    return `<!doctype html><html><head>${FONT_LINKS}<style>
      *{box-sizing:border-box;margin:0;padding:0}
      html,body{width:${width}px;height:${height}px;overflow:hidden;background:#0a0d12;font-family:'Archivo',system-ui,sans-serif;color:#f6f3ec;}
      .wrap{position:relative;width:100%;height:100%;overflow:hidden;}
      .scene{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 55%;}
      .scrim{position:absolute;inset:0;background:linear-gradient(96deg,rgba(10,13,18,0.88) 0%,rgba(10,13,18,0.68) 48%,rgba(10,13,18,0.18) 88%);}
      .near{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:right center;z-index:3;}
      .content{position:relative;z-index:2;height:100%;padding:${Math.round(52 * s)}px ${Math.round(62 * s)}px;display:flex;flex-direction:column;justify-content:space-between;max-width:74%;}
      .kicker{font-family:'JetBrains Mono',monospace;font-size:${Math.round(16 * s)}px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#d8ff2a;margin-top:${Math.round(18 * s)}px;}
      h1{font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:${Math.round(68 * s)}px;line-height:0.93;letter-spacing:-0.015em;text-transform:uppercase;color:#f6f3ec;margin-top:${Math.round(10 * s)}px;}
      .sub{font-size:${Math.round(20 * s)}px;line-height:1.45;color:rgba(246,243,236,0.92);margin-top:${Math.round(14 * s)}px;max-width:38ch;}
      .bar{display:grid;grid-template-columns:repeat(3,auto);gap:${Math.round(32 * s)}px;border-top:1px solid rgba(246,243,236,0.24);padding-top:${Math.round(16 * s)}px;}
      .lbl{font-family:'JetBrains Mono',monospace;font-size:${Math.round(13 * s)}px;color:rgba(246,243,236,0.72);text-transform:uppercase;letter-spacing:0.05em;}
      .val{font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:${Math.round(34 * s)}px;color:#f6f3ec;margin-top:${Math.round(2 * s)}px;}
    </style></head><body><div class="wrap">
      <img class="scene" src="${sceneUri}" />
      <div class="scrim"></div>
      <div class="content">
        <div>
          ${lockupHtml}
          <div class="kicker">FOR ATHLETIC DIRECTORS &amp; DISTRICTS</div>
          <h1>WATCHLESS TIMING FOR YOUR ENTIRE TRACK PROGRAM.</h1>
          <p class="sub">Offline 0.01s split timing, FERPA &amp; COPPA 13+ protection, CA SDPC NDPA packet, and flat annual school PO billing.</p>
        </div>
        <div class="bar">
          <div><div class="lbl">Founding Pilot</div><div class="val">$0 / Season</div></div>
          <div><div class="lbl">High School PO</div><div class="val">$250 / yr</div></div>
          <div><div class="lbl">District Wide</div><div class="val">$2,000 / yr</div></div>
        </div>
      </div>
      <img class="near" src="${midUri}" />
    </div></body></html>`;
  }

  return `<!doctype html><html><head>${FONT_LINKS}<style>
    *{box-sizing:border-box;margin:0;padding:0}
    html,body{width:${width}px;height:${height}px;overflow:hidden;background:#121413;font-family:'Archivo',system-ui,sans-serif;color:#f6f3ec;}
    .wrap{position:relative;width:100%;height:100%;overflow:hidden;}
    .scene{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 58%;}
    .scrim{position:absolute;inset:0;background:linear-gradient(96deg,rgba(12,15,18,0.86) 0%,rgba(12,15,18,0.62) 48%,rgba(12,15,18,0.22) 86%);}
    .mid{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:bottom right;transform:translate3d(${Math.round(32 * s)}px,${Math.round(20 * s)}px,0) scale(1.06);z-index:3;}
    .grid{position:relative;z-index:2;height:100%;padding:${Math.round(52 * s)}px ${Math.round(58 * s)}px;display:grid;grid-template-columns:1.25fr 0.85fr;gap:${Math.round(36 * s)}px;align-items:center;}
    h1{font-family:'Barlow Condensed',sans-serif;font-weight:800;font-size:${Math.round(68 * s)}px;line-height:0.91;letter-spacing:-0.02em;text-transform:uppercase;color:#f6f3ec;margin-top:${Math.round(18 * s)}px;}
    .sub{font-size:${Math.round(19 * s)}px;line-height:1.42;color:rgba(246,243,236,0.92);margin-top:${Math.round(14 * s)}px;max-width:34ch;}
    .volt{margin-top:${Math.round(16 * s)}px;font-size:${Math.round(18 * s)}px;font-weight:800;color:#d8ff2a;}
    .console{background:rgba(18,20,19,0.92);border:1px solid rgba(246,243,236,0.22);border-top:${Math.round(4 * s)}px solid #b83a24;border-radius:${Math.round(10 * s)}px;padding:${Math.round(24 * s)}px;align-self:start;margin-top:${Math.round(8 * s)}px;}
    .c-lbl{font-family:'JetBrains Mono',monospace;font-size:${Math.round(12 * s)}px;letter-spacing:0.08em;color:#a39e93;text-transform:uppercase;}
    .c-clk{font-family:'JetBrains Mono',monospace;font-size:${Math.round(44 * s)}px;font-weight:700;color:#d8ff2a;line-height:1.05;margin:${Math.round(8 * s)}px 0 ${Math.round(14 * s)}px;}
    .c-row{display:flex;justify-content:space-between;padding:${Math.round(8 * s)}px 0;border-top:1px solid rgba(246,243,236,0.12);font-family:'JetBrains Mono',monospace;font-size:${Math.round(13 * s)}px;}
    .c-ok{color:#86efac;font-weight:700;}
  </style></head><body><div class="wrap">
    <img class="scene" src="${sceneUri}" />
    <div class="scrim"></div>
    <div class="grid">
      <div>
        ${lockupHtml}
        <h1>EVERY EVENT.<br/>EVERY MARK.<br/>ONE TEAM PLATFORM.</h1>
        <p class="sub">Offline 0.01s splits, field event sheets, auto-scaled pace pods, and U18 SafeSport &amp; FERPA guardrails.</p>
        <div class="volt">Always free for athletes &amp; parents · $0 Founding Season</div>
      </div>
      <div class="console">
        <div class="c-lbl">Trackside Stopwatch · Running</div>
        <div class="c-clk">01:08.42</div>
        <div class="c-row"><span>Pod A · 400m</span><span class="c-ok">01:05.33 (-0.67s)</span></div>
        <div class="c-row"><span>High Jump</span><span class="c-ok">6&apos; 04.0&quot; PR</span></div>
        <div class="c-row"><span>SafeSport Shield</span><span class="c-ok">FERPA + COPPA 13+</span></div>
      </div>
    </div>
    <img class="mid" src="${midUri}" />
  </div></body></html>`;
}

const photorealTargets = [
  ...(homeSceneUri && homeMidUri
    ? [
        {
          outPath: path.join(outDir, 'meetready-og-1200x630.png'),
          width: 1200,
          height: 630,
          html: buildPhotorealHeroCardHtml({ width: 1200, height: 630, sceneUri: homeSceneUri, midUri: homeMidUri, variant: 'HOME' }),
        },
        {
          outPath: path.join(kit4kDir, 'meetready-press-hero-4k.png'),
          width: 3840,
          height: 2160,
          html: buildPhotorealHeroCardHtml({ width: 3840, height: 2160, sceneUri: homeSceneUri, midUri: homeMidUri, variant: 'HOME' }),
        },
      ]
    : []),
  ...(adSceneUri && adNearUri
    ? [
        {
          outPath: path.join(outDir, 'meetready-og-ad-1200x630.png'),
          width: 1200,
          height: 630,
          html: buildPhotorealHeroCardHtml({ width: 1200, height: 630, sceneUri: adSceneUri, midUri: adNearUri, variant: 'AD' }),
        },
        {
          outPath: path.join(kit4kDir, 'meetready-press-ad-4k.png'),
          width: 3840,
          height: 2160,
          html: buildPhotorealHeroCardHtml({ width: 3840, height: 2160, sceneUri: adSceneUri, midUri: adNearUri, variant: 'AD' }),
        },
      ]
    : []),
];

const avatarJpgTargets = [
  {
    outPath: path.join(kit4kDir, 'meetready-avatar-asphalt-1080.jpg'),
    html: `<!doctype html><html><head><style>html,body{margin:0;padding:0;width:1080px;height:1080px;background:#121413;display:flex;align-items:center;justify-content:center;overflow:hidden;}</style></head><body><svg width="580" height="580" viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M 6 106 L 34 22 L 52 22 L 60.5 47.5 L 51 76 L 43 52 L 25 106 Z" fill="#F6F3EC"/><path d="M 48 106 L 76 22 L 94 22 L 122 106 L 103 106 L 85 52 L 67 106 Z" fill="#D8FF2A"/></svg></body></html>`,
  },
  {
    outPath: path.join(kit4kDir, 'meetready-avatar-clay-1080.jpg'),
    html: `<!doctype html><html><head><style>html,body{margin:0;padding:0;width:1080px;height:1080px;background:#B83A24;display:flex;align-items:center;justify-content:center;overflow:hidden;}</style></head><body><svg width="580" height="580" viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M 6 106 L 34 22 L 52 22 L 60.5 47.5 L 51 76 L 43 52 L 25 106 Z" fill="#F6F3EC"/><path d="M 48 106 L 76 22 L 94 22 L 122 106 L 103 106 L 85 52 L 67 106 Z" fill="#FFFFFF"/></svg></body></html>`,
  },
  ...(emblem3dUri
    ? [
        {
          outPath: path.join(kit4kDir, 'meetready-avatar-3d-asphalt-1080.jpg'),
          html: `<!doctype html><html><head><style>html,body{margin:0;padding:0;width:1080px;height:1080px;background:radial-gradient(circle at 50% 36%, #232724 0%, #121413 72%);display:flex;align-items:center;justify-content:center;overflow:hidden;}img{width:660px;height:660px;object-fit:contain;display:block;}</style></head><body><img src="${emblem3dUri}" alt="MeetReady 3D Emblem" /></body></html>`,
        },
      ]
    : []),
  {
    outPath: path.join(kit4kDir, 'meetready-avatar-chalk-1080.jpg'),
    html: `<!doctype html><html><head><style>html,body{margin:0;padding:0;width:1080px;height:1080px;background:#F6F3EC;display:flex;align-items:center;justify-content:center;overflow:hidden;}</style></head><body><svg width="580" height="580" viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M 6 106 L 34 22 L 52 22 L 60.5 47.5 L 51 76 L 43 52 L 25 106 Z" fill="#121413"/><path d="M 48 106 L 76 22 L 94 22 L 122 106 L 103 106 L 85 52 L 67 106 Z" fill="#B83A24"/></svg></body></html>`,
  },
];

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const target of pngTargets) {
    const svgMarkup = target.customSvg ?? BRAND_ASSET_CATALOG.find((a) => a.id === target.id)?.svgMarkup;
    if (!svgMarkup) {
      throw new Error(`Missing catalog asset ${target.id}`);
    }
    await page.setViewportSize({ width: target.width, height: target.height });
    const sizedSvg = svgMarkup.replace(
      '<svg ',
      `<svg width="${target.width}" height="${target.height}" style="display:block;width:${target.width}px;height:${target.height}px;" `
    );
    await page.setContent(
      `<!doctype html><html><head>${FONT_LINKS}<style>html,body{margin:0;padding:0;background:${target.omitBackground ? 'transparent' : '#121413'};overflow:hidden;width:${target.width}px;height:${target.height}px;}</style></head><body>${sizedSvg}</body></html>`,
      { waitUntil: 'networkidle' }
    );
    await page.evaluate(async () => {
      if (document.fonts) {
        await Promise.race([
          Promise.all([
            document.fonts.load('800 44px "Barlow Condensed"'),
            document.fonts.load('800 34px "Archivo"'),
            document.fonts.load('700 18px "JetBrains Mono"'),
            document.fonts.ready,
          ]),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      }
    });
    await page.screenshot({
      path: target.outPath,
      omitBackground: Boolean(target.omitBackground),
      clip: { x: 0, y: 0, width: target.width, height: target.height },
    });
    const size = fs.statSync(target.outPath).size;
    console.log(`[Brand Gen] PNG -> ${path.relative(process.cwd(), target.outPath)} (${target.width}x${target.height}, ${size} bytes)`);
  }

  for (const card of photorealTargets) {
    await page.setViewportSize({ width: card.width, height: card.height });
    await page.setContent(card.html, { waitUntil: 'load' });
    await page.evaluate(async () => {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3500))]);
      await Promise.all(
        Array.from(document.querySelectorAll('img')).map((img) =>
          img.complete ? Promise.resolve() : new Promise((res) => { img.onload = res; img.onerror = res; })
        )
      );
    });
    await page.screenshot({
      path: card.outPath,
      clip: { x: 0, y: 0, width: card.width, height: card.height },
    });
    const size = fs.statSync(card.outPath).size;
    console.log(`[Brand Gen 4K] -> ${path.relative(process.cwd(), card.outPath)} (${card.width}x${card.height}, ${size} bytes)`);
  }

  for (const avatar of avatarJpgTargets) {
    await page.setViewportSize({ width: 1080, height: 1080 });
    await page.setContent(avatar.html, { waitUntil: 'load' });
    await page.evaluate(async () => {
      await Promise.all(
        Array.from(document.querySelectorAll('img')).map((img) =>
          img.complete ? Promise.resolve() : new Promise((res) => { img.onload = res; img.onerror = res; })
        )
      );
    });
    await page.screenshot({
      path: avatar.outPath,
      type: 'jpeg',
      quality: 96,
      clip: { x: 0, y: 0, width: 1080, height: 1080 },
    });
    const size = fs.statSync(avatar.outPath).size;
    console.log(`[Brand Gen JPG] -> ${path.relative(process.cwd(), avatar.outPath)} (1080x1080, ${size} bytes)`);
  }

  if (emblem3dUri) {
    console.log('[Brand Gen 4K] Verified native 3D emblem -> public/brand/4k/meetready-emblem-3d-4k.png');
  }
} finally {
  await browser.close();
}
