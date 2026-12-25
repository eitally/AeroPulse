import crypto from 'node:crypto';
import type {
  FieldOfficialAthleteMarks,
  FieldOfficialAttemptRecord,
  PublicFieldOfficialPassPayload,
  PublicFieldOfficialPassSummary,
  PublicMeetCapturedSplit,
  PublicMeetHeatGroup,
  PublicMeetParticipantEntry,
  PublicMeetProgramPayload,
  PublicMeetScoringFormat,
  PublicMeetTimingProvenance,
  PublicMeetVisitingLogistics,
  PublicMeetWeatherStatus,
  TeamMembershipRecord,
} from '../src/types.ts';
import { resolveAthleteAgeTier } from '../src/physiology/ageAndComplianceEngine.ts';
import {
  computeMeetTeamScoreboard,
  evaluateStadiumThermalAndWind,
  formatNfhsHandTimedDisplay,
  formatOrdinalPlace,
  formatWindMps,
  generateFieldLynxLffExport,
  mergeFinishLynxLifIntoMeet,
  parseFinishLynxLif,
  rankFieldOfficialMarks,
  roundHandTimeUpToSlowerTenth,
} from '../src/physiology/lynxAndMeetScoringEngine.ts';
import {
  buildSampleUniversalMeetProgram,
  groupPublicMeetEntriesIntoHeats,
  MAX_PUBLIC_MEET_PARTICIPANTS,
  parseUniversalMeetProgram,
  TIMING_PROVENANCE_NOTICE,
} from '../src/physiology/universalMeetParser.ts';
import {
  sanitizeFieldPassCode,
  sanitizePublicMeetSlug,
} from '../src/utils/publicMeetRoute.ts';
import { isSafeHttpsUrl, timingSafeStringEqual } from './securityUtils.ts';
import {
  hashToken,
  loadTeamDocRaw,
  loadTeamDocsForCaller,
  type StoredTeamDocument,
} from './teamStoreCore.ts';
import {
  appendAuditLogAsync,
  loadTenantVaultAsync,
  saveTenantVaultAsync,
  withVaultLock,
} from './tokenVault.ts';

const SAMPLE_MEET_SLUG = 'valley-classic-2026';
const SAMPLE_FIELD_PASS_CODE = 'DEMO-LJ-F1';

const ALLOWED_TIMING_PROVENANCE: ReadonlySet<PublicMeetTimingProvenance> = new Set([
  'OFFICIAL_FAT',
  'COACH_HAND_TIMED',
  'FAN_UNOFFICIAL',
]);

const ALLOWED_SOURCE_KINDS: ReadonlySet<PublicMeetProgramPayload['sourceKind']> = new Set([
  'HOST_PUBLISHED',
  'PASTE_IMPORT',
  'SAMPLE_DEMO',
]);

const ALLOWED_SCORING_FORMATS: ReadonlySet<PublicMeetScoringFormat> = new Set([
  'NFHS_DUAL_5_3_1',
  'INVITATIONAL_8_PLACE',
  'INVITATIONAL_6_PLACE',
]);

interface StoredPublicMeetDocument extends PublicMeetProgramPayload {
  ownerTeamId?: string;
  invitedTeamIds?: string[];
  publishedBySid?: string;
  timerPulseTokenHash?: string;
}

interface StoredFieldOfficialPassDocument extends PublicFieldOfficialPassPayload {
  ownerTeamId?: string;
  pinHash?: string;
  createdBySid?: string;
  officialName?: string;
  expiresAt?: string;
}

function sanitizeOptionalText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed || undefined;
}

function stripEmailsFromPublicLabel(raw: string): string {
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeOptionalPositiveInt(
  raw: unknown,
  min: number,
  max: number
): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num)) return undefined;
  const rounded = Math.round(num);
  return rounded >= min && rounded <= max ? rounded : undefined;
}

function sanitizeOptionalFiniteNumber(
  raw: unknown,
  min: number,
  max: number,
  decimals = 3
): number | undefined {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) return undefined;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

type PublicMeetGenderDivision = 'M' | 'F' | 'NONBINARY';

function sanitizeGenderDivision(raw: unknown): PublicMeetGenderDivision | undefined {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'M' || s === 'F' || s === 'NONBINARY') return s;
  return undefined;
}

function sanitizeScoringFormat(raw: unknown): PublicMeetScoringFormat | undefined {
  const s = sanitizeOptionalText(raw, 32) as PublicMeetScoringFormat | undefined;
  return s && ALLOWED_SCORING_FORMATS.has(s) ? s : undefined;
}

function sanitizeOpaqueParticipantId(raw: unknown, fallbackIdx: number): string {
  const candidate =
    typeof raw === 'string'
      ? raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
      : '';
  // Never leak team membershipId, userSid, or email-like strings as public participant IDs
  if (
    !candidate ||
    /^(?:mem_|usr_|sid_|ath_)/i.test(candidate) ||
    candidate.includes('@')
  ) {
    return `pm_${fallbackIdx}`;
  }
  return candidate;
}

function projectVisitingLogisticsAllowlist(
  raw: unknown
): PublicMeetVisitingLogistics | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const visitingBusDropOff = sanitizeOptionalText(obj.visitingBusDropOff, 240);
  const spectatorParking = sanitizeOptionalText(obj.spectatorParking, 240);
  const gateFeeNote = sanitizeOptionalText(obj.gateFeeNote, 240);
  const coachesMeetingNote = sanitizeOptionalText(obj.coachesMeetingNote, 240);
  const tentMapNote = sanitizeOptionalText(obj.tentMapNote, 240);

  if (
    !visitingBusDropOff &&
    !spectatorParking &&
    !gateFeeNote &&
    !coachesMeetingNote &&
    !tentMapNote
  ) {
    return undefined;
  }

  return {
    ...(visitingBusDropOff ? { visitingBusDropOff } : {}),
    ...(spectatorParking ? { spectatorParking } : {}),
    ...(gateFeeNote ? { gateFeeNote } : {}),
    ...(coachesMeetingNote ? { coachesMeetingNote } : {}),
    ...(tentMapNote ? { tentMapNote } : {}),
  };
}

function projectWeatherStatusAllowlist(raw: unknown): PublicMeetWeatherStatus | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const tempF = sanitizeOptionalFiniteNumber(obj.tempF, -40, 140, 1);
  const dewPointF = sanitizeOptionalFiniteNumber(obj.dewPointF, -40, 110, 1);
  const windMps = sanitizeOptionalFiniteNumber(obj.windMps, -20, 20, 1);
  const lightningActive = typeof obj.lightningActive === 'boolean' ? obj.lightningActive : undefined;
  const lightningHoldUntilIso = sanitizeOptionalText(obj.lightningHoldUntilIso, 40);
  const updatedAt = sanitizeOptionalText(obj.updatedAt, 40) || new Date().toISOString();

  if (
    tempF === undefined &&
    dewPointF === undefined &&
    windMps === undefined &&
    lightningActive === undefined &&
    !lightningHoldUntilIso
  ) {
    return undefined;
  }

  const evaluated = evaluateStadiumThermalAndWind({
    ...(tempF !== undefined ? { tempF } : {}),
    ...(dewPointF !== undefined ? { dewPointF } : {}),
    ...(windMps !== undefined ? { windMps } : {}),
  });

  return {
    ...(evaluated.tempF !== undefined ? { tempF: evaluated.tempF } : {}),
    ...(evaluated.dewPointF !== undefined ? { dewPointF: evaluated.dewPointF } : {}),
    ...(evaluated.windMps !== undefined ? { windMps: evaluated.windMps } : {}),
    ...(evaluated.thermalSum !== undefined ? { thermalSum: evaluated.thermalSum } : {}),
    thermalAdvisory: evaluated.thermalAdvisory,
    ...(lightningActive !== undefined ? { lightningActive } : {}),
    ...(lightningHoldUntilIso ? { lightningHoldUntilIso } : {}),
    updatedAt,
  };
}

function projectCapturedSplitsAllowlist(
  raw: unknown,
  fallbackParticipantId: string
): PublicMeetCapturedSplit[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: PublicMeetCapturedSplit[] = [];
  for (let i = 0; i < raw.length && out.length < 25; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const sObj = item as Record<string, unknown>;
    const eventCode = sanitizeOptionalText(sObj.eventCode, 32);
    const totalSecs = sanitizeOptionalFiniteNumber(sObj.totalSecs, 0.1, 86400, 3);
    if (!eventCode || totalSecs === undefined) continue;

    const rawLaps = Array.isArray(sObj.lapSplitsSecs) ? sObj.lapSplitsSecs : [];
    const lapSplitsSecs: number[] = [];
    for (let l = 0; l < rawLaps.length && lapSplitsSecs.length < 64; l += 1) {
      const lapVal = sanitizeOptionalFiniteNumber(rawLaps[l], 0.1, 86400, 2);
      if (lapVal !== undefined) lapSplitsSecs.push(lapVal);
    }

    const heatOrFlightNumber = sanitizeOptionalPositiveInt(sObj.heatOrFlightNumber, 1, 200) || 1;
    const displayTotal =
      sanitizeOptionalText(sObj.displayTotal, 24) || formatNfhsHandTimedDisplay(totalSecs);
    const rawLabel = sanitizeOptionalText(sObj.capturedByLabel, 80) || 'Coach Hand-Timed';
    const capturedByLabel = stripEmailsFromPublicLabel(rawLabel) || 'Coach Hand-Timed';
    const capturedAt = sanitizeOptionalText(sObj.capturedAt, 40) || new Date().toISOString();

    out.push({
      participantId: sanitizeOpaqueParticipantId(sObj.participantId, 0) || fallbackParticipantId,
      eventCode,
      heatOrFlightNumber,
      lapSplitsSecs,
      totalSecs,
      displayTotal,
      capturedByLabel,
      timingProvenance: 'COACH_HAND_TIMED',
      capturedAt,
    });
  }
  return out.length > 0 ? out : undefined;
}

export interface PublicRedactedFieldPassSummary
  extends Omit<PublicFieldOfficialPassSummary, 'passCode'> {
  passId: string;
  status: 'ACTIVE';
  officialName?: string;
  expiresAt?: string;
  passCode?: string;
}

function deriveOpaqueFieldPassId(passCode: string): string {
  return `fp_${hashToken(passCode).slice(0, 12)}`;
}

function projectActiveFieldPassesAllowlist(
  raw: unknown,
  includePassCodes = false
): PublicFieldOfficialPassSummary[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: PublicRedactedFieldPassSummary[] = [];
  const seenKeys = new Set<string>();
  for (let i = 0; i < raw.length && out.length < 60; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const pObj = item as Record<string, unknown>;
    const passCode = sanitizeFieldPassCode(String(pObj.passCode || ''));
    const rawPassId = sanitizeOptionalText(pObj.passId, 48);
    const passId = rawPassId || (passCode ? deriveOpaqueFieldPassId(passCode) : '');
    const eventCode = sanitizeOptionalText(pObj.eventCode, 32);
    if (!passId || !eventCode || seenKeys.has(passId)) continue;
    seenKeys.add(passId);

    const officialName = sanitizeOptionalText(pObj.officialName, 80);
    const expiresAt = sanitizeOptionalText(pObj.expiresAt, 40);

    const summary: PublicRedactedFieldPassSummary = {
      passId,
      ...(includePassCodes && passCode ? { passCode } : {}),
      eventCode,
      eventLabel: sanitizeOptionalText(pObj.eventLabel, 64) || eventCode,
      division: sanitizeOptionalText(pObj.division, 32) || 'Varsity',
      flightNumber: sanitizeOptionalPositiveInt(pObj.flightNumber, 1, 100) || 1,
      isVertical: pObj.isVertical === true,
      requirePin: pObj.requirePin === true,
      athleteCount: sanitizeOptionalPositiveInt(pObj.athleteCount, 0, 500) ?? 0,
      markedCount: sanitizeOptionalPositiveInt(pObj.markedCount, 0, 500) ?? 0,
      status: 'ACTIVE',
      ...(officialName ? { officialName } : {}),
      ...(expiresAt ? { expiresAt } : {}),
      updatedAt: sanitizeOptionalText(pObj.updatedAt, 40) || new Date().toISOString(),
    };
    out.push(summary);
  }
  return out.length > 0 ? (out as unknown as PublicFieldOfficialPassSummary[]) : undefined;
}

