import crypto from 'crypto';
import { escapeHtml, timingSafeStringEqual } from './securityUtils.ts';
import { validateCoppaAgeInput } from './coppaGuard.ts';
import { isYouthSafeguardedOrgType } from './safeguardingHelpers.ts';
import { resolveAthleteAgeTier } from '../src/physiology/ageAndComplianceEngine.ts';
import { normalizeAthleteMatchKey } from '../src/utils/athleticNetAndTfrrsEngine.ts';
import {
  appendAuditLogAsync,
  findTeamIdByCodeOrSlugInPostgresAsync,
  loadTenantVaultAsync,
  saveTenantVaultAsync,
  withTeamRowLock,
  withVaultLock,
} from './tokenVault.ts';
import {
  type ParsedBulkRosterRow,
  calibrateThresholdsFromSeedMark,
  generateTeamJoinCode,
  getOrgTypeSafeguardingDefaults,
  inferEventGroupFromSeedMark,
  normalizeCoachEventGroup,
  normalizeHexColor,
  parseBulkRosterCsvOrText,
  sanitizeTargetEventGroups,
  slugifyTeamName,
} from '../src/physiology/teamOnboardingEngine.ts';
import type { CoachLandingAttribution } from '../src/utils/attribution.ts';
import {
  EMAIL_DIRECTORY_KEY,
  TEAMS_DIRECTORY_KEY,
  addTeamToUserIndex,
  extractTeamIdFromConsentToken,
  hashToken,
  mintScopedParentConsentToken,
  canProgramWorkoutsRole,
  canManageTeamGovernanceRole,
  canViewSafeguardingMedicalRole,
  loadDirectory,
  loadTeamDocRaw,
  projectTeamSummaryForCaller,
  resolveLinkedChildMembershipIds,
  sanitizeDistrictName,
  sanitizeExternalSyncConfig,
  sanitizePracticeVenues,
  saveTeamDocRaw,
  teamDocVaultKey,
  userTeamsVaultKey,
  type EmailAccountDirectory,
  type StoredMembershipInternal,
  type StoredTeamDocument,
  type UserTeamsIndex,
} from './teamStoreCore.ts';
import {
  buildParentConsentEmailContent,
  buildTeamInviteEmailContent,
  filterUnsuppressedEmailsAsync,
  isResendConfigured,
  sendEmailBatchViaResend,
  sendEmailViaResend,
  withBoundedTimeout,
} from './teamEmailAndOtpService.ts';
import type {
  CoachDataSharingTier,
  CoachEventGroup,
  DistanceUnit,
  HistoricalSeasonRosterMember,
  PracticeVenueGeofence,
  TeamBrandConfig,
  TeamExternalSyncConfig,
  TeamInvitePreviewPayload,
  TeamMembershipRecord,
  TeamOrgType,
  TeamProgramDiscipline,
  TeamSeasonCode,
  TeamSeasonRecord,
  TeamSummaryWithRole,
} from '../src/types.ts';

function sanitizeProgramDiscipline(raw: unknown): TeamProgramDiscipline | undefined {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'CROSS_COUNTRY' || s === 'TRACK_FIELD' || s === 'XC_AND_TRACK') {
    return s;
  }
  return undefined;
}

export * from './teamStoreCore.ts';
export * from './teamEmailAndOtpService.ts';
export * from './teamWorkoutAndGovernanceService.ts';

const RASTER_LOGO_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;

function sanitizeRasterLogoDataUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 96_000) return undefined;
  return RASTER_LOGO_DATA_URL_RE.test(trimmed) ? trimmed : undefined;
}

export async function updateTeamMemberEmailsForUser(params: {
  callerSid?: string;
  oldEmail?: string;
  newEmail: string;
}): Promise<void> {
  const cleanNew = params.newEmail.trim().toLowerCase();
  const cleanOld = params.oldEmail?.trim().toLowerCase();
  if (!cleanNew) return;

  if (cleanOld && cleanOld !== cleanNew) {
    await withVaultLock(EMAIL_DIRECTORY_KEY, async () => {
      const emailDir = await loadTenantVaultAsync<EmailAccountDirectory>(EMAIL_DIRECTORY_KEY, {
        byEmail: {},
      });
      const existingEntry = emailDir.byEmail[cleanOld];
      if (existingEntry) {
        delete emailDir.byEmail[cleanOld];
        emailDir.byEmail[cleanNew] = {
          ...existingEntry,
          updatedAt: new Date().toISOString(),
        };
        await saveTenantVaultAsync(EMAIL_DIRECTORY_KEY, emailDir);
      }
    });
  }

  if (params.callerSid) {
    const callerSid = params.callerSid;
    const idx = await loadTenantVaultAsync<UserTeamsIndex>(userTeamsVaultKey(callerSid), {
      teamIds: [],
      updatedAt: new Date().toISOString(),
    });
    if (idx.email !== cleanNew) {
      idx.email = cleanNew;
      idx.updatedAt = new Date().toISOString();
      await saveTenantVaultAsync(userTeamsVaultKey(callerSid), idx);
    }
    for (const teamId of idx.teamIds) {
      await withTeamRowLock(teamId, async () => {
        const doc = await loadTeamDocRaw(teamId);
        if (!doc) return;
        let changed = false;
        for (const m of doc.memberships) {
          if (m.userSid === callerSid && m.status !== 'REVOKED') {
            m.invitedEmail = cleanNew;
            changed = true;
          }
        }
        if (changed) {
          doc.updatedAt = new Date().toISOString();
          await saveTeamDocRaw(teamId, doc);
        }
      });
    }
  }
}

/**
 * Seamlessly migrates any teams created or joined under a temporary pre-OAuth browser `sid`
 * onto a persistent identity `sid` when the user authenticates.
 */
export async function migrateAnonymousTeamsToSid(params: {
  oldSid?: string | null;
  newSid: string;
  athleteName?: string;
  stravaAthleteId?: string;
  email?: string;
}): Promise<void> {
  const { oldSid, newSid, athleteName, stravaAthleteId, email } = params;
  if (!oldSid || !newSid || oldSid === newSid) return;

  const oldIdx = await loadTenantVaultAsync<UserTeamsIndex>(userTeamsVaultKey(oldSid), {
    teamIds: [],
    updatedAt: '',
  });
  if (oldIdx.teamIds.length === 0) return;

  for (const teamId of oldIdx.teamIds) {
    const migrated = await withTeamRowLock(teamId, async () => {
      const doc = await loadTeamDocRaw(teamId);
      if (!doc) return false;
      let changed = false;
      for (const m of doc.memberships) {
        if (m.userSid === oldSid && m.status !== 'REVOKED') {
          m.userSid = newSid;
          if (stravaAthleteId) m.stravaAthleteId = stravaAthleteId;
          if (email && !m.invitedEmail) m.invitedEmail = email;
          if (
            athleteName &&
            (!m.invitedName ||
              m.invitedName === 'Team Athlete' ||
              m.invitedName.toLowerCase().startsWith('anonymous'))
          ) {
            m.invitedName = athleteName.slice(0, 64);
          }
          changed = true;
        }
      }
      if (changed) {
        doc.updatedAt = new Date().toISOString();
        await saveTeamDocRaw(teamId, doc);
      }
      return changed;
    });
    if (migrated) {
      await addTeamToUserIndex(newSid, teamId, athleteName || oldIdx.displayName, email || oldIdx.email);
    }
  }
}

/**
 * Seamlessly migrates any teams created or joined under a temporary pre-OAuth browser `sid`
 * onto the deterministic Strava identity `sid` when the user completes Strava OAuth.
 */
export async function migrateAnonymousTeamsToStravaSid(params: {
  oldSid?: string | null;
  stravaSid: string;
  athleteName?: string;
  stravaAthleteId?: string;
}): Promise<void> {
  return migrateAnonymousTeamsToSid({
    oldSid: params.oldSid,
    newSid: params.stravaSid,
    athleteName: params.athleteName,
    stravaAthleteId: params.stravaAthleteId,
  });
}

function sanitizeReferrerHost(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return undefined;
  try {
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    const host = parsed.hostname
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9.-]/g, '')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 80);
    return host || undefined;
  } catch {
    return undefined;
  }
}

export function sanitizeCoachAttribution(raw?: unknown): CoachLandingAttribution | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const input = raw as Record<string, unknown>;
  const cleanField = (key: string, maxLen: number): string | undefined => {
    const val = input[key];
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim().slice(0, maxLen);
    return trimmed || undefined;
  };
  const referrerHost = sanitizeReferrerHost(input.referrerHost);
  const out: CoachLandingAttribution = {
    ...(cleanField('utm_source', 80) ? { utm_source: cleanField('utm_source', 80) } : {}),
    ...(cleanField('utm_medium', 80) ? { utm_medium: cleanField('utm_medium', 80) } : {}),
    ...(cleanField('utm_campaign', 80) ? { utm_campaign: cleanField('utm_campaign', 80) } : {}),
    ...(cleanField('utm_content', 80) ? { utm_content: cleanField('utm_content', 80) } : {}),
    ...(cleanField('src', 80) ? { src: cleanField('src', 80) } : {}),
    ...(referrerHost ? { referrerHost } : {}),
    ...(cleanField('landing_path', 120) ? { landing_path: cleanField('landing_path', 120) } : {}),
    ...(cleanField('selfReportedChannel', 60)
      ? { selfReportedChannel: cleanField('selfReportedChannel', 60) }
      : {}),
    ...(cleanField('capturedAt', 40) ? { capturedAt: cleanField('capturedAt', 40) } : {}),
  };
  return Object.keys(out).length > 0 ? out : undefined;
}

