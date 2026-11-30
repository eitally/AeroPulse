import crypto from 'crypto';
import type {
  TeamInjuryCaseRecord,
  TeamInjuryRtpStage,
  TeamInjurySourceRole,
  TeamSummaryWithRole,
} from '../src/types.ts';
import {
  normalizePainArea,
  stripClinicalNotesForRole,
} from '../src/physiology/injuryHubEngine.ts';
import {
  canViewSafeguardingMedicalRole,
  loadTeamDocRaw,
  projectTeamSummaryForCaller,
  resolveLinkedChildMembershipIds,
  saveTeamDocRaw,
} from './teamStoreCore.ts';
import { appendAuditLogAsync, withTeamRowLock } from './tokenVault.ts';

const VALID_RTP_STAGES = new Set<TeamInjuryRtpStage>([
  'OUT',
  'MODIFIED',
  'LIMITED',
  'CLEARED',
]);

const VALID_SEVERITIES = new Set<TeamInjuryCaseRecord['severity']>([
  'LOW',
  'MODERATE',
  'HIGH',
]);

const VALID_INJURY_SOURCES = new Set<TeamInjurySourceRole>([
  'MD_DOCTOR',
  'PHYSICAL_THERAPIST',
  'PARENT_GUARDIAN',
  'ATHLETE',
  'COACH',
  'ATHLETIC_TRAINER',
]);

function syncAthleteStatusFromInjuryCases(
  member: { status: string; membershipId: string },
  cases: TeamInjuryCaseRecord[]
): void {
  if (member.status === 'REVOKED' || member.status === 'ALUMNI') {
    return;
  }
  const activeCases = cases.filter((c) => c.membershipId === member.membershipId);
  if (activeCases.length === 0) return;

  const hasOutOrModified = activeCases.some(
    (c) => c.rtpStage === 'OUT' || c.rtpStage === 'MODIFIED'
  );
  if (hasOutOrModified) {
    member.status = 'INJURED';
    return;
  }

  const hasClearedOnly = activeCases.every((c) => c.rtpStage === 'CLEARED');
  if (hasClearedOnly && member.status === 'INJURED') {
    member.status = 'ACTIVE';
  }
}

export async function listTeamInjuryCases(params: {
  callerSid: string;
  teamId: string;
}): Promise<{
  ok: boolean;
  status?: number;
  cases?: TeamInjuryCaseRecord[];
  error?: string;
}> {
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) {
    return { ok: false, status: 404, error: 'Team not found.' };
  }

  const callerMem = doc.memberships.find(
    (m) => m.userSid === params.callerSid && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );
  if (!callerMem || !canViewSafeguardingMedicalRole(callerMem.role)) {
    return {
      ok: false,
      status: 403,
      error: 'Coach, Athletic Trainer, or Org Admin permissions required.',
    };
  }

  const cases = stripClinicalNotesForRole(doc.injuryCases || [], callerMem.role);
  return { ok: true, cases };
}

