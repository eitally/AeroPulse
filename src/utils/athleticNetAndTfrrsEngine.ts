import type {
  CoachEventGroup,
  ExternalTeamPlatform,
  FieldEventCode,
  FieldEventLogRecord,
  FieldTrialEntry,
  OfficialRacePlatform,
  OfficialTrackSurface,
  PracticeVenueCategory,
  TeamBroadcastWorkout,
  TeamExternalSyncConfig,
  TeamMembershipRecord,
  TeamOrgType,
  TeamSummaryWithRole,
  UnifiedActivity,
} from '../types.ts';
import {
  computeOfficialRaceTrainingLoad,
  formatFatTime,
  parseFatTimeString,
  synthesizeOfficialRaceActivity,
  type ParsedOfficialRaceCandidate,
} from './officialRaceSynthesizer.ts';
import {
  calibrateThresholdsFromSeedMark,
  getOrgTypeSafeguardingDefaults,
  inferEventGroupFromSeedMark,
} from '../physiology/teamOnboardingEngine.ts';
import {
  formatFieldMarkDual,
  getFieldEventSpec,
  parseFieldMarkToMeters,
  summarizeFieldSeries,
} from '../physiology/fieldEventsEngine.ts';
import { getLocalDateIso } from '../physiology/stravaLoadCalibration.ts';

export type ExternalPasteKind = 'ICS_CALENDAR' | 'ROSTER' | 'SCHEDULE' | 'MEET_RESULTS' | 'HY3_FILE';

export interface ParsedHyTekHy3Team {
  teamCode: string;
  teamName: string;
}

export interface ParsedHyTekHy3Entry {
  athleteId: string;
  athleteName: string;
  teamCode?: string;
  teamName?: string;
  genderDivision?: 'M' | 'F';
  division?: string;
  graduationYear?: number;
  eventCode: string;
  seedMark: string;
  isRelay?: boolean;
  relayTeamCode?: string;
  relayLegOrder?: 1 | 2 | 3 | 4;
}

export interface ParsedHyTekHy3Result {
  meetTitle?: string;
  meetDate?: string;
  teamCode?: string;
  teamName?: string;
  teams?: ParsedHyTekHy3Team[];
  athletes: ParsedExternalRosterAthlete[];
  entries: ParsedHyTekHy3Entry[];
  results: ParsedExternalMeetResultRow[];
}

export interface ParsedExternalTeamUrl {
  platform: 'ATHLETIC_NET' | 'TFRRS';
  canonicalUrl: string;
  athleticNetSchoolId?: string;
  athleticNetSportSlug?: 'xc' | 'track-and-field-outdoor' | 'track-and-field-indoor';
  tfrrsTeamCode?: string;
  genderHint?: 'M' | 'F';
  orgTypeHint?: TeamOrgType;
  inferredTeamName?: string;
}

export interface ParsedExternalMeetEvent {
  date: string; // YYYY-MM-DD
  name: string;
  locationName?: string;
  locationCategory: PracticeVenueCategory;
  scheduledTime?: string; // HH:mm
  distanceMeters?: number;
  description?: string;
  externalSource: ExternalTeamPlatform;
}

export interface ParsedExternalRosterAthlete {
  name: string;
  squadGroup: string;
  teamCode?: string;
  teamName?: string;
  eventGroup?: CoachEventGroup;
  graduationYear?: number;
  gradeLabel?: string;
  genderDivision?: 'M' | 'F' | 'NONBINARY';
  seedMarkOrFtp?: string;
  externalSource: ExternalTeamPlatform;
  externalAthleteId?: string;
  externalProfileUrl?: string;
  isMinorU18: boolean;
}

export interface ParsedExternalMeetResultRow {
  athleteName: string;
  teamName?: string;
  gradeOrYear?: string;
  graduationYear?: number;
  genderDivision?: 'M' | 'F';
  squadGroup?: string;
  date: string;
  meetName: string;
  eventLabel: string;
  eventDistanceMeters: number;
  fatTimeSecs: number;
  displayFatTime: string;
  placeFinish?: string;
  trackType: OfficialTrackSurface;
  platform: OfficialRacePlatform;
  externalSource: ExternalTeamPlatform;
  externalAthleteId?: string;
  externalProfileUrl?: string;
  sourceUrl?: string;
  isFieldEvent?: boolean;
  fieldEventCode?: FieldEventCode;
  fieldMarkMeters?: number;
  displayFieldMark?: string;
  windMps?: number;
  isWindAided?: boolean;
  isNoMarkOrFoul?: boolean;
}

export interface RosterMatchMemberRef {
  membershipId: string;
  invitedName: string;
  squadGroup: string;
  graduationYear?: number;
  externalAthleteId?: string;
}

export interface MatchedExternalMeetResult {
  row: ParsedExternalMeetResultRow;
  action: 'MATCHED' | 'CREATE_NEW';
  membershipId?: string;
  matchedAthleteName?: string;
  candidate: ParsedOfficialRaceCandidate;
  activity: UnifiedActivity;
}

export interface MatchedExternalFieldResult {
  row: ParsedExternalMeetResultRow;
  action: 'MATCHED' | 'CREATE_NEW';
  membershipId?: string;
  matchedAthleteName?: string;
  fieldRecordPreview: FieldEventLogRecord;
}

export interface ThreshBookmarkletEnvelopeV1 {
  schema: 'THRESH_SYNC_V1';
  sourcePlatform: 'ATHLETIC_NET' | 'TFRRS';
  pageUrl: string;
  pageTitle?: string;
  schoolId?: string;
  sportSlug?: string;
  capturedAt: string;
  athletes?: Array<{
    name: string;
    externalAthleteId?: string;
    externalProfileUrl?: string;
    squadGroup?: string;
    gradeOrYear?: string;
    genderDivision?: 'M' | 'F';
    seedMark?: string;
    teamName?: string;
  }>;
  meets?: Array<{
    date: string;
    name: string;
    locationName?: string;
    scheduledTime?: string;
    distanceText?: string;
  }>;
  results?: Array<{
    athleteName: string;
    teamName?: string;
    externalAthleteId?: string;
    externalProfileUrl?: string;
    gradeOrYear?: string;
    date?: string;
    meetName?: string;
    eventText: string;
    markText: string;
    placeFinish?: string;
  }>;
  rawTextFallback?: string;
}

export const COURSE_DISTANCE_PRESETS: Array<{
  id: string;
  label: string;
  distanceMeters: number;
  eventLabel: string;
  trackType: OfficialTrackSurface;
}> = [
  {
    id: 'AUTO',
    label: 'Auto-Detect From Text / Course Name',
    distanceMeters: 5000,
    eventLabel: 'XC 5K',
    trackType: 'XC_COURSE',
  },
  {
    id: 'FIVE_K_XC',
    label: '5K XC (5,000m)',
    distanceMeters: 5000,
    eventLabel: 'XC 5K',
    trackType: 'XC_COURSE',
  },
  {
    id: 'THREE_MILE_XC',
    label: '3.0 mi XC (4,828m)',
    distanceMeters: 4828,
    eventLabel: '3.0 mi XC',
    trackType: 'XC_COURSE',
  },
  {
    id: 'CRYSTAL_SPRINGS',
    label: '2.95 mi XC — Crystal Springs (4,748m)',
    distanceMeters: 4748,
    eventLabel: '2.95 mi XC (Crystal Springs)',
    trackType: 'XC_COURSE',
  },
  {
    id: 'MONTGOMERY_HILL',
    label: '2.74 mi XC — Montgomery Hill (4,410m)',
    distanceMeters: 4410,
    eventLabel: '2.74 mi XC (Montgomery Hill)',
    trackType: 'XC_COURSE',
  },
  {
    id: 'NCAA_6K_XC',
    label: 'NCAA Women 6K XC (6,000m)',
    distanceMeters: 6000,
    eventLabel: 'XC 6K',
    trackType: 'XC_COURSE',
  },
  {
    id: 'NCAA_8K_XC',
    label: 'NCAA Men 8K XC (8,000m)',
    distanceMeters: 8000,
    eventLabel: 'XC 8K',
    trackType: 'XC_COURSE',
  },
  {
    id: 'TRACK_1600',
    label: 'Track 1600m (Outdoor 400m)',
    distanceMeters: 1600,
    eventLabel: '1600m',
    trackType: 'OUTDOOR_400M',
  },
  {
    id: 'TRACK_3200',
    label: 'Track 3200m (Outdoor 400m)',
    distanceMeters: 3200,
    eventLabel: '3200m',
    trackType: 'OUTDOOR_400M',
  },
];

const ICONIC_COURSE_PATTERNS: Array<{
  pattern: RegExp;
  distanceMeters: number;
  eventLabel: string;
}> = [
  { pattern: /crystal\s*springs/i, distanceMeters: 4748, eventLabel: '2.95 mi XC (Crystal Springs)' },
  { pattern: /montgomery\s*hill/i, distanceMeters: 4410, eventLabel: '2.74 mi XC (Montgomery Hill)' },
  { pattern: /toro\s*park/i, distanceMeters: 4828, eventLabel: '3.0 mi XC (Toro Park)' },
  { pattern: /mt\.?\s*sac/i, distanceMeters: 4715, eventLabel: '2.93 mi XC (Mt. SAC)' },
  { pattern: /woodward\s*park/i, distanceMeters: 5000, eventLabel: 'XC 5K (Woodward Park)' },
  { pattern: /baylands/i, distanceMeters: 5000, eventLabel: 'XC 5K (Baylands)' },
  { pattern: /hellyer/i, distanceMeters: 4828, eventLabel: '3.0 mi XC (Hellyer)' },
  { pattern: /half\s*moon\s*bay/i, distanceMeters: 3862, eventLabel: '2.4 mi XC (Half Moon Bay)' },
  { pattern: /central\s*park|lynnbrook|fremont\s*high/i, distanceMeters: 3380, eventLabel: '2.1 mi XC' },
];

export function normalizeWebcalUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^webcals:\/\//i.test(trimmed)) {
    return trimmed.replace(/^webcals:\/\//i, 'https://');
  }
  if (/^webcal:\/\//i.test(trimmed)) {
    return trimmed.replace(/^webcal:\/\//i, 'https://');
  }
  return trimmed;
}

function normalizeAthleticSportSlug(
  rawSegment?: string
): 'xc' | 'track-and-field-outdoor' | 'track-and-field-indoor' {
  const s = (rawSegment || '').toLowerCase();
  if (s.includes('indoor')) return 'track-and-field-indoor';
  if (s.includes('track') || s.includes('tf')) return 'track-and-field-outdoor';
  return 'xc';
}

function titleCaseSlug(slug: string): string {
  return slug
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      if (w.toLowerCase() === 'st') return 'St.';
      if (w.length <= 2 && w === w.toUpperCase()) return w;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(' ');
}

/**
 * Parses Athletic.net or TFRRS team URLs into normalized team IDs & canonical URLs.
 * Supports:
 * - https://www.athletic.net/photos/team/1073/xc
 * - https://www.athletic.net/team/1073/xc
 * - https://www.athletic.net/team/1073/track-and-field-outdoor
 * - https://www.athletic.net/CrossCountry/School.aspx?SchoolID=1073
 * - https://www.tfrrs.org/teams/tf/CA_college_m_Stanford.html
 * - https://xc.tfrrs.org/teams/xc/CA_college_f_Stanford.html
 */
export function parseExternalTeamUrl(rawUrl: string): ParsedExternalTeamUrl | null {
  const cleaned = String(rawUrl || '').trim();
  if (!cleaned) return null;

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'athletic.net' || host.endsWith('.athletic.net')) {
    const modernMatch = parsed.pathname.match(
      /^\/(?:photos\/)?team\/(\d{2,10})(?:\/([a-z0-9-]+))?/i
    );
    const schoolIdParam = parsed.searchParams.get('SchoolID');
    const schoolId = modernMatch?.[1] || (schoolIdParam && /^\d{2,10}$/.test(schoolIdParam) ? schoolIdParam : '');
    if (!schoolId) return null;

    const legacySport = /trackandfield/i.test(parsed.pathname)
      ? 'track-and-field-outdoor'
      : 'xc';
    const sportSlug = normalizeAthleticSportSlug(modernMatch?.[2] || legacySport);
    const canonicalUrl = `https://www.athletic.net/team/${schoolId}/${sportSlug}`;
    const knownSchoolName = schoolId === '1073' ? 'Willow Glen High School' : undefined;

    return {
      platform: 'ATHLETIC_NET',
      canonicalUrl,
      athleticNetSchoolId: schoolId,
      athleticNetSportSlug: sportSlug,
      orgTypeHint: 'HIGH_SCHOOL',
      ...(knownSchoolName ? { inferredTeamName: knownSchoolName } : {}),
    };
  }

  if (host === 'tfrrs.org' || host.endsWith('.tfrrs.org')) {
    const teamMatch = parsed.pathname.match(
      /^\/teams\/(?:(xc|tf)\/)?([A-Za-z0-9_-]+?)(?:\.html?)?$/i
    );
    const tfrrsCode = teamMatch?.[2] || parsed.pathname.replace(/[^A-Za-z0-9_-]/g, '');
    const codeParts = tfrrsCode.split('_');
    const genderRaw = (codeParts[2] || '').toLowerCase();
    const genderHint: 'M' | 'F' | undefined =
      genderRaw === 'm' ? 'M' : genderRaw === 'f' ? 'F' : undefined;
    const slugName = codeParts.length >= 4 ? titleCaseSlug(codeParts.slice(3).join(' ')) : undefined;
    const isCollege = tfrrsCode.toLowerCase().includes('_college_');

    return {
      platform: 'TFRRS',
      canonicalUrl: parsed.toString(),
      tfrrsTeamCode: tfrrsCode || undefined,
      genderHint,
      orgTypeHint: isCollege ? 'COLLEGIATE' : 'HIGH_SCHOOL',
      ...(slugName ? { inferredTeamName: slugName } : {}),
    };
  }

  return null;
}

export function resolveRaceEventDistance(
  rawText: string,
  fallbackMeters = 5000
): {
  eventLabel: string;
  distanceMeters: number;
  trackType: OfficialTrackSurface;
  isCrossCountry: boolean;
} {
  const s = String(rawText || '').trim();
  const isIndoor = /\bindoor\b|200m\s*banked|flat\s*200/i.test(s);
  const trackSurface: OfficialTrackSurface = isIndoor ? 'INDOOR_BANKED_200M' : 'OUTDOOR_400M';

  // Exact iconic XC course lookup (Crystal Springs 2.95 mi, Montgomery Hill 2.74 mi, etc.)
  for (const preset of ICONIC_COURSE_PATTERNS) {
    if (preset.pattern.test(s)) {
      return {
        eventLabel: preset.eventLabel,
        distanceMeters: preset.distanceMeters,
        trackType: 'XC_COURSE',
        isCrossCountry: true,
      };
    }
  }

  // Explicit distance in miles (e.g. "2.95 Miles", "2.74 mi", "3.0 Miles", "1 Mile")
  const mileMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:miles?|mi)\b/i);
  if (mileMatch) {
    const miles = parseFloat(mileMatch[1]);
    if (Number.isFinite(miles) && miles > 0) {
      const meters = Math.round(miles * 1609.344);
      if (Math.abs(miles - 1) < 0.02 && !/\bxc\b|cross\s*country/i.test(s)) {
        return { eventLabel: '1 Mile', distanceMeters: 1609, trackType: trackSurface, isCrossCountry: false };
      }
      if (Math.abs(miles - 2) < 0.03 && /\btrack\b|outdoor|indoor/i.test(s)) {
        return { eventLabel: '2 Mile', distanceMeters: 3219, trackType: trackSurface, isCrossCountry: false };
      }
      const isXc = /\bxc\b|cross|invitational|opener|classic|park|hill|springs|league|bval|ccs/i.test(s) || miles >= 1.9;
      return {
        eventLabel: isXc ? `${miles.toFixed(miles % 1 === 0 ? 1 : 2)} mi XC` : `${miles} mi`,
        distanceMeters: meters,
        trackType: isXc ? 'XC_COURSE' : 'ROAD',
        isCrossCountry: isXc,
      };
    }
  }

  // Track or XC metric distances: 5K, 6K, 8K, 10K, 100m..10000m
  const kMatch = s.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    const km = parseFloat(kMatch[1]);
    if (Number.isFinite(km) && km > 0) {
      const meters = Math.round(km * 1000);
      const isXc = !/\broad\b|\btrack\b/i.test(s);
      return {
        eventLabel: isXc ? `XC ${km}K` : `Road ${km}K`,
        distanceMeters: meters,
        trackType: isXc ? 'XC_COURSE' : 'ROAD',
        isCrossCountry: isXc,
      };
    }
  }

  const hurdleMatch = s.match(/(?<![\d.])(\d{2,3})\s*m\s*(?:h|hurdles?)\b/i);
  if (hurdleMatch) {
    const meters = parseInt(hurdleMatch[1], 10);
    if (Number.isFinite(meters) && meters >= 50 && meters <= 400) {
      return {
        eventLabel: `${meters}mH`,
        distanceMeters: meters,
        trackType: trackSurface,
        isCrossCountry: false,
      };
    }
  }

  const meterMatch = s.match(/(?<![\d.])(\d{2,5}(?:,\d{3})?)\s*m(?:eters?)?\b/i);
  if (meterMatch) {
    const meters = parseInt(meterMatch[1].replace(/,/g, ''), 10);
    if (Number.isFinite(meters) && meters >= 50) {
      const isXc = /\bxc\b|cross\s*country|varsity|frosh|jv\b/i.test(s) && meters >= 3000;
      const eventLabel =
        isXc && meters === 5000 ? 'XC 5K' : `${meters}m`;
      return {
        eventLabel,
        distanceMeters: meters,
        trackType: isXc ? 'XC_COURSE' : trackSurface,
        isCrossCountry: isXc,
      };
    }
  }

  const isFallbackXc = fallbackMeters >= 3000;
  return {
    eventLabel: isFallbackXc
      ? fallbackMeters === 4748
        ? '2.95 mi XC'
        : fallbackMeters === 4410
          ? '2.74 mi XC'
          : `XC ${(fallbackMeters / 1000).toFixed(fallbackMeters % 1000 === 0 ? 0 : 1)}K`
      : `${fallbackMeters}m`,
    distanceMeters: fallbackMeters,
    trackType: isFallbackXc ? 'XC_COURSE' : trackSurface,
    isCrossCountry: isFallbackXc,
  };
}

