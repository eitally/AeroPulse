import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CoachPracticeHome } from '../src/components/coach/CoachPracticeHome';
import { CoachDeskDrawer } from '../src/components/coach/CoachDeskDrawer';
import { DesktopLiveDossierRail } from '../src/components/coach/DesktopLiveDossierRail';
import { CoachTrainingPlanView } from '../src/components/coach/CoachTrainingPlanView';
import { CoachClipboardWorkoutBuilder } from '../src/components/CoachClipboardWorkoutBuilder';
import { WorkoutDailyCoveragePanel } from '../src/components/coach/WorkoutDailyCoveragePanel';
import { EventGroupWorkoutBlockEditor } from '../src/components/coach/EventGroupWorkoutBlockEditor';
import { computeCoachMeetSyncNudges } from '../src/utils/meetSyncNudges.ts';
import { buildSampleDemoCoachSquad } from '../src/data/sampleDemoData';
import { buildCompleteAthleteProfile } from '../src/utils/telemetryStorage';
import type { ConnectedAthleteRecord, TeamSummaryWithRole } from '../src/types';

const ROOT = process.cwd();

function makeAthlete(overrides: Partial<ConnectedAthleteRecord> = {}): ConnectedAthleteRecord {
  return {
    id: 'team-mem-ath-1',
    name: 'Maya Chen',
    avatarInitials: 'MC',
    location: 'San Jose, CA',
    stravaAthleteId: 'strava-1',
    inviteCode: 'JOIN123',
    status: 'CONNECTED',
    role: 'COACH_EDIT',
    primaryGoalSummary: 'Sub-5:00 1600m',
    primarySport: 'Running',
    eventGroup: 'DISTANCE',
    athleteProfile: buildCompleteAthleteProfile({}),
    privacySettings: {
      shareWellnessAndHrv: 'COACHES_ONLY',
      sharePmcAndZones: 'COACHES_ONLY',
      shareGpsRoutes: 'COACHES_ONLY',
      stravaComplianceShield: true,
      allowCoachCalendarEdits: true,
    },
    activities: [],
    wellnessDays: [],
    plannedEvents: [],
    targetGoals: [],
    sessionCheckIns: [],
    ...overrides,
  };
}

