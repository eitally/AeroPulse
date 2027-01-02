import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { checkDistributedRateLimitAsync } from '../rateLimiter.ts';
import {
  deleteTenantVault,
  getScopedPlannedEventsFile,
  getScopedRuntimeStore,
  getVerifiedSessionClaims,
  loadJsonFile,
  loadTenantVaultAsync,
  resolveSessionScopeKey,
  saveTenantVaultAsync,
} from '../sessionContext.ts';
import {
  buildCleanRoomPublicMonographSnapshot,
  PUBLIC_MONOGRAPH_ALLOWED_MODULES,
  RESERVED_PUBLIC_HANDLES,
  sanitizePublicMonographHandle,
  type ClientGeoAggregateInput,
  type PublicMonographStoredRecord,
} from './publicMonographHelper.ts';
import { isCanonicalAuthenticatedClaims } from '../securityUtils.ts';
import { getUserById } from '../authService.ts';
import { validateCoppaAgeInput } from '../coppaGuard.ts';
import { resolveAthleteAgeTier } from '../../src/physiology/ageAndComplianceEngine.ts';
import type { RuntimeSessionStore } from '../sessionContext.ts';
import type {
  AnnualMileageGoal,
  AthleteCloudStateEnvelope,
  AthleteGearItem,
  AthleteProfile,
  DistanceUnit,
  MonographModuleId,
  PlannedWorkoutEvent,
  PublicMonographConfig,
  SessionCheckInRecord,
  TargetGoal,
  TrackFootwearClass,
  UnifiedActivity,
} from '../../src/types.ts';
import { sanitizePracticeVenueCategory } from '../../src/utils/workoutScheduleUtils.ts';

export const athleteStateRouter = express.Router();

/**
 * Ensures cold-start/standalone requests with a valid signed thresh_session cookie
 * have their Strava identity hydrated from thresh_tenant_vault if available.
 */
async function ensureStoreSessionHydrated(req: Request): Promise<void> {
  const store = getScopedRuntimeStore(req);
  if (store?.stravaAthleteId) return;
  const verified = getVerifiedSessionClaims(req);
  if (!verified?.sid) return;
  const shortSid = verified.sid.slice(0, 24);
  const persisted =
    (await loadTenantVaultAsync<Partial<RuntimeSessionStore> | null>(
      `session_${shortSid}`,
      null
    )) ||
    (await loadTenantVaultAsync<Partial<RuntimeSessionStore> | null>(
      `session_${verified.sid}`,
      null
    ));
  if (persisted?.stravaAthleteId && store) {
    store.stravaAthleteId = String(persisted.stravaAthleteId);
  }
}

const VALID_FOOTWEAR_CLASSES: ReadonlySet<TrackFootwearClass> = new Set([
  'DAILY_TRAINER',
  'LIGHTWEIGHT_FLAT_SUPER_TRAINER',
  'CARBON_ROAD_RACER',
  'TRADITIONAL_TRACK_SPIKE',
  'CARBON_SUPER_SPIKE',
]);

const SAFE_PROFILE_KEYS: Array<keyof AthleteProfile> = [
  'name',
  'primarySport',
  'weightKg',
  'restingHr',
  'ftp',
  'indoorFtp',
  'runFtp',
  'lthr',
  'maxHr',
  'runLthr',
  'runMaxHr',
  'thresholdPaceSecsPerKm',
  'swimCssSecsPer100m',
  'swimZones',
  'thresholdHistory',
  'safeSportHideWeight',
  'birthMonthYear',
  'academicDivision',
  'competitionGender',
];

/**
 * Resolves a device-agnostic AES-256-GCM vault key for first-party athlete plans,
 * goals, check-ins, and threshold settings.
 * Anchored to canonical MeetReady userId (`usr_...`) FIRST so connecting Strava later
 * never strands previously created plans/goals, then verified Strava Athlete ID, then session sid.
 */