export async function createTeamForCoach(params: {
  callerSid: string;
  originUrl: string;
  name: string;
  shortName?: string;
  mascotOrMotto?: string;
  districtName?: string;
  practiceVenues?: PracticeVenueGeofence[];
  orgType: TeamOrgType;
  primarySport?: 'Running' | 'Cycling' | 'Swimming' | 'Triathlon' | 'Hybrid';
  programDiscipline?: TeamProgramDiscipline;
  primaryHex?: string;
  secondaryHex?: string;
  logoDataUrl?: string;
  defaultSafeSportShield?: boolean;
  enableParentGuardianCc?: boolean;
  requirePhotoOptOutAlbumAttestation?: boolean;
  coachDisplayName?: string;
  coachEmail?: string;
  externalSync?: TeamExternalSyncConfig;
  attribution?: CoachLandingAttribution;
  coachEventGroups?: CoachEventGroup[];
}): Promise<TeamSummaryWithRole> {
  const dir = await loadDirectory();
  const orgType: TeamOrgType = params.orgType || 'HIGH_SCHOOL';
  const orgDefaults = getOrgTypeSafeguardingDefaults(orgType);

  const cleanName = String(params.name || '').trim().slice(0, 80) || 'Varsity Endurance';
  const cleanShort =
    String(params.shortName || '')
      .trim()
      .slice(0, 22) ||
    cleanName
      .split(/\s+/)
      .slice(0, 2)
      .join(' ')
      .toUpperCase()
      .slice(0, 14);

  let slug = slugifyTeamName(cleanName);
  if (dir.bySlug[slug]) {
    slug = `${slug}-${crypto.randomInt(10, 99)}`;
  }

  let joinCode = generateTeamJoinCode(cleanShort);
  if (dir.byJoinCode[joinCode]) {
    joinCode = generateTeamJoinCode(cleanShort, crypto.randomInt(10, 99));
  }

  const teamId = `tm_${crypto.randomBytes(8).toString('hex')}`;
  const nowIso = new Date().toISOString();

  // Safeguarding defaults automatically ON for High School unless explicitly overridden
  const defaultSafeSportShield =
    typeof params.defaultSafeSportShield === 'boolean'
      ? params.defaultSafeSportShield
      : orgDefaults.defaultSafeSportShield;
  const enableParentGuardianCc =
    typeof params.enableParentGuardianCc === 'boolean'
      ? params.enableParentGuardianCc
      : orgDefaults.enableParentGuardianCc;
  // AD safeguarding default: Youth/K-12 programs fail CLOSED on FERPA public photo album opt-out attestation
  const requirePhotoOptOutAlbumAttestation =
    typeof params.requirePhotoOptOutAlbumAttestation === 'boolean'
      ? params.requirePhotoOptOutAlbumAttestation
      : isYouthSafeguardedOrgType(orgType);

  const safeLogo = sanitizeRasterLogoDataUrl(params.logoDataUrl);

  const cleanDistrictName = sanitizeDistrictName(params.districtName);
  const cleanPracticeVenues = sanitizePracticeVenues(params.practiceVenues);

  const cleanProgramDiscipline = sanitizeProgramDiscipline(params.programDiscipline);

  const brand: TeamBrandConfig = {
    teamId,
    slug,
    joinCode,
    name: cleanName,
    shortName: cleanShort,
    mascotOrMotto: params.mascotOrMotto ? String(params.mascotOrMotto).trim().slice(0, 64) : undefined,
    ...(cleanDistrictName ? { districtName: cleanDistrictName } : {}),
    ...(cleanPracticeVenues.length > 0 ? { practiceVenues: cleanPracticeVenues } : {}),
    orgType,
    primarySport: params.primarySport || orgDefaults.defaultPrimarySport,
    ...(cleanProgramDiscipline ? { programDiscipline: cleanProgramDiscipline } : {}),
    logoDataUrl: safeLogo,
    primaryHex: normalizeHexColor(params.primaryHex || '#14532D', '#14532D'),
    secondaryHex: normalizeHexColor(params.secondaryHex || '#D97706', '#D97706'),
    defaultSafeSportShield,
    enableParentGuardianCc,
    requirePhotoOptOutAlbumAttestation,
    coachDisplayName:
      String(params.coachDisplayName || '').trim().slice(0, 48) || 'Head Coach',
    planTier: 'SANDBOX',
    ...(params.externalSync
      ? { externalSync: sanitizeExternalSyncConfig(params.externalSync) }
      : {}),
    createdAt: nowIso,
  };

  const cleanCoachEventGroups =
    sanitizeTargetEventGroups(params.coachEventGroups) ||
    (cleanProgramDiscipline === 'CROSS_COUNTRY' ? (['DISTANCE'] as CoachEventGroup[]) : undefined);
  const coachAttribution = sanitizeCoachAttribution(params.attribution);

  const coachMembership: StoredMembershipInternal = {
    membershipId: `mem_${crypto.randomBytes(6).toString('hex')}`,
    teamId,
    userSid: params.callerSid,
    role: 'HEAD_COACH',
    squadGroup: orgDefaults.defaultSquads[0] || 'Varsity',
    ...(cleanProgramDiscipline === 'CROSS_COUNTRY'
      ? { coachSpecialtyTitle: 'Head Cross Country Coach' }
      : {}),
    ...(cleanCoachEventGroups && cleanCoachEventGroups.length > 0
      ? { coachEventGroups: cleanCoachEventGroups }
      : {}),
    invitedName: brand.coachDisplayName,
    invitedEmail: params.coachEmail ? params.coachEmail.trim().toLowerCase() : undefined,
    isMinorU18: false,
    status: 'ACTIVE',
    invitedAt: nowIso,
    openedAt: nowIso,
    joinedAt: nowIso,
  };

  const doc: StoredTeamDocument = {
    brand,
    memberships: [coachMembership],
    broadcastWorkouts: [],
    ...(coachAttribution ? { coachAttribution } : {}),
    updatedAt: nowIso,
  };

  await withVaultLock(TEAMS_DIRECTORY_KEY, async () => {
    const latestDir = await loadDirectory();
    latestDir.bySlug[slug] = teamId;
    latestDir.byJoinCode[joinCode.toUpperCase()] = teamId;
    if (!latestDir.allTeamIds.includes(teamId)) latestDir.allTeamIds.push(teamId);
    await saveTeamDocRaw(teamId, doc);
    await saveTenantVaultAsync(TEAMS_DIRECTORY_KEY, latestDir);
  });
  await addTeamToUserIndex(
    params.callerSid,
    teamId,
    brand.coachDisplayName,
    params.coachEmail
  );
  await appendAuditLogAsync({
    teamId,
    actorSid: params.callerSid,
    action: 'TEAM_CREATED',
    targetId: teamId,
    metadata: { orgType, name: cleanName },
  });

  return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl)!;
}

export async function updateTeamBranding(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  updates: Partial<
    Pick<
      TeamBrandConfig,
      | 'name'
      | 'shortName'
      | 'mascotOrMotto'
      | 'districtName'
      | 'practiceVenues'
      | 'orgType'
      | 'primarySport'
      | 'programDiscipline'
      | 'logoDataUrl'
      | 'primaryHex'
      | 'secondaryHex'
      | 'defaultSafeSportShield'
      | 'enableParentGuardianCc'
      | 'requirePhotoOptOutAlbumAttestation'
      | 'coachDisplayName'
      | 'externalSync'
    >
  >;
}): Promise<TeamSummaryWithRole | null> {
  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(params.teamId),
      null
    );
    if (!doc) return null;

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (
      !callerMem ||
      (callerMem.role !== 'HEAD_COACH' &&
        callerMem.role !== 'ASSISTANT_COACH' &&
        callerMem.role !== 'ORG_ADMIN')
    ) {
      return null;
    }

    const u = params.updates;
    if (u.name) doc.brand.name = String(u.name).trim().slice(0, 80);
    if (u.shortName) doc.brand.shortName = String(u.shortName).trim().slice(0, 22);
    if (typeof u.mascotOrMotto === 'string') {
      doc.brand.mascotOrMotto = u.mascotOrMotto.trim().slice(0, 64) || undefined;
    }
    if (typeof u.districtName === 'string') {
      doc.brand.districtName = sanitizeDistrictName(u.districtName);
    }
    if (Array.isArray(u.practiceVenues)) {
      doc.brand.practiceVenues = sanitizePracticeVenues(u.practiceVenues);
    }
    if (u.orgType && callerMem.role === 'HEAD_COACH') doc.brand.orgType = u.orgType;
    if (u.primarySport) doc.brand.primarySport = u.primarySport;
    if (u.programDiscipline && (callerMem.role === 'HEAD_COACH' || callerMem.role === 'ORG_ADMIN')) {
      const cleanDisc = sanitizeProgramDiscipline(u.programDiscipline);
      if (cleanDisc) doc.brand.programDiscipline = cleanDisc;
    }
    if (u.primaryHex) doc.brand.primaryHex = normalizeHexColor(u.primaryHex, doc.brand.primaryHex);
    if (u.secondaryHex) {
      doc.brand.secondaryHex = normalizeHexColor(u.secondaryHex, doc.brand.secondaryHex);
    }
    if (typeof u.defaultSafeSportShield === 'boolean') {
      if (u.defaultSafeSportShield || callerMem.role === 'HEAD_COACH') {
        doc.brand.defaultSafeSportShield = u.defaultSafeSportShield;
      }
    }
    if (typeof u.enableParentGuardianCc === 'boolean') {
      if (u.enableParentGuardianCc || callerMem.role === 'HEAD_COACH') {
        doc.brand.enableParentGuardianCc = u.enableParentGuardianCc;
      }
    }
    if (
      typeof u.requirePhotoOptOutAlbumAttestation === 'boolean' &&
      (callerMem.role === 'HEAD_COACH' || callerMem.role === 'ORG_ADMIN')
    ) {
      doc.brand.requirePhotoOptOutAlbumAttestation = u.requirePhotoOptOutAlbumAttestation;
    }
    if (u.coachDisplayName && callerMem.role === 'HEAD_COACH') {
      doc.brand.coachDisplayName = String(u.coachDisplayName).trim().slice(0, 48);
    }
    if (u.externalSync) {
      doc.brand.externalSync = sanitizeExternalSyncConfig(u.externalSync, doc.brand.externalSync);
    }
    if (u.logoDataUrl === '') {
      doc.brand.logoDataUrl = undefined;
    } else {
      const sanitizedLogo = sanitizeRasterLogoDataUrl(u.logoDataUrl);
      if (sanitizedLogo) {
        doc.brand.logoDataUrl = sanitizedLogo;
      }
    }

    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);
    return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl);
  });
}

const INVITE_BATCH_CHUNK_SIZE = 100;

async function dispatchTeamInviteEmailsBatched(
  pendingEmails: Array<{
    membershipId: string;
    to: string;
    cc?: string;
    subject: string;
    html: string;
    text: string;
  }>
): Promise<{
  statusById: Map<string, TeamMembershipRecord['emailDeliveryStatus']>;
  emailedCount: number;
}> {
  const statusById = new Map<string, TeamMembershipRecord['emailDeliveryStatus']>();
  let emailedCount = 0;

  if (pendingEmails.length === 0) {
    return { statusById, emailedCount };
  }

  if (!isResendConfigured()) {
    for (const item of pendingEmails) {
      statusById.set(item.membershipId, 'READY_MANUAL_LINK');
    }
    return { statusById, emailedCount };
  }

  if (pendingEmails.length === 1) {
    const item = pendingEmails[0];
    const sendRes = await sendEmailViaResend({
      to: item.to,
      cc: item.cc,
      subject: item.subject,
      html: item.html,
      text: item.text,
    });
    statusById.set(item.membershipId, sendRes.status);
    if (sendRes.delivered) emailedCount += 1;
    return { statusById, emailedCount };
  }

  const allowedToSet = new Set(
    (await filterUnsuppressedEmailsAsync(pendingEmails.map((p) => p.to))).map((e) =>
      e.trim().toLowerCase()
    )
  );
  const eligible: typeof pendingEmails = [];
  for (const item of pendingEmails) {
    const normalizedTo = item.to.trim().toLowerCase();
    if (!allowedToSet.has(normalizedTo)) {
      statusById.set(item.membershipId, 'FAILED');
    } else {
      eligible.push(item);
    }
  }

  for (let i = 0; i < eligible.length; i += INVITE_BATCH_CHUNK_SIZE) {
    const chunk = eligible.slice(i, i + INVITE_BATCH_CHUNK_SIZE);
    const batchRes = await sendEmailBatchViaResend(
      chunk.map((item) => ({
        to: item.to,
        ...(item.cc ? { cc: item.cc } : {}),
        subject: item.subject,
        html: item.html,
        text: item.text,
      }))
    );
    const chunkSucceeded = batchRes.deliveredCount > 0 && batchRes.failedCount === 0;
    emailedCount += batchRes.deliveredCount;
    for (const item of chunk) {
      statusById.set(item.membershipId, chunkSucceeded ? 'SENT_RESEND' : 'FAILED');
    }
  }

  return { statusById, emailedCount };
}

