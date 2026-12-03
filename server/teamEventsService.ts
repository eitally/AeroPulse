import crypto from 'crypto';
import type {
  CoachEventGroup,
  CuratedMeetAlbumLink,
  CuratedMeetAlbumProvider,
  MeetAreaSignOffRecord,
  TeamAnnouncementRecord,
  TeamBroadcastWorkout,
  TeamEventRecord,
  TeamEventRsvpCounts,
  TeamEventRsvpRecord,
  TeamEventRsvpStatus,
  TeamEventTravelMode,
  TeamEventType,
  TeamEventVisibilityScope,
  TeamEventsOverviewPayload,
} from '../src/types.ts';
import {
  canManageTeamGovernanceRole,
  canProgramWorkoutsRole,
  canViewSafeguardingMedicalRole,
  hashToken,
  loadTeamDocRaw,
  resolveLinkedChildMembershipIds,
  sanitizeTargetEventGroups,
  saveTeamDocRaw,
  type StoredTeamDocument,
} from './teamStoreCore.ts';
import { isSafeHttpsUrl, timingSafeStringEqual } from './securityUtils.ts';
import { formatLiveTimingDisplayLabel } from '../src/utils/liveTimingUrl.ts';
import { buildTimedTeamCalendarIcs, type TimedTeamCalendarEventInput } from './teamCalendarIcs.ts';
import {
  appendAuditLogAsync,
  deleteTeamEventPostgresAsync,
  listTeamEventRsvpsPostgresAsync,
  listTeamEventsPostgresAsync,
  loadTenantVaultAsync,
  sanitizeTenantId,
  saveTenantVaultAsync,
  upsertTeamEventPostgresAsync,
  upsertTeamEventRsvpPostgresAsync,
  withTeamRowLock,
  withVaultLock,
} from './tokenVault.ts';

const VALID_EVENT_TYPES = new Set<TeamEventType>([
  'PRACTICE',
  'MEET',
  'BUS_TRAVEL',
  'TEAM_MEETING',
]);

const VALID_VISIBILITY_SCOPES = new Set<TeamEventVisibilityScope>([
  'TEAM_AND_FAMILIES_ONLY',
  'PUBLIC_HUB',
  'STAFF_ONLY',
]);

const VALID_RSVP_STATUSES = new Set<TeamEventRsvpStatus>([
  'GOING',
  'OUT',
  'LATE',
  'MEET_CONFLICT',
  'UNDECIDED',
]);

const VALID_TRAVEL_MODES = new Set<TeamEventTravelMode>([
  'TEAM_BUS',
  'PARENT_PICKUP',
  'SELF_TRAVEL',
]);

const VALID_ALBUM_PROVIDERS = new Set<CuratedMeetAlbumProvider>([
  'GOOGLE_PHOTOS',
  'APPLE_ICLOUD',
  'SMUGMUG',
  'SHUTTERFLY',
  'HUDL',
  'OTHER',
]);

const MEET_READINESS_AREA_IDS = [
  'SPRINTS',
  'HURDLES',
  'DISTANCE',
  'JUMPS',
  'POLE_VAULT',
  'THROWS',
  'RELAYS',
] as const;

function canManageTeamEventsRole(role?: string): boolean {
  return canProgramWorkoutsRole(role) || canManageTeamGovernanceRole(role);
}

function canCallerSignOffMeetArea(
  callerMem: { role: string; coachEventGroups?: CoachEventGroup[] },
  areaKey: string
): boolean {
  if (callerMem.role === 'HEAD_COACH' || callerMem.role === 'ORG_ADMIN') {
    return true;
  }
  if (callerMem.role !== 'ASSISTANT_COACH') {
    return false;
  }
  const groups = Array.isArray(callerMem.coachEventGroups) ? callerMem.coachEventGroups : [];
  if (groups.length === 0) return false;
  const upper = areaKey.trim().toUpperCase();
  if (upper === 'RELAYS') {
    return groups.some((g) => g === 'SPRINTS' || g === 'HURDLES' || g === 'DISTANCE');
  }
  return groups.some((g) => g.toUpperCase() === upper);
}

function teamEventsVaultKey(teamId: string): string {
  return `team_events_${sanitizeTenantId(teamId)}`;
}

function teamRsvpsVaultKey(teamId: string): string {
  return `team_rsvps_${sanitizeTenantId(teamId)}`;
}

function computeRsvpCounts(rsvps: TeamEventRsvpRecord[]): TeamEventRsvpCounts {
  const counts: TeamEventRsvpCounts = {
    going: 0,
    out: 0,
    late: 0,
    conflict: 0,
    undecided: 0,
  };
  for (const r of rsvps) {
    if (r.status === 'GOING') counts.going += 1;
    else if (r.status === 'OUT') counts.out += 1;
    else if (r.status === 'LATE') counts.late += 1;
    else if (r.status === 'MEET_CONFLICT') counts.conflict += 1;
    else counts.undecided += 1;
  }
  return counts;
}

function sanitizeCuratedAlbumLinks(
  raw: unknown,
  authorName: string,
  nowIso: string
): { links: CuratedMeetAlbumLink[]; error?: string } {
  if (!Array.isArray(raw)) return { links: [] };
  const links: CuratedMeetAlbumLink[] = [];
  for (const entry of raw.slice(0, 5)) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const rawUrl = String(item.url || '').trim();
    if (!rawUrl) continue;
    if (!isSafeHttpsUrl(rawUrl)) {
      return {
        links: [],
        error: 'Album links must use https:// URLs.',
      };
    }
    const label = String(item.label || 'Meet Photo Album').trim().slice(0, 80) || 'Meet Photo Album';
    const rawProvider = String(item.provider || '').trim().toUpperCase() as CuratedMeetAlbumProvider;
    const visibility =
      item.visibility === 'PUBLIC_HUB' ? 'PUBLIC_HUB' : 'TEAM_AND_FAMILIES_ONLY';
    links.push({
      id: String(item.id || `alb_${crypto.randomBytes(4).toString('hex')}`).trim(),
      label,
      url: rawUrl,
      ...(VALID_ALBUM_PROVIDERS.has(rawProvider) ? { provider: rawProvider } : {}),
      visibility,
      addedByName: String(item.addedByName || authorName).trim().slice(0, 60) || authorName,
      addedAt: String(item.addedAt || nowIso),
    });
  }
  return { links };
}