function projectParticipantEntryAllowlist(
  raw: unknown,
  fallbackIdx: number
): PublicMeetParticipantEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const athleteName = sanitizeOptionalText(obj.athleteName, 80);
  const eventCode = sanitizeOptionalText(obj.eventCode, 32);
  if (!athleteName || !eventCode) return null;

  const id = sanitizeOpaqueParticipantId(obj.id, fallbackIdx);
  const eventLabel = sanitizeOptionalText(obj.eventLabel, 64) || eventCode;
  const division = sanitizeOptionalText(obj.division, 32) || 'Varsity';
  const genderDivision = sanitizeGenderDivision(obj.genderDivision);
  const heat = sanitizeOptionalPositiveInt(obj.heat, 1, 200);
  const flight = sanitizeOptionalPositiveInt(obj.flight, 1, 100);
  const laneOrHip = sanitizeOptionalText(obj.laneOrHip, 24);
  const order = sanitizeOptionalPositiveInt(obj.order, 1, 500);
  const bibNumber = sanitizeOptionalText(obj.bibNumber, 20);
  const schoolName = sanitizeOptionalText(obj.schoolName, 72) || 'Unattached';
  const seedMark = sanitizeOptionalText(obj.seedMark, 32);
  const officialResult = sanitizeOptionalText(obj.officialResult, 32);
  const officialTimeSecs = sanitizeOptionalFiniteNumber(obj.officialTimeSecs, 0.1, 86400, 3);
  const officialMarkMeters = sanitizeOptionalFiniteNumber(obj.officialMarkMeters, 0.01, 200, 3);
  const place = sanitizeOptionalText(obj.place, 16);
  const placeNumeric = sanitizeOptionalPositiveInt(obj.placeNumeric, 1, 1000);
  const wind = sanitizeOptionalText(obj.wind, 16);
  const reactionTime = sanitizeOptionalText(obj.reactionTime, 16);
  const eventStartTime = sanitizeOptionalText(obj.eventStartTime, 24);
  const checkInCallTime = sanitizeOptionalText(obj.checkInCallTime, 24);
  const isRelay = obj.isRelay === true;
  const relayTeamCode = sanitizeOptionalText(obj.relayTeamCode, 4)?.toUpperCase();
  const rawProv = sanitizeOptionalText(obj.timingProvenance, 24) as
    | PublicMeetTimingProvenance
    | undefined;
  const timingProvenance =
    rawProv && ALLOWED_TIMING_PROVENANCE.has(rawProv) ? rawProv : undefined;
  const coachSplits = projectCapturedSplitsAllowlist(obj.coachSplits, id);

  return {
    id,
    eventCode,
    eventLabel,
    division,
    ...(genderDivision ? { genderDivision } : {}),
    ...(heat !== undefined ? { heat } : {}),
    ...(flight !== undefined ? { flight } : {}),
    ...(laneOrHip ? { laneOrHip } : {}),
    ...(order !== undefined ? { order } : {}),
    ...(bibNumber ? { bibNumber } : {}),
    athleteName,
    schoolName,
    ...(seedMark ? { seedMark } : {}),
    ...(officialResult ? { officialResult } : {}),
    ...(officialTimeSecs !== undefined ? { officialTimeSecs } : {}),
    ...(officialMarkMeters !== undefined ? { officialMarkMeters } : {}),
    ...(place ? { place } : {}),
    ...(placeNumeric !== undefined ? { placeNumeric } : {}),
    ...(wind ? { wind } : {}),
    ...(reactionTime ? { reactionTime } : {}),
    ...(eventStartTime ? { eventStartTime } : {}),
    ...(checkInCallTime ? { checkInCallTime } : {}),
    ...(isRelay ? { isRelay: true } : {}),
    ...(relayTeamCode ? { relayTeamCode } : {}),
    ...(timingProvenance ? { timingProvenance } : {}),
    ...(coachSplits ? { coachSplits } : {}),
  };
}

/**
 * Strict FERPA / COPPA / SafeSport directory allowlist serializer.
 * Copies ONLY public meet directory fields and strips any accidental PII, DOB, contact info,
 * bus departure/return times, RSVPs, injury/RTP/clinical notes, weight/body-comp, Strava telemetry,
 * or internal joinCode / membershipId / userSid / timerPulseTokenHash secrets.
 */
export function projectPublicMeetCompanionPayload(
  raw: PublicMeetProgramPayload,
  options?: { includePassCodes?: boolean }
): PublicMeetProgramPayload {
  const obj = (raw || {}) as unknown as Record<string, unknown>;
  const slug = sanitizePublicMeetSlug(String(obj.slug || '')) || 'meet-program';
  const meetTitle =
    sanitizeOptionalText(obj.meetTitle, 120) || 'Track & Field Meet Program';
  const rawDate = sanitizeOptionalText(obj.meetDate, 10) || '';
  const meetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);

  const venueName = sanitizeOptionalText(obj.venueName, 120);
  const venueAddress = sanitizeOptionalText(obj.venueAddress, 180);
  const rawLiveUrl = sanitizeOptionalText(obj.liveResultsUrl, 500);
  const liveResultsUrl = rawLiveUrl && isSafeHttpsUrl(rawLiveUrl) ? rawLiveUrl : undefined;
  const timingCompanyName = sanitizeOptionalText(obj.timingCompanyName, 100);
  const hostTeamName = sanitizeOptionalText(obj.hostTeamName, 100);
  const visitingLogisticsNote = sanitizeOptionalText(obj.visitingLogisticsNote, 500);
  const visitingLogistics = projectVisitingLogisticsAllowlist(obj.visitingLogistics);
  const weatherStatus = projectWeatherStatusAllowlist(obj.weatherStatus);
  const scoringFormat = sanitizeScoringFormat(obj.scoringFormat);
  const activeFieldPasses = projectActiveFieldPassesAllowlist(
    obj.activeFieldPasses,
    options?.includePassCodes === true
  );

  const rawDelay = Number(obj.meetDelayMinutes ?? 0);
  const meetDelayMinutes = Number.isFinite(rawDelay)
    ? Math.max(0, Math.min(240, Math.round(rawDelay)))
    : 0;

  const nowOnTrackLabel = sanitizeOptionalText(obj.nowOnTrackLabel, 120);
  const firstCallLabel = sanitizeOptionalText(obj.firstCallLabel, 120);

  const rawSourceKind = sanitizeOptionalText(obj.sourceKind, 24) as
    | PublicMeetProgramPayload['sourceKind']
    | undefined;
  const sourceKind: PublicMeetProgramPayload['sourceKind'] =
    rawSourceKind && ALLOWED_SOURCE_KINDS.has(rawSourceKind)
      ? rawSourceKind
      : 'HOST_PUBLISHED';

  const updatedAt =
    sanitizeOptionalText(obj.updatedAt, 40) || new Date().toISOString();

  const rawHeats = Array.isArray(obj.heats) ? obj.heats : [];
  const heats: PublicMeetHeatGroup[] = [];
  const schoolSet = new Set<string>();
  let totalParticipants = 0;

  for (let hIdx = 0; hIdx < rawHeats.length; hIdx += 1) {
    if (totalParticipants >= MAX_PUBLIC_MEET_PARTICIPANTS) break;
    const rawHeat = rawHeats[hIdx];
    if (!rawHeat || typeof rawHeat !== 'object' || Array.isArray(rawHeat)) continue;
    const hObj = rawHeat as Record<string, unknown>;
    const rawParticipants = Array.isArray(hObj.participants) ? hObj.participants : [];

    const projectedParticipants: PublicMeetParticipantEntry[] = [];
    for (let pIdx = 0; pIdx < rawParticipants.length; pIdx += 1) {
      if (totalParticipants >= MAX_PUBLIC_MEET_PARTICIPANTS) break;
      const projected = projectParticipantEntryAllowlist(
        rawParticipants[pIdx],
        totalParticipants + 1
      );
      if (projected) {
        projectedParticipants.push(projected);
        schoolSet.add(projected.schoolName);
        totalParticipants += 1;
      }
    }

    if (projectedParticipants.length === 0) continue;

    const firstP = projectedParticipants[0];
    const eventCode = sanitizeOptionalText(hObj.eventCode, 32) || firstP.eventCode;
    const eventLabel = sanitizeOptionalText(hObj.eventLabel, 64) || firstP.eventLabel;
    const division = sanitizeOptionalText(hObj.division, 32) || firstP.division;
    const genderDivision =
      sanitizeGenderDivision(hObj.genderDivision) || firstP.genderDivision;
    const isField = hObj.isField === true || firstP.flight !== undefined;
    const heatOrFlightNumber =
      sanitizeOptionalPositiveInt(hObj.heatOrFlightNumber, 1, 200) ||
      (isField ? firstP.flight || 1 : firstP.heat || 1);
    const heatKey =
      sanitizeOptionalText(hObj.heatKey, 80) ||
      `${eventCode.toLowerCase()}-${(genderDivision || 'open').toLowerCase()}-${division
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}-${isField ? 'f' : 'h'}${heatOrFlightNumber}`;
    const windMps = sanitizeOptionalFiniteNumber(hObj.windMps, -20, 20, 1);
    const eventStartTime =
      sanitizeOptionalText(hObj.eventStartTime, 24) || firstP.eventStartTime;
    const checkInCallTime =
      sanitizeOptionalText(hObj.checkInCallTime, 24) || firstP.checkInCallTime;
    const isScoredOfficial = hObj.isScoredOfficial === true;
    const roundNumber = sanitizeOptionalFiniteNumber(hObj.roundNumber, 1, 9, 0);

    heats.push({
      heatKey,
      eventCode,
      eventLabel,
      division,
      ...(genderDivision ? { genderDivision } : {}),
      isField,
      heatOrFlightNumber,
      ...(roundNumber !== undefined ? { roundNumber } : {}),
      ...(windMps !== undefined ? { windMps } : {}),
      ...(eventStartTime ? { eventStartTime } : {}),
      ...(checkInCallTime ? { checkInCallTime } : {}),
      ...(isScoredOfficial ? { isScoredOfficial: true } : {}),
      participants: projectedParticipants,
    });
  }

  const schools = Array.from(schoolSet).sort((a, b) => a.localeCompare(b));

  const projectedBase: PublicMeetProgramPayload = {
    slug,
    meetTitle,
    meetDate,
    ...(venueName ? { venueName } : {}),
    ...(venueAddress ? { venueAddress } : {}),
    ...(liveResultsUrl ? { liveResultsUrl } : {}),
    ...(timingCompanyName ? { timingCompanyName } : {}),
    ...(hostTeamName ? { hostTeamName } : {}),
    ...(visitingLogisticsNote ? { visitingLogisticsNote } : {}),
    ...(visitingLogistics ? { visitingLogistics } : {}),
    ...(weatherStatus ? { weatherStatus } : {}),
    ...(scoringFormat ? { scoringFormat } : {}),
    ...(activeFieldPasses ? { activeFieldPasses } : {}),
    meetDelayMinutes,
    ...(nowOnTrackLabel ? { nowOnTrackLabel } : {}),
    ...(firstCallLabel ? { firstCallLabel } : {}),
    schools,
    heats,
    participantCount: totalParticipants,
    sourceKind,
    timingProvenanceNotice: TIMING_PROVENANCE_NOTICE,
    updatedAt,
  };

  // Always recompute scoreboard from sanitized allowlisted heats so no poisoned fields can leak
  if (heats.length > 0) {
    projectedBase.scoreboard = computeMeetTeamScoreboard(projectedBase, scoringFormat);
  }

  return projectedBase;
}

