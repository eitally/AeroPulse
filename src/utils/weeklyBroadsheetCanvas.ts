import type { DistanceUnit } from '../types';
import type { WeeklyBroadsheetDigest } from '../physiology/weeklyBroadsheetEngine';

const DISPLAY_FONT = '"Barlow Condensed", "Archivo", system-ui, sans-serif';
const SANS_FONT = '"Archivo", system-ui, sans-serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, monospace';

function formatDist(meters: number, unit: DistanceUnit): string {
  const val = unit === 'mi' ? meters / 1609.344 : meters / 1000;
  return `${val.toFixed(1)}`;
}

function formatPace(secsPerKm: number, unit: DistanceUnit): string {
  const perUnit = unit === 'mi' ? secsPerKm * 1.609344 : secsPerKm;
  const whole = Math.max(1, Math.round(perUnit));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}/${unit}`;
}

export function renderWeeklyBroadsheetCard(
  canvas: HTMLCanvasElement,
  digest: WeeklyBroadsheetDigest,
  athleteName: string,
  distanceUnit: DistanceUnit
): void {
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Stadium Chalk background
  ctx.fillStyle = '#F6F3EC';
  ctx.fillRect(0, 0, W, H);

  // Subtle editorial border frame
  ctx.strokeStyle = '#DDD8CC';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, W - 96, H - 96);

  // Top Mondo Clay accent rule
  ctx.fillStyle = '#B83A24';
  ctx.fillRect(88, 92, 92, 8);

  // Masthead kicker
  ctx.fillStyle = '#57544D';
  ctx.font = `700 22px ${MONO_FONT}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(`MeetReady Weekly Broadsheet  ·  ${digest.weekRangeLabel.toUpperCase()}`, 88, 122);

  // Athlete name
  ctx.fillStyle = '#121413';
  ctx.font = `800 32px ${SANS_FONT}`;
  ctx.fillText(athleteName || 'MeetReady Athlete', 88, 166);

  // Hero Volume figure
  ctx.fillStyle = '#121413';
  ctx.font = `800 188px ${DISPLAY_FONT}`;
  const distStr = formatDist(digest.totalDistanceMeters, distanceUnit);
  ctx.fillText(distStr, 84, 224);
  const numW = ctx.measureText(distStr).width;
  ctx.fillStyle = '#B83A24';
  ctx.font = `800 58px ${DISPLAY_FONT}`;
  ctx.fillText(distanceUnit.toUpperCase(), 84 + numW + 18, 326);

  // Sub-line
  const deltaStr =
    digest.volumeDeltaPct !== null
      ? `  ·  ${digest.volumeDeltaPct >= 0 ? '+' : ''}${digest.volumeDeltaPct}% VS PREV WK`
      : '';
  ctx.fillStyle = '#57544D';
  ctx.font = `600 24px ${MONO_FONT}`;
  ctx.fillText(
    `${digest.runCount} RUNS  ·  ${digest.totalTss} TSS${deltaStr}`,
    88,
    430
  );

  // Hairline divider
  ctx.strokeStyle = '#DDD8CC';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(88, 492);
  ctx.lineTo(W - 88, 492);
  ctx.stroke();

  // 3-Column KPI Strip
  const colW = (W - 176) / 3;
  const kpis = [
    {
      label: 'FITNESS (CTL)',
      value: digest.ctlEnd.toFixed(1),
      sub: `${digest.ctlDelta >= 0 ? '+' : ''}${digest.ctlDelta.toFixed(1)} this wk`,
      color: '#1E4D36',
    },
    {
      label: 'FORM (TSB)',
      value: `${digest.tsbEnd >= 0 ? '+' : ''}${digest.tsbEnd.toFixed(1)}`,
      sub: digest.formTag.toUpperCase(),
      color: digest.tsbEnd >= 0 ? '#1E4D36' : '#B83A24',
    },
    {
      label: 'CONSISTENCY',
      value: `${digest.streakWeeks}w`,
      sub: `${digest.runCount}/7 days logged`,
      color: '#121413',
    },
  ];
  kpis.forEach((k, i) => {
    const x = 88 + i * colW;
    ctx.fillStyle = '#57544D';
    ctx.font = `700 18px ${MONO_FONT}`;
    ctx.fillText(k.label, x, 522);
    ctx.fillStyle = k.color;
    ctx.font = `800 72px ${DISPLAY_FONT}`;
    ctx.fillText(k.value, x, 550);
    ctx.fillStyle = '#57544D';
    ctx.font = `600 19px ${MONO_FONT}`;
    ctx.fillText(k.sub, x, 634);
  });

  // Divider
  ctx.strokeStyle = '#DDD8CC';
  ctx.beginPath();
  ctx.moveTo(88, 690);
  ctx.lineTo(W - 88, 690);
  ctx.stroke();

  // 7-Day M T W R F S S Bar Chart
  ctx.fillStyle = '#57544D';
  ctx.font = `700 18px ${MONO_FONT}`;
  ctx.fillText('DAILY VOLUME RHYTHM', 88, 720);

  const maxBar = Math.max(
    ...digest.days.map((d) => d.distanceMeters || 0),
    1600
  );
  const chartX = 88;
  const chartW = W - 176;
  const barGap = 24;
  const barW = (chartW - barGap * 6) / 7;
  const chartBottomY = 930;
  const maxBarH = 165;

  digest.days.forEach((d, idx) => {
    const x = chartX + idx * (barW + barGap);
    const h = d.distanceMeters > 0 ? Math.max(18, (d.distanceMeters / maxBar) * maxBarH) : 6;
    const y = chartBottomY - h;
    ctx.fillStyle = d.distanceMeters <= 0 ? '#E5E0D4' : d.isKeyDay ? '#B83A24' : '#1E4D36';
    ctx.fillRect(x, y, barW, h);

    if (d.distanceMeters > 0) {
      ctx.fillStyle = '#121413';
      ctx.font = `700 18px ${MONO_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(formatDist(d.distanceMeters, distanceUnit), x + barW / 2, y - 28);
    }

    ctx.fillStyle = '#57544D';
    ctx.font = `700 20px ${MONO_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(d.label, x + barW / 2, chartBottomY + 14);
  });
  ctx.textAlign = 'left';

  // Highlight Session + Next Key Session
  ctx.strokeStyle = '#DDD8CC';
  ctx.beginPath();
  ctx.moveTo(88, 996);
  ctx.lineTo(W - 88, 996);
  ctx.stroke();

  if (digest.highlightSession) {
    const h = digest.highlightSession;
    ctx.fillStyle = '#B83A24';
    ctx.font = `700 18px ${MONO_FONT}`;
    ctx.fillText(h.isRace ? 'RACE HIGHLIGHT' : 'KEY SESSION', 88, 1024);
    ctx.fillStyle = '#121413';
    ctx.font = `800 38px ${SANS_FONT}`;
    ctx.fillText(h.name.slice(0, 34), 88, 1054);
    const paceStr = h.avgPaceSecsPerKm ? `  ·  ${formatPace(h.avgPaceSecsPerKm, distanceUnit)}` : '';
    const hrStr = h.avgHr ? `  ·  ${h.avgHr} bpm` : '';
    ctx.fillStyle = '#57544D';
    ctx.font = `600 22px ${MONO_FONT}`;
    ctx.fillText(
      `${formatDist(h.distanceMeters, distanceUnit)} ${distanceUnit}${paceStr}${hrStr}  ·  ${h.tss} TSS`,
      88,
      1104
    );
  }

  if (digest.nextKeySession) {
    ctx.fillStyle = '#1E4D36';
    ctx.font = `700 18px ${MONO_FONT}`;
    ctx.fillText(`NEXT KEY  ·  ${digest.nextKeySession.dateIso}`, 88, 1156);
    ctx.fillStyle = '#121413';
    ctx.font = `700 28px ${SANS_FONT}`;
    ctx.fillText(
      `${digest.nextKeySession.name.slice(0, 38)} (${digest.nextKeySession.plannedDurationMins}m)`,
      88,
      1184
    );
  }

  // Footer Colophon
  ctx.strokeStyle = '#121413';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(88, 1244);
  ctx.lineTo(W - 88, 1244);
  ctx.stroke();

  ctx.fillStyle = '#121413';
  ctx.font = `800 24px ${SANS_FONT}`;
  ctx.fillText('MeetReady', 88, 1264);
  ctx.fillStyle = '#57544D';
  ctx.font = `600 20px ${MONO_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('meetready.app  ·  @meetready.app', W - 88, 1267);
  ctx.textAlign = 'left';
}
