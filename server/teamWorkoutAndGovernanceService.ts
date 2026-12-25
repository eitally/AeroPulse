import crypto from 'crypto';
import {
  sanitizeTelemetryForCleanRoom,
  stripSafeSportWeightAndBodyCompFields,
} from './cleanRoomFirewall.ts';
import { archiveCoachActivitiesForMember } from './athleteArchiveHelper.ts';
import { escapeHtml } from './securityUtils.ts';
import { evaluateSafeSportPatternWatch } from '../src/physiology/safeSportPatternWatchEngine.ts';
import { normalizePainArea } from '../src/physiology/injuryHubEngine.ts';
import { resolveAthleteAgeTier } from '../src/physiology/ageAndComplianceEngine.ts';
import {
  appendAuditLogAsync,
  listTeamAuditLogAsync,
  loadTenantVaultAsync,
  withTeamRowLock,
} from './tokenVault.ts';
import {
  sanitizePracticeVenueCategory,
  sanitizeScheduledTime,
  sanitizeSessionSlot,
} from '../src/utils/workoutScheduleUtils.ts';
import {
  isResendConfigured,
  sendEmailViaResend,
  withBoundedTimeout,
} from './teamEmailAndOtpService.ts';
import { dispatchTeamPushNotifications } from './pushNotificationService.ts';
import { isYouthSafeguardedOrgType } from './safeguardingHelpers.ts';
import {
  canProgramWorkoutsRole,
  canViewAuditLogRole,
  canViewSafeguardingMedicalRole,
  coarsenMinorActivityStartIso,
  getMemberGuardianEmails,
  loadTeamDocRaw,
  maskEmailForDisplay,
  projectTeamSummaryForCaller,
  sanitizeTargetEventGroups,
  saveTeamDocRaw,
  teamDocVaultKey,
  userTeamsVaultKey,
  type StoredMembershipInternal,
  type StoredTeamDocument,
  type UserTeamsIndex,
} from './teamStoreCore.ts';
import type {
  CoachDataSharingTier,
  CoachEventGroup,
  GuardianSafetyAlertRecord,
  PracticeVenueCategory,
  SessionCheckInRecord,
  SportCategory,
  TeamAthleteLiveSnapshot,
  TeamAuditLogEntry,
  TeamBroadcastWorkout,
  TeamSummaryWithRole,
  TeamWorkoutComment,
  TeamWorkoutLibraryCategory,
  TeamWorkoutLibraryTemplate,
  TrackWorkoutSpec,
  UnifiedActivity,
  WorkoutSessionSlot,
} from '../src/types.ts';

export async function updateTeamMemberEventGroup(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  membershipId: string;
  eventGroup?: CoachEventGroup | null;
  hasEventGroupUpdate?: boolean;
  squadGroup?: string | null;
  eligibleEventCodes?: string[] | null;
  hasEligibleEventCodesUpdate?: boolean;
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
    if (!callerMem || !canProgramWorkoutsRole(callerMem.role)) {
      return null;
    }

    const targetMem = doc.memberships.find(
      (m) => m.membershipId === params.membershipId && m.status !== 'REVOKED'
    );
    if (!targetMem) return null;

    if (params.hasEventGroupUpdate !== false && params.eventGroup !== undefined) {
      targetMem.eventGroup = params.eventGroup || undefined;
    }
    if (typeof params.squadGroup === 'string') {
      const cleanPod = params.squadGroup.trim().slice(0, 64);
      if (cleanPod) {
        targetMem.squadGroup = cleanPod;
      }
    }
    if (params.hasEligibleEventCodesUpdate) {
      const cleaned = Array.isArray(params.eligibleEventCodes)
        ? Array.from(
            new Set(
              params.eligibleEventCodes
                .map((c) => String(c || '').trim().slice(0, 24))
                .filter((c) => /^[A-Za-z0-9_ -]+$/.test(c))
            )
          ).slice(0, 16)
        : [];
      targetMem.eligibleEventCodes = cleaned.length > 0 ? cleaned : undefined;
    }
    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);
    return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl);
  });
}

export async function updateTeamMemberPhotoRelease(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  membershipId: string;
  photoReleaseOptOut: boolean;
}): Promise<{
  ok: boolean;
  status?: number;
  team?: TeamSummaryWithRole | null;
  error?: string;
}> {
  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(params.teamId),
      null
    );
    if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (!callerMem) {
      return { ok: false, status: 403, error: 'Team membership required.' };
    }

    const targetMem = doc.memberships.find(
      (m) => m.membershipId === params.membershipId && m.status !== 'REVOKED'
    );
    if (!targetMem) {
      return { ok: false, status: 404, error: 'Roster member not found.' };
    }

    const isStaff =
      canProgramWorkoutsRole(callerMem.role) || callerMem.role === 'ORG_ADMIN';
    const isSelf = callerMem.membershipId === targetMem.membershipId;
    const callerEmailLower = callerMem.invitedEmail?.trim().toLowerCase() || '';
    const isLinkedGuardian =
      callerMem.role === 'PARENT_FOLLOWER' &&
      Boolean(callerEmailLower) &&
      getMemberGuardianEmails(targetMem).includes(callerEmailLower);

    if (!isStaff && !isSelf && !isLinkedGuardian) {
      return {
        ok: false,
        status: 403,
        error: 'Only coaching staff, the athlete, or a linked guardian may update FERPA photo release status.',
      };
    }

    targetMem.photoReleaseOptOut = Boolean(params.photoReleaseOptOut);
    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);

    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'MEMBER_PHOTO_RELEASE_UPDATED',
      targetId: targetMem.membershipId,
      metadata: {
        athleteName: targetMem.invitedName,
        photoReleaseOptOut: targetMem.photoReleaseOptOut,
      },
    });

    return {
      ok: true,
      team: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}

