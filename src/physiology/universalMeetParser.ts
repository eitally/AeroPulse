/**
 * Universal Multi-School Heat-Sheet Parser & Sample Program Builder
 * for MeetReady's zero-login `/meet/:slug` Universal Meet Companion.
 *
 * Parses ALL attending schools (never discards visiting schools) from:
 *  - FinishLynx `lynx.evt` (event headers + comma/semicolon athlete & relay rows)
 *  - Hy-Tek Meet Manager heat/flight sheets (`Event N ...`, `Section/Heat/Flight N`, fixed-width rows)
 *  - AthleticLIVE / pipe / tab / CSV rows (`Maya Lin | Willow Glen | 4:58.20 | H1 | L4`)
 *
 * NOTE: Self-contained Node 22 native TypeScript ESM module (explicit `.ts` extensions on
 * all relative imports) so both Vite client bundles and `server/vercelApp.ts` can import it directly.
 */

import type {
  PublicMeetHeatGroup,
  PublicMeetParticipantEntry,
  PublicMeetProgramPayload,
} from '../types.ts';
import { sanitizePublicMeetSlug } from '../utils/publicMeetRoute.ts';
import {
  computeMeetTeamScoreboard,
  evaluateStadiumThermalAndWind,
} from './lynxAndMeetScoringEngine.ts';

type PublicMeetGenderDivision = 'M' | 'F' | 'NONBINARY';

export const MAX_PUBLIC_MEET_PARTICIPANTS = 2500;

export const TIMING_PROVENANCE_NOTICE =
  'Unofficial hand-timed splits captured in MeetReady never overwrite Official FAT results.';

export const LOCAL_PUBLIC_MEETS_STORAGE_KEY = 'meetready_local_public_meets_v1';

interface MeetEventCatalogSpec {
  code: string;
  label: string;
  category: 'TRACK' | 'RELAY' | 'FIELD';
}

const MEET_EVENT_CATALOG: ReadonlyArray<MeetEventCatalogSpec> = [
  { code: '55m', label: '55m Dash', category: 'TRACK' },
  { code: '60m', label: '60m Dash', category: 'TRACK' },
  { code: '100m', label: '100m Dash', category: 'TRACK' },
  { code: '200m', label: '200m Dash', category: 'TRACK' },
  { code: '400m', label: '400m Dash', category: 'TRACK' },
  { code: '800m', label: '800m Run', category: 'TRACK' },
  { code: '1500m', label: '1500m Run', category: 'TRACK' },
  { code: '1600m', label: '1600m / Mile', category: 'TRACK' },
  { code: '3000m', label: '3000m Run', category: 'TRACK' },
  { code: '3000mSC', label: '3000m Steeplechase', category: 'TRACK' },
  { code: '3200m', label: '3200m / 2-Mile', category: 'TRACK' },
  { code: '5000m', label: '5000m Run', category: 'TRACK' },
  { code: '10000m', label: '10,000m Run', category: 'TRACK' },
  { code: '55mH', label: '55m Hurdles', category: 'TRACK' },
  { code: '60mH', label: '60m Hurdles', category: 'TRACK' },
  { code: '100mH', label: '100m Hurdles', category: 'TRACK' },
  { code: '110mH', label: '110m Hurdles', category: 'TRACK' },
  { code: '300mH', label: '300m Hurdles', category: 'TRACK' },
  { code: '400mH', label: '400m Hurdles', category: 'TRACK' },
  { code: '4x100m', label: '4×100m Relay', category: 'RELAY' },
  { code: '4x200m', label: '4×200m Relay', category: 'RELAY' },
  { code: '4x400m', label: '4×400m Relay', category: 'RELAY' },
  { code: '4x800m', label: '4×800m Relay', category: 'RELAY' },
  { code: '4x1600m', label: '4×1600m Relay', category: 'RELAY' },
  { code: '4xMile', label: '4×Mile Relay', category: 'RELAY' },
  { code: 'SMR', label: 'Sprint Medley Relay (SMR)', category: 'RELAY' },
  { code: 'DMR', label: 'Distance Medley Relay (DMR)', category: 'RELAY' },
  { code: 'LJ', label: 'Long Jump', category: 'FIELD' },
  { code: 'TJ', label: 'Triple Jump', category: 'FIELD' },
  { code: 'HJ', label: 'High Jump', category: 'FIELD' },
  { code: 'PV', label: 'Pole Vault', category: 'FIELD' },
  { code: 'SP', label: 'Shot Put', category: 'FIELD' },
  { code: 'WT', label: 'Weight Throw', category: 'FIELD' },
  { code: 'DISCUS', label: 'Discus', category: 'FIELD' },
  { code: 'JAVELIN', label: 'Javelin', category: 'FIELD' },
  { code: 'HAMMER', label: 'Hammer', category: 'FIELD' },
];

const EVENT_SPEC_BY_LOWER = new Map<string, MeetEventCatalogSpec>(
  MEET_EVENT_CATALOG.map((spec) => [spec.code.toLowerCase(), spec])
);

function isFieldEventCodeLocal(eventCode: string): boolean {
  const spec = EVENT_SPEC_BY_LOWER.get(String(eventCode || '').trim().toLowerCase());
  if (spec) return spec.category === 'FIELD';
  return /^(?:wt|weight\s*throw)$/i.test(String(eventCode || '').trim());
}

function isRelayEventCodeLocal(eventCode: string): boolean {
  const spec = EVENT_SPEC_BY_LOWER.get(String(eventCode || '').trim().toLowerCase());
  if (spec) return spec.category === 'RELAY';
  return /^4x|^dmr|^smr/i.test(String(eventCode || '').trim());
}

function isUnlanedDistanceEventLocal(eventCode: string): boolean {
  const code = String(eventCode || '').trim().toLowerCase();
  if (
    code === '800m' ||
    code === '1500m' ||
    code === '1600m' ||
    code === '1 mile' ||
    code === 'mile' ||
    code === '3000m' ||
    code === '3000msc' ||
    code === '3200m' ||
    code === '5000m' ||
    code === '10000m' ||
    code === '4x800m' ||
    code === '4x1600m' ||
    code === '4xmile' ||
    code === 'dmr'
  ) {
    return true;
  }
  const distMatch = code.match(/^(\d{3,5})m$/);
  return Boolean(distMatch && Number(distMatch[1]) >= 800);
}

function formatOfficialLaneOrHipLocal(eventCode: string, laneOrHip?: string): string {
  const clean = String(laneOrHip || '').trim();
  if (!clean) return '';
  if (/[a-z]/i.test(clean)) return clean;
  return isUnlanedDistanceEventLocal(eventCode) ? `Box/Hip ${clean}` : `Lane ${clean}`;
}

function resolveEventLabel(eventCode: string, fallbackTitle?: string): string {
  const spec = EVENT_SPEC_BY_LOWER.get(String(eventCode || '').trim().toLowerCase());
  if (spec) return spec.label;
  const fallback = String(fallbackTitle || '').trim();
  return fallback || eventCode || 'Track Event';
}