export async function bulkCreateAndSendInvites(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  rawCsvOrText?: string;
  rows?: ParsedBulkRosterRow[];
  sendEmailsNow?: boolean;
}): Promise<{
  summary: TeamSummaryWithRole | null;
  addedCount: number;
  emailedCount: number;
  manualLinkCount: number;
  resendConfigured: boolean;
}> {
  const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
    teamDocVaultKey(params.teamId),
    null
  );
  if (!doc) {
    return {
      summary: null,
      addedCount: 0,
      emailedCount: 0,
      manualLinkCount: 0,
      resendConfigured: isResendConfigured(),
    };
  }

  const callerMem = doc.memberships.find(
    (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
  );
  if (
    !callerMem ||
    (callerMem.role !== 'HEAD_COACH' && callerMem.role !== 'ASSISTANT_COACH')
  ) {
    return {
      summary: null,
      addedCount: 0,
      emailedCount: 0,
      manualLinkCount: 0,
      resendConfigured: isResendConfigured(),
    };
  }

  const orgDefaults = getOrgTypeSafeguardingDefaults(doc.brand.orgType);
  const parsedRows: ParsedBulkRosterRow[] =
    Array.isArray(params.rows) && params.rows.length > 0
      ? params.rows
      : parseBulkRosterCsvOrText(
          params.rawCsvOrText || '',
          doc.brand.orgType,
          orgDefaults.defaultSquads[0] || 'Varsity'
        );

  const cleanOrigin = params.originUrl.replace(/\/+$/, '');
  const nowIso = new Date().toISOString();
  const pendingEmails: Array<{
    membershipId: string;
    to: string;
    cc?: string;
    subject: string;
    html: string;
    text: string;
  }> = [];

  const lockedResult = await withTeamRowLock(params.teamId, async () => {
    const latestDoc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(params.teamId),
      null
    );
    if (!latestDoc) return null;

    let addedCount = 0;
    let manualLinkCount = 0;

    for (const row of parsedRows.slice(0, 400)) {
      const cleanEmail = row.invitedEmail?.trim().toLowerCase();
      if (
        cleanEmail &&
        latestDoc.memberships.some(
          (existing) =>
            existing.invitedEmail?.toLowerCase() === cleanEmail &&
            existing.status !== 'REVOKED'
        )
      ) {
        continue;
      }

      const rawToken = crypto.randomBytes(12).toString('base64url');
      const membershipId = `mem_${crypto.randomBytes(6).toString('hex')}`;
      const emailParam = cleanEmail ? `&email=${encodeURIComponent(cleanEmail)}` : '';
      const magicJoinUrl = `${cleanOrigin}/join/${latestDoc.brand.slug}?t=${rawToken}${emailParam}`;

      const parentCc =
        latestDoc.brand.enableParentGuardianCc && row.parentGuardianEmail
          ? row.parentGuardianEmail.trim().toLowerCase()
          : undefined;

      if (cleanEmail && params.sendEmailsNow !== false) {
        const emailContent = buildTeamInviteEmailContent({
          brand: latestDoc.brand,
          invitedName: row.invitedName,
          squadGroup: row.squadGroup || orgDefaults.defaultSquads[0] || 'Varsity',
          magicJoinUrl,
          hasParentCc: Boolean(parentCc),
          seedMarkOrFtp: row.seedMarkOrFtp,
        });
        pendingEmails.push({
          membershipId,
          to: cleanEmail,
          cc: parentCc,
          subject: emailContent.subject,
          html: emailContent.html,
          text: emailContent.text,
        });
      } else {
        manualLinkCount += 1;
      }

      const resolvedEventGroup =
        row.eventGroup || inferEventGroupFromSeedMark(row.seedMarkOrFtp);
      latestDoc.memberships.push({
        membershipId,
        teamId: latestDoc.brand.teamId,
        role: 'ATHLETE',
        squadGroup: row.squadGroup || orgDefaults.defaultSquads[0] || 'Varsity',
        ...(resolvedEventGroup ? { eventGroup: resolvedEventGroup } : {}),
        ...(row.genderDivision ? { genderDivision: row.genderDivision } : {}),
        invitedName: String(row.invitedName || 'Team Athlete').trim().slice(0, 64),
        invitedEmail: cleanEmail,
        invitedPhone: row.invitedPhone,
        parentGuardianEmail: row.parentGuardianEmail?.trim().toLowerCase(),
        graduationYear: row.graduationYear,
        isMinorU18: Boolean(
          row.isMinorU18 || isYouthSafeguardedOrgType(latestDoc.brand.orgType)
        ),
        seedMarkOrFtp: row.seedMarkOrFtp,
        status: 'INVITED',
        emailDeliveryStatus: 'READY_MANUAL_LINK',
        rawInviteToken: rawToken,
        inviteTokenHash: hashToken(rawToken),
        invitedAt: nowIso,
      });
      addedCount += 1;
    }

    // Persist invite tokens BEFORE outbound email dispatch so timeouts never strand unpersisted magic links
    latestDoc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, latestDoc);
    return { latestDoc, addedCount, manualLinkCount };
  });

  if (!lockedResult) {
    return {
      summary: null,
      addedCount: 0,
      emailedCount: 0,
      manualLinkCount: 0,
      resendConfigured: isResendConfigured(),
    };
  }

  const { addedCount, manualLinkCount } = lockedResult;
  let emailedCount = 0;

  if (pendingEmails.length > 0) {
    const dispatchRes = await dispatchTeamInviteEmailsBatched(pendingEmails);
    const statusById = dispatchRes.statusById;
    emailedCount = dispatchRes.emailedCount;

    await withTeamRowLock(params.teamId, async () => {
      const finalDoc = await loadTenantVaultAsync<StoredTeamDocument | null>(
        teamDocVaultKey(params.teamId),
        null
      );
      if (!finalDoc) return;
      for (const m of finalDoc.memberships) {
        const nextStatus = statusById.get(m.membershipId);
        if (nextStatus) m.emailDeliveryStatus = nextStatus;
      }
      finalDoc.updatedAt = new Date().toISOString();
      await saveTeamDocRaw(params.teamId, finalDoc);
    });
  }

  const finalDoc =
    (await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(params.teamId),
      null
    )) || lockedResult.latestDoc;

  return {
    summary: projectTeamSummaryForCaller(finalDoc, params.callerSid, params.originUrl),
    addedCount,
    emailedCount,
    manualLinkCount,
    resendConfigured: isResendConfigured(),
  };
}

export async function resendPendingTeamInvites(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  membershipId?: string; // Omit or 'ALL_PENDING' to nudge all pending
}): Promise<{
  summary: TeamSummaryWithRole | null;
  emailedCount: number;
  resendConfigured: boolean;
}> {
  const cleanOrigin = params.originUrl.replace(/\/+$/, '');
  const prepared = await withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) return null;

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (
      !callerMem ||
      (callerMem.role !== 'HEAD_COACH' && callerMem.role !== 'ASSISTANT_COACH')
    ) {
      return null;
    }

    let tokensUpdated = false;
    const pendingEmails: Array<{
      membershipId: string;
      to: string;
      cc?: string;
      subject: string;
      html: string;
      text: string;
    }> = [];

    for (const m of doc.memberships) {
      if (m.status === 'ACTIVE' || m.status === 'REVOKED' || !m.invitedEmail) continue;
      if (
        params.membershipId &&
        params.membershipId !== 'ALL_PENDING' &&
        m.membershipId !== params.membershipId
      ) {
        continue;
      }

      if (!m.rawInviteToken) {
        m.rawInviteToken = crypto.randomBytes(12).toString('base64url');
        m.inviteTokenHash = hashToken(m.rawInviteToken);
        tokensUpdated = true;
      }

      const emailParam = m.invitedEmail ? `&email=${encodeURIComponent(m.invitedEmail)}` : '';
      const magicJoinUrl = `${cleanOrigin}/join/${doc.brand.slug}?t=${m.rawInviteToken}${emailParam}`;
      const ccEmail =
        doc.brand.enableParentGuardianCc && m.parentGuardianEmail
          ? m.parentGuardianEmail
          : undefined;
      const emailContent = buildTeamInviteEmailContent({
        brand: doc.brand,
        invitedName: m.invitedName,
        squadGroup: m.squadGroup,
        magicJoinUrl,
        hasParentCc: Boolean(ccEmail),
        seedMarkOrFtp: m.seedMarkOrFtp,
      });

      pendingEmails.push({
        membershipId: m.membershipId,
        to: m.invitedEmail,
        cc: ccEmail,
        subject: `Reminder: ${emailContent.subject}`,
        html: emailContent.html,
        text: emailContent.text,
      });
    }

    if (tokensUpdated) {
      doc.updatedAt = new Date().toISOString();
      await saveTeamDocRaw(params.teamId, doc);
    }

    return { doc, pendingEmails };
  });

  if (!prepared) {
    return { summary: null, emailedCount: 0, resendConfigured: isResendConfigured() };
  }

  let emailedCount = 0;
  if (prepared.pendingEmails.length === 0) {
    return {
      summary: projectTeamSummaryForCaller(prepared.doc, params.callerSid, params.originUrl),
      emailedCount: 0,
      resendConfigured: isResendConfigured(),
    };
  }

  const dispatchRes = await dispatchTeamInviteEmailsBatched(prepared.pendingEmails);
  const statusById = dispatchRes.statusById;
  emailedCount = dispatchRes.emailedCount;

  const finalSummary = await withTeamRowLock(params.teamId, async () => {
    const latestDoc = await loadTeamDocRaw(params.teamId);
    if (!latestDoc) return null;
    for (const m of latestDoc.memberships) {
      const nextStatus = statusById.get(m.membershipId);
      if (nextStatus) {
        m.emailDeliveryStatus = nextStatus;
      }
    }
    latestDoc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, latestDoc);
    return projectTeamSummaryForCaller(latestDoc, params.callerSid, params.originUrl);
  });

  return {
    summary:
      finalSummary ||
      projectTeamSummaryForCaller(prepared.doc, params.callerSid, params.originUrl),
    emailedCount,
    resendConfigured: isResendConfigured(),
  };
}

