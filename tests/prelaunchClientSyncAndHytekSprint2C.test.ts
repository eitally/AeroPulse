import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoogleGenAI } from '@google/genai';
import {
  VISIBILITY_REHYDRATE_IDLE_MS,
  buildAthleteCloudStatePutPayload,
  mergeAthleteCloudStateOnConflict,
  type CloudSyncTrackedSnapshot,
  type TrackedCloudField,
} from '../src/hooks/useAthleteCloudSync.ts';
import {
  parseHy3FieldMarkToMeters,
  parseHyTekHy3File,
} from '../src/utils/athleticNetAndTfrrsEngine.ts';
import { STORAGE_KEYS, clearAllUserBrowserStorage } from '../src/utils/storageKeys.ts';
import {
  MAX_STRAVA_IDENTITY_CACHE_ENTRIES,
  ensureValidStravaAccessToken,
  inFlightStravaRefreshByScope,
  stravaIdentityByToken,
  stravaRouter,
} from '../server/routers/stravaRouter.ts';
import {
  loadGarminSessionAsync,
  saveGarminSession,
} from '../server/garminConnectService.ts';
import {
  GEMINI_FALLBACK_CANDIDATE_MODELS,
  GEMINI_REQUEST_TIMEOUT_MS,
  generateGeminiContentWithFallback,
} from '../server/routers/coachRouter.ts';
import {
  bindRequestScopeKey,
  getScopedRuntimeStore,
  requestContext,
} from '../server/sessionContext.ts';
import { issueSessionToken } from '../server/securityUtils.ts';
import type { AthleteCloudStateEnvelope, AthleteProfile } from '../src/types.ts';

const ROOT = process.cwd();

function padRight(value: string, width: number): string {
  return value.slice(0, width).padEnd(width, ' ');
}