async function loadStoredEvents(teamId: string): Promise<TeamEventRecord[]> {
  const pgEvents = await listTeamEventsPostgresAsync<TeamEventRecord>(teamId);
  if (pgEvents !== null) return pgEvents;
  return loadTenantVaultAsync<TeamEventRecord[]>(teamEventsVaultKey(teamId), []);
}

async function loadStoredRsvps(teamId: string): Promise<TeamEventRsvpRecord[]> {
  const pgRows = await listTeamEventRsvpsPostgresAsync(teamId);
  if (pgRows !== null) {
    return pgRows.map((r) => ({
      eventId: r.event_id,
      membershipId: r.membership_id,
      status: VALID_RSVP_STATUSES.has(r.status as TeamEventRsvpStatus)
        ? (r.status as TeamEventRsvpStatus)
        : 'UNDECIDED',
      ...(r.travel_mode && VALID_TRAVEL_MODES.has(r.travel_mode as TeamEventTravelMode)
        ? { travelMode: r.travel_mode as TeamEventTravelMode }
        : {}),
      ...(r.note ? { note: r.note } : {}),
      updatedByRole: r.updated_by_role as TeamEventRsvpRecord['updatedByRole'],
      updatedAt: r.updated_at,
    }));
  }
  return loadTenantVaultAsync<TeamEventRsvpRecord[]>(teamRsvpsVaultKey(teamId), []);
}