export async function findTeamDocumentByCodeOrSlug(
  rawCodeOrSlug: string
): Promise<StoredTeamDocument | null> {
  const query = String(rawCodeOrSlug || '').trim();
  if (!query) return null;
  const slugCandidate = slugifyTeamName(query);
  const pgTeamId = await findTeamIdByCodeOrSlugInPostgresAsync(query, slugCandidate);
  if (pgTeamId) {
    const pgDoc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(pgTeamId),
      null
    );
    if (pgDoc) return pgDoc;
  }
  const dir = await loadDirectory();
  const teamId =
    dir.byJoinCode[query.toUpperCase()] ||
    dir.bySlug[query.toLowerCase()] ||
    dir.bySlug[slugCandidate];
  if (!teamId) return null;
  return loadTenantVaultAsync<StoredTeamDocument | null>(teamDocVaultKey(teamId), null);
}

export async function previewTeamJoinInvite(
  codeOrSlug: string,
  inviteToken?: string,
  athleteEmail?: string
): Promise<TeamInvitePreviewPayload> {
  const doc = await findTeamDocumentByCodeOrSlug(codeOrSlug);
  if (!doc) return { found: false };

  let matchedMem: StoredMembershipInternal | undefined;
  const cleanEmail = athleteEmail?.trim().toLowerCase();

  if (inviteToken) {
    const targetHash = hashToken(inviteToken);
    matchedMem = doc.memberships.find(
      (m) => m.inviteTokenHash === targetHash && m.status !== 'REVOKED'
    );
  }

  // Primary CSV matching by server-verified athlete email if token didn't match or wasn't provided
  if (!matchedMem && cleanEmail) {
    matchedMem = doc.memberships.find(
      (m) => m.invitedEmail?.toLowerCase() === cleanEmail && m.status !== 'REVOKED'
    );
  }

  // Strip sensitive venue GPS coordinates & private calendar feed URLs from unauthenticated join previews
  const safePublicBrand = {
    ...doc.brand,
    practiceVenues: undefined,
    ...(doc.brand.externalSync
      ? {
          externalSync: {
            ...doc.brand.externalSync,
            icsCalendarUrl: undefined,
          },
        }
      : {}),
  };

  return {
    found: true,
    brand: safePublicBrand,
    membership: matchedMem
      ? {
          membershipId: matchedMem.membershipId,
          invitedName: matchedMem.invitedName,
          invitedEmail: matchedMem.invitedEmail,
          parentGuardianEmail: matchedMem.parentGuardianEmail,
          squadGroup: matchedMem.squadGroup,
          role: matchedMem.role,
          ...(matchedMem.coachSpecialtyTitle
            ? { coachSpecialtyTitle: matchedMem.coachSpecialtyTitle }
            : {}),
          isMinorU18: matchedMem.isMinorU18,
          birthYear: matchedMem.birthYear,
          parentConsentStatus: matchedMem.parentConsentStatus,
          seedMarkOrFtp: matchedMem.seedMarkOrFtp,
        }
      : undefined,
  };
}

