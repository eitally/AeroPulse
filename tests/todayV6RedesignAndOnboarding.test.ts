import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CircadianFirstTouchHero } from '../src/components/CircadianFirstTouchHero';
import { TodayPendingCheckInCard } from '../src/components/today/TodayPendingCheckInCard';
import {
  parseSyntaxToEditableBlocks,
  serializeEditableBlocksToSyntax,
  summarizeBlocksToReadableLines,
  formatTrackSplitFromPacePerKm,
} from '../src/components/today/TodayWorkoutBlockEditor';
import { TodayVolumeSplineChart } from '../src/components/today/TodayVolumeSplineChart';
import { TodayLatestActivityCard } from '../src/components/today/TodayLatestActivityCard';
import { TodayPostSessionCard } from '../src/components/today/TodayPostSessionCard';
import { OnboardingAthleticNetCard } from '../src/components/auth/OnboardingAthleticNetCard';
import {
  getOnboardingTourStorageKey,
  OnboardingTooltipTour,
} from '../src/components/ui/OnboardingTooltipTour';
import { buildSampleDemoDataset } from '../src/data/sampleDemoData';
import { getLocalDateIso } from '../src/physiology/stravaLoadCalibration';

describe('Today v6 Redesign, Workout Block Editor & Onboarding', () => {
  it('auto-opens Post-Session when an activity completed today exists and renders 1-10 RPE dot rail', () => {
    const todayIso = getLocalDateIso();
    const ds = buildSampleDemoDataset(todayIso);
    const todayRun = {
      ...ds.activities[0],
      id: 'today-fresh-run',
      name: 'Morning 6x800m Cruise Threshold',
      startDateLocal: `${todayIso}T07:35:00`,
      sportCategory: 'Running' as const,
      distanceMeters: 10975,
      movingTimeSecs: 2692,
      segmentEfforts: [
        {
          id: 's1',
          segmentId: 'seg-1',
          name: 'Riverfront Straightaway',
          sportCategory: 'Running' as const,
          distanceMeters: 805,
          averageGradePct: 0.2,
          elapsedTimeSecs: 178,
          movingTimeSecs: 178,
          prRank: 1 as const,
          komRank: null,
          startDateLocal: `${todayIso}T07:12:00`,
          activityId: 'act-today-run',
          activityName: 'Threshold Cruise',
        },
        {
          id: 's2',
          segmentId: 'seg-2',
          name: 'Park Oval',
          sportCategory: 'Running' as const,
          distanceMeters: 400,
          averageGradePct: 0,
          elapsedTimeSecs: 86,
          movingTimeSecs: 86,
          prRank: 2 as const,
          komRank: null,
          startDateLocal: `${todayIso}T07:20:00`,
          activityId: 'act-today-run',
          activityName: 'Threshold Cruise',
        },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(CircadianFirstTouchHero, {
        wellnessDays: ds.wellnessDays,
        activities: [todayRun, ...ds.activities.slice(1)],
        plannedEvents: ds.plannedEvents,
        athleteProfile: ds.athleteProfile,
        distanceUnit: 'mi',
        isWorkbenchExpanded: false,
        onToggleWorkbench: () => {},
        onRecordSessionCheckIn: () => {},
      })
    );

    // Status-first Today shows the slim 1-row <48h check-in ribbon (modal holds full RPE 1-10 + Chalk map)
    expect(html).toContain('data-testid="today-pending-checkin-card"');
    expect(html).toContain('data-testid="today-pending-checkin-open-sheet"');
    expect(html).toContain('Morning 6x800m Cruise Threshold');
    expect(html).toContain('data-testid="today-readiness-panel"');
    expect(html).toContain('data-testid="today-plan-card"');

    // Verify modal renders full RPE 1-10 rail + Stadium Chalk map backdrop switcher when opened
    const modalHtml = renderToStaticMarkup(
      React.createElement(TodayPendingCheckInCard, {
        activity: todayRun,
        distanceUnit: 'mi',
        gearItems: [],
        initialModalOpen: true,
        onSaveCheckIn: () => {},
        onDismiss: () => {},
        onOpenStudio: () => {},
      })
    );
    expect(modalHtml).toContain('data-testid="today-checkin-rpe-1"');
    expect(modalHtml).toContain('data-testid="today-checkin-rpe-10"');
    expect(modalHtml).toContain('data-testid="today-checkin-exclude-metrics"');
    // Today stays a pure single-view morning cockpit (session analysis lives in dedicated Activities tab)
    expect(html).not.toContain('today-post-session-card');
    expect(html).not.toContain('today-tab-post-session');
    // Pro/Plain toggle & Tonight tab are retired
    expect(html).not.toContain('today-plain-pro-toggle');
    expect(html).not.toContain('circadian-mode-tonight');
  });

  it('leads with status-first broadsheet and prescribed workout on Overview with Target Splits, Customize, and Send to Watch', () => {
    const todayIso = getLocalDateIso();
    const ds = buildSampleDemoDataset(todayIso);
    const nonTodayActs = ds.activities.filter((a) => (a.startDateLocal || '').slice(0, 10) !== todayIso);

    const html = renderToStaticMarkup(
      React.createElement(CircadianFirstTouchHero, {
        wellnessDays: ds.wellnessDays,
        activities: nonTodayActs,
        plannedEvents: ds.plannedEvents,
        athleteProfile: ds.athleteProfile,
        distanceUnit: 'mi',
        isWorkbenchExpanded: false,
        onToggleWorkbench: () => {},
        mode: 'MORNING',
      })
    );

    expect(html).toContain('data-testid="today-readiness-panel"');
    expect(html).toContain('data-testid="today-plan-card"');
    expect(html).toContain('data-testid="today-target-splits"');
    expect(html).toContain('Send to Watch');
    expect(html).toContain('Customize');
    expect(html).toContain('data-testid="today-recent-sessions-ledger"');
    expect(html).not.toContain('Zero-Impact Bike');
  });

  it('parses, customizes per-zone paces, and serializes drag-and-drop workout blocks accurately', () => {
    const blocks = parseSyntaxToEditableBlocks(
      'Warmup\n- 15m 74% Pace Warmup\n\nMain Set 3x\n- 3m 100% Pace Threshold\n- 2m 80% Pace Easy\n\nCooldown\n- 10m 72% Pace Cooldown'
    );
    expect(blocks.length).toBeGreaterThanOrEqual(4);

    // Override Z4 pace to 220s/km (~5:54/mi)
    const syntax = serializeEditableBlocksToSyntax(blocks, 'Running', 228, 250, { z4: 220 }, {});
    expect(syntax).toContain('104% Pace');

    const lines = summarizeBlocksToReadableLines(blocks, 'Running', 'mi', 228, 250, { z4: 220 }, {});
    expect(lines.some((l) => l.includes('5:54/mi'))).toBe(true);
    expect(formatTrackSplitFromPacePerKm(220, 400)).toBe('1:28');
    expect(formatTrackSplitFromPacePerKm(220, 800)).toBe('2:56');
  });

  it('renders TodayVolumeSplineChart with exact session count and distance total', () => {
    const todayIso = getLocalDateIso();
    const ds = buildSampleDemoDataset(todayIso);
    const twoRuns = [
      { ...ds.activities[0], id: 'v1', sportCategory: 'Running' as const, startDateLocal: `${todayIso}T07:00:00`, distanceMeters: 8046.72 },
      { ...ds.activities[0], id: 'v2', sportCategory: 'Running' as const, startDateLocal: `${todayIso}T17:00:00`, distanceMeters: 4828.03 },
    ];
    const html = renderToStaticMarkup(
      React.createElement(TodayVolumeSplineChart, {
        activities: twoRuns,
        distanceUnit: 'mi',
        primarySport: 'Running',
        weeklyGoalDistance: 25,
      })
    );
    expect(html).toContain('8.0 mi');
    expect(html).toContain('2 runs');
    expect(html).toContain('volume-range-7d');
    expect(html).toContain('volume-range-30d');
  });

  it('renders OnboardingAthleticNetCard and role-scoped OnboardingTooltipTour', () => {
    const netHtml = renderToStaticMarkup(
      React.createElement(OnboardingAthleticNetCard, {
        onApplyBestSeedMark: () => {},
      })
    );
    expect(netHtml).toContain('onboarding-athleticnet-url-input');
    expect(netHtml).toContain('Import past race times');

    expect(getOnboardingTourStorageKey('COACH')).toBe('meetready_inline_tour_seen_v1_coach');
    expect(getOnboardingTourStorageKey('ATHLETE')).toBe('meetready_inline_tour_seen_v1_athlete');
    expect(getOnboardingTourStorageKey('PARENT')).toBe('meetready_inline_tour_seen_v1_parent');

    const tourHtml = renderToStaticMarkup(
      React.createElement(OnboardingTooltipTour, {
        role: 'ATHLETE',
        isDemoMode: true,
        forceOpenToken: 0,
      })
    );
    expect(tourHtml).toBe('');
  });

  it('omits oversized fallback stock photo and adapts stats for non-GPS HIIT workouts while keeping GPS maps', () => {
    const todayIso = getLocalDateIso();
    const ds = buildSampleDemoDataset(todayIso);
    const hiitWorkout = {
      ...ds.activities[0],
      id: 'garmin-hiit-1',
      name: 'Garmin HIIT Circuit',
      startDateLocal: `${todayIso}T08:15:00`,
      sportCategory: 'Strength' as const,
      subType: 'HIIT & Circuit' as const,
      environment: 'INDOOR' as const,
      distanceMeters: 0,
      elevationGainMeters: 0,
      movingTimeSecs: 2100,
      avgHr: 148,
      maxHr: 176,
      trainingLoad: 44,
      calories: 380,
      avgPaceSecsPerKm: undefined,
      gapPaceSecsPerKm: undefined,
      avgPower: undefined,
      normalizedPower: undefined,
      gearId: undefined,
      gearName: undefined,
      routeLatLngs: undefined,
      summaryPolyline: undefined,
      segmentEfforts: [],
      zoneSecs: { hr: [180, 600, 720, 480, 120] },
    };

    const latestHtml = renderToStaticMarkup(
      React.createElement(TodayLatestActivityCard, {
        activity: hiitWorkout,
        athleteProfile: ds.athleteProfile,
        distanceUnit: 'mi',
        onOpenPostSession: () => {},
      })
    );
    expect(latestHtml).toContain('Garmin HIIT Circuit');
    expect(latestHtml).toContain('44 TSS');
    expect(latestHtml).toContain('148 bpm');
    expect(latestHtml).toContain('380 kcal');
    expect(latestHtml).not.toContain('/media/hero-');
    expect(latestHtml).not.toContain('aspect-square');
    expect(latestHtml).not.toContain('0.00 mi');

    const postSessionHtml = renderToStaticMarkup(
      React.createElement(TodayPostSessionCard, {
        todayIso,
        activities: [hiitWorkout],
        plannedEvents: ds.plannedEvents,
        sessionReceipt: null,
        athleteProfile: ds.athleteProfile,
        distanceUnit: 'mi',
      })
    );
    expect(postSessionHtml).toContain('Garmin HIIT Circuit');
    expect(postSessionHtml).toContain('44 TSS');
    expect(postSessionHtml).toContain('148 bpm');
    expect(postSessionHtml).toContain('380 kcal');
    expect(postSessionHtml).not.toContain('/media/hero-');
    expect(postSessionHtml).not.toContain('aspect-square');
    expect(postSessionHtml).not.toContain('0.00 mi');

    const gpsRun = {
      ...ds.activities[0],
      id: 'outdoor-gps-run-1',
      name: 'Morning Tempo Run',
      sportCategory: 'Running' as const,
      distanceMeters: 8047,
      routeLatLngs: [
        [37.3, -121.9],
        [37.31, -121.89],
      ] as Array<[number, number]>,
    };
    const gpsHtml = renderToStaticMarkup(
      React.createElement(TodayLatestActivityCard, {
        activity: gpsRun,
        athleteProfile: ds.athleteProfile,
        distanceUnit: 'mi',
        onOpenPostSession: () => {},
      })
    );
    expect(gpsHtml).toMatch(/aspect-(square|\[4\/3\])/);
    expect(gpsHtml).toContain('Distance');
  });
});