export function resolveCanonicalAthleteVaultKey(req: Request): string | null {
  const verified = getVerifiedSessionClaims(req);
  if (verified && !isCanonicalAuthenticatedClaims(verified)) {
    return null;
  }
  const sub = String(verified?.sub || '').trim();
  if (sub.startsWith('usr_')) {
    const cleanUserId = sub.replace(/[^0-9a-zA-Z_-]/g, '');
    if (cleanUserId) {
      return `athlete_state_user_${cleanUserId}`;
    }
  }

  const store = getScopedRuntimeStore(req);
  const stravaId = String(store?.stravaAthleteId || '').trim().replace(/[^0-9a-zA-Z_-]/g, '');
  if (stravaId) {
    return `athlete_state_strava_${stravaId}`;
  }

  if (verified?.sid) {
    const cleanSid = verified.sid.replace(/[^0-9a-zA-Z_-]/g, '').slice(0, 32);
    if (cleanSid) {
      return `athlete_state_sid_${cleanSid}`;
    }
  }

  const scopeKey = resolveSessionScopeKey(req);
  if (scopeKey && !verified) {
    return `athlete_state_sid_${scopeKey}`;
  }

  return null;
}

/**
 * Enforces CMP-01 Clean-Room boundaries: strips any raw Strava/Garmin/Wahoo activity streams
 * or payload keys and retains only whitelisted first-party athlete planning/threshold fields.
 */
