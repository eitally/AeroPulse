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
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function plural(n: number, singular: string, pluralForm: string): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

function fitTextAttr(text: string, maxWidthPx: number, fontSizePx: number, avgCharRatio = 0.62): string {
  const est = text.length * fontSizePx * avgCharRatio;
  if (est > maxWidthPx) {
    return ` textLength="${Math.round(maxWidthPx)}" lengthAdjust="spacingAndGlyphs"`;
  }
  return '';
}

function formatLiftPr(lbs: number | undefined, unit: DistanceUnit): string | null {
  if (!lbs || lbs <= 0) return null;
  if (unit === 'km') return `${Math.round(lbs * 0.453592)} kg DL`;
  return `${Math.round(lbs)} lb DL`;
}

/**
 * Pure deterministic 4:5 print-plate SVG generator (1200×1500 logical viewBox; rasterizes cleanly to 2400×3000 PNG).
 * Renders all 3 editions with textLength collision protection, zero fabricated fallback waves, accurate grammar,
 * metric lift conversion, and balanced layouts omitting zero-value clutter.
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
  if (has('track_laps') && (data.highlights.trackLaps.ytdLaps400m > 0 || data.highlights.trackLaps.lifetimeLaps400m > 0)) {
    stamps.push({
      title: `${data.highlights.trackLaps.ytdLaps400m.toLocaleString()} ${data.highlights.trackLaps.ytdLaps400m === 1 ? 'Lap' : 'Laps'}`,
      sub: `${data.highlights.trackLaps.lifetimeLaps400m.toLocaleString()} lifetime 400m eq`,
    });
  }
  if (
    has('territory') &&
    (data.highlights.territory.statesVisited.length > 0 || data.highlights.territory.countriesVisited.length > 0)
  ) {
    const stLen = data.highlights.territory.statesVisited.length;
    const ctLen = data.highlights.territory.countriesVisited.length;
    const parts: string[] = [];
    if (stLen > 0) parts.push(plural(stLen, 'State', 'States'));
    if (ctLen > 0) parts.push(plural(ctLen, 'Country', 'Countries'));
    stamps.push({
      title: parts.join(' · '),
      sub: [...data.highlights.territory.statesVisited.slice(0, 6), ...data.highlights.territory.countriesVisited.slice(0, 3)].join(' '),
    });
  }
  if (has('hometown_streets') && data.highlights.hometownStreets.uniqueStreetMiles > 0) {
    const streetNum =
      data.distanceUnit === 'km'
        ? `${data.highlights.hometownStreets.uniqueStreetKm} km`
        : `${data.highlights.hometownStreets.uniqueStreetMiles} mi`;
    stamps.push({
      title: `${streetNum} Streets`,
      sub: `${data.highlights.hometownStreets.newRoadPct}% unique roads`,
    });
  }
  if (has('official_placements') && data.highlights.officialPlacements.totalRaces > 0) {
    const w = data.highlights.officialPlacements.wins;
    const p = data.highlights.officialPlacements.podiums;
    const tot = data.highlights.officialPlacements.totalRaces;
    stamps.push({
      title: `${plural(w, 'Win', 'Wins')} · ${plural(p, 'Podium', 'Podiums')}`,
      sub: plural(tot, 'official timed event', 'official timed events'),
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
      sub: plural(data.highlights.negativeSplitSampleCount, 'run ≥ 5 mi', 'runs ≥ 5 mi'),
    });
  }

  const topPrs = data.prRows.filter((r) => r.allTimeBest).slice(0, 4);
  const athleteUpper = data.athleteName.toUpperCase();
  const editionUpper = data.editionLabel.toUpperCase();

  if (edition === 'CHRONOGRAPH') {
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const mVals =
      data.monthlyMeters12.length === 12
        ? data.monthlyMeters12
        : Array.from({ length: 12 }, () => 0);
    const maxM = Math.max(1, ...mVals);
    const hasMonthlyData = mVals.some((v) => v > 0);
    const cx = 600;
    const cy = 530;
    const rIn = 198;
    const rMax = 308;
    let ringPaths = '';
    for (let t = 0; t < 60; t++) {
      const a = (t / 60) * Math.PI * 2 - Math.PI / 2;
      const r1 = rIn - 12;
      const r2 = t % 5 === 0 ? rIn - 24 : rIn - 18;
      ringPaths += `<line x1="${cx + Math.cos(a) * r1}" y1="${cy + Math.sin(a) * r1}" x2="${cx + Math.cos(a) * r2}" y2="${cy + Math.sin(a) * r2}" stroke="#2C312E" stroke-width="${t % 5 === 0 ? 3 : 1.5}"/>`;
    }
    mVals.forEach((v, i) => {
      const a0 = (i / 12) * Math.PI * 2 - Math.PI / 2 + 0.055;
      const a1 = ((i + 1) / 12) * Math.PI * 2 - Math.PI / 2 - 0.055;
      const rOut = v > 0 ? rIn + Math.max(10, (v / maxM) * (rMax - rIn)) : rIn + 4;
      const col = !hasMonthlyData || v <= 0 ? '#242826' : v >= maxM * 0.88 ? '#D8FF2A' : v >= maxM * 0.72 ? '#10B981' : '#0F766E';
      ringPaths += `<path d="M${cx + Math.cos(a0) * rIn},${cy + Math.sin(a0) * rIn} L${cx + Math.cos(a0) * rOut},${cy + Math.sin(a0) * rOut} A${rOut},${rOut} 0 0,1 ${cx + Math.cos(a1) * rOut},${cy + Math.sin(a1) * rOut} L${cx + Math.cos(a1) * rIn},${cy + Math.sin(a1) * rIn} A${rIn},${rIn} 0 0,0 ${cx + Math.cos(a0) * rIn},${cy + Math.sin(a0) * rIn} Z" fill="${col}"/>`;
      const am = (a0 + a1) / 2;
      ringPaths += `<text x="${cx + Math.cos(am) * (rMax + 34)}" y="${cy + Math.sin(am) * (rMax + 34) + 7}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="22" font-weight="600" fill="${hasMonthlyData && v >= maxM * 0.88 ? '#D8FF2A' : '#A39E93'}">${months[i]}</text>`;
    });

    const seg = data.highlights.localStravaSegments;
    const planPct = data.highlights.planCompliance.compliancePct;
    const statItems: Array<{ value: string; label: string; accent?: boolean }> = [];
    statItems.push({
      value: has('plan_compliance') && planPct !== null ? `${planPct}%` : `${data.runCount}`,
      label: has('plan_compliance') && planPct !== null ? 'PLAN COMP' : 'RUNS',
      accent: true,
    });
    statItems.push({
      value: has('local_segments') && seg && (seg.prCount > 0 || seg.komQomCount > 0) ? `${seg.prCount}/${seg.komQomCount}` : data.avgGapLabel,
      label: has('local_segments') && seg && (seg.prCount > 0 || seg.komQomCount > 0) ? 'SEG PR/KOM' : 'AVG GAP',
    });
    statItems.push({
      value: has('track_laps') && data.highlights.trackLaps.ytdLaps400m > 0 ? data.highlights.trackLaps.ytdLaps400m.toLocaleString() : `${data.activeWeeklyStreak}w`,
      label: has('track_laps') && data.highlights.trackLaps.ytdLaps400m > 0 ? 'TRACK LAPS' : 'STREAK',
    });
    statItems.push({
      value: has('negative_splits') && data.highlights.negativeSplitPct !== null ? `${data.highlights.negativeSplitPct}%` : elevVal,
      label: has('negative_splits') && data.highlights.negativeSplitPct !== null ? 'NEG SPLITS' : 'ELEV GAIN',
    });

    const crossItems: Array<{ label: string; value: string }> = [];
    if (has('cross_sport')) {
      if (data.highlights.crossSport.cyclingMeters > 0) {
        crossItems.push({ label: 'BIKE', value: formatDistance(data.highlights.crossSport.cyclingMeters, data.distanceUnit, 0) });
      }
      if (data.highlights.crossSport.swimmingMeters > 0) {
        crossItems.push({ label: 'SWIM', value: `${Math.round(data.highlights.crossSport.swimmingMeters).toLocaleString()} m` });
      }
      const liftLabel = formatLiftPr(data.highlights.crossSport.strengthPrs.deadliftLbs, data.distanceUnit);
      if (liftLabel) {
        crossItems.push({ label: 'LIFT', value: liftLabel });
      } else if (data.highlights.crossSport.strengthSessions > 0) {
        crossItems.push({ label: 'LIFT', value: `${data.highlights.crossSport.strengthSessions}×` });
      }
      if (data.highlights.crossSport.hikingMeters > 0) {
        crossItems.push({ label: 'HIKE', value: formatDistance(data.highlights.crossSport.hikingMeters, data.distanceUnit, 0) });
      }
    }

    const crossRowSvg = crossItems
      .map((item, idx) => {
        const colW = 1048 / crossItems.length;
        const x = 76 + idx * colW;
        return `<text x="${x}" y="1164" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">${xmlEsc(item.label)}</text>
                <text x="${x}" y="1202" font-family="JetBrains Mono, monospace" font-size="30" font-weight="700" fill="#F6F3EC"${fitTextAttr(item.value, colW - 18, 30)}>${xmlEsc(item.value)}</text>`;
      })
      .join('');

    const prRowSvg = topPrs
      .slice(0, 4)
      .map((p, idx) => {
        const x = idx % 2 === 0 ? 76 : 620;
        const y = (crossItems.length > 0 ? 1278 : 1170) + Math.floor(idx / 2) * 56;
        return `<text x="${x}" y="${y}" font-family="Archivo, sans-serif" font-size="26" font-weight="700" fill="#A39E93">${xmlEsc(p.label)}</text>
                <text x="${x + 490}" y="${y}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="26" font-weight="700" fill="${p.isMatchedIn12Mo ? '#D8FF2A' : '#F6F3EC'}">${xmlEsc(p.allTimeBest!.displayTime)}</text>`;
      })
      .join('');

    const headerMeta = `${athleteUpper} · ${editionUpper}`;
    const distFontSize = distVal.length >= 5 ? 116 : 132;
    const subDial = `${data.distanceUnit.toUpperCase()} · ${editionUpper}`;

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="#121413"/>
      <rect width="${W}" height="14" fill="#B83A24"/>
      <g transform="translate(76, 62) scale(0.42)">
        <path d="${VELOCITY_CHEVRON_M_LEFT_PATH}" fill="#F6F3EC"/>
        <path d="${VELOCITY_CHEVRON_M_RIGHT_PATH}" fill="#D8FF2A"/>
      </g>
      <text x="142" y="102" font-family="Archivo, sans-serif" font-size="38" font-weight="800" fill="#F6F3EC" letter-spacing="-1">MeetReady</text>
      <text x="1124" y="100" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" fill="#A39E93"${fitTextAttr(headerMeta, 640, 22)}>${xmlEsc(headerMeta)}</text>
      ${ringPaths}
      <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-family="Barlow Condensed, Archivo, sans-serif" font-size="${distFontSize}" font-weight="800" fill="#D8FF2A"${fitTextAttr(distVal, 286, distFontSize, 0.56)}>${xmlEsc(distVal)}</text>
      <text x="${cx}" y="${cy + 58}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="20" fill="#D6D1C7" letter-spacing="2.5"${fitTextAttr(subDial, 270, 20, 0.68)}>${xmlEsc(subDial)}</text>
      <line x1="76" y1="964" x2="1124" y2="964" stroke="#2C312E" stroke-width="2"/>
      ${statItems
        .map((st, idx) => {
          const x = 76 + idx * 272;
          return `<text x="${x}" y="1028" font-family="JetBrains Mono, monospace" font-size="38" font-weight="700" fill="${st.accent ? '#D8FF2A' : '#F6F3EC'}"${fitTextAttr(st.value, 248, 38)}>${xmlEsc(st.value)}</text>
                  <text x="${x}" y="1064" font-family="JetBrains Mono, monospace" font-size="20" fill="#A39E93">${xmlEsc(st.label)}</text>`;
        })
        .join('')}
      <line x1="76" y1="1106" x2="1124" y2="1106" stroke="#2C312E" stroke-width="2"/>
      ${crossRowSvg}
      ${prRowSvg}
      <line x1="76" y1="1396" x2="1124" y2="1396" stroke="#2C312E" stroke-width="2"/>
      <text x="76" y="1442" font-family="JetBrains Mono, monospace" font-size="22" fill="#D6D1C7">CAREER ${xmlEsc(careerVal)} ${data.distanceUnit.toUpperCase()}</text>
      <text x="1124" y="1442" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" fill="#A39E93">meetready.app</text>
    </svg>`;
  }

  if (edition === 'CLAY_PLATE') {
    // Never fabricate a fake ridge! Fall back to real monthlyMeters12 when < 2 years exist.
    const realRidge =
      data.yearlyRidge.length >= 2
        ? data.yearlyRidge
        : data.monthlyMeters12.length >= 2 && data.monthlyMeters12.some((v) => v > 0)
          ? data.monthlyMeters12
          : [];
    const ridgeSvg =
      realRidge.length >= 2
        ? (() => {
            const rMax = Math.max(1, ...realRidge);
            const rPts = realRidge
              .map((v, i) => `${((i / (realRidge.length - 1)) * W).toFixed(1)},${(705 - (v / rMax) * 185).toFixed(1)}`)
              .join(' L');
            return `<path d="M${rPts} L${W},705 L0,705 Z" fill="#F6F3EC"/>`;
          })()
        : `<rect x="0" y="690" width="${W}" height="15" fill="#F6F3EC"/>`;

    const cols = ['#E8E3D7', '#C8E9D8', '#6ED4A8', '#10A876', '#065F46'];
    const tiers = data.weeklyTiers52.length === 52 ? data.weeklyTiers52 : Array.from({ length: 52 }, () => 0);
    let mosaicSvg = '';
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 26; c++) {
        const t = Math.min(4, Math.max(0, tiers[r * 26 + c] || 0));
        mosaicSvg += `<rect x="${76 + c * 40.5}" y="${792 + r * 40}" width="33" height="33" rx="5" fill="${cols[t]}"/>`;
      }
    }
    const stampSvg = stamps
      .slice(0, 4)
      .map((st, idx) => {
        const colX = idx % 2 === 0 ? 76 : 620;
        const rowY = 980 + Math.floor(idx / 2) * 136;
        return `<text x="${colX}" y="${rowY}" font-family="Barlow Condensed, Archivo, sans-serif" font-size="48" font-weight="800" fill="#121413"${fitTextAttr(st.title, 490, 48, 0.56)}>${xmlEsc(st.title)}</text>
                <text x="${colX}" y="${rowY + 34}" font-family="JetBrains Mono, monospace" font-size="21" fill="#57544D"${fitTextAttr(st.sub, 490, 21)}>${xmlEsc(st.sub)}</text>`;
      })
      .join('');

    const prFallbackSvg =
      stamps.length < 3 && topPrs.length > 0
        ? topPrs
            .slice(0, 2)
            .map((p, idx) => {
              const y = 1260 + idx * 54;
              return `<text x="76" y="${y}" font-family="Archivo, sans-serif" font-size="28" font-weight="700" fill="#121413">${xmlEsc(p.label)}</text>
                      <text x="1124" y="${y}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="28" font-weight="700" fill="#1E4D36">${xmlEsc(p.allTimeBest!.displayTime)}</text>`;
            })
            .join('')
        : '';

    const heroSub = `CAREER ${data.distanceUnit.toUpperCase()} · ${plural(data.runCount, 'RUN', 'RUNS')}${
      data.highlights.trackLaps.lifetimeLaps400m > 0
        ? ` · ${data.highlights.trackLaps.lifetimeLaps400m.toLocaleString()} TRACK LAPS`
        : ''
    }`;

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect width="${W}" height="${H}" fill="#F6F3EC"/>
      <rect width="${W}" height="705" fill="#B83A24"/>
      <ellipse cx="1020" cy="200" rx="440" ry="250" fill="none" stroke="#F6F3EC" stroke-width="6" opacity="0.18"/>
      <ellipse cx="1020" cy="200" rx="390" ry="200" fill="none" stroke="#F6F3EC" stroke-width="6" opacity="0.18"/>
      <text x="76" y="102" font-family="JetBrains Mono, monospace" font-size="24" font-weight="700" fill="#F6F3EC"${fitTextAttr(athleteUpper, 700, 24)}>${xmlEsc(athleteUpper)}</text>
      <text x="1124" y="102" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" fill="#FFFFFF">${xmlEsc(editionUpper)}</text>
      <text x="76" y="346" font-family="Barlow Condensed, Archivo, sans-serif" font-size="196" font-weight="800" fill="#FFFFFF"${fitTextAttr(careerVal, 980, 196, 0.56)}>${xmlEsc(careerVal)}</text>
      <text x="76" y="408" font-family="JetBrains Mono, monospace" font-size="24" fill="#FFFFFF"${fitTextAttr(heroSub, 1020, 24)}>${xmlEsc(heroSub)}</text>
      ${ridgeSvg}
      <text x="76" y="766" font-family="JetBrains Mono, monospace" font-size="21" fill="#57544D">52-WEEK CONSISTENCY</text>
      <text x="1124" y="766" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="21" font-weight="700" fill="#1E4D36">${data.activeWeeklyStreak}-WK STREAK</text>
      ${mosaicSvg}
      <line x1="76" y1="905" x2="1124" y2="905" stroke="#121413" stroke-width="3"/>
      ${stampSvg}
      ${prFallbackSvg}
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
  const stampGridSvg = stamps
    .slice(0, 4)
    .map((st, idx) => {
      const colX = idx % 2 === 0 ? 76 : 620;
      const rowY = 748 + Math.floor(idx / 2) * 140;
      return `<text x="${colX}" y="${rowY}" font-family="Barlow Condensed, Archivo, sans-serif" font-size="48" font-weight="800" fill="#121413"${fitTextAttr(st.title, 490, 48, 0.56)}>${xmlEsc(st.title)}</text>
              <text x="${colX}" y="${rowY + 34}" font-family="JetBrains Mono, monospace" font-size="21" fill="#57544D"${fitTextAttr(st.sub, 490, 21)}>${xmlEsc(st.sub)}</text>`;
    })
    .join('');

  const prGridSvg = topPrs
    .map((row, idx) => {
      const colX = idx < 2 ? 76 : 620;
      const ry = 1134 + (idx % 2) * 68;
      const trail = row.isMatchedIn12Mo
        ? `${row.trailing12MoBest!.displayTime} ★`
        : row.trailing12MoBest
          ? `${row.allTimeBest!.displayTime} / ${row.trailing12MoBest.displayTime}`
          : row.allTimeBest!.displayTime;
      return `<text x="${colX}" y="${ry}" font-family="Archivo, sans-serif" font-size="28" font-weight="700" fill="#121413">${xmlEsc(row.label)}</text>
              <text x="${colX + 490}" y="${ry}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="25" font-weight="700" fill="${row.isMatchedIn12Mo ? '#1E4D36' : '#121413'}"${fitTextAttr(trail, 310, 25)}>${xmlEsc(trail)}</text>`;
    })
    .join('');

  // Never fabricate sine waves! Only draw cumulative curve from real monthly totals.
  const cumVals = data.monthlyMeters12.length === 12 ? data.monthlyMeters12 : [];
  const cumTot = cumVals.reduce((s, v) => s + v, 0);
  let cumCurveSvg = '';
  if (cumVals.length === 12 && cumTot > 0) {
    let runningCum = 0;
    const cumPts = cumVals
      .map((v, i) => {
        runningCum += v;
        return `${(76 + (i / 11) * 1048).toFixed(1)},${(638 - (runningCum / cumTot) * 164).toFixed(1)}`;
      })
      .join(' L');
    cumCurveSvg = `<path d="M76,638 L${cumPts}" fill="none" stroke="#B83A24" stroke-width="6"/>
      <line x1="76" y1="638" x2="1124" y2="474" stroke="#121413" stroke-width="2" stroke-dasharray="10 8" opacity="0.45"/>`;
  } else {
    cumCurveSvg = `<line x1="76" y1="638" x2="1124" y2="638" stroke="#CFC9BC" stroke-width="3" stroke-dasharray="8 8"/>`;
  }

  const rightHeaderCallout =
    has('plan_compliance') && data.highlights.planCompliance.compliancePct !== null
      ? `${data.highlights.planCompliance.compliancePct}% COMPLIANCE`
      : `${data.activeWeeklyStreak}-WK STREAK`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="#F6F3EC"/>
    <rect width="${W}" height="16" fill="#121413"/>
    <text x="76" y="88" font-family="JetBrains Mono, monospace" font-size="24" font-weight="700" fill="#121413">${xmlEsc(editionUpper)}</text>
    <text x="1124" y="88" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" fill="#57544D"${fitTextAttr(data.locationLabel || 'MeetReady', 480, 22)}>${xmlEsc(data.locationLabel || 'MeetReady')}</text>
    <line x1="76" y1="114" x2="1124" y2="114" stroke="#121413" stroke-width="3"/>
    <text x="76" y="206" font-family="Barlow Condensed, Archivo, sans-serif" font-size="78" font-weight="800" fill="#121413"${fitTextAttr(athleteUpper, 720, 78, 0.56)}>${xmlEsc(athleteUpper)}</text>
    <text x="1124" y="196" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" font-weight="700" fill="#1E4D36"${fitTextAttr(rightHeaderCallout, 290, 22)}>${xmlEsc(rightHeaderCallout)}</text>
    <line x1="76" y1="242" x2="1124" y2="242" stroke="#CFC9BC" stroke-width="2"/>
    <text x="76" y="420" font-family="Barlow Condensed, Archivo, sans-serif" font-size="194" font-weight="800" fill="#121413"${fitTextAttr(distVal, 640, 194, 0.56)}>${xmlEsc(distVal)}</text>
    <text x="1124" y="346" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="28" font-weight="700" fill="#B83A24">${data.distanceUnit.toUpperCase()}</text>
    <text x="1124" y="392" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="25" fill="#121413">${plural(data.runCount, 'run', 'runs')} · ${xmlEsc(elevVal)}</text>
    <text x="1124" y="430" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="23" fill="#57544D">Avg GAP ${xmlEsc(data.avgGapLabel)}</text>
    ${cumCurveSvg}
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
    <text x="1124" y="1441" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="22" fill="#57544D">CAREER ${xmlEsc(careerVal)} ${data.distanceUnit.toUpperCase()}</text>
  </svg>`;
}

export function downloadSvgString(svgMarkup: string, fileName: string): void {
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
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
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG poster.'))),
        'image/png'
      );
    });
    const pngUrl = URL.createObjectURL(pngBlob);
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(pngUrl), 1500);
  } finally {
    URL.revokeObjectURL(url);
  }
}
