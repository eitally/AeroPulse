import type { CoachComplexityTier, VdotPodIntensity } from '../types.ts';

export function isEssentialsCoachMode(tier?: CoachComplexityTier): boolean {
  return tier !== 'PRO';
}

export function formatCoachPaceIntensityLabel(
  intensity: VdotPodIntensity,
  tier?: CoachComplexityTier
): string {
  const essentials = isEssentialsCoachMode(tier);
  switch (intensity) {
    case 'EASY':
      return essentials ? 'Easy / Stride' : 'Easy / Aerobic (Z2)';
    case 'SUB_THRESHOLD':
      return essentials ? 'Steady Aerobic Tempo' : 'Sub-Threshold';
    case 'THRESHOLD_CV':
      return essentials ? 'Tempo / Cruise Pace' : 'Threshold / CV (T-Pace)';
    case 'INTERVAL_VO2':
      return essentials ? 'Hard Repeats (5K Pace)' : 'VO2max / I-Pace (5K)';
    case 'RACE_3200M':
      return '3200m / 2-Mile Pace';
    case 'RACE_1600M':
      return 'Mile / 1600m Pace';
    case 'RACE_800M':
      return '800m Pace';
    case 'RACE_400M':
      return '400m Pace';
    default:
      return String(intensity);
  }
}

export function getCoachAutoRegCopy(tier?: CoachComplexityTier): {
  formatFadeBadge: (fadePct: number, dPrimeBalancePct: number) => string;
  convertLabel: string;
  endEarlyLabel: string;
} {
  if (isEssentialsCoachMode(tier)) {
    return {
      formatFadeBadge: (fadePct) =>
        `Fade ${fadePct >= 0 ? '+' : ''}${fadePct.toFixed(1)}%`,
      convertLabel: 'Ease Pace (Tempo)',
      endEarlyLabel: 'Finish Workout Early',
    };
  }
  return {
    formatFadeBadge: (fadePct, dPrimeBalancePct) =>
      `Fade ${fadePct >= 0 ? '+' : ''}${fadePct.toFixed(1)}% · D' ${dPrimeBalancePct}%`,
    convertLabel: 'Convert Remaining to CV',
    endEarlyLabel: 'End Session (85% Stimulus)',
  };
}

export function getEventSeedMarkPlaceholder(eventCode: string): string {
  const upper = (eventCode || '').trim().toUpperCase();
  if (/^(60|100)M?$/.test(upper)) return 'e.g. 11.40';
  if (/^200M?$/.test(upper)) return 'e.g. 23.10';
  if (/^400M?$/.test(upper)) return 'e.g. 52.40';
  if (/^800M?$/.test(upper)) return 'e.g. 2:04.5';
  if (/^(1500|1600|MILE)/.test(upper)) return 'e.g. 4:35.0';
  if (/^(3000|3200|2MILE|5000|5K)/.test(upper)) return 'e.g. 10:15.0';
  if (/HURDLE|100H|110H|300H|400H/.test(upper)) return 'e.g. 15.20';
  if (/4X100/.test(upper)) return 'e.g. 43.20';
  if (/4X400/.test(upper)) return 'e.g. 3:28.0';
  if (/4X800/.test(upper)) return 'e.g. 8:15.0';
  if (/^(LJ|TJ|LONG|TRIPLE)/.test(upper)) return `e.g. 21' 6" or 6.55m`;
  if (/^(HJ|HIGH)/.test(upper)) return `e.g. 6' 2" or 1.88m`;
  if (/^(PV|POLE)/.test(upper)) return `e.g. 13' 0" or 3.96m`;
  if (/^(SP|DT|JT|HT|SHOT|DISC|JAV|HAMMER)/.test(upper)) return `e.g. 48' 4" or 14.73m`;
  return 'Seed time or mark (optional)';
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmed = raw.trimStart();
  const safe =
    trimmed.startsWith('=') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('-') ||
    trimmed.startsWith('@')
      ? `'${raw}`
      : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface FieldFlightCsvRow {
  athleteName: string;
  eventLabel: string;
  bestMarkDisplay: string;
  attemptsSummary: string;
  contacts: number;
}

export function buildFieldFlightSheetCsv(params: {
  dateIso: string;
  eventLabel: string;
  rows: FieldFlightCsvRow[];
}): string {
  const header = ['Date', 'Event', 'Athlete', 'Best Mark', 'Attempts', 'Contacts'];
  const lines = [header.map(escapeCsvCell).join(',')];
  for (const row of params.rows) {
    lines.push(
      [
        params.dateIso,
        row.eventLabel || params.eventLabel,
        row.athleteName,
        row.bestMarkDisplay || '—',
        row.attemptsSummary || '—',
        String(row.contacts),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}
