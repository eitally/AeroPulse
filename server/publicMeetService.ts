import crypto from 'node:crypto';
import type {
  PublicMeetHeatGroup,
  PublicMeetParticipantEntry,
  PublicMeetProgramPayload,
  PublicMeetTimingProvenance,
  TeamMembershipRecord,
} from '../src/types.ts';
import { resolveAthleteAgeTier } from '../src/physiology/ageAndComplianceEngine.ts';
import {
  buildSampleUniversalMeetProgram,
  groupPublicMeetEntriesIntoHeats,
  MAX_PUBLIC_MEET_PARTICIPANTS,
  parseUniversalMeetProgram,
  TIMING_PROVENANCE_NOTICE,
} from '../src/physiology/universalMeetParser.ts';
import { sanitizePublicMeetSlug } from '../src/utils/publicMeetRoute.ts';
import { isSafeHttpsUrl } from './securityUtils.ts';
import { loadTeamDocRaw, type StoredTeamDocument } from './teamStoreCore.ts';
import {
  appendAuditLogAsync,
  loadTenantVaultAsync,
  saveTenantVaultAsync,
  withVaultLock,
} from './tokenVault.ts';

const SAMPLE_MEET_SLUG = 'valley-classic-2026';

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

interface StoredPublicMeetDocument extends PublicMeetProgramPayload {
  ownerTeamId?: string;
  publishedBySid?: string;
}

function sanitizeOptionalText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed || undefined;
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

type PublicMeetGenderDivision = 'M' | 'F' | 'NONBINARY';

function sanitizeGenderDivision(raw: unknown): PublicMeetGenderDivision | undefined {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'M' || s === 'F' || s === 'NONBINARY') return s;
  return undefined;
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

function projectParticipantEntryAllowlist(
  raw: unknown,
  fallbackIdx: number
): PublicMeetParticipantEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const athleteName = sanitizeOptionalText(obj.athleteName, 80);
  const eventCode = sanitizeOptionalText(obj.eventCode, 32);
  if (!athleteName || !eventCode) return null;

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
  const place = sanitizeOptionalText(obj.place, 16);
  const wind = sanitizeOptionalText(obj.wind, 16);
  const eventStartTime = sanitizeOptionalText(obj.eventStartTime, 24);
  const checkInCallTime = sanitizeOptionalText(obj.checkInCallTime, 24);
  const isRelay = obj.isRelay === true;
  const relayTeamCode = sanitizeOptionalText(obj.relayTeamCode, 4)?.toUpperCase();
  const rawProv = sanitizeOptionalText(obj.timingProvenance, 24) as
    | PublicMeetTimingProvenance
    | undefined;
  const timingProvenance =
    rawProv && ALLOWED_TIMING_PROVENANCE.has(rawProv) ? rawProv : undefined;

  return {
    id: sanitizeOpaqueParticipantId(obj.id, fallbackIdx),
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
    ...(place ? { place } : {}),
    ...(wind ? { wind } : {}),
    ...(eventStartTime ? { eventStartTime } : {}),
    ...(checkInCallTime ? { checkInCallTime } : {}),
    ...(isRelay ? { isRelay: true } : {}),
    ...(relayTeamCode ? { relayTeamCode } : {}),
    ...(timingProvenance ? { timingProvenance } : {}),
  };
}

/**
 * Strict FERPA / COPPA / SafeSport directory allowlist serializer.
 * Copies ONLY public meet directory fields and strips any accidental PII, DOB, contact info,
 * bus/travel logistics, RSVPs, injury/RTP/clinical notes, weight/body-comp, Strava telemetry,
 * or internal joinCode / membershipId / userSid identifiers.
 */
export function projectPublicMeetCompanionPayload(
  raw: PublicMeetProgramPayload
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
    const eventStartTime =
      sanitizeOptionalText(hObj.eventStartTime, 24) || firstP.eventStartTime;
    const checkInCallTime =
      sanitizeOptionalText(hObj.checkInCallTime, 24) || firstP.checkInCallTime;

    heats.push({
      heatKey,
      eventCode,
      eventLabel,
      division,
      ...(genderDivision ? { genderDivision } : {}),
      isField,
      heatOrFlightNumber,
      ...(eventStartTime ? { eventStartTime } : {}),
      ...(checkInCallTime ? { checkInCallTime } : {}),
      participants: projectedParticipants,
    });
  }

  const schools = Array.from(schoolSet).sort((a, b) => a.localeCompare(b));

  return {
    slug,
    meetTitle,
    meetDate,
    ...(venueName ? { venueName } : {}),
    ...(venueAddress ? { venueAddress } : {}),
    ...(liveResultsUrl ? { liveResultsUrl } : {}),
    ...(timingCompanyName ? { timingCompanyName } : {}),
    ...(hostTeamName ? { hostTeamName } : {}),
    ...(visitingLogisticsNote ? { visitingLogisticsNote } : {}),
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

  const projected = projectPublicMeetCompanionPayload(basePayload);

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

    const storedDoc: StoredPublicMeetDocument = {
      ...projected,
      ownerTeamId: cleanTeamId,
      publishedBySid: params.callerSid,
    };
    await saveTenantVaultAsync(`public_meet:${slug}`, storedDoc);

    await appendAuditLogAsync({
      teamId: cleanTeamId,
      actorSid: params.callerSid,
      action: 'PUBLIC_MEET_COMPANION_PUBLISHED',
      targetId: slug,
      metadata: {
        meetTitle: projected.meetTitle,
        schoolCount: projected.schools.length,
        participantCount: projected.participantCount,
      },
    });

    return {
      ok: true,
      slug,
      meet: projected,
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

    const projected = projectPublicMeetCompanionPayload(updatedRaw);
    const storedDoc: StoredPublicMeetDocument = {
      ...projected,
      ownerTeamId: existing.ownerTeamId,
      publishedBySid: existing.publishedBySid,
    };

    await saveTenantVaultAsync(`public_meet:${cleanSlug}`, storedDoc);

    await appendAuditLogAsync({
      teamId: existing.ownerTeamId,
      actorSid: params.callerSid,
      action: 'PUBLIC_MEET_STATUS_UPDATED',
      targetId: cleanSlug,
      metadata: {
        meetDelayMinutes: projected.meetDelayMinutes,
        nowOnTrackLabel: projected.nowOnTrackLabel,
        firstCallLabel: projected.firstCallLabel,
      },
    });

    return {
      ok: true,
      meet: projected,
    };
  });
}