export async function broadcastWorkoutToTeamSquad(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  targetSquadGroup: string;
  targetEventGroups?: CoachEventGroup[];
  targetMembershipIds?: string[];
  date: string;
  name: string;
  sportCategory: SportCategory;
  plannedDurationSecs: number;
  plannedLoad: number;
  workoutSyntax: string;
  description: string;
  scheduledTime?: string;
  sessionSlot?: WorkoutSessionSlot;
  locationName?: string;
  locationCategory?: PracticeVenueCategory;
  meetingNotes?: string;
  trackSpec?: TrackWorkoutSpec;
  athleteOverrides?: TeamBroadcastWorkout['athleteOverrides'];
  planBlockId?: string;
  planBlockName?: string;
  planWeekNum?: number;
  publishMode?: 'ROLLING_1W' | 'ROLLING_2W' | 'FULL_BLOCK';
  replaceSameDateTarget?: boolean;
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
    if (!callerMem || !canProgramWorkoutsRole(callerMem.role)) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const cleanTargets = Array.isArray(params.targetMembershipIds)
      ? params.targetMembershipIds.map((id) => String(id).trim()).filter(Boolean)
      : undefined;
    const cleanEventGroups = sanitizeTargetEventGroups(params.targetEventGroups);
    const dateStr = String(params.date || nowIso.slice(0, 10)).slice(0, 10);
    const targetSquadGroup = String(params.targetSquadGroup || 'ALL').trim() || 'ALL';
    const scheduledTime = sanitizeScheduledTime(params.scheduledTime);
    const sessionSlot = sanitizeSessionSlot(params.sessionSlot);
    const locationName = params.locationName
      ? String(params.locationName).trim().slice(0, 120)
      : undefined;
    const locationCategory = sanitizePracticeVenueCategory(params.locationCategory);
    const meetingNotes = params.meetingNotes
      ? String(params.meetingNotes).trim().slice(0, 240)
      : undefined;

    const workout: TeamBroadcastWorkout = {
      broadcastId: `bw_${crypto.randomBytes(6).toString('hex')}`,
      teamId: doc.brand.teamId,
      targetSquadGroup,
      ...(cleanEventGroups && cleanEventGroups.length > 0 ? { targetEventGroups: cleanEventGroups } : {}),
      ...(cleanTargets && cleanTargets.length > 0 ? { targetMembershipIds: cleanTargets } : {}),
      date: dateStr,
      name: String(params.name || 'Team Prescribed Session').trim().slice(0, 100),
      sportCategory: params.sportCategory || 'Running',
      plannedDurationSecs: Math.max(300, Number(params.plannedDurationSecs) || 3600),
      plannedLoad: Math.max(5, Number(params.plannedLoad) || 65),
      workoutSyntax: String(params.workoutSyntax || '').slice(0, 3000),
      description: String(params.description || '').slice(0, 1000),
      ...(scheduledTime ? { scheduledTime } : {}),
      ...(sessionSlot ? { sessionSlot } : {}),
      ...(locationName ? { locationName } : {}),
      ...(locationCategory ? { locationCategory } : {}),
      ...(meetingNotes ? { meetingNotes } : {}),
      ...(params.trackSpec ? { trackSpec: params.trackSpec } : {}),
      ...(params.athleteOverrides && Object.keys(params.athleteOverrides).length > 0
        ? { athleteOverrides: params.athleteOverrides }
        : {}),
      ...(params.planBlockId ? { planBlockId: String(params.planBlockId).slice(0, 80) } : {}),
      ...(params.planBlockName ? { planBlockName: String(params.planBlockName).slice(0, 120) } : {}),
      ...(typeof params.planWeekNum === 'number' ? { planWeekNum: params.planWeekNum } : {}),
      ...(params.publishMode ? { publishMode: params.publishMode } : {}),
      pushedByCoachName: callerMem.invitedName || doc.brand.coachDisplayName,
      createdAt: nowIso,
    };

    const eventGroupSignature = JSON.stringify((cleanEventGroups || []).slice().sort());
    const nextSlot = workout.sessionSlot || 'SINGLE';
    const existingFiltered = (doc.broadcastWorkouts || []).filter((bw) => {
      if (params.replaceSameDateTarget === false) return true;
      const sameDate = bw.date === dateStr;
      const sameSquad = bw.targetSquadGroup === targetSquadGroup;
      const sameGroups = JSON.stringify((bw.targetEventGroups || []).slice().sort()) === eventGroupSignature;
      const sameMembers =
        JSON.stringify((bw.targetMembershipIds || []).slice().sort()) ===
        JSON.stringify((cleanTargets || []).slice().sort());
      const sameSlot = (bw.sessionSlot || 'SINGLE') === nextSlot;
      const sameSport = (bw.sportCategory || 'Running') === workout.sportCategory;
      return !(sameDate && sameSquad && sameGroups && sameMembers && sameSlot && sameSport);
    });

    doc.broadcastWorkouts = [workout, ...existingFiltered].slice(0, 400);
    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);

    return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl);
  });
}

export async function broadcastWorkoutBatchToTeamSquad(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  targetSquadGroup: string;
  targetEventGroups?: CoachEventGroup[];
  targetMembershipIds?: string[];
  publishMode?: 'ROLLING_1W' | 'ROLLING_2W' | 'FULL_BLOCK';
  planBlockId?: string;
  planBlockName?: string;
  replaceExistingCohortRange?: boolean;
  workouts: Array<{
    date: string;
    name: string;
    sportCategory: SportCategory;
    plannedDurationSecs: number;
    plannedLoad: number;
    workoutSyntax: string;
    description: string;
    scheduledTime?: string;
    sessionSlot?: WorkoutSessionSlot;
    locationName?: string;
    locationCategory?: PracticeVenueCategory;
    meetingNotes?: string;
    trackSpec?: TrackWorkoutSpec;
    planWeekNum?: number;
  }>;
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
    if (!callerMem || !canProgramWorkoutsRole(callerMem.role)) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const cleanTargets = Array.isArray(params.targetMembershipIds)
      ? params.targetMembershipIds.map((id) => String(id).trim()).filter(Boolean)
      : undefined;
    const cleanEventGroups = sanitizeTargetEventGroups(params.targetEventGroups);
    const targetSquadGroup = String(params.targetSquadGroup || 'ALL').trim() || 'ALL';
    const cleanBlockId = params.planBlockId
      ? String(params.planBlockId).slice(0, 80)
      : `tm-blk-${Date.now()}`;
    const cleanBlockName = params.planBlockName
      ? String(params.planBlockName).slice(0, 120)
      : undefined;
    const publishMode =
      params.publishMode === 'ROLLING_1W' ||
      params.publishMode === 'ROLLING_2W' ||
      params.publishMode === 'FULL_BLOCK'
        ? params.publishMode
        : 'FULL_BLOCK';

    const createdWorkouts: TeamBroadcastWorkout[] = (params.workouts || [])
      .slice(0, 160)
      .map((w) => {
        const scheduledTime = sanitizeScheduledTime(w.scheduledTime);
        const sessionSlot = sanitizeSessionSlot(w.sessionSlot);
        const locationName = w.locationName ? String(w.locationName).trim().slice(0, 120) : undefined;
        const locationCategory = sanitizePracticeVenueCategory(w.locationCategory);
        const meetingNotes = w.meetingNotes ? String(w.meetingNotes).trim().slice(0, 240) : undefined;
        return {
          broadcastId: `bw_${crypto.randomBytes(6).toString('hex')}`,
          teamId: doc.brand.teamId,
          targetSquadGroup,
          ...(cleanEventGroups && cleanEventGroups.length > 0 ? { targetEventGroups: cleanEventGroups } : {}),
          ...(cleanTargets && cleanTargets.length > 0 ? { targetMembershipIds: cleanTargets } : {}),
          date: String(w.date || nowIso.slice(0, 10)).slice(0, 10),
          name: String(w.name || 'Team Prescribed Session').trim().slice(0, 100),
          sportCategory: w.sportCategory || 'Running',
          plannedDurationSecs: Math.max(300, Number(w.plannedDurationSecs) || 3600),
          plannedLoad: Math.max(5, Number(w.plannedLoad) || 65),
          workoutSyntax: String(w.workoutSyntax || '').slice(0, 3000),
          description: String(w.description || '').slice(0, 1000),
          ...(scheduledTime ? { scheduledTime } : {}),
          ...(sessionSlot ? { sessionSlot } : {}),
          ...(locationName ? { locationName } : {}),
          ...(locationCategory ? { locationCategory } : {}),
          ...(meetingNotes ? { meetingNotes } : {}),
          ...(w.trackSpec ? { trackSpec: w.trackSpec } : {}),
          planBlockId: cleanBlockId,
          ...(cleanBlockName ? { planBlockName: cleanBlockName } : {}),
          ...(typeof w.planWeekNum === 'number' ? { planWeekNum: w.planWeekNum } : {}),
          publishMode,
          pushedByCoachName: doc.brand.coachDisplayName,
          createdAt: nowIso,
        };
      });

    const eventGroupSignature = JSON.stringify((cleanEventGroups || []).slice().sort());
    const membersSignature = JSON.stringify((cleanTargets || []).slice().sort());
    const dates = createdWorkouts.map((c) => c.date).sort();
    const minDate = dates[0] || '';
    const maxDate = dates[dates.length - 1] || '';

    const existingFiltered = (doc.broadcastWorkouts || []).filter((bw) => {
      if (params.replaceExistingCohortRange === false || !minDate || !maxDate) return true;
      const inRange = bw.date >= minDate && bw.date <= maxDate;
      const sameSquad = bw.targetSquadGroup === targetSquadGroup;
      const sameGroups = JSON.stringify((bw.targetEventGroups || []).slice().sort()) === eventGroupSignature;
      const sameMembers = JSON.stringify((bw.targetMembershipIds || []).slice().sort()) === membersSignature;
      return !(inRange && sameSquad && sameGroups && sameMembers);
    });

    doc.broadcastWorkouts = [...createdWorkouts, ...existingFiltered].slice(0, 400);
    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);

    return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl);
  });
}