function isActiveCoachingStaff(doc: StoredTeamDocument, callerSid: string): boolean {
  const callerMem = (doc.memberships || []).find(
    (m) =>
      m.userSid === callerSid &&
      m.status !== 'REVOKED' &&
      m.status !== 'ALUMNI'
  );
  if (!callerMem) return false;
  return (
    callerMem.role === 'HEAD_COACH' ||
    callerMem.role === 'ASSISTANT_COACH' ||
    callerMem.role === 'ORG_ADMIN'
  );
}

function abbreviateNameFirstLastInitial(rawName: string): string {
  const parts = String(rawName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]} ${parts[parts.length - 1][0]}.`;
  }
  return parts[0] || 'Athlete';
}

function normalizeSchoolMatchKey(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\b(?:high\s+school|hs|track|field|xc|cross\s+country)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeNameMatchKey(raw?: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDistinctSchoolTokens(raw?: string): string[] {
  return String(raw || '')
    .toLowerCase()
    .replace(
      /\b(?:high\s+school|high|school|hs|ms|middle|track|field|xc|cross\s+country|club|athletics|academy)\b/gi,
      ' '
    )
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((tok) => tok.length >= 2);
}

function isParticipatingSchoolMatch(
  meetSchools: string[] | undefined,
  hostTeamName: string | undefined,
  teamBrand: StoredTeamDocument['brand']
): boolean {
  const schoolCandidates = [
    ...(Array.isArray(meetSchools) ? meetSchools : []),
    ...(hostTeamName ? [hostTeamName] : []),
  ];
  if (schoolCandidates.length === 0) return false;

  const brandNameTokens = normalizeDistinctSchoolTokens(teamBrand.name);
  const brandNameCore = brandNameTokens.join(' ');
  const brandShortNorm = normalizeSchoolMatchKey(teamBrand.shortName);

  for (const school of schoolCandidates) {
    const entryTokens = normalizeDistinctSchoolTokens(school);
    const entryCore = entryTokens.join(' ');
    const entryNorm = normalizeSchoolMatchKey(school);
    if (!entryNorm) continue;

    if (brandShortNorm && brandShortNorm.length >= 2 && entryNorm === brandShortNorm) {
      return true;
    }
    if (!brandNameCore || !entryCore) continue;
    if (entryCore === brandNameCore) return true;

    const brandSet = new Set(brandNameTokens);
    const entrySet = new Set(entryTokens);
    if (entryCore.length >= 4 && entryTokens.every((t) => brandSet.has(t))) {
      return true;
    }
    if (brandNameCore.length >= 4 && brandNameTokens.every((t) => entrySet.has(t))) {
      return true;
    }
  }
  return false;
}

function isHostSchoolMatch(
  entrySchoolName: string,
  teamBrand: StoredTeamDocument['brand']
): boolean {
  const entryNorm = normalizeSchoolMatchKey(entrySchoolName);
  if (!entryNorm) return false;
  const brandCandidates = [teamBrand.name, teamBrand.shortName]
    .map((s) => normalizeSchoolMatchKey(s))
    .filter(Boolean);
  for (const cand of brandCandidates) {
    if (
      entryNorm === cand ||
      (cand.length >= 3 && entryNorm.includes(cand)) ||
      (entryNorm.length >= 3 && cand.includes(entryNorm))
    ) {
      return true;
    }
  }
  return false;
}

type RosterMemberWithOptOut = TeamMembershipRecord & {
  directoryInfoOptOut?: boolean;
};

function enforceFerpaSafeNamingOnEntry(params: {
  entry: PublicMeetParticipantEntry;
  rawEntryMeta?: Record<string, unknown>;
  hostDoc: StoredTeamDocument;
  globalIdx: number;
  externalOfficialFeed: boolean;
  memberById: Map<string, RosterMemberWithOptOut>;
  memberByName: Map<string, RosterMemberWithOptOut>;
}): PublicMeetParticipantEntry {
  const {
    entry,
    rawEntryMeta,
    hostDoc,
    globalIdx,
    externalOfficialFeed,
    memberById,
    memberByName,
  } = params;

  const rawMembershipId =
    typeof rawEntryMeta?.membershipId === 'string'
      ? rawEntryMeta.membershipId.trim()
      : '';
  const isHostSchool = isHostSchoolMatch(entry.schoolName, hostDoc.brand);
  const matchedMember =
    (rawMembershipId ? memberById.get(rawMembershipId) : undefined) ||
    (isHostSchool ? memberByName.get(normalizeNameMatchKey(entry.athleteName)) : undefined);

  const directoryOptOut =
    rawEntryMeta?.directoryInfoOptOut === true ||
    matchedMember?.directoryInfoOptOut === true;

  if (directoryOptOut) {
    const bibLabel = entry.bibNumber || String(globalIdx);
    return {
      ...entry,
      athleteName: `${entry.schoolName} · Bib #${bibLabel}`,
    };
  }

  // Relay team entries use school squad names (e.g., "Willow Glen HS 'A'"), not student names
  if (entry.isRelay) {
    return entry;
  }

  const sourcedFromExternalFeed = Boolean(
    externalOfficialFeed ||
      rawEntryMeta?.externalSource ||
      rawEntryMeta?.sourcedFromExternalFeed === true ||
      rawEntryMeta?.fromExternalOfficialFeed === true ||
      matchedMember?.externalSource
  );

  if (sourcedFromExternalFeed) {
    return entry;
  }

  let isHostMinor = false;
  let consentStatus: string | undefined;

  if (matchedMember) {
    const ageResolved = resolveAthleteAgeTier({
      birthMonthYear: matchedMember.birthMonthYear,
      birthYear: matchedMember.birthYear,
      orgType: hostDoc.brand.orgType,
      graduationYear: matchedMember.graduationYear,
    });
    isHostMinor =
      ageResolved.ageTier === 'UNKNOWN'
        ? Boolean(matchedMember.isMinorU18)
        : ageResolved.isMinorU18;
    consentStatus = matchedMember.parentConsentStatus;
  } else if (rawEntryMeta && (isHostSchool || rawEntryMeta.isMinorU18 === true)) {
    isHostMinor = rawEntryMeta.isMinorU18 === true;
    consentStatus =
      typeof rawEntryMeta.parentConsentStatus === 'string'
        ? rawEntryMeta.parentConsentStatus
        : undefined;
  }

  if (isHostMinor && consentStatus !== 'ACKNOWLEDGED') {
    return {
      ...entry,
      athleteName: abbreviateNameFirstLastInitial(entry.athleteName),
    };
  }

  return entry;
}

function mintTimerPulseToken(): string {
  return `mr_tp_${crypto.randomBytes(24).toString('hex')}`;
}

async function authorizeMeetOperator(params: {
  existing: StoredPublicMeetDocument;
  callerSid?: string;
  timerToken?: string;
}): Promise<{ ok: boolean; status?: number; actorSid?: string; viaToken?: boolean; error?: string }> {
  const cleanToken = typeof params.timerToken === 'string' ? params.timerToken.trim() : '';
  const cleanSid = typeof params.callerSid === 'string' ? params.callerSid.trim() : '';

  if (!cleanToken && !cleanSid) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication or X-MeetReady-Timer-Token header is required.',
    };
  }

  if (cleanToken && params.existing.timerPulseTokenHash) {
    const providedHash = hashToken(cleanToken);
    if (timingSafeStringEqual(providedHash, params.existing.timerPulseTokenHash)) {
      return { ok: true, actorSid: 'timer_pulse_bridge', viaToken: true };
    }
  }

  if (cleanSid && params.existing.ownerTeamId) {
    const teamDoc = await loadTeamDocRaw(params.existing.ownerTeamId);
    if (teamDoc && isActiveCoachingStaff(teamDoc, cleanSid)) {
      return { ok: true, actorSid: cleanSid, viaToken: false };
    }
  }

  return {
    ok: false,
    status: 403,
    error: 'Invalid timer pulse token or insufficient coaching staff permissions.',
  };
}

export async function getPublicMeetCompanionBySlug(
  slug: string
): Promise<PublicMeetProgramPayload | null> {
  const cleanSlug = sanitizePublicMeetSlug(slug);
  if (!cleanSlug) return null;

  if (cleanSlug === SAMPLE_MEET_SLUG) {
    return projectPublicMeetCompanionPayload(buildSampleUniversalMeetProgram());
  }

  const doc = await loadTenantVaultAsync<StoredPublicMeetDocument | null>(
    `public_meet:${cleanSlug}`,
    null
  );
  if (!doc) return null;

  return projectPublicMeetCompanionPayload(doc);
}