function unescapeIcsValue(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function parseIcsDateAndTime(
  rawValue: string,
  targetTimezone?: string
): { date: string; scheduledTime?: string } | null {
  const clean = rawValue.trim();
  const dateOnly = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    return { date: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}` };
  }
  const dateTimeMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i);
  if (dateTimeMatch) {
    const year = Number(dateTimeMatch[1]);
    const month = Number(dateTimeMatch[2]);
    const day = Number(dateTimeMatch[3]);
    const hour = Number(dateTimeMatch[4]);
    const minute = Number(dateTimeMatch[5]);
    const second = Number(dateTimeMatch[6] || '0');
    const isUtc = Boolean(dateTimeMatch[7]);

    if (isUtc) {
      const utcDate = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
      if (!Number.isNaN(utcDate.getTime())) {
        if (targetTimezone) {
          try {
            const parts = new Intl.DateTimeFormat('en-CA', {
              timeZone: targetTimezone,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            }).formatToParts(utcDate);
            const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
            const hh = get('hour') === '24' ? '00' : get('hour');
            return {
              date: `${get('year')}-${get('month')}-${get('day')}`,
              scheduledTime: `${hh}:${get('minute')}`,
            };
          } catch {
            // Fall through to host local time
          }
        }
        return {
          date: `${utcDate.getFullYear()}-${String(utcDate.getMonth() + 1).padStart(2, '0')}-${String(utcDate.getDate()).padStart(2, '0')}`,
          scheduledTime: `${String(utcDate.getHours()).padStart(2, '0')}:${String(utcDate.getMinutes()).padStart(2, '0')}`,
        };
      }
    }

    return {
      date: `${dateTimeMatch[1]}-${dateTimeMatch[2]}-${dateTimeMatch[3]}`,
      scheduledTime: `${dateTimeMatch[4]}:${dateTimeMatch[5]}`,
    };
  }
  return null;
}

function inferVenueCategoryFromMeetText(text: string): PracticeVenueCategory {
  if (/track|oval|stadium|relay|twilight|invite.*1600/i.test(text)) return 'TRACK';
  if (/road|half\s*marathon|10k\s*road|turkey\s*trot/i.test(text)) return 'ROAD_CAMPUS';
  return 'XC_COURSE';
}

/**
 * Parses an Athletic.net / Sidearm Sports RFC 5545 .ics calendar feed into MeetReady Meet events.
 */
export function parseIcsCalendarToMeets(
  icsText: string,
  externalSource: ExternalTeamPlatform = 'ATHLETIC_NET',
  targetTimezone?: string
): ParsedExternalMeetEvent[] {
  const unfolded = String(icsText || '').replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const meets: ParsedExternalMeetEvent[] = [];

  let calendarTimezone = targetTimezone;
  let inEvent = false;
  let summary = '';
  let dtstart = '';
  let location = '';
  let description = '';

  const flushEvent = () => {
    if (!summary || !dtstart) return;
    const parsedDt = parseIcsDateAndTime(dtstart, calendarTimezone);
    if (!parsedDt) return;
    const dist = resolveRaceEventDistance(`${summary} ${location} ${description}`, 5000);
    meets.push({
      date: parsedDt.date,
      name: summary.slice(0, 100),
      ...(location ? { locationName: location.slice(0, 120) } : {}),
      locationCategory: inferVenueCategoryFromMeetText(`${summary} ${location}`),
      ...(parsedDt.scheduledTime ? { scheduledTime: parsedDt.scheduledTime } : {}),
      distanceMeters: dist.distanceMeters,
      ...(description ? { description: description.slice(0, 260) } : {}),
      externalSource,
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (!inEvent && line.toUpperCase().startsWith('X-WR-TIMEZONE:')) {
      const tzVal = line.slice('X-WR-TIMEZONE:'.length).trim();
      if (!calendarTimezone && tzVal) calendarTimezone = tzVal;
      continue;
    }
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      summary = '';
      dtstart = '';
      location = '';
      description = '';
      continue;
    }
    if (line === 'END:VEVENT') {
      flushEvent();
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const rawKey = line.slice(0, colonIdx).split(';')[0].toUpperCase();
    const rawVal = unescapeIcsValue(line.slice(colonIdx + 1));

    if (rawKey === 'SUMMARY') summary = rawVal;
    else if (rawKey === 'DTSTART') dtstart = rawVal;
    else if (rawKey === 'LOCATION') location = rawVal;
    else if (rawKey === 'DESCRIPTION') description = rawVal;
  }

  return meets.sort((a, b) => a.date.localeCompare(b.date));
}

const MONTH_INDEX_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

export function parseFlexibleDateToIso(raw: string, fallbackYear = new Date().getFullYear()): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;

  const isoMatch = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  const slashMatch = s.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (slashMatch) {
    const mm = parseInt(slashMatch[1], 10);
    const dd = parseInt(slashMatch[2], 10);
    let yy = slashMatch[3] ? parseInt(slashMatch[3], 10) : fallbackYear;
    if (yy < 100) yy += 2000;
    if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }

  const monthMatch = s.match(
    /(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?/i
  );
  if (monthMatch) {
    const mm = MONTH_INDEX_MAP[monthMatch[1].toLowerCase()];
    const dd = parseInt(monthMatch[2], 10);
    const yy = monthMatch[3] ? parseInt(monthMatch[3], 10) : fallbackYear;
    if (mm && dd >= 1 && dd <= 31) {
      return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }

  return null;
}

export function tryParseBookmarkletEnvelope(rawText: string): ThreshBookmarkletEnvelopeV1 | null {
  const trimmed = String(rawText || '').trim();
  const payload = trimmed.startsWith('THRESH_SYNC_V1:')
    ? trimmed.slice('THRESH_SYNC_V1:'.length).trim()
    : trimmed;
  if (!payload.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(payload) as Partial<ThreshBookmarkletEnvelopeV1>;
    if (parsed && parsed.schema === 'THRESH_SYNC_V1') {
      return parsed as ThreshBookmarkletEnvelopeV1;
    }
  } catch {
    // ignore malformed json
  }
  return null;
}

export function parsePastedScheduleToMeets(
  rawText: string,
  options: { defaultYear?: number; externalSource?: ExternalTeamPlatform } = {}
): ParsedExternalMeetEvent[] {
  const source = options.externalSource || 'ATHLETIC_NET';
  const defaultYear = options.defaultYear || new Date().getFullYear();

  const envelope = tryParseBookmarkletEnvelope(rawText);
  if (envelope?.meets && envelope.meets.length > 0) {
    return envelope.meets
      .map((m): ParsedExternalMeetEvent | null => {
        const iso = parseFlexibleDateToIso(m.date, defaultYear);
        if (!iso || !m.name?.trim()) return null;
        const dist = resolveRaceEventDistance(
          `${m.name} ${m.locationName || ''} ${m.distanceText || ''}`,
          5000
        );
        return {
          date: iso,
          name: m.name.trim().slice(0, 100),
          ...(m.locationName ? { locationName: m.locationName.trim().slice(0, 120) } : {}),
          locationCategory: inferVenueCategoryFromMeetText(`${m.name} ${m.locationName || ''}`),
          ...(m.scheduledTime ? { scheduledTime: m.scheduledTime.trim() } : {}),
          distanceMeters: dist.distanceMeters,
          externalSource: envelope.sourcePlatform,
        };
      })
      .filter((x): x is ParsedExternalMeetEvent => x !== null);
  }

  if (rawText.includes('BEGIN:VEVENT')) {
    return parseIcsCalendarToMeets(rawText, source);
  }

  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const meets: ParsedExternalMeetEvent[] = [];
  for (const line of lines) {
    if (/^(date|calendar|season\s+schedule|meet\s*\|)/i.test(line)) continue;
    const cols = splitDelimitedLine(line);
    const dateIso = parseFlexibleDateToIso(cols[0] || line, defaultYear);
    if (!dateIso) continue;

    let name = '';
    let locationName: string | undefined;
    let scheduledTime: string | undefined;

    if (cols.length >= 2) {
      const remainder = cols
        .slice(1)
        .map((c) => c.trim())
        .filter(Boolean);
      name = remainder[0] || '';
      for (const cell of remainder.slice(1)) {
        const timeMatch = cell.match(/^(\d{1,2}:\d{2})\s*(am|pm)?$/i);
        if (timeMatch) {
          let hh = parseInt(timeMatch[1].split(':')[0], 10);
          const mm = parseInt(timeMatch[1].split(':')[1], 10);
          const ap = (timeMatch[2] || '').toLowerCase();
          if (ap === 'pm' && hh < 12) hh += 12;
          if (ap === 'am' && hh === 12) hh = 0;
          scheduledTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        } else if (!/^\d+(?:\.\d+)?\s*(mi|km|k|m)$/i.test(cell) && !locationName) {
          locationName = cell;
        }
      }
    } else {
      const stripped = line
        .replace(
          /(?:\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:,?\s*\d{4})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i,
          ''
        )
        .replace(/^[,\-–|\s]+/, '')
        .trim();
      const parts = stripped.split(/\s+@\s+|\s+-\s+/);
      name = (parts[0] || '').trim();
      if (parts[1]) locationName = parts[1].trim();
    }

    if (!name || name.length < 3) continue;
    const dist = resolveRaceEventDistance(line, 5000);
    meets.push({
      date: dateIso,
      name: name.slice(0, 100),
      ...(locationName ? { locationName: locationName.slice(0, 120) } : {}),
      locationCategory: inferVenueCategoryFromMeetText(`${name} ${locationName || ''} ${line}`),
      ...(scheduledTime ? { scheduledTime } : {}),
      distanceMeters: dist.distanceMeters,
      externalSource: source,
    });
  }

  return meets;
}

function splitDelimitedLine(line: string): string[] {
  if (line.includes('\t')) {
    return line.split('\t').map((c) => c.trim());
  }
  if (line.includes('|')) {
    return line.split('|').map((c) => c.trim());
  }
  if (line.includes(';')) {
    return line.split(';').map((c) => c.trim());
  }
  if (line.includes(',')) {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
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
  return line.split(/\s{2,}/).map((c) => c.trim());
}

/**
 * Resolves High School (9-12, Fr/So/Jr/Sr) or Collegiate (FR-1..SR-4/GR) grade token into graduation year.
 */
export function resolveGraduationYearFromGradeToken(
  token: string,
  refDate = new Date()
): { graduationYear?: number; gradeLabel?: string; isCollegeClass?: boolean } {
  const clean = String(token || '').trim().toUpperCase();
  if (!clean) return {};
  const academicEndYear = refDate.getMonth() >= 6 ? refDate.getFullYear() + 1 : refDate.getFullYear();

  if (/^\d{4}$/.test(clean)) {
    const yr = parseInt(clean, 10);
    if (yr >= 2000 && yr <= 2045) return { graduationYear: yr, gradeLabel: String(yr) };
  }

  const gradeNum = clean.match(/^(?:GR(?:ADE)?\s*)?(9|10|11|12)(?:TH)?$/);
  if (gradeNum) {
    const g = parseInt(gradeNum[1], 10);
    return {
      graduationYear: academicEndYear + (12 - g),
      gradeLabel: `${g}th`,
    };
  }

  const colMatch = clean.match(/^(FR|SO|JR|SR)-([1-5])$/);
  if (colMatch) {
    const mapOffset: Record<string, number> = { SR: 0, JR: 1, SO: 2, FR: 3 };
    return {
      graduationYear: academicEndYear + mapOffset[colMatch[1]],
      gradeLabel: clean,
      isCollegeClass: true,
    };
  }

  if (clean === 'FRESHMAN' || clean === 'FR') {
    return { graduationYear: academicEndYear + 3, gradeLabel: 'Fr' };
  }
  if (clean === 'SOPHOMORE' || clean === 'SO') {
    return { graduationYear: academicEndYear + 2, gradeLabel: 'So' };
  }
  if (clean === 'JUNIOR' || clean === 'JR') {
    return { graduationYear: academicEndYear + 1, gradeLabel: 'Jr' };
  }
  if (clean === 'SENIOR' || clean === 'SR') {
    return { graduationYear: academicEndYear, gradeLabel: 'Sr' };
  }
  if (clean === 'GR' || clean === 'GRAD') {
    return { graduationYear: academicEndYear, gradeLabel: 'GR', isCollegeClass: true };
  }

  return {};
}

export function normalizeAthleteMatchKey(name: string): string {
  const s = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const commaParts = s.split(',').map((p) => p.trim()).filter(Boolean);
  const reordered =
    commaParts.length === 2 ? `${commaParts[1]} ${commaParts[0]}` : s;
  return reordered.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function formatAthleteDisplayName(rawName: string): string {
  const s = String(rawName || '').trim();
  const commaParts = s.split(',').map((p) => p.trim()).filter(Boolean);
  if (commaParts.length === 2) {
    return `${commaParts[1]} ${commaParts[0]}`.replace(/\s+/g, ' ').trim();
  }
  return s.replace(/\s+/g, ' ');
}

const ATHLETE_NAME_CELL_PATTERN =
  /^[A-Za-zÀ-ÿ'’.-]{1,24}(?:\s+[A-Za-zÀ-ÿ'’.-]{1,24}){1,4}$|^[A-Za-zÀ-ÿ'’.-]{2,24},\s*[A-Za-zÀ-ÿ'’.-]{1,24}(?:\s+[A-Za-zÀ-ÿ'’.-]{1,24})?$/;

function stripExternalNoiseForMarkScan(raw: string): string {
  return String(raw || '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/(?:AID=|\/athletes?\/)\d+/gi, ' ')
    .replace(/\b\d{4}-\d{1,2}-\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, ' ');
}

function extractWindReading(raw: string): {
  windMps?: number;
  isWindAided?: boolean;
  matchedText?: string;
  cleaned: string;
} {
  let working = stripExternalNoiseForMarkScan(raw);
  let windMps: number | undefined;
  let isWindAided: boolean | undefined;
  let matchedText: string | undefined;

  const signedMatch = working.match(
    /(?:^|[\s(|;,])((?:wind\s*[:=]?\s*|w\s*[:=]?\s*)?[+-]\s*\d(?:\.\d{1,2})?\s*(?:m\/s|w)?)(?=$|[\s)|;,])/i
  );
  if (signedMatch) {
    const token = signedMatch[1];
    const numMatch = token.match(/([+-]\s*\d(?:\.\d{1,2})?)/);
    if (numMatch) {
      const parsed = parseFloat(numMatch[1].replace(/\s+/g, ''));
      if (Number.isFinite(parsed) && Math.abs(parsed) <= 15) {
        windMps = Number(parsed.toFixed(2));
        isWindAided = windMps > 2.0;
        matchedText = token;
        working = working
          .replace(token, ' ')
          .replace(/\(\s*\)/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      }
    }
  }

  if (!isWindAided) {
    if (/(?:\d+(?:\.\d+)?m?w\b|(?:^|\s)[(]?w[)]?(?=$|\s))/i.test(working)) {
      isWindAided = true;
    }
  }

  return { windMps, isWindAided, matchedText, cleaned: working };
}

function detectFieldEventContext(
  text: string
): { code: FieldEventCode; label: string; genderDivision?: 'M' | 'F' } | null {
  const s = String(text || '').trim();
  if (!s) return null;
  const genderDivision: 'M' | 'F' | undefined = /\b(?:boys?|men'?s?|men)\b/i.test(s)
    ? 'M'
    : /\b(?:girls?|women'?s?|women)\b/i.test(s)
      ? 'F'
      : undefined;

  const rules: Array<{ pattern: RegExp; code: FieldEventCode; label: string }> = [
    { pattern: /\blong\s+jump\b|\bLJ\b/i, code: 'LJ', label: 'Long Jump' },
    { pattern: /\btriple\s+jump\b|\bTJ\b/i, code: 'TJ', label: 'Triple Jump' },
    { pattern: /\bhigh\s+jump\b|\bHJ\b/i, code: 'HJ', label: 'High Jump' },
    { pattern: /\bpole\s+vault\b|\bPV\b/i, code: 'PV', label: 'Pole Vault' },
    { pattern: /\bshot\s+put\b|(?:^|[\s|;,/])SP(?:$|[\s|;,/])/i, code: 'SP', label: 'Shot Put' },
    { pattern: /\bdiscus(?:\s+throw)?\b|(?:^|[\s|;,/])DT(?:$|[\s|;,/])/i, code: 'DISCUS', label: 'Discus' },
    { pattern: /\bjavelin(?:\s+throw)?\b|(?:^|[\s|;,/])JT(?:$|[\s|;,/])/i, code: 'JAVELIN', label: 'Javelin' },
    { pattern: /\bhammer(?:\s+throw)?\b|(?:^|[\s|;,/])HT(?:$|[\s|;,/])/i, code: 'HAMMER', label: 'Hammer' },
  ];
  for (const r of rules) {
    // Require uppercase for 2-letter abbreviations unless full event name is written
    if (
      r.pattern.test(s) &&
      (/\b(?:long\s+jump|triple\s+jump|high\s+jump|pole\s+vault|shot\s+put|discus|javelin|hammer)\b/i.test(s) ||
        /\b(?:LJ|TJ|HJ|PV|SP|DT|JT|HT)\b/.test(s))
    ) {
      return { code: r.code, label: r.label, ...(genderDivision ? { genderDivision } : {}) };
    }
  }
  return null;
}

interface ExtractedFieldMarkCandidate {
  rawToken: string;
  markMeters?: number;
  displayMark: string;
  isNoMarkOrFoul?: boolean;
  hasTrailingWindFlag?: boolean;
}

function extractFieldMarkCandidate(
  raw: string,
  hasFieldContext: boolean
): ExtractedFieldMarkCandidate | null {
  const windInfo = extractWindReading(raw);
  const cleaned = windInfo.cleaned;

  // 1. Imperial feet-inches quote format: 21' 6.5", 21'6", 6' 2"
  const quoteMatch = cleaned.match(/(\d{1,3}\s*(?:'|ft)\s*\d{1,2}(?:\.\d{1,2})?\s*(?:"|in)?)\s*(w)?/i);
  if (quoteMatch) {
    const core = quoteMatch[1].replace(/w$/i, '').trim();
    const meters = parseFieldMarkToMeters(core);
    if (meters !== null) {
      return {
        rawToken: quoteMatch[0].trim(),
        markMeters: meters,
        displayMark: formatFieldMarkDual(meters),
        hasTrailingWindFlag: Boolean(quoteMatch[2]),
      };
    }
  }

  // 2. Imperial dash format: 21-06.50, 6-02, 13-06.25, 45-04.25, 142-08
  const dashMatch = cleaned.match(/\b(\d{1,3}-\d{1,2}(?:\.\d{1,2})?)(w)?\b/i);
  if (dashMatch) {
    const meters = parseFieldMarkToMeters(dashMatch[1]);
    if (meters !== null) {
      return {
        rawToken: dashMatch[0],
        markMeters: meters,
        displayMark: formatFieldMarkDual(meters),
        hasTrailingWindFlag: Boolean(dashMatch[2]),
      };
    }
  }

  // 3. Feet-only format: 15ft, 15'
  const ftOnlyMatch = cleaned.match(/\b(\d{1,3}(?:\.\d{1,2})?\s*(?:'|ft))(w)?\b/i);
  if (ftOnlyMatch && hasFieldContext) {
    const meters = parseFieldMarkToMeters(ftOnlyMatch[1]);
    if (meters !== null) {
      return {
        rawToken: ftOnlyMatch[0],
        markMeters: meters,
        displayMark: formatFieldMarkDual(meters),
        hasTrailingWindFlag: Boolean(ftOnlyMatch[2]),
      };
    }
  }

  // 4. Metric field mark with decimal + 'm' suffix: 6.57m, 1.95m, 14.82m, 52.10m
  const metricMatch = cleaned.match(/(?<![\d.])(\d{1,3}\.\d{1,3})\s*m(?:eters?)?(w)?\b/i);
  if (metricMatch) {
    const meters = parseFieldMarkToMeters(`${metricMatch[1]}m`);
    if (meters !== null) {
      return {
        rawToken: metricMatch[0].trim(),
        markMeters: meters,
        displayMark: formatFieldMarkDual(meters),
        hasTrailingWindFlag: Boolean(metricMatch[2]),
      };
    }
  }

  if (hasFieldContext) {
    // 5. Bare metric mark under an explicit field header (without colon time)
    if (!/\d{1,2}:\d{2}/.test(cleaned)) {
      const bareMetric = cleaned.match(/(?<![\d.:+-])(\d{1,3}\.\d{1,2})(w)?(?![\d.:%])/i);
      if (bareMetric) {
        const meters = parseFieldMarkToMeters(bareMetric[1]);
        if (meters !== null) {
          return {
            rawToken: bareMetric[0],
            markMeters: meters,
            displayMark: formatFieldMarkDual(meters),
            hasTrailingWindFlag: Boolean(bareMetric[2]),
          };
        }
      }
    }

    // 6. FOUL / NH / NM / ND under field context
    const nmMatch = cleaned.match(/\b(FOUL|NH|NM|ND)\b/i);
    if (nmMatch) {
      const label = nmMatch[1].toUpperCase();
      return {
        rawToken: nmMatch[0],
        displayMark: label,
        isNoMarkOrFoul: true,
      };
    }
  }

  return null;
}

function detectTrackEventHeader(line: string): boolean {
  const s = String(line || '').trim();
  if (!s || s.length > 90) return false;
  if (detectFieldEventContext(s)) return false;
  if (/\d{1,2}:\d{2}/.test(s)) return false;
  if (extractFieldMarkCandidate(s, false)) return false;
  return /\b(?:50|55|60|100|110|200|300|400|800|1000|1500|1600|3000|3200|5000|10000)\s*m(?:h|eters?)?\b|\b4x\d{3}m?\b|\bdmr\b|\b(?:1|2)\s*miles?\b|\bxc\b|cross\s*country|\b(?:3|5|6|8|10)k\b/i.test(
    s
  );
}

function extractSeedTimeToken(raw: string): string | undefined {
  const { cleaned } = extractWindReading(raw);
  const withoutFieldMarks = cleaned
    .replace(/\b\d{1,3}\s*(?:'|ft|-)\s*\d{1,2}(?:\.\d{1,2})?(?:\s*(?:"|in))?[a-zA-Z]*\b/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:miles?|mi|km|k|meters?|m|ft|in)[a-zA-Z]*\b/gi, ' ');
  const match = withoutFieldMarks.match(
    /\b(\d{1,2}:\d{2}(?:\.\d{1,2})?[a-zA-Z]*|\d{1,2}\.\d{2}[a-zA-Z]*)\b/
  );
  return match ? match[1] : undefined;
}

function detectSquadSectionHeader(line: string): string | null {
  const l = line.trim();
  if (l.length > 65 || /\d{1,2}:\d{2}/.test(l) || /@/.test(l)) return null;
  if (/^(?:boys?|men'?s?)\s+varsity\b/i.test(l)) return 'Boys Varsity';
  if (/^(?:girls?|women'?s?)\s+varsity\b/i.test(l)) return 'Girls Varsity';
  if (/^varsity\b/i.test(l)) return 'Varsity';
  if (/^(?:boys?|men'?s?)?\s*(?:junior\s+varsity|jv)\b/i.test(l)) return 'Junior Varsity';
  if (/^(?:boys?|girls?)?\s*(?:frosh\/?soph|freshman\/?sophomore|f\/s)\b/i.test(l)) return 'Frosh/Soph';
  if (/^(?:men'?s?|women'?s?)?\s*(?:roster|athletes?)\s*$/i.test(l)) {
    if (/women/i.test(l)) return 'Women';
    if (/men/i.test(l)) return 'Men';
  }
  return null;
}

function inferGenderFromSection(section: string): 'M' | 'F' | undefined {
  if (/\b(?:boys?|men'?s?|men)\b/i.test(section)) return 'M';
  if (/\b(?:girls?|women'?s?|women)\b/i.test(section)) return 'F';
  return undefined;
}

/**
 * Parses Athletic.net copy-pasted team rosters, TFRRS official CSV roster exports,
 * Hy-Tek CSV rosters, or Bookmarklet THRESH_SYNC_V1 payloads.
 */
export function parseExternalTeamRoster(
  rawText: string,
  options: {
    orgType?: TeamOrgType;
    defaultSquad?: string;
    externalSource?: ExternalTeamPlatform;
  } = {}
): ParsedExternalRosterAthlete[] {
  const orgType = options.orgType || 'HIGH_SCHOOL';
  const defaultSquad = options.defaultSquad || 'Varsity';
  const defaultSource =
    options.externalSource ||
    (/tfrrs/i.test(rawText) ? 'TFRRS' : 'ATHLETIC_NET');

  const envelope = tryParseBookmarkletEnvelope(rawText);
  if (envelope?.athletes && envelope.athletes.length > 0) {
    return envelope.athletes
      .filter((a) => Boolean(a.name?.trim()))
      .map((a) => {
        const gradeMeta = resolveGraduationYearFromGradeToken(a.gradeOrYear || '');
        const cleanSeed = a.seedMark ? extractSeedTimeToken(a.seedMark) || a.seedMark : undefined;
        return {
          name: formatAthleteDisplayName(a.name).slice(0, 64),
          squadGroup: a.squadGroup || defaultSquad,
          ...(cleanSeed && inferEventGroupFromSeedMark(cleanSeed)
            ? { eventGroup: inferEventGroupFromSeedMark(cleanSeed) }
            : {}),
          ...(gradeMeta.graduationYear ? { graduationYear: gradeMeta.graduationYear } : {}),
          ...(gradeMeta.gradeLabel ? { gradeLabel: gradeMeta.gradeLabel } : {}),
          ...(a.genderDivision ? { genderDivision: a.genderDivision } : {}),
          ...(cleanSeed ? { seedMarkOrFtp: cleanSeed } : {}),
          externalSource: envelope.sourcePlatform,
          ...(a.externalAthleteId ? { externalAthleteId: a.externalAthleteId } : {}),
          ...(a.externalProfileUrl ? { externalProfileUrl: a.externalProfileUrl } : {}),
          isMinorU18: orgType === 'HIGH_SCHOOL',
        };
      });
  }

  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const firstCols = splitDelimitedLine(lines[0]).map((c) =>
    c.toLowerCase().replace(/[^a-z0-9]/g, '')
  );
  const isTabularHeader =
    firstCols.length >= 2 &&
    firstCols.some((c) =>
      ['tfrrsid', 'athleteid', 'firstname', 'lastname', 'name', 'athlete', 'gender', 'year', 'grade'].includes(c)
    );

  if (isTabularHeader) {
    const colIdx = {
      tfrrsId: firstCols.findIndex((c) => c === 'tfrrsid' || c === 'athleteid' || c === 'aid'),
      firstName: firstCols.findIndex((c) => c === 'firstname' || c === 'first'),
      lastName: firstCols.findIndex((c) => c === 'lastname' || c === 'last'),
      name: firstCols.findIndex((c) => c === 'name' || c === 'athlete' || c === 'fullname'),
      gender: firstCols.findIndex((c) => c === 'gender' || c === 'sex'),
      year: firstCols.findIndex((c) => c === 'year' || c === 'class' || c === 'grade' || c === 'gradyear'),
      squad: firstCols.findIndex((c) => c === 'squad' || c === 'division' || c === 'group'),
      seed: firstCols.findIndex((c) => c === 'seed' || c === 'pr' || c === 'sb' || c === 'mark' || c === '5k'),
      event: firstCols.findIndex((c) => c === 'event' || c === 'events'),
    };

    const out: ParsedExternalRosterAthlete[] = [];
    for (const line of lines.slice(1)) {
      const cols = splitDelimitedLine(line);
      const rawName =
        colIdx.firstName >= 0 || colIdx.lastName >= 0
          ? `${colIdx.firstName >= 0 ? cols[colIdx.firstName] || '' : ''} ${colIdx.lastName >= 0 ? cols[colIdx.lastName] || '' : ''}`.trim()
          : cols[colIdx.name >= 0 ? colIdx.name : 0] || '';
      const name = formatAthleteDisplayName(rawName);
      if (!name || name.length < 2) continue;

      const extId = colIdx.tfrrsId >= 0 ? cols[colIdx.tfrrsId]?.trim() : undefined;
      const gRaw = colIdx.gender >= 0 ? cols[colIdx.gender]?.trim().toUpperCase() : '';
      const genderDivision: 'M' | 'F' | undefined =
        gRaw.startsWith('M') || gRaw === 'B'
          ? 'M'
          : gRaw.startsWith('F') || gRaw.startsWith('W') || gRaw === 'G'
            ? 'F'
            : undefined;
      const gradeMeta =
        colIdx.year >= 0 ? resolveGraduationYearFromGradeToken(cols[colIdx.year] || '') : {};
      const seedRaw = colIdx.seed >= 0 ? cols[colIdx.seed]?.trim() : '';
      const squadGroup =
        (colIdx.squad >= 0 && cols[colIdx.squad]?.trim()) ||
        (genderDivision === 'F' ? 'Women Varsity' : genderDivision === 'M' ? 'Men Varsity' : defaultSquad);
      const eventHint = colIdx.event >= 0 ? cols[colIdx.event]?.trim() : '';

      const inferredEventGroup =
        inferEventGroupFromSeedMark(eventHint || seedRaw) ||
        (/xc|cross|5k|6k|8k|3200/i.test(eventHint) ? 'DISTANCE' : undefined);
      out.push({
        name: name.slice(0, 64),
        squadGroup,
        ...(inferredEventGroup ? { eventGroup: inferredEventGroup } : {}),
        ...(gradeMeta.graduationYear ? { graduationYear: gradeMeta.graduationYear } : {}),
        ...(gradeMeta.gradeLabel ? { gradeLabel: gradeMeta.gradeLabel } : {}),
        ...(genderDivision ? { genderDivision } : {}),
        ...(seedRaw ? { seedMarkOrFtp: seedRaw } : {}),
        externalSource: extId && /^\d+$/.test(extId) && defaultSource === 'TFRRS' ? 'TFRRS' : defaultSource,
        ...(extId ? { externalAthleteId: extId } : {}),
        ...(extId && defaultSource === 'TFRRS'
          ? { externalProfileUrl: `https://www.tfrrs.org/athletes/${extId}.html` }
          : {}),
        isMinorU18: orgType === 'HIGH_SCHOOL' && !gradeMeta.isCollegeClass,
      });
    }
    return out;
  }

  // Freeform Select-All & Paste from Athletic.net / TFRRS team roster or season-best pages
  let activeSquad = defaultSquad;
  let activeGender: 'M' | 'F' | undefined;
  const seen = new Set<string>();
  const athletes: ParsedExternalRosterAthlete[] = [];

  for (const rawLine of lines) {
    const header = detectSquadSectionHeader(rawLine);
    if (header) {
      activeSquad = header;
      activeGender = inferGenderFromSection(header) || activeGender;
      continue;
    }

    // Skip navigation chrome from Select-All copies
    if (/^(?:athletic\.net|tfrrs|sign\s*in|home|calendar|records|rankings|photos|roster|season\s*bests|filters?)$/i.test(rawLine)) {
      continue;
    }

    const aidMatch = rawLine.match(/(?:AID=|\/athletes\/)(\d{4,10})/i);
    const strippedLine = rawLine.replace(/https?:\/\/\S+/g, '').trim();
    const cols = splitDelimitedLine(strippedLine);

    let name = '';
    let gradeMeta: ReturnType<typeof resolveGraduationYearFromGradeToken> = {};
    let seedMark: string | undefined;

    if (cols.length >= 2) {
      for (const cell of cols) {
        if (/^\d{1,3}\.?$/.test(cell) && parseInt(cell, 10) > 12) continue; // skip place rank
        if (!gradeMeta.gradeLabel) {
          const gm = resolveGraduationYearFromGradeToken(cell);
          if (gm.graduationYear || gm.gradeLabel) {
            gradeMeta = gm;
            continue;
          }
        }
        if (!seedMark) {
          const sm = extractSeedTimeToken(cell);
          if (sm) {
            seedMark = sm;
            continue;
          }
        }
        if (!name && ATHLETE_NAME_CELL_PATTERN.test(cell)) {
          name = formatAthleteDisplayName(cell);
        }
      }
    } else {
      // Single line space-separated copy (e.g. "Lucas Alvarez 11 15:24.8" or "12 Sofia Chen 18:19.4")
      const seed = extractSeedTimeToken(strippedLine);
      if (seed) seedMark = seed;
      const tokens = strippedLine
        .replace(seed || '', '')
        .trim()
        .split(/\s+/);
      const nameParts: string[] = [];
      for (const tok of tokens) {
        if (/^\d+\.$/.test(tok)) continue;
        const gm = resolveGraduationYearFromGradeToken(tok);
        if (!gradeMeta.gradeLabel && (gm.graduationYear || gm.gradeLabel)) {
          gradeMeta = gm;
          continue;
        }
        if (/^[A-Za-zÀ-ÿ'.,-]+$/.test(tok)) {
          nameParts.push(tok);
        }
      }
      if (nameParts.length >= 2) {
        name = formatAthleteDisplayName(nameParts.join(' '));
      }
    }

    if (!name || name.length < 3 || /^\d+$/.test(name)) continue;
    const key = normalizeAthleteMatchKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const freeformGroup = inferEventGroupFromSeedMark(seedMark || '');
    athletes.push({
      name: name.slice(0, 64),
      squadGroup: activeSquad,
      ...(freeformGroup ? { eventGroup: freeformGroup } : {}),
      ...(gradeMeta.graduationYear ? { graduationYear: gradeMeta.graduationYear } : {}),
      ...(gradeMeta.gradeLabel ? { gradeLabel: gradeMeta.gradeLabel } : {}),
      ...(activeGender ? { genderDivision: activeGender } : {}),
      ...(seedMark ? { seedMarkOrFtp: seedMark } : {}),
      externalSource: defaultSource,
      ...(aidMatch?.[1] ? { externalAthleteId: aidMatch[1] } : {}),
      isMinorU18: orgType === 'HIGH_SCHOOL' && !gradeMeta.isCollegeClass,
    });
  }

  return athletes;
}

