/**
 * Strava API Legal Clean-Room Firewall (Strava API Agreement Sec 5.3):
 * Strips any Strava-originated activity, segment, polyline, or social metadata
 * before passing athlete telemetry into any LLM / generative AI context window
 * or cross-athlete analytics pipeline.
 */
const FIRST_PARTY_HARDWARE_TOKENS = [
  'garmin',
  'wahoo',
  'coros',
  'suunto',
  'polar',
  'apple_watch',
  'apple watch',
  'apple_health',
  'apple health',
  'health_connect',
  'health connect',
  'intervals',
];

const ALLOWED_CLEAN_ROOM_PROVENANCE_TOKENS = [
  ...FIRST_PARTY_HARDWARE_TOKENS,
  'apple',
  'thresh_stopwatch',
  'thresh stopwatch',
  'meetready stopwatch',
  'meetready',
  'stopwatch',
  'manual',
  'official_race',
  'official race',
  'official fat',
  'athletic.net',
  'tfrrs',
  'milesplit',
  'runsignup',
];

const WORD_BOUNDARY_FIT_RE = /(?:^|[^a-z0-9])fit(?:[^a-z0-9]|$)/;

function matchesCleanRoomToken(raw: string): boolean {
  const low = raw.trim().toLowerCase();
  if (!low) return false;
  if (WORD_BOUNDARY_FIT_RE.test(low)) return true;
  return ALLOWED_CLEAN_ROOM_PROVENANCE_TOKENS.some((tok) => low.includes(tok));
}

export function isStravaOriginRecord(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Record<string, unknown>;
  const stravaIdVal = obj.stravaId ?? obj.stravaActivityId;
  if (
    stravaIdVal !== undefined &&
    stravaIdVal !== null &&
    String(stravaIdVal).trim() !== ''
  ) {
    return true;
  }
  const src = String(
    obj.source || obj.ingestionSource || obj.externalSource || obj.id || ''
  ).toLowerCase();
  if (src.includes('strava')) return true;
  const badges = Array.isArray(obj.sourceBadges)
    ? obj.sourceBadges.map((b: unknown) => String(b).toLowerCase())
    : [];
  if (badges.some((b) => b.includes('strava'))) return true;
  return false;
}

export function hasVerifiedCleanRoomProvenance(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  if (isStravaOriginRecord(item)) return false;
  const obj = item as Record<string, unknown>;
  const badges = Array.isArray(obj.sourceBadges)
    ? obj.sourceBadges.map((b: unknown) => String(b).toLowerCase())
    : [];
  if (badges.some((b) => matchesCleanRoomToken(b))) {
    return true;
  }
  const src = String(
    obj.source || obj.ingestionSource || obj.externalSource || obj.id || ''
  ).toLowerCase();
  return matchesCleanRoomToken(src);
}

const SAFESPORT_WEIGHT_AND_BODY_COMP_KEYS = new Set([
  'weightkg',
  'weightlbs',
  'weight',
  'bmi',
  'bodymassindex',
  'bodyfatpct',
  'bodyfat',
  'leanbodymass',
  'wattsperkg',
  'avgwattsperkg',
  'targetwkg',
  'wkg',
  'wperkg',
]);

/**
 * Recursively strips all body-weight, BMI, body-composition, and W/kg properties
 * from telemetry payloads under U18 Safe-Sport / Zero-Weight enforcement.
 */
export function stripSafeSportWeightAndBodyCompFields<T>(
  input: T,
  options?: { maskWellnessWeightKgZero?: boolean }
): T {
  if (input === null || input === undefined || typeof input !== 'object') {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) =>
      stripSafeSportWeightAndBodyCompFields(item, options)
    ) as unknown as T;
  }
  const record = input as Record<string, unknown>;
  const isWellnessDayRecord = 'hrvRMSSD' in record || 'restingHR' in record;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    const lowerKey = k.toLowerCase();
    if (lowerKey === 'weightkg' && options?.maskWellnessWeightKgZero && isWellnessDayRecord) {
      out[k] = 0;
      continue;
    }
    if (SAFESPORT_WEIGHT_AND_BODY_COMP_KEYS.has(lowerKey)) {
      continue;
    }
    out[k] = stripSafeSportWeightAndBodyCompFields(v, options);
  }
  return out as T;
}