export async function publishPublicMeetCompanion(params: {
  callerSid: string;
  teamId: string;
  input: Record<string, unknown>;
}): Promise<{
  ok: boolean;
  status?: number;
  slug?: string;
  meet?: PublicMeetProgramPayload;
  timerPulseToken?: string;
  error?: string;
}> {
  const cleanTeamId = String(params.teamId || '').trim();
  if (!cleanTeamId) {
    return { ok: false, status: 400, error: 'teamId is required.' };
  }

  const teamDoc = await loadTeamDocRaw(cleanTeamId);
  if (!teamDoc) {
    return { ok: false, status: 404, error: 'Team not found.' };
  }

  if (!isActiveCoachingStaff(teamDoc, params.callerSid)) {
    return {
      ok: false,
      status: 403,
      error:
        'Active Head Coach, Assistant Coach, or Org Admin role required to publish a public meet companion.',
    };
  }

  const input = (params.input || {}) as Record<string, unknown>;
  const meetTitle =
    sanitizeOptionalText(input.meetTitle, 120) ||
    `${teamDoc.brand.name} Meet Companion`;
  const rawDate = sanitizeOptionalText(input.meetDate, 10) || '';
  const meetDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);

  const requestedSlug = sanitizePublicMeetSlug(
    String(input.slug || `${meetTitle}-${meetDate.slice(0, 4)}`)
  );
  const slug =
    requestedSlug.length >= 2
      ? requestedSlug
      : `meet-${crypto.randomBytes(4).toString('hex')}`;

  if (slug === SAMPLE_MEET_SLUG) {
    return {
      ok: false,
      status: 400,
      error: 'That sample meet URL slug is reserved. Please choose another slug.',
    };
  }

  const rawLiveUrl = sanitizeOptionalText(input.liveResultsUrl, 500);
  const safeLiveUrl = rawLiveUrl && isSafeHttpsUrl(rawLiveUrl) ? rawLiveUrl : undefined;
  const visitingLogistics = projectVisitingLogisticsAllowlist(input.visitingLogistics);
  const weatherStatus = projectWeatherStatusAllowlist(input.weatherStatus);
  const scoringFormat = sanitizeScoringFormat(input.scoringFormat);

  const externalOfficialFeed =
    input.externalOfficialFeed === true ||
    input.fromExternalOfficialFeed === true ||
    input.sourcedFromExternalFeed === true;

  const memberById = new Map<string, RosterMemberWithOptOut>();
  const memberByName = new Map<string, RosterMemberWithOptOut>();
  for (const m of teamDoc.memberships || []) {
    if (m.status === 'REVOKED' || m.role !== 'ATHLETE') continue;
    const typed = m as RosterMemberWithOptOut;
    memberById.set(typed.membershipId, typed);
    const nameKey = normalizeNameMatchKey(typed.invitedName);
    if (nameKey && !memberByName.has(nameKey)) {
      memberByName.set(nameKey, typed);
    }
  }

  const rawHeatSheetText =
    typeof input.rawHeatSheetText === 'string' ? input.rawHeatSheetText.trim() : '';

  let basePayload: PublicMeetProgramPayload;

  if (rawHeatSheetText) {
    const parsed = parseUniversalMeetProgram(rawHeatSheetText, {
      slug,
      meetTitle,
      meetDate,
      venueName: sanitizeOptionalText(input.venueName, 120),
      venueAddress: sanitizeOptionalText(input.venueAddress, 180),
      liveResultsUrl: safeLiveUrl,
      timingCompanyName: sanitizeOptionalText(input.timingCompanyName, 100),
      hostTeamName: sanitizeOptionalText(input.hostTeamName, 100) || teamDoc.brand.name,
      visitingLogisticsNote: sanitizeOptionalText(input.visitingLogisticsNote, 500),
      meetDelayMinutes:
        typeof input.meetDelayMinutes === 'number' ? input.meetDelayMinutes : 0,
      nowOnTrackLabel: sanitizeOptionalText(input.nowOnTrackLabel, 120),
      firstCallLabel: sanitizeOptionalText(input.firstCallLabel, 120),
      sourceKind: 'HOST_PUBLISHED',
    });

    let runningIdx = 0;
    const ferpaHeats: PublicMeetHeatGroup[] = parsed.heats.map((h) => ({
      ...h,
      participants: h.participants.map((p) => {
        runningIdx += 1;
        return enforceFerpaSafeNamingOnEntry({
          entry: p,
          hostDoc: teamDoc,
          globalIdx: runningIdx,
          externalOfficialFeed,
          memberById,
          memberByName,
        });
      }),
    }));

    basePayload = {
      ...parsed,
      ...(visitingLogistics ? { visitingLogistics } : {}),
      ...(weatherStatus ? { weatherStatus } : {}),
      ...(scoringFormat ? { scoringFormat } : {}),
      heats: ferpaHeats,
      sourceKind: 'HOST_PUBLISHED',
    };
  } else {
    const collectedEntries: PublicMeetParticipantEntry[] = [];
    const rawEntries: Array<{ raw: Record<string, unknown>; heatObj?: Record<string, unknown> }> = [];

    if (Array.isArray(input.heats)) {
      for (const h of input.heats) {
        if (!h || typeof h !== 'object' || Array.isArray(h)) continue;
        const hObj = h as Record<string, unknown>;
        const parts = Array.isArray(hObj.participants) ? hObj.participants : [];
        for (const p of parts) {
          if (rawEntries.length >= MAX_PUBLIC_MEET_PARTICIPANTS) break;
          if (p && typeof p === 'object' && !Array.isArray(p)) {
            rawEntries.push({ raw: p as Record<string, unknown>, heatObj: hObj });
          }
        }
      }
    } else if (Array.isArray(input.entries)) {
      for (const p of input.entries) {
        if (rawEntries.length >= MAX_PUBLIC_MEET_PARTICIPANTS) break;
        if (p && typeof p === 'object' && !Array.isArray(p)) {
          rawEntries.push({ raw: p as Record<string, unknown> });
        }
      }
    }

    for (let idx = 0; idx < rawEntries.length; idx += 1) {
      const { raw: r, heatObj } = rawEntries[idx];
      const merged: Record<string, unknown> = {
        ...r,
        ...(heatObj?.eventCode && !r.eventCode ? { eventCode: heatObj.eventCode } : {}),
        ...(heatObj?.eventLabel && !r.eventLabel ? { eventLabel: heatObj.eventLabel } : {}),
        ...(heatObj?.division && !r.division ? { division: heatObj.division } : {}),
        ...(heatObj?.genderDivision && !r.genderDivision
          ? { genderDivision: heatObj.genderDivision }
          : {}),
        ...(heatObj?.eventStartTime && !r.eventStartTime
          ? { eventStartTime: heatObj.eventStartTime }
          : {}),
        ...(heatObj?.checkInCallTime && !r.checkInCallTime
          ? { checkInCallTime: heatObj.checkInCallTime }
          : {}),
        ...(heatObj?.isField === true &&
        heatObj?.heatOrFlightNumber &&
        r.flight === undefined
          ? { flight: heatObj.heatOrFlightNumber }
          : {}),
        ...(heatObj?.isField !== true &&
        heatObj?.heatOrFlightNumber &&
        r.heat === undefined
          ? { heat: heatObj.heatOrFlightNumber }
          : {}),
      };
      const projectedEntry = projectParticipantEntryAllowlist(merged, idx + 1);
      if (!projectedEntry) continue;
      const ferpaSafeEntry = enforceFerpaSafeNamingOnEntry({
        entry: projectedEntry,
        rawEntryMeta: r,
        hostDoc: teamDoc,
        globalIdx: idx + 1,
        externalOfficialFeed,
        memberById,
        memberByName,
      });
      collectedEntries.push(ferpaSafeEntry);
    }

    const heats = groupPublicMeetEntriesIntoHeats(collectedEntries);
    const schools = Array.from(new Set(collectedEntries.map((e) => e.schoolName))).sort((a, b) =>
      a.localeCompare(b)
    );

    basePayload = {
      slug,
      meetTitle,
      meetDate,
      ...(sanitizeOptionalText(input.venueName, 120)
        ? { venueName: sanitizeOptionalText(input.venueName, 120) }
        : {}),
      ...(sanitizeOptionalText(input.venueAddress, 180)
        ? { venueAddress: sanitizeOptionalText(input.venueAddress, 180) }
        : {}),
      ...(safeLiveUrl ? { liveResultsUrl: safeLiveUrl } : {}),
      ...(sanitizeOptionalText(input.timingCompanyName, 100)
        ? { timingCompanyName: sanitizeOptionalText(input.timingCompanyName, 100) }
        : {}),
      hostTeamName: sanitizeOptionalText(input.hostTeamName, 100) || teamDoc.brand.name,
      ...(sanitizeOptionalText(input.visitingLogisticsNote, 500)
        ? { visitingLogisticsNote: sanitizeOptionalText(input.visitingLogisticsNote, 500) }
        : {}),
      ...(visitingLogistics ? { visitingLogistics } : {}),
      ...(weatherStatus ? { weatherStatus } : {}),
      ...(scoringFormat ? { scoringFormat } : {}),
      meetDelayMinutes:
        typeof input.meetDelayMinutes === 'number' && Number.isFinite(input.meetDelayMinutes)
          ? Math.max(0, Math.min(240, Math.round(input.meetDelayMinutes)))
          : 0,
      ...(sanitizeOptionalText(input.nowOnTrackLabel, 120)
        ? { nowOnTrackLabel: sanitizeOptionalText(input.nowOnTrackLabel, 120) }
        : {}),
      ...(sanitizeOptionalText(input.firstCallLabel, 120)
        ? { firstCallLabel: sanitizeOptionalText(input.firstCallLabel, 120) }
        : {}),
      schools,
      heats,
      participantCount: collectedEntries.length,
      sourceKind: 'HOST_PUBLISHED',
      timingProvenanceNotice: TIMING_PROVENANCE_NOTICE,
      updatedAt: new Date().toISOString(),
    };
  }

  return withVaultLock(`public_meet:${slug}`, async () => {
    const existing = await loadTenantVaultAsync<StoredPublicMeetDocument | null>(
      `public_meet:${slug}`,
      null
    );
    if (existing?.ownerTeamId && existing.ownerTeamId !== cleanTeamId) {
      return {
        ok: false,
        status: 409,
        error: 'That public meet slug is already owned by another team.',
      };
    }

    const shouldMintToken =
      !existing?.timerPulseTokenHash || input.rotateTimerToken === true;
    const newlyMintedToken = shouldMintToken ? mintTimerPulseToken() : undefined;
    const timerPulseTokenHash = newlyMintedToken
      ? hashToken(newlyMintedToken)
      : existing?.timerPulseTokenHash;

    const invitedTeamIds = Array.isArray(input.invitedTeamIds)
      ? Array.from(
          new Set(
            input.invitedTeamIds
              .map((id) => sanitizeOptionalText(id, 64))
              .filter((id): id is string => Boolean(id))
          )
        ).slice(0, 64)
      : existing?.invitedTeamIds;

    const mergedBase: PublicMeetProgramPayload = {
      ...basePayload,
      ...(!basePayload.activeFieldPasses && existing?.activeFieldPasses
        ? { activeFieldPasses: existing.activeFieldPasses }
        : {}),
    };
    const projectedForHost = projectPublicMeetCompanionPayload(mergedBase, {
      includePassCodes: true,
    });

    const storedDoc: StoredPublicMeetDocument = {
      ...projectedForHost,
      ownerTeamId: cleanTeamId,
      ...(invitedTeamIds && invitedTeamIds.length > 0 ? { invitedTeamIds } : {}),
      publishedBySid: params.callerSid,
      ...(timerPulseTokenHash ? { timerPulseTokenHash } : {}),
    };
    await saveTenantVaultAsync(`public_meet:${slug}`, storedDoc);

    await appendAuditLogAsync({
      teamId: cleanTeamId,
      actorSid: params.callerSid,
      action: 'PUBLIC_MEET_COMPANION_PUBLISHED',
      targetId: slug,
      metadata: {
        meetTitle: projectedForHost.meetTitle,
        schoolCount: projectedForHost.schools.length,
        participantCount: projectedForHost.participantCount,
        timerTokenMinted: Boolean(newlyMintedToken),
      },
    });

    return {
      ok: true,
      slug,
      meet: projectedForHost,
      ...(newlyMintedToken ? { timerPulseToken: newlyMintedToken } : {}),
    };
  });
}

