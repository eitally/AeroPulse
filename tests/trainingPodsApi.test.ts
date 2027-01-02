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

    // Celebrations & Crew Chat lifecycle
    const minorCelRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/celebrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: minorCookie },
      body: JSON.stringify({ kind: 'PR_MARK', badgeName: '5K PR' }),
    });
    expect(minorCelRes.status).toBe(403);

    const outsiderUserId = `usr_pod_outsider_${runTag}`;
    const outsiderCookie = makeCookieForUser(outsiderUserId);
    await fetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: outsiderCookie },
      body: JSON.stringify({ athleteProfile: { name: 'Outsider', birthMonthYear: '1992-01' } }),
    });
    const outsiderCelRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/celebrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: outsiderCookie },
      body: JSON.stringify({ kind: 'PR_MARK', badgeName: '5K PR' }),
    });
    expect(outsiderCelRes.status).toBe(404);

    // Create celebration (201), then idempotent re-post (200)
    const celRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/celebrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({
        kind: 'PR_MARK',
        badgeId: 'pr_5k_breakthrough',
        badgeName: '5K Breakthrough',
        emblemKind: 'TROPHY_PR',
        accentHex: '#F2D078',
        tier: 3,
        tierLabel: 'Gold III',
        metricHighlight: '17:58',
        note: 'Closed last 400 in 69s',
      }),
    });
    expect(celRes.status).toBe(201);
    const { celebration } = await celRes.json();
    expect(celebration.badgeName).toBe('5K Breakthrough');

    const celDupRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/celebrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({
        kind: 'PR_MARK',
        badgeId: 'pr_5k_breakthrough',
        badgeName: '5K Breakthrough',
        tier: 3,
        note: 'Updated note',
      }),
    });
    expect(celDupRes.status).toBe(200);
    const celDupJson = await celDupRes.json();
    expect(celDupJson.pod.celebrations.length).toBe(1);
    expect(celDupJson.celebration.note).toBe('Updated note');

    // Cheer toggle: KUDOS -> FIRE -> remove FIRE
    const cheer1 = await fetch(
      `${baseUrl}/api/pods/${pod.podId}/celebrations/${celebration.id}/cheer`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: friendCookie },
        body: JSON.stringify({ kind: 'KUDOS' }),
      }
    );
    expect(cheer1.status).toBe(200);
    expect((await cheer1.json()).celebration.cheers[0].kind).toBe('KUDOS');

    const cheer2 = await fetch(
      `${baseUrl}/api/pods/${pod.podId}/celebrations/${celebration.id}/cheer`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: friendCookie },
        body: JSON.stringify({ kind: 'FIRE' }),
      }
    );
    expect(cheer2.status).toBe(200);
    expect((await cheer2.json()).celebration.cheers[0].kind).toBe('FIRE');

    const cheer3 = await fetch(
      `${baseUrl}/api/pods/${pod.podId}/celebrations/${celebration.id}/cheer`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: friendCookie },
        body: JSON.stringify({ kind: 'FIRE' }),
      }
    );
    expect(cheer3.status).toBe(200);
    expect((await cheer3.json()).celebration.cheers.length).toBe(0);

    // Celebration comment: POST, non-author/non-creator 403 DELETE, author 200 DELETE
    const cmtRes = await fetch(
      `${baseUrl}/api/pods/${pod.podId}/celebrations/${celebration.id}/comments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: friendCookie },
        body: JSON.stringify({ text: 'Huge PR!' }),
      }
    );
    expect(cmtRes.status).toBe(201);
    const { comment } = await cmtRes.json();

    const thirdUserId = `usr_pod_adult_3_${runTag}`;
    const thirdCookie = makeCookieForUser(thirdUserId);
    await fetch(`${baseUrl}/api/athlete-state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: thirdCookie },
      body: JSON.stringify({ athleteProfile: { name: 'Devon', birthMonthYear: '1991-06' } }),
    });
    await fetch(`${baseUrl}/api/pods/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: thirdCookie },
      body: JSON.stringify({ inviteCode: pod.inviteCode }),
    });

    const badDelCmt = await fetch(
      `${baseUrl}/api/pods/${pod.podId}/celebrations/${celebration.id}/comments/${comment.id}`,
      { method: 'DELETE', headers: { Cookie: thirdCookie } }
    );
    expect(badDelCmt.status).toBe(403);

    const okDelCmt = await fetch(
      `${baseUrl}/api/pods/${pod.podId}/celebrations/${celebration.id}/comments/${comment.id}`,
      { method: 'DELETE', headers: { Cookie: friendCookie } }
    );
    expect(okDelCmt.status).toBe(200);

    // Pod Crew Chat: POST, reply + celebrationRefId, react toggle, non-author 403 DELETE, author 200 DELETE
    const msg1Res = await fetch(`${baseUrl}/api/pods/${pod.podId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adultCookie },
      body: JSON.stringify({ text: 'Track Tuesday at 6:15 AM?' }),
    });
    expect(msg1Res.status).toBe(201);
    const { message: msg1 } = await msg1Res.json();

    const msg2Res = await fetch(`${baseUrl}/api/pods/${pod.podId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: friendCookie },
      body: JSON.stringify({
        text: 'Count me in! Congrats on the 5K too!',
        replyToId: msg1.id,
        celebrationRefId: celebration.id,
      }),
    });
    expect(msg2Res.status).toBe(201);
    const { message: msg2 } = await msg2Res.json();
    expect(msg2.replyToAuthor).toBe('Elliot');
    expect(msg2.celebrationRefId).toBe(celebration.id);

    const rxOn = await fetch(`${baseUrl}/api/pods/${pod.podId}/chat/${msg2.id}/react`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: thirdCookie },
      body: JSON.stringify({ kind: 'TROPHY' }),
    });
    expect(rxOn.status).toBe(200);
    expect((await rxOn.json()).message.reactions.TROPHY).toContain(thirdUserId);

    const rxOff = await fetch(`${baseUrl}/api/pods/${pod.podId}/chat/${msg2.id}/react`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: thirdCookie },
      body: JSON.stringify({ kind: 'TROPHY' }),
    });
    expect(rxOff.status).toBe(200);
    expect((await rxOff.json()).message.reactions.TROPHY).toBeUndefined();

    const getChat = await fetch(`${baseUrl}/api/pods/${pod.podId}/chat`, {
      headers: { Cookie: friendCookie },
    });
    expect(getChat.status).toBe(200);
    const chatJson = await getChat.json();
    expect(chatJson.messages.length).toBe(2);
    expect(chatJson.celebrations.length).toBe(1);

    const badDelMsg = await fetch(`${baseUrl}/api/pods/${pod.podId}/chat/${msg2.id}`, {
      method: 'DELETE',
      headers: { Cookie: thirdCookie },
    });
    expect(badDelMsg.status).toBe(403);

    const okDelMsg = await fetch(`${baseUrl}/api/pods/${pod.podId}/chat/${msg2.id}`, {
      method: 'DELETE',
      headers: { Cookie: friendCookie },
    });
    expect(okDelMsg.status).toBe(200);

    const leaveRes = await fetch(`${baseUrl}/api/pods/${pod.podId}/leave`, {
      method: 'DELETE',
      headers: { Cookie: friendCookie },
    });
    expect(leaveRes.status).toBe(200);
  });
});
