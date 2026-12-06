import http from 'http';
import { afterEach, describe, expect, it } from 'vitest';
import app from '../server/vercelApp.ts';
import { deriveStravaSessionSid } from '../server/securityUtils.ts';
import { deleteTenantVault, loadTenantVaultAsync, saveTenantVaultAsync } from '../server/tokenVault.ts';
import { pruneStravaWebhookActivityForOwner } from '../server/stravaSyncService.ts';
import { loadGarminWebhookActivitiesAsync } from '../server/garminConnectService.ts';

describe('Real-Time Webhook Single-Activity Ingestion & Garmin Push Persistence', () => {
  let server: http.Server | null = null;
  const originalFetch = globalThis.fetch;
  const origEnv = {
    GARMIN_WEBHOOK_SECRET: process.env.GARMIN_WEBHOOK_SECRET,
    STRAVA_WEBHOOK_SUBSCRIPTION_ID: process.env.STRAVA_WEBHOOK_SUBSCRIPTION_ID,
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
  };

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  it('ingests a single Strava activity into the owner tenant vault on webhook create and prunes on delete', async () => {
    const ownerId = '8844221199';
    const objectId = '776655443322';
    const vaultKey = `session_${deriveStravaSessionSid(ownerId).slice(0, 24)}`;

    await saveTenantVaultAsync(vaultKey, {
      stravaAthleteId: ownerId,
      stravaAccessToken: 'tok_webhook_test',
      stravaRefreshToken: 'ref_webhook_test',
      stravaExpiresAt: Math.floor(Date.now() / 1000) + 3600,
    });

    const stravaApiUrls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('http://127.0.0.1:')) {
        return originalFetch(input, init);
      }
      stravaApiUrls.push(url);
      if (url.includes(`/api/v3/activities/${objectId}`)) {
        return new Response(
          JSON.stringify({
            id: Number(objectId),
            id_str: objectId,
            name: 'Webhook Evening Track 5K',
            sport_type: 'Run',
            type: 'Run',
            start_date: '2026-12-06T23:10:00Z',
            start_date_local: '2026-12-06T15:10:00',
            moving_time: 1120,
            elapsed_time: 1135,
            distance: 5000,
            total_elevation_gain: 18,
            average_heartrate: 172,
            max_heartrate: 189,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    server = app.listen(0);
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Bind failed');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    delete process.env.STRAVA_WEBHOOK_SUBSCRIPTION_ID;
    const createResp = await originalFetch(`${baseUrl}/api/webhooks/strava`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        aspect_type: 'create',
        object_type: 'activity',
        object_id_str: objectId,
        owner_id_str: ownerId,
      }),
    });
    expect(createResp.status).toBe(200);
    const createJson = (await createResp.json()) as {
      ok: boolean;
      handled: string;
      ingested: boolean;
      activityName: string;
    };
    expect(createJson.ok).toBe(true);
    expect(createJson.handled).toBe('activity-ingest');
    expect(createJson.ingested).toBe(true);
    expect(createJson.activityName).toBe('Webhook Evening Track 5K');
    expect(stravaApiUrls.length).toBe(1);
    expect(stravaApiUrls[0]).toContain(`activities/${objectId}?include_all_efforts=true`);

    const savedVault = await loadTenantVaultAsync<{
      stravaWebhookActivities?: Array<{ stravaId: string; name: string }>;
    } | null>(vaultKey, null);
    expect(savedVault?.stravaWebhookActivities?.[0]?.stravaId).toBe(objectId);
    expect(savedVault?.stravaWebhookActivities?.[0]?.name).toBe('Webhook Evening Track 5K');

    const delResp = await originalFetch(`${baseUrl}/api/webhooks/strava`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        aspect_type: 'delete',
        object_type: 'activity',
        object_id_str: objectId,
        owner_id_str: ownerId,
      }),
    });
    expect(delResp.status).toBe(200);
    const delJson = (await delResp.json()) as { handled: string; removedFromArchive: boolean };
    expect(delJson.handled).toBe('activity-delete');
    expect(delJson.removedFromArchive).toBe(true);

    const prunedRemaining = await pruneStravaWebhookActivityForOwner(ownerId, objectId);
    expect(prunedRemaining).toBe(false);
    await deleteTenantVault(vaultKey);
  });

  it('persists authenticated Garmin Health API activity pushes into the tenant vault for /api/garmin/sync', async () => {
    process.env.GARMIN_WEBHOOK_SECRET = 'garmin_rt_secret_99';
    server = app.listen(0);
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Bind failed');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const pushRes = await originalFetch(`${baseUrl}/api/webhooks/garmin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-garmin-webhook-secret': 'garmin_rt_secret_99',
      },
      body: JSON.stringify({
        activities: [
          {
            summaryId: 'garmin-rt-777',
            userId: 'garmin_rt_user_7',
            activityName: 'Garmin Watch Tempo Run',
            activityType: 'running',
            startTimeInSeconds: 1796572800,
            startTimeOffsetInSeconds: -28800,
            durationInSeconds: 2700,
            distanceInMeters: 10500,
            totalElevationGainInMeters: 74,
            averageHeartRateInBeatsPerMinute: 164,
            maxHeartRateInBeatsPerMinute: 183,
          },
        ],
      }),
    });

    expect(pushRes.status).toBe(200);
    const json = (await pushRes.json()) as { ok: boolean; persistedCount?: number };
    expect(json.ok).toBe(true);
    expect(json.persistedCount).toBe(1);

    const persisted = await loadGarminWebhookActivitiesAsync('garmin_rt_user_7');
    expect(persisted.some((a) => a.id === 'garmin-garmin-rt-777' && a.name === 'Garmin Watch Tempo Run')).toBe(
      true
    );

    await deleteTenantVault('garmin_push_garmin_rt_user_7');
  });
});
