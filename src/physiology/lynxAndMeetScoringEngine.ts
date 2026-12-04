/**
 * FinishLynx `.lif` / FieldLynx `.lff` / Live Team Scoreboard & Thermal Safety Engine
 *
 * Pure, self-contained Node 22 native TypeScript ESM module (explicit `.ts` extensions on
 * all relative imports) shared by both the browser PWA and Express/Vercel serverless routes.
 */

import type {
  FieldOfficialAthleteMarks,
  FieldOfficialAttemptRecord,
  PublicFieldOfficialPassPayload,
  PublicMeetHeatGroup,
  PublicMeetParticipantEntry,
  PublicMeetProgramPayload,
  PublicMeetScoreboardSummary,
  PublicMeetScoringFormat,
  PublicMeetTeamScoreRow,
} from '../types.ts';

type MeetGender = 'M' | 'F' | 'NONBINARY';

export interface StadiumThermalAndWindResult {
  tempF?: number;
  dewPointF?: number;
  windMps?: number;
  thermalSum?: number;
  thermalAdvisory: 'NORMAL' | 'CAUTION' | 'HEAT_ABORT';
  isWindLegal: boolean;
}

export interface ParsedFinishLynxLifRow {
  placeRaw: string;
  place?: string;
  placeNumeric?: number;
  bibNumber?: string;
  lane?: string;
  lastName: string;
  firstName: string;
  athleteName: string;
  schoolName: string;
  isRelay?: boolean;
  relayTeamCode?: string;
  officialResult: string;
  officialTimeSecs?: number;
  license?: string;
  delta?: string;
  reactionTime?: string;
  splits?: string[];
  splitSecs?: number[];
  statusCode?: 'DNS' | 'DNF' | 'DQ' | 'FS';
}

export interface ParsedFinishLynxLif {
  eventNumber: number;
  roundNumber: number;
  heatNumber: number;
  eventTitle: string;
  eventCode: string;
  eventLabel: string;
  genderDivision?: MeetGender;
  division: string;
  wind?: string;
  windMps?: number;
  isWindLegal: boolean;
  isField: boolean;
  isRelay: boolean;
  rows: ParsedFinishLynxLifRow[];
}

interface EventSpec {
  code: string;
  label: string;
  category: 'TRACK' | 'RELAY' | 'FIELD';
  lffEventNum: number;
}

const LYNX_EVENT_SPECS: ReadonlyArray<EventSpec> = [
  { code: '55m', label: '55m Dash', category: 'TRACK', lffEventNum: 1 },
  { code: '60m', label: '60m Dash', category: 'TRACK', lffEventNum: 2 },
  { code: '100m', label: '100m Dash', category: 'TRACK', lffEventNum: 3 },
  { code: '200m', label: '200m Dash', category: 'TRACK', lffEventNum: 4 },
  { code: '400m', label: '400m Dash', category: 'TRACK', lffEventNum: 5 },
  { code: '800m', label: '800m Run', category: 'TRACK', lffEventNum: 6 },
  { code: '1500m', label: '1500m Run', category: 'TRACK', lffEventNum: 7 },
  { code: '1600m', label: '1600m / Mile', category: 'TRACK', lffEventNum: 8 },
  { code: 'Mile', label: '1 Mile Run', category: 'TRACK', lffEventNum: 9 },
  { code: '3000m', label: '3000m Run', category: 'TRACK', lffEventNum: 10 },
  { code: '3000mSC', label: '3000m Steeplechase', category: 'TRACK', lffEventNum: 11 },
  { code: '3200m', label: '3200m / 2-Mile', category: 'TRACK', lffEventNum: 12 },
  { code: '5000m', label: '5000m Run', category: 'TRACK', lffEventNum: 13 },
  { code: '10000m', label: '10,000m Run', category: 'TRACK', lffEventNum: 14 },
  { code: '55mH', label: '55m Hurdles', category: 'TRACK', lffEventNum: 15 },
  { code: '60mH', label: '60m Hurdles', category: 'TRACK', lffEventNum: 16 },
  { code: '100mH', label: '100m Hurdles', category: 'TRACK', lffEventNum: 17 },
  { code: '110mH', label: '110m Hurdles', category: 'TRACK', lffEventNum: 18 },
  { code: '300mH', label: '300m Hurdles', category: 'TRACK', lffEventNum: 19 },
  { code: '400mH', label: '400m Hurdles', category: 'TRACK', lffEventNum: 20 },
  { code: '4x100m', label: '4×100m Relay', category: 'RELAY', lffEventNum: 21 },
  { code: '4x200m', label: '4×200m Relay', category: 'RELAY', lffEventNum: 22 },
  { code: '4x400m', label: '4×400m Relay', category: 'RELAY', lffEventNum: 23 },
  { code: '4x800m', label: '4×800m Relay', category: 'RELAY', lffEventNum: 24 },
  { code: '4x1600m', label: '4×1600m Relay', category: 'RELAY', lffEventNum: 25 },
  { code: '4xMile', label: '4×Mile Relay', category: 'RELAY', lffEventNum: 26 },
  { code: 'SMR', label: 'Sprint Medley Relay (SMR)', category: 'RELAY', lffEventNum: 27 },
  { code: 'DMR', label: 'Distance Medley Relay (DMR)', category: 'RELAY', lffEventNum: 28 },
  { code: 'LJ', label: 'Long Jump', category: 'FIELD', lffEventNum: 31 },
  { code: 'TJ', label: 'Triple Jump', category: 'FIELD', lffEventNum: 32 },
  { code: 'HJ', label: 'High Jump', category: 'FIELD', lffEventNum: 33 },
  { code: 'PV', label: 'Pole Vault', category: 'FIELD', lffEventNum: 34 },
  { code: 'SP', label: 'Shot Put', category: 'FIELD', lffEventNum: 35 },
  { code: 'DISCUS', label: 'Discus', category: 'FIELD', lffEventNum: 36 },
  { code: 'JAVELIN', label: 'Javelin', category: 'FIELD', lffEventNum: 37 },
  { code: 'HAMMER', label: 'Hammer', category: 'FIELD', lffEventNum: 38 },
  { code: 'WT', label: 'Weight Throw', category: 'FIELD', lffEventNum: 39 },
];

const SPEC_BY_LOWER = new Map<string, EventSpec>(
  LYNX_EVENT_SPECS.map((s) => [s.code.toLowerCase(), s])
);

const STATUS_CODE_SET = new Set(['DNS', 'DNF', 'DQ', 'FS']);
const NON_SCORING_MARK_SET = new Set(['DNS', 'DNF', 'DQ', 'FS', 'NM', 'NH', 'ND', 'NT', 'SCR', 'FOUL']);

/**
 * Evaluates stadium thermal stress using the Hadley index (`tempF + dewPointF`)
 * and World Athletics / NFHS wind legality (`windMps <= 2.0`).
 */
export function evaluateStadiumThermalAndWind(input: {
  tempF?: number;
  dewPointF?: number;
  windMps?: number;
}): StadiumThermalAndWindResult {
  const tempF =
    typeof input.tempF === 'number' && Number.isFinite(input.tempF)
      ? Math.round(input.tempF * 10) / 10
      : undefined;
  const dewPointF =
    typeof input.dewPointF === 'number' && Number.isFinite(input.dewPointF)
      ? Math.round(input.dewPointF * 10) / 10
      : undefined;
  const windMps =
    typeof input.windMps === 'number' && Number.isFinite(input.windMps)
      ? Math.round(input.windMps * 10) / 10
      : undefined;

  const thermalSum =
    tempF !== undefined && dewPointF !== undefined
      ? Math.round((tempF + dewPointF) * 10) / 10
      : undefined;

  let thermalAdvisory: 'NORMAL' | 'CAUTION' | 'HEAT_ABORT' = 'NORMAL';
  if (thermalSum !== undefined) {
    if (thermalSum >= 180) {
      thermalAdvisory = 'HEAT_ABORT';
    } else if (thermalSum >= 150) {
      thermalAdvisory = 'CAUTION';
    }
  }

  const isWindLegal = windMps === undefined ? true : windMps <= 2.0;

  return {
    ...(tempF !== undefined ? { tempF } : {}),
    ...(dewPointF !== undefined ? { dewPointF } : {}),
    ...(windMps !== undefined ? { windMps } : {}),
    ...(thermalSum !== undefined ? { thermalSum } : {}),
    thermalAdvisory,
    isWindLegal,
  };
}

/**
 * Rounds a raw hand-timed duration UP to the next slower tenth of a second per NFHS Rule 3-9-4.
 */
