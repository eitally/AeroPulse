import crypto from 'crypto';
import http from 'http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { apiRouter } from '../server/apiRouter.ts';
import { setSessionCookie } from '../server/securityUtils.ts';
import { deleteTenantVault } from '../server/tokenVault.ts';
import { scopedStoresInMemory } from '../server/sessionContext.ts';
import {
  bulkCreateAndSendInvites,
  claimTeamJoinInvite,
  createTeamForCoach,
  createTeamSeason,
  listTeamsForUser,
  updateTeamSeasonLifecycle,
} from '../server/teamService.ts';
import { CoachClipboardWorkoutBuilder } from '../src/components/CoachClipboardWorkoutBuilder.tsx';
import { EventGroupWorkoutBlockEditor } from '../src/components/coach/EventGroupWorkoutBlockEditor.tsx';
import { WorkoutDailyCoveragePanel } from '../src/components/coach/WorkoutDailyCoveragePanel.tsx';
import {
  EVENT_GROUP_QUICK_PRESETS,
  getEventGroupPrescriptionMode,
} from '../src/physiology/eventGroupWorkoutPresets.ts';
import { buildCompleteAthleteProfile } from '../src/utils/telemetryStorage.ts';
import { DEFAULT_SELF_PRIVACY_SETTINGS } from '../src/data/athleteRosterData.ts';
import { buildSampleDemoCoachSquad } from '../src/data/sampleDemoData.ts';
import type { TeamInjuryCaseRecord } from '../src/types.ts';