function normalizePendingChildNames(single?: string, list?: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const pushClean = (raw?: string) => {
    const clean = String(raw || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 80);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  if (Array.isArray(list)) {
    for (const item of list) {
      pushClean(item);
      if (out.length >= 6) break;
    }
  }
  if (single && out.length < 6) {
    pushClean(single);
  }
  return out;
}

export async function claimTeamJoinInvite(params: {
  callerSid: string;
  originUrl: string;
  codeOrSlug: string;
  inviteToken?: string;
  joinRole?: 'ATHLETE' | 'PARENT_FOLLOWER';
  studentName?: string;
  studentNames?: string[];
  athleteName?: string;
  athleteEmail?: string;
  stravaAthleteId?: string;
  squadGroup?: string;
  eventGroup?: CoachEventGroup;
  seedMarkOrFtp?: string;
  distanceUnit?: DistanceUnit;
  sharingTier?: CoachDataSharingTier;
  birthYear?: number;
  birthMonthYear?: string;
  graduationYear?: number;
  parentGuardianEmail?: string;
  deferParentEmail?: boolean;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  summary?: TeamSummaryWithRole;
  calibrated?: ReturnType<typeof calibrateThresholdsFromSeedMark>;
  safeSportShieldEnforced?: boolean;
  error?: string;
}> {
  const initialDoc = await findTeamDocumentByCodeOrSlug(params.codeOrSlug);
  if (!initialDoc) {
    return {
      ok: false,
      error: 'No team matched that Join Code or link. Check the 6-character code with your coach.',
    };
  }

  let pendingConsentEmail: { to: string; subject: string; html: string; text: string } | null = null;

  const lockedResult = await withTeamRowLock(initialDoc.brand.teamId, async () => {
    const doc =
      (await loadTenantVaultAsync<StoredTeamDocument | null>(
        teamDocVaultKey(initialDoc.brand.teamId),
        null
      )) || initialDoc;

    const nowIso = new Date().toISOString();
    const cleanEmail = params.athleteEmail?.trim().toLowerCase();
    const cleanNameLower = params.athleteName?.trim().toLowerCase().replace(/\s+/g, ' ');
    const normClaimNameKey = params.athleteName
      ? normalizeAthleteMatchKey(params.athleteName)
      : '';
    const cleanStravaId = params.stravaAthleteId?.trim();

    // FERPA-Safe Parent / Guardian QR Join Flow:
    // Enrolls parent as PARENT_FOLLOWER (never ATHLETE), auto-links immediately if verified email
    // already matches a student's guardian email, otherwise queues pendingChildName for Coach approval.
    if (params.joinRole === 'PARENT_FOLLOWER') {
      const existingBySid = doc.memberships.find(
        (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
      );
      if (existingBySid && existingBySid.role !== 'PARENT_FOLLOWER') {
        // Never downgrade coaching/admin staff or allow an existing ATHLETE to create a split-brain PARENT_FOLLOWER row
        return {
          ok: true,
          summary: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl) || undefined,
          safeSportShieldEnforced: Boolean(doc.brand.defaultSafeSportShield),
        };
      }

      let parentMem =
        doc.memberships.find(
          (m) =>
            m.role === 'PARENT_FOLLOWER' &&
            m.status !== 'REVOKED' &&
            (m.userSid === params.callerSid ||
              (cleanEmail && m.invitedEmail?.toLowerCase() === cleanEmail && !m.userSid))
        ) || undefined;

      const cleanParentName =
        params.athleteName?.trim().slice(0, 64) ||
        parentMem?.invitedName ||
        'Team Parent';
      const requestedNames = normalizePendingChildNames(params.studentName, params.studentNames);

      if (!parentMem) {
        parentMem = {
          membershipId: `mem_parent_${crypto.randomBytes(6).toString('hex')}`,
          teamId: doc.brand.teamId,
          userSid: params.callerSid,
          role: 'PARENT_FOLLOWER',
          squadGroup: 'Parents & Families',
          invitedName: cleanParentName,
          ...(cleanEmail ? { invitedEmail: cleanEmail } : {}),
          isMinorU18: false,
          parentConsentStatus: 'NOT_REQUIRED',
          status: 'ACTIVE',
          invitedAt: nowIso,
          openedAt: nowIso,
          joinedAt: nowIso,
        };
        doc.memberships.push(parentMem);
      } else {
        parentMem.userSid = params.callerSid;
        parentMem.invitedName = cleanParentName;
        if (cleanEmail && !parentMem.invitedEmail) {
          parentMem.invitedEmail = cleanEmail;
        }
        parentMem.status = 'ACTIVE';
        if (!parentMem.openedAt) parentMem.openedAt = nowIso;
        if (!parentMem.joinedAt) parentMem.joinedAt = nowIso;
      }

      const autoLinkedIds = resolveLinkedChildMembershipIds(doc.memberships, parentMem);
      const linkedChildNameSet = new Set(
        doc.memberships
          .filter((m) => autoLinkedIds?.has(m.membershipId))
          .map((m) => m.invitedName.trim().toLowerCase().replace(/\s+/g, ' '))
      );
      const mergedQueue = normalizePendingChildNames(undefined, [
        ...(Array.isArray(parentMem.pendingChildNames) ? parentMem.pendingChildNames : []),
        ...(parentMem.pendingChildName ? [parentMem.pendingChildName] : []),
        ...requestedNames,
      ]).filter((reqName) => {
        const lower = reqName.toLowerCase();
        for (const linkedName of linkedChildNameSet) {
          if (linkedName === lower || linkedName.includes(lower) || lower.includes(linkedName)) {
            return false;
          }
        }
        return true;
      });
      if (mergedQueue.length > 0) {
        parentMem.pendingChildNames = mergedQueue;
        parentMem.pendingChildName = mergedQueue[0];
      } else {
        parentMem.pendingChildNames = undefined;
        parentMem.pendingChildName = undefined;
      }

      doc.updatedAt = nowIso;
      await saveTeamDocRaw(doc.brand.teamId, doc);
      await addTeamToUserIndex(params.callerSid, doc.brand.teamId);
      await appendAuditLogAsync({
        teamId: doc.brand.teamId,
        actorSid: params.callerSid,
        action: 'PARENT_JOINED_VIA_CODE',
        targetId: parentMem.membershipId,
        metadata: {
          autoLinkedCount: autoLinkedIds?.size || 0,
          hasPendingChildRequest: Boolean(parentMem.pendingChildName),
        },
      });
      return {
        ok: true,
        summary: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl) || undefined,
        safeSportShieldEnforced: true,
      };
    }

    let mem: StoredMembershipInternal | undefined;

    if (params.inviteToken) {
      const targetHash = hashToken(params.inviteToken);
      mem = doc.memberships.find(
        (m) =>
          m.inviteTokenHash === targetHash &&
          m.status !== 'REVOKED' &&
          (!m.userSid || m.userSid === params.callerSid)
      );
    }
    // 1. Primary CSV match: email address (athletes or invited staff, unclaimed or own row)
    if (!mem && cleanEmail) {
      mem = doc.memberships.find(
        (m) =>
          m.invitedEmail?.toLowerCase() === cleanEmail &&
          m.status !== 'REVOKED' &&
          (!m.userSid || m.userSid === params.callerSid)
      );
    }
    // 2. Caller SID match (reconnecting or updating settings)
    if (!mem) {
      mem = doc.memberships.find(
        (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
      );
    }
    // 3. Secondary fallback: verified Strava athlete ID (athletes only, unclaimed or own row)
    if (!mem && cleanStravaId) {
      mem = doc.memberships.find(
        (m) =>
          m.role === 'ATHLETE' &&
          m.stravaAthleteId === cleanStravaId &&
          m.status !== 'REVOKED' &&
          (!m.userSid || m.userSid === params.callerSid)
      );
    }
    // 4. Tertiary fallback: normalized athlete full name (only rows with no invitedEmail, strips diacritics & handles "Last, First")
    // Youth/K-12 safeguarding guard: never auto-hijack an unlinked ghost athlete slot by name alone
    // on HIGH_SCHOOL, MIDDLE_SCHOOL, or YOUTH_CLUB programs; require inviteToken, verified email, callerSid, or Strava ID.
    const isYouthSafeguarded = isYouthSafeguardedOrgType(doc.brand.orgType);
    if (
      !mem &&
      !isYouthSafeguarded &&
      cleanNameLower &&
      cleanNameLower !== 'team athlete' &&
      cleanNameLower !== 'athlete'
    ) {
      const unclaimed = doc.memberships.filter(
        (m) =>
          (m.status === 'INVITED' || m.status === 'OPENED') &&
          !m.userSid &&
          !m.invitedEmail &&
          m.role === 'ATHLETE'
      );
      const exactMatches = unclaimed.filter(
        (m) =>
          m.invitedName.trim().toLowerCase().replace(/\s+/g, ' ') === cleanNameLower ||
          (normClaimNameKey && normalizeAthleteMatchKey(m.invitedName) === normClaimNameKey)
      );
      if (exactMatches.length === 1) {
        mem = exactMatches[0];
      } else if (exactMatches.length > 1 && params.graduationYear) {
        mem = exactMatches.find((m) => m.graduationYear === params.graduationYear);
      } else if (normClaimNameKey) {
        // Unambiguous last-name + graduationYear match (e.g. "Luke Alvarez" vs "Lucas Alvarez" '27)
        const parts = normClaimNameKey.split(' ').filter(Boolean);
        const lastName = parts[parts.length - 1];
        if (lastName && lastName.length >= 3 && params.graduationYear) {
          const lastNameMatches = unclaimed.filter((m) => {
            const mParts = normalizeAthleteMatchKey(m.invitedName).split(' ').filter(Boolean);
            return (
              mParts[mParts.length - 1] === lastName &&
              m.graduationYear === params.graduationYear
            );
          });
          if (lastNameMatches.length === 1) {
            mem = lastNameMatches[0];
          }
        }
      }
    }

    const isStaffInvite = Boolean(mem && mem.role !== 'ATHLETE');
    const hadPreExistingMinor = Boolean(mem && mem.isMinorU18);
    const hadPreExistingParentEmail = mem?.parentGuardianEmail?.trim().toLowerCase() || undefined;
    const existingMemBmy =
      mem?.birthMonthYear ||
      (typeof mem?.birthYear === 'number' && mem.birthYear > 1900
        ? `${mem.birthYear}-12`
        : undefined);

    if (!isStaffInvite) {
      const coppaCheck = validateCoppaAgeInput({
        birthMonthYear: params.birthMonthYear,
        birthYear: params.birthYear,
        existingBirthMonthYear: existingMemBmy,
      });
      if (!coppaCheck.ok) {
        return {
          ok: false,
          statusCode: coppaCheck.statusCode || 400,
          error: coppaCheck.error,
        };
      }
      if (
        mem &&
        mem.status === 'ACTIVE' &&
        mem.isMinorU18 &&
        !existingMemBmy &&
        coppaCheck.ageTier === 'ADULT_18_PLUS'
      ) {
        return {
          ok: false,
          statusCode: 403,
          error: 'Minor birth date cannot be altered to an adult date directly.',
        };
      }
    }

    // Evaluate COPPA (<13) and Minor/Adult (13-17 vs 18+) before mutating roster.
    // Prefer existing stored DOB (including year-only mem.birthYear normalized to YYYY-12)
    // so an existing minor cannot overwrite DOB to 18+.
    const ageCheck = isStaffInvite
      ? {
          ageTier: 'ADULT_18_PLUS' as const,
          isUnder13: false,
          isMinorU18: false,
          birthYear: undefined,
          birthMonthYear: undefined,
        }
      : resolveAthleteAgeTier({
          birthMonthYear: existingMemBmy || params.birthMonthYear,
          birthYear: mem?.birthYear ?? params.birthYear,
          orgType: doc.brand.orgType,
          graduationYear: params.graduationYear ?? mem?.graduationYear,
        });

    if (ageCheck.isUnder13) {
      return {
        ok: false,
        error:
          'MeetReady accounts require athletes to be 13 or older (COPPA). Coaches can time U13 athletes watchlessly using Trackside Stopwatch without child accounts.',
      };
    }

    const effectiveParentEmail = isStaffInvite
      ? undefined
      : params.parentGuardianEmail?.trim().toLowerCase() ||
        mem?.parentGuardianEmail?.trim().toLowerCase();

    const isK12Org = isYouthSafeguardedOrgType(doc.brand.orgType);
    if (
      !isStaffInvite &&
      (ageCheck.ageTier === 'YOUTH_13_17' ||
        (ageCheck.ageTier === 'UNKNOWN' && isK12Org)) &&
      !effectiveParentEmail &&
      !params.deferParentEmail
    ) {
      return {
        ok: false,
        error: 'Parent or guardian email is required for athletes aged 13–17.',
      };
    }

    const orgDefaults = getOrgTypeSafeguardingDefaults(doc.brand.orgType);
    const isMinor = isStaffInvite
      ? false
      : ageCheck.ageTier === 'UNKNOWN'
        ? Boolean(isK12Org || mem?.isMinorU18)
        : ageCheck.isMinorU18;
    const isDeferredMinorParentEmail = Boolean(
      isMinor && !effectiveParentEmail && params.deferParentEmail
    );
    const resolvedSharingTier: CoachDataSharingTier = isStaffInvite
      ? 'FULL_STREAMS'
      : isDeferredMinorParentEmail
        ? 'LOAD_ONLY'
        : params.sharingTier || 'SUMMARY_ONLY';

    const resolvedJoinEventGroup: CoachEventGroup | undefined =
      doc.brand.programDiscipline === 'CROSS_COUNTRY'
        ? 'DISTANCE'
        : normalizeCoachEventGroup(params.eventGroup) ||
          inferEventGroupFromSeedMark(params.seedMarkOrFtp);

    if (!mem) {
      mem = {
        membershipId: `mem_${crypto.randomBytes(6).toString('hex')}`,
        teamId: doc.brand.teamId,
        userSid: params.callerSid,
        stravaAthleteId: cleanStravaId,
        sharingTier: resolvedSharingTier,
        role: 'ATHLETE',
        squadGroup:
          params.squadGroup?.trim() || orgDefaults.defaultSquads[0] || 'Varsity',
        ...(resolvedJoinEventGroup ? { eventGroup: resolvedJoinEventGroup } : {}),
        invitedName:
          params.athleteName?.trim().slice(0, 64) || 'Team Athlete',
        invitedEmail: cleanEmail,
        graduationYear: params.graduationYear,
        isMinorU18: isMinor,
        seedMarkOrFtp: params.seedMarkOrFtp?.trim(),
        status: 'ACTIVE',
        invitedAt: nowIso,
        openedAt: nowIso,
        joinedAt: nowIso,
      };
      doc.memberships.push(mem);
    } else {
      mem.userSid = params.callerSid;
      if (cleanStravaId) mem.stravaAthleteId = cleanStravaId;
      if (isStaffInvite) mem.sharingTier = 'FULL_STREAMS';
      else if (isDeferredMinorParentEmail) mem.sharingTier = 'LOAD_ONLY';
      else if (params.sharingTier) mem.sharingTier = params.sharingTier;
      else if (!mem.sharingTier) mem.sharingTier = 'SUMMARY_ONLY';
      if (params.athleteName?.trim()) {
        mem.invitedName = params.athleteName.trim().slice(0, 64);
      }
      if (cleanEmail && !mem.invitedEmail) {
        mem.invitedEmail = cleanEmail;
      }
      if (params.squadGroup?.trim()) {
        mem.squadGroup = params.squadGroup.trim();
      }
      if (params.graduationYear) {
        mem.graduationYear = params.graduationYear;
      }
      if (params.seedMarkOrFtp?.trim()) {
        mem.seedMarkOrFtp = params.seedMarkOrFtp.trim();
        if (!mem.eventGroup) {
          const inferredGroup = inferEventGroupFromSeedMark(mem.seedMarkOrFtp);
          if (inferredGroup) mem.eventGroup = inferredGroup;
        }
      }
      mem.status = 'ACTIVE';
      if (!mem.openedAt) mem.openedAt = nowIso;
      if (!mem.joinedAt) mem.joinedAt = nowIso;
    }

    const preserveMinorAndParent = Boolean(
      !isStaffInvite &&
        ((hadPreExistingMinor && !existingMemBmy && hadPreExistingParentEmail) ||
          (hadPreExistingMinor && existingMemBmy && ageCheck.isMinorU18))
    );
    mem.isMinorU18 = preserveMinorAndParent ? true : isMinor;
    if (existingMemBmy && !mem.birthMonthYear) {
      mem.birthMonthYear = existingMemBmy;
    } else if (ageCheck.birthMonthYear && !mem.birthMonthYear && !preserveMinorAndParent) {
      mem.birthMonthYear = ageCheck.birthMonthYear;
    }
    if (ageCheck.birthYear && ageCheck.birthYear > 1900 && !mem.birthYear && !preserveMinorAndParent) {
      mem.birthYear = ageCheck.birthYear;
    }
    if (ageCheck.ageTier === 'ADULT_18_PLUS' && !hadPreExistingParentEmail && !preserveMinorAndParent) {
      // 18+ athletes own their account; remove mandatory minor guardian requirement
      mem.parentGuardianEmail = undefined;
      mem.parentConsentToken = undefined;
      mem.parentConsentTokenHash = undefined;
      mem.parentConsentStatus = 'NOT_REQUIRED';
    } else if (hadPreExistingParentEmail) {
      mem.parentGuardianEmail = effectiveParentEmail || hadPreExistingParentEmail;
    } else if (effectiveParentEmail) {
      mem.parentGuardianEmail = effectiveParentEmail;
    }

    // If athlete is minor and has a parent/guardian email, trigger parent consent notification
    if (mem.isMinorU18 && mem.parentGuardianEmail) {
      let rawConsentToken = '';
      if (!mem.parentConsentTokenHash) {
        rawConsentToken = mintScopedParentConsentToken(doc.brand.teamId);
        mem.parentConsentTokenHash = hashToken(rawConsentToken);
        mem.parentConsentToken = undefined;
      }
      if (!mem.parentConsentStatus || mem.parentConsentStatus === 'NOT_REQUIRED') {
        mem.parentConsentStatus = 'PENDING';
      }

      if (rawConsentToken) {
        const cleanOrigin = params.originUrl.replace(/\/+$/, '');
        const consentUrl = `${cleanOrigin}/api/teams/parent-consent?token=${rawConsentToken}`;
        const emailContent = buildParentConsentEmailContent({
          brand: doc.brand,
          athleteName: mem.invitedName,
          parentConsentUrl: consentUrl,
        });

        pendingConsentEmail = {
          to: mem.parentGuardianEmail,
          subject: emailContent.subject,
          html: emailContent.html,
          text: emailContent.text,
        };
      }
    } else if (!mem.parentConsentStatus) {
      mem.parentConsentStatus = mem.isMinorU18 ? 'PENDING' : 'NOT_REQUIRED';
    }

    const safeSportShieldEnforced = Boolean(
      doc.brand.defaultSafeSportShield || mem.isMinorU18
    );
    const calibrated = calibrateThresholdsFromSeedMark(
      mem.seedMarkOrFtp || params.seedMarkOrFtp || '',
      doc.brand.primarySport,
      params.distanceUnit || 'mi'
    );

    if (!mem.liveSnapshot) {
      mem.liveSnapshot = {
        updatedAt: nowIso,
        hasConnectedWatch: false,
        verdictLabel: 'Joined · Awaiting First Sync',
        readinessScore: 0,
        ctl: 0,
        atl: 0,
        tsb: 0,
        acuteLoad7d: 0,
        lowAerobicPct: 0,
        highAerobicPct: 0,
        neuromuscularPct: 0,
        caraHours7d: 0,
        ftpWatts: calibrated.cyclingFtpWatts,
        thresholdPaceSecsPerKm: calibrated.thresholdPaceSecsPerKm,
        safeSportHideWeight: safeSportShieldEnforced,
        sharingTier: mem.sharingTier,
      };
    } else {
      if (params.seedMarkOrFtp?.trim()) {
        mem.liveSnapshot.ftpWatts = calibrated.cyclingFtpWatts;
        mem.liveSnapshot.thresholdPaceSecsPerKm = calibrated.thresholdPaceSecsPerKm;
      }
      mem.liveSnapshot.sharingTier = mem.sharingTier;
    }

    doc.updatedAt = nowIso;
    await saveTeamDocRaw(doc.brand.teamId, doc);
    await addTeamToUserIndex(
      params.callerSid,
      doc.brand.teamId,
      mem.invitedName,
      mem.invitedEmail
    );
    await appendAuditLogAsync({
      teamId: doc.brand.teamId,
      actorSid: params.callerSid,
      action: 'MEMBER_JOINED',
      targetId: mem.membershipId,
      metadata: {
        role: mem.role,
        isMinorU18: mem.isMinorU18,
        parentConsentStatus: mem.parentConsentStatus,
      },
    });

    return {
      ok: true,
      summary: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl)!,
      calibrated,
      safeSportShieldEnforced,
    };
  });

  if (lockedResult.ok && pendingConsentEmail) {
    const emailToSend = pendingConsentEmail as {
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    await Promise.allSettled([
      withBoundedTimeout(sendEmailViaResend(emailToSend), 8000, 'parent-consent-email'),
    ]);
  }

  return lockedResult;
}

export async function acknowledgeParentConsent(token: string): Promise<{
  ok: boolean;
  athleteName?: string;
  teamName?: string;
  coachName?: string;
  sport?: string;
  parentEmail?: string;
  acknowledgedAt?: string;
  alreadyAcknowledged?: boolean;
  error?: string;
}> {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'Invalid or missing parent consent token.' };
  }

  const targetHash = hashToken(cleanToken);
  const scopedTeamId = extractTeamIdFromConsentToken(cleanToken);
  // Short-circuit O(1) for team-scoped tokens — never scan all teams on invalid/expired scoped tokens
  const candidateTeamIds = scopedTeamId ? [scopedTeamId] : (await loadDirectory()).allTeamIds;
  for (const teamId of candidateTeamIds) {
    const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(teamId),
      null
    );
    if (!doc) continue;

    const mem = doc.memberships.find(
      (m) =>
        m.status !== 'REVOKED' &&
        ((m.parentConsentTokenHash && timingSafeStringEqual(m.parentConsentTokenHash, targetHash)) ||
          (m.parentConsentToken && timingSafeStringEqual(m.parentConsentToken, cleanToken)))
    );
    if (mem) {
      return withTeamRowLock(teamId, async () => {
        const freshDoc =
          (await loadTenantVaultAsync<StoredTeamDocument | null>(
            teamDocVaultKey(teamId),
            null
          )) || doc;
        const lockedMem = freshDoc.memberships.find((m) => m.membershipId === mem.membershipId);
        if (!lockedMem) return { ok: false, error: 'Membership not found.' };
        const wasAcknowledged = lockedMem.parentConsentStatus === 'ACKNOWLEDGED';
        if (!wasAcknowledged) {
          lockedMem.parentConsentStatus = 'ACKNOWLEDGED';
          lockedMem.parentConsentAt = new Date().toISOString();
          freshDoc.updatedAt = lockedMem.parentConsentAt;
          await saveTeamDocRaw(teamId, freshDoc);
          await appendAuditLogAsync({
            teamId,
            actorSid: lockedMem.parentGuardianEmail || 'guardian',
            action: 'PARENT_CONSENT_ACKNOWLEDGED',
            targetId: lockedMem.membershipId,
            metadata: { athleteName: lockedMem.invitedName },
          });
        }
        return {
          ok: true,
          athleteName: lockedMem.invitedName,
          teamName: freshDoc.brand.name,
          coachName: freshDoc.brand.coachDisplayName,
          sport: freshDoc.brand.primarySport,
          parentEmail: lockedMem.parentGuardianEmail,
          acknowledgedAt: lockedMem.parentConsentAt,
          alreadyAcknowledged: wasAcknowledged,
        };
      });
    }
  }

  return { ok: false, error: 'Invalid or expired parent consent link.' };
}