export function roundHandTimeUpToSlowerTenth(rawSecs: number): number {
  if (!Number.isFinite(rawSecs) || rawSecs <= 0) return 0;
  return Math.ceil(Number((rawSecs * 10).toFixed(6))) / 10;
}

/**
 * Formats seconds into NFHS hand-timed display precision (0.1s, rounded UP to the slower tenth).
 * e.g., 10.81 -> "10.9", 296.82 -> "4:56.9", 256.40 -> "4:16.4"
 */
export function formatNfhsHandTimedDisplay(rawSecs: number): string {
  if (!Number.isFinite(rawSecs) || rawSecs <= 0) return '0.0';
  const totalTenths = Math.ceil(Number((rawSecs * 10).toFixed(6)));
  const tenths = totalTenths % 10;
  const wholeSecsTotal = Math.floor(totalTenths / 10);
  const hours = Math.floor(wholeSecsTotal / 3600);
  const mins = Math.floor((wholeSecsTotal % 3600) / 60);
  const secs = wholeSecsTotal % 60;

  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  if (mins === 0) {
    return `${secs}.${tenths}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatOrdinalPlace(place: number): string {
  const n = Math.round(place);
  if (!Number.isFinite(n) || n <= 0) return '';
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const mod10 = n % 10;
  if (mod10 === 1) return `${n}st`;
  if (mod10 === 2) return `${n}nd`;
  if (mod10 === 3) return `${n}rd`;
  return `${n}th`;
}

export function formatWindMps(windMps?: number): string | undefined {
  if (typeof windMps !== 'number' || !Number.isFinite(windMps)) return undefined;
  const rounded = Math.round(windMps * 10) / 10;
  if (rounded > 0) return `+${rounded.toFixed(1)}`;
  if (rounded === 0) return '0.0';
  return rounded.toFixed(1);
}

function parseCsvFields(line: string, delim: ',' | ';'): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function escapeCsvField(val: string): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function extractGender(raw: string): MeetGender | undefined {
  if (/\b(?:girls?|women'?s?|female)\b/i.test(raw)) return 'F';
  if (/\b(?:boys?|men'?s?|male)\b/i.test(raw)) return 'M';
  if (/\bnon[-\s]?binary\b/i.test(raw)) return 'NONBINARY';
  return undefined;
}

function extractDivision(raw: string): string {
  if (/\bfrosh\s*\/?\s*soph|\bf\/s\b|\bfreshman\b/i.test(raw)) return 'Frosh/Soph';
  if (/\bjunior\s+varsity|\bjv\b/i.test(raw)) return 'Junior Varsity';
  if (/\bopen\b/i.test(raw)) return 'Open';
  return 'Varsity';
}

export function extractLifEventCode(raw: string, genderHint?: MeetGender): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const g = extractGender(s) ?? genderHint;

  const patterns: Array<[RegExp, string]> = [
    [/\b4\s*[x×]\s*1600(?:\s*(?:m|meters?))?\b/i, '4x1600m'],
    [/\b4\s*[x×]\s*(?:1\s*)?mile\b/i, '4xMile'],
    [/\b4\s*[x×]\s*100(?:\s*(?:m|meters?))?\b/i, '4x100m'],
    [/\b4\s*[x×]\s*200(?:\s*(?:m|meters?))?\b/i, '4x200m'],
    [/\b4\s*[x×]\s*400(?:\s*(?:m|meters?))?\b/i, '4x400m'],
    [/\b4\s*[x×]\s*800(?:\s*(?:m|meters?))?\b/i, '4x800m'],
    [/\b(?:sprint\s+medley(?:\s+relay)?|smr)\b/i, 'SMR'],
    [/\b(?:distance\s+medley(?:\s+relay)?|dmr)\b/i, 'DMR'],
    [/\b(?:3,?000\s*(?:m|meters?)?\s*(?:sc|steeple(?:chase)?)|steeple(?:chase)?)\b/i, '3000mSC'],
    [/\b55\s*(?:m|meters?)?\s*(?:h|hurdles?)\b/i, '55mH'],
    [/\b60\s*(?:m|meters?)?\s*(?:h|hurdles?)\b/i, '60mH'],
    [/\b100\s*(?:m|meters?)?\s*(?:h|hurdles?)\b/i, '100mH'],
    [/\b110\s*(?:m|meters?)?\s*(?:h|hurdles?)\b/i, g === 'F' ? '100mH' : '110mH'],
    [/\b300\s*(?:m|meters?)?\s*(?:h|hurdles?)\b/i, '300mH'],
    [/\b400\s*(?:m|meters?)?\s*(?:h|hurdles?)\b/i, '400mH'],
    [/\b10,?000\s*(?:m|meters?)\b/i, '10000m'],
    [/\b5,?000\s*(?:m|meters?)\b/i, '5000m'],
    [/\b(?:3,?200\s*(?:m|meters?)|2\s*mile)\b/i, '3200m'],
    [/\b3,?000\s*(?:m|meters?)\b/i, '3000m'],
    [/\b1,?600\s*(?:m|meters?)\b/i, '1600m'],
    [/\b(?:1\s*)?mile\b/i, 'Mile'],
    [/\b1,?500\s*(?:m|meters?)\b/i, '1500m'],
    [/\b800\s*(?:m|meters?)\b/i, '800m'],
    [/\b400\s*(?:m|meters?)\b/i, '400m'],
    [/\b200\s*(?:m|meters?)\b/i, '200m'],
    [/\b100\s*(?:m|meters?)\b/i, '100m'],
    [/\b60\s*(?:m|meters?)\b/i, '60m'],
    [/\b55\s*(?:m|meters?)\b/i, '55m'],
    [/\b(?:long\s+jump|lj)\b/i, 'LJ'],
    [/\b(?:triple\s+jump|tj)\b/i, 'TJ'],
    [/\b(?:high\s+jump|hj)\b/i, 'HJ'],
    [/\b(?:pole\s+vault|pv)\b/i, 'PV'],
    [/\b(?:shot\s+put|sp)\b/i, 'SP'],
    [/\b(?:weight\s+throw|wt)\b/i, 'WT'],
    [/\bdiscus\b/i, 'DISCUS'],
    [/\bjavelin\b/i, 'JAVELIN'],
    [/\bhammer\b/i, 'HAMMER'],
  ];

  for (const [re, code] of patterns) {
    if (re.test(s)) return code;
  }
  return null;
}

function isFieldCode(eventCode: string): boolean {
  const spec = SPEC_BY_LOWER.get(String(eventCode || '').trim().toLowerCase());
  if (spec) return spec.category === 'FIELD';
  return /^(?:lj|tj|hj|pv|sp|wt|discus|javelin|hammer)$/i.test(String(eventCode || '').trim());
}

function isRelayCode(eventCode: string): boolean {
  const spec = SPEC_BY_LOWER.get(String(eventCode || '').trim().toLowerCase());
  if (spec) return spec.category === 'RELAY';
  return /^4x|^smr$|^dmr$/i.test(String(eventCode || '').trim());
}

function isUnlanedDistanceCode(eventCode: string): boolean {
  const c = String(eventCode || '').trim().toLowerCase();
  if (
    c === '800m' ||
    c === '1500m' ||
    c === '1600m' ||
    c === 'mile' ||
    c === '3000m' ||
    c === '3000msc' ||
    c === '3200m' ||
    c === '5000m' ||
    c === '10000m' ||
    c === '4x800m' ||
    c === '4x1600m' ||
    c === '4xmile' ||
    c === 'dmr'
  ) {
    return true;
  }
  const distMatch = c.match(/^(\d{3,5})m$/);
  return Boolean(distMatch && Number(distMatch[1]) >= 800);
}

function resolveEventLabel(eventCode: string, fallbackTitle?: string): string {
  const spec = SPEC_BY_LOWER.get(String(eventCode || '').trim().toLowerCase());
  if (spec) return spec.label;
  return String(fallbackTitle || eventCode || 'Track Event').trim();
}

export function parseTrackTimeToSeconds(raw?: string): number | undefined {
  const s = String(raw || '').trim();
  if (!s || NON_SCORING_MARK_SET.has(s.toUpperCase())) return undefined;
  // Strip trailing hand-time or wind suffix letters like 'h' or 'a'
  const cleaned = s.replace(/[a-z]+$/i, '').trim();
  if (!cleaned) return undefined;

  const hms = cleaned.match(/^(\d{1,2}):(\d{2}):(\d{2}(?:\.\d{1,3})?)$/);
  if (hms) {
    const secs = Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
    return Number.isFinite(secs) && secs > 0 ? Math.round(secs * 1000) / 1000 : undefined;
  }

  const ms = cleaned.match(/^(\d{1,2}):(\d{2}(?:\.\d{1,3})?)$/);
  if (ms) {
    const secs = Number(ms[1]) * 60 + Number(ms[2]);
    return Number.isFinite(secs) && secs > 0 ? Math.round(secs * 1000) / 1000 : undefined;
  }

  const secOnly = cleaned.match(/^(\d{1,4}(?:\.\d{1,3})?)$/);
  if (secOnly) {
    const secs = Number(secOnly[1]);
    return Number.isFinite(secs) && secs > 0 ? Math.round(secs * 1000) / 1000 : undefined;
  }

  return undefined;
}

export function parseFieldMarkToMeters(raw?: string): number | undefined {
  const s = String(raw || '').trim();
  if (!s || NON_SCORING_MARK_SET.has(s.toUpperCase())) return undefined;

  // Feet-inches format: "22-03.25", "18-4.5", "6-02"
  const dashFtIn = s.match(/^(\d{1,3})-(\d{1,2}(?:\.\d{1,2})?)$/);
  if (dashFtIn) {
    const feet = Number(dashFtIn[1]);
    const inches = Number(dashFtIn[2]);
    if (Number.isFinite(feet) && Number.isFinite(inches)) {
      const meters = (feet * 12 + inches) * 0.0254;
      return meters > 0 ? Math.round(meters * 1000) / 1000 : undefined;
    }
  }

  // Prime feet-inches format: 18' 4.5" or 18'4"
  const primeFtIn = s.match(/^(\d{1,3})'\s*(\d{1,2}(?:\.\d{1,2})?)"?$/);
  if (primeFtIn) {
    const feet = Number(primeFtIn[1]);
    const inches = Number(primeFtIn[2]);
    if (Number.isFinite(feet) && Number.isFinite(inches)) {
      const meters = (feet * 12 + inches) * 0.0254;
      return meters > 0 ? Math.round(meters * 1000) / 1000 : undefined;
    }
  }

  // Metric meters: "6.45m", "14.22", "1.95"
  const metric = s.match(/^(\d{1,3}(?:\.\d{1,3})?)\s*m?$/i);
  if (metric) {
    const meters = Number(metric[1]);
    return Number.isFinite(meters) && meters > 0 ? Math.round(meters * 1000) / 1000 : undefined;
  }

  return undefined;
}

function parseWindFromHeaderCols(cols: string[]): number | undefined {
  for (let i = 4; i < cols.length; i += 1) {
    const raw = (cols[i] || '').trim();
    if (!raw || /^nwi$/i.test(raw)) continue;
    // Match explicit signed wind "+1.4", "-0.6", or "Wind: +1.2", or col 4 decimal like "1.4"
    const signedMatch = raw.match(/^(?:wind\s*[:=]?\s*)?([+-]\d{1,2}(?:\.\d{1,2})?)(?:\s*m\/s)?$/i);
    if (signedMatch) {
      const val = Number(signedMatch[1]);
      if (Number.isFinite(val) && Math.abs(val) <= 15) return Math.round(val * 10) / 10;
    }
    if (i === 4) {
      const plainDec = raw.match(/^(\d(?:\.\d{1,2}))(?:\s*m\/s)?$/i);
      if (plainDec) {
        const val = Number(plainDec[1]);
        if (Number.isFinite(val) && Math.abs(val) <= 15) return Math.round(val * 10) / 10;
      }
    }
  }
  return undefined;
}

/**
 * Parses a standard FinishLynx `.lif` CSV file (header + result rows).
 *
 * Header: `Event#,Round#,Heat#,EventName[,Wind,...]`
 * Rows: `Place,ID(Bib),Lane,LastName,FirstName,Affiliation,Time,License,Delta,ReacTime[,Split1,Split2,...]`
 */
export function parseFinishLynxLif(rawLif: string): ParsedFinishLynxLif {
  const safeText = String(rawLif || '').replace(/^\uFEFF/, '');
  const lines = safeText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return {
      eventNumber: 0,
      roundNumber: 1,
      heatNumber: 1,
      eventTitle: 'Track Event',
      eventCode: 'OPEN',
      eventLabel: 'Track Event',
      division: 'Varsity',
      isWindLegal: true,
      isField: false,
      isRelay: false,
      rows: [],
    };
  }

  const headerLine = lines[0];
  const delim: ',' | ';' =
    headerLine.includes(';') && !headerLine.includes(',') ? ';' : ',';
  const headerCols = parseCsvFields(headerLine, delim);

  const eventNumber = Math.max(0, Number.parseInt(headerCols[0] || '0', 10) || 0);
  const roundNumber = Math.max(1, Number.parseInt(headerCols[1] || '1', 10) || 1);
  const heatNumber = Math.max(1, Number.parseInt(headerCols[2] || '1', 10) || 1);
  const eventTitle = (headerCols[3] || 'Track Event').trim();
  const genderDivision = extractGender(eventTitle);
  const division = extractDivision(eventTitle);
  const eventCode = extractLifEventCode(eventTitle, genderDivision) || eventTitle.slice(0, 24) || 'OPEN';
  const eventLabel = resolveEventLabel(eventCode, eventTitle);
  const windMps = parseWindFromHeaderCols(headerCols);
  const wind = formatWindMps(windMps);
  const isWindLegal = windMps === undefined ? true : windMps <= 2.0;
  const isField = isFieldCode(eventCode);
  const isRelay = isRelayCode(eventCode);

  const rows: ParsedFinishLynxLifRow[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const rowLine = lines[i];
    const rowDelim: ',' | ';' =
      rowLine.includes(';') && !rowLine.includes(',') ? ';' : delim;
    const cols = parseCsvFields(rowLine, rowDelim);
    if (cols.length < 4) continue;

    const placeRaw = (cols[0] || '').trim();
    const bibNumber = (cols[1] || '').trim() || undefined;
    const lane = (cols[2] || '').trim() || undefined;
    const lastName = (cols[3] || '').trim();
    const firstName = (cols[4] || '').trim();
    const affiliation = (cols[5] || '').trim();
    const timeRaw = (cols[6] || '').trim();
    const license = (cols[7] || '').trim() || undefined;
    const delta = (cols[8] || '').trim() || undefined;
    const reactionTime = (cols[9] || '').trim() || undefined;

    if (!lastName && !firstName && !affiliation) continue;

    const placeUpper = placeRaw.toUpperCase();
    const timeUpper = timeRaw.toUpperCase();
    let statusCode: 'DNS' | 'DNF' | 'DQ' | 'FS' | undefined;
    if (STATUS_CODE_SET.has(placeUpper)) {
      statusCode = placeUpper as 'DNS' | 'DNF' | 'DQ' | 'FS';
    } else if (STATUS_CODE_SET.has(timeUpper)) {
      statusCode = timeUpper as 'DNS' | 'DNF' | 'DQ' | 'FS';
    }

    const parsedPlaceInt = /^\d{1,4}$/.test(placeRaw) ? Number.parseInt(placeRaw, 10) : undefined;
    const placeNumeric =
      !statusCode && parsedPlaceInt && parsedPlaceInt > 0 ? parsedPlaceInt : undefined;
    const place = statusCode
      ? statusCode
      : placeNumeric !== undefined
        ? formatOrdinalPlace(placeNumeric)
        : placeRaw || undefined;

    const officialTimeSecs = !statusCode ? parseTrackTimeToSeconds(timeRaw) : undefined;
    const officialResult = statusCode || timeRaw || (place || '');

    let athleteName = '';
    let schoolName = affiliation || 'Unattached';
    let rowIsRelay = isRelay;
    let relayTeamCode: string | undefined;

    if (!firstName && lastName) {
      const relayMatch =
        lastName.match(/^(.+?)\s+['"(\[]\s*([A-Z])\s*['")\]]$/i) ||
        (isRelay ? lastName.match(/^(.+?)\s+([A-D])$/) : null);
      if (relayMatch || isRelay) {
        rowIsRelay = true;
        relayTeamCode = relayMatch ? relayMatch[2].toUpperCase() : 'A';
        athleteName = lastName;
        schoolName = affiliation || (relayMatch ? relayMatch[1].trim() : lastName);
      } else {
        athleteName = lastName;
      }
    } else {
      athleteName = `${firstName} ${lastName}`.replace(/\s+/g, ' ').trim();
    }

    const rawSplits = cols
      .slice(10)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const parsedSplitSecs: number[] = [];
    for (const sp of rawSplits) {
      // FinishLynx split format may look like "1:08.45 (1:08.45)" — take leading time token
      const lead = sp.split(/\s+/)[0] || sp;
      const sec = parseTrackTimeToSeconds(lead);
      if (sec !== undefined) parsedSplitSecs.push(sec);
    }

    rows.push({
      placeRaw,
      ...(place ? { place } : {}),
      ...(placeNumeric !== undefined ? { placeNumeric } : {}),
      ...(bibNumber ? { bibNumber } : {}),
      ...(lane ? { lane } : {}),
      lastName,
      firstName,
      athleteName,
      schoolName,
      ...(rowIsRelay ? { isRelay: true, ...(relayTeamCode ? { relayTeamCode } : {}) } : {}),
      officialResult,
      ...(officialTimeSecs !== undefined ? { officialTimeSecs } : {}),
      ...(license ? { license } : {}),
      ...(delta ? { delta } : {}),
      ...(reactionTime ? { reactionTime } : {}),
      ...(rawSplits.length > 0 ? { splits: rawSplits } : {}),
      ...(parsedSplitSecs.length > 0 ? { splitSecs: parsedSplitSecs } : {}),
      ...(statusCode ? { statusCode } : {}),
    });
  }

  return {
    eventNumber,
    roundNumber,
    heatNumber,
    eventTitle,
    eventCode,
    eventLabel,
    ...(genderDivision ? { genderDivision } : {}),
    division,
    ...(wind ? { wind } : {}),
    ...(windMps !== undefined ? { windMps } : {}),
    isWindLegal,
    isField,
    isRelay,
    rows,
  };
}

function normalizeMatchText(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSchoolKey(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\b(?:high\s+school|hs|track|field)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function areEventCodesCompatible(codeA: string, codeB: string): boolean {
  const a = String(codeA || '').trim().toLowerCase();
  const b = String(codeB || '').trim().toLowerCase();
  if (a === b) return true;
  if ((a === '1600m' && b === 'mile') || (a === 'mile' && b === '1600m')) return true;
  return false;
}

function normalizeBib(bib?: string): string {
  const clean = String(bib || '').trim().replace(/^#/, '');
  if (!clean) return '';
  return clean.replace(/^0+(?=\d)/, '');
}

function formatHeatDisplayLabel(heat: {
  genderDivision?: MeetGender;
  eventCode: string;
  heatOrFlightNumber: number;
  isField?: boolean;
}): string {
  const genderPrefix =
    heat.genderDivision === 'F'
      ? 'Girls '
      : heat.genderDivision === 'M'
        ? 'Boys '
        : '';
  const unit = heat.isField ? 'Flight' : 'Heat';
  return `${genderPrefix}${heat.eventCode} · ${unit} ${heat.heatOrFlightNumber}`;
}

function participantMatchesLifRow(
  p: PublicMeetParticipantEntry,
  row: ParsedFinishLynxLifRow
): boolean {
  const pBib = normalizeBib(p.bibNumber);
  const rBib = normalizeBib(row.bibNumber);
  if (pBib && rBib && pBib === rBib) return true;

  const pName = normalizeMatchText(p.athleteName);
  const rName = normalizeMatchText(row.athleteName);
  const rReversed =
    row.firstName && row.lastName
      ? normalizeMatchText(`${row.lastName} ${row.firstName}`)
      : '';
  const pSchool = normalizeSchoolKey(p.schoolName);
  const rSchool = normalizeSchoolKey(row.schoolName);

  const schoolsCompatible =
    !pSchool ||
    !rSchool ||
    pSchool === rSchool ||
    (pSchool.length >= 3 && rSchool.includes(pSchool)) ||
    (rSchool.length >= 3 && pSchool.includes(rSchool));

  if (schoolsCompatible && pName && (pName === rName || (rReversed && pName === rReversed))) {
    return true;
  }

  // Relay match: same school + same relay team code
  if ((p.isRelay || row.isRelay) && schoolsCompatible) {
    const pCode = (p.relayTeamCode || 'A').toUpperCase();
    const rCode = (row.relayTeamCode || 'A').toUpperCase();
    if (pSchool && rSchool && pCode === rCode) {
      return true;
    }
  }

  return false;
}

/**
 * Non-destructively merges FinishLynx `.lif` Official FAT results into a meet program.
 *
 * IMMUTABLE FAT INVARIANT:
 * - Never deletes or overwrites existing `coachSplits`; always preserves `coachSplits` beneath FAT.
 * - Updates `heat.isScoredOfficial = true`, advances `nowOnTrackLabel`, and recomputes `scoreboard`.
 */
export function mergeFinishLynxLifIntoMeet(
  program: PublicMeetProgramPayload,
  parsedLif: ParsedFinishLynxLif
): PublicMeetProgramPayload {
  const clonedHeats: PublicMeetHeatGroup[] = (program.heats || []).map((h) => ({
    ...h,
    participants: h.participants.map((p) => ({
      ...p,
      ...(p.coachSplits ? { coachSplits: p.coachSplits.map((s) => ({ ...s, lapSplitsSecs: [...s.lapSplitsSecs] })) } : {}),
    })),
  }));

  // 1. Find best matching heat (respecting roundNumber so Finals never overwrite Prelims)
  const matchesRound = (h: PublicMeetHeatGroup) =>
    !h.roundNumber || !parsedLif.roundNumber || h.roundNumber === parsedLif.roundNumber;
  let targetIdx = clonedHeats.findIndex((h) => {
    if (!areEventCodesCompatible(h.eventCode, parsedLif.eventCode)) return false;
    if (h.heatOrFlightNumber !== parsedLif.heatNumber) return false;
    if (!matchesRound(h)) return false;
    if (h.genderDivision && parsedLif.genderDivision && h.genderDivision !== parsedLif.genderDivision) {
      return false;
    }
    return h.division.toLowerCase() === parsedLif.division.toLowerCase();
  });

  if (targetIdx === -1) {
    targetIdx = clonedHeats.findIndex((h) => {
      if (!areEventCodesCompatible(h.eventCode, parsedLif.eventCode)) return false;
      if (h.heatOrFlightNumber !== parsedLif.heatNumber) return false;
      if (!matchesRound(h)) return false;
      if (h.genderDivision && parsedLif.genderDivision && h.genderDivision !== parsedLif.genderDivision) {
        return false;
      }
      return true;
    });
  }

  if (targetIdx === -1 && parsedLif.rows.length > 0) {
    // Fallback: match heat containing same eventCode + matching round + matching bibNumber
    const rowBibs = new Set(parsedLif.rows.map((r) => normalizeBib(r.bibNumber)).filter(Boolean));
    if (rowBibs.size > 0) {
      targetIdx = clonedHeats.findIndex(
        (h) =>
          areEventCodesCompatible(h.eventCode, parsedLif.eventCode) &&
          matchesRound(h) &&
          h.participants.some((p) => rowBibs.has(normalizeBib(p.bibNumber)))
      );
    }
  }

  let totalIds = clonedHeats.reduce((sum, h) => sum + h.participants.length, 0);
  const nextOpaqueId = () => {
    totalIds += 1;
    return `pm_lif_${totalIds}`;
  };

  if (targetIdx !== -1) {
    const heat = clonedHeats[targetIdx];
    const matchedParticipantIndices = new Set<number>();

    for (const row of parsedLif.rows) {
      const pIdx = heat.participants.findIndex(
        (p, idx) => !matchedParticipantIndices.has(idx) && participantMatchesLifRow(p, row)
      );
      if (pIdx !== -1) {
        matchedParticipantIndices.add(pIdx);
        const existing = heat.participants[pIdx];
        heat.participants[pIdx] = {
          ...existing,
          timingProvenance: 'OFFICIAL_FAT',
          ...(row.officialResult ? { officialResult: row.officialResult } : {}),
          ...(row.officialTimeSecs !== undefined ? { officialTimeSecs: row.officialTimeSecs } : {}),
          ...(row.place ? { place: row.place } : {}),
          ...(row.placeNumeric !== undefined ? { placeNumeric: row.placeNumeric } : {}),
          ...(parsedLif.wind ? { wind: parsedLif.wind } : {}),
          ...(row.reactionTime ? { reactionTime: row.reactionTime } : {}),
          ...(row.bibNumber && !existing.bibNumber ? { bibNumber: row.bibNumber } : {}),
          // Explicitly preserve existing coachSplits untouched
          ...(existing.coachSplits ? { coachSplits: existing.coachSplits } : {}),
        };
      } else {
        const laneFormatted = row.lane
          ? isUnlanedDistanceCode(heat.eventCode)
            ? `Box/Hip ${row.lane}`
            : `Lane ${row.lane}`
          : undefined;
        heat.participants.push({
          id: nextOpaqueId(),
          eventCode: heat.eventCode,
          eventLabel: heat.eventLabel,
          division: heat.division,
          ...(heat.genderDivision ? { genderDivision: heat.genderDivision } : {}),
          ...(heat.isField
            ? { flight: heat.heatOrFlightNumber }
            : { heat: heat.heatOrFlightNumber }),
          ...(laneFormatted ? { laneOrHip: laneFormatted } : {}),
          ...(row.bibNumber ? { bibNumber: row.bibNumber } : {}),
          athleteName: row.athleteName,
          schoolName: row.schoolName,
          officialResult: row.officialResult,
          ...(row.officialTimeSecs !== undefined ? { officialTimeSecs: row.officialTimeSecs } : {}),
          ...(row.place ? { place: row.place } : {}),
          ...(row.placeNumeric !== undefined ? { placeNumeric: row.placeNumeric } : {}),
          ...(parsedLif.wind ? { wind: parsedLif.wind } : {}),
          ...(row.reactionTime ? { reactionTime: row.reactionTime } : {}),
          ...(heat.eventStartTime ? { eventStartTime: heat.eventStartTime } : {}),
          ...(heat.checkInCallTime ? { checkInCallTime: heat.checkInCallTime } : {}),
          ...(row.isRelay ? { isRelay: true, ...(row.relayTeamCode ? { relayTeamCode: row.relayTeamCode } : {}) } : {}),
          timingProvenance: 'OFFICIAL_FAT',
        });
      }
    }

    if (parsedLif.windMps !== undefined) {
      heat.windMps = parsedLif.windMps;
    }
    if (parsedLif.roundNumber !== undefined) {
      heat.roundNumber = parsedLif.roundNumber;
    }
    if (parsedLif.rows.length > 0) {
      heat.isScoredOfficial = true;
    }

    heat.participants.sort((a, b) => {
      const pa = a.placeNumeric ?? 9999;
      const pb = b.placeNumeric ?? 9999;
      if (pa !== pb) return pa - pb;
      return a.athleteName.localeCompare(b.athleteName);
    });
  } else if (parsedLif.rows.length > 0) {
    const gPart = (parsedLif.genderDivision || 'open').toLowerCase();
    const divPart = parsedLif.division.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const roundSuffix =
      parsedLif.roundNumber && parsedLif.roundNumber > 1 ? `-r${parsedLif.roundNumber}` : '';
    const heatKey = `${parsedLif.eventCode.toLowerCase()}-${gPart}-${divPart}${roundSuffix}-${parsedLif.isField ? 'f' : 'h'}${parsedLif.heatNumber}`;
    const newParticipants: PublicMeetParticipantEntry[] = parsedLif.rows.map((row) => {
      const laneFormatted = row.lane
        ? isUnlanedDistanceCode(parsedLif.eventCode)
          ? `Box/Hip ${row.lane}`
          : `Lane ${row.lane}`
        : undefined;
      return {
        id: nextOpaqueId(),
        eventCode: parsedLif.eventCode,
        eventLabel: parsedLif.eventLabel,
        division: parsedLif.division,
        ...(parsedLif.genderDivision ? { genderDivision: parsedLif.genderDivision } : {}),
        ...(parsedLif.isField
          ? { flight: parsedLif.heatNumber }
          : { heat: parsedLif.heatNumber }),
        ...(laneFormatted ? { laneOrHip: laneFormatted } : {}),
        ...(row.bibNumber ? { bibNumber: row.bibNumber } : {}),
        athleteName: row.athleteName,
        schoolName: row.schoolName,
        officialResult: row.officialResult,
        ...(row.officialTimeSecs !== undefined ? { officialTimeSecs: row.officialTimeSecs } : {}),
        ...(row.place ? { place: row.place } : {}),
        ...(row.placeNumeric !== undefined ? { placeNumeric: row.placeNumeric } : {}),
        ...(parsedLif.wind ? { wind: parsedLif.wind } : {}),
        ...(row.reactionTime ? { reactionTime: row.reactionTime } : {}),
        ...(row.isRelay ? { isRelay: true, ...(row.relayTeamCode ? { relayTeamCode: row.relayTeamCode } : {}) } : {}),
        timingProvenance: 'OFFICIAL_FAT',
      };
    });

    clonedHeats.push({
      heatKey,
      eventCode: parsedLif.eventCode,
      eventLabel: parsedLif.eventLabel,
      division: parsedLif.division,
      ...(parsedLif.genderDivision ? { genderDivision: parsedLif.genderDivision } : {}),
      isField: parsedLif.isField,
      heatOrFlightNumber: parsedLif.heatNumber,
      ...(parsedLif.roundNumber !== undefined ? { roundNumber: parsedLif.roundNumber } : {}),
      ...(parsedLif.windMps !== undefined ? { windMps: parsedLif.windMps } : {}),
      isScoredOfficial: true,
      participants: newParticipants,
    });
    targetIdx = clonedHeats.length - 1;
  }

  // Recompute schools & participantCount
  const schoolSet = new Set<string>();
  let participantCount = 0;
  for (const h of clonedHeats) {
    for (const p of h.participants) {
      schoolSet.add(p.schoolName);
      participantCount += 1;
    }
  }
  const schools = Array.from(schoolSet).sort((a, b) => a.localeCompare(b));

  // Advance nowOnTrackLabel to reflect the just-finished / next active event
  const finishedHeat = targetIdx !== -1 ? clonedHeats[targetIdx] : undefined;
  const finishedLabel = finishedHeat
    ? formatHeatDisplayLabel(finishedHeat)
    : formatHeatDisplayLabel({
        genderDivision: parsedLif.genderDivision,
        eventCode: parsedLif.eventCode,
        heatOrFlightNumber: parsedLif.heatNumber,
        isField: parsedLif.isField,
      });

  const nextUnscoredTrackHeat = clonedHeats.find(
    (h, idx) => idx > targetIdx && !h.isField && !h.isScoredOfficial
  ) ?? clonedHeats.find((h) => !h.isField && !h.isScoredOfficial);

  const nextNowOnTrackLabel = nextUnscoredTrackHeat
    ? `${formatHeatDisplayLabel(nextUnscoredTrackHeat)} (after ${parsedLif.eventCode} H${parsedLif.heatNumber})`.slice(0, 120)
    : `${finishedLabel} · Official FAT`.slice(0, 120);

  const draft: PublicMeetProgramPayload = {
    ...program,
    schools,
    heats: clonedHeats,
    participantCount,
    nowOnTrackLabel: nextNowOnTrackLabel,
    updatedAt: new Date().toISOString(),
  };

  return {
    ...draft,
    scoreboard: computeMeetTeamScoreboard(draft, draft.scoringFormat),
  };
}

interface HorizontalEval {
  athlete: FieldOfficialAthleteMarks;
  legalMarksDesc: number[];
  bestMarkMeters?: number;
  bestDisplayMark: string;
  bestWindMps?: number;
}

interface VerticalEval {
  athlete: FieldOfficialAthleteMarks;
  bestMarkMeters?: number;
  bestDisplayMark: string;
  missesAtBestHeight: number;
  totalMissesUpToBest: number;
  eliminated: boolean;
}

function getAttemptHeightMeters(att: FieldOfficialAttemptRecord): number | undefined {
  if (typeof att.barHeightMeters === 'number' && Number.isFinite(att.barHeightMeters) && att.barHeightMeters > 0) {
    return Math.round(att.barHeightMeters * 1000) / 1000;
  }
  if (typeof att.markMeters === 'number' && Number.isFinite(att.markMeters) && att.markMeters > 0) {
    return Math.round(att.markMeters * 1000) / 1000;
  }
  return undefined;
}

/**
 * Ranks horizontal (LJ/TJ/SP/DISCUS/JAVELIN/HAMMER/WT) or vertical (HJ/PV) field-event flights
 * using World Athletics / NFHS rules including horizontal secondary-mark tiebreaks and
 * vertical countback (highest height -> fewest misses at best height -> fewest total misses up to best height).
 */
export function rankFieldOfficialMarks(
  athletes: FieldOfficialAthleteMarks[],
  isVertical: boolean
): FieldOfficialAthleteMarks[] {
  if (!Array.isArray(athletes) || athletes.length === 0) return [];

  if (!isVertical) {
    const evals: HorizontalEval[] = athletes.map((ath) => {
      const attempts = Array.isArray(ath.attempts) ? ath.attempts : [];
      const legalAttempts: Array<{ mark: number; display: string; wind?: number }> = [];

      for (const att of attempts) {
        if (att.isFoul || att.isPass) continue;
        const mark =
          typeof att.markMeters === 'number' && Number.isFinite(att.markMeters) && att.markMeters > 0
            ? Math.round(att.markMeters * 1000) / 1000
            : parseFieldMarkToMeters(att.displayMark);
        if (mark !== undefined && mark > 0) {
          legalAttempts.push({
            mark,
            display: att.displayMark?.trim() || `${mark.toFixed(2)}m`,
            wind:
              typeof att.windMps === 'number' && Number.isFinite(att.windMps)
                ? Math.round(att.windMps * 10) / 10
                : undefined,
          });
        }
      }

      // Sort legal attempts descending by distance; if equal, prefer legal wind (<= 2.0) then lower wind
      legalAttempts.sort((a, b) => {
        if (b.mark !== a.mark) return b.mark - a.mark;
        const aLegal = a.wind === undefined || a.wind <= 2.0 ? 1 : 0;
        const bLegal = b.wind === undefined || b.wind <= 2.0 ? 1 : 0;
        if (bLegal !== aLegal) return bLegal - aLegal;
        return (a.wind ?? 0) - (b.wind ?? 0);
      });

      const best = legalAttempts[0];
      return {
        athlete: ath,
        legalMarksDesc: legalAttempts.map((x) => x.mark),
        bestMarkMeters: best?.mark,
        bestDisplayMark: best ? best.display : 'NM',
        bestWindMps: best?.wind,
      };
    });

    const compareHorizontal = (a: HorizontalEval, b: HorizontalEval): number => {
      const aHas = a.bestMarkMeters !== undefined;
      const bHas = b.bestMarkMeters !== undefined;
      if (aHas && !bHas) return -1;
      if (!aHas && bHas) return 1;
      if (!aHas && !bHas) return 0;

      const maxLen = Math.max(a.legalMarksDesc.length, b.legalMarksDesc.length);
      for (let i = 0; i < maxLen; i += 1) {
        const ma = a.legalMarksDesc[i] ?? -1;
        const mb = b.legalMarksDesc[i] ?? -1;
        if (mb !== ma) return mb - ma;
      }
      return 0;
    };

    const sorted = [...evals].sort(
      (a, b) => compareHorizontal(a, b) || a.athlete.order - b.athlete.order
    );

    const out: FieldOfficialAthleteMarks[] = [];
    let prevEval: HorizontalEval | null = null;
    let prevPlace = 0;

    for (let i = 0; i < sorted.length; i += 1) {
      const cur = sorted[i];
      let place: number | undefined;
      if (cur.bestMarkMeters !== undefined) {
        if (prevEval && compareHorizontal(prevEval, cur) === 0) {
          place = prevPlace;
        } else {
          place = i + 1;
        }
        prevEval = cur;
        prevPlace = place;
      }

      const {
        bestMarkMeters: _dropBm,
        bestDisplayMark: _dropBd,
        bestWindMps: _dropBw,
        place: _dropPl,
        ...rest
      } = cur.athlete;

      out.push({
        ...rest,
        ...(cur.bestMarkMeters !== undefined ? { bestMarkMeters: cur.bestMarkMeters } : {}),
        bestDisplayMark: cur.bestDisplayMark,
        ...(cur.bestWindMps !== undefined ? { bestWindMps: cur.bestWindMps } : {}),
        ...(place !== undefined ? { place } : {}),
      });
    }

    return out;
  }

  // Vertical jump ranking (HJ / PV) with NFHS / World Athletics countback
  const vEvals: VerticalEval[] = athletes.map((ath) => {
    const attempts = Array.isArray(ath.attempts) ? ath.attempts : [];
    let bestMarkMeters: number | undefined;
    let bestDisplayMark = 'NH';
    let consecutiveMisses = 0;
    let eliminated = false;

    for (const att of attempts) {
      const outcome =
        att.outcome ||
        (att.isPass ? 'PASS' : att.isFoul ? 'MISS' : getAttemptHeightMeters(att) ? 'CLEAR' : undefined);
      const h = getAttemptHeightMeters(att);

      if (outcome === 'CLEAR') {
        consecutiveMisses = 0;
        if (h !== undefined && (bestMarkMeters === undefined || h > bestMarkMeters)) {
          bestMarkMeters = h;
          bestDisplayMark = att.displayMark?.trim() || `${h.toFixed(2)}m`;
        }
      } else if (outcome === 'MISS') {
        consecutiveMisses += 1;
        if (consecutiveMisses >= 3) {
          eliminated = true;
        }
      }
      // PASS neither resets consecutive misses nor increments them
    }

    let missesAtBestHeight = 0;
    let totalMissesUpToBest = 0;
    if (bestMarkMeters !== undefined) {
      for (const att of attempts) {
        const outcome = att.outcome || (att.isPass ? 'PASS' : att.isFoul ? 'MISS' : undefined);
        if (outcome !== 'MISS') continue;
        const h = getAttemptHeightMeters(att);
        if (h === undefined) continue;
        if (Math.abs(h - bestMarkMeters) < 0.0005) {
          missesAtBestHeight += 1;
        }
        if (h <= bestMarkMeters + 0.0005) {
          totalMissesUpToBest += 1;
        }
      }
    }

    return {
      athlete: ath,
      bestMarkMeters,
      bestDisplayMark,
      missesAtBestHeight,
      totalMissesUpToBest,
      eliminated,
    };
  });

  const compareVertical = (a: VerticalEval, b: VerticalEval): number => {
    const aHas = a.bestMarkMeters !== undefined;
    const bHas = b.bestMarkMeters !== undefined;
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (!aHas && !bHas) return 0;

    if ((b.bestMarkMeters ?? 0) !== (a.bestMarkMeters ?? 0)) {
      return (b.bestMarkMeters ?? 0) - (a.bestMarkMeters ?? 0);
    }
    if (a.missesAtBestHeight !== b.missesAtBestHeight) {
      return a.missesAtBestHeight - b.missesAtBestHeight;
    }
    if (a.totalMissesUpToBest !== b.totalMissesUpToBest) {
      return a.totalMissesUpToBest - b.totalMissesUpToBest;
    }
    return 0;
  };

  const sortedV = [...vEvals].sort(
    (a, b) => compareVertical(a, b) || a.athlete.order - b.athlete.order
  );

  const out: FieldOfficialAthleteMarks[] = [];
  let prevEval: VerticalEval | null = null;
  let prevPlace = 0;

  for (let i = 0; i < sortedV.length; i += 1) {
    const cur = sortedV[i];
    let place: number | undefined;
    if (cur.bestMarkMeters !== undefined) {
      if (prevEval && compareVertical(prevEval, cur) === 0) {
        place = prevPlace;
      } else {
        place = i + 1;
      }
      prevEval = cur;
      prevPlace = place;
    }

    const {
      bestMarkMeters: _dropBm,
      bestDisplayMark: _dropBd,
      place: _dropPl,
      eliminated: _dropEl,
      ...rest
    } = cur.athlete;

    out.push({
      ...rest,
      ...(cur.bestMarkMeters !== undefined ? { bestMarkMeters: cur.bestMarkMeters } : {}),
      bestDisplayMark: cur.bestDisplayMark,
      ...(place !== undefined ? { place } : {}),
      eliminated: cur.eliminated,
    });
  }

  return out;
}

function splitAthleteLastFirst(athleteName: string): { lastName: string; firstName: string } {
  const clean = String(athleteName || '').trim();
  if (!clean) return { lastName: '', firstName: '' };
  if (clean.includes(',')) {
    const [last, first] = clean.split(',').map((s) => s.trim());
    return { lastName: last || '', firstName: first || '' };
  }
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return { lastName: parts[0], firstName: '' };
  return {
    lastName: parts[parts.length - 1],
    firstName: parts.slice(0, -1).join(' '),
  };
}

function formatLffTrialCell(att: FieldOfficialAttemptRecord, isVertical: boolean): string {
  if (att.isFoul) return 'F';
  if (att.isPass || att.outcome === 'PASS') return 'P';
  if (isVertical) {
    if (att.outcome === 'CLEAR') return 'O';
    if (att.outcome === 'MISS') return 'X';
  }
  if (typeof att.markMeters === 'number' && Number.isFinite(att.markMeters) && att.markMeters > 0) {
    return att.markMeters.toFixed(2);
  }
  return '';
}

/**
 * Generates standard FieldLynx `.lff` / Hy-Tek Meet Manager 8 results CSV text.
 *
 * Header: `${eventNum},1,${flightNumber},${eventLabel} ${division},M`
 * Rows: `Place,Bib,LastName,FirstName,School,BestMark,Wind,Trial1,Trial2,...`
 */
export function generateFieldLynxLffExport(pass: PublicFieldOfficialPassPayload): string {
  const spec = SPEC_BY_LOWER.get(String(pass.eventCode || '').trim().toLowerCase());
  const eventNum = spec?.lffEventNum ?? 30;
  const header = [
    String(eventNum),
    '1',
    String(Math.max(1, pass.flightNumber || 1)),
    escapeCsvField(`${pass.eventLabel} ${pass.division}`.trim()),
    'M',
  ].join(',');

  const ranked = rankFieldOfficialMarks(pass.athletes || [], pass.isVertical);
  const noMarkCode = pass.isVertical ? 'NH' : 'NM';

  const lines = [header];
  if (pass.isVertical && Array.isArray(pass.barProgressionMeters) && pass.barProgressionMeters.length > 0) {
    lines.push(
      ['', '', '', '', '', '', '', ...pass.barProgressionMeters.map((m) => m.toFixed(2))].join(',')
    );
  }
  const hasHorizontalWind = !pass.isVertical && /^(lj|tj|long jump|triple jump)$/i.test(pass.eventCode || '');
  for (const ath of ranked) {
    const placeCol = ath.place !== undefined ? String(ath.place) : noMarkCode;
    const bibCol = ath.bibNumber ? escapeCsvField(ath.bibNumber) : '';
    const { lastName, firstName } = splitAthleteLastFirst(ath.athleteName);
    const schoolCol = escapeCsvField(ath.schoolName || 'Unattached');
    const bestMarkCol =
      ath.bestMarkMeters !== undefined
        ? ath.bestMarkMeters.toFixed(2)
        : noMarkCode;
    const windCol =
      !pass.isVertical && ath.bestWindMps !== undefined
        ? formatWindMps(ath.bestWindMps) || ''
        : '';

    const trialCols: string[] = [];
    if (
      pass.isVertical &&
      Array.isArray(pass.barProgressionMeters) &&
      pass.barProgressionMeters.length > 0
    ) {
      // Group vertical attempts 1:1 per bar height (e.g. "", "O", "XO", "XXO", "XXX", "P") for Hy-Tek MM8 alignment
      for (const barM of pass.barProgressionMeters) {
        const atBar = (ath.attempts || []).filter(
          (att) =>
            att.barHeightMeters !== undefined && Math.abs(att.barHeightMeters - barM) <= 0.015
        );
        const series = atBar
          .map((att) =>
            att.outcome === 'PASS' || att.isPass
              ? 'P'
              : att.outcome === 'MISS' || att.isFoul
                ? 'X'
                : 'O'
          )
          .join('');
        trialCols.push(series);
      }
    } else {
      for (const att of ath.attempts || []) {
        trialCols.push(formatLffTrialCell(att, pass.isVertical));
        if (hasHorizontalWind) {
          trialCols.push(att.windMps !== undefined ? formatWindMps(att.windMps) || '' : '');
        }
      }
    }

    lines.push(
      [
        placeCol,
        bibCol,
        escapeCsvField(lastName),
        escapeCsvField(firstName),
        schoolCol,
        bestMarkCol,
        windCol,
        ...trialCols,
      ].join(',')
    );
  }

  return `${lines.join('\n')}\n`;
}

function getScoringTable(format: PublicMeetScoringFormat, isRelay: boolean): number[] {
  if (format === 'NFHS_DUAL_5_3_1') {
    return isRelay ? [5] : [5, 3, 1];
  }
  if (format === 'INVITATIONAL_8_PLACE') {
    return [10, 8, 6, 5, 4, 3, 2, 1];
  }
  return [10, 8, 6, 4, 2, 1];
}

function roundPts(val: number): number {
  return Math.round(val * 100) / 100;
}

function formatPts(val: number): string {
  const r = roundPts(val);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

interface ScoredCandidate {
  schoolName: string;
  isRelay: boolean;
  /** Sort key: lower is better (seconds for track, negative meters for field, or placeNumeric fallback) */
  sortValue: number;
  tieKey: string;
}

function awardPointsFromRankedCandidates(
  candidates: ScoredCandidate[],
  table: number[],
  isRelay: boolean
): Array<{ schoolName: string; points: number; isFirstPlace: boolean }> {
  if (candidates.length === 0 || table.length === 0) return [];

  const sorted = [...candidates].sort((a, b) => a.sortValue - b.sortValue);

  // For relays, only a school's fastest squad scores
  const filtered: ScoredCandidate[] = [];
  const seenRelaySchools = new Set<string>();
  for (const c of sorted) {
    if (isRelay) {
      const sk = c.schoolName.toLowerCase();
      if (seenRelaySchools.has(sk)) continue;
      seenRelaySchools.add(sk);
    }
    filtered.push(c);
  }

  const awards: Array<{ schoolName: string; points: number; isFirstPlace: boolean }> = [];
  let i = 0;
  while (i < filtered.length && i < table.length) {
    let j = i;
    while (j + 1 < filtered.length && filtered[j + 1].tieKey === filtered[i].tieKey) {
      j += 1;
    }
    const tiedCount = j - i + 1;
    let combinedPts = 0;
    for (let slot = i; slot <= j && slot < table.length; slot += 1) {
      combinedPts += table[slot];
    }
    const splitPts = roundPts(combinedPts / tiedCount);
    if (splitPts > 0) {
      for (let k = i; k <= j; k += 1) {
        awards.push({
          schoolName: filtered[k].schoolName,
          points: splitPts,
          isFirstPlace: i === 0,
        });
      }
    }
    i = j + 1;
  }
  return awards;
}

function extractOfficialCandidate(
  p: PublicMeetParticipantEntry,
  isField: boolean
): ScoredCandidate | null {
  const resUpper = String(p.officialResult || '').trim().toUpperCase();
  const placeUpper = String(p.place || '').trim().toUpperCase();
  if (NON_SCORING_MARK_SET.has(resUpper) || NON_SCORING_MARK_SET.has(placeUpper)) {
    return null;
  }

  if (isField) {
    const meters =
      typeof p.officialMarkMeters === 'number' && Number.isFinite(p.officialMarkMeters) && p.officialMarkMeters > 0
        ? p.officialMarkMeters
        : parseFieldMarkToMeters(p.officialResult);
    if (meters !== undefined && meters > 0) {
      const keyVal = Math.round(meters * 1000);
      return {
        schoolName: p.schoolName,
        isRelay: Boolean(p.isRelay),
        sortValue: -meters,
        tieKey: `m:${keyVal}`,
      };
    }
  } else {
    const secs =
      typeof p.officialTimeSecs === 'number' && Number.isFinite(p.officialTimeSecs) && p.officialTimeSecs > 0
        ? p.officialTimeSecs
        : parseTrackTimeToSeconds(p.officialResult);
    if (secs !== undefined && secs > 0) {
      const keyVal = Math.round(secs * 1000);
      return {
        schoolName: p.schoolName,
        isRelay: Boolean(p.isRelay),
        sortValue: secs,
        tieKey: `t:${keyVal}`,
      };
    }
  }

  if (typeof p.placeNumeric === 'number' && Number.isFinite(p.placeNumeric) && p.placeNumeric > 0) {
    return {
      schoolName: p.schoolName,
      isRelay: Boolean(p.isRelay),
      sortValue: p.placeNumeric,
      tieKey: `p:${Math.round(p.placeNumeric)}`,
    };
  }

  return null;
}

function extractSeedCandidate(
  p: PublicMeetParticipantEntry,
  isField: boolean
): ScoredCandidate | null {
  if (!p.seedMark) return null;
  if (isField) {
    const meters = parseFieldMarkToMeters(p.seedMark);
    if (meters === undefined || meters <= 0) return null;
    return {
      schoolName: p.schoolName,
      isRelay: Boolean(p.isRelay),
      sortValue: -meters,
      tieKey: `sm:${Math.round(meters * 1000)}`,
    };
  }
  const secs = parseTrackTimeToSeconds(p.seedMark);
  if (secs === undefined || secs <= 0) return null;
  return {
    schoolName: p.schoolName,
    isRelay: Boolean(p.isRelay),
    sortValue: secs,
    tieKey: `st:${Math.round(secs * 1000)}`,
  };
}

/**
 * Computes official team scores, virtual seed-projected scores, remaining max points,
 * mathematical clinch detection, and a live clinch headline.
 */
export function computeMeetTeamScoreboard(
  program: PublicMeetProgramPayload,
  format?: PublicMeetScoringFormat
): PublicMeetScoreboardSummary {
  const resolvedFormat: PublicMeetScoringFormat =
    format || program.scoringFormat || 'INVITATIONAL_6_PLACE';

  interface EventBucket {
    eventKey: string;
    isField: boolean;
    isRelay: boolean;
    heats: PublicMeetHeatGroup[];
    participants: PublicMeetParticipantEntry[];
  }

  const eventBuckets = new Map<string, EventBucket>();
  const allSchools = new Set<string>(program.schools || []);

  for (const heat of program.heats || []) {
    const eventKey = `${heat.eventCode.toLowerCase()}|${(heat.genderDivision || 'open').toLowerCase()}|${heat.division.toLowerCase()}`;
    let bucket = eventBuckets.get(eventKey);
    const isField = heat.isField || isFieldCode(heat.eventCode);
    const isRelay = isRelayCode(heat.eventCode) || heat.participants.some((p) => p.isRelay);
    if (!bucket) {
      bucket = {
        eventKey,
        isField,
        isRelay,
        heats: [],
        participants: [],
      };
      eventBuckets.set(eventKey, bucket);
    }
    bucket.heats.push(heat);
    for (const p of heat.participants) {
      bucket.participants.push(p);
      if (p.schoolName) allSchools.add(p.schoolName);
    }
  }

  const teamAcc = new Map<
    string,
    {
      schoolName: string;
      officialPoints: number;
      virtualProjectedPoints: number;
      scoredEventKeys: Set<string>;
      firstPlaces: number;
      remainingEventsCount: number;
      maxPossibleRemainingPoints: number;
    }
  >();

  const ensureTeam = (schoolName: string) => {
    const key = schoolName.trim() || 'Unattached';
    let rec = teamAcc.get(key);
    if (!rec) {
      rec = {
        schoolName: key,
        officialPoints: 0,
        virtualProjectedPoints: 0,
        scoredEventKeys: new Set<string>(),
        firstPlaces: 0,
        remainingEventsCount: 0,
        maxPossibleRemainingPoints: 0,
      };
      teamAcc.set(key, rec);
    }
    return rec;
  };

  for (const school of allSchools) {
    ensureTeam(school);
  }

  let scoredEventsCount = 0;
  const totalEventsCount = eventBuckets.size;

  for (const bucket of eventBuckets.values()) {
    const table = getScoringTable(resolvedFormat, bucket.isRelay);
    const officialCandidates: ScoredCandidate[] = [];
    for (const p of bucket.participants) {
      const cand = extractOfficialCandidate(p, bucket.isField);
      if (cand) officialCandidates.push(cand);
    }

    const isEventScored =
      officialCandidates.length > 0 &&
      (bucket.heats.length > 1
        ? bucket.heats.every((h) => h.isScoredOfficial === true)
        : bucket.heats.some((h) => h.isScoredOfficial === true) || officialCandidates.length > 0);

    if (isEventScored) {
      scoredEventsCount += 1;
      const awards = awardPointsFromRankedCandidates(officialCandidates, table, bucket.isRelay);
      for (const aw of awards) {
        const rec = ensureTeam(aw.schoolName);
        rec.officialPoints = roundPts(rec.officialPoints + aw.points);
        rec.virtualProjectedPoints = roundPts(rec.virtualProjectedPoints + aw.points);
        rec.scoredEventKeys.add(bucket.eventKey);
        if (aw.isFirstPlace) rec.firstPlaces += 1;
      }
    } else {
      // Unscored event: project points from seed marks & calculate per-school max remaining points
      const seedCandidates: ScoredCandidate[] = [];
      const entriesBySchool = new Map<string, number>();

      for (const p of bucket.participants) {
        const schoolKey = p.schoolName.trim() || 'Unattached';
        entriesBySchool.set(schoolKey, (entriesBySchool.get(schoolKey) ?? 0) + 1);
        const seedCand = extractSeedCandidate(p, bucket.isField);
        if (seedCand) seedCandidates.push(seedCand);
      }

      const projectedAwards = awardPointsFromRankedCandidates(seedCandidates, table, bucket.isRelay);
      for (const aw of projectedAwards) {
        const rec = ensureTeam(aw.schoolName);
        rec.virtualProjectedPoints = roundPts(rec.virtualProjectedPoints + aw.points);
      }

      for (const [schoolName, count] of entriesBySchool.entries()) {
        const rec = ensureTeam(schoolName);
        rec.remainingEventsCount += 1;
        const maxScorers = bucket.isRelay ? 1 : Math.min(count, table.length);
        let maxEventPts = 0;
        for (let slot = 0; slot < maxScorers; slot += 1) {
          maxEventPts += table[slot];
        }
        rec.maxPossibleRemainingPoints = roundPts(rec.maxPossibleRemainingPoints + maxEventPts);
      }
    }
  }

  const remainingEventsCount = Math.max(0, totalEventsCount - scoredEventsCount);

  const teams: PublicMeetTeamScoreRow[] = Array.from(teamAcc.values())
    .map((rec) => ({
      schoolName: rec.schoolName,
      officialPoints: roundPts(rec.officialPoints),
      virtualProjectedPoints: roundPts(rec.virtualProjectedPoints),
      scoredEventsCount: rec.scoredEventKeys.size,
      firstPlaces: rec.firstPlaces,
      remainingEventsCount: rec.remainingEventsCount,
      maxPossibleRemainingPoints: roundPts(rec.maxPossibleRemainingPoints),
    }))
    .sort(
      (a, b) =>
        b.officialPoints - a.officialPoints ||
        b.virtualProjectedPoints - a.virtualProjectedPoints ||
        b.firstPlaces - a.firstPlaces ||
        a.schoolName.localeCompare(b.schoolName)
    );

  let clinchHeadline: string | undefined;

  if (teams.length === 1) {
    const only = teams[0];
    clinchHeadline = `${only.schoolName} leads with ${formatPts(only.officialPoints)} pts`;
  } else if (teams.length >= 2) {
    const leader = teams[0];
    const runnerUp = teams[1];
    const lead = roundPts(leader.officialPoints - runnerUp.officialPoints);

    const challengers = teams.slice(1);
    const maxChallengerFinal = Math.max(
      ...challengers.map((t) => roundPts(t.officialPoints + t.maxPossibleRemainingPoints))
    );

    const isClinched =
      scoredEventsCount > 0 &&
      lead > 0 &&
      (remainingEventsCount === 0 || maxChallengerFinal < leader.officialPoints);

    if (isClinched) {
      leader.clinched = true;
      if (remainingEventsCount === 0) {
        clinchHeadline = `CLINCHED! ${leader.schoolName} wins (${formatPts(leader.officialPoints)}–${formatPts(runnerUp.officialPoints)})`;
      } else {
        clinchHeadline = `CLINCHED! ${leader.schoolName} (${formatPts(leader.officialPoints)}–${formatPts(runnerUp.officialPoints)}) cannot be caught across ${remainingEventsCount} remaining ${remainingEventsCount === 1 ? 'event' : 'events'}`;
      }
    } else if (scoredEventsCount === 0) {
      clinchHeadline = `Virtual Projection: ${leader.schoolName} (${formatPts(leader.virtualProjectedPoints)} pts) over ${runnerUp.schoolName} (${formatPts(runnerUp.virtualProjectedPoints)} pts) · ${totalEventsCount} ${totalEventsCount === 1 ? 'event' : 'events'} remaining`;
    } else if (lead > 0) {
      const magicPts = Math.max(1, Math.floor(maxChallengerFinal - leader.officialPoints) + 1);
      clinchHeadline = `${leader.schoolName} leads by ${formatPts(lead)} pts (${formatPts(leader.officialPoints)}–${formatPts(runnerUp.officialPoints)}) · Needs ${magicPts} pts across ${remainingEventsCount} remaining ${remainingEventsCount === 1 ? 'event' : 'events'}`;
    } else {
      clinchHeadline = `Tied at ${formatPts(leader.officialPoints)} pts (${leader.schoolName} & ${runnerUp.schoolName}) · ${remainingEventsCount} remaining ${remainingEventsCount === 1 ? 'event' : 'events'}`;
    }
  }

  return {
    format: resolvedFormat,
    scoredEventsCount,
    totalEventsCount,
    remainingEventsCount,
    teams,
    ...(clinchHeadline ? { clinchHeadline } : {}),
  };
}
