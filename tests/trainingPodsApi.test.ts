import http from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { athleteStateRouter } from '../server/routers/athleteStateRouter.ts';
import {
  trainingPodsRouter,
  validateHttpsUrlStrict,
} from '../server/routers/trainingPodsRouter.ts';
import { issueSessionToken } from '../server/securityUtils.ts';

function makeServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(athleteStateRouter);
  app.use(trainingPodsRouter);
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

describe('Training Pods Clean-Room API', () => {
  let server: http.Server;
  let baseUrl: string;
  const runTag = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const adultUserId = `usr_pod_adult_1_${runTag}`;
  const friendUserId = `usr_pod_adult_2_${runTag}`;
  const minorUserId = `usr_pod_minor_1_${runTag}`;
  const adultCookie = makeCookieForUser(adultUserId);
  const friendCookie = makeCookieForUser(friendUserId);
  const minorCookie = makeCookieForUser(minorUserId);

  beforeAll(async () => {
    const started = await makeServer();
    server = started.server;
    baseUrl = started.baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('validates external race URLs strictly as https://', () => {
    expect(validateHttpsUrlStrict('https://runsignup.com/Race/1').ok).toBe(true);
    expect(validateHttpsUrlStrict('javascript:alert(1)').ok).toBe(false);
    expect(validateHttpsUrlStrict('http://insecure.example.com').ok).toBe(false);
  });

  it('enforces 401 unauth, 403 U18 minor, and adult create/join/race/stamp/clean-room lifecycle', async () => {
    const unauth = await fetch(`${baseUrl}/api/pods`);
    expect(unauth.status).toBe(401);

    await fetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: minorCookie },
      body: JSON.stringify({ athleteProfile: { name: 'Teen', birthMonthYear: '2011-05' } }),
    });
    const minorRes = await fetch(`${baseUrl}/api/pods`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: minorCookie },
      body: JSON.stringify({ name: 'Teen Pod' }),
    });
    expect(minorRes.status).toBe(403);

    await fetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({ athleteProfile: { name: 'Elliot', birthMonthYear: '1988-05' } }),
    });
    await fetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: friendCookie },
      body: JSON.stringify({ athleteProfile: { name: 'Maya', birthMonthYear: '1990-02' } }),
    });

    const createRes = await fetch(`${baseUrl}/api/pods`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({ name: 'Seattle Fall Crew' }),
    });
    expect(createRes.status).toBe(201);
    const { pod } = await createRes.json();
    expect(pod.inviteCode).toHaveLength(8);

    const joinRes = await fetch(`${baseUrl}/api/pods/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: friendCookie },
      body: JSON.stringify({ inviteCode: pod.inviteCode }),
    });
    expect(joinRes.status).toBe(200);
    expect((await joinRes.json()).pod.members.length).toBe(2);

    const badUrlRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/races`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({
        title: 'Bad Race',
        dateIso: '2026-10-10',
        registrationUrl: 'javascript:alert(1)',
      }),
    });
    expect(badUrlRes.status).toBe(400);

    const goodRaceRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/races`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({
        title: 'Eugene Marathon',
        dateIso: '2027-04-25',
        distanceLabel: '26.2 mi',
        registrationUrl: 'https://www.eugenemarathon.com/',
      }),
    });
    expect(goodRaceRes.status).toBe(200);

    const syncRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/sync-snapshot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({
        weeklyMiles: 44.5,
        publicHandle: 'elliot-tally',
        activities: [{ id: 'strava-999', stravaId: '999', sourceBadges: ['Strava'] }],
      }),
    });
    expect(syncRes.status).toBe(200);
    const syncJson = await syncRes.json();
    expect(syncJson.stravaRecordsExcluded).toBe(1);

    const propRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/props`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: friendCookie },
      body: JSON.stringify({ toMemberId: adultUserId, label: 'Negative split' }),
    });
    expect(propRes.status).toBe(200);

    const leaveRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/leave`, {
      method: 'DELETE',
      headers: { Cookie: friendCookie },
    });
    expect(leaveRes.status).toBe(200);
  });
});