describe('Coach UI Simplification Slice A (Global Chrome, Desk, Dossier, Home, Calendar & Builder)', () => {
  it('streamlines Coach Home cards, hides Action Needed when clear, and keeps Latest Team Message clickable', () => {
    const baseTeam = buildSampleDemoCoachSquad('2026-04-14');
    const clearTeam: TeamSummaryWithRole = {
      ...baseTeam,
      brand: {
        ...baseTeam.brand,
        externalSync: { athleticNetUrl: 'https://www.athletic.net/team/1073/track-and-field-outdoor' },
      },
      announcements: [],
      injuryCases: [],
      teamMessages: [
        {
          id: 'm1',
          teamId: baseTeam.brand.teamId,
          channelId: 'all',
          channelScope: 'ALL_TEAM',
          senderSid: 'coach-1',
          senderMembershipId: 'mem-1',
          senderName: 'Coach Morales',
          senderRole: 'HEAD_COACH',
          body: 'Meet at the north gate at 3:30.',
          createdAt: '2026-04-14T15:00:00Z',
          guardianCcApplied: false,
          secondAdultVisible: true,
        },
      ],
    };

    const flaggedAth = makeAthlete({
      id: 'team-mem-flag-1',
      name: 'Jordan Lee',
      teamMemberStatus: 'INJURED',
    });
    const healthyAth = makeAthlete({
      id: 'team-mem-ok-1',
      name: 'Sam Patel',
    });

    const html = renderToStaticMarkup(
      React.createElement(CoachPracticeHome, {
        todayIso: '2026-04-14',
        activeTeam: clearTeam,
        myTeams: [clearTeam],
        connectedAthletesOnly: [flaggedAth, healthyAth],
        scopedConnectedAthletes: [flaggedAth, healthyAth],
        complexityTier: 'ESSENTIALS',
        flaggedTriageCount: 1,
        flaggedAthleteIds: new Set(['team-mem-flag-1']),
        effectivePendingTimingCount: 0,
        upcomingConflictCount: 0,
        teamEvents: [],
        onTeamsUpdated: () => {},
        onOpenStopwatch: () => {},
        onOpenWorkoutsTab: () => {},
        onOpenMeetDayTab: () => {},
        onOpenDelegateModal: () => {},
        onOpenHealthAttention: () => {},
        onOpenRosterTab: () => {},
        onOpenSetupWizard: () => {},
        onOpenCreateTeamStudio: () => {},
        onOpenTeamMessages: () => {},
      })
    );

    // Card 1: Today replaces raw ISO, concise fallback title & buttons
    expect(html).toContain('>Today<');
    expect(html).not.toContain('>2026-04-14<');
    expect(html).toContain('No practice scheduled');
    expect(html).toContain('Time Practice');
    expect(html).toContain('Roll Call');
    expect(html).toContain('Edit Workout');
    expect(html).not.toContain('Take Roll Call');
    expect(html).not.toContain('Build / Edit');

    // Card 2: Single unified flagged count + Squad Triage & Roster links, no redundant total
    expect(html).toContain('1 flagged');
    expect(html).not.toContain('2 total');
    expect(html).toContain('data-testid="clipboard-flagged-triage-btn"');
    expect(html).toContain('Squad Triage →');
    expect(html).toContain('Roster →');

    // Card 3: Completely hidden when 0 pending items & connected roster
    expect(html).not.toContain('data-testid="coach-home-alerts"');
    expect(html).not.toContain('Splits Queue (0)');
    expect(html).not.toContain('+ Roll Call / Alert');

    // Right rail messaging card: clickable itself with preserved testid, no extra Open Chat button
    expect(html).toContain('data-testid="coach-home-open-messaging-btn"');
    expect(html).toContain('Latest Team Message');
    expect(html).not.toContain('Open Chat');

    // Empty team state: Action Needed renders with single Set Up Team CTA
    const emptyHtml = renderToStaticMarkup(
      React.createElement(CoachPracticeHome, {
        todayIso: '2026-04-14',
        activeTeam: null,
        myTeams: [],
        connectedAthletesOnly: [],
        scopedConnectedAthletes: [],
        complexityTier: 'ESSENTIALS',
        flaggedTriageCount: 0,
        effectivePendingTimingCount: 0,
        onTeamsUpdated: () => {},
        onOpenStopwatch: () => {},
        onOpenWorkoutsTab: () => {},
        onOpenMeetDayTab: () => {},
        onOpenDelegateModal: () => {},
        onOpenHealthAttention: () => {},
        onOpenRosterTab: () => {},
        onOpenSetupWizard: () => {},
        onOpenCreateTeamStudio: () => {},
      })
    );
    expect(emptyHtml).toContain('Action Needed');
    expect(emptyHtml).toContain('Set Up Team');
    expect(emptyHtml).not.toContain('Invite / Create Team');
  });

  it('keeps all 3 meetSyncNudges subtitles concise (<= 8 words, zero em-dashes)', () => {
    const team = {
      brand: { teamId: 't1', name: 'Oak HS', orgType: 'HIGH_SCHOOL' },
      memberships: [],
    } as unknown as TeamSummaryWithRole;
    const nudges = computeCoachMeetSyncNudges({
      activeTeam: team,
      todayIso: '2026-04-14',
      teamEvents: [
        {
          eventId: 'e1',
          teamId: 't1',
          eventType: 'MEET',
          title: 'Dual Meet',
          date: '2026-04-15',
          visibilityScope: 'PUBLIC_HUB',
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-01T00:00:00Z',
        },
        {
          eventId: 'e2',
          teamId: 't1',
          eventType: 'MEET',
          title: 'Last Invite',
          date: '2026-04-12',
          visibilityScope: 'PUBLIC_HUB',
          createdAt: '2026-04-01T00:00:00Z',
          updatedAt: '2026-04-01T00:00:00Z',
        },
      ],
    });
    expect(nudges).toHaveLength(3);
    for (const n of nudges) {
      expect(n.subtitle).not.toContain('—');
      const words = n.subtitle.replace(/·/g, ' ').trim().split(/\s+/).length;
      expect(words).toBeLessThanOrEqual(8);
    }
  });

  it('unifies CockpitHeader Coach Guide copy, trims CoachDeskDrawer duplicates, and streamlines DesktopLiveDossierRail', () => {
    const headerSrc = fs.readFileSync(path.join(ROOT, 'src/components/CockpitHeader.tsx'), 'utf8');
    expect(headerSrc).not.toContain('Coach Guide & Help');
    expect(headerSrc).not.toContain('Coach Reference Guide');
    expect(headerSrc).toContain("'Coach Guide'");

    const xcTeam = buildSampleDemoCoachSquad('2026-04-14');
    xcTeam.brand.programDiscipline = 'CROSS_COUNTRY';
    const deskHtml = renderToStaticMarkup(
      React.createElement(CoachDeskDrawer, {
        isOpen: true,
        onClose: () => {},
        activeTeam: xcTeam,
        myTeams: [xcTeam],
        activeTeamId: xcTeam.brand.teamId,
        onSelectActiveTeam: () => {},
        onOpenExpandToTrack: () => {},
        complexityTier: 'ESSENTIALS',
        onSetComplexityTier: () => {},
        onOpenWizard: () => {},
        onOpenCohortPlanBuilder: () => {},
        onOpenExternalSync: () => {},
        onOpenCoachGuide: () => {},
        onOpenTeamStaffTab: () => {},
        onOpenProfileModal: () => {},
      })
    );
    expect(deskHtml).not.toContain('Personal Settings');
    expect(deskHtml).not.toContain('Illustrated Coach Guide');
    expect(deskHtml).not.toContain('Branding, QR Poster, PO &amp; Staff');
    expect(deskHtml).not.toContain('Setup, imports, coach guide, and appearance');
    expect(deskHtml).not.toContain('Themes, school colors, text size, and pro metrics');
    expect(deskHtml).toContain('Roll XC runners into Distance and add Track event groups.');

    const healthyAth = makeAthlete({ id: 'team-mem-ok', name: 'Elena Brooks' });
    const dossierHealthyHtml = renderToStaticMarkup(
      React.createElement(DesktopLiveDossierRail, {
        athletes: [healthyAth],
        activeTeam: xcTeam,
        hoveredAthleteId: null,
        pinnedAthleteId: healthyAth.id,
        onTogglePin: () => {},
        onClose: () => {},
        complexityTier: 'ESSENTIALS',
        requireSelection: true,
      })
    );
    expect(dossierHealthyHtml).not.toContain('data-testid="dossier-pin-btn"');
    expect(dossierHealthyHtml).not.toContain('Readiness &amp; availability');

    const emptyDossierHtml = renderToStaticMarkup(
      React.createElement(DesktopLiveDossierRail, {
        athletes: [],
        activeTeam: xcTeam,
        hoveredAthleteId: null,
        pinnedAthleteId: null,
        onTogglePin: () => {},
        complexityTier: 'ESSENTIALS',
        requireSelection: false,
      })
    );
    expect(emptyDossierHtml).toContain('Select an athlete to inspect.');
  });

  it('streamlines Calendar, Workout Builder, Coverage Panel, and Technical Block Editor', () => {
    const team = buildSampleDemoCoachSquad('2026-04-14');
    const planHtml = renderToStaticMarkup(
      React.createElement(CoachTrainingPlanView, {
        teamPlanError: null,
        activeTeam: team,
        selfProfile: buildCompleteAthleteProfile({}),
        athleteFtp: 280,
        teamPlanEvents: [],
        effectiveActivities: [],
        effectiveWellnessDays: [],
        effectiveTargetGoals: [],
        envFilter: 'COMBINED',
        selectedSport: 'ALL',
        onSelectSport: () => {},
        distanceUnit: 'mi',
        isDemoTeam: true,
        complexityTier: 'ESSENTIALS',
        onSelectActivityAndOpenTab: () => {},
        onCreateTeamEvent: async () => {},
        onUpdateTeamEvent: async () => {},
        onDeleteTeamEvent: async () => {},
        onBatchCreateTeamEvents: async () => {},
        onOpenAthleteToday: () => {},
        onOpenProfileModal: () => {},
        onOpenGoalsTab: () => {},
        onOpenOfficialRaceModal: () => {},
        onOpenCoachWithPrompt: () => {},
        onOpenStopwatchDirect: () => {},
        onOpenWorkoutsTab: () => {},
      })
    );
    expect(planHtml).not.toContain('>Training Plan<');
    expect(planHtml).toContain('data-testid="calendar-group-filter-select"');

    const builderHtml = renderToStaticMarkup(
      React.createElement(CoachClipboardWorkoutBuilder, {
        activeTeam: team,
        myTeams: [team],
        connectedAthletes: [makeAthlete()],
        primaryAthleteDisplayName: 'Coach Morales',
        selfProfile: buildCompleteAthleteProfile({}),
        complexityTier: 'PRO',
        onTeamsUpdated: () => {},
        onCreatePlannedEvent: async () => {},
        onOpenStopwatchSubTab: () => {},
      })
    );
    expect(builderHtml).toContain('Templates');
    expect(builderHtml).toContain('Paste Text');
    expect(builderHtml).toContain('Open in Timer');
    expect(builderHtml).toContain('Assign Workout');
    expect(builderHtml).not.toContain('Publish Workout');
    expect(builderHtml).not.toContain('More / Presets');

    const builderSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/CoachClipboardWorkoutBuilder.tsx'),
      'utf8'
    );
    expect(builderSrc).toContain('Send to Watch');
    expect(builderSrc).not.toContain("complexityTier === 'ESSENTIALS' && (\n                <details");
    expect(builderSrc).toContain('inline-flex sm:hidden');

    const fullCovHtml = renderToStaticMarkup(
      React.createElement(WorkoutDailyCoveragePanel, {
        workoutDate: '2026-04-14',
        activeTeam: team,
        connectedAthletes: [makeAthlete(), makeAthlete({ id: 'team-mem-2', name: 'Devon' })],
        audienceMode: 'ALL',
        selectedAthleteIds: [],
        onSelectUnassignedAthlete: () => {},
        onSelectAllUnassigned: () => {},
      })
    );
    expect(fullCovHtml).toContain('Covers all 2 athletes');
    expect(fullCovHtml).toContain('View list');
    expect(fullCovHtml).not.toContain('2026-04-14');

    const partialCovHtml = renderToStaticMarkup(
      React.createElement(WorkoutDailyCoveragePanel, {
        workoutDate: '2026-04-14',
        activeTeam: { ...team, broadcastWorkouts: [] },
        connectedAthletes: [
          makeAthlete({ id: 'team-mem-1', name: 'Maya', eventGroup: 'DISTANCE' }),
          makeAthlete({ id: 'team-mem-2', name: 'Devon', eventGroup: 'SPRINTS' }),
        ],
        audienceMode: 'SPRINTS',
        selectedAthleteIds: [],
        onSelectUnassignedAthlete: () => {},
        onSelectAllUnassigned: () => {},
      })
    );
    expect(partialCovHtml).toContain('Unassigned (1):');
    expect(partialCovHtml).toContain('Add all');

    const techBase = {
      group: 'SPRINTS' as const,
      mode: 'SPRINT_SPEED' as const,
      blocks: [
        {
          id: 'b1',
          eventLabel: '100m',
          phaseOrDrill: 'Acceleration',
          setsOrGroups: 2,
          repsPerSet: 3,
          distanceOrTarget: '30m fly',
          intensityOrSpec: '95% effort',
          recoveryLabel: '4m walk',
        },
      ],
      onChangeBlocks: () => {},
    };
    const techSimpleHtml = renderToStaticMarkup(
      React.createElement(EventGroupWorkoutBlockEditor, { ...techBase, complexityTier: 'ESSENTIALS' })
    );
    expect(techSimpleHtml).not.toContain('TSS');
    expect(techSimpleHtml).not.toContain('Speed &amp; Acceleration Prescription');
    expect(techSimpleHtml).toContain('Add Block');
    expect(techSimpleHtml).not.toContain('Add Technical Block');

    const techProHtml = renderToStaticMarkup(
      React.createElement(EventGroupWorkoutBlockEditor, { ...techBase, complexityTier: 'PRO' })
    );
    expect(techProHtml).toContain('TSS');
  });
});