function projectSyntheticEventsFromTeamDoc(params: {
  teamId: string;
  storedEvents: TeamEventRecord[];
  broadcastWorkouts?: TeamBroadcastWorkout[];
  meetDayPackets?: import('../src/types.ts').MeetDayPacketRecord[];
}): TeamEventRecord[] {
  const byId = new Map<string, TeamEventRecord>();
  const matchedBroadcastIds = new Set<string>();
  const matchedPacketIds = new Set<string>();

  for (const ev of params.storedEvents) {
    byId.set(ev.eventId, ev);
    if (ev.broadcastId) matchedBroadcastIds.add(ev.broadcastId);
    if (ev.packetId) matchedPacketIds.add(ev.packetId);
  }

  for (const pkt of params.meetDayPackets || []) {
    if (matchedPacketIds.has(pkt.packetId)) continue;
    const syntheticId = pkt.eventId || `pkt_${pkt.packetId}`;
    if (byId.has(syntheticId)) continue;
    const liveUrl = pkt.liveResultsUrl || pkt.athleticLiveUrl;
    byId.set(syntheticId, {
      eventId: syntheticId,
      teamId: params.teamId,
      eventType: 'MEET',
      title: pkt.meetTitle,
      date: pkt.meetDate,
      ...(typeof pkt.meetDelayMinutes === 'number' ? { meetDelayMinutes: pkt.meetDelayMinutes } : {}),
      ...(liveUrl && isSafeHttpsUrl(liveUrl) ? { liveResultsUrl: liveUrl } : {}),
      ...(pkt.liveResultsLabel ? { liveResultsLabel: pkt.liveResultsLabel } : {}),
      ...(pkt.curatedAlbumLinks?.length ? { curatedAlbumLinks: pkt.curatedAlbumLinks } : {}),
      visibilityScope: 'TEAM_AND_FAMILIES_ONLY',
      packetId: pkt.packetId,
      createdAt: pkt.updatedAt,
      updatedAt: pkt.updatedAt,
    });
  }

  for (const bc of params.broadcastWorkouts || []) {
    if (matchedBroadcastIds.has(bc.broadcastId)) continue;
    const syntheticId = bc.eventId || `bc_${bc.broadcastId}`;
    if (byId.has(syntheticId)) continue;
    if (!bc.isOfficialMeet && !bc.scheduledTime) continue;
    byId.set(syntheticId, {
      eventId: syntheticId,
      teamId: params.teamId,
      eventType: bc.isOfficialMeet ? 'MEET' : 'PRACTICE',
      title: bc.name,
      date: bc.date,
      ...(bc.scheduledTime ? { startTime: bc.scheduledTime } : {}),
      ...(bc.locationName ? { locationName: bc.locationName } : {}),
      ...(bc.liveResultsUrl && isSafeHttpsUrl(bc.liveResultsUrl)
        ? { liveResultsUrl: bc.liveResultsUrl }
        : {}),
      ...(bc.liveResultsLabel ? { liveResultsLabel: bc.liveResultsLabel } : {}),
      ...(bc.curatedAlbumLinks?.length ? { curatedAlbumLinks: bc.curatedAlbumLinks } : {}),
      ...(bc.targetEventGroups?.length ? { targetEventGroups: bc.targetEventGroups } : {}),
      visibilityScope: 'TEAM_AND_FAMILIES_ONLY',
      broadcastId: bc.broadcastId,
      createdAt: bc.createdAt,
      updatedAt: bc.createdAt,
    });
  }

  return Array.from(byId.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export async function listTeamEventsForCaller(params: {
  callerSid: string;
  teamId: string;
}): Promise<{ ok: boolean; status?: number; payload?: TeamEventsOverviewPayload; error?: string }> {
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

  const callerMem = doc.memberships.find(
    (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
  );
  if (!callerMem) {
    return { ok: false, status: 403, error: 'Team membership required.' };
  }

  const isStaff = canViewSafeguardingMedicalRole(callerMem.role);
  const linkedChildIds = resolveLinkedChildMembershipIds(doc.memberships, callerMem);
  const isUnlinkedParent =
    callerMem.role === 'PARENT_FOLLOWER' && (!linkedChildIds || linkedChildIds.size === 0);

  const [storedEvents, storedRsvps] = await Promise.all([
    loadStoredEvents(params.teamId),
    loadStoredRsvps(params.teamId),
  ]);

  const allEvents = projectSyntheticEventsFromTeamDoc({
    teamId: params.teamId,
    storedEvents,
    broadcastWorkouts: doc.broadcastWorkouts,
    meetDayPackets: doc.meetDayPackets,
  }).filter((ev) => {
    if (isStaff) return true;
    if (ev.visibilityScope === 'STAFF_ONLY') return false;
    if (isUnlinkedParent && ev.visibilityScope !== 'PUBLIC_HUB') return false;
    return true;
  });

  const rsvpsGrouped = new Map<string, TeamEventRsvpRecord[]>();
  for (const rsvp of storedRsvps) {
    const arr = rsvpsGrouped.get(rsvp.eventId) || [];
    arr.push(rsvp);
    rsvpsGrouped.set(rsvp.eventId, arr);
  }

  const rsvpCountsByEventId: Record<string, TeamEventRsvpCounts> = {};
  const rsvpsByEventId: Record<string, TeamEventRsvpRecord[]> = {};
  const myRsvps: TeamEventRsvpRecord[] = [];

  for (const ev of allEvents) {
    const list = rsvpsGrouped.get(ev.eventId) || [];
    rsvpCountsByEventId[ev.eventId] = computeRsvpCounts(list);
    if (isStaff) {
      rsvpsByEventId[ev.eventId] = list;
    }
    for (const rsvp of list) {
      const isOwn = rsvp.membershipId === callerMem.membershipId;
      const isChild = Boolean(linkedChildIds && linkedChildIds.has(rsvp.membershipId));
      if (isOwn || isChild) {
        myRsvps.push(rsvp);
      }
    }
  }

  return {
    ok: true,
    payload: {
      events: allEvents,
      rsvpCountsByEventId,
      myRsvps,
      ...(isStaff ? { rsvpsByEventId } : {}),
    },
  };
}

export async function upsertTeamEvent(params: {
  callerSid: string;
  teamId: string;
  input: Record<string, unknown>;
  originUrl?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  event?: TeamEventRecord;
  announcement?: TeamAnnouncementRecord;
  photoReleaseOptOutNames?: string[];
  error?: string;
}> {
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

  const callerMem = doc.memberships.find(
    (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
  );
  if (!callerMem || !canManageTeamEventsRole(callerMem.role)) {
    return {
      ok: false,
      status: 403,
      error: 'Head Coach, Assistant Coach, or Org Admin permissions required.',
    };
  }

  const cleanDate = String(params.input.date || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { ok: false, status: 400, error: 'Valid YYYY-MM-DD event date required.' };
  }
  const cleanTitle = String(params.input.title || '').trim().slice(0, 140);
  if (!cleanTitle) {
    return { ok: false, status: 400, error: 'Event title is required.' };
  }

  const rawType = String(params.input.eventType || 'PRACTICE').trim().toUpperCase() as TeamEventType;
  const eventType: TeamEventType = VALID_EVENT_TYPES.has(rawType) ? rawType : 'PRACTICE';

  const rawVis = String(params.input.visibilityScope || 'TEAM_AND_FAMILIES_ONLY')
    .trim()
    .toUpperCase() as TeamEventVisibilityScope;
  const visibilityScope: TeamEventVisibilityScope = VALID_VISIBILITY_SCOPES.has(rawVis)
    ? rawVis
    : 'TEAM_AND_FAMILIES_ONLY';

  const liveResultsUrl = String(params.input.liveResultsUrl || '').trim();
  if (liveResultsUrl && !isSafeHttpsUrl(liveResultsUrl)) {
    return { ok: false, status: 400, error: 'Live timing link must use an https:// URL.' };
  }

  const nowIso = new Date().toISOString();
  const actorName =
    (callerMem.invitedName || doc.brand.coachDisplayName || callerMem.role).trim().slice(0, 80) ||
    'Coach';
  const isHeadCoachOrAdmin = canManageTeamGovernanceRole(callerMem.role);

  const albumValidation = sanitizeCuratedAlbumLinks(
    params.input.curatedAlbumLinks,
    actorName,
    nowIso
  );
  if (albumValidation.error) {
    return { ok: false, status: 400, error: albumValidation.error };
  }

  const hasPublicAlbum = albumValidation.links.some((l) => l.visibility === 'PUBLIC_HUB');
  const photoReleaseOptOutNames = hasPublicAlbum
    ? doc.memberships
        .filter((m) => m.role === 'ATHLETE' && m.status !== 'REVOKED' && m.photoReleaseOptOut)
        .map((m) => m.invitedName)
    : [];

  if (
    hasPublicAlbum &&
    photoReleaseOptOutNames.length > 0 &&
    doc.brand.requirePhotoOptOutAlbumAttestation &&
    !params.input.photoOptOutAttested
  ) {
    return {
      ok: false,
      status: 400,
      error: `FERPA Photo Attestation required before linking a public album: confirm that photo opt-out student(s) (${photoReleaseOptOutNames.slice(0, 5).join(', ')}) are excluded.`,
    };
  }

  const targetEventGroups: CoachEventGroup[] = Array.isArray(params.input.targetEventGroups)
    ? sanitizeTargetEventGroups(
        params.input.targetEventGroups.map((g) => String(g))
      ) || []
    : [];

  const eventId =
    String(params.input.eventId || '').trim().slice(0, 80) ||
    `ev_${crypto.randomBytes(6).toString('hex')}`;

  const safeDelay =
    typeof params.input.meetDelayMinutes === 'number' &&
    Number.isFinite(params.input.meetDelayMinutes)
      ? Math.max(0, Math.min(240, Math.round(params.input.meetDelayMinutes)))
      : undefined;

  const existingStoredEvents = await loadStoredEvents(params.teamId);
  const prevEvent = existingStoredEvents.find((e) => e.eventId === eventId);
  const createdAt = prevEvent?.createdAt || nowIso;

  // Validate coachAreaSignOffs server-side with strict event-group RBAC and server-stamped coachName/signedOffAt
  const prevSignOffs: Record<string, MeetAreaSignOffRecord> = prevEvent?.coachAreaSignOffs || {};
  let nextSignOffs: Record<string, MeetAreaSignOffRecord> | undefined;
  if (params.input.coachAreaSignOffs !== undefined) {
    if (
      params.input.coachAreaSignOffs !== null &&
      (typeof params.input.coachAreaSignOffs !== 'object' ||
        Array.isArray(params.input.coachAreaSignOffs))
    ) {
      return { ok: false, status: 400, error: 'coachAreaSignOffs must be an object map.' };
    }
    const rawMap = (params.input.coachAreaSignOffs || {}) as Record<string, unknown>;
    const incomingValidKeys = new Map<string, { coachName?: string }>();
    for (const [rawKey, rawVal] of Object.entries(rawMap).slice(0, 12)) {
      const cleanKey = rawKey.trim().slice(0, 32);
      if (!cleanKey || !rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) {
        continue;
      }
      const rec = rawVal as { coachName?: unknown };
      incomingValidKeys.set(cleanKey, {
        coachName: typeof rec.coachName === 'string' ? rec.coachName.trim() : undefined,
      });
    }

    // Check unauthorized removals of existing sign-offs
    for (const existingKey of Object.keys(prevSignOffs)) {
      if (!incomingValidKeys.has(existingKey) && !canCallerSignOffMeetArea(callerMem, existingKey)) {
        return {
          ok: false,
          status: 403,
          error: `You do not have permission to remove coach sign-off for ${existingKey}.`,
        };
      }
    }

    const validatedSignOffs: Record<string, MeetAreaSignOffRecord> = {};
    for (const [key, val] of incomingValidKeys.entries()) {
      const existingRec = prevSignOffs[key];
      if (existingRec) {
        if (
          !canCallerSignOffMeetArea(callerMem, key) &&
          val.coachName &&
          val.coachName !== existingRec.coachName
        ) {
          return {
            ok: false,
            status: 403,
            error: `You do not have permission to modify coach sign-off for ${key}.`,
          };
        }
        validatedSignOffs[key] = existingRec;
      } else {
        if (!canCallerSignOffMeetArea(callerMem, key)) {
          return {
            ok: false,
            status: 403,
            error: `You do not have permission to sign off coach area ${key}.`,
          };
        }
        validatedSignOffs[key] = {
          coachName: actorName,
          signedOffAt: nowIso,
        };
      }
    }
    nextSignOffs = validatedSignOffs;
  } else if (prevEvent?.coachAreaSignOffs) {
    nextSignOffs = prevEvent.coachAreaSignOffs;
  }

  // Validate Head Coach Override strictly for HEAD_COACH | ORG_ADMIN
  let nextHeadCoachOverride = prevEvent?.headCoachOverride;
  if (typeof params.input.headCoachOverride === 'boolean') {
    if (
      params.input.headCoachOverride !== Boolean(prevEvent?.headCoachOverride) &&
      !isHeadCoachOrAdmin
    ) {
      return {
        ok: false,
        status: 403,
        error: 'Only Head Coach or Org Admin may set Head Coach Override.',
      };
    }
    nextHeadCoachOverride = params.input.headCoachOverride;
  }

  // Validate Publish Meet Plan + Auto-Announcement
  const wantsPublish = params.input.publishAndAnnounce === true;
  let publishedAt = prevEvent?.publishedAt;
  let publishedByName = prevEvent?.publishedByName;
  const allAreasSignedOff = MEET_READINESS_AREA_IDS.every((areaId) =>
    Boolean(nextSignOffs && nextSignOffs[areaId])
  );
  if (wantsPublish) {
    if (eventType !== 'MEET') {
      return {
        ok: false,
        status: 400,
        error: 'Only MEET events can be published as a Meet Plan.',
      };
    }
    if (!allAreasSignedOff && !(nextHeadCoachOverride === true && isHeadCoachOrAdmin)) {
      return {
        ok: false,
        status: 403,
        error:
          'All coach event-group areas must be signed off, or Head Coach Override must be enabled by a Head Coach/Admin to publish.',
      };
    }
    publishedAt = nowIso;
    publishedByName = actorName;
  }

  const cleanLocationName =
    typeof params.input.locationName === 'string' && params.input.locationName.trim()
      ? params.input.locationName.trim().slice(0, 120)
      : undefined;
  const cleanStartTime =
    typeof params.input.startTime === 'string' && params.input.startTime.trim()
      ? params.input.startTime.trim().slice(0, 16)
      : undefined;
  const cleanBusDeparture =
    typeof params.input.busDepartureTime === 'string' && params.input.busDepartureTime.trim()
      ? params.input.busDepartureTime.trim().slice(0, 24)
      : undefined;

  const nextEvent: TeamEventRecord = {
    eventId,
    teamId: params.teamId,
    eventType,
    title: cleanTitle,
    date: cleanDate,
    ...(cleanStartTime ? { startTime: cleanStartTime } : {}),
    ...(typeof params.input.endTime === 'string' && params.input.endTime.trim()
      ? { endTime: params.input.endTime.trim().slice(0, 16) }
      : {}),
    ...(typeof params.input.timezone === 'string' && params.input.timezone.trim()
      ? { timezone: params.input.timezone.trim().slice(0, 64) }
      : {}),
    ...(cleanLocationName ? { locationName: cleanLocationName } : {}),
    ...(typeof params.input.locationAddress === 'string' && params.input.locationAddress.trim()
      ? { locationAddress: params.input.locationAddress.trim().slice(0, 200) }
      : {}),
    ...(typeof params.input.venueId === 'string' && params.input.venueId.trim()
      ? { venueId: params.input.venueId.trim().slice(0, 64) }
      : {}),
    ...(typeof params.input.busMode === 'string' &&
    ['NONE', 'ROUND_TRIP', 'TO_MEET_ONLY', 'RETURN_ONLY'].includes(params.input.busMode)
      ? { busMode: params.input.busMode as TeamEventRecord['busMode'] }
      : {}),
    ...(cleanBusDeparture ? { busDepartureTime: cleanBusDeparture } : {}),
    ...(typeof params.input.busReturnTime === 'string' && params.input.busReturnTime.trim()
      ? { busReturnTime: params.input.busReturnTime.trim().slice(0, 24) }
      : {}),
    ...(params.input.meetHostingMode === 'AWAY' || params.input.meetHostingMode === 'HOME'
      ? { meetHostingMode: params.input.meetHostingMode }
      : prevEvent?.meetHostingMode
        ? { meetHostingMode: prevEvent.meetHostingMode }
        : {}),
    ...(params.input.meetSportMode === 'TRACK_FIELD' ||
    params.input.meetSportMode === 'CROSS_COUNTRY'
      ? { meetSportMode: params.input.meetSportMode }
      : prevEvent?.meetSportMode
        ? { meetSportMode: prevEvent.meetSportMode }
        : {}),
    ...(typeof params.input.courseDistanceLabel === 'string' &&
    params.input.courseDistanceLabel.trim()
      ? { courseDistanceLabel: params.input.courseDistanceLabel.trim().slice(0, 32) }
      : params.input.courseDistanceLabel === ''
        ? {}
        : prevEvent?.courseDistanceLabel
          ? { courseDistanceLabel: prevEvent.courseDistanceLabel }
          : {}),
    ...(nextSignOffs !== undefined ? { coachAreaSignOffs: nextSignOffs } : {}),
    ...(typeof nextHeadCoachOverride === 'boolean'
      ? { headCoachOverride: nextHeadCoachOverride }
      : {}),
    ...(publishedAt ? { publishedAt } : {}),
    ...(publishedByName ? { publishedByName } : {}),
    ...(safeDelay !== undefined ? { meetDelayMinutes: safeDelay } : {}),
    ...(liveResultsUrl ? { liveResultsUrl } : {}),
    ...(typeof params.input.liveResultsLabel === 'string' && params.input.liveResultsLabel.trim()
      ? { liveResultsLabel: params.input.liveResultsLabel.trim().slice(0, 60) }
      : {}),
    ...(typeof params.input.officialResultsUrl === 'string' &&
    isSafeHttpsUrl(params.input.officialResultsUrl.trim())
      ? { officialResultsUrl: params.input.officialResultsUrl.trim().slice(0, 500) }
      : {}),
    ...(typeof params.input.officialResultsSyncedAt === 'string' &&
    params.input.officialResultsSyncedAt.trim()
      ? { officialResultsSyncedAt: params.input.officialResultsSyncedAt.trim().slice(0, 40) }
      : {}),
    ...(albumValidation.links.length > 0 ? { curatedAlbumLinks: albumValidation.links } : {}),
    ...(targetEventGroups.length > 0 ? { targetEventGroups } : {}),
    visibilityScope,
    ...(typeof params.input.broadcastId === 'string' && params.input.broadcastId.trim()
      ? { broadcastId: params.input.broadcastId.trim().slice(0, 80) }
      : {}),
    ...(typeof params.input.packetId === 'string' && params.input.packetId.trim()
      ? { packetId: params.input.packetId.trim().slice(0, 80) }
      : {}),
    ...(typeof params.input.notes === 'string' && params.input.notes.trim()
      ? { notes: params.input.notes.trim().slice(0, 500) }
      : {}),
    createdAt,
    updatedAt: nowIso,
  };

  const savedToPg = await upsertTeamEventPostgresAsync({
    teamId: params.teamId,
    eventId,
    dateIso: cleanDate,
    eventType,
    eventPayload: nextEvent,
  });

  if (savedToPg === null) {
    await withVaultLock(`events_${sanitizeTenantId(params.teamId)}`, async () => {
      const existingList = await loadTenantVaultAsync<TeamEventRecord[]>(
        teamEventsVaultKey(params.teamId),
        []
      );
      const prev = existingList.find((e) => e.eventId === eventId);
      if (prev?.createdAt) {
        nextEvent.createdAt = prev.createdAt;
      }
      const nextList = [
        ...existingList.filter((e) => e.eventId !== eventId),
        nextEvent,
      ].sort((a, b) => a.date.localeCompare(b.date));
      await saveTenantVaultAsync(teamEventsVaultKey(params.teamId), nextList);
    });
  }

  let publishedAnnouncement: TeamAnnouncementRecord | undefined;
  if (wantsPublish) {
    await withTeamRowLock(params.teamId, async () => {
      const freshDoc = await loadTeamDocRaw(params.teamId);
      if (!freshDoc) return;
      const details: string[] = [cleanDate];
      if (cleanLocationName) details.push(cleanLocationName);
      if (cleanStartTime) details.push(`Start ${cleanStartTime}`);
      if (cleanBusDeparture) details.push(`Bus ${cleanBusDeparture}`);
      const overrideSuffix =
        !allAreasSignedOff && nextHeadCoachOverride
          ? ' (Published with Head Coach Override.)'
          : '';
      publishedAnnouncement = {
        id: `ann_${crypto.randomBytes(6).toString('hex')}`,
        teamId: freshDoc.brand.teamId,
        title: `Meet Plan Published: ${cleanTitle}`.slice(0, 120),
        body: `The meet lineup and schedule for ${cleanTitle} (${details.join(' · ')}) is now published.${overrideSuffix}`.slice(
          0,
          1000
        ),
        category: 'MEET_LOGISTICS',
        publishToParentHub: visibilityScope !== 'STAFF_ONLY',
        authorName: actorName,
        createdAt: nowIso,
      };
      freshDoc.announcements = [
        publishedAnnouncement,
        ...(freshDoc.announcements || []),
      ].slice(0, 120);
      freshDoc.updatedAt = nowIso;
      await saveTeamDocRaw(params.teamId, freshDoc);
    });
  }

  await appendAuditLogAsync({
    teamId: params.teamId,
    actorSid: params.callerSid,
    action: wantsPublish ? 'MEET_PLAN_PUBLISHED' : 'TEAM_EVENT_UPSERTED',
    targetId: eventId,
    metadata: {
      eventType,
      date: cleanDate,
      visibilityScope,
      ...(wantsPublish
        ? {
            publishedByName: actorName,
            headCoachOverride: Boolean(nextHeadCoachOverride),
          }
        : {}),
      ...(hasPublicAlbum && params.input.photoOptOutAttested
        ? {
            photoOptOutAttested: true,
            photoOptOutCount: photoReleaseOptOutNames.length,
            attestedBy: actorName,
          }
        : {}),
    },
  });

  if (hasPublicAlbum && photoReleaseOptOutNames.length > 0 && params.input.photoOptOutAttested) {
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'MEET_ALBUM_FERPA_ATTESTED',
      targetId: eventId,
      metadata: {
        attestedBy: actorName,
        optOutCount: photoReleaseOptOutNames.length,
        meetTitle: cleanTitle,
      },
    });
  }

  return {
    ok: true,
    event: nextEvent,
    ...(publishedAnnouncement ? { announcement: publishedAnnouncement } : {}),
    ...(photoReleaseOptOutNames.length > 0 ? { photoReleaseOptOutNames } : {}),
  };
}

export async function updateTeamEventLiveTimingUrl(params: {
  callerSid: string;
  teamId: string;
  eventId: string;
  liveResultsUrl: string | null;
  liveResultsLabel?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  event?: TeamEventRecord;
  error?: string;
}> {
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

  const callerMem = doc.memberships.find(
    (m) => m.userSid === params.callerSid && m.status !== 'REVOKED' && m.status !== 'ALUMNI'
  );
  if (!callerMem) {
    return { ok: false, status: 403, error: 'Team membership required.' };
  }

  const nowMs = Date.now();
  const hasActiveDelegatedSession = (doc.delegatedTimingSessions || []).some(
    (s) =>
      !s.revokedAt &&
      (!s.expiresAt || Date.parse(s.expiresAt) > nowMs) &&
      (s.assignedMembershipId === callerMem.membershipId || s.createdBySid === params.callerSid)
  );
  const canUpdateLiveLink =
    canViewSafeguardingMedicalRole(callerMem.role) ||
    Boolean(callerMem.canManageMeetLinks) ||
    hasActiveDelegatedSession;
  if (!canUpdateLiveLink) {
    return {
      ok: false,
      status: 403,
      error: 'Coach, staff, or designated Team Affiliate permissions are required to update meet live timing links.',
    };
  }

  const trimmedUrl = params.liveResultsUrl ? params.liveResultsUrl.trim().slice(0, 500) : '';
  if (trimmedUrl && !isSafeHttpsUrl(trimmedUrl)) {
    return {
      ok: false,
      status: 400,
      error: 'Live timing link must be a valid public https:// URL.',
    };
  }

  const existingStored = await loadStoredEvents(params.teamId);
  const targetEventId = String(params.eventId || '').trim();
  const merged = projectSyntheticEventsFromTeamDoc({
    teamId: params.teamId,
    storedEvents: existingStored,
    broadcastWorkouts: doc.broadcastWorkouts,
    meetDayPackets: doc.meetDayPackets,
  });
  const target = merged.find((e) => e.eventId === targetEventId);
  if (!target) {
    return { ok: false, status: 404, error: 'Team event not found.' };
  }

  const actorName = callerMem.invitedName || doc.brand.coachDisplayName || 'Team Affiliate';
  const resolvedLabel = trimmedUrl
    ? formatLiveTimingDisplayLabel(trimmedUrl, params.liveResultsLabel).slice(0, 60)
    : undefined;
  const nowIso = new Date().toISOString();

  const updatedEvent: TeamEventRecord = {
    ...target,
    ...(trimmedUrl
      ? {
          liveResultsUrl: trimmedUrl,
          liveResultsLabel: resolvedLabel,
          liveResultsUpdatedByName: actorName,
        }
      : {
          liveResultsUrl: undefined,
          liveResultsLabel: undefined,
          liveResultsUpdatedByName: actorName,
        }),
    updatedAt: nowIso,
  };

  const savedToPg = await upsertTeamEventPostgresAsync({
    teamId: params.teamId,
    eventId: updatedEvent.eventId,
    dateIso: updatedEvent.date,
    eventType: updatedEvent.eventType,
    eventPayload: updatedEvent,
  });

  if (savedToPg === null) {
    await withVaultLock(`events_${sanitizeTenantId(params.teamId)}`, async () => {
      const existingList = await loadTenantVaultAsync<TeamEventRecord[]>(
        teamEventsVaultKey(params.teamId),
        []
      );
      const nextList = [
        ...existingList.filter((e) => e.eventId !== updatedEvent.eventId),
        updatedEvent,
      ].sort((a, b) => a.date.localeCompare(b.date));
      await saveTenantVaultAsync(teamEventsVaultKey(params.teamId), nextList);
    });
  }

  // Sync matching MeetDayPacket so Athlete/Coach Meet-Day Packet reflects the updated live link
  await withTeamRowLock(params.teamId, async () => {
    const freshDoc = await loadTeamDocRaw(params.teamId);
    if (!freshDoc || !Array.isArray(freshDoc.meetDayPackets)) return;
    let touched = false;
    for (const pkt of freshDoc.meetDayPackets) {
      if (
        pkt.packetId === updatedEvent.packetId ||
        pkt.eventId === updatedEvent.eventId ||
        (pkt.meetDate === updatedEvent.date &&
          pkt.meetTitle.trim().toLowerCase() === updatedEvent.title.trim().toLowerCase())
      ) {
        pkt.liveResultsUrl = trimmedUrl || undefined;
        pkt.athleticLiveUrl = trimmedUrl || undefined;
        pkt.liveResultsLabel = resolvedLabel;
        pkt.updatedAt = nowIso;
        touched = true;
      }
    }
    if (touched) {
      freshDoc.updatedAt = nowIso;
      await saveTeamDocRaw(params.teamId, freshDoc);
    }
  });

  await appendAuditLogAsync({
    teamId: params.teamId,
    actorSid: params.callerSid,
    action: 'EVENT_LIVE_TIMING_UPDATED',
    targetId: updatedEvent.eventId,
    metadata: {
      actorRole: callerMem.role,
      hasUrl: Boolean(trimmedUrl),
      label: resolvedLabel || '',
    },
  });

  return { ok: true, event: updatedEvent };
}

export async function deleteTeamEvent(params: {
  callerSid: string;
  teamId: string;
  eventId: string;
}): Promise<{ ok: boolean; status?: number; deleted?: boolean; error?: string }> {
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

  const callerMem = doc.memberships.find(
    (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
  );
  if (!callerMem || !canManageTeamEventsRole(callerMem.role)) {
    return {
      ok: false,
      status: 403,
      error: 'Head Coach, Assistant Coach, or Org Admin permissions required.',
    };
  }

  const cleanEventId = String(params.eventId || '').trim();
  if (!cleanEventId) return { ok: false, status: 400, error: 'Event ID required.' };

  const deletedPg = await deleteTeamEventPostgresAsync(params.teamId, cleanEventId);
  let deleted = Boolean(deletedPg);
  if (deletedPg === null) {
    await withVaultLock(`events_${sanitizeTenantId(params.teamId)}`, async () => {
      const events = await loadTenantVaultAsync<TeamEventRecord[]>(
        teamEventsVaultKey(params.teamId),
        []
      );
      const nextEvents = events.filter((e) => e.eventId !== cleanEventId);
      deleted = nextEvents.length !== events.length;
      if (deleted) {
        await saveTenantVaultAsync(teamEventsVaultKey(params.teamId), nextEvents);
      }
    });
    if (deleted) {
      await withVaultLock(`rsvps_${sanitizeTenantId(params.teamId)}`, async () => {
        const rsvps = await loadTenantVaultAsync<TeamEventRsvpRecord[]>(
          teamRsvpsVaultKey(params.teamId),
          []
        );
        const filtered = rsvps.filter((r) => r.eventId !== cleanEventId);
        if (filtered.length !== rsvps.length) {
          await saveTenantVaultAsync(teamRsvpsVaultKey(params.teamId), filtered);
        }
      });
    }
  }

  return { ok: true, deleted };
}

export async function submitTeamEventRsvp(params: {
  callerSid: string;
  teamId: string;
  eventId: string;
  membershipId?: string;
  status: unknown;
  travelMode?: unknown;
  note?: unknown;
}): Promise<{
  ok: boolean;
  status?: number;
  rsvp?: TeamEventRsvpRecord;
  counts?: TeamEventRsvpCounts;
  error?: string;
}> {
  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc) return { ok: false, status: 404, error: 'Team not found.' };

  const callerMem = doc.memberships.find(
    (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
  );
  if (!callerMem) {
    return { ok: false, status: 403, error: 'Team membership required.' };
  }

  const cleanEventId = String(params.eventId || '').trim();
  if (!cleanEventId) {
    return { ok: false, status: 400, error: 'Event ID required.' };
  }

  const cleanStatus = String(params.status || '').trim().toUpperCase() as TeamEventRsvpStatus;
  if (!VALID_RSVP_STATUSES.has(cleanStatus)) {
    return { ok: false, status: 400, error: 'Invalid RSVP status.' };
  }

  const isStaff = canViewSafeguardingMedicalRole(callerMem.role);
  const linkedChildIds = resolveLinkedChildMembershipIds(doc.memberships, callerMem);

  let targetMembershipId = String(params.membershipId || '').trim();
  if (!targetMembershipId) {
    if (callerMem.role === 'PARENT_FOLLOWER') {
      const firstChild = linkedChildIds ? Array.from(linkedChildIds)[0] : '';
      if (!firstChild) {
        return {
          ok: false,
          status: 403,
          error: 'No linked student-athlete found for this guardian account.',
        };
      }
      targetMembershipId = firstChild;
    } else {
      targetMembershipId = callerMem.membershipId;
    }
  }

  const targetMem = doc.memberships.find(
    (m) => m.membershipId === targetMembershipId && m.status !== 'REVOKED'
  );
  if (!targetMem) {
    return { ok: false, status: 404, error: 'Target athlete membership not found.' };
  }

  if (!isStaff) {
    if (callerMem.role === 'PARENT_FOLLOWER') {
      if (!linkedChildIds || !linkedChildIds.has(targetMembershipId)) {
        return {
          ok: false,
          status: 403,
          error: 'Guardians may only submit RSVPs for their linked student-athletes.',
        };
      }
    } else if (targetMembershipId !== callerMem.membershipId) {
      return {
        ok: false,
        status: 403,
        error: 'Athletes may only submit RSVPs for themselves.',
      };
    }
  }

  const rawTravel = typeof params.travelMode === 'string'
    ? (params.travelMode.trim().toUpperCase() as TeamEventTravelMode)
    : undefined;
  const travelMode = rawTravel && VALID_TRAVEL_MODES.has(rawTravel) ? rawTravel : undefined;
  const note =
    typeof params.note === 'string' && params.note.trim()
      ? params.note.trim().slice(0, 140)
      : undefined;

  const nowIso = new Date().toISOString();
  const nextRsvp: TeamEventRsvpRecord = {
    eventId: cleanEventId,
    membershipId: targetMembershipId,
    status: cleanStatus,
    ...(travelMode ? { travelMode } : {}),
    ...(note ? { note } : {}),
    updatedByRole: callerMem.role,
    updatedAt: nowIso,
  };

  const savedToPg = await upsertTeamEventRsvpPostgresAsync({
    teamId: params.teamId,
    eventId: cleanEventId,
    membershipId: targetMembershipId,
    status: cleanStatus,
    travelMode,
    note,
    updatedByRole: callerMem.role,
    updatedBySid: params.callerSid,
    updatedAt: nowIso,
  });

  let eventRsvps: TeamEventRsvpRecord[] = [];
  if (savedToPg !== null) {
    const pgRows = await listTeamEventRsvpsPostgresAsync(params.teamId, cleanEventId);
    eventRsvps = (pgRows || []).map((r) => ({
      eventId: r.event_id,
      membershipId: r.membership_id,
      status: VALID_RSVP_STATUSES.has(r.status as TeamEventRsvpStatus)
        ? (r.status as TeamEventRsvpStatus)
        : 'UNDECIDED',
      ...(r.travel_mode && VALID_TRAVEL_MODES.has(r.travel_mode as TeamEventTravelMode)
        ? { travelMode: r.travel_mode as TeamEventTravelMode }
        : {}),
      ...(r.note ? { note: r.note } : {}),
      updatedByRole: r.updated_by_role as TeamEventRsvpRecord['updatedByRole'],
      updatedAt: r.updated_at,
    }));
  } else {
    await withVaultLock(`rsvps_${sanitizeTenantId(params.teamId)}`, async () => {
      const existingList = await loadTenantVaultAsync<TeamEventRsvpRecord[]>(
        teamRsvpsVaultKey(params.teamId),
        []
      );
      const nextList = [
        ...existingList.filter(
          (r) => !(r.eventId === cleanEventId && r.membershipId === targetMembershipId)
        ),
        nextRsvp,
      ];
      await saveTenantVaultAsync(teamRsvpsVaultKey(params.teamId), nextList);
      eventRsvps = nextList.filter((r) => r.eventId === cleanEventId);
    });
  }

  return {
    ok: true,
    rsvp: nextRsvp,
    counts: computeRsvpCounts(eventRsvps),
  };
}

export async function loadPublicHubTeamEventsForTeamDoc(
  doc: StoredTeamDocument
): Promise<TeamEventRecord[]> {
  const storedEvents = await loadStoredEvents(doc.brand.teamId);
  return storedEvents
    .filter((ev) => ev.visibilityScope === 'PUBLIC_HUB')
    .map((ev) => ({
      ...ev,
      ...(ev.liveResultsUrl && isSafeHttpsUrl(ev.liveResultsUrl)
        ? { liveResultsUrl: ev.liveResultsUrl }
        : { liveResultsUrl: undefined }),
      ...(Array.isArray(ev.curatedAlbumLinks)
        ? {
            curatedAlbumLinks: ev.curatedAlbumLinks.filter(
              (a) => a.visibility === 'PUBLIC_HUB' && isSafeHttpsUrl(a.url)
            ),
          }
        : {}),
    }));
}

function buildCalendarFeedUrls(params: {
  teamId: string;
  token: string;
  originUrl?: string;
}): {
  feedUrl: string;
  webcalUrl: string;
  googleCalendarUrl: string;
} {
  const cleanOrigin = (params.originUrl || 'https://meetready.app').replace(/\/+$/, '');
  const feedUrl = `${cleanOrigin}/api/teams/${encodeURIComponent(params.teamId)}/calendar-feed/${encodeURIComponent(params.token)}.ics`;
  const webcalUrl = feedUrl.replace(/^https?:\/\//i, 'webcal://');
  const googleCalendarUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feedUrl)}`;
  return { feedUrl, webcalUrl, googleCalendarUrl };
}

export async function getOrMintPrivateCalendarMeta(params: {
  callerSid: string;
  teamId: string;
  originUrl?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  feedUrl?: string;
  webcalUrl?: string;
  googleCalendarUrl?: string;
  canRotate?: boolean;
  error?: string;
}> {
  return withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) return { ok: false, status: 404, error: 'Team not found.' };
    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (!callerMem) {
      return { ok: false, status: 403, error: 'Team membership required.' };
    }

    let rawToken = doc.calendarFeedTokenPlain;
    if (!rawToken || !doc.calendarFeedTokenHash) {
      rawToken = crypto.randomBytes(24).toString('hex');
      doc.calendarFeedTokenPlain = rawToken;
      doc.calendarFeedTokenHash = hashToken(rawToken);
      doc.updatedAt = new Date().toISOString();
      await saveTeamDocRaw(params.teamId, doc);
    }

    const urls = buildCalendarFeedUrls({
      teamId: params.teamId,
      token: rawToken,
      originUrl: params.originUrl,
    });
    return {
      ok: true,
      ...urls,
      canRotate:
        canProgramWorkoutsRole(callerMem.role) || canManageTeamGovernanceRole(callerMem.role),
    };
  });
}

export async function rotatePrivateCalendarToken(params: {
  callerSid: string;
  teamId: string;
  originUrl?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  feedUrl?: string;
  webcalUrl?: string;
  googleCalendarUrl?: string;
  canRotate?: boolean;
  error?: string;
}> {
  const outcome = await withTeamRowLock(params.teamId, async () => {
    const doc = await loadTeamDocRaw(params.teamId);
    if (!doc) return { ok: false, status: 404, error: 'Team not found.' };
    const callerMem = doc.memberships.find(
      (m) => m.userSid === params.callerSid && m.status !== 'REVOKED'
    );
    if (
      !callerMem ||
      (!canProgramWorkoutsRole(callerMem.role) && !canManageTeamGovernanceRole(callerMem.role))
    ) {
      return { ok: false, status: 403, error: 'Coach or team admin permissions required.' };
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    doc.calendarFeedTokenPlain = rawToken;
    doc.calendarFeedTokenHash = hashToken(rawToken);
    doc.updatedAt = new Date().toISOString();
    await saveTeamDocRaw(params.teamId, doc);

    const urls = buildCalendarFeedUrls({
      teamId: params.teamId,
      token: rawToken,
      originUrl: params.originUrl,
    });
    return {
      ok: true,
      ...urls,
      canRotate: true,
    };
  });

  if (outcome.ok) {
    await appendAuditLogAsync({
      teamId: params.teamId,
      actorSid: params.callerSid,
      action: 'CALENDAR_FEED_TOKEN_ROTATED',
      targetId: params.teamId,
    });
  }

  return outcome;
}

export async function getPrivateTeamCalendarIcsByToken(params: {
  teamId: string;
  token: string;
  originUrl?: string;
}): Promise<{
  ok: boolean;
  status?: number;
  icsBody?: string;
  slug?: string;
  error?: string;
}> {
  const cleanToken = String(params.token || '')
    .trim()
    .replace(/\.ics$/i, '');
  if (!cleanToken || !/^[a-f0-9]{24,96}$/i.test(cleanToken)) {
    return { ok: false, status: 404, error: 'Calendar feed not found.' };
  }

  const doc = await loadTeamDocRaw(params.teamId);
  if (!doc || !doc.calendarFeedTokenHash) {
    return { ok: false, status: 404, error: 'Calendar feed not found.' };
  }
  const incomingHash = hashToken(cleanToken);
  if (!timingSafeStringEqual(incomingHash, doc.calendarFeedTokenHash)) {
    return { ok: false, status: 404, error: 'Calendar feed link invalidated or rotated.' };
  }

  const storedEvents = await loadStoredEvents(params.teamId);
  const visibleEvents = projectSyntheticEventsFromTeamDoc({
    teamId: params.teamId,
    storedEvents,
    broadcastWorkouts: doc.broadcastWorkouts,
    meetDayPackets: doc.meetDayPackets,
  }).filter((ev) => ev.visibilityScope !== 'STAFF_ONLY');

  const mappedEvents: TimedTeamCalendarEventInput[] = visibleEvents.map((ev) => ({
    uid: ev.eventId,
    title: ev.title,
    date: ev.date,
    startTime: ev.startTime,
    endTime: ev.endTime,
    locationName: ev.locationName,
    description: ev.notes,
    busDepartureTime: ev.busDepartureTime,
    meetDelayMinutes: ev.meetDelayMinutes,
    liveResultsUrl: ev.liveResultsUrl,
    updatedAt: ev.updatedAt,
  }));

  const coveredBroadcastIds = new Set(
    visibleEvents.map((ev) => ev.broadcastId).filter((id): id is string => Boolean(id))
  );
  for (const bc of doc.broadcastWorkouts || []) {
    if (coveredBroadcastIds.has(bc.broadcastId)) continue;
    if (Array.isArray(bc.targetMembershipIds) && bc.targetMembershipIds.length > 0) continue;
    mappedEvents.push({
      uid: `bc-${bc.broadcastId}`,
      title: bc.name,
      date: bc.date,
      startTime: bc.scheduledTime,
      locationName: bc.locationName,
      description: bc.description,
      liveResultsUrl: bc.liveResultsUrl,
      updatedAt: bc.createdAt,
    });
  }

  const icsBody = buildTimedTeamCalendarIcs({
    teamName: doc.brand.name,
    shortName: doc.brand.shortName,
    slug: doc.brand.slug,
    timezone: doc.brand.timezone,
    originUrl: params.originUrl,
    calNameSuffix: 'Team Schedule',
    prodId: '-//MeetReady//Private Team Calendar//EN',
    events: mappedEvents,
  });

  return {
    ok: true,
    icsBody,
    slug: doc.brand.slug,
  };
}
