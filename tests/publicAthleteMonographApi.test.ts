import http from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { athleteStateRouter } from '../server/routers/athleteStateRouter.ts';
import { sanitizeTelemetryForCleanRoom } from '../server/cleanRoomFirewall.ts';
import {
  buildCleanRoomPublicMonographSnapshot,
  sanitizePublicMonographHandle,
} from '../server/routers/publicMonographHelper.ts';
import { issueSessionToken } from '../server/securityUtils.ts';
import { buildMonographPosterSvg } from '../src/utils/monographPosterSvgEngine';
import { computeRetrospectiveHighlights } from '../src/physiology/retrospectiveHighlightsEngine';
import type { UnifiedActivity } from '../src/types';

function makeServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use(athleteStateRouter);
  const server = http.createServer(app);
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function makeCookieForUser(userId: string): string {
  const token = issueSessionToken(userId, undefined, 'verified');
  return `thresh_session=${encodeURIComponent(token)}`;
}

const sampleFirstPartyRun: UnifiedActivity = {
  id: 'garmin-1001',
  sourceBadges: ['Garmin'],
  name: 'Green Lake Steady',
  sportCategory: 'Running',
  subType: 'Road',
  environment: 'OUTDOOR',
  startDateLocal: '2026-03-10T07:00:00',
  distanceMeters: 10000,
  movingTimeSecs: 2800,
  elevationGainMeters: 60,
  avgHr: 146,
  maxHr: 165,
  trainingLoad: 64,
  intensityFactor: 0.78,
  aerobicDecouplingPct: 2.0,
  efficiencyFactor: 1.44,
  firstHalfEf: 1.43,
  secondHalfEf: 1.45,
  variabilityIndex: 1.02,
  zoneSecs: { hr: [] },
  stravaPrCount: 0,
  segmentEfforts: [],
  startLatLng: [47.68, -122.33],
  routeLatLngs: [
    [47.68, -122.33],
    [47.682, -122.33],
  ],
};

const sampleStravaRun: UnifiedActivity = {
  ...sampleFirstPartyRun,
  id: 'strava-9999',
  sourceBadges: ['Strava'],
  stravaId: '999999999',
  name: 'Secret Strava Run',
  stravaPrCount: 5,
  segmentEfforts: [
    {
      id: 'e1',
      segmentId: 's1',
      activityId: 'strava-9999',
      activityName: 'Secret Strava Run',
      name: 'Secret Segment',
      sportCategory: 'Running',
      distanceMeters: 1000,
      averageGradePct: 1.2,
      elapsedTimeSecs: 240,
      movingTimeSecs: 240,
      prRank: 1,
      komRank: 2,
      startDateLocal: '2026-03-12T07:00:00',
    },
  ],
};

