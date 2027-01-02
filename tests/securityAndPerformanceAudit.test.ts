import express from 'express';
import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateHttpsUrlStrict, trainingPodsRouter } from '../server/routers/trainingPodsRouter.ts';
import {
  clearWeatherCacheForTesting,
  coarsenCoordinate,
  computeOptimalRunWindowFromHourly,
  weatherRouter,
} from '../server/routers/weatherRouter.ts';
import { resetRateLimitsForTesting } from '../server/rateLimiter.ts';
import { issueSessionToken } from '../server/securityUtils.ts';
import { buildTodayBentoSnapshot } from '../src/physiology/todayBentoEngine.ts';
import { buildTodayStickyLoopsSnapshot } from '../src/physiology/todayStickyLoopsEngine.ts';
import { computeAthleteRacePredictions } from '../src/physiology/athleteRacePredictorEngine.ts';

function startTestServer(router: express.Router): Promise<{ server: http.Server; baseUrl: string }> {
  const app = express();
  app.use(express.json());
  app.use(router);
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('Security & Performance Audit Suite', () => {
  beforeEach(() => {
    resetRateLimitsForTesting();
    clearWeatherCacheForTesting();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('SEC-02: validateHttpsUrlStrict blocks SSRF, private IPs, localhost, HTTP, and embedded credentials', () => {
    const blocked = [
      'http://runsignup.com/Race',
      'https://localhost/admin',
      'https://127.0.0.1/internal',
      'https://169.254.169.254/latest/meta-data/',
      'https://10.0.0.5/secret',
      'https://192.168.1.10/router',
      'https://172.16.0.9/internal',
      'https://user:pass@example.com/race',
      'https://service.internal/hook',
      'https://[::1]/loopback',
    ];
    for (const bad of blocked) {
      expect(validateHttpsUrlStrict(bad).ok, `Expected blocked: ${bad}`).toBe(false);
    }

    expect(validateHttpsUrlStrict('https://runsignup.com/Race/123').ok).toBe(true);
    expect(validateHttpsUrlStrict('').ok).toBe(true);
  });

  it('Privacy & Weather: coarsens coordinates to ~1.1 km and picks driest/calmest 2-hour window', () => {
    expect(coarsenCoordinate(37.304872)).toBe(37.3);
    expect(coarsenCoordinate(-121.908911)).toBe(-121.91);
    expect(coarsenCoordinate('not-a-number')).toBeNull();

    const times = Array.from({ length: 24 }, (_, h) => `2027-01-02T${String(h).padStart(2, '0')}:00`);
    const temps = times.map((_, h) => (h >= 7 && h <= 9 ? 54 : 76));
    const precips = times.map((_, h) => (h >= 15 ? 80 : 5));
    const winds = times.map((_, h) => (h >= 7 && h <= 9 ? 4 : 18));

    const miRes = computeOptimalRunWindowFromHourly(
      { time: times, temperature_2m: temps, precipitation_probability: precips, wind_speed_10m: winds },
      'mi',
      6
    );
    expect(miRes?.bestStartHour).toBe(7);
    expect(miRes?.headline).toContain('7–9am');
    expect(miRes?.headline).toContain('°F');
    expect(miRes?.headline).toContain('dry');
    expect(miRes?.detail).toContain('rain expected around 3pm');

    const kmRes = computeOptimalRunWindowFromHourly(
      {
        time: times,
        temperature_2m: times.map((_, h) => (h >= 8 && h <= 10 ? 13 : 25)),
        precipitation_probability: precips,
        wind_speed_10m: times.map((_, h) => (h >= 8 && h <= 10 ? 6 : 30)),
      },
      'km',
      6
    );
    expect(kmRes?.headline).toContain('°C');
    expect(kmRes?.windDisplay).toContain('km/h');
  });

  it('GET /api/weather/smart-window validates bounds and caches coarsened responses', async () => {
    const realFetch = globalThis.fetch.bind(globalThis);
    let upstreamCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://api.open-meteo.com/')) {
        upstreamCalls += 1;
        return new Response(
          JSON.stringify({
            hourly: {
              time: Array.from({ length: 24 }, (_, h) => `2027-01-02T${String(h).padStart(2, '0')}:00`),
              temperature_2m: Array.from({ length: 24 }, () => 55),
              precipitation_probability: Array.from({ length: 24 }, () => 0),
              wind_speed_10m: Array.from({ length: 24 }, () => 5),
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return realFetch(input as RequestInfo, init);
    });
    const { server, baseUrl } = await startTestServer(weatherRouter);
    try {
      const bad = await realFetch(`${baseUrl}/api/weather/smart-window?lat=999&lon=0&unit=mi`);
      expect(bad.status).toBe(400);

      const first = await realFetch(`${baseUrl}/api/weather/smart-window?lat=37.3049&lon=-121.9081&unit=mi`);
      expect(first.status).toBe(200);
      expect(first.headers.get('x-cache')).toBe('MISS');
      const d1 = (await first.json()) as { live?: boolean; window?: { headline: string } };
      expect(d1.live).toBe(true);
      expect(d1.window?.headline).toContain('55°F');

      // Nearby coordinate within the same ~1.1 km rounded cell hits cache without re-fetching upstream
      const second = await realFetch(`${baseUrl}/api/weather/smart-window?lat=37.3041&lon=-121.9089&unit=mi`);
      expect(second.status).toBe(200);
      expect(second.headers.get('x-cache')).toBe('HIT');
      expect(upstreamCalls).toBe(1);
    } finally {
      server.close();
    }
  });

  it('Auth, Rate-Limiting & Anonymized Persistence on /api/today/on-the-line, /api/pods/join, and /api/pods/:podId/pulse-reaction', async () => {
    const { server, baseUrl } = await startTestServer(trainingPodsRouter);
    const cookieVal = issueSessionToken('usr_audit_adult_1', undefined, 'verified');
    const authHeader = { Cookie: `thresh_session=${cookieVal}`, 'Content-Type': 'application/json' };
    try {
      // Unauthenticated -> 401
      const unauth = await fetch(`${baseUrl}/api/today/on-the-line`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: '2027-01-01', committed: true }),
      });
      expect(unauth.status).toBe(401);

      // Authenticated toggle commits & uncommits idempotently
      const c1 = await fetch(`${baseUrl}/api/today/on-the-line`, {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ date: '2027-01-01', committed: true }),
      });
      expect(c1.status).toBe(200);
      const j1 = (await c1.json()) as { committed: boolean; completedCount: number };
      expect(j1.committed).toBe(true);
      expect(j1.completedCount).toBe(1);

      const c2 = await fetch(`${baseUrl}/api/today/on-the-line`, {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ date: '2027-01-01', committed: false }),
      });
      const j2 = (await c2.json()) as { committed: boolean; completedCount: number };
      expect(j2.committed).toBe(false);
      expect(j2.completedCount).toBe(0);

      // SEC-03: /api/pods/join rate-limits brute force attempts at 10 per 10 min
      let saw429 = false;
      for (let i = 0; i < 12; i++) {
        const jr = await fetch(`${baseUrl}/api/pods/join`, {
          method: 'POST',
          headers: authHeader,
          body: JSON.stringify({ inviteCode: 'BADCODE1' }),
        });
        if (jr.status === 429) {
          saw429 = true;
          break;
        }
      }
      expect(saw429).toBe(true);

      // Unauthenticated reaction -> 401
      const rxUnauth = await fetch(`${baseUrl}/api/pods/pod_missing/pulse-reaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetMemberId: 'm1', reaction: 'Smooth splits' }),
      });
      expect(rxUnauth.status).toBe(401);
    } finally {
      server.close();
    }
  });

  it('PERF-01: buildTodayStickyLoopsSnapshot reuses precomputedRaceReport, precomputedRaceDayForecast, and liveWeatherOverride', () => {
    const bento = buildTodayBentoSnapshot({
      activities: [],
      wellnessDays: [],
      distanceUnit: 'mi',
      todayIso: '2027-01-01',
    });
    const preReport = computeAthleteRacePredictions({ activities: [], wellnessDays: [] });
    const snap = buildTodayStickyLoopsSnapshot({
      activities: [],
      wellnessDays: [],
      bentoSnapshot: bento,
      distanceUnit: 'mi',
      todayIso: '2027-01-01',
      nextRaceCountdown: { title: 'Test 5K', dateIso: '2027-01-08', days: 7 },
      precomputedRaceReport: preReport,
      precomputedRaceDayForecast: {
        title: 'Test 5K',
        dateIso: '2027-01-08',
        days: 7,
        projectedCtl: 42.1,
        projectedAtl: 35.0,
        projectedTsb: 7.1,
        formZone: { id: 'FRESH', label: 'Fresh (+5..+20)', shortLabel: 'Fresh', rangeText: '+5..+20' },
      },
      liveWeatherOverride: { headline: 'Best window: 8–10am · 52°F, dry', detail: '4 mph wind' },
    });
    expect(snap.raceMissionControl?.projectedTsb).toBe(7.1);
    expect(snap.raceMissionControl?.projectedFormLabel).toBe('Fresh');
    expect(snap.smartWindow.headline).toContain('8–10am · 52°F');
  });
});