export async function updateBroadcastWorkoutOnTeam(params: {
  callerSid: string;
  teamId: string;
  broadcastId: string;
  originUrl: string;
  updates: {
    date?: string;
    name?: string;
    sportCategory?: SportCategory;
    plannedDurationSecs?: number;
    plannedLoad?: number;
    workoutSyntax?: string;
    description?: string;
    scheduledTime?: string | null;
    sessionSlot?: WorkoutSessionSlot | null;
    locationName?: string | null;
    locationCategory?: PracticeVenueCategory | null;
    meetingNotes?: string | null;
    trackSpec?: TrackWorkoutSpec | null;
  };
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
    if (!callerMem || !canProgramWorkoutsRole(callerMem.role)) {
      return null;
    }

    const cleanId = String(params.broadcastId || '').trim();
    const list = Array.isArray(doc.broadcastWorkouts) ? doc.broadcastWorkouts : [];
    const targetIdx = list.findIndex((bw) => bw.broadcastId === cleanId);
    if (targetIdx === -1) return null;

    const existing = list[targetIdx];
    const u = params.updates || {};
    const updatedWorkout: TeamBroadcastWorkout = {
      ...existing,
      ...(typeof u.date === 'string' && u.date.trim() ? { date: u.date.trim().slice(0, 10) } : {}),
      ...(typeof u.name === 'string' && u.name.trim()
        ? { name: u.name.trim().slice(0, 100) }
        : {}),
      ...(u.sportCategory ? { sportCategory: u.sportCategory } : {}),
      ...(typeof u.plannedDurationSecs === 'number' && Number.isFinite(u.plannedDurationSecs)
        ? { plannedDurationSecs: Math.max(60, Math.round(u.plannedDurationSecs)) }
        : {}),
      ...(typeof u.plannedLoad === 'number' && Number.isFinite(u.plannedLoad)
        ? { plannedLoad: Math.max(1, Math.round(u.plannedLoad)) }
        : {}),
      ...(typeof u.workoutSyntax === 'string'
        ? { workoutSyntax: u.workoutSyntax.slice(0, 3000) }
        : {}),
      ...(typeof u.description === 'string'
        ? { description: u.description.slice(0, 1000) }
        : {}),
      ...(u.trackSpec === null ? { trackSpec: undefined } : u.trackSpec ? { trackSpec: u.trackSpec } : {}),
    };

    if ('scheduledTime' in u) {
      const cleanTime = sanitizeScheduledTime(u.scheduledTime ?? undefined);
      if (cleanTime) updatedWorkout.scheduledTime = cleanTime;
      else delete updatedWorkout.scheduledTime;
    }
    if ('sessionSlot' in u) {
      const cleanSlot = sanitizeSessionSlot(u.sessionSlot ?? undefined);
      if (cleanSlot) updatedWorkout.sessionSlot = cleanSlot;
      else delete updatedWorkout.sessionSlot;
    }
    if ('locationName' in u) {
      const cleanLoc = u.locationName ? String(u.locationName).trim().slice(0, 120) : '';
      if (cleanLoc) updatedWorkout.locationName = cleanLoc;
      else delete updatedWorkout.locationName;
    }
    if ('locationCategory' in u) {
      const cleanCat = sanitizePracticeVenueCategory(u.locationCategory ?? undefined);
      if (cleanCat) updatedWorkout.locationCategory = cleanCat;
      else delete updatedWorkout.locationCategory;
    }
    if ('meetingNotes' in u) {
      const cleanNotes = u.meetingNotes ? String(u.meetingNotes).trim().slice(0, 240) : '';
      if (cleanNotes) updatedWorkout.meetingNotes = cleanNotes;
      else delete updatedWorkout.meetingNotes;
    }

    doc.broadcastWorkouts = [
      ...list.slice(0, targetIdx),
      updatedWorkout,
      ...list.slice(targetIdx + 1),
    ];
    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);

    return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl);
  });
}

export async function deleteBroadcastPlanBlockFromTeam(params: {
  callerSid: string;
  teamId: string;
  blockId: string;
  originUrl: string;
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
    if (!callerMem || !canProgramWorkoutsRole(callerMem.role)) {
      return null;
    }

    const cleanBlockId = String(params.blockId || '').trim();
    doc.broadcastWorkouts = (doc.broadcastWorkouts || []).filter(
      (bw) => bw.planBlockId !== cleanBlockId
    );
    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);

    return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl);
  });
}

export async function deleteBroadcastWorkoutFromTeam(params: {
  callerSid: string;
  teamId: string;
  broadcastId: string;
  originUrl: string;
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
    if (!callerMem || !canProgramWorkoutsRole(callerMem.role)) {
      return null;
    }

    const cleanBroadcastId = String(params.broadcastId || '').trim();
    doc.broadcastWorkouts = (doc.broadcastWorkouts || []).filter(
      (bw) => bw.broadcastId !== cleanBroadcastId
    );
    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);

    return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl);
  });
}

export async function recordCoachStopwatchActivities(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  entries: Array<{ membershipId: string; activity: UnifiedActivity }>;
}): Promise<TeamSummaryWithRole | null> {
  const archiveQueue: Array<{
    member: StoredMembershipInternal;
    activity: UnifiedActivity;
  }> = [];

  const summary = await withTeamRowLock(params.teamId, async () => {
    const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
      teamDocVaultKey(params.teamId),
      null
    );
    if (!doc) return null;

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (!callerMem || !canProgramWorkoutsRole(callerMem.role)) {
      return null;
    }

    const nowIso = new Date().toISOString();
    for (const entry of params.entries || []) {
      const cleanId = String(entry?.membershipId || '').trim();
      const rawAct = entry?.activity;
      if (!cleanId || !rawAct || !rawAct.id) continue;

      const mem = doc.memberships.find(
        (m) => m.membershipId === cleanId && m.status !== 'REVOKED'
      );
      if (!mem) continue;

      const enforceHideWeight = Boolean(doc.brand.defaultSafeSportShield || mem.isMinorU18);
      const cleanList = (sanitizeTelemetryForCleanRoom({ activities: [rawAct] }).activities ||
        []) as UnifiedActivity[];
      const safeActRaw = enforceHideWeight
        ? stripSafeSportWeightAndBodyCompFields(cleanList, { maskWellnessWeightKgZero: true })[0]
        : cleanList[0];
      if (!safeActRaw) continue;
      // Strip heavy 1Hz streams and dense routeLatLngs before persisting into StoredTeamDocument
      const safeAct: UnifiedActivity = {
        ...safeActRaw,
        streams: undefined,
        routeLatLngs: undefined,
      };

      const prevRecorded = Array.isArray(mem.coachRecordedActivities)
        ? mem.coachRecordedActivities
        : [];
      mem.coachRecordedActivities = [
        safeAct,
        ...prevRecorded.filter((a) => a.id !== safeAct.id),
      ].slice(0, 50);

      archiveQueue.push({ member: { ...mem }, activity: safeAct });

      const baseSnap: TeamAthleteLiveSnapshot = mem.liveSnapshot || {
        updatedAt: nowIso,
        hasConnectedWatch: false,
        verdictLabel: 'Coach Track Session',
        readinessScore: 80,
        ctl: 0,
        atl: 0,
        tsb: 0,
        acuteLoad7d: 0,
        lowAerobicPct: 80,
        highAerobicPct: 15,
        neuromuscularPct: 5,
        caraHours7d: 0,
        safeSportHideWeight: enforceHideWeight,
        sharingTier: mem.sharingTier || 'SUMMARY_ONLY',
        activities: [],
      };
      const prevSnapActs = Array.isArray(baseSnap.activities) ? baseSnap.activities : [];
      mem.liveSnapshot = {
        ...baseSnap,
        updatedAt: nowIso,
        safeSportHideWeight: baseSnap.safeSportHideWeight || enforceHideWeight,
        activities: [safeAct, ...prevSnapActs.filter((a) => a.id !== safeAct.id)].slice(0, 30),
      };
    }

    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);
    return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl);
  });

  for (const item of archiveQueue) {
    await archiveCoachActivitiesForMember(item.member, [item.activity]).catch(() => undefined);
  }
  return summary;
}