function extractMeetEventCodeLocal(
  line: string,
  genderHint?: PublicMeetGenderDivision
): string | null {
  const s = String(line || '').trim();
  if (!s) return null;
  const g = /\b(?:girls?|women'?s?|female)\b/i.test(s)
    ? 'F'
    : /\b(?:boys?|men'?s?|male)\b/i.test(s)
      ? 'M'
      : genderHint;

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
    [/\b(?:1,?600\s*(?:m|meters?)|1\s*mile|mile)\b/i, '1600m'],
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

function extractGenderFromLine(line: string): PublicMeetGenderDivision | undefined {
  if (/\b(?:girls?|women'?s?|female)\b/i.test(line)) return 'F';
  if (/\b(?:boys?|men'?s?|male)\b/i.test(line)) return 'M';
  if (/\bnon[-\s]?binary\b/i.test(line)) return 'NONBINARY';
  return undefined;
}

function extractDivisionFromLine(line: string): string | undefined {
  if (/\bfrosh\s*\/?\s*soph|\bf\/s\b|\bfreshman\b/i.test(line)) return 'Frosh/Soph';
  if (/\bjunior\s+varsity|\bjv\b/i.test(line)) return 'Junior Varsity';
  if (/\bvarsity\b/i.test(line)) return 'Varsity';
  if (/\bopen\b/i.test(line)) return 'Open';
  return undefined;
}

function extractClockTimesFromLine(line: string): {
  startTime?: string;
  callTime?: string;
} {
  let callTime: string | undefined;
  let startTime: string | undefined;

  const callMatch = line.match(
    /(?:check[-\s]?in|call(?:\s*time)?)\s*[:@-]?\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i
  );
  if (callMatch) {
    callTime = callMatch[1].replace(/\s+/g, ' ').toUpperCase();
  }

  const withoutCall = callMatch ? line.replace(callMatch[0], ' ') : line;
  const startMatch = withoutCall.match(
    /(?:starts?(?:\s*at)?\s*[:@-]?\s*)?(\d{1,2}:\d{2}\s*(?:AM|PM))\b/i
  );
  if (startMatch) {
    startTime = startMatch[1].replace(/\s+/g, ' ').toUpperCase();
  }
  return { startTime, callTime };
}

function parseClockMinutes(rawTime?: string): number | null {
  const s = String(rawTime || '').trim();
  if (!s) return null;
  const ampm = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampm) {
    let hh = Number(ampm[1]);
    const mm = Number(ampm[2]);
    const mer = ampm[3].toUpperCase();
    if (hh < 1 || hh > 12 || mm < 0 || mm > 59) return null;
    if (mer === 'AM' && hh === 12) hh = 0;
    else if (mer === 'PM' && hh < 12) hh += 12;
    return hh * 60 + mm;
  }
  const h24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (h24) {
    const hh = Number(h24[1]);
    const mm = Number(h24[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
    return hh * 60 + mm;
  }
  return null;
}

function normalizeDisplayName(raw: string): string {
  let clean = String(raw || '')
    .replace(/#\d{1,6}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  // Convert "Last, First" -> "First Last" when there is a single comma
  const commaParts = clean.split(',');
  if (commaParts.length === 2) {
    const last = commaParts[0].trim();
    const first = commaParts[1].trim();
    if (first && last) {
      clean = `${first} ${last}`;
    }
  }
  return clean.slice(0, 80);
}

function normalizeSchoolName(raw?: string): string {
  const clean = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);
  return clean || 'Unattached';
}

function isLikelySeparatorOrColumnHeader(line: string): boolean {
  const t = line.trim();
  if (!t || /^[-=_*~]{3,}$/.test(t)) return true;
  if (/^(?:lane|ln|pos(?:\/hip)?|order|pl|place|comp#?)\s+.*(?:name|athlete|team|school)/i.test(t)) {
    return true;
  }
  if (/^top\s+\d+\s+advance/i.test(t)) return true;
  if (/^(?:meet|stadium|facility|national|state|conference|league)\s+record/i.test(t)) return true;
  if (/^hy-?tek'?s\s+meet\s+manager/i.test(t)) return true;
  if (/^page\s+\d+\s+of\s+\d+/i.test(t)) return true;
  return false;
}

const MARK_TOKEN_REGEX =
  /^(?:NT|NM|ND|NH|DNS|DNF|DQ|FS|FOUL|SCR|\d{1,2}:\d{2}(?:\.\d{1,3})?[a-z]?|\d{1,3}\.\d{2,3}[a-z]?|\d{1,3}-\d{2}(?:\.\d{1,2})?|\d{1,3}'\s*\d{1,2}(?:\.\d{1,2})?"?|\d{1,3}\.\d{1,2}m)$/i;

const WIND_TOKEN_REGEX = /^[+-]\d\.\d$/;
const PLACE_TOKEN_REGEX = /^\d{1,3}(?:st|nd|rd|th)$/i;
const GRADE_TOKEN_REGEX = /^(?:6|7|8|9|10|11|12|FR|SO|JR|SR|GR|--)$/i;

function isMarkToken(token: string): boolean {
  return MARK_TOKEN_REGEX.test(token.trim());
}

function parseCsvLine(line: string): string[] {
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
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseLeadingPositiveInt(raw?: string): number | undefined {
  const m = String(raw || '').match(/(\d{1,3})/);
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function extractTrailingMarksFromHyTekLine(raw: string): {
  body: string;
  seedMark?: string;
  officialResult?: string;
  wind?: string;
  place?: string;
} {
  let body = raw.trim();
  let wind: string | undefined;
  let place: string | undefined;
  const foundMarks: string[] = [];

  for (let iter = 0; iter < 4; iter += 1) {
    const windMatch = body.match(/\s+([+-]\d\.\d)$/);
    if (windMatch && !wind) {
      wind = windMatch[1];
      body = body.slice(0, windMatch.index).trim();
      continue;
    }
    const placeMatch = body.match(/\s+(\d{1,3}(?:st|nd|rd|th))$/i);
    if (placeMatch && !place) {
      place = placeMatch[1];
      body = body.slice(0, placeMatch.index).trim();
      continue;
    }
    // Check field feet-inches with space (e.g. 18' 4.5")
    const feetInchSpace = body.match(/\s+(\d{1,3}'\s*\d{1,2}(?:\.\d{1,2})?"?)$/);
    if (feetInchSpace) {
      foundMarks.unshift(feetInchSpace[1].trim());
      body = body.slice(0, feetInchSpace.index).trim();
      continue;
    }
    const lastTokMatch = body.match(/\s+(\S+)$/);
    if (lastTokMatch && isMarkToken(lastTokMatch[1])) {
      foundMarks.unshift(lastTokMatch[1].trim());
      body = body.slice(0, lastTokMatch.index).trim();
      continue;
    }
    break;
  }

  let seedMark: string | undefined;
  let officialResult: string | undefined;
  if (foundMarks.length >= 2) {
    seedMark = foundMarks[0];
    officialResult = foundMarks[1];
  } else if (foundMarks.length === 1) {
    seedMark = foundMarks[0];
  }

  return { body, seedMark, officialResult, wind, place };
}

function splitHyTekNameAndSchool(rawLeft: string): { athleteName: string; schoolName: string } {
  const trimmed = rawLeft.trim();
  if (!trimmed) return { athleteName: '', schoolName: 'Unattached' };

  // Pattern 1: Explicit grade/year token separating Name and School (standard Hy-Tek Meet Manager)
  const yrMatch = trimmed.match(
    /^(.+?)\s+(9|10|11|12|FR|SO|JR|SR|Fr|So|Jr|Sr|GR|--)\s+(.+)$/
  );
  if (yrMatch) {
    return {
      athleteName: normalizeDisplayName(yrMatch[1]),
      schoolName: normalizeSchoolName(yrMatch[3]),
    };
  }

  // Pattern 2: Fixed-width multi-space columns (2+ spaces or tab)
  const multiSpaceParts = trimmed.split(/\s{2,}|\t+/).map((p) => p.trim()).filter(Boolean);
  if (multiSpaceParts.length >= 2) {
    const namePart = multiSpaceParts[0];
    // Handle case where second column is grade token and third is school
    if (multiSpaceParts.length >= 3 && GRADE_TOKEN_REGEX.test(multiSpaceParts[1])) {
      return {
        athleteName: normalizeDisplayName(namePart),
        schoolName: normalizeSchoolName(multiSpaceParts.slice(2).join(' ')),
      };
    }
    return {
      athleteName: normalizeDisplayName(namePart),
      schoolName: normalizeSchoolName(multiSpaceParts.slice(1).join(' ')),
    };
  }

  return {
    athleteName: normalizeDisplayName(trimmed),
    schoolName: 'Unattached',
  };
}

interface CsvColumnMap {
  eventIdx?: number;
  divisionIdx?: number;
  genderIdx?: number;
  heatIdx?: number;
  flightIdx?: number;
  laneIdx?: number;
  bibIdx?: number;
  nameIdx?: number;
  firstNameIdx?: number;
  lastNameIdx?: number;
  schoolIdx?: number;
  seedIdx?: number;
  resultIdx?: number;
  placeIdx?: number;
  windIdx?: number;
  startTimeIdx?: number;
  callTimeIdx?: number;
}

function detectTabularHeaderMap(cols: string[]): CsvColumnMap | null {
  if (cols.length < 3) return null;
  const map: CsvColumnMap = {};
  let recognized = 0;

  cols.forEach((rawCol, idx) => {
    const c = rawCol.toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim();
    if (!c) return;
    if (/^(?:event|event code|event name)$/.test(c)) {
      map.eventIdx = idx;
      recognized += 1;
    } else if (/^(?:division|div|level)$/.test(c)) {
      map.divisionIdx = idx;
      recognized += 1;
    } else if (/^(?:gender|sex)$/.test(c)) {
      map.genderIdx = idx;
      recognized += 1;
    } else if (/^(?:heat|section|sec)$/.test(c)) {
      map.heatIdx = idx;
      recognized += 1;
    } else if (/^(?:flight|flt)$/.test(c)) {
      map.flightIdx = idx;
      recognized += 1;
    } else if (/^(?:lane|ln|hip|box|pos|pos\/hip|order|lane\/hip)$/.test(c)) {
      map.laneIdx = idx;
      recognized += 1;
    } else if (/^(?:bib|comp|comp#|bib#|number)$/.test(c)) {
      map.bibIdx = idx;
      recognized += 1;
    } else if (/^(?:name|athlete|athlete name|competitor|runner)$/.test(c)) {
      map.nameIdx = idx;
      recognized += 1;
    } else if (/^(?:first|first name|fname)$/.test(c)) {
      map.firstNameIdx = idx;
      recognized += 1;
    } else if (/^(?:last|last name|lname)$/.test(c)) {
      map.lastNameIdx = idx;
      recognized += 1;
    } else if (/^(?:school|team|affiliation|club|org)$/.test(c)) {
      map.schoolIdx = idx;
      recognized += 1;
    } else if (/^(?:seed|seed mark|seed time|entry|entry mark)$/.test(c)) {
      map.seedIdx = idx;
      recognized += 1;
    } else if (/^(?:result|official|finals|mark|time|fat)$/.test(c)) {
      map.resultIdx = idx;
      recognized += 1;
    } else if (/^(?:place|pl|rank)$/.test(c)) {
      map.placeIdx = idx;
      recognized += 1;
    } else if (/^(?:wind)$/.test(c)) {
      map.windIdx = idx;
      recognized += 1;
    } else if (/^(?:start|start time|time)$/.test(c)) {
      map.startTimeIdx = idx;
      recognized += 1;
    } else if (/^(?:call|call time|check in|checkin)$/.test(c)) {
      map.callTimeIdx = idx;
      recognized += 1;
    }
  });

  const hasNameCol =
    map.nameIdx !== undefined ||
    (map.firstNameIdx !== undefined && map.lastNameIdx !== undefined);
  return recognized >= 2 && hasNameCol ? map : null;
}

export interface UniversalMeetProgramMeta {
  slug?: string;
  meetTitle?: string;
  meetDate?: string;
  venueName?: string;
  venueAddress?: string;
  liveResultsUrl?: string;
  timingCompanyName?: string;
  hostTeamName?: string;
  visitingLogisticsNote?: string;
  meetDelayMinutes?: number;
  nowOnTrackLabel?: string;
  firstCallLabel?: string;
  sourceKind?: 'HOST_PUBLISHED' | 'PASTE_IMPORT' | 'SAMPLE_DEMO';
}

export function groupPublicMeetEntriesIntoHeats(
  entries: PublicMeetParticipantEntry[]
): PublicMeetHeatGroup[] {
  const heatMap = new Map<string, PublicMeetHeatGroup>();
  const heatOrder: string[] = [];

  for (const entry of entries) {
    const isField = isFieldEventCodeLocal(entry.eventCode) || entry.flight !== undefined;
    const heatOrFlightNumber = isField
      ? Math.max(1, entry.flight || 1)
      : Math.max(1, entry.heat || 1);
    const cleanDiv = entry.division?.trim() || 'Varsity';
    const gPart = entry.genderDivision || 'OPEN';
    const heatKey = `${entry.eventCode.toLowerCase()}-${gPart.toLowerCase()}-${cleanDiv
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-${isField ? 'f' : 'h'}${heatOrFlightNumber}`;

    let group = heatMap.get(heatKey);
    if (!group) {
      group = {
        heatKey,
        eventCode: entry.eventCode,
        eventLabel: entry.eventLabel || resolveEventLabel(entry.eventCode),
        division: cleanDiv,
        ...(entry.genderDivision ? { genderDivision: entry.genderDivision } : {}),
        isField,
        heatOrFlightNumber,
        ...(entry.eventStartTime ? { eventStartTime: entry.eventStartTime } : {}),
        ...(entry.checkInCallTime ? { checkInCallTime: entry.checkInCallTime } : {}),
        participants: [],
      };
      heatMap.set(heatKey, group);
      heatOrder.push(heatKey);
    } else {
      if (!group.eventStartTime && entry.eventStartTime) {
        group.eventStartTime = entry.eventStartTime;
      }
      if (!group.checkInCallTime && entry.checkInCallTime) {
        group.checkInCallTime = entry.checkInCallTime;
      }
    }
    group.participants.push(entry);
  }

  const orderIdxMap = new Map<string, number>(heatOrder.map((k, idx) => [k, idx]));
  const heats = Array.from(heatMap.values());

  for (const heat of heats) {
    heat.participants.sort((a, b) => {
      const posA = heat.isField
        ? a.order ?? 999
        : parseLeadingPositiveInt(a.laneOrHip) ?? 999;
      const posB = heat.isField
        ? b.order ?? 999
        : parseLeadingPositiveInt(b.laneOrHip) ?? 999;
      return posA - posB || a.athleteName.localeCompare(b.athleteName);
    });
  }

  heats.sort((a, b) => {
    const timeA = parseClockMinutes(a.eventStartTime);
    const timeB = parseClockMinutes(b.eventStartTime);
    if (timeA !== null && timeB !== null && timeA !== timeB) {
      return timeA - timeB;
    }
    if (timeA !== null && timeB === null) return -1;
    if (timeA === null && timeB !== null) return 1;
    return (orderIdxMap.get(a.heatKey) ?? 0) - (orderIdxMap.get(b.heatKey) ?? 0);
  });

  return heats;
}

export function parseUniversalMeetProgram(
  rawText: string,
  meta?: UniversalMeetProgramMeta
): PublicMeetProgramPayload {
  const safeText = typeof rawText === 'string' ? rawText : '';
  const lines = safeText.split(/\r?\n/);

  const entries: PublicMeetParticipantEntry[] = [];
  const seenDedupe = new Set<string>();

  let currentEventCode: string | null = null;
  let currentEventLabel: string | undefined;
  let currentGender: PublicMeetGenderDivision | undefined;
  let currentDivision = 'Varsity';
  let currentHeat = 1;
  let currentFlight: number | undefined;
  let currentStartTime: string | undefined;
  let currentCallTime: string | undefined;
  let tabularHeaderMap: CsvColumnMap | null = null;
  let tabularDelim: ',' | '\t' | '|' | null = null;

  const pushEntry = (candidate: Omit<PublicMeetParticipantEntry, 'id'>) => {
    if (entries.length >= MAX_PUBLIC_MEET_PARTICIPANTS) return;
    const athleteName = candidate.athleteName.trim().slice(0, 80);
    if (!athleteName) return;
    const schoolName = normalizeSchoolName(candidate.schoolName);
    const evCode = candidate.eventCode.trim() || 'OPEN';
    const isField = isFieldEventCodeLocal(evCode) || candidate.flight !== undefined;
    const heatNum = isField ? undefined : Math.max(1, candidate.heat || 1);
    const flightNum = isField ? Math.max(1, candidate.flight || 1) : undefined;
    const dedupeKey = [
      evCode.toLowerCase(),
      candidate.genderDivision || '',
      (candidate.division || 'Varsity').toLowerCase(),
      isField ? `f${flightNum}` : `h${heatNum}`,
      athleteName.toLowerCase(),
      schoolName.toLowerCase(),
      (candidate.laneOrHip || '').toLowerCase(),
      candidate.order ?? '',
    ].join('|');
    if (seenDedupe.has(dedupeKey)) return;
    seenDedupe.add(dedupeKey);

    entries.push({
      id: `pm_${entries.length + 1}`,
      eventCode: evCode,
      eventLabel: candidate.eventLabel || resolveEventLabel(evCode),
      division: candidate.division || 'Varsity',
      ...(candidate.genderDivision ? { genderDivision: candidate.genderDivision } : {}),
      ...(heatNum !== undefined ? { heat: heatNum } : {}),
      ...(flightNum !== undefined ? { flight: flightNum } : {}),
      ...(candidate.laneOrHip ? { laneOrHip: candidate.laneOrHip } : {}),
      ...(candidate.order !== undefined ? { order: candidate.order } : {}),
      ...(candidate.bibNumber ? { bibNumber: candidate.bibNumber } : {}),
      athleteName,
      schoolName,
      ...(candidate.seedMark ? { seedMark: candidate.seedMark } : {}),
      ...(candidate.officialResult ? { officialResult: candidate.officialResult } : {}),
      ...(candidate.place ? { place: candidate.place } : {}),
      ...(candidate.wind ? { wind: candidate.wind } : {}),
      ...(candidate.eventStartTime ? { eventStartTime: candidate.eventStartTime } : {}),
      ...(candidate.checkInCallTime ? { checkInCallTime: candidate.checkInCallTime } : {}),
      ...(candidate.isRelay ? { isRelay: true } : {}),
      ...(candidate.relayTeamCode ? { relayTeamCode: candidate.relayTeamCode } : {}),
      ...(candidate.timingProvenance ? { timingProvenance: candidate.timingProvenance } : {}),
    });
  };

  for (let i = 0; i < lines.length; i += 1) {
    if (entries.length >= MAX_PUBLIC_MEET_PARTICIPANTS) break;
    const line = lines[i].trim();
    if (!line || isLikelySeparatorOrColumnHeader(line)) continue;

    // 1. FinishLynx `lynx.evt` event header: event#,round#,heat#,EventName[,startTime]
    const evtHeaderMatch = line.match(
      /^(\d{1,4})\s*[,;]\s*(\d{1,2})\s*[,;]\s*(\d{1,3})\s*[,;]\s*([^,;]+)(?:[,;](.*))?$/
    );
    if (evtHeaderMatch) {
      tabularHeaderMap = null;
      tabularDelim = null;
      const heatNum = Number(evtHeaderMatch[3]);
      const evTitle = evtHeaderMatch[4].trim();
      const extra = evtHeaderMatch[5] || '';
      const g = extractGenderFromLine(evTitle);
      const ev = extractMeetEventCodeLocal(evTitle, g);
      currentEventCode = ev || evTitle.slice(0, 24);
      currentEventLabel = ev ? resolveEventLabel(ev, evTitle) : evTitle.slice(0, 48);
      if (g) currentGender = g;
      else currentGender = undefined;
      const div = extractDivisionFromLine(evTitle);
      currentDivision = div || 'Varsity';
      const times = extractClockTimesFromLine(`${evTitle} ${extra}`);
      currentStartTime = times.startTime;
      currentCallTime = times.callTime;
      if (isFieldEventCodeLocal(currentEventCode)) {
        currentFlight = Number.isFinite(heatNum) && heatNum > 0 ? heatNum : 1;
        currentHeat = 1;
      } else {
        currentHeat = Number.isFinite(heatNum) && heatNum > 0 ? heatNum : 1;
        currentFlight = undefined;
      }
      continue;
    }

    // 2. FinishLynx `lynx.evt` athlete / relay row: ,CompID(Bib),Lane,LastName,FirstName,Affiliation[,Seed]
    if (/^[,;]/.test(line)) {
      const delim = line.includes(';') && !line.includes(',') ? ';' : ',';
      const cols = line.split(delim).map((c) => c.trim());
      const bibRaw = cols[1] || '';
      const laneRaw = cols[2] || '';
      const lastCol = cols[3] || '';
      const firstCol = cols[4] || '';
      const affilCol = cols[5] || '';
      const seedCol = cols[6] || '';
      const evCode = currentEventCode || 'OPEN';
      const isField = isFieldEventCodeLocal(evCode) || currentFlight !== undefined;
      const isRelayEv = isRelayEventCodeLocal(evCode);

      if (!lastCol && !firstCol) continue;

      let athleteName = '';
      let schoolName = affilCol;
      let isRelay = false;
      let relayTeamCode: string | undefined;

      if (!firstCol && lastCol) {
        const relayMatch =
          lastCol.match(/^(.+?)\s+['"(\[]\s*([A-Z])\s*['")\]]$/i) ||
          (isRelayEv ? lastCol.match(/^(.+?)\s+([A-D])$/) : null);
        if (relayMatch || isRelayEv) {
          isRelay = true;
          relayTeamCode = relayMatch ? relayMatch[2].toUpperCase() : 'A';
          const squadSchool = relayMatch ? relayMatch[1].trim() : lastCol;
          athleteName = lastCol;
          schoolName = affilCol || squadSchool;
        } else {
          athleteName = normalizeDisplayName(lastCol);
          schoolName = affilCol || 'Unattached';
        }
      } else {
        athleteName = `${firstCol} ${lastCol}`.replace(/\s+/g, ' ').trim();
        schoolName = affilCol || 'Unattached';
      }

      const laneNum = parseLeadingPositiveInt(laneRaw);
      pushEntry({
        eventCode: evCode,
        eventLabel: currentEventLabel || resolveEventLabel(evCode),
        division: currentDivision,
        genderDivision: currentGender,
        ...(isField
          ? {
              flight: currentFlight || 1,
              ...(laneNum !== undefined ? { order: laneNum } : {}),
            }
          : {
              heat: currentHeat || 1,
              ...(laneRaw ? { laneOrHip: formatOfficialLaneOrHipLocal(evCode, laneRaw) } : {}),
            }),
        ...(bibRaw ? { bibNumber: bibRaw } : {}),
        athleteName,
        schoolName,
        ...(seedCol && isMarkToken(seedCol) ? { seedMark: seedCol } : {}),
        eventStartTime: currentStartTime,
        checkInCallTime: currentCallTime,
        ...(isRelay ? { isRelay: true, relayTeamCode } : {}),
        timingProvenance: 'OFFICIAL_FAT',
      });
      continue;
    }

    // 3. Detect tabular header row (CSV / TSV / Pipe)
    if (!tabularHeaderMap) {
      const candidateDelim: '|' | '\t' | ',' | null = line.includes('|')
        ? '|'
        : line.includes('\t')
          ? '\t'
          : line.split(',').length >= 4
            ? ','
            : null;
      if (candidateDelim) {
        const cols =
          candidateDelim === ','
            ? parseCsvLine(line)
            : line.split(candidateDelim).map((c) => c.trim());
        const detectedMap = detectTabularHeaderMap(cols);
        if (detectedMap) {
          tabularHeaderMap = detectedMap;
          tabularDelim = candidateDelim;
          continue;
        }
      }
    }

    // 4. Parse Event / Heat / Section / Flight header lines
    const headerTimes = extractClockTimesFromLine(line);
    const detectedEv = extractMeetEventCodeLocal(line, currentGender);
    const isExplicitEventHeader =
      /^Event\s+\d+/i.test(line) ||
      (detectedEv !== null &&
        !line.includes('|') &&
        !line.includes('\t') &&
        !/^(?:(?:Lane|Ln|Hip|Box|Pos|Order)\s*#?\s*)?\d{1,2}\s+/i.test(line) &&
        (/\b(?:Boys?|Girls?|Men|Women|Varsity|Junior Varsity|JV|Frosh|Relay|Medley|Dash|Run|Hurdles|Steeple(?:chase)?|Jump|Vault|Put|Weight|Throw|Discus|Javelin|Hammer|Timed Finals|Prelims|Finals)\b/i.test(
          line
        ) ||
          /·/.test(line)));

    if (isExplicitEventHeader) {
      tabularHeaderMap = null;
      tabularDelim = null;
      const g = extractGenderFromLine(line);
      if (g) currentGender = g;
      else if (/^Event\s+\d+/i.test(line)) currentGender = undefined;
      currentEventCode = detectedEv || line.replace(/^Event\s+\d+\s*/i, '').slice(0, 24).trim();
      currentEventLabel = detectedEv
        ? resolveEventLabel(detectedEv, line)
        : currentEventCode || 'Track Event';
      const div = extractDivisionFromLine(line);
      if (div) currentDivision = div;
      else if (/^Event\s+\d+/i.test(line)) currentDivision = 'Varsity';
      currentHeat = 1;
      currentFlight = isFieldEventCodeLocal(currentEventCode) ? 1 : undefined;
      currentStartTime = headerTimes.startTime;
      currentCallTime = headerTimes.callTime;
      continue;
    }

    const heatHeaderMatch = line.match(/^(?:Heat|Section)\s+(\d{1,3})\b/i);
    if (heatHeaderMatch) {
      currentHeat = Number(heatHeaderMatch[1]) || 1;
      currentFlight = undefined;
      if (headerTimes.startTime) currentStartTime = headerTimes.startTime;
      if (headerTimes.callTime) currentCallTime = headerTimes.callTime;
      continue;
    }

    const flightHeaderMatch = line.match(/^Flight\s+(\d{1,3})\b/i);
    if (flightHeaderMatch) {
      currentFlight = Number(flightHeaderMatch[1]) || 1;
      if (headerTimes.startTime) currentStartTime = headerTimes.startTime;
      if (headerTimes.callTime) currentCallTime = headerTimes.callTime;
      continue;
    }

    if (/^(?:Start\s*Time|Check[-\s]?in|Call\s*Time)(?:\s*[:@-]|\s+)/i.test(line)) {
      if (headerTimes.startTime) currentStartTime = headerTimes.startTime;
      if (headerTimes.callTime) currentCallTime = headerTimes.callTime;
      continue;
    }

    // 5. Structured header-mapped CSV/TSV/Pipe row
    if (tabularHeaderMap && tabularDelim) {
      const cols =
        tabularDelim === ','
          ? parseCsvLine(line)
          : line.split(tabularDelim).map((c) => c.trim());
      if (cols.length >= 3) {
        const getCol = (idx?: number) => (idx !== undefined ? (cols[idx] || '').trim() : '');
        const evRaw = getCol(tabularHeaderMap.eventIdx);
        const rowGender =
          extractGenderFromLine(getCol(tabularHeaderMap.genderIdx) || evRaw) || currentGender;
        const evCode = extractMeetEventCodeLocal(evRaw, rowGender) || evRaw || currentEventCode || 'OPEN';
        const divRaw = getCol(tabularHeaderMap.divisionIdx) || extractDivisionFromLine(evRaw) || currentDivision;
        const rawName =
          tabularHeaderMap.nameIdx !== undefined
            ? getCol(tabularHeaderMap.nameIdx)
            : `${getCol(tabularHeaderMap.firstNameIdx)} ${getCol(tabularHeaderMap.lastNameIdx)}`.trim();
        const athleteName = normalizeDisplayName(rawName);
        if (athleteName) {
          const schoolName = normalizeSchoolName(getCol(tabularHeaderMap.schoolIdx));
          const isField = isFieldEventCodeLocal(evCode) || Boolean(getCol(tabularHeaderMap.flightIdx));
          const heatVal = parseLeadingPositiveInt(getCol(tabularHeaderMap.heatIdx)) || currentHeat || 1;
          const flightVal = parseLeadingPositiveInt(getCol(tabularHeaderMap.flightIdx)) || currentFlight || 1;
          const laneCell = getCol(tabularHeaderMap.laneIdx);
          const laneNum = parseLeadingPositiveInt(laneCell);
          const bibCell = getCol(tabularHeaderMap.bibIdx).replace(/^#/, '');
          const seedCell = getCol(tabularHeaderMap.seedIdx);
          const resultCell = getCol(tabularHeaderMap.resultIdx);
          const placeCell = getCol(tabularHeaderMap.placeIdx);
          const windCell = getCol(tabularHeaderMap.windIdx);
          const startCell = getCol(tabularHeaderMap.startTimeIdx) || currentStartTime;
          const callCell = getCol(tabularHeaderMap.callTimeIdx) || currentCallTime;
          const isRelay = isRelayEventCodeLocal(evCode);
          const relayCodeMatch = isRelay
            ? athleteName.match(/['"(\[]\s*([A-Z])\s*['")\]]|\s+([A-D])$/i)
            : null;
          pushEntry({
            eventCode: evCode,
            eventLabel: resolveEventLabel(evCode),
            division: divRaw,
            genderDivision: rowGender,
            ...(isField
              ? { flight: flightVal, ...(laneNum !== undefined ? { order: laneNum } : {}) }
              : {
                  heat: heatVal,
                  ...(laneCell ? { laneOrHip: formatOfficialLaneOrHipLocal(evCode, laneCell) } : {}),
                }),
            ...(bibCell ? { bibNumber: bibCell } : {}),
            athleteName,
            schoolName,
            ...(seedCell ? { seedMark: seedCell } : {}),
            ...(resultCell ? { officialResult: resultCell } : {}),
            ...(placeCell ? { place: placeCell } : {}),
            ...(windCell ? { wind: windCell } : {}),
            ...(startCell ? { eventStartTime: startCell } : {}),
            ...(callCell ? { checkInCallTime: callCell } : {}),
            ...(isRelay
              ? {
                  isRelay: true,
                  relayTeamCode: (relayCodeMatch?.[1] || relayCodeMatch?.[2] || 'A').toUpperCase(),
                }
              : {}),
          });
          continue;
        }
      }
    }

    // 6. AthleticLIVE / Pipe / Tab / Headerless CSV rows (order-flexible)
    const flexDelim: '|' | '\t' | ',' | null = line.includes('|')
      ? '|'
      : line.includes('\t')
        ? '\t'
        : line.split(',').length >= 3 && !/\s{2,}/.test(line)
          ? ','
          : null;

    if (flexDelim) {
      const cols = (flexDelim === ',' ? parseCsvLine(line) : line.split(flexDelim).map((c) => c.trim())).filter(
        (c) => c.length > 0
      );
      if (cols.length >= 2) {
        let evCode = currentEventCode;
        let rowGender = currentGender;
        let rowDivision = currentDivision;
        let heatVal: number | undefined;
        let flightVal: number | undefined;
        let laneRaw: string | undefined;
        let lanePrefix: string | undefined;
        let bibRaw: string | undefined;
        let seedMark: string | undefined;
        let officialResult: string | undefined;
        let place: string | undefined;
        let wind: string | undefined;
        let startTime = currentStartTime;
        let callTime = currentCallTime;
        const textCols: string[] = [];

        for (const col of cols) {
          const times = extractClockTimesFromLine(col);
          if (times.callTime) callTime = times.callTime;
          if (times.startTime && /^\s*(?:starts?|call|check|\d{1,2}:\d{2}\s*(?:AM|PM))/i.test(col)) {
            startTime = times.startTime;
            continue;
          }

          const heatMatch = col.match(/^(?:H|Heat|Sec|Section)\s*#?\s*(\d{1,3})$/i);
          if (heatMatch) {
            heatVal = Number(heatMatch[1]);
            continue;
          }
          const flightMatch = col.match(/^(?:F|Flt|Flight)\s*#?\s*(\d{1,3})$/i);
          if (flightMatch) {
            flightVal = Number(flightMatch[1]);
            continue;
          }
          const laneMatch = col.match(/^(L|Ln|Lane|Hip|Box|Box\/Hip|Pos|Order|Alley)\s*#?\s*(\d{1,3})$/i);
          if (laneMatch) {
            lanePrefix = laneMatch[1].toLowerCase();
            laneRaw = laneMatch[2];
            continue;
          }
          const bibMatch = col.match(/^(?:Bib\s*#?|#)\s*(\d{1,6})$/i);
          if (bibMatch) {
            bibRaw = bibMatch[1];
            continue;
          }
          if (WIND_TOKEN_REGEX.test(col)) {
            wind = col;
            continue;
          }
          if (PLACE_TOKEN_REGEX.test(col)) {
            place = col;
            continue;
          }
          if (GRADE_TOKEN_REGEX.test(col)) {
            continue;
          }
          if (isMarkToken(col)) {
            if (!seedMark) seedMark = col;
            else if (!officialResult) officialResult = col;
            continue;
          }
          // Check if cell is an event descriptor (e.g. "100m", "Girls 1600m", "4x400m", "LJ")
          const colGender = extractGenderFromLine(col);
          const colEv = extractMeetEventCodeLocal(col, colGender || rowGender);
          if (
            colEv &&
            (col.length <= 36 || /\b(?:meter|dash|run|hurdles|relay|jump|vault|put|discus|javelin|hammer)\b/i.test(col))
          ) {
            evCode = colEv;
            if (colGender) rowGender = colGender;
            const colDiv = extractDivisionFromLine(col);
            if (colDiv) rowDivision = colDiv;
            continue;
          }
          // Pure 1-2 digit leading lane/pos column in TSV/CSV
          if (/^\d{1,2}$/.test(col) && textCols.length === 0 && !laneRaw) {
            laneRaw = col;
            continue;
          }
          textCols.push(col);
        }

        const resolvedEv = evCode || 'OPEN';
        const isField = isFieldEventCodeLocal(resolvedEv) || flightVal !== undefined || lanePrefix === 'order';
        const isRelay = isRelayEventCodeLocal(resolvedEv);
        const athleteName = normalizeDisplayName(textCols[0] || '');
        if (athleteName) {
          const schoolName = normalizeSchoolName(textCols[1] || (isRelay ? athleteName.replace(/\s+['"(\[]?[A-D]['")\]]?$/, '') : ''));
          const laneNum = parseLeadingPositiveInt(laneRaw);
          let formattedLane: string | undefined;
          if (laneRaw) {
            if (lanePrefix === 'hip') formattedLane = `Hip ${laneRaw}`;
            else if (lanePrefix === 'box') formattedLane = `Box ${laneRaw}`;
            else if (lanePrefix === 'alley') formattedLane = `Alley ${laneRaw}`;
            else formattedLane = formatOfficialLaneOrHipLocal(resolvedEv, laneRaw);
          }
          const relayCodeMatch = isRelay
            ? athleteName.match(/['"(\[]\s*([A-Z])\s*['")\]]|\s+([A-D])$/i)
            : null;
          pushEntry({
            eventCode: resolvedEv,
            eventLabel: resolveEventLabel(resolvedEv),
            division: rowDivision,
            genderDivision: rowGender,
            ...(isField
              ? {
                  flight: flightVal || currentFlight || 1,
                  ...(laneNum !== undefined ? { order: laneNum } : {}),
                }
              : {
                  heat: heatVal || currentHeat || 1,
                  ...(formattedLane ? { laneOrHip: formattedLane } : {}),
                }),
            ...(bibRaw ? { bibNumber: bibRaw } : {}),
            athleteName,
            schoolName,
            ...(seedMark ? { seedMark } : {}),
            ...(officialResult ? { officialResult } : {}),
            ...(place ? { place } : {}),
            ...(wind ? { wind } : {}),
            eventStartTime: startTime,
            checkInCallTime: callTime,
            ...(isRelay
              ? {
                  isRelay: true,
                  relayTeamCode: (relayCodeMatch?.[1] || relayCodeMatch?.[2] || 'A').toUpperCase(),
                }
              : {}),
          });
          continue;
        }
      }
    }

    // 7. Skip Hy-Tek relay leg sub-lines ("1) Lin, Maya 11  2) Chen, Zoe 10 ...")
    if (/^\d\)\s+/.test(line)) {
      continue;
    }

    // 8. Hy-Tek relay squad row: "4  Willow Glen  'A'  3:58.40"
    if (currentEventCode && isRelayEventCodeLocal(currentEventCode)) {
      const relaySquadMatch = line.match(
        /^(?:(?:Lane|Ln|Hip|Box|Pos)\s*#?\s*)?(\d{1,2})\s+(.+?)\s+['"(\[]\s*([A-Z])\s*['")\]]\s*(.*)$/i
      );
      if (relaySquadMatch) {
        const laneRaw = relaySquadMatch[1];
        const schoolRaw = relaySquadMatch[2].trim();
        const relayCode = relaySquadMatch[3].toUpperCase();
        const tail = relaySquadMatch[4] || '';
        const marks = extractTrailingMarksFromHyTekLine(`x ${tail}`);
        pushEntry({
          eventCode: currentEventCode,
          eventLabel: currentEventLabel || resolveEventLabel(currentEventCode),
          division: currentDivision,
          genderDivision: currentGender,
          heat: currentHeat || 1,
          laneOrHip: formatOfficialLaneOrHipLocal(currentEventCode, laneRaw),
          athleteName: `${schoolRaw} '${relayCode}'`,
          schoolName: normalizeSchoolName(schoolRaw),
          ...(marks.seedMark ? { seedMark: marks.seedMark } : {}),
          ...(marks.officialResult ? { officialResult: marks.officialResult } : {}),
          ...(marks.place ? { place: marks.place } : {}),
          eventStartTime: currentStartTime,
          checkInCallTime: currentCallTime,
          isRelay: true,
          relayTeamCode: relayCode,
        });
        continue;
      }
    }

    // 9. Standard Hy-Tek Meet Manager fixed-width individual row:
    //    "[Lane|Pos|Hip|Order] <pos> [#bib | bib] <Name> [Yr] <School> [Seed] [Result]"
    const rowMatch = line.match(
      /^(?:(Box\/Hip|Pos\/Hip|Lane|Ln|Hip|Box|Alley|Order|Pos)\s*#?\s*)?(\d{1,3})\s+(?:#(\d{1,6})\s+|(\d{3,6})\s+(?=[A-Za-z]))?(.+)$/i
    );
    if (rowMatch) {
      const keyword = (rowMatch[1] || '').toLowerCase();
      const posNum = rowMatch[2];
      const bibFromLead = rowMatch[3] || rowMatch[4];
      const rest = rowMatch[5].trim();
      const inlineEv = extractMeetEventCodeLocal(rest, currentGender);
      const evCode = currentEventCode || inlineEv;
      if (!evCode) continue;

      const bibFromBody = bibFromLead || rest.match(/\b(?:Bib\s*#?|#)\s*(\d{1,6})\b/i)?.[1];
      const cleanRest = rest.replace(/\b(?:Bib\s*#?|#)\s*\d{1,6}\b/gi, ' ').trim();
      const { body, seedMark, officialResult, wind, place } =
        extractTrailingMarksFromHyTekLine(cleanRest);
      const { athleteName, schoolName } = splitHyTekNameAndSchool(body);
      if (!athleteName) continue;

      const isField = isFieldEventCodeLocal(evCode) || currentFlight !== undefined || keyword === 'order';
      const posLabel =
        keyword === 'hip'
          ? `Hip ${posNum}`
          : keyword === 'box'
            ? `Box ${posNum}`
            : keyword === 'alley'
              ? `Alley ${posNum}`
              : formatOfficialLaneOrHipLocal(evCode, posNum);
      const rowTimes = extractClockTimesFromLine(line);

      pushEntry({
        eventCode: evCode,
        eventLabel: currentEventLabel || resolveEventLabel(evCode),
        division: currentDivision,
        genderDivision: currentGender,
        ...(isField
          ? {
              flight: currentFlight || 1,
              order: Number(posNum),
            }
          : {
              heat: currentHeat || 1,
              laneOrHip: posLabel,
            }),
        ...(bibFromBody ? { bibNumber: bibFromBody } : {}),
        athleteName,
        schoolName,
        ...(seedMark ? { seedMark } : {}),
        ...(officialResult ? { officialResult } : {}),
        ...(place ? { place } : {}),
        ...(wind ? { wind } : {}),
        eventStartTime: rowTimes.startTime || currentStartTime,
        checkInCallTime: rowTimes.callTime || currentCallTime,
      });
    }
  }

  const heats = groupPublicMeetEntriesIntoHeats(entries);
  const schools = Array.from(
    new Set(
      entries
        .map((e) => e.schoolName.trim())
        .filter((s) => s.length > 0)
    )
  ).sort((a, b) => a.localeCompare(b));

  const meetTitle = String(meta?.meetTitle || 'Track & Field Meet Program').trim().slice(0, 120) ||
    'Track & Field Meet Program';
  const rawDate = String(meta?.meetDate || '').trim().slice(0, 10);
  const meetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);
  const slug =
    sanitizePublicMeetSlug(meta?.slug || `${meetTitle}-${meetDate.slice(0, 4)}`) ||
    'meet-program';
  const rawDelay = Number(meta?.meetDelayMinutes ?? 0);
  const meetDelayMinutes = Number.isFinite(rawDelay)
    ? Math.max(0, Math.min(240, Math.round(rawDelay)))
    : 0;

  return {
    slug,
    meetTitle,
    meetDate,
    ...(meta?.venueName?.trim() ? { venueName: meta.venueName.trim().slice(0, 120) } : {}),
    ...(meta?.venueAddress?.trim() ? { venueAddress: meta.venueAddress.trim().slice(0, 180) } : {}),
    ...(meta?.liveResultsUrl?.trim() ? { liveResultsUrl: meta.liveResultsUrl.trim().slice(0, 500) } : {}),
    ...(meta?.timingCompanyName?.trim()
      ? { timingCompanyName: meta.timingCompanyName.trim().slice(0, 100) }
      : {}),
    ...(meta?.hostTeamName?.trim() ? { hostTeamName: meta.hostTeamName.trim().slice(0, 100) } : {}),
    ...(meta?.visitingLogisticsNote?.trim()
      ? { visitingLogisticsNote: meta.visitingLogisticsNote.trim().slice(0, 500) }
      : {}),
    meetDelayMinutes,
    ...(meta?.nowOnTrackLabel?.trim()
      ? { nowOnTrackLabel: meta.nowOnTrackLabel.trim().slice(0, 120) }
      : {}),
    ...(meta?.firstCallLabel?.trim()
      ? { firstCallLabel: meta.firstCallLabel.trim().slice(0, 120) }
      : {}),
    schools,
    heats,
    participantCount: entries.length,
    sourceKind: meta?.sourceKind || 'PASTE_IMPORT',
    timingProvenanceNotice: TIMING_PROVENANCE_NOTICE,
    updatedAt: new Date().toISOString(),
  };
}

export function buildSampleUniversalMeetProgram(): PublicMeetProgramPayload {
  const sampleEntries: PublicMeetParticipantEntry[] = [
    // Girls 1600m Varsity — Heat 1 (Official FAT + Coach Hand-Timed Splits)
    {
      id: 'vc_1',
      eventCode: '1600m',
      eventLabel: '1600m / Mile',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Box/Hip 1',
      bibNumber: '104',
      athleteName: 'Maya Lin',
      schoolName: 'Willow Glen HS',
      seedMark: '4:58.20',
      officialResult: '4:56.82',
      officialTimeSecs: 296.82,
      place: '1st',
      placeNumeric: 1,
      checkInCallTime: '9:40 AM',
      eventStartTime: '10:00 AM',
      timingProvenance: 'OFFICIAL_FAT',
      coachSplits: [
        {
          participantId: 'vc_1',
          eventCode: '1600m',
          heatOrFlightNumber: 1,
          lapSplitsSecs: [73.2, 75.4, 76.1, 72.1],
          totalSecs: 296.8,
          displayTotal: '4:56.8',
          capturedByLabel: 'Coach Alvarez · Willow Glen HS',
          timingProvenance: 'COACH_HAND_TIMED',
          capturedAt: '2026-04-18T16:42:00.000Z',
        },
      ],
    },
    {
      id: 'vc_2',
      eventCode: '1600m',
      eventLabel: '1600m / Mile',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Box/Hip 2',
      bibNumber: '211',
      athleteName: 'Sofia Reyes',
      schoolName: 'Lincoln HS',
      seedMark: '5:02.15',
      officialResult: '5:01.14',
      officialTimeSecs: 301.14,
      place: '2nd',
      placeNumeric: 2,
      checkInCallTime: '9:40 AM',
      eventStartTime: '10:00 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_3',
      eventCode: '1600m',
      eventLabel: '1600m / Mile',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Box/Hip 3',
      bibNumber: '318',
      athleteName: 'Hannah Kim',
      schoolName: 'Northview HS',
      seedMark: '5:06.80',
      officialResult: '5:04.90',
      officialTimeSecs: 304.9,
      place: '3rd',
      placeNumeric: 3,
      checkInCallTime: '9:40 AM',
      eventStartTime: '10:00 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_4',
      eventCode: '1600m',
      eventLabel: '1600m / Mile',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Box/Hip 4',
      bibNumber: '409',
      athleteName: 'Chloe Brooks',
      schoolName: 'Oak Grove HS',
      seedMark: '5:11.40',
      officialResult: '5:10.35',
      officialTimeSecs: 310.35,
      place: '4th',
      placeNumeric: 4,
      checkInCallTime: '9:40 AM',
      eventStartTime: '10:00 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },

    // Boys 400m Varsity — Heat 1 (First Call)
    {
      id: 'vc_5',
      eventCode: '400m',
      eventLabel: '400m Dash',
      division: 'Varsity',
      genderDivision: 'M',
      heat: 1,
      laneOrHip: 'Lane 4',
      bibNumber: '220',
      athleteName: 'Devon Carter',
      schoolName: 'Lincoln HS',
      seedMark: '49.18',
      checkInCallTime: '10:05 AM',
      eventStartTime: '10:25 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_6',
      eventCode: '400m',
      eventLabel: '400m Dash',
      division: 'Varsity',
      genderDivision: 'M',
      heat: 1,
      laneOrHip: 'Lane 5',
      bibNumber: '112',
      athleteName: 'Marcus Chen',
      schoolName: 'Willow Glen HS',
      seedMark: '49.64',
      checkInCallTime: '10:05 AM',
      eventStartTime: '10:25 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_7',
      eventCode: '400m',
      eventLabel: '400m Dash',
      division: 'Varsity',
      genderDivision: 'M',
      heat: 1,
      laneOrHip: 'Lane 3',
      bibNumber: '325',
      athleteName: 'Jordan Bell',
      schoolName: 'Northview HS',
      seedMark: '50.12',
      checkInCallTime: '10:05 AM',
      eventStartTime: '10:25 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },

    // Boys 400m Varsity — Heat 2 (First Call)
    {
      id: 'vc_8',
      eventCode: '400m',
      eventLabel: '400m Dash',
      division: 'Varsity',
      genderDivision: 'M',
      heat: 2,
      laneOrHip: 'Lane 4',
      bibNumber: '417',
      athleteName: 'Mateo Silva',
      schoolName: 'Oak Grove HS',
      seedMark: '51.30',
      checkInCallTime: '10:10 AM',
      eventStartTime: '10:30 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_9',
      eventCode: '400m',
      eventLabel: '400m Dash',
      division: 'Varsity',
      genderDivision: 'M',
      heat: 2,
      laneOrHip: 'Lane 5',
      bibNumber: '118',
      athleteName: 'Noah Park',
      schoolName: 'Willow Glen HS',
      seedMark: '51.85',
      checkInCallTime: '10:10 AM',
      eventStartTime: '10:30 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },

    // Girls 100m Varsity — Heat 1
    {
      id: 'vc_10',
      eventCode: '100m',
      eventLabel: '100m Dash',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Lane 4',
      bibNumber: '422',
      athleteName: 'Zoe Washington',
      schoolName: 'Oak Grove HS',
      seedMark: '12.08',
      checkInCallTime: '10:30 AM',
      eventStartTime: '10:50 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_11',
      eventCode: '100m',
      eventLabel: '100m Dash',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Lane 5',
      bibNumber: '233',
      athleteName: 'Amara Okafor',
      schoolName: 'Lincoln HS',
      seedMark: '12.24',
      checkInCallTime: '10:30 AM',
      eventStartTime: '10:50 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_12',
      eventCode: '100m',
      eventLabel: '100m Dash',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Lane 3',
      bibNumber: '330',
      athleteName: 'Hannah Kim',
      schoolName: 'Northview HS',
      seedMark: '12.41',
      checkInCallTime: '10:30 AM',
      eventStartTime: '10:50 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },

    // Boys 800m Varsity — Heat 1
    {
      id: 'vc_13',
      eventCode: '800m',
      eventLabel: '800m Run',
      division: 'Varsity',
      genderDivision: 'M',
      heat: 1,
      laneOrHip: 'Box/Hip 1',
      bibNumber: '129',
      athleteName: 'Liam Ortiz',
      schoolName: 'Willow Glen HS',
      seedMark: '1:55.40',
      checkInCallTime: '10:55 AM',
      eventStartTime: '11:15 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_14',
      eventCode: '800m',
      eventLabel: '800m Run',
      division: 'Varsity',
      genderDivision: 'M',
      heat: 1,
      laneOrHip: 'Box/Hip 2',
      bibNumber: '341',
      athleteName: 'Caleb Foster',
      schoolName: 'Northview HS',
      seedMark: '1:56.90',
      checkInCallTime: '10:55 AM',
      eventStartTime: '11:15 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_15',
      eventCode: '800m',
      eventLabel: '800m Run',
      division: 'Varsity',
      genderDivision: 'M',
      heat: 1,
      laneOrHip: 'Box/Hip 3',
      bibNumber: '245',
      athleteName: 'Ethan Alvarez',
      schoolName: 'Lincoln HS',
      seedMark: '1:58.15',
      checkInCallTime: '10:55 AM',
      eventStartTime: '11:15 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },

    // Girls 4x400m Relay Varsity — Heat 1
    {
      id: 'vc_16',
      eventCode: '4x400m',
      eventLabel: '4×400m Relay',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Lane 4',
      athleteName: "Willow Glen HS 'A'",
      schoolName: 'Willow Glen HS',
      seedMark: '3:58.40',
      checkInCallTime: '11:45 AM',
      eventStartTime: '12:05 PM',
      isRelay: true,
      relayTeamCode: 'A',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_17',
      eventCode: '4x400m',
      eventLabel: '4×400m Relay',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Lane 5',
      athleteName: "Lincoln HS 'A'",
      schoolName: 'Lincoln HS',
      seedMark: '4:01.20',
      checkInCallTime: '11:45 AM',
      eventStartTime: '12:05 PM',
      isRelay: true,
      relayTeamCode: 'A',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_18',
      eventCode: '4x400m',
      eventLabel: '4×400m Relay',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Lane 3',
      athleteName: "Northview HS 'A'",
      schoolName: 'Northview HS',
      seedMark: '4:04.75',
      checkInCallTime: '11:45 AM',
      eventStartTime: '12:05 PM',
      isRelay: true,
      relayTeamCode: 'A',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_19',
      eventCode: '4x400m',
      eventLabel: '4×400m Relay',
      division: 'Varsity',
      genderDivision: 'F',
      heat: 1,
      laneOrHip: 'Lane 6',
      athleteName: "Oak Grove HS 'A'",
      schoolName: 'Oak Grove HS',
      seedMark: '4:08.10',
      checkInCallTime: '11:45 AM',
      eventStartTime: '12:05 PM',
      isRelay: true,
      relayTeamCode: 'A',
      timingProvenance: 'OFFICIAL_FAT',
    },

    // Boys Long Jump Varsity — Flight 1
    {
      id: 'vc_20',
      eventCode: 'LJ',
      eventLabel: 'Long Jump',
      division: 'Varsity',
      genderDivision: 'M',
      flight: 1,
      order: 1,
      bibNumber: '451',
      athleteName: 'Isaiah Brooks',
      schoolName: 'Oak Grove HS',
      seedMark: '21-06.50',
      checkInCallTime: '9:35 AM',
      eventStartTime: '10:00 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_21',
      eventCode: 'LJ',
      eventLabel: 'Long Jump',
      division: 'Varsity',
      genderDivision: 'M',
      flight: 1,
      order: 2,
      bibNumber: '258',
      athleteName: 'Lucas Morales',
      schoolName: 'Lincoln HS',
      seedMark: '21-11.00',
      checkInCallTime: '9:35 AM',
      eventStartTime: '10:00 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_22',
      eventCode: 'LJ',
      eventLabel: 'Long Jump',
      division: 'Varsity',
      genderDivision: 'M',
      flight: 1,
      order: 3,
      bibNumber: '162',
      athleteName: 'Owen Reyes',
      schoolName: 'Willow Glen HS',
      seedMark: '22-03.25',
      checkInCallTime: '9:35 AM',
      eventStartTime: '10:00 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },

    // Girls Shot Put Varsity — Flight 1
    {
      id: 'vc_23',
      eventCode: 'SP',
      eventLabel: 'Shot Put',
      division: 'Varsity',
      genderDivision: 'F',
      flight: 1,
      order: 1,
      bibNumber: '368',
      athleteName: 'Sofia Delgado',
      schoolName: 'Northview HS',
      seedMark: '36-09.00',
      checkInCallTime: '10:05 AM',
      eventStartTime: '10:30 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_24',
      eventCode: 'SP',
      eventLabel: 'Shot Put',
      division: 'Varsity',
      genderDivision: 'F',
      flight: 1,
      order: 2,
      bibNumber: '474',
      athleteName: 'Tessa Nguyen',
      schoolName: 'Oak Grove HS',
      seedMark: '38-04.50',
      checkInCallTime: '10:05 AM',
      eventStartTime: '10:30 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },

    // Girls Long Jump Varsity — Flight 1 (Linked to Sample Field-Official Pass DEMO-LJ-F1)
    {
      id: 'vc_25',
      eventCode: 'LJ',
      eventLabel: 'Long Jump',
      division: 'Varsity',
      genderDivision: 'F',
      flight: 1,
      order: 1,
      bibNumber: '381',
      athleteName: 'Priya Nair',
      schoolName: 'Northview HS',
      seedMark: '18-04.00',
      checkInCallTime: '10:15 AM',
      eventStartTime: '10:40 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_26',
      eventCode: 'LJ',
      eventLabel: 'Long Jump',
      division: 'Varsity',
      genderDivision: 'F',
      flight: 1,
      order: 2,
      bibNumber: '282',
      athleteName: 'Elena Ruiz',
      schoolName: 'Lincoln HS',
      seedMark: '17-10.50',
      checkInCallTime: '10:15 AM',
      eventStartTime: '10:40 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_27',
      eventCode: 'LJ',
      eventLabel: 'Long Jump',
      division: 'Varsity',
      genderDivision: 'F',
      flight: 1,
      order: 3,
      bibNumber: '185',
      athleteName: 'Ava Patel',
      schoolName: 'Willow Glen HS',
      seedMark: '17-07.25',
      checkInCallTime: '10:15 AM',
      eventStartTime: '10:40 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
    {
      id: 'vc_28',
      eventCode: 'LJ',
      eventLabel: 'Long Jump',
      division: 'Varsity',
      genderDivision: 'F',
      flight: 1,
      order: 4,
      bibNumber: '488',
      athleteName: 'Nadia Gomez',
      schoolName: 'Oak Grove HS',
      seedMark: '17-02.00',
      checkInCallTime: '10:15 AM',
      eventStartTime: '10:40 AM',
      timingProvenance: 'OFFICIAL_FAT',
    },
  ];

  const heats = groupPublicMeetEntriesIntoHeats(sampleEntries).map((heat) =>
    heat.eventCode === '1600m' && heat.genderDivision === 'F' && heat.heatOrFlightNumber === 1
      ? { ...heat, isScoredOfficial: true }
      : heat
  );

  const thermal = evaluateStadiumThermalAndWind({
    tempF: 76,
    dewPointF: 54,
    windMps: 1.4,
  });

  const sampleUpdatedAt = '2026-04-18T16:45:00.000Z';

  const draftProgram: PublicMeetProgramPayload = {
    slug: 'valley-classic-2026',
    meetTitle: 'Valley Classic Invitational',
    meetDate: '2026-04-18',
    venueName: 'Westmont Track Stadium',
    venueAddress: '4805 Westmont Ave, Campbell, CA 95008',
    liveResultsUrl: 'https://live.athletic.net/meets/valley-classic-2026',
    timingCompanyName: 'Bay Area FAT Timing',
    hostTeamName: 'Willow Glen HS',
    visitingLogisticsNote:
      'Team drop-off at South Gate. Tents on East grass berm only. Clerk check-in opens 20 min before track events at the 100m start.',
    visitingLogistics: {
      visitingBusDropOff:
        'South Gate team drop-off lane off Westmont Ave; team buses park in Lot C.',
      spectatorParking:
        'Main Stadium Lot A & East Overflow Lot (free spectator entry via North Gate).',
      gateFeeNote:
        '$8 adults · $5 students/seniors · Children under 6 free (GoFan & cash accepted).',
      coachesMeetingNote:
        '9:15 AM at the Finish Line Tent — final scratches due by 9:30 AM.',
      tentMapNote:
        'Team canopies on East grass berm & upper concrete concourse only (no stakes on turf).',
    },
    weatherStatus: {
      tempF: thermal.tempF,
      dewPointF: thermal.dewPointF,
      windMps: thermal.windMps,
      thermalSum: thermal.thermalSum,
      thermalAdvisory: thermal.thermalAdvisory,
      updatedAt: sampleUpdatedAt,
    },
    scoringFormat: 'INVITATIONAL_6_PLACE',
    activeFieldPasses: [
      {
        passCode: 'DEMO-LJ-F1',
        eventCode: 'LJ',
        eventLabel: 'Long Jump',
        division: 'Varsity',
        flightNumber: 1,
        isVertical: false,
        requirePin: false,
        athleteCount: 4,
        markedCount: 2,
        updatedAt: sampleUpdatedAt,
      },
    ],
    meetDelayMinutes: 10,
    nowOnTrackLabel: 'Girls 1600m · Heat 1',
    firstCallLabel: 'Boys 400m · Heats 1–2',
    schools: ['Lincoln HS', 'Northview HS', 'Oak Grove HS', 'Willow Glen HS'],
    heats,
    participantCount: sampleEntries.length,
    sourceKind: 'SAMPLE_DEMO',
    timingProvenanceNotice: TIMING_PROVENANCE_NOTICE,
    updatedAt: sampleUpdatedAt,
  };

  return {
    ...draftProgram,
    scoreboard: computeMeetTeamScoreboard(draftProgram, draftProgram.scoringFormat),
  };
}

function readLocalPublicMeetsMap(): Record<string, PublicMeetProgramPayload> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(LOCAL_PUBLIC_MEETS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, PublicMeetProgramPayload>;
  } catch {
    return {};
  }
}

export function saveLocalUniversalMeet(program: PublicMeetProgramPayload): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const cleanSlug = sanitizePublicMeetSlug(program.slug);
    if (!cleanSlug) return;
    const existing = readLocalPublicMeetsMap();
    existing[cleanSlug] = {
      ...program,
      slug: cleanSlug,
      updatedAt: program.updatedAt || new Date().toISOString(),
    };
    // Cap to latest 20 local meets to keep localStorage bounded
    const sorted = Object.values(existing)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .slice(0, 20);
    const trimmed: Record<string, PublicMeetProgramPayload> = {};
    for (const item of sorted) {
      trimmed[item.slug] = item;
    }
    window.localStorage.setItem(LOCAL_PUBLIC_MEETS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function loadLocalUniversalMeet(slug: string): PublicMeetProgramPayload | null {
  const cleanSlug = sanitizePublicMeetSlug(slug);
  if (!cleanSlug) return null;
  const map = readLocalPublicMeetsMap();
  return map[cleanSlug] || null;
}

export function listLocalUniversalMeets(): PublicMeetProgramPayload[] {
  const map = readLocalPublicMeetsMap();
  return Object.values(map).sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
}