export async function updateTeamMemberContacts(params: {
  callerSid: string;
  teamId: string;
  membershipId: string;
  originUrl: string;
  invitedEmail?: string | null;
  invitedPhone?: string | null;
  parentGuardianEmail?: string | null;
  guardians?: Array<{ name?: string; email?: string; phone?: string; relationship?: string }> | null;
  emergencyContact?: { name?: string; phone?: string; relationship?: string } | null;
  coachPublicEmail?: string | null;
  canManageMeetLinks?: boolean;
}): Promise<{
  ok: boolean;
  status?: number;
  summary?: TeamSummaryWithRole | null;
  error?: string;
}> {
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const cleanEmailOpt = (raw: unknown): string | undefined => {
    const s = String(raw || '').trim().toLowerCase().slice(0, 160);
    return s && emailRe.test(s) ? s : undefined;
  };
  const cleanPhoneOpt = (raw: unknown): string | undefined => {
    const s = String(raw || '').trim().replace(/[^\d+()\s.-]/g, '').slice(0, 28);
    return s.length >= 7 ? s : undefined;
  };

  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
    );
    const targetMem = doc.memberships.find(
      (m) => m.membershipId === params.membershipId && m.status !== 'REVOKED'
    );
    if (!callerMem || !targetMem) {
      return { ok: false, status: 404, error: 'Team member not found.' };
    }

    const isStaffManager =
      canProgramWorkoutsRole(callerMem.role) || callerMem.role === 'ORG_ADMIN';
    const isSelf = callerMem.membershipId === targetMem.membershipId;
    if (!isStaffManager && !isSelf) {
      return {
        ok: false,
        status: 403,
        error: 'Coaching or Admin permissions are required to edit member contact details.',
      };
    }

    if (params.invitedEmail !== undefined && isStaffManager) {
      const next = cleanEmailOpt(params.invitedEmail);
      if (params.invitedEmail && String(params.invitedEmail).trim() && !next) {
        return { ok: false, status: 400, error: 'Invalid member email address.' };
      }
      targetMem.invitedEmail = next;
    }

    if (params.invitedPhone !== undefined) {
      targetMem.invitedPhone = cleanPhoneOpt(params.invitedPhone);
    }

    if (params.coachPublicEmail !== undefined && canViewSafeguardingMedicalRole(targetMem.role)) {
      const nextPub = cleanEmailOpt(params.coachPublicEmail);
      if (params.coachPublicEmail && String(params.coachPublicEmail).trim() && !nextPub) {
        return { ok: false, status: 400, error: 'Invalid coach public email address.' };
      }
      targetMem.coachPublicEmail = nextPub;
    }

    if (typeof params.canManageMeetLinks === 'boolean' && isStaffManager) {
      targetMem.canManageMeetLinks = params.canManageMeetLinks;
    }

    if (params.guardians !== undefined && isStaffManager) {
      const sanitizedGuardians = Array.isArray(params.guardians)
        ? params.guardians
            .slice(0, 4)
            .map((g) => ({
              ...(g?.name && String(g.name).trim()
                ? { name: String(g.name).trim().slice(0, 64) }
                : {}),
              ...(cleanEmailOpt(g?.email) ? { email: cleanEmailOpt(g?.email) } : {}),
              ...(cleanPhoneOpt(g?.phone) ? { phone: cleanPhoneOpt(g?.phone) } : {}),
              ...(g?.relationship && String(g.relationship).trim()
                ? { relationship: String(g.relationship).trim().slice(0, 32) }
                : {}),
            }))
            .filter((g) => Boolean(g.name || g.email || g.phone))
        : [];
      targetMem.guardians = sanitizedGuardians.length > 0 ? sanitizedGuardians : undefined;
      const firstEmail = sanitizedGuardians.find((g) => g.email)?.email;
      if (firstEmail) {
        targetMem.parentGuardianEmail = firstEmail;
      } else if (params.parentGuardianEmail === undefined && sanitizedGuardians.length === 0) {
        targetMem.parentGuardianEmail = undefined;
      }
    }

    if (params.parentGuardianEmail !== undefined && isStaffManager) {
      const nextParent = cleanEmailOpt(params.parentGuardianEmail);
      if (params.parentGuardianEmail && String(params.parentGuardianEmail).trim() && !nextParent) {
        return { ok: false, status: 400, error: 'Invalid parent/guardian email address.' };
      }
      targetMem.parentGuardianEmail = nextParent;
    }

    if (params.emergencyContact !== undefined) {
      const rawEc = params.emergencyContact;
      const ecName = rawEc?.name ? String(rawEc.name).trim().slice(0, 64) : '';
      const ecPhone = cleanPhoneOpt(rawEc?.phone);
      const ecRel = rawEc?.relationship ? String(rawEc.relationship).trim().slice(0, 32) : undefined;
      targetMem.emergencyContact =
        ecName && ecPhone
          ? { name: ecName, phone: ecPhone, ...(ecRel ? { relationship: ecRel } : {}) }
          : undefined;
    }

    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'MEMBER_CONTACTS_UPDATED',
      targetId: targetMem.membershipId,
      metadata: {
        guardianCount: targetMem.guardians?.length ?? (targetMem.parentGuardianEmail ? 1 : 0),
        hasEmergencyContact: Boolean(targetMem.emergencyContact),
        canManageMeetLinks: Boolean(targetMem.canManageMeetLinks),
      },
    });

    return {
      ok: true,
      summary: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}