describe('Public Athlete Monograph Clean-Room API & Poster SVG Editions', () => {
  let server: http.Server;
  let baseUrl: string;
  const adultCookie = makeCookieForUser('usr_monograph_adult_1');
  const minorCookie = makeCookieForUser('usr_monograph_minor_1');

  beforeAll(async () => {
    const started = await makeServer();
    server = started.server;
    baseUrl = started.baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('sanitizes public handles strictly', () => {
    expect(sanitizePublicMonographHandle('Elliot Tally!!')).toBe('elliot-tally');
    expect(sanitizePublicMonographHandle('---a---')).toBe('a');
  });

  it('strips 100% of Strava records, segments, and GPS coordinates from Clean-Room snapshots', () => {
    const snap = buildCleanRoomPublicMonographSnapshot({
      rawActivities: [sampleFirstPartyRun, sampleStravaRun],
      plannedEvents: [],
      config: {
        handle: 'clean-runner',
        displayName: 'Clean Runner',
        enabledModules: ['pr_chronometer', 'territory', 'local_segments' as 'pr_chronometer'],
        defaultUnit: 'mi',
        publishedAt: '2026-04-01T00:00:00Z',
        updatedAt: '2026-04-01T00:00:00Z',
      },
      nowIso: '2026-04-15T00:00:00Z',
    });

    expect(snap.cleanRoomVerified).toBe(true);
    expect(snap.firstPartyActivityCount).toBe(1);
    expect(snap.stravaRecordsExcluded).toBe(1);
    expect(snap.highlights.localStravaSegments).toBeNull();
    expect(snap.config.enabledModules).not.toContain('local_segments');
    const serialized = JSON.stringify(snap);
    expect(serialized).not.toContain('Secret Strava Run');
    expect(serialized).not.toContain('Secret Segment');
    expect(serialized).not.toContain('routeLatLngs');
    expect(serialized).not.toContain('startLatLng');
    expect(serialized).not.toContain('47.68');
  });

  it('hard-blocks U18 minors with 403 on PUT /api/athlete/public-monograph', async () => {
    const saveDob = await fetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: minorCookie },
      body: JSON.stringify({ athleteProfile: { name: 'Teen Runner', birthMonthYear: '2011-05' } }),
    });
    expect(saveDob.status).toBe(200);

    const publishRes = await fetch(`${baseUrl}/api/athlete/public-monograph`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: minorCookie },
      body: JSON.stringify({
        handle: 'teen-runner-test',
        displayName: 'Teen Runner',
        enabledModules: ['pr_chronometer'],
        activities: [sampleFirstPartyRun],
      }),
    });
    expect(publishRes.status).toBe(403);
  });

  it('fails closed (403) when adult DOB is missing, allows verified 18+ publish, strips disabled modules, and rejects reserved handles', async () => {
    const noDobCookie = makeCookieForUser('usr_monograph_nodob_1');
    const noDobRes = await fetch(`${baseUrl}/api/athlete/public-monograph`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: noDobCookie },
      body: JSON.stringify({
        handle: 'nodob-runner-test',
        displayName: 'No DOB',
        enabledModules: ['pr_chronometer'],
        activities: [sampleFirstPartyRun],
      }),
    });
    expect(noDobRes.status).toBe(403);

    const saveAdultDob = await fetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({ athleteProfile: { name: 'Adult Runner', birthMonthYear: '1990-05' } }),
    });
    expect(saveAdultDob.status).toBe(200);

    const reservedRes = await fetch(`${baseUrl}/api/athlete/public-monograph`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({
        handle: 'admin',
        displayName: 'Admin Try',
        enabledModules: ['pr_chronometer'],
        activities: [sampleFirstPartyRun],
      }),
    });
    expect(reservedRes.status).toBe(400);

    // Unauthenticated request rejected with 401
    const unauthRes = await fetch(`${baseUrl}/api/athlete/public-monograph`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle: 'anon-squat', displayName: 'Anon' }),
    });
    expect(unauthRes.status).toBe(401);

    // Clean-Room firewall does not falsely classify "crossfit" / "fitness" as .fit hardware files
    const fw = sanitizeTelemetryForCleanRoom(
      { activities: [{ id: 'x1', source: 'crossfit_import', sourceBadges: ['Fitness App'] }] },
      { requireFirstPartyProvenance: true }
    );
    expect((fw.activities as unknown[]).length).toBe(0);

    const pub = await fetch(`${baseUrl}/api/athlete/public-monograph`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({
        handle: 'test-adult-runner',
        displayName: 'Adult Runner',
        locationLabel: 'Seattle, WA',
        enabledModules: ['pr_chronometer', 'local_segments'],
        defaultUnit: 'mi',
        activities: [sampleFirstPartyRun, sampleStravaRun],
        geoAggregate: { statesVisited: ['WA'], countriesVisited: ['US'], uniqueStreetMiles: 12.3 },
      }),
    });
    expect(pub.status).toBe(200);
    const pubJson = await pub.json();
    expect(pubJson.stravaRecordsExcluded).toBe(1);
    expect(pubJson.firstPartyActivityCount).toBe(1);

    const publicGet = await fetch(`${baseUrl}/api/public/athlete/test-adult-runner`);
    expect(publicGet.status).toBe(200);
    const publicJson = await publicGet.json();
    expect(publicJson.snapshot.highlights.localStravaSegments).toBeNull();
    // Disabled modules must NOT leak into public JSON
    expect(publicJson.snapshot.highlights.territory.statesVisited).toEqual([]);
    expect(publicJson.snapshot.highlights.hometownStreets.uniqueStreetMiles).toBe(0);
    expect(JSON.stringify(publicJson.snapshot)).not.toContain('Secret Strava Run');

    const del = await fetch(`${baseUrl}/api/athlete/public-monograph`, {
      method: 'DELETE',
      headers: { Cookie: adultCookie },
    });
    expect(del.status).toBe(200);

    const afterRevoke = await fetch(`${baseUrl}/api/public/athlete/test-adult-runner`);
    expect(afterRevoke.status).toBe(404);
  });

  it('renders valid 4:5 SVG poster markup for all 3 Monograph Editions (BROADSHEET, CHRONOGRAPH, CLAY_PLATE)', () => {
    const hl = computeRetrospectiveHighlights([sampleFirstPartyRun, sampleStravaRun], {
      includeStravaSegments: true,
      targetYear: 2026,
    });
    const baseData = {
      athleteName: 'Elliot Tally',
      editionLabel: '2026 EDITION',
      locationLabel: 'Seattle, WA',
      totalDistanceMeters: 1609344,
      runCount: 150,
      elevGainMeters: 12000,
      activeWeeklyStreak: 18,
      avgGapLabel: '7:42/mi',
      careerTotalMeters: 16093440,
      distanceUnit: 'mi' as const,
      prRows: [],
      highlights: hl,
      enabledModules: [
        'pr_chronometer' as const,
        'track_laps' as const,
        'territory' as const,
        'hometown_streets' as const,
        'cross_sport' as const,
        'local_segments' as const,
      ],
      monthlyMeters12: Array(12).fill(100000),
      weeklyTiers52: Array(52).fill(2),
      yearlyRidge: [10, 40, 80, 50, 95],
    };

    for (const edition of ['BROADSHEET', 'CHRONOGRAPH', 'CLAY_PLATE'] as const) {
      const svg = buildMonographPosterSvg(edition, baseData);
      expect(svg).toContain('viewBox="0 0 1200 1500"');
      expect(svg).toContain('MeetReady');
      expect(svg).toContain('</svg>');
    }
  });

  it('sanitizes featuredBadges (caps at 4, clamps tier 1..5, normalizes hex, drops unknown fields)', () => {
    const rawBadges = [
      { id: 'pr_5k', title: '5K Breakthrough', tier: 9, tierLabel: 'Obsidian', emblem: 'TROPHY_PR', accentHex: '#D8FF2A', evidenceSummary: '17:58 · Valley Classic', extra: 'nope' },
      { id: 'streak_12', title: '12-Week Rhythm', tier: 0, tierLabel: 'Base', emblem: 'INVALID_KIND', accentHex: 'not-hex', evidenceSummary: '12 consecutive weeks' },
      { id: 'track_100', title: 'Oval Century', tier: 2, tierLabel: 'Silver', emblem: 'OVAL_RING', accentHex: '#1E4D36', evidenceSummary: '100 laps' },
      { id: 'early_bird', title: 'Dawn Patrol', tier: 3, tierLabel: 'Gold', emblem: 'SUN_RISE', accentHex: '#B83A24', evidenceSummary: '25 runs before 6am' },
      { id: 'fifth_ignored', title: 'Should Be Dropped', tier: 5, tierLabel: 'Obsidian', emblem: 'STAR_MARK', accentHex: '#121413', evidenceSummary: 'overflow' },
    ];
    const snap = buildCleanRoomPublicMonographSnapshot({
      rawActivities: [sampleFirstPartyRun],
      plannedEvents: [],
      config: {
        handle: 'badge-runner',
        displayName: 'Badge Runner',
        enabledModules: ['pr_chronometer'],
        defaultUnit: 'mi',
        publishedAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      featuredBadges: rawBadges,
    });
    expect(snap.featuredBadges).toHaveLength(4);
    expect(snap.featuredBadges?.[0]).toEqual({
      id: 'pr_5k',
      title: '5K Breakthrough',
      tier: 5,
      tierLabel: 'Obsidian',
      emblem: 'TROPHY_PR',
      accentHex: '#D8FF2A',
      evidenceSummary: '17:58 · Valley Classic',
    });
    expect(snap.featuredBadges?.[1].tier).toBe(1);
    expect(snap.featuredBadges?.[1].emblem).toBe('STAR_MARK');
    expect(snap.featuredBadges?.[1].accentHex).toBe('#B83A24');
    expect(snap.featuredBadges?.some((b) => b.id === 'fifth_ignored')).toBe(false);
  });
});