export async function upsertTeamInjuryCase(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  input: {
    id?: unknown;
    membershipId?: unknown;
    bodyRegion?: unknown;
    severity?: unknown;
    rtpStage?: unknown;
    restrictions?: unknown;
    coachGuidance?: unknown;
    privateClinicalNotes?: unknown;
    targetReturnDate?: unknown;
    reportedBySource?: unknown;
    pendingClearanceNote?: unknown;
  };
}): Promise<{
  ok: boolean;
  status?: number;
  injuryCase?: TeamInjuryCaseRecord;
  cases?: TeamInjuryCaseRecord[];
  team?: TeamSummaryWithRole | null;
  error?: string;
}> {
  const membershipId = String(params.input?.membershipId || '').trim();
  if (!membershipId) {
    return { ok: false, status: 400, error: 'Athlete membershipId is required.' };
  }

  const bodyRegion = normalizePainArea(params.input?.bodyRegion);
  if (!bodyRegion) {
    return {
      ok: false,
      status: 400,
      error: 'Valid 13-region bodyRegion is required.',
    };
  }

  const rawStage = String(params.input?.rtpStage || '').trim().toUpperCase() as TeamInjuryRtpStage;
  if (!VALID_RTP_STAGES.has(rawStage)) {
    return {
      ok: false,
      status: 400,
      error: 'rtpStage must be OUT, MODIFIED, LIMITED, or CLEARED.',
    };
  }

  const rawSeverity = String(params.input?.severity || 'MODERATE')
    .trim()
    .toUpperCase() as TeamInjuryCaseRecord['severity'];
  if (!VALID_SEVERITIES.has(rawSeverity)) {
    return {
      ok: false,
      status: 400,
      error: 'severity must be LOW, MODERATE, or HIGH.',
    };
  }

  const restrictions = String(params.input?.restrictions || '').trim().slice(0, 320);
  const coachGuidance = String(params.input?.coachGuidance || '').trim().slice(0, 400);
  const rawTargetDate = String(params.input?.targetReturnDate || '').trim().slice(0, 10);
  const targetReturnDate = /^\d{4}-\d{2}-\d{2}$/.test(rawTargetDate)
    ? rawTargetDate
    : undefined;
  const requestedId =
    typeof params.input?.id === 'string'
      ? params.input.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
      : '';

  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) {
      return { ok: false, status: 404, error: 'Team not found.' };
    }

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
    );
    const isStaff = Boolean(callerMem && canViewSafeguardingMedicalRole(callerMem.role));
    const isSelfAthlete = Boolean(
      callerMem && callerMem.role === 'ATHLETE' && callerMem.membershipId === membershipId
    );
    const linkedChildren = callerMem
      ? resolveLinkedChildMembershipIds(doc.memberships, callerMem)
      : null;
    const isLinkedParent = Boolean(
      callerMem && callerMem.role === 'PARENT_FOLLOWER' && linkedChildren?.has(membershipId)
    );
    if (!callerMem || (!isStaff && !isSelfAthlete && !isLinkedParent)) {
      return {
        ok: false,
        status: 403,
        error: 'Coach, Athletic Trainer, linked Parent/Guardian, or self Athlete permissions required.',
      };
    }

    const rawSource = String(params.input?.reportedBySource || '')
      .trim()
      .toUpperCase() as TeamInjurySourceRole;
    const defaultSource: TeamInjurySourceRole =
      callerMem.role === 'ATHLETIC_TRAINER'
        ? 'ATHLETIC_TRAINER'
        : callerMem.role === 'PARENT_FOLLOWER'
          ? 'PARENT_GUARDIAN'
          : callerMem.role === 'ATHLETE'
            ? 'ATHLETE'
            : 'COACH';
    const reportedBySource: TeamInjurySourceRole = VALID_INJURY_SOURCES.has(rawSource)
      ? rawSource
      : defaultSource;

    const targetMem = doc.memberships.find(
      (m) => m.membershipId === membershipId && m.status !== 'REVOKED'
    );
    if (!targetMem) {
      return { ok: false, status: 404, error: 'Athlete membership not found on this team.' };
    }

    const existingList = Array.isArray(doc.injuryCases) ? [...doc.injuryCases] : [];
    const existingCase = requestedId
      ? existingList.find((c) => c.id === requestedId)
      : undefined;
    if (existingCase && existingCase.membershipId !== targetMem.membershipId) {
      return {
        ok: false,
        status: 400,
        error: 'Injury case ID belongs to a different athlete membership.',
      };
    }

    const isTrainer = callerMem.role === 'ATHLETIC_TRAINER';
    const hasClinicalInput = params.input?.privateClinicalNotes !== undefined;
    const cleanClinicalInput = hasClinicalInput
      ? String(params.input?.privateClinicalNotes || '').trim().slice(0, 1200)
      : undefined;

    // Only ATHLETIC_TRAINER may read or write privateClinicalNotes; coach updates preserve existing AT notes untouched.
    const nextPrivateNotes = isTrainer
      ? hasClinicalInput
        ? cleanClinicalInput || undefined
        : existingCase?.privateClinicalNotes
      : existingCase?.privateClinicalNotes;

    const nowIso = new Date().toISOString();
    const existingUpdaterMem = existingCase?.updatedBySid
      ? doc.memberships.find((m) => m.userSid === existingCase.updatedBySid)
      : undefined;
    const isExistingStaffAuthored = Boolean(
      existingCase &&
        (existingCase.reportedBySource === 'COACH' ||
          existingCase.reportedBySource === 'ATHLETIC_TRAINER' ||
          (existingUpdaterMem && canViewSafeguardingMedicalRole(existingUpdaterMem.role)))
    );
    const isProtectedStaffOutOrModified = Boolean(
      !isStaff &&
        existingCase &&
        isExistingStaffAuthored &&
        (existingCase.rtpStage === 'OUT' || existingCase.rtpStage === 'MODIFIED')
    );
    const isBlockedNonStaffClearance = Boolean(!isStaff && rawStage === 'CLEARED');
    const clearanceRequestNote =
      typeof params.input?.pendingClearanceNote === 'string' &&
      params.input.pendingClearanceNote.trim()
        ? params.input.pendingClearanceNote.trim().slice(0, 400)
        : coachGuidance || restrictions || 'Clearance / status review requested.';
    const clearanceRequesterName = callerMem.invitedName || callerMem.role;

    let savedCase: TeamInjuryCaseRecord;
    if (isProtectedStaffOutOrModified && existingCase) {
      // Non-staff cannot directly overwrite or clear a staff-authored OUT/MODIFIED case;
      // preserve staff stage/restrictions and queue their note for Coach/AT confirmation.
      savedCase = {
        ...existingCase,
        pendingClearanceNote: clearanceRequestNote,
        pendingClearanceRequestedBy: clearanceRequesterName,
        updatedAt: nowIso,
      };
    } else {
      const effectiveStage: TeamInjuryRtpStage = isBlockedNonStaffClearance
        ? existingCase?.rtpStage && existingCase.rtpStage !== 'CLEARED'
          ? existingCase.rtpStage
          : 'LIMITED'
        : rawStage;

      savedCase = {
        id: existingCase?.id || requestedId || `inj_${crypto.randomBytes(6).toString('hex')}`,
        teamId: doc.brand.teamId,
        membershipId: targetMem.membershipId,
        athleteName: targetMem.invitedName,
        bodyRegion,
        severity: rawSeverity,
        rtpStage: effectiveStage,
        restrictions,
        coachGuidance,
        ...(nextPrivateNotes ? { privateClinicalNotes: nextPrivateNotes } : {}),
        ...(targetReturnDate ? { targetReturnDate } : {}),
        reportedBySource,
        ...(isBlockedNonStaffClearance
          ? {
              pendingClearanceNote: clearanceRequestNote,
              pendingClearanceRequestedBy: clearanceRequesterName,
            }
          : !isStaff && existingCase?.pendingClearanceNote
            ? {
                pendingClearanceNote: existingCase.pendingClearanceNote,
                ...(existingCase.pendingClearanceRequestedBy
                  ? { pendingClearanceRequestedBy: existingCase.pendingClearanceRequestedBy }
                  : {}),
              }
            : {}),
        createdAt: existingCase?.createdAt || nowIso,
        updatedAt: nowIso,
        updatedBySid: params.callerSid,
        updatedByName: callerMem.invitedName || callerMem.role,
      };
    }

    doc.injuryCases = [
      savedCase,
      ...existingList.filter((c) => c.id !== savedCase.id),
    ].slice(0, 200);

    if (savedCase.rtpStage === 'OUT' || savedCase.rtpStage === 'MODIFIED') {
      if (targetMem.status !== 'REVOKED' && targetMem.status !== 'ALUMNI') {
        targetMem.status = 'INJURED';
      }
    } else if (savedCase.rtpStage === 'CLEARED' && isStaff) {
      syncAthleteStatusFromInjuryCases(targetMem, doc.injuryCases);
    }

    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'INJURY_CASE_UPDATED',
      targetId: savedCase.id,
      metadata: {
        membershipId: targetMem.membershipId,
        athleteName: targetMem.invitedName,
        bodyRegion: savedCase.bodyRegion,
        severity: savedCase.severity,
        rtpStage: savedCase.rtpStage,
        isNew: !existingCase,
        hasClinicalNotes: Boolean(savedCase.privateClinicalNotes),
        pendingClearanceRequested: Boolean(
          isProtectedStaffOutOrModified || isBlockedNonStaffClearance
        ),
      },
    });

    const roleScopedCases = doc.injuryCases.filter((c) => {
      if (isStaff) return true;
      if (callerMem.role === 'PARENT_FOLLOWER') {
        return Boolean(linkedChildren && linkedChildren.has(c.membershipId));
      }
      return c.membershipId === callerMem.membershipId;
    });
    const visibleCases = stripClinicalNotesForRole(roleScopedCases, callerMem.role);
    const visibleCase = stripClinicalNotesForRole([savedCase], callerMem.role)[0];

    return {
      ok: true,
      injuryCase: visibleCase,
      cases: visibleCases,
      team: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}

