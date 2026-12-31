import type {
  CareerPrDepthRow,
  DistanceUnit,
  MonographEditionId,
  MonographModuleId,
  RetrospectiveHighlightsSummary,
} from '../types';
import {
  VELOCITY_CHEVRON_M_LEFT_PATH,
  VELOCITY_CHEVRON_M_RIGHT_PATH,
} from './brandVectors';
import { formatDistance } from './formatters';

export interface MonographPosterData {
  athleteName: string;
  editionLabel: string;
  locationLabel?: string;
  totalDistanceMeters: number;
  runCount: number;
  elevGainMeters: number;
  activeWeeklyStreak: number;
  avgGapLabel: string;
  careerTotalMeters: number;
  distanceUnit: DistanceUnit;
  prRows: CareerPrDepthRow[];
  highlights: RetrospectiveHighlightsSummary;
  enabledModules: MonographModuleId[];
  monthlyMeters12: number[];
  weeklyTiers52: number[];
  yearlyRidge: number[];
}

function xmlEsc(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function seedVal(i: number): number {
  return Math.abs(Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1;
}

/**
 * Pure deterministic 4:5 print-plate SVG generator (1200×1500 logical viewBox; rasterizes cleanly to 2400×3000 PNG).
 * Renders all 3 editions (Olympic Broadsheet, Night Track Chronograph, Clay Terrain Plate) with user-configured modules.
 */
export function buildMonographPosterSvg(
  edition: MonographEditionId,
  data: MonographPosterData
): string {
  const W = 1200;
  const H = 1500;
  const has = (m: MonographModuleId) => data.enabledModules.includes(m);
  const unitFactor = data.distanceUnit === 'km' ? 1000 : 1609.344;
  const distVal = (data.totalDistanceMeters / unitFactor).toFixed(data.totalDistanceMeters >= 160934 ? 0 : 1);
  const careerVal = Math.round(data.careerTotalMeters / unitFactor).toLocaleString();
  const elevVal =
    data.distanceUnit === 'km'
      ? `+${Math.round(data.elevGainMeters).toLocaleString()} m`
      : `+${Math.round(data.elevGainMeters * 3.28084).toLocaleString()} ft`;

  const stamps: Array<{ title: string; sub: string }> = [];
  if (has('track_laps')) {
    stamps.push({
      title: `${data.highlights.trackLaps.ytdLaps400m.toLocaleString()} Laps`,
      sub: `${data.highlights.trackLaps.lifetimeLaps400m.toLocaleString()} lifetime 400m eq`,
    });
  }
  if (has('territory')) {
    stamps.push({
      title: `${data.highlights.territory.statesVisited.length} States · ${data.highlights.territory.countriesVisited.length} Countries`,
      sub: [...data.highlights.territory.statesVisited.slice(0, 6), ...data.highlights.territory.countriesVisited.slice(0, 3)].join(' ') || 'Log GPS starts',
    });
  }
  if (has('hometown_streets')) {
    const streetNum =
      data.distanceUnit === 'km'
        ? `${data.highlights.hometownStreets.uniqueStreetKm} km`
        : `${data.highlights.hometownStreets.uniqueStreetMiles} mi`;
    stamps.push({
      title: `${streetNum} Streets`,
      sub: `${data.highlights.hometownStreets.newRoadPct}% unique roads`,
    });
  }
  if (has('official_placements')) {
    stamps.push({
      title: `${data.highlights.officialPlacements.wins} Wins · ${data.highlights.officialPlacements.podiums} Podiums`,
      sub: `${data.highlights.officialPlacements.totalRaces} official timed events`,
    });
  }
  if (has('weather_extremes') && data.highlights.weatherExtremes.minTempF !== null) {
    stamps.push({
      title: `${data.highlights.weatherExtremes.minTempF}°F – ${data.highlights.weatherExtremes.maxTempF}°F`,
      sub: 'Logged temperature range',
    });
  }
  if (has('negative_splits') && data.highlights.negativeSplitPct !== null) {
    stamps.push({
      title: `${data.highlights.negativeSplitPct}% Neg Splits`,
      sub: `${data.highlights.negativeSplitSampleCount} runs ≥ 5 mi`,
    });
  }

  const topPrs = data.prRows.filter((r) => r.allTimeBest).slice(0, 4);

  if (edition === 'CHRONOGRAPH') {
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const mVals = data.monthlyMeters12.length === 12 ? data.monthlyMeters12 : Array.from({ length: 12 }, (_, i) => 50 + seedVal(i) * 50);
    const maxM = Math.max(1, ...mVals);
    const cx = 600;
    const cy = 530;
    const rIn = 188;
    const rMax = 304;
    let ringPaths = '';
    for (let t = 0; t < 60; t++) {
      const a = (t / 60) * Math.PI * 2 - Math.PI / 2;
      const r1 = rIn - 12;
      const r2 = t % 5 === 0 ? rIn - 28 : rIn - 20;
      ringPaths += `<line x1="${cx + Math.cos(a) * r1}" y1="${cy + Math.sin(a) * r1}" x2="${cx + Math.cos(a) * r2}" y2="${cy + Math.sin(a) * r2}" stroke="#2C312E" stroke-width="${t % 5 === 0 ? 3 : 1.5}"/>`;
    }
    mVals.forEach((v, i) => {
      const a0 = (i / 12) * Math.PI * 2 - Math.PI / 2 + 0.055;
      const a1 = ((i + 1) / 12) * Math.PI * 2 - Math.PI / 2 - 0.055;
      const rOut = rIn + (v / maxM) * (rMax - rIn);
      const col = v >= maxM * 0.88 ? '#D8FF2A' : v >= maxM * 0.72 ? '#10B981' : '#0F766E';
      ringPaths += `<path d="M${cx + Math.cos(a0) * rIn},${cy + Math.sin(a0) * rIn} L${cx + Math.cos(a0) * rOut},${cy + Math.sin(a0) * rOut} A${rOut},${rOut} 0 0,1 ${cx + Math.cos(a1) * rOut},${cy + Math.sin(a1) * rOut} L${cx + Math.cos(a1) * rIn},${cy + Math.sin(a1) * rIn} A${rIn},${rIn} 0 0,0 ${cx + Math.cos(a0) * rIn},${cy + Math.sin(a0) * rIn} Z" fill="${col}"/>`;
      const am = (a0 + a1) / 2;
      ringPaths += `<text x="${cx + Math.cos(am) * (rMax + 34)}" y="${cy + Math.sin(am) * (rMax + 34) + 7}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="22" font-weight="600" fill="${v >= maxM * 0.88 ? '#D8FF2A' : '#A39E93'}">${months[i]}</text>`;
    });

    const seg = data.highlights.localStravaSegments;
    const planPct = data.highlights.planCompliance.compliancePct;

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="#121413"/>
      <rect width="${W}" height="14" fill="#B83A24"/>
      <g transform="translate(76, 62) scale(0.42)">
        <path d="${VELOCITY_CHEVRON_M_LEFT_PATH}" fill="#F6F3EC"/>
        <path d="${VELOCITY_CHEVRON_M_RIGHT_PATH}" fill="#D8FF2A"/>
      </g>
      <text x="142" y="102" font-family="Archivo, sans-serif" font-size="38" font-weight="800" fill="#F6F3EC" letter-spacing="-1">MeetReady</text>
      <text x="1124" y="100" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="24" fill="#A39E93">${xmlEsc(data.athleteName.toUpperCase())} · ${xmlEsc(data.editionLabel.toUpperCase())}</text>
      ${ringPaths}
      <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-family="Barlow Condensed, Archivo, sans-serif" font-size="168" font-weight="800" fill="#D8FF2A">${xmlEsc(distVal)}</text>
      <text x="${cx}" y="${cy + 64}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="26" fill="#D6D1C7" letter-spacing="4">${data.distanceUnit.toUpperCase()} · ${xmlEsc(data.editionLabel.toUpperCase())}</text>
      <line x1="76" y1="958" x2="1124" y2="958" stroke="#2C312E" stroke-width="2"/>
      <text x="76" y="1014" font-family="JetBrains Mono, monospace" font-size="38" font-weight="700" fill="#D8FF2A">${has('plan_compliance') && planPct !== null ? `${planPct}%` : `${data.runCount}`}</text>
      <text x="76" y="1048" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">${has('plan_compliance') && planPct !== null ? 'PLAN COMP' : 'RUNS'}</text>
      <text x="348" y="1014" font-family="JetBrains Mono, monospace" font-size="38" font-weight="700" fill="#F6F3EC">${has('local_segments') && seg ? `${seg.prCount}/${seg.komQomCount}` : xmlEsc(data.avgGapLabel)}</text>
      <text x="348" y="1048" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">${has('local_segments') && seg ? 'SEG PR/KOM' : 'AVG GAP'}</text>
      <text x="620" y="1014" font-family="JetBrains Mono, monospace" font-size="38" font-weight="700" fill="#F6F3EC">${has('track_laps') ? data.highlights.trackLaps.ytdLaps400m : `${data.activeWeeklyStreak}w`}</text>
      <text x="620" y="1048" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">${has('track_laps') ? 'TRACK LAPS' : 'STREAK'}</text>
      <text x="892" y="1014" font-family="JetBrains Mono, monospace" font-size="38" font-weight="700" fill="#F6F3EC">${has('negative_splits') && data.highlights.negativeSplitPct !== null ? `${data.highlights.negativeSplitPct}%` : xmlEsc(elevVal)}</text>
      <text x="892" y="1048" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">${has('negative_splits') && data.highlights.negativeSplitPct !== null ? 'NEG SPLITS' : 'ELEV GAIN'}</text>
      <line x1="76" y1="1090" x2="1124" y2="1090" stroke="#2C312E" stroke-width="2"/>
      ${
        has('cross_sport')
          ? `<text x="76" y="1148" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">BIKE</text>
             <text x="76" y="1184" font-family="JetBrains Mono, monospace" font-size="28" font-weight="700" fill="#F6F3EC">${xmlEsc(formatDistance(data.highlights.crossSport.cyclingMeters, data.distanceUnit, 0))}</text>
             <text x="348" y="1148" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">SWIM</text>
             <text x="348" y="1184" font-family="JetBrains Mono, monospace" font-size="28" font-weight="700" fill="#F6F3EC">${Math.round(data.highlights.crossSport.swimmingMeters).toLocaleString()} m</text>
             <text x="620" y="1148" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">LIFT</text>
             <text x="620" y="1184" font-family="JetBrains Mono, monospace" font-size="28" font-weight="700" fill="#F6F3EC">${data.highlights.crossSport.strengthPrs.deadliftLbs ? `${data.highlights.crossSport.strengthPrs.deadliftLbs} lb DL` : `${data.highlights.crossSport.strengthSessions}×`}</text>
             <text x="892" y="1148" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">HIKE</text>
             <text x="892" y="1184" font-family="JetBrains Mono, monospace" font-size="28" font-weight="700" fill="#F6F3EC">${xmlEsc(formatDistance(data.highlights.crossSport.hikingMeters, data.distanceUnit, 0))}</text>`
          : ''
      }
      <line x1="76" y1="1386" x2="1124" y2="1386" stroke="#2C312E" stroke-width="2"/>
      <text x="76" y="1434" font-family="JetBrains Mono, monospace" font-size="24" fill="#D6D1C7">${topPrs.slice(0, 2).map((p) => `${xmlEsc(p.label)} ${xmlEsc(p.allTimeBest!.displayTime)}`).join(' · ') || `CAREER ${careerVal} ${data.distanceUnit.toUpperCase()}`}</text>
      <text x="1124" y="1434" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" fill="#A39E93">meetready.app</text>
    </svg>`;
  }

  if (edition === 'CLAY_PLATE') {
    const rVals = data.yearlyRidge.length >= 2 ? data.yearlyRidge : [12, 48, 86, 62, 40, 28, 18, 56, 74, 92];
    const rMax = Math.max(1, ...rVals);
    const rPts = rVals.map((v, i) => `${((i / (rVals.length - 1)) * W).toFixed(1)},${(705 - (v / rMax) * 210).toFixed(1)}`).join(' L');
    const cols = ['#E8E3D7', '#C8E9D8', '#6ED4A8', '#10A876', '#065F46'];
    const tiers = data.weeklyTiers52.length === 52 ? data.weeklyTiers52 : Array.from({ length: 52 }, (_, i) => Math.floor(seedVal(i) * 5));
    let mosaicSvg = '';
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 26; c++) {
        const t = Math.min(4, Math.max(0, tiers[r * 26 + c] || 0));
        mosaicSvg += `<rect x="${76 + c * 40.5}" y="${792 + r * 40}" width="33" height="33" rx="5" fill="${cols[t]}"/>`;
      }
    }
    const stampSvg = stamps.slice(0, 4).map((st, idx) => {
      const colX = idx % 2 === 0 ? 76 : 620;
      const rowY = 970 + Math.floor(idx / 2) * 140;
      return `<text x="${colX}" y="${rowY}" font-family="Barlow Condensed, Archivo, sans-serif" font-size="52" font-weight="800" fill="#121413">${xmlEsc(st.title)}</text>
              <text x="${colX}" y="${rowY + 34}" font-family="JetBrains Mono, monospace" font-size="22" fill="#57544D">${xmlEsc(st.sub)}</text>`;
    }).join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="#F6F3EC"/>
      <rect width="${W}" height="705" fill="#B83A24"/>
      <ellipse cx="1020" cy="200" rx="440" ry="250" fill="none" stroke="#F6F3EC" stroke-width="6" opacity="0.18"/>
      <ellipse cx="1020" cy="200" rx="390" ry="200" fill="none" stroke="#F6F3EC" stroke-width="6" opacity="0.18"/>
      <text x="76" y="102" font-family="JetBrains Mono, monospace" font-size="26" font-weight="700" fill="#F6F3EC">${xmlEsc(data.athleteName.toUpperCase())}</text>
      <text x="1124" y="102" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="24" fill="#F6F3EC" opacity="0.88">${xmlEsc(data.editionLabel.toUpperCase())}</text>
      <text x="76" y="346" font-family="Barlow Condensed, Archivo, sans-serif" font-size="210" font-weight="800" fill="#F6F3EC">${xmlEsc(careerVal)}</text>
      <text x="76" y="408" font-family="JetBrains Mono, monospace" font-size="26" fill="#F6F3EC" opacity="0.92">CAREER ${data.distanceUnit.toUpperCase()} · ${data.runCount} RUNS · ${data.highlights.trackLaps.lifetimeLaps400m} TRACK LAPS</text>
      <path d="M${rPts} L${W},705 L0,705 Z" fill="#F6F3EC"/>
      <text x="76" y="766" font-family="JetBrains Mono, monospace" font-size="21" fill="#57544D">52-WEEK CONSISTENCY</text>
      <text x="1124" y="766" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="21" font-weight="700" fill="#1E4D36">${data.activeWeeklyStreak}-WK STREAK</text>
      ${mosaicSvg}
      <line x1="76" y1="905" x2="1124" y2="905" stroke="#121413" stroke-width="3"/>
      ${stampSvg}
      <line x1="76" y1="1386" x2="1124" y2="1386" stroke="#CFC9BC" stroke-width="2"/>
      <g transform="translate(76, 1408) scale(0.32)">
        <path d="${VELOCITY_CHEVRON_M_LEFT_PATH}" fill="#121413"/>
        <path d="${VELOCITY_CHEVRON_M_RIGHT_PATH}" fill="#B83A24"/>
      </g>
      <text x="128" y="1441" font-family="Archivo, sans-serif" font-size="30" font-weight="800" fill="#121413">MeetReady</text>
      <text x="1124" y="1441" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" fill="#57544D">CAREER MONOGRAPH</text>
    </svg>`;
  }

  // Default: EDITION A — OLYMPIC BROADSHEET
  const stampGridSvg = stamps.slice(0, 4).map((st, idx) => {
    const colX = idx % 2 === 0 ? 76 : 620;
    const rowY = 740 + Math.floor(idx / 2) * 146;
    return `<text x="${colX}" y="${rowY}" font-family="Barlow Condensed, Archivo, sans-serif" font-size="54" font-weight="800" fill="#121413">${xmlEsc(st.title)}</text>
            <text x="${colX}" y="${rowY + 34}" font-family="JetBrains Mono, monospace" font-size="21" fill="#57544D">${xmlEsc(st.sub)}</text>`;
  }).join('');

  const prGridSvg = topPrs.map((row, idx) => {
    const colX = idx < 2 ? 76 : 620;
    const ry = 1126 + (idx % 2) * 62;
    const trail = row.isMatchedIn12Mo
      ? `${row.trailing12MoBest!.displayTime} ★`
      : row.trailing12MoBest
        ? `${row.allTimeBest!.displayTime} / ${row.trailing12MoBest.displayTime}`
        : row.allTimeBest!.displayTime;
    return `<text x="${colX}" y="${ry}" font-family="Archivo, sans-serif" font-size="28" font-weight="700" fill="#121413">${xmlEsc(row.label)}</text>
            <text x="${colX + 490}" y="${ry}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="26" font-weight="700" fill="${row.isMatchedIn12Mo ? '#1E4D36' : '#121413'}">${xmlEsc(trail)}</text>`;
  }).join('');

  const cumVals = data.monthlyMeters12.length === 12 ? data.monthlyMeters12 : Array.from({ length: 12 }, (_, i) => 40 + seedVal(i) * 45);
  let runningCum = 0;
  const cumTot = Math.max(1, cumVals.reduce((s, v) => s + v, 0));
  const cumPts = cumVals.map((v, i) => {
    runningCum += v;
    return `${(76 + (i / 11) * 1048).toFixed(1)},${(638 - (runningCum / cumTot) * 170).toFixed(1)}`;
  }).join(' L');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="#F6F3EC"/>
    <rect width="${W}" height="16" fill="#121413"/>
    <text x="76" y="88" font-family="JetBrains Mono, monospace" font-size="24" font-weight="700" fill="#121413">${xmlEsc(data.editionLabel.toUpperCase())}</text>
    <text x="1124" y="88" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" fill="#57544D">${xmlEsc(data.locationLabel || 'MeetReady')}</text>
    <line x1="76" y1="114" x2="1124" y2="114" stroke="#121413" stroke-width="3"/>
    <text x="76" y="210" font-family="Barlow Condensed, Archivo, sans-serif" font-size="92" font-weight="800" fill="#121413">${xmlEsc(data.athleteName.toUpperCase())}</text>
    <text x="1124" y="200" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="24" font-weight="700" fill="#1E4D36">${has('plan_compliance') && data.highlights.planCompliance.compliancePct !== null ? `${data.highlights.planCompliance.compliancePct}% COMPLIANCE` : `${data.activeWeeklyStreak}-WK STREAK`}</text>
    <line x1="76" y1="242" x2="1124" y2="242" stroke="#CFC9BC" stroke-width="2"/>
    <text x="76" y="422" font-family="Barlow Condensed, Archivo, sans-serif" font-size="204" font-weight="800" fill="#121413">${xmlEsc(distVal)}</text>
    <text x="1124" y="346" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="28" font-weight="700" fill="#B83A24">${data.distanceUnit.toUpperCase()}</text>
    <text x="1124" y="392" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="26" fill="#121413">${data.runCount} runs · ${xmlEsc(elevVal)}</text>
    <text x="1124" y="430" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="24" fill="#57544D">Avg GAP ${xmlEsc(data.avgGapLabel)}</text>
    <path d="M76,638 L${cumPts}" fill="none" stroke="#B83A24" stroke-width="6"/>
    <line x1="76" y1="638" x2="1124" y2="468" stroke="#121413" stroke-width="2" stroke-dasharray="10 8" opacity="0.45"/>
    <line x1="76" y1="668" x2="1124" y2="668" stroke="#121413" stroke-width="3"/>
    ${stampGridSvg}
    <line x1="76" y1="1044" x2="1124" y2="1044" stroke="#121413" stroke-width="3"/>
    <text x="76" y="1084" font-family="JetBrains Mono, monospace" font-size="20" fill="#57544D">ALL-TIME / 12-MO PERSONAL RECORDS</text>
    ${prGridSvg}
    <line x1="76" y1="1386" x2="1124" y2="1386" stroke="#CFC9BC" stroke-width="2"/>
    <g transform="translate(76, 1408) scale(0.32)">
      <path d="${VELOCITY_CHEVRON_M_LEFT_PATH}" fill="#121413"/>
      <path d="${VELOCITY_CHEVRON_M_RIGHT_PATH}" fill="#B83A24"/>
    </g>
    <text x="128" y="1441" font-family="Archivo, sans-serif" font-size="30" font-weight="800" fill="#121413">MeetReady</text>
    <text x="1124" y="1441" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" fill="#57544D">CAREER ${careerVal} ${data.distanceUnit.toUpperCase()}</text>
  </svg>`;
}

export function downloadSvgString(svgMarkup: string, fileName: string): void {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadPosterPngFromSvg(
  svgMarkup: string,
  fileName: string,
  width = 2400,
  height = 3000
): Promise<void> {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to rasterize SVG poster.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = fileName;
    a.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