function extractCookieHeader(headers: Headers): string {
  const list =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : [headers.get('set-cookie') || ''].filter(Boolean);
  return list
    .map((c) => c.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

describe('Season Lifecycle Persistence, Permissions & Event-Group Builder UI', () => {
  let server: http.Server;
  let baseUrl = '';
  const origEnv = { ...process.env };
  const createdTeamIds: string[] = [];
  const createdSids: string[] = [];

  beforeEach(async () => {
    process.env.SESSION_SECRET = 'test_session_secret_for_season_lifecycle_suite_987654';

    const app = express();
    app.use(express.json());
    app.post('/__test/issue-cookie', (req, res) => {
      const sid = String(req.body?.sid || crypto.randomBytes(16).toString('hex'));
      setSessionCookie(req, res, String(req.body?.sub || 'test'), sid);
      res.json({ ok: true, sid });
    });
    app.use(apiRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(async () => {
    process.env = { ...origEnv };
    scopedStoresInMemory.clear();
    for (const id of createdTeamIds.splice(0)) {
      deleteTenantVault(`team_doc_${id}`);
    }
    for (const sid of createdSids.splice(0)) {
      deleteTenantVault(`user_teams_${sid}`);
      deleteTenantVault(`session_${sid.slice(0, 24)}`);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('persists historical rosters across season rollovers, enforces coach-only transitions, and exposes history to athletes without PII', async () => {
    const coachSid = crypto.randomBytes(16).toString('hex');
    const athleteSid = crypto.randomBytes(16).toString('hex');
    createdSids.push(coachSid, athleteSid);

    const createdTeam = await createTeamForCoach({
      callerSid: coachSid,
      name: 'Sequoia High Track & XC',
      shortName: 'Sequoia XC',
      orgType: 'HIGH_SCHOOL',
      programDiscipline: 'CROSS_COUNTRY',
      coachDisplayName: 'Coach Navarro',
      originUrl: baseUrl,
    });
    expect(createdTeam?.brand?.teamId).toBeTruthy();
    const teamId = createdTeam.brand.teamId;
    createdTeamIds.push(teamId);

    const bulkAdded = await bulkCreateAndSendInvites({
      callerSid: coachSid,
      teamId,
      originUrl: baseUrl,
      sendEmailsNow: false,
      rows: [
        {
          invitedName: 'Liam Ramirez',
          invitedEmail: 'liam.private@example.edu',
          invitedPhone: '650-555-0177',
          squadGroup: 'Varsity',
          eventGroup: 'DISTANCE',
          graduationYear: 2027,
          isMinorU18: false,
        },
        {
          invitedName: 'Nora Bennett',
          squadGroup: 'Varsity',
          eventGroup: 'THROWS',
          graduationYear: 2028,
          isMinorU18: false,
        },
      ],
    });
    expect(bulkAdded.addedCount).toBe(2);

    const liamInvite = bulkAdded.summary!.memberships.find((m) => m.invitedName === 'Liam Ramirez');
    expect(liamInvite).toBeTruthy();

    const joined = await claimTeamJoinInvite({
      callerSid: athleteSid,
      originUrl: baseUrl,
      codeOrSlug: createdTeam.brand.joinCode,
      athleteName: 'Liam Ramirez',
      birthYear: 2005,
    });
    expect(joined.ok).toBe(true);

    // Issue HTTP session cookie for coach and athlete
    const coachCookieResp = await fetch(`${baseUrl}/__test/issue-cookie`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid: coachSid, sub: 'coach' }),
    });
    const coachCookie = extractCookieHeader(coachCookieResp.headers);

    const athCookieResp = await fetch(`${baseUrl}/__test/issue-cookie`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid: athleteSid, sub: 'athlete' }),
    });
    const athCookie = extractCookieHeader(athCookieResp.headers);

    // Non-coach athlete gets 403 on season creation
    const forbiddenResp = await fetch(`${baseUrl}/api/teams/${encodeURIComponent(teamId)}/seasons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: athCookie },
      body: JSON.stringify({
        label: 'Unauthorized Season',
        seasonCode: 'SPRING_TRACK',
      }),
    });
    expect(forbiddenResp.status).toBe(403);

    // Coach starts Indoor Winter 2026-2027 -> auto-archives Fall 2026 XC with roster snapshot
    const createResp = await fetch(`${baseUrl}/api/teams/${encodeURIComponent(teamId)}/seasons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: coachCookie },
      body: JSON.stringify({
        label: 'Indoor Winter 2026-2027',
        seasonCode: 'WINTER_INDOOR',
        programDiscipline: 'TRACK_FIELD',
        setActive: true,
        archiveCurrentActive: true,
      }),
    });
    const createJson = (await createResp.json()) as {
      ok: boolean;
      error?: string;
      season?: { seasonId: string; isActive: boolean };
      team?: {
        seasons?: Array<{
          seasonId: string;
          label: string;
          isActive: boolean;
          archivedAt?: string;
          rosterSnapshot: Array<{ invitedName: string }>;
        }>;
        activeSeasonId?: string;
      };
    };
    expect({ status: createResp.status, error: createJson.error }).toEqual({
      status: 201,
      error: undefined,
    });
    expect(createJson.ok).toBe(true);
    expect(createJson.season?.isActive).toBe(true);
    const seasonsAfterCreate = createJson.team?.seasons || [];
    expect(seasonsAfterCreate.length).toBe(2);

    const expectedDefaultSeasonLabel = `${new Date().getFullYear()} Active Season`;
    const fallSeason = seasonsAfterCreate.find((s) => s.label.includes(expectedDefaultSeasonLabel));
    expect(fallSeason).toBeTruthy();
    expect(fallSeason?.isActive).toBe(false);
    expect(fallSeason?.archivedAt).toBeTruthy();
    expect(fallSeason?.rosterSnapshot.map((r) => r.invitedName)).toEqual(
      expect.arrayContaining(['Liam Ramirez', 'Nora Bennett'])
    );

    // Coach toggles Indoor Winter inactive via PATCH endpoint
    const patchResp = await fetch(
      `${baseUrl}/api/teams/${encodeURIComponent(teamId)}/seasons/${encodeURIComponent(
        createJson.season!.seasonId
      )}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: coachCookie },
        body: JSON.stringify({ isActive: false }),
      }
    );
    expect(patchResp.status).toBe(200);
    const patchJson = (await patchResp.json()) as {
      ok: boolean;
      season?: { isActive: boolean; archivedAt?: string };
    };
    expect(patchJson.ok).toBe(true);
    expect(patchJson.season?.isActive).toBe(false);

    // Coach can directly reactivate Spring / Fall season via service
    const reactivateRes = await updateTeamSeasonLifecycle({
      callerSid: coachSid,
      teamId,
      seasonId: fallSeason!.seasonId,
      originUrl: baseUrl,
      isActive: true,
    });
    expect(reactivateRes.ok).toBe(true);
    expect(reactivateRes.season?.isActive).toBe(true);

    // Also test direct createTeamSeason with validation error
    const badSeason = await createTeamSeason({
      callerSid: coachSid,
      teamId,
      originUrl: baseUrl,
      label: 'X',
    });
    expect(badSeason.ok).toBe(false);
    expect(badSeason.statusCode).toBe(400);

    // Athlete caller sees historical seasons + persisted names with ZERO email/phone PII
    const athTeams = await listTeamsForUser(athleteSid, baseUrl);
    expect(athTeams.length).toBe(1);
    const serialized = JSON.stringify(athTeams[0].seasons || []);
    expect(serialized).toContain(expectedDefaultSeasonLabel);
    expect(serialized).toContain('Indoor Winter 2026-2027');
    expect(serialized).toContain('Nora Bennett');
    expect(serialized).not.toContain('liam.private@example.edu');
    expect(serialized).not.toContain('650-555-0177');
  });

  it('renders EventGroupWorkoutBlockEditor for THROWS/SPRINTS and reconciles unassigned vs injured athletes in WorkoutDailyCoveragePanel', () => {
    const throwsPreset = EVENT_GROUP_QUICK_PRESETS.find((p) => p.group === 'THROWS')!;
    const throwsBlocks = throwsPreset.blocks.map((b, i) => ({
      ...b,
      id: `tb-${i}`,
    }));
    const throwsHtml = renderToStaticMarkup(
      React.createElement(EventGroupWorkoutBlockEditor, {
        group: 'THROWS',
        mode: getEventGroupPrescriptionMode('THROWS') as 'THROW_SERIES',
        blocks: throwsBlocks,
        onChangeBlocks: () => {},
      })
    );
    expect(throwsHtml).toContain('data-testid="technical-event-workout-editor"');
    expect(throwsHtml).toContain('Shot Put (Glide/Spin)');
    expect(throwsHtml).toContain('12 lb Shot (HS Boys)');

    const sprintPreset = EVENT_GROUP_QUICK_PRESETS.find((p) => p.group === 'SPRINTS')!;
    const sprintHtml = renderToStaticMarkup(
      React.createElement(EventGroupWorkoutBlockEditor, {
        group: 'SPRINTS',
        mode: 'SPRINT_SPEED',
        blocks: sprintPreset.blocks.map((b, i) => ({ ...b, id: `sb-${i}` })),
        onChangeBlocks: () => {},
      })
    );
    expect(sprintHtml).toContain('30m blocks');
    expect(sprintHtml).toContain('98-100% Max V');

    const demoSquad = buildSampleDemoCoachSquad('2026-12-08');
    const mockAthletes = demoSquad.memberships
      .filter((m) => m.role === 'ATHLETE')
      .slice(0, 4)
      .map((m, idx) => ({
        id: `team-mem-${m.membershipId}`,
        name: m.invitedName,
        avatarInitials: m.invitedName.slice(0, 2).toUpperCase(),
        location: 'San Jose, CA',
        stravaAthleteId: `strava-${idx}`,
        inviteCode: `CODE-${idx}`,
        role: 'COACH_EDIT' as const,
        status: 'CONNECTED' as const,
        primaryGoalSummary: 'Track Season PR',
        primarySport: 'Running' as const,
        eventGroup: m.eventGroup || (idx === 0 ? 'SPRINTS' : 'DISTANCE'),
        activities: [],
        wellnessDays: [],
        plannedEvents: [],
        targetGoals: [],
        privacySettings: DEFAULT_SELF_PRIVACY_SETTINGS,
        athleteProfile: buildCompleteAthleteProfile({}),
      }));

    // Injure athlete #2 so coverage excludes OUT athletes from unassigned alerts
    const injuredId = demoSquad.memberships.filter((m) => m.role === 'ATHLETE')[1].membershipId;
    const outCase: TeamInjuryCaseRecord = {
      id: 'inj-out-1',
      teamId: demoSquad.brand.teamId,
      membershipId: injuredId,
      athleteName: mockAthletes[1].name,
      bodyRegion: 'HAMSTRING',
      severity: 'MODERATE',
      rtpStage: 'OUT',
      restrictions: 'No speed or impact',
      coachGuidance: 'Rehab bike only',
      createdAt: '2026-12-08T10:00:00Z',
      updatedAt: '2026-12-08T10:00:00Z',
    };
    const teamWithInjuryAndOneBroadcast = {
      ...demoSquad,
      injuryCases: [outCase],
      broadcastWorkouts: [],
    };

    const covHtml = renderToStaticMarkup(
      React.createElement(WorkoutDailyCoveragePanel, {
        workoutDate: '2026-12-08',
        activeTeam: teamWithInjuryAndOneBroadcast,
        connectedAthletes: mockAthletes,
        audienceMode: 'SPRINTS',
        selectedAthleteIds: [],
        onSelectUnassignedAthlete: () => {},
        onSelectAllUnassigned: () => {},
      })
    );
    expect(covHtml).toContain('data-testid="workout-daily-coverage-panel"');
    expect(covHtml).toContain('Excluded (Injured / Excused)');
    expect(covHtml).toContain(mockAthletes[1].name);

    const builderHtml = renderToStaticMarkup(
      React.createElement(CoachClipboardWorkoutBuilder, {
        activeTeam: teamWithInjuryAndOneBroadcast,
        myTeams: [teamWithInjuryAndOneBroadcast],
        connectedAthletes: mockAthletes,
        primaryAthleteDisplayName: 'Coach Morales',
        selfProfile: buildCompleteAthleteProfile({}),
        onTeamsUpdated: () => {},
        onCreatePlannedEvent: async () => {},
        onOpenStopwatchSubTab: () => {},
        defaultEventGroup: 'THROWS',
      })
    );
    expect(builderHtml).toContain('data-testid="technical-event-workout-editor"');
    expect(builderHtml).toContain('data-testid="workout-daily-coverage-panel"');
  });
});