export async function deleteTeamInjuryCase(params: {
  callerSid: string;
  teamId: string;
  caseId: string;
  originUrl: string;
}): Promise<{
  ok: boolean;
  status?: number;
  cases?: TeamInjuryCaseRecord[];
  team?: TeamSummaryWithRole | null;
  error?: string;
}> {
  const cleanCaseId = String(params.caseId || '').trim();
  if (!cleanCaseId) {
    return { ok: false, status: 400, error: 'Injury case ID is required.' };
  }

  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) {
      return { ok: false, status: 404, error: 'Team not found.' };
    }

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
    );
    const canDeleteInjuryRole =
      callerMem &&
      (callerMem.role === 'ATHLETIC_TRAINER' ||
        callerMem.role === 'HEAD_COACH' ||
        callerMem.role === 'ORG_ADMIN');
    if (!callerMem || !canDeleteInjuryRole) {
      return {
        ok: false,
        status: 403,
        error:
          'Athletic Trainer, Head Coach, or Org Admin permissions required to delete injury cases.',
      };
    }

    const existingList = Array.isArray(doc.injuryCases) ? doc.injuryCases : [];
    const targetCase = existingList.find((c) => c.id === cleanCaseId);
    if (!targetCase) {
      return { ok: false, status: 404, error: 'Injury case not found.' };
    }
    if (
      callerMem.role !== 'ATHLETIC_TRAINER' &&
      Boolean(targetCase.privateClinicalNotes && targetCase.privateClinicalNotes.trim())
    ) {
      return {
        ok: false,
        status: 403,
        error: 'Only an Athletic Trainer may delete an injury case containing private clinical notes.',
      };
    }

    doc.injuryCases = existingList.filter((c) => c.id !== cleanCaseId);

    const targetMem = doc.memberships.find((m) => m.membershipId === targetCase.membershipId);
    if (
      targetMem &&
      (targetCase.rtpStage === 'OUT' || targetCase.rtpStage === 'MODIFIED') &&
      targetMem.status === 'INJURED'
    ) {
      const stillOutOrModified = doc.injuryCases.some(
        (c) =>
          c.membershipId === targetMem.membershipId &&
          (c.rtpStage === 'OUT' || c.rtpStage === 'MODIFIED')
      );
      if (!stillOutOrModified) {
        targetMem.status = 'ACTIVE';
      }
    }

    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'INJURY_CASE_DELETED',
      targetId: cleanCaseId,
      metadata: {
        membershipId: targetCase.membershipId,
        bodyRegion: targetCase.bodyRegion,
      },
    });

    return {
      ok: true,
      cases: stripClinicalNotesForRole(doc.injuryCases, callerMem.role),
      team: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}