/**
 * Produces coach-consented activity summaries according to the athlete's chosen sharing tier.
 * Always strips Strava social metadata (kudos, comments, segments), and strips GPS polylines/latlngs
 * unless the athlete explicitly selected `FULL_STREAMS` AND `privacySettings.shareGpsRoutes !== 'PRIVATE'`
 * on first-party/clean-room eligible workouts.
 */
function buildConsentedCoachActivities(
  rawActivities: UnifiedActivity[] | undefined,
  sharingTier: CoachDataSharingTier,
  allowGpsRoutes: boolean,
  isMinorSafeguarded = false
): UnifiedActivity[] {
  if (!Array.isArray(rawActivities) || sharingTier === 'LOAD_ONLY') {
    return [];
  }
  const sortedNewestFirst = [...rawActivities].sort((a, b) =>
    String(b?.startDateLocal || '').localeCompare(String(a?.startDateLocal || ''))
  );
  const newest25 = sortedNewestFirst.slice(0, 25);
  const cleanRoomPayload = sanitizeTelemetryForCleanRoom({
    activities: newest25,
  });
  const cleanRoomActivities = (
    Array.isArray(cleanRoomPayload.activities) ? cleanRoomPayload.activities : []
  ) as UnifiedActivity[];
  const firstPartyIds = new Set(
    cleanRoomActivities.map((a) => String(a?.id || ''))
  );

  // Clean-Room & Strava Nov 2024 API Compliance: never forward Strava-sourced activities
  // into cross-user coach snapshots; FULL_STREAMS unlocks 1Hz streams & GPS on first-party hardware only.
  const sourceList = cleanRoomActivities;

  return sourceList.map((act) => {
    const isFirstParty = firstPartyIds.has(String(act.id || ''));
    const includeGps = sharingTier === 'FULL_STREAMS' && allowGpsRoutes && isFirstParty;
    const sanitized: UnifiedActivity = {
      ...act,
      startDateLocal: isMinorSafeguarded
        ? coarsenMinorActivityStartIso(act.startDateLocal)
        : act.startDateLocal,
      // Always strip Strava social/segment/gear payloads from cross-user coach snapshots (Strava Nov 2024 Developer Agreement Sec 5.3)
      kudoers: undefined,
      comments: undefined,
      segmentEfforts: [],
      gearName: isFirstParty ? act.gearName : undefined,
      summaryPolyline: includeGps && !isMinorSafeguarded ? act.summaryPolyline : undefined,
      // Always strip heavy raw 1Hz streams and dense routeLatLngs from StoredTeamDocument
      // so monolithic team payloads never breach Vercel's 4.5 MB response limit.
      routeLatLngs: undefined,
      startLatLng: includeGps && !isMinorSafeguarded ? act.startLatLng : undefined,
      endLatLng: includeGps && !isMinorSafeguarded ? act.endLatLng : undefined,
      streams: undefined,
    };
    return sanitized;
  });
}