export async function expandXcTeamToTrackAndField(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  offSeasonMembershipIds?: string[];
  xcCoachTitle?: string;
  scopeXcCoachToDistance?: boolean;
  trackHeadCoachName?: string;
  trackHeadCoachEmail?: string;
  trackHeadCoachTitle?: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  team?: TeamSummaryWithRole | null;
  rolledOverCount?: number;
  offSeasonCount?: number;
  trackCoachInviteUrl?: string;
  trackCoachEmailStatus?: 'SENT_RESEND' | 'READY_MANUAL_LINK' | 'FAILED';
  error?: string;
}> {
  const cleanTrackName = String(params.trackHeadCoachName || '').trim().slice(0, 64);
  const cleanTrackEmail = String(params.trackHeadCoachEmail || '').trim().toLowerCase();
  if (cleanTrackEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTrackEmail)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please enter a valid Track Head Coach email address.',
    };
  }
  const offSeasonSet = new Set(
    Array.isArray(params.offSeasonMembershipIds)
      ? params.offSeasonMembershipIds.map((id) => String(id || '').trim()).filter(Boolean)
      : []
  );

  let pendingTrackCoachEmail:
    | { to: string; subject: string; html: string; text: string }
    | null = null;

  const outcome = await withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) return { ok: false, statusCode: 404, error: 'Team not found.' };

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (!callerMem || (callerMem.role !== 'HEAD_COACH' && callerMem.role !== 'ORG_ADMIN')) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Head Coach or Org Admin permissions required.',
      };
    }
    if (cleanTrackName && callerMem.role !== 'HEAD_COACH') {
      return {
        ok: false,
        statusCode: 403,
        error: 'Only an existing Head Coach can invite a Track & Field Co-Head Coach.',
      };
    }
    if (doc.brand.programDiscipline !== 'CROSS_COUNTRY') {
      return {
        ok: false,
        statusCode: 400,
        error: 'This team already includes Track & Field.',
      };
    }

    if (cleanTrackName && cleanTrackEmail) {
      const duplicate = doc.memberships.find(
        (m) => m.status !== 'REVOKED' && m.invitedEmail?.toLowerCase() === cleanTrackEmail
      );
      if (duplicate) {
        return {
          ok: false,
          statusCode: 400,
          error: 'A team or coaching staff member with that email already exists on this roster.',
        };
      }
    }

    const nowIso = new Date().toISOString();
    doc.brand.programDiscipline = 'XC_AND_TRACK';

    let rolledOverCount = 0;
    let offSeasonCount = 0;
    for (const mem of doc.memberships) {
      if (mem.role !== 'ATHLETE' || mem.status === 'REVOKED' || mem.status === 'ALUMNI') {
        continue;
      }
      if (offSeasonSet.has(mem.membershipId)) {
        mem.status = 'OFF_SEASON';
        offSeasonCount += 1;
      } else {
        if (!mem.eventGroup) {
          mem.eventGroup = 'DISTANCE';
        }
        rolledOverCount += 1;
      }
    }

    if (params.xcCoachTitle !== undefined) {
      const cleanXcTitle = String(params.xcCoachTitle || '').trim().slice(0, 60);
      callerMem.coachSpecialtyTitle = cleanXcTitle || undefined;
    } else if (cleanTrackName && !callerMem.coachSpecialtyTitle) {
      callerMem.coachSpecialtyTitle = 'Head XC / Distance Coach';
    }
    if (params.scopeXcCoachToDistance) {
      callerMem.coachEventGroups = ['DISTANCE'];
    }

    let trackCoachInviteUrl: string | undefined;
    let trackCoachEmailStatus: 'SENT_RESEND' | 'READY_MANUAL_LINK' | 'FAILED' | undefined;

    if (cleanTrackName) {
      const rawInviteToken = crypto.randomBytes(16).toString('base64url');
      const cleanOrigin = (params.originUrl || 'https://meetready.app').replace(/\/+$/, '');
      trackCoachInviteUrl = `${cleanOrigin}/join/${doc.brand.slug}?t=${rawInviteToken}`;
      const trackTitle =
        String(params.trackHeadCoachTitle || '').trim().slice(0, 60) || 'Head Track & Field Coach';

      trackCoachEmailStatus = 'READY_MANUAL_LINK';
      if (cleanTrackEmail && isResendConfigured()) {
        pendingTrackCoachEmail = {
          to: cleanTrackEmail,
          subject: `Co-Head Coach invite: ${doc.brand.name} (${trackTitle}) on MeetReady`,
          html: `<p>Hi <strong>${escapeHtml(cleanTrackName)}</strong>,</p><p><strong>${escapeHtml(callerMem.invitedName || doc.brand.coachDisplayName)}</strong> expanded <strong>${escapeHtml(doc.brand.name)}</strong> from Cross Country into Track &amp; Field and invited you as <strong>${escapeHtml(trackTitle)}</strong> (Co-Head Coach).</p><p><a href="${escapeHtml(trackCoachInviteUrl)}" style="display:inline-block;padding:12px 20px;background:#B83A24;color:#F6F3EC;font-weight:700;text-decoration:none;border-radius:10px;">Accept Track Head Coach Invite</a></p><p style="font-size:12px;color:#64748B;">Or paste team code: <strong>${escapeHtml(doc.brand.joinCode)}</strong></p>`,
          text: `Hi ${cleanTrackName}, ${callerMem.invitedName || doc.brand.coachDisplayName} expanded ${doc.brand.name} to Track & Field and invited you as ${trackTitle}. Accept here: ${trackCoachInviteUrl} (Team code: ${doc.brand.joinCode})`,
        };
      }

      const trackHeadMem: StoredMembershipInternal = {
        membershipId: `mem_coach_${crypto.randomBytes(6).toString('hex')}`,
        teamId: doc.brand.teamId,
        role: 'HEAD_COACH',
        squadGroup: 'Coaching Staff',
        coachSpecialtyTitle: trackTitle,
        invitedName: cleanTrackName,
        ...(cleanTrackEmail ? { invitedEmail: cleanTrackEmail } : {}),
        isMinorU18: false,
        status: 'INVITED',
        rawInviteToken,
        inviteTokenHash: hashToken(rawInviteToken),
        invitedAt: nowIso,
      };
      doc.memberships.push(trackHeadMem);
    }

    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'TEAM_EXPANDED_TO_TRACK',
      targetId: doc.brand.teamId,
      metadata: {
        rolledOverCount,
        offSeasonCount,
        invitedCoHeadCoach: Boolean(cleanTrackName),
      },
    });

    return {
      ok: true,
      team: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
      rolledOverCount,
      offSeasonCount,
      ...(trackCoachInviteUrl ? { trackCoachInviteUrl } : {}),
      ...(trackCoachEmailStatus ? { trackCoachEmailStatus } : {}),
    };
  });

  if (outcome.ok && pendingTrackCoachEmail) {
    const sendRes = await sendEmailViaResend(pendingTrackCoachEmail);
    return {
      ...outcome,
      trackCoachEmailStatus: sendRes.status,
    };
  }
  return outcome;
}

/**
 * FERPA-Safe Coach Approval / Rejection for Parent-Child Linking:
 * Strictly restricts approval/rejection to HEAD_COACH or ORG_ADMIN and preserves
 * independent COPPA parental consent status (never bypasses consent verification).
 */
export async function approveParentChildLink(params: {
  callerSid: string;
  teamId: string;
  parentMembershipId: string;
  athleteMembershipId?: string;
  requestedChildName?: string;
  action?: 'APPROVE' | 'REJECT';
  originUrl: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  team?: TeamSummaryWithRole | null;
  error?: string;
}> {
  const mode = params.action === 'REJECT' ? 'REJECT' : 'APPROVE';
  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(params.teamId),
      null
    );
    if (!doc) {
      return { ok: false, statusCode: 404, error: 'Team not found.' };
    }
    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (
      !callerMem ||
      (callerMem.role !== 'HEAD_COACH' && callerMem.role !== 'ORG_ADMIN')
    ) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Only Head Coaches or Organization Admins can approve or reject parent-student links.',
      };
    }

    const parentMem = doc.memberships.find(
      (m) =>
        m.membershipId === params.parentMembershipId &&
        m.role === 'PARENT_FOLLOWER' &&
        m.status !== 'REVOKED'
    );
    if (!parentMem) {
      return { ok: false, statusCode: 404, error: 'Parent account not found on this team.' };
    }

    const existingQueue = normalizePendingChildNames(
      parentMem.pendingChildName,
      parentMem.pendingChildNames
    );
    const targetReqLower = params.requestedChildName?.trim().toLowerCase() || '';
    const removeResolvedFromQueue = (fallbackAthleteName?: string): string[] => {
      if (existingQueue.length === 0) return [];
      if (targetReqLower) {
        return existingQueue.filter((n) => n.toLowerCase() !== targetReqLower);
      }
      if (fallbackAthleteName) {
        const athLower = fallbackAthleteName.trim().toLowerCase();
        const exactFiltered = existingQueue.filter(
          (n) =>
            n.toLowerCase() !== athLower &&
            !athLower.includes(n.toLowerCase()) &&
            !n.toLowerCase().includes(athLower)
        );
        if (exactFiltered.length < existingQueue.length) return exactFiltered;
      }
      return existingQueue.slice(1);
    };

    if (mode === 'REJECT') {
      const remaining = targetReqLower ? removeResolvedFromQueue() : [];
      const linkedIds = resolveLinkedChildMembershipIds(doc.memberships, parentMem);
      const hasExistingLinkedChildren = Boolean(linkedIds && linkedIds.size > 0);
      parentMem.pendingChildNames = remaining.length > 0 ? remaining : undefined;
      parentMem.pendingChildName = remaining[0];
      if (!hasExistingLinkedChildren && remaining.length === 0) {
        parentMem.status = 'REVOKED';
        parentMem.leftAt = new Date().toISOString();
      }
      doc.updatedAt = new Date().toISOString();
      await saveTeamDocRaw(params.teamId, doc);
      await appendAuditLogAsync({
        teamId: params.teamId,
        actorSid: params.callerSid,
        action: 'PARENT_CHILD_LINK_REJECTED',
        targetId: parentMem.membershipId,
        metadata: {
          parentEmail: parentMem.invitedEmail || undefined,
          requestedChildName: params.requestedChildName || undefined,
        },
      });
      return {
        ok: true,
        team: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
      };
    }

    const parentEmail = parentMem.invitedEmail?.trim().toLowerCase();
    if (!parentEmail) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Parent account must have a verified email address before linking.',
      };
    }

    const athleteMem = doc.memberships.find(
      (m) =>
        m.membershipId === params.athleteMembershipId &&
        m.role === 'ATHLETE' &&
        m.status !== 'REVOKED'
    );
    if (!athleteMem) {
      return { ok: false, statusCode: 404, error: 'Target student-athlete not found on roster.' };
    }

    const existingGuardians = Array.isArray(athleteMem.guardians) ? [...athleteMem.guardians] : [];
    const alreadyPresent = existingGuardians.some(
      (g) => g.email?.trim().toLowerCase() === parentEmail
    );
    if (!alreadyPresent) {
      existingGuardians.push({
        name: parentMem.invitedName || 'Parent / Guardian',
        email: parentEmail,
        relationship: 'Parent / Guardian',
      });
    }
    athleteMem.guardians = existingGuardians;
    if (!athleteMem.parentGuardianEmail) {
      athleteMem.parentGuardianEmail = parentEmail;
    }
    const remainingAfterApprove = removeResolvedFromQueue(athleteMem.invitedName);
    parentMem.pendingChildNames =
      remainingAfterApprove.length > 0 ? remainingAfterApprove : undefined;
    parentMem.pendingChildName = remainingAfterApprove[0];

    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'PARENT_CHILD_LINK_APPROVED',
      targetId: athleteMem.membershipId,
      metadata: {
        parentMembershipId: parentMem.membershipId,
        requestedChildName: params.requestedChildName || undefined,
      },
    });

    return {
      ok: true,
      team: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}