function makeBaseProfile(overrides: Partial<AthleteProfile> = {}): AthleteProfile {
  return {
    athleteId: 'ath-test-1',
    name: 'Alex Runner',
    primarySport: 'Running',
    weightKg: 66,
    restingHr: 48,
    vo2MaxCycling: 58,
    vo2MaxRunning: 62,
    ftp: 260,
    indoorFtp: 255,
    eFtp: 262,
    wPrime: 18000,
    pMax: 950,
    lthr: 172,
    maxHr: 192,
    sweetSpotMinPct: 88,
    sweetSpotMaxPct: 94,
    runFtp: 310,
    runEFtp: 312,
    runLthr: 176,
    runMaxHr: 196,
    thresholdPaceSecsPerKm: 240,
    powerZones: [],
    hrZones: [],
    runHrZones: [],
    lastSyncedAt: '2026-05-01T00:00:00.000Z',
    source: 'DEFAULT',
    ...overrides,
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Pre-Launch Hardening Sprint 2C: Client Cloud Sync, Hy-Tek .hy3, Logout Hygiene, Provider Reliability & SRE Config', () => {
  const origFetch = globalThis.fetch;
  const origLocalStorage = globalThis.localStorage;
  const origSessionStorage = globalThis.sessionStorage;
  const origIndexedDb = globalThis.indexedDB;

  beforeEach(() => {
    stravaIdentityByToken.clear();
    inFlightStravaRefreshByScope.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('fetch', origFetch);
    if (origLocalStorage) vi.stubGlobal('localStorage', origLocalStorage);
    if (origSessionStorage) vi.stubGlobal('sessionStorage', origSessionStorage);
    if (origIndexedDb) {
      vi.stubGlobal('indexedDB', origIndexedDb);
    } else {
      delete (globalThis as Record<string, unknown>).indexedDB;
    }
  });

  describe('1. Multi-Device / Stale-Tab Client Cloud Sync Safety', () => {
    it('includes expectedUpdatedAt in PUT payload and merges 409 conflicts without clobbering untouched phone edits', () => {
      const localSnap: CloudSyncTrackedSnapshot = {
        plannedEvents: [
          {
            id: 'ev-shared-1',
            date: '2026-05-01',
            name: 'Easy Aerobic Run',
            sportCategory: 'Running',
            environmentPreference: 'OUTDOOR',
            description: '45 min easy',
            plannedLoad: 45,
            plannedDurationSecs: 2700,
            targetZoneSummary: 'Z2',
          },
        ],
        targetGoals: [
          {
            id: 'goal-laptop-new',
            title: 'Sub-4:25 1600m',
            type: 'RACE_EVENT',
            sportCategory: 'Running',
            targetDate: '2026-05-22',
            priority: 'A-Race',
            currentValue: 272,
            targetValue: 265,
            unit: 'secs',
            notes: 'Added on laptop',
          },
        ],
        annualMileageGoals: [
          { sportCategory: 'Running', year: 2026, targetDistanceMeters: 1_609_344 },
        ],
        athleteProfile: makeBaseProfile({ name: 'Stale Laptop Name', thresholdPaceSecsPerKm: 245 }),
        distanceUnit: 'mi',
        gearItems: [],
        sessionCheckIns: [],
      };

      const payloadWithExpected = buildAthleteCloudStatePutPayload(
        localSnap,
        '2026-05-01T14:00:00.000Z'
      );
      expect(payloadWithExpected.expectedUpdatedAt).toBe('2026-05-01T14:00:00.000Z');

      const payloadWithoutExpected = buildAthleteCloudStatePutPayload(localSnap, '');
      expect(payloadWithoutExpected.expectedUpdatedAt).toBeUndefined();

      // Server has fresher phone edits on plannedEvents, athleteProfile, and targetGoals
      const fresherPhoneServerState: AthleteCloudStateEnvelope = {
        version: 1,
        updatedAt: '2026-05-01T14:05:00.000Z',
        plannedEvents: [
          ...localSnap.plannedEvents,
          {
            id: 'ev-phone-2',
            date: '2026-05-02',
            name: 'Phone Track Threshold 5x1K',
            sportCategory: 'Running',
            environmentPreference: 'OUTDOOR',
            description: 'Added on phone',
            plannedLoad: 78,
            plannedDurationSecs: 3600,
            targetZoneSummary: 'Z4',
          },
        ],
        targetGoals: [
          {
            id: 'goal-phone-existing',
            title: 'League Finals Top 3',
            type: 'RACE_EVENT',
            sportCategory: 'Running',
            targetDate: '2026-05-15',
            priority: 'B-Race',
            currentValue: 5,
            targetValue: 3,
            unit: 'place',
            notes: 'Added on phone',
          },
        ],
        annualMileageGoals: [
          { sportCategory: 'Running', year: 2026, targetDistanceMeters: 2_000_000 },
        ],
        athleteProfile: makeBaseProfile({ name: 'Fresh Phone Name', thresholdPaceSecsPerKm: 235 }),
        distanceUnit: 'km',
        gearItems: [],
        sessionCheckIns: [],
      };

      // Laptop only edited targetGoals; plannedEvents, athleteProfile, distanceUnit were untouched
      const editedFields = new Set<TrackedCloudField>(['targetGoals']);
      const merged = mergeAthleteCloudStateOnConflict(
        localSnap,
        fresherPhoneServerState,
        editedFields
      );

      // Untouched fields adopt fresher phone state
      expect(merged.plannedEvents.map((e) => e.id)).toEqual(['ev-shared-1', 'ev-phone-2']);
      expect(merged.athleteProfile.name).toBe('Fresh Phone Name');
      expect(merged.athleteProfile.thresholdPaceSecsPerKm).toBe(235);
      expect(merged.distanceUnit).toBe('km');
      expect(merged.annualMileageGoals[0].targetDistanceMeters).toBe(2_000_000);

      // Locally edited targetGoals merges phone + laptop goals non-destructively
      expect(merged.targetGoals.map((g) => g.id).sort()).toEqual([
        'goal-laptop-new',
        'goal-phone-existing',
      ]);
    });

    it('wires 409 Conflict handling, >30s visibilitychange re-hydration, and keepalive pagehide flush in useAthleteCloudSync', () => {
      expect(VISIBILITY_REHYDRATE_IDLE_MS).toBe(30_000);
      const syncSrc = fs.readFileSync(
        path.join(ROOT, 'src', 'hooks', 'useAthleteCloudSync.ts'),
        'utf8'
      );
      expect(syncSrc).toContain('expectedUpdatedAt');
      expect(syncSrc).toContain('res.status === 409');
      expect(syncSrc).toContain('visibilitychange');
      expect(syncSrc).toContain('VISIBILITY_REHYDRATE_IDLE_MS');
      expect(syncSrc).toContain("window.addEventListener('pagehide'");
      expect(syncSrc).toContain('keepalive: true');
    });
  });

  describe('2. Hy-Tek .hy3 Imperial Field Marks & Multi-Team Invitational Filtering', () => {
    it('converts E1/E2 imperial decimal feet (unitChar E) and FF-II.HH marks accurately to meters', () => {
      // 18.50 feet = 5.6388m -> 5.639m -> 18' 6" (5.64m), NOT 18.50m (60' 8.25")
      const decimalFeetMeters = parseHy3FieldMarkToMeters('18.50', 'E');
      expect(decimalFeetMeters).toBeCloseTo(5.639, 3);

      // 21-04.50 = 21 ft 4.5 in = 6.5151m
      const ftInMeters = parseHy3FieldMarkToMeters('21-04.50', 'E');
      expect(ftInMeters).toBeCloseTo(6.515, 3);

      // Metric 6.52 with unitChar M stays 6.52m
      const metricMeters = parseHy3FieldMarkToMeters('6.52', 'M');
      expect(metricMeters).toBeCloseTo(6.52, 2);

      // Build minimal .hy3 with E1 LJ imperial decimal feet (18.50 E) and E1 TJ feet-inches (42-06.00 E)
      const c1 = `C1${padRight('LINC', 5)}${padRight('Lincoln High School', 30)}`;
      const d1 = `D1M00001${padRight('Carter', 20)}${padRight('Devon', 20)}${padRight('Devon', 15)}M  2026${padRight('Varsity', 12)}${padRight('LINC', 5)}`;
      const e1DecimalFt = `E1M00001${padRight('Carte', 5)}MM ${padRight('LJ', 10)}${padRight('Varsity', 12)}${padRight('18.50', 8)}E`;
      const e1FtIn = `E1M00001${padRight('Carte', 5)}MM ${padRight('TJ', 10)}${padRight('Varsity', 12)}${padRight('42-06.00', 8)}E`;
      const e1Metric = `E1M00001${padRight('Carte', 5)}MM ${padRight('SP', 10)}${padRight('Varsity', 12)}${padRight('15.24', 8)}M`;

      const parsed = parseHyTekHy3File([c1, d1, e1DecimalFt, e1FtIn, e1Metric].join('\r\n'));
      const ljEntry = parsed.entries.find((e) => e.eventCode === 'LJ');
      const tjEntry = parsed.entries.find((e) => e.eventCode === 'TJ');
      const spEntry = parsed.entries.find((e) => e.eventCode === 'SP');

      expect(ljEntry?.seedMark).toBe(`18' 6" (5.64m)`);
      expect(ljEntry?.seedMark).not.toContain('18.50m');
      expect(tjEntry?.seedMark).toBe(`42' 6" (12.95m)`);
      expect(spEntry?.seedMark).toBe(`50' 0" (15.24m)`);
    });

    it('tracks multiple C1 teams without mislabeling rival schools and supports filterTeamCode', () => {
      const lines = [
        `B1${padRight('Bay Area Invitational', 45)}${padRight('Stadium', 45)}05092026`,
        `C1${padRight('LINC', 5)}${padRight('Lincoln High School', 30)}`,
        `D1F00001${padRight('Patel', 20)}${padRight('Maya', 20)}${padRight('Maya', 15)}F  2027${padRight('Varsity', 12)}${padRight('LINC', 5)}`,
        `E1F00001${padRight('Patel', 5)}FF ${padRight('1600', 10)}${padRight('Varsity', 12)}${padRight('308.42', 8)}S`,
        `E2${padRight('1600', 10)}${padRight('305.11', 8)}S ${padRight('Maya Patel', 30)}`,
        `C1${padRight('OAKG', 5)}${padRight('Oak Grove High School', 30)}`,
        `D1M00002${padRight('Rivera', 20)}${padRight('Mateo', 20)}${padRight('Mateo', 15)}M  2026${padRight('Varsity', 12)}${padRight('OAKG', 5)}`,
        `E1M00002${padRight('River', 5)}MM ${padRight('LJ', 10)}${padRight('Varsity', 12)}${padRight('21.50', 8)}E`,
        `E2${padRight('LJ', 10)}${padRight('22.00', 8)}E ${padRight('Mateo Rivera', 30)}`,
      ];
      const rawHy3 = lines.join('\r\n');

      // Unfiltered: detects both teams and preserves each athlete's school accurately
      const all = parseHyTekHy3File(rawHy3);
      expect(all.teams).toEqual([
        { teamCode: 'LINC', teamName: 'Lincoln High School' },
        { teamCode: 'OAKG', teamName: 'Oak Grove High School' },
      ]);
      expect(all.athletes).toHaveLength(2);
      const maya = all.athletes.find((a) => a.name === 'Maya Patel');
      const mateo = all.athletes.find((a) => a.name === 'Mateo Rivera');
      expect(maya?.teamCode).toBe('LINC');
      expect(maya?.teamName).toBe('Lincoln High School');
      expect(mateo?.teamCode).toBe('OAKG');
      expect(mateo?.teamName).toBe('Oak Grove High School');

      expect(all.results).toHaveLength(2);
      expect(all.results.find((r) => r.athleteName === 'Maya Patel')?.teamName).toBe(
        'Lincoln High School'
      );
      const mateoRes = all.results.find((r) => r.athleteName === 'Mateo Rivera');
      expect(mateoRes?.teamName).toBe('Oak Grove High School');
      expect(mateoRes?.fieldMarkMeters).toBeCloseTo(6.706, 2);

      // Filtered to LINC: excludes Oak Grove athletes/entries/results while keeping full detected teams list
      const lincOnly = parseHyTekHy3File(rawHy3, { filterTeamCode: 'linc' });
      expect(lincOnly.teamCode).toBe('LINC');
      expect(lincOnly.teamName).toBe('Lincoln High School');
      expect(lincOnly.teams).toHaveLength(2);
      expect(lincOnly.athletes.map((a) => a.name)).toEqual(['Maya Patel']);
      expect(lincOnly.entries.map((e) => e.athleteName)).toEqual(['Maya Patel']);
      expect(lincOnly.results.map((r) => r.athleteName)).toEqual(['Maya Patel']);
    });
  });

  describe('3. Shared School Device Sign-Out Hygiene', () => {
    it('purges MeetReadyStopwatchOutboxDB, MeetReadyFieldOutboxDB, and MeetReadyChatOutboxDB on sign-out while preserving device preferences', () => {
      const memLocal = createMemoryStorage();
      const memSession = createMemoryStorage();
      memLocal.setItem(STORAGE_KEYS.STOPWATCH_OUTBOX, JSON.stringify([{ batchId: 'b1' }]));
      memLocal.setItem(STORAGE_KEYS.FIELD_EVENTS_OUTBOX, JSON.stringify([{ id: 'f1' }]));
      memLocal.setItem(STORAGE_KEYS.THEME_DARK, '1');
      memLocal.setItem(STORAGE_KEYS.DISTANCE_UNIT, 'mi');
      memSession.setItem(STORAGE_KEYS.PENDING_TEAM_JOIN, 'slug-1');

      const deletedDbs: string[] = [];
      vi.stubGlobal('localStorage', memLocal);
      vi.stubGlobal('sessionStorage', memSession);
      vi.stubGlobal('indexedDB', {
        deleteDatabase: (name: string) => {
          deletedDbs.push(name);
          return {} as IDBOpenDBRequest;
        },
      });

      clearAllUserBrowserStorage();

      expect(deletedDbs).toContain('MeetReadyChatOutboxDB');
      expect(deletedDbs).toContain('MeetReadyStopwatchOutboxDB');
      expect(deletedDbs).toContain('MeetReadyFieldOutboxDB');
      expect(memLocal.getItem(STORAGE_KEYS.STOPWATCH_OUTBOX)).toBeNull();
      expect(memLocal.getItem(STORAGE_KEYS.FIELD_EVENTS_OUTBOX)).toBeNull();
      expect(memLocal.getItem(STORAGE_KEYS.THEME_DARK)).toBe('1');
      expect(memLocal.getItem(STORAGE_KEYS.DISTANCE_UNIT)).toBe('mi');
    });
  });

  describe('4. Strava, Garmin & Gemini Reliability', () => {
    it('deduplicates concurrent Strava refresh calls per scope via inFlightStravaRefreshByScope', async () => {
      const sid = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
      const sessionCookie = issueSessionToken('usr_sprint2c_runner', sid, 'verified');
      const mockReq = {
        headers: {
          cookie: `thresh_session=${encodeURIComponent(sessionCookie)}`,
        },
      } as unknown as express.Request;

      await requestContext.run(mockReq, async () => {
        bindRequestScopeKey(mockReq, sid);
        const scopedStore = getScopedRuntimeStore(mockReq);
        scopedStore.stravaClientId = 'client_123';
        scopedStore.stravaClientSecret = 'secret_abc';
        scopedStore.stravaRefreshToken = 'refresh_v1';
        scopedStore.stravaAccessToken = 'expired_access_v1';
        scopedStore.stravaExpiresAt = Math.floor(Date.now() / 1000) - 60;
        scopedStore.stravaAthleteId = '99887766';

        let oauthCalls = 0;
        let releaseFetch!: () => void;
        const gate = new Promise<void>((resolve) => {
          releaseFetch = resolve;
        });

        vi.stubGlobal(
          'fetch',
          vi.fn(async () => {
            oauthCalls += 1;
            await gate;
            return new Response(
              JSON.stringify({
                access_token: 'fresh_access_v2',
                refresh_token: 'rotated_refresh_v2',
                expires_at: Math.floor(Date.now() / 1000) + 21600,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          })
        );

        const p1 = ensureValidStravaAccessToken(mockReq, false);
        const p2 = ensureValidStravaAccessToken(mockReq, false);
        const p3 = ensureValidStravaAccessToken(mockReq, false);

        expect(inFlightStravaRefreshByScope.size).toBe(1);
        releaseFetch();

        const [t1, t2, t3] = await Promise.all([p1, p2, p3]);
        expect(oauthCalls).toBe(1);
        expect(t1).toBe('fresh_access_v2');
        expect(t2).toBe('fresh_access_v2');
        expect(t3).toBe('fresh_access_v2');
        expect(scopedStore.stravaRefreshToken).toBe('rotated_refresh_v2');
        expect(inFlightStravaRefreshByScope.size).toBe(0);
      });
    });

    it('bounds stravaIdentityByToken to 500 entries with FIFO eviction', () => {
      expect(MAX_STRAVA_IDENTITY_CACHE_ENTRIES).toBe(500);
      for (let i = 0; i < 512; i += 1) {
        stravaIdentityByToken.set(`tok_${i}`, {
          athleteId: String(1000 + i),
          athleteName: `Athlete ${i}`,
        });
      }
      expect(stravaIdentityByToken.size).toBe(500);
      expect(stravaIdentityByToken.has('tok_0')).toBe(false);
      expect(stravaIdentityByToken.has('tok_11')).toBe(false);
      expect(stravaIdentityByToken.has('tok_12')).toBe(true);
      expect(stravaIdentityByToken.has('tok_511')).toBe(true);
    });

    it('omits raw accessToken and refreshToken from /api/strava/exchange-code and /api/strava/token JSON responses', async () => {
      const app = express();
      app.use(express.json());
      app.use((req, _res, next) => {
        requestContext.run(req, () => next());
      });
      app.use(stravaRouter);

      const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });
      const port = (server.address() as AddressInfo).port;
      const baseUrl = `http://127.0.0.1:${port}`;

      try {
        vi.stubGlobal(
          'fetch',
          vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
            if (url.startsWith(baseUrl)) {
              return origFetch(input, init);
            }
            if (url === 'https://www.strava.com/oauth/token') {
              return new Response(
                JSON.stringify({
                  access_token: 'secret_strava_access_token_xyz',
                  refresh_token: 'secret_strava_refresh_token_xyz',
                  expires_at: Math.floor(Date.now() / 1000) + 21600,
                  athlete: {
                    id: 77712345,
                    firstname: 'Jordan',
                    lastname: 'Keller',
                    measurement_preference: 'feet',
                  },
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
              );
            }
            if (url.startsWith('https://www.strava.com/api/v3/athlete/activities')) {
              return new Response(JSON.stringify([]), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              });
            }
            if (url === 'https://www.strava.com/api/v3/athlete') {
              return new Response(
                JSON.stringify({
                  id: 77712345,
                  firstname: 'Jordan',
                  lastname: 'Keller',
                  measurement_preference: 'feet',
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
              );
            }
            return new Response('{}', { status: 404 });
          })
        );

        const exRes = await origFetch(`${baseUrl}/api/strava/exchange-code`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-strava-client-id': 'test_client_id',
            'x-strava-client-secret': 'test_client_secret',
          },
          body: JSON.stringify({ code: 'auth_code_123', birthMonthYear: '1995-04' }),
        });
        expect(exRes.status).toBe(200);
        const exBody = (await exRes.json()) as Record<string, unknown> & {
          tokens?: Record<string, unknown>;
        };
        expect(exBody.connected).toBe(true);
        expect(exBody.athleteId).toBe('77712345');
        expect(exBody.accessToken).toBeUndefined();
        expect(exBody.refreshToken).toBeUndefined();
        expect(exBody.tokens?.accessToken).toBeUndefined();
        expect(exBody.tokens?.refreshToken).toBeUndefined();
        expect(JSON.stringify(exBody)).not.toContain('secret_strava_access_token_xyz');
        expect(JSON.stringify(exBody)).not.toContain('secret_strava_refresh_token_xyz');

        const tokRes = await origFetch(`${baseUrl}/api/strava/token`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-strava-client-id': 'test_client_id',
            'x-strava-client-secret': 'test_client_secret',
          },
          body: JSON.stringify({
            refreshToken: 'seed_refresh_token',
            birthMonthYear: '1995-04',
          }),
        });
        expect(tokRes.status).toBe(200);
        const tokBody = (await tokRes.json()) as Record<string, unknown> & {
          tokens?: Record<string, unknown>;
        };
        expect(tokBody.connected).toBe(true);
        expect(tokBody.accessToken).toBeUndefined();
        expect(tokBody.refreshToken).toBeUndefined();
        expect(tokBody.tokens?.accessToken).toBeUndefined();
        expect(tokBody.tokens?.refreshToken).toBeUndefined();
        expect(JSON.stringify(tokBody)).not.toContain('secret_strava_access_token_xyz');
        expect(JSON.stringify(tokBody)).not.toContain('secret_strava_refresh_token_xyz');
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });

    it('replaces fire-and-forget saveTenantVaultSync with awaited saveTenantVaultAsync in garminConnectService', async () => {
      const garminSrc = fs.readFileSync(
        path.join(ROOT, 'server', 'garminConnectService.ts'),
        'utf8'
      );
      expect(garminSrc).not.toContain('saveTenantVaultSync');
      expect(garminSrc).toContain('await saveTenantVaultAsync');

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meetready-garmin-2c-'));
      const scopeKey = `sprint2c_${Date.now()}`;
      try {
        const savePromise = saveGarminSession(tmpDir, scopeKey, {
          garminOAuthAccessToken: 'garmin_at_2c',
          garminOAuthRefreshToken: 'garmin_rt_2c',
          displayName: 'Coach Garmin',
        });
        expect(savePromise).toBeInstanceOf(Promise);
        await savePromise;

        const loaded = await loadGarminSessionAsync(tmpDir, scopeKey);
        expect(loaded?.garminOAuthAccessToken).toBe('garmin_at_2c');
        expect(loaded?.garminOAuthRefreshToken).toBe('garmin_rt_2c');
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('uses current GA Gemini models (no gemini-2.0-flash) with 10s AbortController timeout and clearTimeout in finally', async () => {
      expect(GEMINI_FALLBACK_CANDIDATE_MODELS).toEqual([
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
      ]);
      expect(GEMINI_FALLBACK_CANDIDATE_MODELS).not.toContain('gemini-2.0-flash');
      expect(GEMINI_REQUEST_TIMEOUT_MS).toBe(10_000);

      const coachSrc = fs.readFileSync(
        path.join(ROOT, 'server', 'routers', 'coachRouter.ts'),
        'utf8'
      );
      expect(coachSrc).not.toContain('gemini-2.0-flash');
      expect(coachSrc).toContain('new AbortController()');
      expect(coachSrc).toContain('clearTimeout(');

      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      const seenModels: string[] = [];
      const seenSignals: AbortSignal[] = [];

      const mockAi = {
        models: {
          generateContent: vi.fn(
            async (req: { model: string; config?: { abortSignal?: AbortSignal } }) => {
              seenModels.push(req.model);
              if (req.config?.abortSignal) {
                seenSignals.push(req.config.abortSignal);
              }
              if (req.model === 'gemini-2.5-flash') {
                // Hang until aborted by timeout
                return await new Promise<never>(() => {});
              }
              return { text: '{"ok":true}' };
            }
          ),
        },
      } as unknown as GoogleGenAI;

      const result = await generateGeminiContentWithFallback(mockAi, {
        contents: 'Test readiness prompt',
        timeoutMs: 40,
      });

      expect(result.text).toBe('{"ok":true}');
      expect(seenModels).toEqual(['gemini-2.5-flash', 'gemini-2.5-flash-lite']);
      expect(seenSignals).toHaveLength(2);
      expect(seenSignals[0].aborted).toBe(true);
      expect(seenSignals[1].aborted).toBe(false);
      expect(clearTimeoutSpy).toHaveBeenCalled();
    });
  });

  describe('5. Vercel Production Config & SRE Runbooks', () => {
    it('enforces iad1 region, 1024MB memory, intact includeFiles, X-Frame-Options DENY, and manifest no-cache in vercel.json', () => {
      const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as {
        regions?: string[];
        functions: Record<string, { memory?: number; maxDuration?: number; includeFiles?: string }>;
        headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      };

      expect(vercel.regions).toEqual(['iad1']);
      expect(vercel.functions['api/index.js']?.memory).toBe(1024);
      expect(vercel.functions['api/index.js']?.includeFiles).toBe(
        '{dist/index.html,docs/gtm/gtm-command-center.html,docs/gtm/assets/*.png}'
      );

      const rootHeaders = vercel.headers.find((h) => h.source === '/(.*)')?.headers ?? [];
      expect(rootHeaders.find((h) => h.key === 'X-Frame-Options')?.value).toBe('DENY');

      const manifestRule = vercel.headers.find((h) => h.source === '/manifest.webmanifest');
      expect(manifestRule?.headers.find((h) => h.key === 'Cache-Control')?.value).toBe(
        'no-cache, must-revalidate'
      );
    });

    it('documents SRE secrets, DMARC/Resend Pro, Neon pooler/PITR/RPO/RTO, Vercel rollback & SW purge, and 30-day FERPA CLI with zero em-dashes', () => {
      const runbook = fs.readFileSync(
        path.join(ROOT, 'docs', 'runbooks', 'production-setup.md'),
        'utf8'
      );

      expect(runbook).not.toContain('—');
      expect(runbook).not.toContain('&mdash;');
      expect(runbook).toContain('TOKEN_VAULT_KEY');
      expect(runbook).toContain('SESSION_SECRET');
      expect(runbook).toContain('FOUNDER_GTM_KEY');
      expect(runbook).toContain('SENTRY_DSN');
      expect(runbook).toContain('RESEND_WEBHOOK_SECRET');
      expect(runbook).toContain('p=quarantine');
      expect(runbook).toContain('p=reject');
      expect(runbook).toContain('-pooler');
      expect(runbook).toContain('PgBouncer');
      expect(runbook).toContain('PITR');
      expect(runbook).toContain('RPO');
      expect(runbook).toContain('RTO');
      expect(runbook).toContain('Rollback');
      expect(runbook).toContain('Service Worker');
      expect(runbook).toContain('node scripts/purgeTeamData.mjs --team-id=<id> --confirm');
    });
  });
});