export async function syncAthleteSnapshotAcrossTeams(params: {
  callerSid: string;
  originUrl: string;
  athleteName?: string;
  verifiedUserBirthMonthYear?: string;
  snapshot: Partial<TeamAthleteLiveSnapshot>;
}): Promise<TeamSummaryWithRole[]> {
  const userIdx = await loadTenantVaultAsync<UserTeamsIndex>(
    userTeamsVaultKey(params.callerSid),
    {
      teamIds: [],
      updatedAt: '',
    }
  );
  if (userIdx.teamIds.length === 0) return [];

  const nowIso = new Date().toISOString();
  const summaries: TeamSummaryWithRole[] = [];

  for (const teamId of userIdx.teamIds) {
    let pendingSafetyEmail: {
      alertId: string;
      email: { to: string; subject: string; html: string; text: string };
    } | null = null;

    let proj = await withTeamRowLock(teamId, async () => {
      const doc = await loadTenantVaultAsync<StoredTeamDocument | null>(
        teamDocVaultKey(teamId),
        null
      );
      if (!doc) return null;

      const mem = doc.memberships.find(
        (m) =>
          m.userSid === params.callerSid &&
          m.status !== 'REVOKED' &&
          m.status !== 'ALUMNI'
      );
      if (!mem) return null;

      const canonicalBirthMonthYear =
        mem.birthMonthYear ||
        params.verifiedUserBirthMonthYear ||
        (mem.isMinorU18 || mem.birthYear ? undefined : params.snapshot.birthMonthYear);
      const ageCompliance = resolveAthleteAgeTier({
        birthMonthYear: canonicalBirthMonthYear,
        birthYear: mem.birthYear,
        orgType: doc.brand.orgType,
        graduationYear: mem.graduationYear,
        now: nowIso,
      });

      // Automatic High School senior graduation rollover after July 15 -> stop leaking live biometrics
      if (ageCompliance.shouldAutoGraduateHs) {
        mem.status = 'ALUMNI';
        mem.graduatedAt = nowIso;
        mem.liveSnapshot = undefined;
        doc.updatedAt = nowIso;
        await saveTeamDocRaw(teamId, doc);
        return null;
      }

      const effectiveIsMinor =
        ageCompliance.ageTier === 'UNKNOWN'
          ? Boolean(mem.isMinorU18)
          : ageCompliance.isMinorU18;
      mem.isMinorU18 = effectiveIsMinor;
      if (ageCompliance.birthMonthYear && !mem.birthMonthYear) {
        mem.birthMonthYear = ageCompliance.birthMonthYear;
      }
      if (ageCompliance.ageTier === 'ADULT_18_PLUS' && mem.parentConsentStatus === 'PENDING') {
        mem.parentConsentStatus = 'NOT_REQUIRED';
        mem.parentConsentToken = undefined;
        mem.parentConsentTokenHash = undefined;
      }

      const quarantineMinorPendingConsent = Boolean(
        effectiveIsMinor && mem.parentConsentStatus !== 'ACKNOWLEDGED'
      );

      let effectiveTier: CoachDataSharingTier = quarantineMinorPendingConsent
        ? 'LOAD_ONLY'
        : params.snapshot.sharingTier || mem.sharingTier || 'SUMMARY_ONLY';
      if (params.snapshot.sharingTier && !quarantineMinorPendingConsent) {
        mem.sharingTier = params.snapshot.sharingTier;
      } else if (!mem.sharingTier) {
        mem.sharingTier = effectiveTier;
      }

      const enforceHideWeight = Boolean(
        doc.brand.defaultSafeSportShield ||
          effectiveIsMinor ||
          params.snapshot.safeSportHideWeight
      );

      const priv = params.snapshot.privacySettings;
      const hidePrivateWellness = priv?.shareWellnessAndHrv === 'PRIVATE';
      const isMinorSafeguarded = Boolean(
        effectiveIsMinor || isYouthSafeguardedOrgType(doc.brand.orgType)
      );
      // U18 / K-12 defaults GPS sharing to PRIVATE unless explicitly opted in on first-party hardware
      const allowGpsRoutes = isMinorSafeguarded
        ? Boolean(
            priv &&
              (priv.shareGpsRoutes === 'COACHES_ONLY' ||
                priv.shareGpsRoutes === 'ALL_CONNECTIONS') &&
              !priv.stravaComplianceShield
          )
        : !priv || (priv.shareGpsRoutes !== 'PRIVATE' && !priv.stravaComplianceShield);

      const rawCoachActivities = buildConsentedCoachActivities(
        params.snapshot.activities,
        effectiveTier,
        allowGpsRoutes,
        isMinorSafeguarded
      );
      const coachActivities = enforceHideWeight
        ? stripSafeSportWeightAndBodyCompFields(rawCoachActivities, {
            maskWellnessWeightKgZero: true,
          })
        : rawCoachActivities;

      const rawSanitizedWellness =
        quarantineMinorPendingConsent ||
        hidePrivateWellness ||
        !Array.isArray(params.snapshot.wellnessDays)
          ? undefined
          : params.snapshot.wellnessDays.slice(-56);
      const sanitizedWellness =
        rawSanitizedWellness && enforceHideWeight
          ? stripSafeSportWeightAndBodyCompFields(rawSanitizedWellness, {
              maskWellnessWeightKgZero: true,
            })
          : rawSanitizedWellness;

      // Run SafeSport Pattern Watch ONLY on post-Clean-Room-strip consented activities
      // (never on raw pre-strip params.snapshot.activities).
      const watchReport = evaluateSafeSportPatternWatch({
        activities: coachActivities,
        wellnessDays: sanitizedWellness,
        isMinorU18: effectiveIsMinor,
        hasParentGuardianCc: Boolean(getMemberGuardianEmails(mem).length > 0 && effectiveIsMinor),
        hasAthleticTrainer:
          isYouthSafeguardedOrgType(doc.brand.orgType) || doc.brand.orgType === 'COLLEGIATE',
      });

      if (params.athleteName?.trim() && mem.invitedName === 'Team Athlete') {
        mem.invitedName = params.athleteName.trim().slice(0, 64);
      }

      const sanitizedCheckIns: SessionCheckInRecord[] | undefined =
        quarantineMinorPendingConsent || hidePrivateWellness
          ? undefined
          : Array.isArray(params.snapshot.sessionCheckIns)
            ? params.snapshot.sessionCheckIns.slice(0, 28).map((c) => {
                const validArea = normalizePainArea(c?.painArea);
                const validLegFeel =
                  c?.legFeel === 'FRESH' || c?.legFeel === 'NORMAL' || c?.legFeel === 'HEAVY'
                    ? c.legFeel
                    : undefined;
                const validRitualSlot =
                  c?.ritualSlot === 'MORNING' ||
                  c?.ritualSlot === 'POST_SESSION' ||
                  c?.ritualSlot === 'TONIGHT'
                    ? c.ritualSlot
                    : undefined;
                const rawSleepTarget = Number(c?.sleepTargetHours);
                const validSleepTarget =
                  Number.isFinite(rawSleepTarget) && rawSleepTarget >= 5 && rawSleepTarget <= 12
                    ? Number(rawSleepTarget.toFixed(1))
                    : undefined;
                const rawRpe = Number(c?.rpe);
                const validRpe = Number.isFinite(rawRpe)
                  ? Math.max(0, Math.min(10, Math.round(rawRpe)))
                  : 5;
                const rawSleepQuality = Number(c?.sleepQuality);
                const roundedSleepQuality = Math.round(rawSleepQuality);
                const validSleepQuality =
                  Number.isFinite(rawSleepQuality) &&
                  roundedSleepQuality >= 1 &&
                  roundedSleepQuality <= 5
                    ? (roundedSleepQuality as 1 | 2 | 3 | 4 | 5)
                    : undefined;
                const rawSleepHours = Number(c?.sleepHours);
                const validSleepHours =
                  Number.isFinite(rawSleepHours) && rawSleepHours >= 3 && rawSleepHours <= 14
                    ? Number(rawSleepHours.toFixed(1))
                    : undefined;
                const validLocationName =
                  typeof c?.locationName === 'string' && c.locationName.trim()
                    ? c.locationName.trim().slice(0, 120)
                    : undefined;
                return {
                  id: String(c?.id || `chk-${Date.now()}`).slice(0, 64),
                  date: String(c?.date || nowIso.slice(0, 10)).slice(0, 10),
                  ...(c?.plannedEventId ? { plannedEventId: String(c.plannedEventId).slice(0, 64) } : {}),
                  ...(c?.workoutName ? { workoutName: String(c.workoutName).slice(0, 100) } : {}),
                  rpe: validRpe,
                  ...(validSleepQuality !== undefined ? { sleepQuality: validSleepQuality } : {}),
                  ...(validSleepHours !== undefined ? { sleepHours: validSleepHours } : {}),
                  ...(validLocationName ? { locationName: validLocationName } : {}),
                  painFlag: Boolean(c?.painFlag),
                  ...(validArea ? { painArea: validArea } : {}),
                  ...(c?.sorenessNote ? { sorenessNote: String(c.sorenessNote).slice(0, 140) } : {}),
                  ...(c?.autoSwappedToRecovery ? { autoSwappedToRecovery: true } : {}),
                  ...(validLegFeel ? { legFeel: validLegFeel } : {}),
                  ...(c?.lifeStressFlag ? { lifeStressFlag: true } : {}),
                  ...(validSleepTarget ? { sleepTargetHours: validSleepTarget } : {}),
                  ...(c?.tomorrowLocked ? { tomorrowLocked: true } : {}),
                  ...(validRitualSlot ? { ritualSlot: validRitualSlot } : {}),
                  createdAt: String(c?.createdAt || nowIso).slice(0, 40),
                };
              })
            : mem.liveSnapshot?.sessionCheckIns;

      const assembledSnapshot: TeamAthleteLiveSnapshot = {
        updatedAt: nowIso,
        hasConnectedWatch: Boolean(params.snapshot.hasConnectedWatch),
        verdictLabel: quarantineMinorPendingConsent
          ? 'Awaiting Parent Consent'
          : String(params.snapshot.verdictLabel || 'Active').slice(0, 48),
        readinessScore: quarantineMinorPendingConsent
          ? 0
          : Number(params.snapshot.readinessScore ?? 0),
        ctl: Number(params.snapshot.ctl ?? 0),
        atl: Number(params.snapshot.atl ?? 0),
        tsb: Number(params.snapshot.tsb ?? 0),
        acuteLoad7d: Number(params.snapshot.acuteLoad7d ?? 0),
        lowAerobicPct: Number(params.snapshot.lowAerobicPct ?? 0),
        highAerobicPct: Number(params.snapshot.highAerobicPct ?? 0),
        neuromuscularPct: Number(params.snapshot.neuromuscularPct ?? 0),
        caraHours7d: Number(params.snapshot.caraHours7d ?? 0),
        ftpWatts: params.snapshot.ftpWatts,
        thresholdPaceSecsPerKm: params.snapshot.thresholdPaceSecsPerKm,
        safeSportHideWeight: enforceHideWeight,
        sharingTier: effectiveTier,
        privacySettings: priv,
        wellnessDays: sanitizedWellness,
        activities: coachActivities,
        ...(sanitizedCheckIns && sanitizedCheckIns.length > 0
          ? { sessionCheckIns: sanitizedCheckIns }
          : {}),
        safeSportWatch: {
          trafficLight: watchReport.trafficLight,
          coachSafeSummaryLabel: watchReport.coachSafeSummaryLabel,
          privateAlertForSelfAndParentOnly: watchReport,
        },
      };
      mem.liveSnapshot = enforceHideWeight
        ? stripSafeSportWeightAndBodyCompFields(assembledSnapshot, {
            maskWellnessWeightKgZero: true,
          })
        : assembledSnapshot;

      const latestPainCheckIn = Array.isArray(params.snapshot.sessionCheckIns)
        ? params.snapshot.sessionCheckIns.find((c) => Boolean(c?.painFlag))
        : undefined;
      if (
        latestPainCheckIn &&
        (effectiveIsMinor || isYouthSafeguardedOrgType(doc.brand.orgType))
      ) {
        const painCheckInId = String(latestPainCheckIn.id || '').slice(0, 64);
        const existingAlerts = Array.isArray(doc.guardianSafetyAlerts)
          ? doc.guardianSafetyAlerts
          : [];
        const alreadyRecorded =
          Boolean(painCheckInId) &&
          existingAlerts.some(
            (a) =>
              a.sourceCheckInId === painCheckInId &&
              a.targetMembershipId === mem.membershipId
          );
        if (!alreadyRecorded) {
          const painArea = latestPainCheckIn.painArea || 'OTHER';
          const guardianEmail = getMemberGuardianEmails(mem)[0];
          const deliveryStatus: GuardianSafetyAlertRecord['deliveryStatus'] =
            guardianEmail ? 'LOCAL_LOGGED' : 'NO_GUARDIAN_ON_FILE';
          const alertSummary = `${mem.invitedName} flagged ${painArea} pain (${latestPainCheckIn.autoSwappedToRecovery ? 'auto-swapped to low-impact recovery' : 'safety review requested'}).`;
          const alertId = `gsa_${crypto.randomBytes(6).toString('hex')}`;
          if (guardianEmail && isResendConfigured()) {
            pendingSafetyEmail = {
              alertId,
              email: {
                to: guardianEmail,
                subject: `[MeetReady Safety Alert] ${mem.invitedName} · ${doc.brand.shortName}`,
                html: `<p>${escapeHtml(alertSummary)}</p><p>Logged inside ${escapeHtml(doc.brand.name)} under U18 Safe-Sport &amp; Guardian visibility.</p>`,
                text: `${alertSummary}\nTeam: ${doc.brand.name}`,
              },
            };
          }
          const alertRecord: GuardianSafetyAlertRecord = {
            id: alertId,
            teamId: doc.brand.teamId,
            targetMembershipId: mem.membershipId,
            athleteName: mem.invitedName,
            ...(painCheckInId ? { sourceCheckInId: painCheckInId } : {}),
            severity: 'CAUTION',
            category: 'PAIN_FLAG',
            summary: alertSummary,
            painLocation: painArea,
            guardianEmailMasked: maskEmailForDisplay(guardianEmail),
            deliveryStatus,
            createdAt: nowIso,
          };
          doc.guardianSafetyAlerts = [alertRecord, ...existingAlerts].slice(0, 120);
          await appendAuditLogAsync({
            teamId: doc.brand.teamId,
            actorSid: params.callerSid,
            action: 'GUARDIAN_SAFETY_ALERT',
            targetId: mem.membershipId,
            metadata: {
              category: alertRecord.category,
              painLocation: painArea,
              deliveryStatus,
            },
          });
        }
      }

      doc.updatedAt = nowIso;
      await saveTeamDocRaw(teamId, doc);
      return projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl);
    });

    const safetyEmailJob = pendingSafetyEmail as {
      alertId: string;
      email: { to: string; subject: string; html: string; text: string };
    } | null;
    if (safetyEmailJob) {
      const sendRes = await withBoundedTimeout(
        sendEmailViaResend(safetyEmailJob.email),
        8000,
        'sync-guardian-safety-alert-email'
      ).catch(() => null);
      if (sendRes?.delivered) {
        const refreshed = await withTeamRowLock(teamId, async () => {
          const freshDoc = await loadTeamDocRaw(teamId);
          if (!freshDoc) return null;
          const targetAlert = (freshDoc.guardianSafetyAlerts || []).find(
            (a) => a.id === safetyEmailJob.alertId
          );
          if (targetAlert) {
            targetAlert.deliveryStatus = 'SENT';
            freshDoc.updatedAt = new Date().toISOString();
            await saveTeamDocRaw(teamId, freshDoc);
          }
          return projectTeamSummaryForCaller(freshDoc, params.callerSid, params.originUrl);
        });
        if (refreshed) proj = refreshed;
      }
    }

    if (proj) summaries.push(proj);
  }

  return summaries;
}