export function sanitizeAthleteCloudState(
  raw: Partial<AthleteCloudStateEnvelope> | null | undefined,
  existing?: AthleteCloudStateEnvelope | null,
  options?: { isMinorU18?: boolean }
): AthleteCloudStateEnvelope {
  const input = raw || {};
  const base = existing || {
    version: 1 as const,
    updatedAt: '',
    plannedEvents: [],
    targetGoals: [],
    annualMileageGoals: [],
  };

  const plannedEvents: PlannedWorkoutEvent[] = Array.isArray(input.plannedEvents)
    ? input.plannedEvents.slice(0, 450).map((ev) => ({
        id: String(ev?.id || `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
        date: String(ev?.date || '').slice(0, 10),
        name: String(ev?.name || 'Structured Workout').slice(0, 140),
        sportCategory: ev?.sportCategory || 'Running',
        environmentPreference: ev?.environmentPreference || 'FLEXIBLE',
        description: String(ev?.description || '').slice(0, 1200),
        plannedLoad: Number(ev?.plannedLoad || 0),
        plannedDurationSecs: Number(ev?.plannedDurationSecs || 0),
        targetZoneSummary: String(ev?.targetZoneSummary || '').slice(0, 140),
        ...(typeof ev?.workoutSyntax === 'string'
          ? { workoutSyntax: ev.workoutSyntax.slice(0, 4000) }
          : {}),
        ...(typeof ev?.scheduledTime === 'string' && ev.scheduledTime.trim()
          ? { scheduledTime: ev.scheduledTime.trim().slice(0, 16) }
          : {}),
        ...(ev?.sessionSlot === 'SINGLE' || ev?.sessionSlot === 'AM' || ev?.sessionSlot === 'PM'
          ? { sessionSlot: ev.sessionSlot }
          : {}),
        ...(typeof ev?.locationName === 'string' && ev.locationName.trim()
          ? { locationName: ev.locationName.trim().slice(0, 120) }
          : {}),
        ...(() => {
          const cleanCat = sanitizePracticeVenueCategory(ev?.locationCategory);
          return cleanCat ? { locationCategory: cleanCat } : {};
        })(),
        ...(typeof ev?.meetingNotes === 'string' && ev.meetingNotes.trim()
          ? { meetingNotes: ev.meetingNotes.trim().slice(0, 240) }
          : {}),
        ...(Array.isArray(ev?.structuredSteps)
          ? { structuredSteps: ev.structuredSteps.slice(0, 80) }
          : {}),
        ...(ev?.trackSpec && typeof ev.trackSpec === 'object' ? { trackSpec: ev.trackSpec } : {}),
        ...(ev?.footwearClass ? { footwearClass: ev.footwearClass } : {}),
        ...(typeof ev?.spikedDistanceMeters === 'number'
          ? { spikedDistanceMeters: ev.spikedDistanceMeters }
          : {}),
        ...(ev?.trackFacility ? { trackFacility: ev.trackFacility } : {}),
        ...(ev?.meetPriorityTier ? { meetPriorityTier: ev.meetPriorityTier } : {}),
        ...(ev?.source ? { source: ev.source } : {}),
        ...(ev?.planBlockId ? { planBlockId: String(ev.planBlockId) } : {}),
        ...(ev?.planBlockName ? { planBlockName: String(ev.planBlockName) } : {}),
        ...(typeof ev?.planWeekNum === 'number' ? { planWeekNum: ev.planWeekNum } : {}),
      }))
    : base.plannedEvents;

  const targetGoals: TargetGoal[] = Array.isArray(input.targetGoals)
    ? input.targetGoals.slice(0, 120)
    : base.targetGoals;

  const annualMileageGoals: AnnualMileageGoal[] = Array.isArray(input.annualMileageGoals)
    ? input.annualMileageGoals.slice(0, 24)
    : base.annualMileageGoals;

  let athleteProfile = base.athleteProfile;
  if (input.athleteProfile && typeof input.athleteProfile === 'object') {
    const picked: Partial<AthleteProfile> = {};
    for (const key of SAFE_PROFILE_KEYS) {
      if (key in input.athleteProfile && input.athleteProfile[key] !== undefined) {
        (picked as Record<string, unknown>)[key] = input.athleteProfile[key];
      }
    }
    if (base.athleteProfile?.birthMonthYear) {
      const existingCheck = validateCoppaAgeInput({
        birthMonthYear: picked.birthMonthYear || base.athleteProfile.birthMonthYear,
        existingBirthMonthYear: base.athleteProfile.birthMonthYear,
      });
      if (!picked.birthMonthYear || !existingCheck.ok) {
        picked.birthMonthYear = base.athleteProfile.birthMonthYear;
      }
    }
    if (Object.keys(picked).length > 0) {
      athleteProfile = picked;
    }
  }

  const effectiveBirthMonthYear =
    athleteProfile?.birthMonthYear || base.athleteProfile?.birthMonthYear;
  const resolvedAge = effectiveBirthMonthYear
    ? resolveAthleteAgeTier({ birthMonthYear: effectiveBirthMonthYear })
    : null;
  const enforceMinorWeightShield = Boolean(
    options?.isMinorU18 || resolvedAge?.isMinorU18
  );
  if (enforceMinorWeightShield && athleteProfile) {
    const { weightKg: _dropWeightKg, ...restProfile } = athleteProfile;
    athleteProfile = {
      ...restProfile,
      safeSportHideWeight: true,
    };
  }

  const distanceUnit: DistanceUnit | undefined =
    input.distanceUnit === 'km' || input.distanceUnit === 'mi'
      ? input.distanceUnit
      : base.distanceUnit;

  const sessionCheckIns: SessionCheckInRecord[] | undefined = Array.isArray(input.sessionCheckIns)
    ? input.sessionCheckIns.slice(0, 200)
    : base.sessionCheckIns;

  const coachArchivedActivities: UnifiedActivity[] | undefined = Array.isArray(
    input.coachArchivedActivities
  )
    ? input.coachArchivedActivities.slice(0, 150).map((act) => ({
        ...act,
        streams: undefined,
      }))
    : base.coachArchivedActivities;

  const gearItems: AthleteGearItem[] | undefined = Array.isArray(input.gearItems)
    ? input.gearItems.slice(0, 40).map((item, idx) => {
        const cleanType = item?.type === 'BIKE' ? 'BIKE' : 'SHOE';
        const cleanFootwear =
          item?.footwearClass && VALID_FOOTWEAR_CLASSES.has(item.footwearClass)
            ? item.footwearClass
            : undefined;
        const dist = Number(item?.distanceMeters);
        const maxDist = Number(item?.maxRecommendedMeters);
        return {
          id: String(item?.id || `gear-${Date.now()}-${idx}`).slice(0, 80),
          name: String(item?.name || 'Running Shoe').trim().slice(0, 120) || 'Running Shoe',
          type: cleanType,
          distanceMeters: Number.isFinite(dist) && dist >= 0 ? Math.round(dist) : 0,
          maxRecommendedMeters:
            Number.isFinite(maxDist) && maxDist >= 1000 ? Math.round(maxDist) : 724205,
          primary: Boolean(item?.primary),
          ...(typeof item?.brand === 'string' && item.brand.trim()
            ? { brand: item.brand.trim().slice(0, 60) }
            : {}),
          ...(cleanFootwear ? { footwearClass: cleanFootwear } : {}),
          ...(item?.retired ? { retired: true } : {}),
          ...(typeof item?.retiredAt === 'string' && item.retiredAt.trim()
            ? { retiredAt: item.retiredAt.trim().slice(0, 32) }
            : {}),
          ...(typeof item?.purchaseDate === 'string' && item.purchaseDate.trim()
            ? { purchaseDate: item.purchaseDate.trim().slice(0, 16) }
            : {}),
          ...(typeof item?.notes === 'string' && item.notes.trim()
            ? { notes: item.notes.trim().slice(0, 300) }
            : {}),
        };
      })
    : base.gearItems;

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    plannedEvents,
    targetGoals,
    annualMileageGoals,
    ...(athleteProfile ? { athleteProfile } : {}),
    ...(distanceUnit ? { distanceUnit } : {}),
    ...(gearItems !== undefined ? { gearItems } : {}),
    ...(sessionCheckIns ? { sessionCheckIns } : {}),
    ...(coachArchivedActivities?.length ? { coachArchivedActivities } : {}),
  };
}

export async function loadAthleteCloudState(req: Request): Promise<AthleteCloudStateEnvelope | null> {
  await ensureStoreSessionHydrated(req);
  const vaultKey = resolveCanonicalAthleteVaultKey(req);
  if (!vaultKey) return null;

  const existing = await loadTenantVaultAsync<AthleteCloudStateEnvelope | null>(vaultKey, null);
  if (
    existing &&
    (Array.isArray(existing.plannedEvents) ||
      Array.isArray(existing.coachArchivedActivities) ||
      Boolean(existing.athleteProfile))
  ) {
    return existing;
  }

  // Fallback migration: check legacy Strava key, session sid key & /tmp planned events JSON
  const store = getScopedRuntimeStore(req);
  const stravaId = String(store?.stravaAthleteId || '').trim().replace(/[^0-9a-zA-Z_-]/g, '');
  if (stravaId) {
    const stravaKey = `athlete_state_strava_${stravaId}`;
    if (stravaKey !== vaultKey) {
      const stravaEnv = await loadTenantVaultAsync<AthleteCloudStateEnvelope | null>(stravaKey, null);
      if (stravaEnv && Array.isArray(stravaEnv.plannedEvents)) {
        await saveTenantVaultAsync(vaultKey, stravaEnv);
        return stravaEnv;
      }
    }
  }

  const verified = getVerifiedSessionClaims(req);
  const sidKey = verified?.sid
    ? `athlete_state_sid_${verified.sid.replace(/[^0-9a-zA-Z_-]/g, '').slice(0, 32)}`
    : null;
  if (sidKey && sidKey !== vaultKey) {
    const sidEnvelope = await loadTenantVaultAsync<AthleteCloudStateEnvelope | null>(sidKey, null);
    if (sidEnvelope && Array.isArray(sidEnvelope.plannedEvents)) {
      await saveTenantVaultAsync(vaultKey, sidEnvelope);
      return sidEnvelope;
    }
  }

  const legacyFile = getScopedPlannedEventsFile(req);
  const legacyEvents = legacyFile ? loadJsonFile<PlannedWorkoutEvent[]>(legacyFile, []) : [];
  if (legacyEvents.length > 0) {
    const migrated = sanitizeAthleteCloudState({ plannedEvents: legacyEvents });
    await saveTenantVaultAsync(vaultKey, migrated);
    return migrated;
  }

  const emptyUnsaved = sanitizeAthleteCloudState({
    plannedEvents: [],
    targetGoals: [],
    annualMileageGoals: [],
  });
  // Empty string marks an uninitialized cloud vault so local plans created pre-sign-in are never wiped on first sync
  emptyUnsaved.updatedAt = '';
  return emptyUnsaved;
}

export async function saveAthleteCloudState(
  req: Request,
  patch: Partial<AthleteCloudStateEnvelope>,
  options?: { isMinorU18?: boolean }
): Promise<AthleteCloudStateEnvelope | null> {
  await ensureStoreSessionHydrated(req);
  const vaultKey = resolveCanonicalAthleteVaultKey(req);
  if (!vaultKey) return null;

  const existing = await loadAthleteCloudState(req);
  const sanitized = sanitizeAthleteCloudState(patch, existing, options);
  await saveTenantVaultAsync(vaultKey, sanitized);
  return sanitized;
}

function maskMinorWeightOnState(
  state: AthleteCloudStateEnvelope | null,
  isMinorUser: boolean
): AthleteCloudStateEnvelope | null {
  if (!state) return null;
  const profileDob = state.athleteProfile?.birthMonthYear;
  const isMinorProfile = Boolean(
    isMinorUser ||
      (profileDob && resolveAthleteAgeTier({ birthMonthYear: profileDob }).isMinorU18)
  );
  if (!isMinorProfile || !state.athleteProfile) return state;
  const { weightKg: _dropWeightKg, ...restProfile } = state.athleteProfile;
  return {
    ...state,
    athleteProfile: {
      ...restProfile,
      safeSportHideWeight: true,
    },
  };
}

athleteStateRouter.get('/api/athlete-state', async (req: Request, res: Response) => {
  try {
    const vaultKey = resolveCanonicalAthleteVaultKey(req);
    if (!vaultKey) {
      res.json({ ok: true, authenticated: false, state: null });
      return;
    }
    const claims = getVerifiedSessionClaims(req);
    const existingUser = claims?.sub?.startsWith('usr_')
      ? await getUserById(claims.sub).catch(() => null)
      : null;
    const isMinorUser = Boolean(
      existingUser?.birthMonthYear &&
        resolveAthleteAgeTier({ birthMonthYear: existingUser.birthMonthYear }).isMinorU18
    );
    const rawState = await loadAthleteCloudState(req);
    const state = maskMinorWeightOnState(rawState, isMinorUser);
    res.json({ ok: true, authenticated: true, vaultKeyScope: vaultKey.slice(0, 20), state });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load athlete cloud state',
    });
  }
});

athleteStateRouter.put('/api/athlete-state', async (req: Request, res: Response) => {
  try {
    const vaultKey = resolveCanonicalAthleteVaultKey(req);
    if (!vaultKey) {
      res.status(401).json({ error: 'Authentication required to persist athlete cloud state.' });
      return;
    }
    const patch = (req.body || {}) as Partial<AthleteCloudStateEnvelope> & {
      expectedUpdatedAt?: unknown;
    };
    const existingState = await loadAthleteCloudState(req);
    const claims = getVerifiedSessionClaims(req);
    const existingUser = claims?.sub?.startsWith('usr_')
      ? await getUserById(claims.sub).catch(() => null)
      : null;
    const existingBirthMonthYear =
      existingUser?.birthMonthYear || existingState?.athleteProfile?.birthMonthYear;

    const rawHeaderExpected = req.headers['x-expected-updated-at'];
    const headerExpectedUpdatedAt =
      typeof rawHeaderExpected === 'string'
        ? rawHeaderExpected.trim()
        : Array.isArray(rawHeaderExpected) && typeof rawHeaderExpected[0] === 'string'
          ? rawHeaderExpected[0].trim()
          : '';
    const bodyExpectedUpdatedAt =
      typeof patch.expectedUpdatedAt === 'string' ? patch.expectedUpdatedAt.trim() : '';
    const expectedUpdatedAt = bodyExpectedUpdatedAt || headerExpectedUpdatedAt;

    const existingIsMinor = Boolean(
      existingBirthMonthYear &&
        resolveAthleteAgeTier({ birthMonthYear: existingBirthMonthYear }).isMinorU18
    );

    if (
      expectedUpdatedAt &&
      existingState?.updatedAt &&
      expectedUpdatedAt !== existingState.updatedAt
    ) {
      res.status(409).json({
        ok: false,
        conflict: true,
        error:
          'Athlete cloud state was modified on another device. Merge with the latest server state and retry.',
        state: maskMinorWeightOnState(existingState, existingIsMinor),
      });
      return;
    }

    const ageCheck = validateCoppaAgeInput({
      birthMonthYear: patch.athleteProfile?.birthMonthYear,
      existingBirthMonthYear,
    });
    if (!ageCheck.ok) {
      res.status(ageCheck.statusCode || 400).json({ ok: false, error: ageCheck.error });
      return;
    }

    const canonicalBirthMonthYear = ageCheck.birthMonthYear || existingBirthMonthYear;
    const isMinorUser = Boolean(
      canonicalBirthMonthYear &&
        resolveAthleteAgeTier({ birthMonthYear: canonicalBirthMonthYear }).isMinorU18
    );

    let normalizedPatch: Partial<AthleteCloudStateEnvelope> = patch;
    if (patch.athleteProfile) {
      const nextProfile: Partial<AthleteProfile> = {
        ...patch.athleteProfile,
        ...(ageCheck.birthMonthYear ? { birthMonthYear: ageCheck.birthMonthYear } : {}),
      };
      if (isMinorUser) {
        delete nextProfile.weightKg;
        nextProfile.safeSportHideWeight = true;
      }
      normalizedPatch = {
        ...patch,
        athleteProfile: nextProfile,
      };
    }

    const saved = await saveAthleteCloudState(req, normalizedPatch, { isMinorU18: isMinorUser });
    // Auto-revoke any existing public monograph immediately if DOB resolves/locks as U18 minor
    if (isMinorUser) {
      const vaultKey = resolveCanonicalAthleteVaultKey(req);
      if (vaultKey) {
        const ptr = await loadTenantVaultAsync<{ handle?: string } | null>(
          ownerPointerVaultKey(vaultKey),
          null
        ).catch(() => null);
        if (ptr?.handle) {
          await deleteTenantVault(handleVaultKey(ptr.handle)).catch(() => undefined);
        }
        await deleteTenantVault(ownerPointerVaultKey(vaultKey)).catch(() => undefined);
      }
    }
    res.json({ ok: true, authenticated: true, state: saved });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to save athlete cloud state',
    });
  }
});

// ----------------------------------------------------------------------------
// Clean-Room Public Athlete Monograph (/athlete/:handle) — Adult 18+ Opt-In
// ----------------------------------------------------------------------------

function ownerPointerVaultKey(vaultKey: string): string {
  const hash = crypto.createHash('sha256').update(vaultKey).digest('hex').slice(0, 36);
  return `public_monograph_owner_${hash}`;
}

function handleVaultKey(handle: string): string {
  return `public_monograph_handle_${handle}`;
}

function resolveAuthenticatedMonographOwnerKey(req: Request): string | null {
  const claims = getVerifiedSessionClaims(req);
  if (!claims?.sid || !isCanonicalAuthenticatedClaims(claims)) {
    return null;
  }
  const sub = String(claims.sub || '').trim();
  if (sub.startsWith('usr_')) {
    const cleanUserId = sub.replace(/[^0-9a-zA-Z_-]/g, '');
    if (cleanUserId) return `athlete_state_user_${cleanUserId}`;
  }
  const store = getScopedRuntimeStore(req);
  const stravaId = String(store?.stravaAthleteId || '').trim().replace(/[^0-9a-zA-Z_-]/g, '');
  if (stravaId) return `athlete_state_strava_${stravaId}`;
  return null;
}

async function resolvePublicMonographEligibility(req: Request): Promise<{
  allowed: boolean;
  isMinorU18: boolean;
  reason?: string;
}> {
  const claims = getVerifiedSessionClaims(req);
  const existingUser = claims?.sub?.startsWith('usr_')
    ? await getUserById(claims.sub).catch(() => null)
    : null;
  const state = await loadAthleteCloudState(req).catch(() => null);
  const dob = existingUser?.birthMonthYear || state?.athleteProfile?.birthMonthYear;
  if (!dob) {
    // Fail-closed: require verified adult DOB before allowing public profile publishing
    return {
      allowed: false,
      isMinorU18: false,
      reason:
        'Verify your birth month/year in Settings to confirm you are 18+ before publishing a public athlete monograph.',
    };
  }
  const tier = resolveAthleteAgeTier({ birthMonthYear: dob });
  if (tier.isMinorU18) {
    return {
      allowed: false,
      isMinorU18: true,
      reason:
        'Public athlete monographs are blocked for U18 minor accounts under MeetReady SafeSport policy.',
    };
  }
  return { allowed: true, isMinorU18: false };
}

athleteStateRouter.get('/api/athlete/public-monograph', async (req: Request, res: Response) => {
  try {
    const vaultKey = resolveAuthenticatedMonographOwnerKey(req);
    if (!vaultKey) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const eligibility = await resolvePublicMonographEligibility(req);
    const pointer = await loadTenantVaultAsync<{
      handle: string;
      stravaRecordsExcluded?: number;
    } | null>(ownerPointerVaultKey(vaultKey), null);
    if (!pointer?.handle) {
      res.json({
        ok: true,
        config: null,
        stravaRecordsExcluded: 0,
        isMinorU18: eligibility.isMinorU18,
        adultVerified: eligibility.allowed,
      });
      return;
    }
    const record = await loadTenantVaultAsync<PublicMonographStoredRecord | null>(
      handleVaultKey(pointer.handle),
      null
    );
    if (!record || record.ownerVaultKey !== vaultKey) {
      res.json({
        ok: true,
        config: null,
        stravaRecordsExcluded: 0,
        isMinorU18: eligibility.isMinorU18,
        adultVerified: eligibility.allowed,
      });
      return;
    }
    res.json({
      ok: true,
      config: record.snapshot.config,
      stravaRecordsExcluded: record.snapshot.stravaRecordsExcluded,
      isMinorU18: eligibility.isMinorU18,
      adultVerified: eligibility.allowed,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load public monograph config.',
    });
  }
});

athleteStateRouter.put('/api/athlete/public-monograph', async (req: Request, res: Response) => {
  try {
    const vaultKey = resolveAuthenticatedMonographOwnerKey(req);
    if (!vaultKey) {
      res.status(401).json({ error: 'Verified authentication required to publish public monograph.' });
      return;
    }
    const rl = await checkDistributedRateLimitAsync(`mono_put:${vaultKey}`, 15, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ ok: false, error: 'Too many publish requests. Try again shortly.' });
      return;
    }
    const eligibility = await resolvePublicMonographEligibility(req);
    if (!eligibility.allowed) {
      res.status(403).json({
        ok: false,
        error: eligibility.reason || 'Public athlete monographs require a verified 18+ account.',
      });
      return;
    }
    const body = (req.body || {}) as {
      handle?: unknown;
      displayName?: unknown;
      locationLabel?: unknown;
      disciplineLabel?: unknown;
      enabledModules?: unknown;
      defaultUnit?: unknown;
      activities?: unknown;
      plannedEvents?: unknown;
      geoAggregate?: ClientGeoAggregateInput | null;
      featuredBadges?: unknown;
    };

    const cleanHandle = sanitizePublicMonographHandle(body.handle);
    if (cleanHandle.length < 3) {
      res.status(400).json({
        ok: false,
        error: 'Handle must contain at least 3 letters, numbers, or hyphens.',
      });
      return;
    }
    if (RESERVED_PUBLIC_HANDLES.has(cleanHandle)) {
      res.status(400).json({
        ok: false,
        error: 'That handle is reserved. Choose another handle.',
      });
      return;
    }

    const existingForHandle = await loadTenantVaultAsync<PublicMonographStoredRecord | null>(
      handleVaultKey(cleanHandle),
      null
    );
    if (existingForHandle && existingForHandle.ownerVaultKey !== vaultKey) {
      res.status(409).json({
        ok: false,
        error: 'That public handle is already claimed. Choose another handle.',
      });
      return;
    }

    const pointer = await loadTenantVaultAsync<{ handle: string } | null>(
      ownerPointerVaultKey(vaultKey),
      null
    );
    if (pointer?.handle && pointer.handle !== cleanHandle) {
      await deleteTenantVault(handleVaultKey(pointer.handle)).catch(() => undefined);
    }

    const rawMods = Array.isArray(body.enabledModules) ? body.enabledModules : [];
    const safeModules = rawMods
      .map((m) => String(m || '') as MonographModuleId)
      .filter((m) => PUBLIC_MONOGRAPH_ALLOWED_MODULES.has(m));
    const finalModules: MonographModuleId[] =
      safeModules.length > 0 ? Array.from(new Set(safeModules)) : ['pr_chronometer'];

    const nowIso = new Date().toISOString();
    const config: PublicMonographConfig = {
      handle: cleanHandle,
      displayName: String(body.displayName || 'MeetReady Athlete').trim().slice(0, 80) || 'Athlete',
      ...(typeof body.locationLabel === 'string' && body.locationLabel.trim()
        ? { locationLabel: body.locationLabel.trim().slice(0, 60) }
        : {}),
      ...(typeof body.disciplineLabel === 'string' && body.disciplineLabel.trim()
        ? { disciplineLabel: body.disciplineLabel.trim().slice(0, 60) }
        : {}),
      enabledModules: finalModules,
      defaultUnit: body.defaultUnit === 'km' ? 'km' : 'mi',
      publishedAt: existingForHandle?.snapshot.config.publishedAt || nowIso,
      updatedAt: nowIso,
    };

    const rawActivities = Array.isArray(body.activities) ? body.activities : [];
    const cloudState = await loadAthleteCloudState(req).catch(() => null);
    const plannedEvents = Array.isArray(body.plannedEvents)
      ? (body.plannedEvents as PlannedWorkoutEvent[])
      : cloudState?.plannedEvents || [];

    const snapshot = buildCleanRoomPublicMonographSnapshot({
      rawActivities,
      plannedEvents,
      config,
      geoAggregate: body.geoAggregate || null,
      featuredBadges: body.featuredBadges,
      nowIso,
      cleanRoomProvenance: 'CLIENT_FILTERED_FIRST_PARTY',
    });

    await saveTenantVaultAsync(handleVaultKey(cleanHandle), {
      ownerVaultKey: vaultKey,
      snapshot,
    } satisfies PublicMonographStoredRecord);
    await saveTenantVaultAsync(ownerPointerVaultKey(vaultKey), {
      handle: cleanHandle,
      stravaRecordsExcluded: snapshot.stravaRecordsExcluded,
    });

    res.json({
      ok: true,
      config: snapshot.config,
      stravaRecordsExcluded: snapshot.stravaRecordsExcluded,
      firstPartyActivityCount: snapshot.firstPartyActivityCount,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to publish public monograph.',
    });
  }
});

athleteStateRouter.delete('/api/athlete/public-monograph', async (req: Request, res: Response) => {
  try {
    const vaultKey = resolveAuthenticatedMonographOwnerKey(req);
    if (!vaultKey) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rl = await checkDistributedRateLimitAsync(`mono_del:${vaultKey}`, 15, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ ok: false, error: 'Too many requests. Try again shortly.' });
      return;
    }
    const pointer = await loadTenantVaultAsync<{ handle: string } | null>(
      ownerPointerVaultKey(vaultKey),
      null
    );
    if (pointer?.handle) {
      await deleteTenantVault(handleVaultKey(pointer.handle)).catch(() => undefined);
    }
    await deleteTenantVault(ownerPointerVaultKey(vaultKey)).catch(() => undefined);
    res.json({ ok: true, revoked: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to revoke public monograph.',
    });
  }
});

athleteStateRouter.get('/api/public/athlete/:handle', async (req: Request, res: Response) => {
  try {
    const ip = String(req.ip || req.socket?.remoteAddress || 'anon');
    const rl = await checkDistributedRateLimitAsync(`mono_get:${ip}`, 60, 60_000);
    if (!rl.allowed) {
      res.status(429).json({ ok: false, error: 'Rate limit exceeded. Try again shortly.' });
      return;
    }
    const cleanHandle = sanitizePublicMonographHandle(req.params.handle);
    if (cleanHandle.length < 3 || RESERVED_PUBLIC_HANDLES.has(cleanHandle)) {
      res.status(404).json({ ok: false, error: 'Public athlete monograph not found.' });
      return;
    }
    const record = await loadTenantVaultAsync<PublicMonographStoredRecord | null>(
      handleVaultKey(cleanHandle),
      null
    );
    if (!record?.snapshot) {
      res.status(404).json({ ok: false, error: 'Public athlete monograph not found or revoked.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json({ ok: true, snapshot: record.snapshot });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load public athlete monograph.',
    });
  }
});