/**
 * Allows an active PARENT_FOLLOWER to request linking an additional sibling
 * on the same team (queued for Head Coach / Org Admin approval).
 */
export async function requestAdditionalParentChildLink(params: {
  callerSid: string;
  teamId: string;
  studentName: string;
  originUrl: string;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  team?: TeamSummaryWithRole | null;
  error?: string;
}> {
  const cleanName = String(params.studentName || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  if (cleanName.length < 2) {
    return { ok: false, statusCode: 400, error: 'Enter your student-athlete’s name.' };
  }
  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(params.teamId),
      null
    );
    if (!doc) {
      return { ok: false, statusCode: 404, error: 'Team not found.' };
    }
    const parentMem = doc.memberships.find(
      (m) =>
        m.userSid === params.callerSid &&
        m.role === 'PARENT_FOLLOWER' &&
        m.status !== 'REVOKED'
    );
    if (!parentMem) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Only active parent or guardian accounts can request sibling links.',
      };
    }

    const linkedIds = resolveLinkedChildMembershipIds(doc.memberships, parentMem);
    const alreadyLinkedExact = doc.memberships.some(
      (m) =>
        linkedIds?.has(m.membershipId) &&
        m.invitedName.trim().toLowerCase().replace(/\s+/g, ' ') === cleanName.toLowerCase()
    );
    if (alreadyLinkedExact) {
      return {
        ok: false,
        statusCode: 400,
        error: `${cleanName} is already linked to your family hub.`,
      };
    }

    const nextQueue = normalizePendingChildNames(undefined, [
      ...(Array.isArray(parentMem.pendingChildNames) ? parentMem.pendingChildNames : []),
      ...(parentMem.pendingChildName ? [parentMem.pendingChildName] : []),
      cleanName,
    ]);
    parentMem.pendingChildNames = nextQueue;
    parentMem.pendingChildName = nextQueue[0];
    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'PARENT_CHILD_LINK_REQUESTED',
      targetId: parentMem.membershipId,
      metadata: {
        requestedChildName: cleanName,
        pendingCount: nextQueue.length,
      },
    });
    return {
      ok: true,
      team: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}

function buildSeasonRosterSnapshot(
  memberships: StoredMembershipInternal[]
): HistoricalSeasonRosterMember[] {
  return memberships
    .filter((m) => m.status !== 'REVOKED')
    .map((m) => ({
      membershipId: m.membershipId,
      invitedName: m.invitedName,
      role: m.role,
      squadGroup: m.squadGroup || 'Varsity',
      ...(m.eventGroup ? { eventGroup: m.eventGroup } : {}),
      ...(typeof m.graduationYear === 'number' ? { gradYear: m.graduationYear } : {}),
      status: m.status,
      ...(m.seedMarkOrFtp ? { seedMarkOrFtp: m.seedMarkOrFtp } : {}),
    }));
}

function normalizeSeasonCodeInput(
  raw: unknown,
  fallbackDiscipline?: TeamProgramDiscipline
): TeamSeasonCode {
  const s = String(raw || '').trim().toUpperCase();
  if (
    s === 'FALL_XC' ||
    s === 'WINTER_INDOOR' ||
    s === 'SPRING_TRACK' ||
    s === 'SUMMER_CLUB' ||
    s === 'CUSTOM'
  ) {
    return s;
  }
  return fallbackDiscipline === 'CROSS_COUNTRY' ? 'FALL_XC' : 'SPRING_TRACK';
}

function ensureTeamSeasonsSeeded(doc: StoredTeamDocument): TeamSeasonRecord[] {
  if (Array.isArray(doc.seasons) && doc.seasons.length > 0) {
    return doc.seasons;
  }
  const nowIso = new Date().toISOString();
  const initialSnapshot = buildSeasonRosterSnapshot(doc.memberships);
  const seasonCode: TeamSeasonCode =
    doc.brand.programDiscipline === 'CROSS_COUNTRY' ? 'FALL_XC' : 'SPRING_TRACK';
  const defaultSeason: TeamSeasonRecord = {
    seasonId: `season-init-${doc.brand.teamId}`,
    label: doc.brand.seasonLabel?.trim() || `${new Date().getFullYear()} Active Season`,
    seasonCode,
    programDiscipline: doc.brand.programDiscipline || 'TRACK_FIELD',
    startDate: doc.brand.createdAt?.slice(0, 10) || nowIso.slice(0, 10),
    isActive: true,
    rosterSnapshot: initialSnapshot,
    totalAthletes: initialSnapshot.filter((m) => m.role === 'ATHLETE').length,
    createdAt: doc.brand.createdAt || nowIso,
  };
  doc.seasons = [defaultSeason];
  doc.activeSeasonId = defaultSeason.seasonId;
  return doc.seasons;
}

export async function createTeamSeason(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  label: string;
  seasonCode?: string;
  programDiscipline?: TeamProgramDiscipline;
  startDate?: string;
  endDate?: string;
  setActive?: boolean;
  archiveCurrentActive?: boolean;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  season?: TeamSeasonRecord;
  team?: TeamSummaryWithRole | null;
  error?: string;
}> {
  const cleanLabel = String(params.label || '').trim().slice(0, 80);
  if (cleanLabel.length < 2) {
    return { ok: false, statusCode: 400, error: 'Enter a season label (e.g. Spring 2027 Track).' };
  }

  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(params.teamId),
      null
    );
    if (!doc) {
      return { ok: false, statusCode: 404, error: 'Team not found.' };
    }
    const actor = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status === 'ACTIVE'
    );
    if (!actor || !canManageTeamGovernanceRole(actor.role)) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Only Head Coaches or Organization Admins can create or switch team seasons.',
      };
    }

    const nowIso = new Date().toISOString();
    const seasons = ensureTeamSeasonsSeeded(doc).map((s) => ({ ...s }));
    const setActive = params.setActive !== false;
    const archiveCurrentActive = params.archiveCurrentActive !== false;
    const snapshot = buildSeasonRosterSnapshot(doc.memberships);

    if (setActive && archiveCurrentActive) {
      for (const s of seasons) {
        if (s.isActive) {
          s.isActive = false;
          s.archivedAt = nowIso;
          s.rosterSnapshot = snapshot;
          s.totalAthletes = snapshot.filter((m) => m.role === 'ATHLETE').length;
        }
      }
    }

    const programDiscipline =
      sanitizeProgramDiscipline(params.programDiscipline) ||
      doc.brand.programDiscipline ||
      'TRACK_FIELD';

    const newSeason: TeamSeasonRecord = {
      seasonId: `season-${crypto.randomBytes(4).toString('hex')}`,
      label: cleanLabel,
      seasonCode: normalizeSeasonCodeInput(params.seasonCode, programDiscipline),
      programDiscipline,
      ...(params.startDate ? { startDate: String(params.startDate).slice(0, 10) } : { startDate: nowIso.slice(0, 10) }),
      ...(params.endDate ? { endDate: String(params.endDate).slice(0, 10) } : {}),
      isActive: setActive,
      ...(!setActive ? { archivedAt: nowIso } : {}),
      rosterSnapshot: snapshot,
      totalAthletes: snapshot.filter((m) => m.role === 'ATHLETE').length,
      createdAt: nowIso,
    };

    doc.seasons = [newSeason, ...seasons];
    if (setActive) {
      doc.activeSeasonId = newSeason.seasonId;
      doc.brand.seasonLabel = cleanLabel;
      doc.brand.programDiscipline = programDiscipline;
    }
    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'TEAM_SEASON_CREATED',
      targetId: newSeason.seasonId,
      metadata: {
        label: newSeason.label,
        seasonCode: newSeason.seasonCode,
        isActive: newSeason.isActive,
        totalAthletes: newSeason.totalAthletes,
      },
    });
    return {
      ok: true,
      season: newSeason,
      team: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}

export async function updateTeamSeasonLifecycle(params: {
  callerSid: string;
  teamId: string;
  seasonId: string;
  originUrl: string;
  isActive: boolean;
  refreshSnapshot?: boolean;
}): Promise<{
  ok: boolean;
  statusCode?: number;
  season?: TeamSeasonRecord;
  team?: TeamSummaryWithRole | null;
  error?: string;
}> {
  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(params.teamId),
      null
    );
    if (!doc) {
      return { ok: false, statusCode: 404, error: 'Team not found.' };
    }
    const actor = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status === 'ACTIVE'
    );
    if (!actor || !canManageTeamGovernanceRole(actor.role)) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Only Head Coaches or Organization Admins can toggle season lifecycle.',
      };
    }

    const seasons = ensureTeamSeasonsSeeded(doc).map((s) => ({ ...s }));
    const target = seasons.find((s) => s.seasonId === params.seasonId);
    if (!target) {
      return { ok: false, statusCode: 404, error: 'Season not found.' };
    }

    const nowIso = new Date().toISOString();
    const snapshot = buildSeasonRosterSnapshot(doc.memberships);

    if (params.isActive) {
      for (const s of seasons) {
        if (s.seasonId !== target.seasonId && s.isActive) {
          s.isActive = false;
          s.archivedAt = nowIso;
          s.rosterSnapshot = snapshot;
          s.totalAthletes = snapshot.filter((m) => m.role === 'ATHLETE').length;
        }
      }
      target.isActive = true;
      delete target.archivedAt;
      if (params.refreshSnapshot) {
        target.rosterSnapshot = snapshot;
        target.totalAthletes = snapshot.filter((m) => m.role === 'ATHLETE').length;
      }
      doc.activeSeasonId = target.seasonId;
      doc.brand.seasonLabel = target.label;
    } else {
      target.isActive = false;
      target.archivedAt = nowIso;
      target.rosterSnapshot = snapshot;
      target.totalAthletes = snapshot.filter((m) => m.role === 'ATHLETE').length;
      if (doc.activeSeasonId === target.seasonId) {
        doc.activeSeasonId = seasons.find((s) => s.isActive)?.seasonId;
      }
    }

    doc.seasons = seasons;
    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: target.isActive ? 'TEAM_SEASON_ACTIVATED' : 'TEAM_SEASON_ARCHIVED',
      targetId: target.seasonId,
      metadata: {
        label: target.label,
        totalAthletes: target.totalAthletes,
      },
    });
    return {
      ok: true,
      season: target,
      team: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}