/**
 * Allows coaching/athletic training staff or an athlete to record a guardian-visible safety alert
 * (e.g., pain flag, high ACWR strain, or medical return-to-play caution).
 */
export async function recordGuardianSafetyAlert(params: {
  callerSid: string;
  teamId: string;
  targetMembershipId: string;
  category: GuardianSafetyAlertRecord['category'];
  severity: GuardianSafetyAlertRecord['severity'];
  summary: string;
  painLocation?: string;
  originUrl: string;
}): Promise<{
  ok: boolean;
  alert?: GuardianSafetyAlertRecord;
  summary?: TeamSummaryWithRole | null;
  error?: string;
}> {
  let pendingAlertEmail: {
    alertId: string;
    email: { to: string; subject: string; html: string; text: string };
  } | null = null;

  const lockedResult = await withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) return { ok: false as const, error: 'Team not found.' };

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (!callerMem) return { ok: false as const, error: 'Not a member of this team.' };

    const target = doc.memberships.find(
      (m) => m.membershipId === params.targetMembershipId && m.status !== 'REVOKED'
    );
    if (!target) return { ok: false as const, error: 'Target athlete not found.' };

    const isSelf = target.userSid === params.callerSid;
    if (!isSelf && !canViewSafeguardingMedicalRole(callerMem.role)) {
      return { ok: false as const, error: 'Coach or Athletic Trainer permission required.' };
    }

    const nowIso = new Date().toISOString();
    const guardianEmail = getMemberGuardianEmails(target)[0];
    const cleanSummary = String(params.summary || '').trim().slice(0, 280);
    if (!cleanSummary) {
      return { ok: false as const, error: 'Safety alert summary is required.' };
    }

    const deliveryStatus: GuardianSafetyAlertRecord['deliveryStatus'] =
      guardianEmail ? 'LOCAL_LOGGED' : 'NO_GUARDIAN_ON_FILE';
    const alertId = `gsa_${crypto.randomBytes(6).toString('hex')}`;
    if (guardianEmail && isResendConfigured()) {
      pendingAlertEmail = {
        alertId,
        email: {
          to: guardianEmail,
          subject: `[MeetReady Safety Alert] ${target.invitedName} · ${doc.brand.shortName}`,
          html: `<p>${escapeHtml(cleanSummary)}</p><p>Reported via ${escapeHtml(doc.brand.name)} Safeguarding Desk.</p>`,
          text: `${cleanSummary}\nTeam: ${doc.brand.name}`,
        },
      };
    }

    const alertRecord: GuardianSafetyAlertRecord = {
      id: alertId,
      teamId: doc.brand.teamId,
      targetMembershipId: target.membershipId,
      athleteName: target.invitedName,
      severity: params.severity === 'HIGH' ? 'HIGH' : 'CAUTION',
      category:
        params.category === 'HIGH_STRAIN' || params.category === 'SAFE_SPORT_WATCH'
          ? params.category
          : 'PAIN_FLAG',
      summary: cleanSummary,
      ...(params.painLocation
        ? { painLocation: String(params.painLocation).trim().slice(0, 32) }
        : {}),
      guardianEmailMasked: maskEmailForDisplay(guardianEmail),
      deliveryStatus,
      createdAt: nowIso,
    };

    doc.guardianSafetyAlerts = [alertRecord, ...(doc.guardianSafetyAlerts || [])].slice(0, 120);
    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'GUARDIAN_SAFETY_ALERT',
      targetId: target.membershipId,
      metadata: {
        category: alertRecord.category,
        severity: alertRecord.severity,
        deliveryStatus,
      },
    });

    return {
      ok: true as const,
      alert: alertRecord,
      summary: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });

  if (!lockedResult.ok) {
    return lockedResult;
  }

  const emailJob = pendingAlertEmail as {
    alertId: string;
    email: { to: string; subject: string; html: string; text: string };
  } | null;
  if (emailJob) {
    const sendRes = await withBoundedTimeout(
      sendEmailViaResend(emailJob.email),
      8000,
      'guardian-safety-alert-email'
    ).catch(() => null);
    if (sendRes?.delivered) {
      const refreshedSummary = await withTeamRowLock(params.teamId, async () => {
        const freshDoc = await loadTeamDocRaw(params.teamId);
        if (!freshDoc) return null;
        const targetAlert = (freshDoc.guardianSafetyAlerts || []).find(
          (a) => a.id === emailJob.alertId
        );
        if (targetAlert) {
          targetAlert.deliveryStatus = 'SENT';
          freshDoc.updatedAt = new Date().toISOString();
          await saveTeamDocRaw(params.teamId, freshDoc);
        }
        return projectTeamSummaryForCaller(freshDoc, params.callerSid, params.originUrl);
      });
      lockedResult.alert.deliveryStatus = 'SENT';
      if (refreshedSummary) {
        lockedResult.summary = refreshedSummary;
      }
    }
  }

  return lockedResult;
}