export async function updatePublicMeetLiveStatus(params: {
  callerSid: string;
  slug: string;
  meetDelayMinutes?: number;
  nowOnTrackLabel?: string;
  firstCallLabel?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  meet?: PublicMeetProgramPayload;
  error?: string;
}> {
  const cleanSlug = sanitizePublicMeetSlug(params.slug);
  if (!cleanSlug) {
    return { ok: false, status: 400, error: 'Valid meet slug is required.' };
  }

  if (cleanSlug === SAMPLE_MEET_SLUG) {
    return { ok: false, status: 403, error: 'Sample demo meet cannot be modified.' };
  }

  return withVaultLock(`public_meet:${cleanSlug}`, async () => {
    const existing = await loadTenantVaultAsync<StoredPublicMeetDocument | null>(
      `public_meet:${cleanSlug}`,
      null
    );
    if (!existing) {
      return { ok: false, status: 404, error: 'Public meet not found.' };
    }

    if (!existing.ownerTeamId) {
      return { ok: false, status: 403, error: 'This meet has no owning team.' };
    }

    const teamDoc = await loadTeamDocRaw(existing.ownerTeamId);
    if (!teamDoc || !isActiveCoachingStaff(teamDoc, params.callerSid)) {
      return {
        ok: false,
        status: 403,
        error: 'Active coaching staff permissions required to update live meet status.',
      };
    }

    const nextDelay =
      typeof params.meetDelayMinutes === 'number' && Number.isFinite(params.meetDelayMinutes)
        ? Math.max(0, Math.min(240, Math.round(params.meetDelayMinutes)))
        : existing.meetDelayMinutes;

    const nextNowOnTrack =
      params.nowOnTrackLabel !== undefined
        ? sanitizeOptionalText(params.nowOnTrackLabel, 120)
        : existing.nowOnTrackLabel;

    const nextFirstCall =
      params.firstCallLabel !== undefined
        ? sanitizeOptionalText(params.firstCallLabel, 120)
        : existing.firstCallLabel;

    const updatedRaw: PublicMeetProgramPayload = {
      ...existing,
      meetDelayMinutes: nextDelay,
      nowOnTrackLabel: nextNowOnTrack,
      firstCallLabel: nextFirstCall,
      updatedAt: new Date().toISOString(),
    };

    const projectedStored = projectPublicMeetCompanionPayload(updatedRaw, {
      includePassCodes: true,
    });
    const storedDoc: StoredPublicMeetDocument = {
      ...projectedStored,
      ownerTeamId: existing.ownerTeamId,
      ...(existing.invitedTeamIds?.length ? { invitedTeamIds: existing.invitedTeamIds } : {}),
      publishedBySid: existing.publishedBySid,
      ...(existing.timerPulseTokenHash
        ? { timerPulseTokenHash: existing.timerPulseTokenHash }
        : {}),
    };

    await saveTenantVaultAsync(`public_meet:${cleanSlug}`, storedDoc);

    await appendAuditLogAsync({
      teamId: existing.ownerTeamId,
      actorSid: params.callerSid,
      action: 'PUBLIC_MEET_STATUS_UPDATED',
      targetId: cleanSlug,
      metadata: {
        meetDelayMinutes: projectedStored.meetDelayMinutes,
        nowOnTrackLabel: projectedStored.nowOnTrackLabel,
        firstCallLabel: projectedStored.firstCallLabel,
      },
    });

    return {
      ok: true,
      meet: projectPublicMeetCompanionPayload(storedDoc),
    };
  });
}

function mergeRawEvtNonDestructively(
  base: PublicMeetProgramPayload,
  rawEvtText: string
): PublicMeetProgramPayload {
  const parsedEvt = parseUniversalMeetProgram(rawEvtText, {
    slug: base.slug,
    meetTitle: base.meetTitle,
    meetDate: base.meetDate,
    sourceKind: base.sourceKind,
  });
  if (parsedEvt.heats.length === 0) return base;

  const existingByKey = new Map<string, PublicMeetHeatGroup>();
  for (const h of base.heats) {
    existingByKey.set(h.heatKey, {
      ...h,
      participants: h.participants.map((p) => ({
        ...p,
        ...(p.coachSplits ? { coachSplits: [...p.coachSplits] } : {}),
      })),
    });
  }

  for (const incomingHeat of parsedEvt.heats) {
    const cur = existingByKey.get(incomingHeat.heatKey);
    if (!cur) {
      existingByKey.set(incomingHeat.heatKey, incomingHeat);
    } else {
      // Preserve existing official results & coach splits for already-listed athletes
      for (const incP of incomingHeat.participants) {
        const exists = cur.participants.some(
          (p) =>
            (incP.bibNumber && p.bibNumber && p.bibNumber === incP.bibNumber) ||
            (normalizeNameMatchKey(p.athleteName) === normalizeNameMatchKey(incP.athleteName) &&
              normalizeSchoolMatchKey(p.schoolName) === normalizeSchoolMatchKey(incP.schoolName))
        );
        if (!exists) {
          cur.participants.push(incP);
        }
      }
    }
  }

  const mergedHeats = Array.from(existingByKey.values());
  const schoolSet = new Set<string>();
  let totalParticipants = 0;
  for (const h of mergedHeats) {
    for (const p of h.participants) {
      schoolSet.add(p.schoolName);
      totalParticipants += 1;
    }
  }

  return {
    ...base,
    heats: mergedHeats,
    schools: Array.from(schoolSet).sort((a, b) => a.localeCompare(b)),
    participantCount: totalParticipants,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Ingests live FinishLynx `.lif` results, updated `lynx.evt` heats, rolling status,
 * or stadium thermal/weather updates via either authenticated host coaching staff OR
 * a timing-safe SHA-256 `X-MeetReady-Timer-Token` header.
 */
export async function applyPublicMeetTimerPulse(params: {
  callerSid?: string;
  timerToken?: string;
  slug: string;
  rawLifText?: string;
  rawEvtText?: string;
  meetDelayMinutes?: number;
  nowOnTrackLabel?: string;
  firstCallLabel?: string;
  scoringFormat?: PublicMeetScoringFormat;
  weatherStatus?: {
    tempF?: number;
    dewPointF?: number;
    windMps?: number;
    lightningActive?: boolean;
    lightningHoldUntilIso?: string;
  };
}): Promise<{
  ok: boolean;
  status?: number;
  meet?: PublicMeetProgramPayload;
  mergedRowsCount?: number;
  error?: string;
}> {
  const cleanSlug = sanitizePublicMeetSlug(params.slug);
  if (!cleanSlug) {
    return { ok: false, status: 400, error: 'Valid meet slug is required.' };
  }
  if (cleanSlug === SAMPLE_MEET_SLUG) {
    return { ok: false, status: 403, error: 'Sample demo meet cannot be modified.' };
  }

  return withVaultLock(`public_meet:${cleanSlug}`, async () => {
    const existing = await loadTenantVaultAsync<StoredPublicMeetDocument | null>(
      `public_meet:${cleanSlug}`,
      null
    );
    if (!existing) {
      return { ok: false, status: 404, error: 'Public meet not found.' };
    }

    const auth = await authorizeMeetOperator({
      existing,
      callerSid: params.callerSid,
      timerToken: params.timerToken,
    });
    if (!auth.ok) {
      return { ok: false, status: auth.status || 403, error: auth.error };
    }

    let working = projectPublicMeetCompanionPayload(existing, { includePassCodes: true });
    let mergedRowsCount = 0;

    if (typeof params.rawEvtText === 'string' && params.rawEvtText.trim()) {
      working = mergeRawEvtNonDestructively(working, params.rawEvtText.trim());
    }

    if (typeof params.rawLifText === 'string' && params.rawLifText.trim()) {
      const parsedLif = parseFinishLynxLif(params.rawLifText);
      if (parsedLif.rows.length > 0) {
        working = mergeFinishLynxLifIntoMeet(working, parsedLif);
        mergedRowsCount = parsedLif.rows.length;
      }
    }

    if (typeof params.meetDelayMinutes === 'number' && Number.isFinite(params.meetDelayMinutes)) {
      working.meetDelayMinutes = Math.max(0, Math.min(240, Math.round(params.meetDelayMinutes)));
    }

    if (params.nowOnTrackLabel !== undefined) {
      const cleanNow = sanitizeOptionalText(params.nowOnTrackLabel, 120);
      if (cleanNow) working.nowOnTrackLabel = cleanNow;
    }

    if (params.firstCallLabel !== undefined) {
      const cleanFirst = sanitizeOptionalText(params.firstCallLabel, 120);
      if (cleanFirst) working.firstCallLabel = cleanFirst;
    }

    const nextScoringFormat = sanitizeScoringFormat(params.scoringFormat);
    if (nextScoringFormat) {
      working.scoringFormat = nextScoringFormat;
    }

    if (params.weatherStatus && typeof params.weatherStatus === 'object') {
      const prevWeather = working.weatherStatus;
      const tempF =
        sanitizeOptionalFiniteNumber(params.weatherStatus.tempF, -40, 140, 1) ??
        prevWeather?.tempF;
      const dewPointF =
        sanitizeOptionalFiniteNumber(params.weatherStatus.dewPointF, -40, 110, 1) ??
        prevWeather?.dewPointF;
      const windMps =
        sanitizeOptionalFiniteNumber(params.weatherStatus.windMps, -20, 20, 1) ??
        prevWeather?.windMps;
      const evaluated = evaluateStadiumThermalAndWind({
        ...(tempF !== undefined ? { tempF } : {}),
        ...(dewPointF !== undefined ? { dewPointF } : {}),
        ...(windMps !== undefined ? { windMps } : {}),
      });
      const lightningActive =
        typeof params.weatherStatus.lightningActive === 'boolean'
          ? params.weatherStatus.lightningActive
          : prevWeather?.lightningActive;
      let lightningHoldUntilIso = sanitizeOptionalText(
        params.weatherStatus.lightningHoldUntilIso,
        40
      );
      if (lightningActive === true && !lightningHoldUntilIso) {
        lightningHoldUntilIso = new Date(Date.now() + 30 * 60_000).toISOString();
      } else if (lightningActive === false) {
        lightningHoldUntilIso = undefined;
      }

      working.weatherStatus = {
        ...(evaluated.tempF !== undefined ? { tempF: evaluated.tempF } : {}),
        ...(evaluated.dewPointF !== undefined ? { dewPointF: evaluated.dewPointF } : {}),
        ...(evaluated.windMps !== undefined ? { windMps: evaluated.windMps } : {}),
        ...(evaluated.thermalSum !== undefined ? { thermalSum: evaluated.thermalSum } : {}),
        thermalAdvisory: evaluated.thermalAdvisory,
        ...(lightningActive !== undefined ? { lightningActive } : {}),
        ...(lightningHoldUntilIso ? { lightningHoldUntilIso } : {}),
        updatedAt: new Date().toISOString(),
      };
    }

    working.updatedAt = new Date().toISOString();
    working.scoreboard = computeMeetTeamScoreboard(working, working.scoringFormat);

    const projectedStored = projectPublicMeetCompanionPayload(working, {
      includePassCodes: true,
    });
    const storedDoc: StoredPublicMeetDocument = {
      ...projectedStored,
      ownerTeamId: existing.ownerTeamId,
      ...(existing.invitedTeamIds?.length ? { invitedTeamIds: existing.invitedTeamIds } : {}),
      publishedBySid: existing.publishedBySid,
      ...(existing.timerPulseTokenHash
        ? { timerPulseTokenHash: existing.timerPulseTokenHash }
        : {}),
    };

    await saveTenantVaultAsync(`public_meet:${cleanSlug}`, storedDoc);

    if (existing.ownerTeamId) {
      await appendAuditLogAsync({
        teamId: existing.ownerTeamId,
        actorSid: auth.actorSid || 'timer_pulse_bridge',
        action: 'PUBLIC_MEET_TIMER_PULSE',
        targetId: cleanSlug,
        metadata: {
          viaToken: Boolean(auth.viaToken),
          mergedRowsCount,
          hasWeatherUpdate: Boolean(params.weatherStatus),
          meetDelayMinutes: projectedStored.meetDelayMinutes,
        },
      });
    }

    return {
      ok: true,
      meet: projectPublicMeetCompanionPayload(storedDoc),
      mergedRowsCount,
    };
  });
}

/**
 * Allows ANY authenticated MeetReady coach (host OR visiting school coach) to attach
 * NFHS slower-tenth `COACH_HAND_TIMED` lap splits underneath matching heat participants.
 *
 * IMMUTABLE FAT INVARIANT: Never modifies `officialResult`, `officialTimeSecs`, `place`,
 * `placeNumeric`, or `timingProvenance` on any participant!
 */
export async function submitPublicMeetCoachSplits(params: {
  callerSid: string;
  slug: string;
  eventCode: string;
  heatOrFlightNumber: number;
  splits: Array<{
    participantId: string;
    lapSplitsSecs: number[];
    totalSecs: number;
  }>;
}): Promise<{
  ok: boolean;
  status?: number;
  meet?: PublicMeetProgramPayload;
  attachedCount?: number;
  error?: string;
}> {
  const cleanSlug = sanitizePublicMeetSlug(params.slug);
  if (!cleanSlug) {
    return { ok: false, status: 400, error: 'Valid meet slug is required.' };
  }
  if (cleanSlug === SAMPLE_MEET_SLUG) {
    return { ok: false, status: 403, error: 'Sample demo meet cannot be modified.' };
  }

  const callerSid = String(params.callerSid || '').trim();
  if (!callerSid) {
    return { ok: false, status: 401, error: 'Coach authentication required.' };
  }

  // Load all active coaching teams for caller; authorization against the target meet's
  // host team, invited teams, or participating schools is verified inside the meet lock.
  const callerTeams = await loadTeamDocsForCaller(callerSid);
  const activeCoachingTeams = callerTeams.filter((doc) => isActiveCoachingStaff(doc, callerSid));

  if (activeCoachingTeams.length === 0) {
    return {
      ok: false,
      status: 403,
      error: 'Active coaching staff role on a MeetReady team is required to attach coach splits.',
    };
  }

  const splitsInput = Array.isArray(params.splits) ? params.splits : [];
  if (splitsInput.length === 0 || splitsInput.length > 50) {
    return {
      ok: false,
      status: 400,
      error: 'Provide between 1 and 50 participant split entries.',
    };
  }

  const reqEventCode = sanitizeOptionalText(params.eventCode, 32) || '';
  const reqHeatNum = sanitizeOptionalPositiveInt(params.heatOrFlightNumber, 1, 200) || 1;

  return withVaultLock(`public_meet:${cleanSlug}`, async () => {
    const existing = await loadTenantVaultAsync<StoredPublicMeetDocument | null>(
      `public_meet:${cleanSlug}`,
      null
    );
    if (!existing) {
      return { ok: false, status: 404, error: 'Public meet not found.' };
    }

    const authorizedCoachTeam =
      activeCoachingTeams.find(
        (doc) => Boolean(existing.ownerTeamId) && doc.brand.teamId === existing.ownerTeamId
      ) ||
      activeCoachingTeams.find(
        (doc) =>
          Array.isArray(existing.invitedTeamIds) &&
          existing.invitedTeamIds.includes(doc.brand.teamId)
      ) ||
      activeCoachingTeams.find((doc) =>
        isParticipatingSchoolMatch(existing.schools, existing.hostTeamName, doc.brand)
      ) ||
      null;

    if (!authorizedCoachTeam) {
      return {
        ok: false,
        status: 403,
        error:
          'Only coaches of the host team or a participating/invited team on this meet may attach coach splits.',
      };
    }

    const coachMembership =
      (authorizedCoachTeam.memberships || []).find(
        (m) => m.userSid === callerSid && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
      ) || null;
    const coachNameClean = stripEmailsFromPublicLabel(
      sanitizeOptionalText(coachMembership?.invitedName, 40) || 'Coach'
    );
    const schoolLabelClean = stripEmailsFromPublicLabel(
      sanitizeOptionalText(
        authorizedCoachTeam.brand.shortName || authorizedCoachTeam.brand.name,
        40
      ) || 'Team'
    );
    const capturedByLabel = `${coachNameClean || 'Coach'} · ${schoolLabelClean}`.slice(0, 80);

    const working = projectPublicMeetCompanionPayload(existing, { includePassCodes: true });
    const nowIso = new Date().toISOString();
    let attachedCount = 0;

    for (const splitItem of splitsInput) {
      const pid = String(splitItem?.participantId || '').trim();
      const rawTotal = Number(splitItem?.totalSecs);
      if (!pid || !Number.isFinite(rawTotal) || rawTotal <= 0 || rawTotal > 86400) continue;

      const rawLaps = Array.isArray(splitItem.lapSplitsSecs) ? splitItem.lapSplitsSecs : [];
      const cleanLaps: number[] = [];
      for (const l of rawLaps) {
        const v = Number(l);
        if (Number.isFinite(v) && v > 0 && v <= 86400 && cleanLaps.length < 64) {
          cleanLaps.push(Math.round(v * 100) / 100);
        }
      }

      const roundedTotalSecs = roundHandTimeUpToSlowerTenth(rawTotal);
      const displayTotal = formatNfhsHandTimedDisplay(rawTotal);

      for (const heat of working.heats) {
        const participant = heat.participants.find((p) => p.id === pid);
        if (!participant) continue;

        const record: PublicMeetCapturedSplit = {
          participantId: participant.id,
          eventCode: reqEventCode || heat.eventCode,
          heatOrFlightNumber: reqHeatNum || heat.heatOrFlightNumber,
          lapSplitsSecs: cleanLaps,
          totalSecs: roundedTotalSecs,
          displayTotal,
          capturedByLabel,
          timingProvenance: 'COACH_HAND_TIMED',
          capturedAt: nowIso,
        };

        const existingSplits = Array.isArray(participant.coachSplits)
          ? [...participant.coachSplits]
          : [];
        const dupIdx = existingSplits.findIndex(
          (s) =>
            s.capturedByLabel === capturedByLabel &&
            s.eventCode.toLowerCase() === record.eventCode.toLowerCase() &&
            s.heatOrFlightNumber === record.heatOrFlightNumber
        );
        if (dupIdx !== -1) {
          existingSplits[dupIdx] = record;
        } else if (existingSplits.length < 25) {
          existingSplits.push(record);
        } else {
          existingSplits[existingSplits.length - 1] = record;
        }

        // IMMUTABLE FAT INVARIANT: Only attach coachSplits — never touch officialResult or place
        participant.coachSplits = existingSplits;
        attachedCount += 1;
        break;
      }
    }

    if (attachedCount === 0) {
      return {
        ok: false,
        status: 404,
        error: 'No matching participants found for the submitted splits.',
      };
    }

    working.updatedAt = nowIso;
    const projectedStored = projectPublicMeetCompanionPayload(working, {
      includePassCodes: true,
    });
    const storedDoc: StoredPublicMeetDocument = {
      ...projectedStored,
      ownerTeamId: existing.ownerTeamId,
      ...(existing.invitedTeamIds?.length ? { invitedTeamIds: existing.invitedTeamIds } : {}),
      publishedBySid: existing.publishedBySid,
      ...(existing.timerPulseTokenHash
        ? { timerPulseTokenHash: existing.timerPulseTokenHash }
        : {}),
    };

    await saveTenantVaultAsync(`public_meet:${cleanSlug}`, storedDoc);

    if (existing.ownerTeamId) {
      await appendAuditLogAsync({
        teamId: existing.ownerTeamId,
        actorSid: callerSid,
        action: 'PUBLIC_MEET_COACH_SPLITS_ATTACHED',
        targetId: cleanSlug,
        metadata: {
          attachedCount,
          coachTeamId: authorizedCoachTeam.brand.teamId,
          eventCode: reqEventCode,
          heatOrFlightNumber: reqHeatNum,
        },
      });
    }

    return {
      ok: true,
      meet: projectPublicMeetCompanionPayload(storedDoc),
      attachedCount,
    };
  });
}

function isVerticalFieldEventCode(eventCode: string): boolean {
  return /^(?:hj|pv|high\s*jump|pole\s*vault)$/i.test(String(eventCode || '').trim());
}

function getDefaultBarProgression(eventCode: string): number[] | undefined {
  const code = String(eventCode || '').trim().toUpperCase();
  if (code === 'HJ') {
    return [1.42, 1.47, 1.52, 1.57, 1.62, 1.67, 1.72, 1.77, 1.82];
  }
  if (code === 'PV') {
    return [2.44, 2.59, 2.74, 2.9, 3.05, 3.2, 3.35, 3.51];
  }
  return undefined;
}

function buildSampleDemoFieldPass(): PublicFieldOfficialPassPayload {
  const rawAthletes: FieldOfficialAthleteMarks[] = [
    {
      participantId: 'vc_25',
      athleteName: 'Priya Nair',
      schoolName: 'Northview HS',
      bibNumber: '381',
      order: 1,
      seedMark: '18-04.00',
      attempts: [
        { attemptNumber: 1, markMeters: 5.46, displayMark: '5.46m', windMps: 1.1 },
        { attemptNumber: 2, markMeters: 5.62, displayMark: '5.62m', windMps: 1.4 },
        { attemptNumber: 3, isFoul: true },
      ],
    },
    {
      participantId: 'vc_26',
      athleteName: 'Elena Ruiz',
      schoolName: 'Lincoln HS',
      bibNumber: '282',
      order: 2,
      seedMark: '17-10.50',
      attempts: [
        { attemptNumber: 1, markMeters: 5.38, displayMark: '5.38m', windMps: 0.8 },
        { attemptNumber: 2, isPass: true },
        { attemptNumber: 3, markMeters: 5.49, displayMark: '5.49m', windMps: 1.2 },
      ],
    },
    {
      participantId: 'vc_27',
      athleteName: 'Ava Patel',
      schoolName: 'Willow Glen HS',
      bibNumber: '185',
      order: 3,
      seedMark: '17-07.25',
      attempts: [],
    },
    {
      participantId: 'vc_28',
      athleteName: 'Nadia Gomez',
      schoolName: 'Oak Grove HS',
      bibNumber: '488',
      order: 4,
      seedMark: '17-02.00',
      attempts: [],
    },
  ];

  return {
    passCode: SAMPLE_FIELD_PASS_CODE,
    meetSlug: SAMPLE_MEET_SLUG,
    meetTitle: 'Valley Classic Invitational',
    meetDate: '2026-04-18',
    eventCode: 'LJ',
    eventLabel: 'Long Jump',
    division: 'Varsity',
    flightNumber: 1,
    isVertical: false,
    requirePin: false,
    athletes: rankFieldOfficialMarks(rawAthletes, false),
    updatedAt: '2026-04-18T16:45:00.000Z',
  };
}

function projectFieldOfficialPassPayload(
  doc: StoredFieldOfficialPassDocument
): PublicFieldOfficialPassPayload {
  const {
    ownerTeamId: _dropOwner,
    pinHash: _dropPinHash,
    createdBySid: _dropCreator,
    ...clean
  } = doc;
  return {
    passCode: sanitizeFieldPassCode(clean.passCode),
    meetSlug: sanitizePublicMeetSlug(clean.meetSlug),
    meetTitle: sanitizeOptionalText(clean.meetTitle, 120) || 'Track & Field Meet',
    meetDate: sanitizeOptionalText(clean.meetDate, 10) || new Date().toISOString().slice(0, 10),
    eventCode: sanitizeOptionalText(clean.eventCode, 32) || 'LJ',
    eventLabel: sanitizeOptionalText(clean.eventLabel, 64) || 'Field Event',
    division: sanitizeOptionalText(clean.division, 32) || 'Varsity',
    flightNumber: Math.max(1, Math.round(clean.flightNumber || 1)),
    isVertical: clean.isVertical === true,
    requirePin: clean.requirePin === true,
    ...(Array.isArray(clean.barProgressionMeters) && clean.barProgressionMeters.length > 0
      ? { barProgressionMeters: clean.barProgressionMeters }
      : {}),
    athletes: Array.isArray(clean.athletes) ? clean.athletes : [],
    updatedAt: sanitizeOptionalText(clean.updatedAt, 40) || new Date().toISOString(),
  };
}

function sanitizeFieldAttempts(
  rawAttempts: unknown,
  isVertical: boolean
): FieldOfficialAttemptRecord[] {
  if (!Array.isArray(rawAttempts)) return [];
  const out: FieldOfficialAttemptRecord[] = [];
  for (let i = 0; i < rawAttempts.length && out.length < 36; i += 1) {
    const item = rawAttempts[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const aObj = item as Record<string, unknown>;
    const attemptNumber = sanitizeOptionalPositiveInt(aObj.attemptNumber, 1, 36) ?? out.length + 1;
    const markMeters = sanitizeOptionalFiniteNumber(aObj.markMeters, 0.01, 200, 3);
    const displayMark = sanitizeOptionalText(aObj.displayMark, 24);
    const windMps = sanitizeOptionalFiniteNumber(aObj.windMps, -20, 20, 1);
    const isFoul = aObj.isFoul === true;
    const isPass = aObj.isPass === true;
    const barHeightMeters = sanitizeOptionalFiniteNumber(aObj.barHeightMeters, 0.5, 10, 3);
    const rawOutcome = sanitizeOptionalText(aObj.outcome, 12)?.toUpperCase();
    const outcome: 'CLEAR' | 'MISS' | 'PASS' | undefined =
      rawOutcome === 'CLEAR' || rawOutcome === 'MISS' || rawOutcome === 'PASS'
        ? rawOutcome
        : undefined;

    out.push({
      attemptNumber,
      ...(markMeters !== undefined ? { markMeters } : {}),
      ...(displayMark ? { displayMark } : {}),
      ...(!isVertical && windMps !== undefined ? { windMps } : {}),
      ...(isFoul ? { isFoul: true } : {}),
      ...(isPass ? { isPass: true } : {}),
      ...(isVertical && barHeightMeters !== undefined ? { barHeightMeters } : {}),
      ...(isVertical && outcome ? { outcome } : {}),
    });
  }
  return out;
}

/**
 * Creates a Zero-Login Volunteer Field-Official Pass for a field flight on a published meet.
 */
export async function createPublicFieldOfficialPass(params: {
  callerSid?: string;
  timerToken?: string;
  slug: string;
  heatKey: string;
  pin?: string;
  officialName?: string;
  expiresAt?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  passCode?: string;
  pass?: PublicFieldOfficialPassPayload;
  error?: string;
}> {
  const cleanSlug = sanitizePublicMeetSlug(params.slug);
  if (!cleanSlug) {
    return { ok: false, status: 400, error: 'Valid meet slug is required.' };
  }
  if (cleanSlug === SAMPLE_MEET_SLUG) {
    return { ok: false, status: 403, error: 'Use DEMO-LJ-F1 for the sample demo meet.' };
  }

  const cleanHeatKey = sanitizeOptionalText(params.heatKey, 80);
  if (!cleanHeatKey) {
    return { ok: false, status: 400, error: 'heatKey is required.' };
  }

  const cleanPin = typeof params.pin === 'string' ? params.pin.trim() : '';
  if (cleanPin && !/^[a-zA-Z0-9]{4,8}$/.test(cleanPin)) {
    return {
      ok: false,
      status: 400,
      error: 'Optional official PIN must be 4 to 8 letters or digits.',
    };
  }
  const cleanOfficialName = sanitizeOptionalText(params.officialName, 80);
  const cleanExpiresAt = sanitizeOptionalText(params.expiresAt, 40);

  return withVaultLock(`public_meet:${cleanSlug}`, async () => {
    const existing = await loadTenantVaultAsync<StoredPublicMeetDocument | null>(
      `public_meet:${cleanSlug}`,
      null
    );
    if (!existing) {
      return { ok: false, status: 404, error: 'Public meet not found.' };
    }

    const auth = await authorizeMeetOperator({
      existing,
      callerSid: params.callerSid,
      timerToken: params.timerToken,
    });
    if (!auth.ok) {
      return { ok: false, status: auth.status || 403, error: auth.error };
    }

    const targetHeat = existing.heats.find((h) => h.heatKey === cleanHeatKey);
    if (!targetHeat) {
      return { ok: false, status: 404, error: 'Flight or heat not found in meet program.' };
    }

    const isVertical = isVerticalFieldEventCode(targetHeat.eventCode);
    const prefix =
      targetHeat.eventCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3) || 'FLD';
    // 96-bit CSPRNG token (24 hex chars) kept within sanitizeFieldPassCode's 32-char ceiling
    const entropyToken = crypto.randomBytes(12).toString('hex').toUpperCase();
    const candidateHead = `${prefix}-F${targetHeat.heatOrFlightNumber}-`;
    const rawPassCode =
      candidateHead.length + entropyToken.length <= 32
        ? `${candidateHead}${entropyToken}`
        : `FP-${entropyToken}`;
    const passCode = sanitizeFieldPassCode(rawPassCode);
    const nowIso = new Date().toISOString();

    const athletes: FieldOfficialAthleteMarks[] = targetHeat.participants.map((p, idx) => ({
      participantId: p.id,
      athleteName: p.athleteName,
      schoolName: p.schoolName,
      ...(p.bibNumber ? { bibNumber: p.bibNumber } : {}),
      order: p.order ?? idx + 1,
      ...(p.seedMark ? { seedMark: p.seedMark } : {}),
      attempts: [],
    }));

    const barProgressionMeters = isVertical
      ? getDefaultBarProgression(targetHeat.eventCode)
      : undefined;

    const passDoc: StoredFieldOfficialPassDocument = {
      passCode,
      meetSlug: cleanSlug,
      meetTitle: existing.meetTitle,
      meetDate: existing.meetDate,
      eventCode: targetHeat.eventCode,
      eventLabel: targetHeat.eventLabel,
      division: targetHeat.division,
      flightNumber: targetHeat.heatOrFlightNumber,
      isVertical,
      requirePin: Boolean(cleanPin),
      ...(cleanPin ? { pinHash: hashToken(cleanPin) } : {}),
      ...(cleanOfficialName ? { officialName: cleanOfficialName } : {}),
      ...(cleanExpiresAt ? { expiresAt: cleanExpiresAt } : {}),
      ...(barProgressionMeters ? { barProgressionMeters } : {}),
      athletes,
      updatedAt: nowIso,
      ownerTeamId: existing.ownerTeamId,
      createdBySid: auth.actorSid,
    };

    await saveTenantVaultAsync(`public_field_pass:${passCode}`, passDoc);

    const summary: PublicFieldOfficialPassSummary & {
      passId: string;
      status: 'ACTIVE';
      officialName?: string;
      expiresAt?: string;
    } = {
      passId: deriveOpaqueFieldPassId(passCode),
      passCode,
      eventCode: passDoc.eventCode,
      eventLabel: passDoc.eventLabel,
      division: passDoc.division,
      flightNumber: passDoc.flightNumber,
      isVertical: passDoc.isVertical,
      requirePin: passDoc.requirePin,
      athleteCount: athletes.length,
      markedCount: 0,
      status: 'ACTIVE',
      ...(cleanOfficialName ? { officialName: cleanOfficialName } : {}),
      ...(cleanExpiresAt ? { expiresAt: cleanExpiresAt } : {}),
      updatedAt: nowIso,
    };

    const nextPasses = [
      ...(existing.activeFieldPasses || []).filter((fp) => fp.passCode !== passCode),
      summary,
    ];
    const updatedMeetStored = projectPublicMeetCompanionPayload(
      {
        ...existing,
        activeFieldPasses: nextPasses,
        updatedAt: nowIso,
      },
      { includePassCodes: true }
    );
    await saveTenantVaultAsync(`public_meet:${cleanSlug}`, {
      ...updatedMeetStored,
      ownerTeamId: existing.ownerTeamId,
      ...(existing.invitedTeamIds?.length ? { invitedTeamIds: existing.invitedTeamIds } : {}),
      publishedBySid: existing.publishedBySid,
      ...(existing.timerPulseTokenHash
        ? { timerPulseTokenHash: existing.timerPulseTokenHash }
        : {}),
    });

    if (existing.ownerTeamId) {
      await appendAuditLogAsync({
        teamId: existing.ownerTeamId,
        actorSid: auth.actorSid || 'timer_pulse_bridge',
        action: 'PUBLIC_FIELD_PASS_CREATED',
        targetId: deriveOpaqueFieldPassId(passCode),
        metadata: {
          meetSlug: cleanSlug,
          eventCode: passDoc.eventCode,
          flightNumber: passDoc.flightNumber,
          requirePin: passDoc.requirePin,
        },
      });
    }

    return {
      ok: true,
      passCode,
      pass: projectFieldOfficialPassPayload(passDoc),
    };
  });
}

/**
 * Authenticated host-coach / timer-operator listing of active field-official passes,
 * including raw passCode values for distribution to volunteer officials.
 */
export async function listPublicFieldOfficialPasses(params: {
  callerSid?: string;
  timerToken?: string;
  slug: string;
}): Promise<{
  ok: boolean;
  status?: number;
  passes?: PublicFieldOfficialPassSummary[];
  error?: string;
}> {
  const cleanSlug = sanitizePublicMeetSlug(params.slug);
  if (!cleanSlug) {
    return { ok: false, status: 400, error: 'Valid meet slug is required.' };
  }
  const existing = await loadTenantVaultAsync<StoredPublicMeetDocument | null>(
    `public_meet:${cleanSlug}`,
    null
  );
  if (!existing) {
    return { ok: false, status: 404, error: 'Public meet not found.' };
  }
  const auth = await authorizeMeetOperator({
    existing,
    callerSid: params.callerSid,
    timerToken: params.timerToken,
  });
  if (!auth.ok) {
    return { ok: false, status: auth.status || 403, error: auth.error };
  }
  const projected = projectActiveFieldPassesAllowlist(existing.activeFieldPasses, true) || [];
  return { ok: true, passes: projected };
}

/**
 * Loads a Zero-Login Field-Official Pass by passCode, enforcing optional PIN gate.
 */
export async function getPublicFieldOfficialPass(params: {
  passCode: string;
  pin?: string;
}): Promise<{
  ok: boolean;
  requiresPin?: boolean;
  invalidPin?: boolean;
  pass?: PublicFieldOfficialPassPayload;
  status?: number;
  error?: string;
}> {
  const cleanCode = sanitizeFieldPassCode(params.passCode);
  if (!cleanCode) {
    return { ok: false, status: 400, error: 'Valid passCode is required.' };
  }

  if (cleanCode === SAMPLE_FIELD_PASS_CODE) {
    return {
      ok: true,
      requiresPin: false,
      pass: buildSampleDemoFieldPass(),
    };
  }

  const doc = await loadTenantVaultAsync<StoredFieldOfficialPassDocument | null>(
    `public_field_pass:${cleanCode}`,
    null
  );
  if (!doc) {
    return { ok: false, status: 404, error: 'Field official pass not found.' };
  }

  if (doc.requirePin && doc.pinHash) {
    const providedPin = typeof params.pin === 'string' ? params.pin.trim() : '';
    if (!providedPin) {
      return {
        ok: false,
        status: 401,
        requiresPin: true,
        error: 'Official PIN is required to access this flight sheet.',
      };
    }
    if (!timingSafeStringEqual(hashToken(providedPin), doc.pinHash)) {
      return {
        ok: false,
        status: 403,
        requiresPin: true,
        invalidPin: true,
        error: 'Invalid official PIN.',
      };
    }
  }

  return {
    ok: true,
    requiresPin: false,
    pass: projectFieldOfficialPassPayload(doc),
  };
}

/**
 * Saves volunteer field official marks, ranks via `rankFieldOfficialMarks`,
 * AND merges official best marks & places back onto the parent `/meet/:slug` flight
 * and recomputes the live team `scoreboard`!
 */
export async function submitPublicFieldOfficialMarks(params: {
  passCode: string;
  pin?: string;
  athletes: FieldOfficialAthleteMarks[];
}): Promise<{
  ok: boolean;
  requiresPin?: boolean;
  invalidPin?: boolean;
  pass?: PublicFieldOfficialPassPayload;
  meet?: PublicMeetProgramPayload;
  status?: number;
  error?: string;
}> {
  const cleanCode = sanitizeFieldPassCode(params.passCode);
  if (!cleanCode) {
    return { ok: false, status: 400, error: 'Valid passCode is required.' };
  }

  const incomingAthletes = Array.isArray(params.athletes) ? params.athletes : [];
  if (incomingAthletes.length === 0) {
    return { ok: false, status: 400, error: 'athletes array is required.' };
  }

  // Sample demo pass supports stateless interactive preview without mutating vault
  if (cleanCode === SAMPLE_FIELD_PASS_CODE) {
    const sample = buildSampleDemoFieldPass();
    const incomingById = new Map(incomingAthletes.map((a) => [a.participantId, a]));
    const updatedAthletes = sample.athletes.map((orig) => {
      const inc = incomingById.get(orig.participantId);
      if (!inc) return orig;
      return {
        ...orig,
        attempts: sanitizeFieldAttempts(inc.attempts, sample.isVertical),
        ...(typeof inc.checkedOutForTrack === 'boolean'
          ? { checkedOutForTrack: inc.checkedOutForTrack }
          : {}),
        ...(inc.checkedOutAtIso
          ? { checkedOutAtIso: sanitizeOptionalText(inc.checkedOutAtIso, 40) }
          : {}),
      };
    });
    const ranked = rankFieldOfficialMarks(updatedAthletes, sample.isVertical);
    return {
      ok: true,
      pass: {
        ...sample,
        athletes: ranked,
        updatedAt: new Date().toISOString(),
      },
    };
  }

  const passResult = await withVaultLock(`public_field_pass:${cleanCode}`, async () => {
    const doc = await loadTenantVaultAsync<StoredFieldOfficialPassDocument | null>(
      `public_field_pass:${cleanCode}`,
      null
    );
    if (!doc) {
      return { ok: false as const, status: 404, error: 'Field official pass not found.' };
    }

    if (doc.requirePin && doc.pinHash) {
      const providedPin = typeof params.pin === 'string' ? params.pin.trim() : '';
      if (!providedPin) {
        return {
          ok: false as const,
          status: 401,
          requiresPin: true,
          error: 'Official PIN is required to submit marks.',
        };
      }
      if (!timingSafeStringEqual(hashToken(providedPin), doc.pinHash)) {
        return {
          ok: false as const,
          status: 403,
          requiresPin: true,
          invalidPin: true,
          error: 'Invalid official PIN.',
        };
      }
    }

    const incomingById = new Map<string, FieldOfficialAthleteMarks>();
    for (const a of incomingAthletes) {
      if (a && typeof a.participantId === 'string') {
        incomingById.set(a.participantId, a);
      }
    }

    // Strict allowlist: only update marks/checkout for athletes already registered on this pass
    const mergedAthletes: FieldOfficialAthleteMarks[] = doc.athletes.map((orig) => {
      const inc = incomingById.get(orig.participantId);
      if (!inc) return orig;
      return {
        ...orig,
        attempts: sanitizeFieldAttempts(inc.attempts, doc.isVertical),
        ...(typeof inc.checkedOutForTrack === 'boolean'
          ? { checkedOutForTrack: inc.checkedOutForTrack }
          : {}),
        ...(inc.checkedOutAtIso
          ? { checkedOutAtIso: sanitizeOptionalText(inc.checkedOutAtIso, 40) }
          : {}),
      };
    });

    const ranked = rankFieldOfficialMarks(mergedAthletes, doc.isVertical);
    const nowIso = new Date().toISOString();
    const updatedDoc: StoredFieldOfficialPassDocument = {
      ...doc,
      athletes: ranked,
      updatedAt: nowIso,
    };

    await saveTenantVaultAsync(`public_field_pass:${cleanCode}`, updatedDoc);
    return {
      ok: true as const,
      updatedDoc,
      nowIso,
    };
  });

  if (!passResult.ok) {
    return passResult;
  }

  const { updatedDoc, nowIso } = passResult;
  const projectedPass = projectFieldOfficialPassPayload(updatedDoc);

  // Merge ranked official field marks back onto the parent `/meet/:slug` flight + recompute scoreboard
  let updatedParentMeet: PublicMeetProgramPayload | undefined;
  const parentSlug = sanitizePublicMeetSlug(updatedDoc.meetSlug);
  if (parentSlug && parentSlug !== SAMPLE_MEET_SLUG) {
    updatedParentMeet = await withVaultLock(`public_meet:${parentSlug}`, async () => {
      const meetDoc = await loadTenantVaultAsync<StoredPublicMeetDocument | null>(
        `public_meet:${parentSlug}`,
        null
      );
      if (!meetDoc) return undefined;

      const working = projectPublicMeetCompanionPayload(meetDoc, { includePassCodes: true });
      const rankedById = new Map(updatedDoc.athletes.map((a) => [a.participantId, a]));

      let matchedFlight = working.heats.find(
        (h) =>
          h.eventCode.toLowerCase() === updatedDoc.eventCode.toLowerCase() &&
          h.division.toLowerCase() === updatedDoc.division.toLowerCase() &&
          h.heatOrFlightNumber === updatedDoc.flightNumber &&
          h.isField
      );
      if (!matchedFlight) {
        matchedFlight = working.heats.find((h) =>
          h.participants.some((p) => rankedById.has(p.id))
        );
      }

      if (matchedFlight) {
        let anyScored = false;
        matchedFlight.participants = matchedFlight.participants.map((p) => {
          const rankedAth = rankedById.get(p.id);
          if (!rankedAth) return p;
          const hasMark = rankedAth.bestMarkMeters !== undefined;
          if (hasMark) anyScored = true;
          const formattedWind =
            !updatedDoc.isVertical && rankedAth.bestWindMps !== undefined
              ? formatWindMps(rankedAth.bestWindMps)
              : undefined;
          return {
            ...p,
            timingProvenance: 'OFFICIAL_FAT',
            ...(rankedAth.bestDisplayMark ? { officialResult: rankedAth.bestDisplayMark } : {}),
            ...(rankedAth.bestMarkMeters !== undefined
              ? { officialMarkMeters: rankedAth.bestMarkMeters }
              : {}),
            ...(rankedAth.place !== undefined
              ? { place: formatOrdinalPlace(rankedAth.place), placeNumeric: rankedAth.place }
              : {}),
            ...(formattedWind ? { wind: formattedWind } : {}),
          };
        });
        if (anyScored) {
          matchedFlight.isScoredOfficial = true;
        }
      }

      const markedCount = updatedDoc.athletes.filter(
        (a) => a.bestMarkMeters !== undefined || (a.attempts && a.attempts.length > 0)
      ).length;

      const summary: PublicFieldOfficialPassSummary & {
        passId: string;
        status: 'ACTIVE';
        officialName?: string;
        expiresAt?: string;
      } = {
        passId: deriveOpaqueFieldPassId(updatedDoc.passCode),
        passCode: updatedDoc.passCode,
        eventCode: updatedDoc.eventCode,
        eventLabel: updatedDoc.eventLabel,
        division: updatedDoc.division,
        flightNumber: updatedDoc.flightNumber,
        isVertical: updatedDoc.isVertical,
        requirePin: updatedDoc.requirePin,
        athleteCount: updatedDoc.athletes.length,
        markedCount,
        status: 'ACTIVE',
        ...(updatedDoc.officialName ? { officialName: updatedDoc.officialName } : {}),
        ...(updatedDoc.expiresAt ? { expiresAt: updatedDoc.expiresAt } : {}),
        updatedAt: nowIso,
      };

      working.activeFieldPasses = [
        ...(working.activeFieldPasses || []).filter((fp) => fp.passCode !== updatedDoc.passCode),
        summary,
      ];
      working.updatedAt = nowIso;
      working.scoreboard = computeMeetTeamScoreboard(working, working.scoringFormat);

      const projectedStoredMeet = projectPublicMeetCompanionPayload(working, {
        includePassCodes: true,
      });
      await saveTenantVaultAsync(`public_meet:${parentSlug}`, {
        ...projectedStoredMeet,
        ownerTeamId: meetDoc.ownerTeamId,
        ...(meetDoc.invitedTeamIds?.length ? { invitedTeamIds: meetDoc.invitedTeamIds } : {}),
        publishedBySid: meetDoc.publishedBySid,
        ...(meetDoc.timerPulseTokenHash
          ? { timerPulseTokenHash: meetDoc.timerPulseTokenHash }
          : {}),
      });

      return projectPublicMeetCompanionPayload(projectedStoredMeet);
    });
  }

  return {
    ok: true,
    pass: projectedPass,
    ...(updatedParentMeet ? { meet: updatedParentMeet } : {}),
  };
}

/**
 * Exports a Field-Official Pass as standard FieldLynx `.lff` / Hy-Tek MM8 results text.
 */
export async function exportPublicFieldOfficialLff(params: {
  passCode: string;
  pin?: string;
}): Promise<{
  ok: boolean;
  requiresPin?: boolean;
  invalidPin?: boolean;
  filename?: string;
  lffText?: string;
  status?: number;
  error?: string;
}> {
  const loaded = await getPublicFieldOfficialPass(params);
  if (!loaded.ok || !loaded.pass) {
    return {
      ok: false,
      status: loaded.status || 400,
      ...(loaded.requiresPin ? { requiresPin: true } : {}),
      ...(loaded.invalidPin ? { invalidPin: true } : {}),
      error: loaded.error || 'Unable to load field official pass.',
    };
  }

  const lffText = generateFieldLynxLffExport(loaded.pass);
  const slugPart = sanitizePublicMeetSlug(loaded.pass.meetSlug) || 'meet';
  const evPart = sanitizePublicMeetSlug(loaded.pass.eventCode) || 'field';
  const filename = `${slugPart}-${evPart}-f${loaded.pass.flightNumber}.lff`;

  return {
    ok: true,
    filename,
    lffText,
  };
}