/**
 * Parses whole-team Athletic.net, TFRRS, Hy-Tek semicolon/CSV, or Bookmarklet meet results,
 * supporting team filtering (e.g. "Willow Glen") and custom XC course distances (2.95 mi, etc.).
 */
export function parseExternalMeetResults(
  rawText: string,
  options: {
    defaultMeetName?: string;
    defaultDateIso?: string;
    defaultCourseOrDistance?: string;
    teamFilterKeyword?: string;
    externalSource?: ExternalTeamPlatform;
    sourceUrl?: string;
  } = {}
): ParsedExternalMeetResultRow[] {
  const defaultDate = options.defaultDateIso || getLocalDateIso();
  const defaultMeet = options.defaultMeetName || 'Official Invitational';
  const source: ExternalTeamPlatform =
    options.externalSource || (/tfrrs/i.test(rawText) ? 'TFRRS' : 'ATHLETIC_NET');
  const teamKeyword = (options.teamFilterKeyword || '').trim().toLowerCase();

  const envelope = tryParseBookmarkletEnvelope(rawText);
  if (envelope) {
    if (envelope.results && envelope.results.length > 0) {
      const out: ParsedExternalMeetResultRow[] = [];
      for (const r of envelope.results) {
        if (teamKeyword && r.teamName && !r.teamName.toLowerCase().includes(teamKeyword)) {
          continue;
        }
        if (!r.athleteName) continue;
        const gm = resolveGraduationYearFromGradeToken(r.gradeOrYear || '');
        const inlineField = detectFieldEventContext(r.eventText || '');
        const fieldMark = extractFieldMarkCandidate(r.markText || '', Boolean(inlineField));
        const windInfo = extractWindReading(r.markText || '');
        if (inlineField || (fieldMark && !extractSeedTimeToken(r.markText || ''))) {
          const fc: FieldEventCode = inlineField?.code || 'LJ';
          const spec = getFieldEventSpec(fc);
          out.push({
            athleteName: formatAthleteDisplayName(r.athleteName),
            ...(r.teamName ? { teamName: r.teamName } : {}),
            ...(gm.gradeLabel ? { gradeOrYear: gm.gradeLabel } : {}),
            ...(gm.graduationYear ? { graduationYear: gm.graduationYear } : {}),
            ...(inlineField?.genderDivision ? { genderDivision: inlineField.genderDivision } : {}),
            date: parseFlexibleDateToIso(r.date || '') || defaultDate,
            meetName: r.meetName || envelope.pageTitle || defaultMeet,
            eventLabel: inlineField?.label || spec.label,
            eventDistanceMeters: 0,
            fatTimeSecs: 0,
            displayFatTime: fieldMark?.displayMark || r.markText || 'NM',
            ...(r.placeFinish ? { placeFinish: r.placeFinish } : {}),
            trackType: 'OUTDOOR_400M',
            platform: envelope.sourcePlatform === 'TFRRS' ? 'TFRRS' : 'Athletic.net',
            externalSource: envelope.sourcePlatform,
            ...(r.externalAthleteId ? { externalAthleteId: r.externalAthleteId } : {}),
            ...(r.externalProfileUrl ? { externalProfileUrl: r.externalProfileUrl } : {}),
            sourceUrl: envelope.pageUrl || options.sourceUrl,
            isFieldEvent: true,
            fieldEventCode: fc,
            ...(fieldMark?.markMeters !== undefined ? { fieldMarkMeters: fieldMark.markMeters } : {}),
            displayFieldMark: fieldMark?.displayMark || r.markText || 'NM',
            ...(typeof windInfo.windMps === 'number' ? { windMps: windInfo.windMps } : {}),
            ...(windInfo.isWindAided || fieldMark?.hasTrailingWindFlag ? { isWindAided: true } : {}),
            ...(fieldMark?.isNoMarkOrFoul ? { isNoMarkOrFoul: true } : {}),
          });
          continue;
        }

        const fatSecs = parseFatTimeString(r.markText);
        if (fatSecs <= 0) continue;
        const resolvedDist = resolveRaceEventDistance(
          `${r.eventText || ''} ${r.meetName || ''} ${options.defaultCourseOrDistance || ''}`,
          5000
        );
        out.push({
          athleteName: formatAthleteDisplayName(r.athleteName),
          ...(r.teamName ? { teamName: r.teamName } : {}),
          ...(gm.gradeLabel ? { gradeOrYear: gm.gradeLabel } : {}),
          ...(gm.graduationYear ? { graduationYear: gm.graduationYear } : {}),
          date: parseFlexibleDateToIso(r.date || '') || defaultDate,
          meetName: r.meetName || envelope.pageTitle || defaultMeet,
          eventLabel: resolvedDist.eventLabel,
          eventDistanceMeters: resolvedDist.distanceMeters,
          fatTimeSecs: fatSecs,
          displayFatTime: formatFatTime(fatSecs),
          ...(r.placeFinish ? { placeFinish: r.placeFinish } : {}),
          trackType: resolvedDist.trackType,
          platform: envelope.sourcePlatform === 'TFRRS' ? 'TFRRS' : 'Athletic.net',
          externalSource: envelope.sourcePlatform,
          ...(r.externalAthleteId ? { externalAthleteId: r.externalAthleteId } : {}),
          ...(r.externalProfileUrl ? { externalProfileUrl: r.externalProfileUrl } : {}),
          sourceUrl: envelope.pageUrl || options.sourceUrl,
          ...(typeof windInfo.windMps === 'number' ? { windMps: windInfo.windMps } : {}),
          ...(windInfo.isWindAided ? { isWindAided: true } : {}),
        });
      }
      if (out.length > 0) return out;
    }

    // Bookmarklet fallback: parse rawTextFallback filtered by teamFilterKeyword when structured results[] is empty
    if (envelope.rawTextFallback && envelope.rawTextFallback.trim().length > 10) {
      return parseExternalMeetResults(envelope.rawTextFallback, {
        ...options,
        defaultMeetName: envelope.pageTitle || options.defaultMeetName,
        externalSource: envelope.sourcePlatform,
        sourceUrl: envelope.pageUrl || options.sourceUrl,
      });
    }
    return [];
  }

  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let currentMeet = defaultMeet;
  let currentDate = defaultDate;
  let currentCourse = options.defaultCourseOrDistance || '';
  let currentSquad: string | undefined;
  let currentGender: 'M' | 'F' | undefined;
  let currentFieldEvent: { code: FieldEventCode; label: string; genderDivision?: 'M' | 'F' } | undefined;
  const results: ParsedExternalMeetResultRow[] = [];

  for (const rawLine of lines) {
    // Check metadata header lines (e.g., "Meet: Crystal Springs Invite | Date: 2026-10-17 | Course: Crystal Springs 2.95 mi")
    const meetHeader = rawLine.match(/^(?:meet|event\s*header)\s*:\s*([^|]+)/i);
    if (meetHeader) {
      currentMeet = meetHeader[1].trim();
      const d = parseFlexibleDateToIso(rawLine);
      if (d) currentDate = d;
      const headerField = detectFieldEventContext(rawLine);
      if (headerField) {
        currentFieldEvent = headerField;
        if (headerField.genderDivision) currentGender = headerField.genderDivision;
      } else if (/mile|km|k\b|meter|springs|hill|park/i.test(rawLine)) {
        currentCourse = rawLine;
        currentFieldEvent = undefined;
      }
      continue;
    }

    const sectionHeader = detectSquadSectionHeader(rawLine);
    if (sectionHeader) {
      currentSquad = sectionHeader;
      const g = inferGenderFromSection(rawLine);
      if (g) currentGender = g;
      const headerField = detectFieldEventContext(rawLine);
      if (headerField) {
        currentFieldEvent = headerField;
      } else if (detectTrackEventHeader(rawLine)) {
        currentFieldEvent = undefined;
        currentCourse = rawLine;
      } else if (/mile|km|k\b|meter|springs|hill|park/i.test(rawLine)) {
        currentCourse = rawLine;
      }
      continue;
    }

    // Event header lines such as "Boys Long Jump", "Girls Shot Put Finals", "Boys 60m Finals"
    const lineFieldHeader = detectFieldEventContext(rawLine);
    const hasSeedTimeOnLine = Boolean(extractSeedTimeToken(rawLine));
    const hasFieldMarkOnLine = Boolean(extractFieldMarkCandidate(rawLine, Boolean(lineFieldHeader || currentFieldEvent)));
    if (lineFieldHeader && !hasFieldMarkOnLine && !hasSeedTimeOnLine && !rawLine.includes('|') && !rawLine.includes('\t')) {
      currentFieldEvent = lineFieldHeader;
      if (lineFieldHeader.genderDivision) currentGender = lineFieldHeader.genderDivision;
      continue;
    }
    if (detectTrackEventHeader(rawLine) && !rawLine.includes('|') && !rawLine.includes('\t')) {
      currentFieldEvent = undefined;
      currentCourse = rawLine;
      const g = inferGenderFromSection(rawLine);
      if (g) currentGender = g;
      continue;
    }

    // Determine row-level event classification (inline field event overrides track, inline track event overrides field header)
    const inlineField = detectFieldEventContext(rawLine);
    const inlineTrackMatch =
      !inlineField &&
      /\b(?:50|55|60|100|110|200|300|400|800|1000|1500|1600|3000|3200|5000|10000)\s*m(?:h|eters?)?\b|\b4x\d{3}m?\b|\bdmr\b|\b(?:1|2)\s*miles?\b|\b(?:3|5|6|8|10)k\b/i.test(
        rawLine
      );
    const activeFieldEvent = inlineField || (inlineTrackMatch ? undefined : currentFieldEvent);
    const windInfo = extractWindReading(rawLine);
    const fieldCandidate = extractFieldMarkCandidate(rawLine, Boolean(activeFieldEvent));
    const markToken = !activeFieldEvent ? extractSeedTimeToken(rawLine) : undefined;
    const isFieldRow = Boolean(activeFieldEvent && fieldCandidate) || (!markToken && Boolean(fieldCandidate && inlineField));

    if (!isFieldRow && !markToken) continue;

    let fatSecs = 0;
    if (!isFieldRow && markToken) {
      fatSecs = parseFatTimeString(markToken);
      if (!fatSecs || fatSecs < 5.5 || fatSecs > 7200) continue;
    }

    // Extract optional explicit date & external athlete ID
    const rowDate = parseFlexibleDateToIso(rawLine) || currentDate;
    const aidMatch = rawLine.match(/(?:AID=|\/athletes\/)(\d{4,10})/i);

    const cols = splitDelimitedLine(rawLine.replace(/https?:\/\/\S+/g, '').trim());
    let athleteName = '';
    let teamName: string | undefined;
    let placeFinish: string | undefined;
    let gradeOrYear: string | undefined;
    let graduationYear: number | undefined;
    let eventContextText = `${currentCourse} ${currentMeet}`;

    const strippedMarkToken = isFieldRow ? fieldCandidate?.rawToken || '' : markToken || '';
    const strippedWindToken = windInfo.matchedText || '';

    if (cols.length >= 2) {
      for (const cell of cols) {
        if (
          !cell ||
          cell === strippedMarkToken ||
          cell === rowDate ||
          (strippedWindToken && cell.includes(strippedWindToken)) ||
          /^[+-]\s*\d(?:\.\d{1,2})?\s*(?:m\/s|w)?$/i.test(cell.replace(/[()]/g, '').trim())
        ) {
          continue;
        }
        if (
          isFieldRow &&
          fieldCandidate &&
          (cell === fieldCandidate.rawToken ||
            cell.replace(/\s+/g, ' ').includes(fieldCandidate.rawToken))
        ) {
          continue;
        }
        if (isFieldRow && detectFieldEventContext(cell)) {
          continue;
        }
        if (/^(\d{1,4})(?:st|nd|rd|th)?$/i.test(cell) && !placeFinish && parseInt(cell, 10) <= 2000) {
          const val = parseInt(cell, 10);
          if (val >= 9 && val <= 12 && !gradeOrYear && !athleteName) {
            placeFinish = String(val);
          } else if (val >= 9 && val <= 12 && athleteName && !gradeOrYear) {
            const gm = resolveGraduationYearFromGradeToken(cell);
            gradeOrYear = gm.gradeLabel;
            graduationYear = gm.graduationYear;
          } else if (!placeFinish) {
            placeFinish = cell;
          }
          continue;
        }
        const gm = resolveGraduationYearFromGradeToken(cell);
        if ((gm.graduationYear || gm.gradeLabel) && !/^\d{4}$/.test(cell)) {
          gradeOrYear = gm.gradeLabel;
          graduationYear = gm.graduationYear;
          continue;
        }
        if (/(\d+(?:\.\d+)?\s*(?:miles?|mi|k|km|m)\b|crystal\s*springs|montgomery\s*hill|track|xc)/i.test(cell)) {
          eventContextText = `${cell} ${eventContextText}`;
          if (!/^\d{2,4}m$|^\d+(?:\.\d+)?\s*(?:miles?|mi|k)$/i.test(cell) && !currentMeet) {
            currentMeet = cell;
          }
          continue;
        }
        if (!athleteName && ATHLETE_NAME_CELL_PATTERN.test(cell)) {
          athleteName = formatAthleteDisplayName(cell);
          continue;
        }
        if (athleteName && !teamName && /[A-Za-z]{2,}/.test(cell) && !cell.includes(':')) {
          teamName = cell;
        }
      }
    } else {
      // Single-line pasted row e.g. "4  Lucas Alvarez  11  Willow Glen  15:18.4  2.95 mi" or "1  Marcus Vance  11  Central HS  21-06.50 (+1.4)"
      let lineRemainder = rawLine
        .replace(strippedMarkToken, ' ')
        .replace(rowDate, ' ');
      if (strippedWindToken) {
        lineRemainder = lineRemainder.replace(strippedWindToken, ' ');
      }
      lineRemainder = lineRemainder.replace(/\(\s*\)/g, ' ').trim();
      const tokens = lineRemainder.split(/\s+/).filter(Boolean);
      const placeCandidate = tokens[0]?.match(/^(\d{1,3})\.?$/);
      if (placeCandidate) {
        placeFinish = placeCandidate[1];
        tokens.shift();
      }
      const words: string[] = [];
      for (let tIdx = 0; tIdx < tokens.length; tIdx += 1) {
        const tok = tokens[tIdx];
        if (/^[+-]\s*\d(?:\.\d{1,2})?(?:w|m\/s)?$/i.test(tok.replace(/[()]/g, ''))) continue;
        if (/^\d{2,4}m(?:h)?$/i.test(tok) || /^\d+(?:\.\d+)?k$/i.test(tok)) {
          eventContextText = `${tok} ${eventContextText}`;
          continue;
        }
        if (
          /^\d+(?:\.\d+)?$/.test(tok) &&
          tokens[tIdx + 1] &&
          /^(?:mi|miles?|km|k)$/i.test(tokens[tIdx + 1])
        ) {
          eventContextText = `${tok} ${tokens[tIdx + 1]} ${eventContextText}`;
          tIdx += 1;
          continue;
        }
        const gm = resolveGraduationYearFromGradeToken(tok);
        if (!gradeOrYear && (gm.graduationYear || gm.gradeLabel)) {
          gradeOrYear = gm.gradeLabel;
          graduationYear = gm.graduationYear;
          continue;
        }
        words.push(tok);
      }
      if (words.length >= 2) {
        athleteName = formatAthleteDisplayName(words.slice(0, 2).join(' '));
        if (words.length > 2) {
          teamName = words.slice(2).join(' ');
        }
      }
    }

    if (!athleteName || athleteName.length < 3) continue;
    if (teamKeyword && teamName && !teamName.toLowerCase().includes(teamKeyword)) {
      continue;
    }

    const platform: OfficialRacePlatform = source === 'TFRRS' ? 'TFRRS' : 'Athletic.net';
    const rowGender =
      inlineField?.genderDivision ||
      activeFieldEvent?.genderDivision ||
      inferGenderFromSection(rawLine) ||
      currentGender;

    if (isFieldRow && fieldCandidate) {
      const fc: FieldEventCode = activeFieldEvent?.code || 'LJ';
      const spec = getFieldEventSpec(fc);
      const displayField = fieldCandidate.displayMark;
      const isWindAided = Boolean(windInfo.isWindAided || fieldCandidate.hasTrailingWindFlag);
      results.push({
        athleteName: athleteName.slice(0, 64),
        ...(teamName ? { teamName } : {}),
        ...(gradeOrYear ? { gradeOrYear } : {}),
        ...(graduationYear ? { graduationYear } : {}),
        ...(currentSquad ? { squadGroup: currentSquad } : {}),
        ...(rowGender ? { genderDivision: rowGender } : {}),
        date: rowDate,
        meetName: currentMeet,
        eventLabel: activeFieldEvent?.label || spec.label,
        eventDistanceMeters: 0,
        fatTimeSecs: 0,
        displayFatTime: displayField,
        ...(placeFinish ? { placeFinish } : {}),
        trackType: 'OUTDOOR_400M',
        platform,
        externalSource: source,
        ...(aidMatch?.[1] ? { externalAthleteId: aidMatch[1] } : {}),
        ...(options.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
        isFieldEvent: true,
        fieldEventCode: fc,
        ...(fieldCandidate.markMeters !== undefined ? { fieldMarkMeters: fieldCandidate.markMeters } : {}),
        displayFieldMark: displayField,
        ...(typeof windInfo.windMps === 'number' ? { windMps: windInfo.windMps } : {}),
        ...(isWindAided ? { isWindAided: true } : {}),
        ...(fieldCandidate.isNoMarkOrFoul ? { isNoMarkOrFoul: true } : {}),
      });
      continue;
    }

    const resolvedDist = resolveRaceEventDistance(eventContextText, 5000);
    results.push({
      athleteName: athleteName.slice(0, 64),
      ...(teamName ? { teamName } : {}),
      ...(gradeOrYear ? { gradeOrYear } : {}),
      ...(graduationYear ? { graduationYear } : {}),
      ...(currentSquad ? { squadGroup: currentSquad } : {}),
      ...(rowGender ? { genderDivision: rowGender } : {}),
      date: rowDate,
      meetName: currentMeet,
      eventLabel: resolvedDist.eventLabel,
      eventDistanceMeters: resolvedDist.distanceMeters,
      fatTimeSecs: fatSecs,
      displayFatTime: formatFatTime(fatSecs),
      ...(placeFinish ? { placeFinish } : {}),
      trackType: resolvedDist.trackType,
      platform,
      externalSource: source,
      ...(aidMatch?.[1] ? { externalAthleteId: aidMatch[1] } : {}),
      ...(options.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
      ...(typeof windInfo.windMps === 'number' ? { windMps: windInfo.windMps } : {}),
      ...(windInfo.isWindAided ? { isWindAided: true } : {}),
    });
  }

  return results;
}

export function buildExternalFieldEventLogRecord(params: {
  row: ParsedExternalMeetResultRow;
  teamId?: string;
  membershipId?: string;
  athleteName?: string;
  nowIso?: string;
  idSuffix?: string;
}): FieldEventLogRecord {
  const { row, teamId, membershipId, athleteName, nowIso, idSuffix } = params;
  const eventCode: FieldEventCode = row.fieldEventCode || 'LJ';
  const spec = getFieldEventSpec(eventCode);
  const attempts: FieldTrialEntry[] = row.isNoMarkOrFoul
    ? [
        {
          attemptNumber: 1,
          outcome: spec.mode === 'VERTICAL' ? 'MISS' : 'FOUL',
          ...(typeof row.windMps === 'number' ? { windMps: row.windMps } : {}),
          note: `${row.displayFieldMark || 'NM'} (${row.meetName})`,
        },
      ]
    : typeof row.fieldMarkMeters === 'number' && row.fieldMarkMeters > 0
      ? [
          {
            attemptNumber: 1,
            outcome: spec.mode === 'VERTICAL' ? 'CLEAR' : 'MARK',
            ...(spec.mode === 'VERTICAL'
              ? { barHeightMeters: row.fieldMarkMeters }
              : { markMeters: row.fieldMarkMeters }),
            ...(typeof row.windMps === 'number' ? { windMps: row.windMps } : {}),
            note: row.displayFieldMark || formatFieldMarkDual(row.fieldMarkMeters),
          },
        ]
      : [];
  const summary = summarizeFieldSeries(eventCode, attempts);
  const placeNum = row.placeFinish ? parseInt(row.placeFinish.replace(/\D/g, ''), 10) : NaN;
  const isWindAided = Boolean(row.isWindAided || (typeof row.windMps === 'number' && row.windMps > 2.0));
  const bestWindLegalMeters =
    typeof row.fieldMarkMeters === 'number' && row.fieldMarkMeters > 0 && !isWindAided
      ? row.fieldMarkMeters
      : undefined;

  return {
    id: `ext-field-${row.date}-${eventCode.toLowerCase()}-${idSuffix || Math.random().toString(36).slice(2, 8)}`,
    ...(teamId ? { teamId } : {}),
    ...(membershipId ? { membershipId } : {}),
    athleteName: athleteName || row.athleteName,
    date: row.date,
    eventCode,
    eventGroup: spec.eventGroup,
    isCompetition: true,
    meetOrPracticeTitle: row.meetName,
    attempts,
    ...(summary.bestMarkMeters !== null ? { bestMarkMeters: summary.bestMarkMeters } : {}),
    ...(bestWindLegalMeters !== undefined ? { bestWindLegalMeters } : {}),
    ...(typeof row.windMps === 'number' ? { bestMarkWindMps: row.windMps } : {}),
    ...(isWindAided ? { isWindAidedBest: true } : {}),
    ...(row.isNoMarkOrFoul ? { isNoHeight: true } : {}),
    ...(Number.isFinite(placeNum) && placeNum > 0 ? { placeRank: placeNum } : {}),
    createdAt: nowIso || new Date().toISOString(),
  };
}

export function isDuplicateExternalFieldLog(
  existing: FieldEventLogRecord,
  candidate: {
    membershipId?: string;
    athleteName: string;
    date: string;
    eventCode: FieldEventCode;
    bestMarkMeters?: number;
    isNoHeight?: boolean;
  }
): boolean {
  if (existing.date !== candidate.date || existing.eventCode !== candidate.eventCode) {
    return false;
  }
  const sameAthlete =
    candidate.membershipId && existing.membershipId
      ? existing.membershipId === candidate.membershipId
      : normalizeAthleteMatchKey(existing.athleteName) ===
        normalizeAthleteMatchKey(candidate.athleteName);
  if (!sameAthlete) return false;
  if (candidate.isNoHeight || existing.isNoHeight) {
    return Boolean(candidate.isNoHeight) === Boolean(existing.isNoHeight);
  }
  if (
    typeof candidate.bestMarkMeters === 'number' &&
    typeof existing.bestMarkMeters === 'number'
  ) {
    return Math.abs(existing.bestMarkMeters - candidate.bestMarkMeters) < 0.005;
  }
  return existing.bestMarkMeters === candidate.bestMarkMeters;
}

/**
 * Matches parsed meet result rows against an existing MeetReady team roster and generates
 * official race candidates & full UnifiedActivity objects with VDOT calibration (running),
 * or FieldEventLogRecord previews (jumps/throws/vaults without synthesizing running VDOT).
 */
export function matchExternalResultsToRoster(
  parsedResults: ParsedExternalMeetResultRow[],
  rosterMembers: RosterMatchMemberRef[]
): {
  matched: MatchedExternalMeetResult[];
  matchedFieldItems: MatchedExternalFieldResult[];
  matchedExistingCount: number;
  newWalkOnCount: number;
} {
  const byExternalId = new Map<string, RosterMatchMemberRef>();
  const byNormName = new Map<string, RosterMatchMemberRef>();

  for (const m of rosterMembers) {
    if (m.externalAthleteId) {
      byExternalId.set(m.externalAthleteId.trim(), m);
    }
    const key = normalizeAthleteMatchKey(m.invitedName);
    if (key) {
      byNormName.set(key, m);
    }
  }

  let matchedExistingCount = 0;
  let newWalkOnCount = 0;
  const matched: MatchedExternalMeetResult[] = [];
  const matchedFieldItems: MatchedExternalFieldResult[] = [];

  parsedResults.forEach((row, idx) => {
    const extMatch = row.externalAthleteId ? byExternalId.get(row.externalAthleteId.trim()) : undefined;
    const nameMatch = byNormName.get(normalizeAthleteMatchKey(row.athleteName));
    const target = extMatch || nameMatch;

    if (target) matchedExistingCount += 1;
    else newWalkOnCount += 1;

    if (row.isFieldEvent) {
      const fieldRecordPreview = buildExternalFieldEventLogRecord({
        row,
        membershipId: target?.membershipId,
        athleteName: target?.invitedName || row.athleteName,
        idSuffix: String(idx),
      });
      matchedFieldItems.push({
        row,
        action: target ? 'MATCHED' : 'CREATE_NEW',
        ...(target
          ? {
              membershipId: target.membershipId,
              matchedAthleteName: target.invitedName,
            }
          : {}),
        fieldRecordPreview,
      });
      return;
    }

    const candidate: ParsedOfficialRaceCandidate = {
      id: `ext-race-${row.date}-${idx}-${row.athleteName.replace(/[^a-z0-9]/gi, '').slice(0, 8)}`,
      date: row.date,
      meetName: row.meetName,
      eventLabel: row.eventLabel,
      eventDistanceMeters: row.eventDistanceMeters,
      fatTimeSecs: row.fatTimeSecs,
      displayFatTime: row.displayFatTime,
      platform: row.platform,
      trackType: row.trackType,
      placeFinish: row.placeFinish,
      lapSplitDistanceMeters:
        row.eventDistanceMeters <= 400
          ? 200
          : row.eventDistanceMeters >= 3000
            ? 1000
            : 400,
      lapSplitsSecs: [],
      includeWarmupCooldown: false,
      sourceUrl: row.externalProfileUrl || row.sourceUrl,
      startDateLocalIso: `${row.date}T09:00:00`,
    };

    const activity = synthesizeOfficialRaceActivity(candidate);

    matched.push({
      row,
      action: target ? 'MATCHED' : 'CREATE_NEW',
      ...(target
        ? {
            membershipId: target.membershipId,
            matchedAthleteName: target.invitedName,
          }
        : {}),
      candidate,
      activity,
    });
  });

  return {
    matched,
    matchedFieldItems,
    matchedExistingCount,
    newWalkOnCount,
  };
}

export function isHyTekHy3Text(rawText: string): boolean {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length >= 20);
  if (lines.length === 0) return false;
  const hy3RecordLines = lines.filter((l) => /^(?:A1|B1|B2|C1|D1|E1|E2|F1|F2|F3)/.test(l));
  const hasHeaderOrRoster = lines.some((l) => /^(?:A1|B1|C1|D1)/.test(l));
  return hasHeaderOrRoster && hy3RecordLines.length >= 2;
}

function normalizeHy3EventCodeToMeetReady(rawEv: string): {
  eventCode: string;
  isField: boolean;
  fieldCode?: FieldEventCode;
  isRelay: boolean;
  distanceMeters: number;
} {
  const norm = String(rawEv || '')
    .trim()
    .toUpperCase()
    .replace(/×/g, 'X')
    .replace(/\s+/g, '');
  const fieldMap: Record<string, FieldEventCode> = {
    LJ: 'LJ',
    LONGJUMP: 'LJ',
    TJ: 'TJ',
    TRIPLEJUMP: 'TJ',
    HJ: 'HJ',
    HIGHJUMP: 'HJ',
    PV: 'PV',
    POLEVAULT: 'PV',
    SP: 'SP',
    SHOTPUT: 'SP',
    DT: 'DISCUS',
    DISCUS: 'DISCUS',
    JT: 'JAVELIN',
    JAVELIN: 'JAVELIN',
    HT: 'HAMMER',
    HAMMER: 'HAMMER',
  };
  if (fieldMap[norm]) {
    return { eventCode: fieldMap[norm], isField: true, fieldCode: fieldMap[norm], isRelay: false, distanceMeters: 0 };
  }
  const relayMap: Record<string, { code: string; dist: number }> = {
    '4X1': { code: '4x100m', dist: 400 },
    '4X100': { code: '4x100m', dist: 400 },
    '4X100M': { code: '4x100m', dist: 400 },
    '4X2': { code: '4x200m', dist: 800 },
    '4X200': { code: '4x200m', dist: 800 },
    '4X200M': { code: '4x200m', dist: 800 },
    '4X4': { code: '4x400m', dist: 1600 },
    '4X400': { code: '4x400m', dist: 1600 },
    '4X400M': { code: '4x400m', dist: 1600 },
    '4X8': { code: '4x800m', dist: 3200 },
    '4X800': { code: '4x800m', dist: 3200 },
    '4X800M': { code: '4x800m', dist: 3200 },
    DMR: { code: 'DMR', dist: 4000 },
    SMR: { code: 'SMR', dist: 1600 },
  };
  if (relayMap[norm]) {
    return {
      eventCode: relayMap[norm].code,
      isField: false,
      isRelay: true,
      distanceMeters: relayMap[norm].dist,
    };
  }
  const trackMap: Record<string, { code: string; dist: number }> = {
    '60': { code: '60m', dist: 60 },
    '60M': { code: '60m', dist: 60 },
    '100': { code: '100m', dist: 100 },
    '100M': { code: '100m', dist: 100 },
    '200': { code: '200m', dist: 200 },
    '200M': { code: '200m', dist: 200 },
    '400': { code: '400m', dist: 400 },
    '400M': { code: '400m', dist: 400 },
    '800': { code: '800m', dist: 800 },
    '800M': { code: '800m', dist: 800 },
    '1500': { code: '1500m', dist: 1500 },
    '1500M': { code: '1500m', dist: 1500 },
    '1600': { code: '1600m', dist: 1600 },
    '1600M': { code: '1600m', dist: 1600 },
    '1609': { code: 'Mile', dist: 1609 },
    MILE: { code: 'Mile', dist: 1609 },
    '3000': { code: '3000m', dist: 3000 },
    '3000M': { code: '3000m', dist: 3000 },
    '3200': { code: '3200m', dist: 3200 },
    '3200M': { code: '3200m', dist: 3200 },
    '5000': { code: '5000m', dist: 5000 },
    '5000M': { code: '5000m', dist: 5000 },
    '60H': { code: '60mH', dist: 60 },
    '60MH': { code: '60mH', dist: 60 },
    '100H': { code: '100mH', dist: 100 },
    '100MH': { code: '100mH', dist: 100 },
    '110H': { code: '110mH', dist: 110 },
    '110MH': { code: '110mH', dist: 110 },
    '300H': { code: '300mH', dist: 300 },
    '300MH': { code: '300mH', dist: 300 },
    '400H': { code: '400mH', dist: 400 },
    '400MH': { code: '400mH', dist: 400 },
  };
  if (trackMap[norm]) {
    return {
      eventCode: trackMap[norm].code,
      isField: false,
      isRelay: false,
      distanceMeters: trackMap[norm].dist,
    };
  }
  const numM = norm.match(/^(\d{2,5})/);
  const dist = numM ? Number(numM[1]) : 400;
  return {
    eventCode: rawEv.trim() || `${dist}m`,
    isField: false,
    isRelay: false,
    distanceMeters: dist,
  };
}

function parseHy3DateMmDdYyyyToIso(raw: string): string | undefined {
  const m = raw.match(/(\d{2})(\d{2})(\d{4})/);
  if (!m) return undefined;
  const mm = Number(m[1]);
  const dd = Number(m[2]);
  const yyyy = Number(m[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yyyy < 1990 || yyyy > 2099) return undefined;
  return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/**
 * Converts a Hy-Tek `.hy3` field mark (`E1`/`E2`) into meters, handling:
 * - Imperial feet-inches formats (`21-04.50`, `18-06.00`, `21' 4.5"`)
 * - Imperial decimal feet when `unitChar === 'E'` or `'F'` (e.g. `18.50` ft -> `5.639m`)
 * - Metric meters when `unitChar === 'M'` (or metric decimal default)
 */
export function parseHy3FieldMarkToMeters(rawMark: string, unitChar = ''): number | null {
  const raw = String(rawMark || '').trim();
  if (!raw || /^(?:NT|NM|NH|FOUL|ND|SCR|DNS|DNF|DQ)$/i.test(raw)) {
    return null;
  }

  // Feet-inches dash format common in Hy-Tek exports: FF-II.HH or FF-II
  const dashFtIn = raw.match(/^(\d{1,3})\s*-\s*(\d{1,2}(?:\.\d+)?)$/);
  if (dashFtIn) {
    const feet = Number(dashFtIn[1]);
    const inches = Number(dashFtIn[2]);
    if (Number.isFinite(feet) && Number.isFinite(inches) && inches >= 0 && inches < 12) {
      const meters = Number(((feet * 12 + inches) * 0.0254).toFixed(3));
      return meters >= 0.3 && meters <= 110 ? meters : null;
    }
    return null;
  }

  // Explicit imperial quote / unit strings (e.g. 21' 4.5", 18.5ft)
  if (/['"]|ft/i.test(raw)) {
    return parseFieldMarkToMeters(raw);
  }

  const unit = String(unitChar || '').trim().toUpperCase();
  const numericVal = Number(raw);
  if (Number.isFinite(numericVal) && numericVal > 0) {
    if (unit === 'E' || unit === 'F') {
      const meters = Number((numericVal * 0.3048).toFixed(3));
      return meters >= 0.3 && meters <= 110 ? meters : null;
    }
    const meters = Number(numericVal.toFixed(3));
    return meters >= 0.3 && meters <= 110 ? meters : null;
  }

  return parseFieldMarkToMeters(raw);
}

/**
 * Parses standard Hy-Tek Meet Manager / Team Manager `.hy3` fixed-width files
 * reading B1 (meet), C1 (team), D1 (athletes), E1 (individual entries), E2 (individual results),
 * F1 (relay teams), and F3 (relay legs).
 */
export function parseHyTekHy3File(
  rawText: string,
  options: {
    orgType?: TeamOrgType;
    defaultDateIso?: string;
    defaultMeetName?: string;
    filterTeamCode?: string;
  } = {}
): ParsedHyTekHy3Result {
  const orgType = options.orgType || 'HIGH_SCHOOL';
  const normalizedFilterTeamCode = options.filterTeamCode?.trim().toUpperCase() || '';
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length >= 4);

  let meetTitle = options.defaultMeetName;
  let meetDate = options.defaultDateIso || getLocalDateIso();
  const teamsByCode = new Map<string, string>();
  let activeTeamCode: string | undefined;
  let activeTeamName: string | undefined;
  let firstTeamCode: string | undefined;
  let firstTeamName: string | undefined;

  type ParsedHy3AthleteInternal = {
    numId: string;
    name: string;
    lastName: string;
    teamCode?: string;
    teamName?: string;
    genderDivision?: 'M' | 'F';
    division: string;
    graduationYear?: number;
    seedMark?: string;
    eventGroup?: CoachEventGroup;
  };

  const athletesByScopedId = new Map<string, ParsedHy3AthleteInternal>();
  const athletesById = new Map<string, ParsedHy3AthleteInternal>();

  const entries: ParsedHyTekHy3Entry[] = [];
  const taggedResults: Array<{ teamCode?: string; row: ParsedExternalMeetResultRow }> = [];
  let lastIndividualEvent: {
    athleteId: string;
    athleteName: string;
    teamCode?: string;
    teamName?: string;
    genderDivision?: 'M' | 'F';
    division?: string;
    eventCode: string;
    isField: boolean;
    fieldCode?: FieldEventCode;
    distanceMeters: number;
  } | null = null;
  let lastRelayTeam: {
    eventCode: string;
    teamCode?: string;
    teamName?: string;
    genderDivision?: 'M' | 'F';
    division: string;
    relayTeamCode: string;
    seedMark: string;
  } | null = null;

  for (const rawLine of lines) {
    const recType = rawLine.slice(0, 2).toUpperCase();
    // Strip trailing 2-char checksum when line is standard 130 chars
    const body = rawLine.length >= 130 ? rawLine.slice(0, 128) : rawLine;

    if (recType === 'B1') {
      const titleSlice = body.slice(2, 47).trim();
      if (titleSlice) meetTitle = titleSlice;
      const dateSlice = body.slice(92, 100).trim();
      const parsedDate = parseHy3DateMmDdYyyyToIso(dateSlice) || parseHy3DateMmDdYyyyToIso(body);
      if (parsedDate) meetDate = parsedDate;
      continue;
    }

    if (recType === 'C1') {
      const parsedCode = body.slice(2, 7).trim().toUpperCase();
      const parsedName = body.slice(7, 37).trim();
      if (parsedCode) {
        const resolvedName = parsedName || teamsByCode.get(parsedCode) || parsedCode;
        teamsByCode.set(parsedCode, resolvedName);
        activeTeamCode = parsedCode;
        activeTeamName = resolvedName;
        if (!firstTeamCode) {
          firstTeamCode = parsedCode;
          firstTeamName = resolvedName;
        }
      } else if (parsedName) {
        activeTeamName = parsedName;
        if (!firstTeamName) firstTeamName = parsedName;
      }
      continue;
    }

    if (recType === 'D1') {
      const gRaw = body.slice(2, 3).toUpperCase();
      const genderDivision: 'M' | 'F' | undefined =
        gRaw === 'M' ? 'M' : gRaw === 'F' ? 'F' : undefined;
      const numId = body.slice(3, 8).trim();
      const last = body.slice(8, 28).trim();
      const first = body.slice(28, 48).trim();
      const fullName = formatAthleteDisplayName(`${first} ${last}`.trim() || last);
      const gradRaw = body.slice(66, 70).trim();
      const gradNum = /^\d{4}$/.test(gradRaw) ? Number(gradRaw) : undefined;
      const divRaw = body.slice(70, 82).trim();
      const explicitTeamCode = body.slice(82, 87).trim().toUpperCase();
      const athTeamCode =
        (explicitTeamCode && (teamsByCode.has(explicitTeamCode) || !activeTeamCode)
          ? explicitTeamCode
          : activeTeamCode) || undefined;
      const athTeamName =
        (athTeamCode ? teamsByCode.get(athTeamCode) : undefined) || activeTeamName;
      if (athTeamCode && !teamsByCode.has(athTeamCode)) {
        teamsByCode.set(athTeamCode, athTeamName || athTeamCode);
      }
      const division =
        divRaw || (genderDivision === 'F' ? 'Girls Varsity' : genderDivision === 'M' ? 'Boys Varsity' : 'Varsity');

      if (fullName) {
        const idKey = numId || fullName.toLowerCase();
        const scopedKey = `${athTeamCode || ''}|${idKey}`;
        const record: ParsedHy3AthleteInternal = {
          numId: idKey,
          name: fullName,
          lastName: last,
          ...(athTeamCode ? { teamCode: athTeamCode } : {}),
          ...(athTeamName ? { teamName: athTeamName } : {}),
          ...(genderDivision ? { genderDivision } : {}),
          division,
          ...(gradNum ? { graduationYear: gradNum } : {}),
        };
        athletesByScopedId.set(scopedKey, record);
        athletesById.set(idKey, record);
      }
      continue;
    }

    if (recType === 'E1') {
      const gRaw = body.slice(2, 3).toUpperCase();
      const genderDivision: 'M' | 'F' | undefined =
        gRaw === 'M' ? 'M' : gRaw === 'F' ? 'F' : undefined;
      const numId = body.slice(3, 8).trim();
      const lastShort = body.slice(8, 13).trim();
      const evRaw = body.slice(16, 26).trim();
      const divRaw = body.slice(26, 38).trim();
      const seedRaw = body.slice(38, 46).trim();
      const unitChar = body.slice(46, 47).toUpperCase();

      const evInfo = normalizeHy3EventCodeToMeetReady(evRaw);
      const ath =
        (activeTeamCode ? athletesByScopedId.get(`${activeTeamCode}|${numId}`) : undefined) ||
        athletesById.get(numId);
      const athleteName = ath?.name || lastShort || `Athlete #${numId}`;
      const resolvedGender = ath?.genderDivision || genderDivision;
      const entryTeamCode = ath?.teamCode || activeTeamCode;
      const entryTeamName =
        ath?.teamName ||
        (entryTeamCode ? teamsByCode.get(entryTeamCode) : undefined) ||
        activeTeamName;

      let formattedSeed = evInfo.isField ? 'NM' : 'NT';
      const isFieldMark =
        evInfo.isField ||
        unitChar === 'M' ||
        (unitChar === 'E' && (evInfo.isField || /^\d{1,3}\s*-\s*\d/.test(seedRaw)));
      if (isFieldMark) {
        const meters = parseHy3FieldMarkToMeters(seedRaw, unitChar);
        if (meters !== null) {
          formattedSeed = formatFieldMarkDual(meters);
        } else if (seedRaw && !/^(?:NT|NM)$/i.test(seedRaw)) {
          formattedSeed = seedRaw;
        }
      } else {
        const numericVal = Number(seedRaw);
        if (Number.isFinite(numericVal) && numericVal > 0) {
          formattedSeed = formatFatTime(numericVal);
        } else if (seedRaw && !/^(?:NT|NM)$/i.test(seedRaw)) {
          formattedSeed = seedRaw;
        }
      }

      if (ath) {
        if (!ath.seedMark && formattedSeed !== 'NT' && formattedSeed !== 'NM') {
          ath.seedMark = `${evInfo.eventCode} ${formattedSeed}`;
        }
        if (!ath.eventGroup) {
          ath.eventGroup = evInfo.isField && evInfo.fieldCode
            ? getFieldEventSpec(evInfo.fieldCode).eventGroup
            : inferEventGroupFromSeedMark(`${evInfo.eventCode} ${formattedSeed}`);
        }
      }

      entries.push({
        athleteId: numId || athleteName,
        athleteName,
        ...(entryTeamCode ? { teamCode: entryTeamCode } : {}),
        ...(entryTeamName ? { teamName: entryTeamName } : {}),
        ...(resolvedGender ? { genderDivision: resolvedGender } : {}),
        division: divRaw || ath?.division || 'Varsity',
        ...(ath?.graduationYear ? { graduationYear: ath.graduationYear } : {}),
        eventCode: evInfo.eventCode,
        seedMark: formattedSeed,
      });

      lastIndividualEvent = {
        athleteId: numId || athleteName,
        athleteName,
        teamCode: entryTeamCode,
        teamName: entryTeamName,
        genderDivision: resolvedGender,
        division: divRaw || ath?.division,
        eventCode: evInfo.eventCode,
        isField: evInfo.isField,
        fieldCode: evInfo.fieldCode,
        distanceMeters: evInfo.distanceMeters,
      };
      continue;
    }

    if (recType === 'E2') {
      // Meet Manager Result record — supports both Hy-Tek TF standard E2 and legacy MeetReady E2 format
      const evRaw = body.slice(2, 12).trim();
      const markRaw = body.slice(12, 20).trim();
      const unitChar = body.slice(20, 21).toUpperCase();
      const nameSlice = body.slice(22, 52).trim();
      const evInfo = evRaw ? normalizeHy3EventCodeToMeetReady(evRaw) : lastIndividualEvent;
      const numericMark = Number(markRaw);
      const altTimeMatch = body.match(/\b(\d{1,4}\.\d{2})\s*([SMFCE])?\b/);
      const parsedNum =
        Number.isFinite(numericMark) && numericMark > 0
          ? numericMark
          : altTimeMatch
            ? Number(altTimeMatch[1])
            : NaN;

      const isFieldResult = Boolean(
        evInfo &&
          (evInfo.isField ||
            unitChar === 'M' ||
            (unitChar === 'E' && (evInfo.isField || /^\d{1,3}\s*-\s*\d/.test(markRaw))))
      );
      const fieldMeters = isFieldResult
        ? parseHy3FieldMarkToMeters(
            markRaw || (altTimeMatch ? altTimeMatch[1] : ''),
            unitChar || altTimeMatch?.[2] || ''
          )
        : null;

      if (evInfo && ((isFieldResult && fieldMeters !== null) || (!isFieldResult && Number.isFinite(parsedNum) && parsedNum > 0))) {
        const athleteName = nameSlice || lastIndividualEvent?.athleteName || '';
        const resTeamCode = lastIndividualEvent?.teamCode || activeTeamCode;
        const resTeamName =
          lastIndividualEvent?.teamName ||
          (resTeamCode ? teamsByCode.get(resTeamCode) : undefined) ||
          activeTeamName;
        if (athleteName) {
          if (isFieldResult && fieldMeters !== null) {
            const fc: FieldEventCode = evInfo.fieldCode || 'LJ';
            const spec = getFieldEventSpec(fc);
            taggedResults.push({
              teamCode: resTeamCode,
              row: {
                athleteName: formatAthleteDisplayName(athleteName),
                ...(resTeamName ? { teamName: resTeamName } : {}),
                ...(lastIndividualEvent?.genderDivision ? { genderDivision: lastIndividualEvent.genderDivision } : {}),
                date: meetDate,
                meetName: meetTitle || 'Hy-Tek Meet Results',
                eventLabel: spec.label,
                eventDistanceMeters: 0,
                fatTimeSecs: 0,
                displayFatTime: formatFieldMarkDual(fieldMeters),
                trackType: 'OUTDOOR_400M',
                platform: 'Official FAT',
                externalSource: 'ATHLETIC_NET',
                isFieldEvent: true,
                fieldEventCode: fc,
                fieldMarkMeters: fieldMeters,
                displayFieldMark: formatFieldMarkDual(fieldMeters),
              },
            });
          } else {
            taggedResults.push({
              teamCode: resTeamCode,
              row: {
                athleteName: formatAthleteDisplayName(athleteName),
                ...(resTeamName ? { teamName: resTeamName } : {}),
                ...(lastIndividualEvent?.genderDivision ? { genderDivision: lastIndividualEvent.genderDivision } : {}),
                date: meetDate,
                meetName: meetTitle || 'Hy-Tek Meet Results',
                eventLabel: evInfo.eventCode,
                eventDistanceMeters: evInfo.distanceMeters || 400,
                fatTimeSecs: parsedNum,
                displayFatTime: formatFatTime(parsedNum),
                trackType: 'OUTDOOR_400M',
                platform: 'Official FAT',
                externalSource: 'ATHLETIC_NET',
              },
            });
          }
        }
      }
      continue;
    }

    if (recType === 'F1') {
      const f1TeamCode = body.slice(2, 7).trim().toUpperCase();
      const relayTeamOwnerCode =
        (f1TeamCode && (teamsByCode.has(f1TeamCode) || !activeTeamCode)
          ? f1TeamCode
          : activeTeamCode) || undefined;
      const relayTeamOwnerName =
        (relayTeamOwnerCode ? teamsByCode.get(relayTeamOwnerCode) : undefined) || activeTeamName;
      const relayTeamCode = body.slice(7, 8).trim().toUpperCase() || 'A';
      const gRaw = body.slice(10, 11).toUpperCase();
      const genderDivision: 'M' | 'F' | undefined =
        gRaw === 'M' ? 'M' : gRaw === 'F' ? 'F' : undefined;
      const evRaw = body.slice(12, 22).trim();
      const divRaw = body.slice(22, 34).trim() || 'Varsity';
      const seedRaw = body.slice(34, 42).trim();
      const evInfo = normalizeHy3EventCodeToMeetReady(evRaw);
      const secs = Number(seedRaw);
      const seedMark = Number.isFinite(secs) && secs > 0 ? formatFatTime(secs) : seedRaw || 'NT';
      lastRelayTeam = {
        eventCode: evInfo.eventCode,
        ...(relayTeamOwnerCode ? { teamCode: relayTeamOwnerCode } : {}),
        ...(relayTeamOwnerName ? { teamName: relayTeamOwnerName } : {}),
        ...(genderDivision ? { genderDivision } : {}),
        division: divRaw,
        relayTeamCode,
        seedMark,
      };
      continue;
    }

    if ((recType === 'F3' || recType === 'F2') && lastRelayTeam) {
      // Parse up to 4 legs packed in 22-char slots starting at offset 12
      const legsSlice = body.slice(12);
      for (let legIdx = 0; legIdx < 4; legIdx += 1) {
        const slot = legsSlice.slice(legIdx * 22, (legIdx + 1) * 22);
        if (!slot.trim()) continue;
        // Format: [M/F][5-digit ID][legOrder 1-4][lastName 15] OR legacy [5-digit ID][legOrder][lastName 16]
        const matchNew = slot.match(/^([MFX])(\d{5})([1-4])(.*)$/);
        const matchLegacy = slot.match(/^(\d{5})([1-4])(.*)$/);
        const numId = matchNew ? matchNew[2] : matchLegacy ? matchLegacy[1] : '';
        const legOrder = (matchNew ? Number(matchNew[3]) : matchLegacy ? Number(matchLegacy[2]) : legIdx + 1) as
          | 1
          | 2
          | 3
          | 4;
        const lastFallback = (matchNew ? matchNew[4] : matchLegacy ? matchLegacy[3] : slot).trim();
        const ath = numId
          ? (lastRelayTeam.teamCode
              ? athletesByScopedId.get(`${lastRelayTeam.teamCode}|${numId}`)
              : undefined) || athletesById.get(numId)
          : undefined;
        const athleteName = ath?.name || lastFallback;
        if (!athleteName) continue;
        const legTeamCode = ath?.teamCode || lastRelayTeam.teamCode;
        const legTeamName =
          ath?.teamName ||
          lastRelayTeam.teamName ||
          (legTeamCode ? teamsByCode.get(legTeamCode) : undefined);
        entries.push({
          athleteId: numId || athleteName,
          athleteName,
          ...(legTeamCode ? { teamCode: legTeamCode } : {}),
          ...(legTeamName ? { teamName: legTeamName } : {}),
          ...(ath?.genderDivision || lastRelayTeam.genderDivision
            ? { genderDivision: ath?.genderDivision || lastRelayTeam.genderDivision }
            : {}),
          division: lastRelayTeam.division,
          ...(ath?.graduationYear ? { graduationYear: ath.graduationYear } : {}),
          eventCode: lastRelayTeam.eventCode,
          seedMark: lastRelayTeam.seedMark,
          isRelay: true,
          relayTeamCode: lastRelayTeam.relayTeamCode,
          relayLegOrder: legOrder,
        });
      }
    }
  }

  const detectedTeams: ParsedHyTekHy3Team[] = Array.from(teamsByCode.entries()).map(
    ([code, name]) => ({
      teamCode: code,
      teamName: name,
    })
  );

  const allAthletes: ParsedExternalRosterAthlete[] = Array.from(athletesByScopedId.values()).map(
    (a) => ({
      name: a.name,
      squadGroup: a.division,
      ...(a.teamCode ? { teamCode: a.teamCode } : {}),
      ...(a.teamName ? { teamName: a.teamName } : {}),
      ...(a.eventGroup ? { eventGroup: a.eventGroup } : {}),
      ...(a.graduationYear ? { graduationYear: a.graduationYear } : {}),
      ...(a.genderDivision ? { genderDivision: a.genderDivision } : {}),
      ...(a.seedMark ? { seedMarkOrFtp: a.seedMark } : {}),
      externalSource: 'ATHLETIC_NET',
      externalAthleteId: a.numId,
      isMinorU18: orgType === 'HIGH_SCHOOL',
    })
  );

  const athletes = normalizedFilterTeamCode
    ? allAthletes.filter((a) => (a.teamCode || '').toUpperCase() === normalizedFilterTeamCode)
    : allAthletes;

  const filteredEntries = normalizedFilterTeamCode
    ? entries.filter((e) => (e.teamCode || '').toUpperCase() === normalizedFilterTeamCode)
    : entries;

  const filteredTeamName = normalizedFilterTeamCode
    ? teamsByCode.get(normalizedFilterTeamCode)
    : undefined;

  const results = normalizedFilterTeamCode
    ? taggedResults
        .filter(
          (r) =>
            (r.teamCode || '').toUpperCase() === normalizedFilterTeamCode ||
            (filteredTeamName && r.row.teamName === filteredTeamName)
        )
        .map((r) => r.row)
    : taggedResults.map((r) => r.row);

  const resolvedTeamCode = normalizedFilterTeamCode || firstTeamCode;
  const resolvedTeamName = normalizedFilterTeamCode
    ? filteredTeamName
    : firstTeamName || activeTeamName;

  return {
    ...(meetTitle ? { meetTitle } : {}),
    ...(meetDate ? { meetDate } : {}),
    ...(resolvedTeamCode ? { teamCode: resolvedTeamCode } : {}),
    ...(resolvedTeamName ? { teamName: resolvedTeamName } : {}),
    ...(detectedTeams.length > 0 ? { teams: detectedTeams } : {}),
    athletes,
    entries: filteredEntries,
    results,
  };
}

/**
 * Classifies pasted text / uploaded file contents automatically into Roster, Schedule,
 * .ics Calendar, Hy-Tek .hy3, or Multi-Athlete Meet Results.
 */
export function detectExternalPasteKind(rawText: string): ExternalPasteKind {
  const s = String(rawText || '').trim();
  if (!s) return 'ROSTER';
  if (s.includes('BEGIN:VCALENDAR') || s.includes('BEGIN:VEVENT')) {
    return 'ICS_CALENDAR';
  }
  if (isHyTekHy3Text(s)) {
    return 'HY3_FILE';
  }
  const env = tryParseBookmarkletEnvelope(s);
  if (env) {
    if (env.results && env.results.length > 0) return 'MEET_RESULTS';
    if (env.meets && env.meets.length > 0 && (!env.athletes || env.athletes.length === 0)) {
      return 'SCHEDULE';
    }
    if (
      env.rawTextFallback &&
      (/\/result|\/meet\b|invitational|finals|prelims/i.test(`${env.pageUrl || ''} ${env.pageTitle || ''}`) ||
        (!env.athletes || env.athletes.length === 0))
    ) {
      const fallbackKind = detectExternalPasteKind(env.rawTextFallback);
      if (fallbackKind === 'MEET_RESULTS') return 'MEET_RESULTS';
    }
    return 'ROSTER';
  }

  const lines = s.split(/\r?\n/).filter(Boolean);
  const meetHeaderLike = lines.some((l) => /^meet\s*:|place\s*[|\t;,]/i.test(l));
  const multiTimeRows = lines.filter((l) => Boolean(extractSeedTimeToken(l))).length;
  const hasFieldHeader = lines.some((l) => Boolean(detectFieldEventContext(l)));
  const fieldMarkRows = lines.filter((l) =>
    Boolean(extractFieldMarkCandidate(l, hasFieldHeader || Boolean(detectFieldEventContext(l))))
  ).length;
  const resultRowsCount = multiTimeRows + fieldMarkRows;
  const dateRows = lines.filter((l) => Boolean(parseFlexibleDateToIso(l))).length;

  if (dateRows >= 2 && resultRowsCount === 0) {
    return 'SCHEDULE';
  }
  if (
    meetHeaderLike ||
    (resultRowsCount >= 2 &&
      (hasFieldHeader ||
        /invitational|finals|prelims|chs|ccs|bval|dual|meet\s*results|5k|1600m|3200m|100m|200m|400m|800m|60m|110mh|300mh|400mh|crystal\s*springs|long\s*jump|triple\s*jump|high\s*jump|pole\s*vault|shot\s*put|discus|javelin|hammer/i.test(
          s
        )))
  ) {
    return 'MEET_RESULTS';
  }
  return 'ROSTER';
}

/**
 * Builds the 1-Click "Send to MeetReady" Bookmarklet URL coaches & parents drag to their
 * bookmarks bar to capture Athletic.net or TFRRS DOM tables right inside their live browser tab.
 */
export function buildThreshExternalSyncBookmarklet(appOrigin: string): string {
  const safeOrigin = String(appOrigin || 'https://meetready.app').replace(/\/+$/, '');
  const code = `(function(){try{var u=location.href,h=location.hostname.toLowerCase(),p=h.indexOf('tfrrs')!==-1?'TFRRS':'ATHLETIC_NET',ath=[],liveLinks=[],seen={},rows=document.querySelectorAll('table tr,.athlete-row,[data-athlete-id]');for(var i=0;i<rows.length;i++){var r=rows[i],a=r.querySelector('a[href*="AID="],a[href*="/athletes/"],a[href*="/athlete/"]');var id='';if(a){var m=a.href.match(/(?:AID=|athletes?\\/)(\\d{4,10})/i);if(m)id=m[1];}var txt=(r.innerText||'').replace(/\\s+/g,' ').trim();if(txt.length>4&&txt.length<260&&!seen[txt]){seen[txt]=1;ath.push({name:a?(a.textContent||'').trim():txt.split(/\\t|\\s{2,}/)[0],externalAthleteId:id||undefined,externalProfileUrl:a?a.href:undefined,seedMark:(txt.match(/\\b(?:\\d{1,2}:\\d{2}(?:\\.\\d{1,2})?|\\d{1,3}-\\d{1,2}(?:\\.\\d{1,2})?|\\d{1,3}\\.\\d{1,3}m|\\d{1,2}\\.\\d{2})[a-zA-Z]*\\b|\\d{1,3}'\\s*\\d{1,2}(?:\\.\\d{1,2})?"?|\\b(?:FOUL|NH|NM)\\b/)||[])[0]});}}var anchors=document.querySelectorAll('a[href*="live.athletic.net"],a[href*="anet.live"],a[href*="milesplit.live"],a[href*="finishedresults.com"],a[href*="flashresults.com"],a[href*="pttiming.com"]');for(var j=0;j<anchors.length&&liveLinks.length<25;j++){var la=anchors[j];if(la.href&&liveLinks.indexOf(la.href)===-1)liveLinks.push(la.href);}var payload={schema:'THRESH_SYNC_V1',sourcePlatform:p,pageUrl:u,pageTitle:document.title,capturedAt:new Date().toISOString(),athletes:ath.slice(0,200),liveTimingLinks:liveLinks,rawTextFallback:document.body.innerText.slice(0,30000)};var clip='THRESH_SYNC_V1:'+JSON.stringify(payload);if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(clip).catch(function(){});}var w=window.open('${safeOrigin}/#coach-sync','thresh_coach_sync');var n=0,t=setInterval(function(){n++;if(!w||n>20){clearInterval(t);return;}try{w.postMessage({type:'THRESH_EXTERNAL_SYNC_V1',payload:payload},'${safeOrigin}');}catch(e){}},350);}catch(e){alert('MeetReady Sync could not read this page: '+e);}})();`;
  return `javascript:${encodeURIComponent(code)}`;
}

// ============================================================================
// Built-In Willow Glen HS (1073/xc) & Collegiate TFRRS Sample Payloads
// ============================================================================

export const WILLOW_GLEN_XC_PRESET = {
  teamName: 'Willow Glen High School XC',
  shortName: 'WGHS XC',
  mascotOrMotto: 'Rams · Run as One',
  orgType: 'HIGH_SCHOOL' as TeamOrgType,
  primaryHex: '#991B1B',
  secondaryHex: '#D97706',
  athleticNetUrl: 'https://www.athletic.net/team/1073/xc',
  athleticNetSchoolId: '1073',
  teamFilterKeyword: 'Willow Glen',
  sampleRosterText: `Boys Varsity
Lucas Alvarez, 12, Boys Varsity, 15:18.40
Mateo Navarro, 11, Boys Varsity, 15:54.10
Ethan Wu, 11, Boys Varsity, 16:22.80
Girls Varsity
Sofia Chen, 12, Girls Varsity, 18:14.20
Maya Patel, 10, Girls Varsity, 18:49.50
Junior Varsity
Noah Ramirez, 10, Junior Varsity, 17:45.00`,
  sampleScheduleIcs: `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Athletic.net//Willow Glen HS 1073//EN
BEGIN:VEVENT
DTSTART:20260919T090000
SUMMARY:Lowell Invitational (2.93 mi)
LOCATION:Golden Gate Park, San Francisco CA
DESCRIPTION:Willow Glen Rams Early-Season XC Invitational
END:VEVENT
BEGIN:VEVENT
DTSTART:20261017T083000
SUMMARY:Serra Crystal Springs Invitational (2.95 mi)
LOCATION:Crystal Springs Course, Belmont CA
DESCRIPTION:CCS Benchmark 2.95 mi Varsity & JV
END:VEVENT
BEGIN:VEVENT
DTSTART:20261103T133000
SUMMARY:BVAL League Championships (2.95 mi)
LOCATION:Crystal Springs Course, Belmont CA
DESCRIPTION:Blossom Valley Athletic League Championship
END:VEVENT
BEGIN:VEVENT
DTSTART:20261114T100000
SUMMARY:CIF Central Coast Section (CCS) Finals (2.95 mi)
LOCATION:Crystal Springs Course, Belmont CA
DESCRIPTION:CIF State Qualifier
END:VEVENT
BEGIN:VEVENT
DTSTART:20261128T093000
SUMMARY:CIF State Cross Country Championships (5K)
LOCATION:Woodward Park, Fresno CA
DESCRIPTION:California State Finals · 5,000m
END:VEVENT
END:VCALENDAR`,
  sampleMeetResultsText: `Meet: Serra Crystal Springs Invitational | Date: 2026-10-17 | Course: Crystal Springs 2.95 mi
1 | Lucas Alvarez | 12 | Willow Glen | 15:18.40
8 | Mateo Navarro | 11 | Willow Glen | 15:54.10
14 | Liam O'Connor | 11 | Rival High | 16:08.50
21 | Ethan Wu | 11 | Willow Glen | 16:22.80
3 | Sofia Chen | 12 | Willow Glen | 18:14.20
11 | Maya Patel | 10 | Willow Glen | 18:49.50`,
};

export const COLLEGIATE_TFRRS_PRESET = {
  teamName: 'Pacific University Track & XC',
  shortName: 'PACIFIC T&F',
  mascotOrMotto: 'Collegiate Distance & Track',
  orgType: 'COLLEGIATE' as TeamOrgType,
  primaryHex: '#1E3A8A',
  secondaryHex: '#CA8A04',
  tfrrsTeamUrl: 'https://xc.tfrrs.org/teams/xc/CA_college_m_Pacific.html',
  teamFilterKeyword: 'Pacific',
  sampleRosterText: `TFRRS ID,First Name,Last Name,Gender,Year,Squad,Seed
8491021,Jordan,Mercer,M,SR-4,Men Distance,14:12.40
8491044,Camille,Laurent,F,JR-3,Women Distance,16:28.15
8512903,Devon,Brooks,M,SO-2,Men Mid-Distance,1:51.64`,
};

/**
 * Applies external roster, meet schedule, and race result sync payloads directly onto a
 * TeamSummaryWithRole in local / Demo Sandbox mode, matching the backend behavior cleanly.
 */
export function applyExternalSyncLocallyToTeamSummary(
  team: TeamSummaryWithRole,
  batch: {
    externalSyncPatch?: Partial<TeamExternalSyncConfig>;
    athletes?: ParsedExternalRosterAthlete[];
    meets?: ParsedExternalMeetEvent[];
    results?: ParsedExternalMeetResultRow[];
  }
): {
  updatedTeam: TeamSummaryWithRole;
  addedAthletes: number;
  updatedAthletes: number;
  addedMeets: number;
  recordedResults: number;
} {
  const nowIso = new Date().toISOString();
  const memberships: TeamMembershipRecord[] = team.memberships.map((m) => ({
    ...m,
    coachRecordedActivities: Array.isArray(m.coachRecordedActivities)
      ? [...m.coachRecordedActivities]
      : [],
  }));
  const orgDefaults = getOrgTypeSafeguardingDefaults(team.brand.orgType);
  let addedAthletes = 0;
  let updatedAthletes = 0;
  let addedMeets = 0;
  let recordedResults = 0;

  const upsertAthlete = (cand: {
    name: string;
    squadGroup?: string;
    eventGroup?: CoachEventGroup;
    graduationYear?: number;
    genderDivision?: 'M' | 'F' | 'NONBINARY';
    seedMarkOrFtp?: string;
    externalSource: ExternalTeamPlatform;
    externalAthleteId?: string;
    externalProfileUrl?: string;
    isMinorU18?: boolean;
  }): { mem: TeamMembershipRecord; created: boolean } => {
    const key = normalizeAthleteMatchKey(cand.name);
    const existing = memberships.find((m) => {
      if (m.status === 'REVOKED' || m.role === 'PARENT_FOLLOWER') return false;
      if (cand.externalAthleteId && m.externalAthleteId === cand.externalAthleteId) return true;
      return Boolean(key) && normalizeAthleteMatchKey(m.invitedName) === key;
    });
    const safeSport = Boolean(
      team.brand.defaultSafeSportShield || cand.isMinorU18 || team.brand.orgType === 'HIGH_SCHOOL'
    );
    const isMinorImport = Boolean(cand.isMinorU18 || team.brand.orgType === 'HIGH_SCHOOL');
    const calibrated = cand.seedMarkOrFtp
      ? calibrateThresholdsFromSeedMark(cand.seedMarkOrFtp, team.brand.primarySport, 'mi')
      : undefined;

    if (existing) {
      existing.externalSource = existing.externalSource || cand.externalSource;
      if (cand.externalAthleteId) existing.externalAthleteId = cand.externalAthleteId;
      if (cand.externalProfileUrl) existing.externalProfileUrl = cand.externalProfileUrl;
      if (cand.graduationYear) existing.graduationYear = cand.graduationYear;
      if (cand.genderDivision) existing.genderDivision = cand.genderDivision;
      if (cand.seedMarkOrFtp && !existing.seedMarkOrFtp) existing.seedMarkOrFtp = cand.seedMarkOrFtp;
      if (!existing.eventGroup && (cand.eventGroup || cand.seedMarkOrFtp)) {
        const inferred = cand.eventGroup || inferEventGroupFromSeedMark(cand.seedMarkOrFtp);
        if (inferred) existing.eventGroup = inferred;
      }
      return { mem: existing, created: false };
    }

    const createdGroup = cand.eventGroup || inferEventGroupFromSeedMark(cand.seedMarkOrFtp);
    const createdMem: TeamMembershipRecord = {
      membershipId: `mem-ext-${Math.random().toString(36).slice(2, 9)}`,
      teamId: team.brand.teamId,
      role: 'ATHLETE',
      squadGroup: cand.squadGroup || orgDefaults.defaultSquads[0] || 'Varsity',
      ...(createdGroup ? { eventGroup: createdGroup } : {}),
      invitedName: cand.name,
      graduationYear: cand.graduationYear,
      isMinorU18: isMinorImport,
      parentConsentStatus: isMinorImport ? 'PENDING' : 'NOT_REQUIRED',
      seedMarkOrFtp: cand.seedMarkOrFtp,
      externalSource: cand.externalSource,
      externalAthleteId: cand.externalAthleteId,
      externalProfileUrl: cand.externalProfileUrl,
      genderDivision: cand.genderDivision,
      status: 'INVITED',
      invitedAt: nowIso,
      liveSnapshot: {
        updatedAt: nowIso,
        hasConnectedWatch: false,
        verdictLabel: `${cand.externalSource === 'TFRRS' ? 'TFRRS' : 'Athletic.net'} Synced`,
        readinessScore: 0,
        ctl: 0,
        atl: 0,
        tsb: 0,
        acuteLoad7d: 0,
        lowAerobicPct: 0,
        highAerobicPct: 0,
        neuromuscularPct: 0,
        caraHours7d: 0,
        thresholdPaceSecsPerKm: calibrated?.thresholdPaceSecsPerKm || 245,
        safeSportHideWeight: safeSport,
      },
      coachRecordedActivities: [],
    };
    memberships.push(createdMem);
    return { mem: createdMem, created: true };
  };

  for (const ath of batch.athletes || []) {
    const r = upsertAthlete(ath);
    if (r.created) addedAthletes += 1;
    else updatedAthletes += 1;
  }

  const existingMeets = new Set(
    (team.broadcastWorkouts || []).map(
      (bw) => `${bw.date}|${normalizeAthleteMatchKey(bw.name)}`
    )
  );
  const nextBroadcasts: TeamBroadcastWorkout[] = [...(team.broadcastWorkouts || [])];
  for (const m of batch.meets || []) {
    const key = `${m.date}|${normalizeAthleteMatchKey(m.name)}`;
    if (existingMeets.has(key)) continue;
    existingMeets.add(key);
    const estDist = m.distanceMeters || 5000;
    nextBroadcasts.unshift({
      broadcastId: `meet-local-${Math.random().toString(36).slice(2, 9)}`,
      teamId: team.brand.teamId,
      targetSquadGroup: 'ALL',
      date: m.date,
      name: m.name,
      sportCategory: 'Running',
      plannedDurationSecs: 5400,
      plannedLoad: computeOfficialRaceTrainingLoad(estDist, estDist >= 4000 ? 1100 : 300, true),
      workoutSyntax: `Warmup 20m Z1\nMain: ${m.name}\nCooldown 15m Z1`,
      description: m.description || `Synced ${m.externalSource} schedule`,
      ...(m.scheduledTime ? { scheduledTime: m.scheduledTime } : {}),
      locationName: m.locationName,
      locationCategory: m.locationCategory,
      planBlockId: `ext-sched-${m.externalSource.toLowerCase()}`,
      planBlockName: m.externalSource === 'TFRRS' ? 'TFRRS Meet Schedule' : 'Athletic.net Meet Schedule',
      isOfficialMeet: true,
      externalSource: m.externalSource,
      pushedByCoachName: team.brand.coachDisplayName,
      createdAt: nowIso,
    });
    addedMeets += 1;
  }

  const nextFieldMarkLogs: FieldEventLogRecord[] = Array.isArray(team.fieldMarkLogs)
    ? [...team.fieldMarkLogs]
    : [];

  for (const row of batch.results || []) {
    const isField = Boolean(row.isFieldEvent);
    const { mem, created } = upsertAthlete({
      name: row.athleteName,
      squadGroup: row.squadGroup,
      ...(isField
        ? { eventGroup: getFieldEventSpec(row.fieldEventCode || 'LJ').eventGroup }
        : { seedMarkOrFtp: row.displayFatTime }),
      graduationYear: row.graduationYear,
      genderDivision: row.genderDivision,
      externalSource: row.externalSource,
      externalAthleteId: row.externalAthleteId,
      externalProfileUrl: row.externalProfileUrl,
      isMinorU18: team.brand.orgType === 'HIGH_SCHOOL',
    });
    if (created) addedAthletes += 1;

    if (isField) {
      const candidateLog = buildExternalFieldEventLogRecord({
        row,
        teamId: team.brand.teamId,
        membershipId: mem.membershipId,
        athleteName: mem.invitedName,
        nowIso,
      });
      const dupField = nextFieldMarkLogs.some((existing) =>
        isDuplicateExternalFieldLog(existing, candidateLog)
      );
      if (dupField) continue;
      nextFieldMarkLogs.unshift(candidateLog);
      recordedResults += 1;
      continue;
    }

    const acts = mem.coachRecordedActivities || [];
    const dup = acts.some(
      (a) =>
        a.startDateLocal?.slice(0, 10) === row.date &&
        a.officialRaceData?.eventDistanceMeters === row.eventDistanceMeters &&
        Math.abs((a.officialRaceData?.fatTimeSecs || 0) - row.fatTimeSecs) < 0.05
    );
    if (dup) continue;
    const activity = synthesizeOfficialRaceActivity({
      id: `ext-res-${Math.random().toString(36).slice(2, 9)}`,
      date: row.date,
      meetName: row.meetName,
      eventLabel: row.eventLabel,
      eventDistanceMeters: row.eventDistanceMeters,
      fatTimeSecs: row.fatTimeSecs,
      displayFatTime: row.displayFatTime,
      platform: row.platform,
      trackType: row.trackType,
      placeFinish: row.placeFinish,
      lapSplitDistanceMeters:
        row.eventDistanceMeters <= 400 ? 200 : row.eventDistanceMeters >= 3000 ? 1000 : 400,
      lapSplitsSecs: [],
      includeWarmupCooldown: false,
      sourceUrl: row.externalProfileUrl || row.sourceUrl,
      startDateLocalIso: `${row.date}T09:00:00`,
    });
    mem.coachRecordedActivities = [activity, ...acts];
    recordedResults += 1;
  }

  const updatedTeam: TeamSummaryWithRole = {
    ...team,
    brand: {
      ...team.brand,
      externalSync: {
        ...(team.brand.externalSync || {}),
        ...(batch.externalSyncPatch || {}),
        enablePublicParentHub:
          batch.externalSyncPatch?.enablePublicParentHub ??
          team.brand.externalSync?.enablePublicParentHub ??
          true,
        lastSyncedAt: nowIso,
      },
    },
    memberships,
    totalInvited: memberships.length,
    broadcastWorkouts: nextBroadcasts,
    ...(nextFieldMarkLogs.length > 0
      ? {
          fieldMarkLogs: nextFieldMarkLogs,
          fieldMarkLogsTotalCount: nextFieldMarkLogs.length,
        }
      : {}),
  };

  return {
    updatedTeam,
    addedAthletes,
    updatedAthletes,
    addedMeets,
    recordedResults,
  };
}

export function buildPresetExternalTeamSummary(
  presetKey: 'WILLOW_GLEN' | 'COLLEGIATE_TFRRS',
  coachDisplayName = 'Coach'
): TeamSummaryWithRole {
  const nowIso = new Date().toISOString();
  const isWg = presetKey === 'WILLOW_GLEN';
  const baseTeam: TeamSummaryWithRole = {
    brand: {
      teamId: isWg ? 'tm_wghs_1073_xc' : 'tm_pacific_tfrrs_demo',
      slug: isWg ? 'willow-glen-high-school-xc' : 'pacific-university-track-xc',
      joinCode: isWg ? 'WGHS-26' : 'PAC-26',
      name: isWg ? WILLOW_GLEN_XC_PRESET.teamName : COLLEGIATE_TFRRS_PRESET.teamName,
      shortName: isWg ? WILLOW_GLEN_XC_PRESET.shortName : COLLEGIATE_TFRRS_PRESET.shortName,
      mascotOrMotto: isWg
        ? WILLOW_GLEN_XC_PRESET.mascotOrMotto
        : COLLEGIATE_TFRRS_PRESET.mascotOrMotto,
      orgType: isWg ? 'HIGH_SCHOOL' : 'COLLEGIATE',
      primarySport: 'Running',
      primaryHex: isWg ? WILLOW_GLEN_XC_PRESET.primaryHex : COLLEGIATE_TFRRS_PRESET.primaryHex,
      secondaryHex: isWg
        ? WILLOW_GLEN_XC_PRESET.secondaryHex
        : COLLEGIATE_TFRRS_PRESET.secondaryHex,
      defaultSafeSportShield: true,
      enableParentGuardianCc: isWg,
      requirePhotoOptOutAlbumAttestation: isWg,
      coachDisplayName,
      planTier: 'FOUNDING_TEAM',
      externalSync: isWg
        ? {
            platform: 'ATHLETIC_NET',
            athleticNetSchoolId: '1073',
            athleticNetSportSlug: 'xc',
            athleticNetUrl: WILLOW_GLEN_XC_PRESET.athleticNetUrl,
            teamFilterKeyword: WILLOW_GLEN_XC_PRESET.teamFilterKeyword,
            enablePublicParentHub: true,
          }
        : {
            platform: 'TFRRS',
            tfrrsTeamUrl: COLLEGIATE_TFRRS_PRESET.tfrrsTeamUrl,
            tfrrsTeamCode: 'CA_college_m_Pacific',
            teamFilterKeyword: COLLEGIATE_TFRRS_PRESET.teamFilterKeyword,
            enablePublicParentHub: true,
          },
      createdAt: nowIso,
    },
    myRole: 'HEAD_COACH',
    mySquadGroup: isWg ? 'Varsity' : 'Men Distance',
    myMembershipId: isWg ? 'mem_wg_coach' : 'mem_pac_coach',
    totalInvited: 1,
    openedCount: 1,
    activeCount: 1,
    watchConnectedCount: 0,
    memberships: [
      {
        membershipId: isWg ? 'mem_wg_coach' : 'mem_pac_coach',
        teamId: isWg ? 'tm_wghs_1073_xc' : 'tm_pacific_tfrrs_demo',
        role: 'HEAD_COACH',
        squadGroup: isWg ? 'Varsity' : 'Men Distance',
        invitedName: coachDisplayName,
        isMinorU18: false,
        status: 'ACTIVE',
        invitedAt: nowIso,
        openedAt: nowIso,
        joinedAt: nowIso,
      },
    ],
    broadcastWorkouts: [],
  };

  if (isWg) {
    const athletes = parseExternalTeamRoster(WILLOW_GLEN_XC_PRESET.sampleRosterText, {
      orgType: 'HIGH_SCHOOL',
      externalSource: 'ATHLETIC_NET',
    });
    const meets = parseIcsCalendarToMeets(WILLOW_GLEN_XC_PRESET.sampleScheduleIcs, 'ATHLETIC_NET');
    const results = parseExternalMeetResults(WILLOW_GLEN_XC_PRESET.sampleMeetResultsText, {
      teamFilterKeyword: 'Willow Glen',
      externalSource: 'ATHLETIC_NET',
    });
    return applyExternalSyncLocallyToTeamSummary(baseTeam, { athletes, meets, results }).updatedTeam;
  }

  const colAthletes = parseExternalTeamRoster(COLLEGIATE_TFRRS_PRESET.sampleRosterText, {
    orgType: 'COLLEGIATE',
    externalSource: 'TFRRS',
  });
  return applyExternalSyncLocallyToTeamSummary(baseTeam, { athletes: colAthletes }).updatedTeam;
}