export async function listTeamWorkoutLibrary(params: {
  callerSid: string;
  teamId: string;
}): Promise<{ ok: boolean; templates?: TeamWorkoutLibraryTemplate[]; error?: string }> {
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) return { ok: false, error: 'Team not found.' };
  const callerMem = doc.memberships.find(
    (m) => m.userSid === params.callerSid && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );
  if (!callerMem) return { ok: false, error: 'Active team membership required.' };
  if (callerMem.role === 'PARENT_FOLLOWER') {
    return {
      ok: false,
      error: 'Workout Library is restricted to active athletes and coaching staff.',
    };
  }
  return { ok: true, templates: doc.workoutLibrary || [] };
}

export async function saveTeamWorkoutLibraryTemplate(params: {
  callerSid: string;
  teamId: string;
  originUrl: string;
  template: {
    id?: string;
    name: string;
    category: TeamWorkoutLibraryCategory;
    sportCategory: SportCategory;
    workoutSyntax: string;
    description: string;
    plannedDurationSecs: number;
    plannedLoad: number;
    trackSpec?: TrackWorkoutSpec;
  };
}): Promise<{
  ok: boolean;
  status?: number;
  template?: TeamWorkoutLibraryTemplate;
  summary?: TeamSummaryWithRole | null;
  error?: string;
}> {
  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (!callerMem || !canProgramWorkoutsRole(callerMem.role)) {
      return {
        ok: false,
        status: 403,
        error: 'Only Head or Assistant Coaches may edit the team Workout Library.',
      };
    }

    const cleanName = String(params.template.name || '').trim().slice(0, 100);
    if (!cleanName) {
      return { ok: false, status: 400, error: 'Template name is required.' };
    }
    const validCat: TeamWorkoutLibraryCategory =
      params.template.category === 'TRACK' ||
      params.template.category === 'XC_TEMPO' ||
      params.template.category === 'ROAD' ||
      params.template.category === 'CYCLING' ||
      params.template.category === 'SWIMMING' ||
      params.template.category === 'TRIATHLON' ||
      params.template.category === 'RECOVERY'
        ? params.template.category
        : 'TRACK';
    const nowIso = new Date().toISOString();
    const id = params.template.id
      ? String(params.template.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
      : `wlib_${crypto.randomBytes(6).toString('hex')}`;

    const record: TeamWorkoutLibraryTemplate = {
      id: id || `wlib_${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName,
      category: validCat,
      sportCategory: params.template.sportCategory || 'Running',
      workoutSyntax: String(params.template.workoutSyntax || '').slice(0, 3000),
      description: String(params.template.description || '').slice(0, 1000),
      plannedDurationSecs: Math.max(300, Number(params.template.plannedDurationSecs) || 2400),
      plannedLoad: Math.max(5, Number(params.template.plannedLoad) || 55),
      ...(params.template.trackSpec ? { trackSpec: params.template.trackSpec } : {}),
      createdByName: callerMem.invitedName || doc.brand.coachDisplayName,
      createdAt: nowIso,
    };

    const existing = Array.isArray(doc.workoutLibrary) ? doc.workoutLibrary : [];
    doc.workoutLibrary = [record, ...existing.filter((t) => t.id !== record.id)].slice(0, 120);
    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'WORKOUT_LIBRARY_SAVED',
      targetId: record.id,
      metadata: { name: record.name, category: record.category },
    });

    return {
      ok: true,
      template: record,
      summary: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}

export async function deleteTeamWorkoutLibraryTemplate(params: {
  callerSid: string;
  teamId: string;
  templateId: string;
  originUrl: string;
}): Promise<{ ok: boolean; status?: number; summary?: TeamSummaryWithRole | null; error?: string }> {
  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (!callerMem || !canProgramWorkoutsRole(callerMem.role)) {
      return {
        ok: false,
        status: 403,
        error: 'Only Head or Assistant Coaches may delete Workout Library templates.',
      };
    }

    const cleanId = String(params.templateId || '').trim();
    doc.workoutLibrary = (doc.workoutLibrary || []).filter((t) => t.id !== cleanId);
    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'WORKOUT_LIBRARY_DELETED',
      targetId: cleanId,
      metadata: {},
    });

    return {
      ok: true,
      summary: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });
}

export async function listTeamWorkoutComments(params: {
  callerSid: string;
  teamId: string;
  targetMembershipId?: string;
}): Promise<{ ok: boolean; comments?: TeamWorkoutComment[]; error?: string }> {
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) return { ok: false, error: 'Team not found.' };

  const summary = projectTeamSummaryForCaller(doc, params.callerSid, 'https://meetready.app');
  if (!summary) return { ok: false, error: 'Membership required.' };

  const allVisible = summary.workoutComments || [];
  const filtered = params.targetMembershipId
    ? allVisible.filter((c) => c.targetMembershipId === params.targetMembershipId)
    : allVisible;
  return { ok: true, comments: filtered };
}

export async function postTeamWorkoutComment(params: {
  callerSid: string;
  teamId: string;
  targetMembershipId: string;
  workoutDate?: string;
  activityId?: string;
  body: string;
  privateDirectToMinor?: boolean;
  guardianCc?: boolean;
  originUrl: string;
}): Promise<{
  ok: boolean;
  status?: number;
  comment?: TeamWorkoutComment;
  summary?: TeamSummaryWithRole | null;
  error?: string;
}> {
  let pendingCommentEmail: { to: string; subject: string; html: string; text: string } | null = null;
  let pendingPushPayload: Parameters<typeof dispatchTeamPushNotifications>[0] | null = null;

  const lockedResult = await withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) return { ok: false as const, status: 404, error: 'Team not found.' };

    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (!callerMem) {
      return { ok: false as const, status: 403, error: 'Membership required to post workout comments.' };
    }

    const targetMem = doc.memberships.find(
      (m) => m.membershipId === params.targetMembershipId && m.status !== 'REVOKED'
    );
    if (!targetMem) {
      return { ok: false as const, status: 404, error: 'Target athlete not found.' };
    }

    const isSelf = targetMem.userSid === params.callerSid;
    const isStaff = canViewSafeguardingMedicalRole(callerMem.role);
    if (!isSelf && !isStaff) {
      return {
        ok: false as const,
        status: 403,
        error: 'Only coaching/medical staff or the athlete may post workout comments.',
      };
    }

    const ageResolved = resolveAthleteAgeTier({
      birthMonthYear: targetMem.birthMonthYear,
      birthYear: targetMem.birthYear,
      orgType: doc.brand.orgType,
      graduationYear: targetMem.graduationYear,
    });
    const targetIsProtectedMinor = Boolean(
      (ageResolved.ageTier === 'UNKNOWN' ? targetMem.isMinorU18 : ageResolved.isMinorU18) ||
        isYouthSafeguardedOrgType(doc.brand.orgType)
    );
    if (
      targetIsProtectedMinor &&
      (params.privateDirectToMinor === true || params.guardianCc === false)
    ) {
      return {
        ok: false as const,
        status: 403,
        error:
          'SafeSport policy requires parent/guardian visibility on all youth athlete workout comments.',
      };
    }

    const targetGuardianEmails = getMemberGuardianEmails(targetMem);
    const primaryGuardianEmail = targetGuardianEmails[0];

    if (targetIsProtectedMinor) {
      const activeAdultStaff = doc.memberships.filter(
        (m) =>
          m.status !== 'REVOKED' &&
          m.status !== 'ALUMNI' &&
          (canViewSafeguardingMedicalRole(m.role) || String(m.role) === 'TEAM_ADMIN')
      );
      const hasOtherActiveAdultStaff = activeAdultStaff.some(
        (m) => m.membershipId !== callerMem.membershipId && m.userSid !== params.callerSid
      );
      const hasTwoAdultOrGuardianSafeguard =
        targetGuardianEmails.length > 0 ||
        (isStaff ? hasOtherActiveAdultStaff : activeAdultStaff.length >= 2);

      if (!hasTwoAdultOrGuardianSafeguard) {
        return {
          ok: false as const,
          status: 403,
          error:
            'SafeSport MAAPP policy requires either a linked parent/guardian email on file or a second active adult staff member before posting 1:1 workout comments involving a minor athlete.',
        };
      }
    }

    const cleanBody = String(params.body || '').trim().slice(0, 600);
    if (!cleanBody) {
      return { ok: false as const, status: 400, error: 'Comment text is required.' };
    }

    const nowIso = new Date().toISOString();
    const guardianCcApplied = Boolean(
      targetIsProtectedMinor || (doc.brand.enableParentGuardianCc && primaryGuardianEmail)
    );
    const comment: TeamWorkoutComment = {
      id: `cmt_${crypto.randomBytes(6).toString('hex')}`,
      teamId: doc.brand.teamId,
      targetMembershipId: targetMem.membershipId,
      targetAthleteName: targetMem.invitedName,
      ...(params.activityId ? { activityId: String(params.activityId).slice(0, 80) } : {}),
      workoutDate: String(params.workoutDate || nowIso.slice(0, 10)).slice(0, 10),
      authorSid: params.callerSid,
      authorName: callerMem.invitedName || doc.brand.coachDisplayName,
      authorRole: callerMem.role,
      body: cleanBody,
      guardianCcApplied,
      guardianVisible: true,
      createdAt: nowIso,
    };

    if (
      guardianCcApplied &&
      primaryGuardianEmail &&
      callerMem.userSid !== targetMem.userSid &&
      isResendConfigured()
    ) {
      pendingCommentEmail = {
        to: primaryGuardianEmail,
        subject: `[MeetReady Guardian CC] Coach note for ${targetMem.invitedName}`,
        html: `<p><strong>${escapeHtml(comment.authorName)}</strong> commented on ${escapeHtml(targetMem.invitedName)}&apos;s ${escapeHtml(comment.workoutDate)} workout:</p><blockquote>${escapeHtml(cleanBody)}</blockquote>`,
        text: `${comment.authorName} commented on ${targetMem.invitedName}'s ${comment.workoutDate} workout: ${cleanBody}`,
      };
    }

    doc.workoutComments = [comment, ...(doc.workoutComments || [])].slice(0, 300);
    doc.updatedAt = nowIso;
    await saveTeamDocRaw(params.teamId, doc);

    pendingPushPayload = {
      teamId: params.teamId,
      senderSid: params.callerSid,
      senderName: comment.authorName,
      kind: 'WORKOUT_COMMENT',
      targetMembershipId: targetMem.membershipId,
      bodyText: cleanBody,
    };

    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'WORKOUT_COMMENT_POSTED',
      targetId: targetMem.membershipId,
      metadata: {
        guardianCcApplied,
        workoutDate: comment.workoutDate,
      },
    });

    return {
      ok: true as const,
      comment,
      summary: projectTeamSummaryForCaller(doc, params.callerSid, params.originUrl),
    };
  });

  if (lockedResult.ok) {
    const emailToSend = pendingCommentEmail as {
      to: string;
      subject: string;
      html: string;
      text: string;
    } | null;
    const pushToSend = pendingPushPayload as Parameters<typeof dispatchTeamPushNotifications>[0] | null;

    await Promise.allSettled([
      emailToSend
        ? withBoundedTimeout(sendEmailViaResend(emailToSend), 8000, 'workout-comment-email')
        : Promise.resolve(null),
      pushToSend
        ? withBoundedTimeout(dispatchTeamPushNotifications(pushToSend), 8000, 'workout-comment-push')
        : Promise.resolve(null),
    ]);
  }

  return lockedResult;
}

export async function getTeamGovernanceAuditLog(params: {
  callerSid: string;
  teamId: string;
  limit?: number;
}): Promise<{ ok: boolean; status?: number; entries?: TeamAuditLogEntry[]; error?: string }> {
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

  const callerMem = doc.memberships.find(
    (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
  );
  if (!callerMem || !canViewAuditLogRole(callerMem.role)) {
    return {
      ok: false,
      status: 403,
      error: 'Audit log access requires HEAD_COACH or ORG_ADMIN role.',
    };
  }

  const entries = await listTeamAuditLogAsync(params.teamId, params.limit ?? 100);
  return { ok: true, entries };
}
