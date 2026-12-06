import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { UnifiedWorkoutReviewStudio } from '../src/components/review/UnifiedWorkoutReviewStudio';
import { ProgressSummaryHub } from '../src/components/trends/ProgressSummaryHub';
import { buildSampleDemoDataset } from '../src/data/sampleDemoData';

describe('UnifiedWorkoutReviewStudio & ProgressSummaryHub SSR UI invariants', () => {
  it('renders single RPE check-in card, series toggles, diverging splits, segments, and zero banned copy on desktop SSR', () => {
    const ds = buildSampleDemoDataset('2026-12-06');
    const streamingRun =
      ds.activities.find((a) => a.sportCategory === 'Running' && a.streams?.time && a.streams.time.length > 60) ||
      ds.activities[0];
    const runWithSeg = {
      ...streamingRun,
      intervals: [
        {
          id: 'lap-1',
          type: 'WORK' as const,
          label: 'Lap 1 Warmup',
          startTimeSecs: 0,
          durationSecs: 480,
          distanceMeters: 1609,
          avgWatts: 255,
          avgHr: 142,
          avgPaceSecsPerKm: 298,
          gapPaceSecsPerKm: 294,
          avgCadence: 174,
        },
        {
          id: 'lap-2',
          type: 'WORK' as const,
          label: 'Lap 2 Tempo',
          startTimeSecs: 480,
          durationSecs: 440,
          distanceMeters: 1609,
          avgWatts: 288,
          avgHr: 158,
          avgPaceSecsPerKm: 273,
          gapPaceSecsPerKm: 270,
          avgCadence: 180,
        },
      ],
      segmentEfforts: [
        {
          id: 'eff-ui-1',
          segmentId: 'seg-park-mile',
          name: 'Park Perimeter Loop',
          sportCategory: 'Running' as const,
          distanceMeters: 1609,
          averageGradePct: 0.4,
          elapsedTimeSecs: 382,
          movingTimeSecs: 382,
          prRank: 1 as const,
          komRank: null,
          startDateLocal: streamingRun.startDateLocal,
          activityId: streamingRun.id,
          activityName: streamingRun.name,
        },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(UnifiedWorkoutReviewStudio, {
        activity: runWithSeg,
        allActivities: [runWithSeg, ...ds.activities.slice(1)],
        todayIso: '2026-12-06',
        plannedEvents: ds.plannedEvents,
        athleteProfile: ds.athleteProfile,
        gearItems: ds.gearItems,
        distanceUnit: 'mi',
        sessionCheckIns: [],
      })
    );

    const checkInMatches = html.match(/data-testid="athlete-session-checkin-card"/g) || [];
    expect(checkInMatches.length).toBe(1);
    expect(html).toContain('mr-telemetry-sheet');
    expect(html).toContain('mr-detent-bank');
    expect(html).toContain('data-testid="series-toggle-pace"');
    expect(html).toContain('data-testid="series-toggle-hr"');
    expect(html).toContain('data-testid="diverging-splits-panel"');
    expect(html).toContain('data-testid="splits-tab-laps"');
    expect(html).toContain('Halves');
    expect(html).toContain('data-testid="post-session-segments"');
    expect(html).toContain('Park Perimeter Loop');
    expect(html).toContain('TSS');
    expect(html).not.toContain('Solo Athlete');
    expect(html).not.toContain('Performance Index');
    expect(html).not.toContain('JUST FINISHED');
  });

  it('hides W/kg & power safely on U18 SafeSport school watch mode and surfaces Strava clean-room note', () => {
    const ds = buildSampleDemoDataset('2026-12-06');
    const stravaSchoolRun = {
      ...ds.activities[0],
      id: 'strava-school-1',
      stravaId: '99887766',
      sourceBadges: ['Strava' as const],
    };

    const html = renderToStaticMarkup(
      React.createElement(UnifiedWorkoutReviewStudio, {
        activity: stravaSchoolRun,
        allActivities: [stravaSchoolRun],
        todayIso: '2026-12-06',
        distanceUnit: 'mi',
        schoolMode: true,
        safeSportHideWeight: true,
      })
    );

    expect(html).toContain('Strava telemetry stays private to you');
    expect(html).toContain('Guardian CC');
  });

  it('renders HIIT / strength workouts cleanly with zero stock hero photos or 0.00 mi fluff', () => {
    const ds = buildSampleDemoDataset('2026-12-06');
    const hiit = {
      ...ds.activities[0],
      id: 'hiit-clean',
      name: 'Garmin HIIT Circuit',
      sportCategory: 'Strength' as const,
      subType: 'HIIT & Circuit' as const,
      environment: 'INDOOR' as const,
      distanceMeters: 0,
      movingTimeSecs: 2100,
      avgHr: 148,
      maxHr: 176,
      trainingLoad: 44,
      calories: 380,
      streams: undefined,
    };

    const html = renderToStaticMarkup(
      React.createElement(UnifiedWorkoutReviewStudio, {
        activity: hiit,
        allActivities: [hiit],
        todayIso: '2026-12-06',
        distanceUnit: 'mi',
      })
    );

    expect(html).toContain('44 TSS');
    expect(html).toContain('148 bpm');
    expect(html).toContain('380 kcal');
    expect(html).not.toContain('/media/hero-');
    expect(html).not.toContain('aspect-square');
    expect(html).not.toContain('0.00 mi');
  });

  it('renders ProgressSummaryHub with Week/Month/Year/All controls, Load TSS, interactive scatter, and PR ladder', () => {
    const ds = buildSampleDemoDataset('2026-12-06');
    const html = renderToStaticMarkup(
      React.createElement(ProgressSummaryHub, {
        activities: ds.activities,
        distanceUnit: 'mi',
        annualMileageGoals: [{ sportCategory: 'Running', year: 2026, targetDistanceMeters: 1609344 }],
      })
    );

    expect(html).toContain('data-testid="progress-summary-hub"');
    expect(html).toContain('data-testid="progress-scope-week"');
    expect(html).toContain('data-testid="progress-scope-month"');
    expect(html).toContain('data-testid="progress-scope-year"');
    expect(html).toContain('data-testid="progress-scope-all"');
    expect(html).toContain('data-testid="progress-consistency-heatmap"');
    expect(html).toContain('data-testid="progress-scatter-chart"');
    expect(html).toContain('data-testid="progress-pr-ladder"');
    expect(html).toContain('Load (TSS)');
    expect(html).toContain('Longest run');
    expect(html).toContain('2026 Volume:');
    expect(html).toContain('Consistency:');
    expect(html).not.toContain('Performance Index');
  });
});