export interface CleanRoomSanitizedMetadata {
  cleanRoomPolicy: 'FIRST_PARTY_GARMIN_FIT_WELLNESS_ONLY';
  stravaRecordsFiltered: number;
  safeSportHideWeight?: boolean;
  zeroWeightEnforced?: boolean;
}

export function sanitizeTelemetryForCleanRoom<T extends Record<string, unknown>>(
  rawSummary: T,
  options?: { forceZeroWeight?: boolean; requireFirstPartyProvenance?: boolean }
): T & CleanRoomSanitizedMetadata;
export function sanitizeTelemetryForCleanRoom(
  rawSummary: unknown,
  options?: { forceZeroWeight?: boolean; requireFirstPartyProvenance?: boolean }
): Record<string, unknown> & Partial<CleanRoomSanitizedMetadata>;
export function sanitizeTelemetryForCleanRoom(
  rawSummary: unknown,
  options?: { forceZeroWeight?: boolean; requireFirstPartyProvenance?: boolean }
): Record<string, unknown> & Partial<CleanRoomSanitizedMetadata> {
  if (!rawSummary || typeof rawSummary !== 'object') return {};
  let clone: Record<string, unknown> = { ...(rawSummary as Record<string, unknown>) };

  let strippedCount = 0;
  for (const key of [
    'recentWorkouts',
    'recentActivities',
    'activities',
    'workouts',
    'completedActivities',
  ]) {
    const rawList = clone[key];
    if (Array.isArray(rawList)) {
      const before = rawList.length;
      const requirePositive = Boolean(
        options?.requireFirstPartyProvenance || key === 'recentWorkouts'
      );
      const filtered = rawList.filter((item: unknown) =>
        requirePositive ? hasVerifiedCleanRoomProvenance(item) : !isStravaOriginRecord(item)
      );
      clone[key] = filtered;
      strippedCount += before - filtered.length;
    }
  }

  // Whenever ANY Strava activities were stripped, strip Strava-calibrated aggregate load fields
  // from wellness summaries so Strava-influenced fitness numbers never enter AI context or peer views
  // (Strava API Agreement Sec 5.3).
  if (strippedCount > 0) {
    const stripStravaDerivedLoad = (obj: unknown) => {
      if (!obj || typeof obj !== 'object') return obj;
      const copy: Record<string, unknown> = { ...(obj as Record<string, unknown>) };
      for (const k of [
        'ctl',
        'atl',
        'tsb',
        'rampRate',
        'loadRatio',
        'dailyLoad',
        'acuteLoad',
        'chronicLoad',
        'acwr',
      ]) {
        delete copy[k];
      }
      return copy;
    };
    if (clone.latestWellness) clone.latestWellness = stripStravaDerivedLoad(clone.latestWellness);
    if (clone.todayWellness) clone.todayWellness = stripStravaDerivedLoad(clone.todayWellness);
    if (clone.garminHealthSummary) {
      clone.garminHealthSummary = stripStravaDerivedLoad(clone.garminHealthSummary);
    }
  }

  delete clone.stravaSegments;
  delete clone.stravaKudos;
  delete clone.stravaAthleteId;
  delete clone.segmentEfforts;

  if (
    options?.forceZeroWeight ||
    clone.safeSportHideWeight ||
    clone.isMinorU18 ||
    clone.enforceZeroWeight
  ) {
    clone = stripSafeSportWeightAndBodyCompFields(clone);
    clone.safeSportHideWeight = true;
    clone.zeroWeightEnforced = true;
  }

  clone.cleanRoomPolicy = 'FIRST_PARTY_GARMIN_FIT_WELLNESS_ONLY';
  clone.stravaRecordsFiltered = strippedCount;
  return clone;
}
